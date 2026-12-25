// What a device sends besides its pose, kept inside the server's limits: the town events its
// player sets off, batched and merged, and the effects others should see and hear (shots,
// rockets in flight, blasts, horns, the police chasing you), carried with each pose. Shared by
// the browser and the server: no runtime imports but .ts ones, and only erasable TypeScript.
// See specs/31-multiplayer.md#staying-within-the-limit and #what-everyone-sees-and-hears.
import { parsePose, type NetPose, type RidePose } from './presence.ts';
import type { TownEvent } from './town-net.ts';

export const outboxRules = {
  /** Town events in one batch; the rest wait for the next. */
  batch: 20,
  /** Seconds between aims sent (a held-up person stays held for 3 s). */
  aimEvery: 0.25,
  /** Alarms within this of each other in one batch merge, m. */
  alarmMerge: 30,
  /** Alarms in one batch. */
  alarms: 4,
  /** Shots of one weapon in one update, the newest. */
  perWeapon: 4,
  /** Effects in one update. */
  fx: 24,
  /** Rockets in flight in one update. */
  rockets: 12,
  /** Police cars chasing you in one update. */
  escorts: 4,
  /** Hits on what other players' devices run, in one update; the rest wait for the next. */
  hits: 16,
  /** Effects the server holds for one player between relays. */
  held: 48,
  /** An update must stay under this, bytes (the server's limit is 4096). */
  maxBytes: 3900,
  /** Seconds a rocket missing from updates is still drawn. */
  rocketGone: 0.3,
};

type Triple = [number, number, number];

/** Weapons whose shots are sent: the rest (a bat, webs, Brooding Benevolent Billionaire's lines) are drawn from the pose. */
export const fxWeapons = ['pistol', 'shotgun', 'rifle', 'rpg', 'guns', 'rockets', 'lmg', 'chaingun', 'cannon', 'vulcan', 'sidewinder', 'blaster'] as const;
export type FxWeapon = (typeof fxWeapons)[number];
const hitKinds = ['world', 'person', 'dog', 'car', 'vehicle', 'animal', 'monster', 'officer', 'player'] as const;

export type NetFx =
  /** A shot: its weapon, from the muzzle to where it ended, and what it hit. */
  | { k: 'shot'; w: FxWeapon; f: Triple; t: Triple; h?: string }
  /** A blast; `big`, a vehicle blowing up; `sh`, a tank shell. */
  | { k: 'blast'; at: Triple; big?: 1; sh?: 1 }
  /** The horn, or (`bell`) a bicycle's bell, where the player is. */
  | { k: 'honk'; bell?: 1 }
  /** A swing of the bat, a punch, or a claw's swipe or jab: which hand, and where it landed if it hit. */
  | { k: 'swing'; m: SwingMove; h?: 'l' | 'r'; at?: Triple }
  /** A new dent in the vehicle you drive: where and which way, in its model frame, and how deep. */
  | { k: 'dent'; p: Triple; n: Triple; d: number }
  /** A crash a vehicle of yours had: where, how hard (m/s), and its choice (0–1) of recordings and delays. */
  | { k: 'crash'; at: Triple; i: number; c: number };

export const swingMoves = ['bat', 'punch', 'swipe', 'jab'] as const;
export type SwingMove = (typeof swingMoves)[number];

/** A rocket in flight: where it is and its velocity, then 1 if it's a guided missile, drawn larger with its smoke. */
export type NetRocket = [number, number, number, number, number, number, 1?];

const r2 = (v: number) => Math.round(v * 100) / 100;
const triple = (p: { x: number; y: number; z: number }): Triple => [r2(p.x), r2(p.y), r2(p.z)];
const netRocket = (r: [number, number, number, number, number, number], missile?: boolean): NetRocket => (missile ? [...r, 1] : r);

/**
 * Town events waiting to go out with the next pose. Aims are sent four times a second, the
 * newest; alarms close together merge into one; everything else keeps its order.
 */
export class TownOutbox {
  private queue: TownEvent[] = [];
  private aim: TownEvent | null = null;
  private aimSent = -Infinity;

  push(e: TownEvent) {
    if (e.k === 'menace') {
      this.aim = e;
      return;
    }
    if (e.k === 'alarm') {
      const near = this.queue.find((q): q is Extract<TownEvent, { k: 'alarm' }> => q.k === 'alarm' && Math.hypot(q.x - e.x, q.z - e.z) <= outboxRules.alarmMerge);
      if (near) {
        Object.assign(near, { x: e.x, z: e.z, r: Math.max(near.r, e.r) });
        return;
      }
      if (this.queue.filter((q) => q.k === 'alarm').length >= outboxRules.alarms) return;
    }
    this.queue.push(e);
  }

  /** The next batch to send at `now`, at most `batch` events. */
  flush(now: number): TownEvent[] {
    const out = this.queue.splice(0, outboxRules.batch);
    // Under the server's limit (it closes the socket past it): what doesn't fit waits its turn.
    while (out.length > 1 && JSON.stringify({ t: 'town', list: out }).length >= outboxRules.maxBytes) this.queue.unshift(out.pop()!);
    if (this.aim && now - this.aimSent >= outboxRules.aimEvery - 1e-9 && out.length < outboxRules.batch) {
      out.push(this.aim);
      this.aim = null;
      this.aimSent = now;
    }
    return out;
  }

  clear() {
    this.queue = [];
    this.aim = null;
  }
}

/** Effects since the last pose: the newest shots of each weapon, every blast and horn. */
export class FxOutbox {
  private list: NetFx[] = [];

  /** Kept short if no pose goes out for a while. */
  private add(f: NetFx) {
    this.list.push(f);
    if (this.list.length > outboxRules.held * 4) this.list.splice(0, this.list.length - outboxRules.held * 4);
  }

  shot(s: { weapon: string; from: { x: number; y: number; z: number }; to: { x: number; y: number; z: number }; hit: string | null }) {
    if (!(fxWeapons as readonly string[]).includes(s.weapon)) return;
    this.add({ k: 'shot', w: s.weapon as FxWeapon, f: triple(s.from), t: triple(s.to), ...(s.hit ? { h: s.hit } : {}) });
  }

  /** A blast set off here. `remote` ones came from the server's snapshots, which everyone has. */
  blast(b: { at: { x: number; y: number; z: number }; big?: boolean; shell?: boolean; remote?: boolean }) {
    if (b.remote) return;
    this.add({ k: 'blast', at: triple(b.at), ...(b.big ? { big: 1 as const } : {}), ...(b.shell ? { sh: 1 as const } : {}) });
  }

  honk(bell: boolean) {
    this.add(bell ? { k: 'honk', bell: 1 } : { k: 'honk' });
  }

  /** A new dent in the vehicle you drive, in its model frame. */
  dent(d: { point: Triple; normal: Triple; depth: number }) {
    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    this.add({ k: 'dent', p: [r3(d.point[0]), r3(d.point[1]), r3(d.point[2])], n: [r3(d.normal[0]), r3(d.normal[1]), r3(d.normal[2])], d: r3(d.depth) });
  }

  /** A crash a vehicle of yours had, for others to hear as you do. */
  crash(k: { at: { x: number; y: number; z: number }; impact: number; choice: number }) {
    this.add({ k: 'crash', at: triple(k.at), i: Math.round(Math.min(100, k.impact) * 10) / 10, c: Math.round(k.choice * 10000) / 10000 });
  }

  /** A swing of the bat, a punch or a claw, and where it landed if it hit something. */
  swing(s: { move: SwingMove; hand?: 'left' | 'right'; at?: { x: number; y: number; z: number } }) {
    this.add({ k: 'swing', m: s.move, ...(s.hand ? { h: s.hand === 'left' ? ('l' as const) : ('r' as const) } : {}), ...(s.at ? { at: triple(s.at) } : {}) });
  }

  /** What to send with this pose, and the outbox empties. */
  take(): NetFx[] {
    const list = this.list;
    this.list = [];
    // The newest shots of each weapon.
    const count = new Map<string, number>();
    const keep = new Array<boolean>(list.length).fill(true);
    for (let i = list.length - 1; i >= 0; i--) {
      const f = list[i];
      if (f.k !== 'shot') continue;
      const n = (count.get(f.w) ?? 0) + 1;
      count.set(f.w, n);
      if (n > outboxRules.perWeapon) keep[i] = false;
    }
    const kept = list.filter((_, i) => keep[i]);
    // Over the cap, the oldest shots go first; blasts, horns, swings and dents stay.
    while (kept.length > outboxRules.fx) {
      const i = kept.findIndex((f) => f.k === 'shot');
      kept.splice(i >= 0 ? i : 0, 1);
    }
    return kept;
  }
}

/** A pose message's extras: effects, rockets in flight and police cars chasing. */
/** One of the park's cast with you: who (0 Dr. Vance, 1 Officer Brooks, 2 Jamie), where, heading, speed, and a gun's aim and recoil. */
export interface CastMember {
  w: 0 | 1 | 2;
  x: number;
  y: number;
  z: number;
  h: number;
  v: number;
  ap?: number;
  rc?: number;
}

/** The park's cast with you (src/gameplay/park-cast.ts), and Officer Brooks' latest darts: from, to, hit (1), and their count. */
export interface NetCast {
  c: CastMember[];
  d?: [number, number, number, number, number, number, 0 | 1, number][];
}

/**
 * A hit on something of player `to`'s, which their device runs: `on` them in a match (with
 * weapon `w`), on their chasing cruiser `vid`, or on a car of their own they left standing
 * (`vid` as their device names it); `n` points, shoving it by `push` (m/s). Sent inside the
 * pose; the server checks each and passes it on to `to` alone.
 */
export type NetHit =
  | { to: string; on: 'player'; n: number; push: [number, number]; w: string }
  | { to: string; on: 'cruiser' | 'vehicle'; vid: string; n: number; push: [number, number] };

/** The hits in `v` with only their known fields, or null if it isn't a short list of them. */
export function parseHits(v: unknown): NetHit[] | null {
  if (!Array.isArray(v) || v.length > outboxRules.hits) return null;
  const out: NetHit[] = [];
  for (const o of v as Record<string, unknown>[]) {
    if (typeof o !== 'object' || o === null) return null;
    const push = o.push;
    if (typeof o.to !== 'string' || o.to.length > 16 || (o.on !== 'player' && o.on !== 'cruiser' && o.on !== 'vehicle')) return null;
    if (!within(o.n, 0, 1000) || o.n === 0) return null;
    if (!Array.isArray(push) || push.length !== 2 || !push.every((n) => within(n, -50, 50))) return null;
    if (o.on === 'player') {
      if (typeof o.w !== 'string' || o.w.length > 16) return null;
      out.push({ to: o.to, on: 'player', n: o.n as number, push: [push[0], push[1]], w: o.w });
      continue;
    }
    if (typeof o.vid !== 'string' || !/^[A-Za-z0-9-]{1,32}$/.test(o.vid)) return null;
    out.push({ to: o.to, on: o.on, vid: o.vid, n: o.n as number, push: [push[0], push[1]] });
  }
  return out;
}

export interface PoseExtras {
  fx?: NetFx[];
  rk?: NetRocket[];
  es?: RidePose[];
  cs?: NetCast;
}

/** The cast in `v`, or null if it doesn't look right. */
export function parseCast(v: unknown): NetCast | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as { c?: unknown; d?: unknown };
  const num = (n: unknown, max = 1e5) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= max;
  if (!Array.isArray(o.c) || o.c.length > 3) return null;
  const c: CastMember[] = [];
  for (const m of o.c as Record<string, unknown>[]) {
    if (!m || (m.w !== 0 && m.w !== 1 && m.w !== 2) || ![m.x, m.y, m.z, m.h, m.v].every((n) => num(n))) return null;
    if ((m.ap !== undefined && !num(m.ap, 4)) || (m.rc !== undefined && !num(m.rc, 1))) return null;
    c.push({ w: m.w, x: m.x as number, y: m.y as number, z: m.z as number, h: m.h as number, v: m.v as number, ...(m.ap !== undefined ? { ap: m.ap as number } : {}), ...(m.rc !== undefined ? { rc: m.rc as number } : {}) });
  }
  if (o.d === undefined) return { c };
  if (!Array.isArray(o.d) || o.d.length > 4) return null;
  const d: NonNullable<NetCast['d']> = [];
  for (const s of o.d) {
    if (!Array.isArray(s) || s.length !== 8 || !s.slice(0, 6).every((n) => num(n)) || (s[6] !== 0 && s[6] !== 1) || !Number.isInteger(s[7])) return null;
    d.push([s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7]]);
  }
  return { c, d };
}

/**
 * The pose with what goes with it, cut to fit under the server's limit: shots first, then
 * rockets, the other effects and chase cars, and hits last (`ht`: the caller keeps those cut).
 */
export function fitPose(
  p: NetPose,
  fx: NetFx[],
  rockets: readonly { position: { x: number; y: number; z: number }; velocity: { x: number; y: number; z: number }; missile?: boolean }[],
  escorts: RidePose[],
  cast?: NetCast,
  hits: readonly NetHit[] = [],
): { p: NetPose; ht?: NetHit[] } & PoseExtras {
  const m: { p: NetPose; ht?: NetHit[] } & PoseExtras = { p };
  if (hits.length) m.ht = hits.slice(0, outboxRules.hits);
  if (cast) m.cs = cast;
  if (fx.length) m.fx = fx.slice();
  if (rockets.length) m.rk = rockets.slice(0, outboxRules.rockets).map((r) => netRocket([...triple(r.position), ...triple(r.velocity)], r.missile));
  if (escorts.length) m.es = escorts.slice(0, outboxRules.escorts);
  const size = () => JSON.stringify({ t: 'pose', ...m }).length;
  while (size() >= outboxRules.maxBytes) {
    const shot = m.fx?.findIndex((f) => f.k === 'shot') ?? -1;
    if (m.fx && shot >= 0) m.fx.splice(shot, 1);
    else if (m.rk?.length) m.rk.pop();
    else if (m.fx?.length) m.fx.shift();
    else if (m.es?.length) m.es.pop();
    else if (m.ht?.length) m.ht.pop();
    else break;
  }
  if (m.ht && !m.ht.length) delete m.ht;
  if (m.fx && !m.fx.length) delete m.fx;
  if (m.rk && !m.rk.length) delete m.rk;
  if (m.es && !m.es.length) delete m.es;
  return m;
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const within = (v: unknown, lo: number, hi: number): v is number => finite(v) && v >= lo && v <= hi;
const extent = 50_000;
const point = (v: unknown): v is Triple => Array.isArray(v) && v.length === 3 && within(v[0], -extent, extent) && within(v[1], -1000, 20_000) && within(v[2], -extent, extent);

/** The effects in `v` with only their known fields, or null if any isn't one. */
export function parseFx(v: unknown): NetFx[] | null {
  if (!Array.isArray(v) || v.length > outboxRules.fx) return null;
  const out: NetFx[] = [];
  for (const o of v as Record<string, unknown>[]) {
    if (typeof o !== 'object' || o === null) return null;
    if (o.k === 'shot') {
      if (!(fxWeapons as readonly unknown[]).includes(o.w) || !point(o.f) || !point(o.t)) return null;
      if (o.h !== undefined && !(hitKinds as readonly unknown[]).includes(o.h)) return null;
      out.push({ k: 'shot', w: o.w as FxWeapon, f: [o.f[0], o.f[1], o.f[2]], t: [o.t[0], o.t[1], o.t[2]], ...(o.h !== undefined ? { h: o.h as string } : {}) });
    } else if (o.k === 'blast') {
      if (!point(o.at) || (o.big !== undefined && o.big !== 1) || (o.sh !== undefined && o.sh !== 1)) return null;
      out.push({ k: 'blast', at: [o.at[0], o.at[1], o.at[2]], ...(o.big ? { big: 1 as const } : {}), ...(o.sh ? { sh: 1 as const } : {}) });
    } else if (o.k === 'honk') {
      if (o.bell !== undefined && o.bell !== 1) return null;
      out.push(o.bell ? { k: 'honk', bell: 1 } : { k: 'honk' });
    } else if (o.k === 'dent') {
      const local = (a: unknown, lim: number): a is Triple => Array.isArray(a) && a.length === 3 && a.every((n) => within(n, -lim, lim));
      if (!local(o.p, 30) || !local(o.n, 1.01) || !within(o.d, 0, 0.3)) return null;
      out.push({ k: 'dent', p: [o.p[0], o.p[1], o.p[2]], n: [o.n[0], o.n[1], o.n[2]], d: o.d as number });
    } else if (o.k === 'crash') {
      if (!point(o.at) || !within(o.i, 0, 100) || !within(o.c, 0, 1)) return null;
      out.push({ k: 'crash', at: [o.at[0], o.at[1], o.at[2]], i: o.i as number, c: o.c as number });
    } else if (o.k === 'swing') {
      if (!(swingMoves as readonly unknown[]).includes(o.m)) return null;
      if (o.h !== undefined && o.h !== 'l' && o.h !== 'r') return null;
      if (o.at !== undefined && !point(o.at)) return null;
      out.push({ k: 'swing', m: o.m as SwingMove, ...(o.h !== undefined ? { h: o.h as 'l' | 'r' } : {}), ...(o.at !== undefined ? { at: [o.at[0], o.at[1], o.at[2]] as Triple } : {}) });
    } else return null;
  }
  return out;
}

/** Rockets in flight in `v`, or null if any isn't one. */
export function parseRockets(v: unknown): NetRocket[] | null {
  if (!Array.isArray(v) || v.length > outboxRules.rockets) return null;
  const out: NetRocket[] = [];
  for (const r of v) {
    if (!Array.isArray(r) || (r.length !== 6 && (r.length !== 7 || r[6] !== 1)) || !point(r.slice(0, 3)) || !r.slice(3, 6).every((n) => within(n, -2000, 2000))) return null;
    out.push(netRocket([r[0], r[1], r[2], r[3], r[4], r[5]], r.length === 7));
  }
  return out;
}

/** Police cars chasing in `v`: vehicle poses, each with its id; or null if any isn't one. */
export function parseEscorts(v: unknown): RidePose[] | null {
  if (!Array.isArray(v) || v.length > outboxRules.escorts) return null;
  const out: RidePose[] = [];
  for (const e of v) {
    const p = parsePose(e);
    if (p?.k !== 'ride' || !p.vid) return null;
    out.push(p);
  }
  return out;
}
