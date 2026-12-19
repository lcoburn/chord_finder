import { useEffect, useId, useMemo, useState } from 'react';
import { ChordSheet } from './ChordSheet.jsx';
import { ChordStand } from './ChordStand.jsx';
import { Editor } from './Editor.jsx';
import { Timeline, Waveform } from './Timeline.jsx';
import { chordIndex, clock, validLoop } from './music.js';
import { PracticeControls } from './PracticeControls.jsx';
import { PlayingMode } from './PlayingMode.jsx';
import { useTransport } from './useTransport.js';
import { easierShift, transposeChord, transposeKey } from './ukulele.js';

const EMPTY_CHORDS = [];

export function Practice({ song, analysis, analyzing, retry, onSave, dirty, setDirty, hidden, settings, setSettings, compact }) {
  const [loop, setLoop] = useState({ start: '', end: '', enabled: false });
  const [shift, setShift] = useState(0);
  const [mode, setMode] = useState('playback');
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsId = useId();
  const listening = compact && mode === 'playback';
  const editing = mode === 'edit';
  const accompanying = mode === 'playing';
  const transport = useTransport(`/api/songs/${song.id}/audio`, analysis?.duration ?? song.duration,
    loop.enabled && !hidden && !accompanying ? loop : null);
  const { audio, duration, error, loadingSource, mediaEvents, pause, playing, seek, source, time, toggle } = transport;
  const [saved, setSaved] = useState(false);
  const [meter, setMeter] = useState(4);
  const [firstDownbeat, setFirstDownbeat] = useState(0);
  const chords = analysis?.manual_corrections?.chords ?? analysis?.chords ?? EMPTY_CHORDS;
  const displayChords = useMemo(() => shift === 0 ? chords : chords.map((chord) => ({
    ...chord, name: transposeChord(chord.name, shift),
  })), [chords, shift]);
  const suggestion = useMemo(() => easierShift(chords), [chords]);
  const active = chordIndex(chords, Math.min(time, analysis?.duration ?? duration));
  const current = displayChords[active];
  const next = Array.from({ length: 3 }, (_, index) => displayChords[active + index + 1]);
  const keyName = transposeKey(analysis?.key, shift);
  const stand = analysis && <ChordStand current={current} next={next} showStatus />;

  useEffect(() => {
    if (hidden || accompanying) pause();
  }, [hidden, accompanying, pause]);

  function changeMode(nextMode) {
    if (nextMode === mode) return;
    if (dirty && !window.confirm('Discard your unsaved chord changes?')) return;
    setDirty(false);
    setSaved(false);
    setMode(nextMode);
  }

  return <section className="practice" hidden={hidden} data-listening={listening || undefined}>
    <header className="song-heading">
      <div>
        <h1>{song.title}</h1>
        <p>{[song.artist, keyName && `Estimated key: ${keyName}`].filter(Boolean).join(' / ') || song.filename}</p>
      </div>
      {analysis && !listening && <div className="song-actions">
        <div className="mode-toggle" role="group" aria-label="Song mode">
          <button className="action" aria-pressed={mode === 'playback'} onClick={() => changeMode('playback')}>Playback</button>
          <button className="action" aria-pressed={editing} onClick={() => changeMode('edit')}>Edit chords</button>
          <button className="action" aria-pressed={accompanying} onClick={() => changeMode('playing')}>Playing Mode</button>
        </div>
        {!accompanying && <>
          <button className="action" onClick={() => window.print()} title="Print or save to PDF">Print chord sheet</button>
          <a className="action" href={`/api/songs/${song.id}/analysis?download=true`}>Download JSON</a>
        </>}
      </div>}
    </header>
    <audio ref={audio} aria-label="Song audio" preload="metadata" src={source} {...mediaEvents} />
    {accompanying && !hidden && <PlayingMode songId={song.id} chords={chords} shift={shift}
      settings={settings} setSettings={setSettings} />}
    {!accompanying && <>
      {analyzing && <p className="notice" role="status">Listening for chords and beats. You can play the MP3 while it analyzes.</p>}
      {!analyzing && !analysis && <button className="action" onClick={retry}>Analyze MP3</button>}
      {!listening && stand}
      <section className="transport" aria-label="Playback controls">
        <div className="controls">
          <button type="button" className="action primary play-button" onClick={toggle} disabled={loadingSource}>
            <span aria-hidden="true">{playing ? 'Ⅱ' : '▶'}</span> {playing ? 'Pause' : 'Play'}
          </button>
          <span className="timecode">{clock(time, true)} / {clock(duration)}</span>
          <div className="tempo-display" role="group" aria-label="Estimated tempo">
            <span>Estimated tempo</span>
            <strong>{analysis?.bpm ? `${analysis.bpm} BPM` : analyzing ? 'Analyzing…' : 'Not detected'}</strong>
          </div>
        </div>
        {error && <p role="alert" className="error">{error}</p>}
        <Waveform peaks={analysis?.waveform} time={time} duration={duration} seek={seek}
          loop={validLoop(loop, duration) ? loop : null} disabled={loadingSource} />
      </section>
      {listening && stand}
      {listening && <button type="button" className="action practice-tools-toggle" aria-expanded={toolsOpen}
        aria-controls={toolsId} onClick={() => setToolsOpen(!toolsOpen)}>Practice tools</button>}
      <div id={toolsId} className="practice-tools" hidden={listening && !toolsOpen}>
        <PracticeControls songId={song.id} analysis={analysis} transport={transport} shift={shift}
          setShift={setShift} suggestion={suggestion} loop={loop} setLoop={setLoop} />
        {analysis && <Timeline chords={displayChords} beats={analysis.beats} time={time}
          duration={analysis.duration} active={active} seek={seek} meter={meter} offset={firstDownbeat}>
          {analysis.beats.length > 1 && <div className="bar-controls">
            <label className="field-control">Beats per bar
              <select value={meter} onChange={(event) => {
                const value = Number(event.target.value);
                setMeter(value);
                setFirstDownbeat((beat) => Math.min(beat, value - 1));
              }}>
                {[2, 3, 4, 5, 6, 7].map((value) => <option key={value}>{value}</option>)}
              </select>
            </label>
            <label className="field-control">First downbeat
              <select value={firstDownbeat} onChange={(event) => setFirstDownbeat(Number(event.target.value))}>
                {analysis.beats.slice(0, meter).map((_, i) => <option key={i} value={i}>Beat {i + 1}</option>)}
              </select>
            </label>
          </div>}
        </Timeline>}
      </div>
      {saved && <p role="status" className="notice">Corrections saved.</p>}
      {analysis && editing && <Editor
        key={analysis.manual_corrections?.revision ?? 0}
        analysis={analysis} chords={chords} time={time} seek={seek} onDirty={setDirty}
        onSave={(updated) => { setDirty(false); setSaved(true); onSave(updated); }}
        reload={() => {
          if (window.confirm('Discard unsaved edits and reload the saved chords?')) {
            setDirty(false);
            void retry();
          }
        }}
      />}
    </>}
    {analysis && <ChordSheet song={song} analysis={analysis} chords={displayChords} shift={shift} keyName={keyName} />}
  </section>;
}
