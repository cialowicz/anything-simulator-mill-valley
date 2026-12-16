// The service road and footpaths share one survey for directions, grading,
// walking, wheels and drawing. Only the original approach carries town cars.
import { V3 } from '../physics/math';
import type { GroundHit } from '../physics/world';
import { bridgeRules, railContact, type Rail } from './bridges';
import { buildEdge, closestOnSegment, Grid, Kind, type Edge, type Point } from './map';
import type { Profile, Station } from './ridge-profile';

type Spot = Point & { y: number };
export type Section = Spot & { nx: number; nz: number; half: number; along: number };
export type Stretch = { a: Section; b: Section; motor: boolean; raised: boolean; timber: boolean };
const limit = (v: number) => Math.max(0, Math.min(1, v));
const mix = (a: number, b: number, t: number) => a + t * (b - a);
const spot = (x: number, z: number, y: number): Spot => ({ x, z, y });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

function blend(a: Spot, b: Spot, t: number) {
  return spot(mix(a.x, b.x, t), mix(a.z, b.z, t), mix(a.y, b.y, t));
}

// Round the path corners without overshooting the surveyed bank heights.
function roundWalk(points: Spot[]) {
  for (let i = 0; i < 2; i++)
    points = [points[0], ...points.slice(1).flatMap((b, j) => [blend(points[j], b, 0.25), blend(points[j], b, 0.75)]), points.at(-1)!];
  return points;
}

export const turnRadius = 22;

export class RaceAccess {
  readonly stretches: Stretch[] = [];
  readonly supports: { p: Section; height: number; wood: boolean }[] = [];
  readonly turn;
  readonly junction;
  private grid = new Grid<Stretch>(16);
  private fences = new Grid<Rail>(12);

  constructor(
    lap: Profile,
    branch: Station,
    edges: Edge[],
    node: (p: Point) => number,
    fork: number,
    visitor: number,
    visitorPoint: Point,
  ) {
    this.junction = branch.s;
    const at = (s: number, d: number, y?: number) => {
      const p = lap.at(s, d);
      return spot(p.x, p.z, y ?? p.y);
    };
    const apron = at(650, 40);
    this.turn = at(691, 46, apron.y);
    const ids = new Map<Point, number>([[branch, fork]]);
    function id(p: Point) {
      if (!ids.has(p)) ids.set(p, node(p));
      return ids.get(p)!;
    }
    const add = (name: string, path: Spot[], width: number, bridge?: [number, number], motor = false) => {
      // Sample the long straights as well as bends. Keep every original landing.
      const points = [path[0]];
      const spans: boolean[] = [];
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1],
          b = path[i],
          count = Math.ceil(distance(a, b) / 4);
        for (let k = 1; k <= count; k++) {
          points.push(blend(a, b, k / count));
          spans.push(!!bridge && i > bridge[0] && i <= bridge[1]);
        }
      }
      if (motor) {
        for (const p of points) if (distance(p, branch) < 8) p.y = branch.y;
      }
      const edge = buildEdge(edges.length, id(path[0]), id(path.at(-1)!), points, motor ? Kind.Service : Kind.Path, width, {
        name,
        limit: motor ? 8 : undefined,
      });
      edge.ridge = points.map(p => p.y);
      edges.push(edge);
      const sections = points.map((p, i) => {
        const a = points[Math.max(i - 1, 0)],
          b = points[Math.min(i + 1, points.length - 1)];
        const along = edge.lengths[i],
          len = distance(a, b);
        const throat = 10 * limit((22 - along) / 17) ** 2;
        const loading = 1.6 * limit((along - edge.length + 55) / 25);
        const swept = 10 * limit((48 - distance(p, this.turn)) / 23);
        const flare = motor ? throat + Math.max(loading, swept) : 0;
        return { ...p, nx: (a.z - b.z) / len, nz: (b.x - a.x) / len, half: width / 2 + flare, along };
      });
      for (let i = 1; i < sections.length; i++) {
        const a = sections[i - 1],
          b = sections[i];
        const part = { a, b, motor, raised: spans[i - 1], timber: name === 'Paddock Walk' };
        this.stretches.push(part);
        const r = Math.max(a.half, b.half) + 16;
        this.grid.add(part, Math.min(a.x, b.x) - r, Math.min(a.z, b.z) - r, Math.max(a.x, b.x) + r, Math.max(a.z, b.z) + r);
        if (part.raised)
          for (const sign of [-1, 1]) {
            const { thick, top } = bridgeRules.rail.trail;
            const d = sign * (width / 2 + thick / 2);
            const rail = {
              edge,
              alongA: a.along,
              alongB: b.along,
              ax: a.x + a.nx * d,
              az: a.z + a.nz * d,
              bx: b.x + b.nx * d,
              bz: b.z + b.nz * d,
              ya: a.y,
              yb: b.y,
              nx: a.nx * sign,
              nz: a.nz * sign,
              top,
              half: thick / 2,
              rustic: part.timber,
            };

            this.fences.add(rail, Math.min(a.x, b.x) - 5, Math.min(a.z, b.z) - 5, Math.max(a.x, b.x) + 5, Math.max(a.z, b.z) + 5);
          }
      }
    };

    const road: Spot[] = [branch];
    // Two tangent cubic bends. Ease the grade into the junction and apron.
    const bend = (b: Spot, c: Spot, d: Spot, steps: number) => {
      const a = road.at(-1)!;
      for (let k = 1; k <= steps; k++) {
        const t = k / steps,
          q = blend(b, c, t);
        road.push(blend(blend(blend(a, b, t), q, t), blend(q, blend(c, d, t), t), t));
      }
    };
    bend(spot(branch.x - 50 * branch.dz, branch.z + 50 * branch.dx, branch.y), spot(-5448, -4117, 369), spot(-5489, -4180, 369), 40);
    bend(spot(-5530, -4243, 369), at(708, 40, apron.y), apron, 54);
    for (const p of road) {
      const t = limit((distance(p, apron) - 65) / 138);
      if (distance(p, apron) < 203) p.y = mix(apron.y, 369, t * t * (3 - 2 * t));
    }
    add('Paddock Road', road, 7, undefined, true);

    const start = spot(-5597, -4077, 367.65),
      garage = at(515, 61, 374.5);
    const bank = spot(-5564, -4075, 367.65),
      landing = spot(-5505, -4090, 363.4);
    const woods = roundWalk([
      landing,
      spot(-5489, -4115, 362),
      spot(-5517, -4166, 358),
      spot(-5530, -4210, 358),
      at(730, 89, 355),
      at(679, 91, 359),
      at(630, 73, 364),
      at(581, 65, 369),
      at(548, 61, 372),
      at(521, 61, 374.5),
      garage,
    ]);
    add('Paddock Walk', [start, bank, ...woods], 2, [1, 2]);
    // Connect walking directions to the existing loop across the level plaza.
    const link = buildEdge(edges.length, visitor, id(start), [visitorPoint, start], Kind.Path, 2, { name: 'Visitor Walk' });
    link.ridge = [start.y, start.y];
    edges.push(link);
    add('Garage Walk', [garage, at(515, 59, 374.5), at(515, 44)], 2);

    // Climb on the woodland side of the apron. Only the level middle span
    // crosses traffic. Both returns land well clear of the two track walls.
    const high = lap.at(480).y + 6.8;
    const grid = at(566, -45, 381),
      braking = at(832, -45, 382);
    const approach = roundWalk([garage, at(507, 61, 374.5), at(437, 64, high), at(427, 64, high), at(427, 41, high), at(480, 41, high)]);
    const exit = roundWalk([at(480, -40, high), at(480, -46, high), at(512, -46, 381), grid]);
    const crossing = [...approach, at(480, 36, high), at(480, -34, high), ...exit];
    add('Spectator Bridge', crossing, 2.4, [4, crossing.length - 4]);
    add('Stand Walk', [grid, at(640, -45, 381), at(706, -47, 378), at(767, -46, 380), at(825, -45, 382), braking], 2);
    add('Grid Walk', [grid, ...roundWalk([at(566, -39, 381), at(559, -39, 381), at(515, -37, 377.5), at(515, -25, 377.5)])], 2);
    add('Braking Walk', [braking, ...roundWalk([at(832, -39, 382), at(825, -39, 382), at(800, -36, 379.5), at(800, -24, 379.5)])], 2);
    add('Grid Bikes', [grid, at(566, -48, 381), at(566, -57, 382)], 2);
    add('Braking Bikes', [braking, at(832, -48, 382), at(832, -57, 383)], 2);
  }

  nearest(x: number, z: number, margin = 0, landOnly = false) {
    let best;
    let gap = Infinity;
    for (const part of this.grid.at(x, z)) {
      if (landOnly && part.raised) continue;
      const { a, b } = part;
      const hit = closestOnSegment(x, z, a, b);
      // Don't extend the flared throat as an invisible semicircle across
      // the opposite bank of the public road.
      if (part.motor && a.along === 0 && hit.t === 0 && (x - a.x) * a.nz < (z - a.z) * a.nx) continue;
      const side = hit.distance - mix(a.half, b.half, hit.t);
      if (side > margin + 1e-6 || hit.distance >= gap) continue;
      gap = hit.distance;
      best = { part, side, y: mix(a.y, b.y, hit.t) };
    }
    return best;
  }

  ground(x: number, z: number, fromY: number): GroundHit | undefined {
    const p = this.nearest(x, z);
    if (p && p.y <= fromY + 0.5) {
      const { a, b, motor, raised } = p.part;
      const slope = (a.y - b.y) / (b.along - a.along);
      return { y: p.y, normal: new V3(slope * a.nz, 1, -slope * a.nx).normalize(), surface: motor || raised ? 'pavement' : 'dirt' };
    }
    if (Math.hypot(x - this.turn.x, z - this.turn.z) <= turnRadius && this.turn.y <= fromY + 0.5)
      return { y: this.turn.y, normal: new V3(0, 1, 0), surface: 'pavement' };
    return undefined;
  }

  contact(x: number, z: number, radius: number, y0: number, y1: number) {
    for (const rail of this.fences.at(x, z)) {
      const hit = railContact(rail, x, z, radius, y0, y1);
      if (hit) return hit;
    }
    return undefined;
  }
}
