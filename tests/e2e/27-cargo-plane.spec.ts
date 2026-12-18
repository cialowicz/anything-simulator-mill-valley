import { expect, test } from '@playwright/test';
import { advanceTime, driveFor, startPlaying, skipDrawing, drawNow } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
  app: import('playcanvas').AppBase;
  audio: { state: { planeLoops: string[] } };
};

test('drive the Maluch into the Hercules (the Cal Fire tanker), fly it, drive out, then jump with the parachute', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  // Your Maluch, 14 m behind the Hercules on the apron, lined up with its lowered ramp.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const plane = game.entry('cargo')!;
    plane.rampDown = true;
    plane.ramp = 1;
    const b = plane.physics.body;
    const back = b.toWorld(b.orientation.unrotate(b.forward).scale(-24));
    const car = game.entry(game.layout.yours)!;
    car.physics.place(world, back.x, back.z, b.yaw);
    game.travel({ x: back.x + 3, z: back.z, yaw: b.yaw });
    Object.assign(game.walker, game.entryPoint(car.id, -1));
    game.interact();
  });
  await advanceTime(page, 200);
  await expect(page.locator('#mode')).toContainText('Maluch');
  // Creep forward up the ramp.
  for (let i = 0; i < 40; i++) {
    await driveFor(page, ['w'], 250);
    await advanceTime(page, 150);
    if ((await page.locator('#mode').textContent())?.includes('Cal Fire tanker')) break;
  }
  await expect(page.locator('#mode')).toHaveText('C-130 Cal Fire tanker');
  await expect(page.locator('#prompt')).toContainText('Loaded the Maluch 126p');
  // Up with the ramp, and into the air (set up directly: a whole flight takes too long here).
  await page.keyboard.press('b');
  await advanceTime(page, 3200);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const p = game.entry('cargo')!.physics as import('../../src/physics/plane').Plane;
    p.body.position = p.body.position.add(p.body.up.scale(300));
    p.body.velocity = p.body.forward.scale(60);
    p.airborne = true;
    p.engine = 0.7;
    p.controls = { ...p.controls, throttle: 0.7 };
    game.center();
  });
  await advanceTime(page, 1500);
  const flying = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    return { aboard: game.entry(game.layout.yours)!.aboard, y: game.entry('cargo')!.physics.body.position.y };
  });
  expect(flying.aboard).toBe('cargo');
  expect(flying.y).toBeGreaterThan(200);
  // Its four turboprops drone with the T56's whine over them (specs/10-sound.md#your-vehicle).
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.audio.state.planeLoops)).toEqual(['turboprop', 'jet']);
  // Back on the ground, stopped: ramp down, and drive out.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const e = game.entry('cargo')!;
    const p = e.physics as import('../../src/physics/plane').Plane;
    p.resetState();
    p.place(world, e.spot.x, e.spot.z, e.spot.yaw);
    p.driven = true;
  });
  await advanceTime(page, 500);
  await page.keyboard.press('b');
  await advanceTime(page, 3200);
  await expect(page.locator('#prompt')).toContainText('E · Drive the Maluch 126p');
  await page.keyboard.press('e');
  await advanceTime(page, 2500);
  await expect(page.locator('#mode')).toContainText('Maluch');

  // Into the Hercules again, 250 m up with the ramp down, and jump.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const e = game.entry('cargo')!;
    const p = e.physics as import('../../src/physics/plane').Plane;
    game.mode = 'cargo';
    p.body.position = p.body.position.add(p.body.up.scale(250));
    p.body.velocity = p.body.forward.scale(60);
    p.airborne = true;
    p.engine = 0.7;
    p.controls = { ...p.controls, throttle: 0.7 };
    e.rampDown = true;
    e.ramp = 1;
    game.center();
  });
  await advanceTime(page, 300);
  await expect(page.locator('#prompt')).toContainText('Jump out the back');
  await page.keyboard.press('e');
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('Free fall');
  await page.keyboard.press('e');
  await advanceTime(page, 1000);
  await expect(page.locator('#mode')).toHaveText('Parachute');
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.app.root.findByName('Parachute')?.enabled)).toBe(true);
  // Settled into a 5 m/s descent; skip ahead to 15 m up, then land on your feet.
  await advanceTime(page, 1500);
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.walker;
    w.y = world.ground(w.x, w.z, 1e4).y + 15;
  });
  for (let i = 0; i < 20; i++) {
    await advanceTime(page, 800);
    if ((await page.locator('#mode').textContent()) === 'On foot') break;
  }
  await expect(page.locator('#mode')).toHaveText('On foot');
  const landed = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    return { knocked: game.knockedOut, health: game.health };
  });
  expect(landed.knocked).toBe(0);
  expect(landed.health).toBeGreaterThan(90);
});

test('parachute onto a downtown roof: you land on top of the building, not inside it', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  // The biggest flat roof near you, under a full canopy 8 m above its middle, gliding slowly.
  const roof = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.walker;
    const flat = world.buildings
      .filter((b) => (b.roof ? b.roof === 'flat' : !['house', 'shed', 'garage', 'houseboat'].includes(b.type)))
      .filter((b) => Math.hypot((b.minX + b.maxX) / 2 - w.x, (b.minZ + b.maxZ) / 2 - w.z) < 400 && b.maxX - b.minX > 30 && b.maxZ - b.minZ > 30)
      .sort((a, b) => (b.maxX - b.minX) * (b.maxZ - b.minZ) - (a.maxX - a.minX) * (a.maxZ - a.minZ))[0];
    const n = flat.ring.length;
    const x = flat.ring.reduce((s, p) => s + p.x, 0) / n,
      z = flat.ring.reduce((s, p) => s + p.z, 0) / n;
    Object.assign(w, { x, z, y: flat.top + 8, vy: -5, airborne: true, fall: { vx: 0, vz: 0, opened: true, open: 1 } });
    return { top: flat.top, x, z };
  });
  await page.keyboard.down('s');
  await advanceTime(page, 3000);
  await page.keyboard.up('s');
  const landed = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.walker;
    return { fall: w.fall ?? null, y: w.y, ground: world.ground(w.x, w.z, 1e4).y, tumble: !!w.tumble };
  });
  expect(landed.fall).toBeNull();
  expect(landed.tumble).toBe(false);
  expect(landed.y).toBeCloseTo(roof.top, 1);
  expect(landed.y).toBeGreaterThan(landed.ground + 3);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('rooftop.png') });
});

test('coming down fast sideways without a canopy tumbles and hurts you, as jumping out of a car does', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 300);
  // Just above the street at Lytton Square, skimming along at 15 m/s with no parachute.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.walker;
    const vx = -Math.sin(w.yaw) * 15,
      vz = -Math.cos(w.yaw) * 15;
    Object.assign(w, { y: w.y + 1.5, vy: -3, airborne: true, fall: { vx, vz, opened: false, open: 0 } });
  });
  await advanceTime(page, 1200);
  const after = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    return { health: game.health, tumbled: game.walker.tumble !== null };
  });
  expect(after.health).toBeLessThan(60);
  expect(after.tumbled).toBe(true);
});
