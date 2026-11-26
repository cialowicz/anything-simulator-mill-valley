import { expect, test, type Page } from '@playwright/test';
import { advanceTime, startPlaying, waitForPlay } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  traffic: import('../../src/gameplay/traffic').Traffic;
  hero: () => import('../../src/gameplay/character').Hero;
};
const heroOf = (page: Page) => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.hero());
const playingAs = (page: Page) => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.hero);

test('play as Wolfclaw: pick him in the menu, keep him after a reload, slash someone, and go back to Human', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName);
  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeVisible();
  // Human is the default; Superhero shows the heroes.
  await expect(page.locator('#play-as [data-mode="human"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#hero-list')).toBeHidden();
  await page.locator('#play-as [data-mode="hero"]').click();
  await expect(page.locator('#hero-list')).toBeVisible();
  await expect(page.locator('#hero-list button')).toHaveCount(6);
  await page.getByRole('button', { name: /Wolfclaw/ }).click();
  await expect(page.getByRole('button', { name: /Wolfclaw/ })).toHaveAttribute('aria-pressed', 'true');
  expect(await playingAs(page)).toBe('wolfclaw');
  expect((await heroOf(page)).look.suit).toBe('wolfclaw');

  // Still Wolfclaw after a reload.
  await page.reload();
  await waitForPlay(page);
  expect(await playingAs(page)).toBe('wolfclaw');
  await expect(page.getByRole('button', { name: /Wolfclaw/ })).toHaveAttribute('aria-pressed', 'true');

  // Claws out on 1, and a slash knocks over someone beside you.
  await startPlaying(page, browserName);
  await expect(page.locator('#keys')).toContainText('1 claws');
  await page.keyboard.press('Digit2');
  await page.keyboard.press('Digit1');
  await advanceTime(page, 100);
  await expect(page.locator('#ammo')).toHaveText('Claws');
  const personId = await page.evaluate(() => {
    const { game, traffic } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.walker;
    const p = [...traffic.people].filter((q) => !q.cycle).sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z))[0];
    p.pace = 0.0001;
    const yaw = p.yaw;
    Object.assign(w, { x: p.x + Math.sin(yaw) * 1.2, z: p.z + Math.cos(yaw) * 1.2, y: p.y, yaw });
    return p.id;
  });
  await page.mouse.down();
  await advanceTime(page, 100);
  await page.mouse.up();
  await advanceTime(page, 200);
  const down = await page.evaluate((id) => (window as unknown as { simulator: Sim }).simulator.traffic.people.find((p) => p.id === id)!.down, personId);
  expect(down).toBeGreaterThan(0);

  // Back to Human: your own character, and the guns again.
  await page.keyboard.press('Escape');
  await page.locator('#play-as [data-mode="human"]').click();
  await expect(page.locator('#hero-list')).toBeHidden();
  expect(await playingAs(page)).toBeNull();
  expect((await heroOf(page)).look.suit).toBeUndefined();
});
