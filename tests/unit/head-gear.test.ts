// Headgear covers the head (specs/07-low-poly-look.md#people, specs/37-superheroes.md): hats,
// helmets and the heroes' cowls are lofted over the skull's own rings, so no skin or hair pokes
// through them anywhere above their hems, front, sides or back.
import { describe, expect, it } from 'vitest';
import { shade, type Color, type Vec3 } from '../../src/world/lowpoly';
import { heroLook, personModel, type PersonLook } from '../../src/world/models';
import { measureBody } from '../../src/world/models/body-shell';
import { suitHeights } from '../../src/world/models/suits';

/** Where a piece of gear stops: shares of the face from the chin, over the brow, above the ears and behind. */
type Hem = { front: number; side: number; nape: number };

const base: PersonLook = { ...heroLook, height: 1.75, build: 0.5, skin: 0xc68a5c, hair: 0x6e4526, cap: 0x2f5f9e, beard: 'none', glasses: 'none' };
const child: PersonLook = { ...base, height: 1.3 };

const cap: Hem = { front: 0.76, side: 0.62, nape: 0.48 };
const beanie: Hem = { front: 0.74, side: 0.55, nape: 0.4 };
const sunhat: Hem = { front: 0.64, side: 0.64, nape: 0.64 };
const helmet: Hem = { front: 0.76, side: 0.56, nape: 0.42 };
const cowl: Hem = { front: 1, side: 0.3, nape: 0.08 };

const cases: [string, PersonLook, Hem][] = [
  ['cap', { ...base, hairStyle: 'cap' }, cap],
  ["child's cap", { ...child, hairStyle: 'cap' }, cap],
  ['police cap', { ...base, hairStyle: 'cap', cap: 0x16213a, uniform: 'police' }, cap],
  ['beanie', { ...base, hairStyle: 'beanie' }, beanie],
  ["child's beanie", { ...child, hairStyle: 'beanie' }, beanie],
  ['sun hat', { ...base, hairStyle: 'sunhat' }, sunhat],
  ['army helmet over short hair', { ...base, hairStyle: 'short', helmet: 'army' }, helmet],
  ['army helmet over long hair', { ...base, hairStyle: 'long', helmet: 'army' }, helmet],
  ['army helmet over a cap', { ...base, hairStyle: 'cap', helmet: 'army' }, helmet],
  ...(['wolfclaw', 'eyeblast', 'billionaire'] as const).map((suit): [string, PersonLook, Hem] => [suit, { ...base, suit }, cowl]),
];

const rgb = (c: Color) => [(c >> 16) & 255, (c >> 8) & 255, c & 255].join();

/** Ray from `o` along unit `d`: the nearest hit past `from` among the triangles `keep` accepts, or Infinity. */
function nearest(o: Vec3, d: Vec3, from: number, p: number[], keep: (t: number) => boolean) {
  let best = Infinity;
  for (let t = 0; t < p.length / 9; t++) {
    if (!keep(t)) continue;
    const v = t * 9;
    const e1 = [p[v + 3] - p[v], p[v + 4] - p[v + 1], p[v + 5] - p[v + 2]];
    const e2 = [p[v + 6] - p[v], p[v + 7] - p[v + 1], p[v + 8] - p[v + 2]];
    const h = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
    const det = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2];
    if (Math.abs(det) < 1e-12) continue;
    const s = [o[0] - p[v], o[1] - p[v + 1], o[2] - p[v + 2]];
    const u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / det;
    if (u < 0 || u > 1) continue;
    const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
    const w = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det;
    if (w < 0 || u + w > 1) continue;
    const at = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det;
    if (at > from && at < best) best = at;
  }
  return best;
}

/**
 * The bare points (skin or hair, triangle corners and middles) above the hem that no gear hides:
 * for each, a ray out from the middle of the head through it must reach a piece of gear beyond it.
 */
function showing(look: PersonLook, hem: Hem, margin = 0.06) {
  const b = measureBody(look.suit ? { ...look, height: suitHeights[look.suit], hairStyle: 'bald' } : look);
  const { mesh } = personModel(look).parts.head;
  const p = mesh.positions,
    c = mesh.colors;
  // Skin, the ears' shade of it, and hair.
  const bare = new Set([look.skin, shade(look.skin, -0.06), look.hair, shade(look.hair, -0.08)].map(rgb));
  const colorOf = (v: number) => [c[v * 4], c[v * 4 + 1], c[v * 4 + 2]].join();
  const isBare = (t: number) => [0, 1, 2].every((k) => bare.has(colorOf(t * 3 + k)));
  const middle: Vec3 = [0, b.cy, b.rz * 0.06];
  const faults: string[] = [];
  for (let t = 0; t < p.length / 9; t++) {
    if (!isBare(t)) continue;
    const corners = [0, 1, 2].map((k) => [p[t * 9 + k * 3], p[t * 9 + k * 3 + 1], p[t * 9 + k * 3 + 2]] as Vec3);
    const centre = corners.reduce((a, q) => [a[0] + q[0] / 3, a[1] + q[1] / 3, a[2] + q[2] / 3] as Vec3, [0, 0, 0] as Vec3);
    for (const q of [...corners, centre]) {
      const u = (q[1] - b.chin) / b.face;
      const frontness = -(q[2] - middle[2]) / Math.hypot(q[0], q[2] - middle[2]);
      const hairline = frontness > 0 ? hem.side + (hem.front - hem.side) * frontness : hem.side + (hem.nape - hem.side) * -frontness;
      if (u < hairline + margin) continue;
      const off: Vec3 = [q[0] - middle[0], q[1] - middle[1], q[2] - middle[2]];
      const reach = Math.hypot(...off);
      const d: Vec3 = [off[0] / reach, off[1] / reach, off[2] / reach];
      if (nearest(middle, d, reach + 1e-4, p, (k) => !isBare(k)) === Infinity) faults.push(`u ${u.toFixed(2)} front ${frontness.toFixed(2)}`);
    }
  }
  return faults;
}

describe('headgear covers the head', () => {
  for (const [name, look, hem] of cases)
    it(`leaves no skin or hair poking through: ${name}`, () => {
      const faults = showing(look, hem);
      expect(faults.slice(0, 8), `${faults.length} bare points`).toEqual([]);
    });
});

describe("the heroes' cowls", () => {
  for (const suit of ['wolfclaw', 'eyeblast', 'billionaire'] as const)
    it(`cover the neck too: ${suit}`, () => {
      const { shell } = personModel({ ...base, suit });
      const c = shell.mesh.colors;
      let bare = 0;
      for (let v = 0; v < c.length / 4; v++) if ([c[v * 4], c[v * 4 + 1], c[v * 4 + 2]].join() === rgb(base.skin)) bare++;
      expect(bare).toBe(0);
    });
});
