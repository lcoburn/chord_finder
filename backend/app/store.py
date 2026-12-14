import json
import sqlite3
from contextlib import contextmanager
from pathlib import Path


class Library:
    def __init__(self, directory: Path):
        self.directory = directory.resolve()
        self.audio = self.directory / "audio"
        self.audio.mkdir(parents=True, exist_ok=True)
        with self.connect() as db:
            db.execute("PRAGMA journal_mode=WAL")
            db.execute("""
                CREATE TABLE IF NOT EXISTS songs (
                    id TEXT PRIMARY KEY,
                    filename TEXT NOT NULL,
                    title TEXT NOT NULL,
                    artist TEXT,
                    duration REAL NOT NULL,
                    added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                )
            """)
            db.execute("""
                CREATE TABLE IF NOT EXISTS analyses (
                    song_id TEXT PRIMARY KEY REFERENCES songs(id),
                    result TEXT NOT NULL
                )
            """)
            db.execute("""
                CREATE TABLE IF NOT EXISTS corrections (
                    song_id TEXT PRIMARY KEY REFERENCES analyses(song_id),
                    revision INTEGER NOT NULL,
                    chords TEXT NOT NULL,
                    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                )
            """)

    @contextmanager
    def connect(self):
        db = sqlite3.connect(self.directory / "library.sqlite3")
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        try:
            with db:
                yield db
        finally:
            db.close()

    def song(self, song_id: str) -> dict | None:
        with self.connect() as db:
            row = db.execute("SELECT * FROM songs WHERE id = ?", (song_id,)).fetchone()
            return dict(row) if row else None

    def songs(self) -> list[dict]:
        with self.connect() as db:
            return [dict(row) for row in db.execute(
                "SELECT * FROM songs ORDER BY added_at DESC, title COLLATE NOCASE, id"
            )]

    def add(self, song_id: str, metadata: dict) -> dict:
        with self.connect() as db:
            db.execute("""
                INSERT INTO songs (id, filename, title, artist, duration)
                VALUES (:id, :filename, :title, :artist, :duration)
                ON CONFLICT(id) DO NOTHING
            """, {"id": song_id, **metadata})
        return self.song(song_id)

    def original(self, song_id: str) -> Path:
        return self.audio / f"{song_id}.mp3"

    def shifted(self, song_id: str, semitones: int) -> Path:
        return self.audio / f"{song_id}.pitch-v1.{semitones:+d}.mp3"

    def analysis(self, song_id: str) -> dict | None:
        with self.connect() as db:
            row = db.execute("SELECT result FROM analyses WHERE song_id = ?", (song_id,)).fetchone()
            return json.loads(row["result"]) if row else None

    def save_analysis(self, song_id: str, result: dict, replaces: str | None = None) -> dict:
        with self.connect() as db:
            db.execute("""
                INSERT INTO analyses (song_id, result) VALUES (?, ?)
                ON CONFLICT(song_id) DO UPDATE SET result = excluded.result
                WHERE json_extract(analyses.result, '$.model') = ?
                AND NOT EXISTS (SELECT 1 FROM corrections WHERE song_id = excluded.song_id)
            """, (song_id, json.dumps(result, allow_nan=False), replaces))
        return self.analysis(song_id)

    def corrections(self, song_id: str) -> dict | None:
        with self.connect() as db:
            row = db.execute("""
                SELECT revision, chords, updated_at FROM corrections WHERE song_id = ?
            """, (song_id,)).fetchone()
            return self.decode_corrections(row) if row else None

    @staticmethod
    def decode_corrections(row: sqlite3.Row) -> dict:
        return {**dict(row), "chords": json.loads(row["chords"])}

    def save_corrections(
        self, song_id: str, revision: int, chords: list[dict], analysis_model: str,
    ) -> dict | None:
        payload = json.dumps(chords, allow_nan=False)
        with self.connect() as db:
            db.execute("BEGIN IMMEDIATE")
            model = db.execute(
                "SELECT json_extract(result, '$.model') FROM analyses WHERE song_id = ?", (song_id,)
            ).fetchone()
            if model is None or model[0] != analysis_model:
                return None
            if revision == 0:
                row = db.execute("""
                    INSERT INTO corrections (song_id, revision, chords) VALUES (?, 1, ?)
                    ON CONFLICT(song_id) DO NOTHING
                    RETURNING revision, chords, updated_at
                """, (song_id, payload)).fetchone()
            else:
                row = db.execute("""
                    UPDATE corrections SET chords = ?, revision = revision + 1,
                      updated_at = CURRENT_TIMESTAMP
                    WHERE song_id = ? AND revision = ?
                    RETURNING revision, chords, updated_at
                """, (payload, song_id, revision)).fetchone()
            return self.decode_corrections(row) if row else None
