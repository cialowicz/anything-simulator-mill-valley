// The two rally cars (specs/86-rally-cars.md): their profiles for the shared car builder in
// ./vehicles.ts, and their own parts, lamps and livery. The GRP-B is after the Audi Sport
// quattro S1 E2, the WR-C after the mid-1990s Subaru Impreza world rally car, both drawn from
// photos and with no maker's or sponsor's name on them. The livery stays whatever the paint.
import type { CarStyle } from '../../gameplay/vehicles';
import { lampHalo } from '../building-mesh';
import { decalLayer, type MeshData, orientToward, shade, type Color, type Paint, type Vec3 } from '../lowpoly';
import { headTailHalos, rearLamps } from './headlight-pool';
import type { CarShape, Frame } from './vehicles';

type ZY = [z: number, y: number];

const yellow = 0xf6c514,
  white = 0xf3f1ea,
  red = 0xe0361f,
  gray = 0xb3aca4,
  black = 0x1c1d20,
  mesh = 0x2b2d31,
  amber = 0xf3a537,
  lens = 0xeef4f6,
  flap = 0xc8641c,
  smoked = 0x3a171b;

/** How far each one's arches stand out from the doors, m: the shared shell is this much narrower a side. */
export const archDepth: Partial<Record<CarStyle, number>> = { grpb: 0.06, wrc: 0.03 };

/** The middle of each tailpipe's open end, m, where its flames start (specs/86-rally-cars.md#flames-on-the-shift). */
export const exhaustTips: Record<'grpb' | 'wrc', Vec3> = { grpb: [0.3, 0.27, 2.098], wrc: [0.34, 0.25, 2.305] };

/** What the shared builder hands over: the body so far, its frame and shape, and the light draws. */
export interface RallyBody {
  m: MeshData;
  f: Frame;
  s: CarShape;
  paint: Color;
  /** The body's half-width at z, below the waist. */
  half: (z: number) => number;
  /** The side glass's half-width at height y and z. */
  glassX: (y: number, z: number) => number;
  lamps?: MeshData;
  halos?: MeshData;
  brakes?: MeshData;
}

export function grpbShape(f: Frame): CarShape {
  return {
    front: f.zF + 0.16,
    back: f.zR - 0.05,
    top: [
      [f.zF + 0.16, 0.75],
      [f.zF + 0.22, 0.79],
      [-0.6, 0.925],
      [1.62, 0.95],
      [f.zR - 0.05, 0.92],
    ],
    cabin: [
      [-0.6, 0.925],
      [0.0, 1.27],
      [0.16, 1.315],
      [0.52, 1.33],
      [0.92, 1.31],
      [1.62, 0.95],
    ],
    glassEdges: [true, false, false, false, true],
    pillars: [0.5],
    pillarWidth: 0.07,
    pillarPaint: black,
    frameColor: black,
    sideGlassEnd: [
      [1.2, 0.93],
      [0.85, 1.28],
    ],
    lean: 17,
    taper: 0.03,
    shoulder: 0.86,
    crown: 0.03,
    rail: [0.04, 0.06],
    wrap: 0.045,
    glassFrame: 0.022,
    cowlBand: 0.05,
    waist: [0.7, 7],
    shoulderRound: 0.045,
    doors: { pulls: [0.4], y: 0.82, bottom: 0.3, front: -0.52 },
    ends: 0.94,
    nose: [0.05, 0.1],
    tail: [0.05, 0.1],
    lights: 'square',
    bumper: black,
    rocker: yellow,
    sill: 0.2,
    endsLift: [0, 0.14],
    rim: 0xf0eee6,
  };
}

export function wrcShape(f: Frame): CarShape {
  return {
    front: f.zF + 0.05,
    back: f.zR - 0.06,
    top: [
      [f.zF + 0.05, 0.71],
      [f.zF + 0.14, 0.77],
      [-1.5, 0.86],
      [-0.76, 0.935],
      [1.66, 1.0],
      [2.05, 0.995],
      [f.zR - 0.06, 0.94],
    ],
    cabin: [
      [-0.76, 0.935],
      [0.0, 1.32],
      [0.2, 1.375],
      [0.55, 1.395],
      [0.95, 1.37],
      [1.14, 1.32],
      [1.66, 1.0],
    ],
    glassEdges: [true, false, false, false, false, true],
    pillars: [0.4],
    pillarWidth: 0.07,
    pillarPaint: black,
    frameColor: black,
    sideGlassEnd: [
      [1.34, 0.97],
      [1.05, 1.3],
    ],
    lean: 19.5,
    shoulder: 0.84,
    crown: 0.04,
    glassFrame: 0.022,
    cowlBand: 0.06,
    waist: [0.66, 12],
    shoulderRound: 0.07,
    doors: { pulls: [0.24, 1.0], y: 0.82, bottom: 0.32, front: -0.62 },
    ends: 0.86,
    nose: [0.17, 0.34],
    tail: [0.13, 0.28],
    lights: 'slim',
    bumper: black,
    bumperPaint: true,
    bumpers: { front: [0.44, 0.24], back: [0.46, 0.26] },
    sill: 0.2,
    endsLift: [0, 0.08],
    mirrors: [-0.42, 0.95, black, true],
    rim: 0xc9a24a,
  };
}

/** A profile kept where `keep` is positive, its edges cut where it crosses zero. */
function clip(points: ZY[], keep: (p: ZY) => number): ZY[] {
  const out: ZY[] = [];
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length],
      a = keep(p),
      b = keep(q);
    if (a >= 0) out.push(p);
    if (a >= 0 !== b >= 0) {
      const t = a / (a - b);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  });
  return out;
}

const interp = (line: ZY[], z: number) => {
  if (z <= line[0][0]) return line[0][1];
  for (let i = 1; i < line.length; i++) if (z <= line[i][0]) return line[i - 1][1] + ((line[i][1] - line[i - 1][1]) * (z - line[i - 1][0])) / (line[i][0] - line[i - 1][0]);
  return line[line.length - 1][1];
};

/** The painted side's half-width at (z, y): upright to the waist, then leaning in. */
function sideOf({ s, half }: RallyBody) {
  const [waist, lean] = s.waist!;
  const tilt = Math.tan((lean * Math.PI) / 180);
  return (z: number, y: number) => half(z) - Math.max(0, y - waist) * tilt;
}

/** Paint laid on the sides, both the same: an outline in [z, y], folded where the side leans in at the waist. */
function sticker(b: RallyBody) {
  const side = sideOf(b),
    [waist] = b.s.waist!;
  return (points: ZY[], color: Color, lift = 0.005, only?: -1 | 1) => {
    for (const sign of only ? [only] : [-1, 1])
      for (const part of [clip(points, ([, y]) => waist - y), clip(points, ([, y]) => y - waist)]) {
        if (part.length < 3) continue;
        const at = part.map(([z, y]): Vec3 => [sign * (side(z, y) + lift), y, z]);
        b.m.polygon(orientToward(at, [sign * 10, at[0][1], at[0][2]]), color, decalLayer(lift));
      }
  };
}

/** A panel facing straight ahead (dir −1) or back (dir 1): [left, bottom, right, top], or an outline in [x, y]. */
function panel(m: MeshData, z: number, dir: number, shape: [number, number, number, number] | [number, number][], color: Paint) {
  const points = typeof shape[0] === 'number' ? (([x0, y0, x1, y1]) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]])(shape as [number, number, number, number]) : (shape as [number, number][]);
  const at = orientToward(points.map(([x, y]): Vec3 => [x, y, z]), [0, 0.5, dir * 10]),
    ys = points.map(([, y]) => y);
  if (typeof color === 'number') m.polygon(at, color);
  else m.paintedPolygon(at, color, Math.min(...ys), Math.max(...ys));
}

/** The lamps' own draws: a headlight, tail and brake face each just proud of the lens it lights. */
function lit(b: RallyBody, kind: 'head' | 'tail', z: number, points: [number, number][]) {
  const dir = kind === 'head' ? -1 : 1;
  if (b.lamps) panel(b.lamps, z + dir * 0.006, dir, points, kind === 'head' ? 0xfffbe8 : rearLamps.running);
  if (b.brakes && kind === 'tail') panel(b.brakes, z + dir * 0.012, dir, points, rearLamps.braking);
}

function halo(b: RallyBody, kind: 'head' | 'tail', x: number, y: number, z: number) {
  const look = headTailHalos[kind];
  if (b.halos) for (const sign of [-1, 1]) lampHalo(b.halos, sign * x, y, z, look.radius, look.color);
}

interface Arches {
  from: number;
  to: number;
  /** The arch's top edge, [z, y] from front to back. */
  top: ZY[];
  /** Its bottom edge away from the wheel. */
  bottom: ZY[];
  /** Below this line, [z, y], it's in `lower`. */
  line: ZY[];
  lower: Color;
  /** The sloping top edge's color, and how far its ends run back into the side, with their colors. */
  edge: Color;
  ends: [front: number, back: number];
  endPaint: [Color, Color];
}

/** A boxy arch standing out from the shell over an axle: its skin, sloping top edge, ends and wheel opening. */
function boxArch(b: RallyBody, axle: number, a: Arches) {
  const { m, f, paint } = b;
  const side = sideOf(b),
    out = f.W / 2 + archDepth.grpb!,
    R = f.r * 1.1,
    rise = 0.05;
  const low = (z: number) => (Math.abs(z - axle) < R ? f.r + Math.sqrt(R * R - (z - axle) ** 2) : interp(a.bottom, z));
  const zs = [a.from, a.to, axle - R, axle + R, ...a.top.map(([z]) => z), ...[-3, -2, -1, 0, 1, 2, 3].map((k) => axle + R * Math.sin((k * Math.PI) / 8))]
    .filter((z) => z >= a.from - 1e-9 && z <= a.to + 1e-9)
    .sort((p, q) => p - q)
    .filter((z, i, all) => !i || z - all[i - 1] > 1e-6);
  for (const sign of [-1, 1]) {
    const face = (points: Vec3[], color: Color, toward: Vec3) => m.paintedPolygon(orientToward(points, toward), color, f.clr, f.H);
    const at = (z: number, y: number, x = out): Vec3 => [sign * x, y, z];
    const wide: Vec3 = [sign * 10, 0.6, axle];
    for (let i = 1; i < zs.length; i++) {
      const [p, q] = [zs[i - 1], zs[i]];
      const [lp, lq] = [low(p + 1e-7), low(q - 1e-7)],
        [up, uq] = [interp(a.top, p), interp(a.top, q)];
      const [cp, cq] = [Math.min(up, interp(a.line, p)), Math.min(uq, interp(a.line, q))];
      if (cp > lp + 1e-3 || cq > lq + 1e-3) {
        face([at(p, lp), at(q, lq), at(q, Math.max(lq, cq)), at(p, Math.max(lp, cp))], a.lower, wide);
        face([at(p, Math.max(lp, cp)), at(q, Math.max(lq, cq)), at(q, uq), at(p, up)], paint, wide);
      } else face([at(p, lp), at(q, lq), at(q, uq), at(p, up)], paint, wide);
      face([at(p, up), at(q, uq), at(q, uq + rise, side(q, uq + rise) + 0.003), at(p, up + rise, side(p, up + rise) + 0.003)], a.edge, [sign * 10, 10, axle]);
      // The opening's lip, turning in to the shell.
      face([at(p, lp), at(q, lq), at(q, lq, f.W / 2 - 0.02), at(p, lp, f.W / 2 - 0.02)], black, [0, f.r, axle]);
    }
    // And down the opening's upright edges, from the axle's height to the sill.
    for (const [z, dir] of [[axle - R, -1], [axle + R, 1]]) {
      const l = low(z + dir * 1e-7);
      if (l < f.r - 1e-3) face([at(z, l), at(z, f.r), at(z, f.r, f.W / 2 - 0.02), at(z, l, f.W / 2 - 0.02)], black, [0, f.r, axle]);
    }
    for (const [k, z, dir] of [[0, a.from, -1], [1, a.to, 1]] as const) {
      const [l, u] = [low(z), interp(a.top, z)],
        end = z + dir * a.ends[k],
        // An end in the car's paint is in two colors like the side; a vent is one panel.
        c = a.endPaint[k] === paint ? Math.min(u, interp(a.line, z)) : l;
      const strip = (y0: number, y1: number, up: number, color: Color) => face([at(z, y0), at(z, y1), at(end, y1 + up, side(end, y1 + up) + 0.01), at(end, y0, side(end, y0) + 0.01)], color, [sign * 6, 0.5, z + dir * 6]);
      if (c > l + 0.05) strip(l, c, 0, a.lower);
      strip(c, u, rise, a.endPaint[k]);
    }
  }
}

/** A flap of rubber hanging behind each wheel. */
function mudFlaps(b: RallyBody, wheelWidth: number, track: number, color: Color) {
  const { m, f } = b;
  for (const axle of [f.fa, f.ra])
    for (const sign of [-1, 1]) m.box(sign * (track / 2), 0.215, axle + f.r * 1.1 + 0.03, wheelWidth - 0.006, 0.21, 0.014, color);
}

/** A round lamp on a black bowl, facing ahead. */
function roundLamp(b: RallyBody, x: number, y: number, z: number, r: number) {
  const ring = (radius: number) => Array.from({ length: 8 }, (_, i): [number, number] => [x + radius * Math.cos(((i + 0.5) * Math.PI) / 4), y + radius * Math.sin(((i + 0.5) * Math.PI) / 4)]);
  b.m.cone([x, y, z], [x, y, z + 0.11], r, 8, black);
  panel(b.m, z - 0.005, -1, ring(r * 0.86), lens);
  lit(b, 'head', z - 0.005, ring(r * 0.86));
}

function antenna(b: RallyBody, z: number, top: number) {
  b.m.cone([0.24, b.f.H - 0.06, z], [0.24, top, z + 0.07], 0.009, 3, black, false);
}

/** Recolors the shell's sides between the waist and the hood's or deck's edge: the band under the windows. */
function bandAboveWaist({ m, f, s, half }: RallyBody, color: Color) {
  const [waist] = s.waist!;
  for (let t = 0; t < m.triangleCount; t++) {
    const at = [0, 1, 2].map((k) => m.positions.slice(t * 9 + k * 3, t * 9 + k * 3 + 3));
    if (at.some(([x, y, z]) => y < waist - 1e-3 || y > s.cabin[0][1] + 0.02 || Math.abs(x) < half(z) - 0.09)) continue;
    const [u, v] = [1, 2].map((k) => at[k].map((c, i) => c - at[0][i]));
    const across = Math.abs(u[1] * v[2] - u[2] * v[1]),
      along = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
    if (across < 0.6 * along) continue;
    at.forEach(([, y], k) => {
      const c = shade(color, -0.2 + (0.28 * (y - f.clr)) / (f.H - f.clr));
      m.colors.splice(t * 12 + k * 4, 3, (c >> 16) & 255, (c >> 8) & 255, c & 255);
    });
  }
}

export function grpbParts(b: RallyBody) {
  const { m, f, s, paint } = b;
  const { zF, zR, fa, ra } = f,
    R = f.r * 1.1,
    out = f.W / 2 + archDepth.grpb!;
  const stick = sticker(b);
  bandAboveWaist(b, yellow);

  // The front arches run from the doors to the air dam's corners, under a black swoosh; the rear
  // ones from the doors to the tail, a black mesh vent on each end.
  const from = zF + 0.1;
  boxArch(b, fa, {
    from,
    to: fa + R + 0.1,
    top: [[from, 0.28], [-1.8, 0.42], [-1.55, 0.6], [-1.34, 0.725], [-1.06, 0.775], [fa + R + 0.1, 0.785]],
    bottom: [[from, 0.21], [fa + R + 0.1, 0.21]],
    line: [[from, 0.25], [fa - R, 0.44], [fa + R + 0.1, 0.44]],
    lower: yellow,
    edge: black,
    ends: [0.02, 0.05],
    endPaint: [paint, paint],
  });
  boxArch(b, ra, {
    from: ra - R - 0.09,
    to: s.back - 0.09,
    top: [[0, 0.72], [3, 0.72]],
    bottom: [[ra + R, 0.23], [s.back - 0.09, 0.33]],
    line: [[0, 0.44], [3, 0.44]],
    lower: yellow,
    edge: yellow,
    ends: [0.17, 0.085],
    endPaint: [mesh, mesh],
  });
  // The lower half of the yellow on the doors, and the sills standing out under them.
  const [door0, door1] = [fa + R + 0.15, ra - R - 0.26];
  stick([[door0, 0.3], [door1, 0.3], [door1, 0.44], [door0, 0.44]], yellow, 0.003);
  stick([[door0, 0.68], [door1, 0.68], [door1, 0.69], [door0, 0.69]], shade(yellow, -0.45), 0.003);
  for (const sign of [-1, 1]) {
    const sill = (z: number): Vec3[] => [[sign * 0.8, 0.19, z], [sign * (out - 0.02), 0.19, z], [sign * (out - 0.03), 0.265, z], [sign * (out - 0.07), 0.3, z]];
    m.tube([sill(fa + R + 0.08), sill(ra - R - 0.09)], yellow, { y0: f.clr, y1: f.H });
  }
  // A black 2 on each door, read from outside: strokes of it, [left, bottom, right, top] of its box.
  const two = [[0, 0.84, 1, 1], [0.7, 0.5, 1, 0.84], [0, 0.42, 1, 0.58], [0, 0.16, 0.3, 0.42], [0, 0, 1, 0.16]];
  for (const sign of [-1, 1] as const)
    for (const [x0, y0, x1, y1] of two) {
      // Seen from the left the car's nose is to the left; from the right, to the right.
      const z = (x: number) => -0.06 + (x - 0.5) * 0.13 * -sign;
      stick([[z(x0), 0.47 + y0 * 0.19], [z(x1), 0.47 + y0 * 0.19], [z(x1), 0.47 + y1 * 0.19], [z(x0), 0.47 + y1 * 0.19]], black, 0.006, sign);
    }

  // The air dam slopes out from under the bumper, its lip yellow.
  const dam = [[-out, 0.1], [-out + 0.12, 0.015], [out - 0.12, 0.015], [out, 0.1]].map(([x, back]): Vec3[] => {
    const inside = Math.abs(x) > out - 0.05 ? Math.sign(x) * (f.W / 2 - 0.04) : x;
    return [[x, 0.2, zF + back + 0.08], [x, 0.205, zF + back], [x, 0.27, zF + back - 0.008], [inside, 0.5, s.front - 0.03 + back * 0.4], [inside, 0.515, s.front + 0.06]];
  });
  for (let i = 1; i < dam.length; i++)
    for (let k = 0; k < 4; k++) m.paintedPolygon(orientToward([dam[i - 1][k], dam[i][k], dam[i][k + 1], dam[i - 1][k + 1]], [0, k === 0 ? -5 : k === 3 ? 5 : 0.4, k === 0 || k === 3 ? zF : -10]), k < 2 ? yellow : paint, f.clr, f.H);

  // The nose: a black grille right across it, a square headlight at each end, a yellow strip
  // and amber indicators under them, and six round lamps in front.
  const face = s.front - 0.004,
    wide = f.W / 2 - 0.05;
  panel(m, face, -1, [-wide, 0.585, wide, 0.738], black);
  for (const y of [0.625, 0.662, 0.699]) panel(m, face - 0.003, -1, [-0.46, y - 0.005, 0.46, y + 0.005], 0x4a4d52);
  panel(m, face, -1, [-wide, 0.56, wide, 0.585], yellow);
  for (const sign of [-1, 1]) {
    const box = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [[sign * x0, y0], [sign * x1, y0], [sign * x1, y1], [sign * x0, y1]];
    panel(m, face - 0.004, -1, box(0.54, 0.61, 0.74, 0.715), lens);
    lit(b, 'head', face - 0.004, box(0.54, 0.61, 0.74, 0.715));
    panel(m, face - 0.004, -1, box(0.56, 0.518, 0.77, 0.556), amber);
    roundLamp(b, sign * 0.23, 0.7, zF + 0.035, 0.088);
    for (const x of [0.16, 0.38]) roundLamp(b, sign * x, 0.492, zF + 0.025, 0.088);
  }
  halo(b, 'head', 0.6, 0.66, face - 0.1);

  // Red, gray and black across the hood's back corners, sweeping back toward the middle.
  const hood = (x: number, z: number): Vec3 => [x, interp(s.top, z) + 0.006, z];
  for (const sign of [-1, 1]) {
    for (const [z0, z1, color] of [[-1.28, -1.17, red], [-1.17, -1.07, gray], [-1.07, -0.86, black]] as const)
      m.polygon(orientToward([hood(sign * 0.74, z0), hood(sign * 0.74, z1), hood(sign * 0.3, z1 + 0.19), hood(sign * 0.3, z0 + 0.19)], [0, 10, -1]), color, decalLayer(0.006));
    // And down the pillars behind the side windows, along the glass's back edge.
    const [lower, upper] = s.sideGlassEnd as [ZY, ZY];
    const slope = (upper[0] - lower[0]) / (upper[1] - lower[1]);
    const behind = ([z, y]: ZY) => z - (lower[0] + (y - lower[1]) * slope);
    const [r0, r1] = s.cabin.slice(-2),
      ahead = ([z, y]: ZY) => r1[0] + ((y - r1[1]) * (r0[0] - r1[0])) / (r0[1] - r1[1]) - 0.035 - z;
    const pillar: ZY[] = [[0.7, r1[1] + 0.005], [1.7, r1[1] + 0.005], [1.7, r0[1] - 0.06], [0.7, r0[1] - 0.06]];
    for (const [d0, d1, color] of [[0.035, 0.1, red], [0.1, 0.165, gray], [0.165, 0.4, black]] as const) {
      const band = clip(clip(clip(pillar, (p) => behind(p) - d0), (p) => d1 - behind(p)), ahead);
      if (band.length < 3) continue;
      const at = band.map(([z, y]): Vec3 => [sign * (b.glassX(y, z) + 0.005), y, z]);
      m.polygon(orientToward(at, [sign * 10, 1, 1]), color, decalLayer(0.005));
    }
  }

  // The rear wing: a broad foil level with the roof on two side plates, black caps on its
  // upturned ends, and an upright panel between the plates.
  const span = 0.85;
  const foil: ZY[] = [[1.6, 1.262], [1.72, 1.222], [1.92, 1.245], [zR - 0.015, 1.325], [zR - 0.02, f.H - 0.005], [1.9, 1.29], [1.74, 1.262]];
  m.tube([-span, span].map((x) => foil.map(([z, y]): Vec3 => [x, y, z])), paint, { caps: false, y0: f.clr, y1: f.H });
  for (const sign of [-1, 1]) {
    const cap: ZY[] = [[1.56, 1.25], [1.68, 1.185], [1.92, 1.215], [zR - 0.01, 1.32], [zR - 0.012, f.H], [1.9, 1.305], [1.72, 1.285]];
    for (const [x, dir] of [[span + 0.004, 1], [span - 0.004, -1]]) m.outline(orientToward(cap.map(([z, y]): Vec3 => [sign * x, y, z]), [sign * dir * 10, 1.2, 1.8]), black);
    const plate = (x: number): Vec3[] => [[sign * x, 0.93, 1.56], [sign * x, 0.92, s.back - 0.02], [sign * (x + 0.02), 1.27, s.back - 0.03], [sign * (x + 0.02), 1.24, 1.72]];
    m.tube([plate(0.68), plate(0.7)], paint, { y0: f.clr, y1: f.H });
  }
  m.tube([-0.68, 0.68].map((x): Vec3[] => [[x, 0.93, s.back - 0.05], [x, 0.93, s.back - 0.03], [x, 1.12, s.back - 0.1], [x, 1.12, s.back - 0.12]]), paint, { caps: false, y0: f.clr, y1: f.H });

  // The tail: yellow along the top, two black grilles between smoked lamps, a perforated strip
  // and a yellow valance, and one big exhaust.
  const tail = s.back + 0.004;
  panel(m, tail, 1, [-wide, 0.79, wide, 0.88], yellow);
  for (const sign of [-1, 1]) {
    panel(m, tail + 0.004, 1, sign < 0 ? [-0.51, 0.58, -0.03, 0.78] : [0.03, 0.58, 0.51, 0.78], black);
    for (const y of [0.63, 0.68, 0.73]) panel(m, tail + 0.007, 1, [sign * 0.27 - 0.22, y - 0.005, sign * 0.27 + 0.22, y + 0.005], 0x4a4d52);
    const lamp: [number, number][] = [[sign * 0.55, 0.57], [sign * 0.8, 0.57], [sign * 0.8, 0.79], [sign * 0.55, 0.79]];
    panel(m, tail + 0.004, 1, lamp, smoked);
    lit(b, 'tail', tail + 0.004, lamp.map(([x, y]) => [x, Math.min(y, 0.68)]));
  }
  halo(b, 'tail', 0.67, 0.63, tail + 0.12);
  panel(m, tail, 1, [-0.62, 0.45, 0.62, 0.52], gray);
  panel(m, tail, 1, [-wide, 0.34, wide, 0.42], yellow);
  // A plain number plate on the panel under the wing.
  panel(m, s.back - 0.02, 1, [-0.19, 0.965, 0.19, 1.06], white);
  for (const x of [-0.12, -0.06, 0.02, 0.08, 0.14]) panel(m, s.back - 0.017, 1, [x - 0.016, 0.985, x + 0.016, 1.04], black);
  const [px, py, pz] = exhaustTips.grpb;
  m.cylinder([px, py, s.back - 0.3], [px, py, pz], 0.05, 0.055, 6, mesh);

  mudFlaps(b, 0.24, 1.5, flap);
  antenna(b, 0.35, f.H + 0.05);
  // Black door mirrors on short arms.
  for (const sign of [-1, 1]) {
    m.box(sign * 0.79, 0.985, -0.3, 0.16, 0.095, 0.09, black, [0.9, 0.75]);
    m.polygon([[sign * 0.79 - 0.065, 0.945, -0.253], [sign * 0.79 + 0.065, 0.945, -0.253], [sign * 0.79 + 0.055, 1.02, -0.257], [sign * 0.79 - 0.055, 1.02, -0.257]], 0x46788a);
  }
}

/** A brush stroke: a curved bar from its foot to its head, bowed by `bow`, tapering to its ends. */
function stroke(foot: ZY, head: ZY, wide: number, bow: number): ZY[][] {
  const at = (t: number, side: number): ZY => {
    const w = wide * (bow ? 0.45 + 0.55 * Math.sin(Math.PI * t) : 1);
    return [foot[0] + (head[0] - foot[0]) * t + bow * Math.sin(Math.PI * t) + (side * w) / 2, foot[1] + (head[1] - foot[1]) * t];
  };
  const steps = bow ? 4 : 1;
  return Array.from({ length: steps }, (_, i) => [at(i / steps, -1), at(i / steps, 1), at((i + 1) / steps, 1), at((i + 1) / steps, -1)]);
}

export function wrcParts(b: RallyBody) {
  const { m, f, s, paint } = b;
  const { zF, zR, fa, ra } = f,
    R = f.r * 1.1,
    out = f.W / 2 + archDepth.wrc!;
  const stick = sticker(b),
    side = sideOf(b);

  // Rolled arches, easing out of the sides, and skirts between them.
  for (const axle of [fa, ra])
    for (const sign of [-1, 1])
      for (let k = -4; k < 4; k++) {
        const at = (i: number, r: number, x: number): Vec3 => {
          const a = (i * Math.PI) / 8,
            [z, y] = [axle + r * Math.sin(a), f.r + r * Math.cos(a)];
          return [sign * (x || side(z, y) + 0.002), y, z];
        };
        m.paintedPolygon(orientToward([at(k, R, out), at(k + 1, R, out), at(k + 1, R + 0.1, 0), at(k, R + 0.1, 0)], [sign * 10, f.r, axle]), paint, f.clr, f.H);
        m.polygon(orientToward([at(k, R, out), at(k + 1, R, out), at(k + 1, R, f.W / 2 - 0.02), at(k, R, f.W / 2 - 0.02)], [0, f.r, axle]), black);
      }
  for (const sign of [-1, 1]) {
    const skirt = (z: number): Vec3[] => [[sign * 0.78, 0.185, z], [sign * (out - 0.012), 0.185, z], [sign * (out - 0.012), 0.25, z], [sign * (f.W / 2 - 0.002), 0.31, z]];
    m.tube([skirt(fa + R + 0.01), skirt(ra - R - 0.01)], paint, { y0: f.clr, y1: f.H });
  }

  // The nose: wide lamps, yellow inside and clear outside, a slim grille between them, and in
  // the bumper a deep intake between two square lamp covers.
  const face = s.front - 0.006;
  panel(m, face, -1, [-0.36, 0.59, 0.36, 0.69], black);
  panel(m, face - 0.003, -1, [-0.36, 0.632, 0.36, 0.648], shade(paint, 0.1));
  // The clear lens lies on the first facet of the nose's rounding (the builder's, 30° round it).
  const [inset, length] = s.nose!,
    corner = f.W / 2 - inset,
    turned = corner + inset / 2;
  const wraps = (x: number) => face + (x > corner ? length * (1 - Math.cos(Math.PI / 6)) : 0);
  for (const sign of [-1, 1]) {
    const lampFace = (dst: MeshData, x0: number, x1: number, lift: number, color: Color) =>
      dst.polygon(orientToward([[x0, 0.585], [x1, 0.595], [x1, 0.69], [x0, 0.7]].map(([x, y]): Vec3 => [sign * x, y, wraps(x) - lift]), [0, 0.6, -10]), color);
    lampFace(m, 0.37, corner, 0.002, 0xf0d98a);
    lampFace(m, corner, turned, 0.002, lens);
    if (b.lamps) {
      lampFace(b.lamps, 0.37, corner, 0.008, 0xfff3c0);
      lampFace(b.lamps, corner, turned, 0.008, 0xfffbe8);
    }
    const bump = zF - 0.004;
    panel(m, bump, -1, sign < 0 ? [-0.62, 0.335, -0.41, 0.49] : [0.41, 0.335, 0.62, 0.49], black);
    panel(m, bump - 0.004, -1, sign < 0 ? [-0.605, 0.35, -0.425, 0.475] : [0.425, 0.35, 0.605, 0.475], shade(paint, 0.22));
    stick([[s.front + 0.1, 0.5], [s.front + 0.3, 0.5], [s.front + 0.3, 0.535], [s.front + 0.1, 0.535]], amber, 0.012, sign as -1 | 1);
  }
  halo(b, 'head', 0.56, 0.64, face - 0.1);
  panel(m, zF - 0.004, -1, [[-0.36, 0.335], [0.36, 0.335], [0.39, 0.49], [-0.39, 0.49]], black);
  for (const y of [0.375, 0.45]) panel(m, zF - 0.007, -1, [-0.36, y - 0.005, 0.36, y + 0.005], 0x4a4d52);
  panel(m, zF - 0.01, -1, [-0.16, 0.38, 0.16, 0.455], white);
  for (const x of [-0.09, 0, 0.09]) panel(m, zF - 0.013, -1, [x - 0.014, 0.395, x + 0.014, 0.44], black);
  // An air dam below, down to the clearance.
  const chin = (x: number): Vec3[] => [[x, f.clr, zF + 0.09], [x, f.clr + 0.005, zF + 0.02], [x, 0.33, zF + 0.012], [x, 0.33, zF + 0.1]];
  m.tube([chin(-0.68), chin(0.68)], paint, { y0: f.clr, y1: f.H });

  // The hood scoop and the roof's vent, both open to the front.
  const scoop = (z: number, half: number, rise: number): Vec3[] => {
    const y = interp(s.top, z);
    return [[-half, y - 0.02, z], [-half * 0.94, y + rise, z], [half * 0.94, y + rise, z], [half, y - 0.02, z]];
  };
  m.tube([scoop(-1.36, 0.27, 0.062), scoop(-1.22, 0.28, 0.075), scoop(-0.9, 0.24, 0.012)], paint, { caps: false, y0: f.clr, y1: f.H });
  const mouth = scoop(-1.359, 0.25, 0.05);
  m.polygon(orientToward(mouth, [0, 1, -10]), black);
  const vent = (z: number, rise: number): Vec3[] => [[-0.24, f.H - 0.06, z], [-0.22, f.H - 0.04 + rise, z], [0.22, f.H - 0.04 + rise, z], [0.24, f.H - 0.06, z]];
  m.tube([vent(0.2, 0.028), vent(0.48, 0)], (i) => (i < 0 ? black : paint), { y0: f.clr, y1: f.H });

  // The wing: a foil on two feet at the trunk's back corners, high enough to show over the trunk from the chase camera.
  const z0 = s.back - 0.2,
    deck = interp(s.top, z0);
  const foil = (x: number, rise: number, back: number): Vec3[] => [[x, deck + rise - 0.012, z0 - 0.1 + back], [x, deck + rise + 0.012, z0 - 0.09 + back], [x, deck + rise + 0.03, z0 + 0.12 + back], [x, deck + rise + 0.005, z0 + 0.12 + back]];
  m.tube([foil(-0.72, -0.03, -0.06), foil(-0.69, 0.16, 0), foil(-0.6, 0.2, 0.02), foil(0.6, 0.2, 0.02), foil(0.69, 0.16, 0), foil(0.72, -0.03, -0.06)], paint, { y0: f.clr, y1: f.H });

  // The tail: red lamps with an amber strip, a dark number plate, and one big exhaust.
  const tail = s.back + 0.004;
  for (const sign of [-1, 1]) {
    const red4: [number, number][] = [[sign * 0.34, 0.72], [sign * 0.7, 0.72], [sign * 0.68, 0.85], [sign * 0.38, 0.85]];
    const amber4: [number, number][] = [[sign * 0.33, 0.68], [sign * 0.7, 0.68], [sign * 0.7, 0.72], [sign * 0.34, 0.72]];
    panel(m, tail, 1, red4, 0xb82a26);
    panel(m, tail, 1, amber4, 0xd9822b);
    lit(b, 'tail', tail, red4);
  }
  halo(b, 'tail', 0.52, 0.78, tail + 0.12);
  panel(m, zR + 0.004, 1, [-0.2, 0.41, 0.2, 0.51], 0x202226);
  for (const x of [-0.12, -0.04, 0.04, 0.12]) panel(m, zR + 0.007, 1, [x - 0.016, 0.43, x + 0.016, 0.49], gray);
  const [px, py, pz] = exhaustTips.wrc;
  m.cylinder([px, py, s.back - 0.3], [px, py, pz], 0.06, 0.065, 6, 0x9a9da1);
  m.polygon([[0.3, 0.21, zR + 0.018], [0.38, 0.21, zR + 0.018], [0.38, 0.29, zR + 0.018], [0.3, 0.29, zR + 0.018]], black);

  // The yellow strokes: a tall curve and three slashes across the doors, small ones on the rear
  // fenders, and a set across the trunk.
  const bars = [
    ...stroke([-0.02, 0.36], [0.0, 0.86], 0.07, -0.075),
    ...stroke([0.16, 0.45], [0.2, 0.74], 0.05, 0),
    ...stroke([0.36, 0.49], [0.42, 0.79], 0.05, 0),
    ...stroke([0.57, 0.53], [0.64, 0.84], 0.05, 0),
    ...stroke([1.62, 0.76], [1.68, 0.9], 0.03, -0.03),
    ...stroke([1.73, 0.79], [1.77, 0.88], 0.024, 0),
    ...stroke([1.82, 0.8], [1.86, 0.89], 0.024, 0),
    ...stroke([1.91, 0.81], [1.95, 0.9], 0.024, 0),
  ];
  for (const bar of bars) stick(bar, yellow, 0.007);
  const back = [
    ...stroke([-0.24, 0.66], [-0.24, 0.89], 0.045, -0.05),
    ...stroke([-0.09, 0.72], [-0.09, 0.87], 0.035, 0.035),
    ...stroke([0.05, 0.73], [0.05, 0.88], 0.035, 0.035),
    ...stroke([0.19, 0.74], [0.19, 0.89], 0.035, 0.035),
  ];
  for (const bar of back) panel(m, tail, 1, bar, yellow);
  // The number plates on the front doors: white, a blue band across the top, and a black 1.
  const plate = (z0: number, y0: number, z1: number, y1: number, color: Color, lift: number) => stick([[z0, y0], [z1, y0], [z1, y1], [z0, y1]], color, lift);
  plate(-0.54, 0.37, -0.18, 0.85, white, 0.006);
  plate(-0.54, 0.77, -0.18, 0.83, 0x2a4fb0, 0.011);
  plate(-0.385, 0.44, -0.335, 0.7, black, 0.011);
  plate(-0.41, 0.42, -0.31, 0.455, black, 0.011);
  // Its flag points ahead on the left side, back on the right, as you'd read it.
  stick([[-0.41, 0.64], [-0.385, 0.64], [-0.385, 0.69]], black, 0.011, -1);
  stick([[-0.31, 0.64], [-0.335, 0.64], [-0.335, 0.69]], black, 0.011, 1);

  mudFlaps(b, 0.225, 1.5, black);
  antenna(b, 0.75, f.H + 0.05);
}
