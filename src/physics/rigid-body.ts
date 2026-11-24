import { Quat, V3 } from './math';

export const gravity = 9.81;

/** A 3D rigid body with a diagonal inertia tensor in its own frame. */
export class RigidBody {
  position = new V3();
  orientation = new Quat();
  velocity = new V3();
  /** Angular velocity in world space, radians per second. */
  angular = new V3();
  sleeping = false;
  private force = new V3();
  private torque = new V3();
  readonly inverseInertia: V3;

  constructor(
    readonly mass: number,
    /** Principal moments about body x (pitch), y (yaw), z (roll). */
    readonly inertia: V3,
  ) {
    this.inverseInertia = new V3(1 / inertia.x, 1 / inertia.y, 1 / inertia.z);
  }

  static box(mass: number, width: number, height: number, length: number) {
    return new RigidBody(
      mass,
      new V3(
        (mass / 12) * (height * height + length * length),
        (mass / 12) * (width * width + length * length),
        (mass / 12) * (width * width + height * height),
      ),
    );
  }

  get right() {
    return this.orientation.rotate(new V3(1, 0, 0));
  }
  get up() {
    return this.orientation.rotate(new V3(0, 1, 0));
  }
  get forward() {
    return this.orientation.rotate(new V3(0, 0, -1));
  }
  /** Heading in radians: 0 faces north (-z) and positive turns left (toward west). */
  get yaw() {
    const f = this.forward;
    return Math.atan2(-f.x, -f.z);
  }

  toWorld(local: V3) {
    return this.position.add(this.orientation.rotate(local));
  }
  pointVelocity(world: V3) {
    return this.velocity.add(this.angular.cross(world.sub(this.position)));
  }

  /** Applies a world-space force at a world-space point (or at the center of mass). */
  applyForce(force: V3, at?: V3) {
    this.force = this.force.add(force);
    if (at) this.torque = this.torque.add(at.sub(this.position).cross(force));
  }
  /** Applies a torque given in world axes. */
  applyTorque(torque: V3) {
    this.torque = this.torque.add(torque);
  }
  /** Applies a torque given in body axes. */
  applyLocalTorque(torque: V3) {
    this.torque = this.torque.add(this.orientation.rotate(torque));
  }

  /** World-space inverse inertia applied to a world-space vector. */
  inverseInertiaTimes(v: V3) {
    const l = this.orientation.unrotate(v);
    return this.orientation.rotate(
      new V3(l.x * this.inverseInertia.x, l.y * this.inverseInertia.y, l.z * this.inverseInertia.z),
    );
  }

  applyImpulse(impulse: V3, at: V3) {
    this.velocity = this.velocity.addScaled(impulse, 1 / this.mass);
    this.angular = this.angular.add(this.inverseInertiaTimes(at.sub(this.position).cross(impulse)));
  }

  /** Effective inverse mass for an impulse along unit `n` at world point `at`. */
  inverseMassAt(at: V3, n: V3) {
    const r = at.sub(this.position);
    return 1 / this.mass + n.dot(this.inverseInertiaTimes(r.cross(n)).cross(r));
  }

  integrate(dt: number) {
    if (this.sleeping) {
      this.force = new V3();
      this.torque = new V3();
      return;
    }
    this.velocity = this.velocity.addScaled(this.force, dt / this.mass).add(new V3(0, -gravity * dt, 0));
    this.angular = this.angular.add(this.inverseInertiaTimes(this.torque).scale(dt));
    this.position = this.position.addScaled(this.velocity, dt);
    this.orientation = this.orientation.integrate(this.angular, dt);
    this.force = new V3();
    this.torque = new V3();
  }

  wake() {
    this.sleeping = false;
  }
}
