// Grip by condition and tires (specs/48-seasons.md#grip): snow, slush and ice, snow tires and
// chains, and deep snow that bogs low cars down. Summer's grip stays exactly as it was.
import { describe, expect, it } from 'vitest';
import { Car, chainRules, type CarControls } from '../../src/physics/car';
import { rig, step } from '../../src/lab/maneuvers';
import { physicalAids } from '../../src/lab/aids';
import { sanitizeCar, takesTires } from '../../src/gameplay/your-car';
import { V3 } from '../../src/physics/math';
import {
  bellyDrag,
  flatWorld,
  gripOn,
  rollingDragOn,
  snowGrip,
  surfaceLabel,
  tireGrip,
  type PhysicsWorld,
  type Snow,
  type Surface,
  type Tires,
} from '../../src/physics/world';
import { specs, type CarSpec } from '../../src/gameplay/vehicles';

const dt = 1 / 120;
const surfaces: Surface[] = ['pavement', 'dirt', 'grass', 'sand', 'mud', 'water'];
const tires: Tires[] = ['standard', 'snow', 'chains'];
const on = (condition: Snow['condition'], depth = 0.05): Snow => ({ condition, depth });

describe('grip by condition and tires', () => {
  it('applies the knobby tire bonus on packed snow but never on ice, regardless of the underlying ground', () => {
    const grip = (surface: Surface, snow?: Snow) => {
      const r = rig(specs.rstron, physicalAids(), flatWorld({ surface, snow }), 0, 0, 0, 10, dt);
      step(r);
      const w = r.car.wheels[0];
      return w.patch!.limit / w.physical!.grip(r.car.spec.grip, w.load);
    };
    expect(grip('pavement', on('packed'))).toBeCloseTo(snowGrip.packed.standard * specs.rstron.offroadGrip!);
    for (const surface of ['pavement', 'grass', 'dirt'] as const) {
      expect(grip(surface, on('ice'))).toBeCloseTo(snowGrip.ice.standard);
    }
    expect(grip('ice')).toBeCloseTo(snowGrip.ice.standard);
  });

  it('uses each wheel’s current surface for rolling drag and off-road grip in both directions', () => {
    let loose = true;
    const world = flatWorld({ surface: x => x > 0 && loose ? 'sand' : 'pavement', wetness: 1 });
    const r = rig(specs.rstron, physicalAids(), world, 0, 0, 0, 15, dt);
    const { car } = r;
    for (const leaving of [true, false]) {
      loose = leaving;
      step(r);
      for (const w of car.wheels) {
        const sand = leaving && w.side === 1;
        expect(w.surface).toBe(sand ? 'sand' : 'pavement');
        const mu = car.spec.grip * w.surfaceGrip * (sand ? car.spec.offroadGrip! : 1);
        expect(w.patch!.limit).toBeCloseTo(w.physical!.grip(mu, w.load), 4);
        // Contact force also accelerates the rotating wheel on a surface transition.
        const drag = rollingDragOn(w.surface, 1);
        expect(w.rotation!.requestedRolling / (w.radius * w.load)).toBeCloseTo(drag, 5);
        expect(w.rotation!.rolling / (w.radius * w.load)).toBeCloseTo(drag, 5);
      }
    }
  });

  it('applies dry rolling resistance immediately on a sheltered contact in the rain', () => {
    const world = flatWorld({ surface: 'dirt', wetness: 1 });
    const ground = world.ground;
    world.ground = (x, z, y) => ({ ...ground(x, z, y), dry: x > 0 });
    const r = rig(specs.sedan, physicalAids(), world, 0, 0, 0, 10, dt);
    step(r);
    for (const w of r.car.wheels) {
      const drag = rollingDragOn('dirt', w.side > 0 ? 0 : 1);
      expect(w.rotation!.requestedRolling / (w.radius * w.load)).toBeCloseTo(drag, 6);
      expect(w.rotation!.rolling / (w.radius * w.load)).toBeCloseTo(drag, 6);
    }
  });

  it("keeps summer's grip and drag exactly without snow on standard tires", () => {
    for (const s of surfaces)
      for (const w of [0, 0.3, 0.5, 1]) {
        expect(gripOn(s, w, null, 'standard')).toBe(gripOn(s, w));
        expect(rollingDragOn(s, w, null)).toBe(rollingDragOn(s, w));
      }
    expect(tireGrip.dry.standard).toBe(1);
    expect(tireGrip.wet.standard).toBe(1);
  });

  it('falls from dry to wet to slush to packed snow to ice, on every set of tires', () => {
    for (const t of tires) {
      const order = [gripOn('pavement', 0, null, t), gripOn('pavement', 1, null, t), ...(['slush', 'packed', 'ice'] as const).map((c) => gripOn('pavement', 0, on(c), t))];
      for (let i = 1; i < order.length; i++) expect(order[i]).toBeLessThan(order[i - 1]);
    }
  });

  it('gives snow tires at least 30% more than standard ones in slush, snow and on ice, and chains the most on ice', () => {
    for (const c of ['slush', 'packed', 'ice', 'powder'] as const) expect(snowGrip[c].snow).toBeGreaterThanOrEqual(snowGrip[c].standard * 1.3);
    expect(snowGrip.ice.chains).toBeGreaterThan(snowGrip.ice.snow);
    expect(snowGrip.ice.standard).toBe(0.12);
    // Snow evens out whatever's under it.
    for (const s of ['pavement', 'dirt', 'grass'] as Surface[]) expect(gripOn(s, 0, on('packed'))).toBe(snowGrip.packed.standard);
  });

  it('drags in powder by its depth, and on the belly once it’s deeper than the car is high', () => {
    expect(rollingDragOn('grass', 0, on('powder', 0.6))).toBeGreaterThan(rollingDragOn('grass', 0, on('powder', 0.2)));
    expect(rollingDragOn('pavement', 0, on('packed', 0.1))).toBe(rollingDragOn('pavement', 0));
    expect(bellyDrag(0.1, 0.11)).toBe(0);
    expect(bellyDrag(0.6, 0.11)).toBeGreaterThan(bellyDrag(0.6, 0.32) * 2);
  });

  it('names the ground for the driving details', () => {
    expect(surfaceLabel('pavement', 0, on('ice'))).toBe('Icy pavement');
    expect(surfaceLabel('pavement', 0, on('packed'))).toBe('Packed snow');
    expect(surfaceLabel('grass', 0, on('powder', 0.4))).toBe('Powder snow');
    expect(surfaceLabel('pavement', 0.5, on('slush'))).toBe('Slush');
    expect(surfaceLabel('pavement', 0.5, null)).toBe('Wet pavement');
  });
});

const idle: CarControls = { throttle: 0, brake: 0, steer: 0, handbrake: false };
const spec = (id: keyof typeof specs) => specs[id] as CarSpec;
const snowy = (snow: Snow): PhysicsWorld => flatWorld({ surface: 'grass', snow });

describe('cars on ice and in deep snow', () => {
  it('lets a sedan sliding sideways on ice at 60 km/h come back straight within 3 s, off the throttle and countersteering', () => {
    const world = flatWorld({ snow: on('ice') });
    for (const angle of [15, 30]) {
      const car = new Car(spec('sedan'));
      car.place(world, 0, 0, 0);
      car.body.wake();
      // Heading north (−z), sliding along a line `angle` to the right of it.
      const a = (angle * Math.PI) / 180;
      car.body.velocity = new V3(Math.sin(a), 0, -Math.cos(a)).scale(60 / 3.6);
      car.body.angular = new V3(0, -0.3, 0);
      let straight = Infinity;
      for (let t = 0; t < 6; t += dt) {
        const v = car.body.velocity;
        const fwd = car.body.orientation.rotate(new V3(0, 0, -1));
        const slip = Math.atan2(v.x * -fwd.z + v.z * fwd.x, v.x * fwd.x + v.z * fwd.z);
        // Countersteer into the slide, gently (positive steering turns right).
        car.controls = { ...idle, steer: Math.max(-1, Math.min(1, slip * 2)) };
        car.step(dt, world);
        if (Math.hypot(v.x, v.z) < 1 || (Math.abs(slip) < (5 * Math.PI) / 180 && Math.abs(car.body.angular.y) < 0.15)) {
          straight = Math.min(straight, t);
          break;
        }
      }
      expect(straight).toBeLessThan(3);
    }
  });

  it('bogs a sports car down in 60 cm of powder while a pickup and a Humvee push through', () => {
    const top = (id: keyof typeof specs) => {
      const world = snowy(on('powder', 0.6));
      const car = new Car(spec(id));
      car.place(world, 0, 0, 0);
      car.body.wake();
      car.controls = { ...idle, throttle: 1 };
      for (let t = 0; t < 12; t += dt) car.step(dt, world);
      return car.body.velocity.length();
    };
    expect(top('sport')).toBeLessThan(5);
    expect(top('pickup')).toBeGreaterThan(6);
    expect(top('humvee')).toBeGreaterThan(6);
  });

  it('drives on packed snow slower to stop than on dry pavement, and better on snow tires', () => {
    const stop = (world: PhysicsWorld, t: Tires) => {
      const car = new Car(spec('sedan'));
      car.tires = t;
      car.place(world, 0, 0, 0);
      car.body.wake();
      car.body.velocity = new V3(0, 0, -15);
      car.controls = { ...idle, brake: 1 };
      for (let s = 0; s < 20 && car.body.velocity.length() > 0.2; s += dt) car.step(dt, world);
      return -car.body.position.z;
    };
    const dry = stop(flatWorld(), 'standard');
    const packed = stop(flatWorld({ snow: on('packed') }), 'standard');
    const packedSnowTires = stop(flatWorld({ snow: on('packed') }), 'snow');
    expect(packed).toBeGreaterThan(dry * 2);
    expect(packedSnowTires).toBeLessThan(packed * 0.8);
  });
});

describe('snow tires and chains in the garage', () => {
  it('are saved with your car, for cars, trucks and SUVs only', () => {
    expect(sanitizeCar({ model: 'sedan', tires: 'snow' })).toEqual({ model: 'sedan', tires: 'snow' });
    expect(sanitizeCar({ model: 'pickup', tires: 'chains' })?.tires).toBe('chains');
    expect(sanitizeCar({ model: 'sedan', tires: 'studded' })?.tires).toBeUndefined();
    expect(sanitizeCar({ model: 'dirtBike', tires: 'snow' })?.tires).toBeUndefined();
    expect(sanitizeCar({ model: 'humvee', tires: 'chains' })?.tires).toBeUndefined();
    expect(takesTires(specs.suv)).toBe(true);
    expect(takesTires(specs.tank)).toBe(false);
  });

  it('cap a car on chains at 50 km/h', () => {
    const world = flatWorld();
    const car = new Car(spec('sport'));
    car.tires = 'chains';
    car.place(world, 0, 0, 0);
    car.body.wake();
    car.controls = { ...idle, throttle: 1 };
    for (let t = 0; t < 20; t += dt) car.step(dt, world);
    expect(car.body.velocity.length()).toBeLessThan(chainRules.top + 0.5);
    expect(car.body.velocity.length()).toBeGreaterThan(chainRules.top - 2);
  });
});

describe('the snowmobile (specs/48-seasons.md#snowmobiles)', () => {
  const run = (world: PhysicsWorld, seconds = 12) => {
    const car = new Car(spec('snowmobile'));
    car.place(world, 0, 0, 0);
    car.body.wake();
    car.controls = { ...idle, throttle: 1 };
    for (let t = 0; t < seconds; t += dt) car.step(dt, world);
    return car.body.velocity.length();
  };

  it('reaches 25 m/s over 60 cm of powder, floating on it', () => {
    expect(run(snowy(on('powder', 0.6)))).toBeGreaterThan(25);
  });

  it('scrapes along bare pavement no faster than 6 m/s', () => {
    expect(run(flatWorld())).toBeLessThanOrEqual(6.3);
    // On ice it's still pulling hard after 12 s.
    expect(run(flatWorld({ snow: on('ice') }))).toBeGreaterThan(15);
  });

  it('weighs 280 kg, seats two, and keeps its own runners', () => {
    expect(specs.snowmobile).toMatchObject({ kind: 'car', mass: 280, seats: 2, topSpeed: 30 });
    expect(new Car(spec('snowmobile')).tires).toBe('snow');
    expect(takesTires(specs.snowmobile)).toBe(false);
  });
});
