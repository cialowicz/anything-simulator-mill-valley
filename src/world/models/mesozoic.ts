// Mesozoic Mountain's gate, watchtowers and electric fences (specs/45-mesozoic-mountain.md):
// low-poly, bases at the origin, the gate's way through along z. Their solid parts are in
// `parkColliders`, and the fences' in world/mesozoic.ts.
import { MeshData, orientToward, shade, type Color, type Vec3 } from '../lowpoly';
import { boxCollider, type Collider } from '../../physics/world';
import { mesozoicRules, type FenceRun } from '../mesozoic';
import { drawBadge } from './liveries';

export const mesozoicKinds = ['parkGate', 'watchtower', 'rangerHut', 'rangerPost', 'generator', 'radioMast', 'fuelCan', 'fallenTree'] as const;
export type MesozoicKind = (typeof mesozoicKinds)[number];

export const parkSign = ['MESOZOIC', 'MOUNTAIN'];

/** The sign's letters, 5 dots wide and 7 tall. */
export const signGlyphs: Record<string, string[]> = {
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  I: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
  C: ['.####', '#....', '#....', '#....', '#....', '#....', '.####'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  N: ['#...#', '##..#', '##..#', '#.#.#', '#..##', '#..##', '#...#'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
};

/** A word's lit dots as runs along each row, `column` counting across the whole word. */
export function blockText(word: string) {
  const runs: { column: number; row: number; length: number }[] = [];
  for (let row = 0; row < 7; row++) {
    const line = [...word].map((c) => signGlyphs[c][row]).join('.');
    for (const match of line.matchAll(/#+/g)) runs.push({ column: match.index, row, length: match[0].length });
  }
  return runs;
}

const timber = 0x5a4330;
const board = 0x26221c;
const letters: Color = 0xf0b41e;

/** An exhibit sign: its posts' places either side, and its board's width, foot and height, m. */
export const exhibitSizes = { post: 2.55, board: [5.6, 1.6] as const, foot: 1 };

/** A roadside exhibit sign naming what's beyond, its face toward −z, on two posts. */
export function exhibitSign(name: string) {
  const m = new MeshData();
  const { post, board: [w, h], foot } = exhibitSizes;
  for (const x of [-post, post]) m.box(x, (foot + h) / 2, 0.05, 0.16, foot + h, 0.16, timber);
  m.box(0, foot + h / 2, 0, w, h, 0.08, board);
  m.box(0, foot + h + 0.06, 0, w + 0.16, 0.12, 0.2, 0x3f5b3a);
  const words = name.toUpperCase().split(' ');
  const dot = 0.075;
  words.forEach((word, line) => {
    const width = (word.length * 6 - 1) * dot;
    const top = foot + h / 2 + ((words.length * 9 - 2) / 2) * dot - line * 9 * dot;
    for (const { column, row, length } of blockText(word)) {
      // Seen from −z, the reader's right is −x.
      const x0 = -(column * dot - width / 2),
        x1 = -((column + length) * dot - width / 2);
      const y = top - row * dot;
      const quad: Vec3[] = [
        [x0, y - dot, -0.045],
        [x1, y - dot, -0.045],
        [x1, y, -0.045],
        [x0, y, -0.045],
      ];
      m.polygon(orientToward(quad, [0, foot, -10]), letters, 2);
    }
  });
  return m;
}

export function exhibitSignColliders(): Collider[] {
  return [-exhibitSizes.post, exhibitSizes.post].map((x) => boxCollider(x, 0.05, 0.16, 0.16, exhibitSizes.foot + exhibitSizes.board[1]));
}

const stone = { bottom: 0x6f655a, top: 0x9b9082 };
const steel = 0x5b5f63;

/** Two stone pillars, a timber beam and the sign over the way through, the badge on top. */
function parkGate() {
  const m = new MeshData();
  for (const side of [-1, 1]) {
    m.box(side * gateRules.pillar, 2.75, 0, 1.4, 5.5, 1.4, stone);
    m.box(side * gateRules.pillar, 5.65, 0, 1.6, 0.3, 1.6, shade(0x6f655a, -0.15));
  }
  m.box(0, 5.25, 0, 2 * gateRules.pillar - 1.4, 0.4, 0.7, timber);
  m.box(0, 7.15, 0, 9.4, 3, 0.3, board);
  for (const side of [-1, 1]) m.box(side * 4.4, 6, 0, 0.25, 1.4, 0.25, timber);
  // The words on both faces, each reading left to right from its own side.
  const dot = 0.17;
  for (const face of [-1, 1])
    parkSign.forEach((word, line) => {
      const width = (word.length * 6 - 1) * dot;
      const z = face * 0.158;
      for (const { column, row, length } of blockText(word)) {
        // Seen from the −z side, the viewer's right is −x.
        const x0 = face * (column * dot - width / 2),
          x1 = face * ((column + length) * dot - width / 2);
        const top = 8.42 - line * 8 * dot - row * dot;
        const quad: Vec3[] = [
          [x0, top - dot, z],
          [x1, top - dot, z],
          [x1, top, z],
          [x0, top, z],
        ];
        m.polygon(orientToward(quad, [0, 7, face * 10]), letters, 2);
      }
    });
  for (const face of [-1, 1]) drawBadge(m, [0, 9.4, face * 0.16], [0, 0, face], [face, 0, 0], 0.75);
  return m;
}

/** The gate's pillars stand this far either side of the road's middle. */
export const gateRules = { pillar: 5.5 };

const tower = { half: 1.5, leg: 0.22, deck: 5, roof: 6.9 };

/** A timber lookout: four legs, a railed platform and a pitched roof. */
function watchtower() {
  const m = new MeshData();
  const { half, leg, deck, roof } = tower;
  for (const x of [-half, half])
    for (const z of [-half, half]) m.box(x, roof / 2, z, leg, roof, leg, timber);
  m.box(0, deck + 0.1, 0, half * 2 + 0.6, 0.2, half * 2 + 0.6, shade(timber, 0.15));
  for (const s of [-1, 1]) {
    // Braces above head height, and the rails round the platform.
    m.cylinder([-half, 2.4, s * half], [half, deck, s * half], 0.06, 0.06, 4, timber);
    m.cylinder([s * half, 2.4, half], [s * half, deck, -half], 0.06, 0.06, 4, timber);
    m.box(0, deck + 1, s * (half + 0.2), half * 2 + 0.5, 0.1, 0.1, timber);
    m.box(s * (half + 0.2), deck + 1, 0, 0.1, 0.1, half * 2 + 0.3, timber);
  }
  m.cone([0, roof, 0], [0, roof + 1, 0], half * 1.75, 4, 0x3f5b3a);
  return m;
}

/** The ranger hut's size: across, deep and the eaves. */
export const hutSize = { width: 3.6, depth: 3.2, eave: 2.5 };

/** A ranger hut to hide in: timber walls, a pitched roof, its door at the front (−z) with the badge beside it. */
function rangerHut() {
  const m = new MeshData();
  const { width: w, depth: d, eave } = hutSize;
  m.box(0, eave / 2, 0, w, eave, d, { bottom: 0x6e5236, top: 0x8f6e4a });
  // Boards up the walls.
  for (let x = -w / 2 + 0.4; x < w / 2; x += 0.6) for (const s of [-1, 1]) m.box(x, eave / 2, s * (d / 2 + 0.006), 0.05, eave, 0.012, 0x5a4029);
  m.box(-0.5, 1.05, -d / 2 - 0.03, 0.95, 2.1, 0.05, 0x3a2a1c);
  m.box(-0.18, 1.05, -d / 2 - 0.07, 0.07, 0.07, 0.04, 0xc9b083);
  m.box(0.85, 1.55, -d / 2 - 0.02, 0.6, 0.5, 0.03, 0x2f2a22);
  drawBadge(m, [0.85, 1.55, -d / 2 - 0.036], [0, 0, -1], [-1, 0, 0], 0.2);
  // The roof, ridge along x, overhanging.
  for (const s of [-1, 1]) {
    const face: Vec3[] = [
      [-w / 2 - 0.35, eave - 0.05, s * (d / 2 + 0.4)],
      [w / 2 + 0.35, eave - 0.05, s * (d / 2 + 0.4)],
      [w / 2 + 0.35, eave + 0.9, 0],
      [-w / 2 - 0.35, eave + 0.9, 0],
    ];
    m.polygon(orientToward(face, [0, eave + 50, s * 50]), 0x3f5b3a);
    m.polygon(orientToward(face, [0, -50, 0]), 0x2c4029);
    const end: Vec3[] = [
      [(s * w) / 2, eave, -d / 2],
      [(s * w) / 2, eave, d / 2],
      [(s * w) / 2, eave + 0.78, 0],
    ];
    m.polygon(orientToward(end, [s * 50, eave, 0]), 0x8f6e4a);
  }
  return m;
}

/** The story's props' sizes: across, high and deep. */
export const storySizes = { post: [1.6, 2.3, 0.3], generator: [2.4, 1.6, 1.4], fuelCan: [0.36, 0.46, 0.2], tree: [14, 1.0, 1.0] } as const;

/** The ranger post: a map board under a little roof, the badge on it. Its zone lamps are drawn as the power returns. */
function rangerPost() {
  const m = new MeshData();
  const [w, h, d] = storySizes.post;
  m.box(0, h / 2, 0, w, h, d, { bottom: 0x6e5236, top: 0x8f6e4a });
  m.box(0, 1.45, -d / 2 - 0.006, w - 0.2, 1.1, 0.012, 0xd9cfae);
  // The island on the map: a green blob with the road round it.
  m.box(0, 1.45, -d / 2 - 0.018, 0.8, 0.7, 0.012, 0x6b8f4a);
  drawBadge(m, [-0.52, 1.85, -d / 2 - 0.024], [0, 0, -1], [-1, 0, 0], 0.17);
  m.box(0, h + 0.08, 0, w + 0.3, 0.12, d + 0.5, 0x3f5b3a);
  return m;
}

/** The generator: a green cabinet with a breaker panel and an exhaust. */
function generator() {
  const m = new MeshData();
  const [w, h, d] = storySizes.generator;
  m.box(0, h / 2, 0, w, h, d, { bottom: 0x3d5240, top: 0x56704f });
  m.box(0.55, 1.0, -d / 2 - 0.006, 0.8, 0.75, 0.012, 0x2a2c2e);
  for (let i = 0; i < 3; i++) m.box(0.33 + i * 0.22, 1.05, -d / 2 - 0.05, 0.09, 0.24, 0.08, 0xd2422f);
  for (let i = 0; i < 4; i++) m.box(-0.65, 0.55 + i * 0.22, -d / 2 - 0.006, 0.7, 0.07, 0.012, 0x2a2c2e);
  m.cylinder([-0.8, h, 0.3], [-0.8, h + 0.9, 0.3], 0.12, 0.12, 8, 0x55595c);
  m.box(0.6, h + 0.08, 0, 0.5, 0.16, 0.5, 0xf2c21a);
  return m;
}

const mast = { half: 1, leg: 0.14, height: 14 };

/** A radio mast: a lattice of four legs with a dish near the top. */
function radioMast() {
  const m = new MeshData();
  const { half, leg, height } = mast;
  for (const x of [-half, half]) for (const z of [-half, half]) m.box(x, height / 2, z, leg, height, leg, 0x9aa0a4);
  for (let y = 2.4; y < height; y += 2.4)
    for (const s of [-1, 1]) {
      m.cylinder([-half, y, s * half], [half, y + 1.4, s * half], 0.04, 0.04, 4, 0x80868a);
      m.cylinder([s * half, y + 1.4, -half], [s * half, y, half], 0.04, 0.04, 4, 0x80868a);
    }
  m.cylinder([0, height - 1.2, -half - 0.1], [0, height - 1.1, -half - 0.5], 0.6, 0.75, 10, 0xe9e6de);
  m.cylinder([0, height, 0], [0, height + 2.5, 0], 0.05, 0.03, 5, 0xd2422f);
  return m;
}

/** The fuel can: red, with its handle and spout. */
function fuelCan() {
  const m = new MeshData();
  const [w, h, d] = storySizes.fuelCan;
  m.box(0, h / 2, 0, w, h, d, { bottom: 0x9a2418, top: 0xd2422f });
  for (const x of [-0.135, 0.015]) m.box(x, h + 0.035, 0, 0.032, 0.07, 0.055, 0xb83224);
  m.box(-0.06, h + 0.085, 0, 0.182, 0.03, 0.055, 0x8e241b);
  m.cylinder([0.1, h, 0], [0.17, h + 0.1, 0], 0.03, 0.025, 6, 0x2c2e30);
  return m;
}

/** The fallen tree's torn root plate and its crown, each drawn and solid alike. */
const treeEnds = {
  /** The plate's thickness, and its ragged outline in slabs: [bottom, top, half width], m. The lowest is the clod of earth torn up with it, reaching down the slope it lies on. */
  thick: 0.36,
  plate: [
    [-1.4, 0, 0.7],
    [0, 0.35, 0.55],
    [0.35, 1.25, 0.88],
    [1.25, 1.65, 0.5],
  ] as const,
  /** Foliage drums: how far along from the crown end, to which side, radius and height, m. */
  crown: [
    [-0.9, 0.25, 1.15, 1.3],
    [0.7, -0.3, 0.85, 1.0],
  ] as const,
};

/** A tree blown down across the road: its trunk, the torn root plate, snapped limbs and the crown. */
function fallenTree() {
  const m = new MeshData();
  const [w, h, d] = storySizes.tree;
  const r = Math.min(h, d) / 2,
    bark = { bottom: 0x3f2d1e, top: 0x6e5238 };
  // The trunk, a little thinner toward the crown, with the pale wood where it's broken.
  m.cylinder([-w / 2, r, 0], [w / 2, r, 0], r, r * 0.85, 8, bark);
  for (let x = -w / 2 + 2; x < w / 2 - 2; x += 2.3) m.box(x, h - 0.02, 0, 0.5, 0.03, d * 0.35, 0x7d6044);
  // The root plate, torn up on edge, and its broken roots splayed across it.
  const { thick, plate } = treeEnds;
  for (const [y0, y1, half] of plate) m.box(-w / 2, (y0 + y1) / 2, 0, thick, y1 - y0, half * 2, { bottom: 0x2e2218, top: 0x4a3626 });
  const face = -w / 2 - thick / 2;
  for (const [y, z] of [[1.55, 0.25], [1.05, 0.82], [0.2, 0.45], [0.12, -0.4], [0.95, -0.8], [1.5, -0.3]])
    m.cylinder([face, r + 0.1, 0], [face - 0.05, y, z], 0.08, 0.03, 4, 0x6e5238);
  // The crown, flattened by the fall.
  const leaves = { bottom: 0x2f5226, top: 0x4f7a34 };
  for (const [along, side, radius, height] of treeEnds.crown) m.cylinder([w / 2 + along, 0, side], [w / 2 + along, height, side], radius, radius * 0.85, 8, leaves);
  return m;
}

function fallenTreeColliders(): Collider[] {
  const [w, h, d] = storySizes.tree;
  const { thick, plate } = treeEnds;
  return [
    boxCollider(0, 0, w, d, h),
    ...plate.map(([y0, y1, half]) => boxCollider(-w / 2, 0, thick, half * 2, y1, 0, y0)),
    ...treeEnds.crown.map(([along, side, radius, height]) => ({ x: w / 2 + along, z: side, radius: radius * 0.97, height })),
  ];
}

export function mesozoicModel(kind: MesozoicKind) {
  return { parkGate, watchtower, rangerHut, rangerPost, generator, radioMast, fuelCan, fallenTree }[kind]();
}

export function mesozoicColliders(kind: MesozoicKind): Collider[] {
  if (kind === 'parkGate') return [-1, 1].map((s) => boxCollider(s * gateRules.pillar, 0, 1.4, 1.4, 5.8));
  if (kind === 'rangerHut') return [boxCollider(0, 0, hutSize.width, hutSize.depth, hutSize.eave + 0.9)];
  const box = ([w, h, d]: readonly [number, number, number]) => [boxCollider(0, 0, w, d, h)];
  if (kind === 'rangerPost') return box(storySizes.post);
  // With its exhaust pipe.
  if (kind === 'generator') return [...box(storySizes.generator), boxCollider(-0.8, 0.3, 0.24, 0.24, 2.5)];
  if (kind === 'fuelCan') return box(storySizes.fuelCan);
  if (kind === 'fallenTree') return fallenTreeColliders();
  if (kind === 'radioMast') return [-mast.half, mast.half].flatMap((x) => [-mast.half, mast.half].map((z) => boxCollider(x, z, mast.leg, mast.leg, mast.height)));
  const { half, leg, roof } = tower;
  return [-half, half].flatMap((x) => [-half, half].map((z) => boxCollider(x, z, leg, leg, roof)));
}

/** The garrisons' helipads, laid over the ground: a gray circle ringed in white, with an H. */
export function helipadMesh(pads: { x: number; z: number; yaw: number }[], groundAt: (x: number, z: number) => number) {
  const m = new MeshData();
  for (const pad of pads) {
    const c = Math.cos(pad.yaw),
      s = Math.sin(pad.yaw);
    /** A flat patch from corner to corner in the pad's frame, cut small enough to follow the ground. */
    const patch = (corners: [number, number][], lift: number, color: Color, layer: number) => {
      const [a, b, d, e] = corners;
      const n = Math.max(1, Math.ceil(Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(e[0] - a[0], e[1] - a[1])) / 1.2));
      const at = (u: number, v: number): Vec3 => {
        const lx = (a[0] * (1 - u) + b[0] * u) * (1 - v) + (e[0] * (1 - u) + d[0] * u) * v,
          lz = (a[1] * (1 - u) + b[1] * u) * (1 - v) + (e[1] * (1 - u) + d[1] * u) * v;
        const x = pad.x + lx * c + lz * s,
          z = pad.z - lx * s + lz * c;
        return [x, groundAt(x, z) + lift, z];
      };
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          const q = [at(i / n, j / n), at((i + 1) / n, j / n), at((i + 1) / n, (j + 1) / n), at(i / n, (j + 1) / n)];
          for (const tri of [
            [q[0], q[1], q[2]],
            [q[0], q[2], q[3]],
          ])
            m.polygon(orientToward(tri, [pad.x, groundAt(pad.x, pad.z) + 1000, pad.z]), color, layer);
        }
    };
    const sides = 24;
    const ring = (r: number, k: number): [number, number] => [Math.cos((k / sides) * Math.PI * 2) * r, Math.sin((k / sides) * Math.PI * 2) * r];
    for (let k = 0; k < sides; k++) {
      // The gray circle, in three bands so each patch stays small, then the white ring.
      for (const [inner, outer] of [
        [0, 3],
        [3, 6],
        [6, 9],
      ])
        patch([ring(inner, k), ring(outer, k), ring(outer, k + 1), ring(inner, k + 1)], 0.08, 0x77736c, 4);
      patch([ring(7.8, k), ring(8.4, k), ring(8.4, k + 1), ring(7.8, k + 1)], 0.1, 0xf4f1ea, 8);
    }
    const bar = (x0: number, z0: number, x1: number, z1: number) =>
      patch(
        [
          [x0, z0],
          [x1, z0],
          [x1, z1],
          [x0, z1],
        ],
        0.1,
        0xf4f1ea,
        8,
      );
    bar(-3.3, -4, -1.9, 4);
    bar(1.9, -4, 3.3, 4);
    bar(-1.9, -0.7, 1.9, 0.7);
  }
  return m;
}

/** The wires' heights above the ground. */
const wires = [0.5, 1.25, 2, 2.75, 3.5];

/**
 * The fences, following the ground: a post at the start of each run, five wires to the next
 * one, and a yellow warning plate on every fifth run.
 */
export function fenceMesh(fences: FenceRun[][], groundAt: (x: number, z: number) => number) {
  const m = new MeshData();
  const H = mesozoicRules.fenceHeight;
  for (const runs of fences)
    runs.forEach(({ a, b }, i) => {
      const ya = groundAt(a.x, a.z),
        yb = groundAt(b.x, b.z);
      m.box(a.x, ya + (H - 0.3) / 2, a.z, 0.18, H + 0.3, 0.18, steel);
      for (const h of wires) m.cylinder([a.x, ya + h, a.z], [b.x, yb + h, b.z], 0.025, 0.025, 3, 0x2f3336);
      if (i % 5) return;
      // The plate, at the run's middle, seen from either side.
      const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const u = { x: (b.x - a.x) / length, z: (b.z - a.z) / length };
      const cx = (a.x + b.x) / 2,
        cz = (a.z + b.z) / 2,
        cy = (ya + yb) / 2 + 1.65;
      for (const s of [-1, 1]) {
        const at = (along: number, up: number, lift: number): Vec3 => [cx + u.x * along - u.z * s * lift, cy + up, cz + u.z * along + u.x * s * lift];
        const toward: Vec3 = [cx - u.z * s * 10, cy, cz + u.x * s * 10];
        m.polygon(orientToward([at(-0.45, -0.3, 0.04), at(0.45, -0.3, 0.04), at(0.45, 0.3, 0.04), at(-0.45, 0.3, 0.04)], toward), 0xf2c21a, 4);
        // A lightning bolt.
        m.polygon(orientToward([at(0.12, 0.24, 0.05), at(-0.16, -0.02, 0.05), at(0.02, -0.02, 0.05)], toward), 0x1d1d1d, 6);
        m.polygon(orientToward([at(-0.12, -0.24, 0.05), at(0.16, 0.02, 0.05), at(-0.02, 0.02, 0.05)], toward), 0x1d1d1d, 6);
      }
    });
  return m;
}
