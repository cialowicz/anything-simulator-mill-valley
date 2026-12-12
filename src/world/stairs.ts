// The Dipsea's stairs (specs/60-dipsea.md#the-course): the three flights of Mill Valley's steps,
// lanes and paths between Cascade Way and Edgewood Avenue, drawn as stairs in place of the plain
// path. They follow the ground that's walked on, a riser every time it has climbed a step's
// height, so a steep pitch has shallow treads and a level bit is a landing.
import { Kind, roadLift, type Edge, type MillValley, type Point } from './map';
import { MeshData, orientToward, shade, type Color, type Vec3 } from './lowpoly';

export const stairRules = {
  /** The flights, by their names on the map, going up from downtown. */
  flights: ['SLP 26', 'SLP 27', 'SLP 28'],
  /** A step's height, m: what makes about 670 of them. */
  rise: 0.155,
  /** The handrail: how far past the path's edge, how high, and how far apart its posts, m. */
  rail: { out: 0.55, height: 0.95, apart: 2.2 },
  /** How far the sides go down past the ground, m. */
  skirt: 0.25,
  color: { tread: 0xb9b2a3, riser: 0x7d5b3c, side: 0x6f5136, post: 0x6b4d33, rail: 0x8a6846 } satisfies Record<string, Color>,
};

/** Whether a street or path is one of the flights. */
export const isStairs = (edge: Pick<Edge, 'name'>) => stairRules.flights.some((f) => edge.name.endsWith(f));

export interface Step extends Point {
  /** The tread's height, how far it's up from the last, and how deep it is, m. `x`, `z` is its middle. */
  y: number;
  rise: number;
  depth: number;
}

/** `left` and `right` are how much higher the ground is at each side than in the middle: the tread tips with it, so the hill never shows through. */
interface Riser extends Point {
  dx: number;
  dz: number;
  below: number;
  above: number;
  left: number;
  right: number;
}

export interface Flight {
  name: string;
  width: number;
  steps: Step[];
  /** Each stretch's risers from the bottom: where, which way is up (a unit vector), and the treads before and after. */
  runs: { risers: Riser[]; end: Point & { dx: number; dz: number } }[];
}

/** Lays out the steps of each flight on the map's ground. */
export function stairFlights(world: Pick<MillValley, 'edges' | 'terrain'>): Flight[] {
  return stairRules.flights
    .map((name) => {
      const edges = world.edges.filter((e) => e.name.endsWith(name));
      const flight: Flight = { name, width: edges[0]?.width ?? 2.2, steps: [], runs: [] };
      for (const e of edges) {
        const streets = world.edges.filter((o) => o.kind < Kind.Track && [o.a, o.b].some((n) => n === e.a || n === e.b));
        lay(world, e, flight, streets);
      }
      return flight;
    })
    .filter((f) => f.steps.length);
}

/** Whether a spot is on a street's pavement, or within `margin` m of it. */
export const onStreet = (p: Point, street: Pick<Edge, 'points' | 'width'>, margin = 0) =>
  street.points.slice(1).some((b, i) => {
    const a = street.points[i],
      dx = b.x - a.x,
      dz = b.z - a.z,
      t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(a.x + dx * t - p.x, a.z + dz * t - p.z) < street.width / 2 + margin;
  });

function lay(world: Pick<MillValley, 'terrain'>, edge: Edge, flight: Flight, streets: Edge[]) {
  const ground = (p: Point) => world.terrain.heightAt(p.x, p.z) + roadLift[edge.kind];
  let pts = edge.points;
  if (ground(pts[0]) > ground(pts[pts.length - 1])) pts = [...pts].reverse();
  // Every 5 cm along, with the way up there.
  let path: (Point & { y: number; s: number; dx: number; dz: number })[] = [];
  let s = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1],
      b = pts[i],
      l = Math.hypot(b.x - a.x, b.z - a.z);
    if (!l) continue;
    const n = Math.max(1, Math.ceil(l / 0.05));
    for (let k = path.length ? 1 : 0; k <= n; k++) {
      const p = { x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n };
      path.push({ ...p, y: ground(p), s: s + (l * k) / n, dx: (b.x - a.x) / l, dz: (b.z - a.z) / l });
    }
    s += l;
  }
  // Short of the streets it meets, at whatever angle: theirs is the pavement, not a step.
  const clear = (p: Point) => !streets.some((o) => onStreet(p, o));
  const first = path.findIndex(clear);
  if (first < 0) return;
  let last = path.length - 1;
  while (!clear(path[last])) last--;
  path = path.slice(first, last + 1);
  if (path.length < 2) return;
  // Laid to a string: the ground's own creases, half a meter long, aren't followed.
  const raw = path.map((p) => p.y);
  path.forEach((p, i) => {
    const k = Math.min(10, i, path.length - 1 - i);
    let sum = 0;
    for (let j = i - k; j <= i + k; j++) sum += raw[j];
    p.y = sum / (2 * k + 1);
  });
  // A whole number of steps from the foot to the highest it gets.
  const foot = path[0].y,
    climb = Math.max(...path.map((p) => p.y)) - foot;
  const count = Math.round(climb / stairRules.rise);
  if (count < 1) return;
  const rise = climb / count;
  const at: typeof path = [];
  for (const p of path) while (at.length < count && p.y >= foot + at.length * rise) at.push(p);
  const end = path[path.length - 1];
  const run: Flight['runs'][number] = { risers: [], end };
  at.forEach((p, k) => {
    const next = at[k + 1] ?? end;
    // Each tread lies halfway up the ground it crosses.
    const y = foot + (k + 0.5) * rise,
      mid = path.find((q) => q.s >= (p.s + next.s) / 2)!;
    flight.steps.push({ x: mid.x, z: mid.z, y, rise, depth: next.s - p.s });
    // The slope across it, taken over a couple of meters of the path so that neighbors match.
    const tip = (side: number) => {
      let sum = 0;
      for (const d of [-1, -0.5, 0, 0.5, 1]) {
        const c = { x: mid.x + mid.dx * d, z: mid.z + mid.dz * d };
        sum += ground({ x: c.x - mid.dz * side, z: c.z + mid.dx * side }) - ground(c);
      }
      return sum / 5;
    };
    run.risers.push({ x: p.x, z: p.z, dx: p.dx, dz: p.dz, below: k ? y - rise : foot - 0.1, above: y, left: tip(-flight.width / 2), right: tip(flight.width / 2) });
  });
  flight.runs.push(run);
}

/** The flights as treads, risers, sides and a handrail up the left. */
export function stairsMesh(world: Pick<MillValley, 'terrain'>, flights = stairFlights(world as MillValley)): MeshData {
  const m = new MeshData();
  const { color, rail, skirt } = stairRules;
  const side = (p: Point & { dx: number; dz: number }, off: number): [number, number] => [p.x - p.dz * off, p.z + p.dx * off];
  /** A face wound to look along `way`. */
  const face = (points: Vec3[], [x, y, z]: Vec3, paint: Color) => m.polygon(orientToward(points, [points[0][0] + x * 50, points[0][1] + y * 50, points[0][2] + z * 50]), paint);
  for (const f of flights) {
    const half = f.width / 2;
    for (const { risers, end } of f.runs) {
      risers.forEach((r, k) => {
        const next = risers[k + 1] ?? end;
        const [lx, lz] = side(r, -half),
          [rx, rz] = side(r, half),
          [nlx, nlz] = side(next, -half),
          [nrx, nrz] = side(next, half);
        const yl = r.above + r.left,
          yr = r.above + r.right;
        const last = risers[k - 1] ?? r;
        const back: Vec3 = [-r.dx, 0, -r.dz];
        // A little uneven in color, as laid by hand.
        const tread = shade(color.tread, ((k * 7) % 5) * 0.02 - 0.04);
        face([[lx, yl, lz], [rx, yr, rz], [nrx, yr, nrz], [nlx, yl, nlz]], [0, 1, 0], tread);
        face([[lx, r.below + last.left, lz], [rx, r.below + last.right, rz], [rx, yr, rz], [lx, yl, lz]], back, color.riser);
        for (const s of [-1, 1]) {
          const a: [number, number] = s < 0 ? [lx, lz] : [rx, rz],
            b: [number, number] = s < 0 ? [nlx, nlz] : [nrx, nrz],
            y = s < 0 ? yl : yr;
          const low = (p: [number, number]) => Math.min(y, world.terrain.heightAt(p[0], p[1])) - skirt;
          face([[a[0], low(a), a[1]], [b[0], low(b), b[1]], [b[0], y, b[1]], [a[0], y, a[1]]], [-r.dz * s, 0, r.dx * s], color.side);
        }
      });
      // The rail: a post every couple of meters, and a rail from each to the next.
      let before: Vec3 | null = null,
        gone = Infinity;
      risers.forEach((r, k) => {
        const next = risers[k + 1] ?? end;
        if (gone >= rail.apart || k === risers.length - 1) {
          const [x, z] = side(r, -(half + rail.out));
          // From its own bit of ground, which falls away or rises past the steps.
          const y = world.terrain.heightAt(x, z),
            top: Vec3 = [x, Math.max(y, r.above + r.left) + rail.height, z];
          m.box(x, (y - 0.3 + top[1]) / 2, z, 0.09, top[1] - y + 0.3, 0.09, color.post);
          if (before) m.cylinder(before, top, 0.04, 0.04, 5, color.rail);
          before = top;
          gone = 0;
        }
        gone += Math.hypot(next.x - r.x, next.z - r.z);
      });
    }
  }
  return m;
}
