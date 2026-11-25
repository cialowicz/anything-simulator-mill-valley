import { expect, test } from '@playwright/test';
import { aimSpeed } from '../../src/gameplay/simulation';
import { advanceTime, captureMouse, driveFor, look, startPlaying, state } from './controls';

test.use({ deviceScaleFactor: 0.5 });

test('start downtown and jump to each landmark from the pause menu', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName);
  await advanceTime(page, 160);
  await expect(page.locator('#location')).toHaveText(/Miller Avenue|Throckmorton Avenue|Downtown Mill Valley/);
  for (const [place, label] of [
    ['Old Railroad Grade', /^Old Railroad Grade · /],
    ['Richardson Bay Airfield', /^Richardson Bay Airfield · /],
    ['Tam Valley Elementary', /· \d/],
    ['Stinson Beach', /^Stinson Beach · /],
    ['Muir Beach', /^Muir Beach · /],
    ['Sausalito', /^Sausalito · /],
    ['Downtown Mill Valley', /Miller Avenue|Throckmorton Avenue|Downtown Mill Valley/],
  ] as const) {
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
    await page.getByRole('button', { name: place, exact: true }).click();
    await captureMouse(page, 'Resume');
    await advanceTime(page, 240);
    await expect(page.locator('#location')).toHaveText(label);
    // A car waits nearby at every start.
    const car = await page.evaluate(() => {
      const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
      const w = game.walker;
      return Math.min(...game.vehicles.filter((e) => e.spec.kind === 'car' && !e.spec.bike).map((e) => Math.hypot(e.physics.body.position.x - w.x, e.physics.body.position.z - w.z)));
    });
    expect(car).toBeLessThan(40);
  }
  // The location panel also shows the time of day.
  await expect(page.locator('#location')).toHaveText(/ · \d{1,2}:\d\d (am|pm)$/);
  await expect(page.locator('#map')).toHaveAttribute('aria-label', /Local map, east -?\d+ ft, north -?\d+ ft/);
});

test('fly out of Stinson Beach Airport, along the coast', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Stinson Beach Airport' }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 240);
  await expect(page.locator('#location')).toHaveText(/^Stinson Beach Airport · /);
  // Walk to the Cessna's door, climb in, and line up at the south-east end for runway 32.
  type Sim = { game: import('../../src/gameplay/simulation').Simulation; world: import('../../src/world/map').MillValley };
  const id = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const plane = game.vehicles.find((v) => v.id.startsWith('strip-0-plane'))!;
    Object.assign(game.walker, game.entryPoint(plane.id, -1));
    return plane.id;
  });
  await advanceTime(page, 200);
  await expect(page.locator('#prompt')).toContainText('Cessna 172');
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  await expect(page.locator('#mode')).toHaveText('Cessna 172');
  await page.evaluate((planeId) => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const f = world.airfields.find((a) => a.name === 'Stinson Beach Airport')!;
    const [a, b] = f.centerline;
    const u = { x: (a.x - b.x) / Math.hypot(a.x - b.x, a.z - b.z), z: (a.z - b.z) / Math.hypot(a.x - b.x, a.z - b.z) };
    const e = game.entry(planeId)!;
    e.physics.place(world, b.x + u.x * 30, b.z + u.z * 30, Math.atan2(-u.x, -u.z));
    e.physics.body.wake();
    game.center();
  }, id);
  await advanceTime(page, 300);
  await expect(page.locator('#objective')).toContainText('take off');
  // Full power, then pull the mouse back (down) to raise the aim 10°.
  await look(page, 0, (10 * Math.PI) / 180 / aimSpeed);
  await driveFor(page, ['w'], 2500);
  for (let i = 0; i < 60; i++) {
    await advanceTime(page, 500);
    if ((await page.locator('#objective').textContent())?.includes('Fly anywhere')) break;
  }
  await expect(page.locator('#objective')).toContainText('Fly anywhere');
  // The Cessna climbs out over the coast.
  await advanceTime(page, 10000);
  const s = await state(page);
  expect(s.mode).toBe(id);
  expect(s.y).toBeGreaterThan(30);
});
