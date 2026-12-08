// Halloween night in the streets, drawn (specs/52-autumn.md#r4--halloween-night): the blockades'
// ROAD CLOSED sawhorses, which knock over like props (the cruisers and officers are traffic's own,
// drawn with the town), the homeowners who open their doors with a bowl when a group or you knock,
// and the self-serve bowls with their "Please take one" signs on one decorated house in five.
import { type AppBase, Entity, type Mesh, MeshInstance } from 'playcanvas';
import { MeshData } from '../world/lowpoly';
import type { MillValley } from '../world/map';
import { randomLook } from '../world/models';
import type { DecoratedHouse } from '../gameplay/halloween';
import type { HalloweenStreets } from '../gameplay/halloween-streets';
import type { Person } from '../gameplay/traffic';
import { glowMaterial, lowPolyMaterial, toMesh } from './meshes';
import { PersonActor } from './actors';
import { personModelFor } from './person-models';

export const streetActorRules = {
  /** Sawhorses drawn within this of you, m; knocked by anything this fast or faster, m/s. */
  sawhorseRange: 160,
  knockSpeed: 1.5,
  /** Homeowners and porch bowls drawn within this of you, m. */
  doorRange: 70,
  bowlRange: 110,
  /** How long a homeowner stands at the door after you knock, s. */
  answer: 6,
  /** Knocks heard within this, m. */
  hear: 25,
};

/** A 3×5 pixel font for the barricade's words, rows top to bottom. */
const glyphs: Record<string, string[]> = {
  R: ['110', '101', '110', '101', '101'],
  O: ['111', '101', '101', '101', '111'],
  A: ['010', '101', '111', '101', '101'],
  D: ['110', '101', '101', '101', '110'],
  C: ['111', '100', '100', '100', '111'],
  L: ['100', '100', '100', '100', '111'],
  S: ['111', '100', '111', '001', '111'],
  E: ['111', '100', '110', '100', '111'],
  ' ': ['000', '000', '000', '000', '000'],
};

/** Dark lettering on a panel facing ±z at `y`, centered, `px` m a pixel. */
function letter(m: MeshData, text: string, y: number, px: number, z: number, color: number) {
  const width = text.length * 4 - 1;
  const x0 = (-width * px) / 2;
  [...text].forEach((ch, i) => {
    const rows = glyphs[ch] ?? glyphs[' '];
    rows.forEach((row, r) => {
      // Runs of lit pixels as one box each.
      for (let c = 0; c < 3; ) {
        if (row[c] !== '1') {
          c++;
          continue;
        }
        let e = c;
        while (e < 3 && row[e] === '1') e++;
        const cx = x0 + (i * 4 + (c + e) / 2) * px;
        const cy = y + (2 - r) * px;
        m.box(cx, cy, z, (e - c) * px, px, 0.006, color);
        c = e;
      }
    });
  });
}

/** A ROAD CLOSED barricade: two A-frame legs, a striped rail and a lettered board, about 1.8 m wide. Origin on the ground, middle. */
export function sawhorseMesh(): MeshData {
  const m = new MeshData();
  const white = 0xf2f0ea,
    orange = 0xe8641c,
    leg = 0x8a8f96,
    ink = 0x16161a;
  for (const s of [-1, 1]) {
    const x = s * 0.78;
    m.cylinder([x, 0, -0.28], [x, 1.1, 0], 0.025, 0.025, 4, leg);
    m.cylinder([x, 0, 0.28], [x, 1.1, 0], 0.025, 0.025, 4, leg);
    m.box(x, 0.03, 0, 0.08, 0.06, 0.62, leg);
  }
  // The striped top rail: orange and white bands.
  const bands = 8;
  for (let i = 0; i < bands; i++) m.box(-0.9 + (i + 0.5) * (1.8 / bands), 1.02, 0, 1.8 / bands, 0.16, 0.035, i % 2 ? white : orange);
  // The board below it, lettered on both faces.
  m.box(0, 0.72, 0, 1.6, 0.3, 0.03, white);
  for (const z of [-0.019, 0.019]) letter(m, 'ROAD CLOSED', 0.72, 0.032, z, ink);
  return m;
}

/** A porch stool with a bowl of candy, and a little sign on a stake reading "Please take one" (in lines too small to read). */
export function selfServeMesh(): MeshData {
  const m = new MeshData();
  const wood = 0x6b4a30;
  for (const [x, z] of [
    [-0.14, -0.14],
    [0.14, -0.14],
    [-0.14, 0.14],
    [0.14, 0.14],
  ])
    m.box(x, 0.22, z, 0.035, 0.44, 0.035, wood);
  m.box(0, 0.46, 0, 0.38, 0.04, 0.38, wood);
  m.cylinder([0, 0.48, 0], [0, 0.6, 0], 0.11, 0.17, 10, 0xe8701c);
  const candy = [0xd63a3a, 0xf2c230, 0x7a3fb0, 0x2e9e5a, 0xf2f0ea, 0x3a7ad6];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const r = 0.04 + (i % 3) * 0.035;
    m.box(Math.cos(a) * r, 0.605 + (i % 2) * 0.015, Math.sin(a) * r, 0.05, 0.025, 0.03, candy[i % candy.length]);
  }
  // The sign, beside the stool, facing out (+z).
  m.box(0.36, 0.35, 0.05, 0.025, 0.7, 0.025, wood);
  m.box(0.36, 0.78, 0.065, 0.36, 0.24, 0.015, 0xf6f2e4);
  for (let i = 0; i < 3; i++) m.box(0.36, 0.84 - i * 0.06, 0.074, 0.26 - i * 0.06, 0.018, 0.004, 0x3a2a6e);
  return m;
}

/** The candy bowl a homeowner holds out. */
function bowlMesh(): MeshData {
  const m = new MeshData();
  m.cylinder([0, -0.04, 0], [0, 0.05, 0], 0.08, 0.13, 10, 0xe8701c);
  const candy = [0xd63a3a, 0xf2c230, 0x7a3fb0, 0x2e9e5a];
  for (let i = 0; i < 6; i++) m.box(Math.cos(i * 2.1) * 0.06, 0.055, Math.sin(i * 2.1) * 0.06, 0.045, 0.02, 0.025, candy[i % 4]);
  return m;
}

/** A lit doorway, its door swung open. */
function doorwayMesh(): MeshData {
  const m = new MeshData();
  m.box(0, 1.02, 0, 0.92, 2.04, 0.04, 0xffc070);
  return m;
}

/** Things that knock a sawhorse over: where, how fast, and how wide. */
export interface StreetMover {
  x: number;
  z: number;
  speed: number;
  radius: number;
}

/** A knock or ring at a lit door this frame, for its sounds. */
export interface DoorKnock {
  house: DecoratedHouse;
  x: number;
  y: number;
  z: number;
  /** A group of trick-or-treaters' (rather than yours). */
  group: boolean;
}

interface Sawhorse {
  entity: Entity;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** 0 standing, to 1 flat; which way it falls (±1 about its own x). */
  fall: number;
  way: number;
  down: boolean;
}

const homeownerLooks = (() => {
  let seed = 31;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  return Array.from({ length: 4 }, () => randomLook(random));
})();

export class HalloweenStreetRenderer {
  private readonly root = new Entity('HalloweenStreets');
  private readonly meshes = new Map<string, Mesh>();
  private readonly sawhorses = new Map<string, Sawhorse>();
  private readonly homeowners = new Map<number, { actor: PersonActor; bowl: Entity; doorway: Entity }>();
  private readonly porchBowls = new Map<number, Entity>();
  /** Doors with a group at them last frame, and doors you knocked at (until when). */
  private occupied = new Set<number>();
  private readonly answered = new Map<number, number>();

  constructor(
    private readonly app: AppBase,
    private readonly world: MillValley,
  ) {
    app.root.addChild(this.root);
  }

  private mesh(key: string, make: () => MeshData): Mesh {
    let m = this.meshes.get(key);
    if (!m) {
      m = toMesh(this.app.graphicsDevice, make());
      m.incRefCount();
      this.meshes.set(key, m);
    }
    return m;
  }

  private entity(name: string, key: string, make: () => MeshData, glow = false) {
    const e = new Entity(name);
    e.addComponent('render', { meshInstances: [new MeshInstance(this.mesh(key, make), glow ? glowMaterial() : lowPolyMaterial())], castShadows: false, receiveShadows: !glow });
    this.root.addChild(e);
    return e;
  }

  /** You knocked or rang at `house`: someone comes to the door (unless the bowl's out on the porch). */
  knock(house: DecoratedHouse, now: number) {
    if (!house.selfServe) this.answered.set(house.id, now + streetActorRules.answer);
  }

  /**
   * Draws the evening near `eye`: `closed` whether the streets are closed now, `lit` whether the
   * doors are lit, `people` the town's (a door visit is a group's leader at its spot). Returns the
   * knocks that started this frame, near enough to hear.
   */
  update(dt: number, now: number, closed: boolean, lit: boolean, eye: { x: number; y: number; z: number }, streets: HalloweenStreets | null, people: readonly Person[], movers: StreetMover[]): DoorKnock[] {
    const R = streetActorRules;
    const knocks: DoorKnock[] = [];
    this.root.enabled = Boolean(streets) && (closed || lit);
    if (!streets || !this.root.enabled) {
      for (const s of this.sawhorses.values()) s.entity.destroy();
      this.sawhorses.clear();
      this.clearDoors();
      this.occupied.clear();
      return knocks;
    }
    const map = streets.map;

    // The sawhorses at the blockades near you; they stand up again once you're well away.
    const seen = new Set<string>();
    if (closed)
      for (const b of map.blockades) {
        if (Math.hypot(b.cruiser.x - eye.x, b.cruiser.z - eye.z) > R.sawhorseRange) continue;
        b.sawhorses.forEach((h, k) => {
          const key = `${b.index}:${k}`;
          seen.add(key);
          let s = this.sawhorses.get(key);
          if (!s) {
            const entity = this.entity('Sawhorse', 'sawhorse', sawhorseMesh);
            s = { entity, x: h.x, y: this.world.ground(h.x, h.z, Infinity).y, z: h.z, yaw: h.yaw, fall: 0, way: 1, down: false };
            this.sawhorses.set(key, s);
          }
          if (!s.down)
            for (const m of movers) {
              if (m.speed < R.knockSpeed || Math.hypot(m.x - s.x, m.z - s.z) > m.radius + 0.9) continue;
              // Pushed over away from whatever hit it.
              const fx = Math.sin(s.yaw),
                fz = Math.cos(s.yaw);
              s.way = (s.x - m.x) * fx + (s.z - m.z) * fz >= 0 ? 1 : -1;
              s.down = true;
            }
          s.fall = Math.min(1, s.fall + (s.down ? dt * 3 : 0));
          const k2 = s.fall * s.fall;
          s.entity.setPosition(s.x, s.y, s.z);
          s.entity.setEulerAngles(0, (s.yaw * 180) / Math.PI, 0);
          s.entity.rotateLocal(s.way * 84 * k2, 0, 0);
        });
      }
    for (const [key, s] of this.sawhorses)
      if (!seen.has(key)) {
        s.entity.destroy();
        this.sawhorses.delete(key);
      }

    // Who's at a door: a group's leader standing at its spot, or you, lately.
    const now2 = new Set<number>();
    const atDoor = new Map<number, DecoratedHouse>();
    for (const p of people) {
      if (!p.bench || p.bench.phase !== 'sit') continue;
      const door = streets.door(p.bench.index);
      if (!door) continue;
      now2.add(p.bench.index);
      atDoor.set(door.house.id, door.house);
      if (!this.occupied.has(p.bench.index) && Math.hypot(door.spot.x - eye.x, door.spot.z - eye.z) <= R.hear)
        knocks.push({ house: door.house, x: door.spot.x, y: door.house.door.y + 1.2, z: door.spot.z, group: true });
    }
    this.occupied = now2;
    for (const [id, until] of this.answered) if (until < now) this.answered.delete(id);
    const answering = new Set<number>();
    for (const d of map.doors) {
      const house = d.house;
      const near = Math.hypot(house.door.x - eye.x, house.door.z - eye.z);
      if (!house.selfServe && near <= R.doorRange && (atDoor.has(house.id) || this.answered.has(house.id))) answering.add(house.id);
      // The self-serve bowls, out for the evening.
      const bowl = this.porchBowls.get(house.id);
      const show = lit && house.selfServe && !house.smashed && near <= R.bowlRange;
      if (show && !bowl) {
        const e = this.entity('PorchBowl', 'selfServe', selfServeMesh);
        // Beside the door, along the wall, facing the street.
        const nx = -Math.sin(house.door.yaw),
          nz = -Math.cos(house.door.yaw);
        const x = house.door.x - nz * 0.95,
          z = house.door.z + nx * 0.95;
        e.setPosition(x, this.world.ground(x, z, house.door.y + 2).y, z);
        e.setEulerAngles(0, (house.door.yaw * 180) / Math.PI + 180, 0);
        this.porchBowls.set(house.id, e);
      } else if (!show && bowl) {
        bowl.destroy();
        this.porchBowls.delete(house.id);
      }
    }

    // The homeowners at their open doors, holding out a bowl.
    for (const [id, h] of this.homeowners)
      if (!answering.has(id)) {
        h.actor.root.destroy();
        h.bowl.destroy();
        h.doorway.destroy();
        this.homeowners.delete(id);
      }
    for (const id of answering) {
      const house = map.doors.find((d) => d.house.id === id)!.house;
      let h = this.homeowners.get(id);
      const nx = -Math.sin(house.door.yaw),
        nz = -Math.cos(house.door.yaw);
      if (!h) {
        const look = homeownerLooks[id % homeownerLooks.length];
        const actor = new PersonActor(this.app, `homeowner-${id % homeownerLooks.length}`, personModelFor(`homeowner-${id % homeownerLooks.length}`, look), id % 97);
        actor.root.reparent(this.root);
        const bowl = this.entity('CandyBowl', 'bowl', bowlMesh);
        const doorway = this.entity('Doorway', 'doorway', doorwayMesh, true);
        // On the wall, a step behind them (the door spot stands 1.1 m out from it).
        doorway.setPosition(house.door.x - nx * 1.06, house.door.y, house.door.z - nz * 1.06);
        doorway.setEulerAngles(0, (house.door.yaw * 180) / Math.PI, 0);
        h = { actor, bowl, doorway };
        this.homeowners.set(id, h);
      }
      const look = homeownerLooks[id % homeownerLooks.length];
      h.actor.apply(h.actor.animator.update(dt, { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: look.height, gesture: 'sing' }));
      h.actor.stand(house.door.x - nx * 0.7, house.door.y, house.door.z - nz * 0.7, house.door.yaw);
      // The bowl between their hands (the right palm, a hand's width toward the left, held out).
      const palm = h.actor.palm();
      const lx = nz,
        lz = -nx;
      h.bowl.setPosition(palm.x + lx * 0.11 + nx * 0.06, palm.y + 0.02, palm.z + lz * 0.11 + nz * 0.06);
    }
    return knocks;
  }

  private clearDoors() {
    for (const h of this.homeowners.values()) {
      h.actor.root.destroy();
      h.bowl.destroy();
      h.doorway.destroy();
    }
    this.homeowners.clear();
    for (const b of this.porchBowls.values()) b.destroy();
    this.porchBowls.clear();
  }
}
