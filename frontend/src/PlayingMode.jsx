import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createAccompaniment, DEFAULT_SOUND, INSTRUMENTS } from './accompaniment.js';
import { ChordGrid } from './ChordGrid.jsx';
import { normalizeChordSymbol, parsePlayingChord, transposePlayingChord } from './playingMusic.js';
import { validTempo } from './recording.js';
import { DEFAULT_RHYTHM } from './rhythm.js';
import { SongFileDialog } from './SongFileDialog.jsx';
import { ArrangementGrid, beatLabel, SongRecorder } from './SongRecorder.jsx';
import { useSongRecorder } from './useSongRecorder.js';
import { useRhythm } from './useRhythm.js';
import './playing.css';

const STARTER_CHORDS = ['C', 'Am7', 'Fmaj7', 'Gsus4'];
const PREVIEW_CHORD = 'Cmaj7';
const AUDIO_ERROR = 'Sound could not start. Tap a chord to try again in a browser with Web Audio.';

function padLabel(name) {
  return name === 'N' ? 'Rest' : name;
}

function savedBoard(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(saved) && saved.every((name) =>
      typeof name === 'string' && (name === 'N' || parsePlayingChord(name)))) return saved;
  } catch {
    // The board still works if browser storage is blocked.
  }
  return null;
}

function ChordDialog({ index, original, onClose, onChange }) {
  const dialog = useRef(null);
  const input = useRef(null);
  const [insertion, setInsertion] = useState(original === undefined ? index : null);
  const [value, setValue] = useState(original ?? '');
  const [error, setError] = useState('');
  const adding = insertion !== null;

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  function save(event) {
    event.preventDefault();
    const name = normalizeChordSymbol(value);
    if (name !== 'N' && !parsePlayingChord(name)) {
      setError('Use a chord symbol such as Bbmaj9, F#m7, Gsus4, C/E or N (rest).');
      return;
    }
    onChange(insertion ?? index, adding ? 0 : 1, name);
  }

  function insert(at) {
    setInsertion(at);
    setValue('');
    setError('');
    input.current.focus();
  }

  return <dialog ref={dialog} className="chord-dialog" aria-labelledby="chord-dialog-heading"
    onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <form onSubmit={save}>
      <h3 id="chord-dialog-heading">{adding ? `Add chord at position ${insertion + 1}` : `Edit chord ${index + 1}`}</h3>
      <label className="field-control">Chord symbol
        <input ref={input} value={value} onChange={(event) => { setValue(event.target.value); setError(''); }}
          required maxLength={24} placeholder="e.g. Dm9" autoComplete="off" autoCapitalize="off" spellCheck={false} />
      </label>
      <p className="chord-dialog-hint">Try C6, Bbmaj9, Bdim7, Faug, Dsus4 or C/E. Use N for a rest.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="board-actions">
        <button type="submit" className="action primary">{adding ? 'Add chord' : 'Save chord'}</button>
        <button type="button" className="action" onClick={onClose}>Cancel</button>
      </div>
      {!adding && <div className="board-actions">
        <button type="button" className="action" onClick={() => insert(index)}>Insert before</button>
        <button type="button" className="action" onClick={() => insert(index + 1)}>Insert after</button>
        <button type="button" className="action remove-chord" onClick={() => onChange(index, 1)}>Remove chord</button>
      </div>}
    </form>
  </dialog>;
}

function SoundControls({ settings, onChange, preview, sound, holdToPlay, onHoldChange, locked }) {
  return <fieldset className="sound-controls" disabled={locked}>
    <div className="instrument-picker">
      <label className="field-control">Instrument
        <select value={settings.instrument} onChange={(event) => onChange('instrument', event.target.value)}>
          {INSTRUMENTS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <button type="button" className="action" disabled={sound === 'chord'}
        onClick={preview}>{sound === 'preview' ? 'End preview' : 'Preview'}</button>
    </div>
    <details className="sound-settings">
      <summary>Sound settings</summary>
      <div className="sound-adjustments">
        <label className="field-control">Volume <span>{settings.volume}%</span>
          <input type="range" min="0" max="100" value={settings.volume}
            onChange={(event) => onChange('volume', event.target.valueAsNumber)} />
        </label>
        <label className="field-control">Reverb <span>{settings.reverb}%</span>
          <input type="range" min="0" max="100" value={settings.reverb}
            onChange={(event) => onChange('reverb', event.target.valueAsNumber)} />
        </label>
        <label className="field-control">Transition <span>{settings.transition} ms</span>
          <input type="range" min="20" max="500" step="10" value={settings.transition}
            onChange={(event) => onChange('transition', event.target.valueAsNumber)} />
        </label>
        <label className="field-control octave-picker">Octave
          <select value={settings.octave} onChange={(event) => onChange('octave', Number(event.target.value))}>
            <option value="-1">Lower (−1)</option>
            <option value="0">Normal</option>
            <option value="1">Higher (+1)</option>
          </select>
        </label>
        <label className="option-toggle">
          <input type="checkbox" checked={settings.drone} onChange={(event) => onChange('drone', event.target.checked)} />
          Root-note drone
        </label>
        <label className="option-toggle">
          <input type="checkbox" checked={holdToPlay} onChange={(event) => onHoldChange(event.target.checked)} />
          Hold to play
        </label>
      </div>
    </details>
  </fieldset>;
}

export function PlayingMode({ songId, chords, shift = 0, settings, setSettings, compact }) {
  const storageKey = `uke-track:playing:${songId ?? 'free'}`;
  const [saved, setSaved] = useState(() => savedBoard(storageKey));
  const [position, setPosition] = useState(null);
  const [sound, setSound] = useState(null);
  const [editing, setEditing] = useState(false);
  const [editIndex, setEditIndex] = useState(null);
  const [choosing, setChoosing] = useState(false);
  const [composing, setComposing] = useState(false);
  const [filesOpen, setFilesOpen] = useState(false);
  const [songDraft, setSongDraft] = useState({});
  const [holdToPlay, setHoldToPlay] = useState(false);
  const [audioError, setAudioError] = useState('');
  const [storageError, setStorageError] = useState('');
  const engine = useRef(null);
  const attempt = useRef(0);
  const timer = useRef(null);
  const heldPad = useRef(null);
  const board = useRef(null);
  const arrangementView = useRef(null);
  const songOpened = useRef(false);
  const source = useMemo(() => saved ?? (songId ? chords.map(({ name }) => name) : STARTER_CHORDS),
    [saved, songId, chords]);
  const names = useMemo(() => shift ? source.map((name) => transposePlayingChord(name, shift)) : source, [source, shift]);
  const rest = sound === 'chord' && names[position] === 'N';
  const next = position === null ? 0 : position + 1;

  const stop = useCallback(() => {
    attempt.current++;
    clearTimeout(timer.current);
    heldPad.current = null;
    engine.current?.stop();
    setSound(null);
  }, []);
  const rhythm = useRhythm(engine);
  const setup = useMemo(() => ({ sound: settings, rhythm: rhythm.settings, tray: source, hold_to_play: holdToPlay }),
    [settings, rhythm.settings, source, holdToPlay]);
  const recorder = useSongRecorder(engine, stop, composing, rhythm.clock, setup);
  const { arrangement } = recorder;
  const fields = {
    title: arrangement?.title ?? '',
    bpm: String(arrangement?.bpm ?? 100),
    meter: arrangement?.meter ?? '4/4',
    transpose: arrangement?.transpose ?? 0,
    plays: String(arrangement?.plays ?? 1),
    ...songDraft,
  };
  const details = { ...fields, title: fields.title.trim() || 'Untitled song', bpm: Number(fields.bpm), plays: Number(fields.plays) };
  const valid = validTempo(details.bpm) && Number.isInteger(details.plays) && details.plays >= 1 && details.plays <= 64;
  const songForm = {
    fields, details, valid,
    change: (field, value) => setSongDraft((previous) => ({ ...previous, [field]: value })),
    save: async () => {
      if (!valid) return;
      songOpened.current = true;
      const result = await recorder.saveSong(details);
      if (result && !result.error) setSongDraft({});
      return result;
    },
  };
  const recording = recorder.mode === 'record';
  const replaying = recorder.mode === 'playback';
  const runningTake = recording || replaying;
  const effectiveHold = holdToPlay && !runningTake;
  const recordingShift = recorder.continuing?.transpose ?? 0;

  useEffect(() => {
    if (!composing || !arrangement || songOpened.current) return;
    songOpened.current = true;
    if (arrangement.setup) restoreSetup(arrangement);
  }, [composing, arrangement]);

  useEffect(() => {
    function releaseHeldPad() {
      if (heldPad.current !== null) stop();
    }
    window.addEventListener('pagehide', stop);
    window.addEventListener('blur', releaseHeldPad);
    return () => {
      window.removeEventListener('pagehide', stop);
      window.removeEventListener('blur', releaseHeldPad);
      attempt.current++;
      clearTimeout(timer.current);
      engine.current?.close();
      engine.current = null;
    };
  }, [stop]);

  async function play(name, kind) {
    const id = ++attempt.current;
    clearTimeout(timer.current);
    setAudioError('');
    if (name === 'N') {
      engine.current?.stop();
      setSound(kind);
      return;
    }
    try {
      const chord = parsePlayingChord(name);
      if (!chord) {
        stop();
        setAudioError(`“${name}” cannot be played. Edit its chord symbol to play it.`);
        return;
      }
      engine.current ??= createAccompaniment();
      const ready = engine.current.start(chord, settings);
      setSound(kind);
      await ready;
      if (id === attempt.current && kind === 'preview') timer.current = setTimeout(stop, 1400);
    } catch {
      if (id !== attempt.current) return;
      stop();
      setAudioError(AUDIO_ERROR);
    }
  }

  function playPad(index) {
    if (!recorder.record(names[index])) return;
    setPosition(index);
    void play(transposePlayingChord(names[index], recordingShift), 'chord');
  }

  function focusFirstPad() {
    songOpened.current = true;
    const pad = board.current.querySelector('.chord-pad');
    pad.scrollIntoView({ block: 'center' });
    pad.focus({ preventScroll: true });
  }

  function restoreSetup(song) {
    stop();
    setPosition(null);
    setSaved(song.setup?.tray ?? savedBoard(storageKey));
    setSettings(song.setup?.sound ?? DEFAULT_SOUND);
    rhythm.change(song.setup?.rhythm ?? DEFAULT_RHYTHM);
    setHoldToPlay(song.setup?.hold_to_play ?? false);
  }

  function newSong() {
    songOpened.current = true;
    stop();
    recorder.selectSong('');
    setSongDraft({ bpm: fields.bpm, meter: fields.meter });
  }

  function loadSong(song) {
    songOpened.current = true;
    restoreSetup(song);
    recorder.selectSong(song.id);
    setSongDraft({});
    setFilesOpen(false);
    requestAnimationFrame(() => arrangementView.current?.scrollIntoView());
  }

  function openFiles() {
    if (!composing) setComposing(true);
    recorder.reload();
    setFilesOpen(true);
  }

  async function changeHold(enabled) {
    stop();
    setHoldToPlay(enabled);
    if (!enabled) return;
    const id = attempt.current;
    try {
      // Unlock sound on the toggle gesture before a touch pad first receives pointerdown.
      engine.current ??= createAccompaniment();
      await engine.current.resume();
      if (id === attempt.current) setAudioError('');
    } catch {
      if (id === attempt.current) setAudioError(AUDIO_ERROR);
    }
  }

  function padHandlers(index) {
    if (!effectiveHold) return {
      onPointerDown(event) {
        if (event.pointerType === 'mouse' && event.button === 0) playPad(index);
      },
    };
    function hold(id) {
      heldPad.current = id;
      playPad(index);
    }
    function releasePointer(event) {
      if (heldPad.current === event.pointerId) stop();
    }
    return {
      onPointerDown(event) {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        hold(event.pointerId);
      },
      onPointerUp: releasePointer,
      onPointerCancel: releasePointer,
      onLostPointerCapture: releasePointer,
      onKeyDown(event) {
        if (event.key !== ' ' && event.key !== 'Enter') return;
        event.preventDefault();
        if (!event.repeat) hold(event.key);
      },
      onKeyUp(event) {
        if (event.key !== ' ' && event.key !== 'Enter') return;
        event.preventDefault();
        if (heldPad.current === event.key) stop();
      },
      onBlur() {
        if (typeof heldPad.current === 'string') stop();
      },
      onContextMenu(event) { event.preventDefault(); },
    };
  }

  function changeSound(field, value) {
    const updated = { ...settings, [field]: value };
    engine.current?.update(updated);
    setSettings(updated);
  }

  function saveBoard(changes) {
    stop();
    setPosition(null);
    setSaved(changes);
    setEditIndex(null);
    if (composing && arrangement) return;
    try {
      if (changes === null) localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey, JSON.stringify(changes));
      setStorageError('');
    } catch {
      setStorageError('Browser storage is unavailable. These changes will last while this board is open.');
    }
  }

  function changeChord(index, remove, name) {
    const inserted = name === undefined ? [] : [transposePlayingChord(name, -shift)];
    saveBoard([...source.slice(0, index), ...inserted, ...source.slice(index + remove)]);
  }

  function addChords(picks) {
    saveBoard([...source, ...picks.map((name) => transposePlayingChord(name, -shift))]);
    setChoosing(false);
  }

  let status = 'Stopped';
  if (sound === 'preview') status = `Preview: ${PREVIEW_CHORD}`;
  if (sound === 'chord') status = rest ? 'Rest' : `Playing ${transposePlayingChord(names[position], recordingShift)}`;

  return <section className="playing-board" aria-label="Playing Mode">
    <header className="board-heading">
      <div>
        <h2>{songId ? 'Song progression' : 'Your chord tray'}</h2>
        {editing ? <p>Tap a chord to edit it or insert another nearby.</p> :
          <p>{effectiveHold ? 'Press and hold a chord to play it. Release to fade out.' : 'Tap a chord to hold it. Move on when you’re ready.'}</p>}
      </div>
      <div className="board-actions">
        <button type="button" className="action" disabled={!!recorder.mode} onClick={() => {
          stop();
          setChoosing(true);
        }}>Chord grid</button>
        <button type="button" className="action" disabled={!!recorder.mode} onClick={() => {
          stop();
          setEditing(!editing);
        }}>{editing ? 'Done' : 'Edit board'}</button>
        {(editing || !names.length) && <button type="button" className="action" onClick={() => {
          stop();
          setEditIndex(names.length);
        }}>Add chord</button>}
        {editing && songId && saved !== null && <button type="button" className="action" onClick={() => {
          if (window.confirm('Replace this board with the latest chords from the song?')) saveBoard(null);
        }}>Use song chords</button>}
        {editing && !songId && names.length > 0 && <button type="button" className="action" onClick={() => {
          if (window.confirm('Remove all chords from this tray?')) saveBoard([]);
        }}>Clear tray</button>}
        {!songId && !editing && <button type="button" className="action" aria-pressed={composing} disabled={!!recorder.mode}
          onClick={() => setComposing(!composing)}>Make a song</button>}
        {compact && !songId && !editing && !composing &&
          <button type="button" className="action" onClick={openFiles}>Saved songs</button>}
      </div>
    </header>
    {composing && !editing && <SongRecorder recorder={recorder} settings={settings} rhythm={rhythm} form={songForm}
      canRecord={names.some((name) => name !== 'N')} onRecord={focusFirstPad} onNew={newSong}
      filesOpen={filesOpen} onOpenFiles={openFiles} />}
    {!editing && <SoundControls settings={settings} onChange={changeSound} sound={rest ? null : sound}
      preview={() => sound === 'preview' ? stop() : void play(PREVIEW_CHORD, 'preview')}
      holdToPlay={effectiveHold} onHoldChange={changeHold} locked={runningTake} />}
    {editing && <p className="board-note">{songId ? 'Board edits are saved here and leave the MP3 timeline unchanged.' :
      composing && arrangement ? 'Save the song to keep changes to this tray.' : 'Your board is saved in this browser.'}</p>}
    {audioError && <p className="error" role="alert">{audioError}</p>}
    {storageError && <p className="error" role="alert">{storageError}</p>}
    {!names.length && <p className="board-note">Add a chord to start playing.</p>}
    <ol className="chord-pads" ref={board} aria-label="Chord pads" data-hold={effectiveHold && !editing ? '' : undefined}>
      {names.map((name, index) => {
        const selected = sound === 'chord' && position === index;
        const label = padLabel(transposePlayingChord(name, recordingShift));
        return <li key={index}>
          <button type="button" className="chord-pad" disabled={replaying} aria-pressed={editing ? undefined : selected}
            aria-label={`${editing ? 'Edit ' : ''}${label}, position ${index + 1}`}
            {...(!editing ? padHandlers(index) : {})}
            onClick={(event) => {
              if (editing) setEditIndex(index);
              else if (!selected && (!effectiveHold || event.detail === 0)) playPad(index);
            }}>
            <span className="pad-position" aria-hidden="true">{index + 1}</span>
            <span className="pad-name">{label}</span>
          </button>
        </li>;
      })}
    </ol>
    {!editing && <div className="playing-dock" role="group" aria-label="Playing controls">
      <p role="status">{runningTake ? beatLabel(recorder.beat) : status}</p>
      {!effectiveHold && !runningTake && <button type="button" className="action next-chord" disabled={next >= names.length} onClick={() => {
        playPad(next);
        board.current.children[next].scrollIntoView({ block: 'nearest' });
      }}>Next chord</button>}
      {recording && <button type="button" className="action next-chord" disabled={!sound && !recorder.continuing} onClick={() => {
        if (recorder.record('N')) stop();
      }}>Rest</button>}
      {runningTake
        ? <button type="button" className="action stop-chord" onClick={() => {
          if (recorder.finish()) requestAnimationFrame(() => arrangementView.current?.scrollIntoView());
        }}>
          <span aria-hidden="true" /> {recording ? 'Save' : 'Stop playback'}
        </button>
        : <button type="button" className="action stop-chord" disabled={!sound} onClick={stop}>
          <span aria-hidden="true" /> Stop
        </button>}
    </div>}
    {composing && !editing && <ArrangementGrid key={recorder.selected} recorder={recorder} settings={settings}
      tray={names} gridRef={arrangementView} onRecord={focusFirstPad} form={songForm} />}
    {editIndex !== null && <ChordDialog index={editIndex} original={names[editIndex]} onChange={changeChord}
      onClose={() => setEditIndex(null)} />}
    {choosing && <ChordGrid onAdd={addChords} onClose={() => setChoosing(false)} />}
    {filesOpen && <SongFileDialog recorder={recorder} onClose={() => setFilesOpen(false)} onLoad={loadSong} />}
  </section>;
}
