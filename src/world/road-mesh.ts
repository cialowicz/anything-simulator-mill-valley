// Road, trail and runway ribbons draped on the terrain, with junction patches, painted
// center lines, bridge decks on piers, creeks and the airfield markings.
import { MeshData, mix, shade, type Color, type Vec3 } from './lowpoly';
import { apronLift, Kind, roadLift, type Airfield, type Edge, type MillValley, type Point } from './map';
import { detailHash, latticeNoise } from '../gameplay/surface-detail';
import { signedArea } from './triangulate';
import { facing } from './building-mesh';
import { drapePolygon } from './drape';
import { laneLines } from './lanes';
import { addArch } from './inlet-arch';
import { bridgeRules, deckHalf, deckHeight } from './bridges';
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

/** Large panels on the level apron. The four surveyed corners run along
 * the runway side and back along the hangars. Share edges without decals. */
export function apronMesh(af: Airfield) {
  const mesh = new MeshData();
  const y = af.apronElevation + apronLift;
  addPanels(mesh, af.richardson?.apron ?? af.apron, y);
  if (af.richardson) addPanels(mesh, af.richardson.bay, y);
  return mesh;
}

function addPanels(mesh: MeshData, corners: Point[], y: number) {
  if (corners.length !== 4) {
    const ring = corners.map((p): Vec3 => [p.x, y, p.z]);
    mesh.outline(signedArea(corners) > 0 ? ring.reverse() : ring, 0x6a6e70);
    return;
  }
  const [a, b, c, d] = corners;
  const along = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z) / 6));
  const across = Math.max(1, Math.round(Math.hypot(d.x - a.x, d.z - a.z) / 6));
  const reverse = signedArea(corners) > 0;
  const at = (i: number, j: number): Vec3 => {
    const u = i / along, v = j / across;
    const interpolate = (k: 'x' | 'z') =>
      (a[k] * (1 - u) + b[k] * u) * (1 - v) + (d[k] * (1 - u) + c[k] * u) * v;
    return [interpolate('x'), y, interpolate('z')];
  };
  for (let i = 0; i < along; i++) for (let j = 0; j < across; j++) {
    const points = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
    const tone = (detailHash(i, j) - 0.5) * 0.085;
    mesh.polygon(reverse ? points.reverse() : points, shade(0x6a6e70, tone));
  }
}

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

/**
 * Adds one road edge: ribbon, center lines and (for bridges) deck, rails and piers. With a
 * `range`, only the stretch from `range.from` to `range.to` meters along it (one chunk's piece,
 * see `edgePieces`); the pieces of a road meet exactly and together draw the whole road.
 */
export function addRoad(mesh: MeshData, world: MillValley, edge: Edge, range?: { from: number; to: number }) {
  if (edge.ridge) return;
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
  if (edge.trailSections) {
    for (const section of edge.trailSections) {
      const start = Math.max(from, section.from), end = Math.min(to, section.to);
      if (end - start > 1e-6) ribbon(mesh, slice(points, runs, start, end).points, edge.width, surface, color, 0, drape);
    }
    return;
  }
  const startVertex = mesh.vertexCount;
  ribbon(mesh, points, edge.width, surface, color, 0, drape);
  if (edge.name === 'Taxiway') {
    // Vary only the pavement, before adding paint. World coordinates keep
    // the tint continuous where the terrain cuts a taxiway into chunks.
    for (let i = startVertex; i < mesh.vertexCount; i++) {
      const x = mesh.positions[3 * i], z = mesh.positions[3 * i + 2];
      const wear = Math.round(17 * (latticeNoise(x / 6, z / 6) - 0.5));
      for (let k = 0; k < 3; k++) mesh.colors[4 * i + k] += wear;
    }
  }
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
 * A bridge's shoulders, sidewalks, railings and underside along `points` (`runs` meters along
 * it), and its piers from `from` up to `to` meters along, so a bridge drawn in pieces gets each
 * once. The railings are the map's own (`MillValley.railsOf`), the ones that stop you.
 */
function addBridge(mesh: MeshData, world: MillValley, edge: Edge, points: Point[], runs: number[], from: number, to: number) {
  // Wooden railings on trail and dirt bridges, concrete on roads.
  const rustic = edge.unpaved || edge.kind >= Kind.Track;
  const rail = rustic ? 0x8a6440 : 0xb9b4a8,
    under = rustic ? 0x6b4c31 : 0x6f6d68,
    pier = 0x9c978c;
  const thick = rustic ? bridgeRules.rail.trail.thick : bridgeRules.rail.road.thick;
  const s = sides(points);
  const lanes = edge.width / 2,
    shoulder = edge.shoulder ?? 0,
    sidewalk = edge.sidewalk ?? 0;
  const w = deckHalf(edge) + thick;
  const deck = (_x: number, _z: number, i: number) => deckHeight(edge, runs[i]);
  // Shoulders outside a white edge line, then the sidewalks up on their curbs, reaching under the railings.
  if (shoulder) {
    for (const side of [-1, 1]) {
      ribbon(mesh, points, shoulder, deck, roadColor(edge), side * (lanes + shoulder / 2));
      ribbon(mesh, points, 0.15, (x, z, i) => deck(x, z, i) + 0.02, 0xe8e6df, side * (lanes - 0.15), undefined, paintLayers);
    }
  }
  if (sidewalk) {
    const curb = (x: number, z: number, i: number) => deck(x, z, i) + bridgeRules.curb;
    for (const side of [-1, 1]) ribbon(mesh, points, sidewalk + thick, curb, 0xb4afa4, side * (lanes + shoulder + (sidewalk + thick) / 2));
    const inner = lanes + shoulder;
    for (let i = 1; i < points.length; i++) {
      const y0 = deck(0, 0, i - 1),
        y1 = deck(0, 0, i);
      for (const side of [-1, 1]) {
        const a = { x: points[i - 1].x + s[i - 1].x * inner * side, z: points[i - 1].z + s[i - 1].z * inner * side };
        const b = { x: points[i].x + s[i].x * inner * side, z: points[i].z + s[i].z * inner * side };
        facing(
          mesh,
          [
            [a.x, y0, a.z],
            [b.x, y1, b.z],
            [b.x, y1 + bridgeRules.curb, b.z],
            [a.x, y0 + bridgeRules.curb, a.z],
          ],
          0x9d988e,
          [-s[i].x * side, 0, -s[i].z * side],
        );
      }
    }
  }
  // How far the deck stands above what's under it at (x, z), at height y.
  const high = (x: number, z: number, y: number) => y - Math.max(world.terrain.heightAt(x, z), -50) > 1;
  for (let i = 1; i < points.length; i++) {
    const y0 = deckHeight(edge, runs[i - 1]),
      y1 = deckHeight(edge, runs[i]);
    const mid = { x: (points[i - 1].x + points[i].x) / 2, z: (points[i - 1].z + points[i].z) / 2 };
    if (!high(mid.x, mid.z, (y0 + y1) / 2)) continue;
    // Underside, facing down, out to the railings' outer faces.
    const l0 = { x: points[i - 1].x - s[i - 1].x * w, z: points[i - 1].z - s[i - 1].z * w };
    const r0 = { x: points[i - 1].x + s[i - 1].x * w, z: points[i - 1].z + s[i - 1].z * w };
    const l1 = { x: points[i].x - s[i].x * w, z: points[i].z - s[i].z * w };
    const r1 = { x: points[i].x + s[i].x * w, z: points[i].z + s[i].z * w };
    facing(
      mesh,
      [
        [l0.x, y0 - 0.6, l0.z],
        [l1.x, y1 - 0.6, l1.z],
        [r1.x, y1 - 0.6, r1.z],
        [r0.x, y0 - 0.6, r0.z],
      ],
      under,
      [0, -1, 0],
    );
  }
  // The railings beside this piece: inner face, outer face (down over the deck's edge), top,
  // and an end wherever one stops.
  const ends = new Map<string, number>();
  const key = (x: number, z: number) => `${Math.round(x * 100)},${Math.round(z * 100)}`;
  for (const r of world.railsOf(edge)) for (const k of [key(r.ax, r.az), key(r.bx, r.bz)]) ends.set(k, (ends.get(k) ?? 0) + 1);
  for (const whole of world.railsOf(edge)) {
    // Only the part beside this piece of road (a cross wall, all at one point along, goes with the piece it starts).
    const lo = Math.min(whole.alongA, whole.alongB),
      hi = Math.max(whole.alongA, whole.alongB);
    if (hi - lo < 1e-9 ? lo < from || lo >= to : hi <= from || lo >= to) continue;
    const span = whole.alongB - whole.alongA;
    const t0 = span ? Math.max(0, Math.min(1, ((span > 0 ? from : to) - whole.alongA) / span)) : 0,
      t1 = span ? Math.max(0, Math.min(1, ((span > 0 ? to : from) - whole.alongA) / span)) : 1;
    const at = (t: number) => ({ x: whole.ax + (whole.bx - whole.ax) * t, z: whole.az + (whole.bz - whole.az) * t, y: whole.ya + (whole.yb - whole.ya) * t });
    const p0 = at(t0),
      p1 = at(t1);
    const r = { ...whole, ax: p0.x, az: p0.z, ya: p0.y, bx: p1.x, bz: p1.z, yb: p1.y };
    const ox = r.nx * r.half,
      oz = r.nz * r.half;
    const bottom = high((r.ax + r.bx) / 2, (r.az + r.bz) / 2, (r.ya + r.yb) / 2) ? 0.6 : 0.12;
    const ia = [r.ax - ox, r.az - oz],
      ib = [r.bx - ox, r.bz - oz],
      oa = [r.ax + ox, r.az + oz],
      ob = [r.bx + ox, r.bz + oz];
    const ta = r.ya + r.top,
      tb = r.yb + r.top;
    facing(
      mesh,
      [
        [ia[0], r.ya, ia[1]],
        [ib[0], r.yb, ib[1]],
        [ib[0], tb, ib[1]],
        [ia[0], ta, ia[1]],
      ],
      rail,
      [-r.nx, 0, -r.nz],
    );
    facing(
      mesh,
      [
        [oa[0], r.ya - bottom, oa[1]],
        [ob[0], r.yb - bottom, ob[1]],
        [ob[0], tb, ob[1]],
        [oa[0], ta, oa[1]],
      ],
      [under, under, rail, rail],
      [r.nx, 0, r.nz],
    );
    facing(
      mesh,
      [
        [ia[0], ta, ia[1]],
        [ib[0], tb, ib[1]],
        [ob[0], tb, ob[1]],
        [oa[0], ta, oa[1]],
      ],
      mix(rail, 0xffffff, 0.08),
      [0, 1, 0],
    );
    for (const [x, z, y, ix, iz, outx, outz, dir, cut] of [
      [r.ax, r.az, r.ya, ia[0], ia[1], oa[0], oa[1], -1, t0 > 0],
      [r.bx, r.bz, r.yb, ib[0], ib[1], ob[0], ob[1], 1, t1 < 1],
    ] as const) {
      // An end only where the railing stops, not where the next piece of road carries it on.
      if (cut || (ends.get(key(x, z)) ?? 0) > 1) continue;
      const len = Math.hypot(r.bx - r.ax, r.bz - r.az) || 1;
      facing(
        mesh,
        [
          [ix, y - bottom, iz],
          [outx, y - bottom, outz],
          [outx, y + r.top, outz],
          [ix, y + r.top, iz],
        ],
        rail,
        [((r.bx - r.ax) / len) * dir, 0, ((r.bz - r.az) / len) * dir],
      );
    }
  }
  if (world.inletArch?.edge === edge) addArch(mesh, world.inletArch, from, to);
  // Piers and spiral ramps' columns, down into the ground or the bay floor (see bridges.ts).
  for (const p of world.piersOf(edge)) {
    if (p.along < from || p.along >= to) continue;
    const ring = (y: number, width: number, depth: number, slope = false): Vec3[] => {
      const corner = (l: number, w: number): Vec3 => {
        const along = l * depth / 2, across = w * width / 2;
        const h = slope ? y + deckHeight(edge, p.along + along) - bridgeRules.rail.below : y;
        return [p.x + p.ux * along - p.uz * across, h, p.z + p.uz * along + p.ux * across];
      };
      return [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
    };
    // Sink the downhill corners too, and let the bearing enter the sloping
    // slab slightly so there is no strip of daylight at the joint.
    const foot = ring(p.foot, p.wide, p.thick);
    for (const v of foot) v[1] = world.terrain.heightAt(v[0], v[2]) - bridgeRules.pier.foot;
    if (!p.capWidth) {
      mesh.loft([foot, ring(0.08, p.wide, p.thick, true)], pier);
      continue;
    }
    const highFoot = Math.max(p.foot, ...foot.map(v => v[1]));
    const base = Math.min(p.top - 10, Math.max(highFoot + 1.7, world.waterLevel + 0.75));
    const neck = p.wide * 0.66;
    mesh.tube([
      foot, ring(base, p.wide, p.thick),
      ring(base + 0.9, p.wide * 0.89, p.thick * 0.89),
      ring(-4.6, neck, p.thick * 0.63, true),
      ring(-1.35, p.capWidth, p.thick * 0.88, true),
      ring(-0.45, p.capWidth, p.thick * 0.88, true),
      ring(-0.32, p.capWidth * 0.88, p.thick * 0.72, true),
      ring(0.1, p.capWidth * 0.88, p.thick * 0.72, true),
    ], segment => {
      if (segment <= 0) return 0x706d62;
      if (segment >= 5) return 0x514f49;
      if (segment === 3) return 0x858278;
      return pier;
    });
  }
  if (from <= 0)
    for (const c of world.spiralsOf(edge)) {
      const foot = world.terrain.heightAt(c.x, c.z) - bridgeRules.pier.foot;
      mesh.cylinder([c.x, foot, c.z], [c.x, c.top, c.z], 0.5, 0.5, 10, pier);
      for (const a of c.arms) mesh.cylinder([c.x, a.y - 0.15, c.z], [a.x, a.y - 0.15, a.z], 0.2, 0.15, 6, pier);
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
