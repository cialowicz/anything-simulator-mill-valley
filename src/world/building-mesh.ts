// Low-poly buildings extruded from their OpenStreetMap footprints: gradient walls, a band of
// windows per floor, hip roofs on rectangular houses, pyramid roofs on small convex ones and
// flat roofs on everything else.
import { MeshData, mix, type Color, type Vec3 } from './lowpoly';
import type { Building, Point } from './map';
import { signedArea, triangulate } from './triangulate';
import { hash } from './trees';
import { litWindow } from '../gameplay/sky';

const houseWalls = [0xd9c3a0, 0xe9e1cf, 0xa9bfae, 0xd6b27c, 0xb8876a, 0xf0ead9, 0x9fb1c4, 0xcf8f6f, 0xc5b48f, 0x8faa8a];
const commercialWalls = [0xeadfca, 0xd8b896, 0xcfd6d2, 0xe4c7a5, 0xbfc9c4];
const roofColors = [0x5b5550, 0x6e4f43, 0x50605a, 0x7b6a5a, 0x8c513f, 0x4e5866];
const flatRoof = 0x8c8a85;
const glass: Color = 0x35505d;

/** Adds a face, flipping it if needed so its normal points the way `toward` says. */
export function facing(mesh: MeshData, points: Vec3[], colors: Color | Color[], toward: Vec3) {
  let nx = 0,
    ny = 0,
    nz = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i],
      b = points[(i + 1) % points.length];
    nx += (a[1] - b[1]) * (a[2] + b[2]);
    ny += (a[2] - b[2]) * (a[0] + b[0]);
    nz += (a[0] - b[0]) * (a[1] + b[1]);
  }
  if (nx * toward[0] + ny * toward[1] + nz * toward[2] < 0) {
    points = points.slice().reverse();
    if (Array.isArray(colors)) colors = colors.slice().reverse();
  }
  mesh.polygon(points, colors);
}

function isConvex(ring: Point[]) {
  let sign = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      b = ring[(i + 1) % ring.length],
      c = ring[(i + 2) % ring.length];
    const cross = (b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x);
    if (Math.abs(cross) < 1e-6) continue;
    if (sign && Math.sign(cross) !== sign) return false;
    sign = Math.sign(cross);
  }
  return true;
}

/**
 * Adds a building's walls, windows and roof. Windows that light up at night go into `lit`
 * when given, so they can glow with their own material.
 */
export function addBuilding(mesh: MeshData, b: Building, seed: number, lit?: MeshData) {
  const ring = b.ring;
  const orientation = Math.sign(signedArea(ring)) || 1;
  const house = b.type === 'house' || b.type === 'shed' || b.type === 'garage' || b.type === 'houseboat';
  const palette = house ? houseWalls : commercialWalls;
  const wall = palette[Math.floor(hash(seed, 1, 11) * palette.length)];
  const roof = roofColors[Math.floor(hash(seed, 2, 11) * roofColors.length)];
  const bottom = b.base,
    top = b.top;
  const wallBottom = mix(wall, 0x5c5650, 0.35),
    wallTop = mix(wall, 0xffffff, 0.12);
  let windows = 0;
  const floors = Math.max(1, Math.round((b.height - (house ? 1.5 : 0.5)) / 3.1));
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      c = ring[(i + 1) % ring.length];
    const dx = c.x - a.x,
      dz = c.z - a.z;
    const length = Math.hypot(dx, dz);
    if (length < 0.05) continue;
    // Outward is to the right of travel for positive-area rings.
    const out: Vec3 = [(orientation * dz) / length, 0, (-orientation * dx) / length];
    const colorAt = (y: number) => mix(wallBottom, wallTop, Math.min(1, Math.max(0, (y - bottom) / (top - bottom || 1))));
    facing(
      mesh,
      [
        [a.x, bottom, a.z],
        [c.x, bottom, c.z],
        [c.x, top, c.z],
        [a.x, top, a.z],
      ],
      [colorAt(bottom), colorAt(bottom), colorAt(top), colorAt(top)],
      out,
    );
    // A row of windows on each floor of longer walls.
    const count = Math.floor(length / (house ? 4.6 : 3.6));
    if (count < 1 || windows >= 12) continue;
    const ground = top - b.height;
    for (let f = 0; f < floors && windows < 12; f++) {
      const y0 = ground + 1.0 + f * 3.1;
      const h = house ? 1.15 : f === 0 && b.type === 'commercial' ? 2 : 1.4;
      if (y0 + h > top - 0.3) break;
      const width = house ? 1.0 : f === 0 && b.type === 'commercial' ? Math.min(2.6, (length / count) * 0.8) : 1.3;
      for (let k = 0; k < count && windows < 12; k++) {
        const t = (k + 0.5) / count;
        const cx = a.x + dx * t + out[0] * 0.04,
          cz = a.z + dz * t + out[2] * 0.04;
        const ux = (dx / length) * (width / 2),
          uz = (dz / length) * (width / 2);
        facing(
          lit && litWindow(seed, windows) ? lit : mesh,
          [
            [cx - ux, y0, cz - uz],
            [cx + ux, y0, cz + uz],
            [cx + ux, y0 + h, cz + uz],
            [cx - ux, y0 + h, cz - uz],
          ],
          [glass, glass, mix(glass, 0x9cc3d2, 0.55), mix(glass, 0x9cc3d2, 0.55)],
          out,
        );
        windows++;
      }
    }
  }
  addRoof(mesh, b, house ? roof : flatRoof, house);
}

function addRoof(mesh: MeshData, b: Building, color: Color, house: boolean) {
  const ring = b.ring;
  const top = b.top;
  const up: Vec3 = [0, 1, 0];
  const area = Math.abs(signedArea(ring)) / 2;
  const cx = ring.reduce((s, p) => s + p.x, 0) / ring.length;
  const cz = ring.reduce((s, p) => s + p.z, 0) / ring.length;
  const eave = mix(color, 0x000000, 0.18),
    ridge = mix(color, 0xffffff, 0.12);
  if (house && ring.length === 4 && area < 450) {
    // Hip roof with the ridge along the long axis.
    const [p0, p1, p2, p3] = ring;
    const l01 = Math.hypot(p1.x - p0.x, p1.z - p0.z),
      l12 = Math.hypot(p2.x - p1.x, p2.z - p1.z);
    const [la, lb, sa, sb] = l01 >= l12 ? [p0, p1, p1, p2] : [p1, p2, p2, p3];
    const long = Math.max(l01, l12),
      short = Math.min(l01, l12);
    const ux = (lb.x - la.x) / long,
      uz = (lb.z - la.z) / long;
    void sa;
    void sb;
    const half = Math.max(0, long / 2 - short / 2);
    const rise = Math.min(4, short * 0.38);
    const r0: Vec3 = [cx - ux * half, top + rise, cz - uz * half];
    const r1: Vec3 = [cx + ux * half, top + rise, cz + uz * half];
    for (let i = 0; i < 4; i++) {
      const a = ring[i],
        c = ring[(i + 1) % 4];
      const ea: Vec3 = [a.x, top, a.z],
        ec: Vec3 = [c.x, top, c.z];
      // Pick the ridge end nearest each eave corner.
      const near = (p: Point) =>
        Math.hypot(p.x - r0[0], p.z - r0[2]) <= Math.hypot(p.x - r1[0], p.z - r1[2]) ? r0 : r1;
      const ra = near(a),
        rc = near(c);
      const out: Vec3 = [(a.x + c.x) / 2 - cx, 0.5, (a.z + c.z) / 2 - cz];
      if (ra === rc) facing(mesh, [ea, ec, ra], [eave, eave, ridge], out);
      else facing(mesh, [ea, ec, rc, ra], [eave, eave, ridge, ridge], out);
    }
    return;
  }
  if (house && ring.length <= 8 && area < 300 && isConvex(ring)) {
    const apex: Vec3 = [cx, top + Math.min(3.5, Math.sqrt(area) * 0.3), cz];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        c = ring[(i + 1) % ring.length];
      facing(mesh, [[a.x, top, a.z], [c.x, top, c.z], apex], [eave, eave, ridge], [(a.x + c.x) / 2 - cx, 0.5, (a.z + c.z) / 2 - cz]);
    }
    return;
  }
  for (const [i, j, k] of triangulate(ring)) {
    const pts: Vec3[] = [ring[i], ring[j], ring[k]].map((p) => [p.x, top, p.z]);
    facing(mesh, pts, color, up);
  }
}
