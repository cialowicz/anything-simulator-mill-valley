// The ram-air canopy you fly down under (specs/54-steerable-canopy.md#how-it-looks): a
// rectangular wing arched over you, nine cells in stripes with their mouths open along the
// leading edge, on lines from your shoulders. Each cell's trailing edge is a flap of its own,
// so the renderer can pull it down as that side's toggle is pulled.
import { MeshData, orientToward, type Color, type Vec3 } from '../lowpoly';

/** The wing's measurements, m, in its frame: the harness at the origin, forward −z. */
export const canopyShape = {
  span: 8.5,
  chord: 3,
  cells: 9,
  /** The arch: the radius of the circle the wing bends round, and the top of the wing over the harness. */
  radius: 6.4,
  top: 5.6,
  /** Where the flaps hinge, along the chord from its middle. */
  hinge: 0.7,
};

const stripes: Color[] = [0xd8392c, 0xf4f1ea, 0xf2c230];
const mouth: Color = 0x2a2522;
const line: Color = 0x6f7378;

/** The airfoil's top and bottom, out from the arch, at stations along the chord (z) up to the hinge. */
const stations = [-1.5, -1.2, -0.6, 0.1, 0.7];
const topAt = [0.05, 0.28, 0.36, 0.3, 0.2];
const bottomAt = [-0.2, -0.185, -0.15, -0.105, -0.06];
/** The flap's trailing edge, out from the arch. */
const trailing = 0;

export interface CanopyFlap {
  /** In the flap's own frame: x along the span, y out from the arch, z back along the chord; the hinge at the origin. */
  mesh: MeshData;
  /** Where its hinge is, in the wing's frame. */
  hinge: Vec3;
  /** Its roll about the chord (z), radians, to sit on the arch. */
  roll: number;
  /** Whose toggle pulls it, and how far (0–1) at a full pull. */
  side: 'left' | 'right' | 'both';
  weight: number;
}

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];

/** A face, wound to face `out` (a direction). */
function face(m: MeshData, points: Vec3[], out: Vec3, color: Color) {
  const c = scale(points.reduce(add, [0, 0, 0]), 1 / points.length);
  m.polygon(orientToward(points, add(c, out)), color);
}

export function canopyModel() {
  const s = canopyShape;
  const outer = s.radius + Math.max(...topAt);
  // Half the arch's angle, so the wing is its span across at its widest.
  const half = Math.asin(s.span / 2 / outer);
  const center = s.top - outer;
  const angle = (k: number) => -half + (2 * half * k) / s.cells;
  /** Out from the arch at edge angle θ. */
  const normal = (t: number): Vec3 => [Math.sin(t), Math.cos(t), 0];
  /** Along the span at θ, toward the right. */
  const along = (t: number): Vec3 => [Math.cos(t), -Math.sin(t), 0];
  /** A point `h` out from the arch at angle θ, `z` along the chord. */
  const at = (t: number, z: number, h: number): Vec3 => [(s.radius + h) * Math.sin(t), center + (s.radius + h) * Math.cos(t), z];

  const wing = new MeshData();
  for (let k = 0; k < s.cells; k++) {
    const a = angle(k),
      b = angle(k + 1),
      mid = (a + b) / 2;
    const color = stripes[k % stripes.length];
    const n = normal(mid);
    for (let i = 0; i + 1 < stations.length; i++) {
      const z0 = stations[i],
        z1 = stations[i + 1];
      face(wing, [at(a, z0, topAt[i]), at(b, z0, topAt[i]), at(b, z1, topAt[i + 1]), at(a, z1, topAt[i + 1])], n, color);
      face(wing, [at(a, z0, bottomAt[i]), at(b, z0, bottomAt[i]), at(b, z1, bottomAt[i + 1]), at(a, z1, bottomAt[i + 1])], scale(n, -1), color);
    }
    // The open mouth along the leading edge, and the back closed where the flap hinges.
    face(wing, [at(a, stations[0], topAt[0]), at(b, stations[0], topAt[0]), at(b, stations[0], bottomAt[0]), at(a, stations[0], bottomAt[0])], [0, 0, -1], mouth);
    const last = stations.length - 1;
    face(wing, [at(a, stations[last], topAt[last]), at(b, stations[last], topAt[last]), at(b, stations[last], bottomAt[last]), at(a, stations[last], bottomAt[last])], [0, 0, 1], color);
  }
  // The end ribs.
  for (const [k, out] of [
    [0, -1],
    [s.cells, 1],
  ] as const) {
    const t = angle(k);
    const outline = [...stations.map((z, i) => at(t, z, topAt[i])), ...stations.map((z, i) => at(t, z, bottomAt[i])).reverse()];
    face(wing, outline, scale(along(t), out), stripes[(k === 0 ? 0 : s.cells - 1) % stripes.length]);
  }
  // The lines, from the risers at your shoulders to the underside: at each edge in front, every other one behind.
  for (let k = 0; k <= s.cells; k++) {
    const t = angle(k);
    const riser: Vec3 = [t < 0 ? -0.2 : 0.2, 0.1, 0];
    for (const i of k % 2 ? [1] : [1, 3]) wing.cylinder(riser, at(t, stations[i], bottomAt[i]), 0.008, 0.008, 3, line);
  }

  // The flaps: the chord behind the hinge, a wedge from the wing's thickness there to its trailing edge.
  const flaps: CanopyFlap[] = [];
  const last = stations.length - 1;
  const middle = (topAt[last] + bottomAt[last]) / 2;
  const length = s.chord / 2 - s.hinge;
  for (let k = 0; k < s.cells; k++) {
    const mid = (angle(k) + angle(k + 1)) / 2;
    const width = 2 * (s.radius + middle) * Math.sin(half / s.cells);
    const w = width / 2,
      up = topAt[last] - middle,
      down = bottomAt[last] - middle,
      end = trailing - middle;
    const m = new MeshData();
    const color = stripes[k % stripes.length];
    face(m, [[-w, up, 0], [w, up, 0], [w, end, length], [-w, end, length]], [0, 1, 0], color);
    face(m, [[-w, down, 0], [w, down, 0], [w, end, length], [-w, end, length]], [0, -1, 0], color);
    face(m, [[-w, up, 0], [-w, down, 0], [-w, end, length]], [-1, 0, 0], color);
    face(m, [[w, up, 0], [w, down, 0], [w, end, length]], [1, 0, 0], color);
    const off = (k - (s.cells - 1) / 2) / ((s.cells - 1) / 2);
    flaps.push({
      mesh: m,
      hinge: at(mid, s.hinge, middle),
      roll: -mid,
      side: Math.abs(off) < 1e-6 ? 'both' : off < 0 ? 'left' : 'right',
      weight: 0.4 + 0.6 * Math.abs(off),
    });
  }
  return { wing, flaps };
}
