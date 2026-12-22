import { expect, test } from '@playwright/test';
import { specs } from '../../src/gameplay/vehicles';
import { advanceTime, captureMouse, drawNow, skipDrawing, startPlaying } from './controls';

type Racing = {
  simulator: {
    game: import('../../src/gameplay/simulation').Simulation;
    world: import('../../src/world/map').MillValley;
    app: import('playcanvas').AppBase;
    audio: import('../../src/audio/sound').SoundSystem;
  };
};

/** Notes every bang out of your exhaust from now on, sharp or not, muted too. Returns a way to read them. */
async function listen(page: import('@playwright/test').Page) {
  await page.evaluate(() => {
    const w = window as unknown as Racing & { bangs: { size: number; sharp?: boolean }[] }, { audio } = w.simulator;
    const play = audio.backfire.bind(audio);
    w.bangs = [];
    audio.backfire = (size, sharp) => {
      if (size > 0) w.bangs.push({ size, sharp });
      play(size, sharp);
    };
  });
  return () => page.evaluate(() => (window as unknown as { bangs: { size: number; sharp?: boolean }[] }).bangs);
}

test('Formula exhausts flame on a shift and off the gas, and the floor sparks under braking', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&at=Lagunitas-Ridge');
  await skipDrawing(page);
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Activities' }).click();
  await page.getByRole('button', { name: 'Garage: Formula racing' }).click();
  await page.locator('#formula-garage [data-drive="practice"]').click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game, world, audio } = (window as unknown as Racing).simulator;
    audio.volume = 0;
    const p = world.lagunitas!.lap.at(635);
    game.time += 2;
    game.car!.place(world, p.x, p.z, p.yaw, p.y + 1.5);
    game.center();
  });
  await advanceTime(page, 400);
  const visible = () => page.evaluate(() => {
    const { app } = (window as unknown as Racing).simulator;
    const e = app.root.findByName('Formula sparks and flames') as import('playcanvas').Entity | null;
    if (!e) return -1;
    return e.enabled ? e.render!.meshInstances[0].mesh!.primitive[0].count : 0;
  });
  expect(await visible()).toBe(0);
  await page.keyboard.down('w');
  for (let i = 0; i < 70 && (await visible()) === 0; i++) await advanceTime(page, 80);
  // Two fireballs, with their glows and a few embers.
  expect(await visible()).toBeGreaterThan(400);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('exhaust.png') });
  // Up near the top of third gear.
  const speed = () => page.evaluate(() => (window as unknown as Racing).simulator.game.car!.speed);
  for (let i = 0; i < 90 && (await speed()) < 0.63 * specs.formula.topSpeed * 0.78; i++) await advanceTime(page, 64);
  await page.keyboard.up('w');
  // Off the gas at high revs it pops a few times (specs/86-rally-cars.md#lifting-off).
  const bangs = await listen(page);
  await advanceTime(page, 700);
  expect((await bangs()).length).toBeGreaterThanOrEqual(3);
  await page.keyboard.down('s');
  await advanceTime(page, 160);
  expect(await visible()).toBeGreaterThan(100);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('sparks.png') });
  await page.keyboard.up('s');
  await page.keyboard.press('Escape');
  const frozen = await visible();
  await advanceTime(page, 800);
  expect(await visible()).toBe(frozen);
  await captureMouse(page, 'Resume');
  await page.keyboard.press('v');
  await advanceTime(page, 80);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('cockpit.png') });
  // The last sparks and embers go out within a second or so.
  await advanceTime(page, 1200);
  expect(await visible()).toBe(0);
  await page.keyboard.press('Delete');
  await advanceTime(page, 100);
  expect(await visible()).toBe(0);
  await page.keyboard.press('e');
  await expect(page.locator('#formula-garage')).toBeVisible();
  expect(await visible()).toBe(-1);
});

test('a Formula 88 from the pit board flashes and sparks too, out of any race', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&at=Lagunitas-Ridge');
  await skipDrawing(page);
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Activities' }).click();
  await page.getByRole('listitem').filter({ hasText: 'Lap times in any vehicle' }).getByRole('button', { name: 'Choose' }).click();
  await page.locator('#pit-board [data-model=formula]').click();
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game, world } = (window as unknown as Racing).simulator;
    const p = world.lagunitas!.lap.at(635);
    game.car!.place(world, p.x, p.z, p.yaw, p.y + 1.5);
    game.center();
  });
  await advanceTime(page, 400);
  const visible = () => page.evaluate(() => {
    const e = (window as unknown as Racing).simulator.app.root.findByName('Formula sparks and flames') as import('playcanvas').Entity | null;
    return e ? (e.enabled ? e.render!.meshInstances[0].mesh!.primitive[0].count : 0) : -1;
  });
  expect(await visible()).toBe(0);
  const bangs = await listen(page);
  await page.keyboard.down('w');
  for (let i = 0; i < 70 && (await visible()) === 0; i++) await advanceTime(page, 80);
  // Two fireballs, with their glows and a few embers, and a sharp bang.
  expect(await visible()).toBeGreaterThan(400);
  expect((await bangs())[0]).toEqual({ size: 1, sharp: true });
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('road-exhaust.png') });
  await advanceTime(page, 2200);
  await page.keyboard.up('w');
  await page.keyboard.down('s');
  await advanceTime(page, 160);
  expect(await visible()).toBeGreaterThan(100);
  await page.keyboard.up('s');
  // Flat out, the floor scrapes along the road.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as Racing).simulator;
    const p = world.lagunitas!.lap.at(700), { body } = game.car!;
    game.car!.place(world, p.x, p.z, p.yaw, p.y + 1.5);
    body.wake();
    body.velocity = body.forward.scale(70);
  });
  await page.keyboard.down('w');
  let most = 0;
  for (let i = 0; i < 16; i++) {
    await advanceTime(page, 80);
    const now = await visible();
    if (now > most && now > 60) {
      most = now;
      await drawNow(page);
      await page.screenshot({ path: test.info().outputPath('road-sparks.png') });
    }
  }
  expect(most).toBeGreaterThan(60);
  await page.keyboard.up('w');

  // Out of it, nothing's left behind.
  await page.evaluate(() => {
    const { body } = (window as unknown as Racing).simulator.game.car!;
    body.velocity = body.velocity.scale(0);
  });
  await page.keyboard.press('e');
  await advanceTime(page, 1200);
  expect(await visible()).toBe(-1);
});
