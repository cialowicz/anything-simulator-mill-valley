import { cloudProfile, type Cloud } from '../gameplay/cloud-shadows';
import { MeshData } from './lowpoly';

/** Build once at the shadow anchors. The shader still moves and tints the whole bank together. */
export function cloudMesh(layout: readonly Cloud[]) {
  const mesh = new MeshData();
  for (const [index, { x, y, z, size, appear, flat }] of layout.entries()) {
    const { rise, offset } = cloudProfile(index, !!flat);
    const from = mesh.colors.length;
    const direction = index * 2.4;
    const dx = Math.cos(direction), dz = Math.sin(direction);
    // Stretch the base under the rising side. A cool floor, warm shoulder and
    // smaller trailing wisp break up the repeated three equally lit lobes.
    const base = flat ? { bottom: 0xa7b5c5, top: 0xe1e9ec } : { bottom: 0xa3b8cd, top: 0xe6eff5 };
    const rim = flat ? { bottom: 0xbac7d1, top: 0xf2f4f5 } : { bottom: 0xc0d2e2, top: 0xfffdf5 };
    const lobe = (along: number, across: number, h: number, width: number, height: number, depth: number, light: boolean, sides: number) =>
      mesh.blob(x + size * (along * dx - across * dz), y + h * size, z + size * (along * dz + across * dx),
        size * width, size * height, size * depth, light ? rim : base, sides);
    lobe(0, 0, 0, 1 + offset * 0.32, flat ? rise : 0.19, flat ? 0.81 : 0.65, false, 6);
    lobe(0.27 + offset * 0.5, offset, flat ? 0.065 : rise - 0.12, 0.55, flat ? 0.15 : rise, 0.51, true, 6);
    lobe(-0.39, -offset, flat ? 0.045 : 0.09, 0.5, flat ? 0.14 : 0.24 - offset * 0.28, 0.44, true, 5);
    lobe(-0.71, 0.11, 0.01, 0.36, flat ? 0.085 : 0.135, 0.31, false, 4);
    const alpha = Math.round(255 * (1 - Math.min(0.99, appear)));
    for (let i = from + 3; i < mesh.colors.length; i += 4) mesh.colors[i] = alpha;
  }
  return mesh;
}
