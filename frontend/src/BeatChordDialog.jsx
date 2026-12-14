import { useEffect, useRef, useState } from 'react';
import { normalizeChordSymbol, parsePlayingChord } from './playingMusic.js';

export function BeatChordDialog({ cell, tray, onSave, onClose }) {
  const dialog = useRef(null);
  const [value, setValue] = useState(cell.chord === 'N' ? '' : cell.chord);
  const [error, setError] = useState('');
  const choices = [...new Set(tray.filter((name) => name !== 'N'))];

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  function change(name) {
    setValue(name);
    setError('');
  }

  function save(event) {
    event.preventDefault();
    const name = normalizeChordSymbol(value);
    if (name !== 'N' && !parsePlayingChord(name)) {
      setError('Use a chord symbol such as Am, Bbmaj9 or C/E.');
      return;
    }
    onSave(name);
  }

  return <dialog ref={dialog} className="chord-dialog" aria-labelledby="beat-editor-title"
    onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <form onSubmit={save}>
      <h3 id="beat-editor-title">Edit bar {cell.bar}, beat {cell.beat}</h3>
      <label className="field-control">Chord symbol
        <input value={value} onChange={(event) => change(event.target.value)} required maxLength={24}
          placeholder="e.g. Dm9" autoComplete="off" autoCapitalize="off" spellCheck={false} />
      </label>
      {choices.length > 0 && <label className="field-control beat-tray-choice">From your tray
        <select value={choices.includes(value) ? value : ''} onChange={(event) => change(event.target.value)}>
          <option value="" disabled>Choose a chord</option>
          {choices.map((name) => <option key={name}>{name}</option>)}
        </select>
      </label>}
      <p className="chord-dialog-hint">Chords and rests last until the next change. Removing a change lets the previous chord or rest continue.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="board-actions">
        <button type="submit" className="action primary">Save chord</button>
        <button type="button" className="action" onClick={onClose}>Cancel</button>
      </div>
      <div className="board-actions">
        <button type="button" className="action" onClick={() => onSave('N')}>Set rest</button>
        {cell.changed && <button type="button" className="action remove-chord" onClick={() => onSave(null)}>Remove change</button>}
      </div>
    </form>
  </dialog>;
}
