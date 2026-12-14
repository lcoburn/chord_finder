import { useState } from 'react';
import { request } from './api.js';
import { clock } from './music.js';

export function Editor({ analysis, chords, time, seek, onSave, onDirty, reload }) {
  const [draft, setDraft] = useState(chords);
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);

  function change(updated) {
    setDraft(updated);
    onDirty(true);
    setNotice(null);
  }

  function rename(index, name) {
    change(draft.map((chord, i) => i === index ? { ...chord, name } : chord));
  }

  function boundary(index, value) {
    change(draft.map((chord, i) => {
      if (i === index) return { ...chord, start: value };
      if (i === index - 1) return { ...chord, end: value };
      return chord;
    }));
  }

  function split(index) {
    const chord = draft[index];
    const start = Number(chord.start);
    const end = Number(chord.end);
    const point = Math.round((time > start && time < end ? time : (start + end) / 2) * 10000) / 10000;
    if (!(point > start && point < end)) {
      setNotice({ message: 'This chord is too short to split.' });
      return;
    }
    change([...draft.slice(0, index), { ...chord, end: point },
      { ...chord, start: point }, ...draft.slice(index + 1)]);
  }

  function join(index) {
    const joined = { ...draft[index], end: draft[index + 1].end };
    change([...draft.slice(0, index), joined, ...draft.slice(index + 2)]);
  }

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const updated = await request(`/songs/${analysis.song.id}/corrections`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          revision: analysis.manual_corrections?.revision ?? 0,
          analysis_model: analysis.model,
          chords: draft.map(({ name, start, end }) => ({ name, start: Number(start), end: Number(end) })),
        }),
      });
      onSave(updated);
    } catch (error) {
      setNotice({ message: error.message, canReload: error.status === 409 });
    } finally {
      setSaving(false);
    }
  }

  return <section className="editor" aria-label="Chord editor">
    <div className="section-heading">
      <h2>Correct chords</h2>
      <p>Original key · Times in seconds</p>
    </div>
    <p>Change a start time to move the shared boundary. Split at the playhead, or at the midpoint if it’s outside the chord.</p>
    <form onSubmit={save}>
      <fieldset disabled={saving}>
        <div className="editor-scroll">
          <table>
            <thead><tr><th scope="col">Chord</th><th scope="col">Start</th><th scope="col">End</th><th scope="col">Actions</th></tr></thead>
            <tbody>{draft.map((chord, i) => <tr key={i}>
              <td>
                <input aria-label={`Chord ${i + 1}`} value={chord.name} onChange={(event) => rename(i, event.target.value)} required maxLength={24} />
                {chord.uncertain && <span className="prediction">? Uncertain</span>}
              </td>
              <td>{i === 0 ? '0' : <input
                aria-label={`Start of chord ${i + 1}`} type="number" step="0.0001" min="0"
                max={analysis.duration} value={chord.start} required
                onChange={(event) => boundary(i, event.target.value)}
              />}</td>
              <td>{chord.end}</td>
              <td><div className="edit-actions">
                <button className="action" type="button" onClick={() => seek(Number(chord.start))} title={`Go to ${clock(Number(chord.start), true)}`}>Go to</button>
                <button className="action" type="button" onClick={() => split(i)} aria-label={`Split chord ${i + 1}`}>Split</button>
                <button className="action" type="button" onClick={() => join(i)} disabled={i === draft.length - 1} aria-label={`Join chord ${i + 1} with next`}>Join next</button>
              </div></td>
            </tr>)}</tbody>
          </table>
        </div>
        <div className="edit-save">
          <button type="submit" className="action primary">{saving ? 'Saving…' : 'Save corrections'}</button>
          {notice && <span className="error" role="alert">{notice.message}</span>}
          {notice?.canReload && <button className="action" type="button" onClick={reload}>Reload chords</button>}
        </div>
      </fieldset>
    </form>
  </section>;
}
