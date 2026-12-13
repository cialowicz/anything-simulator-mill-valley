// Who comes to watch the Dipsea, and what shuts the street for it (specs/60-dipsea.md#the-start):
// the crowd behind the start, the spectators along Throckmorton Avenue and at the finish, and the
// barricades across the streets that join the closed stretch. Only where they are: they're drawn
// by src/engine/dipsea-crowd.ts.
import type { Edge, Point } from '../world/map';
import { onStreet } from '../world/stairs';
import type { DipseaCourse, WaterTable } from './dipsea';

export const crowdRules = {
  /** The most that come, on High: round the start, along the street, at the finish, and in each knot out on the course. */
  most: { start: 280, street: 170, finish: 90, trail: 22 },
  /** Elbow room, m: about this far apart, and no nearer than `least`. */
  room: 0.95,
  least: 0.6,
  /** The street is the runners' from this far behind the last of those waiting, m, and this far either side of the middle. */
  behind: 2.2,
  aisle: 4,
  /** How far past the curb they stand, m: from here to there, deeper at the start. */
  curb: [0.45, 2.1] as [number, number],
  deep: 5,
  /** How far back from Corte Madera Avenue and how far past the start gate the crowd goes, and how far before and past the finish, m. */
  back: 9,
  past: 9,
  finish: { before: 150, past: 14 },
  /** Barricades stand this far off the runners' street, m, one for each this much of a street's width. */
  barricade: { off: 1.6, each: 2.1 },
  radius: 0.28,
  /** A gate's towers stand this far past the street's edges, m, and take up this much room. */
  gate: { past: 1.2, radius: 0.55 },
};

/** Whether (x, z) is on the street the runners have to themselves, from the square to the park, or within `past` m of it. */
export function onRunnersStreet(course: DipseaCourse, x: number, z: number, past: number) {
  const n = course.main.nearest(x, z, 0, course.park);
  return n.away < course.main.half(n.s) + past;
}

/** How far apart a gate's towers are: past both curbs. */
export function gateWidth(course: DipseaCourse, kind: 'start' | 'finish') {
  return 2 * (course.main.half(kind === 'start' ? course.gate : course.length) + crowdRules.gate.past);
}

/** Where the gates' towers stand: solid, and nobody else there. */
export function gateTowers(course: DipseaCourse): KeptClear[] {
  return (['start', 'finish'] as const).flatMap((kind) => [-1, 1].map((side) => ({ ...course.main.at(kind === 'start' ? course.gate : course.length, (side * gateWidth(course, kind)) / 2), radius: crowdRules.gate.radius })));
}

export interface Fan extends Point {
  yaw: number;
  part: 'start' | 'street' | 'finish' | 'trail';
  /** Settles their look, and how they jump about. */
  seed: number;
}

/** Keep-clear places: somebody or something else stands there. */
export type KeptClear = Point & { radius: number };

const hash = (n: number) => {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};
const rand = (n: number) => hash(n) / 4294967296;

/** The two who hold out cups, behind a water table, facing the runners. */
export function waterCrew(t: WaterTable): (Point & { yaw: number })[] {
  // The table's `yaw` turns its length along the trail and its front (−z) to it.
  const [c, n] = [Math.cos(t.yaw), Math.sin(t.yaw)];
  return [-0.5, 0.5].map((d) => ({ x: t.x + d * c + 0.6 * n, z: t.z - d * n + 0.6 * c, yaw: t.yaw }));
}

/** A place `s` m along and `off` m to the right, on past either end in a straight line. */
export function beyond(course: DipseaCourse, s: number, off: number): Point {
  const { main, length } = course;
  const past = s < 0 ? s : s > length ? s - length : 0;
  const p = main.at(s, off),
    w = main.way(s);
  return { x: p.x + w.dx * past, z: p.z + w.dz * past };
}

/**
 * The spectators for a race whose last waiting runner stands `penBack` m along, the best places
 * first in each part, so fewer of them still gather round the line.
 */
export function dipseaFans(course: DipseaCourse, penBack: number, clear: readonly KeptClear[] = [], share = 1): Fan[] {
  const r = crowdRules;
  const { main, start, gate, park, length } = course;
  const taken = new Map<string, Point[]>();
  const cell = (v: number) => Math.floor(v / 2);
  const crowded = (p: Point) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of taken.get(`${cell(p.x) + i},${cell(p.z) + j}`) ?? []) if (Math.hypot(q.x - p.x, q.z - p.z) < r.least) return true;
    return false;
  };
  let near = course.streets(main.at(park / 2, 0), park * 0.75);
  const fits = (p: Point, street: boolean) =>
    !crowded(p) && !clear.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < c.radius + r.radius) && !course.blocked(p.x, p.z, 0.4) && (street || !near.some((e) => onStreet(p, e, 0.2)));
  const out: Fan[] = [];
  let seed = 1;
  /** Everybody who'd stand there, the nearest to the line first (a little shuffled), until enough have. */
  const gather = (part: Fan['part'], spots: { s: number; off: number; street: boolean; want: number; look: number }[]) => {
    spots.sort((a, b) => a.want - b.want);
    let left = Math.round(r.most[part] * share);
    for (const { s, off, street, look } of spots) {
      if (!left) return;
      const p = beyond(course, s, off);
      // The course bends: beside it here may be on it farther along.
      if ((s > 0 && main.nearest(p.x, p.z, s - 30, s + 30).away < Math.abs(off) - 0.5) || !fits(p, street)) continue;
      const to = beyond(course, look, 0);
      const key = `${cell(p.x)},${cell(p.z)}`;
      const list = taken.get(key);
      if (list) list.push(p);
      else taken.set(key, [p]);
      out.push({ ...p, yaw: Math.atan2(-(to.x - p.x), -(to.z - p.z)), part, seed: hash(seed * 7 + left) % 10007 });
      left--;
    }
  };
  const jitter = () => (rand(seed++) - 0.5) * 0.5;

  // Behind the start, all over the street and beside it; by those waiting and the line, only beside.
  const square: Parameters<typeof gather>[1] = [];
  for (let s = -r.back; s < gate + r.past; s += r.room) {
    const half = main.half(s);
    for (let off = -half - r.deep; off <= half + r.deep; off += r.room) {
      const at = s + jitter(),
        o = off + jitter(),
        a = Math.abs(o);
      const street = a < half + 0.2;
      if (at > penBack - r.behind ? a < Math.max(r.aisle, at > start - 2 ? half + r.curb[0] : 0) : false) continue;
      if (at > start + 1 && street) continue;
      square.push({ s: at, off: o, street: true, want: Math.abs(gate - at) + a * 0.8 + rand(seed++) * 26, look: at < gate - 3 ? Math.min(gate + 4, at + 12) : at - 4 });
    }
  }
  gather('start', square);

  // Down both sides of Throckmorton, two deep near the square and in knots farther on.
  const line: typeof square = [];
  for (let s = gate + r.past; s < park - 4; s += 0.8) {
    const far = (s - gate) / (park - gate);
    // Where they've gathered: knots about 25 m apart, wider near the start.
    const knot = Math.sin(s / 4.1) + Math.sin(s / 6.7 + 2);
    for (const side of [-1, 1])
      for (const row of [0, 1]) {
        const at = s + jitter(),
          off = side * (main.half(s) + r.curb[0] + 0.25 + row * 0.8 + rand(seed++) * 0.4);
        line.push({ s: at, off, street: false, want: far * 0.9 - knot * 0.5 + row * 0.5 + rand(seed++), look: at - 5 });
      }
  }
  gather('street', line);

  // The last street, and round the line at the sea.
  const sea: typeof square = [];
  for (let s = length - r.finish.before; s < length + r.finish.past; s += 0.8)
    for (const side of [-1, 1])
      for (const row of [0, 1, 2]) {
        const at = s + jitter(),
          off = side * (main.half(s) + r.curb[0] + 0.25 + row * 0.85 + rand(seed++) * 0.3);
        sea.push({ s: at, off, street: false, want: Math.abs(length - s) / 30 + row * 0.6 + rand(seed++) * 2, look: s > length ? length - 2 : at - 5 });
      }
  gather('finish', sea);

  // In knots out on the course: at the foot of the stairs, and by each water table.
  const knots = [...(course.flights.length ? [{ s: course.flights[0].from - 16, table: null }] : []), ...course.tables.map((t) => ({ s: t.s, table: t }))];
  for (const { s: at0, table } of knots) {
    near = course.streets(main.at(at0, 0), 45);
    const crew = table ? [...waterCrew(table), table] : [];
    const round: typeof square = [];
    for (let s = at0 - 13; s < at0 + 13; s += 0.9)
      for (const side of [-1, 1])
        for (const row of [0, 1]) {
          const at = s + jitter(),
            off = side * (main.half(s) + r.curb[0] + 0.45 + row * 0.85 + rand(seed++) * 0.3);
          const p = main.at(at, off);
          // Not where the trail comes back past, nor in front of the table.
          if (main.nearest(p.x, p.z, at - 150, at + 150).away < Math.abs(off) - 0.25 || crew.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 1.5)) continue;
          round.push({ s: at, off, street: false, want: Math.abs(s - at0) / 8 + row * 0.5 + rand(seed++), look: at - 4 });
        }
    gather('trail', round);
  }
  return out;
}

/** A barricade: where, and which way its face looks. */
export interface Barricade extends Point {
  yaw: number;
}

/**
 * ROAD CLOSED barricades: across each street where it meets the stretch from the square to the
 * park, off the runners' way, and across Throckmorton itself beyond both ends.
 */
export function dipseaBarricades(course: DipseaCourse, edges: readonly Edge[]): Barricade[] {
  const { main, park } = course;
  const { off, each } = crowdRules.barricade;
  const out: Barricade[] = [];
  const streets = course.streets(main.at(park / 2, 0), park * 0.75).filter((e) => edges.includes(e));
  const closed = new Set(throckmorton(course, streets));
  const nodes = new Set<number>();
  for (const e of closed) nodes.add(e.a).add(e.b);
  const clearOf = (p: Point) => [...closed].every((e) => !onStreet(p, e, off));
  for (const e of streets) {
    if (closed.has(e)) continue;
    for (const [node, pts] of [[e.a, e.points], [e.b, [...e.points].reverse()]] as const) {
      if (!nodes.has(node)) continue;
      // Out along it to the first place off the closed street.
      let done = false;
      for (let i = 1; i < pts.length && !done; i++) {
        const a = pts[i - 1],
          b = pts[i],
          l = Math.hypot(b.x - a.x, b.z - a.z);
        for (let d = 0; d < l; d += 0.5) {
          const p = { x: a.x + ((b.x - a.x) * d) / l, z: a.z + ((b.z - a.z) * d) / l };
          if (!clearOf(p)) continue;
          const dx = (b.x - a.x) / l,
            dz = (b.z - a.z) / l,
            n = Math.max(1, Math.round(e.width / each));
          for (let k = 0; k < n; k++) {
            const side = (k - (n - 1) / 2) * (e.width / n);
            const q = { x: p.x - dz * side, z: p.z + dx * side };
            // At a slant, some stand farther back than others.
            for (let back = 0; back < 10 && !clearOf(q); back += 0.5) (q.x += dx * 0.5), (q.z += dz * 0.5);
            // Where two streets meet the same corner, one barricade does for both.
            if (clearOf(q) && out.every((o) => Math.hypot(o.x - q.x, o.z - q.z) > 1.6)) out.push({ ...q, yaw: Math.atan2(-dx, -dz) });
          }
          done = true;
          break;
        }
      }
    }
  }
  return out;
}

/** The closed stretch: Throckmorton Avenue, both sides of the redwoods, from the square to the park. */
export function throckmorton(course: DipseaCourse, streets: readonly Edge[]): Edge[] {
  const { main, park } = course;
  return streets.filter((e) => {
    if (!/^Throckmorton/.test(e.name)) return false;
    const mid = e.points[e.points.length >> 1];
    return [mid, ...e.points].every((p) => {
      const n = main.nearest(p.x, p.z, 0, park);
      return n.away < 22;
    });
  });
}
