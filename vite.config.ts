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
  },
});
