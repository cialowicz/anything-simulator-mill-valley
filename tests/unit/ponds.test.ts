import { describe, expect, it } from 'vitest';
// @ts-expect-error: a plain JavaScript build script
import { cutOutPonds, liftOverWater, pondLevel } from '../../scripts/ponds.mjs';

interface P {
  x: number;
  z: number;
}

const square = (x0: number, z0: number, size: number): P[] => [
  { x: x0, z: z0 },
  { x: x0 + size, z: z0 },
  { x: x0 + size, z: z0 + size },
  { x: x0, z: z0 + size },
];

describe('pond water levels', () => {
  it('fills a canal to just over its bed, not to the top of its banks', () => {
    // A canal 60 m long running east, its bed at 1.1 m in a strip 10 m wide, its banks
    // climbing to 3 m (and a road at 4 m on one corner of the mapped outline).
    const ground = (x: number, z: number) => (Math.abs(z - 20) < 5 ? 1.1 : Math.min(3, 1.1 + (Math.abs(z - 20) - 5) * 0.4)) + (x > 55 && z < 5 ? 1 : 0);
    const level = pondLevel(square(0, 0, 60).map((p) => ({ x: p.x, z: p.z * (40 / 60) })), ground, 5);
    expect(level).toBeGreaterThan(1.1);
    expect(level).toBeLessThan(1.6);
  });

  it('keeps a flat pond full to its rim', () => {
    const level = pondLevel(square(0, 0, 50), () => 8.7, 5);
    expect(level).toBeCloseTo(8.85, 5);
  });

  it('leaves a pool too small to sample at 14 cm over its rim', () => {
    const level = pondLevel(square(1, 1, 3), (x: number) => 2 + x * 0.1, 5);
    expect(level).toBeCloseTo(2 + 0.4 + 0.14, 5);
  });

  it('draws no pond where the ground is mostly under the sea: the sea is already there', () => {
    expect(pondLevel(square(0, 0, 50), (x: number) => (x < 30 ? -1 : 0.5), 5)).toBeNull();
    expect(pondLevel(square(0, 0, 50), () => -0.02, 5)).toBeNull();
  });
});

describe('creeks through ponds', () => {
  const pond = square(20, -10, 20);

  it('cuts the stretch of a creek inside a pond, leaving the pieces either side', () => {
    const runs: P[][] = cutOutPonds(
      [
        { x: 0, z: 0 },
        { x: 60, z: 0 },
      ],
      [pond],
    );
    expect(runs.length).toBe(2);
    expect(runs[0][0]).toEqual({ x: 0, z: 0 });
    expect(runs[1][runs[1].length - 1]).toEqual({ x: 60, z: 0 });
    for (const run of runs) for (const p of run) expect(p.x < 21 || p.x > 39).toBe(true);
    // The pieces reach to within a couple of meters of the pond.
    expect(Math.max(...runs[0].map((p) => p.x))).toBeGreaterThan(17);
    expect(Math.min(...runs[1].map((p) => p.x))).toBeLessThan(43);
  });

  it('leaves a creek that misses every pond as it was', () => {
    const creek = [
      { x: 0, z: 30 },
      { x: 30, z: 31 },
      { x: 60, z: 30 },
    ];
    expect(cutOutPonds(creek, [pond])).toEqual([creek]);
  });

  it('drops a creek wholly inside a pond', () => {
    expect(
      cutOutPonds(
        [
          { x: 25, z: 0 },
          { x: 35, z: 0 },
        ],
        [pond],
      ),
    ).toEqual([]);
  });
});

describe('bridges over water', () => {
  // A 28 m bridge 2 m apart: abutments at 2.4 and 2.25 m, a canal 16 m wide in the middle
  // with its water at 1.6 m.
  const profile = () =>
    Array.from({ length: 15 }, (_, i) => {
      const s = i * 2;
      return { s, base: 2.4 - (0.15 * s) / 28, water: Math.abs(s - 14) < 8 ? 1.6 : -Infinity };
    });

  it('humps a road deck up to clear the water by its full clearance, ramping steeply up from its ends left on the road', () => {
    const p = profile();
    const deck: number[] = liftOverWater(p, { full: 1.2, grade: 0.12 });
    expect(deck[0]).toBe(p[0].base);
    expect(deck[14]).toBe(p[14].base);
    for (let i = 4; i <= 10; i++) expect(deck[i] - 1.6).toBeCloseTo(1.2, 5);
    // Never steeper than the grade allows.
    for (let i = 1; i < deck.length; i++) expect(Math.abs(deck[i] - deck[i - 1]) / 2).toBeLessThan(0.121);
    // Never below the plain blend between the ends.
    deck.forEach((y, i) => expect(y).toBeGreaterThanOrEqual(p[i].base));
  });

  it('leaves a deck already high over its water alone', () => {
    const p = profile().map((q) => ({ ...q, base: q.base + 2 }));
    expect(liftOverWater(p, { full: 1.2, grade: 0.12 })).toEqual(p.map((q) => q.base));
  });

  it('leaves a bridge with an end under the water alone', () => {
    const p = profile().map((q, i) => ({ ...q, base: i === 0 ? 1.5 : q.base }));
    expect(liftOverWater(p, { full: 1.2, grade: 0.12 })).toEqual(p.map((q) => q.base));
  });

  it('leaves a bridge over dry ground alone', () => {
    const p = profile().map((q) => ({ ...q, water: -Infinity }));
    expect(liftOverWater(p, { full: 1.2, grade: 0.12 })).toEqual(p.map((q) => q.base));
  });
});
