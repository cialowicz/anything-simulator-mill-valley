import { cloudProfile, type Cloud } from '../gameplay/cloud-shadows';
import { MeshData, mix, type Vec3 } from './lowpoly';

/**
 * Build once at the shadow anchors. `rounds` holds each corner's lobe as a round shape, its middle
 * and radii, which the soft clouds fade by (specs/35-graphics.md#soft-smoke-spray-and-clouds).
 * The shader still moves and tints the whole bank together.
 */
export function cloudMesh(layout: readonly Cloud[]) {
  const mesh = new MeshData();
  const rounds: number[] = [];
  for (const [index, { x, y, z, size, appear, flat }] of layout.entries()) {
    const { rise, offset } = cloudProfile(index, !!flat);
    const from = mesh.colors.length;
    const direction = index * 2.4;
    const dx = Math.cos(direction), dz = Math.sin(direction);
    // Stretch the base under the rising side. A cool floor, warm shoulder and
    // smaller trailing wisp break up the repeated three equally lit lobes.
    const base = flat ? { bottom: 0xa7b5c5, top: 0xe1e9ec } : { bottom: 0xa3b8cd, top: 0xe6eff5 };
    const rim = flat ? { bottom: 0xbac7d1, top: 0xf2f4f5 } : { bottom: 0xc0d2e2, top: 0xfffdf5 };
    const lobe = (along: number, across: number, h: number, width: number, height: number, depth: number, light: boolean, sides: number) => {
      const round = [x + size * (along * dx - across * dz), y + h * size, z + size * (along * dz + across * dx), size * width, size * height, size * depth] as const;
      const blob = new MeshData().blob(...round, light ? rim : base, sides, true).smooth(180);
      for (let v = 0; v < blob.vertexCount; v++) rounds.push(...round);
      mesh.append(blob);
    };
    lobe(0, 0, 0, 1 + offset * 0.32, flat ? rise : 0.19, flat ? 0.81 : 0.65, false, 6);
    lobe(0.27 + offset * 0.5, offset, flat ? 0.065 : rise - 0.12, 0.55, flat ? 0.15 : rise, 0.51, true, 6);
    lobe(-0.39, -offset, flat ? 0.045 : 0.09, 0.5, flat ? 0.14 : 0.24 - offset * 0.28, 0.44, true, 5);
    lobe(-0.71, 0.11, 0.01, 0.36, flat ? 0.085 : 0.135, 0.31, false, 4);
    const alpha = Math.round(255 * (1 - Math.min(0.99, appear)));
    for (let i = from + 3; i < mesh.colors.length; i += 4) mesh.colors[i] = alpha;
  }
  return Object.assign(mesh, { rounds });
}

/** Preserve the horizon gradient and close the top with a fan. Offsetting
 * every ring by −0.12 radians used to leave the same angle open overhead. */
export function skyDome(radius: number, segments: number) {
  const mesh = new MeshData();
  const rings = 9;
  const color = (k: number) => mix(0xd4e6ea, 0x4f8fcf, Math.pow(k / rings, 0.7));
  const point = (k: number, j: number): Vec3 => {
    const el = (k / rings) * Math.PI / 2 - 0.12;
    const az = (j / segments) * Math.PI * 2;
    return [Math.cos(el) * Math.cos(az) * radius, Math.sin(el) * radius, Math.cos(el) * Math.sin(az) * radius];
  };
  for (let i = 0; i < rings; i++) {
    const lower = color(i), upper = color(i + 1);
    for (let j = 0; j < segments; j++) {
      const a = point(i, j), b = point(i, j + 1);
      if (i === rings - 1) mesh.polygon([a, [0, radius, 0], b], [lower, upper, lower]);
      else mesh.polygon([a, point(i + 1, j), point(i + 1, j + 1), b], [lower, upper, upper, lower]);
    }
  }
  return mesh;
}
