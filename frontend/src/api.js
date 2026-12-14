export async function request(path, options) {
  const response = await fetch(`/api${path}`, options);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const failure = new Error(typeof body?.detail === 'string' ? body.detail : `Request failed (${response.status}).`);
    failure.status = response.status;
    throw failure;
  }
  return response.json();
}

export function uploadSong(file) {
  const body = new FormData();
  body.append('file', file);
  return request('/songs', { method: 'POST', body });
}
