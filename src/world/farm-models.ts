// The Bolinas farm's models (specs/52-autumn.md#r6--the-bolinas-farm), as MeshData: ribbed
// pumpkins of four varieties with curly stems, vine rows, the corn maze's stalks (one merged
// draw, with plain boxes for the distance), its punch stations and lookout, the farm stand,
// hay bales, the chunkin' cannon, its targets, and the lot's cars.
import { bolinasRules, pumpkinColor, type CornMaze, type MazeWall, type PumpkinVariety } from '../gameplay/bolinas-patch';
import { chunkinRules, chunkinTargets } from '../gameplay/chunkin';
import { specs, type CarSpec, type ModelId } from '../gameplay/vehicles';
import { MeshData, mix, shade, type Color, type Gradient, type Vec3 } from './lowpoly';
import { carModel } from './models/vehicles';

const hash = (n: number) => {
  let x = (n ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 0x100000000;
};

/** A copy of `mesh` turned by `yaw` (positive turns left) and moved to (x, y, z). */
export function placedMesh(mesh: MeshData, x: number, y: number, z: number, yaw = 0, pitch = 0, roll = 0) {
  const cy = Math.cos(yaw),
    sy = Math.sin(yaw);
  const cp = Math.cos(pitch),
    sp = Math.sin(pitch);
  const cr = Math.cos(roll),
    sr = Math.sin(roll);
  const turn = ([px, py, pz]: Vec3): Vec3 => {
    // Roll about z, pitch about x, then yaw about y.
    const rx = px * cr - py * sr,
      ry = px * sr + py * cr;
    const qy = ry * cp - pz * sp,
      qz = ry * sp + pz * cp;
    return [rx * cy + qz * sy, qy, -rx * sy + qz * cy];
  };
  return new MeshData().append(
    mesh,
    (p) => {
      const q = turn(p);
      return [q[0] + x, q[1] + y, q[2] + z];
    },
    turn,
  );
}

// ---------------------------------------------------------------------------------------
// Pumpkins

const pumpkinShapes: Record<PumpkinVariety, { h: number; rib: number; dimple: number; stem: Color }> = {
  field: { h: 0.86, rib: 0.08, dimple: 0.16, stem: 0x5e6a30 },
  cinderella: { h: 0.56, rib: 0.12, dimple: 0.2, stem: 0x4f5c2a },
  lumina: { h: 0.8, rib: 0.06, dimple: 0.14, stem: 0x7d8458 },
  jarrahdale: { h: 0.62, rib: 0.11, dimple: 0.18, stem: 0x6b6a3e },
};

/**
 * A pumpkin of `variety`, unit radius across, its bottom at y = -0.88 (so it sits on the ground
 * drawn at its radius × 0.88): a turned body of eight lobes with creases between them, a dimple
 * at the top and a curly stem.
 */
export function pumpkinMesh(variety: PumpkinVariety): MeshData {
  const { h, rib, dimple, stem } = pumpkinShapes[variety];
  const color = pumpkinColor(variety);
  const sides = 24;
  const ring = (theta: number): Vec3[] =>
    Array.from({ length: sides }, (_, k) => {
      const phi = (k / sides) * Math.PI * 2;
      // Every third vertex is a crease between lobes.
      const groove = k % 3 === 0 ? 1 : 0.12;
      const s = Math.sin(theta);
      const r = s * (1 - rib * groove * Math.sqrt(s));
      return [Math.cos(phi) * r, Math.cos(theta) * h, Math.sin(phi) * r];
    });
  const inner = (r: number, y: number): Vec3[] =>
    Array.from({ length: sides }, (_, k) => {
      const phi = (k / sides) * Math.PI * 2;
      return [Math.cos(phi) * r, y, Math.sin(phi) * r];
    });
  const thetas = [0.13, 0.24, 0.36, 0.5, 0.64, 0.77, 0.88].map((t) => t * Math.PI);
  const rings = [inner(dimple, Math.cos(thetas[0]) * h - 0.08), ...thetas.map(ring), inner(0.2, Math.cos(thetas[thetas.length - 1]) * h - 0.04)];
  const bottom = rings[rings.length - 1][0][1];
  const lift = -0.88 - bottom;
  for (const r of rings) for (const p of r) p[1] += lift;
  const body: Gradient = { bottom: shade(color, variety === 'lumina' ? -0.12 : -0.3), top: shade(color, 0.1) };
  const crease: Gradient = { bottom: shade(color, variety === 'lumina' ? -0.2 : -0.4), top: shade(color, -0.06) };
  const m = new MeshData();
  m.tube(rings, (_segment, side) => (side % 3 === 0 || side % 3 === 2 ? crease : body));
  m.smooth(48);
  // A curly stem: up out of the dimple and over in a hook.
  const top = rings[0][0][1] + 0.02;
  const path: Vec3[] = [
    [0, top - 0.02, 0],
    [0.01, top + 0.1, 0],
    [0.04, top + 0.2, 0.01],
    [0.1, top + 0.26, 0.02],
    [0.16, top + 0.24, 0.03],
    [0.19, top + 0.18, 0.03],
  ];
  const stemRings = path.map((c, i): Vec3[] => {
    const r = 0.075 - i * 0.008;
    return Array.from({ length: 5 }, (_, k) => {
      const a = (k / 5) * Math.PI * 2;
      return [c[0] + Math.cos(a) * r, c[1], c[2] + Math.sin(a) * r];
    });
  });
  m.tube(stemRings, { bottom: shade(stem, -0.2), top: shade(stem, 0.15) });
  return m;
}

/** A smashed pumpkin: rind shards and flesh splattered flat, unit radius. */
export function smashedPumpkinMesh(variety: PumpkinVariety): MeshData {
  const color = pumpkinColor(variety);
  const flesh = variety === 'lumina' ? 0xf0b44a : 0xf2a83a;
  const m = new MeshData();
  m.lump(0, 0.04, 0, 1.15, 0.06, 0.95, { bottom: shade(flesh, -0.2), top: flesh });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    const d = 0.55 + (i % 3) * 0.25;
    m.lump(Math.cos(a) * d, 0.1, Math.sin(a) * d, 0.32, 0.12, 0.22, { bottom: shade(color, -0.25), top: shade(color, 0.05) });
  }
  for (let i = 0; i < 5; i++) m.box(Math.cos(i * 2.1) * 0.4, 0.07, Math.sin(i * 2.1) * 0.35, 0.1, 0.03, 0.06, 0xf4ead0);
  return m;
}

/** The patch's vines: low leafy strips along each row. */
export function vineRowsMesh(groundAt: (x: number, z: number) => number): MeshData {
  const m = new MeshData();
  const { x0, z0, rows, perRow, dx, dz } = bolinasRules.patch;
  const greens: Gradient[] = [
    { bottom: 0x2c4f1e, top: 0x5f8a34 },
    { bottom: 0x35571f, top: 0x74923a },
    { bottom: 0x4a5a22, top: 0x9a9a3c },
  ];
  let n = 0;
  for (let r = 0; r < rows; r++) {
    const z = z0 + r * dz;
    const xa = x0 - 1.4,
      xb = x0 + (perRow - 1) * dx + 1.4;
    // The vine itself, then its leaves.
    for (let x = xa; x < xb; x += 6) {
      const x1 = Math.min(xb, x + 6);
      m.box((x + x1) / 2, groundAt((x + x1) / 2, z) + 0.03, z, x1 - x, 0.06, 0.07, 0x3f5a24);
    }
    for (let x = xa; x < xb; x += 0.62) {
      const j = hash(n++ * 7 + 3);
      const px = x + (j - 0.5) * 0.3,
        pz = z + (hash(n * 13) - 0.5) * 0.7;
      m.lump(px, groundAt(px, pz) + 0.07, pz, 0.3 + j * 0.12, 0.08, 0.26, greens[n % 3]);
    }
  }
  return m;
}

// ---------------------------------------------------------------------------------------
// The corn maze

/** The maze's walls joined into straight runs, cut into pieces of at most `piece` m (to follow the ground). */
export function mazeRuns(maze: CornMaze, piece = 6): MazeWall[] {
  const key = (n: number) => Math.round(n * 100);
  const across = new Map<number, [number, number][]>();
  const down = new Map<number, [number, number][]>();
  for (const w of maze.walls) {
    if (Math.abs(w.z1 - w.z2) < 1e-6) {
      const k = key(w.z1);
      if (!across.has(k)) across.set(k, []);
      across.get(k)!.push([Math.min(w.x1, w.x2), Math.max(w.x1, w.x2)]);
    } else {
      const k = key(w.x1);
      if (!down.has(k)) down.set(k, []);
      down.get(k)!.push([Math.min(w.z1, w.z2), Math.max(w.z1, w.z2)]);
    }
  }
  const out: MazeWall[] = [];
  const join = (spans: [number, number][], emit: (a: number, b: number) => void) => {
    spans.sort((p, q) => p[0] - q[0]);
    let [a, b] = spans[0];
    for (let i = 1; i <= spans.length; i++) {
      const s = spans[i];
      if (s && s[0] <= b + 1e-6) b = Math.max(b, s[1]);
      else {
        const n = Math.max(1, Math.ceil((b - a) / piece - 1e-6));
        for (let k = 0; k < n; k++) emit(a + ((b - a) * k) / n, a + ((b - a) * (k + 1)) / n);
        if (s) [a, b] = s;
      }
    }
  };
  for (const [k, spans] of across) join(spans, (a, b) => out.push({ x1: a, z1: k / 100, x2: b, z2: k / 100 }));
  for (const [k, spans] of down) join(spans, (a, b) => out.push({ x1: k / 100, z1: a, x2: k / 100, z2: b }));
  return out;
}

/**
 * The maze's walls of late-season corn. 'near': a dense hedge core with tapered stalks along
 * both faces, each with two leaf blades and a tassel, merged into one draw of at most 60k
 * triangles. 'far': each piece of wall a plain box (beyond 150 m).
 */
export function cornMazeMesh(maze: CornMaze, groundAt: (x: number, z: number) => number, detail: 'near' | 'far'): MeshData {
  const m = new MeshData();
  const h = maze.wallHeight;
  const half = maze.wallHalf;
  const core: Gradient = { bottom: 0x2a3014, top: 0x6e6a2c };
  const stalkColors = [0xa8984a, 0x93934a, 0xb9a65a, 0x88903f];
  const leafColors: Gradient[] = [
    { bottom: 0x7d8a3c, top: 0xc2ae5c },
    { bottom: 0x6f8236, top: 0xa9a24e },
    { bottom: 0x9a8f48, top: 0xd4bc6a },
  ];
  const tassel = 0xe2c46e;
  let n = 0;
  for (const w of mazeRuns(maze)) {
    const mx = (w.x1 + w.x2) / 2,
      mz = (w.z1 + w.z2) / 2;
    const len = Math.hypot(w.x2 - w.x1, w.z2 - w.z1);
    const alongX = Math.abs(w.x2 - w.x1) > Math.abs(w.z2 - w.z1);
    const gy = Math.min(groundAt(w.x1, w.z1), groundAt(w.x2, w.z2), groundAt(mx, mz));
    const ends = half;
    if (detail === 'far') {
      m.box(mx, gy + h / 2 - 0.25, mz, alongX ? len + ends : half * 2, h + 0.5, alongX ? half * 2 : len + ends, { bottom: 0x5a5a2a, top: 0xb8a656 }, [0.8, 0.8]);
      continue;
    }
    const coreH = h * 0.72;
    m.box(mx, gy + coreH / 2 - 0.25, mz, alongX ? len + ends * 0.8 : half * 0.9, coreH + 0.5, alongX ? half * 0.9 : len + ends * 0.8, core, [alongX ? 1 : 0.4, alongX ? 0.4 : 1]);
    // Stalks along both faces, alternating sides.
    const count = Math.max(2, Math.round(len / 0.6));
    for (let i = 0; i < count; i++) {
      const j = hash(n++ * 31 + 7);
      const t = (i + 0.5) / count;
      const side = i % 2 ? 1 : -1;
      const off = side * half * (0.5 + j * 0.5);
      const x = w.x1 + (w.x2 - w.x1) * t + (alongX ? 0 : off);
      const z = w.z1 + (w.z2 - w.z1) * t + (alongX ? off : 0);
      const y = groundAt(x, z) - 0.05;
      const tall = h * (0.88 + j * 0.16);
      // Leaning a little outward, more at the top.
      const lx = alongX ? 0 : side * 0.12 * j,
        lz = alongX ? side * 0.12 * j : 0;
      const topP: Vec3 = [x + lx, y + tall, z + lz];
      m.cylinder([x, y, z], topP, 0.07, 0.025, 3, stalkColors[n % stalkColors.length]);
      // Two long leaf blades arching out from the stalk and drooping at their tips: a broad base
      // (two triangles) bent down into a pointed tip (one), both faces, so the wall reads as corn.
      for (const [frac, turn] of [
        [0.45, 0.7],
        [0.72, -0.8],
      ] as const) {
        const by = y + tall * frac;
        const reach = 0.55 + j * 0.25;
        // Out from the face, swung along it by `turn`.
        const ox = alongX ? turn * reach * 0.7 : side * reach,
          oz = alongX ? side * reach : turn * reach * 0.7;
        const wx = alongX ? 0.06 : 0,
          wz = alongX ? 0 : 0.06;
        const color = leafColors[(n + (turn > 0 ? 1 : 0)) % leafColors.length];
        const b1: Vec3 = [x - wx, by, z - wz];
        const b2: Vec3 = [x + wx, by + 0.05, z + wz];
        const m1: Vec3 = [x + ox * 0.55 - wx, by + 0.16, z + oz * 0.55 - wz];
        const m2: Vec3 = [x + ox * 0.55 + wx, by + 0.2, z + oz * 0.55 + wz];
        const tip: Vec3 = [x + ox, by - 0.18 - j * 0.12, z + oz];
        const dim = shade(color.top, -0.12);
        m.polygon([b1, b2, m2], [color.bottom, color.bottom, color.top]);
        m.polygon([b1, m2, m1], [color.bottom, color.top, color.top]);
        m.polygon([m1, m2, tip], [color.top, color.top, dim]);
        m.polygon([b2, b1, m2], [color.bottom, color.bottom, color.top]);
        m.polygon([m2, b1, m1], [color.top, color.bottom, color.top]);
        m.polygon([m2, m1, tip], [color.top, color.top, dim]);
      }
      // The tassel: two thin splayed spikes, not a cone.
      for (const k of [-1, 1]) {
        const tx = alongX ? k * 0.08 : side * 0.05,
          tz = alongX ? side * 0.05 : k * 0.08;
        const t0: Vec3 = [topP[0] - 0.02, topP[1], topP[2]],
          t1: Vec3 = [topP[0] + 0.02, topP[1], topP[2]],
          t2: Vec3 = [topP[0] + tx, topP[1] + 0.2, topP[2] + tz];
        m.polygon([t0, t1, t2], [tassel, tassel, shade(tassel, 0.12)]);
        m.polygon([t1, t0, t2], [tassel, tassel, shade(tassel, 0.12)]);
      }
    }
  }
  return m;
}

/** The maze's gate arch, its punch stations, and the lookout in the middle clearing. */
export function mazePropsMesh(maze: CornMaze, groundAt: (x: number, z: number) => number): MeshData {
  const m = new MeshData();
  const wood = 0x7a5432,
    dark = 0x5a3c22;
  // Gate arch on the east opening, with a banner.
  const ex = maze.x0 + maze.cols * maze.cellSize;
  const ez = maze.entrance.z;
  const egy = groundAt(ex, ez);
  for (const s of [-1.45, 1.45]) m.box(ex, egy + 1.6, ez + s, 0.22, 3.6, 0.22, dark);
  m.box(ex + 0.05, egy + 3.3, ez, 0.3, 0.55, 3.4, 0xb8481c);
  m.box(ex + 0.22, egy + 3.3, ez, 0.04, 0.3, 2.6, 0xf2d48a);
  // Punch stations: a post with a colored board showing its number in pips, and a punch on a chain.
  const boards = [0xc8402a, 0x2f6fb4, 0xe0b52a, 0x3f8a3c, 0x7a4aa0];
  for (const s of maze.stations) {
    const gy = groundAt(s.x, s.z);
    const station = new MeshData();
    station.box(0, 0.65, 0, 0.12, 1.3, 0.12, dark);
    station.box(0, 1.35, -0.08, 0.62, 0.5, 0.06, boards[s.id % boards.length]);
    for (let k = 0; k <= s.id; k++) station.box(-0.2 + k * 0.1, 1.42, -0.115, 0.06, 0.06, 0.02, 0xf6efe0);
    station.box(0.2, 1.08, -0.11, 0.1, 0.08, 0.05, 0x9a9ea4);
    m.append(placedMesh(station, s.x, gy, s.z, s.yaw));
  }
  // The lookout: a deck on four posts with a rail, and its steps up from the east.
  const { half, height, stairs, stairWidth, steps } = bolinasRules.maze.platform;
  const cx = maze.center.x,
    cz = maze.center.z;
  const gy = groundAt(cx, cz);
  m.box(cx, gy + height - 0.08, cz, half * 2, 0.16, half * 2, 0x9a7048);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.box(cx + sx * (half - 0.08), gy + (height + 1.05) / 2, cz + sz * (half - 0.08), 0.14, height + 1.05, 0.14, dark);
  // Skirt boards round its sides, and the rail (open at the top of the steps).
  for (const s of [-1, 1]) {
    m.box(cx, gy + height * 0.5, cz + s * half, half * 2, height * 0.9, 0.05, wood, [1, 1]);
    m.box(cx - half, gy + height * 0.5, cz + s * 0.3, 0.05, height * 0.9, half * 2 - 0.6, wood);
    m.box(cx, gy + height + 0.95, cz + s * (half - 0.08), half * 2, 0.08, 0.08, wood);
    m.box(cx - half + 0.08, gy + height + 0.95, cz + s * 0.6, 0.08, 0.08, half - 0.1, wood);
    m.box(cx + half - 0.08, gy + height + 0.95, cz + s * (half * 0.5 + 0.3), 0.08, 0.08, half - stairWidth / 2, wood);
  }
  for (let k = 1; k <= steps; k++) {
    const top = (height * k) / (steps + 1);
    const x = cx + half + stairs * (1 - (k - 0.5) / steps);
    m.box(x, gy + top / 2, cz, stairs / steps + 0.02, top, stairWidth, k % 2 ? 0x8c6440 : 0x96704a);
  }
  return m;
}

// ---------------------------------------------------------------------------------------
// The stand, the scarecrow, hay

export function farmStandMesh(): MeshData {
  const m = new MeshData();
  const wood = 0x875e38;
  const darkWood = 0x5c3e24;
  const awningA = 0xc94222;
  const awningB = 0xf2dfc0;
  // Counter & side shelving.
  m.box(0, 0.55, 0, 5.2, 1.1, 1.5, wood);
  m.box(0, 1.13, 0, 5.4, 0.08, 1.7, darkWood);
  for (const sx of [-2.45, 2.45]) for (const sz of [-0.68, 0.68]) m.box(sx, 1.45, sz, 0.16, 2.9, 0.16, darkWood);
  // Striped awning.
  for (let i = 0; i < 6; i++) m.box(-2.3 + i * 0.92, 2.96, 0, 0.92, 0.16, 2.3, i % 2 === 0 ? awningA : awningB);
  // A sign board over the front, and crates of small pumpkins and gourds on the counter.
  m.box(0, 2.62, 0.95, 2.6, 0.42, 0.06, 0x2f2a24);
  m.box(0, 2.62, 0.99, 2.3, 0.08, 0.02, 0xf2e6c8);
  for (const [x, c] of [
    [-1.6, 0xe07a24],
    [-0.4, 0xd8c060],
    [0.8, 0xe8e0c8],
  ] as const) {
    m.box(x, 1.32, 0.1, 0.9, 0.3, 0.6, 0x9a7044);
    for (let k = 0; k < 4; k++) m.lump(x - 0.28 + (k % 2) * 0.56, 1.52, 0.1 - 0.15 + Math.floor(k / 2) * 0.3, 0.16, 0.12, 0.16, { bottom: shade(c, -0.25), top: c });
  }
  // Weighing scale in front of the stand's south-east corner, with its dial.
  m.box(2.3, 0.08, 2.1, 2.2, 0.16, 2.2, 0x62666b);
  m.box(2.3, 0.18, 2.1, 1.9, 0.05, 1.9, 0x8d9298);
  m.box(3.3, 0.7, 2.1, 0.1, 1.2, 0.1, 0x4a4e52);
  m.cylinder([3.3, 1.35, 1.98], [3.3, 1.35, 2.04], 0.22, 0.22, 10, 0xf2f0e8);
  return m;
}

export function scarecrowMesh(): MeshData {
  const m = new MeshData();
  m.box(0, 1.25, 0, 0.12, 2.5, 0.12, 0x5d4126);
  m.box(0, 1.68, 0, 1.85, 0.1, 0.1, 0x5d4126);
  // Plaid flannel shirt & denim overalls, straw at the cuffs and hem.
  m.box(0, 1.45, 0, 0.58, 0.72, 0.28, 0xb53a28);
  m.box(0, 1.45, 0.145, 0.58, 0.06, 0.01, 0x6a1e14);
  m.box(0, 0.96, 0, 0.46, 0.44, 0.26, 0x35537a);
  for (const sx of [-0.88, 0.88]) m.box(sx, 1.66, 0, 0.28, 0.18, 0.16, 0xd8b454);
  m.cone([-0.12, 0.74, 0], [-0.14, 0.5, 0.02], 0.1, 5, 0xd8b454);
  m.cone([0.12, 0.74, 0], [0.14, 0.5, -0.02], 0.1, 5, 0xd8b454);
  // Burlap head & wide straw hat.
  m.lump(0, 2.04, 0, 0.22, 0.24, 0.22, { bottom: 0xb99658, top: 0xd8b878 });
  m.cone([0, 2.24, 0], [0, 2.66, 0], 0.26, 7, 0x6e5128);
  m.cylinder([0, 2.22, 0], [0, 2.27, 0], 0.46, 0.48, 8, 0x7b5c30);
  return m;
}

/** A hay bale, 1.75 × 0.9 × 1.05 m, its bottom at y = 0, with two strings round it. */
export function hayBaleMesh(): MeshData {
  const m = new MeshData();
  m.box(0, 0.45, 0, 1.75, 0.9, 1.05, { bottom: 0xb48c38, top: 0xe2c060 }, [0.97, 0.94]);
  m.box(-0.42, 0.45, 0, 0.05, 0.92, 1.07, 0x8a6a2a);
  m.box(0.42, 0.45, 0, 0.05, 0.92, 1.07, 0x8a6a2a);
  for (let k = 0; k < 5; k++) m.box(-0.7 + k * 0.35, 0.91, (k % 2) * 0.3 - 0.15, 0.12, 0.03, 0.35, 0xe8cf7a);
  return m;
}

// ---------------------------------------------------------------------------------------
// The chunkin' cannon and its field

/** The cannon's trailer, air tank, trunnion and crate, in the cannon's frame (trunnion at x = z = 0, ground y = 0, -z ahead). */
export function cannonBaseMesh(): MeshData {
  const m = new MeshData();
  const steel = 0x556064,
    dark = 0x2c3034,
    paint = 0x3f6e3a,
    rust = 0x8a4a2a;
  const py = chunkinRules.pivotHeight;
  // Trailer frame, deck, wheels and tongue.
  m.box(0, 0.72, 0.6, 1.9, 0.16, 5.2, paint);
  for (const s of [-1, 1]) m.box(s * 0.85, 0.58, 0.6, 0.12, 0.18, 5.2, dark);
  for (const s of [-1, 1]) {
    m.cylinder([s * 1.0, 0.45, 0.8], [s * 1.32, 0.45, 0.8], 0.45, 0.45, 12, 0x1e1f20);
    m.cylinder([s * 1.04, 0.45, 0.8], [s * 1.34, 0.45, 0.8], 0.24, 0.24, 8, 0xc8c2b0);
  }
  m.box(0, 0.6, 3.9, 0.16, 0.14, 1.6, dark);
  m.cylinder([0, 0.6, 4.7], [0, 0.6, 4.8], 0.08, 0.08, 6, steel);
  // Jack stands at the front corners.
  for (const s of [-1, 1]) m.box(s * 0.8, 0.32, -1.8, 0.14, 0.64, 0.14, dark);
  // Trunnion A-frames up to the barrel's pivot.
  for (const s of [-1, 1]) {
    m.cylinder([s * 0.36, 0.8, -0.6], [s * 0.36, py, 0], 0.07, 0.06, 5, steel);
    m.cylinder([s * 0.36, 0.8, 0.6], [s * 0.36, py, 0], 0.07, 0.06, 5, steel);
  }
  m.cylinder([-0.42, py, 0], [0.42, py, 0], 0.08, 0.08, 6, dark);
  // The air tank along the right side, with a gauge and a valve wheel, and a compressor.
  m.cylinder([0.72, 1.12, 0.2], [0.72, 1.12, 3.0], 0.36, 0.36, 12, { bottom: shade(rust, -0.2), top: 0xb0562e });
  m.lump(0.72, 1.12, 0.2, 0.36, 0.36, 0.14, rust);
  m.lump(0.72, 1.12, 3.0, 0.36, 0.36, 0.14, rust);
  m.cylinder([0.72, 1.48, 1.6], [0.72, 1.62, 1.6], 0.05, 0.05, 6, steel);
  m.cylinder([0.72, 1.7, 1.52], [0.72, 1.7, 1.68], 0.14, 0.14, 10, 0xf2f0e8);
  m.cylinder([0.3, 1.0, 2.6], [0.3, 1.2, 2.6], 0.03, 0.03, 4, steel);
  m.cylinder([0.18, 1.22, 2.6], [0.42, 1.22, 2.6], 0.14, 0.14, 8, 0xc83226);
  m.box(-0.5, 1.05, 2.7, 0.7, 0.6, 0.8, 0xd0a030);
  m.box(-0.5, 1.4, 2.7, 0.5, 0.1, 0.5, dark);
  // An air hose from the tank to the breech.
  m.cylinder([0.72, 1.3, 0.4], [0.2, 1.45, 0.9], 0.04, 0.04, 4, 0x1e1f20);
  // The crate of six at the breech.
  const { x: cx, z: cz } = chunkinRules.crate;
  m.box(cx, 0.25, cz, 1.45, 0.5, 1.0, { bottom: 0x6a4a2a, top: 0xa07446 });
  for (const s of [-1, 1]) m.box(cx, 0.5, cz + s * 0.47, 1.48, 0.06, 0.06, 0x5a3c22);
  return m;
}

/** The barrel, pivoted at the origin and pointing along -z: breech behind, muzzle 5.4 m ahead. */
export function cannonBarrelMesh(): MeshData {
  const m = new MeshData();
  const steel: Gradient = { bottom: 0x3a4246, top: 0x7a868c };
  m.cylinder([0, 0, 1.2], [0, 0, -chunkinRules.muzzle], 0.2, 0.17, 12, steel);
  m.cylinder([0, 0, 1.25], [0, 0, 0.35], 0.32, 0.32, 12, { bottom: 0x2e3438, top: 0x5c666c });
  m.cylinder([0, 0, 1.3], [0, 0, 1.22], 0.26, 0.26, 12, 0x24282a);
  for (const z of [-1.2, -2.6, -4.0]) m.cylinder([0, 0, z + 0.06], [0, 0, z - 0.06], 0.21, 0.21, 12, 0x2c3236);
  m.cylinder([0, 0, -chunkinRules.muzzle + 0.12], [0, 0, -chunkinRules.muzzle - 0.02], 0.23, 0.23, 12, 0x24282a);
  // A trigger valve and handle at the breech.
  m.box(0, 0.38, 0.9, 0.16, 0.18, 0.2, 0xc83226);
  m.box(-0.3, 0.05, 0.9, 0.36, 0.05, 0.05, 0x24282a);
  return m;
}

/** A ring of hay bales of `radius` m with a numbered flag in the middle, its ground at y = 0. */
export function hayRingMesh(radius: number, flag: Color): MeshData {
  const m = new MeshData();
  const bale = hayBaleMesh();
  const count = Math.max(8, Math.round((Math.PI * 2 * radius) / 1.9));
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    m.append(placedMesh(bale, Math.cos(a) * radius, 0, Math.sin(a) * radius, -a + Math.PI / 2));
  }
  m.box(0, 2, 0, 0.08, 4, 0.08, 0xe8e4dc);
  m.box(0.45, 3.7, 0, 0.8, 0.5, 0.03, flag);
  return m;
}

/** An old rusted junk car sunk on its rims in the field, ground at y = 0. */
export function junkCarMesh(): MeshData {
  const spec = specs.sedan as CarSpec;
  const model = carModel(spec, 0x7a4a2e);
  const m = new MeshData();
  const rusty = new MeshData().append(model.body);
  // Patches of rust and faded paint.
  for (let i = 0; i < rusty.colors.length; i += 4) {
    const t = hash(i * 3) * 0.5;
    const c = mix((rusty.colors[i] << 16) | (rusty.colors[i + 1] << 8) | rusty.colors[i + 2], 0x6a3a20, t);
    rusty.colors[i] = (c >> 16) & 255;
    rusty.colors[i + 1] = (c >> 8) & 255;
    rusty.colors[i + 2] = c & 255;
  }
  m.append(placedMesh(rusty, 0, -0.32, 0, 0, 0.04, 0.05));
  for (const w of model.wheels.slice(0, 2)) m.append(model.wheel, ([x, y, z]) => [x + w.position[0], y + w.position[1] - 0.3, z + w.position[2]]);
  return m;
}

/** A distance board on a post: a white board with `marks` black bands (one per 50 m). */
export function distanceBoardMesh(marks: number): MeshData {
  const m = new MeshData();
  m.box(0, 0.8, 0, 0.1, 1.6, 0.1, 0x5c3e24);
  m.box(0, 1.55, 0, 0.9, 0.5, 0.05, 0xf2f0e8);
  for (let k = 0; k < marks; k++) m.box(-0.32 + k * 0.16, 1.55, 0.03, 0.08, 0.36, 0.02, 0x24282a);
  return m;
}

/** The field's targets and distance boards, placed in the world (one static mesh). */
export function chunkinFieldMesh(groundAt: (x: number, z: number) => number): MeshData {
  const m = new MeshData();
  const flags = [0xd03a2a, 0x2f6fb4, 0xe0b52a];
  let ring = 0;
  for (const t of chunkinTargets()) {
    const y = groundAt(t.x, t.z);
    if (t.kind === 'ring') m.append(placedMesh(hayRingMesh(t.radius, flags[ring++ % 3]), t.x, y, t.z));
    else if (t.kind === 'car') m.append(placedMesh(junkCarMesh(), t.x, y, t.z, 0.7));
    else m.append(placedMesh(scarecrowMesh(), t.x, y, t.z, Math.PI + 0.4));
  }
  const c = chunkinRules.cannon;
  for (let k = 1; k <= 5; k++) {
    const d = k * 50;
    const x = c.x - Math.sin(c.yaw) * d + Math.cos(c.yaw) * 12,
      z = c.z - Math.cos(c.yaw) * d - Math.sin(c.yaw) * 12;
    m.append(placedMesh(distanceBoardMesh(k), x, groundAt(x, z), z, c.yaw + Math.PI));
  }
  return m;
}

/** A parked car of `model` in `paint`, body and wheels, its ground at y = 0. */
export function parkedCarMesh(model: ModelId, paint: Color): MeshData {
  const built = carModel(specs[model] as CarSpec, paint);
  const m = new MeshData().append(built.body);
  if (!built.hiddenWheels) for (const w of built.wheels) m.append(built.wheel, ([x, y, z]) => [x + w.position[0], y + w.position[1], z + w.position[2]]);
  return m;
}
