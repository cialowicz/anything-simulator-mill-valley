// The haunted house's models (specs/52-autumn.md#r5--the-haunted-house): the Victorian shell on Mountain
// Home Inn's outline (siding over a stone foundation, cross gables, a turret, boarded windows lit
// from within), the six rooms inside with their furniture, the porches, the stair down and the yard's
// iron fence and gravestones, and the figures that jump out. All in meters from `origin` (x and z;
// heights are absolute), low-poly with vertex colors. `glow` parts are drawn emissive and flicker.
import { MeshData, orientToward, shade, type Color, type Vec3 } from '../lowpoly';
import type { Point } from '../map';
import { triangulate } from '../triangulate';
import { hauntedPlan, type HauntedHouse, type HauntedRoomId } from '../../gameplay/haunted-house';

export interface HauntedModel {
  /** Walls, roofs, porches, fence: drawn from afar. */
  shell: MeshData;
  /** The windows' glow and the porch's jack-o'-lanterns. */
  shellGlow: MeshData;
  /** Floors, ceilings, stairs and furniture: drawn close by. */
  inside: MeshData;
  /** Candles, the cauldron, the crypt's lamps. */
  insideGlow: MeshData;
}

const C = {
  siding: 0x4b3f58,
  sidingDark: 0x392f44,
  trim: 0x2a2230,
  trimLight: 0x8c7d96,
  stone: 0x5c5853,
  roof: 0x2c2733,
  roofEdge: 0x1c1820,
  board: 0x4a3526,
  wood: 0x4e3424,
  darkWood: 0x2f2018,
  iron: 0x1a1a1f,
  windowGlow: 0xffa64a,
  candle: 0xffc670,
  brick: 0x6a3a30,
};

const walls: Record<HauntedRoomId, Color> = {
  foyer: 0x7a2c36,
  hall: 0x44604e,
  dining: 0x643049,
  library: 0x6a4a2e,
  cellar: 0x4a4440,
  crypt: 0x6c6964,
};
const floors: Record<HauntedRoomId, Color> = {
  foyer: 0x5a3a26,
  hall: 0x4c3222,
  dining: 0x553824,
  library: 0x4a3020,
  cellar: 0x3e3630,
  crypt: 0x54524e,
};
const ceilings: Record<HauntedRoomId, Color> = {
  foyer: 0x3a2a2e,
  hall: 0x2e3430,
  dining: 0x3a2832,
  library: 0x3a2c22,
  cellar: 0x2e2a28,
  crypt: 0x44423f,
};

type P2 = { x: number; z: number };

/** A small seeded random, so every device draws the same books and stones. */
function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function hauntedHouseModel(house: HauntedHouse, groundAt: (x: number, z: number) => number, origin: P2): HauntedModel {
  const shell = new MeshData(),
    shellGlow = new MeshData(),
    inside = new MeshData(),
    insideGlow = new MeshData();
  const P = hauntedPlan;
  const L = (x: number, y: number, z: number): Vec3 => [x - origin.x, y, z - origin.z];
  const rand = seeded(662);

  /** A flat polygon facing `toward` (a point, in world coordinates). */
  const face = (m: MeshData, pts: Vec3[], color: Color | Color[], toward: Vec3) => {
    m.polygon(orientToward(pts, toward), color);
  };
  /** A box between two points on the ground plan, `half` thick, from y0 to y1. */
  const obox = (m: MeshData, a: P2, b: P2, y0: number, y1: number, half: number, color: Color) => {
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = (-dz / len) * half,
      nz = (dx / len) * half;
    const c = [
      { x: a.x + nx, z: a.z + nz },
      { x: b.x + nx, z: b.z + nz },
      { x: b.x - nx, z: b.z - nz },
      { x: a.x - nx, z: a.z - nz },
    ];
    const mid = L((a.x + b.x) / 2, (y0 + y1) / 2, (a.z + b.z) / 2);
    const out = (pts: Vec3[]) => {
      const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length,
        cy = pts.reduce((s, p) => s + p[1], 0) / pts.length,
        cz = pts.reduce((s, p) => s + p[2], 0) / pts.length;
      return [2 * cx - mid[0], 2 * cy - mid[1], 2 * cz - mid[2]] as Vec3;
    };
    const dark = shade(color, -0.18);
    for (let i = 0; i < 4; i++) {
      const p = c[i],
        q = c[(i + 1) % 4];
      const pts = [L(p.x, y0, p.z), L(q.x, y0, q.z), L(q.x, y1, q.z), L(p.x, y1, p.z)];
      face(m, pts, [dark, dark, color, color], out(pts));
    }
    const top = c.map((p) => L(p.x, y1, p.z));
    face(m, top, shade(color, 0.08), out(top));
    const bottom = c.map((p) => L(p.x, y0, p.z));
    face(m, bottom, dark, out(bottom));
  };
  /** A box centered at (x, z), w along x and d along z, turned by `yaw`. */
  const box = (m: MeshData, x: number, z: number, w: number, d: number, y0: number, y1: number, color: Color, yaw = 0) => {
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    obox(m, { x: x - (c * w) / 2, z: z + (s * w) / 2 }, { x: x + (c * w) / 2, z: z - (s * w) / 2 }, y0, y1, d / 2, color);
  };
  /** A rectangle on a wall's face: `n` the wall's outward normal there, u along the wall, y up. */
  const onWall = (m: MeshData, at: P2, n: P2, offset: number, corners: [number, number][], color: Color | Color[]) => {
    const dx = n.z,
      dz = -n.x;
    const pts = corners.map(([u, y]) => L(at.x + dx * u + n.x * offset, y, at.z + dz * u + n.z * offset));
    const mid = pts.reduce((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length, s[2] + p[2] / pts.length] as Vec3, [0, 0, 0] as Vec3);
    face(m, pts, color, [mid[0] + n.x, mid[1], mid[2] + n.z]);
  };
  const rect = (u0: number, u1: number, y0: number, y1: number): [number, number][] => [
    [u0, y0],
    [u1, y0],
    [u1, y1],
    [u0, y1],
  ];
  /** Flat polygon (in world x/z) at height y, facing up or down. */
  const flat = (m: MeshData, poly: Point[], y: number, color: Color, up: boolean) => {
    for (const [i, j, k] of triangulate(poly)) {
      const pts = [poly[i], poly[j], poly[k]].map((p) => L(p.x, y, p.z));
      face(m, pts, color, [pts[0][0], y + (up ? 10 : -10), pts[0][2]]);
    }
  };

  const roomAt = (x: number, z: number) => house.roomAt(x, z);
  const upperTop = P.upper + P.upperEaves,
    lowerTop = P.lower + P.lowerEaves;

  // ---- Walls: each side colored by what it faces, in bands between floors and ceilings.
  const wallColor = (x: number, z: number, y: number, innerFloor: number): Color => {
    const room = roomAt(x, z);
    if (!house.inside(x, z)) return y < innerFloor - 0.15 ? C.stone : C.siding;
    if (!room) return C.sidingDark;
    if (y < house.floorAt(x, z) - 0.05) return C.stone;
    if (y <= house.ceilingAt(x, z) + 0.05) return walls[room];
    return house.lowerAt(x, z) ? C.siding : C.trim;
  };
  for (const w of house.walls) {
    if (w.kind === 'furniture' || w.kind === 'rail' || w.kind === 'fence') continue;
    const dx = w.b.x - w.a.x,
      dz = w.b.z - w.a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) continue;
    const n = { x: -dz / len, z: dx / len };
    const mid = { x: (w.a.x + w.b.x) / 2, z: (w.a.z + w.b.z) / 2 };
    const half = P.wallHalf;
    const y0 = w.kind === 'outline' ? w.y0 + 0.6 : w.y0;
    for (const side of [1, -1]) {
      const sn = { x: n.x * side, z: n.z * side };
      const probe = { x: mid.x + sn.x * 0.45, z: mid.z + sn.z * 0.45 };
      const other = { x: mid.x - sn.x * 0.45, z: mid.z - sn.z * 0.45 };
      const innerFloor = house.inside(other.x, other.z) ? house.floorAt(other.x, other.z) : P.upper;
      const breaks = new Set([y0, w.y1, innerFloor - 0.15]);
      if (house.inside(probe.x, probe.z)) {
        breaks.add(house.floorAt(probe.x, probe.z) - 0.05);
        breaks.add(house.ceilingAt(probe.x, probe.z) + 0.05);
      }
      const ys = [...breaks].filter((y) => y >= y0 && y <= w.y1).sort((a, b) => a - b);
      const a = { x: w.a.x + sn.x * half, z: w.a.z + sn.z * half },
        b = { x: w.b.x + sn.x * half, z: w.b.z + sn.z * half };
      for (let i = 0; i + 1 < ys.length; i++) {
        if (ys[i + 1] - ys[i] < 0.01) continue;
        const color = wallColor(probe.x, probe.z, (ys[i] + ys[i + 1]) / 2, innerFloor);
        const pts = [L(a.x, ys[i], a.z), L(b.x, ys[i], b.z), L(b.x, ys[i + 1], b.z), L(a.x, ys[i + 1], a.z)];
        face(shell, pts, [shade(color, -0.12), shade(color, -0.12), color, color], L(probe.x + sn.x, (ys[i] + ys[i + 1]) / 2, probe.z + sn.z));
      }
    }
    // The top and the ends.
    obox(shell, w.a, w.b, w.y1 - 0.02, w.y1, half, C.trim);
    for (const [p, dir] of [
      [w.a, -1],
      [w.b, 1],
    ] as const) {
      const pts = [L(p.x + n.x * half, y0, p.z + n.z * half), L(p.x - n.x * half, y0, p.z - n.z * half), L(p.x - n.x * half, w.y1, p.z - n.z * half), L(p.x + n.x * half, w.y1, p.z + n.z * half)];
      face(shell, pts, C.trim, L(p.x + (dx / len) * dir, (y0 + w.y1) / 2, p.z + (dz / len) * dir));
    }
  }

  // Lintels over every doorway, and frames round them.
  const doorways: { a: P2; b: P2; floor: number; top: number }[] = P.doorways.map(([x1, z1, x2, z2, level]) => ({
    a: { x: x1, z: z1 },
    b: { x: x2, z: z2 },
    floor: level === 'upper' ? P.upper : P.lower,
    top: upperTop,
  }));
  const ring = house.inn?.ring ?? [];
  for (const door of [P.frontDoor, P.backDoor]) {
    // The doorway's ends on the outline.
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        b = ring[(i + 1) % ring.length];
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      const t = ((door.x - a.x) * dx + (door.z - a.z) * dz) / (len * len);
      if (t <= 0 || t >= 1) continue;
      const px = a.x + dx * t,
        pz = a.z + dz * t;
      if (Math.hypot(door.x - px, door.z - pz) > 1.2) continue;
      const h = door.width / 2 / len;
      const lower = door === P.backDoor;
      doorways.push({
        a: { x: px - dx * h, z: pz - dz * h },
        b: { x: px + dx * h, z: pz + dz * h },
        floor: lower ? P.lower : P.upper,
        top: lower ? lowerTop : upperTop,
      });
    }
  }
  for (const d of doorways) {
    obox(shell, d.a, d.b, d.floor + 2.35, d.top, P.wallHalf, C.sidingDark);
    obox(shell, d.a, d.b, d.floor + 2.25, d.floor + 2.4, P.wallHalf + 0.06, C.trim);
    const dx = d.b.x - d.a.x,
      dz = d.b.z - d.a.z;
    const len = Math.hypot(dx, dz);
    for (const [p, k] of [
      [d.a, 1],
      [d.b, -1],
    ] as const) {
      const q = { x: p.x + (dx / len) * 0.1 * k, z: p.z + (dz / len) * 0.1 * k };
      obox(shell, p, q, d.floor, d.floor + 2.35, P.wallHalf + 0.06, C.trim);
    }
  }

  // ---- Floors and ceilings, room by room; the cellar stair as steps.
  const st = P.stair;
  for (const id of Object.keys(house.rooms) as HauntedRoomId[]) {
    for (const poly of house.rooms[id]) {
      if (id !== 'cellar') {
        const c = poly.reduce((s, p) => ({ x: s.x + p.x / poly.length, z: s.z + p.z / poly.length }), { x: 0, z: 0 });
        flat(inside, poly, house.floorAt(c.x, c.z), floors[id], true);
      }
      const c = poly.reduce((s, p) => ({ x: s.x + p.x / poly.length, z: s.z + p.z / poly.length }), { x: 0, z: 0 });
      flat(inside, poly, house.ceilingAt(c.x, c.z), ceilings[id], false);
    }
  }
  // The space nobody goes in is floored too, so the shell is closed.
  {
    const steps = Math.round((P.upper - P.lower) / 0.2);
    const run = (st.rampTop - st.rampEnd) / steps;
    flat(inside, [
      { x: st.x0, z: st.rampTop },
      { x: st.x1, z: st.rampTop },
      { x: st.x1, z: st.top },
      { x: st.x0, z: st.top },
    ], P.upper, floors.cellar, true);
    for (let i = 0; i < steps; i++) {
      const zTop = st.rampTop - i * run,
        y = P.upper - (i + 1) * ((P.upper - P.lower) / steps);
      obox(inside, { x: st.x0, z: zTop - run / 2 }, { x: st.x1, z: zTop - run / 2 }, y - 0.25, y, run / 2, i % 2 ? floors.cellar : shade(floors.cellar, 0.1));
    }
    flat(inside, [
      { x: st.x0, z: st.bottom },
      { x: st.x1, z: st.bottom },
      { x: st.x1, z: st.rampEnd },
      { x: st.x0, z: st.rampEnd },
    ], P.lower, floors.crypt, true);
    // A rope rail down the stair's east wall.
    const yAt = (z: number) => P.lower + ((z - st.rampEnd) * (P.upper - P.lower)) / (st.rampTop - st.rampEnd);
    inside.cylinder(L(st.x1 - 0.12, yAt(st.rampTop) + 0.9, st.rampTop), L(st.x1 - 0.12, yAt(st.rampEnd) + 0.9, st.rampEnd), 0.04, 0.04, 5, C.darkWood);
  }

  // ---- Roofs: flat behind the parapets, with cross gables and a turret on top.
  const lowerZones: [number, number, number, number][] = [
    [-2528.8, -2400, -2700, -406.8],
    [-2524.2, -2400, -406.8, -399.1],
  ];
  const upperZones: [number, number, number, number][] = [
    [-2700, -2528.8, -2700, -2300],
    [-2528.8, -2524.2, -406.8, -2300],
    [-2524.2, -2400, -399.1, -2300],
  ];
  const clip = (zones: [number, number, number, number][]) =>
    zones.map((z) => clipRing(ring, z)).filter((p) => p.length >= 3);
  for (const poly of clip(upperZones)) flat(shell, poly, upperTop, C.roof, true);
  for (const poly of clip(lowerZones)) flat(shell, poly, lowerTop, C.roof, true);
  // A cornice round the top of the outline.
  for (const w of house.walls) if (w.kind === 'outline') obox(shell, w.a, w.b, w.y1 - 0.32, w.y1 + 0.04, P.wallHalf + 0.12, C.trim);

  const gable = (cx: number, cz: number, angle: number, length: number, width: number, eave: number, rise: number, roundWindow: boolean) => {
    const u = { x: Math.cos(angle), z: Math.sin(angle) },
      v = { x: -Math.sin(angle), z: Math.cos(angle) };
    const at = (a: number, b: number, y: number) => L(cx + u.x * a + v.x * b, y, cz + u.z * a + v.z * b);
    const o = 0.45,
      hl = length / 2,
      hw = width / 2;
    const top = eave + rise,
      drop = (o * rise) / hw;
    for (const side of [1, -1]) {
      const pts = [at(-hl - o, side * (hw + o), eave - drop), at(hl + o, side * (hw + o), eave - drop), at(hl + o, 0, top), at(-hl - o, 0, top)];
      face(shell, pts, [C.roofEdge, C.roofEdge, C.roof, C.roof], at(0, side * (hw + 4), top + 4));
      face(shell, pts, C.roofEdge, at(0, side * 0.5, eave - 3));
    }
    for (const end of [1, -1]) {
      const tri = [at(end * hl, -hw, eave), at(end * hl, hw, eave), at(end * hl, 0, top)];
      face(shell, tri, [C.siding, C.siding, shade(C.siding, 0.1)], at(end * (hl + 3), 0, eave));
      face(shell, tri, C.trim, at(end * (hl - 3), 0, eave));
      // Bargeboards along the gable's edges, and a finial.
      for (const s of [1, -1]) {
        const a = at(end * (hl + 0.05), s * (hw + o * 0.6), eave - drop * 0.6),
          b = at(end * (hl + 0.05), 0, top + 0.1);
        shell.cylinder(a, b, 0.07, 0.07, 4, C.trimLight);
      }
      shell.cone(at(end * (hl + 0.05), 0, top + 0.05), at(end * (hl + 0.05), 0, top + 1.1), 0.08, 4, C.iron);
      if (roundWindow) {
        const c = at(end * (hl + 0.04), 0, eave + rise * 0.38);
        const n = { x: u.x * end, z: u.z * end };
        const ring8: [number, number][] = Array.from({ length: 8 }, (_, i) => [Math.cos((i / 8) * Math.PI * 2) * 0.55, Math.sin((i / 8) * Math.PI * 2) * 0.55]);
        onWall(shellGlow, { x: c[0] + origin.x, z: c[2] + origin.z }, n, 0.02, ring8.map(([a, b]) => [a, c[1] + b]), 0xffb050);
        onWall(shell, { x: c[0] + origin.x, z: c[2] + origin.z }, n, 0.05, rect(-0.6, 0.6, c[1] - 0.05, c[1] + 0.05), C.board);
        onWall(shell, { x: c[0] + origin.x, z: c[2] + origin.z }, n, 0.05, rect(-0.05, 0.05, c[1] - 0.6, c[1] + 0.6), C.board);
      }
    }
  };
  // The front gable to the highway, the main gable over the dining room and hall, the library's
  // gable along the slanted north wall, and the crypt wing's lower one.
  gable(-2539.7, -400.5, 0, 9.6, 9.0, upperTop, 3.8, true);
  gable(-2531, -402.6, Math.PI / 2, 14, 8.4, upperTop, 3.2, true);
  const northDir = Math.atan2(10.5, 24.6);
  gable(-2529.4, -392.2, northDir, 13, 7, upperTop, 3, false);
  gable(-2520.5, -405.5, Math.PI / 2, 13.2, 6.4, lowerTop, 2.6, true);

  // The turret on the front corner: octagonal, with a tall cone and a spire.
  {
    const tx = -2542.4,
      tz = -397.6,
      r = 1.55;
    const t0 = upperTop - 1.3,
      t1 = upperTop + 3.1;
    shell.cylinder(L(tx, t0 - 0.6, tz), L(tx, t0, tz), 0.6, r, 8, C.trim);
    shell.cylinder(L(tx, t0, tz), L(tx, t1, tz), r, r, 8, C.siding);
    shell.cylinder(L(tx, t1, tz), L(tx, t1 + 0.25, tz), r + 0.2, r + 0.2, 8, C.trim);
    shell.cone(L(tx, t1 + 0.25, tz), L(tx, t1 + 4.2, tz), r + 0.35, 8, C.roof);
    shell.cylinder(L(tx, t1 + 4.1, tz), L(tx, t1 + 5.2, tz), 0.05, 0.02, 4, C.iron);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 8;
      const n = { x: Math.cos(a), z: Math.sin(a) };
      const at = { x: tx + n.x * r * 0.93, z: tz + n.z * r * 0.93 };
      onWall(shellGlow, at, n, 0.03, rect(-0.3, 0.3, t0 + 1.4, t0 + 2.6), C.windowGlow);
      onWall(shell, at, n, 0.06, rect(-0.36, 0.36, t0 + 1.3, t0 + 1.4), C.trim);
      onWall(shell, at, n, 0.08, [[-0.34, t0 + 1.75], [0.34, t0 + 1.95], [0.34, t0 + 2.07], [-0.34, t0 + 1.87]], C.board);
    }
  }
  // Two brick chimneys.
  for (const [x, z, base] of [
    [-2536.2, -393.6, upperTop],
    [-2519.4, -410.6, lowerTop],
  ]) {
    box(shell, x, z, 0.9, 0.7, base - 0.5, base + 3.6, C.brick);
    box(shell, x, z, 1.1, 0.9, base + 3.4, base + 3.7, shade(C.brick, -0.2));
  }

  // ---- Boarded windows on the outline, lit from within, a row to each story.
  for (const w of house.walls) {
    if (w.kind !== 'outline') continue;
    const dx = w.b.x - w.a.x,
      dz = w.b.z - w.a.z;
    const len = Math.hypot(dx, dz);
    if (len < 2.2) continue;
    let n = { x: -dz / len, z: dx / len };
    const mid = { x: (w.a.x + w.b.x) / 2, z: (w.a.z + w.b.z) / 2 };
    if (house.inside(mid.x + n.x * 0.5, mid.z + n.z * 0.5)) n = { x: -n.x, z: -n.z };
    const floor = house.floorAt(mid.x - n.x * 0.5, mid.z - n.z * 0.5);
    const count = Math.max(1, Math.floor(len / 3.2));
    const lowGround = Math.min(groundAt(w.a.x, w.a.z), groundAt(w.b.x, w.b.z));
    const rows: number[] = [];
    for (let y = floor + 0.95; y + 1.5 < w.y1 - 0.45; y += 3.4) rows.push(y);
    for (let y = floor + 0.95 - 3.4; y > lowGround + 0.9; y -= 3.4) rows.push(y);
    for (let k = 0; k < count; k++) {
      const t = (k + 0.5) / count;
      const at = { x: w.a.x + dx * t, z: w.a.z + dz * t };
      // Keep clear of the doors.
      if (Math.hypot(at.x - P.frontDoor.x, at.z - P.frontDoor.z) < 1.8 || Math.hypot(at.x - P.backDoor.x, at.z - P.backDoor.z) < 1.8) continue;
      const surface = P.wallHalf;
      for (const y of rows) {
        const glow = rand() < 0.15 ? 0x9cff6a : rand() < 0.12 ? 0xc070ff : C.windowGlow;
        onWall(shellGlow, at, n, surface + 0.01, rect(-0.5, 0.5, y, y + 1.45), [shade(glow, -0.35), shade(glow, -0.35), glow, glow]);
        // Frame and sill.
        onWall(shell, at, n, surface + 0.03, rect(-0.62, 0.62, y - 0.12, y), C.trimLight);
        onWall(shell, at, n, surface + 0.03, rect(-0.62, 0.62, y + 1.45, y + 1.6), C.trim);
        onWall(shell, at, n, surface + 0.03, rect(-0.62, -0.5, y, y + 1.45), C.trim);
        onWall(shell, at, n, surface + 0.03, rect(0.5, 0.62, y, y + 1.45), C.trim);
        // Boards nailed across at a slant.
        for (let b = 0; b < 3; b++) {
          const yb = y + 0.25 + b * 0.45 + (rand() - 0.5) * 0.1,
            tilt = (rand() - 0.5) * 0.35;
          onWall(shell, at, n, surface + 0.06 + b * 0.005, [[-0.6, yb - tilt], [0.6, yb + tilt], [0.6, yb + tilt + 0.16], [-0.6, yb - tilt + 0.16]], shade(C.board, (rand() - 0.5) * 0.3));
        }
      }
    }
  }

  // ---- The front porch on the highway: deck, turned posts, a roof, jack-o'-lanterns.
  const jack = (m: MeshData, glow: MeshData, x: number, y: number, z: number, yaw: number, r: number) => {
    m.lump(L(x, 0, z)[0], y + r * 0.8, L(x, 0, z)[2], r, r * 0.8, r, { bottom: 0xb04a0e, top: 0xee7c1a });
    m.cylinder(L(x, y + r * 1.5, z), L(x, y + r * 1.85, z), r * 0.12, r * 0.08, 5, 0x3d5a22);
    const n = { x: -Math.sin(yaw), z: -Math.cos(yaw) };
    const at = { x: x + n.x * r * 0.86, z: z + n.z * r * 0.86 };
    onWall(glow, at, n, 0.01, [[-0.45 * r, y + r * 0.9], [-0.15 * r, y + r * 0.9], [-0.3 * r, y + r * 1.15]], 0xffb030);
    onWall(glow, at, n, 0.01, [[0.15 * r, y + r * 0.9], [0.45 * r, y + r * 0.9], [0.3 * r, y + r * 1.15]], 0xffb030);
    onWall(glow, at, n, 0.01, [[-0.5 * r, y + r * 0.55], [0.5 * r, y + r * 0.55], [0.3 * r, y + r * 0.42], [-0.3 * r, y + r * 0.42]], 0xff9a20);
  };
  {
    const [x0, x1, z0, z1] = P.frontPorch;
    const y = P.upper - 0.03;
    box(shell, (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, Math.min(groundAt(x0, z0), groundAt(x0, z1)) - 0.3, y, C.wood);
    for (const z of [z0 + 0.15, (z0 + z1) / 2 - 1.25, (z0 + z1) / 2 + 1.25, z1 - 0.15]) {
      shell.cylinder(L(x0 + 0.15, y, z), L(x0 + 0.15, y + 2.75, z), 0.09, 0.07, 6, C.trimLight);
      shell.cylinder(L(x0 + 0.15, y + 2.4, z), L(x0 + 0.15, y + 2.75, z), 0.07, 0.16, 6, C.trimLight);
    }
    // The porch roof slopes from the wall out over the posts.
    const r0 = P.upper + 3.3,
      r1 = P.upper + 2.75;
    const pts: Vec3[] = [L(x0 - 0.3, r1, z0 - 0.4), L(x1 + 0.2, r0, z0 - 0.4), L(x1 + 0.2, r0, z1 + 0.4), L(x0 - 0.3, r1, z1 + 0.4)];
    face(shell, pts, C.roof, L(x0, r0 + 5, (z0 + z1) / 2));
    face(shell, pts, C.trim, L(x0, r1 - 5, (z0 + z1) / 2));
    obox(shell, { x: x0 - 0.3, z: z0 - 0.4 }, { x: x0 - 0.3, z: z1 + 0.4 }, r1 - 0.25, r1, 0.06, C.trimLight);
    // Gingerbread brackets.
    for (const z of [z0 + 0.15, z1 - 0.15]) {
      const s = z < (z0 + z1) / 2 ? 1 : -1;
      shell.polygon(orientToward([L(x0 + 0.15, r1 - 0.7, z), L(x0 + 0.15, r1, z), L(x0 + 0.15, r1, z + s * 0.7)], L(x0 - 3, r1, z)), C.trimLight);
      shell.polygon(orientToward([L(x0 + 0.15, r1 - 0.7, z), L(x0 + 0.15, r1, z), L(x0 + 0.15, r1, z + s * 0.7)], L(x0 + 3, r1, z)), C.trimLight);
    }
    // Jack-o'-lanterns along the porch's edge, facing the road.
    for (const [z, r] of [
      [z0 + 0.35, 0.3],
      [z0 + 0.9, 0.22],
      [z0 + 1.7, 0.26],
      [z1 - 1.7, 0.26],
      [z1 - 0.9, 0.2],
      [z1 - 0.35, 0.32],
    ])
      jack(shell, shellGlow, x0 + 0.45, y, z, Math.PI / 2, r);
    // The front door's two leaves, swung open into the foyer.
    for (const s of [1, -1]) {
      const hinge = { x: P.frontDoor.x + 0.25, z: P.frontDoor.z + s * (P.frontDoor.width / 2) };
      obox(inside, hinge, { x: hinge.x + 0.9, z: hinge.z - s * 0.12 }, P.upper, P.upper + 2.25, 0.03, C.darkWood);
    }
  }

  // ---- The back porch, the stair down to the yard, and the candy table.
  {
    const [x0, x1, z0, z1] = P.backPorch;
    const y = P.lower;
    box(shell, (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, y - 0.22, y, C.wood);
    for (const [px, pz] of [
      [x1 - 0.12, z0 + 0.12],
      [x1 - 0.12, z1 - 0.12],
      [x1 - 0.12, (z0 + z1) / 2],
      [x0 + 1.5, z1 - 0.12],
      [x0 + 1.5, z0 + 0.12],
    ])
      shell.cylinder(L(px, groundAt(px, pz) - 0.3, pz), L(px, y, pz), 0.12, 0.12, 6, C.darkWood);
    // Railings: posts, a top rail and balusters.
    for (const w of house.walls) {
      if (w.kind !== 'rail') continue;
      const top = w.y0 + 0.3 + 1.0;
      const base = w.y0 + 0.3;
      const len = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z);
      obox(shell, w.a, w.b, top - 0.06, top + 0.02, 0.05, C.trimLight);
      obox(shell, w.a, w.b, base + 0.08, base + 0.14, 0.04, C.trim);
      const n = Math.max(1, Math.round(len / 0.35));
      for (let k = 0; k <= n; k++) {
        const x = w.a.x + ((w.b.x - w.a.x) * k) / n,
          z = w.a.z + ((w.b.z - w.a.z) * k) / n;
        const thick = k === 0 || k === n;
        if (thick) box(shell, x, z, 0.1, 0.1, base, top + 0.08, C.trimLight);
        else box(shell, x, z, 0.04, 0.04, base, top, C.trim);
      }
    }
    // The stair down: treads on two stringers.
    const S = P.porchStair;
    const yTop = P.lower;
    const yEnd = groundAt((S.x0 + S.x1) / 2, S.bottom) + 0.04;
    const steps = Math.max(3, Math.round((yTop - yEnd) / 0.2));
    const run = (S.top - S.bottom) / steps;
    for (let i = 0; i < steps; i++) {
      const z = S.top - (i + 0.5) * run,
        yy = yTop - ((i + 1) * (yTop - yEnd)) / steps;
      box(shell, (S.x0 + S.x1) / 2, z, S.x1 - S.x0 - 0.1, run + 0.02, yy - 0.06, yy + 0.04, C.wood);
    }
    for (const x of [S.x0 + 0.06, S.x1 - 0.06]) {
      const a: Vec3 = L(x, yTop - 0.25, S.top),
        b: Vec3 = L(x, yEnd - 0.25, S.bottom);
      face(shell, [a, b, [b[0], b[1] + 0.3, b[2]], [a[0], a[1] + 0.3, a[2]]], C.darkWood, L(x + (x < (S.x0 + S.x1) / 2 ? -3 : 3), yTop, (S.top + S.bottom) / 2));
      face(shell, [a, b, [b[0], b[1] + 0.3, b[2]], [a[0], a[1] + 0.3, a[2]]], C.darkWood, L(x + (x < (S.x0 + S.x1) / 2 ? 3 : -3), yTop, (S.top + S.bottom) / 2));
    }
    // The candy table.
    const bowl = P.candyBowl;
    box(shell, bowl.x, bowl.z, 0.8, 0.6, y + 0.7, y + 0.76, C.darkWood);
    for (const [dx, dz] of [
      [-0.33, -0.23],
      [0.33, -0.23],
      [-0.33, 0.23],
      [0.33, 0.23],
    ])
      box(shell, bowl.x + dx, bowl.z + dz, 0.06, 0.06, y, y + 0.7, C.darkWood);
    jack(shell, shellGlow, x1 - 0.4, y, z0 + 0.4, Math.PI, 0.24);
    jack(shell, shellGlow, x1 - 0.4, y, z1 - 0.4, 0, 0.28);
  }

  // ---- The yard: an iron fence, gravestones and a dead tree.
  for (const w of house.walls) {
    if (w.kind !== 'fence') continue;
    const len = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z);
    const ya = groundAt(w.a.x, w.a.z),
      yb = groundAt(w.b.x, w.b.z);
    for (const [h, t] of [
      [0.25, 0.05],
      [1.15, 0.05],
    ]) {
      const a = L(w.a.x, ya + h, w.a.z),
        b = L(w.b.x, yb + h, w.b.z);
      for (const s of [1, -1])
        face(shell, [a, b, [b[0], b[1] + t, b[2]], [a[0], a[1] + t, a[2]]], C.iron, [(a[0] + b[0]) / 2 + s * (w.b.z - w.a.z), a[1], (a[2] + b[2]) / 2 - s * (w.b.x - w.a.x)]);
    }
    const n = Math.max(1, Math.round(len / 0.3));
    for (let k = 0; k < n; k++) {
      const x = w.a.x + ((w.b.x - w.a.x) * k) / n,
        z = w.a.z + ((w.b.z - w.a.z) * k) / n;
      const g = groundAt(x, z);
      const post = k === 0;
      shell.cylinder(L(x, g - 0.1, z), L(x, g + (post ? 1.55 : 1.35), z), post ? 0.06 : 0.018, post ? 0.06 : 0.018, 4, C.iron);
      shell.cone(L(x, g + (post ? 1.55 : 1.35), z), L(x, g + (post ? 1.75 : 1.5), z), post ? 0.08 : 0.04, 4, C.iron, false);
    }
  }
  {
    const [x0, x1, z0, z1] = P.yard.rect;
    for (let i = 0; i < 14; i++) {
      const x = x0 + 1.5 + rand() * (x1 - x0 - 3),
        z = z0 + 1.5 + rand() * (z1 - z0 - 3);
      if (Math.abs(x - (P.porchStair.x0 + P.porchStair.x1) / 2) < 2.2 && z > -420) continue;
      if (Math.abs(x - (P.yard.gate[0] + P.yard.gate[1]) / 2) < 2.4 && z < z0 + 4) continue;
      const g = groundAt(x, z);
      const yaw = (rand() - 0.5) * 0.5,
        lean = (rand() - 0.5) * 0.2;
      const stone = shade(0x8a8a86, (rand() - 0.5) * 0.25);
      if (rand() < 0.25) {
        // A cross.
        box(shell, x, z, 0.14, 0.14, g - 0.2, g + 1.2, stone, yaw);
        box(shell, x, z, 0.6, 0.14, g + 0.75, g + 0.9, stone, yaw);
      } else {
        const w = 0.5 + rand() * 0.3,
          h = 0.7 + rand() * 0.5;
        const c = Math.cos(yaw),
          s = Math.sin(yaw);
        const pts = (dz: number) => [
          [-w / 2, 0],
          [w / 2, 0],
          [w / 2, h * 0.8],
          [w * 0.3, h * 0.95],
          [0, h],
          [-w * 0.3, h * 0.95],
          [-w / 2, h * 0.8],
        ].map(([u, y]) => L(x + c * u + s * dz + lean * y * s, g - 0.15 + y, z - s * u + c * dz + lean * y * c));
        const front = pts(0.08),
          back = pts(-0.08);
        face(shell, front, [shade(stone, -0.2), shade(stone, -0.2), stone, stone, shade(stone, 0.1), stone, stone], L(x + s * 3, g + h / 2, z + c * 3));
        face(shell, back, shade(stone, -0.1), L(x - s * 3, g + h / 2, z - c * 3));
        for (let k = 0; k < front.length; k++) {
          const a = front[k],
            b = front[(k + 1) % front.length],
            bb = back[(k + 1) % back.length],
            aa = back[k];
          const mid: Vec3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
          const ctr = L(x, g + h / 2, z);
          face(shell, [a, b, bb, aa], shade(stone, -0.05), [2 * mid[0] - ctr[0], 2 * mid[1] - ctr[1], 2 * mid[2] - ctr[2]]);
        }
      }
    }
    // A dead oak by the fence.
    const tx = x1 - 2.4,
      tz = z1 - 2.6;
    const g = groundAt(tx, tz);
    const bark = 0x3a3028;
    shell.cylinder(L(tx, g - 0.3, tz), L(tx + 0.3, g + 4.2, tz - 0.2), 0.32, 0.16, 6, bark);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rand(),
        h = g + 2.4 + rand() * 1.8,
        len = 1.6 + rand() * 1.6;
      shell.cylinder(L(tx + 0.15, h, tz - 0.1), L(tx + 0.15 + Math.cos(a) * len, h + 1 + rand(), tz - 0.1 + Math.sin(a) * len), 0.1, 0.03, 4, bark);
    }
  }

  // ---- Inside: each room's furniture and lights.
  const U = P.upper,
    D = P.lower;
  const candle = (x: number, y: number, z: number, h = 0.22) => {
    inside.cylinder(L(x, y, z), L(x, y + h, z), 0.035, 0.035, 5, 0xeee6d0);
    insideGlow.cone(L(x, y + h, z), L(x, y + h + 0.12, z), 0.035, 4, C.candle, false);
  };
  // Foyer: the organ on the north wall, three portraits on the east wall, a chandelier, a rug.
  {
    const oz = -396.95;
    box(inside, -2540.8, oz, 3.0, 0.7, U, U + 1.1, C.darkWood);
    box(inside, -2540.8, oz + 0.3, 3.2, 0.3, U + 1.1, U + 1.4, C.darkWood);
    box(inside, -2540.8, oz - 0.38, 2.4, 0.2, U + 0.85, U + 0.92, 0xe8e2d0);
    box(inside, -2540.8, oz - 0.9, 1.6, 0.4, U, U + 0.5, C.wood);
    for (let i = 0; i < 9; i++) {
      const x = -2542.1 + i * 0.32,
        h = 1.2 + (4 - Math.abs(i - 4)) * 0.28;
      inside.cylinder(L(x, U + 1.4, oz + 0.25), L(x, U + 1.4 + h, oz + 0.25), 0.1, 0.1, 6, 0x9a8a5a);
      inside.cone(L(x, U + 1.4 + h, oz + 0.25), L(x, U + 1.55 + h, oz + 0.25), 0.1, 6, 0x7a6a40);
    }
    candle(-2542.0, U + 1.4, oz - 0.2);
    candle(-2539.6, U + 1.4, oz - 0.2);
    const wall = { x: -2535 - P.wallHalf, z: 0 },
      n = { x: -1, z: 0 };
    for (const [z, h] of [
      [-402.6, 1.3],
      [-400.4, 1.6],
      [-398.2, 1.3],
    ]) {
      const at = { x: wall.x, z };
      const y0 = U + 1.35;
      onWall(inside, at, n, 0.02, rect(-0.55, 0.55, y0 - 0.1, y0 + h + 0.1), 0x9a7a2a);
      onWall(inside, at, n, 0.04, rect(-0.45, 0.45, y0, y0 + h), 0x2a2430);
      const fy = y0 + h * 0.62;
      onWall(inside, at, n, 0.05, [[-0.2, fy - 0.25], [0.2, fy - 0.25], [0.24, fy + 0.05], [0.12, fy + 0.3], [-0.12, fy + 0.3], [-0.24, fy + 0.05]], 0xb8a890);
      onWall(inside, at, n, 0.05, rect(-0.42, 0.42, y0, fy - 0.3), 0x3a2a4a);
    }
    const cx = -2539.4,
      cz = -400.5;
    inside.cylinder(L(cx, U + 2.6, cz), L(cx, U + P.upperCeiling, cz), 0.02, 0.02, 4, C.iron);
    inside.cylinder(L(cx, U + 2.55, cz), L(cx, U + 2.65, cz), 0.6, 0.6, 8, 0x6a5a3a);
    for (let i = 0; i < 6; i++) candle(cx + Math.cos((i / 6) * Math.PI * 2) * 0.55, U + 2.65, cz + Math.sin((i / 6) * Math.PI * 2) * 0.55, 0.16);
    box(inside, -2539.6, -400.6, 4.6, 2.6, U, U + 0.015, 0x6a1a22);
    box(inside, -2539.6, -400.6, 4.0, 2.0, U + 0.015, U + 0.02, 0x8a5a2a);
  }
  // Hall of doors: false doors along both walls, and candle sconces.
  {
    const door = (at: P2, n: P2, y: number) => {
      onWall(inside, at, n, 0.02, rect(-0.55, 0.55, y, y + 2.25), C.trim);
      onWall(inside, at, n, 0.04, rect(-0.45, 0.45, y, y + 2.15), shade(C.darkWood, (rand() - 0.5) * 0.4));
      onWall(inside, at, n, 0.06, rect(-0.35, -0.05, y + 1.2, y + 2.0), shade(C.darkWood, 0.2));
      onWall(inside, at, n, 0.06, rect(0.05, 0.35, y + 1.2, y + 2.0), shade(C.darkWood, 0.2));
      onWall(inside, at, n, 0.07, rect(0.28, 0.36, y + 1.0, y + 1.08), 0xc8a040);
    };
    // The south wall (the outline from A to B) slants a little: doors follow it.
    const a = { x: -2537.6, z: -409.2 },
      b = { x: -2528.3, z: -410.8 };
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const n = { x: (b.z - a.z) / len, z: -(b.x - a.x) / len };
    const nIn = n.z > 0 ? n : { x: -n.x, z: -n.z };
    for (const t of [0.2, 0.68, 0.88]) door({ x: a.x + (b.x - a.x) * t + nIn.x * P.wallHalf, z: a.z + (b.z - a.z) * t + nIn.z * P.wallHalf }, nIn, U);
    door({ x: -2538.5 + P.wallHalf, z: -406.2 }, { x: 1, z: 0 }, U);
    // The door that slams (the renderer's leaf) stands open on a black doorway.
    onWall(inside, { x: -2528.8 - P.wallHalf, z: -407.8 }, { x: -1, z: 0 }, 0.02, rect(-0.55, 0.55, U, U + 2.3), C.trim);
    onWall(inside, { x: -2528.8 - P.wallHalf, z: -407.8 }, { x: -1, z: 0 }, 0.03, rect(-0.46, 0.46, U, U + 2.17), 0x080606);
    door({ x: -2533.4, z: -404.5 - P.wallHalf }, { x: 0, z: -1 }, U);
    for (const [x, z] of [
      [-2537.2, -404.75],
      [-2532.3, -404.75],
      [-2529.2, -409.8],
    ]) {
      box(inside, x, z, 0.12, 0.12, U + 1.7, U + 1.85, 0x8a7a4a);
      candle(x, U + 1.85, z);
    }
  }
  // Dining room: the long table and its chairs, a candelabra, plates, and the witch's cauldron.
  {
    const [x0, x1, z0, z1] = P.table;
    const cx = (x0 + x1) / 2,
      cz = (z0 + z1) / 2;
    box(inside, cx, cz, x1 - x0, z1 - z0, U + 0.72, U + 0.8, C.darkWood);
    box(inside, cx, cz, x1 - x0 + 0.2, z1 - z0 + 0.2, U + 0.8, U + 0.82, 0xc8c0b0);
    for (const [dx, dz] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
      box(inside, cx + dx * ((x1 - x0) / 2 - 0.12), cz + dz * ((z1 - z0) / 2 - 0.12), 0.1, 0.1, U, U + 0.72, C.darkWood);
    for (let i = 0; i < 3; i++) {
      const z = z0 + 0.7 + i * 1.3;
      for (const s of [-1, 1]) {
        const x = cx + s * ((x1 - x0) / 2 + 0.45);
        box(inside, x, z, 0.45, 0.45, U + 0.42, U + 0.48, C.wood);
        box(inside, x + s * 0.2, z, 0.06, 0.45, U + 0.48, U + 1.25, C.wood);
        for (const dz of [-0.18, 0.18]) for (const dx of [-0.18, 0.18]) box(inside, x + dx, z + dz, 0.05, 0.05, U, U + 0.42, C.wood);
        inside.cylinder(L(cx + s * 0.55, U + 0.82, z), L(cx + s * 0.55, U + 0.84, z), 0.17, 0.17, 8, 0xe0dcd0);
      }
    }
    for (const z of [cz - 1.1, cz + 1.1]) {
      inside.cylinder(L(cx, U + 0.82, z), L(cx, U + 1.15, z), 0.04, 0.03, 5, 0x9a8a5a);
      for (const dx of [-0.18, 0, 0.18]) candle(cx + dx, U + 1.15, z, 0.18);
    }
    const c = P.cauldron;
    inside.lump(L(c.x, 0, c.z)[0], U + 0.55, L(c.x, 0, c.z)[2], c.r, 0.5, c.r, { bottom: 0x101012, top: 0x2a2a2e });
    inside.cylinder(L(c.x, U + 0.86, c.z), L(c.x, U + 0.96, c.z), c.r * 0.92, c.r * 0.95, 8, 0x1a1a1e);
    insideGlow.cylinder(L(c.x, U + 0.9, c.z), L(c.x, U + 0.93, c.z), c.r * 0.85, c.r * 0.85, 8, 0x6aff4a);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      inside.cylinder(L(c.x + Math.cos(a) * 0.45, U, c.z + Math.sin(a) * 0.45), L(c.x + Math.cos(a) * 0.3, U + 0.3, c.z + Math.sin(a) * 0.3), 0.04, 0.04, 4, C.iron);
      insideGlow.cone(L(c.x + Math.cos(a) * 0.15, U, c.z + Math.sin(a) * 0.15), L(c.x + Math.cos(a) * 0.1, U + 0.35, c.z + Math.sin(a) * 0.1), 0.12, 4, 0xff7a20, false);
    }
    // Shelves of jars on the east wall.
    box(inside, -2526.8 - P.wallHalf - 0.2, -401.6, 0.4, 2.2, U, U + 1.9, C.darkWood);
    for (let i = 0; i < 9; i++) {
      const jar = [0x6a9a4a, 0x8a4a8a, 0xb8a050, 0x4a7a9a][i % 4];
      inside.cylinder(L(-2527.15, U + 0.7 + Math.floor(i / 3) * 0.55, -402.4 + (i % 3) * 0.7), L(-2527.15, U + 0.95 + Math.floor(i / 3) * 0.55, -402.4 + (i % 3) * 0.7), 0.1, 0.09, 6, jar);
    }
  }
  // Library: shelves of books along the slanted north wall and the west wall, a desk, floating candles.
  {
    const shelf = (a: P2, b: P2, toward: P2) => {
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      let n = { x: -dz / len, z: dx / len };
      if ((toward.x - a.x) * n.x + (toward.z - a.z) * n.z < 0) n = { x: -n.x, z: -n.z };
      const a2 = { x: a.x + n.x * 0.36, z: a.z + n.z * 0.36 },
        b2 = { x: b.x + n.x * 0.36, z: b.z + n.z * 0.36 };
      obox(inside, { x: a.x + n.x * 0.18, z: a.z + n.z * 0.18 }, { x: b.x + n.x * 0.18, z: b.z + n.z * 0.18 }, U, U + 2.7, 0.18, C.darkWood);
      const mid = { x: (a2.x + b2.x) / 2, z: (a2.z + b2.z) / 2 };
      for (let row = 0; row < 5; row++) {
        const y = U + 0.15 + row * 0.5;
        onWall(inside, mid, n, 0.005, rect(-len / 2 + 0.05, len / 2 - 0.05, y - 0.04, y), C.wood);
        let u = -len / 2 + 0.08;
        while (u < len / 2 - 0.12) {
          const w = 0.05 + rand() * 0.08,
            h = 0.28 + rand() * 0.14;
          if (rand() > 0.08) {
            const book = [0x7a2a2a, 0x2a4a6a, 0x3a5a2a, 0x6a5a2a, 0x4a2a5a, 0x8a6a3a][Math.floor(rand() * 6)];
            onWall(inside, mid, n, 0.01, rect(u, u + w, y, y + h), shade(book, (rand() - 0.5) * 0.3));
          }
          u += w + 0.01;
        }
      }
    };
    const toward = { x: -2530, z: -394 };
    // Along the north wall (the outline from R toward S), inside the library.
    const ax = -2537.2,
      bx = -2525;
    const nz = (x: number) => -392.6 + ((x + 2538.3) * 10.5) / 24.6;
    shelf({ x: ax, z: nz(ax) - P.wallHalf }, { x: -2531.6, z: nz(-2531.6) - P.wallHalf }, toward);
    shelf({ x: -2529.4, z: nz(-2529.4) - P.wallHalf }, { x: bx, z: nz(bx) - P.wallHalf }, toward);
    shelf({ x: -2524.2 - P.wallHalf, z: -387.4 }, { x: -2524.2 - P.wallHalf, z: -395.8 }, toward);
    // A fireplace between the shelves, where the ghost comes through.
    const fx = -2530.5,
      fz = nz(fx) - P.wallHalf;
    box(inside, fx, fz - 0.25, 1.8, 0.5, U, U + 1.3, 0x5a5250);
    box(inside, fx, fz - 0.35, 2.1, 0.7, U + 1.3, U + 1.45, 0x3a3230);
    box(inside, fx, fz - 0.45, 1.0, 0.1, U + 0.1, U + 0.95, 0x141012);
    insideGlow.cone(L(fx - 0.2, U + 0.1, fz - 0.4), L(fx - 0.15, U + 0.6, fz - 0.4), 0.18, 4, 0x7aa8ff, false);
    insideGlow.cone(L(fx + 0.2, U + 0.1, fz - 0.4), L(fx + 0.15, U + 0.5, fz - 0.4), 0.16, 4, 0x5a88ff, false);
    // The desk and its chair.
    box(inside, -2535.4, -393.8, 1.5, 0.8, U + 0.72, U + 0.8, C.wood);
    box(inside, -2535.4, -393.8, 1.4, 0.7, U, U + 0.72, C.darkWood);
    candle(-2535.9, U + 0.8, -393.6);
    box(inside, -2534.8, -393.7, 0.3, 0.4, U + 0.8, U + 0.84, 0xd8d0b8);
    for (let i = 0; i < 5; i++) candle(-2533.5 + i * 1.9, U + 2.0 + (i % 2) * 0.35, -393.5 + (i % 3) * 0.6, 0.18);
  }
  // Cellar stair: cobwebs and a bare bulb for the strobe (drawn by the renderer).
  // Crypt: stone columns, a sarcophagus, coffins, purple lamps, and the skeleton's standing coffin.
  {
    for (const [x, z] of [
      [-2522.6, -409.2],
      [-2522.6, -404.2],
    ])
      inside.cylinder(L(x, D, z), L(x, D + P.lowerCeiling, z), 0.28, 0.24, 8, 0x77736c);
    box(inside, -2520.4, -401.3, 1.0, 2.2, D, D + 0.85, 0x6a6660);
    box(inside, -2520.4, -401.3, 1.15, 2.35, D + 0.85, D + 1.0, 0x7a7670);
    for (const [x, z, yaw] of [
      [-2527.4, -413.6, 0.2],
      [-2522.9, -413.2, -0.3],
    ]) {
      box(inside, x, z, 0.75, 1.9, D, D + 0.5, C.darkWood, yaw);
      box(inside, x, z, 0.65, 1.8, D + 0.5, D + 0.58, C.wood, yaw);
    }
    const sk = P.skeleton;
    // The standing coffin, its lid fallen beside it.
    box(inside, sk.x, sk.z - 0.75, 1.5, 0.2, D, D + 3.5, C.darkWood);
    box(inside, sk.x - 0.8, sk.z - 0.45, 0.15, 0.7, D, D + 3.5, C.darkWood);
    box(inside, sk.x + 0.8, sk.z - 0.45, 0.15, 0.7, D, D + 3.5, C.darkWood);
    box(inside, sk.x + 1.3, sk.z + 0.1, 1.5, 0.12, D, D + 0.12, C.wood, 0.3);
    for (const [x, z] of [
      [-2527.6, -408.0],
      [-2519.2, -410.8],
      [-2519.2, -400.0],
      [-2523.4, -416.2],
    ]) {
      box(inside, x, z, 0.3, 0.3, D, D + 0.9, 0x5a5650);
      candle(x - 0.06, D + 0.9, z);
      candle(x + 0.07, D + 0.9, z + 0.05, 0.3);
      insideGlow.blob(L(x, 0, z)[0], D + 2.8, L(x, 0, z)[2], 0.12, 0.12, 0.12, 0xc080ff, 4);
    }
  }
  return { shell, shellGlow, inside, insideGlow };
}

/** The part of a ring inside a rectangle [x0, x1, z0, z1] (Sutherland–Hodgman). */
function clipRing(ring: Point[], [x0, x1, z0, z1]: [number, number, number, number]): Point[] {
  let out = ring;
  const cut = (inside: (p: Point) => boolean, cross: (a: Point, b: Point) => Point) => {
    const input = out;
    out = [];
    for (let i = 0; i < input.length; i++) {
      const a = input[(i + input.length - 1) % input.length],
        b = input[i];
      if (inside(b)) {
        if (!inside(a)) out.push(cross(a, b));
        out.push(b);
      } else if (inside(a)) out.push(cross(a, b));
    }
  };
  const atX = (x: number) => (a: Point, b: Point) => ({ x, z: a.z + ((b.z - a.z) * (x - a.x)) / (b.x - a.x) });
  const atZ = (z: number) => (a: Point, b: Point) => ({ x: a.x + ((b.x - a.x) * (z - a.z)) / (b.z - a.z), z });
  cut((p) => p.x >= x0, atX(x0));
  cut((p) => p.x <= x1, atX(x1));
  cut((p) => p.z >= z0, atZ(z0));
  cut((p) => p.z <= z1, atZ(z1));
  return out;
}

/** The slamming door in the hall of doors: a leaf hinged at its left edge (x 0), 0.9 m wide. */
export function hauntedDoorLeaf(): MeshData {
  const m = new MeshData();
  m.box(0.45, 1.075, 0, 0.9, 2.15, 0.06, C.darkWood);
  m.box(0.45, 1.6, 0.04, 0.7, 0.7, 0.02, shade(C.darkWood, 0.2));
  m.box(0.45, 0.6, 0.04, 0.7, 0.7, 0.02, shade(C.darkWood, 0.2));
  m.box(0.78, 1.05, 0.06, 0.06, 0.06, 0.06, 0xc8a040);
  return m;
}

/** A sheet ghost, about 2 m tall, hollow-eyed, its hem trailing: drawn see-through. */
export function hauntedGhost(): MeshData {
  const m = new MeshData();
  const rings: Vec3[][] = [];
  const profile: [number, number][] = [
    [2.05, 0.02],
    [1.95, 0.22],
    [1.75, 0.34],
    [1.4, 0.38],
    [0.9, 0.44],
    [0.4, 0.55],
    [0.05, 0.62],
  ];
  for (const [y, r] of profile) {
    rings.push(Array.from({ length: 10 }, (_, i) => {
      const a = (i / 10) * Math.PI * 2;
      const wave = y < 0.3 ? Math.sin(a * 3) * 0.08 : 0;
      return [Math.cos(a) * r, y + wave, Math.sin(a) * r * 0.85] as Vec3;
    }).reverse());
  }
  m.tube(rings, { bottom: 0xb8c8e8, top: 0xf4f8ff }, { caps: true });
  m.box(-0.13, 1.72, -0.31, 0.11, 0.16, 0.06, 0x101018);
  m.box(0.13, 1.72, -0.31, 0.11, 0.16, 0.06, 0x101018);
  m.box(0, 1.45, -0.36, 0.16, 0.2, 0.06, 0x101018);
  return m;
}

/** One soft puff of the mist spilling from the front door. */
export function hauntedMistPuff(): MeshData {
  const m = new MeshData();
  m.blob(0, 0.2, 0, 1, 0.3, 1, { bottom: 0x262c36, top: 0x363e4c }, 8);
  return m;
}

/** The candy jackpot bowl, heaped with wrapped candy. */
export function hauntedCandyBowl(): MeshData {
  const m = new MeshData();
  m.cylinder([0, 0, 0], [0, 0.18, 0], 0.16, 0.3, 8, 0xd06a18);
  const rand = seeded(31);
  for (let i = 0; i < 14; i++) {
    const a = rand() * Math.PI * 2,
      r = rand() * 0.22;
    m.box(Math.cos(a) * r, 0.2 + rand() * 0.06, Math.sin(a) * r, 0.08, 0.04, 0.05, [0xe83a3a, 0xf2d030, 0x7a4a2a, 0x3a8ae8, 0xf27aa8][i % 5]);
  }
  return m;
}

/** The portraits' eyes in the foyer, glowing red when the organ starts. */
export function hauntedPortraitEyes(): MeshData {
  const m = new MeshData();
  for (const [z, h] of [
    [-402.6, 1.3],
    [-400.4, 1.6],
    [-398.2, 1.3],
  ]) {
    const y = hauntedPlan.upper + 1.35 + h * 0.62 + 0.08;
    for (const dz of [-0.08, 0.08]) {
      const x = -2535 - hauntedPlan.wallHalf - 0.07;
      m.polygon(orientToward([[x, y - 0.03, z + dz - 0.035], [x, y - 0.03, z + dz + 0.035], [x, y + 0.03, z + dz + 0.035], [x, y + 0.03, z + dz - 0.035]], [x - 1, y, z]), 0xff2a1a);
    }
  }
  return m;
}
