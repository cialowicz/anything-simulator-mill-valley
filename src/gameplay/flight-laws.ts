// Control laws (specs/59-flight-controls.md#the-layers): what the pilot is doing, whatever the
// device, turned into an aircraft's command, one law for each way of flying. The laws keep no
// state; the simulation remembers the yoke, the trim and the aim and hands them in.
import { axisOf, held, type KeysDown } from '../controls/bindings';
import { touchRules, type StickPush } from '../controls/touch-layout';
import { V3, clamp, degrees } from '../physics/math';
import { mouseAim, type Plane, type PlaneControls } from '../physics/plane';
import { heliRules, type HeliCommand, type Helicopter } from '../physics/helicopter';
import { armorRules, bankOf, boostYokeRules, type BoostYoke } from './armor';
import { gravity } from '../physics/rigid-body';

/** What the pilot is doing this step. */
export interface PilotInput {
  /** The throttle or collective keys, -1…1: up held is 1. */
  power: number;
  /** Each of them held, whatever the other. */
  powerKeys: { up: boolean; down: boolean };
  /**
   * The pedals, -1…1 (right positive): how far the touch throttle lever is pushed sideways while
   * a finger is on it (Pro and Arcade on touch), else the touch stick's sideways push, else A and D.
   */
  pedals: number;
  /** The touch stick's push while a finger is on it. */
  stick: StickPush | null;
  /** ↓ or ↑ held, -1…1: 1 asks for full nose up, with Pull back to climb's swap applied. */
  nose: number;
  brake: boolean;
  hover: boolean;
  /** Centering the yoke. */
  center: boolean;
  /** Looking around instead of flying. */
  looking: boolean;
  /** The mouse yoke's deflection (-1…1, roll right and nose up) and the pitch trim. */
  yoke: { roll: number; pitch: number; trim: number };
}

/** The touch throttle lever (Pro and Arcade on touch): -1 full brakes … 0 idle … 1 full power, and its sideways push. */
export interface Lever {
  power: number;
  rudder: number;
}

/** Reads the pilot's input from the keys held, the touch stick or lever, and the yoke and trim. */
export function readPilot(at: { keys: KeysDown; stick: StickPush | null; yoke: PilotInput['yoke']; pullToClimb: boolean; lever?: Lever | null }): PilotInput {
  const { keys, stick } = at;
  return {
    power: axisOf(keys, 'throttleUp', 'throttleDown'),
    powerKeys: { up: held(keys, 'throttleUp'), down: held(keys, 'throttleDown') },
    pedals: at.lever?.rudder || stick?.x || axisOf(keys, 'pedalRight', 'pedalLeft'),
    stick,
    nose: axisOf(keys, 'pull', 'push') * (at.pullToClimb ? 1 : -1),
    brake: held(keys, 'brake'),
    hover: held(keys, 'hover'),
    center: held(keys, 'center'),
    looking: held(keys, 'look'),
    yoke: at.yoke,
  };
}

/**
 * The touch throttle lever (Pro and Arcade on touch, specs/59-flight-controls.md#steps): above
 * idle it's the throttle; below, the wheel brakes, on the ground.
 */
export function leverLaw(power: number, onGround: boolean) {
  const p = clamp(power, -1, 1);
  return { throttle: Math.max(0, p), brake: onGround ? Math.max(0, -p) : 0 };
}

/** The throttle: the power keys move it `rate` of its range a second, and it holds where it's left. */
export const throttleLaw = (current: number, input: PilotInput, dt: number, rate = 0.5) => clamp(current + input.power * rate * dt, 0, 1);

/**
 * The pitch input for a yoke position (-1 to 1) and the trim: the trim sets where the yoke's
 * center sits, and its travel spans from there to the stops, so full back is full back however
 * it's trimmed (specs/05-flight.md#yoke-the-default-with-a-mouse).
 */
export function yokeToPitch(yoke: number, trim: number) {
  const y = clamp(yoke, -1, 1);
  return trim + y * (y >= 0 ? 1 - trim : 1 + trim);
}

type Surfaces = Pick<PlaneControls, 'pitch' | 'roll' | 'yaw' | 'steer'>;

/**
 * Flying by the yoke: the yoke and the trim move the elevator and ailerons directly, the pedals
 * are the rudder (and the nose wheel on the ground), and ↓/↑ pull or push fully.
 */
export function yokeLaw(input: PilotInput, onGround: boolean): Surfaces {
  return {
    pitch: input.nose || yokeToPitch(input.yoke.pitch, input.yoke.trim),
    roll: input.yoke.roll,
    yaw: input.pedals,
    steer: onGround ? input.pedals : 0,
  };
}

/**
 * Arcade (specs/59-flight-controls.md#steps): the yoke flies like a fly-by-wire airliner's. Let
 * go, it holds the flight path and the bank (trimming for both by itself, and pulling for a turn);
 * pulled, the path climbs or dives steadily; rolled, it banks, never past `maxBank`; the rudder
 * keeps every turn coordinated; and however hard it's pulled, the wing never stalls.
 */
export const arcadeRules = {
  /** How fast a full pull or push turns the flight path, rad/s. */
  pathRate: 0.35,
  /** How far the held path may run ahead of the real one, rad: no winding up. */
  pathLead: 0.12,
  /** The steepest climb or dive it holds, rad. */
  maxPath: 1.0,
  /** How fast the path closes on the held one, per second. */
  pathGain: 1.2,
  /** The steepest bank. */
  maxBank: 67 * degrees,
  /** The aileron for each radian of bank off the held one, and the roll it's let go at. */
  bankGain: 2.5,
  /** How far ahead it looks along the roll, s: it eases off the stops before reaching them, and damps the hold. */
  bankLead: 0.35,
  deadZone: 0.05,
  /** The rudder for a radian of sideslip, and how fast the trim for a lasting one builds. */
  slipGain: 7,
  slipBuild: 10,
  /** How far below the stall it keeps the wing. */
  stallMargin: 2 * degrees,
};

/** What the arcade law remembers between steps: the path and bank it holds, and the rudder's trim. */
export interface ArcadeHold {
  path: number | null;
  bank: number | null;
  slip: number;
  /** The bank last step, for how fast it's rolling. */
  last: number | null;
}

export const freshHold = (): ArcadeHold => ({ path: null, bank: null, slip: 0, last: null });

export function arcadeLaw(plane: Plane, input: PilotInput, hold: ArcadeHold, dt: number): { controls: Surfaces; hold: ArcadeHold } {
  if (plane.onGround) return { controls: yokeLaw(input, true), hold: freshHold() };
  const r = arcadeRules;
  const b = plane.body;
  const v = b.velocity.sub(plane.air);
  const speed = Math.max(v.length(), 1);
  const gamma = Math.asin(clamp(v.y / speed, -1, 1));
  const bank = -Math.asin(clamp(b.right.y, -1, 1));
  // Pitch: the pull turns the held path; the wing is trimmed for the lift that flies it, banked.
  const pull = clamp(input.nose || input.yoke.pitch, -1, 1);
  let path = hold.path ?? gamma;
  path = clamp(path + pull * r.pathRate * dt, gamma - r.pathLead, gamma + r.pathLead);
  path = clamp(path, -r.maxPath, r.maxPath);
  const turning = speed * r.pathGain * (path - gamma);
  const lift = (plane.spec.mass * (gravity * Math.cos(gamma) + turning)) / Math.max(0.3, Math.cos(bank));
  const q = 0.5 * 1.225 * speed * speed;
  const alpha = Math.min(plane.angleFor(lift / (q * plane.spec.wingArea)), plane.criticalAngle - r.stallMargin);
  const pitch = plane.pitchFor(alpha);
  // Roll: the yoke rolls it; let go, it holds the bank it was left at, up to the limit.
  const stick = clamp(input.yoke.roll, -1, 1);
  const rate = hold.last === null ? 0 : (bank - hold.last) / dt;
  const ahead = bank + rate * r.bankLead;
  let held = hold.bank;
  let roll: number;
  if (Math.abs(stick) > r.deadZone) {
    held = null;
    roll = stick;
    // Held over toward the limit, it eases off to stop there.
    const limit = Math.sign(stick) * r.maxBank;
    if (Math.abs(ahead) > r.maxBank && Math.sign(ahead) === Math.sign(stick)) roll = clamp(r.bankGain * (limit - ahead), -1, 1);
  } else {
    held = clamp(held ?? bank, -r.maxBank, r.maxBank);
    roll = clamp(r.bankGain * (held - ahead), -1, 1);
  }
  // The rudder: into the slip, and a trim that builds while it lasts.
  const local = b.orientation.unrotate(v);
  const beta = Math.atan2(local.x, -local.z);
  const slip = clamp(hold.slip + r.slipBuild * beta * dt, -0.6, 0.6);
  const yaw = clamp(r.slipGain * beta + slip + input.pedals, -1, 1);
  return { controls: { pitch, roll, yaw, steer: 0 }, hold: { path, bank: held, slip, last: bank } };
}

/**
 * Flying by mouse aim: the autopilot flies toward `aim`. The pedals steer and yaw on the ground,
 * turning the aim with the nose, and yaw into a skid in the air, the aim following the flight
 * path; ↓/↑ override the pitch. `aimYaw` is the aim's new heading, when it moves.
 */
export function aimLaw(plane: Plane, aim: V3, input: PilotInput): { controls: Surfaces; aimYaw?: number } {
  const controls = mouseAim(plane, aim);
  const side = input.pedals;
  let aimYaw: number | undefined;
  if (side) {
    if (plane.onGround) {
      // The nose wheel and the rudder, which takes over as it bites on the take-off roll, and the
      // aim follows the nose, so the autopilot neither steers against the turn nor swings back
      // to the old heading once you let go.
      controls.steer = side;
      controls.yaw = side;
      aimYaw = plane.body.yaw;
    } else {
      // The rudder: yaw the nose into a skid; the aim circle follows the flight path, so the
      // autopilot neither fights the rudder nor rolls over chasing the nose once you let go.
      // A touch stick held for the throttle a little off straight up (short of where it would
      // press A or D) only skids a little, and leaves the heading the look drag set.
      controls.yaw = side;
      const v = plane.body.velocity;
      const stick = input.stick;
      const meant = !stick || Math.abs(stick.side ?? stick.x) >= touchRules.diagonal;
      if (meant && Math.hypot(v.x, v.z) > 5) aimYaw = Math.atan2(-v.x, -v.z);
    }
  }
  if (input.nose) controls.pitch = input.nose;
  return { controls, aimYaw };
}

/**
 * The hang glider (specs/43-flight-challenges.md#the-hang-glider), over the yoke's or the aim's
 * controls (`flown`): no engine and no rudder. On your feet, W runs while it's held, the pedals
 * turn you, and S or Space stops you; standing, you hold your ground.
 */
export function gliderLaw(flown: PlaneControls, input: PilotInput, onGround: boolean, speed: number): PlaneControls {
  const { up, down } = input.powerKeys;
  const standing = onGround && !up && Math.abs(speed) < 3;
  return { ...flown, throttle: up ? 1 : 0, yaw: 0, steer: onGround ? input.pedals : 0, brake: down || input.brake || standing ? 1 : 0 };
}

/** The helicopter's look: within `dead` of level the cyclic is centered, and `full` past that is the full tilt. */
export const heliAim = { dead: 2 * degrees, full: 25 * degrees };

/**
 * The helicopter (specs/05-flight.md#the-helicopter): the power keys move the collective, which
 * holds its setting. Looking down pitches the nose down to fly forward and looking up pitches it
 * back (or ↑/↓). It turns to face the aim's heading; the pedals sidestep in a hover and, flying
 * forward, swing that heading as the mouse does. Hover asks the autopilot to stop, in the air.
 * `look` is the aim's heading and pitch; `aimYaw` is its heading after the pedals.
 */
export function heliLaw(heli: Helicopter, input: PilotInput, look: { yaw: number; pitch: number }, dt: number): { command: HeliCommand; aimYaw: number } {
  const r = heliRules;
  const collective = clamp(heli.command.collective + input.power * 0.4 * dt, 0, 1);
  const tilt = clamp((Math.abs(look.pitch) - heliAim.dead) / (heliAim.full - heliAim.dead), 0, 1);
  let pitch = Math.sign(look.pitch) * tilt * (look.pitch > 0 ? r.backTilt : r.maxTilt);
  if (input.nose) pitch = input.nose > 0 ? r.backTilt : -r.maxTilt;
  const side = input.pedals;
  const v = heli.body.velocity;
  const f = heli.body.forward;
  const along = (v.x * f.x + v.z * f.z) / Math.max(Math.hypot(f.x, f.z), 1e-6);
  const pedals = clamp((along - r.pedalsFrom) / (r.pedalsFull - r.pedalsFrom), 0, 1);
  const rate = Math.min(r.pedalRate, (gravity * Math.tan(r.maxBank)) / Math.max(along, 1));
  const aimYaw = look.yaw - side * pedals * rate * dt;
  return {
    command: {
      collective,
      pitch,
      side: side * (1 - pedals) * r.sidestep,
      heading: aimYaw,
      // The hover autopilot, once off the ground.
      hover: input.hover && heli.airborne ? 0 : undefined,
    },
    aimYaw,
  };
}

/**
 * Helicopters flown Pro or Arcade (specs/59-flight-controls.md#helicopters-pro-and-arcade): the yoke
 * is the cyclic (↓/↑ pulling or pushing it fully), the pedals turn it, and W/S move the collective,
 * which holds its setting, or on touch the lever sets it above idle (`lever`, -1…1). Pro's cyclic
 * turns it; Arcade's tilts it. Space asks the hover autopilot, in the air.
 */
export function heliYokeLaw(heli: Helicopter, input: PilotInput, mode: 'pro' | 'arcade', dt: number, lever?: number | null): HeliCommand {
  const collective = lever !== undefined && lever !== null ? clamp(lever, 0, 1) : clamp(heli.command.collective + input.power * 0.4 * dt, 0, 1);
  return {
    collective,
    pitch: 0,
    side: 0,
    heading: heli.body.yaw,
    hover: input.hover && heli.airborne ? 0 : undefined,
    cyclic: { mode: mode === 'pro' ? 'rate' : 'tilt', pitch: clamp(input.nose || input.yoke.pitch, -1, 1), roll: clamp(input.yoke.roll, -1, 1), pedals: clamp(input.pedals, -1, 1) },
  };
}

/** What Arcade's boost holds: the bank and the path's climb, once let go. */
export type BoostHold = { bank: number | null; path: number | null } | null;

/**
 * Steelsuit's boost by the yoke (specs/59-flight-controls.md#steelsuits-boost): Pro's yoke rolls
 * him and sets his pull (1 g centered); Arcade's rolls him to a bank it holds, never past 67°, and
 * climbs or dives a path it holds, pulling what the bank needs. A/D are a light rudder.
 */
export function boostLaw(s: BoostYoke, input: PilotInput, mode: 'pro' | 'arcade', hold: BoostHold, dt: number): { command: { roll: number; pull: number; yaw: number }; hold: BoostHold } {
  const r = boostYokeRules;
  const yaw = -clamp(input.pedals, -1, 1) * r.pedalRate;
  const stick = clamp(input.yoke.roll, -1, 1);
  const pitch = clamp(input.nose || input.yoke.pitch, -1, 1);
  if (mode === 'pro') return { command: { roll: stick * r.rollRate, pull: pitch >= 0 ? 1 + pitch * (r.maxPull - 1) : 1 + pitch * (1 - r.minPull), yaw }, hold: null };
  const bank = bankOf(s);
  const gamma = Math.asin(clamp(s.path.y, -1, 1));
  // Roll: the yoke rolls him; let go, he holds the bank he's at, up to the limit.
  let heldBank = hold?.bank ?? null;
  let roll: number;
  if (Math.abs(stick) > arcadeRules.deadZone) {
    heldBank = null;
    roll = stick * r.rollRate;
    if (Math.abs(bank) >= r.arcadeBank && Math.sign(stick) === Math.sign(bank)) roll = 3 * (Math.sign(bank) * r.arcadeBank - bank);
  } else {
    heldBank = clamp(heldBank ?? bank, -r.arcadeBank, r.arcadeBank);
    roll = clamp(3 * (heldBank - bank), -r.rollRate, r.rollRate);
  }
  // Pitch: the yoke turns the path he holds; the pull flies it, as much as the bank needs.
  let path = hold?.path ?? gamma;
  path = clamp(path + pitch * r.pathRate * dt, gamma - 0.12, gamma + 0.12);
  path = clamp(path, -r.maxPath, r.maxPath);
  const pull = clamp((Math.cos(gamma) + (armorRules.boost * 2.5 * (path - gamma)) / gravity) / Math.max(0.35, Math.cos(bank)), r.minPull, r.maxPull);
  return { command: { roll, pull, yaw }, hold: { bank: heldBank, path } };
}
