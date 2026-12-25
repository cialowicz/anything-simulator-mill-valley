import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, look, startPlaying, skipDrawing, drawNow } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = { game: import('../../src/gameplay/simulation').Simulation; audio: { state: { planeLoop: string | null; planeLoops: string[]; lastSample: string | null; turret: number; vulcan: number; burners: { gain: number; roar: number } } } };

test('board a tank at the base, swing its turret with the mouse and fire', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Bolinas Mesa Air Base' }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);
  // Walk up to the first tank's door and climb in.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('base-tank-0', -1));
  });
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('M1 Abrams tank');
  await expect(page.locator('#ammo')).toHaveText('120 mm cannon');
  // Its gas turbine whines, once it has spooled up.
  await advanceTime(page, 1500);
  await expect.poll(() => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.audio.state.planeLoop)).toBe('turbine');
  // The crosshair's line of sight starts behind and above the turret, clear of the tank.
  const sight = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    return { from: game.aimRay!.origin.y, top: game.current!.physics.body.position.y + 1.5 };
  });
  expect(sight.from).toBeGreaterThan(sight.top + 1);
  // Look right: the turret follows, its hydraulics whirring as it swings, then quiet.
  await look(page, 400, 0);
  await advanceTime(page, 300);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.audio.state.turret)).toBeGreaterThan(0);
  await advanceTime(page, 2200);
  const yaw = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.current!.turret?.yaw ?? 0);
  expect(yaw).toBeLessThan(-0.3);
  // Click: a shell flies and the cannon reloads.
  await page.mouse.down();
  await advanceTime(page, 50);
  await page.mouse.up();
  // It fired: the cannon is reloading (the shell itself may already have burst).
  const reload = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.current!.reload ?? 0);
  expect(reload).toBeGreaterThan(3);
  await advanceTime(page, 200);
  await expect(page.locator('#ammo')).toHaveText('120 mm cannon · Reloading…');
  // Heard as a cannon's boom (or, once the shell lands, its burst).
  await expect.poll(() => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.audio.state.lastSample)).toMatch(/^(cannon|shellBoom|boom)$/);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('tank.png') });
});

test('board an Apache on a helipad: the panel shows its chain gun and rockets, and its rotor booms', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Bolinas Mesa Air Base' }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('base-apache-0', -1));
  });
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('AH-64 Apache');
  await expect(page.locator('#ammo')).toHaveText('M230 chain gun · Q rockets');
  // Its rotor booms like a Huey, not the MD 500's JetRanger, once its turbines have spooled up.
  await advanceTime(page, 3500);
  await expect.poll(() => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.audio.state.planeLoop)).toBe('rotor');
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('apache.png') });
});

test('board an F-16 in its shelter: its weapons show, and the Vulcan buzzes while it fires', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Bolinas Mesa Air Base' }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('base-f16-0', -1));
  });
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('F-16 Fighting Falcon');
  await expect(page.locator('#ammo')).toHaveText(/^M61 Vulcan · Q Sidewinder/);
  // Its long list of keys wraps onto a second line rather than running off the screen (finding 2.17).
  await expect(page.locator('#keys')).toContainText('Q missile');
  const keys = (await page.locator('#keys').boundingBox())!;
  const width = page.viewportSize()!.width;
  expect(keys.x).toBeGreaterThanOrEqual(0);
  expect(keys.x + keys.width).toBeLessThanOrEqual(width);
  await page.mouse.down();
  await advanceTime(page, 150);
  const fired = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.audio.state.vulcan);
  await page.mouse.up();
  expect(fired).toBeGreaterThan(0);
  await advanceTime(page, 300);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.audio.state.vulcan)).toBe(0);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('f16.png') });
  // Its jet plays alone over a rumble; a fresh press of W at full throttle lights the afterburner
  // (specs/10-sound.md#your-vehicle).
  const heard = () => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.audio.state);
  // (Once it has spooled up.)
  await advanceTime(page, 3500);
  const idle = await heard();
  expect(idle.planeLoops).toEqual(['jet']);
  expect(idle.burners.roar).toBe(0);
  expect(idle.burners.gain).toBeGreaterThan(0);
  await page.evaluate(() => {
    const p = (window as unknown as { simulator: Sim }).simulator.game.entry('base-f16-0')!.physics as import('../../src/physics/plane').Plane;
    p.engine = 1;
    p.controls = { ...p.controls, throttle: 1 };
  });
  await page.keyboard.press('w');
  await advanceTime(page, 560);
  const full = await heard();
  expect(full.planeLoops).toEqual(['jet']);
  expect(full.burners.roar).toBeGreaterThan(0.5);
});

test('Richardson Bay Airfield has two F-16s, two Apaches and two Humvees: climb into an F-16 there', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Richardson Bay Airfield' }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);
  const count = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const here = game.vehicles.filter((v) => v.id.startsWith('rb-'));
    return ['f16', 'apache', 'humvee'].map((m) => here.filter((v) => v.model === m).length);
  });
  expect(count).toEqual([2, 2, 2]);
  // Look across the apron from above the gate. Read the actual parked vehicles in each row.
  const spacing = await page.evaluate(() => {
    const { game, app } = (window as unknown as { simulator: Sim & { app: import('playcanvas').AppBase } }).simulator;
    const [a, , c, d] = (game.world as import('../../src/world/map').MillValley).airfield.apron;
    const camera = app.root.findByName('Camera') as import('playcanvas').Entity;
    camera.setPosition((c.x + d.x) / 2 + (d.x - a.x) * 0.65, 76, (c.z + d.z) / 2 + (d.z - a.z) * 0.65);
    camera.lookAt((a.x + c.x) / 2, 2.5, (a.z + c.z) / 2);
    app.render();
    const position = (id: string) => {
      const {x, z} = game.entry(id)!.physics.body.position;
      return { id, along: (x - d.x) * (c.x - d.x) + (z - d.z) * (c.z - d.z),
        depth: ((x - a.x) * (d.x - a.x) + (z - a.z) * (d.z - a.z)) / Math.hypot(d.x - a.x, d.z - a.z) };
    };
    const row = (ids: string[]) => ids.map(position).sort((l, r) => l.along - r.along);
    return { front: row(['plane', 'jet', 'jet-2', 'rb-f16-0', 'rb-f16-1']), rear: row(['gyro', 'heli', 'rb-apache-0', 'rb-apache-1']) };
  });
  expect(spacing.front.map(p => p.id)).toEqual(['rb-f16-0', 'rb-f16-1', 'jet', 'jet-2', 'plane']);
  expect(spacing.rear.map(p => p.id)).toEqual(['rb-apache-0', 'rb-apache-1', 'heli', 'gyro']);
  for (const p of spacing.front) expect(p.depth).toBeCloseTo(27, 0);
  for (const p of spacing.rear) expect(p.depth).toBeCloseTo(50, 0);
  await page.screenshot({ path: test.info().outputPath('apron.png') });
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('rb-f16-0', -1));
  });
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#ammo')).toContainText('M61 Vulcan');
  // A Sidewinder leaves smoke that hangs in the air after it bursts (specs/39-military-vehicles.md#seeing-the-missiles).
  const missile = () =>
    page.evaluate(() => {
      const { game, effects } = (window as unknown as { simulator: Sim & { effects: import('../../src/engine/effects').Effects } }).simulator;
      return { flying: game.rockets.length, smoke: effects.missiles.smoke.list.map((t) => ({ flying: t.flying, points: t.points.length })) };
    });
  await page.keyboard.press('q');
  await advanceTime(page, 300);
  expect(await missile()).toMatchObject({ flying: 1, smoke: [{ flying: true }] });
  for (let i = 0; i < 50 && (await missile()).flying; i++) await advanceTime(page, 250);
  await advanceTime(page, 100);
  const after = await missile();
  expect(after.flying).toBe(0);
  expect(after.smoke).toHaveLength(1);
  expect(after.smoke[0].flying).toBe(false);
  expect(after.smoke[0].points).toBeGreaterThan(5);
  await advanceTime(page, 4500);
  expect((await missile()).smoke).toHaveLength(0);
});

test('the Iskra at Richardson Bay fires its nose cannon and its rockets', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('jet', -1));
  });
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('TS-11 Iskra');
  await expect(page.locator('#ammo')).toHaveText('NR-23 cannon · Q rockets');
  await expect(page.locator('#keys')).toContainText('Click cannon · Q rockets');
  await page.mouse.down();
  await advanceTime(page, 200);
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.audio.state.lastSample)).toMatch(/^(chaingun|boom)$/);
  // Let go, it stops.
  await advanceTime(page, 300);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.entry('jet')!.reload ?? 0)).toBe(0);
  await page.keyboard.press('q');
  await advanceTime(page, 100);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.rockets.filter((r) => !r.missile).length)).toBe(1);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('iskra.png') });
});

test('board the AC-130 on the base apron, take it up, fire the howitzer flying it, then from the gunner’s seat out the left side', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Bolinas Mesa Air Base' }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('base-spooky', -1));
  });
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('AC-130 Spooky');
  await expect(page.locator('#ammo')).toHaveText('105 mm howitzer');
  // On the ground, K does nothing.
  await page.keyboard.press('k');
  await advanceTime(page, 100);
  await expect(page.locator('#prompt')).toHaveText('Take off first');
  // Up at 1200 m, flying at 90 m/s.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const b = game.plane!.body;
    b.position = b.position.addScaled(b.up, 1200);
    b.velocity = b.forward.scale(90);
    b.wake();
  });
  await advanceTime(page, 500);
  const gunner = () =>
    page.evaluate(() => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      return { gunner: game.gunner, shells: game.rockets.filter((r) => r.shell).length, outOfReach: game.gunOutOfReach };
    });
  // Flying it, a click fires too; looking ahead, the gun can't reach the crosshair (a red X).
  await expect(page.locator('#keys')).toContainText('Click howitzer');
  expect((await gunner()).outOfReach).toBe(true);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('out-of-reach.png') });
  await page.mouse.down();
  await advanceTime(page, 150);
  await page.mouse.up();
  expect((await gunner()).shells).toBe(1);
  await page.keyboard.press('k');
  await advanceTime(page, 300);
  await expect(page.locator('#keys')).toContainText('Mouse aims the howitzer');
  expect((await gunner()).gunner).toBe(true);
  // Let the gun swing round to the crosshair (and reload), then fire.
  await advanceTime(page, 3000);
  expect((await gunner()).outOfReach).toBe(false);
  const before = (await gunner()).shells;
  await page.mouse.down();
  await advanceTime(page, 150);
  await page.mouse.up();
  expect((await gunner()).shells).toBe(before + 1);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('gunner.png') });
  await page.keyboard.press('k');
  await advanceTime(page, 200);
  expect((await gunner()).gunner).toBe(false);
});

test('drive a tank over a Humvee at the base: it goes flat, and the tank keeps going', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Bolinas Mesa Air Base' }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('base-tank-0', -1));
  });
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('M1 Abrams tank');
  // A Humvee 12 m in front of it, crosswise.
  const start = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const tb = game.current!.physics.body;
    const hb = game.entry('base-humvee-0')!.physics.body;
    const at = tb.position.addScaled(tb.forward, 12);
    hb.position = hb.position.addScaled(hb.position.sub(at), -1);
    hb.wake();
    return { x: tb.position.x, z: tb.position.z };
  });
  await advanceTime(page, 300);
  await page.keyboard.down('w');
  await advanceTime(page, 5000);
  await page.keyboard.up('w');
  const after = await page.evaluate((start) => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const tb = game.current!.physics.body;
    const h = game.entry('base-humvee-0')!;
    return { moved: Math.hypot(tb.position.x - start.x, tb.position.z - start.z), crushed: h.crushed, condition: h.condition, burning: h.burning };
  }, start);
  expect(after.crushed).toBe(true);
  expect(after.condition).toBe(0);
  expect(after.burning).toBeUndefined();
  // On past where the Humvee stood.
  expect(after.moved).toBeGreaterThan(16);
  // Out of the tank, looking back at what's left of it.
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const h = game.entry('base-humvee-0')!.physics.body.position;
    const w = game.walker;
    Object.assign(w, { x: h.x + 7, z: h.z + 7, yaw: Math.atan2(7, 7) });
    game.lookYaw = 0;
    game.lookPitch = -0.15;
  });
  await advanceTime(page, 500);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('crushed-humvee.png') });
});
