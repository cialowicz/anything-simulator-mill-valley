// Mesozoic Mountain's dinosaurs (specs/45-mesozoic-mountain.md#dinosaurs): the same ones in
// the same paddocks every time. They graze and wander inside their fences and react to the
// players near them. Alone they're this device's; on the home network, the server's.
import type { PhysicsWorld } from '../physics/world';
import type { KinematicBox } from '../physics/vehicle';
import { V3 } from '../physics/math';
import { closestOnSegment, pointInRing, type Point } from '../world/map';
import { island, type MesozoicPark } from '../world/mesozoic';
import { dinoModel, type DinoSpecies } from '../world/models/dinosaurs';
import { gaitAdvance } from './dino-motion';
import type { HitWeapon, Target } from './simulation';
import { inReach, type Town, type TownPlayer } from './town';
import { chaseStep, compyStep, endChase, guardStep, letGo, mosaStep, predatorRules, pteroStep, rexStep, wander, type Chase, type Herd } from './predators';
import { packsThink, raptorStep, scatter, type Pack } from './raptor-pack';
import { wildAct, wildStart, wildThink, wildWay, type WildPlan, type WildState } from './wild-hunt';

export type DinoState =
  | 'graze'
  | 'walk'
  | 'watch'
  | 'eat'
  | 'call'
  | 'warn'
  | 'charge'
  | 'swing'
  | 'flee'
  | 'asleep'
  // The predators' (./predators.ts).
  | 'hunt'
  // The T. rex after your car on the escape (./predators.ts chaseStep).
  | 'chase'
  | 'hold'
  | 'roar'
  | 'stalk'
  | 'lunge'
  | 'fly'
  | 'circle'
  | 'dive'
  | 'carry';

export interface Dino {
  id: number;
  species: DinoSpecies;
  young: boolean;
  /** Which paddock is its own, or −1 for those that roam free. */
  paddock: number;
  /** A raptor's pack. */
  pack: number;
  /** Where a free one keeps to. */
  home: Point | null;
  /** Whoever it has hold of, and whoever it's after. */
  holding: string | null;
  prey: string | null;
  x: number;
  y: number;
  z: number;
  /** Heading: 0 faces north (−z), positive turns left. */
  yaw: number;
  speed: number;
  state: DinoState;
  /** Seconds left in the state, and seconds in it so far. */
  timer: number;
  since: number;
  /** How far it has walked, for its gait. */
  distance: number;
  target: Point | null;
  /** Who or what it's reacting to. */
  foe: Point | null;
  /** What hits it can take before it lies down asleep. */
  stamina: number;
  /** Seconds before it reacts again. */
  calm: number;
  /** Its swing or charge has already struck. */
  struck: boolean;
  /** Following a flare back into its paddock. */
  lured?: Point | null;
  /** After a car (the T. rex on the escape). */
  chase?: Chase | null;
  /** Standing its ground in the road (the T. rex at the fork on the crossing): where, and what it faces. */
  guard?: { at: Point; face: Point } | null;
  /** On its way home at a run (the T. rex off from the gate). */
  hurry?: boolean;
  /** The dinosaur it's going for: a wild hunter's quarry, a triceratops' hunter (./wild-hunt.ts). */
  quarry?: number | null;
  /**
   * The T. rex's kill on the escape (specs/45-mesozoic-mountain.md#the-chase): the dinosaur it's
   * after and how many times it has bitten it. On the one it's after, `bolting` is where it runs.
   */
  kill?: { victim: number; bites: number } | null;
  bolting?: Point | null;
}

/** The T. rex's kill on the escape (specs/45-mesozoic-mountain.md#the-chase): bites, and seconds between them. */
export const killRules = { bites: 3, every: 0.8 };

/** A dinosaur's call, for sound (and, for a T. rex's step, a shake of the camera). */
export interface DinoCall {
  species: DinoSpecies;
  what: 'honk' | 'bellow' | 'grunt' | 'stamp' | 'swish' | 'roar' | 'growl' | 'screech' | 'shriek' | 'chirp' | 'snarl' | 'cry' | 'step' | 'bite';
  x: number;
  z: number;
  /** The dinosaur's number, for the shared town's events. */
  id: number;
  /** Which recording and pitch (0–1), the same on every device: from the server's event. */
  choice?: number;
}

interface SpeciesRules {
  /** Hits it takes to put it to sleep (weapon damage). */
  stamina: number;
  walk: number;
  run: number;
  /** Radians a second it can turn. */
  turn: number;
  /** About half its body's width, and its length and height, m. */
  radius: number;
  length: number;
  height: number;
}

export const dinoRules = {
  /** They move while someone is within this of the island's edge, m. */
  awake: 600,
  /** Seconds asleep. */
  sleep: 30,
  /** Brought down by the park Apache it stays down this long: until the park is reset. */
  down: 1e6,
  /** Someone this close to a brachiosaurus can feed it, m. */
  feedReach: 18,
  /** A brachiosaurus comes over to someone on foot this near its fence and this near itself, m. */
  curious: { fence: 14, near: 70 },
  /** A triceratops warns, then charges, someone this close and no higher than `up`, m. */
  charge: { from: 18, warn: 1.5, time: 4, damage: 30, car: 25, up: 3.5 },
  /** A stegosaurus swings at someone this far behind it, in a 120° arc, no higher than `up`, m. */
  swing: { from: 7, damage: 25, car: 15, time: 1.2, at: 0.6, up: 4 },
  /** A parasaurolophus honks with a predator this close, m. */
  honk: 60,
  species: {
    brachio: { stamina: 1500, walk: 1.5, run: 3, turn: 0.4, radius: 2.4, length: 22, height: 12 },
    parasaur: { stamina: 200, walk: 2, run: 7, turn: 1.4, radius: 1.1, length: 9, height: 4 },
    trike: { stamina: 500, walk: 1.4, run: 9, turn: 1.2, radius: 1.4, length: 8, height: 3 },
    stego: { stamina: 400, walk: 1.2, run: 4, turn: 0.9, radius: 1.3, length: 9, height: 4 },
    rex: { stamina: 900, walk: 2.4, run: 11, turn: 1.5, radius: 1.6, length: 12, height: 5 },
    raptor: { stamina: 120, walk: 2.2, run: 10, turn: 3.5, radius: 0.55, length: 4, height: 1.8 },
    ptero: { stamina: 80, walk: 1, run: 16, turn: 2, radius: 0.8, length: 3.8, height: 1.8 },
    compy: { stamina: 10, walk: 1.6, run: 6, turn: 4, radius: 0.2, length: 1.2, height: 0.6 },
    mosa: { stamina: 900, walk: 4, run: 9, turn: 1.2, radius: 1.2, length: 13.5, height: 2.4 },
  } satisfies Record<DinoSpecies, SpeciesRules>,
  /** How far a free compy or a stray predator roams from where it belongs, m. */
  roam: 45,
  /** Breaking out, none appears this close to a player, m. */
  clear: 40,
};

/**
 * Who a herd is and where it lives: Mesozoic Mountain's (`parkHerd`), or Bald Hill's wild one
 * (./bald-hill.ts). Each herd is its own, so either can change without the other.
 */
export interface HerdPlan {
  /** What its dinosaurs are hit and held by (a target's `ref.on`), and its kind's name on the wire. */
  name: string;
  /** Its first dinosaur's id: herds' ids never overlap. */
  firstId: number;
  /** Each species, how many, and which paddock (the park's order). */
  population: [species: DinoSpecies, paddock: number, count: number][];
  /** Those with no paddock, and where each keeps to. */
  roamers: [species: DinoSpecies, home: Point, count: number][];
  /** They move only while someone is within `dinoRules.awake` of this circle. */
  wake: Point & { radius: number };
  /** How far a free one wanders from its home, m (`dinoRules.roam` if not given). */
  roam?: number;
  /** Wild: its kinds explore these haunts and its hunters go for the others (Bald Hill's). */
  wild?: WildPlan;
}

/** Each species, how many, and which paddock (the park's order). */
const population: HerdPlan['population'] = [
  ['brachio', 0, 3],
  ['parasaur', 0, 2],
  ['parasaur', 5, 3],
  ['trike', 1, 3],
  ['stego', 2, 2],
  ['rex', 3, 1],
  ['raptor', 4, 6],
];

/** Those with no paddock, and where each keeps to: pteranodons round the heights, compys in two bands. */
const roamers: HerdPlan['roamers'] = [
  ['ptero', { x: 10281, z: 5007 }, 1],
  ['ptero', { x: 9850, z: 4600 }, 1],
  ['ptero', { x: 10720, z: 5250 }, 1],
  // By the Immigration Station and above Camp Reynolds.
  ['compy', { x: 10800, z: 4190 }, 5],
  ['compy', { x: 9420, z: 5120 }, 5],
  ['mosa', { x: 9300, z: 4100 }, 1],
];

/** Mesozoic Mountain's herd, on Angel Island. */
export const parkHerd: HerdPlan = { name: 'dino', firstId: 0, population, roamers, wake: island };

/** Every herd's name: a target or a grip by any of them is a dinosaur's. */
const herdNames = new Set(['dino', 'baldhill']);
export const isDinoRef = (on: string | undefined) => !!on && herdNames.has(on);

const plantEaters: DinoSpecies[] = ['brachio', 'parasaur', 'trike', 'stego'];
const predators: DinoSpecies[] = ['rex', 'raptor', 'ptero'];

/** A young brachiosaurus is this share of a grown one's size. */
export const youngSize = 0.6;

const forward = (yaw: number) => ({ x: -Math.sin(yaw), z: -Math.cos(yaw) });
const yawTo = (dx: number, dz: number) => Math.atan2(-dx, -dz);
const turnToward = (from: number, to: number, most: number) => {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + Math.max(-most, Math.min(most, d));
};

export class Dinosaurs implements Herd {
  readonly dinos: Dino[] = [];
  /** Calls since the audio last collected them. */
  readonly calls: DinoCall[] = [];
  /** Predators about, for the plant eaters to warn of. */
  threats: () => Point[] = () => this.dinos.filter((d) => predators.includes(d.species) && d.state !== 'asleep');
  /** The fences are live: with the power off, nothing holds anyone in. */
  fenced = true;
  /** Seconds before a pteranodon may come for each player again. */
  readonly quiet = new Map<string, number>();
  /** Seconds each player is still left be after being down. */
  readonly mercy = new Map<string, number>();
  readonly packs = new Map<number, Pack>();
  private readonly rings: Point[][];
  private random: () => number = () => 0;
  /** Who they are and where they live. */
  readonly plan: HerdPlan;
  /** What they're hit and held by, and their kind's name on the wire. */
  readonly name: string;
  /** A wild herd's haunts and hunger (./wild-hunt.ts); null for the park's. */
  wild: WildState | null = null;

  constructor(
    private readonly park: Pick<MesozoicPark, 'paddocks' | 'fences'>,
    readonly world: PhysicsWorld,
    private readonly options: { seed: number; plan?: HerdPlan },
  ) {
    this.plan = options.plan ?? parkHerd;
    this.name = this.plan.name;
    this.rings = park.fences.map((runs) => runs.map((r) => r.a));
    this.reset();
  }

  /** Back to where they all start. */
  reset() {
    this.dinos.length = 0;
    this.calls.length = 0;
    this.quiet.clear();
    this.mercy.clear();
    this.packs.clear();
    const world = this.world;
    let s = this.options.seed >>> 0 || 1;
    this.random = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
    let id = this.plan.firstId;
    const add = (species: DinoSpecies, paddock: number, at: Point, extra: Partial<Dino> = {}) =>
      this.dinos.push({
        id: id++,
        species,
        young: false,
        paddock,
        pack: 0,
        home: null,
        holding: null,
        prey: null,
        x: at.x,
        y: world.ground(at.x, at.z, 1e4).y,
        z: at.z,
        yaw: this.rand() * Math.PI * 2,
        speed: 0,
        state: 'graze',
        timer: 2 + this.rand() * 10,
        since: 0,
        distance: this.rand() * 4,
        target: null,
        foe: null,
        stamina: dinoRules.species[species].stamina,
        calm: 0,
        struck: false,
        ...extra,
      });
    for (const [species, paddock, count] of this.plan.population)
      for (let k = 0; k < (this.park.paddocks[paddock] ? count : 0); k++)
        add(species, paddock, this.spot(paddock, dinoRules.species[species].radius + 2), {
          young: species === 'brachio' && k === count - 1,
          pack: species === 'raptor' ? Math.floor(k / 3) : 0,
        });
    for (const [species, home, count] of this.plan.roamers)
      for (let k = 0; k < count; k++) {
        // Compys in a band; others of a kind round their home, a few bodies apart.
        const apart = (dinoRules.species[species].radius + 2) * 2.5;
        const at =
          species === 'compy'
            ? { x: home.x + (k - count / 2) * 2, z: home.z + ((k * 7) % 5) - 2 }
            : k
              ? { x: home.x + Math.cos(k * 2.4) * apart, z: home.z + Math.sin(k * 2.4) * apart }
              : home;
        add(species, -1, at, { home, ...(species === 'ptero' ? { state: 'fly' as const, y: world.ground(home.x, home.z, 1e4).y + 40 } : {}) });
      }
    this.wild = this.plan.wild ? wildStart(this, this.plan.wild) : null;
  }

  rand() {
    return this.random();
  }

  /** Dry ground at (x, z), where a dinosaur may walk. */
  dryAt(x: number, z: number) {
    return this.dry(x, z);
  }

  /** A dinosaur's sizes, a young one's smaller. */
  static size(d: Pick<Dino, 'species' | 'young'>) {
    const r = dinoRules.species[d.species];
    const k = d.young ? youngSize : 1;
    return { radius: r.radius * k, length: r.length * k, height: r.height * k };
  }

  /** Whether (x, z) is inside paddock `i`, at least `margin` from its fence. */
  inside(i: number, x: number, z: number, margin: number) {
    const p = this.park.paddocks[i];
    if (Math.hypot(x - p.x, z - p.z) < p.radius * 0.85 - margin) return true;
    if (!pointInRing(this.rings[i], x, z)) return false;
    return this.park.fences[i].every((s) => closestOnSegment(x, z, s.a, s.b).distance >= margin);
  }

  /** Its fence holds it: the power's on and it's inside (a stray outside isn't held). */
  private held(d: Dino) {
    return this.fenced && d.paddock >= 0 && pointInRing(this.rings[d.paddock], d.x, d.z);
  }

  canReach(d: Dino, x: number, z: number) {
    return !this.held(d) || pointInRing(this.rings[d.paddock], x, z);
  }

  /** The T. rex and raptors out of their paddocks. */
  strays() {
    return this.dinos.filter((d) => (d.species === 'rex' || d.species === 'raptor') && d.paddock >= 0 && !pointInRing(this.rings[d.paddock], d.x, d.z));
  }

  /**
   * The fences are down and these come out near `at` (unless someone is there to see: false), and
   * head for `home` to prowl there if it's given.
   */
  breakOut(dinos: Dino[], at: Point, players: Point[], home: Point = { x: at.x, z: at.z }, clear = 25) {
    if (players.some((p) => Math.hypot(p.x - at.x, p.z - at.z) < clear)) return false;
    dinos.forEach((d, i) => {
      const x = at.x + (i % 3) * 4,
        z = at.z + Math.floor(i / 3) * 4;
      if (!this.dry(x, z)) return;
      Object.assign(d, { x, z, y: this.world.ground(x, z, 1e4).y, home, calm: 0, lured: null, chase: null, guard: null, hurry: false });
      if (Math.hypot(home.x - x, home.z - z) > dinoRules.roam) {
        d.target = { ...home };
        this.enter(d, 'walk', 60);
      } else this.enter(d, 'graze', 2);
    });
    return true;
  }

  /**
   * With the power out, every penned dinosaur breaks out just past its fence, on the side toward
   * `toward` if no player is near there.
   */
  escape(players: Point[], toward: Point) {
    this.park.paddocks.forEach((p, paddock) => {
      const group = this.dinos.filter((d) => d.paddock === paddock);
      if (!group.length) return;
      const spacing = Math.max(4, ...group.map((d) => Dinosaurs.size(d).radius * 3));
      const out = p.radius * 1.12 + 8;
      const base = Math.atan2(toward.z - p.z, toward.x - p.x);
      for (const turn of [0, 1, -1, 2, -2, 3]) {
        const a = base + (turn * Math.PI) / 3;
        const c = Math.cos(a),
          s = Math.sin(a);
        // Ranks of three, each farther from the fence than the last.
        const spots = group.map((_, i) => {
          const along = out + Math.floor(i / 3) * spacing,
            across = ((i % 3) - 1) * spacing;
          return { x: p.x + c * along - s * across, z: p.z + s * along + c * across };
        });
        if (!spots.every((q) => this.dry(q.x, q.z) && !this.penned(q.x, q.z) && players.every((w) => Math.hypot(w.x - q.x, w.z - q.z) > dinoRules.clear))) continue;
        group.forEach((d, i) => {
          Object.assign(d, { ...spots[i], y: this.world.ground(spots[i].x, spots[i].z, 1e4).y, home: spots[i], calm: 0, lured: null, foe: null, target: null });
          this.enter(d, 'graze', 2);
        });
        return;
      }
    });
  }

  /** With the power back, the plant eaters out of their pens walk back into them. */
  walkHome() {
    for (const d of this.dinos) {
      if (d.paddock < 0 || !plantEaters.includes(d.species) || pointInRing(this.rings[d.paddock], d.x, d.z)) continue;
      d.lured = this.spot(d.paddock, Dinosaurs.size(d).radius + 3);
      d.foe = null;
      if (d.state !== 'asleep') this.enter(d, 'walk', 600);
    }
  }

  /** Its plant eaters wander over to the side of paddock `paddock` nearest `toward`, to be seen. */
  gather(paddock: number, toward: Point) {
    for (const d of this.dinos) {
      if (d.paddock !== paddock || !plantEaters.includes(d.species) || d.state === 'asleep' || !pointInRing(this.rings[paddock], d.x, d.z)) continue;
      const margin = Dinosaurs.size(d).radius + 3;
      const near = this.inward(paddock, toward, margin);
      // Spread along it rather than in a heap.
      const k = (d.id % 3) - 1;
      const p = this.park.paddocks[paddock];
      const across = { x: -(toward.z - p.z), z: toward.x - p.x };
      const l = Math.hypot(across.x, across.z) || 1;
      const spot = { x: near.x + (across.x / l) * k * margin * 2, z: near.z + (across.z / l) * k * margin * 2 };
      d.lured = this.inside(paddock, spot.x, spot.z, margin) ? spot : near;
      d.foe = null;
      this.enter(d, 'walk', 60);
    }
  }

  /** Whether (x, z) is inside any paddock's fence. */
  private penned(x: number, z: number) {
    return this.park.paddocks.some((p, i) => Math.hypot(x - p.x, z - p.z) < p.radius * 1.1 && pointInRing(this.rings[i], x, z));
  }

  /** A flare into paddock `paddock`: its strays nearby go after it. */
  lure(paddock: number, at: Point) {
    for (const d of this.strays())
      if (d.paddock === paddock && Math.hypot(d.x - at.x, d.z - at.z) < 120 && d.state !== 'asleep' && d.state !== 'hold') {
        d.lured = { x: at.x, z: at.z };
        d.prey = null;
        this.enter(d, 'walk', 60);
      }
  }

  /**
   * The T. rex comes after `prey` along `trail`, the line they took, from a way back on it, or
   * from `side` m off to the side there (whichever side is higher), running onto it. False if
   * it's asleep, or that spot is in the water.
   */
  chase(prey: string, trail: Point[], side = 0) {
    const d = this.dinos.find((q) => q.species === 'rex' && q.state !== 'asleep');
    if (!d || !trail.length) return false;
    let i = trail.length - 1,
      back = 0;
    for (; i > 0 && back < predatorRules.chase.behind; i--) back += Math.hypot(trail[i].x - trail[i - 1].x, trail[i].z - trail[i - 1].z);
    let at = trail[i];
    const next = trail[Math.min(trail.length - 1, i + 1)];
    if (side) {
      const l = Math.hypot(next.x - at.x, next.z - at.z) || 1;
      const [a, b] = [1, -1].map((s) => ({ x: at.x - ((next.z - at.z) / l) * side * s, z: at.z + ((next.x - at.x) / l) * side * s }));
      at = this.world.ground(a.x, a.z, 1e4).y >= this.world.ground(b.x, b.z, 1e4).y ? a : b;
    }
    if (this.world.ground(at.x, at.z, 1e4).y < this.world.waterLevel) return false;
    if (d.holding) d.holding = null;
    Object.assign(d, { x: at.x, z: at.z, y: this.world.ground(at.x, at.z, 1e4).y, yaw: yawTo(next.x - at.x, next.z - at.z), lured: null, calm: 0 });
    this.enter(d, 'chase', 1e6);
    d.prey = prey;
    d.chase = { prey, trail: trail.slice(i + 1).map((q) => ({ x: q.x, z: q.z })), time: 0, rest: 0, lull: false };
    this.call(d, 'roar');
    return true;
  }

  /** The chasing T. rex stops short with a roar and hangs far back: the lull. False if none is chasing. */
  hangBack() {
    const d = this.dinos.find((q) => q.chase);
    if (!d) return false;
    if (!d.chase!.lull) this.call(d, 'roar');
    d.chase!.lull = true;
    // Out in the mist it keeps after you quietly: no roars, only its footfalls.
    this.enter(d, 'walk', 1e6);
    return true;
  }

  /**
   * At the gate the chasing T. rex stops short `predatorRules.stand.back` m outside it (`at`),
   * stands side on to `face` and roars, then runs off. False if none is chasing, or it's too far
   * off to come up to it.
   */
  standOff(at: Point, face: Point) {
    const d = this.dinos.find((q) => q.chase && q.state !== 'asleep');
    if (!d || Math.hypot(d.x - at.x, d.z - at.z) > predatorRules.stand.from) return false;
    d.chase!.stand = { at: { x: at.x, z: at.z }, face: { x: face.x, z: face.z }, arrived: false, time: 0 };
    d.chase!.lull = false;
    return true;
  }

  /**
   * The chasing T. rex leaves the car for `victim` (specs/45-mesozoic-mountain.md#the-chase), which
   * bolts from `from` across to `to`. False if none is chasing.
   */
  kill(victim: Dino, from: Point, to: Point) {
    const rex = this.dinos.find((q) => q.chase && q.state !== 'asleep');
    if (!rex || victim.state === 'asleep') return false;
    Object.assign(rex, { chase: null, prey: null, kill: { victim: victim.id, bites: 0 }, calm: 0 });
    this.enter(rex, 'hunt', 1e6);
    Object.assign(victim, { x: from.x, z: from.z, y: this.world.ground(from.x, from.z, 1e4).y, yaw: yawTo(to.x - from.x, to.z - from.z), lured: null, chase: null, guard: null, target: null, bolting: { ...to } });
    this.enter(victim, 'flee', 1e6);
    this.call(victim, 'honk');
    return true;
  }

  /** The T. rex after its kill: at it, three bites, then it stands over it feeding. */
  private killStep(d: Dino, dt: number) {
    const k = killRules;
    const v = this.dinos.find((q) => q.id === d.kill!.victim);
    if (!v) {
      d.kill = null;
      this.enter(d, 'graze', 2);
      return;
    }
    const dx = v.x - d.x,
      dz = v.z - d.z;
    const l = Math.hypot(dx, dz) || 1;
    if (v.state === 'asleep') {
      // Down: it feeds.
      d.yaw = yawTo(dx, dz);
      d.speed = 0;
      if (d.state !== 'eat') this.enter(d, 'eat', 1e6);
      return;
    }
    const reach = Dinosaurs.size(d).length / 2 + Dinosaurs.size(v).radius + 1.5;
    if (l > reach) {
      if (!this.move(d, dt, v, predatorRules.chase.max)) d.speed = 0;
      return;
    }
    d.yaw = yawTo(dx, dz);
    d.speed = 0;
    if (d.calm > 0) return;
    // A bite: the blood and the crunch where it bites, and the victim's cry.
    d.kill!.bites++;
    d.calm = k.every;
    this.calls.push({ id: d.id, species: d.species, what: 'bite', x: v.x, z: v.z });
    this.call(v, 'bellow');
    // Caught: it stays where it is.
    Object.assign(v, { bolting: { x: v.x, z: v.z }, speed: 0 });
    if (d.kill!.bites >= k.bites) {
      this.enter(v, 'asleep', 1e9);
      this.call(d, 'roar');
    } else this.enter(v, 'call', 1e6);
  }

  /** The one the T. rex is after, bolting across the road until it's caught. */
  private bolt(d: Dino, dt: number) {
    if (d.state !== 'flee') {
      d.speed = 0;
      return;
    }
    const to = d.bolting!;
    if (Math.hypot(to.x - d.x, to.z - d.z) < 1.5 || !this.move(d, dt, to, dinoRules.species[d.species].run)) d.speed = 0;
  }

  /**
   * From its kill, the T. rex comes up `trail` (the road from it) to stop short at the gate, `at`,
   * facing `face`, as at the end of a chase. False if it's asleep or there's no T. rex.
   */
  comeToGate(prey: string, trail: Point[], at: Point, face: Point) {
    const rex = this.dinos.find((q) => q.species === 'rex' && q.state !== 'asleep');
    if (!rex || !trail.length) return false;
    rex.kill = null;
    if (!this.chase(prey, trail)) return false;
    return this.standOff(at, face);
  }

  /** The T. rex stands its ground at `at`, facing `face`, until `release`d (the fork, #the-fork). */
  guard(at: Point, face: Point) {
    const d = this.dinos.find((q) => q.species === 'rex');
    if (!d) return;
    Object.assign(d, { x: at.x, z: at.z, y: this.world.ground(at.x, at.z, 1e4).y, yaw: yawTo(face.x - at.x, face.z - at.z), lured: null, chase: null, calm: 0, guard: { at: { ...at }, face: { ...face } } });
    this.enter(d, 'watch', 1e6);
  }

  /** The T. rex leaves its spot for `to`, at a walk. */
  release(to: Point) {
    for (const d of this.dinos)
      if (d.guard) {
        d.guard = null;
        d.home = { ...to };
        d.lured = { ...to };
        this.enter(d, 'walk', 600);
      }
  }

  /** At the lit landing the chasing T. rex roars and turns back for its paddock. */
  turnBack() {
    for (const d of this.dinos)
      if (d.chase) {
        this.call(d, 'roar');
        endChase(this, d);
      }
  }

  /** Whose car the T. rex is after, if any. */
  chasing(): string | null {
    return this.dinos.find((d) => d.chase)?.chase?.prey ?? null;
  }

  /** Off toward its own paddock, minding nobody on the way. */
  retire(d: Dino) {
    // One with no paddock (Bald Hill's), toward its home.
    const p = this.park.paddocks[d.paddock] ?? d.home ?? { x: d.x, z: d.z };
    d.lured = { x: p.x, z: p.z };
    this.enter(d, 'walk', 600);
  }

  stopChase() {
    for (const d of this.dinos) if (d.chase) endChase(this, d);
  }

  /** Somewhere for `d` to wander to: in its paddock, near its home, or out in the bay. */
  roam(d: Dino): Point {
    if (d.species === 'mosa') {
      // Round the island where the water is deep.
      const water = this.world.waterLevel;
      for (let tries = 0; tries < 40; tries++) {
        const a = Math.atan2(d.z - island.z, d.x - island.x) + 0.3 + this.rand() * 0.6;
        for (let r = island.radius * 0.6; r < island.radius + 250; r += 40) {
          const x = island.x + Math.cos(a) * r,
            z = island.z + Math.sin(a) * r;
          if (this.world.ground(x, z, water).y < water - 6) return { x, z };
        }
      }
      return { x: d.x, z: d.z };
    }
    if (this.held(d)) return this.spot(d.paddock, Dinosaurs.size(d).radius + 3);
    // A wild one far from where its kind now lives makes its way there.
    if (this.plan.wild && d.home && Math.hypot(d.home.x - d.x, d.home.z - d.z) > (this.plan.roam ?? dinoRules.roam)) return wildWay(this, d);
    const home = d.home ?? this.park.paddocks[Math.max(0, d.paddock)] ?? { x: d.x, z: d.z };
    for (let tries = 0; tries < 20; tries++) {
      const a = this.rand() * Math.PI * 2,
        r = this.rand() * (this.plan.roam ?? dinoRules.roam);
      const x = home.x + Math.cos(a) * r,
        z = home.z + Math.sin(a) * r;
      if (this.dry(x, z)) return { x, z };
    }
    return { x: home.x, z: home.z };
  }

  private dry(x: number, z: number) {
    return this.world.ground(x, z, 1e4).y > this.world.waterLevel + 0.4;
  }

  call(d: Dino, what: DinoCall['what']) {
    this.calls.push({ id: d.id, species: d.species, what, x: d.x, z: d.z });
  }

  private spot(paddock: number, margin: number): Point {
    const p = this.park.paddocks[paddock];
    for (let tries = 0; tries < 60; tries++) {
      const a = this.rand() * Math.PI * 2,
        r = Math.sqrt(this.rand()) * p.radius;
      const x = p.x + Math.cos(a) * r,
        z = p.z + Math.sin(a) * r;
      if (this.inside(paddock, x, z, margin) && this.dinos.every((d) => Math.hypot(d.x - x, d.z - z) > 8)) return { x, z };
    }
    return { x: p.x, z: p.z };
  }

  /** The nearest spot to `at` inside the paddock, at least `margin` from the fence. */
  private inward(paddock: number, at: Point, margin: number): Point {
    const p = this.park.paddocks[paddock];
    const length = Math.hypot(at.x - p.x, at.z - p.z);
    for (let back = 0; back < length; back += 1) {
      const x = at.x + ((p.x - at.x) * back) / length,
        z = at.z + ((p.z - at.z) * back) / length;
      if (this.inside(paddock, x, z, margin)) return { x, z };
    }
    return { x: p.x, z: p.z };
  }

  enter(d: Dino, state: DinoState, timer: number) {
    d.state = state;
    d.timer = timer;
    d.since = 0;
    d.struck = false;
    if (state !== 'walk' && state !== 'charge' && state !== 'flee' && state !== 'hunt' && state !== 'chase' && state !== 'lunge' && state !== 'fly' && state !== 'circle' && state !== 'dive' && state !== 'carry') d.speed = 0;
  }

  /** Walks toward `to` at `speed`, turning as it can and never through the fence. */
  move(d: Dino, dt: number, to: Point, speed: number) {
    const rules = dinoRules.species[d.species];
    const { radius } = Dinosaurs.size(d);
    const dx = to.x - d.x,
      dz = to.z - d.z;
    const want = yawTo(dx, dz);
    d.yaw = turnToward(d.yaw, want, rules.turn * dt * (speed > rules.walk ? 2 : 1));
    // Turn mostly first, then go.
    const facing = Math.cos(want - d.yaw);
    const v = speed * Math.max(0, facing);
    const f = forward(d.yaw);
    let x = d.x + f.x * v * dt,
      z = d.z + f.z * v * dt;
    // Slides along a building rather than walking through it, as animals do (a herd loose in town).
    const { height } = Dinosaurs.size(d);
    const hit = v > 0 ? this.world.solid(x, z, radius, d.y + 0.2, d.y + Math.min(3, height)) : null;
    if (hit) {
      x += hit.nx * hit.depth;
      z += hit.nz * hit.depth;
    }
    // Into a wall head on (within 6° or so), it's as blocked as by a fence.
    if (hit && Math.hypot(x - d.x, z - d.z) < 0.1 * v * dt) {
      d.speed = 0;
      return !!this.plan.wild && facing < 0.9;
    }
    // A live fence holds from both sides: none walks into a pen, unless a flare draws it home.
    const open = () => this.dry(x, z) && (!this.fenced || !!d.lured || this.penned(d.x, d.z) || !this.penned(x + f.x * radius, z + f.z * radius));
    if (v > 0 && !(this.held(d) && !d.lured ? this.inside(d.paddock, x, z, radius) : open())) {
      d.speed = 0;
      // A wild one (Bald Hill's) blocked while still turning keeps turning on the spot: it gives up
      // only once it faces the way it wants and still can't go.
      return !!this.plan.wild && facing < 0.9;
    }
    d.x = x;
    d.z = z;
    d.y = this.world.ground(x, z, d.y + 3).y;
    d.speed = v;
    d.distance += v * dt;
    return true;
  }

  private strike(p: TownPlayer, from: Point, damage: number, car: number) {
    const dx = p.x - from.x,
      dz = p.z - from.z;
    const l = Math.hypot(dx, dz) || 1;
    if (p.vehicle) {
      p.damageVehicle(car);
      p.shoveVehicle(new V3((dx / l) * 8, 5, (dz / l) * 8));
      p.thump(9);
    } else if (p.foot) {
      p.tumble(new V3((dx / l) * 9, 4, (dz / l) * 9), 'flop');
      p.hurt(damage);
    }
  }

  /** The players this one's own fence doesn't keep it from. */
  private reachable(d: Dino, p: TownPlayer) {
    return this.canReach(d, p.x, p.z);
  }

  step(dt: number, town: Town) {
    const wake = this.plan.wake;
    if (!town.players.some((p) => Math.hypot(p.x - wake.x, p.z - wake.z) < wake.radius + dinoRules.awake)) return;
    const threats = this.threats();
    this.settle(dt, town);
    for (const p of town.players) this.mercy.set(p.id, p.helpless ? predatorRules.mercy : Math.max(0, (this.mercy.get(p.id) ?? 0) - dt));
    packsThink(this, dt, town);
    if (this.plan.wild && this.wild) wildThink(this, this.plan.wild, dt);
    const walked = this.dinos.map((d) => d.distance);
    for (const d of this.dinos) {
      d.since += dt;
      d.timer -= dt;
      d.calm -= dt;
      if (d.state === 'asleep') {
        d.chase = null;
        if (d.holding) letGo(d, town);
        // A pteranodon put to sleep in the air comes down.
        if (d.species === 'ptero') d.y = Math.max(this.world.ground(d.x, d.z, 1e4).y, d.y - 12 * dt);
        if (d.timer <= 0) {
          d.stamina = dinoRules.species[d.species].stamina;
          this.enter(d, d.species === 'ptero' || d.species === 'mosa' ? 'fly' : 'graze', 4);
        }
        continue;
      }
      // Whatever stopped it holding on, it lets go.
      if (d.holding && d.state !== 'hold' && d.state !== 'carry') letGo(d, town);
      if (this.wild && wildAct(this, d, dt, town)) continue;
      if (d.kill) this.killStep(d, dt);
      else if (d.bolting) this.bolt(d, dt);
      else if (d.chase) chaseStep(this, d, dt, town);
      else if (d.guard) guardStep(this, d, dt, town);
      // On the way home (after a flare, or the power), whatever else is about.
      else if (d.lured) this.homeward(d, dt);
      else if (plantEaters.includes(d.species)) {
        this.react(d, town, threats);
        this.act(d, dt, town);
      } else this.prowl(d, dt, town);
    }
    this.spread();
    // Its gait, kept here for every device to draw (docs/object-model-design.md): the metres it
    // walked this step counted in walking strides whatever its stride now (a T. rex's lengthens as
    // it runs), so its legs keep their place as it speeds up. It starts over every 8 strides.
    this.dinos.forEach((d, i) => {
      const model = dinoModel(d.species);
      // Count shorter steps before wrapping. Scaling afterward skipped a third of a stride at the seam.
      const metres = (d.distance - walked[i]) / (d.young ? youngSize : 1);
      d.distance = walked[i] + gaitAdvance(model, d.speed, metres);
      d.distance = ((d.distance % (8 * model.stride)) + 8 * model.stride) % (8 * model.stride);
    });
  }

  /**
   * Two on the ground closer than their sizes allow are each pushed half the overlap apart: but
   * not through a fence, into water or into a building, and not one that's holding someone or
   * asleep (the other moves the whole way).
   */
  private spread() {
    const ground = this.dinos.filter((d) => d.species !== 'ptero' && d.species !== 'mosa' && !d.kill);
    for (let i = 0; i < ground.length; i++)
      for (let j = i + 1; j < ground.length; j++) {
        const a = ground[i],
          b = ground[j];
        const dx = b.x - a.x,
          dz = b.z - a.z;
        const reach = Dinosaurs.size(a).radius + Dinosaurs.size(b).radius;
        if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
        const l = Math.hypot(dx, dz);
        if (l >= reach) continue;
        // Exactly on top of each other: apart along a way of their own.
        const nx = l > 1e-3 ? dx / l : Math.cos(i + j),
          nz = l > 1e-3 ? dz / l : Math.sin(i + j);
        const fixed = (d: Dino) => d.state === 'asleep' || !!d.holding;
        const fa = fixed(a),
          fb = fixed(b);
        if (fa && fb) continue;
        const push = Math.min(reach - l, 2);
        this.shove(a, -nx * push * (fb ? 1 : fa ? 0 : 0.5), -nz * push * (fb ? 1 : fa ? 0 : 0.5));
        this.shove(b, nx * push * (fa ? 1 : fb ? 0 : 0.5), nz * push * (fa ? 1 : fb ? 0 : 0.5));
      }
  }

  /** Moves `d` by (dx, dz) if it can stand there: on dry land, its side of any fence, clear of buildings. */
  private shove(d: Dino, dx: number, dz: number) {
    if (!dx && !dz) return;
    const x = d.x + dx,
      z = d.z + dz;
    const { radius, height } = Dinosaurs.size(d);
    if (!this.dry(x, z) || (this.fenced && this.penned(x, z) !== this.penned(d.x, d.z))) return;
    if (this.world.solid(x, z, radius, d.y + 0.2, d.y + Math.min(3, height))) return;
    d.x = x;
    d.z = z;
    d.y = this.world.ground(x, z, d.y + 3).y;
  }

  /** Counts down how long the pteranodons leave each player on the island alone. */
  private settle(dt: number, town: Town) {
    const [from, to] = predatorRules.ptero.first;
    for (const p of town.players) {
      if (Math.hypot(p.x - this.plan.wake.x, p.z - this.plan.wake.z) > this.plan.wake.radius) continue;
      const left = this.quiet.get(p.id);
      this.quiet.set(p.id, left === undefined ? from + this.rand() * (to - from) : left - dt);
    }
  }

  /** Walking back into its pen, through the gate. */
  private homeward(d: Dino, dt: number) {
    const to = d.lured!;
    if (Math.hypot(to.x - d.x, to.z - d.z) < 3 || !this.move(d, dt, to, dinoRules.species[d.species].run * (d.hurry ? 1 : 0.6))) {
      d.hurry = false;
      d.lured = null;
      // Back in its pen it has none; one with no paddock (Bald Hill's) keeps the home it walked to.
      d.home = this.park.paddocks[d.paddock] ? null : (d.home ?? { x: to.x, z: to.z });
      d.calm = 8;
      this.enter(d, 'graze', 6);
    }
  }

  private prowl(d: Dino, dt: number, town: Town) {
    if (d.species === 'rex') rexStep(this, d, dt, town);
    else if (d.species === 'raptor') raptorStep(this, d, dt, town);
    else if (d.species === 'ptero') pteroStep(this, d, dt, town);
    else if (d.species === 'compy') compyStep(this, d, dt, town);
    else if (d.species === 'mosa') mosaStep(this, d, dt, town);
    else wander(this, d, dt, dinoRules.species[d.species].walk);
  }

  /** A horn or a gunshot near (x, z): raptors and compys within 30 m run off. */
  scare(x: number, z: number) {
    for (const d of this.dinos) {
      if ((d.species !== 'raptor' && d.species !== 'compy') || d.state === 'asleep' || d.holding || Math.hypot(d.x - x, d.z - z) > 30) continue;
      d.foe = { x, z };
      d.calm = 5;
      this.enter(d, 'flee', 3);
      if (d.species === 'raptor') scatter(this, d);
    }
  }

  /** Where a player held by dinosaur `id` hangs: in a T. rex's jaws, under a pteranodon. */
  grip(id: number) {
    const d = this.dinos.find((q) => q.id === id);
    if (!d || d.state === 'asleep') return null;
    const f = forward(d.yaw);
    const ahead = d.species === 'rex' ? 5.6 : d.species === 'mosa' ? 6.5 : 0;
    const up = d.species === 'rex' ? 3.1 : d.species === 'ptero' ? -1.9 : d.species === 'mosa' ? 0.8 : 0;
    return { x: d.x + f.x * ahead, y: d.y + up, z: d.z + f.z * ahead, yaw: d.yaw + Math.PI / 2 };
  }

  /** Notices who and what is near, from its quieter states. */
  private react(d: Dino, town: Town, threats: Point[]) {
    if (d.state !== 'graze' && d.state !== 'walk' && d.state !== 'watch') return;
    const near = (p: Point) => Math.hypot(p.x - d.x, p.z - d.z);
    if (d.species === 'parasaur' && d.calm <= 0 && threats.some((t) => near(t) < dinoRules.honk)) {
      this.enter(d, 'call', 2);
      d.calm = 10;
      this.calls.push({ id: d.id, species: d.species, what: 'honk', x: d.x, z: d.z });
      return;
    }
    if (d.species === 'trike' && d.calm <= 0) {
      const p = town.players.find((p) => !p.hidden && near(p) < dinoRules.charge.from && inReach(p, d.y, dinoRules.charge.up));
      if (p) {
        this.enter(d, 'warn', dinoRules.charge.warn);
        d.foe = { x: p.x, z: p.z };
        this.calls.push({ id: d.id, species: d.species, what: 'stamp', x: d.x, z: d.z });
      }
      return;
    }
    if (d.species === 'stego' && d.calm <= 0) {
      if (town.players.some((p) => this.behind(d, p))) {
        this.enter(d, 'swing', dinoRules.swing.time);
        this.calls.push({ id: d.id, species: d.species, what: 'swish', x: d.x, z: d.z });
      }
      return;
    }
    if (d.species === 'brachio' && d.state !== 'watch' && this.held(d)) {
      const fence = this.park.fences[d.paddock];
      const p = town.players.find(
        (p) => p.foot && !p.hidden && near(p) < dinoRules.curious.near && fence.some((s) => closestOnSegment(p.x, p.z, s.a, s.b).distance < dinoRules.curious.fence),
      );
      if (p) {
        d.foe = { x: p.x, z: p.z };
        d.target = this.inward(d.paddock, p, Dinosaurs.size(d).radius + 2);
        if (Math.hypot(d.target.x - d.x, d.target.z - d.z) > 3) {
          if (d.state !== 'walk') this.enter(d, 'walk', 60);
        } else this.enter(d, 'watch', 6);
      }
    }
  }

  private behind(d: Dino, p: TownPlayer) {
    if (p.hidden || !inReach(p, d.y, dinoRules.swing.up)) return false;
    const dx = p.x - d.x,
      dz = p.z - d.z;
    const l = Math.hypot(dx, dz);
    const f = forward(d.yaw);
    // Within 60° either side of straight back, out to the swing's reach past its tail.
    return l < Dinosaurs.size(d).length / 2 + dinoRules.swing.from && -(dx * f.x + dz * f.z) / (l || 1) > 0.5;
  }

  private act(d: Dino, dt: number, town: Town) {
    const rules = dinoRules.species[d.species];
    switch (d.state) {
      case 'graze':
        if (d.timer <= 0) {
          d.target = this.held(d) ? this.spot(d.paddock, Dinosaurs.size(d).radius + 3) : this.roam(d);
          this.enter(d, 'walk', 40);
        }
        return;
      case 'walk': {
        const to = d.target;
        const there = !to || Math.hypot(to.x - d.x, to.z - d.z) < 2;
        if (there || d.timer <= 0 || !this.move(d, dt, to!, rules.walk)) this.enter(d, d.foe && d.species === 'brachio' ? 'watch' : 'graze', 4 + this.rand() * 8);
        return;
      }
      case 'watch':
        if (d.foe) d.yaw = turnToward(d.yaw, yawTo(d.foe.x - d.x, d.foe.z - d.z), rules.turn * dt);
        if (d.timer <= 0) {
          d.foe = null;
          this.enter(d, 'graze', 3);
        }
        return;
      case 'warn': {
        const p = this.nearestReal(d, town, dinoRules.charge.from + 6);
        if (p) d.foe = { x: p.x, z: p.z };
        if (d.foe) d.yaw = turnToward(d.yaw, yawTo(d.foe.x - d.x, d.foe.z - d.z), rules.turn * dt * 2);
        if (d.timer <= 0) {
          if (p) this.enter(d, 'charge', dinoRules.charge.time);
          else this.enter(d, 'graze', 4);
        }
        return;
      }
      case 'charge': {
        const p = this.nearestReal(d, town, 60);
        if (p) d.foe = { x: p.x, z: p.z };
        const f = forward(d.yaw);
        const reach = Dinosaurs.size(d).length / 2;
        const nose = { x: d.x + f.x * reach * 0.8, z: d.z + f.z * reach * 0.8 };
        const hit = town.players.find((p) => !p.hidden && this.reachable(d, p) && inReach(p, d.y, dinoRules.charge.up) && Math.hypot(p.x - nose.x, p.z - nose.z) < (p.vehicle ? 4 : 2.5));
        if (hit && !d.struck) {
          d.struck = true;
          this.strike(hit, d, dinoRules.charge.damage, dinoRules.charge.car);
          d.calm = 6;
          this.enter(d, 'flee', 3);
          d.foe = { x: hit.x, z: hit.z };
          return;
        }
        if (d.timer <= 0 || !d.foe || !this.move(d, dt, d.foe, rules.run)) {
          d.calm = 4;
          this.enter(d, 'graze', 3);
        }
        return;
      }
      case 'swing':
        if (!d.struck && d.since >= dinoRules.swing.at) {
          d.struck = true;
          for (const p of town.players) if (this.behind(d, p) && this.reachable(d, p)) this.strike(p, d, dinoRules.swing.damage, dinoRules.swing.car);
        }
        if (d.timer <= 0) {
          d.calm = 2;
          this.enter(d, 'graze', 3);
        }
        return;
      case 'flee': {
        const from = d.foe ?? d;
        const dx = d.x - from.x,
          dz = d.z - from.z;
        const l = Math.hypot(dx, dz) || 1;
        const away = { x: d.x + (dx / l) * 20, z: d.z + (dz / l) * 20 };
        const to = this.held(d) ? this.inward(d.paddock, away, Dinosaurs.size(d).radius + 2) : away;
        this.move(d, dt, to, rules.run);
        if (d.timer <= 0) {
          d.foe = null;
          this.enter(d, 'graze', 4);
        }
        return;
      }
      case 'eat':
      case 'call':
        if (d.timer <= 0) this.enter(d, 'graze', 4);
        return;
      default:
        return;
    }
  }

  private nearestReal(d: Dino, town: Town, range: number) {
    let best: TownPlayer | null = null,
      distance = range;
    for (const p of town.players) {
      if (p.hidden || !inReach(p, d.y, dinoRules.charge.up)) continue;
      const k = Math.hypot(p.x - d.x, p.z - d.z);
      if (k < distance) {
        best = p;
        distance = k;
      }
    }
    return best;
  }

  /** A brachiosaurus within reach of someone at (x, z) to feed, the nearest. */
  feedable(x: number, z: number) {
    let best: Dino | undefined,
      distance = dinoRules.feedReach;
    for (const d of this.dinos) {
      if (d.species !== 'brachio' || d.state === 'asleep' || d.state === 'eat') continue;
      const k = Math.hypot(d.x - x, d.z - z);
      if (k <= distance) {
        best = d;
        distance = k;
      }
    }
    return best;
  }

  /** Someone at `by` feeds brachiosaurus `id`: it brings its head down to them. */
  feed(id: number, by: Point) {
    const d = this.dinos.find((q) => q.id === id);
    if (!d || d.species !== 'brachio' || d.state === 'asleep' || d.state === 'eat' || Math.hypot(d.x - by.x, d.z - by.z) > dinoRules.feedReach) return false;
    d.yaw = yawTo(by.x - d.x, by.z - d.z);
    this.enter(d, 'eat', 5);
    this.calls.push({ id: d.id, species: d.species, what: 'grunt', x: d.x, z: d.z });
    return true;
  }

  /** A hit takes its toll: enough puts it to sleep (from the park Apache, for good), and less annoys it. */
  hit(d: Dino, damage: number, push: { x: number; z: number }, weapon?: HitWeapon) {
    if (d.state === 'asleep' || damage <= 0) return;
    d.stamina -= damage;
    if (d.species === 'ptero') this.shoo(d, push);
    if (d.stamina <= 0) {
      d.stamina = 0;
      d.foe = null;
      d.target = null;
      // (Whoever it holds is let go on its next step.)
      this.enter(d, 'asleep', weapon === 'gunship' ? dinoRules.down : dinoRules.sleep);
      return;
    }
    if (!plantEaters.includes(d.species)) {
      // A predator comes after whoever hurt it; the small ones and the flyer back off.
      const l = Math.hypot(push.x, push.z);
      d.foe = l > 0 ? { x: d.x - (push.x / l) * 10, z: d.z - (push.z / l) * 10 } : { x: d.x, z: d.z + 10 };
      d.calm = 0;
      if (d.species === 'raptor') scatter(this, d);
      if (d.species === 'raptor' || d.species === 'compy') this.enter(d, 'flee', 1.5);
      else if (d.species === 'ptero') {
        this.enter(d, 'flee', predatorRules.ptero.flee);
        d.calm = predatorRules.ptero.scared;
      }
      return;
    }
    // Where it came from, so it can face or flee it.
    const l = Math.hypot(push.x, push.z);
    d.foe = l > 0 ? { x: d.x - (push.x / l) * 10, z: d.z - (push.z / l) * 10 } : { x: d.x, z: d.z + 10 };
    if (d.species === 'trike') {
      if (d.state !== 'charge') this.enter(d, 'warn', 0.4);
    } else if (d.species === 'stego') {
      if (d.state !== 'swing') this.enter(d, 'swing', dinoRules.swing.time);
    } else {
      if (d.species === 'parasaur') this.calls.push({ id: d.id, species: d.species, what: 'honk', x: d.x, z: d.z });
      else this.calls.push({ id: d.id, species: d.species, what: 'bellow', x: d.x, z: d.z });
      if (d.state !== 'flee') this.enter(d, 'flee', 5);
    }
  }

  /** A hit pteranodon is scared off: it, and any other, leaves the one it was after alone. */
  private shoo(d: Dino, push: { x: number; z: number }) {
    const { scared } = predatorRules.ptero;
    if (d.prey && (d.state === 'circle' || d.state === 'dive' || d.state === 'carry')) this.quiet.set(d.prey, Math.max(scared, this.quiet.get(d.prey) ?? 0));
    d.calm = scared;
    d.foe = { x: d.x - push.x, z: d.z - push.z };
  }

  /** What shots and swings can hit: a few rounds along each body. */
  targets(x: number, z: number, range: number): Target[] {
    const out: Target[] = [];
    for (const d of this.dinos) {
      const { radius, length, height } = Dinosaurs.size(d);
      if (Math.hypot(d.x - x, d.z - z) > range + length / 2) continue;
      const f = forward(d.yaw);
      const lying = d.state === 'asleep';
      // Along the body from the front, and the brachiosaurus' neck held high.
      type Part = [along: number, r: number, y0: number, y1: number];
      const body: Part[] = [
        [length * 0.2, radius * 0.8, 0, height * 0.8],
        [0, radius, 0, height * (d.species === 'brachio' ? 0.55 : 0.8)],
        [-length * 0.18, radius * 0.8, 0, height * 0.7],
      ];
      if (d.species === 'brachio') body.push([length * 0.34, radius * 0.45, height * 0.5, height]);
      // A pteranodon in the air: its whole wingspan counts.
      const parts: Part[] = d.species === 'ptero' && !lying ? [[0, 2.2, -0.5, 2.4]] : body;
      for (const [along, r, y0, y1] of parts)
        out.push({
          kind: 'animal',
          x: d.x + f.x * along,
          z: d.z + f.z * along,
          y0: d.y + (lying ? 0 : y0),
          y1: d.y + (lying ? height * 0.35 : y1),
          radius: r,
          ref: { on: this.name, id: d.id },
          hit: (damage: number, push: { x: number; z: number }, _point: V3, _melee: boolean, weapon?: HitWeapon) => this.hit(d, weapon === 'web' ? 60 : damage, push, weapon),
        });
    }
    return out;
  }

  /** Their bodies, for vehicles and people to bump into: a brachiosaurus only at its legs. */
  obstacles(x: number, z: number, radius: number): KinematicBox[] {
    const out: KinematicBox[] = [];
    for (const d of this.dinos) {
      const size = Dinosaurs.size(d);
      if (Math.hypot(d.x - x, d.z - z) > radius + size.length / 2) continue;
      const f = forward(d.yaw);
      const k = d.young ? youngSize : 1;
      const lying = d.state === 'asleep';
      const at = (along: number, across: number, r: number, top: number) => ({
        x: d.x + f.x * along - f.z * across,
        z: d.z + f.z * along + f.x * across,
        radius: r,
        y0: d.y,
        y1: d.y + top,
      });
      const circles =
        d.species === 'brachio' && !lying
          ? [-1, 1].flatMap((s) => [at(2.3 * k, s * 1.35 * k, 0.65 * k, 4.5 * k), at(-2 * k, s * 1.35 * k, 0.65 * k, 4.5 * k)])
          : [-0.22, 0, 0.18].map((t) => at(size.length * t, 0, size.radius * 0.85, lying ? size.height * 0.3 : size.height * 0.65));
      out.push({ circles, velocity: new V3(f.x * d.speed, 0, f.z * d.speed) });
    }
    return out;
  }
}
