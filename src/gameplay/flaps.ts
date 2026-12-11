// Flaps: notches, how much lift and drag they add, and how the HUD names them
// (specs/05-flight.md#flaps).

/** One position of an airplane's flap lever. */
export interface FlapNotch {
  /** What the HUD calls it: "10°", "take-off", "up". */
  name: string;
  /** How far down the flaps are, 0 up to 1 full. */
  share: number;
  /** The flap limit speed (VFE) at this notch, knots; none for up. */
  limit?: number;
}

export interface FlapSpec {
  notches: FlapNotch[];
  /** Seconds to travel from up to full (or back). */
  time: number;
  /** Lift added to the wing's maximum lift coefficient at full flaps. */
  lift: number;
  /** Parasitic drag coefficient added at full flaps. */
  drag: number;
}

export const flapRules = {
  /** Past a notch's limit speed the HUD warns; this many knots past it, the flaps take damage… */
  damageMargin: 20,
  /**
   * …if it lasts this long, s, the time to raise them: they jam where they are until the airplane
   * is reset or towed. While they're on their way up it stops counting.
   */
  damageAfter: 8,
  /**
   * Flaps add this much more lift at every angle of attack than they add at the stall, so the
   * flapped wing stalls a little sooner (1–2°) and flies the approach nose-lower.
   */
  zeroShare: 1.15,
};

/**
 * The share of a flap's full lift and full drag at deflection `f` (0–1): lift comes early and
 * drag late, as on a real wing. The first notch is mostly lift, the last mostly drag.
 */
export function flapGain(f: number) {
  const s = Math.min(1, Math.max(0, f));
  return { lift: 1 - (1 - s) ** 2, drag: s * s };
}

/** What the flight panel says: "Flaps 20°", "Flaps → 30°" while moving, or nothing without flaps. */
export function flapText(plane: { spec: { flaps?: FlapSpec }; flaps: number; flapNotch: number; flapsJammed?: boolean }) {
  const f = plane.spec.flaps;
  if (!f) return '';
  if (plane.flapsJammed) return 'Flaps jammed';
  const notch = f.notches[plane.flapNotch];
  return Math.abs(plane.flaps - notch.share) < 1e-6 ? `Flaps ${notch.name}` : `Flaps → ${notch.name}`;
}

type Vec3 = [number, number, number];

/**
 * How a flap panel moves on a model: modeled about its hinge (at the panel's leading edge), it
 * turns its trailing edge down about `axis` by `angle` at full flaps, and slides by `slide`
 * (back, for Fowler flaps, which run out on tracks as they lower). Part-way, in proportion.
 */
export interface FlapHinge {
  hinge: Vec3;
  axis: Vec3;
  angle: number;
  slide: Vec3;
}

/** Where a point of a flap panel (modeled about its hinge) is in the model, with the flaps `f` of the way down. */
export function flapPoint(flap: FlapHinge, p: Vec3, f: number): Vec3 {
  const angle = flap.angle * f;
  const [ax, ay, az] = flap.axis;
  // Rodrigues' rotation about the hinge line.
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const dot = ax * p[0] + ay * p[1] + az * p[2];
  const cross: Vec3 = [ay * p[2] - az * p[1], az * p[0] - ax * p[2], ax * p[1] - ay * p[0]];
  const r = [0, 1, 2].map((i) => p[i] * c + cross[i] * s + [ax, ay, az][i] * dot * (1 - c));
  return [flap.hinge[0] + flap.slide[0] * f + r[0], flap.hinge[1] + flap.slide[1] * f + r[1], flap.hinge[2] + flap.slide[2] * f + r[2]];
}
