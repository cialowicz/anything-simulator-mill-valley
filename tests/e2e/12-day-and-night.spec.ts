import { expect, test, type Page } from '@playwright/test';
import { advanceTime, drawNow, startPlaying, openSettings, skipDrawing } from './controls';
// @ts-expect-error The build scripts are plain JavaScript modules.
import { decodePng } from '../../scripts/png.mjs';

test.use({ deviceScaleFactor: 0.5 });

/** Average brightness of the 3D view, 0–255. */
async function brightness(page: Page) {
  const png = decodePng(await page.locator('#game').screenshot()) as { pixels: Uint8Array; channels: number };
  let sum = 0;
  for (let i = 0; i < png.pixels.length; i += png.channels) sum += png.pixels[i] + png.pixels[i + 1] + png.pixels[i + 2];
  return sum / ((png.pixels.length / png.channels) * 3);
}

async function chooseTime(page: Page, time: string) {
  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeVisible();
  await openSettings(page);
  await page.getByLabel('Time of day').selectOption(time);
  await page.getByRole('button', { name: /Resume/ }).click();
  await expect(page.locator('#hud')).toBeVisible();
  await advanceTime(page, 400);
}

test('night falls when chosen: darker, lights on, and the clock reads 11 pm', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await chooseTime(page, 'noon');
  await expect(page.locator('#location')).toContainText('12:00 pm');
  const fill = () => page.evaluate(() => {
    const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
    const { r, g, b } = app.scene.ambientLight;
    return { r, g, b };
  });
  const noon = await fill();
  expect(noon.b - noon.r).toBeGreaterThan(0.08);
  const day = await brightness(page);
  await chooseTime(page, 'night');
  await expect(page.locator('#location')).toContainText('11:00 pm');
  const night = await brightness(page);
  const moon = await fill();
  expect(moon.b).toBeGreaterThan(moon.g);
  expect(moon.g).toBeGreaterThan(0.21);
  expect(moon.g).toBeLessThan(noon.g * 0.5);
  expect(night).toBeLessThan(day * 0.6);
  const lights = await page.evaluate(() => (window as unknown as { simulator: { sky: () => { lightsOn: boolean } } }).simulator.sky().lightsOn);
  expect(lights).toBe(true);
});

test('sunset holds the sun low at 7:45 pm with the lights coming on', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await chooseTime(page, 'sunset');
  await expect(page.locator('#location')).toContainText('7:45 pm');
  const sky = await page.evaluate(
    () => (window as unknown as { simulator: { sky: () => { lightsOn: boolean; daylight: number } } }).simulator.sky(),
  );
  expect(sky.lightsOn).toBe(true);
  expect(sky.daylight).toBeGreaterThan(0.5);
  expect(sky.daylight).toBeLessThan(1);
});

test('the town at night: streetlight pools, windows going out through the night, stars and the moon', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await skipDrawing(page);
  type Group = { glow: { entity: import('playcanvas').Entity; mesh: { primitive: { count: number }[] } } };
  const at = async (hour: number) => {
    await page.evaluate((h) => {
      const s = (window as unknown as { simulator: { clock: { follow: (h: number, t: string) => void }; weather: { setting: string } } }).simulator;
      s.clock.follow(h, 'cycle');
      s.weather.setting = 'clear';
    }, hour);
    await advanceTime(page, 400);
    return page.evaluate(() => {
      const s = (window as unknown as {
        simulator: {
          scenery: { lights: { groups: Set<Group> }; glows: Set<import('playcanvas').Entity> };
          nightSky: { moon: { enabled: boolean }; turning: { enabled: boolean } };
        };
      }).simulator;
      let lit = 0;
      for (const g of s.scenery.lights.groups) if (g.glow.entity.enabled) lit += g.glow.mesh.primitive[0].count;
      const lights = [...s.scenery.glows].filter((e) => e.name === 'Streetlight light' && e.enabled);
      // The lamp halo and pool share one render submission per active chunk.
      const batched = lights.every(e => e.render?.meshInstances.length === 1 && !e.render.castShadows);
      const pools = lights.length;
      const panes = [...s.scenery.lights.groups].filter(g => g.glow.entity.name === 'Lit windows' && g.glow.entity.enabled);
      const tinted = panes.length > 0 && panes.every(g => {
        const meshes = g.glow.entity.render!.meshInstances;
        const mat = meshes[0].material as import('playcanvas').StandardMaterial;
        return meshes.length === 1 && mat.emissiveVertexColor && mat.emissiveVertexColorChannel === 'aaa';
      });
      return { lit, pools, batched, tinted, moon: s.nightSky.moon.enabled, stars: s.nightSky.turning.enabled };
    });
  };
  const nine = await at(21);
  expect(nine.lit).toBeGreaterThan(0);
  expect(nine.pools).toBeGreaterThan(0);
  expect(nine.batched).toBe(true);
  expect(nine.tinted).toBe(true);
  await drawNow(page);
  const eleven = await at(23);
  expect(eleven.moon).toBe(true);
  expect(eleven.stars).toBe(true);
  const three = await at(3);
  expect(three.lit).toBeLessThan(nine.lit * 0.5);
  const noon = await at(12);
  expect(noon).toMatchObject({ lit: 0, pools: 0, moon: false, stars: false });
});

test('a foggy morning: forecast, thick in town, and from the air the town lies under it with the ridge clear above', async ({ page, browserName }, info) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await startPlaying(page, browserName, '?quality=low&traffic=off&season=summer');
  await skipDrawing(page);
  type Sim = {
    app: import('playcanvas').AppBase;
    clock: import('../../src/gameplay/sky').GameClock;
    weather: import('../../src/gameplay/weather').Weather;
    weatherClock: { hours: number };
    fog: { thickness: number; overhead: number; above: number; layer: { top: number } };
    world: import('../../src/world/map').MillValley;
    cameraRig: { update: () => void };
  };
  const at = async (hour: number, foggy: boolean) => {
    await page.evaluate(
      ([hour, foggy]) => {
        const { clock, weather, weatherClock } = (window as unknown as { simulator: Sim }).simulator;
        clock.follow(hour as number, 'cycle');
        weather.setting = foggy ? 'changing' : 'clear';
        // Well inside a foggy stretch of the weather.
        let h = 0;
        while (weather.setting === 'changing' && (weather.foggy(h) < 1 || weather.foggy(h + 1) < 1)) h += 0.1;
        weatherClock.hours = h;
      },
      [hour, foggy],
    );
    await advanceTime(page, 5000);
    return page.evaluate(() => {
      const { fog } = (window as unknown as { simulator: Sim }).simulator;
      return { thickness: fog.thickness, overhead: fog.overhead, above: fog.above, top: fog.layer.top, forecast: document.getElementById('forecast')!.getAttribute('aria-label') };
    });
  };
  const town = await at(7, true);
  expect(town.forecast).toContain('Forecast: fog now');
  expect(town.thickness).toBe(1);
  expect(town.overhead).toBeGreaterThan(0.4);
  expect(town.above).toBe(0);

  // From 500 m up, at downtown and at the highest ground within 1.8 km of it: the same view in the fog and without it.
  await page.addStyleTag({ content: 'body * { visibility: hidden !important } canvas#game { visibility: visible !important }' });
  const views = async (target: 'town' | 'ridge') => {
    const height = await page.evaluate((target) => {
      const { app, world, cameraRig } = (window as unknown as { simulator: Sim }).simulator;
      let best = { x: 0, z: 0, y: world.terrain.heightAt(0, 0) };
      if (target === 'ridge')
        for (let x = -1800; x <= 1800; x += 50)
          for (let z = -1800; z <= 1800; z += 50) {
            const y = world.terrain.heightAt(x, z);
            if (Math.hypot(x, z) < 1800 && y > best.y) best = { x, z, y };
          }
      const camera = app.root.findByName('Camera')!;
      // 600 m back from the ridge, toward town.
      const back = 600 / Math.max(1, Math.hypot(best.x, best.z));
      cameraRig.update = () => {
        camera.setPosition(best.x * (1 - back) + (target === 'town' ? 500 : 0), 500, best.z * (1 - back));
        camera.lookAt(best.x, best.y, best.z);
      };
      return best.y;
    }, target);
    // What's in view is built first.
    await advanceTime(page, 12_000);
    const look = async (foggy: boolean) => {
      await at(7, foggy);
      await drawNow(page);
      const picture = await page.locator('#game').screenshot();
      await info.attach(`${target} ${foggy ? 'in fog' : 'clear'}`, { body: picture, contentType: 'image/png' });
      const png = decodePng(picture) as { width: number; height: number; pixels: Uint8Array; channels: number };
      // The ground just short of the spot: its brightness, and how much it varies.
      const values: number[] = [];
      for (let y = Math.floor(png.height * 0.5); y < png.height * 0.65; y++)
        for (let x = Math.floor(png.width * 0.42); x < png.width * 0.58; x++) {
          const i = (y * png.width + x) * png.channels;
          values.push((png.pixels[i] + png.pixels[i + 1] + png.pixels[i + 2]) / 3);
        }
      const mean = values.reduce((a, b) => a + b, 0) / values.length;
      return { mean, spread: Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length) };
    };
    return { height, foggy: await look(true), clear: await look(false) };
  };
  const below = await views('town');
  expect(below.foggy.mean).toBeGreaterThan(below.clear.mean + 25);
  expect(below.foggy.spread).toBeLessThan(below.clear.spread * 0.6);
  const ridge = await views('ridge');
  expect(ridge.height).toBeGreaterThan(town.top + 20);
  expect(Math.abs(ridge.foggy.mean - ridge.clear.mean)).toBeLessThan(6);
  expect(Math.abs(ridge.foggy.spread - ridge.clear.spread)).toBeLessThan(6);

  const noon = await at(12, true);
  expect(noon.thickness).toBe(0);
  expect(noon.forecast).not.toContain('fog now');
  expect(errors).toEqual([]);
});

test('picked in the Weather setting, fog lies over the town at noon, and Clear lifts it', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&season=summer&time=noon&weather=clear');
  await skipDrawing(page);
  const pick = async (weather: string) => {
    await page.keyboard.press('Escape');
    await expect(page.locator('#menu')).toBeVisible();
    await page.getByLabel('Weather').selectOption({ label: weather });
    await page.getByRole('button', { name: /Resume/ }).click();
    await expect(page.locator('#hud')).toBeVisible();
    await advanceTime(page, 5000);
    return page.evaluate(() => {
      const { fog } = (window as unknown as { simulator: { fog: { thickness: number; overhead: number } } }).simulator;
      return { thickness: fog.thickness, over: fog.overhead > 0.4, forecast: document.getElementById('forecast')!.getAttribute('aria-label') };
    });
  };
  expect(await pick('Foggy')).toEqual({ thickness: 1, over: true, forecast: 'Forecast: fog now' });
  await expect(page.locator('#location')).toContainText('12:00 pm');
  expect(await pick('Clear')).toEqual({ thickness: 0, over: false, forecast: 'Forecast: clear now' });
});
