import { expect, test } from '@playwright/test';
import { aimSpeed } from '../../src/gameplay/simulation';
import { advanceTime, captureMouse, driveFor, look, startPlaying, state } from './controls';

test.use({ deviceScaleFactor: 0.5 });

test('taxi the A-37B onto the runway, take off with the mouse, turn, then reset', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Richardson Bay Airfield' }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 240);
  await expect(page.locator('#prompt')).toContainText('Cessna A-37B');
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toHaveText('Cessna A-37B');
  await expect(page.locator('#objective')).toContainText('take off');
  // The jet faces the runway. Aim a quarter turn right, along runway 30, and taxi onto it.
  const parked = await state(page);
  await look(page, Math.PI / 2 / aimSpeed, 0);
  await driveFor(page, ['w'], 500);
  for (let i = 0; i < 40; i++) {
    await advanceTime(page, 400);
    const s = await state(page);
    const turned = Math.atan2(Math.sin(s.yaw - parked.yaw), Math.cos(s.yaw - parked.yaw));
    if (turned < -1.4) break;
  }
  // Full power, and pull the mouse back (down) to raise the aim 10°, like a yoke.
  await look(page, 0, (10 * Math.PI) / 180 / aimSpeed);
  await driveFor(page, ['w'], 2000);
  for (let i = 0; i < 60; i++) {
    await advanceTime(page, 500);
    if ((await page.locator('#objective').textContent())?.includes('Fly anywhere')) break;
  }
  await expect(page.locator('#objective')).toContainText('Fly anywhere');
  await advanceTime(page, 6000);
  const climbing = await state(page);
  expect(climbing.y).toBeGreaterThan(40);
  // Aim left and a little down: the airplane banks and turns.
  await look(page, -1 / aimSpeed, -0.1 / aimSpeed);
  await advanceTime(page, 8000);
  const turned = await state(page);
  expect(Math.cos(turned.yaw - climbing.yaw)).toBeLessThan(0.7);
  // Hold D: the rudder swings the nose right.
  const before = await state(page);
  await driveFor(page, ['d'], 3000);
  const after = await state(page);
  expect(Math.atan2(Math.sin(after.yaw - before.yaw), Math.cos(after.yaw - before.yaw))).toBeLessThan(-0.25);
  // Let go: the wings stay near level, with no rocking from side to side.
  let bank = 0;
  for (let i = 0; i < 12; i++) {
    await advanceTime(page, 500);
    bank = Math.max(
      bank,
      await page.evaluate(() => {
        const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
        return Math.abs(Math.asin(game.entry(game.mode)!.physics.body.right.y));
      }),
    );
  }
  expect(bank).toBeLessThan((15 * Math.PI) / 180);
  await expect(page.locator('#overlay')).toBeVisible();
  await page.keyboard.press('Backspace');
  await advanceTime(page, 300);
  await expect(page.locator('#objective')).toContainText('take off');
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toHaveText('On foot');
});

test('bail out of the A-37B in flight with E, then open the parachute with E', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Richardson Bay Airfield' }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 240);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toHaveText('Cessna A-37B');
  // 400 m up and flying at 60 m/s.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    const p = game.entry(game.mode)!.physics as import('../../src/physics/plane').Plane;
    p.body.position = p.body.position.add(p.body.up.scale(400));
    p.body.velocity = p.body.forward.scale(60);
    p.airborne = true;
    p.engine = 0.7;
    p.controls = { ...p.controls, throttle: 0.7 };
    game.center();
  });
  await advanceTime(page, 300);
  await expect(page.locator('#prompt')).toContainText('E · Bail out');
  await page.keyboard.press('e');
  await advanceTime(page, 1000);
  await expect(page.locator('#mode')).toHaveText('Free fall');
  await page.keyboard.press('e');
  await advanceTime(page, 1000);
  await expect(page.locator('#mode')).toHaveText('Parachute');
});

test('nav lights: dark when parked, steady with a flashing beacon aboard, halos at night', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  const panel = page.locator('#settings-panel');
  if (!(await panel.evaluate((d) => (d as HTMLDetailsElement).open))) await panel.locator('summary').click();
  await page.getByLabel('Time of day').selectOption('night');
  await page.getByRole('button', { name: 'Richardson Bay Airfield' }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 400);
  type Lit = { position: boolean; beacon: boolean; strobe: boolean; halos: number } | null;
  const lit = (id: string) =>
    page.evaluate((id) => {
      const { vehicles } = (window as unknown as { simulator: { vehicles: Map<string, { navLit: Lit }> } }).simulator;
      return vehicles.get(id)?.navLit ?? null;
    }, id);
  // The A-37B, parked with nobody aboard, is dark.
  expect(await lit('jet')).toEqual({ position: false, beacon: false, strobe: false, halos: 0 });
  await expect(page.locator('#prompt')).toContainText('Cessna A-37B');
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toHaveText('Cessna A-37B');
  // Aboard: position lights on, the beacon flashes within a second, no strobes on the ground.
  let beacon = false;
  for (let i = 0; i < 16; i++) {
    await advanceTime(page, 80);
    const l = (await lit('jet'))!;
    expect(l.position).toBe(true);
    expect(l.strobe).toBe(false);
    expect(l.halos).toBeGreaterThanOrEqual(3);
    beacon ||= l.beacon;
  }
  expect(beacon).toBe(true);
});
