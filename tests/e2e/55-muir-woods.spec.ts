// Muir Woods (specs/55-muir-woods.md): fast-travel there, walk through the arch onto the
// boardwalk, step into the hollow redwood, talk to Ranger Ash, and find the place on the
// Activities tab; then ride the Canopy Line's first zip line in a timed run, braking in, and
// start the run over with R. Through the keyboard and the menus.
import { expect, test, type Page } from '@playwright/test';
import { advanceTime, captureMouse, driveFor, jumpTo, skipDrawing, startPlaying, until } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
  activities: import('../../src/gameplay/activities').Activities;
};

/** Where you stand: your spot, your height over the ground's, and how far to the arch, the boardwalk and the hollow's middle. */
async function where(page: Page) {
  return page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const site = world.muirWoods!;
    const w = game.walker;
    return {
      x: w.x,
      z: w.z,
      lift: w.y - world.terrain.heightAt(w.x, w.z),
      arch: Math.hypot(w.x - site.arch.x, w.z - site.arch.z),
      boardwalk: site.boardwalkClearance(w.x, w.z),
      hollow: Math.hypot(w.x - site.hollow.x, w.z - site.hollow.z),
      room: site.hollow.room,
      mode: game.mode,
    };
  });
}

test('fast-travel to Muir Woods, walk the boardwalk, step into the hollow redwood and talk to Ranger Ash', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Muir Woods');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);

  // On the plaza, facing the arch, under the place's name.
  const arrived = await where(page);
  expect(arrived.mode).toBe('foot');
  expect(arrived.arch).toBeLessThan(25);
  await expect(page.locator('#location')).toContainText('Muir Woods');

  // Through the arch and on along the boardwalk, up on its planks.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const a = world.muirWoods!.arch;
    // Two meters on the plaza side of the arch, facing through it.
    Object.assign(game.walker, { x: a.x + Math.sin(a.yaw) * 2, z: a.z + Math.cos(a.yaw) * 2, yaw: a.yaw });
  });
  await driveFor(page, ['w'], 6000);
  const walked = await where(page);
  expect(walked.arch, 'went on through the arch').toBeGreaterThan(5);
  expect(walked.boardwalk, 'on the boardwalk').toBeLessThan(0);
  expect(walked.lift, 'up on the planks').toBeGreaterThan(0.12);

  // In at the hollow redwood's opening.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const h = world.muirWoods!.hollow;
    const out = h.outer + 2.5;
    Object.assign(game.walker, { x: h.x - Math.sin(h.yaw) * out, z: h.z - Math.cos(h.yaw) * out, yaw: h.yaw + Math.PI });
  });
  await advanceTime(page, 200);
  await driveFor(page, ['w'], 2600);
  const inside = await where(page);
  expect(inside.hollow, 'inside the hollow').toBeLessThan(inside.room);

  // Ranger Ash by the kiosk says welcome.
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    const a = activities.map.ash;
    game.travel({ x: a.x - Math.sin(a.yaw) * 1.6, z: a.z - Math.cos(a.yaw) * 1.6, yaw: a.yaw + Math.PI });
  });
  await advanceTime(page, 400);
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  await expect(page.locator('#dialogue-speaker')).toHaveText('Ranger Ash');
  await expect(page.locator('#dialogue-text')).toContainText('Canopy Line');

  // The Activities tab has a Muir Woods section with Ash's row.
  await page.keyboard.press('Escape');
  await advanceTime(page, 100);
  await page.keyboard.press('Escape');
  await advanceTime(page, 100);
  await page.getByRole('tab', { name: 'Activities' }).click();
  const panel = page.getByRole('tabpanel', { name: 'Activities' });
  await expect(panel.getByRole('heading', { name: 'Muir Woods' })).toBeVisible();
  await expect(panel).toContainText('Ranger Ash');
});

/** On the zip line: which line, how far along and how far to go, m, the speed, m/s, and whether you've stalled. */
async function riding(page: Page) {
  return page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const z = game.walker.zip;
    if (!z) return null;
    const cable = world.muirWoods!.course!.lines[z.line].cable;
    return { line: z.line, d: z.ride.d, left: cable.length - z.ride.d, v: z.ride.v, stalled: z.ride.stalled };
  });
}

test('ride the Canopy Line: a timed run from Ranger Ash, clip on, brake in through the red flag, and R to start over', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Muir Woods');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);

  // Ash sends you up for a timed run.
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    const a = activities.map.ash;
    game.travel({ x: a.x - Math.sin(a.yaw) * 1.6, z: a.z - Math.cos(a.yaw) * 1.6, yaw: a.yaw + Math.PI });
  });
  await advanceTime(page, 400);
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  await page.locator('#dialogue-choices button', { hasText: 'Timed run' }).click();
  await advanceTime(page, 100);
  await page.locator('#dialogue-choices button', { hasText: "Let's go!" }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 600);
  await expect(page.locator('#objective')).toContainText('clip onto the first line');
  const launch = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const d = world.muirWoods!.course!.decks[0];
    return { off: Math.hypot(game.walker.x - d.x, game.walker.z - d.z), outer: d.outer, lift: game.walker.y - d.y };
  });
  expect(launch.off, 'on the launch deck').toBeLessThan(launch.outer);
  expect(Math.abs(launch.lift), 'standing on its floor').toBeLessThan(0.3);

  // Walk to the post until E clips on, and clip on: the clock starts.
  await page.keyboard.down('w');
  await until(page, () => (window as unknown as { simulator: Sim }).simulator.game.eAction()?.kind === 'clip', 6, undefined, 100);
  await page.keyboard.up('w');
  // Once the run's message has had its time, the prompt says what E does.
  await until(page, () => document.getElementById('prompt')!.textContent!.includes('E · Clip on'), 8, undefined, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  expect((await riding(page))?.line).toBe(0);
  await expect(page.locator('#objective')).toContainText('line 1 / 8');

  // Down the line hands-off, braking through the red flag's stretch, pulling in if you stall.
  for (let k = 0; k < 400; k++) {
    const r = await riding(page);
    if (!r) break;
    const brake = r.left < 24 && r.v > 3.2;
    await page.keyboard[brake ? 'down' : 'up']('s');
    await page.keyboard[r.stalled ? 'down' : 'up']('w');
    await advanceTime(page, 100);
  }
  await page.keyboard.up('s');
  await page.keyboard.up('w');
  const landed = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const d = world.muirWoods!.course!.decks[1];
    return { zip: game.walker.zip, arrivals: game.zipArrivals, off: Math.hypot(game.walker.x - d.x, game.walker.z - d.z), outer: d.outer };
  });
  expect(landed.zip, 'unclipped').toBeNull();
  expect(landed.arrivals.count).toBe(1);
  expect(landed.arrivals.speed, 'came in smooth').toBeLessThanOrEqual(4);
  expect(landed.off, 'on the next deck').toBeLessThan(landed.outer);
  await expect(page.locator('#objective')).toContainText('line 2 / 8');

  // R starts the run over from the launch deck.
  await page.keyboard.press('r');
  await advanceTime(page, 400);
  await expect(page.locator('#objective')).toContainText('clip onto the first line');
  const back = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const d = world.muirWoods!.course!.decks[0];
    return Math.hypot(game.walker.x - d.x, game.walker.z - d.z) - d.outer;
  });
  expect(back, 'back on the launch deck').toBeLessThan(0);
});
