import { AppBase, AppOptions, type Entity, NullGraphicsDevice, RenderComponentSystem } from 'playcanvas';
import { expect, it } from 'vitest';
import { GroundShadows, type ShadowCasters } from '../../src/engine/ground-shadows';
import { shadowRules } from '../../src/world/ground-shadows';
import type { MillValley } from '../../src/world/map';

const foot = { x: 0, y: 0, z: 0, yaw: 0 };
function scene() {
  const canvas = {} as HTMLCanvasElement;
  const app = new AppBase(canvas);
  const options = new AppOptions();
  options.graphicsDevice = new NullGraphicsDevice(canvas);
  options.componentSystems = [RenderComponentSystem];
  app.init(options);
  const world = { ground: () => ({ y: 0, normal: { x: 0, y: 1, z: 0 } }) } as unknown as MillValley;
  const shadows = new GroundShadows(app, world);
  const casters: ShadowCasters = { walker: null, people: [], cars: [], vehicles: [], animals: [], monsters: [], horses: [], standing: [] };
  const entity = app.root.findByName('Ground shadows') as Entity;
  const mesh = entity.render!.meshInstances[0].mesh!;
  return { shadows, entity, mesh, casters };
}

it('submits only visible ovals, reusing the same mesh as the count falls and rises', () => {
  const { shadows, entity, mesh, casters } = scene();
  const buffer = mesh.indexBuffer[0];
  for (const count of [12, 1, 0, shadowRules.max, 2]) {
    casters.animals = Array.from({ length: count }, (_, x) => ({ ...foot, x }));
    shadows.update(true, foot, casters);
    expect(shadows.count).toBe(count);
    expect(entity.enabled).toBe(count > 0);
    expect(mesh.primitive[0].count).toBe(count * shadowRules.indicesPerBlob);
    expect(mesh.indexBuffer[0]).toBe(buffer);
  }
  shadows.update(false, foot, casters);
  expect(entity.enabled).toBe(false);
});

it('fully faded casters cannot displace a visible ground shadow at the 64-oval limit', () => {
  const { shadows, casters } = scene();
  casters.animals = Array.from({ length: shadowRules.max }, (_, x) => ({ ...foot, x, y: shadowRules.fadeHeight }));
  casters.walker = { ...foot, x: shadowRules.range - 1 };
  shadows.update(true, foot, casters);
  expect(shadows.count).toBe(1);
});
