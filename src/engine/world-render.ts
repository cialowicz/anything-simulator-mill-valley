// Draws Mill Valley: terrain chunks with distance-based detail, roads, buildings and creeks
// built per chunk as the camera approaches, an instanced forest, water, sky, clouds and the
// airfield, race and harbor props.
import { crownReach, treeWind } from './tree-wind';
import { exhibitSign, fenceMesh, helipadMesh } from '../world/models/mesozoic';
import { seawallMesh } from '../world/seawall';
import { airfieldFixtures, seaplaneBeaconPoles } from '../world/airfield-lights';
import { lighthouseLayout, lighthouseMesh } from '../world/lighthouse';
import { ridgeMesh } from '../world/lagunitas-mesh';
import { muirWoodsMesh } from '../world/muir-woods-mesh';
import { isStairs, stairsMesh } from '../world/stairs';
import { FernBed, fernReach } from './ferns';
import { TuftBed } from './grass-tufts';
import { HeroHQView } from './hero-hq-render';
import { parkLamps } from '../world/park-tour';
import { inSteps } from './startup';
import { fullParked, terrainLevel, treeLevel, treeMargin, type TreeLevel } from './chunk-levels';
import { bankFogPS } from './fog-layer';
import { cloudCutPS, softenClouds } from './soft';
import { fogRules } from '../gameplay/fog';
import { cloudMesh, skyDome } from '../world/cloud-mesh';
import { cloudLayout, type Cloud } from '../gameplay/cloud-shadows';
import {
  type AppBase,
  BLEND_NORMAL,
  BUFFER_STATIC,
  CULLFACE_FRONT,
  Color,
  Entity,
  LAYERID_SKYBOX,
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
import { MeshData, packPlaced, type PackedMesh, type Vec3 as V } from '../world/lowpoly';
import { Kind, type Airfield, type Building, type Edge, type MillValley, type Point } from '../world/map';
import { addBuilding, addDetailedBuilding, lampHalo, lightPool, streetlightPool } from '../world/building-mesh';
import { streetlightSurface } from '../world/street';
import { addJunction, addRoad, addStream, apronMesh, edgePieces } from '../world/road-mesh';
import { addSeasonLights, type YardTree } from '../world/holiday-lights';
import { halloweenRules, isMountainHomeInn } from '../gameplay/halloween';
import { CHUNK_CELLS, chunkCount, joinGeometry, terrainChunk } from '../world/terrain-mesh';
import { triangulate } from '../world/triangulate';
import { airfieldProps, launchProps, lookoutProps, mesozoicProps, signFoot, stableProps } from '../world/solids';
import { dockModel } from '../world/dock';
import { Forest, modelSize, treeKinds, type TreeKind } from '../world/trees';
import { boughWeights, groveStyle } from '../world/redwood-groves';
import { boundTreeDraws } from './tree-bounds';
import { autumnTreeTint, packAutumnTint } from '../world/autumn-foliage';
import type { Season } from '../net/town-clock';
import { carModel, propGround, propModel, treeFarModel, treeModel, type PropKind } from '../world/models';
import { autumnInstanceFormat, buildingMaterial, bulbGlowMaterial, darkWindowMaterial, glowMaterial, castShadowsUnder, designCastShadows, letGoOfCopy, propMaterial, colorChunkVersion, lowPolyMaterial, meshEntity, setAutumn, setCloseTrees, snowAlbedoPS, terrainMaterial, night, poolMaterial, toMesh, treeMaterial, windowMaterial } from './meshes';
import { leafEdges } from '../world/models/leaf-edges';
import { CloseTreeSet } from '../world/close-trees';
import { addCurbs } from '../world/curbs';
import { wallKind } from '../gameplay/surface-detail';
import { ChunkOrder } from './chunk-order';
import { runDetailSlice } from './detail-slice';
import { SwitchedLights } from './night-lights';
import { FarView } from './far-view';
import { LitWindows } from '../world/lit-windows';
import type { Sky } from '../gameplay/sky';
import type { Furniture, Pole } from '../gameplay/furniture';
import type { ParkedSpot } from '../gameplay/parked';
import { specs, type CarSpec } from '../gameplay/vehicles';
import { detailMargin, type Graphics } from '../settings';
import { parkGround, pieceModel, type ParkLayout, type Piece } from '../world/parks';

/** The terrain's level of detail past the detail radius: one vertex every 8 cells (40 m). */
const FAR_LOD = 8;
/**
 * Far out, the ground is drawn in blocks of this many chunks a side, each one mesh: 5,952
 * chunks were each a draw and a visibility check every frame (specs/35-graphics.md#frame-rate).
 * A block splits back into its chunks this far (m) past the reach of anything that changes with
 * distance, and joins up again once this much farther still.
 */
export const terrainBlocks = { size: 4, split: 150, join: 400 };
/** Building a chunk's detailed houses while playing: at most this long (ms) or this many buildings a frame. */
export const homesSlice = { ms: 4, buildings: 10 };

interface TerrainBlock {
  bi: number;
  bj: number;
  chunks: Chunk[];
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
  center: Point;
  /** Its chunks as one mesh, or null while they're drawn each on its own. */
  joined: Entity | null;
}

interface Chunk {
  ci: number;
  cj: number;
  center: Point;
  terrain: Entity | null;
  lod: number;
  wanted: number;
  /** The stretches of road in the chunk: a long road is cut where it crosses into the next. */
  edges: { edge: Edge; range?: { from: number; to: number } }[];
  nodes: number[];
  buildings: number[];
  pools: number[];
  streams: number[];
  /** Streetlights and signs standing in the chunk (signal poles are drawn with the signals). */
  poles: Pole[];
  /** The standing poles' mesh, inside `detail`, rebuilt when one falls or stands up. */
  furniture: Entity | null;
  /** Its detail is built, its furniture still to come (on a later frame while playing). */
  furnitureDue: boolean;
  /** Whether what it holds casts the sun's shadows, as last set; null once something new is built in it. */
  cast: boolean | null;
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
  richFronts?: boolean;
  /** The season's lights on those buildings, inside `homes`, and the season they're for. */
  festive: { entity: Entity; season: Season } | null;
  /** Park equipment, benches and tables standing in the chunk. */
  pieces: Piece[];
  trees: Entity | null;
  treeForm: TreeLevel;
  buffers: VertexBuffer[];
  /** Drawn as part of its block's one mesh, not on its own (`terrain` is null meanwhile). */
  joined: boolean;
}

/** The model for a pole of street furniture. */
const poleModel = (kind: Pole['kind']) => propModel(kind === 'signal' ? 'trafficSignal' : kind);

let roadMaterial: StandardMaterial | undefined;
/** Roads and paint draped on the ground, pulled toward the camera so the ground never shows through. */
export function roadSurfaceMaterial() {
  if (!roadMaterial) {
    roadMaterial = (lowPolyMaterial().clone() as StandardMaterial);
    roadMaterial.getShaderChunks('glsl').set('diffusePS', snowAlbedoPS('road', undefined, undefined, 'road'));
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

/** A streetlight's lens, lit at night, in the pole's frame. */
const lens = new MeshData();
lens.box(0, 5.725, -1.25, 0.3, 0.03, 0.46, 0xfff0c8);

/** A parked car's model, by style and paint, in full or as simple shapes. */
const parkedModelKey = (s: ParkedSpot, full: boolean) => `${s.style}-${s.paint}-${full ? 1 : 0}`;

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


/** The clouds' alpha test at a cover: those with 1 − appear below it are cut out. */
const cloudCut = (cover: number) => Math.max(0.002, 1 - cover);

/**
 * The sky dome's emission: its tinted gradient, blended toward the overcast deck's flat color
 * (linear, in `uSkyDeck.rgb`) by `uSkyDeck.a`, and behind the fog the camera is in: `uFogSky` is its
 * color (linear) and its depth straight up, deeper the lower you look.
 */
const skyDeckPS = `
uniform vec3 material_emissive;
uniform float material_emissiveIntensity;
uniform vec4 uSkyDeck;
uniform vec4 uFogSky;
void getEmission() {
  dEmission = material_emissive * material_emissiveIntensity;
  #ifdef STD_EMISSIVE_VERTEX
  dEmission *= saturate(vVertexColor.{STD_EMISSIVE_VERTEX_CHANNEL});
  #endif
  dEmission = mix(dEmission, uSkyDeck.rgb, uSkyDeck.a);
  if (uFogSky.a > 0.0) {
    float up = normalize(vPositionW - view_position).y;
    dEmission = mix(dEmission, uFogSky.rgb, 1.0 - exp(-pow(uFogSky.a / max(up, 0.01), ${fogRules.curve.toFixed(2)})));
  }
}
`;

export class WorldRenderer {
  private trackMaterial?: StandardMaterial;
  private readonly fogTint = new Color();
  private readonly skyFog = new Float32Array(4);
  private skyDeck?: number[];
  readonly root = new Entity('Mill Valley');
  private chunks: Chunk[] = [];
  /** The chunks nearest first, sorted again only once the camera has moved (see `ChunkOrder`). */
  private order = new ChunkOrder(this.chunks);
  /** The far view's ground version the terrain was last fitted to. */
  private groundSeen = -1;
  /** A chunk past every radius with nothing left to let go of (see `ChunkOrder`). */
  private readonly settled = (c: Chunk) => (c.joined || (!!c.terrain && c.lod === FAR_LOD)) && !c.detail && !c.homes && !c.trees;
  /** The far ground's blocks (see `terrainBlocks`). */
  private blocks: TerrainBlock[] = [];
  private treeMeshes = new Map<string, Mesh>();
  private treeAlternates = new Map<Mesh, Mesh>();
  /** The close trees' fuller crowns (specs/23-parks-and-trees.md#close-trees), and their instance buffers. */
  private closeSet = new CloseTreeSet();
  private closeTrees: Entity | null = null;
  /** Muir Woods' ferns, near the camera. */
  private ferns: FernBed | null = null;
  /** Grass tufts near the camera (specs/35-graphics.md#grass-tufts). */
  tufts: TuftBed | null = null;
  private closeBuffers: VertexBuffer[] = [];
  private sky: Entity;
  private skyMaterial!: StandardMaterial;
  /** The flowing-water material for creeks (set by the water renderer). */
  creekMaterial: Material | null = null;
  /** Windows and porch lights that switch through the night. */
  readonly lights: SwitchedLights;
  /** Ultra's view of the whole map past the radii (specs/35-graphics.md#ultra-everything-in-view). */
  readonly far: FarView;
  /** Streetlight glow per chunk, shown only at night. */
  private glows = new Set<Entity>();
  private props: MeshData;
  /** Poles lying down or falling, each its own entity. */
  private fallen = new Map<Pole, Entity>();
  private poleChunk = new Map<Pole, Chunk>();
  private parkedChunk = new Map<number, Chunk>();
  private parkedModels = new Map<string, MeshData>();
  private instanceFormat: VertexFormat;
  private autumnFormat: VertexFormat;
  private season: Season = 'summer';
  private junctions: Map<number, Edge[]>;
  private heroHQ: HeroHQView | null = null;
  /** Who's riding Hero Headquarters' elevator, for its cabins: others in its tube, and your own ride's height above the plaza. */
  liftRiders: () => { others: { x: number; y: number; z: number }[]; yours: number | null } = () => ({ others: [], yours: null });

  constructor(
    private readonly app: AppBase,
    private readonly world: MillValley,
    private readonly forest: Forest,
    private quality: Graphics,
    private readonly parks: ParkLayout = { pitches: [], playgrounds: [], pieces: [] },
    private readonly furniture?: Furniture,
    private readonly parkedCars?: { spots: ParkedSpot[]; live: Set<number>; changed: Set<number> },
  ) {
    app.root.addChild(this.root);
    this.lights = new SwitchedLights(app);
    this.far = new FarView(app, world, forest, this.lights);
    this.instanceFormat = VertexFormat.getDefaultInstancingFormat(app.graphicsDevice);
    this.autumnFormat = autumnInstanceFormat(app.graphicsDevice);
    setAutumn(app.graphicsDevice, false);
    this.junctions = this.nodeEdges();
    this.bucket();
    this.sky = this.buildSky();
    this.props = new MeshData();
    this.buildAirfield();
    // Gardner Lookout's cabin and launches, the same spots the physics makes solid.
    if (this.world.lookout)
      for (const p of lookoutProps(this.world.lookout, (x, z) => this.world.terrain.heightAt(x, z))) this.props.append(placed(propModel(p.kind, p.variant), p.x, p.y, p.z, p.yaw));
    // Mayor's Lookout's launch (specs/43-flight-challenges.md#more-launches).
    if (this.world.mayorsLaunch)
      for (const p of launchProps(this.world.mayorsLaunch, (x, z) => this.world.terrain.heightAt(x, z))) this.props.append(placed(propModel(p.kind, p.variant), p.x, p.y, p.z, p.yaw));
    // Horse Hill's stable (specs/44-horses.md#the-stable).
    if (this.world.stable)
      for (const p of stableProps(this.world.stable, (x, z) => this.world.terrain.heightAt(x, z))) this.props.append(placed(propModel(p.kind), p.x, p.y, p.z, p.yaw));
    this.buildPark();
    this.buildClouds();
    if (world.muirWoods) this.ferns = new FernBed(app, this.root, world.muirWoods, world);
    this.setQuality(quality);
    // In pieces by ground square: as one mesh its bounds spanned the map, and the sun's
    // shadow camera, fitting its depth to them, lost every shadow near the ground.
    for (const part of this.props.split(500)) this.root.addChild(meshEntity(app.graphicsDevice, 'Airfield and race props', part, { material: propMaterial() }));
    // Hero Headquarters (specs/53-hero-headquarters.md).
    if (world.hq) {
      this.heroHQ = new HeroHQView(app.graphicsDevice, world.hq, (x, z) => world.terrain.heightAt(x, z));
      this.root.addChild(this.heroHQ.root);
    }
    // The chunks keep no copy of their geometry, so a graphics reset rebuilds them.
    app.graphicsDevice.on('devicerestored', () => this.rebuildChunks());
  }

  /**
   * Switches the rendered season (specs/52-autumn.md): flips autumn foliage via one uniform and
   * updates loaded terrain chunks in place whenever moving to or from autumn's dry ground palette.
   * The old season's lights on the houses go at once; the new one's come over the next updates.
   */
  setSeason(season: Season) {
    if (season === this.season) return;
    const beforeAutumn = this.season === 'autumn';
    const nextAutumn = season === 'autumn';
    this.season = season;
    this.tufts?.setSeason(season);
    for (const c of this.chunks) this.dropFestive(c);
    setAutumn(this.app.graphicsDevice, nextAutumn);
    if (beforeAutumn !== nextAutumn) {
      this.detailJob = null;
      const mhi = halloweenRules.mountainHomeInn;
      const size = CHUNK_CELLS * this.world.terrain.cell;
      for (const b of this.blocks) if (b.joined) this.joinBlock(b);
      for (const c of this.chunks) {
        if (c.terrain && c.lod > 0) this.setTerrain(c, c.lod);
        // Rebuild the chunk containing Mountain Home Inn so its OSM box swaps cleanly for the open walk-through haunted house.
        if (Math.abs(c.center.x - mhi.x) <= size && Math.abs(c.center.z - mhi.z) <= size) {
          if (c.homes) {
            c.homes.destroy();
            c.homes = null;
            c.festive = null;
          }
          if (c.detail) {
            c.detail.destroy();
            c.detail = null;
            c.far = null;
            c.furniture = null;
          }
        }
      }
    }
  }

  /**
   * Drops every chunk's geometry, which the graphics reset lost and the engine can't restore
   * (specs/35-graphics.md#memory). The next update builds the terrain around the camera at once
   * and the rest over the following frames, as on arrival.
   */
  rebuildChunks() {
    this.order.invalidate();
    this.far.drop();
    this.dropCloseTrees();
    this.dropHomesJob();
    this.detailJob = null;
    for (const b of this.blocks) {
      b.joined?.destroy();
      b.joined = null;
    }
    for (const c of this.chunks) {
      this.dropTrees(c);
      c.terrain?.destroy();
      c.terrain = null;
      c.joined = false;
      c.lod = 0;
      c.homes?.destroy();
      c.homes = null;
      c.festive = null;
      c.detail?.destroy();
      c.detail = null;
      c.far = null;
      c.furniture = null;
      c.parkedEntity = null;
    }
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
          furnitureDue: false,
          cast: null,
          parked: [],
          parkedEntity: null,
          parkedFull: false,
          props: [],
          detail: null,
          far: null,
          homes: null,
          festive: null,
          pieces: [],
          trees: null,
          treeForm: 'usual',
          buffers: [],
          joined: false,
        });
    const B = terrainBlocks.size;
    for (let bj = 0; bj * B < down; bj++)
      for (let bi = 0; bi * B < across; bi++) {
        const chunks: Chunk[] = [];
        for (let cj = bj * B; cj < Math.min(down, (bj + 1) * B); cj++) for (let ci = bi * B; ci < Math.min(across, (bi + 1) * B); ci++) chunks.push(this.chunks[cj * across + ci]);
        const minX = t.minX + bi * B * size,
          minZ = t.minZ + bj * B * size,
          maxX = Math.min(t.maxX, minX + B * size),
          maxZ = Math.min(t.maxZ, minZ + B * size);
        this.blocks.push({ bi, bj, chunks, minX, minZ, maxX, maxZ, center: { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 }, joined: null });
      }
    const at = (p: Point) => {
      const ci = Math.min(across - 1, Math.max(0, Math.floor((p.x - t.minX) / size)));
      const cj = Math.min(down - 1, Math.max(0, Math.floor((p.z - t.minZ) / size)));
      return this.chunks[cj * across + ci];
    };
    const w = this.world;
    // Each chunk draws its own stretch of every road through it, so a long road (or a runway,
    // just its two ends) shows wherever it's in range, not only near its middle.
    const origin = { x: t.minX, z: t.minZ };
    for (const edge of w.edges) {
      const pieces = edgePieces(edge, size, origin);
      if (pieces.length === 1) {
        at(edge.points[0]).edges.push({ edge });
        continue;
      }
      for (const { from, to, ci, cj } of pieces)
        this.chunks[Math.min(down - 1, Math.max(0, cj)) * across + Math.min(across - 1, Math.max(0, ci))].edges.push({ edge, range: { from, to } });
    }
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

  /** The building the last `update` saw wanting doing past its budget, about (some only turns up once what it stands on is built). */
  left = 0;

  /** Builds or swaps chunk content around the camera. Call every frame. */
  update(camera: Vec3, budget = 2) {
    const felled = this.forest.changed.length > 0;
    this.refellTrees();
    this.updateCloseTrees(camera, felled);
    this.repackSnow();
    this.sky.setPosition(camera.x, 0, camera.z);
    this.ferns?.update(camera);
    this.tufts?.update(camera, camera.y - this.world.terrain.heightAt(camera.x, camera.z));
    if (this.heroHQ) {
      this.heroHQ.update(camera);
      const riders = this.liftRiders();
      this.heroHQ.cabinsAt(riders.others, riders.yours);
    }
    for (const g of this.glows) g.enabled = night.on;
    this.updateFurniture();
    this.updateParked();
    const q = this.quality;
    // Distance to a chunk's nearest corner, roughly: its center less half its diagonal.
    const half = CHUNK_CELLS * this.world.terrain.cell * Math.SQRT1_2;
    // Past the farthest radius where anything is built or let go, a chunk only keeps its
    // 40 m terrain, so only the chunks within it (and any still to settle) are looked at.
    const reach = Math.max(q.fineTerrain, q.detail + detailMargin, q.close + 150, q.trees + treeMargin) + half;
    this.updateBlocks(camera, reach);
    const ranked = this.order.around(camera, reach, this.settled);
    let work = 0,
      left = 0;
    /** Whether a job that wants doing fits this call's budget; one that doesn't is counted as left. */
    const job = () => (work < budget ? (work++, true) : (left++, false));
    // Houses part built go on being built first; another chunk's start once they're done.
    const whole = budget > 2;
    let homesWanted = false, detailWanted = false;
    const shadowReach = this.shadowReach();
    // The far view's ground changed: fit every chunk to it once.
    if (this.far.groundVersion !== this.groundSeen) {
      this.groundSeen = this.far.groundVersion;
      for (const c of this.chunks) this.fitGround(c);
      for (const b of this.blocks) this.fitBlock(b);
    }
    for (const c of ranked) {
      const d = Math.max(0, Math.hypot(c.center.x - camera.x, c.center.z - camera.z) - half);
      // Full 5 m detail close by, 10 m to the edge of the detail radius, 40 m beyond.
      c.wanted = terrainLevel(d, c.lod, q, FAR_LOD);
      // A chunk without terrain gets it whatever the budget, so the ground reaches the view's edge.
      if (c.lod !== c.wanted && (!c.terrain ? (work++, true) : job())) this.setTerrain(c, c.wanted);
      const furnitureDue = c.furnitureDue;
      if (d < q.detail && !c.detail) {
        // Keep at most one unfinished set of road meshes. A turn away
        // discards it below. Loading can finish a whole chunk immediately.
        const mine = this.detailJob?.c === c;
        detailWanted ||= mine;
        if (!whole && this.detailJob && !mine) left++;
        else if (job() && !this.buildDetail(c, whole)) {
          detailWanted = true;
          left++;
        }
        if (!c.detail) left += (c.parked.length ? 1 : 0) + (d < q.close && c.buildings.length ? 1 : 0);
      } else if (d > q.detail + detailMargin && c.detail) {
        c.detail.destroy();
        c.detail = null;
        c.far = null;
        c.furniture = null;
        c.furnitureDue = false;
        c.parkedEntity = null;
      }
      // Its streetlights and signs a frame after the rest (their lamps' pools took 10 ms or more).
      if (c.detail && furnitureDue && job()) this.buildFurniture(c);
      // Parked cars: in full close by, as simple shapes farther out, within the detail radius.
      const fullCars = fullParked(d, c.parkedEntity ? c.parkedFull : null, q.close);
      if (c.detail && c.parked.length && (!c.parkedEntity || c.parkedFull !== fullCars) && job()) {
        // While playing, the cars' models are made one a frame first (a new one took 20 ms).
        if (whole || this.parkedModelsReady(c, fullCars)) this.buildParked(c, fullCars);
        else left++;
      }
      // Buildings close by in full detail; simple ones take over again a little farther out.
      // When changing presets, keep the previous batch visible until the
      // replacement is complete. Retain the normal per-frame work budget.
      const refresh = c.homes && c.richFronts !== q.richFronts;
      if (d < q.close + (refresh ? 150 : 0) && c.detail && (!c.homes || refresh) && c.buildings.length) {
        // While playing a chunk's houses are built a few at a time; loading builds them whole.
        const mine = this.homesJob?.c === c;
        homesWanted ||= mine;
        if (!whole && this.homesJob && !mine) left++;
        else if (job() && !this.buildHomes(c, whole)) {
          homesWanted = true;
          left++;
        }
      } else if (c.homes && c.festive?.season !== this.season && d <= q.close + 150) {
        // The season changed: its lights go up on the houses already standing.
        if (job()) this.buildFestive(c);
      } else if (d > q.close + 150 && c.homes) {
        c.homes.destroy();
        c.homes = null;
        c.festive = null;
        if (c.far) c.far.enabled = true;
      }
      const form = treeLevel(d, c.trees ? c.treeForm : null, q.trees);
      if (!form) {
        if (c.trees) this.dropTrees(c);
      } else if (!c.trees) {
        if (job()) this.buildTrees(c, form);
      } else if (c.treeForm !== form) {
        for (const draw of c.trees.render?.meshInstances ?? []) draw.mesh = this.treeAlternates.get(draw.mesh!)!;
        c.treeForm = form;
      }
      this.fitShadows(c, d < shadowReach);
      this.fitGround(c);
    }
    // The chunk whose houses were being built doesn't want them any more (you went the other way).
    if (this.homesJob && !homesWanted) this.dropHomesJob();
    if (this.detailJob && !detailWanted) this.detailJob = null;
    this.left = left;
    return work;
  }

  /** Lets what a chunk holds cast shadows (as each was made to) or not. */
  private fitShadows(c: Chunk, cast: boolean) {
    if (c.cast === cast) return;
    c.cast = cast;
    for (const e of [c.detail, c.homes, c.trees]) castShadowsUnder(e, cast);
  }

  /** Past the roads built around you, the far view's ground has them painted on. */
  private fitGround(c: Chunk) {
    const instance = c.terrain?.render?.meshInstances[0];
    if (!instance) return;
    const want = (!c.detail && this.far.groundFor(c.center)) || terrainMaterial();
    if (instance.material !== want) instance.material = want;
  }

  private fitBlock(b: TerrainBlock) {
    const instance = b.joined?.render?.meshInstances[0];
    if (!instance) return;
    // A block lies within one of the far view's road pictures (10.24 km, 32 chunks across).
    const want = this.far.groundFor(b.center) || terrainMaterial();
    if (instance.material !== want) instance.material = want;
  }

  /**
   * Joins the far ground's blocks into one mesh each once every chunk in one is far enough out
   * to hold nothing but its coarsest ground, and splits a block back into its chunks as the
   * camera nears it, before any of them needs more. The joined mesh is the chunks' own meshes,
   * skirts and all, so it looks the same.
   */
  private updateBlocks(camera: Vec3, reach: number) {
    let split = false;
    for (const b of this.blocks) {
      const dx = Math.max(b.minX - camera.x, 0, camera.x - b.maxX),
        dz = Math.max(b.minZ - camera.z, 0, camera.z - b.maxZ);
      const d = Math.hypot(dx, dz);
      if (b.joined) {
        if (d < reach + terrainBlocks.split) {
          this.splitBlock(b);
          split = true;
        }
      } else if (d > reach + terrainBlocks.join && b.chunks.every((c) => !c.detail && !c.homes && !c.trees)) this.joinBlock(b);
    }
    // Its chunks need to be looked at again.
    if (split) this.order.invalidate();
  }

  private joinBlock(b: TerrainBlock) {
    const t = this.world.terrain;
    const g = joinGeometry(b.chunks.map((c) => terrainChunk(t, c.ci, c.cj, FAR_LOD, this.season)));
    const entity = meshEntity(this.app.graphicsDevice, `Terrain block ${b.bi},${b.bj}`, terrainMesh(this.app, g), {
      castShadows: false,
      letGo: true,
      material: terrainMaterial(),
    });
    this.root.addChild(entity);
    b.joined?.destroy();
    b.joined = entity;
    this.fitBlock(b);
    for (const c of b.chunks) {
      c.terrain?.destroy();
      c.terrain = null;
      c.lod = FAR_LOD;
      c.joined = true;
    }
  }

  private splitBlock(b: TerrainBlock) {
    // Each chunk drawn on its own before the block goes, so no frame shows a hole.
    for (const c of b.chunks) {
      c.joined = false;
      this.setTerrain(c, FAR_LOD);
      this.fitGround(c);
    }
    b.joined?.destroy();
    b.joined = null;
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

  /**
   * Blends the sky dome toward the overcast deck's color (sRGB), by `share` 0–1
   * (specs/35-graphics.md#cloud-cover).
   */
  setSkyDeck([r, g, b]: [number, number, number], share: number) {
    const deck = this.skyDeck ??= [0, 0, 0, 0];
    deck[0] = Math.pow(Math.max(0, r), 2.2);
    deck[1] = Math.pow(Math.max(0, g), 2.2);
    deck[2] = Math.pow(Math.max(0, b), 2.2);
    deck[3] = Math.max(0, Math.min(1, share));
    this.skyMaterial.setParameter('uSkyDeck', deck);
    this.cloudMaterial?.setParameter('uSkyDeck', deck);
  }

  /** Tints the sky dome for the time of day (the stars and moon are the night sky's). */
  setSky(sky: Sky) {
    const m = this.skyMaterial;
    const [r, g, b] = sky.skyTint;
    if (Math.abs(m.emissive.r - r) + Math.abs(m.emissive.g - g) + Math.abs(m.emissive.b - b) > 0.004) {
      m.emissive = new Color(r, g, b);
      m.update();
    }
  }

  /** Darkens the roads and makes them shine when they're wet (see specs/35-graphics.md#wet-roads). */
  setWetness(look: { darken: number; gloss: number }) {
    const m = roadSurfaceMaterial();
    const shade = 1 - look.darken,
      gloss = 0.22 + look.gloss;
    this.wetMaterial(m, shade, gloss);
    if (this.trackMaterial) this.wetMaterial(this.trackMaterial, shade, gloss);
  }

  private wetMaterial(m: StandardMaterial, shade: number, gloss: number) {
    if (Math.abs(m.diffuse.r - shade) < 0.005 && Math.abs(m.gloss - gloss) < 0.005) return;
    m.diffuse.set(shade, shade, shade);
    m.gloss = gloss;
    m.update();
  }

  /**
   * Switches the detail radii and tree shadows, and Ultra's far view; chunks follow as the
   * camera moves. The sky moves out to the edge of what's drawn.
   */
  setQuality(quality: Graphics) {
    this.quality = quality;
    if (this.ferns) this.ferns.reach = fernReach(quality.close);
    if (quality.richFronts) this.tufts ??= new TuftBed(this.app, this.root, this.world, this.parks, this.season);
    if (this.tufts) this.tufts.on = quality.richFronts;
    for (const c of this.chunks)
      if (c.trees?.render) {
        designCastShadows(c.trees.render, quality.shadows > 0);
        c.cast = null;
      }
    setCloseTrees(this.app.graphicsDevice, quality.closeTrees);
    if (!quality.closeTrees) this.dropCloseTrees();
    this.far.setEnabled(quality.far, { buildings: quality.detail, trees: quality.trees });
    const k = quality.view / 9500;
    this.sky.setLocalScale(k, k, k);
  }

  /** Builds the far view for at most `budget` milliseconds and `steps` steps; call every frame after `update`. */
  updateFar(camera: { x: number; y: number; z: number }, budget = 4, steps = 8) {
    this.far.update(camera, budget, steps);
  }

  /** One batch of building near a point, a few chunks: how much it did, 0 once nothing's left. */
  primeStep(camera: Vec3) {
    return this.update(camera, 4);
  }

  /**
   * Builds everything near a point a few chunks at a time, with a breath between, so loading's
   * garbage is collected as it goes instead of piling up (specs/35-graphics.md#memory).
   */
  primeInSteps(camera: Vec3) {
    return inSteps(() => this.primeStep(camera));
  }

  private setTerrain(c: Chunk, lod: number) {
    const g = terrainChunk(this.world.terrain, c.ci, c.cj, lod, this.season);
    const entity = meshEntity(this.app.graphicsDevice, `Terrain ${c.ci},${c.cj}`, terrainMesh(this.app, g), {
      castShadows: false,
      letGo: true,
      material: terrainMaterial(),
    });
    this.root.addChild(entity);
    c.terrain?.destroy();
    c.terrain = entity;
    c.lod = lod;
  }

  private detailJob: { c: Chunk; steps: Generator<void> } | null = null;

  private buildDetail(c: Chunk, whole: boolean) {
    if (this.detailJob?.c !== c) this.detailJob = { c, steps: this.detailSteps(c) };
    if (!runDetailSlice(this.detailJob.steps, whole)) return false;
    this.detailJob = null;
    if (whole) this.buildFurniture(c);
    else c.furnitureDue = true;
    return true;
  }

  /** Yield only while working in ordinary arrays. Upload and attach the
   * finished chunk together so cancelled work needs no GPU cleanup. */
  private *detailSteps(c: Chunk): Generator<void> {
    const w = this.world;
    const roads = new MeshData();
    // The Dipsea's stairs are drawn as stairs, with the props.
    let pieces = 0;
    for (const { edge, range } of c.edges) {
      if (!isStairs(edge)) addRoad(roads, w, edge, range);
      if (++pieces % 4 === 0) yield;
    }
    for (const n of c.nodes) {
      const edges = (this.junctions.get(n) ?? []).filter((e) => e.kind <= Kind.Service || e.kind === Kind.Link);
      if (edges.length >= 2) addJunction(roads, w, w.nodes[n], edges);
    }
    const creeks = new MeshData();
    for (const s of c.streams) {
      addStream(creeks, w, w.streams[s]);
      yield;
    }
    for (const i of c.pools) {
      const ring = w.pools[i];
      const y = w.poolLevels[i];
      for (const [a, b, k] of triangulate(ring)) {
        const pts: V[] = [ring[a], ring[b], ring[k]].map((p) => [p.x, y, p.z]);
        const up = (pts[1][2] - pts[0][2]) * (pts[2][0] - pts[0][0]) - (pts[1][0] - pts[0][0]) * (pts[2][2] - pts[0][2]);
        roads.polygon(up > 0 ? pts : pts.reverse(), [0x4fb7c9, 0x6cc9d8, 0x4fb7c9]);
      }
    }
    if (roads.vertexCount) yield;
    // Simple buildings for the distance, in their own entity so detailed ones can replace them.
    const simple = new MeshData();
    const lit = new LitWindows(),
      spill = new LitWindows();
    for (const i of c.buildings) {
      const b = w.buildings[i];
      if (this.season === 'autumn' && isMountainHomeInn(b)) continue;
      addBuilding(simple, b, i, lit, spill);
      if (++pieces % 16 === 0) yield;
    }
    // Reefs, kelp and the wreck on the bay floor, under the winter ice; then the parks' equipment,
    // benches and tables (packed straight into arrays: specs/35-graphics.md#frame-rate).
    const solid = packPlaced([
      ...c.props.map((p) => ({ mesh: propModel(p.kind), x: p.x, y: propGround(w, p.kind, p.x, p.z), z: p.z, yaw: p.yaw })),
      ...c.pieces.map((p) => ({ mesh: pieceModel(p), x: p.x, y: w.terrain.heightAt(p.x, p.z), z: p.z, yaw: p.yaw })),
    ]);
    // Pitches and playgrounds on the ground.
    const size = CHUNK_CELLS * w.terrain.cell;
    const inChunk = (p: Point) => Math.abs(p.x - c.center.x) <= size / 2 && Math.abs(p.z - c.center.z) <= size / 2;
    roads.append(parkGround(w, this.parks, inChunk));
    if (roads.vertexCount || solid.vertexCount || simple.vertexCount) yield;
    const entity = new Entity(`Detail ${c.ci},${c.cj}`);
    if (roads.vertexCount) {
      const mesh = toMesh(this.app.graphicsDevice, roads);
      letGoOfCopy(mesh);
      entity.addComponent('render', {
        meshInstances: [new MeshInstance(mesh, roadSurfaceMaterial())],
        castShadows: false,
      });
    }
    if (solid.vertexCount) entity.addChild(meshEntity(this.app.graphicsDevice, 'Props', toMesh(this.app.graphicsDevice, solid), { letGo: true, material: propMaterial() }));
    const far = new Entity('Far buildings');
    if (simple.vertexCount) far.addChild(meshEntity(this.app.graphicsDevice, 'Buildings', simple, { letGo: true }));
    this.lights.add(far, 'Lit windows', lit, 'window', windowMaterial(), lowPolyMaterial());
    this.lights.add(far, 'Window glow', spill, 'window', poolMaterial(), null);
    far.enabled = !c.homes;
    entity.addChild(far);
    c.far = far;
    if (creeks.vertexCount && this.creekMaterial) {
      const e = new Entity('Creeks');
      const mesh = toMesh(this.app.graphicsDevice, creeks);
      letGoOfCopy(mesh);
      e.addComponent('render', {
        meshInstances: [new MeshInstance(mesh, this.creekMaterial)],
        castShadows: false,
      });
      entity.addChild(e);
    }
    this.root.addChild(entity);
    c.detail = entity;
    c.cast = null;
  }

  /** The chunk's standing streetlights and signs, with the lamps' glow for night. */
  private buildFurniture(c: Chunk) {
    c.furniture?.destroy();
    c.furniture = null;
    c.furnitureDue = false;
    if (!c.detail) return;
    const standing = c.poles.filter((p) => p.state === 'up');
    if (!standing.length) return;
    const entity = new Entity('Street furniture');
    // Packed straight into arrays (specs/35-graphics.md#frame-rate).
    const solid = packPlaced(standing.map((p) => ({ mesh: poleModel(p.kind), x: p.x, y: p.y, z: p.z, yaw: p.yaw })));
    const glow = packPlaced(standing.filter((p) => p.kind === 'streetlight').map((p) => ({ mesh: lens, x: p.x, y: p.y, z: p.z, yaw: p.yaw })));
    // The light it throws: a halo round the lens and a pool on the ground beneath.
    const light = new MeshData();
    const ground = (x: number, z: number) => streetlightSurface(this.world.terrain.heightAt(x, z), this.world.ground(x, z, 1e4).y);
    for (const p of standing) {
      if (p.kind !== 'streetlight') continue;
      const s = Math.sin(p.yaw),
        c = Math.cos(p.yaw);
      lampHalo(light, p.x - 1.25 * s, p.y + 5.6, p.z - 1.25 * c, 1.3, 0x9a8a6c);
      lightPool(light, p.x - 1.9 * s, 0, p.z - 1.9 * c, streetlightPool, 0x6e5e44, ground, 'street');
    }
    const device = this.app.graphicsDevice;
    entity.addChild(meshEntity(device, 'Poles', toMesh(device, solid), { letGo: true, material: propMaterial() }));
    const nightOnly = (name: string, mesh: MeshData | PackedMesh, material: StandardMaterial) => {
      const e = meshEntity(device, name, toMesh(device, mesh), { castShadows: false, receiveShadows: false, material, letGo: true });
      e.enabled = night.on;
      this.glows.add(e);
      e.on('destroy', () => this.glows.delete(e));
      entity.addChild(e);
    };
    if (glow.vertexCount) nightOnly('Streetlight glow', glow, glowMaterial());
    if (light.vertexCount) nightOnly('Streetlight light', light, poolMaterial());
    c.detail.addChild(entity);
    c.furniture = entity;
    c.cast = null;
  }

  /** A parked car's look: in full, or a simple painted shape for the distance. */
  private parkedModel(s: ParkedSpot, full: boolean) {
    const key = parkedModelKey(s, full);
    let m = this.parkedModels.get(key);
    if (!m) {
      const spec = specs[s.style] as CarSpec;
      m = new MeshData();
      if (full) {
        const model = carModel(spec, s.paint);
        m.append(model.body);
        if (!model.hiddenWheels) for (const w of model.wheels) m.append(model.wheel, ([x, y, z]) => [x + w.position[0], y + w.position[1], z + w.position[2]]);
      } else {
        const h = spec.height;
        m.box(0, spec.clearance + (h - spec.clearance) * 0.3, 0, spec.width, (h - spec.clearance) * 0.6, spec.length, s.paint);
        m.box(0, h * 0.8, spec.length * 0.05, spec.width * 0.85, h * 0.4, spec.length * 0.5, 0x3a4a55);
      }
      this.parkedModels.set(key, m);
    }
    return m;
  }

  /**
   * Whether every model the chunk's parked cars need is made; if not, makes one more of them
   * (specs/35-graphics.md#frame-rate).
   */
  private parkedModelsReady(c: Chunk, full: boolean) {
    const live = this.parkedCars?.live;
    for (const s of c.parked)
      if (!live?.has(s.id) && !this.parkedModels.has(parkedModelKey(s, full))) {
        this.parkedModel(s, full);
        return false;
      }
    return true;
  }

  /** The chunk's parked cars that aren't real vehicles right now, as one mesh. */
  private buildParked(c: Chunk, full: boolean) {
    c.parkedEntity?.destroy();
    c.parkedEntity = null;
    c.parkedFull = full;
    if (!c.detail) return;
    const live = this.parkedCars?.live;
    const mesh = packPlaced(c.parked.filter((s) => !live?.has(s.id)).map((s) => ({ mesh: this.parkedModel(s, full), x: s.x, y: this.world.terrain.heightAt(s.x, s.z), z: s.z, yaw: s.yaw })));
    const entity = new Entity('Parked cars');
    if (mesh.vertexCount) entity.addChild(meshEntity(this.app.graphicsDevice, 'Parked', toMesh(this.app.graphicsDevice, mesh), { letGo: true }));
    c.detail.addChild(entity);
    c.parkedEntity = entity;
    c.cast = null;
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
  /**
   * A chunk's detailed buildings part built: a downtown chunk's took 60–100 ms in one frame, a
   * hitch every few blocks driving through town (specs/35-graphics.md#frame-rate).
   */
  /**
   * How near a chunk must be for what it holds to cast the sun's shadows: the shadows reach 200 m
   * on High, and a tall tree's falls 250 m or so at sunrise. Farther ones only cost the shadow
   * pass time checking them against each cascade, every frame (specs/35-graphics.md#frame-rate).
   */
  shadowReach: () => number = () => Infinity;

  private homesJob: {
    c: Chunk;
    rich: boolean;
    season: Season;
    next: number;
    meshes: Record<'siding' | 'stucco', MeshData>;
    lights: LitWindows[];
    /** Once every building is in: the entity being put together, and how many of its parts are (walls, then each kind of light). */
    entity: Entity | null;
    parts: number;
  } | null = null;

  /** Lets go of a part-built chunk of houses (its lights included). */
  private dropHomesJob() {
    this.homesJob?.entity?.destroy();
    this.homesJob = null;
  }

  /**
   * Builds a chunk's detailed buildings: `whole`, at once; otherwise a few more of them (for at most
   * `homesSlice` ms, or so many buildings), finishing on a later call. True once they stand.
   */
  private buildHomes(c: Chunk, whole = true) {
    const w = this.world;
    if (this.homesJob?.c !== c || this.homesJob.season !== this.season || this.homesJob.rich !== this.quality.richFronts) {
      this.dropHomesJob();
      this.homesJob = {
        c,
        rich: this.quality.richFronts,
        season: this.season,
        next: 0,
        // Houses' walls are sided and the rest stuccoed (specs/35-graphics.md#surface-detail): one mesh for each.
        meshes: { siding: new MeshData(), stucco: new MeshData() },
        lights: Array.from({ length: 6 }, () => new LitWindows()),
        entity: null,
        parts: 0,
      };
    }
    const job = this.homesJob;
    const { meshes } = job;
    const [lit, lamps, pools, spill, bulbs, bulbGlows] = job.lights;
    const until = performance.now() + homesSlice.ms;
    for (let n = 0; job.next < c.buildings.length; n++) {
      if (!whole && n >= homesSlice.buildings) return false;
      // The clock is checked now and then (it stands still in the browser tests: the count stops those).
      if (!whole && n % 8 === 7 && performance.now() > until) return false;
      const i = c.buildings[job.next++];
      const b = w.buildings[i];
      if (this.season === 'autumn' && isMountainHomeInn(b)) continue;
      const front = w.streetNear((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2, 60);
      addDetailedBuilding(meshes[wallKind(b.type)], b, i, { rich: job.rich, lit, lamps, pools, spill, front, terrain: w.terrain });
      addSeasonLights(this.season, bulbs, b, i, bulbGlows, () => this.yardTree(b));
    }
    // Then the walls, and each kind of light, one a call while playing; the chunk's houses show
    // only once all of it is together.
    const finish: (() => void)[] = [
      () => {
        for (const walls of ['siding', 'stucco'] as const)
          if (meshes[walls].vertexCount) entity.addChild(meshEntity(this.app.graphicsDevice, 'Detailed buildings', meshes[walls], { letGo: true, material: buildingMaterial(walls) }));
      },
      () => this.lights.add(entity, 'Lit windows', lit, 'window', windowMaterial(), darkWindowMaterial()),
      () => this.lights.add(entity, 'Porch lamps', lamps, 'porch', glowMaterial(), lowPolyMaterial()),
      () => this.lights.add(entity, 'Porch light', pools, 'porch', poolMaterial(), null),
      () => this.lights.add(entity, 'Window glow', spill, 'window', poolMaterial(), null),
      () => this.hangBulbs(festive, bulbs),
      () => this.hangGlows(festive, bulbGlows),
      () => this.layCurbs(festive, c),
    ];
    if (!job.entity) {
      job.entity = new Entity(`Homes ${c.ci},${c.cj}`);
      job.entity.addChild(new Entity('Season lights'));
    }
    const entity = job.entity;
    const festive = entity.children[0] as Entity;
    // A kind with nothing in it costs nothing, so it doesn't use up the call.
    const empty = [meshes.siding.vertexCount + meshes.stucco.vertexCount === 0, ...job.lights.map((l) => !l.count), !job.rich];
    let spent = false;
    while (job.parts < finish.length) {
      if (!whole && spent && !empty[job.parts]) return false;
      if (!empty[job.parts]) spent = true;
      finish[job.parts++]();
    }
    this.homesJob = null;
    this.root.addChild(entity);
    c.homes?.destroy();
    c.homes = entity;
    c.richFronts = job.rich;
    c.festive = { entity: festive, season: job.season };
    c.cast = null;
    if (c.far) c.far.enabled = false;
    return true;
  }

  /**
   * The curbs along a chunk's streets, on High and Ultra (specs/07-low-poly-look.md#curbs). They
   * come with the season's things, since the bank behind them is the color of the ground.
   */
  private layCurbs(under: Entity, c: Chunk) {
    if (!this.quality.richFronts) return;
    const mesh = new MeshData();
    for (const { edge, range } of c.edges) addCurbs(mesh, this.world, edge, range, this.season);
    if (mesh.vertexCount) under.addChild(meshEntity(this.app.graphicsDevice, 'Curbs', mesh, { letGo: true, castShadows: false, material: roadSurfaceMaterial() }));
  }

  // Holiday lights on houses in winter, Halloween lights in autumn: drawn only while lit.
  private hangBulbs(under: Entity, bulbs: LitWindows) {
    if (this.season === 'winter') this.lights.add(under, 'Holiday lights', bulbs, 'holiday', glowMaterial(), null);
    else if (this.season === 'autumn') this.lights.add(under, 'Halloween lights', bulbs, 'halloween', glowMaterial(), null);
  }

  private hangGlows(under: Entity, glows: LitWindows) {
    if (this.season === 'winter') this.lights.add(under, 'Holiday glow', glows, 'holiday', bulbGlowMaterial(), null);
    else if (this.season === 'autumn') this.lights.add(under, 'Halloween glow', glows, 'halloween', bulbGlowMaterial(), null);
  }

  /** Puts the season's lights up on a chunk's houses that already stand (specs/35-graphics.md#memory). */
  private buildFestive(c: Chunk) {
    this.dropFestive(c);
    const bulbs = new LitWindows(),
      glows = new LitWindows();
    for (const i of c.buildings) {
      const b = this.world.buildings[i];
      if (this.season === 'autumn' && isMountainHomeInn(b)) continue;
      addSeasonLights(this.season, bulbs, b, i, glows, () => this.yardTree(b));
    }
    const entity = new Entity('Season lights');
    this.hangBulbs(entity, bulbs);
    this.hangGlows(entity, glows);
    this.layCurbs(entity, c);
    c.homes!.addChild(entity);
    c.festive = { entity, season: this.season };
  }

  /** Takes down the season's lights on a chunk's houses, if any are up. */
  private dropFestive(c: Chunk) {
    c.festive?.entity.destroy();
    c.festive = null;
  }

  /** The tree or bush nearest a house, within 8 m of its walls and not under its roof, for its holiday lights. */
  private yardTree(b: Building): YardTree | null {
    let best: YardTree | null = null,
      bestD = 8;
    for (const t of this.forest.within(b.minX - 8, b.minZ - 8, b.maxX + 8, b.maxZ + 8)) {
      if (t.x > b.minX - 0.5 && t.x < b.maxX + 0.5 && t.z > b.minZ - 0.5 && t.z < b.maxZ + 0.5) continue;
      const d = Math.hypot(Math.max(b.minX - t.x, 0, t.x - b.maxX), Math.max(b.minZ - t.z, 0, t.z - b.maxZ));
      if (d >= bestD || t.height > 20) continue;
      bestD = d;
      best = { x: t.x, y: t.y, z: t.z, height: t.height, crown: modelSize(t.kind, t.variant).crown * t.spread };
    }
    return best;
  }

  /** Redraws the ground of chunks where the snow was packed (the ski runs, specs/48-seasons.md#skiing). */
  private repackSnow() {
    const changed = this.world.terrain.snowChanged;
    if (!changed.length) return;
    const size = CHUNK_CELLS * this.world.terrain.cell;
    const cell = this.world.terrain.cell;
    for (const c of this.chunks)
      if (c.terrain && changed.some((p) => Math.abs(p.x - c.center.x) <= size / 2 + cell && Math.abs(p.z - c.center.z) <= size / 2 + cell)) this.setTerrain(c, c.lod);
    for (const b of this.blocks)
      if (b.joined && changed.some((p) => p.x >= b.minX - cell && p.x <= b.maxX + cell && p.z >= b.minZ - cell && p.z <= b.maxZ + cell)) this.joinBlock(b);
    changed.length = 0;
  }

  /** Rebuilds the trees of chunks where Mr. Hangreen felled one, or one stood again. */
  private refellTrees() {
    const changed = this.forest.changed;
    if (!changed.length) return;
    this.far.treesChanged(changed);
    const size = CHUNK_CELLS * this.world.terrain.cell;
    for (const c of this.chunks) {
      if (!c.trees) continue;
      if (changed.some((p) => Math.abs(p.x - c.center.x) <= size / 2 + 6 && Math.abs(p.z - c.center.z) <= size / 2 + 6)) {
        this.dropTrees(c);
        this.buildTrees(c, c.treeForm);
      }
    }
    changed.length = 0;
  }

  private dropTrees(c: Chunk) {
    if (!c.trees) return;
    c.trees.destroy();
    c.trees = null;
    for (const vb of c.buffers) vb.destroy();
    c.buffers = [];
  }

  private treeMesh(kind: TreeKind, variant: number, form: TreeLevel | 'close') {
    const key = kind + variant;
    const cached = this.treeMeshes.get(key + form);
    if (cached) return cached;
    const build = (level: TreeLevel | 'close') => {
      const model = level === 'far' ? treeFarModel(kind, variant) : treeModel(kind, variant, level === 'close');
      const mesh = toMesh(this.app.graphicsDevice, model, kind === 'redwood' ? boughWeights(model) : undefined, undefined, level === 'close' ? leafEdges(kind, variant) : undefined);
      // Shared by many chunks: keep it alive when a chunk releases its instances.
      mesh.incRefCount();
      this.treeMeshes.set(key + level, mesh);
      return mesh;
    };
    if (form === 'close') return build(form);
    // The usual and far forms share a material and instance layout. Use
    // their combined bounds when binding either form to a group of trees.
    const usual = build('usual');
    // Bushes have the same geometry at both distances.
    if (kind === 'bush') {
      this.treeMeshes.set(key + 'far', usual);
      this.treeAlternates.set(usual, usual);
      return usual;
    }
    const far = build('far');
    usual.aabb.add(far.aabb);
    far.aabb.copy(usual.aabb);
    this.treeAlternates.set(usual, far);
    this.treeAlternates.set(far, usual);
    return form === 'far' ? far : usual;
  }

  /** Each tree's instance matrix (plus autumn tint for oaks/bushes), grouped by kind and variant. */
  private treeInstances(trees: Iterable<{ x: number; y: number; z: number; yaw: number; spread: number; scale: number; height: number; kind: TreeKind; variant: number }>) {
    const groups = new Map<string, { matrices: number[]; tints: number[] }>();
    const m = new Mat4(),
      q = new Quat();
    const tip = new Quat();
    for (const t of trees) {
      const key = t.kind + '|' + (t.variant % 2);
      let group = groups.get(key);
      if (!group) groups.set(key, (group = { matrices: [], tints: [] }));
      q.setFromEulerAngles(0, (t.yaw * 180) / Math.PI, 0);
      // Felled by Mr. Hangreen: lying on the ground the way it fell, from its base.
      const fell = this.forest.fallOf(t);
      if (fell) q.mul2(tip.setFromAxisAngle(new Vec3(-fell.dz, 0, fell.dx), -86), q.clone());
      m.setTRS(new Vec3(t.x, t.y - 0.2, t.z), q, new Vec3(t.spread, t.scale, t.spread));
      if (t.kind === 'redwood' && !fell) {
        const style = groveStyle(t.x, t.z, t.height);
        // Packed affine row read by redwoodInstancingVS and treeBounds.
        m.data[3] = style.width - 1;
        m.data[7] = style.droop;
        m.data[11] = style.lean;
        m.data[15] = 1 + style.tone;
      }
      group.matrices.push(...m.data);
      if (t.kind === 'oak' || t.kind === 'bush') {
        const [r, g, b, a] = packAutumnTint(autumnTreeTint(this.world, t.kind, t.x, t.z));
        group.tints.push(r, g, b, a);
      }
    }
    return groups;
  }

  /** An entity drawing `groups` of instanced trees in `form`, culled per variant; its buffers go to `buffers`. */
  private treeEntity(name: string, groups: Map<string, { matrices: number[]; tints: number[] }>, form: 'usual' | 'far' | 'close', buffers: VertexBuffer[]) {
    const entity = new Entity(name);
    const instances: MeshInstance[] = [];
    for (const [key, { matrices, tints }] of groups) {
      const [kind, variant] = key.split('|');
      const count = matrices.length / 16;
      const deciduous = kind === 'oak' || kind === 'bush';
      let vb: VertexBuffer;
      if (deciduous) {
        // 64 bytes matrix (16 floats) + 4 bytes normalized RGBA autumn tint = 68 bytes per instance.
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
      const instance = new MeshInstance(this.treeMesh(kind as TreeKind, Number(variant), form), treeMaterial(form === 'close' ? 'close' : 'usual', deciduous, kind === 'redwood'));
      instance.setInstancing(vb, true);
      instances.push(instance);
      buffers.push(vb);
    }
    if (instances.length) {
      entity.addComponent('render', { meshInstances: instances, castShadows: form !== 'close' && this.quality.shadows > 0, receiveShadows: true });
      boundTreeDraws(instances, groups.values(), form === 'close' ? crownReach : 0);
    }
    this.root.addChild(entity);
    return entity;
  }

  private buildTrees(c: Chunk, form: TreeLevel) {
    const size = CHUNK_CELLS * this.world.terrain.cell;
    const minX = c.center.x - size / 2,
      minZ = c.center.z - size / 2;
    const groups = this.treeInstances(this.forest.within(minX, minZ, minX + size - 0.01, minZ + size - 0.01));
    c.trees = this.treeEntity(`Trees ${c.ci},${c.cj}`, groups, form, c.buffers);
    c.treeForm = form;
    c.cast = null;
  }

  /**
   * Gathers the close trees again once the camera has moved far enough, a tree fell or stood,
   * or the radius changed (specs/23-parks-and-trees.md#close-trees). The chunks' trees within the
   * radius hide themselves on the graphics chip.
   */
  private updateCloseTrees(camera: Vec3, felled: boolean) {
    const radius = this.quality.closeTrees;
    if (!radius || !this.closeSet.due(camera.x, camera.z, radius, felled)) return;
    this.dropCloseTrees();
    const trees = this.closeSet.gather((a, b, c, d) => this.forest.within(a, b, c, d), camera.x, camera.z, radius);
    const groups = this.treeInstances(trees);
    this.closeTrees = this.treeEntity('Close trees', groups, 'close', this.closeBuffers);
  }

  private dropCloseTrees() {
    this.closeTrees?.destroy();
    this.closeTrees = null;
    for (const vb of this.closeBuffers) vb.destroy();
    this.closeBuffers = [];
    this.closeSet.reset();
  }

  // ---------------------------------------------------------------------------------------
  // Static set pieces

  private buildSky() {
    const segments = 18, radius = 9000;
    const sky = skyDome(radius, segments);
    const material = new StandardMaterial();
    material.useLighting = false;
    material.useFog = false;
    material.diffuse = new Color(0, 0, 0);
    material.emissiveVertexColor = true;
    material.vertexColorGamma = true;
    material.emissive = new Color(1, 1, 1);
    material.cull = CULLFACE_FRONT;
    // The overcast deck: the dome's gradient blended toward one flat color (specs/35-graphics.md#cloud-cover).
    material.shaderChunksVersion = colorChunkVersion;
    material.getShaderChunks('glsl').set('emissivePS', skyDeckPS);
    material.setParameter('uSkyDeck', [0, 0, 0, 0]);
    material.setParameter('uFogSky', [0, 0, 0, 0]);
    // The backdrop: drawn after the land (in the sky layer) and leaving no depth, so nothing in
    // front of it can lose to it. On Ultra it's 38 km out, where a depth step is about 300 m, and
    // the haze band 1.5% in front lost in scattered places: grey shards that flickered as you
    // looked around. Out of the depth prepass too, so ambient occlusion sees open sky.
    material.depthWrite = false;
    material.update();
    this.skyMaterial = material;
    const entity = new Entity('Sky');
    entity.addComponent('render', {
      meshInstances: [new MeshInstance(toMesh(this.app.graphicsDevice, sky), material)],
      layers: [LAYERID_SKYBOX],
      castShadows: false,
      receiveShadows: false,
    });
    // A band low on the dome in the fog's color, fading out upward, so in falling snow the
    // fogged land melts into the sky instead of meeting it in a hard line (shown only then).
    const band = new MeshData();
    // Opaque from below the horizon to just above it (where the fogged sea meets the sky from any
    // height), then eased out by 24°.
    const rows = 10,
      low = -0.12,
      solid = 0.03,
      top = (24 * Math.PI) / 180;
    const elevation = (k: number) => low + (top - low) * (k / rows);
    const fade = (k: number) => {
      const t = Math.max(0, Math.min(1, (elevation(k) - solid) / (top - solid)));
      // Alpha rides in the depth-layer channel: 255 − layer.
      return Math.round(255 * t * t * (3 - 2 * t));
    };
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < segments; j++) {
        const p = (k: number, l: number): V => {
          const az = (l / segments) * Math.PI * 2,
            el = elevation(k),
            r = radius * 0.985;
          return [Math.cos(el) * Math.cos(az) * r, Math.sin(el) * r, Math.cos(el) * Math.sin(az) * r];
        };
        band.polygon([p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)], 0xffffff, [fade(i), fade(i + 1), fade(i + 1), fade(i)]);
      }
    const haze = new StandardMaterial();
    haze.useLighting = false;
    haze.useFog = false;
    haze.diffuse = new Color(0, 0, 0);
    haze.emissive = new Color(1, 1, 1);
    haze.opacityVertexColor = true;
    haze.opacityVertexColorChannel = 'a';
    haze.opacity = 0;
    haze.blendType = BLEND_NORMAL;
    haze.depthWrite = false;
    haze.cull = CULLFACE_FRONT;
    haze.update();
    this.hazeMaterial = haze;
    const hazeBand = new Entity('Sky haze');
    hazeBand.addComponent('render', {
      meshInstances: [new MeshInstance(toMesh(this.app.graphicsDevice, band), haze)],
      castShadows: false,
      receiveShadows: false,
    });
    hazeBand.enabled = false;
    this.hazeBand = hazeBand;
    entity.addChild(hazeBand);
    // Its foot, from below the horizon to just above it, always solid in the fog's color, then
    // easing out over 6°: the fogged land and sea end (where the camera stops drawing) on it,
    // and at the band's own strength (as little as 45%) the sky showed through above that edge
    // in a hard line, from the air.
    const foot = new MeshData();
    const easeTop = solid + (6 * Math.PI) / 180,
      easeRows = 6;
    const footRows: [number, number][] = [[low, 0]];
    for (let k = 0; k <= easeRows; k++) {
      const t = k / easeRows;
      // Alpha rides in the depth-layer channel (255 − layer): solid at the foot, gone at the top.
      footRows.push([solid + (easeTop - solid) * t, Math.round(255 * t * t * (3 - 2 * t))]);
    }
    for (let j = 0; j < segments; j++) {
      const p = (el: number, l: number): V => {
        const az = (l / segments) * Math.PI * 2,
          r = radius * 0.986;
        return [Math.cos(el) * Math.cos(az) * r, Math.sin(el) * r, Math.cos(el) * Math.sin(az) * r];
      };
      for (let i = 0; i + 1 < footRows.length; i++) {
        const [e0, f0] = footRows[i],
          [e1, f1] = footRows[i + 1];
        foot.polygon([p(e0, j), p(e1, j), p(e1, j + 1), p(e0, j + 1)], 0xffffff, [f0, f1, f1, f0]);
      }
    }
    const footMaterial = haze.clone();
    footMaterial.opacity = 1;
    footMaterial.update();
    this.hazeFootMaterial = footMaterial;
    const hazeFoot = new Entity('Sky haze foot');
    hazeFoot.addComponent('render', {
      meshInstances: [new MeshInstance(toMesh(this.app.graphicsDevice, foot), footMaterial)],
      castShadows: false,
      receiveShadows: false,
    });
    hazeBand.addChild(hazeFoot);
    this.root.addChild(entity);
    return entity;
  }

  private hazeMaterial!: StandardMaterial;
  private hazeFootMaterial!: StandardMaterial;
  private hazeBand!: Entity;

  /** The fog over the camera: its color, and its depth straight up (density × m; 0 above it). */
  setSkyFog([r, g, b]: [number, number, number], depth: number) {
    const c = this.fogTint.set(r, g, b).linear();
    this.skyFog[0] = c.r;
    this.skyFog[1] = c.g;
    this.skyFog[2] = c.b;
    this.skyFog[3] = depth;
    this.skyMaterial.setParameter('uFogSky', this.skyFog);
  }

  /** The low haze band's color (the fog's) and how strong it is (0 hides it): in falling snow, so the horizon fades. */
  setSkyHaze(color: Color, strength: number) {
    const on = strength > 0.01;
    this.hazeBand.enabled = on;
    if (!on) return;
    const m = this.hazeMaterial;
    if (Math.abs(m.opacity - strength) + Math.abs(m.emissive.r - color.r) + Math.abs(m.emissive.g - color.g) + Math.abs(m.emissive.b - color.b) < 0.004) return;
    m.emissive = color.clone();
    m.opacity = strength;
    m.update();
    const foot = this.hazeFootMaterial;
    foot.emissive = color.clone();
    foot.update();
  }

  /** Mesozoic Mountain's gate, garrisons and fences (specs/45-mesozoic-mountain.md), a mesh of their own so they're culled together. */
  private buildPark() {
    const park = this.world.mesozoic;
    if (!park) return;
    const groundAt = (x: number, z: number) => this.world.terrain.heightAt(x, z);
    const mesh = fenceMesh(park.fences, groundAt).append(helipadMesh(park.helipads, groundAt));
    for (const p of mesozoicProps(park, groundAt)) mesh.append(placed(propModel(p.kind), p.x, p.y, p.z, p.yaw));
    // The exhibit signs, and the road lamps' posts and hoods (their bulbs are switched, in park-lights.ts).
    for (const e of park.exhibits ?? []) mesh.append(placed(exhibitSign(e.name), e.x, signFoot(e, groundAt), e.z, e.yaw));
    for (const l of parkLamps(this.world, park))
      if (l.zone === 'road') {
        const top = l.y - 0.14;
        mesh.box(l.x, (l.ground - 0.2 + top) / 2, l.z, 0.1, top - l.ground + 0.2, 0.1, 0x2c3a30);
        mesh.box(l.x, l.y + 0.17, l.z, 0.36, 0.08, 0.36, 0x2c3a30);
      }
    // Cut into squares: one shadow caster kilometers across would stretch the sun camera's
    // depth and lose the shadows near the ground (specs/35-graphics.md).
    for (const part of mesh.split(500)) this.root.addChild(meshEntity(this.app.graphicsDevice, 'Mesozoic Mountain', part, { material: propMaterial() }));
  }

  private buildAirfield() {
    for (const af of this.world.airfields) this.buildField(af, af === this.world.airfield);
    // The seaplane base's dock.
    for (const dock of this.world.docks) {
      const u = { x: dock.b.x - dock.a.x, z: dock.b.z - dock.a.z };
      const length = Math.hypot(u.x, u.z);
      const floorAt = (along: number) => this.world.terrain.heightAt(dock.a.x + (u.x / length) * along, dock.a.z + (u.z / length) * along) - dock.y;
      this.props.append(placed(dockModel(dock, floorAt), dock.a.x, dock.y, dock.a.z, Math.atan2(-u.x, -u.z)));
    }
    // The runway lights' and PAPIs' fixtures and the beacons' poles; they're lit in airfield-lights.ts (specs/61-airfield-lights.md).
    this.props.append(airfieldFixtures(this.world));
    for (const p of seaplaneBeaconPoles(this.world)) this.props.append(placed(propModel(p.kind), p.x, p.y, p.z, p.yaw));
    // Shore Drive's seawall (specs/03-mill-valley-map.md#made-up-roads).
    if (this.world.seawalls.length) this.props.append(seawallMesh(this.world.seawalls));
    // Duxbury Point Light and its keeper's cottage (specs/03-mill-valley-map.md#duxbury-point-light).
    const light = this.world.lighthouse;
    if (light) this.props.append(lighthouseMesh(lighthouseLayout(light, (x, z) => this.world.terrain.heightAt(x, z))));
    if (this.world.lagunitas) {
      const { scenery, pavement } = ridgeMesh(this.world.lagunitas, this.world.terrain);
      this.props.append(scenery);
      // Keep the circuit clear without changing the town's snow uniforms.
      const track = roadSurfaceMaterial().clone() as StandardMaterial;
      this.trackMaterial = track;
      track.getShaderChunks('glsl').set('diffusePS', snowAlbedoPS('road', undefined, undefined, 'road', true));
      track.update();
      for (const part of pavement.split(500))
        this.root.addChild(meshEntity(this.app.graphicsDevice, 'Lagunitas pavement', part, { material: track, letGo: true, castShadows: false }));
    }
    // Muir Woods' arch, kiosk, plaza, boardwalk, tree slice, hollow redwood and logs (specs/55-muir-woods.md#the-place).
    if (this.world.muirWoods) this.props.append(muirWoodsMesh(this.world.muirWoods, this.world));
    // The Dipsea's stairs up from Cascade Way (specs/60-dipsea.md#the-course).
    this.props.append(stairsMesh(this.world));
  }

  /** One airfield's apron, buildings and windsock. The main one also gets the control tower. */
  private buildField(af: Airfield, main: boolean) {
    const apron = apronMesh(af);
    if (apron.vertexCount)
      this.root.addChild(meshEntity(this.app.graphicsDevice, 'Apron ' + af.name, apron, {
        material: roadSurfaceMaterial(), castShadows: false, letGo: true,
      }));
    // The same spots the physics makes solid.
    for (const p of airfieldProps(af, main, (x, z) => this.world.terrain.heightAt(x, z)))
      this.props.append(placed(propModel(p.kind, p.variant), p.x, p.y, p.z, p.yaw));
  }

  /** The clouds, laid out as their shadows are (specs/35-graphics.md#cloud-shadows), and their drifting mesh. */
  clouds: Cloud[] = [];
  private cloudEntity?: Entity;

  private readonly breeze = new Float32Array(4);

  swayTrees(time: number, speed: number, direction: number) {
    if (!this.quality.closeTrees) return;
    treeWind(this.breeze, time, speed, direction);
    this.app.graphicsDevice.scope.resolve('uTreeWind').setValue(this.breeze);
  }

  /** Moves the clouds with the wind. */
  driftClouds(x: number, z: number) {
    this.cloudEntity?.setLocalPosition(x, 0, z);
  }

  private buildClouds() {
    this.clouds = cloudLayout(this.world.terrain);
    const clouds = cloudMesh(this.clouds);
    // Unlit, tinted by the sky each frame (`tintClouds`), and fogged into the haze far off. Lit
    // like the ground, their shaded undersides read as grey lumps, and as dark holes at night.
    const material = new StandardMaterial();
    material.useLighting = false;
    material.diffuse = new Color(0, 0, 0);
    material.emissiveVertexColor = true;
    material.vertexColorGamma = true;
    material.emissive = new Color(1, 1, 1);
    material.getShaderChunks('glsl').set('fogPS', bankFogPS);
    material.setParameter('uFogReach', 1);
    material.setParameter('uSkyDeck', [0, 0, 0, 0]);
    // Clouds past the cover are cut out; never quite 0, so the shader never changes.
    material.opacityVertexColor = true;
    material.opacityVertexColorChannel = 'a';
    material.alphaTest = cloudCut(0);
    material.getShaderChunks('glsl').set('alphaTestPS', cloudCutPS);
    softenClouds(material);
    this.cloudMaterial = material;
    const mesh = toMesh(this.app.graphicsDevice, clouds, undefined, clouds.rounds);
    const entity = new Entity('Clouds');
    entity.addComponent('render', {
      meshInstances: [new MeshInstance(mesh, material)],
      castShadows: false,
      receiveShadows: false,
    });
    this.root.addChild(entity);
    this.cloudEntity = entity;
  }

  private cloudMaterial?: StandardMaterial;

  /**
   * Colors the clouds for the sky now (see `cloudTint`), and fogs them out over `reach` times
   * the fog's distances: high up, they'd be all fog color a few kilometers off, dark against
   * the stars at night.
   */
  tintClouds([r, g, b]: [number, number, number], reach: number, cover = 0) {
    const m = this.cloudMaterial;
    if (!m) return;
    m.setParameter('uFogReach', reach);
    const cut = cloudCut(cover);
    if (Math.abs(m.alphaTest - cut) > 0.001) m.alphaTest = cut;
    if (Math.abs(m.emissive.r - r) + Math.abs(m.emissive.g - g) + Math.abs(m.emissive.b - b) < 0.004) return;
    m.emissive = new Color(r, g, b);
    m.update();
  }
}

export { treeKinds };
