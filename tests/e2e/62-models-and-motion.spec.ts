import { expect, test } from '@playwright/test';
import { advanceTime, skipDrawing, startPlaying } from './controls';
import type { AppBase, Entity } from 'playcanvas';
import type { Simulation } from '../../src/gameplay/simulation';
import type { MillValley } from '../../src/world/map';

type Sim = { walker: { person: { root: Entity } }; app: AppBase; game: Simulation; world: MillValley };

test.use({ deviceScaleFactor: 0.5 });

test('the shipped rex keeps its footing at toe-off and opens its jaw on the roar', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  // Research switches are ignored by a normal build.
  await startPlaying(page, browserName, '?quality=low&traffic=off&backend=webgpu&skin=blend');
  const backend = await page.evaluate(() => {
    const { app, game, world } = (window as unknown as { simulator: Sim }).simulator;
    const p = world.mesozoic!.paddocks[0];
    game.travel({ x: p.x, z: p.z + 15, yaw: 0 });
    const herd = game.dinos!;
    const rex = herd.dinos.find(d => d.species === 'rex' && !d.young)!;
    herd.dinos.splice(0, herd.dinos.length, rex);
    herd.step = () => {};
    Object.assign(rex, { x: p.x, z: p.z, y: world.terrain.heightAt(p.x, p.z), yaw: Math.PI, speed: 20, state: 'chase' });
    return app.graphicsDevice.deviceType;
  });
  expect(backend).toBe('webgl2');

  const pose = async (state: 'roar' | 'chase', since: number) => {
    await page.evaluate(({ state, since }) => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      Object.assign(game.dinos!.dinos[0], { state, since, speed: state === 'chase' ? 20 : 0, distance: since * 4.025 * 88 / 120 });
    }, { state, since });
    await advanceTime(page, 80);
    return page.evaluate(() => {
      const { app } = (window as unknown as { simulator: Sim }).simulator;
      const actor = app.root.findByName('Dinosaur')!;
      const body = actor.findByName('body')!;
      const jaw = actor.findByName('jaw') as Entity;
      return { height: body.getLocalPosition().y, angle: jaw.getLocalEulerAngles().x, meshes: jaw.render?.meshInstances.length };
    });
  };
  const before = await pose('chase', 0.1995);
  const after = await pose('chase', 0.2005);
  expect(Math.abs(after.height - before.height)).toBeLessThan(0.02);
  expect(before.meshes).toBe(1);
  const tail = await page.evaluate(() => {
    const { app } = (window as unknown as { simulator: Sim }).simulator;
    const distal = app.root.findByName('Dinosaur')!.findByName('tail2') as Entity;
    const draws = distal.render!.meshInstances;
    return [draws.length, draws[0].skinInstance?.bones.length];
  });
  expect(tail).toEqual([1, 2]);
  expect((await pose('roar', 0.12)).angle).toBeGreaterThan(-5);
  expect((await pose('roar', 0.55)).angle).toBeLessThan(-36);
  expect((await pose('roar', 1.9)).angle).toBeGreaterThan(-8);

  // A bite in the sound queue, just as it arrives from a town snapshot.
  // The first frame of each crunch closes the mouth even with gore disabled.
  await skipDrawing(page);
  const jaw = () => page.evaluate(() => {
    const { app } = (window as unknown as { simulator: Sim }).simulator;
    return app.root.findByName('Dinosaur')!.findByName('jaw')!.getLocalEulerAngles().x;
  });
  for (let bite = 0; bite < 3; bite++) {
    await page.evaluate(bite => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      game.gore = false;
      const d = game.dinos!.dinos[0];
      Object.assign(d, { state: bite === 2 ? 'eat' : 'hunt', since: 0, speed: 0 });
      game.dinos!.calls.push({ id: d.id, species: 'rex', what: 'bite', x: d.x, z: d.z });
    }, bite);
    await advanceTime(page, 40);
    expect(await jaw()).toBeGreaterThan(-4);
    await advanceTime(page, 200);
    expect(await jaw()).toBeLessThan(-16);
    await advanceTime(page, 560);
  }
  await advanceTime(page, 5200);
  const neck = await page.evaluate(() => {
    const { app } = (window as unknown as { simulator: Sim }).simulator;
    return app.root.findByName('Dinosaur')!.findByName('neck1')!.getLocalEulerAngles().x;
  });
  expect(neck).toBeLessThan(-28);

  // In a player grab, the pelvis follows the animated jaw, while the camera
  // and simulation keep the steady grip. Exercise both sides of the shake.
  for (const [species, since] of [
    ['rex', 0.1], ['rex', 0.73], ['rex', 1], ['rex', 1.28], ['mosa', 0.45], ['mosa', 1.9],
  ] as const) {
    await page.evaluate(({ species, since }) => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      const d = game.dinos!.dinos[0];
      Object.assign(d, { species, state: 'hold', since, speed: 0 });
      game.firstPerson = false;
      if (!game.grabbed) game.grab({ on: 'dino', id: d.id });
    }, { species, since });
    await advanceTime(page, 80);
    const distance = await page.evaluate(depth => {
      const { app, walker } = (window as unknown as { simulator: Sim }).simulator;
      const predator = app.root.findByName('Dinosaur')!;
      const point = (part: string, y: number, z: number) => {
        const bone = predator.findByName(part)!;
        return bone.getWorldTransform().transformPoint(bone.getPosition().clone().set(0, y, z));
      };
      const bite = point('head', -0.2, depth).add(point('jaw', 0, depth + 0.1)).mulScalar(0.5);
      return walker.person.root.findByName('torso')!.getPosition().distance(bite);
    }, species === 'rex' ? -1.22 : -1.78);
    expect(distance).toBeLessThan(0.08);
  }

  // Same player, under the feet of a carrying pteranodon. Force a species
  // change at the same herd id so the old jaw transform cannot be reused.
  for (const since of [0.32, 1.26]) {
    await page.evaluate(since => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      Object.assign(game.dinos!.dinos[0], { species: 'ptero', state: 'carry', since, speed: 10 });
    }, since);
    await advanceTime(page, 80);
    const separation = await page.evaluate(() => {
      const { app, walker } = (window as unknown as { simulator: Sim }).simulator;
      const animal = app.root.findByName('Dinosaur')!;
      const player = walker.person.root;
      // The toes are just below the ankles. Both shoulders should hang
      // between them even when the player's torso swings sideways.
      const middle = (node: typeof animal, left: string, right: string) =>
        node.findByName(left)!.getPosition().clone().add(node.findByName(right)!.getPosition()).mulScalar(0.5);
      const shoulders = middle(player, 'leftUpperArm', 'rightUpperArm');
      const knees = middle(animal, 'bll', 'brl');
      const wrist = animal.findByName('wingl')!.findByName('Wrist');
      return { below: knees.y - shoulders.y, gap: shoulders.distance(knees), wrist: !!wrist };
    });
    expect(separation.wrist).toBe(true);
    expect(separation.below).toBeGreaterThan(0.28);
    expect(separation.gap).toBeLessThan(0.41);
  }
  // Release over open ground. Offset the physics grip so a one-frame
  // teleport to the ragdoll would be obvious even in a still pose.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    game.dinos!.dinos[0].y += 12;
  });
  await advanceTime(page, 80);
  const x = await page.evaluate(() => {
    const { game, walker } = (window as unknown as { simulator: Sim }).simulator;
    const p = walker.person.root.findByName('torso')!.getPosition().clone();
    Object.assign(game.walker, { x: p.x + 2, y: p.y - 0.9, z: p.z });
    const V3 = game.vehicles[0].physics.body.position.constructor as new (x: number, y: number, z: number) => import('../../src/physics/math').V3;
    game.release(new V3(0, 0, 0));
    return p.x;
  });
  const pelvis = () => page.evaluate(() => {
    const { walker } = (window as unknown as { simulator: Sim }).simulator;
    return walker.person.root.findByName('torso')!.getPosition().x;
  });
  await advanceTime(page, 32);
  expect(Math.abs(await pelvis() - x)).toBeLessThan(0.6);
  await advanceTime(page, 220);
  expect(Math.abs(await pelvis() - x - 2)).toBeLessThan(0.35);
});

test('nearby bay wildlife flexes in one draw and returns to the usual mesh at distance', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('console', m => {
    if (/failed to (compile|link)|shader error/i.test(m.text())) errors.push(m.text());
  });
  page.on('pageerror', err => errors.push(err.message));
  await startPlaying(page, browserName, '?quality=high&traffic=off');
  await skipDrawing(page);
  type Bay = Sim & { sealife: import('../../src/gameplay/sealife').SeaLife; cameraRig: { update: () => void } };
  await page.evaluate(() => {
    const { app, sealife, cameraRig } = (window as unknown as { simulator: Bay }).simulator;
    const camera = app.root.findByName('Camera') as Entity;
    const { x, y, z } = camera.getPosition().clone();
    cameraRig.update = () => {
      camera.setPosition(x, y, z);
      camera.lookAt(x, y, z - 2);
    };
    sealife.step = () => {};
    const group = (['ray', 'shark', 'seal'] as const).map((kind, i) => ({
      ...sealife.creatures.find(c => c.kind === kind)!, kind, id: 880 + i, x: x + (i - 1) * 0.7, y: y - 0.2, z: z - 2, speed: 1, down: 0, yaw: 0,
    }));
    sealife.creatures.splice(0, sealife.creatures.length, ...group);
  });
  const sample = async (pixels: number) => {
    await page.evaluate(pixels => {
      const { app, sealife } = (window as unknown as { simulator: Bay }).simulator;
      const camera = app.root.findByName('Camera') as Entity;
      const focal = app.graphicsDevice.height / (2 * Math.tan(camera.camera!.fov * Math.PI / 360));
      for (const c of sealife.creatures) c.z = camera.getPosition().z - 1.7 * focal / pixels;
    }, pixels);
    await advanceTime(page, 80);
    return page.evaluate(() => {
      const { app } = (window as unknown as { simulator: Bay }).simulator;
      app.render();
      const actors = app.root.find(e => e.name === 'Sea creature') as Entity[];
      return actors.map(e => {
        const meshes = e.render!.meshInstances;
        return { draws: meshes.length, bones: meshes[0].skinInstance?.bones.length ?? 0, count: meshes[0].mesh!.primitive[0].count / 3 };
      });
    });
  };
  const close = await sample(170);
  expect(close).toHaveLength(3);
  expect(close.every(c => c.draws === 1 && c.bones === 3)).toBe(true);
  expect(await sample(90)).toEqual(close);
  const far = await sample(50);
  expect(far.every(c => c.draws === 1 && c.bones === 0)).toBe(true);
  expect(far.map(c => c.count).sort((a, b) => a - b)).toEqual([20, 141, 152]);
  expect(await sample(170)).toEqual(close);
  await page.evaluate(() => {
    const { sealife } = (window as unknown as { simulator: Bay }).simulator;
    const sample = sealife.creatures[0];
    for (let i = 0; i < 8; i++) sealife.creatures.push({ ...sample, id: 900 + i });
  });
  const dense = await sample(175);
  expect(dense).toHaveLength(11);
  expect(dense.filter(c => c.bones === 3)).toHaveLength(6);
  expect(dense.every(c => c.draws === 1)).toBe(true);
  expect(errors).toEqual([]);
});
