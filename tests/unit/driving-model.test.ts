import { describe, expect, it } from 'vitest';
import { Car, defaultAids, minimumBrake } from '../../src/physics/car';
import { flatWorld, type FlatWorldOptions } from '../../src/physics/world';
import { labVehicles } from '../../src/lab/vehicles';
import { drivingModels, loadSettings, saveSettings } from '../../src/settings';
import { specs, type ModelId } from '../../src/gameplay/vehicles';
import { hold, testGame } from './helpers';

// Driving Model (specs/82-driving-model.md), driven on the keys as a player would.
const dt = 1 / 120, mph = 0.44704, degree = Math.PI / 180;
type Keys = (t: number) => string;
/** Lift, steer away for a third of a second, steer in, then back on the gas and out. */
const flick: Keys = (t) => (t < 0.35 ? 'a' : t < 0.7 ? 'd' : t < 2.6 ? 'wd' : 'w');

interface Drive { model?: 'arcade' | 'realistic'; on?: FlatWorldOptions; seconds?: number; player?: boolean; cruise?: boolean }

function drive(id: ModelId, speed: number, keys: Keys, { model = 'arcade', on = {}, seconds = 4.5, player = true, cruise = false }: Drive = {}) {
  const world = flatWorld(on);
  const car = new Car(specs[id] as ConstructorParameters<typeof Car>[0]);
  car.aids = defaultAids();
  car.handling = model;
  car.place(world, 0, 0, 0);
  car.body.wake();
  car.driven = true;
  car.body.velocity = car.body.forward.scale(speed * mph);
  const out = { car, peak: 0, lean: 0, rear: 0, yaw: 0, spun: false, side: [] as number[], slide: [] as number[], skidding: false };
  for (let i = 0; i < seconds / dt; i++) {
    // Cruising: dabs of gas hold the speed.
    const k = keys(i * dt) + (cruise && car.speed < speed * mph ? 'w' : '');
    car.controls = {
      throttle: k.includes('w') ? 1 : 0, brake: k.includes('s') ? 1 : minimumBrake, steer: (k.includes('d') ? 1 : 0) - (k.includes('a') ? 1 : 0),
      handbrake: k.includes(' '), byStick: false, player, playerKeys: player,
    };
    car.step(dt, world);
    const v = car.body.velocity;
    // The tail out of a right turn is positive.
    const slide = Math.atan2(-v.dot(car.body.right), v.dot(car.body.forward)) / degree;
    out.slide.push(slide);
    if (v.length() > 3) {
      out.peak = Math.max(out.peak, slide);
      // How far sideways the rear axle itself is going, whichever way.
      const turn = car.body.angular.dot(car.body.up);
      const across = v.dot(car.body.right) + turn * Math.max(...car.wheels.map((w) => w.rest.z));
      out.rear = Math.max(out.rear, Math.abs(Math.atan2(across, v.dot(car.body.forward))) / degree);
      out.yaw = Math.max(out.yaw, Math.abs(turn) / degree);
      if (Math.abs(slide) > 80) out.spun = true;
    }
    out.lean = Math.max(out.lean, Math.abs(Math.asin(Math.max(-1, Math.min(1, car.body.right.y)))) / degree);
    out.side.push((-car.pathRate * v.length()) / 9.81);
    out.skidding ||= car.wheels.some((w) => w.skidding);
  }
  return out;
}
const at = (list: number[], t: number) => list[Math.round(t / dt)];

describe('flick handling', () => {
  it.each(['sport', 'rstron', 'rs6', 'hatchback', 'sedan', 'suv'] as const)('throws the %s into a slide with a flick, and it straightens on the gas', (id) => {
    const r = drive(id, 50, flick);
    expect(r.spun).toBe(false);
    expect(r.peak).toBeGreaterThan(12);
    expect(r.peak).toBeLessThan(45);
    expect(r.skidding).toBe(true);
    expect(Math.abs(r.slide.at(-1)!)).toBeLessThan(4);
  });

  it('slides the RS Tron far more than Realistic does on the same keys', () => {
    expect(drive('rstron', 58, flick).peak).toBeGreaterThan(2 * drive('rstron', 58, flick, { model: 'realistic' }).peak);
  });

  const weave = (period: number): Keys => (t) => (Math.floor(t / period) % 2 ? 'd' : 'a');

  it.each(['wrc', 'grpb', 'sport', 'rstron', 'hatchback', 'sedan', 'pickup', 'suv', 'fireEngine', 'bus'] as const)('keeps the rear of the %s behind the front in a slow weave', (id) => {
    for (const speed of [8, 12, 15]) for (const period of [0.35, 0.6, 1]) {
      const r = drive(id, speed, weave(period), { cruise: true });
      expect(r.rear, `${speed} mph, ${period} s`).toBeLessThan(13);
      expect(r.yaw, `${speed} mph, ${period} s`).toBeLessThan(120);
    }
  });

  it('settles at once when a slow weave ends', () => {
    const r = drive('wrc', 15, (t) => (t < 2.4 ? weave(0.6)(t) : ''), { cruise: true, seconds: 3.6 });
    expect(Math.max(...r.slide.slice(3 / dt).map(Math.abs))).toBeLessThan(2);
  });

  it('turns as tightly at a crawl as Realistic does', () => {
    const turned = (model: Drive['model']) => {
      const { car } = drive('wrc', 12, () => 'd', { model, cruise: true, seconds: 1.5 });
      return -car.pathRate;
    };
    expect(turned('arcade')).toBeGreaterThan(0.85 * turned('realistic'));
  });

  it('lets the tail go with speed: planted to 25 mph, loosening through 30, all of it by 40', () => {
    const thrown: Keys = (t) => (t < 0.35 ? 'a' : t < 1.8 ? 'd' : '');
    const [slow, middling, starting, quick, fast] = [15, 25, 32, 40, 50].map((mph) => drive('wrc', mph, thrown, { cruise: true }).rear);
    expect(slow).toBeLessThan(13);
    expect(middling).toBeLessThan(13);
    expect(starting).toBeGreaterThan(middling + 3);
    expect(starting).toBeLessThan(0.8 * quick);
    expect(quick).toBeGreaterThan(30);
    expect(fast).toBeGreaterThan(30);
  });

  it('still comes round on the handbrake at 20 mph', () => {
    expect(drive('wrc', 20, (t) => (t < 0.3 ? 'd' : 'd '), { seconds: 2.5 }).peak).toBeGreaterThan(35);
  });

  it('needs a lift: with the gas down, a quick left-right is only a correction', () => {
    const held: Keys = (t) => (t < 0.35 ? 'wa' : t < 0.7 ? 'wd' : 'w');
    const lifted: Keys = (t) => (t < 0.35 ? 'a' : t < 0.7 ? 'd' : 'w');
    expect(drive('sport', 50, held).peak).toBeLessThan(0.75 * drive('sport', 50, lifted).peak);
  });

  it('steps the tail out on the throttle in rear and all-wheel drive, and pulls a front-driver straight', () => {
    const on: Keys = (t) => (t < 0.4 ? 'd' : t < 3 ? 'wd' : 'w');
    const [sport, tron, hatch] = (['sport', 'rstron', 'hatchback'] as const).map((id) => drive(id, 50, on));
    for (const r of [sport, tron]) {
      expect(r.peak).toBeGreaterThan(10);
      expect(r.spun).toBe(false);
    }
    expect(hatch.peak).toBeLessThan(0.6 * sport.peak);
  });

  it('brings the tail round a little on a lift, more than holding the gas in a front-driver', () => {
    const steady: Keys = (t) => (t < 3 ? 'wd' : 'w'), lift: Keys = (t) => (t < 1.5 ? 'wd' : t < 3 ? 'd' : 'w');
    const [held, lifted] = [steady, lift].map((k) => drive('hatchback', 50, k).slide.slice(1.5 / dt, 3 / dt).reduce((a, b) => Math.max(a, b)));
    expect(lifted).toBeGreaterThan(held + 2);
  });

  it('kicks the rear out on a tap of Space and comes round when it is held', () => {
    const tap: Keys = (t) => (t < 0.3 ? 'd' : t < 0.6 ? 'd ' : t < 2.6 ? 'wd' : 'w');
    const held: Keys = (t) => (t < 0.3 ? 'd' : 'd ');
    for (const id of ['sport', 'rstron'] as const) {
      const r = drive(id, 50, tap);
      expect(r.peak, id).toBeGreaterThan(14);
      expect(r.spun, id).toBe(false);
      expect(drive(id, 50, held).peak, id).toBeGreaterThan(60);
    }
  });

  it('corners harder than Realistic at speed, and still runs out of grip', () => {
    const right: Keys = () => 'd';
    const flickG = at(drive('sport', 80, right).side, 1.2);
    expect(flickG).toBeGreaterThan(1.8);
    expect(flickG).toBeLessThan(2.6);
    expect(flickG).toBeGreaterThan(1.25 * at(drive('sport', 80, right, { model: 'realistic' }).side, 1.2));
  });

  it('is looser on dirt', () => {
    expect(drive('sport', 45, flick, { on: { surface: 'dirt' } }).peak).toBeGreaterThan(drive('sport', 45, flick).peak);
  });

  it('turns left exactly as it turns right', () => {
    const mirror: Keys = (t) => flick(t).replace(/[ad]/, (k) => (k === 'a' ? 'd' : 'a'));
    const right = drive('rstron', 55, flick), left = drive('rstron', 55, mirror);
    expect(left.slide.at(-200)!).toBeCloseTo(-right.slide.at(-200)!, 4);
    expect(left.car.body.position.x).toBeCloseTo(-right.car.body.position.x, 3);
  });

  it('throws every four-wheeler side to side without a spin or a roll', () => {
    const slalom: Keys = (t) => (t < 0.35 ? 'a' : t < 1 ? 'd' : t < 1.7 ? 'a' : t < 2.4 ? 'd' : t < 3 ? 'wa' : 'w');
    let driven = 0;
    for (const [id, spec] of labVehicles()) {
      const car = new Car(spec);
      if (!car.takesArcade) continue;
      driven++;
      const r = drive(id as ModelId, Math.min(55, (spec.topSpeed / mph) * 0.8), slalom, { seconds: 5 });
      expect(r.spun, id).toBe(false);
      expect(r.lean, id).toBeLessThan(12);
    }
    expect(driven).toBeGreaterThan(20);
  });

  it('leaves bikes, tracks, the snowmobile, the Formula 88, trailers and AI drivers alone', () => {
    for (const id of ['sportBike', 'mountainBike', 'tank', 'snowmobile', 'formula', 'transporter'] as const) {
      const [a, b] = (['arcade', 'realistic'] as const).map((model) => drive(id, 25, flick, { model, seconds: 2 }).car.body.position);
      expect([a.x, a.z], id).toEqual([b.x, b.z]);
    }
    const [a, b] = (['arcade', 'realistic'] as const).map((model) => drive('sedan', 45, flick, { model, player: false }).car.body.position);
    expect([a.x, a.z]).toEqual([b.x, b.z]);
  });

  it('hands the car back to its tires when the model changes or it stops', () => {
    const { car } = drive('sport', 50, () => 'wd', { seconds: 1 });
    expect(car.wheels.every((w) => w.sideShare === 0)).toBe(true);
    car.handling = 'realistic';
    car.step(dt, flatWorld({}));
    expect(car.wheels.every((w) => w.sideShare === 1)).toBe(true);
    const stopped = drive('sport', 20, () => 's', { seconds: 4 }).car;
    expect(stopped.wheels.every((w) => w.sideShare === 1)).toBe(true);
  });
});

describe('the Driving Model setting', () => {
  const memory = (saved: object) => {
    const map = new Map([['anything-simulator:settings', JSON.stringify(saved)]]);
    return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
  };

  it('starts on Default, keeps each pick, and carries the old Driving Aids choice over', () => {
    expect(loadSettings(memory({}), '').drivingModel).toBe('default');
    expect(loadSettings(memory({ drivingAids: 'enabled' }), '').drivingModel).toBe('default');
    expect(loadSettings(memory({ drivingAids: 'disabled' }), '').drivingModel).toBe('unassisted');
    expect(loadSettings(memory({ drivingAids: 'disabled', drivingModel: 'realistic' }), '').drivingModel).toBe('realistic');
    expect(loadSettings(memory({ drivingModel: 'sideways' }), '').drivingModel).toBe('default');
    expect(loadSettings(memory({}), '?driving=realistic').drivingModel).toBe('realistic');
    for (const drivingModel of drivingModels) {
      const store = memory({ heliFlight: 'pro' });
      saveSettings(store, { ...loadSettings(store, ''), drivingModel });
      expect(loadSettings(store, '', { touch: true })).toMatchObject({ drivingModel, heliFlight: 'pro' });
    }
  });

  it('sets the car you drive and every other parked one, at once and at speed', () => {
    const game = testGame();
    game.resume();
    game.enterVehicle('sedan');
    hold(game, ['KeyW'], 2);
    const car = game.car!, speed = car.speed;
    expect([game.drivingModel, car.handling]).toEqual(['realistic', 'realistic']);
    game.drivingModel = 'default';
    expect(game.car).toBe(car);
    expect(car.speed).toBe(speed);
    expect([car.handling, car.aids]).toEqual(['arcade', defaultAids(true)]);
    game.step(1 / 60, new Set(['KeyW']));
    expect(car.arcade).toBe(true);
    game.parkExtra({ id: 'extra', model: 'rstron', x: 15, z: 10, yaw: 0 });
    expect((game.entry('extra')!.physics as Car).handling).toBe('arcade');
    game.drivingModel = 'unassisted';
    expect([car.handling, car.aids]).toEqual(['realistic', defaultAids(false)]);
  });
});
