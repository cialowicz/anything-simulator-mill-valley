import { expect, test } from '@playwright/test';
import { openSettings, startPlaying } from './controls';

test.use({ deviceScaleFactor: 0.5 });

test('the loading bar fills as the map downloads and the town is built, then gives way to Play', async ({ page }) => {
  // Everything the bar and the status line say, as they say it.
  await page.addInitScript(() => {
    const seen: { value: number[]; text: string[] } = { value: [], text: [] };
    (window as unknown as { loadingSeen: typeof seen }).loadingSeen = seen;
    const watch = () => {
      const bar = document.getElementById('loading'),
        status = document.getElementById('startup-status');
      if (!bar || !status) {
        requestAnimationFrame(watch);
        return;
      }
      new MutationObserver(() => {
        seen.value.push(Number(bar.getAttribute('aria-valuenow')));
        seen.text.push(status.textContent ?? '');
      }).observe(bar, { attributes: true, attributeFilter: ['aria-valuenow'] });
      new MutationObserver(() => seen.text.push(status.textContent ?? '')).observe(status, { childList: true, characterData: true, subtree: true });
    };
    document.addEventListener('DOMContentLoaded', watch);
  });
  await page.goto('/?quality=low');
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 30_000 });
  await expect(page.getByRole('status')).toHaveText('Ready to play');
  await expect(page.getByRole('progressbar', { name: 'Loading' })).toBeHidden();
  const seen = await page.evaluate(() => (window as unknown as { loadingSeen: { value: number[]; text: string[] } }).loadingSeen);
  // It only ever moves forward, passes through the download's share and ends full.
  for (let i = 1; i < seen.value.length; i++) expect(seen.value[i]).toBeGreaterThanOrEqual(seen.value[i - 1]);
  expect(seen.value.some((v) => v > 10 && v < 75)).toBe(true);
  expect(seen.value.at(-1)).toBe(100);
  expect(seen.text.some((t) => /^Downloading Mill Valley… \d+ of \d+ MB$/.test(t))).toBe(true);
  for (const stage of ['Reading the map…', 'Building the town…', 'Waking up the townspeople…']) expect(seen.text).toContain(stage);
});

test('the menu keeps its parts in tabs, and pausing turns it into a pause menu with places to jump to', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  const tab = (name: string) => page.getByRole('tab', { name });
  await startPlaying(page, browserName, '?quality=low&traffic=off', async () => {
    // Before playing: the Play tab, with where you start.
    await expect(tab('Play')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByLabel('Start at')).toBeVisible();
    // Start at and Directions list the places in their groups.
    const groups = ['Mill Valley', 'Around Marin', 'Airports', 'Marinas', 'Police & Military'];
    for (const list of ['Start at', 'Directions'])
      expect(await page.getByLabel(list).locator('optgroup').evaluateAll((all) => all.map((g) => (g as HTMLOptGroupElement).label))).toEqual(groups);
    expect((await page.getByLabel('Directions').locator('option').allTextContents()).slice(0, 3)).toEqual(['Follow the current goal', 'Nearest ride', 'No directions']);
    await expect(page.getByRole('group', { name: 'Play as' })).toBeHidden();
    await expect(page.getByLabel('Graphics')).toBeHidden();
    // You: your character, Human or Superhero, and your car.
    await tab('You').click();
    await expect(page.getByRole('group', { name: 'Play as' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Character' })).toBeVisible();
    await expect(page.getByLabel('Start at')).toBeHidden();
    await openSettings(page);
    await expect(page.getByLabel('Graphics')).toBeVisible();
    await expect(page.getByLabel('Start at')).toBeHidden();
    await tab('Controls').click();
    await expect(page.getByRole('tabpanel', { name: 'Controls' })).toContainText('Z then 1–4');
    await expect(page.getByLabel('Graphics')).toBeHidden();
    // The arrow keys step through the tabs.
    await tab('Controls').press('ArrowLeft');
    await expect(tab('Settings')).toBeFocused();
    await expect(tab('Settings')).toHaveAttribute('aria-selected', 'true');
    await tab('Settings').press('Home');
    await expect(tab('Activities')).toHaveAttribute('aria-selected', 'true');
    await tab('Activities').press('ArrowRight');
    await expect(tab('Play')).toHaveAttribute('aria-selected', 'true');
  });
  await expect(page.locator('#menu')).toBeHidden();
  // Paused: Paused, Resume, a smaller title and the Travel tab with places to jump to.
  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeVisible();
  await expect(page.locator('#menu-mode')).toHaveText('Paused');
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
  await expect(tab('Travel')).toHaveAttribute('aria-selected', 'true');
  const travel = page.getByRole('navigation', { name: 'Fast travel' });
  await expect(travel.getByRole('heading')).toHaveText(['Mill Valley', 'Around Marin', 'Airports', 'Marinas', 'Police & Military']);
  await expect(travel.getByRole('group', { name: 'Police & Military' }).getByRole('button', { name: 'Fort Baker' })).toBeVisible();
  await expect(travel.getByRole('group', { name: 'Around Marin' }).getByRole('button', { name: 'Mesozoic Mountain Landing' })).toBeVisible();
  await expect(page.getByLabel('Start at')).toBeHidden();
  await openSettings(page);
  await expect(page.getByLabel('Graphics')).toBeVisible();
});

test('a map that cannot be downloaded says so and offers to try again; an error in play raises a banner', async ({ page }) => {
  await page.route('**/data/mill-valley.pack.bin', (route) => route.abort());
  await page.goto('/?quality=low');
  await expect(page.getByRole('status')).toHaveText('Couldn’t download the map. Check your connection and try again.', { timeout: 30_000 });
  await expect(page.getByRole('progressbar', { name: 'Loading' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Play' })).toBeDisabled();
  await page.unroute('**/data/mill-valley.pack.bin');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 30_000 });
  await page.evaluate(() => void setTimeout(() => {
    throw new Error('the frame broke');
  }));
  await expect(page.getByRole('alert')).toContainText('Something went wrong (the frame broke)');
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await expect(page.getByRole('alert')).toBeHidden();
});

test('pausing puts the focus on Resume, and the journal on its Close button, so the keyboard can carry on', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await page.clock.fastForward(300);
  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeVisible();
  await expect(page.locator('#play')).toBeFocused();
  await expect(page.locator('#play')).toContainText('Resume');
  // Back in, then the journal.
  await page.locator('#play').click();
  await expect(page.locator('#hud')).toBeVisible();
  await page.keyboard.press('j');
  await page.clock.fastForward(100);
  await expect(page.locator('#journal')).toBeVisible();
  await expect(page.locator('#journal-close')).toBeFocused();
});
