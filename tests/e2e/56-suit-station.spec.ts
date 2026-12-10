// The Suit Station (specs/56-suit-station.md): the menu's note sends you to Vindicators
// Viewtower; on the station's pad in the lobby, E opens it; pick Steelsuit, paint his armor blue,
// keep it through a reload, then put the classic colors back and go back to Human.
import { expect, test, type Page } from '@playwright/test';
import { advanceTime, captureMouse, jumpTo, openYou, skipDrawing, startPlaying, until, waitForPlay } from './controls';
import { heroHQRules, heroHQSuitStation } from '../../src/world/hero-hq-site';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
  hero: () => import('../../src/gameplay/character').Hero;
};

const heroOf = (page: Page) => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.hero());
const playingAs = (page: Page) => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.hero);

/** Where you are on the tower's site: x east, z south, y above the entry plaza. */
async function onSite(page: Page) {
  return page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const a = game.active;
    const hq = world.hq!;
    return { x: a.x - hq.x, y: a.y - hq.plaza, z: a.z - hq.z };
  });
}

/** Puts you in the lobby 3 m south of the station's pad and walks you onto it. */
async function walkOntoPad(page: Page) {
  const s = heroHQSuitStation();
  await page.evaluate(
    ({ x, z }) => {
      const { game, world } = (window as unknown as { simulator: Sim }).simulator;
      const hq = world.hq!;
      Object.assign(game.walker, { x: hq.x + x, z: hq.z + z + 3, y: hq.plaza, yaw: 0 });
    },
    { x: s.x, z: s.z },
  );
  await advanceTime(page, 200);
  await page.keyboard.down('w');
  await until(
    page,
    ({ x, z }) => {
      const { game, world } = (window as unknown as { simulator: Sim }).simulator;
      const w = game.walker;
      const dx = world.hq!.x + x - w.x,
        dz = world.hq!.z + z - w.z;
      w.yaw = Math.atan2(-dx, -dz);
      return Math.hypot(dx, dz) < 0.4;
    },
    10,
    { x: s.x, z: s.z },
    50,
  );
  await page.keyboard.up('w');
  await advanceTime(page, 200);
}

const step = async (page: Page, row: string, next: number) => {
  for (let i = 0; i < next; i++) await page.locator(`#creator-suit [data-row="${row}"] button`).last().click();
};
const valueOf = (page: Page, row: string) => page.locator(`#creator-suit [data-row="${row}"] .value`);

test('suit up at the station: Steelsuit in blue armor, kept through a reload, then classic and Human again', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);

  // The menu's note shows with the heroes, and Go takes you to the tower.
  await page.keyboard.press('Escape');
  await openYou(page);
  await expect(page.locator('#suit-note')).toBeHidden();
  await page.locator('#play-as [data-mode="hero"]').click();
  await expect(page.locator('#suit-note')).toBeVisible();
  await expect(page.locator('#suit-note')).toContainText('Suit Station');
  await page.locator('#suit-note-go').click();
  await expect(page.locator('#menu')).toBeHidden();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 240);
  const arrived = await onSite(page);
  expect(arrived.x).toBeGreaterThan(heroHQRules.forecourt.x[0] - 15);
  expect(arrived.x).toBeLessThan(heroHQRules.forecourt.x[1] - 5);

  // On the pad, E opens the Suit Station.
  await walkOntoPad(page);
  await expect(page.locator('#prompt')).toContainText('E · Suit up');
  await page.keyboard.press('e');
  await expect(page.locator('#creator')).toBeVisible();
  await expect(page.locator('#creator-title')).toHaveText('Suit Station');
  await expect(page.locator('#creator-suit')).toBeVisible();
  await expect(page.locator('#surprise')).toBeHidden();
  await expect(valueOf(page, 'hero')).toHaveText('Human');
  await expect(valueOf(page, 'paint-1')).toHaveText('Pick a hero');

  // Steelsuit is four along; Blue is nine along from Classic.
  await step(page, 'hero', 4);
  await expect(valueOf(page, 'hero')).toHaveText('Steelsuit');
  expect(await playingAs(page)).toBe('steelsuit');
  await expect(page.locator('#creator-suit [data-row="paint-1"] span').first()).toHaveText('Armor');
  await step(page, 'paint-1', 9);
  await expect(valueOf(page, 'paint-1')).toHaveText('Blue');
  await page.locator('#creator-done').click();
  await expect(page.locator('#creator')).toBeHidden();
  expect((await heroOf(page)).look).toMatchObject({ suit: 'steelsuit', paint: 'blue,classic,classic' });

  // Still Steelsuit in blue after a reload.
  await page.reload();
  await waitForPlay(page);
  expect(await playingAs(page)).toBe('steelsuit');
  expect((await heroOf(page)).look.paint).toBe('blue,classic,classic');

  // Back at the station: Classic colors, then Human.
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Vindicators Viewtower');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 240);
  await walkOntoPad(page);
  await page.keyboard.press('e');
  await expect(page.locator('#creator-suit')).toBeVisible();
  await expect(valueOf(page, 'paint-1')).toHaveText('Blue');
  await page.locator('#suit-classic').click();
  await expect(valueOf(page, 'paint-1')).toHaveText('Classic');
  expect((await heroOf(page)).look.paint).toBeUndefined();
  await step(page, 'hero', 3);
  await expect(valueOf(page, 'hero')).toHaveText('Human');
  expect(await playingAs(page)).toBeNull();
  await page.locator('#creator-done').click();
  expect((await heroOf(page)).look.suit).toBeUndefined();
});
