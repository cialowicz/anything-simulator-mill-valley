import { expect, test } from '@playwright/test';
import { advanceTime, until, startPlaying, waitForPlay, openSettings, pickGraphics, skipDrawing, drawNow } from './controls';

test.use({ deviceScaleFactor: 0.5 });

test('a first visit picks a graphics level before playing; lowering it and turning traffic off are kept after a reload', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  const toggle = page.getByRole('radiogroup', { name: 'Graphics' });
  const note = page.locator('#quality-note');
  await startPlaying(page, browserName, '', async () => {
    // Nothing chosen, and Play waits for a pick (specs/09-settings.md#picking-a-level-first).
    for (const level of ['Low', 'Medium', 'High', 'Ultra']) await expect(toggle.getByRole('radio', { name: level })).not.toBeChecked();
    await expect(note).toHaveText(/^Pick one to start/);
    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.locator('#menu')).toBeVisible();
    await expect(page.locator('#hud')).toBeHidden();
    await expect(note).toHaveText(/^Pick a graphics level to start/);
    await expect(toggle).toHaveClass(/asking/);
    await pickGraphics(page, 'High');
    await expect(toggle.getByRole('radio', { name: 'High' })).toBeChecked();
    await expect(note).toBeEmpty();
  }, { firstVisit: true });
  await advanceTime(page, 300);
  const npcs = () =>
    page.evaluate(() => {
      const { traffic, app } = (window as unknown as { simulator: { traffic: { cars: unknown[]; people: unknown[] }; app: import('playcanvas').AppBase } }).simulator;
      const sun = app.root.findByName('Sun') as import('playcanvas').Entity;
      return { cars: traffic.cars.length, people: traffic.people.length, shadows: sun.light!.castShadows };
    });
  expect((await npcs()).cars).toBeGreaterThan(0);
  expect((await npcs()).shadows).toBe(true);

  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeVisible();
  // Graphics stays beside Resume; Traffic is in Settings.
  await pickGraphics(page, 'Low');
  await openSettings(page);
  await page.getByLabel('Traffic').uncheck();
  await expect(page.locator('#settings output').first()).toHaveText('100%');
  // Airplanes and helicopters fly Arcade at first, each picked apart (specs/09-settings.md).
  await expect(page.getByLabel('Airplanes')).toHaveValue('arcade');
  await expect(page.getByLabel('Helicopters')).toHaveValue('arcade');
  await page.getByLabel('Airplanes').selectOption({ label: 'Pro' });
  const modes = () =>
    page.evaluate(() => {
      const { game } = (window as unknown as { simulator: { game: { flight: string; heliFlight: string } } }).simulator;
      return { planes: game.flight, helis: game.heliFlight };
    });
  await advanceTime(page, 200);
  expect(await modes()).toEqual({ planes: 'pro', helis: 'arcade' });
  expect(await npcs()).toEqual({ cars: 0, people: 0, shadows: false });

  await page.reload();
  await waitForPlay(page);
  await expect(toggle.getByRole('radio', { name: 'Low' })).toBeChecked();
  await expect(note).toBeEmpty();
  await openSettings(page);
  await expect(page.getByLabel('Traffic')).not.toBeChecked();
  await expect(page.getByLabel('Airplanes')).toHaveValue('pro');
  await expect(page.getByLabel('Helicopters')).toHaveValue('arcade');
});

test('Driving Model changes the current car and persists across reloads', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  const picker = page.getByRole('combobox', { name: 'Driving Model' });
  const setup = () => page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    const car = game.car!;
    return { handling: car.handling, aids: Object.values(car.aids).filter(Boolean).length };
  });
  await page.keyboard.press('e');
  await advanceTime(page, 250);
  expect(await setup()).toEqual({ handling: 'arcade', aids: 5 });
  await page.keyboard.press('Escape');
  await openSettings(page);
  await expect(picker).toHaveValue('default');
  await expect(picker.locator('option')).toHaveText(['Default', 'Realistic', 'Realistic (No Aids)']);
  await picker.selectOption('unassisted');
  expect(await setup()).toEqual({ handling: 'realistic', aids: 0 });
  await expect(page.getByLabel('Airplanes')).toHaveValue('arcade');

  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await page.keyboard.press('e');
  await advanceTime(page, 250);
  expect(await setup()).toEqual({ handling: 'realistic', aids: 0 });
  await page.keyboard.press('Escape');
  await openSettings(page);
  await expect(picker).toHaveValue('unassisted');
  await picker.selectOption('default');
  expect(await setup()).toEqual({ handling: 'arcade', aids: 5 });
});

/** Whether the frame rate reads, at the top right, over none of what's in that corner. */
async function expectCounter(page: import('@playwright/test').Page, others: string[]) {
  const counter = page.locator('#fps');
  await expect(counter).toHaveText(/^\d+ FPS$/);
  await expect(counter).toHaveCSS('pointer-events', 'none');
  const box = (await counter.boundingBox())!;
  const { width } = page.viewportSize()!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x).toBeGreaterThan(width / 2);
  expect(box.x + box.width).toBeLessThanOrEqual(width);
  for (const selector of others) {
    const other = await page.locator(selector).boundingBox();
    if (!other) continue;
    const apart = box.x + box.width <= other.x || other.x + other.width <= box.x || box.y + box.height <= other.y || other.y + other.height <= box.y;
    expect(apart, `the frame rate ${JSON.stringify(box)} over ${selector} ${JSON.stringify(other)}`).toBe(true);
  }
}

test('Frame rate shows a small counter at the top right, kept after a reload', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  const counter = page.locator('#fps');
  await startPlaying(page, browserName, '?quality=low&traffic=off', async () => {
    await expect(counter).toHaveCount(0);
    await openSettings(page);
    await page.getByLabel('Frame rate (FPS)').check();
  });
  await skipDrawing(page);
  await advanceTime(page, 1200);
  await expect(page.locator('.mission')).toBeVisible();
  await expectCounter(page, ['.mission', '#direction', '#full-screen-corner']);

  await page.reload();
  await waitForPlay(page);
  await openSettings(page);
  await expect(page.getByLabel('Frame rate (FPS)')).toBeChecked();
  await advanceTime(page, 1200);
  await expectCounter(page, ['#full-screen-corner']);
  await page.getByLabel('Frame rate (FPS)').uncheck();
  await expect(counter).toHaveCount(0);
});

for (const [held, viewport] of [['upright', { width: 390, height: 844 }], ['sideways', { width: 844, height: 390 }]] as const)
  test.describe(`on a phone held ${held}`, () => {
    test.use({ hasTouch: true, viewport });

    test('the frame rate keeps clear of the buttons and the mission', async ({ page }) => {
      test.setTimeout(120_000);
      await page.addInitScript(() => localStorage.setItem('anything-simulator:settings', JSON.stringify({ fps: true })));
      await page.goto('/?quality=low&traffic=off&input=touch');
      await waitForPlay(page);
      await page.getByRole('button', { name: 'Play' }).tap();
      await expect(page.locator('#hud')).toBeVisible();
      await expect(page.locator('#pause')).toBeVisible();
      await expectCounter(page, ['.mission', '#pause', '#touch .touch-menu', '#full-screen-corner', '.instrument.map', '.telemetry']);
      await page.screenshot({ path: test.info().outputPath('frame-rate.png') });
    });
  });

type Sky = { simulator: { clock: { hour: number; season: string; setting: string }; weather: { setting: string } } };
const sky = (page: import('@playwright/test').Page) =>
  page.evaluate(() => {
    const { clock, weather } = (window as unknown as Sky).simulator;
    return { hour: clock.hour, time: clock.setting, weather: weather.setting, season: clock.season };
  });

test('the address sets the time of day, weather and season for the visit, saving nothing', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&time=noon&weather=stormy&season=winter', async () => {
    await openSettings(page);
    await expect(page.locator('#time-of-day')).toHaveValue('noon');
    await expect(page.locator('#weather')).toHaveValue('stormy');
    await expect(page.locator('input[name="season"][value="winter"]')).toBeChecked();
  });
  await skipDrawing(page);
  await advanceTime(page, 200);
  expect(await sky(page)).toEqual({ hour: 12, time: 'noon', weather: 'stormy', season: 'winter' });
  expect(await page.evaluate(() => localStorage.getItem('anything-simulator:settings'))).toBeNull();
});

test('?hour= starts a running clock at that hour', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&hour=11');
  await skipDrawing(page);
  await advanceTime(page, 200);
  const { hour, time } = await sky(page);
  expect(time).toBe('cycle');
  expect(hour).toBeGreaterThanOrEqual(11);
  expect(hour).toBeLessThan(11.1);
  await expect(page.locator('#location')).toContainText('11:00 am');
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true });

  test('offers all four levels with none chosen on a first visit, Ultra included, and keeps the pick', async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('/');
    await waitForPlay(page);
    const toggle = page.getByRole('radiogroup', { name: 'Graphics' });
    await expect(toggle.getByRole('radio')).toHaveCount(4);
    for (const level of ['Low', 'Medium', 'High', 'Ultra']) await expect(toggle.getByRole('radio', { name: level })).not.toBeChecked();
    // Many tablets can take Ultra: it's offered, and a pick of it is kept.
    await pickGraphics(page, 'Ultra');
    await page.reload();
    await waitForPlay(page);
    await expect(toggle.getByRole('radio', { name: 'Ultra' })).toBeChecked();
    await expect(page.locator('#quality-note')).toBeEmpty();
  });
});

test('on Low, the air base runway shows around you from its far end, not only near its other end', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  type Sim = { game: import('../../src/gameplay/simulation').Simulation; world: import('../../src/world/map').MillValley; scenery: unknown };
  // Stand on the north-west end of the 2.4 km runway (the other end is far past the Low radius).
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const [a, b] = world.edges.find((e) => e.name === 'Runway 15/33')!.points;
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    const x = a.x + ((b.x - a.x) / l) * 60,
      z = a.z + ((b.z - a.z) / l) * 60;
    Object.assign(game.walker, { x, z, y: world.ground(x, z, 1e4).y, yaw: Math.atan2(-(b.x - a.x), -(b.z - a.z)) });
  });
  // The town is built a couple of jobs a frame as you play, and a test step is one frame: look
  // (in game time) until every runway piece within the radius has been drawn.
  type Look = () => { chunks: number; near: number; built: number };
  await page.evaluate(() => {
    const { game, world, scenery } = (window as unknown as { simulator: Sim }).simulator;
    type Chunk = { center: { x: number; z: number }; detail: unknown; edges: { edge: { name: string } }[] };
    const chunks = (scenery as { chunks: Chunk[] }).chunks.filter((c) => c.edges.some((e) => e.edge.name === 'Runway 15/33'));
    const size = 64 * world.terrain.cell;
    (window as unknown as { runway: Look }).runway = () => {
      const near = chunks.filter((c) => Math.hypot(c.center.x - game.walker.x, c.center.z - game.walker.z) - size * Math.SQRT1_2 < 700);
      return { chunks: chunks.length, near: near.length, built: near.filter((c) => c.detail !== null).length };
    };
  });
  await advanceTime(page, 400);
  await until(page, () => {
    const r = (window as unknown as { runway: Look }).runway();
    return r.near > 0 && r.built === r.near;
  }, 20);
  const runway = await page.evaluate(() => (window as unknown as { runway: Look }).runway());
  // The runway is in pieces down its length, and every piece within the radius is drawn.
  expect(runway.chunks).toBeGreaterThanOrEqual(8);
  expect(runway.near).toBeGreaterThanOrEqual(2);
  expect(runway.built).toBe(runway.near);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('runway.png') });
});
