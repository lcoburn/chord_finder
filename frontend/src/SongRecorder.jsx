import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { BeatChordDialog } from './BeatChordDialog.jsx';
import { ChordStand } from './ChordStand.jsx';
import { chordIndex } from './music.js';
import { RhythmControls } from './RhythmControls.jsx';
import { SongFileDialog } from './SongFileDialog.jsx';
import { transposePlayingChord } from './playingMusic.js';
import { arrangementChords, MAX_BEATS, METERS, validTempo } from './recording.js';

const SHIFTS = Array.from({ length: 25 }, (_, index) => index - 12);

export function beatLabel(beat) {
  if (!beat) return 'Starting…';
  const { current, beatsPerBar, pass, plays } = beat;
  if (current < 0) return `Count-in ${beatsPerBar + current + 1} of ${beatsPerBar}`;
  const position = `Bar ${Math.floor(current / beatsPerBar) + 1} · beat ${current % beatsPerBar + 1}`;
  return plays > 1 ? `Play ${pass}/${plays} · ${position}` : position;
}

export function SongRecorder({ recorder, settings, rhythm, form, canRecord, onRecord, onNew, onLoad }) {
  const { mode, beat, notice, arrangement, start, finish, busy, loading, loadError, reload } = recorder;
  const [filesOpen, setFilesOpen] = useState(false);
  const tempoField = useRef(null);
  const { fields: { title, bpm, meter }, details, valid, change, save } = form;

  return <section className="song-recorder" aria-label="Make a song">
    <header>
      <div className="song-recorder-heading">
        <h3>Make a song</h3>
        <div className="board-actions">
          <button type="button" className="action primary" disabled={!!mode || busy || !valid} onClick={save}>Save</button>
          <button type="button" className="action" disabled={!!mode || busy} onClick={() => {
            onNew();
            tempoField.current?.focus();
          }}>New song</button>
          <button type="button" className="action" disabled={!!mode || busy} onClick={() => {
            reload();
            setFilesOpen(true);
          }}>Load song</button>
        </div>
      </div>
      <p>Save keeps the arrangement, chord tray, sound and rhythm together. Chord recording starts after a one-bar count-in.</p>
    </header>
    <fieldset className="recorder-setup" disabled={!!mode || busy}>
      <label className="field-control">BPM
        <input ref={tempoField} type="number" min="30" max="300" step="1" value={bpm} onChange={(event) => change('bpm', event.target.value)} />
      </label>
      <label className="field-control">Time signature
        <select value={meter} onChange={(event) => change('meter', event.target.value)}>
          {Object.keys(METERS).map((value) => <option key={value}>{value}</option>)}
        </select>
      </label>
      <label className="field-control take-title">Song name
        <input value={title} maxLength={100} placeholder="Untitled song" onChange={(event) => change('title', event.target.value)} />
      </label>
    </fieldset>
    {meter === '6/8' && <p>In 6/8, BPM counts two dotted-quarter beats per bar.</p>}
    <div className="board-actions">
      <button type="button" className="action" disabled={busy || (mode !== 'metronome' && (!!mode || !validTempo(details.bpm)))}
        onClick={() => mode === 'metronome' ? finish() : void start('metronome', details, settings)}>
        {mode === 'metronome' ? 'Stop metronome' : 'Start metronome'}
      </button>
      {!arrangement?.beats && <button type="button" className="action record-take"
        disabled={busy || (!!mode && mode !== 'metronome') || !canRecord || !valid}
        onClick={() => {
          void start('record', details, settings, arrangement);
          onRecord();
        }}>Record chords</button>}
      {mode === 'metronome' && <span className="metronome-beat">{beatLabel(beat)}</span>}
    </div>
    <RhythmControls rhythm={rhythm} beatsPerBar={METERS[meter]} beat={beat} />
    {!canRecord && <p>Add a chord to the tray before recording.</p>}
    {loading && <p>Loading songs folder…</p>}
    {!filesOpen && loadError && <div className="board-actions">
      <p className="error" role="alert">{loadError}</p>
      <button type="button" className="action" disabled={!!mode || busy} onClick={reload}>Retry songs folder</button>
    </div>}
    {!filesOpen && notice && <p className={notice.error ? 'error' : 'take-notice'} role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
    {filesOpen && <SongFileDialog recorder={recorder} onClose={() => setFilesOpen(false)} onLoad={(song) => {
      onLoad(song);
      setFilesOpen(false);
    }} />}
  </section>;
}

function ArrangementOptions({ form, disabled, onNotice }) {
  const { fields, valid, change, save } = form;
  return <details className="arrangement-options">
    <summary>Song settings</summary>
    <form onSubmit={async (event) => {
      event.preventDefault();
      onNotice(await save());
    }}>
      <fieldset className="recorder-setup" disabled={disabled}>
        <label className="field-control">Tempo (BPM)
          <input type="number" min="30" max="300" step="1" value={fields.bpm} required
            onChange={(event) => change('bpm', event.target.value)} />
        </label>
        <label className="field-control">Transpose
          <select value={fields.transpose} onChange={(event) => change('transpose', Number(event.target.value))}>
            {SHIFTS.map((shift) => <option key={shift} value={shift}>
              {shift === 0 ? 'Original key' : `${shift > 0 ? '+' : '−'}${Math.abs(shift)} semitones`}
            </option>)}
          </select>
        </label>
        <label className="field-control">Play count
          <input type="number" min="1" max="64" step="1" value={fields.plays} required
            onChange={(event) => change('plays', event.target.value)} />
        </label>
        <button type="submit" className="action" disabled={!valid}>Save settings</button>
      </fieldset>
      <p className="board-note">Play count is the total number of times through the saved section. Save to apply the settings.</p>
    </form>
  </details>;
}

export function ArrangementGrid({ recorder, settings, tray, gridRef, onRecord, form }) {
  const { arrangement, beat, mode, start, finish, editBeat, changeBars, busy, extensionWaiting, reload } = recorder;
  const [editing, setEditing] = useState(false);
  const [cell, setCell] = useState(null);
  const [editNotice, setEditNotice] = useState(null);
  const [selectedBars, setSelectedBars] = useState([]);
  const [focusBar, setFocusBar] = useState(null);
  const [previewOpen, setPreviewOpen] = useState(true);
  const [instrument, setInstrument] = useState('ukulele');
  const [previewBeat, setPreviewBeat] = useState(0);
  const previewId = useId();
  const chords = useMemo(() => arrangement && arrangementChords(arrangement), [arrangement]);

  useEffect(() => {
    if (busy || focusBar === null) return;
    const row = gridRef.current?.querySelector('tbody')?.rows[focusBar];
    row?.querySelector('button')?.focus();
    setFocusBar(null);
  }, [busy, focusBar, gridRef]);

  if (!arrangement) return null;
  const hasBeats = arrangement.beats > 0;
  const replaying = mode === 'playback';
  const editable = editing && !mode;
  const activeBeat = replaying ? beat?.current : undefined;
  const beatsPerBar = METERS[arrangement.meter];
  const barCount = Math.ceil(arrangement.beats / beatsPerBar);
  const afterBar = selectedBars.length ? Math.max(...selectedBars) : null;
  const newBar = afterBar === null ? barCount : afterBar + 1;
  const canAdd = Math.max(arrangement.beats, newBar * beatsPerBar) + beatsPerBar <= MAX_BEATS;
  const bpm = validTempo(form.details.bpm) ? form.details.bpm : arrangement.bpm;
  const shift = arrangement.transpose ?? 0;
  const plays = arrangement.plays ?? 1;
  const changes = new Map(arrangement.events);
  let chord = 'N';

  const position = (replaying && beat) || {
    current: editable ? Math.min(previewBeat, arrangement.beats - 1) : 0, beatsPerBar, pass: 1, plays,
  };
  const active = chordIndex(chords, position.current);
  const current = { ...chords[active], position: beatLabel(position) };
  const next = [];
  for (let index = active + 1; index <= active + 3; index++) {
    const pass = position.pass + Math.floor(index / chords.length);
    if (pass > plays) break;
    const upcoming = chords[index % chords.length];
    next.push({ ...upcoming, position: beatLabel({ ...position, current: upcoming.start, pass }) });
  }

  function toggleBar(bar) {
    setSelectedBars((previous) => previous.includes(bar) ? previous.filter((entry) => entry !== bar) : [...previous, bar]);
  }

  function endEditing() {
    setSelectedBars([]);
    setEditing(false);
    setPreviewBeat(0);
  }

  async function saveBarEdit(edit) {
    const result = await changeBars(edit);
    if (!result) return;
    if (result.status === 409) {
      setSelectedBars([]);
      setEditNotice({ text: 'The arrangement changed. Select bars again after it reloads.', error: true });
      reload();
    } else if (result.error) {
      setEditNotice(result);
    } else {
      setSelectedBars([]);
      if (edit.action === 'add') {
        setFocusBar(newBar);
        setPreviewBeat(newBar * beatsPerBar);
        setEditNotice({ text: `Added bar ${newBar + 1}. Tap a beat to choose a chord.` });
      } else {
        setPreviewBeat(Math.min(...edit.bars) * beatsPerBar);
        setEditNotice({ text: `Removed ${edit.bars.length} ${edit.bars.length === 1 ? 'bar' : 'bars'}.` });
      }
    }
  }

  return <section className="arrangement-sheet" ref={gridRef} aria-label="Arrangement">
    <div className="section-heading">
      <div>
        <h3>{arrangement.title}</h3>
        <p>{bpm} BPM · {arrangement.meter}{plays > 1 && ` · ${plays} plays`}
          {bpm !== arrangement.bpm && ' · Unsaved tempo'}</p>
      </div>
      <div className="board-actions">
        <button type="button" className="action arrangement-edit" aria-pressed={editable} disabled={!!mode || busy}
          onClick={() => editing ? endEditing() : setEditing(true)}>{editing ? 'Done editing' : 'Edit arrangement'}</button>
        {hasBeats && <button type="button" className="action" disabled={busy || !!mode || extensionWaiting || arrangement.beats >= MAX_BEATS
          || !tray.some((name) => name !== 'N')} onClick={() => {
          endEditing();
          void start('record', arrangement, settings, arrangement);
          onRecord();
        }}>Continue recording</button>}
        <button type="button" className="action" disabled={!hasBeats || busy || (!!mode && !replaying)} onClick={() => {
          if (replaying) finish();
          else {
            endEditing();
            void start('playback', arrangement, settings, arrangement);
          }
        }}>{replaying ? 'Stop arrangement' : 'Play arrangement'}</button>
        {hasBeats && <button type="button" className="action" aria-expanded={previewOpen} aria-controls={previewId}
          onClick={() => setPreviewOpen(!previewOpen)}>
          <span aria-hidden="true">{previewOpen ? '▾' : '▸'}</span> Chord preview
        </button>}
      </div>
    </div>
    <ArrangementOptions disabled={busy || !!mode} form={form} onNotice={setEditNotice} />
    {editable && <>
      <div className="bar-editor board-actions" role="group" aria-label="Bar editing">
        <button type="button" className="action" disabled={busy || !canAdd}
          onClick={() => { void saveBarEdit({ action: 'add', after_bar: afterBar }); }}>Add bar</button>
        <button type="button" className="action delete-arrangement" disabled={busy || !selectedBars.length || selectedBars.length === barCount}
          onClick={() => {
            const count = selectedBars.length;
            if (window.confirm(`Remove ${count} selected ${count === 1 ? 'bar' : 'bars'}? Later bars will move up.`)) {
              void saveBarEdit({ action: 'remove', bars: selectedBars });
            }
          }}>Remove selected bars{selectedBars.length > 0 && ` (${selectedBars.length})`}</button>
      </div>
      <p className="board-note">{barCount > 0 && selectedBars.length === barCount
        ? 'Keep at least one bar, or use Delete arrangement to remove the whole take.'
        : 'Tap a beat to edit it, or tick bar numbers to select rows. Add bar inserts a rest bar after the last selection, or at the end.'}</p>
    </>}
    {editNotice && <p className={editNotice.error ? 'error' : 'board-note take-notice'}
      role={editNotice.error ? 'alert' : 'status'}>{editNotice.text}</p>}
    {!hasBeats && <p className="board-note">Record chords or add a bar to start the arrangement.</p>}
    {hasBeats && <div className="arrangement-workspace" data-preview-open={previewOpen}>
      <aside className="arrangement-preview" id={previewId} aria-label="Chord preview" hidden={!previewOpen}>
        {previewOpen && <>
          <label className="field-control preview-instrument">Diagrams
            <select value={instrument} onChange={(event) => setInstrument(event.target.value)}>
              <option value="ukulele">Ukulele</option>
              <option value="guitar">Guitar</option>
            </select>
          </label>
          <ChordStand current={current} next={next} label={replaying ? 'Now playing' : 'Preview'}
            instrument={instrument} restLabel="Rest" />
        </>}
      </aside>
      <div className="arrangement-scroll" tabIndex={0} role="region" aria-label="Scroll arrangement">
        <table className="arrangement-grid" aria-label="Chord beat grid">
          <thead><tr>
            <th scope="col">Bar</th>
            {Array.from({ length: beatsPerBar }, (_, beat) => <th key={beat} scope="col">Beat {beat + 1}</th>)}
          </tr></thead>
          <tbody>
            {Array.from({ length: barCount }, (_, bar) => <tr key={bar} data-selected={editable && selectedBars.includes(bar)}>
              <th scope="row">{editable ? <label className="select-bar">
                <input type="checkbox" aria-label={`Select bar ${bar + 1}`} checked={selectedBars.includes(bar)} disabled={busy}
                  onChange={() => toggleBar(bar)} />
                {bar + 1}
              </label> : bar + 1}</th>
              {Array.from({ length: beatsPerBar }, (_, beat) => {
                const index = bar * beatsPerBar + beat;
                if (index >= arrangement.beats) return <td key={beat} />;
                const changed = changes.has(index);
                if (changed) chord = transposePlayingChord(changes.get(index), shift);
                const label = chord === 'N' ? 'Rest' : chord;
                const beatChord = { index, bar: bar + 1, beat: beat + 1, chord, changed };
                return <td key={beat} data-change={changed} aria-current={index === activeBeat ? 'true' : undefined}>
                  {editable ? <button type="button" className="beat-chord" disabled={busy}
                    aria-label={`Bar ${beatChord.bar}, beat ${beatChord.beat}: ${label}`}
                    onClick={() => {
                      setPreviewBeat(index);
                      setCell(beatChord);
                    }}>{label}</button> : label}
                </td>;
              })}
            </tr>)}
          </tbody>
        </table>
      </div>
    </div>}
    {cell && <BeatChordDialog cell={cell} tray={tray.map((name) => transposePlayingChord(name, shift))}
      onClose={() => setCell(null)} onSave={(name) => {
      void editBeat(cell.index, name === null ? null : transposePlayingChord(name, -shift)).then(setEditNotice);
      setCell(null);
    }} />}
  </section>;
}
