from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field

from .analysis.recognition import EDITABLE_QUALITIES, SYMBOL


class ChordEdit(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)

    name: Annotated[str, Field(min_length=1, max_length=24)]
    start: Annotated[float, Field(ge=0)]
    end: Annotated[float, Field(gt=0)]


class CorrectionRequest(BaseModel):
    revision: Annotated[int, Field(ge=0)]
    analysis_model: str | None = None
    chords: Annotated[list[ChordEdit], Field(min_length=1, max_length=20000)]


def corrected_timeline(analysis: dict, edits: list[ChordEdit]) -> list[dict]:
    originals = {(chord["name"], chord["start"], chord["end"]): chord
                 for chord in analysis["chords"]}
    timeline = []
    previous_end = 0.0
    for edit in edits:
        name = edit.name.strip().replace("♯", "#").replace("♭", "b")
        symbol = SYMBOL.fullmatch(name)
        if name != "N" and (symbol is None or symbol[2] not in EDITABLE_QUALITIES):
            raise ValueError(f'“{name}” is not a supported chord symbol. Use a shape such as C, F#m7, G7 or N.')
        start, end = round(edit.start, 4), round(edit.end, 4)
        if start != previous_end or end <= start or end > analysis["duration"]:
            raise ValueError("Chords must cover the song in order without gaps, overlap or zero-length chords.")
        original = originals.get((name, start, end))
        if original is not None:
            timeline.append(original)
        else:
            timeline.append({
                "name": name, "start": start, "end": end, "source": "manual",
                "confidence": None, "uncertain": False,
            })
        previous_end = end
    if previous_end != analysis["duration"]:
        raise ValueError("The final chord must end at the end of the song.")
    return timeline
