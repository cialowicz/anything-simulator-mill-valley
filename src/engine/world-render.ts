// Draws Mill Valley: terrain chunks with distance-based detail, roads, buildings and creeks
// built per chunk as the camera approaches, an instanced forest, water, sky, clouds and the
// airfield, race and harbor props.
import {
  type AppBase,
  BoundingBox,
  BUFFER_STATIC,
  CULLFACE_FRONT,
  Color,
  Entity,
  Mat4,
  type Material,
  Mesh,
  MeshInstance,
  Quat,
  StandardMaterial,
  Vec3,
  VertexBuffer,
  VertexFormat,
} from 'playcanvas';
import { MeshData, mix, type Vec3 as V } from '../world/lowpoly';
import { Kind, apronLift, type Airfield, type Edge, type MillValley, type Point } from '../world/map';
import { addBuilding, addDetailedBuilding } from '../world/building-mesh';
import { addJunction, addRoad, addStream } from '../world/road-mesh';
import { CHUNK_CELLS, chunkCount, terrainChunk } from '../world/terrain-mesh';
import { triangulate } from '../world/triangulate';
import { Forest, treeKinds, type TreeKind } from '../world/trees';
import { hash } from '../world/trees';
import { carModel, propModel, treeFarModel, treeModel, type PropKind } from '../world/models';
import { glowMaterial, lowPolyMaterial, meshEntity, night, starMaterial, toMesh, windowMaterial } from './meshes';
import type { Sky } from '../gameplay/sky';
import type { TrafficControl } from '../gameplay/traffic-control';
import type { Furniture, Pole } from '../gameplay/furniture';
import type { ParkedSpot } from '../gameplay/parked';
import { specs, type CarSpec } from '../gameplay/vehicles';
import type { Gate } from '../gameplay/fleet';
import type { Graphics } from '../settings';
import { parkGround, pieceModel, type ParkLayout, type Piece } from '../world/parks';

/** Chunks closer than this draw full trees; farther ones a single crown each. */
const NEAR_TREES = 420;

interface Chunk {
  ci: number;
  cj: number;
  center: Point;
  terrain: Entity | null;
  lod: number;
  wanted: number;
  edges: Edge[];
  nodes: number[];
  buildings: number[];
  pools: number[];
  streams: number[];
  /** Streetlights and signs standing in the chunk (signal poles are drawn with the signals). */
  poles: Pole[];
  /** The standing poles' mesh, inside `detail`, rebuilt when one falls or stands up. */
  furniture: Entity | null;
  /** Parked cars in the chunk, drawn as scenery unless they're real vehicles right now. */
  parked: ParkedSpot[];
  parkedEntity: Entity | null;
  /** Whether the parked cars are drawn in full (close by) or as simple shapes. */
  parkedFull: boolean;
  props: { kind: PropKind; x: number; z: number; yaw: number }[];
  detail: Entity | null;
  /** Simple buildings, inside `detail`, hidden while the detailed ones show. */
  far: Entity | null;
  /** Buildings in full detail, built when close. */
  homes: Entity | null;
  /** Park equipment, benches and tables standing in the chunk. */
  pieces: Piece[];
  trees: Entity | null;
  /** Whether the chunk's trees are the far-away stand-ins. */
  farTrees: boolean;
  buffers: VertexBuffer[];
}

/** The model for a pole of street furniture. */
const poleModel = (kind: Pole['kind']) => propModel(kind === 'signal' ? 'trafficSignal' : kind);

let roadMaterial: StandardMaterial | undefined;
function roadSurfaceMaterial() {
  if (!roadMaterial) {
    roadMaterial = (lowPolyMaterial().clone() as StandardMaterial);
    roadMaterial.depthBias = -2;
    roadMaterial.slopeDepthBias = -2;
    roadMaterial.update();
  }
  return roadMaterial;
}

/** A mesh from raw terrain arrays. */
function terrainMesh(app: AppBase, g: ReturnType<typeof terrainChunk>) {
  const mesh = new Mesh(app.graphicsDevice);
  mesh.setPositions(g.positions);
  mesh.setNormals(g.normals);
  mesh.setColors32(g.colors);
  mesh.setIndices(g.indices);
  mesh.update();
  return mesh;
}

/** Transforms a prop mesh by a yaw (radians, positive turns left) and offset. */
function placed(mesh: MeshData, x: number, y: number, z: number, yaw: number, scale = 1) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const out = new MeshData();
  out.append(
    mesh,
    ([px, py, pz]) => [x + (px * c + pz * s) * scale, y + py * scale, z + (-px * s + pz * c) * scale],
    ([nx, ny, nz]) => [nx * c + nz * s, ny, -nx * s + nz * c],
  );
  return out;
}

export class WorldRenderer {
  readonly root = new Entity('Mill Valley');
  private chunks: Chunk[] = [];
  private treeMeshes = new Map<string, Mesh>();
  private sky: Entity;
  private skyMaterial!: StandardMaterial;
  private stars: Entity;
  /** The flowing-water material for creeks (set by the water renderer). */
  creekMaterial: Material | null = null;
  /** Streetlight glow per chunk, shown only at night. */
  private glows = new Set<Entity>();
  private boats: { entity: Entity; phase: number; x: number; z: number; yaw: number }[] = [];
  private props: MeshData;
  /** Poles lying down or falling, each its own entity. */
  private fallen = new Map<Pole, Entity>();
  private poleChunk = new Map<Pole, Chunk>();
  private parkedChunk = new Map<number, Chunk>();
  private parkedModels = new Map<string, MeshData>();
  private instanceFormat: VertexFormat;
  private junctions: Map<number, Edge[]>;

  constructor(
    private readonly app: AppBase,
    private readonly world: MillValley,
    private readonly forest: Forest,
    private quality: Graphics,
    gates: Gate[],
    private readonly control?: TrafficControl,
    private readonly parks: ParkLayout = { pitches: [], playgrounds: [], pieces: [] },
    private readonly furniture?: Furniture,
    private readonly parkedCars?: { spots: ParkedSpot[]; live: Set<number>; changed: Set<number> },
  ) {
    app.root.addChild(this.root);
    this.instanceFormat = VertexFormat.getDefaultInstancingFormat(app.graphicsDevice);
    this.junctions = this.nodeEdges();
    this.bucket();
    this.sky = this.buildSky();
    this.stars = this.buildStars();
    this.props = new MeshData();
    this.buildAirfield();
    this.buildGates(gates);
    this.buildBoats();
    this.buildClouds();
    const props = meshEntity(app.graphicsDevice, 'Airfield and race props', this.props);
    this.root.addChild(props);
  }

  // ---------------------------------------------------------------------------------------
  // Chunk bookkeeping

  private bucket() {
    const t = this.world.terrain;
    const { across, down } = chunkCount(t);
    const size = CHUNK_CELLS * t.cell;
    for (let cj = 0; cj < down; cj++)
      for (let ci = 0; ci < across; ci++)
        this.chunks.push({
          ci,
          cj,
          center: { x: t.minX + (ci + 0.5) * size, z: t.minZ + (cj + 0.5) * size },
          terrain: null,
          lod: 0,
          wanted: 4,
          edges: [],
          nodes: [],
          buildings: [],
          pools: [],
          streams: [],
          poles: [],
          furniture: null,
          parked: [],
          parkedEntity: null,
          parkedFull: false,
          props: [],
          detail: null,
          far: null,
          homes: null,
          pieces: [],
          trees: null,
          farTrees: false,
          buffers: [],
        });
    const at = (p: Point) => {
      const ci = Math.min(across - 1, Math.max(0, Math.floor((p.x - t.minX) / size)));
      const cj = Math.min(down - 1, Math.max(0, Math.floor((p.z - t.minZ) / size)));
      return this.chunks[cj * across + ci];
    };
    const w = this.world;
    for (const e of w.edges) at(e.points[e.points.length >> 1]).edges.push(e);
    w.nodes.forEach((n, i) => at(n).nodes.push(i));
    w.buildings.forEach((b, i) => at(b.ring[0]).buildings.push(i));
    w.pools.forEach((p, i) => at(p[0]).pools.push(i));
    w.streams.forEach((s, i) => at(s[s.length >> 1]).streams.push(i));
    for (const p of this.parks.pieces) at(p).pieces.push(p);
    // Parked cars around town.
    for (const s of this.parkedCars?.spots ?? []) {
      const c = at(s);
      c.parked.push(s);
      this.parkedChunk.set(s.id, c);
    }
    // Streetlights and signs, from the street furniture.
    for (const p of this.furniture?.poles ?? []) {
      if (p.kind === 'signal') continue;
      const c = at(p);
      c.poles.push(p);
      this.poleChunk.set(p, c);
    }
  }

  private nodeEdges() {
    const map = new Map<number, Edge[]>();
    for (const e of this.world.edges)
      for (const n of [e.a, e.b]) {
        let list = map.get(n);
        if (!list) map.set(n, (list = []));
        list.push(e);
      }
    return map;
  }

  /** Builds or swaps chunk content around the camera. Call every frame. */
  update(camera: Vec3, budget = 2, time = 0) {
    this.sky.setPosition(camera.x, 0, camera.z);
    this.stars.setPosition(camera.x, 0, camera.z);
    for (const g of this.glows) g.enabled = night.on;
    for (const b of this.boats) {
      b.entity.setPosition(b.x, Math.sin(time * 0.9 + b.phase) * 0.12, b.z);
      b.entity.setEulerAngles(Math.sin(time * 0.7 + b.phase) * 2.5, (b.yaw * 180) / Math.PI, Math.sin(time * 0.6 + b.phase * 2) * 4);
    }
    this.updateFurniture();
    this.updateParked();
    const q = this.quality;
    // Distance to a chunk's nearest corner, roughly: its center less half its diagonal.
    const half = CHUNK_CELLS * this.world.terrain.cell * Math.SQRT1_2;
    const ranked = this.chunks
      .map((c) => ({ c, d: Math.max(0, Math.hypot(c.center.x - camera.x, c.center.z - camera.z) - half) }))
      .sort((a, b) => a.d - b.d);
    let work = 0;
    for (const { c, d } of ranked) {
      // Full 5 m detail close by, 10 m to the edge of the detail radius, 40 m beyond.
      c.wanted = d < q.fineTerrain ? 1 : d < q.detail ? 2 : 8;
      if (c.lod !== c.wanted && (work < budget || !c.terrain)) {
        this.setTerrain(c, c.wanted);
        work++;
      }
      if (d < q.detail && !c.detail && work < budget) {
        this.buildDetail(c);
        work++;
      } else if (d > q.detail + 900 && c.detail) {
        c.detail.destroy();
        c.detail = null;
        c.far = null;
        c.furniture = null;
        c.parkedEntity = null;
      }
      // Parked cars: in full close by, as simple shapes farther out, within the detail radius.
      const fullCars = d < q.close;
      if (c.detail && c.parked.length && (!c.parkedEntity || c.parkedFull !== fullCars) && work < budget) {
        this.buildParked(c, fullCars);
        work++;
      }
      // Buildings close by in full detail; simple ones take over again a little farther out.
      if (d < q.close && c.detail && !c.homes && c.buildings.length && work < budget) {
        this.buildHomes(c);
        work++;
      } else if (d > q.close + 150 && c.homes) {
        c.homes.destroy();
        c.homes = null;
        if (c.far) c.far.enabled = true;
      }
      // Full trees close by, single-crown stand-ins farther out.
      const far = c.trees ? (c.farTrees ? d > NEAR_TREES - 60 : d > NEAR_TREES) : d > NEAR_TREES;
      if (d < q.trees && (!c.trees || c.farTrees !== far) && work < budget) {
        this.dropTrees(c);
        this.buildTrees(c, far);
        work++;
      } else if (d > q.trees + 600 && c.trees) this.dropTrees(c);
    }
    return work;
  }

  /** Adds a prop that's built with the chunk it stands in (before the chunk is built). */
  addProp(kind: PropKind, x: number, z: number, yaw: number) {
    const t = this.world.terrain;
    const { across, down } = chunkCount(t);
    const size = CHUNK_CELLS * t.cell;
    const ci = Math.min(across - 1, Math.max(0, Math.floor((x - t.minX) / size)));
    const cj = Math.min(down - 1, Math.max(0, Math.floor((z - t.minZ) / size)));
    this.chunks[cj * across + ci].props.push({ kind, x, z, yaw });
  }

  /** Tints the sky dome and fades the stars for the time of day. */
  setSky(sky: Sky) {
    const m = this.skyMaterial;
    const [r, g, b] = sky.skyTint;
    if (Math.abs(m.emissive.r - r) + Math.abs(m.emissive.g - g) + Math.abs(m.emissive.b - b) > 0.004) {
      m.emissive = new Color(r, g, b);
      m.update();
    }
    this.stars.enabled = sky.stars > 0.01;
    const s = starMaterial();
    if (Math.abs(s.emissiveIntensity - sky.stars) > 0.01) {
      s.emissiveIntensity = sky.stars;
      s.update();
    }
  }

  /** Switches the detail radii and tree shadows; chunks follow as the camera moves. */
  setQuality(quality: Graphics) {
    this.quality = quality;
    for (const c of this.chunks) if (c.trees?.render) c.trees.render.castShadows = quality.shadows > 0;
  }

  /** Builds everything near a point synchronously (used at startup). */
  prime(camera: Vec3) {
    while (this.update(camera, 50) > 0);
  }

  private setTerrain(c: Chunk, lod: number) {
    const g = terrainChunk(this.world.terrain, c.ci, c.cj, lod);
    const entity = meshEntity(this.app.graphicsDevice, `Terrain ${c.ci},${c.cj}`, terrainMesh(this.app, g), {
      castShadows: false,
    });
    this.root.addChild(entity);
    c.terrain?.destroy();
    c.terrain = entity;
    c.lod = lod;
  }

  private buildDetail(c: Chunk) {
    const w = this.world;
    const roads = new MeshData();
    for (const e of c.edges) addRoad(roads, w, e);
    for (const n of c.nodes) {
      const edges = (this.junctions.get(n) ?? []).filter((e) => e.kind <= Kind.Service || e.kind === Kind.Link);
      if (edges.length >= 2) addJunction(roads, w, w.nodes[n], edges);
    }
    const creeks = new MeshData();
    for (const s of c.streams) addStream(creeks, w, w.streams[s]);
    for (const i of c.pools) {
      const ring = w.pools[i];
      const y = Math.max(...ring.map((p) => w.terrain.heightAt(p.x, p.z))) + 0.14;
      for (const [a, b, k] of triangulate(ring)) {
        const pts: V[] = [ring[a], ring[b], ring[k]].map((p) => [p.x, y, p.z]);
        const up = (pts[1][2] - pts[0][2]) * (pts[2][0] - pts[0][0]) - (pts[1][0] - pts[0][0]) * (pts[2][2] - pts[0][2]);
        roads.polygon(up > 0 ? pts : pts.reverse(), [0x4fb7c9, 0x6cc9d8, 0x4fb7c9]);
      }
    }
    const solid = new MeshData();
    // Simple buildings for the distance, in their own entity so detailed ones can replace them.
    const simple = new MeshData();
    const lit = new MeshData();
    for (const i of c.buildings) addBuilding(simple, w.buildings[i], i, lit);
    for (const p of c.props) solid.append(placed(propModel(p.kind), p.x, w.ground(p.x, p.z, 1e4).y, p.z, p.yaw));
    // Pitches and playgrounds on the ground, and the parks' equipment, benches and tables.
    const size = CHUNK_CELLS * w.terrain.cell;
    const inChunk = (p: Point) => Math.abs(p.x - c.center.x) <= size / 2 && Math.abs(p.z - c.center.z) <= size / 2;
    roads.append(parkGround(w, this.parks, inChunk));
    for (const p of c.pieces) solid.append(placed(pieceModel(p), p.x, w.terrain.heightAt(p.x, p.z), p.z, p.yaw));
    const entity = new Entity(`Detail ${c.ci},${c.cj}`);
    if (roads.vertexCount) {
      const mesh = toMesh(this.app.graphicsDevice, roads);
      entity.addComponent('render', {
        meshInstances: [new MeshInstance(mesh, roadSurfaceMaterial())],
        castShadows: false,
      });
    }
    if (solid.vertexCount) entity.addChild(meshEntity(this.app.graphicsDevice, 'Props', solid));
    const far = new Entity('Far buildings');
    if (simple.vertexCount) far.addChild(meshEntity(this.app.graphicsDevice, 'Buildings', simple));
    if (lit.vertexCount) far.addChild(meshEntity(this.app.graphicsDevice, 'Lit windows', lit, { castShadows: false, material: windowMaterial() }));
    far.enabled = !c.homes;
    entity.addChild(far);
    c.far = far;
    if (creeks.vertexCount && this.creekMaterial) {
      const e = new Entity('Creeks');
      e.addComponent('render', {
        meshInstances: [new MeshInstance(toMesh(this.app.graphicsDevice, creeks), this.creekMaterial)],
        castShadows: false,
      });
      entity.addChild(e);
    }
    this.root.addChild(entity);
    c.detail = entity;
    this.buildFurniture(c);
  }

  /** The chunk's standing streetlights and signs, with the lamps' glow for night. */
  private buildFurniture(c: Chunk) {
    c.furniture?.destroy();
    c.furniture = null;
    if (!c.detail) return;
    const standing = c.poles.filter((p) => p.state === 'up');
    if (!standing.length) return;
    const entity = new Entity('Street furniture');
    const solid = new MeshData();
    const glow = new MeshData();
    const lens = new MeshData();
    lens.box(0, 5.725, -1.25, 0.3, 0.03, 0.46, 0xfff0c8);
    for (const p of standing) {
      solid.append(placed(poleModel(p.kind), p.x, p.y, p.z, p.yaw));
      if (p.kind === 'streetlight') glow.append(placed(lens, p.x, p.y, p.z, p.yaw));
    }
    entity.addChild(meshEntity(this.app.graphicsDevice, 'Poles', solid));
    if (glow.vertexCount) {
      const lamps = meshEntity(this.app.graphicsDevice, 'Streetlight glow', glow, {
        castShadows: false,
        receiveShadows: false,
        material: glowMaterial(),
      });
      lamps.enabled = night.on;
      this.glows.add(lamps);
      lamps.on('destroy', () => this.glows.delete(lamps));
      entity.addChild(lamps);
    }
    c.detail.addChild(entity);
    c.furniture = entity;
  }

  /** A parked car's look: in full, or a simple painted shape for the distance. */
  private parkedModel(s: ParkedSpot, full: boolean) {
    const key = `${s.style}-${s.paint}-${full ? 1 : 0}`;
    let m = this.parkedModels.get(key);
    if (!m) {
      const spec = specs[s.style] as CarSpec;
      m = new MeshData();
      if (full) {
        const model = carModel(spec, s.paint);
        m.append(model.body);
        for (const w of model.wheels) m.append(model.wheel, ([x, y, z]) => [x + w.position[0], y + w.position[1], z + w.position[2]]);
      } else {
        const h = spec.height;
        m.box(0, spec.clearance + (h - spec.clearance) * 0.3, 0, spec.width, (h - spec.clearance) * 0.6, spec.length, s.paint);
        m.box(0, h * 0.8, spec.length * 0.05, spec.width * 0.85, h * 0.4, spec.length * 0.5, 0x3a4a55);
      }
      this.parkedModels.set(key, m);
    }
    return m;
  }

  /** The chunk's parked cars that aren't real vehicles right now, as one mesh. */
  private buildParked(c: Chunk, full: boolean) {
    c.parkedEntity?.destroy();
    c.parkedEntity = null;
    c.parkedFull = full;
    if (!c.detail) return;
    const live = this.parkedCars?.live;
    const mesh = new MeshData();
    for (const s of c.parked) if (!live?.has(s.id)) mesh.append(placed(this.parkedModel(s, full), s.x, this.world.terrain.heightAt(s.x, s.z), s.z, s.yaw));
    const entity = new Entity('Parked cars');
    if (mesh.vertexCount) entity.addChild(meshEntity(this.app.graphicsDevice, 'Parked', mesh));
    c.detail.addChild(entity);
    c.parkedEntity = entity;
  }

  /** Parked cars that became real vehicles or went back to scenery: redraw their chunks. */
  private updateParked() {
    const p = this.parkedCars;
    if (!p?.changed.size) return;
    const dirty = new Set<Chunk>();
    for (const id of p.changed) {
      const c = this.parkedChunk.get(id);
      if (c?.parkedEntity) dirty.add(c);
    }
    p.changed.clear();
    for (const c of dirty) this.buildParked(c, c.parkedFull);
  }

  /** Poles that fell or stood up: rebuild their chunks, and tip the falling ones over. */
  private updateFurniture() {
    const f = this.furniture;
    if (!f) return;
    const dirty = new Set<Chunk>();
    for (const p of f.changed) {
      const c = this.poleChunk.get(p);
      if (c) dirty.add(c);
      if (p.state === 'up') {
        this.fallen.get(p)?.destroy();
        this.fallen.delete(p);
      } else if (!this.fallen.has(p) && p.kind !== 'signal') {
        const e = meshEntity(this.app.graphicsDevice, 'Fallen ' + p.kind, poleModel(p.kind));
        this.root.addChild(e);
        this.fallen.set(p, e);
      }
    }
    f.changed.clear();
    for (const c of dirty) this.buildFurniture(c);
    // Tilt each one about the line across its fall, after turning it to face its street.
    const yaw = new Quat(),
      tilt = new Quat();
    for (const [p, e] of this.fallen) {
      e.setPosition(p.x, p.y, p.z);
      yaw.setFromAxisAngle(Vec3.UP, (p.yaw * 180) / Math.PI);
      tilt.setFromAxisAngle(new Vec3(p.fallZ, 0, -p.fallX), (p.angle * 180) / Math.PI);
      e.setRotation(tilt.mul(yaw));
    }
  }

  /** Builds the chunk's buildings in full detail, front doors toward the nearest street. */
  private buildHomes(c: Chunk) {
    const w = this.world;
    const mesh = new MeshData();
    const lit = new MeshData();
    for (const i of c.buildings) {
      const b = w.buildings[i];
      const front = w.streetNear((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2, 60);
      addDetailedBuilding(mesh, b, i, { lit, front });
    }
    const entity = new Entity(`Homes ${c.ci},${c.cj}`);
    if (mesh.vertexCount) entity.addChild(meshEntity(this.app.graphicsDevice, 'Detailed buildings', mesh));
    if (lit.vertexCount) entity.addChild(meshEntity(this.app.graphicsDevice, 'Lit windows', lit, { castShadows: false, material: windowMaterial() }));
    this.root.addChild(entity);
    c.homes = entity;
    if (c.far) c.far.enabled = false;
  }

  private dropTrees(c: Chunk) {
    if (!c.trees) return;
    c.trees.destroy();
    c.trees = null;
    for (const vb of c.buffers) vb.destroy();
    c.buffers = [];
  }

  private treeMesh(kind: TreeKind, variant: number, far = false) {
    const key = kind + variant + (far ? 'far' : '');
    let mesh = this.treeMeshes.get(key);
    if (!mesh) {
      mesh = toMesh(this.app.graphicsDevice, far ? treeFarModel(kind, variant) : treeModel(kind, variant));
      // Shared by many chunks: keep it alive when a chunk releases its instances.
      mesh.incRefCount();
      this.treeMeshes.set(key, mesh);
    }
    return mesh;
  }

  private buildTrees(c: Chunk, far: boolean) {
    const size = CHUNK_CELLS * this.world.terrain.cell;
    const minX = c.center.x - size / 2,
      minZ = c.center.z - size / 2;
    const groups = new Map<string, number[]>();
    let top = 0,
      bottom = Infinity;
    const m = new Mat4(),
      q = new Quat();
    for (const t of this.forest.within(minX, minZ, minX + size - 0.01, minZ + size - 0.01)) {
      const key = t.kind + '|' + (t.variant % 2);
      let list = groups.get(key);
      if (!list) groups.set(key, (list = []));
      q.setFromEulerAngles(0, (t.yaw * 180) / Math.PI, 0);
      m.setTRS(new Vec3(t.x, t.y - 0.2, t.z), q, new Vec3(t.spread, t.scale, t.spread));
      list.push(...m.data);
      top = Math.max(top, t.y + t.height);
      bottom = Math.min(bottom, t.y);
    }
    const entity = new Entity(`Trees ${c.ci},${c.cj}`);
    const instances: MeshInstance[] = [];
    const aabb = new BoundingBox(
      new Vec3(c.center.x, (top + bottom) / 2, c.center.z),
      new Vec3(size / 2 + 20, Math.max(5, (top - bottom) / 2 + 5), size / 2 + 20),
    );
    for (const [key, data] of groups) {
      const [kind, variant] = key.split('|');
      const vb = new VertexBuffer(this.app.graphicsDevice, this.instanceFormat, data.length / 16, {
        usage: BUFFER_STATIC,
        data: new Float32Array(data),
      });
      const instance = new MeshInstance(this.treeMesh(kind as TreeKind, Number(variant), far), lowPolyMaterial());
      instance.setInstancing(vb, true);
      instances.push(instance);
      c.buffers.push(vb);
    }
    if (instances.length) {
      entity.addComponent('render', { meshInstances: instances, castShadows: this.quality.shadows > 0, receiveShadows: true });
      // Cull the whole chunk by its bounds; the render component owns the custom box.
      entity.render!.customAabb = aabb;
    }
    this.root.addChild(entity);
    c.trees = entity;
    c.farTrees = far;
  }

  // ---------------------------------------------------------------------------------------
  // Static set pieces

  private buildSky() {
    const sky = new MeshData();
    const zenith = 0x4f8fcf,
      horizon = 0xd4e6ea;
    const rings = 9,
      segments = 18,
      radius = 9000;
    for (let i = 0; i < rings; i++)
      for (let j = 0; j < segments; j++) {
        const p = (k: number, l: number): V => {
          const el = ((k / rings) * Math.PI) / 2 - 0.12;
          const az = (l / segments) * Math.PI * 2;
          return [Math.cos(el) * Math.cos(az) * radius, Math.sin(el) * radius, Math.cos(el) * Math.sin(az) * radius];
        };
        const color = (k: number) => mix(horizon, zenith, Math.pow(Math.max(0, k / rings), 0.7));
        const quad = [p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)];
        sky.polygon(quad, [color(i), color(i + 1), color(i + 1), color(i)]);
      }
    const material = new StandardMaterial();
    material.useLighting = false;
    material.useFog = false;
    material.diffuse = new Color(0, 0, 0);
    material.emissiveVertexColor = true;
    material.vertexColorGamma = true;
    material.emissive = new Color(1, 1, 1);
    material.cull = CULLFACE_FRONT;
    material.update();
    this.skyMaterial = material;
    const entity = new Entity('Sky');
    entity.addComponent('render', {
      meshInstances: [new MeshInstance(toMesh(this.app.graphicsDevice, sky), material)],
      castShadows: false,
      receiveShadows: false,
    });
    this.root.addChild(entity);
    return entity;
  }

  private buildStars() {
    const stars = new MeshData();
    const radius = 8600;
    for (let k = 0; k < 700; k++) {
      const az = hash(k, 1, 53) * Math.PI * 2;
      const el = Math.asin(0.08 + 0.92 * hash(k, 2, 53));
      const size = 9 + hash(k, 3, 53) * 16;
      const brightness = 0.45 + 0.55 * hash(k, 4, 53);
      const c = new Vec3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)).mulScalar(radius);
      // A small triangle facing the center.
      const n = c.clone().normalize();
      const t = new Vec3().cross(n, Math.abs(n.y) > 0.9 ? Vec3.RIGHT : Vec3.UP).normalize().mulScalar(size);
      const b = new Vec3().cross(n, t).normalize().mulScalar(size);
      const pts: V[] = [
        [c.x + t.x, c.y + t.y, c.z + t.z],
        [c.x - t.x * 0.5 + b.x * 0.87, c.y - t.y * 0.5 + b.y * 0.87, c.z - t.z * 0.5 + b.z * 0.87],
        [c.x - t.x * 0.5 - b.x * 0.87, c.y - t.y * 0.5 - b.y * 0.87, c.z - t.z * 0.5 - b.z * 0.87],
      ];
      const shade = Math.round(255 * brightness);
      const color = (shade << 16) | (shade << 8) | Math.min(255, shade + 20);
      stars.polygon(pts, color);
      stars.polygon([pts[0], pts[2], pts[1]], color);
    }
    const material = starMaterial();
    material.emissiveVertexColor = true;
    material.update();
    const entity = new Entity('Stars');
    entity.addComponent('render', {
      meshInstances: [new MeshInstance(toMesh(this.app.graphicsDevice, stars), material)],
      castShadows: false,
      receiveShadows: false,
    });
    entity.enabled = false;
    this.root.addChild(entity);
    return entity;
  }

  private buildAirfield() {
    for (const af of this.world.airfields) this.buildField(af, af === this.world.airfield);
  }

  /** One airfield's apron, buildings and windsock. The main one also gets the control tower. */
  private buildField(af: Airfield, main: boolean) {
    const [a, b] = af.centerline;
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const u = { x: (b.x - a.x) / length, z: (b.z - a.z) / length };
    // The apron's far edge (corners 2 and 3) is away from the runway.
    const far = { x: (af.apron[2].x + af.apron[3].x) / 2, z: (af.apron[2].z + af.apron[3].z) / 2 };
    const near = { x: (af.apron[0].x + af.apron[1].x) / 2, z: (af.apron[0].z + af.apron[1].z) / 2 };
    const out = { x: far.x - near.x, z: far.z - near.z };
    const ol = Math.hypot(out.x, out.z);
    out.x /= ol;
    out.z /= ol;
    // Yaw that points a model's front (-z) toward the runway.
    const facing = Math.atan2(out.x, out.z);
    const y = af.apronElevation;
    // Apron pavement.
    const apron = new MeshData();
    const ring = af.apron;
    for (const [i, j, k] of triangulate(ring)) {
      const pts: V[] = [ring[i], ring[j], ring[k]].map((p) => [p.x, y + apronLift, p.z]);
      const up = (pts[1][2] - pts[0][2]) * (pts[2][0] - pts[0][0]) - (pts[1][0] - pts[0][0]) * (pts[2][2] - pts[0][2]);
      apron.polygon(up > 0 ? pts : pts.reverse(), 0x6a6e70);
    }
    this.props.append(apron);
    // The main field's pad runs on past the apron; a carved field's hangar stands on the apron.
    const back = main ? 16 : -14;
    const hangar = { x: far.x + out.x * back - u.x * 45, z: far.z + out.z * back - u.z * 45 };
    this.props.append(placed(propModel('hangar'), hangar.x, y + (main ? 0 : apronLift), hangar.z, facing));
    if (main) {
      const tower = { x: far.x + out.x * 10 + u.x * 70, z: far.z + out.z * 10 + u.z * 70 };
      this.props.append(placed(propModel('controlTower'), tower.x, y, tower.z, facing));
    }
    const pump = { x: far.x - out.x * 6 + u.x * 40, z: far.z - out.z * 6 + u.z * 40 };
    this.props.append(placed(propModel('fuelPump'), pump.x, y + apronLift, pump.z, facing));
    // Beside the runway: across from the apron on the main field, on the near shoulder elsewhere.
    const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
    const sock = main ? { x: mid.x + out.x * 60, z: mid.z + out.z * 60 } : { x: a.x + u.x * 80 + out.x * 20, z: a.z + u.z * 80 + out.z * 20 };
    this.props.append(placed(propModel('windsock'), sock.x, this.world.terrain.heightAt(sock.x, sock.z), sock.z, Math.atan2(-u.x, -u.z)));
    for (let k = 0; k < 3; k++) {
      const p = { x: far.x + out.x * (main ? 4 : -4) + u.x * (8 + k * 4), z: far.z + out.z * (main ? 4 : -4) + u.z * (8 + k * 4) };
      this.props.append(placed(propModel('picnicTable'), p.x, y + apronLift, p.z, facing + 0.3 * k));
    }
  }

  private buildGates(gates: Gate[]) {
    gates.forEach((g, i) => {
      const edge = i === 0 || i === gates.length - 1;
      const y = this.world.terrain.heightAt(g.x, g.z);
      this.props.append(
        placed(propModel('raceGate', 0, edge ? 0x2d6b5f : 0xd0773a), g.x, y, g.z, Math.atan2(-g.dx, -g.dz)),
      );
    });
  }

  private buildBoats() {
    const t = this.world.terrain;
    const [a, b] = this.world.airfield.centerline;
    let placedBoats = 0;
    for (let k = 0; k < 400 && placedBoats < 14; k++) {
      const x = 1400 + hash(k, 1, 31) * 3200,
        z = 1200 + hash(k, 2, 31) * 2600;
      if (t.heightAt(x, z) > -0.9) continue;
      const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
      if (Math.hypot(x - mid.x, z - mid.z) < 650) continue;
      if (this.boats.some((o) => Math.hypot(o.x - x, o.z - z) < 60)) continue;
      const entity = meshEntity(this.app.graphicsDevice, 'Sailboat', propModel('sailboat', k % 3));
      this.root.addChild(entity);
      this.boats.push({ entity, phase: k * 1.7, x, z, yaw: hash(k, 3, 31) * Math.PI * 2 });
      placedBoats++;
    }
  }

  private buildClouds() {
    const clouds = new MeshData();
    const t = this.world.terrain;
    for (let k = 0; k < 34; k++) {
      const x = t.minX - 1500 + hash(k, 1, 41) * (t.maxX - t.minX + 3000);
      const z = t.minZ - 1500 + hash(k, 2, 41) * (t.maxZ - t.minZ + 3000);
      const y = 1050 + hash(k, 3, 41) * 450;
      const size = 90 + hash(k, 4, 41) * 140;
      const white = { bottom: 0xd9e2e6, top: 0xffffff };
      clouds.blob(x, y, z, size, size * 0.28, size * 0.6, white, 7);
      clouds.blob(x + size * 0.5, y + size * 0.08, z + size * 0.1, size * 0.55, size * 0.25, size * 0.45, white, 6);
      clouds.blob(x - size * 0.55, y + size * 0.04, z - size * 0.15, size * 0.5, size * 0.22, size * 0.4, white, 6);
    }
    const entity = meshEntity(this.app.graphicsDevice, 'Clouds', clouds, { castShadows: false, receiveShadows: false });
    this.root.addChild(entity);
  }
}

export { treeKinds };
