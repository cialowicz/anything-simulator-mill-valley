import { expect, test, type Page } from '@playwright/test';
import { advanceTime, driveFor, skipDrawing, startPlaying } from './controls';

type Simulator = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
};

async function ride(page: Page, model: 'dirtBike' | 'mountainBike' | 'sportBike') {
  await page.evaluate(model => {
    const { game, world } = (window as unknown as { simulator: Simulator }).simulator;
    if (game.current) game.goHome(game.current);
    if (!game.enterVehicle('lab-' + model)) throw new Error(model);
    const [a, b] = world.airfields[0].centerline;
    const car = game.car!;
    car.place(game.world, a.x + (b.x - a.x) * 0.1, a.z + (b.z - a.z) * 0.1, Math.atan2(a.x - b.x, a.z - b.z));
    car.body.wake();
    car.body.velocity = car.body.forward.scale(model === 'sportBike' ? 0 : 8);
  }, model);
  if (model !== 'sportBike') await driveFor(page, ['w'], 160);
}

test('the sport bike reaches 60 mph in 3.6–4 seconds and meters a brake tap on pavement', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&lab');
  await skipDrawing(page);
  await ride(page, 'sportBike');
  const read = () => page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Simulator }).simulator;
    const bike = game.car!;
    return {
      speed: bike.speed / 0.44704, pedal: bike.controls.brake,
      path: -bike.pathRate / bike.speed,
      paved: bike.wheels.every(w => w.contact && w.surface === 'pavement'),
    };
  });
  await driveFor(page, ['w'], 3600);
  expect((await read()).speed).toBeLessThan(60);
  await driveFor(page, ['w'], 400);
  expect((await read()).speed).toBeGreaterThan(60);
  await driveFor(page, ['d'], 800);
  const entry = await read();
  expect(entry.path).toBeGreaterThan(0);
  await driveFor(page, ['s', 'd'], 96);
  const tap = await read();
  expect(tap.paved).toBe(true);
  expect(tap.pedal).toBeGreaterThan(0.2);
  expect(tap.pedal).toBeLessThan(0.5);
  expect(tap.path).toBeGreaterThan(0.94 * entry.path);
  await driveFor(page, ['s', 'd'], 256);
  expect((await read()).pedal).toBe(1);
});

const sample = (page: Page) => page.evaluate(() => {
  const { game } = (window as unknown as { simulator: Simulator }).simulator;
  const bike = game.car!;
  const tire = (front: boolean) => {
    const [a, b] = bike.wheels.filter(w => w.front === front);
    return {
      same: a.rate === b.rate && a.spin === b.spin,
      rate: a.rate,
      load: a.load + b.load,
      thrust: a.rotation!.fx + b.rotation!.fx,
      slip: [a.rotation!.ratio, b.rotation!.ratio],
    };
  };
  return { front: tire(true), rear: tire(false), up: bike.body.up.y, handbrake: bike.controls.handbrake };
});

test('Space locks and releases the dirt bike rear wheel but lets the mountain bike hop', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&lab');
  await skipDrawing(page);
  await ride(page, 'dirtBike');
  await driveFor(page, ['Space'], 96);
  const locked = await sample(page);
  expect(locked.handbrake).toBe(true);
  expect(locked.front.rate).toBeGreaterThan(0);
  expect(locked.rear.rate).toBe(0);
  expect(locked.rear.thrust).toBeLessThan(0);
  await driveFor(page, ['w'], 256);
  const powered = await sample(page);
  expect(powered.rear.rate).toBeGreaterThan(0);
  expect(powered.rear.thrust).toBeGreaterThan(0);

  await ride(page, 'mountainBike');
  await driveFor(page, ['Space'], 144);
  const airborne = await sample(page);
  expect(airborne.handbrake).toBe(false);
  for (const tire of [airborne.front, airborne.rear]) {
    expect(tire.load).toBe(0);
    expect(tire.rate).toBeGreaterThan(0);
    expect(tire.thrust).toBe(0);
    expect(tire.slip).toEqual([null, null]);
  }
  await advanceTime(page, 1600);
  const landed = await sample(page);
  expect(landed.front.load).toBeGreaterThan(0);
  expect(landed.rear.load).toBeGreaterThan(0);
  for (const s of [locked, powered, airborne, landed]) {
    expect(s.front.same && s.rear.same).toBe(true);
    expect(s.up).toBeGreaterThan(0.95);
  }
});
