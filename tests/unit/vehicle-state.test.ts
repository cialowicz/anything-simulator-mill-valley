// A vehicle's lamps, rotors and engine sent as they are, not guessed on other screens
// (docs/object-model-design.md).
import { describe, expect, it } from 'vitest';
import { vehicleState } from '../../src/gameplay/vehicle-state';
import { parsePose, type RidePose } from '../../src/net/presence';
import { Car } from '../../src/physics/car';
import { Helicopter } from '../../src/physics/helicopter';
import { Plane } from '../../src/physics/plane';
import { hold, testGame } from './helpers';

describe("a vehicle's state for others", () => {
  it("sends a car's brake pedal, on or off, while someone drives it", () => {
    const game = testGame();
    game.resume();
    Object.assign(game.walker, game.entryPoint('sedan', -1));
    game.interact();
    const e = game.current!;
    const car = e.physics as Car;
    hold(game, ['KeyW'], 1);
    expect(vehicleState(e)).toEqual({ bk: 0 });
    hold(game, ['KeyS'], 0.1);
    expect(car.controls.brake > 0.05 || car.controls.throttle < 0).toBe(true);
    expect(vehicleState(e)).toEqual({ bk: 1 });
    // Parked, nobody at the wheel: nothing to send.
    expect(vehicleState(game.entry('pickup')!)).toEqual({});
  });

  it("sends a helicopter's rotor spool and an airplane's engine, and its lights off once crashed", () => {
    const game = testGame();
    game.resume();
    const plane = game.entry('plane')!;
    const p = plane.physics as Plane;
    p.engine = 0.6;
    p.driven = true;
    expect(vehicleState(plane)).toEqual({ en: 0.6, nv: 1 });
    p.crashed = true;
    expect(vehicleState(plane)).toEqual({ en: 0.6, nv: 0 });
    const heli = testGame({}, [{ id: 'md500', model: 'md500', x: 0, z: 0, yaw: 0 }]);
    const h = heli.entry('md500')!;
    (h.physics as Helicopter).rotor = 0.35;
    expect(vehicleState(h)).toMatchObject({ ro: 0.35 });
  });

  it('comes through a pose within bounds; nonsense is left out, not the pose', () => {
    const ride: RidePose = { k: 'ride', model: 'md500', paint: null, x: 1, y: 2, z: 3, q: [0, 0, 0, 1], yaw: 0, speed: 5, steer: 0, siren: false, ramp: 0 };
    expect(parsePose({ ...ride, bk: 1, ro: 0.4, en: 0.7, nv: 0 })).toMatchObject({ bk: 1, ro: 0.4, en: 0.7, nv: 0 });
    const odd = parsePose({ ...ride, bk: 3, ro: 2, en: -1, nv: 'on' });
    expect(odd).not.toBeNull();
    for (const k of ['bk', 'ro', 'en', 'nv']) expect(odd).not.toHaveProperty(k);
  });
});
