import { expect, test } from '@playwright/test';
import { aimSpeed } from '../../src/gameplay/simulation';
import { advanceTime, captureMouse, driveFor, look, startPlaying, state } from './controls';

test.use({ deviceScaleFactor: 0.5 });

test('start downtown and jump to each landmark from the pause menu', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName);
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

test('fly out of Stinson Beach Airport, along the coast', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Stinson Beach Airport' }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 240);
  await expect(page.locator('#location')).toHaveText(/^Stinson Beach Airport · /);
  // Walk to the Cessna's door, climb in, and line up at the south-east end for runway 32.
  type Sim = { game: import('../../src/gameplay/simulation').Simulation; world: import('../../src/world/map').MillValley };
  const id = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const plane = game.vehicles.find((v) => v.id.startsWith('strip-0-plane'))!;
    Object.assign(game.walker, game.entryPoint(plane.id, -1));
    return plane.id;
  });
  await advanceTime(page, 200);
  await expect(page.locator('#prompt')).toContainText('Cessna 172');
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  await expect(page.locator('#mode')).toHaveText('Cessna 172');
  await page.evaluate((planeId) => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const f = world.airfields.find((a) => a.name === 'Stinson Beach Airport')!;
    const [a, b] = f.centerline;
    const u = { x: (a.x - b.x) / Math.hypot(a.x - b.x, a.z - b.z), z: (a.z - b.z) / Math.hypot(a.x - b.x, a.z - b.z) };
    const e = game.entry(planeId)!;
    e.physics.place(world, b.x + u.x * 30, b.z + u.z * 30, Math.atan2(-u.x, -u.z));
    e.physics.body.wake();
    game.center();
  }, id);
  await advanceTime(page, 300);
  await expect(page.locator('#objective')).toContainText('take off');
  // Full power, then pull the mouse back (down) to raise the aim 10°.
  await look(page, 0, (10 * Math.PI) / 180 / aimSpeed);
  await driveFor(page, ['w'], 2500);
  for (let i = 0; i < 60; i++) {
    await advanceTime(page, 500);
    if ((await page.locator('#objective').textContent())?.includes('Fly anywhere')) break;
  }
  await expect(page.locator('#objective')).toContainText('Fly anywhere');
  // The Cessna climbs out over the coast.
  await advanceTime(page, 10000);
  const s = await state(page);
  expect(s.mode).toBe(id);
  expect(s.y).toBeGreaterThan(30);
});

test('a car runs smoothly along main roads, through the junctions that used to jolt it', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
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

test('the map is an island: swim off each coast and the panel names the water', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 160);
  type Sim = { game: import('../../src/gameplay/simulation').Simulation; world: import('../../src/world/map').MillValley };
  for (const [x, z, label] of [
    [703, 9628, /^Pacific Ocean · /], // off Point Bonita
    [5095, 9851, /^Golden Gate · /],
    [11418, 4953, /^San Francisco Bay · /], // off Angel Island
    [2460, -3730, /^San Francisco Bay · /], // off the made-up north coast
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
    for (let c = 0; c < t.cols; c++) top = Math.max(top, t.heights[c], t.heights[(t.rows - 1) * t.cols + c]);
    for (let r = 0; r < t.rows; r++) top = Math.max(top, t.heights[r * t.cols], t.heights[r * t.cols + t.cols - 1]);
    return top;
  });
  expect(shallowest).toBeLessThanOrEqual(-10);
});
