// Monsters' faces (specs/19-monsters.md#looks-and-sounds): sunken, slanted eyes under a heavy
// scowl, and a gaping mouth full of bad teeth. Scary, in a cartoon way: no blood.
import { orientToward, shade, type Color, type MeshData, type Vec3 } from '../lowpoly';

export type MonsterFace = 'zombie' | 'runner' | 'brute';

/** The colors of each one's eyes and teeth, shared so checks can find them. */
export const monsterFaces: Record<MonsterFace, { eye: Color; teeth: Color; socket: number }> = {
  zombie: { eye: 0xe9e39a, teeth: 0xd8cc92, socket: 0.95 },
  runner: { eye: 0xff5a36, teeth: 0xe8e2cc, socket: 1.15 },
  brute: { eye: 0xffb62e, teeth: 0xe2d6a6, socket: 0.85 },
};
/** Inside the mouth and round the pupils. */
export const mawColor = 0x1a0d10;

/** Where the face is: a point on it, `x` across and `u` up (0 chin, 1 crown) in face heights, `proud` m out. */
export interface FaceFrame {
  at: (x: number, u: number, proud: number) => Vec3;
  /** An eye's middle, across and up, and its size, all in face heights. */
  eye: { x: number; u: number; size: number };
  skin: Color;
}

/** The curve of a lip: how high it is `x` face heights from the middle. */
type Lip = (x: number) => number;

const lips: Record<MonsterFace, { half: number; upper: Lip; lower: Lip }> = {
  // Hanging open, lopsided.
  zombie: { half: 0.15, upper: (x) => 0.262 - 2 * x * x + 0.1 * x, lower: (x) => 0.07 + 4.4 * x * x + 0.12 * x },
  // Stretched wide from cheek to cheek.
  runner: { half: 0.2, upper: (x) => 0.315 - 1.7 * x * x, lower: (x) => 0.06 + 4 * x * x },
  // Clamped in a scowl, its corners dragged down.
  brute: { half: 0.19, upper: (x) => 0.268 - 2.9 * x * x, lower: (x) => 0.185 - 2.4 * x * x },
};

/** Puts a monster's eyes, brows and mouth on `head`; returns the spans that blink and the brows, as a person's. */
export function monsterFace(head: MeshData, kind: MonsterFace, frame: FaceFrame) {
  const { at, eye, skin } = frame;
  const { eye: eyeColor, teeth, socket } = monsterFaces[kind];
  const mark = (points: [x: number, u: number][], proud: number, color: Color, layer: number) => {
    const p = points.map(([x, u]) => at(x, u, proud));
    head.polygon(orientToward(p, [p[0][0], p[0][1], -9]), color, layer);
  };
  const spans: [number, number][] = [],
    brows: [number, number][] = [];
  for (const sign of [-1, 1]) {
    /** Within an eye: `dx` outward from the nose, `dy` up, in eye sizes. */
    const near = (dx: number, dy: number): [number, number] => [sign * (eye.x + dx * eye.size), eye.u + dy * eye.size];
    // The socket: a dark hollow, deepest at the eye, and a shadow under the cheekbone.
    for (const [r, dark, proud, layer] of [[0.86, -0.34, 0.0015, 1], [0.66, -0.62, 0.0025, 2]] as const)
      mark(Array.from({ length: 8 }, (_, i) => {
        const a = ((i + 0.5) / 8) * Math.PI * 2;
        return near(0.02 + r * socket * 0.82 * Math.cos(a), -0.06 + r * socket * 0.8 * Math.sin(a));
      }), proud, shade(skin, dark), layer);
    if (kind !== 'brute') mark([[sign * 0.17, 0.4], [sign * 0.25, 0.42], [sign * 0.215, 0.24]], 0.002, shade(skin, -0.24), 1);
    // The eye, cut off slanting by the brow: low at the nose, high at the temple.
    const start = head.vertexCount;
    if (kind === 'runner') mark([near(-0.3, -0.02), near(-0.08, -0.17), near(0.2, -0.1), near(0.34, 0.2), near(0, 0.1)], 0.004, eyeColor, 3);
    else mark([near(-0.42, -0.06), near(-0.12, -0.31), near(0.28, -0.27), near(0.46, 0), near(0.42, 0.28), near(-0.34, 0.03)], 0.004, eyeColor, 3);
    // A pinprick of a pupil (a brute's, a slit).
    const [px, py, w, h] = kind === 'brute' ? [0.04, -0.06, 0.07, 0.2] : kind === 'runner' ? [0.03, -0.02, 0.06, 0.07] : [0.02, -0.09, 0.1, 0.1];
    mark([near(px - w, py), near(px, py - h), near(px + w, py), near(px, py + h)], 0.0055, mawColor, 4);
    spans.push([start, head.vertexCount]);
    // The brow: a solid ridge, down hard over the nose.
    const from = head.vertexCount;
    const thick = kind === 'brute' ? 0.34 : 0.24,
      out = (kind === 'brute' ? 0.2 : 0.13) * eye.size;
    const ridge = (dx: number, dy: number, size: number): Vec3[] => {
      const [x, low] = near(dx, dy),
        [, high] = near(dx, dy + size);
      const front = at(x, (low * 2 + high) / 3, 0);
      return [at(x, low, -0.004), [front[0], front[1], front[2] - out * frameSize(at)], at(x, high, -0.004)];
    };
    head.tube([ridge(-0.62, -0.02, thick), ridge(0, 0.2, thick), ridge(0.66, 0.46, thick * 0.7)], shade(skin, -0.3));
    brows.push([from, head.vertexCount]);
  }
  // The mouth: a dark lip round a darker maw, in strips that follow the face.
  const { half, upper, lower } = lips[kind];
  const strips = 6;
  const xs = Array.from({ length: strips + 1 }, (_, i) => -half + (2 * half * i) / strips);
  for (const [grow, proud, color, layer] of [[0.018, 0.003, shade(skin, -0.45), 1], [0, 0.0045, mawColor, 2]] as const)
    for (let i = 0; i < strips; i++) {
      const wide = 1 + grow / half;
      const [a, b] = [xs[i], xs[i + 1]];
      mark([[a * wide, lower(a) - grow], [b * wide, lower(b) - grow], [b * wide, upper(b) + grow], [a * wide, upper(a) + grow]], proud, color, layer);
    }
  /** A tooth from the upper (`down`) or lower lip: `long` of the way across the mouth there, `tip` as wide at its end. */
  const tooth = (x: number, down: boolean, width: number, long: number, tip: number) => {
    const root = (at: number) => (down ? upper(at) : lower(at));
    const reach = (upper(x) - lower(x)) * long * (down ? -1 : 1);
    const l = x - width / 2,
      r = x + width / 2;
    const end = root(x) + reach;
    mark(tip ? [[l, root(l)], [r, root(r)], [x + (width * tip) / 2, end], [x - (width * tip) / 2, end]] : [[l, root(l)], [r, root(r)], [x, end]], 0.006, teeth, 3);
  };
  if (kind === 'zombie') {
    // Stumps, with gaps.
    for (const [x, long] of [[-0.098, 0.34], [-0.052, 0.27], [0.028, 0.3], [0.072, 0.18], [0.106, 0.36]]) tooth(x, true, 0.036, long, 0.75);
    for (const [x, long] of [[-0.07, 0.24], [-0.012, 0.17], [0.056, 0.28]]) tooth(x, false, 0.036, long, 0.7);
  } else if (kind === 'runner') {
    // Needles, top and bottom.
    for (let i = 0; i < 7; i++) tooth(-0.144 + i * 0.048, true, 0.038, i % 2 ? 0.36 : 0.5, 0);
    for (let i = 0; i < 6; i++) tooth(-0.12 + i * 0.048, false, 0.036, i % 2 ? 0.42 : 0.32, 0);
  } else {
    // Clenched blocks, and two tusks up over the lip.
    for (let i = 0; i < 6; i++) tooth(-0.105 + i * 0.042, false, 0.037, i % 2 ? 0.62 : 0.76, 0.85);
    for (const x of [-0.135, 0.135]) {
      const base = at(x, lower(x) + 0.01, -0.004),
        apex = at(x * 1.06, upper(x) + 0.13, 0);
      head.cone(base, [apex[0], apex[1], apex[2] - 0.07 * frameSize(at)], 0.027 * frameSize(at), 5, teeth);
    }
  }
  return { spans, brows };
}

/** A face height, in meters. */
const frameSize = (at: FaceFrame['at']) => at(0, 1, 0)[1] - at(0, 0, 0)[1];
