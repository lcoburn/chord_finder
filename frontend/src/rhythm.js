export const RHYTHM_PRESETS = {
  Walking: { steps: ['bum', 'cha'], accents: 'first', swing: 50, human: 28, accent: 26 },
  Marching: { steps: ['bum', 'cha'], accents: 'bum', swing: 50, human: 5, accent: 45 },
  'Military march': { steps: ['bum', 'cha-cha-cha', 'bum', 'cha-cha'], accents: 'bum', swing: 50, human: 5, accent: 45 },
  Backbeat: { steps: ['bum', 'cha'], accents: 'cha', swing: 50, human: 18, accent: 47 },
  Swing: { steps: ['bum', 'both'], accents: 'first', swing: 64, human: 24, accent: 24 },
  Shuffle: { steps: ['both'], accents: 'first', swing: 67, human: 15, accent: 30 },
  Waltz: { steps: ['bum', 'cha', 'cha'], accents: 'first', swing: 50, human: 20, accent: 40 },
};

export const PERCUSSION_SOUNDS = {
  drum: 'Drum', wood: 'Wood', brush: 'Brush', foot: 'Foot stomp',
};

const STEP_VOICES = {
  rest: [],
  bum: ['bum'],
  cha: ['cha'],
  both: ['bum', 'cha'],
  'cha-bum': ['cha', 'bum'],
  'bum-bum': ['bum', 'bum'],
  'cha-cha': ['cha', 'cha'],
  'bum-bum-bum': ['bum', 'bum', 'bum'],
  'bum-bum-cha': ['bum', 'bum', 'cha'],
  'bum-cha-bum': ['bum', 'cha', 'bum'],
  'bum-cha-cha': ['bum', 'cha', 'cha'],
  'cha-bum-bum': ['cha', 'bum', 'bum'],
  'cha-bum-cha': ['cha', 'bum', 'cha'],
  'cha-cha-bum': ['cha', 'cha', 'bum'],
  'cha-cha-cha': ['cha', 'cha', 'cha'],
};

export const STEP_LABELS = Object.fromEntries(Object.entries(STEP_VOICES).map(([pattern, voices]) => {
  if (pattern === 'rest') return [pattern, 'Rest'];
  const text = voices.join(pattern === 'both' ? ' + ' : ' ');
  return [pattern, text[0].toUpperCase() + text.slice(1)];
}));

export const DEFAULT_RHYTHM = {
  mode: 'original',
  playback: false,
  preset: 'Walking',
  sound: 'drum',
  bum: 46,
  cha: 35,
  chaOffset: 0,
  swing: 50,
  human: 28,
  accent: 26,
  edits: {},
};

export function choosePreset(settings, name) {
  const { swing, human, accent } = RHYTHM_PRESETS[name];
  return { ...settings, preset: name, swing, human, accent, edits: {} };
}

export function barPosition(beat, beatsPerBar) {
  return ((beat % beatsPerBar) + beatsPerBar) % beatsPerBar;
}

export function rhythmStep(settings, beatsPerBar, beat) {
  const { steps, accents } = RHYTHM_PRESETS[settings.preset];
  const sound = settings.preset === 'Waltz' && beat > 0 ? 'cha' : steps[beat % steps.length];
  const accent = accents === 'first' ? beat === 0 : sound === accents;
  return { sound, accent, ...settings.edits[beatsPerBar]?.[beat] };
}

export function changeRhythmStep(settings, size, beat, change) {
  return {
    ...settings,
    edits: { ...settings.edits, [size]: { ...settings.edits[size], [beat]: {
      ...settings.edits[size]?.[beat], ...change,
    } } },
  };
}

function hitOffset(period, count, hit, swing, delta) {
  if (hit === 0) return Math.max(-period * 0.18, Math.min(period * 0.18, delta));
  if (count === 2) return Math.max(period * 0.25, Math.min(period * 0.94, period * swing / 100 + delta));

  // Give each triplet hit its own window so a large offset cannot swap their order.
  const spacing = period / count;
  const shift = Math.max(-spacing * 0.4, Math.min(spacing * 0.4, delta));
  return spacing * hit + shift;
}

export function rhythmHits(settings, beatsPerBar, beat, period, random = Math.random) {
  const index = barPosition(beat, beatsPerBar);
  const { sound, accent } = rhythmStep(settings, beatsPerBar, index);
  const voices = STEP_VOICES[sound];
  const human = settings.human / 100;
  return voices.map((voice, hit) => {
    const first = hit === 0;
    const jitter = index === 0 && first && voice === 'bum' ? 0 : (random() * 2 - 1) * 0.014 * human;
    const chaOffset = voice === 'cha' ? settings.chaOffset / 1000 : 0;
    const variation = 1 + (random() * 2 - 1) * 0.16 * human;
    const strength = accent && first ? 1 + settings.accent / 100 * 0.65 : 1;
    const offset = hitOffset(period, voices.length, hit, settings.swing, chaOffset + jitter);
    const level = Math.min(1, settings[voice] / 100 * strength * variation * (first ? 1 : 0.78));
    return { voice, offset, level };
  });
}
