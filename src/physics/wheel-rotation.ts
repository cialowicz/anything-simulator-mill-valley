// Independent tire rotation (specs/81-tire-model.md). Positive spin rolls forward on either side.
import type { CarSpec } from '../gameplay/vehicles';
import { clamp } from './math';
import type { Snow, SnowCondition, Surface } from './world';

/** Dimensionless longitudinal slip at peak grip and remaining grip at four times that slip. */
export interface SlipTune {
  readonly peak: number;
  readonly sliding: number;
}

const dry: Record<Surface | SnowCondition, SlipTune> = {
  pavement: { peak: 0.10, sliding: 0.82 },
  dirt: { peak: 0.18, sliding: 0.87 },
  grass: { peak: 0.16, sliding: 0.80 },
  sand: { peak: 0.24, sliding: 0.90 },
  mud: { peak: 0.24, sliding: 0.85 },
  water: { peak: 0.20, sliding: 0.80 },
  packed: { peak: 0.16, sliding: 0.82 },
  slush: { peak: 0.22, sliding: 0.85 },
  powder: { peak: 0.22, sliding: 0.85 },
  ice: { peak: 0.06, sliding: 0.65 },
};
const soaked: Record<Surface, SlipTune> = {
  pavement: { peak: 0.08, sliding: 0.68 },
  dirt: { peak: 0.21, sliding: 0.82 },
  grass: { peak: 0.20, sliding: 0.72 },
  sand: { peak: 0.20, sliding: 0.90 },
  mud: { peak: 0.30, sliding: 0.80 },
  water: dry.water,
  ice: dry.ice,
};

// Road compounds retain more of their peak while sliding on a soaked
// road. Loose ground already has separate tread-dependent peak forces.
const wetRoad: Partial<Record<NonNullable<CarSpec['tread']>, SlipTune>> = {
  street: { peak: 0.11, sliding: 0.78 },
  touring: { peak: 0.095, sliding: 0.73 },
};

export function slipTune(surface: Surface, wetness: number, snow: Snow | null = null, tread?: CarSpec['tread']): SlipTune {
  if (snow) return dry[snow.condition];
  const a = dry[surface];
  const b = surface === 'pavement' && tread ? wetRoad[tread] ?? soaked.pavement : soaked[surface];
  if (wetness <= 0 || a === b) return a;
  if (wetness >= 1) return b;
  return { peak: a.peak + wetness * (b.peak - a.peak), sliding: a.sliding + wetness * (b.sliding - a.sliding) };
}

/** Lateral force fraction for a slip angle, easing past the peak to 70% dry or 55% soaked. */
export function lateralCurve(slip: number, peakSlip = 8 * (Math.PI / 180), wetness = 0) {
  const a = Math.abs(slip);
  const fall = 0.3 + 0.15 * Math.max(0, Math.min(1, wetness));
  const value = a <= peakSlip ? a / peakSlip : 1 - fall * Math.min(1, (a - peakSlip) / (3 * peakSlip));
  return Math.sign(slip) * value;
}

export type Differential = 'open' | 'mild' | 'sport' | 'trail';

// Slip speed allowed in rad/s, viscous coupling in N·m per rad/s, maximum share of axle torque transferred.
const coupling = {
  mild: { deadBand: 1.5, stiffness: 12, share: 0.15 },
  sport: { deadBand: 1, stiffness: 20, share: 0.25 },
  trail: { deadBand: 0.5, stiffness: 35, share: 0.35 },
};

export interface AxleTorques {
  left: number;
  right: number;
  transfer: number;
}

/** Power-side coupling only. No road grip estimate enters the split, even with a wheel off the road. */
export function splitTorque(
  kind: Differential, torque: number, leftRate: number, rightRate: number,
  leftInertia: number, rightInertia: number, dt: number,
): AxleTorques {
  let transfer = 0;
  if (kind !== 'open' && torque !== 0) {
    const { deadBand, stiffness, share } = coupling[kind];
    const delta = leftRate - rightRate;
    if (Math.abs(delta) > deadBand) {
      // The coupling alone can at most equalize the two rates within this step.
      const inertia = leftInertia * rightInertia / (leftInertia + rightInertia);
      transfer = Math.sign(delta) * Math.min(stiffness * (Math.abs(delta) - deadBand),
        share * Math.abs(torque), inertia * Math.abs(delta) / dt);
    }
  }
  return { left: torque / 2 - transfer, right: torque / 2 + transfer, transfer };
}

/** Check against the solved rates too. If other torques reversed the average split, retry open. */
export function couplingDissipates(transfer: number, startDelta: number, endDelta: number): boolean {
  return transfer * (startDelta + endDelta) >= 0;
}

/** One interval with frozen hub velocity, load and controls. */
export interface RotationInput {
  dt: number;
  radius: number;
  inertia: number;
  rate: number;
  /** Forward and rightward hub velocities on the ground plane, m/s. */
  u: number;
  v: number;
  /** Signed shaft torque and nonnegative brake and rolling torque capacities, N·m. */
  drive: number;
  brake: number;
  rolling: number;
  /** Deliberate service or stability braking, excluding the idle floor. */
  braking: boolean;
  /** Loaded contact limit in N before digging. Zero in air. */
  limit: number;
  dig: number;
  /** Loaded peak lateral slip angle, radians. */
  peakSlip: number;
  /** Local wetness on exposed pavement, zero otherwise. */
  wetness: number;
  tune: SlipTune;
  /** Optional share of the available stopping impulse divided by the step, N. */
  maxBrakeForce?: number;
}

export interface RotationResult {
  rate: number;
  /** Signed forward and rightward tire forces on the body, N. */
  fx: number;
  fy: number;
  /** Lateral slip angle (rad) and solved signed longitudinal slip ratio, absent in air. */
  slip: number;
  ratio: number | null;
  /** Longitudinal and lateral limits, N. */
  dx: number;
  dy: number;
  /** Delivered resisting torques subtracted from shaft torque, N·m. */
  brake: number;
  rolling: number;
}

/** Implicitly integrate tire reaction with the hub speed fixed for this interval.
 * The steep part of Fx is linear in the ending wheel speed, so no iteration is needed. */
function contact(p: RotationInput, dx: number, speed: number, slip: number, gain: number, grip: number): RotationResult {
  const { u, v, inertia, radius, dt, drive, rate: start } = p;
  const rolling = dx > 0 ? p.rolling : 0;
  const capacity = p.brake + rolling;
  const stiffness = gain * dx / (p.tune.peak * speed);
  const peak = grip * gain * dx;
  // Limit only an opposing force near standstill. Put the bound inside the solve
  // so the brake reaction and wheel speed reflect exactly the force the body sees.
  let opposing = peak;
  if (p.braking && Math.abs(u) < 0.5) opposing *= Math.abs(u) / 0.5;
  if (p.maxBrakeForce !== undefined) opposing = Math.min(opposing, p.maxBrakeForce);
  const min = u > 0 ? -opposing : -peak;
  const max = u < 0 ? opposing : peak;

  // How much torque would keep the shaft stopped against the ground and motor?
  let fx = clamp(-stiffness * u, min, max);
  let resistance = inertia * start / dt + drive - radius * fx;
  let rate = 0;
  if (Math.abs(resistance) > capacity) {
    resistance = Math.sign(resistance) * capacity;
    const free = start + dt * (drive - resistance) / inertia;
    const reaction = dt * radius / inertia;
    fx = clamp(stiffness * (radius * free - u) / (1 + stiffness * radius * reaction), min, max);
    rate = free - reaction * fx;
  }
  const brake = clamp(resistance, -p.brake, p.brake);
  const dy = p.limit * (1 + p.dig * Math.min(1, Math.abs(v) / 2));
  const lateralShare = dx > 0 ? Math.sqrt(Math.max(0, grip * grip - (fx / dx) ** 2)) : 0;
  const fy = lateralShare > 0 ? -dy * lateralCurve(slip, p.peakSlip, p.wetness) * lateralShare : 0;
  return {
    rate, fx: dx > 0 ? fx : 0, fy, slip, ratio: dx > 0 ? (radius * rate - u) / speed : null,
    dx, dy, brake, rolling: resistance - brake,
  };
}

/** One unlocked wheel. No road torque in air, and no extra loose-ground grip for thrust. */
export function solveWheel(p: RotationInput): RotationResult {
  const speed = Math.max(Math.abs(p.u), 1);
  if (p.limit === 0) return contact(p, 0, speed, 0, 0, 0);
  const slip = Math.atan2(p.v, speed);
  const cross = (p.braking ? 0.65 : 0.45) * slip / p.peakSlip;
  const gain = 1 / Math.sqrt(1 + cross * cross);
  // Freeze the post-peak loss at the incoming rotation rate. This keeps the
  // implicit solve monotone even when wheelspin is far beyond peak traction.
  const use = Math.abs(p.radius * p.rate - p.u) / (speed * p.tune.peak);
  const grip = 1 - (1 - p.tune.sliding) * clamp((use - 1) / 3, 0, 1);
  const base = contact(p, p.limit, speed, slip, gain, grip);
  // During spin recovery a light wheel can traverse most of the descending
  // branch in one tick. Sample the interval midpoint once when it comes
  // back toward peak grip. Re-solve from the same rate so there is still
  // just one contact impulse, with no snap to road speed.
  if (use > 1 && !p.braking && (p.radius * p.rate - p.u) * p.u > 0) {
    const end = Math.abs(base.ratio!) / p.tune.peak;
    const mid = (use + end) / 2;
    if (mid < Math.min(use, 4)) {
      const recovered = 1 - (1 - p.tune.sliding) * clamp((mid - 1) / 3, 0, 1);
      return contact(p, p.limit, speed, slip, gain, recovered);
    }
  }
  if (p.dig > 0 && p.braking && base.fx * p.u < 0) {
    const dug = contact(p, p.limit * (1 + p.dig), speed, slip, gain, grip);
    if (dug.fx * p.u < 0) return dug;
  }
  return base;
}
