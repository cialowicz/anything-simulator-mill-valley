// Aircraft position lights: a red light on the left wingtip, green on the right and white on
// the tail, a flashing red anti-collision beacon, and white wingtip strobes in flight.
import type { Vec3 } from '../world/lowpoly';
import type { PlaneSpec } from './vehicles';

export const navRules = {
  /** The beacon flashes once each period, lit for `beaconOn` seconds. */
  beaconPeriod: 1,
  beaconOn: 0.15,
  /** The strobes double-flash each period: two `strobeOn` flashes `strobeGap` apart. */
  strobePeriod: 1.2,
  strobeOn: 0.06,
  strobeGap: 0.16,
  /** Night halos keep about this angular size (radius per meter away) so lights show from afar… */
  haloPerMeter: 0.003,
  /** …between these radii, in meters. */
  haloMin: 0.12,
  haloMax: 9,
};

export type NavColor = 'red' | 'green' | 'white';

export interface NavLight {
  at: Vec3;
  color: NavColor;
  kind: 'position' | 'beacon' | 'strobe';
}

/** Every light on an aircraft, in its model frame: red on the left (−x), green on the right. */
export function navLights(spec: PlaneSpec): NavLight[] {
  // The hang glider has none.
  const nav = spec.nav;
  if (!nav) return [];
  const [x, y, z] = nav.tip;
  const out: NavLight[] = [
    { at: [-x, y, z], color: 'red', kind: 'position' },
    { at: [x, y, z], color: 'green', kind: 'position' },
    { at: nav.tail, color: 'white', kind: 'position' },
    ...nav.beacons.map((at): NavLight => ({ at, color: 'red', kind: 'beacon' })),
  ];
  // Strobes sit just behind the position lights on each tip.
  for (const side of [-1, 1]) out.push({ at: [side * x, y, z + nav.strobeBehind], color: 'white', kind: 'strobe' });
  return out;
}

export interface NavState {
  position: boolean;
  beacon: boolean;
  strobe: boolean;
}

/**
 * Which lights are lit `time` seconds in. Position lights and the beacon are on whenever the
 * aircraft is powered (someone at the controls, or its engine running); the strobes only in
 * the air. `phase` keeps aircraft from flashing in step.
 */
export function navState(time: number, powered: boolean, airborne: boolean, phase = 0): NavState {
  if (!powered) return { position: false, beacon: false, strobe: false };
  const r = navRules;
  const b = (((time + phase) % r.beaconPeriod) + r.beaconPeriod) % r.beaconPeriod;
  const s = (((time + phase * 1.7) % r.strobePeriod) + r.strobePeriod) % r.strobePeriod;
  return {
    position: true,
    beacon: b < r.beaconOn,
    strobe: airborne && (s < r.strobeOn || (s >= r.strobeGap && s < r.strobeGap + r.strobeOn)),
  };
}

/** A night halo's radius for a light `distance` meters away. */
export function haloRadius(distance: number) {
  return Math.min(navRules.haloMax, Math.max(navRules.haloMin, distance * navRules.haloPerMeter));
}
