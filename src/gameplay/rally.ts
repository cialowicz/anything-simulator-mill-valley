// Rally stages on the roads round Lagunitas Ridge (specs/85-rally-stages.md): where each runs,
// what its times allow, and the pace notes that call its bends. activity-map.ts builds them.
import type { Place, Point } from '../world/map';
import type { ModelId } from './vehicles';

/** The cars that wait side by side at every stage's start (specs/86-rally-cars.md). */
export const stageCars = ['grpb', 'wrc'] as const satisfies readonly ModelId[];

/**
 * Each stage: the roads it takes in order, from near one point to near another, and where each of
 * `stageCars` waits. The spots are the flattest pair near the gate with a clear way in, chosen
 * offline: searching the hillsides for them takes seconds.
 */
export interface StagePlan {
  id: string;
  name: string;
  legs: readonly { road: string; from: Point; to: Point }[];
  cars: readonly [Place, Place];
}

export const stagePlan: readonly StagePlan[] = [
  // Tarmac: down the hairpins from Bolinas Ridge to the dam.
  {
    id: 'alpine', name: 'Alpine Dam Hairpins',
    legs: [{ road: 'Fairfax-Bolinas Road', from: { x: -9766, z: -3734 }, to: { x: -7499, z: -4010 } }],
    cars: [{ x: -9736.2, z: -3716.6, yaw: 1.03 }, { x: -9736.4, z: -3720.2, yaw: 1.03 }],
  },
  // Dirt: down off the mountain to the edge of the circuit.
  {
    id: 'rockspring', name: 'Rock Spring Drop',
    legs: [{ road: 'Lagunitas-Rock Spring Fire Road', from: { x: -5463, z: -996 }, to: { x: -4801, z: -3823 } }],
    cars: [{ x: -5491.8, z: -992.3, yaw: -1.142 }, { x: -5493.2, z: -995.4, yaw: -1.142 }],
  },
  // Both: along the ridge on tarmac, then off it onto dirt.
  {
    id: 'laureldell', name: 'Ridgecrest to Laurel Dell',
    legs: [
      { road: 'Ridgecrest Boulevard', from: { x: -8596, z: -2909 }, to: { x: -7104, z: -1413 } },
      { road: 'Laurel Dell Fire Road', from: { x: -7104, z: -1413 }, to: { x: -5281, z: -1962 } },
    ],
    cars: [{ x: -8600, z: -2938.1, yaw: -2.939 }, { x: -8603.5, z: -2938.4, yaw: -2.939 }],
  },
];

/**
 * How far from their middle the map's build levels the stages' roads, m (scripts/road-grading.mjs);
 * a stage's reference time (m/s² and m/s), and its medals as multiples of that. A tidy run takes gold.
 */
export const stageRules = { level: 8.5, lateral: 9, accel: 4.5, brake: 7, paved: 40, dirt: 28, gold: 1.2, silver: 1.4, bronze: 1.75, gateSpacing: 400, gateMargin: 6 };

export const noteRules = {
  /** The tightest radius for each number, 1 to 6, m; a hairpin is under `hairpin` and turns `back` rad or more. */
  numbers: [15, 25, 40, 60, 90, 150],
  hairpin: 25,
  back: (120 * Math.PI) / 180,
  /** A bend turns at least this, rad. */
  least: (15 * Math.PI) / 180,
  /** Called this long before it, s, and this far at least, m. */
  ahead: 4,
  near: 60,
  /** The note after it is given too if it follows within this, m. */
  then: 120,
};

export interface PaceNote {
  /** Where it starts and ends along the stage, m. */
  at: number;
  end: number;
  say: string;
  /** 1 right, −1 left, 0 neither. */
  side: -1 | 0 | 1;
  /** Tight enough to slow down for. */
  slow: boolean;
}

/** The notes for a route: its bends and its changes of surface, in order. */
export function paceNotes(route: readonly (Point & { unpaved?: boolean })[]): PaceNote[] {
  const N = noteRules, step = 4;
  const { points: p, unpaved } = spaced(route, step);
  // How much the road turns in a step at each point, rad: by the circle through it and the points
  // 12 m either side, so the corners in the map's lines read as the bends you drive.
  const turn = p.map((q, i) => {
    const a = p[i - 3], b = p[i + 3];
    if (!a || !b) return 0;
    const ux = q.x - a.x, uz = q.z - a.z, vx = b.x - q.x, vz = b.z - q.z;
    return (step * 2 * (ux * vz - uz * vx)) / (Math.hypot(ux, uz) * Math.hypot(vx, vz) * Math.hypot(b.x - a.x, b.z - a.z) || 1);
  });
  const gentlest = step / N.numbers[N.numbers.length - 1];
  const notes: PaceNote[] = [];
  for (let i = 0; i < p.length; i++) {
    const side = Math.sign(turn[i]) as -1 | 0 | 1;
    if (Math.abs(turn[i]) < gentlest) continue;
    let end = i, total = 0, most = 0;
    // On until it straightens for three points, or turns the other way.
    for (let j = i; j < p.length && j - end < 3 && turn[j] * side > -gentlest; j++) {
      total += Math.max(0, turn[j] * side);
      most = Math.max(most, turn[j] * side);
      if (turn[j] * side >= gentlest) end = j;
    }
    if (total >= N.least) {
      const radius = step / most, way = side > 0 ? 'right' : 'left';
      const number = N.numbers.findIndex((r) => radius < r) + 1 || N.numbers.length;
      const back = radius < N.hairpin && total >= N.back;
      notes.push({ at: i * step, end: end * step, side, slow: back || number < 4, say: back ? `Hairpin ${way}` : `${way === 'right' ? 'Right' : 'Left'} ${number}` });
    }
    i = end;
  }
  for (let i = 1; i < p.length; i++) if (unpaved[i] !== unpaved[i - 1]) notes.push({ at: i * step, end: i * step + 10, side: 0, slow: false, say: unpaved[i] ? 'Onto dirt' : 'Onto tarmac' });
  return notes.sort((a, b) => a.at - b.at);
}

/** The note to call now, `at` m along at `speed` m/s, and the one after it, each with the meters left to it. */
export function calls(notes: readonly PaceNote[], at: number, speed: number): { note: PaceNote; left: number }[] {
  const N = noteRules;
  const i = notes.findIndex((n) => n.end > at);
  if (i < 0 || notes[i].at - at > Math.max(N.near, speed * N.ahead)) return [];
  const left = (n: PaceNote) => ({ note: n, left: Math.max(0, n.at - at) });
  const next = notes[i + 1];
  return next && next.at - notes[i].end < N.then ? [left(notes[i]), left(next)] : [left(notes[i])];
}

/** `route` as points `step` m apart, and whether each is on dirt. */
function spaced(route: readonly (Point & { unpaved?: boolean })[], step: number) {
  const points: Point[] = [], unpaved: boolean[] = [];
  let next = 0, along = 0;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i], length = Math.hypot(b.x - a.x, b.z - a.z);
    for (; next <= along + length; next += step) {
      const t = length ? (next - along) / length : 0;
      points.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
      unpaved.push(!!b.unpaved);
    }
    along += length;
  }
  return { points, unpaved };
}

/** How far along a stage you are. */
export class StageProgress {
  private along = 0;
  private readonly from: number[] = [0];

  private readonly points: readonly Point[];

  // Written out, as the map's build reads this file with plain Node, which can't shorten it.
  constructor(points: readonly Point[]) {
    this.points = points;
    for (let i = 1; i < points.length; i++) this.from.push(this.from[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
  }

  /**
   * Meters along at (x, z), looking near where you were, so a road that doubles back below doesn't
   * count, and no further back than the last checkpoint, `passed` m along.
   */
  at(x: number, z: number, passed = 0) {
    const was = Math.max(this.along, passed);
    let best = 40;
    for (let i = 1; i < this.points.length; i++) {
      if (this.from[i] < was - 60 || this.from[i - 1] > was + 120) continue;
      const a = this.points[i - 1], b = this.points[i], length = this.from[i] - this.from[i - 1];
      const t = length ? Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / length ** 2)) : 0;
      const off = Math.hypot(a.x + (b.x - a.x) * t - x, a.z + (b.z - a.z) * t - z);
      if (off < best) {
        best = off;
        this.along = this.from[i - 1] + length * t;
      }
    }
    // Off down the hillside: from the last checkpoint on, until you're back.
    if (best >= 40) this.along = was;
    return this.along;
  }
}
