import { fleet, models, type ParkingSpot } from './fleet';

export interface Body {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  airborne: boolean;
  throttle: number;
  pitch: number;
  bank: number;
  landed: boolean;
  complete: boolean;
  crashed: boolean;
}
export const gateZ = [-50, -75, -100, -125, -150];
export const braking = { asphalt: 15, mud: 8 };
const flight = {
  takeoff: 24,
  minLanding: 15,
  maxLanding: 32,
  maxSink: 4,
  maxBank: 15,
  maxHeading: 20,
};
export const radians = Math.PI / 180;
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const approach = (v: number, target: number, amount: number) =>
  v + clamp(target - v, -amount, amount);
const axis = (keys: Set<string>, positive: string, negative: string) =>
  Number(keys.has(positive)) - Number(keys.has(negative));
const onRunway = (x: number, z: number) => Math.abs(x - 15) <= 9 && z >= -580 && z <= -150;
export function validTouchdown(
  x: number,
  z: number,
  speed: number,
  sink: number,
  bank: number,
  yaw: number,
) {
  return (
    onRunway(x, z) &&
    speed >= flight.minLanding &&
    speed <= flight.maxLanding &&
    sink <= flight.maxSink &&
    Math.abs(bank) <= flight.maxBank &&
    Math.abs(Math.sin(yaw)) <= Math.sin(flight.maxHeading * radians)
  );
}

function spawn(x: number, z: number, yaw = 0): Body {
  return {
    x,
    z,
    yaw,
    y: 0,
    speed: 0,
    airborne: false,
    throttle: 0,
    pitch: 0,
    bank: 0,
    landed: false,
    complete: false,
    crashed: false,
  };
}

export class Simulation {
  readonly bodies: Record<string, Body> = { foot: spawn(5.1, 0) };
  readonly spots: Record<string, ParkingSpot>;
  mode = 'foot';
  notice = '';
  private noticeTime = 0;
  firstPerson = false;
  paused = true;
  lookYaw = 0;
  lookPitch = 0;
  nextGate = 0;
  elapsed = 0;
  best: number | null = null;
  result: number | null = null;
  surface = 'Pavement';
  constructor(
    readonly blocked: (x: number, z: number, r: number, h: number) => boolean = () => false,
    readonly isMud: (x: number, z: number) => boolean = () => false,
    readonly groundHeight: (x: number, z: number) => number = () => 0,
    readonly vehicles: ParkingSpot[] = fleet,
  ) {
    this.spots = Object.fromEntries(vehicles.map((spot) => [spot.id, spot]));
    for (const spot of vehicles) this.bodies[spot.id] = spawn(spot.x, spot.z, spot.yaw);
  }
  get vehicle() {
    return this.mode === 'foot' ? undefined : models[this.spots[this.mode].model];
  }
  get flying() {
    return Boolean(this.vehicle?.wingspan);
  }
  private message(text: string) {
    this.notice = text;
    this.noticeTime = 2;
  }
  entryPoint(id: string, side: number) {
    const b = this.bodies[id],
      model = models[this.spots[id].model];
    const lateral = side * (model.width / 2 + 0.65);
    const forward = model.eye[2];
    return {
      x: b.x + Math.cos(b.yaw) * lateral + Math.sin(b.yaw) * forward,
      z: b.z - Math.sin(b.yaw) * lateral + Math.cos(b.yaw) * forward,
    };
  }
  get active() {
    return this.bodies[this.mode];
  }
  resume() {
    this.paused = false;
  }
  pause() {
    this.paused = true;
  }
  toggleView() {
    if (this.paused) return;
    this.firstPerson = !this.firstPerson;
    this.center();
  }
  center() {
    this.lookYaw = 0;
    this.lookPitch = 0;
  }
  look(dx: number, dy: number) {
    if (this.paused) return;
    if (this.mode === 'foot') this.active.yaw -= dx * 0.0025;
    else this.lookYaw -= dx * 0.0025;
    this.lookPitch = clamp(this.lookPitch - dy * 0.0025, -1.05, 1.05);
  }
  nearby(): string | undefined {
    if (this.mode !== 'foot') return;
    const p = this.active;
    let nearest: string | undefined;
    let distance = Infinity;
    for (const { id } of this.vehicles) {
      const b = this.bodies[id];
      if (Math.abs(b.speed) > 0.5 || b.airborne || b.crashed) continue;
      for (const side of [1, -1]) {
        const door = this.entryPoint(id, side);
        const d = Math.hypot(p.x - door.x, p.z - door.z);
        if (d <= 3 && d < distance) {
          nearest = id;
          distance = d;
        }
      }
    }
    return nearest;
  }
  interact() {
    if (this.paused) return;
    if (this.mode === 'foot') {
      const target = this.nearby();
      if (!target) return;
      this.mode = target;
    } else {
      const b = this.active;
      if (b.crashed) return this.message('Press R to reset');
      if (b.airborne) return this.message('Land before exiting');
      if (Math.abs(b.speed) > 0.5) return this.message('Stop before exiting');
      const exit = [1, -1]
        .map((side) => this.entryPoint(this.mode, side))
        .find(({ x, z }) => !this.solid(x, z, 0.35, b.y, this.mode));
      if (!exit) return this.message('Find room to exit');
      Object.assign(this.bodies.foot, exit, { y: this.groundHeight(exit.x, exit.z), yaw: b.yaw });
      b.speed = b.throttle = 0;
      this.mode = 'foot';
    }
    this.notice = '';
    this.center();
  }
  reset() {
    if (this.paused) return;
    const spot = this.spots[this.mode];
    const next = spot ? spawn(spot.x, spot.z, spot.yaw) : spawn(5.1, 0);
    if (spot && this.overlapsParked(next, this.mode)) return this.message('Parking spot occupied');
    if (!spot && this.solid(next.x, next.z, 0.35, 0, 'foot')) {
      // Recover on a clear patch of sidewalk if a car is parked at the starting point.
      let clear = false;
      for (let r = 1; r <= 12 && !clear; r++) {
        for (const [dx, dz] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const x = 5.1 + r * dx,
            z = r * dz;
          if (this.solid(x, z, 0.35, 0, 'foot')) continue;
          Object.assign(next, { x, z });
          clear = true;
          break;
        }
      }
      if (!clear) return this.message('Starting sidewalk occupied');
    }
    Object.assign(this.active, next);
    this.notice = '';
    this.center();
    if (this.mode === 'pickup') {
      this.nextGate = 0;
      this.elapsed = 0;
      this.result = null;
    }
  }
  gate(index: number) {
    if (this.mode !== 'pickup' || index !== this.nextGate) return;
    if (index === 0) {
      this.elapsed = 0;
      this.result = null;
    }
    if (index === 4) {
      this.result = this.elapsed;
      this.best = Math.min(this.best ?? Infinity, this.elapsed);
      this.nextGate = 0;
    } else this.nextGate++;
  }
  // Test in each parked vehicle's local frame so doors and bumpers rotate with it.
  private solid(x: number, z: number, radius: number, height: number, ignore: string) {
    if (this.blocked(x, z, radius, height)) return true;
    return this.vehicles.some(({ id, model }) => {
      if (id === ignore) return false;
      const b = this.bodies[id],
        shape = models[model];
      if (height > b.y + (shape.wingspan ? 3 : 2)) return false;
      const dx = x - b.x,
        dz = z - b.z;
      const lateral = Math.abs(dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw));
      const along = Math.abs(dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw));
      return (
        Math.hypot(Math.max(0, lateral - shape.width / 2), Math.max(0, along - shape.length / 2)) <
        radius
      );
    });
  }
  private overlapsParked(next: Body, id: string) {
    const shape = models[this.spots[id].model];
    return this.vehicles.some((other) => {
      if (other.id === id) return false;
      const b = this.bodies[other.id],
        parked = models[other.model];
      if (Math.abs(next.y - b.y) > (parked.wingspan || shape.wingspan ? 3 : 2)) return false;
      const maxRadius =
        (Math.hypot(shape.wingspan || shape.width, shape.length) +
          Math.hypot(parked.wingspan || parked.width, parked.length)) /
        2;
      if (Math.hypot(next.x - b.x, next.z - b.z) >= maxRadius) return false;
      // Separating axes of the two rotated parking footprints.
      const projections = (yaw: number, width: number, length: number, axis: number) =>
        (Math.abs(Math.cos(yaw - axis)) * width + Math.abs(Math.sin(yaw - axis)) * length) / 2;
      return [next.yaw, next.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2].every(
        (axis) =>
          Math.abs((next.x - b.x) * Math.cos(axis) - (next.z - b.z) * Math.sin(axis)) <
          projections(next.yaw, shape.wingspan || shape.width, shape.length, axis) +
            projections(b.yaw, parked.wingspan || parked.width, parked.length, axis),
      );
    });
  }
  private move(dx: number, dz: number, r: number, previousYaw = this.active.yaw) {
    const b = this.active;
    const x = clamp(b.x + dx, -600, 600),
      z = clamp(b.z + dz, -750, 300);
    const blocked =
      this.mode === 'foot'
        ? this.solid(x, z, r, b.y, this.mode)
        : this.blocked(x, z, r, b.y) || this.overlapsParked({ ...b, x, z }, this.mode);
    if (!blocked) {
      b.x = x;
      b.z = z;
    } else if (this.mode !== 'foot') {
      b.speed = 0;
      b.yaw = previousYaw;
    } else if (!this.solid(x, b.z, r, 0, this.mode)) b.x = x;
    else if (!this.solid(b.x, z, r, 0, this.mode)) b.z = z;
  }
  private walk(dt: number, keys: Set<string>) {
    const forward = axis(keys, 'KeyW', 'KeyS'),
      right = axis(keys, 'KeyD', 'KeyA');
    const length = Math.max(1, Math.hypot(forward, right));
    const angle = this.active.yaw;
    this.move(
      ((right * Math.cos(angle) - forward * Math.sin(angle)) * dt * 5) / length,
      ((-right * Math.sin(angle) - forward * Math.cos(angle)) * dt * 5) / length,
      0.35,
    );
  }
  private drive(dt: number, keys: Set<string>) {
    const b = this.active,
      oldZ = b.z,
      oldX = b.x;
    const mud = this.isMud(b.x, b.z);
    this.surface = mud ? 'Mud' : b.z < -47 && b.z > -151 && Math.abs(b.x) < 8 ? 'Dirt' : 'Pavement';
    const pedal = axis(keys, 'KeyW', 'KeyS');
    if (keys.has('Space'))
      b.speed = approach(b.speed, 0, (mud ? braking.mud : braking.asphalt) * dt);
    else if (pedal)
      b.speed = clamp(b.speed + pedal * (mud ? 5 : 8) * dt, -7, this.mode === 'pickup' ? 28 : 23);
    else b.speed = approach(b.speed, 0, 1.6 * dt);
    const previousYaw = b.yaw;
    b.yaw += axis(keys, 'KeyA', 'KeyD') * clamp(b.speed / 5, -1, 1) * (mud ? 0.85 : 1.5) * dt;
    this.move(
      -Math.sin(b.yaw) * b.speed * dt,
      -Math.cos(b.yaw) * b.speed * dt,
      this.vehicle!.width / 2,
      previousYaw,
    );
    gateZ.forEach((z, i) => {
      if (oldZ > z && b.z <= z && Math.abs(oldX + ((b.x - oldX) * (oldZ - z)) / (oldZ - b.z)) < 8)
        this.gate(i);
    });
  }
  private fly(dt: number, keys: Set<string>) {
    const b = this.active;
    if (b.crashed) return;
    const turn = axis(keys, 'KeyA', 'KeyD'),
      elevator = axis(keys, 'ArrowUp', 'ArrowDown');
    b.throttle = clamp(b.throttle + axis(keys, 'KeyW', 'KeyS') * 0.4 * dt, 0, 1);
    b.speed = approach(b.speed, b.throttle * 50, dt * (b.throttle * 50 > b.speed ? 8 : 5));
    if (!b.airborne && keys.has('Space')) b.speed = approach(b.speed, 0, 18 * dt);
    if (!b.airborne && elevator > 0 && b.speed >= flight.takeoff && onRunway(b.x, b.z)) {
      b.airborne = true;
      b.landed = false;
      b.complete = false;
      b.pitch = 7;
    }
    if (b.airborne) {
      b.bank = approach(b.bank, turn * 30, 65 * dt);
      b.pitch = approach(b.pitch, elevator > 0 ? 16 : elevator * 6, 22 * dt);
      b.yaw += b.bank * radians * 1.35 * dt;
    } else b.yaw += turn * clamp(b.speed / 5, 0, 1) * 1.15 * dt;
    const vertical = b.speed * Math.sin(b.pitch * radians) - Math.max(0, 20 - b.speed) * 0.5;
    const x = b.x - Math.sin(b.yaw) * b.speed * dt,
      z = b.z - Math.cos(b.yaw) * b.speed * dt;
    const ground = this.groundHeight(x, z);
    const y = b.airborne ? b.y + vertical * dt : ground;
    if (
      Math.abs(x) > 600 ||
      z < -750 ||
      z > 300 ||
      y > 350 ||
      this.blocked(x, z, 1, Math.max(ground, y)) ||
      this.overlapsParked({ ...b, x, z, y }, this.mode)
    ) {
      b.crashed = true;
      b.speed = 0;
      return;
    }
    b.x = x;
    b.z = z;
    b.y = Math.max(ground, y);
    if (b.airborne && y <= ground) {
      if (!validTouchdown(x, z, b.speed, -vertical, b.bank, b.yaw)) {
        b.crashed = true;
        b.speed = 0;
        return;
      }
      b.landed = true;
      b.airborne = false;
      b.pitch = b.bank = 0;
    }
    if (b.landed && onRunway(x, z) && b.speed <= 0.5) b.complete = true;
  }
  step(dt: number, keys: Set<string>) {
    if (this.paused) return;
    if (this.noticeTime > 0) {
      this.noticeTime -= dt;
      if (this.noticeTime <= 0) this.notice = '';
    }
    if (this.nextGate) this.elapsed += dt;
    if (this.mode === 'foot') this.walk(dt, keys);
    else if (this.flying) this.fly(dt, keys);
    else this.drive(dt, keys);
  }
}
