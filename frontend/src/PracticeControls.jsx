import { useState } from 'react';
import { request } from './api.js';
import { validLoop } from './music.js';
import { transposeKey } from './ukulele.js';

const RATES = [0.5, 0.65, 0.75, 0.85, 1, 1.15, 1.25, 1.5];
const SHIFTS = Array.from({ length: 13 }, (_, i) => i - 6);

function shiftLabel(key, shift) {
  const steps = shift >= 0 ? `+${shift}` : `−${Math.abs(shift)}`;
  if (!shift) return key ? `${key} (original)` : 'Original';
  return key ? `${transposeKey(key, shift)} (${steps})` : `${steps} semitones`;
}

export function PracticeControls({
  songId, analysis, transport, shift, setShift, suggestion, loop, setLoop,
}) {
  const [preparing, setPreparing] = useState(false);
  const [pitchError, setPitchError] = useState('');
  const { speed, adjustSpeed, switchSource, loadingSource, duration, time } = transport;
  const key = analysis?.key;
  const playable = validLoop(loop, duration);

  async function transpose(semitones) {
    if (semitones === shift) return;
    setPreparing(true);
    setPitchError('');
    try {
      const url = semitones
        ? (await request(`/songs/${songId}/pitch/${semitones}`, { method: 'POST' })).url
        : `/api/songs/${songId}/audio`;
      switchSource(url);
      setShift(semitones);
    } catch (failure) {
      setPitchError(failure.message);
    } finally {
      setPreparing(false);
    }
  }

  function setPoint(point, value) {
    setLoop((previous) => {
      const edited = { ...previous, [point]: value };
      return { ...edited, enabled: previous.enabled && validLoop(edited, duration) };
    });
  }

  return <div className="practice-controls">
    <div className="control-row">
      <label className="field-control">Speed
        <select value={speed} onChange={(event) => adjustSpeed(Number(event.target.value))}>
          {RATES.map((rate) => <option value={rate} key={rate}>{rate}×</option>)}
        </select>
      </label>
      <label className="field-control">Transpose
        <select value={shift} disabled={!analysis || preparing || loadingSource}
          onChange={(event) => { void transpose(Number(event.target.value)); }}>
          {SHIFTS.map((semitones) => <option key={semitones} value={semitones}>{shiftLabel(key, semitones)}</option>)}
        </select>
      </label>
      {!!suggestion && suggestion !== shift && <button className="action" disabled={preparing || loadingSource}
        onClick={() => { void transpose(suggestion); }}>Try {key ? transposeKey(key, suggestion) : shiftLabel(null, suggestion)}</button>}
      {(preparing || loadingSource) && <span role="status">Preparing shifted audio…</span>}
    </div>
    <div className="control-row" role="group" aria-label="A–B loop">
      <label className="field-control">A <input aria-label="Loop start (seconds)" type="number" step=".001" min="0"
        max={duration} value={loop.start} placeholder="sec" onChange={(event) => setPoint('start', event.target.value)} /></label>
      <button className="action" onClick={() => setPoint('start', (Math.floor(time * 1000) / 1000).toString())}>Set A</button>
      <label className="field-control">B <input aria-label="Loop end (seconds)" type="number" step=".001" min="0"
        max={duration} value={loop.end} placeholder="sec" onChange={(event) => setPoint('end', event.target.value)} /></label>
      <button className="action" onClick={() => setPoint('end', (Math.floor(time * 1000) / 1000).toString())}>Set B</button>
      <button className="action loop-button" aria-pressed={loop.enabled} disabled={!playable}
        onClick={() => setLoop((previous) => ({ ...previous, enabled: !previous.enabled }))}>Loop A–B</button>
      {loop.start !== '' && loop.end !== '' && !playable && <span className="prediction">Set B at least 0.2 s after A, within the song.</span>}
    </div>
    {pitchError && <p role="alert" className="error">{pitchError}</p>}
  </div>;
}
