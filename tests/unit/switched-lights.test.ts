import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { AppBase, AppOptions, Entity, NullGraphicsDevice, RenderComponentSystem, StandardMaterial } from 'playcanvas';
import { SwitchedLights } from '../../src/engine/night-lights';
import { LitWindows } from '../../src/world/lit-windows';

// A chunk's switched lights keep no copy of what they were built from (specs/35-graphics.md#memory):
// once on the graphics chip, only the draw ranges are needed.
setFlagsFromString('--expose_gc');
const gc = runInNewContext('gc') as () => void;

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

/** A few windows at different bedtimes. */
function windows() {
  const lights = new LitWindows();
  for (let i = 0; i < 6; i++) lights.add(i / 6, (mesh) => mesh.box(i * 3, 2, 0, 1, 1, 0.1, 0xffe8a0));
  return lights;
}

/** Adds the lights, holding on only weakly to the sorted copy they're built from. */
function addWatched(lit: SwitchedLights, parent: Entity) {
  const lights = windows();
  let copy: WeakRef<object> | null = null;
  const sorted = lights.sorted.bind(lights);
  lights.sorted = () => {
    const s = sorted();
    copy = new WeakRef(s.mesh);
    return s;
  };
  lit.add(parent, 'Lit windows', lights, 'window', new StandardMaterial(), new StandardMaterial());
  return () => (copy as WeakRef<object> | null)?.deref();
}

describe('switched lights', () => {
  it('let go of the sorted copy they were built from while the chunk stands', async () => {
    const lit = new SwitchedLights(nullApp());
    const parent = new Entity('Detail');
    const copy = addWatched(lit, parent);
    // A WeakRef keeps its target until the job that made it ends.
    await new Promise((r) => setTimeout(r, 0));
    gc();
    expect(copy()).toBeUndefined();
    expect(parent.children.map((e) => e.name)).toEqual(['Lit windows', 'Lit windows (dark)']);
  });

  it('still switch the windows by bedtime after letting go', () => {
    const lit = new SwitchedLights(nullApp());
    const parent = new Entity('Detail');
    addWatched(lit, parent);
    const glow = parent.findByName('Lit windows') as Entity;
    // How many of the windows' vertices are drawn lit.
    const drawn = () => glow.render!.meshInstances[0].mesh!.primitive[0].count;
    lit.update(14);
    expect(drawn()).toBe(0);
    lit.update(21);
    expect(drawn()).toBeGreaterThan(0);
  });
});
