import { expect, test } from '@playwright/test';
import { advanceTime, driveFor, captureMouse, startPlaying } from './controls';

// Limit software-renderer pixel cost during the clock-driven control sequences.
test.use({ deviceScaleFactor: 0.5 });

test('explore the block, race the pickup, then take off and land', async ({
  page,
  browserName,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startPlaying(page, browserName);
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
    await driveFor(
      page,
      [...bearing].map((direction) => directions[direction]),
      240,
    );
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
  await captureMouse(page, 'Resume');
  await page.keyboard.press('r');
  await advance();
  await expect(page.locator('#objective')).toHaveText('Cross the start gate');
  // Pass east of checkpoint one, rejoin the trail and cross the finish early.
  const detour: Array<[number, string[]]> = [
    [1700, ['w']],
    [350, ['w', 'd']],
    [700, ['w']],
    [350, ['w', 'a']],
    [600, ['w']],
    [350, ['w', 'a']],
    [550, ['w']],
    [350, ['w', 'd']],
    [3000, ['w']],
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
    if ((await page.locator('#prompt').textContent())?.includes('Cessna 172')) break;
    await driveFor(page, ['s'], 200);
  }
  await expect(page.locator('#prompt')).toContainText('Cessna 172');
  await page.keyboard.press('e');
  await advance();
  await expect(page.locator('#mode')).toHaveText('Cessna 172');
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
