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
  helipad: { x: [24, 64] as const, z: [-30, 30] as const },
  /** Where the elevator's tube runs up, in the runway's frame. */
  elevator: { x: -26.5, z: 0, radius: 2.5 },
  /** The crown: its floor slab's radius, and the lounge's glass. */
  crown: { radius: 44, glass: 37 },
  /**
   * The lobby podium, in the site frame (x east, z south), its edges on the terrain's 5 m grid:
   * the lobby inside at the plaza's height, its ceiling `height` up and the roof slab's top at
   * `roof`. The walls are `wall` thick, inside the outline. The lobby's doors are in the west wall.
   */
  podium: { x: [-55, 20] as const, z: [-27, 18] as const, height: 10, roof: 11.4, wall: 1, door: { z: [-22, -18] as const, height: 4 } },
  /** The paved forecourt at the paved road's end, level with it: 4.4 m under the plaza. */
  forecourt: { x: [-80, -55] as const, z: [-27, 18] as const, y: -4.4 },
  /** The entry terrace before the lobby's doors, at the plaza's height, and the steps up to it from the forecourt (rising east). */
  terrace: { x: [-66, -55] as const, z: [-27, -13] as const },
  steps: { x: [-74, -66] as const, z: [-25, -15] as const },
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
export function heroHQLiftDoor(stand = 1.5) {
  const { x, z, radius } = r.elevator;
  const [dx, , dz] = toSite([x, 0, z - radius - 0.1]);
  const [sx, , sz] = toSite([x, 0, z - radius - stand]);
  // The doors face along the runway frame's −z.
  const [fx, , fz] = toSite([0, 0, -1]);
  return { x: dx, z: dz, stand: { x: sx, z: sz }, facing: { x: fx, z: fz } };
}

// ---- The plan: what you stand on, what stops you and what's overhead, in the site frame. ----

/**
 * A floor: level, or rising evenly along x or z from `y` at its low end to `rise.to` at its high
 * end. One with `under` is a slab: its underside is a ceiling over whatever is below.
 */
export interface HQFloor {
  name: string;
  x: readonly [number, number];
  z: readonly [number, number];
  y: number;
  rise?: { axis: 'x' | 'z'; to: number };
  under?: number;
}

/** Something solid: an upright box from `y[0]` up to `y[1]`, or with `radius` an upright post. */
export interface HQSolid {
  name: string;
  /** The box's extents in its frame (the site's, or with `runway`, the runway's), or a post's center. */
  x: readonly [number, number];
  z: readonly [number, number];
  y: readonly [number, number];
  runway?: boolean;
  radius?: number;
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
];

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

/** Solid steps under a flight rising along x from the forecourt's level to the plaza's, one a meter. */
function stepBlocks(name: string, x: readonly [number, number], z: readonly [number, number]): HQSolid[] {
  const rise = (0 - F) / (x[1] - x[0]);
  return Array.from({ length: Math.round(x[1] - x[0]) - 1 }, (_, k) => ({ name, x: [x[0] + k + 1, x[0] + k + 2] as const, z, y: [F, F + rise * (k + 1)] as const }));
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
  // The shaft: from the lobby up to the split, and below it only outside the podium.
  { name: 'shaft', x: [-r.shaft.across, r.shaft.across], z: [-r.shaft.along[0], r.shaft.along[0]], y: [0, r.split], runway: true },
  { name: 'shaft foot', x: [-r.shaft.across, r.shaft.across], z: [-r.shaft.along[0], r.shaft.along[0]], y: [F - 60, 0], runway: true, outsidePodium: true },
  // The elevator's tube, and in the lobby the Mt. Tam model's plinth and the hero cases.
  { ...post('elevator', 0, 0, r.elevator.radius, [0, r.observation]), x: [r.elevator.x, r.elevator.x], z: [r.elevator.z, r.elevator.z], runway: true },
  post('Mt. Tam model', -38, 5, 3.6, [0, 1]),
  wall('hero cases', [-49, -23], [P.z[0] + W, P.z[0] + W + 2], [0, 3.6]),
];

/** A floor's height at (x, z), or null off it. */
export function floorHeight(f: HQFloor, x: number, z: number): number | null {
  if (x < f.x[0] || x > f.x[1] || z < f.z[0] || z > f.z[1]) return null;
  if (!f.rise) return f.y;
  const [a0, a1] = f.rise.axis === 'x' ? f.x : f.z;
  const t = ((f.rise.axis === 'x' ? x : z) - a0) / (a1 - a0);
  return f.y + (f.rise.to - f.y) * t;
}

/** Whether a site point is inside the podium's walls. */
export const inPodium = (x: number, z: number) => x > P.x[0] && x < P.x[1] && z > P.z[0] && z < P.z[1];

/**
 * The highest floor at (x, z) no higher than `fromY` + 0.5 (site frame, above the plaza), with its
 * slope, or null.
 */
export function heroHQFloor(x: number, z: number, fromY: number): { y: number; floor: HQFloor } | null {
  let best: { y: number; floor: HQFloor } | null = null;
  for (const f of heroHQFloors) {
    const y = floorHeight(f, x, z);
    if (y === null) continue;
    // A flight of steps is solid down to its foot, as the ground is: anything sunk into it from
    // above its foot stands on it, not only what's within half a meter of its top (a car's wheel
    // that dips deeper would find nothing under it, and its body would be flung up the slope).
    const under = f.rise ? fromY + 0.5 >= Math.min(f.y, f.rise.to) : y <= fromY + 0.5;
    if (under && (!best || y > best.y)) best = { y, floor: f };
  }
  return best;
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
    if (s.radius !== undefined) {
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
  for (const f of heroHQFloors) {
    if (f.under === undefined || y1 <= f.under || y0 >= f.y) continue;
    if (x >= f.x[0] && x <= f.x[1] && z >= f.z[0] && z <= f.z[1]) return { nx: 0, nz: 0, depth: 0 };
  }
  return null;
}
