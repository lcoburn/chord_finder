import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';

function progression(run) {
  const triads = [[48, 60, 64, 67], [43, 62, 67, 71], [45, 60, 64, 69], [41, 60, 65, 69]];
  const filters = triads.map((midi, i) => {
    const notes = midi.map((m) => `0.13*sin(2*PI*${440 * 2 ** ((m - 69) / 12)}*t)`);
    return `aevalsrc='(${notes.join('+')})*exp(-4*mod(t,0.5))':d=2:s=22050[p${i}]`;
  });
  filters.push('[p0][p1][p2][p3]concat=n=4:v=0:a=1[audio]');
  return execFileSync('ffmpeg', [
    '-v', 'error', '-filter_complex', filters.join(';'), '-map', '[audio]',
    '-metadata', 'title=Four chords', '-metadata', `comment=Test run ${run}`, '-f', 'mp3', 'pipe:1',
  ]);
}

test('MP3 plays, syncs and seeks from the timeline and waveform', async ({ page }, testInfo) => {
  await page.goto('/');
  await page.getByLabel('Add MP3').setInputFiles({
    name: 'four-chords.mp3', mimeType: 'audio/mpeg', buffer: progression(`${testInfo.repeatEachIndex}-${testInfo.retry}`),
  });
  await expect(page.getByRole('heading', { name: 'Four chords' })).toBeVisible();
  const chord = page.getByTestId('current-chord');
  await expect(chord).toHaveText('C', { timeout: 75000 });
  await expect(page.getByRole('group', { name: 'Estimated tempo' })).toContainText(/\d+(\.\d+)? BPM/);
  await expect(page.getByRole('img', { name: 'C: GCEA frets 0, 0, 0, 3' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Am: GCEA frets 2, 0, 0, 0' })).toBeVisible();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(chord).toHaveText('G');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.getByRole('button', { name: /^F at/ }).click();
  await expect(chord).toHaveText('F');
  await expect(page.getByRole('button', { name: /^F at/ })).toHaveAttribute('aria-current', 'true');
  const slider = page.getByRole('slider', { name: 'Seek through song' });
  await slider.press('Home');
  await expect(chord).toHaveText('C');
  await page.getByRole('button', { name: 'Edit chords' }).click();
  await page.getByLabel('Chord 1', { exact: true }).fill('C7');
  await page.getByLabel('Start of chord 2').fill('2');
  await page.getByRole('button', { name: 'Split chord 1' }).click();
  await page.getByRole('button', { name: 'Join chord 1 with next' }).click();
  await page.getByRole('button', { name: 'Save corrections' }).click();
  await expect(page.getByRole('status')).toHaveText('Corrections saved.');
  await page.getByRole('button', { name: 'Playback' }).click();
  await expect(chord).toHaveText('C7');
  await expect(page.getByRole('button', { name: 'G at 0:02.0' })).toBeVisible();
  await page.getByLabel('Speed').selectOption('0.65');
  const audio = page.locator('audio');
  await expect.poll(() => audio.evaluate((el) => [el.playbackRate, el.preservesPitch])).toEqual([0.65, true]);
  await page.getByRole('button', { name: 'G at 0:02.0' }).click();
  await page.getByLabel('Transpose').selectOption('2');
  await expect(chord).toHaveText('A');
  await expect.poll(() => audio.evaluate((el) => [el.readyState >= 1, Math.round(el.currentTime * 10) / 10, el.playbackRate])).toEqual([true, 2, 0.65]);
  await page.getByLabel('Loop start (seconds)').fill('0.3');
  const loopEnd = page.getByLabel('Loop end (seconds)');
  await loopEnd.fill('0.9');
  await expect(loopEnd).toHaveValue('0.9');
  await page.getByRole('button', { name: 'Loop A–B' }).click();
  await expect(page.getByRole('button', { name: 'Loop A–B' })).toHaveAttribute('aria-pressed', 'true');
  await expect(loopEnd).toHaveValue('0.9');
  await audio.evaluate((el) => {
    let jumps = 0;
    el.addEventListener('seeked', () => {
      if (el.currentTime >= 0.25 && el.currentTime < 0.5) {
        el.dataset.loopJumps = String(++jumps);
      }
    });
  });
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(chord).toHaveText('D7');
  await expect.poll(async () => Number(await audio.getAttribute('data-loop-jumps'))).toBeGreaterThanOrEqual(2);
  await page.getByRole('button', { name: 'Playing Mode', exact: true }).click();
  const board = page.getByRole('region', { name: 'Playing Mode' });
  const pads = board.getByRole('list', { name: 'Chord pads' });
  await expect(pads.getByRole('button')).toHaveText(['1D7', '2A', '3Bm', '4G']);
  await expect.poll(() => audio.evaluate((el) => el.paused)).toBe(true);
  await board.getByRole('button', { name: 'Edit board' }).click();
  await pads.getByRole('button', { name: 'Edit D7, position 1' }).click();
  await page.getByLabel('Chord symbol').fill('Dmaj9');
  await page.getByRole('button', { name: 'Save chord' }).click();
  await page.getByRole('button', { name: 'Playback' }).click();
  await expect(chord).toHaveText('D7');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const downloaded = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download JSON' }).click();
  expect((await downloaded).suggestedFilename()).toMatch(/^uke-track-[a-f0-9]+\.json$/);
  await page.emulateMedia({ media: 'print' });
  const sheet = page.getByRole('region', { name: 'Printable chord sheet' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('cell', { name: 'D7' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Four chords' })).toBeVisible();
  await expect(chord).toHaveText('C7');
  expect(await page.getByLabel('Library').locator('option').allTextContents()).toContain('Four chords');
  await page.getByRole('button', { name: 'Playing Mode', exact: true }).click();
  await expect(pads.getByRole('button', { name: 'Cmaj9, position 1' })).toBeVisible();
  await page.getByRole('button', { name: 'Playback' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  const phoneView = page.getByRole('button', { name: 'Phone view' });
  await expect(phoneView).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Edit chords' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await expect(chord).toHaveText('C7');
  await expect(slider).toBeVisible();
  const speed = page.getByLabel('Speed');
  await expect(speed).toBeHidden();
  await page.getByRole('button', { name: 'Practice tools' }).click();
  await expect(speed).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  expect(await page.locator('.timeline-scroll').evaluate((rail) => rail.scrollWidth > rail.clientWidth)).toBe(true);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await phoneView.click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit chords' })).toBeVisible();
  await page.reload();
  await expect(phoneView).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('button', { name: 'Edit chords' })).toBeVisible();
});
