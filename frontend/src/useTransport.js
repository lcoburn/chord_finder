import { useCallback, useEffect, useRef, useState } from 'react';
import { loopTarget } from './music.js';

export function useTransport(originalSource, fallbackDuration, loop) {
  const audio = useRef(null);
  const pending = useRef(null);
  const [source, setSource] = useState(originalSource);
  const [loadingSource, setLoadingSource] = useState(false);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [error, setError] = useState('');
  const duration = length ?? fallbackDuration;

  const seek = useCallback((target) => {
    if (!Number.isFinite(target)) return;
    const position = Math.min(length ?? fallbackDuration, Math.max(0, target));
    if (pending.current) {
      pending.current.time = position;
      return;
    }
    audio.current.currentTime = position;
    setTime(position);
  }, [length, fallbackDuration]);

  async function play() {
    try {
      setError('');
      await audio.current.play();
    } catch (failure) {
      if (failure.name !== 'AbortError') setError('Playback could not start. Try pressing Play again.');
    }
  }

  const pause = useCallback(() => {
    if (pending.current) pending.current.resume = false;
    audio.current?.pause();
  }, []);

  function toggle() {
    if (!audio.current.paused) {
      audio.current.pause();
      return;
    }
    const target = loopTarget(audio.current.currentTime, loop);
    if (target !== null) seek(target);
    void play();
  }

  function adjustSpeed(rate) {
    audio.current.preservesPitch = true;
    audio.current.playbackRate = rate;
    setSpeed(rate);
  }

  function switchSource(url) {
    if (url === source) return;
    pending.current = { time: audio.current.currentTime, resume: !audio.current.paused };
    audio.current.pause();
    setLoadingSource(true);
    setSource(url);
  }

  useEffect(() => {
    if (!playing) return;
    let frame;
    function tick() {
      const element = audio.current;
      const target = loopTarget(element.currentTime, loop);
      if (!element.paused && target !== null && !element.seeking) element.currentTime = target;
      setTime(element.currentTime);
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, loop]);

  const mediaEvents = {
    onLoadedMetadata(event) {
      const element = event.currentTarget;
      const mediaDuration = element.duration;
      if (Number.isFinite(mediaDuration)) setLength(mediaDuration);
      element.preservesPitch = true;
      element.playbackRate = speed;
      setError('');
      if (pending.current) {
        const { time: position, resume } = pending.current;
        pending.current = null;
        element.currentTime = Math.min(position, Number.isFinite(mediaDuration) ? mediaDuration : duration);
        setTime(element.currentTime);
        setLoadingSource(false);
        if (resume) void play();
      }
    },
    onTimeUpdate(event) {
      const element = event.currentTarget;
      if (pending.current) return;
      const target = loopTarget(element.currentTime, loop);
      if (!element.paused && target !== null && !element.seeking) element.currentTime = target;
      setTime(element.currentTime);
    },
    onPlay() { setPlaying(true); },
    onPause() { setPlaying(false); },
    onEnded() {
      setPlaying(false);
      if (loop) {
        seek(Number(loop.start));
        void play();
      }
    },
    onError() {
      pending.current = null;
      setLoadingSource(false);
      setError('The audio could not be loaded. Try changing the key or reimporting the MP3.');
    },
  };
  return {
    audio, duration, time, playing, error, seek, toggle, pause, mediaEvents,
    speed, adjustSpeed, source, switchSource, loadingSource,
  };
}
