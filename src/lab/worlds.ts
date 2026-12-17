// Test grounds for the dynamics lab: flat pavement, packed snow for the snowmobile, and slopes
// faceted like the game's 5 m terrain grid (specs/67-dynamics-lab.md#maneuvers).
import type { CarSpec } from '../gameplay/vehicles';
import { V3 } from '../physics/math';
import { flatWorld, type PhysicsWorld, type Surface } from '../physics/world';

/** The usual ground for a vehicle: dry pavement, or packed snow for the snowmobile. */
export function proving(spec: CarSpec, options: { slope?: number; surface?: Surface } = {}): PhysicsWorld {
  if (spec.style === 'snowmobile') return flatWorld({ ...options, snow: { condition: 'packed', depth: 0.05 } });
  return flatWorld(options);
}

/** A repeatable value in [-1, 1] for a grid node. */
function hash(i: number, j: number, seed: number) {
  let h = (i * 374761393 + j * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return ((h >>> 0) / 4294967295) * 2 - 1;
}

/**
 * A slope (rising toward -z by `slope` per metre, like `flatWorld`) whose ground is flat
 * triangles between grid nodes `cell` metres apart, each node raised or lowered by up to
 * `amplitude` metres. Each triangle has its own normal, as on the game's terrain.
 */
export function facetedWorld(options: { slope: number; amplitude: number; surface?: Surface; cell?: number; seed?: number; spec?: CarSpec }): PhysicsWorld {
  const { slope, amplitude } = options;
  const cell = options.cell ?? 5,
    seed = options.seed ?? 1;
  const base = options.spec ? proving(options.spec, { slope, surface: options.surface }) : flatWorld({ slope, surface: options.surface });
  const node = (i: number, j: number) => -j * cell * slope + amplitude * hash(i, j, seed);
  return {
    ...base,
    ground(x: number, z: number, fromY: number) {
      const below = base.ground(x, z, fromY);
      const gi = Math.floor(x / cell),
        gj = Math.floor(z / cell);
      const u = x / cell - gi,
        v = z / cell - gj;
      const h00 = node(gi, gj),
        h10 = node(gi + 1, gj),
        h01 = node(gi, gj + 1),
        h11 = node(gi + 1, gj + 1);
      let y: number, dx: number, dz: number;
      if (u + v <= 1) {
        dx = (h10 - h00) / cell;
        dz = (h01 - h00) / cell;
        y = h00 + (h10 - h00) * u + (h01 - h00) * v;
      } else {
        dx = (h11 - h01) / cell;
        dz = (h11 - h10) / cell;
        y = h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);
      }
      return { ...below, y, normal: new V3(-dx, 1, -dz).normalize() };
    },
  };
}
