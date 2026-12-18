import { expect, test, type Page } from '@playwright/test';
import { advanceTime, drawNow, look, skipDrawing, startPlaying } from './controls';

test.use({ deviceScaleFactor: 0.75 });
test.describe.configure({ timeout: 180_000 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  app: import('playcanvas').AppBase;
  weather: import('../../src/gameplay/weather').Weather;
};

async function fly(page: Page, id: string, speed: number, throttle = 1) {
  const ok = await page.evaluate(
    ({ id, speed, throttle }) => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      const b = game.entry(id)!.physics.body.position;
      return game.startFlight(id, { x: b.x, y: 1200, z: b.z, yaw: 0, speed, throttle });
    },
    { id, speed, throttle },
  );
  expect(ok).toBe(true);
  await advanceTime(page, 240);
}

const visible = (page: Page, name: string) =>
  page.evaluate((name) => {
    const { app } = (window as unknown as { simulator: Sim }).simulator;
    return !!app.root.findByName(name)?.enabled;
  }, name);

test('Arcade pulls to each jet’s limit, stays gentler in the 172 and unloads on release', async ({ page, browserName }) => {
  await startPlaying(page, browserName, '?quality=low&traffic=off&flight=arcade&weather=clear');
  await skipDrawing(page);
  const meter = page.locator('#g-load');
  for (const [id, speed, expected] of [['jet', 150, 6.5], ['rb-f16-0', 230, 9], ['plane', 57, 2.4]] as const) {
    await fly(page, id, speed);
    await page.keyboard.down('ArrowDown');
    await advanceTime(page, 1080);
    const load = parseFloat(await meter.innerText());
    expect(Math.abs(load - expected), id + ' reached ' + load + ' g').toBeLessThan(id === 'plane' ? 0.4 : 0.15);
    await page.keyboard.up('ArrowDown');
    await advanceTime(page, 1600);
    expect(parseFloat(await meter.innerText())).toBeLessThan(2);
  }
});

test('F-16 dry stop, afterburner, high-g pull, unload and eject', async ({ page, browserName }) => {
  await startPlaying(page, browserName, '?quality=low&traffic=off&flight=pro&weather=clear');
  await skipDrawing(page);
  await fly(page, 'rb-f16-0', 225, 0.9);
  await page.keyboard.down('w');
  await advanceTime(page, 720);
  await page.keyboard.down('w');
  await advanceTime(page, 160);
  await expect(page.locator('#ab-light')).toHaveText('W for AB');
  expect(await visible(page, 'Afterburner')).toBe(false);
  await page.keyboard.up('w');
  await page.keyboard.press('w');
  await advanceTime(page, 560);
  await expect(page.locator('#ab-light')).toHaveClass(/lit/);
  expect(await visible(page, 'Afterburner')).toBe(true);
  // Inspect the plume in profile as well as straight down the nozzle.
  await page.mouse.down({ button: 'right' });
  await advanceTime(page, 80);
  await look(page, 520, 0);
  await advanceTime(page, 400);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('burner.png') });
  await page.mouse.up({ button: 'right' });
  await page.keyboard.down('ArrowDown');
  await advanceTime(page, 1200);
  const g = parseFloat(await page.locator('#g-load').innerText());
  expect(g).toBeGreaterThan(8.7);
  expect(g).toBeLessThan(9.2);
  const opacity = Number(await page.locator('#g-shade').evaluate((el) => el.style.opacity));
  expect(opacity).toBeGreaterThan(0.2);
  expect(opacity).toBeLessThanOrEqual(0.6);
  const condition = await page.locator('#condition').boundingBox();
  const panel = await page.locator('#hud .mode').boundingBox();
  expect(condition!.x + condition!.width).toBeLessThan(panel!.x + panel!.width);
  const meter = await page.locator('#g-load').boundingBox();
  const prompt = await page.locator('#prompt').boundingBox();
  expect(meter!.x).toBeGreaterThan(prompt!.x + prompt!.width);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('pull.png') });
  await page.keyboard.press('v');
  await advanceTime(page, 160);
  await expect(page.locator('#g-shade')).toBeVisible();
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('cockpit.png') });
  await page.keyboard.up('ArrowDown');
  await page.keyboard.press('s');
  await advanceTime(page, 1600);
  await expect(page.locator('#g-shade')).toBeHidden();
  expect(await visible(page, 'Afterburner')).toBe(false);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#prompt')).toContainText('E again · Eject');
  await page.keyboard.press('e');
  await advanceTime(page, 240);
  expect(await visible(page, 'Ejection seat')).toBe(true);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('seat.png') });
  await advanceTime(page, 640);
  await expect(page.locator('#mode')).toHaveText('Ejection seat');
  expect(await visible(page, 'Seat drogue')).toBe(true);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('drogue.png') });
  const reading = await page.locator('#speed').boundingBox();
  const drogueHint = await page.locator('#prompt').boundingBox();
  expect(reading!.x).toBeGreaterThan(drogueHint!.x + drogueHint!.width);
  await advanceTime(page, 2600);
  expect(await visible(page, 'Seat drogue')).toBe(false);
  await expect(page.locator('#mode')).toHaveText('Parachute');
  await expect(page.locator('#g-load')).toBeHidden();
});

test('wet and dry wingtips, 172 stall buffet and a manual bailout from hover', async ({ page, browserName }) => {
  await startPlaying(page, browserName, '?quality=high&traffic=off&flight=pro&weather=clear');
  await skipDrawing(page);
  await fly(page, 'rb-f16-0', 175);
  expect(await visible(page, 'Wingtip vapor')).toBe(false);
  await page.evaluate(() => ((window as unknown as { simulator: Sim }).simulator.weather.setting = 'stormy'));
  await page.keyboard.down('ArrowDown');
  await advanceTime(page, 1040);
  expect(await visible(page, 'Wingtip vapor')).toBe(true);
  expect(await visible(page, 'Wing condensation')).toBe(true);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('vapor.png') });
  await page.keyboard.up('ArrowDown');
  await fly(page, 'plane', 32);
  await page.keyboard.down('ArrowDown');
  await advanceTime(page, 1200);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.plane!.buffet)).toBeGreaterThan(0);
  await page.keyboard.up('ArrowDown');
  await fly(page, 'heli', 0, 0.5);
  await page.keyboard.press('e');
  await advanceTime(page, 80);
  await expect(page.locator('#prompt')).toContainText('again · Bail out');
  await page.keyboard.press('e');
  await advanceTime(page, 800);
  await expect(page.locator('#mode')).toHaveText('Free fall');
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toHaveText('Parachute');
});

test.describe('touch', () => {
  test.use({ hasTouch: true });
  test('full lever makes AB available, two Use taps eject', async ({ page, browserName }) => {
    await startPlaying(page, browserName, '?quality=low&traffic=off&input=touch&flight=arcade&time=night');
    await skipDrawing(page);
    const tip = page.getByRole('dialog', { name: 'Touch controls' });
    if (await tip.isVisible()) await tip.getByRole('button', { name: 'Got it' }).tap();
    await fly(page, 'rb-f16-0', 180);
    const ab = page.locator('.tb-burner');
    await ab.tap();
    await advanceTime(page, 520);
    expect(await visible(page, 'Afterburner')).toBe(true);
    await drawNow(page);
    await page.screenshot({ path: test.info().outputPath('touch-night.png') });
    await ab.tap();
    await advanceTime(page, 320);
    expect(await visible(page, 'Afterburner')).toBe(false);
    const use = page.locator('.tb-use');
    await use.tap();
    await advanceTime(page, 160);
    await expect(page.locator('#prompt')).toContainText('Tap Use again');
    await use.tap();
    await advanceTime(page, 880);
    await expect(page.locator('#mode')).toHaveText('Ejection seat');
    await advanceTime(page, 2400);
    await expect(page.locator('#mode')).toHaveText('Parachute');
  });
});
