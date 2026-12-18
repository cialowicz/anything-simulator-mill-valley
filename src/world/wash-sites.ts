// The center of each tunnel, projected with scripts/map-area.mjs (spec 77).
export interface WashSite { name: string; x: number; z: number; yaw: number }
type Point = { x: number; z: number };
export const carWashes: WashSite[] = [
  { name: 'Shineology', x: 2804.3468, z: 1835.3339, yaw: -1.25 },
  { name: 'Mill Valley Car Wash', x: 1899.7527, z: 578.3584, yaw: 0.45 },
];

// Meters from the tunnel center, with positive distances toward the exit.
export const washLane = { stopLine: -10, beltHalfWidth: 1.5, sideBrushes: -1.85 } as const;

export function washPoint(s: WashSite, along: number, right = 0) {
  const sin = Math.sin(s.yaw), cos = Math.cos(s.yaw);
  return { x: s.x - sin * along + cos * right, z: s.z - cos * along - sin * right };
}

export function washLocal(s: WashSite, p: Point) {
  const x = p.x - s.x, z = p.z - s.z, sin = Math.sin(s.yaw), cos = Math.cos(s.yaw);
  return { along: -sin * x - cos * z, right: cos * x - sin * z };
}

export function washMargin(x: number, z: number) {
  for (const site of carWashes) {
    if (Math.abs(x - site.x) > 30 || Math.abs(z - site.z) > 30) continue;
    const { along, right } = washLocal(site, { x, z });
    return Math.min(18 - Math.abs(along), 4 - Math.abs(right));
  }
  return -Infinity;
}

export const onWashLot = (x: number, z: number, margin = 0) => washMargin(x, z) >= -margin;

/** The slab sits just above the adjacent service roads, with a short beveled edge. */
export const washLift = 0.16;
