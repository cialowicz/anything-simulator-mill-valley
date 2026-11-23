import { expect, test, type Page } from '@playwright/test';

// Advance several physics ticks per rendered frame on software-rendered CI browsers.
// Keep each interval below PlayCanvas's 100 ms maximum frame delta.
async function advanceTime(page: Page, milliseconds: number) {
  while (milliseconds >= 80) {
    await page.clock.fastForward(80);
    milliseconds -= 80;
  }
  if (milliseconds) await page.clock.runFor(milliseconds);
}

async function driveFor(page: Page, keys: string[], milliseconds: number) {
  for (const key of keys) await page.keyboard.down(key);
  await advanceTime(page, milliseconds);
  for (const key of keys) await page.keyboard.up(key);
}

test('explore the block, race the pickup, then take off and land', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 800, height: 480 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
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
  async function captureMouse(button: string) {
    await page.bringToFront();
    await expect(async () => {
      if (await page.locator('#menu').isVisible()) await page.getByRole('button', {name:button}).click();
      await expect(page.locator('#hud')).toBeVisible({ timeout: 600 });
    }).toPass({ timeout: 10000 });
  }
  await captureMouse('Play');
  const advance = () => page.clock.runFor(160);
  await advance();
  await expect(page.locator('#prompt')).toContainText('Maluch');
  await page.keyboard.press('v');
  await page.keyboard.press('e');
  await advance();
  await expect(page.locator('#mode')).toContainText('Maluch');
  await expect(page.locator('#view')).toHaveText('First person');
  await page.mouse.move(18, 20);
  await page.keyboard.press('v');
  await driveFor(page, ['w'], 3900);
  await expect(page.locator('#activity')).toHaveText('Free roam');
  await page.keyboard.press('r');
  await advance();
  await expect(page.locator('#speed')).toHaveText('0 km/h');
  await page.keyboard.press('e');
  await advance();
  await expect(page.locator('#mode')).toHaveText('On foot');
  await page.keyboard.press('r');
  await advance();
  await driveFor(page, ['w'], 900);
  for (let i = 0; i < 80; i++) {
    if ((await page.locator('#prompt').textContent())?.includes('pickup')) break;
    const guide = await page.locator('#record').innerText();
    const bearing = guide.trim().split(' ').at(-1)!;
    const directions: Record<string, string> = { N: 'w', S: 's', E: 'd', W: 'a' };
    await driveFor(page, [...bearing].map(direction => directions[direction]), 240);
  }
  await expect(page.locator('#prompt')).toContainText('pickup');
  await page.keyboard.press('e');
  await advance();
  await expect(page.locator('#mode')).toHaveText('Trail pickup');
  await driveFor(page, ['w'], 1900);
  await expect(page.locator('#objective')).toContainText('Checkpoint 1');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
  const paused = await page.locator('#objective').textContent();
  await page.clock.runFor(600);
  expect(await page.locator('#objective').textContent()).toBe(paused);
  await captureMouse('Resume');
  await page.keyboard.press('r');
  await advance();
  await expect(page.locator('#objective')).toHaveText('Cross the start gate');
  // Pass east of checkpoint one, rejoin the trail and cross the finish early.
  const detour: Array<[number, string[]]> = [
    [1700, ['w']], [350, ['w', 'd']], [700, ['w']], [350, ['w', 'a']],
    [600, ['w']], [350, ['w', 'a']], [550, ['w']], [350, ['w', 'd']], [3000, ['w']],
  ];
  for (const [duration, controls] of detour) await driveFor(page, controls, duration);
  await expect(page.locator('#objective')).toContainText('Checkpoint 1');
  await expect(page.locator('#record')).toBeEmpty();
  await page.keyboard.press('r');
  await driveFor(page, ['w'], 5900);
  await driveFor(page, ['Space'], 2200);
  await expect(page.locator('#objective')).toContainText('Finished');
  await expect(page.locator('#record')).toContainText('Session best');
  await page.keyboard.press('e');
  await advance();
  await expect(page.locator('#mode')).toHaveText('On foot');
  // Walk east to the runway. Find the plane by walking along its centerline.
  await driveFor(page, ['d'], 2600);
  for (let i = 0; i < 40; i++) {
    if ((await page.locator('#prompt').textContent())?.includes('aircraft')) break;
    await driveFor(page, ['s'], 200);
  }
  await expect(page.locator('#prompt')).toContainText('aircraft');
  await page.keyboard.press('e');
  await advance();
  await expect(page.locator('#mode')).toHaveText('Light aircraft');
  await driveFor(page, ['w', 'ArrowUp'], 5000);
  await expect(page.locator('#objective')).toContainText('Circle town');
  await driveFor(page, ['s', 'ArrowUp'], 1400);
  await advanceTime(page, 2500);
  // Fly a left-hand circuit over the block, then line up with the runway.
  await driveFor(page, ['a'], 4448);
  await advanceTime(page, 19000);
  await driveFor(page, ['a'], 4448);
  await advanceTime(page, 5000);
  await driveFor(page, ['ArrowDown'], 16900);
  await driveFor(page, ['Space'], 3400);
  await expect(page.locator('#objective')).toContainText('Landing complete');
  await page.keyboard.press('e');
  await advance();
  await expect(page.locator('#mode')).toHaveText('On foot');
  // A low turn away from the runway ends in an off-field touchdown.
  await page.keyboard.press('e');
  await page.keyboard.press('r');
  await driveFor(page, ['w', 'ArrowUp'], 3600);
  await driveFor(page, ['d'], 1900);
  await driveFor(page, ['s', 'ArrowDown'], 4000);
  await expect(page.locator('#objective')).toHaveText('Press R to reset');
  await page.keyboard.press('r');
  await advance();
  await expect(page.locator('#objective')).toContainText('Take off at 24 m/s');
  expect(errors).toEqual([]);
});
