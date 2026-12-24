import { describe, expect, it } from 'vitest';
import { EngineRevs, nearestEngine, rideSound, shotHeard, topSpeedOf } from '../../src/audio/remote-sound';
import { boatRpm, engineForStyle, engines } from '../../src/audio/mix';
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
