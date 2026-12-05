import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// Playwright loads e2e specs, and any src module they import, with Node's own ES module
// loader. Node 24 refuses a JSON module without `with { type: 'json' }`, and one bare JSON
// import anywhere under a spec's imports keeps the whole file, and its shard, from loading.
// Vite and Vitest accept the attribute too, so every JSON import in src carries it.

const root = join(__dirname, '../../src');

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return sources(path);
    return /\.(ts|tsx|mts|js|mjs)$/.test(e.name) ? [path] : [];
  });
}

describe('JSON imports', () => {
  it('every JSON module imported in src says it is JSON, so Node can load it for the e2e specs', () => {
    const bare: string[] = [];
    for (const file of sources(root)) {
      const text = readFileSync(file, 'utf8');
      for (const m of text.matchAll(/^\s*(?:import|export)\b[^;]*?from\s+['"][^'"]+\.json['"]\s*([^;\n]*)/gm)) {
        if (!/^with\s*\{\s*type:\s*['"]json['"]\s*\}/.test(m[1])) bare.push(`${relative(root, file)}: ${m[0].trim()}`);
      }
    }
    expect(bare).toEqual([]);
  });
});
