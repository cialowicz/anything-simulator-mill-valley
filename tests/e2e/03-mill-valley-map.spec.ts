import { expect, test } from '@playwright/test';
import { advanceTime, captureMouse, driveFor, jumpTo, startPlaying, state, skipDrawing } from './controls';

test.use({ deviceScaleFactor: 0.5 });

test('start downtown and jump to each landmark from the pause menu', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName);
  await skipDrawing(page);
  await advanceTime(page, 160);
  await expect(page.locator('#location')).toHaveText(/Miller Avenue|Throckmorton Avenue|Downtown Mill Valley/);
  for (const [place, label] of [
    ['Old Railroad Grade', /^Old Railroad Grade · /],
    ['Richardson Bay Airfield', /^Richardson Bay Airfield · /],
    ['Tam Valley Elementary', /· \d/],
    ['Stinson Beach', /^Stinson Beach · /],
    ['Muir Beach', /^Muir Beach · /],
    ['Sausalito', /^Sausalito · /],
    ['Tiburon', /^Tiburon · /],
    ['Mill Valley Police Station', /· \d/],
    ['Mesozoic Mountain Landing', /^(Mesozoic Mountain|Perimeter Road) · /i],
    ['Larkspur', /· \d/],
    ['Redwood High School', /· \d/],
    ['Corte Madera Town Park', /· \d/],
    ['College of Marin', /· \d/],
    ['Vindicators Viewtower', /· \d/],
    ['Downtown Mill Valley', /Miller Avenue|Throckmorton Avenue|Downtown Mill Valley/],
  ] as const) {
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
    await page.getByRole('button', { name: place, exact: true }).click();
    await captureMouse(page, 'Resume');
    await advanceTime(page, 240);
    await expect(page.locator('#location')).toHaveText(label);
    // A car waits nearby at every start.
    const car = await page.evaluate(() => {
      const { game } = (window as unknown as { simulator: { game: import('../../src/gameplay/simulation').Simulation } }).simulator;
      const w = game.walker;
      return Math.min(...game.vehicles.filter((e) => e.spec.kind === 'car' && !e.spec.bike).map((e) => Math.hypot(e.physics.body.position.x - w.x, e.physics.body.position.z - w.z)));
    });
    expect(car).toBeLessThan(40);
  }
  // The location panel also shows the time of day.
  await expect(page.locator('#location')).toHaveText(/ · \d{1,2}:\d\d (am|pm)$/);
  await expect(page.locator('#map')).toHaveAttribute('aria-label', /Local map, east -?\d+ ft, north -?\d+ ft/);
});

test('fast-travel to Bolinas, at the mouth of the lagoon', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Bolinas', exact: true }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 400);
  await expect(page.locator('#location')).toContainText('Bolinas');
  const s = await state(page);
  expect(s.mode).toBe('foot');
  expect(s.x).toBeLessThan(-11500);
});

test('a car runs smoothly along main roads, through the junctions that used to jolt it', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  // Realistic holds the autopilot's line along the middle of the street, where the grading is
  // measured. Default's flick handling takes the bends a meter wide, over the side streets' mouths.
  await startPlaying(page, browserName, '?quality=low&traffic=off&driving=realistic');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  type Sim = { game: import('../../src/gameplay/simulation').Simulation; world: import('../../src/world/map').MillValley };
  type P = { x: number; z: number };
  // Junctions where the old grading left a 50–67 cm hump or dip in the road.
  for (const [street, x, z] of [
    ['Corte Madera Avenue', 1561, -1622],
    ['Molino Avenue', 655, 897],
    ['East Strawberry Drive', 3731, 1080],
  ] as const) {
    // The street through the spot, 50 m either side, every 2 m. The car starts at one end at
    // 12 m/s, and an autopilot steers it along while W holds the throttle. Each physics step
    // records its vertical speed.
    await page.evaluate(
      ({ street, x, z }) => {
        const { game, world } = (window as unknown as { simulator: Sim }).simulator;
        const pieces = world.edges.filter((e) => e.name === street && !e.deck);
        const along = (from: P, heading: P, run: number) => {
          const out: P[] = [];
          let p = from,
            d = heading;
          for (let s = 0; s < run; s += 2) {
            // Step 2 m, then snap onto the nearest piece of the street and follow its direction.
            const q = { x: p.x + d.x * 2, z: p.z + d.z * 2 };
            let best = { x: q.x, z: q.z, dx: d.x, dz: d.z, gap: Infinity };
            for (const e of pieces)
              for (let i = 1; i < e.points.length; i++) {
                const a = e.points[i - 1],
                  b = e.points[i];
                const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
                const t = Math.max(0, Math.min(1, ((q.x - a.x) * (b.x - a.x) + (q.z - a.z) * (b.z - a.z)) / (l * l)));
                const px = a.x + (b.x - a.x) * t,
                  pz = a.z + (b.z - a.z) * t;
                const gap = Math.hypot(q.x - px, q.z - pz);
                if (gap < best.gap) {
                  const sign = (b.x - a.x) * d.x + (b.z - a.z) * d.z >= 0 ? 1 : -1;
                  best = { x: px, z: pz, dx: (sign * (b.x - a.x)) / l, dz: (sign * (b.z - a.z)) / l, gap };
                }
              }
            p = { x: best.x, z: best.z };
            d = { x: best.dx, z: best.dz };
            out.push(p);
          }
          return out;
        };
        // The street's direction at the spot.
        let dir = { x: 1, z: 0 },
          gap = Infinity;
        for (const e of pieces)
          for (let i = 1; i < e.points.length; i++) {
            const a = e.points[i - 1],
              b = e.points[i];
            const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
            const t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / (l * l)));
            const g = Math.hypot(x - a.x - (b.x - a.x) * t, z - a.z - (b.z - a.z) * t);
            if (g < gap) (gap = g), (dir = { x: (b.x - a.x) / l, z: (b.z - a.z) / l });
          }
        const back = along({ x, z }, { x: -dir.x, z: -dir.z }, 50).reverse();
        const path = [...back, { x, z }, ...along({ x, z }, dir, 50)];
        const car = game.current!.physics;
        const a = path[0],
          b = path[3];
        car.place(game.world, a.x, a.z, Math.atan2(-(b.x - a.x), -(b.z - a.z)));
        car.body.wake();
        car.body.velocity = car.body.forward.scale(12);
        const record: { time: number; vy: number; off: number }[] = [];
        let time = 0;
        const step = car.step.bind(car);
        car.step = (dt, w) => {
          // Aim 8 m ahead of the nearest point of the path.
          const pos = car.body.position;
          let near = 0;
          for (let i = 1; i < path.length; i++)
            if (Math.hypot(path[i].x - pos.x, path[i].z - pos.z) < Math.hypot(path[near].x - pos.x, path[near].z - pos.z)) near = i;
          const aim = path[Math.min(path.length - 1, near + 4)];
          const to = { x: aim.x - pos.x, z: aim.z - pos.z };
          const l = Math.hypot(to.x, to.z) || 1;
          const r = car.body.right;
          car.controls.steer = Math.max(-1, Math.min(1, (3 * (r.x * to.x + r.z * to.z)) / l));
          step(dt, w);
          time += dt;
          // Until the end of the path.
          if (near < path.length - 5) record.push({ time, vy: car.body.velocity.y, off: Math.hypot(path[near].x - pos.x, path[near].z - pos.z) });
        };
        (window as unknown as { record: typeof record }).record = record;
      },
      { street, x, z },
    );
    await driveFor(page, ['w'], 5500);
    const { worst, off } = await page.evaluate(() => {
      const car = (window as unknown as { simulator: Sim }).simulator.game.current!.physics;
      delete (car as { step?: unknown }).step;
      const record = (window as unknown as { record: { time: number; vy: number; off: number }[] }).record;
      // How much the vertical speed changes in any 40 ms, after a second to settle in.
      let worst = 0,
        off = 0;
      for (let i = 0, j = 0; i < record.length; i++) {
        while (record[i].time - record[j].time > 0.04) j++;
        if (record[i].time < 1) continue;
        worst = Math.max(worst, Math.abs(record[i].vy - record[j].vy));
        off = Math.max(off, record[i].off);
      }
      return { worst, off };
    });
    // It stayed on the street, and never jolted up or down by 0.25 m/s in 40 ms (0.6 g).
    expect(off, street).toBeLessThan(3);
    expect(worst, street).toBeLessThan(0.25);
  }
});

test("the made-up roads: over Alpine Dam's gorge on Bolinas–Fairfax Road's bridge, and Shore Drive's seawall stops a car", async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  type Sim = { game: import('../../src/gameplay/simulation').Simulation; world: import('../../src/world/map').MillValley };
  // The bridge over the gorge, straight from rim to rim, and 60 m of road past it, as one path from
  // north to south. The car starts at the deck's north end, along it, at 6 m/s (the road turns
  // sharply onto it there, on the rim, as it did onto the dam), and an autopilot steers it along,
  // holding the throttle under 12 m/s (the railings would stop it, but this is about the deck).
  const bridge = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const fb = world.edges.filter((e) => e.name === 'Fairfax-Bolinas Road');
    const deck = fb.find((e) => e.deck && e.points.some((p) => Math.hypot(p.x + 7872, p.z + 3649) < 80))!;
    // North end first (the end nearer the Meadow Club).
    const pts = deck.points[0].z < deck.points[deck.points.length - 1].z ? deck.points : [...deck.points].reverse();
    // Up to 60 m of the road beyond the bridge's `end`.
    const next = (end: { x: number; z: number }) => {
      const e = fb.find((o) => o !== deck && [o.points[0], o.points[o.points.length - 1]].some((p) => Math.hypot(p.x - end.x, p.z - end.z) < 0.5))!;
      const ps = Math.hypot(e.points[0].x - end.x, e.points[0].z - end.z) < 0.5 ? e.points : [...e.points].reverse();
      const out = [];
      let run = 0;
      for (let i = 1; i < ps.length && run < 60; i++) (run += Math.hypot(ps[i].x - ps[i - 1].x, ps[i].z - ps[i - 1].z)), out.push(ps[i]);
      return out;
    };
    const path = [...pts, ...next(pts[pts.length - 1])];
    const car = game.current!.physics;
    car.place(game.world, path[0].x, path[0].z, Math.atan2(-(path[3].x - path[0].x), -(path[3].z - path[0].z)));
    car.body.wake();
    car.body.velocity = car.body.forward.scale(6);
    // Distance along the path at each point, and where the deck begins.
    const along = [0];
    for (let i = 1; i < path.length; i++) along.push(along[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z));
    const onDeck = path.indexOf(pts[0]);
    const low = { y: Infinity, gone: 0, deckY: Math.min(...deck.deck!) };
    const step = car.step.bind(car);
    car.step = (dt, w) => {
      const pos = car.body.position;
      let near = 0;
      for (let i = 1; i < path.length; i++) if (Math.hypot(path[i].x - pos.x, path[i].z - pos.z) < Math.hypot(path[near].x - pos.x, path[near].z - pos.z)) near = i;
      const aim = path[Math.min(path.length - 1, near + 4)];
      const to = { x: aim.x - pos.x, z: aim.z - pos.z };
      const r = car.body.right;
      car.controls.steer = Math.max(-1, Math.min(1, (3 * (r.x * to.x + r.z * to.z)) / (Math.hypot(to.x, to.z) || 1)));
      car.controls.throttle = car.body.velocity.length() < 12 ? 1 : 0;
      step(dt, w);
      if (near > onDeck) (low.y = Math.min(low.y, pos.y)), (low.gone = along[near] - along[onDeck]);
    };
    (window as unknown as { low: typeof low }).low = low;
    const towers = world.piersOf(deck).filter(p => p.top - p.foot > 180);
    return {
      length: path.length,
      arch: world.inletArch?.edge === deck,
      towers: towers.length,
      flared: towers.filter(p => p.capWidth && p.capWidth > p.wide && p.thick > 3).length,
    };
  });
  // The arch spans the water. Check the tall supports that remain on the approach.
  expect(bridge.arch).toBe(true);
  expect(bridge.towers).toBeGreaterThan(0);
  expect(bridge.flared).toBe(bridge.towers);
  expect(bridge.length).toBeGreaterThan(20);
  // 25 s: well out along the deck, and not off the end of the path.
  await driveFor(page, ['w'], 25000);
  const crossed = await page.evaluate(() => {
    const car = (window as unknown as { simulator: Sim }).simulator.game.current?.physics;
    if (car) delete (car as { step?: unknown }).step;
    return (window as unknown as { low: { y: number; gone: number; deckY: number } }).low;
  });
  // It drove 150 m and more out along the deck, and stayed up on it, 180 m and more over the water.
  expect(crossed.gone).toBeGreaterThan(150);
  expect(crossed.y).toBeGreaterThan(crossed.deckY - 1);
  expect(crossed.y).toBeGreaterThan(180);

  // Shore Drive: halfway along, turned square to the sea, at 5 m/s with W held.
  const wall = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const w = world.seawalls[0];
    const i = Math.floor(w.length / 2);
    const a = w[i - 1],
      b = w[i + 1],
      m = w[i];
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    // The wall's left, as Shore Drive runs, is the sea.
    const sea = { x: (b.z - a.z) / l, z: -(b.x - a.x) / l };
    const car = game.current!.physics;
    car.place(game.world, m.x - sea.x * 6, m.z - sea.z * 6, Math.atan2(-sea.x, -sea.z));
    car.body.wake();
    car.body.velocity = car.body.forward.scale(5);
    return { m, sea };
  });
  await driveFor(page, ['w'], 3000);
  const beyond = await page.evaluate(({ m, sea }) => {
    const p = (window as unknown as { simulator: Sim }).simulator.game.current!.physics.body.position;
    return (p.x - m.x) * sea.x + (p.z - m.z) * sea.z;
  }, wall);
  // The car's middle stays on the road's side of the wall.
  expect(beyond).toBeLessThan(-1);
});

test("Greenbrae's Corte Elena: a car drives up from Corte Balboa to its loop on the hilltop", async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  type Sim = { game: import('../../src/gameplay/simulation').Simulation; world: import('../../src/world/map').MillValley };
  // The street from its junction with Corte Balboa up to its loop, 43 m and 10 m up: 73% at its
  // steepest when the made-up coast left it, about 24% now. The car starts at the junction, along
  // the street, and an autopilot steers it up, holding the throttle under 6 m/s.
  const start = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const street = world.edges.find((e) => e.name === 'Corte Elena' && e.a !== e.b)!;
    const ends = [street.points[0], street.points[street.points.length - 1]];
    const up = world.terrain.heightAt(ends[0].x, ends[0].z) > world.terrain.heightAt(ends[1].x, ends[1].z);
    const path = up ? [...street.points].reverse() : street.points;
    const car = game.current!.physics;
    car.place(game.world, path[0].x, path[0].z, Math.atan2(-(path[2].x - path[0].x), -(path[2].z - path[0].z)));
    car.body.wake();
    const step = car.step.bind(car);
    car.step = (dt, w) => {
      const pos = car.body.position;
      let near = 0;
      for (let i = 1; i < path.length; i++) if (Math.hypot(path[i].x - pos.x, path[i].z - pos.z) < Math.hypot(path[near].x - pos.x, path[near].z - pos.z)) near = i;
      const aim = path[Math.min(path.length - 1, near + 2)];
      const to = { x: aim.x - pos.x, z: aim.z - pos.z };
      const r = car.body.right;
      car.controls.steer = Math.max(-1, Math.min(1, (3 * (r.x * to.x + r.z * to.z)) / (Math.hypot(to.x, to.z) || 1)));
      car.controls.throttle = car.body.velocity.length() < 6 ? 1 : 0;
      step(dt, w);
    };
    const top = path[path.length - 1];
    return { y: car.body.position.y, top: { x: top.x, z: top.z } };
  });
  await driveFor(page, ['w'], 12000);
  const end = await page.evaluate((top) => {
    const car = (window as unknown as { simulator: Sim }).simulator.game.current!.physics;
    delete (car as { step?: unknown }).step;
    const p = car.body.position;
    return { y: p.y, off: Math.hypot(p.x - top.x, p.z - top.z) };
  }, start.top);
  // Up at the loop, or round into it.
  expect(end.off).toBeLessThan(25);
  expect(end.y - start.y).toBeGreaterThan(7);
});

test("the gorge bridge's railings: a car driven at one and someone walking into one both stay up on the deck", async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  type Sim = { game: import('../../src/gameplay/simulation').Simulation; world: import('../../src/world/map').MillValley };
  // Where (x, z) is across the gorge bridge's deck: how far from its center line, and the deck's height there.
  const across = () =>
    page.evaluate(() => {
      const { game, world } = (window as unknown as { simulator: Sim }).simulator;
      const deck = world.edges.find((e) => e.deck && e.name === 'Fairfax-Bolinas Road' && e.length > 600)!;
      const a = game.active;
      let best = { d: Infinity, y: 0 };
      for (let i = 1; i < deck.points.length; i++) {
        const p = deck.points[i - 1],
          q = deck.points[i];
        const dx = q.x - p.x,
          dz = q.z - p.z;
        const t = Math.max(0, Math.min(1, ((a.x - p.x) * dx + (a.z - p.z) * dz) / (dx * dx + dz * dz || 1)));
        const d = Math.hypot(a.x - p.x - dx * t, a.z - p.z - dz * t);
        if (d < best.d) best = { d, y: deck.deck![i - 1] + (deck.deck![i] - deck.deck![i - 1]) * t };
      }
      const half = deck.width / 2 + (deck.shoulder ?? 0) + (deck.sidewalk ?? 0);
      return { ...best, half, y0: a.y };
    });
  // Midway across, in the lane, turned 30° toward the railing on the left of the way the deck runs, at 15 m/s.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const deck = world.edges.find((e) => e.deck && e.name === 'Fairfax-Bolinas Road' && e.length > 600)!;
    const m = world.along(deck, deck.length / 2);
    const yaw = Math.atan2(-m.dx, -m.dz) + (30 * Math.PI) / 180;
    const car = game.current!.physics;
    car.place(game.world, m.x, m.z, yaw);
    car.body.wake();
    car.body.velocity = car.body.forward.scale(15);
  });
  let lowest = Infinity,
    widest = 0;
  for (let k = 0; k < 8; k++) {
    await driveFor(page, ['w'], 500);
    const at = await across();
    lowest = Math.min(lowest, at.y0 - at.y);
    widest = Math.max(widest, at.d / at.half);
  }
  // It reached the railing (its middle well out past the lanes) and stayed on the deck, 200 m up.
  expect(widest).toBeGreaterThan(0.6);
  expect(widest).toBeLessThan(1);
  expect(lowest).toBeGreaterThan(-1);

  // Out of the car, then on foot on the sidewalk, facing the railing, walking straight at it for 4 s.
  await page.keyboard.press('e');
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  expect((await state(page)).mode).toBe('foot');
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const deck = world.edges.find((e) => e.deck && e.name === 'Fairfax-Bolinas Road' && e.length > 600)!;
    const m = world.along(deck, deck.length / 3);
    // Left of the way the deck runs is (dz, -dx); out to the sidewalk's middle, facing that way.
    const off = deck.width / 2 + (deck.shoulder ?? 0) + (deck.sidewalk ?? 0) / 2;
    const x = m.x + m.dz * off,
      z = m.z - m.dx * off;
    game.placeWalker({ x, z, yaw: Math.atan2(-m.dz, m.dx) });
  });
  const start = await across();
  await driveFor(page, ['w'], 4000);
  const walked = await across();
  // Up against the railing (a body's width inside it), on the sidewalk's curb, not fallen into the gorge.
  expect(walked.d).toBeGreaterThan(start.d + 0.5);
  expect(walked.d).toBeLessThan(walked.half);
  expect(walked.y0).toBeGreaterThan(walked.y - 0.5);
  expect(walked.y0).toBeGreaterThan(180);
});

test('off the roads, the panel names the town around you, or Marin in between', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  type Sim = { game: import('../../src/gameplay/simulation').Simulation; world: import('../../src/world/map').MillValley };
  for (const [x, z, label] of [
    [1125, -3129, /^Larkspur · /],
    [-790, -5066, /^Kentfield · /],
    [-5000, 2900, /^Marin · /], // the slopes between Stinson Beach and Muir Beach
  ] as const) {
    const found = await page.evaluate(
      ([x0, z0]) => {
        const { game, world } = (window as unknown as { simulator: Sim }).simulator;
        // The nearest dry ground off any named road, spiraling out from the spot.
        for (let r = 0; r < 300; r += 5)
          for (let a = 0; a < 16; a++) {
            const x = x0 + r * Math.cos((a * Math.PI) / 8),
              z = z0 + r * Math.sin((a * Math.PI) / 8);
            if (world.terrain.heightAt(x, z) < 1 || world.roadAt(x, z)?.name || world.raceDistance(x, z, 12) !== undefined) continue;
            game.placeWalker({ x, z, yaw: 0 });
            return true;
          }
        return false;
      },
      [x, z],
    );
    expect(found).toBe(true);
    await advanceTime(page, 200);
    await expect(page.locator('#location')).toHaveText(label);
  }
});

test('the map is an island: swim off each coast and the panel names the water', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  type Sim = { game: import('../../src/gameplay/simulation').Simulation; world: import('../../src/world/map').MillValley };
  for (const [x, z, label] of [
    [703, 9628, /^Pacific Ocean · /], // off Point Bonita
    [5095, 9851, /^Golden Gate · /],
    [11418, 4953, /^San Francisco Bay · /], // off Angel Island
    [5300, -4500, /^San Francisco Bay · /], // where San Quentin was, past the made-up north coast
    [-7083, -4566, /^Lagunitas Fjord · /], // what was Alpine Lake
    [-9040, -4890, /^Kent Sound · /], // where Kent Lake was
    [-3820, -6566, /^Phoenix Inlet · /], // where Deer Park was, by Bald Hill
  ] as const) {
    const depth = await page.evaluate(
      ([x, z]) => {
        const { game, world } = (window as unknown as { simulator: Sim }).simulator;
        Object.assign(game.walker, { x, y: 0, z, vy: 0 });
        return -world.terrain.heightAt(x, z);
      },
      [x, z],
    );
    expect(depth).toBeGreaterThan(2);
    await advanceTime(page, 200);
    await expect(page.locator('#location')).toHaveText(label);
  }
  // The edge of the map is deep water all the way round.
  const shallowest = await page.evaluate(() => {
    const { world } = (window as unknown as { simulator: Sim }).simulator;
    const t = world.terrain;
    let top = -Infinity;
    for (let c = 0; c < t.cols; c++) top = Math.max(top, t.height(c), t.height((t.rows - 1) * t.cols + c));
    for (let r = 0; r < t.rows; r++) top = Math.max(top, t.height(r * t.cols), t.height(r * t.cols + t.cols - 1));
    return top;
  });
  expect(shallowest).toBeLessThanOrEqual(-10);
});

test('Duxbury Point Light: arrive on its pad facing the tower, walk up to it, and its lamp is lit at night', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Duxbury Point Light');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 400);
  type Sim = { world: import('../../src/world/map').MillValley; app: import('playcanvas').AppBase; clock: { follow: (h: number, t: string) => void } };
  // 10 pm: the lamp is lit.
  await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.clock.follow(22, 'cycle'));
  await advanceTime(page, 300);
  const at = await page.evaluate(() => {
    const { world, app } = (window as unknown as { simulator: Sim }).simulator;
    const light = world.lighthouse!;
    const lamp = app.root.findByName('Lighthouse light');
    return { light, lit: Boolean(lamp?.enabled) };
  });
  const s = await state(page);
  expect(s.mode).toBe('foot');
  expect(Math.hypot(s.x - at.light.x, s.z - at.light.z)).toBeLessThan(at.light.radius);
  expect(at.lit).toBe(true);
  // Straight ahead is the tower: walking at it, you stop at its wall, never inside it.
  const before = await state(page);
  await driveFor(page, ['w'], 6000);
  const after = await state(page);
  const moved = Math.hypot(after.x - before.x, after.z - before.z);
  expect(moved).toBeGreaterThan(2);
  const tower = await page.evaluate(() => {
    const sim = (window as unknown as { simulator: { world: import('../../src/world/map').MillValley } }).simulator;
    return sim.world.solid(sim.world.lighthouse!.x, sim.world.lighthouse!.z, 30, sim.world.lighthouse!.y, sim.world.lighthouse!.y + 2) !== null;
  });
  expect(tower).toBe(true);
  expect(after.y).toBeGreaterThan(at.light.y - 1);
});

test('US 101: drive under the raised Strawberry footbridge, walk across it, and cross onto the viaduct at Manzanita without a jolt', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  type Sim = { game: import('../../src/gameplay/simulation').Simulation; world: import('../../src/world/map').MillValley };
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  expect((await state(page)).mode).not.toBe('foot');
  // Northbound under the footbridge, and northbound onto the viaduct's south end.
  for (const [name, a, b] of [
    ['under the footbridge', { x: 2754, z: 1990 }, { x: 2755, z: 1900 }],
    ['onto the viaduct', { x: 2908, z: 3093 }, { x: 2866, z: 3048 }],
  ] as const) {
    await page.evaluate(
      ({ a, b }) => {
        const { game } = (window as unknown as { simulator: Sim }).simulator;
        const car = game.current!.physics;
        car.place(game.world, a.x, a.z, Math.atan2(-(b.x - a.x), -(b.z - a.z)));
        car.body.wake();
        car.body.velocity = car.body.forward.scale(14);
        const record: { time: number; vy: number }[] = [];
        let time = 0;
        const step = car.step.bind(car);
        car.step = (dt, w) => {
          step(dt, w);
          time += dt;
          record.push({ time, vy: car.body.velocity.y });
        };
        (window as unknown as { record: typeof record }).record = record;
      },
      { a, b },
    );
    await driveFor(page, ['w'], 4000);
    const { worst, along } = await page.evaluate(
      ({ a, b }) => {
        const car = (window as unknown as { simulator: Sim }).simulator.game.current!.physics;
        delete (car as { step?: unknown }).step;
        const record = (window as unknown as { record: { time: number; vy: number }[] }).record;
        let worst = 0;
        for (let i = 0, j = 0; i < record.length; i++) {
          while (record[i].time - record[j].time > 0.04) j++;
          if (record[i].time >= 1) worst = Math.max(worst, Math.abs(record[i].vy - record[j].vy));
        }
        const p = car.body.position;
        const l = Math.hypot(b.x - a.x, b.z - a.z);
        return { worst, along: ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / l };
      },
      { a, b },
    );
    // Nothing stopped it, and nothing threw it up or down.
    expect(along, name).toBeGreaterThan(50);
    expect(worst, name).toBeLessThan(0.25);
  }

  // Parked again, on foot, out on the span over the freeway, walking east: up on the deck all the way.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    game.current!.physics.place(game.world, 2754, 1990, 0);
  });
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await advanceTime(page, 1500);
  expect((await state(page)).mode).toBe('foot');
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, { x: 2730, y: 9.2, z: 1931, yaw: -Math.PI / 2 });
  });
  await advanceTime(page, 300);
  const from = await state(page);
  await driveFor(page, ['w'], 5000);
  const to = await state(page);
  expect(from.y).toBeGreaterThan(8);
  expect(to.x).toBeGreaterThan(from.x + 4);
  expect(to.y).toBeGreaterThan(8);
});
