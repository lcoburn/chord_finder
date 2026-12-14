import { parsePlayingChord } from './playingMusic.js';
import { findVoicing, NOTES } from './ukulele.js';

const TUNING = [40, 45, 50, 55, 59, 64];
const COMMON = {
  C: [-1, 3, 2, 0, 1, 0], C7: [-1, 3, 2, 3, 1, 0], Cmaj7: [-1, 3, 2, 0, 0, 0],
  D: [-1, -1, 0, 2, 3, 2], Dm: [-1, -1, 0, 2, 3, 1], D7: [-1, -1, 0, 2, 1, 2],
  E: [0, 2, 2, 1, 0, 0], Em: [0, 2, 2, 0, 0, 0], E7: [0, 2, 0, 1, 0, 0],
  F: [1, 3, 3, 2, 1, 1], Fmaj7: [-1, -1, 3, 2, 1, 0],
  G: [3, 2, 0, 0, 0, 3], G7: [3, 2, 0, 0, 0, 1], Gsus4: [3, 3, 0, 0, 1, 3],
  A: [-1, 0, 2, 2, 2, 0], Am: [-1, 0, 2, 2, 1, 0], Am7: [-1, 0, 2, 0, 1, 0], A7: [-1, 0, 2, 0, 2, 0],
  Bm: [-1, 2, 4, 4, 3, 2],
};

const voicings = new Map();

export function guitarFingering(name) {
  if (voicings.has(name)) return voicings.get(name);
  const chord = parsePlayingChord(name);
  if (!chord) return null;
  const shape = chord.bass === null && COMMON[NOTES[chord.root] + chord.quality];
  const result = shape || findVoicing(chord, TUNING, true);
  voicings.set(name, result);
  return result;
}
