import assert from 'node:assert/strict';
import { test } from 'node:test';
import { finishTake, nearestBeat } from '../src/recording.js';

test('a take snaps early and late chord presses to the nearest beat', () => {
  const origin = 10;
  const secondsPerBeat = 0.5;
  const events = new Map();
  for (const [time, chord] of [[9.875, 'C'], [10.125, 'Cmaj7'], [10.75, 'Am7'], [11.49, 'N']]) {
    events.set(nearestBeat(time, origin, secondsPerBeat), chord);
  }
  const take = finishTake({ title: ' First take ', bpm: 120, meter: '3/4', origin, secondsPerBeat, events }, 11.6);
  assert.equal(take.title, 'First take');
  assert.equal(take.beats, 4);
  assert.deepEqual(take.events, [[0, 'Cmaj7'], [2, 'Am7'], [3, 'N']]);
  assert.equal(nearestBeat(9.7, origin, secondsPerBeat), -1);
});

test('stopping after a count-in without playing any chords does not create a take', () => {
  assert.equal(finishTake({ events: new Map([[0, 'N']]) }, 2), null);
});
