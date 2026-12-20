import type { Point } from './map';

// Endpoints in the order of each existing commercial building's ground-floor wall.
// The outward normal points toward the sidewalk, where Go leaves the player.
function storefront(name: string, neighborhood: string, ax: number, az: number, bx: number, bz: number) {
  const yaw = Math.atan2(bz - az, ax - bx);
  const shop = { name, x: (ax + bx) / 2, z: (az + bz) / 2 };
  return {
    kind: 'pet' as const,
    name,
    neighborhood,
    a: { x: ax, z: az },
    b: { x: bx, z: bz },
    shop,
    yaw,
    x: shop.x + 2.6 * Math.sin(yaw),
    z: shop.z + 2.6 * Math.cos(yaw),
  };
}

export const petShops = [
  storefront('Depot Pets', 'Downtown Mill Valley', 57.7, 38.4, 40.9, 44.1),
  storefront('Tam Valley Pets', 'Tam Valley', 430.4, 2920.3, 428.5, 2903.2),
  storefront('Strawberry Pets', 'Strawberry', 3315.4, 1118.4, 3307.1, 1101.1),
  storefront('Larkspur Pets', 'Larkspur', 1140.8, -3058.6, 1149.7, -3057.1),
];

export function petWall(a: Point, b: Point) {
  return petShops.some((s) => s.a.x === a.x && s.a.z === a.z && s.b.x === b.x && s.b.z === b.z);
}
