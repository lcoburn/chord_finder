import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changeRhythmStep, choosePreset, DEFAULT_RHYTHM, rhythmHits, rhythmStep, STEP_LABELS } from '../src/rhythm.js';

test('presets and edits fill the current bar without changing its meter', () => {
  const waltz = choosePreset(DEFAULT_RHYTHM, 'Waltz');
  assert.deepEqual([0, 1, 2].map((beat) => rhythmStep(waltz, 3, beat).sound), ['bum', 'cha', 'cha']);
  const edited = changeRhythmStep(waltz, 3, 1, { sound: 'rest', accent: true });
  assert.deepEqual(rhythmStep(edited, 3, 1), { sound: 'rest', accent: true });
  assert.equal(rhythmStep(edited, 4, 1).sound, 'cha');
  assert.deepEqual(rhythmHits(edited, 3, 1, 0.5), []);
});

test('swing, offset, accent and humanisation apply to hits within the shared beat', () => {
  const settings = { ...choosePreset(DEFAULT_RHYTHM, 'Shuffle'), human: 0, swing: 65, chaOffset: 20 };
  const period = 0.4;
  const [primary, upbeat] = rhythmHits(settings, 4, 0, period);
  assert.equal(primary.voice, 'bum');
  assert.equal(primary.offset, 0);
  assert.ok(primary.level > settings.bum / 100);
  assert.equal(upbeat.voice, 'cha');
  assert.ok(Math.abs(upbeat.offset - 0.28) < 1e-8);
  assert.equal(rhythmHits({ ...settings, cha: 0 }, 4, 0, period)[1].level, 0);
  const [, humanised] = rhythmHits({ ...settings, human: 100 }, 4, 1, period, () => 1);
  assert.ok(humanised.offset > upbeat.offset && humanised.level > upbeat.level);
  const [, fast] = rhythmHits({ ...settings, swing: 75, human: 100, chaOffset: 55 }, 4, 1, 0.2, () => 1);
  assert.ok(fast.offset < 0.2);
});

test('every one-, two-, and three-hit pattern has a distinct ordered sequence', () => {
  const sequences = Object.keys(STEP_LABELS).map((sound) => {
    const settings = changeRhythmStep(DEFAULT_RHYTHM, 4, 0, { sound });
    const hits = rhythmHits(settings, 4, 0, 0.2);
    return hits.map(({ voice }) => voice).join(' ');
  });
  assert.equal(new Set(sequences).size, 15);
  assert.deepEqual([0, 1, 2, 3].map((count) => sequences.filter((sequence) =>
    sequence.split(' ').filter(Boolean).length === count).length), [1, 2, 4, 8]);

  const settings = changeRhythmStep({ ...DEFAULT_RHYTHM, human: 100, chaOffset: 55 }, 4, 0, { sound: 'cha-cha-bum' });
  const hits = rhythmHits(settings, 4, 0, 0.2, () => 1);
  assert.ok(hits[0].offset < hits[1].offset && hits[1].offset < hits[2].offset && hits[2].offset < 0.2);
});
