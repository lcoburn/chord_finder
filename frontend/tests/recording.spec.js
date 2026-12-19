import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test('record chord pads against a metronome, save a beat grid, and replay the arrangement', async ({ page }) => {
  await page.addInitScript(() => {
    window.clickTimes = [];
    window.chordTimes = [];
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (when = 0) {
      const pitch = this.frequency.value;
      if (pitch === 880 || pitch === 1320) {
        window.clickTimes.push(when);
        window.metronomeContext = this.context;
      } else if (pitch > 20) {
        window.chordTimes.push(when);
      }
      return start.call(this, when);
    };
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Free playing' }).tap();
  await page.getByRole('button', { name: 'Make a song' }).tap();
  const recorder = page.getByRole('region', { name: 'Make a song' });
  const pads = page.getByRole('list', { name: 'Chord pads' });
  const dock = page.getByRole('group', { name: 'Playing controls' });
  await recorder.getByLabel('BPM').fill('150');
  await recorder.getByLabel('Time signature').selectOption('3/4');
  await recorder.getByLabel('Song name').fill('Morning song');
  await recorder.getByRole('button', { name: 'Save', exact: true }).tap();
  await expect(recorder.getByRole('status')).toHaveText('Saved “Morning song”.');
  const blank = (await (await page.request.get('/api/arrangements')).json()).find(({ title }) => title === 'Morning song');
  expect(blank).toMatchObject({ title: 'Morning song', beats: 0, events: [] });
  await recorder.getByRole('button', { name: 'Start metronome' }).tap();
  await expect(recorder.getByText('Bar 1 · beat 1')).toBeVisible();
  await recorder.getByRole('button', { name: 'Stop metronome' }).tap();
  await page.evaluate(() => { window.clickTimes.length = 0; });

  await recorder.getByRole('button', { name: 'Record chords' }).tap();
  await expect(dock.getByRole('status')).toHaveText(/Count-in/);
  const at = (offset) => page.waitForFunction((seconds) => {
    const first = window.clickTimes[0];
    return first !== undefined && window.metronomeContext.currentTime >= first + seconds;
  }, offset);
  await at(1.23);
  await pads.getByRole('button', { name: 'C, position 1' }).tap();
  await at(1.92);
  await pads.getByRole('button', { name: 'Am7, position 2' }).tap();
  await dock.getByRole('button', { name: 'Save', exact: true }).tap();
  await expect(recorder.getByRole('status')).toHaveText('Saved “Morning song”.');
  await recorder.getByRole('button', { name: 'New song' }).tap();
  await expect(recorder.getByLabel('Song name')).toHaveValue('');
  await expect(page.getByRole('region', { name: 'Arrangement', exact: true })).toHaveCount(0);
  await recorder.getByRole('button', { name: 'Load song' }).tap();
  await page.getByRole('dialog', { name: 'Load song' }).getByRole('button', { name: /^Morning song/ }).tap();
  const firstBar = page.getByRole('table', { name: 'Chord beat grid' }).getByRole('row').nth(1);
  await expect(firstBar.getByRole('cell')).toHaveText(['C', 'C', 'Am7']);
  const songs = await (await page.request.get('/api/arrangements')).json();
  const saved = songs.find((song) => song.title === 'Morning song');
  expect(saved).toMatchObject({ id: blank.id, title: 'Morning song', bpm: 150, meter: '3/4', events: [[0, 'C'], [2, 'Am7']] });
  expect(saved.id).toMatch(/^morning-song-/);
  expect(JSON.parse(await readFile(join(process.env.UKE_BROWSER_TEST_DATA, 'songs', `${saved.id}.json`), 'utf8'))).toEqual(saved);
  expect(await page.evaluate(() => localStorage.getItem('uke-track:arrangements'))).toBeNull();

  await page.reload();
  await page.getByRole('button', { name: 'Free playing' }).tap();
  await page.getByRole('button', { name: 'Saved songs' }).tap();
  await page.getByRole('dialog', { name: 'Load song' }).getByRole('button', { name: /^Morning song/ }).tap();
  await expect(firstBar.getByRole('cell')).toHaveText(['C', 'C', 'Am7']);
  await page.getByRole('button', { name: 'Play arrangement' }).tap();
  await expect(dock.getByRole('status')).toHaveText('Bar 1 · beat 1');
  await expect.poll(() => page.evaluate(() => window.chordTimes.length)).toBeGreaterThan(0);
  await expect(dock.getByRole('status')).toHaveText('Stopped');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.request.delete(`/api/arrangements/${saved.id}`);
});

test('migrate browser takes to the folder, edit them, and delete only the chosen file', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('browser-takes-seeded')) return;
    sessionStorage.setItem('browser-takes-seeded', 'true');
    localStorage.setItem('uke-track:arrangements', JSON.stringify([
      { id: 'morning', title: 'Morning song', bpm: 120, meter: '3/4', beats: 3, events: [[0, 'C'], [2, 'Am7']] },
      { id: 'evening', title: 'Evening song', bpm: 90, meter: '4/4', beats: 4, events: [[0, 'F']] },
    ]));
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Free playing' }).tap();
  await page.getByRole('button', { name: 'Make a song' }).tap();
  const arrangement = page.getByRole('region', { name: 'Arrangement', exact: true });
  const editor = page.getByRole('dialog');
  await arrangement.getByRole('button', { name: 'Edit arrangement' }).tap();
  await arrangement.getByRole('button', { name: 'Bar 1, beat 1: C', exact: true }).tap();
  await editor.getByLabel('Chord symbol').fill('D♭maj9');
  await editor.getByRole('button', { name: 'Save chord' }).tap();
  await arrangement.getByRole('button', { name: 'Bar 1, beat 2: Dbmaj9', exact: true }).tap();
  await editor.getByLabel('From your tray').selectOption('Fmaj7');
  await editor.getByRole('button', { name: 'Save chord' }).tap();
  await arrangement.getByRole('button', { name: 'Bar 1, beat 3: Am7', exact: true }).tap();
  await editor.getByRole('button', { name: 'Remove change' }).tap();
  await arrangement.getByRole('button', { name: 'Bar 1, beat 3: Fmaj7', exact: true }).tap();
  await expect(editor.getByRole('button', { name: 'Remove change' })).toHaveCount(0);
  await editor.getByRole('button', { name: 'Set rest' }).tap();
  await arrangement.getByRole('button', { name: 'Done editing' }).tap();

  await page.reload();
  await page.getByRole('button', { name: 'Free playing' }).tap();
  await page.getByRole('button', { name: 'Make a song' }).tap();
  await expect(arrangement.getByRole('cell')).toHaveText(['Dbmaj9', 'Fmaj7', 'Rest']);
  const stored = await (await page.request.get('/api/arrangements')).json();
  expect(stored.map((song) => song.id)).toEqual(['morning', 'evening']);
  expect(stored[0].events).toEqual([[0, 'Dbmaj9'], [1, 'Fmaj7'], [2, 'N']]);
  expect(await page.evaluate(() => localStorage.getItem('uke-track:arrangements'))).toBeNull();

  const recorder = page.getByRole('region', { name: 'Make a song' });
  await recorder.getByRole('button', { name: 'Load song' }).tap();
  const songsDialog = page.getByRole('dialog', { name: 'Load song' });
  const remove = songsDialog.getByRole('button', { name: 'Delete current song' });
  page.once('dialog', (dialog) => dialog.dismiss());
  await remove.tap();
  await expect(songsDialog.getByRole('button', { name: /^Morning song/ })).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept());
  await remove.tap();
  await expect(songsDialog.getByRole('status')).toHaveText('Deleted “Morning song”.');
  await songsDialog.getByRole('button', { name: 'Close' }).tap();
  await expect(arrangement).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Chord pads' }).getByRole('button')).toHaveCount(4);
  await page.reload();
  await page.getByRole('button', { name: 'Free playing' }).tap();
  await page.getByRole('button', { name: 'Make a song' }).tap();
  await expect(arrangement.getByRole('heading', { name: 'Evening song' })).toBeVisible();
  await recorder.getByRole('button', { name: 'Load song' }).tap();
  await expect(songsDialog.getByRole('list', { name: 'Saved songs' }).getByRole('button')).toHaveText(['Evening song90 BPM · 4/4']);
  await songsDialog.getByRole('button', { name: 'Close' }).tap();
  await expect(readFile(join(process.env.UKE_BROWSER_TEST_DATA, 'songs', 'morning.json'), 'utf8')).rejects.toMatchObject({ code: 'ENOENT' });
  await page.request.delete('/api/arrangements/evening');
});

test('save tempo and transposition, append to a take, and loop it twice', async ({ page }) => {
  await page.addInitScript(() => {
    window.clickTimes = [];
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (when = 0) {
      if (this.frequency.value === 880 || this.frequency.value === 1320) {
        window.clickTimes.push(when);
        window.metronomeContext = this.context;
      }
      return start.call(this, when);
    };
  });
  const file = {
    id: 'half-song', title: 'Half Song', bpm: 150, meter: '2/4', beats: 2, events: [[0, 'Cmaj7/E'], [1, 'N']],
  };
  expect((await page.request.post('/api/arrangements', { data: file })).ok()).toBe(true);
  await page.goto('/');
  await page.getByRole('button', { name: 'Free playing' }).tap();
  await page.getByRole('button', { name: 'Make a song' }).tap();
  const recorder = page.getByRole('region', { name: 'Make a song' });
  const arrangement = page.getByRole('region', { name: 'Arrangement', exact: true });
  const dock = page.getByRole('group', { name: 'Playing controls' });
  await arrangement.getByText('Song settings', { exact: true }).tap();
  const topTempo = recorder.getByRole('spinbutton', { name: 'BPM', exact: true });
  const songTempo = arrangement.getByRole('spinbutton', { name: 'Tempo (BPM)', exact: true });
  await expect(topTempo).toHaveValue('150');
  await topTempo.fill('140');
  await expect(songTempo).toHaveValue('140');
  await expect(arrangement.getByText('140 BPM · 2/4 · Unsaved tempo', { exact: true })).toBeVisible();
  await songTempo.fill('120');
  await expect(topTempo).toHaveValue('120');
  await expect(arrangement.getByText('120 BPM · 2/4 · Unsaved tempo', { exact: true })).toBeVisible();
  expect((await (await page.request.get('/api/arrangements')).json()).find(({ id }) => id === file.id).bpm).toBe(150);
  await arrangement.getByLabel('Transpose').selectOption('2');
  await arrangement.getByLabel('Play count').fill('2');
  await arrangement.getByRole('button', { name: 'Save settings' }).tap();
  await expect(arrangement.getByText('120 BPM · 2/4 · 2 plays', { exact: true })).toBeVisible();
  await expect(arrangement.getByRole('cell', { name: 'Dmaj7/F#' })).toBeVisible();
  await arrangement.getByRole('button', { name: 'Continue recording' }).tap();
  await page.waitForFunction(() => window.clickTimes.length &&
    window.metronomeContext.currentTime >= window.clickTimes[0] + 1.02);
  await page.getByRole('list', { name: 'Chord pads' }).getByRole('button', { name: 'Bm7, position 2' }).tap();
  await dock.getByRole('button', { name: 'Save', exact: true }).tap();
  await expect(page.getByRole('region', { name: 'Make a song' }).getByRole('status')).toHaveText('Saved “Half Song”.');
  await expect(arrangement.getByRole('cell', { name: 'Bm7' })).toBeVisible();

  const songs = await (await page.request.get('/api/arrangements')).json();
  expect(songs.filter((song) => song.id === file.id)).toMatchObject([
    { ...file, bpm: 120, transpose: 2, plays: 2, beats: 3, events: [[0, 'Cmaj7/E'], [1, 'N'], [2, 'Am7']] },
  ]);
  await page.reload();
  await page.getByRole('button', { name: 'Free playing' }).tap();
  await page.getByRole('button', { name: 'Make a song' }).tap();
  await arrangement.getByRole('button', { name: 'Play arrangement' }).tap();
  await expect(dock.getByRole('status')).toHaveText(/^Play 1\/2 · Bar/);
  await expect(dock.getByRole('status')).toHaveText(/^Play 2\/2 · Bar/);
  await expect(dock.getByRole('status')).toHaveText('Stopped');
  await page.request.delete(`/api/arrangements/${file.id}`);
});

test('remove selected bar rows and fill a newly inserted bar manually', async ({ page }) => {
  const file = {
    id: 'bar-edits', title: 'Bar Edits', bpm: 120, meter: '3/4', beats: 11,
    events: [[0, 'C'], [3, 'D'], [4, 'G'], [8, 'Am7'], [9, 'Fmaj7']],
  };
  expect((await page.request.post('/api/arrangements', { data: file })).ok()).toBe(true);
  await page.goto('/');
  await page.getByRole('button', { name: 'Free playing' }).tap();
  await page.getByRole('button', { name: 'Make a song' }).tap();
  const arrangement = page.getByRole('region', { name: 'Arrangement', exact: true });
  await arrangement.getByRole('button', { name: 'Edit arrangement' }).tap();
  await arrangement.getByRole('checkbox', { name: 'Select bar 2' }).check();
  await arrangement.getByRole('checkbox', { name: 'Select bar 4' }).check();
  const remove = arrangement.getByRole('button', { name: 'Remove selected bars (2)' });
  page.once('dialog', (dialog) => dialog.dismiss());
  await remove.tap();
  await expect(arrangement.getByRole('checkbox')).toHaveCount(4);
  page.once('dialog', (dialog) => dialog.accept());
  await remove.tap();
  await expect(arrangement.getByRole('checkbox')).toHaveCount(2);
  await expect(arrangement.getByRole('row').nth(2).getByRole('cell')).toHaveText(['G', 'G', 'Am7']);

  await arrangement.getByRole('checkbox', { name: 'Select bar 1' }).check();
  await arrangement.getByRole('button', { name: 'Add bar' }).tap();
  await arrangement.getByRole('button', { name: 'Bar 2, beat 1: Rest', exact: true }).tap();
  const editor = page.getByRole('dialog');
  await editor.getByLabel('Chord symbol').fill('Dm7');
  await editor.getByRole('button', { name: 'Save chord' }).tap();
  await arrangement.getByRole('button', { name: 'Done editing' }).tap();
  await expect(arrangement.getByRole('row').nth(2).getByRole('cell')).toHaveText(['Dm7', 'Dm7', 'Dm7']);
  await expect(arrangement.getByRole('row').nth(3).getByRole('cell')).toHaveText(['G', 'G', 'Am7']);
  const stored = JSON.parse(await readFile(join(process.env.UKE_BROWSER_TEST_DATA, 'songs', `${file.id}.json`), 'utf8'));
  expect(stored.events).toEqual([[0, 'C'], [3, 'Dm7'], [6, 'G'], [8, 'Am7']]);
  expect(stored.beats).toBe(9);
  await page.request.delete(`/api/arrangements/${file.id}`);
});

test('preview edited chords and follow rests and repeats on the arrangement beat clock', async ({ page }) => {
  await page.setViewportSize({ width: 1050, height: 900 });
  const file = {
    id: 'preview-song', title: 'Preview Song', bpm: 120, meter: '3/4', beats: 6, transpose: 2, plays: 2,
    events: [[1, 'C'], [4, 'F'], [5, 'N']],
  };
  expect((await page.request.post('/api/arrangements', { data: file })).ok()).toBe(true);
  await page.goto('/');
  await page.getByRole('button', { name: 'Free playing' }).tap();
  await page.getByRole('button', { name: 'Make a song' }).tap();
  const arrangement = page.getByRole('region', { name: 'Arrangement', exact: true });
  const preview = arrangement.getByRole('complementary', { name: 'Chord preview' });
  const current = preview.getByTestId('current-chord');
  const upcoming = preview.getByRole('heading', { level: 3 });
  const grid = arrangement.getByRole('region', { name: 'Scroll arrangement' });
  const toggle = arrangement.getByRole('button', { name: 'Chord preview' });
  await expect(current).toHaveText('Rest');
  await expect(upcoming).toHaveText(['D', 'G', 'Rest']);
  await expect(preview.getByRole('img', { name: /^D: GCEA frets/ })).toBeVisible();
  await preview.getByLabel('Diagrams').selectOption('guitar');
  await expect(preview.getByRole('img', { name: 'D: EADGBE frets muted, muted, 0, 2, 3, 2' })).toBeVisible();
  const openWidth = (await grid.boundingBox()).width;
  await toggle.tap();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(preview).toBeHidden();
  expect((await grid.boundingBox()).width).toBeGreaterThan(openWidth);
  await toggle.tap();
  await expect(preview.getByLabel('Diagrams')).toHaveValue('guitar');

  await arrangement.getByRole('button', { name: 'Edit arrangement' }).tap();
  await arrangement.getByRole('button', { name: 'Bar 2, beat 1: D', exact: true }).tap();
  const editor = page.getByRole('dialog');
  await editor.getByLabel('Chord symbol').fill('Em');
  await editor.getByRole('button', { name: 'Save chord' }).tap();
  await expect(current).toHaveText('Em');
  await expect(preview.getByRole('img', { name: /^Em: EADGBE frets/ })).toBeVisible();
  await expect(preview.getByText('Play 1/2 · Bar 2 · beat 1')).toBeVisible();
  await arrangement.getByRole('button', { name: 'Done editing' }).tap();

  await arrangement.evaluate((element) => {
    window.previewBeats = {};
    const observer = new MutationObserver(() => {
      const cell = element.querySelector('.arrangement-grid [aria-current="true"]');
      if (!cell) return;
      const position = element.querySelector('.current-chord .chord-position').textContent;
      window.previewBeats[position] = {
        grid: cell.textContent,
        current: element.querySelector('.current-chord h2').textContent,
        upcoming: [...element.querySelectorAll('.upcoming-chord h3')].map((heading) => heading.textContent),
      };
    });
    observer.observe(element, { subtree: true, childList: true, characterData: true, attributes: true });
  });
  await arrangement.getByRole('button', { name: 'Play arrangement' }).tap();
  await expect(arrangement.getByRole('button', { name: 'Stop arrangement' })).toBeVisible();
  await expect(arrangement.getByRole('button', { name: 'Play arrangement' })).toBeVisible({ timeout: 10000 });
  expect(await page.evaluate(() => window.previewBeats)).toMatchObject({
    'Play 1/2 · Bar 1 · beat 2': { grid: 'D', current: 'D', upcoming: ['Em', 'G', 'Rest'] },
    'Play 1/2 · Bar 2 · beat 1': { grid: 'Em', current: 'Em', upcoming: ['G', 'Rest', 'Rest'] },
    'Play 2/2 · Bar 1 · beat 1': { grid: 'Rest', current: 'Rest', upcoming: ['D', 'Em', 'G'] },
    'Play 2/2 · Bar 2 · beat 3': { grid: 'Rest', current: 'Rest', upcoming: [] },
  });
  await expect(current).toHaveText('Rest');
  await page.request.delete(`/api/arrangements/${file.id}`);
});

test('Save writes the full song setup and Load restores it after a reload', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Free playing' }).tap();
  await page.getByRole('button', { name: 'Make a song' }).tap();
  const recorder = page.getByRole('region', { name: 'Make a song' });
  const rhythm = recorder.getByRole('region', { name: 'Metronome and rhythm' });
  const save = recorder.getByRole('button', { name: 'Save', exact: true });
  const instrument = page.getByRole('combobox', { name: 'Instrument', exact: true });

  await page.getByRole('button', { name: 'Chord grid' }).tap();
  const chords = page.getByRole('dialog', { name: 'Choose chords' });
  await chords.getByLabel('Show sharps and flats').check();
  await chords.getByRole('button', { name: 'Add F#', exact: true }).tap();
  await chords.getByRole('button', { name: 'Add Bb', exact: true }).tap();
  await chords.getByRole('button', { name: 'Add to tray' }).tap();

  await recorder.getByLabel('Song name').fill('Rehearsal setup');
  await instrument.selectOption('dream');
  await page.getByText('Sound settings', { exact: true }).tap();
  await page.getByRole('slider', { name: /^Volume/ }).fill('67');
  await page.getByRole('slider', { name: /^Reverb/ }).fill('31');
  await page.getByRole('slider', { name: /^Transition/ }).fill('190');
  await page.getByLabel('Octave').selectOption('-1');
  await page.getByLabel('Root-note drone').check();
  await page.getByLabel('Hold to play').check();
  await rhythm.getByLabel('Metronome sound').selectOption('tone');
  await rhythm.getByLabel('Rhythm preset').selectOption('Military march');
  await rhythm.getByRole('button', { name: 'Beat 2: Cha cha cha', exact: true }).tap();
  await rhythm.getByLabel('Play during arrangement').check();
  await rhythm.getByText('Feel and balance', { exact: true }).tap();
  await rhythm.getByRole('slider', { name: 'Cha offset' }).fill('18');
  await save.tap();
  await expect(recorder.getByRole('status')).toHaveText('Saved “Rehearsal setup”.');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const rehearsal = (await (await page.request.get('/api/arrangements')).json()).find(({ title }) => title === 'Rehearsal setup');
  expect(rehearsal.setup).toMatchObject({
    sound: { instrument: 'dream', volume: 67, reverb: 31, transition: 190, octave: -1, drone: true },
    rhythm: { mode: 'tone', preset: 'Military march', playback: true, chaOffset: 18, edits: { 4: { 1: { sound: 'rest' } } } },
    tray: ['C', 'Am7', 'Fmaj7', 'Gsus4', 'F#', 'Bb'],
    hold_to_play: true,
  });

  await recorder.getByRole('button', { name: 'New song' }).tap();
  await expect(recorder.getByLabel('Song name')).toHaveValue('');
  await recorder.getByLabel('Song name').fill('Second song');
  await instrument.selectOption('church');
  await page.getByLabel('Octave').selectOption('1');
  await rhythm.getByLabel('Metronome sound').selectOption('original');
  await save.tap();
  await expect(recorder.getByRole('status')).toHaveText('Saved “Second song”.');

  await page.reload();
  await page.getByRole('button', { name: 'Free playing' }).tap();
  await page.getByRole('button', { name: 'Make a song' }).tap();
  await expect(instrument).toHaveValue('church');
  await recorder.getByRole('button', { name: 'Load song' }).tap();
  await page.getByRole('dialog', { name: 'Load song' }).getByRole('button', { name: /^Rehearsal setup/ }).tap();
  await expect(instrument).toHaveValue('dream');
  await page.getByText('Sound settings', { exact: true }).tap();
  await expect(page.getByLabel('Octave')).toHaveValue('-1');
  await expect(page.getByRole('slider', { name: /^Volume/ })).toHaveValue('67');
  await expect(page.getByRole('slider', { name: /^Reverb/ })).toHaveValue('31');
  await expect(page.getByRole('slider', { name: /^Transition/ })).toHaveValue('190');
  await expect(page.getByLabel('Root-note drone')).toBeChecked();
  await expect(page.getByLabel('Hold to play')).toBeChecked();
  await expect(rhythm.getByLabel('Rhythm preset')).toHaveValue('Military march');
  await expect(rhythm.getByRole('button', { name: 'Beat 2: Rest', exact: true })).toBeVisible();
  await expect(rhythm.getByLabel('Play during arrangement')).toBeChecked();
  await rhythm.getByText('Feel and balance', { exact: true }).tap();
  await expect(rhythm.getByRole('slider', { name: 'Cha offset' })).toHaveValue('18');
  await expect(page.getByRole('button', { name: 'F#, position 5' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Bb, position 6' })).toBeVisible();
  const songs = (await (await page.request.get('/api/arrangements')).json())
    .filter(({ title }) => title === 'Second song' || title === 'Rehearsal setup');
  expect(songs.map(({ title }) => title)).toEqual(['Second song', 'Rehearsal setup']);
  for (const { id } of songs) await page.request.delete(`/api/arrangements/${id}`);
});
