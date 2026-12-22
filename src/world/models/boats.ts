import { section } from './sections';
// The watercraft ([watercraft](../../../specs/40-watercraft.md)): a bowrider with an outboard,
// a classic deep-V speedboat on a sterndrive, a jet ski, a sloop with a mainsail and jib that swing to the wind, and a flybridge cruiser.
// Model frame as the boats' physics: the origin on the hull's bottom below the center of
// gravity, the bow toward -z, and each hull drawn from the same `hullShape` the water holds up.
import { MeshData, shade, type Color, type Paint, type Vec3 } from '../lowpoly';
import { hullShape, type BoatSpec } from '../../gameplay/vehicles';
import { closeBoat } from './close-boats';
import { glass } from './vehicles';
import type { VehicleModel } from './types';

const black = 0x1f2124,
  cushion = 0xe9e2d0,
  teak = 0xa77a4f,
  nonSkid = 0xd9d6cc,
  steel = 0xc8cdd1,
  sailcloth = 0xf5f3ec;
const navRed = 0xff3a2a,
  navGreen = 0x2cff6a,
  navWhite = 0xfff6dc;

/** Open three-spoke helm, with the rim normal along the raked column. */
export function helm(m: MeshData, x: number, y: number, z: number) {
  const at = (i: number, r: number, side = 0, rise = 0): Vec3 => {
    const a = Math.PI / 6 + i * 2 * Math.PI / 9;
    const up = (Math.sin(a) * r + Math.cos(a) * side) * Math.SQRT1_2;
    return [x + r * Math.cos(a) - side * Math.sin(a), y + up + rise, z - up + rise];
  };
  // A continuous beveled strip rather than a capped cylinder per edge.
  // Both faces together cost 36 triangles, plus 12 for the spokes and 16 for the hub.
  const strip = (points: Vec3[], color: Color) => {
    const lo = shade(color, -0.2), hi = shade(color, 0.08);
    m.polygon(points, [lo, hi, hi, lo]);
    m.polygon(points.slice().reverse(), [lo, hi, hi, lo]);
  };
  m.cylinder([x, y - 0.08, z - 0.08], [x, y + 0.017, z + 0.017], 0.045, 0.043, 5, black);
  for (let i = 0; i < 9; i++) {
    strip([at(i, 0.145), at(i, 0.18, 0, 0.009), at(i + 1, 0.18, 0, 0.009), at(i + 1, 0.145)], black);
    if (i % 3 === 0) strip([at(i, 0.03, -0.018), at(i, 0.158, -0.012), at(i, 0.158, 0.012), at(i, 0.03, 0.018)], steel);
  }
}

/** The lines each powerboat's hull is drawn from, plain or up close (./close-boats.ts). */
export const hulls = {
  runabout: (spec: BoatSpec): HullOptions => {
    const armed = Boolean(spec.turret);
    return {
      rise: armed ? 0.1 : -0.06,
      rail: armed ? undefined : { bottom: 0x414950, top: 0x697379 },
      dead: 0.38,
      bottom: spec.trim,
      topsides: spec.paint,
      deck: armed ? shade(spec.paint, -0.04) : 0xeeece6,
      open: { floor: 0.45, wall: 0.09 },
      beam: armed ? [0.74, 0.9, 0.99] : [0.8, 0.93, 0.99],
      boot: spec.depth * (armed ? 0.45 : 0.5),
      rake: 0.75,
      stations: 11,
      rocker: 0.08,
    };
  },
  speedboat: (spec: BoatSpec): HullOptions => ({ rise: -0.3, dead: 0.34, deadAft: 0.2, beam: [0.74, 0.92, 1], bottom: spec.trim, topsides: spec.paint, deck: 0xe6e1d5, open: { floor: 0.5, wall: 0.1 }, stations: 12 }),
  jetski: (spec: BoatSpec): HullOptions => ({ rise: -0.04, dead: 0.31, beam: [0.8, 1, 0.94], boot: 0.4, sheer: 0.55, stations: 11, bottom: spec.trim, topsides: shade(spec.trim, 0.05), deck: shade(spec.trim, 0.05) }),
  yacht: (spec: BoatSpec): HullOptions => ({ rise: 0.12, dead: 0.18, bottom: 0x3b3f45, lower: 0x3b3f45, boot: 0.7, topsides: spec.paint, deck: nonSkid }),
};

/** The deck's height along the hull: rising toward the bow. */
export const sheerAt = (spec: BoatSpec, shape: ReturnType<typeof hullShape>, z: number, rise: number) => {
  const t = (z - shape.bow) / (shape.stern - shape.bow);
  return spec.depth + rise * (1 - t) ** 2;
};

/** Stations along the hull from bow to stern, closer together toward the bow, where it curves. */
function stations(shape: ReturnType<typeof hullShape>, count: number) {
  return Array.from({ length: count + 1 }, (_, i) => shape.bow + (shape.stern - shape.bow) * (i / count) ** 1.35);
}

export interface HullOptions {
  /** How far the deck rises toward the bow, m. */
  rise: number;
  /** The bottom's V: how far the chines sit above the keel, per meter of half-beam. */
  dead: number;
  /** Colors of the bottom (below the waterline), the topsides, and the deck. */
  bottom: Color;
  topsides: Color;
  deck: Color;
  rail?: Paint;
  /** An open cockpit: its floor's height, and how thick the sides are. Closed (decked over) if unset. */
  open?: { floor: number; wall: number };
  /**
   * The section's half-widths at the chine, the boot top and the sheer, as shares of the
   * half-beam ([0.85, 1, 0.97], widest at the waterline, if unset). A flared hull widens to its
   * sheer ([0.78, 0.92, 1]).
   */
  beam?: [chine: number, boot: number, sheer: number];
  /** How high the bottom paint reaches, m above the hull's bottom (the waterline if unset). */
  boot?: number;
  /** A raked stem: the drawn bow's foot runs from just under the sheer at the bow back to the keel `rake` m aft. */
  rake?: number;
  /** Sections from bow to stern (9 if unset). */
  stations?: number;
  /** How far the drawn keel rises from amidships to the transom, m (a little rocker). */
  rocker?: number;
  /** The V at the transom, easing from `dead` amidships (constant if unset). */
  deadAft?: number;
  /** The drawn sheer's height at the transom, m, in place of the spec's depth. */
  sheer?: number;
  /** The color of the faces from the chine up to the boot top (by the boat's style if unset). */
  lower?: Color;
}

/** The hull's lines at z: its half-beam, sheer, keel, chine and boot top, and its half-width at any height. */
export function hullLines(spec: BoatSpec, o: HullOptions) {
  const shape = hullShape(spec);
  const waterline = spec.draft + 0.06;
  const [bc, bw, bs] = o.beam ?? [0.85, 1, 0.97];
  const lines = (z: number) => {
    const hb = Math.max(0.04, shape.halfBeam(z));
    const top = sheerAt(o.sheer === undefined ? spec : { ...spec, depth: o.sheer }, shape, z, o.rise);
    const lift = o.rocker ? o.rocker * Math.max(0, (2 * z - shape.bow - shape.stern) / (shape.stern - shape.bow)) : 0;
    const yb = o.rake ? Math.max(shape.bottom(z) + lift, (top - 0.08) * (1 - (z - shape.bow) / o.rake)) : shape.bottom(z);
    const aft = o.deadAft === undefined ? 0 : Math.max(0, (2 * z - shape.bow - shape.stern) / (shape.stern - shape.bow));
    const chine = Math.min(top - 0.08, yb + (o.dead + ((o.deadAft ?? o.dead) - o.dead) * aft) * hb);
    const water = Math.min(top - 0.05, Math.max(chine + 0.02, o.boot ?? waterline));
    return { hb, top, yb, chine, water };
  };
  /** The hull's outer half-width at a height, m, at z. */
  const side = (z: number, y: number) => {
    const { hb, top, yb, chine, water } = lines(z);
    if (y <= yb) return 0;
    if (y < chine) return (bc * hb * (y - yb)) / Math.max(0.01, chine - yb);
    if (y < water) return bc * hb + ((bw - bc) * hb * (y - chine)) / Math.max(0.01, water - chine);
    return bw * hb + ((bs - bw) * hb * Math.min(1, (y - water) / Math.max(0.01, top - water)));
  };
  return { shape, lines, side, beam: [bc, bw, bs] as const };
}

/**
 * The hull: cross-sections lofted from the bow to the transom. Below the waterline it's in
 * the bottom paint, above in the topsides', and the deck on top; an open boat's sides stand
 * up as walls round a cockpit floor.
 */
function hull(m: MeshData, spec: BoatSpec, o: HullOptions) {
  const { shape, lines, side, beam: [bc, bw, bs] } = hullLines(spec, o);
  const ring = (z: number): Vec3[] => {
    const { hb, top, yb, chine, water } = lines(z);
    const right: Vec3[] = [
      [bc * hb, chine, z],
      [bw * hb, water, z],
      [bs * hb, top, z],
    ];
    const left = right.map(([x, y]): Vec3 => [-x, y, z]).reverse();
    if (!o.open) return [[0, yb, z], ...right, [0, top + 0.04, z], ...left];
    const w = Math.min(o.open.wall, hb * 0.5);
    const floor = Math.max(chine + 0.03, Math.min(o.open.floor, top - 0.1));
    // A flared hull is narrower low down: the floor stops inside its sides at its height.
    const fx = o.beam ? Math.min(bs * hb - w, side(z, floor) - 0.03) : bs * hb - w;
    return [[0, yb, z], ...right, [bs * hb - w, top, z], [fx, floor, z], [-fx, floor, z], [-(bs * hb - w), top, z], ...left];
  };
  const rings = stations(shape, o.stations ?? 9).map(ring);
  const n = rings[0].length;
  // Sides, counted from the keel round the right side: the bottom, the boot top, the topsides,
  // then the deck (or the cockpit's walls and floor), and back down the left.
  const paint = (_segment: number, side: number) => {
    const mirrored = Math.min(side, n - 1 - side);
    if (mirrored === 0) return o.bottom;
    // A sporty boat's lower hull in its trim color; a cruising boat's a shade of its topsides.
    if (mirrored === 1 && o.lower !== undefined) return o.lower;
    if (mirrored === 1) return spec.style === 'speedboat' ? o.topsides : spec.style === 'runabout' || spec.style === 'jetski' ? spec.trim : shade(o.topsides, -0.06);
    if (mirrored === 2) return o.topsides;
    return o.deck;
  };
  // The boot line is level: where the raked bow lifts the bottom's faces above it, they're topsides.
  const level = (segment: number, side: number, color: Color) => {
    if (o.boot === undefined || color === o.topsides || segment < 0 || segment >= rings.length - 1) return color;
    const q = [rings[segment][side], rings[segment + 1][side], rings[segment + 1][(side + 1) % n], rings[segment][(side + 1) % n]];
    return q.reduce((t, p) => t + p[1], 0) / 4 > o.boot + 0.03 ? o.topsides : color;
  };
  // A closed hull with a boot line has its transom painted to it: the bottom paint below, the
  // topsides above (and its tiny bow end in the topsides).
  const split = !o.open && o.boot !== undefined;
  m.tube(rings, (segment, side) => level(segment, side, paint(segment, side)), { caps: !o.open && !split });
  if (split) {
    // Facing along +z (aft) or -z (forward), whichever way round the points come.
    const facing = (pts: Vec3[], aft: boolean) => {
      const area = pts.reduce((t, p, i) => t + p[0] * pts[(i + 1) % pts.length][1] - pts[(i + 1) % pts.length][0] * p[1], 0);
      return area > 0 === aft ? pts : pts.slice().reverse();
    };
    const t = rings[rings.length - 1];
    // Filled as outlines: the chine can dent them inward, and at a raked bow the keel stands
    // above the chines (a fan from the first point turned those triangles inside out).
    m.outline(facing([t[0], t[1], t[2], t[6], t[7]], true), o.bottom);
    m.outline(facing([t[2], t[3], t[4], t[5], t[6]], true), o.topsides);
    m.outline(facing(rings[0], false), o.topsides);
  }
  if (o.open) {
    // Close the narrow stem between the sides of the open hull.
    const bow = rings[0];
    m.outline([bow[10], bow[9], bow[8], bow[3], bow[2], bow[1], bow[0]], o.topsides);
    // The transom: the solid part below the cockpit floor, and the two walls above it.
    const r = rings[rings.length - 1];
    // With a boot line, the bottom paint carries across the transom up to it. Outlines, as the
    // chine and a cockpit floor below the waterline dent them inward.
    if (o.boot === undefined) m.outline([r[0], r[1], r[2], r[5], r[6], r[9], r[10]], o.topsides);
    else {
      m.outline([r[0], r[1], r[2], r[9], r[10]], o.bottom);
      m.outline([r[2], r[5], r[6], r[9]], o.topsides);
    }
    m.polygon([r[2], r[3], r[4], r[5]], o.topsides);
    m.polygon([r[6], r[7], r[8], r[9]], o.topsides);
    // A rub rail round the gunwale.
    for (let i = 1; i < rings.length; i++)
      for (const k of [3, 8]) {
        const a = rings[i - 1][k],
          b = rings[i][k];
        m.cylinder([a[0], a[1] + 0.02, a[2]], [b[0], b[1] + 0.02, b[2]], 0.035, 0.035, 3, o.rail ?? shade(o.topsides, -0.1));
      }
  }
  return Object.assign(shape, { side });
}

/** Double-sided flat panel (a sail, a windshield). */
function panel(m: MeshData, points: Vec3[], color: Color | typeof glass) {
  if (typeof color === 'number') {
    m.polygon(points, color);
    m.polygon(points.slice().reverse(), shade(color, -0.08));
  } else {
    m.paintedPolygon(points, color, Math.min(...points.map((p) => p[1])), Math.max(...points.map((p) => p[1])));
    m.paintedPolygon(points.slice().reverse(), color, Math.min(...points.map((p) => p[1])), Math.max(...points.map((p) => p[1])));
  }
}

/** Red and green sidelights forward, white at the stern (and a masthead light if given). */
export function navLights(spec: BoatSpec, shape: ReturnType<typeof hullShape>, rise: number, mast?: Vec3, sheer = spec.depth) {
  const lamps = new MeshData();
  const z = shape.bow + spec.length * 0.12;
  const hb = shape.halfBeam(z);
  const y = sheerAt({ ...spec, depth: sheer }, shape, z, rise) + 0.05;
  lamps.box(-hb - 0.01, y, z, 0.05, 0.06, 0.1, navRed);
  lamps.box(hb + 0.01, y, z, 0.05, 0.06, 0.1, navGreen);
  lamps.box(0, sheer + 0.12, shape.stern + 0.01, 0.1, 0.06, 0.04, navWhite);
  if (mast) lamps.box(mast[0], mast[1], mast[2], 0.08, 0.08, 0.08, navWhite);
  return lamps;
}

/**
 * The bowrider (and the Sea Pickle, the same boat armed): a deep-V hull flaring out to a rub
 * rail at the sheer, its stem raked, the bottom paint up to half its depth; a framed wraparound
 * windshield with a walk-through, consoles behind it, seats, and the outboard on the transom.
 * The Sea Pickle's foredeck is closed over for its gun, and its seats are grey.
 */
function bowrider(spec: BoatSpec): VehicleModel {
  const m = new MeshData();
  const armed = Boolean(spec.turret);
  // The bowrider's sheer dips a little toward the bow, its tip a point just under the deck;
  // the Sea Pickle's rises to a higher, closed bow.
  const floor = 0.45,
    { rise } = hulls.runabout(spec);
  const seat = armed ? 0x5d6062 : cushion,
    accent = armed ? 0x3f4244 : spec.trim;
  const shape = hull(m, spec, hulls.runabout(spec));
  const hb = (z: number) => shape.halfBeam(z) - 0.09;
  const deckAt = (z: number) => sheerAt(spec, shape, z, rise);
  // The windshield: a walk-through pane in the middle, a pane each side of it raked back 45°,
  // and side panes wrapping back along the gunwales, all in black frames.
  const w0 = -1.75,
    top = spec.height - 0.03;
  const base = (x: number): Vec3 => {
    // Its foot follows the deck round, from the middle forward to the sides further aft.
    const z = w0 + 0.5 * Math.abs(x) ** 2;
    return [x * 0.91, deckAt(z) + 0.02, z];
  };
  const crown = (x: number): Vec3 => [x * 0.78, top - 0.06 * Math.abs(x), -1.05 + 0.22 * Math.abs(x) ** 2];
  const frame = (a: Vec3, b: Vec3) => m.cylinder(a, b, 0.022, 0.022, 3, black);
  const xs = [-1, -0.62, -0.24, 0.24, 0.62, 1];
  for (let i = 1; i < xs.length; i++) {
    const [x0, x1] = [xs[i - 1], xs[i]];
    // The Sea Pickle's screen is two halves, open in the middle for the gunner's view.
    if (armed && x0 === -0.24) continue;
    panel(m, [base(x0), base(x1), crown(x1), crown(x0)], glass);
    frame(crown(x0), crown(x1));
    frame(base(x0), crown(x0));
  }
  for (const side of [-1, 1]) {
    const x = side;
    // The last pane ends on the right. Its left counterpart already
    // started the strip. Avoid drawing that same post a second time.
    if (x > 0) frame(base(x), crown(x));
    // The side pane back along the gunwale, its top dropping to a slanted rear edge.
    const zb = -0.05,
      back: Vec3 = [side * (hb(zb) + 0.03), deckAt(zb) + 0.02, zb],
      high: Vec3 = [side * (hb(zb) - 0.12), top - 0.24, zb - 0.2];
    panel(m, [base(x), crown(x), high, back], glass);
    frame(crown(x), high);
    frame(high, back);
  }
  // Consoles behind it: the helm on the right with the wheel and a throttle, the passenger's on the left.
  for (const side of [-1, 1]) m.box(side * 0.6, floor + 0.32, -0.62, 0.66, 0.64, 0.75, shade(spec.paint, -0.05), [1, 0.85]);
  helm(m, 0.55, 1.08, -0.12);
  m.cylinder([0.85, 0.97, -0.25], [0.85, 1.15, -0.17], 0.025, 0.02, 4, steel);
  // Seats: two bucket seats at the consoles, a bench across the stern, and (on the bowrider)
  // cushions round the open bow.
  for (const side of [-1, 1]) {
    m.box(side * 0.55, floor + 0.2, 0.6, 0.52, 0.36, 0.5, seat);
    m.box(side * 0.55, floor + 0.62, 0.88, 0.52, 0.5, 0.12, seat, [0.85, 1]);
    m.box(side * 0.55, floor + 0.05, 0.6, 0.3, 0.12, 0.3, shade(spec.paint, -0.1));
  }
  const back = shape.stern - 0.5;
  if (!armed) {
    // A saddle-colored bolster across the backrests, fitted to the taper of the
    // individual seats. The rear faces read from the chase camera.
    for (const side of [-1, 1]) {
      const x = side * 0.55;
      m.polygon([[x - 0.21, 1.09, 0.946], [x + 0.21, 1.09, 0.946], [x + 0.18, 1.21, 0.946], [x - 0.18, 1.21, 0.946]], 0xb7804d);
    }
    const w = hb(back) - 0.11;
    m.polygon([[-w, 1.04, back + 0.386], [w, 1.04, back + 0.386], [w, 1.16, back + 0.386], [-w, 1.16, back + 0.386]], 0xb7804d);
  }
  m.box(0, floor + 0.2, back, hb(back) * 2 - 0.05, 0.36, 0.6, seat);
  m.box(0, floor + 0.55, back + 0.32, hb(back) * 2 - 0.05, 0.42, 0.12, seat);
  m.box(0, floor + 0.36, back - 0.29, hb(back) * 2 - 0.1, 0.05, 0.02, accent);
  if (armed) {
    // The foredeck closed over from the bow back to the windshield, with grab rails.
    deckLid(m, spec, shape, rise, shape.bow, w0 + 0.05, 0.05, spec.paint);
    for (const side of [-1, 1])
      for (const z of [-2.9, -2.0]) {
        const x = side * (shape.halfBeam(z) - 0.2);
        m.cylinder([x, deckAt(z) + 0.02, z - 0.2], [x, deckAt(z) + 0.1, z - 0.15], 0.018, 0.018, 4, black);
        m.cylinder([x, deckAt(z) + 0.1, z - 0.15], [x, deckAt(z) + 0.1, z + 0.15], 0.018, 0.018, 4, black);
        m.cylinder([x, deckAt(z) + 0.1, z + 0.15], [x, deckAt(z) + 0.02, z + 0.2], 0.018, 0.018, 4, black);
      }
  } else {
    // Inside the hull's sides at the cushions' foot, which narrow toward the bow.
    for (const z of [-2.45, -1.95])
      for (const side of [-1, 1]) {
        const inner = Math.min(shape.side(z - 0.26, floor + 0.02), shape.side(z + 0.26, floor + 0.02)) - 0.04;
        m.box(side * (inner - 0.2), floor + 0.2, z, 0.4, 0.36, 0.52, seat);
        m.box(side * (Math.min(hb(z - 0.26), shape.side(z - 0.26, floor + 0.38)) - 0.06), floor + 0.48, z, 0.08, 0.3, 0.52, seat);
      }
    // Steel bow cleats and grab rails on the gunwales.
    for (const side of [-1, 1]) {
      const z = -2.7,
        x = side * (shape.halfBeam(z) - 0.06);
      m.cylinder([x, deckAt(z) + 0.02, z - 0.2], [x, deckAt(z) + 0.08, z], 0.015, 0.015, 4, steel);
      m.cylinder([x, deckAt(z) + 0.08, z], [x, deckAt(z) + 0.02, z + 0.2], 0.015, 0.015, 4, steel);
    }
  }
  // The outboard: its cowling on the transom, the leg down into the water, the cavitation
  // plate and the propeller's hub.
  const tz = shape.stern + 0.3;
  const cowl = armed ? 0.62 : 0.5;
  if (armed) m.box(0, spec.depth - 0.08, tz, cowl, 0.6, 0.66, black, [0.82, 0.8]);
  else {
    const ring = (dy: number, w: number, l: number): Vec3[] =>
      [[-0.7, -1], [0.7, -1], [1, -0.7], [1, 0.7], [0.7, 1], [-0.7, 1], [-1, 0.7], [-1, -0.7]]
        .map(([x, z]) => [x * w, spec.depth + dy, tz + z * l]);
    m.tube([ring(-0.38, 0.205, 0.28), ring(-0.04, 0.25, 0.33), ring(0.035, 0.25, 0.33),
      ring(0.14, 0.24, 0.32), ring(0.22, 0.18, 0.255)], i => i === 1 ? accent : i >= 3 ? 0x414a52 : black);
  }
  m.box(0, spec.depth - 0.6, tz - 0.04, 0.3, 0.44, 0.5, 0x2a2c2f, [0.85, 0.75]);
  m.box(0, (spec.depth - 0.8 - spec.keel) / 2, tz + 0.02, 0.13, spec.depth - 0.8 + spec.keel, 0.32, 0x2a2c2f);
  m.box(0, 0.05, tz, 0.36, 0.03, 0.45, 0x2a2c2f);
  m.cylinder([0, -spec.keel + 0.12, tz - 0.12], [0, -spec.keel + 0.12, tz + 0.25], 0.07, 0.05, 6, steel);
  return {
    body: m,
    wheel: new MeshData(),
    wheels: [],
    lamps: navLights(spec, shape, rise),
    seat: [0.55, floor + 0.38, 0.6],
    ...(spec.turret ? { turret: deckGun(spec.turret) } : {}),
  };
}

/** A machine gun on a pintle on the deck (the Sea Pickle's, specs/49-the-tide-things.md#dees-boat), its post on the ring. */
function deckGun(t: NonNullable<BoatSpec['turret']>): NonNullable<VehicleModel['turret']> {
  const dark = 0x2b2d2a,
    steel = 0x6d7276;
  const turret = new MeshData();
  turret.cylinder([0, 0, 0], [0, 0.06, 0], 0.22, 0.22, 8, steel);
  turret.cylinder([0, 0.06, 0], [0, t.gun[1] - 0.04, 0], 0.05, 0.045, 6, steel);
  // A small shield in front of the gunner.
  turret.box(0, t.gun[1] + 0.02, -0.28, 0.42, 0.26, 0.03, 0x4c6b2c);
  const gun = new MeshData();
  gun.box(0, 0, 0.12, 0.11, 0.13, 0.4, dark);
  gun.box(0.1, -0.06, 0.1, 0.09, 0.12, 0.15, 0x3f4a2a);
  gun.box(0, -0.1, 0.32, 0.05, 0.12, 0.12, dark);
  gun.cylinder([0, 0.02, -0.08], [0, 0.02, -t.barrel], 0.025, 0.022, 6, dark);
  return { mesh: turret, ring: t.ring, gun: { mesh: gun, pivot: t.gun } };
}

/** A deck laid over the hull from `z0` to `z1`, gunwale to gunwale, crowned up the middle. */
function deckLid(m: MeshData, spec: BoatSpec, shape: ReturnType<typeof hullShape>, rise: number, z0: number, z1: number, crown: number, color: Color) {
  const steps = 6;
  const zs = Array.from({ length: steps + 1 }, (_, i) => z0 + (z1 - z0) * (i / steps) ** 1.3);
  const edge = (z: number, side: number): Vec3 => [side * Math.max(0.03, shape.halfBeam(z) * 0.98), sheerAt(spec, shape, z, rise) + 0.01, z];
  const mid = (z: number): Vec3 => [0, sheerAt(spec, shape, z, rise) + 0.01 + crown * Math.min(1, shape.halfBeam(z) / (spec.width / 2)), z];
  // Facing up, whichever way round the points come.
  const up = (pts: Vec3[]) => {
    const [a, b, c] = pts;
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    return ny > 0 ? pts : pts.slice().reverse();
  };
  for (let i = 1; i < zs.length; i++)
    for (const side of [-1, 1]) m.polygon(up([edge(zs[i - 1], side), mid(zs[i - 1]), mid(zs[i]), edge(zs[i], side)]), color);
}

/**
 * The speedboat: a long, low 38 ft offshore deep-V hull, its foredeck closed over most of its
 * length to a low wraparound windshield, the cockpit well aft with two bolster seats and a
 * bench, a long louvered hatch over the twin V8s, and the two sterndrives under the transom.
 */
function speedboat(spec: BoatSpec): VehicleModel {
  const m = new MeshData();
  // A low, pointed nose: the sheer drops toward the stem, the crowned foredeck climbing aft
  // from it; the sides flare out to a sharp sheer over a narrower deep V.
  const floor = 0.5,
    { rise } = hulls.speedboat(spec);
  const white = spec.trim;
  const shape = hull(m, spec, hulls.speedboat(spec));
  const hb = (z: number) => shape.halfBeam(z) * 0.97 - 0.1;
  const deckAt = (z: number) => sheerAt(spec, shape, z, rise);
  // The cockpit: the skipper's seat under the eye, the windshield ahead of it.
  const [ex, , ez] = spec.eye;
  const wz = ez - 0.85,
    // The windshield's foot, well forward of the dash.
    w0 = -1.35;
  // The long foredeck from the bow back to the windshield, a white stripe down its middle, and
  // a white band along each side above the waterline.
  deckLid(m, spec, shape, rise, shape.bow, w0 + 0.05, 0.1, spec.paint);
  const s0 = shape.bow + 1.2;
  for (let k = 0; k < 8; k++) {
    const z0 = s0 + ((w0 - 0.3 - s0) * k) / 8,
      z1 = s0 + ((w0 - 0.3 - s0) * (k + 1)) / 8;
    const y = (z: number) => deckAt(z) + 0.01 + 0.1 * Math.min(1, shape.halfBeam(z) / (spec.width / 2));
    m.box(0, (y(z0) + y(z1)) / 2 + 0.005, (z0 + z1) / 2, 0.3, 0.02, z1 - z0, white);
  }
  const zs = stations(shape, 9);
  for (let i = 1; i < zs.length; i++)
    for (const side of [-1, 1]) {
      if (shape.halfBeam(zs[i - 1]) < 0.35) continue;
      const y = spec.draft + 0.3;
      m.cylinder([side * (shape.side(zs[i - 1], y) + 0.005), y, zs[i - 1]], [side * (shape.side(zs[i], y) + 0.005), y, zs[i]], 0.05, 0.05, 4, white);
    }
  // The wraparound windshield: rounded at the front, sweeping back and down to the gunwales.
  const hi = spec.height - 0.02;
  const base = (x: number): Vec3 => {
    const z = w0 + 1.8 * x * x;
    return [x * hb(z), deckAt(z) + 0.06, z];
  };
  const crown = (x: number): Vec3 => [x * 0.85, hi - 0.1 * x * x, w0 + 0.5 + 1.25 * x * x];
  const xs = [-1, -0.7, -0.4, -0.13, 0.13, 0.4, 0.7, 1];
  for (let i = 1; i < xs.length; i++) panel(m, [base(xs[i - 1]), base(xs[i]), crown(xs[i]), crown(xs[i - 1])], glass);
  // The dash under it, the wheel before the skipper on the right, and the two throttles.
  m.box(0, deckAt(wz) - 0.15, (w0 + wz + 0.4) / 2, hb(wz) * 2, 0.34, wz + 0.4 - w0, 0x2a2c30, [1, 0.9]);
  helm(m, ex, 1.26, wz + 0.5);
  for (const dx of [0.3, 0.4]) m.cylinder([ex + dx, 1.08, ez - 0.45], [ex + dx, 1.28, ez - 0.38], 0.02, 0.018, 4, steel);
  // Two bolster seats, and the bench behind them across the cockpit.
  for (const x of [ex, -ex]) {
    m.box(x, floor + 0.2, ez, 0.5, 0.4, 0.5, cushion, [0.95, 1]);
    m.box(x, floor + 0.62, ez + 0.27, 0.5, 0.56, 0.12, cushion, [0.8, 1]);
  }
  const bench = ez + 1.15;
  m.box(0, floor + 0.2, bench, hb(bench) * 2 - 0.05, 0.4, 0.55, cushion);
  m.box(0, floor + 0.55, bench + 0.3, hb(bench) * 2 - 0.05, 0.4, 0.12, cushion);
  // The long engine hatch over the twin V8s, a raised spine down its middle and louvers either side.
  const h0 = bench + 0.4,
    hatch = shape.stern - h0;
  const top = deckAt(shape.stern) + 0.04;
  m.box(0, (floor + top) / 2, h0 + hatch / 2, hb(shape.stern) * 2 + 0.05, top - floor, hatch, spec.paint);
  m.box(0, top + 0.07, h0 + hatch / 2, 0.9, 0.14, hatch - 0.4, spec.paint, [0.8, 0.9]);
  for (const side of [-1, 1])
    for (let k = 0; k < 5; k++) m.box(side * 0.75, top + 0.005, h0 + 0.5 + k * 0.32, 0.4, 0.02, 0.08, 0x1d1f22);
  // The two sterndrives close together under the transom, and a pair of chrome exhaust tips each side.
  const tz = shape.stern + 0.24;
  for (const side of [-1, 1]) {
    const x = side * 0.3;
    // Bridge the gap behind the transom on both drives.
    m.box(x, 0.298, shape.stern + 0.04, 0.276, 0.31, 0.219, 0x34393e, [0.8, 0.9]);
    m.box(x, (0.3 - spec.keel) / 2, tz, 0.15, 0.3 + spec.keel, 0.38, 0x2a2c2f, [0.9, 0.8]);
    m.box(x, 0.08, tz + 0.03, 0.3, 0.03, 0.45, 0x2a2c2f);
    m.cylinder([x, -spec.keel + 0.12, tz - 0.12], [x, -spec.keel + 0.12, tz + 0.3], 0.09, 0.06, 6, steel);
    for (const dx of [0.72, 0.95]) m.cylinder([side * dx, spec.draft + 0.15, shape.stern - 0.02], [side * dx, spec.draft + 0.15, shape.stern + 0.1], 0.08, 0.08, 6, steel);
  }
  return {
    body: m,
    wheel: new MeshData(),
    wheels: [],
    lamps: navLights(spec, shape, rise),
    seat: [ex, floor + 0.4, ez],
  };
}

/**
 * The jet ski: a black hull, widest at its bumper about half a meter up, a pointed nose and a
 * low platform aft; on it a narrower body in the paint, rising at the front into the hood under
 * a smoked visor, the bars on a riser behind it, and the long saddle stepping up toward the back.
 */
function jetski(spec: BoatSpec): VehicleModel {
  const m = new MeshData();
  const sheer = 0.55;
  const shape = hull(m, spec, hulls.jetski(spec));
  // The body over the hull: the hood forward, under the saddle aft.
  const base = sheer - 0.02;
  m.tube(
    [
      section(-2.0, base, sheer + 0.05, 0.1, 0.06),
      section(-1.65, base, 0.76, 0.42, 0.22),
      section(-1.15, base, 0.88, 0.5, 0.28),
      section(-0.8, base, 0.98, 0.5, 0.24),
      section(-0.5, base, 0.74, 0.5, 0.34),
      section(0.5, base, 0.72, 0.5, 0.34),
      section(0.75, base, 0.62, 0.46, 0.3),
    ],
    spec.paint,
  );
  // The smoked visor standing off the hood.
  panel(m, [[-0.18, 0.8, -1.63], [0.18, 0.8, -1.63], [0.12, 1.03, -1.06], [-0.12, 1.03, -1.06]], glass);
  for (const side of [-1, 1]) panel(m, [[side * 0.18, 0.8, -1.63], [side * 0.12, 1.03, -1.06], [side * 0.3, 0.925, -1.06], [side * 0.3, 0.783, -1.55]], glass);
  // The saddle, stepping up to the passenger's seat.
  m.tube(
    [
      section(-0.55, 0.68, 0.76, 0.2, 0.14),
      section(-0.3, 0.68, 0.82, 0.26, 0.2),
      section(0.3, 0.68, 0.86, 0.27, 0.21),
      section(0.45, 0.68, 0.93, 0.26, 0.2),
      section(0.68, 0.6, 0.93, 0.25, 0.19),
      section(0.8, 0.6, 0.76, 0.2, 0.12),
    ],
    black,
  );
  // The bars on their riser, behind the visor, and the jet nozzle out the back.
  const bars = 1.04;
  m.cylinder([0, 0.88, -0.86], [0, bars + 0.03, -0.66], 0.05, 0.04, 5, black);
  m.box(0, bars + 0.05, -0.64, 0.12, 0.08, 0.16, black);
  m.cylinder([-0.36, bars, -0.64], [0.36, bars, -0.64], 0.025, 0.025, 5, black);
  for (const side of [-1, 1]) m.cylinder([side * 0.34, bars, -0.64], [side * 0.46, bars, -0.64], 0.04, 0.04, 6, 0x4a4d52);
  m.cylinder([0, 0.3, shape.stern - 0.1], [0, 0.3, shape.stern + 0.15], 0.11, 0.09, 6, 0x2a2c2f);
  return {
    body: m,
    wheel: new MeshData(),
    wheels: [],
    lamps: navLights(spec, shape, -0.04, undefined, sheer),
    seat: [0, 0.86, 0.15],
  };
}

/**
 * The sloop: a cream hull all the way down, a navy cove stripe under its sheer, a grey fin keel
 * and rudder; a low cabin trunk with ports, the cockpit aft with a wheel; the mast held up by a
 * forestay, a backstay and cap shrouds to the sheer over spreaders, and the lifelines round it.
 */
function sloop(spec: BoatSpec): VehicleModel {
  const m = new MeshData();
  const rise = 0.18;
  const keelGrey = 0x8e9399;
  const shape = hull(m, spec, { rise, dead: 0.21, bottom: shade(spec.paint, -0.05), lower: shade(spec.paint, -0.03), topsides: spec.paint, deck: nonSkid });
  const rig = spec.sail!;
  const deckAt = (z: number) => sheerAt(spec, shape, z, rise) + 0.04;
  // The cove stripe, a hand below the sheer: a band standing just off each side.
  const zs = stations(shape, 9);
  for (let i = 2; i < zs.length; i++)
    for (const side of [-1, 1]) {
      const at = (z: number, dy: number): Vec3 => {
        const y = sheerAt(spec, shape, z, rise) - 0.13 + dy;
        return [side * (shape.side(z, y) + 0.015), y, z];
      };
      const band = [at(zs[i - 1], -0.035), at(zs[i], -0.035), at(zs[i], 0.035), at(zs[i - 1], 0.035)];
      m.polygon(side > 0 ? band.reverse() : band, spec.trim);
    }
  // The cabin trunk, its ports, and the companionway into it.
  const cz = -0.45;
  m.box(0, deckAt(cz) + 0.22, cz, 1.7, 0.44, 2.2, spec.paint, [0.85, 0.9]);
  for (const side of [-1, 1]) m.box(side * 0.79, deckAt(cz) + 0.26, cz, 0.02, 0.12, 1.3, 0x22313b);
  m.box(0, deckAt(cz) + 0.45, cz - 0.4, 0.9, 0.04, 0.9, shade(spec.paint, -0.06));
  // The cockpit well, with benches either side, and the wheel on its pedestal.
  const ck0 = 0.9,
    ck1 = shape.stern - 0.35;
  m.box(0, deckAt(ck0) + 0.006, (ck0 + ck1) / 2, 1.2, 0.012, ck1 - ck0, 0x8c8a82);
  for (const side of [-1, 1]) m.box(side * 0.55, deckAt(ck0) + 0.03, (ck0 + ck1) / 2, 0.36, 0.06, ck1 - ck0, teak);
  const rz = shape.stern - 0.45,
    wz = 1.75;
  m.cylinder([0, deckAt(ck0), wz], [0, deckAt(ck0) + 0.75, wz], 0.06, 0.05, 5, steel);
  const hub: Vec3 = [0, deckAt(ck0) + 0.8, wz];
  const rim = (k: number): Vec3 => [hub[0] + 0.36 * Math.cos((k * Math.PI) / 4), hub[1] + 0.36 * Math.sin((k * Math.PI) / 4), wz];
  for (let k = 0; k < 8; k++) m.cylinder(rim(k), rim(k + 1), 0.02, 0.02, 3, 0x6b6f74);
  for (const k of [0, 2]) m.cylinder(rim(k), rim(k + 4), 0.012, 0.012, 3, 0x6b6f74);
  // The keel fin, tapering down, and the rudder under the stern.
  m.box(0, -spec.keel / 2 + 0.05, -0.15, 0.14, spec.keel + 0.1, 1.15, keelGrey, [1, 0.75]);
  m.blob(0, -spec.keel + 0.08, -0.1, 0.16, 0.12, 0.6, shade(keelGrey, -0.1));
  m.box(0, -0.25, rz, 0.06, 0.75, 0.4, keelGrey, [1, 0.8]);
  // The mast, the forestay to the bow and the backstay to the stern, and the spreaders.
  const mastFoot: Vec3 = [0, deckAt(rig.mast), rig.mast];
  m.cylinder(mastFoot, [0, rig.top, rig.mast], 0.075, 0.055, 6, 0xd7dade);
  const tack: Vec3 = [0, deckAt(shape.bow + 0.2) + 0.05, shape.bow + 0.2];
  m.cylinder(tack, [0, rig.top - 0.6, rig.mast], 0.012, 0.012, 4, 0x9aa0a6);
  m.cylinder([0, deckAt(shape.stern) + 0.05, shape.stern - 0.05], [0, rig.top - 0.1, rig.mast + 0.03], 0.012, 0.012, 4, 0x9aa0a6);
  // The cap shrouds from the masthead to the sheer either side, over the spreaders.
  const chain = shape.halfBeam(rig.mast) - 0.04,
    foot = deckAt(rig.mast) - 0.04,
    spread = rig.top * 0.4;
  for (const side of [-1, 1]) m.cylinder([side * chain, foot, rig.mast + 0.1], [0, rig.top - 0.1, rig.mast], 0.012, 0.012, 3, 0x9aa0a6);
  const reach = (chain * (rig.top - 0.1 - spread)) / (rig.top - 0.1 - foot);
  m.box(0, spread, rig.mast, reach * 2, 0.04, 0.05, 0xd7dade);
  // Lifelines round the deck on stanchions.
  for (const side of [-1, 1]) {
    const posts = [-1.8, -0.4, 1.0, 2.3].map((z): Vec3 => [side * (shape.halfBeam(z) - 0.08), deckAt(z), z]);
    for (const p of posts) m.cylinder(p, [p[0], p[1] + 0.55, p[2]], 0.015, 0.015, 4, steel);
    for (let i = 1; i < posts.length; i++) m.cylinder([posts[i - 1][0], posts[i - 1][1] + 0.55, posts[i - 1][2]], [posts[i][0], posts[i][1] + 0.55, posts[i][2]], 0.01, 0.01, 3, steel);
  }
  // The mainsail on its boom, modeled about the mast (it swings about y there), and the jib
  // about its tack at the bow.
  const main = new MeshData();
  main.cylinder([0, rig.boomHeight - 0.05, 0.05], [0, rig.boomHeight - 0.05, rig.boom], 0.05, 0.045, 5, 0xc4c8cc);
  const head = rig.top - 0.5;
  const camber = 0.18;
  panel(main, [[0, rig.boomHeight, 0.08], [camber, (rig.boomHeight + head) / 2, rig.boom * 0.45], [0, head, 0.08]], sailcloth);
  panel(main, [[0, rig.boomHeight, 0.08], [0, rig.boomHeight, rig.boom - 0.05], [camber, (rig.boomHeight + head) / 2, rig.boom * 0.45]], sailcloth);
  main.box(0, rig.boomHeight + 0.12, rig.boom * 0.5, 0.06, 0.18, rig.boom * 0.85, 0x1f3d6b);
  const jib = new MeshData();
  const along = rig.mast - tack[2];
  const jibHead: Vec3 = [0, tack[1] + (rig.top - 0.6 - tack[1]) * 0.85, along * 0.85];
  const clew: Vec3 = [0, tack[1] + 0.35, along + 0.7];
  const belly: Vec3 = [0.14, (tack[1] + jibHead[1]) / 2, along * 0.62];
  panel(jib, [[0, tack[1], 0], belly, jibHead], sailcloth);
  panel(jib, [[0, tack[1], 0], clew, belly], sailcloth);
  return {
    body: m,
    wheel: new MeshData(),
    wheels: [],
    lamps: navLights(spec, shape, rise, [0, rig.top + 0.05, rig.mast]),
    sails: { main: { mesh: main, pivot: [0, 0, rig.mast] }, jib: { mesh: jib, pivot: [0, 0, tack[2]] } },
    seat: [0.55, deckAt(2.5) + 0.06, 2.5],
  };
}

/**
 * The flybridge cruiser: a white hull on a charcoal bottom with two long window slots in each
 * side, a saloon behind a long raked windshield with dark windows all round, the flybridge on
 * its roof under a hardtop on raked legs carrying the radar dome and an antenna, a rail round
 * the foredeck, and a teak swim platform across the transom.
 */
function cruiser(spec: BoatSpec): VehicleModel {
  const m = new MeshData();
  const { rise } = hulls.yacht(spec);
  const windows = { bottom: 0x11191d, top: 0x313b43 };
  const shape = hull(m, spec, hulls.yacht(spec));
  const deck = spec.depth + 0.04;
  // The saloon: horizontal slices stacked up from the deck, its front raked back from the
  // foredeck to the roof, the dark window band low in it and the flybridge's deck thick above.
  const s1 = 3.0;
  const saloon = (h: number, w: number, bow: number): Vec3[] => [
    [-w, deck + h, bow],
    [w, deck + h, bow],
    [w, deck + h, s1],
    [-w, deck + h, s1],
  ];
  m.tube([saloon(0, 1.72, -3.4), saloon(0.1, 1.71, -3.25), saloon(0.64, 1.62, -2.3), saloon(1.12, 1.55, -1.6), saloon(1.29, 1.5, -1.35)], (segment, side) =>
    segment === 1 && side !== 2 ? windows : spec.paint,
    { y0: deck + 0.1, y1: deck + 0.64 },
  );
  m.box(0, deck + 0.5, s1 + 0.01, 2.6, 0.9, 0.03, windows);
  // Raked window frames follow the side and front of the saloon.
  for (const sign of [-1, 1]) {
    for (const z of [-1.4, 0.25, 1.8])
      m.cylinder([sign * 1.71, deck + 0.1, z], [sign * 1.62, deck + 0.64, z + 0.28], 0.055, 0.045, 4, spec.paint);
    m.cylinder([sign * 0.57, deck + 0.1, -3.25], [sign * 0.54, deck + 0.64, -2.3], 0.04, 0.04, 4, spec.paint);
    m.box(sign * 0.5, deck + 0.5, s1 + 0.035, 0.085, 0.94, 0.05, spec.paint);
  }
  // The hull's two long window slots each side, their ends raked.
  for (const side of [-1, 1])
    for (const [z0, z1] of [
      [-5.0, -3.6],
      [-3.2, -0.6],
    ]) {
      const at = (z: number, y: number): Vec3 => [side * (shape.side(z, y) + 0.04), y, z];
      panel(m, [at(z0 + 0.25, 1.28), at(z1, 1.28), at(z1 - 0.25, 1.56), at(z0, 1.56)], windows);
    }
  m.box(0, sheerAt(spec, shape, -4, rise) + 0.08, -4, 0.7, 0.08, 0.7, shade(spec.paint, -0.08));
  // The flybridge on the saloon's roof, aft of its middle: a helm console, seats and a rail.
  const fly = deck + 1.29;
  m.box(0, fly + 0.04, 1.35, 3.1, 0.08, 4.7, spec.paint);
  m.box(0.6, fly + 0.25, 0.3, 1.1, 0.42, 0.5, spec.paint, [1, 0.7]);
  panel(m, [[0.05, fly + 0.46, 0.06], [1.15, fly + 0.46, 0.06], [1.15, fly + 0.62, 0.16], [0.05, fly + 0.62, 0.16]], glass);
  m.cylinder([0.6, fly + 0.48, 0.55], [0.6, fly + 0.55, 0.62], 0.2, 0.2, 8, black);
  for (const x of [-0.7, 0.6]) {
    m.box(x, fly + 0.24, 0.95, 0.6, 0.32, 0.55, cushion);
    m.box(x, fly + 0.52, 1.2, 0.6, 0.3, 0.1, cushion);
  }
  m.box(0, fly + 0.25, 2.4, 2.6, 0.32, 0.6, cushion);
  for (const side of [-1, 1]) {
    const x = side * 1.45;
    m.cylinder([x, fly + 0.42, 0.2], [x, fly + 0.42, 3.2], 0.025, 0.025, 4, steel);
    for (const z of [0.2, 1.7, 3.2]) m.cylinder([x, fly + 0.08, z], [x, fly + 0.42, z], 0.021, 0.021, 4, steel);
  }
  // The hardtop on two raked legs, aft of the helm (the skipper's head stays clear of it), the
  // radar dome and an antenna on top.
  const roof = 4.0;
  m.box(0, roof, 2.45, 2.6, 0.12, 2.3, spec.paint, [0.92, 0.95]);
  for (const side of [-1, 1]) m.cylinder([side * 1.15, fly + 0.08, 3.6], [side * 1.0, roof - 0.05, 3.1], 0.1, 0.08, 5, spec.paint);
  m.box(0, roof + 0.1, 2.95, 0.3, 0.1, 0.3, 0xe0e0dd);
  m.blob(0, roof + 0.33, 2.95, 0.3, 0.2, 0.3, 0xeeeeec);
  m.cylinder([-0.3, roof + 0.05, 3.2], [-0.3, spec.height, 3.2], 0.025, 0.015, 4, steel);
  // The rail round the foredeck, inside the sheer, and the swim platform across the transom.
  for (const side of [-1, 1]) {
    const posts = [-6.4, -5.2, -4.0, -2.8, -1.6].map((z): Vec3 => [side * (shape.halfBeam(z) - 0.3), sheerAt(spec, shape, z, rise), z]);
    for (const p of posts) m.cylinder(p, [p[0], p[1] + 0.32, p[2]], 0.02, 0.02, 4, steel);
    for (let i = 1; i < posts.length; i++) m.cylinder([posts[i - 1][0], posts[i - 1][1] + 0.32, posts[i - 1][2]], [posts[i][0], posts[i][1] + 0.32, posts[i][2]], 0.02, 0.02, 4, steel);
  }
  m.box(0, spec.draft + 0.15, shape.stern + 0.45, 3.6, 0.12, 0.9, teak);
  return {
    body: m,
    wheel: new MeshData(),
    wheels: [],
    lamps: navLights(spec, shape, rise, [-0.3, spec.height + 0.04, 3.2]),
    seat: [0.6, fly + 0.4, 0.95],
  };
}

/** Fittings above the waterline. Append to the original hull draw so the
 * steering, sail pivots, seats and navigation lights are identical at both distances. */
function deckFittings(m: MeshData, spec: BoatSpec) {
  const shape = hullShape(spec);
  const { stern } = shape;
  const rail = (a: Vec3, b: Vec3, radius = 0.018) => m.cylinder(a, b, radius, radius, 4, steel);
  if (spec.style === 'jetski') {
    // Passenger grab loop and mirrored pods either side of the visor.
    for (const s of [-1, 1]) {
      rail([s * 0.17, 0.72, 0.65], [s * 0.24, 0.86, 0.89], 0.027);
      m.tube([section(-1.1, 0.773, 0.837, 0.047, 0.03), section(-0.95, 0.79, 0.866, 0.083, 0.061)]
        .map(ring => ring.map(([x, y, z]): Vec3 => [x + s * 0.301, y, z])), spec.trim);
      m.box(s * 0.301, 0.828, -0.948, 0.098, 0.049, 0.012, steel);
      // Non-skid strips along the running boards.
      for (const z of [-0.34, -0.13, 0.08, 0.29])
        m.box(s * 0.51, 0.553, z, 0.099, 0.02, 0.039, 0x42494c);
    }
    rail([-0.24, 0.86, 0.89], [0.24, 0.86, 0.89], 0.027);
  } else if (spec.style === 'sloop') {
    // A pulpit following the bow flare, with clearance around the forestay.
    for (const s of [-1, 1]) {
      const posts = [shape.bow + 0.44, -2.06, -1, 0.4, 1.62, stern - 0.28].map((z): Vec3 => {
        const x = s * (shape.halfBeam(z) - 0.115), y = sheerAt(spec, shape, z, 0.18);
        const crown: Vec3 = [x, y + 0.38, z];
        rail([x, y - 0.035, z], crown);
        return crown;
      });
      for (let i = 1; i < posts.length; i++) rail(posts[i-1], posts[i], 0.012);
      const [x, y, z] = posts[0];
      rail([x, y, z], [0, y + 0.043, shape.bow + 0.115]);
      for (const along of [-0.68, -0.22])
        m.box(s * 0.792, sheerAt(spec, shape, -0.45, 0.18) + 0.3, along, 0.041, 0.132, 0.05, spec.paint);
      // Two winches beside the cockpit.
      m.cylinder([s * 0.83, spec.depth, 1.26], [s * 0.83, spec.depth + 0.17, 1.26], 0.093, 0.065, 6, steel);
    }
  } else if (spec.style === 'yacht') {
    // Raked flybridge ladder reaches both decks. The slatted swim
    // platform terminates in two short boarding rails.
    for (const x of [1.275, 1.695])
      rail([x, spec.depth, 4.18], [x - 0.14, spec.depth + 1.38, 3.55], 0.022);
    for (let i = 1; i <= 5; i++) {
      const t = i / 6;
      m.box(1.485 - 0.14 * t, spec.depth + t * 1.38, 4.18 - t * 0.63, 0.408, 0.038, 0.17, 0x614735);
    }
    for (let k = -7; k <= 7; k++) m.box(k * 0.227, spec.draft + 0.212, stern + 0.45, 0.013, 0.01, 0.88, 0x724b33);
    for (const s of [-1, 1]) {
      const x = s * 1.46;
      rail([x, spec.depth + 0.007, stern - 0.2], [x, spec.depth + 0.24, stern - 0.2], 0.032);
      rail([x, spec.depth + 0.24, stern - 0.2], [x, spec.draft + 0.21, stern + 0.59], 0.032);
    }
  } else {
    // Split boarding pads leave the outboard free in the centre.
    const offshore = spec.style === 'speedboat';
    const y = spec.draft + (offshore ? 0.324 : 0.2);
    for (const s of [-1, 1]) {
      const x = s * 0.74;
      const pad = (z: number, w: number, h: number): Vec3[] =>
        section(stern + z, y - h, y, w, w).map(([u, v, a]) => [u + x, v, a]);
      m.tube([pad(-0.16, 0.334, 0.132), pad(0.25, 0.334, 0.09), pad(0.342, 0.257, 0.071)], spec.paint);
      m.box(x, y + 0.004, stern + 0.153, 0.52, 0.015, 0.267, offshore ? black : teak);
      for (const dx of [-0.11, 0.11])
        m.box(x + dx, y + 0.014, stern + 0.153, 0.017, 0.008, 0.258, steel);
      if (offshore) {
        for (const dx of [0.72, 0.95])
          m.cylinder([s * dx, spec.draft + 0.15, stern + 0.09], [s * dx, spec.draft + 0.15, stern + 0.108], 0.063, 0.061, 6, black);
      } else {
        const z = stern - 0.45;
        rail([s * 0.96, spec.depth - 0.055, z - 0.22], [s * 0.96, spec.depth + 0.1, z - 0.145]);
        rail([s * 0.96, spec.depth + 0.1, z - 0.145], [s * 0.96, spec.depth + 0.1, z + 0.145]);
        rail([s * 0.96, spec.depth + 0.1, z + 0.145], [s * 0.96, spec.depth - 0.055, z + 0.22]);
      }
    }
  }
}

export function boatModel(spec: BoatSpec, rich = false): VehicleModel {
  const model = buildBoat(spec);
  // Gelcoat shines like a car's paint (specs/50-vehicle-silhouettes.md#paint-and-glass).
  model.paint = spec.paint;
  if (!rich) return model;
  const close = closeBoat(spec);
  if (close) model.body = close;
  // The jet ski's detailed body has its own grab rail and mirrors.
  if (spec.style !== 'jetski') deckFittings(model.body, spec);
  return model;
}

function buildBoat(spec: BoatSpec): VehicleModel {
  switch (spec.style) {
    case 'runabout':
      return bowrider(spec);
    case 'speedboat':
      return speedboat(spec);
    case 'jetski':
      return jetski(spec);
    case 'sloop':
      return sloop(spec);
    case 'yacht':
      return cruiser(spec);
  }
}
