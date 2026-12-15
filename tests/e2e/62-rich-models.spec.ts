import { expect, test } from '@playwright/test';
import { advanceTime, startPlaying } from './controls';

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  app: import('playcanvas').AppBase;
  walker: import('../../src/engine/actors').WalkerActor;
  vehicles: Map<string, import('../../src/engine/actors').PlayerVehicleActor>;
  settings: import('../../src/settings').Settings;
};

test('close vehicle and player draws switch in place and restore on lower presets', async ({ page, browserName }) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    game.parkExtra({ id: 'study', model: 'plane', x: 100, z: 100, yaw: 0 });
    game.parkExtra({ id: 'wheels', model: 'sedan', x: 120, z: 100, yaw: 0 });
  });
  await advanceTime(page, 150);
  const sizes = [];
  for (const quality of ['low', 'high', 'ultra', 'medium'] as const) {
    await page.evaluate(q => {
      (window as unknown as { simulator: Sim }).simulator.settings.quality = q;
    }, quality);
    await advanceTime(page, 100);
    sizes.push(await page.evaluate(() => {
      const { walker } = (window as unknown as { simulator: Sim }).simulator;
      const skin = walker.person.root.findByName('Skin') as import('playcanvas').Entity;
      const draw = skin.render!.meshInstances[0];
      return [draw.mesh!.vertexBuffer.numVertices, draw.skinInstance!.bones!.length, skin.render!.meshInstances.length];
    }));
  }
  expect(sizes[1][0]).toBeGreaterThan(sizes[0][0]);
  expect(sizes[1].slice(1)).toEqual(sizes[0].slice(1));
  expect(sizes[1]).toEqual(sizes[2]);
  expect(sizes[0]).toEqual(sizes[3]);
  const samples = await page.evaluate(() => {
    const { vehicles, app } = (window as unknown as { simulator: Sim }).simulator;
    const plane = vehicles.get('study')!, car = vehicles.get('wheels')!;
    const camera = app.root.findByName('Camera')!;
    (plane.entry.physics as import('../../src/physics/plane').Plane).engine = 0.75;
    return [0, 1, 0, 1].map(scale => {
      plane.update(0, plane.root.getPosition(), scale);
      car.update(0, car.root.getPosition(), scale);
      const draw = (actor: typeof plane, name: string) =>
        (actor.root.findByName(name) as import('playcanvas').Entity).render!.meshInstances[0];
      const blade = draw(plane, 'Propeller');
      const amount = (blade.getParameter('uBladeSweep') as { data: Float32Array }).data[3];
      plane.seatView(!!scale);
      camera.setPosition(102, plane.root.getPosition().y + 4, 91);
      camera.lookAt(plane.root.getPosition());
      app.render();
      return { amount, prop: blade.mesh!.id, body: draw(plane, 'Body').mesh!.id, tire: draw(car, 'Tire').mesh!.id, car: draw(car, 'Body').mesh!.id };
    });
  });
  expect(samples[0]).toEqual(samples[2]);
  expect(samples[1]).toEqual(samples[3]);
  expect(samples[1].amount).toBeCloseTo(0.75);
  expect(samples[1].car).toBe(samples[0].car);
  for (const part of ['body', 'prop', 'tire'] as const) expect(samples[1][part]).not.toBe(samples[0][part]);
  expect(errors).toEqual([]);
});

test('nearby herds limit Rich meshes, rebind flexible joints and retain saddle positions', async ({ page, browserName }) => {
  test.setTimeout(120000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  const result = await page.evaluate(() => {
    type Scene = Sim & {
      horseActors: import('../../src/engine/horse-actors').HorseRenderer;
      animals: import('../../src/engine/animals').AnimalRenderer;
      wildlife: import('../../src/gameplay/animals').Wildlife;
      cameraRig: { update: () => void };
    };
    const { app, game, cameraRig, horseActors, animals, wildlife, settings } = (window as unknown as { simulator: Scene }).simulator;
    const camera = app.root.findByName('Camera')!;
    const d = game.dinos!.dinos.find(d => d.species === 'brachio')!;
    const herd = game.dinos!.dinos;
    herd.splice(0, herd.length, ...[0, 1, 2, 3].map(i => ({ ...d, young: i === 0, id: i + 1, x: d.x + 3 * i })));
    cameraRig.update = () => camera.setPosition(d.x, d.y + 3, d.z - 8);
    cameraRig.update();
    const counts = (name: string, part: string) => app.root.children.filter(e => e.name === name && e.enabled).map(root => {
      const draw = (root.findByName(part) as import('playcanvas').Entity).render!.meshInstances[0];
      return draw.mesh!.vertexBuffer.numVertices;
    });
    const sample = (quality: 'high' | 'low') => {
      settings.quality = quality;
      app.update(0);
      const dinos = counts('Dinosaur', 'Ribcage');
      const tails = counts('Dinosaur', 'tail2');
      const horse = game.horses!.horses[0];
      const at = { x: horse.x, y: horse.y, z: horse.z };
      horseActors.update(0, at, 100, quality === 'high' ? 1 : 0);
      const saddle = horseActors.saddle(horse.id)!.point;
      const h = counts('Horse', 'body');
      const a = wildlife.animals[0];
      animals.update(0, a, 20, false, quality === 'high' ? 1 : 0);
      return { dinos, tails, h, animal: counts('Animal', 'head'), seat: [saddle.x, saddle.y, saddle.z] };
    };
    const base = sample('low'), rich = sample('high');
    cameraRig.update = () => camera.setPosition(d.x, d.y + 600, d.z - 8);
    cameraRig.update();
    const overhead = sample('high');
    return [base, rich, sample('low'), overhead];
  });
  const [base, rich, reset, overhead] = result;
  expect(base.dinos).toHaveLength(4);
  expect(rich.dinos.filter((n, i) => n > base.dinos[i])).toHaveLength(2);
  expect(rich.tails.filter((n, i) => n > base.tails[i])).toHaveLength(2);
  expect(rich.h.some((n, i) => n > base.h[i])).toBe(true);
  expect(rich.animal.some((n, i) => n > base.animal[i])).toBe(true);
  expect(rich.seat).toEqual(base.seat);
  expect(overhead.dinos).toEqual(base.dinos);
  expect(overhead.tails).toEqual(base.tails);
  expect(reset).toEqual(base);
});

test('street batches stay visible while switching entrance detail and recover on a downgrade', async ({ page, browserName }) => {
  test.setTimeout(120000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  const result = await page.evaluate(() => {
    type Graphics = import('../../src/settings').Graphics;
    type Chunk = { homes: import('playcanvas').Entity | null; richFronts?: boolean; buildings: number[] };
    type World = {
      chunks: Chunk[];
      quality: Graphics;
      setQuality(q: Graphics): void;
      update(camera: import('playcanvas').Vec3, budget: number): void;
    };
    const { scenery, app } = (window as unknown as { simulator: Sim & { scenery: World } }).simulator;
    const eye = app.root.findByName('Camera')!.getPosition();
    scenery.update(eye, 100);
    const loaded = scenery.chunks.filter(c => c.homes && c.buildings.length > 10);
    const sample = () => {
      const walls = loaded.flatMap(c => c.homes!.children.filter(e => e.name === 'Detailed buildings'));
      const sizes = walls.map(e => (e as import('playcanvas').Entity).render!.meshInstances[0].mesh!.vertexBuffer.numVertices);
      return { draws: sizes.length, vertices: sizes.reduce((sum, size) => sum + size, 0) };
    };
    const base = sample();
    const original = scenery.quality;
    scenery.setQuality({ ...original, richFronts: true });
    scenery.update(eye, 2);
    const visible = loaded.every(c => c.homes?.enabled && !c.richFronts);
    scenery.update(eye, 100);
    const rich = sample();
    scenery.setQuality(original);
    scenery.update(eye, 100);
    return { visible, base, rich, reset: sample() };
  });
  expect(result.visible).toBe(true);
  expect(result.rich.draws).toBe(result.base.draws);
  expect(result.rich.vertices).toBeGreaterThan(result.base.vertices);
  expect(result.reset).toEqual(result.base);
});

test('offline review compares both in-game levels at identical dimensions', async ({ page }) => {
  await page.goto(new URL('../../docs/model-review-2026-12-13/index.html#rich-plane', import.meta.url).href);
  const scene = page.locator('#scene');
  await expect(scene).toHaveValue('rich-plane');
  for (const name of ['plane', 'player', 'deer', 'rex', 'brachio', 'horse']) {
    await scene.selectOption('rich-' + name);
    const sizes = [];
    for (const [id, level] of [['before', 'base'], ['after', 'rich']]) {
      const img = page.locator('#' + id);
      await expect(img).toHaveAttribute('src', 'rich/' + name + '-' + level + '.webp');
      sizes.push(await img.evaluate(async (image: HTMLImageElement) => {
        await image.decode();
        return [image.naturalWidth, image.naturalHeight];
      }));
    }
    expect(sizes[0]).toEqual(sizes[1]);
  }
  await page.locator('#old').click();
  await expect(page.locator('#divider')).toHaveValue('100');
});
