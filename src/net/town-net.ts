import { isPlayDino, validMove, type DinoAction, type DinoTown } from '../gameplay/play-dino.ts';
// The shared town on the wire: the snapshots the server sends each player of the NPCs near
// them, blending between snapshots for smooth drawing, and the events a device sends about
// what its player did to the town. Shared by the browser and the server: no runtime imports
// and only erasable TypeScript, so Node runs it as is. See specs/31-multiplayer.md#one-town-for-everyone.

import type { ObjectEvent } from './objects';
import type { RunnerId } from '../gameplay/dipsea';

export const townNetRules = {
  /** Snapshots per second. */
  rate: 10,
  /** Seconds behind the newest snapshot that the town is drawn. */
  delay: 0.15,
  /** Meters between two snapshots beyond which something jumps instead of sliding. */
  jump: 50,
  /** Seconds missing from the snapshots before something leaves. */
  gone: 1,
  /** How far from a player NPCs are sent to them, m. */
  ranges: { cars: 900, people: 420, wild: 600 },
  /** Events about an NPC farther than this from the sender's last pose are dropped, m. */
  reach: 30,
  /** Except a shot's or a blast's hit, which counts as far as anything is sent to them, m. */
  sight: 950,
  /** How far from the point a hit reports to look for what it hit: past the widest blast, m. */
  splash: 20,
  /** No vehicle goes faster than this, m/s. */
  topSpeed: 120,
  /** Seconds a hit this device predicted stands before the server's word replaces it. */
  predict: 0.6,
};

/** Bench visit phases, by index. */
export const benchPhases = ['go', 'sit', 'back'] as const;

/** What every kind's things carry on the wire: number, position, heading and speed. */
export interface EntityNet {
  i: number;
  x: number;
  y: number;
  z: number;
  h: number;
  v: number;
}

export interface CarNet {
  i: number;
  /** Style and paint. */
  s: string;
  p: number;
  x: number;
  y: number;
  z: number;
  /** Heading and pitch, radians (pitch left out when level); speed, m/s. */
  h: number;
  pi?: number;
  v: number;
  /** Siren on, shot up, on fire, blown up. */
  sr?: 1;
  ds?: 1;
  fi?: 1;
  bu?: 1;
  /** Driven over by a tank: flattened (specs/39-military-vehicles.md#crushing-things). */
  cr?: 1;
  /** Seconds left webbed over (specs/37-superheroes.md). */
  wb?: number;
  /** Its health, once it's been damaged (full when left out), so a device's own hit counts against the real number. */
  hp?: number;
}

export interface PersonNet {
  i: number;
  x: number;
  y: number;
  z: number;
  h: number;
  v: number;
  /** Look index; a child; the bicycle they ride; an officer in uniform. */
  l: number;
  c?: 1;
  cy?: string;
  o?: 1;
  /** Seconds left held up, running away, and knocked down; the hop off the curb, m. */
  hd?: number;
  pn?: number;
  dn?: number;
  hp?: number;
  /** Seconds left tied up in a web, and their dog's. */
  wb?: number;
  dw?: number;
  /** A bench visit: bench index, seat, phase (index into `benchPhases`). */
  b?: [number, number, number];
  /** Their dog. */
  d?: DogNet;
  /** Where a cyclist's bike fell: x, y, z, heading. */
  f?: [number, number, number, number];
  /** Lying as a rag doll: the pelvis, and the 16 points relative to it. */
  dc?: [number, number, number];
  rd?: number[];
  /** Their walk cycle (0–1). */
  gt?: number;
}

export interface AnimalNet {
  i: number;
  /** Species and the model to draw. */
  sp: string;
  k: string;
  x: number;
  y: number;
  z: number;
  h: number;
  v: number;
  /** State, seconds left in it, and the group's state. */
  st: string;
  t: number;
  g: string;
  /** Its health, where it has one, so a device's own hit counts against the real number. */
  hp?: number;
  /** Its gait phase (0–1). */
  gt?: number;
}

export interface MonsterNet {
  i: number;
  k: string;
  x: number;
  y: number;
  z: number;
  h: number;
  v: number;
  st: string;
  t: number;
  dc?: [number, number, number];
  rd?: number[];
  /** Its health, where it has one, so a device's own hit counts against the real number. */
  hp?: number;
  /** Seconds left with its fists up before a smash, and flinching or staggering from a hit. */
  wu?: number;
  fl?: number;
}

export interface OfficerNet {
  i: number;
  x: number;
  y: number;
  z: number;
  h: number;
  v: number;
  dn?: number;
  /** Seconds left tied up in a web. */
  wb?: number;
  dc?: [number, number, number];
  rd?: number[];
}

export interface PlaneNet {
  x: number;
  y: number;
  z: number;
  h: number;
  pi: number;
  bk: number;
  pr: number;
  /** Going down on fire (1) or blown up and gone (2); flying when left out. */
  st?: 1 | 2;
}

/** A townsperson's dog: x, y, z, heading, speed, look, seconds down, and its gait phase (0–1; left out by older servers). */
export type DogNet = [number, number, number, number, number, number, number, number?];

export interface TownSnapshot {
  pets?: (import('../gameplay/pets').PetFrame & { id: string })[];
  dino?: {
    food: DinoTown['food'];
    effects: DinoTown['effects'];
    fallen: [number, number, number, number][];
  };
  formula?: import('../gameplay/formula').Grid;
  /** The town's own clock, s: the traffic signals cycle by it. */
  t: number;
  cars: CarNet[];
  people: PersonNet[];
  animals: AnimalNet[];
  monsters: MonsterNet[];
  officers: OfficerNet[];
  planes: PlaneNet[];
  /** What things in range did once lately (docs/object-model-design.md): each sent for a while, played once. */
  ev?: ObjectEvent[];
  /** Any other kind's list, under its name (kinds.ts). */
  [kind: string]: unknown;
}

/** The names of a snapshot's lists of things, matched by number: all but the clock, the airplanes and the events. */
const listsOf = (s: TownSnapshot) => Object.keys(s).filter((k) => k !== 'planes' && k !== 'ev' && Array.isArray(s[k]));
const listIn = (s: TownSnapshot, kind: string) => (s[kind] ?? []) as EntityNet[];

export type TownEvent =
  | ({ k: 'dino' } & DinoAction)
  | { k: 'formula'; do: 'join'; paint: number }
  | { k: 'formula'; do: 'start'; fill: boolean }
  | { k: 'formula'; do: 'quit' | 'reset' }
  /** A shot or swing hit an NPC. */
  | { k: 'hit'; on: string; id: number; dmg: number; push: [number, number]; at: [number, number, number]; melee: boolean; w?: string }
  /** My vehicle ran into a person or officer at this velocity. */
  | { k: 'struck'; on: 'person' | 'officer'; id: number; v: [number, number, number] }
  /** My vehicle ran into an NPC car. */
  | { k: 'bump'; id: number }
  | { k: 'crush'; id: number }
  /** A gunshot: people within `r` run. */
  | { k: 'alarm'; x: number; z: number; r: number }
  /** A gun aimed from `o` along `d`: people in front put their hands up. */
  | { k: 'menace'; o: [number, number, number]; d: [number, number, number]; r: number }
  /** Take an NPC car out of traffic: to drive (carjack), or for a chase (a patrol car with its driver). */
  | { k: 'take'; id: number; why: 'carjack' | 'chase' }
  /** A patrol car's siren. */
  | { k: 'siren'; id: number; on: boolean }
  /** Use thing number `id` of what `on` names: feed a brachiosaurus, say (kinds.ts). */
  | { k: 'use'; on: string; id: number }
  /**
   * The Dipsea (specs/60-dipsea.md#together): running it as `as`, `lost` minutes down for winning
   * lately, with black shirt number `shirt`; out of it; "On your left!" to runner number `to` (or,
   * under 0, the player numbered −`to`), maybe too late not to startle; or into the back of one.
   */
  | { k: 'dipsea'; do: 'enter'; as: RunnerId; lost: number; shirt?: number }
  | { k: 'dipsea'; do: 'quit' }
  | { k: 'dipsea'; do: 'call'; to: number; late: boolean }
  | { k: 'dipsea'; do: 'heels'; to: number }
  /** Racing the time trial or rally stage named `id`, whose road is cleared for you (specs/24-activities.md#a-clear-road); null once you're done. */
  | { k: 'course'; id: string | null };

/** The Dipsea's runners, as they're named on the wire. */
const dipseaNames: readonly RunnerId[] = ['winnie', 'gus', 'nora', 'theo', 'lena', 'cole'];

/** An NPC car the server took out of traffic for you: its style, paint and where it was. */
export interface NetTakenCar {
  style: string;
  paint: number;
  x: number;
  y?: number;
  z: number;
  yaw: number;
  speed: number;
}

/** What the town did to one player, from the server. */
export type TownEffect =
  | { k: 'hurt'; n: number }
  | { k: 'tumble'; v: [number, number, number]; m?: 'tuck' | 'flop' }
  | { k: 'offense'; what: 'carjacking' | 'person' | 'police' | 'takedown' | 'wreck' }
  | { k: 'thump'; s: number }
  | { k: 'damage'; n: number }
  | { k: 'shove'; v: [number, number, number] }
  /** In a match, another player hit you for `n` with `w`, shoving you by `push` (m/s). */
  | { k: 'shot'; by: string; n: number; push: [number, number]; w: string }
  /** In the shared town, player `by` hit your chasing cruiser `vid` for `n` points of wear, shoving it by `push` (m/s). */
  | { k: 'cop'; by: string; vid: string; n: number; push: [number, number] }
  /** Another player hit a car of yours you left standing: `n` points of wear and a shove (m/s). */
  | { k: 'wear'; by: string; vid: string; n: number; push: [number, number] }
  /** In co-op, player `by`, standing at `at` (x, z), is helping you up. */
  | { k: 'help'; by: string; at: [number, number] }
  /** A predator's bite for `n` (specs/45-mesozoic-mountain.md#being-attacked). */
  | { k: 'bitten'; by: string; n: number }
  /** Thing number `id` of what `on` names has hold of you; and lets go, throwing you at `v`. */
  | { k: 'grab'; on: string; id: number }
  | { k: 'drop'; v: [number, number, number] };

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const within = (v: unknown, lo: number, hi: number): v is number => finite(v) && v >= lo && v <= hi;
const extent = 50_000;
const id = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 1e9;
/** The name of what a target or holder belongs to (a kind's `on`); the server ignores ones it hasn't got. */
const thingName = (v: unknown): v is string => typeof v === 'string' && /^[a-z]{1,16}$/.test(v);
const triple = (v: unknown, lo: number, hi: number): v is [number, number, number] =>
  Array.isArray(v) && v.length === 3 && v.every((n) => within(n, lo, hi));

/** The event in `v` with only its known fields, or null if it isn't one. */
export function parseTownEvent(v: unknown): TownEvent | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const top = townNetRules.topSpeed;
  switch (o.k) {
    case 'formula':
      if (o.do === 'join' && within(o.paint, 0, 5) && Number.isInteger(o.paint)) return { k: 'formula', do: 'join', paint: o.paint };
      if (o.do === 'start' && typeof o.fill === 'boolean') return { k: 'formula', do: 'start', fill: o.fill };
      return o.do === 'quit' || o.do === 'reset' ? { k: 'formula', do: o.do } : null;
    case 'hit': {
      if (!thingName(o.on) || !id(o.id) || !within(o.dmg, 0, 10_000) || typeof o.melee !== 'boolean') return null;
      const push = o.push;
      if (!Array.isArray(push) || push.length !== 2 || !push.every((n) => within(n, -top, top))) return null;
      if (!triple(o.at, -extent, extent)) return null;
      if (o.w !== undefined && (typeof o.w !== 'string' || o.w.length > 16)) return null;
      const e: TownEvent = { k: 'hit', on: o.on, id: o.id, dmg: o.dmg, push: [push[0], push[1]], at: [o.at[0], o.at[1], o.at[2]], melee: o.melee };
      if (o.w !== undefined) e.w = o.w as string;
      return e;
    }
    case 'struck':
      return (o.on === 'person' || o.on === 'officer') && id(o.id) && triple(o.v, -top, top) ? { k: 'struck', on: o.on, id: o.id, v: [o.v[0], o.v[1], o.v[2]] } : null;
    case 'bump':
      return id(o.id) ? { k: 'bump', id: o.id } : null;
    case 'crush':
      return id(o.id) ? { k: 'crush', id: o.id } : null;
    case 'dino':
      return isPlayDino(o.species) &&
        validMove(o.species, o.move) &&
        within(o.x, -extent, extent) &&
        within(o.z, -extent, extent) &&
        within(o.y, -extent, extent) &&
        within(o.yaw, -extent, extent)
        ? { k: 'dino', species: o.species, move: o.move, x: o.x, y: o.y, z: o.z, yaw: o.yaw }
        : null;
    case 'alarm':
      return within(o.x, -extent, extent) && within(o.z, -extent, extent) && within(o.r, 0, 200) ? { k: 'alarm', x: o.x, z: o.z, r: o.r } : null;
    case 'menace':
      return triple(o.o, -extent, extent) && triple(o.d, -1.01, 1.01) && within(o.r, 0, 200) ? { k: 'menace', o: [o.o[0], o.o[1], o.o[2]], d: [o.d[0], o.d[1], o.d[2]], r: o.r } : null;
    case 'take':
      return id(o.id) && (o.why === 'carjack' || o.why === 'chase') ? { k: 'take', id: o.id, why: o.why } : null;
    case 'siren':
      return id(o.id) && typeof o.on === 'boolean' ? { k: 'siren', id: o.id, on: o.on } : null;
    case 'use':
      return thingName(o.on) && id(o.id) ? { k: 'use', on: o.on, id: o.id } : null;
    case 'course':
      return o.id === null || (typeof o.id === 'string' && o.id.length > 0 && o.id.length <= 24) ? { k: 'course', id: o.id } : null;
    case 'dipsea': {
      if (o.do === 'quit') return { k: 'dipsea', do: 'quit' };
      if (o.do === 'enter') {
        const as = dipseaNames.find((n) => n === o.as);
        if (!as || !Number.isInteger(o.lost) || !within(o.lost, 0, 3)) return null;
        if (o.shirt === undefined) return { k: 'dipsea', do: 'enter', as, lost: o.lost };
        return Number.isInteger(o.shirt) && within(o.shirt, 1, 35) ? { k: 'dipsea', do: 'enter', as, lost: o.lost, shirt: o.shirt } : null;
      }
      if (!Number.isInteger(o.to) || !within(o.to, -32, 999)) return null;
      if (o.do === 'call') return typeof o.late === 'boolean' ? { k: 'dipsea', do: 'call', to: o.to, late: o.late } : null;
      return o.do === 'heels' ? { k: 'dipsea', do: 'heels', to: o.to } : null;
    }
    default:
      return null;
  }
}

/** An empty snapshot. */
export function emptySnapshot(): TownSnapshot {
  return { t: 0, cars: [], people: [], animals: [], monsters: [], officers: [], planes: [] };
}

/** Shortest turn from `a` to `b`, radians. */
const turn = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Blends one entity between two snapshots: positions, heading and speed slide; the rest is taken from the newer. */
/** Fields that only grow between snapshots (unless they start over), blended like positions. */
const growing = ['w', 'sn'];
/** Phases (0–1) that wrap round, blended the short way. */
const cycling = ['gt'];

function blendOne<T extends EntityNet>(a: T, b: T, t: number): T {
  if (Math.hypot(b.x - a.x, b.z - a.z) > townNetRules.jump) return b;
  const out = { ...b, x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t), h: a.h + turn(a.h, b.h) * t, v: lerp(a.v, b.v, t) };
  // Cycles (a walk's phase) blend the short way round.
  for (const k of cycling) {
    const ka = (a as Record<string, unknown>)[k],
      kb = (b as Record<string, unknown>)[k];
    if (typeof ka !== 'number' || typeof kb !== 'number') continue;
    let d = kb - ka;
    d -= Math.round(d);
    const g = ka + d * t;
    (out as unknown as Record<string, unknown>)[k] = g - Math.floor(g);
  }
  // Counters that run on (distance walked, seconds in a state) blend too, unless they started over.
  for (const k of growing) {
    const ka = (a as Record<string, unknown>)[k],
      kb = (b as Record<string, unknown>)[k];
    if (typeof ka === 'number' && typeof kb === 'number' && kb >= ka) (out as unknown as Record<string, unknown>)[k] = lerp(ka, kb, t);
  }
  // A townsperson's dog walks between snapshots too, its gait the short way round.
  const da = (a as { d?: DogNet }).d,
    db = (b as { d?: DogNet }).d;
  if (da && db) {
    let gait = (db[7] ?? 0) - (da[7] ?? 0);
    gait -= Math.round(gait);
    const g = (da[7] ?? 0) + gait * t;
    (out as { d?: DogNet }).d = [lerp(da[0], db[0], t), lerp(da[1], db[1], t), lerp(da[2], db[2], t), da[3] + turn(da[3], db[3]) * t, lerp(da[4], db[4], t), db[5], db[6], g - Math.floor(g)];
  }
  return out;
}

// Snapshot order can change. Match once for the pair being displayed,
// keeping the newer list's order and interpolating afresh on every step.
function matchSnapshots(a: TownSnapshot, b: TownSnapshot) {
  const groups = listsOf(b).map(kind => {
    const older = new Map<number, EntityNet>();
    for (const e of listIn(a, kind)) older.set(e.i, e);
    const current = listIn(b, kind);
    return { kind, current, previous: current.map(e => older.get(e.i)) };
  });
  return { a, b, groups };
}

/**
 * The snapshots one device has received, stamped with the server's time, and the town as it
 * stands `delay` seconds behind the newest: each NPC blended between the two snapshots around
 * that moment. NPCs missing from the newer one stay as last seen for `gone` seconds.
 */
export class TownFeed {
  get formula() { return this.list.at(-1)?.s.formula; }
  private list: { time: number; s: TownSnapshot }[] = [];
  /** When each NPC was last in a snapshot, by kind and id. */
  private seen = new Map<string, Map<number, { time: number; last: EntityNet }>>();
  private pair?: ReturnType<typeof matchSnapshots>;
  /** The events in snapshots taken in since last asked (repeats and all: the mirror keeps them once). */
  private heard: ObjectEvent[] = [];

  add(time: number, s: TownSnapshot) {
    if (this.list.length && time <= this.list[this.list.length - 1].time) return;
    this.list.push({ time, s });
    if (s.ev) this.heard.push(...s.ev);
    for (const kind of listsOf(s)) {
      const entities = listIn(s, kind);
      if (!entities.length) continue;
      let seen = this.seen.get(kind);
      if (!seen) this.seen.set(kind, (seen = new Map()));
      for (const e of entities) {
        const entry = seen.get(e.i);
        if (entry) {
          entry.time = time;
          entry.last = e;
        } else seen.set(e.i, { time, last: e });
      }
    }
    // Two seconds of snapshots are plenty to blend.
    while (this.list.length > 2 && this.list[1].time < time - 2) this.list.shift();
    for (const [kind, seen] of this.seen) {
      for (const [id, v] of seen) if (v.time < time - townNetRules.gone - 1) seen.delete(id);
      if (!seen.size) this.seen.delete(kind);
    }
  }

  /** The events in snapshots taken in since last asked. */
  takeEvents() {
    return this.heard.splice(0);
  }

  get newest() {
    return this.list.length ? this.list[this.list.length - 1].time : -Infinity;
  }

  /** The town at server time `now` minus the delay, or null before the first snapshot. */
  at(now: number): TownSnapshot | null {
    if (!this.list.length) return null;
    const time = now - townNetRules.delay;
    let i = this.list.length - 1;
    while (i > 0 && this.list[i - 1].time >= time) i--;
    const b = this.list[i];
    const a = i > 0 ? this.list[i - 1] : b;
    const t = b.time > a.time ? Math.max(0, Math.min(1, (time - a.time) / (b.time - a.time))) : 1;
    const out = emptySnapshot();
    if (b.s.dino) out.dino = b.s.dino;
    if (b.s.pets) out.pets = b.s.pets.map(p => {
      const prev = a.s.pets?.find(q => q.id === p.id && q.kind === p.kind);
      if (!prev || Math.hypot(p.x-prev.x,p.z-prev.z)>5) return p;
      return { ...p, x: lerp(prev.x,p.x,t), y: lerp(prev.y,p.y,t), z: lerp(prev.z,p.z,t), distance: lerp(prev.distance,p.distance,t) };
    });
    out.t = lerp(a.s.t, b.s.t, t);
    if (this.pair?.a !== a.s || this.pair.b !== b.s) this.pair = matchSnapshots(a.s, b.s);
    for (const { kind, current, previous } of this.pair.groups) {
      const list: EntityNet[] = [];
      out[kind] = list;
      for (let j = 0; j < current.length; j++) {
        const e = current[j], before = previous[j];
        list.push(before ? blendOne(before, e, t) : e);
      }
      // Snapshot times strictly increase. An ID last seen at b.time
      // is already present, and a later sighting belongs to the future.
      const seen = this.seen.get(kind);
      if (!seen) continue;
      for (const v of seen.values()) {
        if (v.time < b.time && b.time - v.time <= townNetRules.gone && time - v.time <= townNetRules.gone) list.push(v.last);
      }
    }
    // Airplanes keep their order: blend by index.
    out.planes = b.s.planes.map((p, k) => {
      const q = a.s.planes[k];
      return q ? { ...p, x: lerp(q.x, p.x, t), y: lerp(q.y, p.y, t), z: lerp(q.z, p.z, t), h: q.h + turn(q.h, p.h) * t, pi: lerp(q.pi, p.pi, t), bk: lerp(q.bk, p.bk, t) } : p;
    });
    return out;
  }
}
