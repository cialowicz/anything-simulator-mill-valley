// The reindeer's gallop (specs/48-seasons.md#the-sleigh): Santa's team galloping out ahead of
// the sleigh, in the air as on the ground, and the reindeer that follow you home. Legs swing from
// the hip in a transverse gallop's order (left hind, right hind, then left fore, right fore), and
// the body bounds and rocks once a stride.

export const gallopRules = {
  /** How far a leg swings either way of straight down at a full gallop (radians). */
  reach: 0.62,
  /** Where in the stride each leg is furthest forward: left hind, right hind, left fore, right fore. */
  lead: [0, 0.12, 0.45, 0.57] as const,
  /** The bound at a full gallop (m), and how far the body rocks fore and aft (radians). */
  lift: 0.28,
  pitch: 0.12,
  /** Strides a second: in the air at least `air`, on the ground from `ground` plus `perSpeed` per m/s, to `most`. */
  air: 1.8,
  ground: 1.2,
  perSpeed: 0.08,
  most: 2.8,
  /** Faster than this on the ground (m/s) is a full gallop. */
  full: 6,
};

export interface GallopPose {
  /** Each leg's swing from straight down (radians, forward positive): left hind, right hind, left fore, right fore. */
  legs: [number, number, number, number];
  /** How high the body is lifted (m), and its rock nose-up (radians). */
  lift: number;
  pitch: number;
}

/** The pose at `phase` (0–1 through a stride) at `pace` (0 standing to 1 a full gallop). */
export function gallopPose(phase: number, pace: number): GallopPose {
  const r = gallopRules;
  const k = Math.max(0, Math.min(1, pace));
  if (k === 0) return { legs: [0, 0, 0, 0], lift: 0, pitch: 0 };
  const swing = (i: number) => r.reach * k * Math.cos(2 * Math.PI * (phase - r.lead[i]));
  // Airborne once a stride, after the fore legs push off and before the hind land.
  const bound = Math.max(0, Math.sin(2 * Math.PI * (phase - 0.7)));
  return {
    legs: [swing(0), swing(1), swing(2), swing(3)],
    lift: r.lift * k * bound,
    pitch: r.pitch * k * Math.sin(2 * Math.PI * (phase - 0.5)),
  };
}

/** Strides a second at `speed` (m/s): always galloping in the air, standing still on the ground at rest. */
export function strideRate(speed: number, airborne: boolean) {
  const r = gallopRules;
  if (!airborne && speed < 0.3) return 0;
  return Math.min(r.most, Math.max(airborne ? r.air : 0, r.ground + r.perSpeed * speed));
}

/** How hard it gallops (0–1): fully in the air, by speed on the ground. */
export const gallopPace = (speed: number, airborne: boolean) => (airborne ? 1 : Math.min(1, speed / gallopRules.full));
