// Lap times and ghosts at Lagunitas Ridge (specs/83-ridge-lap-times.md): any vehicle out of the
// pit lane, a lap that starts itself, and the ghost of the best one.
import { expect, test, type Page } from '@playwright/test';
import type { Simulation } from '../../src/gameplay/simulation';
import type { MillValley } from '../../src/world/map';
import type { HotLaps, LapBook } from '../../src/gameplay/hot-laps';
import { advanceTime, driveFor, openSettings, skipDrawing, startPlaying, waitForPlay } from './controls';

type Laps = { laps: HotLaps; book: LapBook; ghost: { shown: { model: string; x: number; z: number } | null } };
type GamePage = { simulator: { game: Simulation; world: MillValley; laps: Laps } };

const driving = (page: Page) =>
  page.evaluate(() => {
    const { game, world } = (window as unknown as GamePage).simulator;
    const b = game.current?.physics.body.position;
    return { mode: game.mode, model: game.current?.model, paused: game.paused, station: b && world.lagunitas!.lap.project(b.x, b.z)?.s };
  });

const captured = (page: Page) => page.evaluate(() => document.pointerLockElement !== null);

test('the Activities tab opens the pit board, and the bus it hands over starts a lap at the line', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await page.keyboard.press('Escape');
  await openSettings(page);
  await page.getByRole('tab', { name: 'Activities' }).click();
  const row = page.getByRole('listitem').filter({ hasText: 'Lap times in any vehicle' });
  await expect(row).toContainText('chase your own ghost');
  await row.getByRole('button', { name: 'Choose' }).click();
  const board = page.getByRole('dialog', { name: 'Choose a vehicle to lap in' });
  await expect(board).toBeVisible();
  // The mouse is yours to pick with, not still captured by the game underneath.
  await page.waitForTimeout(300);
  expect(await captured(page)).toBe(false);
  // Every kind of vehicle, with nothing timed yet.
  for (const name of ['Everyday', 'Two Wheels', 'Specialty', 'Military']) await expect(board.getByRole('heading', { name })).toBeVisible();
  await expect(board.locator('[data-model=bus]')).toContainText('No lap yet');
  await board.locator('[data-model=bus]').click();
  await expect(board).toBeHidden();
  await expect.poll(() => captured(page)).toBe(true);
  await advanceTime(page, 300);
  expect(await driving(page)).toMatchObject({ model: 'bus', paused: false });
  const strip = page.locator('#laps');
  await expect(strip).toContainText('Cross the line to start');
  await driveFor(page, ['w'], 14_000);
  await expect(strip.locator('.clock')).toHaveText(/^0:\d\d\.\d\d$/);
  expect((await driving(page)).station).toBeGreaterThan(643);

  // Out of it, there's nothing to time.
  await page.evaluate(() => {
    const { body } = (window as unknown as GamePage).simulator.game.car!;
    body.velocity = body.velocity.scale(0);
  });
  await page.keyboard.press('e');
  await advanceTime(page, 1200);
  await expect(strip).toBeHidden();
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true });

  test('the board waits for your pick before the game starts, even before Play was ever pressed', async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('/?quality=low&traffic=off&input=touch');
    await waitForPlay(page);
    await page.getByRole('tab', { name: 'Activities' }).tap();
    await page.getByRole('listitem').filter({ hasText: 'Lap times in any vehicle' }).getByRole('button', { name: 'Choose' }).tap();
    const board = page.getByRole('dialog', { name: 'Choose a vehicle to lap in' });
    await expect(board).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(300);
    expect(await driving(page)).toMatchObject({ mode: 'foot', paused: true });
    await board.locator('[data-model=sport]').tap();
    await expect(board).toBeHidden();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    expect(await driving(page)).toMatchObject({ model: 'sport', paused: false });
    expect(await captured(page)).toBe(false);
  });
});

test('on foot, E at the board opens it, and Cancel goes back to the game', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await page.evaluate(() => {
    const { game, world } = (window as unknown as GamePage).simulator;
    game.place(world.lagunitas!.board);
  });
  await advanceTime(page, 300);
  await expect(page.locator('#prompt')).toContainText('Choose a vehicle to lap in');
  await page.keyboard.press('e');
  const board = page.getByRole('dialog', { name: 'Choose a vehicle to lap in' });
  await expect(board).toBeVisible();
  await board.getByRole('button', { name: 'Cancel' }).click();
  await expect(board).toBeHidden();
  await advanceTime(page, 200);
  expect(await driving(page)).toMatchObject({ mode: 'foot', paused: false });
});

test('your best lap drives ahead of you as a ghost, and the gap shows at each gate', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await page.evaluate(() => {
    const { game, world, laps } = (window as unknown as GamePage).simulator;
    // A steady lap at 30 m/s, as the book keeps one.
    const { lap } = world.lagunitas!;
    const time = Math.round((lap.length / 30) * 1000) / 1000, every = 0.2, path: number[] = [], last = [0, 0, 0, 0, 0];
    let yaw = 0;
    for (let t = 0; ; t += every) {
      const p = lap.at(643 + Math.min(t, time) * 30);
      yaw += Math.atan2(Math.sin(p.yaw - yaw), Math.cos(p.yaw - yaw));
      [p.x * 100, (p.y + 0.5) * 100, p.z * 100, yaw * 1000, 0].forEach((v, j) => {
        path.push(Math.round(v) - last[j]);
        last[j] = Math.round(v);
      });
      if (t >= time) break;
    }
    laps.book.keep('sport', { time, every, splits: Array.from({ length: 63 }, (_, i) => Math.round((((i + 1) * lap.length) / 64 / 30) * 100)), path });
    game.takeOut('sport', world.lagunitas!.pitLane);
  });
  await advanceTime(page, 300);
  const strip = page.locator('#laps');
  await expect(strip).toContainText('Best 2:54.');
  await driveFor(page, ['w'], 9000);
  await advanceTime(page, 100);
  const now = await page.evaluate(() => {
    const { laps, world, game } = (window as unknown as GamePage).simulator;
    const g = laps.ghost.shown;
    return { ghost: g && { ...g, s: world.lagunitas!.lap.project(g.x, g.z)?.s }, time: laps.laps.time(game.time), gap: laps.laps.gap };
  });
  expect(now.time).toBeGreaterThan(1);
  expect(now.ghost?.model).toBe('sport');
  expect(now.ghost!.s! - 643).toBeCloseTo(now.time * 30, -1);
  expect(now.gap).not.toBeNull();
  await expect(strip.locator('.gap')).toHaveText(/^[−+]\d+\.\d\d$/);
});
