import { expect, test, type Page } from '@playwright/test';
import { advanceTime, startPlaying, state, skipDrawing, waitForPlay } from './controls';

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
    // Before playing it's there too, the second tab, with Locations open (not a first visit).
    await expect(page.getByRole('tab')).toHaveText(['Stories', 'Activities', 'Locations', 'You']);
    await expect(tab('Locations')).toHaveAttribute('aria-selected', 'true');
    await expect(panel).toBeHidden();
  });
  await skipDrawing(page);
  await advanceTime(page, 300);

  await openActivities();
  await expect(panel.getByRole('heading', { level: 3 })).toHaveText(['Mesozoic Mountain', 'Muir Woods', 'Flight challenges', 'Racing & time trials', 'Outdoors', 'Jobs', 'Around town', 'Hero rescues']);
  // The stories are on their own tab, the second act's card saying it comes after The Night Things.
  await expect(panel).not.toContainText('The Night Things');
  const stories = page.getByRole('tabpanel', { name: 'Stories' });
  await tab('Stories').click();
  await expect(stories.getByRole('article', { name: 'The Night Things' })).toContainText('Mission 1 of 9 · Strange Things');
  await expect(stories.getByRole('article', { name: 'The Tide Things' })).toContainText('After The Night Things');
  await tab('Activities').click();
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

  // An off-season trip asks before changing anything about the shift or season (specs/24-activities.md#ending-early).
  await openActivities();
  // The pause menu offers to end it too.
  await expect(page.locator('#end-running')).toHaveText('End the taxi shift');
  const asked: string[] = [];
  page.once('dialog', (d) => {
    asked.push(d.message());
    void d.dismiss();
  });
  await panel.getByRole('button', { name: 'Go in Winter: Skiing' }).click();
  // Kept on: still in the menu, still driving fares.
  await expect.poll(() => asked).toEqual(['Fast travel ends the taxi shift. End it and go?']);
  await expect(page.locator('#menu')).toBeVisible();
  expect((await sim(page)).running).toBe('fare');
  await expect(page.getByRole('radio', { name: 'Summer' })).toBeChecked();
  // Ended: beside the car waiting by the trial's gate.
  page.once('dialog', (d) => void d.accept());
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

test('the Activities tab is laid out like the places: sections with their counts, search, and Enter to go', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  const panel = page.getByRole('tabpanel', { name: 'Activities' });
  const rail = panel.getByRole('navigation', { name: 'Activity sections' });
  await startPlaying(page, browserName, '?quality=low&traffic=off', async () => {
    // The racing section leads with the garage and vehicles, then the timed road courses and Grandma Dot.
    await page.getByRole('tab', { name: 'Activities' }).click();
    await expect(panel).toBeVisible();
    await rail.getByRole('button', { name: 'Racing & time trials, 14', exact: true }).click();
    const racing = panel.getByRole('region', { name: 'Racing & time trials' });
    for (const [name, icon] of [
      ['Formula racing', '🏎️'],
      ['Lap times in any vehicle', '⏱️'],
      ['Drive Lagunitas Ridge', '🛣️'],
      ['Ride a pit bike', '🏍️'],
      ['Driving points', '💯'],
      ['Drive the 18-wheeler', '🚛'],
      ['Miller Avenue Sprint', '🏁'],
      ['Alpine Dam Hairpins', '🏁'],
      ['Speedboat races and sugar run · Grandma Dot', '🚤'],
    ]) {
      await expect(racing.getByRole('listitem').filter({ hasText: name }).locator('.activity-icon')).toHaveText(icon);
    }
    await rail.getByRole('button', { name: /^Jobs/ }).click();
    await expect(rail.getByRole('button')).toHaveText(
      ['Mesozoic Mountain', 'Muir Woods', 'Flight challenges', 'Racing & time trials', 'Outdoors', 'Jobs', 'Around town', 'Hero rescues'].map((name) => new RegExp(`^${name}\\s*\\d+$`)),
    );
    await expect(rail.getByRole('button', { name: /^Jobs/ })).toHaveAttribute('aria-current', 'true');
  });
  await skipDrawing(page);
  await advanceTime(page, 300);
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Activities' }).click();
  const search = panel.getByRole('searchbox', { name: 'Search activities' });
  await search.fill('speedboat');
  await expect(rail.getByRole('button')).toHaveText([/^Racing & time trials\s*1$/]);
  await expect(panel.getByRole('button', { name: 'Go: Speedboat races and sugar run · Grandma Dot' })).toBeVisible();
  // Search leaves the taxi alone, under Jobs, and Enter goes to Lou.
  await search.fill('taxi');
  await expect(panel.getByRole('listitem').filter({ visible: true })).toHaveCount(1);
  await expect(panel.getByRole('listitem').filter({ visible: true })).toContainText('Taxi · Lou');
  await expect(panel.getByRole('listitem').filter({ visible: true }).locator('.activity-icon')).toHaveText('🚕');
  await expect(rail.getByRole('button')).toHaveText([/^Jobs\s*1$/]);
  await search.press('Enter');
  await expect(page.locator('#menu')).toBeHidden();
  await advanceTime(page, 600);
  const at = await state(page),
    { lou } = await sim(page);
  expect(Math.hypot(at.x - lou.x, at.z - lou.z)).toBeLessThan(25);
});

test("winter's rows stay visible and follow the season toggle", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?quality=low&traffic=off');
  await waitForPlay(page);
  await skipDrawing(page);
  await page.getByRole('tab', { name: 'Activities' }).click();
  const panel = page.getByRole('tabpanel', { name: 'Activities' });
  const skating = panel.getByRole('listitem').filter({ hasText: 'Ice skating · Bayfront Park' });
  const presents = panel.getByRole('listitem').filter({ hasText: 'Presents: Mill Valley' });
  await expect(panel.getByRole('listitem').filter({ hasText: 'Taxi · Lou' })).toBeVisible();
  await expect(skating.getByRole('button', { name: 'Go in Winter: Ice skating' })).toBeVisible();
  await expect(presents).toContainText("After Santa's rescue");
  await expect(presents.getByRole('button')).toBeHidden();
  // Winter, from the toggle beside Play, with the tab still open.
  await page.getByRole('radiogroup', { name: 'Season' }).getByText(/Winter/).click();
  await expect(skating).toBeVisible();
  await expect(skating.locator('.winter-mark')).toHaveText('❄');
  await expect(skating.getByRole('button', { name: 'Go: Ice skating · Bayfront Park' })).toBeVisible();
  // A round that waits for Santa's rescue says so, with no Go.
  await expect(presents).toContainText("After Santa's rescue");
  await expect(presents.getByRole('button')).toBeHidden();
  await page.getByRole('radiogroup', { name: 'Season' }).getByText(/Summer/).click();
  await expect(skating.getByRole('button', { name: 'Go in Winter: Ice skating' })).toBeVisible();
});
