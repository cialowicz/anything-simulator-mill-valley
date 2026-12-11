import { describe, expect, it } from 'vitest';
import { AppBase, AppOptions, Entity, NullGraphicsDevice, RenderComponentSystem } from 'playcanvas';
import { castShadowsIf, castShadowsUnder, designCastShadows, meshEntity } from '../../src/engine/meshes';
import { MeshData } from '../../src/world/lowpoly';

/** An app on a graphics device that draws nothing, with render components. */
function nullApp() {
  const canvas = {} as HTMLCanvasElement;
  const app = new AppBase(canvas);
  const options = new AppOptions();
  options.graphicsDevice = new NullGraphicsDevice(canvas);
  options.componentSystems = [RenderComponentSystem];
  app.init(options);
  return app;
}

/** A thing of two parts: a body made to cast shadows and a glow made not to. */
function thing(app: AppBase) {
  const m = new MeshData();
  m.box(0, 0, 0, 1, 1, 1, 0x808080);
  const root = new Entity('Thing');
  const body = meshEntity(app.graphicsDevice, 'Body', m);
  const glow = meshEntity(app.graphicsDevice, 'Glow', m, { castShadows: false });
  root.addChild(body);
  root.addChild(glow);
  app.root.addChild(root);
  return { root, body: body.render!, glow: glow.render! };
}

// specs/35-graphics.md#frame-rate: what's too far off for its shadow to be drawn doesn't cast one,
// and what comes back near casts again as it was made to.
describe('casting shadows by distance', () => {
  it('turns every part off, and back on only the parts made to cast', () => {
    const app = nullApp();
    const t = thing(app);
    castShadowsUnder(t.root, false);
    expect(t.body.castShadows).toBe(false);
    expect(t.glow.castShadows).toBe(false);
    castShadowsUnder(t.root, true);
    expect(t.body.castShadows).toBe(true);
    expect(t.glow.castShadows).toBe(false);
  });

  it('only does the work when the answer changes for a thing', () => {
    const app = nullApp();
    const t = thing(app);
    castShadowsIf(t.root, false);
    expect(t.body.castShadows).toBe(false);
    // Turned back on by something else meanwhile: the same answer again leaves it be.
    t.body.castShadows = true;
    castShadowsIf(t.root, false);
    expect(t.body.castShadows).toBe(true);
    castShadowsIf(t.root, true);
    castShadowsIf(t.root, false);
    expect(t.body.castShadows).toBe(false);
  });

  it('follows a graphics level that changes what a part is made to do', () => {
    const app = nullApp();
    const t = thing(app);
    castShadowsUnder(t.root, false);
    // A level without shadows, then one with: the body casts again once near.
    designCastShadows(t.body, false);
    castShadowsUnder(t.root, true);
    expect(t.body.castShadows).toBe(false);
    designCastShadows(t.body, true);
    castShadowsUnder(t.root, false);
    expect(t.body.castShadows).toBe(false);
    castShadowsUnder(t.root, true);
    expect(t.body.castShadows).toBe(true);
  });
});
