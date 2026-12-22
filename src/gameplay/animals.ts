// Wild animals around the player: grazing deer herds with fawns, coyote packs that go for a
// player on foot, and the odd mountain lion that stalks and pounces. Vehicles knock them
// over. Groups appear in their habitat in a ring around the player and leave when far.
import { visibleDino } from './dino-encounters';
import type { PhysicsWorld } from '../physics/world';
import type { Carriable, Target } from './simulation';
import type { V3 } from '../physics/math';
import { aloft, farFromAll, inPlainView, inReach, nearestPlayer, townShare, type Town, type TownPlayer } from './town';
import type { AnimalKind } from '../world/models';
import { webRules } from './web';
import { gaitRate, styleOf } from './animal-motion';
import { animalHip } from '../world/models/animals';
import { hash01 } from '../net/objects';

export type Habitat = 'water' | 'town' | 'wood' | 'open';
export type Species = 'doe' | 'buck' | 'fawn' | 'coyote' | 'lion';
export type GroupType = 'deer' | 'coyote' | 'lion';
export type AnimalState =
  | 'graze'
  | 'roam'
  | 'flee'
  | 'chase'
  | 'backoff'
  | 'circle'
  | 'lurk'
  | 'stalk'
  | 'pounce'
  | 'retreat'
  | 'down'
  /** Tied up in Webshot's web (specs/37-superheroes.md). */
  | 'webbed'
  | 'defeated';

/** An animal's call, for sound: a fright, an attack, or a cry when hit. */
export interface Call {
  species: Species;
  what: 'alarm' | 'attack' | 'hurt';
  x: number;
  z: number;
  /** The animal's number, for the shared town's events. */
  id: number;
  /** Which recording and pitch (0–1), the same on every device: from the server's event. */
  choice?: number;
}

export interface Animal {
  startledUntil?: number;
  id: number;
  species: Species;
  /** Which model to draw. */
  kind: AnimalKind;
  group: Group;
  x: number;
  y: number;
  z: number;
  /** Heading: 0 faces north (-z), positive turns left. */
  yaw: number;
  speed: number;
  state: AnimalState;
  /** Seconds left in a timed state (pause, back-off, knocked down…). */
  timer: number;
  target: { x: number; z: number } | null;
  radius: number;
  lastBite: number;
  /** For fawns: the doe they follow. */
  mother: Animal | null;
  /** Direction to keep running in while fleeing, pouncing or retreating. */
  heading: { x: number; z: number };
  /** Damage points left; only coyotes and mountain lions can be defeated. */
  health: number;
  /** Held over Mr. Hangreen's head, or flying from his hands (specs/37-superheroes.md). */
  carried?: boolean;
  /** Its gait phase (0–1), kept where it's simulated for every device to step its legs by (docs/object-model-design.md). */
  gait?: number;
}

/** Hip height by species, for hit boxes. */
const hipOf: Record<Species, number> = { doe: 0.85, buck: 0.92, fawn: 0.55, coyote: 0.55, lion: 0.68 };
const healthOf: Record<Species, number> = { doe: 60, buck: 80, fawn: 30, coyote: 40, lion: 120 };

export interface Group {
  id: number;
  type: GroupType;
  home: { x: number; z: number };
  members: Animal[];
  state: 'calm' | 'alarmed' | 'hunting' | 'retreat';
  timer: number;
}

export interface WildlifeOptions {
  /** Exclude a fenced course from both spawn sites and movement. */
  offLimits?: (x: number, z: number, margin: number) => boolean;
  herds: number;
  packs: number;
  lions: number;
  seed: number;
  /** True from dusk to dawn, when twice as many coyote packs are about. */
  night?: () => boolean;
  /** Where mountain lions live; by default any woods. */
  lionHabitat?: (x: number, z: number) => boolean;
}

export const wildlifeRules = {
  deerAlarm: 25,
  deerAlarmVehicle: 40,
  deerRun: 11,
  fawnRun: 9,
  deerFlee: 6,
  coyoteSense: 30,
  coyoteRun: 9,
  bite: 8,
  biteEvery: 1.5,
  /** How far above or below itself each reaches (specs/15-animals.md#reach), m. */
  reach: { coyote: 1.8, lion: 3 },
  circle: 15,
  packFlee: 10,
  lionSense: 60,
  lionStalk: 2,
  lionPounceFrom: 12,
  lionPounce: 14,
  lionHit: 25,
  lionRest: 20,
  down: 2,
  knockSpeed: 4,
  spawn: [120, 400] as [number, number],
  despawn: 550,
  /** New groups during play don't turn up within this, m, in front of anyone. */
  sight: 250,
};

const kindOf: Record<Species, AnimalKind[]> = {
  doe: ['doe'],
  buck: ['buck'],
  fawn: ['fawn'],
  coyote: ['coyote'],
  lion: ['lion'],
};

export class Wildlife {
  readonly animals: Animal[] = [];
  readonly groups: Group[] = [];
  /** Calls since the audio last collected them. */
  readonly calls: Call[] = [];
  /** Coyotes and lions keep away from you: there's a race on (specs/60-dipsea.md). */
  shy = false;
  /** Courses being raced, by whoever's racing: nothing new turns up near one, and coyotes and lions keep away (specs/24-activities.md#a-clear-road). */
  readonly courses = new Map<string, (x: number, z: number) => boolean>();
  private rand: () => number;
  private nextId = 0;
  private refill = 0;

  constructor(
    private readonly world: PhysicsWorld,
    private readonly habitat: (x: number, z: number) => Habitat,
    readonly options: WildlifeOptions,
  ) {
    let s = options.seed >>> 0 || 1;
    this.rand = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  private livesAt(type: GroupType, x: number, z: number) {
    const h = this.habitat(x, z);
    if (type === 'lion') return this.options.lionHabitat ? this.options.lionHabitat(x, z) : h === 'wood';
    if (type === 'coyote') return h === 'open';
    return h === 'open' || h === 'wood';
  }

  /** Adds a group at (x, z). `size` overrides the usual number of members. */
  addGroup(type: GroupType, x: number, z: number, size?: number): Animal[] {
    const group: Group = { id: this.nextId++, type, home: { x, z }, members: [], state: 'calm', timer: 0 };
    const species: Species[] = [];
    if (type === 'deer') {
      const adults = size ?? 3 + Math.floor(this.rand() * 4);
      for (let i = 0; i < adults; i++) species.push(i === 0 && this.rand() < 0.4 ? 'buck' : 'doe');
      if (size === undefined) for (let i = 0, n = 1 + Math.floor(this.rand() * 2); i < n; i++) species.push('fawn');
    } else if (type === 'coyote') for (let i = 0, n = size ?? 2 + Math.floor(this.rand() * 3); i < n; i++) species.push('coyote');
    else species.push('lion');
    const does = () => group.members.filter((a) => a.species === 'doe' || a.species === 'buck');
    species.forEach((sp, i) => {
      const angle = (i / species.length) * Math.PI * 2 + this.rand();
      const r = i === 0 ? 0 : 2 + this.rand() * 4;
      const ax = x + Math.cos(angle) * r,
        az = z + Math.sin(angle) * r;
      const a: Animal = {
        id: this.nextId++,
        species: sp,
        kind: kindOf[sp][0],
        group,
        x: ax,
        y: this.world.ground(ax, az, 1e4).y,
        z: az,
        yaw: this.rand() * Math.PI * 2,
        speed: 0,
        state: type === 'deer' ? 'graze' : type === 'coyote' ? 'roam' : 'lurk',
        timer: this.rand() * 3,
        target: null,
        radius: sp === 'lion' ? 0.6 : sp === 'coyote' ? 0.35 : sp === 'fawn' ? 0.3 : 0.45,
        lastBite: -Infinity,
        mother: null,
        heading: { x: 0, z: -1 },
        health: healthOf[sp],
      };
      if (sp === 'fawn') {
        const mothers = does();
        a.mother = mothers[Math.floor(this.rand() * mothers.length)] ?? null;
        if (a.mother) {
          a.x = a.mother.x + 1.5;
          a.z = a.mother.z;
        }
      }
      group.members.push(a);
      this.animals.push(a);
    });
    this.groups.push(group);
    return group.members;
  }

  private wanted(type: GroupType) {
    const o = this.options;
    return type === 'deer' ? o.herds : type === 'coyote' ? o.packs * (o.night?.() ? 2 : 1) : o.lions;
  }

  /** Fills every population around a point, after letting go of groups too far from it. */
  spawnAll(center: { x: number; z: number }) {
    for (const g of [...this.groups])
      if (g.members.every((a) => Math.hypot(a.x - center.x, a.z - center.z) > wildlifeRules.despawn && !a.carried)) this.removeGroup(g);
    for (const type of ['deer', 'coyote', 'lion'] as GroupType[])
      while (this.groups.filter((g) => g.type === type).length < this.wanted(type)) if (!this.spawn(type, center)) break;
  }

  /** A group somewhere near `center`; with `players`, out of their sight. */
  private spawn(type: GroupType, center: { x: number; z: number }, players: readonly TownPlayer[] = []) {
    const [lo, hi] = wildlifeRules.spawn;
    for (let tries = 0; tries < 40; tries++) {
      const angle = this.rand() * Math.PI * 2,
        r = lo + this.rand() * (hi - lo);
      const x = center.x + Math.cos(angle) * r,
        z = center.z + Math.sin(angle) * r;
      // Members appear up to 6 m from the center, fawns a further 1.5 m.
      if (this.options.offLimits?.(x, z, 9)) continue;
      if (this.courses.size && [...this.courses.values()].some((near) => near(x, z))) continue;
      if (!this.livesAt(type, x, z) || inPlainView(players, x, z, lo, wildlifeRules.sight)) continue;
      this.addGroup(type, x, z);
      return true;
    }
    return false;
  }

  /** Lets go of every group with an animal where `there` says. */
  clear(there: (x: number, z: number) => boolean) {
    for (const g of [...this.groups]) if (g.members.some((a) => !a.carried && there(a.x, a.z))) this.removeGroup(g);
  }

  private get wary() {
    return this.shy || this.courses.size > 0;
  }

  private removeGroup(g: Group) {
    this.groups.splice(this.groups.indexOf(g), 1);
    for (const a of g.members) this.animals.splice(this.animals.indexOf(a), 1);
  }

  /** Animals that shots and swings can hit near (x, z). */
  targets(x: number, z: number, range: number): Target[] {
    return this.animals
      .filter((a) => a.state !== 'defeated' && !a.carried && Math.hypot(a.x - x, a.z - z) <= range + 1)
      .map((a) => ({
        kind: 'animal' as const,
        x: a.x,
        z: a.z,
        y0: a.y,
        y1: a.y + (a.state === 'down' ? hipOf[a.species] * 0.7 : hipOf[a.species] * 1.45),
        radius: a.radius + 0.1,
        ref: { on: 'animal' as const, id: a.id },
        hit: (damage: number, push: { x: number; z: number }, _point: unknown, _melee: boolean, weapon?: string) => (weapon === 'web' ? this.web(a) : this.hit(a, damage, push)),
      }));
  }

  /** Coyotes and lions lose health and are defeated at zero; others are knocked over. */
  hit(a: Animal, damage: number, push: { x: number; z: number }) {
    if (a.state === 'defeated') return;
    const dangerous = a.species === 'coyote' || a.species === 'lion';
    if (dangerous) {
      a.health -= damage;
      if (a.health <= 0) {
        this.call(a, 'hurt');
        a.state = 'defeated';
        a.timer = 2;
        a.speed = 0;
        // The rest of its group gets out of here.
        const g = a.group;
        g.state = g.type === 'lion' ? 'retreat' : 'alarmed';
        g.timer = g.type === 'lion' ? wildlifeRules.lionRest : wildlifeRules.packFlee;
        for (const m of g.members) if (m !== a && m.state !== 'down' && m.state !== 'webbed' && m.state !== 'defeated') m.state = g.type === 'lion' ? 'retreat' : 'flee';
        return;
      }
    }
    this.knockDown(a, push);
  }

  /**
   * Animals Mr. Hangreen could pick up near (x, z): carried on their side over his head, thrown as
   * a point, and knocked over (a coyote or lion hurt) where they land (specs/37-superheroes.md).
   */
  carriables(x: number, z: number, range: number): Carriable[] {
    return this.animals
      .filter((a) => a.state !== 'defeated' && !a.carried && Math.hypot(a.x - x, a.z - z) <= range + 1)
      .map((a) => ({
        kind: 'animal' as const,
        x: a.x,
        z: a.z,
        y0: a.y,
        y1: a.y + hipOf[a.species] * 1.45,
        radius: a.radius + 0.1,
        ref: { on: 'animal' as const, id: a.id },
        hold: (at: V3, yaw: number) => {
          if (!a.carried) this.call(a, 'hurt');
          Object.assign(a, { carried: true, state: 'down', timer: wildlifeRules.down, speed: 0, x: at.x, y: at.y - 0.4, z: at.z, yaw: yaw + Math.PI / 2 });
        },
        toss: () => false,
        place: (at: V3) => Object.assign(a, { x: at.x, y: at.y - 0.4, z: at.z }),
        land: (speed: number) => {
          a.carried = false;
          a.y = this.world.ground(a.x, a.z, a.y + 2).y;
          a.state = 'flee';
          this.hit(a, Math.min(80, speed * 2), { x: 0, z: 0 });
        },
      }));
  }

  /** Tied up in a web where it stands: it can't move or bite until it works free. */
  web(a: Animal) {
    if (a.state === 'defeated') return;
    if (a.state !== 'webbed') this.call(a, 'hurt');
    a.state = 'webbed';
    a.timer = webRules.hold.animal;
    a.speed = 0;
  }

  /** Knocks an animal over, pushed along `push`; its group scatters. */
  knockDown(a: Animal, push: { x: number; z: number }) {
    if (a.state === 'down' || a.state === 'defeated') return;
    // A hit tears a web off.
    this.call(a, 'hurt');
    a.state = 'down';
    a.timer = wildlifeRules.down;
    const l = Math.hypot(push.x, push.z) || 1;
    a.heading = { x: push.x / l, z: push.z / l };
    a.speed = 4;
    const g = a.group;
    g.state = g.type === 'lion' ? 'retreat' : 'alarmed';
    g.timer = g.type === 'coyote' ? wildlifeRules.packFlee : g.type === 'lion' ? wildlifeRules.lionRest : wildlifeRules.deerFlee;
    for (const m of g.members) if (m !== a && m.state !== 'down' && m.state !== 'webbed') m.state = g.type === 'lion' ? 'retreat' : 'flee';
  }

  private call(a: Animal, what: Call['what']) {
    this.calls.push({ species: a.species, what, x: a.x, z: a.z, id: a.id });
    // Nobody collects them in a headless game; keep only the latest.
    if (this.calls.length > 32) this.calls.shift();
  }

  step(dt: number, town: Town) {
    const players = town.players;
    if (!players.length) return;
    // Groups that fell far behind every player leave; new ones appear now and then, around the
    // player with the fewest near them.
    for (const g of [...this.groups]) if (g.members.every((a) => farFromAll(town, a.x, a.z, wildlifeRules.despawn))) this.removeGroup(g);
    this.refill -= dt;
    if (this.refill <= 0) {
      this.refill = 1;
      const share = townShare(players.length);
      for (const type of ['deer', 'coyote', 'lion'] as GroupType[])
        if (this.groups.filter((g) => g.type === type).length < Math.round(this.wanted(type) * share)) {
          const near = (pl: TownPlayer) => this.groups.filter((g) => g.type === type && g.members.some((a) => Math.hypot(a.x - pl.x, a.z - pl.z) < wildlifeRules.despawn)).length;
          const player = players.reduce((best, pl) => (near(pl) < near(best) ? pl : best));
          this.spawn(type, player, players);
        }
    }
    // Moving player vehicles knock animals over.
    for (const v of town.vehicles) {
      if (Math.abs(v.speed) <= wildlifeRules.knockSpeed || v.sleeping) continue;
      for (const c of v.circles)
        for (const a of this.animals)
          if (a.state !== 'down' && Math.abs(a.x - c.x) < 4 && Math.hypot(a.x - c.x, a.z - c.z) < c.radius + a.radius && a.y < c.y1 && a.y + 1 > c.y0)
            this.knockDown(a, { x: v.velocity.x, z: v.velocity.z });
    }
    // Defeated animals tip over and fade away.
    for (const a of [...this.animals])
      if (a.state === 'defeated') {
        a.timer -= dt;
        if (a.timer <= 0) {
          this.animals.splice(this.animals.indexOf(a), 1);
          const g = a.group;
          g.members.splice(g.members.indexOf(a), 1);
          if (!g.members.length) this.groups.splice(this.groups.indexOf(g), 1);
        }
      }
    // Each group minds the player nearest it.
    for (const g of this.groups) {
      const c = g.members.length ? centroid(g.members) : g.home;
      const player = nearestPlayer(town, c.x, c.z)!.player;
      this.think(g, dt, town, player, !!player.foot && !player.helpless);
    }
    // Each one's gait, from where its id sets it.
    for (const a of this.animals) {
      const g = (a.gait ?? hash01(`animal:${a.id}`, 0)) + gaitRate(animalHip(a.kind), Math.abs(a.speed), a.state === 'flee' || a.state === 'retreat', styleOf(a.kind)) * dt;
      a.gait = g - Math.floor(g);
    }
  }

  private think(g: Group, dt: number, town: Town, player: TownPlayer, onFoot: boolean) {
    const r = wildlifeRules;
    const alive = g.members.filter((a) => a.state !== 'defeated');
    if (!alive.length) return;
    const nearest = Math.min(...alive.map((a) => Math.hypot(a.x - player.x, a.z - player.z)));
    // Someone flying over isn't there to them.
    const overhead = aloft(player, alive[0].y);
    if (g.timer > 0) g.timer -= dt;
    if (g.type === 'deer') {
      const fast = !onFoot && !player.foot && Math.abs(player.speed) > 5;
      if (!overhead && ((onFoot && nearest < r.deerAlarm) || (fast && nearest < r.deerAlarmVehicle))) {
        // The nearest adult snorts as the herd takes fright.
        if (g.state !== 'alarmed') {
          const adults = alive.filter((a) => a.species !== 'fawn' && a.state !== 'down');
          const lead = adults.reduce<Animal | null>((best, a) => (!best || Math.hypot(a.x - player.x, a.z - player.z) < Math.hypot(best.x - player.x, best.z - player.z) ? a : best), null);
          if (lead) this.call(lead, 'alarm');
        }
        g.state = 'alarmed';
        g.timer = r.deerFlee;
      } else if (g.state === 'alarmed' && g.timer <= 0) {
        g.state = 'calm';
        g.home = centroid(g.members);
      }
    } else if (g.type === 'coyote') {
      if (g.state === 'alarmed') {
        if (g.timer <= 0) {
          g.state = 'calm';
          g.home = centroid(g.members);
        }
      } else if (!overhead && !this.wary && (nearest < r.coyoteSense || (g.state === 'hunting' && nearest < 60))) g.state = 'hunting';
      else if (g.state === 'hunting') {
        g.state = 'calm';
        g.home = centroid(g.members);
      }
    } else if (g.state === 'retreat' && g.timer <= 0) {
      g.state = 'calm';
      g.home = centroid(g.members);
    }
    g.members.forEach((a, i) => a.state !== 'defeated' && !a.carried && this.act(a, i, g, dt, town, player, onFoot));
  }

  private act(a: Animal, index: number, g: Group, dt: number, town: Town, player: TownPlayer, onFoot: boolean) {
    const r = wildlifeRules;
    const away = (from: { x: number; z: number }) => {
      const dx = a.x - from.x,
        dz = a.z - from.z;
      const l = Math.hypot(dx, dz) || 1;
      return { x: dx / l, z: dz / l };
    };
    const toward = (to: { x: number; z: number }) => {
      const v = away(to);
      return { x: -v.x, z: -v.z };
    };
    const toPlayer = Math.hypot(a.x - player.x, a.z - player.z);
    if (a.state === 'webbed') {
      a.timer -= dt;
      a.speed = 0;
      if (a.timer <= 0) {
        a.state = g.type === 'lion' ? 'retreat' : 'flee';
        a.heading = away(player);
      }
      return;
    }
    if (a.state === 'down') {
      a.timer -= dt;
      // Slide to a stop on its side.
      this.move(a, a.heading, Math.max(0, a.speed - 8 * dt), dt, false);
      if (a.timer <= 0) {
        a.state = g.type === 'lion' ? 'retreat' : 'flee';
        a.heading = away(player);
      }
      return;
    }
    if ((a.startledUntil ?? 0) > town.time) return;
    const danger = visibleDino(town, a);
    if (danger) {
      a.state = g.type === 'lion' ? 'retreat' : 'flee';
      return this.move(a, away(danger), a.species === 'fawn' ? r.fawnRun : 9, dt);
    }
    if (g.type === 'deer') {
      if (g.state === 'alarmed') {
        a.state = 'flee';
        const run = a.species === 'fawn' ? r.fawnRun : a.mother === null && this.fawnBehind(a, g) ? r.fawnRun : r.deerRun;
        // Run away from the player, keeping a little toward the herd.
        const dir = away(player);
        const c = centroid(g.members);
        const toC = toward(c);
        const pull = Math.hypot(a.x - c.x, a.z - c.z) > 6 ? 0.35 : 0;
        return this.move(a, norm({ x: dir.x + toC.x * pull, z: dir.z + toC.z * pull }), run, dt);
      }
      a.state = 'graze';
      if (a.species === 'fawn' && a.mother) {
        const m = a.mother;
        const d = Math.hypot(a.x - m.x, a.z - m.z);
        if (d > 3) return this.move(a, toward(m), Math.min(2.5, d), dt);
        return this.move(a, a.heading, 0, dt);
      }
      return this.wander(a, g, dt, 12, 0.6);
    }
    if (g.type === 'coyote') {
      if (g.state === 'alarmed') {
        a.state = 'flee';
        return this.move(a, away(player), 10, dt);
      }
      if (g.state === 'hunting') {
        if (!onFoot) {
          // Can't get at someone in a vehicle: circle at a distance.
          a.state = 'circle';
          const angle = town.time * 0.35 + (index / g.members.length) * Math.PI * 2;
          const spot = { x: player.x + Math.cos(angle) * r.circle, z: player.z + Math.sin(angle) * r.circle };
          const d = Math.hypot(spot.x - a.x, spot.z - a.z);
          return this.move(a, toward(spot), Math.min(6, d * 2), dt);
        }
        if (a.state === 'backoff' && a.timer > 0) {
          a.timer -= dt;
          return this.move(a, away(player), 5, dt);
        }
        a.state = 'chase';
        if (player.companion?.defend(a, () => this.hit(a, 20, { x: 0, z: 0 }))) return;
        if (toPlayer < 1.3 && inReach(player, a.y, r.reach.coyote) && town.time - a.lastBite >= r.biteEvery) {
          a.lastBite = town.time;
          this.call(a, 'attack');
          player.hurt(r.bite);
          a.state = 'backoff';
          a.timer = 0.6;
          return;
        }
        // Spread around the player rather than queueing up.
        const angle = (index / g.members.length) * Math.PI * 2;
        const spot = { x: player.x + Math.cos(angle) * 0.9, z: player.z + Math.sin(angle) * 0.9 };
        return this.move(a, toward(spot), Math.min(r.coyoteRun, Math.max(1, Math.hypot(spot.x - a.x, spot.z - a.z) * 3)), dt);
      }
      a.state = 'roam';
      return this.wander(a, g, dt, 30, 1.6);
    }
    // Mountain lion.
    if (g.state === 'retreat') {
      a.state = 'retreat';
      const fast = g.timer > r.lionRest - 4;
      return this.move(a, toPlayer < 5 ? away(player) : a.heading, fast ? 8 : 1, dt);
    }
    if (onFoot && (a.state === 'pounce' || (!this.wary && toPlayer < r.lionSense && !aloft(player, a.y))) &&
        player.companion?.defend(a, () => this.hit(a, 20, { x: 0, z: 0 }))) {
      a.state = 'stalk';
      return;
    }
    if (a.state === 'pounce') {
      a.timer -= dt;
      if (toPlayer < 1.4 && onFoot && inReach(player, a.y, r.reach.lion)) {
        player.hurt(r.lionHit);
        return this.retreat(a, g, player);
      }
      if (a.timer <= 0) return this.retreat(a, g, player);
      return this.move(a, a.heading, r.lionPounce, dt);
    }
    if (onFoot && !this.wary && toPlayer < r.lionSense && !aloft(player, a.y)) {
      if (toPlayer <= r.lionPounceFrom) {
        a.state = 'pounce';
        this.call(a, 'attack');
        a.heading = toward(player);
        a.timer = 1.4;
        return this.move(a, a.heading, r.lionPounce, dt);
      }
      a.state = 'stalk';
      return this.move(a, toward(player), r.lionStalk, dt);
    }
    a.state = 'lurk';
    return this.wander(a, g, dt, 25, 0.7);
  }

  private retreat(a: Animal, g: Group, player: { x: number; z: number }) {
    a.state = 'retreat';
    const dx = a.x - player.x,
      dz = a.z - player.z;
    const l = Math.hypot(dx, dz) || 1;
    a.heading = { x: dx / l, z: dz / l };
    g.state = 'retreat';
    g.timer = wildlifeRules.lionRest;
  }

  /** True if this doe's fawn is lagging, so she runs at its pace. */
  private fawnBehind(a: Animal, g: Group) {
    return g.members.some((f) => f.mother === a && Math.hypot(f.x - a.x, f.z - a.z) > 5);
  }

  /** Strolls to random spots near home, with pauses. */
  private wander(a: Animal, g: Group, dt: number, range: number, pace: number) {
    a.timer -= dt;
    if (!a.target || a.timer <= 0) {
      const angle = this.rand() * Math.PI * 2,
        dist = this.rand() * range;
      a.target = this.rand() < 0.4 ? null : { x: g.home.x + Math.cos(angle) * dist, z: g.home.z + Math.sin(angle) * dist };
      a.timer = 2 + this.rand() * 5;
    }
    if (!a.target) return this.move(a, a.heading, 0, dt);
    const d = Math.hypot(a.target.x - a.x, a.target.z - a.z);
    if (d < 0.5) {
      a.target = null;
      return this.move(a, a.heading, 0, dt);
    }
    return this.move(a, { x: (a.target.x - a.x) / d, z: (a.target.z - a.z) / d }, pace, dt);
  }

  /** Moves toward a direction, steering around water and sliding off buildings. */
  private move(a: Animal, dir: { x: number; z: number }, speed: number, dt: number, face = true) {
    // Ease toward the wanted speed: quick to start, quicker to stop.
    a.speed += Math.max(-12 * dt, Math.min(9 * dt, speed - a.speed));
    if (speed === 0 && a.speed < 0.05) a.speed = 0;
    const step = a.speed * dt;
    let d = dir;
    if (step > 0) {
      // Try the wanted direction, then swing either way until it's dry land.
      const base = Math.atan2(dir.z, dir.x);
      let found = false;
      for (const turn of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, Math.PI]) {
        const t = base + turn;
        const c = { x: Math.cos(t), z: Math.sin(t) };
        const x = a.x + c.x * (step + a.radius + 0.5), z = a.z + c.z * (step + a.radius + 0.5);
        if (this.habitat(x, z) !== 'water' && !this.options.offLimits?.(x, z, 1)) {
          d = c;
          found = true;
          break;
        }
      }
      if (!found) {
        a.speed = 0;
        return;
      }
      let x = a.x + d.x * step,
        z = a.z + d.z * step;
      const hit = this.world.solid(x, z, a.radius, a.y + 0.2, a.y + 1.2);
      if (hit) {
        x += hit.nx * hit.depth;
        z += hit.nz * hit.depth;
      }
      a.x = x;
      a.z = z;
      a.y = this.world.ground(x, z, a.y + 2).y;
      if (face) {
        const want = Math.atan2(-d.x, -d.z);
        const diff = Math.atan2(Math.sin(want - a.yaw), Math.cos(want - a.yaw));
        a.yaw += Math.max(-7 * dt, Math.min(7 * dt, diff));
      }
    }
    if (a.state !== 'down' && a.state !== 'pounce' && a.state !== 'retreat') a.heading = d;
  }
}

function centroid(list: { x: number; z: number }[]) {
  return { x: list.reduce((s, a) => s + a.x, 0) / list.length, z: list.reduce((s, a) => s + a.z, 0) / list.length };
}
function norm(v: { x: number; z: number }) {
  const l = Math.hypot(v.x, v.z) || 1;
  return { x: v.x / l, z: v.z / l };
}
