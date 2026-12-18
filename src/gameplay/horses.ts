// Horse Hill's herd (specs/44-horses.md): ten named horses wandering the hill in small groups,
// grazing as they go; the three wild ones that shy from anyone moving fast and have to be crept
// up on and calmed; riding them; and which ones you've tamed, kept by the browser.
import { visibleDino } from './dino-encounters';
import { axisOf } from '../controls/bindings';
import { V3 } from '../physics/math';
import { gravity } from '../physics/rigid-body';
import type { PhysicsWorld } from '../physics/world';
import type { HorseKind } from '../world/models/animals';
import type { Target, Walker } from './simulation';
import { farFromAll, type Town } from './town';
import { gaitRate } from './animal-motion';
import { animalHip } from '../world/models/animals';
import { hash01 } from '../net/objects';
import { saveKeys } from './saves';

export interface HorseProfile {
  id: string;
  name: string;
  kind: HorseKind;
  /** Galloping speed, m/s. */
  top: number;
  /** Which of the pasture's patches its group keeps to. */
  paddock: number;
  /** Wild until tamed: how many presses of Space calm it (specs/44-horses.md#taming). */
  presses?: number;
}

export const horseRoster: readonly HorseProfile[] = [
  { id: 'clover', name: 'Clover', kind: 'chestnut', top: 10, paddock: 0 },
  { id: 'maple', name: 'Maple', kind: 'palomino', top: 9.8, paddock: 0 },
  { id: 'oatmeal', name: 'Oatmeal', kind: 'buckskin', top: 9.4, paddock: 0 },
  { id: 'juniper', name: 'Juniper', kind: 'bay', top: 11, paddock: 1 },
  { id: 'pepper', name: 'Pepper', kind: 'dappleGray', top: 10.5, paddock: 1 },
  { id: 'domino', name: 'Domino', kind: 'pinto', top: 10.4, paddock: 1 },
  { id: 'sage', name: 'Sage', kind: 'darkBay', top: 10.8, paddock: 2 },
  { id: 'comet', name: 'Comet', kind: 'blaze', top: 15.6, paddock: 2, presses: 12 },
  { id: 'ember', name: 'Ember', kind: 'copper', top: 14.8, paddock: 3, presses: 10 },
  { id: 'storm', name: 'Storm', kind: 'blueRoan', top: 14, paddock: 3, presses: 9 },
];

export const horseRules = {
  /** Wandering: walking to a new patch, hurrying to catch up, and drifting as it grazes, m/s. */
  walk: 1.6,
  catchUp: 3.6,
  drift: 0.5,
  /** Seconds a group stays on one patch. */
  patch: [20, 50] as const,
  /** Only horses this near a player move, m. */
  awake: 600,
  /** A wild horse minds someone moving faster than a creep within `near`, running within `far`, or driving within `drive`. */
  creep: 2.5,
  run: 6,
  near: 14,
  far: 28,
  drive: 35,
  /** Seconds of warning before it bolts, and to relax again. */
  warn: 0.8,
  relax: 2,
  bolt: 4,
  boltSpeed: 11,
  /** Shots and blasts within this send any horse off, m. */
  startle: 30,
  /** Vehicles faster than this knock a horse over, m/s; it lies this long, s. */
  knockSpeed: 4,
  down: 2,
  /** How near you swing up onto one, from its middle, m. */
  reach: 2.4,
  /** Riding: trotting and backing speeds, getting off below this, the jump, the deepest wade, m and m/s. */
  trot: 5,
  back: 1.2,
  getOff: 5.8,
  jump: 5.6,
  wade: 0.9,
  /** A step up or a fall a horse takes; landing faster than `safe` m/s hurts its rider. */
  step: 0.9,
  safe: 11,
  /** Radians per second it turns, standing and flat out. */
  turn: [2.6, 1.3] as const,
  /** Taming: seconds of grip, calm lost a second, the least time between presses, and calm kept after a fall. */
  grip: 7,
  fade: 0.04,
  press: 0.12,
  keep: 0.5,
  /** A horse left away from home is back once every player is this far from both, m. */
  goHome: 120,
};

export interface Spot {
  x: number;
  z: number;
  yaw: number;
}

/** Where the herd lives: `ok` is grass it may wander onto, `water` what it never stands in. */
export interface Pasture {
  paddocks: { x: number; z: number; range: number }[];
  /** Where tamed horses wait. */
  stalls: Spot[];
  ok(x: number, z: number): boolean;
  water(x: number, z: number): boolean;
}

export type HorseState = 'graze' | 'walk' | 'wary' | 'bolt' | 'down' | 'buck' | 'ridden' | 'remote';

export interface Horse extends HorseProfile {
  x: number;
  y: number;
  z: number;
  /** Heading: 0 faces north (-z), positive turns left. */
  yaw: number;
  speed: number;
  vy: number;
  state: HorseState;
  tamed: boolean;
  /** Seconds left in a timed state. */
  timer: number;
  /** 0–1 toward bolting. */
  wariness: number;
  /** Calm kept from the last try at taming it. */
  memory: number;
  /** Which way it's bolting. */
  heading: { x: number; z: number };
  /** Its own spot on its group's patch, from the patch's middle. */
  offset: { x: number; z: number };
  /** Somewhere to drift to while grazing. */
  drift: { x: number; z: number; time: number } | null;
  /** Left somewhere by a rider: it grazes there until it goes home. */
  left: { x: number; z: number } | null;
  /** Another player's mount, bucking under them. */
  bucking?: boolean;
  /** Its gait phase (0–1), kept where it's simulated for every device to step its legs by (docs/object-model-design.md). */
  gait?: number;
}

/** The struggle to tame the horse you're on: calm 0–1 fills as you soothe it, grip 1–0 runs out. */
export interface Struggle {
  calm: number;
  grip: number;
  /** Seconds since the last press that counted. */
  since: number;
  /** Which way it's circling, and for how long. */
  turn: number;
  time: number;
}

/** What riding needs from the game. */
export interface RideEnv {
  walker: Walker;
  /** Space went down this step. */
  spacePressed: boolean;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  surfaceAt(x: number, z: number): number;
  /** Moving things around (x, z): vehicles, people, monsters. */
  circles(x: number, z: number): { x: number; z: number; radius: number; y0: number; y1: number; velocity: V3 }[];
  hurt(amount: number): void;
  /** Off the horse into a tumble at `velocity`. */
  thrown(velocity: V3): void;
  message(text: string, seconds?: number): void;
}

export interface HorseStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const storageKey = saveKeys.horses.key;

export function loadTamed(storage?: HorseStorage | null): string[] {
  try {
    const list: unknown = JSON.parse(storage?.getItem(storageKey) ?? '[]');
    if (!Array.isArray(list)) return [];
    return [...new Set(list.filter((id): id is string => horseRoster.some((h) => h.id === id && h.presses !== undefined)))];
  } catch {
    return [];
  }
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const yawToward = (dx: number, dz: number) => Math.atan2(-dx, -dz);
/** A horse's body for bumping: two circles, at the shoulders and the quarters. */
const ends = [0.85, -0.6];
const bodyRadius = 0.45;

export class Horses {
  readonly horses: Horse[];
  /** The one you're on, and while it's still wild, the struggle. */
  riding: Horse | null = null;
  struggle: Struggle | null = null;
  /** The ids you've tamed, in the order you tamed them. */
  readonly tamed: string[];
  private groups: { x: number; z: number; timer: number }[];
  /** Where the walker was put last ride step: anything else moving it takes you off. */
  private seat: { x: number; z: number } | null = null;
  private rand: () => number;

  constructor(
    private readonly world: PhysicsWorld,
    private readonly pasture: Pasture,
    private readonly options: { seed: number; storage?: HorseStorage | null; roster?: readonly HorseProfile[] },
  ) {
    let s = options.seed >>> 0 || 1;
    this.rand = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
    this.tamed = loadTamed(options.storage);
    this.groups = pasture.paddocks.map((p) => ({ x: p.x, z: p.z, timer: this.between(horseRules.patch) }));
    this.horses = (options.roster ?? horseRoster).map((profile, i) => {
      const angle = i * 2.4,
        offset = { x: Math.cos(angle) * (3 + (i % 3)), z: Math.sin(angle) * (3 + (i % 3)) };
      const p = pasture.paddocks[profile.paddock % pasture.paddocks.length];
      const h: Horse = {
        ...profile,
        x: p.x + offset.x,
        y: 0,
        z: p.z + offset.z,
        yaw: this.rand() * Math.PI * 2,
        speed: 0,
        vy: 0,
        state: 'graze',
        tamed: this.tamed.includes(profile.id),
        timer: 0,
        wariness: 0,
        memory: 0,
        heading: { x: 0, z: -1 },
        offset,
        drift: null,
        left: null,
      };
      if (h.tamed) this.stable(h);
      h.y = world.ground(h.x, h.z, 1e4).y;
      return h;
    });
  }

  horse(id: string) {
    return this.horses.find((h) => h.id === id);
  }

  /** Whether this horse still has to be tamed. */
  wild(h: Horse) {
    return h.presses !== undefined && !h.tamed;
  }

  private between([lo, hi]: readonly [number, number]) {
    return lo + this.rand() * (hi - lo);
  }

  /** A tamed horse's stall, by the order they were tamed in. */
  private stallOf(h: Horse) {
    const stalls = this.pasture.stalls;
    return stalls.length ? stalls[this.tamed.indexOf(h.id) % stalls.length] : null;
  }

  /** Puts a tamed horse back in its stall. */
  private stable(h: Horse) {
    const stall = this.stallOf(h);
    if (!stall) return;
    Object.assign(h, { x: stall.x, z: stall.z, yaw: stall.yaw, y: this.world.ground(stall.x, stall.z, 1e4).y, speed: 0, state: 'graze', left: null, drift: null });
  }

  /** Where this horse lives right now: its stall, where it was left, or its spot on its group's patch. */
  private homeOf(h: Horse) {
    if (h.left) return h.left;
    const stall = h.tamed ? this.stallOf(h) : null;
    if (stall) return stall;
    const g = this.groups[h.paddock % this.groups.length];
    return { x: g.x + h.offset.x, z: g.z + h.offset.z };
  }

  step(dt: number, town: Town) {
    if (!town.players.length) return;
    const r = horseRules;
    // Each group moves on to a new patch of its part of the hill now and then.
    this.groups.forEach((g, i) => {
      g.timer -= dt;
      if (g.timer > 0) return;
      g.timer = this.between(r.patch);
      const p = this.pasture.paddocks[i];
      for (let tries = 0; tries < 12; tries++) {
        const angle = this.rand() * Math.PI * 2,
          dist = Math.sqrt(this.rand()) * p.range;
        const x = p.x + Math.cos(angle) * dist,
          z = p.z + Math.sin(angle) * dist;
        if (!this.pasture.ok(x, z) || !this.clearWalk(g, x, z)) continue;
        Object.assign(g, { x, z });
        break;
      }
    });
    // Vehicles knock horses over.
    for (const v of town.vehicles) {
      if (Math.abs(v.speed) <= r.knockSpeed || v.sleeping) continue;
      for (const c of v.circles)
        for (const h of this.horses)
          if (h.state !== 'down' && h !== this.riding && h.state !== 'remote' && Math.abs(h.x - c.x) < 4 && Math.hypot(h.x - c.x, h.z - c.z) < c.radius + 0.8 && h.y < c.y1 && h.y + 1.4 > c.y0)
            this.knockDown(h, { x: v.velocity.x, z: v.velocity.z });
    }
    for (const h of this.horses) {
      if (h === this.riding) continue;
      if (h.state === 'remote') {
        // Someone else's mount: it's left where they had it once their poses stop.
        h.timer -= dt;
        if (h.timer <= 0) {
          h.bucking = false;
          this.leave(h);
        }
        continue;
      }
      // Left far from home with nobody about: back it goes.
      if (h.left && farFromAll(town, h.x, h.z, r.goHome)) {
        const was = h.left;
        h.left = null;
        const home = this.homeOf(h);
        if (farFromAll(town, home.x, home.z, r.goHome)) {
          Object.assign(h, { x: home.x, z: home.z, y: this.world.ground(home.x, home.z, 1e4).y, speed: 0, state: 'graze', drift: null });
          if (h.tamed) this.stable(h);
        } else h.left = was;
      }
      if (farFromAll(town, h.x, h.z, r.awake)) continue;
      const danger = visibleDino(town, h);
      if (danger && h.state !== 'down' && h.state !== 'bolt') this.boltFrom(h, danger);
      this.act(h, dt, town);
    }
    this.separate();
    for (const h of this.horses) if (h !== this.riding && h.state !== 'remote') this.stepGait(h, dt);
  }

  /** Whether the straight way from where a group is to (x, z) stays on its grass. */
  private clearWalk(from: { x: number; z: number }, x: number, z: number) {
    const steps = Math.ceil(Math.hypot(x - from.x, z - from.z) / 5);
    for (let i = 1; i < steps; i++) if (!this.pasture.ok(from.x + ((x - from.x) * i) / steps, from.z + ((z - from.z) * i) / steps)) return false;
    return true;
  }

  /** What would make a wild horse nervous: the nearest player or vehicle moving too fast too close. */
  private disturbance(h: Horse, town: Town) {
    const r = horseRules;
    for (const p of town.players) {
      if (!p.foot) continue;
      const d = Math.hypot(p.x - h.x, p.z - h.z);
      const speed = Math.abs(p.speed);
      if ((speed > r.creep && d < r.near) || (speed > r.run && d < r.far)) return p;
    }
    for (const v of town.vehicles) {
      if (Math.abs(v.speed) > 3 && !v.sleeping && Math.hypot(v.position.x - h.x, v.position.z - h.z) < r.drive) return v.position;
    }
    return null;
  }

  private act(h: Horse, dt: number, town: Town) {
    const r = horseRules;
    if (h.state === 'down') {
      h.timer -= dt;
      this.move(h, h.heading, Math.max(0, h.speed - 8 * dt), dt, false);
      if (h.timer <= 0) this.boltFrom(h, { x: h.x - h.heading.x, z: h.z - h.heading.z });
      return;
    }
    if (h.state === 'bolt') {
      h.timer -= dt;
      this.move(h, h.heading, r.boltSpeed, dt);
      if (h.timer <= 0) {
        h.state = 'walk';
        h.wariness = 0;
        // Near home, it drifts back to its group; far off (where a rider left it), it waits.
        const home = this.homeOf(h);
        if (Math.hypot(home.x - h.x, home.z - h.z) > 80) h.left = { x: h.x, z: h.z };
      }
      return;
    }
    if (this.wild(h)) {
      const from = this.disturbance(h, town);
      h.wariness = clamp(h.wariness + (from ? dt / r.warn : -dt / r.relax), 0, 1);
      if (from && h.wariness >= 1) return this.boltFrom(h, from);
      if (h.wariness > 0.1) {
        // Head up, turning to watch.
        h.state = 'wary';
        const watch = from ?? town.players.reduce((a, b) => (Math.hypot(a.x - h.x, a.z - h.z) < Math.hypot(b.x - h.x, b.z - h.z) ? a : b));
        h.yaw += clamp(wrap(yawToward(watch.x - h.x, watch.z - h.z) - h.yaw), -2 * dt, 2 * dt);
        this.move(h, h.heading, 0, dt);
        return;
      }
    }
    const home = this.homeOf(h);
    const d = Math.hypot(home.x - h.x, home.z - h.z);
    // Still on the way: walk, or trot to catch up when left behind.
    if (d > 2.5 && (h.state === 'walk' || d > 6)) {
      h.state = 'walk';
      h.drift = null;
      this.move(h, { x: (home.x - h.x) / d, z: (home.z - h.z) / d }, d > 16 ? r.catchUp : r.walk, dt);
      return;
    }
    h.state = 'graze';
    // A step or two now and then, with pauses.
    if (!h.drift || (h.drift.time -= dt) <= 0) {
      const stalled = h.tamed && !h.left;
      h.drift = this.rand() < 0.6 || stalled ? { x: h.x, z: h.z, time: 3 + this.rand() * 6 } : { x: home.x + (this.rand() - 0.5) * 5, z: home.z + (this.rand() - 0.5) * 5, time: 3 + this.rand() * 4 };
    }
    const dx = h.drift.x - h.x,
      dz = h.drift.z - h.z;
    const l = Math.hypot(dx, dz);
    this.move(h, l > 0.3 ? { x: dx / l, z: dz / l } : h.heading, l > 0.3 ? r.drift : 0, dt);
  }

  /** Moves a horse on its own: eased up to speed, keeping to its grass and out of water and walls. */
  private move(h: Horse, dir: { x: number; z: number }, speed: number, dt: number, face = true) {
    // Off at once when frightened; otherwise it eases into its stride.
    h.speed += clamp(speed - h.speed, -12 * dt, (h.state === 'bolt' ? 14 : 5) * dt);
    if (speed === 0 && h.speed < 0.05) h.speed = 0;
    const step = h.speed * dt;
    if (step <= 0) return;
    const onGrass = this.pasture.ok(h.x, h.z);
    const base = Math.atan2(dir.z, dir.x);
    let d: { x: number; z: number } | null = null;
    // The wanted way, then swinging either side until it's somewhere a horse may go.
    for (const turn of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, Math.PI]) {
      const c = { x: Math.cos(base + turn), z: Math.sin(base + turn) };
      const x = h.x + c.x * (step + 1.2),
        z = h.z + c.z * (step + 1.2);
      if (this.pasture.water(x, z) || (onGrass && !this.pasture.ok(x, z))) continue;
      d = c;
      break;
    }
    if (!d) {
      h.speed = 0;
      return;
    }
    let x = h.x + d.x * step,
      z = h.z + d.z * step;
    const hit = this.world.solid(x, z, 0.6, h.y + 0.3, h.y + 1.6);
    if (hit) {
      x += hit.nx * hit.depth;
      z += hit.nz * hit.depth;
    }
    h.x = x;
    h.z = z;
    h.y = this.world.ground(x, z, h.y + 1.5).y;
    if (face) {
      const want = yawToward(d.x, d.z);
      h.yaw += clamp(wrap(want - h.yaw), -4 * dt, 4 * dt);
    }
    h.heading = d;
  }

  /** Keeps horses from standing in one another. */
  private separate() {
    for (let i = 0; i < this.horses.length; i++)
      for (let j = i + 1; j < this.horses.length; j++) {
        const a = this.horses[i],
          b = this.horses[j];
        const dx = b.x - a.x,
          dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d >= 1.8 || d < 1e-6) continue;
        const push = (1.8 - d) / 2 / d;
        for (const [h, s] of [
          [a, -1],
          [b, 1],
        ] as const)
          if (h !== this.riding && h.state !== 'remote') {
            h.x += dx * push * s * 0.2;
            h.z += dz * push * s * 0.2;
          }
      }
  }

  private boltFrom(h: Horse, from: { x: number; z: number }) {
    const dx = h.x - from.x,
      dz = h.z - from.z;
    const l = Math.hypot(dx, dz) || 1;
    h.heading = { x: dx / l, z: dz / l };
    h.state = 'bolt';
    h.timer = horseRules.bolt;
    h.wariness = 0;
    h.drift = null;
    h.left = null;
  }

  /** Shots, blasts and the like near (x, z) send horses off. */
  alarm(x: number, z: number, range: number = horseRules.startle) {
    for (const h of this.horses)
      if (h !== this.riding && h.state !== 'down' && h.state !== 'remote' && h.state !== 'bolt' && Math.hypot(h.x - x, h.z - z) < range) this.boltFrom(h, { x, z });
  }

  knockDown(h: Horse, push: { x: number; z: number }) {
    if (h.state === 'down' || h === this.riding) return;
    const l = Math.hypot(push.x, push.z) || 1;
    h.heading = { x: push.x / l, z: push.z / l };
    h.state = 'down';
    h.timer = horseRules.down;
    h.speed = 4;
    h.wariness = 0;
    h.left = null;
  }

  /** Horses that shots and swings can hit near (x, z): knocked over, never hurt. */
  targets(x: number, z: number, range: number): Target[] {
    return this.horses
      .filter((h) => h !== this.riding && h.state !== 'remote' && Math.hypot(h.x - x, h.z - z) <= range + 1)
      .map((h) => ({
        kind: 'animal' as const,
        ref: { on: 'horse', id: this.horses.indexOf(h) },
        x: h.x,
        z: h.z,
        y0: h.y,
        y1: h.y + (h.state === 'down' ? 0.8 : 2),
        radius: 0.7,
        hit: (_damage: number, push: { x: number; z: number }, _point: unknown, _melee: boolean, weapon?: string) => {
          if (weapon !== 'web') this.knockDown(h, push);
        },
      }));
  }

  /** Bodies near (x, z) you can't walk through. */
  bodies(x: number, z: number) {
    const out: { x: number; z: number; radius: number; y0: number; y1: number; velocity: V3 }[] = [];
    for (const h of this.horses) {
      if (h === this.riding || h.state === 'down' || Math.abs(h.x - x) > 6 || Math.abs(h.z - z) > 6) continue;
      for (const end of ends) out.push({ x: h.x - Math.sin(h.yaw) * end, z: h.z - Math.cos(h.yaw) * end, radius: bodyRadius, y0: h.y, y1: h.y + 1.8, velocity: new V3() });
    }
    return out;
  }

  /** The nearest horse within reach to swing up onto from (x, y, z), and how far it is. */
  near(x: number, y: number, z: number): { horse: Horse; distance: number } | null {
    let best: { horse: Horse; distance: number } | null = null;
    for (const h of this.horses) {
      if (h === this.riding || h.state === 'bolt' || h.state === 'down' || h.state === 'remote' || Math.abs(h.y - y) > 1.5) continue;
      const distance = Math.hypot(h.x - x, h.z - z);
      if (distance < horseRules.reach && (!best || distance < best.distance)) best = { horse: h, distance };
    }
    return best;
  }

  /** The nearest wild horse within `range`, for the creeping hint. */
  wildNear(x: number, z: number, range: number) {
    let best: Horse | null = null,
      d = range;
    for (const h of this.horses) {
      if (!this.wild(h) || h === this.riding || h.state === 'remote') continue;
      const dist = Math.hypot(h.x - x, h.z - z);
      if (dist < d) [best, d] = [h, dist];
    }
    return best;
  }

  /** Swings up onto `h`: true if it's wild, and the struggle to tame it begins. */
  mount(h: Horse, walker: Walker) {
    this.riding = h;
    h.speed = 0;
    h.vy = 0;
    h.left = null;
    h.drift = null;
    const wild = this.wild(h);
    h.state = wild ? 'buck' : 'ridden';
    this.struggle = wild ? { calm: h.memory, grip: 1, since: horseRules.press, turn: this.rand() < 0.5 ? -1 : 1, time: 0 } : null;
    h.wariness = 0;
    walker.yaw = h.yaw;
    this.sit(walker);
    return wild;
  }

  /** Puts the walker under its seat on the horse. */
  private sit(w: Walker) {
    const h = this.riding!;
    Object.assign(w, {
      x: h.x,
      y: h.y,
      z: h.z,
      vy: h.vy,
      speed: Math.abs(h.speed),
      forward: 0,
      side: 0,
      airborne: h.y > this.world.ground(h.x, h.z, h.y + 0.5).y + 0.05,
      swimming: false,
      underwater: false,
      tumble: null,
      getUp: 1,
      lying: null,
      fall: null,
      swing: null,
      fling: null,
      flight: null,
      glide: null,
      grapple: null,
      deck: null,
      crouch: 0,
    });
    this.seat = { x: w.x, z: w.z };
  }

  /** You're no longer on your horse: it stands where you left it. */
  release() {
    const h = this.riding;
    if (!h) return;
    this.riding = null;
    this.struggle = null;
    this.seat = null;
    this.leave(h);
  }

  private leave(h: Horse) {
    h.state = 'graze';
    h.speed = h.vy = 0;
    h.y = this.world.ground(h.x, h.z, h.y + 1.5).y;
    h.drift = null;
    // Near home it just goes back to its group; farther off it waits here.
    h.left = null;
    const home = this.homeOf(h);
    const away = Math.hypot(home.x - h.x, home.z - h.z) > (h.tamed ? 3 : 25);
    h.left = away ? { x: h.x, z: h.z } : null;
  }

  /** Something else took the walker off the horse (a teleport, a tumble, a car): let go. */
  check(walker: Walker | null) {
    if (!this.riding) return;
    if (!walker || walker.tumble || walker.fall || !this.seat || walker.x !== this.seat.x || walker.z !== this.seat.z) this.release();
  }

  /** E off your horse: where you'd step down (its left side, its right, or behind), and it waits. */
  dismount(walker: Walker): boolean {
    const h = this.riding;
    if (!h) return false;
    const right = { x: Math.cos(h.yaw), z: -Math.sin(h.yaw) },
      back = { x: Math.sin(h.yaw), z: Math.cos(h.yaw) };
    const spots = [
      { x: h.x - right.x * 1.2, z: h.z - right.z * 1.2 },
      { x: h.x + right.x * 1.2, z: h.z + right.z * 1.2 },
      { x: h.x + back.x * 1.8, z: h.z + back.z * 1.8 },
    ];
    const at = spots.find((s) => !this.world.solid(s.x, s.z, 0.35, h.y + 0.3, h.y + 1.7)) ?? spots[2];
    const struggling = this.struggle !== null;
    this.release();
    // Hopping off while it bucks sets it running.
    if (struggling) this.boltFrom(h, at);
    Object.assign(walker, { x: at.x, z: at.z, y: this.world.ground(at.x, at.z, h.y + 1).y, vy: 0, speed: 0, forward: 0, side: 0, airborne: false });
    return true;
  }

  /** One step on your horse's back: riding it, or holding on while it bucks. */
  ride(dt: number, keys: ReadonlySet<string>, env: RideEnv) {
    const h = this.riding;
    if (!h) return;
    this.stepGait(h, dt);
    if (this.struggle) this.hold(dt, h, this.struggle, env);
    else this.steer(dt, h, keys, env);
  }

  private hold(dt: number, h: Horse, s: Struggle, env: RideEnv) {
    const r = horseRules;
    s.since += dt;
    s.time += dt;
    if (env.spacePressed && s.since >= r.press) {
      s.since = 0;
      s.calm = Math.min(1, s.calm + 1 / h.presses!);
    }
    if (s.calm >= 1 - 1e-9) {
      h.tamed = true;
      h.state = 'ridden';
      h.memory = 0;
      this.struggle = null;
      if (!this.tamed.includes(h.id)) this.tamed.push(h.id);
      try {
        this.options.storage?.setItem(storageKey, JSON.stringify(this.tamed));
      } catch {
        // A full or blocked store just means it's wild again next time.
      }
      env.message(`${h.name} trusts you now!`, 4);
      env.walker.yaw = h.yaw;
      this.sit(env.walker);
      return;
    }
    s.calm = Math.max(0, s.calm - r.fade * dt);
    s.grip -= dt / r.grip;
    if (s.grip <= 0) {
      const back = { x: Math.sin(h.yaw), z: Math.cos(h.yaw) };
      h.memory = s.calm * r.keep;
      const at = { x: h.x + back.x, z: h.z + back.z };
      this.riding = null;
      this.struggle = null;
      this.seat = null;
      h.speed = 0;
      this.boltFrom(h, at);
      h.timer = 1.5;
      env.message(`${h.name} threw you off! Creep back and try again`, 3);
      env.thrown(new V3(back.x * 2.5, 3.5, back.z * 2.5));
      return;
    }
    // Circling and bucking, staying on dry ground.
    h.yaw += s.turn * 2.2 * dt;
    if (Math.floor(s.time / 1.4) !== Math.floor((s.time - dt) / 1.4)) s.turn = -s.turn;
    this.travel(h, 3 * dt, env);
    this.fall(dt, h, env);
    env.walker.yaw = h.yaw;
    this.sit(env.walker);
  }

  private steer(dt: number, h: Horse, keys: ReadonlySet<string>, env: RideEnv) {
    const r = horseRules;
    const w = env.walker;
    h.state = 'ridden';
    const go = axisOf(keys, 'driveAhead', 'driveBack');
    const gallop = keys.has('ShiftLeft') || keys.has('ShiftRight');
    if (go > 0) {
      const target = gallop ? h.top : r.trot;
      const accel = h.presses === undefined ? 4 : 5;
      h.speed += clamp(target - h.speed, -5 * dt, accel * dt);
    } else if (go < 0) {
      // Pull up, then back up.
      h.speed = h.speed > 0 ? Math.max(0, h.speed - 9 * dt) : Math.max(-r.back, h.speed - 2 * dt);
    } else h.speed -= clamp(h.speed, -3 * dt, 3 * dt);
    // A and D turn the way you're headed, as the mouse does; the horse comes round to it.
    const turn = r.turn[0] + (r.turn[1] - r.turn[0]) * clamp(Math.abs(h.speed) / h.top, 0, 1);
    w.yaw += axisOf(keys, 'steerLeft', 'steerRight') * turn * dt;
    h.yaw = wrap(h.yaw + clamp(wrap(w.yaw - h.yaw), -turn * dt, turn * dt));
    // Jumping, and falling where the ground drops away.
    const floor = this.world.ground(h.x, h.z, h.y + 0.5).y;
    const grounded = h.vy === 0 && h.y <= floor + 0.05;
    if (keys.has('Space') && env.spacePressed && grounded) h.vy = r.jump;
    if (this.hitByVehicle(h, env)) return;
    this.travel(h, h.speed * dt, env);
    this.fall(dt, h, env);
    this.sit(w);
  }

  /** Down onto the ground under it: stepping down a slope, or falling where it drops away. */
  private fall(dt: number, h: Horse, env: RideEnv) {
    const ground = this.world.ground(h.x, h.z, h.y + 0.5).y;
    if (h.vy !== 0 || h.y > ground + 0.6) {
      h.vy -= gravity * dt;
      h.y += h.vy * dt;
      if (h.y <= ground) {
        if (-h.vy > horseRules.safe) env.hurt(6 * (-h.vy - horseRules.safe));
        h.y = ground;
        h.vy = 0;
      }
    } else h.y = ground;
  }

  /** A car running into you fast knocks you off, and the horse runs. */
  private hitByVehicle(h: Horse, env: RideEnv) {
    const fx = -Math.sin(h.yaw),
      fz = -Math.cos(h.yaw);
    for (const k of env.circles(h.x, h.z)) {
      if (k.y1 < h.y + 0.3 || k.y0 > h.y + 2.4) continue;
      const dx = h.x - k.x,
        dz = h.z - k.z;
      const d = Math.hypot(dx, dz);
      // Touching either end of the horse (a little early: being pushed apart comes next).
      if (d < 1e-6 || !ends.some((end) => Math.hypot(h.x + fx * end - k.x, h.z + fz * end - k.z) < k.radius + bodyRadius + 0.15)) continue;
      const toward = (k.velocity.x * dx + k.velocity.z * dz) / d;
      const speed = Math.hypot(k.velocity.x, k.velocity.z);
      if (speed <= 3 || toward <= 1.5) continue;
      this.riding = null;
      this.struggle = null;
      this.seat = null;
      h.speed = 0;
      this.boltFrom(h, k);
      env.thrown(new V3(k.velocity.x * 1.1 + (dx / d) * 2, 3 + speed * 0.15, k.velocity.z * 1.1 + (dz / d) * 2));
      env.hurt(0.45 * speed * speed);
      return true;
    }
    return false;
  }

  /** Carries your horse `distance` along its heading, stopping at walls, steep steps and deep water. */
  private travel(h: Horse, distance: number, env: RideEnv) {
    const fx = -Math.sin(h.yaw),
      fz = -Math.cos(h.yaw);
    // In short pieces, so a gallop on a slow frame doesn't pass through a fence.
    const pieces = Math.max(1, Math.ceil(Math.abs(distance) / 0.25));
    for (let i = 0; i < pieces; i++) {
      let x = h.x + (fx * distance) / pieces,
        z = h.z + (fz * distance) / pieces;
      let stopped = false;
      for (const end of ends) {
        const px = x + fx * end,
          pz = z + fz * end;
        const solid = this.world.solid(px, pz, bodyRadius, h.y + 0.35, h.y + 2.2);
        const hits = solid ? [solid] : [];
        for (const k of env.circles(px, pz)) {
          if (k.y1 < h.y + 0.3 || k.y0 > h.y + 2.4) continue;
          const dx = px - k.x,
            dz = pz - k.z;
          const d = Math.hypot(dx, dz),
            depth = k.radius + bodyRadius - d;
          if (depth > 0 && d > 1e-6) hits.push({ nx: dx / d, nz: dz / d, depth });
        }
        for (const hit of hits) {
          x += hit.nx * hit.depth;
          z += hit.nz * hit.depth;
          // Running square into something stops it dead.
          if (-(hit.nx * fx + hit.nz * fz) * Math.sign(distance) > 0.7) stopped = true;
        }
      }
      x = clamp(x, env.bounds.minX, env.bounds.maxX);
      z = clamp(z, env.bounds.minZ, env.bounds.maxZ);
      const ground = this.world.ground(x, z, h.y + horseRules.step + 0.1).y;
      const surface = env.surfaceAt(x, z);
      // Too tall a step up, or too deep to wade.
      if ((ground > h.y + horseRules.step && h.vy <= 0) || surface - ground > horseRules.wade) {
        h.speed = 0;
        return;
      }
      h.x = x;
      h.z = z;
      if (h.vy === 0 && ground > h.y) h.y = ground;
      if (stopped) {
        h.speed = 0;
        return;
      }
    }
  }

  /** Another player is riding `id`: it goes where they have it (specs/44-horses.md#on-the-home-network). */
  remote(id: string, at: { x: number; y: number; z: number; yaw: number; speed: number; buck?: boolean; gait?: number }) {
    const h = this.horse(id);
    if (!h || h === this.riding) return;
    Object.assign(h, { x: at.x, y: at.y, z: at.z, yaw: at.yaw, speed: at.speed, state: 'remote', timer: 1, wariness: 0, left: null, bucking: !!at.buck, ...(at.gait !== undefined ? { gait: at.gait } : {}) });
  }

  /** Steps horse `h`'s gait at its speed. */
  private stepGait(h: Horse, dt: number) {
    const g = (h.gait ?? hash01(`horse:${h.id}`, 0)) + gaitRate(animalHip(h.kind), Math.abs(h.speed), h.state === 'bolt', 'horse') * dt;
    h.gait = g - Math.floor(g);
  }
}
