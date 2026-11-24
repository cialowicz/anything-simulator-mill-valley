export type Mode = 'foot' | 'maluch' | 'pickup' | 'plane';
export interface Body {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
}
export const spawns: Record<Mode, [number, number]> = {
  foot: [5.1, 0],
  maluch: [2.5, 0],
  pickup: [0, -42],
  plane: [15, -163],
};
export const gateZ = [-50, -75, -100, -125, -150];
export const braking = { asphalt: 15, mud: 8 };
const flight = { takeoff: 24, minLanding: 15, maxLanding: 32, maxSink: 4, maxBank: 15, maxHeading: 20 };
export const radians = Math.PI / 180;
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const approach = (v: number, target: number, amount: number) => v + clamp(target - v, -amount, amount);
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

function spawn(mode: Mode): Body {
  const [x, z] = spawns[mode];
  return { x, y: 0, z, yaw: 0, speed: 0 };
}
export class Simulation {
  bodies = {
    foot: spawn('foot'),
    maluch: spawn('maluch'),
    pickup: spawn('pickup'),
    plane: spawn('plane'),
  };
  mode: Mode = 'foot';
  firstPerson = false;
  paused = true;
  lookYaw = 0;
  lookPitch = 0;
  nextGate = 0;
  elapsed = 0;
  best: number | null = null;
  result: number | null = null;
  airborne = false;
  throttle = 0;
  pitch = 0;
  bank = 0;
  landed = false;
  complete = false;
  crashed = false;
  surface = 'Pavement';
  constructor(
    readonly blocked: (x: number, z: number, r: number, h: number) => boolean = () => false,
    readonly isMud: (x: number, z: number) => boolean = () => false,
    readonly groundHeight: (x: number, z: number) => number = () => 0,
  ) {}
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
  nearby(): Mode | undefined {
    const p = this.bodies.foot;
    let nearest: Mode | undefined;
    let distance = 3;
    for (const mode of ['maluch', 'pickup', 'plane'] as const) {
      const b = this.bodies[mode];
      const d = Math.hypot(p.x - b.x, p.z - b.z);
      if (
        d <= distance &&
        Math.abs(b.speed) <= 0.5 &&
        !(mode === 'plane' && (this.airborne || this.crashed))
      ) {
        nearest = mode;
        distance = d;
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
      if (Math.abs(b.speed) > 0.5 || this.airborne || this.crashed) return;
      const offset = this.mode === 'plane' ? 2.9 : 2;
      let exited = false;
      for (const side of [1, -1]) {
        const x = b.x + Math.cos(b.yaw) * offset * side;
        const z = b.z - Math.sin(b.yaw) * offset * side;
        if (this.solid(x, z, 0.35, 0, 'foot', this.mode)) continue;
        Object.assign(this.bodies.foot, { x, z, y: 0, yaw: b.yaw });
        b.speed = 0;
        this.throttle = 0;
        this.mode = 'foot';
        exited = true;
        break;
      }
      if (!exited) return;
    }
    this.center();
  }
  reset() {
    if (this.paused) return;
    Object.assign(this.active, spawn(this.mode));
    this.center();
    if (this.mode === 'pickup') {
      this.nextGate = 0;
      this.elapsed = 0;
      this.result = null;
    }
    if (this.mode === 'plane') {
      this.airborne = this.crashed = this.landed = this.complete = false;
      this.pitch = this.bank = this.throttle = 0;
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
  private solid(x: number, z: number, r: number, height: number, mode: Mode, ignore?: Mode) {
    if (this.blocked(x, z, r, height)) return true;
    return (['maluch', 'pickup', 'plane'] as const).some((other) => {
      const b = this.bodies[other];
      return (
        other !== mode &&
        other !== ignore &&
        height < 2 &&
        Math.hypot(x - b.x, z - b.z) < r + (other === 'plane' ? 1.4 : 0.95)
      );
    });
  }
  private move(dx: number, dz: number, r: number) {
    const b = this.active;
    const x = clamp(b.x + dx, -600, 600),
      z = clamp(b.z + dz, -750, 300);
    if (!this.solid(x, z, r, b.y, this.mode)) {
      b.x = x;
      b.z = z;
    } else if (this.mode !== 'foot') b.speed = 0;
    else if (!this.solid(x, b.z, r, 0, this.mode)) b.x = x;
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
    if (keys.has('Space')) b.speed = approach(b.speed, 0, (mud ? braking.mud : braking.asphalt) * dt);
    else if (pedal)
      b.speed = clamp(b.speed + pedal * (mud ? 5 : 8) * dt, -7, this.mode === 'pickup' ? 28 : 23);
    else b.speed = approach(b.speed, 0, 1.6 * dt);
    b.yaw += axis(keys, 'KeyA', 'KeyD') * clamp(b.speed / 5, -1, 1) * (mud ? 0.85 : 1.5) * dt;
    this.move(-Math.sin(b.yaw) * b.speed * dt, -Math.cos(b.yaw) * b.speed * dt, 0.94);
    gateZ.forEach((z, i) => {
      if (oldZ > z && b.z <= z && Math.abs(oldX + ((b.x - oldX) * (oldZ - z)) / (oldZ - b.z)) < 8)
        this.gate(i);
    });
  }
  private fly(dt: number, keys: Set<string>) {
    if (this.crashed) return;
    const b = this.active,
      turn = axis(keys, 'KeyA', 'KeyD'),
      elevator = axis(keys, 'ArrowUp', 'ArrowDown');
    this.throttle = clamp(this.throttle + axis(keys, 'KeyW', 'KeyS') * 0.4 * dt, 0, 1);
    b.speed = approach(b.speed, this.throttle * 50, dt * (this.throttle * 50 > b.speed ? 8 : 5));
    if (!this.airborne && keys.has('Space')) b.speed = approach(b.speed, 0, 18 * dt);
    if (!this.airborne && elevator > 0 && b.speed >= flight.takeoff && onRunway(b.x, b.z)) {
      this.airborne = true;
      this.landed = false;
      this.complete = false;
      this.pitch = 7;
    }
    if (this.airborne) {
      this.bank = approach(this.bank, turn * 30, 65 * dt);
      this.pitch = approach(this.pitch, elevator > 0 ? 16 : elevator * 6, 22 * dt);
      b.yaw += this.bank * radians * 1.35 * dt;
    } else b.yaw += turn * clamp(b.speed / 5, 0, 1) * 1.15 * dt;
    const vertical = b.speed * Math.sin(this.pitch * radians) - Math.max(0, 20 - b.speed) * 0.5;
    const x = b.x - Math.sin(b.yaw) * b.speed * dt,
      z = b.z - Math.cos(b.yaw) * b.speed * dt;
    const ground = this.groundHeight(x, z);
    const y = this.airborne ? b.y + vertical * dt : ground;
    if (
      Math.abs(x) > 600 ||
      z < -750 ||
      z > 300 ||
      y > 350 ||
      this.solid(x, z, 1, Math.max(ground, y), 'plane')
    ) {
      this.crashed = true;
      b.speed = 0;
      return;
    }
    b.x = x;
    b.z = z;
    b.y = Math.max(ground, y);
    if (this.airborne && y <= ground) {
      if (!validTouchdown(x, z, b.speed, -vertical, this.bank, b.yaw)) {
        this.crashed = true;
        b.speed = 0;
        return;
      }
      this.landed = true;
      this.airborne = false;
      this.pitch = this.bank = 0;
    }
    if (this.landed && onRunway(x, z) && b.speed <= 0.5) this.complete = true;
  }
  step(dt: number, keys: Set<string>) {
    if (this.paused) return;
    if (this.nextGate) this.elapsed += dt;
    if (this.mode === 'foot') this.walk(dt, keys);
    else if (this.mode === 'plane') this.fly(dt, keys);
    else this.drive(dt, keys);
  }
}
