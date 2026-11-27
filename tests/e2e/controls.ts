import { expect, type Locator, type Page } from '@playwright/test';

// Advance several physics ticks per rendered frame on software-rendered CI browsers.
// Keep each interval below PlayCanvas's 100 ms maximum frame delta.
export async function advanceTime(page: Page, milliseconds: number) {
  while (milliseconds >= 80) {
    await page.clock.fastForward(80);
    milliseconds -= 80;
  }
  if (milliseconds) await page.clock.runFor(milliseconds);
}

export async function driveFor(page: Page, keys: string[], milliseconds: number) {
  for (const key of keys) await page.keyboard.down(key);
  await advanceTime(page, milliseconds);
  for (const key of keys) await page.keyboard.up(key);
}

export async function captureMouse(page: Page, button: string) {
  await page.bringToFront();
  await expect(async () => {
    // A panel's own button (like the garage's Done) may already have captured the mouse,
    // with the menu still showing until pointerlockchange arrives. Bound the click so a
    // menu that hides mid-click gets retried instead of waiting on the button forever.
    if (await page.locator('#menu').isVisible()) {
      const target = page.getByRole('button', { name: button });
      await settleCursor(page, target);
      await target.click({ timeout: 1000 });
    }
    await expect(page.locator('#hud')).toBeVisible({ timeout: 600 });
  }).toPass({ timeout: 10000 });
}

/**
 * Moves the cursor onto a menu button and waits until the page has seen the move.
 * Chromium delivers mouse moves with the next frame, and under the paused test clock that
 * can come after the click has captured the mouse. The cursor's trip to the button would
 * then turn the view, so make the trip while the menu is still up and the game paused.
 */
async function settleCursor(page: Page, target: Locator) {
  const moved = page
    .evaluate(() => new Promise<void>((resolve) => window.addEventListener('mousemove', () => resolve(), { once: true, capture: true })))
    .catch(() => {});
  await target.hover({ timeout: 1000 });
  await Promise.race([moved, new Promise((resolve) => setTimeout(resolve, 1000))]);
}

/** Reads the simulation through the page's debug hook. Inputs still go through the keyboard. */
export async function state(page: Page) {
  return page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    const a = game.active;
    return { mode: game.mode, x: a.x, y: a.y, z: a.z, yaw: a.yaw, speed: a.speed, paused: game.paused };
  });
}

/** Moves the mouse aim or camera by a relative amount, as pointer lock reports it. */
export async function look(page: Page, dx: number, dy: number) {
  await page.evaluate(([x, y]) => window.dispatchEvent(new MouseEvent('mousemove', { movementX: x, movementY: y })), [dx, dy]);
}

/**
 * How long the world may take to load before Play is enabled. Software-rendered CI browsers
 * take several seconds to build the map, more than Playwright's 5 s default.
 */
export const loadTimeout = 30_000;

/** Waits until the world has loaded and the menu's Play button can be pressed. */
export async function waitForPlay(page: Page) {
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: loadTimeout });
}

/** Opens the game and presses Play; `beforePlay` runs in the start menu once the world has loaded. */
export async function startPlaying(page: Page, browserName: string, query = '?quality=low', beforePlay?: () => Promise<void>) {
  await page.setViewportSize({ width: 800, height: 480 });
  // Headless Chromium on macOS has no native window to own a captured pointer.
  // The OS cursor boundary is emulated here. Firefox and Linux CI use native capture.
  if (browserName === 'chromium' && process.platform === 'darwin') {
    await page.addInitScript(() => {
      let captured: Element | null = null;
      Object.defineProperty(document, 'pointerLockElement', { get: () => captured });
      Element.prototype.requestPointerLock = async function () {
        captured = this;
        document.dispatchEvent(new Event('pointerlockchange'));
      };
      document.exitPointerLock = () => {
        captured = null;
        document.dispatchEvent(new Event('pointerlockchange'));
      };
    });
  }
  await page.clock.install({ time: new Date('2026-11-23T12:00:00Z') });
  await page.goto('/' + query);
  await waitForPlay(page);
  await page.clock.pauseAt(new Date('2026-11-23T12:01:00Z'));
  await beforePlay?.();
  await captureMouse(page, 'Play');
}

/** Opens the menu's Settings tab (specs/41-menus.md#tabs); the menu must be showing. */
export async function openSettings(page: Page) {
  await page.getByRole('tab', { name: 'Settings' }).click();
}

/** Jumps to a place from the pause menu's Travel tab (specs/41-menus.md#the-pause-menu). */
export async function jumpTo(page: Page, place: string) {
  await page.getByRole('tab', { name: 'Travel' }).click();
  await page.getByRole('button', { name: place }).click();
}
