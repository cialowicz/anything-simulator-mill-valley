import { expect, test } from '@playwright/test';
import type { Entity } from 'playcanvas';
import { propRate } from '../../src/world/models/blade-sweep';
import type { Plane } from '../../src/physics/plane';
import { advanceTime, captureMouse, jumpTo, look, skipDrawing, startPlaying } from './controls';

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  app: import('playcanvas').AppBase;
  vehicles: Map<string, import('../../src/engine/actors').PlayerVehicleActor>;
};

test.use({ deviceScaleFactor: 0.5 });
test('two Hercules aircraft share a draw buffer but keep separate hinges across quality and seat changes', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    for (const [i, id] of ['leader', 'wing'].entries()) game.parkExtra({ id, model: 'tanker', x: 100 + 60 * i, z: 100, yaw: 0 });
  });
  await advanceTime(page, 150);
  const result = await page.evaluate(() => {
    const { vehicles, app } = (window as unknown as { simulator: Sim }).simulator;
    const a = vehicles.get('leader')!, b = vehicles.get('wing')!;
    const draw = (actor: typeof a) => (actor.root.findByName('Body') as Entity).render!.meshInstances[0];
    // Plain, as it is far from any camera.
    a.update(0);
    const parked = draw(a).mesh!.id;
    const camera = app.root.findByName('Camera')!;
    const at = a.root.getPosition().clone();
    camera.setPosition(at.x + 6, at.y + 18, at.z + 40);
    camera.lookAt(at);
    const states = [0, 1, 0, 1].map((scale, index) => {
      for (const actor of [a, b]) {
        const p = actor.entry.physics as Plane;
        p.driven = true;
        p.flaps = 0.5;
        p.gear = scale;
        p.engine = 0.4 + 0.5 * scale;
        Object.assign(p.controls, { roll: actor === a ? 1 : -1, pitch: 0.5, yaw: -0.5 });
        actor.update(0, actor.root.getPosition(), scale);
      }
      a.seatView(index === 1);
      app.render();
      const joint = (actor: typeof a, name: string) => actor.root.findByName(name)!.getLocalRotation();
      const blades = a.root.children.filter(c => c.name === 'Propeller').map(c => {
        const mi = (c as Entity).render!.meshInstances[0];
        return (mi.getParameter('uBladeSweep') as { data: Float32Array }).data[3];
      });
      return {
        body: draw(a).mesh!.id, shared: draw(a).mesh === draw(b).mesh,
        bones: draw(a).skinInstance!.bones!.length, blades,
        right: joint(a, 'aileron:1').x, left: joint(a, 'aileron:-1').x, other: joint(b, 'aileron:1').x,
        elevator: joint(a, 'elevator:1').x, rudder: joint(a, 'rudder:0').y,
        flap: joint(a, 'Flap').x, gear: joint(a, 'Gear leg').x,
      };
    });
    const p = a.entry.physics as Plane;
    Object.assign(p.controls, { roll: 0, pitch: 0, yaw: 0 });
    a.update(0);
    const neutral = draw(a).skinInstance!.bones!.every(j => j.getLocalRotation().w === 1);
    p.driven = false;
    a.update(0);
    return { states, neutral, restored: !draw(a).skinInstance && !a.root.findByName('rudder:0') && draw(a).mesh!.id === parked };
  });
  expect(result.restored && result.neutral).toBe(true);
  const s = result.states;
  expect(s[0]).toEqual(s[2]);
  expect(s[1]).toEqual(s[3]);
  expect(s[0].body).not.toBe(s[1].body);
  expect(s[0].gear).not.toBe(s[1].gear);
  for (const [i, state] of s.entries()) {
    expect(state.shared).toBe(true);
    expect(state.bones).toBe(6);
    expect(state.right).toBeLessThan(0);
    expect(state.left).toBeCloseTo(-state.right);
    expect(state.other).toBeCloseTo(-state.right);
    expect(state.elevator).toBeLessThan(0);
    expect(state.rudder).toBeLessThan(0);
    expect(state.flap).toBeCloseTo(s[0].flap);
    expect(Math.abs(state.flap)).toBeGreaterThan(0.1);
    expect(state.blades).toHaveLength(4);
    for (const blur of state.blades) expect(blur).toBeCloseTo(propRate(i % 2 ? 0.9 : 0.4, true) / propRate(1, true));
  }
  expect(errors).toEqual([]);
});

test('manual and assisted piloting move the rendered panels from the final commands', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('Escape');
  await jumpTo(page, 'Richardson Bay Airfield');
  await captureMouse(page, 'Resume');
  await advanceTime(page, 240);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  await expect(page.locator('#mode')).toHaveText('TS-11 Iskra');
  for (const mode of ['pro', 'arcade'] as const) {
    await page.evaluate(mode => {
      const { game } = (window as unknown as { simulator: Sim }).simulator;
      game.flight = mode;
    }, mode);
    await page.keyboard.down('d');
    await look(page, 80, 70);
    await advanceTime(page, 200);
    const pose = await page.evaluate(() => {
      const { game, vehicles, app } = (window as unknown as { simulator: Sim }).simulator;
      const current = vehicles.get(game.mode)!;
      app.render();
      const { pitch, yaw, roll } = (current.entry.physics as Plane).controls;
      const angle = (name: string) => 2 * Math.acos(current.root.findByName(name)!.getLocalRotation().w) * 180 / Math.PI;
      return { pitch, yaw, roll, elevator: angle('elevator:1'), rudder: angle('rudder:0'), aileron: angle('aileron:1') };
    });
    expect(Math.abs(pose.pitch) + Math.abs(pose.yaw) + Math.abs(pose.roll)).toBeGreaterThan(0.1);
    expect(pose.elevator).toBeCloseTo(24 * Math.abs(pose.pitch), 2);
    expect(pose.rudder).toBeCloseTo(28 * Math.abs(pose.yaw), 2);
    expect(pose.aileron).toBeCloseTo(20 * Math.abs(pose.roll), 2);
    await page.keyboard.up('d');
  }
});

test('the active fleet binds only the appropriate panels, including float steering and the gyro rudder', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  const fleet = ['plane', 'cub', 'beaver', 'jet', 'spooky', 'tanker', 'f16', 'gyro', 'glider', 'md500', 'apache'] as const;
  await page.evaluate(ids => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    ids.forEach((model, i) => game.parkExtra({ id: 'pose-' + model, model, x: 100 + i * 50, z: 100, yaw: 0 }));
  }, fleet);
  await advanceTime(page, 120);
  const samples = await page.evaluate(ids => {
    const { vehicles, app } = (window as unknown as { simulator: Sim }).simulator;
    const result = ids.map(id => {
      const a = vehicles.get('pose-' + id)!;
      const p = a.entry.physics as Plane;
      const body = (a.root.findByName('Body') as Entity).render!;
      p.driven = true;
      Object.assign(p.controls, { roll: 1, yaw: -1, pitch: 1, steer: 1 });
      const levels = [0, 1, 0].map(scale => {
        a.update(0, a.root.getPosition(), scale);
        const draw = body.meshInstances[0];
        return { mesh: draw.mesh!.id, draws: body.meshInstances.length, joints: draw.skinInstance?.bones?.length ?? 0 };
      });
      return { id, levels, water: a.root.findByName('water:1')?.getLocalRotation().y, yaw: a.root.findByName('rudder:0')?.getLocalRotation().y };
    });
    app.render();
    return result;
  }, fleet);
  for (const { id, levels, water, yaw } of samples) {
    const floats = id === 'cub' || id === 'beaver';
    const helicopter = id === 'md500' || id === 'apache';
    const joints = id === 'glider' || helicopter ? 0 : id === 'gyro' ? 2 : floats ? 8 : 6;
    expect(levels[0]).toEqual(levels[2]);
    for (const level of levels) {
      expect(level.draws).toBe(1);
      expect(level.joints, id).toBe(joints);
    }
    expect(levels[0].mesh !== levels[1].mesh).toBe(id !== 'gyro' && id !== 'glider');
    if (floats) expect(water).toBeGreaterThan(0);
    if (joints) expect(yaw).toBeLessThan(0);
  }
});

test('offline vehicle review pairs all six angles and plays the in-game flight', async ({ page }) => {
  await page.goto(new URL('../../docs/model-review-2026-12-13/vehicles/flight/index.html', import.meta.url).href);
  const roads = ['sedan', 'coupe', 'sport', 'maluch', 'pickup'];
  for (const id of ['tanker', 'plane', 'cub', 'beaver', ...roads]) {
    const prefix = roads.includes(id) ? '../road/' : '';
    await page.locator('[data-model="' + id + '"]').click();
    for (const view of ['front', 'side', 'rear', 'parked', 'chase', 'tail']) {
      await page.locator('[data-view="' + view + '"]').click();
      const pair = await page.locator('img').evaluateAll(async images => Promise.all(images.map(async el => {
        const img = el as HTMLImageElement;
        await img.decode();
        return [img.getAttribute('src'), img.naturalWidth, img.naturalHeight];
      })));
      expect(pair).toEqual([0, 1].map(i => [prefix + id + '-' + view + '-' + i + '.webp', 1000, 560]));
    }
  }
  await page.locator('video').evaluate(async (video: HTMLVideoElement) => { await video.play(); });
  await expect.poll(() => page.locator('video').evaluate((video: HTMLVideoElement) => video.currentTime)).toBeGreaterThan(0);
});
