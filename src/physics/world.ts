// What the physics needs to know about the world. The game backs this with the Mill Valley
// terrain, bridge decks and buildings. Tests back it with small synthetic worlds.
import { V3 } from './math';

export type Surface = 'pavement' | 'dirt' | 'grass' | 'sand' | 'mud' | 'water';

export const grip: Record<Surface, number> = {
  pavement: 1,
  dirt: 0.72,
  grass: 0.6,
  sand: 0.5,
  mud: 0.45,
  water: 0.3,
};

/** Extra resistance per surface, as a fraction of weight (rolling drag). */
export const rollingDrag: Record<Surface, number> = {
  pavement: 0.012,
  dirt: 0.03,
  grass: 0.05,
  sand: 0.12,
  mud: 0.08,
  water: 0.25,
};

export interface GroundHit {
  y: number;
  normal: V3;
  surface: Surface;
}

export interface Contact {
  /** Unit push-out direction in the x/z plane. */
  nx: number;
  nz: number;
  depth: number;
}

export interface PhysicsWorld {
  /** The highest walkable surface at (x, z) no higher than `fromY` + 0.5 m (terrain or a deck). */
  ground(x: number, z: number, fromY: number): GroundHit;
  /** Push-out for a vertical cylinder against buildings, or null when clear. */
  solid(x: number, z: number, radius: number, y0: number, y1: number): Contact | null;
  readonly waterLevel: number;
}

export interface FlatWorldOptions {
  /** Rise per meter toward -z (uphill to the north). 0.25 is a 25% grade. */
  slope?: number;
  surface?: Surface | ((x: number, z: number) => Surface);
  /** Axis-aligned solid boxes: [minX, minZ, maxX, maxZ, height]. */
  boxes?: [number, number, number, number, number][];
  /** Ground height override, for tests that need water or bumps. */
  height?: (x: number, z: number) => number;
  waterLevel?: number;
  /** Extra round obstacles, like the map's tree trunks and street furniture. */
  obstacles?: (x: number, z: number, radius: number) => { x: number; z: number; radius: number; height: number }[];
}

/** A simple plane world for unit tests. */
export function flatWorld(options: FlatWorldOptions = {}): PhysicsWorld {
  const slope = options.slope ?? 0;
  const height = options.height ?? ((_x: number, z: number) => -z * slope);
  const normal = new V3(0, 1, slope).normalize();
  const surface = options.surface ?? 'pavement';
  return {
    waterLevel: options.waterLevel ?? -1000,
    ground(x, z) {
      const y = height(x, z);
      const n = options.height
        ? new V3(height(x - 0.5, z) - height(x + 0.5, z), 1, height(x, z - 0.5) - height(x, z + 0.5)).normalize()
        : normal;
      return { y, normal: n, surface: typeof surface === 'function' ? surface(x, z) : surface };
    },
    solid(x, z, radius, y0) {
      for (const [x0, z0, x1, z1, h] of options.boxes ?? []) {
        if (y0 > h) continue;
        const cx = Math.max(x0, Math.min(x1, x)),
          cz = Math.max(z0, Math.min(z1, z));
        const dx = x - cx,
          dz = z - cz;
        const d = Math.hypot(dx, dz);
        if (d >= radius) continue;
        if (d > 1e-9) return { nx: dx / d, nz: dz / d, depth: radius - d };
        // Center inside the box: push out the nearest side.
        const out = [x - x0, x1 - x, z - z0, z1 - z];
        const i = out.indexOf(Math.min(...out));
        const n = [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ][i];
        return { nx: n[0], nz: n[1], depth: out[i] + radius };
      }
      for (const o of options.obstacles?.(x, z, radius) ?? []) {
        if (y0 >= o.height) continue;
        const dx = x - o.x,
          dz = z - o.z;
        const d = Math.hypot(dx, dz);
        if (d < radius + o.radius) return d > 1e-6 ? { nx: dx / d, nz: dz / d, depth: radius + o.radius - d } : { nx: 1, nz: 0, depth: radius + o.radius };
      }
      return null;
    },
  };
}
