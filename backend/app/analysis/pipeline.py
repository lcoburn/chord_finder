import os
from dataclasses import replace
from pathlib import Path

import librosa
import numpy as np

from ..media import ANALYSIS_RATE, MAX_DURATION, MediaError, decode_mono
from .chordino import ChordinoRecognizer
from .recognition import NOTES, ChordRecognizer, Harmony, TemplateRecognizer

HOP = 512
DEFAULT_RECOGNIZER = TemplateRecognizer()
FEATURE_VERSION = "librosa-features-v2"
KEY_PROFILES = np.array([
    [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
    [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
])


def configured_recognizer() -> ChordRecognizer:
    executable = os.environ.get("UKE_CHORDINO")
    return ChordinoRecognizer(executable) if executable else DEFAULT_RECOGNIZER


def waveform(samples: np.ndarray) -> list[float]:
    bucket_count = min(800, len(samples))
    edges = np.linspace(0, len(samples), bucket_count + 1, dtype=int)
    peaks = np.maximum.reduceat(np.abs(samples), edges[:-1])
    peaks /= max(float(peaks.max()), 0.001)
    return np.round(peaks.astype(float), 3).tolist()


def estimate_key(chroma: np.ndarray) -> str | None:
    profile = chroma.mean(axis=1)
    centered = profile - profile.mean()
    if np.linalg.norm(centered) < 1e-7:
        return None
    correlations = []
    for template in KEY_PROFILES:
        template = template - template.mean()
        correlations.extend(
            np.dot(centered, np.roll(template, offset))
            / (np.linalg.norm(centered) * np.linalg.norm(template))
            for offset in range(12)
        )
    index = int(np.argmax(correlations))
    return f"{NOTES[index % 12]} {'minor' if index >= 12 else 'major'}"


def extract_harmony(samples: np.ndarray) -> Harmony:
    rms = librosa.feature.rms(y=samples, hop_length=HOP)[0]
    duration = len(samples) / ANALYSIS_RATE
    if np.max(rms) < 0.00025:
        empty = np.zeros((12, len(rms)), dtype=np.float32)
        return Harmony(empty, empty, rms, HOP / ANALYSIS_RATE, duration)
    # Pad very short imports for the lowest CQT filters, retaining only original frames.
    padded = librosa.util.fix_length(samples, size=max(len(samples), 16384))
    tuning = librosa.estimate_tuning(y=padded, sr=ANALYSIS_RATE, fmin=40)
    cqt = np.abs(librosa.cqt(
        padded, sr=ANALYSIS_RATE, hop_length=HOP, n_bins=84, tuning=tuning,
    ))[:, :len(rms)]
    # Suppress skirts around strong CQT peaks before folding octaves. Otherwise
    # leakage from a root can look like its major seventh at the octave boundary.
    padded_cqt = np.pad(cqt, ((1, 1), (0, 0)))
    neighbors = np.maximum(padded_cqt[:-2], padded_cqt[2:])
    peaks = np.maximum(cqt - 0.8 * neighbors, 0)
    chroma_octaves = peaks.reshape(7, 12, -1) ** 0.8
    chroma = chroma_octaves.sum(axis=0)
    bass = chroma_octaves[:2].sum(axis=0)
    return Harmony(chroma, bass, rms, HOP / ANALYSIS_RATE, duration)


def analyze(
    path: Path, recognizer: ChordRecognizer = DEFAULT_RECOGNIZER,
) -> dict:
    samples = np.frombuffer(decode_mono(path), dtype="<f4")
    if not len(samples) or len(samples) / ANALYSIS_RATE > MAX_DURATION:
        raise MediaError("The decoded track is empty or longer than 45 minutes.")
    harmony = extract_harmony(samples)
    tempo, beats = librosa.beat.beat_track(y=samples, sr=ANALYSIS_RATE, hop_length=HOP)
    bpm = float(np.asarray(tempo).reshape(-1)[0])
    times = librosa.frames_to_time(beats, sr=ANALYSIS_RATE, hop_length=HOP)
    harmony = replace(
        harmony, key=estimate_key(harmony.chroma),
        beat_seconds=60 / bpm if bpm > 0 and len(beats) > 1 else None,
    )
    chords = recognizer.recognize(harmony, source=path)
    pitched = any(chord["name"] != "N" for chord in chords)
    return {
        "schema_version": 1,
        "model": recognizer.version,
        "feature_version": FEATURE_VERSION,
        "duration": round(harmony.duration, 4),
        "bpm": round(bpm, 1) if bpm > 0 else None,
        "key": harmony.key if pitched else None,
        "beats": [round(float(t), 4) for t in times if t < harmony.duration],
        "waveform": waveform(samples),
        "chords": chords,
    }
