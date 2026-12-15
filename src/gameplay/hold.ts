// On your feet in the hold of a cargo plane in flight (specs/63-fire-season.md#smokejumpers): walking
// about in the airplane's own frame (x right, z aft from its middle), and out off the end of its ramp.
import type { PlaneSpec } from './vehicles';

export interface Hold {
  /** The airplane's id, and its heading as of the last step, so you turn with her. */
  plane: string;
  turned: number;
  x: number;
  z: number;
  /** The light's green: nothing between you and the end of the ramp. */
  open: boolean;
  /** Somebody's walking you out. */
  shoved: boolean;
  /** Everyone else in there, who can't be walked through. */
  others: readonly { x: number; z: number }[];
}

export const holdRules = {
  /** Walking, running, and being walked out, m/s. */
  walk: 2.2,
  run: 3.4,
  shove: 2.8,
  /** Off the walls, m; between you and anyone else; and this far short of the ramp while the light's red. */
  wall: 0.35,
  apart: 0.55,
  short: 0.5,
  /** The view: so far behind your head, m, from so far down, rad, off the walls and under the roof. */
  view: { head: 1.5, back: 2.8, down: 0.22, wall: 0.25, roof: 4.3 },
};

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

type HoldSpec = Pick<PlaneSpec, 'hold' | 'ramp'>;

/** How far aft the end of the lowered ramp is, m. */
export function rampEnd(spec: HoldSpec) {
  const drop = Math.min(spec.hold!.floor, spec.ramp!.length);
  return spec.hold!.back + Math.sqrt(spec.ramp!.length ** 2 - drop * drop);
}

/** The floor's height at `z`, down the lowered ramp past the hinge. */
export function holdFloor(spec: HoldSpec, z: number) {
  const { floor, back } = spec.hold!;
  return z <= back ? floor : floor - Math.min(floor, spec.ramp!.length) * Math.min(1, (z - back) / (rampEnd(spec) - back));
}

/** A step in the hold, going (vx, vz) m/s in the airplane's frame; true once you've stepped off the end. */
export function holdStep(h: Hold, spec: HoldSpec, vx: number, vz: number, dt: number) {
  const R = holdRules;
  const { front, back, width } = spec.hold!;
  const side = width / 2 - R.wall;
  const end = rampEnd(spec);
  let x = h.x + vx * dt,
    z = h.z + vz * dt;
  for (const o of h.others) {
    const dx = x - o.x,
      dz = z - o.z;
    const d = Math.hypot(dx, dz);
    // Never pushed along by somebody: only held off them.
    if (d >= R.apart || d >= Math.hypot(h.x - o.x, h.z - o.z)) continue;
    const k = d > 1e-3 ? R.apart / d : 0;
    x = o.x + dx * k;
    z = o.z + dz * k;
  }
  h.x = clamp(x, -side, side);
  h.z = clamp(z, front + R.wall, h.open ? end : back - R.short);
  return h.z >= end - 1e-6;
}
