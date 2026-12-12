// The Dipsea's things (specs/60-dipsea.md): ribboned stakes along the course, the Swoop's sign,
// the finish banner, the runners' numbers, and how the runners look. All invented: the race's own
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

/** The shortcut's sign: a board on a post, read from −z, its arrow pointing down the drop. */
export function swoopSignModel(): MeshData {
  const m = new MeshData();
  m.box(0, 0.75, 0.04, 0.09, 1.5, 0.07, wood);
  m.box(0, 1.35, 0, 1.06, 0.5, 0.05, 0x7a4a26);
  pixelText(m, 'THE SWOOP', 0, 1.45, -0.026, 0.92 / textWidth('THE SWOOP'), 0xffe08a);
  pixelText(m, 'STEEP', 0, 1.23, -0.026, 0.026, white);
  return m;
}

/** The finish: two posts `width` m apart with a banner between, read by whoever runs in from +z. */
export function finishModel(width: number): MeshData {
  const m = new MeshData();
  for (const s of [-1, 1]) {
    m.cylinder([(s * width) / 2, 0, 0], [(s * width) / 2, 3.7, 0], 0.07, 0.06, 6, white);
    m.box((s * width) / 2, 0.08, 0, 0.5, 0.16, 0.5, ink);
  }
  m.box(0, 3.2, 0, width, 0.85, 0.05, blue);
  for (const side of [-1, 1]) {
    const face = new MeshData();
    pixelText(face, 'FINISH', 0, 3.2, -0.027, 0.105, white, 0.01);
    if (side < 0) m.append(face, ([x, y, z]) => [-x, y, -z], ([x, y, z]) => [-x, y, -z]);
    else m.append(face);
  }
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
