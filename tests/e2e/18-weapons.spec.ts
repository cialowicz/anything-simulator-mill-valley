import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, startPlaying } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  traffic: import('../../src/gameplay/traffic').Traffic;
  world: import('../../src/world/map').MillValley;
};

test('fire the pistol at a car, then knock someone over with the bat', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await page.keyboard.press('2');
  await advanceTime(page, 160);
  await expect(page.locator('#ammo')).toHaveText('Pistol · 12 / 12');

  // Stand 10 m down the road from one of the nearest NPC cars, facing it: the first one with
  // 10 m of its street ahead of it, where you can stand (not pushed out of a wall or a tree).
  const candidates = await page.evaluate(() => {
    const { game, traffic } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.walker;
    // Not a motorcycle (its rider would take the shot), nor a long bus.
    return [...traffic.cars]
      .filter((c) => c.width > 1.2 && c.length < 6 && !c.turn && c.s + 12 < c.edge.length)
      .sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z))
      .slice(0, 10)
      .map((c) => c.id);
  });
  const face = (id: number) =>
    page.evaluate((id) => {
      const { game, traffic, world } = (window as unknown as { simulator: Sim }).simulator;
      const w = game.walker;
      const car = traffic.cars.find((c) => c.id === id)!;
      const p = traffic.pointAt(car.edge, car.forward, car.s + 10, car.lane);
      const y = world.ground(p.x, p.z, car.y + 3).y;
      Object.assign(w, { x: p.x, z: p.z, y, yaw: Math.atan2(-(car.x - p.x), -(car.z - p.z)), vy: 0, speed: 0, tumble: null, getUp: 1 });
      game.lookPitch = Math.atan2(car.y + 0.7 - (y + 1.5), Math.hypot(car.x - p.x, car.z - p.z));
      return { x: p.x, z: p.z };
    }, id);
  let carId = -1;
  for (const id of candidates) {
    // It stops, and the other cars around go elsewhere in town (on the next step), so none
    // drives into you standing in the road or stands in the way.
    await page.evaluate((id) => {
      const { traffic } = (window as unknown as { simulator: Sim }).simulator;
      const car = traffic.cars.find((c) => c.id === id)!;
      Object.assign(car, { stunned: 1e9, speed: 0 });
      for (const c of traffic.cars) if (c !== car && Math.hypot(c.x - car.x, c.z - car.z) < 50) c.stranded = true;
    }, id);
    await advanceTime(page, 50);
    const at = await face(id);
    await advanceTime(page, 150);
    const moved = await page.evaluate((at) => {
      const w = (window as unknown as { simulator: Sim }).simulator.game.walker;
      return Math.hypot(w.x - at.x, w.z - at.z);
    }, at);
    if (moved < 0.3) {
      await face(id);
      carId = id;
      break;
    }
  }
  expect(carId).toBeGreaterThanOrEqual(0);
  // Tougher cars (an SUV, say) start with more than 100.
  const before = await page.evaluate((id) => (window as unknown as { simulator: Sim }).simulator.traffic.cars.find((c) => c.id === id)!.health, carId);
  await advanceTime(page, 300);
  await page.mouse.down();
  await advanceTime(page, 100);
  await page.mouse.up();
  await advanceTime(page, 200);
  await expect(page.locator('#ammo')).toHaveText('Pistol · 11 / 12');
  const health = await page.evaluate((id) => (window as unknown as { simulator: Sim }).simulator.traffic.cars.find((c) => c.id === id)!.health, carId);
  expect(health).toBeLessThan(before);

  // Bat: someone right in front of you goes down.
  await page.keyboard.press('1');
  await advanceTime(page, 160);
  await expect(page.locator('#ammo')).toHaveText('Bat');
  const personId = await page.evaluate(() => {
    const { game, traffic } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.walker;
    const p = [...traffic.people].filter((q) => !q.cycle).sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z))[0];
    p.pace = 0.0001;
    // Going nowhere: not off somewhere, nor across the street.
    Object.assign(p, { dest: null, crossing: false, baseSide: p.side });
    // The cars around go elsewhere in town, so nothing drives through or stands in the scene (a long bus would).
    for (const c of (traffic as unknown as { cars: { x: number; z: number; stranded: boolean }[] }).cars) if (Math.hypot(c.x - p.x, c.z - p.z) < 40) c.stranded = true;
    const yaw = p.yaw;
    Object.assign(w, { x: p.x + Math.sin(yaw) * 1.3, z: p.z + Math.cos(yaw) * 1.3, y: p.y, yaw });
    return p.id;
  });
  await page.mouse.down();
  await advanceTime(page, 100);
  await page.mouse.up();
  await advanceTime(page, 200);
  const down = await page.evaluate((id) => (window as unknown as { simulator: Sim }).simulator.traffic.people.find((p) => p.id === id)!.down, personId);
  expect(down).toBeGreaterThan(0);
});

test('fire the RPG: a rocket flies, it reloads, and it bursts', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await page.keyboard.press('5');
  await advanceTime(page, 160);
  await expect(page.locator('#ammo')).toHaveText('RPG · 1 / 1');
  // Aim a little down the road, so the rocket lands in sight.
  await page.evaluate(() => {
    (window as unknown as { simulator: Sim }).simulator.game.lookPitch = -0.08;
  });
  await advanceTime(page, 300);
  await page.screenshot({ path: test.info().outputPath('rpg-held.png') });
  await page.mouse.down();
  await advanceTime(page, 50);
  await page.mouse.up();
  const flying = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.rockets.length);
  expect(flying).toBe(1);
  await expect(page.locator('#ammo')).toContainText('Reloading');
  await advanceTime(page, 1500);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.rockets.length)).toBe(0);
  await advanceTime(page, 1500);
  await expect(page.locator('#ammo')).toHaveText('RPG · 1 / 1');
});

test('punch someone with no weapon, and look through the binoculars', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await expect(page.locator('#keys')).toContainText('Click punch');
  // Fists: someone right in front of you goes down.
  const personId = await page.evaluate(() => {
    const { game, traffic } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.walker;
    const p = [...traffic.people].filter((q) => !q.cycle).sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z))[0];
    p.pace = 0.0001;
    // Going nowhere: not off somewhere, nor across the street.
    Object.assign(p, { dest: null, crossing: false, baseSide: p.side });
    // The cars around go elsewhere in town, so nothing drives through or stands in the scene (a long bus would).
    for (const c of (traffic as unknown as { cars: { x: number; z: number; stranded: boolean }[] }).cars) if (Math.hypot(c.x - p.x, c.z - p.z) < 40) c.stranded = true;
    const yaw = p.yaw;
    Object.assign(w, { x: p.x + Math.sin(yaw) * 0.9, z: p.z + Math.cos(yaw) * 0.9, y: p.y, yaw });
    return p.id;
  });
  await page.mouse.down();
  await advanceTime(page, 100);
  await page.mouse.up();
  await advanceTime(page, 200);
  const down = await page.evaluate((id) => (window as unknown as { simulator: Sim }).simulator.traffic.people.find((p) => p.id === id)!.down, personId);
  expect(down).toBeGreaterThan(0);

  // Binoculars: B raises them (a narrow view and their frame), B again lowers them.
  const fov = () =>
    page.evaluate(() => {
      const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
      return (app.root.findByName('Camera') as import('playcanvas').Entity).camera!.fov;
    });
  await page.keyboard.press('b');
  await advanceTime(page, 100);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.binoculars)).toBe(6);
  expect(await fov()).toBeCloseTo(10, 0);
  await expect(page.locator('#keys')).toContainText('Wheel zoom');
  await page.keyboard.press('b');
  await advanceTime(page, 100);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.binoculars)).toBe(0);
  expect(await fov()).toBeCloseTo(60, 0);
  // Pausing with them up lowers them, so their frame never covers the menu.
  await page.keyboard.press('b');
  await advanceTime(page, 100);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.binoculars)).toBe(6);
  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeVisible();
  await advanceTime(page, 100);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.binoculars)).toBe(0);
  expect(await fov()).toBeCloseTo(60, 0);
  await captureMouse(page, 'Resume');
  await advanceTime(page, 100);
  expect(await fov()).toBeCloseTo(60, 0);
});
