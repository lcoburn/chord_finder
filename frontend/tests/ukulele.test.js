import assert from 'node:assert/strict';
import { test } from 'node:test';
import { INTERVALS, NOTES, TUNING, easierShift, fingering, parseChord, transposeChord, transposeKey } from '../src/ukulele.js';

test('all recognized chord types have compact GCEA voicings', () => {
  for (const note of NOTES) {
    for (const [quality, intervals] of Object.entries(INTERVALS)) {
      const name = note + quality;
      const frets = fingering(name);
      assert.equal(frets.length, 4, name);
      const pressed = frets.filter(Boolean);
      assert.ok(Math.max(...pressed) - Math.min(...pressed) <= 3, name);
      const pitches = new Set(frets.map((fret, i) => (fret + TUNING[i]) % 12));
      const expected = new Set(intervals.map((interval) => (parseChord(name).root + interval) % 12));
      assert.deepEqual(pitches, expected, name);
    }
  }
});

test('transpose notes, slash bass and key; suggest an easier shape', () => {
  assert.equal(transposeChord('G#m7/B', -3), 'Fm7/Ab');
  assert.equal(transposeChord('N', 3), 'N');
  assert.equal(transposeKey('B minor', 1), 'C minor');
  assert.equal(easierShift([{ name: 'C', start: 0, end: 2 }]), 0);
  assert.notEqual(easierShift([{ name: 'B', start: 0, end: 2 }]), 0);
});

test('familiar shapes, enharmonic spelling and a slash bass', () => {
  assert.deepEqual(fingering('C'), [0, 0, 0, 3]);
  assert.deepEqual(fingering('Am'), [2, 0, 0, 0]);
  assert.deepEqual(fingering('A#'), fingering('Bb'));
  const inversion = fingering('C/E');
  assert.equal(Math.min(...inversion.map((fret, i) => fret + TUNING[i])) % 12, 4);
  assert.equal(fingering('N'), null);
});
