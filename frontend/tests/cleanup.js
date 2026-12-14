import { rmSync } from 'node:fs';
import { basename } from 'node:path';

export default function cleanup() {
  const path = process.env.UKE_BROWSER_TEST_DATA;
  if (path && basename(path).startsWith('uke-track-browser-')) {
    rmSync(path, { recursive: true, force: true });
  }
}
