// Fires to put out (specs/42-jobs.md#fires): patches of burning brush, each with its heat from
// 0 to 100. Water from the fire engine's cannon knocks the heat down where it lands; a patch
// left alone creeps back up, and one doused to nothing is out.
import type { V3 } from '../physics/math';

export const fireRules = {
  /** Heat a full stream of water takes off a patch per second, at its middle. */
  douse: 60,
  /** Heat a patch regains per second while it's left alone. */
  regrow: 3,
  /** How far apart the patches of one fire are, m. */
  spread: 6,
};

export interface FirePatch {
  id: number;
  x: number;
  y: number;
  z: number;
  /** 0–100: 100 is roaring, 0 is out. */
  heat: number;
  /** How far across its flames spread, m: a wildfire's patch is a stretch of hillside. Unset, a small fire's. */
  spread?: number;
  /** How many times the usual size its flames and smoke are drawn. */
  size?: number;
}

export class Fires {
  burning: FirePatch[] = [];
  /** Patches put out so far. */
  out = 0;
  private next = 0;
  private wet = new Set<number>();

  /** A fire of `patches` patches around (x, z), on the ground at `y`. */
  ignite(x: number, y: number, z: number, patches: number) {
    const made: FirePatch[] = [];
    for (let i = 0; i < patches; i++) {
      const a = (i / Math.max(1, patches - 1)) * Math.PI * 2;
      const r = i === 0 ? 0 : fireRules.spread;
      const p = { id: this.next++, x: x + Math.cos(a) * r, y, z: z + Math.sin(a) * r, heat: 100 };
      this.burning.push(p);
      made.push(p);
    }
    return made;
  }

  /** Water landing at `at` over `radius` m for `seconds`: patches within it cool, fastest at the middle. */
  douse(at: V3, radius: number, seconds: number) {
    for (const p of this.burning) {
      const d = Math.hypot(p.x - at.x, p.z - at.z);
      if (d > radius) continue;
      p.heat -= fireRules.douse * seconds * (1 - 0.5 * (d / radius));
      this.wet.add(p.id);
    }
    const before = this.burning.length;
    this.burning = this.burning.filter((p) => p.heat > 0);
    this.out += before - this.burning.length;
  }

  /** Patches not doused this step creep back up. */
  step(dt: number) {
    for (const p of this.burning) if (!this.wet.has(p.id)) p.heat = Math.min(100, p.heat + fireRules.regrow * dt);
    this.wet.clear();
  }

  /** Patches within `radius` of (x, z). */
  near(x: number, z: number, radius: number) {
    return this.burning.filter((p) => Math.hypot(p.x - x, p.z - z) <= radius);
  }

  clear() {
    this.burning = [];
  }
}
