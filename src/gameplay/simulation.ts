// Game rules: walking, entering and leaving vehicles, driving and flying controls, the time
// trial, landings, resets and pause. Physics lives in src/physics; this file decides what the
// player's keys and mouse do and keeps score.
import { Car } from '../physics/car';
import { V3, clamp, degrees } from '../physics/math';
import { Plane, mouseAim } from '../physics/plane';
import { Vehicle, type KinematicBox } from '../physics/vehicle';
import type { PhysicsWorld } from '../physics/world';
import type { Layout, ParkingSpot } from './fleet';
import { specs, type ModelId, type VehicleSpec } from './vehicles';

export const radians = degrees;
export { clamp };

const physicsStep = 1 / 120;
const lookSpeed = 0.0025;
const walkSpeed = 4.2;
const runSpeed = 7.5;
/** How far beyond the map edge an aircraft may stray before warnings and then a crash. */
const flightMargin = { warn: 2000, crash: 3000 };

export interface Walker {
  x: number;
  y: number;
  z: number;
  /** Heading: 0 faces north (-z), positive turns left. */
  yaw: number;
  vy: number;
  /** Horizontal speed this step, for the walking animation. */
  speed: number;
  swimming: boolean;
}

export interface VehicleEntry {
  id: string;
  model: ModelId;
  spec: VehicleSpec;
  spot: ParkingSpot;
  physics: Car | Plane;
  /** Plane only: landed and stopped on the runway after a flight. */
  complete: boolean;
}

/** NPC systems the simulation steps and collides with. */
export interface Npcs {
  step(dt: number, sim: Simulation): void;
  /** Obstacles near (x, z) that player vehicles and the walker collide with. */
  obstacles(x: number, z: number, radius: number): (KinematicBox & { onHit?: () => void })[];
}

const axis = (keys: ReadonlySet<string>, positive: string, negative: string) =>
  Number(keys.has(positive)) - Number(keys.has(negative));

export class Simulation {
  readonly vehicles: VehicleEntry[];
  private readonly byId = new Map<string, VehicleEntry>();
  readonly walker: Walker;
  mode = 'foot';
  firstPerson = false;
  paused = true;
  lookYaw = 0;
  lookPitch = 0;
  /** World-space aim for mouse flying. */
  aimYaw = 0;
  aimPitch = 0;
  notice = '';
  private noticeTime = 0;
  nextGate = 0;
  elapsed = 0;
  best: number | null = null;
  result: number | null = null;
  time = 0;
  npcs?: Npcs;

  constructor(
    readonly world: PhysicsWorld,
    readonly layout: Layout,
  ) {
    const { start } = layout;
    this.walker = { x: start.x, y: world.ground(start.x, start.z, 1e4).y, z: start.z, yaw: start.yaw, vy: 0, speed: 0, swimming: false };
    this.vehicles = layout.vehicles.map((spot) => {
      const spec = specs[spot.model];
      const physics = spec.kind === 'car' ? new Car(spec) : new Plane(spec);
      physics.place(world, spot.x, spot.z, spot.yaw);
      this.park(physics);
      const entry: VehicleEntry = { id: spot.id, model: spot.model, spec, spot, physics, complete: false };
      this.byId.set(spot.id, entry);
      return entry;
    });
  }

  // ---------------------------------------------------------------------------------------
  // Queries used by the HUD, camera and tests

  entry(id: string) {
    return this.byId.get(id);
  }
  /** The vehicle under control, if any. */
  get current() {
    return this.mode === 'foot' ? undefined : this.byId.get(this.mode);
  }
  get vehicle() {
    return this.current?.spec;
  }
  get flying() {
    return this.current?.spec.kind === 'plane';
  }
  get plane() {
    const p = this.current?.physics;
    return p instanceof Plane ? p : undefined;
  }
  get car() {
    const p = this.current?.physics;
    return p instanceof Car ? p : undefined;
  }
  /** Position, heading and speed of whatever the player controls. */
  get active() {
    const c = this.current;
    if (!c) {
      const w = this.walker;
      return { x: w.x, y: w.y, z: w.z, yaw: w.yaw, speed: w.speed };
    }
    const b = c.physics.body;
    // The model-frame origin: on the ground below the center of gravity.
    const base = b.position.add(b.up.scale(-c.physics.cgHeight));
    return { x: base.x, y: base.y, z: base.z, yaw: b.yaw, speed: c.physics.speed };
  }
  /** World-space direction of the mouse aim. */
  get aim() {
    const p = this.aimPitch;
    return new V3(-Math.sin(this.aimYaw) * Math.cos(p), Math.sin(p), -Math.cos(this.aimYaw) * Math.cos(p));
  }
  get surface() {
    const a = this.active;
    return this.world.ground(a.x, a.z, a.y + 0.5).surface;
  }

  /** Door or cockpit step on one side of a vehicle (side -1 is the left). */
  entryPoint(id: string, side: number) {
    const e = this.byId.get(id)!;
    const half = e.spec.kind === 'car' ? e.spec.width / 2 : 0.9;
    const p = e.physics.toWorld(new V3(side * (half + 0.65), 0, e.spec.eye[2]));
    return { x: p.x, z: p.z, y: p.y };
  }

  nearby(): string | undefined {
    if (this.mode !== 'foot') return;
    const w = this.walker;
    let nearest: string | undefined,
      distance = Infinity;
    for (const e of this.vehicles) {
      const p = e.physics;
      if (Math.abs(p.speed) > 0.5 || (p instanceof Plane && (p.airborne || p.crashed))) continue;
      for (const side of [-1, 1]) {
        const door = this.entryPoint(e.id, side);
        if (Math.abs(door.y - w.y) > 2.5) continue;
        const d = Math.hypot(w.x - door.x, w.z - door.z);
        if (d <= 3 && d < distance) {
          nearest = e.id;
          distance = d;
        }
      }
    }
    return nearest;
  }

  // ---------------------------------------------------------------------------------------
  // Player actions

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
    const c = this.current;
    if (c) {
      const f = c.physics.body.forward;
      this.aimYaw = c.physics.body.yaw;
      this.aimPitch = Math.asin(clamp(f.y, -1, 1));
    }
  }
  look(dx: number, dy: number) {
    if (this.paused) return;
    if (this.flying) {
      this.aimYaw -= dx * lookSpeed;
      this.aimPitch = clamp(this.aimPitch - dy * lookSpeed, -1.45, 1.45);
      return;
    }
    if (this.mode === 'foot') this.walker.yaw -= dx * lookSpeed;
    else this.lookYaw -= dx * lookSpeed;
    this.lookPitch = clamp(this.lookPitch - dy * lookSpeed, -1.05, 1.05);
  }
  private message(text: string, seconds = 2.5) {
    this.notice = text;
    this.noticeTime = seconds;
  }

  interact() {
    if (this.paused) return;
    if (this.mode === 'foot') {
      const target = this.nearby();
      if (!target) return;
      const e = this.byId.get(target)!;
      this.mode = target;
      e.physics.driven = true;
      e.physics.body.wake();
    } else {
      const e = this.current!;
      const p = e.physics;
      if (p instanceof Plane && p.crashed) return this.message('Press R to reset');
      if (p instanceof Plane && p.airborne) return this.message('Land before exiting');
      if (Math.abs(p.speed) > 0.5) return this.message('Stop before exiting');
      const exit = [-1, 1]
        .map((side) => this.entryPoint(e.id, side))
        .find((door) => this.standable(door.x, door.z, door.y, e.id));
      if (!exit) return this.message('Find room to exit');
      Object.assign(this.walker, {
        x: exit.x,
        z: exit.z,
        y: this.world.ground(exit.x, exit.z, exit.y + 1).y,
        yaw: p.body.yaw,
        vy: 0,
      });
      this.park(p);
      this.mode = 'foot';
    }
    this.notice = '';
    this.center();
  }

  /** Fast travel on foot to a named place. */
  travel(place: { x: number; z: number; yaw: number }) {
    if (this.mode !== 'foot') return this.message('Park and step out first');
    Object.assign(this.walker, { x: place.x, z: place.z, yaw: place.yaw, vy: 0, y: this.world.ground(place.x, place.z, 1e4).y });
    this.center();
  }

  reset() {
    if (this.paused) return;
    const e = this.current;
    if (!e) {
      const s = this.layout.start;
      for (let r = 0; r <= 12; r++)
        for (const [dx, dz] of r ? [[1, 0], [-1, 0], [0, 1], [0, -1]] : [[0, 0]]) {
          const x = s.x + r * dx,
            z = s.z + r * dz;
          const y = this.world.ground(x, z, 1e4).y;
          if (!this.standable(x, z, y, '')) continue;
          Object.assign(this.walker, { x, z, y, yaw: s.yaw, vy: 0 });
          this.notice = '';
          this.center();
          return;
        }
      return this.message('Starting sidewalk occupied');
    }
    if (this.spotOccupied(e)) return this.message('Parking spot occupied');
    const p = e.physics;
    p.resetState();
    p.place(this.world, e.spot.x, e.spot.z, e.spot.yaw);
    p.body.wake();
    e.complete = false;
    this.notice = '';
    this.center();
    if (e.id === this.layout.raceVehicle) {
      this.nextGate = 0;
      this.elapsed = 0;
      this.result = null;
    }
  }

  gate(index: number) {
    if (this.mode !== this.layout.raceVehicle || index !== this.nextGate) return;
    const last = this.layout.gates.length - 1;
    if (index === 0) {
      this.elapsed = 0;
      this.result = null;
    }
    if (index === last) {
      this.result = this.elapsed;
      this.best = Math.min(this.best ?? Infinity, this.elapsed);
      this.nextGate = 0;
    } else this.nextGate++;
  }

  // ---------------------------------------------------------------------------------------
  // Simulation step

  step(dt: number, keys: ReadonlySet<string>) {
    if (this.paused) return;
    this.time += dt;
    if (this.noticeTime > 0) {
      this.noticeTime -= dt;
      if (this.noticeTime <= 0) this.notice = '';
    }
    if (this.nextGate) this.elapsed += dt;
    const c = this.current;
    const before = c ? this.active : undefined;
    if (c) this.control(c, dt, keys);
    for (let t = 0; t < dt - 1e-9; t += physicsStep) {
      const h = Math.min(physicsStep, dt - t);
      for (const e of this.vehicles) e.physics.step(h, this.world);
      this.collideVehicles();
    }
    if (c) {
      this.keepInBounds(c);
      this.updateFlight(c);
      if (c.id === this.layout.raceVehicle && before) this.checkGates(before, this.active);
    } else this.walk(dt, keys);
    this.npcs?.step(dt, this);
  }

  private control(e: VehicleEntry, dt: number, keys: ReadonlySet<string>) {
    const p = e.physics;
    p.driven = true;
    if (keys.size) p.body.wake();
    if (p instanceof Car) {
      const forward = p.speed;
      let throttle = 0,
        brake = 0.02;
      if (keys.has('KeyW')) {
        if (forward < -0.8) brake = 1;
        else throttle = 1;
      } else if (keys.has('KeyS')) {
        if (forward > 0.8) brake = 1;
        else throttle = -0.6;
      }
      p.controls = { throttle, brake, steer: axis(keys, 'KeyD', 'KeyA'), handbrake: keys.has('Space') };
      return;
    }
    const throttle = clamp(p.controls.throttle + axis(keys, 'KeyW', 'KeyS') * 0.5 * dt, 0, 1);
    const aim = mouseAim(p, this.aim);
    const side = axis(keys, 'KeyD', 'KeyA');
    const nose = axis(keys, 'ArrowUp', 'ArrowDown');
    if (side) {
      if (p.onGround) aim.steer = side;
      else aim.roll = side;
    }
    if (nose) aim.pitch = nose;
    p.controls = { ...aim, throttle, brake: keys.has('Space') ? 1 : 0 };
  }

  /** Parked vehicles hold their brakes. */
  private park(p: Car | Plane) {
    p.driven = false;
    if (p instanceof Car) p.controls = { throttle: 0, brake: 1, steer: 0, handbrake: true };
    else p.controls = { throttle: 0, pitch: 0, roll: 0, yaw: 0, steer: 0, brake: 1 };
  }

  private collideVehicles() {
    const list = this.vehicles;
    for (let i = 0; i < list.length; i++) {
      const a = list[i].physics;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j].physics;
        if (a.body.sleeping && b.body.sleeping) continue;
        if (a.body.position.sub(b.body.position).length() > 14) continue;
        const [mover, other] = a.body.sleeping ? [b, a] : [a, b];
        Vehicle.collide(mover, other);
      }
    }
    const c = this.current;
    if (c && this.npcs) {
      const b = c.physics.body;
      for (const box of this.npcs.obstacles(b.position.x, b.position.z, 12))
        if (Vehicle.collide(c.physics, box) > 0.5) box.onHit?.();
    }
  }

  private keepInBounds(e: VehicleEntry) {
    const { minX, maxX, minZ, maxZ } = this.layout.bounds;
    const b = e.physics.body;
    const p = b.position;
    if (e.physics instanceof Plane) {
      const outside = Math.max(minX - p.x, p.x - maxX, minZ - p.z, p.z - maxZ, 0);
      if (outside > flightMargin.crash) e.physics.crash('Flew too far from Mill Valley');
      else if (outside > flightMargin.warn) this.message('Turn back toward Mill Valley', 1);
      return;
    }
    const x = clamp(p.x, minX, maxX),
      z = clamp(p.z, minZ, maxZ);
    if (x !== p.x || z !== p.z) {
      b.position = new V3(x, p.y, z);
      b.velocity = new V3(x !== p.x ? 0 : b.velocity.x, b.velocity.y, z !== p.z ? 0 : b.velocity.z);
      this.message('Edge of the map', 1);
    }
  }

  private updateFlight(e: VehicleEntry) {
    const p = e.physics;
    if (!(p instanceof Plane)) return;
    if (p.airborne) e.complete = false;
    const a = this.active;
    if (p.landed && !p.airborne && this.layout.onRunway(a.x, a.z) && Math.abs(p.speed) <= 0.5) e.complete = true;
  }

  private checkGates(before: { x: number; z: number }, after: { x: number; z: number }) {
    this.layout.gates.forEach((g, i) => {
      const s0 = (before.x - g.x) * g.dx + (before.z - g.z) * g.dz;
      const s1 = (after.x - g.x) * g.dx + (after.z - g.z) * g.dz;
      const lateral = Math.abs(-(after.x - g.x) * g.dz + (after.z - g.z) * g.dx);
      if (s0 < 0 && s1 >= 0 && lateral <= g.halfWidth) this.gate(i);
    });
  }

  // ---------------------------------------------------------------------------------------
  // Walking

  /** True if a person can stand at (x, z) without overlapping buildings or vehicles. */
  private standable(x: number, z: number, y: number, ignore: string) {
    const ground = this.world.ground(x, z, y + 1);
    if (Math.abs(ground.y - y) > 1.6) return false;
    if (this.world.solid(x, z, 0.35, ground.y + 0.2, ground.y + 1.7)) return false;
    return !this.vehicles.some(
      (e) => e.id !== ignore && e.physics.footprint().some((c) => Math.hypot(c.x - x, c.z - z) < c.radius + 0.35 && c.y1 > ground.y),
    );
  }

  private walk(dt: number, keys: ReadonlySet<string>) {
    const w = this.walker;
    const forward = axis(keys, 'KeyW', 'KeyS'),
      right = axis(keys, 'KeyD', 'KeyA');
    const length = Math.max(1, Math.hypot(forward, right));
    const pace = (w.swimming ? 2 : keys.has('ShiftLeft') || keys.has('ShiftRight') ? runSpeed : walkSpeed) / length;
    const s = Math.sin(w.yaw),
      c = Math.cos(w.yaw);
    let x = w.x + (right * c - forward * s) * pace * dt;
    let z = w.z + (-right * s - forward * c) * pace * dt;
    // Push out of buildings, trees, vehicles and NPCs, sliding along them.
    for (let pass = 0; pass < 3; pass++) {
      const hit = this.world.solid(x, z, 0.35, w.y + 0.3, w.y + 1.7);
      if (hit) {
        x += hit.nx * hit.depth;
        z += hit.nz * hit.depth;
      }
      const circles = this.vehicles.flatMap((e) => e.physics.footprint());
      if (this.npcs) for (const o of this.npcs.obstacles(x, z, 3)) circles.push(...o.circles);
      for (const k of circles) {
        if (k.y1 < w.y + 0.2 || k.y0 > w.y + 1.7) continue;
        const dx = x - k.x,
          dz = z - k.z;
        const d = Math.hypot(dx, dz),
          overlap = k.radius + 0.35 - d;
        if (overlap > 0 && d > 1e-6) {
          x += (dx / d) * overlap;
          z += (dz / d) * overlap;
        }
      }
    }
    const { minX, maxX, minZ, maxZ } = this.layout.bounds;
    x = clamp(x, minX, maxX);
    z = clamp(z, minZ, maxZ);
    const ground = this.world.ground(x, z, w.y + 0.7).y;
    // Too tall a step up (a wall or deck edge): stay put.
    if (ground > w.y + 0.9 && w.vy <= 0) {
      x = w.x;
      z = w.z;
    }
    w.speed = Math.hypot(x - w.x, z - w.z) / dt;
    w.x = x;
    w.z = z;
    const floor = this.world.ground(x, z, w.y + 0.7).y;
    const water = this.world.waterLevel - 1.25;
    const support = Math.max(floor, water);
    w.swimming = floor < water;
    if (keys.has('Space') && w.vy === 0 && w.y <= support + 0.05 && !w.swimming) w.vy = 4.6;
    if (w.vy !== 0 || w.y > support + 0.45) {
      w.vy -= 9.81 * dt;
      w.y += w.vy * dt;
      if (w.y <= support) {
        w.y = support;
        w.vy = 0;
      }
    } else w.y = support;
  }

  private spotOccupied(e: VehicleEntry) {
    const s = e.spot;
    const reach = (spec: VehicleSpec) => (spec.kind === 'plane' ? spec.wingspan : Math.max(spec.length, spec.width)) / 2;
    return this.vehicles.some((o) => {
      if (o === e) return false;
      const a = o.physics.body.position;
      return Math.hypot(a.x - s.x, a.z - s.z) < (reach(e.spec) + reach(o.spec)) * 0.8;
    });
  }
}
