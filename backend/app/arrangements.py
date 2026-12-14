from collections.abc import Callable
from pathlib import Path
from tempfile import NamedTemporaryFile
from threading import Lock
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, model_validator

from .analysis.recognition import EDITABLE_QUALITIES, SYMBOL


ID_PATTERN = r"^[a-z0-9][a-z0-9_-]{0,95}$"
MAX_BEATS = 4096
BEATS_PER_BAR = {"2/4": 2, "3/4": 3, "4/4": 4, "5/4": 5, "6/8": 2, "7/4": 7}
PLAYING_QUALITIES = EDITABLE_QUALITIES | {
    "sus", "+", "°", "ø", "ø7", "dim7", "°7", "aug7", "augMaj7", "mMaj7",
    "7sus2", "7sus4", "9", "maj9", "m9", "mMaj9", "add9", "madd9", "7b9",
    "7#9", "9sus4",
}


def validate_chord(name: str) -> str:
    parts = SYMBOL.fullmatch(name)
    if name != "N" and (parts is None or parts[2] not in PLAYING_QUALITIES):
        raise ValueError(f"Unsupported chord symbol: {name}")
    return name


Beat = Annotated[int, Field(ge=0, lt=MAX_BEATS)]
Chord = Annotated[str, Field(min_length=1, max_length=24), AfterValidator(validate_chord)]
Tempo = Annotated[int, Field(ge=30, le=300)]
Transpose = Annotated[int, Field(ge=-12, le=12)]
Plays = Annotated[int, Field(ge=1, le=64)]
SongTitle = Annotated[str, Field(min_length=1, max_length=100)]
Meter = Literal["2/4", "3/4", "4/4", "5/4", "6/8", "7/4"]
BeatCount = Annotated[int, Field(gt=0, le=MAX_BEATS)]
Events = Annotated[list[tuple[Beat, Chord]], Field(max_length=MAX_BEATS)]
Percent = Annotated[int, Field(ge=0, le=100)]
RhythmPattern = Literal[
    "rest", "bum", "cha", "both", "cha-bum", "bum-bum", "cha-cha",
    "bum-bum-bum", "bum-bum-cha", "bum-cha-bum", "bum-cha-cha",
    "cha-bum-bum", "cha-bum-cha", "cha-cha-bum", "cha-cha-cha",
]


class SoundSetup(BaseModel):
    instrument: Literal["church", "hammond", "harmonium", "shruti", "accordion", "ambient", "dream"]
    volume: Percent
    octave: Literal[-1, 0, 1]
    reverb: Percent
    transition: Annotated[int, Field(ge=20, le=500)]
    drone: bool


class RhythmEdit(BaseModel):
    sound: RhythmPattern | None = Field(default=None, exclude_if=lambda value: value is None)
    accent: bool | None = Field(default=None, exclude_if=lambda value: value is None)


class RhythmSetup(BaseModel):
    model_config = ConfigDict(serialize_by_alias=True)

    mode: Literal["original", "tone"]
    playback: bool
    preset: Literal["Walking", "Marching", "Military march", "Backbeat", "Swing", "Shuffle", "Waltz"]
    sound: Literal["drum", "wood", "brush", "foot"]
    bum: Percent
    cha: Percent
    cha_offset: Annotated[int, Field(alias="chaOffset", ge=-55, le=55)]
    swing: Annotated[int, Field(ge=50, le=75)]
    human: Percent
    accent: Percent
    edits: dict[Annotated[int, Field(ge=2, le=7)], dict[Annotated[int, Field(ge=0, lt=7)], RhythmEdit]]


class SongSetup(BaseModel):
    sound: SoundSetup
    rhythm: RhythmSetup
    tray: list[Chord]
    hold_to_play: bool


def check_events(events: Events, beats: int):
    previous = -1
    for beat, _ in events:
        if not previous < beat < beats:
            raise ValueError("Chord changes must be on distinct beats within the arrangement, in order.")
        previous = beat


class Arrangement(BaseModel):
    id: Annotated[str, Field(pattern=ID_PATTERN)]
    title: SongTitle
    bpm: Tempo
    meter: Meter
    beats: Annotated[int, Field(ge=0, le=MAX_BEATS)]
    events: Events
    transpose: Transpose = 0
    plays: Plays = 1
    setup: SongSetup | None = Field(default=None, exclude_if=lambda value: value is None)

    @model_validator(mode="after")
    def check_grid(self):
        if self.beats == 0 and self.setup is None:
            raise ValueError("A blank song needs its saved setup.")
        check_events(self.events, self.beats)
        return self


class BeatEdit(BaseModel):
    beat: Beat
    name: Chord | None


class ArrangementSettings(BaseModel):
    bpm: Tempo
    transpose: Transpose
    plays: Plays
    title: SongTitle | None = None
    meter: Meter | None = None
    setup: SongSetup | None = None

    def changes(self) -> dict:
        return {field: value for field, value in self if value is not None}


class Extension(BaseModel):
    start_beat: Beat
    beats: BeatCount
    events: Events
    setup: SongSetup | None = None
    settings: ArrangementSettings | None = None

    @model_validator(mode="after")
    def check_grid(self):
        if not self.events or self.start_beat + self.beats > MAX_BEATS:
            raise ValueError("The continuation must contain a change and fit within the song length limit.")
        if self.settings is not None and self.start_beat != 0:
            raise ValueError("Only the first take can change the song settings while recording.")
        check_events(self.events, self.beats)
        return self


class AddBar(BaseModel):
    action: Literal["add"]
    expected_beats: BeatCount
    after_bar: Beat | None = None


class RemoveBars(BaseModel):
    action: Literal["remove"]
    expected_beats: BeatCount
    bars: Annotated[set[Beat], Field(min_length=1, max_length=MAX_BEATS)]


BarEdit = Annotated[AddBar | RemoveBars, Field(discriminator="action")]


class ArrangementConflict(ValueError):
    pass


def remap_beats(song: Arrangement, positions: list[int | None]) -> Arrangement:
    changes = dict(song.events)
    held = []
    chord = "N"
    for beat in range(song.beats):
        chord = changes.get(beat, chord)
        held.append(chord)

    events = []
    previous = "N"
    for beat, original in enumerate(positions):
        chord = "N" if original is None else held[original]
        if chord != previous or original in changes:
            events.append((beat, chord))
        previous = chord
    return song.model_copy(update={"beats": len(positions), "events": events})


class ArrangementFiles:
    def __init__(self, directory: Path):
        self.directory = directory
        self.lock = Lock()

    @staticmethod
    def _read(path: Path) -> Arrangement | None:
        try:
            song = Arrangement.model_validate_json(path.read_bytes())
        except FileNotFoundError:
            return None
        if song.id != path.stem:
            raise ValueError("The arrangement ID does not match its filename.")
        return song

    def _write(self, path: Path, arrangement: Arrangement):
        self.directory.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(dir=self.directory, suffix=".tmp", delete=False) as buffer:
            temporary = Path(buffer.name)
        try:
            temporary.write_text(arrangement.model_dump_json(indent=2) + "\n", encoding="utf-8")
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)

    def list(self) -> list[Arrangement]:
        songs = []
        with self.lock:
            try:
                paths = list(self.directory.iterdir())
            except FileNotFoundError:
                return []
            for path in paths:
                if path.suffix != ".json" or not path.is_file():
                    continue
                try:
                    modified = path.stat().st_mtime_ns
                    song = self._read(path)
                except (ValueError, FileNotFoundError):
                    continue
                if song is not None:
                    songs.append((modified, song))
        return [song for _, song in sorted(songs, key=lambda entry: (entry[0], entry[1].id), reverse=True)]

    def create(self, song: Arrangement) -> Arrangement:
        path = self.directory / f"{song.id}.json"
        with self.lock:
            existing = self._read(path)
            if existing is not None:
                return existing
            self._write(path, song)
        return song

    def _update(self, song_id: str, change: Callable[[Arrangement], Arrangement]) -> Arrangement | None:
        path = self.directory / f"{song_id}.json"
        with self.lock:
            song = self._read(path)
            if song is None:
                return None
            updated = change(song)
            if updated != song:
                self._write(path, updated)
        return updated

    def edit(self, song_id: str, edit: BeatEdit) -> Arrangement | None:
        def change(song: Arrangement) -> Arrangement:
            if edit.beat >= song.beats:
                raise ValueError("That beat is outside the arrangement.")
            events = dict(song.events)
            if edit.name is None:
                events.pop(edit.beat, None)
            else:
                events[edit.beat] = edit.name
            return song.model_copy(update={"events": sorted(events.items())})
        return self._update(song_id, change)

    def settings(self, song_id: str, settings: ArrangementSettings) -> Arrangement | None:
        return self._update(song_id, lambda song: song.model_copy(update=settings.changes()))

    def edit_bars(self, song_id: str, edit: BarEdit) -> Arrangement | None:
        def change(song: Arrangement) -> Arrangement:
            if song.beats != edit.expected_beats:
                raise ArrangementConflict("The song’s length changed. Reload the arrangement before editing its bars.")
            width = BEATS_PER_BAR[song.meter]
            count = (song.beats + width - 1) // width
            positions: list[int | None] = list(range(song.beats))
            if isinstance(edit, AddBar):
                if edit.after_bar is not None and edit.after_bar >= count:
                    raise ValueError("That bar is outside the arrangement.")
                start = (count if edit.after_bar is None else edit.after_bar + 1) * width
                if max(start, song.beats) + width > MAX_BEATS:
                    raise ValueError("There is no room for another full bar.")
                positions[start:start] = [None] * (width + max(0, start - song.beats))
            else:
                if max(edit.bars) >= count:
                    raise ValueError("A selected bar is outside the arrangement.")
                if len(edit.bars) == count:
                    raise ValueError("Keep at least one bar, or delete the entire arrangement.")
                positions = [beat for beat in range(song.beats) if beat // width not in edit.bars]
            return remap_beats(song, positions)

        return self._update(song_id, change)

    def extend(self, song_id: str, extension: Extension) -> Arrangement | None:
        end = extension.start_beat + extension.beats
        events = [(beat + extension.start_beat, chord) for beat, chord in extension.events]

        def append(song: Arrangement) -> Arrangement:
            if song.beats == extension.start_beat:
                changes = extension.settings.changes() if extension.settings else {}
                if extension.setup is not None:
                    changes["setup"] = extension.setup
                return song.model_copy(update={**changes, "beats": end, "events": [*song.events, *events]})
            previous = [(beat, chord) for beat, chord in song.events if extension.start_beat <= beat < end]
            if song.beats >= end and previous == events:
                return song  # A retry of a continuation already written to disk.
            raise ArrangementConflict("The song’s length changed. Reload it before continuing.")

        return self._update(song_id, append)

    def delete(self, song_id: str):
        with self.lock:
            (self.directory / f"{song_id}.json").unlink(missing_ok=True)
