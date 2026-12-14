import { useEffect, useRef } from 'react';

export function SongFileDialog({ recorder, onClose, onLoad }) {
  const { arrangement, busy, loading, loadError, notice, reload, songs, removeSelected } = recorder;
  const dialog = useRef(null);

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  return <dialog ref={dialog} className="chord-dialog song-file-dialog" aria-labelledby="song-file-title"
    onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <h3 id="song-file-title">Load song</h3>
    {notice && <p className={notice.error ? 'error' : 'take-notice'} role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
    {loadError && <div className="board-actions">
      <p className="error" role="alert">{loadError}</p>
      <button type="button" className="action" disabled={busy} onClick={reload}>Retry songs folder</button>
    </div>}
    {loading && <p>Loading songs folder…</p>}
    {!loading && !songs.length && !loadError && <p>No saved songs yet.</p>}
    {songs.length > 0 && <ul className="song-file-list" aria-label="Saved songs">
      {songs.map((song) => <li key={song.id}>
        <button type="button" className="action" disabled={busy} aria-current={song.id === arrangement?.id ? 'true' : undefined}
          onClick={() => onLoad(song)}>
          <strong>{song.title}</strong>
          <span>{song.bpm} BPM · {song.meter}</span>
        </button>
      </li>)}
    </ul>}
    <div className="board-actions">
      {arrangement && <button type="button" className="action delete-arrangement" disabled={busy} onClick={() => {
        if (window.confirm(`Permanently delete the arrangement “${arrangement.title}”?`)) void removeSelected();
      }}>Delete current song</button>}
      <button type="button" className="action" onClick={onClose}>Close</button>
    </div>
  </dialog>;
}
