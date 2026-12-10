// Draws the fires burning in town (specs/42-jobs.md#fires): flames licking up from each patch,
// thinner as its heat drops, and a column of dark smoke above it.
import type { AppBase, Entity } from 'playcanvas';
import type { Fires } from '../gameplay/fires';
import type { WildCell } from '../gameplay/wildfire';
import { V3 } from '../physics/math';
import { MeshData } from '../world/lowpoly';
import { Smoke } from './actors';
import { meshEntity } from './meshes';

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

/** How big a burned patch's blackened ground is across, m, and how far over the ground it's drawn. */
const scorch = { radius: 5, lift: 0.06 };

/**
 * The ground a wildfire has burned, blackened (specs/42-jobs.md#wildfires): a ragged charcoal
 * disc draped on the slope under each burned patch, built again whenever more has burned.
 */
export class ScorchRenderer {
  private entity: Entity | null = null;
  private key = '';

  constructor(
    private readonly app: AppBase,
    private readonly cells: () => readonly WildCell[] | null,
    private readonly height: (x: number, z: number) => number,
  ) {}

  /**
   * Once a wildfire's over, its burned ground stays black until the next one burns; ground the
   * tanker's retardant coated shows red (specs/27-cargo-plane.md#retardant).
   */
  update() {
    const cells = this.cells();
    if (!cells) return;
    const burned = cells.filter((c) => c.state === 'burned' || c.state === 'coated');
    const coated = burned.reduce((n, c) => n + (c.state === 'coated' ? 1 : 0), 0);
    const key = burned.length ? `${burned[0].x},${burned[0].z}:${burned.length - coated}:${coated}` : '';
    if (key === this.key) return;
    this.key = key;
    this.entity?.destroy();
    this.entity = null;
    if (!burned.length) return;
    // Around the first patch, so the numbers stay small.
    const o = burned[0];
    const m = new MeshData();
    for (const c of burned) {
      const ring: [number, number, number][] = [];
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2 + c.i * 0.7 + c.j * 1.3;
        const r = scorch.radius * (0.8 + 0.25 * Math.sin(c.i * 3.1 + c.j * 1.7 + k * 2.3));
        const x = c.x + Math.cos(a) * r,
          z = c.z + Math.sin(a) * r;
        ring.push([x - o.x, this.height(x, z) + scorch.lift, z - o.z]);
      }
      // Turning the other way round faces it up; a few depth layers keep it over the ground.
      const odd = (c.i + c.j) % 2;
      m.polygon(ring.reverse(), c.state === 'coated' ? (odd ? 0xb03a3c : 0xa03234) : odd ? 0x2a2622 : 0x1f1c1a, 2);
    }
    const e = meshEntity(this.app.graphicsDevice, 'scorch', m, { castShadows: false });
    e.setPosition(o.x, 0, o.z);
    this.app.root.addChild(e);
    this.entity = e;
  }

  /** Patches drawn blackened, for checking in the browser. */
  get drawn() {
    return this.key ? Number(this.key.split(':')[1]) : 0;
  }

  /** Patches drawn red with retardant, for checking in the browser. */
  get coated() {
    return this.key ? Number(this.key.split(':')[2]) : 0;
  }
}
