import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, driveFor, look, startPlaying, state, openSettings, jumpTo, skipDrawing } from './controls';
import { aimSpeed } from '../../src/gameplay/simulation';

test.use({ deviceScaleFactor: 0.5 });

type Sim = import('../../src/gameplay/simulation').Simulation;
const sim = (page: import('@playwright/test').Page) =>
  page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: Sim } }).simulator;
    const b = game.entry(game.mode)!.physics.body;
    return { yokeRoll: game.yokeRoll, yokePitch: game.yokePitch, trim: game.trim, bank: Math.atan2(-b.right.y, b.up.y), yoking: game.yoking };
  });

/** In the pause menu: picks how the airplanes fly in Settings. */
async function chooseFlying(page: import('@playwright/test').Page, mode: 'Arcade' | 'Pro' | 'Mouse aim') {
  await openSettings(page);
  await page.getByLabel('Airplanes').selectOption({ label: mode });
}

/**
 * Steers toward `heading` for `ms` with D or A (the nose wheel, and the rudder), as a pilot
 * holds the centerline: easing off as the nose swings in, since a turning airplane keeps
 * turning for a while after the nose wheel straightens. Returns how far off the heading it is.
 */
async function steerToward(page: import('@playwright/test').Page, heading: number, ms: number) {
  const off = (yaw: number) => Math.atan2(Math.sin(heading - yaw), Math.cos(heading - yaw));
  const before = (await state(page)).yaw;
  await advanceTime(page, 50);
  const now = (await state(page)).yaw;
  const rate = Math.atan2(Math.sin(now - before), Math.cos(now - before)) / 0.05;
  // Where the nose will be in a second if nothing changes.
  const ahead = off(now) - rate;
  const key = ahead < -0.02 ? 'd' : ahead > 0.02 ? 'a' : null;
  if (key) await page.keyboard.down(key);
  await advanceTime(page, ms);
  if (key) await page.keyboard.up(key);
  return off((await state(page)).yaw);
}

// Cross the parallel taxiway and allow about 40 m for the turn onto runway 31.
async function taxiOut(page: import('@playwright/test').Page) {
  const start = await state(page);
  await driveFor(page, ['w'], 500);
  for (let i = 0; i < 150; i++) {
    await advanceTime(page, 200);
    const at = await state(page);
    if (Math.hypot(at.x - start.x, at.z - start.z) >= 77) return;
  }
  throw new Error('The Iskra failed to reach the turn onto runway 31');
}

// The stand is 117 m from the centerline, facing it. The runway is 30 m wide.
async function onRunway(page: import('@playwright/test').Page, parked: Awaited<ReturnType<typeof state>>) {
  const here = await state(page);
  const offset = 117 + (here.x - parked.x) * Math.sin(parked.yaw) + (here.z - parked.z) * Math.cos(parked.yaw);
  expect(Math.abs(offset)).toBeLessThan(15);
}

test('taxi the Iskra onto the runway, take off with the mouse, turn, then reset', async ({ page, browserName }) => {
  // The A-37B took 3.0–3.6 min of 4 here; the Iskra, slower round onto the runway on its long
  // wheelbase, takes up to 4.2.
  test.setTimeout(300_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await chooseFlying(page, 'Mouse aim');
  await jumpTo(page, 'Richardson Bay Airfield');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 240);
  await expect(page.locator('#prompt')).toContainText('TS-11 Iskra');
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toHaveText('TS-11 Iskra');
  await expect(page.locator('#objective')).toContainText('take off');
  // The jet faces the runway. Aim a quarter turn right, along runway 31, and taxi onto it.
  const parked = await state(page);
  await taxiOut(page);
  await look(page, Math.PI / 2 / aimSpeed, 0);
  for (let i = 0; i < 40; i++) {
    await advanceTime(page, 400);
    const s = await state(page);
    const turned = Math.atan2(Math.sin(s.yaw - parked.yaw), Math.cos(s.yaw - parked.yaw));
    if (turned < -1.4) break;
  }
  await onRunway(page, parked);
  // Full power, and pull the mouse back (down) to raise the aim 10°, like a yoke.
  await look(page, 0, (10 * Math.PI) / 180 / aimSpeed);
  await driveFor(page, ['w'], 2000);
  for (let i = 0; i < 60; i++) {
    await advanceTime(page, 500);
    if ((await page.locator('#activity').textContent()) === 'Flying') break;
  }
  await expect(page.locator('#activity')).toHaveText('Flying');
  // In the air the story's objective takes the panel back from the take-off hints (specs/05-flight.md#the-hud-in-the-air).
  await expect(page.locator('#objective')).toContainText('Talk to Mayor Rosa');
  await advanceTime(page, 6000);
  const climbing = await state(page);
  expect(climbing.y).toBeGreaterThan(40);
  // Aim left and a little down: the airplane banks (at most 45°) and turns.
  await look(page, -1 / aimSpeed, -0.1 / aimSpeed);
  await advanceTime(page, 10_000);
  const turned = await state(page);
  expect(Math.cos(turned.yaw - climbing.yaw)).toBeLessThan(0.7);
  // Hold D: the rudder swings the nose right.
  const before = await state(page);
  await driveFor(page, ['d'], 3000);
  const after = await state(page);
  expect(Math.atan2(Math.sin(after.yaw - before.yaw), Math.cos(after.yaw - before.yaw))).toBeLessThan(-0.25);
  // Let go: the wings stay near level, with no rocking from side to side.
  let bank = 0;
  for (let i = 0; i < 12; i++) {
    await advanceTime(page, 500);
    bank = Math.max(
      bank,
      await page.evaluate(() => {
        const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
        return Math.abs(Math.asin(game.entry(game.mode)!.physics.body.right.y));
      }),
    );
  }
  expect(bank).toBeLessThan((15 * Math.PI) / 180);
  await expect(page.locator('#overlay')).toBeVisible();
  await page.keyboard.press('Backspace');
  await advanceTime(page, 300);
  await expect(page.locator('#objective')).toContainText('take off');
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toHaveText('On foot');
});

test('yoke: taxi the Iskra onto the runway with the rudder, pull back to take off, bank with the mouse and trim', async ({ page, browserName }) => {
  // The A-37B took 3.0–3.6 min of 4 here; the Iskra, slower round onto the runway on its long
  // wheelbase, takes up to 4.2.
  test.setTimeout(300_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&flight=pro');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Richardson Bay Airfield');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 240);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toHaveText('TS-11 Iskra');
  await expect(page.locator('#keys')).toContainText('Mouse yoke');
  await expect(page.locator('#objective')).toContainText('Pull the mouse back to take off');
  expect((await sim(page)).yoking).toBe(true);
  // Steer a quarter turn right onto runway 31 with the nose wheel (D), and line up on it.
  const parked = await state(page);
  const runway = parked.yaw - Math.PI / 2;
  await taxiOut(page);
  let lined = 0;
  for (let i = 0; i < 80 && lined < 4; i++) lined = Math.abs(await steerToward(page, runway, 250)) < 0.03 ? lined + 1 : 0;
  expect(lined).toBe(4);
  await onRunway(page, parked);
  // Full power, and pull the yoke halfway back (the mouse down), keeping to the centerline.
  await look(page, 0, 175);
  expect((await sim(page)).yokePitch).toBeCloseTo(0.5, 2);
  await page.keyboard.down('w');
  for (let i = 0; i < 8; i++) await steerToward(page, runway, 250);
  await page.keyboard.up('w');
  for (let i = 0; i < 120; i++) {
    await steerToward(page, runway, 250);
    if ((await page.locator('#activity').textContent()) === 'Flying') break;
  }
  await expect(page.locator('#activity')).toHaveText('Flying');
  // The 19 kN trainer, gear still down, reaches about 29 m after four seconds.
  await advanceTime(page, 5000);
  const climbing = await state(page);
  expect(climbing.y).toBeGreaterThan(30);
  // Ease the pull, then roll right with the mouse and back to neutral: the bank stays.
  await look(page, 0, -120);
  await look(page, 70, 0);
  await advanceTime(page, 1000);
  await look(page, -70, 0);
  expect((await sim(page)).yokeRoll).toBeCloseTo(0, 6);
  await advanceTime(page, 2000);
  expect((await sim(page)).bank).toBeGreaterThan((15 * Math.PI) / 180);
  // Trim nose up with the wheel (toward you) and ], down with [.
  await page.mouse.wheel(0, 100);
  await page.keyboard.press(']');
  await advanceTime(page, 100);
  expect((await sim(page)).trim).toBeCloseTo(0.04, 6);
  await page.keyboard.press('[');
  await advanceTime(page, 100);
  expect((await sim(page)).trim).toBeCloseTo(0.02, 6);
  // C centers the yoke.
  await look(page, 50, 50);
  await page.keyboard.press('c');
  await advanceTime(page, 100);
  expect((await sim(page)).yokeRoll).toBe(0);
  expect(await page.locator('#objective').textContent()).not.toContain('Crash');
});

test('Iskra: pulling the throttle to idle in a climb trades indicated speed for height', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&flight=aim');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: Sim } }).simulator;
    game.startFlight('jet', { x: 0, z: 0, y: 1500, yaw: 0, speed: 90, throttle: 1 });
    const p = game.plane!;
    p.gear = 0;
    p.gearDown = false;
  });
  await advanceTime(page, 320);
  await expect(page.locator('#mode')).toHaveText('TS-11 Iskra');
  await look(page, 0, (5 * Math.PI) / 180 / aimSpeed);
  await advanceTime(page, 5000);
  const instruments = async () => {
    const speed = parseInt(await page.locator('#speed').innerText(), 10);
    const feet = parseInt((await page.locator('#details').innerText()).replaceAll(',', ''), 10);
    const { indicated, trueSpeed } = await page.evaluate(() => {
      const p = (window as unknown as { simulator: { game: Sim } }).simulator.game.plane!;
      return { indicated: p.indicatedAirspeed * 1.94384, trueSpeed: p.airspeed * 1.94384 };
    });
    expect(speed).toBe(Math.round(indicated));
    expect(trueSpeed - speed).toBeGreaterThan(10);
    return { speed, feet };
  };
  const start = await instruments();
  await driveFor(page, ['s'], 2600);
  const idle = await instruments();
  await advanceTime(page, 5000);
  const end = await instruments();
  expect(idle.feet).toBeGreaterThan(start.feet);
  expect(end.feet - idle.feet).toBeGreaterThan(90);
  expect(end.speed).toBeLessThan(idle.speed - 12);
  expect(end.speed).toBeLessThan(start.speed - 10);
});

test('yoke: roll the F-16 to 90°, pull the mouse fully back, and the nose sweeps round at its 9 g', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&flight=pro');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Richardson Bay Airfield');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 240);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: Sim } }).simulator;
    Object.assign(game.walker, game.entryPoint('rb-f16-0', -1));
  });
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('F-16 Fighting Falcon');
  // 1500 m up at 180 m/s, trimmed level, the yoke centered.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: Sim } }).simulator;
    const p = game.entry(game.mode)!.physics as import('../../src/physics/plane').Plane;
    p.body.position = p.body.position.add(p.body.up.scale(1500));
    p.body.velocity = p.body.forward.scale(180);
    p.airborne = true;
    p.engine = 1;
    p.controls = { ...p.controls, throttle: 1 };
    game.center();
    const lift = (p.spec.mass * 9.81) / (p.dynamicPressure(180) * p.spec.wingArea);
    game.trim = Math.max(-0.6, p.pitchFor((lift - p.spec.liftZero) / p.spec.liftSlope));
  });
  await page.keyboard.down('w');
  // The plane keeps rolling as the yoke centers. Center early and check
  // the actual bank before the pull, or the turn can start rolling past 120°.
  await look(page, 350, 0);
  for (let i = 0; i < 20 && (await sim(page)).bank < (55 * Math.PI) / 180; i++) await advanceTime(page, 50);
  await look(page, -350, 0);
  await advanceTime(page, 400);
  const bank = (await sim(page)).bank;
  expect(Math.abs(bank - Math.PI / 2)).toBeLessThan((10 * Math.PI) / 180);
  const track = () =>
    page.evaluate(() => {
      const { game } = (window as unknown as { simulator: { game: Sim } }).simulator;
      const v = game.entry(game.mode)!.physics.body.velocity;
      return Math.atan2(-v.x, -v.z);
    });
  const before = await track();
  // The mouse fully back: full back from the trim, up to the F-16's 9 g.
  await look(page, 0, 350);
  expect((await sim(page)).yokePitch).toBe(1);
  await advanceTime(page, 2000);
  await page.keyboard.up('w');
  const after = await track();
  const turned = Math.abs(Math.atan2(Math.sin(after - before), Math.cos(after - before)));
  expect(turned).toBeGreaterThan((35 * Math.PI) / 180);
  const stalled = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: Sim } }).simulator;
    return (game.entry(game.mode)!.physics as import('../../src/physics/plane').Plane).stalled;
  });
  expect(stalled).toBe(false);
});

test('yoke: loop the F-16, and the chase camera goes over the top with it instead of flipping', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&flight=pro');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Richardson Bay Airfield');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 240);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: Sim } }).simulator;
    Object.assign(game.walker, game.entryPoint('rb-f16-0', -1));
  });
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('F-16 Fighting Falcon');
  // 1500 m up at 200 m/s, full power, the yoke centered, in the chase view.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: Sim } }).simulator;
    const p = game.entry(game.mode)!.physics as import('../../src/physics/plane').Plane;
    p.body.position = p.body.position.add(p.body.up.scale(1500));
    p.body.velocity = p.body.forward.scale(200);
    p.airborne = true;
    p.engine = 1;
    p.controls = { ...p.controls, throttle: 1 };
    game.center();
    game.firstPerson = false;
  });
  // The camera's up and the airplane's, as they are.
  const ups = () =>
    page.evaluate(() => {
      const { game, cameraRig } = (window as unknown as { simulator: { game: Sim; cameraRig: { camera: import('playcanvas').Entity } } }).simulator;
      const u = cameraRig.camera.up;
      const p = game.entry(game.mode)!.physics.body.up;
      return { camera: [u.x, u.y, u.z], plane: [p.x, p.y, p.z] };
    });
  const deg = (a: number[], b: number[]) => (Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180) / Math.PI;
  // The mouse fully back, all the way over: the camera's up never jumps, and at the top, upside
  // down, it's the airplane's.
  await page.keyboard.down('w');
  await look(page, 0, 350);
  let last = (await ups()).camera;
  let worst = 0;
  let over = false;
  // About 25°/s at 9 g from 200 m/s: over the top in 8–10 s.
  let lowest = 1;
  for (let i = 0; i < 150 && !over; i++) {
    await advanceTime(page, 100);
    const now = await ups();
    worst = Math.max(worst, deg(last, now.camera));
    last = now.camera;
    lowest = Math.min(lowest, now.plane[1]);
    if (now.plane[1] < -0.9) {
      over = true;
      expect(deg(now.camera, now.plane)).toBeLessThan(20);
    }
  }
  await page.keyboard.up('w');
  expect(over, `the airplane's up got down to ${lowest.toFixed(2)}`).toBe(true);
  // A tenth of a second at a 9 g pull is under 30° of pitch; the flip was 180°.
  expect(worst).toBeLessThan(45);
});

test('yoke: held fully back at the stall edge, the stall warning stays on steadily instead of strobing', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&flight=pro');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Richardson Bay Airfield');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 240);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: Sim } }).simulator;
    Object.assign(game.walker, game.entryPoint('rb-f16-0', -1));
  });
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('F-16 Fighting Falcon');
  // 1500 m up, slow, at idle: a full pull stalls the wing, and the nose bobs in and out of it.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: Sim } }).simulator;
    const p = game.entry(game.mode)!.physics as import('../../src/physics/plane').Plane;
    p.body.position = p.body.position.add(p.body.up.scale(1500));
    p.body.velocity = p.body.forward.scale(80);
    p.airborne = true;
    p.engine = 0;
    game.center();
  });
  await look(page, 0, 350);
  const prompt = page.locator('#prompt');
  for (let i = 0; i < 60 && !(await prompt.textContent())?.includes('Stall!'); i++) await advanceTime(page, 100);
  await expect(prompt).toContainText('Stall!');
  // Sampled every 30 ms for 3 s: the wing leaves the stall now and then, the warning never.
  let unstalled = 0;
  for (let i = 0; i < 100; i++) {
    await advanceTime(page, 30);
    const now = await page.evaluate(() => {
      const { game } = (window as unknown as { simulator: { game: Sim } }).simulator;
      const p = game.entry(game.mode)!.physics as import('../../src/physics/plane').Plane;
      return { stalled: p.stalled, prompt: document.getElementById('prompt')!.textContent ?? '' };
    });
    if (!now.stalled) unstalled++;
    expect(now.prompt).toContain('Stall!');
  }
  expect(unstalled).toBeGreaterThan(0);
});

test('double E ejects from the Iskra and opens the parachute automatically', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&flight=pro');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Richardson Bay Airfield');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 240);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toHaveText('TS-11 Iskra');
  // 400 m up and flying at 60 m/s.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    const p = game.entry(game.mode)!.physics as import('../../src/physics/plane').Plane;
    p.body.position = p.body.position.add(p.body.up.scale(400));
    p.body.velocity = p.body.forward.scale(60);
    p.airborne = true;
    p.engine = 0.7;
    p.controls = { ...p.controls, throttle: 0.7 };
    game.center();
  });
  await advanceTime(page, 300);
  await expect(page.locator('#prompt')).toContainText('E twice · Eject');
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#prompt')).toContainText('E again · Eject');
  await page.keyboard.press('e');
  await advanceTime(page, 240);
  await expect(page.locator('#mode')).toHaveText('Ejection seat');
  await advanceTime(page, 800);
  await expect(page.locator('#mode')).toHaveText('Parachute');
});

test('retractable gear: G raises and lowers the Iskra gear in flight, and it stays down on the ground', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&flight=pro');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Richardson Bay Airfield');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 240);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toHaveText('TS-11 Iskra');
  await expect(page.locator('#details')).toContainText('Gear down');
  await page.keyboard.press('g');
  await advanceTime(page, 100);
  await expect(page.locator('#prompt')).toHaveText('Gear stays down on the ground');
  // 400 m up and flying at 80 m/s.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    const p = game.entry(game.mode)!.physics as import('../../src/physics/plane').Plane;
    p.body.position = p.body.position.add(p.body.up.scale(400));
    p.body.velocity = p.body.forward.scale(80);
    p.airborne = true;
    p.engine = 0.7;
    p.controls = { ...p.controls, throttle: 0.7 };
    game.center();
  });
  await advanceTime(page, 300);
  await page.keyboard.press('g');
  await advanceTime(page, 1000);
  await expect(page.locator('#details')).toContainText('Gear moving');
  await advanceTime(page, 4500);
  await expect(page.locator('#details')).toContainText('Gear up');
  await page.keyboard.press('g');
  await advanceTime(page, 5500);
  await expect(page.locator('#details')).toContainText('Gear down');
});

test('flaps: F lowers the Cessna\'s a notch at a time to 30°, then brings them all the way up', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&flight=pro');
  await skipDrawing(page);
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    Object.assign(game.walker, game.entryPoint('plane', -1));
  });
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('Cessna 172');
  // The wing bands and fin stripes are part of the shared body mesh.
  const bodyDraws = await page.evaluate(() => {
    const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
    const plane = app.root.findByName('plane') as import('playcanvas').Entity;
    return (plane.findByName('Body') as import('playcanvas').Entity).render!.meshInstances.length;
  });
  expect(bodyDraws).toBe(1);
  await expect(page.locator('#keys')).toContainText('F flaps');
  await expect(page.locator('#details')).toContainText('Flaps up');
  // Each notch takes a third of the 7 s travel.
  await page.keyboard.press('f');
  await advanceTime(page, 100);
  await expect(page.locator('#prompt')).toHaveText('Flaps 10°');
  await expect(page.locator('#details')).toContainText('Flaps → 10°');
  await advanceTime(page, 2500);
  await expect(page.locator('#details')).toContainText('Flaps 10°');
  await page.keyboard.press('f');
  await advanceTime(page, 100);
  await page.keyboard.press('f');
  await advanceTime(page, 100);
  await expect(page.locator('#prompt')).toHaveText('Flaps 30°');
  await advanceTime(page, 5000);
  await expect(page.locator('#details')).toContainText('Flaps 30°');
  const flaps = () =>
    page.evaluate(() => ((window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator.game.plane?.flaps ?? -1));
  expect(await flaps()).toBe(1);
  // From full, all the way up in one go.
  await page.keyboard.press('f');
  await advanceTime(page, 100);
  await expect(page.locator('#prompt')).toHaveText('Flaps up');
  await expect(page.locator('#details')).toContainText('Flaps → up');
  await advanceTime(page, 7500);
  await expect(page.locator('#details')).toContainText('Flaps up');
  expect(await flaps()).toBe(0);
});

test('flaps: too fast with them down, the HUD warns, and well past the limit they jam', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&flight=pro');
  await skipDrawing(page);
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    Object.assign(game.walker, game.entryPoint('plane', -1));
  });
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('Cessna 172');
  // 400 m up at 130 kt, full throttle and a little nose down, with 20° of flaps (limit 85 kt).
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    const p = game.plane!;
    p.body.position = p.body.position.add(p.body.up.scale(400));
    p.body.velocity = p.body.forward.scale(130 / 1.94384);
    p.airborne = true;
    p.engine = 1;
    p.controls = { ...p.controls, throttle: 1 };
    p.setFlaps(2);
    game.center();
  });
  await advanceTime(page, 100);
  await expect(page.locator('#prompt')).toHaveText(/^⚠ Too fast for flaps · 85 kt$/);
  // The speed beside it is the airspeed, in knots too (specs/13-navigation.md#units-on-screen).
  await expect(page.locator('#speed')).toHaveText(/^1[23]\d kt$/);
  // 8 s to raise them, and then they jam. Held at 130 kt: the flaps' drag would slow it.
  const hold130 = async (ms: number) => {
    for (let t = 0; t < ms; t += 250) {
      await page.evaluate(() => {
        const p = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator.game.plane!;
        p.body.velocity = p.body.forward.scale(130 / 1.94384);
      });
      await advanceTime(page, 250);
    }
  };
  await hold130(6000);
  await expect(page.locator('#prompt')).toHaveText(/^⚠ Too fast for flaps/);
  await hold130(2500);
  await expect(page.locator('#details')).toContainText('Flaps jammed');
  await expect(page.locator('#prompt')).toHaveText('Flaps jammed: too fast with them down');
  await advanceTime(page, 3500);
  await page.keyboard.press('f');
  await advanceTime(page, 100);
  await expect(page.locator('#prompt')).toHaveText('Flaps jammed');
});

test('nav lights: dark when parked, steady with a flashing beacon aboard, halos at night', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&flight=pro');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await openSettings(page);
  await page.getByLabel('Time of day').selectOption('night');
  await jumpTo(page, 'Richardson Bay Airfield');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 400);
  type Lit = { position: boolean; beacon: boolean; strobe: boolean; halos: number } | null;
  const lit = (id: string) =>
    page.evaluate((id) => {
      const { vehicles } = (window as unknown as { simulator: { vehicles: Map<string, { navLit: Lit }> } }).simulator;
      return vehicles.get(id)?.navLit ?? null;
    }, id);
  // The Iskra, parked with nobody aboard, is dark.
  expect(await lit('jet')).toEqual({ position: false, beacon: false, strobe: false, halos: 0 });
  await expect(page.locator('#prompt')).toContainText('TS-11 Iskra');
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toHaveText('TS-11 Iskra');
  // Aboard: position lights on, the beacon flashes within a second, no strobes on the ground.
  let beacon = false;
  for (let i = 0; i < 16; i++) {
    await advanceTime(page, 80);
    const l = (await lit('jet'))!;
    expect(l.position).toBe(true);
    expect(l.strobe).toBe(false);
    expect(l.halos).toBeGreaterThanOrEqual(3);
    beacon ||= l.beacon;
  }
  expect(beacon).toBe(true);
});

test('seaplane: walk the dock to the Super Cub and take off from the water', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await chooseFlying(page, 'Mouse aim');
  await jumpTo(page, 'Manzanita Seaplane Base');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 240);
  // Down the dock to where it forks, then out along the Cub's finger until its door is in reach.
  const fork = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    return (game.world as import('../../src/world/map').MillValley).docks[0].b;
  });
  const near = async (p: { x: number; z: number }, d: number) => {
    const s = await state(page);
    return Math.hypot(s.x - p.x, s.z - p.z) < d;
  };
  await page.keyboard.down('w');
  for (let i = 0; i < 60 && !(await near(fork, 1.5)); i++) await advanceTime(page, 250);
  await page.keyboard.up('w');
  expect(await near(fork, 1.5)).toBe(true);
  // Turn toward the Cub's door on the dock side, its nearer one (on foot, the mouse turns you 0.0025 rad a pixel).
  const turn = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    const w = game.walker;
    const doors = [-1, 1].map((side) => game.entryPoint('cub', side));
    const door = doors.reduce((a, b) => (Math.hypot(a.x - w.x, a.z - w.z) < Math.hypot(b.x - w.x, b.z - w.z) ? a : b));
    const want = Math.atan2(-(door.x - w.x), -(door.z - w.z));
    return Math.atan2(Math.sin(want - w.yaw), Math.cos(want - w.yaw));
  });
  await look(page, -turn / 0.0025, 0);
  await page.keyboard.down('w');
  for (let i = 0; i < 60 && !(await page.locator('#prompt').textContent())?.includes('Super Cub'); i++) await advanceTime(page, 250);
  await page.keyboard.up('w');
  await expect(page.locator('#prompt')).toContainText('Piper Super Cub');
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toHaveText('Piper Super Cub');
  await expect(page.locator('#objective')).toContainText('take off from the water');
  // Full power with the aim raised 8°: it runs onto the step and lifts off.
  await look(page, 0, (8 * Math.PI) / 180 / aimSpeed);
  await driveFor(page, ['w'], 2000);
  for (let i = 0; i < 60; i++) {
    await advanceTime(page, 500);
    if ((await page.locator('#activity').textContent()) === 'Flying') break;
  }
  await expect(page.locator('#activity')).toHaveText('Flying');
  // Climbing away, gently: the nose holds the aim, 8° up.
  await advanceTime(page, 10000);
  expect((await state(page)).y).toBeGreaterThan(12);
  expect(await page.locator('#objective').textContent()).not.toContain('Crash');
});

test('helicopter: spool up the MD 500, lift off on the collective, fly forward looking down, hover and land', async ({ page, browserName }) => {
  // Long: spool-up, climb, cruise, hover and a slow descent, about 3 minutes on a busy machine.
  test.setTimeout(300_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&flight=aim');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Richardson Bay Airfield');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 240);
  // Step up to the helicopter's door on the apron.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    const door = game.entryPoint('heli', -1);
    Object.assign(game.walker, { x: door.x, z: door.z, y: door.y });
  });
  await advanceTime(page, 160);
  await expect(page.locator('#prompt')).toContainText('MD 500');
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toHaveText('MD 500 helicopter');
  await expect(page.locator('#objective')).toContainText('Rotor spooling up');
  await advanceTime(page, 7000);
  await expect(page.locator('#objective')).toContainText('lift off');
  // Raise the collective with W: it lifts off and climbs.
  await driveFor(page, ['w'], 2600);
  await expect(page.locator('#power-gauge .label')).toHaveText('Collective');
  await expect(page.locator('#power-gauge .reading')).toHaveText('100%');
  await advanceTime(page, 3000);
  await expect(page.locator('#activity')).toHaveText('Flying');
  expect((await state(page)).y).toBeGreaterThan(10);
  // Look down toward the ground: the nose goes down and it flies forward.
  await look(page, 0, (-30 * Math.PI) / 180 / aimSpeed);
  await advanceTime(page, 6000);
  expect((await state(page)).speed).toBeGreaterThan(12);
  // Hold Space to hover, then lower the collective with S and settle onto the ground.
  await driveFor(page, ['Space'], 9000);
  expect(Math.abs((await state(page)).speed)).toBeLessThan(3);
  await look(page, 0, (30 * Math.PI) / 180 / aimSpeed);
  await driveFor(page, ['s'], 1200);
  for (let i = 0; i < 40; i++) {
    await advanceTime(page, 1000);
    if ((await page.locator('#objective').textContent())?.includes('Landing complete')) break;
  }
  await expect(page.locator('#objective')).toContainText('Landing complete');
});

test('helicopter: Hover raises collective at altitude and cannot hold above the MD 500 ceiling', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&flight=aim');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: Sim } }).simulator;
    game.startFlight('heli', { x: 0, z: 0, y: 3000, yaw: 0, speed: 0, throttle: 1 });
    const h = game.plane! as import('../../src/physics/helicopter').Helicopter;
    h.rotor = 1;
  });
  await page.keyboard.down('Space');
  await advanceTime(page, 3000);
  await expect(page.locator('#mode')).toHaveText('MD 500 helicopter');
  const collective = page.locator('#power-gauge .reading');
  await expect(collective).toHaveText('89%');
  expect(Math.abs((await state(page)).y - 3000)).toBeLessThan(2);
  await page.evaluate(() => {
    const h = (window as unknown as { simulator: { game: Sim } }).simulator.game.plane!;
    h.body.position.y = 4100;
    h.body.velocity = h.body.velocity.scale(0);
  });
  await advanceTime(page, 5000);
  await expect(collective).toHaveText('100%');
  expect((await state(page)).y).toBeLessThan(4099);
  await page.keyboard.up('Space');
});

test('helicopter: pulled back at 150 mph it flares to a stop, and turned around it sheds its speed', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&flight=aim');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Richardson Bay Airfield');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 240);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    const door = game.entryPoint('heli', -1);
    Object.assign(game.walker, { x: door.x, z: door.z, y: door.y });
  });
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 7000);
  await driveFor(page, ['w'], 2600);
  await advanceTime(page, 3000);
  await expect(page.locator('#activity')).toHaveText('Flying');
  type Flight = { y: number; level: number; ahead: number; across: number };
  /** Puts the helicopter 500 m higher, flying the way it faces at 66 m/s (about 150 mph), at `collective`. */
  const cruise = (collective: number) =>
    page.evaluate((c) => {
      const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
      const h = game.plane as import('../../src/physics/helicopter').Helicopter;
      const b = h.body;
      b.position.y += 500;
      b.velocity.x = -Math.sin(b.yaw) * 66;
      b.velocity.y = 0;
      b.velocity.z = -Math.cos(b.yaw) * 66;
      h.command.collective = c;
    }, collective);
  const flight = () =>
    page.evaluate((): Flight => {
      const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
      const b = game.plane!.body;
      const v = b.velocity;
      return {
        y: b.position.y,
        level: Math.hypot(v.x, v.z),
        ahead: -Math.sin(b.yaw) * v.x - Math.cos(b.yaw) * v.z,
        across: Math.cos(b.yaw) * v.x - Math.sin(b.yaw) * v.z,
      };
    });
  // The collective down, the look all the way up: it flares, slowing hard without falling.
  await cruise(0);
  const y = (await flight()).y;
  await look(page, 0, (40 * Math.PI) / 180 / aimSpeed);
  await advanceTime(page, 4000);
  let f = await flight();
  expect(f.level).toBeLessThan(38);
  expect(f.y).toBeGreaterThan(y - 10);
  // The collective up, the look down, and turned around: little of the old speed is left
  // once the nose is round, and soon it flies off the new way.
  await look(page, 0, (-80 * Math.PI) / 180 / aimSpeed);
  await cruise(1);
  await look(page, Math.PI / aimSpeed, 0);
  await advanceTime(page, 4000);
  f = await flight();
  expect(f.level).toBeLessThan(35);
  await advanceTime(page, 5000);
  f = await flight();
  expect(f.ahead).toBeGreaterThan(2);
  expect(Math.abs(f.across)).toBeLessThan(3);
  expect(await page.locator('#objective').textContent()).not.toContain('strike');
});

test('helicopter: A and D swing the nose in forward flight, as the pedals do, and sidestep in a hover', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&flight=aim');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Richardson Bay Airfield');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 240);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    const door = game.entryPoint('heli', -1);
    Object.assign(game.walker, { x: door.x, z: door.z, y: door.y });
  });
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 7000);
  await driveFor(page, ['w'], 2600);
  await advanceTime(page, 3000);
  type Flight = { yaw: number; ahead: number; across: number };
  const flight = () =>
    page.evaluate((): Flight => {
      const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
      const b = game.plane!.body;
      const v = b.velocity;
      return { yaw: b.yaw, ahead: -Math.sin(b.yaw) * v.x - Math.cos(b.yaw) * v.z, across: Math.cos(b.yaw) * v.x - Math.sin(b.yaw) * v.z };
    });
  // 300 m up, flying the way it faces at 40 m/s (90 mph) on a hover's collective.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    const h = game.plane as import('../../src/physics/helicopter').Helicopter;
    const b = h.body;
    b.position.y += 300;
    b.velocity.x = -Math.sin(b.yaw) * 40;
    b.velocity.y = 0;
    b.velocity.z = -Math.cos(b.yaw) * 40;
    h.command.collective = 0.6;
  });
  const before = await flight();
  // D swings the nose right, and it banks round without sliding.
  let slide = 0;
  for (let i = 0; i < 10; i++) {
    await driveFor(page, ['d'], 200);
    slide = Math.max(slide, Math.abs((await flight()).across));
  }
  const after = await flight();
  const turned = Math.atan2(Math.sin(after.yaw - before.yaw), Math.cos(after.yaw - before.yaw));
  expect(turned).toBeLessThan((-15 * Math.PI) / 180);
  expect(slide).toBeLessThan(5);
  expect(after.ahead).toBeGreaterThan(25);
  // Brought to a hover, A sidesteps it left and leaves the nose where it was.
  await driveFor(page, ['Space'], 12000);
  const still = await flight();
  await driveFor(page, ['a'], 3000);
  const side = await flight();
  expect(side.across).toBeLessThan(-5);
  expect(Math.abs(Math.atan2(Math.sin(side.yaw - still.yaw), Math.cos(side.yaw - still.yaw)))).toBeLessThan((5 * Math.PI) / 180);
  expect(await page.locator('#objective').textContent()).not.toContain('strike');
});

test('helicopter: fast-travel to Tam Valley Elementary and climb into the MD 500 on the ball field', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&flight=aim');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Tam Valley Elementary' }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 240);
  // It's a short walk from where you arrive; step up to its door.
  const far = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    const door = game.entryPoint('school-heli', -1);
    const far = Math.hypot(door.x - game.walker.x, door.z - game.walker.z);
    Object.assign(game.walker, { x: door.x, z: door.z, y: door.y });
    return far;
  });
  expect(far).toBeLessThan(100);
  await advanceTime(page, 160);
  await expect(page.locator('#prompt')).toContainText('MD 500');
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toHaveText('MD 500 helicopter');
  await expect(page.locator('#objective')).toContainText('Rotor spooling up');
});

// specs/05-flight.md#controls: S past idle brakes on the ground; with A or D, one side.
test('braking with S: the Iskra rolls, S cuts the power and brakes it to a stop, letting go coasts, and S with A brakes the left wheel', async ({ page, browserName }) => {
  test.setTimeout(360_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const wheels = () =>
    page.evaluate(() => {
      const { game } = (window as unknown as { simulator: { game: Sim } }).simulator;
      const p = game.entry(game.mode)!.physics as import('../../src/physics/plane').Plane;
      return { throttle: p.controls.throttle, brake: p.controls.brake, side: p.controls.brakeSide ?? 0, speed: Math.abs(p.speed) };
    });
  await startPlaying(page, browserName, '?quality=low&traffic=off&flight=pro');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Richardson Bay Airfield');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 240);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toHaveText('TS-11 Iskra');
  await driveFor(page, ['w'], 1500);
  await advanceTime(page, 1200);
  const rolling = await wheels();
  expect(rolling.speed).toBeGreaterThan(1);
  expect(rolling.brake).toBe(0);
  // S: the throttle to idle at once, the brakes coming on over 0.4 s.
  await page.keyboard.down('s');
  await advanceTime(page, 160);
  const idling = await wheels();
  expect(idling.throttle).toBe(0);
  expect(idling.brake).toBeGreaterThan(0);
  expect(idling.brake).toBeLessThan(1);
  await advanceTime(page, 400);
  const braked = await wheels();
  expect(braked.throttle).toBe(0);
  expect(braked.brake).toBe(1);
  // The jet spools down for a couple of seconds after idle, then the brakes win.
  await advanceTime(page, 3000);
  expect((await wheels()).speed).toBeLessThan(0.5);
  await page.keyboard.up('s');
  await advanceTime(page, 100);
  expect((await wheels()).brake).toBe(0);
  // S with A: only the left main wheel.
  await page.keyboard.down('s');
  await page.keyboard.down('a');
  await advanceTime(page, 500);
  const pivot = await wheels();
  expect(pivot.brake).toBeGreaterThan(0);
  expect(pivot.side).toBe(-1);
  await page.keyboard.up('a');
  await page.keyboard.up('s');
  expect(errors).toEqual([]);
});

// specs/05-flight.md#controls: S brakes at once, and with A it pivots the F-16 round its left wheel, on the runway (its parking spot is too close to a hangar to swing its tail round).
test('S with A pivots the F-16 round its braked wheel, at a walk', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&flight=pro');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Bolinas Mesa Air Base' }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);
  type Sim = { game: import('../../src/gameplay/simulation').Simulation };
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('base-f16-0', -1));
  });
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 1000);
  await expect(page.locator('#mode')).toHaveText('F-16 Fighting Falcon');
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim & { world: import('../../src/world/map').MillValley } }).simulator;
    const p = game.plane!;
    const [a, b] = world.edges.find((e) => e.name === 'Runway 15/33')!.points;
    const x = (a.x + b.x) / 2,
      z = (a.z + b.z) / 2;
    const up = p.body.position.y - world.ground(p.body.position.x, p.body.position.z, p.body.position.y).y;
    p.body.position = new (p.body.position.constructor as new (x: number, y: number, z: number) => typeof p.body.position)(x, world.ground(x, z, 1e4).y + up, z);
    p.body.velocity = p.body.velocity.scale(0);
  });
  await advanceTime(page, 1000);
  const heading = () => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.plane!.body.yaw);
  const before = await heading();
  await page.keyboard.down('s');
  await page.keyboard.down('a');
  let fastest = 0;
  for (let i = 0; i < 20; i++) {
    await advanceTime(page, 200);
    fastest = Math.max(fastest, await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.plane!.body.velocity.length()));
  }
  await page.keyboard.up('a');
  const turned = Math.atan2(Math.sin((await heading()) - before), Math.cos((await heading()) - before));
  // Left, a quarter turn and more in 4 s, never faster than a walk.
  expect(turned).toBeGreaterThan(Math.PI / 2);
  expect(fastest).toBeLessThan(3);
  await advanceTime(page, 2000);
  await page.keyboard.up('s');
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.plane!.body.velocity.length())).toBeLessThan(0.3);
});

// specs/05-flight.md#cockpit-warnings: the 172 clacks past its VNE, the F-16 calls "gear up" with landing flaps and "pull up" diving at the ground.
test('cockpit warnings: the overspeed clacker, "gear up" and "pull up", with the HUD', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&flight=pro');
  await skipDrawing(page);
  await advanceTime(page, 300);
  type Sim = { game: import('../../src/gameplay/simulation').Simulation; audio: { state: { recent: string[]; tones: { stallHorn: number; clacker: number } } } };
  /** Into `id`, then `up` m higher, level at `kt`, gear up. */
  const fly = async (id: string, kt: number, up = 300) => {
    await page.evaluate((id) => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      Object.assign(game.walker, game.entryPoint(id, -1));
    }, id);
    await advanceTime(page, 300);
    await page.keyboard.press('e');
    await advanceTime(page, 300);
    await page.evaluate(
      ([kt, up]) => {
        const { game } = (window as unknown as { simulator: Sim }).simulator;
        const p = game.plane!;
        p.body.position = p.body.position.add(p.body.up.scale(up));
        p.body.velocity = p.body.forward.scale(kt / 1.94384);
        p.airborne = true;
        p.engine = 1;
        p.controls = { ...p.controls, throttle: 1 };
        if (p.spec.retract) {
          p.gearDown = false;
          p.gear = 0;
        }
        game.center();
      },
      [kt, up],
    );
  };
  const heard = () => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.audio.state);
  /** Runs the game on, 200 ms at a time for up to `ms`, until `name` has been played. */
  const until = async (name: string, ms: number) => {
    for (let t = 0; t < ms && !(await heard()).recent.includes(name); t += 200) await advanceTime(page, 200);
    return (await heard()).recent;
  };

  // The 172 past its 163 kt: the HUD and the clacker.
  await fly('plane', 180);
  await advanceTime(page, 100);
  await expect(page.locator('#prompt')).toHaveText(/^⚠ Overspeed · 163 kt$/);
  await expect.poll(async () => (await heard()).tones.clacker).toBeGreaterThan(0.01);

  // The F-16, landing flaps out and the gear up: the buzzer and "gear up".
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Bolinas Mesa Air Base' }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);
  await fly('base-f16-0', 200);
  await page.evaluate(() => {
    const p = (window as unknown as { simulator: Sim }).simulator.game.plane!;
    p.setFlaps(p.spec.flaps!.notches.length - 1);
  });
  await advanceTime(page, 200);
  await expect(page.locator('#prompt')).toContainText('⚠ Gear up!');
  expect(await until('calloutGearUp', 8000)).toContain('calloutGearUp');
  // Gear down and flaps up, 1,000 m up and diving at the ground: "pull up".
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const p = game.plane!;
    p.gearDown = true;
    p.gear = 1;
    p.setFlaps(0);
    p.flaps = 0;
    p.body.position = p.body.position.add(p.body.up.scale(400));
    p.body.velocity = p.body.forward.scale(60).add(p.body.up.scale(-220));
  });
  await advanceTime(page, 50);
  await expect(page.locator('#prompt')).toHaveText('⚠ Pull up!');
  // After the gear call ends, if it's still playing.
  expect(await until('calloutPullUp', 6000)).toContain('calloutPullUp');
});

// specs/05-flight.md#the-hud-in-the-air: flying with the keys, the throttle gauge beside the speed.
test('the throttle gauge shows the power beside the speed: IDLE, rising with W, BRK on S', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&flight=pro');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Richardson Bay Airfield');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 240);
  const gauge = page.locator('#power-gauge');
  // On foot, no gauge.
  await expect(gauge).toBeHidden();
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
    Object.assign(game.walker, game.entryPoint('plane', -1));
  });
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('Cessna 172');
  await expect(gauge).toBeVisible();
  await expect(gauge.locator('.label')).toHaveText('Throttle');
  await expect(gauge.locator('.reading')).toHaveText('IDLE');
  // W: the reading rises, and the details line doesn't repeat it.
  await driveFor(page, ['w'], 600);
  await expect(gauge.locator('.reading')).toHaveText(/^\d+%$/);
  expect(Number(await gauge.getAttribute('aria-valuenow'))).toBeGreaterThan(10);
  await expect(page.locator('#details')).not.toContainText('throttle');
  // S on the ground: the power off and the brakes on.
  await page.keyboard.down('s');
  await advanceTime(page, 200);
  await expect(gauge.locator('.reading')).toHaveText('BRK');
  await expect(gauge).toHaveClass(/braking/);
  await page.keyboard.up('s');
  await advanceTime(page, 100);
  await expect(gauge.locator('.reading')).toHaveText('IDLE');
  // Out of the airplane it goes, rather than staying on at its last reading.
  await driveFor(page, ['s'], 1500);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('On foot');
  await expect(gauge).toBeHidden();
  await expect(page.locator('.telemetry')).not.toHaveClass(/powered/);
});
