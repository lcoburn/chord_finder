# Implementation plan

## Recognition and compatibility review

| Candidate | Expected accuracy and coverage | Installation and licensing |
| --- | --- | --- |
| Chordino (NNLS Chroma + Vamp) | Configurable chord dictionary and Viterbi smoothing. [Its underlying NNLS research](https://ismir2010.ismir.net/proceedings/ismir2010-25.pdf) reported about 80% on a pop corpus with a separate high-level model; that is not the standalone plugin's score. The default chord stream does not report calibrated per-chord confidence. | CPU-only. GPL plugin in the [Vamp Plugin Pack](https://www.vamp-plugins.org/pack.html), with Mac and Linux builds. Requires a matching-architecture Vamp host such as [Sonic Annotator](https://github.com/sonic-visualiser/sonic-annotator). |
| BTC (2019 bidirectional Transformer) | [Table 1](https://archives.ismir.net/ismir2019/paper/000075.pdf) reports 83.8% major/minor weighted chord symbol recall for its small-vocabulary model and 75.9% tetrad recall for its large-vocabulary model, averaged over five folds on its pop datasets. Good candidate for wider vocabularies. | [MIT implementation](https://github.com/jayg996/BTC-ISMIR19) with a legacy PyTorch/Librosa stack. Local CPU or accelerated inference is feasible after porting and profiling; code licensing alone does not establish redistribution terms for checkpoints. |
| Essentia HPCP ChordsDetection | [Upstream](https://essentia.upf.edu/reference/streaming_ChordsDetection.html) describes its algorithm as experimental: major/minor only, with an uncalibrated strength output. | CPU detector in a native dependency; [AGPLv3 library](https://github.com/MTG/essentia). Its separate TensorFlow support does not accelerate this detector. |
| Librosa CQT chroma + weighted templates + temporal decoding | Transparent CPU baseline with explicit no-chord, triads, common sevenths and suspensions. No directly comparable published accuracy for this implementation; verify chord identity, timing and uncertainty with known fixtures and offer a way to measure duration-weighted accuracy on annotated songs. Dense mixes, inversions and extended jazz harmony will remain harder. | [ISC Librosa](https://github.com/librosa/librosa), NumPy/SciPy CPU wheels on supported macOS and Ubuntu, no native Vamp plugin or weights to distribute. |

**Decision:** ship the Librosa-based recognizer as the default. Prioritize a repeatable CPU install and editable results. Keep recognition behind a versioned segment-producing interface so an independently installed Chordino or accelerated model can be substituted without changing playback or the data format. GPU is not required for this baseline; add it to a future neural adapter only if a measured speed or accuracy gain justifies the extra dependency. These published results describe different systems and datasets and are not an apples-to-apples benchmark.

Use Python 3.12, FastAPI (MIT), Python's SQLite driver (SQLite is public domain), React (MIT), and Vite (MIT). Use [FFmpeg](https://ffmpeg.org/legal.html) as an external program for MP3 probing, decoding and time-preserving pitch shifting; the particular system binary may be LGPL or GPL. Standard FFmpeg filters avoid requiring a Rubber Band build. Use [browser pitch preservation](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/preservesPitch) for speed and a local SVG waveform from decoded peaks. No assets, models or APIs are fetched at runtime.

## Design and proposed structure

The interface is a practice stand for a player holding a ukulele. Lead with the active chord at reading distance, with the next three to its right. Below it, put transport, waveform and a shared-time beat/chord ruler. Keep the library compact and place editing and printing outside the primary practice flow.

```text
Soundboard / song library                Add MP3
Song title · estimated key and tempo      Play | Edit | Print
[ active GCEA diagram ] [ Next ] [ +2 ] [ +3 ]
play / position / speed / key / A–B
waveform + time ruler
scrollable beat ticks + chord spans
```

In the compact alternative, the active diagram stays above a three-column preview strip, with transport controls wrapping. A full desktop sidebar would consume practice space even with one song, so the library is a single select instead. Dark blue recording-console ink (`#17233b`), icy paper (`#edf2f8`), white (`#ffffff`), cobalt (`#284bc9`), mint (`#bcebd7`) and ochre (`#8a5214`) mark distinct roles. Use system sans for UI and a local Georgia serif for song headlines. The one dominant gesture is the playing chord on a cobalt surface; uncertainty uses text and broken lines as well as color.

```text
backend/app/             FastAPI routes, SQLite, media processing and schemas
backend/app/analysis/    Librosa features and replaceable chord recognizer
backend/tests/           Local MP3, recognition, persistence and pitch tests
frontend/src/            Practice view, transport, timeline, chord diagrams, editor
frontend/tests/          Music logic and browser integration tests
Dockerfile / compose.yaml
README.md                Local install, usage, validation and known limits
```

## Ordered stages and acceptance gates

1. **Import and play:** accept an MP3 through a local file picker, hash and store it, extract tags, and support HTTP range playback. Verify upload, duplicate handling, invalid input and range seeking.
2. **Analyze:** decode PCM with FFmpeg, extract waveform peaks, estimate beat/tempo/key with Librosa and recognize timed chord segments. Verify a synthesized, annotated progression and cache reuse. Use continuous timestamps for harmony; beats provide a separate navigation grid. Mark the bar grid as estimated, based on every fourth detected beat by default.
3. **Synchronize:** drive waveform, highlight and lookahead from the media clock; verify automatic changes, exact boundaries and seeking.
4. **Fingerings:** render verified GCEA shapes for common chords and calculate playable fallback voicings. Verify pitch classes and diagram rendering.
5. **Correct:** allow rename, shared-boundary edits, split and join; retain original analysis and write the corrected timeline with revision checking. Verify validation and reload.
6. **Practice controls:** add A–B looping, pitch-preserving speed and cached transposed audio; preserve playhead across source changes. Verify loop behavior and independently measure output pitch and duration.
7. **Library and export:** reopen stored songs, download structured JSON, print a time-ordered chord sheet with chord shapes, and document native and Docker installs. Run all tests and exercise the full browser workflow.

## Measured during implementation

Five solo acoustic-guitar accompaniment excerpts from [GuitarSet](https://zenodo.org/records/3371780) (CC BY 4.0, Xi et al.) were MP3-encoded and evaluated against GuitarSet's performed-chord annotations with `mir_eval`. The numbers below are duration-weighted scores for those excerpts using the initial Librosa recognizer (`chroma-templates-v1`) and Chordino. The sample is small, comes from one player, and does not represent commercial mixes.

| GuitarSet excerpt | Librosa major/minor | Chordino major/minor | Librosa tetrads | Chordino tetrads |
| --- | ---: | ---: | ---: | ---: |
| `00_BN1-129-Eb_comp` | 44.8% | 55.8% | 6.9% | 18.3% |
| `00_Funk1-114-Ab_comp` | 55.9% | 77.4% | 26.0% | 30.0% |
| `00_Jazz1-130-D_comp` | 32.0% | 88.0% | 20.0% | 28.0% |
| `00_Rock1-130-A_comp` | 80.3% | 97.2% | 67.0% | 82.6% |
| `00_SS1-100-C#_comp` | 55.9% | 97.2% | 50.6% | 89.1% |

Chordino performed better on all five excerpts, so the app also ships an optional Sonic Annotator adapter. Librosa remains the default for a single-step, portable install and for segment confidence. The benchmark command in `README.md` can compare either adapter against the same `.lab` files.
