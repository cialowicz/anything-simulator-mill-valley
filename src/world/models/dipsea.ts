// The Dipsea's things (specs/60-dipsea.md): ribboned stakes along the course, the shortcuts' signs,
// the gates at the start and the finish, the crowd's signs, the runners' numbers, and how they look. All invented: the race's own
// logo and shirts aren't used.
import { MeshData } from '../lowpoly';
import { pixelText, textWidth } from '../pixel-font';
import type { PersonLook } from './types';
import type { RunnerId } from '../../gameplay/dipsea';

const wood = 0xb08a58;
const blue = 0x2d6fb8;
const white = 0xf4f1ea;
const ink = 0x1d2a3a;

/** A stake a meter tall with a blue and white ribbon tied at the top, its tails off to +x. */
export function ribbonStakeModel(): MeshData {
  const m = new MeshData();
  m.box(0, 0.5, 0, 0.045, 1.0, 0.045, wood);
  m.box(0, 0.92, 0, 0.075, 0.07, 0.075, blue);
  m.box(0.17, 0.9, 0.012, 0.28, 0.06, 0.012, blue);
  m.box(0.15, 0.82, -0.012, 0.24, 0.06, 0.012, white);
  return m;
}

/** A shortcut's sign: a board on a post with its name, read from −z. */
export function cutSignModel(name: string): MeshData {
  const words = name.toUpperCase();
  const m = new MeshData();
  m.box(0, 0.75, 0.04, 0.09, 1.5, 0.07, wood);
  m.box(0, 1.35, 0, 1.06, 0.5, 0.05, 0x7a4a26);
  pixelText(m, words, 0, 1.45, -0.026, 0.92 / textWidth(words), 0xffe08a);
  pixelText(m, 'STEEP', 0, 1.23, -0.026, 0.026, white);
  return m;
}

/** The gates' colors: the start's, and the finish's. */
export const gateStyles = {
  start: { words: 'START', face: 0x1f5fae, trim: 0xf2c14e, letters: white, balloons: [0x2d6fb8, white, 0xf2c14e] },
  finish: { words: 'FINISH', face: 0xe0a21b, trim: 0x1f5fae, letters: ink, balloons: [0xf2c14e, white, 0xe04f3a] },
};
export type GateKind = keyof typeof gateStyles;

/** How high the gate's header starts, and how high it stands without its flags, m. */
export const gateSize = { clear: 3.9, tall: 6.5, tower: 0.55 };

/**
 * A race's gate (specs/60-dipsea.md#the-start): two truss towers `width` m apart wound with
 * balloons, a header with the race's name and the words, a checkered band, pennants and flags.
 * The same from both sides. `lights` are its bulbs, lit day and night.
 */
export function gateModel(kind: GateKind, width: number): { body: MeshData; lights: MeshData } {
  const { words, face, trim, letters, balloons } = gateStyles[kind];
  const body = new MeshData(),
    lights = new MeshData();
  const { clear, tall, tower } = gateSize;
  const steel = 0xc9ced4,
    half = width / 2,
    t = tower / 2;
  for (const s of [-1, 1]) {
    const x = s * half;
    // A plate and sandbags hold each tower down.
    body.box(x, 0.06, 0, 1.15, 0.12, 1.15, ink);
    for (const z of [-0.45, 0.45]) body.blob(x, 0.2, z, 0.34, 0.13, 0.2, 0xc7b48a, 6);
    for (const [dx, dz] of [[-t, -t], [t, -t], [-t, t], [t, t]]) body.cylinder([x + dx, 0.1, dz], [x + dx, tall - 0.1, dz], 0.035, 0.035, 5, steel);
    const step = 0.69;
    for (let y = 0.2, k = 0; y < tall - 0.6; y += step, k++) {
      const flip = k % 2 ? 1 : -1;
      for (const z of [-t, t]) body.cylinder([x - flip * t, y, z], [x + flip * t, y + step, z], 0.018, 0.018, 4, steel);
      for (const dx of [-t, t]) body.cylinder([x + dx, y, -flip * t], [x + dx, y + step, flip * t], 0.018, 0.018, 4, steel);
    }
    // Balloons wound up it to the header.
    for (let y = 0.45, k = 0; y < clear - 0.15; y += 0.36, k++)
      for (let n = 0; n < 4; n++) {
        const a = (n * Math.PI) / 2 + k * 0.45;
        body.blob(x + Math.cos(a) * 0.4, y, Math.sin(a) * 0.4, 0.23, 0.25, 0.23, balloons[(n + (k >> 1)) % balloons.length], 6);
      }
    // A bunch on top.
    for (let n = 0; n < 5; n++) {
      const a = (n * 2 * Math.PI) / 5;
      body.blob(x + Math.cos(a) * 0.32, tall + 0.25, Math.sin(a) * 0.32, 0.3, 0.34, 0.3, balloons[n % balloons.length], 6);
    }
    body.blob(x, tall + 0.65, 0, 0.36, 0.42, 0.36, balloons[0], 7);
  }
  // The header: a board between the towers, trimmed, with a checkered band along its foot.
  const inner = width - tower,
    y0 = clear + 0.5,
    deep = 0.34;
  body.box(0, (y0 + tall) / 2, 0, inner, tall - y0, deep, face);
  for (const y of [y0 + 0.04, tall - 0.04]) body.box(0, y, 0, inner + 0.04, 0.1, deep + 0.06, trim);
  const squares = 2 * Math.round(inner / 0.5 / 1),
    w = inner / squares;
  for (let i = 0; i < squares; i++) for (let j = 0; j < 2; j++) body.box(-inner / 2 + (i + 0.5) * w, clear + 0.125 + j * 0.25, 0, w, 0.25, deep - 0.04, (i + j) % 2 ? ink : white);
  // Pennants below it.
  const flags = Math.round(inner / 0.62);
  for (let i = 0; i < flags; i++) {
    const x = -inner / 2 + ((i + 0.5) * inner) / flags,
      color = [face, trim, 0xe04f3a, white][i % 4];
    const tri: [number, number, number][] = [[x - 0.2, clear, 0], [x + 0.2, clear, 0], [x, clear - 0.42, 0]];
    body.polygon(tri, color);
    body.polygon([...tri].reverse(), color);
  }
  // Flags along the top, flying to +x.
  for (let i = 0; i < 5; i++) {
    const x = ((i - 2) * (inner - 1.6)) / 4;
    body.cylinder([x, tall, 0], [x, tall + 1.35, 0], 0.025, 0.02, 5, steel);
    body.box(x + 0.36, tall + 1.1, 0, 0.7, 0.42, 0.02, [0xe04f3a, trim, white, face, 0x2f9e6b][i]);
  }
  const front = new MeshData(),
    bulbs = new MeshData();
  pixelText(front, 'THE DIPSEA', 0, tall - 0.5, -deep / 2 - 0.002, 0.092, trim, 0.02);
  pixelText(front, words, 0, y0 + 0.69, -deep / 2 - 0.002, Math.min(0.19, (inner - 2.2) / textWidth(words)), letters, 0.03);
  // Bulbs round the board's edge.
  const row = Math.round(inner / 0.45);
  for (let i = 0; i <= row; i++) for (const y of [y0 + 0.04, tall - 0.04]) bulbs.blob(-inner / 2 + (i * inner) / row, y, -deep / 2 - 0.05, 0.05, 0.05, 0.04, 0xfff0b8, 4);
  for (const [to, from] of [[body, front], [lights, bulbs]] as const) {
    to.append(from);
    to.append(from, ([x, y, z]) => [-x, y, -z], ([x, y, z]) => [-x, y, -z]);
  }
  return { body, lights };
}

/** The line itself: three rows of checks painted `width` m across the street, laid on the ground by `height`, in the gate's own frame. */
export function lineModel(width: number, height: (x: number, z: number) => number): MeshData {
  const m = new MeshData();
  const size = 0.4,
    across = Math.round(width / size);
  for (let i = 0; i < across; i++)
    for (let j = -1; j <= 1; j++) {
      const x0 = -width / 2 + i * size,
        z0 = (j - 0.5) * size;
      const at = (x: number, z: number): [number, number, number] => [x, height(x, z), z];
      m.polygon([at(x0, z0), at(x0, z0 + size), at(x0 + size, z0 + size), at(x0 + size, z0)], (i + j + 1) % 2 ? ink : white);
    }
  return m;
}

/** A sign held up overhead on a stick, its middle 2.35 m up, read from −z and from behind. */
export function fanSignModel(words: readonly string[], color: number): MeshData {
  const m = new MeshData();
  const wide = 0.92,
    tall = words.length > 1 ? 0.56 : 0.4;
  m.box(0, 2.0, 0.02, 0.035, 0.7, 0.025, wood);
  m.box(0, 2.35, 0, wide, tall, 0.02, white);
  const face = new MeshData();
  words.forEach((w, i) => pixelText(face, w, 0, 2.35 + (words.length > 1 ? (i ? -0.13 : 0.13) : 0), -0.011, Math.min(0.042, (wide - 0.1) / textWidth(w)), i ? ink : color, 0.004));
  m.append(face);
  m.append(face, ([x, y, z]) => [-x, y, -z], ([x, y, z]) => [-x, y, -z]);
  return m;
}

/** A runner's number: a white square `size` m wide with black digits, read from −z. */
export function bibModel(bib: number, size: number): MeshData {
  const m = new MeshData();
  m.box(0, 0, 0, size, size * 0.72, 0.008, white);
  m.box(0, size * 0.29, -0.005, size, size * 0.14, 0.004, blue);
  pixelText(m, String(bib), 0, -size * 0.06, -0.005, (size * 0.8) / Math.max(11, textWidth(String(bib))), ink, 0.004);
  return m;
}

const shirts = [0xe04f3a, 0x2f9e6b, 0xf2c14e, 0x3a86c8, 0xe07bb0, 0x7b5ea7, 0xf08a2c, 0x32b0b0, 0xd7e84a, 0xf4f1ea];
const shorts = [0x22262d, 0x23324d, 0x5b2333, 0x2e4a3a];
const skins = [0xf6d5b8, 0xefc39c, 0xdfa97c, 0xc68a5c, 0xa66c43, 0x7d4e2f, 0x5c3a24];
const hairs = [0x2a1d15, 0x46301f, 0x6e4526, 0xa8743d, 0xd9b56c, 0x9b3d1f, 0x1b1b1d];
const gray = [0x9a9a98, 0xc9c9c6, 0xe8e6e1];

/** How many looks each kind of runner has: few, since each is a skinned mesh kept for good. */
export const racerLooks = 5;

/** Which of the shared looks a runner wears, by number, sex and age. */
export function racerLookKey(bib: number, sex: 'm' | 'w', age: number) {
  return `${age < 14 ? 'kid' : age < 60 ? 'adult' : 'old'}-${sex}-${bib % racerLooks}`;
}

/** The look named by `racerLookKey`: singlets, shorts and bright shoes. */
export function racerLook(key: string): PersonLook {
  const [band, sex, n] = key.split('-');
  const i = Number(n) + (sex === 'w' ? racerLooks : 0) + (band === 'kid' ? 2 * racerLooks : band === 'old' ? 4 * racerLooks : 0);
  const of = <T>(list: readonly T[], step: number) => list[(i * step + 1) % list.length];
  const woman = sex === 'w';
  const hair: PersonLook['hairStyle'][] = woman ? ['ponytail', 'cap', 'ponytail', 'curly', 'long'] : band === 'old' ? ['bald', 'cap', 'short', 'sunhat', 'short'] : ['short', 'cap', 'buzz', 'curly', 'short'];
  return {
    skin: of(skins, 3),
    hair: band === 'old' ? of(gray, 2) : of(hairs, 5),
    shirt: of(shirts, 3),
    pants: of(shorts, 3),
    shoes: of(shirts, 7),
    height: band === 'kid' ? 1.28 + (i % 4) * 0.05 : (woman ? 1.6 : 1.72) + (i % 5) * 0.03 - (band === 'old' ? 0.05 : 0),
    build: 0.15 + (i % 4) * 0.1,
    hairStyle: hair[Number(n) % hair.length],
    cap: of(shirts, 9),
    beard: woman || band === 'kid' ? 'none' : (['none', 'stubble', 'none', 'full', 'none'] as const)[Number(n) % 5],
    glasses: band !== 'kid' && i % 3 === 0 ? 'sunglasses' : 'none',
    top: i % 3 === 1 ? 'tee' : 'tank',
    bottom: 'shorts',
    bag: 'none',
    senior: band === 'old',
  };
}

/** The six you can run as. */
export const dipseaLooks: Record<RunnerId, PersonLook> = {
  winnie: { skin: 0xefc39c, hair: 0xe8e6e1, shirt: 0xe07bb0, pants: 0x23324d, shoes: 0xf2c14e, height: 1.56, build: 0.2, hairStyle: 'sunhat', cap: 0xf4f1ea, top: 'tee', bottom: 'shorts', glasses: 'round', senior: true },
  gus: { skin: 0xdfa97c, hair: 0xc9c9c6, shirt: 0x2e7d5b, pants: 0x22262d, shoes: 0xf4f1ea, height: 1.72, build: 0.5, hairStyle: 'bald', beard: 'mustache', top: 'tank', bottom: 'shorts', senior: true },
  nora: { skin: 0x7d4e2f, hair: 0x2a1d15, shirt: 0xf08a2c, pants: 0x5b2333, shoes: 0x3a86c8, height: 1.66, build: 0.3, hairStyle: 'curly', top: 'tank', bottom: 'shorts' },
  theo: { skin: 0x5c3a24, hair: 0x1b1b1d, shirt: 0xd7e84a, pants: 0x23324d, shoes: 0xe04f3a, height: 1.32, build: 0.2, hairStyle: 'buzz', top: 'tee', bottom: 'shorts' },
  lena: { skin: 0xc68a5c, hair: 0x2a1d15, shirt: 0x32b0b0, pants: 0x22262d, shoes: 0xe07bb0, height: 1.68, build: 0.25, hairStyle: 'ponytail', top: 'tank', bottom: 'shorts' },
  cole: { skin: 0xf6d5b8, hair: 0x9b3d1f, shirt: 0xe04f3a, pants: 0x22262d, shoes: 0xd7e84a, height: 1.82, build: 0.2, hairStyle: 'cap', cap: 0xf4f1ea, top: 'tank', bottom: 'shorts', glasses: 'sunglasses' },
};

/** Marshal June: a volunteer's yellow jacket, a blue cap and silver hair. */
export const juneLook: PersonLook = {
  skin: 0xa66c43, hair: 0xc9c9c6, shirt: 0xf4f1ea, pants: 0x41536b, shoes: 0x8b5a2b, height: 1.63, build: 0.5, hairStyle: 'cap', cap: 0x2d6fb8, top: 'jacket', jacket: 0xf2d13a, bottom: 'pants', glasses: 'round',
};

/** How many looks the crowd has (each a few still meshes, drawn many times over). */
export const fanLooks = 10;

/** A spectator's look: summer clothes, hats against the sun, a few kids. */
export function fanLook(i: number): PersonLook {
  const woman = i % 2 === 0,
    kid = i % 5 === 4,
    old = i % 5 === 3;
  const of = <T>(list: readonly T[], step: number, from = 0) => list[(i * step + from) % list.length];
  return {
    skin: of(skins, 3, 2),
    hair: old ? of(gray, 1) : of(hairs, 4),
    shirt: of(shirts, 7, 3),
    pants: of([0x41536b, 0xc9b48a, 0x2e4a3a, 0x7a8794, 0x22262d], 2),
    shoes: of([0xf4f1ea, 0x8b5a2b, 0x22262d], 1),
    height: kid ? 1.2 + (i % 3) * 0.06 : (woman ? 1.62 : 1.76) + (i % 3) * 0.03,
    build: 0.25 + (i % 4) * 0.15,
    hairStyle: (woman ? ['ponytail', 'sunhat', 'long', 'curly', 'cap'] : ['cap', 'short', 'bald', 'buzz', 'short'])[(i >> 1) % 5] as PersonLook['hairStyle'],
    cap: of(shirts, 9, 1),
    beard: woman || kid ? 'none' : i % 3 === 0 ? 'full' : 'none',
    glasses: i % 3 === 1 && !kid ? 'sunglasses' : 'none',
    top: i % 4 === 3 ? 'tank' : 'tee',
    bottom: i % 3 === 2 ? 'pants' : 'shorts',
    senior: old,
  };
}
