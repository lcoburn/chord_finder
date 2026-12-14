import { request } from './api.js';
import {
  forgetPendingArrangement, forgetPendingExtension, queueArrangement, queueExtension,
  readPendingArrangements, readPendingExtensions,
} from './recording.js';

function postSongData(path, data) {
  const body = JSON.stringify(data);
  return request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: new Blob([body]).size < 60000,
  });
}

async function writeArrangement(song) {
  const saved = await postSongData('/arrangements', song);
  forgetPendingArrangement(song.id);
  return saved;
}

async function writeExtension({ id, extension }) {
  const saved = await postSongData(`/arrangements/${encodeURIComponent(id)}/extension`, extension);
  forgetPendingExtension(id);
  return saved;
}

async function saveWithBackup(value, queue, write) {
  let queued = false;
  try {
    queue(value);
    queued = true;
  } catch {
    // The local server can still write the song even if browser storage is disabled.
  }
  try {
    return await write(value);
  } catch (error) {
    error.queued = queued;
    throw error;
  }
}

export function saveArrangement(song) {
  return saveWithBackup(song, queueArrangement, writeArrangement);
}

export function saveExtension(draft) {
  return saveWithBackup(draft, queueExtension, writeExtension);
}

export async function loadArrangements(inMemory, extensionsInMemory) {
  const pending = new Map([...readPendingArrangements(), ...inMemory].map((song) => [song.id, song]));
  const failed = [];
  for (const song of [...pending.values()].reverse()) {
    try {
      await writeArrangement(song);
    } catch {
      failed.unshift(song);
    }
  }
  const extensions = new Map([...readPendingExtensions(), ...extensionsInMemory].map((draft) => [draft.id, draft]));
  const failedExtensions = [];
  for (const draft of extensions.values()) {
    try {
      await writeExtension(draft);
    } catch {
      failedExtensions.push(draft);
    }
  }
  const saved = await request('/arrangements');
  const ids = new Set(saved.map((song) => song.id));
  return {
    songs: [...failed.filter((song) => !ids.has(song.id)), ...saved],
    savedIds: ids, copyFailed: failed.length > 0, failedExtensions,
  };
}

function patchArrangement(id, suffix, data) {
  return request(`/arrangements/${encodeURIComponent(id)}${suffix}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

export function updateArrangement(id, beat, name) {
  return patchArrangement(id, '', { beat, name });
}

export function saveArrangementSettings(id, settings) {
  return patchArrangement(id, '/settings', settings);
}

export function updateArrangementBars(id, edit) {
  return patchArrangement(id, '/bars', edit);
}

export async function deleteArrangement(id) {
  await request(`/arrangements/${encodeURIComponent(id)}`, { method: 'DELETE' });
  forgetPendingArrangement(id);
  forgetPendingExtension(id);
}
