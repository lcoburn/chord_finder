export const NOTES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export const TUNING = [67, 60, 64, 69];
export const INTERVALS = {
  '': [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10],
  maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], m7b5: [0, 3, 6, 10],
  dim: [0, 3, 6], aug: [0, 4, 8], sus2: [0, 2, 7], sus4: [0, 5, 7],
  '6': [0, 4, 7, 9], m6: [0, 3, 7, 9],
};

const NATURAL = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const COMMON = {
  C: [0, 0, 0, 3], Cm: [0, 3, 3, 3], C7: [0, 0, 0, 1],
  Cmaj7: [0, 0, 0, 2], D: [2, 2, 2, 0], Dm: [2, 2, 1, 0], D7: [2, 2, 2, 3],
  E: [4, 4, 4, 2], Em: [0, 4, 3, 2], E7: [1, 2, 0, 2],
  F: [2, 0, 1, 0], Fm: [1, 0, 1, 3], F7: [2, 3, 1, 3],
  G: [0, 2, 3, 2], Gm: [0, 2, 3, 1], G7: [0, 2, 1, 2],
  A: [2, 1, 0, 0], Am: [2, 0, 0, 0], A7: [0, 1, 0, 0],
  Bb: [3, 2, 1, 1], B: [4, 3, 2, 2], Bm: [4, 2, 2, 2], B7: [2, 3, 2, 2],
};

export function pitchClass(note) {
  const accidental = note[1] === '#' ? 1 : note[1] === 'b' ? -1 : 0;
  return (NATURAL[note[0]] + accidental + 12) % 12;
}

export function parseChord(name, intervals = INTERVALS) {
  const parts = /^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/.exec(name);
  if (!parts || !Object.hasOwn(intervals, parts[2])) return null;
  return { root: pitchClass(parts[1]), quality: parts[2], bass: parts[3] ? pitchClass(parts[3]) : null };
}

export function transposeChord(name, semitones, intervals = INTERVALS) {
  if (!semitones) return name;
  const parsed = parseChord(name, intervals);
  if (!parsed) return name;
  const move = (note) => NOTES[((note + semitones) % 12 + 12) % 12];
  return move(parsed.root) + parsed.quality + (parsed.bass === null ? '' : `/${move(parsed.bass)}`);
}

export function transposeKey(key, semitones) {
  if (!key) return null;
  const [tonic, mode] = key.split(' ');
  return `${transposeChord(tonic, semitones)} ${mode}`;
}

const voicings = new WeakMap();

export function fingering(name, intervals = INTERVALS) {
  if (!voicings.has(intervals)) voicings.set(intervals, new Map());
  const shapes = voicings.get(intervals);
  if (shapes.has(name)) return shapes.get(name);
  const chord = parseChord(name, intervals);
  if (!chord) return null;
  const shape = chord.bass === null && COMMON[NOTES[chord.root] + chord.quality];
  const result = shape || findVoicing({ ...chord, intervals: intervals[chord.quality] });
  shapes.set(name, result);
  return result;
}

export function findVoicing({ root, bass, intervals }, tuning = TUNING, allowMuted = false) {
  const required = new Set(intervals.map((interval) => (root + interval) % 12));
  if (bass !== null) required.add(bass);
  if (required.size > tuning.length) return null;
  const choices = tuning.map((midi) => {
    const frets = Array.from({ length: 13 }, (_, fret) => fret).filter((fret) => required.has((midi + fret) % 12));
    if (allowMuted) frets.push(-1);
    return frets;
  });
  let best = null;
  let bestCost = Infinity;

  function search(frets) {
    if (frets.length < tuning.length) {
      for (const fret of choices[frets.length]) search([...frets, fret]);
      return;
    }
    const pressed = frets.filter((fret) => fret > 0);
    const highest = Math.max(0, ...pressed);
    const lowestFret = Math.min(...pressed);
    const span = pressed.length ? highest - lowestFret : 0;
    if (span > 3) return;
    if (pressed.length > 4) {
      // The lowest fretted notes can share a barre if there is no open string between them.
      const barre = frets.slice(frets.indexOf(lowestFret), frets.lastIndexOf(lowestFret) + 1);
      if (barre.includes(0) || pressed.length - pressed.filter((fret) => fret === lowestFret).length + 1 > 4) return;
    }
    const pitches = frets.map((fret, i) => fret < 0 ? -1 : fret + tuning[i]).filter((pitch) => pitch >= 0);
    if (new Set(pitches.map((midi) => midi % 12)).size !== required.size) return;
    const lowest = Math.min(...pitches) % 12;
    if (bass !== null && lowest !== bass) return;
    const bassCost = lowest === root ? 0 : (allowMuted ? 6 : 0.6);
    const cost = highest * 2 + span * 2 + pressed.length + bassCost + (tuning.length - pitches.length) * 2;
    if (cost < bestCost) {
      best = frets;
      bestCost = cost;
    }
  }
  search([]);
  return best;
}

export function easierShift(chords) {
  function cost(shift) {
    let sum = 0;
    for (const chord of chords) {
      if (chord.name === 'N') continue;
      const frets = fingering(transposeChord(chord.name, shift));
      const difficulty = frets ? Math.max(...frets) * 0.5 + frets.filter(Boolean).length : 12;
      sum += difficulty * (chord.end - chord.start);
    }
    return sum;
  }
  let best = 0;
  let lowestCost = cost(0);
  for (const shift of [-1, 1, -2, 2, -3, 3, -4, 4, -5, 5, 6]) {
    const newCost = cost(shift);
    if (newCost < lowestCost - 1e-5) {
      best = shift;
      lowestCost = newCost;
    }
  }
  return best;
}
