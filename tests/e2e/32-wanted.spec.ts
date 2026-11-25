import { expect, test } from '@playwright/test';
import { advanceTime, driveFor, startPlaying } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  app: import('playcanvas').AppBase;
  vehicles: Map<string, unknown>;
};

test('hit an officer in front of another: wanted, a cruiser with its siren on, busted, the cell, and out again', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 300);
  // The jail cell stands by the station.
  const cell = await page.evaluate(() => {
    const { game, app } = (window as unknown as { simulator: Sim }).simulator;
    return { cell: game.wanted!.cell, drawn: !!app.root.findByName('Jail cell') };
  });
  expect(cell.cell).not.toBeNull();
  expect(cell.drawn).toBe(true);

  // Bat in hand, right in front of the first officer on duty, the second beside them.
  await page.keyboard.press('1');
  await advanceTime(page, 160);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const o = game.police!.officers[0];
    // The officer faces the street (yaw); stand 1.2 m in front of them, facing them.
    Object.assign(game.walker, { x: o.x - Math.sin(o.yaw) * 1.2, z: o.z - Math.cos(o.yaw) * 1.2, y: o.y, yaw: o.yaw + Math.PI });
  });
  await advanceTime(page, 200);
  await page.mouse.down();
  await advanceTime(page, 100);
  await page.mouse.up();
  await advanceTime(page, 300);
  const hit = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.police!.officers[0].down);
  expect(hit).toBeGreaterThan(0);
  await expect(page.locator('#objective')).toHaveText(/Wanted ★/);

  // A cruiser on its way, lights and siren on, drawn in the town.
  const cruiser = await page.evaluate(() => {
    const { game, vehicles } = (window as unknown as { simulator: Sim }).simulator;
    const e = game.wanted!.pursuers[0];
    return { siren: e.siren, drawn: vehicles.has(e.id), model: e.model };
  });
  expect(cruiser).toEqual({ siren: true, drawn: true, model: 'police' });

  // Standing still beside the police: busted.
  for (let i = 0; i < 20 && !(await page.locator('#prompt').textContent())?.includes('Busted!'); i++) await advanceTime(page, 300);
  await expect(page.locator('#prompt')).toContainText('Busted!');
  await expect(page.locator('#objective')).toHaveText(/In jail · 0:5\d|In jail · 1:00/);
  const inside = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const c = game.wanted!.cell!;
    return Math.hypot(game.walker.x - c.x, game.walker.z - c.z);
  });
  expect(inside).toBeLessThan(2.2);
  // Walking at the bars gets you nowhere.
  await driveFor(page, ['w'], 1500);
  const stillInside = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const c = game.wanted!.cell!;
    return Math.hypot(game.walker.x - c.x, game.walker.z - c.z);
  });
  expect(stillInside).toBeLessThan(2.2);

  // The minute nearly up (rather than waiting it out): the door opens and you walk free.
  await page.evaluate(() => {
    (window as unknown as { simulator: Sim }).simulator.game.wanted!.jailLeft = 0.5;
  });
  await advanceTime(page, 800);
  await expect(page.locator('#prompt')).toContainText('Free to go');
  await expect(page.locator('#objective')).not.toHaveText(/In jail/);
  await driveFor(page, ['w'], 1500);
  const out = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const c = game.wanted!.cell!;
    return Math.hypot(game.walker.x - c.x, game.walker.z - c.z);
  });
  expect(out).toBeGreaterThan(3);
});
