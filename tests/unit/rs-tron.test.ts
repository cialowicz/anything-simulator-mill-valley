// The RS Tron (specs/51-rs-tron.md): a rally-raid racer, the most capable car in town on and off
// the road. The every-car checks (car-physics, models, seats, silhouettes) cover it too.
import { describe, expect, it } from 'vitest';
import { Car, type CarControls } from '../../src/physics/car';
import { flatWorld, type Surface } from '../../src/physics/world';
import { gravity } from '../../src/physics/rigid-body';
import { V3 } from '../../src/physics/math';
import { specs, type CarSpec } from '../../src/gameplay/vehicles';
import { carModel } from '../../src/world/models/vehicles';
import { rstronCockpit } from '../../src/world/models/rstron';
import { engineOf } from '../../src/audio/mix';
import { carSections } from '../../src/gameplay/your-car';

const dt = 1 / 120;
const idle: CarControls = { throttle: 0, brake: 0, steer: 0, handbrake: false };
const tron = specs.rstron as CarSpec;
const offroad = specs.offroad as CarSpec;
const cars = Object.values(specs).filter((s): s is CarSpec => s.kind === 'car' && !s.bike);

function launched(spec: CarSpec, speed: number, world = flatWorld()) {
  const car = new Car(spec);
  car.place(world, 0, 0, 0);
  car.body.wake();
  car.body.velocity = new V3(0, 0, -speed);
  return car;
}

/** Seconds from a stop to 60 mph, driven as the game drives it (full throttle, its 2% brake held). */
function sixty(spec: CarSpec) {
  const world = flatWorld();
  const car = new Car(spec);
  car.place(world, 0, 0, 0);
  car.body.wake();
  car.controls = { ...idle, throttle: 1, brake: 0.02 };
  let t = 0;
  for (; t < 15 && car.speed < 26.82; t += dt) car.step(dt, world);
  return t;
}

/** The g it holds on a steady full-lock circle at `speed`. */
function skidpad(spec: CarSpec, speed: number, surface: Surface) {
  const world = flatWorld({ surface });
  const car = launched(spec, speed, world);
  let g = 0,
    n = 0;
  for (let t = 0; t < 5; t += dt) {
    const e = speed - car.speed;
    car.controls = { ...idle, steer: 1, throttle: e > 0 ? Math.min(1, e * 0.5) : 0, brake: e < 0 ? Math.min(1, -e * 0.5) : 0 };
    car.step(dt, world);
    if (t > 4) {
      g += (Math.abs(car.body.angular.y) * car.body.velocity.length()) / gravity;
      n++;
    }
  }
  return g / n;
}

/** Six seconds over dirt at a held `speed`: the share of the time its wheels are down, and with none down. */
function ride(spec: CarSpec, height: (x: number, z: number) => number, speed: number) {
  const world = flatWorld({ height, surface: 'dirt' });
  const car = launched(spec, speed, world);
  let contact = 0,
    air = 0,
    n = 0;
  for (let t = 0; t < 6; t += dt) {
    const v = car.body.velocity.dot(car.body.forward);
    car.controls = { ...idle, throttle: Math.max(0, Math.min(1, (speed - v) * 0.5)), brake: v > speed + 1 ? 0.3 : 0 };
    car.step(dt, world);
    n++;
    const c = car.wheels.filter((w) => w.contact).length;
    contact += c / 4;
    if (c === 0) air++;
  }
  return { contact: contact / n, air: air / n };
}

describe('the RS Tron drives', () => {
  it('launches quicker than the sports car and RS Wagon: 60 mph in 3.2–3.6 s', () => {
    const t = sixty(tron);
    expect(t).toBeGreaterThan(3.2);
    expect(t).toBeLessThan(3.6);
    expect(t).toBeLessThan(sixty(specs.sport as CarSpec) - 0.2);
    expect(t).toBeLessThan(sixty(specs.rs6 as CarSpec) - 0.08);
  });

  it('runs to at least 58 m/s on flat pavement', () => {
    const world = flatWorld();
    const car = launched(tron, 40, world);
    let top = 0;
    car.controls = { ...idle, throttle: 1 };
    for (let t = 0; t < 40; t += dt) {
      car.step(dt, world);
      top = Math.max(top, car.speed);
    }
    expect(top).toBeGreaterThan(58);
  });

  it('is four-wheel drive on knobby tires, and turns harder on dirt than the off-roader', () => {
    expect(tron.drive).toBe('all');
    expect(tron.offroadGrip).toBeGreaterThanOrEqual(1.4);
    for (const speed of [10, 15]) expect(skidpad(tron, speed, 'dirt'), `${speed} m/s`).toBeGreaterThan(skidpad(offroad, speed, 'dirt') + 0.1);
  });

  it('flies less than the off-roader over a rutted fire road', () => {
    const ruts = (x: number, z: number) => 0.25 * Math.sin(z * 0.55) + 0.12 * Math.sin(z * 1.1 + x * 0.6);
    expect(ride(tron, ruts, 14).air).toBeLessThan(ride(offroad, ruts, 14).air);
  });

  it('keeps its wheels down over desert whoops at 22 m/s, far better than the off-roader', () => {
    const whoops = (x: number, z: number) => 0.22 * Math.sin(z * 0.8) + 0.06 * Math.sin(z * 2.3 + x * 0.9);
    const r = ride(tron, whoops, 22),
      them = ride(offroad, whoops, 22);
    // Physical keeps the off-roader in contact about 72% of the time.
    expect(r.contact).toBeGreaterThan(0.75);
    expect(r.contact).toBeGreaterThan(them.contact + 0.05);
    expect(them.air - r.air).toBeGreaterThan(0.1);
    expect(r.air).toBeLessThan(0.02);
  });

  it('has the longest travel in town, and the biggest tires of the town’s cars', () => {
    expect(tron.travel).toBeCloseTo(0.4, 6);
    for (const c of cars) if (c !== tron) expect(tron.travel, c.name).toBeGreaterThan(c.travel);
    // The Humvee, the buses, the fire engine and the snowplow ride on bigger ones still.
    const town = cars.filter((c) => c !== tron && !c.turret && !c.tracks && !['bus', 'schoolBus', 'fireEngine', 'plow', 'tractor', 'transporter'].includes(c.style));
    for (const c of town) expect(tron.wheelRadius, c.name).toBeGreaterThan(c.wheelRadius);
  });

  it('sounds like a V8, seats two and waits in the Off Road and Trail section of Your car', () => {
    expect(engineOf(tron).name).toBe('v8');
    expect(tron.seats).toBe(2);
    expect(carSections().find((s) => s.label === 'Off Road and Trail')!.cars.map((c) => c.model)).toContain('rstron');
  });
});

describe('the RS Tron looks the part', () => {
  const model = carModel(tron);
  const p = model.body.positions;

  it('lets each drawn wheel rise well up into its open arch', () => {
    for (const w of model.wheels) expect(w.bump!).toBeGreaterThan(0.18);
  });

  it('leaves its wheels in the open: side on, no bodywork outboard of a wheel covers its tire below the rim’s top', () => {
    const inTri = (px: number, py: number, a: number[], b: number[], c: number[]) => {
      const s = (u: number[], v: number[]) => (px - v[0]) * (u[1] - v[1]) - (u[0] - v[0]) * (py - v[1]);
      const d1 = s(a, b),
        d2 = s(b, c),
        d3 = s(c, a);
      return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
    };
    for (const w of model.wheels) {
      const [wx, wy, wz] = w.position;
      const r = w.radius;
      for (let i = 0; i < p.length; i += 9) {
        const xs = [p[i], p[i + 3], p[i + 6]];
        // Outboard of the wheel's middle, on its side of the car.
        if (!xs.every((x) => Math.sign(x) === Math.sign(wx) && Math.abs(x) > Math.abs(wx))) continue;
        const tri = [0, 3, 6].map((k) => [p[i + k + 2], p[i + k + 1]]);
        for (let a = 0; a < 16; a++)
          for (const k of [0.65, 0.95]) {
            const z = wz + Math.sin((a / 16) * Math.PI * 2) * r * k,
              y = wy + Math.cos((a / 16) * Math.PI * 2) * r * k;
            if (y > wy + 0.56 * r) continue;
            expect(inTri(z, y, ...(tri as [number[], number[], number[]])), `tire at (${z.toFixed(2)}, ${y.toFixed(2)})`).toBe(false);
          }
      }
    }
  });

  it('peaks in its roof scoop: in the middle, behind the driver, at the spec’s height', () => {
    let top = 0,
      at = 0;
    for (let i = 1; i < p.length; i += 3)
      if (p[i] > top) {
        top = p[i];
        at = i - 1;
      }
    expect(top).toBeCloseTo(tron.height, 2);
    expect(Math.abs(p[at])).toBeLessThan(0.35);
    expect(p[at + 2]).toBeGreaterThan(tron.eye[2]);
  });

  it('puts a steering wheel within reach of the driver’s eye and at least three screens on the dash', () => {
    const { wheel, screens, screenColor } = rstronCockpit(tron);
    const [ex, ey, ez] = tron.eye;
    expect(Math.abs(wheel[0] - ex)).toBeLessThan(0.05);
    expect(ez - wheel[2]).toBeGreaterThan(0.35);
    expect(ez - wheel[2]).toBeLessThan(0.65);
    expect(ey - wheel[1]).toBeGreaterThan(0.15);
    expect(screens.length).toBeGreaterThanOrEqual(3);
    // Each screen is drawn, lit, ahead of the eye and above the wheel's hub.
    const c = model.body.colors;
    const lit = (x: number, y: number, z: number) => {
      for (let i = 0; i < p.length / 3; i++) {
        if (((c[i * 4] << 16) | (c[i * 4 + 1] << 8) | c[i * 4 + 2]) !== screenColor) continue;
        if (Math.hypot(p[i * 3] - x, p[i * 3 + 1] - y, p[i * 3 + 2] - z) < 0.2) return true;
      }
      return false;
    };
    for (const [x, y, z] of screens) {
      expect(lit(x, y, z), `screen at ${x}, ${y}, ${z}`).toBe(true);
      expect(z).toBeLessThan(ez - 0.4);
      expect(y).toBeGreaterThan(wheel[1] - 0.05);
    }
  });
});
