import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chordIndex, clock, loopTarget, validLoop } from '../src/music.js';

test('half-open chord boundaries and seek to the end', () => {
  const chords = [{ start: 0, end: 1 }, { start: 1, end: 3 }];
  assert.equal(chordIndex(chords, 0), 0);
  assert.equal(chordIndex(chords, 0.999), 0);
  assert.equal(chordIndex(chords, 1), 1);
  assert.equal(chordIndex(chords, 3), 1);
  assert.equal(chordIndex([], 1), -1);
  assert.equal(chordIndex(chords, 3.01), -1);
  assert.equal(clock(66.29, true), '1:06.2');
});

test('loop validation and exact end is exclusive', () => {
  const loop = { start: '1.2', end: '1.4' };
  assert.equal(validLoop(loop, 2), true);
  assert.equal(validLoop({ start: '', end: '1.4' }, 2), false);
  assert.equal(validLoop(loop, 1.39), false);
  assert.equal(loopTarget(1.399, loop), null);
  assert.equal(loopTarget(1.4, loop), 1.2);
  assert.equal(loopTarget(1, loop), 1.2);
});
