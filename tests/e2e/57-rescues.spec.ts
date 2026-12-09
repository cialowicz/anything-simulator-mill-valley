// Rescues (specs/57-rescues.md): the Activities tab's Hero rescues row takes you up to the Mission
// Room's door, which stays shut for a Human; as Steelsuit it opens, Nova hands you Capsized in the
// Bay, the launcher aims for it, and carrying the three sailors to the dock wins a medal that the
// board and the Activities tab show.
import { expect, test, type Page } from '@playwright/test';
import { advanceTime, captureMouse, openYou, skipDrawing, startPlaying, until } from './controls';
import { heroHQLaunchSpot, heroHQMissionRoom, heroHQRules } from '../../src/world/hero-hq-site';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
  rescues: import('../../src/gameplay/rescue-runner').Rescues;
};

/** Where you are on the tower's site: x east, z south, y above the entry plaza. */
async function onSite(page: Page) {
  return page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const a = game.active;
    const hq = world.hq!;
    return { x: a.x - hq.x, y: a.y - hq.plaza, z: a.z - hq.z };
  });
}

/** Puts you on foot at (x, z) on the site, at height y above the plaza, facing (fx, fz). */
async function standAt(page: Page, at: { x: number; z: number }, y: number, face: { x: number; z: number }) {
  await page.evaluate(
    ({ at, y, face }) => {
      const { game, world } = (window as unknown as { simulator: Sim }).simulator;
      const hq = world.hq!;
      game.placeWalker({ x: hq.x + at.x, z: hq.z + at.z, y: hq.plaza + y, yaw: Math.atan2(-(face.x - at.x), -(face.z - at.z)) });
    },
    { at, y, face },
  );
  await advanceTime(page, 300);
}

/** What E does now (the prompt line may be showing Nova on the radio instead). */
const eLabel = (page: Page) =>
  page.evaluate(() => {
    const a = (window as unknown as { simulator: Sim }).simulator.game.eAction();
    return a && 'label' in a ? a.label : (a?.kind ?? null);
  });

const openActivities = async (page: Page) => {
  await page.keyboard.press('Escape');
  await advanceTime(page, 100);
  await page.getByRole('tab', { name: 'Activities' }).click();
  return page.getByRole('tabpanel', { name: 'Activities' });
};

test('a rescue: shut out as a Human, then Steelsuit takes Nova’s call, launches to the bay and carries three sailors in', async ({ page, browserName }) => {
  test.setTimeout(300_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  const O = heroHQRules.observation;
  const room = heroHQMissionRoom();

  // The Activities tab's Hero rescues: Go takes you up to the Mission Room's door.
  let panel = await openActivities(page);
  await expect(panel.getByRole('heading', { name: 'Hero rescues' })).toBeVisible();
  const steelRow = panel.locator('li', { hasText: 'Steelsuit' });
  await expect(steelRow).toContainText('1 rescue · no medals yet');
  await expect(panel.locator('li', { hasText: 'Webshot' })).toContainText('Coming soon');
  await steelRow.getByRole('button', { name: 'Go: Steelsuit' }).click();
  await expect(page.locator('#menu')).toBeHidden();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 400);
  const there = await onSite(page);
  expect(there.y, 'up in the lounge').toBeCloseTo(O, 0);
  expect(Math.hypot(there.x - room.door.out.x, there.z - room.door.out.z), 'at the Mission Room’s door').toBeLessThan(1);

  // As a Human the door stays shut: walking at it gets you nowhere.
  await expect(page.locator('#prompt')).toContainText('Heroes only');
  await page.keyboard.down('w');
  await advanceTime(page, 2000);
  await page.keyboard.up('w');
  const shut = await onSite(page);
  expect(Math.hypot(shut.x, shut.z), 'kept out of the room').toBeGreaterThan(heroHQRules.missionRoom.radius - 0.3);

  // Steelsuit, from the menu; now it opens, and in you go.
  await page.keyboard.press('Escape');
  await openYou(page);
  await page.locator('#play-as [data-mode="hero"]').click();
  await page.locator('#hero-list [data-hero="steelsuit"]').click();
  await captureMouse(page, 'Resume');
  await standAt(page, room.door.out, O, room.door.in);
  await page.keyboard.down('w');
  await until(
    page,
    () => {
      const { game, world } = (window as unknown as { simulator: Sim }).simulator;
      return Math.hypot(game.walker.x - world.hq!.x, game.walker.z - world.hq!.z) < 6;
    },
    5,
    undefined,
    100,
  );
  await page.keyboard.up('w');

  // Nova hands him the bay; Go starts it.
  const novaFront = { x: room.nova.x * 0.45, z: room.nova.z * 0.45 };
  await standAt(page, { x: room.nova.x + (novaFront.x - room.nova.x) * 0.9, z: room.nova.z + (novaFront.z - room.nova.z) * 0.9 }, O, room.nova);
  await expect(page.locator('#prompt')).toContainText('Talk to Ops Chief Nova');
  await page.keyboard.press('e');
  await expect(page.locator('#rescue-board')).toBeVisible();
  await expect(page.locator('#rescue-brief')).toContainText('Steelsuit');
  await expect(page.locator('#rescue-list')).toContainText('Needs Mr. Hangreen');
  await page.getByRole('button', { name: 'Go: Capsized in the Bay' }).click();
  await expect(page.locator('#rescue-board')).toBeHidden();
  await captureMouse(page, 'Resume');
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.rescues.running?.id)).toBe('capsized');

  // The launcher aims for it, and he hovers at the drop point.
  const spot = heroHQLaunchSpot();
  await standAt(page, spot, heroHQRules.launch, { x: spot.x + 10, z: spot.z + 10 });
  await expect(page.locator('#prompt')).toContainText('E · Launch to Capsized in the Bay');
  await page.keyboard.press('e');
  await until(
    page,
    () => {
      const { game, rescues } = (window as unknown as { simulator: Sim }).simulator;
      return !game.walker.launch && rescues.running?.phase === 'scene';
    },
    120,
    undefined,
    1000,
  );
  expect(await page.evaluate(() => Boolean((window as unknown as { simulator: Sim }).simulator.game.walker.flight)), 'hovering').toBe(true);

  // Each sailor: hover beside them, pick up, set down on the dock.
  for (let i = 0; i < 3; i++) {
    // Up and flying again (Space in the air), then hovering beside the next sailor.
    if (!(await page.evaluate(() => Boolean((window as unknown as { simulator: Sim }).simulator.game.walker.flight)))) {
      await page.evaluate(() => {
        const { game } = (window as unknown as { simulator: Sim }).simulator;
        const w = game.walker;
        game.placeWalker({ x: w.x, z: w.z, y: w.y + 6, yaw: w.yaw }, { airborne: true });
      });
      await page.keyboard.down('Space');
      await advanceTime(page, 150);
      await page.keyboard.up('Space');
      await advanceTime(page, 100);
    }
    await page.evaluate(() => {
      const { game, rescues, world } = (window as unknown as { simulator: Sim }).simulator;
      const p = rescues.scene!.people(game).find((q) => q.pose === 'swim')!;
      const w = game.walker;
      Object.assign(w, { x: p.x + 1.5, z: p.z, y: world.waterLevel + 1, vy: 0 });
      w.flight!.velocity.x = 0;
      w.flight!.velocity.y = 0;
      w.flight!.velocity.z = 0;
    });
    await advanceTime(page, 200);
    expect(await eLabel(page)).toBe('Pick up');
    await page.keyboard.press('e');
    await advanceTime(page, 100);
    await page.evaluate(() => {
      const { game, rescues } = (window as unknown as { simulator: Sim }).simulator;
      const at = rescues.scene!.landing;
      game.placeWalker({ x: at.x, z: at.z, y: at.y, yaw: 0 });
    });
    await advanceTime(page, 300);
    expect(await eLabel(page)).toBe('Set down');
    await page.keyboard.press('e');
    await advanceTime(page, 300);
  }
  await until(page, () => !(window as unknown as { simulator: Sim }).simulator.rescues.running, 5, undefined, 200);
  const medal = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.rescues.progress.best.capsized?.medal);
  expect(medal).toBeTruthy();

  // The medal on the Activities tab.
  panel = await openActivities(page);
  await expect(panel.locator('li', { hasText: 'Steelsuit' })).toContainText(`1 of 1 won · 1 ${medal}`);
});
