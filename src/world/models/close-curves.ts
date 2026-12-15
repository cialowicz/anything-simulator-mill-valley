import { MeshData, type Paint, type Vec3 } from '../lowpoly';

// Longitudinal sections (z, centre height, half width, half depth). Paint bands
// directly into the upper flanks so they disappear into the belly without a lip.
export function barrel(profile: number[][], n: number, coat: Paint, marking?: number) {
  const m = new MeshData();
  m.tube(profile.map(([z, y, w, h]) => Array.from({ length: n }, (_, i): Vec3 => {
    const a = i * 2 * Math.PI / n;
    return [w * Math.sin(a), y + h * Math.cos(a), z];
  })), (j, i) => {
    const height = Math.cos((i + 0.5) * 2 * Math.PI / n);
    return marking && j > 0 && j % 2 && j < profile.length - 1 && height > 0.22 + 0.29 * Math.sin(j * 2)
      ? marking : coat;
  });
  return m.smooth(48);
}

// Horizontal sections (y, centre z, x and z radii), including flat soles.
export function limb(profile: number[][], n: number, paint: Paint) {
  const m = new MeshData();
  m.tube(profile.map(([y, z, w, d]) => Array.from({ length: n }, (_, i): Vec3 => {
    const a = i * 2 * Math.PI / n;
    return [w * Math.sin(a), y, z + d * Math.cos(a)];
  })), paint);
  return m.smooth(48);
}
