import { expect, test, type Page } from '@playwright/test';
import { advanceTime, openSettings, startPlaying } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sky = { lightsOn: boolean; daylight: number; sunElevation: number };
const skyNow = (page: Page) => page.evaluate(() => (window as unknown as { simulator: { sky: () => Sky } }).simulator.sky());

/** Picks a setting in the menu's Settings and plays on. */
async function choose(page: Page, label: string, value: string) {
  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeVisible();
  await openSettings(page);
  await page.getByLabel(label).selectOption(value);
  await page.getByRole('button', { name: /Resume/ }).click();
  await expect(page.locator('#hud')).toBeVisible();
  await advanceTime(page, 400);
}

test('winter brings an earlier sunset and a low noon sun, and summer brings them back', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName);
  await choose(page, 'Time of day', 'sunset');
  await expect(page.locator('#location')).toContainText('7:45 pm');

  await choose(page, 'Season', 'winter');
  await expect(page.locator('#location')).toContainText('4:40 pm');
  let sky = await skyNow(page);
  expect(sky.lightsOn).toBe(true);
  expect(sky.daylight).toBeGreaterThan(0.5);

  await choose(page, 'Time of day', 'noon');
  sky = await skyNow(page);
  expect((sky.sunElevation * 180) / Math.PI).toBeLessThan(30);

  await choose(page, 'Season', 'summer');
  sky = await skyNow(page);
  expect((sky.sunElevation * 180) / Math.PI).toBeGreaterThan(55);
  // The choice is remembered.
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('anything-simulator:settings') ?? '{}').season)).toBe('summer');
});

test('winter covers the hills in snow, names its weather, and summer melts it', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName);
  const snow = () => page.evaluate(() => (window as unknown as { simulator: { world: { snow: number } } }).simulator.world.snow);
  expect(await snow()).toBe(0);
  await choose(page, 'Season', 'winter');
  // The town's snow lies 25–90 cm deep at its deepest.
  expect(await snow()).toBeGreaterThanOrEqual(25);
  expect(await snow()).toBeLessThanOrEqual(90);
  await page.keyboard.press('Escape');
  await openSettings(page);
  await expect(page.getByLabel('Weather').locator('option')).toHaveText(['Changing', 'Sunny', 'Snowy', 'Stormy']);
  await page.getByLabel('Weather').selectOption('windy');
  await page.getByRole('button', { name: /Resume/ }).click();
  await advanceTime(page, 400);
  const falling = await page.evaluate(() => {
    const { weather } = (window as unknown as { simulator: { weather: { kind: string; falls: string } } }).simulator;
    return { kind: weather.kind, falls: weather.falls };
  });
  expect(falling).toMatchObject({ kind: 'snowy', falls: 'snow' });
  await choose(page, 'Season', 'summer');
  expect(await snow()).toBe(0);
  await page.keyboard.press('Escape');
  await openSettings(page);
  await expect(page.getByLabel('Weather').locator('option')).toHaveText(['Changing', 'Clear', 'Windy', 'Stormy']);
});

type Skater = {
  game: {
    walker: { x: number; z: number; yaw: number; slide?: { vx: number; vz: number } | null };
    gear: { kind: string } | null;
    gearRacks: { x: number; z: number; yaw: number }[];
    surface: string;
  };
};
const skater = (page: Page) =>
  page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Skater }).simulator;
    const v = game.walker.slide;
    return { gear: game.gear?.kind ?? null, surface: game.surface, speed: v ? Math.hypot(v.vx, v.vz) : 0 };
  });

test('in winter you take skates at Bayfront Park and skate out on the frozen bay', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await choose(page, 'Season', 'winter');
  // The Activities tab's row takes you to the rack.
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Activities' }).click();
  const panel = page.getByRole('tabpanel', { name: 'Activities' });
  await expect(panel.getByRole('listitem').filter({ hasText: 'Ice skating · Bayfront Park' })).toBeVisible();
  await panel.getByRole('button', { name: 'Go: Ice skating · Bayfront Park' }).click();
  await expect(page.locator('#menu')).toBeHidden();
  await advanceTime(page, 600);
  // E puts them on (the prompt may be showing a discovery first).
  expect(await page.evaluate(() => (window as unknown as { simulator: { game: { eAction(): { kind: string; on?: boolean } | null } } }).simulator.game.eAction())).toMatchObject({ kind: 'gear', on: true });
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  expect((await skater(page)).gear).toBe('skates');
  // Turn round to the water (the rack faces it) and stride out onto the ice.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Skater }).simulator;
    game.walker.yaw = game.gearRacks[0].yaw + Math.PI;
  });
  await page.keyboard.down('w');
  for (let i = 0; i < 60 && (await skater(page)).surface !== 'ice'; i++) await advanceTime(page, 100);
  await advanceTime(page, 2500);
  await page.keyboard.up('w');
  const out = await skater(page);
  expect(out.surface).toBe('ice');
  expect(out.speed).toBeGreaterThan(3);
});
