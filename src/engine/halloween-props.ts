// Draws Halloween night's props (specs/52-autumn.md#r4--halloween-night, "The models, remade"):
// every decorated house's jack-o'-lanterns, inflatables, skeletons, gravestones, cobwebs and
// porch lights near you, each kind of prop one instanced draw however many houses have it, and
// the Depot Plaza display. From dusk the lanterns' faces and the string lights glow, the candles
// flicker in their halos and pools of light, and the inflatables sway in the wind.
import { BoundingBox, BUFFER_DYNAMIC, type AppBase, Entity, type Material, Mat4, type Mesh, MeshInstance, Quat, Vec3, VertexBuffer, VertexFormat } from 'playcanvas';
import { bulbGlowMaterial, glowMaterial, lowPolyMaterial, poolMaterial, toMesh } from './meshes';
import { depotHarvestModel, halloweenPropMeshes } from '../world/models/halloween-props';
import { housePropPlacements, type PropPlacement } from '../gameplay/halloween-decor';
import type { DecoratedHouse } from '../gameplay/halloween';
import type { MillValley } from '../world/map';
import type { MeshData } from '../world/lowpoly';

/** How far away each kind of prop is drawn, m: small ones go first. */
const reach: Record<string, number> = { jack: 150, inflatable: 150, lights: 150, skeleton: 95, grave: 85, web: 50 };

/** One instanced mesh: a buffer of matrices that grows as it needs to. */
class Instances {
  readonly instance: MeshInstance;
  private buffer: VertexBuffer;
  private data: Float32Array;
  private capacity = 16;
  count = 0;

  constructor(
    private readonly app: AppBase,
    mesh: Mesh,
    material: Material,
  ) {
    this.instance = new MeshInstance(mesh, material);
    this.data = new Float32Array(this.capacity * 16);
    this.buffer = this.makeBuffer();
    this.instance.setInstancing(this.buffer, true);
    this.instance.instancingCount = 0;
  }

  private makeBuffer() {
    return new VertexBuffer(this.app.graphicsDevice, VertexFormat.getDefaultInstancingFormat(this.app.graphicsDevice), this.capacity, { usage: BUFFER_DYNAMIC });
  }

  push(m: Mat4) {
    if (this.count >= this.capacity) {
      this.capacity *= 2;
      const grown = new Float32Array(this.capacity * 16);
      grown.set(this.data);
      this.data = grown;
      this.buffer.destroy();
      this.buffer = this.makeBuffer();
      this.instance.setInstancing(this.buffer, true);
    }
    this.data.set(m.data, this.count * 16);
    this.count++;
  }

  /** Uploads what was pushed since the last `clear`. */
  flush() {
    if (this.count) this.buffer.setData(this.data);
    this.instance.instancingCount = this.count;
    this.instance.visible = this.count > 0;
  }

  clear() {
    this.count = 0;
  }

  destroy() {
    this.buffer.destroy();
  }
}

/** A kind of prop: its body, and its lit parts (a glow, candle halos, a pool of light). */
interface Kind {
  entity: Entity;
  body: Instances;
  glow?: Instances;
  halo?: Instances;
  pool?: Instances;
  /** The placements drawn, and the houses they're at. */
  shown: PropPlacement[];
  ids: number[];
  /** Candles flicker; string lights don't. */
  flickers: boolean;
}

const q = new Quat(),
  tilt = new Quat(),
  m4 = new Mat4(),
  v3 = new Vec3(),
  s3 = new Vec3();
const Y = new Vec3(0, 1, 0);

export class HalloweenProps {
  private readonly root = new Entity('Halloween props');
  private readonly kinds = new Map<string, Kind>();
  private readonly meshes = new Map<string, Mesh>();
  private readonly placed = new Map<number, PropPlacement[]>();
  private stamp = '';
  private depot: { body: Entity; glow: Entity; halos: Entity } | null = null;

  constructor(
    private readonly app: AppBase,
    parent: Entity,
    private readonly world: MillValley,
  ) {
    parent.addChild(this.root);
  }

  private mesh(key: string, data: MeshData) {
    let mesh = this.meshes.get(key);
    if (!mesh) {
      mesh = toMesh(this.app.graphicsDevice, data);
      mesh.incRefCount();
      this.meshes.set(key, mesh);
    }
    return mesh;
  }

  private kind(key: string): Kind {
    let k = this.kinds.get(key);
    if (k) return k;
    const meshes = halloweenPropMeshes(key);
    const entity = new Entity(`Halloween ${key}`);
    const body = new Instances(this.app, this.mesh(key, meshes.body), lowPolyMaterial());
    const glow = meshes.glow ? new Instances(this.app, this.mesh(`${key} glow`, meshes.glow), glowMaterial()) : undefined;
    // The lanterns' halos and pools are shared by all four faces, but drawn with each.
    const halo = meshes.halo ? new Instances(this.app, this.mesh(`${key.split('-')[0]} halo`, meshes.halo), bulbGlowMaterial()) : undefined;
    const pool = meshes.pool ? new Instances(this.app, this.mesh(`${key.split('-')[0]} pool`, meshes.pool), poolMaterial()) : undefined;
    entity.addComponent('render', {
      meshInstances: [body, glow, halo, pool].filter((p): p is Instances => !!p).map((p) => p.instance),
      castShadows: false,
      receiveShadows: true,
    });
    this.root.addChild(entity);
    k = { entity, body, glow, halo, pool, shown: [], ids: [], flickers: key.startsWith('jack') };
    this.kinds.set(key, k);
    return k;
  }

  /** The Depot Plaza display, built the first time it's needed, at the plaza turned to face the street. */
  private ensureDepot(at: { x: number; z: number; yaw: number }) {
    if (this.depot) return this.depot;
    const model = depotHarvestModel();
    const y = this.world.terrain.heightAt(at.x, at.z);
    const part = (name: string, data: MeshData, material: Material, shadows: boolean) => {
      const e = new Entity(name);
      e.addComponent('render', { meshInstances: [new MeshInstance(toMesh(this.app.graphicsDevice, data), material)], castShadows: shadows, receiveShadows: true });
      e.setPosition(at.x, y, at.z);
      e.setEulerAngles(0, (at.yaw * 180) / Math.PI, 0);
      this.root.addChild(e);
      return e;
    };
    this.depot = {
      body: part('Depot Plaza harvest', model.body, lowPolyMaterial(), true),
      glow: part('Depot Plaza lights', model.glow, glowMaterial(), false),
      halos: part('Depot Plaza glow', model.halos, bulbGlowMaterial(), false),
    };
    return this.depot;
  }

  /**
   * Draws the props of the houses near `camera` (smashed ones' are down until the next
   * evening), lit from dusk (`lit`), swaying with `wind` (0-1).
   */
  update(time: number, lit: boolean, wind: number, camera: { x: number; z: number }, houses: readonly DecoratedHouse[], depot: { x: number; z: number; yaw: number }) {
    const d = this.ensureDepot(depot);
    d.glow.enabled = d.halos.enabled = lit;

    // Which props to draw: rebuilt when you've moved 8 m, a house is smashed, or the lights switch.
    const qx = Math.round(camera.x / 8),
      qz = Math.round(camera.z / 8);
    const near = houses.filter((h) => !h.smashed && Math.hypot(h.door.x - camera.x, h.door.z - camera.z) < reach.jack + 10);
    const stamp = `${qx},${qz}|${lit ? 1 : 0}|${near.map((h) => h.id).join(',')}`;
    if (stamp !== this.stamp) {
      this.stamp = stamp;
      for (const k of this.kinds.values()) {
        k.shown = [];
        k.ids = [];
      }
      for (const h of near) {
        let props = this.placed.get(h.id);
        if (!props) this.placed.set(h.id, (props = housePropPlacements(this.world, h)));
        for (const p of props) {
          if (Math.hypot(p.x - camera.x, p.z - camera.z) > reach[p.key.split('-')[0]]) continue;
          const k = this.kind(p.key);
          k.shown.push(p);
          k.ids.push(h.id);
        }
      }
      for (const k of this.kinds.values()) {
        k.body.clear();
        k.glow?.clear();
        if (!k.shown.length) {
          k.body.flush();
          k.glow?.flush();
          k.halo?.clear();
          k.halo?.flush();
          k.pool?.clear();
          k.pool?.flush();
          continue;
        }
        let x0 = Infinity,
          x1 = -Infinity,
          y0 = Infinity,
          y1 = -Infinity,
          z0 = Infinity,
          z1 = -Infinity;
        for (const p of k.shown) {
          x0 = Math.min(x0, p.x);
          x1 = Math.max(x1, p.x);
          y0 = Math.min(y0, p.y);
          y1 = Math.max(y1, p.y);
          z0 = Math.min(z0, p.z);
          z1 = Math.max(z1, p.z);
          if (p.sway) continue;
          this.matrix(p, 0, 0, 1);
          k.body.push(m4);
          if (lit && k.glow) k.glow.push(m4);
        }
        // The set is culled whole by the box round it.
        k.entity.render!.customAabb = new BoundingBox(new Vec3((x0 + x1) / 2, (y0 + y1) / 2 + 1.5, (z0 + z1) / 2), new Vec3((x1 - x0) / 2 + 4, (y1 - y0) / 2 + 3, (z1 - z0) / 2 + 4));
        if (!k.shown[0].sway) {
          k.body.flush();
          k.glow?.flush();
        }
      }
    }

    // Every frame: the inflatables sway (leaning harder in a strong wind), and the candles flicker.
    for (const k of this.kinds.values()) {
      if (!k.shown.length) continue;
      if (k.shown[0].sway) {
        k.body.clear();
        k.shown.forEach((p, i) => {
          const sway = Math.sin(time * 2.1 + k.ids[i]) * (4 + wind * 16);
          this.matrix(p, sway * 0.5, sway, 1);
          k.body.push(m4);
        });
        k.body.flush();
      }
      if (k.halo || k.pool) {
        k.halo?.clear();
        k.pool?.clear();
        if (lit)
          k.shown.forEach((p, i) => {
            const phase = k.ids[i] * 1.7 + i * 2.3;
            const flicker = k.flickers ? 1 + 0.1 * Math.sin(time * 11 + phase) + 0.06 * Math.sin(time * 23.7 + phase * 2) + 0.04 * Math.sin(time * 5.3 + phase) : 1;
            this.matrix(p, 0, 0, flicker);
            k.halo?.push(m4);
            this.matrix(p, 0, 0, 0.94 + (flicker - 1) * 0.5);
            k.pool?.push(m4);
          });
        k.halo?.flush();
        k.pool?.flush();
      }
    }
  }

  /** A placement's matrix into `m4`, leaning by `lean` and `swing` degrees more, scaled by `grow`. */
  private matrix(p: PropPlacement, lean: number, swing: number, grow: number) {
    q.setFromAxisAngle(Y, (p.yaw * 180) / Math.PI);
    tilt.setFromEulerAngles((p.tilt * 180) / Math.PI + lean, 0, (p.roll * 180) / Math.PI + swing);
    q.mul(tilt);
    const s = p.scale * grow;
    m4.setTRS(v3.set(p.x, p.y, p.z), q, s3.set(s, s, s));
  }

  set enabled(on: boolean) {
    this.root.enabled = on;
  }

  destroy() {
    for (const k of this.kinds.values()) {
      for (const part of [k.body, k.glow, k.halo, k.pool]) part?.destroy();
      k.entity.destroy();
    }
    this.kinds.clear();
    for (const mesh of this.meshes.values()) mesh.decRefCount();
    this.meshes.clear();
    this.root.destroy();
  }
}
