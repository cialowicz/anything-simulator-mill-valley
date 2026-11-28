// The tank drives over smaller vehicles and knocks trees down in front of it
// (specs/39-military-vehicles.md#crushing-things): what it crushes, and how.
import type { VehicleSpec } from './vehicles';

export const crushRules = {
  /** The heaviest vehicle it drives over, kg: every car, pickup, SUV and Humvee, but no bus, fire engine or tank. */
  mass: 3000,
  /** It crushes only while moving faster than this, m/s. */
  speed: 1,
  /** How far past its nose (or tail, backing up) it knocks trees down, m. */
  ahead: 0.8,
  /** A crushed vehicle is drawn this much of its height. */
  flat: 0.35,
};

/** Whether this vehicle drives over smaller ones (the tank). */
export const crushes = (spec: VehicleSpec) => spec.kind === 'car' && Boolean(spec.crushes);

/** Whether a crusher drives over this vehicle. */
export const crushable = (spec: VehicleSpec) => spec.kind === 'car' && !spec.crushes && spec.mass <= crushRules.mass;
