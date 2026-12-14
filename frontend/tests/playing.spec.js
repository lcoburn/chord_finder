import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test('free playing has real sustained audio, editable pads, and a reachable stop control', async ({ page }) => {
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (target, ...ports) {
      if (target instanceof AudioDestinationNode) {
        window.playingProbe = this.context.createAnalyser();
        connect.call(this, window.playingProbe);
      }
      return connect.call(this, target, ...ports);
    };
  });
  const amplitude = () => page.evaluate(() => {
    const probe = window.playingProbe;
    if (!probe) return 0;
    const samples = new Float32Array(probe.fftSize);
    probe.getFloatTimeDomainData(samples);
    return Math.sqrt(samples.reduce((sum, sample) => sum + sample ** 2, 0) / samples.length);
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Free playing' }).tap();
  const board = page.getByRole('region', { name: 'Playing Mode' });
  const pads = board.getByRole('list', { name: 'Chord pads' });
  const next = board.getByRole('button', { name: 'Next chord' });
  const stop = board.getByRole('button', { name: 'Stop', exact: true });
  const instrument = board.getByLabel('Instrument');
  await expect(instrument.locator('option')).toHaveText([
    'Soft church organ', 'Hammond jazz organ', 'Harmonium', 'Shruti box', 'Accordion', 'Warm ambient synthesiser', 'Dream synth pad',
  ]);
  await board.getByRole('button', { name: 'Preview', exact: true }).tap();
  await expect.poll(amplitude).toBeGreaterThan(0.01);
  await expect(board.getByRole('status')).toHaveText('Stopped');

  await pads.getByRole('button', { name: 'C, position 1' }).tap();
  await expect.poll(amplitude).toBeGreaterThan(0.01);
  await instrument.selectOption('accordion');
  await expect(pads.getByRole('button', { name: 'C, position 1' })).toHaveAttribute('aria-pressed', 'true');
  await board.getByText('Sound settings', { exact: true }).tap();
  await board.getByLabel('Root-note drone').check();
  await board.getByLabel('Octave').selectOption('-1');
  await board.getByRole('slider', { name: /Volume/ }).fill('0');
  await expect.poll(amplitude).toBeLessThan(0.001);
  await board.getByRole('slider', { name: /Volume/ }).fill('65');
  await expect.poll(amplitude).toBeGreaterThan(0.01);
  await next.tap();
  await expect(pads.getByRole('button', { name: 'Am7, position 2' })).toHaveAttribute('aria-pressed', 'true');
  await stop.tap();
  await expect(board.getByRole('status')).toHaveText('Stopped');
  await expect.poll(amplitude).toBeLessThan(0.001);

  await board.getByRole('button', { name: 'Edit board' }).tap();
  await pads.getByRole('button', { name: 'Edit C, position 1' }).tap();
  await page.getByLabel('Chord symbol').fill('Bbmaj9');
  await page.getByRole('button', { name: 'Save chord' }).tap();
  await pads.getByRole('button', { name: 'Edit Bbmaj9, position 1' }).tap();
  await page.getByRole('button', { name: 'Insert after' }).tap();
  const add = page.getByRole('dialog');
  await add.getByLabel('Chord symbol').fill('N');
  await add.getByRole('button', { name: 'Add chord' }).tap();
  await pads.getByRole('button', { name: 'Edit Am7, position 3' }).tap();
  await page.getByRole('button', { name: 'Remove chord' }).tap();
  await board.getByRole('button', { name: 'Done' }).tap();
  await pads.getByRole('button', { name: 'Bbmaj9, position 1' }).tap();
  await next.tap();
  await expect(board.getByRole('status')).toHaveText('Rest');
  await expect.poll(amplitude).toBeLessThan(0.001);

  await page.reload();
  await page.getByRole('button', { name: 'Free playing' }).tap();
  await expect(pads.getByRole('button')).toHaveText(['1Bbmaj9', '2Rest', '3Fmaj7', '4Gsus4']);

  await page.evaluate(() => localStorage.setItem('uke-track:playing:free', JSON.stringify(Array(50).fill('F#m9'))));
  await page.reload();
  await page.getByRole('button', { name: 'Free playing' }).tap();
  await expect(next).toBeInViewport();
  await expect(stop).toBeInViewport();
  await pads.getByRole('button', { name: 'F#m9, position 39' }).tap();
  await expect(stop).toBeInViewport();
  await next.tap();
  await expect(pads.getByRole('button', { name: 'F#m9, position 40' })).toHaveAttribute('aria-pressed', 'true');
  await stop.tap();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('build a tray from the grid, crossfade its chords, and play a pad only while held', async ({ page }) => {
  await page.addInitScript(() => {
    window.noteEvents = [];
    for (const action of ['start', 'stop']) {
      const schedule = OscillatorNode.prototype[action];
      OscillatorNode.prototype[action] = function (when = 0) {
        if (this.frequency.value > 20) {
          window.noteEvents.push({ action, when, now: this.context.currentTime });
        }
        return schedule.call(this, when);
      };
    }
  });

  await page.goto('/');
  await page.getByRole('button', { name: 'Free playing' }).tap();
  const board = page.getByRole('region', { name: 'Playing Mode' });
  const pads = board.getByRole('list', { name: 'Chord pads' });
  await board.getByRole('button', { name: 'Edit board' }).tap();
  page.once('dialog', (dialog) => dialog.accept());
  await board.getByRole('button', { name: 'Clear tray' }).tap();
  await board.getByRole('button', { name: 'Done' }).tap();
  await board.getByRole('button', { name: 'Chord grid' }).tap();
  const grid = page.getByRole('dialog', { name: 'Choose chords' });
  await expect(grid.getByRole('rowheader')).toHaveText(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
  await grid.getByRole('button', { name: 'Add Am', exact: true }).tap();
  await grid.getByLabel('Show sharps and flats').check();
  await grid.getByRole('button', { name: 'Add F#maj7', exact: true }).tap();
  await grid.getByRole('button', { name: 'Ninths', exact: true }).tap();
  await grid.getByRole('button', { name: 'Add Ebmaj9', exact: true }).tap();
  await grid.getByRole('button', { name: 'Undo last' }).tap();
  await grid.getByRole('button', { name: 'Add Dm9', exact: true }).tap();
  await grid.getByRole('button', { name: 'Add to tray' }).tap();
  await expect(pads.getByRole('button')).toHaveText(['1Am', '2F#maj7', '3Dm9']);
  await page.reload();
  await page.getByRole('button', { name: 'Free playing' }).tap();
  await expect(pads.getByRole('button')).toHaveText(['1Am', '2F#maj7', '3Dm9']);

  const first = pads.getByRole('button', { name: 'Am, position 1' });
  const second = pads.getByRole('button', { name: 'F#maj7, position 2' });
  await board.getByText('Sound settings', { exact: true }).tap();
  await board.getByRole('slider', { name: /Transition/ }).fill('180');
  await board.getByText('Sound settings', { exact: true }).tap();
  await first.tap();
  await page.evaluate(() => { window.noteEvents.length = 0; });
  await second.tap();
  const changes = await page.evaluate(() => window.noteEvents);
  const incoming = changes.find((event) => event.action === 'start');
  const outgoing = changes.filter((event) => event.action === 'stop');
  expect(outgoing).toHaveLength(3);
  expect(Math.min(...outgoing.map((event) => event.when)) - incoming.when).toBeGreaterThan(0.15);

  await board.getByText('Sound settings', { exact: true }).tap();
  await board.getByLabel('Hold to play').tap();
  await board.getByText('Sound settings', { exact: true }).tap();
  await first.scrollIntoViewIfNeeded();
  const { x, y, width, height } = await first.boundingBox();
  const touch = await page.context().newCDPSession(page);
  await touch.send('Input.dispatchTouchEvent', {
    type: 'touchStart', touchPoints: [{ x: x + width / 2, y: y + height / 2 }],
  });
  await expect(board.getByRole('status')).toHaveText('Playing Am');
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => { window.noteEvents.length = 0; });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(board.getByRole('status')).toHaveText('Stopped');
  const release = await page.evaluate(() => window.noteEvents.find((event) => event.action === 'stop'));
  expect(release.when - release.now).toBeGreaterThan(0.1);
});

test('the organ speaks quickly and quietly while the dream pad swells from a soft onset', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('uke-track:playing:free', JSON.stringify(['Cmaj7']));
    window.AudioContext = class extends OfflineAudioContext {
      constructor() {
        super(2, 48000, 48000);
        window.offlineAccompaniment = this;
      }

      resume() { return Promise.resolve(); }
    };
  });

  async function render(instrument) {
    await page.goto('/');
    await page.getByRole('button', { name: 'Free playing' }).tap();
    const board = page.getByRole('region', { name: 'Playing Mode' });
    await board.getByLabel('Instrument').selectOption({ label: instrument });
    await board.getByText('Sound settings', { exact: true }).tap();
    await board.getByRole('slider', { name: /Reverb/ }).fill('0');
    await board.getByText('Sound settings', { exact: true }).tap();
    const pad = board.getByRole('button', { name: 'Cmaj7, position 1' });
    await pad.scrollIntoViewIfNeeded();
    const { x, y, width, height } = await pad.boundingBox();
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    await expect(pad).toHaveAttribute('aria-pressed', 'true');
    await page.mouse.up();
    return page.evaluate(async () => {
      const buffer = await window.offlineAccompaniment.startRendering();
      const samples = buffer.getChannelData(0);
      function rms(firstMs, lastMs) {
        const block = samples.subarray(firstMs * 48, lastMs * 48);
        return Math.sqrt(block.reduce((sum, sample) => sum + sample ** 2, 0) / block.length);
      }
      return { onset: rms(15, 35), steady: rms(500, 700) };
    });
  }

  const organ = await render('Soft church organ');
  expect(organ.onset / organ.steady).toBeGreaterThan(0.38);
  expect(organ.steady).toBeLessThan(0.17);
  const dream = await render('Dream synth pad');
  expect(dream.onset / dream.steady).toBeGreaterThan(0.04);
  expect(dream.onset / dream.steady).toBeLessThan(0.35);
  expect(dream.steady).toBeLessThan(organ.steady);
});
