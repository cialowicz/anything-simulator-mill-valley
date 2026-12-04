// Dev-only prototypes for the form rework (specs/07-low-poly-look.md), shown in the gallery
// with ?only=crowns. Not part of the game: these are sketches to judge before building.
import { MeshData, mix, type Color, type Vec3 } from './world/lowpoly';
import { treeParts } from './world/models';

function hash(seed: number, slot: number) {
  let h = Math.imul(seed + 1, 0x9e3779b1) ^ Math.imul(slot + 7, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Unit-sphere corners and triangles of an icosahedron split `level` times. */
function icosphere(level: number) {
  const t = (1 + Math.sqrt(5)) / 2;
  const norm = (p: Vec3): Vec3 => {
    const l = Math.hypot(...p);
    return [p[0] / l, p[1] / l, p[2] / l];
  };
  const verts: Vec3[] = (
    [
      [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
      [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
      [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
    ] as Vec3[]
  ).map(norm);
  let faces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  for (let l = 0; l < level; l++) {
    const mids = new Map<string, number>();
    const mid = (a: number, b: number) => {
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      let i = mids.get(key);
      if (i === undefined) {
        i = verts.push(norm([verts[a][0] + verts[b][0], verts[a][1] + verts[b][1], verts[a][2] + verts[b][2]])) - 1;
        mids.set(key, i);
      }
      return i;
    };
    faces = faces.flatMap(([a, b, c]) => {
      const ab = mid(a, b),
        bc = mid(b, c),
        ca = mid(c, a);
      return [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]];
    });
  }
  return { verts, faces };
}

export interface CrownShape {
  /** Center of the mass, and its half-sizes. */
  center: Vec3;
  radius: Vec3;
  /** How far the top leans over, as a share of the half-height, and toward which heading. */
  lean: number;
  /** Lobes bulging out (count, how far) and gaps pulled in (count, how far). */
  lobes: [number, number];
  gaps: [number, number];
  /** The underside squashed to this share of the half-height (oaks are flat beneath). */
  belly: number;
  /** Horizontal bands pulled in this far every `bands` meters (redwood boughs), or 0. */
  bands?: [number, number];
  /** Narrower toward the top by this share (a redwood's spire). */
  taper?: number;
  colors: { dark: Color; light: Color };
}

/**
 * One irregular crown mass: an icosphere pushed out into a few lobes and pulled in at a few
 * gaps, leaning, flat beneath. `normals` chooses how it is lit: "flat" facets, "crown" (each
 * corner's normal mostly pointing away from the crown's middle, so the whole mass shades as one
 * form while the facets still show a little), and the darker insides (dents and the underside)
 * are painted into the corners either way.
 */
export function crownMass(m: MeshData, shape: CrownShape, seed: number, level: number, normals: 'flat' | 'crown') {
  const { verts, faces } = icosphere(level);
  const dirs = (n: number, slot: number, up: number): Vec3[] =>
    Array.from({ length: n }, (_, i) => {
      const a = hash(seed, slot + i * 2) * Math.PI * 2;
      const y = (hash(seed, slot + i * 2 + 1) * 2 - 1) * 0.6 + up;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      return [Math.cos(a) * r, Math.max(-1, Math.min(1, y)), Math.sin(a) * r];
    });
  const lobes = dirs(shape.lobes[0], 10, 0.25);
  const gaps = dirs(shape.gaps[0], 40, 0.1);
  const heading = hash(seed, 3) * Math.PI * 2;
  const [cx, cy, cz] = shape.center;
  const [rx, ry, rz] = shape.radius;
  const reach = (d: Vec3) => {
    let f = 1;
    for (const l of lobes) f += shape.lobes[1] * Math.exp(-(1 - (d[0] * l[0] + d[1] * l[1] + d[2] * l[2])) / 0.25);
    for (const g of gaps) f -= shape.gaps[1] * Math.exp(-(1 - (d[0] * g[0] + d[1] * g[1] + d[2] * g[2])) / 0.06);
    return f;
  };
  const amount = verts.map((d, i) => reach(d) * (1 + (hash(seed, 100 + i) - 0.5) * 0.28));
  const mean = amount.reduce((a, b) => a + b, 0) / amount.length;
  const points = verts.map((d, i): Vec3 => {
    const k = amount[i];
    let y = d[1] * k * ry;
    if (y < 0) y *= shape.belly;
    let x = d[0] * k * rx,
      z = d[2] * k * rz;
    if (shape.bands) {
      // Bough layers: pulled in between them, more so toward the top.
      const [step, depth] = shape.bands;
      const phase = (y + cy + hash(seed, 5) * step) / step;
      const pull = 1 - depth * Math.pow(Math.abs(Math.sin(Math.PI * phase)), 3);
      x *= pull;
      z *= pull;
      // Boughs droop: the farther out, the lower.
      y -= 0.35 * step * Math.hypot(d[0], d[2]) * (1 - pull) / depth;
    }
    if (shape.taper) {
      const up = (y + ry) / (2 * ry);
      x *= 1 - shape.taper * up * up;
      z *= 1 - shape.taper * up * up;
    }
    const tilt = (shape.lean * (y + ry)) / (2 * ry);
    return [cx + x + Math.cos(heading) * tilt * rx, cy + y, cz + z + Math.sin(heading) * tilt * rz];
  });
  // Darker in the dents and underneath, lighter on the lobes facing up.
  const tone = verts.map((d, i) => {
    const out = Math.max(-1, Math.min(1, (amount[i] - mean) / 0.25));
    return Math.max(0, Math.min(1, 0.5 + 0.35 * d[1] + 0.3 * out));
  });
  const middle: Vec3 = [cx, cy - ry * 0.25, cz];
  for (const f of faces) {
    const tri = f.map((i) => points[i]);
    const colors = f.map((i) => mix(shape.colors.dark, shape.colors.light, tone[i]));
    const start = m.vertexCount;
    m.polygon(tri, colors);
    if (normals !== 'crown' || m.vertexCount === start) continue;
    const fn = m.normals.slice(start * 3, start * 3 + 3);
    for (let k = 0; k < 3; k++) {
      const p = tri[k];
      const r: Vec3 = [p[0] - middle[0], (p[1] - middle[1]) * 1.2, p[2] - middle[2]];
      const rl = Math.hypot(...r) || 1;
      const n: Vec3 = [fn[0] * 0.35 + (r[0] / rl) * 0.65, fn[1] * 0.35 + (r[1] / rl) * 0.65, fn[2] * 0.35 + (r[2] / rl) * 0.65];
      const nl = Math.hypot(...n) || 1;
      m.normals.splice((start + k) * 3, 3, n[0] / nl, n[1] / nl, n[2] / nl);
    }
  }
  return m;
}

const leaf = { oak: { dark: 0x22401c, light: 0x6f9a3a }, bay: { dark: 0x24401f, light: 0x5f8a3d }, redwood: { dark: 0x12301e, light: 0x3f6b3a }, eucalyptus: { dark: 0x34503d, light: 0x8aa58a } };

/** Sketch crowns over the real trunks: an oak, a bay, a redwood and a eucalyptus, each in a few seeds. */
export function crownSketches(normals: 'flat' | 'crown', level: number) {
  const out: { name: string; mesh: MeshData; x: number }[] = [];
  const kinds = [
    ['oak', (): CrownShape => ({ center: [0, 6.2, 0], radius: [6, 3.3, 5.4], lean: 0.45, lobes: [5, 0.45], gaps: [4, 0.5], belly: 0.4, colors: leaf.oak })],
    ['bay', (): CrownShape => ({ center: [0, 9.5, 0], radius: [4.2, 5.5, 4], lean: 0.55, lobes: [5, 0.45], gaps: [4, 0.5], belly: 0.65, colors: leaf.bay })],
    ['redwood', (s: number): CrownShape => ({ center: [0, 22, 0], radius: [4.6, 17, 4.6], lean: 0.1, lobes: [6, 0.3], gaps: [4, 0.4], belly: 0.9, bands: [3.4, 0.4 + 0.06 * (s % 2)], taper: 0.75, colors: leaf.redwood })],
    ['eucalyptus', (): CrownShape => ({ center: [0, 24, 0], radius: [6.5, 8, 6], lean: 0.6, lobes: [6, 0.5], gaps: [5, 0.55], belly: 0.55, colors: leaf.eucalyptus })],
  ] as const;
  let x = 0;
  for (const [kind, shape] of kinds) {
    for (let s = 0; s < 3; s++) {
      const mesh = new MeshData();
      mesh.append(treeParts(kind, s, true).trunk);
      crownMass(mesh, shape(s), s * 31 + kind.length, level, normals);
      out.push({ name: `${kind}${s}`, mesh, x });
      x += kind === 'redwood' ? 9 : 14;
    }
    x += 4;
  }
  return out;
}
