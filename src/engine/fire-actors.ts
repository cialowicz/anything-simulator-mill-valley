// Draws the fires burning in town (specs/42-jobs.md#fires): flames licking up from each patch,
// thinner as its heat drops, and a column of dark smoke above it.
import { BoundingBox, Color, Entity, Mat4, Quat, StandardMaterial, Vec3, type AppBase } from 'playcanvas';
import type { Fires } from '../gameplay/fires';
import { plumeAt, plumeThin, type WildCell, type plumeOf } from '../gameplay/wildfire';
import { V3 } from '../physics/math';
import { MeshData } from '../world/lowpoly';
import { PuffCloud, Smoke } from './actors';
import { Instances } from './instances';
import { meshEntity, toMesh } from './meshes';
import { cloudFogPS } from './fog-layer';
import { plumeSoftPS, puffBlob, soften } from './soft';

/** How far off a patch's fire is drawn, m, and how much bigger a wildfire's puffs are. */
const fireLook = { reach: 900, wildReach: 2500, wildFlames: 6, wildSmoke: 5 };

export class FireRenderer {
  private patches = new Map<number, { flames: Smoke; smoke: Smoke }>();
  /** Every patch's puffs, drawn together. */
  private readonly cloud: PuffCloud;

  constructor(
    private readonly app: AppBase,
    private readonly fires: Fires,
  ) {
    this.cloud = new PuffCloud(app);
  }

  /** `slant`: how the wind leans a wildfire's smoke (see `smokeSlant`). */
  update(dt: number, camera: { x: number; z: number }, slant: { x: number; z: number }) {
    const still = new V3(0, 0, 0);
    const cloud = this.cloud;
    cloud.clear();
    const live = new Set<number>();
    for (const p of this.fires.burning) {
      // A wildfire's patches are drawn farther off, and bigger (specs/42-jobs.md#wildfires).
      if (Math.hypot(p.x - camera.x, p.z - camera.z) > (p.spread ? fireLook.wildReach : fireLook.reach)) continue;
      live.add(p.id);
      let a = this.patches.get(p.id);
      const look = p.spread ? { scale: fireLook.wildFlames * (p.size ?? 1), spread: p.spread, cloud } : { cloud };
      if (!a) this.patches.set(p.id, (a = { flames: new Smoke(this.app, look), smoke: new Smoke(this.app, p.spread ? { scale: fireLook.wildSmoke * (p.size ?? 1), spread: p.spread / 2, cloud } : { cloud }) }));
      // A cooling patch flickers: flames only part of the time, smoke thinning to steam.
      // eslint-disable-next-line no-restricted-properties -- a cooling fire's flicker
      const flaming = Math.random() < 0.35 + 0.65 * (p.heat / 100);
      a.flames.update(dt, flaming ? 'fire' : null, new V3(p.x, p.y + 0.2, p.z), still);
      a.smoke.update(dt, p.heat > 30 ? 'smoke' : 'steam', new V3(p.x, p.y + 1.2, p.z), still, p.spread ? slant : undefined);
    }
    for (const [id, a] of this.patches)
      if (!live.has(id)) {
        a.flames.destroy();
        a.smoke.destroy();
        this.patches.delete(id);
      }
    cloud.flush();
  }

  /** Patches being drawn, for checking in the browser. */
  get drawn() {
    return this.patches.size;
  }

  /** Their puffs, and in how many draws. */
  get puffs() {
    return this.cloud.drawn;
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
  /** The burned patches as last drawn. */
  patches: readonly WildCell[] = [];

  constructor(
    private readonly app: AppBase,
    private readonly cells: () => readonly WildCell[] | null,
    private readonly height: (x: number, z: number) => number,
  ) {}

  /**
   * Once a wildfire's over, its burned ground stays black until the next one burns; ground the
   * tanker's retardant coated shows red (specs/27-cargo-plane.md#retardant). True when what's burned has changed.
   */
  update() {
    const cells = this.cells();
    if (!cells) return false;
    const burned = cells.filter((c) => c.state === 'burned' || c.state === 'coated');
    const coated = burned.reduce((n, c) => n + (c.state === 'coated' ? 1 : 0), 0);
    const key = burned.length ? `${burned[0].x},${burned[0].z}:${burned.length - coated}:${coated}` : '';
    if (key === this.key) return false;
    this.key = key;
    this.patches = burned;
    this.entity?.destroy();
    this.entity = null;
    if (!burned.length) return true;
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
    return true;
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

/** How the smoke column is drawn: puffs in it, seconds for one to rise its height, seconds to swing round to a new wind, and its colors foot to top. */
const plumeLook = { puffs: 28, rise: 90, swing: 15, dark: 0x4a4541, pale: 0xb4ab9e, paleFrom: 0.4 };

/**
 * A wildfire's column of smoke (specs/42-jobs.md#wildfires): big puffs rising up a column over
 * what's burning, dark at its foot and paler higher up, the top carried downwind. Drawn at any
 * distance and never more than a third lost in the haze, so it's seen from miles off.
 */
export class PlumeRenderer {
  /** Its puffs, in a draw each for the dark ones and the pale: there can be six columns at once. */
  private draws: { dark: Instances; pale: Instances; entity: Entity } | null = null;
  private readonly dark: StandardMaterial;
  private readonly pale: StandardMaterial;
  private readonly box = new BoundingBox();
  private readonly one = new BoundingBox();
  private readonly m = new Mat4();
  private time = 0;
  private shown: ReturnType<typeof plumeOf> = null;

  constructor(
    private readonly app: AppBase,
    private readonly plume: () => ReturnType<typeof plumeOf>,
    private readonly height: (x: number, z: number) => number,
  ) {
    const material = (color: number) => {
      const m = new StandardMaterial();
      m.diffuse = new Color(((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255);
      // Its shaded side never goes black: smoke glows a little with the light through it.
      m.emissive = m.diffuse.clone().mulScalar(0.25);
      m.getShaderChunks('glsl').set('fogPS', cloudFogPS);
      m.setParameter('uFogReach', 1);
      return soften(m, plumeSoftPS);
    };
    this.dark = material(plumeLook.dark);
    this.pale = material(plumeLook.pale);
  }

  /** `haze`: how many times the fog's distances it fogs out over, for a column that far from `eye` (see `plumeHaze`). */
  update(dt: number, eye: { x: number; y: number; z: number }, haze: (distance: number) => number) {
    const now = this.plume();
    // As the wind shifts it swings over to its new lean.
    const was = this.shown?.lean;
    const ease = was ? 1 - Math.exp(-dt / plumeLook.swing) : 1;
    const p = now && was ? { ...now, lean: { x: was.x + (now.lean.x - was.x) * ease, z: was.z + (now.lean.z - was.z) * ease } } : now;
    this.shown = p;
    if (!p) {
      if (this.draws) this.draws.entity.enabled = false;
      return;
    }
    this.time += dt;
    // Out to its top's far side, so none of it's lost past half.
    const foot = this.height(p.x, p.z);
    const off = Math.hypot(p.x - eye.x, p.z - eye.z);
    const top = plumeAt(p, 1);
    const far = Math.hypot(p.x - eye.x, p.z - eye.z) + Math.hypot(top.x, top.z) + Math.abs(foot + top.y - eye.y) + p.height * 0.3;
    // How hard the wind's bending it over, 0–1: its top puffs lie out flat as it does.
    const bent = Math.min(1, Math.hypot(top.x, top.z) / p.height);
    const reach = haze(far);
    for (const m of [this.dark, this.pale]) m.setParameter('uFogReach', reach);
    const L = plumeLook;
    if (!this.draws) {
      const mesh = toMesh(this.app.graphicsDevice, puffBlob(0xffffff, 6));
      const entity = new Entity('Plume');
      this.draws = { dark: new Instances(this.app, mesh, this.dark), pale: new Instances(this.app, mesh, this.pale), entity };
      entity.addComponent('render', { meshInstances: [this.draws.dark.instance, this.draws.pale.instance], castShadows: false, receiveShadows: false });
      this.app.root.addChild(entity);
    }
    const { dark, pale, entity } = this.draws;
    entity.enabled = true;
    dark.clear();
    pale.clear();
    for (let i = 0; i < L.puffs; i++) {
      // Each puff climbs the column and starts again at the foot, a sixteenth behind the next.
      const t = (i / L.puffs + this.time / L.rise) % 1;
      // Climbing at first, then carried over and out level by the stronger wind aloft.
      const at = plumeAt(p, t);
      const thin = plumeThin(off, at.y);
      const wobble = p.height * 0.04 * thin;
      const where = new Vec3(p.x + at.x + Math.sin(i * 2.7) * wobble, foot + 10 + at.y, p.z + at.z + Math.cos(i * 1.9) * wobble);
      // Wider as it rises, swelling in at the foot and thinning away at the top.
      const size = p.height * (0.12 + 0.3 * t) * Math.min(1, 0.4 + t * 10, (1 - t) * 5) * thin;
      const scale = new Vec3(size, size * 0.85 * (1 - 0.35 * bent * t), size);
      (t < L.paleFrom ? dark : pale).push(this.m.setTRS(where, Quat.IDENTITY, scale));
      this.one.center.copy(where);
      this.one.halfExtents.copy(scale);
      if (i) this.box.add(this.one);
      else this.box.copy(this.one);
    }
    // Culled whole, by the box round them all: by default it'd be one puff's, at the map's middle.
    entity.render!.customAabb = this.box;
    dark.flush();
    pale.flush();
  }

  /** The column drawn now, for checking in the browser. */
  get drawn() {
    return this.shown ? { x: this.shown.x, z: this.shown.z, height: this.shown.height, lean: this.shown.lean, puffs: plumeLook.puffs } : null;
  }
}
