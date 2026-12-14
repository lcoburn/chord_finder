"""Compare MP3 transcriptions to time-aligned Harte chord labels."""

import argparse
import time
from pathlib import Path

import mir_eval
import numpy as np

from app.analysis.pipeline import analyze, configured_recognizer
from app.analysis.recognition import SYMBOL

QUALITIES = {"": "maj", "m": "min", "m7": "min7", "m7b5": "hdim7", "6": "maj6", "m6": "min6"}


def harte(name: str) -> str:
    if name == "N":
        return name
    root, quality, _ = SYMBOL.fullmatch(name).groups()
    return f"{root}:{QUALITIES.get(quality, quality)}"


def evaluate(mp3: Path, lab: Path) -> tuple[dict, float, float]:
    started = time.monotonic()
    result = analyze(mp3, configured_recognizer())
    elapsed = time.monotonic() - started
    boundaries = np.array([(chord["start"], chord["end"]) for chord in result["chords"]])
    predictions = [harte(chord["name"]) for chord in result["chords"]]
    reference, labels = mir_eval.io.load_labeled_intervals(str(lab))
    scores = mir_eval.chord.evaluate(reference, labels, boundaries, predictions)
    return scores, elapsed, result["duration"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("songs", type=Path, nargs="+", help="MP3 files with a sibling .lab reference")
    args = parser.parse_args()
    for path in args.songs:
        scores, elapsed, duration = evaluate(path, path.with_suffix(".lab"))
        print(f"{path.name}: root {scores['root']:.1%}, maj/min {scores['majmin']:.1%}, "
              f"tetrads {scores['tetrads']:.1%}, analysis {elapsed:.1f} s / audio {duration:.1f} s")


if __name__ == "__main__":
    main()
