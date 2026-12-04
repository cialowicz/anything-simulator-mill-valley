// The Tide Things, the story's second act (specs/49-the-tide-things.md): Dr. Patel sends you to
// Frank, Frank's briefing brings the night, and from a plane with Frank aboard a glow is spotted.
import { expect, test } from '@playwright/test';
import { advanceTime, startPlaying } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  story: import('../../src/gameplay/story').Story;
  sky: () => { daylight: number };
};

test('Sea Smell to Glow Watch: Patel, Frank and the night, then a glow spotted with Frank aboard', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 200);
  // Sea Smell, in front of Dr. Patel.
  const talkTo = async (who: 'scientist' | 'pilot') => {
    await page.evaluate((id) => {
      const { game, story } = (window as unknown as { simulator: Sim }).simulator;
      const c = story.map.characters[id];
      if (game.mode !== 'foot') game.interact();
      Object.assign(game.walker, { x: c.x - Math.sin(c.yaw) * 1.5, z: c.z - Math.cos(c.yaw) * 1.5 });
    }, who);
    await advanceTime(page, 300);
    await page.keyboard.press('e');
    await expect(page.locator('#dialogue')).toBeVisible();
    for (let i = 0; i < 10 && (await page.locator('#dialogue').isVisible()); i++) await page.locator('#dialogue-choices button').first().click();
    await expect(page.locator('#dialogue')).toBeHidden();
    await advanceTime(page, 100);
  };
  await page.evaluate(() => {
    (window as unknown as { simulator: Sim }).simulator.story.progress.step = 'sea';
  });
  await advanceTime(page, 100);
  await expect(page.locator('#objective')).toHaveText(/Visit Dr. Patel at the library/);
  await talkTo('scientist');
  await expect(page.locator('#objective')).toHaveText(/Talk to Pilot Frank at the airfield/);

  // Frank's briefing: the watch begins, and night falls.
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.sky().daylight)).toBeGreaterThan(0.5);
  await talkTo('pilot');
  await expect(page.locator('#objective')).toHaveText(/Fly the coast and spot the green glows · 0 \/ 3/);
  await advanceTime(page, 11_000);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.sky().daylight)).toBeLessThan(0.05);

  // Into a plane with a free seat beside him: he rides along.
  const plane = await page.evaluate(() => {
    const { game, story } = (window as unknown as { simulator: Sim }).simulator;
    const f = story.map.characters.pilot;
    const e = game.vehicles
      .filter((v) => v.spec.kind === 'plane' && v.spec.seats >= 2 && !('floats' in v.spec && v.spec.floats))
      .sort((a, b) => Math.hypot(a.physics.body.position.x - f.x, a.physics.body.position.z - f.z) - Math.hypot(b.physics.body.position.x - f.x, b.physics.body.position.z - f.z))[0];
    Object.assign(game.walker, game.entryPoint(e.id, -1));
    game.interact();
    e.physics.place(game.world, f.x + 12, f.z + 12, 0);
    return e.id;
  });
  await advanceTime(page, 400);
  await expect(page.locator('#aboard')).toContainText('Pilot Frank');

  // 150 m over the first glow: spotted.
  await page.evaluate((id) => {
    const { game, story } = (window as unknown as { simulator: Sim }).simulator;
    const g = story.map.glows[0];
    const p = game.entry(id)!.physics as import('../../src/physics/plane').Plane;
    // Straight there, level, 150 m over the sand (placed on the ground first, it could land among houses).
    const at = p.body.position;
    const y = Math.max(game.world.ground(g.x, g.z, 1e4).y, 0) + 150;
    p.body.position = at.scale(0).add({ x: g.x + 200, y, z: g.z } as typeof at);
    p.body.velocity = p.body.forward.scale(50);
    // It had settled, asleep, on the apron.
    p.body.wake();
    p.airborne = true;
    p.engine = 0.7;
    p.controls = { ...p.controls, throttle: 0.7 };
    game.center();
  }, plane);
  await advanceTime(page, 300);
  const after = await page.evaluate(() => ({ glows: (window as unknown as { simulator: Sim }).simulator.story.progress.glows, drawn: (window as unknown as { simulator: Sim }).simulator.story.map.glows.length }));
  expect(after.drawn).toBe(3);
  expect(after.glows).toEqual([0]);
  await expect(page.locator('#objective')).toHaveText(/· 1 \/ 3/);
});
