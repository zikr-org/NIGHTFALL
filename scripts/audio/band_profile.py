import json, os, wave
import numpy as np

SR = 24000
PROC = "/downloads/audio"
IDS = ["crawler", "nurse", "patient", "presence", "stalker", "warden"]
BANDS = [(20, 60), (60, 120), (120, 250), (250, 500), (500, 1000), (1000, 2000), (2000, 4000), (4000, 9000)]


def read_wav(path):
    with wave.open(path, "rb") as w:
        return w.getframerate(), np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0


def band_profile(x, sr):
    n, hop = 2048, 1024
    if len(x) < n:
        x = np.pad(x, (0, n - len(x)))
    win = np.hanning(n)
    freqs = np.fft.rfftfreq(n, 1 / sr)
    acc = np.zeros(len(BANDS))
    frames = 0
    for s in range(0, len(x) - n, hop):
        frame = x[s:s + n] * win
        if np.max(np.abs(frame)) < 1e-4:
            continue
        power = np.abs(np.fft.rfft(frame)) ** 2
        for i, (lo, hi) in enumerate(BANDS):
            acc[i] += power[(freqs >= lo) & (freqs < hi)].sum()
        frames += 1
    if frames == 0:
        return None
    acc /= acc.sum()
    return [round(float(v) * 100, 1) for v in acc]


def rhythm(x, sr):
    energy = np.array([float(np.sqrt(np.mean(x[i:i + 512] ** 2))) for i in range(0, len(x) - 512, 256)])
    if len(energy) < 8:
        return None
    th = np.median(energy) + 1.5 * np.std(energy)
    onsets = [i * 256 / sr for i in range(2, len(energy) - 1) if energy[i] > th and energy[i] > energy[i - 1] * 1.5]
    ioi = np.diff(onsets)
    active = energy[energy > np.median(energy)]
    return {
        "onsets": len(onsets),
        "mean_ioi": round(float(np.mean(ioi)), 2) if len(ioi) else None,
        "ioi_sd": round(float(np.std(ioi)), 2) if len(ioi) else None,
        "duty": round(float(np.mean(energy > th)), 3),
        "crest": round(float(np.max(energy) / max(np.mean(active), 1e-9)), 2)
    }


out = {}
for cid in IDS:
    sr, x = read_wav(f"{PROC}/{cid}-procedural.wav")
    out[cid] = {"bands_pct": band_profile(x, sr), "rhythm": rhythm(x, sr)}

print("band edges (Hz):", BANDS)
print(json.dumps(out, indent=1))

print("\nSTALKER vs WARDEN")
a = out["stalker"]["bands_pct"]
b = out["warden"]["bands_pct"]
for i, (lo, hi) in enumerate(BANDS):
    print(f"  {lo:>5}-{hi:<5} Hz  stalker {a[i]:5.1f}%   warden {b[i]:5.1f}%")
