import { expect, test, type Page } from '@playwright/test';
import { advanceTime, captureMouse, startPlaying } from './controls';

// Flight challenges (specs/43-flight-challenges.md): Gardner Lookout, Wren, and the hang glider.
test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
  activities: import('../../src/gameplay/activities').Activities;
  app: import('playcanvas').AppBase;
};

/** Walks up beside the instructor (Wren unless named), talks to them, and picks `challenge`, then "Let's fly!". */
async function pick(page: Page, challenge: string, who: 'wren' | 'kestrel' = 'wren') {
  await page.evaluate((who) => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    const w = activities.map[who];
    game.travel({ x: w.x + 1.6, z: w.z, yaw: Math.PI / 2 });
  }, who);
  await advanceTime(page, 400);
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  await expect(page.locator('#dialogue-speaker')).toHaveText(who === 'wren' ? 'Wren' : 'Kestrel');
  await page.locator('#dialogue-choices button', { hasText: challenge }).click();
  await page.locator('#dialogue-choices button', { hasText: "Let's fly!" }).click();
  await expect(page.locator('#dialogue')).toBeHidden();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 200);
}

test('fly from Gardner Lookout: Wren starts Lookout Glide, a ring counts, X quits, and the Thermal Climb rises in a thermal', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 300);
  // Gardner Lookout is a fast-travel place on the East Peak, the glider waiting on its launch.
  const lookout = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const place = game.layout.places.find((p) => p.name === 'Gardner Lookout')!.place;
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
  await advanceTime(page, 200);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.running)).toBeNull();
});
