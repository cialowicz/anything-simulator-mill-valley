// The downhill trails' surfaces (specs/52-autumn.md#r3--the-downhill-feel): the tread down each
// line (a 3 m dirt ribbon on its banked, filled bed, out to the foot of its embankment) with its
// built features on it, drawn from the same heights the bike rides, just proud of the ground, so
// the line reads from the saddle.
import { featureHeight, mtbAcross, mtbLineRules, mtbTread, type MtbFeature } from '../gameplay/mtb';
import type { Point } from './map';
import { MeshData, decalLayer, mix, shade, type Color, type Vec3 } from './lowpoly';

export const mtbTrailRules = {
  /** How far over the trail the ribbon is drawn (m), and out on its embankment (m), where the
   *  hillside's creases between its corners would otherwise show through. */
  ribbonLift: 0.03,
  embankmentLift: 0.1,
};

const dirt = 0x8b6844;
const packed = 0x6f5035;
const litter = 0x9a7a4c;

/** A steady 0–1 speckle for (x, z), so the dirt isn't one flat color. */
function speckle(x: number, z: number) {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/** A quad of four corners, wound to face up, split along the diagonal from its first corner. */
function quadUp(m: MeshData, p: Vec3[], colors: Color[], layer: number) {
  const up = (p[1][2] - p[0][2]) * (p[2][0] - p[0][0]) - (p[1][0] - p[0][0]) * (p[2][2] - p[0][2]);
  const order = up >= 0 ? [0, 1, 2, 3] : [0, 3, 2, 1];
  m.polygon(
    order.map((k) => p[k]),
    order.map((k) => colors[k]),
    layer,
  );
}

/**
 * The trail down `points` (a smoothed line, 2 m apart), in world coordinates: the tread out to
 * its embankment's foot (`mtbTread.half + blend` m either side), each corner at `groundY` plus
 * `ribbonLift` (`embankmentLift` out on the embankment). Its rows run square across the line, along the same lines the tread is built on,
 * with a row between two wherever the tread (or, over `features`, the whole width) bends between
 * them by more than 3.5 cm. Packed dirt down the middle, leaf litter out at the foot, the
 * features' tops packed harder.
 */
export function trailRibbonMesh(points: readonly Point[], groundY: (x: number, z: number) => number, features: readonly MtbFeature[] = []): MeshData {
  const m = new MeshData();
  const edge = mtbTread.half,
    foot = mtbTread.half + mtbTread.blend;
  const layer = decalLayer(mtbTrailRules.ribbonLift);
  const across = [-foot, -(edge + foot) / 2, -edge, 0, edge, (edge + foot) / 2, foot];
  // The columns on the tread itself, where the drawing has to match the riding closely.
  const onTread = (k: number) => Math.abs(across[k]) <= edge && Math.abs(across[k + 1]) <= edge;
  const square = mtbAcross(points);
  // The features near each point of the line.
  const built = points.map((p) => features.filter((f) => Math.hypot(f.x - p.x, f.z - p.z) < f.length / 2 + foot + mtbLineRules.spacing));
  /** A corner: where it's drawn, its color, how high a feature raises it (m) and how far it's drawn over the trail (m). */
  type Corner = { p: Vec3; c: Color; h: number; lift: number };
  const row = (x: number, z: number, nx: number, nz: number, near: readonly MtbFeature[]): Corner[] => {
    const l = Math.hypot(nx, nz) || 1;
    return across.map((o) => {
      const px = x + (nx / l) * o,
        pz = z + (nz / l) * o;
      const n = speckle(px, pz);
      const out = Math.abs(o);
      // Packed down the middle, fading to dirt at the tread's edges and to leaf litter at the foot.
      let c = out === 0 ? shade(packed, (n - 0.5) * 0.16) : out <= edge ? shade(mix(dirt, litter, 0.2 + 0.25 * n), (n - 0.5) * 0.1) : shade(mix(dirt, litter, 0.8 + 0.2 * n), (n - 0.5) * 0.12);
      const h = Math.max(0, ...near.map((f) => featureHeight(f, px, pz)));
      if (h > 0.05) c = mix(c, packed, Math.min(0.6, h));
      const lift = out > edge ? mtbTrailRules.embankmentLift : mtbTrailRules.ribbonLift;
      return { p: [px, groundY(px, pz) + lift, pz], c, h, lift };
    });
  };
  const strip = (a: Corner[], b: Corner[]) => {
    for (let k = 0; k < across.length - 1; k++) {
      const q = [a[k], b[k], b[k + 1], a[k + 1]];
      quadUp(
        m,
        q.map((v) => v.p),
        q.map((v) => v.c),
        layer,
      );
    }
  };
  // From the row at t0 (corners `a`) to the one at t1 (`b`) between points i - 1 and i, split
  // (down to an eighth of a meter) where the trail between them bends.
  const span = (i: number, t0: number, t1: number, a: Corner[], b: Corner[], depth: number) => {
    const t = (t0 + t1) / 2;
    const p0 = points[i - 1],
      p1 = points[i],
      n0 = square[i - 1],
      n1 = square[i];
    const near = built[i - 1].length ? built[i - 1] : built[i];
    const mid = row(p0.x + (p1.x - p0.x) * t, p0.z + (p1.z - p0.z) * t, n0.x + (n1.x - n0.x) * t, n0.z + (n1.z - n0.z) * t, near);
    const off = (q: Corner[]) =>
      Math.abs((q[0].p[1] - q[0].lift + q[1].p[1] - q[1].lift + q[2].p[1] - q[2].lift) / 3 - groundY((q[0].p[0] + q[1].p[0] + q[2].p[0]) / 3, (q[0].p[2] + q[1].p[2] + q[2].p[2]) / 3));
    // The tread's columns, and any a feature raises.
    const columns = across.slice(1).map((_, k) => k).filter((k) => onTread(k) || [a, mid, b].some((q) => q[k].h > 0.01 || q[k + 1].h > 0.01));
    const bends =
      columns.some((k) => Math.abs(mid[k].p[1] - (a[k].p[1] + b[k].p[1]) / 2) > 0.035) ||
      // Or the middle of a triangle the strip would draw.
      columns.some((k) => off([a[k], b[k], b[k + 1]]) > 0.035 || off([a[k], b[k + 1], a[k + 1]]) > 0.035);
    if (depth < 4 && bends) {
      span(i, t0, t, a, mid, depth + 1);
      span(i, t, t1, mid, b, depth + 1);
    } else strip(a, b);
  };
  let last: Corner[] | null = null;
  for (let i = 0; i < points.length; i++) {
    const next = row(points[i].x, points[i].z, square[i].x, square[i].z, built[i]);
    if (last) span(i, 0, 1, last, next, 0);
    last = next;
  }
  return m;
}
