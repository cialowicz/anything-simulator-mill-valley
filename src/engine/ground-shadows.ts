// Soft shadows on the ground under people, vehicles and animals where there's no shadow map
// (Low graphics, which iPads start on), drawn as one mesh (specs/35-graphics.md#ground-shadows).
import { type AppBase, type Entity, Mesh, PRIMITIVE_TRIANGLES } from 'playcanvas';
import type { MillValley } from '../world/map';
import { ShadowBuffer, shadowRules, type ShadowBlob } from '../world/ground-shadows';
import { groundShadowMaterial, meshEntity } from './meshes';

type At = { x: number; y: number; z: number; yaw: number };

/** Everything that might cast one this frame. */
export interface ShadowCasters {
  /** You on foot, out of the water. */
  walker: At | null;
  people: readonly (At & { child: boolean })[];
  cars: readonly (At & { length: number; width: number })[];
  /** Your vehicles and the town's that you can drive: their center, heading, size and how high it rides at rest. */
  vehicles: readonly (At & { length: number; width: number; rest: number })[];
  animals: readonly At[];
  monsters: readonly At[];
  horses: readonly At[];
  /** People who stand about on the ground: the story's people and the job givers. */
  standing: readonly { x: number; z: number; yaw?: number }[];
}

/** Rough footprints, m: length along the heading and width across it. */
const sizes: Record<'person' | 'child' | 'animal' | 'monster' | 'horse', [number, number]> = { person: [0.7, 0.55], child: [0.5, 0.4], animal: [1.2, 0.55], monster: [0.9, 0.7], horse: [2.4, 0.8] };

export class GroundShadows {
  private readonly buffer = new ShadowBuffer();
  private readonly mesh: Mesh;
  private readonly entity: Entity;
  /** Reused every frame: the blobs and how far each is from the camera. */
  private readonly blobs: (ShadowBlob & { d: number; onGround: boolean })[] = [];

  private readonly visible: ShadowBlob[] = [];

  constructor(
    app: AppBase,
    private readonly world: MillValley,
  ) {
    const b = this.buffer;
    this.mesh = new Mesh(app.graphicsDevice);
    this.mesh.setPositions(b.positions);
    this.mesh.setNormals(b.normals);
    this.mesh.setColors32(b.colors);
    this.mesh.setIndices(b.indices);
    this.mesh.update(PRIMITIVE_TRIANGLES, false);
    this.entity = meshEntity(app.graphicsDevice, 'Ground shadows', this.mesh, { castShadows: false, receiveShadows: false, material: groundShadowMaterial() });
    // Spread over the whole view, and the unused ones gathered at the origin: never culled.
    this.entity.render!.meshInstances[0].cull = false;
    this.entity.enabled = false;
    app.root.addChild(this.entity);
  }

  /** How many are drawn now. */
  get count() {
    return this.entity.enabled ? this.buffer.used / shadowRules.vertsPerBlob : 0;
  }

  /** Shadows under the nearest `shadowRules.max` casters within range, when `on`. */
  update(on: boolean, camera: { x: number; z: number }, casters: ShadowCasters) {
    if (!on) {
      this.entity.enabled = false;
      return;
    }
    let n = 0;
    const R = shadowRules.range;
    const add = (a: At, length: number, width: number, rest = 0, kind?: 'standing' | 'vehicle') => {
      const d = Math.hypot(a.x - camera.x, a.z - camera.z);
      if (d > R) return;
      const blob = (this.blobs[n] ??= { x: 0, z: 0, ground: 0, above: 0, yaw: 0, length: 0, width: 0, slope: { x: 0, z: 0 }, d: 0, onGround: false });
      blob.onGround = kind === 'standing';
      // Keep narrow bikes and wide wings on the softer oval.
      blob.vehicle = kind === 'vehicle' && width >= 1.2 && width < length;
      blob.x = a.x;
      blob.z = a.z;
      blob.yaw = a.yaw;
      blob.length = length;
      blob.width = width;
      blob.d = d;
      // The surface under it, a deck or a roof included, and how high it is above that.
      blob.above = a.y - rest;
      n++;
    };
    if (casters.walker) add(casters.walker, ...sizes.person);
    for (const p of casters.people) add(p, ...(p.child ? sizes.child : sizes.person));
    for (const c of casters.cars) add(c, c.length, c.width, 0, 'vehicle');
    for (const v of casters.vehicles) add(v, v.length, v.width, v.rest, 'vehicle');
    for (const a of casters.animals) add(a, ...sizes.animal);
    for (const m of casters.monsters) add(m, ...sizes.monster);
    for (const h of casters.horses) add(h, ...sizes.horse);
    for (const p of casters.standing) add({ x: p.x, y: 0, z: p.z, yaw: p.yaw ?? 0 }, ...sizes.person, 0, 'standing');
    // The nearest first, then the ground under each of those.
    const list = this.blobs.slice(0, n).sort((a, b) => a.d - b.d);
    // Only spend a slot on a shadow that actually reaches the ground.
    this.visible.length = 0;
    for (const b of list) {
      // Someone standing about is on whatever is highest there: a dock or a deck.
      const hit = this.world.ground(b.x, b.z, b.onGround ? 1e4 : b.above + 1);
      if (b.onGround) b.above = hit.y;
      const ny = Math.max(0.2, hit.normal.y);
      b.slope!.x = -hit.normal.x / ny;
      b.slope!.z = -hit.normal.z / ny;
      b.above = Math.max(0, b.above - hit.y);
      if (b.above >= shadowRules.fadeHeight) continue;
      b.ground = hit.y;
      this.visible.push(b);
      if (this.visible.length === shadowRules.max) break;
    }
    this.buffer.fill(this.visible);
    const indices = this.visible.length * shadowRules.indicesPerBlob;
    this.entity.enabled = indices > 0;
    if (!indices) {
      this.mesh.primitive[0].count = 0;
      return;
    }
    this.mesh.setPositions(this.buffer.positions);
    this.mesh.setColors32(this.buffer.colors);
    this.mesh.update(PRIMITIVE_TRIANGLES, false);
    // Mesh.update restores the full index count. Leave the unused tail on
    // the GPU and draw only the contiguous prefix written by ShadowBuffer.
    this.mesh.primitive[0].count = indices;
  }
}
