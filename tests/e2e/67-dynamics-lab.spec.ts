// The drivable vehicle lab (specs/67-dynamics-lab.md#the-drivable-lab-lab): ?lab starts at Bolinas
// Mesa Air Base with every wheeled vehicle in a row and cones on the runway, O toggles aids with a strip saying which, and driving into a cone knocks it flat.
import { expect, test, type Page } from '@playwright/test';
import { advanceTime, captureMouse, driveFor, skipDrawing, startPlaying, state } from './controls';

type Simulator = {
  game: import('../../src/gameplay/simulation').Simulation;
  vehicles: Map<string, import('../../src/engine/actors').PlayerVehicleActor>;
  furniture: import('../../src/gameplay/furniture').Furniture;
  labPanel: { setup: string; reading: { kmh: number } | null } | null;
};

test('?lab: the row and the cones, O toggles aids, and cones go down', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&lab&driving=realistic');
  await skipDrawing(page);
  const start = await page.evaluate(() => {
    const { game, furniture } = (window as unknown as { simulator: Simulator }).simulator;
    const lab = [...game.vehicles.values()].filter((v) => v.id.startsWith('lab-'));
    const sedan = game.entry('lab-sedan')!;
    return {
      x: game.walker.x,
      z: game.walker.z,
      lab: lab.length,
      cones: furniture.poles.filter((p) => p.kind === 'cone').length,
      sedan: { x: sedan.physics.body.position.x, z: sedan.physics.body.position.z },
    };
  });
  // Started at the lab, on foot, a few meters from the row.
  expect(start.lab).toBe(33);
  expect(start.cones).toBeGreaterThan(50);
  expect(Math.hypot(start.x - start.sedan.x, start.z - start.sedan.z)).toBeLessThan(80);
  await expect(page.locator('#vehicle-lab')).toBeHidden();

  // Into the sedan: it starts on physical handling with aids.
  await page.evaluate(() => (window as unknown as { simulator: Simulator }).simulator.game.enterVehicle('lab-sedan'));
  await advanceTime(page, 500);
  expect((await state(page)).mode).toBe('lab-sedan');
  const strip = page.locator('#vehicle-lab');
  await expect(strip).toContainText('Realistic');
  const handling = () =>
    page.evaluate(() => {
      const car = (window as unknown as { simulator: Simulator }).simulator.game.entry('lab-sedan')!.physics as import('../../src/physics/car').Car;
      return { physical: car.wheels.every(w => w.physical), aids: Object.values(car.aids).filter(Boolean).length, handling: car.handling };
    });
  expect(await handling()).toEqual({ physical: true, aids: 5, handling: 'realistic' });
  for (const [label, want] of [
    ['Realistic (No Aids)', { physical: true, aids: 0, handling: 'realistic' }],
    ['Default', { physical: true, aids: 5, handling: 'arcade' }],
    ['Realistic', { physical: true, aids: 5, handling: 'realistic' }],
  ] as const) {
    await page.keyboard.press('o');
    await advanceTime(page, 200);
    expect(await handling()).toEqual(want);
    await expect(strip).toContainText(label);
  }

  // Straight down the slalom's line on physical handling: a cone goes down, and the car keeps going.
  const line = await page.evaluate(() => {
    const { furniture } = (window as unknown as { simulator: Simulator }).simulator;
    const cones = furniture.poles.filter((p) => p.kind === 'cone');
    return { first: { x: cones[0].x, z: cones[0].z }, second: { x: cones[1].x, z: cones[1].z } };
  });
  const dx = line.second.x - line.first.x,
    dz = line.second.z - line.first.z,
    len = Math.hypot(dx, dz);
  await page.evaluate(
    ({ x, z, yaw }) => {
      const e = (window as unknown as { simulator: Simulator }).simulator.game.entry('lab-sedan')!;
      e.physics.place((window as unknown as { simulator: Simulator }).simulator.game.world, x, z, yaw);
    },
    { x: line.first.x - (dx / len) * 25, z: line.first.z - (dz / len) * 25, yaw: Math.atan2(-dx, -dz) },
  );
  await advanceTime(page, 300);
  await driveFor(page, ['w'], 4000);
  const after = await page.evaluate(() => {
    const { furniture, labPanel } = (window as unknown as { simulator: Simulator }).simulator;
    return { down: furniture.poles.filter((p) => p.kind === 'cone' && p.state !== 'up').length, kmh: labPanel?.reading?.kmh ?? 0 };
  });
  expect(after.down).toBeGreaterThan(0);
  expect(after.kmh).toBeGreaterThan(20);
  await expect(strip).toContainText('km/h');

  // The nearby tanks steer on tracks and stay outside the comparison.
  const enteredTank = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Simulator }).simulator;
    return game.enterVehicle(game.vehicles.find(v => v.model === 'tank')!.id);
  });
  expect(enteredTank).toBe(true);
  await advanceTime(page, 200);
  await expect(strip).toBeHidden();
  await page.keyboard.press('o');
  await advanceTime(page, 200);
  expect(await page.evaluate(() => (window as unknown as { simulator: Simulator }).simulator.labPanel!.setup)).toBe('realistic');
});

async function rollOnRunway(page: Page, mph: number) {
  await page.evaluate((speed) => {
    const { game, furniture } = (window as unknown as { simulator: Simulator }).simulator;
    const [a, b] = furniture.poles.filter((p) => p.kind === 'cone');
    const dx = b.x - a.x, dz = b.z - a.z;
    const car = game.car!;
    // Start well before the slalom, heading along the runway.
    car.place(game.world, a.x - 10 * dx, a.z - 10 * dz, Math.atan2(-dx, -dz));
    car.body.wake();
    car.body.velocity = car.body.forward.scale(speed);
  }, mph * 0.44704);
}

test('?lab: full right stays right during a 100 mph handbrake slide', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&lab&driving=realistic');
  await skipDrawing(page);
  await page.evaluate(() => (window as unknown as { simulator: Simulator }).simulator.game.enterVehicle('lab-rstron'));
  await advanceTime(page, 200);
  await expect(page.locator('#vehicle-lab')).toContainText('Realistic');
  await rollOnRunway(page, 100);
  await page.keyboard.down('Space');
  await page.keyboard.down('d');
  await advanceTime(page, 480);
  for (let i = 0; i < 5; i++) {
    await advanceTime(page, 80);
    const steering = await page.evaluate(() => {
      const car = (window as unknown as { simulator: Simulator }).simulator.game.car!;
      return {
        assisted: car.aids.steering && car.aids.stability,
        locked: car.controls.handbrake && car.wheels.filter((w) => !w.front).every((w) => w.rate === 0),
        right: car.wheels.filter((w) => w.front).every((w) => w.steer > 0.4),
      };
    });
    expect(steering).toEqual({ assisted: true, locked: true, right: true });
  }
  await page.keyboard.up('d');
  await page.keyboard.up('Space');
});

test('?lab: the Nightcar settles after a short steering tap at 135 mph under power', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&lab&driving=realistic');
  await skipDrawing(page);
  await page.evaluate(() => (window as unknown as { simulator: Simulator }).simulator.game.enterVehicle('lab-nightcar'));
  await advanceTime(page, 200);
  await page.keyboard.down('w');
  for (const key of ['d', 'a']) {
    if (key === 'a') await page.keyboard.press('o');
    await advanceTime(page, 200);
    await expect(page.locator('#vehicle-lab')).toContainText(key === 'd' ? 'Realistic' : 'Realistic (No Aids)');
    await rollOnRunway(page, 135);
    await page.keyboard.down(key);
    await advanceTime(page, 100);
    const angle = () => page.evaluate(() => (window as unknown as { simulator: Simulator }).simulator.game.car!.steerAngle);
    expect((await angle()) * (key === 'd' ? 1 : -1)).toBeGreaterThan(0.005);
    await page.keyboard.up(key);
    await advanceTime(page, 80);
    expect(await angle()).toBe(0);
    await advanceTime(page, 600);
    const motion = await page.evaluate(() => {
      const car = (window as unknown as { simulator: Simulator }).simulator.game.car!;
      return { speed: car.speed, yaw: car.body.angular.dot(car.body.up), turn: car.pathRate };
    });
    expect(motion.speed).toBeGreaterThan(130 * 0.44704);
    expect(Math.abs(motion.yaw)).toBeLessThan(0.03);
    expect(Math.abs(motion.turn)).toBeLessThan(0.03);
  }
  await page.keyboard.up('w');
});

test('?lab: Formula 88 in the row and Your car drives without starting a race', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off&lab&driving=realistic');
  await skipDrawing(page);
  await page.keyboard.press('Escape');
  const picker = page.locator('#your-car');
  await expect(picker.locator('optgroup[label="Performance"] option[value="formula"]')).toHaveText('Formula 88');
  await picker.selectOption('formula');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 300);

  const cars = await page.evaluate(() => {
    const { game, vehicles } = (window as unknown as { simulator: Simulator }).simulator;
    return [game.layout.yours, 'lab-formula'].map((id) => {
      const actor = vehicles.get(id)!;
      return {
        model: game.entry(id)!.model,
        widths: actor.root.children.filter((c) => c.name === 'Wheel').map((w) => w.getLocalScale().x),
      };
    });
  });
  expect(cars).toHaveLength(2);
  for (const car of cars) {
    expect(car.model).toBe('formula');
    expect(car.widths).toHaveLength(4);
    expect(car.widths[0]).toBeCloseTo(0.303);
    expect(car.widths[2]).toBeCloseTo(0.43);
  }

  await page.evaluate(() => (window as unknown as { simulator: Simulator }).simulator.game.enterVehicle('lab-formula'));
  await advanceTime(page, 200);
  await driveFor(page, ['w'], 1200);
  await expect(page.locator('#vehicle-lab')).toContainText('Realistic');
  await expect(page.locator('#formula-timing')).toBeHidden();
  const speed = await page.evaluate(() => (window as unknown as { simulator: Simulator }).simulator.game.car!.speed);
  expect(speed).toBeGreaterThan(5);
});
