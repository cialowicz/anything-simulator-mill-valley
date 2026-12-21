import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, driveFor, startPlaying, state, openSettings, skipDrawing } from './controls';

test.use({ deviceScaleFactor: 0.5 });

test('the Maluch accelerates, brakes, reverses and stays upright on Miller Avenue', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&driving=realistic');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  const start = await state(page);
  await driveFor(page, ['w'], 3000);
  const moving = await state(page);
  expect(moving.speed).toBeGreaterThan(8);
  expect(Math.hypot(moving.x - start.x, moving.z - start.z)).toBeGreaterThan(10);
  await expect(page.locator('#details')).toContainText('Pavement');
  await driveFor(page, ['s'], 2500);
  expect((await state(page)).speed).toBeLessThan(0.5);
  await driveFor(page, ['s'], 1500);
  expect((await state(page)).speed).toBeLessThan(-0.5);
  await driveFor(page, ['w'], 1200);
  await driveFor(page, ['Space'], 2500);
  await expect(page.locator('#speed')).toHaveText(/^[0-2] mph$/);
  // Still on its wheels.
  const upright = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    return game.current!.physics.body.up.y;
  });
  expect(upright).toBeGreaterThan(0.9);
});

test('the arrow keys drive, steer, brake and reverse', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&driving=realistic');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await driveFor(page, ['ArrowUp'], 2000);
  expect((await state(page)).speed).toBeGreaterThan(5);
  const steer = () =>
    page.evaluate(() => ((window as unknown as { simulator: Sim }).simulator.game.current!.physics as import('../../src/physics/car').Car).steerInput);
  await driveFor(page, ['ArrowLeft'], 100);
  expect(await steer()).toBeLessThan(-0.1);
  await driveFor(page, ['ArrowRight'], 400);
  expect(await steer()).toBeGreaterThan(0.1);
  await driveFor(page, ['ArrowDown'], 4000);
  expect((await state(page)).speed).toBeLessThan(-0.5);
});

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
};

test('D turns the wheel in quicker when slow than at speed, and the Maluch uses the available grip', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&driving=realistic');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  // On the airfield's long runway: flat, paved and open.
  const roll = (speed: number) =>
    page.evaluate((speed) => {
      const { game, world } = (window as unknown as { simulator: Sim }).simulator;
      const [a, b] = world.airfields[0].centerline;
      const car = game.current!.physics as import('../../src/physics/car').Car;
      car.place(game.world, a.x + (b.x - a.x) * 0.2, a.z + (b.z - a.z) * 0.2, Math.atan2(-(b.x - a.x), -(b.z - a.z)));
      car.body.wake();
      car.body.velocity = car.body.forward.scale(speed);
      // Start each run with both the handwheel and the road wheels centered.
      car.resetState();
    }, speed);
  const angle = () => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.car!.steerAngle);
  await roll(2);
  await driveFor(page, ['d'], 100);
  const slow = await angle();
  await roll(28);
  await driveFor(page, ['w', 'd'], 100);
  const fast = await angle();
  expect(fast).toBeGreaterThan(0);
  expect(slow).toBeGreaterThan(fast * 1.8);
  // Measure the bend in the path, so spinning the body can't pass as tighter cornering.
  await roll(15);
  await driveFor(page, ['d'], 2000);
  const { g, grip, rating } = await page.evaluate(() => {
    const car = (window as unknown as { simulator: Sim }).simulator.game.car!;
    return { g: -car.pathRate * car.body.velocity.length() / 9.81, grip: car.spec.grip, rating: car.spec.cornering };
  });
  expect(g).toBeGreaterThan(rating);
  expect(g).toBeLessThan(grip);
});

test('the sports car squeals its rear tires in a slow corner while driving aids limit the slide', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&driving=realistic');
  await skipDrawing(page);
  await advanceTime(page, 160);
  // Into the sports car, then set down on the runway rolling at 10 m/s.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('sport', -1));
  });
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const [a, b] = world.airfields[0].centerline;
    const car = game.current!.physics;
    car.place(game.world, a.x + (b.x - a.x) * 0.2, a.z + (b.z - a.z) * 0.2, Math.atan2(-(b.x - a.x), -(b.z - a.z)));
    car.body.wake();
    car.body.velocity = car.body.forward.scale(10);
  });
  await expect(page.locator('#mode')).toHaveText('Sports car');
  let rear = 0,
    sideways = 0;
  for (let i = 0; i < 10; i++) {
    await driveFor(page, ['w', 'd'], 150);
    const s = await page.evaluate(() => {
      const car = (window as unknown as { simulator: Sim }).simulator.game.current!.physics as import('../../src/physics/car').Car;
      const v = car.body.velocity;
      return {
        rear: car.wheels.filter((w) => !w.front && w.skidding).length,
        sideways: Math.abs(Math.atan2(v.dot(car.body.right), Math.abs(v.dot(car.body.forward)))),
      };
    });
    rear = Math.max(rear, s.rear);
    sideways = Math.max(sideways, s.sideways);
  }
  expect(rear).toBeGreaterThan(0);
  expect(sideways).toBeGreaterThan((3 * Math.PI) / 180);
  expect(sideways).toBeLessThan((10 * Math.PI) / 180);
});

test('the sports car reaches 60 mph in about 4 s from a stop on W', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&driving=realistic');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('sport', -1));
  });
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  await expect(page.locator('#mode')).toHaveText('Sports car');
  // Stopped at the start of the runway, long, flat and paved.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const [a, b] = world.airfields[0].centerline;
    const car = game.current!.physics;
    car.place(game.world, a.x + (b.x - a.x) * 0.05, a.z + (b.z - a.z) * 0.05, Math.atan2(-(b.x - a.x), -(b.z - a.z)));
    car.body.wake();
  });
  await advanceTime(page, 1500);
  await page.keyboard.down('w');
  let t = 0;
  while (t < 6000 && (await state(page)).speed < 26.82) {
    await advanceTime(page, 100);
    t += 100;
  }
  await page.keyboard.up('w');
  expect(t).toBeGreaterThan(3600);
  expect(t).toBeLessThan(4600);
});

test('in a storm the road gets wet: the details say so and the Maluch takes further to stop', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&driving=realistic');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  /** Meters the Maluch takes to stop from 14 m/s with the brake held, from where it stands. */
  const stop = async () => {
    await page.evaluate(() => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      const b = game.car!.body;
      b.wake();
      b.angular = b.angular.scale(0);
      b.velocity = b.forward.scale(14);
    });
    const start = await state(page);
    await page.keyboard.down('s');
    for (let i = 0; i < 40 && (await state(page)).speed > 0.3; i++) await advanceTime(page, 80);
    await page.keyboard.up('s');
    const end = await state(page);
    // Back where it started, for the next stop.
    await page.evaluate(
      ([x, z]) => {
        const { game } = (window as unknown as { simulator: Sim }).simulator;
        const b = game.car!.body;
        const p = b.position.clone();
        p.x = x;
        p.z = z;
        p.y += 0.3;
        b.position = p;
        b.velocity = b.velocity.scale(0);
      },
      [start.x, start.z],
    );
    await advanceTime(page, 400);
    return Math.hypot(end.x - start.x, end.z - start.z);
  };
  await expect(page.locator('#details')).toContainText('Pavement');
  await expect(page.locator('#details')).not.toContainText('Wet');
  const dry = await stop();
  expect(dry).toBeGreaterThan(3);

  await page.keyboard.press('Escape');
  await openSettings(page);
  await page.getByLabel('Weather').selectOption('stormy');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 8000);
  const wetness = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.world.wetness);
  expect(wetness).toBeGreaterThan(0.9);
  await expect(page.locator('#details')).toContainText('Wet pavement');
  const wet = await stop();
  expect(wet).toBeGreaterThan(dry * 1.1);
});

test('the sports car holds a right turn at Lagunitas Ridge through W, lift and W again', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&driving=realistic&at=Lagunitas-Ridge');
  await skipDrawing(page);
  await advanceTime(page, 250);
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  type Sim = { game: import('../../src/gameplay/simulation').Simulation; world: import('../../src/world/map').MillValley };
  const setUp = (approach = false) => page.evaluate(approach => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const p = world.lagunitas!.lap.at(approach ? 1200 : 1225);
    const car = game.car!;
    car.place(world, p.x, p.z, p.yaw);
    car.resetState();
    car.body.velocity = car.body.forward.scale(approach ? 70 * 0.44704 : 24);
    car.body.wake();
  }, approach);
  await setUp();
  await page.keyboard.down('d');
  const read = () => page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const car = game.car!, b = car.body;
    return {
      slip: Math.abs(Math.atan2(b.velocity.dot(b.right), car.speed)) * 180 / Math.PI,
      heading: Math.atan2(b.velocity.x, -b.velocity.z),
      speed: car.speed,
      pedal: car.controls.brake,
      turn: -car.pathRate / car.speed,
      offset: Math.abs(world.lagunitas!.lap.project(b.position.x, b.position.z)!.d),
    };
  });
  await advanceTime(page, 550);
  await driveFor(page, ['w'], 950);
  const on = await read();
  await advanceTime(page, 500);
  const off = await read();
  await driveFor(page, ['w'], 450);
  const back = await read();
  await page.keyboard.up('d');
  for (const sample of [on, off, back]) {
    expect(sample.slip).toBeLessThan(8);
    expect(sample.offset).toBeLessThan(6.5);
    expect(sample.turn).toBeGreaterThan(0.009);
  }
  expect(off.turn).toBeGreaterThan(on.turn * 0.85);

  // Same corner, this time trail-brake with S held alongside D.
  await setUp();
  await page.keyboard.down('d');
  await advanceTime(page, 800);
  const entry = await read();
  await page.keyboard.down('s');
  await advanceTime(page, 100);
  const tap = await read();
  expect(tap.pedal).toBeGreaterThan(0.2);
  expect(tap.pedal).toBeLessThan(0.5);
  expect(tap.turn).toBeGreaterThan(entry.turn * 0.9);
  await advanceTime(page, 650);
  const braking = await read();
  await page.keyboard.up('s');
  await page.keyboard.up('d');
  expect(braking.pedal).toBe(1);
  expect(braking.speed).toBeLessThan(entry.speed - 5);
  expect(braking.turn).toBeGreaterThan(entry.turn * 1.2);
  expect(braking.slip).toBeLessThan(8);
  expect(braking.offset).toBeLessThan(6.5);

  // Brake from 70 mph before asking for steering at about 45 mph.
  await setUp(true);
  await page.keyboard.down('s');
  // Trigger on road speed so the maneuver stays the same as brake pressure changes.
  await advanceTime(page, 800);
  let approach = await read();
  for (let i = 0; i < 10 && approach.speed > 45 * 0.44704; i++) {
    await advanceTime(page, 40);
    approach = await read();
  }
  expect(approach.speed / 0.44704).toBeGreaterThan(40);
  expect(approach.speed / 0.44704).toBeLessThanOrEqual(45);
  await driveFor(page, ['d'], 500);
  const apex = await read();
  await page.keyboard.up('s');
  expect(Math.sin(apex.heading - approach.heading)).toBeGreaterThan(Math.sin(15 * Math.PI / 180));
  expect(apex.speed).toBeLessThan(approach.speed - 3);
  expect(apex.offset).toBeLessThan(6.5);
});
