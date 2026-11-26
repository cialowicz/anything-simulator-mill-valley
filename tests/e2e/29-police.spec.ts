import { expect, test } from '@playwright/test';
import { advanceTime, startPlaying } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
  app: import('playcanvas').AppBase;
};

test('the station has officers on duty and cruisers; switch on a cruiser’s lights and siren', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 300);
  // Walk to the station door, between its two officers.
  const station = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const officers = game.police!.officers;
    const mid = { x: (officers[0].x + officers[1].x) / 2, z: (officers[0].z + officers[1].z) / 2 };
    game.travel({ x: mid.x - Math.sin(officers[0].yaw) * 4, z: mid.z - Math.cos(officers[0].yaw) * 4, yaw: officers[0].yaw + Math.PI });
    return { officers: officers.length };
  });
  expect(station.officers).toBe(2);
  await advanceTime(page, 600);
  const drawn = await page.evaluate(() => {
    const { app, game } = (window as unknown as { simulator: Sim }).simulator;
    // A drawn person standing at each officer's post.
    const people = app.root.find((e) => e.name === 'Person' && e.enabled);
    const drawnAt = game.police!.officers.filter((o) => people.some((e) => Math.hypot(e.getPosition().x - o.x, e.getPosition().z - o.z) < 0.5));
    return { officers: drawnAt.length, cruisers: game.vehicles.filter((v) => v.model === 'police').length };
  });
  expect(drawn.officers).toBe(2);
  expect(drawn.cruisers).toBe(2);
  // And the station's armor, parked out front.
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.vehicles.filter((v) => v.id === 'police-tank' || v.id === 'police-humvee').length)).toBe(2);
  // Into the nearest cruiser, lights and siren on.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.walker;
    const cruiser = game.vehicles.filter((v) => v.model === 'police').sort((a, b) => Math.hypot(a.physics.body.position.x - w.x, a.physics.body.position.z - w.z) - Math.hypot(b.physics.body.position.x - w.x, b.physics.body.position.z - w.z))[0];
    Object.assign(w, game.entryPoint(cruiser.id, -1));
  });
  for (let i = 0; i < 20 && !(await page.locator('#prompt').textContent())?.includes('Police cruiser'); i++) await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  await expect(page.locator('#mode')).toHaveText('Police cruiser');
  await page.keyboard.press('l');
  await advanceTime(page, 200);
  await expect(page.locator('#prompt')).toContainText('Lights and siren on');
  // The light bar takes turns: red, then blue.
  const lit = new Set<string>();
  for (let i = 0; i < 8; i++) {
    await advanceTime(page, 90);
    lit.add(
      await page.evaluate(() => {
        const { app } = (window as unknown as { simulator: Sim }).simulator;
        const on = app.root.find((e) => e.name.startsWith('Beacon ') && e.enabled).map((e) => e.name);
        return on.join(',');
      }),
    );
  }
  expect(lit.has('Beacon red')).toBe(true);
  expect(lit.has('Beacon blue')).toBe(true);
  await page.keyboard.press('l');
  await advanceTime(page, 200);
  await expect(page.locator('#prompt')).toContainText('Lights and siren off');
});
