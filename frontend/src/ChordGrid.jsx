import { useEffect, useRef, useState } from 'react';
import { NOTES } from './ukulele.js';

const ROOTS = [...NOTES.slice(NOTES.indexOf('A')), ...NOTES.slice(0, NOTES.indexOf('A'))];
const GROUPS = {
  Common: [['Major', ''], ['Minor', 'm'], ['Maj7', 'maj7'], ['6', '6'], ['7', '7']],
  Sevenths: [['7', '7'], ['Maj7', 'maj7'], ['m7', 'm7'], ['m7♭5', 'm7b5'], ['Dim7', 'dim7'], ['7sus4', '7sus4']],
  Ninths: [['9', '9'], ['Maj9', 'maj9'], ['m9', 'm9'], ['Add9', 'add9'], ['madd9', 'madd9'], ['9sus4', '9sus4']],
  More: [['m6', 'm6'], ['Dim', 'dim'], ['Aug', 'aug'], ['Sus2', 'sus2'], ['Sus4', 'sus4']],
};

export function ChordGrid({ onAdd, onClose }) {
  const dialog = useRef(null);
  const grid = useRef(null);
  const [group, setGroup] = useState('Common');
  const [accidentals, setAccidentals] = useState(false);
  const [picks, setPicks] = useState([]);
  const roots = accidentals ? ROOTS : ROOTS.filter((root) => root.length === 1);
  const selected = new Set(picks);

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  function chooseGroup(next) {
    setGroup(next);
    grid.current.scrollLeft = 0;
  }

  return <dialog ref={dialog} className="chord-dialog chord-grid-dialog" aria-labelledby="chord-grid-heading"
    onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <header>
      <h3 id="chord-grid-heading">Choose chords</h3>
      <p className="chord-dialog-hint">Pick chords in the order you want them in your tray.</p>
    </header>
    <div className="chord-grid-options">
      <div className="board-actions chord-families" role="group" aria-label="Chord types">
        {Object.keys(GROUPS).map((family) => <button key={family} type="button" className="action"
          aria-pressed={family === group} onClick={() => chooseGroup(family)}>{family}</button>)}
      </div>
      <label className="option-toggle">
        <input type="checkbox" checked={accidentals} onChange={(event) => setAccidentals(event.target.checked)} />
        Show sharps and flats
      </label>
    </div>
    <div className="chord-grid-scroll" ref={grid} tabIndex={0} role="region" aria-label="Scroll chord choices">
      <table className="chord-grid" aria-label="Chord choices">
        <thead>
          <tr>
            <th scope="col">Root</th>
            {GROUPS[group].map(([label, suffix]) => <th key={suffix} scope="col">{label}</th>)}
          </tr>
        </thead>
        <tbody>
          {roots.map((root) => <tr key={root}>
            <th scope="row">{root}</th>
            {GROUPS[group].map(([, suffix]) => {
              const name = root + suffix;
              return <td key={suffix}>
                <button type="button" className="grid-chord" data-picked={selected.has(name)}
                  aria-label={`Add ${name}`} onClick={() => setPicks((previous) => [...previous, name])}>{name}</button>
              </td>;
            })}
          </tr>)}
        </tbody>
      </table>
    </div>
    <footer>
      <p className="chord-dialog-hint" role="status">
        {picks.length ? `${picks.length} selected: ${picks.slice(-5).join(', ')}${picks.length > 5 ? ' (latest)' : ''}` : 'No chords selected yet.'}
      </p>
      <div className="board-actions">
        <button type="button" className="action primary" disabled={!picks.length} onClick={() => onAdd(picks)}>Add to tray</button>
        <button type="button" className="action" disabled={!picks.length}
          onClick={() => setPicks((previous) => previous.slice(0, -1))}>Undo last</button>
        <button type="button" className="action" onClick={onClose}>Cancel</button>
      </div>
    </footer>
  </dialog>;
}
