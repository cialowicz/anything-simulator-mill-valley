// Hero Headquarters (specs/53-hero-headquarters.md): fast-travel there, drive into the garage
// under the lobby, get out and climb the stair into the lobby, walk to the elevator, and drive out
// again, through the keyboard; and ride the elevator up to the observation deck, down the side stair
// to an F-16 and back.
import { expect, test, type Page } from '@playwright/test';
import { advanceTime, captureMouse, driveFor, jumpTo, skipDrawing, startPlaying, until } from './controls';
import { heroHQLaunchSpot, heroHQLiftDoor, heroHQRules, toSite } from '../../src/world/hero-hq-site';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
};

/** Where you are on the site: the axis's frame (x east, z south), height above the entry plaza. */
async function onSite(page: Page) {
  return page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const a = game.active;
    const hq = world.hq!;
    return { x: a.x - hq.x, y: a.y - hq.plaza, z: a.z - hq.z, mode: game.mode };
  });
}

test('drive into the garage, climb into the lobby, walk to the elevator and drive out', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Vindicators Viewtower');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 240);
  // On the forecourt, level with the road, short of the entry steps.
  const arrived = await onSite(page);
  expect(arrived.x).toBeGreaterThan(-80);
  expect(arrived.x).toBeLessThan(-66);
  expect(arrived.y).toBeCloseTo(-4.4, 0);

  // Into the car waiting beside you, lined up with the garage door, and in.
  const car = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const hq = world.hq!;
    const w = game.walker;
    const near = game.vehicles
      .filter((e) => e.spec.kind === 'car' && !e.spec.bike)
      .sort((a, b) => Math.hypot(a.physics.body.position.x - w.x, a.physics.body.position.z - w.z) - Math.hypot(b.physics.body.position.x - w.x, b.physics.body.position.z - w.z))[0];
    near.physics.place(world, hq.x - 72, hq.z + 7.5, -Math.PI / 2, hq.plaza - 4.4 + 1.5);
    Object.assign(w, game.entryPoint(near.id, -1));
    return near.id;
  });
  await advanceTime(page, 100);
  await page.keyboard.press('e');
  await advanceTime(page, 600);
  expect((await onSite(page)).mode).toBe(car);
  await driveFor(page, ['w'], 3500);
  await driveFor(page, ['s'], 2500);
  await advanceTime(page, 1500);
  const parked = await onSite(page);
  expect(parked.x, 'well inside the garage').toBeGreaterThan(-45);
  expect(parked.y).toBeLessThan(-2.5);

  // Out, to the stair's foot, up into the lobby and over to the elevator.
  await page.keyboard.press('e');
  if (await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.confirmingExit)) await page.keyboard.press('e');
  await advanceTime(page, 1200);
  expect((await onSite(page)).mode).toBe('foot');
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const hq = world.hq!;
    Object.assign(game.walker, { x: hq.x - 52.5, z: hq.z + 0.1, y: hq.plaza - 4.4, yaw: -Math.PI / 2 });
  });
  await driveFor(page, ['w'], 7000);
  const upstairs = await onSite(page);
  expect(upstairs.x).toBeGreaterThan(-42);
  expect(upstairs.y).toBeCloseTo(0, 1);
  // Toward the elevator's doors.
  // Round the Mt. Tam model to the elevator's doors.
  const lift = heroHQLiftDoor().stand;
  for (const to of [{ x: -33, z: -3 }, { x: -31, z: 6 }, lift]) {
    const toward = await page.evaluate((to) => {
      const { game, world } = (window as unknown as { simulator: Sim }).simulator;
      const hq = world.hq!;
      const w = game.walker;
      const p = { x: hq.x + to.x, z: hq.z + to.z };
      w.yaw = Math.atan2(-(p.x - w.x), -(p.z - w.z));
      return Math.hypot(p.x - w.x, p.z - w.z);
    }, to);
    // Walking until within a meter of it.
    await page.keyboard.down('w');
    await until(
      page,
      ({ to, toward }) => {
        const { game, world } = (window as unknown as { simulator: Sim }).simulator;
        const w = game.walker;
        return toward < 1 || Math.hypot(world.hq!.x + to.x - w.x, world.hq!.z + to.z - w.z) < 1;
      },
      20,
      { to, toward },
      100,
    );
    await page.keyboard.up('w');
  }
  await advanceTime(page, 300);
  const atLift = await onSite(page);
  expect(Math.hypot(atLift.x - lift.x, atLift.z - lift.z), 'by the elevator doors').toBeLessThan(2.5);
  expect(atLift.y).toBeCloseTo(0, 1);

  // Back down, into the car and out of the garage onto the forecourt.
  await page.evaluate((id) => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint(id, -1));
  }, car);
  await advanceTime(page, 100);
  await page.keyboard.press('e');
  await advanceTime(page, 600);
  expect((await onSite(page)).mode).toBe(car);
  await driveFor(page, ['s'], 4500);
  await advanceTime(page, 1500);
  const out = await onSite(page);
  expect(out.x, 'out on the forecourt').toBeLessThan(-55);
  expect(out.y).toBeCloseTo(-4.4, 0);
});

test('a hatchback caught on the garage stair stays below the lobby under power', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const hq = world.hq!;
    const x = hq.x - 48.5, z = hq.z - 0.75, yaw = -Math.PI / 2;
    game.parkExtra({ id: 'garage-hatch', model: 'hatchback', x, z, yaw });
    game.enterVehicle('garage-hatch');
    game.car!.place(world, x, z, yaw, hq.plaza - 4.4 + 1.5);
    game.car!.body.wake();
  });
  await page.keyboard.down('w');
  for (let i = 0; i < 12; i++) {
    await advanceTime(page, 250);
    const car = await onSite(page);
    expect(car.mode).toBe('garage-hatch');
    expect(car.y).toBeLessThan(0);
  }
  await page.keyboard.up('w');
});

test('ride the elevator to the observation deck, go down to an F-16 and board it, and ride back down', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Vindicators Viewtower');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 240);

  // At the lobby's elevator doors, E opens the floor panel and 3 rides to the deck.
  const lift = heroHQLiftDoor();
  await page.evaluate((stand) => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const hq = world.hq!;
    Object.assign(game.walker, { x: hq.x + stand.x, z: hq.z + stand.z, y: hq.plaza });
  }, lift.stand);
  await advanceTime(page, 200);
  await expect(page.locator('#prompt')).toContainText('E · Elevator');
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  await expect(page.locator('#lift-panel')).toBeVisible();
  await expect(page.locator('#lift-panel button[data-stop="0"]')).toBeDisabled();
  await page.keyboard.press('3');
  await advanceTime(page, 5000);
  await expect(page.locator('#lift-panel')).toBeHidden();
  const riding = await onSite(page);
  expect(riding.y, 'partway up the tube').toBeGreaterThan(50);
  expect(riding.y).toBeLessThan(454);
  await advanceTime(page, 7500);
  const top = await onSite(page);
  expect(top.y, 'in the vestibule, level with the lounge').toBeCloseTo(454, 1);
  expect(Math.hypot(top.x - lift.stand.x, top.z - lift.stand.z)).toBeLessThan(0.5);
  await expect(page.locator('#prompt')).toContainText('E · Elevator');

  // Down the south-west stair onto the apron, by an F-16's cockpit, and in.
  const route = [
    [-26.5, -4.75],
    [-21, -4.75],
    [-19.2, -8],
    [-19.2, -12],
    [-19.2, -20],
    [-21.2, -20],
    [-21.2, -12],
    [-19.2, -12],
    [-19.2, -20],
    [-21.2, -20],
    [-21.2, -12],
    [-24, -12],
  ].map(([x, z]) => toSite([x, 0, z]));
  for (const [x, , z] of route) {
    await page.evaluate(
      ({ x, z }) => {
        const { game, world } = (window as unknown as { simulator: Sim }).simulator;
        const w = game.walker;
        w.yaw = Math.atan2(-(world.hq!.x + x - w.x), -(world.hq!.z + z - w.z));
      },
      { x, z },
    );
    await page.keyboard.down('w');
    await until(
      page,
      ({ x, z }) => {
        const { game, world } = (window as unknown as { simulator: Sim }).simulator;
        const w = game.walker;
        const dx = world.hq!.x + x - w.x,
          dz = world.hq!.z + z - w.z;
        w.yaw = Math.atan2(-dx, -dz);
        return Math.hypot(dx, dz) < 0.5;
      },
      20,
      { x, z },
      50,
    );
    await page.keyboard.up('w');
  }
  await advanceTime(page, 300);
  const apron = await onSite(page);
  expect(apron.y, 'on the aircraft level').toBeCloseTo(440, 1);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('hq-f16-1', -1));
  });
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 1500);
  expect((await onSite(page)).mode).toBe('hq-f16-1');

  // Out again, back up to the vestibule, and down to the lobby.
  await page.keyboard.press('e');
  await advanceTime(page, 1500);
  expect((await onSite(page)).mode).toBe('foot');
  await page.evaluate((stand) => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const hq = world.hq!;
    Object.assign(game.walker, { x: hq.x + stand.x, z: hq.z + stand.z, y: hq.plaza + 454 });
  }, lift.stand);
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  await page.keyboard.press('1');
  await advanceTime(page, 12500);
  const lobby = await onSite(page);
  expect(lobby.y).toBeCloseTo(0, 1);
  expect(Math.hypot(lobby.x - lift.stand.x, lobby.z - lift.stand.z)).toBeLessThan(0.5);
});

test('ride to the launch platform, launch as a human, and come down on the meadow a mile out', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Vindicators Viewtower');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 240);

  // The panel's middle stop, picked with a tap on its button.
  const lift = heroHQLiftDoor();
  await page.evaluate((stand) => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const hq = world.hq!;
    Object.assign(game.walker, { x: hq.x + stand.x, z: hq.z + stand.z, y: hq.plaza });
  }, lift.stand);
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  await page.locator('#lift-panel button[data-stop="1"]').dispatchEvent('pointerdown');
  await advanceTime(page, 12000);
  const off = await onSite(page);
  const walkway = heroHQLiftDoor(1.5, 1);
  expect(off.y, 'out on the launch platform’s walkway').toBeCloseTo(355.6, 1);
  expect(Math.hypot(off.x - walkway.stand.x, off.z - walkway.stand.z)).toBeLessThan(0.5);

  // Along the walkway to the spot.
  const spot = heroHQLaunchSpot();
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
    20,
    { x: spot.x, z: spot.z },
    50,
  );
  await page.keyboard.up('w');
  await advanceTime(page, 200);
  await expect(page.locator('#prompt')).toContainText('E · Launch');
  await page.keyboard.press('e');
  await advanceTime(page, 3000);
  const flying = await onSite(page);
  expect(flying.y, 'up and away').toBeGreaterThan(380);

  // Hands off: the canopy opens by itself and flies down to the meadow.
  await until(
    page,
    () => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      const w = game.walker;
      return !w.airborne && !w.fall && !w.launch;
    },
    150,
    {},
    1000,
  );
  const down = await onSite(page);
  const [mx, mz] = heroHQRules.launchArc.meadow;
  expect(Math.hypot(down.x - mx, down.z - mz), 'on the meadow').toBeLessThan(heroHQRules.launchArc.meadowRadius);
  expect(Math.hypot(down.x - spot.x, down.z - spot.z), 'about a mile out').toBeGreaterThan(1450);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.health)).toBe(100);
});
