import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, startPlaying, skipDrawing } from './controls';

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
