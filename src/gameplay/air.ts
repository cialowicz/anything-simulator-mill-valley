// Air that moves, during flight challenges (specs/43-flight-challenges.md#air-that-moves): a
// steady wind, thermals rising from the ground, and ridge lift where the wind blows up a
// slope. Free flights have still air.
import { V3 } from '../physics/math';

/** A column of rising air from the ground up to `top` (a height above the sea), `radius` across its core. */
export interface Thermal {
  x: number;
  z: number;
  radius: number;
  /** m/s up in the middle. */
  lift: number;
  top: number;
}

export interface AirSpec {
  /** The wind, m/s, the way it blows. */
  wind?: { x: number; z: number };
  thermals: Thermal[];
}

export const airRules = {
  /** Just outside a thermal, out to this many radii, the air sinks at `sink` × its lift. */
  ring: 1.5,
  sink: 0.15,
  /** The lift fades over a thermal's top this many meters. */
  fade: 100,
  /** A thermal leans downwind by this share of the wind ÷ its lift, per meter of height. */
  lean: 0.5,
  /** Ridge lift: the slope is measured over this span, m, and halves every `halving` m of height; the lee side sinks at `lee` × the rate. */
  ridgeSpan: 60,
  halving: 100,
  lee: 0.5,
};

export class MovingAir {
  constructor(
    readonly spec: AirSpec,
    private groundAt: (x: number, z: number) => number,
  ) {}

  /** How fast the air moves at (x, y, z), m/s. */
  at(x: number, y: number, z: number): V3 {
    const wind = this.spec.wind ?? { x: 0, z: 0 };
    let up = 0;
    for (const t of this.spec.thermals) up += this.thermal(t, x, y, z);
    up += this.ridge(wind, x, y, z);
    return new V3(wind.x, up, wind.z);
  }

  /** A thermal's upward air at (x, y, z). */
  thermal(t: Thermal, x: number, y: number, z: number) {
    if (y >= t.top) return 0;
    const base = this.groundAt(t.x, t.z);
    const wind = this.spec.wind;
    const lean = wind ? (airRules.lean * Math.max(0, y - base)) / t.lift : 0;
    const cx = t.x + (wind?.x ?? 0) * lean,
      cz = t.z + (wind?.z ?? 0) * lean;
    const r = Math.hypot(x - cx, z - cz) / t.radius;
    const share = r < 1 ? 1 - r * r : r < airRules.ring ? -airRules.sink : 0;
    if (share === 0) return 0;
    const fade = Math.min(1, (t.top - y) / airRules.fade);
    return t.lift * share * fade;
  }

  /** Ridge lift: the wind follows the slope up, fading with height; it sinks on the lee side. */
  ridge(wind: { x: number; z: number }, x: number, y: number, z: number) {
    const speed = Math.hypot(wind.x, wind.z);
    if (speed === 0) return 0;
    const ux = wind.x / speed,
      uz = wind.z / speed;
    const half = airRules.ridgeSpan / 2;
    // Rise per meter along the wind, over the span.
    const rise = (this.groundAt(x + ux * half, z + uz * half) - this.groundAt(x - ux * half, z - uz * half)) / airRules.ridgeSpan;
    const above = Math.max(0, y - this.groundAt(x, z));
    const lift = speed * rise * 0.5 ** (above / airRules.halving);
    return lift >= 0 ? lift : lift * airRules.lee;
  }
}
