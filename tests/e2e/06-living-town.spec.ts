import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, jumpTo, startPlaying, skipDrawing } from './controls';

test.use({ deviceScaleFactor: 0.5 });

test('cars, people and airplanes are out and about downtown', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await skipDrawing(page);
  await advanceTime(page, 5000);
  const counts = await page.evaluate(() => {
    const { game, traffic } = (window as unknown as {
      simulator: {
        game: import('../../src/gameplay/simulation').Simulation;
        traffic: import('../../src/gameplay/traffic').Traffic;
      };
    }).simulator;
    const p = game.active;
    const near = (o: { x: number; z: number }) => Math.hypot(o.x - p.x, o.z - p.z) < 150;
    return {
      cars: traffic.cars.filter(near).length,
      moving: traffic.cars.filter((c) => c.speed > 1).length,
      people: traffic.people.filter(near).length,
      planesAloft: traffic.air!.planes.filter((a: { y: number }) => a.y > 50).length,
    };
  });
  expect(counts.cars).toBeGreaterThanOrEqual(1);
  expect(counts.moving).toBeGreaterThan(5);
  expect(counts.people).toBeGreaterThanOrEqual(1);
  expect(counts.planesAloft).toBeGreaterThanOrEqual(1);
});

test('as busy as its roads: the whole town downtown, and only a few cars and people out by Duxbury Point Light', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await skipDrawing(page);
  await advanceTime(page, 2000);
  const counts = () =>
    page.evaluate(() => {
      const { traffic } = (window as unknown as { simulator: { traffic: import('../../src/gameplay/traffic').Traffic } }).simulator;
      return { cars: traffic.cars.length, people: traffic.people.length, most: traffic.options.cars };
    });
  const downtown = await counts();
  expect(downtown.cars).toBeGreaterThanOrEqual(downtown.most - 1);
  expect(downtown.people).toBeGreaterThanOrEqual(78);
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Duxbury Point Light');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 2000);
  const light = await counts();
  expect(light.cars).toBeLessThanOrEqual(8);
  expect(light.people).toBeLessThanOrEqual(16);
});

test('out on the open Pacific, far from every road, the town keeps up without slowing the game', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await skipDrawing(page);
  await advanceTime(page, 1000);
  type Sim = {
    game: import('../../src/gameplay/simulation').Simulation;
    traffic: import('../../src/gameplay/traffic').Traffic;
    world: import('../../src/world/map').MillValley;
  };
  // Swimming 8 km west of downtown, miles from the nearest road.
  const depth = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const sea = { x: -8400, z: 3500 };
    (window as unknown as { home: { x: number; z: number } }).home = { x: game.walker.x, z: game.walker.z };
    Object.assign(game.walker, { x: sea.x, y: 0, z: sea.z, vy: 0 });
    return -world.terrain.heightAt(sea.x, sea.z);
  });
  expect(depth).toBeGreaterThan(5);
  // The page's clock is the test's, so time the steps from outside.
  const steps = 120;
  const start = Date.now();
  const cars = await page.evaluate((steps) => {
    const { game, traffic } = (window as unknown as { simulator: Sim }).simulator;
    for (let i = 0; i < steps; i++) game.step(1 / 60, new Set());
    return traffic.cars.length;
  }, steps);
  // A step stays quick: looking for respawn spots no longer scans every road for every car.
  expect((Date.now() - start) / steps).toBeLessThan(8);
  // Back downtown, the traffic comes back around you.
  const near = await page.evaluate(() => {
    const { game, traffic, world } = (window as unknown as { simulator: Sim }).simulator;
    const home = (window as unknown as { home: { x: number; z: number } }).home;
    Object.assign(game.walker, { x: home.x, y: world.terrain.heightAt(home.x, home.z), z: home.z, vy: 0 });
    for (let i = 0; i < 60; i++) game.step(1 / 60, new Set());
    return traffic.cars.filter((c) => Math.hypot(c.x - home.x, c.z - home.z) < 900).length;
  });
  expect(near).toBeGreaterThanOrEqual(0.8 * cars);
});

test('downtown traffic keeps to one-way streets and to its lanes', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName);
  await skipDrawing(page);
  type Sim = { traffic: import('../../src/gameplay/traffic').Traffic };
  let checked = 0;
  for (let i = 0; i < 4; i++) {
    await advanceTime(page, 5000);
    const cars = await page.evaluate(() => {
      const { traffic } = (window as unknown as { simulator: Sim }).simulator;
      return traffic.cars.map((c) => {
        const p = traffic.lanePoint(c);
        return {
          backward: c.edge.oneway && !c.forward,
          offLane: !c.turning && Math.abs(c.avoid) < 0.01 ? Math.hypot(p.x - c.x, p.z - c.z) : 0,
          lanes: c.edge.lanes[c.forward ? 0 : 1],
          laneIndex: c.laneIndex,
        };
      });
    });
    for (const c of cars) {
      expect(c.backward).toBe(false);
      expect(c.offLane).toBeLessThan(0.5);
      expect(c.laneIndex).toBeLessThan(Math.max(1, c.lanes));
      checked++;
    }
  }
  expect(checked).toBeGreaterThan(100);
});

test('a car in traffic pulls over to the right for a police cruiser coming up behind with its lights and siren on', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName);
  await skipDrawing(page);
  await advanceTime(page, 300);
  type Sim = { traffic: import('../../src/gameplay/traffic').Traffic; game: import('../../src/gameplay/simulation').Simulation };
  // Into a cruiser at the station.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('police-0', -1));
  });
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await page.keyboard.press('l');
  await advanceTime(page, 100);
  // Behind the nearest car in traffic that's driving along a straight stretch, 30 m back in its lane.
  const id = await page.evaluate(() => {
    const { traffic, game } = (window as unknown as { simulator: Sim }).simulator;
    const me = game.car!.body.position;
    const cars = traffic.cars
      .filter((c) => !c.turn && !c.siren && c.s > 40 && c.edge.length - c.s > 60 && c.speed > 3)
      .sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z));
    const car = cars[0];
    const at = traffic.pointAt(car.edge, car.forward, car.s - 30, car.lane);
    game.car!.place(game.world, at.x, at.z, car.yaw);
    return car.id;
  });
  await advanceTime(page, 3000);
  const car = await page.evaluate((id) => {
    const c = (window as unknown as { simulator: Sim }).simulator.traffic.cars.find((x) => x.id === id)!;
    return { speed: c.speed, avoid: c.avoid };
  }, id);
  expect(car.speed).toBeLessThan(1.5);
  expect(car.avoid).toBeGreaterThan(0.8);
});

test('city buses and a school bus run in traffic, with bus stops by the big roads', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await skipDrawing(page);
  await advanceTime(page, 2000);
  type Sim = { traffic: import('../../src/gameplay/traffic').Traffic; app: import('playcanvas').AppBase };
  const seen = await page.evaluate(() => {
    const { traffic, app } = (window as unknown as { simulator: Sim }).simulator;
    return {
      buses: traffic.cars.filter((c) => c.style === 'bus').length,
      school: traffic.cars.filter((c) => c.style === 'schoolBus').length,
      stops: traffic.busStops.length,
      signs: app.root.find((e) => e.name === 'Bus stop').length,
    };
  });
  expect(seen.buses).toBeGreaterThanOrEqual(1);
  expect(seen.school).toBe(1);
  expect(seen.stops).toBeGreaterThan(20);
  expect(seen.signs).toBeGreaterThan(0);
});

test('now and then a parked car pulls out into traffic, leaving its spot empty', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await skipDrawing(page);
  await advanceTime(page, 1000);
  type Sim = {
    game: import('../../src/gameplay/simulation').Simulation;
    traffic: import('../../src/gameplay/traffic').Traffic;
    world: import('../../src/world/map').MillValley;
  };
  // Stand where at least one curb-parked car sits in the 70–160 m pull-out ring.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const me = game.active;
    const hasCurb = game.parked.some((p) => {
      const d = Math.hypot(p.x - me.x, p.z - me.z);
      return p.where === 'curb' && d >= 70 && d <= 160 && !game.parkedLive.has(p.id);
    });
    if (!hasCurb) {
      const curb = game.parked.filter((p) => p.where === 'curb').sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0];
      const d = Math.hypot(curb.x - me.x, curb.z - me.z) || 1;
      const x = curb.x - ((curb.x - me.x) / d) * 100,
        z = curb.z - ((curb.z - me.z) / d) * 100;
      Object.assign(game.walker, { x, z, y: world.ground(x, z, 1e4).y });
    }
  });
  // The dice fall right for one moment.
  await page.evaluate(() => {
    const random = Math.random;
    (window as unknown as { realRandom: () => number }).realRandom = random;
    Math.random = () => 0;
  });
  await advanceTime(page, 700);
  await page.evaluate(() => {
    Math.random = (window as unknown as { realRandom: () => number }).realRandom;
  });
  const away = await page.evaluate(() => {
    const { game, traffic } = (window as unknown as { simulator: Sim }).simulator;
    const [id] = [...game.parkedAway.keys()];
    const spot = game.parked.find((p) => p.id === id);
    return {
      count: game.parkedAway.size,
      drawn: id === undefined || !game.parkedLive.has(id),
      inTraffic: Boolean(spot && traffic.cars.some((c) => c.style === spot.style && c.paint === spot.paint)),
    };
  });
  expect(away.count).toBeGreaterThan(0);
  expect(away.drawn).toBe(false);
  expect(away.inTraffic).toBe(true);
  await advanceTime(page, 3000);
});

// Audit AI4: drivers waited for good behind you sitting in your car (specs/06-living-town.md#your-cars).
test('a driver held up behind you stopped in your car honks, waits, then goes round you', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName);
  await skipDrawing(page);
  await advanceTime(page, 1000);
  type Sim = {
    game: import('../../src/gameplay/simulation').Simulation;
    traffic: import('../../src/gameplay/traffic').Traffic;
  };
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('sport', -1));
  });
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.mode)).toBe('sport');
  // The nearest straight, level two-way street with a lane each way, 160 m or more: you stop
  // halfway along it, and a driver comes up behind you, the street otherwise clear.
  const placed = await page.evaluate(() => {
    const { game, traffic } = (window as unknown as { simulator: Sim }).simulator;
    const me = game.active;
    const edges = traffic.network.edges.filter((e) => {
      const a = e.points[0],
        b = e.points[e.points.length - 1];
      return !e.oneway && !e.deck && e.lanes[0] === 1 && e.lanes[1] === 1 && e.length > 160 && e.length < 500 && Math.hypot(b.x - a.x, b.z - a.z) > 0.98 * e.length;
    });
    const mid = (e: (typeof edges)[number]) => e.points[Math.floor(e.points.length / 2)];
    edges.sort((a, b) => Math.hypot(mid(a).x - me.x, mid(a).z - me.z) - Math.hypot(mid(b).x - me.x, mid(b).z - me.z));
    for (const edge of edges) {
      const s = edge.length / 2;
      for (const c of [...traffic.cars]) if (c.edge === edge) traffic.removeCar(c.id);
      // Where a car would be, in the lane, halfway along: your car goes there.
      const probe = traffic.addCar(edge, true, s, 'cautious');
      traffic.place(probe);
      const at = { x: probe.x, z: probe.z, yaw: probe.yaw };
      traffic.removeCar(probe.id);
      if (!game.placeVehicle(at.x, at.z, at.yaw)) continue;
      const car = traffic.addCar(edge, true, s - 45, 'cautious');
      return { id: car.id, edge: edge.index, s };
    }
    return null;
  });
  expect(placed).not.toBeNull();
  const driver = () =>
    page.evaluate((id) => {
      const { traffic } = (window as unknown as { simulator: Sim }).simulator;
      const c = traffic.cars.find((c) => c.id === id);
      return c ? { edge: c.edge.index, s: c.s, speed: c.speed } : null;
    }, placed!.id);
  // Within 10 s it has stopped behind you, honking.
  let held = false;
  for (let i = 0; i < 20 && !held; i++) {
    await advanceTime(page, 500);
    const now = await driver();
    held = !!now && now.edge === placed!.edge && now.s < placed!.s - 4 && now.speed < 0.2;
  }
  expect(held).toBe(true);
  // Within 30 s more it has gone round you and on past.
  let past = false;
  for (let i = 0; i < 30 && !past; i++) {
    await advanceTime(page, 1000);
    const now = await driver();
    past = !now || now.edge !== placed!.edge || now.s > placed!.s + 10;
  }
  expect(past).toBe(true);
});

test('downtown, townspeople are headed places: shops, cafés and parks nearby', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await skipDrawing(page);
  await advanceTime(page, 3000);
  type Sim = { traffic: import('../../src/gameplay/traffic').Traffic };
  const seen = await page.evaluate(() => {
    const { traffic } = (window as unknown as { simulator: Sim }).simulator;
    const headed = traffic.people.filter((p) => p.dest && Math.hypot(p.dest.x - p.x, p.dest.z - p.z) < 600);
    return { people: traffic.people.length, headed: headed.length };
  });
  expect(seen.people).toBeGreaterThan(20);
  expect(seen.headed / seen.people).toBeGreaterThan(0.5);
});

test('an airplane shot down goes down burning, blows up and is gone from the sky until a new one comes', async ({ page, browserName }) => {
  // Falling 100–300 m takes a while in game time, with the town's traffic running.
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low');
  await skipDrawing(page);
  await advanceTime(page, 500);
  type Air = {
    game: import('../../src/gameplay/simulation').Simulation;
    traffic: import('../../src/gameplay/traffic').Traffic;
    app: import('playcanvas').AppBase;
  };
  // A round from 100 m off its side, as a gun's would go, at the lowest airplane well up in the air (a quick fall).
  const hit = await page.evaluate(() => {
    const { game, traffic } = (window as unknown as { simulator: Air }).simulator;
    const planes = traffic.air!.planes;
    const ground = (q: { x: number; y: number; z: number }) => q.y - Math.max(game.world.ground(q.x, q.z, q.y).y, game.world.waterLevel);
    const i = planes.map((_, k) => k).filter((k) => ground(planes[k]) > 80).sort((a, b) => planes[a].y - planes[b].y)[0];
    const p = planes[i];
    // The game's own vector, from any vehicle's position.
    const V3 = game.vehicles[0].physics.body.position.constructor as new (x: number, y: number, z: number) => import('../../src/physics/math').V3;
    const side = new V3(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
    const from = new V3(p.x, p.y, p.z).addScaled(side, 100);
    const h = game.raycast(from, side.scale(-1), 300);
    h?.target?.hit(200, { x: 0, z: 0 }, h.point, false, 'pistol');
    // Note every blast from here on.
    const booms: { x: number; y: number; z: number }[] = [];
    const blast = game.blast.bind(game);
    game.blast = (at, ...rest) => (booms.push({ x: at.x, y: at.y, z: at.z }), blast(at, ...rest));
    (window as unknown as { booms: typeof booms }).booms = booms;
    return { i, ref: h?.target?.ref ?? null, state: p.state };
  });
  expect(hit.ref).toEqual({ on: 'plane', id: hit.i });
  expect(hit.state).toBe('down');
  const look = () =>
    page.evaluate((i) => {
      const { traffic, app } = (window as unknown as { simulator: Air }).simulator;
      const p = traffic.air!.planes[i];
      return { state: p.state, drawn: app.root.findByName('npc-plane-' + i)!.enabled, puffs: app.root.find((e) => e.name === 'Puff').length };
    }, hit.i);
  await advanceTime(page, 1000);
  const falling = await look();
  expect(falling).toMatchObject({ state: 'down', drawn: true });
  expect(falling.puffs).toBeGreaterThan(5);
  let now = falling;
  for (let k = 0; k < 30 && now.state === 'down'; k++) {
    await advanceTime(page, 1000);
    now = await look();
  }
  expect(now).toMatchObject({ state: 'gone', drawn: false });
  // It blew up where it came down.
  const where = await page.evaluate((i) => {
    const p = (window as unknown as { simulator: Air }).simulator.traffic.air!.planes[i];
    const booms = (window as unknown as { booms: { x: number; z: number }[] }).booms;
    return Math.min(...booms.map((b) => Math.hypot(b.x - p.x, b.z - p.z)));
  }, hit.i);
  expect(where).toBeLessThan(5);
});
