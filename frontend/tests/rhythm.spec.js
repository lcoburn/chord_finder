import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test('Tone percussion is optional and its editable rhythm shares the chord playback clock', async ({ page }) => {
  const requests = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.addInitScript(() => {
    window.liveContexts = [];
    window.clicks = [];
    window.notes = [];
    window.hits = [];
    window.AudioContext = class extends window.AudioContext {
      constructor(options) {
        super(options);
        window.liveContexts.push(this);
      }
    };
    const oscillatorStart = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (when = 0) {
      if (this.context === window.liveContexts[0]) {
        const frequency = this.frequency.value;
        if (frequency === 880 || frequency === 1320) window.clicks.push(when);
        else if (frequency > 20) window.notes.push(when);
      }
      return oscillatorStart.call(this, when);
    };
    const bufferStart = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when, offset, duration) {
      if (this.context === window.liveContexts[0] && duration === 0.24) {
        const start = Math.round(offset * this.buffer.sampleRate);
        const samples = this.buffer.getChannelData(0).subarray(start, start + 5000);
        const peak = samples.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
        window.hits.push({ when, offset, peak });
      }
      return bufferStart.call(this, when, offset, duration);
    };
  });

  const song = {
    id: 'rhythm-test', title: 'Rhythm test', bpm: 150, meter: '3/4', beats: 3,
    events: [[0, 'C'], [1, 'F#'], [2, 'C']],
  };
  expect((await page.request.post('/api/arrangements', { data: song })).ok()).toBe(true);
  await page.goto('/');
  await page.getByRole('button', { name: 'Free playing' }).tap();
  await page.getByRole('button', { name: 'Make a song' }).tap();
  const recorder = page.getByRole('region', { name: 'Make a song' });
  const rhythm = recorder.getByRole('region', { name: 'Metronome and rhythm' });
  await recorder.getByRole('button', { name: 'Start metronome' }).tap();
  await expect.poll(() => page.evaluate(() => window.clicks.length)).toBeGreaterThan(0);
  expect(requests.some((url) => url.includes('/tonePercussion-'))).toBe(false);

  await rhythm.getByLabel('Metronome sound').selectOption('tone');
  await expect.poll(() => page.evaluate(() => window.hits.length)).toBeGreaterThan(0);
  await rhythm.getByLabel('Rhythm preset').selectOption('Waltz');
  await rhythm.getByLabel('Percussion sound').selectOption('wood');
  await expect.poll(() => page.evaluate(() => window.hits.some((hit) => hit.offset >= 0.48))).toBe(true);
  await recorder.getByRole('button', { name: 'Stop metronome' }).tap();
  await expect(rhythm.getByRole('listitem')).toHaveCount(3);
  await rhythm.getByRole('button', { name: 'Beat 2: Cha', exact: true }).tap();
  await expect(rhythm.getByRole('button', { name: 'Beat 2: Bum + cha', exact: true })).toBeVisible();
  await rhythm.getByRole('button', { name: 'Accent beat 2' }).tap();
  await expect(rhythm.getByRole('button', { name: 'Accent beat 2' })).toHaveAttribute('aria-pressed', 'true');
  await rhythm.getByText('Feel and balance', { exact: true }).tap();
  await rhythm.getByRole('slider', { name: 'Swing' }).fill('65');
  await rhythm.getByRole('slider', { name: 'Cha offset' }).fill('20');
  await rhythm.getByRole('slider', { name: 'Humanisation' }).fill('0');
  await rhythm.getByLabel('Play during arrangement').check();

  await page.evaluate(() => { window.hits.length = 0; window.notes.length = 0; });
  const play = page.getByRole('button', { name: 'Play arrangement' });
  await play.tap();
  await expect.poll(() => page.evaluate(() => window.hits.length)).toBe(4);
  await expect(play).toBeEnabled();
  const { hits, notes, contextCount } = await page.evaluate(() => ({
    hits: window.hits, notes: [...new Set(window.notes)], contextCount: window.liveContexts.length,
  }));
  expect(contextCount).toBe(1);
  expect(hits.every((hit) => hit.peak > 0.01)).toBe(true);
  expect(hits[0].when).toBeCloseTo(notes[0], 3);
  expect(hits[1].when).toBeCloseTo(notes[1], 3);
  expect(hits[2].when).toBeCloseTo(notes[1] + 0.28, 3);
  expect(hits[3].when).toBeCloseTo(notes[2] + 0.02, 3);

  await rhythm.getByLabel('Metronome sound').selectOption('original');
  const previousClicks = await page.evaluate(() => window.clicks.length);
  await recorder.getByRole('button', { name: 'Start metronome' }).tap();
  await expect.poll(() => page.evaluate(() => window.clicks.length)).toBeGreaterThan(previousClicks);
  expect(await page.evaluate(() => window.hits.length)).toBe(4);
  await recorder.getByRole('button', { name: 'Stop metronome' }).tap();
  await page.request.delete(`/api/arrangements/${song.id}`);
});

test('the 4/4 military march plays pairs and triplets, and each beat still cycles', async ({ page }) => {
  await page.addInitScript(() => {
    window.hits = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when, offset, duration) {
      if (duration === 0.24) window.hits.push({ when, offset });
      return start.call(this, when, offset, duration);
    };
  });
  const song = {
    id: 'military-march-test', title: 'Military march', bpm: 150, meter: '4/4', beats: 4, events: [[0, 'C']],
  };
  expect((await page.request.post('/api/arrangements', { data: song })).ok()).toBe(true);
  await page.goto('/');
  await page.getByRole('button', { name: 'Free playing' }).tap();
  await page.getByRole('button', { name: 'Make a song' }).tap();
  const rhythm = page.getByRole('region', { name: 'Metronome and rhythm' });
  await rhythm.getByLabel('Metronome sound').selectOption('tone');
  await rhythm.getByLabel('Rhythm preset').selectOption('Military march');
  await expect(rhythm.getByText('Preparing percussion…')).toBeHidden();
  await rhythm.getByText('Feel and balance', { exact: true }).tap();
  await rhythm.getByRole('slider', { name: 'Humanisation' }).fill('0');
  await rhythm.getByLabel('Play during arrangement').check();

  const play = page.getByRole('button', { name: 'Play arrangement' });
  await play.tap();
  await expect.poll(() => page.evaluate(() => window.hits.length)).toBe(7);
  await expect(play).toBeVisible();
  const hits = await page.evaluate(() => window.hits);
  expect(hits.map(({ offset }) => offset)).toEqual([0, 0.24, 0.24, 0.24, 0, 0.24, 0.24]);
  const beats = [0, 1, 1 + 1 / 3, 1 + 2 / 3, 2, 3, 3.5];
  for (const [index, hit] of hits.entries()) expect(hit.when - hits[0].when).toBeCloseTo(beats[index] * 0.4, 4);

  await rhythm.getByRole('button', { name: 'Beat 2: Cha cha cha', exact: true }).tap();
  await rhythm.getByRole('button', { name: 'Beat 2: Rest', exact: true }).tap();
  await expect(rhythm.getByRole('button', { name: 'Beat 2: Bum', exact: true })).toBeVisible();
  await page.request.delete(`/api/arrangements/${song.id}`);
});
