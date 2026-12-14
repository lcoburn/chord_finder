import { useCallback, useEffect, useRef, useState } from 'react';
import { barPosition, DEFAULT_RHYTHM, rhythmHits } from './rhythm.js';

export function useRhythm(engine) {
  const [settings, setSettings] = useState(DEFAULT_RHYTHM);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const current = useRef(DEFAULT_RHYTHM);
  const implementation = useRef(null);
  const pending = useRef(null);
  const player = useRef(null);

  const stop = useCallback(() => player.current?.player.stop(), []);
  useEffect(() => stop, [stop]);

  function change(next) {
    const previous = current.current;
    current.current = next;
    setSettings(next);
    if (previous.mode !== next.mode || previous.playback !== next.playback) {
      engine.current?.stopClicks();
      stop();
    }
    if (next.mode !== 'tone' || implementation.current || pending.current) return;
    setError('');
    setLoading(true);
    pending.current = import('./tonePercussion.js').then(async (tone) => {
      const percussion = await tone.loadPercussion();
      implementation.current = { createPlayer: tone.createPercussionPlayer, percussion };
      if (current.current.mode === 'tone') engine.current?.stopClicks();
    }).catch(() => {
      if (current.current.mode !== 'tone') return;
      current.current = { ...current.current, mode: 'original' };
      setSettings(current.current);
      setError('Tone.js percussion could not load. The original metronome is active.');
    }).finally(() => {
      pending.current = null;
      setLoading(false);
    });
  }

  function playBeat(audio, { beat, beatsPerBar, period, start, now, guide }) {
    const options = current.current;
    if (!guide && !options.playback) return;
    if (options.mode !== 'tone' || !implementation.current) {
      audio.click(Math.max(start, now), barPosition(beat, beatsPerBar) === 0);
      return;
    }
    for (const { voice, offset, level } of rhythmHits(options, beatsPerBar, beat, period)) {
      if (!level) continue;
      if (player.current?.audio !== audio) {
        const { createPlayer, percussion } = implementation.current;
        player.current = { audio, player: createPlayer(audio.rhythmOutput, percussion) };
      }
      player.current.player.hit(options.sound, voice, Math.max(now, start + offset), level);
    }
  }

  return {
    settings, change, error, loading,
    clock: { playBeat, stop },
  };
}
