// Use the ESM classes directly: Tone's root import eagerly creates a live context.
import { setContext } from 'tone/build/esm/core/Global.js';
import { OfflineContext } from 'tone/build/esm/core/context/OfflineContext.js';
import { MembraneSynth } from 'tone/build/esm/instrument/MembraneSynth.js';
import { NoiseSynth } from 'tone/build/esm/instrument/NoiseSynth.js';

const TIMBRES = {
  drum: {
    bum: { frequency: 59, ratio: 2.5, decay: 0.13, cutoff: 450 },
    cha: { noise: 'pink', decay: 0.075, center: 1450 },
  },
  wood: {
    bum: { frequency: 123, ratio: 1.55, decay: 0.085, cutoff: 720, wave: 'triangle' },
    cha: { frequency: 485, ratio: 1.22, decay: 0.055, cutoff: 1650, wave: 'triangle' },
  },
  brush: {
    bum: { frequency: 73, ratio: 1.55, decay: 0.115, cutoff: 340 },
    cha: { noise: 'pink', attack: 0.016, decay: 0.115, center: 1850 },
  },
  foot: {
    bum: { frequency: 52, ratio: 2.25, decay: 0.105, cutoff: 220, wave: 'triangle' },
    cha: { noise: 'brown', decay: 0.06, center: 680 },
  },
};
const RATE = 44100;
const SLOT = 0.24;
let rendered;

async function renderPercussion() {
  const context = new OfflineContext(1, Object.keys(TIMBRES).length * 2 * SLOT, RATE);
  // Tone's constructors refer to its default context even when one is passed in.
  // Keep that context offline; the app's AudioContext is the only live clock.
  setContext(context);
  const kit = {};
  const voices = [];
  let slot = 0;
  try {
    for (const [sound, timbre] of Object.entries(TIMBRES)) {
      kit[sound] = {};
      for (const [name, spec] of Object.entries(timbre)) {
        const time = slot++ * SLOT;
        const filter = context.createBiquadFilter();
        filter.type = spec.noise ? 'bandpass' : 'lowpass';
        filter.frequency.value = spec.center ?? spec.cutoff;
        filter.Q.value = spec.noise ? 0.65 : 0.35;
        filter.connect(context.rawContext.destination);
        const envelope = { attack: spec.attack ?? 0.002, decay: spec.decay, sustain: 0, release: 0.025 };
        const voice = spec.noise
          ? new NoiseSynth({ context, noise: { type: spec.noise }, envelope })
          : new MembraneSynth({ context, oscillator: { type: spec.wave ?? 'sine' },
            octaves: spec.ratio, pitchDecay: 0.036, envelope });
        voices.push({ voice, filter });
        voice.connect(filter);
        if (spec.noise) voice.triggerAttack(time);
        else voice.triggerAttackRelease(spec.frequency, spec.decay + envelope.attack, time);
        kit[sound][name] = { time };
      }
    }
    const buffer = (await context.render(false)).get();
    const samples = buffer.getChannelData(0);
    for (const timbre of Object.values(kit)) {
      for (const strike of Object.values(timbre)) {
        const first = Math.round(strike.time * RATE);
        const last = Math.min(samples.length, first + Math.round(SLOT * RATE));
        let peak = 0;
        for (let index = first; index < last; index++) peak = Math.max(peak, Math.abs(samples[index]));
        strike.gain = 0.22 / Math.max(peak, 0.05);
      }
    }
    return { kit, buffer };
  } finally {
    for (const { voice, filter } of voices) {
      voice.dispose();
      filter.disconnect();
    }
    context.dispose();
  }
}

export function loadPercussion() {
  rendered ??= renderPercussion().catch((error) => {
    rendered = null;
    throw error;
  });
  return rendered;
}

export function createPercussionPlayer({ context, destination }, { kit, buffer }) {
  const playing = new Set();
  return {
    hit(sound, name, time, level) {
      if (!level) return;
      const { time: offset, gain: volume } = kit[sound][name];
      const source = context.createBufferSource();
      source.buffer = buffer;
      const gain = context.createGain();
      gain.gain.value = level * volume;
      source.connect(gain).connect(destination);
      const note = { source, gain };
      playing.add(note);
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
        playing.delete(note);
      };
      source.start(time, offset, SLOT);
    },
    stop() {
      const now = context.currentTime;
      for (const { source, gain } of playing) {
        gain.gain.setTargetAtTime(0, now, 0.003);
        source.stop(now + 0.012);
      }
    },
  };
}
