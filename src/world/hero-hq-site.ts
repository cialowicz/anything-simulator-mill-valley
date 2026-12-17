// Hero Headquarters' site (specs/53-hero-headquarters.md): its rules, the legs' layout, and the
// plan of what you walk and drive on and what stops you, in the site frame (x east, z south, y
// above the entry plaza, the tower's axis at the origin). No imports: the map build loads it too.

export const heroHQRules = {
  /**
   * The tower's axis in world meters (x east, z south), and the entry plaza's height: the lobby
   * floor and its terrace, which every height in these rules is measured from.
   */
  site: { x: -6115, z: -7458, plaza: 229.25 },
  /** Plaza to spire tip, m: 1,750 ft. */
  height: 533.4,
  /** The collar's middle, a third of the way up. */
  collar: 177.8,
  /** The launch platform's floor: 1,167 ft, two-thirds up. */
  launch: 355.6,
  /** Where the shaft splits into the arch's two pillars. */
  split: 400,
  /** The aircraft level: runway, apron and helipad decks. */
  deck: 440,
  /** The observation lounge's floor. */
  observation: 454,
  /** The crown's roof, before the spire. */
  roof: 470,
  /** The runway's take-off heading, degrees from north: straight at Mt. Tam's East Peak (144.7°). */
  runwayBearing: 145,
  /** The shaft's half-sizes in the runway's frame: across, and along at its foot and at the split. Corners chamfered. */
  shaft: { across: 24, along: [14, 11] as const, chamfer: 4 },
  /** The open arch the runway runs through: clear width between the pillars, and clear height over the deck. */
  arch: { width: 32, clear: 12 },
  /** Along the runway's line from the axis, m: where it starts, where its level run ends, and the ramp's length and slope (°). */
  runway: { width: 24, start: -70, level: 70, ramp: 70, slope: 8 },
  /** The F-16 apron and the helipad, in the runway's frame: across (x) and along (z) extents. */
  apron: { x: [-62, -12] as const, z: [-75, -10] as const },
  /** The helipad's deck runs in from its pads to the runway's edge (a parapet between), round the
   *  north-east pillar and under its stair. Its pads (across, along): far enough out that a rotor lifting off clears the crown's rim overhead. */
  helipad: { x: [12, 72] as const, z: [-30, 30] as const, pads: [[58, -15], [58, 15]] as const },
  /** Where the elevator's tube runs up, in the runway's frame. */
  elevator: { x: -26.5, z: 0, radius: 2.5 },
  /**
   * The crown: its floor slab's radius and the lounge's glass, drawn as `sides` panels from +x
   * round toward +z (site frame); the panels numbered in `doors` are the doors onto the terrace.
   * The terrace's parapet stands just inside the slab's edge, `parapet` high.
   */
  crown: { radius: 44, glass: 37, sides: 32, doors: [2, 10, 18, 26] as const, parapet: 1.3, ceiling: 10 },
  /**
   * The elevator's stone core in the lounge, round the top of its tube (runway frame): the
   * vestibule before its doors, with a doorway (along z) into the lounge in its +x face.
   */
  core: { x: [-30, -23] as const, z: [-7, 3] as const, door: [-6, -3.5] as const, height: 12 },
  /**
   * The side stairs, in a glass tower on each pillar's back face (runway frame, this one the
   * north-east's; the south-west's is its mirror across the runway's line): two lanes of
   * flights between landings at each end, four flights from the deck up to the lounge.
   */
  sideStair: { x: [18, 22.4] as const, z: [-21, -11] as const, landing: 2, wall: 0.2 },
  /** The elevator's top speed (m/s) and its starts and stops (m/s²). */
  /**
   * The elevator's ride: top speed (m/s) and acceleration (m/s²); within `aboard` m of a stop's
   * stand spot you're on its lit square and ride along with anyone's ride leaving it up to `join` s
   * ago; riders keep their places up to `room` m off the cabin's middle.
   */
  lift: { speed: 60, accel: 15, aboard: 1.2, join: 1.5, room: 1 },
  /**
   * The launch platform two-thirds up (runway frame): the walkway from the elevator's middle stop
   * along the shaft's south-west face, the armored pad off the shaft's south side with a low rim
   * all round, the launch spot 3 m from its tip and the button's pillar beside it.
   */
  launchPad: {
    walkway: { x: [-29, -24] as const, z: [2.5, 11.5] as const },
    pad: { x: [-33, -23] as const, z: [10.3, 26.3] as const },
    rim: 0.6,
    spot: [-28, 23.3] as const,
    button: [-25.3, 23.3] as const,
    /** How near the spot's middle (m) you must stand to launch. */
    reach: 1.2,
  },
  /**
   * The launch (specs/53-hero-headquarters.md#the-launch): its bearing (5° right of the runway's,
   * away from it), speed (m/s) and angle up (°); the streamlined arc's drag (per m: a ×|v|v), and
   * how far above the ground below the parachute opens by itself, coming down.
   */
  launchArc: {
    /** The launch's heading (°), its speed off the spot (m/s) and climb (°), and its streamlined drag per m of speed. */
    bearing: 152,
    speed: 115,
    pitch: 30,
    drag: 0.0004,
    /**
     * The parachute opens by itself once the arc turns down and you fall this fast (m/s), or
     * sooner, coming down within `chute` m of the ground; the canopy flies the rest of the way.
     */
    openSink: 25,
    chute: 150,
    /**
     * The landing meadow a mile out (site frame, x and z) and its gentle radius, m: the canopy flies
     * itself there hands-off, circles down over it and lands into the wind.
     */
    meadow: [1006, 1335] as [number, number],
    meadowRadius: 30,
  },
  /**
   * The lobby podium, in the site frame (x east, z south), its edges on the terrain's 5 m grid:
   * the lobby inside at the plaza's height, its ceiling `height` up and the roof slab's top at
   * `roof`. The walls are `wall` thick, inside the outline. The lobby's doors are in the west wall.
   */
  podium: { x: [-55, 20] as const, z: [-27, 18] as const, height: 10, roof: 11.4, wall: 1, door: { z: [-22, -18] as const, height: 4 } },
  /** The paved forecourt at the paved road's end, level with it: 4.4 m under the plaza. */
  forecourt: { x: [-80, -55] as const, z: [-27, 18] as const, y: -4.4 },
  /**
   * The paved apron joining Meadow Club Road's end to the forecourt: from the road's middle `from`
   * (its full width), widening to the forecourt's west edge between z `flare`.
   */
  roadApron: { from: [-93, -10.2] as [number, number], width: 6.5, flare: [-18, -4] as [number, number] },
  /** The entry terrace before the lobby's doors, at the plaza's height, and the steps up to it from the forecourt (rising east). */
  terrace: { x: [-66, -55] as const, z: [-27, -13] as const },
  steps: { x: [-74, -66] as const, z: [-25, -15] as const },
  /**
   * The Suit Station (specs/56-suit-station.md#the-station), in the lobby before the hero cases:
   * a round pad `pad` m in radius at (x, z), flush with the floor, and a console on its north side
   * (`console` its z, `width` across x, `height` tall).
   */
  suitStation: { x: -36, z: -21, pad: 1.5, console: { z: [-23.3, -22.7] as const, width: 2, height: 1.15 } },
  /**
   * The Mission Room (specs/57-rescues.md#the-mission-room): a round room about the axis in the
   * lounge, `radius` m to its wall's middle, the wall `wall` thick, its ceiling `height` up under a
   * `roof` thick lid; its door `door` m wide, toward the elevator's doorway; the map table in the
   * middle; Nova beside the table, `nova` m from the axis. Heroes only: the door opens for them,
   * and from inside for anyone. Inside is nearer the axis than `inside`; out, past `out`.
   */
  missionRoom: { radius: 8, wall: 0.3, height: 4.2, roof: 0.3, door: 2.2, table: { radius: 2.2, height: 0.95 }, nova: 3.4, inside: 7.5, out: 8.9 },
  /**
   * The garage under the lobby's south half, level with the forecourt: its floor, the lobby slab's
   * underside over it, the door in the west wall, the drive aisle in line with it, the bays either
   * side, and the clear turnaround at the east end.
   */
  garage: {
    x: [-55, 19] as const,
    z: [-2, 17] as const,
    floor: -4.4,
    ceiling: -1,
    door: { z: [3, 12] as const },
    aisle: { z: [3.5, 11.5] as const },
    bay: { width: 2.7, depth: 5.5 },
    turnaround: { x: [-2, 19] as const },
  },
  /** The stair from the garage up into the lobby, along the garage's north wall, rising east. */
  stair: { x: [-50, -42] as const, z: [-2, 0.5] as const },
  /** The legs: their bearings (degrees from north), and the path out from the collar to the knee and down. */
  legs: {
    bearings: [20, 38, 72, 90, 200, 218, 252, 270],
    /**
     * The leg on level ground, as (radius, height above the collar): where it leaves the collar,
     * the hip, the knee and the ankle. Every leg keeps these segment lengths and pivots from here.
     */
    path: [
      [24, 0],
      [40, 14],
      [106, 90],
      [132, 30],
    ] as const,
    /** How far out the footing stands. */
    foot: 165,
    /** The footing plinth's height; the leg lands on its top. */
    plinth: 5,
    /** The truss's depth, and the spacing of its bracing. */
    depth: 7,
    bay: 18,
    /**
     * Where the site's layout puts each footing (bearing, m out), in the order of `bearings`: each
     * within 15° of its own, 8 m from roads, buildings and the forecourt and 4 m from cart paths,
     * and 17° or more from the elevator's tube (tests/unit/hero-hq-site.test.ts checks them on the map).
     */
    placements: [
      { bearing: 20, out: 165 },
      { bearing: 38, out: 144 },
      { bearing: 71, out: 165 },
      { bearing: 90, out: 167 },
      { bearing: 199, out: 165 },
      { bearing: 211, out: 165 },
      { bearing: 254, out: 165 },
      { bearing: 270, out: 144 },
    ] as const,
  },
  /**
   * The dirt Meadow Club Road no longer reaches the paved road: its stretch through the site goes,
   * and it ends on its bench south of the tower, at the vertex nearest here (site frame).
   */
  trackEnd: [-11, 37] as const,
};


const r = heroHQRules;
const rad = (deg: number) => (deg * Math.PI) / 180;
type Vec3 = [number, number, number];
/** The runway frame's turn onto the site: its +z along the bearing (the turn models use: x along (cos, −sin)). */
export const runwayYaw = Math.PI - rad(r.runwayBearing);
const ry = { c: Math.cos(runwayYaw), s: Math.sin(runwayYaw) };

/** A point in the runway's frame (x across, to the north-east; z along, toward Mt. Tam), on the site. */
export function toSite(p: readonly number[]): Vec3 {
  return [p[0] * ry.c + p[2] * ry.s, p[1], -p[0] * ry.s + p[2] * ry.c];
}

/** A site point in the runway's frame. */
export function toRunway(x: number, z: number): [number, number] {
  return [x * ry.c - z * ry.s, x * ry.s + z * ry.c];
}

/** The runway deck's height at `along` m from the axis along its line, or null off its ends. */
export function runwayDeck(along: number): number | null {
  const { start, level, ramp, slope } = r.runway;
  if (along < start - 1e-9 || along > level + ramp + 1e-9) return null;
  return along <= level ? r.deck : r.deck - (along - level) * Math.tan(rad(slope));
}

/** Ground height above the plaza at a point in the site frame. */
export type Ground = (x: number, z: number) => number;

/**
 * A leg's footing plinth on the ground (site frame): a 14 m square round the foot, its top where
 * the leg lands and its bottom below the lowest ground under it, so no corner floats on a slope.
 */
export function heroHQFooting(foot: Vec3, groundAt: Ground) {
  const half = 7;
  let low = foot[1];
  for (let i = -1; i <= 1; i += 0.25) for (let j = -1; j <= 1; j += 0.25) low = Math.min(low, groundAt(foot[0] + i * half, foot[2] + j * half));
  return { x: foot[0], z: foot[2], half, bottom: low - 0.5, top: foot[1] + r.legs.plinth };
}
/** Where the site layout puts each leg's footing: its bearing and distance from the axis. */
export type Placements = readonly { bearing: number; out: number }[];

export interface HQLeg {
  bearing: number;
  /** From the collar out to the knee and down to the top of the footing, in the site frame. */
  path: Vec3[];
  knee: Vec3;
  /** Where the footing stands on the ground. */
  foot: Vec3;
}

/**
 * The eight legs, each landing on the ground `groundAt` gives (height above the plaza at x, z).
 *
 * All eight are the same leg, with the same segment lengths: a fixed hip piece out of the collar,
 * a femur to the knee, and a rigid lower leg (with its slight ankle bend) down to the footing. Each
 * pivots at the hip and bends at the knee to reach its own ground, like a spider on a slope: the
 * higher its footing, the more the knee bends. Worked in each leg's own plane, (out from the axis,
 * up from the collar).
 */
export function heroHQLegs(groundAt: Ground, placements: Placements | null = r.legs.placements): HQLeg[] {
  const L = r.legs;
  type P2 = [number, number];
  const [collarAt, hip, knee0, ankle0] = L.path as unknown as P2[];
  const foot0: P2 = [L.foot, L.plinth - r.collar];
  const d2 = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const femur = d2(knee0, hip),
    lower = d2(foot0, knee0);
  // The ankle, fixed in the lower leg: along it from the knee and off to its side.
  const lowerDir: P2 = [(foot0[0] - knee0[0]) / lower, (foot0[1] - knee0[1]) / lower];
  const ankleAlong = (ankle0[0] - knee0[0]) * lowerDir[0] + (ankle0[1] - knee0[1]) * lowerDir[1];
  const ankleOff = (ankle0[0] - knee0[0]) * -lowerDir[1] + (ankle0[1] - knee0[1]) * lowerDir[0];
  // How far the knee may open and fold.
  const open = rad(150),
    fold = rad(30);
  const kneeAngle = (reach: number) => Math.acos((femur * femur + lower * lower - reach * reach) / (2 * femur * lower));
  const reaches = (reach: number) => {
    const c = (femur * femur + lower * lower - reach * reach) / (2 * femur * lower);
    return c >= -1 && c <= 1 && kneeAngle(reach) <= open && kneeAngle(reach) >= fold;
  };
  return L.bearings.map((nominal, i) => {
    const bearing = placements?.[i]?.bearing ?? nominal;
    const dx = Math.sin(rad(bearing)),
      dz = -Math.cos(rad(bearing));
    const at = ([out, rise]: P2): Vec3 => [dx * out, r.collar + rise, dz * out];
    // The footing: at its nominal distance if the leg reaches the ground there, else the nearest
    // distance (125–170 m out) where it does.
    let out = placements?.[i]?.out ?? L.foot,
      ground = groundAt(dx * out, dz * out);
    const footAt = (o: number): P2 => [o, groundAt(dx * o, dz * o) + L.plinth - r.collar];
    if (!reaches(d2(footAt(out), hip))) {
      for (let step = 1; step <= 45; step++) {
        const tryOut = [out - step, out + step].find((o) => o >= 125 && o <= 170 && reaches(d2(footAt(o), hip)));
        if (tryOut !== undefined) {
          out = tryOut;
          break;
        }
      }
      ground = groundAt(dx * out, dz * out);
    }
    const foot: P2 = footAt(out);
    // The knee: the femur and lower leg's two circles meet above the line from hip to foot.
    const reach = Math.min(femur + lower - 1e-6, Math.max(Math.abs(femur - lower) + 1e-6, d2(foot, hip)));
    const toFoot: P2 = [(foot[0] - hip[0]) / d2(foot, hip), (foot[1] - hip[1]) / d2(foot, hip)];
    const along = (femur * femur - lower * lower + reach * reach) / (2 * reach);
    const off = Math.sqrt(Math.max(0, femur * femur - along * along));
    const knee: P2 = [hip[0] + toFoot[0] * along - toFoot[1] * off, hip[1] + toFoot[1] * along + toFoot[0] * off];
    const down: P2 = [(foot[0] - knee[0]) / lower, (foot[1] - knee[1]) / lower];
    const ankle: P2 = [knee[0] + down[0] * ankleAlong - down[1] * ankleOff, knee[1] + down[1] * ankleAlong + down[0] * ankleOff];
    const path = [collarAt, hip, knee, ankle, foot].map(at);
    return { bearing, path, knee: path[2], foot: [dx * out, ground, dz * out] };
  });
}


/**
 * The elevator's doors at the lobby, on its tube's uphill side (toward the runway's start), facing
 * back toward the front doors; and where you stand to call it, `stand` m out in front (site frame).
 */
export function heroHQLiftDoor(stand = 1.5, faces: 1 | -1 = -1) {
  const { x, z, radius } = r.elevator;
  const [dx, , dz] = toSite([x, 0, z + faces * (radius + 0.1)]);
  const [sx, , sz] = toSite([x, 0, z + faces * (radius + stand)]);
  // The doors face along the runway frame's −z (+z at the launch platform).
  const [fx, , fz] = toSite([0, 0, faces]);
  return { x: dx, z: dz, stand: { x: sx, z: sz }, facing: { x: fx, z: fz } };
}

/**
 * Whether road `e` is the one dead-ending at the forecourt (an end of it at the road's apron),
 * which town traffic keeps off: driving up only to turn round at the doors (`site` the HQ's place).
 */
export function heroHQDriveway(e: { points: readonly { x: number; z: number }[] }, site: { x: number; z: number }) {
  const [ax, az] = r.roadApron.from;
  const near = (p: { x: number; z: number }) => Math.hypot(p.x - site.x - ax, p.z - site.z - az) < 20;
  return near(e.points[0]) || near(e.points[e.points.length - 1]);
}

/** The launch spot's middle and the way the launch flies, on the site (x east, z south). */
/** The Suit Station's pad (site frame, on the lobby floor) and its console's near face. */
export function heroHQSuitStation() {
  const S = r.suitStation;
  return { x: S.x, y: 0, z: S.z, pad: S.pad, console: { z: S.console.z[1], x: [S.x - S.console.width / 2, S.x + S.console.width / 2] as const } };
}

export function heroHQLaunchSpot() {
  const [x, , z] = toSite([r.launchPad.spot[0], 0, r.launchPad.spot[1]]);
  const b = rad(r.launchArc.bearing);
  // A bearing from north, clockwise: east is +x, north −z.
  return { x, y: r.launch, z, heading: { x: Math.sin(b), z: -Math.cos(b) } };
}

// ---- The plan: what you stand on, what stops you and what's overhead, in the site frame. ----

/** An outline: a box in the site's frame or, with `runway`, the runway's; with `disc` also within that radius of the axis; less any `holes` (in the same frame). */
export interface HQOutline {
  x: readonly [number, number];
  z: readonly [number, number];
  runway?: boolean;
  disc?: number;
  holes?: readonly { x: readonly [number, number]; z: readonly [number, number] }[];
}

/**
 * A floor: level, or rising evenly along x or z (of its frame) from `y` at its low-coordinate end
 * to `rise.to` at the other. One with `under` is a slab: its underside is a ceiling over whatever
 * is below. Anything up to `thick` m into it stands on it (a deck's slab); a flight of steps
 * (rising, without `thick`) is solid down to its foot.
 */
export interface HQFloor extends HQOutline {
  name: string;
  y: number;
  rise?: { axis: 'x' | 'z'; to: number };
  under?: number;
  thick?: number;
}

/** Something overhead that isn't a floor: from its underside `under` up to `top` (the lounge's ceiling and the crown's roof). */
export interface HQCeiling extends HQOutline {
  name: string;
  under: number;
  top: number;
}

/** Something solid: an upright box from `y[0]` up to `y[1]`, or with `radius` an upright post, or with `ring` a round wall about the axis. */
export interface HQSolid {
  name: string;
  /** The box's extents in its frame (the site's, or with `runway`, the runway's), or a post's center. */
  x: readonly [number, number];
  z: readonly [number, number];
  y: readonly [number, number];
  runway?: boolean;
  radius?: number;
  /** A round wall from radius `ring[0]` out to `ring[1]` about the axis, open where `gaps` (angles from +x toward +z, radians) say. */
  ring?: readonly [number, number];
  gaps?: readonly (readonly [number, number])[];
  /** Only outside the podium's walls (the shaft's foot below the lobby, where the garage runs under it). */
  outsidePodium?: boolean;
}

const P = r.podium,
  G = r.garage,
  S = r.stair,
  F = r.forecourt.y,
  roofOver = 5;
/** The lobby slab's underside over the garage. */
const slabUnder = G.ceiling;

// Up top, in the runway's frame.
const D = r.deck,
  O = r.observation,
  deckSlab = 2.5,
  deckUnder = D - deckSlab,
  crownUnder = D + r.arch.clear,
  rampEnd = D - r.runway.ramp * Math.tan(rad(r.runway.slope)),
  SS = r.sideStair,
  K = r.core,
  MR = r.missionRoom;
/** A box mirrored across the runway's line: x for the side `sx` (1 north-east, −1 south-west). */
const side = (sx: number, x: readonly [number, number]) => (sx > 0 ? x : ([-x[1], -x[0]] as const));
/** The side stairs' two lanes (outer, then inner) and their landings' and flights' extents along z. */
const lanes = {
  outer: [SS.x[1] - SS.wall - 2, SS.x[1] - SS.wall] as const,
  inner: [SS.x[0] + SS.wall, SS.x[1] - SS.wall - 2] as const,
};
const nearLanding = [SS.z[1] - SS.landing, SS.z[1]] as const,
  farLanding = [SS.z[0], SS.z[0] + SS.landing] as const,
  flight = [SS.z[0] + SS.landing, SS.z[1] - SS.landing] as const;
/** The four flights' heights: the deck, the three landings between and the lounge. */
const stairY = [0, 1, 2, 3, 4].map((k) => D + ((O - D) * k) / 4);

/** One side stair's floors: up the outer lane from the near end, back down the inner lane, and so on. */
function sideStairFloors(sx: number): HQFloor[] {
  const name = sx > 0 ? 'north-east stair' : 'south-west stair';
  const outer = side(sx, lanes.outer),
    inner = side(sx, lanes.inner),
    whole = side(sx, SS.x);
  const f = (x: readonly [number, number], z: readonly [number, number], y: number, to?: number): HQFloor => ({ name, x, z, y, runway: true, ...(to === undefined ? {} : { rise: { axis: 'z' as const, to } }) });
  return [
    f(whole, SS.z, D),
    // Up the outer lane away from the pillar, the far landing, back up the inner lane toward it...
    f(outer, flight, stairY[1], stairY[0]),
    f(whole, farLanding, stairY[1]),
    f(inner, flight, stairY[1], stairY[2]),
    f(whole, nearLanding, stairY[2]),
    f(outer, flight, stairY[3], stairY[2]),
    f(whole, farLanding, stairY[3]),
    f(inner, flight, stairY[3], stairY[4]),
    // ...and out onto the lounge's floor at the inner lane's near end.
    f(inner, nearLanding, O),
  ];
}

const towerHoles = [1, -1].map((sx) => ({ x: side(sx, SS.x), z: SS.z }));

export const heroHQFloors: readonly HQFloor[] = [
  { name: 'forecourt', x: r.forecourt.x, z: r.forecourt.z, y: F },
  { name: 'garage', x: G.x, z: G.z, y: G.floor },
  // The lobby's floor round the stair's opening.
  { name: 'lobby', x: P.x, z: [P.z[0], S.z[0]], y: 0, under: slabUnder },
  { name: 'lobby', x: P.x, z: [S.z[1], P.z[1]], y: 0, under: slabUnder },
  { name: 'lobby', x: [P.x[0], S.x[0]], z: S.z, y: 0, under: slabUnder },
  { name: 'lobby', x: [S.x[1], P.x[1]], z: S.z, y: 0, under: slabUnder },
  { name: 'garage stair', x: S.x, z: S.z, y: G.floor, rise: { axis: 'x', to: 0 } },
  { name: 'terrace', x: r.terrace.x, z: r.terrace.z, y: 0 },
  { name: 'entry steps', x: r.steps.x, z: r.steps.z, y: F, rise: { axis: 'x', to: 0 } },
  // The roof, overhanging the walls the hill buries.
  { name: 'podium roof', x: [P.x[0], P.x[1] + roofOver], z: [P.z[0] - roofOver, P.z[1] + roofOver], y: P.roof, under: P.height },
  // The aircraft level: the runway level through the arch and down its ramp, the F-16 apron and the helipad.
  { name: 'runway', x: [-r.runway.width / 2, r.runway.width / 2], z: [r.runway.start, r.runway.level], y: D, runway: true, under: deckUnder, thick: deckSlab },
  { name: 'runway ramp', x: [-r.runway.width / 2, r.runway.width / 2], z: [r.runway.level, r.runway.level + r.runway.ramp], y: D, rise: { axis: 'z', to: rampEnd }, runway: true, thick: deckSlab },
  { name: 'apron', x: r.apron.x, z: r.apron.z, y: D, runway: true, under: deckUnder, thick: deckSlab },
  { name: 'helipad', x: r.helipad.x, z: r.helipad.z, y: D, runway: true, under: deckUnder, thick: deckSlab },
  ...sideStairFloors(1),
  ...sideStairFloors(-1),
  // The launch platform: the walkway from the elevator and the armored pad.
  { name: 'launch walkway', x: r.launchPad.walkway.x, z: r.launchPad.walkway.z, y: r.launch, runway: true, under: r.launch - 1.2, thick: 1.2 },
  { name: 'launch platform', x: r.launchPad.pad.x, z: r.launchPad.pad.z, y: r.launch, runway: true, under: r.launch - 1.6, thick: 1.6 },
  // The crown's floor: the lounge, the vestibule in the elevator's core and the terrace round it.
  { name: 'lounge', x: [-r.crown.radius, r.crown.radius], z: [-r.crown.radius, r.crown.radius], disc: r.crown.radius, holes: towerHoles, y: O, runway: true, under: crownUnder },
  // The Mission Room's lid: its ceiling underneath, and walkable on top.
  { name: 'mission room roof', x: [-MR.radius - MR.wall, MR.radius + MR.wall], z: [-MR.radius - MR.wall, MR.radius + MR.wall], disc: MR.radius + MR.wall / 2, y: O + MR.height + MR.roof, under: O + MR.height },
];

/** The lounge's ceiling and the crown's roof over it and the terrace, up to the spire's collar. */
export const heroHQCeilings: readonly HQCeiling[] = [
  { name: 'crown roof', x: [-r.crown.radius - 3, r.crown.radius + 3], z: [-r.crown.radius - 3, r.crown.radius + 3], disc: r.crown.radius + 3, under: O + r.crown.ceiling, top: r.roof },
];

/**
 * The elevator's stops, from the bottom up: where its doors open, and which way they face along
 * the runway's line (−1 back toward the lobby's front doors, the deck's vestibule; +1 out onto the
 * launch platform's walkway).
 */
export const heroHQStops: readonly { name: string; y: number; faces: 1 | -1 }[] = [
  { name: 'Grand Lobby', y: 0, faces: -1 },
  { name: 'Launch Platform', y: r.launch, faces: 1 },
  { name: 'Observation Deck', y: O, faces: -1 },
];

/**
 * A ride from height `from` to `to`: how long it takes, s, and the cabin's height `t` s in,
 * speeding up and slowing down evenly at the lift's rate, at its top speed between.
 */
export function liftRide(from: number, to: number) {
  const { speed, accel } = r.lift;
  const d = Math.abs(to - from),
    dir = Math.sign(to - from);
  // Speeding up for `ramp` s, cruising `cruise` s at `peak`, slowing for `ramp` s.
  const ramp = Math.min(speed / accel, Math.sqrt(d / accel));
  const peak = accel * ramp;
  const cruise = (d - accel * ramp * ramp) / Math.max(peak, 1e-9);
  const duration = 2 * ramp + cruise;
  const covered = (t: number) => {
    if (t <= 0) return 0;
    if (t >= duration) return d;
    if (t < ramp) return 0.5 * accel * t * t;
    if (t < ramp + cruise) return 0.5 * accel * ramp * ramp + peak * (t - ramp);
    const left = duration - t;
    return d - 0.5 * accel * left * left;
  };
  return { duration, height: (t: number) => from + dir * covered(t) };
}

/** The angular extents of the lounge's doors onto the terrace (from +x toward +z, radians). */
export function heroHQCrownDoors(): (readonly [number, number])[] {
  const step = (Math.PI * 2) / r.crown.sides;
  return r.crown.doors.map((i) => [i * step, (i + 1) * step] as const);
}

/** Angles from +x toward +z in [0, 2π), as the round walls' gaps take them: an arc split where it crosses 0. */
function arcGaps(a0: number, a1: number): (readonly [number, number])[] {
  const T = Math.PI * 2;
  const lo = ((a0 % T) + T) % T,
    hi = lo + (a1 - a0);
  return hi <= T ? [[lo, hi]] : [[lo, T], [0, hi - T]];
}

/**
 * The Mission Room laid out on the site (specs/57-rescues.md#the-mission-room): its door toward
 * the elevator's doorway (`out` and `in` 1.5 m either side of it), its gaps in the wall, Nova's
 * spot beside the table facing it, the board on the wall across from the door, and whether a site
 * point is inside.
 */
export function heroHQMissionRoom() {
  const m = r.missionRoom;
  const [cx, , cz] = toSite([r.core.x[1], 0, (r.core.door[0] + r.core.door[1]) / 2]);
  const angle = Math.atan2(cz, cx);
  const ux = Math.cos(angle),
    uz = Math.sin(angle);
  const half = m.door / 2 / m.radius;
  const at = (d: number, a = angle) => ({ x: Math.cos(a) * d, z: Math.sin(a) * d });
  const door = { ...at(m.radius), angle, out: at(m.radius + 1.5), in: at(m.radius - 1.5), gaps: arcGaps(angle - half, angle + half), shut: arcGaps(angle + half, angle - half + Math.PI * 2), toCore: Math.hypot(cx - ux * m.radius, cz - uz * m.radius) };
  // Nova a quarter turn round from the door, facing the table; the board straight across from the door.
  const nova = { ...at(m.nova, angle + Math.PI / 2), yaw: 0 };
  nova.yaw = Math.atan2(nova.x, nova.z);
  // The board is flat and the wall curved: its face stands far enough in that its corners clear the wall.
  const width = 5.6,
    inner = m.radius - m.wall / 2;
  const face = Math.sqrt(inner ** 2 - (width / 2 + 0.2) ** 2) - 0.05;
  const board = { ...at(face, angle + Math.PI), angle: angle + Math.PI, face, width };
  // The trophy wall a quarter turn the other way from the door, across the table from Nova (specs/57-rescues.md#rewards).
  const trophyWidth = 4.4;
  const trophyFace = Math.sqrt(inner ** 2 - (trophyWidth / 2 + 0.2) ** 2) - 0.05;
  const trophies = { ...at(trophyFace, angle - Math.PI / 2), angle: angle - Math.PI / 2, face: trophyFace, width: trophyWidth };
  return { radius: m.radius, height: m.height, table: m.table, door, nova, board, trophies, inside: (x: number, z: number) => Math.hypot(x, z) < m.radius - m.wall / 2 };
}

/** Push-out from the Mission Room's shut door, or null (specs/57-rescues.md#the-mission-room). */
export function heroHQMissionDoor(x: number, z: number, radius: number, y0: number, y1: number): Contact | null {
  const m = r.missionRoom;
  if (y1 <= r.observation || y0 >= r.observation + m.height) return null;
  return ringContact(x, z, radius, [m.radius - m.wall / 2, m.radius + m.wall / 2], heroHQMissionRoom().door.shut);
}

/** Where the aircraft stand on the site: F-16s in their apron bays, Apaches on their circles, with yaws for a model whose nose is −z. */
export function heroHQAircraft() {
  const place = (x: number, z: number, noseX: number, noseZ: number) => {
    const [px, , pz] = toSite([x, 0, z]);
    const [nx, , nz] = toSite([noseX, 0, noseZ]);
    // Model front (−z) turned by yaw points along (−sin yaw, −cos yaw).
    return { x: px, y: D, z: pz, yaw: Math.atan2(-nx, -nz) };
  };
  return {
    f16: [place(-49, -56, 1, 0), place(-49, -32, 1, 0)],
    apache: r.helipad.pads.map(([x, z]) => place(x, z, 0, 1)),
  };
}

/**
 * The garage's two rows of bays: along its north wall east of the stair, and along its south wall
 * from clear of the door; each from `x` east, `count` bays, backing onto the wall at `back`.
 */
const garageRows = [
  { x: S.x[1], count: Math.floor((G.turnaround.x[0] - S.x[1]) / G.bay.width), back: G.z[0] + 0.5, front: G.z[0] + G.bay.depth },
  { x: -48.6, count: Math.floor((G.turnaround.x[0] + 48.6) / G.bay.width), back: G.z[1] - 0.5, front: G.z[1] - G.bay.depth },
];

/** The garage's marked bays: each one's center and the way a car parked nose-in faces (site frame). */
export function heroHQBays(): { x: number; z: number; noseZ: number }[] {
  return garageRows.flatMap((row) =>
    Array.from({ length: row.count }, (_, k) => ({ x: row.x + (k + 0.5) * G.bay.width, z: row.back < row.front ? G.z[0] + G.bay.depth / 2 : G.z[1] - G.bay.depth / 2, noseZ: Math.sign(row.back - row.front) })),
  );
}

/** Stack horizontal layers so a vehicle caught in a riser is pushed
 * out of the flight. Vertical blocks can push it into the next step. */
function stepBlocks(name: string, x: readonly [number, number], z: readonly [number, number]): HQSolid[] {
  const rise = (0 - F) / (x[1] - x[0]);
  return Array.from({ length: Math.round(x[1] - x[0]) - 1 }, (_, k) => ({
    name, x: [x[0] + k + 1, x[1]] as const, z, y: [F + rise * k, F + rise * (k + 1)] as const,
  }));
}

const wall = (name: string, x: readonly [number, number], z: readonly [number, number], y: readonly [number, number] = [F, P.roof]): HQSolid => ({ name, x, z, y });
const post = (name: string, x: number, z: number, radius: number, y: readonly [number, number]): HQSolid => ({ name, x: [x, x], z: [z, z], y, radius });
const W = P.wall,
  rail = 1.1;

export const heroHQSolids: readonly HQSolid[] = [
  // The podium's walls, with the lobby's doors onto the terrace and the garage's door in the west wall.
  wall('west wall', [P.x[0], P.x[0] + W], [P.z[0], P.door.z[0]]),
  wall('over the lobby doors', [P.x[0], P.x[0] + W], P.door.z, [P.door.height, P.roof]),
  wall('west wall', [P.x[0], P.x[0] + W], [P.door.z[1], G.door.z[0]]),
  wall('over the garage door', [P.x[0], P.x[0] + W], G.door.z, [slabUnder, P.roof]),
  wall('west wall', [P.x[0], P.x[0] + W], [G.door.z[1], P.z[1]]),
  wall('north wall', P.x, [P.z[0], P.z[0] + W]),
  wall('east wall', [P.x[1] - W, P.x[1]], P.z),
  wall('south wall', P.x, [P.z[1] - W, P.z[1]]),
  // Below the lobby's north half, all foundation; the garage's north wall is its face.
  wall('foundation', [P.x[0], P.x[1]], [P.z[0], G.z[0]], [F - 6, slabUnder]),
  // The stair: a wall up its open side to the lobby's railing, railings round the opening, a bollard at its foot.
  wall('stair wall', S.x, [S.z[1], S.z[1] + 0.3], [F, rail]),
  wall('stair railing', S.x, [S.z[0] - 0.3, S.z[0]], [0, rail]),
  wall('stair railing', [S.x[0] - 0.3, S.x[0]], S.z, [0, rail]),
  post('stair bollard', S.x[0] - 1, (S.z[0] + S.z[1]) / 2, 0.25, [F, F + 1]),
  // Garage columns on the lines between bays, at their backs: clear of the aisle and the turnaround.
  ...garageRows.flatMap((row) => [4, 8, 12, 16].filter((k) => k < row.count).map((k) => post('garage column', row.x + k * G.bay.width, row.back, 0.4, [F, slabUnder]))),
  // Under both flights, a solid step a meter long every meter, its top level with the flight where it
  // starts: you walk up over them, but a car meets them as a wall instead of riding up the slope.
  ...stepBlocks('stair step', S.x, S.z),
  ...stepBlocks('entry step', r.steps.x, r.steps.z),
  // The terrace on its stone base, with a glass parapet, and the steps' cheeks and bollards.
  wall('terrace base', r.terrace.x, r.terrace.z, [F, -0.4]),
  wall('terrace parapet', r.terrace.x, [r.terrace.z[0], r.terrace.z[0] + 0.25], [0, rail]),
  wall('terrace parapet', r.terrace.x, [r.terrace.z[1] - 0.25, r.terrace.z[1]], [0, rail]),
  wall('terrace parapet', [r.terrace.x[0], r.terrace.x[0] + 0.25], [r.terrace.z[0], r.steps.z[0]], [0, rail]),
  wall('terrace parapet', [r.terrace.x[0], r.terrace.x[0] + 0.25], [r.steps.z[1], r.terrace.z[1]], [0, rail]),
  wall('step cheek', r.steps.x, [r.steps.z[0] - 0.3, r.steps.z[0]], [F, rail]),
  wall('step cheek', r.steps.x, [r.steps.z[1], r.steps.z[1] + 0.3], [F, rail]),
  ...[0, 1, 2, 3, 4, 5].map((k) => post('step bollard', r.steps.x[0] - 0.6, r.steps.z[0] + k * 2, 0.25, [F, F + 1])),
  // The shaft: from the lobby up to the decks (the arch's notch hides under the runway), and below
  // the lobby only outside the podium.
  { name: 'shaft', x: [-r.shaft.across, r.shaft.across], z: [-r.shaft.along[0], r.shaft.along[0]], y: [0, deckUnder], runway: true },
  { name: 'shaft foot', x: [-r.shaft.across, r.shaft.across], z: [-r.shaft.along[0], r.shaft.along[0]], y: [F - 60, 0], runway: true, outsidePodium: true },
  // The elevator's tube, up into its core in the lounge, and in the lobby the Mt. Tam model's
  // plinth and the hero cases.
  { ...post('elevator', 0, 0, r.elevator.radius, [0, O + K.height]), x: [r.elevator.x, r.elevator.x], z: [r.elevator.z, r.elevator.z], runway: true },
  post('Mt. Tam model', -38, 5, 3.6, [0, 1]),
  wall('hero cases', [-49, -23], [P.z[0] + W, P.z[0] + W + 2], [0, 3.6]),
  wall('suit console', [r.suitStation.x - r.suitStation.console.width / 2, r.suitStation.x + r.suitStation.console.width / 2], r.suitStation.console.z, [0, r.suitStation.console.height]),
  ...upTop(),
];

/** The solids up top, in the runway's frame: the arch's pillars, curbs and parapets, the side stairs' towers, the core, and the crown's glass. */
function upTop(): HQSolid[] {
  const box = (name: string, x: readonly [number, number], z: readonly [number, number], y: readonly [number, number]): HQSolid => ({ name, x, z, y, runway: true });
  const w = r.runway.width / 2,
    { start, level, ramp } = r.runway,
    half = r.arch.width / 2,
    along = r.shaft.along[1],
    curb = 0.3,
    para = r.crown.parapet,
    t = 0.3;
  const out: HQSolid[] = [];
  for (const sx of [1, -1]) {
    // The pillars over the decks, up to the crown's slab.
    out.push(box('pillar', side(sx, [half, r.shaft.across]), [-along, along], [deckUnder, crownUnder]));
    // The runway's curbs along its edges, open on the south-west where the apron joins it; down
    // the ramp, a step of curb every 10 m.
    out.push(box('runway curb', side(sx, [w - curb, w]), [sx > 0 ? start : r.apron.z[1], level], [D, D + 0.5]));
    for (let z = level; z < level + ramp - 1e-6; z += 10) out.push(box('runway curb', side(sx, [w - curb, w]), [z, z + 10], [runwayDeck(z + 10)!, runwayDeck(z)! + 0.5]));
    // The side stair's tower: its walls, the divider between its lanes, and the doors at its top
    // (onto the lounge, from the inner lane) and its foot (out of the outer lane's near end).
    const x0 = side(sx, [SS.x[0], SS.x[0] + SS.wall]),
      x1 = side(sx, [SS.x[1] - SS.wall, SS.x[1]]);
    const top = O + 3;
    out.push(box('stair tower', x0, SS.z, [D, top]));
    out.push(box('stair tower', x1, [SS.z[0], nearLanding[0]], [D, top]));
    out.push(box('stair tower', x1, nearLanding, [D + 3, top]));
    out.push(box('stair tower', side(sx, SS.x), [SS.z[0], SS.z[0] + SS.wall], [D, top]));
    out.push(box('stair tower', side(sx, SS.x), [SS.z[1] - SS.wall, SS.z[1]], [D, O]));
    out.push(box('stair tower', side(sx, [lanes.outer[0], SS.x[1]]), [SS.z[1] - SS.wall, SS.z[1]], [O, top]));
    out.push(box('stair divider', side(sx, [lanes.outer[0] - 0.1, lanes.outer[0] + 0.1]), flight, [D, top]));
    // The lounge's railing across the outer lane's top, beside the way in.
    out.push(box('stair railing', side(sx, [lanes.outer[0] - 0.1, lanes.outer[0] + 0.1]), nearLanding, [O, O + 1.1]));
  }
  // Across the runway's start, and the parapets round the apron's and the helipad's open edges.
  const { apron, helipad } = r;
  out.push(box('runway parapet', [-w, w], [start - t, start], [D, D + para]));
  out.push(box('apron parapet', apron.x, [apron.z[0] - t, apron.z[0]], [D, D + para]));
  out.push(box('apron parapet', [apron.x[0] - t, apron.x[0]], apron.z, [D, D + para]));
  out.push(box('apron parapet', [apron.x[0], -r.shaft.across], [apron.z[1], apron.z[1] + t], [D, D + para]));
  out.push(box('apron parapet', [-half, apron.x[1]], [apron.z[1], apron.z[1] + t], [D, D + para]));
  out.push(box('helipad parapet', [helipad.x[1], helipad.x[1] + t], helipad.z, [D, D + para]));
  out.push(box('helipad parapet', helipad.x, [helipad.z[0] - t, helipad.z[0]], [D, D + para]));
  out.push(box('helipad parapet', helipad.x, [helipad.z[1], helipad.z[1] + t], [D, D + para]));
  out.push(box('helipad parapet', [helipad.x[0], helipad.x[0] + t], helipad.z, [D, D + para]));
  // The launch platform's walkway railing, the pad's low rim all round but where the walkway
  // joins it, and the button's pillar.
  const LP = r.launchPad,
    L = r.launch;
  out.push(box('walkway railing', [LP.walkway.x[0] - t, LP.walkway.x[0]], [LP.walkway.z[0], LP.pad.z[0]], [L, L + 1.1]));
  out.push(box('launch rim', [LP.pad.x[0], LP.pad.x[0] + t], LP.pad.z, [L, L + LP.rim]));
  out.push(box('launch rim', [LP.pad.x[1] - t, LP.pad.x[1]], LP.pad.z, [L, L + LP.rim]));
  out.push(box('launch rim', LP.pad.x, [LP.pad.z[1] - t, LP.pad.z[1]], [L, L + LP.rim]));
  out.push(box('launch rim', [LP.pad.x[0], LP.walkway.x[0]], [LP.pad.z[0], LP.pad.z[0] + t], [L, L + LP.rim]));
  out.push(box('launch rim', [LP.walkway.x[1], LP.pad.x[1]], [LP.pad.z[0], LP.pad.z[0] + t], [L, L + LP.rim]));
  out.push({ ...post('launch button', 0, 0, 0.3, [L, L + 1.2]), x: [LP.button[0], LP.button[0]], z: [LP.button[1], LP.button[1]], runway: true });
  // The elevator's core round the vestibule, with its doorway into the lounge.
  const kt: readonly [number, number] = [O, O + K.height];
  out.push(box('core', [K.x[0], K.x[0] + t], K.z, kt));
  out.push(box('core', [K.x[1] - t, K.x[1]], [K.z[0], K.door[0]], kt));
  out.push(box('core', [K.x[1] - t, K.x[1]], [K.door[1], K.z[1]], kt));
  out.push(box('core', K.x, [K.z[0], K.z[0] + t], kt));
  out.push(box('core', K.x, [K.z[1] - t, K.z[1]], kt));
  // The lounge's glass, open at its doors; the terrace's parapet; the crown's roof and the spire.
  const ring = (name: string, rr: readonly [number, number], y: readonly [number, number], gaps?: (readonly [number, number])[]): HQSolid => ({ name, x: [0, 0], z: [0, 0], y, ring: rr, gaps });
  out.push(ring('lounge glass', [r.crown.glass - 0.15, r.crown.glass + 0.15], [O, O + r.crown.ceiling], heroHQCrownDoors()));
  out.push(ring('terrace parapet', [r.crown.radius - 0.45, r.crown.radius - 0.15], [O, O + para]));
  out.push(ring('crown roof', [r.crown.glass, r.crown.radius + 3], [O + r.crown.ceiling, r.roof]));
  out.push(post('spire', 0, 0, 6, [r.roof, r.height]));
  // The Mission Room's wall, open at its door (shut for a Human: heroHQMissionDoor), and its map table.
  const room = heroHQMissionRoom();
  out.push(ring('mission room wall', [MR.radius - MR.wall / 2, MR.radius + MR.wall / 2], [O, O + MR.height + MR.roof], room.door.gaps));
  out.push(post('mission table', 0, 0, MR.table.radius, [O, O + MR.table.height]));
  return out;
}

/** Whether site (x, z) is within an outline. */
function inOutline(o: HQOutline, x: number, z: number): boolean {
  const [u, v] = o.runway ? toRunway(x, z) : [x, z];
  if (u < o.x[0] || u > o.x[1] || v < o.z[0] || v > o.z[1]) return false;
  if (o.disc !== undefined && Math.hypot(x, z) > o.disc) return false;
  return !o.holes?.some((h) => u > h.x[0] && u < h.x[1] && v > h.z[0] && v < h.z[1]);
}

/** A floor's height at site (x, z), or null off it. */
export function floorHeight(f: HQFloor, x: number, z: number): number | null {
  if (!inOutline(f, x, z)) return null;
  if (!f.rise) return f.y;
  const [u, v] = f.runway ? toRunway(x, z) : [x, z];
  const [a0, a1] = f.rise.axis === 'x' ? f.x : f.z;
  const t = ((f.rise.axis === 'x' ? u : v) - a0) / (a1 - a0);
  return f.y + (f.rise.to - f.y) * t;
}

/** Whether a site point is inside the podium's walls. */
export const inPodium = (x: number, z: number) => x > P.x[0] && x < P.x[1] && z > P.z[0] && z < P.z[1];

/**
 * Asking from this high (above the plaza) means "the surface", as the game asks to place things:
 * the decks and the crown, high in the air, don't count, only what's on the ground.
 */
export const heroHQSky = 4000;
/** Floors higher than this are up the tower, in the air over the site. */
const aloft = 100;

/**
 * The highest floor at (x, z) no higher than `fromY` + 0.5 (site frame, above the plaza), with its
 * slope, or null.
 */
export function heroHQFloor(x: number, z: number, fromY: number): { y: number; floor: HQFloor } | null {
  let best: { y: number; floor: HQFloor } | null = null;
  for (const f of heroHQFloors) {
    if (fromY >= heroHQSky && f.y > aloft) continue;
    const y = floorHeight(f, x, z);
    if (y === null) continue;
    // A flight of steps is solid down to its foot, as the ground is: anything sunk into it from
    // above its foot stands on it, not only what's within half a meter of its top (a car's wheel
    // that dips deeper would find nothing under it, and its body would be flung up the slope).
    // A deck is solid through its slab.
    const reach = fromY + 0.5;
    const under = f.thick !== undefined ? reach >= y - f.thick : f.rise ? reach >= Math.min(f.y, f.rise.to) : y <= reach;
    if (under && (!best || y > best.y)) best = { y, floor: f };
  }
  return best;
}

/** Everything with an underside: the slabs' and the crown's roof. */
const overheads: readonly (HQOutline & { under: number; top: number })[] = [
  ...heroHQFloors.filter((f) => f.under !== undefined).map((f) => ({ ...f, under: f.under!, top: f.y })),
  ...heroHQCeilings,
];

/**
 * The lowest underside over site (x, z) at or above `fromY` (above the plaza), with no floor
 * between: what stops someone jumping or flying up from there. Infinity if nothing's overhead.
 */
export function heroHQCeiling(x: number, z: number, fromY: number): number {
  let low = Infinity;
  for (const o of overheads) if (o.under >= fromY - 1e-6 && o.under < low && inOutline(o, x, z)) low = o.under;
  return low;
}

type Contact = { nx: number; nz: number; depth: number };

/** Push-out for an upright cylinder at (x, z) against one box in its own frame (u, v), or null. */
function boxContact(u: number, v: number, radius: number, bx: readonly [number, number], bz: readonly [number, number]): Contact | null {
  const cu = Math.max(bx[0], Math.min(bx[1], u)),
    cv = Math.max(bz[0], Math.min(bz[1], v));
  const du = u - cu,
    dv = v - cv;
  const d = Math.hypot(du, dv);
  if (d > 1e-9) return d >= radius ? null : { nx: du / d, nz: dv / d, depth: radius - d };
  // Inside: out through the nearest side.
  const sides = [bx[1] - u, u - bx[0], bz[1] - v, v - bz[0]];
  const i = sides.indexOf(Math.min(...sides));
  return { nx: [1, -1, 0, 0][i], nz: [0, 0, 1, -1][i], depth: sides[i] + radius };
}

/**
 * Push-out for an upright cylinder at site (x, z), `radius` round, spanning heights `y0`–`y1`
 * above the plaza, against the tower's solids; or null when clear. Inside a slab's outline,
 * reaching into the slab is blocked too, with no push (a zero-depth contact): the camera comes in
 * under a ceiling rather than through it.
 */
export function heroHQSolid(x: number, z: number, radius: number, y0: number, y1: number): Contact | null {
  let best: Contact | null = null;
  for (const s of heroHQSolids) {
    if (y1 <= s.y[0] || y0 >= s.y[1]) continue;
    if (s.outsidePodium && inPodium(x, z)) continue;
    let c: Contact | null;
    if (s.ring) c = ringContact(x, z, radius, s.ring, s.gaps);
    else if (s.radius !== undefined) {
      const [cx, , cz] = s.runway ? toSite([s.x[0], 0, s.z[0]]) : [s.x[0], 0, s.z[0]];
      const dx = x - cx,
        dz = z - cz,
        d = Math.hypot(dx, dz);
      c = d >= radius + s.radius ? null : d > 1e-9 ? { nx: dx / d, nz: dz / d, depth: radius + s.radius - d } : { nx: 1, nz: 0, depth: radius + s.radius };
    } else if (s.runway) {
      const [u, v] = toRunway(x, z);
      c = boxContact(u, v, radius, s.x, s.z);
      if (c) {
        // Back to the site: the runway frame's x axis runs along (cos, −sin) of its turn, z along (sin, cos).
        const [nx, , nz] = toSite([c.nx, 0, c.nz]);
        c = { nx, nz, depth: c.depth };
      }
    } else c = boxContact(x, z, radius, s.x, s.z);
    if (c && (!best || c.depth > best.depth)) best = c;
  }
  if (best) return best;
  for (const o of overheads) {
    if (y1 <= o.under || y0 >= o.top) continue;
    if (inOutline(o, x, z)) return { nx: 0, nz: 0, depth: 0 };
  }
  return null;
}

/** Push-out for an upright cylinder against a round wall about the axis from `ring[0]` to `ring[1]`, open across `gaps`; or null. */
function ringContact(x: number, z: number, radius: number, ring: readonly [number, number], gaps?: readonly (readonly [number, number])[]): Contact | null {
  const d = Math.hypot(x, z);
  if (d + radius <= ring[0] || d - radius >= ring[1] || d < 1e-9) return null;
  if (gaps) {
    let a = Math.atan2(z, x);
    if (a < 0) a += Math.PI * 2;
    // Through a gap, clear unless the cylinder reaches past its edges onto the wall.
    const slack = Math.asin(Math.min(1, radius / d));
    if (gaps.some(([a0, a1]) => a >= a0 + slack && a <= a1 - slack)) return null;
  }
  const nx = x / d,
    nz = z / d;
  // Out the nearer face: inward from inside the wall's middle, outward from beyond it.
  const mid = (ring[0] + ring[1]) / 2;
  return d < mid ? { nx: -nx, nz: -nz, depth: d + radius - ring[0] } : { nx, nz, depth: ring[1] + radius - d };
}
