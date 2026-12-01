import { expect, test, type Page } from '@playwright/test';
import { advanceTime, startPlaying, state } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  activities: import('../../src/gameplay/activities').Activities;
};

/** What's running, who's in reach to talk to, the vehicle in reach, and where things are. */
const sim = (page: Page) =>
  page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    return {
      running: activities.running?.kind ?? null,
      talkable: game.story!.talkable(game)?.id ?? null,
      nearby: game.nearby() ?? null,
      lou: activities.map.lou,
      miller: activities.map.trials[0].start,
    };
  });

test('the Activities tab lists what there is to do, and its buttons take you there', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  const tab = (name: string) => page.getByRole('tab', { name });
  const panel = page.getByRole('tabpanel', { name: 'Activities' });
  const openActivities = async () => {
    await page.keyboard.press('Escape');
    await advanceTime(page, 100);
    await tab('Activities').click();
    await expect(panel).toBeVisible();
  };
  await startPlaying(page, browserName, '?quality=low&traffic=off', async () => {
    // Before playing it's there too, the first tab, with Play still the one open.
    await expect(page.getByRole('tab')).toHaveText(['Activities', 'Play', 'You', 'Settings', 'Controls']);
    await expect(tab('Play')).toHaveAttribute('aria-selected', 'true');
    await expect(panel).toBeHidden();
  });
  await advanceTime(page, 300);

  await openActivities();
  await expect(panel.getByRole('heading')).toHaveText(['Main story', 'Mesozoic Mountain', 'Flight challenges', 'Speedboat challenges', 'Time trials', 'Jobs', 'Around town']);
  await expect(panel.getByRole('listitem').filter({ hasText: 'The Night Things' })).toContainText('Mission 1 of 9 · Strange Things');
  await expect(panel.getByRole('listitem').filter({ hasText: 'Jet pack · Swift' })).toContainText('0 of 3 medals');
  await expect(panel.getByRole('listitem').filter({ hasText: 'Miller Avenue Sprint' })).toContainText('Not raced');
  // Horses, acorns and discoveries say how far you've got; acorns and discoveries are to come across, with no button.
  await expect(panel.getByRole('listitem').filter({ hasText: 'Ride and tame horses' })).toContainText('0 of 3 tamed');
  const acorns = panel.getByRole('listitem').filter({ hasText: 'Golden acorns' });
  await expect(acorns).toContainText(/0 of \d+ found/);
  await expect(acorns.getByRole('button')).toBeHidden();
  await expect(panel.getByRole('listitem').filter({ hasText: 'Discover places' })).toContainText('gold paint at 10');

  // Go to Lou: back in the game on foot, a few steps from him, and E talks.
  await panel.getByRole('button', { name: 'Go: Taxi · Lou' }).click();
  await expect(page.locator('#menu')).toBeHidden();
  await advanceTime(page, 600);
  const at = await state(page),
    { lou } = await sim(page);
  expect(at.mode).toBe('foot');
  expect(Math.hypot(at.x - lou.x, at.z - lou.z)).toBeLessThan(25);
  await page.keyboard.down('w');
  for (let i = 0; i < 40 && (await sim(page)).talkable !== 'lou'; i++) await advanceTime(page, 100);
  await page.keyboard.up('w');
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  await expect(page.locator('#dialogue-speaker')).toHaveText('Lou');
  for (let i = 0; i < 6 && (await page.locator('#dialogue').isVisible()); i++) {
    const yes = page.locator('#dialogue-choices button', { hasText: "Let's roll!" });
    await ((await yes.count()) ? yes : page.locator('#dialogue-choices button').first()).click();
  }
  await expect(page.locator('#menu')).toBeHidden();
  await advanceTime(page, 300);
  expect((await sim(page)).running).toBe('fare');

  // A time trial's button quits the shift and puts you beside the car waiting by its gate.
  await openActivities();
  await panel.getByRole('button', { name: 'Go: Miller Avenue Sprint' }).click();
  await expect(page.locator('#menu')).toBeHidden();
  await advanceTime(page, 600);
  const trial = await sim(page),
    beside = await state(page);
  expect(trial.running).toBeNull();
  expect(trial.nearby).toBe('trial-miller-car');
  expect(Math.hypot(beside.x - trial.miller.x, beside.z - trial.miller.z)).toBeLessThan(75);
  await page.keyboard.press('e');
  await advanceTime(page, 1500);
  expect((await state(page)).mode).toBe('trial-miller-car');
});
