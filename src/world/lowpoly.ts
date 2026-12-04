// Engine-independent builder for the game's flat-shaded, low-poly look.
//
// Every face gets its own vertices so lighting stays faceted. Surfaces carry no textures:
// each vertex takes a color from a vertical gradient. By default a primitive's gradient runs
// from a slightly darker shade of its color at its lowest point to a slightly lighter shade
// at its highest point, which gives every model the same soft, sunlit look.
export type Vec3 = [number, number, number];
export type Color = number; // 0xRRGGBB
export interface Gradient {
  bottom: Color;
  top: Color;
}
export type Paint = Color | Gradient;

/** Multiply each channel of a color, clamped to 0–255. `amount` of 0.1 is 10% lighter. */
export function shade(color: Color, amount: number): Color {
  const f = 1 + amount;
  const r = Math.min(255, Math.max(0, Math.round(((color >> 16) & 255) * f)));
  const g = Math.min(255, Math.max(0, Math.round(((color >> 8) & 255) * f)));
  const b = Math.min(255, Math.max(0, Math.round((color & 255) * f)));
  return (r << 16) | (g << 8) | b;
}

export function mix(a: Color, b: Color, t: number): Color {
  const ch = (shift: number) =>
    Math.round(((a >> shift) & 255) * (1 - t) + ((b >> shift) & 255) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** The house style: every plain color becomes a gentle bottom-to-top gradient. */
export function gradient(paint: Paint): Gradient {
  return typeof paint === 'number' ? { bottom: shade(paint, -0.2), top: shade(paint, 0.08) } : paint;
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const centroid = (points: Vec3[]): Vec3 => {
  const c: Vec3 = [0, 0, 0];
  for (const p of points) for (let k = 0; k < 3; k++) c[k] += p[k] / points.length;
  return c;
};
/** Newell's (unnormalized) polygon normal. */
function newell(points: Vec3[]): Vec3 {
  const n: Vec3 = [0, 0, 0];
  for (let i = 0; i < points.length; i++) {
    const a = points[i],
      b = points[(i + 1) % points.length];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return n;
}

/**
 * Shrinks a flat convex polygon by `margin` on every edge (within its own plane) and lifts it
 * `lift` along its front-face normal: windows, decals and panels that sit just proud of a
 * surface. If the margin would turn it inside out, it shrinks toward the centroid instead.
 */
export function insetPolygon(points: Vec3[], margin: number, lift = 0): Vec3[] {
  const pts = points.filter((p, i) => {
    const q = points[(i + points.length - 1) % points.length];
    return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 1e-9;
  });
  const raw = newell(pts);
  const nl = Math.hypot(...raw) || 1;
  const n: Vec3 = [raw[0] / nl, raw[1] / nl, raw[2] / nl];
  const count = pts.length;
  const edges = pts.map((p, i) => {
    const e = sub(pts[(i + 1) % count], p);
    const l = Math.hypot(...e) || 1;
    return [e[0] / l, e[1] / l, e[2] / l] as Vec3;
  });
  const lines = pts.map((p, i): [Vec3, Vec3] => {
    const inward = cross(n, edges[i]);
    return [[p[0] + inward[0] * margin, p[1] + inward[1] * margin, p[2] + inward[2] * margin], edges[i]];
  });
  let result = pts.map((_, i): Vec3 => {
    const [p1, e1] = lines[(i + count - 1) % count];
    const [p2, e2] = lines[i];
    const denominator = dot(cross(e1, e2), n);
    if (Math.abs(denominator) < 1e-9) return p2;
    const t = dot(cross(sub(p2, p1), e2), n) / denominator;
    return [p1[0] + e1[0] * t, p1[1] + e1[1] * t, p1[2] + e1[2] * t];
  });
  const valid = result.every((q, i) => dot(sub(result[(i + 1) % count], q), edges[i]) > 0);
  if (!valid) {
    const c = centroid(pts);
    result = pts.map((p): Vec3 => [c[0] + (p[0] - c[0]) * 0.5, c[1] + (p[1] - c[1]) * 0.5, c[2] + (p[2] - c[2]) * 0.5]);
  }
  return result.map((q): Vec3 => [q[0] + n[0] * lift, q[1] + n[1] * lift, q[2] + n[2] * lift]);
}

/** Returns the polygon wound so its front face looks toward `target`. */
export function orientToward(points: Vec3[], target: Vec3): Vec3[] {
  return dot(newell(points), sub(target, centroid(points))) >= 0 ? points : points.slice().reverse();
}

/**
 * A rotation about the x, y or z axis (right-handed, radians) followed by a move to
 * `offset`, as the point and normal functions that `MeshData.append` takes.
 */
export function turn(axis: 'x' | 'y' | 'z', angle: number, offset: Vec3 = [0, 0, 0]) {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const rotate = (p: Vec3): Vec3 =>
    axis === 'x'
      ? [p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c]
      : axis === 'y'
        ? [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c]
        : [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]];
  const point = (p: Vec3): Vec3 => {
    const r = rotate(p);
    return [r[0] + offset[0], r[1] + offset[1], r[2] + offset[2]];
  };
  return [point, rotate] as const;
}

/**
 * The depth layer for a decal standing `offset` meters proud of the surface it sits on: one
 * layer per 5 mm, so things farther out are always drawn over things closer in. It tops out at
 * 12 (6 cm), beyond which the gap alone keeps them apart.
 */
export function decalLayer(offset: number) {
  return Math.max(0, Math.min(12, Math.round(offset * 200)));
}

export class MeshData {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  /** RGBA bytes, four per vertex. */
  readonly colors: number[] = [];

  get vertexCount() {
    return this.positions.length / 3;
  }

  get triangleCount() {
    return this.vertexCount / 3;
  }

  /**
   * Adds a flat convex polygon. List the points counter-clockwise as seen from the side
   * that should be visible (the front face). `color` is either one color or one per point.
   * `layer` (one value or one per point) is the polygon's depth layer: how many depth-buffer
   * steps the shared material pulls it toward the camera, so a surface lying on or just proud
   * of another always wins instead of flickering. It is stored as `255 − layer` in alpha.
   */
  polygon(points: Vec3[], color: Color | Color[], layer: number | number[] = 0) {
    if (points.length < 3) return this;
    // Newell's method gives a robust normal for slightly non-planar quads.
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
    const length = Math.hypot(nx, ny, nz);
    if (length < 1e-9) return this;
    nx /= length;
    ny /= length;
    nz /= length;
    const colorOf = (i: number) => (typeof color === 'number' ? color : color[i]);
    const alphaOf = (i: number) => 255 - Math.max(0, Math.min(255, Math.round(typeof layer === 'number' ? layer : layer[i])));
    for (let i = 1; i < points.length - 1; i++) {
      for (const k of [0, i, i + 1]) {
        const p = points[k],
          c = colorOf(k);
        this.positions.push(p[0], p[1], p[2]);
        this.normals.push(nx, ny, nz);
        this.colors.push((c >> 16) & 255, (c >> 8) & 255, c & 255, alphaOf(k));
      }
    }
    return this;
  }

  /** A polygon colored by a gradient between the heights `y0` and `y1`. */
  paintedPolygon(points: Vec3[], paint: Paint, y0: number, y1: number) {
    const g = gradient(paint);
    const span = y1 - y0 || 1;
    return this.polygon(
      points,
      points.map((p) => mix(g.bottom, g.top, Math.min(1, Math.max(0, (p[1] - y0) / span)))),
    );
  }

  /**
   * Connects rings of points into a closed tube, like a fuselage or a car body. Each ring
   * needs the same number of points, wound counter-clockwise when looking from the first
   * ring toward the last. Ends are capped unless `caps` is false.
   */
  loft(rings: Vec3[][], paint: Paint, caps = true) {
    let y0 = Infinity,
      y1 = -Infinity;
    for (const ring of rings)
      for (const p of ring) {
        y0 = Math.min(y0, p[1]);
        y1 = Math.max(y1, p[1]);
      }
    for (let j = 1; j < rings.length; j++) {
      const a = rings[j - 1],
        b = rings[j];
      for (let i = 0; i < a.length; i++) {
        const n = (i + 1) % a.length;
        this.paintedPolygon([a[i], b[i], b[n], a[n]], paint, y0, y1);
      }
    }
    if (caps) {
      this.paintedPolygon(rings[0].slice(), paint, y0, y1);
      this.paintedPolygon(rings[rings.length - 1].slice().reverse(), paint, y0, y1);
    }
    return this;
  }

  /**
   * An axis-aligned box centered on (x, y, z) with size (w, h, d). `top` optionally scales
   * the top face's width and depth to make a tapered or pyramid-like block.
   */
  box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    paint: Paint,
    top: [number, number] = [1, 1],
  ) {
    const b = y - h / 2,
      t = y + h / 2;
    const lower: Vec3[] = [
      [x - w / 2, b, z + d / 2],
      [x + w / 2, b, z + d / 2],
      [x + w / 2, b, z - d / 2],
      [x - w / 2, b, z - d / 2],
    ];
    const tw = (w * top[0]) / 2,
      td = (d * top[1]) / 2;
    const upper: Vec3[] = [
      [x - tw, t, z + td],
      [x + tw, t, z + td],
      [x + tw, t, z - td],
      [x - tw, t, z - td],
    ];
    // Rings wind counter-clockwise looking from below (the first ring) up to the top.
    return this.loft([lower.slice().reverse(), upper.slice().reverse()], paint);
  }

  /**
   * A cylinder or cone along an axis. `radius1` is at `from`, `radius2` at `to`.
   * Low side counts (6–10) keep the faceted look.
   */
  cylinder(from: Vec3, to: Vec3, radius1: number, radius2: number, sides: number, paint: Paint) {
    const axis = sub(to, from);
    const length = Math.hypot(...axis);
    const dir: Vec3 = [axis[0] / length, axis[1] / length, axis[2] / length];
    const helper: Vec3 = Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let u = cross(dir, helper);
    const ul = Math.hypot(...u);
    u = [u[0] / ul, u[1] / ul, u[2] / ul];
    const v = cross(dir, u);
    const ring = (center: Vec3, r: number): Vec3[] =>
      Array.from({ length: sides }, (_, i) => {
        const a = (2 * Math.PI * i) / sides;
        const c = Math.cos(a) * r,
          s = Math.sin(a) * r;
        return [
          center[0] + u[0] * c + v[0] * s,
          center[1] + u[1] * c + v[1] * s,
          center[2] + u[2] * c + v[2] * s,
        ];
      });
    // Rings from `from` to `to`, counter-clockwise looking along the axis direction.
    const rings = [ring(from, Math.max(radius1, 1e-4)), ring(to, Math.max(radius2, 1e-4))];
    return this.loft(rings.map((r) => r.slice().reverse()), paint);
  }

  /** A faceted ball: a low-resolution UV sphere scaled per axis. */
  blob(x: number, y: number, z: number, rx: number, ry: number, rz: number, paint: Paint, detail = 6) {
    const stacks = Math.max(3, Math.round(detail / 2) + 1);
    const g = gradient(paint);
    const point = (i: number, j: number): Vec3 => {
      const phi = (Math.PI * i) / stacks;
      const theta = (2 * Math.PI * j) / detail + (i % 2) * (Math.PI / detail);
      return [
        x + rx * Math.sin(phi) * Math.cos(theta),
        y + ry * Math.cos(phi),
        z + rz * Math.sin(phi) * Math.sin(theta),
      ];
    };
    for (let i = 0; i < stacks; i++)
      for (let j = 0; j < detail; j++) {
        const a = point(i, j),
          b = point(i, j + 1),
          c = point(i + 1, j + 1),
          d = point(i + 1, j);
        if (i === 0) this.paintedPolygon([a, c, d], g, y - ry, y + ry);
        else if (i === stacks - 1) this.paintedPolygon([a, b, d], g, y - ry, y + ry);
        else this.paintedPolygon([a, b, c, d], g, y - ry, y + ry);
      }
    return this;
  }

  /**
   * Like `loft`, but orients itself: rings may wind either way and faces still point
   * outward. `paint` may be a function of (segment, side) for per-face colors; caps ask for
   * segment -1 (first ring) and rings.length - 1 (last ring). Concave rings are capped with a
   * fan from their centroid. The gradient spans `y0`..`y1` (default: the tube's own height),
   * so separate parts of one model can share a single sunlit gradient.
   */
  tube(
    rings: Vec3[][],
    paint: Paint | ((segment: number, side: number) => Paint),
    options: { caps?: boolean; y0?: number; y1?: number } = {},
  ) {
    let y0 = Infinity,
      y1 = -Infinity;
    for (const ring of rings)
      for (const p of ring) {
        y0 = Math.min(y0, p[1]);
        y1 = Math.max(y1, p[1]);
      }
    y0 = options.y0 ?? y0;
    y1 = options.y1 ?? y1;
    const paintOf = typeof paint === 'function' ? paint : () => paint;
    const first = centroid(rings[0]),
      last = centroid(rings[rings.length - 1]);
    const direction = sub(last, first);
    const ringNormal = rings.map(newell).find((n) => Math.hypot(...n) > 1e-9) ?? [0, 0, 0];
    const flip = dot(ringNormal, direction) > 0;
    const ordered = flip ? rings.map((r) => r.slice().reverse()) : rings;
    for (let j = 1; j < ordered.length; j++) {
      const a = ordered[j - 1],
        b = ordered[j];
      for (let i = 0; i < a.length; i++) {
        const n = (i + 1) % a.length;
        // Report sides in the caller's original numbering even when the rings were flipped.
        const side = flip ? (2 * a.length - 2 - i) % a.length : i;
        this.face([a[i], b[i], b[n], a[n]], paintOf(j - 1, side), y0, y1);
      }
    }
    if (options.caps ?? true) {
      this.cap(ordered[0].slice(), paintOf(-1, 0), y0, y1);
      this.cap(ordered[ordered.length - 1].slice().reverse(), paintOf(rings.length - 1, 0), y0, y1);
    }
    return this;
  }

  /** A faceted cone from a round base to an apex, with an optional base cap. */
  cone(base: Vec3, apex: Vec3, radius: number, sides: number, paint: Paint, cap = true) {
    const axis = sub(apex, base);
    const length = Math.hypot(...axis);
    const dir: Vec3 = [axis[0] / length, axis[1] / length, axis[2] / length];
    const helper: Vec3 = Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let u = cross(dir, helper);
    const ul = Math.hypot(...u);
    u = [u[0] / ul, u[1] / ul, u[2] / ul];
    const v = cross(dir, u);
    const ring: Vec3[] = Array.from({ length: sides }, (_, i) => {
      const a = (2 * Math.PI * i) / sides;
      const c = Math.cos(a) * radius,
        s = Math.sin(a) * radius;
      return [base[0] + u[0] * c + v[0] * s, base[1] + u[1] * c + v[1] * s, base[2] + u[2] * c + v[2] * s];
    });
    // The ring winds counter-clockwise around `dir`, so (p[i], p[i+1], apex) faces outward
    // and the base cap needs the ring reversed.
    const y0 = Math.min(apex[1], ...ring.map((p) => p[1])),
      y1 = Math.max(apex[1], ...ring.map((p) => p[1]));
    for (let i = 0; i < sides; i++) this.paintedPolygon([ring[i], ring[(i + 1) % sides], apex], paint, y0, y1);
    if (cap) this.paintedPolygon(ring.slice().reverse(), paint, y0, y1);
    return this;
  }

  /** A twenty-faced lump (an icosahedron scaled per axis): leafy crowns, rocks, bushes. */
  lump(x: number, y: number, z: number, rx: number, ry: number, rz: number, paint: Paint) {
    const t = (1 + Math.sqrt(5)) / 2;
    const k = 1 / Math.hypot(1, t);
    const unit: Vec3[] = [
      [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
      [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
      [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
    ];
    const v = unit.map((p): Vec3 => [x + p[0] * k * rx, y + p[1] * k * ry, z + p[2] * k * rz]);
    const faces = [
      [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
      [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
      [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
      [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
    ];
    const center: Vec3 = [x, y, z];
    for (const f of faces) {
      const tri = f.map((i) => v[i]);
      const outward = dot(newell(tri), sub(centroid(tri), center)) > 0;
      this.paintedPolygon(outward ? tri : tri.reverse(), paint, y - ry, y + ry);
    }
    return this;
  }

  /**
   * A fuller leafy lump (close trees, specs/23-parks-and-trees.md#close-trees): the twenty-faced
   * lump's faces each split in four and pushed out to a sphere, with every corner pulled in by
   * up to `dent` (the same for a given `seed`), so it reads as clusters of leaves. Eighty faces.
   * It reaches exactly as far as the lump on each axis (0.851 of each radius), so a crown keeps
   * its height and spread.
   */
  leafy(x: number, y: number, z: number, rx: number, ry: number, rz: number, paint: Paint, seed = 0, dent = 0.12) {
    const t = (1 + Math.sqrt(5)) / 2;
    const ico: Vec3[] = [
      [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
      [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
      [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
    ];
    const faces = [
      [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
      [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
      [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
      [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
    ];
    // Corners on the unit sphere: the twelve, then one per edge midpoint, shared by both faces.
    const unit: Vec3[] = ico.map((p) => {
      const l = Math.hypot(...p);
      return [p[0] / l, p[1] / l, p[2] / l];
    });
    const mids = new Map<string, number>();
    const mid = (a: number, b: number) => {
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      let i = mids.get(key);
      if (i === undefined) {
        const p: Vec3 = [unit[a][0] + unit[b][0], unit[a][1] + unit[b][1], unit[a][2] + unit[b][2]];
        const l = Math.hypot(...p);
        i = unit.push([p[0] / l, p[1] / l, p[2] / l]) - 1;
        mids.set(key, i);
      }
      return i;
    };
    const tris: number[][] = [];
    for (const [a, b, c] of faces) {
      const ab = mid(a, b),
        bc = mid(b, c),
        ca = mid(c, a);
      tris.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]);
    }
    // Each corner pulled in a repeatable amount; the six points out along the axes (the top
    // among them) stay where the lump's farthest reach is, so the crown keeps its size.
    const reach = t / Math.hypot(1, t);
    const pull = (i: number) => {
      if (Math.max(Math.abs(unit[i][0]), Math.abs(unit[i][1]), Math.abs(unit[i][2])) > 0.999) return 1;
      let h = Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(seed + 13, 0x85ebca6b);
      h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
      h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
      return 1 - dent * (((h ^ (h >>> 15)) >>> 0) / 4294967296);
    };
    const v = unit.map((p, i): Vec3 => {
      const k = pull(i) * reach;
      return [x + p[0] * k * rx, y + p[1] * k * ry, z + p[2] * k * rz];
    });
    const center: Vec3 = [x, y, z];
    for (const f of tris) {
      const tri = f.map((i) => v[i]);
      const outward = dot(newell(tri), sub(centroid(tri), center)) > 0;
      this.paintedPolygon(outward ? tri : tri.reverse(), paint, y - ry, y + ry);
    }
    return this;
  }

  /** A polygon with consecutive duplicate points removed; skipped if fewer than three remain. */
  private face(points: Vec3[], paint: Paint, y0: number, y1: number) {
    const unique = points.filter((p, i) => {
      const q = points[(i + points.length - 1) % points.length];
      return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 1e-9;
    });
    if (unique.length === 4) {
      // A twisted quad shades better as two triangles, each with its own true normal.
      const [a, b, c, d] = unique;
      const n1 = cross(sub(b, a), sub(c, a)),
        n2 = cross(sub(c, a), sub(d, a));
      const l1 = Math.hypot(...n1),
        l2 = Math.hypot(...n2);
      if (l1 > 1e-12 && l2 > 1e-12 && dot(n1, n2) / (l1 * l2) < 0.999) {
        this.paintedPolygon([a, b, c], paint, y0, y1);
        this.paintedPolygon([a, c, d], paint, y0, y1);
        return;
      }
    }
    if (unique.length >= 3) this.paintedPolygon(unique, paint, y0, y1);
  }

  /** A cap facing along the ring's own winding: one polygon if convex, else a centroid fan. */
  private cap(ring: Vec3[], paint: Paint, y0: number, y1: number) {
    const n = newell(ring);
    const convex = ring.every((p, i) => {
      const q = ring[(i + 1) % ring.length],
        r = ring[(i + 2) % ring.length];
      return dot(cross(sub(q, p), sub(r, q)), n) >= -1e-9;
    });
    if (convex) return this.face(ring, paint, y0, y1);
    const c = centroid(ring);
    for (let i = 0; i < ring.length; i++) this.face([c, ring[i], ring[(i + 1) % ring.length]], paint, y0, y1);
  }

  /** Copies another mesh in, optionally moving each vertex (and rotating normals). */
  append(other: MeshData, transform?: (p: Vec3) => Vec3, rotate?: (n: Vec3) => Vec3) {
    for (let i = 0; i < other.positions.length; i += 3) {
      const p: Vec3 = [other.positions[i], other.positions[i + 1], other.positions[i + 2]];
      const n: Vec3 = [other.normals[i], other.normals[i + 1], other.normals[i + 2]];
      const q = transform ? transform(p) : p;
      const m = rotate ? rotate(n) : n;
      this.positions.push(q[0], q[1], q[2]);
      this.normals.push(m[0], m[1], m[2]);
    }
    // One by one: spreading a big mesh's colors into push() overflows the call stack.
    for (let i = 0; i < other.colors.length; i++) this.colors.push(other.colors[i]);
    return this;
  }

  /**
   * Soft edges (specs/07-low-poly-look.md#form): every corner's normal becomes the area-weighted
   * average of the faces meeting at that point less than `angle` degrees from its own face, so a
   * round form shades round while its outline stays faceted. Edges sharper than that (a box's,
   * a hem's) stay hard. Positions and colors don't change.
   */
  smooth(angle = 55) {
    const p = this.positions;
    const faces = p.length / 9;
    const face: Vec3[] = [];
    const area: number[] = [];
    for (let t = 0; t < faces; t++) {
      const o = t * 9;
      const n = cross([p[o + 3] - p[o], p[o + 4] - p[o + 1], p[o + 5] - p[o + 2]], [p[o + 6] - p[o], p[o + 7] - p[o + 1], p[o + 8] - p[o + 2]]);
      const l = Math.hypot(...n);
      face.push(l > 1e-12 ? [n[0] / l, n[1] / l, n[2] / l] : [0, 0, 0]);
      area.push(l);
    }
    const key = (v: number) => `${Math.round(p[v * 3] * 1e4)},${Math.round(p[v * 3 + 1] * 1e4)},${Math.round(p[v * 3 + 2] * 1e4)}`;
    const meeting = new Map<string, number[]>();
    for (let v = 0; v < faces * 3; v++) {
      const k = key(v);
      const list = meeting.get(k);
      if (list) {
        if (list[list.length - 1] !== Math.floor(v / 3)) list.push(Math.floor(v / 3));
      } else meeting.set(k, [Math.floor(v / 3)]);
    }
    const limit = Math.cos((angle * Math.PI) / 180);
    for (let v = 0; v < faces * 3; v++) {
      const f = face[Math.floor(v / 3)];
      if (area[Math.floor(v / 3)] <= 1e-12) continue;
      let x = 0,
        y = 0,
        z = 0;
      for (const t of meeting.get(key(v))!) {
        const g = face[t];
        if (dot(f, g) < limit) continue;
        x += g[0] * area[t];
        y += g[1] * area[t];
        z += g[2] * area[t];
      }
      const l = Math.hypot(x, y, z);
      if (l < 1e-12) continue;
      this.normals[v * 3] = x / l;
      this.normals[v * 3 + 1] = y / l;
      this.normals[v * 3 + 2] = z / l;
    }
    return this;
  }

  /** Mirrors the mesh across x = 0 and appends the mirror, keeping faces outward. */
  mirrorX() {
    const copy = new MeshData();
    for (let i = 0; i < this.positions.length; i += 9) {
      // Reverse each triangle's winding so the mirrored faces still face outward.
      for (const k of [0, 6, 3]) {
        copy.positions.push(-this.positions[i + k], this.positions[i + k + 1], this.positions[i + k + 2]);
        copy.normals.push(-this.normals[i + k], this.normals[i + k + 1], this.normals[i + k + 2]);
        const c = ((i + k) / 3) * 4;
        copy.colors.push(...this.colors.slice(c, c + 4));
      }
    }
    return this.append(copy);
  }

  /**
   * Cuts the mesh into the pieces standing in each `size` m square of ground, by each
   * triangle's middle. Things far apart in one mesh share one huge bounding box, which defeats
   * culling and stretches the sun shadow camera's depth until shadows go wrong.
   */
  split(size: number): MeshData[] {
    const parts = new Map<string, MeshData>();
    const p = this.positions;
    for (let i = 0; i < p.length; i += 9) {
      const key = `${Math.floor((p[i] + p[i + 3] + p[i + 6]) / 3 / size)},${Math.floor((p[i + 2] + p[i + 5] + p[i + 8]) / 3 / size)}`;
      let part = parts.get(key);
      if (!part) parts.set(key, (part = new MeshData()));
      for (let k = i; k < i + 9; k++) {
        part.positions.push(p[k]);
        part.normals.push(this.normals[k]);
      }
      // Three vertices of four color bytes each.
      for (let k = (i / 9) * 12; k < (i / 9) * 12 + 12; k++) part.colors.push(this.colors[k]);
    }
    return [...parts.values()];
  }

  bounds() {
    const min: Vec3 = [Infinity, Infinity, Infinity],
      max: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < this.positions.length; i++) {
      min[i % 3] = Math.min(min[i % 3], this.positions[i]);
      max[i % 3] = Math.max(max[i % 3], this.positions[i]);
    }
    return { min, max };
  }
}
