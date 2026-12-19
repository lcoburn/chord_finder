import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

const data = process.env.UKE_BROWSER_TEST_DATA || mkdtempSync(join(tmpdir(), 'uke-track-browser-'));
const port = process.env.UKE_BROWSER_TEST_PORT || '8765';
process.env.UKE_BROWSER_TEST_DATA = data;

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.js',
  workers: 1,
  timeout: 90000,
  globalTeardown: './tests/cleanup.js',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
  },
  webServer: {
    command: `uv run --no-sync uvicorn --app-dir backend app.main:app --port ${port}`,
    cwd: '..',
    env: { UKE_DATA_DIR: data, OPENBLAS_NUM_THREADS: '1' },
    url: `http://127.0.0.1:${port}/api/health`,
    timeout: 30000,
  },
});
