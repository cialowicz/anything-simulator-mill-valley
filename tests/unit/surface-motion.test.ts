import { expect, it } from 'vitest';
import { AppBase, AppOptions, type Entity, NullGraphicsDevice, RenderComponentSystem } from 'playcanvas';
import { SurfaceEffects } from '../../src/engine/surface-effects';
import { testGame } from './helpers';

function setup() {
  const canvas = {} as HTMLCanvasElement;
  const app = new AppBase(canvas);
  const options = new AppOptions();
  options.graphicsDevice = new NullGraphicsDevice(canvas);
  options.componentSystems = [RenderComponentSystem];
  app.init(options);
  const effects = new SurfaceEffects(app);
  const game = testGame();
  const visible = () => app.root.find(e => e.name === 'Puff' && (e as Entity).enabled) as Entity[];
  return { effects, game, visible };
}

const puff = { x: 0, y: 0.2, z: 0, vx: 9, vy: 2, vz: 0, life: 1, size: 0.4 };

it('fades each spray puff independently on a shared mesh and material, then reuses its slot', () => {
  const { effects, game, visible } = setup();
  effects.roadSpray.add(puff);
  effects.update(0.48, game, 0.48);
  effects.roadSpray.add(puff);
  effects.update(0.15, game, 0.63);
  const [old, fresh] = visible();
  const instance = (e: Entity) => e.render!.meshInstances[0];
  const opacity = (e: Entity) => (instance(e).getParameter('material_opacity') as { data: number }).data;
  expect(instance(old).mesh).toBe(instance(fresh).mesh);
  expect(instance(old).material).toBe(instance(fresh).material);
  expect(opacity(old)).toBeLessThan(opacity(fresh) * 0.55);
  expect(fresh.getLocalScale().x).toBeGreaterThan(fresh.getLocalScale().z);
  effects.update(1, game, 1.63);
  expect(visible()).toHaveLength(0);
  effects.roadSpray.add(puff);
  effects.update(0.15, game, 1.78);
  expect(visible()[0]).toBe(old);
  expect(opacity(old)).toBeCloseTo(opacity(fresh));
});

it('throws powder up and lets it settle back toward the ground before it disappears', () => {
  const { effects, game, visible } = setup();
  effects.snow.add(puff);
  effects.update(0.5, game, 0.5);
  const peak = visible()[0].getPosition().y;
  expect(peak).toBeGreaterThan(0.45);
  effects.update(0.35, game, 0.85);
  const falling = visible()[0].getPosition().y;
  expect(falling).toBeLessThan(peak);
  expect(falling).toBeGreaterThan(puff.y);
});
