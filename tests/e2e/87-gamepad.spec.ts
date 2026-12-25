// Playing with a gamepad, a made-up one the page reads as the browser's (specs/87-gamepad.md).
import { expect, test, type Page } from '@playwright/test';
import { advanceTime, openSettings, skipDrawing, startPlaying, state, waitForPlay } from './controls';
import { padOrder, type PadButton } from '../../src/controls/pad-layout';
import type { Simulation } from '../../src/gameplay/simulation';

type Pads = { pads: { axes: number[]; values: number[]; connected: boolean } };
type Game = { simulator: { game: Simulation } };

const plugIn = (page: Page, id = 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 02fd)') =>
  page.addInitScript((id) => {
    const pads = { axes: [0, 0, 0, 0], values: Array.from({ length: 17 }, () => 0), connected: true };
    (window as unknown as Pads).pads = pads;
    navigator.getGamepads = () =>
      pads.connected
        ? [{ id, index: 0, connected: true, mapping: 'standard', axes: [...pads.axes], buttons: pads.values.map((value) => ({ value, pressed: value > 0.5, touched: value > 0 })), timestamp: 0 } as unknown as Gamepad]
        : [];
  }, id);

/** Holds the sticks and buttons given, and lets go of the rest. */
const pad = (page: Page, held: Partial<Record<PadButton, number>> = {}, axes = [0, 0, 0, 0]) =>
  page.evaluate(
    ([values, axes]) => Object.assign((window as unknown as Pads).pads, { values, axes }),
    [[...padOrder.map((b) => held[b] ?? 0), 0], axes] as [number[], number[]],
  );
async function press(page: Page, button: PadButton) {
  await pad(page, { [button]: 1 });
  await advanceTime(page, 64);
  await pad(page);
  await advanceTime(page, 64);
}
const controls = (page: Page) =>
  page.evaluate(() => {
    const { game } = (window as unknown as Game).simulator;
    const c = game.car!.controls;
    return { throttle: c.throttle, brake: c.brake, steer: c.steer, speed: game.car!.speed };
  });

test('from the menu into a car and back, with only the gamepad', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1000, height: 640 });
  await page.addInitScript(() => localStorage.setItem('anything-simulator:welcomed', '1'));
  await plugIn(page);
  await page.clock.install({ time: new Date('2026-11-23T12:00:00Z') });
  await page.goto('/?quality=low&traffic=off');
  await waitForPlay(page);
  await page.clock.pauseAt(new Date('2026-11-23T12:01:00Z'));

  // Play, as far as the D-pad has to go: it starts on the menu's first button.
  await page.locator('#play').focus();
  await press(page, 'a');
  await expect(page.locator('#hud')).toBeVisible();
  await skipDrawing(page);
  // Nothing captured the mouse, and nothing had to.
  expect(await page.evaluate(() => document.pointerLockElement)).toBeNull();

  // Walk forward, then in at the car's door.
  const start = await state(page);
  await pad(page, {}, [0, -0.7, 0, 0]);
  await advanceTime(page, 600);
  await pad(page);
  const walked = await state(page);
  expect(Math.hypot(walked.x - start.x, walked.z - start.z)).toBeGreaterThan(0.4);
  // The right stick turns you.
  await pad(page, {}, [0, 0, 1, 0]);
  await advanceTime(page, 320);
  await pad(page);
  expect(Math.abs((await state(page)).yaw - walked.yaw)).toBeGreaterThan(0.4);
  await page.evaluate(() => {
    const { game } = (window as unknown as Game).simulator;
    game.enterVehicle(game.vehicles.find((v) => v.spec.kind === 'car' && !v.spec.bike)!.id);
  });
  await advanceTime(page, 200);
  await expect(page.locator('#prompt')).toHaveText(/^Y · /);
  await expect(page.locator('#keys')).toContainText('RT gas');
  await expect(page.locator('#keys')).toContainText('A Handbrake');

  // Half the trigger, half the gas; the stick steers as far as it's pushed.
  await pad(page, { rt: 0.54 }, [0.4, 0, 0, 0]);
  await advanceTime(page, 200);
  const some = await controls(page);
  expect(some.throttle).toBeCloseTo(0.5, 1);
  expect(some.steer).toBeGreaterThan(0.02);
  expect(some.steer).toBeLessThan(0.5);
  await pad(page, { rt: 1 }, [0, 0, 0, 0]);
  await advanceTime(page, 700);
  const fast = await controls(page);
  expect(fast.throttle).toBeCloseTo(1, 1);
  expect(fast.speed).toBeGreaterThan(1);
  await pad(page, { lt: 1 });
  await advanceTime(page, 80);
  expect((await controls(page)).brake).toBeGreaterThan(0.05);
  await pad(page);

  // The More menu goes over the game, which goes on.
  await press(page, 'left');
  await expect(page.locator('#pad-menu')).toBeVisible();
  expect((await state(page)).paused).toBe(false);
  const first = await page.locator('#pad-menu .on').textContent();
  await press(page, 'down');
  await expect(page.locator('#pad-menu .on')).not.toHaveText(first!);
  await press(page, 'b');
  await expect(page.locator('#pad-menu')).toBeHidden();

  // Start pauses and resumes; the big map opens on Back and closes on B.
  await press(page, 'start');
  await expect(page.locator('#menu')).toBeVisible();
  // RB goes along the tabs, and the D-pad down into one.
  await press(page, 'rb');
  await expect(page.getByRole('tab', { name: 'You' })).toHaveAttribute('aria-selected', 'true');
  await press(page, 'down');
  expect(await page.evaluate(() => document.activeElement?.closest('#panel-you') !== null)).toBe(true);
  await press(page, 'start');
  await expect(page.locator('#menu')).toBeHidden();
  await press(page, 'back');
  await expect(page.locator('#bigmap')).toBeVisible();
  await press(page, 'b');
  await expect(page.locator('#bigmap')).toBeHidden();
  expect((await state(page)).paused).toBe(false);

  // A key has the game again, and the words follow; then pulled out mid-drive, it pauses.
  await page.keyboard.press('w');
  await advanceTime(page, 100);
  await expect(page.locator('#keys')).toContainText('W gas');
  await pad(page, { rt: 1 });
  await advanceTime(page, 100);
  await expect(page.locator('#keys')).toContainText('RT gas');
  await page.evaluate(() => {
    (window as unknown as Pads).pads.connected = false;
    window.dispatchEvent(Object.assign(new Event('gamepaddisconnected'), { gamepad: { index: 0 } }));
  });
  await expect(page.locator('#menu')).toBeVisible();
});

test('flies with it, a PlayStation one named as it is, beside a captured mouse', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await plugIn(page, 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)');
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await page.evaluate(() => {
    const { game } = (window as unknown as Game).simulator;
    game.startFlight('base-f16-0', { x: 100, z: 0, y: 1500, yaw: 0, speed: 160, throttle: 0.6 });
  });
  const plane = () =>
    page.evaluate(() => {
      const { game } = (window as unknown as Game).simulator;
      const p = game.plane!;
      return { throttle: p.controls.throttle, bank: -p.body.right.y, gear: p.gearDown, flaps: p.flapNotch, yaw: p.controls.yaw };
    });
  await advanceTime(page, 100);
  const before = await plane();
  await pad(page, { lt: 0.6 }, [0.6, 0, 0, 0]);
  await advanceTime(page, 600);
  const after = await plane();
  expect(after.throttle).toBeLessThan(before.throttle - 0.05);
  expect(Math.abs(after.bank)).toBeGreaterThan(0.1);
  await pad(page);
  await advanceTime(page, 100);
  await expect(page.locator('#keys')).toContainText('R2 / L2 throttle');
  await expect(page.locator('#keys')).toContainText('✕ Fire');
  await press(page, 'up');
  await press(page, 'right');
  const switched = await plane();
  expect(switched.gear).toBe(!before.gear);
  expect(switched.flaps).toBe(before.flaps + 1);
  // The mouse is still captured: moving it doesn't need Resume.
  expect(await page.evaluate(() => document.pointerLockElement !== null)).toBe(true);
});

test('ends a job from the More menu, asked once', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await plugIn(page);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: { game: Simulation; activities: import('../../src/gameplay/activities').Activities } }).simulator;
    activities.finishTalk('gio', game, true, 0);
  });
  const running = () => page.evaluate(() => (window as unknown as { simulator: { activities: import('../../src/gameplay/activities').Activities } }).simulator.activities.running !== null);
  await advanceTime(page, 100);
  await press(page, 'left');
  // It's last, so up from the first gets there.
  await press(page, 'up');
  await expect(page.locator('#pad-menu .on')).toHaveText('End activity');
  await press(page, 'a');
  await expect(page.locator('#pad-menu')).toBeVisible();
  await expect(page.locator('#prompt')).toContainText('Press A again to end');
  expect(await running()).toBe(true);
  await press(page, 'a');
  await expect(page.locator('#pad-menu')).toBeHidden();
  expect(await running()).toBe(false);
});

test('takes over from touch, and a touch takes back', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await plugIn(page);
  await startPlaying(page, browserName, '?quality=low&traffic=off&input=touch');
  await page.locator('#touch-tip-ok').click();
  await skipDrawing(page);
  await advanceTime(page, 100);
  await expect(page.locator('#touch')).toBeVisible();
  await pad(page, {}, [0, -1, 0, 0]);
  await advanceTime(page, 100);
  await expect(page.locator('#touch')).toBeHidden();
  await pad(page);
  await page.mouse.click(400, 200);
  await advanceTime(page, 100);
  await expect(page.locator('#touch')).toBeVisible();
});

test('the Controls page has the gamepad', async ({ page, browserName }) => {
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await page.keyboard.press('Escape');
  await openSettings(page);
  await expect(page.locator('#panel-controls').getByText('Gamepad', { exact: true }).first()).toBeVisible();
});
