import subprocess
import wave

import numpy as np
import pytest

from app.analysis.pipeline import analyze, extract_harmony
from app.analysis.recognition import Harmony, TemplateRecognizer
from app.media import ANALYSIS_RATE


@pytest.fixture
def progression(tmp_path):
    rate = ANALYSIS_RATE
    rng = np.random.default_rng(42)
    samples = np.zeros(rate * 10)
    notes = [(48, 60, 64, 67), (43, 62, 67, 71), (45, 60, 64, 69), (41, 60, 65, 69)]
    for bar, midis in enumerate(notes):
        for beat in range(4):
            time = np.arange(rate // 2) / rate
            freqs = 440 * 2 ** ((np.asarray(midis) - 69) / 12)
            tones = 0.10 * np.sin(2 * np.pi * freqs[:, None] * time).sum(axis=0)
            tones *= np.minimum(time * 180, 1) * np.exp(-3.5 * time)
            tones += 0.17 * rng.normal(size=len(time)) * np.exp(-160 * time)
            start = bar * 2 * rate + beat * len(time)
            samples[start:start + len(time)] = tones
    wav = tmp_path / "progression.wav"
    with wave.open(str(wav), "wb") as file:
        file.setparams((1, 2, rate, 0, "NONE", "not compressed"))
        file.writeframes(np.clip(samples * 32767, -32768, 32767).astype("<i2").tobytes())
    mp3 = tmp_path / "progression.mp3"
    subprocess.run(["ffmpeg", "-v", "error", "-i", str(wav), str(mp3)], check=True)
    return mp3


def test_real_mp3_progression_and_cache(client, progression, monkeypatch):
    song = client.post("/api/songs", files={
        "file": ("progression.mp3", progression.read_bytes()),
    }).json()
    url = f"/api/songs/{song['id']}/analysis"
    result = client.post(url)
    assert result.status_code == 200
    data = result.json()
    assert data["key"] == "C major"
    assert 115 <= data["bpm"] <= 125
    assert len(data["beats"]) >= 12
    assert len(data["waveform"]) == 800
    for i, expected in enumerate(["C", "G", "Am", "F", "N"]):
        midpoint = 2 * i + 1
        chord = next(c for c in data["chords"] if c["start"] <= midpoint < c["end"])
        assert chord["name"] == expected
        assert abs(chord["start"] - 2 * i) < 0.2
        assert 0 <= chord["confidence"] <= 1
        assert not chord["uncertain"]
    assert data["chords"][-1]["end"] == data["duration"]

    def unexpected(*args):
        pytest.fail("A cached track was analyzed twice.")

    monkeypatch.setattr("app.main.analyze", unexpected)
    assert client.post(url).json() == data


def test_silence_has_no_key_or_chord(tmp_path):
    path = tmp_path / "silence.mp3"
    subprocess.run([
        "ffmpeg", "-v", "error", "-f", "lavfi", "-i", "anullsrc=d=1", str(path),
    ], check=True)
    data = analyze(path)
    assert data["key"] is None
    assert data["bpm"] is None
    assert data["beats"] == []
    assert [c["name"] for c in data["chords"]] == ["N"]


def test_real_seventh_is_retained_and_single_note_is_uncertain():
    time = np.arange(2 * ANALYSIS_RATE) / ANALYSIS_RATE
    waves = [0.15 * np.sin(2 * np.pi * 440 * 2 ** ((m - 69) / 12) * time)
             for m in (48, 60, 64, 67, 71)]
    recognizer = TemplateRecognizer()
    seventh = recognizer.recognize(extract_harmony(sum(waves)))
    assert seventh[0]["name"] == "Cmaj7"
    ambiguous = recognizer.recognize(extract_harmony(waves[0]))
    assert ambiguous[0]["uncertain"]


def test_decoder_ignores_short_flashes_but_keeps_clear_changes():
    chroma = np.zeros((12, 100), dtype=np.float32)
    bass = chroma.copy()
    rms = np.ones(100)
    chroma[[0, 4, 7], :42] = 1
    bass[0, :42] = 1
    chroma[[2, 7, 11], 42:66] = 1
    bass[7, 42:66] = 1
    chroma[[0, 4, 7], 66:] = 1
    bass[0, 66:] = 1
    # A short gap between plucks is not a new musical chord.
    rms[14:19] = 0
    result = TemplateRecognizer().recognize(Harmony(chroma, bass, rms, 0.025, 2.5))
    assert [chord["name"] for chord in result] == ["C", "G", "C"]
    assert abs(result[1]["start"] - 1.05) < 0.05
    assert abs(result[1]["end"] - 1.65) < 0.05


def test_quiet_intro_is_not_silence():
    time = np.arange(2 * ANALYSIS_RATE) / ANALYSIS_RATE
    phrase = sum(np.sin(2 * np.pi * 440 * 2 ** ((m - 69) / 12) * time)
                 for m in (53, 60, 65, 69))
    samples = np.concatenate((0.0007 * phrase, 0.045 * phrase))
    result = TemplateRecognizer().recognize(extract_harmony(samples))
    assert result[0]["name"] == "F"
    assert result[0]["start"] == 0
