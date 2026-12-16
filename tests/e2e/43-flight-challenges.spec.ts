import { expect, test, type Page } from '@playwright/test';
import { advanceTime, captureMouse, startPlaying, skipDrawing } from './controls';

// Flight challenges (specs/43-flight-challenges.md): Gardner Lookout, Wren, and the hang glider.
test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
  activities: import('../../src/gameplay/activities').Activities;
  app: import('playcanvas').AppBase;
};

/** Walks up beside the instructor (Wren unless named), talks to them, and picks `challenge`, then "Let's fly!". */
async function pick(page: Page, challenge: string, who: 'wren' | 'kestrel' | 'swift' = 'wren') {
  await page.evaluate((who) => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    const w = activities.map[who];
    game.travel({ x: w.x + 1.6, z: w.z, yaw: Math.PI / 2 });
  }, who);
  await advanceTime(page, 400);
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  await expect(page.locator('#dialogue-speaker')).toHaveText({ wren: 'Wren', kestrel: 'Kestrel', swift: 'Swift' }[who]);
  await page.locator('#dialogue-choices button', { hasText: challenge }).click();
  await page.locator('#dialogue-choices button', { hasText: "Let's fly!" }).click();
  await expect(page.locator('#dialogue')).toBeHidden();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 200);
}

test('the gyrocopter and hang glider show indicated speed at altitude', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  for (const id of ['gyro', 'glider'] as const) {
    await page.evaluate((id) => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      game.startFlight(id, { x: id === 'gyro' ? 0 : 100, z: 0, y: 3000, yaw: 0, speed: 30, throttle: 0 });
    }, id);
    await advanceTime(page, 80);
    await expect(page.locator('#mode')).toHaveText(id === 'gyro' ? /Gyrocopter/ : /Hang glider/);
    const knots = parseInt(await page.locator('#speed').innerText(), 10);
    const trueKnots = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.plane!.airspeed * 1.94384);
    expect(Math.abs(knots - 50)).toBeLessThanOrEqual(1);
    expect(trueKnots - knots).toBeGreaterThan(6);
  }
});

test('fly from Gardner Lookout: Wren starts Lookout Glide, a ring counts, X quits, and the Thermal Climb rises in a thermal', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 300);
  // Gardner Lookout is a fast-travel place on the East Peak, the glider waiting on its launch.
  const lookout = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const place = game.layout.places.find((p) => p.name === 'Mt. Tam Peak')!.place;
    game.travel(place);
    return place;
  });
  await advanceTime(page, 600);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.walker.y)).toBeGreaterThan(700);
  expect(await page.evaluate((at) => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const g = game.entry('glider')!.physics.body.position;
    return Math.hypot(g.x - at.x, g.z - at.z);
  }, lookout)).toBeLessThan(40);

  // Lookout Glide: in the glider on the east launch, the first ring ahead.
  await pick(page, 'Lookout Glide');
  await expect(page.locator('#mode')).toHaveText(/Hang glider/);
  await expect(page.locator('#objective')).toHaveText(/Lookout Glide · .* · ring 1 \/ 8/);
  // Set the glider flying straight at the first ring, 60 m short of it.
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    const r = activities.map.courses[0].rings[0];
    const p = game.plane!;
    p.body.position = new (p.body.position.constructor as typeof import('../../src/physics/math').V3)(r.x - r.dx * 60, r.y, r.z - r.dz * 60);
    p.body.orientation = (p.body.orientation.constructor as typeof import('../../src/physics/math').Quat).fromYawPitchRoll(Math.atan2(-r.dx, -r.dz));
    p.body.velocity = new (p.body.position.constructor as typeof import('../../src/physics/math').V3)(r.dx * 14, 0, r.dz * 14);
    p.airborne = true;
  });
  await advanceTime(page, 6000);
  await expect(page.locator('#objective')).toHaveText(/ring 2 \/ 8/);
  // Its rings stand in the world, the next one glowing.
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.app.root.find((e) => e.name === 'Challenge ring' && e.enabled).length)).toBe(7);
  await page.keyboard.press('x');
  await page.keyboard.press('x');
  await advanceTime(page, 200);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.running)).toBeNull();

  // Thermal Climb: already in the air; put the glider in the first thermal and it climbs.
  await pick(page, 'Thermal Climb');
  await expect(page.locator('#objective')).toHaveText(/Thermal Climb · .* · climb [\d,]+ ft more/);
  const motes = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.app.root.find((e) => e.name === 'Thermal mote' && e.enabled).length);
  expect(motes).toBeGreaterThan(50);
  await page.evaluate(() => {
    const { game, activities, world } = (window as unknown as { simulator: Sim }).simulator;
    const course = activities.map.courses[1];
    const t = course.air.thermals[0];
    const p = game.plane!;
    const V3 = p.body.position.constructor as typeof import('../../src/physics/math').V3;
    // Its middle 700 m up, leaned downwind by the breeze.
    const lean = (0.5 * (700 - world.ground(t.x, t.z, 1e4).y)) / t.lift;
    const w = course.air.wind ?? { x: 0, z: 0 };
    p.body.position = new V3(t.x + w.x * lean, 700, t.z + w.z * lean + 20);
    // Level, nose north, at its trim speed.
    p.body.orientation = (p.body.orientation.constructor as typeof import('../../src/physics/math').Quat).fromYawPitchRoll(0);
    p.body.angular = new V3();
    p.body.velocity = new V3(0, 0, -14);
  });
  await advanceTime(page, 3000);
  await expect(page.locator('#details')).toHaveText(/↑ \d+ ft\/min/);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.plane!.air.y)).toBeGreaterThan(1);
});

test('fly from Richardson Bay Airfield: Kestrel starts the Bay Circuit, the rotor spins up, the gyrocopter takes off and flies a ring', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 300);
  // The gyrocopter waits on the apron, Kestrel beside it.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    game.travel(game.layout.places.find((p) => p.name === 'Richardson Bay Airfield')!.place);
  });
  await advanceTime(page, 600);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.entry('gyro') !== undefined)).toBe(true);
  await pick(page, 'Bay Circuit', 'kestrel');
  await expect(page.locator('#mode')).toHaveText(/Gyrocopter/);
  await expect(page.locator('#objective')).toHaveText(/Bay Circuit · .* · ring 1 \/ 6/);
  // On the runway, the rotor spinning up.
  await advanceTime(page, 2000);
  await expect(page.locator('#details')).toHaveText(/rotor \d+%/);
  // The gold beacon rises from the ground under the first ring to its bottom, and no higher.
  const beacon = await page.evaluate(() => {
    const { app, activities } = (window as unknown as { simulator: Sim }).simulator;
    const r = activities.map.courses.find((c) => c.id === 'bayCircuit')!.rings[0];
    const e = app.root.findByName('Objective beacon') as import('playcanvas').Entity;
    return { enabled: e.enabled, top: e.getPosition().y + e.getLocalScale().y * 120, bottom: r.y - r.radius };
  });
  expect(beacon.enabled).toBe(true);
  expect(beacon.top).toBeCloseTo(beacon.bottom, 1);
  await advanceTime(page, 4000);
  // Full throttle and the nose up: off the runway.
  await page.keyboard.down('w');
  await page.keyboard.down('ArrowDown');
  for (let i = 0; i < 20; i++) {
    await advanceTime(page, 500);
    if (await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.plane!.airborne)) break;
  }
  await page.keyboard.up('ArrowDown');
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.plane!.airborne)).toBe(true);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.plane!.crashed)).toBe(false);
  // Set it flying straight at the first ring, just short of it.
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    const r = activities.map.courses.find((c) => c.id === 'bayCircuit')!.rings[0];
    const p = game.plane!;
    const V3 = p.body.position.constructor as typeof import('../../src/physics/math').V3;
    p.body.position = new V3(r.x - r.dx * 25, r.y, r.z - r.dz * 25);
    p.body.orientation = (p.body.orientation.constructor as typeof import('../../src/physics/math').Quat).fromYawPitchRoll(Math.atan2(-r.dx, -r.dz));
    p.body.angular = new V3();
    p.body.velocity = new V3(r.dx * 28, 0, r.dz * 28);
  });
  await advanceTime(page, 2000);
  await page.keyboard.up('w');
  await expect(page.locator('#objective')).toHaveText(/ring 2 \/ 6/);
  await page.keyboard.press('x');
  await page.keyboard.press('x');
  await advanceTime(page, 200);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.running)).toBeNull();
});

test('fly the jet pack: Swift starts the Runway Rings, Space lifts off and burns fuel, a ring counts, and G takes it off after landing', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    game.travel(game.layout.places.find((p) => p.name === 'Richardson Bay Airfield')!.place);
  });
  await advanceTime(page, 600);
  // The jet pack hangs on its rack.
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.jetpack!.home)).toBe(true);
  await pick(page, 'Runway Rings', 'swift');
  await expect(page.locator('#mode')).toHaveText(/Jet pack/);
  await expect(page.locator('#objective')).toHaveText(/Runway Rings · .* · ring 1 \/ 6/);
  // Full thrust: up off the runway, burning fuel.
  await page.keyboard.down('Space');
  await advanceTime(page, 2000);
  await page.keyboard.up('Space');
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.walker.airborne)).toBe(true);
  await expect(page.locator('#details')).toHaveText(/fuel 9\d%/);
  // Set flying straight at the first ring, just short of it, hovering at its height.
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    const r = activities.map.courses.find((c) => c.id === 'runwayRings')!.rings[0];
    const w = game.walker;
    Object.assign(w, { x: r.x - r.dx * 20, y: r.y, z: r.z - r.dz * 20, yaw: Math.atan2(-r.dx, -r.dz) });
    const V3 = game.walker.jet!.velocity.constructor as typeof import('../../src/physics/math').V3;
    w.jet = { velocity: new V3(r.dx * 15, 0, r.dz * 15) };
  });
  await page.keyboard.down('Shift');
  await advanceTime(page, 2500);
  await expect(page.locator('#objective')).toHaveText(/ring 2 \/ 6/);
  await page.keyboard.press('x');
  await page.keyboard.press('x');
  await advanceTime(page, 200);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.running)).toBeNull();
  // Down onto the ground from just above it, still wearing it, then G sets it down.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.walker;
    w.y = world.ground(w.x, w.z, 1e4).y + 1;
    const V3 = game.walker.jet!.velocity.constructor as typeof import('../../src/physics/math').V3;
    w.jet = { velocity: new V3(0, 0, 0) };
  });
  await page.keyboard.up('Shift');
  await advanceTime(page, 1500);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.walker.airborne)).toBe(false);
  await page.keyboard.press('g');
  await advanceTime(page, 200);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.jetpack!.worn)).toBe(false);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.jetpack!.at)).not.toBeNull();
  // Another rack, on top of Angel Island: E straps on its full pack, and G hangs it back up.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const rack = game.layout.jetpackRacks!.find((r) => r.name === 'Angel Island')!;
    // The island's pteranodons would carry someone off from the summit: keep them from diving.
    for (const d of game.dinos!.dinos) if (d.species === 'ptero') d.calm = 1e9;
    game.travel({ x: rack.x + 1.6, z: rack.z, yaw: Math.PI / 2 });
  });
  // Once the island's "New in your field guide" notice has gone (2.5 s).
  await advanceTime(page, 3200);
  await expect(page.locator('#prompt')).toHaveText('E · Strap on the jet pack');
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  await expect(page.locator('#mode')).toHaveText(/Jet pack/);
  await page.evaluate(() => ((window as unknown as { simulator: Sim }).simulator.game.jetpack!.pack.fuel = 0.5));
  // Once the strap-on hint has gone (3 s).
  await advanceTime(page, 3200);
  await expect(page.locator('#prompt')).toHaveText('G · Hang it on the rack');
  await page.keyboard.press('g');
  await advanceTime(page, 200);
  expect(await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    return [game.jetpack!.worn, game.jetpack!.home, game.jetpack!.pack.fuel];
  })).toEqual([false, true, 1]);
});
