import json
import math
import subprocess
from pathlib import Path


class MediaError(Exception):
    pass


ANALYSIS_RATE = 22050
MAX_DURATION = 45 * 60


def run_media(program: str, *arguments: str, timeout: int = 120) -> bytes:
    try:
        return subprocess.run(
            [program, *arguments], capture_output=True, check=True, timeout=timeout
        ).stdout
    except FileNotFoundError as error:
        raise MediaError(f"{program} is not installed.") from error
    except subprocess.TimeoutExpired as error:
        raise MediaError(f"{program} took too long to process the audio.") from error
    except subprocess.CalledProcessError as error:
        raise MediaError(f"{program} could not read or process this audio.") from error


def probe_mp3(path: Path, filename: str) -> dict:
    info = json.loads(run_media(
        "ffprobe", "-v", "error", "-f", "mp3", "-show_format", "-show_streams",
        "-of", "json", str(path),
    ))
    stream = next((stream for stream in info.get("streams", [])
                   if stream.get("codec_type") == "audio"), {})
    audio_format = info.get("format", {})
    duration = float(audio_format.get("duration", 0))
    if stream.get("codec_name") != "mp3" or not math.isfinite(duration) or duration <= 0:
        raise MediaError("Choose an MP3 with a readable audio track.")
    if duration > MAX_DURATION:
        raise MediaError("Choose an MP3 shorter than 45 minutes.")
    tags = {key.lower(): value for key, value in audio_format.get("tags", {}).items()}
    return {
        "filename": filename,
        "title": tags.get("title", "").strip() or Path(filename).stem,
        "artist": tags.get("artist", "").strip() or None,
        "duration": duration,
    }


def decode_mono(path: Path) -> bytes:
    return run_media(
        "ffmpeg", "-v", "error", "-nostdin", "-f", "mp3", "-i", str(path),
        "-map", "0:a:0", "-ac", "1", "-ar", str(ANALYSIS_RATE),
        "-t", str(MAX_DURATION + 1), "-f", "f32le", "pipe:1", timeout=180,
    )


def render_shift(source: Path, destination: Path, semitones: int, duration: float) -> None:
    sample_rate = 44100
    shifted_rate = round(sample_rate * 2 ** (semitones / 12))
    # Changing the sample clock moves the pitch. atempo reverses the speed
    # change independently, then padding/trimming keeps the original time base.
    filters = (
        f"aresample={sample_rate},asetrate={shifted_rate},aresample={sample_rate},"
        f"atempo={sample_rate / shifted_rate:.9f},apad,atrim=duration={duration:.6f}"
    )
    run_media(
        "ffmpeg", "-v", "error", "-nostdin", "-y", "-f", "mp3", "-i", str(source),
        "-map", "0:a:0", "-af", filters, "-c:a", "libmp3lame", "-q:a", "3",
        str(destination), timeout=300,
    )
