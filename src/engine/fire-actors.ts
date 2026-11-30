// Draws the fires burning in town (specs/42-jobs.md#fires): flames licking up from each patch,
// thinner as its heat drops, and a column of dark smoke above it.
import type { AppBase } from 'playcanvas';
import type { Fires } from '../gameplay/fires';
import { V3 } from '../physics/math';
import { Smoke } from './actors';

export class FireRenderer {
  private patches = new Map<number, { flames: Smoke; smoke: Smoke }>();

  constructor(
    private readonly app: AppBase,
    private readonly fires: Fires,
  ) {}

  update(dt: number, camera: { x: number; z: number }) {
    const still = new V3(0, 0, 0);
    const live = new Set<number>();
    for (const p of this.fires.burning) {
      if (Math.hypot(p.x - camera.x, p.z - camera.z) > 900) continue;
      live.add(p.id);
      let a = this.patches.get(p.id);
      if (!a) this.patches.set(p.id, (a = { flames: new Smoke(this.app), smoke: new Smoke(this.app) }));
      // A cooling patch flickers: flames only part of the time, smoke thinning to steam.
      // eslint-disable-next-line no-restricted-properties -- a cooling fire's flicker
      const flaming = Math.random() < 0.35 + 0.65 * (p.heat / 100);
      a.flames.update(dt, flaming ? 'fire' : null, new V3(p.x, p.y + 0.2, p.z), still);
      a.smoke.update(dt, p.heat > 30 ? 'smoke' : 'steam', new V3(p.x, p.y + 1.2, p.z), still);
    }
    for (const [id, a] of this.patches)
      if (!live.has(id)) {
        a.flames.destroy();
        a.smoke.destroy();
        this.patches.delete(id);
      }
  }

  /** Patches being drawn, for checking in the browser. */
  get drawn() {
    return this.patches.size;
  }
}
