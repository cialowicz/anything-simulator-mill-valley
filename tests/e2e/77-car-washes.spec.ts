import { expect, test, type Page } from '@playwright/test';
import { advanceTime, drawNow, driveFor, skipDrawing, startPlaying, until } from './controls';

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
  app: import('playcanvas').AppBase;
};

async function approach(page: Page, i: number) {
  await page.evaluate(i => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    (window as unknown as { simulator: { clock: { setting: string } } }).simulator.clock.setting = i ? 'night' : 'noon';
    const s = game.wash.sites[i];
    const distance = i === 1 ? 9.5 : 13;
    const x = s.x + Math.sin(s.yaw)*distance, z = s.z + Math.cos(s.yaw)*distance;
    const entry = game.entry('pickup')!;
    game.travel({ x: x - 4, z, yaw: s.yaw });
    entry.physics.place(world, x, z, s.yaw);
    game.fit(entry, { weapon: 'rockets' });
    entry.loadout!.ammo = 3;
    entry.condition = 25;
    entry.dents.push({ point: [0, 1, -1], normal: [0, 0, 1], depth: 0.16 });
    Object.assign(game.walker, game.entryPoint('pickup', -1));
  }, i);
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  expect((await read(page)).mode).toBe('pickup');
  await page.keyboard.down('w');
  // At Mill Valley, drive well past the yellow stripe before braking.
  await until(page, late => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const site = game.wash.waiting;
    const p = game.car!.body.position;
    return !!site && (!late || Math.hypot(p.x - site.x, p.z - site.z) <= 7);
  }, 4, i === 1, 80);
  await page.keyboard.up('w');
  await page.keyboard.down('Space');
  await until(page, () => !!(window as unknown as { simulator: Sim }).simulator.game.wash.ride, 4, undefined, 100);
  await page.keyboard.up('Space');
  if (i === 1) {
    const start = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.wash.ride?.start.along);
    expect(start).toBeGreaterThan(-8);
  }
}

const read = (page: Page) => page.evaluate(() => {
  const { game, app } = (window as unknown as { simulator: Sim }).simulator;
  const car = game.entry('pickup')!;
  return { mode: game.mode, speed: game.active.speed, condition: car.condition, ammo: car.loadout?.ammo, dents: car.dents.length,
    elapsed: game.wash.ride?.elapsed ?? -1, effects: app.root.findByName('Soap and spray')?.enabled, completed: game.wash.completed };
});

test('drive through both washes, keep ammo, then interrupt a third ride', async ({ page, browserName }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await startPlaying(page, browserName, '?quality=low&traffic=off', async () => {
    await page.getByRole('tab', { name: 'Activities' }).click();
    const panel = page.getByRole('tabpanel', { name: 'Activities' });
    await expect(panel).toContainText('Shineology');
    await expect(panel).toContainText('Mill Valley Car Wash');
    await page.getByRole('tab', { name: 'Locations' }).click();
  });
  await skipDrawing(page);
  for (let i = 0; i < 2; i++) {
    await approach(page, i);
    if (i) await page.keyboard.press('v');
    for (const second of [1, 3, 5.6, 7.3]) {
      await until(page, t => ((window as unknown as { simulator: Sim }).simulator.game.wash.ride?.elapsed ?? -1) >= t, 4, second, 160);
      if (second === 3 || process.env.WASH_SHOTS) await drawNow(page);
      expect(await read(page)).toMatchObject({ condition: 25, ammo: 3, dents: 1, effects: true });
      if (process.env.WASH_SHOTS) await page.screenshot({ path: test.info().outputPath('wash-' + i + '-' + second + '.png') });
    }
    await advanceTime(page, 900);
    expect(await read(page)).toMatchObject({ condition: 100, ammo: 3, dents: 0, effects: false, completed: i+1 });
    await expect(page.locator('#garage')).toBeHidden();
    await driveFor(page, ['w'], 950);
    expect((await read(page)).speed).toBeGreaterThan(1);
  }
  await approach(page, 0);
  expect((await read(page)).effects).toBe(true);
  await page.keyboard.press('e');
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  expect(await read(page)).toMatchObject({ mode: 'foot', condition: 25, effects: false, completed: 2 });
  expect(errors).toEqual([]);
});
