// The drive log (specs/30-touch-controls.md#drive-log): with ?drivelog, how you drive a car, truck
// or bike, sampled 30 times a second of game time, cut into time-trial runs with measures of how
// well each was driven, and saved as a file from the pause menu. For playtesting the controls.
// Pure, so it's tested without a page; game.ts feeds it and drive-log-button.ts saves it.
import { bindings } from '../controls/bindings';

export const driveLogRules = {
  /** Samples a second of game time. */
  rate: 30,
  /** Seconds kept: the newest. */
  keep: 20 * 60,
  /** The eased steering must swing back at least this far to count as a reversal (about 1° at the wheels). */
  gap: 0.02,
  /** Asking this much steering and gas at once is both at full. */
  full: 0.95,
  /** Turning at this share of the cornering rating is at the grip limit. */
  grip: 0.9,
};

interface XZ {
  x: number;
  z: number;
}

/** A time trial as it runs: read again when the run ends, since a finish clears it the same step. */
export interface TrialState {
  id: string;
  phase: 'countdown' | 'run';
  clock: number;
  next: number;
  readonly times: readonly number[];
  /** Gates in the trial; the last is the finish. */
  gates: number;
}

/** One step of driving, as game.ts reads it. */
export interface DriveFrame extends XZ {
  vehicle: string;
  touch: boolean;
  /** The finger on the stick from its middle, px, right and down positive. */
  finger: { x: number; y: number } | null;
  /** The stick's push as the car reads it, each way -1…1. */
  push: { x: number; y: number } | null;
  keys: ReadonlySet<string>;
  steer: number;
  gas: number;
  brake: number;
  /** The steering eased in and out. */
  wheel: number;
  speed: number;
  yaw: number;
  /** Sideways acceleration as a share of the cornering rating. */
  g: number;
  trial: TrialState | null;
}

export interface DriveSample extends XZ {
  t: number;
  v: string;
  touch: boolean;
  fx?: number;
  fy?: number;
  px?: number;
  py?: number;
  keys: string;
  steer: number;
  gas: number;
  brake: number;
  wheel: number;
  speed: number;
  yaw: number;
  g: number;
  trial?: string;
  clock?: number;
  gate?: number;
}

export interface DriveRun {
  trial: string;
  vehicle: string;
  /** Its samples: from (inclusive) to (exclusive), indexes into the log's samples when it ended. */
  from: number;
  to: number;
  finished: boolean;
  time: number | null;
  gates: number;
  input: 'touch' | 'keys' | 'both';
}

/** A trial's route: its center line, and the road's half-width up to each gate. */
export interface TrialRoute {
  id: string;
  name: string;
  points: XZ[];
  halfWidths: number[];
}

export interface DriveMeasures {
  offRoad: number | null;
  meanOffset: number | null;
  maxOffset: number | null;
  atRim: number | null;
  fullBoth: number;
  gripLimited: number;
  reversals: number;
}

/** The driving keys by letter; an arrow key goes down as the letter it stands in for. */
const keyLetters: [string, readonly string[]][] = [
  ['W', bindings.driveAhead],
  ['A', bindings.steerLeft],
  ['S', bindings.driveBack],
  ['D', bindings.steerRight],
  ['R', ['ShiftLeft', 'ShiftRight']],
  ['H', ['Space']],
];

const round = (v: number, places: number) => {
  const f = 10 ** places;
  return Math.round(v * f) / f || 0;
};

export class DriveLog {
  samples: DriveSample[] = [];
  runs: DriveRun[] = [];
  private time = 0;
  private due = 0;
  /** Samples dropped from the front, so a run's start can be found after trimming. */
  private dropped = 0;
  private open: { state: TrialState; vehicle: string; from: number } | null = null;

  step(dt: number, frame: DriveFrame | null) {
    this.time += dt;
    const trial = frame?.trial?.phase === 'run' ? frame.trial : null;
    if (this.open && this.open.state !== trial) this.close();
    if (!frame) {
      this.due = 0;
      return;
    }
    this.due += dt;
    const every = 1 / driveLogRules.rate;
    if (this.due < every - 1e-9) return;
    this.due = Math.max(0, this.due - every);
    if (trial && !this.open) this.open = { state: trial, vehicle: frame.vehicle, from: this.dropped + this.samples.length };
    this.samples.push(this.sampleOf(frame));
    const most = driveLogRules.rate * driveLogRules.keep;
    if (this.samples.length > most) {
      const extra = this.samples.length - most;
      this.samples.splice(0, extra);
      this.dropped += extra;
    }
  }

  private sampleOf(f: DriveFrame): DriveSample {
    const s: DriveSample = {
      t: round(this.time, 3),
      v: f.vehicle,
      touch: f.touch,
      keys: keyLetters
        .filter(([, codes]) => codes.some((c) => f.keys.has(c)))
        .map(([l]) => l)
        .join(''),
      steer: round(f.steer, 3),
      gas: round(f.gas, 3),
      brake: round(f.brake, 3),
      wheel: round(f.wheel, 4),
      speed: round(f.speed, 2),
      x: round(f.x, 2),
      z: round(f.z, 2),
      yaw: round(f.yaw, 3),
      g: round(f.g, 3),
    };
    if (f.finger) {
      s.fx = round(f.finger.x, 1);
      s.fy = round(f.finger.y, 1);
    }
    if (f.push) {
      s.px = round(f.push.x, 3);
      s.py = round(f.push.y, 3);
    }
    if (f.trial) {
      s.trial = f.trial.id;
      s.clock = round(f.trial.clock, 3);
      s.gate = f.trial.next;
    }
    return s;
  }

  private close() {
    const o = this.open!;
    this.open = null;
    const from = Math.max(0, o.from - this.dropped),
      to = this.samples.length;
    const mine = this.samples.slice(from, to);
    const touch = mine.some((s) => s.touch),
      keys = mine.some((s) => !s.touch);
    const passed = o.state.times.length;
    const finished = passed >= o.state.gates;
    this.runs.push({
      trial: o.state.id,
      vehicle: o.vehicle,
      from,
      to,
      finished,
      time: finished ? o.state.times[o.state.gates - 1] : null,
      gates: Math.min(passed, o.state.gates),
      input: touch && keys ? 'both' : touch ? 'touch' : 'keys',
    });
  }
}

/** The distance from a point to a polyline: to its nearest piece, ends included. */
export function offsetFrom(p: XZ, line: readonly XZ[]) {
  let best = Infinity;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i],
      b = line[i + 1];
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2)) : 0;
    best = Math.min(best, Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t));
  }
  return line.length === 1 ? Math.hypot(p.x - line[0].x, p.z - line[0].z) : best;
}

/**
 * How many times the values change direction by at least `gap`: the standard steering reversal
 * count. The first move away from the start isn't one.
 */
export function reversals(values: readonly number[], gap: number) {
  if (!values.length) return 0;
  let count = 0,
    way = 0,
    extreme = values[0];
  for (const v of values) {
    if (way === 0) {
      if (Math.abs(v - extreme) >= gap) {
        way = Math.sign(v - extreme);
        extreme = v;
      }
    } else if (way > 0 ? v > extreme : v < extreme) extreme = v;
    else if (Math.abs(v - extreme) >= gap) {
      count++;
      way = -way;
      extreme = v;
    }
  }
  return count;
}

/** How well a run was driven (specs/30-touch-controls.md#drive-log). `reach` is the stick's, px. */
export function runMeasures(samples: readonly DriveSample[], route: TrialRoute | null, reach = 56): DriveMeasures {
  const each = 1 / driveLogRules.rate;
  const seconds = (test: (s: DriveSample) => boolean) => samples.filter(test).length * each;
  let off: number | null = null,
    mean: number | null = null,
    most: number | null = null;
  if (route) {
    const offsets = samples.map((s) => offsetFrom(s, route.points));
    const half = (s: DriveSample) => route.halfWidths[Math.min(route.halfWidths.length - 1, s.gate ?? 0)] ?? Infinity;
    off = samples.filter((s, i) => offsets[i] > half(s)).length * each;
    mean = offsets.length ? offsets.reduce((a, b) => a + b, 0) / offsets.length : 0;
    most = offsets.length ? Math.max(...offsets) : 0;
  }
  const touch = samples.some((s) => s.fx !== undefined);
  const minutes = samples.length > 1 ? (samples[samples.length - 1].t - samples[0].t) / 60 : 0;
  const full = driveLogRules.full;
  return {
    offRoad: off === null ? null : round(off, 2),
    meanOffset: mean === null ? null : round(mean, 2),
    maxOffset: most === null ? null : round(most, 2),
    atRim: touch ? round(seconds((s) => s.fx !== undefined && Math.hypot(s.fx, s.fy ?? 0) >= reach - 1e-6), 2) : null,
    fullBoth: round(seconds((s) => Math.abs(s.steer) >= full && s.gas >= full), 2),
    gripLimited: round(seconds((s) => s.g >= driveLogRules.grip), 2),
    reversals: minutes > 0 ? round(reversals(samples.map((s) => s.wheel), driveLogRules.gap) / minutes, 1) : 0,
  };
}

/** The saved file: the device, the stick, every sample, and each run with its route and measures. */
export function driveLogFile(
  log: DriveLog,
  routeOf: (id: string) => TrialRoute | undefined,
  device: { width: number; height: number; dpr: number },
  stick: { reach: number; band: number; scheme?: 'new' | 'old' },
) {
  return {
    kind: 'drive-log',
    version: 1,
    rules: driveLogRules,
    device,
    stick,
    runs: log.runs.map((r) => {
      const route = routeOf(r.trial) ?? null;
      return {
        ...r,
        route: route && { ...route, points: route.points.map((p) => ({ x: round(p.x, 1), z: round(p.z, 1) })) },
        measures: runMeasures(log.samples.slice(r.from, r.to), route, stick.reach),
      };
    }),
    samples: log.samples,
  };
}
