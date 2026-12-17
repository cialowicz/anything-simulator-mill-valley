// The linear bicycle model's understeer gradient for a car in this game's tire model
// (specs/67-dynamics-lab.md#the-textbook-reference).
import { rearGrip } from '../physics/car';
import { physicalTires } from '../physics/vehicle';
import type { CarSpec } from '../gameplay/vehicles';

const deg = 180 / Math.PI;

/** Slip angle of peak grip on dry pavement, rad, as `Car` sets it for its tires. */
export function pavementPeakSlip(spec: CarSpec) {
  if (spec.bike === 'motorcycle' || spec.style === 'sport') return (4 * Math.PI) / 180;
  return (8 * Math.PI) / 180;
}

/**
 * Physical handling's understeer gradient, degrees per g, on dry pavement
 * (specs/67-dynamics-lab.md#tires): each axle's weight over its cornering stiffness, which falls
 * off with the tires' load over nominal (a quarter of the weight), the steered axle's softened by
 * its compliance.
 */
export function physicalGradient(spec: CarSpec) {
  const peak = pavementPeakSlip(spec);
  const front = (spec.wheelbase / 2 - spec.cgBehind) / spec.wheelbase;
  const weightOverStiffness = (share: number) => 1 / (1 - physicalTires.stiffnessFall * (2 * share - 1));
  // A bike's rear tire grips more (and so is stiffer) by `rearGrip`.
  const rear = spec.bike ? rearGrip : 1;
  return (deg * peak / spec.grip) * (weightOverStiffness(front) / physicalTires.compliance - weightOverStiffness(1 - front) / rear);
}
