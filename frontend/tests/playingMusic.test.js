import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parsePlayingChord, playingVoicing, rootDrone, transposePlayingChord } from '../src/playingMusic.js';

test('extended voicings keep every chord tone and respect slash bass and octave', () => {
  for (const [symbol, classes] of [
    ['C6', [0, 4, 7, 9]], ['Cmaj7', [0, 4, 7, 11]], ['Cm9/Eb', [0, 2, 3, 7, 10]],
    ['Cdim7', [0, 3, 6, 9]], ['Caug', [0, 4, 8]], ['Csus4', [0, 5, 7]],
    ['C7#9', [0, 3, 4, 7, 10]], ['Cmaj9/D', [0, 2, 4, 7, 11]],
  ]) {
    const chord = parsePlayingChord(symbol);
    const notes = playingVoicing(chord, [], 0);
    const led = playingVoicing(chord, [53, 57, 60, 64], 0);
    for (const pitches of [notes, led]) {
      assert.deepEqual(new Set(pitches.map((pitch) => pitch % 12)), new Set(classes), symbol);
      if (chord.bass !== null) assert.equal(pitches[0] % 12, chord.bass, symbol);
    }
    assert.deepEqual(playingVoicing(chord, [], 1), notes.map((pitch) => pitch + 12));
  }
  assert.equal(transposePlayingChord('Cmaj9/E', 2), 'Dmaj9/F#');
  assert.equal(rootDrone(parsePlayingChord('Cmaj9/E'), -1) % 12, 0);
});

test('voice leading keeps shared pitches and moves the remaining notes by the nearest steps', () => {
  assert.deepEqual(playingVoicing(parsePlayingChord('Am'), [60, 64, 67], 0), [60, 64, 69]);
  assert.deepEqual(playingVoicing(parsePlayingChord('Fmaj7'), [60, 64, 69], 0), [60, 64, 65, 69]);
  assert.deepEqual(playingVoicing(parsePlayingChord('Cmaj9'), [48, 62, 64, 67, 71], 0), [48, 62, 64, 67, 71]);
});
