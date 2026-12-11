// Control laws (specs/59-flight-controls.md#the-layers): what the pilot is doing, whatever the
// device, turned into an aircraft's command, one law for each way of flying. The laws keep no
// state; the simulation remembers the yoke, the trim and the aim and hands them in.
import { axisOf, held, type KeysDown } from '../controls/bindings';
import { touchRules, type StickPush } from '../controls/touch-layout';
import { V3, clamp, degrees } from '../physics/math';
import { mouseAim, type Plane, type PlaneControls } from '../physics/plane';
import { heliRules, type HeliCommand, type Helicopter } from '../physics/helicopter';
import { gravity } from '../physics/rigid-body';

/** What the pilot is doing this step. */
export interface PilotInput {
  /** The throttle or collective keys, -1…1: up held is 1. */
  power: number;
  /** Each of them held, whatever the other. */
  powerKeys: { up: boolean; down: boolean };
  /** The pedals, -1…1 (right positive): how far the touch stick is pushed sideways while a finger is on it, else A and D. */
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

/** Reads the pilot's input from the keys held, the touch stick, and the yoke and trim. */
export function readPilot(at: { keys: KeysDown; stick: StickPush | null; yoke: PilotInput['yoke']; pullToClimb: boolean }): PilotInput {
  const { keys, stick } = at;
  return {
    power: axisOf(keys, 'throttleUp', 'throttleDown'),
    powerKeys: { up: held(keys, 'throttleUp'), down: held(keys, 'throttleDown') },
    pedals: stick?.x || axisOf(keys, 'pedalRight', 'pedalLeft'),
    stick,
    nose: axisOf(keys, 'pull', 'push') * (at.pullToClimb ? 1 : -1),
    brake: held(keys, 'brake'),
    hover: held(keys, 'hover'),
    center: held(keys, 'center'),
    looking: held(keys, 'look'),
    yoke: at.yoke,
  };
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
