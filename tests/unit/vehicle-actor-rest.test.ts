import { describe, expect, it, vi } from 'vitest';
import { AppBase, AppOptions, NullGraphicsDevice, RenderComponentSystem } from 'playcanvas';
import { PlayerVehicleActor, VehicleRig, poseTrafficWheels } from '../../src/engine/actors';
import { RemoteVehicle } from '../../src/engine/remote-players';
import { Boat } from '../../src/physics/boat';
import { flatWorld } from '../../src/physics/world';
import { carModel } from '../../src/world/models/vehicles';
import { specs } from '../../src/gameplay/vehicles';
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

describe('exterior motion', () => {
  it.each(['maluch', 'sedan', 'pickup'] as const)('keeps %s hubs on the road through braking and body roll', id => {
    const spec = specs[id];
    if (spec.kind !== 'car') throw new Error(id);
    const rig = new VehicleRig(nullApp(), id, carModel(spec));
    const grade = 0.14;
    for (const sign of [-1, 1, 0]) {
      const look = sign ? { pitch: -0.035, roll: sign * 0.07, steer: sign * 0.25 } : null;
      poseTrafficWheels(rig, 0, grade, look, 0.8);
      const travel = rig.wheels.map((wheel, i) => {
        const { position: [x, y, z], bump, steer } = rig.model.wheels[i];
        const pos = wheel.getPosition();
        expect(pos.x).toBeCloseTo(x, 5);
        expect(pos.y).toBeCloseTo(y * Math.cos(grade) - z * Math.sin(grade), 5);
        expect(pos.z).toBeCloseTo(y * Math.sin(grade) + z * Math.cos(grade), 5);
        expect(wheel.right.x).toBeCloseTo(Math.cos(steer ? look?.steer ?? 0 : 0), 5);
        const rise = wheel.getLocalPosition().y - y;
        expect(rise).toBeLessThanOrEqual((bump ?? Infinity) + 1e-6);
        return rise;
      });
      if (sign) expect(Math.max(...travel) - Math.min(...travel)).toBeGreaterThan(0.03);
      else expect(Math.max(...travel.map(Math.abs))).toBeLessThan(1e-6);
    }
  });

  it('only turns the front wheel of a remote bicycle', () => {
    const bike = new RemoteVehicle(nullApp(), 'bmx', 'bmx', null);
    bike.update(dt, { k: 'ride', model: 'bmx', paint: null, x: 0, y: 0, z: 0, q: [0, 0, 0, 1],
      yaw: 0, speed: 4, steer: 0.4, siren: false, ramp: 0 }, flatWorld(), new V3());
    expect(bike.rig.wheels[0].right.x).toBeCloseTo(Math.cos(0.4));
    expect(bike.rig.wheels[1].right.x).toBeCloseTo(1);
  });

  it('settles the sails after flutter stops with an unchanged boom', () => {
    const game = testGame({}, [{ id: 'sloop', model: 'sloop', x: 5, z: 0, yaw: 0 }]);
    const entry = game.entry('sloop')!;
    const actor = new PlayerVehicleActor(nullApp(), entry);
    const boat = entry.physics as Boat;
    boat.boom = 0.5;
    boat.luffing = true;
    boat.apparent = new V3(8, 0, 0);
    actor.update(0.12);
    const main = actor.root.findByName('Mainsail')!;
    const yaw = () => main.getLocalEulerAngles().y * Math.PI / 180;
    expect(Math.abs(yaw() - boat.boom)).toBeGreaterThan(0.04);
    boat.luffing = false;
    actor.update(dt);
    expect(yaw()).toBeCloseTo(boat.boom, 5);
    expect(actor.root.findByName('Jib')!.getLocalEulerAngles().y * Math.PI / 180).toBeCloseTo(boat.boom * 0.7, 5);
  });
});

it.each(['pickup', 'plane'] as const)('moves only the %s seat control about its mount, keeping the dash in one draw', id => {
  const game = testGame();
  const entry = game.entry(id)!;
  const actor = new PlayerVehicleActor(nullApp(), entry);
  expect(actor.root.findByName('Driver control')).toBeNull();
  actor.seatView(true);
  const part = actor.root.findByName('Interior') as import('playcanvas').Entity;
  const instance = part.render!.meshInstances[0];
  expect(part.render!.meshInstances).toHaveLength(1);
  expect(instance.skinInstance?.bones).toHaveLength(2);
  const control = actor.root.findByName('Driver control')!;
  const at = control.getLocalPosition().clone();
  const turn = (direction: number) => {
    Object.assign(entry.physics, { steerInput: direction, controls: { roll: direction, pitch: 0.7 } });
    actor.update(dt);
    return control.getLocalRotation().z;
  };
  const right = turn(0.35);
  expect(right).toBeLessThan(-0.08);
  expect(turn(-0.35)).toBeCloseTo(-right);
  expect(control.getLocalPosition().x).toBeCloseTo(at.x);
  if (id === 'plane') expect(control.getLocalPosition().z).toBeGreaterThan(at.z);
  actor.seatView(false);
  expect(turn(0)).toBeCloseTo(-right);
  actor.seatView(true);
  expect(turn(0)).toBeCloseTo(0);
  actor.destroy();
});
