import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, startPlaying } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  story: import('../../src/gameplay/story').Story;
};

test('talk to Mayor Rosa, open the journal, and find a place and an acorn', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 200);
  await expect(page.locator('#objective')).toHaveText(/Talk to Mayor Rosa/);
  // Walk up beside the mayor.
  await page.evaluate(() => {
    const { game, story } = (window as unknown as { simulator: Sim }).simulator;
    const m = story.map.characters.mayor;
    Object.assign(game.walker, { x: m.x + 2, z: m.z });
  });
  await advanceTime(page, 200);
  await expect(page.locator('#prompt')).toHaveText('E · Talk to Mayor Rosa');
  await page.keyboard.down('e');
  await advanceTime(page, 100);
  await expect(page.locator('#dialogue')).toBeVisible();
  await expect(page.locator('#dialogue-speaker')).toHaveText('Mayor Rosa Alvarez');
  // E held a moment too long repeats, and stays on the first line.
  const first = await page.locator('#dialogue-text').textContent();
  for (let i = 0; i < 6; i++) await page.keyboard.down('e');
  await page.keyboard.up('e');
  await expect(page.locator('#dialogue-text')).toHaveText(first!);
  // Read to the end, answering the question on the way.
  for (let i = 0; i < 8 && (await page.locator('#dialogue').isVisible()); i++) await page.locator('#dialogue-choices button').first().click();
  await expect(page.locator('#dialogue')).toBeHidden();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 200);
  await expect(page.locator('#objective')).toHaveText(/Check the monster sightings · 0 \/ 3/);

  await page.keyboard.press('j');
  await advanceTime(page, 100);
  await expect(page.locator('#journal')).toBeVisible();
  await expect(page.locator('#journal-mission')).toHaveText('Sightings');
  await expect(page.locator('#journal-finished')).toContainText('Strange Things');
  // On a short screen the journal scrolls, and its Close button stays in view at the bottom
  // (it sat at the end of the scroll, cut off).
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 900, height: 360 });
  const panel = (await page.locator('#journal').boundingBox())!;
  const close = (await page.locator('#journal-close').boundingBox())!;
  expect(await page.locator('#journal').evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(true);
  expect(close.y + close.height).toBeLessThanOrEqual(panel.y + panel.height);
  expect(close.y).toBeGreaterThanOrEqual(panel.y);
  await page.setViewportSize(size);
  // With the mouse not to be had (Safari after Esc, or an unfocused window), closing the journal
  // leaves the game paused behind the menu, rather than running there unseen.
  await page.evaluate(() => {
    const real = Element.prototype.requestPointerLock;
    Element.prototype.requestPointerLock = async function () {
      Element.prototype.requestPointerLock = real;
      document.dispatchEvent(new Event('pointerlockerror'));
      throw new Error('refused');
    };
  });
  await page.locator('#journal-close').click();
  await advanceTime(page, 300);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.paused)).toBe(true);
  await captureMouse(page, 'Resume');

  // Onto the first acorn and the farthest discovery from the start.
  const before = await page.evaluate(() => {
    const { game, story } = (window as unknown as { simulator: Sim }).simulator;
    const a = story.map.acorns[0];
    Object.assign(game.walker, { x: a.x, z: a.z });
    return story.progress.found.length;
  });
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game, story } = (window as unknown as { simulator: Sim }).simulator;
    const d = story.map.discoveries[story.map.discoveries.length - 1];
    Object.assign(game.walker, { x: d.x + 5, z: d.z });
  });
  await advanceTime(page, 300);
  const after = await page.evaluate(() => {
    const { story } = (window as unknown as { simulator: Sim }).simulator;
    return { acorns: story.progress.acorns.length, found: story.progress.found.length };
  });
  expect(after.acorns).toBe(1);
  expect(after.found).toBeGreaterThan(before);
});
