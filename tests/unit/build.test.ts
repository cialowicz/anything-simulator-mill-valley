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
