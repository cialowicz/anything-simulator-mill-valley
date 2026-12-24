import { describe, expect, it } from 'vitest';
import { EngineRevs, loudestAircraft, nearestEngine, planeHeard, rideSound, shotHeard, topSpeedOf } from '../../src/audio/remote-sound';
import { boatRpm, engineForStyle, engines, mixFor, patternPlane, silentState } from '../../src/audio/mix';
import { specs } from '../../src/gameplay/vehicles';

describe("other players' vehicles, heard", () => {
  it('sounds a car you ride in with its own engine, at its driver’s throttle', () => {
    expect(rideSound('rs6', -12, 0.8)).toMatchObject({ mode: 'car', speed: 12, throttle: 0.8, engine: engineForStyle('rs6') });
    // Without a throttle from the driver: a guess from the speed.
    expect(rideSound('rs6', 10, undefined)!.throttle).toBeGreaterThan(0);
    expect(rideSound('rs6', 0, undefined)!.throttle).toBe(0);
    expect(rideSound('roadBike', 5, 0.5)).toMatchObject({ mode: 'car', engine: engines.none, bike: 'bicycle' });
    expect(rideSound('sportBike', 5, 0.5)).toMatchObject({ bike: 'motorcycle' });
  });

  it('sounds an airplane as an airplane', () => {
    expect(rideSound('plane', 50, 0.9)).toMatchObject({ mode: 'plane', speed: 50, throttle: 0.9, plane: 'cessna' });
    expect(rideSound('nonsense', 1, 1)).toBeNull();
  });

  it('picks the nearest engine within 60 m, from traffic or players alike', () => {
    const at = (key: string, x: number) => ({ key, x, y: 0, z: 0, speed: 5, throttle: 0.5, engine: engines.four, top: 45 });
    expect(nearestEngine({ x: 0, z: 0 }, [at('car 1', 20), at('player p2', 8), at('car 2', 12)])).toMatchObject({ key: 'player p2', distance: 8 });
    expect(nearestEngine({ x: 0, z: 0 }, [at('car 1', 40)])).toMatchObject({ key: 'car 1' });
    expect(nearestEngine({ x: 0, z: 0 }, [at('car 1', 61)])).toBeNull();
  });

  // Two cars about as near as each other swapped the one voice back and forth (finding 5.22).
  it('keeps the car it hears until another is clearly nearer', () => {
    const at = (key: string, x: number) => ({ key, x, y: 0, z: 0, speed: 5, throttle: 0.5, engine: engines.four, top: 45 });
    expect(nearestEngine({ x: 0, z: 0 }, [at('car 1', 10), at('car 2', 9)], 'car 1')).toMatchObject({ key: 'car 1' });
    expect(nearestEngine({ x: 0, z: 0 }, [at('car 1', 10), at('car 2', 6.5)], 'car 1')).toMatchObject({ key: 'car 2' });
    // Gone from the list, or out of range: the nearest then.
    expect(nearestEngine({ x: 0, z: 0 }, [at('car 2', 9)], 'car 1')).toMatchObject({ key: 'car 2' });
  });
});

describe('the revs of a vehicle someone else drives', () => {
  // Every one had a gearbox geared for 45 m/s: a bus flat out lugged along in third.
  it('gears a car for its own top speed', () => {
    expect(topSpeedOf('bus')).toBe(specs.bus.kind === 'car' ? specs.bus.topSpeed : 0);
    expect(rideSound('bus', 5, 0.5)!.top).toBe(topSpeedOf('bus'));
    const top = topSpeedOf('bus');
    const bus = new EngineRevs({ engine: engines.diesel, top });
    for (let v = 0; v < top; v += 0.1) bus.update(v, 1, 0.05);
    expect(bus.update(top, 1, 0.05)).toBeGreaterThan(0.85 * engines.diesel.redline);
  });

  it("runs a boat's engine by its throttle, with no gears", () => {
    const heard = rideSound('speedboat', 10, 1)!;
    expect(heard.boat).toBe(true);
    const revs = new EngineRevs(heard);
    expect(revs.update(0, 0, 0.05)).toBeCloseTo(heard.engine.idle, 6);
    let last = 0;
    for (let v = 0; v <= heard.top; v += 0.5) {
      const rpm = revs.update(v, 1, 0.05);
      expect(rpm).toBeGreaterThanOrEqual(last);
      expect(revs.shifting).toBe(false);
      last = rpm;
    }
    expect(last).toBeCloseTo(boatRpm(heard.engine, 1), -2);
  });
});

describe("others' gunshots", () => {
  it('plays each weapon from its recording, quieter with distance, out to its range', () => {
    const near = shotHeard('pistol', 5)!;
    const far = shotHeard('pistol', 150)!;
    expect(near.sample).toBe('pistol');
    expect(far.level).toBeLessThan(near.level);
    expect(shotHeard('pistol', 260)).toBeNull();
    // Heavy guns and cannon carry farther.
    expect(shotHeard('chaingun', 400)).not.toBeNull();
    expect(shotHeard('cannon', 450)!.sample).toBe('cannon');
    expect(shotHeard('rockets', 10)!.sample).toBe('launch');
    // The Vulcan buzz is a quick chain gun.
    expect(shotHeard('vulcan', 10)!.pitch).toBeGreaterThan(1);
  });
});

// An F-16 or an Apache another player flew past sounded like a Cessna.
describe("other players' aircraft (specs/10-sound.md#other-aircraft)", () => {
  const pose = (model: string, more: object = {}) => ({ model, speed: 60, th: 0.8, ...more });

  it('plays each its own recording', () => {
    const loops = { plane: 'piston', cub: 'piston', gyro: 'piston', beaver: 'radial', spooky: 'turboprop', tanker: 'turboprop', jet: 'jet', f16: 'jet', md500: 'heli', apache: 'rotor' };
    for (const [model, loop] of Object.entries(loops)) expect(planeHeard(pose(model))?.loop, model).toBe(loop);
    // Nothing from a glider, a car or a model we don't know.
    for (const model of ['glider', 'sedan', 'zeppelin']) expect(planeHeard(pose(model)), model).toBeNull();
  });

  it('rises with the throttle and the afterburner, and a helicopter’s with its rotor, stopped with it', () => {
    expect(planeHeard(pose('f16', { th: 1 }))!.gain).toBeGreaterThan(planeHeard(pose('f16', { th: 0.2 }))!.gain);
    expect(planeHeard(pose('f16', { ab: 1 }))!.gain).toBeGreaterThan(planeHeard(pose('f16'))!.gain);
    expect(planeHeard(pose('apache', { ro: 1 }))!.rate).toBeGreaterThan(planeHeard(pose('apache', { ro: 0.6 }))!.rate);
    expect(planeHeard(pose('apache', { ro: 0 }))).toBeNull();
    // An older device sends no rotor speed: turning.
    expect(planeHeard(pose('apache'))!.gain).toBeGreaterThan(0);
  });

  it('is heard where it flies, a jet from farther than a Cessna, with its Doppler shift', () => {
    const at = { x: 0, y: 100, z: 0 };
    const hear = (model: string, distance: number, doppler = 1) => mixFor({ ...silentState, aircraft: { distance, doppler, at, voice: planeHeard(pose(model))! } }).aircraft;
    expect(hear('f16', 100)).toMatchObject({ loop: 'jet', at });
    expect(hear('f16', 800).loopGain).toBeGreaterThan(0);
    expect(hear('plane', 800).loopGain).toBe(0);
    expect(hear('f16', 100, 1.1).rate).toBeCloseTo(1.1 * hear('f16', 100).rate, 6);
  });

  it('picks the loudest where you are, and keeps to it until another is clearly louder', () => {
    const eye = { x: 0, y: 0, z: 0 };
    const f16 = { key: 'f16', x: 500, y: 0, z: 0, voice: planeHeard(pose('f16'))! };
    const cessna = (x: number) => ({ key: 'cessna', x, y: 0, z: 0, voice: patternPlane });
    // The Cessna is nearer, but nearly out of earshot.
    expect(loudestAircraft(eye, [f16, cessna(450)])).toMatchObject({ key: 'f16', distance: 500 });
    expect(loudestAircraft(eye, [f16, cessna(20)])?.key).toBe('cessna');
    expect(loudestAircraft(eye, [{ ...f16, x: 5000 }])).toBeNull();
    const twin = (key: string, x: number) => ({ ...cessna(x), key });
    expect(loudestAircraft(eye, [twin('a', 210), twin('b', 200)], 'a')?.key).toBe('a');
  });
});
