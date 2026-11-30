import { describe, expect, it } from 'vitest';
import { surroundingsAt } from '../../src/audio/surroundings';

/** Land west of x = 0, sea east of it; the sea open (exposure 1) or a sheltered bay (0.1). */
const shore = (open: number) => ({
  height: (x: number) => (x < 0 ? 5 : -8),
  waterLevel: 0,
  exposure: (x: number) => (x < 0 ? 0 : open),
});

describe('what the ambience hears of where you are', () => {
  it('hears surf on an open shore, less on a sheltered bay, and none inland', () => {
    const open = surroundingsAt({ x: -10, z: 0 }, { ...shore(1), cars: [] });
    const bay = surroundingsAt({ x: -10, z: 0 }, { ...shore(0.1), cars: [] });
    const inland = surroundingsAt({ x: -400, z: 0 }, { ...shore(1), cars: [] });
    expect(open.coast).toBeGreaterThan(0.6);
    expect(bay.coast).toBeLessThan(0.5 * open.coast);
    expect(bay.coast).toBeGreaterThan(0);
    expect(inland.coast).toBe(0);
  });

  it('hears the town by the traffic within 250 m: a dozen cars is as busy as it gets', () => {
    const at = { x: -400, z: 0 };
    const cars = (n: number, d: number) => Array.from({ length: n }, (_, i) => ({ x: at.x + d * Math.cos(i), z: at.z + d * Math.sin(i) }));
    expect(surroundingsAt(at, { ...shore(1), cars: [] }).town).toBe(0);
    expect(surroundingsAt(at, { ...shore(1), cars: cars(6, 100) }).town).toBeCloseTo(0.5);
    expect(surroundingsAt(at, { ...shore(1), cars: cars(30, 100) }).town).toBe(1);
    expect(surroundingsAt(at, { ...shore(1), cars: cars(30, 400) }).town).toBe(0);
  });
});

describe('on a beach', () => {
  // Standing 40 m up the sand from the water, the surf was barely there.
  it('hears the surf full from 40 m up the sand', () => {
    expect(surroundingsAt({ x: -40, z: 0 }, { ...shore(1), cars: [] }).coast).toBeGreaterThan(0.9);
  });
});
