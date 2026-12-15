// Bike contact points are in the frame that leans with the wheels. The rider
// and the pedal meshes both use the same crank angle, including when coasting.
import { Quat, V3 } from '../physics/math';
import type { BikeModel } from '../world/models/bikes';
import type { Pose } from './animation';
import { eulerOf, type BodyRig } from './ik';

export const ankleHeight = (height: number) => height * 0.06 / 1.75;

export function pedalOffset(crank: NonNullable<BikeModel['crank']>, phase: number) {
  const a = crank.start + phase;
  return new V3(0, -crank.radius * Math.sin(a), -crank.radius * Math.cos(a));
}

export interface RidingLegs {
  hipHalf: number;
  thigh: number;
  shin: number;
  drop: number;
  phase: number;
}

/** Set the saddle height once for the bottom of the stroke, never per foot. */
export function ridingLegs(rig: BodyRig, bike: BikeModel, phase: number): RidingLegs {
  const hip = rig.bones.torso.pivot.y;
  const thigh = -rig.bones.rightShin.pivot.y;
  const shin = hip - thigh - ankleHeight(rig.height);
  const hipHalf = bike.crank ? rig.bones.rightThigh.pivot.x : 0.16;
  const drop = bike.crank ? Math.max(0, bike.seat[1] - bike.support[1] + bike.crank.radius + 0.085 - hip) : 0;
  return { hipHalf, thigh, shin, drop, phase };
}

/** Keep the knee ahead of the hip and clear of the tank. In side view its
 * location is the forward intersection of circles about the hip and ankle. */
export function placeLegs(pose: Pose, bike: BikeModel, rig: BodyRig, legs: RidingLegs) {
  const { hipHalf, phase } = legs;
  const [x, y, z] = bike.support;
  const center = new V3(x, y + ankleHeight(rig.height), z + rig.height * 0.055).sub(new V3(...bike.seat));
  const crank = bike.crank ? pedalOffset(bike.crank, phase) : V3.zero;
  const kneeX = bike.crank ? Math.max(hipHalf, x * 0.8) : bike.style === 'scooter' ? 0.2 : 0.28;
  const outward = kneeX - hipHalf, inward = kneeX - x;
  const project = (length: number, dx: number) => Math.sqrt(length ** 2 - dx ** 2);
  // Small riders on fixed motorcycle pegs need a little more reach. Share
  // it across both segments, keeping the knee slightly flexed.
  const down = pose.bob - center.y;
  const forward = -center.z - (pose.seatForward ?? 0);
  const span = Math.hypot(down, forward) + (bike.crank?.radius ?? 0);
  const reach = project(legs.thigh, outward) + project(legs.shin, inward);
  const extra = Math.max(0, span + 0.01 - reach) / 2;
  legs.thigh += extra;
  legs.shin += extra;
  const upper = project(legs.thigh, outward), lower = project(legs.shin, inward);
  for (const [side, sign] of [['left', -1], ['right', 1]] as const) {
    const dy = down - sign * crank.y, dz = forward - sign * crank.z;
    const d = Math.hypot(dy, dz);
    const along = (upper ** 2 - lower ** 2 + d ** 2) / (2 * d);
    const bend = Math.sqrt(Math.max(0, upper ** 2 - along ** 2));
    const thigh = new V3(sign * outward, (-dy * along + dz * bend) / d, (-dz * along - dy * bend) / d);
    const shin = new V3(sign * (x - hipHalf), -dy, -dz).sub(thigh);
    const axis = shin.cross(thigh).normalize();
    const up = thigh.normalize().scale(-1);
    pose.joints[`${side}Thigh`] = eulerOf(Quat.fromBasis(axis, up, axis.cross(up)));
    const cosine = thigh.normalize().dot(shin.normalize());
    pose.joints[`${side}Shin`] = [-Math.acos(Math.min(1, Math.max(-1, cosine))) * 180 / Math.PI, 0, 0];
  }
  pose.legs = legs;
}
