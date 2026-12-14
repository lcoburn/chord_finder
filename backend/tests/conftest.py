import subprocess

import pytest
from fastapi.testclient import TestClient

from app.main import create_app


@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(tmp_path / "data", tmp_path / "no-web")) as client:
        yield client


@pytest.fixture
def mp3(tmp_path):
    path = tmp_path / "test.mp3"
    subprocess.run([
        "ffmpeg", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=2",
        "-metadata", "title=Fixture", "-metadata", "artist=Test band", str(path),
    ], check=True)
    return path.read_bytes()
