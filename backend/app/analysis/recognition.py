import math
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

import numpy as np
from scipy.ndimage import median_filter

NOTES = ("C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B")
QUALITIES = {
    "": (0, 4, 7), "m": (0, 3, 7), "7": (0, 4, 7, 10),
    "maj7": (0, 4, 7, 11), "m7": (0, 3, 7, 10), "m7b5": (0, 3, 6, 10),
    "dim": (0, 3, 6), "aug": (0, 4, 8), "sus2": (0, 2, 7), "sus4": (0, 5, 7),
}
EDITABLE_QUALITIES = {*QUALITIES, "6", "m6"}
NOTE = r"[A-G][#b]?"
SYMBOL = re.compile(rf"({NOTE})([^/]*)(?:/({NOTE}))?")
LABELS = [root + quality for root in NOTES for quality in QUALITIES] + ["N"]


@dataclass(frozen=True)
class Harmony:
    chroma: np.ndarray
    bass: np.ndarray
    rms: np.ndarray
    frame_seconds: float
    duration: float
    beat_seconds: float | None = None
    key: str | None = None


class ChordRecognizer(Protocol):
    version: str

    def recognize(self, harmony: Harmony, *, source: Path | None = None) -> list[dict]:
        """Return ordered segments in source seconds with optional confidence."""
        ...


def unit_columns(values: np.ndarray) -> np.ndarray:
    return values / np.maximum(np.linalg.norm(values, axis=0), 1e-8)


def chord_templates() -> tuple[np.ndarray, np.ndarray]:
    templates, complexity = [], []
    for root in range(12):
        for quality, intervals in QUALITIES.items():
            template = np.zeros(12, dtype=np.float32)
            template[(root + np.asarray(intervals)) % 12] = (
                [1.0, 0.92, 0.82, 0.77] if len(intervals) == 4 else [1.0, 0.92, 0.82]
            )
            templates.append(template)
            # Melody notes can look like extensions or suspensions when folded
            # into chroma. Require more evidence for those labels than a triad.
            if len(intervals) == 4:
                complexity.append(0.025)
            elif quality in {"dim", "aug", "sus2", "sus4"}:
                complexity.append(0.055)
            else:
                complexity.append(0.0)
    return unit_columns(np.asarray(templates).T).T, np.asarray(complexity, dtype=np.float32)


class TemplateRecognizer:
    version = "chroma-templates-v3"
    replaces = ("chroma-templates-v1", "chroma-templates-v2")

    def recognize(self, harmony: Harmony, *, source: Path | None = None) -> list[dict]:
        templates, complexity = chord_templates()
        chroma = unit_columns(median_filter(harmony.chroma, size=(1, 5), mode="nearest"))
        bass = median_filter(harmony.bass, size=(1, 5), mode="nearest")
        # A low note is useful root evidence when there is a real bass part.
        # Don't give normalized low-frequency bleed the same weight.
        bass_share = bass.sum(axis=0) / np.maximum(harmony.chroma.sum(axis=0), 1e-8)
        scores = templates @ chroma
        scores += (
            np.repeat(unit_columns(bass), len(QUALITIES), axis=0)
            * (0.14 * np.clip(bass_share / 0.25, 0, 1))
        )
        scores -= complexity[:, None]
        if harmony.key is not None:
            tonic, mode = harmony.key.split()
            degrees = (0, 2, 4, 5, 7, 9, 11) if mode == "major" else (0, 2, 3, 5, 7, 8, 10)
            outside_scale = np.ones(12, dtype=bool)
            outside_scale[(NOTES.index(tonic) + np.asarray(degrees)) % 12] = False
            scores -= 0.055 * (templates[:, outside_scale] > 0).sum(axis=1, keepdims=True)
        quiet = harmony.rms < max(0.00025, float(np.max(harmony.rms)) * 0.007)
        # A soft chord score during quiet frames can bridge gaps between plucks.
        scores[:, quiet] = 0.22
        scores = np.vstack((scores, np.where(quiet, 0.95, 0.52)))
        minimum_seconds = min(0.8, max(0.5, 0.9 * (harmony.beat_seconds or 0.6)))
        path = smooth_path(
            scores,
            minimum_frames=math.ceil(minimum_seconds / harmony.frame_seconds + 0.5),
            change_cost=0.09 / harmony.frame_seconds,
        )

        # CQT frames are centred. A change lives halfway between the adjacent centres.
        changes = np.flatnonzero(path[1:] != path[:-1]) + 1
        edges = np.r_[0, changes, len(path)]
        times = np.r_[0.0, (changes - 0.5) * harmony.frame_seconds, harmony.duration]
        segments = []
        for i, (start, end) in enumerate(zip(edges[:-1], edges[1:])):
            label = path[start]
            observed = scores[label, start:end]
            alternatives = np.delete(scores[:, start:end], label, axis=0).max(axis=0)
            fit = np.clip((observed - 0.55) / 0.45, 0, 1)
            separation = np.clip((observed - alternatives) / 0.15, 0, 1)
            confidence = float(np.mean(0.55 * fit + 0.45 * separation))
            segments.append({
                "name": LABELS[label],
                "start": round(float(times[i]), 4),
                "end": round(float(times[i + 1]), 4),
                "confidence": round(confidence, 3),
                "uncertain": confidence < 0.55,
            })
        return segments


def smooth_path(scores: np.ndarray, minimum_frames: int, change_cost: float) -> np.ndarray:
    """Decode timestamped chords with a minimum dwell and a cost for changing."""
    states, frames = scores.shape
    dwell = min(minimum_frames, frames)
    starts = np.zeros((frames + 1, states), dtype=bool)
    winner = np.empty(frames + 1, dtype=np.int16)
    best = np.empty(frames + 1)
    window = scores[:, :dwell].sum(axis=1, dtype=float)
    ending = window.copy()
    winner[dwell] = ending.argmax()
    best[dwell] = ending[winner[dwell]]
    for stop in range(dwell + 1, frames + 1):
        frame = scores[:, stop - 1]
        ending += frame
        window += frame - scores[:, stop - dwell - 1]
        if stop >= 2 * dwell:
            # Start a new chord covering the last dwell frames, or continue
            # the already-valid chord from the previous frame.
            change = best[stop - dwell] + window - change_cost
            starts[stop] = change > ending
            ending = np.maximum(ending, change)
        winner[stop] = ending.argmax()
        best[stop] = ending[winner[stop]]

    path = np.empty(frames, dtype=np.int16)
    stop = frames
    label = winner[stop]
    while stop > dwell:
        if starts[stop, label]:
            path[stop - dwell:stop] = label
            stop -= dwell
            label = winner[stop]
        else:
            stop -= 1
            path[stop] = label
    path[:dwell] = label
    return path
