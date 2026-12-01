// Winter's decorations downtown (specs/48-seasons.md#decorations): a wreath on every streetlight
// and garlands along the shopfronts in Mill Valley's and Tiburon's downtowns. Where they go is
// worked out from the map; the festive renderer draws them in winter only.
import { signedArea } from './triangulate';
import { MeshData } from './lowpoly';
import type { MillValley, Point } from './map';

export const decorRules = {
  towns: [
    { name: 'Mill Valley', at: { x: 0, z: 0 } as Point, radius: 450 },
    { name: 'Tiburon', at: { x: 7900, z: 3500 } as Point, radius: 450 },
  ],
  /** A wreath hangs this high on its streetlight (m). */
  wreathAt: 3.6,
  /** Garlands: on shopfronts at least this long (m), this far below the eaves (and at most this high above the ground), facing a street within `street` m. */
  shortest: 4,
  below: 0.4,
  highest: 4.2,
  street: 25,
  /** A bow every this many m along a garland, and a warm bulb every `bulb` m. */
  bow: 2.4,
  bulb: 0.8,
  warm: 0xffd98a,
};

const inTown = (p: Point) => decorRules.towns.some((t) => Math.hypot(p.x - t.at.x, p.z - t.at.z) <= t.radius);

/** The streetlights downtown that carry a wreath. */
export function wreathSpots<T extends Point & { yaw: number }>(lights: readonly T[]): T[] {
  return lights.filter(inTown);
}

export interface GarlandSpan {
  building: number;
  a: Point;
  b: Point;
  /** Height of the garland's hooks. */
  y: number;
  /** Outward from the wall (a unit vector). */
  out: Point;
}

/** Each commercial building downtown: a garland along its wall that faces the nearest street, with open ground in front. */
export function garlandSpans(world: Pick<MillValley, 'buildings' | 'streetNear' | 'buildingNear'>): GarlandSpan[] {
  const r = decorRules;
  const spans: GarlandSpan[] = [];
  world.buildings.forEach((b, i) => {
    if (b.type !== 'commercial') return;
    const c = { x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2 };
    if (!inTown(c)) return;
    const street = world.streetNear(c.x, c.z, r.street + Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / 2);
    if (!street) return;
    const orientation = Math.sign(signedArea(b.ring)) || 1;
    let best: GarlandSpan | null = null,
      bestD = Infinity;
    for (let k = 0; k < b.ring.length; k++) {
      const a = b.ring[k],
        e = b.ring[(k + 1) % b.ring.length];
      const dx = e.x - a.x,
        dz = e.z - a.z;
      const length = Math.hypot(dx, dz);
      if (length < r.shortest) continue;
      const out = { x: (orientation * dz) / length, z: (-orientation * dx) / length };
      const mid = { x: (a.x + e.x) / 2, z: (a.z + e.z) / 2 };
      // Facing the street: the street lies out in front of this wall.
      const toward = (street.x - mid.x) * out.x + (street.z - mid.z) * out.z;
      if (toward <= 0) continue;
      // Open in front: not a wall against the next building.
      if (world.buildingNear(mid.x + out.x * 4, mid.z + out.z * 4, 0)) continue;
      const d = Math.hypot(street.x - mid.x, street.z - mid.z);
      if (d < bestD) {
        bestD = d;
        best = { building: i, a, b: e, y: Math.min(b.top - r.below, b.base + r.highest), out };
      }
    }
    if (best && best.y > b.base + 2) spans.push(best);
  });
  return spans;
}

/** A wreath on a streetlight: a ring of green with a red bow, 0.6 m across, facing the street (−z). */
export function wreathModel(): MeshData {
  const m = new MeshData();
  const n = 10;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    m.box(Math.cos(a) * 0.26, Math.sin(a) * 0.26, -0.2, 0.17, 0.17, 0.1, k % 2 ? 0x1f5a2e : 0x2a6d3a);
  }
  // The bow at the bottom, and its tails.
  m.box(0, -0.27, -0.27, 0.22, 0.1, 0.05, 0xc8362e);
  m.box(-0.05, -0.38, -0.27, 0.05, 0.14, 0.03, 0xc8362e);
  m.box(0.05, -0.38, -0.27, 0.05, 0.14, 0.03, 0xc8362e);
  return m;
}

/** The garlands as one mesh: sagging green swags between hooks with red bows; their warm bulbs as another, and where each bulb is. */
export function garlandMeshes(spans: readonly GarlandSpan[], ground: (x: number, z: number) => number) {
  const r = decorRules;
  const green = new MeshData(),
    bulbs = new MeshData();
  const lights: { x: number; y: number; z: number }[] = [];
  for (const s of spans) {
    const dx = s.b.x - s.a.x,
      dz = s.b.z - s.a.z;
    const length = Math.hypot(dx, dz);
    const hooks = Math.max(1, Math.round(length / r.bow));
    const off = 0.25;
    const y0 = Math.min(s.y, ground((s.a.x + s.b.x) / 2, (s.a.z + s.b.z) / 2) + r.highest);
    const at = (t: number) => {
      // A swag between hooks: sagging 0.35 m at the middle of each.
      const u = (t * hooks) % 1;
      return { x: s.a.x + dx * t + s.out.x * off, y: y0 - 0.35 * Math.sin(Math.PI * u), z: s.a.z + dz * t + s.out.z * off };
    };
    const steps = Math.max(4, Math.round(length / 0.35));
    for (let k = 0; k < steps; k++) {
      const p = at((k + 0.5) / steps);
      green.box(p.x, p.y, p.z, 0.32, 0.18, 0.32, k % 2 ? 0x1f5a2e : 0x2a6d3a);
    }
    for (let h = 0; h <= hooks; h++) {
      const p = at(h / hooks - (h === hooks ? 1e-6 : 0));
      green.box(p.x + s.out.x * 0.1, p.y + 0.02, p.z + s.out.z * 0.1, 0.24, 0.16, 0.24, 0xc8362e);
    }
    const count = Math.max(2, Math.round(length / r.bulb));
    for (let k = 0; k < count; k++) {
      const p = at((k + 0.5) / count);
      const b = { x: p.x + s.out.x * 0.16, y: p.y - 0.06, z: p.z + s.out.z * 0.16 };
      bulbs.box(b.x, b.y, b.z, 0.09, 0.09, 0.09, r.warm);
      lights.push(b);
    }
  }
  return { green, bulbs, lights };
}
