import { expect, test } from '@playwright/test';
import { advanceTime, driveFor, startPlaying, skipDrawing } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  app: import('playcanvas').AppBase;
  vehicles: Map<string, unknown>;
  story: import('../../src/gameplay/story').Story;
};

test('hit an officer in front of another: wanted, a cruiser with its siren on, busted, the cell, and out again', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 300);
  // The jail cell stands by the station.
  const cell = await page.evaluate(() => {
    const { game, app } = (window as unknown as { simulator: Sim }).simulator;
    return { cell: game.wanted!.cell, drawn: !!app.root.findByName('Jail cell') };
  });
  expect(cell.cell).not.toBeNull();
  expect(cell.drawn).toBe(true);

  // Bat in hand, right in front of the first officer on duty, the second beside them.
  await page.keyboard.press('1');
  await advanceTime(page, 160);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const o = game.police!.officers[0];
    // The officer faces the street (yaw); stand 1.2 m in front of them, facing them.
    Object.assign(game.walker, { x: o.x - Math.sin(o.yaw) * 1.2, z: o.z - Math.cos(o.yaw) * 1.2, y: o.y, yaw: o.yaw + Math.PI });
  });
  await advanceTime(page, 200);
  await page.mouse.down();
  await advanceTime(page, 100);
  await page.mouse.up();
  await advanceTime(page, 300);
  const hit = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.police!.officers[0].down);
  expect(hit).toBeGreaterThan(0);
  // Knocked out: a police takedown, straight to three stars.
  await expect(page.locator('#objective')).toHaveText(/Wanted ★★★ /);

  // A cruiser on its way, lights and siren on, drawn in the town.
  const cruiser = await page.evaluate(() => {
    const { game, vehicles } = (window as unknown as { simulator: Sim }).simulator;
    const e = game.wanted!.pursuers[0];
    return { siren: e.siren, drawn: vehicles.has(e.id), model: e.model };
  });
  expect(cruiser).toEqual({ siren: true, drawn: true, model: 'police' });

  // Standing still beside the police: busted.
  for (let i = 0; i < 20 && !(await page.locator('#prompt').textContent())?.includes('Busted!'); i++) await advanceTime(page, 300);
  await expect(page.locator('#prompt')).toContainText('Busted!');
  await expect(page.locator('#objective')).toHaveText(/In jail · 0:5\d|In jail · 1:00/);
  const inside = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const c = game.wanted!.cell!;
    return Math.hypot(game.walker.x - c.x, game.walker.z - c.z);
  });
  expect(inside).toBeLessThan(2.2);
  // Walking at the bars gets you nowhere.
  await driveFor(page, ['w'], 1500);
  const stillInside = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const c = game.wanted!.cell!;
    return Math.hypot(game.walker.x - c.x, game.walker.z - c.z);
  });
  expect(stillInside).toBeLessThan(2.2);

  // The minute nearly up (rather than waiting it out): the door opens and you walk free.
  await page.evaluate(() => {
    (window as unknown as { simulator: Sim }).simulator.game.wanted!.jailLeft = 0.5;
  });
  await advanceTime(page, 800);
  await expect(page.locator('#prompt')).toContainText('Free to go');
  await expect(page.locator('#objective')).not.toHaveText(/In jail/);
  await driveFor(page, ['w'], 1500);
  const out = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const c = game.wanted!.cell!;
    return Math.hypot(game.walker.x - c.x, game.walker.z - c.z);
  });
  expect(out).toBeGreaterThan(3);
});

test('at four stars, hiding takes far longer: the goal line counts down from 60 s', async ({ page, browserName }) => {
  test.setTimeout(90_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 300);
  // Wanted at ★★★★ (two police takedowns).
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    game.wanted!.startChase(game);
    game.wanted!.takedowns = 2;
  });
  // Once they've lost sight of you (seen, a far-off cruiser is brought in on a road near you)…
  for (let i = 0; i < 20 && !(await page.locator('#objective').textContent())?.includes('Hidden'); i++) await advanceTime(page, 250);
  await expect(page.locator('#objective')).toHaveText(/Wanted ★★★★ · Hidden/);
  // …off on a road more than a kilometre away, far from any cop.
  const moved = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.wanted!;
    const me = game.walker;
    const cops = game.police?.officers ?? [];
    const spot = w.roads
      .around(me.x, me.z, 1000, 1400)
      .find((p) => cops.every((o) => Math.hypot(o.x - p.x, o.z - p.z) > 300) && w.pursuers.every((e) => Math.hypot(e.physics.body.position.x - p.x, e.physics.body.position.z - p.z) > 500));
    if (!spot) return false;
    game.placeWalker(spot);
    game.center();
    return true;
  });
  expect(moved).toBe(true);
  // Before the first tip-off (10 s hidden): counting down from a minute.
  await advanceTime(page, 1000);
  await expect(page.locator('#objective')).toHaveText(/Wanted ★★★★ · Hidden: (60|5\d) s/);
  await advanceTime(page, 2000);
  await expect(page.locator('#objective')).toHaveText(/Wanted ★★★★ · Hidden: 5\d s/);
});

test('at five stars the military comes in: Humvees, Apaches and Spooky, and the goal line says hold out', async ({ page, browserName }) => {
  test.setTimeout(90_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 300);
  // Wanted, with twelve police takedowns: ★★★★★.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    game.wanted!.startChase(game);
    game.wanted!.takedowns = 12;
  });
  await advanceTime(page, 500);
  await expect(page.locator('#objective')).toHaveText(/Wanted ★★★★★ · Hold out [34]:\d\d/);
  // Drawn in the town: three Humvees after you, two Apaches and Spooky in the air.
  const force = await page.evaluate(() => {
    const { game, vehicles } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.wanted!;
    const air = w.strike!.air;
    const ground = (e: (typeof air)[number]) => game.world.ground(e.physics.body.position.x, e.physics.body.position.z, 1e4).y;
    return {
      humvees: w.pursuers.filter((e) => e.model === 'humvee' && vehicles.has(e.id)).length,
      apaches: air.filter((e) => e.model === 'apache' && vehicles.has(e.id) && e.physics.body.position.y > ground(e) + 20).length,
      spooky: air.filter((e) => e.model === 'spooky' && vehicles.has(e.id) && e.physics.body.position.y > ground(e) + 200).length,
    };
  });
  expect(force).toEqual({ humvees: 3, apaches: 2, spooky: 1 });
});

// Cruisers blown up by shells never counted, so a tank never got past the stars it had.
test('a rampage in the tank: wrecking a car is a chase, and twelve cruisers shelled bring five stars', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 300);
  // Into the tank at the police station, the officers at its door looking on.
  const tank = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const o = game.police!.officers[0];
    const far = (v: (typeof game.vehicles)[number]) => Math.hypot(v.physics.body.position.x - o.x, v.physics.body.position.z - o.z);
    const e = game.vehicles.filter((v) => v.model === 'tank').sort((a, b) => far(a) - far(b))[0];
    const door = game.entryPoint(e.id, -1);
    game.travel({ x: door.x, z: door.z, yaw: 0 });
    return e.id;
  });
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.mode)).toBe(tank);
  // The cannon's shell bursting on each cruiser that comes, one after another.
  const takedowns = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.wanted!;
    game.offense('takedown');
    const seen = [w.takedowns];
    for (let i = 0; i < 3000 && w.stars < 5 && w.state === 'chase'; i++) {
      const e = w.pursuers[0];
      if (e && i % 15 === 0) game.blast(e.physics.body.position, { radius: 9, damage: 400, shove: 14 }, { shell: true });
      game.step(1 / 60, new Set());
      if (w.takedowns !== seen[seen.length - 1]) seen.push(w.takedowns);
    }
    return seen;
  });
  expect(takedowns[0]).toBe(1);
  expect(takedowns[takedowns.length - 1]).toBeGreaterThanOrEqual(12);
  await advanceTime(page, 300);
  await expect(page.locator('#objective')).toHaveText(/Wanted ★★★★★ · Hold out/);
});

test('on a story mission, honking at a one-star chase gets you off: official mayoral business', async ({ page, browserName }) => {
  test.setTimeout(90_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 300);
  // Checking the sightings for the mayor, in your car 12 m in front of an officer on duty, chased.
  await page.evaluate(() => {
    const { game, story } = (window as unknown as { simulator: Sim }).simulator;
    story.progress.step = 'scout';
    const id = game.layout.yours;
    Object.assign(game.walker, game.entryPoint(id, -1));
    game.interact();
    const o = game.police!.officers[0];
    game.current!.physics.place(game.world, o.x - Math.sin(o.yaw) * 12, o.z - Math.cos(o.yaw) * 12, o.yaw);
    game.wanted!.startChase(game);
  });
  await advanceTime(page, 500);
  await expect(page.locator('#prompt')).toContainText('Honk');
  await expect(page.locator('#objective')).toHaveText(/Wanted ★ · Honk: official business/);
  await page.keyboard.press('h');
  await advanceTime(page, 200);
  await expect(page.locator('#prompt')).toContainText('official mayoral business');
  await expect(page.locator('#objective')).not.toHaveText(/Wanted/);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.wanted!.state)).toBe('clear');
});

test('trouble nobody from the police sees: someone calls them, and two quiet cruisers come to look', async ({ page, browserName }) => {
  test.setTimeout(90_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 300);
  // Two townspeople hit, 2 s apart, with nobody from the police about.
  const hit = () => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.offense('person'));
  await hit();
  await advanceTime(page, 2100);
  await hit();
  await advanceTime(page, 300);
  await expect(page.locator('#prompt')).toContainText('Someone called the police!');
  const came = await page.evaluate(() => {
    const { game, vehicles } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.wanted!;
    return { state: w.state, cruisers: w.responders.map((e) => ({ model: e.model, siren: e.siren, drawn: vehicles.has(e.id) })) };
  });
  expect(came).toEqual({
    state: 'clear',
    cruisers: [
      { model: 'police', siren: false, drawn: true },
      { model: 'police', siren: false, drawn: true },
    ],
  });
});

// A time trial past a patrol car ended in a chase.
test('a time trial: not with the police after you, and once you’re racing they leave you alone', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 300);
  type Racing = Sim & { activities: import('../../src/gameplay/activities').Activities };
  const now = () =>
    page.evaluate(() => {
      const { game, activities } = (window as unknown as { simulator: Racing }).simulator;
      return { police: game.wanted!.state, running: activities.running?.kind ?? null };
    });
  // In your car, in the Miller Avenue Sprint's start gate, wanted.
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: Racing }).simulator;
    const { start } = activities.map.trials[0];
    Object.assign(game.walker, game.entryPoint(game.layout.yours, -1));
    game.interact();
    game.current!.physics.place(game.world, start.x, start.z, Math.atan2(-start.dx, -start.dz));
    game.wanted!.startChase(game);
  });
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  await expect(page.locator('#prompt')).toContainText('Not with the police after you');
  expect(await now()).toEqual({ police: 'chase', running: null });

  // The police gone, E starts it.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Racing }).simulator;
    game.wanted!.callOff(game);
  });
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 5000);
  await expect(page.locator('#objective')).toContainText('Miller Avenue Sprint · 0:0');
  // Racing, going for the police themselves brings nobody.
  const ram = () => page.evaluate(() => (window as unknown as { simulator: Racing }).simulator.game.offense('police'));
  await ram();
  await advanceTime(page, 300);
  expect(await now()).toEqual({ police: 'clear', running: 'trial' });
  await expect(page.locator('#objective')).not.toContainText('Wanted');

  // The race over, it does.
  await page.evaluate(() => {
    const { game, activities } = (window as unknown as { simulator: Racing }).simulator;
    activities.quit(game, 'Ended');
  });
  await advanceTime(page, 100);
  await ram();
  await advanceTime(page, 300);
  expect(await now()).toEqual({ police: 'chase', running: null });
  await expect(page.locator('#objective')).toContainText('Wanted ★');
});
