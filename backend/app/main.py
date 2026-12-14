import hashlib
import os
from contextlib import asynccontextmanager
from pathlib import Path
from tempfile import NamedTemporaryFile
from threading import Lock
from typing import Annotated

from fastapi import FastAPI, HTTPException, Path as ParamPath, Query, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .analysis.pipeline import analyze, configured_recognizer
from .analysis.recognition import ChordRecognizer, TemplateRecognizer
from .arrangements import (
    ID_PATTERN, Arrangement, ArrangementConflict, ArrangementFiles, ArrangementSettings, BarEdit, BeatEdit, Extension,
)
from .corrections import CorrectionRequest, corrected_timeline
from .media import MediaError, probe_mp3, render_shift
from .store import Library

MAX_UPLOAD = 128 * 1024 * 1024
ROOT = Path(__file__).resolve().parents[2]
ArrangementId = Annotated[str, ParamPath(pattern=ID_PATTERN)]


def create_app(
    data_dir: Path | None = None,
    web_dir: Path | None = None,
    recognizer: ChordRecognizer | None = None,
) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.library = Library(data_dir or Path(os.environ.get("UKE_DATA_DIR", ROOT / "data")))
        app.state.arrangements = ArrangementFiles(app.state.library.directory / "songs")
        yield

    app = FastAPI(title="Uke Track", lifespan=lifespan)
    model = recognizer if recognizer is not None else configured_recognizer()
    replaced_models = model.replaces if isinstance(model, TemplateRecognizer) else ()
    analysis_lock = Lock()
    pitch_lock = Lock()

    def find_song(song_id: str) -> dict:
        song = app.state.library.song(song_id)
        if song is None:
            raise HTTPException(404, "Song not found.")
        return song

    @app.get("/api/health")
    def health():
        return {"ok": True}

    @app.get("/api/arrangements")
    def arrangements() -> list[Arrangement]:
        try:
            return app.state.arrangements.list()
        except OSError as error:
            raise HTTPException(500, "Could not read the songs folder.") from error

    @app.post("/api/arrangements")
    def save_arrangement(song: Arrangement) -> Arrangement:
        try:
            return app.state.arrangements.create(song)
        except ValueError as error:
            raise HTTPException(409, "An unreadable song file already has that ID.") from error
        except OSError as error:
            raise HTTPException(500, "Could not save to the songs folder.") from error

    @app.patch("/api/arrangements/{song_id}")
    def edit_arrangement(song_id: ArrangementId, edit: BeatEdit) -> Arrangement:
        try:
            updated = app.state.arrangements.edit(song_id, edit)
        except ValueError as error:
            raise HTTPException(422, str(error)) from error
        except OSError as error:
            raise HTTPException(500, "Could not update the song file.") from error
        if updated is None:
            raise HTTPException(404, "This arrangement is no longer in the songs folder.")
        return updated

    @app.patch("/api/arrangements/{song_id}/settings")
    def arrangement_settings(song_id: ArrangementId, settings: ArrangementSettings) -> Arrangement:
        try:
            updated = app.state.arrangements.settings(song_id, settings)
        except ValueError as error:
            raise HTTPException(422, str(error)) from error
        except OSError as error:
            raise HTTPException(500, "Could not update the song file.") from error
        if updated is None:
            raise HTTPException(404, "This arrangement is no longer in the songs folder.")
        return updated

    @app.patch("/api/arrangements/{song_id}/bars")
    def edit_arrangement_bars(song_id: ArrangementId, edit: BarEdit) -> Arrangement:
        try:
            updated = app.state.arrangements.edit_bars(song_id, edit)
        except ArrangementConflict as error:
            raise HTTPException(409, str(error)) from error
        except ValueError as error:
            raise HTTPException(422, str(error)) from error
        except OSError as error:
            raise HTTPException(500, "Could not save the bars to the song file.") from error
        if updated is None:
            raise HTTPException(404, "This arrangement is no longer in the songs folder.")
        return updated

    @app.post("/api/arrangements/{song_id}/extension")
    def extend_arrangement(song_id: ArrangementId, extension: Extension) -> Arrangement:
        try:
            updated = app.state.arrangements.extend(song_id, extension)
        except ArrangementConflict as error:
            raise HTTPException(409, str(error)) from error
        except ValueError as error:
            raise HTTPException(422, str(error)) from error
        except OSError as error:
            raise HTTPException(500, "Could not save the continuation to the song file.") from error
        if updated is None:
            raise HTTPException(404, "This arrangement is no longer in the songs folder.")
        return updated

    @app.delete("/api/arrangements/{song_id}")
    def delete_arrangement(song_id: ArrangementId):
        try:
            app.state.arrangements.delete(song_id)
        except OSError as error:
            raise HTTPException(500, "Could not delete the song file.") from error
        return {"deleted": True}

    @app.get("/api/songs")
    def songs():
        return app.state.library.songs()

    @app.post("/api/songs")
    def upload(file: UploadFile):
        filename = (file.filename or "").replace("\\", "/").rsplit("/", 1)[-1]
        if Path(filename).suffix.lower() != ".mp3":
            raise HTTPException(415, "Choose an MP3 file.")
        library: Library = app.state.library
        digest = hashlib.sha256()
        size = 0
        with NamedTemporaryFile(dir=library.audio, suffix=".mp3", delete=False) as buffer:
            temporary = Path(buffer.name)
        try:
            with temporary.open("wb") as buffer:
                while chunk := file.file.read(1024 * 1024):
                    size += len(chunk)
                    if size > MAX_UPLOAD:
                        raise HTTPException(413, "MP3 files must be 128 MB or smaller.")
                    digest.update(chunk)
                    buffer.write(chunk)
            song_id = digest.hexdigest()
            existing = library.song(song_id)
            if existing and library.original(song_id).is_file():
                return existing
            try:
                metadata = probe_mp3(temporary, filename)
            except MediaError as error:
                raise HTTPException(422, str(error)) from error
            temporary.replace(library.original(song_id))
            return library.add(song_id, metadata)
        finally:
            temporary.unlink(missing_ok=True)

    @app.get("/api/songs/{song_id}/audio")
    def audio(song_id: str, semitones: Annotated[int, Query(ge=-6, le=6)] = 0):
        find_song(song_id)
        library: Library = app.state.library
        path = library.shifted(song_id, semitones) if semitones else library.original(song_id)
        if not path.is_file():
            message = ("Prepare this pitch before playing it." if semitones else
                       "The original MP3 is missing. Import it again to restore it.")
            raise HTTPException(404, message)
        return FileResponse(path, media_type="audio/mpeg")

    @app.post("/api/songs/{song_id}/pitch/{semitones}")
    def prepare_pitch(song_id: str, semitones: Annotated[int, ParamPath(ge=-6, le=6)]):
        song = find_song(song_id)
        original_url = f"/api/songs/{song_id}/audio"
        if semitones == 0:
            return {"url": original_url}
        library: Library = app.state.library
        destination = library.shifted(song_id, semitones)
        if not destination.is_file():
            with pitch_lock:
                if not destination.is_file():
                    original = library.original(song_id)
                    if not original.is_file():
                        raise HTTPException(404, "The original MP3 is missing.")
                    analysis = library.analysis(song_id)
                    duration = analysis["duration"] if analysis else song["duration"]
                    with NamedTemporaryFile(dir=library.audio, suffix=".mp3", delete=False) as buffer:
                        temporary = Path(buffer.name)
                    try:
                        render_shift(original, temporary, semitones, duration)
                        temporary.replace(destination)
                    except MediaError as error:
                        raise HTTPException(422, str(error)) from error
                    finally:
                        temporary.unlink(missing_ok=True)
        return {"url": f"{original_url}?semitones={semitones}"}

    @app.get("/api/songs/{song_id}/analysis")
    def read_analysis(song_id: str, download: bool = False):
        song = find_song(song_id)
        library: Library = app.state.library
        result = library.analysis(song_id)
        if result is None:
            raise HTTPException(404, "This song has not been analyzed yet.")
        data = {**result, "song": song, "manual_corrections": library.corrections(song_id)}
        if download:
            return JSONResponse(data, headers={
                "Content-Disposition": f'attachment; filename="uke-track-{song_id[:12]}.json"',
            })
        return data

    @app.post("/api/songs/{song_id}/analysis")
    def analyze_song(song_id: str):
        song = find_song(song_id)
        library: Library = app.state.library

        def needs_analysis(result: dict | None) -> bool:
            return result is None or (
                result["model"] in replaced_models
                and library.corrections(song_id) is None
            )

        result = library.analysis(song_id)
        if needs_analysis(result):
            with analysis_lock:
                result = library.analysis(song_id)
                if needs_analysis(result):
                    previous_model = result["model"] if result else None
                    try:
                        result = analyze(library.original(song_id), model)
                    except MediaError as error:
                        raise HTTPException(422, str(error)) from error
                    result = library.save_analysis(song_id, result, previous_model)
        return {**result, "song": song, "manual_corrections": library.corrections(song_id)}

    @app.put("/api/songs/{song_id}/corrections")
    def correct_song(song_id: str, edits: CorrectionRequest):
        song = find_song(song_id)
        library: Library = app.state.library
        result = library.analysis(song_id)
        if result is None:
            raise HTTPException(409, "Analyze the song before correcting its chords.")
        changed = "This song changed in another tab. Reload the latest chords and try again."
        if edits.analysis_model is not None and edits.analysis_model != result["model"]:
            raise HTTPException(409, changed)
        try:
            timeline = corrected_timeline(result, edits.chords)
        except ValueError as error:
            raise HTTPException(422, str(error)) from error
        corrections = library.save_corrections(song_id, edits.revision, timeline, result["model"])
        if corrections is None:
            raise HTTPException(409, changed)
        return {**result, "song": song, "manual_corrections": corrections}

    assets = web_dir or ROOT / "frontend" / "dist"
    if assets.is_dir():
        app.mount("/", StaticFiles(directory=assets, html=True), name="frontend")
    return app


app = create_app()
