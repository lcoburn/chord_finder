# Uke Track

Uke Track turns a local MP3 into an interactive ukulele chord sheet. It estimates the song's beats, tempo, key and chord changes, then follows the audio with a large GCEA diagram and the next three chords. Everything runs on your computer.

## Run locally

Requires Python **3.12**, Node.js **22.12+** (22 LTS recommended), [uv](https://docs.astral.sh/uv/getting-started/installation/), and FFmpeg with `ffprobe` and `libmp3lame`. On macOS, install FFmpeg with `brew install ffmpeg`. On Ubuntu, use `sudo apt install ffmpeg`. If Python 3.12 is not already available, run `uv python install 3.12`.

From the project directory:

```sh
uv sync --locked --python 3.12
npm --prefix frontend ci
npm --prefix frontend run build
uv run uvicorn --app-dir backend app.main:app
```

Open **http://127.0.0.1:8000**. For frontend development, run `npm --prefix frontend run dev` in another terminal and open **http://127.0.0.1:5173**; Vite forwards API calls to FastAPI on port 8000.

## Run with Docker

```sh
docker compose up --build -d
```

Open **http://127.0.0.1:8000**. The `uke-data` volume stores songs and transcriptions. `docker compose down` stops the app and retains the library.

On a fresh install, Docker copies the checked-in arrangements from `data/songs/` into the new volume. For an existing volume, import those arrangements without overwriting edited copies:

```sh
for song in data/songs/*.json; do
  curl --fail --silent --show-error --json "@$song" http://127.0.0.1:8000/api/arrangements >/dev/null || break
done
```

### Listen and play from your phone with Tailscale

On a server with Docker Compose installed:

```sh
git clone https://github.com/lcoburn/chord_finder.git
cd chord_finder
docker compose up --build -d
```

The app listens on the server's `127.0.0.1:8000` and has no built-in sign-in. Install [Tailscale](https://tailscale.com/download) on both devices and sign them in to the same tailnet. Use **Tailscale Serve**, not Funnel, to keep access private. On the server, choose an unused HTTPS port (8445 here) so you don't replace an existing Serve or Funnel app:

```sh
tailscale serve --bg --https=8445 http://127.0.0.1:8000
tailscale serve status
```

Use `sudo` for the first command if Tailscale requires it. Confirm the new URL is marked **tailnet only**. Anyone allowed to reach it by your tailnet policy can use the library and edit arrangements, so restrict access to trusted devices or users.

With Tailscale connected, open that HTTPS URL (including the port) on your phone, even away from home. Keep the server awake and online. Pick an MP3 from **Library**, or upload one with **Add MP3**. For a saved arrangement, open **Free playing → Saved songs** in Phone view and tap **Play arrangement** after loading. Arrangement playback uses Web Audio and stops when the page is hidden.

**Phone view** starts on narrow screens and can be toggled in the header at any width. It puts MP3 playback and the current chord up front; **Practice tools** opens the timeline, speed, transpose and looping controls. Turn Phone view off for MP3 chord editing and exports. The app remembers your choice in that browser.

**Save** writes arrangements to the server's volume, so your changes are available from any device using that server. Back up the volume to keep those edits; they do not automatically update the files in GitHub. To remove just this Tailscale endpoint, run `tailscale serve --https=8445 off`.

## Practice and edit

- **Add MP3** opens your system file picker and copies the selected MP3 into your library. Tracks can play while the analysis runs. Reimporting the same bytes reuses the saved analysis and corrections. The current import limits are 128 MB and 45 minutes.
- Click the **waveform** to seek, or a **chord** to jump to its start. The waveform also supports keyboard seeking. **Estimated tempo** next to the transport shows the original BPM, or **Not detected** if the recording yields no estimate. The beat grid marks estimated bars: set **Beats per bar** and **First downbeat** to align them with a track.
- Use **Speed** to slow down or speed up while preserving pitch. **Transpose** shifts both the audio and chord names by up to six semitones. **Try …**, when offered, favors fewer fretted strings and lower fret positions on GCEA. Set the **A** and **B** positions to loop a passage.
- In **Edit chords**, type symbols such as `C`, `F#m7`, `C/E` or `N` (no chord). Enter the start of a chord to move the shared boundary. Split at the playhead or midpoint, or join with the next chord. Save before returning to playback. Corrections are made in the original key, then transposed along with the rest of the sheet.
- **Print chord sheet** prints the corrected timeline and fingering diagrams in the selected key, or saves them as a PDF through the browser print dialog. **Download JSON** exports the original analysis and latest corrections in the original key.

### Accompany live singing

- After analysis, open **Playing Mode** to use the song’s corrected chords (or the detected chords if there are no corrections) in the current playback key. Tap a chord to sustain it, **Next chord** to advance at your own pace, or **Stop** to silence it. Tap a **Rest** to leave a gap in the accompaniment.
- Open **Chord grid** to pick notes and chord types, then choose **Add to tray**. Chords appear in the order you picked them. Use **Edit board** to insert, remove, or rename chords, or to type symbols such as `C/E` or `N` (rest). Song board edits stay in this browser without changing the MP3 timeline. **Use song chords** restores the latest timeline chords to the board.
- Choose an instrument and tap **Preview** to hear it. **Dream synth pad** starts with a soft note and swells in. Chord changes crossfade, and **Stop** fades the sound out. Open **Sound settings** for volume, octave, reverb, transition speed, a root-note drone, and **Hold to play** if you prefer pads to sound only while pressed.
- Open **Free playing** from the header to make a chord board without uploading a song. The instrument sounds are synthesised in the browser with Web Audio; they don’t require samples or an external service.

### Make a song

1. In **Free playing**, build your tray and choose **Make a song**. Set the BPM and time signature. Use **Start metronome** to try the tempo.
2. Press **Record chords**. After a one-bar count-in, sing and tap the pads as you go. The app plays the pads immediately and places each chord change on the nearest beat. If two presses land on the same beat, the last one wins. Use **Rest** to leave a gap.
3. Press **Save** to write the song to `data/songs/`. The recording controls' **Save** also stops the take. The song file keeps the chord tray, instrument settings and rhythm alongside the arrangement. Use **New song** to start a fresh draft or **Load song** to reopen a saved one. Use **Play arrangement** to hear the take. Takes don’t capture microphone audio.
4. Choose **Edit arrangement** and tap a beat to change its chord, insert a change on a held beat, or **Set rest**. **Remove change** lets the previous chord or rest continue through that beat. Edits save to the same arrangement.
5. To throw away a take, load it, then choose **Load song → Delete current song**. Your chord tray stays available for another take.

Use **Continue recording** to append to the saved beat grid after a count-in. Under **Song settings**, change the saved BPM or transpose the whole arrangement, including slash bass notes. Set **Play count** to repeat the saved section a set number of times (1 plays it once). **Save settings** writes those choices to the same song file.

In **Edit arrangement**, tick the bar numbers and choose **Remove selected bars** to trim rows. The remaining bars move up and keep their chords. **Add bar** inserts a silent row after the last selected bar, or at the end if none are selected. Tap its beats to fill in the chords.

Under **Metronome sound**, the default **Original metronome** uses the existing click. Choose the experimental **Tone.js rhythm accompaniment** for quiet bum/cha percussion. Pick a preset and timbre, tap individual beats to change their sound or accent, and open **Feel and balance** to adjust levels, swing, humanisation, and cha timing while it runs. Enable **Play during arrangement** to hear the selected rhythm with the saved song. The metronome, percussion and chord playback share the same beat clock; Tone.js only loads when selected and generates its sounds locally.

### Recognizer and confidence

The default recognizer uses Librosa constant-Q chroma, weighted chord templates and duration-aware smoothing. It considers the bass and estimated key, preferring simpler chord names when the evidence for an extension is weak. Automatic chords typically last at least about a beat (with a half-second floor); brief quiet gaps between plucks are less likely to become separate segments. It detects major/minor, dominant/major/minor sevenths, half-diminished sevenths, diminished and augmented triads, suspensions, and no-chord sections. The recognition interface lives in `backend/app/analysis/recognition.py`; pass a different `ChordRecognizer` to `create_app()` for a separate experiment. Use a separate data directory for model comparisons. The app refreshes the older Librosa analysis on open if the track has no manual corrections. Once a track has corrections, it keeps that analysis and edited timeline.

**Optional: Chordino.** Install [Sonic Annotator](https://github.com/sonic-visualiser/sonic-annotator/releases) and NNLS Chroma from the [Vamp Plugin Pack](https://www.vamp-plugins.org/pack.html), with a plugin and host for your CPU architecture. Check that `sonic-annotator -l` lists `vamp:nnls-chroma:chordino:simplechord`. If you installed the plugin outside the normal Vamp directories, set `VAMP_PATH` to its directory. Start the app with:

```sh
UKE_DATA_DIR=./data/chordino UKE_CHORDINO=/path/to/sonic-annotator \
  uv run uvicorn --app-dir backend app.main:app
```

Chordino also runs locally on CPU; its chord stream provides no segment confidence, so those predictions show **Confidence unavailable**. The default Docker build uses the Librosa recognizer and does not bundle the GPL host or plugin.

**? Uncertain** indicates a weak template match or a close alternative. The score is a heuristic, not a probability. Corrected segments are labeled **Corrected** and retain no detection score. Tempo can be doubled or halved in difficult recordings; the bar grid groups detected beats according to your selected meter and downbeat rather than detecting meter automatically. Dense mixes, inversions and extended harmonies are harder to transcribe. The default runs on CPU; its first analysis may take longer while Librosa/Numba warms up. See [PLAN.md](PLAN.md) for the model comparison and licensing sources.

### Data

`data/` contains the SQLite database (`library.sqlite3`), the audio files, and `songs/` for recorded arrangements. To use a different local folder, set `UKE_DATA_DIR` before starting FastAPI; arrangements go in its `songs/` subfolder. Docker stores the same folder at `/data/songs/` in the `uke-data` volume. You can back up or restore takes by copying the JSON files with their filenames intact. Existing browser-saved takes are copied to the folder the first time you open **Make a song**.

The MP3 analysis JSON export includes song tags, model and feature versions, duration, BPM, key, beats, waveform peaks, and the original chord segments. Each segment uses seconds from the start of the source MP3. If there are saved edits, `manual_corrections` stores the corrected timeline and revision; use that timeline in preference to the original `chords`.

## Verify

```sh
uv run pytest
npm --prefix frontend test
npm --prefix frontend run build
npm --prefix frontend exec -- playwright install chromium
npm --prefix frontend run test:browser
```

The browser suite uses port 8765 and an isolated library. Set `UKE_BROWSER_TEST_PORT` if that port is in use, or `PLAYWRIGHT_CHANNEL=chrome` to use an installed Google Chrome instead of Playwright's Chromium. Generated test audio checks labels, timing, uncertainty, persistence, real audio pitch and the browser workflow without requiring a music download.

To measure duration-weighted chord accuracy against your own annotation files, put a same-named `.lab` next to each MP3. Each label line contains a start time, end time and Harte symbol, for example `0.0 2.0 C:maj`:

```sh
uv run --with mir-eval==0.8.2 python backend/benchmark.py /path/to/track.mp3
```

The benchmark reports root, major/minor and tetrad recall separately. Use the same audio, annotations and vocabulary when comparing recognizers.
