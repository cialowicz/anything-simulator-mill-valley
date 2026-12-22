// Grass tufts near the camera, on Medium, High and Ultra (specs/35-graphics.md#grass-tufts): one instanced
// draw, gathered again as the camera moves, without shadows of its own. Where they grow is
// `src/world/grass-tufts.ts`'s.
import { type AppBase, BUFFER_DYNAMIC, CULLFACE_NONE, Entity, MeshInstance, type StandardMaterial, SEMANTIC_ATTR11, SEMANTIC_ATTR12, SEMANTIC_ATTR14, SEMANTIC_ATTR15, VertexBuffer, VertexFormat } from 'playcanvas';
import type { Season } from '../net/town-clock';
import type { MillValley } from '../world/map';
import type { ParkLayout } from '../world/parks';
import { TuftField, tuftModel, tuftRules, tuftStride } from '../world/grass-tufts';
import { depthLayerVS, lowPolyMaterial, relativeProjectionVS, toMesh } from './meshes';

/** Gathered again every `regather` m; at most `perFrame` new patches worked out a frame, and `kept` remembered. */
export const tuftBedRules = { regather: 3, perFrame: 6, kept: 900, capacity: 7000 };

// The instance's unused fourth row carries the color of the ground the tuft stands in.
const instancing = `
attribute vec4 instance_line1;
attribute vec4 instance_line2;
attribute vec4 instance_line3;
attribute vec4 instance_line4;
mat4 getModelMatrix() {
  return matrix_model * mat4(vec4(instance_line1.xyz, 0.0), vec4(instance_line2.xyz, 0.0), vec4(instance_line3.xyz, 0.0), vec4(instance_line4.xyz, 1.0));
}
`;

const { fadeFrom, fadeTo, buried } = tuftRules;
const main = `
#ifdef FORWARD_PASS
  // Shorter toward the edge of the bed, and under snow; the tips sway with the trees.
  vec3 rootW = dModelMatrix[3].xyz;
  float stand = (1.0 - smoothstep(${fadeFrom.toFixed(1)}, ${fadeTo.toFixed(1)}, distance(rootW, uRelOrigin))) * (1.0 - clamp(uSnow.x / ${buried.toFixed(1)}, 0.0, 1.0));
  dPositionW = rootW + (dPositionW - rootW) * vec3(1.0, stand, 1.0);
  dPositionW.xz += uTreeWind.xy * (0.3 * vertex_color.g * vertex_color.g * stand * (0.5 + 0.5 * sin(dot(rootW.xz, vec2(0.9, 0.6)) - uTreeWind.w)));
  vPositionW = dPositionW;
#endif
${depthLayerVS}
#if defined(FORWARD_PASS) && defined(VERTEX_COLOR)
  vVertexColor = gammaCorrectInput(vec4(instance_line1.w, instance_line2.w, instance_line3.w, 1.0));
  // Dry straw lets more light through than green blades, which stand dark against brown ground.
  float straw = clamp(0.4 + 8.0 * (vVertexColor.r - vVertexColor.g) / max(vVertexColor.r, 0.01), 0.0, 1.0);
  vVertexColor.rgb *= (1.0 + 0.5 * vertex_color.g) * mix(vec3(1.0), vec3(1.35, 1.22, 0.85), straw);
#endif
#if defined(FORWARD_PASS)
  if (stand < 0.03) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
#else
  // Not in the depth the corner shadows are worked out from: every blade came out a dark crevice.
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
#endif
`;

let material: StandardMaterial | undefined;
export function tuftMaterial() {
  if (!material) {
    material = lowPolyMaterial().clone() as StandardMaterial;
    material.cull = CULLFACE_NONE;
    material.gloss = 0.1;
    const chunks = material.getShaderChunks('glsl');
    material.setAttribute('instance_line1', SEMANTIC_ATTR11);
    material.setAttribute('instance_line2', SEMANTIC_ATTR12);
    material.setAttribute('instance_line3', SEMANTIC_ATTR14);
    material.setAttribute('instance_line4', SEMANTIC_ATTR15);
    chunks.set('transformInstancingVS', instancing);
    chunks.set('litUserCodeVS', relativeProjectionVS + 'uniform vec4 uTreeWind;\nuniform vec4 uSnow;\n');
    chunks.set('litUserMainEndVS', main);
    material.update();
  }
  return material;
}

export class TuftBed {
  private readonly field: TuftField;
  private readonly entity = new Entity('Grass tufts');
  private readonly instance: MeshInstance;
  private readonly buffer: VertexBuffer;
  private readonly data = new Float32Array(tuftBedRules.capacity * 16);
  private readonly patches = new Map<number, Float32Array>();
  private last: { x: number; z: number } | null = null;
  private burned: readonly { x: number; z: number }[] = [];
  on = false;

  constructor(app: AppBase, root: Entity, world: MillValley, parks: ParkLayout, season: Season) {
    this.field = new TuftField(world, parks);
    this.field.setSeason(season);
    const device = app.graphicsDevice;
    this.buffer = new VertexBuffer(device, VertexFormat.getDefaultInstancingFormat(device), tuftBedRules.capacity, { usage: BUFFER_DYNAMIC });
    this.instance = new MeshInstance(toMesh(device, tuftModel()), tuftMaterial());
    this.instance.setInstancing(this.buffer);
    this.instance.cull = false;
    this.instance.instancingCount = 0;
    this.instance.visible = false;
    this.entity.addComponent('render', { meshInstances: [this.instance], castShadows: false, receiveShadows: true });
    root.addChild(this.entity);
  }

  setSeason(season: Season) {
    this.field.setSeason(season);
    this.patches.clear();
    this.last = null;
  }

  /** Ground a wildfire has burned grows none: 5 m round each of these. */
  setBurned(cells: readonly { x: number; z: number }[]) {
    this.burned = cells;
    this.last = null;
  }

  /** Tufts drawn, for checking in the browser. */
  get count() {
    return this.instance.visible ? this.instance.instancingCount : 0;
  }

  /** Gathers the tufts round the camera once it has moved. `high` is how far over the ground it is. */
  update(camera: { x: number; z: number }, high: number, whole = false) {
    const reach = tuftRules.fadeTo + tuftBedRules.regather;
    if (!this.on || high > tuftRules.fadeTo) {
      this.instance.visible = false;
      this.last = null;
      return;
    }
    const l = this.last;
    if (l && Math.hypot(camera.x - l.x, camera.z - l.z) < tuftBedRules.regather) return;
    const size = tuftRules.cell * tuftRules.patch;
    const near: Float32Array[] = [];
    let fresh = 0,
      waiting = false;
    for (let px = Math.floor((camera.x - reach) / size); px <= Math.floor((camera.x + reach) / size); px++)
      for (let pz = Math.floor((camera.z - reach) / size); pz <= Math.floor((camera.z + reach) / size); pz++) {
        const dx = Math.max(0, px * size - camera.x, camera.x - (px + 1) * size),
          dz = Math.max(0, pz * size - camera.z, camera.z - (pz + 1) * size);
        if (Math.hypot(dx, dz) > reach) continue;
        const key = (px + 32768) * 65536 + (pz + 32768);
        let p = this.patches.get(key);
        if (!p) {
          if (!whole && fresh >= tuftBedRules.perFrame) {
            waiting = true;
            continue;
          }
          fresh++;
          if (this.patches.size > tuftBedRules.kept) this.patches.clear();
          this.patches.set(key, (p = this.field.patch(px, pz)));
        }
        near.push(p);
      }
    // Until every patch in reach is in, look again next frame.
    this.last = waiting ? null : { x: camera.x, z: camera.z };
    if (l === null && waiting && !fresh) return;
    const burned = this.burned.filter((b) => Math.hypot(b.x - camera.x, b.z - camera.z) < reach + 5);
    const d = this.data;
    let n = 0;
    for (const p of near)
      for (let k = 0; k < p.length && n < tuftBedRules.capacity; k += tuftStride) {
        const x = p[k],
          z = p[k + 2];
        if (burned.some((b) => Math.hypot(b.x - x, b.z - z) < 5)) continue;
        const cos = Math.cos(p[k + 3]),
          sin = Math.sin(p[k + 3]),
          h = p[k + 4];
        const nx = p[k + 5],
          ny = p[k + 6],
          nz = p[k + 7];
        // Lying along the slope, standing straight out of it; as wide as it's tall and a bit.
        const wide = 0.75 + h * 1.6;
        const o = n * 16;
        d[o] = cos * wide;
        d[o + 1] = (-(cos * nx + sin * nz) / ny) * wide;
        d[o + 2] = sin * wide;
        d[o + 3] = p[k + 8];
        d[o + 4] = nx * h;
        d[o + 5] = ny * h;
        d[o + 6] = nz * h;
        d[o + 7] = p[k + 9];
        d[o + 8] = -sin * wide;
        d[o + 9] = (-(-sin * nx + cos * nz) / ny) * wide;
        d[o + 10] = cos * wide;
        d[o + 11] = p[k + 10];
        d[o + 12] = x;
        d[o + 13] = p[k + 1];
        d[o + 14] = z;
        d[o + 15] = 1;
        n++;
      }
    if (n) this.buffer.setData(d.buffer as ArrayBuffer);
    this.instance.instancingCount = n;
    this.instance.visible = n > 0;
  }
}
