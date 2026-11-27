import { describe, expect, it } from 'vitest';
import { nearestEngine, rideSound, shotHeard } from '../../src/audio/remote-sound';
import { engineForStyle, engines } from '../../src/audio/mix';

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

  it('picks the nearest engine within 30 m, from traffic or players alike', () => {
    const at = (key: string, x: number) => ({ key, x, y: 0, z: 0, speed: 5, throttle: 0.5, engine: engines.four });
    expect(nearestEngine({ x: 0, z: 0 }, [at('car 1', 20), at('player p2', 8), at('car 2', 12)])).toMatchObject({ key: 'player p2', distance: 8 });
    expect(nearestEngine({ x: 0, z: 0 }, [at('car 1', 40)])).toBeNull();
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
