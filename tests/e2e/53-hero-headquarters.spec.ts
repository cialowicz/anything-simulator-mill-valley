// Hero Headquarters (specs/53-hero-headquarters.md): fast-travel there, drive into the garage
// under the lobby, get out and climb the stair into the lobby, walk to the elevator, and drive out
// again, through the keyboard.
import { expect, test, type Page } from '@playwright/test';
import { advanceTime, captureMouse, driveFor, jumpTo, skipDrawing, startPlaying, until } from './controls';
import { heroHQLiftDoor } from '../../src/world/hero-hq-site';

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
  await jumpTo(page, 'Hero Headquarters');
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
