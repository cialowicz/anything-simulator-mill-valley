// Detailed car bodies, drawn near the camera on High and Ultra
// (specs/50-vehicle-silhouettes.md#detailed-bodies). A close body keeps the plain model's size,
// wheel mounts, seats and panes, so driving, damage and the view from the seat don't change.
//
// The body is one wall swept round the car's plan, from the middle of the nose to the middle of
// the tail, cut away over the wheels. Everything on it (bumpers, bands, lamps, shut lines) is
// placed by how far round the wall and how high it is, so it follows the corners.
import type { CarSpec } from '../../gameplay/vehicles';
import type { Pane } from '../../gameplay/damage';
import { gradient, MeshData, mix, shade, type Color, type Vec3 } from '../lowpoly';
import type { VehicleModel } from './types';

const black = 0x24272a,
  plastic = 0x303336,
  underbody = 0x2a2b2d,
  rubber = 0x2b2d30,
  silver = 0xc8cdd1,
  lamp = 0xfff3cf,
  red = 0xc22a22,
  amber = 0xf08a1c,
  pane = { bottom: 0x1b3443, top: 0x5f97a8 };

type P2 = [number, number];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const flip = ([x, y, z]: Vec3): Vec3 => [-x, y, z];
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** A value along a line of [at, value] points, held at its ends. */
function along(points: readonly P2[], at: number) {
  if (at <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [a, va] = points[i - 1],
      [b, vb] = points[i];
    if (at <= b) return lerp(va, vb, (at - a) / (b - a || 1));
  }
  return points[points.length - 1][1];
}

/** A polygon turned to face `out`. */
function face(m: MeshData, points: Vec3[], color: Color | Color[], out: Vec3, layer = 0) {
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
  if (nx * out[0] + ny * out[1] + nz * out[2] >= 0) m.polygon(points, color, layer);
  else m.polygon(points.slice().reverse(), typeof color === 'number' ? color : color.slice().reverse(), layer);
}

/** A grid of points skinned with quads, each cell colored by its row and column (null leaves a hole). */
function skin(m: MeshData, grid: Vec3[][], color: (row: number, col: number) => Color | null, out: (p: Vec3) => Vec3) {
  for (let i = 1; i < grid.length; i++)
    for (let j = 1; j < grid[i].length; j++) {
      const c = color(i - 1, j - 1);
      if (c === null) continue;
      const [a, b, d, e] = [grid[i - 1][j - 1], grid[i - 1][j], grid[i][j], grid[i][j - 1]];
      // Two triangles, since a curved cell's corners aren't in one plane.
      face(m, [a, b, d], c, out(a));
      face(m, [a, d, e], c, out(a));
    }
}

/** Fills between a convex outline and the window inside it, both in the side's own (z, y), by sweeping round `mid`. */
function annulus(m: MeshData, outer: P2[], inner: P2[], mid: P2, at: (p: P2) => Vec3, color: Color, out: Vec3) {
  const turn = (p: P2) => Math.atan2(p[1] - mid[1], p[0] - mid[0]);
  const o = outer.slice().sort((a, b) => turn(a) - turn(b)),
    n = inner.slice().sort((a, b) => turn(a) - turn(b));
  let i = 0,
    j = 0;
  const angle = (list: P2[], k: number) => turn(list[k % list.length]) + (k >= list.length ? 2 * Math.PI : 0);
  while (i < o.length || j < n.length) {
    const a = o[i % o.length],
      b = n[j % n.length];
    if (j >= n.length || (i < o.length && angle(o, i + 1) < angle(n, j + 1))) face(m, [at(a), at(o[++i % o.length]), at(b)], color, out);
    else face(m, [at(a), at(n[++j % n.length]), at(b)], color, out);
  }
}

/** A window's outline with its corners rounded off. */
function rounded(points: P2[], r: number): P2[] {
  return points.flatMap((p, i): P2[] => {
    const a = points[(i + points.length - 1) % points.length],
      b = points[(i + 1) % points.length];
    const toward = (q: P2): P2 => {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]),
        k = Math.min(r / d, 0.45);
      return [lerp(p[0], q[0], k), lerp(p[1], q[1], k)];
    };
    const s = toward(a),
      e = toward(b);
    const c = (u: number): P2 => [(1 - u) ** 2 * s[0] + 2 * u * (1 - u) * p[0] + u * u * e[0], (1 - u) ** 2 * s[1] + 2 * u * (1 - u) * p[1] + u * u * e[1]];
    return [s, c(0.33), c(0.67), e];
  });
}

/** A point of the wall in plan: where it is at its widest and which way it faces. */
interface Station {
  x: number;
  z: number;
  nx: number;
  nz: number;
  /** Meters round the wall from the middle of the nose. */
  s: number;
}

/** Whether a car has a detailed body to show up close. */
export const hasCloseBody = (spec: CarSpec) => spec.style === 'hatchback';

/** The close-up body and wheel for a car that has one, or null. */
export function closeCar(spec: CarSpec, paint: Color, plain: VehicleModel): VehicleModel | null {
  return hasCloseBody(spec) && plain.paint !== undefined ? golf(spec, paint, plain) : null;
}

/** The VW Golf GTI 16V (docs/vehicle-references/hatchback-vw-golf-mk2-gti.png). Heights and lengths are read off the sheet. */
function golf(spec: CarSpec, paint: Color, plain: VehicleModel): VehicleModel {
  const axles = [plain.wheels[0].position[2], plain.wheels[2].position[2]],
    hubY = spec.wheelRadius;
  const zNose = axles[0] - spec.frontOverhang + 0.08,
    zTail = axles[0] - spec.frontOverhang + spec.length - 0.08;
  const arch = 0.338,
    flare = 0.4;
  const half = 0.825,
    corner = 0.145;
  const sill = 0.205;

  // The plan -------------------------------------------------------------------------------------
  const cowlZ = -0.56;
  const sideX = (z: number) => half - 0.045 * clamp((-0.75 - z) / 0.8, 0, 1) ** 2 - 0.025 * clamp((z - 1.5) / 0.5, 0, 1) ** 2;
  const across = [0, 0.17, 0.34, 0.48, 0.6, 0.68];
  const nose: P2[] = [],
    tail: P2[] = [];
  const noseSide = sideX(zNose + 0.2),
    tailSide = sideX(zTail - 0.2);
  for (const x of across) {
    nose.push([(x / 0.68) * (noseSide - corner), zNose + 0.03 * (x / 0.68) ** 2]);
    tail.push([(x / 0.68) * (tailSide - corner), zTail - 0.03 * (x / 0.68) ** 2]);
  }
  for (const k of [1, 2, 3, 4]) {
    const a = (k * Math.PI) / 8;
    nose.push([noseSide - corner + corner * Math.sin(a), zNose + 0.03 + corner * (1 - Math.cos(a))]);
    tail.push([tailSide - corner + corner * Math.sin(a), zTail - 0.03 - corner * (1 - Math.cos(a))]);
  }
  /** Where each end hands over to the side: the middle of its corner. */
  const mid = across.length + 1;
  const zs = new Set([cowlZ, -1.42, -0.3, 0, 0.25, 0.5, 0.765, 1, 2.0]);
  for (const a of axles) {
    for (let k = -8; k <= 8; k++) zs.add(a + Math.sin((k * Math.PI) / 16) * arch);
    // Just outside the opening, where the wall drops straight to its foot.
    for (const sign of [-1, 1]) zs.add(a + sign * (arch + 0.003));
  }
  const sides = [...zs].filter((z) => z > nose[nose.length - 1][1] + 0.01 && z < tail[tail.length - 1][1] - 0.01).sort((a, b) => a - b);
  const plan: P2[] = [...nose, ...sides.map((z): P2 => [sideX(z), z]), ...tail.slice().reverse()];
  const wall: Station[] = [];
  plan.forEach(([x, z], i) => {
    const [ax, az] = plan[Math.max(0, i - 1)],
      [bx, bz] = plan[Math.min(plan.length - 1, i + 1)];
    const l = Math.hypot(bx - ax, bz - az);
    const end = i === 0 || i === plan.length - 1;
    wall.push({ x, z, nx: end ? 0 : (bz - az) / l, nz: i === 0 ? -1 : i === plan.length - 1 ? 1 : -(bx - ax) / l, s: i ? wall[i - 1].s + Math.hypot(x - ax, z - az) : 0 });
  });
  const round = wall[wall.length - 1].s;
  /** The wall's plan anywhere round it. */
  const station = (s: number): Station => {
    let i = 1;
    while (i < wall.length - 1 && wall[i].s < s) i++;
    const a = wall[i - 1],
      b = wall[i],
      t = clamp((s - a.s) / (b.s - a.s || 1), 0, 1);
    const [nx, nz] = [lerp(a.nx, b.nx, t), lerp(a.nz, b.nz, t)],
      l = Math.hypot(nx, nz);
    return { x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), nx: nx / l, nz: nz / l, s };
  };
  const sAtZ = (z: number) => {
    for (let i = mid + 1; i < wall.length; i++) if (wall[i].z >= z) return lerp(wall[i - 1].s, wall[i].s, (z - wall[i - 1].z) / (wall[i].z - wall[i - 1].z));
    return round;
  };
  /** Meters round to a point this far out from the middle of the nose, and of the tail. */
  const sNose = (x: number) => along(wall.slice(0, across.length + 4).map((w): P2 => [w.x, w.s]), x);
  const sTail = (x: number) => along(wall.slice(-across.length - 4).reverse().map((w): P2 => [w.x, w.s]), x);

  // The wall's section ---------------------------------------------------------------------------
  /** How far in from the plan the wall stands at height y: the sides lean in over a waist, the ends rake. */
  const inset = (w: Station, y: number) => {
    const side = y > 0.66 ? (y - 0.66) * 0.287 : y < 0.32 ? (0.32 - y) * 0.2 : 0;
    const front = y > 0.56 ? (y - 0.56) * 0.1 : y < 0.4 ? (0.4 - y) * 0.35 : 0,
      back = y > 0.56 ? (y - 0.56) * 0.09 : y < 0.4 ? (0.4 - y) * 0.3 : 0;
    return side * w.nx ** 2 + (w.nz < 0 ? front : back) * w.nz ** 2;
  };
  const on = (w: Station, y: number, off = 0): Vec3 => {
    const d = off - inset(w, y);
    return [Math.max(0, w.x + w.nx * d), y, w.z + w.nz * d];
  };
  const at = (s: number, y: number, off = 0) => on(station(s), y, off);
  const top = (w: Station) =>
    along(
      [
        [zNose, 0.785],
        [zNose + 0.2, 0.81],
        [cowlZ, 0.905],
        [0.4, 0.92],
        [zTail, 0.922],
      ],
      w.z,
    );
  const foot = (w: Station) => {
    let y = w.z < axles[0] ? 0.26 : w.z > axles[1] ? 0.27 : sill;
    for (const a of axles) {
      const d = w.z - a;
      if (Math.abs(d) <= arch + 1e-6 && w.nx > 0.5) y = Math.max(y, hubY + Math.sqrt(Math.max(0, arch * arch - d * d)));
    }
    return y;
  };
  const coat = gradient(paint);
  /** The paint, a little darker toward the ground. */
  const painted = (y: number) => mix(shade(paint, -0.16), coat.top, clamp((y - 0.25) / 0.7, 0, 1));

  // Painted panels, built as the right half and mirrored ------------------------------------------
  const m = new MeshData();
  const rows = [0.307, 0.42, 0.56, 0.61, 0.66, 0.715, 0.765];
  const outward = (p: Vec3): Vec3 => {
    const w = p[2] < zNose + 0.17 ? [p[0] * 0.2, 0, -1] : p[2] > zTail - 0.17 ? [p[0] * 0.2, 0, 1] : [1, 0, 0];
    return w as Vec3;
  };
  const shell = new MeshData();
  const wallGrid = wall.map((w) => [foot(w), ...rows, top(w)].map((y) => on(w, clamp(y, foot(w), top(w)))));
  const grille = sNose(0.7);
  skin(
    shell,
    wallGrid,
    (i, row) => {
      const [a, b] = [wall[i], wall[i + 1]];
      if (b.s <= grille + 0.03 && row >= 3 && row <= 6) return black;
      if (row === 0 && b.z > axles[0] && a.z < axles[1]) return plastic;
      return painted(row < rows.length ? rows[row] : 0.9);
    },
    outward,
  );
  // Underneath, in to the middle: the wheels' ceilings and the floor.
  skin(
    m,
    wall.map((w) => [on(w, foot(w)), [Math.min(w.x, 0.62), foot(w), clamp(w.z, zNose + 0.06, zTail - 0.06)], [0, foot(w), clamp(w.z, zNose + 0.06, zTail - 0.06)]]),
    () => underbody,
    () => [0, -1, 0],
  );

  // The shoulder: the wall's top edge rounded over, all the way round.
  const ledge = wall.map((w): Vec3 => {
    const [x, y, z] = on(w, top(w), -0.012),
      [x2, , z2] = on(w, top(w), -0.034);
    void x;
    void z;
    return [x2, y + 0.021, z2];
  });
  skin(
    shell,
    wall.map((w, i) => {
      const a = on(w, top(w)),
        b = on(w, top(w), -0.011);
      return [a, [b[0], b[1] + 0.014, b[2]], ledge[i]];
    }),
    () => painted(0.95),
    () => [0, 1, 0],
  );

  // The hood, between the nose's ledge, the fenders' and the windshield's base.
  const a0 = wall.findIndex((w) => w.z === cowlZ);
  const cowl = (u: number): Vec3 => [ledge[a0][0] * u, lerp(0.962, ledge[a0][1], u ** 2), cowlZ - 0.055 * (1 - u * u)];
  const us = wall.slice(0, mid + 1).map((_, i) => ledge[i][0] / ledge[mid][0]);
  const fender = ledge.slice(mid, a0 + 1);
  const run = (i: number) => (fender[i][2] - fender[0][2]) / (cowlZ - fender[0][2]);
  const centre = (t: number): Vec3 => [0, lerp(ledge[0][1], 0.962, t) + 0.012 * Math.sin(Math.PI * t), lerp(ledge[0][2], cowl(0)[2], t)];
  const hood = fender.map((edge, i) => {
    const t = run(i);
    return us.map((u, j): Vec3 => {
      const f = ledge[j],
        b = cowl(u),
        c = centre(t);
      const e = [0, 1, 2].map((k) => {
        const ruled = lerp(f[k], b[k], t) + lerp(c[k], edge[k], u);
        const corners = lerp(lerp(f === ledge[j] ? ledge[0][k] : 0, ledge[mid][k], u), lerp(cowl(0)[k], cowl(1)[k], u), t);
        return ruled - corners;
      });
      // The two creases of its raised middle.
      const raised = 0.007 * clamp((0.74 - u) / 0.1, 0, 1) * Math.min(1, 6 * t, 6 * (1 - t));
      return [Math.max(0, e[0]), e[1] + raised, e[2]];
    });
  });
  skin(shell, hood, () => painted(0.95), () => [0, 1, 0]);

  // The greenhouse: corner posts, rails, and the side's plane between them.
  const c0 = wall.length - 1 - mid;
  const rail: Vec3[] = [
    [0.552, 1.338, 0.03],
    [0.562, 1.357, 0.2],
    [0.565, 1.365, 0.5],
    [0.563, 1.364, 0.8],
    [0.557, 1.355, 1.2],
    [0.546, 1.33, 1.62],
  ];
  const railAt = (z: number): Vec3 => [along(rail.map((p): P2 => [p[2], p[0]]), z), along(rail.map((p): P2 => [p[2], p[1]]), z), z];
  const belt = ledge.slice(a0, c0 + 1);
  const beltAt = (z: number): Vec3 => [along(belt.map((p): P2 => [p[2], p[0]]), z), along(belt.map((p): P2 => [p[2], p[1]]), z), z];
  const side = ([z, y]: P2, off = 0): Vec3 => {
    const b = beltAt(z),
      r = railAt(z),
      t = clamp((y - b[1]) / (r[1] - b[1]), 0, 1);
    return [lerp(b[0], r[0], t) + 0.012 * Math.sin(Math.PI * t) + off * 0.93, y + off * 0.36, z];
  };
  const pillar = 0.765;
  const zy = (p: Vec3): P2 => [p[2], p[1]];
  const outlines: P2[][] = [
    [...belt.map(zy).filter(([z]) => z <= pillar), zy(railAt(pillar)), ...rail.map(zy).filter(([z]) => z < pillar)],
    [...belt.map(zy).filter(([z]) => z >= pillar), zy(railAt(pillar)), ...rail.map(zy).filter(([z]) => z > pillar)],
  ];
  const windows: P2[][] = [
    rounded([[-0.245, 0.955], [0.7, 0.962], [0.715, 1.322], [0.33, 1.324], [0.105, 1.3]], 0.05),
    rounded([[0.825, 0.962], [1.69, 0.975], [1.44, 1.3], [1.2, 1.317], [0.83, 1.322]], 0.05),
  ];
  const glassy: Vec3[][] = [];
  windows.forEach((hole, i) => {
    const c: P2 = [hole.reduce((t, p) => t + p[0], 0) / hole.length, hole.reduce((t, p) => t + p[1], 0) / hole.length];
    // A rubber seal all round, standing a little proud, and the glass set back inside it.
    const inner = hole.map(([z, y]): P2 => {
      const d = Math.hypot(z - c[0], y - c[1]);
      return [z + ((c[0] - z) / d) * 0.017, y + ((c[1] - y) / d) * 0.017];
    });
    annulus(shell, outlines[i], hole, c, side, painted(1), [1, 0.3, 0]);
    const last = hole.length;
    for (let k = 0; k < last; k++) {
      const n = (k + 1) % last;
      face(m, [side(hole[k], 0.003), side(hole[n], 0.003), side(inner[n], 0.004), side(inner[k], 0.004)], rubber, [1, 0.3, 0]);
      face(m, [side(inner[k], 0.004), side(inner[n], 0.004), side(inner[n], -0.007), side(inner[k], -0.007)], black, [0, c[1] - (inner[k][1] + inner[n][1]) / 2, c[0] - (inner[k][0] + inner[n][0]) / 2]);
      face(m, [side(hole[k]), side(hole[n]), side(hole[n], 0.003), side(hole[k], 0.003)], rubber, [0.2, (hole[k][1] + hole[n][1]) / 2 - c[1], (hole[k][0] + hole[n][0]) / 2 - c[0]]);
    }
    glassy.push(inner.map((p) => side(p, -0.007)));
  });

  // The windshield, the roof and the rear window share their divisions across.
  const u2 = [0, 0.25, 0.5, 0.75, 0.9, 0.925, 1];
  const crown = (u: number) => 0.037 * (1 - Math.abs(u) ** 2.4);
  const roofAt = (z: number, u: number, bow = 0): Vec3 => {
    const r = railAt(z);
    return [r[0] * u, r[1] + crown(u), z + bow * (1 - u * u)];
  };
  const roofZ = rail.map((p) => p[2]);
  const roofRows = roofZ.map((z, i) => u2.map((u) => roofAt(z, u, i === 0 ? -0.045 : i === roofZ.length - 1 ? 0.035 : 0)));
  skin(shell, roofRows, (_, j) => (j === 5 ? null : painted(1.1)), () => [0, 1, 0]);
  // The rain gutters along its edges are black.
  skin(m, roofRows, (_, j) => (j === 5 ? black : null), () => [0, 1, 0]);

  const hatchBase = (u: number): Vec3 => {
    // Along the tail's own ledge, so the hatch meets it.
    const line = ledge.slice(c0).reverse();
    const x = ledge[c0][0] * u;
    return [x, along(line.map((p): P2 => [p[0], p[1]]), x), along(line.map((p): P2 => [p[0], p[2]]), x)];
  };
  const v2 = [0, 0.045, 0.075, 0.5, 0.925, 0.955, 1];
  const slope = (base: (u: number) => Vec3, row: Vec3[], bulge: number) =>
    v2.map((v) =>
      u2.map((u, j): Vec3 => {
        const p = lerp3(base(u), row[j], v);
        // A little curve in the glass, for the sky to slide over.
        const k = Math.sin(Math.PI * v) * (1 - u ** 4);
        return [p[0], p[1] + k * 0.012, p[2] + bulge * k];
      }),
    );
  const front = slope(cowl, roofRows[0], -0.012),
    rear = slope(hatchBase, roofRows[roofRows.length - 1], 0.012);
  for (const [grid, out] of [
    [front, [0, 0.6, -1]],
    [rear, [0, 0.6, 1]],
  ] as [Vec3[][], Vec3][]) {
    const frame = (i: number, j: number) => (j === 5 || i === 0 || i === 5 ? 'paint' : j === 4 || i === 1 || i === 4 ? 'black' : null);
    skin(shell, grid, (i, j) => (frame(i, j) === 'paint' ? (grid === front && i === 0 ? black : painted(1)) : null), () => out);
    skin(m, grid, (i, j) => (frame(i, j) === 'black' ? black : null), () => out);
  }
  // Soft over the panels' curves; the shut lines, seals and trim are laid on after.
  const body = new MeshData().append(shell.smooth(38)).append(m.smooth(30));

  // Trim ------------------------------------------------------------------------------------------
  const t = new MeshData();
  /** The stations between two places round the wall, with its own corners kept. */
  const between = (s0: number, s1: number) => [s0, ...wall.map((w) => w.s).filter((s) => s > s0 + 0.004 && s < s1 - 0.004), s1];
  /** A strip along the wall whose section is [out from the wall, height] points, ends closed. */
  const sweep = (into: MeshData, s0: number, s1: number, section: P2[], color: (k: number) => Color, reach = (_w: Station) => 1) => {
    const grid = between(s0, s1).map((s) => {
      const w = station(s),
        k = reach(w);
      return section.map(([off, y]) => on(w, y, off * k));
    });
    for (let i = 1; i < grid.length; i++)
      for (let j = 1; j < section.length; j++) {
        const [a, b, c, d] = [grid[i - 1][j - 1], grid[i - 1][j], grid[i][j], grid[i][j - 1]];
        const w = station((between(s0, s1)[i - 1] + between(s0, s1)[i]) / 2);
        const [o1, y1] = section[j - 1],
          [o2, y2] = section[j];
        // Sections run from the bottom, outward and up, so out is a quarter turn from each edge.
        const [ox, oy] = [y2 - y1, o1 - o2];
        const out: Vec3 = [w.nx * ox, oy, w.nz * ox];
        face(into, [a, b, c], color(j - 1), out);
        face(into, [a, c, d], color(j - 1), out);
      }
    for (const [ring, other] of [
      [grid[0], grid[1]],
      [grid[grid.length - 1], grid[grid.length - 2]],
    ]) {
      const dir: Vec3 = [ring[0][0] - other[0][0], 0, ring[0][2] - other[0][2]];
      for (let j = 2; j < ring.length; j++) face(into, [ring[0], ring[j - 1], ring[j]], color(0), dir);
    }
  };
  /** A flat patch on the wall between two slanting ends, `off` proud of it. */
  const patch = (into: MeshData, low: P2, high: P2, y0: number, y1: number, off: number, color: Color | [Color, Color], layer = 0, reach = (_w: Station) => 1) => {
    const n = Math.max(1, Math.ceil(Math.max(low[1] - low[0], high[1] - high[0]) / 0.05));
    const c: [Color, Color] = typeof color === 'number' ? [color, color] : color;
    for (let i = 0; i < n; i++) {
      const p = (k: number, up: boolean): Vec3 => {
        const s = up ? lerp(high[0], high[1], k / n) : lerp(low[0], low[1], k / n);
        const w = station(s);
        return on(w, up ? y1 : y0, off * reach(w));
      };
      const w = station(lerp(low[0], low[1], (i + 0.5) / n));
      face(into, [p(i, false), p(i + 1, false), p(i + 1, true), p(i, true)], [c[0], c[0], c[1], c[1]], [w.nx, 0, w.nz], layer);
    }
  };
  /** A dark line in the wall, along it or up it. */
  const line = (s0: number, y0: number, s1: number, y1: number, wide = 0.006) => {
    const h = wide / 2;
    if (Math.abs(y1 - y0) < 0.02) {
      const stops = between(s0, s1);
      for (let i = 1; i < stops.length; i++) face(t, [at(stops[i - 1], y0 - h, 0.0015), at(stops[i], y1 - h, 0.0015), at(stops[i], y1 + h, 0.0015), at(stops[i - 1], y0 + h, 0.0015)], black, [station(stops[i]).nx, 0, station(stops[i]).nz], 3);
      return;
    }
    const ys = [y0, ...rows.filter((y) => y > y0 && y < y1), y1];
    for (let i = 1; i < ys.length; i++) {
      const s = (y: number) => lerp(s0, s1, (y - y0) / (y1 - y0));
      const [a, b] = [ys[i - 1], ys[i]];
      const w = station(s(a));
      face(t, [at(s(a) - h, a, 0.0015), at(s(a) + h, a, 0.0015), at(s(b) + h, b, 0.0015), at(s(b) - h, b, 0.0015)], black, [w.nx, 0, w.nz], 3);
    }
  };

  // Bumpers: thick at the ends, slim along the sides, running back to the arches' flares.
  const reach = (w: Station) => {
    const slim = clamp((0.841 - w.x) / 0.08, 0.15, 1);
    return lerp(slim, 1, w.nz ** 2);
  };
  const bumper: P2[] = [
    [-0.01, 0.398],
    [0.05, 0.402],
    [0.074, 0.42],
    [0.08, 0.455],
    [0.079, 0.507],
    [0.071, 0.512],
    [0.071, 0.518],
    [0.077, 0.523],
    [0.068, 0.549],
    [0.03, 0.562],
    [-0.01, 0.562],
  ];
  const groove = (k: number) => (k === 5 ? 0x15171a : k >= 8 ? shade(plastic, 0.14) : plastic);
  const flareAt = (axle: number, sign: number, y: number) => axle + sign * Math.sqrt(Math.max(0, (flare - 0.02) ** 2 - (y - hubY) ** 2));
  sweep(t, 0, sAtZ(flareAt(axles[0], -1, 0.45)), bumper, groove, reach);
  sweep(t, sAtZ(flareAt(axles[1], 1, 0.45)), round, bumper, groove, reach);
  // The band along the side, in line with them, and the sill's lip.
  const [strip0, strip1] = [sAtZ(flareAt(axles[0], 1, 0.515)), sAtZ(flareAt(axles[1], -1, 0.515))];
  sweep(t, strip0, strip1, [[-0.004, 0.476], [0.011, 0.482], [0.014, 0.515], [0.01, 0.548], [-0.004, 0.552]], () => plastic);
  sweep(t, sAtZ(flareAt(axles[0], 1, 0.25)), sAtZ(flareAt(axles[1], -1, 0.25)), [[-0.02, 0.2], [0.012, 0.205], [0.014, 0.29], [-0.002, 0.307]], () => plastic);
  // The chin spoiler, and the dark apron under the tail.
  sweep(t, 0, sAtZ(flareAt(axles[0], -1, 0.25)), [[-0.03, 0.192], [0.03, 0.192], [0.036, 0.21], [0.012, 0.268], [-0.01, 0.276]], () => plastic, (w) => lerp(0.4, 1, w.nz ** 2));
  sweep(t, sAtZ(flareAt(axles[1], 1, 0.26)), round, [[-0.05, 0.225], [-0.008, 0.228], [0.004, 0.275], [-0.01, 0.28]], () => plastic);

  // Flares: a rounded lip over each arch, its underside turned in to the wheel.
  for (const a of axles) {
    const from = Math.asin((0.225 - hubY) / flare),
      steps = 18;
    const ring = Array.from({ length: steps + 1 }, (_, k) => {
      const g = lerp(from, Math.PI - from, k / steps);
      const p = (r: number, off: number): Vec3 => {
        const [z, y] = [a - Math.cos(g) * r, Math.max(0.222, hubY + Math.sin(g) * r)];
        const [x, , zz] = at(sAtZ(z), y, off);
        return [x, y, zz];
      };
      return [p(flare + 0.004, 0), p(flare - 0.004, 0.009), p(flare - 0.024, 0.0145), p(arch + 0.012, 0.0165), p(arch - 0.001, 0.009), p(arch - 0.001, -0.055)];
    });
    const lip = new MeshData();
    skin(lip, ring, (_, j) => (j === 4 ? 0x1c1e20 : plastic), (p) => {
      const [dy, dz] = [p[1] - hubY, p[2] - a];
      return [1, dy * 0.2, dz * 0.2];
    });
    t.append(lip.smooth(50));
  }

  // The nose ----------------------------------------------------------------------------------
  const wide = 0.695;
  for (const y of [0.592, 0.622, 0.652, 0.682, 0.712, 0.742]) sweep(t, 0, sNose(wide), [[-0.002, y - 0.006], [0.016, y - 0.004], [0.016, y + 0.004], [-0.002, y + 0.009]], () => 0x3a3e42);
  // Its frame, with the GTI's red pinstripe inside.
  sweep(t, 0, sNose(wide + 0.03), [[-0.002, 0.757], [0.021, 0.758], [0.021, 0.772], [-0.002, 0.776]], () => plastic);
  patch(t, [0, sNose(wide)], [0, sNose(wide)], 0.762, 0.7675, 0.0225, 0xd3261f, 2);
  patch(t, [0, sNose(wide)], [0, sNose(wide)], 0.571, 0.5765, 0.0235, 0xd3261f, 2);
  sweep(t, 0, sNose(wide + 0.03), [[-0.002, 0.562], [0.022, 0.562], [0.022, 0.58], [-0.002, 0.582]], () => plastic);
  patch(t, [sNose(wide), sNose(wide + 0.035)], [sNose(wide), sNose(wide + 0.035)], 0.565, 0.772, 0.02, plastic, 1);
  const lamps = new MeshData();
  /** A round lamp: a dark ring, a bright bowl, and fluted glass over it. */
  const headlamp = (x: number, r: number) => {
    // Ahead of the grille's blades, which stand out farther toward the middle.
    const z0 = at(sNose(x), 0.667)[2] - 0.013;
    const n = 24;
    const circle = (rr: number, z: number) => Array.from({ length: n }, (_, i): Vec3 => [x + Math.cos((i * 2 * Math.PI) / n) * rr, 0.667 + Math.sin((i * 2 * Math.PI) / n) * rr, z]);
    const rings = [circle(r + 0.013, z0 + 0.01), circle(r + 0.012, z0 - 0.026), circle(r, z0 - 0.03), circle(r - 0.004, z0 - 0.022)];
    for (let k = 1; k < rings.length; k++)
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const p = rings[k - 1][i];
        const outside = k === 1 ? 1 : k === 2 ? 0.1 : -1;
        face(t, [rings[k - 1][i], rings[k - 1][j], rings[k][j], rings[k][i]], k === 2 ? 0x6d7378 : 0x1a1c1e, [(p[0] - x) * outside * 20, (p[1] - 0.667) * outside * 20, k === 1 ? 0 : -1]);
      }
    // The lens bulges over a bright bowl: a pale middle, a darker upper half and fine upright flutes.
    const rr = r - 0.004;
    const lens = (k: number, i: number): Vec3 => {
      const a = (i * 2 * Math.PI) / n;
      return [x + Math.cos(a) * rr * k, 0.667 + Math.sin(a) * rr * k, z0 - 0.022 - 0.016 * (1 - k * k)];
    };
    const tone = (k: number, i: number) => {
      const up = Math.sin((i * 2 * Math.PI) / n) * k;
      return mix(0x7f8b93, 0xf6f9fb, clamp(1.02 - 0.75 * k ** 3 - 0.35 * Math.max(0, up) + 0.12 * Math.max(0, -up), 0, 1));
    };
    const steps = [0, 0.4, 0.75, 1];
    for (let k = 1; k < steps.length; k++)
      for (let i = 0; i < n; i++) {
        const [a, b] = [steps[k - 1], steps[k]];
        const points = k === 1 ? [lens(a, 0), lens(b, i), lens(b, i + 1)] : [lens(a, i), lens(b, i), lens(b, i + 1), lens(a, i + 1)];
        const tones = k === 1 ? [tone(a, 0), tone(b, i), tone(b, i + 1)] : [tone(a, i), tone(b, i), tone(b, i + 1), tone(a, i + 1)];
        face(t, points, tones, [0, 0, -1]);
      }
    for (let b = -3; b <= 3; b++) {
      const px = (b * rr) / 4,
        tall = Math.sqrt(rr * rr - px * px) * 0.93;
      const z = z0 - 0.0395 + 0.016 * (px / rr) ** 2;
      face(t, [-1, 1].flatMap((e): Vec3[] => [[x + px - e * 0.0012, 0.667 + e * tall, z + 0.013], [x + px + e * 0.0012, 0.667 + e * tall, z + 0.013]]), 0x9aa5ac, [0, 0, -1], 2);
    }
    lamps.polygon(circle(rr * 0.97, z0 - 0.041).reverse(), lamp);
  };
  headlamp(0.58, 0.093);
  headlamp(0.372, 0.077);
  // Indicators in the bumper, side repeaters, and the intake with its blades.
  const inBumper = (into: MeshData, x0: number, x1: number, color: [Color, Color], grow: number, off: number, layer: number) =>
    patch(into, [sNose(x0) - grow, sNose(x1) + grow], [sNose(x0) - grow, sNose(x1) + grow], 0.43 - grow, 0.49 + grow, off, color, layer, reach);
  inBumper(t, 0.5, 0.69, [0x17191b, 0x17191b], 0.007, 0.082, 1);
  inBumper(t, 0.5, 0.69, [shade(amber, -0.12), amber], 0, 0.085, 2);
  const [s0, s1] = [sAtZ(-0.66), sAtZ(-0.585)];
  patch(t, [s0 - 0.005, s1 + 0.005], [s0 - 0.005, s1 + 0.005], 0.665, 0.707, 0.004, black, 1);
  patch(t, [s0, s1], [s0, s1], 0.67, 0.702, 0.007, amber, 2);
  patch(t, [0, sNose(0.5)], [0, sNose(0.47)], 0.298, 0.386, 0.003, 0x141618, 1);
  for (const y of [0.327, 0.357]) sweep(t, 0, sNose(0.485), [[0.002, y - 0.004], [0.014, y - 0.003], [0.014, y + 0.003], [0.002, y + 0.005]], () => 0x3a3e42);
  patch(t, [sNose(0.53), sNose(0.7)], [sNose(0.51), sNose(0.7)], 0.305, 0.376, 0.003, 0x1b1d20, 1);

  // Shut lines, handle and hinges -----------------------------------------------------------------
  const [door0, door1] = [sAtZ(-0.505), sAtZ(0.777)];
  line(door0, 0.33, sAtZ(-0.515), 0.905);
  line(door1 - 0.015, 0.33, door1, 0.92);
  line(door0, 0.33, door1 - 0.015, 0.33);
  // Up the B-pillar to the gutter.
  for (const z of [0.768]) {
    const ys = [0.945, 1.1, 1.25, 1.352];
    for (let i = 1; i < ys.length; i++) face(t, [side([z - 0.003, ys[i - 1]], 0.002), side([z + 0.003, ys[i - 1]], 0.002), side([z + 0.003, ys[i]], 0.002), side([z - 0.003, ys[i]], 0.002)], black, [1, 0.3, 0], 3);
  }
  // The hood's front edge, and its sides where they meet the fenders.
  for (let i = mid; i < a0; i++) {
    const p = (k: number, d: number): Vec3 => [ledge[k][0] - d, ledge[k][1] + 0.0035, ledge[k][2]];
    face(t, [p(i, 0.004), p(i, 0.01), p(i + 1, 0.01), p(i + 1, 0.004)], black, [0, 1, 0], 3);
  }
  const [h0, h1] = [sAtZ(0.5), sAtZ(0.69)];
  patch(t, [h0, h1], [h0 + 0.006, h1 - 0.006], 0.815, 0.865, 0.003, 0x17191b, 1);
  sweep(t, h0 + 0.008, h1 - 0.01, [[0.002, 0.838], [0.024, 0.84], [0.026, 0.852], [0.002, 0.858]], () => plastic);
  // Two rows of washer slots at the hood's back edge.
  for (const u of [0.32, 0.42, 0.52]) {
    const c = hood[hood.length - 2][3];
    const x = u * ledge[a0][0];
    face(t, [[x, c[1] + 0.016, -0.7], [x + 0.055, c[1] + 0.016, -0.7], [x + 0.055, c[1] + 0.021, -0.665], [x, c[1] + 0.021, -0.665]], black, [0, 1, 0], 4);
  }

  // The tail ----------------------------------------------------------------------------------
  const brakes = new MeshData();
  /** Taillight bands: amber outside and white inside over red, wrapped round the corner. */
  const outer = sAtZ(zTail - 0.1),
    innerLow = sTail(0.47),
    innerHigh = sTail(0.55);
  const inner = (y: number) => lerp(innerLow, innerHigh, (y - 0.7) / 0.215);
  const lens = (into: MeshData, y0: number, y1: number, from: (y: number) => number, to: (y: number) => number, off: number, color: Color | [Color, Color], layer: number) => patch(into, [from(y0), to(y0)], [from(y1), to(y1)], y0, y1, off, color, layer);
  const split = (y: number) => lerp(outer, inner(y), 0.62);
  lens(t, 0.692, 0.922, () => outer - 0.007, (y) => inner(y) + 0.008, 0.006, 0x17191b, 1);
  lens(t, 0.7, 0.752, () => outer, inner, 0.012, [shade(red, -0.2), red], 2);
  lens(t, 0.758, 0.806, () => outer, inner, 0.012, [shade(red, -0.12), shade(red, 0.12)], 2);
  lens(t, 0.813, 0.914, () => outer, split, 0.012, [shade(amber, -0.1), amber], 2);
  lens(t, 0.813, 0.914, (y) => split(y) + 0.005, inner, 0.012, [0xb9bec2, 0xe6eaec], 2);
  lens(lamps, 0.7, 0.806, () => outer, inner, 0.015, shade(red, 0.15), 0);
  lens(brakes, 0.7, 0.806, () => outer, inner, 0.018, 0xe8453a, 0);
  // The hatch's shut line, the plate's recess and its button.
  line(sTail(0.47), 0.683, round, 0.683, 0.007);
  patch(t, [sTail(0.3), round], [sTail(0.29), round], 0.7, 0.835, 0.0015, shade(paint, -0.34), 1);
  patch(t, [sTail(0.262), round], [sTail(0.262), round], 0.715, 0.825, 0.005, 0x1a1c1e, 2);
  patch(t, [sTail(0.255), round], [sTail(0.255), round], 0.721, 0.819, 0.008, 0xf3f1ea, 3);
  body.append(t);
  body.mirrorX();
  lamps.mirrorX();
  brakes.mirrorX();

  // One of each -----------------------------------------------------------------------------------
  const one = new MeshData();
  const badge = (p: Vec3, r: number, out: number) => {
    const n = 20;
    const ring = (rr: number, z: number) => Array.from({ length: n }, (_, i): Vec3 => [p[0] + Math.cos((i * 2 * Math.PI) / n) * rr, p[1] + Math.sin((i * 2 * Math.PI) / n) * rr, p[2] + out * z]);
    const [a, b, c] = [ring(r, 0), ring(r, 0.012), ring(r * 0.8, 0.013)];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      face(one, [a[i], a[j], b[j], b[i]], shade(silver, -0.3), [b[i][0] - p[0], b[i][1] - p[1], 0]);
      face(one, [b[i], b[j], c[j], c[i]], silver, [0, 0, out]);
    }
    face(one, ring(r * 0.8, 0.009), 0x16181a, [0, 0, out]);
    // A plain chevron, not a maker's mark.
    for (const sign of [-1, 1]) face(one, [[p[0] + sign * r * 0.56, p[1] + r * 0.5, p[2] + out * 0.013], [p[0] + sign * r * 0.3, p[1] + r * 0.5, p[2] + out * 0.013], [p[0], p[1] - r * 0.12, p[2] + out * 0.013], [p[0], p[1] - r * 0.62, p[2] + out * 0.013]], silver, [0, 0, out], 1);
  };
  badge([0, 0.667, at(0, 0.667)[2] - 0.016], 0.06, -1);
  badge([0, 0.878, at(round, 0.878)[2]], 0.036, 1);
  // The plate's dark characters.
  const plateZ = at(round, 0.77)[2] + 0.011;
  for (let k = 0; k < 7; k++) {
    const x = -0.192 + k * 0.057;
    face(one, [[x, 0.742, plateZ], [x + 0.034, 0.742, plateZ], [x + 0.034, 0.795, plateZ], [x, 0.795, plateZ]], 0x2b3a5c, [0, 0, 1], 4);
  }
  // Wipers: an arm and a blade each.
  const bar = (a: Vec3, b: Vec3, w: number, lift: Vec3, color: Color = black) => {
    const dir: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      l = Math.hypot(...dir);
    const wide: Vec3 = [((dir[1] * lift[2] - dir[2] * lift[1]) / l) * w, ((dir[2] * lift[0] - dir[0] * lift[2]) / l) * w, ((dir[0] * lift[1] - dir[1] * lift[0]) / l) * w];
    const p = (q: Vec3, sx: number, up: number): Vec3 => [q[0] + wide[0] * sx + lift[0] * up, q[1] + wide[1] * sx + lift[1] * up, q[2] + wide[2] * sx + lift[2] * up];
    const [lo, hi] = [0.004, 0.017];
    face(one, [p(a, -0.6, hi), p(b, -0.6, hi), p(b, 0.6, hi), p(a, 0.6, hi)], shade(color, 0.12), lift);
    for (const s of [-1, 1]) face(one, [p(a, s, lo), p(b, s, lo), p(b, s * 0.6, hi), p(a, s * 0.6, hi)], color, [wide[0] * s, wide[1] * s, wide[2] * s]);
  };
  const shield = (x: number, v: number): Vec3 => {
    const u = Math.min(1, Math.abs(x) / lerp(ledge[a0][0], rail[0][0], v));
    const p = lerp3(cowl(u), roofAt(rail[0][2], u, -0.045), v);
    const k = Math.sin(Math.PI * v) * (1 - u ** 4) * 0.012;
    return [x, p[1] + k, p[2] - k];
  };
  const up: Vec3 = [0, 0.79, -0.61];
  for (const [x0, x1] of [[-0.12, -0.56], [0.46, 0.02]]) {
    bar(shield(x0, 0.015), shield(lerp(x0, x1, 0.55), 0.105), 0.009, up);
    bar(shield(x0 - 0.05, 0.1), shield(x1 - 0.02, 0.085), 0.006, up);
  }
  const window = (x: number, v: number): Vec3 => {
    const u = Math.min(1, Math.abs(x) / lerp(ledge[c0][0], rail[5][0], v));
    return lerp3(hatchBase(u), roofAt(rail[5][2], u, 0.035), v);
  };
  bar(window(0, 0.02), window(0.2, 0.14), 0.009, [0, 0.66, 0.75]);
  bar(window(0.02, 0.13), window(0.4, 0.14), 0.006, [0, 0.66, 0.75]);
  // The exhaust at the left, with a dark bore.
  const pipe = (rr: number, z: number) => Array.from({ length: 14 }, (_, i): Vec3 => [-0.46 + Math.cos((i * Math.PI) / 7) * rr, 0.238 + Math.sin((i * Math.PI) / 7) * rr, z]);
  const [p0, p1, p2] = [pipe(0.031, zTail - 0.2), pipe(0.031, zTail + 0.045), pipe(0.024, zTail + 0.045)];
  for (let i = 0; i < 14; i++) {
    const j = (i + 1) % 14;
    face(one, [p0[i], p0[j], p1[j], p1[i]], shade(silver, -0.25), [p0[i][0] + 0.46, p0[i][1] - 0.238, 0]);
    face(one, [p1[i], p1[j], p2[j], p2[i]], silver, [0, 0, 1]);
  }
  face(one, pipe(0.024, zTail + 0.036), 0x0e0f10, [0, 0, 1]);
  // The fuel flap, on the right rear quarter.
  const flap = sAtZ(1.79);
  for (const [a, b, c, d] of [[-0.075, 0.075, 0.755, 0.761], [-0.075, 0.075, 0.874, 0.88], [-0.075, -0.069, 0.755, 0.88], [0.069, 0.075, 0.755, 0.88]]) patch(one, [flap + a, flap + b], [flap + a, flap + b], c, d, 0.002, black, 3);
  // Door mirrors: a housing tapering out, its glass facing back.
  for (const sign of [-1, 1]) {
    const cx = (x: number) => sign * x;
    const ring = (x: number, k: number): Vec3[] =>
      [[-0.062, 0.002], [-0.05, -0.04], [0.05, -0.046], [0.062, -0.03], [0.062, 0.046], [0.045, 0.056], [-0.03, 0.05], [-0.056, 0.03]].map(([z, y]): Vec3 => [cx(x), 1.0 + y * k, -0.235 + z * k + 0.02 * (1 - k)]);
    const shellM = new MeshData();
    shellM.tube([ring(0.705, 0.72), ring(0.725, 0.98), ring(0.845, 1), ring(0.863, 0.86)], plastic);
    one.append(shellM.smooth(40));
    face(one, [[cx(0.728), 0.965, -0.171], [cx(0.85), 0.965, -0.171], [cx(0.85), 1.042, -0.171], [cx(0.728), 1.042, -0.171]], [0x4c6a78, 0x4c6a78, 0x9fb9c4, 0x9fb9c4], [0, 0, 1], 1);
    // Its foot, in the corner of the window.
    face(one, [[-0.42, 0.957], [-0.235, 0.957], [-0.235, 1.075]].map(([z, y]) => {
      const p = side([z, y], 0.006);
      return [cx(p[0]), p[1], p[2]] as Vec3;
    }), plastic, [sign, 0.3, 0], 1);
    one.box(cx(0.7), 0.985, -0.24, 0.07, 0.04, 0.07, plastic);
  }
  body.append(one);
  // Wells round the wheels, and the floor under the glass, for a car with its windows broken.
  for (const a of axles) body.box(0, 0.42, a, 1.28, 0.42, arch * 2, underbody);
  face(body, [[-0.66, 0.9, cowlZ + 0.03], [0.66, 0.9, cowlZ + 0.03], [0.66, 0.9, 2.02], [-0.66, 0.9, 2.02]], 0x3e3b38, [0, 1, 0]);

  // Glass, both halves of each pane together ---------------------------------------------------------
  const panes: Pane[] = [];
  const tint = (p: Vec3) => mix(pane.bottom, pane.top, clamp((p[1] - 0.95) / 0.42, 0, 1));
  const glaze = (kind: Pane['kind'], polygons: Vec3[][], out: Vec3) => {
    const start = body.vertexCount;
    const glass = new MeshData();
    for (const p of polygons) face(glass, p, p.map(tint), out);
    body.append(glass.smooth(30));
    panes.push({ start, end: body.vertexCount, kind });
  };
  const cells = (grid: Vec3[][]) => {
    const list: Vec3[][] = [];
    for (const sign of [1, -1])
      for (let i = 2; i < 4; i++)
        for (let j = 0; j < 4; j++) {
          const quad = [grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]].map((p) => (sign > 0 ? p : flip(p)));
          list.push([quad[0], quad[1], quad[2]], [quad[0], quad[2], quad[3]]);
        }
    return list;
  };
  glaze('windshield', cells(front), [0, 0.6, -1]);
  glaze('window', cells(rear), [0, 0.6, 1]);
  for (const sign of [-1, 1])
    for (const g of glassy) {
      glaze('window', [g.map((p) => (sign > 0 ? p : flip(p)))], [sign, 0.3, 0]);
      // One even curve over the whole pane, whichever way it was cut into triangles.
      const midZ = g.reduce((sum, p) => sum + p[2], 0) / g.length;
      for (let v = panes[panes.length - 1].start; v < body.vertexCount; v++) {
        const [y, z] = [body.positions[v * 3 + 1], body.positions[v * 3 + 2]];
        const [ny, nz] = [0.38 + (y - 1.13) * 0.3, (z - midZ) * 0.08],
          l = Math.hypot(1, ny, nz);
        [sign / l, ny / l, nz / l].forEach((n, k) => (body.normals[v * 3 + k] = n));
      }
    }

  return { ...plain, body, panes, lamps, brakes, wheel: golfWheel(spec) };
}

/** Its six-spoke alloy: a rounded tire, a rim lip, spokes with depth, a brake disc behind and a center cap. */
function golfWheel(spec: CarSpec) {
  const m = new MeshData();
  const r = spec.wheelRadius,
    w = spec.wheelWidth / 2,
    n = 32;
  const ring = (x: number, rr: number) => Array.from({ length: n }, (_, i): Vec3 => [x, Math.sin((i * 2 * Math.PI) / n) * rr * r, Math.cos((i * 2 * Math.PI) / n) * rr * r]);
  const section: [number, number, Color][] = [
    [w * 0.35, 0.6, 0x8f959a],
    [w * 0.9, 0.655, silver],
    [w + 0.004, 0.665, shade(silver, 0.12)],
    [w + 0.004, 0.695, shade(rubber, -0.25)],
    [w + 0.001, 0.72, rubber],
    [w + 0.004, 0.82, shade(rubber, 0.06)],
    [w * 0.93, 0.94, rubber],
    [w * 0.72, 1, shade(rubber, -0.12)],
    [0, 1, shade(rubber, -0.12)],
  ];
  for (const sign of [-1, 1]) {
    const x0 = (x: number) => x * sign;
    for (let k = 1; k < section.length; k++) {
      const [a, b] = [section[k - 1], section[k]];
      const [ra, rb] = [ring(x0(a[0]), a[1]), ring(x0(b[0]), b[1])];
      const deep = k === 1;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const q = ra[i];
        const dr = (b[1] - a[1]) * r,
          dx = b[0] - a[0];
        // Out of the profile: its edge turned a quarter, away from the wheel's middle.
        const out: Vec3 = deep ? [sign, -q[1], -q[2]] : [sign * dr, (-dx * q[1]) / (a[1] * r), (-dx * q[2]) / (a[1] * r)];
        face(m, [ra[i], ra[j], rb[j], rb[i]], a[2], out);
      }
    }
    // The dark behind the spokes, and the brake disc in it.
    face(m, ring(x0(w * 0.35), 0.6), 0x17181a, [sign, 0, 0]);
    face(m, ring(x0(w * 0.42), 0.44), 0x767c80, [sign, 0, 0]);
    const at = (a: number, rr: number, across: number, x: number): Vec3 => [x0(x), (Math.sin(a) * rr + Math.cos(a) * across) * r, (Math.cos(a) * rr - Math.sin(a) * across) * r];
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3 + Math.PI / 6;
      const profile = (rr: number, half: number, x: number, drop: number) => [at(a, rr, -half - 0.018, x - drop), at(a, rr, -half, x), at(a, rr, half, x), at(a, rr, half + 0.018, x - drop)];
      const [hub, waist, lip] = [profile(0.17, 0.074, w + 0.008, 0.03), profile(0.4, 0.083, w + 0.003, 0.03), profile(0.655, 0.128, w - 0.006, 0.02)];
      for (const [p, q] of [[hub, waist], [waist, lip]] as const) {
        face(m, [p[1], p[2], q[2], q[1]], silver, [sign, 0, 0]);
        face(m, [p[0], p[1], q[1], q[0]], shade(silver, -0.28), [sign * 0.3, -Math.cos(a), Math.sin(a)]);
        face(m, [p[2], p[3], q[3], q[2]], shade(silver, -0.28), [sign * 0.3, Math.cos(a), -Math.sin(a)]);
      }
    }
    // The hub and its cap.
    const hubRing = (x: number, rr: number) => Array.from({ length: 18 }, (_, i): Vec3 => [x0(x), Math.sin((i * Math.PI) / 9) * rr * r, Math.cos((i * Math.PI) / 9) * rr * r]);
    const [h0, h1, h2] = [hubRing(w - 0.02, 0.23), hubRing(w + 0.012, 0.215), hubRing(w + 0.02, 0.14)];
    for (let i = 0; i < 18; i++) {
      const j = (i + 1) % 18;
      face(m, [h0[i], h0[j], h1[j], h1[i]], shade(silver, -0.12), [0, h0[i][1], h0[i][2]]);
      face(m, [h1[i], h1[j], h2[j], h2[i]], silver, [sign, 0, 0]);
    }
    face(m, h2, 0x3a3e42, [sign, 0, 0]);
  }
  return m.smooth(32);
}
