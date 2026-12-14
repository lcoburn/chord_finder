import csv
import io
import math
from pathlib import Path

from ..media import MediaError, run_media
from .recognition import EDITABLE_QUALITIES, SYMBOL, Harmony


class ChordinoRecognizer:
    version = "chordino-vamp"

    def __init__(self, executable: str):
        self.executable = executable

    def recognize(self, harmony: Harmony, *, source: Path | None = None) -> list[dict]:
        if source is None:
            raise MediaError("Chordino needs the original MP3.")
        try:
            output = run_media(
                self.executable, "-d", "vamp:nnls-chroma:chordino:simplechord", str(source),
                "-w", "csv", "--csv-stdout", timeout=300,
            )
        except MediaError as error:
            raise MediaError("Chordino could not run. Check Sonic Annotator and the NNLS Chroma Vamp plugin.") from error
        return chordino_segments(output.decode("utf-8-sig"), round(harmony.duration, 4))


def chordino_segments(contents: str, duration: float) -> list[dict]:
    changes = {0.0: "N"}
    for row in csv.reader(io.StringIO(contents)):
        if not row:
            continue
        try:
            start = float(row[1])
            name = row[-1].strip()
        except (ValueError, IndexError) as error:
            raise MediaError("Chordino returned unreadable chord timestamps.") from error
        parts = SYMBOL.fullmatch(name)
        if name != "N" and (parts is None or parts[2] not in EDITABLE_QUALITIES):
            raise MediaError(f"Unsupported Chordino label: {name}. Use the default chord dictionary.")
        if math.isfinite(start) and round(start, 4) < duration:
            changes[max(0, round(start, 4))] = name
    if not contents.strip():
        raise MediaError("Chordino returned no results. Check that the NNLS Chroma Vamp plugin is installed.")
    times = sorted(changes)
    segments = []
    for start, end in zip(times, times[1:] + [duration]):
        name = changes[start]
        if segments and segments[-1]["name"] == name:
            segments[-1]["end"] = end
        else:
            segments.append({
                "name": name, "start": start, "end": end,
                "confidence": None, "uncertain": False,
            })
    return segments
