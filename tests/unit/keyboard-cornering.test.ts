// Spec 81. Player keys have their own range. Mechanical commands remain available to the lab.
import { describe, expect, it } from 'vitest';
import { specs } from '../../src/gameplay/vehicles';
import { rig, step } from '../../src/lab/maneuvers';
import { labVehicles } from '../../src/lab/vehicles';
import { defaultAids, minimumBrake } from '../../src/physics/car';
import { flatWorld } from '../../src/physics/world';
import { testGame } from './helpers';

const dt = 1 / 120, mph = 0.44704;

it('identifies the actual player steering source, including arrows, fallback keys and the old stick', () => {
  const game = testGame({}, [{ id: 'sport', model: 'sport', x: 0, z: 0, yaw: 0 }]);
  game.resume();
  game.enterVehicle('sport');
  const car = game.car!;
  for (const key of ['KeyD', 'ArrowRight']) {
    game.step(dt, new Set([key]));
    expect(car.controls).toMatchObject({ player: true, playerKeys: true, steer: 1 });
  }
  for (const scheme of ['new', 'old'] as const) {
    game.stickScheme = scheme;
    game.stick = { x: -0.5, y: 0.6 };
    game.step(dt, new Set(['KeyD']));
    expect(car.controls).toMatchObject({ player: true, playerKeys: false, steer: -0.5, byStick: scheme === 'new' });
    game.stick = { x: 0, y: 0.6 };
    game.step(dt, new Set(['ArrowLeft']));
    expect(car.controls).toMatchObject({ player: true, playerKeys: true, steer: -1, throttle: 0.6 });
  }
});

it.each(['old', 'new'] as const)('unwinds a steering key while the %s stick still controls the pedal', scheme => {
  const game = testGame({}, [{ id: 'sport', model: 'sport', x: 0, z: 0, yaw: 0 }]);
  game.resume();
  game.enterVehicle('sport');
  game.drivingModel = 'unassisted';
  game.stickScheme = scheme;
  game.stick = { x: 0, y: 0.15 };
  const car = game.car!;
  car.body.velocity = car.body.forward.scale(50 * mph);
  const keys = new Set(['KeyD']);
  for (let i = 0; i < 60; i++) game.step(dt, keys);
  const before = car.steerAngle;
  game.step(dt, new Set());
  expect(car.controls.throttle).toBe(0.15);
  expect(car.steerAngle).toBeLessThan(before);
});

function sport(speed: number, aids = false) {
  const r = rig(specs.sport, defaultAids(aids), flatWorld(), 0, 0, 0, speed, dt);
  r.car.controls = { steer: 1, throttle: 0, brake: minimumBrake, handbrake: false, player: true, playerKeys: true };
  return r;
}

describe('keyboard steering range', () => {
  it('does not change travel for a car without the wheel rotation profile', () => {
    const spec = { ...specs.sport, physical: { ...specs.sport.physical!, rotation: undefined } };
    const r = rig(spec, defaultAids(false), flatWorld(), 0, 0, 0, 50 * mph, dt);
    r.car.controls = { steer: 1, throttle: 0, brake: minimumBrake, handbrake: false, player: true, playerKeys: true };
    for (let i = 0; i < 60; i++) step(r);
    expect(r.car.steerAngle).toBeCloseTo(spec.steer, 6);
  });

  it('keeps the mechanical rack for direct commands, Space, parking, and reverse', () => {
    for (const [speed, handbrake, playerKeys] of [
      [50 * mph, false, false], [50 * mph, true, true], [4, false, true], [-8, false, true],
    ] as const) {
      const r = sport(speed);
      Object.assign(r.car.controls, { playerKeys, player: playerKeys, handbrake });
      for (let i = 0; i < 60; i++) step(r);
      expect(r.car.steerAngle).toBeCloseTo(r.car.spec.steer, 6);
    }
  });

  it('keeps small taps direct and unwinds a held key from the actual wheel angle without aids', () => {
    const r = sport(50 * mph), direct = sport(50 * mph);
    direct.car.controls.player = direct.car.controls.playerKeys = false;
    for (let i = 0; i < 4; i++) expect(step(r).roadWheel).toBeCloseTo(step(direct).roadWheel, 6);
    for (let i = 4; i < 60; i++) step(r);
    const angle = r.car.steerAngle;
    expect(angle).toBeGreaterThan(0);
    expect(angle).toBeLessThan(r.car.spec.steer / 2);
    r.car.controls.steer = -1;
    step(r);
    expect(r.car.steerAngle).toBeLessThan(angle);
    for (let i = 0; i < 5; i++) step(r);
    expect(r.car.steerAngle).toBeLessThan(0);
  });

  it.each([false, true])('straightens after a 100 ms key tap at 135 mph, aids %s', aids => {
    for (const steer of [-1, 1]) for (const throttle of [0, 1]) {
      const r = sport(135 * mph, aids);
      Object.assign(r.car.controls, { steer, throttle });
      for (let i = 0; i < 12; i++) step(r);
      expect(steer * r.car.steerAngle).toBeGreaterThan(0);
      expect(steer * r.car.steerAngle).toBeLessThan(r.car.spec.steer / 4);
      r.car.controls.steer = 0;
      let residual = 0;
      for (let i = 1; i <= 240; i++) {
        const p = step(r);
        if (i === 6) expect(r.car.steerAngle).toBe(0);
        if (i >= 180) residual = Math.max(residual, Math.abs(p.yaw), Math.abs(r.car.pathRate));
      }
      expect(residual * 180 / Math.PI).toBeLessThan(2);
    }
  });
});

it.each([false, true])('settles after lifting from a 30 mph powered key turn, aids %s', aids => {
  const r = sport(30 * mph, aids);
  r.car.controls.throttle = 1;
  let peak = 0;
  for (let i = 0; i < 180; i++) peak = Math.max(peak, Math.abs(step(r).beta) * 180 / Math.PI);
  if (aids) {
    expect(peak).toBeGreaterThan(4);
    expect(peak).toBeLessThan(15);
  }
  r.car.controls.steer = r.car.controls.throttle = 0;
  for (let i = 0; i < 180; i++) step(r);
  expect(Math.abs(r.rec.samples.at(-1)!.beta) * 180 / Math.PI).toBeLessThan(3);
});

// The inside front hub is already moving into the turn before the back
// follows it. Mistaking that for countersteer produced a narrow speed band
// where a coasting key press spun even the mid-engine sports car.
it.each(['sport', 'maluch', 'nightcar', 'police', 'coupe'] as const)(
  '%s can coast around a bend on keys without a spin or stability corrections',
  model => {
    for (const entry of [25, 30, 35, 40, 42, 44, 45, 46, 48, 50, 55, 60, 65, 70]) for (const steer of [-1, 1]) {
      const r = rig(specs[model], defaultAids(false), flatWorld(), 0, 0, 0, entry * mph, dt);
      r.car.controls = { steer, throttle: 0, brake: minimumBrake, handbrake: false, player: true, playerKeys: true };
      let peak = 0, cut = 0;
      for (let i = 0; i < 300; i++) {
        if (i === 120) r.car.controls.steer = 0;
        const p = step(r);
        // At least 4 m/s of turning impulse per unit mass in one second.
        if (i === 119) expect(-steer * p.heading * entry * mph, String(entry)).toBeGreaterThan(4);
        peak = Math.max(peak, Math.abs(p.beta) * 180 / Math.PI);
        for (const w of r.car.wheels) cut = Math.max(cut, w.rotation!.tc, w.rotation!.esc);
      }
      expect(cut).toBe(0);
      expect(peak, String(entry)).toBeLessThan(20);
      expect(Math.abs(r.rec.samples.at(-1)!.beta) * 180 / Math.PI, String(entry)).toBeLessThan(5);
    }
  },
);

// A short rack range intended to control unaided front scrub can also starve
// the steering aid of travel. Measure the car's path, including turn-in, and
// watch for a spin after the driver releases the keys.
it.each([
  // Previous 50 mph travel, in degrees, with D alone and W+D.
  ['sport', 32.8, 26.1], ['coupe', 27.4, 22.8], ['nightcar', 33.8, 27.5],
  ['maluch', 22.3, 21.4], ['police', 26.0, 22.0],
  ['sedan', 25.6, 22.1], ['hatchback', 25.1, 21.8],
] as const)('%s retains assisted turn-in and recovers after release at 50 mph', (model, coast, power) => {
  for (const steer of [-1, 1]) for (const throttle of [0, 1]) {
    const r = rig(specs[model], defaultAids(), flatWorld(), 0, 0, 0, 50 * mph, dt);
    r.car.controls = { steer, throttle, brake: minimumBrake, handbrake: false, player: true, playerKeys: true };
    let peak = 0;
    for (let i = 0; i < 300; i++) {
      if (i === 120) r.car.controls.steer = r.car.controls.throttle = 0;
      const s = step(r);
      peak = Math.max(peak, Math.abs(s.beta) * 180 / Math.PI);
      if (i === 119) expect(-steer * s.heading * 180 / Math.PI).toBeGreaterThan((throttle ? power : coast) * 0.93);
      if (i >= 270) expect(Math.abs(s.beta) * 180 / Math.PI).toBeLessThan(3);
    }
    expect(peak).toBeLessThan(12);
  }
});

// Five 200 ms periods. Vary W by one physics step per period while holding a steering key.
function corner(steer: number, aids: boolean, powered: number) {
  const r = sport(50 * mph, aids);
  r.car.controls.steer = steer;
  let front = 0;
  for (let i = 0; i < 120; i++) {
    r.car.controls.throttle = i % 24 < powered ? 1 : 0;
    const s = step(r);
    if (i >= 90) front += Math.abs(s.slipFront) / s.peakSlipFront;
  }
  // Heading is measured from velocity and stays well inside ±π on this one-second arc.
  const turn = -steer * r.rec.samples.at(-1)!.heading * 180 / Math.PI;
  return { turn, front: front / 30, exit: r.car.body.velocity.length() / mph };
}

describe.each([-1, 1])('sports car from 50 mph, steer %i', steer => {
  it.each([false, true])('uses front grip when coasting and under power, aids %s', aids => {
    const coast = corner(steer, aids, 0), power = corner(steer, aids, 24);
    expect(coast.turn).toBeGreaterThanOrEqual(aids ? 31 : 28);
    expect(power.turn).toBeGreaterThanOrEqual(aids ? 25 : 24);
    if (!aids) {
      expect(coast.front).toBeLessThan(2);
      expect(power.front).toBeLessThan(2);
    }
  });

  it('keeps at least 90% of assisted turning at matched speed', () => {
    const matched = (aids: boolean) => {
      const runs = Array.from({ length: 25 }, (_, n) => corner(steer, aids, n));
      const error = (r: typeof runs[number]) => Math.abs(r.exit - 50);
      const closest = runs.reduce((a, b) => error(a) <= error(b) ? a : b);
      expect(error(closest)).toBeLessThanOrEqual(1);
      return closest.turn;
    };
    expect(matched(false)).toBeGreaterThanOrEqual(0.9 * matched(true));
  });
});

it.each(['hatchback', 'rs6'] as const)('%s uses the front tires when turning at 50 mph under power', key => {
  for (const aids of [false, true]) {
    const r = rig(specs[key], defaultAids(aids), flatWorld(), 0, 0, 0, 50 * mph, dt);
    r.car.controls = { steer: 1, throttle: 1, brake: minimumBrake, handbrake: false, player: true, playerKeys: true };
    let front = 0;
    for (let i = 0; i < 120; i++) {
      const s = step(r);
      if (i >= 90) front += Math.abs(s.slipFront) / s.peakSlipFront;
    }
    expect(front / 30).toBeLessThan(2);
    expect(-r.rec.samples.at(-1)!.heading * 180 / Math.PI).toBeGreaterThan(key === 'rs6' ? 23 : 20);
  }
});

// Probe the steering ramp before any drive torque is requested. Turning off
// traction control isolates the shared aid while keeping the same rack limits.
it.each(labVehicles())('%s has the appropriate dry-road steering response', (model, spec) => {
  const angle = (traction: boolean, world = flatWorld()) => {
    const r = rig(spec, { ...defaultAids(), traction }, world, 0, 0, 0, Math.min(18, spec.topSpeed), dt);
    r.car.controls = { steer: 0, throttle: 0, brake: minimumBrake, handbrake: false, player: true, playerKeys: true };
    step(r);
    r.car.controls.steer = 1;
    return step(r).roadWheel;
  };
  const difference = (world = flatWorld()) => Math.abs(angle(true, world)) - Math.abs(angle(false, world));
  if (spec.bike || model === 'snowmobile') expect(difference()).toBe(0);
  else expect(difference()).toBeGreaterThan(0);
  expect(difference(flatWorld({ wetness: 0.5 }))).toBe(0);
  expect(difference(flatWorld({ surface: 'dirt' }))).toBe(0);
});

// Measure the velocity vector. More yaw from a sliding rear axle alone cannot pass.
it.each([
  'compact', 'sedan', 'hatchback', 'minivan', 'wagon', 'suv', 'coupe', 'police',
  'rs6', 'rstron', 'webcar', 'nightcar', 'sport',
] as const)('%s holds its fast arc on power and straightens without lifting', model => {
  const deg = 180 / Math.PI;
  for (const steer of [-1, 1]) for (const stick of [false, true]) {
    const drive = (throttle: number) => {
      const r = rig(specs[model], defaultAids(), flatWorld(), 0, 0, 0, 80 * mph, dt);
      r.car.controls = {
        steer, throttle: 0, brake: minimumBrake, handbrake: false, player: true, playerKeys: !stick, byStick: stick,
      };
      for (let i = 0; i < 30; i++) step(r);
      const entry = -steer * r.rec.samples.at(-1)!.heading * deg;
      expect(entry).toBeGreaterThan(stick ? 0.8 : 1.6);
      r.car.controls.throttle = throttle;
      for (let i = 0; i < 180; i++) step(r);
      const arc = -steer * r.rec.samples.at(-1)!.heading * deg - entry;
      const exit = r.car.body.velocity.length() / mph;
      r.car.controls.steer = 0;
      for (let i = 0; i < 144; i++) step(r);
      const end = r.rec.samples.at(-1)!;
      expect(Math.abs(end.beta) * deg).toBeLessThan(3);
      expect(Math.abs(end.yaw) * deg).toBeLessThan(5);
      return { arc, exit };
    };
    const coast = drive(0), power = drive(1);
    expect(power.arc).toBeGreaterThan(0.9 * coast.arc);
    expect(power.exit).toBeGreaterThan(coast.exit + 2);
  }
});

it.each(['compact', 'sedan', 'hatchback', 'minivan', 'wagon'] as const)(
  '%s responds to a short turn and keeps front grip on W at 50 mph', model => {
    const r = rig(specs[model], defaultAids(), flatWorld(), 0, 0, 0, 50 * mph, dt);
    r.car.controls = { steer: 1, throttle: 0, brake: minimumBrake, handbrake: false, player: true, playerKeys: true };
    for (let i = 0; i < 30; i++) step(r);
    const entry = -r.rec.samples.at(-1)!.heading * 180 / Math.PI;
    expect(entry).toBeGreaterThan(4);
    r.car.controls.throttle = 1;
    for (let i = 0; i < 180; i++) step(r);
    expect(-r.rec.samples.at(-1)!.heading * 180 / Math.PI - entry).toBeGreaterThan(model === 'minivan' ? 35 : 38);
    expect(r.car.speed / mph).toBeGreaterThan(49);
  },
);

it.each(['coupe', 'nightcar', 'police'] as const)('%s unwinds even if a thumb stays slightly off center', model => {
  for (const steer of [-1, 1]) for (const residual of [0, 0.015]) {
    const r = rig(specs[model], defaultAids(), flatWorld(), 0, 0, 0, 55 * mph, dt);
    r.car.controls = { steer, throttle: 0, brake: minimumBrake, handbrake: false, player: true, byStick: true };
    for (let i = 0; i < 30; i++) step(r);
    r.car.controls.throttle = 1;
    for (let i = 0; i < 180; i++) step(r);
    const turn = r.rec.samples.at(-1)!;
    r.car.controls.steer = steer * residual;
    for (let i = 0; i < 144; i++) step(r);
    const exit = r.rec.samples.at(-1)!;
    expect(Math.abs(exit.heading - turn.heading) * 180 / Math.PI).toBeLessThan(18);
    expect(Math.abs(exit.beta) * 180 / Math.PI).toBeLessThan(3);
    expect(Math.abs(exit.yaw) * 180 / Math.PI).toBeLessThan(5);
  }
});
