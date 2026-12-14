import { parsePlayingChord, transposePlayingChord } from './playingMusic.js';

export const METERS = { '2/4': 2, '3/4': 3, '4/4': 4, '5/4': 5, '6/8': 2, '7/4': 7 };
export const MAX_BEATS = 4096;
const STORAGE_KEY = 'uke-track:arrangements';
const EXTENSIONS_KEY = 'uke-track:arrangement-extensions';

export function validTempo(bpm) {
  return Number.isInteger(bpm) && bpm >= 30 && bpm <= 300;
}

export function nearestBeat(time, origin, secondsPerBeat) {
  return Math.round((time - origin) / secondsPerBeat);
}

export function arrangementChords({ events, beats, transpose = 0 }) {
  const changes = events[0]?.[0] === 0 ? events : [[0, 'N'], ...events];
  return changes.map(([start, name], index) => ({
    start,
    end: changes[index + 1]?.[0] ?? beats,
    name: transposePlayingChord(name, transpose),
  }));
}

function recordedBeats(take, time) {
  const events = [...take.events].sort(([a], [b]) => a - b);
  if (!events.length) return null;
  const beats = Math.min(MAX_BEATS - (take.offset ?? 0), Math.max(events.at(-1)[0] + 1,
    nearestBeat(time, take.origin, take.secondsPerBeat)));
  return { beats, events };
}

export function finishExtension(take, time) {
  const recording = recordedBeats(take, time);
  return recording && { start_beat: take.offset, ...recording };
}

export function finishTake(take, time) {
  const recording = recordedBeats(take, time);
  if (!recording?.events.some(([, name]) => name !== 'N')) return null;
  return makeArrangement(take.details ?? take, recording);
}

export function makeArrangement({ title: name, bpm, meter, transpose, plays, setup }, recording = { beats: 0, events: [] }) {
  const title = name.trim() || 'Untitled song';
  const stem = title.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'song';
  return {
    id: `${stem}-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    title,
    bpm,
    meter,
    transpose,
    plays,
    setup,
    ...recording,
  };
}

export function readPendingArrangements() {
  try {
    return storedArrangements();
  } catch {
    // Saving reports storage errors; the recorder can still be used in memory.
    return [];
  }
}

function storedArrangements() {
  const raw = localStorage.getItem(STORAGE_KEY);
  try {
    const saved = JSON.parse(raw);
    if (Array.isArray(saved)) return saved.filter(validArrangement);
  } catch {
    // An unreadable old entry is not a saved take.
  }
  return [];
}

function validArrangement(song) {
  return song && typeof song.id === 'string' && typeof song.title === 'string' && validTempo(song.bpm)
    && Object.hasOwn(METERS, song.meter) && Number.isInteger(song.beats)
    && (song.beats > 0 || (song.beats === 0 && song.setup))
    && song.beats <= MAX_BEATS && Array.isArray(song.events)
    && song.events.every((event, index) => {
      if (!Array.isArray(event)) return false;
      const [beat, name] = event;
      return Number.isInteger(beat) && beat >= 0 && beat < song.beats
        && (!index || beat > song.events[index - 1][0])
        && typeof name === 'string' && (name === 'N' || parsePlayingChord(name));
    });
}

export function queueArrangement(arrangement) {
  const previous = storedArrangements().filter((song) => song.id !== arrangement.id);
  localStorage.setItem(STORAGE_KEY, JSON.stringify([arrangement, ...previous]));
}

export function forgetPendingArrangement(id) {
  try {
    const previous = storedArrangements();
    const remaining = previous.filter((song) => song.id !== id);
    if (remaining.length === previous.length) return;
    if (remaining.length) localStorage.setItem(STORAGE_KEY, JSON.stringify(remaining));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Retrying a copy is safe: the server keeps an existing file for the same ID.
  }
}

export function readPendingExtensions() {
  try {
    const saved = JSON.parse(localStorage.getItem(EXTENSIONS_KEY));
    if (Array.isArray(saved)) return saved.filter((draft) => typeof draft?.id === 'string' && draft.extension);
  } catch {
    // Saving can still succeed without a browser backup.
  }
  return [];
}

export function queueExtension(draft) {
  const previous = readPendingExtensions().filter((entry) => entry.id !== draft.id);
  localStorage.setItem(EXTENSIONS_KEY, JSON.stringify([...previous, draft]));
}

export function forgetPendingExtension(id) {
  try {
    const remaining = readPendingExtensions().filter((draft) => draft.id !== id);
    if (remaining.length) localStorage.setItem(EXTENSIONS_KEY, JSON.stringify(remaining));
    else localStorage.removeItem(EXTENSIONS_KEY);
  } catch {
    // Retrying an already saved continuation does not append it again.
  }
}
