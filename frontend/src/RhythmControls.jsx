import {
  barPosition, changeRhythmStep, choosePreset, PERCUSSION_SOUNDS, RHYTHM_PRESETS, rhythmStep, STEP_LABELS,
} from './rhythm.js';

const STEPS = Object.keys(STEP_LABELS);

function RhythmRange({ label, value, min = 0, max = 100, unit = '%', onChange }) {
  return <label className="field-control rhythm-range">
    {label} <span aria-hidden="true">{value}{unit}</span>
    <input type="range" min={min} max={max} value={value}
      aria-valuetext={`${value}${unit}`} onChange={(event) => onChange(event.target.valueAsNumber)} />
  </label>;
}

export function RhythmControls({ rhythm, beatsPerBar, beat }) {
  const { settings, change, loading, error } = rhythm;
  const experimental = settings.mode === 'tone';
  const size = beat?.beatsPerBar ?? beatsPerBar;
  const activeBeat = beat ? barPosition(beat.current, size) : null;
  const set = (field, value) => change({ ...settings, [field]: value });

  return <section className="rhythm-controls" aria-label="Metronome and rhythm">
    <div className="rhythm-control-row">
      <label className="field-control">Metronome sound
        <select value={settings.mode} onChange={(event) => set('mode', event.target.value)}>
          <option value="original">Original metronome</option>
          <option value="tone">Tone.js rhythm accompaniment</option>
        </select>
      </label>
      <label className="option-toggle">
        <input type="checkbox" checked={settings.playback} onChange={(event) => set('playback', event.target.checked)} />
        Play during arrangement
      </label>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {experimental && <>
      {loading && <p>Preparing percussion…</p>}
      <div className="rhythm-control-row">
        <label className="field-control">Rhythm preset
          <select value={settings.preset} onChange={(event) => change(choosePreset(settings, event.target.value))}>
            {Object.keys(RHYTHM_PRESETS).map((preset) => <option key={preset}>{preset}</option>)}
          </select>
        </label>
        <label className="field-control">Percussion sound
          <select value={settings.sound} onChange={(event) => set('sound', event.target.value)}>
            {Object.entries(PERCUSSION_SOUNDS).map(([id, name]) => <option value={id} key={id}>{name}</option>)}
          </select>
        </label>
      </div>
      <p>Tap a beat to cycle through rest, single hits, pairs and triplets.</p>
      <ol className="rhythm-steps" aria-label="Rhythm beats">
        {Array.from({ length: size }, (_, index) => {
          const step = rhythmStep(settings, size, index);
          return <li key={index} aria-current={index === activeBeat ? 'step' : undefined}>
            <button type="button" className="rhythm-step" data-sound={step.sound}
              aria-label={`Beat ${index + 1}: ${STEP_LABELS[step.sound]}`}
              onClick={() => change(changeRhythmStep(settings, size, index, {
                sound: STEPS[(STEPS.indexOf(step.sound) + 1) % STEPS.length],
              }))}>
              <span aria-hidden="true">{index + 1}</span> {STEP_LABELS[step.sound]}
            </button>
            <button type="button" className="rhythm-accent" aria-pressed={step.accent} aria-label={`Accent beat ${index + 1}`}
              onClick={() => change(changeRhythmStep(settings, size, index, { accent: !step.accent }))}>Accent</button>
          </li>;
        })}
      </ol>
      <details className="sound-settings">
        <summary>Feel and balance</summary>
        <div className="rhythm-ranges">
          <RhythmRange label="Bum volume" value={settings.bum} onChange={(value) => set('bum', value)} />
          <RhythmRange label="Cha volume" value={settings.cha} onChange={(value) => set('cha', value)} />
          <RhythmRange label="Accent level" value={settings.accent} onChange={(value) => set('accent', value)} />
          <RhythmRange label="Swing" value={settings.swing} min={50} max={75} onChange={(value) => set('swing', value)} />
          <RhythmRange label="Humanisation" value={settings.human} onChange={(value) => set('human', value)} />
          <RhythmRange label="Cha offset" value={settings.chaOffset} min={-55} max={55} unit=" ms"
            onChange={(value) => set('chaOffset', value)} />
        </div>
        <p>Swing moves the second hit of a pair. A negative cha offset makes the cha earlier.</p>
      </details>
    </>}
  </section>;
}
