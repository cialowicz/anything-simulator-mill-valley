import { expect, test, type Page } from '@playwright/test';
import { advanceTime, driveFor, startPlaying } from './controls';

// Limit software-renderer pixel cost during the clock-driven control sequences.
test.use({ deviceScaleFactor: 0.5 });

// Read the player's ordinary map and walk each leg through keyboard input.
async function position(page: Page) {
  const label = await page.locator('#map').getAttribute('aria-label');
  const [, east, north, heading] = /east (-?\d+) m, north (-?\d+) m, heading (\d+)°/.exec(label!)!;
  return { x: Number(east), z: -Number(north), heading: Number(heading) };
}

async function walkTo(page: Page, x: number, z: number) {
  for (let n = 0; n < 14; n++) {
    const p = await position(page);
    const dx = x - p.x,
      dz = z - p.z;
    if (Math.max(Math.abs(dx), Math.abs(dz)) <= 1) return;
    const angle = (p.heading * Math.PI) / 180;
    const right = dx * Math.cos(angle) + dz * Math.sin(angle);
    const forward = dx * Math.sin(angle) - dz * Math.cos(angle);
    const sideways = Math.abs(right) > Math.abs(forward);
    const delta = sideways ? right : forward;
    await driveFor(
      page,
      [sideways ? (delta > 0 ? 'd' : 'a') : delta > 0 ? 'w' : 's'],
      Math.min(6000, Math.abs(delta) * 200),
    );
    await advanceTime(page, 100);
  }
  throw new Error('Could not reach ' + [x, z] + ' from ' + JSON.stringify(await position(page)));
}

async function use(page: Page, name: string) {
  await page.keyboard.press('e');
  await advanceTime(page, 150);
  await expect(page.locator('#mode')).toHaveText(name);
}

test('every city car can be driven, parked and entered again', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName);
  await advanceTime(page, 160);
  await walkTo(page, 5, 26);
  await walkTo(page, 12, 26);
  await use(page, 'Compact');
  await page.keyboard.press('v');
  await driveFor(page, ['w'], 1000);
  await driveFor(page, ['Space'], 800);
  const parked = await position(page);
  expect(parked.x).toBeGreaterThan(15);
  await use(page, 'On foot');
  // Walk along the outer curb to the neighboring coupe, then return to the moved compact.
  await walkTo(page, 25, 32);
  await use(page, 'Coupe');
  await driveFor(page, ['w'], 350);
  await driveFor(page, ['Space'], 500);
  await use(page, 'On foot');
  await walkTo(page, parked.x, 32);
  await use(page, 'Compact');
  expect(await position(page)).toEqual(parked);
  await expect(page.locator('#view')).toHaveText('First person');
  await use(page, 'On foot');
  for (const [name, x, z] of [
    ['Hatchback', 40, 26],
    ['Minivan', 55, 26],
    ['Off-roader', -17, 26],
    ['Sedan', -33, 26],
    ['Sports car', 17, -32],
    ['SUV', 34, -32],
    ['Wagon', -20, -32],
  ] as const) {
    await page.keyboard.press('r');
    await advanceTime(page, 160);
    await walkTo(page, 5, z);
    await walkTo(page, x, z);
    await use(page, name);
    await driveFor(page, ['w'], 600);
    await expect(page.locator('#speed')).not.toHaveText('0 km/h');
    await driveFor(page, ['Space'], 600);
    await use(page, 'On foot');
  }
});

test('taxi the A-37B onto the runway, take off, touch down and exit', async ({
  page,
  browserName,
}) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName);
  await advanceTime(page, 160);
  await walkTo(page, 5, -140);
  await walkTo(page, 26, -140);
  await walkTo(page, 26, -186);
  await walkTo(page, 29, -186);
  await expect(page.locator('#prompt')).toContainText('Cessna A-37B');
  await use(page, 'Cessna A-37B');
  await driveFor(page, ['w'], 400);
  await advanceTime(page, 1220);
  await driveFor(page, ['d'], 1360);
  await driveFor(page, ['w', 'ArrowUp'], 3500);
  await expect(page.locator('#objective')).toContainText('Circle town');
  await driveFor(page, ['s'], 1350);
  await driveFor(page, ['ArrowDown'], 7400);
  await expect(page.locator('#objective')).toHaveText('Brake to a stop');
  await driveFor(page, ['Space'], 3500);
  await expect(page.locator('#objective')).toHaveText('Landing complete');
  await use(page, 'On foot');
});
