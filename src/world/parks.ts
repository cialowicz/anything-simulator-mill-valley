// Mill Valley's parks: sports pitches drawn with their sport's surface and lines, and its
// equipment (hoops, goals, nets, backstops); playgrounds covered in wood chips and filled
// with equipment, mapped or fitted to their size; and benches and picnic tables. Pieces
// are solid. Everything here is plain data and meshes, so it is tested without a GPU.
import { drapePolygon } from './drape';
import { MeshData, type Color } from './lowpoly';
import { Kind, closestOnSegment, pointInRing, type Edge, type MillValley, type Obstacle, type Point } from './map';
import { parkColliders, parkModel, propColliders, propModel, type ParkKind } from './models';
import { placeColliders, type Collider } from '../physics/world';
import { triangulate } from './triangulate';

export type PieceKind = ParkKind | 'bench' | 'picnicTable' | 'fountain';

export interface Piece {
  kind: PieceKind;
  x: number;
  z: number;
  /** Rotation about y: the model's front (−z) faces (−sin yaw, −cos yaw). */
  yaw: number;
  variant: number;
}

/** A rectangle: center, long side `length` along `angle` (radians from +x toward +z), short side `width`. */
export interface Rect {
  x: number;
  z: number;
  length: number;
  width: number;
  angle: number;
}

export interface Pitch {
  sport: string;
  ring: Point[];
  rect: Rect;
}

export interface Playground {
  name: string;
  ring: Point[];
  pieces: Piece[];
}

export interface ParkLayout {
  pitches: Pitch[];
  playgrounds: Playground[];
  /** Every piece: on pitches, in playgrounds and around the parks. */
  pieces: Piece[];
}

/** How much room each playground piece needs around its center. */
export const pieceRadius: Record<string, number> = {
  playStructure: 3.6,
  swings: 2.3,
  slide: 2.2,
  seesaw: 1.9,
  springRider: 0.6,
  sandbox: 2.2,
  climbingDome: 1.8,
  merryGoRound: 1.3,
  fitnessBars: 2,
};
const playgroundSet: ParkKind[] = ['playStructure', 'swings', 'slide', 'springRider', 'springRider', 'seesaw', 'sandbox', 'climbingDome', 'merryGoRound'];
const gap = 1;

const fountainColliders: Collider[] = [{ x: 0, z: 0, radius: 0.28, height: 0.95 }];

/** The smallest rectangle around a polygon, its long side first. */
export function minAreaRect(ring: Point[]): Rect {
  let best: Rect | null = null;
  let bestArea = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      b = ring[(i + 1) % ring.length];
    const angle = Math.atan2(b.z - a.z, b.x - a.x);
    const ux = Math.cos(angle),
      uz = Math.sin(angle);
    let u0 = Infinity,
      u1 = -Infinity,
      v0 = Infinity,
      v1 = -Infinity;
    for (const p of ring) {
      const u = p.x * ux + p.z * uz,
        v = -p.x * uz + p.z * ux;
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v0 = Math.min(v0, v);
      v1 = Math.max(v1, v);
    }
    const area = (u1 - u0) * (v1 - v0);
    if (area >= bestArea) continue;
    bestArea = area;
    const cu = (u0 + u1) / 2,
      cv = (v0 + v1) / 2;
    const long = u1 - u0 >= v1 - v0;
    best = {
      x: cu * ux - cv * uz,
      z: cu * uz + cv * ux,
      length: long ? u1 - u0 : v1 - v0,
      width: long ? v1 - v0 : u1 - u0,
      angle: long ? angle : angle + Math.PI / 2,
    };
  }
  return best!;
}

/** A point in a rectangle's own frame: `u` along its length, `v` across. */
export function rectPoint(r: Rect, u: number, v: number): Point {
  const c = Math.cos(r.angle),
    s = Math.sin(r.angle);
  return { x: r.x + u * c - v * s, z: r.z + u * s + v * c };
}

/** The yaw that turns a model's front (−z) toward a direction. */
const facing = (dx: number, dz: number) => Math.atan2(-dx, -dz);

function edgeDistance(ring: Point[], x: number, z: number) {
  let d = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) d = Math.min(d, closestOnSegment(x, z, ring[j], ring[i]).distance);
  return d;
}

function polygonArea(ring: Point[]) {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j].x * ring[i].z - ring[i].x * ring[j].z;
  return Math.abs(a) / 2;
}

const centroid = (ring: Point[]) => ({ x: ring.reduce((t, p) => t + p.x, 0) / ring.length, z: ring.reduce((t, p) => t + p.z, 0) / ring.length });

/** The equipment that stands on a pitch, by sport. */
function pitchPieces(p: Pitch, index: number): Piece[] {
  const r = p.rect;
  const along = { x: Math.cos(r.angle), z: Math.sin(r.angle) };
  const out: Piece[] = [];
  const put = (kind: PieceKind, u: number, v: number, yaw: number) => out.push({ kind, ...rectPoint(r, u, v), yaw, variant: index % 4 });
  switch (p.sport) {
    case 'tennis':
    case 'pickleball': {
      // Courts side by side across a wide pitch, each with a net across its middle.
      const courts = Math.max(1, Math.round(r.width / (p.sport === 'tennis' ? 17 : 10)));
      for (let k = 0; k < courts; k++) {
        const v = (k + 0.5 - courts / 2) * (r.width / courts);
        // The net model spans x: turn it so x runs across the court.
        put('tennisNet', 0, v, facing(along.x, along.z));
      }
      break;
    }
    case 'basketball': {
      // Hoops just past each baseline, facing the middle (one on a half court).
      const full = r.length >= 20;
      for (const end of full ? [-1, 1] : [1]) put('basketballHoop', end * (r.length / 2 + 0.3), 0, facing(-end * along.x, -end * along.z));
      break;
    }
    case 'soccer':
      for (const end of [-1, 1]) put('soccerGoal', end * (r.length / 2 - 0.2), 0, facing(-end * along.x, -end * along.z));
      break;
    case 'baseball':
    case 'softball': {
      // The backstop curves behind home plate (the model's +z side), the field ahead of it.
      const home = baseballHome(p);
      const yaw = facing(home.dir.x, home.dir.z);
      out.push({ kind: 'backstop', x: home.x, z: home.z, yaw, variant: index % 4 });
      // Bleachers beside the first-base line, facing the field.
      out.push({ kind: 'bleachers', x: home.x - home.dir.z * 9 - home.dir.x * 2, z: home.z + home.dir.x * 9 - home.dir.z * 2, yaw, variant: index % 4 });
      break;
    }
  }
  return out;
}

/** Home plate of a baseball pitch: at the narrow end, away from where the field fans out. */
function baseballHome(p: Pitch) {
  const r = p.rect;
  const c = centroid(p.ring);
  const along = { x: Math.cos(r.angle), z: Math.sin(r.angle) };
  // The ring's mass leans toward the outfield.
  const lean = (c.x - r.x) * along.x + (c.z - r.z) * along.z;
  const end = lean > 0 ? -1 : 1;
  const plate = rectPoint(r, end * (r.length / 2 - Math.min(8, r.length * 0.1)), 0);
  return { ...plate, dir: { x: -end * along.x, z: -end * along.z } };
}

/** Fits playground pieces into a ring, centered, each `gap` from the edge and the others. */
export function fitPlayground(ring: Point[], kinds: ParkKind[], angle: number, variant: number, mapped: Piece[] = []): Piece[] {
  const c = centroid(ring);
  const xs = ring.map((p) => p.x),
    zs = ring.map((p) => p.z);
  const placed: { x: number; z: number; r: number }[] = mapped.map((m) => ({ x: m.x, z: m.z, r: pieceRadius[m.kind] ?? 1 }));
  const out: Piece[] = [...mapped];
  const area = polygonArea(ring);
  // The big structure only where there's room for more than it.
  const set = area < 250 ? kinds.filter((k) => k !== 'playStructure') : kinds;
  for (const kind of set) {
    const r = pieceRadius[kind] ?? 1.5;
    let best: { x: number; z: number; d: number } | null = null;
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.75)
      for (let z = Math.min(...zs); z <= Math.max(...zs); z += 0.75) {
        if (!pointInRing(ring, x, z) || edgeDistance(ring, x, z) < r + gap) continue;
        if (placed.some((q) => Math.hypot(q.x - x, q.z - z) < q.r + r + gap)) continue;
        const d = Math.hypot(x - c.x, z - c.z);
        if (!best || d < best.d) best = { x, z, d };
      }
    if (!best) continue;
    placed.push({ x: best.x, z: best.z, r });
    // Lined up with the playground, alternating which way they face.
    out.push({ kind, x: best.x, z: best.z, yaw: -angle + (out.length % 2 ? Math.PI / 2 : -Math.PI / 2), variant: (variant + out.length) % 4 });
  }
  return out;
}

/** Lays out every pitch, playground, bench and picnic table on the map. */
export function layOutParks(world: MillValley): ParkLayout {
  const data = world.parks;
  const pieces: Piece[] = [];
  // A "tennis court" mapped shorter than 12 m (a practice wall's patch) is too small to draw as one.
  const pitches: Pitch[] = data.pitches
    .map((p) => ({ sport: p.sport, ring: p.ring, rect: minAreaRect(p.ring) }))
    .filter((p) => p.sport !== 'tennis' || p.rect.length >= 12);
  pitches.forEach((p, i) => pieces.push(...pitchPieces(p, i)));
  const mapped = data.items.filter((i) => i.kind !== 'bench' && i.kind !== 'picnicTable' && i.kind !== 'fountain');
  const playgrounds: Playground[] = data.playgrounds.map((g, i) => {
    const rect = minAreaRect(g.ring);
    const own = mapped.filter((m) => pointInRing(g.ring, m.x, m.z));
    // Mapped equipment stands where it is mapped, and the rest of the set fits around it.
    const fixed = own.map((m, k) => ({ kind: m.kind as ParkKind, x: m.x, z: m.z, yaw: -rect.angle + Math.PI / 2, variant: (i + k) % 4 }));
    const rest = [...playgroundSet];
    for (const f of fixed) if (rest.includes(f.kind)) rest.splice(rest.indexOf(f.kind), 1);
    const list = fitPlayground(g.ring, rest, rect.angle, i, fixed);
    return { name: g.name, ring: g.ring, pieces: list };
  });
  for (const g of playgrounds) pieces.push(...g.pieces);
  // Mapped equipment outside any playground still stands where it is mapped, if not in a road.
  for (const m of mapped)
    if (!playgrounds.some((g) => pointInRing(g.ring, m.x, m.z))) pieces.push({ kind: m.kind as ParkKind, ...besideRoads(world, m.x, m.z, pieceRadius[m.kind] ?? 1), yaw: 0, variant: 0 });
  // Mapped benches, tables and fountains, beside any road they're mapped in, facing the nearest path or street.
  for (const item of data.items) {
    if (item.kind !== 'bench' && item.kind !== 'picnicTable' && item.kind !== 'fountain') continue;
    const at = besideRoads(world, item.x, item.z, item.kind === 'picnicTable' ? 1.2 : 0.6);
    const near = world.streetNear(at.x, at.z, 15);
    pieces.push({ kind: item.kind, ...at, yaw: near ? facing(near.x - at.x, near.z - at.z) : 0, variant: 0 });
  }
  // Parks short of benches get them beside their paths, and picnic tables on open grass.
  const clear = (x: number, z: number, r: number) =>
    world.terrain.heightAt(x, z) > world.waterLevel + 0.5 &&
    !world.roadAt(x, z) &&
    !world.buildingNear(x, z, r) &&
    world.solid(x, z, r, world.terrain.heightAt(x, z) + 0.2, world.terrain.heightAt(x, z) + 2) === null &&
    !pieces.some((p) => Math.hypot(p.x - x, p.z - z) < r + (pieceRadius[p.kind] ?? 1) + 1) &&
    !pitches.some((p) => pointInRing(p.ring, x, z)) &&
    !playgrounds.some((g) => pointInRing(g.ring, x, z));
  for (const park of data.areas) {
    const area = polygonArea(park.ring);
    const has = data.items.filter((i) => i.kind === 'bench' && pointInRing(park.ring, i.x, i.z)).length;
    let benches = has;
    const want = Math.min(12, Math.floor(area / 1500));
    for (const e of world.edges) {
      if (benches >= want) break;
      if (e.kind !== Kind.Footway && e.kind !== Kind.Path) continue;
      for (let d = 10; d < e.length - 5 && benches < want; d += 40) {
        const p = world.along(e, d);
        const x = p.x - p.dz * (e.width / 2 + 1.4),
          z = p.z + p.dx * (e.width / 2 + 1.4);
        if (!pointInRing(park.ring, x, z) || !clear(x, z, 1)) continue;
        pieces.push({ kind: 'bench', x, z, yaw: facing(p.dz, -p.dx), variant: 0 });
        benches++;
      }
    }
    let tables = 0;
    const wantTables = Math.min(6, Math.floor(area / 2500));
    const xs = park.ring.map((p) => p.x),
      zs = park.ring.map((p) => p.z);
    for (let x = Math.min(...xs) + 6; x < Math.max(...xs) && tables < wantTables; x += 14)
      for (let z = Math.min(...zs) + 6; z < Math.max(...zs) && tables < wantTables; z += 14) {
        if (!pointInRing(park.ring, x, z) || edgeDistance(park.ring, x, z) < 4 || !clear(x, z, 2.5)) continue;
        if (world.roadAt(x + 4, z) || world.roadAt(x - 4, z) || world.roadAt(x, z + 4) || world.roadAt(x, z - 4)) continue;
        pieces.push({ kind: 'picnicTable', x, z, yaw: (x * 0.37 + z * 0.11) % Math.PI, variant: 0 });
        tables++;
      }
  }
  return { pitches, playgrounds, pieces };
}

/** Ways a car drives along: nothing mapped may stand in them. */
const drivable = (e: Edge) => e.kind <= Kind.Track || e.kind === Kind.Link;

/**
 * (x, z), or, if something `r` m across stands there in a road you can drive, the nearest spot
 * beside it: the map puts the odd drinking fountain in the middle of a fire road.
 */
export function besideRoads(world: MillValley, x: number, z: number, r: number): Point {
  const clear = r + 0.5;
  let at = { x, z };
  for (let tries = 0; tries < 4; tries++) {
    let worst: { edge: Edge; x: number; z: number; distance: number } | null = null;
    for (let k = 0; k <= 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const edge = world.roadAt(at.x + (k ? Math.cos(a) * clear : 0), at.z + (k ? Math.sin(a) * clear : 0));
      if (!edge || !drivable(edge)) continue;
      for (let i = 1; i < edge.points.length; i++) {
        const c = closestOnSegment(at.x, at.z, edge.points[i - 1], edge.points[i]);
        if (c.distance < edge.width / 2 + clear && (!worst || c.distance - edge.width / 2 < worst.distance - worst.edge.width / 2)) worst = { edge, x: c.x, z: c.z, distance: c.distance };
      }
    }
    if (!worst) return at;
    // Straight out from the road's middle, to its side; dead on the middle line, out to its right.
    const seg = worst.edge.points;
    let ux = at.x - worst.x,
      uz = at.z - worst.z;
    let l = Math.hypot(ux, uz);
    if (l < 1e-3) {
      const b = seg[1],
        a = seg[0];
      const m = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      [ux, uz, l] = [-(b.z - a.z) / m, (b.x - a.x) / m, 1];
    }
    const out = worst.edge.width / 2 + clear;
    at = { x: worst.x + (ux / l) * out, z: worst.z + (uz / l) * out };
  }
  return at;
}

/** A piece's solid parts in its own frame. */
export function pieceColliders(kind: PieceKind): Collider[] {
  if (kind === 'bench' || kind === 'picnicTable') return propColliders(kind);
  if (kind === 'fountain') return fountainColliders;
  return parkColliders(kind);
}

/** Solid parts of every piece, in world coordinates, with their tops as heights. */
export function pieceObstacles(piece: Piece, groundY: number): Obstacle[] {
  return placeColliders(pieceColliders(piece.kind), piece.x, piece.z, piece.yaw, groundY);
}

/** A spatial index of every piece's colliders. */
export class ParkObstacles {
  private cells = new Map<number, Obstacle[]>();
  constructor(layout: ParkLayout, ground: (x: number, z: number) => number) {
    for (const p of layout.pieces)
      for (const o of pieceObstacles(p, ground(p.x, p.z))) {
        const key = Math.floor(o.x / 20) * 100000 + Math.floor(o.z / 20);
        let list = this.cells.get(key);
        if (!list) this.cells.set(key, (list = []));
        list.push(o);
      }
  }

  near(x: number, z: number, radius: number): Obstacle[] {
    const out: Obstacle[] = [];
    for (let gx = Math.floor((x - radius - 4) / 20); gx <= Math.floor((x + radius + 4) / 20); gx++)
      for (let gz = Math.floor((z - radius - 4) / 20); gz <= Math.floor((z + radius + 4) / 20); gz++)
        for (const o of this.cells.get(gx * 100000 + gz) ?? []) if (Math.hypot(o.x - x, o.z - z) < radius + o.radius + 4) out.push(o);
    return out;
  }
}

// ---------------------------------------------------------------------------------------
// Meshes

const colors = {
  chips: 0xb08a5a,
  chipsLight: 0xc49c68,
  tennis: 0x3f7f5a,
  tennisOut: 0xa8553a,
  asphalt: 0x4c5056,
  concrete: 0xa9a59c,
  grass: 0x5f9a45,
  dirt: 0xb98656,
  line: 0xf4f1ea,
  four: 0x6f7a86,
};

/** Drapes any simple polygon (triangulated) onto the terrain, at depth `layer` (see `MeshData.polygon`). */
function drapeShape(mesh: MeshData, world: MillValley, raise: number, layer: number, ring: Point[], low: Color, high = low) {
  for (const [a, b, c] of triangulate(ring)) {
    let tri = [ring[a], ring[b], ring[c]];
    const up = (tri[1].z - tri[0].z) * (tri[2].x - tri[0].x) - (tri[1].x - tri[0].x) * (tri[2].z - tri[0].z);
    if (up < 0) tri = tri.reverse();
    drapePolygon(
      mesh,
      world.terrain,
      raise,
      tri.map((p, i) => ({ x: p.x, z: p.z, t: i / 2 })),
      low,
      high,
      [layer, layer],
    );
  }
}

/** A painted strip from `a` to `b`, `w` wide, in a rectangle's frame. */
function strip(r: Rect, a: [number, number], b: [number, number], w: number): Point[] {
  const du = b[0] - a[0],
    dv = b[1] - a[1];
  const l = Math.hypot(du, dv) || 1;
  const nu = (-dv / l) * (w / 2),
    nv = (du / l) * (w / 2);
  return [rectPoint(r, a[0] + nu, a[1] + nv), rectPoint(r, b[0] + nu, b[1] + nv), rectPoint(r, b[0] - nu, b[1] - nv), rectPoint(r, a[0] - nu, a[1] - nv)];
}

/** A rectangle's outline as strips, in its own frame. */
function outline(r: Rect, u0: number, v0: number, u1: number, v1: number, w = 0.08) {
  return [strip(r, [u0, v0], [u1, v0], w), strip(r, [u1, v0], [u1, v1], w), strip(r, [u1, v1], [u0, v1], w), strip(r, [u0, v1], [u0, v0], w)];
}

function circle(r: Rect, u: number, v: number, radius: number, w = 0.08, sides = 20) {
  const out: Point[][] = [];
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2,
      a1 = ((i + 1) / sides) * Math.PI * 2;
    out.push(strip(r, [u + Math.cos(a0) * radius, v + Math.sin(a0) * radius], [u + Math.cos(a1) * radius, v + Math.sin(a1) * radius], w));
  }
  return out;
}

/** The painted lines of a pitch, as quads, and the colors under them. */
export function pitchPaint(p: Pitch): { surface: Color; edge?: Color; lines: Point[][]; patches: { ring: Point[]; color: Color }[] } {
  const r = p.rect;
  const L = r.length / 2,
    W = r.width / 2;
  const lines: Point[][] = [];
  const patches: { ring: Point[]; color: Color }[] = [];
  switch (p.sport) {
    case 'tennis':
    case 'pickleball': {
      const courts = Math.max(1, Math.round(r.width / (p.sport === 'tennis' ? 17 : 10)));
      const cw = r.width / courts;
      for (let k = 0; k < courts; k++) {
        const v = (k + 0.5 - courts / 2) * cw;
        // Scaled to fit: a tennis court is 23.77 × 10.97 m, its singles lines 8.23 m apart.
        const hl = Math.min(23.77, r.length - 2) / 2,
          hw = Math.min(10.97, cw - 2) / 2;
        const inner = hw * (8.23 / 10.97);
        const service = hl * (6.4 / 11.885);
        patches.push({ ring: [rectPoint(r, -hl, v - hw), rectPoint(r, hl, v - hw), rectPoint(r, hl, v + hw), rectPoint(r, -hl, v + hw)], color: colors.tennis });
        lines.push(...outline(r, -hl, v - hw, hl, v + hw));
        lines.push(strip(r, [-hl, v - inner], [hl, v - inner], 0.06), strip(r, [-hl, v + inner], [hl, v + inner], 0.06));
        lines.push(strip(r, [-service, v - inner], [-service, v + inner], 0.06), strip(r, [service, v - inner], [service, v + inner], 0.06));
        lines.push(strip(r, [-service, v], [service, v], 0.06));
      }
      return { surface: colors.tennisOut, lines, patches };
    }
    case 'basketball': {
      const hl = L - 0.6,
        hw = W - 0.6;
      lines.push(...outline(r, -hl, -hw, hl, hw));
      if (r.length >= 20) {
        lines.push(strip(r, [0, -hw], [0, hw], 0.08));
        lines.push(...circle(r, 0, 0, 1.8));
      }
      for (const end of r.length >= 20 ? [-1, 1] : [1]) {
        const base = end * hl,
          key = end * (hl - 5.8);
        patches.push({ ring: [rectPoint(r, Math.min(base, key), -2.45), rectPoint(r, Math.max(base, key), -2.45), rectPoint(r, Math.max(base, key), 2.45), rectPoint(r, Math.min(base, key), 2.45)], color: 0x8a3b2e });
        lines.push(...outline(r, Math.min(base, key), -2.45, Math.max(base, key), 2.45));
        lines.push(...circle(r, key, 0, 1.8).slice(0, 20));
      }
      return { surface: colors.asphalt, lines, patches };
    }
    case 'soccer':
    case 'american_football': {
      const hl = L - 1,
        hw = W - 1;
      lines.push(...outline(r, -hl, -hw, hl, hw, 0.12));
      lines.push(strip(r, [0, -hw], [0, hw], 0.12));
      if (p.sport === 'soccer') {
        lines.push(...circle(r, 0, 0, Math.min(9.15, hw * 0.5), 0.12));
        for (const end of [-1, 1]) {
          const depth = Math.min(16.5, hl * 0.3),
            half = Math.min(20.15, hw * 0.6);
          lines.push(...outline(r, end * hl, -half, end * (hl - depth), half, 0.12));
        }
      } else for (let u = -hl + hl / 5; u < hl - 1; u += hl / 5) lines.push(strip(r, [u, -hw], [u, hw], 0.12));
      return { surface: colors.grass, lines, patches };
    }
    case 'baseball':
    case 'softball': {
      const home = baseballHome(p);
      // Rotate the frame so u runs from home toward center field.
      const frame: Rect = { x: home.x, z: home.z, length: 0, width: 0, angle: Math.atan2(home.dir.z, home.dir.x) };
      const side = Math.min(p.sport === 'softball' ? 18.3 : 27.4, r.width * 0.45, r.length * 0.45);
      const d = side / Math.SQRT2;
      // The dirt infield, from home around past the bases.
      const fan: Point[] = [rectPoint(frame, -1.5, 0)];
      for (let k = 0; k <= 12; k++) {
        const a = -Math.PI / 4 + (k / 12) * (Math.PI / 2);
        fan.push(rectPoint(frame, Math.cos(a) * d * 1.55, Math.sin(a) * d * 1.55));
      }
      patches.push({ ring: fan, color: colors.dirt });
      // Grass in the middle of the diamond.
      patches.push({ ring: [rectPoint(frame, d * 0.35, 0), rectPoint(frame, d, -d * 0.62), rectPoint(frame, d * 1.62, 0), rectPoint(frame, d, d * 0.62)], color: colors.grass });
      for (const [u, v] of [
        [0, 0],
        [d, -d],
        [2 * d, 0],
        [d, d],
      ])
        lines.push(strip(frame, [u - 0.2, v], [u + 0.2, v], 0.4));
      // Foul lines out to the edge of the pitch.
      const reach = Math.min(r.length, r.width) * 0.65;
      lines.push(strip(frame, [0, 0], [reach * Math.SQRT1_2, -reach * Math.SQRT1_2], 0.1), strip(frame, [0, 0], [reach * Math.SQRT1_2, reach * Math.SQRT1_2], 0.1));
      patches.push({ ring: circle(frame, d, 0, 1.4, 0.01, 10).map((q) => q[0]), color: colors.dirt });
      return { surface: colors.grass, lines, patches };
    }
    case 'four_square': {
      const s = Math.min(r.length, r.width) / 2 - 0.3;
      lines.push(...outline(r, -s, -s, s, s), strip(r, [0, -s], [0, s], 0.08), strip(r, [-s, 0], [s, 0], 0.08));
      return { surface: colors.four, lines, patches };
    }
    case 'skateboard':
      return { surface: colors.concrete, lines, patches };
    default:
      return { surface: 0x6ea34f, lines, patches };
  }
}

/** Pitches and playground surfaces near a point, draped on the terrain. */
export function parkGround(world: MillValley, layout: ParkLayout, inside: (p: Point) => boolean): MeshData {
  const mesh = new MeshData();
  for (const p of layout.pitches) {
    if (!inside(p.rect)) continue;
    const paint = pitchPaint(p);
    drapeShape(mesh, world, 0.05, 2, p.ring, paint.surface);
    for (const patch of paint.patches) drapeShape(mesh, world, 0.06, 4, patch.ring, patch.color);
    for (const line of paint.lines) drapeShape(mesh, world, 0.07, 6, line, colors.line);
  }
  for (const g of layout.playgrounds) {
    if (!inside(centroid(g.ring))) continue;
    drapeShape(mesh, world, 0.05, 2, g.ring, colors.chips, colors.chipsLight);
  }
  return mesh;
}

/** A piece's model. */
export function pieceModel(piece: Piece): MeshData {
  if (piece.kind === 'bench' || piece.kind === 'picnicTable') return propModel(piece.kind);
  if (piece.kind === 'fountain') {
    const m = new MeshData();
    m.cylinder([0, 0, 0], [0, 0.85, 0], 0.18, 0.15, 8, { bottom: 0x6c7176, top: 0x9aa0a5 });
    m.cylinder([0, 0.85, 0], [0, 0.95, 0], 0.28, 0.28, 8, 0xa7adb2);
    return m;
  }
  return parkModel(piece.kind, piece.variant);
}
