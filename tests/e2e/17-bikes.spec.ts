import { expect, test, type Page } from '@playwright/test';
import { advanceTime, driveFor, startPlaying, state, skipDrawing } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  world: import('../../src/world/map').MillValley;
  app: import('playcanvas').AppBase;
  walker: import('../../src/engine/actors').WalkerActor;
  vehicles: Map<string, import('../../src/engine/actors').PlayerVehicleActor>;
};

/** Distances in world space, after the skin bones and the leaned frame have moved. */
async function contacts(page: Page, id: string) {
  return page.evaluate((id) => {
    const { vehicles, walker } = (window as unknown as { simulator: Sim }).simulator;
    const bike = vehicles.get(id)!;
    const model = bike.built as import('../../src/world/models').BikeModel;
    const [x, y, z] = model.hand;
    const [width, height, depth] = model.support;
    const rider = walker.person;
    const h = rider.rig.height;
    const point = bike.root.getPosition().clone();
    return (['left', 'right'] as const).flatMap(side => {
      const sign = side === 'left' ? -1 : 1;
      const name = side === 'left' ? 'Left' : 'Right';
      const palm = rider.part(`${side}Forearm`).getWorldTransform().transformPoint(point.set(0, -rider.rig.lower, 0));
      const grip = bike.root.getWorldTransform().transformPoint(point.set(sign * x, y, z));
      const shoe = rider.root.findByName(name + ' shoe')!;
      const sole = shoe.getWorldTransform().transformPoint(point.set(0, -h * 0.06 / 1.75, -h * 0.055));
      const support = model.crank
        ? bike.root.findByName(name + ' pedal')!.getWorldTransform().transformPoint(point.set(sign * width, 0.0125, 0))
        : bike.root.getWorldTransform().transformPoint(point.set(sign * width, height, depth));
      return [palm.distance(grip), sole.distance(support)];
    });
  }, id);
}

test('hop on the BMX beside the start and ride it, drawn in the saddle', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const door = game.entryPoint('bmx', -1);
    Object.assign(game.walker, { x: door.x, z: door.z, y: door.y });
  });
  await advanceTime(page, 160);
  await expect(page.locator('#prompt')).toContainText('E · Ride BMX');
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toHaveText('BMX');
  await driveFor(page, ['w'], 2500);
  expect((await state(page)).speed).toBeGreaterThan(3);
  // The hero is drawn, sitting about a saddle's height above the ground by the bike.
  const rider = await page.evaluate(() => {
    const { game, app } = (window as unknown as { simulator: Sim }).simulator;
    const person = app.root.find((e) => e.name === 'Person' && e.enabled);
    const bike = game.active;
    const near = person
      .map((p) => p.getPosition())
      .map((p) => ({ d: Math.hypot(p.x - bike.x, p.z - bike.z), up: p.y - bike.y }))
      .sort((a, b) => a.d - b.d)[0];
    return near;
  });
  expect(rider.d).toBeLessThan(1);

  // W is up now. The bike keeps rolling, but the rider holds the same pedal stroke.
  const legs = () => page.evaluate(() => {
    const { walker, vehicles } = (window as unknown as { simulator: Sim }).simulator;
    const pedal = vehicles.get('bmx')!.root.findByName('Right pedal')!.getLocalPosition();
    const joints = (['leftThigh', 'leftShin', 'rightThigh', 'rightShin'] as const).map((joint) => walker.person.part(joint).getLocalEulerAngles().x);
    return { joints, pedal: [pedal.y, pedal.z] };
  });
  await advanceTime(page, 80);
  const coast = await legs();
  await advanceTime(page, 480);
  expect((await state(page)).speed).toBeGreaterThan(1);
  expect(await legs()).toEqual(coast);
  await driveFor(page, ['w'], 240);
  const resumed = await legs();
  expect(resumed.joints).not.toEqual(coast.joints);
  expect(resumed.pedal).not.toEqual(coast.pedal);
  expect(Math.max(...await contacts(page, 'bmx'))).toBeLessThan(0.01);
});

test('both hands and feet meet their supports on every two-wheeler', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  const bikes = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    return game.vehicles.filter((e) => e.spec.kind === 'car' && e.spec.bike).map((e) => e.id);
  });
  expect(bikes.length).toBeGreaterThanOrEqual(7);
  for (const id of bikes) {
    await page.evaluate((id) => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      game.mode = id;
    }, id);
    await advanceTime(page, 480);
    const gaps = await contacts(page, id);
    expect(Math.max(...gaps), id).toBeLessThan(0.01);
  }
});

test('get off a dirt bike lying upside down, and R sets it back up beside a car parked in its spot', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  // Park the Maluch in the dirt bike's spot, then get on the bike.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const spot = game.entry('dirtBike')!.spot;
    game.entry('mine')!.physics.place(game.world, spot.x, spot.z, spot.yaw);
    const bike = game.entry('dirtBike')!.physics;
    bike.place(game.world, spot.x + 12, spot.z, spot.yaw);
    const door = game.entryPoint('dirtBike', -1);
    Object.assign(game.walker, { x: door.x, z: door.z, y: door.y });
  });
  await advanceTime(page, 300);
  await expect(page.locator('#prompt')).toContainText('E · Ride Dirt bike');
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  await expect(page.locator('#mode')).toHaveText('Dirt bike');
  // You get off a bike, rather than exit it.
  await expect(page.locator('#prompt')).toContainText('E · Get off Dirt bike');

  const flip = () =>
    page.evaluate(() => {
      const { game, world } = (window as unknown as { simulator: Sim }).simulator;
      const body = game.entry('dirtBike')!.physics.body;
      // Lift it by hand onto the nearest level patch, turn it over, and drop it, using the
      // body's own vector and rotation classes. (Not from wherever it stands: it is set down at
      // the edge of a bank, where a few centimeters decide whether it lands on its back.) Off any
      // bridge: West Blithedale's deck is level and near, but its railing would tip the bike over.
      const V3 = body.position.constructor as new (x: number, y: number, z: number) => typeof body.position;
      const Quat = body.orientation.constructor as unknown as { fromYawPitchRoll(y: number, p: number, r: number): typeof body.orientation };
      const at = body.position;
      const onDeck = (x: number, z: number) =>
        world.edges.some((e) => {
          if (!e.deck) return false;
          const reach = e.width / 2 + (e.shoulder ?? 0) + (e.sidewalk ?? 0) + 2.5;
          return e.points.some((b, i) => {
            if (i === 0) return false;
            const a = e.points[i - 1],
              dx = b.x - a.x,
              dz = b.z - a.z;
            const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
            return Math.hypot(x - a.x - dx * t, z - a.z - dz * t) < reach;
          });
        });
      const level = (x: number, z: number) =>
        onDeck(x, z) ? -1 : Math.min(...[[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]].map(([dx, dz]) => game.world.ground(x + dx, z + dz, at.y + 20).normal.y));
      let best = { x: at.x, z: at.z, n: -1 };
      for (let r = 0; r <= 12 && best.n < 0.995; r += 1)
        for (let k = 0; k < 16; k++) {
          const x = at.x + r * Math.cos((k * Math.PI) / 8),
            z = at.z + r * Math.sin((k * Math.PI) / 8);
          const n = level(x, z);
          if (n > best.n) best = { x, z, n };
        }
      body.position = new V3(best.x, game.world.ground(best.x, best.z, at.y + 20).y + 1.5, best.z);
      body.orientation = Quat.fromYawPitchRoll(0.3, 0, Math.PI);
      body.velocity = new V3(0, 0, 0);
      body.angular = new V3(0, 0, 0);
      body.wake();
    });
  const upright = () =>
    page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.entry('dirtBike')!.physics.body.up.y);

  // Upside down: R puts it back on its wheels beside the parked Maluch.
  await flip();
  await advanceTime(page, 2500);
  expect(await upright()).toBeLessThan(-0.9);
  await page.keyboard.press('Backspace');
  await advanceTime(page, 300);
  expect(await upright()).toBeGreaterThan(0.9);
  await expect(page.locator('#prompt')).not.toContainText('occupied');
  await expect(page.locator('#mode')).toHaveText('Dirt bike');

  // Upside down again: E climbs off it.
  await flip();
  await advanceTime(page, 2500);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  await expect(page.locator('#mode')).toHaveText('On foot');
});

test('lean a sport bike through a hard turn and straighten up without wobbling or skidding', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  // On the sport bike.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const door = game.entryPoint('sportBike', -1);
    Object.assign(game.walker, { x: door.x, z: door.z, y: door.y });
  });
  await advanceTime(page, 200);
  await page.keyboard.press('e');
  await advanceTime(page, 200);
  await expect(page.locator('#mode')).toHaveText('Sport bike');
  // At 15 m/s (34 mph) the turn and exit carry the bike about 23 m right across
  // the 30 m runway. Start 3 m inside its left edge to stay on flat pavement.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const { centerline: [a, b], width } = world.airfield;
    const yaw = Math.atan2(-(b.x - a.x), -(b.z - a.z));
    const bike = game.entry('sportBike')!.physics;
    const left = width / 2 - 3;
    const x = a.x + (b.x - a.x) * 0.1 - left * Math.cos(yaw);
    const z = a.z + (b.z - a.z) * 0.1 + left * Math.sin(yaw);
    bike.place(game.world, x, z, yaw);
    bike.body.wake();
    bike.body.velocity = bike.body.forward.scale(15);
  });
  await advanceTime(page, 50);
  expect((await state(page)).speed).toBeGreaterThan(13);
  const sample = () =>
    page.evaluate(() => {
      const { game, app } = (window as unknown as { simulator: Sim }).simulator;
      const bike = game.entry('sportBike')!.physics as import('../../src/physics/car').Car;
      const at = bike.body.position;
      const drawn = app.root
        .find((e) => e.name === 'sportBike')
        .sort((a, b) => a.getPosition().distance(new (a.getPosition().constructor as typeof import('playcanvas').Vec3)(at.x, at.y, at.z)) - b.getPosition().distance(new (b.getPosition().constructor as typeof import('playcanvas').Vec3)(at.x, at.y, at.z)))[0];
      // The drawn bike's lean: how far its up axis tips toward the body's right side.
      const up = drawn.up;
      const right = bike.body.right;
      return {
        paved: bike.wheels.every(w => w.contact && w.surface === 'pavement'),
        skid: bike.wheels.some(w => w.skidding),
        lean: up.x * right.x + up.y * right.y + up.z * right.z,
      };
    });
  let skid = false,
    most = 0;
  for (let i = 0; i < 6; i++) {
    await driveFor(page, ['w', 'd'], 150);
    const s = await sample();
    expect(s.paved, 'turn on the runway').toBe(true);
    skid ||= s.skid;
    most = Math.max(most, s.lean);
  }
  // Leaning right into the right turn: the drawn up axis tips toward the right side.
  expect(most).toBeGreaterThan(0.05);
  let back = 0;
  for (let i = 0; i < 10; i++) {
    await driveFor(page, ['w'], 150);
    const s = await sample();
    expect(s.paved, 'straighten on the runway').toBe(true);
    skid ||= s.skid;
    back = Math.min(back, s.lean);
  }
  expect(skid).toBe(false);
  // Straightening up never tips it over the other way by more than a few degrees.
  expect(back).toBeGreaterThan(-Math.sin((4 * Math.PI) / 180));
});
