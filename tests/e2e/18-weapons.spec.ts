import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, standBeforeCar, startPlaying, state } from './controls';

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

  // Stand 10 m down the road from one of the nearest NPC cars, facing it.
  const carId = await standBeforeCar(page);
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
  // The shot, then its bullet clanking off the car (specs/10-sound.md#impacts).
  const heard = await page.evaluate(() => (window as unknown as { simulator: { audio: { state: { recent: string[] } } } }).simulator.audio.state.recent);
  expect(heard.slice(-2)).toEqual(['pistol', 'clank']);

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

test('draw the pistol on the BMX and fire it while pedaling', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const door = game.entryPoint('bmx', -1);
    Object.assign(game.walker, { x: door.x, z: door.z, y: door.y });
  });
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toHaveText('BMX');
  await expect(page.locator('#keys')).toContainText('2 pistol');
  await page.keyboard.press('2');
  await advanceTime(page, 300);
  await expect(page.locator('#ammo')).toHaveText('Pistol · 12 / 12');
  // The rifle needs both hands.
  await page.keyboard.press('4');
  await advanceTime(page, 160);
  await expect(page.locator('#ammo')).toHaveText('Pistol · 12 / 12');
  await page.keyboard.down('w');
  await advanceTime(page, 1000);
  await page.mouse.down();
  await advanceTime(page, 100);
  await page.mouse.up();
  await advanceTime(page, 200);
  await page.keyboard.up('w');
  await expect(page.locator('#ammo')).toHaveText('Pistol · 11 / 12');
  expect((await state(page)).speed).toBeGreaterThan(1);
  // The rider holds it: the right hand on its grip, the barrel pointing the way they look.
  const held = await page.evaluate(() => {
    const { game, walker } = (window as unknown as { simulator: Sim & { walker: import('../../src/engine/actors').WalkerActor } }).simulator;
    const h = walker.held();
    if (!h) return null;
    const d = { x: h.muzzle.x - h.behindMuzzle.x, z: h.muzzle.z - h.behindMuzzle.z };
    const yaw = game.rider!.yaw + game.lookYaw;
    return {
      grip: Math.hypot(h.hands.right.x - h.grips.right.x, h.hands.right.y - h.grips.right.y, h.hands.right.z - h.grips.right.z),
      along: (-d.x * Math.sin(yaw) - d.z * Math.cos(yaw)) / Math.hypot(d.x, d.z),
    };
  });
  expect(held).not.toBeNull();
  expect(held!.grip).toBeLessThan(0.08);
  expect(held!.along).toBeGreaterThan(0.95);
  await page.screenshot({ path: test.info().outputPath('bmx-pistol.png') });
  await page.keyboard.press('0');
  await advanceTime(page, 160);
  await expect(page.locator('#ammo')).toBeHidden();
});
