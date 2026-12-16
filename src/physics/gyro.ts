// A gyrocopter (specs/43-flight-challenges.md#the-gyrocopter): it flies like an airplane, but
// its wing is a free rotor that air flowing up through it keeps turning. The rotor lifts with
// the square of how fast it turns, never stalls (past its best angle it only drags more), and
// has to be spun up before takeoff: the pre-rotator gets it to 60% on the ground, and the
// airflow as you roll does the rest.
import type { PlaneSpec } from '../gameplay/vehicles';
import { V3, approach, clamp } from './math';
import { Plane } from './plane';

export const gyroRules = {
  /** The pre-rotator spins the rotor up to this share of its flying speed, in `prerotateTime` s from still. */
  prerotate: 0.6,
  prerotateTime: 5,
  /** Rolling, the airflow spins it to full speed by this indicated airspeed, m/s. */
  spinSpeed: 14,
  /** How fast the airflow spins it up, share of full speed per second. */
  spinRate: 0.4,
  /** In the air it autorotates at full speed above this indicated airspeed (including sink), m/s. */
  autorotate: 5,
  /** Spinning down without airflow or the pre-rotator, share per second. */
  coast: 0.05,
};

export class Gyro extends Plane {
  /** Rotor speed, 0 (still) to 1 (flying speed). */
  rotor = 0;

  constructor(spec: PlaneSpec) {
    super(spec);
    const g = spec.gyro!;
    const [, hy, hz] = g.hub;
    const tail = g.tail;
    // Hull points that touch the ground: the pod's chin and belly, the tail boom's end and the
    // fin, and the rotor's blade tips all round.
    this.hull = [
      new V3(0, 0.55, -1.75),
      new V3(0, 0.35, -0.5),
      // The boom rises to the tail, so it clears the runway with the nose up for takeoff.
      new V3(0, 0.75, tail - 0.1),
      new V3(0, 0.85, tail + 0.2),
      new V3(0, spec.height - 0.6, tail + 0.25),
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
        const a = (k / 8) * 2 * Math.PI;
        return new V3(Math.cos(a) * g.radius, hy - 0.1, hz + Math.sin(a) * g.radius);
      }),
    ];
    // The pod, the engine and the tail stand in the way; the rotor disc only at its own height.
    this.circles = [
      { x: 0, z: -1.0, radius: 0.6 },
      { x: 0, z: 0.2, radius: 0.75 },
      { x: 0, z: 1.6, radius: 0.85, y0: 0.4, y1: 2.3 },
      { x: 0, z: tail, radius: 0.5, y0: 0.7, y1: spec.height - 0.4 },
      ...[0, 1, 2, 3, 4, 5].map((k) => {
        const a = (k / 6) * 2 * Math.PI;
        return { x: Math.cos(a) * g.radius * 0.66, z: hz + Math.sin(a) * g.radius * 0.66, radius: g.radius * 0.38, y0: hy - 0.25, y1: hy + 0.25 };
      }),
    ];
    this.bottom = 0.3;
    this.top = spec.height;
    this.strikeReason = 'Rotor strike';
  }

  /** Lift coefficient: a rotor's lift holds at its most past the critical angle instead of falling away. */
  override liftCoefficient(alpha: number) {
    if (alpha > this.stallAngle) return this.spec.maxLift;
    return super.liftCoefficient(alpha);
  }

  /** Stays awake until the rotor has stopped turning. */
  protected override resting() {
    return super.resting() && this.rotor < 0.01;
  }

  override resetState() {
    super.resetState();
    this.rotor = 0;
  }

  /** The rotor: spun by the pre-rotator on the ground, by the airflow rolling, and autorotating in flight. */
  private spin(dt: number) {
    // Santa's sleigh flies on the reindeer's magic: always at full (specs/48-seasons.md#the-sleigh).
    if (this.spec.gyro!.magic) {
      this.rotor = 1;
      this.liftShare = 1;
      return;
    }
    const r = gyroRules;
    // The magnitude already includes downward motion through the moving air.
    const flow = this.indicatedAirspeed;
    let target: number;
    let rate: number;
    if (this.onGround) {
      const airflow = Math.min(1, flow / r.spinSpeed);
      const prerotator = this.driven ? r.prerotate : 0;
      target = Math.max(airflow, prerotator);
      rate = airflow >= prerotator ? r.spinRate : r.prerotate / r.prerotateTime;
    } else {
      target = clamp(flow / r.autorotate, 0, 1);
      rate = r.spinRate;
    }
    this.rotor = this.rotor < target ? approach(this.rotor, target, rate * dt) : approach(this.rotor, target, r.coast * dt);
    this.liftShare = this.rotor * this.rotor;
  }

  override step(dt: number, world: Parameters<Plane['step']>[1]) {
    if (!this.crashed) this.spin(dt);
    super.step(dt, world);
  }
}
