// Mill Valley trees, built for hardware instancing: every tree is one small mesh with its
// base at the origin. Variants 0–3 change proportions and shades deterministically.
import { MeshData, mix, shade, turn, type Color, type Vec3 } from '../lowpoly';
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
function limb(m: MeshData, from: Vec3, to: Vec3, r0: number, r1: number, sides: number, color: Color | { bottom: Color; top: Color }) {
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

/** A leafy lump: the usual twenty faces, or a close tree's fuller eighty. */
function leaves(m: MeshData, rich: boolean, seed: number, x: number, y: number, z: number, rx: number, ry: number, rz: number, paint: { bottom: Color; top: Color }) {
  if (rich) m.leafy(x, y, z, rx, ry, rz, paint, seed);
  else m.lump(x, y, z, rx, ry, rz, paint);
}

/**
 * A close redwood tier: the usual six-sided cone's outline, its six corners kept and a point
 * drawn in to `inner` between each pair (ragged boughs), so it keeps the cone's spread and
 * height in 24 triangles.
 */
function tier(m: MeshData, height: number, r: number, inner: number, paint: { bottom: Color; top: Color }) {
  const points = 12;
  // Winds as `MeshData.cone` does round +y, its corners at the same angles, so (p[i], p[i+1], apex) faces out.
  const foot = Array.from({ length: points }, (_, i): Vec3 => {
    const a = (2 * Math.PI * i) / points,
      k = i % 2 ? inner : 1;
    return [-Math.sin(a) * r * k, 0, -Math.cos(a) * r * k];
  });
  const apex: Vec3 = [0, height, 0],
    center: Vec3 = [0, 0, 0];
  for (let i = 0; i < points; i++) {
    const j = (i + 1) % points;
    m.paintedPolygon([foot[i], foot[j], apex], paint, 0, height);
    m.paintedPolygon([center, foot[j], foot[i]], paint, 0, height);
  }
}

/** Coast redwood: a tall reddish trunk under stacked, faceted cones. */
function redwood(v: number, rich: boolean): TreeParts {
  const trunk = new MeshData(),
    crown = new MeshData();
  const H = 26 + hash(v, 0) * 12 * 0.98;
  const base = 1.2 + hash(v, 1) * 0.45;
  const green = mix(0x30603a, 0x3d6e3c, hash(v, 2));
  // Massive, buttressed, fibrous red trunk, bare for the lower third.
  limb(trunk, [0, -0.2, 0], [0, H * 0.3, 0], base * 1.3, base * 0.75, 7, { bottom: 0x6a3322, top: 0x93502f });
  limb(trunk, [0, H * 0.3, 0], [0, H * 0.75, 0], base * 0.75, base * 0.3, 6, { bottom: 0x8c4a2c, top: 0x9a5434 });
  // A narrow, columnar crown of drooping tiers that taper only near the top.
  const crownBottom = H * (0.3 + hash(v, 3) * 0.06);
  const tiers = 6;
  const width = H * (0.1 + hash(v, 4) * 0.025);
  for (let k = 0; k < tiers; k++) {
    const t = k / tiers;
    const y = crownBottom + (H - crownBottom) * t * 0.86;
    const r = width * (1 - t * t * 0.75) * (0.9 + hash(v, 10 + k) * 0.2);
    const top = k === tiers - 1 ? H : y + (H - crownBottom) * 0.26;
    const paint = { bottom: shade(green, -0.3 + k * 0.03), top: shade(green, 0.04 + k * 0.03) };
    const cone = new MeshData();
    if (rich) tier(cone, top - y, r, 0.6, paint);
    else cone.cone([0, 0, 0], [0, top - y, 0], r, 6, paint);
    crown.append(cone, ...turn('y', k * 1.1 + v, [(hash(v, 20 + k) - 0.5) * r * 0.3, y, (hash(v, 30 + k) - 0.5) * r * 0.3]));
  }
  return { trunk, crown };
}

/** Coast live oak: a short trunk, two big limbs and a broad, lumpy, dark crown. */
function oak(v: number, rich: boolean): TreeParts {
  const trunk = new MeshData(),
    crown = new MeshData();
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
  leaves(crown, rich, v * 8, 0, H * 0.7, 0, spread * 0.72, H * 0.32, spread * 0.68, { bottom: shade(green, -0.3), top: shade(green, 0.1) });
  for (let k = 0; k < 3; k++) {
    const a = lean + (k * Math.PI * 2) / 3 + 0.4;
    const r = H * (0.3 + hash(v, 4 + k) * 0.06);
    const y = H - 0.851 * r * 0.75 - hash(v, 8 + k) * H * 0.12;
    leaves(crown, rich, v * 8 + 1 + k, Math.cos(a) * spread * 0.55, y, Math.sin(a) * spread * 0.55, r, r * 0.75, r, {
      bottom: shade(green, -0.32),
      top: shade(green, 0.06 + k * 0.04),
    });
  }
  return { trunk, crown };
}

/** California bay laurel: several trunks under a dense, upright, rounded olive crown. */
function bay(v: number, rich: boolean): TreeParts {
  const trunk = new MeshData(),
    crown = new MeshData();
  const H = 9 + hash(v, 0) * 4.6;
  const bark = { bottom: 0x4f4636, top: 0x6c604a };
  const green = mix(0x587a35, 0x6a8a3a, hash(v, 1));
  for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI * 2) / 3 + v;
    limb(trunk, [Math.cos(a) * 0.25, -0.2, Math.sin(a) * 0.25], [Math.cos(a) * H * 0.12, H * 0.5, Math.sin(a) * H * 0.12], 0.26, 0.13, 5, bark);
  }
  const w = H * (0.26 + hash(v, 2) * 0.06);
  // Stacked lumps make a tall dome; the top one sets the height exactly.
  const topR = H * 0.2;
  leaves(crown, rich, v * 8, 0, H - 0.851 * topR, 0, topR * 1.2, topR, topR * 1.15, { bottom: shade(green, -0.2), top: shade(green, 0.12) });
  for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI * 2) / 3 + 0.6 + v * 0.5;
    leaves(crown, rich, v * 8 + 1 + k, Math.cos(a) * w * 0.4, H * (0.5 + hash(v, 3 + k) * 0.1), Math.sin(a) * w * 0.4, w, H * 0.22, w, {
      bottom: shade(green, -0.32),
      top: shade(green, 0.04),
    });
  }
  return { trunk, crown };
}

/** Blue gum eucalyptus: a tall pale trunk that forks into wispy, blue-green clumps. */
function eucalyptus(v: number, rich: boolean): TreeParts {
  const trunk = new MeshData(),
    crown = new MeshData();
  const H = 22 + hash(v, 0) * 7.6;
  const bark = { bottom: 0x9c8a70, top: 0xe3dccb };
  const green = mix(0x6f9682, 0x86a892, hash(v, 1));
  const lean = (hash(v, 2) - 0.5) * 1.2;
  const fork: Vec3 = [lean, H * 0.55, 0];
  limb(trunk, [0, -0.2, 0], fork, 0.85, 0.42, 6, bark);
  const tips: Vec3[] = [];
  for (let k = 0; k < 2; k++) {
    const a = hash(v, 3) * Math.PI * 2 + k * Math.PI;
    const tip: Vec3 = [fork[0] + Math.cos(a) * H * 0.12, H * 0.78, Math.sin(a) * H * 0.12];
    tips.push(tip);
    limb(trunk, fork, tip, 0.3, 0.14, 5, bark);
  }
  const clumps: [Vec3, number][] = [
    [[tips[0][0], H * 0.8, tips[0][2]], H * 0.12],
    [[tips[1][0], H * 0.74, tips[1][2]], H * 0.11],
    [[lean * 0.5, H * 0.62, -H * 0.08], H * 0.09],
  ];
  clumps.forEach(([[x, y, z], r], k) => leaves(crown, rich, v * 8 + k, x, y, z, r * 0.75, r * 1.45, r * 0.75, { bottom: shade(green, -0.3), top: shade(green, 0.1) }));
  const topR = H * 0.1;
  leaves(crown, rich, v * 8 + 5, lean * 0.6, H - 0.851 * topR * 1.3, 0, topR * 0.8, topR * 1.3, topR * 0.8, {
    bottom: shade(green, -0.2),
    top: shade(green, 0.14),
  });
  return { trunk, crown };
}

/** A roadside shrub: two overlapping lumps. */
function bush(v: number, rich: boolean): TreeParts {
  const crown = new MeshData();
  const H = 1 + hash(v, 0) * 0.95;
  const green = mix(0x4f7a32, 0x6b8f3a, hash(v, 1));
  const ry = H / (2 * 0.851);
  leaves(crown, rich, v * 8, 0, H / 2 - 0.05, 0, ry * 1.25, ry, ry * 1.15, { bottom: shade(green, -0.3), top: shade(green, 0.1) });
  const a = hash(v, 2) * Math.PI * 2;
  crown.blob(Math.cos(a) * ry * 0.8, H * 0.32, Math.sin(a) * ry * 0.8, ry * 0.8, H * 0.32, ry * 0.75, {
    bottom: shade(green, -0.25),
    top: shade(green, 0.16),
  }, 4);
  return { trunk: new MeshData(), crown };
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
  redwood: { bark: 0x8c4a2c, green: 0x36673b, crownBottom: 0.3 },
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

/**
 * A far-away stand-in for `treeModel(kind, variant)`: the same height and crown spread in a
 * single cone or lump over a stub of trunk, about a fifth of the triangles.
 */
export function treeFarModel(kind: TreeKind, variant: number): MeshData {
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
  if (kind === 'redwood') {
    m.cone([0, bottom, 0], [0, H, 0], R, 6, { bottom: shade(green, -0.25), top: shade(green, 0.08) });
  } else {
    // A lump's vertices reach 0.851 of its radii.
    const ry = (H - bottom) / (2 * 0.851);
    m.lump(0, H - 0.851 * ry, 0, R / 0.851, ry, R / 0.851, { bottom: shade(green, -0.3), top: shade(green, 0.1) });
  }
  return m;
}
