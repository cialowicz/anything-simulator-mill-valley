import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, skipDrawing, startPlaying, drawNow } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = { simulator: { game: import('../../src/gameplay/simulation').Simulation } };

test('choose a place for directions, follow the turn sign, and open the big map', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await skipDrawing(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeVisible();
  await page.getByLabel('Directions').selectOption({ label: 'Richardson Bay Airfield' });
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);
  const sign = page.locator('#direction');
  await expect(sign).toBeVisible();
  await expect(sign.locator('.text')).toHaveText(/^(Turn (left|right)( onto .+)?|Arrive at Richardson Bay Airfield)$/);
  await expect(sign.locator('.distance')).toHaveText(/\d+(\.\d)? (ft|mi)/);
  const route = await page.evaluate(() => (window as unknown as { simulator: { nav: { route: { length: number } | null } } }).simulator.nav.route?.length ?? 0);
  expect(route).toBeGreaterThan(3000);

  // Tab opens the big map and pauses the game, the menu out of sight; Tab again plays on.
  const bigmap = page.locator('#bigmap');
  const simTime = () => page.evaluate(() => (window as unknown as Sim).simulator.game.time);
  await expect(bigmap).toBeHidden();
  await page.keyboard.press('Tab');
  await expect(bigmap).toBeVisible();
  await advanceTime(page, 100);
  const opened = await simTime();
  await advanceTime(page, 300);
  expect(await simTime()).toBe(opened);
  await expect(page.locator('#menu')).toBeHidden();
  await expect(bigmap).toHaveAttribute('data-zoom', '1.00');
  // The wheel zooms in about the pointer; dragging moves the map; Whole map puts it back.
  await page.mouse.move(300, 200);
  await page.mouse.wheel(0, -400);
  await advanceTime(page, 100);
  expect(Number(await bigmap.getAttribute('data-zoom'))).toBeGreaterThan(1.5);
  const center = await bigmap.getAttribute('data-center');
  await page.mouse.down();
  await page.mouse.move(420, 260, { steps: 4 });
  await page.mouse.up();
  await advanceTime(page, 100);
  expect(await bigmap.getAttribute('data-center')).not.toBe(center);
  await page.getByRole('button', { name: 'Whole map' }).click();
  await advanceTime(page, 100);
  await expect(bigmap).toHaveAttribute('data-zoom', '1.00');
  await page.keyboard.press('Tab');
  await expect(bigmap).toBeHidden();
  await expect(page.locator('#hud')).toBeVisible();
  await advanceTime(page, 300);
  expect(await simTime()).toBeGreaterThan(opened);
  // Esc closes it too, back into the game rather than to the menu.
  await page.keyboard.press('Tab');
  await expect(bigmap).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(bigmap).toBeHidden();
  await expect(page.locator('#hud')).toBeVisible();
  await expect(page.locator('#menu')).toBeHidden();
  await advanceTime(page, 100);
  await expect(bigmap).toBeHidden();

  // The minimap turns with you: facing north the N is at the top; facing east, on the left.
  const north = async (yaw: number) => {
    await page.evaluate((yaw) => ((window as unknown as Sim).simulator.game.walker.yaw = yaw), yaw);
    await advanceTime(page, 200);
    const [x, y] = (await page.locator('#map').getAttribute('data-north'))!.split(',').map(Number);
    const { width, height } = await page.locator('#map').evaluate((c: HTMLCanvasElement) => ({ width: c.width, height: c.height }));
    return { x: x / width, y: y / height };
  };
  const up = await north(0);
  expect(up.x).toBeCloseTo(0.5, 1);
  expect(up.y).toBeLessThan(0.2);
  const east = await north(-Math.PI / 2);
  expect(east.x).toBeLessThan(0.2);
  expect(east.y).toBeCloseTo(0.5, 1);
});

test('jump to another place from the driver’s seat: you arrive on foot, the car stays behind', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  const car = await page.evaluate(() => {
    const { game } = (window as unknown as Sim).simulator;
    const b = game.current!.physics.body.position;
    return { mode: game.mode, x: b.x, z: b.z };
  });
  expect(car.mode).not.toBe('foot');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Tiburon' }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);
  const after = await page.evaluate((car) => {
    const { game } = (window as unknown as Sim).simulator;
    const b = game.entry(car.mode)!.physics.body.position;
    const tiburon = game.layout.places.find((p) => p.name === 'Tiburon')!.place;
    return { mode: game.mode, fromPlace: Math.hypot(game.walker.x - tiburon.x, game.walker.z - tiburon.z), carMoved: Math.hypot(b.x - car.x, b.z - car.z) };
  }, car);
  expect(after.mode).toBe('foot');
  expect(after.fromPlace).toBeLessThan(5);
  expect(after.carMoved).toBeLessThan(3);
});

test('start at Hawk Hill, picked in the start menu and remembered', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low', async () => {
    await page.getByLabel('Start at').selectOption({ label: 'Hawk Hill' });
  });
  await skipDrawing(page);
  await advanceTime(page, 200);
  await expect(page.locator('#start-label')).toBeHidden();
  const at = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    return { mode: game.mode, x: game.walker.x, z: game.walker.z, y: game.walker.y };
  });
  // The summit, 37.8836° N, 122.5301° W.
  const top = {
    x: (-122.53014940189036 + 122.54801) * (Math.PI / 180) * 6378137 * Math.cos(37.90649 * (Math.PI / 180)),
    z: -(37.88359183428171 - 37.90649) * (Math.PI / 180) * 6378137,
  };
  expect(at.mode).toBe('foot');
  expect(Math.hypot(at.x - top.x, at.z - top.z)).toBeLessThan(30);
  expect(at.y).toBeGreaterThan(110);
  // Remembered for next time.
  expect(await page.evaluate(() => localStorage.getItem('anything-simulator:start'))).toBe('Hawk Hill');
});

test('?at= in the address starts you at a place for the visit, remembering nothing', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&at=hawk-hill', async () => {
    await expect(page.getByLabel('Start at').locator('option:checked')).toHaveText('Hawk Hill');
  });
  await skipDrawing(page);
  await advanceTime(page, 200);
  const at = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    return { mode: game.mode, x: game.walker.x, z: game.walker.z };
  });
  const top = {
    x: (-122.53014940189036 + 122.54801) * (Math.PI / 180) * 6378137 * Math.cos(37.90649 * (Math.PI / 180)),
    z: -(37.88359183428171 - 37.90649) * (Math.PI / 180) * 6378137,
  };
  expect(at.mode).toBe('foot');
  expect(Math.hypot(at.x - top.x, at.z - top.z)).toBeLessThan(30);
  expect(await page.evaluate(() => localStorage.getItem('anything-simulator:start'))).toBeNull();
});

test('the minimap shows the land around you from a few tiles, and the big map shows the whole map', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await skipDrawing(page);
  await advanceTime(page, 500);
  type Pictures = { kept: number; size: { width: number; height: number } };
  const kept = () => page.evaluate(() => (window as unknown as { simulator: { mapPictures: Pictures } }).simulator.mapPictures.kept);
  expect(await kept()).toBeGreaterThan(0);
  expect(await kept()).toBeLessThanOrEqual(16);
  // Downtown is land: most of the minimap is the ground's colors, not the water's blue.
  const land = (id: string) =>
    page.evaluate((id) => {
      const canvas = document.getElementById(id) as HTMLCanvasElement;
      const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
      let ground = 0,
        all = 0;
      for (let i = 0; i < data.length; i += 16) {
        all++;
        const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
        const water = Math.abs(r - 0x3f) < 12 && Math.abs(g - 0x7a) < 12 && Math.abs(b - 0x99) < 12;
        const night = r + g + b < 60;
        if (!water && !night) ground++;
      }
      return ground / all;
    }, id);
  expect(await land('map')).toBeGreaterThan(0.6);
  // Fast-travel across the map: the minimap still keeps no more than 16 tiles.
  for (const place of ['Bolinas', 'Bolinas Mesa Air Base', 'Hawk Hill']) {
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: place, exact: true }).click();
    await captureMouse(page, 'Resume');
    await advanceTime(page, 300);
    expect(await kept()).toBeLessThanOrEqual(16);
  }
  await page.keyboard.press('Tab');
  await expect(page.locator('#bigmap')).toBeVisible();
  await advanceTime(page, 100);
  expect(await land('bigmap')).toBeGreaterThan(0.2);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('bigmap.png') });
});

test.describe('on a Retina screen', () => {
  test.use({ deviceScaleFactor: 2 });

  test('the minimap is drawn with a pixel for every screen pixel it covers', async ({ page, browserName }) => {
    test.setTimeout(120_000);
    await startPlaying(page, browserName);
    await advanceTime(page, 300);
    const map = await page.locator('#map').evaluate((c: HTMLCanvasElement) => ({ width: c.width, height: c.height, shown: c.clientWidth, tall: c.clientHeight }));
    expect(map.width).toBe(map.shown * 2);
    expect(Math.abs(map.height - map.tall * 2)).toBeLessThanOrEqual(2);
  });
});
