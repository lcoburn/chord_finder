import { memo } from 'react';
import { ChordDiagram } from './ChordDiagram.jsx';
import { chordStatus, chordText, clock } from './music.js';

export const ChordSheet = memo(function ChordSheet({ song, analysis, chords, shift, keyName }) {
  const names = [...new Set(chords.map((chord) => chord.name))].filter((name) => name !== 'N');
  const heading = [song.artist, keyName, analysis.bpm ? `${analysis.bpm} BPM` : null,
    shift ? `${shift > 0 ? '+' : ''}${shift} semitones` : 'Original key', 'GCEA tuning'].filter(Boolean);
  return <section className="print-sheet" aria-label="Printable chord sheet">
    <h1>{song.title}</h1>
    <p>{heading.join(' · ')}</p>
    {names.length > 0 && <div className="print-shapes">
      {names.map((name) => <div key={name}><h2>{name}</h2><ChordDiagram name={name} /></div>)}
    </div>}
    <table>
      <thead><tr><th scope="col">Start</th><th scope="col">End</th><th scope="col">Chord</th><th scope="col">Status</th></tr></thead>
      <tbody>{chords.map((chord, i) => <tr key={i}>
        <td>{clock(chord.start, true)}</td>
        <td>{clock(chord.end, true)}</td>
        <td>{chordText(chord.name)}</td>
        <td>{chordStatus(chord)}</td>
      </tr>)}</tbody>
    </table>
  </section>;
});
