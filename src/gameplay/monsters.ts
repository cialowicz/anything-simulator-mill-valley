// Monsters out past the edges of town: slow zombie packs, night runners, brutes and slimes,
// each with its own strengths and weaknesses. They never enter the safe areas, chase a
// player they notice, claw at vehicles, and tip over and fade away when defeated.
import { V3 } from '../physics/math';
import { visibleDino } from './dino-encounters';
import type { KinematicBox } from '../physics/vehicle';
import type { PhysicsWorld } from '../physics/world';
import type { Habitat } from './animals';
import type { Carriable, HitWeapon, Target } from './simulation';
import { webRules } from './web';
import { aloft, farFromAll, inPlainView, inReach, nearestPlayer, type Town, type TownPlayer, townShare } from './town';
import { headRules, type WeaponId } from './weapons';
import { Ragdoll, type DollMover } from './ragdoll';

export type MonsterKind = 'zombie' | 'runner' | 'brute' | 'slime' | 'smallSlime' | 'nest' | 'pod' | 'scuttler' | 'clutch' | 'swimmer' | 'mother' | 'barnacle';
export type GroupKind = 'zombie' | 'runner' | 'brute' | 'slime' | 'nest' | 'pod' | 'scuttler' | 'clutch' | 'swimmer' | 'mother' | 'barnacle';
/** `webbed`: held in Webshot's web (specs/37-superheroes.md). */
export type MonsterState = 'wander' | 'chase' | 'down' | 'webbed' | 'defeated';

interface KindRules {
  health: number;
  /** Wandering pace and chasing pace, m/s. */
  walk: number;
  run: number;
  /** Chasing pace within `lungeRange` (zombies lurch). */
  lunge?: number;
  lungeRange?: number;
  damage: number;
  every: number;
  radius: number;
  height: number;
  /** Damage multipliers by weapon. */
  weak: Partial<Record<WeaponId, number>>;
  /** Seconds it raises its fists before an attack lands: time to step out of the way (brutes). */
  windup?: number;
  /** Any hit knocks it over (runners). */
  fragile?: boolean;
  /** Can't be shoved or knocked over (brutes). */
  immovable?: boolean;
  /** Splits into this when defeated. */
  splits?: MonsterKind;
  /** Never moves or attacks (the nest). */
  stationary?: boolean;
  /** Walks in water as on land (scuttlers). */
  wades?: boolean;
  /** Only in water, at the surface: the shore stops it as water stops the others (swimmers). */
  swims?: boolean;
}

export const monsterRules = {
  kinds: {
    zombie: { health: 60, walk: 0.7, run: 1.1, lunge: 2, lungeRange: 8, damage: 6, every: 1.2, radius: 0.35, height: 1.75, weak: { shotgun: 1.5, rpg: 1.5 } },
    runner: { health: 40, walk: 1.4, run: 6.5, damage: 10, every: 0.8, radius: 0.35, height: 1.7, weak: {}, fragile: true },
    brute: { health: 400, walk: 1.2, run: 2, damage: 30, every: 2, windup: 0.8, radius: 0.95, height: 3, weak: { rifle: 2 }, immovable: true },
    slime: { health: 50, walk: 1, run: 1.5, damage: 5, every: 1, radius: 0.6, height: 0.9, weak: { bat: 2, pistol: 0.6, shotgun: 0.6, rifle: 0.6, rpg: 0.6 }, splits: 'smallSlime' },
    smallSlime: { health: 25, walk: 1, run: 1.7, damage: 3, every: 1, radius: 0.4, height: 0.55, weak: { bat: 2, pistol: 0.6, shotgun: 0.6, rifle: 0.6, rpg: 0.6 } },
    // The nest on Mt. Tamalpais: a huge pod that never moves. Rocket blasts hurt as the shotgun does.
    nest: { health: 1500, walk: 0, run: 0, damage: 0, every: 99, radius: 2.2, height: 3.6, weak: { shotgun: 1.5, rifle: 1.2, rpg: 1.5 }, immovable: true, stationary: true },
    // A glowing pod on the nest's shell (specs/22-story.md#the-nest-fight): pop all three to open it.
    pod: { health: 120, walk: 0, run: 0, damage: 0, every: 99, radius: 0.9, height: 2.1, weak: { bat: 1.5 }, immovable: true, stationary: true },
    // The second act's (specs/49-the-tide-things.md#tide-pools): crabs of goo out of the surf, and the egg clusters they guard.
    scuttler: { health: 30, walk: 1.2, run: 4, damage: 4, every: 1, radius: 0.45, height: 0.55, weak: {}, fragile: true, wades: true },
    swimmer: { health: 40, walk: 2, run: 6, damage: 6, every: 2, radius: 0.5, height: 0.6, weak: {}, swims: true },
    // The Tide Mother and the barnacles on her sides (specs/49-the-tide-things.md#the-tide-mother).
    mother: { health: 2000, walk: 0, run: 0, damage: 0, every: 99, radius: 7, height: 15, weak: {}, immovable: true, stationary: true },
    barnacle: { health: 150, walk: 0, run: 0, damage: 0, every: 99, radius: 1.1, height: 2, weak: {}, immovable: true, stationary: true },
    clutch: { health: 150, walk: 0, run: 0, damage: 0, every: 99, radius: 0.9, height: 1, weak: { bat: 2 }, immovable: true, stationary: true },
  } satisfies Record<MonsterKind, KindRules> as Record<MonsterKind, KindRules>,
  /** A hit of `least` damage or more makes a zombie stop for `time` s, pushed `back` m (specs/19-monsters.md#the-monsters). */
  flinch: { least: 8, time: 0.35, back: 0.25 },
  /** `health` lost within about `within` s staggers a brute for `time` s, stopping its smash, and then not again for `wait` s. */
  stagger: { health: 60, within: 1, time: 0.9, wait: 3 },
  /** A wound-up smash lands on what's this much past its reach, m, and within this angle of where it faces, rad. */
  smashing: { past: 0.4, angle: (75 * Math.PI) / 180 },
  sense: 40,
  senseNight: 60,
  lose: 20,
  /** Seconds held up at water or a safe area's edge before a chasing monster gives up, and how long it then leaves you be. */
  balk: 4,
  wary: 10,
  reach: 0.9,
  /** Running out of the trees to a spot (`rush`), it goes for you instead once you're this close, m. */
  rushed: 10,
  /** How far above its own height it can reach, m. */
  overhead: 0.5,
  /** Vehicle condition lost per claw, and per brute smash. */
  claw: 3,
  smash: 20,
  /** Damage per m/s when a vehicle runs one over. */
  runOver: 6,
  /** Damage per m/s over 6 when a ram plate slams into a brute. */
  ram: 8,
  spawn: [90, 350] as [number, number],
  despawn: 700,
  /** New groups during play don't turn up within this, m, in front of anyone. */
  sight: 250,
  /** How far under the surface a swimmer swims, m. */
  swim: 0.3,
};

/**
 * Whether the HUD warns **Monsters nearby!** (specs/19-monsters.md#looks-and-sounds): one within
 * 60 m in a straight line, height counted, so flying high over them doesn't set it off.
 */
export function monstersNearby(p: { x: number; y: number; z: number }, threats: readonly { x: number; y: number; z: number }[], range = 60) {
  return threats.some((t) => Math.hypot(t.x - p.x, t.y - p.y, t.z - p.z) < range);
}

export interface SafeArea {
  x: number;
  z: number;
  radius: number;
}

export interface Monster {
  startledUntil?: number;
  id: number;
  /** Which story event it belongs to ('wave', 'nest', 'nestHelper'), if any. */
  tag?: string;
  /** Where it's headed when it isn't chasing you, and how close counts as there. */
  goal?: { x: number; z: number; radius: number };
  /** Takes only this share of every hit (the nest, armored while its pods stand). */
  armor?: number;
  /**
   * Lying in wait (an ambush on the climb, specs/22-story.md#the-climb): it stands still and
   * notices nobody until someone comes within `radius` of (x, z), or one of its group is hit.
   * Then the whole group charges.
   */
  hold?: { x: number; z: number; radius: number; rush?: { x: number; z: number } };
  /** Sprung, it runs here first (out onto the road), until it's there or somebody's close. */
  rush?: { x: number; z: number };
  /** When a ram plate last hit it. */
  rammed?: number;
  kind: MonsterKind;
  group: MonsterGroup;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  health: number;
  state: MonsterState;
  /** Seconds left down, or fading out once defeated. */
  timer: number;
  /** Seconds until it can attack again. */
  cooldown: number;
  /** Seconds left with its fists up before its smash lands. */
  windup?: number;
  /** Seconds left flinching from a hit (a brute, staggering), and how hard it's been hit of late. */
  flinch?: number;
  battered?: number;
  /** Seconds before it can be staggered again. */
  steady?: number;
  /** Seconds since it last noticed the player while chasing. */
  lost: number;
  target: { x: number; z: number } | null;
  /** Wander pause or leg timer. */
  wanderTimer: number;
  /** Knocked over or defeated: the rag doll it lies as (see specs/34-ragdolls.md). */
  doll?: Ragdoll | null;
  /** Held over Mr. Hangreen's head, or (a slime) flying from his hands (specs/37-superheroes.md). */
  carried?: boolean;
  /** Seconds held up at water or a safe area's edge while chasing, and which way it skirts it (±1). */
  balked?: number;
  skirt?: number;
  /** Seconds left before it will come at you again, having given up at an edge. */
  wary?: number;
}

/** Monsters with bodies like ours, which fall as rag dolls and have a head to aim for. */
const jointed = (m: Monster) => m.kind === 'zombie' || m.kind === 'runner' || m.kind === 'brute';
/** Most monster rag dolls moving at once. */
const movingDolls = 6;

export interface MonsterGroup {
  id: number;
  kind: GroupKind;
  home: { x: number; z: number };
  members: Monster[];
}

export interface MonsterOptions {
  seed: number;
  night: () => boolean;
  safe: SafeArea[];
  offLimits?: (x: number, z: number, margin: number) => boolean;
  groupsDay: number;
  groupsNight: number;
}

export class Monsters {
  readonly monsters: Monster[] = [];
  readonly groups: MonsterGroup[] = [];
  /** Attacks since the audio last collected them, for sounds. */
  /** Attacks since last asked, by monster number (for the shared town's events). */
  readonly events: { kind: MonsterKind; x: number; z: number; id: number; choice?: number }[] = [];
  /** Where a brute's fists came down since the renderer last collected them. */
  readonly slams: { x: number; z: number; id: number }[] = [];
  /** Defeats and arrivals at their goal since the story last collected them. */
  readonly defeats: { kind: MonsterKind; x: number; z: number; tag?: string }[] = [];
  readonly arrivals: { kind: MonsterKind; tag?: string }[] = [];
  private rand: () => number;
  private nextId = 0;
  private refill = 0;

  constructor(
    private readonly world: PhysicsWorld,
    private readonly habitat: (x: number, z: number) => Habitat,
    readonly options: MonsterOptions,
  ) {
    let s = options.seed >>> 0 || 1;
    this.rand = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  /** True inside a safe area (with an optional margin). */
  isSafe(x: number, z: number, margin = 0) {
    if (this.options.offLimits?.(x, z, margin)) return true;
    return this.options.safe.some((a) => Math.hypot(x - a.x, z - a.z) < a.radius + margin);
  }

  /** Whether (x, z) is water a swimmer can be in. */
  isWater(x: number, z: number) {
    return this.habitat(x, z) === 'water';
  }

  /** The sea's level, for what floats or swims. */
  get waterLevel() {
    return this.world.waterLevel;
  }

  private make(kind: MonsterKind, group: MonsterGroup, x: number, z: number): Monster {
    const m: Monster = {
      id: this.nextId++,
      kind,
      group,
      x,
      y: monsterRules.kinds[kind].swims ? this.world.waterLevel - monsterRules.swim : this.world.ground(x, z, 1e4).y,
      z,
      yaw: this.rand() * Math.PI * 2,
      speed: 0,
      health: monsterRules.kinds[kind].health,
      state: 'wander',
      timer: 0,
      cooldown: 0,
      lost: 0,
      target: null,
      wanderTimer: this.rand() * 3,
    };
    group.members.push(m);
    this.monsters.push(m);
    return m;
  }

  /** Adds a group at (x, z). `size` overrides the usual count. */
  addGroup(kind: GroupKind, x: number, z: number, size?: number): Monster[] {
    const group: MonsterGroup = { id: this.nextId++, kind, home: { x, z }, members: [] };
    const n =
      size ??
      (kind === 'zombie' ? 4 + Math.floor(this.rand() * 5) : kind === 'runner' ? 1 + Math.floor(this.rand() * 2) : kind === 'slime' ? 2 + Math.floor(this.rand() * 3) : 1);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + this.rand(),
        r = i === 0 ? 0 : 1.5 + this.rand() * 3;
      this.make(kind, group, x + Math.cos(a) * r, z + Math.sin(a) * r);
    }
    this.groups.push(group);
    return group.members;
  }

  private wanted() {
    return this.options.night() ? this.options.groupsNight : this.options.groupsDay;
  }

  private pickKind(): GroupKind {
    const night = this.options.night();
    const r = this.rand();
    if (night && r < 0.25) return 'runner';
    if (r < (night ? 0.65 : 0.55)) return 'zombie';
    return r < (night ? 0.82 : 0.78) ? 'slime' : 'brute';
  }

  /** A group somewhere near `center`; with `players`, out of their sight (specs/19-monsters.md). */
  private spawn(center: { x: number; z: number }, players: readonly TownPlayer[] = []) {
    const [lo, hi] = monsterRules.spawn;
    for (let tries = 0; tries < 40; tries++) {
      const a = this.rand() * Math.PI * 2,
        r = lo + this.rand() * (hi - lo);
      const x = center.x + Math.cos(a) * r,
        z = center.z + Math.sin(a) * r;
      const h = this.habitat(x, z);
      if (h === 'water' || this.isSafe(x, z, 10) || inPlainView(players, x, z, lo, monsterRules.sight)) continue;
      this.addGroup(this.pickKind(), x, z);
      return true;
    }
    return false;
  }

  spawnAll(center: { x: number; z: number }) {
    // Groups too far from it go first (never a mission's).
    for (const g of [...this.groups])
      if (!g.members.some((m) => m.tag) && g.members.every((m) => Math.hypot(m.x - center.x, m.z - center.z) > monsterRules.despawn)) this.removeGroup(g);
    while (this.groups.length < this.wanted()) if (!this.spawn(center)) break;
  }

  /** Damage by weapon, with each kind's strengths and weaknesses. */
  hit(m: Monster, damage: number, push: { x: number; z: number }, melee: boolean, weapon?: HitWeapon) {
    if (m.state === 'defeated') return;
    const rules = monsterRules.kinds[m.kind];
    if (m.hold) this.spring(m.group);
    if (weapon === 'web') return this.web(m);
    const dealt = this.dealt(m, damage, weapon);
    m.health -= dealt;
    m.state = m.state === 'down' ? 'down' : 'chase';
    if (m.health <= 0) return this.defeat(m, push);
    if (rules.stationary) return;
    if (rules.immovable) return this.batter(m, dealt);
    if (rules.fragile || melee) return this.knock(m, push);
    const F = monsterRules.flinch;
    if (dealt < F.least || m.state === 'down') return;
    m.flinch = F.time;
    const l = Math.hypot(push.x, push.z);
    if (jointed(m) && l > 0) {
      const yaw = m.yaw;
      this.move(m, { x: push.x / l, z: push.z / l }, F.back, 1);
      // Shoved, not turned.
      m.yaw = yaw;
      m.speed = 0;
    }
  }

  /** What a hit takes off, with each kind's strengths and weaknesses. */
  private dealt(m: Monster, damage: number, weapon?: HitWeapon) {
    const weak = monsterRules.kinds[m.kind].weak as Partial<Record<HitWeapon, number>>;
    return damage * (weapon ? (weak[weapon] ?? 1) : 1) * (m.armor ?? 1);
  }

  /** Too big to flinch: hurt enough at once, though, it staggers, and drops a smash it was winding up. */
  private batter(m: Monster, dealt: number) {
    const S = monsterRules.stagger;
    m.battered = (m.battered ?? 0) + dealt;
    if (m.battered < S.health || (m.steady ?? 0) > 0) return;
    m.battered = 0;
    m.steady = S.time + S.wait;
    m.flinch = S.time;
    m.windup = 0;
  }

  /** An ambush springs: everyone in the group lying in wait comes for you. */
  private spring(g: MonsterGroup) {
    for (const o of g.members) {
      if (!o.hold) continue;
      if (o.hold.rush) o.rush = o.hold.rush;
      delete o.hold;
      if (o.state === 'wander') o.state = 'chase';
      o.lost = 0;
    }
  }

  /** Held in a web: it can't move or attack for a while (a brute not for long; the nest not at all). */
  private web(m: Monster) {
    const rules = monsterRules.kinds[m.kind];
    if (rules.stationary || m.state === 'down') return;
    m.windup = 0;
    m.state = 'webbed';
    m.timer = m.kind === 'brute' ? webRules.hold.brute : webRules.hold.monster;
    m.speed = 0;
  }

  /** Knocked over: a rag doll for zombies and runners (swept off their feet by a `vehicle`). */
  private knock(m: Monster, push: { x: number; z: number }, vehicle = false) {
    m.state = 'down';
    m.windup = m.flinch = 0;
    m.timer = 1.5;
    if (jointed(m)) return this.fall(m, push, vehicle);
    const l = Math.hypot(push.x, push.z) || 1;
    this.move(m, { x: push.x / l, z: push.z / l }, Math.min(1.5, l * 0.3), 1);
  }

  /**
   * Monsters Mr. Hangreen could pick up near (x, z) (not the nest): zombies, runners and brutes lie
   * across his shoulders as rag dolls and are thrown as them, hurt 30; slimes fly as a point
   * and are hurt where they land (specs/37-superheroes.md).
   */
  carriables(x: number, z: number, range: number): Carriable[] {
    return this.monsters
      .filter((m) => m.state !== 'defeated' && !m.carried && !monsterRules.kinds[m.kind].stationary && Math.hypot(m.x - x, m.z - z) <= range + 2)
      .map((m) => {
        const r = monsterRules.kinds[m.kind];
        const doll = jointed(m);
        return {
          kind: 'monster' as const,
          x: m.x,
          z: m.z,
          y0: m.y,
          y1: m.y + r.height,
          radius: r.radius,
          ref: { on: 'monster' as const, id: m.id },
          hold: (at: V3, yaw: number) => {
            Object.assign(m, { carried: true, state: 'down', timer: 3, speed: 0, x: at.x, z: at.z, y: at.y - (doll ? 0.9 : r.height / 2) });
            if (doll) m.doll = Ragdoll.lying(r.height, at, yaw);
          },
          toss: (velocity: V3) => {
            if (!doll) return false;
            m.carried = false;
            m.health -= 30;
            if (m.health <= 0) this.defeat(m);
            m.doll?.launch(velocity);
            return true;
          },
          place: (at: V3) => Object.assign(m, { x: at.x, y: at.y - r.height / 2, z: at.z }),
          land: (speed: number) => {
            m.carried = false;
            m.y = this.world.ground(m.x, m.z, m.y + 2).y;
            this.hit(m, Math.min(80, speed * 2), { x: 0, z: 0 }, false);
          },
        };
      });
  }

  /** Falls as a rag doll pushed by `push`, or swept off its feet by a vehicle going that way. */
  private fall(m: Monster, push: { x: number; z: number }, vehicle: boolean) {
    m.doll ??= Ragdoll.standing(monsterRules.kinds[m.kind].height, new V3(m.x, m.y, m.z), m.yaw);
    const v = new V3(push.x, 0, push.z);
    if (vehicle) {
      const along = v.normalize();
      m.doll.launch(v, { vehicle: true, away: new V3(-along.z, 0, along.x).scale(m.id % 2 ? 1 : -1) });
    } else m.doll.launch(v);
    m.speed = 0;
    const moving = this.monsters.filter((o) => o.doll && !o.doll.settled);
    if (moving.length > movingDolls) {
      moving.sort((a, b) => b.doll!.time - a.doll!.time);
      for (const o of moving.slice(0, moving.length - movingDolls)) o.doll!.settle();
    }
  }

  private defeat(m: Monster, push: { x: number; z: number } = { x: 0, z: 0 }, vehicle = false) {
    this.defeats.push({ kind: m.kind, x: m.x, z: m.z, tag: m.tag });
    m.state = 'defeated';
    m.windup = m.flinch = 0;
    m.timer = 2;
    m.speed = 0;
    if (jointed(m)) this.fall(m, push, vehicle);
    const split = monsterRules.kinds[m.kind].splits;
    if (split)
      for (const side of [-1, 1]) {
        const c = Math.cos(m.yaw),
          s = Math.sin(m.yaw);
        const small = this.make(split, m.group, m.x + c * side * 0.8, m.z - s * side * 0.8);
        small.state = 'chase';
        small.tag = m.tag;
      }
  }

  /** Monsters shots and swings can hit near (x, z). */
  targets(x: number, z: number, range: number): Target[] {
    return this.monsters
      .filter((m) => m.state !== 'defeated' && !m.carried && Math.hypot(m.x - x, m.z - z) <= range + 2)
      .map((m) => {
        const r = monsterRules.kinds[m.kind];
        return {
          kind: 'monster' as const,
          x: m.x,
          z: m.z,
          y0: m.y,
          y1: m.y + (m.state === 'down' ? r.height * 0.35 : r.height),
          radius: m.state === 'down' ? r.radius * 1.6 : r.radius,
          ref: { on: 'monster' as const, id: m.id },
          ...(jointed(m) && m.state !== 'down' ? { head: m.y + r.height * headRules.from } : {}),
          fells: (damage: number, weapon?: HitWeapon) => weapon !== 'web' && this.dealt(m, damage, weapon) >= m.health,
          hit: (damage: number, push: { x: number; z: number }, _point: V3, melee: boolean, weapon?: HitWeapon) =>
            this.hit(m, damage, push, melee, weapon),
        };
      });
  }

  /** Brutes and the nest stand their ground against vehicles. */
  obstacles(x: number, z: number, radius: number): KinematicBox[] {
    return this.monsters
      .filter((m) => monsterRules.kinds[m.kind].immovable && m.state !== 'defeated' && Math.hypot(m.x - x, m.z - z) < radius + 3)
      .map((m) => ({
        circles: [{ x: m.x, z: m.z, radius: monsterRules.kinds[m.kind].radius, y0: m.y, y1: m.y + monsterRules.kinds[m.kind].height }],
        velocity: new V3(0, 0, 0),
      }));
  }

  /** Every monster's body, for the walker to bump into. */
  bodies(x: number, z: number, radius: number): KinematicBox[] {
    return this.monsters
      .filter((m) => m.state !== 'defeated' && Math.hypot(m.x - x, m.z - z) < radius + 2)
      .map((m) => {
        const r = monsterRules.kinds[m.kind];
        return { circles: [{ x: m.x, z: m.z, radius: r.radius, y0: m.y, y1: m.y + r.height }], velocity: new V3(0, 0, 0) };
      });
  }

  /**
   * Steps the monsters for the town's players. `storyOnly` steps just the story's own (tagged)
   * ones and spawns none: in a shared town the server runs the rest.
   */
  step(dt: number, town: Town, storyOnly = false) {
    const players = town.players;
    if (!players.length) return;
    const all = this.monsters;
    const mine = storyOnly ? all.filter((m) => m.tag) : all;
    // Leave when far behind every player; new groups appear now and then, around the player
    // with the fewest near them.
    if (!storyOnly)
      for (const g of [...this.groups])
        if (!g.members.some((m) => m.tag) && g.members.every((m) => farFromAll(town, m.x, m.z, monsterRules.despawn))) this.removeGroup(g);
    this.refill -= dt;
    if (!storyOnly && this.refill <= 0) {
      this.refill = 1.5;
      if (this.groups.length < Math.round(this.wanted() * townShare(players.length))) {
        const near = (pl: TownPlayer) => this.monsters.filter((m) => Math.hypot(m.x - pl.x, m.z - pl.z) < monsterRules.despawn).length;
        this.spawn(
          players.reduce((best, pl) => (near(pl) < near(best) ? pl : best)),
          players,
        );
      }
    }
    // Rag dolls tumble and settle; vehicles shove them about.
    const movers: DollMover[] = [];
    for (const v of town.vehicles) if (!v.sleeping && Math.hypot(v.velocity.x, v.velocity.z) > 0.5) movers.push({ circles: v.circles, velocity: v.velocity });
    for (const m of mine) {
      if (!m.doll || m.carried) continue;
      if (!m.doll.settled && farFromAll(town, m.x, m.z, 150)) m.doll.settle();
      m.doll.step(dt, this.world, movers.filter((v) => v.circles.length && Math.hypot(v.circles[0].x - m.x, v.circles[0].z - m.z) < 12));
      const c = m.doll.center;
      m.x = c.x;
      m.z = c.z;
      m.y = this.world.ground(c.x, c.z, c.y + 0.5).y;
    }
    // Fade out the defeated.
    for (const m of [...mine])
      if (m.state === 'defeated') {
        m.timer -= dt;
        if (m.timer <= 0) this.remove(m);
      }
    // Vehicles run over the small ones.
    for (const e of town.vehicles) {
      const speed = Math.abs(e.speed);
      if (speed <= 4 || e.sleeping) continue;
      const v = e.velocity;
      for (const c of e.circles)
        for (const m of mine) {
          const r = monsterRules.kinds[m.kind];
          if (m.state === 'defeated') continue;
          const ram = e.ram ?? false;
          if (r.immovable) {
            // A ram plate hurts a brute it slams into fast.
            if (ram && speed > 6 && Math.hypot(m.x - c.x, m.z - c.z) < c.radius + r.radius + 0.4 && town.time - (m.rammed ?? -Infinity) > 1) {
              m.rammed = town.time;
              this.hit(m, monsterRules.ram * (speed - 6), { x: v.x, z: v.z }, true);
            }
            continue;
          }
          if (m.state === 'down') continue;
          if (Math.hypot(m.x - c.x, m.z - c.z) < c.radius + r.radius) {
            this.hit(m, speed * monsterRules.runOver * (ram ? 2 : 1), { x: v.x, z: v.z }, true);
            // Swept off its feet, defeated or not (hit() may have just defeated it).
            if ((m.state as MonsterState) !== 'defeated') this.knock(m, { x: v.x, z: v.z }, true);
            else if (m.doll) m.doll.launch(new V3(v.x, 0, v.z), { vehicle: true, away: new V3(-v.z, 0, v.x) });
          }
        }
    }
    const night = this.options.night();
    // Each goes for the player nearest it.
    for (const m of mine) if (m.state !== 'defeated' && !m.carried) this.act(m, dt, town, nearestPlayer(town, m.x, m.z)!.player, night);
  }

  /** Takes away every monster with this story tag at once. */
  removeTagged(tag: string) {
    for (const m of this.monsters.filter((m) => m.tag === tag)) this.remove(m);
  }

  private remove(m: Monster) {
    this.monsters.splice(this.monsters.indexOf(m), 1);
    const g = m.group;
    g.members.splice(g.members.indexOf(m), 1);
    if (!g.members.length) this.groups.splice(this.groups.indexOf(g), 1);
  }

  /** Sends off every group with one of its own in `where` (never a mission's): the Dipsea's course on race day. */
  clear(where: (x: number, z: number) => boolean) {
    for (const g of [...this.groups]) if (!g.members.some((m) => m.tag) && g.members.some((m) => where(m.x, m.z))) this.removeGroup(g);
  }

  private removeGroup(g: MonsterGroup) {
    this.groups.splice(this.groups.indexOf(g), 1);
    for (const m of g.members) this.monsters.splice(this.monsters.indexOf(m), 1);
  }

  private act(m: Monster, dt: number, town: Town, player: TownPlayer, night: boolean) {
    const r = monsterRules.kinds[m.kind];
    if (r.stationary) {
      m.speed = 0;
      return;
    }
    m.cooldown = Math.max(0, m.cooldown - dt);
    m.flinch = Math.max(0, (m.flinch ?? 0) - dt);
    m.steady = Math.max(0, (m.steady ?? 0) - dt);
    m.battered = Math.max(0, (m.battered ?? 0) - (monsterRules.stagger.health / monsterRules.stagger.within) * dt);
    if (m.state === 'webbed') {
      m.timer -= dt;
      m.speed = 0;
      if (m.timer <= 0) m.state = 'chase';
      return;
    }
    if (m.state === 'down') {
      m.timer -= dt;
      m.speed = 0;
      if (m.timer <= 0 && (!m.doll || (m.doll.settled && m.doll.rested >= 0.5))) {
        // Up from where the doll came to rest.
        m.state = 'chase';
        m.doll = null;
      }
      return;
    }
    if ((m.startledUntil ?? 0) > town.time) {
      m.windup = 0;
      return;
    }
    // Reeling from a hit (a slime squashes, a swimmer rolls, and on they come).
    if (m.flinch > 0 && jointed(m)) {
      m.speed = 0;
      return;
    }
    const danger = visibleDino(town, m);
    if (danger) {
      m.windup = 0;
      m.state = 'wander';
      m.lost = 0;
      const dx = m.x - danger.x, dz = m.z - danger.z;
      const d = Math.hypot(dx, dz);
      this.move(m, d ? { x: dx / d, z: dz / d } : { x: 1, z: 0 }, Math.max(3, r.run), dt);
      return;
    }
    if (player.dino) {
      // Losing sight of a dinosaur must never turn it back into prey.
      const other = town.players.filter(p => !p.dino);
      if (!other.length) {
        m.windup = 0;
        m.state = 'wander';
        m.speed = 0;
        return;
      }
      player = nearestPlayer({ ...town, players: other }, m.x, m.z)!.player;
    }
    if (m.hold) {
      if (Math.hypot(player.x - m.hold.x, player.z - m.hold.z) > m.hold.radius) {
        m.speed = 0;
        return;
      }
      this.spring(m.group);
    }
    // Townspeople nearby run from it.
    town.alarm?.(m.x, m.z, 20);
    const dx = player.x - m.x,
      dz = player.z - m.z;
    const d = Math.hypot(dx, dz);
    const sense = night ? monsterRules.senseNight : monsterRules.sense;
    m.wary = Math.max(0, (m.wary ?? 0) - dt);
    if (d < sense && !aloft(player, m.y) && m.wary <= 0) {
      m.state = 'chase';
      m.lost = 0;
    } else if (m.state === 'chase') {
      m.lost += dt;
      if (m.lost > monsterRules.lose) {
        m.state = 'wander';
        m.group.home = { x: m.x, z: m.z };
      }
    }
    if (m.state !== 'chase') m.windup = 0;
    if (m.rush && m.state === 'chase' && !m.windup) {
      const rx = m.rush.x - m.x,
        rz = m.rush.z - m.z;
      const far = Math.hypot(rx, rz);
      if (far > 1.5 && d > monsterRules.rushed && this.move(m, { x: rx / far, z: rz / far }, r.run, dt) === 'straight') return;
      delete m.rush;
    }
    if (m.state === 'chase') {
      if (!r.swims && player.companion?.defend(m, () => this.hit(m, 20, { x: 0, z: 0 }, false))) return;
      const reach = r.radius + monsterRules.reach + (player.foot ? 0 : 1.2);
      const toward = { x: dx / (d || 1), z: dz / (d || 1) };
      if (m.windup) {
        // Committed: facing where you were as it raised its fists.
        m.speed = 0;
        m.windup = Math.max(0, m.windup - dt);
        if (m.windup > 0) return;
        m.cooldown = r.every;
        const ahead = { x: -Math.sin(m.yaw), z: -Math.cos(m.yaw) };
        this.slams.push({ x: m.x + ahead.x * (r.radius + 0.5), z: m.z + ahead.z * (r.radius + 0.5), id: m.id });
        const S = monsterRules.smashing;
        if (d <= reach + S.past && toward.x * ahead.x + toward.z * ahead.z >= Math.cos(S.angle) && inReach(player, m.y, r.height + monsterRules.overhead)) this.attack(m, player, toward);
        return;
      }
      if (d <= reach) {
        m.speed = 0;
        m.yaw = Math.atan2(-dx, -dz);
        // A little above its own head, no higher (specs/15-animals.md#reach).
        if (m.cooldown <= 0 && inReach(player, m.y, r.height + monsterRules.overhead)) {
          if (r.windup) {
            m.windup = r.windup;
            this.cry(m);
            return;
          }
          m.cooldown = r.every;
          this.cry(m);
          this.attack(m, player, toward);
        }
        return;
      }
      const pace = r.lunge && d < (r.lungeRange ?? 0) ? r.lunge : r.run;
      // Held up at water or a safe area's edge too long: it gives up and backs off, rather
      // than lining up on the bank as a target (specs/19-monsters.md).
      const held = this.move(m, { x: dx / d, z: dz / d }, pace, dt) !== 'straight';
      m.balked = held ? (m.balked ?? 0) + dt : 0;
      if (m.balked > monsterRules.balk) {
        m.balked = 0;
        m.state = 'wander';
        m.wary = monsterRules.wary;
        m.target = null;
        m.group.home = { x: m.x - (dx / d) * 25, z: m.z - (dz / d) * 25 };
      }
      return;
    }
    // Headed somewhere: on toward it, and gone once there.
    if (m.goal) {
      const gx = m.goal.x - m.x,
        gz = m.goal.z - m.z;
      const gd = Math.hypot(gx, gz);
      if (gd < m.goal.radius + 4) {
        this.arrivals.push({ kind: m.kind, tag: m.tag });
        m.state = 'defeated';
        m.timer = 0;
        return;
      }
      return void this.move(m, { x: gx / gd, z: gz / gd }, r.run, dt);
    }
    // Wander near home, with pauses.
    m.wanderTimer -= dt;
    if (!m.target || m.wanderTimer <= 0) {
      const a = this.rand() * Math.PI * 2,
        far = this.rand() * 20;
      m.target = this.rand() < 0.35 ? null : { x: m.group.home.x + Math.cos(a) * far, z: m.group.home.z + Math.sin(a) * far };
      m.wanderTimer = 2 + this.rand() * 5;
    }
    if (!m.target) return void this.move(m, { x: 0, z: -1 }, 0, dt);
    const tx = m.target.x - m.x,
      tz = m.target.z - m.z;
    const td = Math.hypot(tx, tz);
    if (td < 0.5) {
      m.target = null;
      return void this.move(m, { x: 0, z: -1 }, 0, dt);
    }
    // Somewhere it can't get to: pick somewhere else.
    if (this.move(m, { x: tx / td, z: tz / td }, r.walk, dt) === 'blocked') m.target = null;
  }

  /** Its groan, roar or squelch as it goes for someone. */
  private cry(m: Monster) {
    this.events.push({ kind: m.kind, x: m.x, z: m.z, id: m.id });
  }

  private attack(m: Monster, player: TownPlayer, toward: { x: number; z: number }) {
    const r = monsterRules.kinds[m.kind];
    if (player.vehicle) {
      // At a vehicle: claw it, or a brute smashes and shoves it.
      player.damageVehicle(m.kind === 'brute' ? monsterRules.smash : monsterRules.claw);
      if (m.kind === 'brute') player.shoveVehicle(new V3(toward.x * 4, 1.5, toward.z * 4));
      return;
    }
    if (m.kind === 'brute') player.tumble(new V3(toward.x * 8, 4, toward.z * 8), 'flop');
    player.hurt(r.damage);
  }

  /**
   * Steps along a direction, around water and buildings, never into a safe area: blocked by
   * water or a safe area, it skirts the edge, turning up to 100° off its way. Says whether it
   * went straight, skirted, or couldn't move.
   */
  private move(m: Monster, dir: { x: number; z: number }, speed: number, dt: number): 'straight' | 'skirted' | 'blocked' {
    m.speed = speed;
    if (speed <= 0) return 'straight';
    const step = speed * dt;
    const { wades, swims } = monsterRules.kinds[m.kind];
    const open = (d: { x: number; z: number }) => {
      const wet = this.habitat(m.x + d.x * step, m.z + d.z * step) === 'water';
      return (swims ? wet : wades || !wet) && !this.isSafe(m.x + d.x * step, m.z + d.z * step);
    };
    let way = 'straight' as 'straight' | 'skirted';
    if (!open(dir)) {
      // The side it skirted last first, so it doesn't dither.
      const side = m.skirt ?? 1;
      const turned = (a: number) => ({ x: dir.x * Math.cos(a) - dir.z * Math.sin(a), z: dir.x * Math.sin(a) + dir.z * Math.cos(a) });
      const found = [35, 70, 100].flatMap((deg) => [side, -side].map((s) => ({ s, d: turned((s * deg * Math.PI) / 180) }))).find((o) => open(o.d));
      if (!found) {
        m.speed = 0;
        return 'blocked';
      }
      m.skirt = found.s;
      dir = found.d;
      way = 'skirted';
    }
    let x = m.x + dir.x * step,
      z = m.z + dir.z * step;
    const r = monsterRules.kinds[m.kind];
    const hit = this.world.solid(x, z, r.radius, m.y + 0.2, m.y + Math.min(2, r.height));
    if (hit) {
      x += hit.nx * hit.depth;
      z += hit.nz * hit.depth;
    }
    m.x = x;
    m.z = z;
    m.y = swims ? this.world.waterLevel - monsterRules.swim : this.world.ground(x, z, m.y + 2).y;
    m.yaw = Math.atan2(-dir.x, -dir.z);
    return way;
  }
}
