import { expect, test, type Page } from '@playwright/test';
import { advanceTime, skipDrawing, startPlaying } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  clock: { season: string };
  activities: import('../../src/gameplay/activities').Activities;
};

// A discovery can temporarily cover the prompt. Check what Use actually does.
const useLabel = (page: Page) => page.evaluate(() => {
  const action = (window as unknown as { simulator: Sim }).simulator.game.eAction();
  return action && 'label' in action ? action.label : null;
});

test('Outdoors switches on launch, keeps sailing in winter and saves the new season', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&time=morning');
  await skipDrawing(page);
  const panel = page.getByRole('tabpanel', { name: 'Activities' });
  const search = panel.getByRole('searchbox');
  const open = async () => {
    await page.keyboard.press('Escape');
    await advanceTime(page, 100);
    await page.getByRole('tab', { name: 'Activities' }).click();
    await search.fill('');
  };
  const season = () => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.clock.season);
  const arrive = async (expected: string) => {
    await advanceTime(page, 100);
    await expect(page.locator('#menu')).toBeHidden({ timeout: 30_000 });
    await advanceTime(page, 600);
    expect(await season()).toBe(expected);
  };
  await open();
  const outdoors = panel.getByRole('region', { name: 'Outdoors' });
  await expect(outdoors.getByRole('listitem')).toHaveCount(9);
  await search.fill('Mt Tam');
  await expect(outdoors.getByRole('listitem')).toHaveCount(2);
  await expect(outdoors.getByRole('button', { name: 'Go in Autumn: Mountain biking' })).toBeVisible();
  await expect(outdoors.getByRole('button', { name: 'Go in Winter: Skiing' })).toBeVisible();
  expect(await season()).toBe('summer');
  await search.fill('winter ice skating bayfront');
  await search.press('Enter');
  await arrive('winter');
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.eAction()?.kind)).toBe('gear');

  await open();
  await outdoors.getByRole('button', { name: 'Go: Sailing' }).click();
  await arrive('winter');
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('Sailboat');

  await open();
  await outdoors.getByRole('button', { name: 'Go in Autumn: Mountain biking' }).click();
  await arrive('autumn');
  expect(await useLabel(page)).toContain('Birch');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('anything-simulator:settings')!).season)).toBe('autumn');
  await open();
  await outdoors.getByRole('button', { name: 'Go in Summer: The Dipsea' }).click();
  await arrive('summer');
  expect(await useLabel(page)).toContain('June');

  await open();
  await panel.getByRole('button', { name: 'Go in Autumn: Trick-or-treating · Sycamore' }).click();
  await arrive('autumn');
  await page.keyboard.press('Escape');
  await expect(page.locator('#end-running')).toContainText(/trick-or-treat/i);
});

test('Stories can launch Santa from summer and Fire Season from winter', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  const stories = page.getByRole('tab', { name: 'Stories' });
  await page.keyboard.press('Escape');
  await stories.click();
  await page.getByRole('button', { name: "Go in Winter: Santa's rescue" }).click();
  await advanceTime(page, 100);
  await expect(page.locator('#menu')).toBeHidden({ timeout: 30_000 });
  await advanceTime(page, 600);
  expect(await useLabel(page)).toContain('Juniper');
  await page.keyboard.press('Escape');
  await stories.click();
  await page.getByRole('button', { name: 'Start in Summer: Fire Season' }).click();
  await advanceTime(page, 300);
  await expect(page.locator('#menu')).toBeHidden();
  expect(await page.evaluate(() => {
    const { clock, activities } = (window as unknown as { simulator: Sim }).simulator;
    return [clock.season, !!activities.running];
  })).toEqual(['summer', true]);
});
