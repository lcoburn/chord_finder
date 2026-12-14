import { playingVoicing, rootDrone } from './playingMusic.js';

const PRESETS = {
  church: {
    name: 'Soft church organ',
    harmonics: [1, 0.23, 0.08, 0.13, 0.025, 0.05],
    detunes: [0], vibrato: 0.7, attack: 0.022, level: 0.86,
  },
  hammond: {
    name: 'Hammond jazz organ',
    harmonics: [0.24, 1, 0.35, 0.42, 0, 0.19, 0, 0.13, 0, 0.045],
    ratio: 0.5, detunes: [0], vibrato: 5.5, attack: 0.018,
  },
  harmonium: {
    name: 'Harmonium',
    harmonics: [1, 0.49, 0.37, 0.21, 0.22, 0.1, 0.12, 0.07, 0.08],
    detunes: [-1.5, 1.5], vibrato: 1.6, attack: 0.036,
  },
  shruti: {
    name: 'Shruti box',
    harmonics: [1, 0.16, 0.64, 0.09, 0.35, 0.055, 0.15, 0.04, 0.08],
    detunes: [-2.5, 2.5], vibrato: 0.8, attack: 0.044,
  },
  accordion: {
    name: 'Accordion',
    harmonics: [1, 0.55, 0.28, 0.34, 0.16, 0.22, 0.09, 0.11, 0.06, 0.065],
    detunes: [-6, 6], vibrato: 2.5, attack: 0.024,
  },
  ambient: {
    name: 'Warm ambient synthesiser',
    harmonics: [1, 0.12, 0.17, 0.035, 0.075, 0.02, 0.035],
    detunes: [-5, 5], vibrato: 3, attack: 0.044,
  },
  dream: {
    name: 'Dream synth pad',
    harmonics: [1, 0.08, 0.105, 0.025, 0.018],
    detunes: [-7, 0, 7], vibrato: 1.4, spread: 0.55, attack: 0.028, swell: 0.62, level: 0.72,
  },
};

const DRONE = { harmonics: [1, 0.48, 0.14], detunes: [0], vibrato: 0, attack: 0.11 };
export const INSTRUMENTS = Object.entries(PRESETS).map(([id, preset]) => [id, preset.name]);
export const DEFAULT_SOUND = { instrument: 'church', volume: 50, octave: 0, reverb: 12, transition: 100, drone: false };

function roomImpulse(context) {
  const duration = 1.4;
  const buffer = context.createBuffer(2, Math.ceil(context.sampleRate * duration), context.sampleRate);
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel);
    let filtered = 0;
    for (let i = 0; i < samples.length; i++) {
      filtered = 0.55 * filtered + 0.45 * (Math.random() * 2 - 1);
      const decay = 1 - i / samples.length;
      samples[i] = filtered * decay * decay * decay;
    }
  }
  return buffer;
}

export function createAccompaniment() {
  const AudioContext = window.AudioContext ?? window.webkitAudioContext;
  if (!AudioContext) throw new Error('Web Audio is unavailable');
  const context = new AudioContext({ latencyHint: 'interactive' });
  const bus = context.createBiquadFilter();
  bus.type = 'lowpass';
  bus.frequency.value = 4200;
  bus.Q.value = 0.1;
  const wet = context.createGain();
  wet.gain.value = 0;
  const master = context.createGain();
  master.gain.value = 0;
  const peakLimiter = context.createWaveShaper();
  // Leave the normal mix untouched; soften peaks if several chords overlap.
  peakLimiter.curve = Float32Array.from({ length: 1025 }, (_, i) => {
    const sample = i / 512 - 1;
    const magnitude = Math.abs(sample);
    if (magnitude <= 0.75) return sample;
    const excess = magnitude - 0.75;
    return Math.sign(sample) * (0.75 + excess * (1 - 2 * excess));
  });
  bus.connect(master);
  wet.connect(master);
  master.connect(peakLimiter).connect(context.destination);

  const vibrato = context.createOscillator();
  vibrato.frequency.value = 4.7;
  vibrato.start();
  const waves = new Map();
  const active = new Map();
  const live = new Set();
  const clicks = new Set();
  let chord = null;
  let notes = [];
  let settings = DEFAULT_SOUND;
  let room;
  let roomTimer;

  function prepareRoom() {
    if (room || roomTimer || !settings.reverb) return;
    // Let the first note start before constructing the convolution buffer.
    roomTimer = setTimeout(() => {
      roomTimer = null;
      if (!settings.reverb) return;
      room = context.createConvolver();
      room.buffer = roomImpulse(context);
      bus.connect(room).connect(wet);
    }, 75);
  }

  function target(parameter, value, time, duration) {
    if (parameter.cancelAndHoldAtTime) parameter.cancelAndHoldAtTime(time);
    else parameter.cancelScheduledValues(time);
    parameter.setTargetAtTime(value, time, duration / 5);
  }

  function startVoice(pitch, preset, level, time) {
    if (!waves.has(preset)) {
      const imaginary = Float32Array.of(0, ...preset.harmonics);
      waves.set(preset, context.createPeriodicWave(new Float32Array(imaginary.length), imaginary));
    }
    const envelope = context.createGain();
    const depth = context.createGain();
    depth.gain.value = preset.vibrato;
    envelope.gain.value = 0;
    envelope.connect(bus);
    vibrato.connect(depth);
    const panners = [];
    const oscillators = preset.detunes.map((detune, index) => {
      const oscillator = context.createOscillator();
      oscillator.setPeriodicWave(waves.get(preset));
      oscillator.frequency.value = (preset.ratio ?? 1) * 440 * 2 ** ((pitch - 69) / 12);
      oscillator.detune.value = detune;
      depth.connect(oscillator.detune);
      if (preset.spread && context.createStereoPanner) {
        const panner = context.createStereoPanner();
        panner.pan.value = preset.spread * (2 * index / (preset.detunes.length - 1) - 1);
        oscillator.connect(panner).connect(envelope);
        panners.push(panner);
      } else {
        oscillator.connect(envelope);
      }
      oscillator.start(time);
      return oscillator;
    });
    const voice = { pitch, preset, level, oscillators, envelope };
    oscillators[0].onended = () => {
      oscillators.forEach((oscillator) => oscillator.disconnect());
      panners.forEach((panner) => panner.disconnect());
      vibrato.disconnect(depth);
      depth.disconnect();
      envelope.disconnect();
      live.delete(voice);
    };
    live.add(voice);
    const gain = level / oscillators.length;
    // Give the dream pad a quiet immediate onset, then let the body swell in.
    target(envelope.gain, preset.swell ? gain * 0.17 : gain, time, preset.attack);
    if (preset.swell) target(envelope.gain, gain, time + preset.attack, preset.swell);
    return voice;
  }

  function release(voice, time, duration) {
    target(voice.envelope.gain, 0, time, duration);
    for (const oscillator of voice.oscillators) oscillator.stop(time + duration);
  }

  function update(next) {
    const time = context.currentTime;
    target(master.gain, next.volume / 100, time, 0.03);
    target(wet.gain, next.reverb / 100 * 0.67, time, 0.06);
    const octaveChange = (next.octave - settings.octave) * 12;
    const revoice = next.octave !== settings.octave || next.instrument !== settings.instrument
      || next.drone !== settings.drone;
    settings = next;
    if (chord) prepareRoom();
    if (chord && revoice) {
      notes = notes.map((pitch) => pitch + octaveChange);
      soundVoicing(time);
    }
  }

  function soundVoicing(time) {
    const preset = PRESETS[settings.instrument];
    const transition = settings.transition / 1000;
    const overlap = transition + (preset.swell ?? 0) * 0.16;
    const desired = new Map(notes.map((pitch) => [pitch, {
      pitch, preset, level: 0.4 * (preset.level ?? 1) / Math.sqrt(notes.length),
    }]));
    if (settings.drone) desired.set('drone', { pitch: rootDrone(chord, settings.octave), preset: DRONE, level: 0.095 });
    for (const [key, voice] of active) {
      const replacement = desired.get(key);
      if (!replacement || replacement.preset !== voice.preset || replacement.pitch !== voice.pitch) {
        release(voice, time, overlap);
        active.delete(key);
      }
    }
    for (const [key, { pitch, preset, level }] of desired) {
      const voice = active.get(key);
      if (!voice) {
        active.set(key, startVoice(pitch, preset, level, time));
      } else if (voice.level !== level) {
        voice.level = level;
        target(voice.envelope.gain, level / voice.oscillators.length, time, Math.max(transition, preset.swell ?? 0));
      }
    }
  }

  function resume() {
    return context.state === 'running' ? Promise.resolve() : context.resume();
  }

  return {
    resume,
    now: () => context.currentTime,
    rhythmOutput: { context, destination: peakLimiter },
    click(time, accent) {
      const oscillator = context.createOscillator();
      const envelope = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = accent ? 1320 : 880;
      envelope.gain.setValueAtTime(0, time);
      envelope.gain.linearRampToValueAtTime(accent ? 0.13 : 0.075, time + 0.003);
      envelope.gain.exponentialRampToValueAtTime(0.001, time + 0.045);
      oscillator.connect(envelope).connect(peakLimiter);
      clicks.add(oscillator);
      oscillator.onended = () => {
        clicks.delete(oscillator);
        oscillator.disconnect();
        envelope.disconnect();
      };
      oscillator.start(time);
      oscillator.stop(time + 0.05);
    },
    stopClicks() {
      for (const oscillator of clicks) oscillator.stop();
    },
    start(nextChord, nextSettings, time = context.currentTime) {
      const ready = resume();
      const shift = (nextSettings.octave - settings.octave) * 12;
      notes = playingVoicing(nextChord, notes.map((pitch) => pitch + shift), nextSettings.octave);
      chord = nextChord;
      settings = nextSettings;
      update(nextSettings);
      soundVoicing(time);
      return ready;
    },
    update,
    stop(time = context.currentTime) {
      for (const voice of live) release(voice, time, 0.14);
      active.clear();
      chord = null;
      notes = [];
    },
    close() {
      clearTimeout(roomTimer);
      void context.close().catch(() => {});
    },
  };
}
