// The F-16's weapons ([military vehicles](../../specs/39-military-vehicles.md#the-f-16)): the
// Vulcan cannon, and Sidewinders whose seeker locks onto a vehicle ahead and steers to it.
import { V3 } from '../physics/math';
import type { BlastPower } from './explosions';

const degree = Math.PI / 180;

/** The TS-11 Iskra's nose gun ([military vehicles](../../specs/39-military-vehicles.md#the-ts-11-iskras-cannon-and-rockets)): 800 rounds a minute. */
export const noseCannon = { name: 'NR-23 cannon', damage: 30, rate: 0.075, range: 1000, spread: 0.3 * degree, burst: { damage: 15, radius: 2, shove: 2 } satisfies BlastPower };

export const fighterWeapons = {
  /** Six barrels at 100 rounds a second; the game flies a round every 0.03 s. */
  vulcan: { name: 'M61 Vulcan', damage: 25, rate: 0.03, range: 1000, spread: 0.35 * degree, burst: { damage: 12, radius: 2, shove: 2 } satisfies BlastPower },
  sidewinder: {
    name: 'Sidewinder',
    /** Seconds between missiles. */
    reload: 1.5,
    /** m/s faster than the airplane as it leaves the rail. */
    launch: 20,
    /** Speeding up at this, m/s², to its top speed, m/s. */
    accel: 400,
    speed: 550,
    /** Its sharpest turn, m/s² sideways: 30 g. */
    turn: 30 * 9.81,
    /** Proportional navigation's constant. */
    nav: 4,
    /** How far it flies, m, and how close it passes its target to burst, m. */
    range: 5000,
    fuse: 6,
    power: { damage: 350, radius: 9, shove: 12 } satisfies BlastPower,
  },
};

/** The seeker: its cone to find a target and the wider one to keep it, its reach, the seconds to lock, and the longest press that's a tap, firing unguided. */
export const seekerRules = { cone: 12 * degree, keep: 20 * degree, range: 3000, min: 100, lockTime: 1, scan: 0.1, tap: 0.3 };

export type SeekerState = 'off' | 'search' | 'locking' | 'locked';

/** A fighter's heat-seeker: its state, what it's on and for how long, the time to its next look, and how long its key has been held. */
export interface Seeker {
  state: SeekerState;
  at?: V3;
  held: number;
  scan: number;
  pressed: number;
}

/** A seeker put away. */
export const seekerOff = (): Seeker => ({ state: 'off', held: 0, scan: 0, pressed: 0 });

/** Of `points`, the one nearest the nose within `cone` and the seeker's reach; -1 if none. */
export function seekerPick(from: V3, forward: V3, points: readonly { x: number; y: number; z: number }[], cone: number = seekerRules.cone) {
  const f = forward.normalize();
  let best = -1,
    bestCos = Math.cos(cone);
  points.forEach((p, i) => {
    const to = new V3(p.x - from.x, p.y - from.y, p.z - from.z);
    const d = to.length();
    if (d < seekerRules.min || d > seekerRules.range) return;
    const cos = to.dot(f) / d;
    if (cos >= bestCos) {
      bestCos = cos;
      best = i;
    }
  });
  return best;
}

/**
 * A guided missile's velocity after `dt`: speeding up toward its top speed, and turned by
 * proportional navigation (sideways acceleration along the line of sight's turning, times its
 * constant and its speed), no more than its sharpest turn. A target behind it is chased directly.
 */
export function steerMissile(pos: V3, vel: V3, target: V3, targetVel: V3, dt: number) {
  const w = fighterWeapons.sidewinder;
  const speed = Math.min(w.speed, vel.length() + w.accel * dt);
  const heading = vel.normalize();
  const r = target.sub(pos);
  const range2 = Math.max(1, r.dot(r));
  const closing = targetVel.sub(vel);
  let accel: V3;
  if (r.dot(heading) > 0) {
    // The line of sight's rate of turn: the missile turns its velocity N times as fast.
    const omega = r.cross(closing).scale(1 / range2);
    accel = omega.cross(heading).scale(w.nav * speed);
  } else accel = r.normalize().scale(w.turn);
  // Only sideways, and no harder than it can turn.
  let side = accel.sub(heading.scale(accel.dot(heading)));
  const l = side.length();
  if (l > w.turn) side = side.scale(w.turn / l);
  return heading.scale(speed).addScaled(side, dt).normalize().scale(speed);
}

/** The smoke a Sidewinder leaves ([military vehicles](../../specs/39-military-vehicles.md#seeing-the-missiles)). */
export const smokeRules = {
  /** A point at least every this many meters, however few frames a second. */
  spacing: 10,
  /** Seconds it hangs in the air. */
  life: 4,
  /** The most points one trail keeps: more than a missile at top speed leaves in its smoke's life. */
  points: 240,
  /** From the missile's nose, where its position is, back to its nozzle, m. */
  length: 2.9,
  /** How far from where it should be a missile can turn up and still be the same one, m. */
  reach: 30,
};

type Moving = { position: { x: number; y: number; z: number }; velocity: { x: number; y: number; z: number } };

export interface SmokeTrail {
  /** Oldest first. */
  points: { x: number; y: number; z: number; age: number }[];
  /** The missile's nose and velocity when last seen. */
  position: V3;
  velocity: V3;
  /** Its missile hasn't burst yet. */
  flying: boolean;
}

/**
 * Every missile's smoke. Missiles are told apart by where they should be by now, since other
 * players' come as a bare list each update.
 */
export class SmokeTrails {
  list: SmokeTrail[] = [];

  update(missiles: readonly Moving[], dt: number, wind: { x: number; z: number }) {
    for (const t of this.list) {
      for (const p of t.points) {
        p.age += dt;
        p.x += wind.x * dt;
        p.z += wind.z * dt;
      }
      while (t.points.length && t.points[0].age >= smokeRules.life) t.points.shift();
    }
    const pairs: { t: SmokeTrail; m: Moving; d: number }[] = [];
    for (const t of this.list) {
      if (!t.flying) continue;
      const due = t.position.addScaled(t.velocity, dt);
      const reach = smokeRules.reach + t.velocity.length() * dt;
      for (const m of missiles) {
        const d = Math.hypot(m.position.x - due.x, m.position.y - due.y, m.position.z - due.z);
        if (d <= reach) pairs.push({ t, m, d });
      }
    }
    pairs.sort((a, b) => a.d - b.d);
    const followed = new Set<SmokeTrail>(),
      claimed = new Set<Moving>();
    for (const { t, m } of pairs) {
      if (followed.has(t) || claimed.has(m)) continue;
      followed.add(t);
      claimed.add(m);
      this.extend(t, m);
    }
    for (const t of this.list) t.flying = followed.has(t);
    for (const m of missiles) {
      if (claimed.has(m)) continue;
      const t: SmokeTrail = { points: [], position: new V3(), velocity: new V3(), flying: true };
      this.extend(t, m);
      this.list.push(t);
    }
    this.list = this.list.filter((t) => t.flying || t.points.length > 1);
  }

  /** On to where the missile is now, with points at even distances along the way. */
  private extend(t: SmokeTrail, m: Moving) {
    t.position = new V3(m.position.x, m.position.y, m.position.z);
    t.velocity = new V3(m.velocity.x, m.velocity.y, m.velocity.z);
    const nozzle = t.position.addScaled(t.velocity.normalize(), -smokeRules.length);
    const last = t.points.at(-1);
    if (!last) return void t.points.push({ x: nozzle.x, y: nozzle.y, z: nozzle.z, age: 0 });
    const from = new V3(last.x, last.y, last.z);
    const way = nozzle.sub(from);
    const on = way.normalize().scale(smokeRules.spacing);
    // The drawing joins the last point to the nozzle.
    const steps = Math.floor(way.length() / smokeRules.spacing);
    for (let i = 1; i <= steps; i++) {
      const p = from.addScaled(on, i);
      t.points.push({ x: p.x, y: p.y, z: p.z, age: 0 });
    }
    if (t.points.length > smokeRules.points) t.points.splice(0, t.points.length - smokeRules.points);
  }
}
