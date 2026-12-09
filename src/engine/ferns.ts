// Sword ferns on Muir Woods' floor (specs/55-muir-woods.md#the-place): one instanced draw of the
// clumps within reach of the camera, gathered again as it moves. Where they grow is the site's
// (`fernAt`); how far out depends on the graphics level.
import { type AppBase, BUFFER_DYNAMIC, Entity, Mat4, MeshInstance, Quat, Vec3, VertexBuffer, VertexFormat } from 'playcanvas';
import type { MillValley } from '../world/map';
import { fernAt, muirWoodsRules, type MuirWoods } from '../world/muir-woods';
import { fernModel } from '../world/muir-woods-mesh';
import { lowPolyMaterial, toMesh } from './meshes';

/**
 * Clumps drawn within `reach` of the camera, by the graphics level's close-detail radius; at most
 * `capacity`; gathered again every `regather` m, from `bucket`-meter squares worked out once each,
 * at most `perFrame` new ones a frame.
 */
export const fernRules = { reach: [[250, 45], [450, 75], [900, 110], [Infinity, 120]] as [number, number][], capacity: 6000, regather: 12, bucket: 25, perFrame: 25 };

/** How far out ferns are drawn for a graphics level's close-detail radius. */
export function fernReach(close: number) {
  return fernRules.reach.find(([upTo]) => close <= upTo)![1];
}

/** Repeatable 0–1 value for a cell and a salt. */
function hash(a: number, b: number, salt: number) {
  let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(salt, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export class FernBed {
  private readonly instance: MeshInstance;
  private readonly buffer: VertexBuffer;
  private readonly data = new Float32Array(fernRules.capacity * 16);
  private readonly m = new Mat4();
  private readonly q = new Quat();
  private readonly v = new Vec3();
  private readonly s = new Vec3();
  private last: { x: number; z: number; reach: number } | null = null;
  reach = 110;

  constructor(
    app: AppBase,
    root: Entity,
    private readonly site: MuirWoods,
    private readonly world: MillValley,
  ) {
    const device = app.graphicsDevice;
    this.buffer = new VertexBuffer(device, VertexFormat.getDefaultInstancingFormat(device), fernRules.capacity, { usage: BUFFER_DYNAMIC });
    this.instance = new MeshInstance(toMesh(device, fernModel()), lowPolyMaterial());
    this.instance.setInstancing(this.buffer);
    this.instance.cull = false;
    this.instance.instancingCount = 0;
    this.instance.visible = false;
    const entity = new Entity('Muir Woods ferns');
    entity.addComponent('render', { meshInstances: [this.instance], castShadows: false, receiveShadows: true });
    root.addChild(entity);
  }

  /** Each 25 m bucket's clumps, worked out once: x, z, y, size, height, yaw for each. */
  private readonly buckets = new Map<number, Float32Array>();

  private bucket(bx: number, bz: number) {
    const key = bx * 65536 + bz;
    let found = this.buckets.get(key);
    if (found) return found;
    const cell = muirWoodsRules.ferns.cell,
      per = fernRules.bucket / cell;
    const out: number[] = [];
    for (let i = 0; i < per; i++)
      for (let j = 0; j < per; j++) {
        const cx = bx * per + i,
          cz = bz * per + j;
        const x = (cx + 0.15 + hash(cx, cz, 1) * 0.7) * cell,
          z = (cz + 0.15 + hash(cx, cz, 2) * 0.7) * cell;
        if (!fernAt(this.site, this.world, x, z)) continue;
        const size = 0.75 + hash(cx, cz, 3) * 0.6;
        out.push(x, z, this.world.terrain.heightAt(x, z) - 0.03, size, size * (0.85 + hash(cx, cz, 5) * 0.3), hash(cx, cz, 4) * 360);
      }
    found = new Float32Array(out);
    this.buckets.set(key, found);
    return found;
  }

  /** Gathers the clumps round the camera again once it has moved far enough. */
  update(camera: { x: number; z: number }) {
    const { grove } = this.site;
    const far = Math.hypot(camera.x - grove.x, camera.z - grove.z) > muirWoodsRules.ferns.radius + this.reach;
    if (far) {
      this.instance.visible = false;
      this.last = null;
      return;
    }
    const l = this.last;
    if (l && l.reach === this.reach && Math.hypot(camera.x - l.x, camera.z - l.z) < fernRules.regather) return;
    const reach = this.reach,
      size = fernRules.bucket;
    const b0 = Math.floor((camera.x - reach) / size),
      b1 = Math.floor((camera.x + reach) / size),
      c0 = Math.floor((camera.z - reach) / size),
      c1 = Math.floor((camera.z + reach) / size);
    // Work out at most a few new buckets a frame; until they're all known, keep the old set.
    let fresh = 0;
    for (let bx = b0; bx <= b1; bx++)
      for (let bz = c0; bz <= c1; bz++)
        if (!this.buckets.has(bx * 65536 + bz) && fresh++ < fernRules.perFrame) this.bucket(bx, bz);
    if (fresh > fernRules.perFrame) return;
    this.last = { x: camera.x, z: camera.z, reach };
    let count = 0;
    for (let bx = b0; bx <= b1; bx++)
      for (let bz = c0; bz <= c1; bz++) {
        const b = this.bucket(bx, bz);
        for (let k = 0; k < b.length && count < fernRules.capacity; k += 6) {
          if (Math.hypot(b[k] - camera.x, b[k + 1] - camera.z) > reach) continue;
          this.q.setFromEulerAngles(0, b[k + 5], 0);
          this.m.setTRS(this.v.set(b[k], b[k + 2], b[k + 1]), this.q, this.s.set(b[k + 3], b[k + 4], b[k + 3]));
          this.data.set(this.m.data, count * 16);
          count++;
        }
      }
    if (count) this.buffer.setData(this.data);
    this.instance.instancingCount = count;
    this.instance.visible = count > 0;
  }
}
