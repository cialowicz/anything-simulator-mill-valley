// Cockpit warnings (specs/05-flight.md#cockpit-warnings): which airplanes sound tones and which
// speak, their never-exceed speeds, the pull-up path drawn ahead, and one spoken call at a time.
import type { PlaneSpec } from './vehicles';
import { clamp, type V3 } from '../physics/math';

/** The calls, most urgent first. */
export type Callout = 'pullUp' | 'stall' | 'gearUp' | 'overspeed' | 'flaps';
export const calloutOrder: readonly Callout[] = ['pullUp', 'stall', 'gearUp', 'overspeed', 'flaps'];

/**
 * How long each call plays, s, and how long after it ends before it's said again. The gear call
 * is the buzzer and "gear up" twice.
 */
export const calloutRules: Record<Callout, { length: number; gap: number }> = {
  pullUp: { length: 7.25, gap: 0.3 },
  stall: { length: 2.55, gap: 0 },
  gearUp: { length: 2.7, gap: 2 },
  overspeed: { length: 1.75, gap: 0.5 },
  flaps: { length: 2.3, gap: 2 },
};

/** Light airplanes sound tones, as real ones do; the rest speak. Null: no warnings (helicopters, the hang glider, the sleigh). */
export type CockpitKind = 'light' | 'voiced' | null;

const light: readonly PlaneSpec['style'][] = ['cessna', 'cub', 'beaver', 'gyro'];
const voiced: readonly PlaneSpec['style'][] = ['iskra', 'cargo', 'f16'];

export function cockpitKind(spec: PlaneSpec): CockpitKind {
  return light.includes(spec.style) ? 'light' : voiced.includes(spec.style) ? 'voiced' : null;
}

/** In-game overspeed thresholds in knots. Cargo uses true airspeed, the rest indicated. */
const vne: Partial<Record<PlaneSpec['style'], number>> = { cessna: 163, cub: 133, beaver: 157, gyro: 100, iskra: 405, cargo: 550, f16: 800 };

export function neverExceed(spec: PlaneSpec) {
  return vne[spec.style] ?? Infinity;
}

export const pullUpRules = {
  /** Within this of the ground counts as meeting it, m. */
  clearance: 3,
  /** Slower than this, m/s, it says nothing. */
  minSpeed: 10,
  /** On an approach (gear down, flaps out), coming down no steeper than this, radians, is no warning. */
  approach: (8 * Math.PI) / 180,
  /** How often along the path it looks, s. */
  step: 0.25,
};

/** How far ahead the path is drawn, s: 4 at 100 m/s and slower, rising to 8 at 200 m/s. */
export function lookAhead(speed: number) {
  return clamp(speed / 25, 4, 8);
}

/** Whether the straight path from `position` at `velocity` comes within the clearance of the ground (`heightAt`) within `seconds`. */
export function pathMeetsGround(position: V3, velocity: V3, heightAt: (x: number, z: number) => number, seconds: number) {
  for (let t = 0; t <= seconds + 1e-9; t += pullUpRules.step) {
    const x = position.x + velocity.x * t,
      y = position.y + velocity.y * t,
      z = position.z + velocity.z * t;
    if (y < heightAt(x, z) + pullUpRules.clearance) return true;
  }
  return false;
}

/** Whether to call "pull up": in the air, fast enough, not on an approach, and the path ahead meets the ground. */
export function pullUpWanted(at: { position: V3; velocity: V3; heightAt: (x: number, z: number) => number; airborne: boolean; landing: boolean }) {
  const speed = at.velocity.length();
  if (!at.airborne || speed < pullUpRules.minSpeed) return false;
  const descent = Math.asin(clamp(-at.velocity.y / speed, -1, 1));
  if (at.landing && descent <= pullUpRules.approach) return false;
  return pathMeetsGround(at.position, at.velocity, at.heightAt, lookAhead(speed));
}

/** The spoken calls: one at a time, played through, the most urgent first, each again after its gap while it lasts. */
export class Callouts {
  private busyUntil = -Infinity;
  private again: Partial<Record<Callout, number>> = {};

  /** The call to start now, if any, given those `on` at time `now`, s. */
  step(on: ReadonlySet<Callout>, now: number): Callout | null {
    for (const c of calloutOrder) if (!on.has(c)) delete this.again[c];
    if (now < this.busyUntil - 1e-9) return null;
    for (const c of calloutOrder) {
      if (!on.has(c) || now < (this.again[c] ?? -Infinity) - 1e-9) continue;
      const { length, gap } = calloutRules[c];
      this.busyUntil = now + length;
      this.again[c] = now + length + gap;
      return c;
    }
    return null;
  }

  /** Quiet at once, as on leaving the seat. */
  reset() {
    this.busyUntil = -Infinity;
    this.again = {};
  }
}
