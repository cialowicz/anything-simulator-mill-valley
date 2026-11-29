import { statSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

const size = (file: string) => statSync(new URL('public/data/' + file, import.meta.url)).size;

export default defineConfig({
  base: './',
  // The map files' sizes, for the loading bar: a server that compresses a file on the way
  // (GitHub Pages does both) doesn't say how big it is (specs/41-menus.md#loading).
  define: { __MAP_BYTES__: JSON.stringify([size('mill-valley.json'), size('mill-valley.pack.bin')]) },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    // Tests that build or simulate the real map run several times slower on CI and on a busy
    // development machine than on a quiet one (specs/00-project-scaffold.md).
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
