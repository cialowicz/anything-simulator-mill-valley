// Mesozoic Mountain's badge and the paint its vehicles wear (specs/45-mesozoic-mountain.md#vehicles).
// A livery is a paint color of its own: a car built in one of `parkPaint` is drawn with the
// park's markings, so it travels wherever the color does, other players' screens included.
import { MeshData, decalLayer, orientToward, shade, type Color, type Vec3 } from '../lowpoly';

/** The two liveries, by the paint that stands for each. Neither is a traffic or garage color. */
export const parkPaint = {
  /** Yellow below, fading to green, under a red roof. */
  tour: 0xe0b81e,
  /** Tan with a red hood: the ranger and rescue trucks. */
  ranger: 0xc9b083,
};

export const isLivery = (paint: number) => paint === parkPaint.tour || paint === parkPaint.ranger;

export const parkBadge = { amber: 0xe9971f, mountain: 0x2b2a26, snow: 0xf4f1ea, neck: 0x3f7a3a };

const green: Color = 0x4a9c34;
const red: Color = 0xb92d1c;

/**
 * The badge: an amber disc with a dark, white-capped mountain and a long-necked dinosaur's head
 * over it. Drawn flat at `center`, facing along `normal`, `right` running across it as seen.
 */
export function drawBadge(m: MeshData, center: Vec3, normal: Vec3, right: Vec3, radius: number) {
  const up: Vec3 = [0, 1, 0];
  const face = (points: [number, number][], lift: number, color: Color) => {
    const at = points.map(([u, v]): Vec3 => [0, 1, 2].map((k) => center[k] + right[k] * u * radius + up[k] * v * radius + normal[k] * lift) as Vec3);
    m.polygon(orientToward(at, [center[0] + normal[0] * 10, center[1], center[2] + normal[2] * 10]), color, decalLayer(lift));
  };
  face(Array.from({ length: 14 }, (_, i): [number, number] => [Math.cos((i / 14) * Math.PI * 2), Math.sin((i / 14) * Math.PI * 2)]), 0.006, parkBadge.amber);
  // The neck rises behind the mountain's shoulder, the small head looking left.
  face([[0.2, -0.55], [0.5, -0.55], [0.42, 0.45], [0.28, 0.45]], 0.009, parkBadge.neck);
  face([[-0.02, 0.45], [0.42, 0.45], [0.38, 0.66], [0.12, 0.66], [-0.02, 0.57]], 0.009, parkBadge.neck);
  face([[-0.82, -0.55], [0.72, -0.55], [-0.18, 0.4]], 0.012, parkBadge.mountain);
  face([[-0.34, 0.23], [-0.02, 0.23], [-0.18, 0.4]], 0.015, parkBadge.snow);
}

/** A vertex of a painted triangle: where it is, and how light that bit of paint was. */
interface Point {
  p: Vec3;
  f: number;
}

/** Splits a convex polygon by the plane where `side` is zero: the part at or above it, and below. */
function split(polygon: Point[], side: (p: Vec3) => number): [Point[], Point[]] {
  const above: Point[] = [],
    below: Point[] = [];
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length];
    const sa = side(a.p),
      sb = side(b.p);
    (sa >= 0 ? above : below).push(a);
    if (sa >= 0 !== sb >= 0) {
      const t = sa / (sa - sb);
      const c: Point = { p: [0, 1, 2].map((k) => a.p[k] + (b.p[k] - a.p[k]) * t) as Vec3, f: a.f + (b.f - a.f) * t };
      above.push(c);
      below.push(c);
    }
  });
  return [above, below];
}

/** Where on the car the markings go, in its own frame. */
export interface LiveryFrame {
  /** Half the body's width: the doors' faces. */
  half: number;
  /** The car's height, for the roof. */
  height: number;
  /** Where the hood ends and the cab begins (−z is forward). */
  hood: number;
  /** The doors' lower edge and the belt under the windows. */
  sill: number;
  belt: number;
}

/**
 * `body` repainted in livery `paint`: whatever was that color (in any of its shades) takes the
 * livery's colors, with three slanting claw marks and the badge on each side.
 */
export function parkLivery(body: MeshData, paint: Color, at: LiveryFrame): MeshData {
  const rgb = [(paint >> 16) & 255, (paint >> 8) & 255, paint & 255];
  /** How light a shade of the paint (r, g, b) is, or null if it's some other color. */
  const shadeOf = (r: number, g: number, b: number) => {
    const f = g / rgb[1];
    return f >= 0.5 && f <= 1.2 && Math.abs(r - rgb[0] * f) <= 4 && Math.abs(b - rgb[2] * f) <= 4 ? f : null;
  };
  const tour = paint === parkPaint.tour;
  // The fade, from the sill up to the belt.
  const low = at.sill + (at.belt - at.sill) * 0.35,
    high = at.sill + (at.belt - at.sill) * 0.85;
  const mixed = (a: Color, b: Color, t: number): Color => [16, 8, 0].reduce((c, s) => c | (Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s), 0);
  const base = (y: number) => (tour ? mixed(paint, green, Math.max(0, Math.min(1, (y - low) / (high - low)))) : paint);
  // Three claw marks raked across the back door.
  const claws = { z: at.hood + 1.1, y: (at.sill + at.belt) / 2, slant: 0.55, apart: 0.3, width: 0.11, from: at.sill + 0.04, to: at.belt - 0.04 };

  const out = new MeshData();
  const { positions: p, normals: n, colors: c } = body;
  for (let i = 0; i < p.length; i += 9) {
    const points = [0, 1, 2].map((k) => ({ p: [p[i + k * 3], p[i + k * 3 + 1], p[i + k * 3 + 2]] as Vec3, k: (i / 3 + k) * 4 }));
    const shades = points.map((v) => shadeOf(c[v.k], c[v.k + 1], c[v.k + 2]));
    if (shades.some((f) => f === null)) {
      for (const v of points) {
        out.positions.push(...v.p);
        out.normals.push(n[i], n[i + 1], n[i + 2]);
        out.colors.push(c[v.k], c[v.k + 1], c[v.k + 2], c[v.k + 3]);
      }
      continue;
    }
    const layer = 255 - c[points[0].k + 3];
    const triangle: Point[] = points.map((v, k) => ({ p: v.p, f: shades[k]! }));
    const add = (piece: Point[], color: (q: Point) => Color) => {
      if (piece.length >= 3) out.polygon(piece.map((q) => q.p), piece.map((q) => shade(color(q), q.f - 1)), layer);
    };
    const up = n[i + 1];
    const roof = tour && up > 0.6 && points.every((v) => v.p[1] > at.height - 0.25);
    const hood = !tour && up > 0.6 && points.every((v) => v.p[1] > at.sill + 0.2 && v.p[2] <= at.hood + 0.02);
    if (roof || hood) {
      add(triangle, () => red);
      continue;
    }
    // Cut out the claw marks from the sides, then paint what's left.
    let rest: Point[][] = [triangle];
    if (Math.abs(n[i]) > 0.7)
      for (let k = 0; k < 3; k++) {
        const u = (q: Vec3) => q[2] - claws.z - (k - 1) * claws.apart + (q[1] - claws.y) * claws.slant;
        rest = rest.flatMap((piece) => {
          let inside = piece;
          const outside: Point[][] = [];
          for (const side of [(q: Vec3) => u(q) + claws.width / 2, (q: Vec3) => claws.width / 2 - u(q), (q: Vec3) => q[1] - claws.from, (q: Vec3) => claws.to - q[1]]) {
            const [keep, drop] = split(inside, side);
            if (drop.length >= 3) outside.push(drop);
            inside = keep;
            if (inside.length < 3) break;
          }
          add(inside, () => red);
          return outside;
        });
      }
    for (const piece of rest) {
      if (!tour) {
        add(piece, () => paint);
        continue;
      }
      // Cut at the fade's two edges, so the colors blend between them only.
      const [above, under] = split(piece, (q) => q[1] - low);
      const [top, middle] = split(above, (q) => q[1] - high);
      for (const part of [under, middle, top]) add(part, (q) => base(q.p[1]));
    }
  }
  const radius = Math.min(0.22, (at.belt - at.sill) * 0.36);
  for (const side of [-1, 1]) drawBadge(out, [side * at.half, (at.sill + at.belt) / 2, at.hood + 0.42], [side, 0, 0], [0, 0, -side], radius);
  return out;
}
