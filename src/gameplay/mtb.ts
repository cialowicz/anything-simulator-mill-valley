// Downhill mountain biking on Mt. Tam (specs/52-autumn.md#downhill-mountain-biking):
// Birch's three ski runs (Cascade Run, West Run, Mayor's Drop) traced without requiring snow,
// plus Repack down Old Railroad Grade fire road. Built trail features (tabletops, step-downs,
// banked berms, drops and rollers) integrate smoothly into world.ground() in autumn only.
import type { MillValley, Point } from '../world/map';
import { saveKeys } from './saves';
import { skiRunDefs, skiRunRules, type Gate, type SkiWorld } from './skiing';

const degree = Math.PI / 180;

export type MtbRunId = 'cascade' | 'westRun' | 'mayorsDrop' | 'repack';
export type MtbFeatureKind = 'tabletop' | 'stepDown' | 'berm' | 'drop' | 'roller';
export type MtbTrickKind = '360' | 'tabletop' | 'whip' | 'backflip';
export type MtbMedal = 'gold' | 'silver' | 'bronze' | null;

export const mtbRules = {
  /** Pedaling still caps around 11 m/s flat, but gravity downhill carries you up to ~22 m/s. */
  downhillTopSpeed: 22,
  /** Bunny hop upward impulse (m/s) when tapping Space on a rolling mountain bike. */
  bunnyHopSpeed: 4.6,
  /** Minimum rolling speed (m/s) to bunny hop. */
  bunnyHopMinSpeed: 1.5,
  /** Cooldown between bunny hops (s). */
  bunnyHopCooldown: 0.45,
  /** Seconds shaved off effective time per 100 trick points. */
  trickSecondsPer100: 2.0,
  /** Par downhill speed (m/s) for long runs. */
  parSpeed: 12.5,
  parStart: 8,
  /** Gate spacing (m) and width (m). */
  gateEvery: 65,
  gateWidth: 11,
  finishRadius: 22,
  /** Crooked landing tolerance: mid-rotation between 22% and 78% of a full flip/spin wipes out. */
  wipeoutBand: [0.22, 0.78] as [number, number],
  /** Trick base points and nominal duration (s) to complete one full trick. */
  tricks: {
    tabletop: { points: 80, duration: 0.48, label: 'Tabletop' },
    whip: { points: 100, duration: 0.52, label: 'Tail Whip' },
    '360': { points: 140, duration: 0.68, label: '360 Spin' },
    backflip: { points: 180, duration: 0.76, label: 'Backflip' },
  } as Record<MtbTrickKind, { points: number; duration: number; label: string }>,
  storageKey: saveKeys.mtb.key,
};

export interface MtbFeature {
  kind: MtbFeatureKind;
  x: number;
  z: number;
  /** Unit forward vector down the trail. */
  dx: number;
  dz: number;
  length: number;
  width: number;
  height: number;
  /** Bank direction for berms: +1 right bank, -1 left bank. */
  bank?: number;
}

export interface MtbRun {
  id: MtbRunId;
  name: string;
  /** Hang-glider launch index, or -1 for Repack (Old Railroad Grade). */
  launch: number;
  /** Whether trees should be thinned into glades along this run (false for fire road Repack). */
  cutGlade: boolean;
  points: Point[];
  gates: Gate[];
  features: MtbFeature[];
  /** Where the waiting mountain bike rack stands near the launch (clear of any hang glider). */
  rack: { x: number; z: number; yaw: number };
  /** Where the rider & mountain bike start the run (clear of both the hang glider and the bike rack). */
  start: { x: number; z: number; yaw: number };
  length: number;
  par: number;
  /** Mayor's Drop is a short jump line (~100 m) emphasizing airtime and tricks. */
  jumpLine?: boolean;
}

/** Traces a dry downhill line from `start` without requiring snow (mirrors ski `traceRun`). */
function traceDryRun(world: SkiWorld, start: Point & { yaw: number }, clutter: (x: number, z: number, r: number) => boolean): Point[] {
  const r = skiRunRules;
  const t = world.terrain;
  const points: Point[] = [{ x: start.x, z: start.z }];
  let dir = { x: -Math.sin(start.yaw), z: -Math.cos(start.yaw) };
  let length = 0;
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
      if (k > 2 && (slope < r.slope[0] || slope > r.slope[1])) continue;
      if (drop <= 0 || world.buildingNear(x, z, r.clear) || clutter(x, z, r.clear)) continue;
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

/** Traces a guided downhill line (Cascade Run down Cascade Creek) without requiring snow. */
function traceLedDry(world: SkiWorld & { waterLevel?: number }, start: Point & { yaw: number }, via: Point[]): Point[] {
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
      const y = t.heightAt(x, z);
      const drop = t.heightAt(p.x, p.z) - y;
      if (drop < -r.rise || Math.atan2(Math.max(0, drop), r.step) > r.slope[1]) continue;
      if ((world.waterLevel !== undefined && y < world.waterLevel + 0.5) || world.buildingNear(x, z, r.clear)) continue;
      const toward = (dx * (aim.x - p.x) + dz * (aim.z - p.z)) / al;
      const score = toward * r.pull + Math.max(0, drop) - Math.abs(a) * 0.25;
      if (!best || score > best.score) best = { x, z, score };
    }
    if (!best) break;
    dir = { x: (best.x - p.x) / r.step, z: (best.z - p.z) / r.step };
    points.push({ x: best.x, z: best.z });
  }
  return points;
}

/** Places gates evenly along `points`. */
function placeGates(points: Point[], every = mtbRules.gateEvery): Gate[] {
  const gates: Gate[] = [];
  let acc = 0,
    next = every * 0.6;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    const seg = Math.hypot(b.x - a.x, b.z - a.z);
    if (seg < 1e-4) continue;
    const dx = (b.x - a.x) / seg,
      dz = (b.z - a.z) / seg;
    while (acc + seg >= next) {
      const t = (next - acc) / seg;
      gates.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx, dz });
      next += every;
    }
    acc += seg;
  }
  return gates;
}

/** Places tabletops, step-downs, banked berms, drops and rollers along a traced run. */
function buildFeatures(points: Point[], jumpLine = false): MtbFeature[] {
  const features: MtbFeature[] = [];
  let dist = 0;
  let lastFeatureDist = -20;
  const minGap = jumpLine ? 22 : 45;
  let pattern = 0;
  for (let i = 2; i < points.length - 2; i++) {
    const prev = points[i - 1],
      cur = points[i],
      next = points[i + 1];
    const seg = Math.hypot(cur.x - prev.x, cur.z - prev.z);
    dist += seg;
    if (dist - lastFeatureDist < minGap) continue;
    const l1 = Math.hypot(cur.x - prev.x, cur.z - prev.z) || 1;
    const l2 = Math.hypot(next.x - cur.x, next.z - cur.z) || 1;
    const d1x = (cur.x - prev.x) / l1,
      d1z = (cur.z - prev.z) / l1;
    const d2x = (next.x - cur.x) / l2,
      d2z = (next.z - cur.z) / l2;
    const cross = d1x * d2z - d1z * d2x;
    const dot = Math.max(-1, Math.min(1, d1x * d2x + d1z * d2z));
    const turnAngle = Math.acos(dot);
    const dx = (d1x + d2x) * 0.5,
      dz = (d1z + d2z) * 0.5;
    const dl = Math.hypot(dx, dz) || 1;
    const fx = dx / dl,
      fz = dz / dl;

    if (!jumpLine && turnAngle > 14 * degree) {
      features.push({
        kind: 'berm',
        x: cur.x,
        z: cur.z,
        dx: fx,
        dz: fz,
        length: 15,
        width: 8.0,
        height: 0.65,
        bank: cross >= 0 ? 1 : -1,
      });
      lastFeatureDist = dist;
      continue;
    }

    const cycle: MtbFeatureKind[] = jumpLine ? ['tabletop', 'stepDown', 'tabletop', 'drop'] : ['tabletop', 'roller', 'stepDown', 'drop'];
    const kind = cycle[pattern++ % cycle.length];
    if (kind === 'tabletop') {
      features.push({ kind, x: cur.x, z: cur.z, dx: fx, dz: fz, length: 13, width: 7.5, height: jumpLine ? 0.8 : 0.65 });
    } else if (kind === 'stepDown') {
      features.push({ kind, x: cur.x, z: cur.z, dx: fx, dz: fz, length: 11, width: 7.2, height: jumpLine ? 0.75 : 0.6 });
    } else if (kind === 'drop') {
      features.push({ kind, x: cur.x, z: cur.z, dx: fx, dz: fz, length: 10, width: 7.0, height: 0.5 });
    } else {
      features.push({ kind: 'roller', x: cur.x, z: cur.z, dx: fx, dz: fz, length: 11, width: 7.2, height: 0.42 });
    }
    lastFeatureDist = dist;
  }
  return features;
}

function lineLength(points: Point[]) {
  let len = 0;
  for (let i = 1; i < points.length; i++) len += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
  return len;
}

/** Traces all four Mt. Tam autumn downhill mountain bike runs (Cascade, West Run, Mayor's Drop, Repack). */
export function traceMtbRuns(world: MillValley, clutter: (x: number, z: number, r: number) => boolean): MtbRun[] {
  const runs: MtbRun[] = [];
  for (const def of skiRunDefs) {
    const launch = world.launches[def.launch];
    if (!launch) continue;
    const points = def.via ? traceLedDry(world, launch, def.via) : traceDryRun(world, launch, clutter);
    if (points.length < 2) continue;
    const jumpLine = def.id === 'mayorsDrop';
    const length = lineLength(points);
    const gates = placeGates(points, jumpLine ? 30 : mtbRules.gateEvery);
    const features = buildFeatures(points, jumpLine);
    const p0 = points[0],
      p1 = points[1];
    const yaw = Math.atan2(-(p1.x - p0.x), -(p1.z - p0.z));
    // Offset bike rack & trailhead start 7.5 m right of the hang glider launch so the bike
    // clears the glider's 10 m wingspan (±5 m) and launch plank cleanly.
    const rx = Math.cos(yaw),
      rz = -Math.sin(yaw);
    const fx = -Math.sin(yaw),
      fz = -Math.cos(yaw);
    runs.push({
      id: def.id,
      name: def.name,
      launch: def.launch,
      cutGlade: true,
      points,
      gates,
      features,
      rack: { x: p0.x + rx * 7.5, z: p0.z + rz * 7.5, yaw },
      start: { x: p0.x + rx * 7.5 + fx * 2.5, z: p0.z + rz * 7.5 + fz * 2.5, yaw },
      length,
      par: Math.round(length / mtbRules.parSpeed + mtbRules.parStart),
      jumpLine,
    });
  }

  // Fourth run: Repack (Old Railroad Grade fire-road descent, top down to the trailhead).
  if (world.race.length >= 2) {
    const reversed = [...world.race].reverse();
    // Keep only the downhill portion starting from the highest point on Old Railroad Grade.
    let topIdx = 0;
    let topH = -Infinity;
    for (let i = 0; i < Math.min(reversed.length, 40); i++) {
      const h = world.terrain.heightAt(reversed[i].x, reversed[i].z);
      if (h > topH) {
        topH = h;
        topIdx = i;
      }
    }
    const points = reversed.slice(topIdx);
    const length = lineLength(points);
    const gates = placeGates(points, 85);
    const features = buildFeatures(points, false);
    const p0 = points[0],
      p1 = points[1];
    const yaw = Math.atan2(-(p1.x - p0.x), -(p1.z - p0.z));
    const rx = Math.cos(yaw),
      rz = -Math.sin(yaw);
    runs.push({
      id: 'repack',
      name: 'Repack (Old Railroad Grade)',
      launch: -1,
      cutGlade: false,
      points,
      gates,
      features,
      rack: { x: p0.x + rx * 4.5, z: p0.z + rz * 4.5, yaw },
      start: { x: p0.x, z: p0.z, yaw },
      length,
      par: Math.round(length / 13.5 + mtbRules.parStart),
    });
  }
  return runs;
}

/** Spatial index of built MTB trail features for fast, smooth `world.ground()` height overlays in autumn. */
export class MtbFeatureField {
  private readonly cellSize = 24;
  private readonly cells = new Map<number, MtbFeature[]>();
  readonly all: MtbFeature[];

  constructor(runs: readonly MtbRun[]) {
    this.all = runs.flatMap((r) => r.features);
    for (const f of this.all) {
      const reach = Math.max(f.length, f.width) * 0.65 + 2;
      const x0 = Math.floor((f.x - reach) / this.cellSize),
        x1 = Math.floor((f.x + reach) / this.cellSize);
      const z0 = Math.floor((f.z - reach) / this.cellSize),
        z1 = Math.floor((f.z + reach) / this.cellSize);
      for (let cx = x0; cx <= x1; cx++)
        for (let cz = z0; cz <= z1; cz++) {
          const k = (cx + 32768) * 65536 + (cz + 32768);
          let list = this.cells.get(k);
          if (!list) this.cells.set(k, (list = []));
          list.push(f);
        }
    }
  }

  /** Returns smooth extra ground height (m) and optional slope normal tilt at `(x, z)`, or null if clear. */
  deltaAt(x: number, z: number): { dy: number; nx: number; nz: number } | null {
    const k = (Math.floor(x / this.cellSize) + 32768) * 65536 + (Math.floor(z / this.cellSize) + 32768);
    const list = this.cells.get(k);
    if (!list) return null;
    let bestDy = 0;
    let nx = 0,
      nz = 0;
    for (const f of list) {
      const rx = x - f.x,
        rz = z - f.z;
      // Local along-trail s in [-L/2, L/2], cross-trail u in [-W/2, W/2].
      const s = rx * f.dx + rz * f.dz;
      const u = rx * -f.dz + rz * f.dx;
      const halfL = f.length * 0.5,
        halfW = f.width * 0.5;
      if (Math.abs(s) > halfL || Math.abs(u) > halfW) continue;
      const ef = Math.max(0, Math.min(1, (halfW - Math.abs(u)) / 2.2));
      const edgeFade = ef * ef * (3 - 2 * ef);
      const t = (s + halfL) / f.length; // 0 at entry, 1 at exit
      let profile = 0;
      let slopeS = 0;
      let slopeU = 0;
      if (f.kind === 'tabletop') {
        if (t < 0.35) {
          const q = t / 0.35;
          profile = q * q * (3 - 2 * q);
          slopeS = (6 * q * (1 - q)) / (0.35 * f.length);
        } else if (t <= 0.65) {
          profile = 1;
        } else {
          const q = (1 - t) / 0.35;
          profile = q * q * (3 - 2 * q);
          slopeS = (-6 * q * (1 - q)) / (0.35 * f.length);
        }
      } else if (f.kind === 'stepDown') {
        if (t < 0.65) {
          const q = t / 0.65;
          profile = q * q * (3 - 2 * q);
          slopeS = (6 * q * (1 - q)) / (0.65 * f.length);
        } else {
          const q = (1 - t) / 0.35;
          profile = q * q * (3 - 2 * q);
          slopeS = (-6 * q * (1 - q)) / (0.35 * f.length);
        }
      } else if (f.kind === 'drop') {
        if (t < 0.7) {
          const q = t / 0.7;
          profile = q * q * (3 - 2 * q);
          slopeS = (6 * q * (1 - q)) / (0.7 * f.length);
        } else {
          const q = (1 - t) / 0.3;
          profile = q * q * (3 - 2 * q);
          slopeS = (-6 * q * (1 - q)) / (0.3 * f.length);
        }
      } else if (f.kind === 'roller') {
        profile = Math.sin(Math.PI * t);
        slopeS = (Math.PI * Math.cos(Math.PI * t)) / f.length;
      } else if (f.kind === 'berm') {
        const along = Math.sin(Math.PI * t);
        const side = (f.bank ?? 1) * (u / halfW); // +1 on outside of turn
        const bankFrac = Math.max(0, (side + 0.5) / 1.5);
        profile = along * bankFrac * bankFrac;
        slopeU = along * ((2 * bankFrac) / (1.5 * halfW)) * (f.bank ?? 1);
      }
      const dy = profile * f.height * edgeFade;
      if (dy > bestDy) {
        bestDy = dy;
        nx = -(slopeS * f.dx + slopeU * -f.dz) * f.height * edgeFade;
        nz = -(slopeS * f.dz + slopeU * f.dx) * f.height * edgeFade;
      }
    }
    return bestDy > 0.005 ? { dy: bestDy, nx, nz } : null;
  }
}

/** Airborne trick controller for mountain bikes: 360, tabletop, tail whip and backflip. */
export class MtbTrickController {
  active: MtbTrickKind | null = null;
  /** 0..1+ progress through the current trick. */
  progress = 0;
  /** Seconds continuously airborne. */
  airTime = 0;
  /** Visual pose offsets (radians) replicated in `RidePose.tr`. */
  roll = 0;
  pitch = 0;
  whip = 0;
  /** Direction of 360 spin (+1 left, -1 right). */
  spinDir = 1;
  /** Newly completed trick event (drained by HUD/run). */
  completed: { kind: MtbTrickKind; points: number; label: string } | null = null;
  /** Set true on a crooked landing to trigger a ragdoll wipeout. */
  wipedOut = false;
  private wasAirborne = false;

  /** Starts a trick while airborne, if none is running. */
  start(kind: MtbTrickKind, dir = 1): boolean {
    if (!this.wasAirborne || this.active) return false;
    this.active = kind;
    this.progress = 0;
    this.spinDir = dir >= 0 ? 1 : -1;
    return true;
  }

  /** Steps trick animation and scores or wipes out on landing. */
  step(dt: number, airborne: boolean, input?: { trick?: MtbTrickKind | null; dir?: number }) {
    this.completed = null;
    this.wipedOut = false;

    if (airborne) {
      this.wasAirborne = true;
      this.airTime += dt;
      if (!this.active && input?.trick) this.start(input.trick, input.dir ?? 1);
      if (this.active) {
        const dur = mtbRules.tricks[this.active].duration;
        this.progress += dt / dur;
        const p = Math.min(1, this.progress);
        if (this.active === 'tabletop') {
          this.roll = Math.sin(Math.PI * p) * (75 * degree);
          this.pitch = 0;
          this.whip = 0;
        } else if (this.active === 'whip') {
          this.whip = Math.sin(Math.PI * p) * (70 * degree) * this.spinDir;
          this.roll = Math.sin(Math.PI * p) * (18 * degree) * this.spinDir;
          this.pitch = 0;
        } else if (this.active === '360') {
          this.whip = p * Math.PI * 2 * this.spinDir;
          this.roll = 0;
          this.pitch = 0;
        } else if (this.active === 'backflip') {
          this.pitch = p * Math.PI * 2;
          this.roll = 0;
          this.whip = 0;
        }
        if (this.progress >= 1) {
          const def = mtbRules.tricks[this.active];
          const airBonus = Math.round(Math.min(60, this.airTime * 35));
          this.completed = { kind: this.active, points: def.points + airBonus, label: def.label };
          this.active = null;
          this.progress = 0;
          this.roll = this.pitch = this.whip = 0;
        }
      }
      return;
    }

    // Just touched down! Check if a flip or 360 was landed crooked.
    if (this.wasAirborne) {
      if (this.active === 'backflip' || this.active === '360') {
        const frac = this.progress % 1;
        const [lo, hi] = mtbRules.wipeoutBand;
        if (frac > lo && frac < hi) this.wipedOut = true;
      } else if (this.active === 'tabletop' || this.active === 'whip') {
        if (this.progress > 0.35 && this.progress < 0.72) this.wipedOut = true;
      }
      this.active = null;
      this.progress = 0;
      this.airTime = 0;
      this.roll = this.pitch = this.whip = 0;
      this.wasAirborne = false;
    }
  }

  /** Compact pose tuple for `RidePose.tr` when a trick is active, or undefined when level. */
  pose(): [number, number, number] | undefined {
    if (!this.active && Math.abs(this.roll) < 0.02 && Math.abs(this.pitch) < 0.02 && Math.abs(this.whip) < 0.02) return undefined;
    return [this.roll, this.pitch, this.whip];
  }
}

export function mtbMedal(score: number): MtbMedal {
  return score >= 90 ? 'gold' : score >= 70 ? 'silver' : score >= 50 ? 'bronze' : null;
}

/** One timed downhill mountain bike run, scored by gates, time and trick points. */
export class MtbTry {
  elapsed = 0;
  nextGate = 0;
  hitGates = 0;
  trickPoints = 0;
  tricksLanded = 0;
  wipeouts = 0;
  finished = false;
  score = 0;
  medal: MtbMedal = null;

  constructor(readonly run: MtbRun) {}

  addTrick(points: number) {
    if (this.finished) return;
    this.trickPoints += points;
    this.tricksLanded++;
  }

  recordWipeout() {
    if (this.finished) return;
    this.wipeouts++;
  }

  /** Steps the run with the rider's current `(x, z)` position. Returns true on finish. */
  step(dt: number, x: number, z: number): boolean {
    if (this.finished) return false;
    this.elapsed += dt;
    while (this.nextGate < this.run.gates.length) {
      const g = this.run.gates[this.nextGate];
      const d = Math.hypot(x - g.x, z - g.z);
      if (d <= mtbRules.gateWidth * 0.75) {
        this.hitGates++;
        this.nextGate++;
        continue;
      }
      // Passed well past the gate plane -> missed, move on to the next gate.
      const along = (x - g.x) * g.dx + (z - g.z) * g.dz;
      if (along > 18) {
        this.nextGate++;
        continue;
      }
      break;
    }
    const end = this.run.points[this.run.points.length - 1];
    if (Math.hypot(x - end.x, z - end.z) <= mtbRules.finishRadius) {
      this.finished = true;
      const gateShare = this.run.gates.length ? this.hitGates / this.run.gates.length : 1;
      const effectiveTime = Math.max(1, this.elapsed - (this.trickPoints / 100) * mtbRules.trickSecondsPer100);
      const timeShare = Math.max(0, Math.min(1, 1 - Math.max(0, effectiveTime - this.run.par) / Math.max(15, this.run.par)));
      const trickBonus = this.run.jumpLine ? Math.min(35, this.trickPoints / 10) : Math.min(15, this.trickPoints / 25);
      const raw = this.run.jumpLine
        ? gateShare * 35 + timeShare * 35 + trickBonus
        : gateShare * 65 + timeShare * 35 + trickBonus * 0.4;
      this.score = Math.max(0, Math.min(100, Math.round(raw - this.wipeouts * 8)));
      this.medal = mtbMedal(this.score);
      return true;
    }
    return false;
  }
}

export interface MtbStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function loadMtbBests(storage: MtbStorage | undefined): Record<string, number> {
  try {
    const raw = storage?.getItem(mtbRules.storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    return out;
  } catch {
    return {};
  }
}

export function saveMtbBests(storage: MtbStorage | undefined, bests: Record<string, number>) {
  try {
    storage?.setItem(mtbRules.storageKey, JSON.stringify(bests));
  } catch {
    // Storage blocked: carry on unsaved.
  }
}
