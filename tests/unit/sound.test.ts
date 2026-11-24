import { describe, expect, it } from 'vitest';
import { Gearbox, attenuate, cylindersOf, firingRate, mixFor, pan, silentState, type SoundState } from '../../src/audio/mix';
import { specs } from '../../src/gameplay/vehicles';

const car: SoundState = { ...silentState, mode: 'car', speed: 10, throttle: 1, rpm: 3000, cylinders: 4 };

describe('gearbox', () => {
  it('idles when stopped, revs with speed, drops after an upshift and stays in range', () => {
    const box = new Gearbox(specs.sedan.topSpeed);
    expect(box.update(0)).toBe(900);
    let last = 0,
      dropped = false;
    for (let v = 0; v <= specs.sedan.topSpeed * 1.1; v += 0.05) {
      const gear = box.gear;
      const rpm = box.update(v);
      expect(rpm).toBeGreaterThanOrEqual(900);
      expect(rpm).toBeLessThanOrEqual(6000);
      if (box.gear === gear && v > 3) expect(rpm).toBeGreaterThanOrEqual(last - 1e-6);
      if (box.gear > gear) {
        expect(rpm).toBeLessThan(last);
        dropped = true;
      }
      last = rpm;
    }
    expect(dropped).toBe(true);
    expect(box.gear).toBe(5);
    expect(box.update(specs.sedan.topSpeed)).toBeLessThan(6000);
  });
});

describe('voices', () => {
  it('fires a two-cylinder, a four and a V8 at 1 : 2 : 4', () => {
    expect(cylindersOf(specs.maluch)).toBe(2);
    expect(cylindersOf(specs.sedan)).toBe(4);
    expect(cylindersOf(specs.pickup)).toBe(8);
    expect(firingRate(3000, 4) / firingRate(3000, 2)).toBeCloseTo(2, 6);
    expect(firingRate(3000, 8) / firingRate(3000, 2)).toBeCloseTo(4, 6);
    expect(mixFor({ ...car, cylinders: 8 }).engine.freq).toBeCloseTo(firingRate(3000, 8), 6);
  });

  it('gives motorcycles one or two cylinders and bicycles no engine at all', () => {
    expect(cylindersOf(specs.scooter)).toBe(1);
    expect(cylindersOf(specs.dirtBike)).toBe(1);
    expect(cylindersOf(specs.sportBike)).toBe(2);
    expect(cylindersOf(specs.cruiser)).toBe(2);
    expect(cylindersOf(specs.roadBike)).toBe(0);
    expect(mixFor({ ...car, cylinders: 0 }).engine.gain).toBe(0);
  });

  it('is louder with the gas down than coasting', () => {
    expect(mixFor(car).engine.gain).toBeGreaterThan(mixFor({ ...car, throttle: 0 }).engine.gain);
  });

  it('squeals only when skidding on pavement, crunches on dirt, and grows wind with speed squared', () => {
    expect(mixFor({ ...car, skid: 0 }).squeal).toBe(0);
    expect(mixFor({ ...car, skid: 0.8 }).squeal).toBeGreaterThan(mixFor({ ...car, skid: 0.3 }).squeal);
    const dirt = mixFor({ ...car, skid: 0.8, surface: 'dirt' });
    expect(dirt.squeal).toBe(0);
    expect(dirt.crunch).toBeGreaterThan(0);
    expect(mixFor({ ...car, speed: 20 }).wind / mixFor({ ...car, speed: 10 }).wind).toBeCloseTo(4, 1);
  });

  it('raises the propeller and jet pitch with the throttle', () => {
    const plane: SoundState = { ...silentState, mode: 'plane', plane: 'cessna', throttle: 0.2, speed: 30 };
    expect(mixFor({ ...plane, throttle: 1 }).prop.freq).toBeGreaterThan(mixFor(plane).prop.freq);
    const jet: SoundState = { ...plane, plane: 'a37' };
    expect(mixFor({ ...jet, throttle: 1 }).jet.freq).toBeGreaterThan(mixFor(jet).jet.freq);
    expect(mixFor(jet).prop.gain).toBe(0);
  });

  it('goes silent when paused, muted, or standing still on foot', () => {
    for (const state of [{ ...car, paused: true }, { ...car, volume: 0 }]) {
      const m = mixFor(state);
      expect(m.engine.gain + m.squeal + m.crunch + m.wind + m.prop.gain + m.jet.gain + m.traffic.gain).toBe(0);
    }
    const still = mixFor({ ...silentState, mode: 'foot' });
    expect(still.engine.gain + still.wind).toBe(0);
  });
});

describe('sounds around town', () => {
  it('fade to nothing at 120 m and pan toward their side', () => {
    expect(attenuate(120)).toBe(0);
    expect(attenuate(10)).toBeGreaterThan(attenuate(60));
    // Facing north (yaw 0): a sound to the east is on the right.
    expect(pan({ x: 0, z: 0 }, 0, { x: 30, z: 0 })).toBeGreaterThan(0.9);
    expect(pan({ x: 0, z: 0 }, 0, { x: -30, z: 0 })).toBeLessThan(-0.9);
  });
});
