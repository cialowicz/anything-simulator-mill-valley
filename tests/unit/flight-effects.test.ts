import { describe, expect, it } from 'vitest';
import { Quat, V3 } from '../../src/physics/math';
import { type ModelId } from '../../src/gameplay/vehicles';
import { buffetLevel, edgeShade, wingMist, trailStrength, moistureAt, Trail } from '../../src/gameplay/flight-effects';
import { testGame, hold } from './helpers';

function aboard(model: ModelId) {
  const game = testGame({}, [{ model, id: 'ride', x: 0, z: 0, yaw: 0 }]);
  game.resume();
  expect(game.enterVehicle('ride')).toBe(true);
  return game;
}

describe('confirm moving exits', () => {
  it.each(['maluch', 'bmx', 'runabout', 'jet', 'f16'] as const)('%s exits normally at rest but confirms in reverse', (model) => {
    const g = aboard(model);
    g.current!.physics.body.velocity = new V3(0, 0, 0.51);
    g.interact();
    expect(g.mode).toBe('ride');
    g.time += 0.451;
    g.interact();
    expect(g.mode).toBe('ride');
    g.time += 0.45;
    g.interact();
    expect(g.mode).toBe('foot');
    expect(!!g.ejection).toBe(model === 'jet' || model === 'f16');
    const stopped = aboard(model);
    stopped.current!.physics.body.velocity = new V3(0.5, 0, 0);
    stopped.interact();
    expect(stopped.mode).toBe('foot');
    expect(stopped.ejection).toBeFalsy();
  });

  it.each(['jet', 'f16'] as const)('%s delays the chute at speed only with enough height', (model) => {
    for (const height of [20, 500]) {
      const game = aboard(model);
      const jet = game.plane!;
      jet.body.position = new V3(0, height, 0);
      jet.body.velocity = new V3(0, 0, -300);
      jet.airborne = true;
      game.interact();
      game.interact();
      hold(game, [], 1.5);
      const fall = game.walker.fall!;
      expect(fall.opened).toBe(height === 20);
      if (height === 500) {
        expect(fall.seat?.drogue).toBe(true);
        game.interact();
        expect(fall.opened).toBe(false);
        expect(fall.vz).toBeGreaterThan(-180);
        hold(game, [], 2);
        expect(fall.opened).toBe(true);
        expect(fall.seat?.drogue).toBe(false);
      }
    }
  });

  it('cancels on pause and only applies damage on confirmation', () => {
    const g = aboard('maluch');
    g.car!.body.velocity = new V3(8, 0, 0);
    g.interact();
    g.pause();
    g.resume();
    g.interact();
    expect(g.health).toBe(100);
    g.interact();
    expect(g.health).toBeLessThan(100);
  });

  it.each(['md500', 'plane', 'f16', 'jet'] as const)('%s confirms even at zero ground speed', (model) => {
    const g = aboard(model);
    const p = g.plane!;
    p.body.position = new V3(0, 400, 0);
    p.airborne = true;
    p.body.orientation = Quat.fromYawPitchRoll(0, 0, Math.PI / 3);
    g.interact();
    expect(g.mode).toBe('ride');
    p.body.velocity = new V3(0, 0, model === 'f16' ? -200 : -60);
    g.interact();
    expect(g.falling).toBe(true);
    const jet = model === 'jet' || model === 'f16';
    if (jet) {
      expect(g.walker.vy).toBeCloseTo(12);
      g.interact();
      expect(g.walker.fall?.opened).toBe(false);
    }
    hold(g, [], 0.65);
    expect(g.walker.fall?.opened).toBe(model === 'jet');
    if (model === 'f16') {
      hold(g, [], 2.5);
      expect(g.walker.fall?.opened).toBe(true);
    }
  });
});

describe('separate burner stage', () => {
  it('holding W stays dry, a fresh press lights the burner and S cancels', () => {
    const g = aboard('f16');
    const p = g.plane!;
    g.pressPower();
    hold(g, ['KeyW'], 3);
    expect(p.controls.throttle).toBe(1);
    expect(p.burner).toBe(0);
    expect(p.thrustShare).toBeCloseTo(0.75);
    g.pressPower();
    hold(g, [], 0.2);
    expect(p.burner).toBeCloseTo(0.5, 1);
    hold(g, [], 0.25);
    expect(p.thrustShare).toBeCloseTo(1);
    p.airborne = true;
    p.body.position = new V3(0, 400, 0);
    hold(g, [], 0.05); // Clear the last wheel contact after lifting the test fixture.
    hold(g, ['KeyS'], 0.05);
    hold(g, [], 0.2);
    expect(p.controls.throttle).toBe(1);
    expect(p.burner).toBe(0);
  });

  it('permits a touch toggle only at the upper stop and only on the fighter', () => {
    for (const model of ['jet', 'f16'] as const) {
      const g = aboard(model);
      const p = g.plane!;
      p.controls.throttle = 0.999;
      g.pressPower(true);
      expect(p.afterburner).toBe(false);
      p.controls.throttle = 1;
      g.pressPower(true);
      expect(p.afterburner).toBe(model === 'f16');
      g.pressPower(true);
      expect(p.afterburner).toBe(false);
    }
  });
});

describe('load, buffet and condensation', () => {
  it('uses measured signed force and a capped edge shade', () => {
    expect([-1, 0, 4, 5, 6.5, 8, 9, 12].map((g) => Math.round(100 * edgeShade(g)))).toEqual([0, 0, 0, 12, 30, 48, 60, 60]);
    const g = aboard('f16');
    const p = g.plane!;
    p.airborne = true;
    p.body.position = new V3(0, 500, 0);
    p.body.wake();
    for (const load of [1, 2, 0, -1, 9]) {
      const alpha = p.angleFor((load * p.spec.mass * 9.81) / (p.dynamicPressure(400) * p.spec.wingArea));
      for (let i = 0; i < 100; i++) {
        p.body.orientation = Quat.fromYawPitchRoll(0, alpha, 0);
        p.body.velocity = new V3(0, 0, -400);
        p.step(1 / 120, g.world);
      }
      expect(Math.abs(p.normalG - load)).toBeLessThan(0.1);
    }
  });

  it('buffets before stall and at the jet load limit', () => {
    expect(buffetLevel(0.8, 0, 1, false)).toBe(0);
    expect(buffetLevel(0.9, 0, 1, false)).toBeCloseTo(0.5);
    expect(buffetLevel(1, 0, 1, false)).toBe(2 * buffetLevel(1, 0, 0, false));
    expect(buffetLevel(0.5, 1, 1, true)).toBeCloseTo(0.5);
  });

  it('separates moist tip trails from high-alpha wing sheets', () => {
    expect(moistureAt(0, 1, 500, 300, 50)).toBe(0);
    expect(moistureAt(0, 1, 275, 300, 50)).toBe(0.5);
    expect(trailStrength(1, 1.5, 3)).toBe(1);
    expect(trailStrength(0, 2, 5)).toBe(0);
    expect(trailStrength(1, 0.8, 5)).toBe(0);
    expect(trailStrength(1, 2, 0)).toBe(0);
    expect(wingMist(1, 7, 0.95)).toBe(1);
    expect(wingMist(0, 7, 1)).toBe(0.35);
    expect(wingMist(1, 9, 0.5)).toBe(0);
    const trail = new Trail();
    for (let i = 0; i < 1000; i++) trail.step(0.01, new V3(i, 0, 0), 1, 0, 0);
    expect(trail.points.length).toBeLessThan(110);
    trail.step(1.51, new V3(), 0, 0, 0);
    expect(trail.points).toHaveLength(0);
  });
});

it.each(['jet', 'f16'] as const)('removes the %s canopy until reset', async (model) => {
  const { planeModel } = await import('../../src/world/models/vehicles');
  const { MeshData } = await import('../../src/world/lowpoly');
  const g = aboard(model);
  const p = g.plane!;
  const canopy = new MeshData();
  const open = planeModel(p.spec, undefined, false, canopy);
  expect(canopy.vertexCount).toBeGreaterThan(0);
  expect(open.body.vertexCount + canopy.vertexCount).toBe(planeModel(p.spec).body.vertexCount);
  p.airborne = true;
  g.interact();
  g.interact();
  expect(p.canopyGone).toBe(true);
  p.resetState();
  expect(p.canopyGone).toBe(false);
});
