"""Measure the sound layer from the captures: ducking, and per-creature band and rhythm.

Reads the WAVs converted from scripts/audio-check.mjs and scripts/creature-probe.mjs runs.
Prints a JSON report; nothing here trusts a claim that a sound exists, it measures the file.
"""
import json
import sys
import wave
import numpy as np
from pathlib import Path

SR = 48000


def read(path):
    with wave.open(str(path), "rb") as handle:
        frames = handle.readframes(handle.getnframes())
        data = np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0
    return data


def band_db(signal, low, high):
    spectrum = np.abs(np.fft.rfft(signal * np.hanning(len(signal))))
    freqs = np.fft.rfftfreq(len(signal), 1 / SR)
    mask = (freqs >= low) & (freqs <= high)
    return 20 * np.log10(np.sqrt(np.mean(spectrum[mask] ** 2)) + 1e-12)


def centroid(signal):
    spectrum = np.abs(np.fft.rfft(signal * np.hanning(len(signal))))
    freqs = np.fft.rfftfreq(len(signal), 1 / SR)
    total = spectrum.sum() + 1e-12
    return float((spectrum * freqs).sum() / total)


def dominant(signal):
    spectrum = np.abs(np.fft.rfft(signal * np.hanning(len(signal))))
    freqs = np.fft.rfftfreq(len(signal), 1 / SR)
    mask = freqs > 25
    return float(freqs[mask][np.argmax(spectrum[mask])])


def onsets(signal, threshold_db=-30.0):
    """Onset times from a rising RMS envelope, in seconds."""
    hop = 480
    frames = len(signal) // hop
    energy = np.array([np.sqrt(np.mean(signal[i * hop:(i + 1) * hop] ** 2) + 1e-12) for i in range(frames)])
    db = 20 * np.log10(energy + 1e-12)
    peak = db.max()
    floor = peak + threshold_db
    times = []
    armed = True
    for i, value in enumerate(db):
        if armed and value > floor:
            times.append(i * hop / SR)
            armed = False
        elif not armed and value < floor - 6:
            armed = True
    return times


def main():
    root = Path("/tmp/an")
    report = {}

    duck = root / "duck-line.wav"
    if duck.exists():
        signal = read(duck)
        baseline = signal[int(0.2 * SR):int(1.1 * SR)]
        during = signal[int(1.4 * SR):int(3.2 * SR)]
        # The corridor hum at 100 Hz is the bed and nothing else: the voice has no energy there.
        report["ducking"] = {
            "hum100_baseline_db": round(band_db(baseline, 90, 110), 1),
            "hum100_during_db": round(band_db(during, 90, 110), 1),
            "drop_db": round(band_db(during, 90, 110) - band_db(baseline, 90, 110), 1),
            "expected_from_duck_stage_db": round(20 * np.log10(0.5), 1),
        }

    creatures = {}
    for path in sorted(root.glob("probe-*.wav")):
        name = path.stem.replace("probe-", "")
        signal = read(path)
        start = int(0.3 * SR)
        body = signal[start:start + int(8.0 * SR)] if len(signal) > start + int(8.0 * SR) else signal
        # Measure only the frames where the creature is actually sounding. A window that is
        # mostly silence reports the noise floor's dominant bin, which is how the nurse and
        # the patient came out sharing 221 Hz.
        hop = 480
        frames = len(body) // hop
        energies = np.array([np.sqrt(np.mean(body[i * hop:(i + 1) * hop] ** 2) + 1e-12) for i in range(frames)])
        loud = energies > max(energies) * 0.25
        if loud.any():
            body = np.concatenate([body[i * hop:(i + 1) * hop] for i in range(frames) if loud[i]])
        times = onsets(body)
        intervals = np.diff(times) if len(times) > 2 else np.array([0.0])
        creatures[name] = {
            "centroid_hz": round(centroid(body), 0),
            "dominant_hz": round(dominant(body), 1),
            "onsets": len(times),
            "mean_interval_s": round(float(np.mean(intervals)), 3) if len(intervals) else None,
            "interval_cv": round(float(np.std(intervals) / (np.mean(intervals) + 1e-9)), 2) if len(intervals) > 1 else None,
        }
    report["creatures"] = creatures

    names = list(creatures)
    pairs = []
    for i in range(len(names)):
        for j in range(i + 1, len(names)):
            a, b = creatures[names[i]], creatures[names[j]]
            centroid_gap = abs(a["centroid_hz"] - b["centroid_hz"]) / max(a["centroid_hz"], b["centroid_hz"])
            dominant_gap = abs(a["dominant_hz"] - b["dominant_hz"]) / max(a["dominant_hz"], b["dominant_hz"])
            pairs.append({
                "pair": f"{names[i]}/{names[j]}",
                "centroid_gap_pct": round(centroid_gap * 100, 1),
                "dominant_gap_pct": round(dominant_gap * 100, 1),
                "both_under_15pct": centroid_gap < 0.15 and dominant_gap < 0.15,
            })
    report["band_separation"] = pairs
    report["closest_pairs"] = sorted(pairs, key=lambda p: min(p["centroid_gap_pct"], p["dominant_gap_pct"]))[:4]

    print(json.dumps(report, indent=1))


if __name__ == "__main__":
    sys.exit(main())
