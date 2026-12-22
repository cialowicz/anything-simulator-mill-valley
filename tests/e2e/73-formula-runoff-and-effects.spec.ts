import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, drawNow, skipDrawing, startPlaying } from './controls';

type Racing = {
  simulator: {
    game: import('../../src/gameplay/simulation').Simulation;
    world: import('../../src/world/map').MillValley;
    app: import('playcanvas').AppBase;
    audio: { volume: number };
  };
};

test('Formula exhausts flash on a shift and the floor sparks under braking', async ({ page, browserName }) => {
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
  expect(await visible()).toBe(24);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('exhaust.png') });
  await advanceTime(page, 2200);
  await page.keyboard.up('w');
  await page.keyboard.down('s');
  await advanceTime(page, 160);
  expect(await visible()).toBeGreaterThan(24);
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
  await advanceTime(page, 520);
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
  await page.keyboard.down('w');
  for (let i = 0; i < 70 && (await visible()) === 0; i++) await advanceTime(page, 80);
  expect(await visible()).toBe(24);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('road-exhaust.png') });
  await advanceTime(page, 2200);
  await page.keyboard.up('w');
  await page.keyboard.down('s');
  await advanceTime(page, 160);
  expect(await visible()).toBeGreaterThan(24);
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
    if (now > most && now > 24) {
      most = now;
      await drawNow(page);
      await page.screenshot({ path: test.info().outputPath('road-sparks.png') });
    }
  }
  expect(most).toBeGreaterThan(24);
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
