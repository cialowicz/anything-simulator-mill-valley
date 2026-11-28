import { expect, test, type Page } from '@playwright/test';
import { advanceTime, captureMouse, driveFor, startPlaying, openSettings } from './controls';
import { loops, samples } from '../../src/audio/samples';

test.use({ deviceScaleFactor: 0.5 });

type SoundReport = {
  context: string;
  engine: string;
  samples: number;
  loops: number;
  planeLoop: string | null;
  freewheel: number;
  siren: boolean;
  lastSample: string | null;
  echo: { street: number; canyon: number };
  engineFreq: number;
  engineGain: number;
  horn: boolean;
  rain: { model: string; rain: number; roof: boolean };
};
type Sim = { game: import('../../src/gameplay/simulation').Simulation; audio: { state: SoundReport } };

const sound = (page: Page) => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.audio.state);

/** Puts the walker at a vehicle's door and gets in. */
async function board(page: Page, id: string) {
  await page.evaluate((id) => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint(id, -1));
  }, id);
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
}

test('sound starts with Play, recordings and the modeled engine load, downtown echoes like a street, the pistol plays a recorded shot, the Maluch revs, and H sounds the horn', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await expect.poll(async () => (await sound(page)).context).toBe('running');
  await expect.poll(async () => (await sound(page)).engine).toBe('modeled');
  // Every recorded sound and engine loop loads.
  await expect.poll(async () => (await sound(page)).samples).toBe(Object.keys(samples).length);
  await expect.poll(async () => (await sound(page)).loops).toBe(Object.keys(loops).length);
  await advanceTime(page, 160);
  // Downtown, where you start, the buildings give a street echo.
  await expect.poll(async () => (await sound(page)).echo.street).toBeGreaterThan(0.1);
  const echo = (await sound(page)).echo;
  expect(echo.street).toBeGreaterThan(echo.canyon);
  // The pistol plays a recorded shot.
  await page.keyboard.press('2');
  await advanceTime(page, 160);
  await page.mouse.down();
  await advanceTime(page, 100);
  await page.mouse.up();
  await expect.poll(async () => (await sound(page)).lastSample).toBe('pistol');
  await page.keyboard.press('0');
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  const idle = await sound(page);
  expect(idle.engineGain).toBeGreaterThan(0);
  await page.keyboard.down('w');
  await advanceTime(page, 2500);
  const revving = await sound(page);
  await page.keyboard.up('w');
  expect(revving.engineFreq).toBeGreaterThan(idle.engineFreq * 1.5);
  await page.keyboard.press('h');
  await expect.poll(async () => (await sound(page)).horn).toBe(true);
  await driveFor(page, ['Space'], 200);
});

test('the BMX ticks its freewheel coasting and rings its bell, and the Cessna plays its recorded engine', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await expect.poll(async () => (await sound(page)).loops).toBe(Object.keys(loops).length);
  await board(page, 'bmx');
  await driveFor(page, ['w'], 2500);
  // Coasting, the freewheel ticks.
  await advanceTime(page, 200);
  expect((await sound(page)).freewheel).toBeGreaterThan(0);
  await page.keyboard.press('h');
  await expect.poll(async () => (await sound(page)).horn).toBe(true);
  await expect.poll(async () => (await sound(page)).lastSample).toBe('bell');
  await driveFor(page, ['Space'], 1500);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await board(page, 'plane');
  await page.keyboard.down('w');
  await advanceTime(page, 1000);
  await expect.poll(async () => (await sound(page)).planeLoop).toBe('piston');
  await page.keyboard.up('w');
});

test("L wails a police cruiser's siren, and its V8 burbles", async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await expect.poll(async () => (await sound(page)).engine).toBe('modeled');
  await board(page, 'police-0');
  expect((await sound(page)).siren).toBe(false);
  // A V8 at idle fires four times per turn.
  await expect.poll(async () => (await sound(page)).engineFreq).toBeCloseTo((800 / 60) * 4, 0);
  await page.keyboard.press('l');
  await advanceTime(page, 200);
  expect((await sound(page)).siren).toBe(true);
  await page.keyboard.press('l');
  await advanceTime(page, 200);
  expect((await sound(page)).siren).toBe(false);
});

test("the fire engine plays the Humvee's recorded diesel", async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await expect.poll(async () => (await sound(page)).loops).toBe(Object.keys(loops).length);
  await board(page, 'fire-engine');
  await expect(page.locator('#mode')).toHaveText('Fire engine');
  await expect.poll(async () => (await sound(page)).planeLoop).toBe('diesel');
});

test('a storm rains through the rain model, and drums on the roof from the driver\'s seat but not behind the chase camera', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await expect.poll(async () => (await sound(page)).rain.model).toBe('modeled');
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await openSettings(page);
  await page.getByLabel('Weather').selectOption('stormy');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 400);
  expect((await sound(page)).rain.rain).toBeGreaterThan(0.9);
  expect((await sound(page)).rain.roof).toBe(false);
  await board(page, 'police-0');
  expect((await sound(page)).rain.roof).toBe(false);
  await page.keyboard.press('v');
  await advanceTime(page, 160);
  expect((await sound(page)).rain.roof).toBe(true);
  await page.keyboard.press('v');
  await advanceTime(page, 160);
  expect((await sound(page)).rain.roof).toBe(false);
});
