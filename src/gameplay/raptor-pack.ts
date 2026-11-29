// Raptor packs (specs/45-mesozoic-mountain.md#raptors). A pack thinks as one: it spreads into
// a half ring round its prey, creeps in while they stand still, runs them down when they run
// (one behind, the others swinging ahead to cut them off), and sends in one at a time, the
// one they're least looking at. `packsThink` decides for each pack; `raptorStep` moves each.
import { V3 } from '../physics/math';
import type { Point } from '../world/map';
import type { Dino } from './dinosaurs';
import { predatorRules, wander, type Herd } from './predators';
import { aloft, inReach, type Town, type TownPlayer } from './town';

/** What a pack knows of its hunt. */
export interface Pack {
  prey: string;
  /** Which way from its prey the pack came, radians from +x toward +z. */
  heading: number;
  /** How far off its half ring is now, m. */
  radius: number;
  /** Seconds on this hunt, until the next strike may come, and until the next call. */
  age: number;
  rest: number;
  call: number;
  /** Where its prey was, and how they're moving, m/s. */
  last: Point;
  vx: number;
  vz: number;
  chasing: boolean;
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const yawTo = (dx: number, dz: number) => Math.atan2(-dx, -dz);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Down, or just up again: not to be gone for. */
export const spared = (herd: Herd, p: TownPlayer) => p.helpless || (herd.mercy.get(p.id) ?? 0) > 0;

/** The raptors of a pack that are hunting: awake, and not on their way home. */
const hunters = (herd: Herd, pack: number) => herd.dinos.filter((d) => d.species === 'raptor' && d.pack === pack && d.state !== 'asleep' && !d.lured);

/** Whether any of them can see `p`, within `range` m. */
const seen = (members: Dino[], p: TownPlayer, range: number) => !p.hidden && members.some((d) => !aloft(p, d.y) && dist(d, p) <= range);

/** Scattered by a horn, a shot or a hit: the pack holds off, and regroups farther out. */
export function scatter(herd: Herd, d: Dino) {
  const pack = herd.packs.get(d.pack);
  if (!pack) return;
  const r = predatorRules.raptor;
  pack.rest = Math.max(pack.rest, r.rest / 2);
  pack.radius = r.ring + r.back;
}

/** Each pack takes stock: whom it's after, how close to come, and whether one goes in. */
export function packsThink(herd: Herd, dt: number, town: Town) {
  const r = predatorRules.raptor;
  for (const id of new Set(herd.dinos.filter((d) => d.species === 'raptor').map((d) => d.pack))) {
    const members = hunters(herd, id);
    let pack = herd.packs.get(id);
    const was = pack?.prey;
    // The pack hunts anyone any of them can see: holding still fools a T. rex, not a raptor.
    const prey = town.players.find((p) => p.id === was && seen(members, p, r.lose)) ?? town.players.find((p) => seen(members, p, r.sight));
    if (!prey) {
      herd.packs.delete(id);
      for (const d of members) if (d.state === 'stalk' || d.state === 'hunt') herd.enter(d, 'graze', 2);
      continue;
    }
    const middle = { x: members.reduce((s, d) => s + d.x, 0) / members.length, z: members.reduce((s, d) => s + d.z, 0) / members.length };
    const from = Math.atan2(middle.z - prey.z, middle.x - prey.x);
    if (!pack || pack.prey !== prey.id) {
      pack = { prey: prey.id, heading: from, radius: r.ring, age: 0, rest: 0, call: 0, last: { x: prey.x, z: prey.z }, vx: 0, vz: 0, chasing: false };
      herd.packs.set(id, pack);
    }
    pack.age += dt;
    pack.rest -= dt;
    const k = Math.min(1, dt * 6);
    pack.vx += ((prey.x - pack.last.x) / Math.max(dt, 1e-6) - pack.vx) * k;
    pack.vz += ((prey.z - pack.last.z) / Math.max(dt, 1e-6) - pack.vz) * k;
    pack.last = { x: prey.x, z: prey.z };
    const down = spared(herd, prey);
    const speed = Math.abs(prey.speed);
    // Running from them (once it's a chase, any way they run).
    const away = pack.vx * (prey.x - middle.x) + pack.vz * (prey.z - middle.z) > 0;
    pack.chasing = !down && speed > r.running && (away || pack.chasing);
    // The ring swings round slowly to where the pack is.
    if (!pack.chasing && dist(middle, prey) > 4) pack.heading += wrap(from - pack.heading) * Math.min(1, dt * 0.5);
    // Back off from someone down, pull back after a strike, creep in on someone still.
    const ring = prey.vehicle ? r.carRing : r.ring;
    const out = down ? ring + r.back : pack.rest > 0 ? ring * 0.8 : speed > r.still ? ring : null;
    if (out === null) {
      // Come in from wherever it was, then a step at a time.
      pack.radius = pack.radius > ring ? Math.max(ring, pack.radius - 4 * dt) : Math.max(r.strike, pack.radius - r.creep * dt);
    } else pack.radius += Math.max(-4 * dt, Math.min(4 * dt, out - pack.radius));
    // Calling to each other.
    pack.call -= dt;
    if (pack.call <= 0) {
      const callers = members.filter((d) => d.state === 'stalk' || d.state === 'hunt');
      if (callers.length) herd.call(callers[Math.floor(herd.rand() * callers.length)], 'snarl');
      pack.call = r.call[0] + herd.rand() * (r.call[1] - r.call[0]);
    }
    strike(herd, members, pack, prey, down);
  }
}

/** One goes in when the ring has closed, or one has caught them: the one they're least looking at. */
function strike(herd: Herd, members: Dino[], pack: Pack, prey: TownPlayer, down: boolean) {
  const r = predatorRules.raptor;
  if (down || pack.rest > 0 || pack.age < r.warn || members.some((d) => d.state === 'lunge')) return;
  const closed = !pack.chasing && pack.radius <= r.strike + 0.5;
  const reach = closed ? r.strike + 1.5 : r.catch;
  const facing = { x: -Math.sin(prey.yaw), z: -Math.cos(prey.yaw) };
  const watched = (d: Dino) => (facing.x * (d.x - prey.x) + facing.z * (d.z - prey.z)) / (dist(d, prey) || 1);
  const ready = members.filter((d) => (d.state === 'stalk' || d.state === 'hunt') && dist(d, prey) <= reach && inReach(prey, d.y, predatorRules.up.raptor) && herd.canReach(d, prey.x, prey.z));
  if (!ready.length) return;
  const d = ready.reduce((a, b) => (watched(b) < watched(a) ? b : a));
  d.prey = prey.id;
  herd.call(d, 'screech');
  herd.enter(d, 'lunge', 3);
}

/** One raptor: lunging, falling back, running its prey down, or holding its place in the ring. */
export function raptorStep(herd: Herd, d: Dino, dt: number, town: Town) {
  const r = predatorRules.raptor;
  const pack = herd.packs.get(d.pack);
  const holdOff = () => {
    if (pack) pack.rest = r.rest;
  };
  if (d.state === 'lunge') {
    const p = town.players.find((p) => p.id === d.prey && !p.hidden);
    // (Its own strike is what put them down.)
    if (!p || d.timer <= 0 || (!d.struck && spared(herd, p))) {
      holdOff();
      return herd.enter(d, 'graze', 0.5);
    }
    const f = { x: -Math.sin(d.yaw), z: -Math.cos(d.yaw) };
    if (herd.canReach(d, p.x, p.z) && dist({ x: d.x + f.x, z: d.z + f.z }, p) < (p.vehicle ? 3 : r.reach) && inReach(p, d.y, predatorRules.up.raptor) && !d.struck) {
      d.struck = true;
      if (p.vehicle) {
        p.damageVehicle(r.car);
        p.thump(4);
      } else if (p.foot) {
        p.tumble(new V3(f.x * 5, 2.5, f.z * 5), 'tuck');
        p.bitten?.('raptor', r.bite);
        herd.mercy.set(p.id, predatorRules.mercy);
      }
      holdOff();
      d.foe = { x: p.x, z: p.z };
      return herd.enter(d, 'flee', 1.6);
    }
    if (!herd.move(d, dt, p, r.lunge)) d.speed = 0;
    return;
  }
  if (d.state === 'flee') {
    const from = d.foe ?? d;
    herd.move(d, dt, { x: d.x * 2 - from.x, z: d.z * 2 - from.z }, 8);
    if (d.timer <= 0) herd.enter(d, 'graze', 0.5);
    return;
  }
  const prey = pack && town.players.find((p) => p.id === pack.prey);
  if (!pack || !prey) return wander(herd, d, dt, 2.2);
  d.prey = prey.id;
  const members = hunters(herd, d.pack);
  const face = () => {
    d.speed = 0;
    d.yaw = yawTo(prey.x - d.x, prey.z - d.z);
  };
  if (pack.chasing) {
    if (d.state !== 'hunt') herd.enter(d, 'hunt', 1e6);
    // The nearest goes straight for them; the others swing wide, ahead of where they're going.
    const order = [...members].sort((a, b) => dist(a, prey) - dist(b, prey));
    const k = order.indexOf(d);
    const v = Math.hypot(pack.vx, pack.vz) || 1;
    const side = k % 2 ? 1 : -1;
    const lead = k === 0 ? 0.2 : r.lead;
    const wide = k === 0 ? 0 : r.flank;
    const to = { x: prey.x + pack.vx * lead - (pack.vz / v) * side * wide, z: prey.z + pack.vz * lead + (pack.vx / v) * side * wide };
    if (dist(d, prey) < r.reach && pack.rest > 0) return face();
    if (!herd.move(d, dt, to, r.run)) face();
    return;
  }
  if (d.state !== 'stalk') herd.enter(d, 'stalk', 1e6);
  // A place in the half ring, keeping the pack's order round it so none cross over.
  const angle = (q: Dino) => wrap(Math.atan2(q.z - prey.z, q.x - prey.x) - pack.heading);
  const order = [...members].sort((a, b) => angle(a) - angle(b));
  const n = order.length;
  const a = pack.heading + (n === 1 ? 0 : -r.arc / 2 + (order.indexOf(d) * r.arc) / (n - 1));
  const place = { x: prey.x + Math.cos(a) * pack.radius, z: prey.z + Math.sin(a) * pack.radius };
  const off = dist(d, place);
  if (off < 0.6) return face();
  // Keeping pace with them, and catching up when behind.
  if (!herd.move(d, dt, place, Math.min(r.hurry, Math.max(r.slow, Math.abs(prey.speed) + off * 0.8)))) face();
}
