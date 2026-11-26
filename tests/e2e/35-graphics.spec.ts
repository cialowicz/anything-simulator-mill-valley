import { expect, test } from '@playwright/test';
import { advanceTime, startPlaying } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  clock: { follow: (hour: number, time: string) => void };
  post: { active: boolean; frame: { bloom: { intensity: number } } | null };
  surfaceEffects: { marks: { segments: unknown[] } };
  game: import('../../src/gameplay/simulation').Simulation;
};
const sim = (page: import('@playwright/test').Page) => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.post.active);

test('High graphics blooms the lights at night, and Low draws without the extra pass', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=high');
  await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.clock.follow(23, 'cycle'));
  await advanceTime(page, 600);
  expect(await sim(page)).toBe(true);
  const bloom = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.post.frame!.bloom.intensity);
  expect(bloom).toBeGreaterThan(0.02);
  await page.goto('/?quality=low');
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 30_000 });
  expect(await sim(page)).toBe(false);
});

test('a handbrake turn in the Maluch leaves skid marks on the road', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const b = game.car!.body;
    b.wake();
    b.velocity = b.forward.scale(16);
  });
  await page.keyboard.down('Space');
  await page.keyboard.down('a');
  await advanceTime(page, 1200);
  await page.keyboard.up('a');
  await page.keyboard.up('Space');
  const marks = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.surfaceEffects.marks.segments.length);
  expect(marks).toBeGreaterThan(3);
});
