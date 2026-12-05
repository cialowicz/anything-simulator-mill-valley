import { section } from './sections';
// The watercraft ([watercraft](../../../specs/40-watercraft.md)): a bowrider with an outboard,
// a classic deep-V speedboat on a sterndrive, a jet ski, a sloop with a mainsail and jib that swing to the wind, and a flybridge cruiser.
// Model frame as the boats' physics: the origin on the hull's bottom below the center of
// gravity, the bow toward -z, and each hull drawn from the same `hullShape` the water holds up.
import { MeshData, shade, type Color, type Vec3 } from '../lowpoly';
import { hullShape, type BoatSpec } from '../../gameplay/vehicles';
import { glass } from './vehicles';
import type { VehicleModel } from './types';

const black = 0x1f2124,
  cushion = 0xe9e2d0,
  teak = 0xa77a4f,
  nonSkid = 0xd9d6cc,
  steel = 0xc8cdd1,
  sailcloth = 0xf5f3ec,
  antifouling = 0x283a5e;
const navRed = 0xff3a2a,
  navGreen = 0x2cff6a,
  navWhite = 0xfff6dc;

/** The deck's height along the hull: rising toward the bow. */
const sheerAt = (spec: BoatSpec, shape: ReturnType<typeof hullShape>, z: number, rise: number) => {
  const t = (z - shape.bow) / (shape.stern - shape.bow);
  return spec.depth + rise * (1 - t) ** 2;
};

/** Stations along the hull from bow to stern, closer together toward the bow, where it curves. */
function stations(shape: ReturnType<typeof hullShape>, count: number) {
  return Array.from({ length: count + 1 }, (_, i) => shape.bow + (shape.stern - shape.bow) * (i / count) ** 1.35);
}

interface HullOptions {
  /** How far the deck rises toward the bow, m. */
  rise: number;
  /** The bottom's V: how far the chines sit above the keel, per meter of half-beam. */
  dead: number;
  /** Colors of the bottom (below the waterline), the topsides, and the deck. */
  bottom: Color;
  topsides: Color;
  deck: Color;
  /** An open cockpit: its floor's height, and how thick the sides are. Closed (decked over) if unset. */
  open?: { floor: number; wall: number };
}

/**
 * The hull: cross-sections lofted from the bow to the transom. Below the waterline it's in
 * the bottom paint, above in the topsides', and the deck on top; an open boat's sides stand
 * up as walls round a cockpit floor.
 */
function hull(m: MeshData, spec: BoatSpec, o: HullOptions) {
  const shape = hullShape(spec);
  const waterline = spec.draft + 0.06;
  const ring = (z: number): Vec3[] => {
    const hb = Math.max(0.04, shape.halfBeam(z)),
      yb = shape.bottom(z);
    const top = sheerAt(spec, shape, z, o.rise);
    const chine = yb + o.dead * hb;
    const water = Math.min(top - 0.05, Math.max(chine + 0.02, waterline));
    const right: Vec3[] = [
      [0.85 * hb, chine, z],
      [hb, water, z],
      [0.97 * hb, top, z],
    ];
    const left = right.map(([x, y]): Vec3 => [-x, y, z]).reverse();
    if (!o.open) return [[0, yb, z], ...right, [0, top + 0.04, z], ...left];
    const w = Math.min(o.open.wall, hb * 0.5);
    const floor = Math.max(chine + 0.03, Math.min(o.open.floor, top - 0.1));
    return [[0, yb, z], ...right, [0.97 * hb - w, top, z], [0.97 * hb - w, floor, z], [-(0.97 * hb - w), floor, z], [-(0.97 * hb - w), top, z], ...left];
  };
  const rings = stations(shape, 9).map(ring);
  const n = rings[0].length;
  // Sides, counted from the keel round the right side: the bottom, the boot top, the topsides,
  // then the deck (or the cockpit's walls and floor), and back down the left.
  const paint = (_segment: number, side: number) => {
    const mirrored = Math.min(side, n - 1 - side);
    if (mirrored === 0) return o.bottom;
    // A sporty boat's lower hull in its trim color; a cruising boat's a shade of its topsides.
    if (mirrored === 1) return spec.style === 'speedboat' ? o.topsides : spec.style === 'runabout' || spec.style === 'jetski' ? spec.trim : shade(o.topsides, -0.06);
    if (mirrored === 2) return o.topsides;
    return o.deck;
  };
  m.tube(rings, paint, { caps: !o.open });
  if (o.open) {
    // Close the narrow stem between the sides of the open hull.
    const bow = rings[0];
    m.polygon([bow[10], bow[9], bow[8], bow[3], bow[2], bow[1], bow[0]], o.topsides);
    // The transom: the solid part below the cockpit floor, and the two walls above it.
    const r = rings[rings.length - 1];
    m.polygon([r[0], r[1], r[2], r[5], r[6], r[9], r[10]], o.topsides);
    m.polygon([r[2], r[3], r[4], r[5]], o.topsides);
    m.polygon([r[6], r[7], r[8], r[9]], o.topsides);
    // A rub rail round the gunwale.
    for (let i = 1; i < rings.length; i++)
      for (const k of [3, 8]) {
        const a = rings[i - 1][k],
          b = rings[i][k];
        m.cylinder([a[0], a[1] + 0.02, a[2]], [b[0], b[1] + 0.02, b[2]], 0.035, 0.035, 4, o.bottom === antifouling ? steel : shade(o.topsides, -0.1));
      }
  }
  return shape;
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
function navLights(spec: BoatSpec, shape: ReturnType<typeof hullShape>, rise: number, mast?: Vec3) {
  const lamps = new MeshData();
  const z = shape.bow + spec.length * 0.12;
  const hb = shape.halfBeam(z);
  const y = sheerAt(spec, shape, z, rise) + 0.05;
  lamps.box(-hb - 0.01, y, z, 0.05, 0.06, 0.1, navRed);
  lamps.box(hb + 0.01, y, z, 0.05, 0.06, 0.1, navGreen);
  lamps.box(0, spec.depth + 0.12, shape.stern + 0.01, 0.1, 0.06, 0.04, navWhite);
  if (mast) lamps.box(mast[0], mast[1], mast[2], 0.08, 0.08, 0.08, navWhite);
  return lamps;
}

function bowrider(spec: BoatSpec): VehicleModel {
  const m = new MeshData();
  const floor = 0.45;
  const shape = hull(m, spec, { rise: 0.12, dead: 0.26, bottom: spec.trim, topsides: spec.paint, deck: 0x9aa3a8, open: { floor, wall: 0.09 } });
  const hb = (z: number) => shape.halfBeam(z) * 0.97 - 0.09;
  // The split windshield and its two consoles: the helm on the right with the wheel and a
  // throttle, the passenger's on the left.
  const wz = -0.35;
  for (const side of [-1, 1]) {
    const inner = 0.16 * side,
      outer = (hb(wz) - 0.02) * side;
    const lo = spec.depth + 0.02,
      hi = spec.height;
    panel(m, [[inner, lo, wz], [outer, lo, wz], [outer * 0.94, hi, wz + 0.35], [inner, hi, wz + 0.3]], glass);
    m.box(side * 0.58, floor + 0.3, wz + 0.2, 0.62, 0.6, 0.5, shade(spec.paint, -0.05), [1, 0.85]);
  }
  // The wheel, tilted back toward the skipper, and the throttle lever beside it.
  m.cylinder([0.55, 1.0, -0.02], [0.55, 1.08, 0.05], 0.18, 0.18, 8, black);
  m.cylinder([0.8, 0.95, 0.0], [0.8, 1.15, 0.08], 0.025, 0.02, 4, steel);
  // Seats: two at the consoles, a bench across the stern, and cushions round the open bow.
  for (const side of [-1, 1]) {
    m.box(side * 0.55, floor + 0.17, 0.6, 0.5, 0.34, 0.46, cushion);
    m.box(side * 0.55, floor + 0.55, 0.86, 0.5, 0.42, 0.1, cushion);
  }
  const back = shape.stern - 0.45;
  m.box(0, floor + 0.17, back, hb(back) * 2 - 0.05, 0.34, 0.55, cushion);
  m.box(0, floor + 0.5, back + 0.3, hb(back) * 2 - 0.05, 0.36, 0.1, cushion);
  for (const z of [-1.95, -1.4])
    for (const side of [-1, 1]) m.box(side * (hb(z) - 0.2), floor + 0.17, z, 0.36, 0.34, 0.5, cushion);
  // The outboard: its cowling on the transom, the leg down into the water, the cavitation
  // plate and the propeller's hub.
  const tz = shape.stern + 0.32;
  m.box(0, spec.depth + 0.05, tz, 0.48, 0.6, 0.62, black, [0.9, 0.85]);
  m.box(0, spec.depth + 0.38, tz, 0.4, 0.08, 0.5, spec.trim, [0.8, 0.8]);
  m.box(0, (spec.depth - 0.25 - spec.keel) / 2, tz + 0.05, 0.12, spec.depth - 0.25 + spec.keel, 0.3, 0x2a2c2f);
  m.box(0, 0.05, tz, 0.36, 0.03, 0.45, 0x2a2c2f);
  m.cylinder([0, -spec.keel + 0.12, tz - 0.12], [0, -spec.keel + 0.12, tz + 0.25], 0.07, 0.05, 6, steel);
  return {
    body: m,
    wheel: new MeshData(),
    wheels: [],
    lamps: navLights(spec, shape, 0.12),
    seat: [0.55, floor + 0.36, 0.6],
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
  const floor = 0.5,
    rise = 0.12;
  const white = spec.trim;
  const shape = hull(m, spec, { rise, dead: 0.3, bottom: white, topsides: spec.paint, deck: 0xe6e1d5, open: { floor, wall: 0.1 } });
  const hb = (z: number) => shape.halfBeam(z) * 0.97 - 0.1;
  const deckAt = (z: number) => sheerAt(spec, shape, z, rise);
  // The cockpit: the skipper's seat under the eye, the windshield ahead of it.
  const [ex, , ez] = spec.eye;
  const wz = ez - 0.85;
  // The long foredeck from the bow back to the windshield, a white stripe down its middle, and
  // a white band along each side above the waterline.
  deckLid(m, spec, shape, rise, shape.bow, wz, 0.1, spec.paint);
  const s0 = shape.bow + 1.2;
  for (let k = 0; k < 8; k++) {
    const z0 = s0 + ((wz - 0.3 - s0) * k) / 8,
      z1 = s0 + ((wz - 0.3 - s0) * (k + 1)) / 8;
    const y = (z: number) => deckAt(z) + 0.01 + 0.1 * Math.min(1, shape.halfBeam(z) / (spec.width / 2));
    m.box(0, (y(z0) + y(z1)) / 2 + 0.005, (z0 + z1) / 2, 0.3, 0.02, z1 - z0, white);
  }
  const zs = stations(shape, 9);
  for (let i = 1; i < zs.length; i++)
    for (const side of [-1, 1]) {
      if (shape.halfBeam(zs[i - 1]) < 0.35) continue;
      const y = spec.draft + 0.3;
      m.cylinder([side * (shape.halfBeam(zs[i - 1]) + 0.005), y, zs[i - 1]], [side * (shape.halfBeam(zs[i]) + 0.005), y, zs[i]], 0.05, 0.05, 4, white);
    }
  // The low wraparound windshield: a middle pane and a pane each side, swept back.
  const lo = deckAt(wz) + 0.06,
    hi = spec.height;
  const w0 = hb(wz) + 0.06;
  panel(m, [[-0.6, lo, wz - 0.15], [0.6, lo, wz - 0.15], [0.55, hi, wz + 0.12], [-0.55, hi, wz + 0.12]], glass);
  for (const side of [-1, 1])
    panel(m, side > 0 ? [[0.6, lo, wz - 0.15], [w0, lo, wz + 0.4], [w0 - 0.05, hi - 0.08, wz + 0.55], [0.55, hi, wz + 0.12]] : [[-w0, lo, wz + 0.4], [-0.6, lo, wz - 0.15], [-0.55, hi, wz + 0.12], [-(w0 - 0.05), hi - 0.08, wz + 0.55]], glass);
  // The dash under it, the wheel before the skipper on the right, and the two throttles.
  m.box(0, deckAt(wz) - 0.15, wz + 0.2, hb(wz) * 2, 0.34, 0.4, 0x2a2c30, [1, 0.8]);
  m.cylinder([ex, 1.18, wz + 0.42], [ex, 1.26, wz + 0.5], 0.18, 0.18, 8, black);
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
  // The two sterndrives under the transom, and a pair of chrome exhaust tips each side of it.
  const tz = shape.stern + 0.24;
  for (const side of [-1, 1]) {
    const x = side * 0.5;
    m.box(x, (0.3 - spec.keel) / 2, tz, 0.15, 0.3 + spec.keel, 0.38, 0x2a2c2f, [0.9, 0.8]);
    m.box(x, 0.08, tz + 0.03, 0.42, 0.03, 0.45, 0x2a2c2f);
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

function jetski(spec: BoatSpec): VehicleModel {
  const m = new MeshData();
  const shape = hull(m, spec, { rise: 0.12, dead: 0.31, bottom: spec.trim, topsides: spec.paint, deck: shade(spec.paint, -0.12) });
  // The hood over the engine at the front, and its windscreen-like nose.
  m.tube([section(-1.74, 0.78, 0.88, 0.14), section(-0.84, 0.73, 1.06, 0.44, 0.29), section(-0.41, 0.73, 0.91, 0.28, 0.19)], spec.paint);
  m.tube([section(-1.18, 0.96, 1, 0.14), section(-0.67, 1, 1.14, 0.26, 0.19)], black);
  // The long saddle, astride, in two tones.
  m.box(0, spec.depth + 0.07, 0.35, 0.46, 0.2, 1.3, black, [0.92, 0.95]);
  m.box(0, spec.depth + 0.17, 0.35, 0.36, 0.06, 1.2, 0x3a3d42);
  // The handlebars on a column, and the jet nozzle out the back.
  const bars = 1.12;
  m.cylinder([0, spec.depth + 0.25, -0.55], [0, bars - 0.03, -0.42], 0.05, 0.04, 5, black);
  m.cylinder([-0.36, bars, -0.4], [0.36, bars, -0.4], 0.025, 0.025, 5, black);
  for (const side of [-1, 1]) m.cylinder([side * 0.36, bars, -0.4], [side * 0.44, bars, -0.4], 0.04, 0.04, 6, 0x4a4d52);
  m.cylinder([0, 0.12, shape.stern - 0.1], [0, 0.12, shape.stern + 0.15], 0.09, 0.07, 6, 0x2a2c2f);
  // A stripe down each side.
  for (const side of [-1, 1]) m.box(side * (shape.halfBeam(0.2) + 0.005), spec.depth - 0.12, 0.2, 0.01, 0.08, 1.8, spec.trim);
  return {
    body: m,
    wheel: new MeshData(),
    wheels: [],
    lamps: navLights(spec, shape, 0.12),
    seat: [0, spec.depth + 0.2, 0.15],
  };
}

function sloop(spec: BoatSpec): VehicleModel {
  const m = new MeshData();
  const rise = 0.18;
  const shape = hull(m, spec, { rise, dead: 0.21, bottom: antifouling, topsides: spec.paint, deck: nonSkid });
  const rig = spec.sail!;
  const deckAt = (z: number) => sheerAt(spec, shape, z, rise) + 0.04;
  // The cabin trunk, its ports, and the companionway into it.
  const cz = -0.45;
  m.box(0, deckAt(cz) + 0.22, cz, 1.7, 0.44, 2.2, spec.paint, [0.85, 0.9]);
  for (const side of [-1, 1]) m.box(side * 0.79, deckAt(cz) + 0.26, cz, 0.02, 0.12, 1.3, 0x22313b);
  m.box(0, deckAt(cz) + 0.45, cz - 0.4, 0.9, 0.04, 0.9, shade(spec.paint, -0.06));
  // The cockpit well, with benches either side, and the tiller.
  const ck0 = 0.9,
    ck1 = shape.stern - 0.35;
  m.box(0, deckAt(ck0) + 0.006, (ck0 + ck1) / 2, 1.2, 0.012, ck1 - ck0, 0x8c8a82);
  for (const side of [-1, 1]) m.box(side * 0.55, deckAt(ck0) + 0.03, (ck0 + ck1) / 2, 0.36, 0.06, ck1 - ck0, teak);
  const rz = shape.stern - 0.45;
  m.cylinder([0, deckAt(rz) + 0.1, rz], [0, deckAt(rz) + 0.3, rz - 1.0], 0.03, 0.025, 5, teak);
  // The keel fin with its bulb, and the rudder under the stern.
  m.box(0, -spec.keel / 2 + 0.05, -0.15, 0.14, spec.keel + 0.1, 1.15, antifouling, [1, 0.75]);
  m.blob(0, -spec.keel + 0.08, -0.1, 0.16, 0.12, 0.6, 0x3a3f45);
  m.box(0, -0.25, rz, 0.06, 0.75, 0.4, antifouling, [1, 0.8]);
  // The mast, the forestay to the bow and the backstay to the stern, and the spreaders.
  const mastFoot: Vec3 = [0, deckAt(rig.mast), rig.mast];
  m.cylinder(mastFoot, [0, rig.top, rig.mast], 0.075, 0.055, 6, 0xd7dade);
  const tack: Vec3 = [0, deckAt(shape.bow + 0.2) + 0.05, shape.bow + 0.2];
  m.cylinder(tack, [0, rig.top - 0.6, rig.mast], 0.012, 0.012, 4, 0x9aa0a6);
  m.cylinder([0, deckAt(shape.stern) + 0.05, shape.stern - 0.05], [0, rig.top - 0.1, rig.mast + 0.03], 0.012, 0.012, 4, 0x9aa0a6);
  m.box(0, rig.top * 0.55, rig.mast, 1.5, 0.04, 0.05, 0xd7dade);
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

function cruiser(spec: BoatSpec): VehicleModel {
  const m = new MeshData();
  const rise = 0.35;
  const shape = hull(m, spec, { rise, dead: 0.18, bottom: antifouling, topsides: spec.paint, deck: nonSkid });
  const deck = spec.depth + 0.04;
  // The saloon: a long cabin with dark windows all round and a raked windshield.
  const s0 = -2.9,
    s1 = 3.3;
  // Window band in the shell itself, with a swept-back front face.
  const saloon = (h: number, w: number, bow: number): Vec3[] => [
    [-w, deck + h, bow],
    [w, deck + h, bow],
    [w, deck + h, s1],
    [-w, deck + h, s1],
  ];
  m.tube([saloon(0, 1.7, s0 - 0.48), saloon(0.34, 1.68, s0 - 0.32), saloon(0.92, 1.56, s0 + 0.42), saloon(1.1, 1.56, s0 + 0.5)], (segment, side) =>
    segment === 1 && side !== 2 ? glass : spec.paint,
  );
  m.box(0, deck + 0.65, s1 + 0.01, 2.6, 0.7, 0.03, spec.trim);
  // A hull window band and a foredeck hatch.
  for (const side of [-1, 1]) m.box(side * (shape.halfBeam(-1) + 0.01), spec.depth - 0.45, -1.0, 0.02, 0.2, 2.4, spec.trim);
  m.box(0, sheerAt(spec, shape, -4, rise) + 0.08, -4, 0.7, 0.08, 0.7, shade(spec.paint, -0.08));
  // The flybridge on the saloon's roof: its deck, a helm console, seats and a rail, and the
  // radar arch over the back of it.
  const fly = deck + 1.1;
  m.box(0, fly + 0.05, 0.7, 3.2, 0.1, 4.6, spec.paint);
  m.box(0.6, fly + 0.45, -0.3, 1.1, 0.7, 0.55, spec.paint, [1, 0.7]);
  panel(m, [[0.05, fly + 0.8, -0.58], [1.15, fly + 0.8, -0.58], [1.15, fly + 1.1, -0.45], [0.05, fly + 1.1, -0.45]], glass);
  m.cylinder([0.6, fly + 0.85, -0.05], [0.6, fly + 0.92, 0.02], 0.2, 0.2, 8, black);
  for (const x of [-0.7, 0.6]) {
    m.box(x, fly + 0.28, 0.95, 0.6, 0.36, 0.55, cushion);
    m.box(x, fly + 0.66, 1.2, 0.6, 0.45, 0.1, cushion);
  }
  m.box(0, fly + 0.25, 2.3, 2.6, 0.32, 0.6, cushion);
  for (const side of [-1, 1]) m.cylinder([side * 1.55, fly + 0.85, -1.5], [side * 1.55, fly + 0.85, 2.9], 0.025, 0.025, 4, steel);
  for (const side of [-1, 1]) m.cylinder([side * 1.45, fly + 0.1, 2.75], [side * 1.0, spec.height - 0.15, 2.45], 0.09, 0.07, 5, spec.paint);
  m.box(0, spec.height - 0.08, 2.45, 2.2, 0.16, 0.4, spec.paint);
  m.box(0, spec.height + 0.02, 2.2, 0.8, 0.06, 0.25, 0xe8e8e6);
  // The bow rail, the swim platform across the transom, and a dark boot stripe.
  for (const side of [-1, 1]) {
    const posts = [-5.6, -4.6, -3.6, -2.6].map((z): Vec3 => [side * (shape.halfBeam(z) - 0.1), sheerAt(spec, shape, z, rise), z]);
    for (const p of posts) m.cylinder(p, [p[0], p[1] + 0.6, p[2]], 0.02, 0.02, 4, steel);
    for (let i = 1; i < posts.length; i++) m.cylinder([posts[i - 1][0], posts[i - 1][1] + 0.6, posts[i - 1][2]], [posts[i][0], posts[i][1] + 0.6, posts[i][2]], 0.02, 0.02, 4, steel);
  }
  m.box(0, spec.draft + 0.15, shape.stern + 0.45, 3.6, 0.12, 0.9, teak);
  return {
    body: m,
    wheel: new MeshData(),
    wheels: [],
    lamps: navLights(spec, shape, rise, [0, spec.height + 0.1, 2.45]),
    seat: [0.6, fly + 0.47, 0.95],
  };
}

/** Any boat. */
export function boatModel(spec: BoatSpec): VehicleModel {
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
