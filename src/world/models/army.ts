// Army gear for people (specs/16-character.md#army-gear): the camouflage pattern, and the
// helmet and night vision goggles that go on the head.
import { MeshData, shade, type Vec3 } from '../lowpoly';
import type { PersonLook } from './types';
import { skullCover, type Body } from './body-shell';

/** Each pattern's four colors, from the one that covers most to the least. */
export const camoColors = {
  woodland: [0x56603a, 0x3a4a2c, 0x6e5a3a, 0x23271d],
  desert: [0xc2a878, 0xa98f63, 0x8a7350, 0xd8c69c],
  // Winter's (specs/48-seasons.md#clothes): white with grey and pale blue blotches.
  snow: [0xeceff2, 0xc4cad1, 0xb3c3d6, 0x939ca7],
} as const;
export type Camo = keyof typeof camoColors;

const olive = 0x56603a;
/** The longest edge of a camouflage patch's triangle, and the size of its blotches, m. */
const grain = 0.075,
  blotch = 0.09;

function lattice(x: number, y: number, z: number) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth noise in space, 0–1, so a pattern runs unbroken around a corner. */
function noise(x: number, y: number, z: number) {
  const ix = Math.floor(x),
    iy = Math.floor(y),
    iz = Math.floor(z);
  const ease = (t: number) => t * t * (3 - 2 * t);
  const fx = ease(x - ix),
    fy = ease(y - iy),
    fz = ease(z - iz);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const along = (dy: number, dz: number) => mix(lattice(ix, iy + dy, iz + dz), lattice(ix + 1, iy + dy, iz + dz), fx);
  return mix(mix(along(0, 0), along(1, 0), fy), mix(along(0, 1), along(1, 1), fy), fz);
}

/** The pattern's color at a point (by a small face's middle), the same as `camouflage` paints it. */
export function camoAt(camo: Camo, [x, y, z]: Vec3): number {
  const v = noise(x / blotch, y / blotch, z / blotch);
  const colors = camoColors[camo];
  return colors[v < 0.4 ? 1 : v < 0.55 ? 0 : v < 0.67 ? 2 : 3];
}

/** The mesh repainted in camouflage: each face cut into small triangles, each one flat color. */
export function camouflage(mesh: MeshData, camo: Camo): MeshData {
  const out = new MeshData();
  const p = mesh.positions;
  for (let i = 0; i < p.length; i += 9) {
    const [a, b, c] = [0, 3, 6].map((k): Vec3 => [p[i + k], p[i + k + 1], p[i + k + 2]]);
    const layer = 255 - mesh.colors[(i / 3) * 4 + 3];
    const edge = (u: Vec3, v: Vec3) => Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]);
    const n = Math.max(1, Math.min(8, Math.ceil(Math.max(edge(a, b), edge(b, c), edge(c, a)) / grain)));
    const at = (j: number, k: number): Vec3 => [0, 1, 2].map((d) => a[d] + ((b[d] - a[d]) * j + (c[d] - a[d]) * k) / n) as Vec3;
    const paint = (tri: Vec3[]) => {
      out.polygon(tri, camoAt(camo, [0, 1, 2].map((d) => (tri[0][d] + tri[1][d] + tri[2][d]) / 3) as Vec3), layer);
    };
    for (let j = 0; j < n; j++)
      for (let k = 0; k < n - j; k++) {
        paint([at(j, k), at(j + 1, k), at(j, k + 1)]);
        if (k < n - j - 1) paint([at(j + 1, k), at(j + 1, k + 1), at(j, k + 1)]);
      }
  }
  return out;
}

/** A cylinder squashed to the head's oval: radius `kx` side to side and `kz` front to back per meter of `radius`. */
function band(m: MeshData, y0: number, y1: number, r0: number, r1: number, kx: number, kz: number, color: number) {
  const ring = new MeshData().cylinder([0, y0, 0], [0, y1, 0], r0, r1, 10, color);
  m.append(ring, ([x, y, z]) => [x * kx, y, z * kz]);
}

/** The helmet (olive, or in camouflage) with its chin strap, and night vision goggles up or down. */
export function headGear(head: MeshData, look: PersonLook, b: Body) {
  const { s, cy, rx, ry, rz, hairCap } = b;
  const helmet = look.helmet === 'army' || look.helmet === 'crew';
  if (look.helmet === 'army') {
    // A shell over the skull and hair, down to the brow, over the tops of the ears and the back of the head, with a darker rim.
    const shell = new MeshData();
    const hem = { front: 0.74, side: 0.54, nape: 0.4 };
    const over = hairCap + 0.016 * s;
    skullCover(shell, b, over, { ...hem, peak: 0.008 * s }, olive);
    skullCover(shell, b, over + 0.005 * s, { ...hem, band: 0.05 }, shade(olive, -0.12));
    head.append(look.camo && look.camo !== 'none' ? camouflage(shell, look.camo) : shell);
    for (const side of [-1, 1]) head.box(side * rx * 1.0, cy - ry * 0.12, -rz * 0.22, 0.012 * s, ry * 1.1, 0.016 * s, 0x2a2b22);
    head.box(0, cy - ry * 0.92, -rz * 0.5, rx * 1.1, 0.016 * s, 0.022 * s, 0x2a2b22);
  }
  if (look.nvg !== 'goggles') return;
  const black = 0x17181a;
  const lens = look.nvgDown ? 0x8dff9e : 0x2f6a45;
  // Down over the eyes, or pushed up above the brows (in front of the helmet).
  const y = look.nvgDown ? cy + ry * 0.12 : cy + ry * 0.74;
  const back = -rz * (look.nvgDown ? 0.98 : helmet ? 1.2 : 0.98),
    front = back - 0.075 * s;
  for (const side of [-1, 1]) {
    const x = side * rx * 0.36;
    head.cylinder([x, y, back], [x, y, front], 0.026 * s, 0.028 * s, 8, black);
    head.cylinder([x, y, front], [x, y, front - 0.008 * s], 0.021 * s, 0.021 * s, 8, lens);
  }
  head.box(0, y + 0.012 * s, back - 0.025 * s, rx * 0.9, 0.022 * s, 0.035 * s, black);
  // The mount: on the helmet's front, or a strap around the head.
  if (helmet) head.box(0, cy + ry * 0.62, -rz * 1.22, rx * 0.4, ry * 0.2, rz * 0.16, black);
  else band(head, cy + ry * 0.4, cy + ry * 0.5, 1, 1, rx * 1.13, rz * 1.17, black);
}
