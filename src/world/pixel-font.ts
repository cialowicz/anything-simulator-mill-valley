// A blocky pixel font for words on signs in the world: capitals, digits and a few marks, five
// rows tall, most glyphs three pixels wide (M, W and the like five). Each run of lit pixels is
// one thin box, so a word costs a few dozen triangles a letter.
import { MeshData, type Color } from './lowpoly';

const glyphs: Record<string, string[]> = {
  A: ['010', '101', '111', '101', '101'],
  B: ['110', '101', '110', '101', '110'],
  C: ['011', '100', '100', '100', '011'],
  D: ['110', '101', '101', '101', '110'],
  E: ['111', '100', '110', '100', '111'],
  F: ['111', '100', '110', '100', '100'],
  G: ['011', '100', '101', '101', '011'],
  H: ['101', '101', '111', '101', '101'],
  I: ['111', '010', '010', '010', '111'],
  J: ['001', '001', '001', '101', '010'],
  K: ['101', '101', '110', '101', '101'],
  L: ['100', '100', '100', '100', '111'],
  M: ['10001', '11011', '10101', '10001', '10001'],
  N: ['1001', '1101', '1011', '1001', '1001'],
  O: ['010', '101', '101', '101', '010'],
  P: ['110', '101', '110', '100', '100'],
  Q: ['010', '101', '101', '110', '011'],
  R: ['110', '101', '110', '101', '101'],
  S: ['011', '100', '010', '001', '110'],
  T: ['111', '010', '010', '010', '010'],
  U: ['101', '101', '101', '101', '111'],
  V: ['101', '101', '101', '101', '010'],
  W: ['10001', '10001', '10101', '11011', '10001'],
  X: ['101', '101', '010', '101', '101'],
  Y: ['101', '101', '010', '010', '010'],
  Z: ['111', '001', '010', '100', '111'],
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['110', '001', '010', '100', '111'],
  '3': ['110', '001', '010', '001', '110'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '110', '001', '110'],
  '6': ['011', '100', '111', '101', '111'],
  '7': ['111', '001', '010', '010', '010'],
  '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '110'],
  '>': ['100', '010', '001', '010', '100'],
  '.': ['0', '0', '0', '0', '1'],
  '-': ['000', '000', '111', '000', '000'],
  "'": ['1', '1', '0', '0', '0'],
  ' ': ['00', '00', '00', '00', '00'],
};

const glyph = (ch: string) => glyphs[ch] ?? glyphs[' '];

/** How wide `text` is, in pixels, with one pixel between letters. */
export function textWidth(text: string) {
  return [...text].reduce((w, ch, i) => w + glyph(ch)[0].length + (i ? 1 : 0), 0);
}

/** The boxes `text` is made of, in pixels from its bottom left as it's read: [left, bottom, right, top]. */
export function textBoxes(text: string) {
  const boxes: [number, number, number, number][] = [];
  let x = 0;
  for (const ch of text) {
    const rows = glyph(ch);
    rows.forEach((row, r) => {
      for (const run of row.matchAll(/1+/g)) boxes.push([x + run.index, 4 - r, x + run.index + run[0].length, 5 - r]);
    });
    x += rows[0].length + 1;
  }
  return boxes;
}

/**
 * `text` in the plane z = `z` (raised `depth` toward −z, the side it's read from), centered on
 * x = `cx`, its middle row at `y`, `px` meters a pixel. Seen from −z the reader's right is −x,
 * so the letters run that way. Use zero depth on an opaque backing for a single face.
 */
export function pixelText(m: MeshData, text: string, cx: number, y: number, z: number, px: number, color: Color, depth = 0.006) {
  let x = cx + (textWidth(text) * px) / 2;
  for (const ch of text) {
    const rows = glyph(ch);
    rows.forEach((row, r) => {
      for (let c = 0; c < row.length; ) {
        if (row[c] !== '1') {
          c++;
          continue;
        }
        let e = c;
        while (e < row.length && row[e] === '1') e++;
        if (depth === 0) {
          const left = x - e * px, right = x - c * px, top = y + (2.5 - r) * px;
          m.polygon([[left, top, z], [right, top, z], [right, top - px, z], [left, top - px, z]], color);
        } else {
          m.box(x - ((c + e) / 2) * px, y + (2 - r) * px, z - depth / 2, (e - c) * px, px, depth, color);
        }
        c = e;
      }
    });
    x -= (rows[0].length + 1) * px;
  }
  return m;
}
