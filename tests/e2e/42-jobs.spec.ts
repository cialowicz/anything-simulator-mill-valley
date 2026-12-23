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
  await expect(page.locator('#objective')).toHaveText(/Pick up Mrs\. Abernathy · .* · 2 \/ 5/);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.progress.taxi.runs)).toBe(1);
  // The second is a regular, with a cake, and a tip if it gets there (specs/42-jobs.md#regulars).
  const goal = () => page.evaluate(() => {
    const { activities, game } = (window as unknown as { simulator: Sim }).simulator;
    return activities.objective(game)!.target!;
  });
  await parkAt(page, await goal());
  await expect(page.locator('#objective')).toHaveText(/Drive Mrs\. Abernathy to .* · cake 100% · .* · 2 \/ 5/);
  await parkAt(page, await goal());
  await expect(page.locator('#objective')).toHaveText(/Pick up Dex · .* · 3 \/ 5/);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.progress)).toMatchObject({ taxi: { runs: 2, stars: 8 }, regulars: { taxi: 1 } });
  // Dex wants a car followed: a real one, pulling out near by.
  await parkAt(page, await goal());
  await expect(page.locator('#objective')).toHaveText(/Follow that car · .* · 3 \/ 5/);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.vehicles.filter((v) => v.mission).length)).toBe(1);
  await page.keyboard.press('x');
  await page.keyboard.press('x');
  await advanceTime(page, 200);
  await page.keyboard.press('j');
  await advanceTime(page, 100);
  await expect(page.locator('#journal-errands')).toContainText('2 fares driven');
});

test('drop a crate for Jo: the C-130 over the zone, ramp open, and Q pushes it out under its parachute', async ({ page, browserName }) => {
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
  for (let i = 0; i < 20 && (await page.locator('#prompt').textContent()) !== 'Q · Drop the crate'; i++) await advanceTime(page, 300);
  await expect(page.locator('#prompt')).toHaveText('Q · Drop the crate');
  await page.keyboard.press('q');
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
  // It used to end up wedged between houses: it's still going well, on the road, a good way on.
  await advanceTime(page, 12_000);
  const onward = (await robber())!;
  expect(Math.hypot(onward.x - later.x, onward.z - later.z)).toBeGreaterThan(80);
  expect(onward.speed).toBeGreaterThan(4);
  expect(
    await page.evaluate(({ x, z }) => (window as unknown as { simulator: Sim }).simulator.game.world.ground(x, z, 1000).surface, onward),
  ).toBe('pavement');
  // Wrecked: it pulls over and the robbers are caught.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    game.vehicles.find((v) => v.mission)!.condition = 20;
  });
  for (let i = 0; i < 20 && (await robber()); i++) await advanceTime(page, 500);
  expect(await robber()).toBeNull();
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.progress.missions.getaway)).toBe(1);
});

// Hitting someone in the police cruiser got you chased, and being busted ended the mission.
test("running someone down in the police cruiser on the sergeant's mission: no chase, and the mission goes on", async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
    const o = activities.map.ortiz;
    game.travel({ x: o.x + 1.5, z: o.z, yaw: Math.PI / 2 });
  });
  await advanceTime(page, 600);
  await agree(page, 'Sergeant Ogden', "I'm on it!");
  await advanceTime(page, 200);
  await expect(page.locator('#objective')).toHaveText(/Getaway · stop the black sports car/);
  // Into the cruiser parked nearest, with E.
  const cruiser = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.walker;
    const far = (v: { physics: { body: { position: { x: number; z: number } } } }) => Math.hypot(v.physics.body.position.x - w.x, v.physics.body.position.z - w.z);
    const e = game.vehicles.filter((v) => v.model === 'police' && !v.pursuer).sort((a, b) => far(a) - far(b))[0];
    Object.assign(w, game.entryPoint(e.id, -1));
    return e.id;
  });
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.mode)).toBe(cruiser);
  // An officer from the station's door, right in front of the moving cruiser: the worst there is to hit.
  const down = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const b = game.car!.body;
    const officer = game.police!.officers[0];
    const ahead = b.position.add(b.forward.scale(3));
    Object.assign(officer, { x: ahead.x, y: b.position.y - 0.5, z: ahead.z });
    b.wake();
    b.velocity = b.forward.scale(10);
    for (let i = 0; i < 30 && officer.down <= 0; i++) game.step(1 / 60, new Set());
    return officer.down;
  });
  expect(down).toBeGreaterThan(0);
  await advanceTime(page, 1000);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.wanted!.state)).toBe('clear');
  await expect(page.locator('#objective')).toHaveText(/Getaway · stop the black sports car/);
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

test("Captain Hollis's wildfire on a clear day: the wildland engine's cannon knocks it down until it's contained", async ({ page, browserName }) => {
  test.setTimeout(200_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&weather=clear&season=summer');
  await skipDrawing(page);
  await advanceTime(page, 300);
  const hollis = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.map.hollis);
  await page.evaluate((h) => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    game.travel({ x: h.x + 1.5, z: h.z, yaw: Math.PI / 2 });
  }, hollis);
  await advanceTime(page, 600);
  await agree(page, 'Captain Hollis', "I'm on it!");
  await advanceTime(page, 200);
  await expect(page.locator('#objective')).toHaveText(/Contain the wildfire · 5 burning · 0 \/ 60 burned/);
  // Into the wildland engine, lights and siren on.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('wildland-engine', -1));
  });
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('Wildland engine');
  await page.keyboard.press('l');
  await advanceTime(page, 200);
  await expect(page.locator('#prompt')).toContainText('Lights and siren on');
  // On the road nearest the fire, facing it: the slope beside it is too steep to stop on.
  const heat = () => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.wildfire?.burning.reduce((s, p) => s + p.heat, 0) ?? 0);
  const burning = () => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.running?.kind === 'wildfire');
  await page.evaluate(() => {
    const { game, world, activities } = (window as unknown as { simulator: Sim }).simulator;
    const hot = activities.wildfire!.hottest()!;
    let best = { x: hot.x, z: hot.z },
      d = Infinity;
    // A road or fire road (kinds up to Track), not a footpath.
    for (const e of world.edges.filter((e) => e.kind <= 6))
      for (const q of e.points) {
        const k = Math.hypot(q.x - hot.x, q.z - hot.z);
        if (k > 15 && k < d) [best, d] = [q, k];
      }
    game.car!.place(world, best.x, best.z, Math.atan2(best.x - hot.x, best.z - hot.z));
  });
  await advanceTime(page, 2000);
  /** The pitch that last landed on a patch: the next sweep starts there. */
  let good = -0.1;
  /** Turns the cannon toward the nearest patch, and sweeps it up and down from the last good pitch until the stream cools it. */
  const knockDown = async () => {
    const target = await page.evaluate(() => {
      const { game, activities } = (window as unknown as { simulator: Sim }).simulator;
      const b = game.car!.body;
      const near = activities.wildfire!.burning.sort((p, q) => Math.hypot(p.x - b.position.x, p.z - b.position.z) - Math.hypot(q.x - b.position.x, q.z - b.position.z))[0];
      const d = b.orientation.unrotate(new (b.position.constructor as new (x: number, y: number, z: number) => typeof b.position)(near.x - b.position.x, 0, near.z - b.position.z));
      game.lookYaw = Math.atan2(-d.x, -d.z);
      return near.id;
    });
    // The handbrake on, so the engine doesn't roll down the slope while it sprays.
    await page.keyboard.down('Space');
    const pitches = Array.from({ length: 16 }, (_, i) => -0.3 + i * 0.05).sort((a, b) => Math.abs(a - good) - Math.abs(b - good));
    for (const pitch of pitches) {
      const before = await heat();
      await page.evaluate((p) => ((window as unknown as { simulator: Sim }).simulator.game.lookPitch = p), pitch);
      await page.mouse.down();
      await advanceTime(page, 1500);
      await page.mouse.up();
      // A patch with less than 20 heat can go out without a large drop in total heat.
      const out = await page.evaluate(
        (id) => !(window as unknown as { simulator: Sim }).simulator.activities.wildfire?.burning.some((p) => p.id === id),
        target,
      );
      if (out || (await heat()) < before - 20) {
        good = pitch;
        await page.keyboard.up('Space');
        return true;
      }
    }
    await page.keyboard.up('Space');
    return false;
  };
  const hot = await heat();
  expect(await knockDown()).toBe(true);
  expect(await heat()).toBeLessThan(hot);
  // Working round it patch by patch until nothing burns.
  for (let i = 0; i < 60 && (await burning()); i++) await knockDown();
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.running)).toBeNull();
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.progress.wildfires?.contained)).toBe(1);
});

test("Air Boss Vega's air attack on a clear day: board Tanker 122, and retardant held on the click puts the fire out and coats the ground", async ({ page, browserName }) => {
  test.setTimeout(200_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&weather=clear&season=summer');
  await skipDrawing(page);
  await advanceTime(page, 300);
  const vega = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.map.vega);
  // The C-130 was flown off and left 3 km away: taking the job brings it back (specs/42-jobs.md).
  const away = () =>
    page.evaluate(() => {
      const e = (window as unknown as { simulator: Sim }).simulator.game.entry('cargo')!;
      return Math.hypot(e.physics.body.position.x - e.spot.x, e.physics.body.position.z - e.spot.z);
    });
  await page.evaluate((v) => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const e = game.entry('cargo')!;
    e.physics.place(world, e.spot.x + 3000, e.spot.z, 0);
    game.travel({ x: v.x + 1.5, z: v.z, yaw: Math.PI / 2 });
  }, vega);
  await advanceTime(page, 600);
  expect(await away()).toBeGreaterThan(2000);
  // She asks which job first (specs/63-fire-season.md#danger-close).
  await page.keyboard.press('e');
  await advanceTime(page, 100);
  await expect(page.locator('#dialogue-speaker')).toHaveText('Air Boss Vega');
  await page.locator('#dialogue-choices button', { hasText: 'Air attack' }).click();
  await page.locator('#dialogue-choices button', { hasText: "Let's fly!" }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 200);
  expect(await away()).toBeLessThan(1);
  await expect(page.locator('#objective')).toHaveText(/Board Tanker 122/);
  // Its smoke column is up over Mt. Tam, kilometers off, where the patches' own fires aren't drawn (specs/42-jobs.md#wildfires).
  const column = await page.evaluate(() => {
    const { game, plume } = (window as unknown as { simulator: Sim & { plume: { drawn: { x: number; z: number; height: number; puffs: number } | null } } }).simulator;
    const d = plume.drawn;
    return d && { ...d, off: Math.hypot(d.x - game.walker.x, d.z - game.walker.z) };
  });
  expect(column).not.toBeNull();
  expect(column!.off).toBeGreaterThan(2500);
  expect(column!.height).toBeGreaterThanOrEqual(600);
  expect(column!.puffs).toBe(28);
  // Into the tanker.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('cargo', -1));
  });
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('C-130 Cal Fire tanker');
  const burning = () => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.wildfire?.burning.length ?? 0);
  const coated = () => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.wildfire?.cells().filter((c) => c.state === 'coated').length ?? 0);
  /** Sets the tanker up 60 m over the ground, 90 m short of the nearest patch and heading for it at 60 m/s, then drops on it. */
  const pass = async (check?: () => Promise<void>) => {
    await page.evaluate(() => {
      const { game, world, activities } = (window as unknown as { simulator: Sim }).simulator;
      const fire = activities.wildfire!;
      const p = game.entry('cargo')!.physics as import('../../src/physics/plane').Plane;
      const target = fire.burning.sort((a, b) => b.heat - a.heat)[0];
      // In from outside, over the hottest patch toward the fire's middle, so the drop lays a line across it.
      const mid = fire.extent();
      let dx = mid.x - target.x,
        dz = mid.z - target.z;
      const d = Math.hypot(dx, dz) || 1;
      [dx, dz] = d < 1 ? [1, 0] : [dx / d, dz / d];
      // Let go about 90 m short: that's how far it carries.
      const x = target.x - dx * 85,
        z = target.z - dz * 85;
      const yaw = Math.atan2(-dx, -dz);
      p.place(world, x, z, yaw);
      // Level, 50 m over the highest ground from here to 150 m past the patch (it's a mountainside).
      let top = -Infinity;
      for (let s = 0; s <= 240; s += 10) top = Math.max(top, world.terrain.heightAt(x + dx * s, z + dz * s));
      const Q = p.body.orientation.constructor as typeof import('../../src/physics/math').Quat;
      p.body.orientation = Q.fromYawPitchRoll(yaw);
      p.body.position = new (p.body.position.constructor as typeof import('../../src/physics/math').V3)(x, top + 50, z);
      p.body.velocity = p.body.forward.scale(60);
      p.body.angular = p.body.angular.scale(0);
      p.body.wake();
      p.airborne = true;
      p.engine = 0.7;
      p.controls = { ...p.controls, throttle: 0.7 };
    });
    await advanceTime(page, 200);
    await check?.();
    // Retardant is the tanker's primary action: hold the click (specs/59-flight-controls.md#bindings).
    await page.mouse.down();
    await advanceTime(page, 1200);
    await page.mouse.up();
    // Pull up and away, clear of the mountain, while it comes down.
    await page.evaluate(() => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      const p = game.entry('cargo')!.physics;
      p.body.position = p.body.position.add(p.body.up.scale(400));
    });
    await advanceTime(page, 5000);
  };
  const before = await burning();
  // In the air, the objective is the fire.
  await pass(() => expect(page.locator('#objective')).toHaveText(/Air attack · \d+ burning · 0 \/ 60 burned · Hold click to drop retardant/));
  expect(await coated()).toBeGreaterThan(0);
  const running = () => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.running?.kind === 'airAttack');
  if (await running()) expect(await burning()).toBeLessThan(before + 3);
  // Pass after pass until it's out.
  for (let i = 0; i < 30 && (await running()); i++) await pass();
  expect(await running()).toBe(false);
  const progress = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.activities.progress.airAttacks);
  expect(progress?.contained).toBe(1);
});
