// Code-built, low-poly cars and planes. Every model is fitted to the numbers in
// src/gameplay/vehicles.ts, so the visible body always matches the simulated one.
import { isLivery, parkLivery } from './liveries';
import type { Pane } from '../../gameplay/damage';
import type { BikeStyle, CarSpec, CarStyle, PlaneSpec, VehicleSpec } from '../../gameplay/vehicles';
import { bikeModel } from './bikes';
import { frontOf, headTailHalos, headlightPool } from './headlight-pool';
import { busModel, fireEngineModel, humveeModel, plowTruckModel, tankModel } from './armor';
import { webCarModel } from './webcar';
import { snowmobileModel } from './snowmobile';
import { apacheModel } from './apache';
import { hangGliderModel } from './glider';
import { gyroModel } from './gyro';
import { sleighModel } from './sleigh';
import { boatModel } from './boats';
import { lampHalo } from '../building-mesh';

const { head: headHalo, tail: tailHalo } = headTailHalos;
import {
  MeshData,
  insetPolygon,
  orientToward,
  shade,
  turn,
  type Color,
  type Paint,
  type Vec3,
} from '../lowpoly';
import type { VehicleModel, WheelMount } from './types';
import { navLights, type NavColor, type NavLight } from '../../gameplay/nav-lights';

/** Dark teal-blue glass, lighter toward the top where it catches the sky. */
export const glass: Paint = { bottom: 0x1b3443, top: 0x5f97a8 };
const rubber = 0x2b2d30;
const steel = 0xc8cdd1;
const interior = 0x3e3b38;
const underbody = 0x2a2b2d;
const lamp = 0xfff3cf;
const brake = 0xd43a2e;
const amber = 0xf3a537;
const charcoal = 0x303336;
const gauge = 0xe8e2c9;

type ZY = [number, number];

/** Piecewise-linear lookup of y along a [z, y] polyline. */
function interp(points: ZY[], z: number) {
  if (z <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [z1, y1] = points[i];
    if (z <= z1) {
      const [z0, y0] = points[i - 1];
      return z1 === z0 ? y1 : y0 + ((y1 - y0) * (z - z0)) / (z1 - z0);
    }
  }
  return points[points.length - 1][1];
}

/** Keeps the part of a [z, y] polygon with a <= z <= b (Sutherland–Hodgman). */
function clipZ(points: ZY[], a: number, b: number): ZY[] {
  const clip = (pts: ZY[], inside: (p: ZY) => boolean, edge: number) => {
    const out: ZY[] = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i],
        q = pts[(i + 1) % pts.length];
      if (inside(p)) out.push(p);
      if (inside(p) !== inside(q)) {
        const t = (edge - p[0]) / (q[0] - p[0]);
        out.push([edge, p[1] + (q[1] - p[1]) * t]);
      }
    }
    return out;
  };
  return clip(
    clip(points, (p) => p[0] >= a, a),
    (p) => p[0] <= b,
    b,
  );
}

/**
 * A small tire with a beveled tread, a painted rim and a hub nut on both faces. With `spokes`,
 * the rim is an alloy one (specs/07-low-poly-look.md): a dark dish under a bright lip and that
 * many spokes, standing a few millimeters proud of it.
 */
export function wheelMesh(radius: number, width: number, rim: Color, tire: Color = rubber, spokes = 0) {
  const m = new MeshData();
  const w = width / 2;
  // 16 sides, with a vertex straight down so the tire sits on the ground at one radius.
  const sides = 16;
  const ring = (x: number, r: number): Vec3[] =>
    Array.from({ length: sides }, (_, i) => {
      const a = (Math.PI * 2 * i) / sides;
      return [x, Math.sin(a) * r, Math.cos(a) * r];
    });
  m.tube(
    [ring(-w, radius * 0.84), ring(-w * 0.55, radius), ring(w * 0.55, radius), ring(w, radius * 0.84)],
    tire,
  );
  m.cylinder([-w - 0.006, 0, 0], [w + 0.006, 0, 0], radius * 0.56, radius * 0.56, 12, spokes ? shade(rim, -0.4) : rim);
  if (spokes)
    for (const sx of [-1, 1]) {
      const x = sx * (w + 0.012);
      const at = (a: number, r: number, across = 0): Vec3 => [x, (Math.sin(a) * r + Math.cos(a) * across) * radius, (Math.cos(a) * r - Math.sin(a) * across) * radius];
      const out: Vec3 = [sx * 10, 0, 0];
      // The lip: a ring from half the radius out over the dish's edge.
      for (let i = 0; i < 16; i++) {
        const a0 = (Math.PI * 2 * i) / 16,
          a1 = (Math.PI * 2 * (i + 1)) / 16;
        m.paintedPolygon(orientToward([at(a0, 0.5), at(a1, 0.5), at(a1, 0.58), at(a0, 0.58)], out), rim, -radius, radius);
      }
      // Spokes from the hub to the lip, tapering, between the tread's straight-down facet.
      for (let k = 0; k < spokes; k++) {
        const a = ((k + 0.5) * Math.PI * 2) / spokes;
        m.paintedPolygon(orientToward([at(a, 0.18, -0.06), at(a, 0.5, -0.04), at(a, 0.5, 0.04), at(a, 0.18, 0.06)], out), rim, -radius, radius);
      }
    }
  m.cylinder([-w - 0.02, 0, 0], [w + 0.02, 0, 0], radius * 0.17, radius * 0.17, 8, shade(rim, -0.3));
  return m;
}

/**
 * The highest up-facing surface of `shell` straight above (x, z), or null when nothing of
 * it covers that spot.
 */
export function ceilingAbove(shell: MeshData, x: number, z: number): number | null {
  const p = shell.positions,
    n = shell.normals;
  let top: number | null = null;
  for (let i = 0; i < p.length; i += 9) {
    if (n[i + 1] <= 0.05) continue;
    const ax = p[i],
      az = p[i + 2],
      bx = p[i + 3],
      bz = p[i + 5],
      cx = p[i + 6],
      cz = p[i + 8];
    const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(det) < 1e-12) continue;
    const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det,
      v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det,
      w = 1 - u - v;
    if (u < -1e-9 || v < -1e-9 || w < -1e-9) continue;
    const y = u * p[i + 1] + v * p[i + 4] + w * p[i + 7];
    if (top === null || y > top) top = y;
  }
  return top;
}

/**
 * How far a wheel centered at `center` may rise above it, steered either way up to `steer`,
 * before its tread pokes up through the top of the closed `shell` (a fender or hood). Rising
 * into the shell is fine: the tire tucks up into the wheel well, hidden behind the skin. Tread
 * points beside the body (a steered tire's corners) are in the open, so they don't count.
 */
export function wheelRoom(shell: MeshData, center: Vec3, radius: number, width: number, steer: number, margin = 0.015) {
  const w = width / 2;
  // The tread's cross-section, as `wheelMesh` builds it.
  const profile: [number, number][] = [
    [-w, radius * 0.84],
    [-w * 0.55, radius],
    [w * 0.55, radius],
    [w, radius * 0.84],
  ];
  let room = Infinity;
  for (const yaw of steer ? [-steer, -steer / 2, 0, steer / 2, steer] : [0])
    for (const [dx, r] of profile)
      for (let k = -12; k <= 12; k++) {
        // Around the upper half of the tire, front to back.
        const a = (k / 12) * (Math.PI / 2);
        const dz = Math.sin(a) * r,
          y = center[1] + Math.cos(a) * r;
        const x = center[0] + dx * Math.cos(yaw) + dz * Math.sin(yaw),
          z = center[2] - dx * Math.sin(yaw) + dz * Math.cos(yaw);
        const top = ceilingAbove(shell, x, z);
        if (top !== null) room = Math.min(room, top - margin - y);
      }
  return Math.max(0, room);
}

// ---------------------------------------------------------------------------------------------
// Cars
// ---------------------------------------------------------------------------------------------

interface Frame {
  L: number;
  W: number;
  H: number;
  clr: number;
  r: number;
  zF: number;
  zR: number;
  fa: number;
  ra: number;
  eye: Vec3;
}

export interface CarShape {
  /** Front and rear faces of the painted body (bumpers stick out to the spec length). */
  front: number;
  back: number;
  /** Hood and deck line [z, y] from front to back. */
  top: ZY[];
  /** Greenhouse profile from the windshield base, over the roof, down to the rear base. */
  cabin: ZY[];
  /** Which cabin edges (point i to i + 1) are glass. */
  glassEdges: boolean[];
  /** z positions of the pillars between side windows. */
  pillars: number[];
  /** Where the side glass ends, ahead of the rear window, when a wide C-pillar closes it. */
  sideGlassEnd?: number;
  /** A pickup's bed rails, how high they stand (the profile behind the cab is the bed's floor). */
  bedRail?: number;
  /** How far the side glass leans in from upright, degrees (tumblehome). */
  lean: number;
  /** How far the roof's middle stands above its edges, m (0.045 unless set). */
  crown?: number;
  /** How far back the windshield's top corners sit behind its middle, and the rear window's forward, m (0.06). */
  wrap?: number;
  /** Beltline half-width as a fraction of the body's (0.86 unless set): how far in the glass sits. */
  shoulder?: number;
  /** Width of the nose and tail faces as a fraction of the full width. */
  ends: number;
  /**
   * How the nose and tail round off in plan: [how far in the face's edge is from the side, how
   * far back the rounding runs], m. Unless set, 3 cm further in than `ends` puts it, over 30 cm.
   */
  nose?: [number, number];
  tail?: [number, number];
  lights: 'round' | 'square' | 'slim';
  bumper: Color;
  rim: Color;
  /** Body color below the rocker crease; defaults to a darker shade of the paint. */
  rocker?: Color;
  /** How much darker than the paint the rocker is, without a fixed rocker color (-0.32). */
  rockerShade?: number;
  /** Greenhouse panels (pillars, roof) if not the body paint: soft tops, two-tone roofs. */
  cabinPaint?: Color;
  roofPaint?: Color;
}

const shapes: Record<Exclude<CarStyle, BikeStyle | 'humvee' | 'tank' | 'webcar' | 'fireEngine' | 'bus' | 'schoolBus' | 'snowmobile' | 'plow'>, (f: Frame) => CarShape> = {
  // The Fiat 126p, measured off a side drawing and front and rear photos: a short nose sloping
  // from a high cowl to square headlights at its corners, no grille, a long flat roof, and one
  // 45° slope from the roof's back edge down through the rear window and the louvered engine
  // lid to a short rear face. A wide C-pillar closes the side glass well ahead of it.
  maluch: (f) => ({
    front: f.zF + 0.06,
    back: f.zR - 0.06,
    top: [
      [f.zF + 0.06, 0.72],
      [f.zF + 0.11, 0.78],
      [f.zF + 0.22, 0.83],
      [-0.84, 0.9],
      [1.16, 0.9],
      [1.25, 0.81],
      [1.31, 0.72],
      [f.zR - 0.06, 0.68],
    ],
    cabin: [
      [-0.84, 0.9],
      [-0.45, 1.29],
      [-0.36, 1.33],
      [0.68, 1.33],
      [0.77, 1.29],
      [1.06, 1.0],
      [1.16, 0.9],
    ],
    glassEdges: [true, false, false, false, true, false],
    pillars: [0.21],
    sideGlassEnd: 0.84,
    shoulder: 0.8,
    lean: 9,
    crown: 0.04,
    wrap: 0.05,
    ends: 0.88,
    // Its lamps sit right out at the nose's corners, which barely round.
    nose: [(f.W / 2) * 0.12, 0.12],
    tail: [(f.W / 2) * 0.12, 0.12],
    rockerShade: -0.16,
    lights: 'square',
    bumper: steel,
    rim: 0xd4d8db,
  }),
  // The 1996 Dodge Neon, fitted to the reference: cab-forward, a long raked windshield over a short
  // sloping hood, an arched roof and a short, high tail.
  compact: (f) => ({
    front: f.zF + 0.06,
    back: f.zR - 0.06,
    top: [
      [f.zF + 0.06, 0.745],
      [-1.476, 0.812],
      [-1.127, 0.931],
      [-0.65, 1.013],
      [1.17, 1.013],
      [1.49, 1.09],
      [f.zR - 0.06, 1.02],
    ],
    cabin: [
      [-0.65, 1.013],
      [-0.12, 1.363],
      [0.23, 1.45],
      [0.73, 1.445],
      [1.06, 1.34],
      [1.49, 1.09],
    ],
    glassEdges: [true, false, false, true, true],
    pillars: [0.382],
    sideGlassEnd: 1.17,
    lean: 14,
    ends: 0.9,
    lights: 'round',
    bumper: charcoal,
    rim: 0xd9dcdf,
  }),
  // The VW Golf GTI (Mk2), fitted to the reference: a short square nose, a flat hood, upright glass, a long flat
  // roof, a steep hatch and a wide C-pillar.
  hatchback: (f) => ({
    front: f.zF + 0.06,
    back: f.zR - 0.06,
    top: [
      [f.zF + 0.06, 0.761],
      [-1.718, 0.823],
      [-1.262, 0.9],
      [-0.601, 0.99],
      [2.195, 0.99],
      [f.zR - 0.06, 0.99],
    ],
    cabin: [
      [-0.601, 0.99],
      [-0.067, 1.402],
      [0.047, 1.425],
      [1.614, 1.44],
      [2.195, 0.99],
    ],
    glassEdges: [true, false, false, true],
    pillars: [0.667],
    sideGlassEnd: 1.574,
    lean: 8,
    crown: 0.035,
    ends: 0.94,
    lights: 'round',
    bumper: charcoal,
    rim: 0xbfc4c8,
  }),
  // The Ford Crown Victoria Police Interceptor, fitted to the reference: a long hood, a formal roof, a long
  // flat trunk, in black and white with a white roof.
  police: (f) => ({
    front: f.zF + 0.06,
    back: f.zR - 0.06,
    top: [
      [f.zF + 0.06, 0.841],
      [-1.906, 0.861],
      [-1.16, 0.958],
      [-0.533, 1.037],
      [1.453, 1.037],
      [1.877, 1.105],
      [2.575, 1.072],
      [f.zR - 0.06, 1.008],
    ],
    cabin: [
      [-0.533, 1.037],
      [0.114, 1.428],
      [0.211, 1.455],
      [1.273, 1.46],
      [1.42, 1.443],
      [1.677, 1.267],
      [1.877, 1.105],
    ],
    glassEdges: [true, false, false, false, true, true],
    pillars: [0.59, 1.198],
    sideGlassEnd: 1.453,
    lean: 10,
    crown: 0.04,
    ends: 0.92,
    lights: 'square',
    bumper: charcoal,
    rim: 0xc9ced2,
    roofPaint: 0xf3f1ea,
    cabinPaint: 0xf3f1ea,
  }),
  // The BMW 3 Series (F30), fitted to the reference: a long hood, the cabin set back behind it, and a short
  // deck standing above the window line.
  sedan: (f) => ({
    front: f.zF + 0.06,
    back: f.zR - 0.06,
    top: [
      [f.zF + 0.06, 0.731],
      [-1.841, 0.801],
      [-1.16, 0.942],
      [-0.662, 1.014],
      [-0.48, 1.035],
      [1.53, 1.035],
      [2.01, 1.09],
      [2.17, 1.09],
      [2.602, 1.085],
      [f.zR - 0.06, 1.066],
    ],
    cabin: [
      [-0.48, 1.035],
      [0.172, 1.386],
      [0.48, 1.44],
      [1.21, 1.43],
      [1.57, 1.31],
      [2.01, 1.09],
    ],
    glassEdges: [true, false, false, true, true],
    pillars: [0.665],
    sideGlassEnd: 1.53,
    lean: 13,
    ends: 0.9,
    lights: 'slim',
    bumper: charcoal,
    rim: 0xc9ced2,
  }),
  // The 1999 Honda Civic Si Coupe, fitted to the reference: a short roof arc, fixed quarter window
  // and a distinct low deck.
  coupe: (f) => ({
    front: f.zF + 0.06,
    back: f.zR - 0.06,
    top: [
      [f.zF + 0.06, 0.624],
      [-2.007, 0.703],
      [-1.565, 0.815],
      [-1.073, 0.91],
      [-0.84, 0.91],
      [1.23, 0.91],
      [1.57, 0.98],
      [1.92, 0.98],
      [f.zR - 0.06, 0.974],
    ],
    cabin: [
      [-0.84, 0.91],
      [-0.245, 1.27],
      [0.024, 1.31],
      [0.74, 1.30],
      [1.08, 1.19],
      [1.57, 0.98],
    ],
    glassEdges: [true, false, false, true, true],
    pillars: [0.57],
    sideGlassEnd: 1.23,
    lean: 15,
    ends: 0.88,
    lights: 'slim',
    bumper: charcoal,
    rim: 0xdfe2e4,
  }),
  // The Porsche 718 Cayman GT4, fitted to the reference: a low nose, a small cabin, and the roof falling in
  // one long slope to a ducktail under the wing.
  sport: (f) => ({
    front: f.zF + 0.06,
    back: f.zR - 0.06,
    top: [
      [f.zF + 0.06, 0.517],
      [-1.941, 0.815],
      [-1.726, 0.832],
      [-0.822, 0.871],
      [1.538, 0.871],
      [f.zR - 0.06, 0.805],
    ],
    cabin: [
      [-0.822, 0.871],
      [-0.213, 1.194],
      [0.018, 1.21],
      [0.249, 1.178],
      [0.653, 1.062],
      [1.056, 0.93],
      [1.538, 0.871],
    ],
    glassEdges: [true, false, false, true, true, false],
    pillars: [0.452],
    sideGlassEnd: 0.809,
    lean: 17,
    ends: 0.86,
    lights: 'slim',
    bumper: charcoal,
    rim: 0x2f3236,
  }),
  // The Toyota Sienna, fitted to the reference: a short hood sloping on into a long raked windshield, a long
  // roof and a near-upright tailgate.
  minivan: (f) => ({
    front: f.zF + 0.06,
    back: f.zR - 0.06,
    top: [
      [f.zF + 0.06, 0.825],
      [-1.972, 0.979],
      [-1.524, 1.087],
      [-1.078, 1.225],
      [2.639, 1.225],
      [f.zR - 0.06, 1.071],
    ],
    cabin: [
      [-1.078, 1.225],
      [0.022, 1.688],
      [0.312, 1.748],
      [2.063, 1.76],
      [2.325, 1.712],
      [2.639, 1.225],
    ],
    glassEdges: [true, false, false, false, true],
    pillars: [0.206, 1.267],
    sideGlassEnd: 2.288,
    lean: 10,
    crown: 0.04,
    ends: 0.93,
    lights: 'square',
    bumper: 0x8d9196,
    rim: 0xc9ced2,
  }),
  // The Ford Explorer (2017), fitted to the reference: a tall blunt nose, a dark window band, a long roof and a
  // sloping hatch.
  suv: (f) => ({
    front: f.zF + 0.06,
    back: f.zR - 0.06,
    top: [
      [f.zF + 0.06, 1.075],
      [-2.167, 1.145],
      [-1.616, 1.204],
      [-0.94, 1.26],
      [2.477, 1.26],
      [f.zR - 0.06, 0.97],
    ],
    cabin: [
      [-0.94, 1.26],
      [-0.24, 1.701],
      [-0.074, 1.77],
      [1.99, 1.77],
      [2.13, 1.736],
      [2.477, 1.26],
    ],
    glassEdges: [true, false, false, false, true],
    pillars: [0.37, 1.48],
    sideGlassEnd: 2.15,
    lean: 9,
    cabinPaint: charcoal,
    crown: 0.03,
    ends: 0.95,
    lights: 'square',
    bumper: charcoal,
    rim: 0xa8adb2,
    rocker: charcoal,
  }),
  // The Mercedes-Benz W123 estate, fitted to the reference: an upright grille under a flat hood, upright
  // glass, a long flat roof and a raked tailgate.
  wagon: (f) => ({
    front: f.zF + 0.06,
    back: f.zR - 0.06,
    top: [
      [f.zF + 0.06, 0.853],
      [-2.044, 0.91],
      [-1.378, 0.929],
      [-0.621, 0.992],
      [2.411, 0.992],
      [f.zR - 0.06, 0.985],
    ],
    cabin: [
      [-0.621, 0.992],
      [-0.147, 1.414],
      [-0.09, 1.44],
      [1.919, 1.44],
      [2.095, 1.402],
      [2.411, 0.992],
    ],
    glassEdges: [true, false, false, false, true],
    pillars: [0.436, 1.33],
    sideGlassEnd: 2.2,
    lean: 7,
    crown: 0.03,
    ends: 0.93,
    lights: 'square',
    bumper: steel,
    rim: 0xd8dcdf,
  }),
  // Brooding Benevolent Billionaire's car: a long low nose, a bubble canopy set well back, and a high tail between fins.
  nightcar: (f) => ({
    front: f.zF + 0.04,
    back: f.zR - 0.04,
    top: [
      [f.zF + 0.04, 0.5],
      [f.zF + 0.6, 0.78],
      [-0.5, 0.84],
      [1.1, 0.88],
      [1.9, 0.95],
      [f.zR - 0.04, 0.98],
    ],
    cabin: [
      [-0.5, 0.84],
      [-0.05, 1.12],
      [0.2, 1.16],
      [0.75, 1.14],
      [1.1, 0.88],
    ],
    glassEdges: [true, true, true, true],
    pillars: [],
    shoulder: 0.68,
    lean: 35,
    ends: 0.8,
    lights: 'slim',
    bumper: 0x121316,
    rim: 0x2a2c30,
    rocker: 0x121316,
  }),
  // The Audi RS 6 Avant (C8), fitted to the reference: a long low hood, raked glass, a high window line, and
  // a long roof falling to a raked tailgate. Slim lights, dark wheels.
  rs6: (f) => ({
    front: f.zF + 0.06,
    back: f.zR - 0.06,
    top: [
      [f.zF + 0.06, 0.682],
      [-2.054, 0.796],
      [-1.315, 0.933],
      [-0.949, 0.974],
      [-0.652, 1.012],
      [2.578, 1.012],
      [f.zR - 0.06, 1.012],
    ],
    cabin: [
      [-0.652, 1.012],
      [0.125, 1.402],
      [0.439, 1.44],
      [1.807, 1.421],
      [2.144, 1.369],
      [2.578, 1.012],
    ],
    glassEdges: [true, false, false, false, true],
    pillars: [0.417, 1.228],
    sideGlassEnd: 2.105,
    lean: 13,
    ends: 0.9,
    lights: 'slim',
    bumper: charcoal,
    rim: 0x2b2e31,
    rocker: charcoal,
  }),
  // The Land Rover Defender 110, fitted to the reference: flat panels, upright glass, a flat roof, and the
  // spare wheel on its back door.
  offroad: (f) => ({
    front: f.zF + 0.08,
    back: f.zR - 0.3,
    top: [
      [f.zF + 0.08, 1.112],
      [-1.744, 1.163],
      [-1.242, 1.208],
      [-0.639, 1.215],
      [2.052, 1.215],
      [f.zR - 0.3, 0.837],
    ],
    cabin: [
      [-0.639, 1.215],
      [-0.425, 1.785],
      [-0.35, 1.83],
      [2.005, 1.86],
      [2.052, 1.215],
    ],
    glassEdges: [true, false, false, true],
    pillars: [0.202, 0.911],
    sideGlassEnd: 1.966,
    lean: 3,
    crown: 0.02,
    wrap: 0,
    ends: 0.97,
    lights: 'round',
    bumper: charcoal,
    rim: 0xe5e0cb,
    rocker: charcoal,
    roofPaint: 0xefe7cf,
  }),
  // The Toyota pickup (1985 SR5 Xtracab), fitted to the reference: a flat square hood, upright glass, a short
  // cab and a long bed whose rails stand at the window line. Behind the cab the profile is the bed's floor.
  pickup: (f) => ({
    front: f.zF + 0.06,
    back: f.zR - 0.06,
    top: [
      [f.zF + 0.06, 1.049],
      [-2.104, 1.163],
      [-0.706, 1.355],
      [0.929, 1.355],
      [0.994, 0.934],
      [f.zR - 0.06, 0.934],
    ],
    cabin: [
      [-0.706, 1.355],
      [-0.208, 1.83],
      [-0.052, 1.86],
      [0.831, 1.86],
      [0.929, 1.355],
    ],
    glassEdges: [true, false, false, true],
    pillars: [0.399],
    sideGlassEnd: 0.806,
    bedRail: 1.355,
    lean: 6,
    crown: 0.03,
    ends: 0.95,
    // The bed's walls stand square at the tail.
    tail: [0.06, 0.2],
    lights: 'square',
    bumper: charcoal,
    rim: 0xbfc5cb,
    rocker: charcoal,
  }),
};

function frameOf(spec: CarSpec): Frame {
  const fa = -spec.wheelbase / 2 - spec.cgBehind;
  const zF = fa - spec.frontOverhang;
  return {
    L: spec.length,
    W: spec.width,
    H: spec.height,
    clr: spec.clearance,
    r: spec.wheelRadius,
    zF,
    zR: zF + spec.length,
    fa,
    ra: spec.wheelbase / 2 - spec.cgBehind,
    eye: spec.eye,
  };
}

type ShapedStyle = keyof typeof shapes;

/** The car styles drawn from a profile shape (the rest have their own builders). */
export const shapeStyles: Readonly<Record<string, unknown>> = shapes;

/** A shaped car's profile, fitted to its spec (for tests). */
export function carShape(spec: CarSpec): CarShape {
  return shapes[spec.style as ShapedStyle](frameOf(spec));
}

/** Where a shaped car's windshield, dashboard and steering wheel are (for tests). */
export function cabinLayout(spec: CarSpec) {
  const f = frameOf(spec),
    s = carShape(spec);
  const { wheelZ, wheelY, ...dash } = dashLayout(f, s);
  return { windshield: [s.cabin[0], s.cabin[1]] as const, dash, wheelZ, wheelY };
}

/**
 * How a car's nose and tail round off in plan (specs/07-low-poly-look.md#cars): the body's
 * half-width at `d` meters back from the end's face, which is `inset` narrower than the side,
 * curving out to the full width over `length`.
 */
function rounded(halfWidth: number, [inset, length]: [number, number], d: number) {
  if (d >= length) return halfWidth;
  const c = Math.max(-1, Math.min(1, 1 - Math.max(0, d) / length));
  return halfWidth - inset + inset * Math.sqrt(1 - c * c);
}

/** A car's nose and tail roundings, kept clear of the wheel arches. */
function endRounding(f: Frame, s: CarShape) {
  const hw = f.W / 2;
  const R = f.r * 1.1;
  const [ni, nl] = s.nose ?? [hw * (1 - s.ends) + 0.03, 0.3];
  const [ti, tl] = s.tail ?? [hw * (1 - s.ends) + 0.03, 0.3];
  const nose: [number, number] = [ni, Math.max(0.05, Math.min(nl, f.fa - R - s.front - 0.02))];
  const tail: [number, number] = [ti, Math.max(0.05, Math.min(tl, s.back - f.ra - R - 0.02))];
  /** The body's half-width at `z`. */
  const half = (z: number) => Math.min(rounded(hw, nose, z - s.front), rounded(hw, tail, s.back - z));
  return { nose, tail, half };
}

/**
 * The painted lower body: stations along z with wheel arches cut into the underside, the nose
 * and tail rounded in plan, and the shoulder rounding over to the top above a crease.
 */
function lowerBody(m: MeshData, f: Frame, s: CarShape, style: CarStyle, paint: Color, floor: { half: number; from: number; to: number }) {
  const hw = f.W / 2;
  const R = f.r * 1.1;
  const archY = (z: number) => {
    let y = f.clr;
    for (const a of [f.fa, f.ra]) {
      const dz = z - a;
      if (Math.abs(dz) < R) y = Math.max(y, f.r + Math.sqrt(R * R - dz * dz));
    }
    return y;
  };
  const { nose, tail, half } = endRounding(f, s);
  const stations: { z: number; yb: number; order: number }[] = [];
  const at = (z: number) => {
    if (z >= s.front && z <= s.back && !stations.some((p) => Math.abs(p.z - z) < 1e-6)) stations.push({ z, yb: archY(z), order: 0.5 });
  };
  for (const [z] of s.top) at(z);
  // The corners: a station every 30° round each end's rounding.
  for (const k of [1, 2, 3]) {
    const c = Math.cos((k * Math.PI) / 6);
    at(s.front + nose[1] * (1 - c));
    at(s.back - tail[1] * (1 - c));
  }
  // The floor under the cabin, colored as its inside.
  at(floor.from);
  at(floor.to);
  for (const a of [f.fa, f.ra]) {
    if (a - R <= s.front || a + R >= s.back) continue;
    stations.push({ z: a - R, yb: f.clr, order: 0 }, { z: a - R, yb: f.r, order: 1 });
    // A corner every 22.5° round the arch, so it reads round.
    for (let k = -3; k <= 3; k++) {
      const t = (k * Math.PI) / 8;
      stations.push({ z: a + Math.sin(t) * R, yb: f.r + Math.cos(t) * R, order: 0.5 });
    }
    stations.push({ z: a + R, yb: f.r, order: 0 }, { z: a + R, yb: f.clr, order: 1 });
  }
  stations.sort((p, q) => p.z - q.z || p.order - q.order);
  const chamfer = 0.07;
  // The top's middle: under the cabin as wide as the floor its glass stands on, elsewhere half
  // the width, so a fender bulging over a tall wheel slopes down to the hood.
  const middle = (z: number) => (z >= floor.from - 1e-6 && z <= floor.to + 1e-6 ? floor.half / hw : 0.5);
  const rings = stations.map(({ z, yb }): Vec3[] => {
    const w = half(z);
    const profile = interp(s.top, z);
    let ym = profile - chamfer;
    if (ym < yb + 0.03) ym = yb + 0.03; // fender bulges over tall wheels
    const yt = ym + chamfer;
    const yc = Math.min(profile, yt);
    const yr = Math.min(Math.max(f.clr + 0.13, yb), ym);
    // The shoulder: a crease at the top of the side, then two facets rounding over to the top.
    const left: Vec3[] = [
      [-w, yb, z],
      [-w, yr, z],
      [-w, ym, z],
      [-w + chamfer * 0.64, ym + chamfer * 0.64, z],
      [-w + Math.max(chamfer * 1.2, w * 0.12), yt, z],
      [-Math.min(w * middle(z), w - chamfer * 1.3), yc, z],
    ];
    return [...left, ...left.map(([x, y]): Vec3 => [-x, y, z]).reverse()];
  });
  const rocker = s.rocker ?? shade(paint, s.rockerShade ?? -0.32);
  const cabinEnd = s.cabin[s.cabin.length - 1][0];
  const shell = new MeshData().tube(
    rings,
    (segment, side) => {
      if (segment < 0 || segment >= rings.length - 1) return paint;
      if (side === 11) return underbody;
      if (side === 0 || side === 10) return rocker;
      const mid = (stations[segment].z + stations[segment + 1].z) / 2;
      if (side === 5 && mid > floor.from && mid < floor.to) return interior;
      if (side >= 4 && side <= 6 && style === 'pickup' && mid > cabinEnd) return 0x3b3a38;
      return paint;
    },
    { y0: f.clr, y1: f.H },
  );
  // Soft within the shoulder's rounding and the rounded corners; the shoulder line, the nose's
  // and tail's faces and the arches' edges stay creased.
  m.append(shell.smooth(35));
  // Dark wheel wells: a block between each pair of wheels, filling the arch from inside.
  const inner = f.W / 2 - 0.2;
  for (const a of [f.fa, f.ra]) {
    const hood = Math.min(interp(s.top, a - R), interp(s.top, a), interp(s.top, a + R));
    const ceiling = Math.min(f.r + R - 0.01, hood - 0.03);
    m.box(0, (f.clr + ceiling) / 2, a, inner * 2, ceiling - f.clr, R * 2, underbody);
  }
}

/** Where a car's greenhouse is, for whatever sits on it or in it. */
interface Greenhouse {
  /** The side glass's half-width at height y and z (a plane, leaning in and narrowing back). */
  sideX: (y: number, z: number) => number;
  belt: number;
  roof: number;
  /** The crown's half-width at its highest section, and the roof's height across it. */
  roofHalf: number;
  roofAt: (x: number) => number;
  /** The painted shell's top at (x, z), or null off it. */
  topAt: (x: number, z: number) => number | null;
  /** The floor's half-width and z extent under the glass, colored as the cabin's inside. */
  floor: { half: number; from: number; to: number };
  panes: Pane[];
}

/** The greenhouse's measurements, before it is built (the lower body needs its floor). */
function greenhouseFit(f: Frame, s: CarShape) {
  const P = s.cabin;
  const belt = P[0][1];
  const roof = Math.max(...P.map((p) => p[1]));
  const hb = (f.W / 2) * (s.shoulder ?? 0.86);
  const taper = 0.06;
  const z0 = P[0][0],
    z1 = P[P.length - 1][0];
  const lean = Math.tan((s.lean * Math.PI) / 180);
  const sideX = (y: number, z: number) => hb * (1 - (taper * (z - z0)) / (z1 - z0)) - (y - belt) * lean;
  return { belt, roof, sideX, floor: { half: sideX(belt, z1) - 0.01, from: z0, to: z1 } };
}

/**
 * The greenhouse, lofted through a cross-section at every corner of the side profile
 * (specs/07-low-poly-look.md#cars): the side glass leaning in, a rail rounding over in two
 * steps, and a crowned roof, narrowing toward the back, with the windshield's and the rear
 * window's tops bowed so the glass wraps. Glass lies on the same surface, 6 mm proud.
 */
function greenhouse(m: MeshData, f: Frame, s: CarShape, paint: Color): Greenhouse {
  const P = s.cabin;
  const { belt, roof, sideX, floor } = greenhouseFit(f, s);
  const crown = s.crown ?? 0.045,
    rail = 0.04,
    railIn = 0.07;
  const wrap = s.wrap ?? 0.06;
  const glassy = (band: number) => band >= 0 && band < P.length - 1 && s.glassEdges[band];
  // Each section: 13 points across, from the left belt over the roof to the right belt.
  const sections = P.map(([z, y], i): Vec3[] => {
    const k = Math.max(0, Math.min(1, (y - belt) / (crown + rail + 0.02)));
    const c = crown * k,
      r = rail * k;
    const ys = Math.max(belt, y - c - r);
    // The windshield's top bows back at its corners; the rear glass's tops bow forward.
    const bow = k * (i === 1 && glassy(0) ? wrap : glassy(i) && i >= 1 ? -wrap : glassy(i - 1) && i >= 2 ? -wrap * 0.5 : 0);
    const x1 = sideX(ys, z + bow);
    const zAt = (x: number) => z + bow * (x / x1) ** 2;
    const x2 = x1 - 0.03,
      x3 = x1 - railIn;
    const left: Vec3[] = [
      [-sideX(belt, z + bow), belt, z + bow],
      [-x1, ys, z + bow],
      [-x2, ys + r * 0.7, zAt(x2)],
      [-x3, y - c, zAt(x3)],
      ...[0.62, 0.26].map((t): Vec3 => [-x3 * t, y - c * t * t, zAt(x3 * t)]),
    ];
    return [...left, [0, y, z], ...left.map(([x, yy, zz]): Vec3 => [-x, yy, zz]).reverse()];
  });
  const across = sections[0].length;
  const sides = s.cabinPaint ?? paint;
  const inside = (z: number): Vec3 => [0, belt - 0.3, z];
  // A quad, without any corner it repeats, facing out (away from a point under its middle).
  const quad = (pts: Vec3[]) => {
    const q = pts.filter((p, i) => Math.hypot(p[0] - pts[(i + 3) % 4][0], p[1] - pts[(i + 3) % 4][1], p[2] - pts[(i + 3) % 4][2]) > 1e-6);
    if (q.length < 3) return null;
    const c = q.reduce((a, p): Vec3 => [a[0] + p[0] / q.length, a[1] + p[1] / q.length, a[2] + p[2] / q.length], [0, 0, 0]);
    const under = inside(c[2]);
    return orientToward(q, [2 * c[0] - under[0], 2 * c[1] - under[1], 2 * c[2] - under[2]]);
  };
  const shell = new MeshData();
  for (let b = 0; b < P.length - 1; b++)
    for (let j = 0; j < across - 1; j++) {
      const q = quad([sections[b][j], sections[b][j + 1], sections[b + 1][j + 1], sections[b + 1][j]]);
      const crownStrip = j >= 3 && j < across - 4;
      if (q) shell.paintedPolygon(q, crownStrip && !glassy(b) ? (s.roofPaint ?? paint) : sides, f.clr, f.H);
    }
  // The whole greenhouse shades as one rounded form; its edges at the belt stay hard.
  m.append(shell.smooth(55));

  // Glass on the crown of each run of glass bands (the first is the windshield), framed 5 cm
  // at its ends by the paint below, the rails framing its sides.
  const panes: Pane[] = [];
  for (let b = 0; b < P.length - 1; b++) {
    if (!glassy(b) || (b > 1 && glassy(b - 1))) continue;
    let e = b;
    while (b > 0 && glassy(e + 1)) e++;
    const rows: Vec3[][] = [];
    const lerp = (a: Vec3, c: Vec3, t: number): Vec3 => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t];
    const length = (k: number) => Math.hypot(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1]);
    for (let k = b; k <= e; k++) {
      const t0 = k === b ? Math.min(0.4, 0.05 / length(k)) : 0;
      const t1 = k === e ? 1 - Math.min(0.4, 0.05 / length(k)) : 1;
      if (k === b) rows.push(sections[k].slice(3, across - 3).map((p, j) => lerp(p, sections[k + 1][j + 3], t0)));
      rows.push(sections[k].slice(3, across - 3).map((p, j) => lerp(p, sections[k + 1][j + 3], t1)));
    }
    // Lifted 6 mm along the surface's normal there.
    const lifted = rows.map((row, i) =>
      row.map((p, j): Vec3 => {
        const along = sub3(rows[Math.min(rows.length - 1, i + 1)][j], rows[Math.max(0, i - 1)][j]);
        const side = sub3(row[Math.min(row.length - 1, j + 1)], row[Math.max(0, j - 1)]);
        let n = cross3(along, side);
        const out = sub3(p, inside(p[2]));
        if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) n = [-n[0], -n[1], -n[2]];
        const l = Math.hypot(...n) || 1;
        return [p[0] + (n[0] / l) * 0.006, p[1] + (n[1] / l) * 0.006, p[2] + (n[2] / l) * 0.006];
      }),
    );
    const pane = new MeshData();
    for (let i = 0; i < lifted.length - 1; i++)
      for (let j = 0; j < lifted[i].length - 1; j++) {
        const q = quad([lifted[i][j], lifted[i][j + 1], lifted[i + 1][j + 1], lifted[i + 1][j]]);
        if (q) pane.paintedPolygon(q, glass, belt, roof);
      }
    const start = m.vertexCount;
    m.append(pane.smooth(55));
    if (m.vertexCount > start) panes.push({ start, end: m.vertexCount, kind: b === 0 ? 'windshield' : 'window' });
  }

  // Side windows: the side's outline shrunk by a thin frame (the rail frames their tops too),
  // then cut at each pillar.
  const inner = insetOutline(
    sections.map((sec): ZY => [sec[1][2], sec[1][1]]),
    0.035,
  );
  const mid = (P[0][0] + P[P.length - 1][0]) / 2;
  for (const sign of [-1, 1]) {
    const cuts = [-Infinity, ...s.pillars, s.sideGlassEnd ?? Infinity];
    for (let k = 0; k < cuts.length - 1; k++) {
      const window = clipZ(inner, cuts[k] + 0.05, cuts[k + 1] - 0.05);
      if (window.length < 3) continue;
      const pts = window.map(([z, y]): Vec3 => [sign * (sideX(y, z) + 0.006), y, z]);
      // The rear quarter window under an eased rear window is concave: cut it into ears.
      const start = m.vertexCount;
      for (const tri of ears(window)) m.paintedPolygon(orientToward(tri.map((k) => pts[k]), [sign * 10, belt, mid]), glass, belt, roof);
      panes.push({ start, end: m.vertexCount, kind: 'window' });
    }
  }

  // Inward-facing A-pillars and roof header, so the windshield has a frame from the seat.
  const cabin: Vec3 = [0, (belt + roof) / 2, (P[1][0] + P[P.length - 1][0]) / 2];
  for (const sign of [-1, 1]) {
    const j = sign < 0 ? 3 : across - 4;
    const a = sections[0][j],
      b = sections[1][j];
    const inward = -sign * 0.08;
    const strip: Vec3[] = [
      [a[0] - sign * 0.012, a[1] + 0.004, a[2] + 0.012],
      [b[0] - sign * 0.012, b[1] - 0.012, b[2] + 0.012],
      [b[0] - sign * 0.012 + inward, b[1] - 0.012, b[2] + 0.012],
      [a[0] - sign * 0.012 + inward, a[1] + 0.004, a[2] + 0.012],
    ];
    m.paintedPolygon(orientToward(strip, cabin), shade(sides, -0.2), f.clr, f.H);
  }
  const top = sections[1].slice(3, across - 3);
  for (let j = 0; j < top.length - 1; j++) {
    const [a, b] = [top[j], top[j + 1]];
    const header: Vec3[] = [
      [a[0], a[1] - 0.015, a[2] + 0.01],
      [b[0], b[1] - 0.015, b[2] + 0.01],
      [b[0], b[1] - 0.075, b[2] - 0.05],
      [a[0], a[1] - 0.075, a[2] - 0.05],
    ];
    m.paintedPolygon(orientToward(header, cabin), interior, f.clr, f.H);
  }

  // The crown at its highest section.
  const crest = sections.reduce((a, sec) => (sec[6][1] > a[6][1] ? sec : a));
  const roofHalf = -crest[3][0];
  const roofTop = crest[6][1],
    rise = roofTop - crest[3][1];
  return {
    sideX,
    belt,
    roof,
    roofHalf,
    roofAt: (x: number) => roofTop - rise * Math.min(1, (x / roofHalf) ** 2),
    topAt: (x: number, z: number) => ceilingAbove(shell, x, z),
    floor,
    panes,
  };
}

/**
 * A simple polygon shrunk by `margin` on every side. An edge too short to survive the shrink
 * (it would turn over) is dropped and its neighbors meet instead, so a few short edges in a
 * window's outline don't shrink the whole window.
 */
function insetOutline(points: ZY[], margin: number): ZY[] {
  let pts = points.filter((p, i) => Math.hypot(p[0] - points[(i + points.length - 1) % points.length][0], p[1] - points[(i + points.length - 1) % points.length][1]) > 1e-6);
  const area = pts.reduce((a, p, i) => a + p[0] * pts[(i + 1) % pts.length][1] - pts[(i + 1) % pts.length][0] * p[1], 0);
  const side = Math.sign(area) || 1;
  for (;;) {
    const n = pts.length;
    if (n < 3) return [];
    // Each edge's line, moved inward.
    const lines = pts.map((p, i): [ZY, ZY] => {
      const q = pts[(i + 1) % n];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const d: ZY = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
      const inward: ZY = [-d[1] * side, d[0] * side];
      return [[p[0] + inward[0] * margin, p[1] + inward[1] * margin], d];
    });
    const meet = (a: [ZY, ZY], b: [ZY, ZY]): ZY | null => {
      const den = a[1][0] * b[1][1] - a[1][1] * b[1][0];
      if (Math.abs(den) < 1e-9) return null;
      const t = ((b[0][0] - a[0][0]) * b[1][1] - (b[0][1] - a[0][1]) * b[1][0]) / den;
      return [a[0][0] + a[1][0] * t, a[0][1] + a[1][1] * t];
    };
    const out = pts.map((_, i) => meet(lines[(i + n - 1) % n], lines[i]) ?? lines[i][0]);
    // An edge whose ends crossed over runs backward now: drop it and shrink again.
    const flipped = out.findIndex((p, i) => {
      const q = out[(i + 1) % n];
      return (q[0] - p[0]) * lines[i][1][0] + (q[1] - p[1]) * lines[i][1][1] <= 0;
    });
    if (flipped < 0) return out;
    const a = pts[flipped],
      b = pts[(flipped + 1) % n];
    // Its neighbors' lines meet where the edge was.
    const before = pts[(flipped + n - 1) % n],
      after = pts[(flipped + 2) % n];
    const join = meet([a, [a[0] - before[0], a[1] - before[1]]], [b, [after[0] - b[0], after[1] - b[1]]]) ?? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    pts = pts.filter((_, i) => i !== flipped && i !== (flipped + 1) % n);
    pts.splice(Math.min(flipped, pts.length), 0, join);
  }
}

/** A simple polygon's triangles, by clipping ears (as corner indices). */
function ears(points: ZY[]): [number, number, number][] {
  const area = points.reduce((a, p, i) => {
    const q = points[(i + 1) % points.length];
    return a + p[0] * q[1] - q[0] * p[1];
  }, 0);
  const turn = (a: ZY, b: ZY, c: ZY) => ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) * Math.sign(area);
  const inside = (p: ZY, a: ZY, b: ZY, c: ZY) => turn(a, b, p) > 0 && turn(b, c, p) > 0 && turn(c, a, p) > 0;
  const left = points.map((_, i) => i);
  const out: [number, number, number][] = [];
  while (left.length > 3) {
    const n = left.length;
    let cut = -1;
    for (let i = 0; i < n && cut < 0; i++) {
      const [a, b, c] = [left[(i + n - 1) % n], left[i], left[(i + 1) % n]];
      if (turn(points[a], points[b], points[c]) <= 1e-12) continue;
      if (left.some((k) => k !== a && k !== b && k !== c && inside(points[k], points[a], points[b], points[c]))) continue;
      cut = i;
    }
    // Nothing convex left to cut (a sliver): fan out what remains.
    if (cut < 0) cut = 0;
    out.push([left[(cut + n - 1) % n], left[cut], left[(cut + 1) % n]]);
    left.splice(cut, 1);
  }
  if (left.length === 3) out.push([left[0], left[1], left[2]]);
  return out;
}

const sub3 = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross3 = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * Where the dashboard and steering wheel go. The dashboard starts behind the windshield's glass
 * at its top and is at least 10 cm deep; in a car whose driver sits close to the windshield (the
 * Maluch) that pushes it, and the wheel 14 cm behind it, back toward the driver.
 */
function dashLayout(f: Frame, s: CarShape) {
  const [, ey, ez] = f.eye;
  const [wz0, belt] = s.cabin[0];
  const [wz1, wy1] = s.cabin[1];
  const slope = (wy1 - belt) / (wz1 - wz0);
  // Low enough to see over. A driver sitting well above the beltline also sees it (and the
  // wheel's rim), rather than having it sunk out of sight below the windows.
  const sees = ey - belt >= 0.12;
  const low = Math.min(belt + 0.05, ey - 0.22);
  const top = sees ? Math.max(low, belt + 0.02) : low;
  const front = Math.max(wz0 + (top - belt + 0.03) / slope, ez - 1.1);
  const wheelY = sees ? Math.max(ey - 0.36, belt - 0.1) : ey - 0.36;
  // Sunk under the hood, it's out of sight wherever it goes.
  if (top <= belt) return { top, bottom: belt - 0.16, front: Math.min(front, ez - 0.72), back: ez - 0.62, wheelZ: ez - 0.48, wheelY };
  const back = Math.max(ez - 0.62, front + 0.1);
  return { top, bottom: belt - 0.16, front, back, wheelZ: Math.max(ez - 0.48, back + 0.14), wheelY };
}

/** Dashboard, gauges and a tilted steering wheel in front of the driver's eye. */
function cockpit(m: MeshData, f: Frame, s: CarShape, sideX: Greenhouse['sideX']) {
  const [ex] = f.eye;
  const { top, bottom, front, back, wheelZ, wheelY } = dashLayout(f, s);
  const half = sideX(top, (front + back) / 2) * 0.97;
  m.box(0, (top + bottom) / 2, (front + back) / 2, half * 2, top - bottom, back - front, interior);
  for (const dx of [-0.075, 0.075]) m.box(ex + dx, top - 0.065, back + 0.004, 0.09, 0.07, 0.02, gauge);
  // Steering wheel built facing +z, then tilted so its top leans toward the windshield.
  const wheel = new MeshData();
  const R = 0.17,
    t = 0.022;
  const rim: Vec3[] = Array.from({ length: 9 }, (_, i) => {
    const a = (Math.PI * 2 * i) / 8;
    return [Math.cos(a) * R, Math.sin(a) * R, 0];
  });
  for (let i = 0; i < 8; i++) wheel.cylinder(rim[i], rim[i + 1], t, t, 4, 0x55585c);
  wheel.box(0, -R / 2, 0.01, 0.035, R, 0.02, 0x4a4d50);
  wheel.box(0, 0, 0.01, R * 2, 0.035, 0.02, 0x4a4d50);
  wheel.cylinder([0, 0, 0.03], [0, 0, -0.03], 0.045, 0.045, 6, 0x4a4d50);
  wheel.cylinder([0, 0, -0.03], [0, -0.06, -0.2], 0.025, 0.025, 5, 0x26282a);
  m.append(wheel, ...turn('x', -0.5, [ex, wheelY, wheelZ]));
}

/**
 * A bumper wrapped round the nose or the tail as the body rounds in plan, reaching the spec's
 * length in the middle and tucking in to the side at its ends.
 */
function bumper(m: MeshData, f: Frame, s: CarShape, end: 'front' | 'back', y: number, h: number) {
  const hw = f.W / 2;
  const { nose, tail } = endRounding(f, s);
  const [inset, length] = end === 'front' ? nose : tail;
  const dir = end === 'front' ? 1 : -1;
  const face = end === 'front' ? s.front : s.back;
  const reach = end === 'front' ? s.front - f.zF : f.zR - s.back;
  const rings: Vec3[][] = [];
  for (const sign of [-1, 1])
    for (const deg of sign < 0 ? [65, 45, 20, 0] : [0, 20, 45, 65]) {
      const a = (deg * Math.PI) / 180;
      const x = hw - inset + inset * Math.sin(a),
        d = length * (1 - Math.cos(a));
      // The outline's outward normal there, in (x, back from the face).
      const n = [length * Math.sin(a), -inset * Math.cos(a)];
      const l = Math.hypot(n[0], n[1]) || 1;
      const out = reach + (0.008 - reach) * (deg / 65),
        inn = 0.05;
      const at = (k: number): [number, number] => [sign * (x + (n[0] / l) * k), face + dir * (d + (n[1] / l) * k)];
      const [ox, oz] = at(out),
        [ix, iz] = at(-inn);
      rings.push([
        [ox, y - h / 2, oz],
        [ox, y + h / 2, oz],
        [ix, y + h / 2, iz],
        [ix, y - h / 2, iz],
      ]);
    }
  m.tube(rings, s.bumper);
}

/** Lights, bumpers, grille and plate. */
function trim(m: MeshData, f: Frame, s: CarShape, style: CarStyle, lamps?: MeshData, halos?: MeshData, brakes?: MeshData) {
  const hw = f.W / 2;
  const noseTop = interp(s.top, s.front),
    tailTop = interp(s.top, s.back);
  const zf = s.front - 0.012;
  // Bumpers reach the spec length. The Maluch's are thin chrome blades.
  const maluch = style === 'maluch';
  const bumperH = style === 'offroad' || style === 'pickup' ? 0.2 : maluch ? 0.11 : 0.15;
  const by = f.clr + (maluch ? 0.17 : 0.12);
  bumper(m, f, s, 'front', by, bumperH);
  if (style !== 'offroad') bumper(m, f, s, 'back', by, bumperH);
  // Headlights: the Maluch's out at the corners of its nose, with the indicators under them.
  const ly = s.lights === 'slim' ? noseTop - 0.06 : noseTop - (maluch ? 0.105 : 0.12);
  const lx = hw * s.ends * (maluch ? 0.775 : 0.66);
  const [headW, headH] = maluch ? [0.22, 0.17] : [0.28, 0.11];
  // Taillights: the Maluch's tall and narrow at the corners, amber over red.
  const vertical = style === 'wagon' || style === 'pickup' || style === 'suv';
  const swept = ['rs6', 'sport', 'sedan', 'minivan'].includes(style);
  const tx = hw * s.ends * (maluch ? 0.9 : vertical ? 0.84 : swept ? 0.65 : 0.72);
  const ty = (s.bedRail ?? tailTop) - (vertical ? 0.22 : maluch ? 0.21 : 0.14);
  const [tw, th] = maluch
    ? [0.12, 0.14]
    : vertical
      ? [0.16, 0.31]
      : swept
        ? [0.45, style === 'sedan' || style === 'minivan' ? 0.14 : 0.09]
        : style === 'police' || style === 'hatchback'
          ? [0.27, 0.21]
          : [0.29, 0.15];
  // The solid lens, night face and brake face share the same silhouette.
  const rearLens = (dst: MeshData, sign: number, z: number, w: number, h: number, d: number, color: Color) => {
    const points = swept
      ? [
          [-0.5, 0.08],
          [0.28, 0.5],
          [0.5, 0.35],
          [0.44, -0.5],
          [-0.3, -0.35],
        ]
      : style === 'police' || style === 'hatchback'
        ? [
            [-0.5, -0.5],
            [-0.14, 0.5],
            [0.36, 0.5],
            [0.5, -0.5],
          ]
        : [
            [-0.5, -0.5],
            [-0.5, 0.5],
            [0.5, 0.5],
            [0.5, -0.5],
          ];
    const at = (depth: number): Vec3[] => points.map(([u, v]) => [sign * (tx + u * w), ty + v * h, depth]);
    dst.tube([at(z - d / 2), at(z + d / 2)], color);
  };
  for (const sign of [-1, 1]) {
    const x = sign * lx;
    if (s.lights === 'round') {
      const r = style === 'offroad' ? 0.11 : 0.09;
      m.cylinder([x, ly - 0.02, zf + 0.03], [x, ly - 0.02, zf - 0.03], r * 1.18, r * 1.18, 8, charcoal);
      m.cylinder([x, ly - 0.02, zf], [x, ly - 0.02, zf - 0.04], r, r, 8, lamp);
    } else if (s.lights === 'slim') m.box(x, ly, zf, 0.36, 0.07, 0.05, lamp);
    else m.box(x, ly, zf, headW, headH, 0.05, lamp);
    if (maluch) {
      // Square lamps in dark surrounds, with wide amber indicators under them.
      m.box(x, ly, zf + 0.006, headW + 0.04, headH + 0.03, 0.05, charcoal);
      m.box(x, ly - 0.145, zf, 0.17, 0.07, 0.04, amber);
    } else m.box(sign * (lx + 0.2), ly - 0.02, zf, 0.08, 0.06, 0.04, amber);
    rearLens(m, sign, s.back + 0.012, tw, th, 0.05, brake);
    if (vertical || style === 'coupe' || style === 'compact' || style === 'hatchback') {
      const upper = style === 'wagon' || style === 'pickup' || style === 'hatchback';
      m.box(
        sign * (tx + (style === 'hatchback' ? 0.032 : 0)),
        ty + th * (upper ? 0.3 : -0.26),
        s.back + 0.039,
        tw * (style === 'hatchback' ? 0.5 : 0.92),
        th * 0.22,
        0.008,
        upper ? amber : lamp,
      );
    }
    if (maluch) m.box(sign * tx, ty + th / 2 + 0.035, s.back + 0.012, tw, 0.07, 0.05, amber);
    if (lamps) {
      const hw2 = s.lights === 'slim' ? 0.36 : s.lights === 'round' ? 0.17 : headW;
      const hh = s.lights === 'slim' ? 0.07 : s.lights === 'round' ? 0.17 : headH;
      lamps.box(x, s.lights === 'round' ? ly - 0.02 : ly, zf - 0.045, hw2, hh, 0.02, 0xfffbe8);
      rearLens(lamps, sign, s.back + 0.045, tw, th, 0.02, 0xff2a18);
    }
    // Brake lamps: over the taillights, a little bigger and brighter, lit while braking.
    if (brakes) rearLens(brakes, sign, s.back + 0.06, tw + 0.02, th + 0.02, 0.02, 0xff3a22);
    if (halos) {
      lampHalo(halos, x, s.lights === 'round' ? ly - 0.02 : ly, zf - 0.12, headHalo.radius, headHalo.color);
      lampHalo(halos, sign * tx, ty, s.back + 0.12, tailHalo.radius, tailHalo.color);
    }
  }
  // Grille between the lights.
  if (style === 'offroad' || style === 'suv' || style === 'wagon') {
    const width = style === 'wagon' ? 0.59 : lx * 1.32;
    m.box(0, ly - 0.045, zf, width, 0.26, 0.04, charcoal);
    for (const dy of [-0.12, -0.04, 0.04]) m.box(0, ly + dy, zf - 0.024, width - 0.03, 0.016, 0.012, steel);
  } else if (style === 'sedan') {
    for (const sign of [-1, 1]) {
      m.box(sign * 0.185, ly - 0.04, zf, 0.35, 0.14, 0.04, steel, [1.09, 1]);
      m.box(sign * 0.185, ly - 0.04, zf - 0.024, 0.31, 0.11, 0.02, charcoal, [1.08, 1]);
    }
  } else if (style === 'hatchback') {
    m.box(0, ly - 0.02, zf, lx * 1.8, 0.21, 0.03, charcoal);
    m.box(0, ly + 0.08, zf - 0.02, lx * 1.75, 0.012, 0.012, 0xb92527);
    for (const sign of [-1, 1]) m.cylinder([sign * 0.32, ly - 0.02, zf], [sign * 0.32, ly - 0.02, zf - 0.035], 0.073, 0.073, 8, lamp);
  } else if (style !== 'maluch') m.box(0, s.lights === 'slim' ? f.clr + 0.28 : ly - 0.04, zf, lx * 1.2, s.lights === 'slim' ? 0.1 : 0.14, 0.04, charcoal);
  if (style === 'compact' || style === 'sedan' || style === 'minivan' || style === 'sport') {
    m.box(0, by + 0.105, zf - 0.014, f.W * 0.46, 0.1, 0.032, charcoal, [0.84, 1]);
    if (style === 'sport') for (const sign of [-1, 1]) m.box(sign * lx, by + 0.09, zf - 0.016, 0.2, 0.1, 0.032, charcoal, [1.2, 1]);
  }
  // Rear plate (California white).
  m.box(0, f.clr + 0.34, s.back + 0.01, 0.31, 0.15, 0.03, 0xf3f1ea);
}

/** Style-specific details that make each silhouette readable from a distance. */
function details(m: MeshData, f: Frame, s: CarShape, style: CarStyle, paint: Color, wheel: MeshData, gh: Greenhouse) {
  const hw = f.W / 2;
  const roof = Math.max(...s.cabin.map((p) => p[1]));
  switch (style) {
    case 'maluch': {
      // Two louvered grilles on the engine lid, just under the rear window, either side of the
      // lid's latch: a dark panel with body-colored slats. The lid is the rear window's slope
      // carried on down, across the greenhouse's last panel and the lower body's tail.
      const [lz, ly] = s.cabin[s.cabin.length - 2];
      const [ez, ey] = s.cabin[s.cabin.length - 1];
      const fall = (ly - ey) / (ez - lz);
      // On the crowned lid itself, a little prouder than the crown sags between corners.
      const lid = (x: number, z: number, lift: number): Vec3 => [x, (gh.topAt(x, z) ?? ly - (z - lz) * fall) + lift + 0.006, z];
      const [z0, z1] = [lz + 0.025, lz + 0.14];
      for (const sign of [-1, 1]) {
        const panel = [lid(sign * 0.09, z0, 0.005), lid(sign * 0.45, z0, 0.005), lid(sign * 0.45, z1, 0.005), lid(sign * 0.09, z1, 0.005)];
        m.polygon(orientToward(panel, [sign * 0.27, 10, z1 + 10]), charcoal);
        for (let i = 0; i < 8; i++) {
          const x = sign * (0.11 + i * 0.045);
          const slat = [
            lid(x - 0.007, z0 + 0.012, 0.009),
            lid(x + 0.007, z0 + 0.012, 0.009),
            lid(x + 0.007, z1 - 0.012, 0.009),
            lid(x - 0.007, z1 - 0.012, 0.009),
          ];
          m.polygon(orientToward(slat, [x, 10, z1 + 10]), shade(paint, -0.06));
        }
      }
      const latch = lid(0, lz + 0.01, 0.02);
      m.box(0, latch[1], latch[2], 0.04, 0.035, 0.05, charcoal);
      const door = shade(paint, -0.45);
      for (const sign of [-1, 1]) {
        // The dark intake on the rear quarter, under the C-pillar, leaning with the tail.
        const x = sign * (hw + 0.004);
        const intake: Vec3[] = [
          [x, 0.735, 0.86],
          [x, 0.735, 1.1],
          [x, 0.82, 1.13],
          [x, 0.82, 0.9],
        ];
        m.polygon(orientToward(intake, [sign * 10, 0.78, 1]), charcoal);
        for (const y of [0.765, 0.79]) m.box(sign * (hw + 0.008), y, 0.99, 0.008, 0.01, 0.2, paint);
        // Door shut lines, the handle near the door's back edge, and the crease along the flank.
        for (const z of [-0.81, 0.25]) m.box(sign * (hw + 0.003), 0.565, z, 0.004, 0.53, 0.012, door);
        m.box(sign * (hw + 0.012), 0.78, 0.14, 0.02, 0.03, 0.11, steel);
        m.box(sign * (hw + 0.003), 0.71, -0.125, 0.008, 0.014, 2.65, shade(paint, -0.1));
        // An amber repeater on each front wing.
        m.box(sign * (hw + 0.006), 0.75, -0.9, 0.012, 0.03, 0.05, amber);
        // Black door mirrors on short stalks from the door's front corner.
        m.box(sign * 0.585, 0.95, -0.66, 0.09, 0.02, 0.02, charcoal);
        m.box(sign * (hw - 0.02), 0.97, -0.66, 0.08, 0.07, 0.03, charcoal);
      }
      // The POLSKI FIAT badge on the nose, off to the driver's side, and 126p on the tail.
      m.box(-0.28, interp(s.top, s.front) - 0.15, s.front - 0.008, 0.14, 0.045, 0.02, steel);
      m.box(0.36, interp(s.top, s.back) - 0.05, s.back + 0.008, 0.1, 0.03, 0.02, steel);
      break;
    }
    case 'sport': {
      // A rear wing on two posts.
      const z = s.back - 0.12,
        y = interp(s.top, z);
      for (const sign of [-1, 1]) m.box(sign * 0.5, y + 0.08, z, 0.05, 0.16, 0.1, charcoal);
      m.box(0, y + 0.17, z + 0.02, f.W * 0.86, 0.035, 0.26, paint);
      // Side intakes ahead of the rear wheels.
      for (const sign of [-1, 1]) {
        const x = sign * (hw + 0.006);
        const intake: Vec3[] = [
          [x, 0.33, f.ra - 0.83],
          [x, 0.72, f.ra - 0.64],
          [x, 0.72, f.ra - 0.47],
          [x, 0.37, f.ra - 0.68],
        ];
        m.polygon(orientToward(intake, [sign * 10, 0.5, f.ra]), charcoal);
      }
      break;
    }
    case 'suv':
    case 'wagon': {
      // Roof rails.
      const z0 = s.cabin[2][0] + 0.15,
        z1 = s.cabin[3][0] - 0.1;
      const x = gh.roofHalf * 0.82,
        y = gh.roofAt(x);
      for (const sign of [-1, 1]) {
        m.box(sign * x, y + 0.045, (z0 + z1) / 2, 0.05, 0.03, z1 - z0, charcoal);
        for (const z of [z0 + 0.05, z1 - 0.05]) m.box(sign * x, y + 0.02, z, 0.06, 0.04, 0.08, charcoal);
      }
      if (style === 'wagon') {
        for (const sign of [-1, 1]) m.box(sign * (hw + 0.004), 0.84, (s.front + s.back) / 2, 0.02, 0.022, f.L - 0.82, steel);
      }
      break;
    }
    case 'rs6': {
      // Black roof rails.
      const z0 = s.cabin[2][0] + 0.15,
        z1 = s.cabin[3][0] - 0.1;
      const rail = gh.roofHalf * 0.82;
      for (const sign of [-1, 1]) m.box(sign * rail, gh.roofAt(rail) + 0.04, (z0 + z1) / 2, 0.04, 0.025, z1 - z0, charcoal);
      // A small spoiler over the tailgate glass.
      m.box(0, s.cabin[3][1] - 0.01, s.cabin[3][0] + 0.06, f.W * 0.62, 0.035, 0.16, paint);
      // The wide black grille, with intakes either side and a splitter below.
      const nose = s.front - 0.01;
      const grille = (z: number): Vec3[] => [
        [-0.38, 0.62, z],
        [0.38, 0.62, z],
        [0.53, 0.49, z],
        [0.38, 0.22, z],
        [-0.38, 0.22, z],
        [-0.53, 0.49, z],
      ];
      m.tube([grille(nose - 0.035), grille(nose + 0.02)], 0x17191b);
      for (const sign of [-1, 1]) m.box(sign * hw * 0.62, f.clr + 0.16, nose, 0.36, 0.14, 0.05, 0x17191b);
      m.box(0, f.clr + 0.04, nose - 0.03, f.W * 0.8, 0.03, 0.12, charcoal);
      // Flared arches over the wide wheels.
      const R = f.r * 1.15;
      for (const sign of [-1, 1]) for (const a of [f.fa, f.ra]) m.box(sign * (hw - 0.03), f.r + R * 0.78, a, 0.05, 0.07, R * 2.1, shade(paint, -0.08));
      // Two big oval exhaust tips, and a black diffuser between them.
      const tail = s.back + 0.012;
      m.box(0, f.clr + 0.1, tail, f.W * 0.5, 0.12, 0.05, charcoal);
      for (const sign of [-1, 1]) m.cylinder([sign * 0.6, f.clr + 0.12, tail - 0.04], [sign * 0.6, f.clr + 0.12, tail + 0.05], 0.075, 0.075, 8, steel);
      break;
    }
    case 'nightcar': {
      // Bat-wing fins sweeping up from the rear corners, with a jet nozzle between them glowing
      // orange, and a long black intake down the nose.
      const tail = s.back;
      for (const sign of [-1, 1]) {
        const fin = (x: number): Vec3[] => [
          [x, 0.84, tail - 1.5],
          [x, 1.26, tail - 0.72],
          [x, 1.47, tail + 0.03],
          [x, 1.17, tail - 0.16],
          [x, 0.9, tail],
        ];
        const x = sign * hw * 0.7;
        m.tube([fin(x - 0.045), fin(x + 0.045)], paint);
      }
      m.cylinder([0, 0.62, tail - 0.1], [0, 0.62, tail + 0.12], 0.24, 0.2, 8, 0x2a2c30);
      m.cylinder([0, 0.62, tail + 0.1], [0, 0.62, tail + 0.13], 0.16, 0.16, 8, 0xff8a1c);
      m.cylinder([0, 0.42, s.front + 0.52], [0, 0.42, s.front - 0.045], 0.26, 0.21, 10, 0x101216);
      // A small yellow bat on the nose.
      m.box(0, 0.21, s.front - 0.04, 0.32, 0.08, 0.02, 0xe2b72d);
      break;
    }
    case 'offroad': {
      // Spare tire on the tailgate, and a rear bumper below it.
      const spare = new MeshData().append(wheel, ...turn('y', Math.PI / 2, [0, 1.0, s.back + 0.14]));
      m.append(spare);
      // Shallow bonnet mounting leaves the driver's eye above the spare.
      m.cylinder([0, 1.17, -1.32], [0, 1.36, -1.32], f.r, f.r, 12, rubber);
      m.cylinder([0, 1.35, -1.32], [0, 1.37, -1.32], f.r * 0.55, f.r * 0.55, 8, s.rim);
      m.box(0, f.clr + 0.12, (s.back + f.zR) / 2 - 0.06, f.W * s.ends, 0.2, f.zR - s.back - 0.12, s.bumper);
      // Flat fender tops over the front wheels and a hood latch strip, standing proud of the
      // side (flush, their faces flickered against the paint).
      for (const sign of [-1, 1]) m.box(sign * (hw + 0.005), 0.95, f.fa, 0.04, 0.06, f.r * 2.6, charcoal);
      break;
    }
    case 'pickup': {
      const bedStart = s.cabin[s.cabin.length - 1][0] + 0.08;
      const floor = interp(s.top, s.back - 0.2);
      const wall = (s.bedRail ?? floor + 0.28) - floor;
      // Bed walls and tailgate.
      for (const sign of [-1, 1]) m.box(sign * (hw - 0.055), floor + wall / 2, (bedStart + s.back) / 2, 0.1, wall, s.back - bedStart, paint);
      m.box(0, floor + wall / 2, s.back - 0.05, f.W - 0.2, wall, 0.1, paint);
      const barZ = bedStart + 0.035;
      const bar = (a: Vec3, b: Vec3) => m.cylinder(a, b, 0.035, 0.035, 5, charcoal);
      const spot = (x: number, y: number, z: number) => {
        m.cylinder([x, y, z + 0.04], [x, y, z - 0.04], 0.09, 0.09, 8, charcoal);
        const lens: Vec3[] = Array.from({ length: 8 }, (_, i) => {
          const a = (i * Math.PI) / 4;
          return [x + 0.076 * Math.cos(a), y + 0.076 * Math.sin(a), z - 0.045];
        });
        m.polygon(orientToward(lens, [x, y, z - 1]), 0xf1c434);
      };
      for (const sign of [-1, 1]) {
        const post: Vec3 = [sign * 0.7, roof - 0.05, barZ];
        bar([sign * 0.78, floor, barZ], post);
        bar(post, [sign * 0.78, floor, barZ + 1.1]);
        bar([sign * 0.46, 0.39, s.front - 0.045], [sign * 0.32, 0.85, s.front - 0.045]);
        spot(sign * 0.19, 0.69, s.front - 0.045);
      }
      bar([-0.7, roof - 0.05, barZ], [0.7, roof - 0.05, barZ]);
      bar([-0.32, 0.85, s.front - 0.045], [0.32, 0.85, s.front - 0.045]);
      for (const x of [-0.42, -0.14, 0.14, 0.42]) spot(x, roof + 0.05, barZ);
      // Skid plate, hanging just below the underbody so the two never flicker.
      m.box(0, f.clr + 0.02, s.front + 0.2, f.W * 0.6, 0.06, 0.5, 0x8c9095);
      break;
    }
    case 'minivan': {
      for (const sign of [-1, 1]) {
        const x = sign * gh.roofHalf * 0.83;
        const z0 = s.cabin[2][0] + 0.2,
          z1 = s.cabin[3][0] - 0.1;
        m.box(x, gh.roofAt(x) + 0.015, (z0 + z1) / 2, 0.05, 0.05, z1 - z0, charcoal);
      }
      // Sliding-door rail.
      for (const sign of [-1, 1]) m.box(sign * (hw + 0.004), s.cabin[0][1] - 0.04, 1.2, 0.02, 0.025, 1.1, charcoal);
      break;
    }
    case 'coupe': {
      // Low factory spoiler above the Civic's deck.
      const z = s.back - 0.2,
        deck = interp(s.top, z);
      m.box(0, deck + 0.085, z, f.W * 0.78, 0.035, 0.2, paint);
      for (const sign of [-1, 1]) m.box(sign * f.W * 0.3, deck + 0.04, z + 0.02, 0.05, 0.08, 0.08, paint);
      break;
    }
    default:
      break;
  }
}

/** A car of any style, in its spec paint or another color for traffic. */
export function carModel(spec: CarSpec, paint: Color = spec.paint): VehicleModel {
  if (spec.bike) return bikeModel(spec, paint);
  if (spec.style === 'humvee') return humveeModel(spec, paint);
  if (spec.style === 'tank') return tankModel(spec, paint);
  if (spec.style === 'fireEngine') return fireEngineModel(spec, paint);
  if (spec.style === 'bus' || spec.style === 'schoolBus') return busModel(spec, paint);
  if (spec.style === 'webcar') return webCarModel(spec, paint);
  if (spec.style === 'snowmobile') return snowmobileModel(spec, paint);
  if (spec.style === 'plow') return plowTruckModel(spec, paint);
  const f = frameOf(spec);
  const s = shapes[spec.style as Exclude<CarStyle, BikeStyle | 'humvee' | 'tank' | 'webcar' | 'fireEngine' | 'bus' | 'schoolBus' | 'snowmobile' | 'plow'>](f);
  // The lower body is one closed shell; the wheels' room to rise is measured against it.
  const shell = new MeshData();
  lowerBody(shell, f, s, spec.style, paint, greenhouseFit(f, s).floor);
  const body = new MeshData().append(shell);
  const gh = greenhouse(body, f, s, paint);
  const { panes } = gh;
  cockpit(body, f, s, gh.sideX);
  const lamps = new MeshData(),
    halos = new MeshData(),
    brakes = new MeshData();
  trim(body, f, s, spec.style, lamps, halos, brakes);
  const wheel = wheelMesh(spec.wheelRadius, spec.wheelWidth, s.rim, rubber, spec.style === 'offroad' || spec.style === 'pickup' ? 6 : 5);
  details(body, f, s, spec.style, paint, wheel, gh);
  const beacons = spec.style === 'police' ? policeKit(body, f, s) : undefined;
  // Mesozoic Mountain's paint wears its markings (./liveries.ts).
  const painted = isLivery(paint) ? parkLivery(body, paint, { half: f.W / 2, height: spec.height, hood: s.cabin[0][0], sill: f.clr + 0.12, belt: s.cabin[0][1] }) : body;
  const mount = (x: number, z: number, steer: boolean): WheelMount => {
    const position: Vec3 = [x, spec.wheelRadius, z];
    const bump = wheelRoom(shell, position, spec.wheelRadius, spec.wheelWidth, steer ? spec.steer : 0);
    return { position, radius: spec.wheelRadius, steer, bump };
  };
  const wheels: WheelMount[] = [
    mount(-spec.track / 2, f.fa, true),
    mount(spec.track / 2, f.fa, true),
    mount(-spec.track / 2, f.ra, false),
    mount(spec.track / 2, f.ra, false),
  ];
  return { body: painted, wheel, wheels, lamps, halos, brakes, panes, beacons, beam: headlightPool(frontOf(body), (f.W / 2) * s.ends * 0.66) };
}

/** A cruiser's white front doors, push bar and roof light bar; returns the bar's two lenses. */
function policeKit(m: MeshData, f: Frame, s: CarShape) {
  const hw = f.W / 2;
  const white = 0xf3f1ea;
  // Two white doors with a narrow black seam and a cutaway at the rear arch.
  const z0 = s.cabin[0][0] + 0.02;
  const seam = s.pillars[0];
  for (const sign of [-1, 1]) {
    const x = sign * (hw + 0.007);
    const door = (a: number, b: number, cut: number) => {
      const panel: Vec3[] = [
        [x, 0.27, a],
        [x, 0.27, b - cut],
        [x, 0.72, b],
        [x, 0.94, b],
        [x, 0.94, a],
      ];
      m.polygon(orientToward(panel, [sign * 10, 0.6, 0]), white);
    };
    door(z0, seam, 0);
    door(seam + 0.012, f.ra - 0.18, 0.32);
  }
  // Push bar across the nose.
  const nose = s.front - 0.08;
  m.box(0, f.clr + 0.38, nose, f.W * 0.62, 0.06, 0.06, charcoal);
  m.box(0, f.clr + 0.56, nose, f.W * 0.62, 0.06, 0.06, charcoal);
  for (const sign of [-1, 1]) m.box(sign * f.W * 0.24, f.clr + 0.4, nose, 0.06, 0.4, 0.06, charcoal);
  // The light bar: a dark base across the roof, red lens left, blue right.
  const roofZ = (s.cabin[1][0] + s.cabin[3][0]) / 2,
    roof = Math.max(...s.cabin.map((p) => p[1]));
  m.box(0, roof + 0.04, roofZ, f.W * 0.66, 0.06, 0.26, charcoal);
  const red = new MeshData().box(-f.W * 0.17, roof + 0.11, roofZ, f.W * 0.3, 0.09, 0.22, 0xe0302a);
  const blue = new MeshData().box(f.W * 0.17, roof + 0.11, roofZ, f.W * 0.3, 0.09, 0.22, 0x2f6bf0);
  // Unlit, the lenses still show in the body, a little darker.
  m.box(-f.W * 0.17, roof + 0.105, roofZ, f.W * 0.29, 0.08, 0.21, 0x8a2420);
  m.box(f.W * 0.17, roof + 0.105, roofZ, f.W * 0.29, 0.08, 0.21, 0x1f3f8a);
  return { red, blue };
}

// ---------------------------------------------------------------------------------------------
// Planes
// ---------------------------------------------------------------------------------------------

type Station = [z: number, bottom: number, top: number, halfWidth: number];

/**
 * Twelve-point fuselage section. Sides: 0–1 lower left, 2 left stripe band, 3 upper left,
 * 4 left shoulder, 5 top, 6 right shoulder, 7 upper right, 8 right stripe band, 9–10 lower
 * right, 11 belly.
 */
function section([z, yb, yt, hw]: Station): Vec3[] {
  const h = yt - yb;
  const left: Vec3[] = [
    [-0.5 * hw, yb, z],
    [-0.92 * hw, yb + 0.2 * h, z],
    [-hw, yb + 0.42 * h, z],
    [-hw, yb + 0.6 * h, z],
    [-0.85 * hw, yb + 0.85 * h, z],
    [-0.45 * hw, yt, z],
  ];
  return [...left, ...left.map(([x, y]): Vec3 => [-x, y, z]).reverse()];
}

const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** Window decals on a fuselage side between two stations, cut into z spans. */
function sideWindows(m: MeshData, a: Station, b: Station, spans: [number, number][], y0: number, y1: number) {
  const ra = section(a),
    rb = section(b);
  for (const [lo, hi, outward] of [
    [3, 4, -1],
    [8, 7, 1],
  ] as const) {
    for (const [z0, z1] of spans) {
      const t0 = (z0 - a[0]) / (b[0] - a[0]),
        t1 = (z1 - a[0]) / (b[0] - a[0]);
      const quad: Vec3[] = [
        lerp3(ra[lo], rb[lo], t0),
        lerp3(ra[lo], rb[lo], t1),
        lerp3(ra[hi], rb[hi], t1),
        lerp3(ra[hi], rb[hi], t0),
      ];
      const facing = orientToward(quad, [outward * 10, (y0 + y1) / 2, (z0 + z1) / 2]);
      m.paintedPolygon(insetPolygon(facing, 0.035, 0.008), glass, y0, y1);
    }
  }
}

/** An airfoil section in the (z, y) plane at span position x. */
function airfoil(x: number, le: number, te: number, y: number, t: number): Vec3[] {
  const c = te - le;
  return [
    [x, y, le],
    [x, y - 0.4 * t, le + 0.15 * c],
    [x, y - 0.32 * t, le + 0.6 * c],
    [x, y + 0.04 * t, te],
    [x, y + 0.42 * t, le + 0.6 * c],
    [x, y + 0.6 * t, le + 0.2 * c],
  ];
}

/** A symmetric fin section in the (z, x) plane at height y. */
function finSection(y: number, le: number, te: number, t: number): Vec3[] {
  const mid = le + (te - le) * 0.3;
  return [
    [0, y, le],
    [t / 2, y, mid],
    [0, y, te],
    [-t / 2, y, mid],
  ];
}

function instrumentPanel(m: MeshData, eye: Vec3, z: number, top: number, half: number) {
  const cx = Math.max(-half + 0.17, Math.min(half - 0.17, eye[0]));
  m.box(0, top - 0.13, z, half * 2, 0.26, 0.12, interior);
  m.box(0, top + 0.012, z - 0.02, half * 2 + 0.04, 0.024, 0.16, 0x252628);
  for (const row of [0, 1])
    for (const dx of [-0.13, -0.065, 0, 0.065, 0.13])
      m.box(cx + dx, top - 0.05 - row * 0.07, z + 0.065, 0.05, 0.05, 0.012, row && dx === 0 ? 0x9fd0e0 : gauge);
}

function cessna(spec: PlaneSpec): VehicleModel {
  const m = new MeshData();
  const paint = spec.paint,
    trimColor = spec.trim;
  const y0 = 0.4,
    y1 = 2.5;
  const stations: Station[] = [
    [-2.95, 0.86, 1.42, 0.3],
    [-2.6, 0.74, 1.52, 0.46],
    [-1.65, 0.68, 1.58, 0.54],
    [-1.05, 0.66, 2.0, 0.56],
    [0.5, 0.68, 1.98, 0.56],
    [1.1, 0.74, 1.7, 0.48],
    [2.6, 1.0, 1.64, 0.32],
    [4.1, 1.25, 1.56, 0.16],
    [4.75, 1.36, 1.5, 0.06],
  ];
  m.tube(
    stations.map(section),
    (segment, side) => {
      if (segment === 2 && side >= 4 && side <= 6) return glass;
      if (segment === 4 && side === 5) return glass;
      if (side === 2 || side === 8) return trimColor;
      if (segment === 0 && (side === 1 || side === 9)) return 0x3a3d40; // cowl intake shadow
      return paint;
    },
    { y0, y1 },
  );
  sideWindows(m, stations[3], stations[4], [
    [-0.98, -0.28],
    [-0.18, 0.44],
  ], 1.3, 2.0);
  sideWindows(m, stations[4], stations[5], [[0.58, 1.0]], 1.3, 2.0);
  // High wing with a little dihedral, tapered outboard.
  const wingAt = (x: number) => {
    const ax = Math.abs(x);
    const t = Math.max(0, (ax - 2.6) / 2.9);
    return airfoil(x, -1.12 + 0.17 * t, 0.5 - 0.33 * t, spec.wingHeight + 0.025 * Math.max(0, ax - 0.6), 0.2 - 0.08 * t);
  };
  const half = spec.wingspan / 2;
  m.tube([wingAt(-half), wingAt(-2.6), wingAt(2.6), wingAt(half)], (segment, side) =>
    segment !== 1 && side >= 4 && segment >= 0 && segment <= 2 ? { bottom: paint, top: 0xffffff } : paint,
  { y0, y1 });
  // Wingtip nav lights: red left, green right.
  const tipY = spec.wingHeight + 0.025 * (half - 0.6);
  m.box(-half + 0.04, tipY, -0.85, 0.08, 0.06, 0.12, 0xd8342c);
  m.box(half - 0.04, tipY, -0.85, 0.08, 0.06, 0.12, 0x2fae55);
  // Trim stripe near each tip.
  for (const sign of [-1, 1]) m.box(sign * (half - 0.6), tipY + 0.035, -0.4, 0.3, 0.12, 1.1, trimColor);
  // Wing struts.
  for (const sign of [-1, 1])
    m.cylinder([sign * 0.52, 0.9, -0.15], [sign * 2.55, spec.wingHeight - 0.05, -0.62], 0.04, 0.035, 5, paint);
  // Tail: stabilizer and swept fin.
  const stab = (x: number) => {
    const t = Math.abs(x) / 1.7;
    return airfoil(x, 3.95 + 0.2 * t, 4.95 - 0.1 * t, 1.42, 0.09 - 0.03 * t);
  };
  m.tube([stab(-1.7), stab(0), stab(1.7)], paint, { y0, y1 });
  m.tube(
    [finSection(1.4, 3.2, 4.98, 0.12), finSection(1.75, 3.85, 4.98, 0.11), finSection(spec.height, 4.45, 4.92, 0.06)],
    (segment) => (segment === 1 ? { bottom: paint, top: trimColor } : paint),
    { y0, y1 },
  );
  // Landing gear: spring-steel legs with wheel pants, and a nose strut.
  const [nose, left] = spec.gear;
  const r = spec.wheelRadius;
  for (const sign of [-1, 1]) {
    const x = sign * Math.abs(left[0]);
    m.cylinder([sign * 0.4, 0.72, left[2]], [x - sign * 0.1, r, left[2]], 0.04, 0.035, 5, paint);
    m.blob(x, r + 0.05, left[2] - 0.03, 0.11, 0.2, 0.42, paint, 6);
    m.box(x, r + 0.14, left[2] - 0.03, 0.225, 0.05, 0.5, trimColor);
  }
  m.cylinder([0, 0.75, nose[2]], [0, r, nose[2]], 0.045, 0.04, 5, steel);
  m.blob(0, r + 0.05, nose[2] - 0.02, 0.1, 0.19, 0.36, paint, 6);
  // Cabin floor and instrument panel with a yoke for the pilot.
  m.polygon(
    orientToward(
      [
        [-0.48, 0.92, -1.5],
        [0.48, 0.92, -1.5],
        [0.48, 0.92, 0.5],
        [-0.48, 0.92, 0.5],
      ],
      [0, 2, 0],
    ),
    interior,
  );
  const [ex, , ez] = spec.eye;
  instrumentPanel(m, spec.eye, -1.3, 1.55, 0.5);
  m.cylinder([ex, 1.42, -1.2], [ex, 1.42, ez - 0.45], 0.02, 0.02, 5, 0x4a4d50);
  m.box(ex, 1.42, ez - 0.45, 0.32, 0.04, 0.04, 0x26282a);
  for (const dx of [-0.15, 0.15]) m.box(ex + dx, 1.48, ez - 0.45, 0.04, 0.12, 0.04, 0x26282a);
  // Propeller: two pitched, white-tipped blades and the spinner.
  const blade = new MeshData()
    .box(0, 0.5, 0, 0.15, 0.86, 0.035, 0x3a3d40, [0.65, 1])
    .box(0, 0.88, 0, 0.1, 0.09, 0.036, 0xf3f1ea);
  const pitched = new MeshData().append(blade, ...turn('y', 0.35));
  // Two blades: the second is the first turned half a revolution about the hub.
  const props = new MeshData().append(pitched).append(pitched, ...turn('z', Math.PI));
  props.cone([0, 0, 0.12], [0, 0, -0.3], 0.19, 8, paint);
  return {
    body: m,
    wheel: wheelMesh(r, 0.13, 0xe6e6e2),
    wheels: gearMounts(spec),
    propeller: { mesh: props, hub: spec.propeller! },
  };
}

function a37(spec: PlaneSpec): VehicleModel {
  const m = new MeshData();
  const paint = spec.paint,
    camo = spec.trim,
    belly = 0xb9bdb2;
  const y0 = 0.4,
    y1 = 2.5;
  const stations: Station[] = [
    [-4.15, 1.42, 1.5, 0.03],
    [-3.75, 1.22, 1.62, 0.26],
    [-3.0, 1.02, 1.74, 0.46],
    [-2.2, 0.92, 1.77, 0.58],
    [-0.7, 0.82, 1.78, 0.68],
    [0.6, 0.8, 1.78, 0.64],
    [1.9, 0.88, 1.62, 0.52],
    [3.2, 1.05, 1.52, 0.38],
    [4.4, 1.28, 1.5, 0.2],
    [4.78, 1.36, 1.48, 0.07],
  ];
  m.tube(
    stations.map(section),
    (segment, side) => {
      if (segment === 0) return 0x5d635a;
      if (segment === 2 && side >= 4 && side <= 6) return 0x2a2d2a; // anti-glare panel
      if (segment === 3 && side >= 4 && side <= 6) return 0x4f554c; // cockpit tub under the canopy
      if (side === 11 || side === 0 || side === 10) return belly;
      if (side >= 4 && side <= 6) return camo;
      if ((side === 3 || side === 7) && segment % 2 === 1) return camo;
      return paint;
    },
    { y0, y1 },
  );
  // Bubble canopy over the side-by-side cockpit, with a frame bow.
  const canopy = (z: number, w: number, h: number, scale = 1): Vec3[] =>
    Array.from({ length: 7 }, (_, k) => {
      const a = (Math.PI * k) / 6;
      return [-Math.cos(a) * w * scale, 1.74 + Math.sin(a) * h * scale, z];
    });
  m.tube(
    [canopy(-2.3, 0.4, 0.12), canopy(-1.95, 0.56, 0.46), canopy(-1.45, 0.62, 0.58), canopy(-0.95, 0.58, 0.52), canopy(-0.55, 0.36, 0.16)],
    (_, side) => (side === 6 ? interior : glass),
    { y0: 1.74, y1: 2.32 },
  );
  m.tube([canopy(-1.98, 0.565, 0.47, 1.02), canopy(-1.92, 0.57, 0.48, 1.02)], 0x3c4238, { caps: false });
  // Straight wing at the spec height, with tip tanks.
  const half = spec.wingspan / 2;
  const tankX = half - 0.27;
  const wingAt = (x: number) => {
    const t = Math.max(0, (Math.abs(x) - 0.7) / (tankX - 0.7));
    return airfoil(x, -0.75 + 0.3 * t, 1.35 - 0.45 * t, spec.wingHeight - 0.07 + 0.12 * t, 0.26 - 0.12 * t);
  };
  m.tube([wingAt(-tankX), wingAt(-0.7), wingAt(0.7), wingAt(tankX)], (segment, side) =>
    segment >= 0 && segment <= 2 && side >= 4 ? (segment === 1 ? paint : camo) : segment === -1 || segment === 3 ? paint : belly,
  { y0, y1 });
  const tipY = spec.wingHeight + 0.05;
  for (const sign of [-1, 1]) {
    const tank: [number, number][] = [
      [-1.75, 0.02],
      [-1.35, 0.17],
      [-0.8, 0.26],
      [1.0, 0.26],
      [1.7, 0.15],
      [2.05, 0.03],
    ];
    m.tube(
      tank.map(([z, r]) =>
        Array.from({ length: 8 }, (_, i): Vec3 => {
          const a = (Math.PI * 2 * i) / 8;
          return [sign * tankX + Math.cos(a) * r, tipY + Math.sin(a) * r, z];
        }),
      ),
      (segment) => (segment === 0 ? 0x3c4238 : paint),
      { y0, y1 },
    );
  }
  // Engine nacelles in the wing roots: dark intakes at the front, nozzles at the exhausts.
  for (const ex of spec.exhausts ?? []) {
    const [x, y, z] = ex;
    const ring = (zz: number, r: number) =>
      Array.from({ length: 8 }, (_, i): Vec3 => {
        const a = (Math.PI * 2 * i) / 8 + Math.PI / 8;
        return [x + Math.cos(a) * r, y + Math.sin(a) * r, zz];
      });
    m.tube([ring(-0.95, 0.3), ring(-0.6, 0.34), ring(z - 0.5, 0.3), ring(z - 0.02, 0.24)], paint, { y0, y1 });
    m.cylinder([x, y, -0.93], [x, y, -0.98], 0.24, 0.24, 8, 0x1e2022);
    m.cylinder([x, y, z - 0.08], [x, y, z], 0.21, 0.19, 8, 0x45484a);
    m.cylinder([x, y, z - 0.01], [x, y, z + 0.005], 0.15, 0.15, 8, 0x111213);
  }
  // Tail.
  const stab = (x: number) => {
    const t = Math.abs(x) / 2.1;
    return airfoil(x, 3.85 + 0.3 * t, 4.75 - 0.1 * t, 1.95, 0.1 - 0.04 * t);
  };
  m.tube([stab(-2.1), stab(0), stab(2.1)], (_, side) => (side >= 4 ? camo : paint), { y0, y1 });
  m.tube(
    [finSection(1.45, 2.9, 4.78, 0.16), finSection(1.75, 3.45, 4.78, 0.14), finSection(spec.height, 4.15, 4.62, 0.08)],
    (segment) => (segment === 1 ? camo : paint),
    { y0, y1 },
  );
  // Landing gear: legs and doors that fold up, the mains inward into the wing roots and the
  // nose leg forward into the nose.
  const r = spec.wheelRadius;
  const [nose, left] = spec.gear;
  const gear: NonNullable<VehicleModel['gear']> = [];
  {
    const pivot: Vec3 = [0, 1.25, nose[2]];
    const leg = new MeshData();
    leg.cylinder([0, 0, 0], [0, r + 0.25 - pivot[1], 0], 0.05, 0.05, 6, steel);
    for (const sign of [-1, 1]) leg.box(sign * 0.09, r + 0.15 - pivot[1], 0, 0.03, 0.34, 0.08, steel);
    leg.box(0.0, 0.62 - pivot[1], -0.35, 0.03, 0.3, 0.5, belly);
    gear.push({ mesh: leg, pivot, axis: [1, 0, 0], angle: Math.PI / 2 });
  }
  for (const sign of [-1, 1]) {
    const x = sign * Math.abs(left[0]);
    const pivot: Vec3 = [x, spec.wingHeight - 0.05, left[2]];
    const leg = new MeshData();
    leg.cylinder([-sign * 0.13, -0.07, 0], [-sign * 0.13, r - pivot[1], 0], 0.05, 0.05, 6, steel);
    leg.box(-sign * 0.1, r - pivot[1], 0, 0.1, 0.05, 0.05, steel);
    leg.box(-sign * 0.24, 0.55 - pivot[1], 0, 0.03, 0.42, 0.62, belly);
    gear.push({ mesh: leg, pivot, axis: [0, 0, 1], angle: (-sign * Math.PI) / 2 });
  }
  // Cockpit: panel ahead of both seats and a stick for the pilot.
  instrumentPanel(m, spec.eye, -2.2, 1.86, 0.34);
  // Pitot boom on the nose.
  m.cylinder([0, 1.46, -4.05], [0, 1.46, -4.15 - 0.0], 0.02, 0.01, 4, steel);
  return { body: m, wheel: wheelMesh(r, 0.16, 0xd0d3cc), wheels: gearMounts(spec), gear };
}

/**
 * The F-16 Fighting Falcon (specs/39-military-vehicles.md#the-f-16): a slim fuselage over a chin
 * intake, a bubble canopy far forward, leading-edge extensions blending into a cropped-delta
 * wing with a Sidewinder on each tip, one tall fin, all-moving tailplanes and a single nozzle.
 */
function f16(spec: PlaneSpec): VehicleModel {
  const m = new MeshData();
  const paint = spec.paint,
    dark = spec.trim,
    radome = 0x7d858a;
  const y0 = 0.9,
    y1 = 3.2;
  const nose = -spec.length / 2 + 0.1,
    tail = spec.length / 2;
  const stations: Station[] = [
    [nose, 2.0, 2.08, 0.03],
    [nose + 0.6, 1.86, 2.26, 0.24],
    [-5.8, 1.78, 2.42, 0.43],
    [-4.6, 1.58, 2.6, 0.56],
    [-3.4, 1.52, 2.62, 0.66],
    [-2.0, 1.48, 2.6, 0.84],
    [0.0, 1.48, 2.56, 0.92],
    [2.5, 1.52, 2.5, 0.88],
    [5.0, 1.56, 2.49, 0.74],
    [6.8, 1.6, 2.44, 0.6],
    [tail - 0.1, 1.62, 2.4, 0.5],
  ];
  m.tube(
    stations.map(section),
    (segment, side) => {
      if (segment === 0) return radome;
      if (segment === 9) return 0x3b3e40; // the nozzle's petals
      if (side >= 4 && side <= 6 && segment === 1) return 0x2e3133; // anti-glare panel
      return side === 11 || side === 0 || side === 10 ? shade(paint, 0.05) : paint;
    },
    { y0, y1 },
  );
  // The nozzle's dark mouth.
  m.cylinder([0, 2.01, tail - 0.12], [0, 2.01, tail - 0.1], 0.42, 0.42, 10, 0x141516);
  // The chin intake under the fuselage, its mouth dark.
  const intake = (z: number, top: number, bottom: number, hw: number): Vec3[] => [
    [-hw, top, z],
    [-hw, bottom + 0.12, z],
    [-hw * 0.7, bottom, z],
    [hw * 0.7, bottom, z],
    [hw, bottom + 0.12, z],
    [hw, top, z],
  ];
  m.tube([intake(-4.3, 1.62, 0.98, 0.56), intake(-3.0, 1.56, 0.98, 0.58), intake(1.5, 1.52, 1.12, 0.56), intake(3.0, 1.56, 1.4, 0.4)], dark, { y0, y1 });
  m.box(0, 1.3, -4.29, 0.95, 0.5, 0.02, 0x121314);
  // The bubble canopy far forward, and its frame behind it.
  const canopy = (z: number, w: number, h: number): Vec3[] =>
    Array.from({ length: 7 }, (_, k) => {
      const a = (Math.PI * k) / 6;
      return [-Math.cos(a) * w, 2.52 + Math.sin(a) * h, z];
    });
  m.tube([canopy(-5.7, 0.12, 0.08), canopy(-5.2, 0.38, 0.4), canopy(-4.5, 0.48, 0.58), canopy(-3.7, 0.46, 0.55), canopy(-3.0, 0.3, 0.3)], (_, side) => (side === 6 ? interior : glass), { y0: 2.52, y1: 3.15 });
  // The spine behind the canopy, down to the fin.
  m.box(0, 2.62, -0.8, 0.5, 0.22, 4.4, paint, [1, 0.8]);
  // Leading-edge extensions from the canopy back to the wing.
  const lex = (x: number) => airfoil(x, -4.2 + 2.4 * (Math.abs(x) / 1.4), 0.2, 2.02, 0.06);
  m.tube([lex(-1.4), lex(-0.6), lex(0.6), lex(1.4)], paint, { y0, y1 });
  // The cropped-delta wing at the spec height: swept leading edge, straight trailing edge.
  const tipX = 4.6;
  const wingAt = (x: number) => {
    const t = Math.max(0, (Math.abs(x) - 0.9) / (tipX - 0.9));
    return airfoil(x, -1.0 + 3.0 * t, 3.0 + 0.2 * t, spec.wingHeight - 0.04 * t, 0.2 - 0.12 * t);
  };
  m.tube([wingAt(-tipX), wingAt(-0.9), wingAt(0.9), wingAt(tipX)], (_, side) => (side >= 4 ? paint : shade(paint, 0.05)), { y0, y1 });
  // Wingtip rails, each with a Sidewinder: a slim body, a dark seeker, fins at its tail.
  for (const [x, y, z] of spec.fighter!.rails) {
    // The launcher rail along the wingtip, out to the missile.
    m.box(Math.sign(x) * 4.75, y, 2.5, 0.27, 0.07, 1.4, dark);
    m.cylinder([x, y, z + 0.08], [x, y, z + 2.9], 0.065, 0.065, 8, 0xe4e6e2);
    m.cylinder([x, y, z], [x, y, z + 0.08], 0.03, 0.065, 8, 0x3a3c3e);
    for (const dy of [-1, 1]) m.box(x, y + dy * 0.1, z + 2.7, 0.015, 0.14, 0.3, 0xcfd2cf);
    for (const dy of [-1, 1]) m.box(x, y + dy * 0.08, z + 0.5, 0.015, 0.1, 0.16, 0xcfd2cf);
  }
  // All-moving tailplanes.
  const stab = (x: number) => {
    const t = Math.abs(x) / 2.75;
    return airfoil(x, 5.5 + 1.3 * t, 7.4 + 0.05 * t, 1.92, 0.1 - 0.05 * t);
  };
  m.tube([stab(-2.75), stab(-0.7), stab(0.7), stab(2.75)], paint, { y0, y1 });
  // The fin, up to the airplane's full height, with a dark tip.
  m.tube(
    [finSection(2.4, 4.4, 7.2, 0.22), finSection(3.6, 5.5, 7.25, 0.16), finSection(spec.height - 0.15, 6.5, 7.3, 0.1), finSection(spec.height, 6.6, 7.3, 0.08)],
    (segment) => (segment === 2 ? dark : paint),
    { y0, y1: 5 },
  );
  // The Vulcan's port on the left wing root.
  const [gx, gy, gz] = spec.fighter!.gun;
  m.cylinder([gx, gy, gz + 0.3], [gx, gy, gz], 0.06, 0.06, 6, 0x1c1d1e);
  // Landing gear: the nose leg folds back under the intake, the mains forward into the fuselage.
  const r = spec.wheelRadius;
  const [noseGear, left] = spec.gear;
  const gear: NonNullable<VehicleModel['gear']> = [];
  {
    const pivot: Vec3 = [0, 1.0, noseGear[2]];
    const leg = new MeshData();
    leg.cylinder([0, 0, 0], [0, r + 0.2 - pivot[1], 0], 0.06, 0.06, 6, steel);
    for (const sign of [-1, 1]) leg.box(sign * 0.1, r + 0.12 - pivot[1], 0, 0.03, 0.3, 0.08, steel);
    gear.push({ mesh: leg, pivot, axis: [1, 0, 0], angle: -Math.PI / 2 });
  }
  for (const sign of [-1, 1]) {
    const x = sign * Math.abs(left[0]);
    const pivot: Vec3 = [x * 0.6, 1.45, left[2]];
    const leg = new MeshData();
    leg.cylinder([0, 0, 0], [x - pivot[0], r - pivot[1], 0], 0.07, 0.07, 6, steel);
    leg.box(x - pivot[0] - sign * 0.12, r - pivot[1], 0, 0.1, 0.06, 0.06, steel);
    leg.box(sign * 0.08, 0.9 - pivot[1], 0, 0.03, 0.7, 0.7, shade(paint, 0.05));
    gear.push({ mesh: leg, pivot, axis: [0, 0, 1], angle: (-sign * Math.PI) / 2 });
  }
  // Cockpit: the panel ahead of the pilot.
  instrumentPanel(m, spec.eye, -5.0, 2.62, 0.36);
  // Pitot boom on the nose.
  m.cylinder([0, 2.04, nose], [0, 2.04, -spec.length / 2], 0.02, 0.01, 4, steel);
  return { body: m, wheel: wheelMesh(r, 0.2, 0xd0d3cc), wheels: gearMounts(spec), gear };
}

function gearMounts(spec: PlaneSpec): WheelMount[] {
  return spec.gear.map((g, i) => ({
    position: [g[0], g[1] + spec.wheelRadius, g[2]] as Vec3,
    radius: spec.wheelRadius,
    steer: i === 0,
  }));
}

/**
 * The C-130 Hercules: a high wing with four turboprops, a hold through the fuselage, and a
 * ramp under the upswept tail. The fuselage ends open at the ramp's hinge; the tail boom
 * above it carries the fin and stabilizer.
 */
function hercules(spec: PlaneSpec): VehicleModel {
  const m = new MeshData();
  const paint = spec.paint,
    dark = spec.trim;
  const hold = spec.hold!,
    rampLength = spec.ramp!.length;
  const y0 = 0.5,
    y1 = spec.height;
  const nose = -spec.length / 2,
    tail = spec.length / 2;
  // Main fuselage: the nose with its cockpit, then the long, boxy hold to the ramp's hinge.
  // Open behind (the hold's door), so the nose closes to a point instead of a cap.
  const main: Station[] = [
    [nose - 0.12, 2.45, 2.55, 0.02],
    [nose, 1.9, 3.1, 0.45],
    [nose + 0.7, 1.15, 3.9, 1.35],
    [nose + 1.9, 0.85, 4.45, 1.9],
    [nose + 3.6, 0.72, 4.8, 2.12],
    [hold.front, 0.7, 4.9, 2.15],
    [hold.back, 0.7, 4.9, 2.15],
  ];
  m.tube(
    main.map(section),
    (segment, side) => {
      if (segment === 2 && side >= 3 && side <= 7) return glass;
      if (segment === 1 && side === 11) return dark;
      return paint;
    },
    { y0, y1, caps: false },
  );
  // The tail boom, rising from above the ramp's opening to the fin.
  const boom: Station[] = [
    [hold.back, 3.35, 4.9, 2.15],
    [hold.back + 3.4, 3.65, 5.1, 1.7],
    [tail - 1.9, 4.4, 5.4, 0.9],
    [tail, 4.9, 5.55, 0.32],
    [tail + 0.1, 5.2, 5.25, 0.02],
  ];
  // Open at the front, over the hold's door; closed to a point at the tail.
  m.tube(boom.map(section), paint, { y0, y1, caps: false });
  // Fair the outer sides of the upswept tail around the closed ramp.
  // The central opening and the entire ramp sweep stay clear.
  for (const sign of [-1, 1]) {
    const panel: Vec3[] = [
      [sign * 1.98, hold.floor, hold.back - 0.02],
      [sign * 1.98, 3.85, hold.back - 0.02],
      [sign * 1.65, 3.8, hold.back + 3.45],
    ];
    m.polygon(panel, paint);
    m.polygon([...panel].reverse(), paint);
  }
  // Inside the hold: floor, walls, ceiling and the bulkhead behind the cockpit, facing in.
  const w = hold.width / 2,
    f = hold.floor,
    ceiling = 4.55;
  const inward = (pts: Vec3[]) => orientToward(pts, [0, (f + ceiling) / 2, (hold.front + hold.back) / 2]);
  m.polygon(
    inward([
      [-w, f, hold.front],
      [w, f, hold.front],
      [w, f, hold.back + 0.05],
      [-w, f, hold.back + 0.05],
    ]),
    0x4a4f53,
  );
  for (const side of [-1, 1])
    m.polygon(
      inward([
        [side * w, f, hold.front],
        [side * w, ceiling, hold.front],
        [side * w, ceiling, hold.back],
        [side * w, f, hold.back],
      ]),
      0x6c7378,
    );
  m.polygon(
    inward([
      [-w, ceiling, hold.front],
      [w, ceiling, hold.front],
      [w, ceiling, hold.back],
      [-w, ceiling, hold.back],
    ]),
    0x5d6469,
  );
  m.polygon(
    inward([
      [-w, f, hold.front],
      [w, f, hold.front],
      [w, ceiling, hold.front],
      [-w, ceiling, hold.front],
    ]),
    0x50575c,
  );
  // Tie-down rails along the floor.
  for (const x of [-w + 0.3, w - 0.3]) m.box(x, f + 0.03, (hold.front + hold.back) / 2, 0.08, 0.06, hold.back - hold.front, 0x8a9094);
  // Wing: straight, with a little taper toward the tips.
  const half = spec.wingspan / 2;
  const wingAt = (x: number) => {
    const t = Math.abs(x) / half;
    return airfoil(x, -3.2 + 0.9 * t, 1.1 - 0.6 * t, spec.wingHeight + 0.15 * t, 0.55 - 0.25 * t);
  };
  m.tube([wingAt(-half), wingAt(-2), wingAt(2), wingAt(half)], (_segment, side) => (side >= 4 ? { bottom: paint, top: shade(paint, 1.08) } : paint), {
    y0,
    y1,
  });
  // Four engine nacelles under the wing's leading edge.
  for (const [hx, hy, hz] of spec.propellers!) {
    m.cylinder([hx, hy, hz + 0.25], [hx, hy - 0.15, hz + 5.2], 0.55, 0.42, 8, paint);
    m.cone([hx, hy, hz + 0.25], [hx, hy, hz - 0.45], 0.42, 8, dark);
    m.box(hx, hy - 0.55, hz + 1.6, 0.5, 0.25, 1.6, dark);
  }
  // Horizontal stabilizer and the tall fin.
  const stab = (x: number) => {
    const t = Math.abs(x) / 8;
    return airfoil(x, tail - 4.4 + 1.2 * t, tail - 0.6 - 0.2 * t, 5.35, 0.3 - 0.12 * t);
  };
  m.tube([stab(-8), stab(0), stab(8)], paint, { y0, y1 });
  m.tube(
    [finSection(5.3, tail - 5.6, tail - 0.4, 0.4), finSection(8.5, tail - 3.6, tail - 0.5, 0.32), finSection(spec.height, tail - 2.0, tail - 0.6, 0.22)],
    paint,
    { y0, y1 },
  );
  // Sponsons along the lower fuselage, where the main gear folds.
  const [noseGear, mainGear] = spec.gear;
  const r = spec.wheelRadius;
  // The main wheels swing forward and up into the sponsons; the nose leg folds forward.
  const gear: NonNullable<VehicleModel['gear']> = [];
  {
    const pivot: Vec3 = [0, 1.6, noseGear[2]];
    const leg = new MeshData().cylinder([0, 0, 0], [0, r - pivot[1], 0], 0.12, 0.1, 6, steel);
    gear.push({ mesh: leg, pivot, axis: [1, 0, 0], angle: Math.PI / 2 });
  }
  for (const sign of [-1, 1]) {
    m.box(sign * 2.35, 1.4, mainGear[2] + 0.2, 0.8, 1.5, 6.5, paint);
    const pivot: Vec3 = [sign * Math.abs(mainGear[0]), 1.5, mainGear[2] - 1.1];
    const leg = new MeshData()
      .box(sign * 0.05, r + 0.25 - pivot[1], 1.1, 0.3, 0.5, 0.4, steel)
      .cylinder([sign * 0.05, 0, 0], [sign * 0.05, r + 0.4 - pivot[1], 1.1], 0.09, 0.09, 6, steel);
    gear.push({ mesh: leg, pivot, axis: [1, 0, 0], angle: (-40 * Math.PI) / 180 });
  }
  // Cockpit: panel and yoke for the pilot, behind the windows.
  const [ex, , ez] = spec.eye;
  instrumentPanel(m, spec.eye, ez - 0.9, 3.75, 1.1);
  m.cylinder([ex, 3.55, ez - 0.8], [ex, 3.55, ez - 0.45], 0.03, 0.03, 5, 0x4a4d50);
  m.box(ex, 3.55, ez - 0.45, 0.36, 0.05, 0.05, 0x26282a);
  // Four broad blades with dark tips.
  const blade = new MeshData().box(0, 1.05, 0, 0.32, 1.9, 0.06, 0x2e3134, [0.6, 1]).box(0, 1.95, 0, 0.22, 0.14, 0.061, 0xf2c230);
  const pitched = new MeshData().append(blade, ...turn('y', 0.3));
  const props = new MeshData();
  for (let k = 0; k < 4; k++) props.append(pitched, ...turn('z', (k * Math.PI) / 2));
  props.cone([0, 0, 0.2], [0, 0, -0.5], 0.36, 8, dark);
  // The ramp, lying back from its hinge, with low side rails.
  const ramp = new MeshData();
  ramp.box(0, -0.06, rampLength / 2, w * 2, 0.12, rampLength, 0x4a4f53);
  ramp.box(0, -0.13, rampLength / 2, w * 2 + 0.1, 0.02, rampLength, paint);
  for (const side of [-1, 1]) ramp.box(side * (w - 0.05), 0.12, rampLength / 2, 0.1, 0.24, rampLength, dark);
  // Shut, it rises to meet the underside of the tail boom; down, its lip rests on the ground.
  const closed = -Math.atan2(boom[1][1] - hold.floor, boom[1][0] - hold.back);
  const open = Math.asin(Math.min(1, (hold.floor - 0.02) / rampLength));
  return {
    body: m,
    wheel: wheelMesh(r, 0.4, 0x3a3d40),
    wheels: gearMounts(spec),
    propellers: { mesh: props, hubs: spec.propellers! },
    ramp: { mesh: ramp, hinge: [0, hold.floor, hold.back], closed, open },
    gear,
    ...(spec.gun ? { turret: gunshipGun(spec.gun) } : {}),
  };
}

/**
 * The AC-130's 105 mm howitzer (specs/39-military-vehicles.md#the-ac-130): a mount bulging from
 * the left side of the fuselage, and the gun, its long barrel along -z (turned out left).
 */
function gunshipGun(t: NonNullable<PlaneSpec['gun']>) {
  const steel = 0x3e4246;
  const turret = new MeshData();
  turret.cylinder([0, -0.35, 0], [0, 0.35, 0], 0.55, 0.55, 10, 0x50565c);
  const gun = new MeshData();
  gun.box(0, 0, 0.25, 0.5, 0.5, 0.9, steel);
  gun.cylinder([0, 0, -0.2], [0, 0, -t.barrel], 0.13, 0.11, 8, steel);
  gun.cylinder([0, 0, -t.barrel + 0.35], [0, 0, -t.barrel], 0.17, 0.17, 8, 0x2a2d30);
  return { mesh: turret, ring: t.ring, gun: { mesh: gun, pivot: t.gun } };
}

/** Where a floatplane's shape differs: the Super Cub's slim taildragger body, the Beaver's radial cowl. */
interface FloatplaneShape {
  stations: Station[];
  /** Which fuselage segments are the windshield and the side windows. */
  windshield: number;
  windows: [Station, Station, [number, number][], number, number][];
  wing: { le: number; te: number };
  struts: { root: Vec3; tip: Vec3 }[];
  stab: { y: number; le: number; te: number; half: number };
  fin: { le: number; te: number; topLe: number; topTe: number; t: number };
  /** Float struts land on the fuselage this far out (x) and at this height. */
  belly: { x: number; y: number };
  floatColor: Color;
  blades: number;
  bladeLength: number;
  /** A big round radial cowl in front, rather than a slim one. */
  radial?: boolean;
}

const floatplaneShapes: Record<'cub' | 'beaver', FloatplaneShape> = {
  cub: {
    stations: [
      [-2.62, 1.52, 1.92, 0.24],
      [-2.4, 1.38, 2.02, 0.36],
      [-1.75, 1.3, 2.1, 0.4],
      [-1.2, 1.3, 2.62, 0.4],
      [0.45, 1.32, 2.64, 0.38],
      [1.25, 1.45, 2.38, 0.3],
      [2.9, 1.8, 2.15, 0.15],
      [4.42, 1.89, 2.1, 0.04],
    ],
    windshield: 2,
    windows: [],
    wing: { le: -1.05, te: 0.55 },
    struts: [
      { root: [0.36, 1.36, -1.15], tip: [2.95, 2.68, -0.85] },
      { root: [0.36, 1.36, -0.95], tip: [2.95, 2.68, 0.32] },
    ],
    stab: { y: 2.05, le: 3.7, te: 4.42, half: 1.6 },
    fin: { le: 3.5, te: 4.44, topLe: 4.05, topTe: 4.4, t: 0.08 },
    belly: { x: 0.3, y: 1.32 },
    floatColor: 0xc6cbcf,
    blades: 2,
    bladeLength: 0.95,
  },
  beaver: {
    stations: [
      [-3.62, 1.92, 2.88, 0.52],
      [-3.45, 1.72, 3.02, 0.66],
      [-2.4, 1.62, 2.94, 0.66],
      [-1.95, 1.6, 3.28, 0.66],
      [-1.35, 1.58, 3.3, 0.66],
      [1.1, 1.6, 3.26, 0.63],
      [2.1, 1.76, 2.95, 0.49],
      [4.4, 2.24, 2.91, 0.24],
      [6.45, 2.78, 2.98, 0.05],
    ],
    windshield: 2,
    windows: [],
    wing: { le: -1.5, te: 0.4 },
    struts: [{ root: [0.58, 1.66, -0.7], tip: [3.3, 3.28, -0.95] }],
    stab: { y: 2.98, le: 5.4, te: 6.45, half: 2.55 },
    fin: { le: 4.7, te: 6.46, topLe: 5.75, topTe: 6.35, t: 0.12 },
    belly: { x: 0.45, y: 1.62 },
    floatColor: 0xe0ddd5,
    blades: 3,
    bladeLength: 1.3,
    radial: true,
  },
};
floatplaneShapes.cub.windows = [[floatplaneShapes.cub.stations[3], floatplaneShapes.cub.stations[4], [[-1.1, -0.2], [-0.1, 0.35]], 1.95, 2.5]];
floatplaneShapes.beaver.windows = [[floatplaneShapes.beaver.stations[4], floatplaneShapes.beaver.stations[5], [[-1.25, -0.5], [-0.35, 0.35], [0.45, 1.0]], 2.55, 3.15]];

/**
 * A high-wing floatplane, the Super Cub or the Beaver: fuselage, strut-braced wing, tail, and
 * two floats on struts with spreader bars, their keels at the model's ground.
 */
function floatplane(spec: PlaneSpec): VehicleModel {
  const shape = floatplaneShapes[spec.style as 'cub' | 'beaver'];
  const m = new MeshData();
  const paint = spec.paint,
    trimColor = spec.trim;
  const y0 = 0.5,
    y1 = spec.height;
  m.tube(
    shape.stations.map(section),
    (segment, side) => {
      if (segment === shape.windshield && side >= 4 && side <= 6) return glass;
      if (segment === shape.windshield + 1 && side === 5) return glass;
      if (side === 2 || side === 8) return trimColor;
      if (shape.radial && segment === 0) return 0x2e3033;
      return paint;
    },
    { y0, y1 },
  );
  for (const [a, b, spans, wy0, wy1] of shape.windows) sideWindows(m, a, b, spans, wy0, wy1);
  // A radial engine's round cowl, its dark front showing the cylinders' shadows.
  if (shape.radial) {
    const [z0, yb, yt] = shape.stations[0];
    const cy = (yb + yt) / 2,
      r = (yt - yb) / 2 + 0.06;
    m.cylinder([0, cy, z0 + 0.5], [0, cy, z0 - 0.02], r, r * 0.95, 12, paint);
    m.cylinder([0, cy, z0 - 0.02], [0, cy, z0 - 0.04], r * 0.82, r * 0.82, 12, 0x232426);
  }
  // The high wing, straight and with a little dihedral.
  const half = spec.wingspan / 2;
  const wingAt = (x: number) => airfoil(x, shape.wing.le, shape.wing.te, spec.wingHeight + 0.02 * Math.max(0, Math.abs(x) - 0.6), 0.18);
  m.tube([wingAt(-half), wingAt(-0.6), wingAt(0.6), wingAt(half)], (segment, side) => (segment !== 1 && side >= 4 && segment >= 0 && segment <= 2 ? { bottom: paint, top: shade(paint, 1.06) } : paint), { y0, y1 });
  // Trim on the tips, and the dark lens housings for the lights.
  const tipY = spec.wingHeight + 0.02 * (half - 0.6);
  for (const sign of [-1, 1]) m.box(sign * (half - 0.45), tipY + 0.1, (shape.wing.le + shape.wing.te) / 2, 0.6, 0.03, shape.wing.te - shape.wing.le - 0.1, trimColor);
  for (const { root, tip } of shape.struts)
    for (const sign of [-1, 1]) m.cylinder([sign * root[0], root[1], root[2]], [sign * tip[0], tip[1], tip[2]], 0.035, 0.03, 5, paint);
  // The tail: stabilizer and fin.
  const st = shape.stab;
  const stab = (x: number) => {
    const t = Math.abs(x) / st.half;
    return airfoil(x, st.le + 0.15 * t, st.te - 0.05 * t, st.y, 0.08 - 0.03 * t);
  };
  m.tube([stab(-st.half), stab(0), stab(st.half)], paint, { y0, y1 });
  const fn = shape.fin;
  m.tube(
    [finSection(st.y - 0.05, fn.le, fn.te, fn.t), finSection((st.y + spec.height) / 2, (fn.le + fn.topLe) / 2, fn.te, fn.t * 0.9), finSection(spec.height, fn.topLe, fn.topTe, fn.t * 0.6)],
    (segment) => (segment === 1 ? { bottom: paint, top: trimColor } : paint),
    { y0, y1 },
  );
  // The floats: a raised bow, a flat run to the step under the center of gravity, then an
  // afterbody that rises to the stern. Struts and spreader bars hold them under the fuselage.
  const f = spec.floats!;
  const d = f.depth,
    w = f.width / 2,
    L = f.back - f.front;
  const floatStations = (x: number): Vec3[][] =>
    (
      [
        [f.front, 0.62 * d, 0.84 * d, 0.12 * w],
        [f.front + 0.06 * L, 0.24 * d, 0.95 * d, 0.7 * w],
        [f.front + 0.18 * L, 0.02 * d, d, w],
        [-0.02, 0, d, w],
        [0.02, 0.1 * d, d, 0.97 * w],
        [f.back - 0.3 * L, 0.32 * d, 0.97 * d, 0.75 * w],
        [f.back, 0.66 * d, 0.86 * d, 0.12 * w],
      ] as Station[]
    ).map((station) => section(station).map(([sx, sy, sz]): Vec3 => [sx + x, sy, sz]));
  for (const sign of [-1, 1]) {
    const x = sign * f.x;
    m.tube(floatStations(x), (segment, side) => (side >= 4 && side <= 6 ? shade(shape.floatColor, 0.92) : segment === 0 ? trimColor : shape.floatColor), { y0: 0, y1: d });
    // Float struts up to the fuselage, fore and aft, and a diagonal brace.
    for (const z of [f.front + 0.33 * L, f.front + 0.62 * L])
      m.cylinder([x, d, z], [sign * shape.belly.x, shape.belly.y, z], 0.04, 0.035, 5, steel);
    m.cylinder([x, d, f.front + 0.33 * L], [sign * shape.belly.x, shape.belly.y, f.front + 0.62 * L], 0.03, 0.03, 5, steel);
    // A water rudder hinged at each stern.
    m.box(x, 0.48 * d, f.back + 0.08, 0.03, 0.32 * d, 0.22, trimColor);
  }
  for (const z of [f.front + 0.33 * L, f.front + 0.62 * L]) m.cylinder([-f.x, d * 0.9, z], [f.x, d * 0.9, z], 0.03, 0.03, 5, steel);
  // Cockpit: a panel and a stick for the pilot.
  const [ex, ey, ez] = spec.eye;
  const panelZ = ez - 0.6;
  instrumentPanel(m, spec.eye, panelZ, ey - 0.15, shape.stations[3][3] - 0.05);
  m.cylinder([ex, ey - 0.9, ez - 0.3], [ex, ey - 0.45, ez - 0.35], 0.02, 0.02, 5, 0x26282a);
  // The propeller: pitched blades and a spinner.
  const r = shape.bladeLength;
  const blade = new MeshData().box(0, r * 0.52, 0, 0.14, r * 0.92, 0.035, 0x3a3d40, [0.65, 1]).box(0, r * 0.95, 0, 0.1, r * 0.1, 0.036, 0xf3f1ea);
  const pitched = new MeshData().append(blade, ...turn('y', 0.35));
  const props = new MeshData();
  for (let k = 0; k < shape.blades; k++) props.append(pitched, ...turn('z', (k * 2 * Math.PI) / shape.blades));
  props.cone([0, 0, 0.12], [0, 0, -0.32], shape.radial ? 0.24 : 0.17, 8, shape.radial ? 0x2e3033 : paint);
  return {
    body: m,
    wheel: wheelMesh(spec.wheelRadius, 0.1, steel),
    wheels: [],
    propeller: { mesh: props, hub: spec.propeller! },
  };
}

/**
 * The MD 500: an egg-shaped cabin under a big bubble windshield, a slim tail boom with a
 * stabilizer between little end fins, a fin above and below, skids on two cross tubes, a
 * five-bladed main rotor and a two-bladed tail rotor on the left.
 */
function md500(spec: PlaneSpec): VehicleModel {
  const m = new MeshData();
  const paint = spec.paint,
    trimColor = spec.trim;
  const rotor = spec.rotor!;
  const y0 = 0.5,
    y1 = spec.height;
  const stations: Station[] = [
    [-1.98, 0.98, 1.12, 0.08],
    [-1.82, 0.72, 1.52, 0.44],
    [-1.42, 0.58, 1.84, 0.66],
    [-0.8, 0.55, 1.98, 0.72],
    [0.0, 0.55, 2.0, 0.72],
    [0.6, 0.6, 1.95, 0.66],
    [1.15, 0.85, 1.85, 0.48],
    [1.45, 1.15, 1.7, 0.25],
  ];
  m.tube(
    stations.map(section),
    (segment, side) => {
      // The bubble: everything forward but the belly is glass.
      if (segment <= 1 && side >= 1 && side <= 10) return glass;
      if (segment === 2 && side >= 3 && side <= 7) return glass;
      // Door windows.
      if (segment === 3 && (side === 3 || side === 7)) return glass;
      if (side === 2 || side === 8) return trimColor;
      return paint;
    },
    { y0, y1 },
  );
  // The engine fairing behind the mast, and the mast up to the rotor hub.
  const [hx, hy, hz] = rotor.hub;
  m.box(0, 2.06, 0.15, 0.7, 0.16, 1.2, paint);
  m.cylinder([hx, 2.1, hz], [hx, hy - 0.08, hz], 0.09, 0.08, 6, steel);
  // The tail boom, tapering back to the tail.
  const tailZ = rotor.tail.hub[2];
  m.cylinder([0, 1.42, 1.3], [0, 1.5, tailZ + 0.15], 0.2, 0.1, 8, paint);
  m.cylinder([0, 1.5, tailZ - 0.6], [0, 1.5, tailZ - 0.2], 0.105, 0.105, 8, trimColor);
  // The stabilizer and its end fins, where the position lights sit.
  const [tipX, tipY, tipZ] = spec.nav!.tip;
  m.box(0, tipY, tipZ, tipX * 2, 0.05, 0.38, paint);
  for (const side of [-1, 1]) m.box(side * tipX, tipY, tipZ, 0.04, 0.32, 0.36, trimColor);
  // The fin above, with the beacon on top, and the small fin below.
  m.tube([finSection(1.45, tailZ - 0.45, tailZ + 0.2, 0.07), finSection(2.0, tailZ - 0.15, tailZ + 0.18, 0.06), finSection(2.34, tailZ - 0.05, tailZ + 0.12, 0.05)], (segment) => (segment === 1 ? trimColor : paint), { y0, y1 });
  m.tube([finSection(1.0, tailZ - 0.1, tailZ + 0.2, 0.05), finSection(1.48, tailZ - 0.4, tailZ + 0.18, 0.06)], paint, { y0, y1 });
  // The tail rotor's gearbox.
  m.box(rotor.tail.hub[0] / 2, rotor.tail.hub[1], tailZ, Math.abs(rotor.tail.hub[0]), 0.12, 0.16, steel);
  // Skids on two cross tubes, their fronts turned up.
  const [front, back] = [spec.gear[0][2], spec.gear[2][2]];
  const skidX = Math.abs(spec.gear[0][0]);
  for (const side of [-1, 1]) {
    const x = side * skidX;
    m.cylinder([x, 0.05, front - 0.3], [x, 0.05, back + 0.35], 0.05, 0.05, 6, steel);
    m.cylinder([x, 0.05, front - 0.3], [x, 0.26, front - 0.62], 0.05, 0.045, 6, steel);
    for (const z of [front + 0.3, back - 0.25]) m.cylinder([x, 0.05, z], [side * 0.55, 0.6, z], 0.045, 0.045, 6, steel);
  }
  for (const z of [front + 0.3, back - 0.25]) m.cylinder([-0.55, 0.6, z], [0.55, 0.6, z], 0.045, 0.045, 6, steel);
  // Cockpit: the panel ahead of both front seats, a cyclic stick for the pilot.
  const [ex, ey, ez] = spec.eye;
  instrumentPanel(m, spec.eye, ez - 0.55, ey - 0.25, 0.55);
  m.cylinder([ex, ey - 0.95, ez - 0.25], [ex, ey - 0.5, ez - 0.32], 0.02, 0.02, 5, 0x26282a);
  // The main rotor: five long, thin blades with yellow tips, round the hub.
  const r = rotor.radius;
  const blade = new MeshData().box((0.15 + r) / 2, 0, 0, r - 0.15, 0.04, 0.19, 0x2b2d30).box(r - 0.12, 0.001, 0, 0.24, 0.042, 0.195, 0xf2c14e);
  const main = new MeshData();
  for (let k = 0; k < rotor.blades; k++) main.append(blade, ...turn('y', (k * 2 * Math.PI) / rotor.blades));
  main.cylinder([0, -0.08, 0], [0, 0.1, 0], 0.2, 0.16, 8, 0x3a3d40);
  // The tail rotor: two blades turning in the y–z plane.
  const tr = rotor.tail.radius;
  const tailBlade = new MeshData().box(0, tr / 2, 0, 0.03, tr, 0.12, 0x2b2d30).box(0, tr - 0.06, 0, 0.031, 0.12, 0.121, 0xf2c14e);
  const tail = new MeshData();
  for (let k = 0; k < rotor.tail.blades; k++) tail.append(tailBlade, ...turn('x', (k * 2 * Math.PI) / rotor.tail.blades));
  tail.cylinder([-0.03, 0, 0], [0.05, 0, 0], 0.06, 0.06, 6, steel);
  return {
    body: m,
    wheel: wheelMesh(spec.wheelRadius, 0.1, steel),
    wheels: [],
    rotor: { mesh: main, hub: rotor.hub },
    tailRotor: { mesh: tail, hub: rotor.tail.hub },
  };
}

export function planeModel(spec: PlaneSpec): VehicleModel {
  const model =
    spec.style === 'glider'
      ? hangGliderModel(spec)
      : spec.style === 'gyro'
      ? gyroModel(spec)
      : spec.style === 'sleigh'
      ? sleighModel(spec)
      : spec.style === 'apache'
      ? apacheModel(spec)
      : spec.style === 'f16'
      ? f16(spec)
      : spec.style === 'md500'
      ? md500(spec)
      : spec.style === 'cessna'
        ? cessna(spec)
        : spec.style === 'cargo'
          ? hercules(spec)
          : spec.style === 'cub' || spec.style === 'beaver'
            ? floatplane(spec)
            : a37(spec);
  // The hang glider has no lights to draw.
  return spec.nav ? { ...model, navLights: navLightModel(spec) } : model;
}

/** Lit lens colors: brighter than paint, since they glow. */
export const navColors: Record<NavColor, Color> = { red: 0xff3a2e, green: 0x3dff6a, white: 0xfff8ec };

/** Small glowing lenses at each of the aircraft's lights, grouped by how they flash. */
function navLightModel(spec: PlaneSpec): NonNullable<VehicleModel['navLights']> {
  const lights = navLights(spec);
  // Lenses grow with the aircraft: 7 cm on a light airplane, 14 cm on the Hercules.
  const r = Math.min(0.14, Math.max(0.07, spec.wingspan * 0.0035));
  const group = (kind: NavLight['kind']) => {
    const m = new MeshData();
    for (const l of lights) if (l.kind === kind) m.blob(l.at[0], l.at[1], l.at[2], r, r, r * 1.4, navColors[l.color], 4);
    return m;
  };
  return { position: group('position'), beacon: group('beacon'), strobe: group('strobe'), lights };
}

/** Any vehicle, cars in their spec paint. */
export function vehicleModel(spec: VehicleSpec): VehicleModel {
  return spec.kind === 'car' ? carModel(spec) : spec.kind === 'boat' ? boatModel(spec) : planeModel(spec);
}
