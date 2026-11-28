// The jet pack (specs/43-flight-challenges.md#the-jet-pack): worn on your back, burned at full
// thrust (Space) or hover thrust (Shift), leaned with WASD, with a tank of fuel. This module
// holds its flight model; the simulation moves you with it.
import { V3, approach, clamp } from '../physics/math';
import { gravity } from '../physics/rigid-body';

const degree = Math.PI / 180;

export const jetpackRules = {
  /** Thrust as a share of your weight: full, and what it takes to hover. */
  full: 1.5,
  hover: 1,
  /** Holding your height, it eases your climb or sink away over this long, s. */
  settle: 0.5,
  /** Seconds for the thrust to build from none to full (it dies away as fast). */
  spool: 0.25,
  /** The furthest lean, and how fast you lean and straighten up, rad/s. */
  lean: 25 * degree,
  leanRate: 100 * degree,
  levelRate: 60 * degree,
  /** Air drag, per meter: a = −drag·|v|·v, so you fall no faster than √(g / drag) ≈ 40 m/s. */
  drag: 0.006,
  /** Seconds a full tank lasts at full thrust (hover burns two thirds as fast). */
  tank: 150,
  /** Highest above the sea you fly, m. */
  ceiling: 1500,
  /** A jet pack set down goes back to its rack once you're this far from it, m. */
  home: 400,
  /** E straps on a jet pack within this far, m. */
  reach: 2.5,
  /** Landing faster than this knocks you flat, m/s. */
  knock: 12,
  /** "Fuel low" under this share of a tank. */
  low: 0.15,
};

/** The pack's state: its thrust (share of your weight), your lean forward and to the right (rad), and the fuel (share of a tank). */
export interface JetPack {
  thrust: number;
  pitch: number;
  roll: number;
  fuel: number;
}

/** What you ask of it: full or hover thrust, and the lean (-1 to 1 each). */
export interface JetControls {
  full: boolean;
  hover: boolean;
  ahead: number;
  side: number;
}

export const newPack = (): JetPack => ({ thrust: 0, pitch: 0, roll: 0, fuel: 1 });

/** The way the thrust points, in the world, for a heading `yaw` and the pack's lean. */
export function thrustDirection(pack: JetPack, yaw: number) {
  const sn = Math.sin(yaw),
    cs = Math.cos(yaw);
  const ahead = Math.sin(pack.pitch),
    side = Math.sin(pack.roll);
  // Forward is (−sin yaw, −cos yaw); right is (cos yaw, −sin yaw).
  return new V3(-sn * ahead + cs * side, Math.cos(pack.pitch) * Math.cos(pack.roll), -cs * ahead - sn * side).normalize();
}

/**
 * One step: the lean and thrust follow the controls, fuel burns, and the velocity changes by
 * the thrust, gravity and the drag of the air (moving at `air`). In the water it won't burn.
 * Returns the new velocity.
 */
export function jetpackStep(pack: JetPack, velocity: V3, yaw: number, c: JetControls, air: V3, dt: number, wet: boolean): V3 {
  const r = jetpackRules;
  const lean = (now: number, want: number) => approach(now, want * r.lean, (want ? r.leanRate : r.levelRate) * dt);
  pack.pitch = lean(pack.pitch, clamp(c.ahead, -1, 1));
  pack.roll = lean(pack.roll, clamp(c.side, -1, 1));
  const through = velocity.sub(air);
  const dir = thrustDirection(pack, yaw);
  // Hovering, it burns as hard as it takes (up to full) to stop you climbing or sinking.
  const hold = (gravity - velocity.y / r.settle + r.drag * through.length() * through.y) / (gravity * Math.max(0.2, dir.y));
  const want = pack.fuel > 0 && !wet ? (c.full ? r.full : c.hover ? clamp(hold, 0, r.full) : 0) : 0;
  pack.thrust = approach(pack.thrust, want, (r.full / r.spool) * dt);
  pack.fuel = Math.max(0, pack.fuel - (pack.thrust / r.full / r.tank) * dt);
  if (pack.fuel <= 0) pack.thrust = 0;
  const accel = dir
    .scale(pack.thrust * gravity)
    .add(new V3(0, -gravity, 0))
    .addScaled(through, -r.drag * through.length());
  return velocity.addScaled(accel, dt);
}
