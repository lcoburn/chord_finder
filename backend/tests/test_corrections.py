import pytest

from app.analysis.pipeline import analyze
from app.analysis.recognition import TemplateRecognizer
from app.main import create_app
from fastapi.testclient import TestClient


def test_revisions_validation_and_restart(tmp_path, mp3, monkeypatch):
    calls = []

    def track_analysis(*args):
        calls.append(True)
        return analyze(*args)

    monkeypatch.setattr("app.main.analyze", track_analysis)
    app = create_app(tmp_path / "data", tmp_path / "no-web")
    with TestClient(app) as client:
        song = client.post("/api/songs", files={"file": ("take.mp3", mp3)}).json()
        base = f"/api/songs/{song['id']}"
        initial = client.post(f"{base}/analysis").json()
        duration = initial["duration"]
        revisions = {"revision": 0, "chords": [
            {"name": "F♯m7", "start": 0, "end": 1.1},
            {"name": "N", "start": 1.1, "end": duration},
        ]}
        invalid = {"revision": 0, "chords": [{"name": "C", "start": 0, "end": 1.0}]}
        assert client.put(f"{base}/corrections", json=invalid).status_code == 422
        invalid["chords"][0].update(name="Some chord", end=duration)
        assert client.put(f"{base}/corrections", json=invalid).status_code == 422
        response = client.put(f"{base}/corrections", json=revisions)
        assert response.status_code == 200
        corrected = response.json()
        assert corrected["chords"] == initial["chords"]
        manual = corrected["manual_corrections"]
        assert manual["revision"] == 1
        assert manual["chords"][0] == {
            "name": "F#m7", "start": 0, "end": 1.1,
            "source": "manual", "confidence": None, "uncertain": False,
        }
        assert client.put(f"{base}/corrections", json=revisions).status_code == 409
        revisions["revision"] = 1
        assert client.put(f"{base}/corrections", json=revisions).json()["manual_corrections"]["revision"] == 2
    with TestClient(create_app(tmp_path / "data", tmp_path / "no-web")) as client:
        assert client.get("/api/songs").json() == [song]
        exported = client.get(f"{base}/analysis", params={"download": True})
        assert exported.headers["content-disposition"].startswith("attachment; ")
        assert exported.json()["manual_corrections"]["revision"] == 2
        assert exported.json()["chords"] == initial["chords"]
        assert client.post(f"{base}/analysis").json() == exported.json()
        assert len(calls) == 1


@pytest.mark.parametrize("with_corrections", [False, True])
def test_upgrade_only_reanalyzes_uncorrected_songs(client, mp3, monkeypatch, with_corrections):
    song = client.post("/api/songs", files={"file": ("take.mp3", mp3)}).json()
    base = f"/api/songs/{song['id']}"
    legacy = {"model": TemplateRecognizer.replaces[-1], "duration": 2, "chords": [
        {"name": "C", "start": 0, "end": 0.1},
        {"name": "F", "start": 0.1, "end": 2},
    ]}
    client.app.state.library.save_analysis(song["id"], legacy)
    edits = {"revision": 0, "analysis_model": legacy["model"], "chords": [
        {"name": "Am", "start": 0, "end": 2},
    ]}
    if with_corrections:
        assert client.put(f"{base}/corrections", json=edits).status_code == 200

    calls = []

    def replacement(*_):
        calls.append(True)
        return {**legacy, "model": TemplateRecognizer.version, "chords": [
            {"name": "C", "start": 0, "end": 2},
        ]}

    monkeypatch.setattr("app.main.analyze", replacement)
    response = client.post(f"{base}/analysis").json()
    assert client.post(f"{base}/analysis").json() == response
    if with_corrections:
        assert not calls
        assert response["model"] == legacy["model"]
        assert response["manual_corrections"]["chords"][0]["name"] == "Am"
    else:
        assert len(calls) == 1
        assert response["model"] == TemplateRecognizer.version
        assert client.put(f"{base}/corrections", json=edits).status_code == 409
