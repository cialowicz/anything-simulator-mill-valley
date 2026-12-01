import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

const size = (file: string) => statSync(new URL('public/data/' + file, import.meta.url)).size;
/** The map's version: a hash of both its files, asked for with them (specs/41-menus.md#loading). */
const mapVersion = () => {
  const hash = createHash('sha1');
  for (const file of ['mill-valley.json', 'mill-valley.pack.bin']) hash.update(readFileSync(new URL('public/data/' + file, import.meta.url)));
  return hash.digest('hex').slice(0, 12);
};

export default defineConfig({
  base: './',
  // The map files' sizes, for the loading bar: a server that compresses a file on the way
  // (GitHub Pages does both) doesn't say how big it is (specs/41-menus.md#loading).
  define: { __MAP_BYTES__: JSON.stringify([size('mill-valley.json'), size('mill-valley.pack.bin')]), __MAP_VERSION__: JSON.stringify(mapVersion()) },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    // Tests that build or simulate the real map run several times slower on CI and on a busy
    // development machine than on a quiet one (specs/00-project-scaffold.md).
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
