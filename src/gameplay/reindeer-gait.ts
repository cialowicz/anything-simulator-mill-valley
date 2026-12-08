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

/**
 * The team bending as the sleigh turns (specs/48-seasons.md#the-sleigh): hitched in a chain of
 * links, a pair to each, it bends a little at every joint, so the leaders curve into a turn, rise
 * as it climbs and twist into a roll. Each joint's bend is the sleigh's turn rate about that axis
 * times its gain (s), plus, for the turn and the climb, how hard it pulls the team round (the turn
 * rate times the speed, m/s²) times `pull`, so a gentle turn at speed bends it as a sharp one on the
 * ground does; to its most (radians). The joints swing toward it, each further out slower.
 */
export const bendRules = {
  pitch: 0.25,
  yaw: 0.3,
  roll: 0.15,
  /** Radians a joint bends per m/s² of the turn's or the climb's pull. */
  pull: 0.012,
  most: { pitch: 0.12, yaw: 0.15, roll: 0.2 },
  /** How long the joint by the sleigh takes to swing most of the way (s); each one out takes `further` times that more. */
  lag: 0.25,
  further: 0.8,
};

export interface Bend {
  /** About the link's x (nose up), y (to the left) and z (rolling left), radians. */
  pitch: number;
  yaw: number;
  roll: number;
}

const clampTo = (v: number, most: number) => Math.max(-most, Math.min(most, v));

/** Each joint's bend for the sleigh turning at `rates` (rad/s about its own x, y and z) at `speed` m/s. */
export function teamBend(rates: { x: number; y: number; z: number }, speed = 0): Bend {
  const r = bendRules;
  const v = Math.abs(speed);
  // Adding 0 turns a −0 into 0.
  return {
    pitch: clampTo(rates.x * (r.pitch + r.pull * v), r.most.pitch) + 0,
    yaw: clampTo(rates.y * (r.yaw + r.pull * v), r.most.yaw) + 0,
    roll: clampTo(rates.z * r.roll, r.most.roll) + 0,
  };
}

/** The joints of a team's chain, from the sleigh's out to the leaders', swinging toward `teamBend`. */
export class TeamBend {
  readonly joints: Bend[];

  constructor(count: number) {
    this.joints = Array.from({ length: count }, () => ({ pitch: 0, yaw: 0, roll: 0 }));
  }

  update(dt: number, rates: { x: number; y: number; z: number }, speed = 0) {
    const want = teamBend(rates, speed);
    this.joints.forEach((j, k) => {
      const f = 1 - Math.exp(-dt / (bendRules.lag * (1 + k * bendRules.further)));
      j.pitch += (want.pitch - j.pitch) * f;
      j.yaw += (want.yaw - j.yaw) * f;
      j.roll += (want.roll - j.roll) * f;
    });
  }
}
