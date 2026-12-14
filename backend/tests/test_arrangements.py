import json

from app.main import create_app
from fastapi.testclient import TestClient


def test_arrangements_are_files_and_reopen_after_restart(tmp_path):
    data = tmp_path / "data"
    song = {
        "id": "evening-song-123",
        "title": "Evening Song",
        "bpm": 120,
        "meter": "3/4",
        "beats": 3,
        "events": [[0, "Dbmaj9"], [2, "Am7"]],
    }
    base = "/api/arrangements"
    path = data / "songs" / f"{song['id']}.json"
    with TestClient(create_app(data_dir=data)) as client:
        assert client.get(base).json() == []
        assert client.post(base, json={**song, "id": "../outside"}).status_code == 422
        assert client.post(base, json={**song, "events": [[3, "C"]]}).status_code == 422
        initial = {**song, "transpose": 0, "plays": 1}
        assert client.post(base, json=song).json() == initial
        assert json.loads(path.read_text(encoding="utf-8")) == initial
        assert client.patch(f"{base}/{song['id']}", json={"beat": 1, "name": "N"}).status_code == 200
        assert client.patch(f"{base}/{song['id']}", json={"beat": 3, "name": "C"}).status_code == 422
        updated = {**initial, "events": [[0, "Dbmaj9"], [1, "N"], [2, "Am7"]]}
        # A retry from an older browser copy cannot replace the edited file.
        assert client.post(base, json=song).json() == updated
        assert json.loads(path.read_text(encoding="utf-8")) == updated

    with TestClient(create_app(data_dir=data)) as client:
        assert client.get(base).json() == [updated]
        assert client.delete(f"{base}/{song['id']}").status_code == 200
        assert not path.exists()
        assert client.patch(f"{base}/{song['id']}", json={"beat": 1, "name": "C"}).status_code == 404
        assert client.get(base).json() == []


def test_continue_and_save_settings_on_an_existing_song_file(tmp_path):
    song = {
        "id": "half-a-song", "title": "Half a Song", "bpm": 120, "meter": "4/4",
        "beats": 3, "events": [[0, "C/E"], [2, "N"]],
    }
    directory = tmp_path / "songs"
    directory.mkdir()
    path = directory / "half-a-song.json"
    path.write_text(json.dumps(song), encoding="utf-8")
    base = "/api/arrangements/half-a-song"
    settings = {"bpm": 96, "transpose": 2, "plays": 3}
    extension = {"start_beat": 3, "beats": 2, "events": [[0, "Am7"]]}
    with TestClient(create_app(data_dir=tmp_path)) as client:
        assert client.patch(f"{base}/settings", json=settings).json() == {**song, **settings}
        updated = {**song, **settings, "beats": 5, "events": [[0, "C/E"], [2, "N"], [3, "Am7"]]}
        assert client.post(f"{base}/extension", json=extension).json() == updated
        assert client.post(f"{base}/extension", json=extension).json() == updated
        conflict = {**extension, "events": [[0, "F"]]}
        assert client.post(f"{base}/extension", json=conflict).status_code == 409
        assert json.loads(path.read_text(encoding="utf-8")) == updated


def test_trim_selected_bars_and_insert_a_rest_without_changing_retained_chords(tmp_path):
    song = {
        "id": "bar-edit", "title": "Bar Edit", "bpm": 120, "meter": "3/4", "beats": 11,
        "events": [[0, "C"], [3, "D"], [4, "G"], [8, "Am"], [9, "F"]],
    }
    base = "/api/arrangements/bar-edit/bars"
    with TestClient(create_app(data_dir=tmp_path)) as client:
        assert client.post("/api/arrangements", json=song).status_code == 200
        # A partial last row is padded with silence before a new full bar.
        appended = client.patch(base, json={"action": "add", "expected_beats": 11}).json()
        assert appended["beats"] == 15
        assert appended["events"] == [*song["events"], [11, "N"]]
        # Drop a middle bar and both tail rows, including the original partial bar.
        trimmed = client.patch(base, json={"action": "remove", "expected_beats": 15, "bars": [1, 3, 4]}).json()
        assert trimmed["beats"] == 6
        assert trimmed["events"] == [[0, "C"], [3, "G"], [5, "Am"]]
        insert = {"action": "add", "expected_beats": 6, "after_bar": 0}
        inserted = client.patch(base, json=insert).json()
        assert inserted["beats"] == 9
        assert inserted["events"] == [[0, "C"], [3, "N"], [6, "G"], [8, "Am"]]
        assert client.patch(base, json=insert).status_code == 409
        assert client.patch(base, json={"action": "remove", "expected_beats": 9, "bars": [0, 1, 2]}).status_code == 422
        path = tmp_path / "songs" / "bar-edit.json"
        assert json.loads(path.read_text(encoding="utf-8")) == inserted
