import { expect, test } from '@playwright/test';
import { seaModel } from '../../src/world/models/sealife';
import { advanceTime, captureMouse, startPlaying, openSettings, skipDrawing, drawNow } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
  weather: import('../../src/gameplay/weather').Weather;
  app: import('playcanvas').AppBase;
};

test('a storm brings rain and bigger waves, and you can dive into the bay and float back up', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  // The water's shaders compile (a shader that doesn't only logs an error and draws nothing).
  const shaderErrors: string[] = [];
  page.on('console', (m) => {
    if (/failed to (compile|link)/i.test(m.text())) shaderErrors.push(m.text());
  });
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await openSettings(page);
  await page.getByLabel('Weather').selectOption('stormy');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 400);
  const storm = await page.evaluate(() => {
    const { weather, app, world } = (window as unknown as { simulator: Sim }).simulator;
    // The same shelf and foam must run on the moving wave grid and the flat
    // water beyond it so the boundary never becomes a color change.
    const surface = (name: string) => (app.root.findByName(name) as import('playcanvas').Entity).render!.meshInstances[0].material;
    const waves = surface('Bay waves');
    if (!waves) throw new Error('Missing bay material');
    const shader = (waves as import('playcanvas').ShaderMaterial).shaderDesc!;
    const filtered = shader.fragmentGLSL?.includes('resolvedWave(dir * k)') && !shader.vertexGLSL?.includes('resolvedWave');
    const wash = shader.fragmentGLSL?.includes('mix(0.52, 0.18, streaks)') && !shader.vertexGLSL?.includes('streakNoise');
    const [x, z, u, v] = (waves.getParameter('uTerrain') as { data: number[] }).data;
    const terrain = world.terrain;
    const first = (terrain.minX - x) * u * terrain.cols;
    const last = terrain.rows - (terrain.maxZ - z) * v * terrain.rows;
    return { first, last, filtered, wash, wind: weather.wind, rain: weather.rain, falling: app.root.findByName('Rain')!.enabled, sameWater: !!waves && waves === surface('Bay') };
  });
  expect(storm.wind).toBeGreaterThan(15);
  expect(storm.rain).toBeGreaterThan(0.9);
  expect(storm.falling).toBe(true);
  expect(storm.sameWater).toBe(true);
  expect(storm.filtered).toBe(true);
  expect(storm.wash).toBe(true);
  expect(storm.first).toBeCloseTo(0.5, 3);
  expect(storm.last).toBeCloseTo(0.5, 3);
  // The forecast under the minimap: rain now and in every picture to come (specs/20-water.md#the-forecast).
  const forecast = page.locator('#forecast');
  await expect(forecast).toHaveAttribute('aria-label', 'Forecast: stormy now');
  expect(await forecast.locator('[data-icon]').evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.icon))).toEqual(Array(8).fill('storm'));
  const boxes = await page.evaluate(() => {
    // The longest of names, measured before the next frame rewrites it.
    document.querySelector('#location')!.textContent = 'Corte Madera Avenue · 12:39 PM';
    const of = (s: string) => document.querySelector(s)!.getBoundingClientRect();
    const [map, row, place, picture] = [of('#map'), of('#forecast'), of('#location'), of('#forecast .row [data-icon]')];
    const [now, ahead, panel] = [of('#forecast .now'), of('#forecast .ahead'), of('.map')];
    // Every picture whole and clear of the box, or wholly past the row's end.
    const cut = [...document.querySelectorAll('#forecast .row [data-icon]')].map((e) => e.getBoundingClientRect()).filter((b) => b.left < now.right + 2 || (b.left < ahead.right - 0.5 && b.right > ahead.right + 0.5)).length;
    return { under: row.top >= map.bottom && row.bottom <= place.top, over: row.width - map.width, hours: (2 * ahead.width) / picture.width, cut, spare: panel.right - map.right - (map.left - panel.left) };
  });
  expect(boxes.under).toBe(true);
  expect(Math.abs(boxes.over)).toBeLessThan(1);
  expect(boxes.hours).toBeGreaterThanOrEqual(12);
  expect(boxes.cut).toBe(0);
  expect(Math.abs(boxes.spare)).toBeLessThan(1);

  // Into deep water out in the bay.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const t = world.terrain;
    let best = { x: 0, z: 0, h: 0 };
    for (let x = t.minX; x < t.maxX; x += 40)
      for (let z = t.minZ; z < t.maxZ; z += 40) {
        const h = t.heightAt(x, z);
        if (h < best.h) best = { x, z, h };
      }
    Object.assign(game.walker, { x: best.x, z: best.z, y: -1.25 });
  });
  await advanceTime(page, 300);
  await page.keyboard.down('c');
  await advanceTime(page, 2500);
  await page.keyboard.up('c');
  await expect(page.locator('body')).toHaveClass(/underwater/);
  await expect(page.locator('#breath')).toBeVisible();
  await advanceTime(page, 12000);
  await expect(page.locator('body')).not.toHaveClass(/underwater/);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.walker.swimming)).toBe(true);
  await drawNow(page);
  expect(shaderErrors).toEqual([]);
});

test('swimming beside a marina dock, Space climbs you out onto it', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Schoonmaker Point Marina' }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);
  // In deep water off the side of the dock nearest you, facing it, clear of the boats.
  const dock = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.walker;
    const near = world.docks
      .filter((d) => d.solid)
      .sort((a, b) => Math.hypot((a.a.x + a.b.x) / 2 - w.x, (a.a.z + a.b.z) / 2 - w.z) - Math.hypot((b.a.x + b.b.x) / 2 - w.x, (b.a.z + b.b.z) / 2 - w.z))[0];
    const length = Math.hypot(near.b.x - near.a.x, near.b.z - near.a.z);
    const ux = (near.b.x - near.a.x) / length,
      uz = (near.b.z - near.a.z) / length;
    for (let t = 0.3; t <= 0.95; t += 0.05)
      for (const side of [-1, 1]) {
        const x = near.a.x + ux * length * t - uz * side * (near.width / 2 + 0.5),
          z = near.a.z + uz * length * t + ux * side * (near.width / 2 + 0.5);
        const deep = world.ground(x, z, -1).y < world.waterLevel - 1.4;
        const clear = game.vehicles.every((e) => e.physics.footprint().every((c) => Math.hypot(c.x - x, c.z - z) > c.radius + 1.5));
        if (!deep || !clear) continue;
        // Facing the dock: forward (−sin yaw, −cos yaw) along (uz, −ux) × side, back toward its middle line.
        Object.assign(w, { x, z, y: world.waterLevel - 1.25, yaw: Math.atan2(-uz * side, ux * side), swimming: true });
        return { y: near.y, found: true };
      }
    return { y: near.y, found: false };
  });
  expect(dock.found).toBe(true);
  await advanceTime(page, 400);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.walker.swimming)).toBe(true);
  await page.keyboard.press('Space');
  await advanceTime(page, 300);
  const out = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    return { swimming: game.walker.swimming, y: game.walker.y };
  });
  expect(out.swimming).toBe(false);
  expect(out.y).toBeCloseTo(dock.y, 1);
});

test('the Pacific swell lifts a swimmer in the surf at Stinson Beach, more than the bay does', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&weather=clear');
  await skipDrawing(page);
  // Swim 2.5–3 m deep off a beach and watch how far the water lifts and drops you over 8 s.
  const bob = async (where: 'pacific' | 'bay') => {
    await page.evaluate((w) => {
      const { game, world } = (window as unknown as { simulator: Sim }).simulator;
      let x: number, z: number;
      if (w === 'pacific') {
        const town = game.layout.places.find((p) => p.name === 'Stinson Beach')!.place;
        // Out from the town toward the south-south-west until the water is 2.5 m deep.
        let s = 0;
        do {
          s += 2;
          x = town.x - 0.43 * s;
          z = town.z + 0.9 * s;
        } while (-world.terrain.heightAt(x, z) < 2.5);
      } else {
        // Out in Richardson Bay, east of the airfield, 12 m deep.
        x = 5000;
        z = 3000;
      }
      Object.assign(game.walker, { x, z, y: 0, vy: 0, swimming: true, underwater: false });
    }, where);
    let low = Infinity,
      high = -Infinity;
    for (let i = 0; i < 20; i++) {
      await advanceTime(page, 400);
      const y = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.walker.y);
      low = Math.min(low, y);
      high = Math.max(high, y);
    }
    const swimming = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.walker.swimming);
    return { range: high - low, swimming };
  };
  const pacific = await bob('pacific');
  const bay = await bob('bay');
  expect(pacific.swimming).toBe(true);
  expect(bay.swimming).toBe(true);
  expect(pacific.range).toBeGreaterThan(0.35);
  expect(pacific.range).toBeGreaterThan(bay.range * 1.8);
});

test('a shark hit under water is knocked out: it floats up belly-up, then swims off', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  type Sea = Sim & { sealife: import('../../src/gameplay/sealife').SeaLife };
  // Out in the bay by a sailboat at anchor, where the water is deep, swimming.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sea }).simulator;
    const boat = game.entry('anchored-0')!.physics.body.position;
    game.travel({ x: boat.x + 12, z: boat.z, yaw: 0 });
  });
  await advanceTime(page, 3000);
  const id = await page.evaluate(() => {
    const { game, sealife } = (window as unknown as { simulator: Sea }).simulator;
    const shark = sealife.creatures.find((c) => c.kind === 'shark');
    if (!shark) return null;
    // Bring the diver within sight of it and fire a round at its middle from 6 m off.
    Object.assign(game.walker, { x: shark.x - 6, z: shark.z, y: Math.min(shark.y, game.world.waterLevel - 1.25) });
    const V3 = game.vehicles[0].physics.body.position.constructor as new (x: number, y: number, z: number) => import('../../src/physics/math').V3;
    const h = game.raycast(new V3(shark.x - 6, shark.y + 0.2, shark.z), new V3(1, 0, 0), 20);
    h?.target?.hit(20, { x: 2, z: 0 }, h.point, false, 'pistol');
    return h?.target?.ref?.on === 'sea' ? shark.id : null;
  });
  expect(id).not.toBeNull();
  const look = () =>
    page.evaluate((id) => {
      const { app, sealife, game } = (window as unknown as { simulator: Sea }).simulator;
      const c = sealife.creatures.find((q) => q.id === id)!;
      const drawn = app.root.find((e) => e.name === 'Sea creature').find((e) => Math.hypot(e.getPosition().x - c.x, e.getPosition().z - c.z) < 0.2);
      return { down: c.down, depth: game.world.waterLevel - c.y, up: drawn ? drawn.up.y : null };
    }, id);
  await advanceTime(page, 8000);
  const out = await look();
  expect(out.down).toBeGreaterThan(0);
  expect(out.depth).toBeLessThan(0.5);
  // Drawn belly-up.
  expect(out.up).toBeLessThan(-0.9);
  await advanceTime(page, 9000);
  const after = await look();
  expect(after.down).toBeLessThanOrEqual(0);
  expect(after.up).toBeGreaterThan(0.9);
});

// Thunderstorms (specs/20-water.md#thunderstorms): pinned, the lightning rolls in, flashes and is
// heard as the island storm's recorded thunder; in winter it's thundersnow, snow and hail together.
test('a thunderstorm rolls in with lightning and thunder, and is thundersnow in winter', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  type Thundery = Sim & {
    weather: { thunder: number; lightning: { strength: number; flash: number } };
    audio: { state: { recent: string[] } };
  };
  await startPlaying(page, browserName, '?quality=low&traffic=off&weather=thunder');
  await skipDrawing(page);
  await advanceTime(page, 2000);
  const read = () =>
    page.evaluate(() => {
      const { weather, audio, app } = (window as unknown as { simulator: Thundery }).simulator;
      return {
        kind: weather.kind,
        thunder: weather.thunder,
        rain: weather.rain,
        strength: weather.lightning.strength,
        flash: weather.lightning.flash,
        heard: audio.state.recent.filter((s) => s.startsWith('thunder')).length,
        snowing: app.root.findByName('Snowfall')!.enabled,
        hailing: app.root.findByName('Hailfall')!.enabled,
      };
    });
  let now = await read();
  expect(now.kind).toBe('thunder');
  expect(now.thunder).toBe(1);
  expect(now.rain).toBeGreaterThan(0.9);
  // Rolling in over a minute: a little way in after two seconds.
  expect(now.strength).toBeGreaterThan(0);
  expect(now.strength).toBeLessThan(0.2);
  // Brought to its height, it flashes and the recorded thunder follows.
  await page.evaluate(() => {
    (window as unknown as { simulator: Thundery }).simulator.weather.lightning.strength = 1;
  });
  let flashed = false;
  for (let t = 0; t < 40_000 && !(flashed && now.heard > 0); t += 100) {
    await advanceTime(page, 100);
    now = await read();
    flashed ||= now.flash > 0.5;
  }
  expect(flashed).toBe(true);
  expect(now.heard).toBeGreaterThan(0);

  // Winter's is thundersnow: snow and hail fall together, and the setting says so.
  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeVisible();
  await page.getByRole('radiogroup', { name: 'Season' }).getByText(/winter/i).click();
  await expect(page.getByLabel('Weather').locator('option:checked')).toHaveText('Thundersnow');
  await page.getByRole('button', { name: /Resume/ }).click();
  await advanceTime(page, 400);
  now = await read();
  expect(now.kind).toBe('thunder');
  expect(now.rain).toBe(0);
  expect(now.snowing).toBe(true);
  expect(now.hailing).toBe(true);
});

test('the shark and ray each draw as one continuous model in the bay', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const boat = game.entry('anchored-0')!.physics.body.position;
    game.travel({ x: boat.x + 12, z: boat.z, yaw: 0 });
  });
  await advanceTime(page, 3000);
  type Sea = Sim & { sealife: import('../../src/gameplay/sealife').SeaLife };
  for (const kind of ['shark', 'ray'] as const) {
    const id = await page.evaluate((kind) => {
      const { game, sealife } = (window as unknown as { simulator: Sea }).simulator;
      const c = sealife.creatures.find((a) => a.kind === kind)!;
      Object.assign(game.walker, { x: c.x - 6, z: c.z, y: c.y });
      return c.id;
    }, kind);
    await advanceTime(page, 160);
    const triangles = await page.evaluate((id) => {
      const { app, sealife } = (window as unknown as { simulator: Sea }).simulator;
      const c = sealife.creatures.find((a) => a.id === id)!;
      const actor = app.root.find((e) => e.name === 'Sea creature').find((e) => Math.hypot(e.getPosition().x - c.x, e.getPosition().z - c.z) < 0.2);
      return (actor as import('playcanvas').Entity).render!.meshInstances.map((mi) => mi.mesh!.primitive[0].count / 3);
    }, id);
    expect(triangles).toEqual([seaModel(kind).triangleCount]);
  }
});
