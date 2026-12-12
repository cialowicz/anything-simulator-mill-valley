// The Dipsea (specs/60-dipsea.md): the Activities tab takes you to Marshal June, who only says
// when to come back in the afternoon. In the morning her board opens; picking a runner dresses you
// as them and, after the countdown, the race is on: your place and legs in the strip, runners
// drawn round you, E calling to whoever's in the way, Shift tiring your legs. Delete starts again,
// X twice ends it and you're yourself. Over the line, the card shows your place and it's kept.
import { expect, test, type Page } from '@playwright/test';
import { advanceTime, drawNow, skipDrawing, startPlaying, until } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  clock: import('../../src/gameplay/sky').GameClock;
  dipsea: ReturnType<typeof import('../../src/engine/game-dipsea').installDipsea>;
  walker: import('../../src/engine/actors').WalkerActor;
};

const state = (page: Page) =>
  page.evaluate(() => {
    const { game, dipsea, clock, walker } = (window as unknown as { simulator: Sim }).simulator;
    const { day, actors } = dipsea;
    const a = game.eAction();
    return {
      phase: day.phase,
      along: day.race ? day.race.you.s - day.race.from : 0,
      legs: day.race?.you.legs ?? 1,
      runner: day.race?.runner.id ?? null,
      drawn: actors.drawn,
      e: a && 'label' in a ? a.label : null,
      hour: clock.hour,
      tall: walker.bodyHeight,
      hero: game.hero,
    };
  });

test('the Dipsea: June in the afternoon and the morning, a runner picked, the race run, started again, ended and finished', async ({ page, browserName }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startPlaying(page, browserName, '?quality=low&weather=clear&traffic=off&hour=14');
  await skipDrawing(page);

  // The Activities tab's Go puts you in front of June.
  await page.keyboard.press('Escape');
  await advanceTime(page, 100);
  await page.getByRole('tab', { name: 'Activities' }).click();
  const row = page.getByRole('tabpanel', { name: 'Activities' }).getByRole('listitem').filter({ hasText: 'The Dipsea · Cardiac to the Sea' });
  await expect(row).toContainText('Summer mornings, 6 to 11 am');
  await row.getByRole('button', { name: 'Go' }).click();
  await expect(page.locator('#hud')).toBeVisible();
  await advanceTime(page, 1000);
  expect((await state(page)).e).toBe('Talk to Marshal June');
  const you = (await state(page)).tall;

  // In the afternoon she only says when.
  await page.keyboard.press('KeyE');
  await advanceTime(page, 200);
  await expect(page.locator('#speech')).toContainText('6 to 11');
  await expect(page.locator('#dipsea-board')).toBeHidden();

  // In the morning, the board.
  await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.clock.morning(8));
  await page.keyboard.press('KeyE');
  const board = page.getByRole('region', { name: 'The Dipsea' });
  await expect(board).toBeVisible();
  await expect(board.locator('.dipsea-runner')).toHaveCount(6);
  await board.getByRole('button', { name: /Theo Banks/ }).click();
  await expect(board).toBeHidden();
  await expect(page.locator('#hud')).toBeVisible();
  await advanceTime(page, 500);
  let now = await state(page);
  expect(now.phase).toBe('countdown');
  expect(now.runner).toBe('theo');
  expect(now.tall).toBeLessThan(you - 0.1);
  await expect(page.locator('#dipsea')).toBeVisible();
  await expect(page.locator('#dipsea .of')).toHaveText('of 151');
  await expect(page.locator('#activity')).toHaveText('Racing');

  // Go: pushing carries you down the trail and tires your legs, with runners round you.
  await until(page, () => (window as unknown as { simulator: Sim }).simulator.dipsea.day.phase === 'run', 5);
  await page.keyboard.down('KeyW');
  await page.keyboard.down('ShiftLeft');
  await advanceTime(page, 2500);
  now = await state(page);
  expect(now.along).toBeGreaterThan(12);
  expect(now.legs).toBeLessThan(0.95);
  expect(now.drawn).toBeGreaterThan(3);
  await page.keyboard.up('ShiftLeft');
  await page.keyboard.up('KeyW');
  await drawNow(page);

  // Someone in the way: E calls, and they step aside.
  await page.evaluate(() => {
    const race = (window as unknown as { simulator: Sim }).simulator.dipsea.day.race!;
    const r = race.field.filter((q) => q.s > race.you.s).sort((a, b) => a.s - b.s)[0];
    Object.assign(r, { s: race.you.s + 8, off: race.you.off, headphones: false, skittish: false });
    race.resort();
  });
  expect((await state(page)).e).toBe('“On your left!”');
  await page.keyboard.press('KeyE');
  await advanceTime(page, 80);
  await expect(page.locator('#speech')).toBeVisible();

  // Delete: the same runner, from the start.
  await page.keyboard.press('Delete');
  await advanceTime(page, 200);
  now = await state(page);
  expect(now.phase).toBe('countdown');
  expect(now.runner).toBe('theo');
  expect(now.along).toBeLessThan(1);

  // X twice: out of it, and yourself again.
  await page.keyboard.press('KeyX');
  await advanceTime(page, 200);
  await expect(page.locator('#prompt')).toContainText('again to end the Dipsea');
  await page.keyboard.press('KeyX');
  await advanceTime(page, 200);
  now = await state(page);
  expect(now.phase).toBe('off');
  expect(now.tall).toBeCloseTo(you, 5);
  expect(now.drawn).toBe(0);
  await expect(page.locator('#dipsea')).toBeHidden();

  // Over the line: put near the end of a race, you run it in, and the card and the Activities tab show it.
  await page.evaluate(() => {
    const { game, dipsea } = (window as unknown as { simulator: Sim }).simulator;
    game.placeWalker(dipsea.day.beside()!);
    dipsea.day.start('nora', game);
  });
  await until(page, () => (window as unknown as { simulator: Sim }).simulator.dipsea.day.phase === 'run', 5);
  await page.evaluate(() => {
    const { game, dipsea } = (window as unknown as { simulator: Sim }).simulator;
    const race = dipsea.day.race!,
      { main } = race.course;
    race.you.s = race.to - 25;
    const at = main.at(race.you.s, 0),
      way = main.way(race.you.s);
    race.resort();
    game.placeWalker({ ...at, yaw: Math.atan2(-way.dx, -way.dz) });
  });
  await page.keyboard.down('KeyW');
  // Steering along the last street, which bends to the line.
  for (let t = 0; t < 10 && (await state(page)).phase === 'run'; t += 0.2) {
    await page.evaluate(() => {
      const { game, dipsea } = (window as unknown as { simulator: Sim }).simulator;
      const race = dipsea.day.race!,
        to = race.course.main.at(race.you.s + 5, 0),
        w = game.walker;
      w.yaw = Math.atan2(-(to.x - w.x), -(to.z - w.z));
    });
    await advanceTime(page, 200);
  }
  expect((await state(page)).phase).toBe('over');
  await page.keyboard.up('KeyW');
  await advanceTime(page, 300);
  const card = page.locator('#challenge-card');
  await expect(card).toBeVisible();
  await expect(card).toContainText('1st of 151 · Gold');
  await expect(card).toContainText('Delete to race again');
  await expect(page.locator('#activity')).toHaveText('Free roam');
  await page.keyboard.press('Escape');
  await advanceTime(page, 100);
  await page.getByRole('tab', { name: 'Activities' }).click();
  await expect(row).toContainText('Best 1st · Nora Quinn');
  expect(errors).toEqual([]);
});
