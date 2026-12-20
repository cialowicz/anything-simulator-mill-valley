// Survey stations are shared by the road mesh, tires, map and grid. Positive
// offsets are to the driver's right, distances are plan metres from station 0.
import survey from '../../docs/formula-racing/lagunitas.csv?raw';
import { Grid, type Point } from './map';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (n: number) => Math.max(0, Math.min(n, 1));

export interface Station extends Point {
  s: number;
  y: number;
  dx: number;
  dz: number;
  grade: number;
  original: number;
}

export function offset(p: Station, d: number) {
  return { x: p.x - p.dz * d, z: p.z + p.dx * d, y: p.y, yaw: Math.atan2(-p.dx, -p.dz) };
}

export function widthAt(s: number) {
  const zone = Math.max(clamp((510 - Math.abs(s - 660)) / 90), clamp((245 - Math.abs(s - 3560)) / 80));
  return 7.1 + zone * 1.3;
}

// Outside of right-handers (left of the car) and left-handers. The last
// right runs through station zero, so its gravel bed wraps across the seam.
const leftBeds = [-8, 1250, 1650, 2650, 4225, 4810, 5231.549];
const rightBeds = [1820, 2100, 3700, 3800, 3850];
export function runoff(s: number, side: number) {
  let nearest = Infinity;
  for (const center of side < 0 ? leftBeds : rightBeds) nearest = Math.min(nearest, Math.abs(center - s));
  const zone = clamp((145 - nearest) / 90);
  const bridge = clamp(Math.min(s - 4280, 4695 - s) / 50);
  return 5.5 - 2.5 * bridge + 8.5 * zone * zone * (3 - 2 * zone) * (1 - bridge);
}

/** Each red or white curb panel spans one survey interval. */
export const curb = { width: 1.05, height: 0.035 };

export function hasCurb(a: Station, b: Station, side: number) {
  const bend = (a.dx * b.dz - a.dz * b.dx) * 20;
  return Math.abs(bend) > 0.18 && (side * bend > 0 || runoff((a.s + b.s) / 2, side) > 6);
}

export const cushion = { thickness: 1.1, height: 1.05, pit: 9.45 };

/** Front face of each padded panel. The two openings feed the pit lane. */
export function barrier(s: number, side: number) {
  if (side > 0 && s > 180 && s < 920) return s > 344 && s < 785 ? cushion.pit : null;
  return side * (widthAt(s) + runoff(s, side));
}

export function span(s: number, lap: boolean) {
  return lap ? s >= 4330 && s < 4645 :
    (s >= 520 && s < 625) || (s >= 720 && s < 1110) || (s >= 1330 && s < 1630);
}

// Existing survey sample where the paddock road leaves the public approach.
export const branchIndex = 413;
export const tunnel = (s: number) => s >= 1910 && s < 2025;
export const pit = (s: number) => clamp(Math.min(s - 225, 905 - s) / 110);

export class Profile {
  readonly points: Station[];
  readonly length: number;
  private segments = new Grid<number>(24);

  constructor(readonly circuit: boolean) {
    this.points = survey.trim().split(/\r?\n/).filter(row => row.startsWith(circuit ? 'circuit,' : 'access,')).map(row => {
      const [, s, x, z, original, y] = row.split(',').map(Number);
      return { x, z, s, original, y, dx: 0, dz: 0, grade: 0 };
    });
    const points = this.points, n = points.length - 1;
    this.length = points[n].s;
    const get = (i: number) => points[circuit ? (i + n) % n : Math.max(0, Math.min(i, n))];
    // Low pass the vertical profile, wrapping across the seam at the last corner.
    const smooth = points.map((p, i) => {
      if (!circuit) return lerp(p.y, 367.65, clamp((p.s - 2160) / 42));
      let y = 0;
      for (let k = -6; k <= 6; k++) y += get(i + k).y * (7 - Math.abs(k));
      return y / 49;
    });
    // A level crossing and truck turn at the paddock junction. Ease back
    // to the approach profile over the adjoining 20 m on each side.
    if (!circuit) {
      const y = smooth[branchIndex], station = points[branchIndex].s;
      points.forEach((p, i) => smooth[i] = lerp(y, smooth[i], clamp((Math.abs(p.s - station) - 10) / 20)));
    }
    points.forEach((p, i) => p.y = smooth[i]);
    points.forEach((p, i) => {
      const a = get(i - 1), b = get(i + 1);
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      p.dx = (b.x - a.x) / d;
      p.dz = (b.z - a.z) / d;
      p.grade = (b.y - a.y) / d;
      if (i < n) {
        const r = circuit && p.s > 170 && p.s < 950 ? 66 : 34;
        this.segments.add(i, p.x - r, p.z - r, p.x + r, p.z + r);
      }
    });
  }

  at(distance: number, d = 0) {
    const s = this.circuit ? ((distance % this.length) + this.length) % this.length : Math.max(0, Math.min(distance, this.length));
    const i = Math.min(this.points.length - 2, Math.floor(s * (this.points.length - 1) / this.length));
    const a = this.points[i], b = this.points[i + 1], t = (s - a.s) / (b.s - a.s);
    const u = offset(a, d), v = offset(b, d);
    return { x: lerp(u.x, v.x, t), z: lerp(u.z, v.z, t), y: lerp(a.y, b.y, t),
      yaw: Math.atan2(-lerp(a.dx, b.dx, t), -lerp(a.dz, b.dz, t)) };
  }

  // Project between the two station normals, including the inside of bends.
  project(x: number, z: number) {
    let best = Infinity, index = -1, t = 0;
    for (const i of this.segments.at(x, z)) {
      const a = this.points[i], b = this.points[i + 1];
      const u = (x - a.x) * a.dx + (z - a.z) * a.dz;
      if (u < -1e-6) continue;
      const v = (b.x - x) * b.dx + (b.z - z) * b.dz;
      if (v < -1e-6) continue;
      const f = clamp(u / (u + v));
      const d = (x - lerp(a.x, b.x, f)) ** 2 + (z - lerp(a.z, b.z, f)) ** 2;
      if (d < best) { best = d; index = i; t = f; }
    }
    if (index < 0) return;
    const a = this.points[index], b = this.points[index + 1];
    const d = (z - a.z) * a.dx - (x - a.x) * a.dz;
    return { index, t, s: lerp(a.s, b.s, t), y: lerp(a.y, b.y, t), d: Math.sign(d) * Math.sqrt(best),
      dx: lerp(a.dx, b.dx, t), dz: lerp(a.dz, b.dz, t), grade: lerp(a.grade, b.grade, t) };
  }
}

// Survey distance, offset to the right and relative rubber buildup. Follow
// the outside under braking, clip the apex and unwind toward the exit.
export const lineMarks = [
  [0, 4.4, 1], [105, -3.8, 0.68], [265, -1, 0.22], [720, -1.5, 0.16],
  [1040, -4.1, 0.3], [1150, -4.4, 0.94], [1250, 4.5, 1], [1340, -4.1, 0.76],
  [1460, -3.6, 0.36], [1550, -4.4, 1], [1630, 4.5, 1], [1710, 2.7, 0.68],
  [1800, -4.3, 0.88], [1920, 3.8, 0.46], [2000, 4, 0.82], [2100, -4.2, 0.94],
  [2220, 3, 0.55], [2310, -2.8, 0.42], [2400, 3.4, 0.64], [2530, -4, 0.86],
  [2630, 4.5, 1], [2770, -3.5, 0.62], [2910, 1, 0.24], [3000, -2.8, 0.38],
  [3130, 3.7, 0.65], [3280, -3, 0.5], [3420, 3.6, 0.63], [3550, 4.9, 0.34],
  [3620, 5, 0.96], [3700, -4.3, 1], [3760, -1, 0.72], [3825, -4.5, 1],
  [3970, -2.2, 0.7], [4060, -4, 0.74], [4205, 4.2, 0.91], [4320, -3.3, 0.62],
  [4510, -1.2, 0.2], [4660, -4, 0.4], [4740, -4.3, 0.94], [4810, 4.5, 1],
  [4930, -4.1, 0.74], [5040, -2.3, 0.38], [5150, -4.2, 0.87],
];
