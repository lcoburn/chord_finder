import { INTERVALS, parseChord, transposeChord } from './ukulele.js';

export const PLAYING_INTERVALS = {
  ...INTERVALS,
  sus: INTERVALS.sus4,
  '+': INTERVALS.aug,
  '°': INTERVALS.dim,
  'ø': INTERVALS.m7b5,
  'ø7': INTERVALS.m7b5,
  dim7: [0, 3, 6, 9],
  '°7': [0, 3, 6, 9],
  aug7: [0, 4, 8, 10],
  augMaj7: [0, 4, 8, 11],
  mMaj7: [0, 3, 7, 11],
  '7sus2': [0, 2, 7, 10],
  '7sus4': [0, 5, 7, 10],
  '9': [0, 4, 7, 10, 14],
  maj9: [0, 4, 7, 11, 14],
  m9: [0, 3, 7, 10, 14],
  mMaj9: [0, 3, 7, 11, 14],
  add9: [0, 4, 7, 14],
  madd9: [0, 3, 7, 14],
  '7b9': [0, 4, 7, 10, 13],
  '7#9': [0, 4, 7, 10, 15],
  '9sus4': [0, 5, 7, 10, 14],
};

export function parsePlayingChord(name) {
  const chord = parseChord(name, PLAYING_INTERVALS);
  return chord && { ...chord, intervals: PLAYING_INTERVALS[chord.quality] };
}

export function normalizeChordSymbol(value) {
  return value.trim().replaceAll('♯', '#').replaceAll('♭', 'b');
}

export function transposePlayingChord(name, shift) {
  return transposeChord(name, shift, PLAYING_INTERVALS);
}

function nearestPitch(pitchClass, center) {
  return pitchClass + 12 * Math.round((center - pitchClass) / 12);
}

export function rootDrone(chord, octave) {
  return nearestPitch(chord.root, 42) + octave * 12;
}

// Match the remaining voices in pitch order, allowing either chord to have extra notes.
function motion(from, to) {
  const [fewer, more] = from.length <= to.length ? [from, to] : [to, from];
  let costs = Array(more.length + 1).fill(0);
  for (const pitch of fewer) {
    const next = [Infinity];
    for (let i = 0; i < more.length; i++) {
      next.push(Math.min(next[i], costs[i] + Math.abs(pitch - more[i])));
    }
    costs = next;
  }
  return costs[more.length];
}

export function playingVoicing({ root, bass, intervals }, previous, octave) {
  const offset = octave * 12;
  if (!previous.length) {
    const rootPitch = nearestPitch(root, 57);
    const notes = intervals.map((interval) => rootPitch + interval);
    if (bass === null || bass === root) return notes.map((pitch) => pitch + offset);
    const lowest = notes[0] - ((root - bass + 12) % 12);
    return [lowest, ...notes.filter((pitch) => pitch % 12 !== bass)].map((pitch) => pitch + offset);
  }

  const classes = new Set(intervals.map((interval) => (root + interval) % 12));
  if (bass !== null) classes.add(bass);
  const choices = [...classes].map((note) => {
    // Include the full range of the starting voicings, including low slash basses.
    const low = 41 + (note - 41 % 12 + 12) % 12;
    return [low, low + 12, low + 24, low + 36].filter((pitch) => pitch <= 78)
      .map((pitch) => pitch + offset);
  });
  let best;
  let mostShared = -1;
  let bestCost = Infinity;

  function search(notes) {
    if (notes.length < choices.length) {
      for (const pitch of choices[notes.length]) search([...notes, pitch]);
      return;
    }
    const sorted = notes.sort((a, b) => a - b);
    if (bass !== null && sorted[0] % 12 !== bass) return;
    const entering = sorted.filter((pitch) => !previous.includes(pitch));
    const shared = sorted.length - entering.length;
    if (shared < mostShared) return;
    const leaving = previous.filter((pitch) => !sorted.includes(pitch));
    const span = sorted.at(-1) - sorted[0];
    const center = (sorted[0] + sorted.at(-1)) / 2;
    const cost = motion(leaving, entering) + 0.02 * (span + Math.abs(center - (62 + offset)));
    if (shared > mostShared || cost < bestCost) {
      best = sorted;
      mostShared = shared;
      bestCost = cost;
    }
  }

  search([]);
  return best;
}
