// The steerable canopy (specs/54-steerable-canopy.md): a ram-air wing you fly down under. A
// point mass with lift square to the air flowing past and drag along it, their strengths set
// by the toggles and risers so it settles to a known glide at each, and quick braking at speed
// flares. This module holds its flight model; the simulation moves you with it.
import { V3, approach, clamp } from '../physics/math';
import { gravity } from '../physics/rigid-body';

const degree = Math.PI / 180;

export const canopyRules = {
  /** Seconds for the canopy to fill. */
  inflate: 1.5,
  /** The glides it settles to in still air, m/s forward and down: front risers, hands up, full brakes. */
  risers: { ahead: 15, sink: 8 },
  trim: { ahead: 10, sink: 4.5 },
  brakes: { ahead: 4.5, sink: 3 },
  /** How fast the toggles and risers are pulled and let up: all the way in 0.4 s. */
  pullRate: 2.5,
  /** A turn's toggle pulled this far also brakes the wing this much. */
  turnBrake: 0.15,
  /** The steepest bank a full toggle gives, and how long the bank takes to follow, s. */
  bank: 45 * degree,
  bankTime: 0.6,
  /** With the brakes full on, the bank is this share shallower. */
  flatTurn: 0.5,
  /** While it fills, an extra drag of this × open × (1 − open) slows you before it flies. */
  filling: 0.3,
  /** The most the canopy ever pulls on you, m/s²: the opening shock. */
  shock: 4 * gravity,
  /** How fast it turns to face the air it flies through, per s. */
  vane: 6,
  /** You swing forward under the wing by this many radians per g it slows you, at this rate per s. */
  swing: 0.5,
  swingRate: 4,
  landing: {
    /** Under a full canopy, sinking faster than this hurts 5 × (sink − soft)². */
    soft: 6,
    sinkHurt: 5,
    /** Under a full canopy, faster than this over the ground hurts 0.45 × (speed − run)²; short of a full one, faster than `bare`. */
    run: 11,
    bare: 4,
    speedHurt: 0.45,
    /** Touching down unhurt under this sink, full open, is a flare: a hands-up glide sinks 4.5, a braked one 3. */
    flare: 2.5,
  },
};

/** The wing's state: the toggles pulled together (−1 front risers … 1 full brakes), the turn (−1 left … 1 right), the bank and your swing under it (rad). */
export interface Wing {
  pull: number;
  turn: number;
  bank: number;
  swing: number;
}

/** What you ask of it: the stick back (brakes) or forward (risers), and to the side, each −1…1. */
export interface CanopyControls {
  pull: number;
  turn: number;
}

export const newWing = (): Wing => ({ pull: 0, turn: 0, bank: 0, swing: 0 });

/** Lift and drag per (m/s)² of airspeed for a glide going `ahead` and down `sink`. */
function strengths(g: { ahead: number; sink: number }) {
  const speed2 = g.ahead ** 2 + g.sink ** 2,
    speed = Math.sqrt(speed2);
  // Steady, lift and drag together hold you up: (lift, drag) ∝ (cos, sin) of the glide's angle.
  return { lift: (gravity / speed2) * (g.ahead / speed), drag: (gravity / speed2) * (g.sink / speed) };
}

const risers = strengths(canopyRules.risers),
  trim = strengths(canopyRules.trim),
  braked = strengths(canopyRules.brakes);

/** The strengths for the toggles pulled `pull` (−1 risers … 1 brakes), blending between the three glides. */
function polar(pull: number) {
  const to = pull < 0 ? risers : braked,
    t = Math.abs(pull);
  return { lift: trim.lift + (to.lift - trim.lift) * t, drag: trim.drag + (to.drag - trim.drag) * t };
}

/** How far each side's trailing edge is pulled down, 0–1, for drawing. */
export function wingBrakes(wing: Wing) {
  const sym = Math.max(0, wing.pull);
  return { left: clamp(sym + Math.max(0, -wing.turn), 0, 1), right: clamp(sym + Math.max(0, wing.turn), 0, 1) };
}

/**
 * One step under a canopy `open` full (0–1), your velocity `velocity` and heading `yaw`, in air
 * moving at `air`. The toggles and bank follow the controls; lift, drag and gravity change the
 * velocity, and the wing turns to face the air it flies through. Returns the new velocity and
 * heading, and how hard the canopy pulled (m/s²).
 */
export function canopyStep(wing: Wing, open: number, velocity: V3, yaw: number, c: CanopyControls, air: V3, dt: number) {
  const r = canopyRules;
  wing.pull = approach(wing.pull, clamp(c.pull, -1, 1), r.pullRate * dt);
  wing.turn = approach(wing.turn, clamp(c.turn, -1, 1), r.pullRate * dt);
  const want = wing.turn * r.bank * (1 - r.flatTurn * Math.max(0, wing.pull));
  wing.bank += (want - wing.bank) * Math.min(1, dt / r.bankTime);
  const { lift, drag } = polar(clamp(wing.pull + Math.abs(wing.turn) * r.turnBrake, -1, 1));
  const through = velocity.sub(air);
  const speed = through.length();
  let pull = new V3();
  if (speed > 1e-6 && open > 0) {
    const dir = through.scale(1 / speed);
    // The span square to the flow; the lift square to both, up, rolled about the flow by the bank.
    const right = new V3(Math.cos(yaw), 0, -Math.sin(yaw));
    const across = right.sub(dir.scale(right.dot(dir)));
    const span = across.length() > 1e-3 ? across.normalize() : right;
    const up = span.cross(dir).normalize();
    const lifting = up.scale(Math.cos(wing.bank)).add(span.scale(Math.sin(wing.bank)));
    // Filling, it drags first and flies later.
    const q = speed * speed;
    pull = lifting.scale(lift * open ** 3 * q).add(dir.scale(-(drag * open + r.filling * open * (1 - open)) * q));
    const most = pull.length();
    if (most > r.shock) pull = pull.scale(r.shock / most);
  }
  const next = velocity.add(pull.add(new V3(0, -gravity, 0)).scale(dt));
  // You swing forward as the wing slows you, back as it speeds up.
  const forward = new V3(-Math.sin(yaw), 0, -Math.cos(yaw));
  const surge = clamp((-pull.dot(forward) / gravity) * r.swing, -r.swing, r.swing);
  wing.swing += (open * surge - wing.swing) * Math.min(1, r.swingRate * dt);
  // It faces into the air it flies through, once it flies and that air goes by.
  const hx = next.x - air.x,
    hz = next.z - air.z;
  const across = Math.hypot(hx, hz);
  let heading = yaw;
  if (across > 0.5 && open > 0.3) {
    const to = Math.atan2(-hx, -hz);
    const off = Math.atan2(Math.sin(to - yaw), Math.cos(to - yaw));
    heading = yaw + off * Math.min(1, r.vane * dt * (across / (across + 2)));
  }
  return { velocity: next, yaw: heading, accel: pull.length() };
}

/**
 * Touching down under a canopy `open` full, sinking `sink` and going `speed` over the ground,
 * m/s: what it hurts, whether you tumble, and whether it was a flare. Over a knockout's sink
 * the simulation knocks you out whatever this says.
 */
export function canopyLanding(t: { open: number; sink: number; speed: number }) {
  const r = canopyRules.landing;
  const full = t.open >= 1;
  const run = full ? r.run : r.bare;
  let hurt = 0;
  if (full && t.sink > r.soft) hurt += r.sinkHurt * (t.sink - r.soft) ** 2;
  if (t.speed > run) hurt += r.speedHurt * (t.speed - run) ** 2;
  const tumble = hurt > 0;
  return { hurt, tumble, flare: full && !tumble && t.sink < r.flare };
}
