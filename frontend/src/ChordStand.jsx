import { ChordDiagram } from './ChordDiagram.jsx';
import { chordStatus, chordText } from './music.js';

const UPCOMING_LABELS = ['Next', 'Then', 'After that'];

export function ChordStand({ current, next, label = 'Now playing', instrument, restLabel = chordText('N'), showStatus }) {
  const displayName = (chord) => chord?.name === 'N' ? restLabel : chord?.name ?? '—';

  return <section className="chord-stand" aria-label="Current and upcoming chords">
    <div className="current-chord">
      <p>{label}</p>
      <h2 data-testid="current-chord">{displayName(current)}</h2>
      <ChordDiagram name={current?.name} instrument={instrument} />
      {current?.position && <p className="chord-position">{current.position}</p>}
      {showStatus && current && <span className={current.uncertain ? 'prediction' : 'fit-label'}>{chordStatus(current)}</span>}
    </div>
    {next.length > 0 && <div className="upcoming-chords">
      {next.map((chord, index) => <div key={index} className="upcoming-chord">
        <p>{UPCOMING_LABELS[index]}</p>
        <h3>{displayName(chord)}</h3>
        <ChordDiagram name={chord?.name} instrument={instrument} />
        {chord?.position && <p className="chord-position">{chord.position}</p>}
        {showStatus && chord?.uncertain && <span className="prediction">? Uncertain</span>}
      </div>)}
    </div>}
  </section>;
}
