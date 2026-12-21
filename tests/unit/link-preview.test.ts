import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(new URL('../../' + file, import.meta.url));
const html = read('index.html').toString();

/** What the page's `<meta name="…">` or `<meta property="…">` says. */
const meta = (name: string) => new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`).exec(html)?.[1];

/** A JPEG's size, from its start-of-frame marker. */
function jpegSize(data: Buffer) {
  expect(data.readUInt16BE(0), 'a JPEG').toBe(0xffd8);
  for (let i = 2; i < data.length; i += 2 + data.readUInt16BE(i + 2)) {
    const marker = data[i + 1];
    if (marker >= 0xc0 && marker <= 0xc2) return { width: data.readUInt16BE(i + 7), height: data.readUInt16BE(i + 5) };
  }
  throw new Error('No size in the JPEG');
}

// specs/00-project-scaffold.md#playing-on-the-web
describe('the link preview', () => {
  it('describes the game in a sentence or two', () => {
    const description = meta('description') ?? '';
    expect(description.length).toBeGreaterThanOrEqual(50);
    expect(description.length).toBeLessThanOrEqual(160);
    expect(meta('og:description')).toBe(description);
    expect(meta('og:title')).toBe('Anything Simulator');
    expect(meta('twitter:card')).toBe('summary_large_image');
  });

  it('gives the README’s play link as the page', () => {
    const play = /\[▶ Play free in your browser\]\(([^)]+)\)/.exec(read('README.md').toString())?.[1];
    expect(play).toMatch(/^https:/);
    expect(meta('og:url')).toBe(play);
  });

  it('has a picture of the size it says, small enough to load quickly', () => {
    const image = meta('og:image') ?? '';
    const page = meta('og:url') ?? '';
    expect(page).not.toBe('');
    expect(image.startsWith(page), image).toBe(true);
    const file = 'public/' + image.slice(page.length);
    expect(existsSync(new URL('../../' + file, import.meta.url)), file).toBe(true);
    const data = read(file);
    expect(jpegSize(data)).toEqual({ width: 1200, height: 630 });
    expect([meta('og:image:width'), meta('og:image:height')]).toEqual(['1200', '630']);
    expect(data.length).toBeLessThan(300_000);
    expect(meta('og:image:alt')).toBeTruthy();
  });
});
