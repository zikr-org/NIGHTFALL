"""ILD from the stereo captures: the level difference a player would steer by."""
import glob, json, os, wave
import numpy as np

SR = 48000


def read(p):
    with wave.open(p, "rb") as w:
        n, ch = w.getnframes(), w.getnchannels()
        d = np.frombuffer(w.readframes(n), dtype=np.int16).astype(np.float32) / 32768
    return d.reshape(-1, 2) if ch == 2 else np.stack([d, d], axis=1)


out = {}
for p in sorted(glob.glob("/tmp/an/ild-*.wav")):
    name = os.path.basename(p)[4:-4]
    d = read(p)[int(0.3 * SR):]
    hop = 480
    frames = len(d) // hop
    energy = np.array([np.sqrt(np.mean(d[i * hop:(i + 1) * hop] ** 2)) for i in range(frames)])
    if energy.max() <= 0:
        out[name] = {"ildDb": None}
        continue
    loud = np.argsort(energy)[-40:]  # the loudest two seconds of the window
    seg = np.concatenate([d[i * hop:(i + 1) * hop] for i in sorted(loud)])
    l = np.sqrt(np.mean(seg[:, 0] ** 2)) + 1e-12
    r = np.sqrt(np.mean(seg[:, 1] ** 2)) + 1e-12
    out[name] = {"ildDb": round(float(20 * np.log10(l / r)), 1),
                 "levelDb": round(float(20 * np.log10(max(l, r))), 1)}
print(json.dumps(out, indent=1))
