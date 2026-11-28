// Road, trail and runway ribbons draped on the terrain, with junction patches, painted
// center lines, bridge decks on piers, creeks and the airfield markings.
import { MeshData, mix, type Color, type Vec3 } from './lowpoly';
import { Kind, roadLift, type Edge, type MillValley, type Point } from './map';
import { facing } from './building-mesh';
import { drapePolygon } from './drape';
import { laneLines } from './lanes';
import type { Terrain } from './map';

/** Height above the terrain for each kind (shared with the physics ground). */
export const lift = roadLift;

/**
 * Depth layers (see `MeshData.polygon`) from a ribbon's edge to its middle. They rise the way
 * its color lightens, so where two ribbons overlap the one nearer its own middle always wins.
 * Where they tie, their colors match and nothing can flicker. Junction patches stay at 0.
 */
export const surfaceLayers = [4, 12] as const;
/** Painted lines, above every road surface. */
export const paintLayers = [14, 22] as const;

const asphalt: Color = 0x5a5e61;
const dirt: Color = 0xb59c72;
const trail: Color = 0xc4ab84;
const concrete: Color = 0xc2bcae;

export function roadColor(edge: Pick<Edge, 'kind' | 'unpaved'>): Color {
  if (edge.kind === Kind.Track) return dirt;
  if (edge.kind === Kind.Path || (edge.unpaved && edge.kind >= Kind.Footway)) return trail;
  if (edge.unpaved) return dirt;
  if (edge.kind === Kind.Footway) return concrete;
  if (edge.kind === Kind.Runway) return 0x4b4f52;
  if (edge.kind === Kind.Service) return 0x676a6b;
  return asphalt;
}

/** Splits a polyline so no piece is longer than `step`. */
export function densify(points: Point[], step: number) {
  const out: Point[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / step));
    for (let k = 1; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
  }
  return out;
}

/** Left/right offsets (unit miters scaled to stay at the half-width) for each point. */
function sides(points: Point[]) {
  return points.map((_, i) => {
    const a = points[Math.max(0, i - 1)],
      b = points[Math.min(points.length - 1, i + 1)];
    let dx = b.x - a.x,
      dz = b.z - a.z;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    // Right of travel is (-dz, dx).
    return { x: -dz, z: dx, dx, dz };
  });
}

/**
 * A flat ribbon along `points`. `height(x, z, i)` gives the surface for each sample.
 * Faces point up. `edges` darkens the outer edge for a soft gradient.
 */
export function ribbon(
  mesh: MeshData,
  points: Point[],
  width: number,
  height: (x: number, z: number, i: number) => number,
  color: Color,
  offset = 0,
  drape?: { terrain: Terrain; raise: number },
  layers: readonly [number, number] = surfaceLayers,
) {
  const s = sides(points);
  const edgeColor = mix(color, 0x000000, 0.12);
  const centerColor = mix(color, 0xffffff, 0.06);
  if (drape) {
    // Cut each quad along the terrain's triangles so the ground can't poke through.
    const w = width / 2;
    const at = (i: number, across: number, t: number) => ({
      x: points[i].x + s[i].x * (offset + across),
      z: points[i].z + s[i].z * (offset + across),
      t,
    });
    for (let i = 1; i < points.length; i++) {
      drapePolygon(mesh, drape.terrain, drape.raise, [at(i - 1, -w, 0), at(i - 1, 0, 1), at(i, 0, 1), at(i, -w, 0)], edgeColor, centerColor, layers);
      drapePolygon(mesh, drape.terrain, drape.raise, [at(i - 1, 0, 1), at(i - 1, w, 0), at(i, w, 0), at(i, 0, 1)], edgeColor, centerColor, layers);
    }
    return;
  }
  const row = points.map((p, i): [Vec3, Vec3, Vec3] => {
    const w = width / 2;
    const l = { x: p.x + s[i].x * (offset - w), z: p.z + s[i].z * (offset - w) };
    const c = { x: p.x + s[i].x * offset, z: p.z + s[i].z * offset };
    const r = { x: p.x + s[i].x * (offset + w), z: p.z + s[i].z * (offset + w) };
    return [
      [l.x, height(l.x, l.z, i), l.z],
      [c.x, height(c.x, c.z, i), c.z],
      [r.x, height(r.x, r.z, i), r.z],
    ];
  });
  for (let i = 1; i < row.length; i++) {
    const [l0, c0, r0] = row[i - 1],
      [l1, c1, r1] = row[i];
    // Travel along +z with right = -x: these quads wind counter-clockwise seen from above.
    const [edge, middle] = layers;
    mesh.polygon([l0, c0, c1, l1], [edgeColor, centerColor, centerColor, edgeColor], [edge, middle, middle, edge]);
    mesh.polygon([c0, r0, r1, c1], [centerColor, edgeColor, edgeColor, centerColor], [middle, edge, edge, middle]);
  }
}

/** Cumulative distance along a polyline at each of its points. */
function runsOf(points: Point[], start = 0) {
  let run = start;
  return points.map((p, i) => (i ? (run += Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z)) : start));
}

/** The point `along` meters down a polyline whose points are `runs` meters along. */
function pointAlong(points: Point[], runs: number[], along: number): Point {
  let i = 1;
  while (i < runs.length - 1 && runs[i] < along) i++;
  const span = runs[i] - runs[i - 1];
  const k = span > 0 ? Math.max(0, Math.min(1, (along - runs[i - 1]) / span)) : 1;
  const a = points[i - 1],
    b = points[i];
  return k >= 1 ? b : { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
}

/**
 * The stretch of a polyline from `from` to `to` meters along, cut exactly at both ends. A point
 * of its own within a micrometer of a cut gives way to the cut, since a segment that short has
 * no direction to speak of.
 */
function slice(points: Point[], runs: number[], from: number, to: number) {
  const out = [pointAlong(points, runs, from)],
    outRuns = [from];
  for (let i = 0; i < points.length; i++)
    if (runs[i] > from + 1e-6 && runs[i] < to - 1e-6) {
      out.push(points[i]);
      outRuns.push(runs[i]);
    }
  out.push(pointAlong(points, runs, to));
  outRuns.push(to);
  return { points: out, runs: outRuns };
}

/**
 * Dashed ribbon: `on` meters painted, `off` meters gap, counted from the road's start, so a
 * road drawn in pieces keeps the rhythm. `runs` gives how far along the road each point is,
 * and `height(x, z, along)` the surface there.
 */
function dashes(
  mesh: MeshData,
  points: Point[],
  runs: number[],
  width: number,
  height: (x: number, z: number, along: number) => number,
  color: Color,
  on: number,
  off: number,
  offset = 0,
  drape?: { terrain: Terrain; raise: number },
  layers: readonly [number, number] = paintLayers,
) {
  const period = on + off;
  const first = runs[0],
    last = runs[runs.length - 1];
  for (let k = Math.floor(first / period); k * period < last; k++) {
    const from = Math.max(first, k * period),
      to = Math.min(last, k * period + on);
    if (to - from < 1e-6) continue;
    const dash = slice(points, runs, from, to);
    ribbon(mesh, dash.points, width, (x, z, j) => height(x, z, dash.runs[j]), color, offset, drape, layers);
  }
}

/**
 * Where a road crosses from one chunk (`size` meters square, counted from `origin`) into the
 * next: its pieces, end to end, `from` and `to` meters along it, each inside chunk (ci, cj).
 */
export function edgePieces(edge: Pick<Edge, 'points' | 'lengths'>, size: number, origin: Point) {
  const pieces: { from: number; to: number; ci: number; cj: number }[] = [];
  const { points, lengths } = edge;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    const l0 = lengths[i - 1],
      l1 = lengths[i];
    if (l1 - l0 <= 0) continue;
    // Where the segment crosses the chunks' grid lines, as fractions of the way along it.
    const cuts = [0, 1];
    for (const [p, q, o] of [
      [a.x, b.x, origin.x],
      [a.z, b.z, origin.z],
    ]) {
      if (p === q) continue;
      const lo = Math.min(p, q),
        hi = Math.max(p, q);
      for (let k = Math.ceil((lo - o) / size); o + k * size <= hi; k++) {
        const t = (o + k * size - p) / (q - p);
        if (t > 0 && t < 1) cuts.push(t);
      }
    }
    cuts.sort((x, y) => x - y);
    for (let k = 1; k < cuts.length; k++) {
      const t0 = cuts[k - 1],
        t1 = cuts[k];
      if (t1 - t0 < 1e-12) continue;
      const mid = (t0 + t1) / 2;
      const ci = Math.floor((a.x + (b.x - a.x) * mid - origin.x) / size),
        cj = Math.floor((a.z + (b.z - a.z) * mid - origin.z) / size);
      const to = t1 === 1 ? l1 : l0 + (l1 - l0) * t1;
      const prev = pieces[pieces.length - 1];
      if (prev && prev.ci === ci && prev.cj === cj) prev.to = to;
      else pieces.push({ from: prev ? prev.to : 0, to, ci, cj });
    }
  }
  if (!pieces.length) {
    const p = points[0];
    pieces.push({ from: 0, to: 0, ci: Math.floor((p.x - origin.x) / size), cj: Math.floor((p.z - origin.z) / size) });
  }
  return pieces;
}

export function deckHeight(edge: Edge, along: number) {
  let i = 1;
  while (i < edge.lengths.length - 1 && edge.lengths[i] < along) i++;
  const span = edge.lengths[i] - edge.lengths[i - 1] || 1;
  const t = Math.max(0, Math.min(1, (along - edge.lengths[i - 1]) / span));
  return edge.deck![i - 1] + (edge.deck![i] - edge.deck![i - 1]) * t;
}

/**
 * Adds one road edge: ribbon, center lines and (for bridges) deck, rails and piers. With a
 * `range`, only the stretch from `range.from` to `range.to` meters along it (one chunk's piece,
 * see `edgePieces`); the pieces of a road meet exactly and together draw the whole road.
 */
export function addRoad(mesh: MeshData, world: MillValley, edge: Edge, range?: { from: number; to: number }) {
  const t = world.terrain;
  // Draped roads follow the terrain exactly wherever their corners are, so they only need
  // points where the road itself bends.
  const draped = !edge.deck && edge.kind !== Kind.Runway;
  let points = densify(edge.points, edge.deck ? 8 : draped ? 30 : 5);
  let runs = runsOf(points);
  const total = runs[runs.length - 1];
  const from = range ? Math.max(0, range.from) : 0,
    to = range ? Math.min(total, range.to) : total;
  if (range) {
    if (to - from < 1e-6) return;
    ({ points, runs } = slice(points, runs, from, to));
  }
  const raise = lift[edge.kind];
  const ground = (x: number, z: number) => t.heightAt(x, z) + raise;
  const surface = edge.deck ? (_x: number, _z: number, i: number) => deckHeight(edge, runs[i]) : ground;
  // The surface `along` meters down the road, for paint cut between the road's own points.
  const surfaceAlong = edge.deck ? (_x: number, _z: number, along: number) => deckHeight(edge, along) : ground;
  const color = roadColor(edge);
  // Roads on the ground follow every crease of the terrain; bridge decks run straight.
  const drape = draped ? { terrain: t, raise } : undefined;
  const paint = drape && { terrain: t, raise: raise + 0.02 };
  ribbon(mesh, points, edge.width, surface, color, 0, drape);
  const lineHeight = (x: number, z: number, i = 0) => surface(x, z, i) + 0.02;
  const paintAlong = (x: number, z: number, along: number) => surfaceAlong(x, z, along) + 0.02;
  const paved = !edge.unpaved;
  const lines = laneLines(edge);
  const multiLane = edge.lanes[0] > 1 || edge.lanes[1] > 1;
  // Double yellow between the directions: on main roads, and on any road with several lanes a way.
  if (paved && !edge.oneway && ((edge.kind >= Kind.Primary && edge.kind <= Kind.Tertiary) || multiLane))
    for (const at of lines.center) {
      ribbon(mesh, points, 0.12, lineHeight, 0xe3b833, at - 0.13, paint, paintLayers);
      ribbon(mesh, points, 0.12, lineHeight, 0xe3b833, at + 0.13, paint, paintLayers);
    }
  if (paved && edge.kind === Kind.Motorway) {
    ribbon(mesh, points, 0.15, lineHeight, 0xe8e6df, edge.width / 2 - 0.5, paint, paintLayers);
    ribbon(mesh, points, 0.15, lineHeight, 0xe3b833, -edge.width / 2 + 0.5, paint, paintLayers);
  }
  // White dashes between lanes going the same way, cut from points a meter apart (a draped
  // road's own points can be 30 m apart, too far for 3 m dashes).
  if (paved && (edge.kind <= Kind.Residential || edge.kind === Kind.Link) && lines.dashes.length) {
    const fine = densify(points, 1);
    const fineRuns = runsOf(fine, from);
    for (const at of lines.dashes) dashes(mesh, fine, fineRuns, 0.14, paintAlong, 0xe8e6df, 3, 9, at, paint);
  }
  // Whether this piece holds the road's ends (its length and our sum of it may differ in the last bit).
  const start = from < 1e-6,
    end = to > total - 1e-6;
  if (edge.kind === Kind.Runway) addRunwayMarks(mesh, edge, points, runs, lineHeight, paintAlong, start, end);
  if (edge.deck) addBridge(mesh, world, edge, points, runs, start ? -Infinity : from, end ? Infinity : to);
}

/**
 * The runway's centerline dashes and edge lines along `points` (its piece), and the threshold
 * "piano keys" at whichever of its ends the piece includes.
 */
function addRunwayMarks(
  mesh: MeshData,
  edge: Edge,
  points: Point[],
  runs: number[],
  height: (x: number, z: number) => number,
  heightAlong: (x: number, z: number, along: number) => number,
  start: boolean,
  end: boolean,
) {
  const white = 0xf2f0e8;
  const width = edge.width;
  const fine = densify(points, 3);
  dashes(mesh, fine, runsOf(fine, runs[0]), 0.9, heightAlong, white, 30, 20);
  ribbon(mesh, points, 0.6, height, white, width / 2 - 1, undefined, paintLayers);
  ribbon(mesh, points, 0.6, height, white, -width / 2 + 1, undefined, paintLayers);
  // Threshold "piano keys" at both ends.
  const [a, b] = [edge.points[0], edge.points[edge.points.length - 1]];
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  const u = { x: (b.x - a.x) / length, z: (b.z - a.z) / length };
  for (const [at, dir, here] of [
    [a, 1, start],
    [b, -1, end],
  ] as const) {
    if (!here) continue;
    for (let k = -5; k <= 5; k++) {
      if (k === 0) continue;
      const off = k * (width / 13);
      const p0 = { x: at.x + u.x * dir * 8, z: at.z + u.z * dir * 8 };
      const p1 = { x: at.x + u.x * dir * 38, z: at.z + u.z * dir * 38 };
      ribbon(mesh, [p0, p1], 1.1, height, white, off * dir, undefined, paintLayers);
    }
  }
}

/**
 * A bridge's railings and underside along `points` (`runs` meters along it), and its piers from
 * `from` up to `to` meters along, so a bridge drawn in pieces gets each pier once.
 */
function addBridge(mesh: MeshData, world: MillValley, edge: Edge, points: Point[], runs: number[], from: number, to: number) {
  // Wooden railings on trail and dirt bridges, concrete on roads.
  const rustic = edge.unpaved || edge.kind >= Kind.Track;
  const rail = rustic ? 0x8a6440 : 0xb9b4a8,
    under = rustic ? 0x6b4c31 : 0x6f6d68,
    pier = 0x9c978c;
  const s = sides(points);
  const w = edge.width / 2;
  for (let i = 1; i < points.length; i++) {
    const y0 = deckHeight(edge, runs[i - 1]),
      y1 = deckHeight(edge, runs[i]);
    // How far the deck stands above what's under it here.
    const mid = { x: (points[i - 1].x + points[i].x) / 2, z: (points[i - 1].z + points[i].z) / 2 };
    const high = (y0 + y1) / 2 - Math.max(world.terrain.heightAt(mid.x, mid.z), -50) > 1;
    const bottom = high ? 0.6 : 0.12,
      top = rustic ? 0.75 : 0.55;
    for (const side of [-1, 1]) {
      const a = { x: points[i - 1].x + s[i - 1].x * w * side, z: points[i - 1].z + s[i - 1].z * w * side };
      const b = { x: points[i].x + s[i].x * w * side, z: points[i].z + s[i].z * w * side };
      // Low railings along both edges, faces outward.
      const quad: Vec3[] = [
        [a.x, y0 - bottom, a.z],
        [b.x, y1 - bottom, b.z],
        [b.x, y1 + top, b.z],
        [a.x, y0 + top, a.z],
      ];
      facing(mesh, quad, [under, under, rail, rail], [s[i].x * side, 0, s[i].z * side]);
    }
    if (!high) continue;
    // Underside, facing down.
    const l0 = { x: points[i - 1].x - s[i - 1].x * w, z: points[i - 1].z - s[i - 1].z * w };
    const r0 = { x: points[i - 1].x + s[i - 1].x * w, z: points[i - 1].z + s[i - 1].z * w };
    const l1 = { x: points[i].x - s[i].x * w, z: points[i].z - s[i].z * w };
    const r1 = { x: points[i].x + s[i].x * w, z: points[i].z + s[i].z * w };
    facing(
      mesh,
      [
        [l0.x, y0 - bottom, l0.z],
        [l1.x, y1 - bottom, l1.z],
        [r1.x, y1 - bottom, r1.z],
        [r0.x, y0 - bottom, r0.z],
      ],
      under,
      [0, -1, 0],
    );
  }
  // Piers every 30 m down to the ground or the bay floor, from 15 m in to 10 m short of the end.
  for (let along = 15; along <= edge.length - 10; along += 30) {
    if (along < from || along >= to) continue;
    const p = pointAlong(points, runs, along);
    const top = deckHeight(edge, along) - 0.6;
    const ground = Math.min(world.terrain.heightAt(p.x, p.z), 0) - 0.5;
    if (top - ground < 1.5) continue;
    mesh.box(p.x, (top + ground) / 2, p.z, Math.min(edge.width * 0.6, 4), top - ground, 1.2, pier);
  }
}

/** Octagonal patches at junctions so ribbons meet without notches. */
export function addJunction(mesh: MeshData, world: MillValley, node: Point, edges: Edge[]) {
  const top = edges.reduce((a, b) => (b.kind < a.kind ? b : a));
  if (top.deck || edges.some((e) => e.deck)) return;
  const radius = Math.max(...edges.filter((e) => roadColor(e) === roadColor(top)).map((e) => e.width)) / 2;
  if (radius < 1.2) return;
  const color = mix(roadColor(top), 0xffffff, 0.03);
  const ring = [];
  for (let k = 0; k < 8; k++) {
    const a = (-2 * Math.PI * k) / 8;
    ring.push({ x: node.x + Math.cos(a) * radius, z: node.z + Math.sin(a) * radius, t: 0 });
  }
  drapePolygon(mesh, world.terrain, lift[top.kind] - 0.004, ring, color, color);
}

/** A creek: a narrow blue ribbon just above the ground. */
export function addStream(mesh: MeshData, world: MillValley, points: Point[]) {
  const pts = densify(points, 5);
  ribbon(mesh, pts, 1.6, (x, z) => Math.max(world.terrain.heightAt(x, z), 0) + 0.07, 0x4f8ea3, 0, { terrain: world.terrain, raise: 0.07 });
}
