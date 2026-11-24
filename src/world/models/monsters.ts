// Monster looks: green-skinned zombies in torn, faded clothes, gaunt runners, hulking
// brutes (people scaled up by the renderer), and wobbling slimes with googly eyes.
import { MeshData, mix } from '../lowpoly';
import type { PersonLook } from './types';

const faded = (c: number) => mix(c, 0x8a8a7a, 0.45);

/** A monster's look; `variant` picks clothes. */
export function monsterLook(kind: 'zombie' | 'runner' | 'brute', variant: number): PersonLook {
  const shirts = [0xc0392b, 0x3a6ea5, 0xf2c14e, 0x2e7d5b, 0x7b5ea7, 0xebe6da];
  const pants = [0x2f4a6d, 0x5b5f45, 0x3b3b3e, 0x7a5b3e];
  const v = Math.abs(variant);
  if (kind === 'zombie')
    return {
      skin: [0x8fb56a, 0x7fa66a, 0x9cbc7a][v % 3],
      hair: [0x3b3328, 0x55503f, 0x2a2a28][v % 3],
      shirt: faded(shirts[v % shirts.length]),
      pants: faded(pants[v % pants.length]),
      shoes: 0x3a3226,
      height: 1.62 + (v % 5) * 0.05,
      build: (v % 4) / 3,
      hairStyle: (['short', 'long', 'bald', 'curly'] as const)[v % 4],
      beard: 'none',
      glasses: 'none',
    };
  if (kind === 'runner')
    return {
      skin: 0xa6b89a,
      hair: 0x1b1b1d,
      shirt: 0x3d3f45,
      pants: 0x2a2b2e,
      shoes: 0x1b1b1d,
      height: 1.75,
      build: 0,
      hairStyle: 'bald',
      beard: 'none',
      glasses: 'none',
    };
  return {
    skin: 0x8c7f9e,
    hair: 0x2a2228,
    shirt: 0x5a4636,
    pants: 0x3a3a44,
    shoes: 0x2a2228,
    height: 1.7,
    build: 1,
    hairStyle: 'bald',
    beard: 'none',
    glasses: 'none',
  };
}

/** A wobbling green blob with two eyes, facing -z. Small slimes are half size. */
export function slimeModel(small: boolean): MeshData {
  const m = new MeshData();
  const s = small ? 0.6 : 1;
  m.blob(0, 0.42 * s, 0, 0.62 * s, 0.45 * s, 0.6 * s, { bottom: 0x3c8f2e, top: 0x8fe063 }, 7);
  m.blob(0.05 * s, 0.72 * s, 0.1 * s, 0.25 * s, 0.18 * s, 0.25 * s, 0xa6ee7c, 5);
  for (const x of [-0.2, 0.2]) {
    m.blob(x * s, 0.62 * s, -0.5 * s, 0.12 * s, 0.13 * s, 0.08 * s, 0xf6f4ef, 5);
    m.blob(x * s, 0.62 * s, -0.57 * s, 0.05 * s, 0.06 * s, 0.04 * s, 0x141414, 4);
  }
  return m;
}
