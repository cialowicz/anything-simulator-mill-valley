// Pumpkin chunkin' at the Bolinas farm (specs/52-autumn.md#r6--the-bolinas-farm): a farm air
// cannon on a trailer at the field's north edge. A round is six pumpkins from the crate at the
// breech; outside a round, E loads one you carry. Aim with the look (±40° of yaw, 15–60° up),
// hold fire to build pressure (20–75 m/s at the muzzle), and the pumpkin flies with drag and
// smashes where it lands. A shot scores its distance plus a bonus for a target hit.
import type { BolinasFarm, BolinasMedal, Pumpkin, StorageLike } from './bolinas-patch';
import { saveKeys } from './saves';

const degree = Math.PI / 180;

export const chunkinRules = {
  /** The cannon's trunnion; heading 0 fires north (-z), positive yaw turns left (west). */
  cannon: { x: -13400, z: -575, yaw: 0 },
  /** The barrel's pivot height over the ground, and its length to the muzzle (m). */
  pivotHeight: 1.75,
  barrel: 6.6,
  /** The muzzle, this far ahead of the pivot (m). */
  muzzle: 5.4,
  yawLimit: 40 * degree,
  elevation: [15 * degree, 60 * degree] as [number, number],
  /** Muzzle speed at no pressure and full pressure (m/s), and seconds of held fire to full. */
  speed: [20, 75] as [number, number],
  charge: 2.4,
  /** Quadratic drag (1/m): a full-pressure shot tops out at about 237 m, at 39°. */
  drag: 0.004,
  gravity: 9.81,
  shots: 6,
  /** Seconds after a landing before the next shot can build pressure. */
  reload: 1,
  /** Where the crate of six stands, and where you stand to fire, from the trunnion (cannon frame: +x right, -z ahead). */
  crate: { x: 1.6, z: 3.6 },
  operator: { x: -1.3, z: 3.4 },
  /** Targets out in the field: distance (m) and bearing (radians, positive left) from the cannon. */
  targets: [
    { id: 'ring80', kind: 'ring', label: 'the 80 m ring', distance: 80, bearing: 20 * degree, radius: 5, bonus: 50 },
    { id: 'ring150', kind: 'ring', label: 'the 150 m ring', distance: 150, bearing: -12 * degree, radius: 5.5, bonus: 100 },
    { id: 'ring220', kind: 'ring', label: 'the 220 m ring', distance: 220, bearing: 6 * degree, radius: 6, bonus: 200 },
    { id: 'car', kind: 'car', label: 'the junk car', distance: 180, bearing: -28 * degree, radius: 3, bonus: 300 },
    { id: 'scarecrow', kind: 'scarecrow', label: 'the scarecrow', distance: 110, bearing: 32 * degree, radius: 2.5, bonus: 150 },
  ] as const,
  /** Round totals for medals (six of the longest shots make about 1420, so gold takes a target). */
  medals: { bronze: 600, silver: 1000, gold: 1500 },
  storageKey: saveKeys.pumpkinChunkin.key,
};

export type ChunkinTargetId = (typeof chunkinRules.targets)[number]['id'];

export interface ChunkinTarget {
  id: ChunkinTargetId;
  kind: 'ring' | 'car' | 'scarecrow';
  label: string;
  x: number;
  z: number;
  radius: number;
  bonus: number;
}

/** A point `distance` m from the cannon along `bearing` (radians from its heading, positive left). */
export function fromCannon(distance: number, bearing: number) {
  const c = chunkinRules.cannon;
  const a = c.yaw + bearing;
  return { x: c.x - Math.sin(a) * distance, z: c.z - Math.cos(a) * distance };
}

/** A point in the cannon's own frame (+x right, -z ahead), in the world. */
export function cannonPoint(x: number, z: number) {
  const c = chunkinRules.cannon;
  const cs = Math.cos(c.yaw),
    sn = Math.sin(c.yaw);
  return { x: c.x + x * cs + z * sn, z: c.z - x * sn + z * cs };
}

/** The field's targets in the world. */
export function chunkinTargets(): ChunkinTarget[] {
  return chunkinRules.targets.map((t) => ({ id: t.id, kind: t.kind, label: t.label, radius: t.radius, bonus: t.bonus, ...fromCannon(t.distance, t.bearing) }));
}

export function muzzleSpeed(pressure: number) {
  const [lo, hi] = chunkinRules.speed;
  return lo + (hi - lo) * Math.max(0, Math.min(1, pressure));
}

/** Where the pumpkin leaves the barrel, aimed `yaw` (world) and `elevation` up. */
export function muzzlePoint(yaw: number, elevation: number, groundAt: (x: number, z: number) => number) {
  const c = chunkinRules.cannon;
  const l = chunkinRules.muzzle;
  const flat = Math.cos(elevation) * l;
  return { x: c.x - Math.sin(yaw) * flat, y: groundAt(c.x, c.z) + chunkinRules.pivotHeight + Math.sin(elevation) * l, z: c.z - Math.cos(yaw) * flat };
}

/** A pumpkin in flight with drag. */
export class ChunkinFlight {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  time = 0;

  constructor(yaw: number, elevation: number, speed: number, groundAt: (x: number, z: number) => number) {
    const m = muzzlePoint(yaw, elevation, groundAt);
    this.x = m.x;
    this.y = m.y;
    this.z = m.z;
    const flat = Math.cos(elevation) * speed;
    this.vx = -Math.sin(yaw) * flat;
    this.vy = Math.sin(elevation) * speed;
    this.vz = -Math.cos(yaw) * flat;
  }

  /** Moves on by `dt` (in small steps); true once it's down. */
  step(dt: number, groundAt: (x: number, z: number) => number): boolean {
    const { drag, gravity } = chunkinRules;
    let left = dt;
    while (left > 1e-6) {
      const h = Math.min(left, 1 / 120);
      left -= h;
      const s = Math.hypot(this.vx, this.vy, this.vz);
      this.vx -= drag * s * this.vx * h;
      this.vy -= (gravity + drag * s * this.vy) * h;
      this.vz -= drag * s * this.vz * h;
      this.x += this.vx * h;
      this.y += this.vy * h;
      this.z += this.vz * h;
      this.time += h;
      const g = groundAt(this.x, this.z);
      if (this.vy < 0 && this.y <= g + 0.15) {
        this.y = g + 0.15;
        return true;
      }
      if (this.time > 30) return true;
    }
    return false;
  }
}

/** Where a shot would come down, and how far from the cannon: the HUD's guide. */
export function predictLanding(yaw: number, elevation: number, speed: number, groundAt: (x: number, z: number) => number) {
  const f = new ChunkinFlight(yaw, elevation, speed, groundAt);
  while (!f.step(0.05, groundAt));
  const c = chunkinRules.cannon;
  return { x: f.x, z: f.z, distance: Math.hypot(f.x - c.x, f.z - c.z) };
}

export interface ChunkinShot {
  pumpkin: number;
  distance: number;
  bonus: number;
  target: ChunkinTargetId | null;
  label: string | null;
  score: number;
  x: number;
  z: number;
}

/** A landing's score: its distance from the cannon, plus the best target it came down on. */
export function scoreLanding(x: number, z: number): Omit<ChunkinShot, 'pumpkin'> {
  const c = chunkinRules.cannon;
  const distance = Math.round(Math.hypot(x - c.x, z - c.z));
  let best: ChunkinTarget | null = null;
  for (const t of chunkinTargets()) if (Math.hypot(x - t.x, z - t.z) <= t.radius && (!best || t.bonus > best.bonus)) best = t;
  return { distance, bonus: best?.bonus ?? 0, target: best?.id ?? null, label: best?.label ?? null, score: distance + (best?.bonus ?? 0), x, z };
}

export function chunkinMedal(total: number): BolinasMedal | null {
  const m = chunkinRules.medals;
  return total >= m.gold ? 'Gold' : total >= m.silver ? 'Silver' : total >= m.bronze ? 'Bronze' : null;
}

/**
 * Manning the cannon: a round of six from the crate, or one carried pumpkin. Aim, hold fire to
 * build pressure, let go to fire; `step` flies the pumpkin and scores it where it lands.
 */
export class ChunkinCannon {
  yaw = chunkinRules.cannon.yaw;
  elevation = 35 * degree;
  pressure = 0;
  charging = false;
  readonly results: ChunkinShot[] = [];
  flying: { pumpkin: Pumpkin; flight: ChunkinFlight } | null = null;
  /** The carried pumpkin loaded outside a round. */
  private loaded: Pumpkin | null = null;
  private wait = 0;
  done = false;

  constructor(
    private readonly farm: BolinasFarm,
    readonly round: boolean,
  ) {
    if (round) farm.refillCrate();
  }

  /** Pumpkins left to fire. */
  get shotsLeft() {
    if (!this.round) return this.loaded ? 1 : 0;
    return this.farm.pumpkins.filter((p) => p.crate && !p.smashed && !p.launched).length;
  }

  get total() {
    return this.results.reduce((s, r) => s + r.score, 0);
  }

  /** Ready to build pressure: something to fire, nothing in the air. */
  get ready() {
    return !this.done && !this.flying && this.wait <= 0 && this.shotsLeft > 0;
  }

  /** Loads the pumpkin you're carrying, for a single shot. */
  loadCarried(): boolean {
    const p = this.farm.carried;
    if (!p || this.round || this.loaded) return false;
    this.farm.carried = null;
    p.carriedBy = null;
    p.launched = true;
    this.loaded = p;
    return true;
  }

  /** Points the barrel, held within its traverse. */
  aim(yaw: number, elevation: number) {
    const c = chunkinRules.cannon.yaw;
    let d = yaw - c;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw = c + Math.max(-chunkinRules.yawLimit, Math.min(chunkinRules.yawLimit, d));
    this.elevation = Math.max(chunkinRules.elevation[0], Math.min(chunkinRules.elevation[1], elevation));
  }

  get speed() {
    return muzzleSpeed(this.pressure);
  }

  /** Fire held (`held`) builds pressure; letting go fires. Returns the pumpkin fired, if any. */
  trigger(dt: number, held: boolean): Pumpkin | null {
    if (!this.ready) {
      this.charging = false;
      this.pressure = 0;
      return null;
    }
    if (held) {
      this.charging = true;
      this.pressure = Math.min(1, this.pressure + dt / chunkinRules.charge);
      return null;
    }
    if (!this.charging) return null;
    this.charging = false;
    return this.fire();
  }

  private fire(): Pumpkin | null {
    const p = this.round ? this.farm.pumpkins.find((q) => q.crate && !q.smashed && !q.launched) : this.loaded;
    if (!p) return null;
    this.loaded = null;
    p.launched = true;
    p.carriedBy = null;
    p.loadedIn = null;
    const speed = this.speed;
    this.pressure = 0;
    this.flying = { pumpkin: p, flight: new ChunkinFlight(this.yaw, this.elevation, speed, this.farm.groundAt) };
    return p;
  }

  /** Flies the pumpkin in the air; returns the shot once it lands (smashed where it fell). */
  step(dt: number, groundAt: (x: number, z: number) => number, time = 0): ChunkinShot | null {
    if (this.wait > 0) this.wait = Math.max(0, this.wait - dt);
    const f = this.flying;
    if (!f) return null;
    const down = f.flight.step(dt, groundAt);
    const p = f.pumpkin;
    p.x = f.flight.x;
    p.y = f.flight.y;
    p.z = f.flight.z;
    if (!down) return null;
    this.flying = null;
    p.launched = false;
    this.farm.smash(p.id, time);
    p.y = groundAt(p.x, p.z) + p.radius * 0.88;
    const shot: ChunkinShot = { pumpkin: p.id, ...scoreLanding(p.x, p.z) };
    this.results.push(shot);
    this.wait = chunkinRules.reload;
    if (this.shotsLeft === 0) this.done = true;
    return shot;
  }

  medal(): BolinasMedal | null {
    return this.round && this.done ? chunkinMedal(this.total) : null;
  }

  /** Puts a loaded, unfired pumpkin back in your hands (stepping away from the cannon). */
  unload(): Pumpkin | null {
    const p = this.loaded;
    if (!p) return null;
    this.loaded = null;
    p.launched = false;
    return p;
  }
}

export function loadChunkinBest(storage: StorageLike | null | undefined): number {
  try {
    const n = Number(storage?.getItem(chunkinRules.storageKey) ?? 0);
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function saveChunkinBest(storage: StorageLike | null | undefined, total: number) {
  try {
    storage?.setItem(chunkinRules.storageKey, String(Math.round(total)));
  } catch {
    // Session-only storage fallback.
  }
}
