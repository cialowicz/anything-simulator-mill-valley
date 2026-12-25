// Settings → Driving Model (specs/82-driving-model.md), played as a player would.
import { expect, test, type Page } from '@playwright/test';
import { advanceTime, captureMouse, driveFor, openSettings, skipDrawing, startPlaying } from './controls';

type GamePage = { simulator: { game: import('../../src/gameplay/simulation').Simulation; camera?: unknown } };

/** Sets the lab's RS Tron rolling down the base's runway at 58 mph and flicks it right. */
async function flick(page: Page) {
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: GamePage['simulator'] & { world: import('../../src/world/map').MillValley } }).simulator;
    if (game.mode !== 'lab-rstron') game.enterVehicle('lab-rstron');
    const [a, b] = world.airfields.find((f) => f.military)!.centerline;
    const dx = b.x - a.x, dz = b.z - a.z, car = game.car!;
    car.place(game.world, a.x + dx * 0.4, a.z + dz * 0.4, Math.atan2(-dx, -dz) + 0.35);
    car.resetState();
    car.body.wake();
    car.body.velocity = car.body.forward.scale(26);
    const trace = ((window as unknown as { slide: number[] }).slide = [] as number[]);
    const step = game.step.bind(game);
    game.step = (...args) => {
      step(...args);
      const v = car.body.velocity;
      trace.push((Math.atan2(-v.dot(car.body.right), v.dot(car.body.forward)) * 180) / Math.PI);
    };
  });
  await driveFor(page, ['a'], 352);
  await driveFor(page, ['d'], 352);
  await driveFor(page, ['w', 'd'], 1200);
  await driveFor(page, ['w'], 1200);
  return page.evaluate(() => {
    const { slide } = window as unknown as { slide: number[] };
    const { game } = (window as unknown as GamePage).simulator;
    delete (game as { step?: unknown }).step;
    return { peak: Math.max(...slide), last: slide.at(-1)!, model: game.drivingModel, arcade: game.car!.arcade };
  });
}

test('flicks the RS Tron into a slide on Default, and holds its line on Realistic picked in Settings', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&lab');
  await skipDrawing(page);
  const fun = await flick(page);
  expect(fun).toMatchObject({ model: 'default', arcade: true });
  expect(fun.peak).toBeGreaterThan(15);
  expect(fun.peak).toBeLessThan(50);
  expect(Math.abs(fun.last)).toBeLessThan(5);

  await page.keyboard.press('Escape');
  await openSettings(page);
  const picker = page.getByRole('combobox', { name: 'Driving Model' });
  await expect(picker).toHaveValue('default');
  await picker.selectOption({ label: 'Realistic' });
  await captureMouse(page, 'Resume');
  await advanceTime(page, 200);
  const real = await flick(page);
  expect(real).toMatchObject({ model: 'realistic', arcade: false });
  expect(real.peak).toBeLessThan(fun.peak / 2);
});

test('keeps the rear of a car in line when it weaves at 15 mph on Default', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&lab');
  await skipDrawing(page);
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: GamePage['simulator'] & { world: import('../../src/world/map').MillValley } }).simulator;
    game.enterVehicle('lab-rstron');
    const [a, b] = world.airfields.find((f) => f.military)!.centerline;
    const dx = b.x - a.x, dz = b.z - a.z, car = game.car!;
    car.place(game.world, a.x + dx * 0.4, a.z + dz * 0.4, Math.atan2(-dx, -dz));
    car.resetState();
    car.body.wake();
    car.body.velocity = car.body.forward.scale(6.7);
    const seen = ((window as unknown as { weave: { rear: number; yaw: number } }).weave = { rear: 0, yaw: 0 });
    const axle = Math.max(...car.wheels.map((w) => w.rest.z));
    const step = game.step.bind(game);
    game.step = (...args) => {
      step(...args);
      const v = car.body.velocity, turn = car.body.angular.dot(car.body.up);
      if (v.length() < 3) return;
      seen.rear = Math.max(seen.rear, (Math.abs(Math.atan2(v.dot(car.body.right) + turn * axle, v.dot(car.body.forward))) * 180) / Math.PI);
      seen.yaw = Math.max(seen.yaw, Math.abs(turn));
    };
  });
  for (const key of ['a', 'd', 'a', 'd']) await driveFor(page, [key], 500);
  const { rear, yaw, arcade } = await page.evaluate(() => ({
    ...(window as unknown as { weave: { rear: number; yaw: number } }).weave,
    arcade: (window as unknown as GamePage).simulator.game.car!.arcade,
  }));
  expect(arcade).toBe(true);
  expect(yaw).toBeGreaterThan(0.5); // it did weave
  expect(rear).toBeLessThan(15);
});

test('a save from Driving Aids carries over: Disabled becomes Realistic (No Aids)', async ({ page, browserName }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('anything-simulator:settings')) localStorage.setItem('anything-simulator:settings', JSON.stringify({ quality: 'low', drivingAids: 'disabled' }));
  });
  await startPlaying(page, browserName, '?traffic=off');
  await skipDrawing(page);
  await page.keyboard.press('e');
  await advanceTime(page, 250);
  const car = () => page.evaluate(() => {
    const { game } = (window as unknown as GamePage).simulator;
    return { handling: game.car!.handling, aids: Object.values(game.car!.aids).filter(Boolean).length };
  });
  expect(await car()).toEqual({ handling: 'realistic', aids: 0 });
  await page.keyboard.press('Escape');
  await openSettings(page);
  await expect(page.getByRole('combobox', { name: 'Driving Model' })).toHaveValue('unassisted');
});
