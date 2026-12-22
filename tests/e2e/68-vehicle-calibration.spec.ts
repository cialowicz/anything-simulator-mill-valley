import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { advanceTime, driveFor, openSettings, skipDrawing, startPlaying } from './controls';

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
  vehicles: Map<string, import('../../src/engine/actors').PlayerVehicleActor>;
};

// The first fire road, edge 1933. The bench looks from point 0 toward point 3.
const start = {
  x: -3856.404327488309,
  z: -4542.603960367493,
  yaw: Math.atan2(3860.934873463997 - 3856.404327488309, 4546.396931298871 - 4542.603960367493),
};

test('the dirt bike stops upright on the first fire road and switching bikes preserves the saved aids', async ({ page, browserName }) => {
  test.setTimeout(180000);
  for (const enabled of [true, false]) {
    await startPlaying(page, browserName, '?quality=low&traffic=off');
    await skipDrawing(page);
    await page.evaluate(({ x, z, yaw }) => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      game.enterVehicle('dirtBike');
      const car = game.car!;
      car.place(game.world, x, z, yaw);
      car.body.wake();
      car.body.velocity = car.body.forward.scale(8);
    }, start);
    await page.keyboard.press('o');
    await driveFor(page, ['s'], 300);
    const stopped = await page.evaluate(() => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      const car = game.car!;
      const speed = car.speed;
      // S selects reverse at walking pace. Keep the same full pedal through
      // standstill to measure a service-brake stop on the actual game map.
      car.controls = { brake: 1, throttle: 0, handbrake: false, steer: 0 };
      let still = 0,
        minUp = 1;
      for (let i = 0; i < 11.7 * 120 && still < 60; i++) {
        car.step(1 / 120, game.world);
        minUp = Math.min(minUp, car.body.up.y);
        still = car.body.velocity.length() < 0.3 ? still + 1 : 0;
      }
      return { speed, still, minUp, model: car.spec.style, physical: car.wheels.every(w => w.physical), flags: Object.values(car.aids) };
    });
    expect(stopped.speed).toBeLessThan(8);
    expect(stopped.speed).toBeGreaterThan(1);
    expect(stopped.minUp).toBeGreaterThan(0.5);
    expect(stopped.still).toBe(60);
    expect(stopped.model).toBe('dirtBike');
    expect(stopped.physical).toBe(true);
    expect(stopped.flags).toEqual(Array(5).fill(enabled));
    await expect(page.locator('#vehicle-lab')).toBeHidden();
    // On the same grade, lift one sample of the rear tire off the road.
    // The supported half must hold the physical wheel with the shared brake.
    const hold = await page.evaluate(({ x, z, yaw }) => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      const car = game.car!;
      car.place(game.world, x, z, yaw);
      car.resetState();
      car.body.wake();
      car.controls = { brake: 1, throttle: 0, steer: 0, handbrake: false };
      const [air, ground] = car.wheels.filter(w => !w.front);
      air.stowed = true;
      car.step(1 / 120, game.world);
      air.stowed = false;
      return { airForce: air.rotation!.fx, grip: Math.abs(ground.rotation!.fx) / ground.load, rate: ground.rate };
    }, start);
    expect(hold.airForce).toBe(0);
    expect(hold.grip).toBeGreaterThan(0.05);
    expect(hold.rate).toBe(0);
    const next = await page.evaluate(() => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      game.enterVehicle('bmx');
      return [game.car!.spec.style, game.car!.wheels.every(w => w.physical), ...Object.values(game.car!.aids)];
    });
    expect(next).toEqual(['bmx', true, ...Array(5).fill(enabled)]);
    await page.keyboard.press('Escape');
    await openSettings(page);
    const picker = page.getByRole('combobox', { name: 'Driving Model' });
    await expect(picker).toHaveValue(enabled ? 'default' : 'unassisted');
    if (enabled) await picker.selectOption('unassisted');
  }
});

test('the drawn dirt bike changes lean with the path and recovers on exit', async ({ page, browserName }) => {
  test.setTimeout(120000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    game.enterVehicle('dirtBike');
    const [a, b] = world.airfields[0].centerline;
    const car = game.car!;
    car.place(game.world, a.x + (b.x - a.x) * 0.1, a.z + (b.z - a.z) * 0.1, Math.atan2(a.x - b.x, a.z - b.z));
    car.body.wake();
    car.body.velocity = car.body.forward.scale(8);
  });
  const sample = () =>
    page.evaluate(() => {
      const { game, vehicles } = (window as unknown as { simulator: Sim }).simulator;
      return { lean: vehicles.get('dirtBike')!.lean, rate: game.car!.pathRate };
    });
  await driveFor(page, ['d'], 450);
  const right = await sample();
  await driveFor(page, ['a'], 650);
  const left = await sample();
  await advanceTime(page, 1000);
  expect(right.rate).toBeLessThan(0);
  expect(right.lean).toBeLessThan(-0.05);
  expect(left.rate).toBeGreaterThan(0);
  expect(left.lean).toBeGreaterThan(0.05);
  expect(Math.abs((await sample()).lean)).toBeLessThan(0.05);
});

test('the offline report shows road-test sources, differences and all bike runs', async ({ page }) => {
  await page.setContent(readFileSync('docs/dynamics-lab/index.html', 'utf8'), { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#t tbody tr')).toHaveCount(35);
  await expect(page.locator('#c-balance circle').first()).toBeAttached();
  await expect(page.locator('#table')).not.toContainText(/Classic|NaN|Infinity/);
  const fleet = page.locator('#fleet details');
  await expect(fleet).toHaveCount(2);
  for (const table of await fleet.all()) {
    if (!(await table.locator('table').isVisible())) await table.locator('summary').click();
    const rows = table.locator('tbody tr');
    await expect(rows).toHaveCount(27);
    await expect(table).not.toContainText(/Failed|NaN|Infinity/);
    for (const row of await rows.all()) {
      const [name, , seconds, , stop, , exitSlip, , radius] = await row.locator('td').allTextContents();
      expect(Number(seconds), name).toBeGreaterThan(0);
      expect(Number(stop), name).toBeGreaterThan(0);
      expect(Number(exitSlip), name).toBeLessThan(3);
      expect(Number(radius), name).toBeGreaterThan(0);
    }
  }
  const tests = page.locator('#road-tests');
  await expect(tests.locator('article')).toHaveCount(3);
  await expect(tests.locator('a[href^="https://"]')).toHaveCount(6);
  await expect(tests.locator('article > .scroll table:not(.radii) tbody tr')).toHaveCount(21);
  await expect(tests.locator('.pedals tbody tr')).toHaveCount(24);
  for (const article of await tests.locator('article').all()) {
    for (const metric of ['70–0 mph', '0–60 mph']) {
      const row = article.locator('tr').filter({ hasText: metric });
      await expect(row.getByText('within', { exact: true })).toHaveCount(2);
    }
    await article.locator('summary').click();
    await expect(article.locator('.pedals')).toBeVisible();
    await expect(article.locator('.pedals')).not.toContainText(/unsettled|NaN|—/);
  }
  const sport = tests.locator('article').filter({ hasText: 'Sports car' });
  await expect(sport.locator('tr').filter({ hasText: '300 ft (g)' }).getByText('within', { exact: true })).toHaveCount(2);
  const turns = sport.locator('.radii tbody tr');
  await expect(turns).toHaveCount(4);
  for (const row of await turns.all()) {
    const [, target, measured, radius] = await row.locator('td').allTextContents();
    expect(Math.abs(Number(measured) / Number(target) - 1)).toBeLessThan(0.02);
    expect(Number(radius)).toBeGreaterThan(0);
  }
  await expect(tests).toContainText('review');
  await expect(tests).toContainText('missing');
  await expect(page.locator('#trails details')).toHaveCount(7);
  await expect(page.locator('#trails tbody tr')).toHaveCount(168);
  await page.locator('#trails summary').first().click();
  await expect(page.locator('#trails tbody tr').first()).toBeVisible();
});

test('only the lab lets a rider toggle aids without changing the saved preference', async ({ page, browserName }) => {
  test.setTimeout(120000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&lab&driving=realistic');
  await skipDrawing(page);
  await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.enterVehicle('lab-dirtBike'));
  await advanceTime(page, 250);
  const strip = page.locator('#vehicle-lab');
  await expect(strip).toContainText('Realistic');
  // Default comes between them, on the way back round to Realistic.
  for (const [label, aids, presses] of [
    ['Realistic (No Aids)', false, 1],
    ['Realistic', true, 2],
  ] as const) {
    for (let i = 0; i < presses; i++) await page.keyboard.press('o');
    await advanceTime(page, 200);
    await expect(strip).toContainText(label);
    await expect(strip).not.toContainText('aren’t tuned');
    const setup = await page.evaluate(() => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      return [game.car!.wheels.every(w => w.physical), game.car!.aids.steering, game.drivingModel];
    });
    expect(setup).toEqual([true, aids, 'realistic']);
  }
});

test('W launches the RS Wagon and S brakes all three road-test cars on the runway', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  // Use the normal keyboard controls, including the change to reverse at walking pace.
  const motion = () =>
    page.evaluate(() => {
      const car = (window as unknown as { simulator: Sim }).simulator.game.car!;
      const { x, z } = car.body.position;
      return { x, z, speed: car.speed, steering: car.steerAngle };
    });
  const mph = 0.44704;
  for (const [model, feet] of [
    ['minivan', 184],
    ['sport', 148],
    ['rs6', 160],
  ] as const) {
    const reset = (speed: number) =>
      page.evaluate(
        ({ model, speed }) => {
          const { game, world } = (window as unknown as { simulator: Sim }).simulator;
          const [a, b] = world.airfields[0].centerline;
          const yaw = Math.atan2(a.x - b.x, a.z - b.z);
          const x = a.x + 0.1 * (b.x - a.x),
            z = a.z + 0.1 * (b.z - a.z);
          const id = 'runway-' + model;
          if (!game.entry(id)) {
            game.parkExtra({ model, id, x, z, yaw });
            game.enterVehicle(id);
          }
          const car = game.car!;
          car.place(game.world, x, z, yaw);
          car.body.wake();
          car.body.velocity = car.body.forward.scale(speed);
          return { x: car.body.position.x, z: car.body.position.z, yaw };
        },
        { model, speed },
      );
    if (model === 'rs6') {
      await reset(0);
      await driveFor(page, ['w'], 3760);
      const speed = (await motion()).speed / mph;
      expect(speed).toBeGreaterThan(60);
      expect(speed).toBeLessThan(66);
    }
    const start = await reset(70 * mph);
    await page.keyboard.down('s');
    let end = await motion();
    for (let i = 0; i < 65 && end.speed > 0.8; i++) {
      await advanceTime(page, 80);
      end = await motion();
    }
    await page.keyboard.up('s');
    expect(Math.abs(end.speed), model).toBeLessThan(1);
    const distance = Math.hypot(end.x - start.x, end.z - start.z);
    expect(Math.abs(distance / (feet * 0.3048) - 1), model).toBeLessThan(0.1);

    const turn = await reset(45 * mph);
    await driveFor(page, ['s', 'd'], 560);
    const exit = await motion();
    const right = (exit.x - turn.x) * Math.cos(turn.yaw) - (exit.z - turn.z) * Math.sin(turn.yaw);
    expect(right, model).toBeGreaterThan(0.5);
    expect(exit.steering, model).toBeGreaterThan(0);
    expect(exit.speed, model).toBeLessThan(45 * mph - 3);
    await page.evaluate(() => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      game.dropVehicle(game.current!);
    });
  }
});

test('the sports car settles into a sustained right turn and straightens on release', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&lab&driving=realistic');
  await skipDrawing(page);
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    game.enterVehicle('lab-sport');
    const car = game.car!;
    const [a, b] = world.airfields.find((field) => field.military)!.centerline;
    const yaw = Math.atan2(a.x - b.x, a.z - b.z);
    // Start left of center on the clear runway before the slalom.
    const x = a.x - 250 * Math.sin(yaw) - 13 * Math.cos(yaw);
    const z = a.z - 250 * Math.cos(yaw) + 13 * Math.sin(yaw);
    car.place(game.world, x, z, yaw);
    car.body.wake();
    car.body.velocity = car.body.forward.scale(13);
  });
  const read = () =>
    page.evaluate(() => {
      const car = (window as unknown as { simulator: Sim }).simulator.game.car!;
      return {
        paved: car.wheels.every((w) => w.contact && w.surface === 'pavement'),
        right: car.wheels.filter((w) => w.front).every((w) => w.steer > 0),
        steering: car.steerAngle,
        g: (-car.pathRate * car.speed) / 9.81,
        speed: car.speed,
      };
    });
  await page.keyboard.down('d');
  await advanceTime(page, 640);
  const entry = await read();
  await advanceTime(page, 2400);
  const held = await read();
  await page.keyboard.up('d');
  for (const sample of [entry, held]) {
    expect(sample.paved).toBe(true);
    expect(sample.right).toBe(true);
    expect(sample.speed).toBeGreaterThan(8);
  }
  expect(entry.g).toBeGreaterThan(1.25);
  expect(held.g).toBeGreaterThan(1);
  expect(held.g).toBeLessThan(1.2);
  await advanceTime(page, 160);
  expect(Math.abs((await read()).steering)).toBeLessThan(0.01);
  await advanceTime(page, 640);
  expect(Math.abs((await read()).g)).toBeLessThan(0.05);
});

function placeOnRunway(page: Page, key: string, speed = 0, offset = 0) {
  return page.evaluate(({ key, speed, offset }) => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const [a, b] = world.airfields.find((field) => field.military)!.centerline;
    const yaw = Math.atan2(a.x - b.x, a.z - b.z);
    if (game.current) game.goHome(game.current);
    if (!game.enterVehicle('lab-' + key)) throw Error(key);
    const car = game.car!;
    car.place(game.world, a.x - 240 * Math.sin(yaw) + offset * Math.cos(yaw), a.z - 240 * Math.cos(yaw) - offset * Math.sin(yaw), yaw);
    car.resetState();
    car.body.wake();
    car.body.velocity = car.body.forward.scale(speed);
  }, { key, speed, offset });
}

test('Space holds a rear-drive launch and lets the driver countersteer immediately', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&lab&driving=realistic');
  await skipDrawing(page);
  await placeOnRunway(page, 'sport', 0, -13);
  const read = () => page.evaluate(() => {
    const car = (window as unknown as { simulator: Sim }).simulator.game.car!;
    return {
      speed: car.speed, angle: car.steerAngle,
      locked: car.controls.handbrake && car.wheels.filter(w => !w.front).every(w => w.rate === 0),
    };
  });
  await page.keyboard.down('w');
  await driveFor(page, ['Space'], 400);
  expect((await read()).speed).toBeCloseTo(0, 4);
  await advanceTime(page, 3520);
  expect((await read()).speed).toBeGreaterThan(21);
  await driveFor(page, ['d'], 480);
  expect((await read()).angle).toBeGreaterThan(0);
  // With D released, an unspent right steering request used to add lock
  // for several frames as soon as Space disabled steering assistance.
  await driveFor(page, ['a', 'Space'], 48);
  const counter = await read();
  expect(counter.locked).toBe(true);
  expect(counter.angle).toBeLessThan(0);
  await page.keyboard.up('w');
});

test('S and A scrub speed in the gravel at Lagunitas Ridge before the barrier', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&lab&driving=realistic');
  await skipDrawing(page);
  for (const model of ['sport', 'formula']) {
    await page.evaluate(model => {
      const { game, world } = (window as unknown as { simulator: Sim }).simulator;
      if (game.current) game.goHome(game.current);
      if (!game.enterVehicle('lab-' + model)) throw Error(model);
      const car = game.car!;
      const p = world.lagunitas!.lap.at(3800, 11.1);
      car.place(game.world, p.x, p.z, p.yaw - 0.1);
      car.resetState();
      car.body.wake();
      car.body.velocity = car.body.forward.scale(18);
    }, model);
    await page.keyboard.down('s');
    await page.keyboard.down('a');
    for (let i = 0; i < 5; i++) {
      await advanceTime(page, 480);
      const result = await page.evaluate(() => {
        const { game, world } = (window as unknown as { simulator: Sim }).simulator;
        const car = game.car!;
        const { x, z } = car.body.position;
        return {
          sand: car.wheels.every(w => w.contact && w.surface === 'sand'),
          offset: world.lagunitas!.lap.project(x, z)!.d, speed: car.body.velocity.length(),
        };
      });
      if (i === 0) expect(result.sand, model).toBe(true);
      // The barrier face is 21.1 m to the right of the centerline.
      expect(result.offset, model).toBeLessThan(19.5);
      if (i === 4) expect(result.speed, model).toBeLessThan(12);
    }
    await page.keyboard.up('a');
    await page.keyboard.up('s');
  }
});

test('large vehicles reach their rated mph on the runway with W', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&lab&driving=realistic');
  await skipDrawing(page);
  // The unit test drives from rest. Use the last stretch here so the
  // city bus can reach the governor before running out of runway.
  for (const [key, target] of [
    ['bus', 70], ['schoolBus', 65], ['plow', 60], ['tractor', 30], ['fireEngine', 65], ['wildland', 60],
  ] as const) {
    await placeOnRunway(page, key, (target - 0.8) * 0.44704, -13);
    await page.keyboard.down('w');
    await advanceTime(page, 6000);
    await expect(page.locator('#speed'), key).toHaveText(`${target} mph`);
    await page.keyboard.up('w');
  }
});

test('S slows the sports car on grass beside the runway', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&lab&driving=realistic');
  await skipDrawing(page);
  await placeOnRunway(page, 'sport', 40 * 0.44704, 50);
  await page.keyboard.down('s');
  await advanceTime(page, 2800);
  await page.keyboard.up('s');
  const result = await page.evaluate(() => {
    const car = (window as unknown as { simulator: Sim }).simulator.game.car!;
    return { speed: car.speed, grass: car.wheels.every(w => w.contact && w.surface === 'grass') };
  });
  expect(result.grass).toBe(true);
  expect(result.speed).toBeGreaterThan(2);
  expect(result.speed).toBeLessThan(7);
});

test('fleet launch order and a recoverable coupe slide with keyboard controls', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&lab&driving=realistic');
  await skipDrawing(page);
  const read = () =>
    page.evaluate(() => {
      const car = (window as unknown as { simulator: Sim }).simulator.game.car!;
      return {
        speed: car.speed,
        slip: Math.abs(Math.atan2(car.body.velocity.dot(car.body.right), car.speed)) * 180 / Math.PI,
        steering: car.steerAngle,
      };
    });

  let previous = 0;
  for (const key of ['bus', 'compact', 'pickup', 'nightcar', 'rstron']) {
    await placeOnRunway(page, key);
    await driveFor(page, ['w'], 2400);
    const { speed } = await read();
    expect(speed, key).toBeGreaterThan(previous + 1);
    previous = speed;
  }
  // Start with the rack already at full lock as in a tight parking exit.
  // The old stability cut held both cars below 2 m/s indefinitely.
  for (const [key, steer] of [['hatchback', 'a'], ['offroad', 'd']] as const) {
    await placeOnRunway(page, key);
    await page.keyboard.down(steer);
    await advanceTime(page, 250);
    await driveFor(page, ['w'], 2200);
    const turning = await read();
    await page.keyboard.up(steer);
    expect(turning.speed, key).toBeGreaterThan(6);
    expect(turning.steering * (steer === 'a' ? -1 : 1), key).toBeGreaterThan(0.1);
    await advanceTime(page, 300);
    expect(Math.abs((await read()).steering)).toBeLessThan(0.01);
  }
  await placeOnRunway(page, 'coupe', 30 * 0.44704);
  await page.keyboard.down('d');
  await page.keyboard.down('w');
  let slide = 0;
  for (let i = 0; i < 9; i++) {
    await advanceTime(page, 160);
    const s = await read();
    expect(s.steering).toBeGreaterThanOrEqual(0);
    slide = Math.max(slide, s.slip);
  }
  expect(slide).toBeGreaterThan(4);
  expect(slide).toBeLessThan(15);
  await page.keyboard.up('d');
  await page.keyboard.up('w');
  await advanceTime(page, 1440);
  expect((await read()).slip).toBeLessThan(3);
});
