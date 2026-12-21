// Lagunitas Ridge. Only the approach and the turnaround carry public traffic.
// The timed loop has its own roadbed and can cross the approach at another height.
import { RaceAccess, turnRadius } from './race-access';
import { groveStyle } from './redwood-groves';
import { treeModel, treeFarModel } from './models/nature';
import type { Tree } from './trees';
import plans from '../../docs/formula-racing/spectators.csv?raw';
import { V3 } from '../physics/math';
import { boxCollider, obstacleContact, placeColliders, type Contact, type GroundHit, type Obstacle } from '../physics/world';
import { buildEdge, closestOnSegment, Kind, Grid, type Edge, type Point, type Terrain } from './map';
import { branchIndex, barrier, curb, cushion, hasCurb, offset, Profile, pit, runoff, span, tunnel, widthAt, type Station } from './ridge-profile';

const clamp = (n: number) => Math.max(0, Math.min(n, 1));
const radius = (x: number, z: number, p: Point) => Math.hypot(x - p.x, z - p.z);
export const loop = { x: -5593, z: -4052, y: 367.65 };
export const plaza = { x: -5621, z: -4085, y: loop.y };
export const teamColors = [0x147f78, 0xb13d32, 0x356797, 0xe69634, 0x39454e, 0x89a046];
export const apron = { start: 460, end: 660, edge: 44 };

// Taper the earthworks into the existing verge beyond the service area.
function pitGround(s: number) {
  const extra = clamp(1 + Math.min(s - apron.start, apron.end - s) / 40);
  return Math.max(pitEdge(s) + 12 * pit(s), apron.edge * extra);
}
// Beside the asphalt: a hard-packed, swept verge, then gravel that holds a car (specs/82-driving-model.md#the-circuits-edges).
const verge: Partial<GroundHit> = { dry: true, grip: 0.9 };
const gravelBed: Partial<GroundHit> = { surface: 'sand', grip: 0.45, drag: 0.6, tread: 0.3 };
const flat = (y: number): GroundHit => ({ y, normal: new V3(0, 1, 0), surface: 'pavement' });
type Projection = NonNullable<ReturnType<Profile['project']>>;
function road(p: Projection, paved = true): GroundHit {
  return { y: p.y, normal: new V3(-p.dx * p.grade, 1, -p.dz * p.grade).normalize(), surface: paved ? 'pavement' : 'dirt' };
}

// Round each crest across the tire path and between adjacent panels. Both
// the displacement and its slope vanish at the edges, avoiding a step into
// the spring damper. The gradient also tilts the tire's contact plane.
function curbHit(p: Projection, points: Station[], across: number): GroundHit | undefined {
  const a = points[p.index], b = points[p.index + 1], side = Math.sign(p.d);
  if (!hasCurb(a, b, side)) return;
  const u = Math.PI * p.t, v = Math.PI * across / curb.width;
  const along = Math.sin(u) ** 2, cross = Math.sin(v) ** 2;
  const height = curb.height * along * cross;
  const grade = p.grade + Math.PI * curb.height * cross * Math.sin(2 * u) / (b.s - a.s);
  const bank = side * Math.PI * curb.height * along * Math.sin(2 * v) / curb.width;
  const normal = new V3(-p.dx * grade + p.dz * bank, 1, -p.dz * grade - p.dx * bank).normalize();
  return { y: p.y + height, normal, surface: 'pavement', dry: true };
}

export function pitEdge(s: number) {
  return widthAt(s) + 14.2 * pit(s);
}

function smooth(points: Point[]) {
  const blend = (a: Point, b: Point) => ({ x: 0.75 * a.x + 0.25 * b.x, z: 0.75 * a.z + 0.25 * b.z });
  return [points[0], ...points.slice(1).flatMap((b, i) => [blend(points[i], b), blend(b, points[i])]), points[points.length - 1]];
}

function trails() {
  const groups = new Map<string, Point[]>();
  const stops = [];
  for (const row of plans.trim().split(/\r?\n/).slice(1)) {
    const [kind, name, x, z] = row.split(',');
    const p = { x: +x, z: +z };
    if (kind === 'bikes') {
      stops.push({ ...(name === 'paddock' ? { x: -5614, z: -4069 } : p), name, count: name === 'paddock' ? 3 : name === 'garages' ? 2 : 1 });
    } else if (kind !== 'stand') {
      const key = kind + '/' + name;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(p);
    }
  }
  const paths = [...groups].map(([key, points]) => {
    const [kind, name] = key.split('/');
    return { kind, name, points: smooth(points) };
  });
  return { stops, paths };
}

// Widest branch in any rendering detail, before each individual tree's
// spread, wind and grove style. Cache per model, not per tree.
const crowns = new Map<string, number>();
function branchReach(t: Tree) {
  const key = t.kind + t.variant;
  let reach = crowns.get(key);
  if (reach === undefined) {
    reach = 0;
    for (const m of [treeModel(t.kind, t.variant), treeModel(t.kind, t.variant, true), treeFarModel(t.kind, t.variant)]) {
      for (let i = 0; i < m.positions.length; i += 3)
        reach = Math.max(reach, Math.hypot(m.positions[i], m.positions[i + 2]));
    }
    crowns.set(key, reach);
  }
  const r = reach * t.spread;
  if (t.kind !== 'redwood') return r;
  const style = groveStyle(t.x, t.z, t.height);
  return r * Math.max(1, style.width) + t.height * Math.abs(style.lean);
}

export class Lagunitas {
  readonly lap = new Profile(true);
  readonly access = new Profile(false);
  readonly stands = [
    { name: 'Grid', s: 566, d: -25, length: 86, rows: 9 },
    { name: 'Braking', s: 832, d: -24, length: 48, rows: 6 },
    { name: 'Crest', s: 1630, d: 42, length: 36, rows: 5 },
    { name: 'Kent', s: 2930, d: 54, length: 48, rows: 6 },
    { name: 'Ravine', s: 4730, d: 30, length: 30, rows: 5 },
  ].map(a => {
    const p = this.lap.at(a.s, a.d);
    return { ...a, ...p, y: p.y + (a.d < 0 ? 1.2 : 4), yaw: p.yaw + Math.sign(a.d) * Math.PI / 2 };
  });
  readonly routes: RaceAccess;
  readonly firstRoad: number;
  readonly closedTrails = new Set<Edge>();
  readonly paths;
  readonly stops;
  readonly bikes;
  readonly car = this.lap.at(540, 16);
  readonly arrival = this.lap.at(540, 18.5);
  /** The board of vehicles by the pit lane, and where in the lane one waits for you, the first free (specs/83-ridge-lap-times.md#any-vehicle-in-the-pit-lane). */
  readonly board = this.lap.at(545, 21);
  readonly pitLane = [585, 608, 625, 562].map(s => this.lap.at(s, 14));
  private pads = new Grid<{ a: Point & { y: number }; b: Point & { y: number } }>(24);
  private fixtures = new Grid<Obstacle>(32);
  private walks = new Grid<{ a: Point; b: Point; r: number }>(24);

  constructor(private terrain: Terrain, edges: Edge[], nodes: Point[], junction: Edge, index: number) {
    const branch = this.access.points[branchIndex];
    // Several existing hiking trails cut straight through the new roadbed.
    // Close those edges to ambient foot traffic, including their junctions.
    // The new approach passes underneath and stays open.
    for (const edge of edges) {
      if (edge.kind !== Kind.Track && edge.kind !== Kind.Path && edge.kind !== Kind.Footway) continue;
      if (edge.points.some((p, i) => {
        if (p.x < -6600 || p.x > -4400 || p.z < -5100 || p.z > -3400) return false;
        const a = edge.points[Math.max(i - 1, 0)];
        const n = Math.max(1, Math.ceil(radius(p.x, p.z, a) / 6));
        for (let k = 1; k <= n; k++)
          if (this.onCourse(a.x + (p.x - a.x) * k / n, a.z + (p.z - a.z) * k / n, 5)) return true;
        return false;
      })) {
        this.closedTrails.add(edge);
      }
    }
    const { paths, stops } = trails();
    this.paths = paths;
    this.stops = stops;
    this.bikes = stops.flatMap(stop => {
      const path = paths.find(p => p.kind === 'road' && p.name === stop.name);
      const a = path?.points.at(-2);
      const yaw = a ? Math.atan2(stop.x - a.x, stop.z - a.z) : stop.name === 'paddock' ? -Math.PI / 2 : 0;
      return Array.from({ length: stop.count }, (_, i) => {
        const side = (i - (stop.count - 1) / 2) * 2.4 + (path ? 4 : 0);
        return { x: stop.x + Math.cos(yaw) * side, z: stop.z - Math.sin(yaw) * side, yaw, id: 'pit-bike-' + stop.name + '-' + i };
      });
    });

    // Keep the original edge id on the first half so unaffected edges retain their ids.
    const node = (p: Point) => nodes.push({ x: p.x, z: p.z }) - 1;
    const j = node(junction.points[index]);
    edges[junction.index] = buildEdge(junction.index, junction.a, j, junction.points.slice(0, index + 1), junction.kind, junction.width, junction);
    edges.push(buildEdge(edges.length, j, junction.b, junction.points.slice(index), junction.kind, junction.width, junction));
    this.firstRoad = edges.length;
    const end = this.access.points.at(-1)!;
    const entrance = node(end);
    const start = Math.atan2(end.z - loop.z, end.x - loop.x);
    const circle = Array.from({ length: 33 }, (_, i) => ({
      x: loop.x + 16.32 * Math.cos(start - i * Math.PI / 16), z: loop.z + 16.32 * Math.sin(start - i * Math.PI / 16),
    }));
    circle[0] = circle[32] = nodes[entrance];
    const opposite = node(circle[16]);
    const add = (a: number, b: number, points: Point[], name: string, oneway: boolean, start = 0) => {
      const edge = buildEdge(edges.length, a, b, points, Kind.Tertiary, oneway ? 4 : 7, { name, oneway, limit: oneway ? 6 : 16 });
      edge.ridge = oneway ? points.map(() => loop.y) : this.access.points.slice(start, start + points.length).map(p => p.y);
      edges.push(edge);
    };
    const fork = node(branch);
    add(j, fork, this.access.points.slice(0, branchIndex + 1), 'Lagunitas Ridge Road', false);
    add(fork, entrance, this.access.points.slice(branchIndex), 'Lagunitas Ridge Road', false, branchIndex);
    add(entrance, opposite, circle.slice(0, 17), 'Visitor Loop', true);
    add(opposite, entrance, circle.slice(16), 'Visitor Loop', true);
    this.routes = new RaceAccess(this.lap, branch, edges, node, fork, opposite, circle[16]);
    for (const edge of this.closedTrails) edge.trailSections = this.trimTrail(edge);
    for (const path of paths) {
      const motor = path.kind === 'road', p = path.points;
      edges.push(buildEdge(edges.length, node(p[0]), node(p.at(-1)!), p, motor ? Kind.Track : Kind.Path, motor ? 3.8 : 1.6, { name: path.name[0].toUpperCase() + path.name.slice(1) + (motor ? ' Spur' : ' Walk') }));
      if (path.name === 'ravine' || path.name === 'stands') {
        const edge = edges.at(-1)!;
        edge.trailSections = this.trimTrail(edge);
      }
      for (let i = 1; i < p.length; i++) {
        const a = p[i - 1], b = p[i];
        this.walks.add({ a, b, r: motor ? 3.4 : 1.6 }, Math.min(a.x, b.x) - 4, Math.min(a.z, b.z) - 4, Math.max(a.x, b.x) + 4, Math.max(a.z, b.z) + 4);
      }
    }
    this.grade(this.lap);
    this.grade(this.access);
    for (const stand of this.stands) this.pad(stand, stand.length / 2 + 2, 7, stand.y - 0.2);
    for (const stop of stops) this.pad({ ...stop, yaw: 0 }, 6, 6, terrain.heightAt(stop.x, stop.z));
    this.pad({ ...loop, yaw: 0 }, 23, 23, loop.y - 0.16);
    this.pad({ ...plaza, yaw: 0 }, 28, 24, plaza.y - 0.16);
    // Shape the banks under land sections only. Leave the stream bed and
    // the lower lanes intact beneath the elevated decks.
    const routes = this.routes;
    this.visit(
      routes.stretches.map(s => s.a),
      20,
      (i, x, z) => {
        const p = routes.nearest(x, z, 15, true);
        if (!p || this.onCourse(x, z, 4)) return;
        const a = this.access.project(x, z);
        if (a && Math.abs(a.d) < 7) return;
        this.set(i, p.y - 0.46, (15 - p.side) / 9);
      },
    );
    this.visit([routes.turn], turnRadius + 18, (i, x, z) => {
      const outside = radius(x, z, routes.turn) - turnRadius;
      if (outside > 16 || this.onCourse(x, z, 1)) return;
      this.set(i, routes.turn.y - 0.33, (16 - outside) / 11);
    });
    this.structures();
  }

  private structures() {
    const add = (o: Obstacle) => {
      const reach = o.radius + 5;
      this.fixtures.add(o, o.x - reach, o.z - reach, o.x + reach, o.z + reach);
    };
    // Keep the supports and their collisions in sync, including underneath
    // the ramps. No posts inside either barrier or beside a pit box.
    let lastPier = -100;
    for (const { a, raised, timber } of this.routes.stretches) {
      if (!raised) {
        lastPier = -100;
        continue;
      }
      const height = a.y - this.terrain.heightAt(a.x, a.z);
      if (height <= 1 || a.along - lastPier <= 14 || this.onCourse(a.x, a.z, 6)) continue;
      this.routes.supports.push({ p: a, height, wood: timber });
      lastPier = a.along;
      for (const side of [-0.76, 0.76]) add(boxCollider(a.x + a.nx * side, a.z + a.nz * side, 0.38, 0.52, a.y - 0.45, Math.atan2(-a.nz, a.nx)));
    }
    for (let i = 0; i < 12; i++) {
      const p = this.lap.at(505 + i * 10, 28);
      for (const o of placeColliders([
        boxCollider(0, 5.25, 10, 0.36, 4.92),
        boxCollider(-4.86, 1.9, 0.28, 7.2, 4.92),
        boxCollider(-4.86, -5.3, 0.32, 0.32, 4.92),
        boxCollider(0, 4.66, 8.8, 1.05, 1.32),
        boxCollider(2.5, 0, 1.5, 0.84, 1.06),
        boxCollider(-3.65, -2, 1, 1, 1.56),
      ], p.x, p.z, p.yaw + Math.PI / 2, p.y)) add(o);
    }
    const timing = this.lap.at(643, 28);
    add(boxCollider(timing.x, timing.z, 10, 8, timing.y + 7.6, timing.yaw + Math.PI / 2));
    // Capsules overlap at the bends. A sliding car sees a continuous
    // face, even where runoff tapers or a pit wall ends.
    for (let i = 1; i < this.lap.points.length; i++) {
      const start = this.lap.points[i - 1], end = this.lap.points[i];
      for (const side of [-1, 1]) {
        const l = barrier(start.s, side), r = barrier(end.s, side);
        if (l === null || r === null) continue;
        const a = offset(start, l + side * cushion.thickness / 2);
        const b = offset(end, r + side * cushion.thickness / 2);
        this.pads.add({ a, b }, Math.min(a.x, b.x) - 6, Math.min(a.z, b.z) - 6, Math.max(a.x, b.x) + 6, Math.max(a.z, b.z) + 6);
      }
    }
    for (const d of [-15.4, 10]) {
      const post = this.lap.at(643, d);
      add(boxCollider(post.x, post.z, 0.48, 0.65, post.y + 7.4, post.yaw));
    }
    for (let i = -2; i <= 2; i++) {
      const x = plaza.x + i * 10, z = plaza.z - 17;
      add(boxCollider(x, z - 1, 5.2, 1.15, plaza.y + 1.2));
      for (const dx of [-3.7, 3.7]) for (const dz of [-3.7, 3.7]) add({ x: x + dx, z: z + dz, radius: 0.09, height: plaza.y + 2.8 });
    }
    for (const line of [this.access, this.lap]) {
      for (let i = 8; i < line.points.length; i += 8) {
        const a = line.points[i - 1];
        if (!span((a.s + line.points[i].s) / 2, line.circuit) || a.y - this.terrain.heightAt(a.x, a.z) <= 2) continue;
        for (const d of [-3, 3]) {
          const p = line.at(a.s, d);
          add(boxCollider(p.x, p.z, 2.5, 3, p.y - 1.5, p.yaw));
        }
      }
    }
  }

  private set(i: number, y: number, t: number) {
    const land = this.terrain;
    const h = land.height(i);
    land.heights[i] = Math.round((h + (y - h) * clamp(t) - land.heightBase) / land.heightStep);
  }

  private pad(p: Point & {yaw: number}, w: number, d: number, y: number) {
    const r = Math.hypot(w, d) + 14;
    this.visit([p], r, (i, x, z) => {
      const { across, back } = local(p, x, z);
      this.set(i, y, 1 - Math.max(0, Math.abs(across) - w, Math.abs(back) - d) / 12);
    });
  }

  private visit(points: Point[], reach: number, fn: (i: number, x: number, z: number) => void) {
    const { minX, minZ, cell, cols } = this.terrain;
    const seen = new Set<number>();
    const n = Math.ceil(reach / cell);
    for (const p of points) {
      const c = Math.round((p.x - minX) / cell), r = Math.round((p.z - minZ) / cell);
      for (let v = r - n; v <= r + n; v++) for (let u = c - n; u <= c + n; u++) {
        const i = v * cols + u;
        if (seen.has(i)) continue;
        seen.add(i);
        fn(i, minX + u * cell, minZ + v * cell);
      }
    }
  }

  // Cut only the strip needed for the road and its shoulders. Let the ground
  // fall away under long spans, blending the abutments back into the hillside.
  private grade(line: Profile) {
    const race = line.circuit;
    const abutments = race ? [[4330, 4645]] : [[520, 625], [720, 1110], [1330, 1630]];
    this.visit(line.points.filter((_, i) => i % 3 === 0), race ? 56 : 28, (i, x, z) => {
      const p = line.project(x, z);
      if (!p) return;
      const { s, d, y } = p;
      const extent = race ? Math.max(widthAt(s) + runoff(s, d), d > 0 ? pitGround(s) : 0) : s > 2160 ? 9 : 6;
      const side = Math.abs(d) - extent;
      if (side > 24) return;
      const land = this.terrain.height(i);
      const gap = y - land;
      const blend = clamp((24 - side) / 17);
      // Feather the fill over four grid cells at each bridge end so an
      // oblique abutment cannot leave a vertical step on the hillside.
      let open = 0;
      for (const [lo, hi] of abutments) open = Math.max(open, clamp(Math.min(s - lo, hi - s) / 25));
      const approach = race ? 1 : clamp(s / 18);
      this.set(i, y - 0.32, blend * approach * (gap > 2 ? 1 - open : 1));
    });
  }

  // Clip once for the detailed mesh, distant road paint and map. Keep the original
  // graph and chunk distances. Only add samples at the cuts, even on long trails.
  private trimTrail(edge: Edge) {
    const sections: NonNullable<Edge['trailSections']> = [];
    // Allow for the trail width and the half-texel fringe of distant road paint.
    const margin = edge.width / 2 + 3;
    let section: typeof sections[number] | undefined;
    for (let i = 1; i < edge.points.length; i++) {
      const a = edge.points[i - 1], b = edge.points[i];
      const length = edge.lengths[i] - edge.lengths[i - 1];
      const steps = Math.max(1, Math.ceil(length));
      for (let k = i === 1 ? 0 : 1; k <= steps; k++) {
        const t = k / steps;
        const x = a.x + t * (b.x - a.x), z = a.z + t * (b.z - a.z);
        const along = edge.lengths[i - 1] + t * length;
        if (this.onCourse(x, z, margin) || this.routes.nearest(x, z, margin) || radius(x, z, this.routes.turn) < turnRadius + margin) {
          if (section && section.to > section.from) sections.push(section);
          section = undefined;
          continue;
        }
        if (!section) section = { points: [], from: along, to: along };
        // Replace the provisional endpoint until we reach a bend or a cut.
        if (section.to > section.from && k > 1) section.points.pop();
        section.points.push({ x, z });
        section.to = along;
      }
    }
    if (section && section.to > section.from) sections.push(section);
    return sections;
  }

  /** Racing surface, pit lane and runoffs, including the gaps in the pit wall. */
  onCourse(x: number, z: number, margin = 0) {
    if (x < -6500 || x > -4500 || z < -5000 || z > -3500) return false;
    const p = this.lap.project(x, z);
    return !!p && Math.abs(p.d) <= Math.max(widthAt(p.s) + runoff(p.s, p.d), p.d > 0 ? pitEdge(p.s) : 0) + margin;
  }

  nearby(x: number, z: number) {
    return x >= -6500 && x <= -3550 && z >= -5000 && z <= -3500;
  }

  /** A tree rooted deep in a ravine can still reach through a bridge.
   * Leave shorter trees underneath and retain the forest beyond the walls. */
  obstructs(t: Tree) {
    if (!this.nearby(t.x, t.z)) return false;
    if (t.x > -5780 && t.x < -5350 && t.z > -4640 && t.z < -3980) {
      const reach = branchReach(t) + 1;
      const p = this.routes.nearest(t.x, t.z, reach);
      if (p && t.y < p.y + 6 && t.y + t.height >= p.y - 1 - reach * 0.12) return true;
      if (radius(t.x, t.z, this.routes.turn) < turnRadius + reach) return true;
    }
    for (const line of [this.lap, this.access]) {
      const p = line.project(t.x, t.z);
      if (!p || t.y > p.y + 6) continue;
      const edge = line === this.lap ? Math.max(widthAt(p.s) + runoff(p.s, p.d), p.d > 0 ? pitGround(p.s) : 0) : approachWidth(p.s);
      const reach = branchReach(t) + 1;
      // Include deck thickness and the possible fall in elevation across the crown.
      if (Math.abs(p.d) <= edge + reach && t.y + t.height >= p.y - 3 - reach * 0.14) return true;
    }
    return false;
  }

  clears(x: number, z: number) {
    if (!this.nearby(x, z)) return false;
    const p = this.lap.project(x, z);
    if (p && Math.abs(p.d) < Math.max(widthAt(p.s) + runoff(p.s, p.d) + 4, p.d > 0 ? pitGround(p.s) + pit(p.s) : 0)
      && (!span(p.s, true) || p.y - this.terrain.heightAt(x, z) < 22)) return true;
    const a = this.access.project(x, z);
    if (a && Math.abs(a.d) < 9 && (!span(a.s, false) || a.y - this.terrain.heightAt(x, z) < 22)) return true;
    if (radius(x, z, loop) < 25 || (Math.abs(x - plaza.x) < 30 && Math.abs(z - plaza.z) < 26)) return true;
    for (const stand of this.stands) {
      const { across, back } = local(stand, x, z);
      if (Math.abs(across) < 4 && back < -7 && back > -Math.abs(stand.d)) return true;
      if (Math.abs(across) < stand.length / 2 + 3 && Math.abs(back) < 11) return true;
    }
    if (radius(x, z, this.routes.turn) <= turnRadius + 2 || this.routes.nearest(x, z, 1.5)) return true;
    if (this.stops.some(b => radius(x, z, b) < 7)) return true;
    return this.walks.at(x, z).some(({ a, b, r }) => closestOnSegment(x, z, a, b).distance < r);
  }

  ground(x: number, z: number, fromY: number): GroundHit | undefined {
    if (x < -6500 || x > -3550 || z < -5000 || z > -3500) return;
    const p = this.lap.project(x, z);
    const route = x > -5800 && x < -5350 && z > -4600 && z < -3980 ? this.routes.ground(x, z, fromY) : undefined;
    if (route && route.y > (p?.y ?? Infinity) + 2) return route;
    if (p && p.y <= fromY + 0.5) {
      const w = widthAt(p.s), d = Math.abs(p.d);
      if (d <= w || (p.d > 0 && (d <= pitEdge(p.s) || (d <= apron.edge && p.s >= apron.start && p.s <= apron.end)))) {
        const track = road(p);
        track.dry = true;
        return track;
      }
      const space = runoff(p.s, p.d);
      if (d <= w + space) {
        if (d - w < curb.width) {
          const panel = curbHit(p, this.lap.points, d - w);
          if (panel) return panel;
        }
        const shoulder = road(p, false);
        return Object.assign(shoulder, space > 6 && d > w + 2 ? gravelBed : verge);
      }
    }
    const a = this.access.project(x, z);
    if (a && Math.abs(a.d) <= approachWidth(a.s) && a.y <= fromY + 0.5) return road(a);
    if (radius(x, z, loop) < 22 || (Math.abs(x - plaza.x) <= 28 && Math.abs(z - plaza.z) <= 24)) return flat(loop.y);
    if (route) return route;
    for (const stand of this.stands) {
      const { across, back } = local(stand, x, z);
      if (Math.abs(across) < stand.length / 2 && Math.abs(back) < stand.rows * 0.6) {
        const y = stand.y + 0.36 * (1 + Math.floor((back + stand.rows * 0.6) / 1.2));
        if (fromY + 0.5 >= y) return flat(y);
      }
    }
    return undefined;
  }

  ceiling(x: number, z: number, fromY: number) {
    if (x < -5800 || x > -5200 || z < -4600 || z > -3950) return Infinity;
    const deck = this.routes.nearest(x, z);
    if (deck?.part.raised && fromY <= deck.y - 0.6) return deck.y - 0.6;
    const bay = this.lap.project(x, z);
    if (bay && bay.s > 500 && bay.s < 620 && bay.d > 22 && bay.d < 34 && fromY <= bay.y + 4.72) return bay.y + 4.72;
    const a = this.access.project(x, z);
    return a && tunnel(a.s) && Math.abs(a.d) <= 6.4 && fromY <= a.y + 6.3 ? a.y + 6.3 : Infinity;
  }

  solid(x: number, z: number, radius: number, y0: number, y1: number): Contact | null {
    if (x < -6500 || x > -3550 || z < -5000 || z > -3500) return null;
    const fence = this.routes.contact(x, z, radius, y0, y1);
    if (fence) return fence;
    for (const o of this.fixtures.at(x, z)) {
      if (o.height <= y0) continue;
      const hit = obstacleContact(o, x, z, radius);
      if (hit) return hit;
    }
    let best: Contact | null = null;
    for (const { a, b } of this.pads.at(x, z)) {
      const near = closestOnSegment(x, z, a, b);
      const depth = radius + cushion.thickness / 2 - near.distance;
      if (depth <= (best?.depth ?? 0)) continue;
      const y = a.y + (b.y - a.y) * near.t;
      if (y1 < y - 0.4 || y0 > y + cushion.height) continue;
      const length = near.distance || Math.hypot(b.x - a.x, b.z - a.z);
      const nx = near.distance ? x - near.x : b.z - a.z;
      const nz = near.distance ? z - near.z : a.x - b.x;
      best = { nx: nx / length, nz: nz / length, depth, padded: true };
    }
    if (best) return best;

    const p = this.access.project(x, z);
    if (!p || y1 < p.y - 0.4) return null;
    const covered = tunnel(p.s);
    if ((!covered && !span(p.s, false)) || y0 >= p.y + (covered ? 6.3 : 1.08)) return null;
    const edge = Math.sign(p.d) * (covered ? 6.3 : 6.1);
    const depth = radius + 0.16 - Math.abs(p.d - edge);
    const side = p.d < edge ? -1 : 1;
    return depth > 0 ? { nx: -p.dz * side, nz: p.dx * side, depth } : null;
  }
}

export const approachWidth = (s: number) => 6 + 2 * clamp((s - 2140) / 40);
export function local(p: Point & { yaw: number }, x: number, z: number) {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  return { across: (x - p.x) * c - (z - p.z) * s, back: (z - p.z) * c + (x - p.x) * s };
}
