// The weapons you carry on foot: a bat, three guns and an RPG, with fire rates, magazines
// that reload themselves, and shot spread, plus your fists with nothing in hand. Ammunition
// never runs out.
import { V3 } from '../physics/math';
import type { BlastPower } from './explosions';

export type WeaponId = 'bat' | 'pistol' | 'shotgun' | 'rifle' | 'rpg';
export const weaponIds: WeaponId[] = ['bat', 'pistol', 'shotgun', 'rifle', 'rpg'];

export interface WeaponStats {
  name: string;
  damage: number;
  /** Seconds between swings or shots. */
  rate: number;
  magazine?: number;
  reload?: number;
  range: number;
  /** Full cone angle in radians. */
  spread: number;
  pellets: number;
  /** A rocket's flight speed, m/s (the RPG). */
  speed?: number;
  /** A rocket's blast where it bursts (the RPG); without one, the car rocket pod's. */
  power?: BlastPower;
  /** Fired with one hand, so also from a bike or a horse. */
  oneHanded?: boolean;
}

const degree = Math.PI / 180;
export const weaponStats: Record<WeaponId, WeaponStats> = {
  bat: { name: 'Bat', damage: 34, rate: 0.55, range: 1.8, spread: 100 * degree, pellets: 0 },
  pistol: { name: 'Pistol', damage: 20, rate: 0.22, magazine: 12, reload: 1.2, range: 120, spread: 0.8 * degree, pellets: 1, oneHanded: true },
  shotgun: { name: 'Shotgun', damage: 9, rate: 0.8, magazine: 6, reload: 2.4, range: 35, spread: 5 * degree, pellets: 8 },
  rifle: { name: 'Rifle', damage: 70, rate: 1.1, magazine: 5, reload: 2.2, range: 400, spread: 0.1 * degree, pellets: 1 },
  // One rocket that bursts in a big blast (specs/18-weapons.md): enough to blow up a car, a bus
  // or a fire engine at once. `damage` is the blast's at its center.
  rpg: { name: 'RPG', damage: 450, rate: 0.3, magazine: 1, reload: 2.5, range: 300, spread: 0.5 * degree, pellets: 1, speed: 70, power: { damage: 450, radius: 6, shove: 10 } },
};

/**
 * Headshots (specs/18-weapons.md#what-happens-when-you-hit-something): a round from one of these
 * guns landing `from` of the way up something with a head, or higher, does `times` the damage.
 */
export const headRules = { guns: ['pistol', 'shotgun', 'rifle'] as readonly WeaponId[], from: 0.8, times: 2 };

/** What a round just did, flashed at the crosshair (specs/18-weapons.md#on-screen-and-in-your-ears). */
export type HitMark = 'hit' | 'head' | 'down';
export const hitMarkTime = 0.2;

/** The weapons you can use from a bike or a horse (specs/18-weapons.md#while-riding). */
export const ridingWeapons = weaponIds.filter((id) => weaponStats[id].oneHanded);

/** How far a rider can aim, rad: to either side of the way they're heading, and up or down. */
export const ridingAim = { yaw: (150 * Math.PI) / 180, pitch: 0.6 };

/** Punching with nothing in hand: a short jab in front, alternating hands. */
export const fistStats: WeaponStats = { name: 'Fists', damage: 12, rate: 0.4, range: 1.2, spread: 70 * degree, pellets: 0 };

/** Binoculars (B on foot): the zoom they come up at, and how far the wheel zooms them. */
export const binocularRules = { zoom: 6, min: 3, max: 12 };

/** One random direction inside a cone: angle from the axis (0–1 of the half angle) and turn. */
export interface Pellet {
  off: number;
  turn: number;
}

export interface Fire {
  weapon: WeaponId | 'fists';
  pellets: Pellet[];
  /** Which fist threw a punch. */
  hand?: 'left' | 'right';
}

export class Armory {
  current: WeaponId | null = null;
  loaded: Record<WeaponId, number> = { bat: 0, pistol: 12, shotgun: 6, rifle: 5, rpg: 1 };
  /** Seconds left reloading (0 when not). */
  reloading = 0;
  private cooldown = 0;
  /** When each weapon put away can fire again, by `clock`: a quick swap doesn't skip the wait. */
  private readyAt = new Map<WeaponId | 'fists', number>();
  private clock = 0;
  private punches = 0;
  private seed: number;
  /** Aiming down the sights: the rifle shoots dead straight. */
  aiming = false;

  constructor(seed = 1) {
    this.seed = seed >>> 0 || 1;
  }

  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  get stats() {
    return this.current ? weaponStats[this.current] : null;
  }

  select(id: WeaponId | null) {
    if (id === this.current) return;
    this.readyAt.set(this.current ?? 'fists', this.clock + Math.max(0, this.cooldown));
    this.current = id;
    this.reloading = 0;
    this.cooldown = Math.max(0, (this.readyAt.get(id ?? 'fists') ?? 0) - this.clock);
  }

  /** Every magazine full at once (back in a match). */
  refill() {
    for (const id of weaponIds) this.loaded[id] = weaponStats[id].magazine ?? 0;
    this.reloading = 0;
  }

  /** Starts reloading early (R). */
  reload() {
    const s = this.stats;
    if (!s?.magazine || this.reloading > 0 || this.loaded[this.current!] === s.magazine) return;
    this.reloading = s.reload!;
  }

  /** Advances timers; returns a shot, swing or punch when the trigger fires one. */
  update(dt: number, trigger: boolean): Fire | null {
    const id = this.current;
    this.clock += dt;
    // Carry the leftover part of a frame into the next shot, so the rate holds on average.
    this.cooldown = Math.max(trigger ? -dt : 0, this.cooldown - dt);
    if (!id) {
      if (!trigger || this.cooldown > 1e-9) return null;
      this.cooldown += fistStats.rate;
      return { weapon: 'fists', pellets: [], hand: this.punches++ % 2 ? 'left' : 'right' };
    }
    const s = weaponStats[id];
    if (this.reloading > 0) {
      this.reloading -= dt;
      if (this.reloading > 0) return null;
      this.reloading = 0;
      this.loaded[id] = s.magazine!;
    }
    if (!trigger || this.cooldown > 1e-9) return null;
    if (s.magazine && this.loaded[id] <= 0) {
      this.reloading = s.reload!;
      return null;
    }
    this.cooldown += s.rate;
    if (s.magazine) {
      this.loaded[id]--;
      // Empty: start reloading straight away.
      if (this.loaded[id] === 0) this.reloading = s.reload!;
    }
    const pellets = Array.from({ length: s.pellets }, () => ({ off: Math.sqrt(this.random()), turn: this.random() * Math.PI * 2 }));
    return { weapon: id, pellets };
  }

  /** Directions for each pellet around `forward`, within the weapon's cone. */
  spread(forward: V3, pellets: Pellet[]) {
    const s = this.stats;
    const half = s ? (this.current === 'rifle' && this.aiming ? 0 : s.spread / 2) : 0;
    const f = forward.normalize();
    const side = Math.abs(f.y) > 0.95 ? new V3(1, 0, 0) : f.cross(new V3(0, 1, 0)).normalize();
    const up = side.cross(f).normalize();
    return pellets.map(({ off, turn }) => {
      const a = off * half;
      const tilt = side.scale(Math.cos(turn)).add(up.scale(Math.sin(turn)));
      return f.scale(Math.cos(a)).add(tilt.scale(Math.sin(a))).normalize();
    });
  }
}
