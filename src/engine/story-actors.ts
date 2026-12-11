// Draws the story in the world: its six people standing at their places (a yellow "!" over
// anyone with news), the pickups (slime samples, first-aid kits and golden acorns, spinning),
// and a gold beacon of light over the current objective.
import { watchedBy } from '../gameplay/notice';
import { clutchRules } from '../gameplay/last-clutch';
import { type AppBase, Entity, type Mesh } from 'playcanvas';
import { actOneOver, characterIds, type CharacterId, type ItemId, type Story } from '../gameplay/story';
import { slicks, standing } from '../gameplay/climb';
import { diveRules } from '../gameplay/the-dive';
import { motherRules } from '../gameplay/tide-mother';
import { specs } from '../gameplay/vehicles';
import type { PhysicsWorld } from '../physics/world';
import { MeshData } from '../world/lowpoly';
import { V3 } from '../physics/math';
import { personModel, planeModel, podGlow, podModel, type PersonLook } from '../world/models';
import { PersonActor } from './actors';
import { bulbGlowMaterial, glowMaterial, meshEntity, toMesh } from './meshes';

/** The objective beacon's column of light, m tall, unless what it marks is lower. */
const beaconHeight = 120;

const looks: Record<CharacterId, PersonLook> = {
  mayor: { skin: 0xc68a62, hair: 0x2b1d14, shirt: 0x7a2e4a, pants: 0x2d2a33, shoes: 0x1b1b1b, height: 1.68, build: 0.45, hairStyle: 'long', glasses: 'round' },
  scientist: { skin: 0x9a6a4a, hair: 0x141010, shirt: 0xf2f0ea, pants: 0x3a4a6b, shoes: 0x5a3a28, height: 1.62, build: 0.3, hairStyle: 'ponytail', glasses: 'square' },
  mechanic: { skin: 0x5e3b28, hair: 0x101010, shirt: 0x2f5a8a, pants: 0x2f5a8a, shoes: 0x2a2a2a, height: 1.75, build: 0.7, hairStyle: 'cap', cap: 0xd2452c },
  coach: { skin: 0xe0b48e, hair: 0x6a4a2a, shirt: 0xd23c2c, pants: 0x1d2a44, shoes: 0xf0f0f0, height: 1.8, build: 0.6, hairStyle: 'cap', cap: 0x1d2a44, beard: 'stubble' },
  ranger: { skin: 0xa77450, hair: 0x2a1a10, shirt: 0x6b7a3a, pants: 0x5a4a32, shoes: 0x3a2a1a, height: 1.83, build: 0.6, hairStyle: 'short', beard: 'full' },
  pilot: { skin: 0xf0c9a8, hair: 0xd8c08a, shirt: 0x3a6fb0, pants: 0x2a2a2a, shoes: 0x1a1a1a, height: 1.7, build: 0.4, hairStyle: 'short', glasses: 'sunglasses' },
};

function itemModel(item: ItemId) {
  const m = new MeshData();
  if (item === 'acorn') {
    m.blob(0, 0.13, 0, 0.12, 0.15, 0.12, { bottom: 0xb8862c, top: 0xffd75a }, 6);
    m.blob(0, 0.27, 0, 0.14, 0.06, 0.14, 0x8a5a24, 6);
    m.cylinder([0, 0.31, 0], [0.02, 0.38, 0], 0.02, 0.015, 4, 0x6a4420);
  } else if (item === 'firstAid') {
    m.box(0, 0.2, 0, 0.5, 0.36, 0.3, 0xf4f1ea);
    m.box(0, 0.2, -0.155, 0.1, 0.26, 0.02, 0xd02a2a);
    m.box(0, 0.2, -0.155, 0.26, 0.1, 0.02, 0xd02a2a);
    m.box(0, 0.2, 0.155, 0.1, 0.26, 0.02, 0xd02a2a);
    m.box(0, 0.2, 0.155, 0.26, 0.1, 0.02, 0xd02a2a);
    m.box(0, 0.41, 0, 0.18, 0.05, 0.05, 0x8a8a8a);
  } else {
    // A jar of glowing goo.
    m.cylinder([0, 0, 0], [0, 0.32, 0], 0.14, 0.14, 8, { bottom: 0x3c8f2e, top: 0x9cf070 });
    m.cylinder([0, 0.32, 0], [0, 0.38, 0], 0.1, 0.1, 8, 0x6a6a6a);
  }
  return m;
}

/**
 * The Wreck's barricade across the grade (specs/22-story.md#the-climb): a fallen redwood
 * along the model's x, and two burnt-out cars against it, as its colliders are in
 * src/gameplay/climb.ts.
 */
function barricadeModel() {
  const m = new MeshData();
  m.cylinder([-6.2, 0.75, 0], [6.2, 0.7, 0], 0.8, 0.7, 9, { bottom: 0x3e2718, top: 0x6a4428 });
  // Cut ends, and a broken branch or two.
  m.cylinder([-6.25, 0.75, 0], [-6.15, 0.75, 0], 0.72, 0.72, 9, 0xc49a6a);
  m.cylinder([6.15, 0.7, 0], [6.25, 0.7, 0], 0.62, 0.62, 9, 0xc49a6a);
  m.cylinder([-1.5, 1.2, 0.2], [-0.6, 2.4, 0.9], 0.16, 0.08, 5, 0x4a3020);
  m.cylinder([3.2, 1.1, -0.2], [4.1, 2.1, -1.1], 0.14, 0.06, 5, 0x4a3020);
  for (const [x, z, turn] of [
    [-2.6, 1.6, 0.12],
    [2.8, -1.5, -0.18],
  ]) {
    const c = Math.cos(turn),
      s = Math.sin(turn);
    const at = (dx: number, dz: number): [number, number] => [x + dx * c + dz * s, z - dx * s + dz * c];
    // A charred body and cabin, with dark holes for windows and wheels gone to rims.
    const [bx, bz] = at(0, 0);
    m.box(bx, 0.75, bz, 4.1, 0.8, 1.8, { bottom: 0x1c1a18, top: 0x3a332c });
    const [cx, cz] = at(-0.3, 0);
    m.box(cx, 1.45, cz, 2.2, 0.62, 1.6, 0x2a2622, [0.82, 0.88]);
    for (const [dx, dz] of [
      [-1.3, 0.9],
      [1.3, 0.9],
      [-1.3, -0.9],
      [1.3, -0.9],
    ]) {
      const [wx, wz] = at(dx, dz);
      m.cylinder([wx, 0.35, wz - 0.1], [wx, 0.35, wz + 0.1], 0.3, 0.3, 7, 0x4a4440);
    }
  }
  return m;
}

/** A slick of goo on the road, 7 m across, its blobs following the ground (`lift` per blob). */
function slickModel(blobs: [number, number, number][]) {
  const m = new MeshData();
  blobs.forEach(([x, y, z], k) => {
    // Puddles of different sizes, lumpy, with a bubble or two on top.
    const r = 1.7 + ((k * 7) % 5) * 0.25;
    m.blob(x, y, z, r, 0.16, r * 0.85, { bottom: 0x1f4a17, top: 0x4f9a2e }, 7);
    m.blob(x + r * 0.3, y + 0.14, z - r * 0.2, r * 0.45, 0.08, r * 0.4, { bottom: 0x3f7f25, top: 0x7ad04a }, 6);
    if (k % 2 === 0) m.blob(x - r * 0.35, y + 0.2, z + r * 0.3, 0.18, 0.14, 0.18, 0x9be86a, 5);
  });
  return m;
}

/** Where a lob of goo will land (specs/22-story.md#the-nest-fight): a ring 1 m across, lying flat, drawn glowing. */
function ringModel() {
  const m = new MeshData();
  const n = 20;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2,
      b = ((k + 1) / n) * Math.PI * 2;
    m.cylinder([Math.cos(a) * 0.5, 0.02, Math.sin(a) * 0.5], [Math.cos(b) * 0.5, 0.02, Math.sin(b) * 0.5], 0.025, 0.025, 4, 0xffb02a);
  }
  return m;
}

/** A ball of goo in the air. */
function lobModel() {
  const m = new MeshData();
  m.blob(0, 0, 0, 0.6, 0.55, 0.6, { bottom: 0x2f6e22, top: 0x9be86a }, 7);
  return m;
}

// The sightings (specs/22-story.md#the-missions), each built with the road along local z and
// every piece standing on the ground under it: `h` is the ground's height there, locally.
type Lift = (x: number, z: number) => number;

/** Claw marks: three long gouges across the road, and a trash can knocked over beside it. */
function clawModel(h: Lift) {
  const m = new MeshData();
  for (let k = 0; k < 3; k++) {
    const o = (k - 1) * 0.7;
    const [x0, z0, x1, z1] = [-3.2, -2 + o, 3, 1.8 + o];
    m.cylinder([x0, h(x0, z0) + 0.03, z0], [x1, h(x1, z1) + 0.03, z1], 0.16, 0.06, 4, 0x1e1b18);
    m.cylinder([x0 + 0.1, h(x0, z0) + 0.05, z0 + 0.08], [x1 - 0.2, h(x1, z1) + 0.05, z1 - 0.1], 0.04, 0.02, 4, 0x9a9488);
  }
  const ty = h(4, 0);
  m.cylinder([3.6, ty + 0.36, -0.4], [4.5, ty + 0.36, 0.3], 0.34, 0.3, 8, { bottom: 0x22452c, top: 0x3a6e48 });
  m.cylinder([4.9, h(4.9, 1.1) + 0.04, 1.1], [4.9, h(4.9, 1.1) + 0.1, 1.1], 0.38, 0.38, 8, 0x2d5a3a);
  for (const [x, z, c] of [
    [3.1, 0.6, 0xd9d2c0],
    [2.7, -0.3, 0x8c5a2b],
    [3.3, 1.3, 0xc33b2a],
    [2.4, 0.9, 0xe8e0a0],
  ] as const)
    m.box(x, h(x, z) + 0.05, z, 0.3, 0.06, 0.22, c);
  return m;
}

/** A slime trail: lumpy blobs of goo winding 20 m along the road, with drips between. */
function trailModel(h: Lift) {
  const m = new MeshData();
  for (let k = 0; k <= 26; k++) {
    const z = -10 + k * 0.78;
    const x = Math.sin(z * 0.35) * 0.9 + (((k * 13) % 5) - 2) * 0.08;
    const big = k % 2 === 0;
    const r = big ? 0.3 + ((k * 7) % 3) * 0.08 : 0.12;
    const y = h(x, z);
    m.blob(x, y + 0.04, z, r, big ? 0.1 : 0.06, r * 1.2, { bottom: 0x1a3d14, top: 0x3f7f25 }, 6);
    if (k % 5 === 0) m.blob(x + r * 0.3, y + 0.12, z - r * 0.2, 0.08, 0.07, 0.08, 0x7ad04a, 5);
  }
  return m;
}

/** A smashed fence: white pickets beside the road, burst through in the middle, planks strewn. */
function fenceModel(h: Lift) {
  const m = new MeshData();
  const white = 0xf2eee4,
    x = 4.2;
  const gap = (z: number) => Math.abs(z) < 1.6;
  for (let z = -6; z <= 6; z += 2) if (!gap(z)) m.box(x, h(x, z) + 0.65, z, 0.16, 1.3, 0.16, 0xe0dacb);
  for (const [a, b] of [
    [-6, -1.6],
    [1.6, 6],
  ])
    for (const y of [0.35, 0.85]) m.cylinder([x - 0.06, h(x, a) + y, a], [x - 0.06, h(x, b) + y, b], 0.05, 0.05, 4, white);
  for (let z = -5.85; z <= 5.85; z += 0.32)
    if (!gap(z)) m.box(x + 0.02, h(x, z) + 0.55, z, 0.04, 1.1, 0.14, white, [1, 0.35]);
  // Snapped rail ends, and planks and pickets thrown toward the road.
  m.cylinder([x, h(x, -1.6) + 0.85, -1.6], [x - 0.5, h(x, -1.1) + 0.7, -1.1], 0.05, 0.05, 4, white);
  m.cylinder([x, h(x, 1.6) + 0.35, 1.6], [x - 0.4, h(x, 1.2) + 0.2, 1.2], 0.05, 0.05, 4, white);
  for (const [x0, z0, x1, z1] of [
    [2.2, -1.2, 3.3, 0.4],
    [1.4, 0.8, 2.6, 1.6],
    [2.9, -0.2, 3.1, -1.5],
    [0.9, -0.6, 1.8, -1.4],
    [1.7, 0.1, 2.0, 1.0],
    [3.4, 0.9, 3.9, -0.2],
  ])
    m.cylinder([x0, h(x0, z0) + 0.06, z0], [x1, h(x1, z1) + 0.06, z1], 0.08, 0.08, 4, white);
  return m;
}

/** The Golden Pickle (specs/22-story.md#the-ending): a gold pickle on a stone plinth, its plaque toward local +z. */
function pickleModel() {
  const m = new MeshData();
  m.box(0, 0.1, 0, 1.9, 0.2, 1.9, 0x8f8b82);
  m.box(0, 0.75, 0, 1.4, 1.1, 1.4, { bottom: 0x9e9a90, top: 0xb8b4aa }, [0.9, 0.9]);
  m.box(0, 0.8, 0.66, 0.8, 0.36, 0.05, 0x6b4e1e);
  // One long body, curved a little, rounded at both ends, standing on end.
  const gold = { bottom: 0x9c7618, top: 0xf6d870 };
  const rings: [number, number, number][][] = [];
  const n = 14,
    sides = 10;
  const spine = (t: number): [number, number] => [Math.sin(Math.PI * t) * 0.18 - 0.05, 1.32 + t * 1.75];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const r = 0.38 * Math.sqrt(Math.max(0.02, Math.sin(Math.PI * Math.min(1, Math.max(0, t)))));
    const [cx, cy] = spine(t);
    rings.push(Array.from({ length: sides }, (_, k) => {
      const a = (k / sides) * Math.PI * 2;
      return [cx + Math.cos(a) * r, cy, Math.sin(a) * r];
    }));
  }
  m.tube(rings, gold);
  // Its warts.
  for (let k = 0; k < 16; k++) {
    const t = 0.12 + (k / 16) * 0.76;
    const a = k * 2.4;
    const r = 0.38 * Math.sqrt(Math.sin(Math.PI * t));
    const [cx, cy] = spine(t);
    m.blob(cx + Math.cos(a) * r, cy, Math.sin(a) * r, 0.06, 0.06, 0.06, 0xffe590, 5);
  }
  return m;
}

/** A chunky exclamation mark, 0.6 m tall, standing on y = 0. */
/** A raft on Run the Bay: a flat mat of dark goo, kelp trailing off its edge. */
function raftModel() {
  const m = new MeshData();
  m.blob(0, 0, 0, 4.2, 0.18, 3.8, { bottom: 0x10291a, top: 0x2f5e36 }, 10);
  for (let k = 0; k < 9; k++) {
    const t = (k / 9) * Math.PI * 2 + 0.3;
    const r = 3.6 + (k % 3) * 0.5;
    m.blob(Math.cos(t) * r, 0.04, Math.sin(t) * r, 0.9, 0.08, 0.5, 0x4d6b2a, 5);
  }
  for (let k = 0; k < 5; k++) m.blob(Math.cos(k * 1.7) * 1.6, 0.14, Math.sin(k * 1.7) * 1.4, 0.5, 0.1, 0.5, { bottom: 0x2a7a3c, top: 0x7fe08a }, 5);
  return m;
}

/** A green glow on a beach (specs/49-the-tide-things.md#glow-watch): a cluster of eggs half sunk in the sand. */
function eggsModel() {
  const m = new MeshData();
  const eggs: [number, number, number][] = [
    [0, 0, 0.75],
    [1.1, 0.4, 0.6],
    [-0.9, 0.7, 0.65],
    [0.3, -1.1, 0.7],
    [-0.6, -0.8, 0.5],
    [1.4, -0.7, 0.45],
    [-1.6, -0.1, 0.4],
  ];
  // Each about as tall as a child, so they read from the air.
  for (const [x, z, r] of eggs) m.blob(x * 1.6, r * 0.9, z * 1.6, r * 1.3, r * 1.8, r * 1.3, { bottom: 0x2c8a3c, top: 0x9dffb0 }, 7);
  // A bright core rising out of them.
  m.cylinder([0, 0, 0], [0, 150, 0], 0.6, 0.3, 8, { bottom: 0x6cff96, top: 0x0c3a1a });
  return m;
}

/** The faint green shaft of light round a glow's core, added onto the night: seen from kilometers off. */
function glowBeamModel() {
  const m = new MeshData();
  m.cylinder([0, 0, 0], [0, 220, 0], 6, 3, 12, { bottom: 0x4cdc78, top: 0x2a9a4c });
  return m;
}

function markModel() {
  const m = new MeshData();
  m.box(0, 0.4, 0, 0.12, 0.4, 0.12, 0xffd23a, [1.3, 1.3]);
  m.box(0, 0.08, 0, 0.13, 0.13, 0.13, 0xffd23a);
  return m;
}

export class StoryRenderer {
  private people = new Map<CharacterId, { actor: PersonActor; mark: Entity; yaw: number; greeted: boolean; wave: number }>();
  /** Where the players on foot stand (you and the others): each character turns to the nearest, the same one on every device. */
  players: () => { x: number; y: number; z: number }[] = () => [];
  /** Who the hero is talking with. */
  talking: () => CharacterId | null = () => null;
  /** Whether it's dark out: the lanterns on the bay show only then. */
  night: () => boolean = () => false;
  private items = new Map<number, Entity>();
  private meshes = new Map<string, Mesh>();
  private beacon: Entity;
  private time = 0;
  /** The climb's barricade and goo, while they lie on the road. */
  private barricade: Entity | null = null;
  private slicks: Entity[] = [];
  /** The sightings, while there's a mystery to see; the Golden Pickle, once the story is done. */
  private sights: (Entity | null)[] = [];
  private pickle: Entity | null = null;
  /** The nest fight: rings where goo will land, the balls in the air, and the puddles. */
  private rings: Entity[] = [];
  private fills: Entity[] = [];
  private balls: Entity[] = [];
  private pools: Entity[] = [];
  /** The second act's green glows on the beaches, each its eggs with a column of light over them. */
  private glows: ({ eggs: Entity; beam: Entity } | null)[] = [];
  /** The Last Clutch's column of light up Redwood Creek, from dusk to dawn (specs/55-muir-woods.md#the-last-clutch). */
  private clutchBeam: Entity | null = null;
  /** Run the Bay's rafts afloat: mats of goo and kelp the pods sit on (specs/49-the-tide-things.md#run-the-bay). */
  private rafts: (Entity | null)[] = [];
  /** The Dive's pods on the bay floor, and the column of light over them (specs/49-the-tide-things.md#the-dive). */
  private divePods: (Entity | null)[] = [];
  private diveBeam: Entity | null = null;
  /** Pilot Frank's plane, circling over the Tide Mother (specs/49-the-tide-things.md#the-tide-mother). */
  private frankPlane: Entity | null = null;
  /** Sausalito's thank-you lanterns on Richardson Bay at night, after the second act (specs/49-the-tide-things.md#homecoming). */
  private lanterns: Entity | null = null;

  constructor(
    private readonly app: AppBase,
    private readonly world: PhysicsWorld,
    private readonly story: Story,
  ) {
    const beam = new MeshData();
    beam.cylinder([0, 0, 0], [0, beaconHeight, 0], 1.6, 0.9, 8, { bottom: 0xffd23a, top: 0xfff2b0 });
    this.beacon = meshEntity(app.graphicsDevice, 'Objective beacon', toMesh(app.graphicsDevice, beam), {
      castShadows: false,
      receiveShadows: false,
      material: glowMaterial(),
    });
    this.beacon.enabled = false;
    app.root.addChild(this.beacon);
  }

  private mesh(key: string, build: () => MeshData) {
    let m = this.meshes.get(key);
    if (!m) {
      m = toMesh(this.app.graphicsDevice, build());
      m.incRefCount();
      this.meshes.set(key, m);
    }
    return m;
  }

  /** The climb's barricade and goo slicks, drawn while they stand (specs/22-story.md#the-climb). */
  private climb(near: (q: { x: number; z: number }, range: number) => boolean) {
    const map = this.story.map;
    const p = this.story.progress;
    const w = map.climb[0];
    const wreck = Boolean(w) && standing(p, 0) && near(w, 600);
    if (wreck && !this.barricade) {
      this.barricade = meshEntity(this.app.graphicsDevice, 'Barricade', this.mesh('barricade', barricadeModel));
      this.app.root.addChild(this.barricade);
      this.barricade.setPosition(w.x, this.world.ground(w.x, w.z, 1e4).y, w.z);
      this.barricade.setEulerAngles(0, (Math.atan2(-w.dx, -w.dz) * 180) / Math.PI, 0);
    } else if (!wreck && this.barricade) {
      this.barricade.destroy();
      this.barricade = null;
    }
    const goo = map.climb[2];
    const sticky = Boolean(goo) && standing(p, 2) && near(goo, 600);
    if (sticky && !this.slicks.length)
      for (const s of slicks(map)) {
        const base = this.world.ground(s.x, s.z, 1e4).y;
        // Blobs around the middle, each at the ground under it.
        const blobs: [number, number, number][] = [[0, 0, 0], ...Array.from({ length: 6 }, (_, k) => [Math.cos(k * 1.05) * 3.6, 0, Math.sin(k * 1.05) * 3.6] as [number, number, number])].map(([x, , z]) => [x, this.world.ground(s.x + x, s.z + z, 1e4).y - base + 0.02, z]);
        const e = meshEntity(this.app.graphicsDevice, 'Goo slick', toMesh(this.app.graphicsDevice, slickModel(blobs)), { castShadows: false });
        this.app.root.addChild(e);
        e.setPosition(s.x, base, s.z);
        this.slicks.push(e);
      }
    else if (!sticky && this.slicks.length) {
      for (const e of this.slicks) e.destroy();
      this.slicks = [];
    }
  }

  /** The sightings, drawn until the nest is gone, and the Golden Pickle after (specs/22-story.md). */
  private clues(near: (q: { x: number; z: number }, range: number) => boolean) {
    const map = this.story.map;
    const step = this.story.progress.step;
    const mystery = step !== 'home' && !actOneOver(step);
    const builds = [clawModel, trailModel, fenceModel];
    map.sightings.forEach((s, i) => {
      const show = mystery && near(s, 400);
      let e = this.sights[i] ?? null;
      if (show && !e) {
        const build = builds[i % builds.length];
        // The road along local z: −z faces (dx, dz). Local (x, z) is at world s + x·(cos, −sin) + z·(sin, cos) of the yaw.
        const yaw = Math.atan2(-(s.dx ?? 0), -(s.dz ?? 1));
        const c = Math.cos(yaw),
          sn = Math.sin(yaw);
        const base = this.world.ground(s.x, s.z, 1e4).y;
        const lift = (x: number, z: number) => this.world.ground(s.x + x * c + z * sn, s.z - x * sn + z * c, 1e4).y - base;
        e = meshEntity(this.app.graphicsDevice, `Sighting: ${s.name}`, toMesh(this.app.graphicsDevice, build(lift)), { castShadows: false });
        this.app.root.addChild(e);
        e.setPosition(s.x, base, s.z);
        e.setEulerAngles(0, (yaw * 180) / Math.PI, 0);
        this.sights[i] = e;
      } else if (!show && e) {
        e.destroy();
        this.sights[i] = null;
      }
    });
    const k = map.keepsake;
    const pickle = this.story.keepsake && near(k, 500);
    if (pickle && !this.pickle) {
      this.pickle = meshEntity(this.app.graphicsDevice, 'The Golden Pickle', this.mesh('golden-pickle', pickleModel));
      this.app.root.addChild(this.pickle);
      this.pickle.setPosition(k.x, this.world.ground(k.x, k.z, 1e4).y, k.z);
      // Its plaque toward Rosa: local +z turns to (sin yaw, cos yaw).
      const rosa = map.characters.mayor;
      this.pickle.setEulerAngles(0, (Math.atan2(rosa.x - k.x, rosa.z - k.z) * 180) / Math.PI, 0);
    } else if (!pickle && this.pickle) {
      this.pickle.destroy();
      this.pickle = null;
    }
  }

  /**
   * The Last Clutch's faint pulsing column up Redwood Creek, while it stands, from dusk to dawn and
   * within 600 m (specs/55-muir-woods.md#the-last-clutch). The eggs themselves are its monster.
   */
  private creekGlow(near: (q: { x: number; z: number }, range: number) => boolean, camera: { x: number; z: number }) {
    const c = this.story.map.clutch;
    const show = !!c && this.story.lastClutch === 'out' && this.night() && near(c, clutchRules.seen);
    if (show && !this.clutchBeam) {
      this.clutchBeam = meshEntity(this.app.graphicsDevice, 'Last Clutch beam', this.mesh('glow-beam', glowBeamModel), { castShadows: false, receiveShadows: false, material: bulbGlowMaterial() });
      this.clutchBeam.setPosition(c!.x, this.world.ground(c!.x, c!.z, 1e4).y - 0.2, c!.z);
      this.app.root.addChild(this.clutchBeam);
    } else if (!show && this.clutchBeam) {
      this.clutchBeam.destroy();
      this.clutchBeam = null;
    }
    if (!this.clutchBeam) return;
    // Narrower than the beaches' (it rises out of a creek between the trunks), pulsing as they do.
    const pulse = 0.35 * (1 + Math.sin(this.time * 1.3 + 5) * 0.25) * Math.min(2, Math.max(1, Math.hypot(c!.x - camera.x, c!.z - camera.z) / 300));
    this.clutchBeam.setLocalScale(pulse, 1, pulse);
  }

  /** The green glows on the beaches, from Glow Watch through Tide Pools (specs/49-the-tide-things.md#glow-watch). */
  private coast(near: (q: { x: number; z: number }, range: number) => boolean, camera: { x: number; z: number }) {
    const step = this.story.progress.step;
    const on = step === 'glow' || step === 'pools';
    const glow = { castShadows: false, receiveShadows: false, material: glowMaterial() };
    this.story.map.glows.forEach((g, i) => {
      const show = on && near(g, 9000);
      let e = this.glows[i] ?? null;
      if (show && !e) {
        const eggs = meshEntity(this.app.graphicsDevice, `Green glow: ${g.name}`, this.mesh('glow-eggs', eggsModel), glow);
        const beam = meshEntity(this.app.graphicsDevice, 'Green glow beam', this.mesh('glow-beam', glowBeamModel), { castShadows: false, receiveShadows: false, material: bulbGlowMaterial() });
        const y = this.world.ground(g.x, g.z, 1e4).y - 0.2;
        eggs.setPosition(g.x, y, g.z);
        beam.setPosition(g.x, y, g.z);
        this.app.root.addChild(eggs);
        this.app.root.addChild(beam);
        this.glows[i] = e = { eggs, beam };
      } else if (!show && e) {
        e.eggs.destroy();
        e.beam.destroy();
        this.glows[i] = e = null;
      }
      if (!e) return;
      // On Tide Pools after Coach Sam's talk, Muir Beach's eggs are the clusters to smash, drawn as monsters (specs/49-the-tide-things.md#tide-pools).
      e.eggs.enabled = !(step === 'pools' && this.story.progress.rallied === true && g.name === 'Muir Beach');
      // By day on the beach it's a wall of light: the column guides you in from afar, and the clusters take over close up.
      e.beam.enabled = step !== 'pools' || Math.hypot(g.x - camera.x, g.z - camera.z) > 250;
      // Pulsing slowly, each a little out of step, and wider from far off so it's still a few pixels across.
      const far = Math.min(5, Math.max(1, Math.hypot(g.x - camera.x, g.z - camera.z) / 1000));
      const pulse = (1 + Math.sin(this.time * 1.3 + i * 2) * 0.25) * far;
      e.beam.setLocalScale(pulse, 1, pulse);
      const swell = 1 + Math.sin(this.time * 1.3 + i * 2) * 0.06;
      e.eggs.setLocalScale(swell, swell, swell);
    });
  }

  /** The Dive's pods not yet popped, glowing on the floor, with a column of light over them from the water. */
  private dive(near: (q: { x: number; z: number }, range: number) => boolean, camera: { x: number; z: number }) {
    const p = this.story.progress;
    const pods = this.story.map.dive.pods;
    // Out after Dee's briefing, which starts the dive.
    const on = p.step === 'dive' && p.rallied === true;
    pods.forEach((q, i) => {
      const show = on && !p.pods?.includes(i) && near(q, 600);
      let e = this.divePods[i] ?? null;
      if (show && !e) {
        e = meshEntity(this.app.graphicsDevice, `Sunken pod ${i + 1}`, this.mesh('pod', podModel));
        const glow = meshEntity(this.app.graphicsDevice, 'Sunken pod glow', this.mesh('pod-glow', podGlow), { castShadows: false, receiveShadows: false, material: glowMaterial() });
        e.addChild(glow);
        e.setPosition(q.x, q.y - diveRules.rise, q.z);
        e.setEulerAngles(0, i * 70, 0);
        this.app.root.addChild(e);
        this.divePods[i] = e;
      } else if (!show && e) {
        e.destroy();
        this.divePods[i] = e = null;
      }
      if (e) {
        const swell = diveRules.scale * (1 + Math.sin(this.time * 1.6 + i * 2) * 0.05);
        e.setLocalScale(swell, swell, swell);
      }
    });
    const left = pods.filter((_, i) => !p.pods?.includes(i));
    const mid = left[Math.floor(left.length / 2)];
    const show = on && mid !== undefined && near(mid, 9000);
    if (show && !this.diveBeam) {
      this.diveBeam = meshEntity(this.app.graphicsDevice, 'Dive glow beam', this.mesh('glow-beam', glowBeamModel), { castShadows: false, receiveShadows: false, material: bulbGlowMaterial() });
      this.app.root.addChild(this.diveBeam);
    } else if (!show && this.diveBeam) {
      this.diveBeam.destroy();
      this.diveBeam = null;
    }
    if (this.diveBeam && mid) {
      this.diveBeam.setPosition(mid.x, this.world.waterLevel - 0.2, mid.z);
      // Thin up close, so it doesn't wall off the view, and wider from far off.
      const d = Math.hypot(mid.x - camera.x, mid.z - camera.z);
      const w = Math.min(5, Math.max(0.35, d / 1000)) * (1 + Math.sin(this.time * 1.3) * 0.2);
      this.diveBeam.setLocalScale(w, 1, w);
    }
  }

  /** Frank's plane circles high over the Tide Mother while she's up. */
  private frank(near: (q: { x: number; z: number }, range: number) => boolean) {
    const v = this.story.motherView();
    const show = v !== null && near(v, 3000);
    if (show && !this.frankPlane) {
      this.frankPlane = meshEntity(this.app.graphicsDevice, "Pilot Frank's plane", this.mesh('frank-plane', () => planeModel(specs.plane as Parameters<typeof planeModel>[0]).body));
      this.app.root.addChild(this.frankPlane);
    } else if (!show && this.frankPlane) {
      this.frankPlane.destroy();
      this.frankPlane = null;
    }
    if (!this.frankPlane || !v) return;
    const { circle, height } = motherRules.frank;
    // Round her once a minute or so, banked into the turn; nose along the circle (models face -z).
    const a = (this.time * 55) / circle;
    this.frankPlane.setPosition(v.x + Math.cos(a) * circle, this.world.waterLevel + height, v.z + Math.sin(a) * circle);
    this.frankPlane.setEulerAngles(0, (-a * 180) / Math.PI, 0);
    this.frankPlane.rotateLocal(0, 0, 25);
  }

  /** The lanterns, floating out across the bay after dark once the second act is over. */
  private lanternsOut(near: (q: { x: number; z: number }, range: number) => boolean) {
    const spots = this.story.map.mother.spots;
    const show = this.story.progress.step === 'over' && this.night() && spots.some((q) => near(q, 6000));
    if (show && !this.lanterns) {
      this.lanterns = meshEntity(this.app.graphicsDevice, 'Bay lanterns', this.mesh('bay-lanterns', () => lanternsModel(this.story.map.mother.spots, this.world)), {
        castShadows: false,
        receiveShadows: false,
        material: bulbGlowMaterial(),
      });
      this.app.root.addChild(this.lanterns);
    } else if (!show && this.lanterns) {
      this.lanterns.destroy();
      this.lanterns = null;
    }
    if (this.lanterns) this.lanterns.setPosition(Math.sin(this.time * 0.05) * 3, Math.sin(this.time * 0.8) * 0.05, Math.cos(this.time * 0.04) * 3);
  }

  /** Run the Bay's rafts not yet sunk, bobbing on the water. */
  private bay(near: (q: { x: number; z: number }, range: number) => boolean) {
    const p = this.story.progress;
    this.story.map.bay.rafts.forEach((r, i) => {
      const show = p.step === 'bay' && !p.rafts?.includes(i) && near(r, 2500);
      let e = this.rafts[i] ?? null;
      if (show && !e) {
        e = meshEntity(this.app.graphicsDevice, `Pod raft ${i + 1}`, this.mesh('pod-raft', raftModel), { castShadows: false });
        this.app.root.addChild(e);
        this.rafts[i] = e;
      } else if (!show && e) {
        e.destroy();
        this.rafts[i] = e = null;
      }
      if (!e) return;
      e.setPosition(r.x, this.world.waterLevel + 0.08 + Math.sin(this.time * 1.1 + i) * 0.05, r.z);
      e.setEulerAngles(Math.sin(this.time * 0.9 + i) * 1.5, i * 40, Math.cos(this.time * 0.7 + i) * 1.5);
    });
  }

  /** Entity `i` of a pool, made the first time it's wanted; the rest hidden. */
  private pooled(list: Entity[], count: number, make: () => Entity) {
    while (list.length < count) {
      const e = make();
      this.app.root.addChild(e);
      list.push(e);
    }
    list.forEach((e, i) => (e.enabled = i < count));
    return list;
  }

  /** The goo the nest lobs (specs/22-story.md#the-nest-fight): its rings, flight and puddles. */
  private nestFight(time: number) {
    const fx = this.story.nestFx;
    const nest = this.story.map.nest;
    const g = (x: number, z: number) => this.world.ground(x, z, 1e4).y;
    const rings = fx.rings(time);
    const glow = { castShadows: false, receiveShadows: false, material: glowMaterial() };
    this.pooled(this.rings, rings.length, () => meshEntity(this.app.graphicsDevice, 'Goo ring', this.mesh('goo-ring', ringModel), glow));
    this.pooled(this.fills, rings.length, () => meshEntity(this.app.graphicsDevice, 'Goo ring fill', this.mesh('goo-ring', ringModel), glow));
    this.pooled(this.balls, rings.length, () => meshEntity(this.app.graphicsDevice, 'Goo lob', this.mesh('goo-lob', lobModel)));
    const top = g(nest.x, nest.z) + 3.6;
    rings.forEach((r, i) => {
      const y = g(r.x, r.z) + 0.05;
      const d = r.radius * 2;
      this.rings[i].setPosition(r.x, y, r.z);
      this.rings[i].setLocalScale(d, 1, d);
      // A second ring closing in as it comes down.
      const f = d * Math.max(0.05, 1 - r.done);
      this.fills[i].setPosition(r.x, y, r.z);
      this.fills[i].setLocalScale(f, 1, f);
      // The ball, on an arc from the top of the nest.
      const t = r.done;
      const bx = nest.x + (r.x - nest.x) * t,
        bz = nest.z + (r.z - nest.z) * t;
      const by = top + (y - top) * t + Math.sin(Math.PI * t) * 14;
      this.balls[i].setPosition(bx, by, bz);
    });
    const pools = fx.puddles(time);
    this.pooled(this.pools, pools.length, () => meshEntity(this.app.graphicsDevice, 'Goo puddle', this.mesh('goo-puddle', () => slickModel([[0, 0, 0]])), { castShadows: false }));
    pools.forEach((p, i) => {
      const s = (p.radius / 2.2) * Math.min(1, p.left / 1.5);
      this.pools[i].setPosition(p.x, g(p.x, p.z) + 0.02, p.z);
      this.pools[i].setLocalScale(s, 1, s);
    });
  }

  update(dt: number, camera: { x: number; z: number }, target: { x: number; z: number; label?: string; top?: number } | null) {
    this.time += dt;
    this.nestFight(this.story.clockTime);
    const near = (q: { x: number; z: number }, range: number) => Math.hypot(q.x - camera.x, q.z - camera.z) < range;
    this.climb(near);
    this.clues(near);
    this.coast(near, camera);
    this.creekGlow(near, camera);
    this.bay(near);
    this.dive(near, camera);
    this.frank(near);
    this.lanternsOut(near);
    for (const id of characterIds) {
      // At their place, or gathered round Rosa for the ending.
      const c = this.story.placeOf(id);
      let p = this.people.get(id);
      // Ranger Kai is up the grade with someone (specs/22-story.md#ranger-kai-rides-along), or Frank in the air.
      if (!near(c, 300) || this.story.away(id)) {
        if (p) p.actor.visible = false;
        continue;
      }
      if (!p) {
        const look = looks[id];
        const actor = new PersonActor(this.app, `story-${id}`, personModel(look));
        const mark = meshEntity(this.app.graphicsDevice, 'News', this.mesh('mark', markModel), { castShadows: false, material: glowMaterial() });
        actor.root.addChild(mark);
        mark.setLocalPosition(0, look.height + 0.45, 0);
        this.people.set(id, (p = { actor, mark, yaw: c.yaw, greeted: false, wave: 0 }));
      }
      p.actor.visible = true;
      // Within 8 m they turn to face you, waving the first time; talking, they gesture.
      const ground = this.world.ground(c.x, c.z, 1e4).y;
      const hero = watchedBy(this.players(), c, Infinity);
      const distance = hero ? Math.hypot(hero.x - c.x, hero.z - c.z) : Infinity;
      if (distance > 15) p.greeted = false;
      if (distance < 8 && !p.greeted) [p.greeted, p.wave] = [true, 1.5];
      p.wave = Math.max(0, p.wave - dt);
      const want = hero && distance < 8 ? Math.atan2(-(hero.x - c.x), -(hero.z - c.z)) : c.yaw;
      p.yaw += Math.atan2(Math.sin(want - p.yaw), Math.cos(want - p.yaw)) * (1 - Math.exp(-dt * 3));
      const cos = Math.cos(p.yaw),
        sin = Math.sin(p.yaw);
      const lookAt =
        hero && distance < 10
          ? new V3((hero.x - c.x) * cos - (hero.z - c.z) * sin, hero.y + 1.5 - ground, (hero.x - c.x) * sin + (hero.z - c.z) * cos)
          : undefined;
      const gesture = this.talking() === id ? 'talk' : p.wave > 0 ? 'wave' : undefined;
      p.actor.apply(p.actor.animator.update(dt, { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: looks[id].height, yaw: p.yaw, lookAt, gesture }));
      p.actor.stand(c.x, ground, c.z, p.yaw);
      p.mark.enabled = this.story.hasNews(id);
      p.mark.setLocalEulerAngles(0, this.time * 120, 0);
      p.mark.setLocalPosition(0, looks[id].height + 0.45 + Math.sin(this.time * 3) * 0.08, 0);
    }
    // Pickups, spinning and bobbing.
    const live = new Set<number>();
    for (const pick of this.story.pickups) {
      if (!near(pick, 200)) continue;
      live.add(pick.id);
      let e = this.items.get(pick.id);
      if (!e) {
        e = meshEntity(this.app.graphicsDevice, 'Pickup', this.mesh(pick.item, () => itemModel(pick.item)), {
          castShadows: false,
          material: pick.item === 'acorn' ? glowMaterial() : undefined,
        });
        this.app.root.addChild(e);
        this.items.set(pick.id, e);
      }
      const y = this.world.ground(pick.x, pick.z, 1e4).y;
      e.setPosition(pick.x, y + 0.35 + Math.sin(this.time * 2.5 + pick.id) * 0.1, pick.z);
      e.setEulerAngles(0, this.time * 90 + pick.id * 40, 0);
      const s = pick.item === 'acorn' ? 1.6 : 1;
      e.setLocalScale(s, s, s);
    }
    for (const [id, e] of this.items)
      if (!live.has(id)) {
        e.destroy();
        this.items.delete(id);
      }
    // The beacon: shown from afar, hidden once you're close enough to see what it marks. A glow
    // is its own column of light (specs/49-the-tide-things.md#glow-watch): no gold one over it.
    // Under something in the air (a challenge's ring), it rises only to its `top`.
    const y = target ? this.world.ground(target.x, target.z, 1e4).y : 0;
    const height = target?.top === undefined ? beaconHeight : target.top - y;
    // She's big and bright enough to see from 250 m.
    const show = target !== null && !near(target, target.label === 'Tide Mother' ? 250 : 30) && target.label !== 'Glow' && height > 1;
    this.beacon.enabled = show;
    if (show) {
      this.beacon.setPosition(target!.x, y, target!.z);
      const pulse = 1 + Math.sin(this.time * 2) * 0.15;
      this.beacon.setLocalScale(pulse, height / beaconHeight, pulse);
    }
  }
}

/**
 * Forty paper lanterns in two drifts, where the Tide Mother rose off Sausalito and where she fell
 * off the Mill Valley shore: each a warm glowing lantern on the water, scattered within 120 m
 * (seeded, so the same on every device), none on land.
 */
function lanternsModel(spots: { x: number; z: number }[], world: PhysicsWorld) {
  const m = new MeshData();
  const drifts = [spots[0], spots[spots.length - 1]].filter(Boolean);
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < 40 && drifts.length; i++) {
    const c = drifts[i % drifts.length];
    const a = random() * Math.PI * 2,
      r = 15 + Math.sqrt(random()) * 105;
    const x = c.x + Math.cos(a) * r,
      z = c.z + Math.sin(a) * r;
    if (world.ground(x, z, world.waterLevel - 1).y > world.waterLevel - 0.5) continue;
    const y = world.waterLevel + 0.1;
    const warm = random() < 0.5 ? 0xffb347 : 0xffd27a;
    m.box(x, y + 0.6, z, 0.9, 1.2, 0.9, { bottom: warm, top: 0xfff1c4 }, [0.75, 0.75]);
  }
  return m;
}
