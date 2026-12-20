import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, driveFor, startPlaying, skipDrawing, drawNow } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = { game: import('../../src/gameplay/simulation').Simulation; wakes: import('../../src/gameplay/wakes').Wakes; audio: { state: { planeLoop: string | null; loops: number } } };

/** Fast-travels to a marina and climbs aboard one of its boats from the dock. */
async function board(page: import('@playwright/test').Page, marina: string, model: string) {
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: marina }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);
  const id = await page.evaluate((model) => {
    const game = (window as unknown as { simulator: Sim }).simulator.game;
    const boat = game.vehicles.find((e) => e.model === model && e.id.startsWith('marina-'))!;
    // On the dock beside it, or in the water if the dock's on its other side.
    const doors = [-1, 1].map((side) => game.entryPoint(boat.id, side));
    const door = doors.find((d) => d.y > game.world.waterLevel) ?? doors[0];
    Object.assign(game.walker, { ...door, y: Math.max(door.y, game.world.waterLevel - 1.25) });
    return boat.id;
  }, model);
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.mode)).toBe(id);
}

test('take a bowrider out from the marina: W speeds it over the water, and double E at speed is a swim', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await board(page, 'Schoonmaker Point Marina', 'runabout');
  await expect(page.locator('#mode')).toHaveText('Bowrider');
  await expect(page.locator('#activity')).toHaveText('Boating');
  // Throttle up and away from the dock.
  await driveFor(page, ['w'], 4000);
  const speed = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.boat!.speed);
  expect(speed).toBeGreaterThan(6);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.boat!.afloat)).toBe(true);
  await expect(page.locator('#speed')).toHaveText(/^[1-9]\d* mph$/);
  await expect(page.locator('#condition-row')).toBeVisible();
  // It leaves a wake: sources trail behind it, and the wake lifts the water out to its sides.
  const wake = await page.evaluate(() => {
    const { game, wakes } = (window as unknown as { simulator: Sim }).simulator;
    const boat = game.boat!;
    const b = boat.body.position,
      ahead = boat.body.forward;
    const mine = wakes.active(game.time).filter((s) => s.owner === game.mode);
    const behind = mine.every((s) => (s.x - b.x) * ahead.x + (s.z - b.z) * ahead.z < 0);
    let top = 0;
    for (const back of [10, 15, 20])
      for (let lat = -15; lat <= 15; lat += 0.25)
        top = Math.max(top, wakes.height(b.x - ahead.x * back - ahead.z * lat, b.z - ahead.z * back + ahead.x * lat, game.time));
    return { sources: mine.length, behind, top };
  });
  expect(wake.sources).toBeGreaterThan(3);
  expect(wake.behind).toBe(true);
  expect(wake.top).toBeGreaterThan(0.05);
  await drawNow(page);
  // The burst shares a mesh, but the older spray has already started to fade.
  const spray = await page.evaluate(() => {
    const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
    const active = app.root.find(e => e.name === 'Puff' && (e as import('playcanvas').Entity).enabled) as import('playcanvas').Entity[];
    return active.map(e => (e.render!.meshInstances[0].getParameter('material_opacity') as { data: number }).data);
  });
  expect(new Set(spray).size).toBeGreaterThan(1);
  expect(spray.every(alpha => alpha > 0 && alpha <= 0.5)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('bowrider.png') });
  // Over the side while it's moving: into the water, swimming.
  await page.keyboard.down('w');
  await advanceTime(page, 100);
  await page.keyboard.press('e');
  await page.keyboard.press('e');
  await page.keyboard.up('w');
  await advanceTime(page, 2500);
  const after = await page.evaluate(() => ({ mode: (window as unknown as { simulator: Sim }).simulator.game.mode, swimming: (window as unknown as { simulator: Sim }).simulator.game.walker.swimming }));
  expect(after).toEqual({ mode: 'foot', swimming: true });
});

test('stopped out on the water, E stands you on the bowrider’s deck, and E again takes the helm', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await board(page, 'Schoonmaker Point Marina', 'runabout');
  // Out from the dock, then let it coast down (about 8 s from full speed).
  await driveFor(page, ['w'], 2500);
  await advanceTime(page, 10_000);
  const coasting = await page.evaluate(() => {
    const v = (window as unknown as { simulator: Sim }).simulator.game.boat!.body.velocity;
    return Math.hypot(v.x, v.z);
  });
  expect(coasting).toBeLessThan(2);
  if (coasting > 0.5) await page.keyboard.press('e');
  await page.keyboard.press('e');
  await advanceTime(page, 1000);
  const aboard = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.walker;
    return { mode: game.mode, swimming: w.swimming, above: w.y - game.surfaceAt(w.x, w.z), deck: w.deck?.id ?? null };
  });
  expect(aboard.mode).toBe('foot');
  expect(aboard.swimming).toBe(false);
  expect(aboard.above).toBeGreaterThan(0);
  expect(aboard.deck).toMatch(/^marina-/);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('on-deck.png') });
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('Bowrider');
});

test('the speedboat at Richardson Bay Marina: W takes it past 15 m/s in 6 s, onto the plane and bow up', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await board(page, 'Richardson Bay Marina', 'speedboat');
  await expect(page.locator('#mode')).toHaveText('Speedboat');
  // Idling at the dock, its twin V8s play the recorded big-cam idle; under way, the modeled engine.
  const playing = () => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.audio.state.planeLoop);
  await expect.poll(playing).toBe('v8idle');
  await driveFor(page, ['w'], 6000);
  expect(await playing()).toBeNull();
  const boat = await page.evaluate(() => {
    const b = (window as unknown as { simulator: Sim }).simulator.game.boat!;
    return { speed: b.speed, afloat: b.afloat, planing: b.planing, pitch: Math.asin(b.body.forward.y) };
  });
  expect(boat.speed).toBeGreaterThan(15);
  // Tipped back on the plane, bow up (its running trim is 5°).
  expect(boat.pitch).toBeGreaterThan((2 * Math.PI) / 180);
  expect(boat.afloat).toBe(true);
  expect(boat.planing).toBeGreaterThan(0.5);
  await expect(page.locator('#details')).toContainText('On the plane');
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('speedboat.png') });
});

test('the sailboat shows its sail power and the wind, and hauls its sail in on W', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await board(page, 'Clipper Yacht Harbor', 'sloop');
  await expect(page.locator('#mode')).toHaveText('Sailboat');
  await expect(page.locator('#details')).toContainText('Sail 0%');
  await expect(page.locator('#details')).toContainText('Wind');
  await driveFor(page, ['w'], 1000);
  await advanceTime(page, 200);
  await expect(page.locator('#details')).toContainText(/Sail [3-6]\d%/);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('sailboat.png') });
});

test('the wind dial points the way the wind blows over the bow, longer in a storm, as the sailing weather comes in', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  type Weather = { setting: string; sailing: number; squall: number; felt(): { x: number; z: number } };
  type WithWeather = { simulator: Sim & { weather: Weather } };
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await board(page, 'Clipper Yacht Harbor', 'sloop');
  await expect(page.locator('#wind-dial')).toBeVisible();
  // Aboard, the sailing weather starts to come in (it takes 20 s; hurry it along).
  expect(await page.evaluate(() => (window as unknown as WithWeather).simulator.weather.sailing)).toBeGreaterThan(0);
  /** The dial as drawn, and as the felt wind over the bow says it should be. */
  const read = () =>
    page.evaluate(() => {
      const { game, weather } = (window as unknown as WithWeather).simulator;
      const dial = document.getElementById('wind-dial')!;
      const w = weather.felt(),
        f = game.boat!.body.forward;
      let angle = ((Math.atan2(w.x, -w.z) - Math.atan2(f.x, -f.z)) * 180) / Math.PI;
      angle = ((((angle + 180) % 360) + 360) % 360) - 180;
      return { angle: Number(dial.dataset.angle), length: Number(dial.dataset.length), expected: angle, wind: Math.hypot(w.x, w.z), squall: weather.squall };
    });
  /** The dial in this weather, out of any squall. */
  const inWeather = async (setting: string) => {
    await page.evaluate((setting) => Object.assign((window as unknown as WithWeather).simulator.weather, { setting, sailing: 1 }), setting);
    await advanceTime(page, 200);
    let d = await read();
    for (let tries = 0; d.squall > 0 && tries < 4; tries++) {
      await advanceTime(page, 60 * 1000 / 4);
      d = await read();
    }
    expect(Math.abs(((d.angle - d.expected + 540) % 360) - 180)).toBeLessThan(3);
    expect(d.length).toBeCloseTo(0.3 + 0.7 * Math.min(1, d.wind / 20), 1);
    return d;
  };
  const clear = await inWeather('clear');
  // A clear day still blows a sailing breeze.
  expect(clear.wind).toBeGreaterThan(5 * 0.7 - 0.1);
  const stormy = await inWeather('stormy');
  expect(stormy.length).toBeGreaterThan(clear.length);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('wind-dial.png') });
});

test('sailboats lie at anchor out in the bay: swim out to one and climb aboard', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  const anchored = await page.evaluate(() => {
    const game = (window as unknown as { simulator: Sim }).simulator.game;
    const boats = game.vehicles.filter((e) => e.id.startsWith('anchored-'));
    const boat = boats[0];
    // In the water beside it.
    const door = game.entryPoint(boat.id, -1);
    Object.assign(game.walker, { ...door, y: game.world.waterLevel - 1.25 });
    return { count: boats.length, models: [...new Set(boats.map((e) => e.model))] };
  });
  expect(anchored).toEqual({ count: 14, models: ['sloop'] });
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('Sailboat');
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('anchored-sailboat.png') });
});

test('Phoenix Landing: its marina under Marinas and its seaplane base under Airfields, each on its own dock, side by side', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  const arrive = async (name: string) => {
    await page.keyboard.press('Escape');
    await page.getByRole('tab', { name: 'Locations' }).click();
    await page.getByRole('button', { name, exact: true }).click();
    await captureMouse(page, 'Resume');
    await advanceTime(page, 300);
    return page.evaluate(() => {
      const game = (window as unknown as { simulator: Sim }).simulator.game;
      const me = game.active;
      const near = (id: string) => {
        const v = game.vehicles.find((e) => e.id === id);
        return v ? Math.hypot(v.spot.x - me.x, v.spot.z - me.z) : Infinity;
      };
      const boats = game.vehicles.filter((e) => e.id.startsWith('marina-') && Math.hypot(e.spot.x - me.x, e.spot.z - me.z) < 40).map((e) => e.model);
      return { mode: game.mode, x: me.x, z: me.z, boats, beaver: near('phoenix-beaver'), cub: near('phoenix-cub'), car: near('phoenix-landing-car') };
    });
  };
  // Listed in their own groups.
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Locations' }).click();
  await expect(page.getByRole('group', { name: 'Marinas' }).getByRole('button', { name: 'Phoenix Landing Marina', exact: true })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Airfields' }).getByRole('button', { name: 'Phoenix Landing Seaplane Base', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 100);

  const marina = await arrive('Phoenix Landing Marina');
  expect(marina.mode).toBe('foot');
  // Below the west end of Lagunitas Road in Ross, by the car park on the beach.
  expect(Math.hypot(marina.x + 1902, marina.z + 6402)).toBeLessThan(80);
  expect(marina.boats.length).toBeGreaterThanOrEqual(2);
  expect(marina.beaver).toBeLessThan(150);

  const base = await arrive('Phoenix Landing Seaplane Base');
  expect(base.mode).toBe('foot');
  expect(base.car).toBeLessThan(40);
  expect(Math.min(base.beaver, base.cub)).toBeLessThan(25);
  // Its own dock, apart from the marina's but in sight of it.
  const apart = Math.hypot(base.x - marina.x, base.z - marina.z);
  expect(apart).toBeGreaterThan(20);
  expect(apart).toBeLessThan(150);
});
