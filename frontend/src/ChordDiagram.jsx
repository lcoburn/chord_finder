import { memo } from 'react';
import { guitarFingering } from './guitar.js';
import { PLAYING_INTERVALS } from './playingMusic.js';
import { fingering } from './ukulele.js';

const DIAGRAMS = {
  ukulele: { tuning: 'GCEA', strings: ['G', 'C', 'E', 'A'], columns: [28, 48, 68, 88] },
  guitar: { tuning: 'EADGBE', strings: ['E', 'A', 'D', 'G', 'B', 'E'], columns: [23, 37, 51, 65, 79, 93] },
};
const ROWS = [22, 41, 60, 79, 98];

export const ChordDiagram = memo(function ChordDiagram({ name, instrument = 'ukulele' }) {
  if (!name || name === 'N') return null;
  const { tuning, strings, columns } = DIAGRAMS[instrument];
  const frets = instrument === 'guitar' ? guitarFingering(name) : fingering(name, PLAYING_INTERVALS);
  if (!frets) return <p className="voicing-unavailable">No compact {tuning} shape</p>;
  const firstFret = Math.max(...frets) > 4 ? Math.min(...frets.filter((fret) => fret > 0)) : 1;
  const left = columns[0];
  const right = columns.at(-1);
  return <svg
    className="chord-diagram" role="img"
    aria-label={`${name}: ${tuning} frets ${frets.map((fret) => fret < 0 ? 'muted' : fret).join(', ')}`}
    viewBox="0 0 116 122"
  >
    <g stroke="currentColor" strokeWidth="1.25">
      {columns.map((x) => <line key={x} x1={x} x2={x} y1="22" y2="98" />)}
      {ROWS.map((y) => <line key={y} x1={left} x2={right} y1={y} y2={y} />)}
    </g>
    {firstFret === 1
      ? <line x1={left - 0.5} x2={right + 0.5} y1="22" y2="22" stroke="currentColor" strokeWidth="3" />
      : <text x={left - 5} y="35" textAnchor="end">{firstFret}fr</text>}
    {frets.map((fret, i) => {
      if (fret < 0) return <text key={i} x={columns[i]} y="16" textAnchor="middle">×</text>;
      if (fret === 0) return <circle key={i} cx={columns[i]} cy="13" r="3" fill="none" stroke="currentColor" strokeWidth="1.3" />;
      return <circle key={i} cx={columns[i]} cy={32 + (fret - firstFret) * 19} r="5.4" fill="currentColor" />;
    })}
    {strings.map((string, i) => <text key={i} x={columns[i]} y="114" textAnchor="middle">{string}</text>)}
  </svg>;
});
