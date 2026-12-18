import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { snapshotBuild } from '../../server/lan-build';
import { describe, expect, it } from 'vitest';
import { buildOf, servedBuild, staleBuild } from '../../src/net/build';

describe('which build a page runs', () => {
  it('is the entry script’s hashed name', () => {
    expect(buildOf('https://mac.local:8443/assets/index-CDzrzx4J.js')).toBe('index-CDzrzx4J.js');
    expect(buildOf('/src/main.ts')).toBeNull();
    expect(servedBuild('<script type="module" crossorigin src="./assets/index-CDzrzx4J.js"></script>')).toBe('index-CDzrzx4J.js');
    expect(servedBuild('<html></html>')).toBeNull();
  });

  it('is stale only when both are known and differ', () => {
    expect(staleBuild('index-a.js', 'index-b.js')).toBe(true);
    expect(staleBuild('index-a.js', 'index-a.js')).toBe(false);
    expect(staleBuild(null, 'index-b.js')).toBe(false);
    expect(staleBuild('index-a.js', undefined)).toBe(false);
  });
});

it('keeps the LAN welcome, HTML and script together when dist is rebuilt during play', () => {
  const dist = mkdtempSync(join(tmpdir(), 'lan-test-'));
  const html = (id: string) => `<script type="module" src="index-${id}.js"></script>`;
  try {
    writeFileSync(join(dist, 'index.html'), html('a'));
    writeFileSync(join(dist, 'index-a.js'), 'original');
    const session = snapshotBuild(dist);
    try {
      writeFileSync(join(dist, 'index.html'), html('b'));
      rmSync(join(dist, 'index-a.js'));
      expect(session.build).toBe('index-a.js');
      expect(servedBuild(readFileSync(join(session.dir, 'index.html'), 'utf8'))).toBe(session.build);
      expect(readFileSync(join(session.dir, 'index-a.js'), 'utf8')).toBe('original');
    } finally {
      session.dispose();
    }
    expect(readFileSync(join(dist, 'index.html'), 'utf8')).toBe(html('b'));
  } finally {
    rmSync(dist, { recursive: true });
  }
});
