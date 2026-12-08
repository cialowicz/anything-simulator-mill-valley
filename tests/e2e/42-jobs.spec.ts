import { expect, test, type Page } from '@playwright/test';
import { advanceTime, captureMouse, startPlaying, skipDrawing } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
  activities: import('../../src/gameplay/activities').Activities;
};

/** Talks to someone and says yes. */
async function agree(page: Page, speaker: string, yes: string) {
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  await expect(page.locator('#dialogue-speaker')).toHaveText(speaker);
  for (let i = 0; i < 6 && (await page.locator('#dialogue').isVisible()); i++) {
    const answer = page.locator('#dialogue-choices button', { hasText: yes });
    await ((await answer.count()) ? answer : page.locator('#dialogue-choices button').first()).click();
  }
  await expect(page.locator('#dialogue')).toBeHidden();
  await captureMouse(page, 'Resume');
}

/** Sets the car you drive down, stopped, at a point. */
async function parkAt(page: Page, at: { x: number; z: number }) {
  await page.evaluate((at) => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    game.car!.place(world, at.x, at.z, 0);
  }, at);
  await advanceTime(page, 400);
}

test('drive a taxi fare for Lou: pick them up at the curb and drop them off for stars', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 300);
  // Lou at the gas station gives the job.
  const lou = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.map.lou);
  await page.evaluate((lou) => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    game.travel({ x: lou.x + 1.5, z: lou.z, yaw: Math.PI / 2 });
  }, lou);
  await advanceTime(page, 600);
  await agree(page, 'Lou', "Let's roll!");
  await advanceTime(page, 200);
  await expect(page.locator('#objective')).toHaveText(/Pick up your fare · .* · 1 \/ 5/);
  // Into the nearest car, then to the fare.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.walker;
    const car = game.vehicles
      .filter((v) => v.spec.kind === 'car' && !v.spec.bike && v.spec.seats > 1)
      .sort((a, b) => Math.hypot(a.physics.body.position.x - w.x, a.physics.body.position.z - w.z) - Math.hypot(b.physics.body.position.x - w.x, b.physics.body.position.z - w.z))[0];
    Object.assign(w, game.entryPoint(car.id, -1));
  });
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  const fare = await page.evaluate(() => {
    const { activities, game } = (window as unknown as { simulator: Sim }).simulator;
    return activities.objective(game)!.target!;
  });
  await parkAt(page, fare);
  await expect(page.locator('#objective')).toHaveText(/Drive your fare to .* · 1 \/ 5/);
  const drop = await page.evaluate(() => {
    const { activities, game } = (window as unknown as { simulator: Sim }).simulator;
    return activities.objective(game)!.target!;
  });
  await parkAt(page, drop);
  await expect(page.locator('#objective')).toHaveText(/Pick up your fare · .* · 2 \/ 5/);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.progress.taxi.runs)).toBe(1);
  await page.keyboard.press('x');
  await page.keyboard.press('x');
  await advanceTime(page, 200);
  await page.keyboard.press('j');
  await advanceTime(page, 100);
  await expect(page.locator('#journal-errands')).toContainText('1 fare driven');
});

test('drop a crate for Jo: the C-130 over the zone, ramp open, and F pushes it out under its parachute', async ({ page, browserName }) => {
  test.setTimeout(300_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 300);
  const jo = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.map.jo);
  await page.evaluate((jo) => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    game.travel({ x: jo.x + 1.5, z: jo.z, yaw: Math.PI / 2 });
  }, jo);
  await advanceTime(page, 600);
  await agree(page, 'Jo', 'Load it up!');
  await advanceTime(page, 200);
  await expect(page.locator('#objective')).toHaveText(/Drop a crate on .* · 1 \/ 3/);
  // Aboard the C-130, then high over the zone with the ramp open.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('cargo', -1));
  });
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toContainText('C-130');
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    const zone = activities.objective(game)!.target!;
    const e = game.current!;
    const b = e.physics.body;
    e.physics.place(game.world, zone.x, zone.z, 0);
    b.position = b.position.addScaled(b.up, 220);
    b.velocity = b.forward.scale(1);
    b.wake();
  });
  // B lowers the ramp.
  await page.keyboard.press('b');
  for (let i = 0; i < 20 && (await page.locator('#prompt').textContent()) !== 'F · Drop the crate'; i++) await advanceTime(page, 300);
  await expect(page.locator('#prompt')).toHaveText('F · Drop the crate');
  await page.keyboard.press('f');
  await advanceTime(page, 200);
  expect(await page.evaluate(() => !!(window as unknown as { simulator: Sim }).simulator.activities.crate)).toBe(true);
  await advanceTime(page, 4000);
  // Its parachute is open.
  expect(
    await page.evaluate(() => {
      const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
      return app.root.find((n) => n.name === 'Crate parachute' && (n as import('playcanvas').Entity).enabled).length;
    }),
  ).toBe(1);
  for (let i = 0; i < 20 && (await page.evaluate(() => !!(window as unknown as { simulator: Sim }).simulator.activities.crate)); i++) await advanceTime(page, 3000);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.progress.drops.runs)).toBe(1);
});

test("Sergeant Ogden's getaway: the robbers' black car speeds off on the roads, and pulls over once wrecked", async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 300);
  const ortiz = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.map.ortiz);
  await page.evaluate((o) => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    game.travel({ x: o.x + 1.5, z: o.z, yaw: Math.PI / 2 });
  }, ortiz);
  await advanceTime(page, 600);
  await agree(page, 'Sergeant Ogden', "I'm on it!");
  await advanceTime(page, 200);
  await expect(page.locator('#objective')).toHaveText(/Getaway · stop the black sports car/);
  const robber = () =>
    page.evaluate(() => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      const e = game.vehicles.find((v) => v.mission);
      return e ? { x: e.physics.body.position.x, z: e.physics.body.position.z, speed: e.physics.speed } : null;
    });
  const start = (await robber())!;
  await advanceTime(page, 3000);
  const later = (await robber())!;
  expect(Math.hypot(later.x - start.x, later.z - start.z)).toBeGreaterThan(15);
  // Wrecked: it pulls over and the robbers are caught.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    game.vehicles.find((v) => v.mission)!.condition = 20;
  });
  for (let i = 0; i < 20 && (await robber()); i++) await advanceTime(page, 500);
  expect(await robber()).toBeNull();
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.progress.missions.getaway)).toBe(1);
});

test("Chief Ruiz's fire: the fire engine's lights and siren, and its water cannon cools the flames", async ({ page, browserName }) => {
  test.setTimeout(200_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 300);
  const ruiz = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.map.ruiz);
  await page.evaluate((r) => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    game.travel({ x: r.x + 1.5, z: r.z, yaw: Math.PI / 2 });
  }, ruiz);
  await advanceTime(page, 600);
  await agree(page, 'Chief Ruiz', "Let's roll!");
  await advanceTime(page, 200);
  await expect(page.locator('#objective')).toHaveText(/Put out the fire · 3 patches burning/);
  // Into the fire engine, lights and siren on.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('fire-engine', -1));
  });
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('Fire engine');
  await page.keyboard.press('l');
  await advanceTime(page, 200);
  await expect(page.locator('#prompt')).toContainText('Lights and siren on');
  // Parked short of the fire, facing it, where the cannon's stream comes down on it.
  const heat = () => page.evaluate(() => (window as unknown as { simulator: { fires: { burning: { heat: number }[] } } }).simulator.fires.burning.reduce((s, p) => s + p.heat, 0));
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    const fire = activities.objective(game)!.target!;
    const yaw = 0.7;
    const car = game.car!;
    car.place(game.world, fire.x + Math.sin(yaw) * 29, fire.z + Math.cos(yaw) * 29, yaw);
    game.lookYaw = 0;
    game.lookPitch = 0;
  });
  await advanceTime(page, 500);
  const hot = await heat();
  expect(hot).toBe(300);
  await page.mouse.down();
  await advanceTime(page, 4000);
  await page.mouse.up();
  expect(await heat()).toBeLessThan(hot);
  // The water shows as droplets arcing from the nozzle.
  expect(await page.evaluate(() => (window as unknown as { simulator: { fireActors: { drawn: number } } }).simulator.fireActors.drawn)).toBeGreaterThan(0);
});
