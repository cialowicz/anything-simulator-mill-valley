// Mesozoic Mountain's gate, watchtowers and electric fences (specs/45-mesozoic-mountain.md):
// low-poly, bases at the origin, the gate's way through along z. Their solid parts are in
// `parkColliders`, and the fences' in world/mesozoic.ts.
import { MeshData, orientToward, shade, type Color, type Vec3 } from '../lowpoly';
import { boxCollider, type Collider } from '../../physics/world';
import { mesozoicRules, type FenceRun } from '../mesozoic';
import { drawBadge } from './liveries';

export const mesozoicKinds = ['parkGate', 'watchtower'] as const;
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

const stone = { bottom: 0x6f655a, top: 0x9b9082 };
const timber = 0x5a4330;
const board = 0x26221c;
const letters: Color = 0xf0b41e;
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

export function mesozoicModel(kind: MesozoicKind) {
  return kind === 'parkGate' ? parkGate() : watchtower();
}

export function mesozoicColliders(kind: MesozoicKind): Collider[] {
  if (kind === 'parkGate') return [-1, 1].map((s) => boxCollider(s * gateRules.pillar, 0, 1.4, 1.4, 5.8));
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
