// A helicopter: the MD 500. The pilot flies it as a helicopter: the collective sets the rotor's
// thrust, and the cyclic tilts the nose, and the thrust with it, to go forward or back. A flight
// computer keeps it upright, turns it to face the aim, stops it sliding sideways, and can hover
// it. Everything else (landing, crashing, bailing out, its skids on the ground) is the airplane's.
import type { PlaneSpec } from '../gameplay/vehicles';
import { V3, approach, clamp } from './math';
import { gravity } from './rigid-body';
import { Plane } from './plane';

const air = 1.225;
const degrees = Math.PI / 180;

export const heliRules = {
  /** Seconds for the rotor to spool up from still, and to run down. */
  spoolUp: 6,
  spoolDown: 12,
  /** Rotor thrust at full collective and full rotor speed, as a share of the weight. */
  maxThrust: 1.7,
  /**
   * Air through the rotor: thrust lost per m/s of climb (and gained per m/s of sink), and per
   * m/s of forward speed through a disc pitched toward it, as m/s² per m/s.
   */
  heave: 0.86,
  inflow: 0.12,
  /** Sideways speed with A or D held, m/s. */
  sidestep: 8,
  /** Near the ground the descent eases off to `flare` m/s plus `flareRate` per meter of height. */
  flare: 0.4,
  flareRate: 0.45,
  /** The steepest the cyclic tilts the nose down and up, radians. */
  maxTilt: 20 * degrees,
  backTilt: 15 * degrees,
  /** Near the ground the cyclic tilts at most `groundTilt` plus `groundTiltRate` per meter of height. */
  groundTilt: 4 * degrees,
  groundTiltRate: 3 * degrees,
  /** With the cyclic centered and slower than this (m/s), it eases out its drift, tilting up to `steadyTilt`. */
  steady: 6,
  steadyTilt: 6 * degrees,
  /** Fastest turn, rad/s. */
  turnRate: 1.2,
  /** Drag area forward and sideways (m²), and of the rotor disc falling through the air. */
  dragArea: 1.4,
  discArea: 6,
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
    const { body, controls, command } = this;
    const r = heliRules;
    // The engine: someone at the controls (or flying on empty) keeps the rotor turning.
    this.rotor = approach(this.rotor, controls.throttle > 0 ? 1 : 0, dt / (controls.throttle > 0 ? r.spoolUp : r.spoolDown));
    this.engine = this.rotor;
    this.rotorAngle = (this.rotorAngle + this.rotor * 8.2 * 2 * Math.PI * dt) % (2 * Math.PI * 1000);
    const v = body.velocity;
    // Drag on the airframe, and the rotor disc resisting a fall.
    const speed = v.length();
    if (speed > 0.01) body.applyForce(v.scale(-0.5 * air * r.dragArea * speed));
    body.applyForce(new V3(0, -0.5 * air * r.discArea * v.y * Math.abs(v.y), 0));
    const m = body.mass;
    const weight = m * gravity;
    const full = r.maxThrust * weight * this.rotor * this.rotor;
    const up = body.up;
    // Along the heading and across it, on the level.
    const yaw = body.yaw;
    const ahead = new V3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const right = new V3(Math.cos(yaw), 0, -Math.sin(yaw));
    const along = v.dot(ahead),
      across = v.dot(right);
    // Thrust lost to air flowing through the rotor: climbing, or flying into a disc pitched
    // down (and gained sinking, or flying into one pitched back).
    const flat = new V3(v.x, 0, v.z);
    const inflow = m * (r.heave * v.y + r.inflow * flat.dot(up));
    const { pitch, bank } = this.attitude;
    const drag = (u: number) => (0.5 * air * r.dragArea * u * Math.abs(u)) / m;
    // The cyclic, fore and aft: the pitch asked for, or with the autopilot hovering (or the
    // cyclic centered and slow), the tilt that brings it to a stop.
    const stop = clamp(-along * 0.45, -4, 4) + drag(along);
    let pitchTarget = clamp(command.pitch, -r.maxTilt, r.backTilt);
    if (command.hover !== undefined) pitchTarget = clamp(-Math.atan(stop / gravity), -r.maxTilt, r.backTilt);
    else if (command.pitch === 0) {
      const fade = clamp((r.steady - Math.abs(along)) / 2, 0, 1);
      pitchTarget = fade * clamp(-Math.atan(stop / gravity), -r.steadyTilt, r.steadyTilt);
    }
    // Near the ground, keep the blades clear of it.
    const near = r.groundTilt + Math.max(0, this.clearance) * r.groundTiltRate;
    pitchTarget = clamp(pitchTarget, -near, near);
    // The collective: the pilot's, or the autopilot's to hold its rate of climb.
    const tiltCos = Math.max(0.5, up.y);
    if (command.hover !== undefined && full > 0) {
      const lift = clamp((command.hover - v.y) * 1.6, -6, 7);
      command.collective = clamp(((m * (gravity + lift)) / tiltCos + inflow) / full, 0, 1);
    }
    let thrust = clamp(command.collective * full - inflow, 0, full);
    // Near the ground the descent eases off: the air cushions it.
    if (this.clearance < 10) {
      const sink = -(r.flare + Math.max(0, this.clearance) * r.flareRate);
      if (v.y < sink) thrust = Math.min(full, Math.max(thrust, (m * (gravity + clamp((sink - v.y) * 1.6, 0, 7))) / tiltCos));
    }
    // On the ground with less than a hover's thrust, the blades sit flat: it rests on its skids.
    if (this.onGround && command.collective * full <= weight * 1.0001) {
      body.applyForce(up.scale(Math.min(command.collective * full, 0.25 * weight)));
      return;
    }
    const rates = body.orientation.unrotate(body.angular);
    const inertia = body.inertia;
    // The cyclic, side to side: hold the sideways speed asked for (none, unless sidestepping),
    // banking into turns at speed as an airplane does.
    const wantAcross = clamp((command.side - across) * 0.8, -4, 4) + drag(across);
    const turning = rates.y;
    const coordinated = Math.atan((along * -turning) / gravity);
    const bankTarget = clamp(Math.atan(wantAcross / gravity) + clamp(coordinated, -0.5, 0.5), -r.maxTilt * 1.4, r.maxTilt * 1.4);
    const kp = 16,
      kd = 7;
    // Positive x turns the nose up; positive z rolls left (right wing up).
    const authority = this.rotor;
    body.applyLocalTorque(
      new V3(
        inertia.x * (kp * (pitchTarget - pitch) - kd * rates.x) * authority,
        0,
        inertia.z * (-kp * (bankTarget - bank) - kd * rates.z) * authority,
      ),
    );
    // The pedals: turn toward the heading.
    const off = Math.atan2(Math.sin(command.heading - yaw), Math.cos(command.heading - yaw));
    const turnTarget = clamp(off * 1.6, -r.turnRate, r.turnRate);
    body.applyLocalTorque(new V3(0, inertia.y * (turnTarget - rates.y) * 4 * authority, 0));
    body.applyForce(up.scale(thrust));
  }
}
