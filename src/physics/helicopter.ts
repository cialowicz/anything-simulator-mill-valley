// A helicopter: the MD 500. It flies on its rotor's thrust, tilted by the cyclic and set by the
// collective, through a flight controller that holds what you ask for: a speed along the
// heading, a sideways speed, a rate of climb, and a heading to turn to. Everything else
// (landing, crashing, bailing out, its skids on the ground) is the airplane's.
import type { PlaneSpec } from '../gameplay/vehicles';
import { V3, approach, clamp } from './math';
import { gravity } from './rigid-body';
import { Plane } from './plane';

const air = 1.225;

export const heliRules = {
  /** Seconds for the rotor to spool up from still, and to run down. */
  spoolUp: 6,
  spoolDown: 12,
  /** Rotor thrust at full speed, as a share of the weight. */
  maxThrust: 1.7,
  /** The speed W/S set at full, m/s (about 135 mph), and backward at most. */
  cruise: 60,
  backward: 8,
  /** Sideways speed with A or D held, m/s. */
  sidestep: 8,
  /** Fastest climb and descent asked for, m/s. */
  climb: 8,
  descend: 6,
  /** Near the ground the descent eases off to `flare` m/s plus `flareRate` per meter of height. */
  flare: 0.4,
  flareRate: 0.45,
  /** The steepest the cyclic tilts the helicopter, radians. */
  maxTilt: 25 * (Math.PI / 180),
  /** Fastest turn, rad/s. */
  turnRate: 1.2,
  /** Drag area forward and sideways (m²), and of the rotor disc falling through the air. */
  dragArea: 1.4,
  discArea: 6,
};

/** What the pilot asks for: m/s along the heading and to the right, m/s up, and a heading (yaw). */
export interface HeliCommand {
  speed: number;
  side: number;
  climb: number;
  heading: number;
}

export class Helicopter extends Plane {
  /** Rotor speed, 0 (still) to 1 (flying speed). */
  rotor = 0;
  /** Turns of the rotor so far, for drawing it. */
  rotorAngle = 0;
  command: HeliCommand = { speed: 0, side: 0, climb: 0, heading: 0 };
  /** The cruise speed W and S set, as a share of `heliRules.cruise` (negative: backward). */
  setting = 0;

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
  protected resting() {
    return super.resting() && this.rotor < 0.01;
  }

  resetState() {
    super.resetState();
    this.rotor = 0;
    this.setting = 0;
    this.command = { speed: 0, side: 0, climb: 0, heading: this.body.yaw };
  }

  /** Pitch (nose up positive) and bank (right wing down positive), radians. */
  get attitude() {
    const b = this.body;
    return { pitch: Math.asin(clamp(b.forward.y, -1, 1)), bank: -Math.asin(clamp(b.right.y, -1, 1)) };
  }

  protected applyForces(dt: number) {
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
    const available = r.maxThrust * weight * this.rotor * this.rotor;
    // On the ground with nothing asking it up, the blades sit flat: it rests on its skids.
    const resting = this.onGround && command.climb <= 0.05;
    const rates = body.orientation.unrotate(body.angular);
    const inertia = body.inertia;
    if (resting) {
      body.applyForce(body.up.scale(Math.min(available, 0.25 * weight)));
      return;
    }
    // Along the heading and across it, on the level.
    const yaw = body.yaw;
    const ahead = new V3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const right = new V3(Math.cos(yaw), 0, -Math.sin(yaw));
    const along = v.dot(ahead),
      across = v.dot(right);
    // The cyclic: tilt toward the acceleration wanted, plus what holds the speed against drag.
    const drag = (u: number) => (0.5 * air * r.dragArea * u * Math.abs(u)) / m;
    const wantAlong = clamp((command.speed - along) * 0.45, -4, 4) + drag(along);
    const wantAcross = clamp((command.side - across) * 0.8, -4, 4) + drag(across);
    // Turning at speed, bank into the turn as an airplane does.
    const turning = rates.y;
    const coordinated = Math.atan((along * -turning) / gravity);
    const pitchTarget = clamp(-Math.atan(wantAlong / gravity), -r.maxTilt, r.maxTilt);
    const bankTarget = clamp(Math.atan(wantAcross / gravity) + clamp(coordinated, -0.5, 0.5), -r.maxTilt * 1.2, r.maxTilt * 1.2);
    const { pitch, bank } = this.attitude;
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
    // The collective: hold the rate of climb, easing a descent near the ground.
    let climb = clamp(command.climb, -r.descend, r.climb);
    if (this.clearance < 10) climb = Math.max(climb, -(r.flare + Math.max(0, this.clearance) * r.flareRate));
    const lift = clamp((climb - v.y) * 1.6, -6, 7);
    const tiltCos = Math.max(0.5, body.up.y);
    body.applyForce(body.up.scale(clamp((m * (gravity + lift)) / tiltCos, 0, available)));
  }
}
