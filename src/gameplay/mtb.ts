// Downhill mountain biking on Mt. Tam (specs/52-autumn.md#downhill-mountain-biking):
// Birch's three ski runs (Cascade Run, West Run, Mayor's Drop) traced without requiring snow,
// plus Repack down Old Railroad Grade fire road. The trail's tread (its dips filled, banked
// through the bends) and its built features (tabletops, step-downs, drops and rollers) integrate
// smoothly into world.ground() in autumn only.
import type { MillValley, Point } from '../world/map';
import { V3 } from '../physics/math';
import type { GroundHit } from '../physics/world';
import { saveKeys } from './saves';
import { skiRunDefs, skiRunRules, type Gate, type SkiWorld } from './skiing';

const degree = Math.PI / 180;

export type MtbRunId = 'cascade' | 'westRun' | 'mayorsDrop' | 'repack';
export type MtbFeatureKind = 'tabletop' | 'stepDown' | 'drop' | 'roller';
export type MtbTrickKind = '360' | 'tabletop' | 'whip' | 'backflip';
export type MtbMedal = 'gold' | 'silver' | 'bronze' | null;

export const mtbRules = {
  /** Pedaling still caps around 11 m/s flat, but gravity downhill carries you up to ~22 m/s. */
  downhillTopSpeed: 22,
  /**
   * On the ground past `dragFrom` m/s a drag grows, to `dragMost` of the bike's weight by
   * `dragFull`, so coasting down a 30° slope tops out about the downhill top speed
   * (specs/52-autumn.md#r3--the-downhill-feel).
   */
  dragFrom: 18,
  dragFull: 23,
  dragMost: 0.25,
  /** The trail-hugging push into the ground, along its normal, as a share of the bike's weight. */
  downforce: 0.28,
  /** In the air: the bike's rotation dies away at this rate (1/s), and its nose turns toward its flight path at up to `noseRate` rad/s. */
  airSpin: 4,
  noseRate: 3,
  /** On the ground, the fastest it pitches (rad/s): over a lip, no faster than a rider rolls over it. */
  lipPitch: 3,
  /** On the ground the rider keeps it tracking: yaw torque per kg·m² for each rad of slip, and per rad/s it turns off the path's rate. */
  track: { slip: 30, rate: 4 },
  /** The steepest slope (rad) a mountain bike brakes on at full force without lifting its rear wheel. */
  stoppieSlope: (30 * Math.PI) / 180,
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
  /** A trick starts only after this long in the air, so the hop's own press never starts one (s). */
  minTrickAir: 0.1,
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
  /** The trail's tread height at each point (m): the hillside with its dips filled (see `mtbTread`). */
  tread: number[];
  /** The tread's bank at each point: its slope across, positive with the high side toward (-dz, dx) (see `mtbBank`). */
  bank: number[];
}

/**
 * The trail's tread (specs/52-autumn.md#r3--the-downhill-feel): built up where the hillside dips
 * under the line (a gully's V, the downhill side of a traverse, a step in a creek bed), never cut
 * down. Along the line its height is the hillside's, raised to a running average over `window` m
 * either side (twice), by at most `most` m; across it's level (or banked) for `half` m either
 * side, sloping straight back down to the hillside over the next `blend` m.
 */
export const mtbTread = { window: 6, most: 2, half: 1.5, blend: 1.5 };

/**
 * Each line's tread, once all are traced: its banks (none where another line passes within
 * `mtbBank.apart` m, so where two cross it's level both ways) and its level heights over a
 * hillside of height `heightAt`.
 */
function layTreads(runs: MtbRun[], heightAt: (x: number, z: number) => number) {
  for (const run of runs) {
    const others = runs.filter((o) => o !== run).flatMap((o) => o.points);
    const crowded = run.points.map((p) => others.some((q) => Math.abs(q.x - p.x) < mtbBank.apart && Math.hypot(q.x - p.x, q.z - p.z) < mtbBank.apart));
    run.bank = treadBanks(run.points, crowded);
    run.tread = treadHeights(run.points, run.bank, heightAt);
  }
}

/**
 * The tread's level height at each of `points` (2 m apart) over a hillside of height `heightAt`,
 * banked by `banks`: high enough that the hillside nowhere rises through it across its width (a
 * bench built out from a traverse, a bank built up on a hillside falling to the outside of a bend).
 */
function treadHeights(points: Point[], banks: number[], heightAt: (x: number, z: number) => number): number[] {
  const n = points.length;
  const ground = points.map((p) => heightAt(p.x, p.z));
  const square = mtbAcross(points);
  const floor = points.map((p, i) => {
    let level = ground[i];
    // Every half meter along, out to halfway to the next point either way, and every quarter
    // meter across.
    for (const along of [-0.5, -0.25, 0, 0.25, 0.5]) {
      const j = Math.max(0, Math.min(n - 1, along < 0 ? i - 1 : i + 1)),
        t = Math.abs(along);
      const x = p.x + (points[j].x - p.x) * t,
        z = p.z + (points[j].z - p.z) * t;
      const ax = square[i].x + (square[j].x - square[i].x) * t,
        az = square[i].z + (square[j].z - square[i].z) * t,
        al = Math.hypot(ax, az) || 1;
      for (let k = -6; k <= 6; k++) {
        const at = (k / 6) * mtbTread.half;
        // The banked tread's rise over its level at `at` across.
        const rise = Math.abs(banks[i]) * (Math.max(-mtbTread.half, Math.min(mtbTread.half, Math.sign(banks[i]) * at)) + mtbTread.half);
        level = Math.max(level, heightAt(x + (ax / al) * at, z + (az / al) * at) - rise);
      }
    }
    return level;
  });
  const k = Math.round(mtbTread.window / mtbLineRules.spacing);
  let tread = floor.slice();
  for (let pass = 0; pass < 2; pass++) {
    const sums = [0];
    for (const h of tread) sums.push(sums[sums.length - 1] + h);
    tread = tread.map((_, i) => {
      const a = Math.max(0, i - k),
        b = Math.min(n - 1, i + k);
      const mean = (sums[b + 1] - sums[a]) / (b - a + 1);
      return Math.min(ground[i] + mtbTread.most, Math.max(floor[i], mean));
    });
  }
  return tread;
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

/**
 * The lines' shape (specs/52-autumn.md#r3--the-downhill-feel): the ski tracer's 8 m steps turn by
 * up to 80° each, which at 20 m/s asks for 3.5 g. Every line is resampled every `spacing` m along a
 * centripetal Catmull-Rom curve, then eased until no turn is tighter than `minRadius` m.
 */
export const mtbLineRules = {
  spacing: 2,
  minRadius: 30,
  /**
   * Repack's fire road is ridden at pedaling speed, and easing its hairpins (the Double Bow Knot)
   * out to 30 m would cut whole loops off the road: they're eased to 12 m, within 6 m of the road.
   */
  fireRoad: 12,
};

/** The radius of the circle through three points (m): Infinity when they're in a line. */
export function turnRadius(a: Point, b: Point, c: Point) {
  const ab = Math.hypot(b.x - a.x, b.z - a.z),
    bc = Math.hypot(c.x - b.x, c.z - b.z),
    ac = Math.hypot(c.x - a.x, c.z - a.z);
  const cross = Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x));
  return cross < 1e-9 ? Infinity : (ab * bc * ac) / (2 * cross);
}

/** A centripetal Catmull-Rom curve through `points`, `per` samples to a span. */
function catmullRom(points: Point[], per: number): Point[] {
  const p = points.filter((q, i) => i === 0 || Math.hypot(q.x - points[i - 1].x, q.z - points[i - 1].z) > 1e-3);
  const n = p.length;
  if (n < 3) return p.map((q) => ({ x: q.x, z: q.z }));
  const ext = [{ x: 2 * p[0].x - p[1].x, z: 2 * p[0].z - p[1].z }, ...p, { x: 2 * p[n - 1].x - p[n - 2].x, z: 2 * p[n - 1].z - p[n - 2].z }];
  const out: Point[] = [{ x: p[0].x, z: p[0].z }];
  const knot = (a: Point, b: Point) => Math.max(1e-4, Math.sqrt(Math.hypot(b.x - a.x, b.z - a.z)));
  const lerp = (a: Point, b: Point, ta: number, tb: number, t: number): Point => {
    const w = (t - ta) / (tb - ta);
    return { x: a.x + (b.x - a.x) * w, z: a.z + (b.z - a.z) * w };
  };
  for (let i = 1; i < ext.length - 2; i++) {
    const [p0, p1, p2, p3] = [ext[i - 1], ext[i], ext[i + 1], ext[i + 2]];
    const t0 = 0,
      t1 = t0 + knot(p0, p1),
      t2 = t1 + knot(p1, p2),
      t3 = t2 + knot(p2, p3);
    for (let k = 1; k <= per; k++) {
      const t = t1 + ((t2 - t1) * k) / per;
      const a1 = lerp(p0, p1, t0, t1, t),
        a2 = lerp(p1, p2, t1, t2, t),
        a3 = lerp(p2, p3, t2, t3, t);
      const b1 = lerp(a1, a2, t0, t2, t),
        b2 = lerp(a2, a3, t1, t3, t);
      out.push(lerp(b1, b2, t1, t2, t));
    }
  }
  return out;
}

/** `points` resampled at an even spacing as near `spacing` m as fits, keeping both ends. */
function resample(points: Point[], spacing: number): Point[] {
  const total = lineLength(points);
  const count = Math.max(1, Math.round(total / spacing));
  const step = total / count;
  const out: Point[] = [{ x: points[0].x, z: points[0].z }];
  let i = 1,
    before = 0;
  for (let k = 1; k < count; k++) {
    const want = k * step;
    while (i < points.length - 1 && before + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z) < want) {
      before += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
      i++;
    }
    const a = points[i - 1],
      b = points[i];
    const seg = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const t = Math.min(1, (want - before) / seg);
    out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
  }
  const end = points[points.length - 1];
  out.push({ x: end.x, z: end.z });
  return out;
}

/**
 * A traced line made rideable: resampled every 2 m along a centripetal Catmull-Rom curve, then
 * eased (each point too sharp, with its neighbors, drawn toward the middle of the two beside it)
 * until no three points in a row turn tighter than `minRadius` m. The ends stay put.
 */
export function smoothMtbLine(points: Point[], rules: { spacing: number; minRadius: number } = mtbLineRules): Point[] {
  if (points.length < 3) return points.map((p) => ({ x: p.x, z: p.z }));
  let line = resample(catmullRom(points, 8), rules.spacing);
  // A hair over the limit, so the resampling after a pass can't leave a turn just under it.
  const limit = rules.minRadius * 1.03;
  for (let round = 0; round < 800; round++) {
    let eased = easeLine(line, limit);
    if (!eased) break;
    for (let k = 0; k < 9 && eased; k++) {
      line = eased;
      eased = easeLine(line, limit);
    }
    if (eased) line = eased;
    // Even out the spacing, then check again.
    line = resample(line, rules.spacing);
  }
  return line;
}

/** One easing sweep: every point turning tighter than `limit` m, and two either side, drawn halfway to its neighbors' middle. Null when none is. */
function easeLine(line: Point[], limit: number): Point[] | null {
  const sharp = new Uint8Array(line.length);
  let any = false;
  for (let i = 1; i < line.length - 1; i++)
    if (turnRadius(line[i - 1], line[i], line[i + 1]) < limit) {
      any = true;
      for (let j = Math.max(1, i - 2); j <= Math.min(line.length - 2, i + 2); j++) sharp[j] = 1;
    }
  if (!any) return null;
  const next = line.map((p) => ({ x: p.x, z: p.z }));
  for (let i = 1; i < line.length - 1; i++)
    if (sharp[i]) {
      next[i].x += 0.5 * ((line[i - 1].x + line[i + 1].x) / 2 - line[i].x);
      next[i].z += 0.5 * ((line[i - 1].z + line[i + 1].z) / 2 - line[i].z);
    }
  return next;
}

/** Places gates evenly along `points`, none so near the end that reaching the finish would skip it. */
function placeGates(points: Point[], every = mtbRules.gateEvery): Gate[] {
  const gates: Gate[] = [];
  const last = lineLength(points) - mtbRules.finishRadius - 6;
  let acc = 0,
    next = every * 0.6;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    const seg = Math.hypot(b.x - a.x, b.z - a.z);
    if (seg < 1e-4) continue;
    const dx = (b.x - a.x) / seg,
      dz = (b.z - a.z) / seg;
    while (acc + seg >= next && next <= last) {
      const t = (next - acc) / seg;
      gates.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx, dz });
      next += every;
    }
    acc += seg;
  }
  return gates;
}

/**
 * Banked turns (specs/52-autumn.md#r3--the-downhill-feel): the tread banks into every bend, built up
 * on the outside, so the bank runs on through the whole bend and eases out with it (no wall to
 * end in a drop, as separate berm pieces did). Its slope across is `most` (tan 20°: 1.1 m up over
 * the 3 m tread) where the line turns at `full` m or tighter, none past `none` m, and it comes and
 * goes over about `reach` m either side. It lies flat where another line comes within `apart` m.
 */
export const mtbBank = { most: Math.tan((20 * Math.PI) / 180), full: 45, none: 120, reach: 8, apart: 12 };

/** The bank's slope across the tread at each of `points` (2 m apart): positive with the outside, the high side, toward (-dz, dx). */
function treadBanks(points: Point[], crowded: boolean[]): number[] {
  const n = points.length;
  const k = Math.round(mtbBank.reach / mtbLineRules.spacing);
  const raw = points.map((p, i) => {
    if (i < k || i >= n - k) return 0;
    const a = points[i - k],
      c = points[i + k];
    const r = turnRadius(a, p, c);
    const share = Math.max(0, Math.min(1, (1 / r - 1 / mtbBank.none) / (1 / mtbBank.full - 1 / mtbBank.none)));
    // Turning toward (-dz, dx) puts the outside the other way.
    const turn = Math.sign((p.x - a.x) * (c.z - p.z) - (p.z - a.z) * (c.x - p.x));
    return -turn * share * mtbBank.most;
  });
  // Held through each bend's tightest stretch (in an S-bend, each way through its own), then
  // eased in and out.
  const held = raw.map((own, i) => {
    let best = 0;
    for (let j = Math.max(0, i - k); j <= Math.min(n - 1, i + k); j++) if (Math.abs(raw[j]) > Math.abs(best) && (!own || Math.sign(raw[j]) === Math.sign(own))) best = raw[j];
    return crowded[i] ? 0 : best;
  });
  return held.map((_, i) => {
    let sum = 0,
      count = 0;
    for (let j = Math.max(0, i - k); j <= Math.min(n - 1, i + k); j++) {
      sum += held[j];
      count++;
    }
    return sum / count;
  });
}

/** Where a feature stands, in its own frame: `s` along the line (m), `u` across it toward (-dz, dx). */
export function featureBounds(f: MtbFeature) {
  return { s: [-f.length / 2, f.length / 2] as const, u: [-f.width / 2, f.width / 2] as const };
}

const smoothstep = (q: number) => q * q * (3 - 2 * q);

/** A feature's height over the trail's tread at (x, z), m: 0 off it. */
export function featureHeight(f: MtbFeature, x: number, z: number) {
  const rx = x - f.x,
    rz = z - f.z;
  const s = rx * f.dx + rz * f.dz;
  const u = rx * -f.dz + rz * f.dx;
  const halfL = f.length / 2,
    halfW = f.width / 2;
  if (Math.abs(s) >= halfL || Math.abs(u) >= halfW) return 0;
  // Full across the tread, falling straight away over its embankment.
  const edge = Math.min(1, (halfW - Math.abs(u)) / mtbTread.blend);
  const t = (s + halfL) / f.length; // 0 at entry, 1 at exit
  let profile: number;
  if (f.kind === 'tabletop') profile = t < 0.35 ? smoothstep(t / 0.35) : t <= 0.65 ? 1 : smoothstep((1 - t) / 0.35);
  else if (f.kind === 'stepDown') profile = t < 0.65 ? smoothstep(t / 0.65) : smoothstep((1 - t) / 0.35);
  else if (f.kind === 'drop') profile = t < 0.7 ? smoothstep(t / 0.7) : smoothstep((1 - t) / 0.3);
  else profile = Math.sin(Math.PI * t);
  return profile * f.height * edge;
}

/** Places tabletops, step-downs, drops and rollers on the straights of a smoothed line (the bends are banked instead). */
function buildFeatures(points: Point[], jumpLine = false): MtbFeature[] {
  const features: MtbFeature[] = [];
  const n = points.length;
  const along: number[] = [0];
  for (let i = 1; i < n; i++) along.push(along[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
  const total = along[n - 1];
  // How tight the line turns over 8 m either side of each point.
  const reach = 4;
  const bend = points.map((p, i) => (i < reach || i >= n - reach ? Infinity : turnRadius(points[i - reach], p, points[i + reach])));
  const tangent = (i: number) => {
    const a = points[Math.max(0, i - 1)],
      b = points[Math.min(n - 1, i + 1)];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { dx: (b.x - a.x) / l, dz: (b.z - a.z) / l };
  };
  const minGap = jumpLine ? 22 : 45;
  let last = -Infinity;
  let pattern = 0;
  for (let i = 0; i < n; i++) {
    // Nothing in the first or last 20 m.
    if (along[i] < 20 || along[i] > total - 20 || along[i] - last < minGap) continue;
    // Jumps on straights only: the line within 16 m either side turns no tighter than the bank's
    // start (the short jump line is all jumps, bends or not).
    let straight = true;
    for (let k = Math.max(0, i - 2 * reach); k <= Math.min(n - 1, i + 2 * reach) && straight && !jumpLine; k++) if (bend[k] < mtbBank.none) straight = false;
    if (!straight) continue;
    const { dx, dz } = tangent(i);
    const { x, z } = points[i];
    const cycle: MtbFeatureKind[] = jumpLine ? ['tabletop', 'stepDown', 'tabletop', 'drop'] : ['tabletop', 'roller', 'stepDown', 'drop'];
    const kind = cycle[pattern++ % cycle.length];
    if (kind === 'tabletop') features.push({ kind, x, z, dx, dz, length: 13, width: 6, height: jumpLine ? 0.8 : 0.65 });
    else if (kind === 'stepDown') features.push({ kind, x, z, dx, dz, length: 11, width: 6, height: jumpLine ? 0.75 : 0.6 });
    else if (kind === 'drop') features.push({ kind, x, z, dx, dz, length: 10, width: 6, height: 0.5 });
    else features.push({ kind, x, z, dx, dz, length: 11, width: 6, height: 0.42 });
    last = along[i];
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
    const traced = def.via ? traceLedDry(world, launch, def.via) : traceDryRun(world, launch, clutter);
    if (traced.length < 2) continue;
    // Smoothed before anything is placed along it (specs/52-autumn.md#r3--the-downhill-feel).
    const points = smoothMtbLine(traced);
    const jumpLine = def.id === 'mayorsDrop';
    const length = lineLength(points);
    const gates = placeGates(points, jumpLine ? 30 : mtbRules.gateEvery);
    const features = buildFeatures(points, jumpLine);
    const p0 = points[0],
      p1 = points[Math.min(3, points.length - 1)];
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
      tread: [],
      bank: [],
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
    const points = smoothMtbLine(reversed.slice(topIdx), { spacing: mtbLineRules.spacing, minRadius: mtbLineRules.fireRoad });
    const length = lineLength(points);
    const gates = placeGates(points, 85);
    const features = buildFeatures(points, false);
    const p0 = points[0],
      p1 = points[Math.min(3, points.length - 1)];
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
      tread: [],
      bank: [],
    });
  }
  // Over the ground the bike rides (a fire road's bed included), before the trails are on it.
  layTreads(runs, (x, z) => world.ground(x, z, 1e4).y);
  return runs;
}

/** Spatial index of built MTB trail features for fast, smooth `world.ground()` height overlays in autumn. */
/**
 * The square across a line at each of its points (unit, toward (-dz, dx)), halfway between its
 * pieces either side: the tread's across lines, which the trail's mesh is drawn along too.
 */
export function mtbAcross(points: readonly Point[]): Point[] {
  return points.map((_, i) => {
    const a = points[Math.max(0, i - 1)],
      b = points[Math.min(points.length - 1, i + 1)];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { x: -(b.z - a.z) / l, z: (b.x - a.x) / l };
  });
}

export class MtbFeatureField {
  private readonly cellSize = 24;
  private readonly cells = new Map<number, MtbFeature[]>();
  /** The lines' 2 m pieces near each cell, for the tread. */
  private readonly treads = new Map<number, { run: MtbRun; i: number }[]>();
  private readonly treadCell = 6;
  /** Each line's square across at each point, halfway between its pieces' either side (toward (-dz, dx)). */
  private readonly across = new Map<MtbRun, Point[]>();
  readonly all: MtbFeature[];

  constructor(runs: readonly MtbRun[]) {
    this.all = runs.flatMap((r) => r.features);
    for (const run of runs) this.across.set(run, mtbAcross(run.points));
    const reachOut = mtbTread.half + mtbTread.blend;
    for (const run of runs)
      for (let i = 1; i < run.points.length; i++) {
        const a = run.points[i - 1],
          b = run.points[i];
        for (let cx = Math.floor((Math.min(a.x, b.x) - reachOut) / this.treadCell); cx <= Math.floor((Math.max(a.x, b.x) + reachOut) / this.treadCell); cx++)
          for (let cz = Math.floor((Math.min(a.z, b.z) - reachOut) / this.treadCell); cz <= Math.floor((Math.max(a.z, b.z) + reachOut) / this.treadCell); cz++) {
            const k = (cx + 32768) * 65536 + (cz + 32768);
            let list = this.treads.get(k);
            if (!list) this.treads.set(k, (list = []));
            list.push({ run, i });
          }
      }
    for (const f of this.all) {
      const { s, u } = featureBounds(f);
      const reach = Math.max(-s[0], s[1], -u[0], u[1]) + 1;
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

  /**
   * The tread under (x, z) over hillside `hill` m high: how far it fills the hillside there (m),
   * banked in a bend, and how much of it holds (1 within `half` m of a line, easing to 0 by
   * `half + blend`), or null off every line. Where two lines meet, the one filling more.
   */
  treadAt(x: number, z: number, hill: number): { fill: number; weight: number } | null {
    const list = this.treads.get((Math.floor(x / this.treadCell) + 32768) * 65536 + (Math.floor(z / this.treadCell) + 32768));
    if (!list) return null;
    // The nearest piece of each line.
    const nearest = new Map<MtbRun, { y: number; d: number }>();
    for (const { run, i } of list) {
      const best = nearest.get(run);
      const a = run.points[i - 1],
        b = run.points[i];
      const ex = b.x - a.x,
        ez = b.z - a.z;
      // Where along this piece (x, z) lies: square across from it, the square turning from one
      // end's to the other's, so the tread runs on smoothly round a bend with no seam between
      // pieces. That's where (x, z) - (a + t e) lies along na + t (nb - na): a quadratic in t.
      const na = this.across.get(run)![i - 1],
        nb = this.across.get(run)![i];
      const dx = x - a.x,
        dz = z - a.z;
      const mx = nb.x - na.x,
        mz = nb.z - na.z;
      const cross = (px: number, pz: number, qx: number, qz: number) => px * qz - pz * qx;
      const qa = -cross(ex, ez, mx, mz),
        qb = cross(dx, dz, mx, mz) - cross(ex, ez, na.x, na.z),
        qc = cross(dx, dz, na.x, na.z);
      let t = NaN;
      if (Math.abs(qa) < 1e-9) t = -qc / qb;
      else {
        const disc = qb * qb - 4 * qa * qc;
        if (disc >= 0) {
          const r = Math.sqrt(disc);
          for (const root of [(-qb + r) / (2 * qa), (-qb - r) / (2 * qa)]) if (isNaN(t) || Math.abs(root - 0.5) < Math.abs(t - 0.5)) t = root;
        }
      }
      let u: number;
      if (t >= -1e-6 && t <= 1 + 1e-6) {
        t = Math.max(0, Math.min(1, t));
        const nx = na.x + mx * t,
          nz = na.z + mz * t;
        // Across the line, toward (-dz, dx).
        u = ((dx - ex * t) * nx + (dz - ez * t) * nz) / (Math.hypot(nx, nz) || 1);
      } else if ((i === 1 && !(t > 0)) || (i === run.points.length - 1 && !(t < 1))) {
        // Past either end of the line: as far as the end is away.
        t = Math.max(0, Math.min(1, (dx * ex + dz * ez) / (ex * ex + ez * ez || 1)));
        u = Math.sign(cross(ex, ez, dx, dz)) * Math.hypot(dx - ex * t, dz - ez * t);
      } else continue;
      const d = Math.abs(u);
      if (best && d >= best.d) continue;
      // The bank's high side is the outside of the bend.
      const bank = run.bank[i - 1] + (run.bank[i] - run.bank[i - 1]) * t;
      const out = Math.max(-mtbTread.half, Math.min(mtbTread.half, Math.sign(bank) * u));
      const level = run.tread[i - 1] + (run.tread[i] - run.tread[i - 1]) * t;
      nearest.set(run, { y: level + Math.abs(bank) * (out + mtbTread.half), d });
    }
    let found: { fill: number; weight: number } | null = null;
    for (const { y, d } of nearest.values()) {
      const out = (mtbTread.half + mtbTread.blend - d) / mtbTread.blend;
      if (out <= 0) continue;
      // Straight down the embankment, so a mesh drawn from its edges lies on it.
      const weight = Math.min(1, out);
      const fill = Math.max(0, y - hill) * weight;
      if (!found) found = { fill, weight };
      else found = { fill: Math.max(found.fill, fill), weight: Math.max(found.weight, weight) };
    }
    return found;
  }

  /** The trail's surface at (x, z) over hillside `hill` m high: the tread filling dips, with the features on top. */
  surface(x: number, z: number, hill: number) {
    return hill + (this.treadAt(x, z, hill)?.fill ?? 0) + this.heightAt(x, z);
  }

  /** The highest feature's height over the hillside at (x, z), m (0 clear of them all). */
  heightAt(x: number, z: number) {
    const list = this.cells.get((Math.floor(x / this.cellSize) + 32768) * 65536 + (Math.floor(z / this.cellSize) + 32768));
    if (!list) return 0;
    let most = 0;
    for (const f of list) most = Math.max(most, featureHeight(f, x, z));
    return most;
  }
}

/**
 * The ground with the trails on it (specs/52-autumn.md#downhill-mountain-biking): `base`'s, with
 * the tread filling its dips under each line and the features on top, packed dirt. The normal is
 * taken from those heights themselves, so it always matches the surface the wheels ride.
 */
export function mtbGround(base: (x: number, z: number, fromY: number) => GroundHit, field: MtbFeatureField) {
  return (x: number, z: number, fromY: number): GroundHit => {
    const g = base(x, z, fromY);
    const y = field.surface(x, z, g.y);
    const tread = field.treadAt(x, z, g.y);
    if (y - g.y < 0.005 && !(tread && tread.weight > 0.5)) return g;
    const e = 0.05;
    const at = (px: number, pz: number) => field.surface(px, pz, base(px, pz, fromY).y);
    const sx = (at(x + e, z) - at(x - e, z)) / (2 * e),
      sz = (at(x, z + e) - at(x, z - e)) / (2 * e);
    return { ...g, y, normal: new V3(-sx, 1, -sz).normalize(), surface: 'dirt' };
  };
}

/**
 * The chase camera on a mountain bike (specs/52-autumn.md#r3--the-downhill-feel): `rise` rad over
 * level plus the slope's pitch (`pitch`, rad, negative going downhill), `range` m back (6 m,
 * out to 7 m at the downhill top speed), and it looks `ahead` m down the travel.
 */
export function mtbChase(speed: number, pitch: number) {
  const fast = Math.max(0, Math.min(1, speed / mtbRules.downhillTopSpeed));
  return { rise: 0.2 - pitch, range: 6 + fast, ahead: 8 };
}

/**
 * Whether the air left can carry trick `kind` to a clean landing: rising at `vy` m/s, `height` m above
 * the ground, falling at `g`. A spin or flip must finish; a tabletop or whip is safe past 72%.
 */
export function mtbTrickFits(kind: MtbTrickKind, vy: number, height: number, g = 9.81): boolean {
  const left = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * g * Math.max(0, height)))) / g;
  const need = mtbRules.tricks[kind].duration * (kind === 'tabletop' || kind === 'whip' ? 0.75 : 1.02);
  return left >= need;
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
      if (!this.active && input?.trick && this.airTime >= mtbRules.minTrickAir) this.start(input.trick, input.dir ?? 1);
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
