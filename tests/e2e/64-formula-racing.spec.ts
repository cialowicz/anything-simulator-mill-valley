import { expect, test } from '@playwright/test';
import { Profile } from '../../src/world/ridge-profile';
import { advanceTime, captureMouse, drawNow, driveFor, jumpTo, skipDrawing, startPlaying, visitTransporter } from './controls';

type Sim = { game: import('../../src/gameplay/simulation').Simulation; world: import('../../src/world/map').MillValley };
test.describe.configure({ timeout: 180_000 });

test('fast travel to the racetrack, see the team garages and drive onto textured asphalt', async ({ page, browserName }) => {
  await startPlaying(page, browserName, '?quality=high&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Lagunitas Ridge Racetrack');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 500);
  await page.keyboard.press('e');
  await advanceTime(page, 350);
  const visit = await page.evaluate(() => {
    const { game, world, app, scenery } = (window as unknown as {
      simulator: Sim & { app: import('playcanvas').AppBase; scenery: import('../../src/engine/world-render').WorldRenderer }
    }).simulator;
    const car = game.car!;
    const surface = app.root.findByName('Lagunitas pavement') as import('playcanvas').Entity;
    const material = surface.render!.meshInstances[0].material as import('playcanvas').StandardMaterial;
    const roads = app.root.find(e => e.name.startsWith('Detail ')) as import('playcanvas').Entity[];
    const road = roads.find(e => e.render)?.render!.meshInstances[0].material as import('playcanvas').StandardMaterial;
    const samples = [0, 0.3, 0].map(value => {
      scenery.setWetness({ darken: value, gloss: value });
      return [material.diffuse.r, material.gloss, road.diffuse.r, road.gloss];
    });
    const p = world.lagunitas!.lap.project(car.body.position.x, car.body.position.z)!;
    return {
      samples, casts: surface.render!.castShadows,
      mode: game.mode, station: p.s, bay: world.lagunitas!.car,
      shader: material.getShaderChunks('glsl').get('diffusePS')?.includes('sdAsphalt'),
      rig: game.entry('ridge-team-hauler-1')?.model, garage: game.entry('ridge-team-garage-4')?.model,
    };
  });
  expect(visit).toMatchObject({ mode: 'ridge-sport', shader: true, rig: 'transporter', garage: 'sport' });
  expect(visit.casts).toBe(false);
  for (const [shade, gloss, roadShade, roadGloss] of visit.samples) {
    expect(shade).toBeCloseTo(roadShade);
    expect(gloss).toBeCloseTo(roadGloss);
  }
  expect(visit.samples[1][0]).toBeLessThan(visit.samples[0][0]);
  expect(visit.samples[1][1]).toBeGreaterThan(visit.samples[0][1]);
  expect(visit.samples[2]).toEqual(visit.samples[0]);
  expect(visit.station).toBeCloseTo(540, 0);
  // The Node test runner and the Vite build must read the same survey.
  const garage = new Profile(true).at(540, 16);
  expect(visit.bay.x).toBeCloseTo(garage.x);
  expect(visit.bay.z).toBeCloseTo(garage.z);
  for (const [name, s, d, h, target, across] of [
    ['garages', 508, 12, 3, 534, 25], ['teams', 504, 53, 15, 566, 33], ['apex', 1195, -3, 6, 1250, 0],
  ] as const) {
    await page.evaluate(([s, d, h, target, across]) => {
      const { world, app } = (window as unknown as { simulator: Sim & { app: import('playcanvas').AppBase } }).simulator;
      const camera = app.root.findByName('Camera') as import('playcanvas').Entity;
      const lap = world.lagunitas!.lap;
      const eye = lap.at(s, d), focus = lap.at(target, across);
      camera.setPosition(eye.x, eye.y + h, eye.z);
      camera.lookAt(focus.x, focus.y + 1, focus.z);
      app.render();
    }, [s, d, h, target, across]);
    await page.screenshot({ path: test.info().outputPath(name + '.png') });
  }
});

test('arrive at the garages, board the sports car and drive along pit lane', async ({ page, browserName }) => {
  await startPlaying(page, browserName, '?quality=low&traffic=off&at=Lagunitas-Ridge');
  await skipDrawing(page);
  await advanceTime(page, 350);
  await page.keyboard.press('e');
  await advanceTime(page, 400);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('pits.png') });
  await driveFor(page, ['w'], 4500);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('straight.png') });
  const run = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const { x, z } = game.active;
    return { mode: game.mode, speed: game.car?.speed, station: world.lagunitas!.lap.project(x, z)?.s };
  });
  expect(run.mode).toBe('ridge-sport');
  expect(run.station).toBeGreaterThan(575);
  expect(run.speed).toBeGreaterThan(12);

  // Launch squarely across the runoff. Keep the real player, car and
  // damage system active so a normal wall here would knock the driver out.
  const before = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const p = world.lagunitas!.lap.at(660);
    const car = game.car!;
    car.place(world, p.x, p.z, p.yaw + Math.PI / 2);
    car.body.velocity = car.body.forward.scale(55);
    car.body.wake();
    return { health: game.health, condition: game.current!.condition };
  });
  await advanceTime(page, 650);
  const after = await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const { x, z } = game.active;
    return { health: game.health, condition: game.current?.condition ?? 0, mode: game.mode, d: world.lagunitas!.lap.project(x, z)!.d };
  });
  expect(after.mode).toBe('ridge-sport');
  expect(after.health).toBe(before.health);
  expect(after.condition).toBeLessThan(before.condition);
  expect(after.condition).toBeGreaterThan(80);
  expect(after.d).toBeGreaterThan(-14);
  expect(after.d).toBeLessThan(-9);
});

test('the Visitor Loop and the dirt in front of the tents both show surface detail', async ({ page, browserName }) => {
  await startPlaying(page, browserName, '?quality=high&traffic=off&at=Ridge-Paddock');
  await skipDrawing(page);
  await advanceTime(page, 350);
  const changes = await page.evaluate(() => {
    const { app } = (window as unknown as { simulator: Sim & { app: import('playcanvas').AppBase } }).simulator;
    const camera = app.root.findByName('Camera') as import('playcanvas').Entity;
    const gl = (app.graphicsDevice as unknown as { gl: WebGL2RenderingContext }).gl;
    const detail = app.graphicsDevice.scope.resolve('uDetail');
    const original = detail.getValue();
    // Compare the same central patch with and without detail in a frozen frame.
    const patch = (on: number) => {
      detail.setValue(new Float32Array([on, 0, 0, 0]));
      app.render();
      const bound = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      const pixels = new Uint8Array(128 * 128 * 4);
      gl.readPixels(gl.drawingBufferWidth / 2 - 64, gl.drawingBufferHeight / 2 - 64, 128, 128, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, bound);
      return pixels;
    };
    const changes = [[-5609, -4052], [-5621, -4085]].map(([x, z]) => {
      camera.setPosition(x, 374, z + 1);
      camera.lookAt(x, 367.65, z);
      const flat = patch(0), textured = patch(1);
      return textured.reduce((sum, c, i) => sum + Math.abs(c - flat[i]), 0) / textured.length;
    });
    detail.setValue(original);
    return changes;
  });
  for (const change of changes) expect(change).toBeGreaterThan(0.5);
});

test('walk up to a paddock dirt bike and ride away', async ({ page, browserName }) => {
  await startPlaying(page, browserName, '?quality=low&traffic=off&at=Ridge-Paddock');
  await skipDrawing(page);
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await driveFor(page, ['w'], 1700);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('paddock.png') });
  const bike = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    return { mode: game.mode, speed: game.car?.speed };
  });
  expect(bike.mode).toMatch(/^pit-bike-paddock/);
  expect(bike.speed).toBeGreaterThan(2);
});

test('drive the team transporter below the straight and keep the camera inside the tunnel', async ({ page, browserName }) => {
  await startPlaying(page, browserName, '?quality=low&traffic=off&at=richardson-bay-airfield');
  await skipDrawing(page);
  await visitTransporter(page);
  await advanceTime(page, 250);
  await page.keyboard.press('e');
  await advanceTime(page, 400);
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const p = world.lagunitas!.access.at(1953, 1.4);
    game.car!.place(world, p.x, p.z, p.yaw, p.y + 2);
    game.car!.body.wake();
  });
  await driveFor(page, ['w'], 3700);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('underpass.png') });
  const drive = await page.evaluate(() => {
    const { game, world, cameraRig } = (window as unknown as { simulator: Sim & { cameraRig: import('../../src/engine/camera').CameraRig } }).simulator;
    const { x, y, z } = game.active;
    const p = world.lagunitas!.access.project(x, z)!;
    return { station: p.s, headroom: world.ground(x, z, 1000).y - y, camera: cameraRig.camera.getPosition().y - p.y };
  });
  expect(drive.station).toBeGreaterThan(1960);
  expect(drive.headroom).toBeGreaterThan(5);
  expect(drive.camera).toBeLessThan(6.3);
});

test('town traffic and wildlife stay outside the racing surface and runoffs', async ({ page, browserName }) => {
  await startPlaying(page, browserName, '?quality=low&at=Lagunitas-Ridge');
  await skipDrawing(page);
  await advanceTime(page, 350);
  const counts = await page.evaluate(() => {
    type Town = ReturnType<typeof import('../../src/gameplay/town-setup').townSystems>;
    const { traffic, wildlife, world } = (window as unknown as { simulator: Sim & Town }).simulator;
    const track = world.lagunitas!;
    let walkers = 0, animals = 0, crossings = 0;
    for (let s = 0; s < track.lap.length; s += 200) {
      const center = track.lap.at(s);
      traffic.spawnAll(center, 25, 700);
      wildlife.spawnAll(center);
      walkers += traffic.people.length;
      animals += wildlife.animals.length;
      for (const p of [...traffic.people, ...traffic.people.flatMap(p => p.dog ? [p.dog] : []), ...wildlife.animals]) {
        if (!track.onCourse(p.x, p.z)) continue;
        const y = track.lap.project(p.x, p.z)!.y;
        if (Math.abs(y - p.y) < 3) crossings++;
      }
    }
    return { walkers, animals, crossings };
  });
  expect(counts.walkers).toBeGreaterThan(0);
  expect(counts.animals).toBeGreaterThan(0);
  expect(counts.crossings).toBe(0);
});

test('Rocky Ridge Fire Road leaves the asphalt clear at track level and from above', async ({ page, browserName }) => {
  await startPlaying(page, browserName, '?quality=low&traffic=off&at=Lagunitas-Ridge');
  await skipDrawing(page);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const p = world.lagunitas!.lap.at(1290);
    game.car!.place(world, p.x, p.z, p.yaw);
  });
  await advanceTime(page, 1500);
  for (const height of [3, 180]) {
    const rgb = await page.evaluate((height) => {
      const { app, world } = (window as unknown as { simulator: Sim & { app: import('playcanvas').AppBase } }).simulator;
      const camera = app.root.findByName('Camera') as import('playcanvas').Entity;
      const lap = world.lagunitas!.lap;
      const eye = lap.at(height > 10 ? 1220 : 1310), crossing = lap.at(1350);
      camera.setPosition(eye.x, eye.y + height, eye.z);
      camera.lookAt(crossing.x, crossing.y, crossing.z);
      app.render();
      const gl = (app.graphicsDevice as unknown as { gl: WebGL2RenderingContext }).gl;
      const bound = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      const pixel = new Uint8Array(4);
      gl.readPixels(gl.drawingBufferWidth >> 1, gl.drawingBufferHeight >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, bound);
      return Array.from(pixel.slice(0, 3));
    }, height);
    await page.screenshot({ path: test.info().outputPath(`crossing-${height}.png`) });
    // Grey asphalt at the old crossing. Dirt is much redder than it is blue.
    expect(Math.min(...rgb)).toBeGreaterThan(20);
    expect(Math.max(...rgb) - Math.min(...rgb)).toBeLessThan(22);
  }
});

test('the ravine bridge stays clear of redwoods all the way across', async ({ page, browserName }) => {
  await startPlaying(page, browserName, '?quality=low&traffic=off&at=Lagunitas-Ridge');
  await skipDrawing(page);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  const conflicts = await page.evaluate(() => {
    const { game, world, forest } = (window as unknown as { simulator: Sim & { forest: import('../../src/world/trees').Forest } }).simulator;
    const lap = world.lagunitas!.lap;
    const p = lap.at(4350);
    game.car!.place(world, p.x, p.z, p.yaw);
    const intrusions: number[] = [];
    for (let s = 4330; s < 4645; s += 5) {
      const q = lap.at(s);
      for (const t of forest.within(q.x - 12, q.z - 12, q.x + 12, q.z + 12)) {
        if (Math.hypot(t.x - q.x, t.z - q.z) < 10 && t.y + t.height > q.y - 2) intrusions.push(s);
      }
    }
    return intrusions;
  });
  expect(conflicts).toEqual([]);
  await advanceTime(page, 500);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('ravine.png') });
});

test('the chase camera holds its distance on the main straight with uneven frame times', async ({ page, browserName }) => {
  await startPlaying(page, browserName, '?quality=low&traffic=off&at=Lagunitas-Ridge');
  await skipDrawing(page);
  await page.keyboard.press('e');
  await advanceTime(page, 350);
  const drive = (model: 'realistic' | 'default') => page.evaluate((model) => {
    const { game, world, cameraRig } = (window as unknown as { simulator: Sim & { cameraRig: import('../../src/engine/camera').CameraRig } }).simulator;
    game.drivingModel = model;
    const car = game.car!, lap = world.lagunitas!.lap;
    const start = lap.at(515);
    car.place(world, start.x, start.z, start.yaw);
    const b = car.body;
    b.velocity = b.forward.scale(45);
    b.wake();
    const distances: number[] = [], speeds: number[] = [];
    const keys = new Set(['KeyW']);
    const rates = [60, 60, 25, 120, 60, 90];
    for (let i = 0; i < 240; i++) {
      const dt = 1 / rates[i % rates.length];
      const steps = Math.ceil(dt * 50);
      for (let j = 0; j < steps; j++) game.step(dt / steps, keys);
      cameraRig.update(dt, game, false);
      const eye = cameraRig.camera.getPosition();
      const focus = b.position.add(b.up.scale(-car.cgHeight));
      focus.y += car.spec.height * 0.75 + 0.3;
      if (i < 30) continue;
      distances.push(Math.hypot(eye.x - focus.x, eye.y - focus.y, eye.z - focus.z));
      if (distances.length > 1) speeds.push(Math.abs(distances.at(-1)! - distances.at(-2)!) / dt);
    }
    return { spread: Math.max(...distances) - Math.min(...distances), fastest: Math.max(...speeds), station: lap.project(b.position.x, b.position.z)!.s };
  }, model);
  const steady = await drive('realistic');
  expect(steady.station).toBeGreaterThan(680);
  expect(steady.spread).toBeLessThan(0.01);
  // The Default model's view moves in and out with the speed, but gently (specs/82-driving-model.md#seeing-and-hearing-it).
  const flick = await drive('default');
  expect(flick.station).toBeGreaterThan(680);
  expect(flick.spread).toBeLessThan(1.5);
  expect(flick.fastest).toBeLessThan(1);
});

test('Formula rain lights blink on the grid at night and in daytime rain', async ({ page, browserName }) => {
  await startPlaying(page, browserName, '?quality=low&traffic=off&at=Lagunitas-Ridge&time=night&weather=clear');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Activities' }).click();
  await page.getByRole('button', { name: 'Garage: Formula racing', exact: true }).click();
  await page.locator('#formula-garage').getByRole('button', { name: /AI race/ }).click();
  await captureMouse(page, 'Resume');
  await skipDrawing(page);
  const lit = () => page.evaluate(() => {
    const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
    return app.root.find(e => e.name === 'Formula rain light' && e.enabled).length;
  });
  const sample = async (shot?: string) => {
    const counts = new Set<number>();
    for (let i = 0; i < 8; i++) {
      await advanceTime(page, 80);
      const n = await lit();
      if (shot && n === 8 && !counts.has(n)) {
        await drawNow(page);
        await page.screenshot({ path: test.info().outputPath(shot) });
      }
      counts.add(n);
    }
    return [...counts].sort();
  };
  expect(await sample('night.png')).toEqual([0, 8]);
  await page.evaluate(() => {
    (window as unknown as { simulator: { clock: { setting: string } } }).simulator.clock.setting = 'noon';
  });
  await advanceTime(page, 400);
  expect(await sample()).toEqual([0]);
  await page.evaluate(() => {
    (window as unknown as { simulator: { weather: { setting: string } } }).simulator.weather.setting = 'stormy';
  });
  expect(await sample('rain.png')).toEqual([0, 8]);
});

test('Formula racing from Activities, garage preview, grid, recovery and practice', async ({ page, browserName }) => {
  await startPlaying(page, browserName, '?quality=low&traffic=off&at=Lagunitas-Ridge');
  await skipDrawing(page);
  await advanceTime(page, 200);
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Activities' }).click();
  await page.getByRole('searchbox', { name: 'Search activities' }).fill('Formula racing');
  await page.getByRole('button', { name: 'Garage: Formula racing', exact: true }).click();
  const dialog = page.locator('#formula-garage');
  await expect(dialog).toBeVisible({ timeout: 30000 });
  await page.screenshot({ path: test.info().outputPath('garage.png') });
  await dialog.getByRole('button', { name: /Scarlet/ }).click();
  await dialog.getByRole('button', { name: 'Rear' }).click();
  await page.screenshot({ path: test.info().outputPath('rear.png') });
  await dialog.getByRole('button', { name: /AI race/ }).click();
  await captureMouse(page, 'Resume');
  await driveFor(page, ['w'], 1300);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('grid.png') });
  const panel = page.locator('#formula-timing');
  await expect(panel).toContainText('Cold');
  await expect(panel).toContainText('/ 8');
  const meshes = await page.evaluate(() => {
    const { app } = (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator;
    const cars = app.root.find(e => e.name === 'Formula 88');
    const count = (name: string) => new Set(cars.map(car =>
      (car.findByName(name) as import('playcanvas').Entity).render!.meshInstances[0].mesh,
    )).size;
    return [cars.length, count('Monocoque'), count('Slick'), count('Livery')];
  });
  expect(meshes).toEqual([8, 1, 3, 8]);
  await expect(page.locator('#speed')).toContainText('0 mph');
  const tires = () => page.evaluate(() => {
    const car = (window as unknown as { simulator: Sim }).simulator.game.car!;
    return {
      heat: car.heat,
      stopped: car.wheels.every(w => w.rate === 0 && w.spin === 0 && w.rotation?.ratio === null),
      rolling: car.wheels.every(w => w.contact && w.rate > 0),
      rearDrive: car.wheels.every(w => w.front ? w.rotation!.drive === 0 :
        w.rotation!.drive > 0 && w.rotation!.fx > 0 && w.rate * w.radius > w.rotation!.u),
    };
  });
  expect(await tires()).toMatchObject({ heat: 0, stopped: true });
  await page.keyboard.down('w');
  const launch = () => page.evaluate(() => {
    const { game, formula, world } = (window as unknown as {
      simulator: Sim & { formula: { grid(): import('../../src/gameplay/formula').Grid } };
    }).simulator;
    const grid = formula.grid();
    const lap = world.lagunitas!.lap;
    const distance = grid.drivers.map((d) => d.progress + 9 * (d.slot + 1));
    return {
      elapsed: game.time - grid.start!,
      player: distance[3],
      fastest: Math.max(...distance.filter((_, i) => i !== 3)),
      drift: Math.max(...grid.drivers.filter((d) => d.ai).map((d) =>
        Math.abs(lap.project(d.x, d.z)!.d - (d.slot % 2 ? -3.6 : 3.6)))),
    };
  });
  await advanceTime(page, 4300);
  const first = await launch();
  expect(first.elapsed).toBeGreaterThan(0);
  expect(first.drift).toBeLessThan(0.05);
  await advanceTime(page, 2200);
  await page.keyboard.up('w');
  const pack = await launch();
  expect(pack.player).toBeGreaterThan(10);
  expect(pack.fastest).toBeGreaterThan(0.65 * pack.player);
  expect(pack.fastest).toBeLessThanOrEqual(pack.player + 1);
  await expect(panel).toContainText('Lap 1');
  const running = await tires();
  expect(running.heat).toBeGreaterThan(0);
  expect(running).toMatchObject({ rolling: true, rearDrive: true });
  await page.keyboard.press('v');
  await advanceTime(page, 400);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('cockpit.png') });
  // Set up a closing run on the lead car. The race director must slow the real body.
  const impact = await page.evaluate(() => {
    const { game, formula, world } = (window as unknown as { simulator: Sim & {
      formula: { grid(): import('../../src/gameplay/formula').Grid; step(): void };
    } }).simulator;
    const lead = formula.grid().drivers[0], lap = world.lagunitas!.lap;
    const car = game.car!, b = car.body;
    const lane = lap.project(lead.x, lead.z)!;
    const start = lap.at(lane.s - 6, lane.d);
    car.place(world, start.x, start.z, start.yaw);
    game.time += 0.6;
    formula.step();
    const target = lap.project(lead.x, lead.z)!;
    const chase = lap.at(target.s - 5, target.d);
    car.place(world, chase.x, chase.z, chase.yaw);
    game.time += 0.25;
    formula.step();
    // A rival can brush the car during placement. Only a new impact
    // from the closing run can satisfy this check.
    const player = formula.grid().drivers[3];
    const previous = player.impacts?.at(-1)?.sequence ?? 0;
    b.velocity = b.forward.scale(65);
    for (let i = 0; i < 70; i++) {
      game.time += 1 / 120;
      b.position = b.position.addScaled(b.velocity, 1 / 120);
      formula.step();
      if ((player.impacts?.at(-1)?.sequence ?? 0) > previous && b.velocity.length() < 60) break;
    }
    return { speed: b.velocity.length(), lead: lead.speed };
  });
  expect(impact.speed).toBeLessThan(60);
  expect(impact.lead).toBeGreaterThan(35);
  await page.keyboard.press('Delete');
  await advanceTime(page, 220);
  await expect(panel).toContainText('No best time this lap');
  // Take the gravel at gate 7 and cross the final line on the left shoulder.
  // Keep the gate checks, AI and finish UI live for the entire sprint.
  await page.evaluate(() => {
    const { game, world, formula } = (window as unknown as { simulator: Sim & { formula: { step(): void } } }).simulator;
    const track = world.lagunitas!.lap;
    for (let s = 610; s < 654 + 3 * track.length; s += 10) {
      const p = track.at(s, s > 600 + 3 * track.length ? -12 : s > 1180 && s < 1250 ? -18 : 0);
      Object.assign(game.car!.body.position, { x: p.x, y: p.y + 0.32, z: p.z });
      game.time += 0.25;
      formula.step();
      if (game.paused) break;
    }
  });
  await expect(dialog.getByRole('heading', { name: 'Race results' })).toBeVisible();
  await expect(dialog.locator('tbody tr')).toHaveCount(8);
  await expect(dialog.locator('tbody')).not.toContainText('Lap ');
  await dialog.getByRole('button', { name: 'Return to paddock' }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 250);
  await expect(panel).toBeHidden();
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Activities' }).click();
  await page.getByRole('button', { name: 'Garage: Formula racing', exact: true }).click();
  await expect(dialog.getByRole('button', { name: /Scarlet/ })).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('button', { name: /Practice/ }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);
  await expect(panel).toContainText('Out lap');
  const ghost = await page.evaluate(() => {
    const { game, world, formula, app } = (window as unknown as { simulator: Sim & {
      formula: { grid(): import('../../src/gameplay/formula').Grid; step(): void; frame(dt: number): void };
      app: import('playcanvas').AppBase;
    } }).simulator;
    const lap = world.lagunitas!.lap;
    const car = game.car!;
    const start = game.time + 2;
    const sample = (s: number) => {
      const p = lap.at(643 + s);
      car.place(world, p.x, p.z, p.yaw, p.y + 1.5);
      game.time = start + s / lap.length * 105;
      formula.step();
    };
    for (let s = -5; s < lap.length + 6; s += 5) sample(s);
    game.center();
    game.time += 0.15;
    formula.frame(0.1);
    const model = app.root.findByName('Formula practice ghost') as import('playcanvas').Entity;
    const mesh = (model.findByName('Monocoque') as import('playcanvas').Entity).render!.meshInstances[0];
    return { count: formula.grid().drivers.length, best: formula.grid().drivers[0].best,
      opacity: (mesh.material as import('playcanvas').StandardMaterial).opacity, shadows: mesh.castShadow };
  });
  expect(ghost.best).toBeCloseTo(105);
  expect(ghost.count).toBe(1);
  expect(ghost.opacity).toBeGreaterThan(0);
  expect(ghost.opacity).toBeLessThan(0.5);
  expect(ghost.shadows).toBe(false);
  await advanceTime(page, 170);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('practice-ghost.png') });
  // A quicker Practice lap that went wide between gates must not replace the replay.
  const wide = await page.evaluate(() => {
    const { game, world, formula } = (window as unknown as { simulator: Sim & {
      formula: { grid(): import('../../src/gameplay/formula').Grid; step(): void };
    } }).simulator;
    const lap = world.lagunitas!.lap, d = formula.grid().drivers[0];
    for (let s = 25; s < lap.length + 6; s += 5) {
      const p = lap.at(643 + s, s === 125 ? -11 : 0);
      game.car!.place(world, p.x, p.z, p.yaw, p.y + 1.5);
      game.time = d.since + s / lap.length * 100;
      formula.step();
      if (d.lap === 3) break;
    }
    return [d.last, d.best];
  });
  expect(wide[0]).toBeCloseTo(100);
  expect(wide[1]).toBeCloseTo(105);
  await page.keyboard.press('e');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: /Golden yellow/ }).click();
  await dialog.getByRole('button', { name: /Practice/ }).click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 200);
  await expect(panel).toContainText('Best 1:45.00');
  expect(await page.evaluate(() => !!(window as unknown as { simulator: { app: import('playcanvas').AppBase } })
    .simulator.app.root.findByName('Formula practice ghost'))).toBe(false);
  // A new session starts cold. Returning a moving car to the garage clears
  // the wheel speeds immediately, before another physics step can cool it.
  expect((await tires()).heat).toBe(0);
  await driveFor(page, ['w'], 950);
  const moving = await tires();
  expect(moving.rolling).toBe(true);
  expect(moving.heat).toBeGreaterThan(0);
  await page.keyboard.press('Delete');
  expect(await tires()).toMatchObject({ stopped: true, heat: moving.heat });
});
