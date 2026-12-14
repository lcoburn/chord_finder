import { useCallback, useEffect, useRef, useState } from 'react';
import { createAccompaniment } from './accompaniment.js';
import {
  deleteArrangement, loadArrangements, saveArrangement, saveArrangementSettings, saveExtension, updateArrangement,
  updateArrangementBars,
} from './arrangementFiles.js';
import { parsePlayingChord, transposePlayingChord } from './playingMusic.js';
import { finishExtension, finishTake, makeArrangement, MAX_BEATS, METERS, nearestBeat, readPendingArrangements } from './recording.js';

const LOOKAHEAD = 0.1;

function replaceArrangement(songs, song) {
  return [song, ...songs.filter((entry) => entry.id !== song.id)];
}

export function useSongRecorder(engine, silence, composing, rhythm, setup) {
  const session = useRef(null);
  const currentSetup = useRef(setup);
  const pendingNewSong = useRef(null);
  const unsaved = useRef(new Map());
  const unsavedExtensions = useRef(new Map());
  const [songs, setSongs] = useState(readPendingArrangements);
  const [selected, setSelected] = useState(() => songs[0]?.id ?? null);
  const [mode, setMode] = useState(null);
  const [beat, setBeat] = useState(null);
  const [continuing, setContinuing] = useState(null);
  const [notice, setNotice] = useState(null);
  const [loading, setLoading] = useState(composing);
  const [writing, setWriting] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const busy = loading || writing;
  const stopRhythm = rhythm.stop;

  useEffect(() => { currentSetup.current = setup; }, [setup]);

  useEffect(() => {
    if (!composing) return;
    let active = true;
    setLoading(true);
    setLoadError('');
    loadArrangements(unsaved.current.values(), unsavedExtensions.current.values()).then(({
      songs: loaded, savedIds, copyFailed, failedExtensions,
    }) => {
      if (!active) return;
      for (const id of savedIds) unsaved.current.delete(id);
      unsavedExtensions.current = new Map(failedExtensions.map((draft) => [draft.id, draft]));
      setSongs(loaded);
      setSelected((previous) => {
        if (previous === null) return loaded[0]?.id ?? '';
        return loaded.some((song) => song.id === previous) ? previous : '';
      });
      if (copyFailed || failedExtensions.length) setLoadError('Some takes could not be saved to the songs folder.');
    }).catch(() => {
      if (active) setLoadError('Could not load the songs folder. Check that the local app is running.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [composing, refresh]);

  const finish = useCallback((publish = true) => {
    const take = session.current;
    if (!take) return;
    session.current = null;
    clearInterval(take.timer);
    engine.current?.stopClicks();
    stopRhythm();
    const recorded = take.mode === 'record' && take.origin !== undefined;
    const time = recorded ? engine.current.now() : 0;
    const extension = recorded && take.source ? finishExtension(take, time) : null;
    const firstTake = recorded && !take.source ? finishTake(take, time) : null;
    const arrangement = firstTake && { ...firstTake, setup: currentSetup.current };
    const draft = extension && {
      id: take.source.id,
      extension: { ...extension, setup: currentSetup.current, settings: take.source.beats === 0 ? take.details : undefined },
    };
    const target = draft ? take.source : arrangement;
    const saving = draft ? saveExtension(draft) : arrangement && saveArrangement(arrangement);
    if (!publish) {
      if (saving) void saving.catch(() => {});
      return;
    }
    silence();
    setMode(null);
    setBeat(null);
    setContinuing(null);
    if (target) {
      setWriting(true);
      if (arrangement) setSongs((previous) => replaceArrangement(previous, arrangement));
      setSelected(target.id);
      setNotice({ text: `Saving “${target.title}”…` });
      saving.then((song) => {
        unsaved.current.delete(song.id);
        unsavedExtensions.current.delete(song.id);
        setSongs((previous) => replaceArrangement(previous, song));
        setNotice({ text: `Saved “${song.title}”.` });
      }).catch((failure) => {
        if (draft) unsavedExtensions.current.set(target.id, draft);
        else unsaved.current.set(target.id, arrangement);
        setNotice(null);
        setLoadError(failure.status === 409 ? failure.message :
          failure.queued ? 'Could not write the song file. A browser copy is waiting to be saved.' :
            'Could not write the song file. This take is only available while the tray is open.');
      }).finally(() => setWriting(false));
    } else if (take.mode === 'record' && take.origin !== undefined) {
      setNotice({ text: 'No chords were recorded.' });
    }
    return target;
  }, [engine, silence, stopRhythm]);

  useEffect(() => {
    function onVisibilityChange() {
      if (document.hidden) finish();
    }
    function onPageHide() { finish(); }
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      finish(false);
    };
  }, [finish]);

  async function start(kind, details, settings, arrangement) {
    if (busy) return;
    const source = kind === 'record' ? arrangement : null;
    if (source && (source.beats >= MAX_BEATS || unsavedExtensions.current.has(source.id))) return;
    if (kind === 'playback' && !arrangement.beats) return;
    if (kind === 'record' && session.current?.mode === 'metronome') finish();
    if (session.current) return;
    silence();
    setMode(kind);
    setNotice(null);
    setContinuing(source);
    const { bpm, meter } = details;
    const beatsPerBar = METERS[meter];
    const secondsPerBeat = 60 / bpm;
    const take = {
      mode: kind, details, secondsPerBeat, beatsPerBar,
      source, offset: source?.beats ?? 0,
      events: new Map(kind === 'playback' ? arrangement.events : []),
    };
    session.current = take;

    try {
      engine.current ??= createAccompaniment();
      const audio = engine.current;
      await audio.resume();
      if (session.current !== take) return;
      const countIn = kind === 'record' ? beatsPerBar : 0;
      take.origin = audio.now() + 0.06 + countIn * secondsPerBeat;
      let nextBeat = -countIn;
      let displayedBeat;
      const replaying = kind === 'playback';
      const plays = replaying ? arrangement.plays ?? 1 : 1;
      const lastBeat = replaying ? arrangement.beats * plays : MAX_BEATS - take.offset;
      const positionOf = (index) => replaying ? index % arrangement.beats : index + take.offset;

      function tick() {
        const now = audio.now();
        const current = Math.floor((now - take.origin) / secondsPerBeat);
        if (current >= lastBeat) {
          finish();
          return;
        }
        if (current >= -countIn && current !== displayedBeat) {
          displayedBeat = current;
          const position = current < 0 ? current : positionOf(current);
          const pass = replaying ? Math.floor(current / arrangement.beats) + 1 : 1;
          setBeat({ current: position, beatsPerBar, pass, plays });
        }
        while (nextBeat <= lastBeat) {
          const time = take.origin + nextBeat * secondsPerBeat;
          if (time > now + LOOKAHEAD) break;
          const when = Math.max(time, now);
          if (replaying) {
            const position = nextBeat % arrangement.beats;
            const name = take.events.get(position);
            if (nextBeat === lastBeat || name === 'N' || (position === 0 && !name)) audio.stop(when);
            else if (name) {
              const chord = transposePlayingChord(name, arrangement.transpose ?? 0);
              void audio.start(parsePlayingChord(chord), settings, when);
            }
          }
          if (nextBeat < lastBeat && time >= now - 0.05) {
            rhythm.playBeat(audio, {
              beat: positionOf(nextBeat), beatsPerBar, period: secondsPerBeat, start: time, now, guide: !replaying,
            });
          }
          nextBeat++;
        }
      }

      take.timer = setInterval(tick, 25);
      tick();
    } catch {
      if (session.current !== take) return;
      finish();
      setNotice({ text: 'Audio could not start. Try pressing the button again.', error: true });
    }
  }

  function record(name) {
    const take = session.current;
    if (take?.mode !== 'record') return true;
    if (take.origin === undefined) return false;
    const index = nearestBeat(engine.current.now(), take.origin, take.secondsPerBeat);
    if (index < 0 || index >= MAX_BEATS - take.offset) return false;
    take.events.set(index, name);
    return true;
  }

  const arrangement = songs.find((song) => song.id === selected);

  function selectSong(id) {
    pendingNewSong.current = null;
    setSelected(id);
    setNotice(null);
  }

  async function writeSong(write) {
    setWriting(true);
    try {
      const updated = await write();
      setSongs((previous) => replaceArrangement(previous, updated));
      return { text: 'Arrangement updated.', song: updated };
    } catch (failure) {
      return { text: failure.message, error: true, status: failure.status };
    } finally {
      setWriting(false);
    }
  }

  async function editBeat(index, name) {
    if (!arrangement || busy || session.current || index < 0 || index >= arrangement.beats) return null;
    return writeSong(() => updateArrangement(arrangement.id, index, name));
  }

  async function saveSong(details) {
    if (busy || session.current) return null;
    const settings = { ...details, setup: currentSetup.current };
    const id = arrangement?.id ?? pendingNewSong.current;
    const newSong = !arrangement && makeArrangement(settings);
    if (newSong) {
      newSong.id = id ?? newSong.id;
      pendingNewSong.current = newSong.id;
    }
    setNotice({ text: `Saving “${settings.title}”…` });
    const result = await writeSong(async () => {
      if (newSong) {
        const saved = await saveArrangement(newSong);
        if (!id) return saved;
      }
      return saveArrangementSettings(id, settings);
    });
    if (result.song) {
      pendingNewSong.current = null;
      setSelected(result.song.id);
    }
    const message = result.error ? result : { text: `Saved “${result.song.title}”.` };
    setNotice(message);
    return message;
  }

  function changeBars(edit) {
    if (!arrangement || busy || session.current) return null;
    return writeSong(() => updateArrangementBars(arrangement.id, { ...edit, expected_beats: arrangement.beats }));
  }

  async function removeSelected() {
    if (!arrangement || busy || session.current) return;
    setWriting(true);
    try {
      await deleteArrangement(arrangement.id);
      unsaved.current.delete(arrangement.id);
      unsavedExtensions.current.delete(arrangement.id);
      setSongs((previous) => previous.filter((song) => song.id !== arrangement.id));
      setSelected('');
      setNotice({ text: `Deleted “${arrangement.title}”.` });
    } catch {
      setNotice({ text: 'Could not delete this arrangement from the songs folder. Try again.', error: true });
    } finally {
      setWriting(false);
    }
  }

  return {
    mode, beat, notice, songs, selected, selectSong, start, finish, record, arrangement, editBeat, saveSong, changeBars,
    removeSelected, continuing, extensionWaiting: unsavedExtensions.current.has(selected),
    busy, loading, loadError, reload: () => setRefresh((value) => value + 1),
  };
}
