// Mill Valley trees, built for hardware instancing: every tree is one small mesh with its
// base at the origin. Variants 0–3 change proportions and shades deterministically.
import { MeshData, mix, shade, type Color, type Vec3 } from '../lowpoly';
import type { Collider } from '../../physics/world';

export const treeKinds = ['redwood', 'oak', 'bay', 'eucalyptus', 'bush'] as const;
export type TreeKind = (typeof treeKinds)[number];

/** A repeatable pseudo-random number in [0, 1) for a variant and a slot. */
function hash(variant: number, slot: number) {
  let h = Math.imul(variant + 1, 0x9e3779b1) ^ Math.imul(slot + 7, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** A trunk or branch: an open tapered tube (its ends are always hidden in ground or leaves). */
function limb(m: MeshData, from: Vec3, to: Vec3, r0: number, r1: number, sides: number, color: Parameters<MeshData['tube']>[1]) {
  const axis: Vec3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const length = Math.hypot(...axis);
  const d: Vec3 = [axis[0] / length, axis[1] / length, axis[2] / length];
  // Any two directions perpendicular to the axis.
  const helper: Vec3 = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u: Vec3 = [d[1] * helper[2] - d[2] * helper[1], d[2] * helper[0] - d[0] * helper[2], d[0] * helper[1] - d[1] * helper[0]];
  const ul = Math.hypot(...u);
  u[0] /= ul;
  u[1] /= ul;
  u[2] /= ul;
  const v: Vec3 = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
  const ring = (c: Vec3, r: number) =>
    Array.from({ length: sides }, (_, i): Vec3 => {
      const a = (Math.PI * 2 * i) / sides;
      return [
        c[0] + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * r,
        c[1] + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * r,
        c[2] + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * r,
      ];
    });
  m.tube([ring(from, r0), ring(to, r1)], color, { caps: false });
}

/** A tree's two parts: its trunk and limbs, the same near and far, and its crown. */
export interface TreeParts {
  trunk: MeshData;
  crown: MeshData;
}

/** Unit-sphere corners and triangles of an icosahedron split `level` times (each split keeps the corners before it, in order). */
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

/** One crown's shape (specs/23-parks-and-trees.md#crowns). */
interface CrownShape {
  /** Heading of the gap between a blue gum's two main limbs. */
  fork?: number;
  /** Half-sizes of the mass before its lobes. */
  radius: Vec3;
  /** How far the top leans over, as a share of the half-width, toward a heading of its own. */
  lean: number;
  /** Lobes bulging out (how many, how far) and gaps pulled in (how many, how deep). */
  lobes: [number, number];
  gaps: [number, number];
  /** The underside squashed to this share of the half-height (an oak is flat beneath). */
  belly: number;
  dark: Color;
  light: Color;
}

/**
 * One irregular crown mass around the origin: a sphere pushed out into a few lobes and pulled
 * in at a few gaps, leaning, flatter beneath, darker in the dents and underneath and lighter on
 * the lobes facing up. `level` 1 is the usual 80 faces, 2 a close tree's 320 (with the same
 * lobes), 0 a bush's 20. Facet normals: `crownNormals` softens them afterward.
 */
function crownMass(shape: CrownShape, seed: number, level: number) {
  const { verts, faces } = icosphere(level);
  const dirs = (n: number, slot: number, up: number): Vec3[] =>
    Array.from({ length: n }, (_, i) => {
      const a = hash(seed, slot + i * 2) * Math.PI * 2;
      const y = Math.max(-1, Math.min(1, (hash(seed, slot + i * 2 + 1) * 2 - 1) * 0.6 + up));
      const r = Math.sqrt(1 - y * y);
      return [Math.cos(a) * r, y, Math.sin(a) * r];
    });
  const lobes = dirs(shape.lobes[0], 10, 0.25);
  const gaps = dirs(shape.gaps[0], 40, 0.1);
  const heading = hash(seed, 3) * Math.PI * 2;
  const [rx, ry, rz] = shape.radius;
  const reach = (d: Vec3) => {
    let f = 1;
    for (const l of lobes) f += shape.lobes[1] * Math.exp(-(1 - (d[0] * l[0] + d[1] * l[1] + d[2] * l[2])) / 0.25);
    for (const g of gaps) f -= shape.gaps[1] * Math.exp(-(1 - (d[0] * g[0] + d[1] * g[1] + d[2] * g[2])) / 0.06);
    return f;
  };
  // Each corner a little in or out of the smooth shape: leaf clusters.
  const amount = verts.map((d, i) => reach(d) * (1 + (hash(seed, 100 + i) - 0.5) * 0.28));
  const mean = amount.reduce((a, b) => a + b, 0) / amount.length;
  const points = verts.map((d, i): Vec3 => {
    const k = amount[i];
    let y = d[1] * k * ry;
    if (y < 0) y *= shape.belly;
    const tilt = (shape.lean * (y + ry)) / (2 * ry);
    return [d[0] * k * rx + Math.cos(heading) * tilt * rx, y, d[2] * k * rz + Math.sin(heading) * tilt * rz];
  });
  const tone = verts.map((d, i) => {
    const out = Math.max(-1, Math.min(1, (amount[i] - mean) / 0.25));
    return Math.max(0, Math.min(1, 0.5 + 0.35 * d[1] + 0.3 * out));
  });
  const m = new MeshData();
  for (const f of faces)
    m.polygon(
      f.map((i) => points[i]),
      f.map((i) => mix(shape.dark, shape.light, tone[i])),
    );
  return m;
}

/** Moves and stretches `m` so its bounds become `to`'s (a close crown onto its usual one). */
function fitBounds(m: MeshData, to: { min: Vec3; max: Vec3 }) {
  const { min, max } = m.bounds();
  for (let v = 0; v < m.vertexCount; v++)
    for (let k = 0; k < 3; k++) {
      const span = max[k] - min[k] || 1;
      m.positions[v * 3 + k] = to.min[k] + ((m.positions[v * 3 + k] - min[k]) / span) * (to.max[k] - to.min[k]);
    }
  return m;
}

/**
 * Shades a crown as one form: each corner's normal is mostly the outward normal of the
 * ellipsoid the crown fills (its middle a little below its bounds' middle, as a crown is
 * fuller low), with `facet` of its own face's kept so the clusters still show (more on a
 * small bush, whose clusters are what it is).
 */
function crownNormals(m: MeshData, facet = 0.35) {
  const { min, max } = m.bounds();
  const c: Vec3 = [(min[0] + max[0]) / 2, min[1] + (max[1] - min[1]) * 0.42, (min[2] + max[2]) / 2];
  const r: Vec3 = [(max[0] - min[0]) / 2 || 1, (max[1] - min[1]) / 2 || 1, (max[2] - min[2]) / 2 || 1];
  for (let v = 0; v < m.vertexCount; v++) {
    const g: Vec3 = [0, 1, 2].map((k) => (m.positions[v * 3 + k] - c[k]) / (r[k] * r[k])) as Vec3;
    const gl = Math.hypot(...g) || 1;
    const f: Vec3 = [m.normals[v * 3], m.normals[v * 3 + 1], m.normals[v * 3 + 2]];
    const n: Vec3 = [0, 1, 2].map((k) => f[k] * facet + (g[k] / gl) * (1 - facet)) as Vec3;
    // Never turned away from its own face (a dent's or an underside's): pulled round until it isn't.
    const d = n[0] * f[0] + n[1] * f[1] + n[2] * f[2];
    if (d < 0.15) for (let k = 0; k < 3; k++) n[k] += (0.15 - d) * f[k];
    const nl = Math.hypot(...n) || 1;
    for (let k = 0; k < 3; k++) m.normals[v * 3 + k] = n[k] / nl;
  }
  return m;
}

/**
 * A leafy crown, top at `top` over the trunk, bottom no lower than `low` (clear of the trunk's
 * solid bands and of people's heads) and reaching `wide` from the trunk on average (the old
 * crowns' reach: the world draws a tree as wide as its measured crown over the model's, trunk
 * and all, so this sets how thick its trunk is drawn): the usual
 * mass, or for a close tree the finer mass with the same lobes, fitted to the usual one's
 * bounds exactly.
 */
function crown(shape: CrownShape, seed: number, rich: boolean, top: number, low: number, wide: number, bush = false) {
  const level = bush ? 0 : 1;
  const usual = crownMass(shape, seed, level);
  const { min, max } = usual.bounds();
  // Top at `top`; a bush also sits on the ground. Lobes and lean scale with the width.
  const k = (4 * wide) / (max[0] - min[0] + max[2] - min[2]);
  const to = { min: [min[0] * k, bush ? -0.05 : Math.max(low, min[1] + top - max[1]), min[2] * k] as Vec3, max: [max[0] * k, top, max[2] * k] as Vec3 };
  const mesh = fitBounds(rich ? crownMass(shape, seed, level + 1) : usual, to);
  if (shape.fork !== undefined) {
    const dx = Math.cos(shape.fork), dz = Math.sin(shape.fork);
    const cx = (to.max[0] + to.min[0]) / 2, cz = (to.max[2] + to.min[2]) / 2;
    const span = to.max[1] - to.min[1];
    // Separate the upper tufts along the limb axis and reveal more of the fork
    // below. Keep the trunk, total reach and both levels' bounds unchanged.
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const along = ((mesh.positions[i] - cx) * dx + (mesh.positions[i + 2] - cz) * dz) / wide;
      const split = Math.max(0, 1 - Math.abs(along) / 0.54);
      const y = (mesh.positions[i + 1] - to.min[1]) / span;
      mesh.positions[i + 1] += span * (split * (0.14 - 0.5 * y) + 0.09 * along * y);
    }
    fitBounds(mesh, to).smooth(1); // Recompute the facet normals after carving the gap.
  }
  return crownNormals(mesh, bush ? 0.6 : 0.35);
}

/** One redwood tier. */
interface Tier {
  /** Where the tier meets the trunk, its height, how far its boughs reach, and the turn of its corners. */
  y: number;
  height: number;
  r: number;
  turn: number;
}

/**
 * Coast redwood tiers (specs/23-parks-and-trees.md#crowns): each a ragged umbrella of boughs
 * reaching out from the trunk and drooping at the tips. Six bough tips at uneven reach and
 * droop under a point on the trunk; for a close tree a notch between each pair and a ring
 * halfway out where the boughs arch, on the same tips. The underside rises from the tips to
 * the trunk, so it is hollow from below.
 */
function redwoodTier(m: MeshData, t: Tier, v: number, k: number, rich: boolean, paint: (p: Vec3, out: number) => Color) {
  const n = 6;
  const tips = Array.from({ length: n }, (_, i): Vec3 => {
    const a = t.turn + ((i + (hash(v, 200 + k * 16 + i) - 0.5) * 0.5) * Math.PI * 2) / n;
    const r = t.r * (0.78 + hash(v, 300 + k * 16 + i) * 0.44);
    const droop = t.r * (0.22 + hash(v, 400 + k * 16 + i) * 0.2);
    return [Math.cos(a) * r, t.y - droop, Math.sin(a) * r];
  });
  const apex: Vec3 = [(hash(v, 500 + k) - 0.5) * t.r * 0.12, t.y + t.height, (hash(v, 510 + k) - 0.5) * t.r * 0.12];
  const under: Vec3 = [0, t.y + t.height * 0.12, 0];
  let rim: Vec3[] = tips;
  if (rich)
    rim = tips.flatMap((p, i) => {
      const q = tips[(i + 1) % n];
      // Split neighboring sprays by different amounts to break up the conical skirt.
      const reach = 0.18 + 0.17 * hash(v, 610 + k * n + i);
      const notch: Vec3 = [(p[0] + q[0]) * reach, (p[1] + q[1]) / 2 + t.r * (0.45 - reach), (p[2] + q[2]) * reach];
      return [p, notch];
    });
  const out = (p: Vec3) => Math.min(1, Math.hypot(p[0], p[2]) / t.r);
  const tri = (pts: Vec3[]) => m.polygon(pts, pts.map((p) => paint(p, out(p))));
  const N = rim.length;
  if (rich) {
    // The boughs arch: halfway out they stand above the straight line from trunk to tip.
    const mid = rim.map((p): Vec3 => [apex[0] + (p[0] - apex[0]) * 0.5, apex[1] + (p[1] - apex[1]) * 0.5 + t.height * 0.1, apex[2] + (p[2] - apex[2]) * 0.5]);
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      tri([rim[i], mid[j], rim[j]]);
      tri([rim[i], mid[i], mid[j]]);
      tri([mid[i], apex, mid[j]]);
    }
  } else for (let i = 0; i < N; i++) tri([rim[i], apex, rim[(i + 1) % N]]);
  // Indirect skylight on the hollow underside. Darken toward the trunk,
  // retaining a cool edge between overlapping sprays even in flat light.
  const shadeUnder = (p: Vec3) => mix(0x183934, paint(p, out(p)), 0.44 + 0.2 * out(p) + 0.046 * k);
  for (let i = 0; i < N; i++) {
    const face = [rim[i], rim[(i + 1) % N], under];
    m.polygon(face, face.map(shadeUnder));
  }
}

// Blue-green skylight in the skirt remains visible against a shaded slope.
// Match the bottom value on the distant crown to avoid a darkening at the cut.
function redwoodShade(green: Color) {
  return mix(0x183934, green, 0.12);
}

/** Coast redwood: a tall reddish trunk under ragged, drooping tiers that narrow to a spire. */
function redwood(v: number, rich: boolean): TreeParts {
  const trunk = new MeshData(),
    crown = new MeshData();
  const H = 26 + hash(v, 0) * 12 * 0.98;
  const base = 1.2 + hash(v, 1) * 0.45;
  const green = mix(0x2c5c37, 0x3a6a3a, hash(v, 2));
  // Massive, buttressed, fibrous red trunk, bare for the lower third.
  limb(trunk, [0, -0.2, 0], [0, H * 0.3, 0], base * 1.3, base * 0.75, 7, (_, side) => ({
    // Keep red above green even in shade. boughWeights uses green to mark foliage.
    bottom: mix(0x2c291e, 0x5a3c2d, hash(v, 80 + side)),
    top: mix(0x64412e, 0x955f44, hash(v, 80 + side)),
  }));
  limb(trunk, [0, H * 0.3, 0], [0, H * 0.75, 0], base * 0.75, base * 0.3, 6, (_, side) => ({
    bottom: mix(0x64412e, 0x955f44, hash(v, 80 + side)),
    top: mix(0x48362b, 0x674431, hash(v, 90 + side)),
  }));
  // A narrow, columnar crown that tapers only near the top, then to a spire.
  const crownBottom = H * (0.33 + hash(v, 3) * 0.06);
  const span = H - crownBottom;
  const width = H * (0.1 + hash(v, 4) * 0.025);
  const tiers = 7;
  const dark = redwoodShade(green),
    light = shade(green, 0.3);
  const paint = (p: Vec3, out: number) => mix(dark, light, Math.max(0, Math.min(1, 0.6 * ((p[1] - crownBottom) / span) + 0.4 * out)));
  for (let k = 0; k < tiers; k++) {
    // Group a pair of lower whorls. The Canopy Line uses the upper three tiers
    // to choose deck heights, so keep their original spacing on every variant.
    const spacing = k ? (hash(v, 40 + k) - 0.5) * 0.3 : 0;
    const gap = v === 3 ? (k === 2 ? -0.48 : 0) : (k === 1 + v ? 0.48 : 0);
    const t = (k + spacing + gap) / tiers;
    const y = crownBottom + span * t * 0.84;
    const r = width * (1 - Math.pow(t, 2.6) * 0.85) * (0.78 + hash(v, 10 + k) * 0.44);
    const height = k === tiers - 1 ? H - y : span * (0.18 + hash(v, 50 + k) * 0.08);
    const tier = new MeshData();
    redwoodTier(tier, { y, height, r, turn: hash(v, 20 + k) * Math.PI * 2 }, v, k, rich, paint);
    const off = k < tiers - 1 ? r * 0.18 * hash(v, 60 + k) : 0,
      a = hash(v, 70 + k) * Math.PI * 2;
    crown.append(tier, (p) => [p[0] + Math.cos(a) * off * (1 - (p[1] - y) / height), p[1], p[2] + Math.sin(a) * off * (1 - (p[1] - y) / height)]);
  }
  // As wide as the old six-cone crown, about `width` from the trunk: the world draws a tree as wide
  // as its measured crown over the model's, trunk and all, so a wider model would thin every
  // redwood's trunk.
  const { min, max } = crown.bounds();
  const k = (4 * width) / (max[0] - min[0] + max[2] - min[2]);
  for (let i = 0; i < crown.positions.length; i += 3) {
    crown.positions[i] *= k;
    crown.positions[i + 2] *= k;
  }
  // Shaded as one tall form round the trunk.
  crownNormals(crown);
  return { trunk, crown };
}

/** Coast live oak: a short trunk, two big limbs and a broad, low, lopsided dark crown, flat beneath. */
function oak(v: number, rich: boolean): TreeParts {
  const trunk = new MeshData();
  const H = 7.4 + hash(v, 0) * 3.4;
  const bark = { bottom: 0x4a3a2d, top: 0x6f5946 };
  const green = mix(0x55712f, 0x67803a, hash(v, 1));
  limb(trunk, [0, -0.2, 0], [0, H * 0.42, 0], 0.55, 0.36, 6, bark);
  const lean = hash(v, 2) * Math.PI * 2;
  for (const k of [0, 1]) {
    const a = lean + k * Math.PI * 0.95;
    limb(trunk, [0, H * 0.35, 0], [Math.cos(a) * H * 0.3, H * 0.6, Math.sin(a) * H * 0.3], 0.3, 0.14, 5, bark);
  }
  const spread = H * (0.62 + hash(v, 3) * 0.12);
  const shape: CrownShape = { radius: [spread * 0.9, H * 0.4, spread * 0.82], lean: 0.45, lobes: [4 + v % 3, 0.54], gaps: [4, 0.63], belly: 0.45, dark: 0x183735, light: mix(green, 0xdbe991, 0.25) };
  return { trunk, crown: crown(shape, v * 31 + 3, rich, H, H * 0.38, spread * 0.88) };
}

/** California bay laurel: several trunks under a dense, upright, rounded olive crown. */
function bay(v: number, rich: boolean): TreeParts {
  const trunk = new MeshData();
  const H = 9 + hash(v, 0) * 4.6;
  const bark = { bottom: 0x4f4636, top: 0x6c604a };
  const green = mix(0x587a35, 0x6a8a3a, hash(v, 1));
  for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI * 2) / 3 + v;
    limb(trunk, [Math.cos(a) * 0.25, -0.2, Math.sin(a) * 0.25], [Math.cos(a) * H * 0.12, H * 0.5, Math.sin(a) * H * 0.12], 0.26, 0.13, 5, bark);
  }
  const w = H * (0.26 + hash(v, 2) * 0.06);
  const shape: CrownShape = { radius: [w * 1.3, H * 0.36, w * 1.24], lean: 0.55, lobes: [5, 0.5], gaps: [3 + v % 3, 0.58], belly: 0.65, dark: 0x193c36, light: mix(green, 0xcfe4af, 0.28) };
  return { trunk, crown: crown(shape, v * 31 + 5, rich, H, H * 0.32, w * 1.15) };
}

/** Blue gum eucalyptus: a tall pale trunk that forks under a high, open, lopsided blue-green crown. */
function eucalyptus(v: number, rich: boolean): TreeParts {
  const trunk = new MeshData();
  const H = 22 + hash(v, 0) * 7.6;
  const bark = { bottom: 0x9c8a70, top: 0xe3dccb };
  const green = mix(0x6f9682, 0x86a892, hash(v, 1));
  const lean = (hash(v, 2) - 0.5) * 1.2;
  const fork: Vec3 = [lean, H * 0.55, 0];
  limb(trunk, [0, -0.2, 0], fork, 0.85, 0.42, 6, bark);
  for (let k = 0; k < 2; k++) {
    const a = hash(v, 3) * Math.PI * 2 + k * Math.PI;
    limb(trunk, fork, [fork[0] + Math.cos(a) * H * 0.07, H * 0.71, Math.sin(a) * H * 0.07], 0.3, 0.14, 5, bark);
  }
  const shape: CrownShape = { fork: hash(v, 3) * Math.PI * 2, radius: [H * 0.2, H * 0.25, H * 0.18], lean: 0.5, lobes: [5, 0.85], gaps: [5, 0.7], belly: 0.45, dark: shade(green, -0.55), light: shade(green, 0.12) };
  return { trunk, crown: crown(shape, v * 31 + 7, rich, H, H * 0.615, H * 0.16) };
}

/** A roadside shrub: one low, lumpy mass on the ground. */
function bush(v: number, rich: boolean): TreeParts {
  const H = 1 + hash(v, 0) * 0.95;
  const green = mix(0x4f7a32, 0x6b8f3a, hash(v, 1));
  const shape: CrownShape = { radius: [H * 0.75, H * 0.5, H * 0.68], lean: 0.35, lobes: [4, 0.5], gaps: [3, 0.45], belly: 0.7, dark: shade(green, -0.6), light: shade(green, -0.02) };
  return { trunk: new MeshData(), crown: crown(shape, v * 31 + 11, rich, H, 0, H * 0.69, true) };
}

const builders: Record<TreeKind, (variant: number, rich: boolean) => TreeParts> = { redwood, oak, bay, eucalyptus, bush };

/**
 * A tree's trunk and crown, base at the origin: `rich` for a close tree's fuller crown on High
 * (specs/23-parks-and-trees.md#close-trees), with the very same trunk.
 */
export function treeParts(kind: TreeKind, variant: number, rich = false): TreeParts {
  return builders[kind](((Math.round(variant) % 4) + 4) % 4, rich);
}

/** One tree or bush with its base at the origin. Any integer variant works; 0–3 are distinct. */
export function treeModel(kind: TreeKind, variant: number, rich = false): MeshData {
  const { trunk, crown } = treeParts(kind, variant, rich);
  return new MeshData().append(trunk).append(crown);
}

/** Height bands a trunk is measured in: legs and bumpers, then bodies and heads. */
const trunkBands: [number, number][] = [
  [0, 1.1],
  [1.1, 2.2],
];
const trunkCache = new Map<string, Collider[]>();

/** Where the model's surface crosses height `h`: one segment per triangle, as (x, z) pairs. */
function crossings(m: MeshData, h: number): [number, number][][] {
  const p = m.positions;
  const out: [number, number][][] = [];
  for (let i = 0; i < p.length; i += 9) {
    const seg: [number, number][] = [];
    for (const [a, b] of [
      [0, 1],
      [1, 2],
      [2, 0],
    ]) {
      const ya = p[i + a * 3 + 1],
        yb = p[i + b * 3 + 1];
      if ((ya - h) * (yb - h) > 0 || ya === yb) continue;
      const t = (h - ya) / (yb - ya);
      seg.push([p[i + a * 3] + (p[i + b * 3] - p[i + a * 3]) * t, p[i + a * 3 + 2] + (p[i + b * 3 + 2] - p[i + a * 3 + 2]) * t]);
    }
    if (seg.length >= 2) out.push(seg.slice(0, 2));
  }
  return out;
}

/** Groups segments into connected outlines (segments sharing an end, or overlapping within 5 cm). */
function outlines(segments: [number, number][][]): [number, number][][] {
  const groups: [number, number][][] = [];
  for (const seg of segments) {
    const touching = groups.filter((g) => g.some((q) => seg.some((p) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.05)));
    const merged = [...touching.flat(), ...seg];
    for (const g of touching) groups.splice(groups.indexOf(g), 1);
    groups.push(merged);
  }
  return groups;
}

/**
 * The solid trunk (or each stem, for the bay's clump) of `treeModel(kind, variant)`, in model
 * units: in each height band, a circle around each stem where it crosses that band, taken a
 * little inside the corners of the faceted stem so a bumper meets the flats about as often as
 * the edges. The top band reaches up the whole tree. None for bushes, which you push through.
 */
export function trunkColliders(kind: TreeKind, variant: number): Collider[] {
  if (kind === 'bush') return [];
  const key = kind + (((Math.round(variant) % 4) + 4) % 4);
  let list = trunkCache.get(key);
  if (!list) {
    const m = treeModel(kind, variant);
    const top = m.bounds().max[1];
    list = trunkBands.flatMap(([y0, y1], band) => {
      // Each stem's outline halfway up the band; then its outline at the band's foot and top
      // too, each point going to the stem it's nearest.
      const stems = outlines(crossings(m, (y0 + y1) / 2));
      const centers = stems.map((g) => g.reduce((c, q) => [c[0] + q[0] / g.length, c[1] + q[1] / g.length], [0, 0]));
      for (const h of [Math.max(0.05, y0), y1])
        for (const q of crossings(m, h).flat()) {
          const nearest = centers.reduce((best, c, i) => (Math.hypot(c[0] - q[0], c[1] - q[1]) < Math.hypot(centers[best][0] - q[0], centers[best][1] - q[1]) ? i : best), 0);
          stems[nearest].push(q);
        }
      return stems.map((g, i): Collider => {
        const [x, z] = centers[i];
        const radius = 0.95 * Math.max(...g.map((q) => Math.hypot(q[0] - x, q[1] - z)));
        return { x, z, radius, height: band === trunkBands.length - 1 ? top : y1, ...(y0 > 0 && { bottom: y0 }) };
      });
    });
    trunkCache.set(key, list);
  }
  return list;
}

const farLook: Record<TreeKind, { bark: Color; green: Color; crownBottom: number }> = {
  redwood: { bark: 0x694635, green: 0x36673b, crownBottom: 0.3 },
  oak: { bark: 0x5a4838, green: 0x5d7934, crownBottom: 0.38 },
  bay: { bark: 0x5c5240, green: 0x618237, crownBottom: 0.32 },
  eucalyptus: { bark: 0xc8bea8, green: 0x7a9f8a, crownBottom: 0.5 },
  bush: { bark: 0x4f7a32, green: 0x5d8536, crownBottom: 0 },
};

/** The color of a kind's far crown (`treeFarModel`'s, before its shading). */
export function farGreen(kind: TreeKind): Color {
  return farLook[kind].green;
}

/**
 * The far view's tree (specs/35-graphics.md#ultra-everything-in-view): a three-sided pyramid as
 * tall and wide as `treeFarModel(kind, 0)`'s crown, its base halfway down the trunk, in the
 * crown's color. Three triangles, all facing up and out, so it looks solid from the ground or
 * the air. Bushes have none.
 */
export function treePyramidModel(kind: TreeKind): MeshData | null {
  if (kind === 'bush') return null;
  const { min, max } = treeFarModel(kind, 0).bounds();
  const H = max[1];
  const R = (max[0] - min[0] + max[2] - min[2]) / 4;
  const base = (H * farLook[kind].crownBottom) / 2;
  const m = new MeshData();
  const corner = (k: number): Vec3 => [Math.cos((k * 2 * Math.PI) / 3) * R, base, Math.sin((k * 2 * Math.PI) / 3) * R];
  const apex: Vec3 = [0, H, 0];
  // Counter-clockwise from outside: each face's normal points out and up.
  for (let k = 0; k < 3; k++) m.polygon([corner(k), apex, corner(k + 1)], farLook[kind].green);
  return m;
}

// Spend three faces on the tapering bole and fifteen on the crown. Only the lowest
// skirt needs a cap. Stagger the other rims so their tips break up the skyline.
function farRedwood(v: number) {
  const { trunk, crown } = treeParts('redwood', v);
  const bounds = crown.bounds();
  const h = bounds.max[1];
  const span = h - bounds.min[1];
  const radius = (bounds.max[0] - bounds.min[0]) / 2;
  const m = new MeshData();
  m.cone([0, -0.2, 0], [0, h * 0.75, 0], trunk.bounds().max[0], 3, farLook.redwood.bark, false);
  const leaves = new MeshData();
  const green = mix(0x2c5c37, 0x3a6a3a, hash(v, 2));
  for (const [k, [sides, low, high, width]] of [[4, 0, 0.54, 1], [4, 0.29, 0.79, 0.92], [5, 0.56, 1, 0.65]].entries()) {
    const rim = Array.from({ length: sides }, (_, i): Vec3 => {
      const a = (i * 2 * Math.PI) / sides + k * 0.77 + 0.2 * hash(v, k + 10);
      const r = radius * width * (0.88 + 0.24 * hash(v, 30 + k * 5 + i));
      return [r * Math.cos(a), span * (low + 0.065 * hash(v, 60 + k * 5 + i)), r * Math.sin(a)];
    });
    const tip: Vec3 = [0, span * high, 0];
    const edge = mix(redwoodShade(green), shade(green, 0.15), 0.34 + k * 0.27);
    if (!k) leaves.polygon(rim, redwoodShade(green));
    for (let i = 0; i < sides; i++) leaves.polygon([rim[i], tip, rim[(i + 1) % sides]], [edge, shade(green, high * 0.32 - 0.13), edge]);
  }
  return m.append(crownNormals(fitBounds(leaves, bounds)));
}

/** A distant stand-in with the usual height and crown spread in about a fifth of the triangles. */
export function treeFarModel(kind: TreeKind, variant: number): MeshData {
  if (kind === 'redwood') return farRedwood(variant);
  const near = treeModel(kind, variant);
  if (kind === 'bush') return near;
  const { min, max } = near.bounds();
  const H = max[1];
  const R = (max[0] - min[0] + max[2] - min[2]) / 4;
  const look = farLook[kind];
  const green = shade(look.green, (hash(variant, 1) - 0.5) * 0.12);
  const m = new MeshData();
  const bottom = H * look.crownBottom;
  limb(m, [0, -0.2, 0], [0, bottom + (H - bottom) * 0.2, 0], R * 0.12, R * 0.08, 4, look.bark);
  // Shaded as one form, like the nearer crowns, so nothing changes but the outline as it swaps.
  const crown = new MeshData();
  // A lump's vertices reach 0.851 of its radii.
  const ry = (H - bottom) / (2 * 0.851);
  crown.lump(0, H - 0.851 * ry, 0, R / 0.851, ry, R / 0.851, { bottom: shade(green, -0.3), top: shade(green, 0.1) });
  return m.append(crownNormals(crown));
}
