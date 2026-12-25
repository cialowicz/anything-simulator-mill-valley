import { formulaCarModel } from './formula';
import { transporterModel } from './transporter';
// Code-built, low-poly cars and planes. Every model is fitted to the numbers in
// src/gameplay/vehicles.ts, so the visible body always matches the simulated one.
import { pixelText } from '../pixel-font';
import { isLivery, parkLivery } from './liveries';
import { closePlane, hasPlaneBody } from './close-planes';
import type { Pane } from '../../gameplay/damage';
import type { BikeStyle, CarSpec, CarStyle, PlaneSpec, VehicleSpec } from '../../gameplay/vehicles';
import { bikeModel } from './bikes';
import { frontOf, headTailHalos, headlightPool, rearLamps } from './headlight-pool';
import { busModel, fireEngineModel, humveeModel, plowTruckModel, tankModel, tractorModel, wildlandModel } from './armor';
import { webCarModel } from './webcar';
import { rstronModel } from './rstron';
import { archDepth, grpbParts, grpbShape, wrcParts, wrcShape } from './rally-cars';
import { snowmobileModel } from './snowmobile';
import { apacheModel, rocketPod } from './apache';
import { hangGliderModel } from './glider';
import { barrel } from './close-curves';
import { surface, type Panel } from './flight-surfaces';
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
import type { PlateBlank, VehicleModel, WheelMount } from './types';
import { keepSnowOff } from './glass';
import { carDash, charcoal as seatColors, drab as drabSeat, newCockpit, planePanel, stick, yoke, type Cockpit } from './interior';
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
/**
 * The part of a polygon ahead of (toward -z from) the line through a and b, moved `gap` forward
 * along z: where a slanted C-pillar closes the side glass.
 */
/** The part of a polygon behind (toward +z from) the line through a and b. */
function behindLine(points: ZY[], a: ZY, b: ZY): ZY[] {
  const flip = ([z, y]: ZY): ZY => [-z, y];
  return clipLine(points.map(flip), flip(a), flip(b), 0).map(flip);
}

function clipLine(points: ZY[], a: ZY, b: ZY, gap: number): ZY[] {
  // Signed distance along z behind the line at each point's height.
  const behind = ([z, y]: ZY) => {
    const t = (y - a[1]) / (b[1] - a[1] || 1e-9);
    return z - (a[0] + t * (b[0] - a[0]) - gap);
  };
  const out: ZY[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i],
      q = points[(i + 1) % points.length];
    const dp = behind(p),
      dq = behind(q);
    if (dp <= 0) out.push(p);
    if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) {
      const t = dp / (dp - dq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

/** The part of a polygon above the line through a and b, raised `gap`: where a rising belt closes the side glass. */
function clipAbove(points: ZY[], a: ZY, b: ZY, gap: number): ZY[] {
  const below = ([z, y]: ZY) => a[1] + ((z - a[0]) * (b[1] - a[1])) / (b[0] - a[0] || 1e-9) + gap - y;
  const out: ZY[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i],
      q = points[(i + 1) % points.length];
    const dp = below(p),
      dq = below(q);
    if (dp <= 0) out.push(p);
    if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) {
      const t = dp / (dp - dq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

/** The part of a polygon behind (toward +z from) the line through a and b, moved `gap` back. */
function clipBehind(points: ZY[], a: ZY, b: ZY, gap: number): ZY[] {
  const flip = ([z, y]: ZY): ZY => [-z, y];
  return clipLine(points.map(flip), flip(a), flip(b), gap).map(flip);
}

/** The part of a polygon on or above the line through a and b (both [z, y]), with no gap. */
function clipOver(points: ZY[], a: ZY, b: ZY): ZY[] {
  const over = ([z, y]: ZY) => y - (a[1] + ((z - a[0]) * (b[1] - a[1])) / (b[0] - a[0]));
  const out: ZY[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i],
      q = points[(i + 1) % points.length];
    const dp = over(p),
      dq = over(q);
    if (dp >= 0) out.push(p);
    if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) {
      const t = dp / (dp - dq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

export function wheelMesh(radius: number, width: number, rim: Color, tire: Color = rubber, spokes = 0, sides = 16) {
  const m = new MeshData();
  const w = width / 2;
  // Multiples of four keep a vertex at the contact patch.
  const ring = (x: number, r: number): Vec3[] =>
    Array.from({ length: sides }, (_, i) => {
      const a = (Math.PI * 2 * i) / sides;
      return [x, Math.sin(a) * r, Math.cos(a) * r];
    });
  const tread = [ring(-w, radius * 0.84), ring(-w * 0.55, radius), ring(w * 0.55, radius), ring(w, radius * 0.84)];
  if (!spokes) {
    m.tube(tread, tire);
    m.cylinder([-w - 0.006, 0, 0], [w + 0.006, 0, 0], radius * 0.56, radius * 0.56, 12, rim);
    m.cylinder([-w - 0.02, 0, 0], [w + 0.02, 0, 0], radius * 0.17, radius * 0.17, 8, shade(rim, -0.3));
    return m;
  }

  // One continuous cross-section replaces three overlapping cylinders. Spend
  // the buried faces on the rolled lip and slope down into the recessed dish.
  const profile = [
    ring(-w - 0.006, radius * 0.5), ring(-w - 0.012, radius * 0.58),
    ...tread,
    ring(w + 0.012, radius * 0.58), ring(w + 0.006, radius * 0.5),
  ];
  const finish = [shade(rim, 0.16), shade(tire, 0.055), tire, shade(tire, -0.26)];
  const dish = shade(rim, -0.58);
  m.tube(profile, segment => segment < 0 || segment >= 7 ? dish : finish[Math.min(segment, 6 - segment)]);
  for (const sx of [-1, 1]) {
    const x = sx * (w + 0.012);
    const at = (a: number, r: number, across = 0): Vec3 => [x, (Math.sin(a) * r + Math.cos(a) * across) * radius, (Math.cos(a) * r - Math.sin(a) * across) * radius];
    const out: Vec3 = [sx * 10, 0, 0];
    m.cone([sx * (w + 0.006), 0, 0], [sx * (w + 0.02), 0, 0], radius * 0.21, 5, shade(rim, -0.24), false);
    for (let k = 0; k < spokes; k++) {
      const a = ((k + 0.5) * Math.PI * 2) / spokes;
      // A swept face with a machined edge. The darker bevel runs down into
      // the recessed dish at the hub and tapers to nothing at the lip.
      const heel = at(a, 0.1, -0.082), toe = at(a, 0.53, 0.008);
      const face = orientToward([heel, toe, at(a, 0.53, 0.105), at(a, 0.1, 0.054)], out);
      m.polygon(face, face.map(p => p === heel || p === toe ? shade(rim, 0.24) : shade(rim, -0.14)));
      const inset = at(a, 0.16, -0.117);
      inset[0] = sx * (w + 0.006);
      m.polygon(orientToward([heel, inset, toe], out), shade(rim, -0.34));
    }
  }
  return m;
}

/**
 * The highest up-facing surface of `shell` straight above (x, z), or null when nothing of
 * it covers that spot. For repeated queries, `faces` can restrict the search to
 * preselected upward-facing triangles, given as offsets into the position array.
 */
export function ceilingAbove(shell: MeshData, x: number, z: number, faces?: readonly number[]): number | null {
  const p = shell.positions,
    n = shell.normals;
  let top: number | null = null;
  const count = faces ? faces.length : p.length / 9;
  for (let j = 0; j < count; j++) {
    const i = faces ? faces[j] : j * 9;
    if (!faces && n[i + 1] <= 0.05) continue;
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
  // All 500 tread samples of a steered tire stay inside this circle at any yaw.
  // Cull the rest of the body once, keeping the original triangle order and
  // a little extra for ceilingAbove's tolerance at edges.
  const reach = Math.hypot(w, radius) + 1e-6;
  const p = shell.positions;
  const faces: number[] = [];
  for (let i = 0; i < p.length; i += 9) {
    if (shell.normals[i + 1] <= 0.05) continue;
    if (Math.max(p[i], p[i + 3], p[i + 6]) < center[0] - reach || Math.min(p[i], p[i + 3], p[i + 6]) > center[0] + reach) continue;
    if (Math.max(p[i + 2], p[i + 5], p[i + 8]) < center[2] - reach || Math.min(p[i + 2], p[i + 5], p[i + 8]) > center[2] + reach) continue;
    faces.push(i);
  }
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
        const top = ceilingAbove(shell, x, z, faces);
        if (top !== null) room = Math.min(room, top - margin - y);
      }
  return Math.max(0, room);
}

// ---------------------------------------------------------------------------------------------
// Cars
// ---------------------------------------------------------------------------------------------

export interface Frame {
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
  /**
   * Where the side glass ends, ahead of the rear window, when a wide C-pillar closes it: a z, or
   * a line [lower, upper] the glass's back edge runs along (a C-pillar slanted with the hatch).
   */
  sideGlassEnd?: number | [ZY, ZY];
  /**
   * Slanted pillars between side windows, besides `pillars`: each a band along the line from
   * [z, y] at its foot to [z, y] at its head, this half-wide, painted in its color or else
   * leaving the greenhouse's paint (a wide body-colored C-pillar). Unset, none.
   */
  slantPillars?: [lower: ZY, upper: ZY, half: number, color?: Color][];
  /** A side glass bottom edge rising above the belt: it runs along the line through these two [z, y]. */
  glassBottom?: [ZY, ZY];
  /** A side glass top edge below the roof's rail: it runs along the line through these two [z, y]. */
  glassTop?: [ZY, ZY];
  /** Where the side glass starts, behind a sail under the A-pillar (painted as the pillars). */
  sideGlassStart?: number;
  /** A rubber seal round each side window, the glass frame's width, in this color. */
  seal?: Color;
  /** The B-pillar's color, where it isn't the body's (a black frame between the side windows). */
  pillarPaint?: Color;
  /** A line [front, back] the side glass's bottom edge runs along, where the belt rises toward the back. */
  beltLine?: [ZY, ZY];
  /** A black surround this wide round the side glass, on the glass's plane (blacked-out frames), m. */
  blackout?: number;
  /** How much the greenhouse narrows from the windshield's base to its back, as a fraction (0.06 unless set; below 0 it widens). */
  taper?: number;
  /** How high the dark wheel wells' bottom is, m, when above the clearance: hidden behind a low apron. */
  wellBottom?: number;
  /** How wide the pillars between the side windows are, m (0.1 unless set). */
  pillarWidth?: number;
  /** Where the head- and taillamps' centers are [z, y], when not on the nose's and tail's faces: on a sloping nose, up a tailgate. */
  lampsAt?: { front?: [z: number, y: number, x?: number]; back?: [z: number, y: number, x?: number] };
  /** The sail's color under the A-pillar, if not the pillars': 'paint' for the body's. */
  sailPaint?: Color | 'paint';
  /** Each pillar's width between the side windows, m (0.1 unless set). */
  pillarWidths?: number[];
  /**
   * A body-colored A-pillar crossing the first side window: its front edge's line [lower,
   * upper] and its width along z. Glass shows on both sides (the windshield's, then the door's).
   */
  aPillar?: [ZY, ZY, number];
  /**
   * Tumblehome below the glass (specs/50-vehicle-silhouettes.md#closer-fit): the body's side
   * stands upright to y, then leans in by deg up to the shoulder.
   */
  waist?: [y: number, deg: number];
  /** How far the shoulder rounds over above its crease, m (0.07 unless set). */
  shoulderRound?: number;
  /**
   * The roof rail's rise and how far in it rounds, m (0.04 and 0.07 unless set); and how far in
   * it is at the belt, if less (thin A-pillars under a narrowing roof), growing to `inset` at
   * the roof.
   */
  rail?: [rise: number, inset: number, atBelt?: number];
  /**
   * The windshield's and rear window's glass wrap out over the rail to the side glass's plane (thin
   * pillars); 'front', the windshield's alone.
   */
  wrapGlass?: boolean | 'front';
  /** A black strip this tall across the windshield's base (the cowl and wipers), painted on the glass's base, m. */
  cowlBand?: number;
  /**
   * The side glass's bottom edge runs this far above the lower body's top line, where that is
   * below the belt (a beltline dipping under the windshield's base), rather than at the belt.
   */
  glassSill?: number;
  /** The thin frame round the side windows, m (0.035 unless set). */
  glassFrame?: number;
  /** The frame's color, where it isn't the body's (black rubber round the side windows). */
  frameColor?: Color;
  /** Bumper bands [center y, height], front and back, when not the usual ones. */
  bumpers?: { front: [number, number]; back: [number, number] };
  /**
   * Black panels under the bumpers [center y, height, width as a fraction of the face's (0.7 at
   * the front, 0.86 at the back, unless set), how far they're set back from the face, m]: a lower
   * intake, a valance, a diffuser; set back, the shadowed underside below a bumper.
   */
  lips?: { front: [number, number, number?, number?]; back: [number, number, number?, number?] };
  /**
   * Black bands along the side [center y, height, only where]: rubbing strips, sills, bumpers
   * wrapping round the corners ('ends': only before and behind the arches; 'between': only
   * between them). Cut by the arches.
   */
  bands?: [number, number, ('ends' | 'between')?][];
  /** How high the dark wheel wells' bottoms are, m (the clearance unless set): beam axles under a high body. */
  wellsFrom?: number;
  /** Black flares round the wheel arches, this wide, m. */
  flares?: number;
  /** Black plastic patches on the sides, outlines in [z, y], m: door handles, a mirror's sail. */
  patches?: ZY[][];
  /** Pull centres, pull height and bottom of the door cut. */
  doors?: { pulls: number[]; y: number; bottom: number; front?: number; metal?: boolean };
  /**
   * How high the sides' bottom edge (the sills) stands, m, where it's above the clearance: the
   * underbody's lowest point is lower than the sills on a real car.
   */
  sill?: number;
  /** The aprons' undersides in the body's paint, not the dark underbody (seen under the bumpers). */
  paintedAprons?: boolean;
  /** How far the body's bottom rises toward the nose's and the tail's faces, m: the aprons (below 0, an air dam reaching down). */
  endsLift?: [front: number, back: number];
  /**
   * Door mirrors: their housings' front [z, bottom y], reaching out to the body's side, and color;
   * glassed, their glass shows from behind.
   */
  mirrors?: [z: number, y: number, color: Color, glassed?: boolean];
  /** A pickup's bed rails, how high they stand (the profile behind the cab is the bed's floor). */
  bedRail?: number;
  /** How far the side glass leans in from upright, degrees (tumblehome). */
  lean: number;
  /** How far the roof's middle stands above its edges, m (0.045 unless set). */
  crown?: number;
  /** How far back the windshield's top corners sit behind its middle, and the rear window's forward, m (0.06). */
  wrap?: number;
  /** The rear window's wrap, where it isn't the windshield's. */
  rearWrap?: number;
  /** How far back the windshield's base corners sit behind its middle, m (0 unless set). */
  baseWrap?: number;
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
  /**
   * Headlamps set into the nose's slope rather than its face: their center height, width and
   * height, m, each in a black rim, sitting where the hood line passes their top.
   */
  headlamps?: [y: number, width: number, height: number];
  bumper: Color;
  /** Bumpers in the body's paint, not `bumper`'s color (spec 50, closer fit). */
  bumperPaint?: boolean;
  rim: Color;
  /** Body color below the rocker crease; defaults to a darker shade of the paint. */
  rocker?: Color;
  /** How much darker than the paint the rocker is, without a fixed rocker color (-0.32). */
  rockerShade?: number;
  /** Greenhouse panels (pillars, roof) if not the body paint: soft tops, two-tone roofs. */
  cabinPaint?: Color;
  roofPaint?: Color;
}

const shapes: Record<Exclude<CarStyle, BikeStyle | 'humvee' | 'tank' | 'webcar' | 'rstron' | 'fireEngine' | 'wildland' | 'bus' | 'schoolBus' | 'transporter' | 'snowmobile' | 'plow' | 'tractor'>, (f: Frame, paint: Color) => CarShape> = {
  // The Fiat 126p, measured off a side drawing and front and rear photos: a short nose sloping
  // from a high cowl to square headlights at its corners, no grille, a long flat roof, and one
  // 45° slope from the roof's back edge down through the rear window and the louvered engine
  // lid to a short rear face. A wide C-pillar closes the side glass well ahead of it.
  maluch: (f) => ({
    // Measured off its sheet in the real frame (specs/50-vehicle-silhouettes.md#closer-fit): a
    // short nose, an upright windshield, a tall greenhouse with a low belt, the rear window
    // falling steeply to the engine lid, black bumpers.
    front: f.zF + 0.08,
    back: f.zR - 0.06,
    top: [
      [f.zF + 0.08, 0.7],
      [f.zF + 0.13, 0.765],
      [-1.12, 0.846],
      [-0.76, 0.85],
      [1.12, 0.89],
      [1.29, 0.8],
      [f.zR - 0.06, 0.67],
    ],
    cabin: [
      [-0.76, 0.85],
      [-0.4, 1.25],
      [-0.3, 1.305],
      [-0.1, 1.325],
      [0.62, 1.32],
      [0.8, 1.29],
      [0.93, 1.18],
      [1.12, 0.89],
    ],
    glassEdges: [true, false, false, false, false, true, true],
    pillars: [0.355],
    sideGlassStart: -0.47,
    sideGlassEnd: [
      [1.0, 0.85],
      [0.74, 1.2],
    ],
    shoulder: 0.87,
    lean: 10,
    crown: 0.04,
    wrap: 0.05,
    rail: [0.06, 0.09],
    glassFrame: 0.018,
    seal: charcoal,
    doors: { pulls: [0.2], y: 0.754, bottom: 0.3, front: -0.81, metal: true },
    waist: [0.56, 14],
    ends: 0.9,
    // Its lamps sit right out at the nose's corners, which barely round.
    nose: [(f.W / 2) * 0.12, 0.12],
    tail: [(f.W / 2) * 0.12, 0.12],
    rockerShade: -0.16,
    lights: 'square',
    bumper: charcoal,
    bumpers: { front: [0.32, 0.13], back: [0.335, 0.16] },
    sill: 0.17,
    endsLift: [0.1, 0.1],
    paintedAprons: true,
    bands: [[0.185, 0.03, 'between']],
    rim: 0xd4d8db,
  }),
  // The 1996 Dodge Neon sedan, measured off its sheet in its real dimensions (spec 50, closer
  // fit): a round nose falling away from a short hood, a long windshield raked at 25°, an arched
  // roof running down to a short, high deck, body-colored bumpers and a black rubbing strip.
  // The sides round over above the wheels to a greenhouse narrowing strongly toward its roof.
  compact: (f) => ({
    front: f.zF + 0.05,
    back: f.zR - 0.08,
    top: [
      [f.zF + 0.05, 0.56],
      [-1.84, 0.7],
      [-1.41, 0.86],
      [-1.017, 0.905],
      [-0.33, 0.94],
      [-0.23, 0.87],
      [1.23, 0.94],
      [1.85, 1.02],
      [f.zR - 0.08, 0.97],
    ],
    cabin: [
      [-1.017, 0.905],
      [-0.17, 1.3],
      [0.13, 1.362],
      [0.62, 1.389],
      [1.13, 1.34],
      [1.33, 1.275],
      [1.58, 1.16],
      [1.85, 1.02],
    ],
    glassEdges: [true, false, false, false, true, true, true],
    pillars: [0.465, 1.145],
    pillarWidths: [0.13, 0.035],
    pillarPaint: charcoal,
    sideGlassEnd: [
      [1.36, 0.94],
      [1.31, 1.3],
    ],
    lean: 18,
    shoulder: 0.8,
    crown: 0.045,
    rail: [0.02, 0.05, 0.03],
    cowlBand: 0.085,
    wrapGlass: 'front',
    glassSill: -0.01,
    glassFrame: 0.02,
    waist: [0.68, 19],
    shoulderRound: 0.06,
    ends: 0.86,
    nose: [0.16, 0.35],
    tail: [0.1, 0.25],
    lights: 'round',
    headlamps: [0.645, 0.27, 0.16],
    bumper: charcoal,
    bumperPaint: true,
    bumpers: { front: [0.47, 0.14], back: [0.42, 0.22] },
    lips: { front: [0.185, 0.06, 1.04, 0.02], back: [0.22, 0.04, 0.86, 0.02] },
    bands: [[0.51, 0.05, 'between']],
    sill: 0.19,
    wellBottom: f.clr,
    endsLift: [0, 0.1],
    mirrors: [-0.52, 0.9, charcoal, true],
    rim: 0xd9dcdf,
    frameColor: charcoal,
    flares: 0.06,
    patches: [
      [[0.22, 0.734], [0.38, 0.734], [0.38, 0.766], [0.22, 0.766]],
      [[1.12, 0.734], [1.28, 0.734], [1.28, 0.766], [1.12, 0.766]],
      [[-0.56, 0.93], [-0.3, 0.86], [-0.3, 0.95]],
      [[-0.23, 0.85], [0.43, 0.87], [1.23, 0.92], [1.33, 0.925], [1.33, 0.945], [1.23, 0.94], [0.43, 0.89], [-0.23, 0.87]],
    ],
  }),
  // The VW Golf GTI 16V (Mk2), measured off its sheet in its real dimensions (spec 50, closer
  // fit): a blunt nose behind a black bumper, a flat hood rising to the cowl, a 37° windshield,
  // a long flat roof, a steep hatch, a wide C-pillar slanted with it and a black B-pillar. The
  // body stands upright to the flares' height, then leans in to a narrow greenhouse.
  hatchback: (f) => ({
    front: f.zF + 0.13,
    back: f.zR - 0.07,
    top: [
      [f.zF + 0.13, 0.78],
      [f.zF + 0.17, 0.8],
      [-1.1, 0.895],
      [-0.58, 0.935],
      [2.15, 0.95],
      [f.zR - 0.07, 0.88],
    ],
    cabin: [
      [-0.58, 0.935],
      [-0.04, 1.365],
      [0.1, 1.39],
      [0.65, 1.405],
      [1.25, 1.395],
      [1.7, 1.355],
      [2.15, 0.95],
    ],
    glassEdges: [true, false, false, false, false, true],
    pillars: [0.74],
    sideGlassStart: -0.17,
    pillarPaint: charcoal,
    sideGlassEnd: [
      [1.68, 0.935],
      [1.385, 1.33],
    ],
    lean: 19,
    shoulder: 0.82,
    crown: 0.03,
    rail: [0.045, 0.04],
    glassFrame: 0.012,
    doors: { pulls: [0.585], y: 0.798, bottom: 0.295, front: -0.49 },
    waist: [0.66, 16],
    shoulderRound: 0.04,
    ends: 0.94,
    nose: [0.06, 0.16],
    tail: [0.06, 0.16],
    lights: 'round',
    bumper: charcoal,
    bumpers: { front: [0.49, 0.11], back: [0.475, 0.1] },
    lips: { front: [0.327, 0.208], back: [0.26, 0.057] },
    bands: [[0.515, 0.07]],
    flares: 0.045,
    sill: 0.19,
    endsLift: [0.02, 0.05],
    mirrors: [-0.56, 0.95, charcoal],
    rocker: charcoal,
    rim: 0xbfc4c8,
  }),
  // The 2008 Ford Crown Victoria Police Interceptor, fitted to its sheet
  // (specs/50-vehicle-silhouettes.md#closer-fit): a long hood, a formal roof under the light bar,
  // the rear window falling to a long flat trunk; black, with a white roof and pillars, white doors
  // (policeKit), a black B-pillar and black frames round the glass.
  police: (f) => ({
    front: f.zF + 0.06,
    back: f.zR - 0.06,
    top: [
      [f.zF + 0.06, 0.86],
      [-2.1, 0.88],
      [-1.89, 0.935],
      [-1.29, 1.01],
      [-0.62, 1.0],
      [-0.48, 0.98],
      [1.45, 1.02],
      [2.01, 1.11],
      [2.4, 1.065],
      [2.8, 1.035],
      [f.zR - 0.06, 0.96],
    ],
    cabin: [
      [-0.62, 1.0],
      [0.06, 1.4],
      [0.4, 1.428],
      [1.25, 1.43],
      [1.4, 1.42],
      [1.72, 1.27],
      [2.01, 1.11],
    ],
    glassEdges: [true, false, false, false, true, true],
    pillars: [0.64, 1.27],
    pillarWidths: [0.1, 0.04],
    pillarPaint: charcoal,
    sideGlassStart: -0.2,
    sailPaint: 0xf3f1ea,
    sideGlassEnd: [
      [1.42, 1.02],
      [1.33, 1.36],
    ],
    lean: 19,
    shoulder: 0.82,
    crown: 0.04,
    rail: [0.02, 0.04, 0.03],
    wrapGlass: 'front',
    glassSill: -0.01,
    glassFrame: 0.02,
    frameColor: charcoal,
    waist: [0.75, 14],
    shoulderRound: 0.05,
    ends: 0.92,
    nose: [0.1, 0.3],
    tail: [0.1, 0.25],
    lights: 'square',
    bumper: charcoal,
    bumpers: { front: [0.42, 0.2], back: [0.42, 0.2] },
    sill: 0.22,
    endsLift: [0.02, 0.05],
    mirrors: [-0.3, 0.97, charcoal, true],
    flares: 0.04,
    rim: 0xc9ced2,
    roofPaint: 0xf3f1ea,
    cabinPaint: 0xf3f1ea,
  }),

  // The BMW 3 Series (F30), fitted to the reference: a long hood, the cabin set back behind it, and a short
  // deck standing above the window line.
  // The 2012 BMW 3 Series (F30), fitted to its sheet (specs/50-vehicle-silhouettes.md#closer-fit):
  // a long hood to a windshield raked at 27°, a roof running well back, the rear window falling
  // to a short high deck, and the side glass ending in the Hofmeister kink. Black frames round the
  // glass, a black B-pillar, the kidneys over a wide lower intake, the bumpers in the paint.
  sedan: (f) => ({
    front: f.zF + 0.05,
    back: f.zR - 0.06,
    top: [
      [f.zF + 0.05, 0.74],
      [-1.62, 0.885],
      [-1.2, 0.99],
      [-0.47, 0.985],
      [-0.25, 0.975],
      [1.78, 1.01],
      [2.06, 1.085],
      [2.4, 1.07],
      [f.zR - 0.06, 1.04],
    ],
    cabin: [
      [-0.47, 0.985],
      [0.3, 1.395],
      [0.7, 1.429],
      [1.15, 1.42],
      [1.54, 1.36],
      [1.78, 1.253],
      [2.06, 1.085],
    ],
    glassEdges: [true, false, false, false, true, true],
    pillars: [0.7, 1.32],
    sideGlassStart: -0.19,
    pillarWidths: [0.12, 0.06],
    pillarPaint: charcoal,
    sideGlassEnd: [
      [1.71, 1.0],
      [1.64, 1.34],
    ],
    lean: 20,
    shoulder: 0.81,
    crown: 0.04,
    rail: [0.03, 0.06, 0.03],
    glassSill: -0.03,
    glassFrame: 0.02,
    frameColor: charcoal,
    doors: { pulls: [0.54, 1.37], y: 0.86, bottom: 0.255 },
    waist: [0.72, 18],
    shoulderRound: 0.09,
    ends: 0.9,
    nose: [0.1, 0.3],
    tail: [0.1, 0.2],
    lights: 'slim',
    bumper: charcoal,
    bumperPaint: true,
    bumpers: { front: [0.5, 0.2], back: [0.45, 0.2] },
    lips: { front: [0.307, 0.114, 0.48], back: [0.2, 0.08, 0.86, 0.02] },
    sill: 0.2,
    endsLift: [0, 0.08],
    mirrors: [-0.13, 0.986, charcoal, true],
    flares: 0.04,
    rim: 0xc9ced2,
  }),

  // The 1999 Honda Civic Si coupe (EM1), fitted to its sheet (specs/50-vehicle-silhouettes.md#closer-fit):
  // a long low nose and a fast windshield, a pillarless door window, the quarter glass tapering
  // under a broad C-pillar to a short deck with its spoiler. Black frames round the glass.
  coupe: (f, paint) => ({
    front: f.zF + 0.05,
    back: f.zR - 0.05,
    top: [
      [f.zF + 0.05, 0.65],
      [-2.12, 0.722],
      [-1.86, 0.77],
      [-1.41, 0.879],
      [-1.058, 0.89],
      [-0.8, 0.88],
      [1.3, 0.95],
      [1.61, 1.003],
      [1.95, 0.996],
      [f.zR - 0.05, 0.96],
    ],
    cabin: [
      [-1.058, 0.89],
      [-0.275, 1.323],
      [0.01, 1.36],
      [0.33, 1.374],
      [0.835, 1.345],
      [1.19, 1.2],
      [1.61, 1.003],
    ],
    glassEdges: [true, false, false, false, true, true],
    pillars: [0.42],
    pillarWidths: [0.06],
    pillarPaint: charcoal,
    sideGlassEnd: [
      [1.236, 0.966],
      [0.81, 1.29],
    ],
    lean: 20,
    shoulder: 0.82,
    crown: 0.035,
    rail: [0.02, 0.04, 0.03],
    wrapGlass: 'front',
    glassSill: -0.01,
    glassFrame: 0.018,
    frameColor: charcoal,
    doors: { pulls: [0.24], y: 0.78, bottom: 0.24, front: -0.8 },
    waist: [0.62, 20],
    shoulderRound: 0.09,
    ends: 0.86,
    nose: [0.1, 0.35],
    tail: [0.1, 0.25],
    lights: 'square',
    bumper: charcoal,
    bumperPaint: true,
    bumpers: { front: [0.52, 0.1], back: [0.458, 0.293] },
    sill: 0.17,
    wellBottom: 0.145,
    endsLift: [0.018, 0.125],
    mirrors: [-0.79, 0.9, paint, true],
    flares: 0.05,
    rim: 0xdfe2e4,
  }),
  // The Porsche 718 Cayman GT4, measured off its sheet in its real dimensions (spec 50, closer
  // fit): a low nose between tall fenders, a small cabin whose roof falls in one long slope to
  // a ducktail under the wing, and the side glass's belt rising toward the back.
  sport: (f, paint) => ({
    front: f.zF + 0.04,
    back: f.zR - 0.04,
    top: [
      [f.zF + 0.04, 0.5],
      [-2.34, 0.57],
      [-2.14, 0.67],
      [-1.94, 0.75],
      [-1.74, 0.81],
      [-1.44, 0.875],
      [-0.98, 0.865],
      [1.4, 0.912],
      [1.85, 0.92],
      [f.zR - 0.04, 0.8],
    ],
    cabin: [
      [-0.98, 0.865],
      [-0.3, 1.22],
      [-0.05, 1.255],
      [0.25, 1.27],
      [0.55, 1.238],
      [0.75, 1.21],
      [1.4, 0.912],
    ],
    glassEdges: [true, false, false, false, false, true],
    pillars: [0.46],
    pillarWidth: 0.04,
    pillarPaint: charcoal,
    sideGlassStart: -0.85,
    sideGlassEnd: [
      [0.86, 0.95],
      [0.66, 1.135],
    ],
    beltLine: [
      [-0.3, 0.86],
      [0.8, 0.93],
    ],
    lean: 28,
    taper: 0,
    shoulder: 0.79,
    crown: 0.038,
    rail: [0.06, 0.03],
    glassFrame: 0.02,
    doors: { pulls: [0.3], y: 0.79, bottom: 0.195 },
    waist: [0.72, 25],
    shoulderRound: 0.065,
    ends: 0.9,
    nose: [0.1, 0.3],
    tail: [0.06, 0.2],
    lights: 'slim',
    bumper: charcoal,
    bumpers: { front: [0.135, 0.02], back: [0.14, 0.04] },
    lips: { front: [0.18, 0.035, 0.27], back: [0.24, 0.2, 0.72] },
    sill: 0.13,
    endsLift: [0.02, 0.04],
    mirrors: [-0.5, 0.88, paint],
    lampsAt: { front: [f.zF + 0.36, 0.69, 0.6], back: [f.zR - 0.06, 0.76, 0.66] },
    rim: 0x2f3236,
  }),
  // The rally cars, drawn from photos, with their own parts (./rally-cars.ts, specs/86-rally-cars.md).
  grpb: grpbShape,
  wrc: wrcShape,
  // The 2016 Toyota Sienna, measured off its sheet in its real dimensions (spec 50, closer fit):
  // a short rounded nose, a long raked windshield, a long roof under rails and a near-upright
  // tailgate. Black frames round the side glass, whose belt rises toward the back.
  minivan: (f, paint) => ({
    front: f.zF + 0.04,
    back: f.zR - 0.04,
    top: [
      [f.zF + 0.04, 0.6],
      [-2.15, 0.84],
      [-2.05, 0.95],
      [-1.85, 1.02],
      [-1.6, 1.089],
      [-1.38, 1.126],
      [-1.3, 1.139],
      [2.7, 1.16],
      [f.zR - 0.04, 0.72],
    ],
    cabin: [
      [-1.3, 1.139],
      [-0.3, 1.65],
      [0.1, 1.68],
      [0.5, 1.695],
      [2.05, 1.695],
      [2.36, 1.68],
      [2.45, 1.6],
      [2.7, 1.16],
    ],
    glassEdges: [true, false, false, false, false, false, true],
    pillars: [-0.72, 0.25, 1.35],
    pillarPaint: charcoal,
    pillarWidth: 0.13,
    sideGlassEnd: [
      [2.3, 1.2],
      [2.2, 1.56],
    ],
    beltLine: [
      [-1.2, 1.055],
      [2.2, 1.18],
    ],
    blackout: 0.03,
    lean: 19,
    taper: -0.03,
    cowlBand: 0.112,
    shoulder: 0.9,
    crown: 0.04,
    rail: [0.04, 0.09],
    glassFrame: 0.02,
    doors: { pulls: [0.095, 0.405], y: 0.973, bottom: 0.288, front: -0.78 },
    waist: [0.84, 14],
    shoulderRound: 0.085,
    ends: 0.9,
    nose: [0.1, 0.35],
    tail: [0.06, 0.2],
    lights: 'square',
    bumper: paint,
    bumpers: { front: [0.3, 0.1], back: [0.37, 0.08] },
    lips: { front: [0.221, 0.05, 1.05], back: [0.286, 0.068, 1.05] },
    lampsAt: { front: [-2.13, 0.88, 0.7], back: [2.715, 1.08, 0.74] },
    sill: 0.22,
    wellBottom: 0.18,
    endsLift: [0.05, 0.06],
    mirrors: [-0.76, 1.15, paint],
    rim: 0xc9ced2,
  }),
  // The Ford Explorer (2017), fitted to the reference: a tall blunt nose, a dark window band, a long roof and a
  // sloping hatch.
  // The 2017 Ford Explorer, from its sheet (specs/50-vehicle-silhouettes.md#closer-fit): a hood
  // rising to a high cowl, a raked hatch under a spoiler, black A-, B- and D-pillars, a wide
  // body-colored C-pillar, and black cladding round the arches, along the sills and low on both
  // bumpers.
  suv: (f) => ({
    front: f.zF + 0.05,
    back: f.zR - 0.06,
    top: [
      [f.zF + 0.05, 1.1],
      [f.zF + 0.17, 1.14],
      [-1.93, 1.18],
      [-1.56, 1.2],
      [-1.2, 1.2],
      [-1.12, 1.205],
      [2.56, 1.205],
      [f.zR - 0.06, 1.17],
    ],
    cabin: [
      [-1.12, 1.205],
      [-0.3, 1.69],
      [-0.1, 1.725],
      [0.7, 1.74],
      [1.6, 1.735],
      [2.22, 1.72],
      [2.28, 1.59],
      [2.54, 1.21],
      [2.56, 1.205],
    ],
    glassEdges: [true, false, false, false, false, false, true, false],
    pillars: [],
    glassBottom: [
      [-0.5, 1.22],
      [2.2, 1.27],
    ],
    sideGlassStart: -0.58,
    pillarPaint: charcoal,
    // The B-pillar black; the C-pillar wide, body-colored and leaning forward with the D.
    slantPillars: [
      [[0.325, 1.19], [0.325, 1.7], 0.075, charcoal],
      [[1.535, 1.19], [1.28, 1.62], 0.18],
      [[2.5, 1.19], [2.25, 1.62], 0.25, charcoal],
    ],
    sideGlassEnd: [
      [2.25, 1.19],
      [2.0, 1.6],
    ],
    lean: 21,
    shoulder: 0.88,
    crown: 0.03,
    wrap: 0.14,
    rearWrap: 0.03,
    baseWrap: 0.15,
    rail: [0.08, 0.12],
    glassFrame: 0.005,
    doors: { pulls: [0.17, 1.345], y: 1.065, bottom: 0.44, front: -0.73 },
    waist: [0.9, 17],
    shoulderRound: 0.05,
    ends: 0.95,
    nose: [0.08, 0.3],
    tail: [0.07, 0.25],
    lights: 'square',
    bumper: charcoal,
    bumpers: { front: [0.4, 0.28], back: [0.49, 0.25] },
    lips: { front: [0.73, 0.1], back: [0.5, 0.1] },
    bands: [[0.37, 0.16]],
    flares: 0.06,
    sill: 0.29,
    endsLift: [-0.03, 0.07],
    mirrors: [-0.46, 1.2, charcoal],
    rim: 0xc4c8cc,
    rocker: charcoal,
  }),
  // The Mercedes-Benz S123 (the W123 estate), measured off its sheet in its real dimensions
  // (spec 50, closer fit): an upright chrome grille under a long flat hood, black rubber
  // bumpers with chrome tops, upright glass in thin frames, a long flat roof under rails, and
  // the tailgate leaning back at 45°. The body rounds in above its waist to a narrow greenhouse.
  wagon: (f) => ({
    front: f.zF + 0.09,
    back: f.zR - 0.07,
    top: [
      [f.zF + 0.09, 0.82],
      [-1.85, 0.87],
      [-1.71, 0.91],
      [-1.41, 0.95],
      [-1.01, 0.98],
      [-0.7, 0.945],
      [2.6, 0.95],
      [f.zR - 0.07, 0.92],
    ],
    cabin: [
      [-0.7, 0.945],
      [-0.1, 1.36],
      [0.15, 1.41],
      [1.9, 1.41],
      [2.12, 1.36],
      [2.6, 0.95],
    ],
    glassEdges: [true, false, false, false, true],
    pillars: [0.5, 1.36],
    sideGlassStart: -0.32,
    beltLine: [
      [-0.3, 0.97],
      [2.3, 0.96],
    ],
    sideGlassEnd: [
      [2.37, 0.96],
      [2.11, 1.33],
    ],
    lean: 19,
    shoulder: 0.85,
    taper: 0.045,
    crown: 0.03,
    rail: [0.04, 0.06],
    wrap: 0.045,
    glassFrame: 0.015,
    doors: { pulls: [0.345, 1.205], y: 0.85, bottom: 0.39, front: -0.57, metal: true },
    waist: [0.74, 24],
    shoulderRound: 0.05,
    ends: 0.95,
    nose: [0.04, 0.12],
    tail: [0.04, 0.12],
    lights: 'square',
    bumper: charcoal,
    bumpers: { front: [0.42, 0.075], back: [0.44, 0.08] },
    lips: { front: [0.335, 0.08, 0.45], back: [0.306, 0.07, 1.05] },
    bands: [[0.315, 0.11], [0.42, 0.075, 'ends']],
    sill: 0.21,
    wellBottom: 0.2,
    endsLift: [0.06, 0.08],
    mirrors: [-0.33, 0.96, charcoal],
    lampsAt: { front: [f.zF + 0.078, 0.65, 0.6], back: [f.zR - 0.07, 0.7, 0.78] },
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
  // The Audi RS 6 Avant (C8), measured off its sheet in its real dimensions (spec 50, closer
  // fit): a long low hood, raked glass under a high window line, and a long roof falling to a
  // raked tailgate. The body stands upright to its shoulders and rounds in hard above them.
  rs6: (f) => ({
    front: f.zF + 0.04,
    back: f.zR - 0.04,
    top: [
      [f.zF + 0.04, 0.6],
      [-2.18, 0.72],
      [-2.03, 0.79],
      [-1.8, 0.85],
      [-1.5, 0.918],
      [-1.1, 0.97],
      [-0.8, 1.0],
      [2.48, 1.03],
      [f.zR - 0.04, 0.92],
    ],
    cabin: [
      [-0.8, 1.0],
      [-0.1, 1.39],
      [0.15, 1.429],
      [0.45, 1.44],
      [1.3, 1.44],
      [1.95, 1.37],
      [2.06, 1.33],
      [2.48, 1.03],
    ],
    glassEdges: [true, false, false, false, false, false, true],
    pillars: [0.47, 1.3],
    pillarPaint: charcoal,
    sideGlassEnd: [
      [2.17, 1.06],
      [1.85, 1.33],
    ],
    lean: 26,
    taper: -0.04,
    shoulder: 0.751,
    crown: 0.05,
    rail: [0.04, 0.06],
    glassFrame: 0.03,
    doors: { pulls: [0.315, 1.145], y: 0.88, bottom: 0.255, front: -0.64 },
    waist: [0.75, 33],
    shoulderRound: 0.058,
    ends: 0.9,
    nose: [0.08, 0.2],
    tail: [0.06, 0.16],
    lights: 'slim',
    bumper: charcoal,
    bumpers: { front: [0.19, 0.05], back: [0.2, 0.05] },
    lips: { front: [0.42, 0.44, 0.52], back: [0.356, 0.175, 0.94] },
    sill: 0.16,
    wellBottom: 0.135,
    endsLift: [0.05, 0.125],
    mirrors: [-0.47, 0.995, charcoal],
    lampsAt: { front: [f.zF + 0.19, 0.77, 0.66], back: [f.zR - 0.06, 0.87, 0.68] },
    rocker: charcoal,
    rim: 0x2b2e31,
  }),
  // The Land Rover One Ten station wagon (specs/50-vehicle-silhouettes.md#closer-fit): flat-topped
  // wings either side of a bonnet carrying a spare, an upright screen over a body-colored scuttle,
  // narrow doors under a flat roof with a raised alpine section, a square tail with the second
  // spare on its door, black flares and chassis below.
  offroad: (f) => ({
    front: f.zF + 0.076,
    back: f.zR - 0.216,
    top: [
      [f.zF + 0.076, 1.046],
      [-1.934, 1.147],
      [-1.811, 1.225],
      [-0.84, 1.26],
      [-0.78, 1.28],
      [f.zR - 0.216, 1.28],
    ],
    cabin: [
      [-0.78, 1.28],
      [-0.72, 1.4],
      [-0.55, 1.77],
      [-0.46, 1.889],
      [-0.21, 1.923],
      [0.29, 2.029],
      [2.27, 2.035],
      [2.31, 1.95],
      [f.zR - 0.216, 1.28],
    ],
    glassEdges: [false, true, true, false, false, false, false, false],
    pillars: [],
    glassTop: [
      [-0.5, 1.725],
      [2.2, 1.76],
    ],
    slantPillars: [
      [[0.147, 1.2], [0.147, 2], 0.109],
      [[0.752, 1.2], [0.752, 2], 0.012, charcoal],
      [[1.026, 1.2], [1.026, 2], 0.104],
    ],
    sideGlassEnd: 2.163,
    shoulder: 0.9,
    lean: 4.9,
    taper: 0,
    rail: [0.04, 0.09],
    crown: 0.05,
    wrap: 0,
    ends: 0.97,
    nose: [0.04, 0.12],
    tail: [0.04, 0.12],
    sill: 0.46,
    wellsFrom: 0.35,
    endsLift: [0.1, 0.05],
    bands: [[0.48, 0.09]],
    flares: 0.08,
    lights: 'round',
    bumper: charcoal,
    bumpers: { front: [0.58, 0.16], back: [0.56, 0.14] },
    rim: 0xe5e0cb,
    rocker: charcoal,
    roofPaint: 0xefe7cf,
  }),
  // Marty's lifted 1985 Toyota Xtracab (specs/50-vehicle-silhouettes.md#closer-fit): a long flat
  // hood rising to the cowl, upright glass, a short cab with the Xtracab's small window behind the
  // door, and a long bed whose rails stand at the window line; a roll bar with four lamps over the
  // bed's front, and a bull bar with two more. Behind the cab the profile is the bed's floor.
  pickup: (f) => ({
    front: f.zF + 0.138,
    back: f.zR - 0.09,
    top: [
      [f.zF + 0.138, 1.1],
      [-1.77, 1.17],
      [-1.6, 1.27],
      [-1.39, 1.335],
      [-0.7, 1.335],
      [0.71, 1.335],
      [0.77, 0.95],
      [f.zR - 0.09, 0.95],
    ],
    cabin: [
      [-0.7, 1.335],
      [-0.62, 1.41],
      [-0.21, 1.78],
      [-0.13, 1.825],
      [0.64, 1.835],
      [0.654, 1.795],
      [0.703, 1.4],
      [0.71, 1.335],
    ],
    glassEdges: [false, true, false, false, false, true, false],
    pillars: [],
    sideGlassStart: -0.32,
    slantPillars: [
      [[-0.37, 1.4], [-0.23, 1.74], 0.045],
      [[0.395, 1.2], [0.395, 1.9], 0.072],
    ],
    sideGlassEnd: 0.673,
    glassFrame: 0.02,
    bedRail: 1.345,
    shoulder: 0.85,
    lean: 16,
    taper: 0,
    doors: { pulls: [0.23], y: 1.205, bottom: 0.6, front: -0.475, metal: true },
    waist: [1.1, 16],
    crown: 0.03,
    ends: 0.95,
    // The bed's walls stand square at the tail.
    tail: [0.06, 0.2],
    sill: 0.55,
    wellsFrom: 0.34,
    endsLift: [0.06, 0.17],
    flares: 0.06,
    mirrors: [-0.38, 1.36, charcoal],
    lights: 'square',
    bumper: charcoal,
    bumpers: { front: [0.74, 0.13], back: [0.8, 0.1] },
    rim: 0xbfc5cb,
    rocker: charcoal,
  }),
};

function frameOf(spec: CarSpec): Frame {
  const fa = -spec.wheelbase / 2 - spec.cgBehind;
  const zF = fa - spec.frontOverhang;
  return {
    L: spec.length,
    // The rally cars' arches stand out from the shell to the full width.
    W: spec.width - 2 * (archDepth[spec.style] ?? 0),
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
export function carShape(spec: CarSpec, paint: Color = spec.paint): CarShape {
  return shapes[spec.style as ShapedStyle](frameOf(spec), paint);
}

export function closeRoadWheel(spec: CarSpec, paint = spec.paint) {
  const spokes = ['offroad', 'pickup', 'wrc'].includes(spec.style) ? 6 : 5;
  return wheelMesh(spec.wheelRadius, spec.wheelWidth, carShape(spec, paint).rim, rubber, spokes, 24).smooth(36);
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
  const [liftF, liftB] = s.endsLift ?? [0, 0];
  const archY = (z: number) => {
    // The aprons rise from the arches' outer edges to the faces.
    const fz = f.fa - R,
      bz = f.ra + R;
    let y = Math.max(f.clr, s.sill ?? f.clr) + (z < fz ? (liftF * (fz - z)) / Math.max(0.01, fz - s.front) : z > bz ? (liftB * (z - bz)) / Math.max(0.01, s.back - bz) : 0);
    y = Math.max(f.clr, y);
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
    stations.push({ z: a - R, yb: archY(a - R - 1e-6), order: 0 }, { z: a - R, yb: f.r, order: 1 });
    // A corner every 22.5° round the arch, so it reads round.
    for (let k = -3; k <= 3; k++) {
      const t = (k * Math.PI) / 8;
      stations.push({ z: a + Math.sin(t) * R, yb: f.r + Math.cos(t) * R, order: 0.5 });
    }
    stations.push({ z: a + R, yb: f.r, order: 0 }, { z: a + R, yb: archY(a + R + 1e-6), order: 1 });
  }
  stations.sort((p, q) => p.z - q.z || p.order - q.order);
  const chamfer = s.shoulderRound ?? 0.07;
  const [waistY, waistDeg] = s.waist ?? [Infinity, 0];
  const tumble = Math.tan((waistDeg * Math.PI) / 180);
  /** The side's half-width at height y, leaning in above the waist. */
  const sideAt = (w: number, y: number) => (y > waistY ? w - (y - waistY) * tumble : w);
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
    // With a waist, the side stands upright to it, then leans in to the crease.
    const ws = sideAt(w, ym);
    const left: Vec3[] = [
      [-w, yb, z],
      [-w, yr, z],
      ...(s.waist ? [[-w, Math.min(Math.max(waistY, yr), ym), z] as Vec3] : []),
      [-ws, ym, z],
      [-ws + chamfer * 0.64, ym + chamfer * 0.64, z],
      [-ws + Math.max(chamfer * 1.2, ws * (s.shoulderRound === undefined ? 0.12 : 0.03)), yt, z],
      [-Math.min(ws * middle(z) * (w / ws), ws - chamfer * 1.3), yc, z],
    ];
    return [...left, ...left.map(([x, y]): Vec3 => [-x, y, z]).reverse()];
  });
  const rocker = s.rocker ?? shade(paint, s.rockerShade ?? -0.32);
  const cabinEnd = s.cabin[s.cabin.length - 1][0];
  const shell = new MeshData();
  let deckStart = -1;
  shell.tube(
    rings,
    (segment, side) => {
      // The preceding face has just been emitted. Hide the exterior model's
      // false floor along with the glass from the seat, revealing the wheel
      // and footwell. Like the glass, it never accumulates snow.
      if (deckStart >= 0) {
        keepSnowOff(shell, deckStart, shell.vertexCount);
        deckStart = -1;
      }
      // Sides round the ring: n per half, the rocker first and last, the underside closing it.
      const n = rings[0].length / 2;
      if (segment < 0 || segment >= rings.length - 1) return paint;
      if (side === 2 * n - 1) {
        // Painted aprons: the underside ahead of the front arches and behind the rear ones,
        // seen under the bumpers where the ends rise.
        const at = (stations[segment].z + stations[segment + 1].z) / 2;
        return s.paintedAprons && (at < f.fa - R || at > f.ra + R) ? shade(paint, -0.12) : underbody;
      }
      if (side === 0 || side === 2 * n - 2) return rocker;
      const mid = (stations[segment].z + stations[segment + 1].z) / 2;
      if (side === n - 1 && mid > floor.from && mid < floor.to) {
        deckStart = shell.vertexCount;
        return interior;
      }
      if (side >= n - 2 && side <= n && style === 'pickup' && mid > cabinEnd) return 0x3b3a38;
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
    // Overlap the crown of the arch. Leaving even a centimetre between
    // these surfaces lets daylight through above both tires in profile.
    const ceiling = Math.min(f.r + R + 0.006, hood - 0.012);
    const bottom = s.wellsFrom ?? Math.max(f.clr, s.wellBottom ?? Math.min(s.sill ?? f.clr, f.clr + 0.04));
    m.box(0, (bottom + ceiling) / 2, a, inner * 2, ceiling - bottom, R * 2, underbody);
  }
}

/**
 * Black plastic on the body's sides (specs/50-vehicle-silhouettes.md#closer-fit): flares round
 * the wheel arches and bands along the side (rubbing strips, sills), cut by the arches, standing
 * 8 mm proud of the paint.
 */
function blackTrim(m: MeshData, f: Frame, s: CarShape, paint: Color, style: CarStyle) {
  if (!s.flares && !s.bands?.length && !s.patches && !s.doors) return;
  const R = f.r * 1.1,
    proud = 0.008,
    flare = s.flares ?? 0;
  const { nose, tail, half } = endRounding(f, s);
  const [waistY, waistDeg] = s.waist ?? [Infinity, 0];
  const x = (z: number, y: number) => half(z) - (y > waistY ? (y - waistY) * Math.tan((waistDeg * Math.PI) / 180) : 0) + proud;
  const quad = (sign: number, pts: ZY[]) =>
    m.paintedPolygon(
      orientToward(
        pts.map(([z, y]): Vec3 => [sign * x(z, y), y, z]),
        [sign * 10, f.r, 0],
      ),
      charcoal,
      f.clr,
      f.H,
    );
  for (const sign of [-1, 1]) {
    if (flare > 0)
      for (const a of [f.fa, f.ra]) {
        // Match the Civic lip to the eight segments of the pressed arch.
        const step = style === 'coupe' ? 22.5 : 30;
        const at = (deg: number, r: number): ZY => [a + Math.sin((deg * Math.PI) / 180) * r, f.r + Math.cos((deg * Math.PI) / 180) * r];
        for (let d = -90; d < 90; d += step) quad(sign, [at(d, R), at(d, R + flare), at(d + step, R + flare), at(d + step, R)]);
      }
    if (s.doors) {
      // Follow the same two planes as the pressed side, including the change
      // of slope at the waist. All of this trim dents with the door skin.
      const { pulls, y, bottom, front, metal } = s.doors;
      const point = (z: number, h: number, lift: number): Vec3 => [sign * (x(z, h) - proud + lift), h, z];
      const face = (p: Vec3[], tint: Paint) => m.paintedPolygon(orientToward(p, [sign * 10, y, 0]), tint, y - 0.02, y + 0.02);
      const cut = (z: number, a: number, b: number) => face([
        point(z - 0.006, a, 0.004), point(z + 0.006, a, 0.004),
        point(z + 0.006, b, 0.004), point(z - 0.006, b, 0.004),
      ], shade(paint, -0.58));
      const shutLine = (z: number) => {
        // Stop at the wheel opening when the rear edge runs above it.
        if (z < f.ra - R && z > f.fa + R) cut(z, bottom, waistY);
        cut(z, waistY, y + 0.064);
      };
      if (front !== undefined) shutLine(front);
      for (const z of pulls) {
        // A tapered shadow under the raised grip. Short metal levers on
        // chrome trim, body colour on the later cars.
        const bar = (w: number, h: number, lift: number, tint: Paint) => face([
          point(z - w + 0.012, y - h, lift), point(z + w - 0.012, y - h, lift),
          point(z + w, y + h, lift), point(z - w, y + h, lift),
        ], tint);
        bar(0.103, 0.032, 0.006, shade(paint, -0.65));
        bar(0.081, 0.015, 0.018, { bottom: shade(paint, -0.15), top: metal ? steel : shade(paint, 0.45) });
        // The sliding door opens at its leading edge. The trailing
        // shut line follows the next pillar, well behind the handle.
        shutLine(style === 'minivan' && z === pulls[1] ? s.pillars[2] : z + 0.155);
      }
    }
    for (const patch of s.patches ?? []) for (const tri of ears(patch)) quad(sign, tri.map((k) => patch[k]));
    for (const [yc, h, only] of s.bands ?? []) {
      const y0 = yc - h / 2,
        y1 = yc + h / 2;
      // Where each arch (and its flare) crosses the band's top.
      const chord = (y: number) => Math.sqrt(Math.max(0, (R + flare) ** 2 - (y - f.r) ** 2));
      const c = Math.max(chord(y1), chord(y0));
      const spans: [number, number][] = [
        [s.front + nose[1], f.fa - c],
        [f.fa + c, f.ra - c],
        [f.ra + c, s.back - tail[1]],
      ];
      for (const [z0, z1] of only === 'ends' ? [spans[0], spans[2]] : only === 'between' ? spans.slice(1, 2) : spans)
        if (z1 > z0 + 0.02)
          quad(sign, [
            [z0, y0],
            [z1, y0],
            [z1, y1],
            [z0, y1],
          ]);
    }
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
  const taper = s.taper ?? 0.06;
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
    [rail, railIn, railBase = railIn] = s.rail ?? [0.04, 0.07];
  const wrap = s.wrap ?? 0.06;
  const glassy = (band: number) => band >= 0 && band < P.length - 1 && s.glassEdges[band];
  // The windshield's top: the end of the first run of glass (a cowl may stand below it).
  let shieldTop = s.glassEdges.indexOf(true);
  while (shieldTop > 0 && glassy(shieldTop)) shieldTop++;
  if (glassy(0)) shieldTop = 1;
  // Each section: 13 points across, from the left belt over the roof to the right belt.
  const sections = P.map(([z, y], i): Vec3[] => {
    const k = Math.max(0, Math.min(1, (y - belt) / (crown + rail + 0.02)));
    const c = crown * k,
      r = rail * k;
    const ys = Math.max(belt, y - c - r);
    // The windshield's top bows back at its corners; the rear glass's tops bow forward.
    const back = s.rearWrap ?? wrap;
    const bow =
      i === 0 && s.baseWrap ? s.baseWrap : k * (i === shieldTop ? wrap : i !== 1 && glassy(i) && i >= 1 ? -back : i !== shieldTop && glassy(i - 1) && i >= 2 ? -back * 0.5 : 0);
    const x1 = sideX(ys, z + bow);
    const zAt = (x: number) => z + bow * (x / x1) ** 2;
    const x2 = x1 - 0.03,
      x3 = x1 - (railBase + (railIn - railBase) * Math.max(0, Math.min(1, (y - belt) / (roof - belt))));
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
      // Roof paint covers the roof: the crown of the bands within 15 cm of its height.
      const crownStrip = j >= 3 && j < across - 4 && Math.min(P[b][1], P[b + 1][1]) > roof - 0.15;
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
    // Wrapped glass runs out over the rail; otherwise the rail frames it.
    const edge = s.wrapGlass === true || (s.wrapGlass === 'front' && b === 0) ? 1 : 3;
    for (let k = b; k <= e; k++) {
      const t0 = k === b ? Math.min(0.4, 0.05 / length(k)) : 0;
      const t1 = k === e ? 1 - Math.min(0.4, 0.05 / length(k)) : 1;
      if (k === b) rows.push(sections[k].slice(edge, across - edge).map((p, j) => lerp(p, sections[k + 1][j + edge], t0)));
      rows.push(sections[k].slice(edge, across - edge).map((p, j) => lerp(p, sections[k + 1][j + edge], t1)));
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
    if (s.blackout && b > 0) {
      // Blacked out round the rear glass too: the whole band, dark, under the glass.
      const band = new MeshData();
      for (let k = b; k <= e; k++)
        for (let j = 3; j < across - 4; j++) {
          const q = quad([sections[k][j], sections[k][j + 1], sections[k + 1][j + 1], sections[k + 1][j]]);
          if (q) band.paintedPolygon(q, s.pillarPaint ?? charcoal, f.clr, f.H);
        }
      const lift = band.positions.map((v, i) => {
        // 3 mm out from the cabin's middle, under the glass's 6 mm.
        const p = Math.floor(i / 3) * 3;
        const d = sub3([band.positions[p], band.positions[p + 1], band.positions[p + 2]], inside(band.positions[p + 2]));
        return v + (d[i % 3] / (Math.hypot(...d) || 1)) * 0.003;
      });
      band.positions.splice(0, band.positions.length, ...lift);
      m.append(band);
    }
    const pane = new MeshData();
    for (let i = 0; i < lifted.length - 1; i++)
      for (let j = 0; j < lifted[i].length - 1; j++) {
        const q = quad([lifted[i][j], lifted[i][j + 1], lifted[i + 1][j + 1], lifted[i + 1][j]]);
        if (q) pane.paintedPolygon(q, glass, belt, roof);
      }
    const start = m.vertexCount;
    m.append(pane.smooth(55));
    if (m.vertexCount > start) panes.push({ start, end: m.vertexCount, kind: b === s.glassEdges.indexOf(true) ? 'windshield' : 'window' });
    if (b === 0 && s.cowlBand) {
      // The cowl: black across the windshield's base, from the paint up onto the glass.
      const t = Math.min(0.5, (s.cowlBand + 0.02) / length(0));
      const lo = sections[0].slice(edge, across - edge),
        hi = lo.map((p, j) => lerp(p, sections[1][j + edge], t));
      for (let j = 0; j < lo.length - 1; j++) {
        const q = quad([lo[j], lo[j + 1], hi[j + 1], hi[j]].map((p): Vec3 => [p[0], p[1] + 0.008, p[2] - 0.004]));
        if (q) m.paintedPolygon(q, charcoal, f.clr, f.H);
      }
    }
  }

  // Side windows: the side's outline shrunk by a thin frame (the rail frames their tops too),
  // then cut at each pillar.
  const frame = s.glassFrame ?? 0.035;
  const upper = sections.map((sec): ZY => [sec[1][2], sec[1][1]]);
  // A dipping beltline: the bottom edge follows the lower body's top, up to the belt.
  const lower: ZY[] =
    s.glassSill === undefined
      ? []
      : [...new Set([...s.top.map(([z]) => z), P[0][0], P[P.length - 1][0]])]
          .filter((z) => z >= P[0][0] && z <= P[P.length - 1][0])
          .sort((a, b) => b - a)
          .map((z): ZY => [z, Math.min(belt, interp(s.top, z) + s.glassSill!)]);
  const outline = insetOutline([...upper, ...lower], frame);
  // A slanted C-pillar: the glass ends on a line, `frame` ahead of it.
  const end = s.sideGlassEnd;
  const cut = (pts: ZY[], gap: number) => {
    const ended = Array.isArray(end) ? clipLine(pts, end[0], end[1], gap) : pts;
    return s.beltLine ? clipAbove(ended, s.beltLine[0], s.beltLine[1], gap) : ended;
  };
  const ended = cut(outline, frame);
  const above = s.glassBottom ? clipOver(ended, ...s.glassBottom) : ended;
  const flip = ([z, y]: ZY): ZY => [z, -y];
  const inner = s.glassTop ? clipOver(above.map(flip), flip(s.glassTop[0]), flip(s.glassTop[1])).map(flip) : above;
  // The seal's outline: the side's own, cut at the C-pillar's line itself.
  const raw = sections.map((sec): ZY => [sec[1][2], sec[1][1]]);
  const sealed = s.seal === undefined ? [] : Array.isArray(end) ? clipLine(raw, end[0], end[1], 0) : raw;
  const mid = (P[0][0] + P[P.length - 1][0]) / 2;
  if (s.blackout) {
    // The blacked-out frame: a dark plate behind the glass, reaching `blackout` past its edges.
    // Under the glass the plate stops where it does: the belt's paint runs up to the glass.
    const out = Math.max(0.002, frame - s.blackout);
    const ended = insetOutline(
      sections.map((sec): ZY => [sec[1][2], sec[1][1]]),
      out,
    );
    const plate = s.beltLine ? clipAbove(Array.isArray(end) ? clipLine(ended, end[0], end[1], out) : ended, s.beltLine[0], s.beltLine[1], frame - 0.008) : cut(ended, out);
    const from = s.sideGlassStart === undefined ? -Infinity : s.sideGlassStart + 0.05 - s.blackout;
    const to = typeof end === 'number' ? end - 0.05 + s.blackout : Infinity;
    const band = clipZ(plate, from, to);
    if (band.length >= 3)
      for (const sign of [-1, 1]) {
        const pts = band.map(([zz, y]): Vec3 => [sign * (sideX(y, zz) + 0.003), y, zz]);
        for (const tri of ears(band)) m.paintedPolygon(orientToward(tri.map((k) => pts[k]), [sign * 10, belt, mid]), s.pillarPaint ?? charcoal, f.clr, f.H);
      }
  }
  // A colored frame: the whole outline drawn just under the glass, showing round its edges.
  if (s.frameColor !== undefined) {
    const raw = [...upper, ...lower];
    const whole = Array.isArray(end) ? clipLine(raw, end[0], end[1], 0) : clipZ(raw, -Infinity, typeof end === 'number' ? end : Infinity);
    if (whole.length >= 3)
      for (const sign of [-1, 1]) {
        const pts = whole.map(([z, y]): Vec3 => [sign * (sideX(y, z) + 0.003), y, z]);
        for (const tri of ears(whole)) m.paintedPolygon(orientToward(tri.map((k) => pts[k]), [sign * 10, belt, mid]), s.frameColor, f.clr, f.H);
      }
  }
  // Half each pillar's width, and the glass's edges either side of it.
  const halfWidth = (i: number) => (s.pillarWidths?.[i] ?? s.pillarWidth ?? 0.1) / 2;
  const onGlass = (sign: number, poly: ZY[], color: Paint, y0: number, y1: number) => {
    const pts = poly.map(([z, y]): Vec3 => [sign * (sideX(y, z) + 0.006), y, z]);
    for (const tri of ears(poly)) m.paintedPolygon(orientToward(tri.map((k) => pts[k]), [sign * 10, belt, mid]), color, y0, y1);
  };
  for (const sign of [-1, 1]) {
    const cuts = [s.sideGlassStart === undefined ? -Infinity : s.sideGlassStart + 0.05, ...s.pillars, typeof end === 'number' ? end : Infinity];
    for (let k = 0; k < cuts.length - 1; k++) {
      const window = clipZ(inner, cuts[k] + (k > 0 ? halfWidth(k - 1) : 0.05), cuts[k + 1] - (k < cuts.length - 2 ? halfWidth(k) : 0.05));
      if (window.length < 3) continue;
      if (s.seal !== undefined) {
        // A rubber seal round the window: the frame's width out from the glass, under it.
        const seal = clipZ(sealed, cuts[k] + 0.05 - frame, cuts[k + 1] - 0.05 + frame);
        const sp = seal.map(([z, y]): Vec3 => [sign * (sideX(y, z) + 0.003), y, z]);
        for (const tri of ears(seal)) m.paintedPolygon(orientToward(tri.map((k) => sp[k]), [sign * 10, belt, mid]), s.seal, f.clr, f.H);
      }
      // A body-colored A-pillar across the first window, glass either side of it.
      let pieces = [window];
      if (k === 0 && s.aPillar) {
        const [a, b, w] = s.aPillar;
        const shift = ([z, y]: ZY): ZY => [z + w, y];
        pieces = [clipLine(window, a, b, 0), behindLine(window, shift(a), shift(b))];
        const band = behindLine(clipLine(window, shift(a), shift(b), 0), a, b);
        if (band.length >= 3) onGlass(sign, band, sides, f.clr, f.H);
      }
      // Slanted pillars split the windows further.
      for (const [lower, upper, half] of s.slantPillars ?? []) pieces = pieces.flatMap((w) => [clipLine(w, lower, upper, half), clipBehind(w, lower, upper, half)]);
      for (const piece of pieces) {
        if (piece.length < 3) continue;
        // The rear quarter window under an eased rear window is concave: cut it into ears.
        const start = m.vertexCount;
        onGlass(sign, piece, glass, belt, roof);
        panes.push({ start, end: m.vertexCount, kind: 'window' });
      }
    }
  }
  // Slanted pillars in their own color, on the glass's plane (behind the side glass's end too).
  for (const [lower, upper, half, color] of s.slantPillars ?? []) {
    if (color === undefined) continue;
    const band = clipLine(clipBehind(outline, lower, upper, -half), lower, upper, -half);
    if (band.length < 3) continue;
    for (const sign of [-1, 1]) {
      const pts = band.map(([zz, y]): Vec3 => [sign * (sideX(y, zz) + 0.006), y, zz]);
      for (const tri of ears(band)) m.paintedPolygon(orientToward(tri.map((k) => pts[k]), [sign * 10, belt, mid]), color, f.clr, f.H);
    }
  }

  // Pillars in their own color: the gap between the windows, on the glass's plane.
  const sail = s.sailPaint === 'paint' ? sides : (s.sailPaint ?? s.pillarPaint);
  if (s.pillarPaint !== undefined || sail !== undefined)
    for (const sign of [-1, 1])
      for (const [z0, z1, color] of [
        ...(s.pillarPaint === undefined ? [] : s.pillars.map((z, i): [number, number, Color] => [z - halfWidth(i), z + halfWidth(i), s.pillarPaint!])),
        ...(s.sideGlassStart === undefined || sail === undefined ? [] : [[-Infinity, s.sideGlassStart, sail] as [number, number, Color]]),
      ]) {
        const band = clipZ(inner, z0, z1);
        if (band.length < 3) continue;
        const pts = band.map(([zz, y]): Vec3 => [sign * (sideX(y, zz) + 0.006), y, zz]);
        for (const tri of ears(band)) m.paintedPolygon(orientToward(tri.map((k) => pts[k]), [sign * 10, belt, mid]), color, f.clr, f.H);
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

/**
 * Dashboard, gauges, screen and a tilted steering wheel in front of the driver's eye, seen only
 * from the seat (specs/58-seat-view.md#interiors).
 */
function cockpit(f: Frame, s: CarShape, sideX: Greenhouse['sideX'], paint: Color): Cockpit {
  const c = newCockpit();
  const d = dashLayout(f, s);
  const half = sideX(d.top, (d.front + d.back) / 2) * 0.97;
  carDash(c, f.eye, { ...d, half }, seatColors, paint);
  // The exterior shell is one-sided. Line the cavity below the windows
  // from the inside so looking past the steering column never reveals road.
  const [front, belt] = s.cabin[0];
  const back = s.cabin[s.cabin.length - 1][0];
  const base = f.eye[1] - 0.96;
  const rim: Vec3[] = [
    [-sideX(belt, front), belt, front], [sideX(belt, front), belt, front],
    [sideX(belt, back), belt, back], [-sideX(belt, back), belt, back],
  ];
  const bottom: Vec3[] = rim.map(([x, , z]) => [x, base, z]);
  const center: Vec3 = [0, base + 0.2, (front + back) / 2];
  for (let i = 0; i < rim.length; i++) {
    const j = (i + 1) % rim.length;
    c.body.polygon(orientToward([rim[i], rim[j], bottom[j], bottom[i]], center), seatColors.floor);
  }
  c.body.polygon(orientToward(bottom, center), shade(seatColors.floor, -0.2));
  return c;
}

/**
 * A bumper wrapped round the nose or the tail as the body rounds in plan, reaching the spec's
 * length in the middle and tucking in to the side at its ends.
 */
function bumper(m: MeshData, f: Frame, s: CarShape, end: 'front' | 'back', y: number, h: number, color: Color = s.bumper) {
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
  m.tube(rings, color);
}

/** EM1. Follow the hood up and out to the amber corners. Use the same
 * outline on the light draws so braking never covers the clear strip. */
function civicTrim(m: MeshData, s: CarShape, paint: Color, lamps?: MeshData, halos?: MeshData, brakes?: MeshData) {
  const front = s.front, rear = s.back;
  const face = (dst: MeshData, points: Vec3[], dir: number, color: Paint) =>
    dst.paintedPolygon(orientToward(points, [0, 0.6, dir * 10]), color, 0.755, 0.853);
  // The shallow trapezoid between the lamps and a much deeper intake
  // flanked by the two corner ducts, all returned into the painted shell.
  const vent = (x: number, y: number, w: number, h: number, rake: number) => {
    const ring = (d: number, pad: number): Vec3[] => {
      const at = (u: number, v: number): Vec3 => [x + u * (w / 2 + pad + v * 0.016), y + v * (h / 2 + pad), front + d + v * rake];
      return [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)];
    };
    const depth = rake ? -0.034 : -0.014;
    const lip = ring(depth, 0.014), opening = ring(depth + 0.005, 0);
    m.tube([ring(0.055, 0.016), lip, opening], i => i === 0 ? paint : shade(paint, -0.38), { caps: false });
    face(m, opening, -1, 0x171b22);
    face(m, [[x - w/2, y, front + depth - 0.003], [x + w/2, y, front + depth - 0.003],
      [x + w/2, y + 0.01, front + depth - 0.003], [x - w/2, y + 0.01, front + depth - 0.003]], -1, 0x434850);
  };
  // A low painted air dam returns around both corners, below the inlets.
  const chin = (x: number, depth: number): Vec3[] => [
    [x, 0.223, front + depth], [x, 0.187, front + depth - 0.016], [x, 0.186, front + depth + 0.06],
  ];
  const lip = [chin(-0.85, 0.25), chin(-0.76, -0.006), chin(0.76, -0.006), chin(0.85, 0.25)];
  for (let k = 1; k < lip.length; k++) {
    const a = lip[k - 1], b = lip[k];
    face(m, [a[0], b[0], b[1], a[1]], -1, paint);
    m.polygon(orientToward([a[1], b[1], b[2], a[2]], [0, -2, front]), shade(paint, -0.32));
  }
  vent(0, 0.624, 0.57, 0.077, 0.014);
  vent(0, 0.333, 0.77, 0.166, 0);
  for (const side of [-1, 1]) {
    vent(side * 0.634, 0.323, 0.124, 0.11, 0);
    const head = (x: number, y: number, z: number): Vec3 => [side * x, y, front + z];
    // Break at the leading edge of the hood. A flat lens cuts back
    // through the metal midway up the lamp even if all corners are clear.
    const rows = [
      [head(0.36, 0.58, -0.041), head(0.657, 0.584, -0.04), head(0.756, 0.59, -0.019)],
      [head(0.407, 0.664, -0.024), head(0.653, 0.67, -0.021), head(0.745, 0.66, -0.008)],
      [head(0.51, 0.716, 0.107), head(0.65, 0.73, 0.176), head(0.718, 0.719, 0.188)],
    ];
    const [base, mid, top] = rows;
    const outline = [...base, mid[2], ...top.slice().reverse(), mid[0]];
    m.tube([outline.map(([x, y, z]): Vec3 => [x * 0.96, y - 0.058, z + 0.135]), outline],
      (_, i) => i === 2 || i === 3 ? amber : charcoal, { caps: false });
    for (let i = 0; i < 2; i++) {
      const a = rows[i], b = rows[i + 1];
      const lens = [a[0], a[1], b[1], b[0]];
      face(m, lens, -1, i ? 0xc4d2dc : 0xf5f0e7);
      face(m, [a[1], a[2], b[2], b[1]], -1, i ? amber : 0xe48b23);
      if (lamps) face(lamps, lens.map(([x, y, z]) => [x, y, z - 0.007]), -1, 0xfffbe8);
    }
    const tail = (x: number, y: number, d = 0): Vec3 => [side * x, y, rear + 0.02 - d];
    const red = [tail(0.365, 0.755), tail(0.758, 0.755, 0.009), tail(0.688, 0.853, 0.007), tail(0.384, 0.853)];
    const clear = [tail(0.357, 0.684), tail(0.778, 0.684, 0.009), red[1], red[0]];
    const wrap = [clear[0], clear[1], ...red.slice(1), red[0]];
    m.tube([wrap.map(([x, y, z]): Vec3 => [x * 1.03, y, z - 0.145]), wrap],
      (_, i) => i === 1 ? steel : 0x8e1c24, { caps: false });
    face(m, red, 1, brake);
    face(m, clear, 1, steel);
    if (lamps) face(lamps, red.map(([x, y, z]) => [x, y, z + 0.007]), 1, rearLamps.running);
    if (brakes) face(brakes, red.map(([x, y, z]) => [x, y, z + 0.014]), 1, rearLamps.braking);
    if (halos) {
      lampHalo(halos, side * 0.55, 0.65, front - 0.12, headHalo.radius, headHalo.color);
      lampHalo(halos, side * 0.55, 0.8, rear + 0.12, tailHalo.radius, tailHalo.color);
    }
    // The low rocker returns into a dark rubber seam at the sill.
    const sill = (z: number): Vec3[] => [[side * 0.84, 0.168, z], [side * 0.861, 0.168, z],
      [side * 0.861, 0.207, z], [side * 0.853, 0.247, z], [side * 0.84, 0.251, z]];
    m.tube([sill(-0.965), sill(0.965)], (_, i) => i === 0 ? rubber : paint);
    // Narrow painted rubbing strip, split at the door shut line.
    for (const [a, b] of [[-0.935, 0.409], [0.43, 0.925]]) {
      const strip = (y: number, lift: number): Vec3 => [side*(0.852 + lift), y, a];
      const section = [strip(0.48, -0.004), strip(0.495, 0.013), strip(0.526, 0.013), strip(0.538, -0.004)];
      m.tube([section, section.map(([x, y]): Vec3 => [x, y, b])], (_, i) => i === 0 ? shade(paint, -0.42) : paint);
    }
  }
  // Recess matching the pressing around the licence plate.
  const recess = (w: number, h: number, z: number): Vec3[] => [[-w, 0.743 - h, z], [w, 0.743 - h, z], [w + 0.014, 0.743 + h, z], [-w - 0.014, 0.743 + h, z]];
  m.tube([recess(0.264, 0.119, rear - 0.023), recess(0.29, 0.139, rear + 0.007)], shade(paint, -0.4), { caps: false });
  face(m, recess(0.264, 0.119, rear + 0.003), 1, shade(paint, -0.18));
  m.cylinder([0.43, 0.288, rear - 0.21], [0.43, 0.288, rear + 0.042], 0.05, 0.05, 8, steel);
  m.cylinder([0.43, 0.288, rear + 0.043], [0.43, 0.288, rear + 0.048], 0.04, 0.04, 8, 0x181a1d);
}

/** The GT4 lights sweep up the front fenders. Keep the glowing face
 * on exactly the same sloped plane as the reflector and four light points. */
function caymanLamp(body: MeshData, lamps: MeshData | undefined, side: number) {
  const at = (x: number, y: number, depth: number): Vec3 =>
    [side * x, y, -2.292 + (y - 0.62) * 2.19 + depth];
  const edge = (scale: number, d: number) =>
    [[0.477, 0.608], [0.671, 0.619], [0.758, 0.651], [0.782, 0.75], [0.758, 0.797], [0.632, 0.776], [0.556, 0.716]]
      .map(([x, y]) => at(0.64 + (x - 0.64) * scale, 0.7 + (y - 0.7) * scale, d));
  const toward: Vec3 = [0, 5, -4];
  body.tube([edge(1.11, 0.15), edge(1.08, -0.005), edge(1, 0)], i => i === 0 ? charcoal : steel, { caps: false });
  body.paintedPolygon(orientToward(edge(1, 0), toward), { bottom: 0x252935, top: 0x657181 }, 0.6, 0.8);
  for (const [x, y] of [[0.565, 0.638], [0.68, 0.654], [0.62, 0.723], [0.716, 0.749]]) {
    body.polygon(orientToward([at(x - 0.029, y, -0.008), at(x + 0.019, y, -0.008),
      at(x + 0.029, y + 0.017, -0.008), at(x - 0.019, y + 0.017, -0.008)], toward), 0xe7eff6);
  }
  lamps?.polygon(orientToward(edge(0.94, -0.018), toward), 0xfffbe8);
}

/** Lights, bumpers, grille and plate. */
function trim(m: MeshData, f: Frame, s: CarShape, style: CarStyle, lamps?: MeshData, halos?: MeshData, brakes?: MeshData, paint?: Color): PlateBlank | undefined {
  const hw = f.W / 2;
  const rally = () => ({ m, f, s, paint: paint ?? 0, half: endRounding(f, s).half, glassX: greenhouseFit(f, s).sideX, lamps, halos, brakes });
  if (style === 'grpb') return void grpbParts(rally());
  const noseTop = interp(s.top, s.front),
    tailTop = interp(s.top, s.back);
  const zf = s.lampsAt?.front?.[0] ?? s.front - 0.012;
  const zb = s.lampsAt?.back?.[0] ?? s.back;
  // Bumpers reach the spec length. The Maluch's are thin chrome blades.
  const maluch = style === 'maluch';
  const bumperH = style === 'offroad' || style === 'pickup' ? 0.2 : maluch ? 0.11 : 0.15;
  const by = f.clr + (maluch ? 0.17 : 0.12);
  const [fy, fh] = s.bumpers?.front ?? [by, bumperH];
  const [ry, rh] = s.bumpers?.back ?? [by, bumperH];
  const bumperColor = s.bumperPaint && paint !== undefined ? paint : s.bumper;
  bumper(m, f, s, 'front', fy, fh, bumperColor);
  if (style !== 'offroad') bumper(m, f, s, 'back', ry, rh, bumperColor);
  if (style === 'wrc') return void wrcParts(rally());
  if (s.lips) {
    // Panels on the nose's and tail's faces, a couple of centimeters proud: the front one a
    // lower intake set into the valance, the rear one the full width of the face.
    const [ly0, lh0, lw0 = 0.7, in0 = 0] = s.lips.front,
      [ly1, lh1, lw1 = 0.86, in1 = 0] = s.lips.back;
    // Set back (even by nothing), a flat panel facing out; otherwise a box standing proud.
    const panel = (y: number, z: number, w: number, h: number, out: number) =>
      m.polygon(
        orientToward(
          [
            [-w / 2, y - h / 2, z],
            [w / 2, y - h / 2, z],
            [w / 2, y + h / 2, z],
            [-w / 2, y + h / 2, z],
          ],
          [0, y, z + out * 10],
        ),
        charcoal,
      );
    if (style === 'sedan') {
      // The lower intake follows the bumper return, with paint separating it
      // from the two fog-light recesses. The lenses are unlit reflectors.
      const point = (x: number, y: number, lift = 0): Vec3 =>
        [x, y, f.zF - 0.004 + (fy - fh / 2 - y) * 0.26 - lift];
      const recess = (vertices: Vec3[]) => {
        const lip = orientToward(vertices, [0, 0, -10]);
        m.polygon(lip, charcoal);
        // Wrap the exposed edges into the painted nose. The top of each
        // side opening already meets the underside of the bumper.
        const back = ([x, y]: Vec3): Vec3 => [x, y, s.front + 0.006];
        for (let i = 0; i < lip.length; i++) {
          const a = lip[i], b = lip[(i + 1) % lip.length];
          if (Math.min(a[1], b[1]) < fy - fh / 2) m.polygon([a, back(a), back(b), b], shade(bumperColor, -0.25));
        }
      };
      const half = f.W * s.ends * lw0 / 2, y = ly0 - lh0 / 2;
      recess([point(-half * 0.83, y), point(half * 0.83, y), point(half, y + lh0), point(-half, y + lh0)]);
      for (const side of [-1, 1]) {
        recess([point(side * 0.408, 0.28), point(side * 0.78, 0.28), point(side * 0.775, 0.4), point(side * 0.49, 0.4)]);
        const lens = Array.from({ length: 6 }, (_, i) => {
          const angle = -i * Math.PI / 3;
          return point(side * 0.675 + 0.045 * Math.cos(angle), 0.349 + 0.045 * Math.sin(angle), 0.004);
        });
        m.polygon(lens, 0x929da2);
      }
    } else if (s.lips.front[3] !== undefined) panel(ly0, s.front - 0.027 + in0, f.W * s.ends * lw0, lh0, -1);
    else m.box(0, ly0, s.front, f.W * s.ends * lw0, lh0, 0.054, charcoal);
    // The sedan's tail rises above its sill. Return the valance into
    // the underside so no daylight shows between it and the bumper.
    if (style === 'sedan') {
      const w = f.W * s.ends * lw1 / 2;
      const valance = (x: number): Vec3[] => [
        [x, ly1 + 0.16, s.back - 0.194], [x, ly1 + 0.16, s.back + 0.008],
        [x * 0.92, ly1 - 0.008, s.back - 0.022], [x * 0.92, ly1 + 0.026, s.back - 0.194],
      ];
      m.tube([valance(-w), valance(w)], shade(bumperColor, -0.24));
      m.polygon(orientToward([[-w, ly1 + lh1, s.back - 0.002], [w, ly1 + lh1, s.back - 0.002],
        [w * 0.91, ly1, s.back - 0.014], [-w * 0.91, ly1, s.back - 0.014]], [0, ly1, 10]), charcoal);
    } else if (s.lips.back[3] !== undefined) panel(ly1, s.back + 0.027 - in1, f.W * s.ends * lw1, lh1, 1);
    else m.box(0, ly1, s.back + 0.012, f.W * s.ends * lw1, lh1, 0.03, charcoal);
  }
  if (style === 'coupe') {
    civicTrim(m, s, bumperColor, lamps, halos, brakes);
    rearPlate(m, s, plateSpot(f, s, style).y);
    return;
  }
  // Headlights: the Maluch's out at the corners of its nose, with the indicators under them.
  const ly = s.lampsAt?.front?.[1] ?? (s.lights === 'slim' ? noseTop - 0.06 : noseTop - (maluch ? 0.105 : 0.12));
  const lx = s.lampsAt?.front?.[2] ?? hw * s.ends * (maluch ? 0.775 : 0.66);
  const [headW, headH] = maluch ? [0.22, 0.17] : [0.28, 0.11];
  const reflector = maluch || style === 'sedan' || style === 'pickup';
  const lensW = s.lights === 'slim' ? 0.36 : headW;
  const lensH = s.lights === 'slim' ? 0.07 : headH;
  // Taillights: the Maluch's tall and narrow at the corners, amber over red.
  const vertical = style === 'wagon' || style === 'pickup' || style === 'suv';
  const swept = ['rs6', 'sport', 'sedan', 'minivan'].includes(style);
  const tx = s.lampsAt?.back?.[2] ?? hw * s.ends * (maluch ? 0.9 : vertical ? 0.84 : swept ? 0.65 : 0.72);
  const ty = s.lampsAt?.back?.[1] ?? (s.bedRail ?? tailTop) - (vertical ? 0.22 : maluch ? 0.21 : 0.14);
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
  const rearLens = (dst: MeshData, sign: number, z: number, w: number, h: number, d: number, color: Paint) => {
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
    const at = (depth: number, border = 0): Vec3[] => points.map(([u, v]) => [sign * (tx + u * (w + border)), ty + v * (h + border), depth]);
    if (dst === m && (maluch || style === 'sedan' || style === 'pickup')) {
      // Inset a bright lens into a dark seal. Leave clearance for the existing
      // running light, indicator and brake faces, even with the lights on.
      dst.tube([at(z - d / 2 - 0.005, 0.029), at(z + d / 2 - 0.009, 0.029), at(z + d / 2)],
        segment => segment < 1 ? { bottom: 0x301015, top: 0x3f1a1e } : segment === 1 ? 0x902a2b : { bottom: brake, top: 0xff6751 }, { y0: ty - h / 2, y1: ty + h / 2 });
    } else dst.tube([at(z - d / 2), at(z + d / 2)], color);
  };
  // Lamps set into the nose's slope: each point where the hood line passes its height.
  const slopeZ = (y: number) => {
    let z = s.front;
    while (z < s.front + 0.8 && interp(s.top, z) < y) z += 0.005;
    return z;
  };
  const sunk = s.headlamps && { y: s.headlamps[0], w: s.headlamps[1], h: s.headlamps[2], x: hw * 0.69 };
  const sweptHead = style === 'rs6' || style === 'minivan';
  for (const sign of [-1, 1]) {
    const x = sign * lx;
    if (style === 'sport') caymanLamp(m, lamps, sign);
    else if (sweptHead) {
      // Shared outlines for the gasket, reflector and working lamp. The
      // outer corner reaches back onto the fender beyond the indicator.
      const van = style === 'minivan';
      const shape = van
        ? [[0.454, 0.747], [0.695, 0.77], [0.875, 0.866], [0.858, 0.952], [0.527, 0.89]]
        : [[0.463, 0.686], [0.726, 0.699], [0.865, 0.758], [0.812, 0.807], [0.517, 0.789]];
      const ring = (scale: number, offset: number) => shape.map(([u, v]): Vec3 => {
        const ax = 0.665 + scale * (u - 0.665), y = ly + scale * (v - ly);
        const depth = van ? 0.037 + (y - 0.747) * 0.503 : 0.044 + (y - 0.686) * 1.11;
        return [sign * ax, y, s.front + depth + offset];
      });
      const toward: Vec3 = [0, 3, -5];
      const rim = ring(1.09, -0.005);
      const backing = ring(1.09, 0.109).map(([x, y, z]): Vec3 => [x * 0.95, y - 0.082, z]);
      m.tube([backing, rim], (_, i) => i === 2 ? amber : paint ?? s.bumper, { caps: false });
      m.polygon(orientToward(rim, toward), van ? steel : charcoal);
      m.paintedPolygon(orientToward(ring(1, -0.009), toward), { bottom: 0x94a2ae, top: 0xe2ebf3 }, ly - 0.09, ly + 0.075);
      lamps?.polygon(orientToward(ring(0.91, -0.016), toward), 0xfffbe8);
    } else if (sunk) {
      // An oval lens in a black rim, lying on the slope.
      const ring = (r: number, out: number): Vec3[] =>
        Array.from({ length: 8 }, (_, i) => {
          const a = (i / 8) * Math.PI * 2;
          const y = sunk.y + Math.sin(a) * (sunk.h / 2) * r;
          return [sign * sunk.x + Math.cos(a) * (sunk.w / 2) * r, y, slopeZ(y) - out];
        });
      m.tube([ring(1.12, -0.02), ring(1.12, 0.008)], charcoal);
      const toward: Vec3 = [sign * sunk.x, sunk.y, s.front - 10];
      m.polygon(orientToward(ring(1, 0.014), toward), lamp);
      lamps?.polygon(orientToward(ring(0.93, 0.029), toward), 0xfffbe8);
    } else if (s.lights === 'round') {
      const r = style === 'offroad' ? 0.11 : 0.09;
      m.cylinder([x, ly - 0.02, zf + 0.03], [x, ly - 0.02, zf - 0.03], r * 1.18, r * 1.18, 8, charcoal);
      m.cylinder([x, ly - 0.02, zf], [x, ly - 0.02, zf - 0.04], r, r, 8, lamp);
    } else if (reflector) {
      // A recessed cool lens with a sloped silver return and a dark gasket.
      // The front panel sits inside the rim even at the narrow end of the sedan.
      const ring = (out: number, pad: number): Vec3[] => {
        const w = lensW / 2 + pad, h = lensH / 2 + pad;
        return [[x - w, ly - h, zf - out], [x + w, ly - h, zf - out],
          [x + w, ly + h, zf - out], [x - w, ly + h, zf - out]];
      };
      m.tube([ring(-0.025, 0.017), ring(0.034, 0.017), ring(0.034, 0.008), ring(0.026, 0)],
        band => band < 2 ? 0x2c2f34 : band === 2 ? 0x919da2 : { bottom: 0xe3edf0, top: 0x7e929e },
        { y0: ly - lensH / 2, y1: ly + lensH / 2 });
      // Split reflector chambers. The lit insert covers the divider at night.
      const split = x + sign * lensW * (maluch ? 0 : 0.18);
      m.polygon(orientToward([
        [split - 0.006, ly - lensH / 2, zf - 0.028], [split + 0.006, ly - lensH / 2, zf - 0.028],
        [split + 0.006, ly + lensH / 2, zf - 0.028], [split - 0.006, ly + lensH / 2, zf - 0.028],
      ], [x, ly, zf - 1]), 0x536671);
    } else m.box(x, ly, zf, lensW, lensH, 0.05, lamp);
    if (maluch) {
      m.box(x, ly - 0.145, zf, 0.17, 0.07, 0.04, amber);
    } else if (!sweptHead && style !== 'sport') m.box(sign * (lx + 0.2), ly - 0.02, zf, 0.08, 0.06, 0.04, amber);
    rearLens(m, sign, zb + 0.012, tw, th, 0.05, brake);
    if (vertical || style === 'compact' || style === 'hatchback') {
      const upper = style === 'wagon' || style === 'pickup' || style === 'hatchback';
      m.box(
        sign * (tx + (style === 'hatchback' ? 0.032 : 0)),
        ty + th * (upper ? 0.3 : -0.26),
        zb + 0.039,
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
      if (reflector) lamps.box(x, ly, zf - 0.027, lensW, lensH, 0.012, 0xfffbe8);
      else if (!sunk && !sweptHead && style !== 'sport') lamps.box(x, s.lights === 'round' ? ly - 0.02 : ly, zf - 0.045, hw2, hh, 0.02, 0xfffbe8);
      rearLens(lamps, sign, zb + 0.045, tw, th, 0.02, rearLamps.running);
    }
    // Brake lamps: over the taillights, a little bigger and distinctly brighter, lit while braking.
    if (brakes) rearLens(brakes, sign, zb + 0.06, tw + 0.02, th + 0.02, 0.02, rearLamps.braking);
    if (halos) {
      if (sunk) lampHalo(halos, sign * sunk.x, sunk.y, slopeZ(sunk.y) - 0.1, headHalo.radius, headHalo.color);
      else lampHalo(halos, x, s.lights === 'round' ? ly - 0.02 : ly, zf - 0.12, headHalo.radius, headHalo.color);
      lampHalo(halos, sign * tx, ty, zb + 0.12, tailHalo.radius, tailHalo.color);
    }
  }
  // Grille between the lights.
  if (style === 'suv') {
    // The Explorer's: three wide chrome bars over black, spanning lamp to lamp.
    m.box(0, ly - 0.03, zf, lx * 1.55, 0.2, 0.04, charcoal);
    for (const dy of [-0.07, 0, 0.06]) m.box(0, ly + dy, zf - 0.024, lx * 1.55, 0.035, 0.012, steel);
    // The black shut line under the hood's edge, across lamps and grille.
    m.box(0, ly + 0.09, zf, lx * 2.5, 0.035, 0.03, charcoal);
  } else if (style === 'offroad') {
    // The One Ten's: a black panel across the face between the wings, the lamps set in it, and
    // a grille of bars in the middle.
    m.box(0, ly - 0.01, zf + 0.01, f.W * 0.9, 0.36, 0.04, charcoal);
    for (const dy of [-0.12, -0.04, 0.04, 0.12]) m.box(0, ly + dy - 0.01, zf - 0.024, lx * 1.1, 0.016, 0.012, steel);
  } else if (style === 'wagon') {
    const width = 0.59;
    m.box(0, ly - 0.045, zf, width, 0.26, 0.04, charcoal);
    for (const dy of [-0.12, -0.04, 0.04]) m.box(0, ly + dy, zf - 0.024, width - 0.03, 0.016, 0.012, steel);
  } else if (style === 'sedan') {
    for (const sign of [-1, 1]) {
      // One flared chrome return with a dark mesh face replaces
      // two stacked blocks. The rear of the surround sits inside the nose.
      const opening = (width: number, height: number, z: number): Vec3[] => {
        const at = (dx: number, dy: number): Vec3 => [sign * (0.185 + dx * width), ly - 0.04 + dy * height, z];
        return [at(-0.46, -0.5), at(0.46, -0.5), at(0.5, 0.5), at(-0.5, 0.5)];
      };
      const inner = opening(0.31, 0.11, zf - 0.029);
      m.tube([opening(0.35, 0.14, zf + 0.014), inner], steel, { caps: false });
      m.polygon(orientToward(inner, [0, ly, zf - 1]), charcoal);
      for (let i = -1; i <= 1; i++) {
        const x = sign * (0.185 + i * 0.077), z = zf - 0.037;
        m.polygon([[x - 0.006, ly - 0.095, z], [x - 0.006, ly + 0.015, z],
          [x + 0.006, ly + 0.015, z], [x + 0.006, ly - 0.095, z]], 0x51565b);
      }
    }
  } else if (style === 'hatchback') {
    // A black band across the whole face, all four lamps in it, a red pinstripe along its top.
    m.box(0, ly - 0.02, zf, (lx + 0.17) * 2, 0.17, 0.03, charcoal);
    m.box(0, ly + 0.066, zf - 0.02, (lx + 0.15) * 2, 0.012, 0.012, 0xb92527);
    for (const sign of [-1, 1]) m.cylinder([sign * 0.32, ly - 0.02, zf], [sign * 0.32, ly - 0.02, zf - 0.035], 0.073, 0.073, 8, lamp);
  } else if (style === 'minivan') {
    // Sloped grille, broad at the bonnet and pulled in below the lights.
    const point = (x: number, y: number, depth = 0): Vec3 => [x, y, s.front + 0.011 + (y - 0.69) * 0.349 + depth];
    const rim = [point(-0.36, 0.71), point(0.36, 0.71), point(0.547, 0.89), point(-0.547, 0.89)];
    m.tube([rim.map(([x, y, z]): Vec3 => [x, y, z + 0.09]), rim], steel, { caps: false });
    m.polygon(orientToward(rim, [0, 1, -5]), charcoal);
    for (const y of [0.731, 0.781, 0.833]) {
      const w = 0.39 + (y - 0.7) * 0.65;
      m.polygon(orientToward([point(-w, y, -0.006), point(w, y, -0.006),
        point(w, y + 0.012, -0.006), point(-w, y + 0.012, -0.006)], [0, 1, -5]), steel);
    }
    m.box(0, 0.392, s.front - 0.01, 1.08, 0.123, 0.04, charcoal, [0.86, 1]);
    // Fog lamps in black surrounds at the bumper's corners.
    for (const sign of [-1, 1]) m.box(sign * hw * 0.83, 0.42, s.front - 0.01, 0.13, 0.08, 0.03, charcoal);
  } else if (style !== 'maluch' && style !== 'sport' && style !== 'rs6') m.box(0, s.lights === 'slim' ? f.clr + 0.28 : ly - 0.04, zf, lx * 1.2, s.lights === 'slim' ? 0.1 : 0.14, 0.04, charcoal);
  if (style === 'compact' && s.headlamps) {
    // The Neon's grin: two rows of four slots low in the bumper, a dash either side of the badge.
    const slot = (x: number, y: number, z: number, w: number, h: number) =>
      m.polygon(
        orientToward(
          [
            [x - w / 2, y - h / 2, z],
            [x + w / 2, y - h / 2, z],
            [x + w / 2, y + h / 2, z],
            [x - w / 2, y + h / 2, z],
          ],
          [x, y, z - 10],
        ),
        charcoal,
      );
    for (const [y, inset] of [
      [0.385, 0],
      [0.32, 0.02],
    ])
      for (const k of [-1.5, -0.5, 0.5, 1.5]) slot(k * 0.2 * (1 - inset), y, zf - 0.035, 0.18, 0.03);
    for (const sign of [-1, 1]) {
      const z = slopeZ(0.595);
      m.box(sign * 0.22, 0.595, z - 0.002, 0.2, 0.022, 0.028, charcoal);
    }
  } else if (style === 'compact') {
    m.box(0, by + 0.105, zf - 0.014, f.W * 0.46, 0.1, 0.032, charcoal, [0.84, 1]);
  }
  // Anchor the plate on the painted tail, above the bumper. A fixed
  // offset from ground clearance buried the sedan's and left the pickup's
  // below the bed. Keep the markings in the same body draw.
  if (maluch || style === 'sedan' || style === 'pickup' || style === 'sport') {
    rearPlate(m, s, plateSpot(f, s, style).y);
    if (style === 'pickup') {
      m.box(0, 1.245, s.back + 0.006, 0.22, 0.049, 0.035, charcoal);
      // Center step under the high rear bumper, tucked under the bed.
      m.box(0, 0.69, s.back - 0.035, 0.42, 0.16, 0.21, charcoal);
    }
  } else {
    const start = m.vertexCount;
    m.box(0, f.clr + 0.34, s.back + 0.01, 0.31, 0.15, 0.03, 0xf3f1ea);
    const { y, z } = plateSpot(f, s, style);
    return { start, end: m.vertexCount, dy: y - f.clr - 0.34, dz: z - s.back - 0.025 };
  }
  return undefined;
}

const plateHeights: Partial<Record<CarStyle, number>> = { maluch: 0.54, pickup: 1.02, sport: 0.51, sedan: 0.735, coupe: 0.743 };
/** Where one of your own goes on cars whose everyday plate the bumper covers, as their detailed bodies have it. */
const boxPlateHeights: Partial<Record<CarStyle, number>> = { compact: 0.452, hatchback: 0.77, suv: 0.947, wagon: 0.665 };
/** The face of a car's rear plate. */
function plateSpot(f: Frame, s: CarShape, style: CarStyle) {
  if (style === 'grpb') return { y: 1.0125, z: s.back - 0.02, w: 0.38, h: 0.095 };
  if (style === 'wrc') return { y: 0.46, z: f.zR + 0.004, w: 0.4, h: 0.1 };
  // On the bumper, clear of the spare.
  if (style === 'offroad') return { y: (s.bumpers?.back ?? [0.6])[0], z: s.back + 0.09, w: 0.28, h: 0.12 };
  const y = plateHeights[style];
  return y !== undefined ? { y, z: s.back + 0.021, w: 0.31, h: 0.15 } : { y: boxPlateHeights[style] ?? f.clr + 0.34, z: s.back + (style === 'compact' ? 0.087 : 0.025), w: 0.31, h: 0.15 };
}

function rearPlate(m: MeshData, s: CarShape, y: number) {
  const plate = (w: number, h: number, z: number, color: Color, x = 0, dy = 0) => {
    const a = y + dy - h / 2, b = a + h;
    m.polygon([[x - w / 2, a, z], [x + w / 2, a, z], [x + w / 2, b, z], [x - w / 2, b, z]], color);
  };
  m.box(0, y, s.back + 0.006, 0.34, 0.177, 0.025, steel);
  plate(0.31, 0.15, s.back + 0.021, 0xf3f1ea);
  plate(0.13, 0.014, s.back + 0.024, 0xb14b3f, 0, 0.049);
  for (let i = -3; i <= 3; i++) plate(i % 2 ? 0.019 : 0.025, 0.063, s.back + 0.024, 0x3c434c, i * 0.036, -0.014);
}

/** Style-specific details that make each silhouette readable from a distance. */
function details(m: MeshData, f: Frame, s: CarShape, style: CarStyle, paint: Color, wheel: MeshData, gh: Greenhouse) {
  const hw = f.W / 2;
  switch (style) {
    case 'maluch': {
      // Two louvered grilles on the engine lid, just under the rear window, either side of the
      // lid's latch: a dark panel with body-colored slats, on the lower body's falling tail.
      const ez = s.cabin[s.cabin.length - 1][0];
      const lid = (x: number, z: number, lift: number): Vec3 => [x, interp(s.top, z) + lift + 0.006, z];
      const [z0, z1] = [ez + 0.05, ez + 0.14];
      for (const sign of [-1, 1]) {
        const panel = [lid(sign * 0.09, z0, 0.005), lid(sign * 0.45, z0, 0.005), lid(sign * 0.45, z1, 0.005), lid(sign * 0.09, z1, 0.005)];
        m.polygon(orientToward(panel, [sign * 0.27, 10, z1 + 10]), charcoal);
        for (let i = 0; i < 7; i++) {
          const x = sign * (0.11 + i * 0.052);
          const slat = [
            lid(x - 0.007, z0 + 0.012, 0.009),
            lid(x + 0.007, z0 + 0.012, 0.009),
            lid(x + 0.007, z1 - 0.012, 0.009),
            lid(x - 0.007, z1 - 0.012, 0.009),
          ];
          m.polygon(orientToward(slat, [x, 10, z1 + 10]), shade(paint, -0.06));
        }
      }
      const latch = lid(0, ez + 0.01, 0.02);
      m.box(0, latch[1], latch[2], 0.04, 0.035, 0.05, charcoal);
      const [waist, lean] = s.waist!;
      for (const sign of [-1, 1]) {
        // Keep the side intake, crease and repeater on the sloping skin.
        const strip = (z: number, y: number, w: number, h: number, lift: number, color: Color, rake = 0) => {
          const at = (dz: number, dy: number): Vec3 => [
            sign * (hw - (y + dy - waist) * Math.tan(lean * Math.PI / 180) + lift), y + dy, z + dz + rake * dy,
          ];
          m.polygon(orientToward([at(-w, -h), at(w, -h), at(w, h), at(-w, h)], [sign * 10, y, z]), color);
        };
        strip(0.99, 0.775, 0.12, 0.04, 0.006, charcoal, 0.42);
        for (const y of [0.765, 0.79]) strip(0.99, y, 0.096, 0.005, 0.011, paint);
        strip(-0.08, 0.7, 1.22, 0.007, 0.009, shade(paint, -0.27));
        strip(-0.9, 0.75, 0.025, 0.015, 0.009, amber);
        // Black door mirrors on short stalks from the door's front corner.
        m.box(sign * 0.6, 0.9, -0.5, 0.09, 0.02, 0.02, charcoal);
        m.box(sign * (hw - 0.02), 0.925, -0.5, 0.09, 0.08, 0.06, charcoal);
      }
      // The POLSKI FIAT badge on the nose, off to the driver's side, and 126p on the tail.
      m.box(-0.28, interp(s.top, s.front) - 0.15, s.front - 0.008, 0.14, 0.045, 0.02, steel);
      m.box(0.36, interp(s.top, s.back) - 0.05, s.back + 0.008, 0.1, 0.03, 0.02, steel);
      break;
    }
    case 'sport': {
      // The GT4 wing has a thin, swept foil with tipped-up end plates.
      const z = s.back - 0.22, y = interp(s.top, z);
      const section = (x: number, shape: ZY[]): Vec3[] => shape.map(([d, h]) => [x, y + h, z + d]);
      const span = f.W * 0.43;
      const foil: ZY[] = [[-0.112, 0.125], [-0.045, 0.11], [0.15, 0.147], [0.149, 0.168], [-0.06, 0.146]];
      m.tube([section(-span, foil), section(span, foil)], paint);
      for (const sign of [-1, 1]) {
        const strut: ZY[] = [[-0.095, -0.021], [-0.042, 0.13], [0.038, 0.13], [0.012, -0.021]];
        const plate: ZY[] = [[-0.124, 0.123], [-0.066, 0.085], [0.143, 0.111], [0.176, 0.192], [-0.075, 0.163]];
        m.tube([section(sign * 0.424, strut), section(sign * 0.456, strut)], charcoal);
        m.tube([section(sign * (span - 0.009), plate), section(sign * (span + 0.006), plate)], charcoal);
      }
      // Carry the deck edge between the taillights. The painted outer
      // apron folds down into the diffuser without a slit above the lip.
      m.box(0, 0.772, s.back + 0.004, 0.94, 0.04, 0.019, charcoal);
      for (const side of [-1, 1]) {
        m.box(side * 0.666, 0.191, s.back - 0.055, 0.26, 0.079, 0.105, shade(paint, -0.12));
        const housing: Vec3[] = [[0.416, 0.771], [0.526, 0.709], [0.811, 0.694],
          [0.846, 0.773], [0.781, 0.817], [0.684, 0.825]].map(([x, y]) => [side * x, y, s.back + 0.006]);
        m.polygon(orientToward(housing, [0, 0.76, 5]), charcoal);
      }
      // Splayed ducts and the wide lower opening above the splitter.
      const duct = (points: number[][]) => {
        const ring = (d: number): Vec3[] => points.map(([x, y]) => [x, y, s.front + d]);
        m.tube([ring(0.019), ring(-0.028)], shade(paint, -0.3), { caps: false });
        m.polygon(orientToward(ring(-0.028), [0, 0.25, -5]), 0x171b1e);
      };
      duct([[-0.41, 0.16], [0.41, 0.16], [0.302, 0.347], [-0.302, 0.347]]);
      for (const side of [-1, 1]) {
        duct([[side * 0.482, 0.184], [side * 0.792, 0.184], [side * 0.774, 0.437],
          [side * 0.685, 0.475], [side * 0.374, 0.449]]);
        m.box(side * 0.582, 0.403, s.front - 0.03, 0.327, 0.017, 0.022, 0x53595c);
        // Recessed twin tips below the plate.
        const x = side * 0.339;
        m.cylinder([x, 0.232, s.back], [x, 0.232, s.back + 0.042], 0.082, 0.082, 8, steel);
        m.cylinder([x, 0.232, s.back + 0.04], [x, 0.232, s.back + 0.048], 0.064, 0.064, 8, 0x141618);
      }
      // The Cayman intake begins behind the door seam. Its rear lip
      // stands proud of the panel and folds back over the dark throat.
      for (const sign of [-1, 1]) {
        const inlet = (offset: number, scale: number): Vec3[] =>
          [[0.465, 0.34], [0.474, 0.644], [0.566, 0.716], [0.749, 0.693], [0.592, 0.363]]
            .map(([z, y]) => [sign * (hw + offset * (z - 0.45)), 0.535 + (y - 0.535) * scale, 0.59 + (z - 0.59) * scale]);
        const rim = inlet(0.064, 1);
        m.tube([inlet(-0.11, 1.08), rim], shade(paint, -0.24), { caps: false });
        m.polygon(orientToward(rim, [sign * 10, 0.5, f.ra]), charcoal);
      }
      break;
    }
    case 'suv':
    case 'wagon': {
      // Roof rails.
      // The Explorer's are low silver ones, along the whole roof.
      const suv = style === 'suv';
      const z0 = s.cabin[2][0] + 0.15,
        z1 = s.cabin[suv ? s.cabin.length - 4 : 3][0] - 0.1;
      const x = gh.roofHalf * 0.82,
        y = gh.roofAt(x) - (suv ? 0.02 : 0);
      // The S123's stand up to its full height (spec 50, closer fit).
      const lift = style === 'wagon' ? f.H - 0.06 - y : 0;
      for (const sign of [-1, 1]) {
        m.box(sign * x, y + 0.045 + lift, (z0 + z1) / 2, 0.05, 0.03, z1 - z0, style === 'wagon' || suv ? steel : charcoal);
        // The Explorer's sit flush on the roof; others stand on feet.
        if (!suv) for (const z of [z0 + 0.05, z1 - 0.05]) m.box(sign * x, y + (0.04 + lift) / 2, z, 0.06, 0.04 + lift, 0.08, charcoal);
      }
      if (style === 'suv') {
        // The spoiler over the hatch glass, black underneath.
        const [hz, hy] = s.cabin[s.cabin.length - 3];
        m.box(0, hy + 0.015, hz - 0.01, gh.roofHalf * 1.9, 0.04, 0.1, charcoal);
        // A shark-fin antenna toward the back of the roof, the roof's highest point.
        const fz = s.cabin[s.cabin.length - 5][0] + 0.3,
          fy = gh.roofAt(0);
        m.box(0, (fy + f.H) / 2 - 0.005, fz, 0.05, f.H - fy + 0.01, 0.16, charcoal, [1, 0.4]);
      }
      if (style === 'wagon') {
        // A chrome strip along the flank, and chrome tops on the black bumpers.
        for (const sign of [-1, 1]) m.box(sign * (hw + 0.002), 0.78, (s.front + s.back) / 2, 0.01, 0.018, s.back - s.front - 0.5, steel);
        const [fy, fh] = s.bumpers?.front ?? [0, 0],
          [by, bh] = s.bumpers?.back ?? [0, 0];
        m.box(0, fy + fh / 2 + 0.015, f.zF + 0.055, f.W * s.ends * 0.98, 0.03, 0.09, steel);
        m.box(0, by + bh / 2 + 0.015, f.zR - 0.04, f.W * s.ends * 0.98, 0.03, 0.06, steel);
      }
      break;
    }
    case 'rs6': {
      // The rail follows the roof's actual crown and tapers into the metal at both ends.
      const roofEnd = s.cabin[s.cabin.length - 3];
      const rail = gh.roofHalf * 0.9;
      for (const sign of [-1, 1]) {
        const ring = (z: number, height: number): Vec3[] => {
          const x = sign * rail, y = gh.topAt(x, z) ?? gh.roofAt(x);
          return [[x - 0.02, y - 0.022, z], [x - 0.016, y + height, z],
            [x + 0.016, y + height, z], [x + 0.02, y - 0.022, z]];
        };
        m.tube([ring(0.23, 0.004), ring(0.45, 0.042), ring(1.3, 0.042), ring(roofEnd[0], 0.008)], charcoal);
      }
      // A spoiler from the roof's end out over the tailgate glass, black under its lip.
      const [gz, gy] = s.cabin[s.cabin.length - 2];
      const visor = (x: number): Vec3[] => [[x, gy - 0.107, gz + 0.04], [x, roofEnd[1] - 0.015, roofEnd[0] - 0.1],
        [x, roofEnd[1] + 0.008, roofEnd[0]], [x, gy + 0.024, gz + 0.156], [x, gy - 0.046, gz + 0.11]];
      m.tube([visor(-0.595), visor(0.595)], (_, i) => i === 3 || i === 4 ? charcoal : paint);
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
      m.tube([grille(nose - 0.035), grille(nose + 0.064)], 0x17191b);
      for (const sign of [-1, 1]) m.box(sign * hw * 0.62, f.clr + 0.16, nose, 0.36, 0.14, 0.05, 0x17191b);
      m.box(0, f.clr + 0.04, nose + 0.05, f.W * 0.8, 0.03, 0.12, charcoal);
      // The RS 6 has pressed, body-coloured arches. Follow each wheel opening
      // and roll the outer edge into the leaning side above the waist.
      const [waist, lean] = s.waist!;
      for (const sign of [-1, 1]) for (const axle of [f.fa, f.ra]) {
        const at = (k: number, r: number, lift: number): Vec3 => {
          const angle = k * Math.PI / 8, y = f.r + r * Math.cos(angle);
          const x = hw - Math.max(0, y - waist) * Math.tan(lean * Math.PI / 180);
          return [sign * (x + lift), y, axle + r * Math.sin(angle)];
        };
        const lip = (k: number) => at(k, f.r * 1.1, 0.009);
        const edge = (k: number) => at(k, f.r * 1.1 + 0.059, 0.002);
        for (let k = -4; k < 4; k++) {
          m.polygon(orientToward([lip(k), edge(k), edge(k + 1), lip(k + 1)], [sign * 5, f.r, axle]), shade(paint, -0.08));
        }
      }
      // Two big oval exhaust tips, and a black diffuser between them.
      const tail = s.back + 0.012;
      m.box(0, f.clr + 0.15, tail - 0.05, f.W * 0.84, 0.17, 0.132, charcoal, [0.92, 1]);
      for (const sign of [-1, 1]) {
        const oval = (scale: number, depth: number): Vec3[] => Array.from({ length: 8 }, (_, i) => {
          const angle = i * Math.PI / 4;
          return [sign * 0.614 + scale * 0.114 * Math.cos(angle), 0.276 + scale * 0.067 * Math.sin(angle), tail + depth];
        });
        m.tube([oval(1, -0.04), oval(1, 0.05), oval(0.82, 0.048)], steel, { caps: false });
        m.polygon(orientToward(oval(0.82, 0.048), [0, 0.27, 5]), 0x111318);
      }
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
      // A spare on the back door, its tread at the spec length, and another lying on the bonnet.
      m.append(new MeshData().append(wheel, ...turn('y', Math.PI / 2, [0, 1.15, f.zR - f.r * 0.35])));
      const bz = -1.255,
        by = interp(s.top, bz);
      m.cylinder([0, by - 0.02, bz], [0, by + 0.24, bz], f.r * 0.93, f.r * 0.93, 8, rubber);
      // The front differential, offset to the right: the lowest point.
      m.box(0.08, (f.clr + 0.42) / 2, f.fa, 0.26, 0.42 - f.clr, 0.26, underbody);
      // The rear bumper under the door.
      const [ry, rh] = s.bumpers?.back ?? [0.6, 0.09];
      m.box(0, ry, s.back + 0.06, f.W * s.ends, rh, 0.06, s.bumper);
      // Alpine lights along the roof's sides over the rear seats.
      for (const sign of [-1, 1]) {
        const strip: Vec3[] = [
          [0.68, 1.865],
          [1.71, 1.865],
          [1.71, 1.94],
          [0.68, 1.94],
        ].map(([z, y]): Vec3 => [sign * (gh.sideX(y, z) + 0.008), y, z]);
        m.polygon(orientToward(strip, [sign * 10, 1.9, 1.2]), 0x24414f);
      }
      // The tail's windows, on its face: the door's, and one in each corner.
      const pane = (x: number, y: number, w: number, h: number) => {
        const z = (yy: number) => interp([...s.cabin.slice(-2)].reverse().map(([a, b]): ZY => [b, a]), yy) + 0.012;
        const q: Vec3[] = [
          [x - w / 2, y - h / 2, z(y - h / 2)],
          [x + w / 2, y - h / 2, z(y - h / 2)],
          [x + w / 2, y + h / 2, z(y + h / 2)],
          [x - w / 2, y + h / 2, z(y + h / 2)],
        ];
        m.polygon(orientToward(q, [x, y, 10]), 0x24414f);
      };
      pane(0, 1.575, 0.72, 0.43);
      for (const sign of [-1, 1]) {
        pane(sign * 0.635, 1.545, 0.16, 0.37);
        // Mirrors out from the screen's base.
        m.box(sign * (hw - 0.005), 1.44, -0.74, 0.06, 0.17, 0.04, charcoal);
      }
      break;
    }
    case 'pickup': {
      const bedStart = s.cabin[s.cabin.length - 1][0] + 0.03;
      const floor = interp(s.top, s.back - 0.2);
      const rail = s.bedRail ?? floor + 0.28;
      const wall = rail - floor;
      // Bed walls and tailgate.
      for (const sign of [-1, 1]) m.box(sign * (hw - 0.055), floor + wall / 2, (bedStart + s.back) / 2, 0.1, wall, s.back - bedStart, paint);
      m.box(0, floor + wall / 2, s.back - 0.05, f.W - 0.2, wall, 0.1, paint);
      const bar = (a: Vec3, b: Vec3, r = 0.035) => m.cylinder(a, b, r, r, 4, charcoal);
      const spot = (x: number, y: number, z: number, r: number) => {
        m.cylinder([x, y, z + 0.04], [x, y, z - 0.04], r, r, 6, charcoal);
        const lens: Vec3[] = Array.from({ length: 8 }, (_, i) => {
          const a = (i * Math.PI) / 4;
          return [x + r * 0.8 * Math.cos(a), y + r * 0.8 * Math.sin(a), z - 0.045];
        });
        m.polygon(orientToward(lens, [x, y, z - 1]), 0xf1c434);
      };
      // The roll bar: a hoop over the bed's front, as wide as the cab and level with its roof,
      // braced back down to the rails, four lamps on top.
      const hoop = bedStart + 0.06,
        lampR = 0.083,
        hoopTop = f.H - lampR * 2 - 0.045;
      for (const sign of [-1, 1]) {
        bar([sign * 0.55, rail, hoop], [sign * 0.55, hoopTop, hoop], 0.045);
        bar([sign * 0.55, hoopTop - 0.03, hoop + 0.04], [sign * 0.6, rail, hoop + 0.72], 0.04);
      }
      bar([-0.55, hoopTop, hoop], [0.55, hoopTop, hoop], 0.045);
      for (const x of [-0.34, -0.12, 0.12, 0.34]) spot(x, f.H - lampR, hoop - 0.05, lampR);
      // The bull bar at the front of the frame, its two lamps inside it.
      const bz = f.zF + 0.035;
      for (const sign of [-1, 1]) {
        bar([sign * 0.42, 0.62, bz], [sign * 0.38, 1.03, bz]);
        spot(sign * 0.19, 0.86, bz + 0.02, 0.075);
      }
      bar([-0.38, 1.03, bz], [0.38, 1.03, bz]);
      // The sliding rear window's two frames, along the cab's last band of glass.
      const g = s.glassEdges.lastIndexOf(true);
      const [tz, ty] = s.cabin[g],
        [lz, ly] = s.cabin[g + 1];
      for (const x of [-0.18, 0.18]) {
        const q: Vec3[] = [
          [x - 0.015, ly + 0.04, lz + 0.014],
          [x + 0.015, ly + 0.04, lz + 0.014],
          [x + 0.015, ty - 0.05, tz + 0.014],
          [x - 0.015, ty - 0.05, tz + 0.014],
        ];
        m.polygon(orientToward(q, [x, (ly + ty) / 2, 10]), charcoal);
      }
      // Skid plate, hanging just below the underbody so the two never flicker.
      m.box(0, (s.wellsFrom ?? f.clr) + 0.02, f.fa - 0.1, f.W * 0.6, 0.06, 0.5, 0x8c9095);
      break;
    }
    case 'minivan': {
      // Roof rails along the flat of the roof, standing up to the car's full height on feet.
      const z0 = s.cabin[3][0],
        z1 = s.cabin[4][0];
      for (const sign of [-1, 1]) {
        const x = sign * gh.roofHalf * 0.83,
          y = gh.roofAt(x);
        m.box(x, f.H - 0.04, (z0 + z1) / 2, 0.04, 0.04, z1 - z0, charcoal);
        m.box(x, f.H - 0.01, (z0 + z1) / 2, 0.035, 0.02, z1 - z0 - 0.1, steel);
        for (const z of [z0 + 0.04, z1 - 0.04]) m.box(x, (y + f.H - 0.03) / 2, z, 0.05, f.H - 0.03 - y, 0.08, charcoal);
      }
      // Shallow visor over the tailgate, with a dark return under its lip.
      const visor = (x: number): Vec3[] => [[x, 1.614, 2.34], [x, 1.666, 2.34],
        [x, 1.64, 2.581], [x, 1.603, 2.545]];
      m.tube([visor(-0.695), visor(0.695)], (_, i) => i === 3 ? charcoal : paint);
      // The sliding door's rail, under the rear quarter window.
      const r0 = s.pillars[s.pillars.length - 1] + 0.05,
        r1 = typeof s.sideGlassEnd === 'number' ? s.sideGlassEnd : (s.sideGlassEnd?.[0][0] ?? r0 + 0.8);
      const ry = s.beltLine ? s.beltLine[0][1] + ((r0 + r1) / 2 - s.beltLine[0][0]) * ((s.beltLine[1][1] - s.beltLine[0][1]) / (s.beltLine[1][0] - s.beltLine[0][0])) - 0.01 : s.cabin[0][1] - 0.04;
      for (const sign of [-1, 1]) m.box(sign * (hw + 0.002), ry, (r0 + r1) / 2, 0.01, 0.03, r1 - r0, charcoal);
      break;
    }
    case 'coupe': {
      // The spoiler arches up from two swept, broad feet at the edges of the trunk.
      const z = s.back - 0.124, y = interp(s.top, z);
      const section = (x: number, rise: number, sweep: number): Vec3[] =>
        [[x, y + rise, z + sweep - 0.093], [x, y + rise + 0.019, z + sweep - 0.069],
         [x, y + rise + 0.032, z + sweep + 0.095], [x, y + rise + 0.014, z + sweep + 0.091]];
      m.tube([section(-0.632, -0.037, -0.065), section(-0.574, 0.047, -0.018), section(-0.505, 0.064, 0),
        section(0.505, 0.064, 0), section(0.574, 0.047, -0.018), section(0.632, -0.037, -0.065)], paint);
      break;
    }
    default:
      break;
  }
}

/** A truck or bus whose paint shines, as a car's does; the rescue truck's markings are left dull. */
const glossy = (model: VehicleModel, paint: Color): VehicleModel => (isLivery(paint) ? model : { ...model, paint });

/** A car of any style, in its spec paint or another color for traffic. */
export function carModel(spec: CarSpec, paint: Color = spec.paint): VehicleModel {
  if (spec.formula) return formulaCarModel(paint);
  if (spec.style === 'transporter') return transporterModel(spec, paint);
  if (spec.bike) return bikeModel(spec, paint);
  if (spec.style === 'humvee') return humveeModel(spec, paint);
  if (spec.style === 'tank') return tankModel(spec, paint);
  if (spec.style === 'fireEngine') return glossy(fireEngineModel(spec, paint), paint);
  if (spec.style === 'wildland') return glossy(wildlandModel(spec, paint), paint);
  if (spec.style === 'bus' || spec.style === 'schoolBus') return glossy(busModel(spec, paint), paint);
  if (spec.style === 'webcar') return webCarModel(spec, paint);
  if (spec.style === 'rstron') return rstronModel(spec, paint);
  if (spec.style === 'snowmobile') return snowmobileModel(spec, paint);
  if (spec.style === 'plow') return glossy(plowTruckModel(spec, paint), paint);
  if (spec.style === 'tractor') return tractorModel(spec, paint);
  const f = frameOf(spec);
  const s = shapes[spec.style as Exclude<CarStyle, BikeStyle | 'humvee' | 'tank' | 'webcar' | 'rstron' | 'fireEngine' | 'wildland' | 'bus' | 'schoolBus' | 'transporter' | 'snowmobile' | 'plow' | 'tractor'>](f, paint);
  // The lower body is one closed shell; the wheels' room to rise is measured against it.
  const shell = new MeshData();
  lowerBody(shell, f, s, spec.style, paint, greenhouseFit(f, s).floor);
  const body = new MeshData().append(shell);
  blackTrim(body, f, s, paint, spec.style);
  const gh = greenhouse(body, f, s, paint);
  const { panes } = gh;
  const inside = cockpit(f, s, gh.sideX, paint);
  const lamps = new MeshData(),
    halos = new MeshData(),
    brakes = new MeshData();
  const blank = trim(body, f, s, spec.style, lamps, halos, brakes, paint);
  const wheel = wheelMesh(spec.wheelRadius, spec.wheelWidth, s.rim, rubber, ['offroad', 'pickup', 'wrc'].includes(spec.style) ? 6 : 5);
  details(body, f, s, spec.style, paint, wheel, gh);
  if (['coupe', 'sport', 'rs6', 'compact', 'suv', 'minivan', 'wrc'].includes(spec.style) && s.mirrors) {
    // Moulded mirrors grow out of the side window sail. The
    // outer shell tapers towards the glass, with a dark reveal behind it.
    const [z, y, color] = s.mirrors;
    for (const sign of [-1, 1]) {
      const inner = gh.sideX(y + 0.036, z) - f.W / 2;
      const x = (offset: number) => sign * (f.W / 2 + offset);
      const point = (h: number, d: number): Vec3 => [sign * (gh.sideX(y + h, z + d) + 0.009), y + h, z + d];
      body.polygon(orientToward([point(0, -0.16), point(0, 0.06), point(0.108, 0.06)], [sign * 2, y, z]), charcoal);
      const rim = (offset: number, rise: number, scale: number): Vec3[] =>
        [[-0.066, 0], [-0.03, 0.053], [0.048, 0.054], [0.072, 0.02], [0.062, -0.045], [-0.044, -0.04]]
          .map(([d, h]) => [x(offset), y + rise + h * scale, z + d * scale]);
      body.tube([rim(Math.min(-0.14, inner - 0.018), 0.036, 0.5), rim(-0.105, 0.064, 1), rim(-0.026, 0.072, 1), rim(-0.004, 0.07, 0.69)], color);
      const pane = (offset: number, h: number): Vec3 => [x(offset), y + h, z + (h > 0.07 ? 0.066 : 0.07)];
      body.polygon(orientToward([pane(-0.112, 0.038), pane(-0.022, 0.044), pane(-0.026, 0.106), pane(-0.104, 0.096)],
        [0, y, z + 1]), 0x46788a);
    }
  } else if (s.mirrors) {
    // A housing on a short arm from the glass's base out to the body's full width.
    const [mz, my, color, glassed] = s.mirrors;
    const inner = gh.sideX(gh.belt, mz),
      outer = f.W / 2 - 0.005;
    for (const sign of [-1, 1]) {
      body.box(sign * (outer - 0.06), my + 0.045, mz + 0.045, 0.12, 0.09, 0.07, color);
      if (glassed) {
        const [gx, gy, gz] = [sign * (outer - 0.06), my + 0.045, mz + 0.084];
        body.polygon(
          orientToward(
            [
              [gx - 0.05, gy - 0.035, gz],
              [gx + 0.05, gy - 0.035, gz],
              [gx + 0.05, gy + 0.035, gz],
              [gx - 0.05, gy + 0.035, gz],
            ],
            [gx, gy, gz + 10],
          ),
          0x46788a,
        );
      }
      body.box(sign * (inner + outer - 0.12) / 2, my + 0.03, mz + 0.05, outer - 0.12 - inner + 0.02, 0.03, 0.04, color);
    }
  }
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
  return { body: painted, paint: isLivery(paint) ? undefined : paint, wheel, wheels, plate: { ...plateSpot(f, s, spec.style), ...(blank && { blank }) }, lamps, halos, brakes, panes, beacons, beam: headlightPool(frontOf(body), (f.W / 2) * s.ends * 0.66), cockpit: inside };
}

/** A cruiser's white front doors, push bar and roof light bar; returns the bar's two lenses. */
function policeKit(m: MeshData, f: Frame, s: CarShape) {
  const hw = f.W / 2;
  const white = 0xf3f1ea;
  // Two white doors with a narrow black seam and a cutaway at the rear arch.
  const z0 = s.cabin[0][0] + 0.02;
  const seam = s.pillars[0];
  for (const sign of [-1, 1]) {
    // Under the black flares (8 mm proud), so the flare crosses the door at the arch.
    const x = sign * (hw + (s.flares ? 0.004 : 0.007));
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
    // Dark, flush pulls and protective mouldings on the white doors.
    for (const [a, b] of [[z0, seam], [seam + 0.012, f.ra - 0.18]]) {
      const grip = b - 0.18;
      m.box(x + sign * 0.007, 0.86, grip, 0.02, 0.047, 0.17, charcoal);
      const end = b === seam ? b : b - 0.17;
      m.box(x + sign * 0.006, 0.544, (a + end) / 2, 0.016, 0.067, end - a - 0.03, charcoal);
    }
    door(z0, seam, 0);
    door(seam + 0.012, f.ra - 0.18, 0.32);
  }
  // Split the Crown Victoria grille into its shallow vertical slots.
  const z = s.front - 0.027;
  m.box(0, 0.73, z, 0.66, 0.157, 0.055, steel);
  m.box(0, 0.73, z - 0.029, 0.61, 0.122, 0.013, charcoal);
  for (let k = -5; k <= 5; k++) {
    const x = k * 0.052;
    m.polygon([[x, 0.676, z - 0.04], [x, 0.781, z - 0.04],
      [x + 0.012, 0.781, z - 0.04], [x + 0.012, 0.676, z - 0.04]], 0x83898c);
  }
  // Push bar across the nose.
  const nose = s.front - 0.08;
  m.box(0, f.clr + 0.38, nose, f.W * 0.62, 0.06, 0.06, charcoal);
  m.box(0, f.clr + 0.56, nose, f.W * 0.62, 0.06, 0.06, charcoal);
  for (const sign of [-1, 1]) m.box(sign * f.W * 0.24, f.clr + 0.4, nose, 0.06, 0.4, 0.06, charcoal);
  // The light bar: a dark base across the roof, red lens left, blue right.
  const roofZ = (s.cabin[1][0] + s.cabin[3][0]) / 2,
    roof = Math.max(...s.cabin.map((p) => p[1]));
  m.box(0, roof + 0.04, roofZ, f.W * 0.54, 0.06, 0.26, charcoal);
  const red = new MeshData().box(-f.W * 0.14, roof + 0.11, roofZ, f.W * 0.24, 0.09, 0.22, 0xe0302a);
  const blue = new MeshData().box(f.W * 0.14, roof + 0.11, roofZ, f.W * 0.24, 0.09, 0.22, 0x2f6bf0);
  // Unlit, the lenses still show in the body, a little darker.
  m.box(-f.W * 0.14, roof + 0.105, roofZ, f.W * 0.23, 0.08, 0.21, 0x8a2420);
  m.box(f.W * 0.14, roof + 0.105, roofZ, f.W * 0.23, 0.08, 0.21, 0x1f3f8a);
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

/**
 * The MD 500's egg: widest just above the middle, narrowing to a small crown. Sides: 0–1 lower
 * left, 2 the left stripe, 3–5 upper left, 6 the crown, 7–9 upper right, 10 the right stripe,
 * 11–12 lower right, 13 the belly.
 */
function eggSection([z, yb, yt, hw]: Station): Vec3[] {
  const h = yt - yb;
  const left: Vec3[] = (
    [
      [0.5, 0],
      [0.86, 0.22],
      [1, 0.5],
      [0.99, 0.56],
      [0.94, 0.7],
      [0.72, 0.86],
      [0.36, 1],
    ] as const
  ).map(([x, y]): Vec3 => [-x * hw, yb + y * h, z]);
  return [...left, ...left.map(([x, y]): Vec3 => [-x, y, z]).reverse()];
}

const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** A point on a station's left side at a fraction of its height, on its twelve-point section. */
function sidePoint(st: Station, f: number): Vec3 {
  const ring = section(st).slice(0, 6);
  const [, yb, yt] = st;
  const y = yb + f * (yt - yb);
  for (let i = 0; i + 1 < ring.length; i++)
    if (y <= ring[i + 1][1]) return lerp3(ring[i], ring[i + 1], (y - ring[i][1]) / Math.max(1e-6, ring[i + 1][1] - ring[i][1]));
  return ring[5];
}

/**
 * Window decals on a fuselage side between two stations, cut into z spans: on the upper side
 * (the section's points 3 to 4), or between `rows`, fractions of each station's height.
 */
function sideWindows(m: MeshData, a: Station, b: Station, spans: [number, number][], y0: number, y1: number, rows?: [number, number]) {
  if (rows) {
    // A strip that follows the section between the rows, a band per face it crosses, so the
    // glass stays on the curved side rather than cutting a chord inside it.
    const fs = [rows[0], ...[0.42, 0.6, 0.85].filter((f) => f > rows[0] && f < rows[1]), rows[1]];
    for (const sign of [-1, 1])
      for (const [z0, z1] of spans) {
        const at = (z: number, f: number): Vec3 => {
          const t = (z - a[0]) / (b[0] - a[0]);
          const p = lerp3(sidePoint(a, f), sidePoint(b, f), t);
          return [sign * Math.abs(p[0]), p[1], p[2]];
        };
        for (let i = 0; i + 1 < fs.length; i++) {
          const quad = [at(z0 + 0.035, fs[i]), at(z1 - 0.035, fs[i]), at(z1 - 0.035, fs[i + 1]), at(z0 + 0.035, fs[i + 1])];
          const facing = orientToward(quad, [sign * 10, (y0 + y1) / 2, (z0 + z1) / 2]);
          m.paintedPolygon(insetPolygon(facing, 0, 0.008), glass, y0, y1);
        }
      }
    return;
  }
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

/** A wing's shape at span position x, as `airfoil` takes it: leading and trailing edges, height and thickness. */
type WingShape = (x: number) => { le: number; te: number; y: number; t: number };

/**
 * A flap under each wing's trailing edge (specs/05-flight.md#flaps), from span `from` out to
 * `to` (meters from the centerline), `chord` deep. Stowed, it tucks just under the airfoil's
 * lower surface (`airfoil` makes that straight over the rear 40% of the chord), so the wing's
 * outline is unchanged and nothing lies flush. It hinges at its leading edge, turning its
 * trailing edge down by `angle` at full flaps, and a Fowler flap also runs back by `slide`.
 */
function flapPanels(wing: WingShape, from: number, to: number, chord: number, paint: Color, angle: number, slide = 0): NonNullable<VehicleModel['flaps']> {
  const gap = 0.015;
  /** The airfoil's lower surface at z, over its rear 40%. */
  const lower = (s: ReturnType<WingShape>, z: number) => {
    const c = s.te - s.le;
    return s.y - 0.32 * s.t + ((z - (s.le + 0.6 * c)) / (0.4 * c)) * 0.36 * s.t;
  };
  return [-1, 1].map((side) => {
    const xs = [side * from, side * to];
    const shapes = xs.map(wing);
    // The hinge line runs along the flaps' leading edge; it's the panel's middle that's the pivot.
    const hingeAt = (x: number, s: ReturnType<WingShape>): Vec3 => [x, lower(s, s.te - chord) - gap, s.te - chord];
    const ends = xs.map((x, i) => hingeAt(x, shapes[i]));
    const mid = (side * (from + to)) / 2;
    const hinge = hingeAt(mid, wing(mid));
    const sections = xs.map((x, i) => {
      const s = shapes[i];
      const front = lower(s, s.te - chord) - gap,
        back = lower(s, s.te) - gap;
      const deep = Math.max(0.025, 0.25 * s.t);
      const z0 = s.te - chord;
      const ring: Vec3[] = [
        [x, front - deep * 0.5, z0],
        [x, front - deep, z0 + 0.2 * chord],
        [x, back - 0.006, s.te],
        [x, front + (back - front) * 0.2 - 0.002, z0 + 0.2 * chord],
      ];
      return ring.map(([px, py, pz]): Vec3 => [px - hinge[0], py - hinge[1], pz - hinge[2]]);
    });
    const mesh = new MeshData();
    mesh.tube(sections, paint);
    // The axis runs outward to the right, so a positive turn lowers the trailing edge on both sides.
    const [a, b] = side > 0 ? ends : [ends[1], ends[0]];
    const d: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const n = Math.hypot(...d);
    return { mesh, hinge, axis: [d[0] / n, d[1] / n, d[2] / n] as Vec3, angle, slide: [0, -0.15 * slide, slide] as Vec3 };
  });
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


function cessna(spec: PlaneSpec, panels?: Panel[]): VehicleModel {
  const m = new MeshData();
  const paint = spec.paint,
    trimColor = spec.trim;
  const y0 = 0.4,
    y1 = 2.5;
  // Fitted to the five-view sheet (specs/50-vehicle-silhouettes.md#closer-fit): a small round
  // cowl face high on the nose, its chin sloping down to the firewall, the belly running back
  // nearly level, then a long tailcone rising to a fin with a dorsal fillet.
  const stations: Station[] = [
    [-2.95, 1.06, 1.45, 0.26],
    [-2.72, 0.92, 1.53, 0.42],
    [-2.3, 0.76, 1.57, 0.52],
    [-1.65, 0.64, 1.6, 0.55],
    [-1.05, 0.62, 2.0, 0.56],
    [0.5, 0.64, 1.98, 0.56],
    [1.1, 0.7, 1.72, 0.48],
    [2.6, 0.9, 1.66, 0.3],
    [4.1, 1.1, 1.62, 0.15],
    [4.75, 1.2, 1.56, 0.06],
  ];
  m.tube(
    stations.map(section),
    (segment, side) => {
      if (segment === 3 && side >= 4 && side <= 6) return glass;
      if (segment === 5 && side === 5) return glass;
      if (side === 2 || side === 8) return trimColor;
      return paint;
    },
    { y0, y1 },
  );
  // The cowl's intake, a dark slot under the spinner.
  m.box(0, 1.1, -2.965, 0.26, 0.07, 0.03, 0x3a3d40);
  // Door window behind the strut, then the long rear side window.
  sideWindows(m, stations[4], stations[5], [
    [-0.68, -0.02],
    [0.08, 0.5],
  ], 1.3, 2.0);
  sideWindows(m, stations[5], stations[6], [[0.5, 0.8]], 1.3, 2.0);
  // High wing with a little dihedral, tapered outboard.
  const wingShape: WingShape = (x) => {
    const ax = Math.abs(x);
    const t = Math.max(0, (ax - 2.6) / 2.9);
    return { le: -1.12 + 0.17 * t, te: 0.5 - 0.33 * t, y: spec.wingHeight + 0.025 * Math.max(0, ax - 0.6), t: 0.2 - 0.08 * t };
  };
  const wingAt = (x: number) => {
    const w = wingShape(x);
    return airfoil(x, w.le, w.te, w.y, w.t);
  };
  const half = spec.wingspan / 2;
  // Paint the bands on the airfoil so they follow both the taper and dihedral.
  const span = [-half, -half + 0.45, -half + 0.75, -2.6, 2.6, half - 0.75, half - 0.45, half];
  surface(m, panels, 'aileron', 2.6, span.map(wingAt), (segment, side) => {
    if (segment === 1 || segment === 5) return trimColor;
    return segment !== 3 && side >= 4 ? { bottom: paint, top: 0xffffff } : paint;
  }, { y0, y1 });
  // Wingtip nav lights: red left, green right.
  const tipY = spec.wingHeight + 0.025 * (half - 0.6);
  // Standing a few millimeters proud of the tip, so they don't flicker against it.
  m.box(-half + 0.035, tipY, -0.85, 0.08, 0.06, 0.12, 0xd8342c);
  m.box(half - 0.035, tipY, -0.85, 0.08, 0.06, 0.12, 0x2fae55);
  // Wing struts.
  for (const sign of [-1, 1])
    m.cylinder([sign * 0.52, 0.9, -0.15], [sign * 2.55, spec.wingHeight - 0.05, -0.62], 0.04, 0.035, 5, paint);
  // Tail: stabilizer and swept fin.
  const stab = (x: number) => {
    const t = Math.abs(x) / 1.7;
    return airfoil(x, 3.95 + 0.2 * t, 4.95 - 0.1 * t, 1.42, 0.09 - 0.03 * t);
  };
  surface(m, panels, 'elevator', 0.17, [stab(-1.7), stab(0), stab(1.7)], paint, { y0, y1 });
  // Carry the wing livery onto the fin, retaining its swept leading edge.
  const fin = (t: number) => finSection(1.76 + (spec.height - 1.76) * t, 3.4 + 1.02 * t, 4.98 - 0.06 * t, 0.11 - 0.05 * t);
  surface(m, panels, 'rudder', 1.76, [finSection(1.55, 2.7, 4.98, 0.1), fin(0), fin(0.5), fin(0.58), fin(0.7), fin(1)],
    segment => segment === 2 || segment >= 4 ? trimColor : paint, { y0, y1 });
  // Landing gear, bare as on the sheet: spring-steel legs, and a nose strut with its fork.
  const [nose, left] = spec.gear;
  const r = spec.wheelRadius;
  for (const sign of [-1, 1]) {
    const x = sign * Math.abs(left[0]);
    m.cylinder([sign * 0.4, 0.68, left[2]], [x - sign * 0.09, r, left[2]], 0.045, 0.035, 5, paint);
    m.box(x - sign * 0.09, r, left[2], 0.05, 0.08, 0.12, steel);
  }
  m.cylinder([0, 0.78, nose[2]], [0, r + 0.12, nose[2]], 0.045, 0.04, 5, steel);
  for (const side of [-1, 1]) m.box(side * 0.09, r + 0.06, nose[2], 0.03, 0.2, 0.06, steel);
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
  // The panel and yoke, seen only from the seat (specs/58-seat-view.md#interiors).
  const inside = newCockpit();
  planePanel(inside, spec.eye, -1.3, 1.55, 0.5, seatColors);
  yoke(inside, [ex, 1.42, ez - 0.45], -1.2, 0.16, seatColors);
  // Propeller: two pitched, white-tipped blades and the spinner.
  const blade = new MeshData()
    .box(0, 0.5, 0, 0.15, 0.86, 0.035, 0x3a3d40, [0.65, 1])
    .box(0, 0.88, 0, 0.1, 0.09, 0.036, 0xf3f1ea);
  const pitched = new MeshData().append(blade, ...turn('y', 0.35));
  // Two blades: the second is the first turned half a revolution about the hub.
  const props = new MeshData().append(pitched).append(pitched, ...turn('z', Math.PI));
  const propsVertices = props.vertexCount;
  props.cone([0, 0, 0.12], [0, 0, -0.3], 0.19, 8, paint);
  return {
    cockpit: inside,
    body: m,
    wheel: wheelMesh(r, 0.13, 0xe6e6e2),
    wheels: gearMounts(spec),
    propeller: {
      mesh: props, hub: spec.propeller!,
      sweep: { axis: 'z', bladeVertices: propsVertices, count: 2, radius: 0.93, root: 0.18, color: 0x3a3d40, tip: [0.09, 0xf3f1ea] },
    },
    // Electric Fowler flaps from the cabin out to the ailerons, running back as they lower.
    flaps: flapPanels(wingShape, 0.62, 2.55, 0.42, paint, (30 * Math.PI) / 180, 0.3),
  };
}

/**
 * The PZL TS-11 Iskra (specs/05-flight.md#the-ts-11-iskra), fitted to its sheet: a rounded pod
 * with a long two-seat canopy, the intakes in the wing roots, one nozzle under a slim tail boom,
 * a straight mid wing, and a tall swept fin carrying the tailplane partway up. Silver, with the
 * Polish checkerboard on the fin and the rear fuselage.
 */
function iskra(spec: PlaneSpec, panels?: Panel[], released?: MeshData): VehicleModel {
  const m = new MeshData();
  const paint = spec.paint,
    red = spec.trim,
    white = 0xf4f4f2,
    belly = shade(paint, -0.08),
    burnt = 0x6a6c6e;
  const y0 = 0.4,
    y1 = 3.5;
  // The pod: its belly level under the cockpit, rising to the nozzle, where the boom steps up
  // from its top and runs back slim to the fin.
  const stations: Station[] = [
    [-5.0, 1.18, 1.32, 0.05],
    [-4.75, 1.0, 1.52, 0.26],
    [-4.35, 0.86, 1.7, 0.44],
    [-3.85, 0.78, 1.82, 0.56],
    [-3.3, 0.75, 1.9, 0.64],
    [-2.6, 0.72, 1.93, 0.68],
    [-1.4, 0.72, 1.95, 0.72],
    [-0.3, 0.72, 1.97, 0.75],
    [0.8, 0.78, 1.98, 0.73],
    [1.8, 0.87, 1.98, 0.64],
    [2.42, 0.94, 1.97, 0.56],
    [2.55, 1.46, 1.97, 0.36],
    [3.6, 1.62, 1.98, 0.3],
    [4.6, 1.71, 2.0, 0.24],
    [5.68, 1.79, 2.0, 0.16],
    [5.92, 1.84, 1.97, 0.07],
  ];
  m.tube(
    stations.map(section),
    (segment, side) => {
      if (segment === 10) return shade(paint, -0.12); // the pod's end, round the nozzle
      if (segment >= 4 && segment <= 6 && side === 5) return interior; // the cockpits' floor, under the glass
      if (side === 11 || side === 0 || side === 10) return belly;
      return paint;
    },
    { y0, y1 },
  );
  // The long canopy over both cockpits, glazed to its rear frame, then a fairing into the spine.
  const sill = 1.88;
  const bubble: [number, number][] = [
    [0.42, 0],
    [0.5, 0.26],
    [0.46, 0.6],
    [0.3, 0.9],
    [0, 1],
  ];
  const canopy = (z: number, ws: number, hs: number, grow = 1): Vec3[] => {
    const left = bubble.map(([x, y]): Vec3 => [-x * ws * grow, sill + y * 0.47 * hs * grow, z]);
    return [...left, ...left.slice(0, -1).map(([x, y]): Vec3 => [-x, y, z]).reverse()];
  };
  (released ?? m).tube(
    [canopy(-3.55, 0.35, 0.05), canopy(-3.15, 0.8, 0.55), canopy(-2.75, 0.95, 0.88), canopy(-2.2, 1, 1), canopy(-1.2, 1, 0.98), canopy(-0.5, 0.93, 0.85), canopy(0, 0.82, 0.66)],
    glass,
    { y0: sill, y1: 2.4, caps: false },
  );
  m.tube([canopy(0, 0.82, 0.66), canopy(0.6, 0.62, 0.35), canopy(1.2, 0.42, 0.08)], paint, { y0, y1 });
  // Frames: the windshield's, the bow between the cockpits, and the rear one.
  const frame = (z: number, ws: number, hs: number) => (released ?? m).tube([canopy(z - 0.03, ws, hs, 1.03), canopy(z + 0.03, ws, hs, 1.03)], shade(paint, -0.15), { caps: false });
  frame(-2.85, 0.9, 0.78);
  frame(-1.56, 1, 0.99);
  frame(0, 0.82, 0.66);
  // Two ejection seats one behind the other, each with a panel ahead of it.
  for (const [i, z] of [-2.1, -1.2].entries()) {
    m.box(0, 1.85 + 0.03 * i, z, 0.46, 0.62, 0.1, 0x2c2d2f);
    m.box(0, 2.24 + 0.03 * i, z - 0.02, 0.26, 0.18, 0.12, 0x3a3b3d);
  }
  // The panel and stick, seen only from the seat (specs/58-seat-view.md#interiors).
  const inside = newCockpit();
  planePanel(inside, spec.eye, -3.0, 1.96, 0.36, seatColors);
  stick(inside, [spec.eye[0], spec.eye[1] - 0.95, spec.eye[2] - 0.3], [spec.eye[0], spec.eye[1] - 0.5, spec.eye[2] - 0.35], seatColors);
  m.box(0, 1.86, -1.85, 0.6, 0.22, 0.1, interior);
  // The straight wing, its root chord running back to the nozzle's fairing, tapering to a plain tip.
  const half = spec.wingspan / 2;
  const wingShape: WingShape = (x) => {
    const t = Math.max(0, (Math.abs(x) - 1.45) / (half - 1.45));
    return { le: -0.95 + 0.62 * t, te: 1.85 - 0.97 * t, y: spec.wingHeight - 0.03 + 0.16 * t, t: 0.32 - 0.2 * t };
  };
  const wingAt = (x: number) => {
    const w = wingShape(x);
    return airfoil(x, w.le, w.te, w.y, w.t);
  };
  surface(m, panels, 'aileron', 3.15, [wingAt(-half), wingAt(-1.45), wingAt(-0.6), wingAt(0.6), wingAt(1.45), wingAt(half)], (_, side) => (side <= 2 ? belly : paint), { y0, y1 });
  // The intakes in the wing roots: a duct each side of the cockpit, dark mouths forward.
  for (const sign of [-1, 1]) {
    const cx = sign * 1.08,
      cy = 1.16;
    const duct = (z: number, hw: number, hh: number): Vec3[] =>
      Array.from({ length: 8 }, (_, i): Vec3 => {
        const a = (Math.PI * 2 * i) / 8 + Math.PI / 8;
        return [cx + Math.sign(Math.cos(a)) * hw * Math.min(1, Math.abs(Math.cos(a)) * 1.3), cy + Math.sign(Math.sin(a)) * hh * Math.min(1, Math.abs(Math.sin(a)) * 1.3), z];
      });
    m.tube([duct(-1.08, 0.3, 0.17), duct(-0.7, 0.31, 0.18), duct(0.2, 0.26, 0.12)], paint, { y0, y1 });
    m.polygon(
      orientToward(
        duct(-1.085, 0.25, 0.13).map(([x, y, z]): Vec3 => [x, y, z]),
        [cx, cy, -5],
      ),
      0x17181a,
      1,
    );
  }
  // The rocket pods under the wings, smaller than the Apache's, and the cannon low on the right of the nose.
  for (const at of spec.rocketPods!) rocketPod(m, at, spec.wingHeight - 0.05, shade(paint, -0.15), shade(paint, -0.2), 0.55);
  const [gx, gy, gz] = spec.cannon!;
  m.cylinder([gx, gy, gz + 1.3], [gx, gy, gz + 0.5], 0.1, 0.07, 6, shade(paint, -0.15));
  m.cylinder([gx, gy, gz + 0.5], [gx, gy, gz], 0.03, 0.03, 6, 0x1c1d1e);
  // The nozzle, under the boom at the pod's end.
  const [, ny, nz] = spec.exhausts![0];
  m.cylinder([0, ny, nz - 0.3], [0, ny, nz], 0.31, 0.28, 10, burnt);
  m.cylinder([0, ny, nz - 0.01], [0, ny, nz + 0.005], 0.22, 0.22, 10, 0x141516);
  // The fin, its leading edge swept back from a fillet on the boom, and the tailplane through it.
  const fin: [number, number, number, number][] = [
    [1.96, 3.75, 5.92, 0.18],
    [2.5, 4.4, 5.88, 0.15],
    [spec.height, 5.15, 5.8, 0.07],
  ];
  surface(m, panels, 'rudder', 2.5, fin.map(([y, le, te, t]) => finSection(y, le, te, t)),
    paint,
    { y0, y1 },
  );
  const stab = (x: number) => {
    const t = Math.abs(x) / 2.1;
    return airfoil(x, 4.95 + 0.6 * t, 6.05 + 0.12 * t, 2.5, 0.09 - 0.04 * t);
  };
  surface(m, panels, 'elevator', 0.19, [stab(-2.1), stab(0), stab(2.1)], (_, side) => (side <= 2 ? belly : paint), { y0, y1 });
  // The checkerboard: white top left as you look at it, on both sides of the fin and the pod.
  const checker = (at: (u: number, v: number) => Vec3, sign: number) => {
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ]) {
      // u runs across as seen (aft on the left side, forward on the right), v up.
      const quad = [at(u / 2, v / 2), at((u + 1) / 2, v / 2), at((u + 1) / 2, (v + 1) / 2), at(u / 2, (v + 1) / 2)];
      m.polygon(orientToward(quad, [sign * 20, 2, 0]), (u === 0) === (v === 1) ? white : red, 1);
    }
  };
  const finHalf = (y: number, z: number) => {
    const k = (y - fin[1][0]) / (fin[2][0] - fin[1][0]);
    const [le, te, t] = [1, 2, 3].map((i) => fin[1][i] + (fin[2][i] - fin[1][i]) * k);
    const mid = le + (te - le) * 0.3;
    return z < mid ? ((z - le) / (mid - le)) * (t / 2) : ((te - z) / (te - mid)) * (t / 2);
  };
  for (const sign of [-1, 1]) {
    // Seen from the left, the nose is on the left: across runs aft. From the right, forward.
    const across = (z0: number, u: number) => z0 - sign * (u - 0.5) * 0.34;
    checker((u, v) => {
      const y = 2.95 + v * 0.34,
        z = across(5.4, u);
      return [sign * (finHalf(y, z) + 0.006), y, z];
    }, sign);
    const a = stations[9],
      b = stations[10];
    checker((u, v) => {
      const z = across(2.0, u),
        f = 0.52 + v * 0.3;
      const p = lerp3(sidePoint(a, f), sidePoint(b, f), (z - a[0]) / (b[0] - a[0]));
      return [sign * (Math.abs(p[0]) + 0.008), p[1], z];
    }, sign);
  }
  // Landing gear: legs and doors that fold up, the mains inward into the wing roots and the
  // nose leg forward into the nose.
  const r = spec.wheelRadius;
  const [nose, left] = spec.gear;
  const gear: NonNullable<VehicleModel['gear']> = [];
  {
    const pivot: Vec3 = [0, 1.0, nose[2]];
    const leg = new MeshData();
    leg.cylinder([0, 0, 0], [0, r + 0.2 - pivot[1], 0], 0.05, 0.05, 6, steel);
    for (const s of [-1, 1]) leg.box(s * 0.09, r + 0.12 - pivot[1], 0, 0.03, 0.26, 0.08, steel);
    leg.box(0.1, 0.62 - pivot[1], 0.05, 0.03, 0.24, 0.34, belly);
    gear.push({ mesh: leg, pivot, axis: [1, 0, 0], angle: Math.PI / 2 });
  }
  for (const sign of [-1, 1]) {
    const x = sign * Math.abs(left[0]);
    const pivot: Vec3 = [x, spec.wingHeight - 0.08, left[2]];
    const leg = new MeshData();
    leg.cylinder([-sign * 0.13, -0.05, 0], [-sign * 0.13, r - pivot[1], 0], 0.055, 0.05, 6, steel);
    leg.box(-sign * 0.1, r - pivot[1], 0, 0.1, 0.05, 0.05, steel);
    leg.box(-sign * 0.25, 0.6 - pivot[1], 0, 0.03, 0.42, 0.6, belly);
    gear.push({ mesh: leg, pivot, axis: [0, 0, 1], angle: (-sign * Math.PI) / 2 });
  }
  // Pitot probe under the nose.
  m.cylinder([0, 1.0, -4.7], [0, 1.0, -4.95], 0.015, 0.01, 4, steel);
  // Slotted flaps from the wing root out to the ailerons.
  const flaps = flapPanels(wingShape, 1.5, 3.1, 0.5, belly, (45 * Math.PI) / 180, 0.1);
  return { body: m, wheel: wheelMesh(r, 0.16, 0x4f7a45), wheels: gearMounts(spec), gear, cockpit: inside, flaps };
}

/**
 * The F-16 Fighting Falcon (specs/39-military-vehicles.md#the-f-16): a slim fuselage over a chin
 * intake, a bubble canopy far forward, leading-edge extensions blending into a cropped-delta
 * wing with a Sidewinder on each tip, one tall fin, all-moving tailplanes and a single nozzle.
 */
function f16(spec: PlaneSpec, panels?: Panel[], released?: MeshData): VehicleModel {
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
    // Fitted to its sheet (specs/50-vehicle-silhouettes.md#closer-fit): the spine rises behind
    // the canopy and runs back high to the fin.
    [-2.0, 1.48, 2.72, 0.84],
    [0.0, 1.48, 2.82, 0.92],
    [2.5, 1.52, 2.82, 0.88],
    [5.0, 1.56, 2.68, 0.74],
    [6.8, 1.6, 2.5, 0.6],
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
  m.tube([intake(-4.3, 1.62, 0.98, 0.56), intake(-3.0, 1.56, 0.98, 0.58), intake(1.5, 1.52, 1.1, 0.56), intake(3.3, 1.52, 1.12, 0.5), intake(4.6, 1.58, 1.4, 0.36)], dark, { y0, y1 });
  // The ventral fins under the engine.
  for (const sign of [-1, 1]) m.polygon(orientToward([[sign * 0.42, 1.36, 3.7], [sign * 0.48, 0.9, 4.2], [sign * 0.48, 0.92, 4.6], [sign * 0.42, 1.38, 4.6]], [sign * 10, 1.1, 4.2]), dark).polygon(orientToward([[sign * 0.42, 1.36, 3.7], [sign * 0.48, 0.9, 4.2], [sign * 0.48, 0.92, 4.6], [sign * 0.42, 1.38, 4.6]], [-sign * 10, 1.1, 4.2]), dark);
  // Its mouth just ahead of the intake's front, so the cap doesn't hide it.
  m.box(0, 1.3, -4.315, 0.98, 0.52, 0.02, 0x121314);
  // The bubble canopy, tall over the pilot, sloping back into the spine.
  const canopy = (z: number, w: number, h: number): Vec3[] =>
    Array.from({ length: 7 }, (_, k) => {
      const a = (Math.PI * k) / 6;
      return [-Math.cos(a) * w, 2.56 + Math.sin(a) * h, z];
    });
  (released ?? m).tube([canopy(-4.45, 0.12, 0.06), canopy(-3.95, 0.36, 0.42), canopy(-3.2, 0.46, 0.74), canopy(-2.4, 0.45, 0.8), canopy(-1.5, 0.3, 0.44), canopy(-1.0, 0.14, 0.24)], (_, side) => (side === 6 ? interior : glass), { y0: 2.56, y1: 3.36 });
  // The spine behind the canopy, back to the fin.
  m.box(0, 2.78, 1.1, 0.5, 0.2, 5.0, paint, [1, 0.8]);
  // Leading-edge extensions from the canopy back to the wing.
  const lex = (x: number) => airfoil(x, -4.2 + 2.4 * (Math.abs(x) / 1.4), 0.2, 2.02, 0.06);
  m.tube([lex(-1.4), lex(-0.6), lex(0.6), lex(1.4)], paint, { y0, y1 });
  // The cropped-delta wing at the spec height: swept leading edge, straight trailing edge.
  const tipX = 4.6;
  const wingShape: WingShape = (x) => {
    const t = Math.max(0, (Math.abs(x) - 0.9) / (tipX - 0.9));
    return { le: -1.0 + 3.0 * t, te: 3.0 + 0.2 * t, y: spec.wingHeight - 0.04 * t, t: 0.2 - 0.12 * t };
  };
  const wingAt = (x: number) => {
    const w = wingShape(x);
    return airfoil(x, w.le, w.te, w.y, w.t);
  };
  surface(m, panels, 'aileron', 3.41, [wingAt(-tipX), wingAt(-0.9), wingAt(0.9), wingAt(tipX)], (_, side) => (side >= 4 ? paint : shade(paint, 0.05)), { y0, y1 });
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
  surface(m, panels, 'stabilator', 0.7, [stab(-2.75), stab(-0.7), stab(0.7), stab(2.75)], paint, { y0, y1 });
  // The fin, up to the airplane's full height, with a dark tip.
  surface(m, panels, 'rudder', 3.6, [finSection(2.6, 3.4, 7.2, 0.22), finSection(3.6, 4.65, 7.25, 0.16), finSection(spec.height - 0.15, 6.1, 7.3, 0.1), finSection(spec.height, 6.2, 7.3, 0.08)],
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
  // Cockpit: the panel ahead of the pilot and the stick by the right hand, seen only from the seat (specs/58-seat-view.md#interiors).
  const inside = newCockpit();
  const [ex, ey, ez] = spec.eye;
  planePanel(inside, spec.eye, ez - 0.55, 2.66, 0.36, drabSeat);
  stick(inside, [ex + 0.24, ey - 0.62, ez - 0.12], [ex + 0.24, ey - 0.48, ez - 0.16], drabSeat);
  // Pitot boom on the nose.
  m.cylinder([0, 2.04, nose], [0, 2.04, -spec.length / 2], 0.02, 0.01, 4, steel);
  // The flaperons along the inboard trailing edge, lowered together as flaps.
  const flaps = flapPanels(wingShape, 1.05, 3.4, 0.55, shade(paint, 0.05), (20 * Math.PI) / 180);
  return { body: m, wheel: wheelMesh(r, 0.2, 0xd0d3cc), wheels: gearMounts(spec), gear, cockpit: inside, flaps };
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
function hercules(spec: PlaneSpec, panels?: Panel[], rich = false): VehicleModel {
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
  // Each tip is a small ring. Close just the outside ends to keep the hold open.
  // Fitted to its sheet (specs/50-vehicle-silhouettes.md#closer-fit): the radome high on a
  // rising chin, and the hold's roof up under the wing.
  const main: Station[] = [
    [nose - 0.12, 2.5, 2.6, 0.02],
    [nose, 1.95, 3.15, 0.45],
    [nose + 0.7, 1.55, 3.8, 1.3],
    [nose + 1.9, 1.25, 4.65, 1.9],
    [nose + 3.6, 0.82, 5.2, 2.12],
    [hold.front, 0.7, 5.3, 2.15],
    [hold.back, 0.7, 5.3, 2.15],
  ];
  // The Cal Fire tanker's red: its stripe band, fin and lettering (specs/27-cargo-plane.md).
  const calfire = spec.livery === 'calfire';
  const fuselage = main.map(section);
  if (rich) {
    // The dark tip spans just under half of the cabin width on the front sheet.
    for (const i of [1, 2]) {
      const radius = i === 1 ? 0.47 : 0.99;
      fuselage[i] = fuselage[i].map((_, j) => {
        const a = (j - 2.5) * Math.PI / 6;
        return [-radius * Math.cos(a), 2.56 + radius * Math.sin(a), nose + (i === 1 ? 0.055 : 1.17)];
      });
    }
    // Bring the lower windscreen rail down to the pilot's horizon. The
    // outer panes wrap aft, with the centre panes either side of a post.
    for (const sign of [-1, 1]) {
      const outer = sign < 0 ? 4 : 7, inner = sign < 0 ? 5 : 6;
      fuselage[3][outer] = [sign * 1.78, 4.22, nose + 2.38];
      fuselage[3][inner] = [sign * 0.78, 4.3, nose + 1.66];
      fuselage[4][outer] = [sign * 1.71, 4.97, nose + 3.56];
      fuselage[4][inner] = [sign * 0.78, 5.16, nose + 2.94];
    }
  }
  const noseColor = rich ? 0x444b51 : 0x3c4a5a;
  m.paintedPolygon(orientToward(fuselage[0], [0, 0, nose - 1]), noseColor, y0, y1);
  m.tube(
    fuselage,
    (segment, side) => {
      // A dark radome on the nose, and the cockpit's windows high behind it.
      if (segment <= 1) return noseColor;
      if (segment === 3 && side >= 4 && side <= 6) return glass;
      // The tanker's stripe, nose to ramp, along each side's band.
      if (calfire && (side === 2 || side === 8)) return dark;
      return paint;
    },
    { y0, y1, caps: false },
  );
  if (rich) {
    m.smooth(49);
    const rail = (a: Vec3, b: Vec3, r: number) => m.cylinder(a, b, r, r, 6, paint);
    for (let i = 4; i <= 7; i++) {
      rail(fuselage[3][i], fuselage[4][i], 0.043);
      if (i < 7) for (const ring of [fuselage[3], fuselage[4]]) rail(ring[i], ring[i + 1], 0.035);
    }
    rail([0, 4.3, nose + 1.66], [0, 5.16, nose + 2.94], 0.04);
  }
  if (calfire) {
    // CAL FIRE in white on the stripe, each side read from outside.
    const band = 0.82 + 0.51 * (5.2 - 0.82);
    const words = pixelText(new MeshData(), 'CAL FIRE', 0, 0, 0, 0.13, 0xffffff, 0.03);
    // Just behind the cockpit, ahead of the propellers' arcs.
    m.append(words, ...turn('y', -Math.PI / 2, [2.16, band, hold.front - 2.5]));
    m.append(words, ...turn('y', Math.PI / 2, [-2.16, band, hold.front - 2.5]));
  }
  // The tail boom, rising from above the ramp's opening to the fin.
  const boom: Station[] = [
    [hold.back, 3.35, 5.3, 2.15],
    [hold.back + 3.4, 3.65, 5.5, 1.7],
    [tail - 1.9, 4.4, 5.75, 0.9],
    [tail, 4.9, 5.85, 0.32],
    [tail + 0.1, 5.3, 5.35, 0.02],
  ];
  const tailSections = boom.map(section);
  m.tube(tailSections, paint, { y0, y1, caps: false });
  m.paintedPolygon(orientToward(tailSections[tailSections.length - 1], [0, 0, tail + 1]), paint, y0, y1);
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
  const wingShape: WingShape = (x) => {
    const t = Math.abs(x) / half;
    return { le: -3.2 + 0.9 * t, te: 1.1 - 0.6 * t, y: spec.wingHeight + 0.15 * t, t: 0.55 - 0.25 * t };
  };
  const wingAt = (x: number) => {
    const w = wingShape(x);
    return airfoil(x, w.le, w.te, w.y, w.t);
  };
  surface(m, panels, 'aileron', 11.05, [wingAt(-half), wingAt(-2), wingAt(2), wingAt(half)], (_segment, side) => (side >= 4 ? { bottom: paint, top: shade(paint, 1.08) } : paint), {
    y0,
    y1,
  });
  // Four engine nacelles under the wing's leading edge.
  for (const [hx, hy, hz] of spec.propellers!) {
    if (rich) {
      // Rounded cowl shoulders, a deep lower intake with a raised lip,
      // and a narrowing rear fairing running back into the wing.
      const cowl = barrel([
        [0.24, 0, 0.48, 0.51], [0.43, -0.04, 0.6, 0.64],
        [1.65, -0.04, 0.61, 0.68], [3.12, 0, 0.58, 0.6], [5.2, 0.07, 0.32, 0.37],
      ], 12, paint);
      const intake = barrel([[0.29, -0.6, 0.365, 0.205], [0.47, -0.6, 0.4, 0.24], [2.45, -0.46, 0.34, 0.21]], 8, paint);
      intake.tube([0.275, 0.31].map(z => Array.from({ length: 10 }, (_, i): Vec3 =>
        [0.303 * Math.cos(i * Math.PI / 5), -0.6 + 0.148 * Math.sin(i * Math.PI / 5), z])), 0x232b35);
      m.append(cowl.append(intake), ([x, y, z]) => [x + hx, y + hy, z + hz]);
      m.cone([hx, hy, hz + 0.25], [hx, hy, hz - 0.45], 0.42, 12, dark);
      continue;
    }
    m.cylinder([hx, hy, hz + 0.25], [hx, hy - 0.15, hz + 5.2], 0.55, 0.42, 8, paint);
    m.cone([hx, hy, hz + 0.25], [hx, hy, hz - 0.45], 0.42, 8, dark);
    m.box(hx, hy - 0.55, hz + 1.6, 0.5, 0.25, 1.6, dark);
  }
  // Horizontal stabilizer and the tall fin.
  const stab = (x: number) => {
    const t = Math.abs(x) / 8;
    return airfoil(x, tail - 4.4 + 1.2 * t, tail - 0.6 - 0.2 * t, 5.35, 0.3 - 0.12 * t);
  };
  surface(m, panels, 'elevator', 0.88, [stab(-8), stab(0), stab(8)], paint, { y0, y1 });
  surface(m, panels, 'rudder', 5.5, [finSection(5.5, tail - 6.4, tail - 0.4, 0.4), finSection(8.5, tail - 4.85, tail - 0.6, 0.32), finSection(spec.height, tail - 3.3, tail - 1.05, 0.22)],
    calfire ? dark : paint,
    { y0, y1 },
  );
  if (calfire) {
    // 122 in white on each side of the red fin, just proud of its thickest line.
    // Keep the registration on the fixed side when the rudder swings.
    const forward = panels || rich;
    const number = pixelText(new MeshData(), '122', 0, 0, 0, forward ? 0.17 : 0.22, 0xffffff, 0.17);
    const z = tail - (forward ? 3.04 : 2.5);
    m.append(number, ...turn('y', -Math.PI / 2, [0.005, 8.3, z]));
    m.append(number, ...turn('y', Math.PI / 2, [-0.005, 8.3, z]));
  }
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
    if (rich) {
      const fairing = barrel([
        [-3.25, 1.36, 0.07, 0.13], [-2.52, 1.4, 0.44, 0.6], [-1.46, 1.4, 0.56, 0.75],
        [1.55, 1.4, 0.56, 0.75], [2.7, 1.43, 0.43, 0.59], [3.25, 1.47, 0.07, 0.17],
      ], 8, paint);
      m.append(fairing, ([x, y, z]) => [sign * 2.19 + x, y, mainGear[2] + 0.2 + z]);
    } else m.box(sign * 2.35, 1.4, mainGear[2] + 0.2, 0.8, 1.5, 6.5, paint);
    const pivot: Vec3 = [sign * Math.abs(mainGear[0]), 1.5, mainGear[2] - 1.1];
    const leg = new MeshData()
      .box(sign * 0.05, r + 0.25 - pivot[1], 1.1, 0.3, 0.5, 0.4, steel)
      .cylinder([sign * 0.05, 0, 0], [sign * 0.05, r + 0.4 - pivot[1], 1.1], 0.09, 0.09, 6, steel);
    gear.push({ mesh: leg, pivot, axis: [1, 0, 0], angle: (-40 * Math.PI) / 180 });
  }
  // Cockpit: panel and yoke for the pilot, behind the windows.
  const [ex, , ez] = spec.eye;
  const inside = newCockpit();
  planePanel(inside, spec.eye, ez - 0.9, 3.75, 1.1, seatColors);
  yoke(inside, [ex, 3.55, ez - 0.45], ez - 0.8, 0.18, seatColors);
  // Four broad blades with dark tips.
  const blade = new MeshData().box(0, 1.05, 0, 0.32, 1.9, 0.06, 0x2e3134, [0.6, 1]).box(0, 1.95, 0, 0.22, 0.14, 0.061, 0xf2c230);
  const pitched = new MeshData().append(blade, ...turn('y', 0.3));
  const props = new MeshData();
  for (let k = 0; k < 4; k++) props.append(pitched, ...turn('z', (k * Math.PI) / 2));
  const propsVertices = props.vertexCount;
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
    cockpit: inside,
    body: m,
    wheel: wheelMesh(r, 0.4, 0x3a3d40),
    wheels: gearMounts(spec),
    propellers: {
      mesh: props, hubs: spec.propellers!,
      sweep: { axis: 'z', bladeVertices: propsVertices, count: 4, radius: 2.02, root: 0.35, color: 0x2e3134, tip: [0.14, 0xf2c230] },
    },
    ramp: { mesh: ramp, hinge: [0, hold.floor, hold.back], closed, open },
    gear,
    // Fowler flaps from the fuselage out past the outer engines, running well back as they lower.
    flaps: flapPanels(wingShape, 2.6, 11, 1.0, paint, (35 * Math.PI) / 180, 0.9),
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
  /** The side windows' bottom and top, fractions of each station's height (else its upper side). */
  windowRows?: [number, number];
  /** Which side face carries the trim stripe (2, at mid-height, unless set): 1 runs it lower. */
  stripe?: number;
  /** The fin all in the body's paint, with no trim on its top. */
  plainFin?: boolean;
}

const floatplaneShapes: Record<'cub' | 'beaver', FloatplaneShape> = {
  cub: {
    // Fitted to its sheet (specs/50-vehicle-silhouettes.md#closer-fit): a tall cowl, the cabin
    // up to the wing with big windows, a deep tailcone and a broad fin.
    stations: [
      [-2.62, 1.55, 2.0, 0.24],
      [-2.4, 1.4, 2.18, 0.36],
      [-1.75, 1.3, 2.28, 0.4],
      [-1.2, 1.28, 2.7, 0.4],
      [0.45, 1.3, 2.7, 0.38],
      [1.25, 1.42, 2.42, 0.3],
      [2.9, 1.62, 2.25, 0.15],
      [4.42, 1.75, 2.2, 0.04],
    ],
    windshield: 2,
    windows: [],
    wing: { le: -1.05, te: 0.55 },
    struts: [
      { root: [0.36, 1.36, -1.15], tip: [2.95, 2.68, -0.85] },
      { root: [0.36, 1.36, -0.95], tip: [2.95, 2.68, 0.32] },
    ],
    stab: { y: 2.05, le: 3.7, te: 4.42, half: 1.6 },
    fin: { le: 3.15, te: 4.44, topLe: 3.8, topTe: 4.38, t: 0.08 },
    belly: { x: 0.3, y: 1.32 },
    windowRows: [0.51, 0.93],
    stripe: 1,
    plainFin: true,
    floatColor: 0xc6cbcf,
    blades: 2,
    bladeLength: 0.95,
  },
  beaver: {
    // Fitted to its sheet: the cowl's top running back level, the windshield set further back,
    // a long cabin with three windows, and a deep, straight tailcone under a big fin.
    stations: [
      [-3.62, 1.92, 2.88, 0.52],
      [-3.45, 1.72, 3.02, 0.66],
      [-2.4, 1.62, 3.12, 0.66],
      [-1.6, 1.6, 3.42, 0.66],
      [-1.0, 1.58, 3.45, 0.66],
      [1.4, 1.6, 3.42, 0.63],
      [2.3, 1.72, 3.2, 0.49],
      [4.4, 2.0, 3.15, 0.26],
      [6.45, 2.3, 3.15, 0.05],
    ],
    windshield: 2,
    windows: [],
    wing: { le: -1.5, te: 0.4 },
    struts: [{ root: [0.58, 1.66, -0.7], tip: [3.3, 3.28, -0.95] }],
    stab: { y: 2.9, le: 5.35, te: 6.45, half: 2.55 },
    fin: { le: 4.4, te: 6.45, topLe: 5.1, topTe: 6.05, t: 0.12 },
    belly: { x: 0.45, y: 1.62 },
    floatColor: 0xe0ddd5,
    blades: 3,
    bladeLength: 1.3,
    radial: true,
  },
};
floatplaneShapes.cub.windows = [[floatplaneShapes.cub.stations[3], floatplaneShapes.cub.stations[4], [[-1.12, -0.2], [-0.1, 0.45]], 1.95, 2.6]];
floatplaneShapes.beaver.windows = [[floatplaneShapes.beaver.stations[4], floatplaneShapes.beaver.stations[5], [[-0.95, -0.5], [-0.4, 0.35], [0.45, 1.35]], 2.6, 3.2]];

/**
 * A high-wing floatplane, the Super Cub or the Beaver: fuselage, strut-braced wing, tail, and
 * two floats on struts with spreader bars, their keels at the model's ground.
 */
function floatplane(spec: PlaneSpec, panels?: Panel[], rich = false): VehicleModel {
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
      const stripe = shape.stripe ?? 2;
      if (side === stripe || side === 10 - stripe) return trimColor;
      if (shape.radial && segment === 0) return 0x2e3033;
      return paint;
    },
    { y0, y1 },
  );
  for (const [a, b, spans, wy0, wy1] of shape.windows) sideWindows(m, a, b, spans, wy0, wy1, shape.windowRows);
  if (rich) {
    m.smooth(40);
    const lower = section(shape.stations[shape.windshield]);
    const upper = section(shape.stations[shape.windshield + 1]);
    for (const i of [4, 7]) m.cylinder(lower[i], upper[i], 0.027, 0.025, 6, paint);
    m.cylinder(lerp3(lower[5], lower[6], 0.5), lerp3(upper[5], upper[6], 0.5), 0.014, 0.014, 6, paint);
    // Follow the raked glazing down the cabin sides, with a boarding handle below.
    for (const [a, b, spans] of shape.windows) for (const sign of [-1, 1]) {
      const point = (z: number, row: number): Vec3 => {
        const [x, y] = lerp3(sidePoint(a, row), sidePoint(b, row), (z - a[0]) / (b[0] - a[0]));
        return [sign * (Math.abs(x) + 0.012), y, z];
      };
      const sill = shape.windowRows?.[0] ?? 0.6;
      for (const [start, end] of spans)
        m.cylinder(point(start, sill), point(end, sill), 0.016, 0.016, 5, paint);
      const latch = spans[0][1] - 0.06;
      m.cylinder(point(latch - 0.16, sill - 0.09), point(latch, sill - 0.09), 0.021, 0.021, 5, steel);
    }
  }
  // A radial engine's round cowl, its dark front showing the cylinders' shadows.
  if (shape.radial) {
    const [z0, yb, yt] = shape.stations[0];
    const cy = (yb + yt) / 2,
      r = (yt - yb) / 2 + 0.06;
    m.cylinder([0, cy, z0 + 0.5], [0, cy, z0 - 0.02], r, r * 0.95, 12, paint);
    m.cylinder([0, cy, z0 - 0.02], [0, cy, z0 - 0.04], r * 0.82, r * 0.82, 12, 0x232426);
    if (rich) for (let i = 0; i < 9; i++) {
      const a = 2 * Math.PI * i / 9;
      const point = (d: number): Vec3 => [Math.sin(a) * d, cy + Math.cos(a) * d, z0 - 0.045];
      m.cylinder(point(0.19), point(0.395), 0.039, 0.065, 4, 0x505256);
    }
  }
  // The high wing, straight and with a little dihedral.
  const half = spec.wingspan / 2;
  const wingShape: WingShape = (x) => ({ le: shape.wing.le, te: shape.wing.te, y: spec.wingHeight + 0.02 * Math.max(0, Math.abs(x) - 0.6), t: 0.18 });
  const wingAt = (x: number) => {
    const w = wingShape(x);
    return airfoil(x, w.le, w.te, w.y, w.t);
  };
  // Carry the paint around the airfoil and onto the moving aileron.
  const band = rich || !!panels;
  const span = band ? [-half, -half + 0.15, -half + 0.75, -0.6, 0.6, half - 0.75, half - 0.15, half] : [-half, -0.6, 0.6, half];
  surface(m, panels, 'aileron', spec.style === 'beaver' ? 3.65 : 2.45, span.map(wingAt), (segment, side) => {
    if (band && (segment === 1 || segment === 5)) return trimColor;
    return segment !== (band ? 3 : 1) && side >= 4 ? { bottom: paint, top: shade(paint, 0.06) } : paint;
  }, { y0, y1 });
  if (!band) {
    const tipY = spec.wingHeight + 0.02 * (half - 0.6);
    for (const sign of [-1, 1]) m.box(sign * (half - 0.45), tipY + 0.1, (shape.wing.le + shape.wing.te) / 2, 0.6, 0.03, shape.wing.te - shape.wing.le - 0.1, trimColor);
  }
  for (const { root, tip } of shape.struts)
    for (const sign of [-1, 1]) m.cylinder([sign * root[0], root[1], root[2]], [sign * tip[0], tip[1], tip[2]], 0.035, 0.03, 5, paint);
  // The tail: stabilizer and fin.
  const st = shape.stab;
  const stab = (x: number) => {
    const t = Math.abs(x) / st.half;
    return airfoil(x, st.le + 0.15 * t, st.te - 0.05 * t, st.y, 0.08 - 0.03 * t);
  };
  surface(m, panels, 'elevator', 0.15, [stab(-st.half), stab(0), stab(st.half)], paint, { y0, y1 });
  const fn = shape.fin;
  surface(m, panels, 'rudder', st.y - 0.05, [finSection(st.y - 0.05, fn.le, fn.te, fn.t), finSection((st.y + spec.height) / 2, (fn.le + fn.topLe) / 2, fn.te, fn.t * 0.9), finSection(spec.height, fn.topLe, fn.topTe, fn.t * 0.6)],
    (segment) => (segment === 1 && !shape.plainFin ? { bottom: paint, top: trimColor } : paint),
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
    // Keep the top below white, with a darker chine along each float.
    m.tube(floatStations(x), (segment, side) => {
      if (segment === 0) return trimColor;
      if (side === 2 || side === 8) return { bottom: 0x606970, top: 0x606970 };
      if (side >= 4 && side <= 6) return shade(shape.floatColor, -0.06);
      return shape.floatColor;
    }, { y0: 0, y1: d });
    // Float struts up to the fuselage, fore and aft, and a diagonal brace.
    for (const z of [f.front + 0.33 * L, f.front + 0.62 * L])
      m.cylinder([x, d, z], [sign * shape.belly.x, shape.belly.y, z], 0.04, 0.035, 5, steel);
    m.cylinder([x, d, f.front + 0.33 * L], [sign * shape.belly.x, shape.belly.y, f.front + 0.62 * L], 0.03, 0.03, 5, steel);
    if (rich) {
      // Boarding tread and attachment shoes on the float deck.
      m.box(x, d, -0.39, w * 0.9, 0.024, 0.56, 0x45484a);
      for (const z of [f.front + 0.33 * L, f.front + 0.62 * L])
        m.box(x, d, z, 0.135, 0.088, 0.195, steel);
    }
    if (rich || panels) m.cylinder([x, 0.36 * d, f.back], [x, 0.81 * d, f.back], 0.022, 0.022, 6, steel);
    // A water rudder hinged at each stern.
    const first = m.vertexCount;
    m.box(x, 0.48 * d, f.back + 0.08, 0.03, 0.32 * d, 0.22, trimColor);
    panels?.push({ kind: 'water', side: sign, from: [x, 0, f.back], to: [x, d, f.back], first, end: m.vertexCount });
  }
  for (const z of [f.front + 0.33 * L, f.front + 0.62 * L]) m.cylinder([-f.x, d * 0.9, z], [f.x, d * 0.9, z], 0.03, 0.03, 5, steel);
  // Cockpit: a panel and a stick for the pilot.
  const [ex, ey, ez] = spec.eye;
  const panelZ = ez - 0.6;
  const inside = newCockpit();
  planePanel(inside, spec.eye, panelZ, ey - 0.15, shape.stations[3][3] - 0.05, seatColors);
  stick(inside, [ex, ey - 0.9, ez - 0.3], [ex, ey - 0.45, ez - 0.35], seatColors);
  // The propeller: pitched blades and a spinner.
  const r = shape.bladeLength;
  const blade = new MeshData().box(0, r * 0.52, 0, 0.14, r * 0.92, 0.035, 0x3a3d40, [0.65, 1]).box(0, r * 0.95, 0, 0.1, r * 0.1, 0.036, 0xf3f1ea);
  const pitched = new MeshData().append(blade, ...turn('y', 0.35));
  const props = new MeshData();
  for (let k = 0; k < shape.blades; k++) props.append(pitched, ...turn('z', (k * 2 * Math.PI) / shape.blades));
  const propsVertices = props.vertexCount;
  props.cone([0, 0, 0.12], [0, 0, -0.32], shape.radial ? 0.24 : 0.17, 8, shape.radial ? 0x2e3033 : paint);
  return {
    cockpit: inside,
    body: m,
    wheel: wheelMesh(spec.wheelRadius, 0.1, steel),
    wheels: [],
    propeller: {
      mesh: props, hub: spec.propeller!,
      sweep: { axis: 'z', bladeVertices: propsVertices, count: shape.blades, radius: r, root: shape.radial ? 0.24 : 0.17, color: 0x3a3d40, tip: [r * 0.1, 0xf3f1ea] },
    },
    // Plain flaps from the cabin out to the ailerons: the Cub's by a lever overhead, the Beaver's by a hand pump.
    flaps: flapPanels(wingShape, 0.62, spec.style === 'beaver' ? 3.6 : 2.4, spec.style === 'beaver' ? 0.45 : 0.38, paint, (40 * Math.PI) / 180, 0.08),
  };
}

/**
 * The MD 500: an egg-shaped cabin under a big bubble windshield, a slim tail boom with a
 * stabilizer between little end fins, a fin above and below, skids on two cross tubes, a
 * five-bladed main rotor and a two-bladed tail rotor on the left.
 */
function md500(spec: PlaneSpec, rich: boolean): VehicleModel {
  const m = new MeshData();
  const paint = spec.paint,
    trimColor = spec.trim;
  const rotor = spec.rotor!;
  const y0 = 0.45,
    y1 = spec.height;
  // The shared gradient also marks these panes for the snow and seat passes.
  const bubble = glass;
  const skid = 0x2a2f3a;
  // The egg: a blunt bubble nose, deepest under the doors, closing up to the boom
  // (specs/50-vehicle-silhouettes.md#closer-fit).
  const stations: Station[] = [
    [-1.88, 0.95, 1.25, 0.2],
    [-1.75, 0.77, 1.42, 0.42],
    [-1.56, 0.6, 1.64, 0.58],
    [-1.34, 0.52, 1.79, 0.66],
    [-1.05, 0.47, 1.92, 0.71],
    [-0.65, 0.45, 2.04, 0.72],
    [-0.15, 0.45, 2.1, 0.72],
    [0.4, 0.47, 2.08, 0.7],
    [0.9, 0.56, 2.02, 0.62],
    [1.2, 0.74, 1.97, 0.5],
    [1.45, 0.97, 1.9, 0.36],
    [1.66, 1.2, 1.83, 0.22],
  ];
  // Split two existing facets so the pillars follow the curved cabin.
  // Both sides share the same edges as the adjoining panes.
  const cabin = stations.map(eggSection);
  for (const i of [6, 4]) cabin.splice(i + 1, 0, cabin[i].map((p, k) => lerp3(p, cabin[i + 1][k], 0.105)));
  m.tube(
    cabin,
    (band, side) => {
      if ((band === 4 || band === 7) && side >= 3 && side <= 9)
        return { bottom: 0x18212b, top: 0x18212b };
      const segment = band - Number(band > 4) - Number(band > 7);
      // The bubble: everything forward of the stripe and above it is tinted glass, back to the
      // windshield's frame; then the two door windows, above the stripe.
      if (segment <= 1 && side !== 2 && side !== 10 && side !== 13 && side !== 0 && side !== 12) return bubble;
      if ((segment === 2 || segment === 3) && side >= 3 && side <= 9) return bubble;
      if (segment >= 4 && segment <= 6 && side >= 3 && side <= 9 && side !== 6) return bubble;
      if (side === 2 || side === 10) return trimColor;
      return paint;
    },
    { y0, y1 },
  );
  if (rich) {
    // Follow the centre of the bubble and the two curved windscreen
    // edges. The door posts are already built into the cabin loft.
    const centre = cabin.slice(0, 5).map(ring => lerp3(ring[6], ring[7], 0.5));
    centre.unshift([0, 1.08, -1.88]);
    for (let i = 1; i < centre.length; i++)
      m.cylinder(centre[i-1], centre[i], 0.021, 0.021, 5, skid);
    for (const side of [-1, 1]) {
      const j = side < 0 ? 4 : 9;
      for (let i = 0; i < 4; i++)
        m.cylinder(cabin[i][j], cabin[i+1][j], 0.016, 0.016, 4, skid);
      for (const z of [-0.29, 0.23]) m.box(0.704 * side, 1.15, z, 0.042, 0.037, 0.145, steel);
      // Swept window rail below the rear door glass.
      m.cylinder([0.7 * side, 1.02, -0.96], [0.692 * side, 1.06, 0.32], 0.015, 0.015, 4, trimColor);
    }
    m.cylinder([0, 1.92, 1.12], [0, 1.989, 1.68], 0.202, 0.148, 10, steel);
    m.cylinder([0, 1.986, 1.665], [0, 1.992, 1.698], 0.118, 0.123, 10, 0x191c20);
  }
  // The engine's fairing round the mast, and the mast up to the rotor hub.
  const [hx, hy, hz] = rotor.hub;
  m.tube(
    [section([-0.5, 1.98, 2.12, 0.2]), section([-0.25, 1.97, 2.3, 0.26]), section([0.6, 1.97, 2.3, 0.26]), section([1.15, 1.94, 2.1, 0.18])],
    paint,
    { y0, y1 },
  );
  m.cylinder([hx, 2.25, hz], [hx, hy - 0.08, hz], 0.09, 0.08, 6, steel);
  // The tail boom, deep where it leaves the cabin, tapering back to the tail; the stripe runs on
  // along it.
  const tailZ = rotor.tail.hub[2];
  m.tube([section([1.55, 1.2, 1.84, 0.21]), section([3.0, 1.35, 1.76, 0.15]), section([tailZ - 0.3, 1.44, 1.68, 0.1])], (_, side) => (side === 2 || side === 8 ? trimColor : paint), { y0, y1 });
  m.cylinder([0, 1.56, tailZ - 0.32], [0, 1.56, tailZ + 0.12], 0.11, 0.08, 8, trimColor);
  // A T-tail: the fin up to the stabilizer and its end plates, where the position lights sit,
  // and the small fin below.
  const [tipX, tipY, tipZ] = spec.nav!.tip;
  m.tube([finSection(1.5, tailZ - 0.45, tailZ + 0.15, 0.08), finSection((1.5 + tipY) / 2, tailZ - 0.22, tailZ + 0.2, 0.07), finSection(tipY, tailZ - 0.08, tailZ + 0.25, 0.06)], (segment) => (segment === 1 ? trimColor : paint), { y0, y1 });
  m.box(0, tipY, tipZ, tipX * 2, 0.05, 0.4, paint, [1, 0.85]);
  for (const side of [-1, 1]) m.box(side * tipX, tipY, tipZ, 0.04, 0.26, 0.36, trimColor);
  m.tube([finSection(0.78, tailZ - 0.1, tailZ + 0.12, 0.05), finSection(1.5, tailZ - 0.4, tailZ + 0.15, 0.07)], paint, { y0, y1 });
  // The tail rotor's gearbox.
  m.box(rotor.tail.hub[0] / 2, rotor.tail.hub[1], tailZ, Math.abs(rotor.tail.hub[0]), 0.12, 0.16, steel);
  // Skids on two cross tubes, their fronts turned up.
  const [front, back] = [spec.gear[0][2], spec.gear[2][2]];
  const skidX = Math.abs(spec.gear[0][0]);
  for (const side of [-1, 1]) {
    const x = side * skidX;
    if (rich) {
      // The entry step sits on the two sloping skid supports.
      m.box(side * (skidX - 0.19), 0.28, (front + back) / 2, 0.16, 0.044, back - front - 0.32, skid);
      m.box(side * (skidX - 0.113), 0.284, (front + back) / 2, 0.018, 0.028, back - front - 0.35, steel);
      for (const z of [front + 0.3, back - 0.25])
        m.cylinder([x, 0.05, z], [side * 0.89, 0.185, z], 0.076, 0.052, 5, skid);
    }
    m.cylinder([x, 0.05, front - 0.3], [x, 0.05, back + 0.35], 0.05, 0.05, 6, skid);
    m.cylinder([x, 0.05, front - 0.3], [x, 0.26, front - 0.62], 0.05, 0.045, 6, skid);
    for (const z of [front + 0.3, back - 0.25]) m.cylinder([x, 0.05, z], [side * 0.55, 0.6, z], 0.045, 0.045, 6, skid);
  }
  for (const z of [front + 0.3, back - 0.25]) m.cylinder([-0.55, 0.6, z], [0.55, 0.6, z], 0.045, 0.045, 6, skid);
  // Cockpit: the panel ahead of both front seats, a cyclic stick for the pilot.
  const [ex, ey, ez] = spec.eye;
  const inside = newCockpit();
  planePanel(inside, spec.eye, ez - 0.55, ey - 0.25, 0.55, seatColors);
  stick(inside, [ex, ey - 0.95, ez - 0.25], [ex, ey - 0.5, ez - 0.32], seatColors);
  // The main rotor: five long, thin blades with yellow tips, round the hub.
  const r = rotor.radius;
  const blade = new MeshData().box((0.15 + r) / 2, 0, 0, r - 0.15, 0.04, 0.19, 0x2b2d30).box(r - 0.12, 0.001, 0, 0.24, 0.042, 0.195, 0xf2c14e);
  const main = new MeshData();
  for (let k = 0; k < rotor.blades; k++) main.append(blade, ...turn('y', (k * 2 * Math.PI) / rotor.blades));
  const mainVertices = main.vertexCount;
  main.cylinder([0, -0.08, 0], [0, 0.1, 0], 0.2, 0.16, 8, 0x3a3d40);
  // The tail rotor: two blades turning in the y–z plane.
  const tr = rotor.tail.radius;
  const tailBlade = new MeshData().box(0, tr / 2, 0, 0.03, tr, 0.12, 0x2b2d30).box(0, tr - 0.06, 0, 0.031, 0.12, 0.121, 0xf2c14e);
  const tail = new MeshData();
  for (let k = 0; k < rotor.tail.blades; k++) tail.append(tailBlade, ...turn('x', (k * 2 * Math.PI) / rotor.tail.blades));
  const tailVertices = tail.vertexCount;
  tail.cylinder([-0.03, 0, 0], [0.05, 0, 0], 0.06, 0.06, 6, steel);
  return {
    cockpit: inside,
    body: m,
    wheel: wheelMesh(spec.wheelRadius, 0.1, steel),
    wheels: [],
    rotor: {
      mesh: main, hub: rotor.hub,
      sweep: { axis: 'y', bladeVertices: mainVertices, count: rotor.blades, radius: r, root: 0.18, color: 0x2b2d30, tip: [0.24, 0xf2c14e] },
    },
    tailRotor: {
      mesh: tail, hub: rotor.tail.hub,
      sweep: { axis: 'x', bladeVertices: tailVertices, count: rotor.tail.blades, radius: tr, root: 0.06, color: 0x2b2d30, tip: [0.12, 0xf2c14e] },
    },
  };
}

export function planeModel(spec: PlaneSpec, panels?: Panel[], rich = false, released?: MeshData): VehicleModel {
  if (rich && !released && hasPlaneBody(spec)) return closePlane(spec, planeModel(spec), panels);
  const model =
    spec.style === 'glider'
      ? hangGliderModel(spec)
      : spec.style === 'gyro'
      ? gyroModel(spec, panels)
      : spec.style === 'sleigh'
      ? sleighModel(spec)
      : spec.style === 'apache'
      ? apacheModel(spec, rich)
      : spec.style === 'f16'
      ? f16(spec, panels, released)
      : spec.style === 'md500'
      ? md500(spec, rich)
      : spec.style === 'cessna'
        ? cessna(spec, panels)
        : spec.style === 'cargo'
          ? hercules(spec, panels, rich)
          : spec.style === 'cub' || spec.style === 'beaver'
            ? floatplane(spec, panels, rich)
            : iskra(spec, panels, released);
  // The hang glider has no lights to draw. Military paint is flat and doesn't shine.
  const shines = hasPlaneBody(spec) && !spec.fighter && !spec.gun;
  return { ...model, ...(shines ? { paint: spec.paint } : {}), ...(spec.nav ? { navLights: navLightModel(spec) } : {}) };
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
