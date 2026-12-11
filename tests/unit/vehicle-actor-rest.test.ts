import { describe, expect, it, vi } from 'vitest';
import { AppBase, AppOptions, NullGraphicsDevice, RenderComponentSystem } from 'playcanvas';
import { PlayerVehicleActor } from '../../src/engine/actors';
import { V3 } from '../../src/physics/math';
import { dt, testGame } from './helpers';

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

// specs/35-graphics.md#frame-rate: setting even the same transform makes the engine work out a
// model's transforms and bounds again, so a parked vehicle isn't set again until it changes.
describe('a vehicle at rest', () => {
  it('is drawn once, and again only once it moves, turns its wheels or is flattened', () => {
    const game = testGame();
    const entry = game.entry('pickup')!;
    const actor = new PlayerVehicleActor(nullApp(), entry);
    const b = entry.physics.body;
    b.sleeping = true;
    const set = vi.spyOn(actor.root, 'setPosition');
    actor.update(dt);
    expect(set).toHaveBeenCalledTimes(1);
    const at = actor.root.getPosition().clone();
    for (let i = 0; i < 5; i++) actor.update(dt);
    expect(set).toHaveBeenCalledTimes(1);
    // Moved (pushed, or placed somewhere else asleep): drawn where it is now.
    b.position = b.position.add(new V3(3, 0, 0));
    actor.update(dt);
    expect(set).toHaveBeenCalledTimes(2);
    expect(actor.root.getPosition().x).toBeCloseTo(at.x + 3, 5);
    // Awake, it's drawn every frame, even standing still.
    b.sleeping = false;
    actor.update(dt);
    actor.update(dt);
    expect(set).toHaveBeenCalledTimes(4);
    // Asleep again with a wheel still turning: drawn until it stops.
    b.sleeping = true;
    entry.physics.wheels[0].rate = 5;
    actor.update(dt);
    actor.update(dt);
    expect(set).toHaveBeenCalledTimes(6);
    // Stopped, it's already drawn as it is.
    entry.physics.wheels[0].rate = 0;
    actor.update(dt);
    actor.update(dt);
    expect(set).toHaveBeenCalledTimes(6);
    // Run over by a tank where it stands: drawn flattened.
    entry.crushed = true;
    actor.update(dt);
    expect(set).toHaveBeenCalledTimes(7);
    expect(actor.root.getLocalScale().y).toBeLessThan(1);
  });
});
