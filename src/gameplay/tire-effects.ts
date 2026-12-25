// Only the tire in contact knows what is underneath it and how fast it slides.
// See specs/81-tire-model.md#starts-handoffs-and-effects.
import type { Wheel } from '../physics/vehicle';

export type TireContact = Pick<Wheel, 'contact' | 'load' | 'preload' | 'stiffness' | 'skidding' | 'slide' | 'surface' | 'snow' | 'wetness'> & Partial<Pick<Wheel, 'effort' | 'front'>>;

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

/** One axle's tires on pavement: how loud they squeal, 0-1, and how fast they slide, 0 (singing) to 1 (at 12 m/s). */
export interface AxleSlip {
  amount: number;
  slip: number;
}

/** What's heard of the tires on bare pavement (specs/10-sound.md#tires). */
export interface TiresHeard {
  front: AxleSlip;
  rear: AxleSlip;
  /** The share of the weight rolling on pavement, 0-1: none in the air, half with two wheels on the grass. */
  rolling: number;
  /** How wet it is there, 0-1. */
  wet: number;
}

/** Tires rolling straight on dry pavement, or on none. */
export const rollingOn = (pavement: boolean): TiresHeard => ({ front: { amount: 0, slip: 0 }, rear: { amount: 0, slip: 0 }, rolling: pavement ? 1 : 0, wet: 0 });

/** How loud a tire at the very edge of its grip sings, against a full slide's squeal. */
const song = 0.11;

/** Existing squeal and crunch voices can both be audible with two wheels off the road. */
export function tireSound(wheels: readonly TireContact[], speed: number) {
  let skid = 0;
  let tireCrunch = 0;
  const tires = rollingOn(false);
  for (const w of wheels) {
    if (w.snow || w.surface === 'water' || w.surface === 'ice') continue;
    const down = weight(w);
    if (w.surface === 'pavement') {
      // Under flick handling a tire sings as it nears its grip, before it slides (specs/82-driving-model.md#seeing-and-hearing-it).
      // Water under the tread hushes a squeal to a sixth.
      const wetness = w.wetness ?? 0;
      const loud = (Math.max(intensity(w), song * (w.effort ?? 0) ** 2 * down) / 2) * (1 - 0.85 * wetness);
      skid += loud;
      const axle = w.front ? tires.front : tires.rear;
      axle.amount += loud;
      if (w.skidding) axle.slip = Math.max(axle.slip, Math.min(1, w.slide / 12));
      tires.rolling += down / wheels.length;
      tires.wet += (wetness * down) / wheels.length;
    } else tireCrunch += intensity(w) / 2 + down * (speed / 30) / wheels.length;
  }
  // Two axles sliding flat out are as loud as one: the squeal tops out at full.
  if (skid > 1) for (const axle of [tires.front, tires.rear]) axle.amount /= skid;
  return { skid: Math.min(1, skid), tireCrunch: Math.min(1, tireCrunch), tires };
}
