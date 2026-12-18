// The lobby and shared town live for the whole session. Keep their page, scripts and
// map together too, even when another build replaces dist while the server is up.
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { servedBuild } from '../src/net/build.ts';

export function snapshotBuild(source: string) {
  const dir = mkdtempSync(join(tmpdir(), 'anything-lan-'));
  const dispose = () => rmSync(dir, { recursive: true, force: true });
  try {
    cpSync(source, dir, { recursive: true });
    const build = servedBuild(readFileSync(join(dir, 'index.html'), 'utf8'));
    return { dir, build, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
