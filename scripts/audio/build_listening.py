import json, os, subprocess, wave
import numpy as np

SR = 24000
PROC = "/downloads/audio"
CLIPS = "/workspace/nightfall/public/audio/voice"
BLIND = "/downloads/audio/blind"
os.makedirs(BLIND, exist_ok=True)

IDS = ["crawler", "presence", "nurse", "patient", "warden", "stalker"]


def read_wav(path):
    with wave.open(path, "rb") as w:
        return w.getframerate(), np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0


def write_wav(path, x, sr):
    y = np.clip(x, -1, 1)
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes((y * 32767).astype(np.int16).tobytes())


def decode_ogg(path):
    out = "/tmp/dec2.wav"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", path, "-ac", "1", "-ar", str(SR), out], check=True)
    return read_wav(out)


def features(x, sr):
    peak = 20 * np.log10(max(float(np.max(np.abs(x))), 1e-9))
    rms = 20 * np.log10(max(float(np.sqrt(np.mean(x ** 2))), 1e-9))
    n, hop = 2048, 1024
    if len(x) < n:
        x = np.pad(x, (0, n - len(x)))
    win = np.hanning(n)
    centroids, dominants = [], []
    for s in range(0, len(x) - n, hop):
        frame = x[s:s + n] * win
        if np.max(np.abs(frame)) < 1e-4:
            continue
        spec = np.abs(np.fft.rfft(frame))
        freqs = np.fft.rfftfreq(n, 1 / sr)
        tot = spec.sum()
        if tot <= 0:
            continue
        centroids.append(float((spec * freqs).sum() / tot))
        dominants.append(float(freqs[int(np.argmax(spec))]))
    energy = np.array([float(np.sqrt(np.mean(x[i:i + 512] ** 2))) for i in range(0, len(x) - 512, 256)])
    onsets = []
    if len(energy) > 8:
        th = np.median(energy) + 1.5 * np.std(energy)
        for i in range(2, len(energy) - 1):
            if energy[i] > th and energy[i] > energy[i - 1] * 1.5:
                onsets.append(i * 256 / sr)
    ioi = np.diff(onsets) if len(onsets) > 1 else np.array([])
    return {
        "peak": round(peak, 1), "rms": round(rms, 1),
        "centroid": round(float(np.median(centroids)) if centroids else 0),
        "dominant": round(float(np.median(dominants)) if dominants else 0),
        "onsets": len(onsets),
        "ioi": round(float(np.mean(ioi)), 2) if len(ioi) else None,
        "ioi_sd": round(float(np.std(ioi)), 2) if len(ioi) else None,
    }


rows = {}
for cid in IDS:
    sr_p, proc = read_wav(f"{PROC}/{cid}-procedural.wav")
    clips = []
    for i in (1, 2, 3):
        path = f"{CLIPS}/{cid}-{i}.ogg"
        if os.path.exists(path):
            clips.append(decode_ogg(path)[1])
    clip = np.concatenate(clips) if clips else np.zeros(SR)
    gap = np.zeros(int(SR * 0.6))
    listening = np.concatenate([clip, gap, proc])
    write_wav(f"{PROC}/{cid}-listening.wav", listening, SR)
    rows[cid] = {
        "procedural": features(proc, sr_p),
        "clip": features(clip, SR),
        "clips_used": len(clips),
    }

# blind copies, neutral names, shuffled by a fixed seed so the key is reproducible
import random
rng = random.Random(20261222)
order = IDS[:]
rng.shuffle(order)
letters = "ABCDEF"
key = {}
for letter, cid in zip(letters, order):
    sr, data = read_wav(f"{PROC}/{cid}-listening.wav")
    write_wav(f"{BLIND}/{letter}.wav", data, sr)
    key[letter] = cid

print(json.dumps({"features": rows, "blind_key": key}, indent=1))

# separation checks against the design page
def close(a, b, pct):
    return abs(a - b) <= pct * max(a, b, 1)

print("\nCENTROID PAIRS WITHIN 15%:")
found = False
for i in range(len(IDS)):
    for j in range(i + 1, len(IDS)):
        a, b = rows[IDS[i]]["procedural"]["centroid"], rows[IDS[j]]["procedural"]["centroid"]
        if close(a, b, 0.15):
            print(f"  {IDS[i]} {a} vs {IDS[j]} {b}")
            found = True
if not found:
    print("  none")

print("DOMINANT PARTIAL PAIRS WITHIN 15%:")
found = False
for i in range(len(IDS)):
    for j in range(i + 1, len(IDS)):
        a, b = rows[IDS[i]]["procedural"]["dominant"], rows[IDS[j]]["procedural"]["dominant"]
        if close(a, b, 0.15):
            print(f"  {IDS[i]} {a} Hz vs {IDS[j]} {b} Hz")
            found = True
if not found:
    print("  none")

peaks = {c: rows[c]["procedural"]["peak"] for c in IDS}
print("\nPROCEDURAL PEAK SPREAD: %.1f dB" % (max(peaks.values()) - min(peaks.values())), peaks)
