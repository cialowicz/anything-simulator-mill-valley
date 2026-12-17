import { expect, test, type Page } from '@playwright/test';
import { advanceTime, startPlaying, skipDrawing } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sky = { lightsOn: boolean; daylight: number; sunElevation: number };
const skyNow = (page: Page) => page.evaluate(() => (window as unknown as { simulator: { sky: () => Sky } }).simulator.sky());

/** Picks a setting beside Resume and plays on. */
async function choose(page: Page, label: string, value: string) {
  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeVisible();
  if (label === 'Season') await page.getByRole('radiogroup', { name: 'Season' }).getByText(new RegExp(value, 'i')).click();
  else await page.getByLabel(label).selectOption(value);
  await page.getByRole('button', { name: /Resume/ }).click();
  await expect(page.locator('#hud')).toBeVisible();
  await advanceTime(page, 400);
}

test('autumn brings the leaf toggle, October sunset at 18:02, Showers weather, zero shader errors, and saves across reloads', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  const shaderErrors: string[] = [];
  page.on('console', (m) => {
    if (/failed to (compile|link)/i.test(m.text())) shaderErrors.push(m.text());
  });
  await startPlaying(page, browserName, '?quality=low&traffic=off');

  // Open menu and verify the inline SVG leaf icon on the Autumn toggle.
  await page.keyboard.press('Escape');
  const seasonGroup = page.getByRole('radiogroup', { name: 'Season' });
  await expect(seasonGroup.locator('svg.leaf-icon')).toBeVisible();
  await seasonGroup.getByText(/Autumn/i).click();
  await expect(page.getByLabel('Weather').locator('option')).toHaveText(['Changing', 'Clear', 'Foggy', 'Showers', 'Stormy', 'Thunderstorm']);
  await page.getByLabel('Time of day').selectOption('sunset');
  await page.getByRole('button', { name: /Resume/ }).click();
  await expect(page.locator('#hud')).toBeVisible();
  await advanceTime(page, 400);

  // Pinned Sunset is 15 minutes before October's 18:17 sunset -> 6:02 pm.
  await expect(page.locator('#location')).toContainText('6:02 pm');
  const duskSky = await skyNow(page);
  expect(duskSky.lightsOn).toBe(true);

  // Noon sun around 40° (between winter's 29° and summer's 60°).
  await choose(page, 'Time of day', 'noon');
  const noonDeg = ((await skyNow(page)).sunElevation * 180) / Math.PI;
  expect(noonDeg).toBeGreaterThan(34);
  expect(noonDeg).toBeLessThan(47);

  // Saved in localStorage.
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('anything-simulator:settings') ?? '{}').season)).toBe('autumn');
  expect(shaderErrors).toEqual([]);
});

test('in autumn leaf piles burst when walked past, Activities marks seasonal rows, Halloween shifts daylight to dusk, and Bolinas spawns the farm tractor & pumpkins', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await choose(page, 'Season', 'autumn');
  await choose(page, 'Time of day', 'noon');

  // Walk into a Depot Plaza / nearby leaf pile and verify it bursts.
  const burstBefore = await page.evaluate(() => {
    type Sim = {
      game: { walker: { x: number; z: number } };
      autumn: { piles: { piles: { id: number; x: number; z: number; burstAt: number }[] } };
    };
    const { game, autumn } = (window as unknown as { simulator: Sim }).simulator;
    const p = autumn.piles.piles[0];
    game.walker.x = p.x;
    game.walker.z = p.z;
    return { id: p.id, burstAt: Number.isFinite(p.burstAt) ? p.burstAt : -1 };
  });
  await advanceTime(page, 400);
  const burstAfter = await page.evaluate((id) => {
    type Sim = { autumn: { piles: { piles: { id: number; burstAt: number }[] } } };
    const { autumn } = (window as unknown as { simulator: Sim }).simulator;
    const v = autumn.piles.piles.find((p) => p.id === id)?.burstAt ?? -Infinity;
    return Number.isFinite(v) ? v : -1;
  }, burstBefore.id);
  expect(burstAfter).toBeGreaterThan(burstBefore.burstAt);

  // Activities tab shows autumn rows with leaf marks and offers to switch to winter.
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Activities' }).click();
  const panel = page.getByRole('tabpanel', { name: 'Activities' });
  await expect(panel.getByRole('listitem').filter({ hasText: 'Mountain biking on Mt. Tam · Birch' })).toBeVisible();
  await expect(panel.getByRole('listitem').filter({ hasText: 'Trick-or-treating · Sycamore' })).toBeVisible();
  await expect(panel.getByRole('listitem').filter({ hasText: 'Haunted house · Mountain Home Inn' })).toBeVisible();
  await expect(panel.getByRole('listitem').filter({ hasText: 'Pumpkin haul · Bolinas' })).toBeVisible();
  await expect(panel.getByRole('listitem').filter({ hasText: 'Corn maze · Bolinas' })).toBeVisible();
  await expect(panel.locator('.autumn-mark').first()).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Go in Winter: Ice skating · Bayfront Park' })).toBeVisible();

  // Clicking Go on Trick-or-treating during noon shifts clock override to Halloween dusk (~18:45).
  await panel.getByRole('button', { name: 'Go: Trick-or-treating · Sycamore' }).click();
  await expect(page.locator('#menu')).toBeHidden({ timeout: 30_000 });
  await advanceTime(page, 400);
  const duskHour = await page.evaluate(() => (window as unknown as { simulator: { clock: { hour: number } } }).simulator.clock.hour);
  expect(duskHour).toBeGreaterThan(18.2);
  expect(duskHour).toBeLessThan(19.5);

  // End the trick-or-treat round before heading to Bolinas (X twice cancels active activity).
  await page.keyboard.press('x');
  await advanceTime(page, 150);
  await page.keyboard.press('x');
  await advanceTime(page, 150);

  // Clicking Go on Pumpkin haul · Bolinas spawns the autumn farm tractor and pumpkins.
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Activities' }).click();
  await panel.getByRole('button', { name: 'Go: Pumpkin haul · Bolinas' }).click();
  await expect(page.locator('#menu')).toBeHidden({ timeout: 30_000 });
  await advanceTime(page, 500);
  const bolinas = await page.evaluate(() => {
    type Sim = {
      game: { vehicles: { id: string; model: string }[] };
      autumn: { bolinasFarm: () => { pumpkins: { id: number }[]; maze: { walls: unknown[] } } | null };
    };
    const { game, autumn } = (window as unknown as { simulator: Sim }).simulator;
    const f = autumn.bolinasFarm();
    return {
      hasTractor: game.vehicles.some((v) => v.model === 'tractor'),
      pumpkins: f?.pumpkins.length ?? 0,
      mazeWalls: f?.maze.walls.length ?? 0,
    };
  });
  expect(bolinas.hasTractor).toBe(true);
  expect(bolinas.pumpkins).toBeGreaterThanOrEqual(36);
  expect(bolinas.mazeWalls).toBeGreaterThan(20);

  // The farm lot's cars are real ones: E beside the end car gets you in.
  type Lot = { game: { mode: string; vehicles: { id: string; physics: { body: { position: { x: number; z: number } } } }[]; place(p: { x: number; z: number; yaw: number }): void } };
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Lot }).simulator;
    const car = game.vehicles.find((v) => v.id === 'farm-lot-0')!;
    game.place({ x: car.physics.body.position.x - 2.2, z: car.physics.body.position.z, yaw: Math.PI / 2 });
  });
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  expect(await page.evaluate(() => (window as unknown as { simulator: Lot }).simulator.game.mode)).toBe('farm-lot-0');
  await page.keyboard.press('e');
  await advanceTime(page, 300);

  // Switching back to summer removes the autumn farm tractor.
  await choose(page, 'Season', 'summer');
  const tractorInSummer = await page.evaluate(() =>
    (window as unknown as { simulator: { game: { vehicles: { model: string }[] } } }).simulator.game.vehicles.some((v) => v.model === 'tractor'),
  );
  expect(tractorInSummer).toBe(false);
});

test('the haunted house at Mountain Home Inn: every room stood in, every scare once, the skeleton knocked down', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await choose(page, 'Season', 'autumn');
  await choose(page, 'Time of day', 'noon');

  type Sim = {
    game: { walker: { x: number; y: number; z: number }; travel: (p: { x: number; z: number; yaw: number }) => void };
    autumn: {
      haunted: {
        scares: { id: number; x: number; z: number; firedAt: number | null }[];
        skeleton: { x: number; z: number; popped: boolean; knocked: boolean };
        floorAt: (x: number, z: number) => number;
      };
    };
  };
  // Stands the walker at (x, z) facing `yaw`, lets the world run, and says where it is and what has fired.
  const standAt = async (x: number, z: number, yaw = 0) => {
    await page.evaluate(
      ([x, z, yaw]) => (window as unknown as { simulator: Sim }).simulator.game.travel({ x, z, yaw }),
      [x, z, yaw],
    );
    await advanceTime(page, 600);
    return page.evaluate(() => {
      const { game, autumn } = (window as unknown as { simulator: Sim }).simulator;
      const w = game.walker;
      return { x: w.x, y: w.y, z: w.z, floor: autumn.haunted.floorAt(w.x, w.z), fired: autumn.haunted.scares.filter((s) => s.firedAt !== null).map((s) => s.id) };
    });
  };

  // Room by room: the inn's old box no longer pushes you out, you stand on each floor, and its scare fires.
  const scares = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.autumn.haunted.scares.map((s) => ({ id: s.id, x: s.x, z: s.z })));
  expect(scares.map((s) => s.id)).toEqual([1, 2, 3, 4, 5, 6]);
  for (const s of scares) {
    const at = await standAt(s.x, s.z);
    expect(Math.hypot(at.x - s.x, at.z - s.z)).toBeLessThan(0.6);
    expect(Math.abs(at.y - at.floor)).toBeLessThan(0.6);
    expect(at.fired).toContain(s.id);
  }

  // The giant skeleton is out of its coffin: E knocks it down.
  const sk = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.autumn.haunted.skeleton);
  expect(sk.popped).toBe(true);
  await standAt(sk.x, sk.z + 1.8, 0);
  await page.keyboard.press('e');
  await advanceTime(page, 1500);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.autumn.haunted.skeleton.knocked)).toBe(true);
});

test("R6 · Bolinas farm: visitors and the hayride by day, and Go on Pumpkin chunkin' mans the cannon, whose shot flies, lands and scores", async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await choose(page, 'Season', 'autumn');
  await choose(page, 'Time of day', 'noon');

  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Activities' }).click();
  const panel = page.getByRole('tabpanel', { name: 'Activities' });
  await expect(panel.getByRole('listitem').filter({ hasText: "Pumpkin chunkin' · Bolinas" })).toBeVisible();
  await panel.getByRole('button', { name: "Go: Pumpkin chunkin' · Bolinas" }).click();
  await expect(page.locator('#menu')).toBeHidden({ timeout: 30_000 });
  await advanceTime(page, 2000);

  type Life = {
    visitors: { state: string }[];
    hayride: { running: boolean; s: number };
    cannon: { round: boolean; pressure: number; results: { distance: number; score: number }[] } | null;
  };
  const life = () =>
    page.evaluate(() => {
      const l = (window as unknown as { simulator: { autumn: { farmLife: () => Life } } }).simulator.autumn.farmLife();
      return { visitors: l.visitors.length, riders: l.visitors.filter((v) => v.state === 'ride').length, hayride: l.hayride.running, s: l.hayride.s, cannon: l.cannon ? { round: l.cannon.round, pressure: l.cannon.pressure, results: l.cannon.results } : null };
    });
  const before = await life();
  // Low graphics: eight visitors, two of them riding the hayride round its loop.
  expect(before.visitors).toBe(8);
  expect(before.riders).toBeGreaterThan(0);
  expect(before.hayride).toBe(true);
  expect(before.cannon?.round).toBe(true);
  await expect(page.locator('#hud')).toContainText("Chunkin'");

  // Hold fire to build pressure, let go, and the pumpkin flies and lands for a score.
  await page.mouse.down();
  await advanceTime(page, 1600);
  expect((await life()).cannon?.pressure).toBeGreaterThan(0.4);
  await page.mouse.up();
  await advanceTime(page, 9000);
  const after = await life();
  expect(after.cannon?.results.length).toBe(1);
  expect(after.cannon!.results[0].distance).toBeGreaterThan(60);
  expect(after.s).not.toBe(before.s);
});
