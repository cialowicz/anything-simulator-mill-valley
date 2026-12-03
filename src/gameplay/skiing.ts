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
  /**
   * A run led down a guide (`via`): it aims for the guide `lead` m on, and may rise `rise` m in a
   * step (carried over on its speed). It goes through the trees, which its glade clears, and over
   * thin snow, which the run's own packed snow covers; it may be `most` m long.
   */
  lead: 40,
  pull: 3,
  rise: 1.2,
  ledMost: 3200,
  /** The packed snow down each run, `width` m across, holding at least `share` of the snow (16 cm at the town's starting 45). */
  piste: { width: 10, share: 0.35 },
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
  id: 'cascade' | 'westRun' | 'mayorsDrop';
  name: string;
  /** Which launch it's from, as `MillValley.launches` lists them. */
  launch: number;
  /** A guide it follows roughly down, ending where the run ends, instead of the steepest way down. */
  via?: Point[];
}

/** Cascade Creek from its head below Gardner Lookout down to Cascade Park (the last point), every 80 m or so. */
const cascadeCreek: Point[] = [
  [-2756, -2262], [-2691, -2183], [-2628, -2100], [-2538, -2004], [-2489, -1927], [-2408, -1864],
  [-2340, -1789], [-2254, -1749], [-2161, -1715], [-2091, -1672], [-1996, -1661], [-1917, -1625],
  [-1835, -1554], [-1743, -1524], [-1711, -1438], [-1638, -1374], [-1575, -1277], [-1527, -1183],
  [-1517, -1100], [-1537, -1015], [-1539, -915], [-1566, -805], [-1513, -723], [-1489, -724],
].map(([x, z]) => ({ x, z }));

export const skiRunDefs: SkiRunDef[] = [
  // Was the East Face, 200 m down to where the snow thinned; a best on it doesn't count for this.
  { id: 'cascade', name: 'Cascade Run', launch: 0, via: cascadeCreek },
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
export function traceRun(world: SkiWorld, start: Point & { yaw: number }, clutter: (x: number, z: number, r: number) => boolean, via?: Point[]): Point[] {
  if (via?.length) return traceLed(world, start, via);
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

/**
 * Traces a run led down `via` from `start`: each step picks, of the ways within `turn` of the way
 * it's going, the one that best heads for the guide `lead` m on while dropping, never steeper than
 * the slopes allow nor rising more than `rise`, clear of buildings and out of the water. It ends at
 * the guide's last point; with no way on, it ends where it got to.
 */
function traceLed(world: SkiWorld & { waterLevel?: number }, start: Point & { yaw: number }, via: Point[]): Point[] {
  const r = skiRunRules;
  const t = world.terrain;
  const points: Point[] = [{ x: start.x, z: start.z }];
  let dir = { x: -Math.sin(start.yaw), z: -Math.cos(start.yaw) };
  let next = 0;
  const end = via[via.length - 1];
  for (let k = 0; k < r.ledMost / r.step; k++) {
    const p = points[points.length - 1];
    if (Math.hypot(end.x - p.x, end.z - p.z) <= r.step) {
      points.push({ x: end.x, z: end.z });
      break;
    }
    // The guide point to aim for: the first more than `lead` m on that's still ahead.
    while (next < via.length - 1 && Math.hypot(via[next].x - p.x, via[next].z - p.z) < r.lead) next++;
    const aim = via[next];
    const al = Math.hypot(aim.x - p.x, aim.z - p.z) || 1;
    let best: { x: number; z: number; score: number } | null = null;
    for (let a = -r.turn; a <= r.turn + 1e-6; a += r.turn / 8) {
      const c = Math.cos(a),
        s = Math.sin(a);
      const dx = dir.x * c - dir.z * s,
        dz = dir.x * s + dir.z * c;
      const x = p.x + dx * r.step,
        z = p.z + dz * r.step;
      const drop = t.heightAt(p.x, p.z) - t.heightAt(x, z);
      if (k > 2 && Math.atan2(drop, r.step) > r.slope[1]) continue;
      if (drop < -r.rise || world.buildingNear(x, z, r.clear)) continue;
      if (world.waterLevel !== undefined && t.heightAt(x, z) <= world.waterLevel) continue;
      const toward = (dx * (aim.x - p.x) + dz * (aim.z - p.z)) / al;
      const score = Math.min(drop, 2) + r.pull * toward - Math.abs(a) * 0.5;
      if (!best || score > best.score) best = { x, z, score };
    }
    if (!best) break;
    dir = { x: (best.x - p.x) / r.step, z: (best.z - p.z) / r.step };
    points.push({ x: best.x, z: best.z });
  }
  return points.length * r.step >= r.least ? points : [];
}

/** Every run, traced from its launch on this map (those whose launch it lacks left out). */
export function traceRuns(world: SkiWorld & { launches: (Point & { yaw: number })[] }, clutter: (x: number, z: number, r: number) => boolean): SkiRun[] {
  return skiRunDefs.flatMap((d) => (world.launches[d.launch] ? [skiRun(d, traceRun(world, world.launches[d.launch], clutter, d.via))] : []));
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
