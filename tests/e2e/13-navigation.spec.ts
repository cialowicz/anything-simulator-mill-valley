import { expect, test } from '@playwright/test';
import { listedPlaces, travelGroups } from '../../src/gameplay/travel';
import { advanceTime, captureMouse, skipDrawing, startPlaying, drawNow, until } from './controls';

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
  const route = await page.evaluate(() => {
    const { nav } = (window as unknown as { simulator: { nav: import('../../src/gameplay/navigation').Navigator } }).simulator;
    return { length: nav.route?.length, lastRoad: nav.route?.legs.at(-1)?.edge.name };
  });
  expect(route.length).toBeGreaterThan(3000);
  expect(route.lastRoad).toBe('Airfield Road');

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
    // Start at opens the Play tab's picker; the row picked is marked, and Start at names it.
    await page.getByLabel('Start at').click();
    await expect(page.getByRole('navigation', { name: 'Where to start' })).toBeVisible();
    await page.getByRole('button', { name: 'Hawk Hill', exact: true }).click();
    await expect(page.getByLabel('Start at')).toHaveText('Hawk Hill');
    await expect(page.getByRole('button', { name: 'Hawk Hill', exact: true })).toHaveAttribute('aria-current', 'location');
    await expect(page.getByRole('button', { name: 'Downtown Mill Valley', exact: true })).not.toHaveAttribute('aria-current');
    // Pointed at, the picked row has one check at its end, and any other row one arrow: neither tiles nor goes.
    for (const name of ['Hawk Hill', 'Downtown Mill Valley']) {
      const row = page.getByRole('button', { name, exact: true });
      const markOf = () =>
        row.evaluate((b) => {
          const s = getComputedStyle(b);
          return { image: s.backgroundImage, repeat: s.backgroundRepeat, position: s.backgroundPositionX };
        });
      const before = await markOf();
      await row.hover();
      const mark = await markOf();
      expect(mark.image, name).toContain(name === 'Hawk Hill' ? 'M4 10.5' : 'M3 10h13');
      expect(mark.repeat, name).toBe('no-repeat');
      expect(mark.position, name).toBe(before.position);
      expect(mark.position, name).toContain('100%');
    }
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

test('the place picker: groups with their counts, search by keyword, Enter to go, and a signpost for directions', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.keyboard.press('Escape');
  const panel = page.getByRole('tabpanel', { name: 'Locations' });
  const rail = panel.getByRole('navigation', { name: 'Place groups' });
  const shown = panel.locator('#places .place-go:visible');
  // Compare the menu with the destination catalog. Marinas come from the map.
  const counts = travelGroups.map((group) => group === 'Marinas' ? 8 : listedPlaces[group].length);
  await expect(rail.getByRole('button')).toHaveText(travelGroups.map((group, i) => new RegExp(`^${group}\\s*${counts[i]}$`)));
  for (const group of ['Around Marin', 'Airfields'] as const) {
    await expect(panel.getByRole('group', { name: group, exact: true }).locator('.place-go')).toHaveText([...listedPlaces[group]]);
  }
  await expect(panel.locator('#places')).not.toContainText('18-wheeler');
  await expect(page.getByLabel('Directions').locator('optgroup[label="Airfields"] option')).toHaveText([
    'Richardson Bay Airfield', 'Manzanita Seaplane Base', 'Phoenix Landing Seaplane Base',
  ]);
  await expect(rail.getByRole('button', { name: /^Mill Valley/ })).toHaveAttribute('aria-current', 'true');
  // A group scrolls the list to its heading, and is lit.
  await rail.getByRole('button', { name: /^Marinas/ }).click();
  await expect(rail.getByRole('button', { name: /^Marinas/ })).toHaveAttribute('aria-current', 'true');
  await expect(rail.getByRole('button', { name: /^Mill Valley/ })).not.toHaveAttribute('aria-current');
  const below = await page.evaluate(() => {
    const list = document.getElementById('places')!;
    const heading = [...list.querySelectorAll('h3')].find((h) => h.textContent === 'Marinas')!;
    return heading.getBoundingClientRect().top - list.getBoundingClientRect().top;
  });
  expect(Math.abs(below)).toBeLessThan(2);
  // At the end of the list, where the last group can't reach the top, the last group is lit.
  await page.locator('#places').evaluate((list) => list.scrollTo({ top: list.scrollHeight }));
  await expect(rail.getByRole('button', { name: /^Emergency & bases/ })).toHaveAttribute('aria-current', 'true');
  await expect(rail.getByRole('button', { name: /^Marinas/ })).not.toHaveAttribute('aria-current');
  // Each row starts with an icon for what the place is, kept out of the button's name.
  const peak = panel.locator('.place-row', { has: page.getByRole('button', { name: 'Mt. Tam Peak', exact: true }) });
  await expect(peak.locator('.place-icon')).toHaveText('⛰️');
  await expect(peak.locator('.place-icon')).toHaveAttribute('aria-hidden', 'true');
  await expect(peak.locator('.place-go')).toHaveText('Mt. Tam Peak');
  // Searching by what's there: one place left, in its group.
  const search = panel.getByRole('searchbox', { name: 'Search places' });
  await search.fill('lighthouse');
  await expect(shown).toHaveText(['Duxbury Point Light']);
  await expect(rail.getByRole('button')).toHaveText([/^Around Marin\s*1$/]);
  await search.fill('zzz');
  await expect(shown).toHaveCount(0);
  await expect(panel.getByText('Nothing matches “zzz”')).toBeVisible();
  // Typing on the tab, outside a field, starts a search.
  await search.fill('');
  await page.getByRole('button', { name: 'Resume' }).focus();
  await page.keyboard.press('h');
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('h');
  // A signpost sets Directions to its place, and stays lit.
  await search.fill('hawk');
  const hawk = panel.locator('.place-row', { has: page.getByRole('button', { name: 'Hawk Hill', exact: true }) });
  await hawk.getByRole('button', { name: 'Show the way' }).click();
  await expect(page.getByLabel('Directions').locator('option:checked')).toHaveText('Hawk Hill');
  await expect(hawk.getByRole('button', { name: 'Show the way' })).toHaveAttribute('aria-pressed', 'true');
  // Enter goes to the first place left.
  await search.fill('lighthouse');
  await search.press('Enter');
  await expect(page.locator('#menu')).toBeHidden();
  const at = await page.evaluate(() => {
    const { game } = (window as unknown as Sim).simulator;
    const light = game.layout.places.find((p) => p.name === 'Duxbury Point Light')!.place;
    return Math.hypot(game.walker.x - light.x, game.walker.z - light.z);
  });
  expect(at).toBeLessThan(5);
});

test('?at= in the address starts you at a place for the visit, remembering nothing', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&at=hawk-hill', async () => {
    await expect(page.getByLabel('Start at')).toHaveText('Hawk Hill');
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
  // A miss paints rows over several frames before publishing a complete tile.
  await until(page, () => (window as unknown as { simulator: { mapPictures: Pictures } }).simulator.mapPictures.kept > 0, 5);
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

// specs/13-navigation.md#straight-there: a gold tab on the minimap's edge, straight to the objective.
test('a tab on the minimap points straight at the objective, or at the place picked in Directions', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 200);
  const tab = page.locator('.map .map-edge-tag.goal');
  /** Stands the player `south` m south of Mayor Rosa, the first objective, facing `yaw`. */
  const stand = async (south: number, yaw: number) => {
    await page.evaluate(
      ([south, yaw]) => {
        const { game, story } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation; story: import('../../src/gameplay/story').Story } }).simulator;
        const mayor = story.placeOf('mayor');
        Object.assign(game.walker, { x: mayor.x, z: mayor.z + south, yaw });
      },
      [south, yaw],
    );
    await advanceTime(page, 200);
  };
  const boxes = async () => ({ tab: (await tab.boundingBox())!, map: (await page.locator('#map').boundingBox())!, panel: (await page.locator('.map').boundingBox())! });
  // North of you and facing it: over the top, in the middle.
  await stand(600, 0);
  await expect(page.locator('#objective')).toContainText('Mayor Rosa');
  await expect(tab).toHaveText(/^★\s*0\.4 mi$/);
  let b = await boxes();
  expect(b.tab.y + b.tab.height).toBeLessThanOrEqual(b.panel.y + 1);
  expect(Math.abs(b.tab.x + b.tab.width / 2 - (b.map.x + b.map.width / 2))).toBeLessThan(8);
  // Turned to the east, it's on your left.
  await stand(600, -Math.PI / 2);
  b = await boxes();
  expect(b.tab.x + b.tab.width).toBeLessThanOrEqual(b.panel.x + 1);
  expect(Math.abs(b.tab.y + b.tab.height / 2 - (b.map.y + b.map.height / 2))).toBeLessThan(8);
  // Behind you, it covers neither the forecast nor the place.
  await stand(600, Math.PI);
  b = await boxes();
  for (const id of ['#forecast', '#location']) {
    const under = (await page.locator(id).boundingBox())!;
    expect(b.tab.y + b.tab.height <= under.y + 1 || b.tab.y >= under.y + under.height - 1, id).toBe(true);
  }
  // The star itself on the map: no tab.
  await stand(20, 0);
  await expect(tab).toHaveCount(0);
  // A place picked in Directions: the tab leads there, flagged.
  await page.keyboard.press('Escape');
  await page.getByLabel('Directions').selectOption({ label: 'Richardson Bay Airfield' });
  await captureMouse(page, 'Resume');
  await advanceTime(page, 200);
  await expect(tab).toHaveText(/^⚑\s*\d+\.\d mi$/);
});
