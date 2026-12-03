// Ski runs and Birch's challenges (specs/48-seasons.md#skiing): a run traced down from each
// hang-glider launch, by the steepest way down that keeps to slopes of 8–35°, steers round trees
// and buildings and stays on deep enough snow, with pairs of flags for gates along it. Birch, a
// ski patroller at Gardner Lookout, times you down them: gates in order and time against par,
// scored to 100 with medals. A missed gate is lost points, not the end. Bests are saved.
import type { Point } from '../world/map';
import { snowShare } from './snow';
import { saveKeys } from './saves';
import type { Terrain } from '../world/map';

const degree = Math.PI / 180;

export const skiRunRules = {
  /** How far each step of the trace goes (m), and the most and least a run is long (m). */
  step: 8,
  most: 2400,
  least: 100,
  /** Slopes the run keeps to (radians), and how far either way of straight down it may turn per step. */
  slope: [8 * degree, 35 * degree] as [number, number],
  turn: 80 * degree,
  /** Nothing standing within this of the line (m): Tam's woods are dense, so the run threads between the trunks. */
  clear: 1.5,
  /** Snow at least this deep (cm) at the town's starting snow: the run ends where it thins. */
  snow: 3,
  townLeast: 45,
  /** Gates: one every `every` m along the run, `width` m between the flags. */
  every: 60,
  width: 10,
  /** Par: the run at this speed (m/s), plus a start. */
  parSpeed: 11,
  parStart: 10,
  /** Points: gates and time. */
  parts: { gates: 70, time: 30 },
  /** The finish counts within this of the run's end (m). */
  finish: 20,
  storageKey: saveKeys.ski.key,
};

export interface SkiRunDef {
  id: 'eastFace' | 'westRun' | 'mayorsDrop';
  name: string;
  /** Which launch it's from, as `MillValley.launches` lists them. */
  launch: number;
}
export const skiRunDefs: SkiRunDef[] = [
  { id: 'eastFace', name: 'East Face', launch: 0 },
  { id: 'westRun', name: 'West Run', launch: 1 },
  { id: 'mayorsDrop', name: "Mayor's Drop", launch: 2 },
];

export interface Gate extends Point {
  /** The way down through it (a unit vector). */
  dx: number;
  dz: number;
}

export interface SkiRun extends SkiRunDef {
  points: Point[];
  gates: Gate[];
  length: number;
  par: number;
}

/** What the trace needs of the world. */
export interface SkiWorld {
  terrain: Terrain;
  buildingNear(x: number, z: number, margin: number): boolean;
}

/**
 * Traces a run down from `start`, heading off along `yaw` (forward is (−sin, −cos)): each step
 * picks, of the ways within `turn` of straight down, the steepest that keeps within the slopes,
 * clear of trees (`clutter`) and buildings, on snow deep enough. It may cross a road.
 */
export function traceRun(world: SkiWorld, start: Point & { yaw: number }, clutter: (x: number, z: number, r: number) => boolean): Point[] {
  const r = skiRunRules;
  const t = world.terrain;
  const points: Point[] = [{ x: start.x, z: start.z }];
  let dir = { x: -Math.sin(start.yaw), z: -Math.cos(start.yaw) };
  let length = 0;
  const deep = (x: number, z: number) => snowShare(t, x, z) * r.townLeast >= r.snow;
  for (let k = 0; k < r.most / r.step; k++) {
    const p = points[points.length - 1];
    let best: { x: number; z: number; drop: number } | null = null;
    for (let a = -r.turn; a <= r.turn + 1e-6; a += r.turn / 8) {
      const c = Math.cos(a),
        s = Math.sin(a);
      const dx = dir.x * c - dir.z * s,
        dz = dir.x * s + dir.z * c;
      const x = p.x + dx * r.step,
        z = p.z + dz * r.step;
      const drop = t.heightAt(p.x, p.z) - t.heightAt(x, z);
      const slope = Math.atan2(drop, r.step);
      // The first steps run off the launch, whatever its pitch.
      if (k > 2 && (slope < r.slope[0] || slope > r.slope[1])) continue;
      // Roads it may cross; buildings and trees it goes round.
      if (drop <= 0 || !deep(x, z) || world.buildingNear(x, z, r.clear) || clutter(x, z, r.clear)) continue;
      // Steepest within the band, a little in favor of keeping straight.
      const score = drop - Math.abs(a) * 0.5;
      if (!best || score > best.drop) best = { x, z, drop: score };
    }
    if (!best) break;
    dir = { x: (best.x - p.x) / r.step, z: (best.z - p.z) / r.step };
    points.push({ x: best.x, z: best.z });
    length += r.step;
  }
  return length >= r.least ? points : [];
}

/** Every run, traced from its launch on this map (those whose launch it lacks left out). */
export function traceRuns(world: SkiWorld & { launches: (Point & { yaw: number })[] }, clutter: (x: number, z: number, r: number) => boolean): SkiRun[] {
  return skiRunDefs.flatMap((d) => (world.launches[d.launch] ? [skiRun(d, traceRun(world, world.launches[d.launch], clutter))] : []));
}

/** A run with its gates along it and its par. */
export function skiRun(def: SkiRunDef, points: Point[]): SkiRun {
  const r = skiRunRules;
  const gates: Gate[] = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) total += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
  // A short run's gates come closer: at least three of them.
  const every = Math.min(r.every, total / 4);
  let along = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    along += l;
    if (along >= every * (gates.length + 1) && i < points.length - 2) gates.push({ x: b.x, z: b.z, dx: (b.x - a.x) / l, dz: (b.z - a.z) / l });
  }
  return { ...def, points, gates, length: along, par: Math.round(along / r.parSpeed + r.parStart) };
}

export type Medal = 'gold' | 'silver' | 'bronze';
export const skiMedal = (score: number): Medal | null => (score >= 90 ? 'gold' : score >= 70 ? 'silver' : score >= 50 ? 'bronze' : null);

/** A timed run down: gates in order, then the finish, against par. */
export class SkiTry {
  next = 0;
  passed = 0;
  time = 0;
  done = false;
  finished = false;

  constructor(readonly run: SkiRun) {}

  /** Steps `dt` s with you at `at`: a gate counts when you pass within its flags. */
  step(dt: number, at: Point) {
    if (this.done) return;
    const r = skiRunRules;
    this.time += dt;
    // Past the next gate's line, through it or not.
    while (this.next < this.run.gates.length) {
      const g = this.run.gates[this.next];
      const along = (at.x - g.x) * g.dx + (at.z - g.z) * g.dz;
      if (along < 0) break;
      const across = Math.abs(-(at.x - g.x) * g.dz + (at.z - g.z) * g.dx);
      if (along < 15 && across <= r.width / 2 + 1) this.passed++;
      this.next++;
    }
    const end = this.run.points[this.run.points.length - 1];
    if (Math.hypot(at.x - end.x, at.z - end.z) <= r.finish) {
      this.done = this.finished = true;
      this.next = this.run.gates.length;
    } else if (this.time > this.run.par * 2 + 60) this.done = true;
  }

  score() {
    const r = skiRunRules;
    const gates = this.run.gates.length ? this.passed / this.run.gates.length : 1;
    const time = this.finished ? Math.min(1, this.run.par / Math.max(this.time, 1)) : 0;
    return Math.round(r.parts.gates * gates + r.parts.time * time);
  }
}

/** Saved bests, by run: checked, bad data dropped. */
export function loadSkiBests(storage: { getItem(k: string): string | null } | undefined): Record<string, number> {
  try {
    const raw = JSON.parse(storage?.getItem(skiRunRules.storageKey) ?? '{}');
    const out: Record<string, number> = {};
    for (const d of skiRunDefs) if (typeof raw?.[d.id] === 'number' && raw[d.id] >= 0 && raw[d.id] <= 100) out[d.id] = Math.round(raw[d.id]);
    return out;
  } catch {
    return {};
  }
}
