// Lap times at Lagunitas Ridge, in anything with wheels, and a ghost of each vehicle's best
// (specs/83-ridge-lap-times.md). `HotLaps` watches the car go round, `LapBook` keeps the bests.
import type { Car } from '../physics/car';
import type { SettingsStorage } from '../settings';
import { apron, pitEdge } from '../world/lagunitas';
import { barrier, runoff, widthAt, type Profile } from '../world/ridge-profile';
import { saveKeys } from './saves';
import { isWrecked, type Simulation } from './simulation';
import { formulaRaceId, type ModelId } from './vehicles';

export const lapRules = {
  /** Where the start/finish line crosses the circuit, m round it, and how many gates the lap has, the line included. */
  line: 643,
  gates: 64,
  /** A gate counts this far above or below the road, m: not on the road that passes underneath. */
  height: 4,
  /** Laps quicker or longer than this aren't real, s. */
  quickest: 40,
  longest: 1800,
  /** Off the circuit for this long, s, or this many gates back the way you came, loses the lap. */
  away: 4,
  back: 2,
  /** The ghost's samples: one every so many seconds, and halved in number past this many. */
  every: 0.2,
  most: 1200,
};

/** Numbers a sample takes in the save: x, y and z (cm), heading and trailer angle (mrad), each as the change from the last. */
const stride = 5;
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export interface LapPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** A trailer's angle to the tractor, rad. */
  trailer: number;
}

/** The vehicle being driven, as the timer sees it: which one, and the best it's chasing. */
export interface LapCar extends LapPose {
  id: string;
  key: string;
  wrecked?: boolean;
}

/** Which best a vehicle has: its model's, and for those the Default model handles, Realistic's kept apart. */
export function lapKey(model: ModelId, car: Pick<Car, 'takesArcade' | 'handling'>) {
  return car.takesArcade && car.handling !== 'arcade' ? `${model}:realistic` : model;
}

/** A lap time as the circuit shows it: 1:52.34, or a dash for none. */
export const lapTime = (t: number) => {
  const hundredths = Math.round(t * 100);
  return t > 0 ? `${Math.floor(hundredths / 6000)}:${((hundredths % 6000) / 100).toFixed(2).padStart(5, '0')}` : '–';
};

/** The car, truck or bike you're driving, for the timer; null for anything else, and in a Formula race. */
export function timedCar(game: Pick<Simulation, 'current' | 'car' | 'mode'>): LapCar | null {
  const e = game.current, { car } = game;
  if (!e || !car || game.mode !== e.id || e.id === formulaRaceId) return null;
  const { x, y, z } = car.body.position;
  return { id: e.id, key: lapKey(e.model, car), x, y, z, yaw: car.body.yaw, trailer: car.trailer?.angle ?? 0, wrecked: isWrecked(e) };
}

/** A lap as it's saved. */
interface SavedLap {
  time: number;
  every: number;
  /** When each gate after the line was passed, hundredths of a second. */
  splits: number[];
  path: number[];
}

/** A lap to drive again: where the vehicle was at any moment of it. */
export class LapGhost {
  private readonly poses: LapPose[] = [];
  /** Seconds into the lap that each gate after the line was passed. */
  readonly splits: number[];
  readonly time: number;

  constructor(readonly saved: SavedLap) {
    this.time = saved.time;
    this.splits = saved.splits.map((s) => s / 100);
    const at = [0, 0, 0, 0, 0];
    for (let i = 0; i < saved.path.length; i += stride) {
      for (let j = 0; j < stride; j++) at[j] += saved.path[i + j];
      this.poses.push({ x: at[0] / 100, y: at[1] / 100, z: at[2] / 100, yaw: at[3] / 1000, trailer: at[4] / 1000 });
    }
  }

  private when(i: number) {
    return i === this.poses.length - 1 ? this.time : i * this.saved.every;
  }

  /** Is it a lap somebody could have driven? A damaged save isn't. */
  get sound() {
    const p = this.poses, last = p.length - 1;
    if (last < 2 || this.when(last) <= this.when(last - 1)) return false;
    for (let i = 1; i <= last; i++) if (Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z) > 130 * (this.when(i) - this.when(i - 1)) + 4) return false;
    return Math.hypot(p[last].x - p[0].x, p[last].z - p[0].z) < 2 * apron.edge && this.splits.every((s, i) => s > (this.splits[i - 1] ?? 0) && s < this.time);
  }

  /** Where it was `time` seconds into the lap; null before and after it. */
  at(time: number): LapPose | null {
    const p = this.poses, last = p.length - 1;
    if (time < 0 || time > this.time) return null;
    const i = Math.min(last - 1, Math.floor(time / this.saved.every));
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

/** Every vehicle's best lap, kept in the browser. */
export class LapBook {
  private readonly laps = new Map<string, LapGhost>();

  constructor(private readonly storage?: SettingsStorage) {
    try {
      const saved = JSON.parse(storage?.getItem(saveKeys.laps.key) ?? 'null');
      if (saved?.version !== 1 || !saved.laps || typeof saved.laps !== 'object') return;
      for (const [key, lap] of Object.entries(saved.laps)) {
        const ghost = readLap(lap);
        if (ghost) this.laps.set(key, ghost);
      }
    } catch {
      // Damaged, or storage blocked: no bests yet.
    }
  }

  keys() {
    return [...this.laps.keys()];
  }

  /** The best lap with `key`, s; 0 for none. */
  best(key: string) {
    return this.laps.get(key)?.time ?? 0;
  }

  ghost(key: string) {
    return this.laps.get(key) ?? null;
  }

  keep(key: string, lap: SavedLap) {
    this.laps.set(key, new LapGhost(lap));
    try {
      this.storage?.setItem(saveKeys.laps.key, JSON.stringify({ version: 1, laps: Object.fromEntries([...this.laps].map(([k, g]) => [k, g.saved])) }));
    } catch {
      // Full, or private browsing. It's still there this visit.
    }
  }
}

function readLap(raw: unknown): LapGhost | null {
  const { time, every, splits, path } = (raw ?? {}) as Partial<SavedLap>;
  if (typeof time !== 'number' || !(time >= lapRules.quickest && time <= lapRules.longest)) return null;
  if (typeof every !== 'number' || !(every >= lapRules.every)) return null;
  if (!Array.isArray(splits) || splits.length !== lapRules.gates - 1 || !splits.every(Number.isInteger)) return null;
  if (!Array.isArray(path) || path.length % stride || path.length > stride * (lapRules.most + 2) || !path.every(Number.isInteger)) return null;
  // One sample each `every` from the line, and the finish.
  if (Math.abs(path.length / stride - 2 - time / every) > 1.01) return null;
  const ghost = new LapGhost({ time, every, splits, path });
  return ghost.sound ? ghost : null;
}

/** Times whatever you drive round the circuit. `step` is told where it is, and null when you're in nothing it times. */
export class HotLaps {
  running = false;
  /** The last lap finished, s; 0 for none since you got in. */
  last = 0;
  /** Ahead of the ghost (negative) or behind it at the last gate, s. */
  gap: number | null = null;
  /** Why the last lap was lost, until the next one starts. */
  lost = '';
  /** The lap just finished: whether it's your best, and how it compares with the best before it (null: your first). */
  result: { time: number; at: number; best: boolean; gap: number | null } | null = null;
  /** The lap you're chasing. */
  ghost: LapGhost | null = null;
  private since = 0;
  private gate = 0;
  private offAt: number | null = null;
  private before: { time: number; car: LapCar } | null = null;
  private samples: LapPose[] = [];
  private splits: number[] = [];
  private every = lapRules.every;
  private readonly gates;

  constructor(
    private readonly lap: Profile,
    private readonly book: LapBook,
  ) {
    this.gates = Array.from({ length: lapRules.gates }, (_, i) => {
      const s = (lapRules.line + (i * lap.length) / lapRules.gates) % lap.length;
      const p = lap.at(s);
      const edge = (side: number) => Math.abs(barrier(s, side) ?? widthAt(s) + runoff(s, side));
      const right = edge(1);
      // The pit lane passes its gates too, and the line runs on across the apron.
      return { ...p, dx: -Math.sin(p.yaw), dz: -Math.cos(p.yaw), left: edge(-1), track: right, right: Math.max(right, i ? pitEdge(s) : apron.edge) };
    });
  }

  /** Seconds into this lap. */
  time(now: number) {
    return this.running ? now - this.since : 0;
  }

  /** Where the ghost is now, while there's one to chase. */
  ghostAt(now: number) {
    return this.running ? (this.ghost?.at(now - this.since) ?? null) : null;
  }

  /** On or beside the circuit, where the clock shows. */
  onCircuit(p: { x: number; y: number; z: number }) {
    const on = this.lap.project(p.x, p.z);
    if (!on || Math.abs(p.y - on.y) > 2 * lapRules.height) return false;
    const edge = on.d < 0 ? Math.abs(barrier(on.s, -1) ?? widthAt(on.s) + runoff(on.s, -1)) : Math.max(Math.abs(barrier(on.s, 1) ?? widthAt(on.s) + runoff(on.s, 1)), pitEdge(on.s));
    return Math.abs(on.d) < edge + 6;
  }

  step(now: number, car: LapCar | null) {
    const b = this.before;
    this.before = car && { time: now, car: { ...car } };
    if (!car) {
      this.lose('you got out');
      this.last = 0;
      return;
    }
    if (car.wrecked) return this.lose('wrecked');
    if (!b) return;
    if (b.car.id !== car.id) {
      this.last = 0;
      return this.lose('different vehicle');
    }
    if (b.car.key !== car.key) {
      this.last = 0;
      return this.lose('driving model changed');
    }
    const dt = now - b.time;
    if (dt <= 0) return;
    // Put somewhere else: a reset, a tow or a fast trip.
    if (Math.hypot(car.x - b.car.x, car.z - b.car.z) > 120 * dt + 6) return this.lose('reset');
    if (this.running && now - this.since > lapRules.longest) return this.lose('half an hour is up');

    while (this.running && this.gate + 1 < lapRules.gates) {
      const c = this.crossing(this.gate + 1, b.car, car);
      if (!c) break;
      this.gate++;
      const split = b.time + c.f * dt - this.since;
      this.splits.push(split);
      const best = this.ghost?.splits[this.gate - 1];
      this.gap = best === undefined ? null : split - best;
    }
    const over = this.crossing(0, b.car, car);
    if (over) {
      const at = b.time + over.f * dt;
      if (this.running && this.gate === lapRules.gates - 1 && over.d <= this.gates[0].track) this.finish(at, b, car, now);
      this.start(at, b.car, car, over.f);
    }
    if (!this.running) return;
    this.record(now, b, car, now);
    this.follow(now, car);
  }

  /** Where and how far across the car passed gate `i` this step, going the right way. */
  private crossing(i: number, a: LapCar, b: LapCar) {
    const g = this.gates[i];
    const from = (a.x - g.x) * g.dx + (a.z - g.z) * g.dz, to = (b.x - g.x) * g.dx + (b.z - g.z) * g.dz;
    if (from >= 0 || to < 0) return null;
    const f = from / (from - to);
    const x = mix(a.x, b.x, f) - g.x, z = mix(a.z, b.z, f) - g.z, d = z * g.dx - x * g.dz;
    if (d < -g.left || d > g.right || Math.abs(mix(a.y, b.y, f) - g.y) > lapRules.height) return null;
    return { f, d };
  }

  private start(at: number, a: LapCar, b: LapCar, f: number) {
    this.running = true;
    this.since = at;
    this.gate = 0;
    this.gap = null;
    this.lost = '';
    this.offAt = null;
    this.ghost = this.book.ghost(b.key);
    this.every = lapRules.every;
    this.samples = [between(a, b, f)];
    this.splits = [];
  }

  private finish(at: number, b: { time: number; car: LapCar }, car: LapCar, now: number) {
    const time = at - this.since, before = this.book.best(car.key);
    this.record(at, b, car, now);
    // The last sample is the finish, however soon after the one before it.
    if (time - (this.samples.length - 1) * this.every < 0.02) this.samples.pop();
    this.samples.push(between(b.car, car, (at - b.time) / (now - b.time)));
    const best = time >= lapRules.quickest && (!before || time < before);
    this.last = time;
    this.result = { time, at, best, gap: before ? time - before : null };
    if (best) this.book.keep(car.key, { time: Math.round(time * 1000) / 1000, every: this.every, splits: this.splits.map((s) => Math.round(s * 100)), path: pack(this.samples) });
  }

  private lose(why: string) {
    if (this.running) this.lost = why;
    this.running = false;
    this.gap = null;
    this.ghost = null;
  }

  /** The samples due by `until`, from between the last look and this one. */
  private record(until: number, b: { time: number; car: LapCar }, car: LapCar, now: number) {
    for (;;) {
      const due = this.since + this.samples.length * this.every;
      if (due > until) return;
      this.samples.push(between(b.car, car, Math.max(0, (due - b.time) / (now - b.time))));
      if (this.samples.length <= lapRules.most) continue;
      this.samples = this.samples.filter((_, i) => i % 2 === 0);
      this.every *= 2;
    }
  }

  /** Loses the lap past a gate you missed, well back the way you came, or off the circuit. */
  private follow(now: number, car: LapCar) {
    const { length } = this.lap, apart = length / lapRules.gates;
    const on = this.lap.project(car.x, car.z);
    if (!on || !this.onCircuit(car)) {
      this.offAt ??= now;
      if (now - this.offAt > lapRules.away) this.lose('off the circuit');
      return;
    }
    this.offAt = null;
    const rel = (((on.s - lapRules.line - this.gate * apart) % length) + 1.5 * length) % length - length / 2;
    if (rel > apart + 3) this.lose('missed a gate');
    else if (rel < -lapRules.back * apart) this.lose('turned back');
  }
}

function between(a: LapPose, b: LapPose, f: number): LapPose {
  return { x: mix(a.x, b.x, f), y: mix(a.y, b.y, f), z: mix(a.z, b.z, f), yaw: a.yaw + f * angle(b.yaw - a.yaw), trailer: mix(a.trailer, b.trailer, f) };
}

/** The samples as whole numbers, each the change from the one before, so rounding never adds up. */
function pack(samples: LapPose[]) {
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
