import { expect, it } from 'vitest';
import { specs, type PlaneSpec } from '../../src/gameplay/vehicles';
import { vehicleModel } from '../../src/world/models/vehicles';

it('wraps both wing bands around the six-point section without raised trim blocks', () => {
  const plane = specs.plane as PlaneSpec;
  const mesh = vehicleModel(plane).body;
  for (const sign of [-1, 1]) for (const inset of [0.45, 0.75]) {
    const span = plane.wingspan / 2 - inset;
    const section = new Set<string>();
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const [x, y, z] = mesh.positions.slice(i, i + 3);
      if (Math.abs(x - sign * span) > 1e-5) continue;
      expect(y).toBeLessThan(plane.wingHeight + 0.025 * (span - 0.6) + 0.1);
      section.add(y + "," + z);
    }
    expect(section.size).toBe(6);
  }
});

it('supports both ends of each upper cruiser handrail on the flybridge deck', () => {
  const mesh = vehicleModel(specs.yacht).body;
  const p = mesh.positions;
  for (const x of [-1.45, 1.45]) for (const z of [0.2, 3.2]) {
    const heights: number[] = [];
    for (let i = 0; i < p.length; i += 3) {
      if (Math.hypot(p[i] - x, p[i + 2] - z) < 0.04 && p[i + 1] > 3.37) heights.push(p[i + 1]);
    }
    expect(Math.min(...heights)).toBeCloseTo(3.41);
    expect(Math.max(...heights)).toBeGreaterThan(3.74);
  }
});
