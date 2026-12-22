// Low-poly buildings extruded from their OpenStreetMap footprints: gradient walls, a band of
// windows per floor, hip roofs on rectangular houses, pyramid roofs on small convex ones and
// flat roofs on everything else.
import { petWall } from './pet-sites';
import { MeshData, decalLayer, mix, type Color, type Vec3 } from './lowpoly';
import type { Building, Point } from './map';
import { signedArea, triangulate } from './triangulate';
import { hash } from './trees';
import { litWindow } from '../gameplay/sky';
import { bedtime, hasPorchLight } from '../gameplay/night-lights';
import { displayOffset, displayPane, type LitWindows } from './lit-windows';

const houseWalls = [0xd9c3a0, 0xe9e1cf, 0xa9bfae, 0xd6b27c, 0xb8876a, 0xf0ead9, 0x9fb1c4, 0xcf8f6f, 0xc5b48f, 0x8faa8a];
const commercialWalls = [0xeadfca, 0xd8b896, 0xcfd6d2, 0xe4c7a5, 0xbfc9c4];
const roofColors = [0x5b5550, 0x6e4f43, 0x50605a, 0x7b6a5a, 0x8c513f, 0x4e5866];
const flatRoof = 0x8c8a85;
const glass: Color = 0x35505d;

/**
 * Adds a face, flipping it if needed so its normal points the way `toward` says, at depth
 * `layer` (see `MeshData.polygon`).
 */
export function facing(mesh: MeshData, points: Vec3[], colors: Color | Color[], toward: Vec3, layer = 0) {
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
  mesh.polygon(points, colors, layer);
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
export function addBuilding(mesh: MeshData, b: Building, seed: number, lit?: LitWindows, spill?: LitWindows) {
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
    const display = b.type === 'commercial' && petWall(a, c);
    for (let f = display ? 1 : 0; f < floors && windows < 12; f++) {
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
        const draw = (target: MeshData) =>
          facing(
          target,
          [
            [cx - ux, y0, cz - uz],
            [cx + ux, y0, cz + uz],
            [cx + ux, y0 + h, cz + uz],
            [cx - ux, y0 + h, cz - uz],
          ],
          [glass, glass, mix(glass, 0x9cc3d2, 0.55), mix(glass, 0x9cc3d2, 0.55)],
          out,
          decalLayer(0.04),
        );
        if (lit && litWindow(seed, windows)) {
          const level = bedtime(seed, windows);
          lit.add(level, draw);
          spill?.add(level, (m) => windowGlow(m, cx - ux, cz - uz, cx + ux, cz + uz, y0, y0 + h, out, ground));
        } else draw(mesh);
        windows++;
      }
    }
  }
  // A roof measured by LiDAR wins over the guess by type.
  const pitched = b.roof ? b.roof !== 'flat' : house;
  addRoof(mesh, b, pitched ? roof : flatRoof, pitched);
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
    const rise = b.rise ?? Math.min(4, short * 0.38);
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
    const apex: Vec3 = [cx, top + (b.rise ?? Math.min(3.5, Math.sqrt(area) * 0.3)), cz];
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

// ---------------------------------------------------------------------------------------------
// Detailed buildings, for close up.

/** A roof rectangle: center, unit axis along its length, and its size (length ≥ width). */
export interface RoofRect {
  cx: number;
  cz: number;
  ux: number;
  uz: number;
  length: number;
  width: number;
}

/**
 * Splits a footprint made of right angles (a box, L, T or U) into up to four overlapping
 * rectangles, each the full length of its wing, for crossing pitched roofs. Returns none for
 * footprints that aren't right-angled or need more than four.
 */
export function roofRectangles(ring: Point[]): RoofRect[] {
  // The footprint's main direction, from its edges weighted by length (angles mod 90°).
  let C = 0,
    S = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      b = ring[(i + 1) % ring.length];
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    const phi = Math.atan2(b.z - a.z, b.x - a.x);
    C += l * Math.cos(4 * phi);
    S += l * Math.sin(4 * phi);
  }
  const theta = Math.atan2(S, C) / 4;
  const c = Math.cos(theta),
    s = Math.sin(theta);
  const local = ring.map((p) => ({ u: p.x * c + p.z * s, v: -p.x * s + p.z * c }));
  for (let i = 0; i < local.length; i++) {
    const a = local[i],
      b = local[(i + 1) % local.length];
    const du = Math.abs(b.u - a.u),
      dv = Math.abs(b.v - a.v);
    const l = Math.hypot(du, dv);
    if (l > 0.3 && Math.min(du, dv) / l > 0.2) return [];
  }
  // Snap the corners onto shared lines so the walls are exactly square.
  const lines = (values: number[]) => {
    const sorted = [...values].sort((a, b) => a - b);
    const groups: number[][] = [];
    for (const v of sorted) {
      const g = groups[groups.length - 1];
      if (g && v - g[g.length - 1] < 0.4) g.push(v);
      else groups.push([v]);
    }
    return groups.map((g) => g.reduce((t, v) => t + v, 0) / g.length);
  };
  const us = lines(local.map((p) => p.u)),
    vs = lines(local.map((p) => p.v));
  if (us.length < 2 || vs.length < 2 || us.length > 8 || vs.length > 8) return [];
  const snap = (x: number, list: number[]) => list.reduce((best, v) => (Math.abs(v - x) < Math.abs(best - x) ? v : best), list[0]);
  const square = local.map((p) => ({ u: snap(p.u, us), v: snap(p.v, vs) }));
  const inside = (u: number, v: number) => {
    let hit = false;
    for (let i = 0, j = square.length - 1; i < square.length; j = i++) {
      const a = square[i],
        b = square[j];
      if (a.v > v !== b.v > v && u < ((b.u - a.u) * (v - a.v)) / (b.v - a.v) + a.u) hit = !hit;
    }
    return hit;
  };
  const nu = us.length - 1,
    nv = vs.length - 1;
  const cell: boolean[] = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) cell.push(inside((us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2));
  const covered = cell.map(() => false);
  const full = (i0: number, i1: number, j0: number, j1: number) => {
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (!cell[j * nu + i]) return false;
    return true;
  };
  // Grows the biggest rectangle of inside cells through (i, j), one axis first.
  const grow = (i: number, j: number, uFirst: boolean) => {
    let i0 = i,
      i1 = i,
      j0 = j,
      j1 = j;
    const growU = () => {
      while (i0 > 0 && full(i0 - 1, i0 - 1, j0, j1)) i0--;
      while (i1 < nu - 1 && full(i1 + 1, i1 + 1, j0, j1)) i1++;
    };
    const growV = () => {
      while (j0 > 0 && full(i0, i1, j0 - 1, j0 - 1)) j0--;
      while (j1 < nv - 1 && full(i0, i1, j1 + 1, j1 + 1)) j1++;
    };
    if (uFirst) (growU(), growV());
    else (growV(), growU());
    return { i0, i1, j0, j1, area: (us[i1 + 1] - us[i0]) * (vs[j1 + 1] - vs[j0]) };
  };
  const rects: RoofRect[] = [];
  for (let k = 0; k < cell.length; k++) {
    if (!cell[k] || covered[k]) continue;
    if (rects.length === 4) return [];
    const i = k % nu,
      j = Math.floor(k / nu);
    const a = grow(i, j, true),
      b = grow(i, j, false);
    const r = b.area > a.area + 1e-6 ? b : a;
    for (let jj = r.j0; jj <= r.j1; jj++) for (let ii = r.i0; ii <= r.i1; ii++) covered[jj * nu + ii] = true;
    const u0 = us[r.i0],
      u1 = us[r.i1 + 1],
      v0 = vs[r.j0],
      v1 = vs[r.j1 + 1];
    const mu = (u0 + u1) / 2,
      mv = (v0 + v1) / 2;
    const du = u1 - u0,
      dv = v1 - v0;
    const along = du >= dv;
    rects.push({
      cx: mu * c - mv * s,
      cz: mu * s + mv * c,
      ux: along ? c : -s,
      uz: along ? s : c,
      length: Math.max(du, dv),
      width: Math.min(du, dv),
    });
  }
  return rects;
}

const trimColor: Color = 0xf1ede2;
const doorColors = [0x7a2e26, 0x2f4a5e, 0x3d5a3c, 0x5c4033, 0xe8e2d0, 0x1f2a30];
const shutterColors = [0x2f4a5e, 0x3d5a3c, 0x5a2f2a, 0x2a2a2a];
const awningColors = [0x2e6e4e, 0xb0302c, 0x2b4f86, 0x6b3a6b, 0xc98a2e, 0x1f3d3a];
const chimneyColors = [0x8a4a3a, 0x8f8a80, 0x9b5b45];

/** A box turned to an axis (ux, uz), standing from y0 to y1, without a bottom (or a side facing `hide`). */
function turnedBox(
  mesh: MeshData,
  cx: number,
  cz: number,
  ux: number,
  uz: number,
  length: number,
  width: number,
  y0: number,
  y1: number,
  color: Color,
  hide?: Vec3,
) {
  const px = -uz,
    pz = ux;
  const hl = length / 2,
    hw = width / 2;
  const corner = (a: number, b: number, y: number): Vec3 => [cx + ux * a * hl + px * b * hw, y, cz + uz * a * hl + pz * b * hw];
  const sides: [number, number, number, number][] = [
    [1, -1, 1, 1],
    [1, 1, -1, 1],
    [-1, 1, -1, -1],
    [-1, -1, 1, -1],
  ];
  for (const [a0, b0, a1, b1] of sides) {
    const mx = (a0 + a1) / 2,
      mb = (b0 + b1) / 2;
    const nx = ux * mx + px * mb,
      nz = uz * mx + pz * mb;
    if (hide && nx * hide[0] + nz * hide[2] > 0.9) continue;
    facing(mesh, [corner(a0, b0, y0), corner(a1, b1, y0), corner(a1, b1, y1), corner(a0, b0, y1)], [shade(color, -0.08), shade(color, -0.08), color, color], [
      ux * mx + px * mb,
      0,
      uz * mx + pz * mb,
    ]);
  }
  facing(mesh, [corner(-1, -1, y1), corner(1, -1, y1), corner(1, 1, y1), corner(-1, 1, y1)], shade(color, 0.08), [0, 1, 0]);
}

function shade(c: Color, k: number) {
  return k >= 0 ? mix(c, 0xffffff, k) : mix(c, 0x000000, -k);
}

/** What a detailed building got, for tests. */
export interface BuildingDetail {
  roofs: number;
  door?: { wall: number; out: Vec3 };
  parapet: boolean;
  awning: boolean;
}

/**
 * The wall a building's front door is drawn on: the longest wall facing `front` (the nearest
 * street), from `ring[index]` to the next corner, with its outward normal; -1 if none is long
 * enough. Halloween's house fronts use it too, so the porch props stand at the drawn door.
 */
export function frontDoorWall(ring: Point[], front?: Point): { index: number; out: Vec3 } {
  // The front door goes on the longest wall facing the street (the wall from ring[i] to ring[i + 1]).
  const orientation = Math.sign(signedArea(ring)) || 1;
  let index = -1,
    out: Vec3 = [0, 0, 0],
    best = -Infinity;
  ring.forEach((a, i) => {
    const c = ring[(i + 1) % ring.length];
    const dx = c.x - a.x,
      dz = c.z - a.z;
    const length = Math.hypot(dx, dz) || 1e-6;
    if (length < 2.4) return;
    const o: Vec3 = [(orientation * dz) / length, 0, (-orientation * dx) / length];
    let score = length * 0.01;
    if (front) {
      const tx = front.x - (a.x + c.x) / 2,
        tz = front.z - (a.z + c.z) / 2;
      score += (tx * o[0] + tz * o[2]) / (Math.hypot(tx, tz) || 1);
    }
    if (score > best) (best = score), (index = i), (out = o);
  });
  return { index, out };
}

/**
 * Adds a building in full detail: pitched roofs with eaves on right-angled houses, framed
 * windows, a front door toward `front` (the nearest street), trim, chimneys, and parapets,
 * storefronts and awnings on shops.
 */
export function addDetailedBuilding(
  mesh: MeshData,
  b: Building,
  seed: number,
  options: { rich?: boolean; lit?: LitWindows; lamps?: LitWindows; pools?: LitWindows; spill?: LitWindows; front?: Point; terrain?: { heightAt(x: number, z: number): number } },
): BuildingDetail {
  const ring = b.ring;
  const orientation = Math.sign(signedArea(ring)) || 1;
  const house = b.type === 'house' || b.type === 'shed' || b.type === 'garage' || b.type === 'houseboat';
  const shop = b.type === 'commercial';
  const palette = house ? houseWalls : commercialWalls;
  const wall = palette[Math.floor(hash(seed, 1, 11) * palette.length)];
  const roofColor = roofColors[Math.floor(hash(seed, 2, 11) * roofColors.length)];
  const trim = house ? trimColor : mix(wall, 0xffffff, 0.35);
  const top = b.top,
    bottom = b.base,
    floor = top - b.height;
  // A measured roof decides pitched or flat; otherwise houses are pitched, the rest flat.
  const pitchedRoof = b.roof ? b.roof !== 'flat' : house;
  let rects = pitchedRoof ? roofRectangles(ring) : [];
  // A single wing turns its ridge the way the scan saw it.
  if (rects.length === 1 && b.ridge !== undefined) {
    const r = rects[0];
    const off = Math.abs(((Math.atan2(r.uz, r.ux) - b.ridge) % Math.PI) + Math.PI) % Math.PI;
    if (Math.min(off, Math.PI - off) > Math.PI / 4) rects = [{ ...r, ux: -r.uz, uz: r.ux, length: r.width, width: r.length }];
  }
  const parapet = !pitchedRoof;
  // Flat-roofed houses get a low lip; shops and offices a full parapet.
  const wallTop = parapet ? top + (house ? 0.3 : 0.9) : top;
  const wallBottom = mix(wall, 0x5c5650, 0.3),
    wallUpper = mix(wall, 0xffffff, 0.1);
  const colorAt = (y: number) => mix(wallBottom, wallUpper, Math.min(1, Math.max(0, (y - bottom) / (top - bottom || 1))));
  const info: BuildingDetail = { roofs: 0, parapet, awning: false };
  const shutters = house && hash(seed, 5, 11) < 0.35 ? shutterColors[Math.floor(hash(seed, 6, 11) * shutterColors.length)] : null;
  const cx = ring.reduce((t, p) => t + p.x, 0) / ring.length;
  const cz = ring.reduce((t, p) => t + p.z, 0) / ring.length;

  // Walls, with their direction and outward normal.
  const walls = ring.map((a, i) => {
    const c = ring[(i + 1) % ring.length];
    const dx = c.x - a.x,
      dz = c.z - a.z;
    const length = Math.hypot(dx, dz) || 1e-6;
    return { a, c, length, ux: dx / length, uz: dz / length, out: [(orientation * dz) / length, 0, (-orientation * dx) / length] as Vec3 };
  });
  const door = frontDoorWall(ring, options.front).index;
  if (door >= 0) info.door = { wall: door, out: walls[door].out };

  /** A quad flat on wall `w`, from `t0` to `t1` meters along it and `y0` to `y1` high, `off` out. */
  const onWall = (target: MeshData, w: (typeof walls)[number], t0: number, t1: number, y0: number, y1: number, off: number, color: Color | Color[]) => {
    const ox = w.out[0] * off,
      oz = w.out[2] * off;
    const p = (t: number, y: number): Vec3 => [w.a.x + w.ux * t + ox, y, w.a.z + w.uz * t + oz];
    facing(target, [p(t0, y0), p(t1, y0), p(t1, y1), p(t0, y1)], color, w.out, decalLayer(off));
  };
  /** A quad sticking straight out of wall `w` at height y, from `d0` to `d1` out, sloping by `drop`. */
  const ledge = (target: MeshData, w: (typeof walls)[number], t0: number, t1: number, y: number, d0: number, d1: number, drop: number, color: Color, up: boolean, layer = 0) => {
    const p = (t: number, d: number, yy: number): Vec3 => [w.a.x + w.ux * t + w.out[0] * d, yy, w.a.z + w.uz * t + w.out[2] * d];
    facing(target, [p(t0, d0, y), p(t1, d0, y), p(t1, d1, y - drop), p(t0, d1, y - drop)], color, up ? [w.out[0] * 0.3, 1, w.out[2] * 0.3] : [0, -1, 0], layer);
  };

  // Join the two sloping surfaces at their exposed ends. In profile the
  // valance hangs below these panels, leaving the underside in shade.
  const canopyEnds = (w: (typeof walls)[number], half: number, y: number, reach: number, drop: number, color: Color) => {
    for (const side of [-1, 1]) {
      const t = w.length / 2 + side * half;
      const point = (d: number, h: number): Vec3 =>
        [w.a.x + w.ux * t + w.out[0] * d, h, w.a.z + w.uz * t + w.out[2] * d];
      facing(mesh, [point(0, y), point(reach, y - drop), point(reach, y - drop - 0.05), point(0, y - 0.05)],
        color, [side * w.ux, 0, side * w.uz]);
    }
  };

  /** A lit window's glow, for the pane from `t0` to `t1` along wall `w` and `y0` to `y1` high. */
  const glowOn = (target: MeshData, w: (typeof walls)[number], t0: number, t1: number, y0: number, y1: number, ground: number) =>
    windowGlow(target, w.a.x + w.ux * t0, w.a.z + w.uz * t0, w.a.x + w.ux * t1, w.a.z + w.uz * t1, y0, y1, w.out, ground);
  const glass: Color = 0x35505d;
  const glassTop = mix(glass, 0xa5cdd9, 0.48 + 0.18 * hash(seed, 21, 11));
  const sash = house && hash(seed, 22, 11) < 0.4 ? 0.68 : 0.5;
  let windows = 0;
  const maxWindows = house ? 10 : 16;
  const floors = Math.max(1, Math.round((b.height - (house ? 1.5 : 0.5)) / 3.1));
  walls.forEach((w, i) => {
    if (w.length < 0.05) return;
    facing(
      mesh,
      [
        [w.a.x, bottom, w.a.z],
        [w.c.x, bottom, w.c.z],
        [w.c.x, wallTop, w.c.z],
        [w.a.x, wallTop, w.a.z],
      ],
      [colorAt(bottom), colorAt(bottom), colorAt(wallTop), colorAt(wallTop)],
      w.out,
    );
    if (w.length < 1) return;
    // The roof follows the highest corner. A downhill storefront instead
    // meets the sidewalk at the door, even on a deep, sloping parcel.
    // Our adoption storefront supplies its own door, bays and awning.
    const display = shop && petWall(w.a,w.c);
    const front = i === door && !display;
    const middle = w.length / 2;
    const ground = shop && front && options.terrain
      ? Math.max(bottom, Math.min(floor, options.terrain.heightAt(w.a.x + w.ux * middle, w.a.z + w.uz * middle)))
      : floor;
    // Foundation band and corner trim boards.
    onWall(mesh, w, 0, w.length, bottom, ground + 0.45, 0.02, [
      mix(wall, 0x393734, 0.76), mix(wall, 0x393734, 0.76), mix(wall, 0x635e54, 0.49), mix(wall, 0x635e54, 0.49),
    ]);
    if (house && w.length > 1.5) {
      onWall(mesh, w, 0, 0.16, ground + 0.45, top, 0.025, trim);
      onWall(mesh, w, w.length - 0.16, w.length, ground + 0.45, top, 0.025, trim);
    }
    if (front) {
      // Square timber braces under a porch or slender painted stays under the
      // shop canvas. Both ends die into solid surfaces so no end caps are needed.
      if (options.rich && w.length >= 2.4 && (shop || b.type === 'house' || b.type === 'houseboat')) {
        const reach = shop ? Math.min(1.5, 0.5 + w.length * 0.08) : 1.2;
        const drop = shop ? 0.55 : 0.3;
        const high = shop ? 2.9 : 2.7;
        const half = shop ? 0.024 : 0.055;
        const finish = shop ? shade(trim, -0.61) : shade(trim, -0.16);
        for (const side of [-1, 1]) {
          const at = middle + side * (shop ? middle - 0.41 : 0.72);
          const point = (dx: number, depth: number, y: number): Vec3 => [
            w.a.x + w.ux * (at + dx) + w.out[0] * depth, ground + y, w.a.z + w.uz * (at + dx) + w.out[2] * depth,
          ];
          const brace = (depth: number, center: number): Vec3[] => [
            point(-half, depth, center - half), point(half, depth, center - half),
            point(half, depth, center + half), point(-half, depth, center + half),
          ];
          const meet = (dx: number, depth: number) => point(dx, depth, high - drop * depth / reach);
          const d = reach * 0.88;
          mesh.tube([brace(0, 2.02), [meet(-half, d + half), meet(half, d + half),
            meet(half, d - half), meet(-half, d - half)]], finish, { caps: false });
        }
      }
      if (b.type === 'garage') {
        // A wide paneled garage door.
        const half = Math.min(1.4, w.length / 2 - 0.3);
        onWall(mesh, w, middle - half - 0.1, middle + half + 0.1, ground, ground + 2.35, 0.03, trim);
        onWall(mesh, w, middle - half, middle + half, ground, ground + 2.2, 0.05, 0xe9e4d8);
        for (let k = 1; k < 4; k++) onWall(mesh, w, middle - half, middle + half, ground + k * 0.55 - 0.02, ground + k * 0.55 + 0.02, 0.06, 0xb9b3a6);
      } else {
        const doorColor = shop ? glass : doorColors[Math.floor(hash(seed, 7, 11) * doorColors.length)];
        // Three projecting boards frame the opening. Keep the door and its
        // hardware in the original plane and close the shaded inside faces.
        const casing = 0.145;
        for (const side of [-1, 1]) {
          const t = middle + side * 0.5;
          onWall(mesh, w, t + Math.min(0, side * 0.12), t + Math.max(0, side * 0.12), ground + 0.15, ground + 2.3, casing, trim);
          const edge = (depth: number, y: number, along = t): Vec3 => [
            w.a.x + w.ux * along + w.out[0] * depth, ground + y, w.a.z + w.uz * along + w.out[2] * depth,
          ];
          const outer = middle + side * 0.62;
          facing(mesh, [edge(0, 0.15, outer), edge(casing, 0.15, outer), edge(casing, 2.45, outer), edge(0, 2.45, outer)],
            shade(trim, -0.12), [side * w.ux, 0, side * w.uz]);
          facing(mesh, [edge(0.05, 0.15), edge(casing, 0.15), edge(casing, 2.3), edge(0.05, 2.3)],
            [shade(trim, -0.48), shade(trim, -0.14), shade(trim, -0.25), shade(trim, -0.56)], [-side * w.ux, 0, -side * w.uz]);
        }
        onWall(mesh, w, middle - 0.62, middle + 0.62, ground + 2.3, ground + 2.45, casing, trim);
        ledge(mesh, w, middle - 0.62, middle + 0.62, ground + 2.45, 0, casing, 0, trim, true);
        ledge(mesh, w, middle - 0.5, middle + 0.5, ground + 2.3, 0.05, casing, 0, shade(trim, -0.46), false);
        onWall(mesh, w, middle - 0.5, middle + 0.5, ground + 0.15, ground + 2.3, 0.05, [doorColor, doorColor, shade(doorColor, -0.32), shade(doorColor, -0.32)]);
        if (house) {
          const panel = [shade(doorColor, 0.13), doorColor, shade(doorColor, -0.34), shade(doorColor, -0.22)];
          onWall(mesh, w, middle - 0.37, middle + 0.37, ground + 0.34, ground + 1.01, 0.065, panel);
          onWall(mesh, w, middle - 0.37, middle + 0.37, ground + 1.18, ground + 2.14, 0.065, panel);
        }
        if (house || shop) {
          const pull = shop ? 0.23 : 0.055;
          onWall(mesh, w, middle + 0.345, middle + 0.425, ground + 1.1 - pull, ground + 1.1 + pull, 0.08, shop ? trim : 0xe7bb6c);
        }
        // A step up to it.
        turnedBox(mesh, w.a.x + w.ux * middle + w.out[0] * 0.25, w.a.z + w.uz * middle + w.out[2] * 0.25, w.ux, w.uz, 1.6, 0.5, Math.min(bottom, ground - 0.3), ground + 0.15, 0x9a958c, [-w.out[0], 0, -w.out[2]]);
        if (house) {
          // Close the previously open edge between the roof and its soffit.
          onWall(mesh, w, middle - 1, middle + 1, ground + 2.36, ground + 2.45, 1.2, trim);
          canopyEnds(w, 1, ground + 2.75, 1.2, 0.3, trim);
          // A little porch roof over the door.
          ledge(mesh, w, middle - 1.0, middle + 1.0, ground + 2.75, 0, 1.2, 0.3, roofColor, true);
          ledge(mesh, w, middle - 1.0, middle + 1.0, ground + 2.7, 0, 1.2, 0.3, trim, false);
          if (options.lamps && options.pools && hasPorchLight(seed)) {
            // A lamp beside the door, and the pool of light it throws on the step.
            const level = hash(seed, 5, 71);
            const lamp = middle + 0.85;
            onWall(mesh, w, lamp - 0.13, lamp + 0.13, ground + 1.7, ground + 2.12, 0.05, 0x2a2826);
            options.lamps.add(level, (m) => onWall(m, w, lamp - 0.1, lamp + 0.1, ground + 1.75, ground + 2.07, 0.09, 0xd8c8a0));
            const cx = w.a.x + w.ux * middle + w.out[0] * 1.3,
              cz = w.a.z + w.uz * middle + w.out[2] * 1.3;
            options.pools.add(level, (m) => {
              lightPool(m, cx, ground + 0.17, cz, porchPool, 0xffc070);
              lampHalo(m, w.a.x + w.ux * lamp + w.out[0] * 0.15, ground + 1.91, w.a.z + w.uz * lamp + w.out[2] * 0.15, 0.7, 0x8c7450);
            });
          }
        }
      }
      if (shop) {
        // Storefront glass either side of the door, a sign band, and an awning.
        // Divide the space on either side independently. Cutting one long
        // row around the door used to discard both panes of narrow shops.
        const bay = middle - 1.1;
        const count = bay >= 0.55 ? Math.max(1, Math.round(bay / 2.5)) : 0;
        for (let k = 0; k < count * 2; k++) {
          const stride = (bay + 0.22) / count;
          const t0 = (k < count ? 0.3 : middle + 0.8) + (k % count) * stride;
          const t1 = t0 + stride - 0.22;
          onWall(mesh, w, t0 - 0.08, t1 + 0.08, ground + 0.32, ground + 2.78, 0.03, trim);
          // The bottom rail projects over the base of the display.
          ledge(mesh, w, t0 - 0.08, t1 + 0.08, ground + 0.4, 0.03, 0.16, 0, trim, true);
          onWall(mesh, w, t0 - 0.08, t1 + 0.08, ground + 0.3, ground + 0.4, 0.16, shade(trim, -0.22));
          // A shaded upper rail separates the transom from the display.
          onWall(mesh, w, t0, t1, ground + 2.02, ground + 2.1, 0.065, shade(trim, -0.23));
          // Lit until the shop closes, about 11 pm.
          // The reflected sky is brighter toward the top. Shade one jamb
          // and vary the tint of each bay, also controlling its evening glow.
          const tint = hash(seed, k, 62) * 0.54 - 0.36;
          const low = shade(glass, tint), high = shade(glassTop, tint);
          const left = hash(seed, k, 63) < 0.5;
          const pane = (target: MeshData) => {
            const from = target.vertexCount;
            onWall(target, w, t0, t1, ground + displayPane.low, ground + displayPane.high, displayOffset,
              left ? [shade(low, -0.4), low, high, shade(high, -0.4)] : [low, shade(low, -0.4), shade(high, -0.4), high]);
            // The upper corners go one layer nearer: the shader reads how high up the pane a spot is.
            for (let v = from; v < target.vertexCount; v++) if (target.positions[v * 3 + 1] > ground + 1.5) target.colors[v * 4 + 3]--;
          };
          if (options.lit) {
            const level = 0.55 + 0.05 * hash(seed, k, 61);
            options.lit.add(level, pane);
            options.spill?.add(level, (m) => glowOn(m, w, t0, t1, ground + 0.4, ground + 2.7, ground));
          } else pane(mesh);
        }
        const sign = awningColors[Math.floor(hash(seed, 8, 11) * awningColors.length)];
        onWall(mesh, w, 0.2, w.length - 0.2, ground + 3.0, ground + 3.6, 0.04, mix(sign, 0xffffff, 0.75));
        const reach = Math.min(1.5, 0.5 + w.length * 0.08);
        const bands = hash(seed, 23, 11) < 0.5 ? 1 : Math.min(19, 2 * Math.floor(w.length / 1.15) + 1);
        const canvas = mix(sign, 0xfff4db, 0.87);
        canopyEnds(w, w.length / 2 - 0.3, ground + 2.95, reach, 0.55, shade(sign, -0.2));
        // A projecting cornice shades the sign. Keep the long solid valances
        // distinct from striped canvas with a narrow contrasting hem.
        ledge(mesh, w, 0.2, w.length - 0.2, ground + 3.64, 0, 0.17, 0, trim, true);
        onWall(mesh, w, 0.2, w.length - 0.2, ground + 3.54, ground + 3.64, 0.17, sign);
        ledge(mesh, w, 0.2, w.length - 0.2, ground + 3.54, 0, 0.17, 0, shade(sign, -0.35), false);
        ledge(mesh, w, 0.3, w.length - 0.3, ground + 2.9, 0, reach, 0.55, shade(sign, -0.3), false);
        const edge = (i: number) => 0.3 + (w.length - 0.6) * (i / bands);
        for (let i = 0; i < bands; i++) {
          const color = i % 2 ? canvas : sign;
          // On a trim's layer, so the canvas isn't shingled like a roof (specs/35-graphics.md#surface-detail).
          ledge(mesh, w, edge(i), edge(i + 1), ground + 2.95, 0, reach, 0.55, color, true, 1);
          if (bands === 1) onWall(mesh, w, edge(i), edge(i + 1), ground + 2.1, ground + 2.16, reach, canvas);
          onWall(mesh, w, edge(i), edge(i + 1), ground + (bands === 1 ? 2.16 : 2.1), ground + 2.4, reach, shade(color, -0.12));
        }
        info.awning = true;
      }
    }
    // Rows of framed windows.
    if (b.type === 'garage' || windows >= maxWindows) return;
    const spacing = house ? 3.4 : 3.2;
    const count = Math.floor(w.length / spacing);
    if (count < 1) return;
    for (let f = 0; f < floors && windows < maxWindows; f++) {
      if ((front || display) && shop && f === 0) continue;
      const y0 = floor + 1.0 + f * 3.1;
      const h = house ? 1.2 : 1.45;
      if (y0 + h > top - 0.35) break;
      const half = house ? 0.5 : 0.65;
      for (let k = 0; k < count && windows < maxWindows; k++) {
        const t = ((k + 0.5) / count) * w.length;
        if (front && f === 0 && Math.abs(t - middle) < 1.4) continue;
        onWall(mesh, w, t - half - 0.1, t + half + 0.1, y0 - 0.1, y0 + h + 0.1, 0.025, trim);
        // A room's curtains break up the repeated sky reflection and
        // modulate the interior glow through the same four corners.
        const tint = hash(seed, windows, 91);
        const reflected = shade(glassTop, tint * 0.29 - 0.22);
        const edge = shade(reflected, -0.15);
        const pane = (target: MeshData) => onWall(target, w, t - half, t + half, y0, y0 + h, 0.045,
          [glass, glass, tint < 0.5 ? edge : reflected, tint < 0.5 ? reflected : edge]);
        if (options.lit && litWindow(seed, windows)) {
          const level = bedtime(seed, windows);
          options.lit.add(level, pane);
          options.spill?.add(level, (m) => glowOn(m, w, t - half, t + half, y0, y0 + h, ground));
        } else pane(mesh);
        // Muntins: a cross of thin bars.
        onWall(mesh, w, t - 0.03, t + 0.03, y0, y0 + h, 0.06, trim);
        onWall(mesh, w, t - half, t + half, y0 + h * sash - 0.03, y0 + h * sash + 0.03, 0.06, trim);
        // The sill.
        ledge(mesh, w, t - half - 0.15, t + half + 0.15, y0 - 0.1, 0, 0.12, 0, trim, true);
        onWall(mesh, w, t - half - 0.15, t + half + 0.15, y0 - 0.16, y0 - 0.1, 0.12, trim);
        if (shutters) {
          onWall(mesh, w, t - half - 0.5, t - half - 0.12, y0 - 0.05, y0 + h + 0.05, 0.04, shutters);
          onWall(mesh, w, t + half + 0.12, t + half + 0.5, y0 - 0.05, y0 + h + 0.05, 0.04, shutters);
        }
        windows++;
      }
    }
  });

  if (rects.length) {
    // Pitched roofs, one per rectangle; their ridges cross where wings meet.
    // A measured roof keeps its rise over the widest wing; otherwise a pitch of 22–35°.
    const widest = Math.max(...rects.map((r) => r.width));
    const pitch = b.rise !== undefined ? Math.atan(b.rise / (widest / 2)) : (22 + hash(seed, 3, 11) * 13) * (Math.PI / 180);
    const hip = b.roof ? b.roof === 'hip' : hash(seed, 4, 11) < 0.35;
    const o = 0.35,
      thick = 0.14;
    const eave = shade(roofColor, -0.15),
      ridge = shade(roofColor, 0.1);
    const gableColor = colorAt(top);
    let first: { r: RoofRect; ridgeY: number } | null = null;
    for (const r of rects) {
      const W = r.width / 2,
        L = r.length / 2;
      const rise = b.rise !== undefined ? Math.min(6, Math.max(0.5, W * Math.tan(pitch))) : Math.min(5, Math.max(0.8, W * Math.tan(pitch)));
      const slope = rise / W;
      const eaveY = top - o * slope,
        ridgeY = top + rise;
      const px = -r.uz,
        pz = r.ux;
      const at = (a: number, b: number, y: number): Vec3 => [r.cx + r.ux * a + px * b, y, r.cz + r.uz * a + pz * b];
      const ridgeHalf = hip ? Math.max(0, L - W) : L + o;
      for (const side of [-1, 1]) {
        const out: Vec3 = [px * side, 1 / slope, pz * side];
        const down: Vec3 = [0, -1, 0];
        // Roof slope, its soffit underneath, and the fascia along the eave.
        const slopePts = [at(-L - o, side * (W + o), eaveY), at(L + o, side * (W + o), eaveY), at(ridgeHalf, 0, ridgeY), at(-ridgeHalf, 0, ridgeY)];
        const colors = [eave, eave, ridge, ridge];
        if (ridgeHalf > 0) facing(mesh, slopePts, colors, out);
        else facing(mesh, [slopePts[0], slopePts[1], slopePts[2]], [eave, eave, ridge], out);
        const under = slopePts.map((p): Vec3 => [p[0], p[1] - thick, p[2]]);
        if (ridgeHalf > 0) facing(mesh, under, mix(trim, 0x888888, 0.2), down);
        else facing(mesh, [under[0], under[1], under[2]], mix(trim, 0x888888, 0.2), down);
        facing(mesh, [at(-L - o, side * (W + o), eaveY - thick), at(L + o, side * (W + o), eaveY - thick), at(L + o, side * (W + o), eaveY), at(-L - o, side * (W + o), eaveY)], trim, [px * side, 0, pz * side]);
        if (hip) {
          // The hip's end faces.
          const end: Vec3 = [r.ux * side, 1 / slope, r.uz * side];
          const tri = [at(side * (L + o), -(W + o), eaveY), at(side * (L + o), W + o, eaveY), at(side * ridgeHalf, 0, ridgeY)];
          facing(mesh, tri, [eave, eave, ridge], end);
          facing(mesh, tri.map((p): Vec3 => [p[0], p[1] - thick, p[2]]), mix(trim, 0x888888, 0.2), down);
          facing(mesh, [at(side * (L + o), -(W + o), eaveY - thick), at(side * (L + o), W + o, eaveY - thick), at(side * (L + o), W + o, eaveY), at(side * (L + o), -(W + o), eaveY)], trim, [r.ux * side, 0, r.uz * side]);
        } else {
          // Gable end wall, and the rake boards along the roof edges.
          facing(mesh, [at(side * L, -W, top), at(side * L, W, top), at(side * L, 0, ridgeY)], [gableColor, gableColor, gableColor], [r.ux * side, 0, r.uz * side]);
          for (const b2 of [-1, 1])
            facing(
              mesh,
              [at(side * (L + o), b2 * (W + o), eaveY - thick), at(side * (L + o), 0, ridgeY - thick), at(side * (L + o), 0, ridgeY), at(side * (L + o), b2 * (W + o), eaveY)],
              trim,
              [r.ux * side, 0, r.uz * side],
            );
        }
      }
      info.roofs++;
      if (!first) first = { r, ridgeY };
    }
    if (first && b.type !== 'shed' && b.type !== 'garage' && hash(seed, 9, 11) < 0.45) {
      const { r, ridgeY } = first;
      const a = r.length * 0.3 * (hash(seed, 10, 11) < 0.5 ? -1 : 1),
        side = r.width * 0.2;
      turnedBox(mesh, r.cx + r.ux * a - r.uz * side, r.cz + r.uz * a + r.ux * side, r.ux, r.uz, 0.65, 0.65, top - 0.5, ridgeY + 0.7, chimneyColors[Math.floor(hash(seed, 12, 11) * chimneyColors.length)]);
    }
  } else if (parapet) {
    for (const [i, j, k] of triangulate(ring)) {
      const pts: Vec3[] = [ring[i], ring[j], ring[k]].map((p) => [p.x, top, p.z]);
      facing(mesh, pts, flatRoof, [0, 1, 0]);
    }
    // The parapet's inside face and cap.
    for (const w of walls) {
      if (w.length < 0.3) continue;
      const ix = -w.out[0] * 0.25,
        iz = -w.out[2] * 0.25;
      const inner = (p: Point, y: number): Vec3 => [p.x + ix, y, p.z + iz];
      facing(mesh, [inner(w.a, top), inner(w.c, top), inner(w.c, wallTop), inner(w.a, wallTop)], mix(wall, 0x777777, 0.3), [-w.out[0], 0, -w.out[2]]);
      facing(mesh, [[w.a.x, wallTop, w.a.z], [w.c.x, wallTop, w.c.z], inner(w.c, wallTop), inner(w.a, wallTop)], trim, [0, 1, 0]);
    }
    // Rooftop units on big roofs, but not on houses.
    const area = Math.abs(signedArea(ring)) / 2;
    if (area > 200 && !house) {
      const long = walls.reduce((m, w) => (w.length > m.length ? w : m), walls[0]);
      const units = 1 + Math.floor(hash(seed, 13, 11) * 3);
      for (let k = 0; k < units; k++) {
        const ox = (hash(seed, 14 + k, 11) - 0.5) * Math.sqrt(area) * 0.5,
          oz = (hash(seed, 20 + k, 11) - 0.5) * Math.sqrt(area) * 0.5;
        const x = cx + ox,
          z = cz + oz;
        if (!pointIn(ring, x, z, 2)) continue;
        turnedBox(mesh, x, z, long.ux, long.uz, 2.2, 1.4, top, top + 1.1, 0xa3a6a8);
      }
    }
  } else {
    addRoof(mesh, b, roofColor, true);
  }
  return info;
}

/** Whether (x, z) is inside the ring, with a square of `margin` around it too. */
function pointIn(ring: Point[], x: number, z: number, margin: number) {
  const test = (px: number, pz: number) => {
    let hit = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i],
        b = ring[j];
      if (a.z > pz !== b.z > pz && px < ((b.x - a.x) * (pz - a.z)) / (b.z - a.z) + a.x) hit = !hit;
    }
    return hit;
  };
  return test(x, z) && test(x - margin, z - margin) && test(x + margin, z - margin) && test(x + margin, z + margin) && test(x - margin, z + margin);
}

/**
 * A pool of light on the ground: a disc bright in the middle and fading to nothing at its
 * edge, for an additive material. `height` gives the ground under each point (flat if not).
 */
export function lightPool(mesh: MeshData, x: number, y: number, z: number, radius: number, color: Color, height?: (x: number, z: number) => number, profile: 'standard' | 'street' = 'standard') {
  const street = profile === 'street';
  const layer = street ? 23 : 6; // Road paint reaches layer 22.
  // The street spans terrain creases between the 12 radial samples.
  const lift = street ? 0.12 : 0.04;
  const point = (px: number, pz: number): Vec3 => [px, height ? height(px, pz) + lift : y, pz];
  const center = point(x, z);
  // Reuse each ground sample around a ring, including across the closing seam.
  const fall = (f: number) => 1 / (1 + (f / 0.22) ** 2);
  const edge = fall(1);
  let inner: Vec3[] = [];
  let previous = color;
  for (const f of poolRings) {
    const strength = (fall(f) - edge) / (1 - edge);
    // The material decodes sRGB. Encode the streetlight's linear falloff
    // once when building the mesh to keep the shoulders of the pool lit.
    const shade = mix(color, 0x000000, 1 - (street ? strength ** (1 / 2.2) : strength));
    const outer = poolDirections.map(([dx, dz]) => point(x + dx * f * radius, z + dz * f * radius));
    for (let k = 0; k < outer.length; k++) {
      const next = (k + 1) % outer.length;
      if (!inner.length) mesh.polygon([outer[k], outer[next], center], [shade, shade, color], layer);
      else mesh.polygon([outer[k], outer[next], inner[next], inner[k]], [shade, shade, previous, previous], layer);
    }
    inner = outer;
    previous = shade;
  }
}

const poolDirections = Array.from({ length: 12 }, (_, k) => {
  const angle = k * Math.PI / 6;
  return [Math.cos(angle), Math.sin(angle)];
});

/** The rings of a pool of light, as shares of its radius. */
const poolRings = [0.1, 0.22, 0.36, 0.52, 0.7, 0.85, 1];

/** How far a streetlight's pool of light reaches, in meters. */
export const streetlightPool = 11;

/** How far a porch lamp's pool of light reaches, in meters. */
export const porchPool = 5;

/**
 * The glow of a lit window: a soft warm frame on the wall around it, fading out to the sides,
 * and for a window near the ground a patch of light on the ground outside. The window spans
 * (`x0`, `z0`) to (`x1`, `z1`) along the wall and `y0` to `y1` high; `out` is the wall's outward
 * normal and `ground` the ground's height.
 */
export function windowGlow(mesh: MeshData, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, out: Vec3, ground: number) {
  const len = Math.hypot(x1 - x0, z1 - z0) || 1;
  const ux = (x1 - x0) / len,
    uz = (z1 - z0) / len;
  const off = 0.07;
  const p = (t: number, y: number, d = off): Vec3 => [x0 + ux * t + out[0] * d, y, z0 + uz * t + out[2] * d];
  const side = 0.6,
    below = Math.min(0.45, Math.max(0, y0 - ground - 0.05)),
    above = 0.35;
  const warm = 0x94703e,
    none = 0x000000;
  // Four trapezoids from the window's edge (warm) out to the frame's edge (black).
  const inner = [p(0, y0), p(len, y0), p(len, y1), p(0, y1)];
  const outer = [p(-side, y0 - below), p(len + side, y0 - below), p(len + side, y1 + above), p(-side, y1 + above)];
  for (let k = 0; k < 4; k++) {
    const k1 = (k + 1) % 4;
    facing(mesh, [inner[k], inner[k1], outer[k1], outer[k]], [warm, warm, none, none], out, decalLayer(off));
  }
  // On the ground floor, light falls out across the ground below.
  if (y0 - ground < 1.6) {
    const g = ground + 0.06;
    const near = 0.25,
      far = 3.2;
    facing(
      mesh,
      [p(-0.3, g, near), p(len + 0.3, g, near), p(len + 1.1, g, far), p(-1.1, g, far)],
      [0x5a4428, 0x5a4428, none, none],
      [0, 1, 0],
      6,
    );
  }
}

/**
 * A soft glow around a lamp at (x, y, z): three crossed discs, bright in the middle and fading
 * to nothing, so it reads as a halo from any side, for an additive material.
 */
export function lampHalo(mesh: MeshData, x: number, y: number, z: number, radius: number, color: Color) {
  const n = 10;
  const mid = mix(color, 0x000000, 0.7);
  const planes: ((a: number, r: number) => Vec3)[] = [
    (a, r) => [x + Math.cos(a) * r, y + Math.sin(a) * r, z],
    (a, r) => [x, y + Math.sin(a) * r, z + Math.cos(a) * r],
    (a, r) => [x + Math.cos(a) * r, y, z + Math.sin(a) * r],
  ];
  for (const at of planes)
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * Math.PI * 2,
        a1 = ((k + 1) / n) * Math.PI * 2;
      mesh.polygon([at(a0, 0), at(a0, 0.3 * radius), at(a1, 0.3 * radius)], [color, mid, mid]);
      mesh.polygon([at(a0, 0.3 * radius), at(a0, radius), at(a1, radius), at(a1, 0.3 * radius)], [mid, 0, 0, mid]);
    }
}
