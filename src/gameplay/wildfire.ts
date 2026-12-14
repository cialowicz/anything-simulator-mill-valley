// Wildfires on the mountain (specs/42-jobs.md#wildfires): a fire on a grid of brush patches that
// spreads to its neighbors, faster uphill and downwind, through what can burn. Water puts a patch
// out for good (saved ground); a patch left burning long enough burns itself out (burned ground).
// Contained once nothing burns; lost once too much has burned. Only in fire weather.
import type { Fires, FirePatch } from './fires';
import type { Season } from './seasons';

export const wildfireRules = {
  /** How far across each patch's flames spread, m: most of its 8 m square of hillside. */
  flames: 7,
  /** The grid's spacing, m, and how far a patch sits off its grid point, at most, m. */
  cell: 8,
  jitter: 1.5,
  /** Patches a wildfire starts with: its middle and the four beside it. */
  start: 5,
  /** Every `tick` s each patch hotter than `catchHeat` tries to light a neighbor, with this `chance`. */
  tick: 2,
  catchHeat: 70,
  chance: 0.08,
  /** A neighbor up a grade of `grade` or more is `uphill` times as likely to catch; down one, as little as `downhill` times. */
  uphill: 3,
  downhill: 0.5,
  grade: 0.4,
  /** The wind's push along the way to a neighbor, m/s, over `wind` adds (or takes) that share; never under `windMin`. */
  wind: 8,
  windMin: 0.25,
  /** Patches burning at once, at most. */
  most: 30,
  /** A patch burning hotter than `fuelHeat` for `fuel` s in all burns out. */
  fuel: 80,
  fuelHeat: 50,
  /** Burned patches that lose it. */
  limit: 60,
  /** Patches that caught at most (the start's included) for 3 stars, and for 2. */
  stars: [12, 25] as const,
  /** Farther than this from you, m, it smolders: it neither spreads nor burns out (when told where you are). */
  wake: 300,
};

/** What the weather is doing, as the fires need it. */
export interface FireWeatherInput {
  season: Season;
  kind: string;
  rain: number;
  snow: number;
  hail: number;
  haze: number;
  storm: number;
}

/**
 * Fire weather: a clear, sunny, dry day. Not winter, the weather Clear or Breezy, nothing
 * falling, no haze, no storm.
 */
export function fireWeather(w: FireWeatherInput) {
  if (w.season === 'winter') return false;
  if (w.kind !== 'clear' && w.kind !== 'breezy') return false;
  return w.rain < 0.05 && w.snow < 0.05 && w.hail < 0.05 && w.haze < 0.1 && w.storm <= 0;
}

/** Where a wildfire can burn, and the ground's height for its slopes. */
export interface WildGround {
  burnable(x: number, z: number): boolean;
  height(x: number, z: number): number;
}

export type CellState = 'burning' | 'burned' | 'saved' | 'coated';

export interface WildCell {
  i: number;
  j: number;
  x: number;
  z: number;
  state: CellState;
}

type WildPatch = FirePatch & { i: number; j: number };

interface Cell extends WildCell {
  patch?: WildPatch;
  /** Seconds of burning hot left. */
  fuel: number;
}

const neighbors = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;

/** A number 0–1 from two integers, the same each time. */
function hash(i: number, j: number, k: number) {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * What sets one wildfire apart from Hollis's: the air attack's starts as a 3 × 3 block (9),
 * wakes from 2000 m, spreads faster and has its own stars (specs/42-jobs.md#air-attack).
 */
export interface WildfireOptions {
  /** Patches it starts with; 0 for one lit a patch at a time with `kindle` (Burnover's). */
  start?: 0 | 5 | 9;
  wake?: number;
  chance?: number;
  stars?: readonly [number, number];
  /** Seconds a patch burns before it's burned out; Infinity for one that just keeps burning (Danger Close's). */
  fuel?: number;
  /** Burned patches that lose it. */
  limit?: number;
  /** How many times a wildfire's usual size its flames and smoke are drawn. */
  size?: number;
}

export class Wildfire {
  burned = 0;
  saved = 0;
  /** Too much burned: handed over. */
  lost = false;
  /** Nothing burns any more. */
  contained = false;
  /** Called off (quit, or rained out). */
  stopped = false;
  readonly origin: { x: number; z: number };
  private cellMap = new Map<string, Cell>();
  private clock = 0;
  private seed: number;

  constructor(
    private readonly fires: Fires,
    private readonly ground: WildGround,
    at: { x: number; z: number },
    seed: number,
    private readonly options: WildfireOptions = {},
  ) {
    this.seed = seed >>> 0 || 1;
    this.origin = { x: at.x, z: at.z };
    if (options.start === 0) return;
    // The nearest grid point that can burn, then the four beside it that can.
    const start = this.nearestBurnable();
    if (!start) {
      this.contained = true;
      return;
    }
    const [i0, j0] = start;
    for (const [di, dj] of [[0, 0], ...neighbors.slice(0, options.start === 9 ? 8 : 4)] as const) {
      const c = this.cellAt(i0 + di, j0 + dj);
      if (this.ground.burnable(c.x, c.z)) this.light(c);
    }
  }

  /** The patches still burning. */
  get burning(): WildPatch[] {
    const out: WildPatch[] = [];
    for (const c of this.cellMap.values()) if (c.state === 'burning' && c.patch) out.push(c.patch);
    return out;
  }

  get done() {
    return this.lost || this.contained || this.stopped;
  }

  /** Every patch that has burned, is burning, was saved or coated. */
  cells(): WildCell[] {
    return [...this.cellMap.values()].map(({ i, j, x, z, state }) => ({ i, j, x, z, state }));
  }

  /** Where the fire is, and how far it reaches from there, m. */
  extent() {
    const b = this.burning;
    const list = b.length ? b : [this.origin];
    const x = list.reduce((s, p) => s + p.x, 0) / list.length,
      z = list.reduce((s, p) => s + p.z, 0) / list.length;
    const r = list.reduce((m, p) => Math.max(m, Math.hypot(p.x - x, p.z - z)), 0) + wildfireRules.cell;
    return { x, z, radius: r };
  }

  /** The hottest patch burning, or null. */
  hottest() {
    return this.burning.sort((a, b) => b.heat - a.heat)[0] ?? null;
  }

  /** Patches that ever caught: burning, burned out or put out (not coated ground). */
  get caught() {
    let n = 0;
    for (const c of this.cellMap.values()) if (c.state !== 'coated') n++;
    return n;
  }

  /** Stars for the run, by how much ground caught. */
  starsFor() {
    const [three, two] = this.options.stars ?? wildfireRules.stars;
    return this.caught <= three ? 3 : this.caught <= two ? 2 : 1;
  }

  /** Puts out what's left, handed over or called off. Other fires burn on. */
  extinguish() {
    const ids = new Set<number>();
    for (const c of this.cellMap.values())
      if (c.state === 'burning' && c.patch) {
        ids.add(c.patch.id);
        c.state = 'saved';
        c.patch = undefined;
      }
    this.fires.burning = this.fires.burning.filter((p) => !ids.has(p.id));
  }

  /**
   * One step: patches put out by water are saved, patches burned through are burned, and every
   * `tick` s the hot ones try to light a neighbor. With `you` farther than `wake` m away, it
   * smolders instead.
   */
  step(dt: number, wind: { x: number; z: number }, you?: { x: number; z: number }) {
    if (this.done) return;
    const R = wildfireRules;
    const live = new Set(this.fires.burning.map((p) => p.id));
    const awake = !you || Math.hypot(you.x - this.origin.x, you.z - this.origin.z) <= (this.options.wake ?? R.wake);
    for (const c of this.cellMap.values()) {
      if (c.state !== 'burning' || !c.patch) continue;
      if (!live.has(c.patch.id) || c.patch.heat <= 0) {
        c.state = 'saved';
        c.patch = undefined;
        this.saved++;
        continue;
      }
      if (awake && c.patch.heat > R.fuelHeat) c.fuel -= dt;
      if (c.fuel <= 0) {
        const id = c.patch.id;
        this.fires.burning = this.fires.burning.filter((p) => p.id !== id);
        c.state = 'burned';
        c.patch = undefined;
        this.burned++;
      }
    }
    if (this.burned >= (this.options.limit ?? R.limit)) {
      this.lost = true;
      this.extinguish();
      return;
    }
    if (awake) {
      this.clock += dt;
      while (this.clock >= R.tick) {
        this.clock -= R.tick;
        this.spread(wind);
      }
    }
    if (!this.burning.length) this.contained = true;
  }

  /** The patch whose square (x, z) is in: its key, and where it sits. */
  patchAt(x: number, z: number) {
    const c = this.cellAt(Math.round((x - this.origin.x) / wildfireRules.cell), Math.round((z - this.origin.z) / wildfireRules.cell));
    return { key: `${c.i},${c.j}`, x: c.x, z: c.z };
  }

  /** Lights the patch at (x, z), if it can burn and hasn't been coated, nor burned already unless `again`; its key if it's burning now. */
  kindle(x: number, z: number, again = false): string | null {
    const { key } = this.patchAt(x, z);
    const known = this.cellMap.get(key);
    if (known && !(again && known.state !== 'coated' && known.state !== 'burning')) return known.state === 'burning' ? key : null;
    const [i, j] = key.split(',').map(Number);
    const c = this.cellAt(i, j);
    if (!this.ground.burnable(c.x, c.z)) return null;
    this.light(c);
    return key;
  }

  /** Puts the patch `key` out: burned ground, or `saved` as it was. */
  finish(key: string, saved = false) {
    const c = this.cellMap.get(key);
    if (c?.state !== 'burning' || !c.patch) return;
    const { id } = c.patch;
    this.fires.burning = this.fires.burning.filter((p) => p.id !== id);
    c.patch = undefined;
    c.state = saved ? 'saved' : 'burned';
  }

  /** Coats the ground within `radius` of (x, z) so it can't catch, and cools what burns there (specs/42-jobs.md#air-attack). */
  coat(x: number, z: number, radius: number) {
    const R = wildfireRules;
    const o = this.origin;
    const ci = Math.round((x - o.x) / R.cell),
      cj = Math.round((z - o.z) / R.cell);
    const n = Math.ceil(radius / R.cell) + 1;
    for (let i = ci - n; i <= ci + n; i++)
      for (let j = cj - n; j <= cj + n; j++) {
        const c = this.cellAt(i, j);
        if (Math.hypot(c.x - x, c.z - z) > radius) continue;
        if (c.state === 'burning' && c.patch) c.patch.heat = Math.min(c.patch.heat, 0);
        else if (!this.cellMap.has(`${i},${j}`)) {
          c.state = 'coated';
          this.cellMap.set(`${i},${j}`, c);
        }
      }
    // What was cooled to nothing goes out (and counts as saved) at the next step.
    this.fires.burning = this.fires.burning.filter((p) => p.heat > 0 || !this.isMine(p.id));
  }

  private isMine(id: number) {
    for (const c of this.cellMap.values()) if (c.patch?.id === id) return true;
    return false;
  }

  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  private spread(wind: { x: number; z: number }) {
    const R = wildfireRules;
    const hot = this.burning.filter((p) => p.heat > R.catchHeat);
    let count = this.burning.length;
    for (const p of hot) {
      if (count >= R.most) return;
      const [di, dj] = neighbors[Math.floor(this.random() * neighbors.length)];
      const roll = this.random();
      const key = `${p.i + di},${p.j + dj}`;
      if (this.cellMap.has(key)) continue;
      const n = this.cellAt(p.i + di, p.j + dj);
      if (!this.ground.burnable(n.x, n.z)) continue;
      const d = Math.hypot(n.x - p.x, n.z - p.z) || 1;
      const grade = (this.ground.height(n.x, n.z) - this.ground.height(p.x, p.z)) / d;
      const slope = grade >= 0 ? 1 + (R.uphill - 1) * Math.min(1, grade / R.grade) : 1 - (1 - R.downhill) * Math.min(1, -grade / R.grade);
      const push = Math.max(R.windMin, 1 + (wind.x * (n.x - p.x) + wind.z * (n.z - p.z)) / d / R.wind);
      if (roll < (this.options.chance ?? R.chance) * slope * push) {
        this.light(n);
        count++;
      }
    }
  }

  /** Lights `n` more patches beside those burning: uphill and downwind first, never on coated ground. How many it found. */
  spreadTo(n: number, wind: { x: number; z: number }) {
    const R = wildfireRules;
    const next = new Map<string, { c: Cell; score: number }>();
    for (const p of this.burning)
      for (const [di, dj] of neighbors) {
        const key = `${p.i + di},${p.j + dj}`;
        if (this.cellMap.has(key)) continue;
        const c = this.cellAt(p.i + di, p.j + dj);
        const d = Math.hypot(c.x - p.x, c.z - p.z) || 1;
        const grade = (this.ground.height(c.x, c.z) - this.ground.height(p.x, p.z)) / d;
        const score = Math.max(-1, Math.min(1, grade / R.grade)) + (wind.x * (c.x - p.x) + wind.z * (c.z - p.z)) / d / R.wind + hash(c.i, c.j, this.seed) * 2 - Math.hypot(c.x - this.origin.x, c.z - this.origin.z) / 25;
        const known = next.get(key);
        if (!known || score > known.score) next.set(key, { c, score });
      }
    let lit = 0;
    for (const { c } of [...next.values()].sort((a, b) => b.score - a.score)) {
      if (lit >= n) break;
      if (!this.ground.burnable(c.x, c.z)) continue;
      this.light(c);
      lit++;
    }
    return lit;
  }

  /** The grid point (i, j): where its patch sits, a little off the grid so the fire looks ragged. */
  private cellAt(i: number, j: number): Cell {
    const known = this.cellMap.get(`${i},${j}`);
    if (known) return known;
    const R = wildfireRules;
    return {
      i,
      j,
      x: this.origin.x + i * R.cell + (hash(i, j, 1) * 2 - 1) * R.jitter,
      z: this.origin.z + j * R.cell + (hash(i, j, 2) * 2 - 1) * R.jitter,
      state: 'burning',
      fuel: this.options.fuel ?? R.fuel,
    };
  }

  private light(c: Cell) {
    const [patch] = this.fires.ignite(c.x, this.ground.height(c.x, c.z), c.z, 1);
    c.patch = Object.assign(patch, { i: c.i, j: c.j, spread: wildfireRules.flames * (this.options.size ?? 1), size: this.options.size ?? 1 });
    c.state = 'burning';
    c.fuel = this.options.fuel ?? wildfireRules.fuel;
    this.cellMap.set(`${c.i},${c.j}`, c);
  }

  /** The grid point nearest the origin where the ground can burn, within 20 cells. */
  private nearestBurnable(): [number, number] | null {
    for (let r = 0; r <= 20; r++) {
      let best: [number, number] | null = null,
        bestD = Infinity;
      for (let i = -r; i <= r; i++)
        for (let j = -r; j <= r; j++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
          const c = this.cellAt(i, j);
          const d = Math.hypot(c.x - this.origin.x, c.z - this.origin.z);
          if (d < bestD && this.ground.burnable(c.x, c.z)) {
            best = [i, j];
            bestD = d;
          }
        }
      if (best) return best;
    }
    return null;
  }
}

/** The column of smoke over a wildfire (specs/42-jobs.md#wildfires), meters and seconds. */
export const plumeRules = {
  /** Its height over a single burning patch, and at `full` patches or more. */
  low: 600,
  high: 1500,
  full: 20,
  /** How fast smoke rises, m/s: a wind that strong slants it 45°, which is the most it ever leans. */
  rise: 13,
  /** Winds aloft: how many times stronger again the wind is at the top than at the ground; and how much of its climb the smoke there loses to a wind that slants it 45°. */
  aloft: 1.5,
  flatten: 0.85,
  /** Come within `far` m and the lowest `foot` m thin to a wisp by `near` m, so you can see the flames to drop on. */
  thin: { far: 1500, near: 800, foot: 450, wisp: 0.2 },
};

/** How far smoke is carried for each meter it rises, along x and z: every column and puff of a fire slants the same way. */
export function smokeSlant(wind: { x: number; z: number }) {
  const k = 1 / Math.max(plumeRules.rise, Math.hypot(wind.x, wind.z));
  return { x: wind.x * k, z: wind.z * k };
}

/** How big a puff `up` m over the column's foot is drawn, 0–1 of its size, seen from `distance` m off (see `plumeRules.thin`). */
export function plumeThin(distance: number, up: number) {
  const T = plumeRules.thin;
  const close = Math.max(0, Math.min(1, (T.far - distance) / (T.far - T.near)));
  const low = 1 - Math.max(0, Math.min(1, (up - T.foot / 2) / (T.foot / 2)));
  return 1 - (1 - T.wisp) * close * low;
}

/**
 * The smoke column over what's burning: centered on the burning patches, taller the more there
 * are, and its top carried downwind; or standing `at` somewhere instead. Null with nothing burning.
 */
export function plumeOf(burning: readonly { x: number; z: number }[], wind: { x: number; z: number }, at?: { x: number; z: number }) {
  const n = burning.length;
  if (!n) return null;
  const x = at?.x ?? burning.reduce((t, p) => t + p.x, 0) / n,
    z = at?.z ?? burning.reduce((t, p) => t + p.z, 0) / n;
  const R = plumeRules;
  const height = R.low + ((R.high - R.low) * (Math.min(n, R.full) - 1)) / (R.full - 1);
  const slant = smokeSlant(wind);
  return { x, z, height, lean: { x: slant.x * height, z: slant.z * height } };
}

/**
 * Where smoke `t` (0–1) of the way up a column is, m from its foot: climbing ever more slowly and
 * carried ever faster by the stronger wind aloft, so it curves over and flattens out downwind.
 */
export function plumeAt(p: { height: number; lean: { x: number; z: number } }, t: number) {
  const R = plumeRules;
  const slant = Math.hypot(p.lean.x, p.lean.z) / p.height;
  const carried = t * (1 + (R.aloft * t) / 2);
  return { x: p.lean.x * carried, y: p.height * t * (1 - (R.flatten * slant * t) / 2), z: p.lean.z * carried };
}

/**
 * How many times the fog's distances the smoke column fogs out over, `distance` m off: the
 * clouds' `reach` close by, and far enough that at most a third of it is lost in the haze.
 */
export function plumeHaze(distance: number, fog: { start: number; end: number }, reach: number) {
  return Math.max(reach, distance / (fog.start + (fog.end - fog.start) / 3));
}
