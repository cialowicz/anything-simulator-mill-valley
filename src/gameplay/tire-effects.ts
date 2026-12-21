// Only the tire in contact knows what is underneath it and how fast it slides.
// See specs/81-tire-model.md#starts-handoffs-and-effects.
import type { Wheel } from '../physics/vehicle';

export type TireContact = Pick<Wheel, 'contact' | 'load' | 'preload' | 'stiffness' | 'skidding' | 'slide' | 'surface' | 'snow' | 'wetness'> & Partial<Pick<Wheel, 'effort'>>;

/** A tire lifting off fades out below its static load. */
function weight(w: TireContact) {
  return w.contact ? Math.min(1, w.load / (w.preload * w.stiffness)) : 0;
}

/** One axle sliding at 8 m/s reaches full volume. Use the same scale for smoke. */
function intensity(w: TireContact) {
  return w.skidding ? Math.min(1, w.slide / 8) * weight(w) : 0;
}

/** Rolling speed plus tread scrub for debris, and puffs/s from the existing mist pool. */
export function tireTrace(w: TireContact, speed: number) {
  if (!w.contact || w.load <= 0) return null;
  const marking = w.skidding && !w.snow && w.surface === 'pavement';
  return {
    marking,
    speed: w.skidding ? Math.hypot(speed, Math.min(30, w.slide) * weight(w)) : speed,
    smoke: marking && !w.wetness ? 10 * intensity(w) : 0,
  };
}

/** Existing squeal and crunch voices can both be audible with two wheels off the road. */
export function tireSound(wheels: readonly TireContact[], speed: number) {
  let skid = 0;
  let tireCrunch = 0;
  for (const w of wheels) {
    if (w.snow || w.surface === 'water' || w.surface === 'ice') continue;
    // Under flick handling a tire sings as it nears its grip, before it slides (specs/82-driving-model.md#seeing-and-hearing-it).
    if (w.surface === 'pavement') skid += Math.max(intensity(w), 0.3 * (w.effort ?? 0) ** 2 * weight(w)) / 2;
    else tireCrunch += intensity(w) / 2 + weight(w) * (speed / 30) / wheels.length;
  }
  return { skid: Math.min(1, skid), tireCrunch: Math.min(1, tireCrunch) };
}
