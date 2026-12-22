// How fast every wheeled vehicle really goes on level, dry pavement
// (specs/68-vehicle-calibration.md#top-speeds-against-the-real-cars).
import { describe, expect, it } from 'vitest';
import { specs, type CarSpec, type ModelId } from '../../src/gameplay/vehicles';
import { Car, minimumBrake } from '../../src/physics/car';
import { V3 } from '../../src/physics/math';
import { flatWorld } from '../../src/physics/world';

const mph = 0.44704, dt = 1 / 120, world = flatWorld();

/** Flat out in mph, as the player drives it: at each of `at` seconds from `from` mph. */
function flatOut(id: ModelId, handling: 'arcade' | 'realistic', from: number, at: number[], ground = world) {
  const car = new Car(specs[id] as CarSpec);
  car.handling = handling;
  car.place(ground, 0, 0, 0);
  car.driven = true;
  car.body.wake();
  car.body.velocity = new V3(0, 0, -from * mph);
  const out: number[] = [];
  for (let i = 1; i <= Math.max(...at) / dt; i++) {
    car.controls = { throttle: 1, brake: minimumBrake, steer: 0, handbrake: false, player: true, playerKeys: true };
    car.step(dt, ground);
    if (at.some((t) => Math.round(t / dt) === i)) out.push(car.speed / mph);
  }
  return out;
}

const cars = {
  maluch: 69, compact: 117, coupe: 141, hatchback: 126, minivan: 118, offroad: 97, pickup: 113, sedan: 130,
  police: 128, sport: 189, suv: 118, wagon: 115, rs6: 192, rstron: 135, grpb: 153, wrc: 141, nightcar: 195, webcar: 131,
  scooter: 60, dirtBike: 78, sportBike: 141, cruiser: 108, humvee: 67, fireEngine: 65, wildland: 60, plow: 60,
  tractor: 30, bus: 70, transporter: 84, schoolBus: 65, formula: 209,
} satisfies Partial<Record<ModelId, number>>;

describe('top speeds on the flat', () => {
  it.each(Object.entries(cars))('%s tops out at %i mph', (id, top) => {
    // Coming up to it and dropping back to it meet at the same speed.
    const [up] = flatOut(id as ModelId, 'arcade', top * 0.96, [40]);
    expect(Math.abs(up - top), `${up.toFixed(1)} mph`).toBeLessThan(2);
    const [down] = flatOut(id as ModelId, 'arcade', top * 1.03, [40]);
    expect(Math.abs(down - top), `${down.toFixed(1)} mph coming down`).toBeLessThan(2);
  });

  it.each([
    ['sport', 180, 185],
    ['rs6', 185, 190],
  ] as const)('%s passes %i mph in 30 s from rest and %i in 45 s, on every driving model', (id, soon, later) => {
    for (const handling of ['arcade', 'realistic'] as const) {
      const [a, b] = flatOut(id, handling, 0, [30, 45]);
      expect(a, handling).toBeGreaterThan(soon);
      expect(b, handling).toBeGreaterThan(later);
    }
  });

  it('gets the scooter to 45 mph in under 7 s, and up a 10% hill at 47 or more', () => {
    expect(flatOut('scooter', 'arcade', 0, [7])[0]).toBeGreaterThan(45);
    expect(flatOut('scooter', 'arcade', 45, [40], flatWorld({ slope: 0.1 }))[0]).toBeGreaterThan(47);
  });

  it('leaves the Nightcar the fastest car on the road', () => {
    for (const [id, top] of Object.entries(cars)) if (id !== 'formula' && id !== 'nightcar') expect(top, id).toBeLessThan(cars.nightcar);
  });
});
