// Rescues (specs/57-rescues.md): the Activities tab's Hero rescues row takes you up to the Mission
// Room's door, which stays shut for a Human; as Steelsuit it opens, Nova hands you Capsized in the
// Bay, the launcher aims for it, and carrying the three sailors to the dock wins a medal that the
// board and the Activities tab show. As the Billionaire, Fire on the Roof holds the night, and a
// grapple from the roof rigs the line the office workers slide down. As Mr. Hangreen, E grabs the
// bus on the brink and walking back (S) drags it onto the road; Lost in the Fog brings the fog in.
// Lights in the Dark holds the night, and E gives each lost hiker a flare. The rewards: gold in all
// of Webshot's rescues puts Chrome and Neon at the Suit Station, and all eighteen the menu's badge.
import { expect, test, type Page } from '@playwright/test';
import { advanceTime, captureMouse, openYou, skipDrawing, startPlaying, until } from './controls';
import { heroHQLaunchSpot, heroHQLiftDoor, heroHQMissionRoom, heroHQRules, heroHQSuitStation } from '../../src/world/hero-hq-site';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
  rescues: import('../../src/gameplay/rescue-runner').Rescues;
  clock: import('../../src/gameplay/sky').GameClock;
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
  await expect(steelRow).toContainText('3 rescues · no medals yet');
  await expect(panel.locator('li', { hasText: 'Webshot' })).toContainText('3 rescues · no medals yet');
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
  // The board stands alone, the pause menu hidden behind it, and his own card comes first.
  await expect(page.locator('#menu')).toBeHidden();
  await expect(page.locator('.rescue-hero').first()).toHaveClass(/yours/);
  await page.getByRole('button', { name: 'Go: Capsized in the Bay' }).click();
  await expect(page.locator('#rescue-board')).toBeHidden();
  await captureMouse(page, 'Resume');
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.rescues.running?.id)).toBe('capsized');

  // Nova sends him to the elevator: the objective points there, and its floor panel marks the
  // launch platform; on the platform, the objective points to the launcher.
  await advanceTime(page, 200);
  await expect(page.locator('#prompt')).toContainText('Nova: Take the elevator to 2 · Launch Platform');
  await expect(page.locator('#objective')).toContainText('elevator to 2 · Launch Platform');
  const door = heroHQLiftDoor(1.5, -1);
  await standAt(page, door.stand, O, door);
  // Past Nova's 6 s on the radio.
  await advanceTime(page, 6500);
  await expect(page.locator('#prompt')).toContainText('E · Elevator');
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  await expect(page.locator('#lift-panel button[data-stop="1"]')).toContainText('2  Launch Platform · rescue launch');
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  await expect(page.locator('#lift-panel')).toBeHidden();
  const spot = heroHQLaunchSpot();
  await standAt(page, spot, heroHQRules.launch, { x: spot.x + 10, z: spot.z + 10 });
  await advanceTime(page, 100);
  await expect(page.locator('#objective')).toContainText('Capsized in the Bay · to the launcher');

  // The launcher aims for it, and he hovers at the drop point.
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
  await expect(panel.locator('li', { hasText: 'Steelsuit' })).toContainText(`1 of 3 won · 1 ${medal}`);
});

test('Fire on the Roof: night falls, and a grapple from the roof rigs the line they slide down', async ({ page, browserName }) => {
  test.setTimeout(300_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&time=noon');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await openYou(page);
  await page.locator('#play-as [data-mode="hero"]').click();
  await page.locator('#hero-list [data-hero="billionaire"]').click();
  await captureMouse(page, 'Resume');

  // Started as Nova would, and on the scene already: on the roof by the edge nearest the street.
  const lineTo = await page.evaluate(() => {
    const { game, rescues } = (window as unknown as { simulator: Sim }).simulator;
    rescues.start('roof', game);
    const s = (rescues as unknown as { sites: () => import('../../src/gameplay/rescue-sites').RescueSites }).sites().roof;
    const ring = s.roof.ring;
    let edge = ring[0];
    const d = (p: { x: number; z: number }) => Math.hypot(p.x - s.lineTo.x, p.z - s.lineTo.z);
    for (let i = 0; i < ring.length; i++)
      for (let k = 0; k <= 1; k += 0.05) {
        const [a, b] = [ring[i], ring[(i + 1) % ring.length]];
        const p = { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
        if (d(p) < d(edge)) edge = p;
      }
    const n = Math.hypot(s.roof.x - edge.x, s.roof.z - edge.z);
    const at = { x: edge.x + ((s.roof.x - edge.x) / n) * 0.7, z: edge.z + ((s.roof.z - edge.z) / n) * 0.7 };
    game.placeWalker({ x: at.x, z: at.z, y: s.roof.y, yaw: Math.atan2(-(s.lineTo.x - at.x), -(s.lineTo.z - at.z)) });
    return s.lineTo;
  });
  await until(page, () => (window as unknown as { simulator: Sim }).simulator.rescues.running?.phase === 'scene', 5, undefined, 200);

  // The night comes down over noon.
  await advanceTime(page, 8000);
  const hour = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.clock.hour);
  expect(hour < 5 || hour > 20, `night held (hour ${hour.toFixed(1)})`).toBe(true);

  // A grapple hooking the street (the shot itself is the unit tests'): the game hands it to the
  // rescue, which rigs the line and leaves him on the roof; then they slide down it.
  const rigged = await page.evaluate((to) => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const at = { x: to.x, y: world.ground(to.x, to.z, 1e4).y, z: to.z } as import('../../src/physics/math').V3;
    return game.grappleHook?.(at) ?? false;
  }, lineTo);
  expect(rigged, 'the line is rigged').toBe(true);
  await until(page, () => !(window as unknown as { simulator: Sim }).simulator.rescues.running, 60, undefined, 1000);
  const best = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.rescues.progress.best.roof);
  expect(best?.medal, 'all four down the line in good time').toBe('gold');

  // The night lifts once it's over.
  await advanceTime(page, 12000);
  const after = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.clock.hour);
  expect(after > 8 && after < 18, `day again (hour ${after.toFixed(1)})`).toBe(true);
});

/** Plays as `hero`, picked from the menu. */
async function playAs(page: Page, hero: string) {
  await page.keyboard.press('Escape');
  await openYou(page);
  await page.locator('#play-as [data-mode="hero"]').click();
  await page.locator(`#hero-list [data-hero="${hero}"]`).click();
  await captureMouse(page, 'Resume');
}

test('Bus on the Brink: E grabs the bumper, and walking back drags the bus onto the road', async ({ page, browserName }) => {
  test.setTimeout(300_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await playAs(page, 'hangreen');
  // Started as Nova would, standing behind its back bumper, facing it.
  await page.evaluate(() => {
    const { game, rescues } = (window as unknown as { simulator: Sim }).simulator;
    rescues.start('bus', game);
    const s = (rescues as unknown as { sites: () => import('../../src/gameplay/rescue-sites').RescueSites }).sites().bus;
    game.placeWalker({ x: s.edge.x - s.out.x * 30, z: s.edge.z - s.out.z * 30, y: s.edge.y + 1, yaw: 0 });
  });
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game, rescues } = (window as unknown as { simulator: Sim }).simulator;
    const scene = rescues.scene as import('../../src/gameplay/rescue-bus').BusScene;
    const s = (rescues as unknown as { sites: () => import('../../src/gameplay/rescue-sites').RescueSites }).sites().bus;
    const b = scene.bumper();
    const at = { x: b.x - s.out.x * 1.3, z: b.z - s.out.z * 1.3 };
    game.placeWalker({ ...at, y: b.y + 0.5, yaw: Math.atan2(-s.out.x, -s.out.z) });
  });
  await advanceTime(page, 300);
  expect(await eLabel(page)).toBe('Grab the bumper');
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  expect(await page.evaluate(() => ((window as unknown as { simulator: Sim }).simulator.rescues.scene as import('../../src/gameplay/rescue-bus').BusScene).held)).toBe(true);
  // Facing the bus, S walks him back from the edge.
  await page.keyboard.down('s');
  await until(page, () => !(window as unknown as { simulator: Sim }).simulator.rescues.running, 40, undefined, 1000);
  await page.keyboard.up('s');
  const best = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.rescues.progress.best.bus);
  expect(best?.medal, 'the kids climbed out').toBeTruthy();
});

test('Lost in the Fog: thick fog comes in on the ridge above Pantoll, and lifts after', async ({ page, browserName }) => {
  test.setTimeout(300_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&time=noon&weather=clear');
  await advanceTime(page, 160);
  await playAs(page, 'eyeblast');
  const clear = await page.evaluate(() => {
    const { game, rescues, app } = (window as unknown as { simulator: Sim & { app: import('playcanvas').AppBase } }).simulator;
    rescues.start('fog', game);
    const s = (rescues as unknown as { sites: () => import('../../src/gameplay/rescue-sites').RescueSites }).sites().fog;
    game.placeWalker({ x: s.landing.x, z: s.landing.z, y: s.landing.y, yaw: 0 });
    return app.scene.fog.end;
  });
  await advanceTime(page, 8000);
  const foggy = await page.evaluate(() => (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator.app.scene.fog.end);
  expect(foggy, `fog closes in (from ${Math.round(clear)} m)`).toBeLessThan(Math.min(250, clear / 2));
  // Ended, it lifts.
  await page.evaluate(() => {
    const { game, rescues } = (window as unknown as { simulator: Sim }).simulator;
    rescues.quit(game);
  });
  await advanceTime(page, 10000);
  const after = await page.evaluate(() => (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator.app.scene.fog.end);
  expect(after).toBeGreaterThan(foggy * 2);
});

test('Lights in the Dark: the night holds, and E by each hiker gives them a flare', async ({ page, browserName }) => {
  test.setTimeout(300_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&time=noon');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await playAs(page, 'billionaire');
  const hikers = await page.evaluate(() => {
    const { game, rescues } = (window as unknown as { simulator: Sim }).simulator;
    rescues.start('lights', game);
    const s = (rescues as unknown as { sites: () => import('../../src/gameplay/rescue-sites').RescueSites }).sites().lights;
    game.placeWalker({ x: s.landing.x, z: s.landing.z, y: s.landing.y, yaw: 0 });
    return s.hikers;
  });
  await until(page, () => (window as unknown as { simulator: Sim }).simulator.rescues.running?.phase === 'scene', 5, undefined, 200);
  await advanceTime(page, 8000);
  const hour = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.clock.hour);
  expect(hour < 5 || hour > 20, `night held (hour ${hour.toFixed(1)})`).toBe(true);
  for (const h of hikers) {
    // On his feet on the ground 5 m from them.
    await page.evaluate((h) => {
      const { game, world } = (window as unknown as { simulator: Sim }).simulator;
      game.placeWalker({ x: h.x + 5, z: h.z, y: world.ground(h.x + 5, h.z, 1e4).y, yaw: Math.PI / 2 });
    }, h);
    await advanceTime(page, 600);
    expect(await eLabel(page)).toBe('Give a flare');
    await page.keyboard.press('e');
    await advanceTime(page, 200);
  }
  await until(page, () => !(window as unknown as { simulator: Sim }).simulator.rescues.running, 5, undefined, 200);
  const best = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.rescues.progress.best.lights);
  expect(best?.medal, 'all three found').toBe('gold');
});

test('the rewards: Chrome and Neon at the Suit Station for gold in all three, and the badge for all eighteen', async ({ page, browserName }) => {
  test.setTimeout(300_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await playAs(page, 'webshot');
  const s = heroHQSuitStation();
  const onPad = async () => {
    await page.evaluate(
      ({ x, z }) => {
        const { game, world } = (window as unknown as { simulator: Sim }).simulator;
        const hq = world.hq!;
        game.placeWalker({ x: hq.x + x, z: hq.z + z, y: hq.plaza, yaw: 0 });
      },
      { x: s.x, z: s.z },
    );
    await advanceTime(page, 300);
    await expect(page.locator('#prompt')).toContainText('E · Suit up');
    await page.keyboard.press('e');
    await expect(page.locator('#creator-suit')).toBeVisible();
  };
  const back = (row: string) => page.locator(`#creator-suit [data-row="${row}"] button`).first();
  const value = (row: string) => page.locator(`#creator-suit [data-row="${row}"] .value`);

  // Not yet earned: the station says how, and one back from Classic is Black.
  await onPad();
  await expect(page.locator('#suit-earn')).toBeVisible();
  await expect(page.locator('#suit-earn')).toContainText('Webshot');
  await back('paint-1').click();
  await expect(value('paint-1')).toHaveText('Black');
  await page.locator('#suit-classic').click();
  await page.locator('#creator-done').click();
  await advanceTime(page, 200);

  // Gold in all three of his: Neon is one back from Classic, then Chrome.
  await page.evaluate(() => {
    const { rescues } = (window as unknown as { simulator: Sim }).simulator;
    for (const id of ['truck', 'crane', 'horses'] as const) rescues.progress.best[id] = { medal: 'gold', time: 30 };
  });
  await onPad();
  await expect(page.locator('#suit-earn')).toBeHidden();
  await back('paint-1').click();
  await expect(value('paint-1')).toHaveText('Neon');
  await back('paint-1').click();
  await expect(value('paint-1')).toHaveText('Chrome');
  await page.locator('#creator-done').click();
  await advanceTime(page, 200);

  // All eighteen: the badge on the You tab.
  await page.keyboard.press('Escape');
  await openYou(page);
  await expect(page.locator('#vindicators-badge')).toBeHidden();
  await captureMouse(page, 'Resume');
  await page.evaluate(() => {
    const { rescues } = (window as unknown as { simulator: Sim }).simulator;
    for (const r of rescues.built) rescues.progress.best[r] ??= { medal: 'bronze', time: 90 };
  });
  await advanceTime(page, 200);
  await page.keyboard.press('Escape');
  await openYou(page);
  await expect(page.locator('#vindicators-badge')).toBeVisible();
});
