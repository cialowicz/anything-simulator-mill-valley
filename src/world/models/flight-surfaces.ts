// Rigid ranges in a locally piloted airframe. Keep the ordinary uncut mesh
// for the gallery, traffic and parked planes.
import type { PlaneControls } from '../../physics/plane';
import type { MeshData, Vec3 } from '../lowpoly';

export interface Panel {
  kind: 'aileron' | 'elevator' | 'rudder' | 'stabilator' | 'water';
  side: number;
  from: Vec3;
  to: Vec3;
  first: number;
  end: number;
}

const unit = (x: number) => Math.max(-1, Math.min(1, x));

// Visual travel in degrees. With the nose along -Z, negative X rotation
// raises the trailing edge, and positive Y rotation swings it right.
export function deflection(p: Panel, c: Pick<PlaneControls, 'roll' | 'pitch' | 'yaw' | 'steer'>) {
  switch (p.kind) {
    case 'aileron': return -20 * p.side * unit(c.roll);
    case 'elevator': return -24 * unit(c.pitch);
    case 'stabilator': return -25 * unit(0.8 * unit(c.pitch) + 0.4 * p.side * unit(c.roll));
    case 'rudder': return 28 * unit(c.yaw);
    case 'water': return 32 * unit(c.steer);
  }
}

function between(a: Vec3, b: Vec3, t: number): Vec3 {
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])];
}

/** Both airfoil and fin sections start at the leading edge, with the
 * trailing edge halfway around. Cut through both skins, closing both
 * pieces. The original segment numbers carry stripes across each cut. */
export function surface(m: MeshData, panels: Panel[] | undefined, kind: Exclude<Panel['kind'], 'water'>,
  root: number, rings: Vec3[][], paint: Parameters<MeshData['tube']>[1], bounds: { y0: number; y1: number }) {
  if (!panels) return m.tube(rings, paint, bounds);
  const vertical = kind === 'rudder';
  const span = vertical ? 1 : 0;
  const edge = rings[0].length / 2;
  const at = (r: Vec3[]) => r[0][span];
  const station = (x: number) => {
    const i = rings.findIndex(r => at(r) >= x);
    if (at(rings[i]) === x) return rings[i];
    const a = rings[i - 1], b = rings[i];
    const t = (x - at(a)) / (at(b) - at(a));
    return a.map((v, j) => between(v, b[j], t));
  };
  const strip = (a: number, b: number) => [station(a), ...rings.filter(r => at(r) > a && at(r) < b), station(b)];
  const color = (rows: Vec3[][]) => {
    const segments = rows.map(r => rings.findIndex(v => at(v) > at(r) + 1e-6) - 1);
    return (i: number, j: number) => typeof paint === 'function' ? paint(segments[i] ?? -1, j) : paint;
  };
  const lo = at(rings[0]), hi = at(rings[rings.length - 1]);
  if (vertical ? root > lo : root > 0) {
    const middle = strip(vertical ? lo : -root, root);
    m.tube(middle, color(middle), bounds);
  }
  for (const side of vertical ? [0] : [-1, 1]) {
    const inset = vertical && root === lo ? 0 : 0.004;
    const rows = side < 0 ? strip(lo, -root - inset) : strip(root + inset, hi);
    const tint = color(rows);
    const whole = kind === 'stabilator';
    // One straight axis across the taper, including intermediate paint bands.
    const fraction = whole ? 0.42 : vertical ? 0.74 : 0.71;
    const pivot = (r: Vec3[]) => between(r[0], r[edge], fraction);
    const from = pivot(rows[0]), to = pivot(rows[rows.length - 1]);
    const moving: Vec3[][] = [];
    if (!whole) {
      const fixed = rows.map(r => {
        const z = between(from, to, (at(r) - from[span]) / (to[span] - from[span]))[2];
        const cut = (v: Vec3, offset: number) => between(v, r[edge], (z + offset - v[2]) / (r[edge][2] - v[2]));
        const a = r[edge - 1], b = r[edge + 1];
        moving.push([cut(a, 0.002), r[edge], cut(b, 0.002)]);
        return [...r.slice(0, edge), cut(a, -0.002), cut(b, -0.002), ...r.slice(edge + 1)];
      });
      m.tube(fixed, (i, j) => j === edge ? 0x46505a : tint(i, j > edge ? j - 1 : j), bounds);
    }
    const first = m.vertexCount;
    if (whole) m.tube(rows, tint, bounds);
    else m.tube(moving, (i, j) => j === 2 ? 0x46505a : tint(i, edge - 1 + j), bounds);
    panels.push({ kind, side, from, to, first, end: m.vertexCount });
  }
  return m;
}
