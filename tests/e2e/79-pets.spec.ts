import { expect, test, type Page } from '@playwright/test';
import { advanceTime, drawNow, place, skipDrawing, startPlaying, waitForPlay } from './controls';
import type { Simulation } from '../../src/gameplay/simulation';
import type { Monsters } from '../../src/gameplay/monsters';

type GameWindow = { simulator: { game: Simulation; monsters: Monsters; app: import('playcanvas').AppBase; clock: { setting: string } } };
const stores = ['Depot Pets', 'Tam Valley Pets', 'Strawberry Pets', 'Larkspur Pets'];

async function visit(page: Page, index: number, touch = false) {
  const site = await page.evaluate((i) => (window as unknown as GameWindow).simulator.game.spots.filter((s) => s.kind === 'pet')[i], index);
  await place(page, site);
  await advanceTime(page, 240);
  const entrance = await page.evaluate(() => {
    const { game, app } = (window as unknown as GameWindow).simulator;
    const door = game.nearbySpot();
    if (!door?.shop) return;
    const facade = app.root.findByName(door.name);
    if (!facade?.findByName('Window pets and sign')?.enabled || !facade.findByName('Display glass')?.enabled) return;
    const { x, z } = facade.getPosition();
    return { name: door.name, offset: Math.hypot(x - door.shop.x, z - door.shop.z) };
  });
  expect(entrance?.name).toBe(stores[index]);
  expect(entrance?.offset).toBeLessThan(0.01);
  if (touch) await page.getByRole('button', { name: 'Use', exact: true }).tap();
  else await page.keyboard.press('e');
  const shop = page.getByRole('dialog', { name: stores[index] });
  await expect(shop).toBeVisible();
  await expect(shop.locator('canvas')).toHaveCount(5);
  return shop;
}

async function read(page: Page) {
  return page.evaluate(() => {
    const { game, app } = (window as unknown as GameWindow).simulator;
    const pet = game.companion.frame;
    return {
      pet: game.pet,
      frame: pet?.kind,
      hp: game.maxHealth,
      speed: game.walker.speed,
      drawn: pet && !!app.root.findByName('Pet ' + pet.kind)?.enabled,
      light: app.root.findByName('Firefly light')?.enabled,
      away: pet && Math.hypot(pet.x - game.walker.x, pet.z - game.walker.z),
    };
  });
}

test('Adopt a pet takes you to the closest store as you move around town', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  const panel = page.getByRole('tabpanel', { name: 'Activities' });
  for (const [x, z, name] of [[1125, -3129, 'Larkspur Pets'], [3731, 1080, 'Strawberry Pets']] as const) {
    await place(page, { x, z });
    await advanceTime(page, 240);
    await page.keyboard.press('Escape');
    await page.getByRole('tab', { name: 'Activities' }).click();
    const search = panel.getByRole('searchbox', { name: 'Search activities' });
    await search.fill('pet');
    await expect(panel.getByRole('button', { name: 'Go: Adopt a pet' })).toBeVisible();
    await search.press('Enter');
    await expect(page.locator('#menu')).toBeHidden();
    await advanceTime(page, 480);
    expect(await page.evaluate(() => (window as unknown as GameWindow).simulator.game.nearbySpot()?.name)).toBe(name);
    await page.keyboard.press('e');
    const shop = page.getByRole('dialog', { name });
    await expect(shop).toBeVisible();
    await shop.getByRole('button', { name: 'Close' }).click();
    await expect(page.locator('#hud')).toBeVisible();
  }
});

test('adopt, switch and dismiss companions at the four stores', async ({ page, browserName }) => {
  test.setTimeout(210_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startPlaying(page, browserName, '?quality=low&traffic=off', async () => {
    await page.getByRole('tab', { name: 'Activities' }).click();
    const panel = page.getByRole('tabpanel', { name: 'Activities' });
    for (const name of stores) await expect(panel).toContainText(name);
    await page.getByRole('tab', { name: 'Locations' }).click();
  });
  await skipDrawing(page);
  const adopt = async (index: number, name: string) => {
    const shop = await visit(page, index);
    await shop.getByRole('button', { name: 'Adopt ' + name }).click();
    await expect(page.locator('#hud')).toBeVisible();
    await advanceTime(page, 320);
    const state = await read(page);
    expect(state.drawn).toBe(true);
    expect(state.frame).toBe(state.pet);
  };
  await adopt(0, 'Dog');
  expect((await read(page)).away).toBeLessThan(2);
  await drawNow(page);
  await adopt(1, 'Cat');
  expect((await read(page)).hp).toBe(125);
  const cancel = await visit(page, 1);
  await cancel.getByText('Close').click();
  await expect(page.locator('#hud')).toBeVisible();
  expect((await read(page)).pet).toBe('cat');
  await adopt(2, 'Rabbit');
  await place(page, { x: 0, z: 0, yaw: 0 });
  await page.keyboard.down('Shift');
  await page.keyboard.down('w');
  await advanceTime(page, 480);
  await page.keyboard.up('w');
  await page.keyboard.up('Shift');
  expect((await read(page)).speed).toBeCloseTo(9, 1);
  await adopt(3, 'Fireflies');
  for (const setting of ['night', 'noon']) {
    await page.evaluate((mode) => {
      (window as unknown as GameWindow).simulator.clock.setting = mode;
    }, setting);
    await advanceTime(page, 480);
    await drawNow(page);
    expect((await read(page)).light).toBe(setting === 'night');
  }
  await adopt(0, 'Parrot');
  await page.evaluate(() => {
    const { game, monsters } = (window as unknown as GameWindow).simulator;
    const { x, y, z } = game.walker;
    Object.assign(monsters.addGroup('zombie', x, z + 1, 1)[0], { x, y, z: z + 1 });
  });
  await advanceTime(page, 240);
  expect(await page.evaluate(() => (window as unknown as GameWindow).simulator.game.companion.frame?.action)).toBeGreaterThan(0);
  await page.reload();
  await page.clock.resume();
  await waitForPlay(page);
  expect((await read(page)).pet).toBe('parrot');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const shop = await visit(page, 0);
  await shop.getByRole('button', { name: /Dismiss/ }).click();
  await expect(page.locator('#hud')).toBeVisible();
  expect((await read(page)).pet).toBeUndefined();
  expect(errors).toEqual([]);
});

test.describe('touch adoption', () => {
  test.use({ hasTouch: true, deviceScaleFactor: 0.5 });
  test('adopts a dog with Use and sees it intercept an attacker', async ({ page, browserName }) => {
    test.setTimeout(150_000);
    await startPlaying(page, browserName, '?quality=low&traffic=off&input=touch');
    await page.locator('#touch-tip-ok').tap();
    await skipDrawing(page);
    const first = await visit(page, 0, true);
    await first.getByRole('button', { name: 'Adopt Rabbit' }).tap();
    await expect(page.locator('#hud')).toBeVisible();
    await advanceTime(page, 200);
    expect((await read(page)).frame).toBe('rabbit');
    const shop = await visit(page, 0, true);
    await expect(shop.getByRole('button', { name: 'Selected Rabbit' })).toBeDisabled();
    await shop.getByRole('button', { name: 'Adopt Dog' }).tap();
    await expect(page.locator('#hud')).toBeVisible();
    await advanceTime(page, 200);
    const id = await page.evaluate(() => {
      const { game, monsters } = (window as unknown as GameWindow).simulator;
      const { x, y, z } = game.companion.frame!;
      return Object.assign(monsters.addGroup('zombie', x, z, 1)[0], { x, y, z }).id;
    });
    await advanceTime(page, 240);
    expect(await page.evaluate((id) => (window as unknown as GameWindow).simulator.monsters.monsters.find((m) => m.id === id)?.health, id)).toBe(40);
  });
});
