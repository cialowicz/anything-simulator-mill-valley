// The lab's scripted driver (specs/67-dynamics-lab.md#maneuvers): a speed hold on the pedals and
// a pure-pursuit path follower on the steering. Every vehicle gets the same driver.
import type { Car } from '../physics/car';
import { clamp } from '../physics/math';

/** A path on the ground: points along it and the distance to each. */
export interface Path {
  x: number[];
  z: number[];
  s: number[];
  closed: boolean;
  length: number;
}

export function polyline(points: [number, number][], closed = false): Path {
  const x = points.map((p) => p[0]),
    z = points.map((p) => p[1]);
  const s = [0];
  for (let i = 1; i < points.length; i++) s.push(s[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]));
  const length = closed ? s[s.length - 1] + Math.hypot(x[0] - x[x.length - 1], z[0] - z[z.length - 1]) : s[s.length - 1];
  return { x, z, s, closed, length };
}

/** Throttle and brake to hold a speed: proportional plus integral, the integral held in bounds. */
export class SpeedHold {
  private integral = 0;
  constructor(
    private readonly kp = 0.5,
    private readonly ki = 0.35,
  ) {}

  update(speed: number, target: number, dt: number) {
    const e = target - speed;
    this.integral = clamp(this.integral + e * dt, -3 / this.ki, 1 / this.ki);
    const u = this.kp * e + this.ki * this.integral;
    return { throttle: clamp(u, 0, 1), brake: clamp(-0.3 * u, 0, 1) };
  }
}

/**
 * Steers along a path by pure pursuit: aims the car at the point `lookahead(speed)` metres ahead
 * on the path, plus an integral of the distance off the path so a steady turn holds its line.
 */
export class PathFollower {
  private index = 0;
  private started = false;
  private integral = 0;
  /** Signed distance off the path at the last call, m, positive with the car left of it. */
  offset = 0;
  /** Distance along the path at the last call, m. */
  along = 0;

  constructor(
    readonly path: Path,
    private readonly lookahead: (speed: number) => number = (v) => Math.max(4, 0.6 * v),
    private readonly ki = 0,
  ) {}

  /** The steering control (-1 full left to 1 full right) for this step. */
  steer(car: Car, dt: number) {
    const { path } = this;
    const b = car.body;
    const px = b.position.x,
      pz = b.position.z;
    const n = path.x.length;
    // Nearest segment, searched a little back and well ahead of the last one.
    let best = Infinity,
      bestI = this.index,
      bestF = 0;
    // The first time, search the whole path.
    const [from, to] = this.started ? [-5, 80] : [0, n];
    this.started = true;
    for (let k = from; k < to; k++) {
      let i = this.index + k;
      if (path.closed) i = ((i % n) + n) % n;
      else if (i < 0 || i >= n - 1) continue;
      const j = (i + 1) % n;
      const dx = path.x[j] - path.x[i],
        dz = path.z[j] - path.z[i];
      const len2 = dx * dx + dz * dz || 1;
      const f = clamp(((px - path.x[i]) * dx + (pz - path.z[i]) * dz) / len2, 0, 1);
      const d = Math.hypot(px - (path.x[i] + dx * f), pz - (path.z[i] + dz * f));
      if (d < best) {
        best = d;
        bestI = i;
        bestF = f;
      }
    }
    this.index = bestI;
    const j = (bestI + 1) % n;
    const tx = path.x[j] - path.x[bestI],
      tz = path.z[j] - path.z[bestI];
    // Left of the direction of travel (tx, tz) is (tz, -tx) in x-z (y up, -z north, +x east).
    const cross = (px - path.x[bestI]) * tz - (pz - path.z[bestI]) * tx;
    this.offset = Math.sign(cross) * best;
    const segLen = Math.hypot(tx, tz) || 1;
    this.along = path.s[bestI] + bestF * segLen;
    // The aim point.
    const speed = Math.max(Math.abs(car.speed), 1);
    const [ax, az] = this.pointAt(this.along + this.lookahead(speed));
    const fwd = b.forward,
      right = b.right;
    const dx = ax - px,
      dz = az - pz;
    const ahead = dx * fwd.x + dz * fwd.z,
      left = -(dx * right.x + dz * right.z);
    const alpha = Math.atan2(left, ahead);
    const distance = Math.max(Math.hypot(dx, dz), 1);
    this.integral = clamp(this.integral + this.offset * dt, -2, 2);
    const delta = Math.atan((2 * car.spec.wheelbase * Math.sin(alpha)) / distance) - this.ki * this.integral;
    return clamp(-delta / car.spec.steer, -1, 1);
  }

  /** The point `s` metres along the path (wrapping on a closed path, held at an open one's ends). */
  pointAt(s: number): [number, number] {
    const { path } = this;
    if (path.closed) s = ((s % path.length) + path.length) % path.length;
    else s = clamp(s, 0, path.length);
    let lo = 0,
      hi = path.s.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (path.s[mid] <= s) lo = mid;
      else hi = mid;
    }
    if (path.closed && s > path.s[path.s.length - 1]) {
      lo = path.s.length - 1;
      hi = 0;
    }
    const s0 = path.s[lo],
      s1 = hi === 0 ? path.length : path.s[hi];
    const f = clamp((s - s0) / (s1 - s0 || 1), 0, 1);
    return [path.x[lo] + (path.x[hi] - path.x[lo]) * f, path.z[lo] + (path.z[hi] - path.z[lo]) * f];
  }
}
