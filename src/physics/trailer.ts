// The tractor carries the combined mass and braking load. The fifth wheel constrains
// translation exactly. The free trailer turns around its own non-steering tandem.
import { bodyCircles } from './body-circles';
import { clamp, Quat, V3 } from './math';
import type { PhysicsWorld } from './world';
import type { Vehicle } from './vehicle';

export const hitch = new V3(0, 1.2, 2.25);
export const tandem = 10.93;
export const trailerSpacing = 1.2;
export const trailerRear = 14.7;
export const tireRadius = 0.52;
const back = new V3(0, 0, 1);
const axleOffset = new V3(0, tireRadius - hitch.y, tandem);
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

const outline = bodyCircles(trailerRear + 1, 2.6);
const duals = [-trailerSpacing / 2, trailerSpacing / 2].flatMap(dz => [-1, 1].map(x => new V3(x, tireRadius - hitch.y, tandem + dz)));

/** Same world-space contact patches for the local rig and interpolated LAN poses. */
export function trailerFootprint(pin: V3, rotation: Quat, loadPoint?: V3) {
  return outline.map(c => {
    const p = pin.add(rotation.rotate(new V3(c.x, 0, c.z - 1)));
    return { x: p.x, z: p.z, radius: c.radius, y0: p.y - 1, y1: p.y + 2.95, pin: loadPoint };
  });
}

export class Trailer {
  angle = 0;
  pitch = 0;
  roll = 0;
  readonly rise = [0, 0, 0, 0];
  // Project the tandem at hitch height for steering. The actual axle is
  // lower, so rolling the box would otherwise feed lateral motion into yaw.
  private lastPivot?: V3;
  private get pivot() {
    return this.hitch.addScaled(this.rotation.rotate(back), tandem);
  }
  constructor(private readonly tractor: Vehicle) {}

  get hitch() { return this.tractor.toWorld(hitch); }
  get rotation() { return Quat.fromYawPitchRoll(this.tractor.body.yaw + this.angle, this.pitch, this.roll); }
  get axle() { return this.hitch.add(this.rotation.rotate(axleOffset)); }
  get relative() { return this.tractor.body.orientation.conjugate().multiply(this.rotation); }

  restore(pose: [number, number, number] = [0, 0, 0]) {
    [this.angle, this.pitch, this.roll] = pose;
    this.lastPivot = this.pivot;
  }

  place(world: PhysicsWorld) {
    this.lastPivot = undefined;
    this.angle = this.pitch = this.roll = 0;
    this.follow(world, Infinity);
  }

  follow(world: PhysicsWorld, dt = 1 / 120) {
    const pin = this.hitch;
    const yaw = this.tractor.body.yaw;
    if (this.lastPivot) {
      // Project the old tandem onto the circle about the new pin. This works
      // in reverse too, where steering grows the angle instead of unwinding it.
      const delta = this.lastPivot.sub(pin);
      this.angle = clamp(wrap(Math.atan2(delta.x, delta.z) - yaw), -1.28, 1.28);
    }
    const q = Quat.fromYawPitchRoll(yaw + this.angle);
    const right = q.rotate(new V3(1, 0, 0));
    const rear = q.rotate(back);
    // Fit the dolly to both sides of the grade, sampling from wheel height so
    // a deck above the trailer can't pull the axle up through an underpass.
    const pitch = this.pitch, roll = this.roll;
    for (let pass = 0; pass < 2; pass++) {
      const center = this.axle;
      const height = (side: number) => world.ground(center.x + side * right.x, center.z + side * right.z, center.y + 0.7).y;
      const left = height(-1), r = height(1);
      this.roll = clamp(Math.atan2(r - left, 2), -0.45, 0.45);
      const error = center.y - (left + r) / 2 - tireRadius;
      this.pitch = clamp(this.pitch + Math.atan2(error, center.sub(pin).dot(rear)), -0.65, 0.65);
    }
    // The wheels take a lip immediately. The suspended box follows the
    // grade over several ticks, independently of the render frame rate.
    this.pitch = pitch + (this.pitch - pitch) * (1 - Math.exp(-18 * dt));
    this.roll = roll + (this.roll - roll) * (1 - Math.exp(-12 * dt));
    // The pin and tandem can straddle a crest. A hard stop under the
    // floor takes precedence over spring smoothing. Sample both edges
    // from deck height so bridges overhead still stay out of the fit.
    const slope = Math.sin(this.pitch);
    const run = Math.cos(this.pitch);
    const cross = Math.sin(this.roll) * 1.29;
    for (let z = 2; z <= trailerRear; z += 2) {
      const x = pin.x + rear.x * z * run, depth = pin.z + rear.z * z * run;
      const top = pin.y - z * slope + 1;
      const left = world.ground(x - right.x * 1.29, depth - right.z * 1.29, top).y + cross;
      const r = world.ground(x + right.x * 1.29, depth + right.z * 1.29, top).y - cross;
      const clearance = pin.y - Math.max(left, r) - 0.08;
      if (clearance < slope * z) this.pitch = Math.min(this.pitch, Math.asin(Math.max(-0.6, clearance / z)));
    }
    this.lastPivot = this.pivot;
    const rotation = this.rotation;
    // One sprung end per dual pair, in front-left, front-right, rear-left, rear-right order.
    duals.forEach((mount, i) => {
      const p = pin.add(rotation.rotate(mount));
      const ground = world.ground(p.x, p.z, p.y + 0.7);
      this.rise[i] = clamp(ground.y + tireRadius - p.y, -0.16, 0.16);
    });
  }

  footprint() {
    const pin = this.hitch;
    return trailerFootprint(pin, this.rotation, pin);
  }
}

/** Looking past a side window moves the eye out to that mirror, clear of the trailer. */
export function mirrorOffset(yaw: number, seatX: number) {
  const turn = wrap(yaw);
  return (-Math.sign(turn) * 1.85 - seatX) * clamp((Math.abs(turn) - 1.15) / 0.55, 0, 1);
}
