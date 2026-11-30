// What a vehicle's lamps, rotors and engine are doing, as its driver's screen has them: sent
// with it, so other screens draw them as they are rather than guessing (docs/object-model-design.md).
import { Car } from '../physics/car';
import { Gyro } from '../physics/gyro';
import { Helicopter } from '../physics/helicopter';
import { Plane } from '../physics/plane';
import type { VehicleEntry } from './simulation';

/**
 * Brake lamps: on while the driver brakes, holds the handbrake, or backs off the gas into
 * reverse while still rolling forward.
 */
export function braking(c: { brake: number; handbrake: boolean; throttle: number }, speed: number) {
  return c.brake > 0.05 || c.handbrake || (c.throttle < 0 && speed > 0.5);
}

/**
 * `bk` a car's brake pedal (while someone drives it), `ro` a rotor's spool (0–1), `en` an
 * airplane's engine (0–1), `nv` whether its navigation lights are powered.
 */
export function vehicleState(e: VehicleEntry): { bk?: 0 | 1; ro?: number; en?: number; nv?: 0 | 1 } {
  const p = e.physics;
  const r2 = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 100) / 100;
  if (p instanceof Car) return p.driven ? { bk: braking(p.controls, p.speed) ? 1 : 0 } : {};
  if (!(p instanceof Plane)) return {};
  const rotor = p instanceof Helicopter || p instanceof Gyro ? { ro: r2(p.rotor) } : {};
  const lit = !p.crashed && (p.driven || p.engine > 0.02 || Boolean(e.autopilot));
  return { ...rotor, en: r2(p.engine), nv: lit ? 1 : 0 };
}
