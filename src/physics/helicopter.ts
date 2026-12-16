// A helicopter: the MD 500. The pilot flies it as a helicopter: the collective sets the rotor's
// thrust, and the cyclic tilts the nose, and the thrust with it, to go forward or back. A flight
// computer keeps it upright, turns it to face the aim, stops it sliding sideways, and can hover
// it. Everything else (landing, crashing, bailing out, its skids on the ground) is the airplane's.
import type { PlaneSpec } from '../gameplay/vehicles';
import { V3, approach, clamp } from './math';
import { gravity } from './rigid-body';
import { Plane } from './plane';

const degrees = Math.PI / 180;

export const heliRules = {
  /** Seconds for the rotor to spool up from still, and to run down. */
  spoolUp: 6,
  spoolDown: 12,
  /** Rotor thrust at full collective and full rotor speed, as a share of the weight. */
  maxThrust: 1.7,
  /** Combined turbine and rotor lift lapse, exponents of the density ratio. */
  lapse: { md500: 1.4, apache: 1.17 },
  /** Translational lift recovers some of the loss in thin air between these speeds (m/s). */
  translation: { from: 4, full: 18, gain: 0.2 },
  /**
   * Air through the rotor: thrust lost per m/s of climb (and gained per m/s of sink), and per
   * m/s of forward speed through a disc pitched toward it, as m/s² per m/s.
   */
  heave: 0.86,
  inflow: 0.12,
  /**
   * The flare: thrust gained per m/s of air rushing up through a disc pitched back as it flies
   * forward (m/s² per m/s), far more than a disc pitched down loses. It holds the helicopter up
   * while it slows, even with the collective down.
   */
  flareLift: 0.6,
  /** Sideways speed with A or D held in a hover, m/s. */
  sidestep: 8,
  /**
   * Flying forward, A and D work the pedals instead: from `pedalsFrom` m/s they blend from
   * sidestepping into swinging the heading, fully by `pedalsFull`, at up to `pedalRate` rad/s,
   * and no faster than its path can follow at its steepest bank (`maxBank`), so it doesn't slide.
   */
  pedalsFrom: 10,
  pedalsFull: 20,
  pedalRate: 0.8,
  /** Near the ground the descent eases off to `flare` m/s plus `flareRate` per meter of height. */
  flare: 0.4,
  flareRate: 0.45,
  /** The steepest the cyclic tilts the nose down and up, radians. */
  maxTilt: 20 * degrees,
  backTilt: 15 * degrees,
  /**
   * Flying forward faster than `flareFrom` m/s, pulling the cyclic back tilts the nose further,
   * up to `flareTilt` at `flareFull` m/s and beyond, to flare to a stop. Flying tail-first, as
   * after turning around at speed, pushing it forward tilts the nose down as far.
   */
  flareTilt: 35 * degrees,
  flareFrom: 5,
  flareFull: 20,
  /** Near the ground the cyclic tilts at most `groundTilt` plus `groundTiltRate` per meter of height. */
  groundTilt: 4 * degrees,
  groundTiltRate: 3 * degrees,
  /** With the cyclic centered and slower than this (m/s), it eases out its drift, tilting up to `steadyTilt`. */
  steady: 6,
  steadyTilt: 6 * degrees,
  /**
   * Against a slide, the cyclic tilts the rotor sideways for up to `slideBrake` m/s², banking up
   * to `maxBank`: turned around at speed, it banks hard against the old motion to shed it.
   */
  slideBrake: 8,
  maxBank: 40 * degrees,
  /** Fastest turn, rad/s. */
  turnRate: 1.2,
  /**
   * Drag area head-on (m²), tail-first and broadside (the tail boom and fin against the air,
   * so it sheds a slide or a backward drift quickly), and of the rotor disc falling through
   * the air. These are the MD 500's, at `baseMass` kg; a heavier helicopter's grow with its
   * size, as mass^(2/3).
   */
  dragArea: 1.4,
  backArea: 10,
  sideArea: 12,
  discArea: 6,
  baseMass: 1100,
  /**
   * Flown Pro or Arcade (specs/59-flight-controls.md#helicopters-pro-and-arcade): Pro's cyclic at
   * full travel turns the nose up or down at `cyclicPitchRate` and rolls at `cyclicRollRate`, rad/s;
   * Arcade's tilts it as far as `arcadeTilt`.
   */
  cyclicPitchRate: 1.2,
  cyclicRollRate: 1.6,
  arcadeTilt: 60 * degrees,
  /**
   * The tail fin, Pro and Arcade: faster than `vaneFrom` m/s, fully from `vaneFull`, the nose turns
   * toward where it's going at `vane` rad/s for each radian it's off.
   */
  vane: 1.5,
  vaneFrom: 8,
  vaneFull: 30,
};

/**
 * What the pilot asks for: the collective (0 to 1), the nose-up pitch the cyclic holds
 * (radians; 0 is centered), m/s to the right, and a heading (yaw). With `hover` set, the
 * autopilot brings it to a stop and holds that rate of climb (m/s), moving the collective.
 */
export interface HeliCommand {
  collective: number;
  pitch: number;
  side: number;
  heading: number;
  hover?: number;
  /**
   * Flown Pro or Arcade, the cyclic and pedals themselves (-1…1; roll right, nose up and turn
   * right positive), in place of `pitch`, `side` and `heading`: Pro's `rate` cyclic turns it,
   * Arcade's `tilt` cyclic tilts it. The pedals turn it either way, the hover autopilot too.
   */
  cyclic?: { mode: 'rate' | 'tilt'; pitch: number; roll: number; pedals: number };
}

export class Helicopter extends Plane {
  /** Rotor speed, 0 (still) to 1 (flying speed). */
  rotor = 0;
  /** Turns of the rotor so far, for drawing it. */
  rotorAngle = 0;
  command: HeliCommand = { collective: 0, pitch: 0, side: 0, heading: 0 };

  constructor(spec: PlaneSpec) {
    super(spec);
    const r = spec.rotor!;
    // Hull points that touch the ground: the cabin's chin and belly, the tail boom's end and
    // fin, and the main rotor's blade tips all round.
    this.hull = [
      new V3(0, 0.75, -1.9),
      new V3(0, 0.55, 0.2),
      new V3(0, 1.2, r.tail.hub[2]),
      new V3(0, 0.95, r.tail.hub[2] - 0.2),
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
        const a = (k / 8) * 2 * Math.PI;
        return new V3(Math.cos(a) * r.radius, r.hub[1] - 0.12, r.hub[2] + Math.sin(a) * r.radius);
      }),
    ];
    // The cabin and tail boom stand in the way; the rotor disc only at its own height.
    this.circles = [
      { x: 0, z: -0.9, radius: 1.0 },
      { x: 0, z: 0.6, radius: 0.95 },
      { x: 0, z: 2.6, radius: 0.35, y0: 1.0, y1: 1.8 },
      { x: 0, z: 4.4, radius: 0.6, y0: 0.9, y1: 2.4 },
      ...[0, 1, 2, 3, 4, 5].map((k) => {
        const a = (k / 6) * 2 * Math.PI;
        return { x: Math.cos(a) * r.radius * 0.66, z: r.hub[2] + Math.sin(a) * r.radius * 0.66, radius: r.radius * 0.38, y0: r.hub[1] - 0.25, y1: r.hub[1] + 0.25 };
      }),
    ];
    this.bottom = 0.3;
    this.top = spec.height;
    this.strikeReason = 'Rotor strike';
  }

  /** Stays awake until the rotor has stopped turning. */
  protected override resting() {
    return super.resting() && this.rotor < 0.01;
  }

  override resetState() {
    super.resetState();
    this.rotor = 0;
    this.command = { collective: 0, pitch: 0, side: 0, heading: this.body.yaw };
  }

  /** Pitch (nose up positive) and bank (right wing down positive), radians. */
  get attitude() {
    const b = this.body;
    return { pitch: Math.asin(clamp(b.forward.y, -1, 1)), bank: -Math.asin(clamp(b.right.y, -1, 1)) };
  }

  protected override applyForces(dt: number) {
    if (this.crashed) return this.wreckForces();
    const { body, controls, command } = this;
    const r = heliRules;
    // The engine: someone at the controls (or flying on empty) keeps the rotor turning.
    this.rotor = approach(this.rotor, controls.throttle > 0 ? 1 : 0, dt / (controls.throttle > 0 ? r.spoolUp : r.spoolDown));
    this.engine = this.rotor;
    this.rotorAngle = (this.rotorAngle + this.rotor * 8.2 * 2 * Math.PI * dt) % (2 * Math.PI * 1000);
    // Hold position and vertical speed over the ground. The rotor and fuselage
    // respond to motion relative to the air, including a headwind in a hover.
    const ground = body.velocity;
    const v = ground.sub(this.air);
    const m = body.mass;
    const weight = m * gravity;
    const sigma = this.densityRatio;
    const exponent = this.spec.style === 'apache' ? r.lapse.apache : r.lapse.md500;
    const t = r.translation;
    const blend = clamp((Math.hypot(v.x, v.z) - t.from) / (t.full - t.from), 0, 1);
    const translation = 1 + t.gain * (1 - sigma) * blend * blend * (3 - 2 * blend);
    const full = r.maxThrust * weight * this.rotor ** 2 * sigma ** exponent * translation;
    const up = body.up;
    // Along the heading and across it, on the level.
    const yaw = body.yaw;
    const ahead = new V3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const right = new V3(Math.cos(yaw), 0, -Math.sin(yaw));
    const along = ground.dot(ahead),
      across = ground.dot(right);
    const airAlong = v.dot(ahead),
      airAcross = v.dot(right);
    // Drag on the airframe, far more side-on than head-on, and the rotor disc resisting a fall.
    const size = (m / r.baseMass) ** (2 / 3);
    const scale = 0.5 * this.airDensity * size;
    const drag = scale * v.length();
    const foreDrag = drag * (airAlong >= 0 ? r.dragArea : r.backArea) * airAlong;
    const sideDrag = drag * r.sideArea * airAcross;
    const verticalDrag = (drag * r.dragArea + scale * r.discArea * Math.abs(v.y)) * v.y;
    body.applyForce(ahead.scale(-foreDrag).addScaled(right, -sideDrag).addScaled(V3.up, -verticalDrag));
    // Thrust lost to air flowing through the rotor: climbing, or flying into a disc pitched
    // down. Sinking, or flying into a disc pitched back (the flare), gains it.
    const flat = new V3(v.x, 0, v.z);
    const through = flat.dot(up);
    const inflow = m * (r.heave * v.y + (through > 0 ? r.inflow : r.flareLift) * through);
    const { pitch, bank } = this.attitude;
    // The cyclic, fore and aft: the pitch asked for, or with the autopilot hovering (or the
    // cyclic centered and slow), the tilt that brings it to a stop. Pulled back at speed, it
    // tilts further, to flare.
    const stop = clamp(-along * 0.45, -4, 4) + foreDrag / m;
    const flaring = (u: number) => clamp((u - r.flareFrom) / (r.flareFull - r.flareFrom), 0, 1);
    const back = r.backTilt + (r.flareTilt - r.backTilt) * flaring(airAlong);
    const forward = r.maxTilt + (r.flareTilt - r.maxTilt) * flaring(-airAlong);
    // Pro's or Arcade's cyclic, unless the hover autopilot has it.
    const cyclic = command.hover === undefined ? command.cyclic : undefined;
    const tilting = cyclic?.mode === 'tilt';
    const centered = tilting ? cyclic.pitch === 0 && cyclic.roll === 0 : command.pitch === 0;
    let pitchTarget = tilting
      ? clamp(cyclic.pitch, -1, 1) * r.arcadeTilt
      : command.pitch > 0
        ? (Math.min(command.pitch, r.backTilt) / r.backTilt) * back
        : (Math.max(command.pitch, -r.maxTilt) / r.maxTilt) * forward;
    if (command.hover !== undefined) pitchTarget = clamp(-Math.atan(stop / gravity), -r.maxTilt, r.backTilt);
    else if (centered) {
      const fade = clamp((r.steady - Math.abs(along)) / 2, 0, 1);
      pitchTarget = fade * clamp(-Math.atan(stop / gravity), -r.steadyTilt, r.steadyTilt);
    }
    // Near the ground, keep the blades clear of it (not flying Pro: nothing does that for you).
    const near = r.groundTilt + Math.max(0, this.clearance) * r.groundTiltRate;
    pitchTarget = clamp(pitchTarget, -near, near);
    // The collective: the pilot's, or the autopilot's to hold its rate of climb.
    const tiltCos = Math.max(0.5, up.y);
    if (command.hover !== undefined && full > 0) {
      const lift = clamp((command.hover - ground.y) * 1.6, -6, 7);
      command.collective = clamp(((m * (gravity + lift) + verticalDrag) / tiltCos + inflow) / full, 0, 1);
    }
    let thrust = clamp(command.collective * full - inflow, 0, full);
    // Near the ground the descent eases off: the air cushions it.
    if (this.clearance < 10) {
      const sink = -(r.flare + Math.max(0, this.clearance) * r.flareRate);
      if (ground.y < sink) thrust = Math.min(full, Math.max(thrust, (m * (gravity + clamp((sink - ground.y) * 1.6, 0, 7))) / tiltCos));
    }
    // On the ground with less than a hover's thrust, the blades sit flat: it rests on its skids.
    if (this.onGround && command.collective * full <= weight * 1.0001) {
      body.applyForce(up.scale(Math.min(command.collective * full, 0.25 * weight)));
      return;
    }
    const rates = body.orientation.unrotate(body.angular);
    const inertia = body.inertia;
    // The cyclic, side to side: hold the sideways speed asked for (none, unless sidestepping),
    // banking into turns at speed as an airplane does. Sidestepping, it makes up for the drag;
    // stopping a slide, it lets the drag help.
    const holding = command.hover !== undefined || (command.side !== 0 && Math.sign(command.side) === Math.sign(across));
    const wantAcross = clamp((command.side - across) * 0.8, -r.slideBrake, r.slideBrake) + (holding ? sideDrag / m : 0);
    const turning = rates.y;
    const coordinated = Math.atan((along * -turning) / gravity);
    let bankTarget = clamp(Math.atan(wantAcross / gravity) + clamp(coordinated, -0.5, 0.5), -r.maxBank, r.maxBank);
    if (tilting) {
      // Arcade's cyclic over: that bank, kept clear of the ground as the pitch is. Centered, level,
      // easing out a slow sideways drift as the pitch eases out one ahead.
      const fade = clamp((r.steady - Math.abs(across)) / 2, 0, 1);
      bankTarget = cyclic.roll !== 0 ? clamp(cyclic.roll, -1, 1) * r.arcadeTilt : fade * clamp(Math.atan(wantAcross / gravity), -r.steadyTilt, r.steadyTilt);
      bankTarget = clamp(bankTarget, -near, near);
    }
    const kp = 16,
      kd = 7;
    // Positive x turns the nose up; positive z rolls left (right wing up).
    const authority = this.rotor;
    if (cyclic?.mode === 'rate') {
      // Pro: the cyclic turns it as far as it's moved, and centered holds it as it is. No limits.
      const kr = 16;
      body.applyLocalTorque(
        new V3(
          inertia.x * kr * (clamp(cyclic.pitch, -1, 1) * r.cyclicPitchRate - rates.x) * authority,
          0,
          inertia.z * kr * (-clamp(cyclic.roll, -1, 1) * r.cyclicRollRate - rates.z) * authority,
        ),
      );
    } else
      body.applyLocalTorque(
        new V3(
          inertia.x * (kp * (pitchTarget - pitch) - kd * rates.x) * authority,
          0,
          inertia.z * (-kp * (bankTarget - bank) - kd * rates.z) * authority,
        ),
      );
    let turnTarget: number;
    if (command.cyclic) {
      // Pro and Arcade: the pedals turn it, and at speed the tail fin turns the nose toward
      // where it's going; in Arcade it also turns as it banks, as an airplane does.
      const flat = Math.hypot(airAlong, airAcross);
      const vane = -r.vane * Math.atan2(airAcross, airAlong) * clamp((flat - r.vaneFrom) / (r.vaneFull - r.vaneFrom), 0, 1);
      const banked = tilting ? (-gravity * Math.tan(clamp(bank, -1.3, 1.3)) / Math.max(along, 10)) * clamp((along - 10) / 10, 0, 1) : 0;
      turnTarget = clamp(-clamp(command.cyclic.pedals, -1, 1) * r.turnRate + vane + banked, -r.turnRate, r.turnRate);
    } else {
      // The pedals: turn toward the heading.
      const off = Math.atan2(Math.sin(command.heading - yaw), Math.cos(command.heading - yaw));
      turnTarget = clamp(off * 1.6, -r.turnRate, r.turnRate);
    }
    body.applyLocalTorque(new V3(0, inertia.y * (turnTarget - rates.y) * 4 * authority, 0));
    body.applyForce(up.scale(thrust));
  }
}
