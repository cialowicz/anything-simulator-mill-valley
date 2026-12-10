// Suit colors (specs/56-suit-station.md#each-heros-paints): each hero's three paints, Classic or
// one of the shared colors, repaint only their own parts of the suit.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { personModel, type PersonLook, type PersonModel } from '../../src/world/models';
import { capeWingsModel, suitPaintColors, suitPaintChoices, suitPaintLabels, suitPaintNames, suitClassicPaints, suitPaints } from '../../src/world/models/suits';
import { heroIds, type HeroId } from '../../src/gameplay/heroes';
import { defaultHero } from '../../src/gameplay/character';
import type { MeshData } from '../../src/world/lowpoly';

const look = (suit: HeroId, paint?: string): PersonLook => ({ ...defaultHero.look, suit, ...(paint ? { paint } : {}) });

/**
 * Each hero's model, parts and skinned body, as it was before suit colors (fingerprinted on
 * 2026-12-09; rounded to 0.01 mm the same day, from models that still matched exactly).
 */
const before: Record<HeroId | 'wings', string> = {
  webshot: 'f3ec2c6ea47e7b54',
  wolfclaw: '55fa4d3461c081c5',
  eyeblast: 'f6ff737d127346c3',
  steelsuit: '08544f34ee588697',
  billionaire: '4e21b8e5e69c5460',
  hangreen: '0c7636c30f0f29c8',
  wings: 'e26ab9452dfc5d62',
};

/**
 * Coordinates to the hundredth of a millimeter. Math.sin, Math.hypot and the like can differ in
 * the last bit between x64 (CI) and arm64 (a Mac), so exact doubles don't fingerprint the same
 * everywhere; anything a suit change moves, moves far more than this.
 */
const at = (xs: ArrayLike<number>) => JSON.stringify(Array.from(xs, (x) => Math.round(x * 1e5)));

function fingerprint(m: PersonModel) {
  const h = createHash('sha256');
  for (const [k, p] of Object.entries(m.parts)) h.update(k + at(p.mesh.positions) + JSON.stringify(p.mesh.colors) + at(p.pivot));
  h.update(at(m.shell.mesh.positions) + JSON.stringify(m.shell.mesh.colors));
  return h.digest('hex').slice(0, 16);
}

const meshFingerprint = (m: MeshData) =>
  createHash('sha256')
    .update(at(m.positions) + JSON.stringify(m.colors))
    .digest('hex')
    .slice(0, 16);

/** Every vertex color of a model, its parts and its skinned body, as [r, g, b]. */
function colorsOf(m: PersonModel) {
  const out: number[][] = [];
  for (const mesh of [...Object.values(m.parts).map((p) => p.mesh), m.shell.mesh]) for (let i = 0; i < mesh.colors.length; i += 4) out.push([mesh.colors[i], mesh.colors[i + 1], mesh.colors[i + 2]]);
  return out;
}

const rgb = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];

/**
 * Whether some vertex wears `color` or a shade of it (its light-to-dark gradient, a darker
 * cuff): the same color scaled by 0.7–1.12, within a step or two of rounding.
 */
function wears(colors: number[][], color: number) {
  const c = rgb(color);
  const cc = c[0] * c[0] + c[1] * c[1] + c[2] * c[2];
  return colors.some((v) => {
    const f = (v[0] * c[0] + v[1] * c[1] + v[2] * c[2]) / cc;
    return f >= 0.7 && f <= 1.12 && v.every((x, k) => Math.abs(x - c[k] * f) <= 3);
  });
}

/** How far apart two colors' hues and brightness are: 0 the same, larger further. */
const apart = (a: number, b: number) => Math.max(...rgb(a).map((x, k) => Math.abs(x - rgb(b)[k])));

describe('suit colors', () => {
  it('offers Classic and 14 shared colors, three named paints a hero; Chrome and Neon once earned (specs/57-rescues.md#rewards)', () => {
    expect(suitPaintChoices(false)).toEqual(['classic', 'red', 'orange', 'gold', 'yellow', 'lime', 'green', 'teal', 'sky', 'blue', 'navy', 'purple', 'pink', 'white', 'black']);
    expect(suitPaintNames).toEqual([...suitPaintChoices(false), 'chrome', 'neon']);
    for (const id of heroIds) expect(suitPaintLabels[id]).toHaveLength(3);
    expect(suitPaintLabels.steelsuit).toEqual(['Armor', 'Plating', 'Glow']);
    expect(suitPaintLabels.hangreen).toEqual(['Skin', 'Shorts', 'Hair']);
  });

  it('reads a look’s paints, Classic for anything it doesn’t know', () => {
    expect(suitPaints({})).toEqual([null, null, null]);
    expect(suitPaints({ paint: 'red,navy,classic' })).toEqual([suitPaintColors.red, suitPaintColors.navy, null]);
    expect(suitPaints({ paint: 'plaid,blue,classic' })).toEqual([null, suitPaintColors.blue, null]);
    expect(suitPaints({ paint: 'red,blue' })).toEqual([null, null, null]);
    expect(suitPaints({ paint: 'blue,blue,blue,blue' })).toEqual([null, null, null]);
  });

  it('leaves every hero in Classic exactly as he was, vertex for vertex', () => {
    for (const id of heroIds) {
      expect(fingerprint(personModel(look(id))), id).toBe(before[id]);
      expect(fingerprint(personModel(look(id, 'classic,classic,classic'))), id).toBe(before[id]);
    }
    expect(meshFingerprint(capeWingsModel(1.88))).toBe(before.wings);
    expect(meshFingerprint(capeWingsModel(1.88, null))).toBe(before.wings);
  });

  it('repaints each paint’s parts and nothing else, for every hero and color', () => {
    for (const id of heroIds) {
      const classic = suitClassicPaints[id];
      for (let k = 0; k < 3; k++)
        for (const name of suitPaintNames.slice(1)) {
          const names = ['classic', 'classic', 'classic'];
          names[k] = name;
          const paint = names.join(',');
          const model = personModel(look(id, paint));
          const again = personModel(look(id, paint));
          const where = `${id} ${suitPaintLabels[id][k]} ${name}`;
          expect(fingerprint(model), where).toBe(fingerprint(again));
          expect(model.height, where).toBe(personModel(look(id)).height);
          const colors = colorsOf(model);
          const color = suitPaintColors[name as keyof typeof suitPaintColors];
          expect(wears(colors, color), `${where}: wears it`).toBe(true);
          // The classic color is gone (when it's a color of its own, not near the new one or black).
          if (apart(color, classic[k]) > 60 && Math.max(...rgb(classic[k])) > 60) expect(wears(colors, classic[k]), `${where}: classic gone`).toBe(false);
          // The other two paints keep their classic colors.
          for (let o = 0; o < 3; o++) if (o !== k && apart(color, classic[o]) > 60) expect(wears(colors, classic[o]), `${where}: keeps ${suitPaintLabels[id][o]}`).toBe(true);
        }
    }
  });

  it('spreads the Billionaire’s gliding wings in his Cowl & cape paint', () => {
    const wings = capeWingsModel(1.88, suitPaintColors.purple);
    const colors: number[][] = [];
    for (let i = 0; i < wings.colors.length; i += 4) colors.push([wings.colors[i], wings.colors[i + 1], wings.colors[i + 2]]);
    expect(wears(colors, suitPaintColors.purple)).toBe(true);
  });
});
