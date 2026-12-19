import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { DEFAULT_SOUND } from './accompaniment.js';
import { request, uploadSong } from './api.js';
import { Practice } from './Practice.jsx';
import { PlayingMode } from './PlayingMode.jsx';
import './styles.css';

const phoneWidth = window.matchMedia('(max-width: 40rem)');
const phoneViewKey = 'uke-track:phone-view';

function App() {
  const [songs, setSongs] = useState([]);
  const [song, setSong] = useState(null);
  const selected = useRef(null);
  const [loadingLibrary, setLoadingLibrary] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [state, setState] = useState(null);
  const [retry, setRetry] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [freePlaying, setFreePlaying] = useState(false);
  const [soundSettings, setSoundSettings] = useState(DEFAULT_SOUND);
  const [narrow, setNarrow] = useState(phoneWidth.matches);
  const [phonePreference, setPhonePreference] = useState(() => localStorage.getItem(phoneViewKey));
  const compact = phonePreference === null ? narrow : phonePreference === 'on';
  const analysis = state?.id === song?.id ? state?.analysis : null;
  const analyzing = !!song && (state?.id !== song.id || state.analyzing);
  const analysisError = state?.id === song?.id ? state?.error : null;

  useEffect(() => {
    const resize = (event) => setNarrow(event.matches);
    phoneWidth.addEventListener('change', resize);
    return () => phoneWidth.removeEventListener('change', resize);
  }, []);

  function togglePhoneView() {
    const next = compact ? 'off' : 'on';
    setPhonePreference(next);
    localStorage.setItem(phoneViewKey, next);
  }

  function choose(next) {
    if (selected.current === next?.id) return;
    selected.current = next?.id ?? null;
    setSong(next);
    setDirty(false);
    setError('');
    if (next) localStorage.setItem('uke-track:last-song', next.id);
  }

  useEffect(() => {
    request('/songs').then((list) => {
      setSongs(list);
      const last = list.find((entry) => entry.id === localStorage.getItem('uke-track:last-song'));
      if (last) choose(last);
    }).catch((failure) => setError(failure.message)).finally(() => setLoadingLibrary(false));
  }, []);

  const songId = song?.id;
  useEffect(() => {
    if (!songId) return;
    const controller = new AbortController();
    setState((previous) => ({
      id: songId, analyzing: true, analysis: previous?.id === songId ? previous.analysis : null,
    }));
    request(`/songs/${songId}/analysis`, { method: 'POST', signal: controller.signal }).then((result) => {
      if (!controller.signal.aborted) setState({ id: songId, analysis: result });
    }).catch((failure) => {
      if (!controller.signal.aborted) {
        setState((previous) => ({ ...previous, id: songId, analyzing: false, error: failure.message }));
      }
    });
    return () => controller.abort();
  }, [songId, retry]);

  function canLeave() {
    return !dirty || window.confirm('Discard your unsaved chord changes?');
  }

  async function importFile(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file || !canLeave()) return;
    setBusy(true);
    setError('');
    try {
      const imported = await uploadSong(file);
      setSongs((previous) => [imported, ...previous.filter((entry) => entry.id !== imported.id)]);
      choose(imported);
      setFreePlaying(false);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app-shell" data-phone-view={compact || undefined}>
      <header className="masthead">
        <div className="masthead-brand">
          <div className="wordmark"><img className="brand-icon" src="/ukulele.svg" alt="" /> Uke Track</div>
          <button type="button" className="action free-mode-button" aria-pressed={freePlaying}
            onClick={() => setFreePlaying(!freePlaying)}>Free playing</button>
          <button type="button" className="action phone-view-button" aria-pressed={compact}
            onClick={togglePhoneView}>Phone view</button>
        </div>
        <div className="library-controls">
          <label className="field-control">Library
            <select value={song?.id ?? ''} disabled={loadingLibrary || busy || !songs.length}
              onChange={(event) => {
                if (canLeave()) {
                  choose(songs.find((entry) => entry.id === event.target.value) ?? null);
                  setFreePlaying(false);
                }
              }}>
              <option value="" disabled>{songs.length ? 'Choose a song' : 'No songs yet'}</option>
              {songs.map((entry) => <option key={entry.id} value={entry.id}>
                {entry.title}{entry.artist ? ` — ${entry.artist}` : ''}
              </option>)}
            </select>
          </label>
          <label className="action file-action">Add MP3
            <input type="file" accept=".mp3,audio/mpeg" disabled={busy || loadingLibrary} onChange={importFile} />
          </label>
        </div>
      </header>
      <main>
        {busy && <p className="notice" role="status">Importing MP3…</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {!freePlaying && analysisError && <p className="error" role="alert">{analysisError}</p>}
        {song && <Practice key={song.id} song={song} analysis={analysis} analyzing={analyzing} hidden={freePlaying}
          settings={soundSettings} setSettings={setSoundSettings} compact={compact}
          retry={() => setRetry((value) => value + 1)} dirty={dirty} setDirty={setDirty}
          onSave={(result) => {
            if (selected.current === result.song.id) setState({ id: result.song.id, analysis: result });
          }} />}
        {freePlaying && <section className="free-playing">
          <header className="song-heading"><h1>Free playing</h1></header>
          <PlayingMode settings={soundSettings} setSettings={setSoundSettings} compact={compact} />
        </section>}
        {!song && !freePlaying &&
          <section className="empty">
            <h1>Play along with your MP3.</h1>
            <p>Add a song to see its ukulele chords, follow the changes and practice at your own pace.</p>
          </section>}
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
