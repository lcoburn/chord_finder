import numpy as np

from app.media import ANALYSIS_RATE, decode_mono


def test_pitch_shift_preserves_duration_and_caches(client, mp3, tmp_path, monkeypatch):
    song = client.post("/api/songs", files={"file": ("take.mp3", mp3)}).json()
    base = f"/api/songs/{song['id']}"
    analysis = client.post(f"{base}/analysis").json()
    url = f"{base}/audio?semitones=5"
    assert client.get(url).status_code == 404
    assert client.post(f"{base}/pitch/7").status_code == 422
    assert client.post(f"{base}/pitch/5").json() == {"url": url}
    path = tmp_path / "shifted.mp3"
    path.write_bytes(client.get(url).content)
    samples = np.frombuffer(decode_mono(path), dtype="<f4")
    assert abs(len(samples) / ANALYSIS_RATE - analysis["duration"]) < 0.01
    center = samples[ANALYSIS_RATE // 2:ANALYSIS_RATE * 3 // 2]
    peak_hz = int(np.abs(np.fft.rfft(center * np.hanning(len(center)))).argmax())
    assert abs(peak_hz - 440 * 2 ** (5 / 12)) <= 2
    assert client.get(url, headers={"Range": "bytes=0-9"}).status_code == 206

    def unexpected(*args):
        raise AssertionError("Prepared pitch was regenerated")

    monkeypatch.setattr("app.main.render_shift", unexpected)
    assert client.post(f"{base}/pitch/5").json() == {"url": url}
