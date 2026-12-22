// The ghosts of your best runs on time trials and rally stages (specs/24-activities.md#ghosts):
// one for each vehicle on each route, recorded as you race and kept in the browser.
import type { SettingsStorage } from '../settings';
import type { Trial } from './activity-map';
import { GhostPath, jumped, PathRecorder, readPath, type SavedPath } from './ghost-path';
import type { LapCar } from './hot-laps';
import { saveKeys } from './saves';
import { specs, type ModelId } from './vehicles';

export const ghostRules = {
  /** Vehicles kept on each route: those raced there last, and always the quickest. */
  vehicles: 4,
  /** A saved run starts this near its route's start, and ends this near its finish, m, or the road has moved since. */
  ends: 20,
};

interface SavedRun extends SavedPath {
  /** When each gate was passed, the finish too, hundredths of a second. */
  splits: number[];
}

const modelOf = (key: string) => key.split(':')[0] as ModelId;
const nameOf = (key: string) => specs[modelOf(key)].name;

/** A run to race against. */
export class RunGhost extends GhostPath {
  /** Seconds in that each gate was passed, the finish last. */
  readonly splits: number[];
  readonly model: ModelId;
  readonly name: string;

  constructor(
    key: string,
    readonly saved: SavedRun,
  ) {
    super(saved);
    this.splits = saved.splits.map((s) => s / 100);
    this.model = modelOf(key);
    this.name = nameOf(key);
  }

  /** Is it a run somebody could have driven, on `t` as the map has it now? */
  sound(t: Trial) {
    const a = this.poses[0], b = this.poses.at(-1), end = t.gates.at(-1)!;
    return this.driven && Math.hypot(a.x - t.start.x, a.z - t.start.z) < ghostRules.ends && Math.hypot(b!.x - end.x, b!.z - end.z) < ghostRules.ends &&
      this.splits.length === t.gates.length && this.splits.every((s, i) => s > (this.splits[i - 1] ?? 0) && s < this.time + 0.02);
  }
}

function readRun(t: Trial, key: string, raw: unknown): RunGhost | null {
  const saved = (raw ?? {}) as Partial<SavedRun>, path = readPath(saved), { splits } = saved;
  if (!path || !Array.isArray(splits) || !splits.every(Number.isInteger)) return null;
  if (!Object.hasOwn(specs, modelOf(key)) || specs[modelOf(key)].kind !== 'car') return null;
  const run = new RunGhost(key, { ...path, splits });
  return run.sound(t) ? run : null;
}

export class TrialGhosts {
  /** The run you're chasing; null with none on this route yet. */
  ghost: RunGhost | null = null;
  /** Each route's runs by vehicle, the one raced last at the end. */
  private readonly runs = new Map<string, Map<string, RunGhost>>();
  private trial = '';
  private last: { time: number; at: LapCar } | null = null;
  private path: PathRecorder | null = null;

  constructor(
    trials: readonly Trial[],
    private readonly storage: SettingsStorage | undefined,
    /** What you're driving, and where it is; null in nothing that races. */
    private readonly look: () => LapCar | null,
  ) {
    try {
      const saved = JSON.parse(storage?.getItem(saveKeys.trialGhosts.key) ?? 'null');
      if (saved?.version !== 1) return;
      for (const t of trials)
        for (const [key, raw] of Object.entries(saved.runs?.[t.id] ?? {})) {
          const run = readRun(t, key, raw);
          if (run) this.on(t.id).set(key, run);
        }
    } catch {
      // Damaged, or storage blocked: no ghosts yet.
    }
  }

  private on(trial: string) {
    let runs = this.runs.get(trial);
    if (!runs) this.runs.set(trial, (runs = new Map()));
    return runs;
  }

  private quickest(trial: string) {
    let best: [string, RunGhost] | null = null;
    for (const run of this.on(trial)) if (!best || run[1].time < best[1].time) best = run;
    return best;
  }

  /** What you're driving, by name. */
  get driving() {
    const car = this.look();
    return car ? nameOf(car.key) : 'car';
  }

  /** On `trial`'s start line: the run you'll chase, your best in this vehicle or else in any. */
  line(trial: string) {
    this.trial = trial;
    this.path = this.last = null;
    const car = this.look();
    return (this.ghost = (car && this.on(trial).get(car.key)) ?? this.quickest(trial)?.[1] ?? null);
  }

  /** Go: the clock runs from here. */
  go() {
    // The driving model may have changed on the line.
    this.line(this.trial);
    const at = this.look();
    if (!at) return;
    this.last = { time: 0, at: { ...at } };
    this.path = new PathRecorder({ ...at });
  }

  /** `time` seconds in. A run that isn't driven all the way in one vehicle, handling one way, isn't kept. */
  step(time: number) {
    const { path, last } = this;
    if (!path || !last || time <= last.time) return;
    const at = this.look();
    if (!at || at.id !== last.at.id || at.key !== last.at.key || jumped(last.at, at, time - last.time)) {
      this.path = null;
      return;
    }
    const now = { time, at: { ...at } };
    path.record(time, last, now);
    this.last = now;
  }

  /** Over the finish at `time`, having passed the gates at `splits`: whether it's your best in this vehicle, and kept. */
  finish(time: number, splits: readonly number[]) {
    const { path, last } = this;
    this.path = null;
    if (!path || !last) return false;
    const { key } = last.at, runs = this.on(this.trial), before = runs.get(key);
    if (before && before.time <= time) return false;
    runs.delete(key);
    runs.set(key, new RunGhost(key, { ...path.finish(time, last.at), splits: splits.map((s) => Math.round(s * 100)) }));
    const quickest = this.quickest(this.trial)![0];
    for (const old of [...runs.keys()]) if (runs.size > ghostRules.vehicles && old !== quickest && old !== key) runs.delete(old);
    this.save();
    return true;
  }

  private save() {
    const runs = Object.fromEntries([...this.runs].map(([t, of]) => [t, Object.fromEntries([...of].map(([key, run]) => [key, run.saved]))]));
    try {
      this.storage?.setItem(saveKeys.trialGhosts.key, JSON.stringify({ version: 1, runs }));
    } catch {
      // Full, or private browsing. They're still there this visit.
    }
  }
}
