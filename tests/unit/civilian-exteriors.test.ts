import { expect, it } from 'vitest';
import { specs } from '../../src/gameplay/vehicles';
import { vehicleModel } from '../../src/world/models/vehicles';
import { keepSnowOffGlass, snowless } from '../../src/world/models/glass';
import type { MeshData } from '../../src/world/lowpoly';
import { budget } from '../fixtures/vehicles/project';

function points(mesh: MeshData, color: number) {
  const out = [];
  for (let i = 0; i < mesh.vertexCount; i++) {
    const c = mesh.colors;
    if ((c[4 * i] << 16 | c[4 * i + 1] << 8 | c[4 * i + 2]) === color) out.push(mesh.positions.slice(i * 3, i * 3 + 3));
  }
  return out;
}

it('aligns both daytime bus lenses behind the working brake lamps and vents the rear panel', () => {
  const { body, brakes } = vehicleModel(specs.bus);
  const rear = brakes!.bounds().max[2];
  const lenses = points(body, 0xc53234);
  for (const s of [-1, 1]) {
    expect(lenses.some(([x, y, z]) => x * s > 0.8 && Math.abs(y - 1.05) < 0.08 && z < rear && z > rear - 0.05)).toBe(true);
  }
  const slats = new Set(points(body, 0x646c72).map(p => p[1]));
  expect(slats.size).toBe(4);
});

it('carries a dark cap along both bowrider gunwales with matching seat inserts', () => {
  const { body } = vehicleModel(specs.runabout);
  for (const s of [-1, 1]) {
    const rail = points(body, 0x414950).filter(([x]) => x * s > 0);
    expect(Math.max(...rail.map(p => p[2])) - Math.min(...rail.map(p => p[2]))).toBeGreaterThan(5);
    expect(points(body, 0xb7804d).some(([x, y]) => x * s > 0.3 && y > 0.85)).toBe(true);
  }
});

it('flags the helicopter bubble as glass for first-person visibility and separates the doors', () => {
  const m = vehicleModel(specs.md500);
  keepSnowOffGlass(m);
  const pane = m.body.colors.filter((alpha, i) => i % 4 === 3 && snowless(alpha));
  expect(pane.length).toBeGreaterThan(100);
  for (const s of [-1, 1]) {
    expect(points(m.body, 0x18212b).some(([x, y]) => x * s > 0.6 && y > 1.3)).toBe(true);
  }
});

it.each(['cub', 'beaver'] as const)('%s has a defined float chine and keeps highlight detail on the deck', id => {
  const { body } = vehicleModel(specs[id]);
  const floats = specs[id].floats!;
  for (const s of [-1, 1]) {
    expect(points(body, 0x606970).some(([x, y]) => x * s > floats.x && y < floats.depth)).toBe(true);
  }
  let whites = 0;
  for (const [, y] of points(body, 0xffffff)) if (Math.abs(y - floats.depth) < 0.001) whites++;
  expect(whites).toBe(0);
});

it.each(['roadBike', 'mountainBike', 'bmx'] as const)('%s closes the gaps between tire shoulders and rims without double-sided bands', id => {
  const { wheel } = vehicleModel(specs[id]);
  const positions = wheel.positions;
  const counts = new Map<string, number>();
  for (let i = 0; i < positions.length; i += 3) {
    const key = positions.slice(i, i + 3).join();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  // Both rings on either side of the tread meet their neighboring ring.
  for (let i = 0; i < 96 * 9; i += 3) expect(counts.get(positions.slice(i, i + 3).join())).toBeGreaterThanOrEqual(6);
  expect(wheel.triangleCount).toBeLessThan(348);
});

it('opens the sport bike wheels between the cast spokes', () => {
  const { wheel } = vehicleModel(specs.sportBike);
  const p = wheel.positions;
  const r = specs.sportBike.wheelRadius;
  for (let i = 0; i < p.length; i += 9) {
    const area = Math.abs((p[i + 4] - p[i + 1]) * (p[i + 8] - p[i + 2]) - (p[i + 7] - p[i + 1]) * (p[i + 5] - p[i + 2]));
    expect(area).toBeLessThan(0.18 * r * r);
  }
});

it.each([
  ['sportBike', 1663, 7], ['bus', 1808, 9], ['runabout', 1108, 2],
  ['md500', 1245, 6], ['cub', 1163, 7], ['beaver', 1265, 7],
] as const)('%s stays within the assembled allowance and keeps its draw count', (id, limit, passes) => {
  const stats = budget(vehicleModel(specs[id]));
  expect(stats.total).toBeLessThanOrEqual(limit);
  expect(stats.passes).toBe(passes);
});
