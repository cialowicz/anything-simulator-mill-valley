// The rally cars (specs/86-rally-cars.md): both wait at a stage's start, come back when you go
// there again, and drive.
import { expect, test, type Page } from '@playwright/test';
import type { Simulation } from '../../src/gameplay/simulation';
import { specs } from '../../src/gameplay/vehicles';
import type { MillValley } from '../../src/world/map';
import { advanceTime, drawNow, driveFor, openSettings, skipDrawing, startPlaying, state } from './controls';

type GamePage = { simulator: { app: import('playcanvas').AppBase; audio: import('../../src/audio/sound').SoundSystem; game: Simulation; world: MillValley } };

/** How far each stage car stands from its spot, and its condition. */
const cars = (page: Page) =>
  page.evaluate(() => {
    const { game } = (window as unknown as GamePage).simulator;
    return ['trial-rockspring-car', 'trial-rockspring-car-2'].map((id) => {
      const e = game.vehicles.find((v) => v.id === id)!, home = game.layout.vehicles.find((v) => v.id === id)!;
      const { position } = e.physics.body;
      return { model: e.model, name: e.spec.name, off: Math.hypot(position.x - home.x, position.z - home.z), condition: e.condition };
    });
  });

/** From the pause menu to the stage's start. */
async function goToStage(page: Page) {
  await page.keyboard.press('Escape');
  await openSettings(page);
  await page.getByRole('tab', { name: 'Activities' }).click();
  await page.getByRole('listitem').filter({ hasText: 'Rock Spring Drop' }).getByRole('button', { name: 'Go' }).click();
  await advanceTime(page, 1200);
}

test('both rally cars wait at a stage’s start and come back to it', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await goToStage(page);
  const [grpb, wrc] = await cars(page);
  expect(grpb).toMatchObject({ model: 'grpb', name: 'GRP-B', condition: 100 });
  expect(wrc).toMatchObject({ model: 'wrc', name: 'WR-C', condition: 100 });
  expect(Math.max(grpb.off, wrc.off)).toBeLessThan(0.5);

  // Into the GRP-B, which you land beside, and off in it: 40 mph in a couple of seconds.
  await page.keyboard.press('e');
  await advanceTime(page, 1500);
  expect((await state(page)).mode).toBe('trial-rockspring-car');
  await page.evaluate(() => {
    const { game, world } = (window as unknown as GamePage).simulator;
    // On the circuit's main straight, well clear of the sports car in the pit lane.
    const { x, z, yaw } = world.lagunitas!.lap.at(660);
    game.car!.place(world, x, z, yaw);
    game.car!.body.wake();
  });
  await driveFor(page, ['w'], 2200);
  expect(await page.evaluate(() => (window as unknown as GamePage).simulator.game.car!.speed)).toBeGreaterThan(17);
  // Brakes, then Space to stop: S on its own would go on into reverse.
  await driveFor(page, ['s'], 1200);
  await driveFor(page, [' '], 2500);

  // Leave it there. Back at the stage, both stand ready again.
  await page.keyboard.press('e');
  await advanceTime(page, 1500);
  expect((await state(page)).mode).toBe('foot');
  expect((await cars(page))[0].off).toBeGreaterThan(100);
  await goToStage(page);
  for (const car of await cars(page)) expect(car.off, car.name).toBeLessThan(0.5);

  // Round to the WR-C, and into it.
  await page.evaluate(() => {
    const { game } = (window as unknown as GamePage).simulator;
    const { position, right } = game.vehicles.find((v) => v.id === 'trial-rockspring-car-2')!.physics.body;
    game.walker.x = position.x + right.x * 1.9;
    game.walker.z = position.z + right.z * 1.9;
  });
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 1500);
  expect((await state(page)).mode).toBe('trial-rockspring-car-2');
});

for (const model of ['grpb', 'wrc'] as const)
  test(`the ${specs[model].name} barks flames out of its exhaust at a shift and off the gas`, async ({ page, browserName }) => {
    test.setTimeout(120_000);
    await startPlaying(page, browserName, '?quality=low&traffic=off&at=Lagunitas-Ridge');
    await skipDrawing(page);
    await page.evaluate((model) => {
      const { game, world } = (window as unknown as GamePage).simulator;
      game.takeOut(model, world.lagunitas!.pitLane);
      const { x, z, yaw } = world.lagunitas!.lap.at(660);
      game.car!.place(world, x, z, yaw);
      game.car!.body.wake();
    }, model);
    /** The speed, and the points in the flame drawn, 0 without one. */
    const now = () =>
      page.evaluate(() => {
        const { game, app } = (window as unknown as GamePage).simulator;
        const flames = app.root.findByName('Exhaust flames') as import('playcanvas').Entity | null;
        return { speed: game.car!.speed, flame: flames?.enabled ? flames.render!.meshInstances[0].mesh!.primitive[0].count : 0 };
      });
    await advanceTime(page, 200);
    expect((await now()).flame).toBe(0);
    await page.keyboard.down('w');
    let seen = await now();
    while (!seen.flame && seen.speed < 25) {
      await advanceTime(page, 48);
      seen = await now();
    }
    // Into second at about 35 mph: one tailpipe's flame.
    expect(seen.flame).toBeGreaterThan(100);
    expect(seen.speed).toBeGreaterThan(14);
    expect(seen.speed).toBeLessThan(20);
    await drawNow(page);
    await page.screenshot({ path: test.info().outputPath(`${model}-flame.png`) });
    // Out again well before the next shift, but for an ember or two.
    await advanceTime(page, 450);
    expect((await now()).flame).toBeLessThan(60);
    // Let go high in second gear, and it pops a few more times.
    const high = 0.45 * specs[model].topSpeed * 0.75;
    for (let i = 0; i < 60 && (await now()).speed < high; i++) await advanceTime(page, 48);
    await page.keyboard.up('w');
    await page.evaluate(() => {
      const w = window as unknown as GamePage & { bangs: number[] }, { audio } = w.simulator, play = audio.backfire.bind(audio);
      w.bangs = [];
      audio.backfire = (size, sharp) => {
        if (size > 0) w.bangs.push(size);
        play(size, sharp);
      };
    });
    // Long enough for the last ember to go out as well.
    await advanceTime(page, 1600);
    expect((await page.evaluate(() => (window as unknown as { bangs: number[] }).bangs)).length).toBeGreaterThanOrEqual(2);
    expect((await now()).flame).toBe(0);
  });
