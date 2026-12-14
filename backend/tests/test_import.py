def test_import_and_seek_mp3(client, mp3):
    response = client.post("/api/songs", files={"file": ("take.mp3", mp3)})
    assert response.status_code == 200
    song = response.json()
    assert (song["title"], song["artist"]) == ("Fixture", "Test band")
    assert 1.99 <= song["duration"] < 2.1
    again = client.post("/api/songs", files={"file": ("same-audio.mp3", mp3)})
    assert again.json() == song
    audio = client.get(f"/api/songs/{song['id']}/audio", headers={"Range": "bytes=10-19"})
    assert audio.status_code == 206
    assert audio.headers["content-range"] == f"bytes 10-19/{len(mp3)}"
    assert audio.content == mp3[10:20]


def test_invalid_file_and_missing_audio(client):
    assert client.post("/api/songs", files={"file": ("track.wav", b"no")}).status_code == 415
    assert client.post("/api/songs", files={"file": ("track.mp3", b"no")}).status_code == 422
    assert client.get("/api/songs/unknown/audio").status_code == 404
