import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, look, openSettings, startPlaying, skipDrawing } from './controls';

// Flight controls (specs/59-flight-controls.md): the click is an aircraft's primary action and
// Q its secondary, in every aircraft.

test.use({ deviceScaleFactor: 0.5 });

type Sim = { game: import('../../src/gameplay/simulation').Simulation };

test('in the F-16, Q fires a Sidewinder and F fires nothing', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Bolinas Mesa Air Base' }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('base-f16-0', -1));
  });
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('F-16 Fighting Falcon');
  await expect(page.locator('#keys')).toContainText('Click gun · Q missile');
  await expect(page.locator('#ammo')).toHaveText(/^M61 Vulcan · Q Sidewinder/);
  // The rails take turns: the next missile's side flips with each launch.
  const rail = () => page.evaluate(() => ((window as unknown as { simulator: Sim }).simulator.game.entry('base-f16-0') as unknown as { pods?: { side: number } }).pods?.side ?? 0);
  await page.keyboard.press('f');
  await advanceTime(page, 300);
  expect(await rail()).toBe(0);
  await page.keyboard.press('q');
  await advanceTime(page, 100);
  expect(await rail()).toBe(1);
});

test('in the Cal Fire tanker, holding the click pours retardant', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('cargo', -1));
  });
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('C-130 Cal Fire tanker');
  await expect(page.locator('#keys')).toContainText('Click drops retardant');
  // Count where it lands: on the ground it coats around the airplane at once.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const w = window as unknown as { coats: number };
    w.coats = 0;
    const before = game.onRetardant;
    game.onRetardant = (x, z, r) => {
      w.coats++;
      before?.(x, z, r);
    };
  });
  const coats = () => page.evaluate(() => (window as unknown as { coats: number }).coats);
  await page.keyboard.down('u');
  await advanceTime(page, 500);
  await page.keyboard.up('u');
  await advanceTime(page, 300);
  expect(await coats()).toBe(0);
  await page.mouse.down();
  await advanceTime(page, 500);
  await page.mouse.up();
  await advanceTime(page, 300);
  expect(await coats()).toBeGreaterThan(0);
});

// specs/59-flight-controls.md#steps: Pro and Arcade on touch: the stick is the yoke, the lever
// beside the buttons the throttle, the brakes below idle and the rudder sideways.
test('on touch, Arcade flies by the stick and the throttle lever', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&input=touch');
  await skipDrawing(page);
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('plane', -1));
  });
  await advanceTime(page, 300);
  const use = page.getByRole('button', { name: 'Use', exact: true });
  await expect(use).toHaveClass(/ready/);
  await use.click();
  await advanceTime(page, 300);
  const seat = () =>
    page.evaluate(() => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      const c = game.plane!.controls;
      return { flight: game.flight, yoking: game.yoking, roll: game.yokeRoll, pitch: game.yokePitch, throttle: c.throttle, brake: c.brake, steer: c.steer };
    });
  expect(await seat()).toMatchObject({ flight: 'arcade', yoking: true });
  await expect(page.locator('#objective')).toContainText('Pull the stick back to take off · throttle lever up');

  // The lever: about three quarters up is about two thirds power.
  const lever = page.getByRole('slider', { name: 'Throttle' });
  await expect(lever).toBeVisible();
  const box = (await lever.boundingBox())!;
  const at = (up: number) => box.y + box.height * (1 - up);
  const mid = box.x + box.width / 2;
  await page.mouse.move(mid, at(0.25));
  await page.mouse.down();
  await page.mouse.move(mid, at(0.75), { steps: 4 });
  await advanceTime(page, 100);
  let s = await seat();
  expect(s.throttle).toBeGreaterThan(0.6);
  expect(s.throttle).toBeLessThan(0.7);
  await expect(lever).toHaveAttribute('aria-valuenow', String(Math.round(s.throttle * 100)));
  // Pushed sideways, it's the rudder, the nose wheel on the ground; let go, it springs back and the power stays.
  await page.mouse.move(mid + box.width, at(0.75), { steps: 3 });
  await advanceTime(page, 100);
  expect((await seat()).steer).toBeGreaterThan(0.3);
  await page.mouse.up();
  await advanceTime(page, 100);
  s = await seat();
  expect(s.steer).toBe(0);
  expect(s.throttle).toBeGreaterThan(0.6);
  // Below idle, the brakes.
  await page.mouse.move(mid, at(0.75));
  await page.mouse.down();
  await page.mouse.move(mid, at(0.02), { steps: 6 });
  await advanceTime(page, 100);
  s = await seat();
  expect(s.throttle).toBe(0);
  expect(s.brake).toBeGreaterThan(0.9);
  await expect(lever).toContainText('BRK');
  await page.mouse.up();

  // The stick is the yoke, nothing else: pushed left and back, it rolls left and pulls the nose up.
  const vp = page.viewportSize()!;
  const sx = vp.width * 0.15,
    sy = vp.height * 0.75;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(sx - 40, sy + 30, { steps: 4 });
  await advanceTime(page, 100);
  s = await seat();
  expect(s.roll).toBeLessThan(-0.3);
  expect(s.pitch).toBeGreaterThan(0.2);
  expect(s.steer).toBe(0);
  expect(s.throttle).toBe(0);
  await page.mouse.up();
  await advanceTime(page, 100);
  s = await seat();
  expect([s.roll, s.pitch]).toEqual([0, 0]);

  // Mouse aim, picked in Settings: the lever goes, the stick the throttle again.
  await page.getByRole('button', { name: 'Pause' }).click();
  await openSettings(page);
  await page.getByRole('combobox', { name: 'Flying' }).selectOption('Mouse aim');
  await page.getByRole('button', { name: 'Resume' }).click();
  await advanceTime(page, 100);
  expect((await seat()).flight).toBe('aim');
  await expect(lever).toBeHidden();
  await expect(page.locator('#objective')).toContainText('stick forward for power');
});

// Arcade by the mouse: banked and let go, it holds the bank and its height, the turn coordinated.
test('Arcade holds the bank and height it is left at', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&flight=arcade');
  await skipDrawing(page);
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('plane', -1));
  });
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  // Put in the air, cruising, as the flight tests do.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const p = game.plane!;
    const b = p.body;
    b.position = b.position.add(b.up.scale(600));
    b.velocity = b.forward.scale(50);
    p.airborne = true;
    p.engine = 0.75;
    p.controls = { ...p.controls, throttle: 0.75 };
  });
  const flying = () =>
    page.evaluate(() => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      const b = game.plane!.body;
      const local = b.orientation.unrotate(b.velocity);
      return { bank: (-Math.asin(b.right.y) * 180) / Math.PI, height: b.position.y, slip: (Math.atan2(local.x, -local.z) * 180) / Math.PI, flight: game.flight };
    });
  expect((await flying()).flight).toBe('arcade');
  await expect(page.locator('#keys')).toContainText('Arcade yoke (pull back to climb, let go to hold) · C center');
  await expect(page.locator('#keys')).not.toContainText('trim');
  // A nudge right on the mouse yoke (a third of its travel), then back to the middle.
  await look(page, 120, 0);
  await advanceTime(page, 900);
  await look(page, -120, 0);
  await advanceTime(page, 1500);
  const rolled = await flying();
  expect(rolled.bank).toBeGreaterThan(10);
  await advanceTime(page, 6000);
  const later = await flying();
  expect(Math.abs(later.bank - rolled.bank)).toBeLessThan(4);
  expect(Math.abs(later.height - rolled.height)).toBeLessThan(15);
  expect(Math.abs(later.slip)).toBeLessThan(2);
});
