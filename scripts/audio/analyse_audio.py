import json, os, subprocess, sys, wave
import numpy as np

AUDIO = "/downloads/audio"
CLIPS = "/workspace/nightfall/public/audio/voice"
SR = 24000


def read_wav(path):
    with wave.open(path, "rb") as w:
        sr = w.getframerate()
        data = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
    return sr, data


def decode_ogg(path):
    out = "/tmp/dec.wav"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", path, "-ac", "1", "-ar", str(SR), out], check=True)
    return read_wav(out)


def features(x, sr):
    if len(x) == 0:
        return None
    peak = float(np.max(np.abs(x)))
    rms = float(np.sqrt(np.mean(x ** 2)))
    db = 20 * np.log10(max(peak, 1e-9))
    rms_db = 20 * np.log10(max(rms, 1e-9))
    # frame-wise spectrum for centroid and dominant partial
    n = 2048
    hop = 1024
    if len(x) < n:
        x = np.pad(x, (0, n - len(x)))
    window = np.hanning(n)
    centroids, dominants = [], []
    for start in range(0, len(x) - n, hop):
        frame = x[start:start + n] * window
        if np.max(np.abs(frame)) < 1e-4:
            continue
        spec = np.abs(np.fft.rfft(frame))
        freqs = np.fft.rfftfreq(n, 1 / sr)
        total = spec.sum()
        if total <= 0:
            continue
        centroids.append(float((spec * freqs).sum() / total))
        dominants.append(float(freqs[int(np.argmax(spec))]))
    # onsets for rhythm: frame energy rises above a rolling median
    frame_energy = []
    for start in range(0, len(x) - 512, 256):
        frame_energy.append(float(np.sqrt(np.mean(x[start:start + 512] ** 2))))
    fe = np.array(frame_energy)
    onsets = []
    if len(fe) > 8:
        thresh = np.median(fe) + 1.5 * np.std(fe)
        for i in range(2, len(fe) - 1):
            if fe[i] > thresh and fe[i] > fe[i - 1] * 1.5:
                onsets.append(i * 256 / sr)
    iois = np.diff(onsets) if len(onsets) > 1 else []
    return {
        "seconds": round(len(x) / sr, 2),
        "peak_dbfs": round(db, 1),
        "rms_dbfs": round(rms_db, 1),
        "centroid_hz": round(float(np.median(centroids)) if centroids else 0, 0),
        "dominant_hz": round(float(np.median(dominants)) if dominants else 0, 0),
        "onsets": len(onsets),
        "mean_ioi_s": round(float(np.mean(iois)), 2) if len(iois) else None,
        "ioi_std_s": round(float(np.std(iois)), 2) if len(iois) else None,
    }


report = {}
for f in sorted(os.listdir(AUDIO)):
    if not f.endswith(".wav"):
        continue
    sr, data = read_wav(os.path.join(AUDIO, f))
    report[f.replace("-procedural.wav", "") + ":procedural"] = features(data, sr)

for f in sorted(os.listdir(CLIPS)):
    if not (f.startswith(("crawler", "presence", "nurse", "patient", "warden", "stalker")) and f.endswith(".ogg")):
        continue
    sr, data = decode_ogg(os.path.join(CLIPS, f))
    report[f[:-4] + ":clip"] = features(data, sr)

print(json.dumps(report, indent=1))
