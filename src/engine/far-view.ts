// Ultra's far view (specs/35-graphics.md#ultra-everything-in-view): the whole map past the radii
// the town builds around you. Road pictures for the far ground, every building in big blocks and
// every tree as a pyramid, built a few milliseconds a frame, nearest first, so arriving is no slower.
import {
  ADDRESS_CLAMP_TO_EDGE,
  type AppBase,
  BoundingBox,
  BUFFER_STATIC,
  Entity,
  FILTER_LINEAR,
  FILTER_LINEAR_MIPMAP_LINEAR,
  Mat4,
  type Mesh,
  MeshInstance,
  PIXELFORMAT_RGBA8,
  Quat,
  type StandardMaterial,
  Texture,
  Vec3,
  VertexBuffer,
  VertexFormat,
} from 'playcanvas';
import { MeshData } from '../world/lowpoly';
import { addBuilding } from '../world/building-mesh';
import { LitWindows } from '../world/lit-windows';
import { FAR, farBlocks, nearestFirst, paintRoadTile, roadTileGrid, type FarBlock } from '../world/far-view';
import { treePyramidModel, type TreeKind } from '../world/models/nature';
import type { MillValley, Point } from '../world/map';
import type { FarTree, Forest } from '../world/trees';
import { autumnTreeTint, packAutumnTint } from '../world/autumn-foliage';
import { autumnInstanceFormat, dropFarWindowMaterial, farMaterial, farTreeMaterial, farWindowMaterial, letGoOfCopy, lowPolyMaterial, meshEntity, setFarEye, snowAlbedoPS, terrainMaterial, toMesh } from './meshes';
import type { SwitchedLights } from './night-lights';

/**
 * The far ground's albedo: its own vertex colors with the road picture laid over them. The
 * picture holds linear color already multiplied by its coverage (`paintRoadTile`).
 */
const farGroundPS = snowAlbedoPS(
  'terrain',
  `
  dAlbedo = material_diffuse.rgb;
  #ifdef STD_DIFFUSE_VERTEX
    dAlbedo *= saturate(vVertexColor.rgb);
  #endif
  vec4 road = texture2D(uFarRoads, (vPositionW.xz - uFarRoadsRect.xy) * uFarRoadsRect.zw);
  dAlbedo = dAlbedo * (1.0 - road.a) + road.rgb * material_diffuse.rgb;
`,
  `uniform vec3 material_diffuse;
uniform sampler2D uFarRoads;
uniform vec4 uFarRoadsRect;`,
);

/** How many buildings, edges or tree rows one step of a job takes on before checking the clock. */
const STEP = { buildings: 150, edges: 1500, treeStrips: 32 };

type Job = Generator<void, void, void>;

interface TreeBlock {
  block: FarBlock;
  entity: Entity | null;
  buffers: VertexBuffer[];
}

export class FarView {
  /** On while the graphics level has a far view. */
  enabled = false;
  /** Counts every change to what `groundFor` gives, so the terrain refits its ground only then. */
  groundVersion = 0;
  private readonly root = new Entity('Far view');
  private readonly grid: ReturnType<typeof roadTileGrid>;
  private ground: (StandardMaterial | null)[] = [];
  private textures: (Texture | null)[] = [];
  private buildingBlocks: { block: FarBlock; entity: Entity | null; empty: boolean }[];
  private treeBlocks: TreeBlock[];
  private job: { job: Job; done: () => void } | null = null;
  private buildingMaterial: StandardMaterial | null = null;
  private windowMaterial: StandardMaterial | null = null;
  private treeMaterial: StandardMaterial | null = null;
  private autumnTreeMaterial: StandardMaterial | null = null;
  private pyramids = new Map<TreeKind, { mesh: Mesh; height: number; radius: number }>();
  private instanceFormat: VertexFormat;
  private autumnFormat: VertexFormat;

  constructor(
    private readonly app: AppBase,
    private readonly world: MillValley,
    private readonly forest: Forest,
    private readonly lights: SwitchedLights,
  ) {
    app.root.addChild(this.root);
    this.grid = roadTileGrid(world.terrain);
    this.buildingBlocks = farBlocks(world.terrain, FAR.buildingBlock).map((block) => ({ block, entity: null, empty: false }));
    this.treeBlocks = farBlocks(world.terrain, FAR.treeBlock).map((block) => ({ block, entity: null, buffers: [] }));
    this.instanceFormat = VertexFormat.getDefaultInstancingFormat(app.graphicsDevice);
    this.autumnFormat = autumnInstanceFormat(app.graphicsDevice);
  }

  /** How much is built: road pictures, building blocks and tree blocks, each done of all. */
  get progress() {
    const count = <T>(list: T[], done: (x: T) => boolean) => ({ done: list.filter(done).length, of: list.length });
    return {
      roads: count(this.textures.length ? this.textures : Array(this.grid.across * this.grid.down).fill(null), (t) => t !== null),
      buildings: count(this.buildingBlocks, (b) => b.entity !== null || b.empty),
      trees: count(this.treeBlocks, (b) => b.entity !== null),
    };
  }

  /**
   * Turns the far view on or off; `near` is how far out the town's own buildings and trees
   * stand, inside which the far view's don't draw.
   */
  setEnabled(on: boolean, near: { buildings: number; trees: number }) {
    if (on && this.enabled) {
      this.buildingMaterial?.setParameter('uFarNear', near.buildings);
      this.windowMaterial?.setParameter('uFarNear', near.buildings);
      this.treeMaterial?.setParameter('uFarNear', near.trees);
      this.autumnTreeMaterial?.setParameter('uFarNear', near.trees);
      return;
    }
    if (on === this.enabled) return;
    this.enabled = on;
    this.drop();
    if (!on) return;
    this.buildingMaterial = farMaterial(lowPolyMaterial(), near.buildings, 'pixel');
    this.windowMaterial = farWindowMaterial(near.buildings);
    this.treeMaterial = farTreeMaterial(near.trees, false);
    this.autumnTreeMaterial = farTreeMaterial(near.trees, true);
    this.textures = Array(this.grid.across * this.grid.down).fill(null);
    this.ground = Array(this.grid.across * this.grid.down).fill(null);
    this.groundVersion++;
  }

  /** Lets go of everything built, to build again (after a graphics reset, or for good when off). */
  drop() {
    this.job = null;
    for (const b of this.buildingBlocks) {
      b.entity?.destroy();
      b.entity = null;
      b.empty = false;
    }
    for (const b of this.treeBlocks) this.dropTrees(b);
    for (const t of this.textures) t?.destroy();
    this.textures = this.textures.map(() => null);
    this.ground = this.ground.map(() => null);
    this.groundVersion++;
    if (!this.enabled) {
      if (this.windowMaterial) dropFarWindowMaterial(this.windowMaterial);
      this.buildingMaterial = this.windowMaterial = this.treeMaterial = this.autumnTreeMaterial = null;
      this.textures = [];
      this.ground = [];
    }
  }

  /** The material for a terrain chunk around `center` past the town: its ground with roads painted on. */
  groundFor(center: Point): StandardMaterial | null {
    if (!this.enabled) return null;
    const i = Math.floor((center.x - this.grid.x0) / this.grid.span),
      j = Math.floor((center.z - this.grid.z0) / this.grid.span);
    if (i < 0 || j < 0 || i >= this.grid.across || j >= this.grid.down) return null;
    return this.ground[j * this.grid.across + i];
  }

  /** Trees fell or stood again around these points: redraw their blocks. */
  treesChanged(points: readonly Point[]) {
    if (!this.enabled) return;
    for (const b of this.treeBlocks) {
      const { x0, z0, size } = b.block;
      if (points.some((p) => p.x >= x0 && p.x < x0 + size && p.z >= z0 && p.z < z0 + size)) this.dropTrees(b);
    }
  }

  /**
   * Builds the next pieces, nearest first, for at most `budget` milliseconds and `steps` steps
   * (a few milliseconds each), so a stalled clock can't hold up a frame.
   */
  update(camera: { x: number; y: number; z: number }, budget = 4, steps = 8) {
    if (!this.enabled) return;
    setFarEye(this.app.graphicsDevice, camera);
    const start = performance.now();
    for (let n = 0; n < steps && performance.now() - start < budget; n++) {
      if (!this.job) this.job = this.nextJob(camera);
      if (!this.job) return;
      if (this.job.job.next().done) {
        this.job.done();
        this.job = null;
      }
    }
  }

  private nextJob(camera: Point) {
    const g = this.grid;
    const tiles = nearestFirst(
      this.textures.map((t, k) => ({ k, t, x0: g.x0 + (k % g.across) * g.span, z0: g.z0 + Math.floor(k / g.across) * g.span, size: g.span })),
      camera,
    ).filter((x) => x.t === null);
    if (tiles.length) {
      const k = tiles[0].k;
      const data = new Uint8Array(FAR.tileTexels * FAR.tileTexels * 4);
      return { job: this.paintTile(k, data), done: () => this.finishTile(k, data) };
    }
    const building = nearestFirst(
      this.buildingBlocks.filter((b) => !b.entity && !b.empty).map((b) => ({ ...b.block, b })),
      camera,
    )[0];
    if (building) {
      const built = { mesh: new MeshData(), lit: new LitWindows() };
      return { job: this.buildBuildings(building.b.block, built), done: () => this.finishBuildings(building.b, built) };
    }
    const trees = nearestFirst(
      this.treeBlocks.filter((b) => !b.entity).map((b) => ({ ...b.block, b })),
      camera,
    )[0];
    if (trees) {
      const groups = new Map<TreeKind, { matrices: number[]; tints: number[] }>();
      return { job: this.sketchTrees(trees.b.block, groups), done: () => this.finishTrees(trees.b, groups) };
    }
    return null;
  }

  private *paintTile(k: number, data: Uint8Array): Job {
    const { across } = this.grid;
    for (let from = 0; from < this.world.edges.length; from += STEP.edges) {
      paintRoadTile(this.world, this.grid, k % across, Math.floor(k / across), data, from, from + STEP.edges);
      yield;
    }
  }

  private finishTile(k: number, data: Uint8Array) {
    const g = this.grid;
    const texture = new Texture(this.app.graphicsDevice, {
      name: `Far roads ${k}`,
      width: FAR.tileTexels,
      height: FAR.tileTexels,
      format: PIXELFORMAT_RGBA8,
      mipmaps: true,
      minFilter: FILTER_LINEAR_MIPMAP_LINEAR,
      magFilter: FILTER_LINEAR,
      addressU: ADDRESS_CLAMP_TO_EDGE,
      addressV: ADDRESS_CLAMP_TO_EDGE,
      anisotropy: 8,
      levels: [data],
    });
    const m = terrainMaterial().clone() as StandardMaterial;
    m.getShaderChunks('glsl').set('diffusePS', farGroundPS);
    m.setParameter('uFarRoads', texture);
    const x0 = g.x0 + (k % g.across) * g.span,
      z0 = g.z0 + Math.floor(k / g.across) * g.span;
    m.setParameter('uFarRoadsRect', [x0, z0, 1 / g.span, 1 / g.span]);
    m.update();
    this.textures[k] = texture;
    this.ground[k] = m;
    this.groundVersion++;
  }

  private *buildBuildings(block: FarBlock, built: { mesh: MeshData; lit: LitWindows }): Job {
    const list = block.buildings(this.world);
    const spill = new LitWindows();
    for (let n = 0; n < list.length; n += STEP.buildings) {
      for (const i of list.slice(n, n + STEP.buildings)) addBuilding(built.mesh, this.world.buildings[i], i, built.lit, spill);
      yield;
    }
  }

  private finishBuildings(b: (typeof this.buildingBlocks)[number], built: { mesh: MeshData; lit: LitWindows }) {
    if (!built.mesh.vertexCount) {
      b.empty = true;
      return;
    }
    const { bi, bj } = b.block;
    const entity = meshEntity(this.app.graphicsDevice, `Far buildings ${bi},${bj}`, built.mesh, {
      material: this.buildingMaterial!,
      castShadows: false,
      receiveShadows: false,
      letGo: true,
    });
    this.lights.add(entity, 'Lit windows', built.lit, 'window', this.windowMaterial!, this.buildingMaterial!);
    this.root.addChild(entity);
    b.entity = entity;
  }

  private pyramid(kind: TreeKind) {
    let p = this.pyramids.get(kind);
    if (!p) {
      const model = treePyramidModel(kind)!;
      const { min, max } = model.bounds();
      const mesh = toMesh(this.app.graphicsDevice, model);
      mesh.incRefCount();
      p = { mesh, height: max[1], radius: Math.max(max[0], -min[0], max[2], -min[2]) };
      this.pyramids.set(kind, p);
    }
    return p;
  }

  private *sketchTrees(block: FarBlock, groups: Map<TreeKind, { matrices: number[]; tints: number[] }>): Job {
    const m = new Mat4(),
      q = new Quat(),
      at = new Vec3(),
      scale = new Vec3();
    const visit = (t: FarTree) => {
      const p = this.pyramid(t.kind);
      q.setFromEulerAngles(0, (t.yaw * 180) / Math.PI, 0);
      at.set(t.x, t.y - 0.2, t.z);
      scale.set(t.radius / p.radius, t.height / p.height, t.radius / p.radius);
      m.setTRS(at, q, scale);
      let group = groups.get(t.kind);
      if (!group) groups.set(t.kind, (group = { matrices: [], tints: [] }));
      for (let k = 0; k < 16; k++) group.matrices.push(m.data[k]);
      if (t.kind === 'oak') {
        const [r, g, b, a] = packAutumnTint(autumnTreeTint(this.world, t.kind, t.x, t.z));
        group.tints.push(r, g, b, a);
      }
    };
    const strip = block.size / STEP.treeStrips;
    for (let s = 0; s < STEP.treeStrips; s++) {
      const z0 = block.z0 + s * strip;
      this.forest.sketch(block.x0, z0, block.x0 + block.size, s === STEP.treeStrips - 1 ? block.z0 + block.size : z0 + strip, visit);
      yield;
    }
  }

  private finishTrees(b: TreeBlock, groups: Map<TreeKind, { matrices: number[]; tints: number[] }>) {
    const { bi, bj, x0, z0, size } = b.block;
    const entity = new Entity(`Far trees ${bi},${bj}`);
    const instances: MeshInstance[] = [];
    for (const [kind, { matrices, tints }] of groups) {
      const count = matrices.length / 16;
      const oak = kind === 'oak';
      let vb: VertexBuffer;
      if (oak) {
        const buf = new ArrayBuffer(count * 68);
        const f32 = new Float32Array(buf);
        const u8 = new Uint8Array(buf);
        for (let i = 0; i < count; i++) {
          for (let k = 0; k < 16; k++) f32[i * 17 + k] = matrices[i * 16 + k];
          const o = i * 68 + 64;
          u8[o] = tints[i * 4];
          u8[o + 1] = tints[i * 4 + 1];
          u8[o + 2] = tints[i * 4 + 2];
          u8[o + 3] = tints[i * 4 + 3];
        }
        vb = new VertexBuffer(this.app.graphicsDevice, this.autumnFormat, count, { usage: BUFFER_STATIC, data: buf });
      } else {
        vb = new VertexBuffer(this.app.graphicsDevice, this.instanceFormat, count, {
          usage: BUFFER_STATIC,
          data: new Float32Array(matrices),
        });
      }
      letGoOfCopy(vb);
      const instance = new MeshInstance(this.pyramid(kind).mesh, oak ? this.autumnTreeMaterial! : this.treeMaterial!);
      instance.setInstancing(vb, true);
      instances.push(instance);
      b.buffers.push(vb);
    }
    if (instances.length) {
      entity.addComponent('render', { meshInstances: instances, castShadows: false, receiveShadows: false });
      // Cull the whole block by its bounds: the ground runs from the sea floor to Mt. Tam, and
      // the redwoods stand up to about 90 m.
      entity.render!.customAabb = new BoundingBox(new Vec3(x0 + size / 2, 400, z0 + size / 2), new Vec3(size / 2 + 30, 500, size / 2 + 30));
    }
    this.root.addChild(entity);
    b.entity = entity;
  }

  private dropTrees(b: TreeBlock) {
    b.entity?.destroy();
    b.entity = null;
    for (const vb of b.buffers) vb.destroy();
    b.buffers = [];
  }
}
