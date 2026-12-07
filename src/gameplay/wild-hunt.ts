// Bald Hill's wild ways (specs/45-mesozoic-mountain.md#bald-hills-wild-dinosaurs): its kinds
// explore the island haunt by haunt, and its hunters get hungry and go for the plant eaters,
// which run or fight back; the T. rex and the raptors are rivals. Only a herd whose plan has
// `wild` lives like this: the park's never does.
import type { Point } from '../world/map';
import type { DinoSpecies } from '../world/models/dinosaurs';
import type { Town } from './town';
import { Dinosaurs, dinoRules, type Dino } from './dinosaurs';
import { notices } from './predators';

/** What a wild herd needs besides its plan: where it may live. */
export interface WildPlan {
  /** Spots spread over its island, each kind living at one at a time. */
  haunts: Point[];
}

export const wildRules = {
  /** Seconds a kind lives at a haunt once it's there, and how far off the next may be, m. */
  stay: [120, 300] as [number, number],
  next: 600,
  /** It doesn't go back to the last this many haunts it lived at, while there are others. */
  recent: 3,
  /** Legs of the way to a far haunt, m. */
  leg: 60,
  /** Seconds before a hunter is hungry: first after the herd wakes, then after it last fed. */
  hunger: {
    rex: { first: [60, 150] as [number, number], again: [240, 420] as [number, number] },
    raptor: { first: [45, 120] as [number, number], again: [180, 300] as [number, number] },
  },
  /** How far a hungry hunter sees a meal, m. */
  sight: { rex: 120, raptor: 80 },
  /** The T. rex's run after a dinosaur, m/s (the raptors run their own speed). */
  rexRun: 9,
  /** Stamina each bite takes, and seconds between one hunter's bites. */
  bite: { rex: 150, raptor: 30 },
  every: { rex: 2, raptor: 1.5 },
  /** What a triceratops' horns and a stegosaurus' tail take from a hunter. */
  gore: 150,
  tail: 120,
  /** Seconds feeding at a meal, and before giving up a chase. */
  feed: 20,
  giveUp: 40,
  /** Seconds before a hunter that gave up tries again. */
  retry: 30,
  /** A plant eater runs from a hunter on the chase this near, m; a triceratops charges one this near. */
  flee: 40,
  stand: 20,
  /** The T. rex goes for a raptor this near; a pack mobs it under this share of its strength. */
  rival: 25,
  weak: 0.4,
  /** A hunter after a dinosaur turns on someone it notices this near, m. */
  people: 30,
  /** Seconds a hunter knocked out on a hunt keeps clear of that kind, and before it's hungry again. */
  wary: 600,
  beaten: 120,
  /** Seconds between a hungry kind's moves toward the plant eaters, when none is in sight. */
  seek: 30,
};

/** A wild herd's own: which haunt each kind holds and for how long, and each hunter's hunger. */
export interface WildState {
  groups: Map<DinoSpecies, { haunt: number; stay: number; been: number[]; seek: number }>;
  /** Seconds until hungry, by `hungerKey`. */
  hunger: Map<string, number>;
  /** A kind each hunter keeps clear of after it was beaten hunting one, and for how long, by `hungerKey`. */
  wary: Map<string, { species: DinoSpecies; left: number }>;
  /** The ways over dry ground to each haunt, made the first time one's needed. */
  ways: Ways | null;
}

/** A coarse grid over the herd's ground: which cells are dry, and for each haunt, every cell's steps to it (−1: no way). */
interface Ways {
  ox: number;
  oz: number;
  n: number;
  open: Uint8Array;
  to: (Int32Array | undefined)[];
}

/** A way's grid cell, m. */
const cell = 8;

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const yawTo = (dx: number, dz: number) => Math.atan2(-dx, -dz);
const between = (herd: Dinosaurs, [a, b]: [number, number]) => a + herd.rand() * (b - a);
const hunters: DinoSpecies[] = ['rex', 'raptor'];
const meals: DinoSpecies[] = ['parasaur', 'trike', 'stego'];
const awake = (d: Dino) => d.state !== 'asleep';

/** Whose hunger a hunter shares: the T. rex its own, a raptor its pack's. */
export const hungerKey = (d: Pick<Dino, 'species' | 'id' | 'pack'>) => (d.species === 'raptor' ? `pack:${d.pack}` : `rex:${d.id}`);

/** A wild herd's start: each kind at the haunt nearest its home, every hunter's first hunger to come. */
export function wildStart(herd: Dinosaurs, plan: WildPlan): WildState {
  const groups = new Map<DinoSpecies, { haunt: number; stay: number; been: number[]; seek: number }>();
  const hunger = new Map<string, number>();
  for (const d of herd.dinos) {
    if (!groups.has(d.species) && d.home) {
      let haunt = 0;
      plan.haunts.forEach((h, i) => {
        if (dist(h, d.home!) < dist(plan.haunts[haunt], d.home!)) haunt = i;
      });
      groups.set(d.species, { haunt, stay: between(herd, wildRules.stay), been: [], seek: 0 });
    }
    if (hunters.includes(d.species) && !hunger.has(hungerKey(d))) hunger.set(hungerKey(d), between(herd, wildRules.hunger[d.species as 'rex' | 'raptor'].first));
  }
  return { groups, hunger, wary: new Map(), ways: null };
}

function waysOf(herd: Dinosaurs): Ways {
  const wild = herd.wild!;
  if (wild.ways) return wild.ways;
  const { wake } = herd.plan;
  const n = Math.ceil((2 * wake.radius) / cell) + 1;
  const ox = wake.x - wake.radius,
    oz = wake.z - wake.radius;
  const open = new Uint8Array(n * n);
  // Dry all over the cell, not just at its middle: the shore is ragged.
  const r = cell * 0.45;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = ox + i * cell,
        z = oz + j * cell;
      open[j * n + i] = herd.dryAt(x, z) && herd.dryAt(x + r, z) && herd.dryAt(x - r, z) && herd.dryAt(x, z + r) && herd.dryAt(x, z - r) ? 1 : 0;
    }
  return (wild.ways = { ox, oz, n, open, to: [] });
}

/** The open cell at or nearest (x, z), within a few cells; −1 if none. */
function cellAt(w: Ways, x: number, z: number) {
  const i0 = Math.round((x - w.ox) / cell),
    j0 = Math.round((z - w.oz) / cell);
  for (let ring = 0; ring <= 3; ring++)
    for (let j = j0 - ring; j <= j0 + ring; j++)
      for (let i = i0 - ring; i <= i0 + ring; i++) {
        if (Math.max(Math.abs(i - i0), Math.abs(j - j0)) !== ring || i < 0 || j < 0 || i >= w.n || j >= w.n) continue;
        if (w.open[j * w.n + i]) return j * w.n + i;
      }
  return -1;
}

/** Every cell's steps to haunt `k` over open cells. */
function stepsTo(herd: Dinosaurs, plan: WildPlan, k: number) {
  const w = waysOf(herd);
  if (w.to[k]) return w.to[k]!;
  const steps = new Int32Array(w.n * w.n).fill(-1);
  const start = cellAt(w, plan.haunts[k].x, plan.haunts[k].z);
  if (start >= 0) {
    const queue = new Int32Array(w.n * w.n);
    let head = 0,
      tail = 0;
    steps[start] = 0;
    queue[tail++] = start;
    while (head < tail) {
      const c = queue[head++];
      const i = c % w.n,
        j = (c - i) / w.n;
      for (const [di, dj] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const a = i + di,
          b = j + dj;
        if (a < 0 || b < 0 || a >= w.n || b >= w.n) continue;
        const e = b * w.n + a;
        if (!w.open[e] || steps[e] >= 0) continue;
        steps[e] = steps[c] + 1;
        queue[tail++] = e;
      }
    }
  }
  return (w.to[k] = steps);
}

/**
 * The way toward a far home: a leg of up to `leg` m along the way over dry ground to its haunt,
 * round coves and through the island's necks; or, off the ways, turned off the straight line.
 */
export function wildWay(herd: Dinosaurs, d: Dino): Point {
  const home = d.home!;
  const plan = herd.plan.wild;
  const k = plan ? plan.haunts.findIndex((h) => dist(h, home) < 1) : -1;
  if (plan && k >= 0) {
    const w = waysOf(herd);
    const steps = stepsTo(herd, plan, k);
    let c = cellAt(w, d.x, d.z);
    if (c >= 0 && steps[c] > 0) {
      // Downhill on the steps, a leg's worth, to the farthest cell it can walk straight to over dry ground.
      const centre = (e: number) => ({ x: w.ox + (e % w.n) * cell, z: w.oz + Math.floor(e / w.n) * cell });
      const straight = (to: Point) => {
        const n = Math.ceil(dist(d, to));
        for (let k = 1; k <= n; k++) if (!herd.dryAt(d.x + ((to.x - d.x) * k) / n, d.z + ((to.z - d.z) * k) / n)) return false;
        return true;
      };
      let best: Point | null = null;
      for (let s = 0; s < wildRules.leg / cell && steps[c] > 0; s++) {
        const i = c % w.n,
          j = (c - i) / w.n;
        let next = c;
        for (let dj = -1; dj <= 1; dj++)
          for (let di = -1; di <= 1; di++) {
            const a = i + di,
              b = j + dj;
            if (a < 0 || b < 0 || a >= w.n || b >= w.n) continue;
            const e = b * w.n + a;
            // A diagonal only where both cells beside it are open too.
            if (di && dj && (!w.open[j * w.n + a] || !w.open[b * w.n + i])) continue;
            if (steps[e] >= 0 && steps[e] < steps[next]) next = e;
          }
        if (next === c) break;
        c = next;
        if (straight(centre(c))) best = centre(c);
        else if (best) break;
      }
      return best ?? centre(c);
    }
  }
  const l = dist(d, home);
  const step = Math.min(wildRules.leg, l);
  const straight = Math.atan2(home.z - d.z, home.x - d.x);
  for (const turn of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6]) {
    const a = straight + turn + (herd.rand() - 0.5) * 0.2;
    const to = { x: d.x + Math.cos(a) * step, z: d.z + Math.sin(a) * step };
    // Dry all the way, every 2 m: the shore is ragged.
    const n = Math.ceil(step / 2);
    let ok = true;
    for (let k = 1; k <= n && ok; k++) ok = herd.dryAt(d.x + ((to.x - d.x) * k) / n, d.z + ((to.z - d.z) * k) / n);
    if (ok) return to;
  }
  return { x: home.x, z: home.z };
}

/** Each frame, for the whole herd: moving on between haunts, getting hungry, and picking what to go for. */
export function wildThink(herd: Dinosaurs, plan: WildPlan, dt: number) {
  const wild = herd.wild!;
  const roam = herd.plan.roam ?? dinoRules.roam;
  // Exploring: a kind there long enough moves on to a haunt nearby that no other kind holds,
  // and not one it lived at lately (unless there's nowhere else).
  for (const [species, g] of wild.groups) {
    const members = herd.dinos.filter((d) => d.species === species && awake(d));
    const home = plan.haunts[g.haunt];
    if (members.some((d) => dist(d, home) < roam)) g.stay -= dt;
    if (g.stay > 0) continue;
    const held = new Set([...wild.groups.values()].map((o) => o.haunt));
    const free = plan.haunts.map((_, i) => i).filter((i) => !held.has(i));
    const fresh = free.filter((i) => !g.been.includes(i));
    const choose = (list: number[]) => {
      const near = list.filter((i) => dist(plan.haunts[i], home) < wildRules.next);
      // The nearest of the far ones, if none is near.
      return near.length ? near[Math.floor(herd.rand() * near.length)] : list.sort((a, b) => dist(plan.haunts[a], home) - dist(plan.haunts[b], home))[0];
    };
    const pick = choose(fresh.length ? fresh : free);
    if (pick === undefined) continue;
    g.been = [g.haunt, ...g.been].slice(0, wildRules.recent);
    g.haunt = pick;
    g.stay = between(herd, wildRules.stay);
    for (const d of herd.dinos) if (d.species === species) d.home = { ...plan.haunts[pick] };
  }
  for (const [key, left] of wild.hunger) wild.hunger.set(key, left - dt);
  for (const [key, w] of wild.wary) if ((w.left -= dt) <= 0) wild.wary.delete(key);
  // A hunter knocked out on its hunt was beaten: it gives up, and keeps clear of that kind a while.
  for (const d of herd.dinos) {
    if (!hunters.includes(d.species) || awake(d) || d.quarry == null) continue;
    const q = herd.dinos.find((o) => o.id === d.quarry);
    d.quarry = null;
    if (q && meals.includes(q.species)) wild.wary.set(hungerKey(d), { species: q.species, left: wildRules.wary });
    wild.hunger.set(hungerKey(d), Math.max(wild.hunger.get(hungerKey(d)) ?? 0, wildRules.beaten));
  }

  const rexes = herd.dinos.filter((d) => d.species === 'rex' && awake(d));
  const raptors = herd.dinos.filter((d) => d.species === 'raptor' && awake(d));
  const nearestMeal = (from: Dino[], range: number) => {
    let best: Dino | null = null,
      far = range;
    const wary = from.length ? wild.wary.get(hungerKey(from[0]))?.species : undefined;
    for (const q of herd.dinos) {
      if (!meals.includes(q.species) || !awake(q) || q.species === wary) continue;
      for (const h of from)
        if (dist(h, q) < far) {
          best = q;
          far = dist(h, q);
        }
    }
    return best;
  };
  // The T. rex, unless it's after someone: a raptor near it, or a meal when it's hungry.
  for (const rex of rexes) {
    if (rex.quarry != null || rex.prey || rex.holding || ['hunt', 'hold', 'roar', 'eat'].includes(rex.state)) continue;
    const rival = raptors.find((r) => dist(r, rex) < wildRules.rival && r.quarry !== rex.id);
    const meal = !rival && (wild.hunger.get(hungerKey(rex)) ?? 1) <= 0 ? nearestMeal([rex], wildRules.sight.rex) : null;
    const quarry = rival ?? meal;
    if (quarry) startHunt(herd, rex, quarry, rival ? 15 : wildRules.giveUp);
    else if ((wild.hunger.get(hungerKey(rex)) ?? 1) <= 0) seek(herd, plan, [rex], nearestMeal([rex], Infinity), dt);
  }
  // A hungry pack, unless it's after someone: a weakened T. rex, or a meal.
  for (const pack of new Set(raptors.map((r) => r.pack))) {
    const members = raptors.filter((r) => r.pack === pack);
    if (herd.packs.has(pack) || members.some((r) => r.quarry != null || r.state === 'eat') || (wild.hunger.get(`pack:${pack}`) ?? 1) > 0) continue;
    const weak = rexes.find((x) => x.stamina < dinoRules.species.rex.stamina * wildRules.weak && members.some((r) => dist(r, x) < wildRules.sight.raptor));
    const quarry = weak ?? nearestMeal(members, wildRules.sight.raptor);
    if (quarry) for (const r of members) startHunt(herd, r, quarry, wildRules.giveUp);
    else seek(herd, plan, members, nearestMeal(members, Infinity), dt);
  }
}

/** Hungry with nothing in sight: the hunters' kind moves to the haunt nearest the plant eaters `toward`. */
function seek(herd: Dinosaurs, plan: WildPlan, members: Dino[], toward: Dino | null, dt: number) {
  const g = members.length ? herd.wild!.groups.get(members[0].species) : undefined;
  if (!g || !toward || (g.seek -= dt) > 0) return;
  g.seek = wildRules.seek;
  let best = g.haunt;
  plan.haunts.forEach((h, i) => {
    if (dist(h, toward) < dist(plan.haunts[best], toward)) best = i;
  });
  if (best === g.haunt) return;
  g.been = [g.haunt, ...g.been].slice(0, wildRules.recent);
  g.haunt = best;
  g.stay = between(herd, wildRules.stay);
  for (const d of members) d.home = { ...plan.haunts[best] };
}

function startHunt(herd: Dinosaurs, d: Dino, quarry: Dino, time: number) {
  d.quarry = quarry.id;
  d.prey = null;
  herd.enter(d, 'hunt', time);
  herd.call(d, d.species === 'rex' ? 'roar' : 'screech');
}

/** Off its hunt: fed, beaten or given up. */
function endHunt(herd: Dinosaurs, d: Dino, fed: boolean) {
  d.quarry = null;
  const wild = herd.wild!;
  const rules = wildRules.hunger[d.species as 'rex' | 'raptor'];
  if (fed) wild.hunger.set(hungerKey(d), between(herd, rules.again));
  else if ((wild.hunger.get(hungerKey(d)) ?? 1) <= 0) wild.hunger.set(hungerKey(d), wildRules.retry);
  herd.enter(d, 'graze', 2 + herd.rand() * 3);
}

/** Runs from `from` at `speed`, turning off along the shore where the water's in the way. */
function runFrom(herd: Dinosaurs, d: Dino, from: Point, speed: number, dt: number) {
  const away = Math.atan2(d.z - from.z, d.x - from.x);
  for (const turn of [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2]) {
    const a = away + turn;
    const to = { x: d.x + Math.cos(a) * 20, z: d.z + Math.sin(a) * 20 };
    if (!herd.dryAt(d.x + Math.cos(a) * 6, d.z + Math.sin(a) * 6)) continue;
    if (herd.move(d, dt, to, speed)) return;
  }
  d.speed = 0;
}

/**
 * Its own turn this frame, if the wild has one for it: a hunter after a dinosaur, a plant eater
 * hunted or near a hunter on the chase, a raptor keeping clear of the T. rex. False leaves it to
 * the herd's usual ways (people first).
 */
export function wildAct(herd: Dinosaurs, d: Dino, dt: number, town: Town): boolean {
  if (hunters.includes(d.species)) return hunterAct(herd, d, dt, town);
  if (d.species === 'brachio' || meals.includes(d.species)) return preyAct(herd, d, dt);
  return false;
}

function hunterAct(herd: Dinosaurs, d: Dino, dt: number, town: Town): boolean {
  const q = d.quarry != null ? herd.dinos.find((o) => o.id === d.quarry) : undefined;
  if (d.quarry != null && !q) d.quarry = null;
  if (!q) {
    // A raptor keeps clear of an awake T. rex near it, unless its pack is mobbing it.
    const rex = d.species === 'raptor' && herd.dinos.find((x) => x.species === 'rex' && awake(x) && dist(x, d) < wildRules.rival + 5);
    if (rex && !herd.packs.has(d.pack) && d.state !== 'lunge' && d.state !== 'hold') {
      if (d.state !== 'flee') herd.enter(d, 'flee', 1e6);
      runFrom(herd, d, rex, dinoRules.species.raptor.run, dt);
      return true;
    }
    if (d.species === 'raptor' && d.state === 'flee' && d.timer > 1e5) herd.enter(d, 'graze', 1);
    return false;
  }
  // People first: someone it notices close by, or whoever its pack is after.
  const person = town.players.find((p) => notices(d, p) && dist(d, p) < wildRules.people);
  if ((d.species === 'rex' && person) || (d.species === 'raptor' && herd.packs.has(d.pack))) {
    d.quarry = null;
    herd.enter(d, 'graze', 0);
    return false;
  }
  const meal = meals.includes(q.species) || (d.species === 'raptor' && q.species === 'rex');
  const size = Dinosaurs.size(d),
    theirs = Dinosaurs.size(q);
  if (d.state === 'eat') {
    d.yaw = yawTo(q.x - d.x, q.z - d.z);
    if (d.timer <= 0) endHunt(herd, d, true);
    return true;
  }
  if (q.state === 'asleep') {
    // Down: the hunters feed at a meal; a rival's left lying.
    if (!meal) {
      herd.call(d, 'roar');
      endHunt(herd, d, false);
      return true;
    }
    if (dist(d, q) < size.length / 2 + theirs.length / 2 + 1) herd.enter(d, 'eat', wildRules.feed);
    else if (!herd.move(d, dt, q, dinoRules.species[d.species].walk * 2)) herd.enter(d, 'eat', wildRules.feed);
    return true;
  }
  const sight = wildRules.sight[d.species as 'rex' | 'raptor'];
  if (d.timer <= 0 || dist(d, q) > sight * 1.5) {
    endHunt(herd, d, false);
    return true;
  }
  if (d.state !== 'hunt') herd.enter(d, 'hunt', d.timer > 0 ? d.timer : wildRules.giveUp);
  // A bite when its jaws reach.
  // Its jaws are half its length ahead of its middle.
  const reach = size.length / 2 + theirs.radius + (d.species === 'rex' ? 1.5 : 1);
  if (dist(d, q) < reach && d.calm <= 0) {
    const l = dist(d, q) || 1;
    herd.hit(q, wildRules.bite[d.species as 'rex' | 'raptor'], { x: ((q.x - d.x) / l) * 4, z: ((q.z - d.z) / l) * 4 });
    d.calm = wildRules.every[d.species as 'rex' | 'raptor'];
    herd.call(d, d.species === 'rex' ? 'roar' : 'snarl');
    d.yaw = yawTo(q.x - d.x, q.z - d.z);
    d.speed = 0;
    return true;
  }
  // The T. rex straight at it; raptors the nearest straight, the others to either side, ahead.
  let to: Point = q;
  if (d.species === 'raptor') {
    const pack = herd.dinos.filter((r) => r.species === 'raptor' && r.quarry === q.id && awake(r)).sort((a, b) => dist(a, q) - dist(b, q));
    const k = pack.indexOf(d);
    if (k > 0) {
      const f = { x: -Math.sin(q.yaw), z: -Math.cos(q.yaw) };
      const side = k % 2 ? 1 : -1;
      to = { x: q.x + f.x * q.speed * 1 - f.z * side * 4, z: q.z + f.z * q.speed * 1 + f.x * side * 4 };
      if (dist(d, q) < 8) to = q;
    }
  }
  const speed = d.species === 'rex' ? wildRules.rexRun : dinoRules.species.raptor.run;
  if (!herd.move(d, dt, to, speed)) herd.move(d, dt, q, speed);
  return true;
}

function preyAct(herd: Dinosaurs, d: Dino, dt: number): boolean {
  if (d.state === 'eat' && d.timer > 0) return false;
  // Who's after it, or on the chase near it.
  let threat: Dino | null = null;
  for (const h of herd.dinos) {
    if (!hunters.includes(h.species) || !awake(h) || h.state !== 'hunt') continue;
    const after = h.quarry === d.id;
    if (!after && dist(h, d) > wildRules.flee) continue;
    if (!threat || dist(h, d) < dist(threat, d)) threat = h;
  }
  const rules = dinoRules.species[d.species];
  if (d.state === 'swing') {
    // The tail lands on any hunter behind it.
    if (d.since >= dinoRules.swing.at && d.since - dt < dinoRules.swing.at)
      for (const h of herd.dinos) if (hunters.includes(h.species) && awake(h) && behindOf(d, h)) herd.hit(h, wildRules.tail, push(d, h, 6));
    if (d.timer <= 0) herd.enter(d, 'graze', 2);
    return true;
  }
  if (!threat) {
    // Nobody after it now: off guard.
    if (d.quarry != null || (d.state === 'warn' && d.timer > 1e5)) {
      d.quarry = null;
      herd.enter(d, 'graze', 2);
    }
    return false;
  }
  if (d.species === 'trike' && dist(threat, d) < wildRules.stand && d.calm <= 0) {
    // Head down, at it.
    if (d.quarry !== threat.id) {
      d.quarry = threat.id;
      herd.enter(d, 'charge', dinoRules.charge.time);
      herd.calls.push({ id: d.id, species: d.species, what: 'stamp', x: d.x, z: d.z });
    }
    const nose = Dinosaurs.size(d).length / 2;
    if (dist(d, threat) < nose + Dinosaurs.size(threat).radius + 1.5) {
      herd.hit(threat, wildRules.gore, push(d, threat, 8));
      d.quarry = null;
      d.calm = 6;
      d.foe = { x: threat.x, z: threat.z };
      herd.enter(d, 'flee', 2);
      return true;
    }
    if (d.timer <= 0 || !herd.move(d, dt, threat, rules.run)) {
      d.quarry = null;
      d.calm = 3;
      herd.enter(d, 'graze', 1);
    }
    return true;
  }
  if (d.species === 'trike' && d.calm <= 0) {
    // Standing its ground, stamping, facing the hunter till it's near enough to charge.
    if (d.state !== 'warn') {
      herd.enter(d, 'warn', 1e6);
      herd.calls.push({ id: d.id, species: d.species, what: 'stamp', x: d.x, z: d.z });
    }
    d.speed = 0;
    d.yaw = yawTo(threat.x - d.x, threat.z - d.z);
    return true;
  }
  if (d.species === 'stego' && d.calm <= 0 && behindOf(d, threat)) {
    herd.enter(d, 'swing', dinoRules.swing.time);
    d.calm = 3;
    herd.calls.push({ id: d.id, species: d.species, what: 'swish', x: d.x, z: d.z });
    return true;
  }
  if (d.state !== 'flee') {
    herd.enter(d, 'flee', 4);
    herd.calls.push({ id: d.id, species: d.species, what: d.species === 'parasaur' ? 'honk' : 'bellow', x: d.x, z: d.z });
  }
  d.timer = Math.max(d.timer, 2);
  d.foe = { x: threat.x, z: threat.z };
  // A brachiosaurus just walks away.
  runFrom(herd, d, threat, d.species === 'brachio' ? rules.walk : rules.run, dt);
  return true;
}

/** Whether `h` is behind `d`, in reach of its tail. */
function behindOf(d: Dino, h: Dino) {
  const dx = h.x - d.x,
    dz = h.z - d.z;
  const l = Math.hypot(dx, dz);
  const f = { x: -Math.sin(d.yaw), z: -Math.cos(d.yaw) };
  return l < Dinosaurs.size(d).length / 2 + dinoRules.swing.from && -(dx * f.x + dz * f.z) / (l || 1) > 0.5;
}

const push = (from: Point, to: Point, k: number) => {
  const l = dist(from, to) || 1;
  return { x: ((to.x - from.x) / l) * k, z: ((to.z - from.z) / l) * k };
};
