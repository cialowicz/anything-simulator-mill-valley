// Any vehicle in the pit lane at Lagunitas Ridge (specs/83-ridge-lap-times.md#any-vehicle-in-the-pit-lane), on the real map.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { HotLaps, LapBook, lapRules, timedCar } from '../../src/gameplay/hot-laps';
import { Simulation } from '../../src/gameplay/simulation';
import { carChoices } from '../../src/gameplay/your-car';
import { parseMap } from '../../src/world/map';
import { readTerrain } from './map-files';

const bin = readTerrain();
const map = parseMap(JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')), bin.slice().buffer as ArrayBuffer);
const course = map.lagunitas!;
const layout = millValleyLayout(map);

let game: Simulation;
beforeEach(() => {
  game = new Simulation(map, layout);
  game.resume();
  game.place(course.board);
});
const run = (seconds: number, keys: string[] = []) => {
  for (let t = 0; t < seconds; t += 1 / 60) game.step(1 / 60, new Set(keys));
};

describe('any vehicle in the pit lane', () => {
  it('puts you in each one, clear of everything, facing the way out', () => {
    for (const { model, name } of carChoices()) {
      expect(game.takeOut(model, course.pitLane), name).toBe(true);
      const e = game.current!;
      expect(e.model, name).toBe(model);
      const on = course.lap.project(e.physics.body.position.x, e.physics.body.position.z)!;
      expect(on.s, name).toBeGreaterThan(480);
      expect(on.s, name).toBeLessThan(lapRules.line - 10);
      expect(e.physics.body.forward.x * on.dx + e.physics.body.forward.z * on.dz, name).toBeGreaterThan(0.99);
      run(1);
      expect(e.condition, name).toBe(100);
      expect(Math.abs(e.physics.speed), name).toBeLessThan(0.5);
    }
  });

  it('drives out of the lane and starts a lap at the line', () => {
    for (const model of ['sport', 'bus', 'transporter', 'dirtBike'] as const) {
      game.takeOut(model, course.pitLane);
      const laps = new HotLaps(course.lap, new LapBook());
      for (let t = 0; t < 25 && !laps.running; t += 1 / 60) {
        run(1 / 60, ['KeyW']);
        laps.step(game.time, timedCar(game));
      }
      expect(laps.running, model).toBe(true);
      expect(game.current!.condition, model).toBe(100);
    }
  });

  it('takes the last one away, and keeps you clear of whatever stands there', () => {
    game.takeOut('sport', course.pitLane);
    const first = game.current!.id;
    game.takeOut('bus', course.pitLane);
    expect(game.entry(first)).toBeUndefined();
    // Somebody's car left in the first place: the next takes another.
    const bus = game.current!.physics.body.position;
    game.dropVehicle(game.current!);
    game.place({ ...course.board, yaw: 0 });
    game.parkExtra({ id: 'in-the-way', model: 'pickup', x: bus.x, z: bus.z, yaw: 0 });
    expect(game.takeOut('coupe', course.pitLane)).toBe(true);
    const at = game.current!.physics.body.position;
    expect(Math.hypot(at.x - bus.x, at.z - bus.z)).toBeGreaterThan(5);
  });

  it('puts it back in the pit lane, repaired, on a reset', () => {
    game.takeOut('sport', course.pitLane);
    const e = game.current!, home = { ...e.physics.body.position };
    run(4, ['KeyW']);
    e.condition = 40;
    game.reset();
    expect(game.current).toBe(e);
    expect(e.condition).toBe(100);
    expect(Math.hypot(e.physics.body.position.x - home.x, e.physics.body.position.z - home.z)).toBeLessThan(0.5);
  });

  it('is one of your own, gone once you have left it behind', () => {
    game.takeOut('sport', course.pitLane);
    const e = game.current!;
    expect(game.isOwnVehicle(e)).toBe(true);
    game.travel(layout.start);
    game.eye = null;
    run(3);
    expect(game.entry(e.id)).toBeUndefined();
  });

  it('won’t with the police after you', () => {
    game.wanted = { state: 'chase', jailed: false } as never;
    expect(game.takeOut('sport', course.pitLane)).toBe(false);
    expect(game.current).toBeUndefined();
  });

  it('keeps the board out of the way of the cars', () => {
    const { x, y, z } = course.board;
    expect(map.solid(x, z, 0.4, y + 0.2, y + 1.8)).toBeFalsy();
    expect(map.ground(x, z, y + 1).surface).toBe('pavement');
    for (const v of layout.vehicles) expect(Math.hypot(v.x - x, v.z - z), v.id).toBeGreaterThan(4);
  });
});

describe('what is timed', () => {
  it('is the car you drive, not what you walk, fly, sail or ride in', () => {
    expect(timedCar(game)).toBeNull();
    game.takeOut('sport', course.pitLane);
    expect(timedCar(game)).toMatchObject({ key: 'sport:realistic', trailer: 0 });
    game.drivingModel = 'default';
    run(0.1);
    expect(timedCar(game)!.key).toBe('sport');
    game.current!.burnt = true;
    expect(timedCar(game)!.wrecked).toBe(true);
    game.takeOut('transporter', course.pitLane);
    game.car!.trailer!.angle = 0.2;
    expect(timedCar(game)).toMatchObject({ key: 'transporter', trailer: 0.2 });
  });
});
