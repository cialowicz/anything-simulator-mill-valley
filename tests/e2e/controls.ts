import { expect, type Page } from '@playwright/test';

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
    if (await page.locator('#menu').isVisible())
      await page.getByRole('button', { name: button }).click();
    await expect(page.locator('#hud')).toBeVisible({ timeout: 600 });
  }).toPass({ timeout: 10000 });
}

export async function startPlaying(page: Page, browserName: string) {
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
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled();
  await page.clock.pauseAt(new Date('2026-11-23T12:01:00Z'));
  await captureMouse(page, 'Play');
}
