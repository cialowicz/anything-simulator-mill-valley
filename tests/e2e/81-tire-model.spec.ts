import { expect, test, type Page } from '@playwright/test';
import { advanceTime, driveFor, skipDrawing, startPlaying } from './controls';

interface Sample {
  dt: number;
  x: number;
  z: number;
  speed: number;
  slip: number;
  yaw: number;
  heading: number;
  gas: number;
  steer: number;
  handbrake: boolean;
  aidsEnabled: boolean;
  wheels: { front: boolean; contact: boolean; loaded: boolean; surface: string; u: number; tread: number; thrust: number; entryRatio: number | null }[];
}

interface GamePage {
  simulator: {
    game: import('../../src/gameplay/simulation').Simulation;
    world: import('../../src/world/map').MillValley;
    surfaceEffects: { marks: { segments: unknown[] } };
  };
  trace: Sample[];
}

test.describe.configure({ timeout: 180_000 });

// Observe every physical interval without advancing the simulation or substituting driver inputs.
async function record(page: Page) {
  await page.evaluate(() => {
    const host = window as unknown as GamePage;
    const car = host.simulator.game.car!;
    const step = car.step.bind(car);
    const deg = 180 / Math.PI;
    const trace: Sample[] = [];
    host.trace = trace;
    car.step = (dt, world) => {
      step(dt, world);
      if (host.trace !== trace) return;
      const b = car.body, v = b.velocity;
      trace.push({
        dt, x: b.position.x, z: b.position.z,
        speed: car.speed, slip: deg * Math.atan2(-v.dot(b.right), Math.max(0.1, car.speed)),
        yaw: -deg * b.angular.dot(b.up), heading: Math.atan2(v.x, -v.z),
        gas: car.controls.throttle, steer: car.controls.steer, handbrake: car.controls.handbrake,
        aidsEnabled: Object.values(car.aids).every(Boolean),
        wheels: car.wheels.map(w => ({
          front: w.front, contact: w.contact, loaded: w.contact && w.load > 0, surface: w.surface, u: w.rotation!.u,
          tread: w.radius * w.rate, thrust: w.rotation!.fx / (car.spec.mass * 9.81), entryRatio: w.rotation!.entryRatio,
        })),
      });
    };
  });
}

function drivingRearWheels(s: Sample) {
  const rear = s.wheels.filter(w => !w.front);
  return rear.every(w => w.loaded && w.tread !== 0) && rear[0].thrust + rear[1].thrust > 0.05
    && rear.some(w => w.tread - w.u > 0.05 * Math.abs(w.u));
}

function poweredArc(samples: Sample[], sign: number) {
  let run = 0, longest = 0, peak = 0;
  for (const s of samples) {
    peak = Math.max(peak, sign * s.slip);
    run = s.gas && sign * s.slip >= 4 && sign * s.yaw > 5 && drivingRearWheels(s) ? run + s.dt : 0;
    longest = Math.max(longest, run);
  }
  return { peak, longest };
}

/** Count power within a continuous one-second slide. On dirt a lock is allowed
 * and we check the front tires' pull between locks separately. */
function slideSeconds(samples: Sample[], mode: 'pilot' | 'power' | 'dirt') {
  let best = 0;
  const upper = mode === 'pilot' ? 20 : 25;
  let elapsed = 0;
  for (let start = 1; start < samples.length; start++) {
    elapsed += samples[start - 1].dt;
    if (mode === 'dirt' && elapsed < 0.55) continue;
    let t = 0, power = 0, travel = 0;
    for (let i = start; i < samples.length && t < 1 - 1e-9; i++) {
      const s = samples[i];
      if ((s.handbrake && mode !== 'dirt') || s.gas !== 1 || s.slip < 8 || s.slip > upper || s.speed <= 8 || s.yaw <= 5) break;
      const dt = Math.min(1 - t, s.dt);
      const delta = s.heading - samples[i - 1].heading;
      travel += Math.atan2(Math.sin(delta), Math.cos(delta)) * (dt / s.dt);
      if (drivingRearWheels(s)) power += dt;
      t += dt;
    }
    if (t >= 1 - 1e-9 && travel >= 5 * Math.PI / 180) best = Math.max(best, mode === 'dirt' ? t : power);
  }
  return best;
}

test('an assisted sports car launches, slides under power and recovers on dry pavement', async ({ page, browserName }, info) => {
  await startPlaying(page, browserName, '?quality=low&traffic=off&lab&driving=realistic');
  await skipDrawing(page);
  await page.evaluate(() => {
    const { game, world } = (window as unknown as GamePage).simulator;
    game.enterVehicle('lab-sport');
    const car = game.car!;
    const [a, b] = world.airfields.find(f => f.military)!.centerline;
    const yaw = Math.atan2(a.x - b.x, a.z - b.z);
    // Start diagonally so the turn and coast fit the width of the runway.
    car.place(game.world, a.x - 225 * Math.sin(yaw) - 2 * Math.cos(yaw), a.z - 225 * Math.cos(yaw) + 2 * Math.sin(yaw), yaw + 0.6);
    car.resetState();
    car.body.wake();
  });
  for (const enabled of [false, true]) {
    // Off is the next model along; Realistic is two on from there, past Default.
    for (let i = enabled ? 2 : 1; i > 0; i--) await page.keyboard.press('o');
    await advanceTime(page, 160);
    const setting = await page.evaluate(() => {
      const { game } = (window as unknown as GamePage).simulator;
      return { saved: game.drivingModel, active: game.car!.aids.steering, rotation: game.car!.wheels.every(w => !!w.rotation) };
    });
    expect(setting).toEqual({ saved: 'realistic', active: enabled, rotation: true });
  }
  await driveFor(page, ['w', 'Space'], 800);
  const held = await page.evaluate(() => {
    const { game, surfaceEffects } = (window as unknown as GamePage).simulator;
    const car = game.car!;
    return { speed: car.speed, rear: car.wheels.filter(w => !w.front).map(w => w.rate), marks: surfaceEffects.marks.segments.length };
  });
  expect(Math.abs(held.speed)).toBeLessThan(0.01);
  expect(held.rear).toEqual([0, 0]);
  expect(held.marks).toBe(0);
  await record(page);
  // 16 ms animation frames. The lab runs the exact 500/150 ms timing at 120 Hz.
  await driveFor(page, ['w'], 1984);
  await driveFor(page, ['d'], 496);
  await driveFor(page, ['d', 'Space'], 144);
  await driveFor(page, ['w'], 2000);
  await advanceTime(page, 1000);
  const samples = await page.evaluate(() => (window as unknown as GamePage).trace);
  await info.attach('sports-car-runway.json', { body: JSON.stringify(samples), contentType: 'application/json' });
  const entry = samples.find(s => s.steer > 0)!;
  const exit = samples.slice(samples.map(s => s.handbrake).lastIndexOf(true) + 1);
  const power = slideSeconds(exit, 'pilot');
  const peak = Math.max(...exit.map(s => Math.abs(s.slip)));
  const recovery = Math.abs(exit.at(-1)!.slip);
  const summary = JSON.stringify({ entry: entry.speed, power, peak, recovery });
  expect(Math.abs(entry.speed - 14), summary).toBeLessThan(0.6);
  expect(samples.every(s => s.aidsEnabled && s.wheels.every(w => w.surface === 'pavement')), summary).toBe(true);
  expect(samples.some(s => s.handbrake && s.wheels.filter(w => !w.front).every(w => w.tread === 0))).toBe(true);
  expect(power, summary).toBeGreaterThanOrEqual(0.75 - 1e-9);
  expect(peak, summary).toBeLessThan(30);
  expect(exit.every(s => s.speed > 0)).toBe(true);
  expect(exit.filter(s => s.gas === 1).at(-1)!.speed).toBeGreaterThanOrEqual(8);
  expect(recovery, summary).toBeLessThan(3);
});

test('the assisted sports car links bends on throttle alone with and without a lift', async ({ page, browserName }, info) => {
  await startPlaying(page, browserName, '?quality=low&traffic=off&lab&driving=realistic');
  await skipDrawing(page);
  for (const lift of [true, false]) {
    await page.evaluate(() => {
      const { game, world } = (window as unknown as GamePage).simulator;
      if (!game.car) game.enterVehicle('lab-sport');
      const car = game.car!;
      const [a, b] = world.airfields.find(f => f.military)!.centerline;
      const yaw = Math.atan2(a.x - b.x, a.z - b.z);
      car.place(game.world, a.x - 225 * Math.sin(yaw), a.z - 225 * Math.cos(yaw), yaw + 0.42);
      car.resetState();
      car.body.velocity = car.body.forward.scale(40 * 0.44704);
      car.body.wake();
    });
    await record(page);
    await page.keyboard.down('d');
    await advanceTime(page, 400);
    await page.keyboard.down('w');
    await advanceTime(page, 1008);
    if (lift) await page.keyboard.up('w');
    await page.keyboard.up('d');
    await page.keyboard.down('a');
    await advanceTime(page, 304);
    if (lift) await page.keyboard.down('w');
    await advanceTime(page, 1104);
    await page.keyboard.up('a');
    await page.keyboard.up('w');
    await advanceTime(page, 1200);

    const samples = await page.evaluate(() => (window as unknown as GamePage).trace);
    expect(samples.every(s => !s.handbrake && s.aidsEnabled && s.wheels.every(w => w.surface === 'pavement'))).toBe(true);
    expect(samples.some(s => s.steer < 0 && !s.gas)).toBe(lift);
    const bends = [1, -1].map(sign => {
      const turn = samples.filter(s => s.steer === sign);
      const delta = turn.at(-1)!.heading - turn[0].heading;
      return { ...poweredArc(turn, sign), travel: sign * Math.atan2(Math.sin(delta), Math.cos(delta)) * 180 / Math.PI };
    });
    const recovery = samples.at(-1)!;
    const report = JSON.stringify({ lift, bends, slip: recovery.slip, yaw: recovery.yaw });
    await info.attach(lift ? 'lift.json' : 'held.json', { body: report, contentType: 'application/json' });
    for (const bend of bends) {
      expect(bend.travel, report).toBeGreaterThan(25);
      expect(bend.longest, report).toBeGreaterThanOrEqual(0.5);
      expect(bend.peak, report).toBeGreaterThan(5);
      expect(bend.peak, report).toBeLessThan(8);
    }
    expect(Math.abs(recovery.slip), report).toBeLessThan(3);
    expect(Math.abs(recovery.yaw), report).toBeLessThan(5);
  }
});

test('the sports car holds the first right from the pits on full throttle after braking from 137 mph', async ({ page, browserName }, info) => {
  await startPlaying(page, browserName, '?quality=low&traffic=off&driving=realistic&at=Lagunitas-Ridge');
  await skipDrawing(page);
  await advanceTime(page, 350);
  await page.keyboard.press('e');
  await advanceTime(page, 400);
  expect(await page.evaluate(() => (window as unknown as GamePage).simulator.game.mode)).toBe('ridge-sport');
  await record(page);
  // Accelerate all the way out of the pits. Merge left, then make two
  // short corrections to reach the outside before the braking zone.
  await page.keyboard.down('w');
  await advanceTime(page, 9248);
  await driveFor(page, ['a'], 496);
  await advanceTime(page, 496);
  await driveFor(page, ['d'], 256);
  await advanceTime(page, 1504);
  await driveFor(page, ['a'], 256);
  await advanceTime(page, 240);
  await driveFor(page, ['d'], 256);
  await advanceTime(page, 2000);
  await page.keyboard.up('w');
  await page.keyboard.down('s');
  await advanceTime(page, 576);
  await page.keyboard.down('d');
  await advanceTime(page, 1536);
  await page.keyboard.up('s');
  await page.keyboard.down('w');
  await advanceTime(page, 3152);
  await page.keyboard.up('d');
  await advanceTime(page, 1040);
  await page.keyboard.up('w');
  const result = await page.evaluate(() => {
    const { simulator, trace } = window as unknown as GamePage;
    const lap = simulator.world.lagunitas!.lap;
    const approach = trace.slice(trace.findIndex(s => !s.gas)).map(s => ({ ...s, ...lap.project(s.x, s.z)! }));
    const powered = approach.slice(approach.findIndex(s => s.gas));
    const exit = powered.find(s => s.s >= 1320);
    const delta = exit ? exit.heading + lap.at(exit.s).yaw : 0;
    return {
      brakeMph: approach[0].speed / 0.44704, powerMph: powered[0].speed / 0.44704,
      inside: Math.max(...powered.map(s => s.d)), exitMph: (exit?.speed ?? 0) / 0.44704,
      error: Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta))) * 180 / Math.PI,
      // The inside curb can briefly take the spring load to zero with
      // the wheel still in contact. Count actual drive separately.
      paved: approach.every(s => s.wheels.every(w => w.contact && w.surface === 'pavement')),
      driving: powered.filter(s => s.s <= 1320 && s.wheels.some(w => !w.front && w.loaded && w.thrust > 0.05))
        .reduce((t, s) => t + s.dt, 0),
      assisted: trace.every(s => s.aidsEnabled && !s.handbrake),
      held: powered.every(s => s.gas === 1 && (s.s >= 1300 || s.steer === 1)),
    };
  });
  const report = JSON.stringify(result);
  await info.attach('first-right.json', { body: report, contentType: 'application/json' });
  expect(result.brakeMph, report).toBeGreaterThan(135);
  expect(result.brakeMph, report).toBeLessThan(140);
  expect(result.powerMph, report).toBeGreaterThan(78);
  expect(result.powerMph, report).toBeLessThan(82);
  expect(result.inside, report).toBeGreaterThan(2);
  expect(result.exitMph, report).toBeGreaterThan(70);
  expect(result.driving, report).toBeGreaterThan(3);
  expect(result.error, report).toBeLessThan(12);
  expect(result, report).toMatchObject({ paved: true, assisted: true, held: true });
});

test('at Lagunitas the sports car rotates on late throttle between steering taps', async ({ page, browserName }, info) => {
  await startPlaying(page, browserName, '?quality=low&traffic=off&driving=realistic');
  await skipDrawing(page);
  await page.evaluate(() => {
    const { game, world } = (window as unknown as GamePage).simulator;
    game.enterVehicle('sport');
    const p = world.lagunitas!.lap.at(1195, -1);
    const car = game.car!;
    car.place(game.world, p.x, p.z, p.yaw - 0.12);
    car.resetState();
    car.body.velocity = car.body.forward.scale(60 * 0.44704);
    car.body.wake();
  });
  await record(page);
  await driveFor(page, ['w'], 256);
  await driveFor(page, ['s'], 256);
  await driveFor(page, ['d'], 496);
  await advanceTime(page, 752);
  // Wait until after clipping the inside of the bend. Two steering
  // corrections under power, with a quarter second to react between them.
  await page.keyboard.down('d');
  await advanceTime(page, 256);
  await page.keyboard.down('w');
  await advanceTime(page, 256);
  await page.keyboard.up('d');
  await advanceTime(page, 256);
  await driveFor(page, ['d'], 256);
  await advanceTime(page, 752);
  await page.keyboard.up('w');
  const { samples, error } = await page.evaluate(() => {
    const { simulator, trace } = window as unknown as GamePage;
    const lap = simulator.world.lagunitas!.lap;
    const samples = trace.map(p => ({ ...p, offset: lap.project(p.x, p.z)!.d }));
    const end = samples.at(-1)!;
    const delta = end.heading + lap.at(lap.project(end.x, end.z)!.s).yaw;
    return { samples, error: Math.atan2(Math.sin(delta), Math.cos(delta)) * 180 / Math.PI };
  });
  const gas = samples.findIndex(s => s.gas && s.steer);
  const inside = Math.max(...samples.slice(0, gas).map(s => s.offset));
  const apex = samples.findIndex(s => s.offset === inside);
  const delay = samples.slice(apex, gas).reduce((t, s) => t + s.dt, 0);
  const exit = samples.slice(gas);
  const { peak, longest } = poweredArc(exit, 1);
  const report = JSON.stringify({ inside, delay, peak, longest, error });
  await info.attach('apex.json', { body: report, contentType: 'application/json' });
  expect(samples.every(s => s.aidsEnabled && !s.handbrake && s.wheels.every(w => w.loaded && w.surface === 'pavement')), report).toBe(true);
  expect(inside, report).toBeGreaterThan(2);
  expect(delay, report).toBeGreaterThan(0.2);
  expect(peak, report).toBeGreaterThan(5);
  expect(peak, report).toBeLessThan(9);
  expect(longest, report).toBeGreaterThan(0.4);
  expect(Math.abs(error), report).toBeLessThan(6);
  expect(Math.abs(exit.at(-1)!.slip), report).toBeLessThan(3);
});

test('the coupe and Nightcar slide under power and the hatchback and RS Wagon pull through dirt turns', async ({ page, browserName }, info) => {
  await startPlaying(page, browserName, '?quality=low&traffic=off&lab&driving=realistic');
  await skipDrawing(page);
  for (const model of ['coupe', 'nightcar', 'hatchback', 'rs6']) {
    const dirt = model === 'hatchback' || model === 'rs6';
    await page.evaluate(({ model, dirt }) => {
      const { game, world } = (window as unknown as GamePage).simulator;
      if (game.current) game.goHome(game.current);
      if (!game.enterVehicle('lab-' + model)) throw new Error(model);
      const car = game.car!;
      if (dirt) {
        // A broad exposed patch on the real terrain. The shoulder at Lagunitas
        // is too narrow for four pulses without crossing back onto pavement.
        car.place(game.world, -16325, -2070, 0);
      } else {
        const [a, b] = world.airfields.find(f => f.military)!.centerline;
        const yaw = Math.atan2(a.x - b.x, a.z - b.z);
        // Center the complete slide and coast on the 45 m strip. The
        // Nightcar now comes back farther across the runway after lift.
        const offset = model === 'nightcar' ? 0 : 6;
        car.place(game.world, a.x - 225 * Math.sin(yaw) + offset * Math.cos(yaw), a.z - 225 * Math.cos(yaw) - offset * Math.sin(yaw), yaw + 1);
      }
      car.resetState();
      car.body.velocity = car.body.forward.scale(dirt ? 14 : 40 * 0.44704);
      car.body.wake();
    }, { model, dirt });
    await record(page);
    if (dirt) {
      await page.keyboard.down('w');
      await driveFor(page, ['d'], 304);
      for (let n = 0; n < 4; n++) {
        await driveFor(page, ['d', 'Space'], 128);
        await driveFor(page, ['a'], 96);
        await advanceTime(page, 96);
        await driveFor(page, ['d'], 208);
      }
      await page.keyboard.up('w');
    } else await driveFor(page, ['w', 'd'], 3000);
    await advanceTime(page, dirt ? 1008 : 1200);
    const samples = await page.evaluate(() => (window as unknown as GamePage).trace);
    const seconds = slideSeconds(samples, dirt ? 'dirt' : 'power');
    const peak = Math.max(...samples.map(s => Math.abs(s.slip)));
    const recovery = Math.abs(samples.at(-1)!.slip);
    const frontImpulse: number[] = [];
    if (dirt) {
      let locked = false;
      for (const s of samples) {
        if (s.handbrake) {
          locked = true;
          continue;
        }
        if (locked) frontImpulse.push(0);
        locked = false;
        if (s.gas && frontImpulse.length)
          for (const w of s.wheels) if (w.front) frontImpulse[frontImpulse.length - 1] += w.thrust * s.dt;
      }
    }
    const report = JSON.stringify({ model, peak, seconds, recovery, frontImpulse });
    await info.attach(model + '.json', { body: report, contentType: 'application/json' });
    expect(samples.every(s => s.aidsEnabled && s.wheels.every(w => w.surface === (dirt ? 'dirt' : 'pavement'))), report).toBe(true);
    expect(seconds, report).toBeGreaterThanOrEqual((dirt ? 1 : 0.75) - 1e-9);
    expect(recovery, report).toBeLessThan(3);
    if (dirt) {
      expect(peak, report).toBeLessThan(30);
      expect(frontImpulse, report).toHaveLength(4);
      expect(frontImpulse.every(n => n > 0), report).toBe(true);
    }
  }
});

test('the Maluch, sedan and AWD cars retain their own drive split through a lock and brake into a bend', async ({ page, browserName }, info) => {
  await startPlaying(page, browserName, '?quality=low&traffic=off&lab&driving=realistic');
  await skipDrawing(page);
  const read = () => page.evaluate(() => {
    const car = (window as unknown as GamePage).simulator.game.car!;
    const v = car.body.velocity;
    const axle = (front: boolean) => {
      const wheels = car.wheels.filter(w => w.front === front);
      return {
        load: wheels.reduce((sum, w) => sum + w.load, 0),
        drive: wheels.reduce((sum, w) => sum + w.rotation!.drive, 0),
        request: wheels.reduce((sum, w) => sum + w.rotation!.requestedDrive, 0),
        stopped: wheels.every(w => w.rate === 0),
      };
    };
    const front = axle(true), rear = axle(false);
    return {
      front, rear, frontShare: front.load / (front.load + rear.load),
      heading: Math.atan2(v.x, -v.z), speed: car.speed, brake: car.controls.brake,
      slip: Math.atan2(v.dot(car.body.right), car.speed) * 180 / Math.PI,
      paved: car.wheels.every(w => w.contact && w.surface === 'pavement'),
    };
  });
  for (const model of ['maluch', 'sedan', 'suv', 'rstron', 'webcar']) {
    await page.evaluate(model => {
      const { game, world } = (window as unknown as GamePage).simulator;
      if (game.current) game.goHome(game.current);
      if (!game.enterVehicle('lab-' + model)) throw new Error(model);
      const car = game.car!;
      const [a, b] = world.airfields.find(f => f.military)!.centerline;
      const yaw = Math.atan2(a.x - b.x, a.z - b.z);
      car.place(game.world, a.x - 225 * Math.sin(yaw) - 8 * Math.cos(yaw), a.z - 225 * Math.cos(yaw) + 8 * Math.sin(yaw), yaw);
      car.resetState();
      car.body.velocity = car.body.forward.scale(14);
      car.body.wake();
    }, model);
    await advanceTime(page, 160);
    const rolling = await read();
    await page.keyboard.down('w');
    await driveFor(page, ['Space'], 240);
    const lock = await read();
    await advanceTime(page, 640);
    await page.keyboard.up('w');
    const release = await read();
    await page.keyboard.down('d');
    await advanceTime(page, 400);
    const turn = await read();
    await driveFor(page, ['s'], 480);
    await page.keyboard.up('d');
    const brake = await read();
    await advanceTime(page, 800);
    const coast = await read();
    const samples = { rolling, lock, release, turn, brake, coast };
    await info.attach(model + '.json', { body: JSON.stringify(samples), contentType: 'application/json' });
    expect(Object.values(samples).every(s => s.paved), model).toBe(true);
    if (model === 'maluch') expect(rolling.frontShare).toBeCloseTo(0.38, 2);
    if (model === 'sedan') expect(rolling.frontShare).toBeCloseTo(0.59, 2);

    // Locking the rear axle neither lends its torque to the front nor cuts front drive.
    expect(lock.rear.stopped, model).toBe(true);
    expect(lock.rear.drive, model).toBe(0);
    expect(lock.front.drive, model).toBeLessThanOrEqual(lock.front.request + 1e-6);
    expect(lock.front.drive > 0, model).toBe(model !== 'maluch');
    expect(release.front.drive > 0, model).toBe(model !== 'maluch');
    expect(release.rear.drive > 0, model).toBe(model !== 'sedan');
    expect(release.rear.stopped, model).toBe(false);
    expect(release.speed, model).toBeGreaterThan(lock.speed);

    // Heading comes from velocity so a spinning body cannot pass as a tighter turn.
    const delta = brake.heading - turn.heading;
    expect(Math.atan2(Math.sin(delta), Math.cos(delta)), model).toBeGreaterThan(10 * Math.PI / 180);
    expect(brake.brake, model).toBe(1);
    expect(brake.speed, model).toBeLessThan(turn.speed - 2);
    expect(brake.frontShare, model).toBeGreaterThan(rolling.frontShare);
    expect(Math.abs(coast.slip), model).toBeLessThan(3);
  }
});

test('coasting into a bend with aids off keeps the sports car and Maluch controllable', async ({ page, browserName }) => {
  await startPlaying(page, browserName, '?quality=low&traffic=off&lab&driving=realistic');
  await skipDrawing(page);
  for (const model of ['sport', 'maluch']) {
    await page.evaluate(model => {
      const { game } = (window as unknown as GamePage).simulator;
      if (game.current) game.goHome(game.current);
      if (!game.enterVehicle('lab-' + model)) throw new Error(model);
    }, model);
    // The lab keeps its temporary comparison setting across vehicle changes.
    if (model === 'sport') await page.keyboard.press('o');
    await advanceTime(page, 160);
    const aidsOff = await page.evaluate(() => {
      const { game, world } = (window as unknown as GamePage).simulator;
      const car = game.car!;
      const [a, b] = world.airfields.find(f => f.military)!.centerline;
      const yaw = Math.atan2(a.x - b.x, a.z - b.z);
      car.place(game.world, a.x - 225 * Math.sin(yaw), a.z - 225 * Math.cos(yaw), yaw + 0.38);
      car.resetState();
      car.body.velocity = car.body.forward.scale(45 * 0.44704);
      car.body.wake();
      return !Object.values(car.aids).some(Boolean);
    });
    expect(aidsOff, model).toBe(true);
    await record(page);
    await driveFor(page, ['d'], 1008);
    await advanceTime(page, 1504);
    const run = await page.evaluate(() => (window as unknown as GamePage).trace);
    expect(run.every(s => s.gas === 0 && !s.handbrake && !s.aidsEnabled &&
      s.wheels.every(w => w.surface === 'pavement')), model).toBe(true);
    const delta = run.filter(s => s.steer === 1).at(-1)!.heading - run[0].heading;
    expect(Math.atan2(Math.sin(delta), Math.cos(delta)), model).toBeGreaterThan(15 * Math.PI / 180);
    expect(Math.max(...run.map(s => Math.abs(s.slip))), model).toBeLessThan(20);
    expect(Math.abs(run.at(-1)!.slip), model).toBeLessThan(5);
  }
});

test('the off-roader and pickup pull through a dirt bend on both axles and straighten on release', async ({ page, browserName }, info) => {
  await startPlaying(page, browserName, '?quality=low&traffic=off&lab&driving=realistic');
  await skipDrawing(page);
  for (const model of ['offroad', 'pickup']) {
    await page.evaluate(model => {
      const { game } = (window as unknown as GamePage).simulator;
      if (game.current) game.goHome(game.current);
      if (!game.enterVehicle('lab-' + model)) throw new Error(model);
      const car = game.car!;
      // The same exposed dirt as the hatchback run, at the 30 mph utility test entry.
      car.place(game.world, -16325, -2070, 0);
      car.resetState();
      car.body.velocity = car.body.forward.scale(30 * 0.44704);
      car.body.wake();
    }, model);
    await record(page);
    await driveFor(page, ['w', 'd'], 1520);
    await advanceTime(page, 1200);
    const samples = await page.evaluate(() => (window as unknown as GamePage).trace);
    await info.attach(model + '-dirt.json', { body: JSON.stringify(samples), contentType: 'application/json' });
    const turn = samples.filter(s => s.gas === 1 && s.steer === 1);
    const duration = turn.reduce((t, s) => t + s.dt, 0);
    expect(duration, model).toBeGreaterThan(1.4);
    expect(samples.every(s => s.aidsEnabled && !s.handbrake && s.wheels.every(w => w.surface === 'dirt')), model).toBe(true);
    // Measure useful pull from the loaded contact patches, in fractions of vehicle weight.
    for (const front of [true, false]) {
      let impulse = 0;
      for (const s of turn) for (const w of s.wheels) if (w.front === front && w.loaded) impulse += w.thrust * s.dt;
      expect(impulse / duration, model).toBeGreaterThan(0.1);
    }
    const exit = turn.at(-1)!;
    const angle = exit.heading - turn[0].heading;
    expect(Math.atan2(Math.sin(angle), Math.cos(angle)) * 180 / Math.PI, model).toBeGreaterThan(35);
    expect(exit.speed, model).toBeGreaterThan(turn[0].speed + 2);
    expect(Math.max(...samples.map(s => Math.abs(s.slip))), model).toBeLessThan(10);
    const coast = samples.at(-1)!;
    expect(coast.gas).toBe(0);
    expect(coast.steer).toBe(0);
    expect(Math.abs(coast.slip), model).toBeLessThan(1);
    expect(Math.abs(coast.yaw), model).toBeLessThan(2);
  }
});

test('in free drive the sports car brakes on dirt and rejoins from the Lagunitas gravel without damage', async ({ page, browserName }, info) => {
  await startPlaying(page, browserName, '?quality=low&traffic=off&driving=realistic');
  await skipDrawing(page);
  const place = (station: number, offset: number, angle: number, speed: number) => page.evaluate(({ station, offset, angle, speed }) => {
    const { game, world } = (window as unknown as GamePage).simulator;
    if (!game.car) game.enterVehicle('sport');
    const car = game.car!;
    const p = world.lagunitas!.lap.at(station, offset);
    car.place(game.world, p.x, p.z, p.yaw + angle);
    car.resetState();
    car.body.velocity = car.body.forward.scale(speed);
    car.body.wake();
  }, { station, offset, angle, speed });
  const read = () => page.evaluate(() => {
    const { game } = (window as unknown as GamePage).simulator;
    const car = game.car!;
    return { speed: car.speed, condition: game.current!.condition, surfaces: car.wheels.map(w => w.contact && w.surface) };
  });
  await place(520, -10.7, 0, 14);
  await driveFor(page, ['s'], 400);
  const dirt = await read();
  expect(dirt.surfaces).toEqual(Array(4).fill('dirt'));
  expect(dirt.speed).toBeLessThan(13);

  // Replay the original sequence from docs/dynamics-lab/keyboard.md: into the bed under
  // braking, then a short steer under power. The bed stops the car, and lets it drive out
  // (specs/82-driving-model.md#the-circuits-edges).
  await place(3775, 3, -0.18, 0);
  await driveFor(page, ['w'], 2640);
  await driveFor(page, ['s', 'a'], 1760);
  const bed = await read();
  expect(bed.surfaces).toContain('sand');
  expect(bed.speed).toBeLessThan(6);
  await driveFor(page, ['a'], 1280);
  await driveFor(page, ['w', 'a'], 720);
  await driveFor(page, ['w'], 4160);
  const road = await read();
  await info.attach('Lagunitas.json', { body: JSON.stringify({ dirt, bed, road }), contentType: 'application/json' });
  expect(road.condition).toBe(100);
  expect(road.speed).toBeGreaterThan(8);
  expect(road.surfaces).toEqual(Array(4).fill('pavement'));
});

test('a rolling traffic handoff starts with four rolling wheels and the touch stick releases cleanly', async ({ page, browserName }) => {
  await startPlaying(page, browserName, '?quality=low&traffic=off&input=touch');
  await skipDrawing(page);
  await page.evaluate(() => {
    const { game, world } = (window as unknown as GamePage).simulator;
    const [a, b] = world.airfields[0].centerline;
    const x = a.x + 0.2 * (b.x - a.x), z = a.z + 0.2 * (b.z - a.z), yaw = Math.atan2(a.x - b.x, a.z - b.z);
    game.placeWalker({ x: x + 1, z, yaw });
    // Supply a repeatable traffic pose, then let the normal handoff create the dynamic car.
    const traffic = game.npcs;
    game.npcs = {
      step() {}, obstacles: () => [],
      carAt: () => ({ id: 7, name: 'Sam', distance: 1 }),
      takeCar() {
        game.npcs = traffic;
        return { style: 'sport', paint: 0x2266aa, x, z, yaw, speed: 6 };
      },
    };
  });
  await page.keyboard.press('e');
  await record(page);
  await advanceTime(page, 160);
  const first = await page.evaluate(() => (window as unknown as GamePage).trace[0]);
  expect(first.wheels).toHaveLength(4);
  for (const w of first.wheels) {
    expect(w.loaded).toBe(true);
    expect(w.entryRatio).toBeCloseTo(0, 5);
    expect(w.tread).toBeCloseTo(6, 1);
  }
  const box = (await page.getByRole('group', { name: 'Movement stick' }).boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + box.width / 4, y - box.height / 3, { steps: 4 });
  await advanceTime(page, 320);
  const controls = () => page.evaluate(() => (window as unknown as GamePage).simulator.game.car!.controls);
  expect((await controls()).throttle).toBeGreaterThan(0.1);
  expect((await controls()).steer).toBeGreaterThan(0.05);
  await page.mouse.up();
  await advanceTime(page, 160);
  expect(await controls()).toMatchObject({ throttle: 0, steer: 0, handbrake: false });
});

test('road cars hold the first right at Lagunitas under power with default aids', async ({ page, browserName }, info) => {
  await startPlaying(page, browserName, '?quality=low&traffic=off&lab&driving=realistic');
  await skipDrawing(page);
  for (const [model, station, mph, brake, turn, power, target] of [
    // Entry and throttle speeds in mph. Key durations in ms, including the final W+D hold.
    ['rs6', 1104, 130, 256, 1568, 3600, 79],
    ['rstron', 1118, 123, 256, 1296, 3728, 76],
    ['coupe', 1140, 100, 240, 752, 4048, 75],
    ['sedan', 1147, 92, 240, 480, 4432, 74],
    ['hatchback', 1147, 90, 240, 384, 4576, 75],
  ] as const) {
    await page.evaluate(({ model, station, mph }) => {
      const { game, world } = (window as unknown as GamePage).simulator;
      if (game.current) game.goHome(game.current);
      if (!game.enterVehicle('lab-' + model)) throw new Error(model);
      const car = game.car!, p = world.lagunitas!.lap.at(station, -4.3);
      car.place(game.world, p.x, p.z, p.yaw - 0.03);
      car.resetState();
      car.body.velocity = car.body.forward.scale(mph * 0.44704);
      car.body.wake();
    }, { model, station, mph });
    await record(page);
    await page.keyboard.down('s');
    await advanceTime(page, brake);
    await page.keyboard.down('d');
    await advanceTime(page, turn);
    await page.keyboard.up('s');
    await page.keyboard.down('w');
    await advanceTime(page, power);
    await page.keyboard.up('d');
    await advanceTime(page, 800);
    await page.keyboard.up('w');
    const result = await page.evaluate(() => {
      const { simulator, trace } = window as unknown as GamePage;
      const lap = simulator.world.lagunitas!.lap;
      const samples = trace.slice(trace.findIndex(s => s.gas)).map(s => ({ ...s, ...lap.project(s.x, s.z)! }));
      const exit = samples.find(s => s.s >= 1320);
      const turn = samples.filter(s => s.s <= 1320);
      const delta = exit ? exit.heading + lap.at(exit.s).yaw : 0;
      return {
        powerMph: samples[0].speed / 0.44704, inside: Math.max(...turn.map(s => s.d)),
        exitMph: (exit?.speed ?? 0) / 0.44704, offset: exit?.d,
        error: Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta))) * 180 / Math.PI,
        off: turn.find(s => s.wheels.some(w => !w.contact || w.surface !== 'pavement'))?.s,
        assisted: trace.every(s => s.aidsEnabled && !s.handbrake),
        held: turn.every(s => s.gas === 1 && (s.s >= 1300 || s.steer === 1)),
      };
    });
    const report = JSON.stringify({ model, ...result });
    await info.attach(model + '-first-right.json', { body: report, contentType: 'application/json' });
    expect.soft(Math.abs(result.powerMph - target), report).toBeLessThan(2);
    expect.soft(result.inside, report).toBeGreaterThan(2);
    expect.soft(result.exitMph, report).toBeGreaterThan(65);
    expect.soft(result.error, report).toBeLessThan(12);
    expect.soft(result.off, report).toBeUndefined();
    expect.soft(result, report).toMatchObject({ assisted: true, held: true });
  }
});
