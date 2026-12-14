import { memo, useEffect, useMemo, useRef } from 'react';
import { chordText, clock } from './music.js';

function percentage(value, total) {
  return `${Math.min(100, Math.max(0, value / total * 100))}%`;
}

export function Waveform({ peaks, time, duration, seek, loop, disabled }) {
  const lines = useMemo(() => peaks?.map((peak, i) => {
    const x = (i + 0.5) * 1000 / peaks.length;
    const height = Math.max(0.65, peak * 43);
    return `M${x.toFixed(2)},${(50 - height).toFixed(2)}v${(2 * height).toFixed(2)}`;
  }).join(' '), [peaks]);
  return (
    <div className="waveform">
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
        <path className="wave-base" d="M0,50H1000" />
        {lines && <path className="wave-peaks" d={lines} />}
      </svg>
      {loop && <div className={`wave-loop${loop.enabled ? ' loop-on' : ''}`} aria-hidden="true"
        style={{ left: percentage(Number(loop.start), duration), width: percentage(loop.end - loop.start, duration) }} />}
      <div className="wave-progress" style={{ width: percentage(time, duration) }} />
      <input
        aria-label="Seek through song"
        aria-valuetext={clock(time, true)}
        type="range" min="0" max={duration} step="any"
        value={Math.min(duration, time)}
        disabled={disabled}
        onChange={(event) => seek(Number(event.target.value))}
      />
    </div>
  );
}

const BeatGrid = memo(function BeatGrid({ beats, duration, meter, offset }) {
  return <div className="beat-grid" aria-hidden="true">
    {beats.map((beat, i) => {
      const bar = i >= offset && (i - offset) % meter === 0;
      return <span key={beat} className={bar ? 'bar-line' : 'beat-line'} style={{ left: percentage(beat, duration) }}>
        {bar && <b>{(i - offset) / meter + 1}</b>}
      </span>;
    })}
  </div>;
});

const ChordCells = memo(function ChordCells({ chords, duration, active, activeCell, seek }) {
  return chords.map((chord, i) => <button
    key={i}
    ref={i === active ? activeCell : null}
    type="button"
    className={`chord-cell${chord.uncertain ? ' uncertain' : ''}`}
    aria-current={i === active ? 'true' : undefined}
    aria-label={`${chordText(chord.name)} at ${clock(chord.start, true)}${chord.uncertain ? ', uncertain' : ''}`}
    title={`${chordText(chord.name)} · ${clock(chord.start, true)}–${clock(chord.end, true)}${chord.uncertain ? ' · uncertain' : ''}`}
    style={{ left: percentage(chord.start, duration), width: percentage(chord.end - chord.start, duration) }}
    onClick={() => seek(chord.start)}
  >
    {chord.uncertain && <span aria-hidden="true">? </span>}{chordText(chord.name)}
  </button>);
});

export function Timeline({ chords, beats, time, duration, active, seek, meter, offset, children }) {
  const scroller = useRef(null);
  const activeCell = useRef(null);
  useEffect(() => {
    const rail = scroller.current;
    const cell = activeCell.current;
    if (!cell || !rail) return;
    const within = cell.getBoundingClientRect().left - rail.getBoundingClientRect().left;
    if (within < 0 || within >= rail.clientWidth - 60) {
      rail.scrollLeft += within - 36;
    }
  }, [active, chords]);

  return <section className="timeline-section" aria-label="Chord timeline">
    <div className="section-heading">
      <h2>Chord timeline</h2>
      <p>{beats.length ? `Estimated bars · ${meter} beats per bar` : 'Beat grid unavailable'}</p>
    </div>
    <div className="timeline-scroll" ref={scroller}>
      <div className="timeline" style={{ minWidth: `${Math.min(270000, duration * 110)}px` }}>
        <BeatGrid beats={beats} duration={duration} meter={meter} offset={offset} />
        <ChordCells chords={chords} duration={duration} active={active} activeCell={activeCell} seek={seek} />
        <span className="timeline-needle" aria-hidden="true" style={{ left: percentage(time, duration) }} />
      </div>
    </div>
    {children}
  </section>;
}
