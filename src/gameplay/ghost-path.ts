// A vehicle's way along a road, recorded and played back: the ghosts of Lagunitas Ridge's laps
// (specs/83-ridge-lap-times.md#the-ghost) and of time trials (specs/24-activities.md#ghosts).

export const pathRules = {
  /** One sample every so many seconds, and halved in number past this many. */
  every: 0.2,
  most: 1200,
  /** A sample this close before the finish makes way for it, s. */
  last: 0.02,
  /** Quicker than this between samples, m/s, it's a jump, not a drive. */
  fastest: 130,
};

/** Numbers a sample takes in the save: x, y and z (cm), heading and trailer angle (mrad), each as the change from the last. */
const stride = 5;
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export interface GhostPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** A trailer's angle to the tractor, rad. */
  trailer: number;
}

/** A path as it's saved. */
export interface SavedPath {
  time: number;
  every: number;
  path: number[];
}

export function between(a: GhostPose, b: GhostPose, f: number): GhostPose {
  return { x: mix(a.x, b.x, f), y: mix(a.y, b.y, f), z: mix(a.z, b.z, f), yaw: a.yaw + f * angle(b.yaw - a.yaw), trailer: mix(a.trailer, b.trailer, f) };
}

/** Put somewhere else in `dt` s, rather than driven there: a reset, a tow or a fast trip. */
export const jumped = (a: GhostPose, b: GhostPose, dt: number) => Math.hypot(b.x - a.x, b.z - a.z) > 120 * dt + 6;

/** Where a vehicle was at any moment of a saved path. */
export class GhostPath {
  protected readonly poses: GhostPose[] = [];
  readonly time: number;
  private readonly every: number;

  constructor(saved: SavedPath) {
    this.time = saved.time;
    this.every = saved.every;
    const at = [0, 0, 0, 0, 0];
    for (let i = 0; i < saved.path.length; i += stride) {
      for (let j = 0; j < stride; j++) at[j] += saved.path[i + j];
      this.poses.push({ x: at[0] / 100, y: at[1] / 100, z: at[2] / 100, yaw: at[3] / 1000, trailer: at[4] / 1000 });
    }
  }

  private when(i: number) {
    return i === this.poses.length - 1 ? this.time : i * this.every;
  }

  /** Is it a way somebody could have driven? A damaged save's isn't. */
  protected get driven() {
    const p = this.poses, last = p.length - 1;
    if (last < 2 || this.when(last) <= this.when(last - 1)) return false;
    for (let i = 1; i <= last; i++) if (Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z) > pathRules.fastest * (this.when(i) - this.when(i - 1)) + 4) return false;
    return true;
  }

  /** Where it was `time` seconds in; null before and after it. */
  at(time: number): GhostPose | null {
    const p = this.poses, last = p.length - 1;
    if (time < 0 || time > this.time) return null;
    const i = Math.min(last - 1, Math.floor(time / this.every));
    const from = this.when(i), span = this.when(i + 1) - from, t = (time - from) / span;
    // A curve through the samples, so it rounds a bend at speed rather than cutting across it.
    const slope = (k: number, axis: 'x' | 'y' | 'z') => {
      const a = Math.max(0, k - 1), b = Math.min(last, k + 1);
      return ((p[b][axis] - p[a][axis]) / (this.when(b) - this.when(a))) * span;
    };
    const curve = (axis: 'x' | 'y' | 'z') => {
      const a = p[i][axis], b = p[i + 1][axis], d = b - a, u = slope(i, axis), v = slope(i + 1, axis);
      return a + t * (u + t * (3 * d - 2 * u - v + t * (u + v - 2 * d)));
    };
    return { x: curve('x'), y: curve('y'), z: curve('z'), yaw: mix(p[i].yaw, p[i + 1].yaw, t), trailer: mix(p[i].trailer, p[i + 1].trailer, t) };
  }
}

/** The numbers of a saved path, if they could be one. */
export function readPath(raw: { time?: unknown; every?: unknown; path?: unknown }): SavedPath | null {
  const { time, every, path } = raw;
  if (typeof time !== 'number' || !(time > 0)) return null;
  if (typeof every !== 'number' || !(every >= pathRules.every)) return null;
  if (!Array.isArray(path) || path.length % stride || path.length > stride * (pathRules.most + 2) || !path.every(Number.isInteger)) return null;
  // One sample each `every` from the start, and the finish, which may have taken the last one's place.
  if (Math.abs(path.length / stride - 2 - time / every) > 1.01 + pathRules.last / every) return null;
  return { time, every, path: path as number[] };
}

/** Records a path as it's driven. Times are seconds from its start. */
export class PathRecorder {
  private samples: GhostPose[];
  private every = pathRules.every;

  constructor(start: GhostPose) {
    this.samples = [start];
  }

  /** The samples due by `until`, from between two looks at the vehicle. */
  record(until: number, a: { time: number; at: GhostPose }, b: { time: number; at: GhostPose }) {
    for (;;) {
      const due = this.samples.length * this.every;
      if (due > until) return;
      this.samples.push(between(a.at, b.at, Math.max(0, (due - a.time) / (b.time - a.time))));
      if (this.samples.length <= pathRules.most) continue;
      this.samples = this.samples.filter((_, i) => i % 2 === 0);
      this.every *= 2;
    }
  }

  /** It ended at `time`, at `end`: the last sample, however soon after the one before it. */
  finish(time: number, end: GhostPose): SavedPath {
    if (time - (this.samples.length - 1) * this.every < pathRules.last) this.samples.pop();
    this.samples.push(end);
    return { time: Math.round(time * 1000) / 1000, every: this.every, path: pack(this.samples) };
  }
}

/** The samples as whole numbers, each the change from the one before, so rounding never adds up. */
function pack(samples: GhostPose[]) {
  const out: number[] = [], last = [0, 0, 0, 0, 0];
  let yaw = 0;
  for (const p of samples) {
    yaw += angle(p.yaw - yaw);
    [p.x * 100, p.y * 100, p.z * 100, yaw * 1000, p.trailer * 1000].forEach((v, j) => {
      const n = Math.round(v);
      out.push(n - last[j]);
      last[j] = n;
    });
  }
  return out;
}
