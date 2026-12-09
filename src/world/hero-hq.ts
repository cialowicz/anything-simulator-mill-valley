// Hero Headquarters (specs/53-hero-headquarters.md): a 533.4 m tower on the knoll at the end of
// the paved Meadow Club Road. The model is built in its own site frame: x east, z south, y above
// the entry plaza, with the tower's axis at the origin. The upper works (shaft, arch, runway,
// apron, helipad, launch platform) are laid out in the runway's frame and turned onto the site:
// there +z runs along the runway toward Mt. Tam (its bearing) and +x across it to the north-east.
import { MeshData, orientToward, turn, type Vec3 } from './lowpoly';
import { heroHQBays, heroHQCrownDoors, heroHQLegs, heroHQLiftDoor, heroHQRules, heroHQSolids, runwayDeck, runwayYaw, toRunway, toSite, type Ground, type Placements } from './hero-hq-site';

export { heroHQAircraft, heroHQLegs, heroHQRules, runwayDeck, toSite, type HQLeg, type Placements } from './hero-hq-site';

const r = heroHQRules;
const rad = (deg: number) => (deg * Math.PI) / 180;
/**
 * Where the builders put see-through panes (lounge, lobby front, parapets, stair towers, the
 * elevator's back): drawn with a transparent material, apart from the opaque model.
 */
let panes = new MeshData();
const [runwayPoint, runwayNormal] = turn('y', runwayYaw);
/** A site-frame vector in the runway's frame. */
const toRunwayVec = (p: Vec3): Vec3 => {
  const [u, v] = toRunway(p[0], p[2]);
  return [u, p[1], v];
};


// Colors.
const stone = 0xe6dccb,
  stoneShade = 0xcfc4b0,
  glassBlue = 0x3f7cb8,
  glassPale = 0x9cc4da,
  silver = 0xd3d6da,
  concrete = 0x9d9990,
  asphalt = 0x5a5d62,
  white = 0xf1f1ec,
  yellow = 0xe2b02a,
  armor = 0x474d56,
  edgeLight = 0xe4f7ff,
  bronze = 0x9a7446,
  warm = 0xffdfa6,
  wood = 0xd6a06a,
  floorGray = 0xbab5ad,
  plaza = 0xd8d0c0,
  leather = 0x9a5a36;

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => add(a, scale(sub(b, a), t));
const norm = (a: Vec3): Vec3 => scale(a, 1 / (Math.hypot(...a) || 1));
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mid = (pts: Vec3[]) => scale(pts.reduce(add, [0, 0, 0] as Vec3), 1 / pts.length);

/**
 * A closed six-faced block from its top four corners and the bottom four under them (any
 * order round, the same for both), every face turned outward. For slabs, wedges and pillars.
 */
function block(m: MeshData, top: Vec3[], bottom: Vec3[], color: number) {
  const c = mid([...top, ...bottom]);
  const face = (pts: Vec3[]) => {
    const f = mid(pts);
    m.polygon(orientToward(pts, add(f, sub(f, c))), color);
  };
  face(top);
  face(bottom);
  for (let i = 0; i < 4; i++) face([top[i], top[(i + 1) % 4], bottom[(i + 1) % 4], bottom[i]]);
}

/** A level slab from x0…x1, z0…z1 with its top at `y`, `t` thick. */
function slab(m: MeshData, x: readonly [number, number], z: readonly [number, number], y: number, t: number, color: number) {
  const ring = (h: number): Vec3[] => [
    [x[0], h, z[0]],
    [x[1], h, z[0]],
    [x[1], h, z[1]],
    [x[0], h, z[1]],
  ];
  block(m, ring(y), ring(y - t), color);
}

/** A straight member from `a` to `b`: a square beam, or a three-sided one (`sides` 3) for lattice. */
function beam(m: MeshData, a: Vec3, b: Vec3, width: number, color: number, sides = 4) {
  m.cylinder(a, b, width * (sides === 4 ? 0.7071 : 0.6), width * (sides === 4 ? 0.7071 : 0.6), sides, color);
}

/** A thin wall seen from both sides: an open ring of `sides` panels from y0 to y1 at radius `radius`. */
function ringWall(m: MeshData, radius: number, y0: number, y1: number, sides: number, color: number) {
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2,
      a1 = ((i + 1) / sides) * Math.PI * 2;
    const p = (a: number, y: number): Vec3 => [Math.cos(a) * radius, y, Math.sin(a) * radius];
    const quad = [p(a0, y0), p(a1, y0), p(a1, y1), p(a0, y1)];
    m.polygon(quad, color);
    m.polygon(quad.slice().reverse(), color);
  }
}

/** A flat paint mark lying on a surface at height `y` (a few mm proud, on a higher depth layer). */
function mark(m: MeshData, pts: Vec3[], color: number) {
  m.polygon(orientToward(pts, add(mid(pts), [0, 10, 0])), color, 3);
}

/** The shaft's cross-section at height `y` in the runway's frame, wound as `loft` takes it going up; `grow` scales it. */
function shaftRing(y: number, grow = 1): Vec3[] {
  const { across, along, chamfer } = r.shaft;
  const t = Math.min(1, Math.max(0, y / r.split));
  const a = across + 0.5 * (grow - 1),
    b = (along[0] + (along[1] - along[0]) * t) * grow,
    c = chamfer;
  return [
    [a - c, y, b],
    [-(a - c), y, b],
    [-a, y, b - c],
    [-a, y, -(b - c)],
    [-(a - c), y, -b],
    [a - c, y, -b],
    [a, y, -(b - c)],
    [a, y, b - c],
  ];
}

/** The shaft's half-depth along the runway at height `y`. */
const shaftAlong = (y: number) => r.shaft.along[0] + (r.shaft.along[1] - r.shaft.along[0]) * Math.min(1, Math.max(0, y / r.split));

/** The upper works in the runway's frame: shaft, collar, pillars, decks, braces, platform. */
function upperWorks(m: MeshData) {
  const { across } = r.shaft;
  // Rings wound for `loft` (counter-clockwise looking from the first ring to the last: upward).
  const up = (ring: Vec3[]) => ring;

  // A flared stone skirt at the foot, then the blue glass shaft up to the split.
  m.loft([up(shaftRing(-0.5, 1.45)), up(shaftRing(16, 1.0))], stoneShade, false);
  m.loft([up(shaftRing(-0.5)), up(shaftRing(r.split))], glassBlue);

  // Stone edges down the shaft's narrow ends, and on its broad faces a zigzag of angled braces.
  for (const sx of [-1, 1]) {
    const y0 = 0,
      y1 = r.split;
    const half = (y: number) => shaftAlong(y) - r.shaft.chamfer * 0.5;
    block(
      m,
      [
        [sx * (across + 0.6), y1, half(y1)],
        [sx * (across + 0.6), y1, -half(y1)],
        [sx * (across - 3), y1, -half(y1)],
        [sx * (across - 3), y1, half(y1)],
      ],
      [
        [sx * (across + 0.6), y0, half(y0)],
        [sx * (across + 0.6), y0, -half(y0)],
        [sx * (across - 3), y0, -half(y0)],
        [sx * (across - 3), y0, half(y0)],
      ],
      stone,
    );
  }
  for (const sz of [-1, 1]) {
    const step = 50;
    for (let k = 0, y = 12; y + step <= r.split + 1; k++, y += step) {
      const x0 = k % 2 ? 19 : -19;
      const a: Vec3 = [x0, y, sz * (shaftAlong(y) + 0.6)],
        b: Vec3 = [-x0, y + step, sz * (shaftAlong(y + step) + 0.6)];
      beam(m, a, b, 6, stone);
    }
  }

  // The collar: a faceted silver ring, a third of the way up.
  const ellipse = (rx: number, rz: number, y: number): Vec3[] =>
    Array.from({ length: 12 }, (_, i) => {
      const a = -(i / 12) * Math.PI * 2;
      return [Math.cos(a) * rx, y, Math.sin(a) * rz];
    });
  m.loft([ellipse(26, 13, r.collar - 17).reverse(), ellipse(34, 22, r.collar - 7).reverse(), ellipse(34, 22, r.collar + 7).reverse(), ellipse(26, 13, r.collar + 17).reverse()], silver);

  // The arch: two stone pillars, their inner faces leaning apart from a point at the split to the
  // arch's clear width at the deck, then straight up to the crown.
  const halfWidth = r.arch.width / 2;
  const depth = shaftAlong(r.split);
  const crownUnder = r.deck + r.arch.clear;
  for (const sx of [-1, 1]) {
    const box = (x0: number, x1: number, y: number): Vec3[] => [
      [sx * x0, y, depth],
      [sx * x1, y, depth],
      [sx * x1, y, -depth],
      [sx * x0, y, -depth],
    ];
    block(m, box(halfWidth, across, r.deck), box(0.01, across, r.split), stone);
    block(m, box(halfWidth, across, crownUnder + 2), box(halfWidth, across, r.deck), stone);
    // A blue glass panel set in each pillar's outer face.
    const gx = sx * (across + 0.15);
    const panel: Vec3[] = [
      [gx, r.split + 6, 5],
      [gx, r.split + 6, -5],
      [gx, crownUnder - 2, -5],
      [gx, crownUnder - 2, 5],
    ];
    m.polygon(orientToward(panel, [sx * 100, r.deck, 0]), glassBlue);
  }

  // The runway: level from its start through the arch, then down its ramp into open air.
  const { width, start, level, ramp } = r.runway;
  const w = width / 2,
    t = 2.5;
  const deckBlock = (z0: number, z1: number) => {
    const y0 = runwayDeck(z0)!,
      y1 = runwayDeck(z1)!;
    const corners = (dy: number): Vec3[] => [
      [-w, y0 - dy, z0],
      [w, y0 - dy, z0],
      [w, y1 - dy, z1],
      [-w, y1 - dy, z1],
    ];
    block(m, corners(0), corners(t), asphalt);
  };
  deckBlock(start, level);
  deckBlock(level, level + ramp);
  const onDeck = (x: number, z: number): Vec3 => [x, runwayDeck(z)! + 0.02, z];
  // Edge lines, a dashed center line, threshold bars at the start and the curbs along both edges.
  for (const sx of [-1, 1]) {
    for (const [z0, z1] of [
      [start, level],
      [level, level + ramp],
    ])
      mark(m, [onDeck(sx * (w - 1.2), z0), onDeck(sx * (w - 0.6), z0), onDeck(sx * (w - 0.6), z1), onDeck(sx * (w - 1.2), z1)], white);
    const curb = (z: number): Vec3 => [sx * (w - 0.15), runwayDeck(z)! + 0.5, z];
    block(
      m,
      [curb(start), add(curb(start), [-sx * 0.3, 0, 0]), add(curb(level), [-sx * 0.3, 0, 0]), curb(level)],
      [add(curb(start), [0, -0.5, 0]), add(curb(start), [-sx * 0.3, -0.5, 0]), add(curb(level), [-sx * 0.3, -0.5, 0]), add(curb(level), [0, -0.5, 0])],
      silver,
    );
    block(
      m,
      [curb(level), add(curb(level), [-sx * 0.3, 0, 0]), add(curb(level + ramp), [-sx * 0.3, 0, 0]), curb(level + ramp)],
      [add(curb(level), [0, -0.5, 0]), add(curb(level), [-sx * 0.3, -0.5, 0]), add(curb(level + ramp), [-sx * 0.3, -0.5, 0]), add(curb(level + ramp), [0, -0.5, 0])],
      silver,
    );
  }
  for (let z = start + 14; z + 6 <= level + ramp - 4; z += 14) mark(m, [onDeck(-0.4, z), onDeck(0.4, z), onDeck(0.4, z + 6), onDeck(-0.4, z + 6)], white);
  for (let k = 0; k < 8; k++) {
    const x = -w + 2 + k * 2.75 + (k >= 4 ? 1.2 : 0);
    mark(m, [onDeck(x, start + 2), onDeck(x + 1.6, start + 2), onDeck(x + 1.6, start + 9), onDeck(x, start + 9)], white);
  }

  // The F-16 apron off the south-west pillar, beside the runway's start, and the helipad off the
  // north-east pillar. Each is level with the runway, with a parapet round its open edges.
  const parapet = (a: Vec3, b: Vec3) => {
    const d = norm(sub(b, a)),
      n: Vec3 = [-d[2] * 0.15, 0, d[0] * 0.15];
    block(panes, [add(a, add(n, [0, 1.3, 0])), add(b, add(n, [0, 1.3, 0])), add(b, sub([0, 1.3, 0], n)), add(a, sub([0, 1.3, 0], n))], [add(a, n), add(b, n), sub(b, n), sub(a, n)], glassPale);
    beam(m, add(a, [0, 1.35, 0]), add(b, [0, 1.35, 0]), 0.2, silver);
  };
  const { apron, helipad } = r;
  slab(m, apron.x, apron.z, r.deck, t, asphalt);
  const top = r.deck;
  parapet([apron.x[0], top, apron.z[0]], [apron.x[1], top, apron.z[0]]);
  parapet([apron.x[0], top, apron.z[1]], [apron.x[0], top, apron.z[0]]);
  parapet([-across, top, apron.z[1]], [apron.x[0], top, apron.z[1]]);
  // Two bays, noses toward the runway's start, with yellow outlines and lead-in lines.
  for (const zc of [-56, -32]) {
    const x0 = -58,
      x1 = -40,
      z0 = zc - 9,
      z1 = zc + 9,
      y = top + 0.02;
    const line = (a: Vec3, b: Vec3) => {
      const d = norm(sub(b, a)),
        n: Vec3 = [-d[2] * 0.25, 0, d[0] * 0.25];
      mark(m, [add(a, n), add(b, n), sub(b, n), sub(a, n)], yellow);
    };
    line([x0, y, z0], [x1, y, z0]);
    line([x1, y, z0], [x1, y, z1]);
    line([x1, y, z1], [x0, y, z1]);
    line([x0, y, z1], [x0, y, z0]);
    line([x1, y, zc], [-12, y, zc]);
  }
  slab(m, helipad.x, helipad.z, r.deck, t, 0x6a6e73);
  parapet([helipad.x[1], top, helipad.z[0]], [helipad.x[1], top, helipad.z[1]]);
  parapet([helipad.x[0], top, helipad.z[0]], [helipad.x[1], top, helipad.z[0]]);
  parapet([helipad.x[1], top, helipad.z[1]], [helipad.x[0], top, helipad.z[1]]);
  // Two landing circles with an H in each.
  for (const [xc, zc] of helipad.pads) {
    const y = top + 0.02;
    for (let i = 0; i < 16; i++) {
      const a0 = (i / 16) * Math.PI * 2,
        a1 = ((i + 1) / 16) * Math.PI * 2;
      const p = (a: number, rr: number): Vec3 => [xc + Math.cos(a) * rr, y, zc + Math.sin(a) * rr];
      mark(m, [p(a0, 9.4), p(a1, 9.4), p(a1, 10), p(a0, 10)], white);
    }
    mark(m, [[xc - 3, y, zc - 3.5], [xc - 2, y, zc - 3.5], [xc - 2, y, zc + 3.5], [xc - 3, y, zc + 3.5]], white);
    mark(m, [[xc + 2, y, zc - 3.5], [xc + 3, y, zc - 3.5], [xc + 3, y, zc + 3.5], [xc + 2, y, zc + 3.5]], white);
    mark(m, [[xc - 2, y, zc - 0.5], [xc + 2, y, zc - 0.5], [xc + 2, y, zc + 0.5], [xc - 2, y, zc + 0.5]], white);
  }

  // Stone haunches under the decks, wedged back into the shaft and the pillars, as in the
  // renderings: under the runway ahead of the arch and behind it, under the apron and the helipad.
  const under = r.deck - t;
  const haunch = (x0: number, x1: number, z0: number, z1: number, root: 'z0' | 'z1' | 'x0' | 'x1', drop: number) => {
    const top: Vec3[] = [
      [x0, under, z0],
      [x1, under, z0],
      [x1, under, z1],
      [x0, under, z1],
    ];
    // The root edge drops `drop` m down the shaft; the far edge stays 1 m deep.
    const low = (p: Vec3): Vec3 => {
      const atRoot = root === 'z0' ? p[2] === z0 : root === 'z1' ? p[2] === z1 : root === 'x0' ? p[0] === x0 : p[0] === x1;
      return [p[0], under - (atRoot ? drop : 1), p[2]];
    };
    block(m, top, top.map(low), stoneShade);
  };
  const front = shaftAlong(r.split) - 0.5;
  haunch(-9, 9, front, 55, 'z0', 46);
  haunch(-9, 9, -55, -front, 'z1', 46);
  haunch(-across - 20, -across + 0.5, -40, -12, 'x1', 40);
  haunch(across - 0.5, across + 22, -16, 16, 'x0', 40);

  // The two side-stair towers on the pillars' back faces, from the decks up to the lounge: glass
  // round four flights in two lanes, with silver corner posts.
  const SS = r.sideStair;
  for (const sx of [-1, 1]) {
    const x0 = sx > 0 ? SS.x[0] : -SS.x[1],
      x1 = sx > 0 ? SS.x[1] : -SS.x[0];
    const glassBox = (y0: number, y1: number) => {
      const c = (x: number, z: number, y: number): Vec3 => [x, y, z];
      const faces: Vec3[][] = [
        [c(x0, SS.z[0], y0), c(x1, SS.z[0], y0), c(x1, SS.z[0], y1), c(x0, SS.z[0], y1)],
        [c(x0, SS.z[1], y0), c(x1, SS.z[1], y0), c(x1, SS.z[1], y1), c(x0, SS.z[1], y1)],
        [c(x0, SS.z[0], y0), c(x0, SS.z[1], y0), c(x0, SS.z[1], y1), c(x0, SS.z[0], y1)],
        [c(x1, SS.z[0], y0), c(x1, SS.z[1], y0), c(x1, SS.z[1], y1), c(x1, SS.z[0], y1)],
      ];
      for (const f of faces) {
        panes.polygon(f, glassPale);
        panes.polygon(f.slice().reverse(), glassPale);
      }
    };
    glassBox(r.deck, crownUnder);
    // Above the lounge's floor, a 3 m glass enclosure round the stairwell with a silver rail,
    // open at the inner lane's pillar end where you step in.
    {
      const o = r.observation,
        t = o + 3,
        innerEdge = sx > 0 ? SS.x[1] - SS.wall - 2 : -(SS.x[1] - SS.wall - 2);
      const pane = (a: Vec3, b: Vec3) => {
        const f: Vec3[] = [a, b, [b[0], t, b[2]], [a[0], t, a[2]]];
        panes.polygon(f, glassPale);
        panes.polygon(f.slice().reverse(), glassPale);
        beam(m, [a[0], t, a[2]], [b[0], t, b[2]], 0.15, silver);
      };
      pane([x0, o, SS.z[0]], [x1, o, SS.z[0]]);
      pane([x0, o, SS.z[0]], [x0, o, SS.z[1]]);
      pane([x1, o, SS.z[0]], [x1, o, SS.z[1]]);
      // The near side over the outer lane only, and the rail across the outer lane's top.
      const outerSide = sx > 0 ? x1 : x0;
      pane([innerEdge, o, SS.z[1]], [outerSide, o, SS.z[1]]);
      beam(m, [innerEdge, o + 1.1, SS.z[1] - SS.landing], [innerEdge, o + 1.1, SS.z[1]], 0.12, silver);
    }
    for (const [px, pz] of [
      [x0, SS.z[0]],
      [x1, SS.z[0]],
      [x0, SS.z[1]],
      [x1, SS.z[1]],
    ])
      beam(m, [px, r.deck, pz], [px, crownUnder, pz], 0.3, silver);
    // Flights and landings, as stone slabs: the treads read as a ramp from outside.
    const stepY = (k: number) => r.deck + ((r.observation - r.deck) * k) / 4;
    const lane = (outer: boolean): [number, number] => {
      const a = outer ? SS.x[1] - SS.wall - 2 : SS.x[0] + SS.wall,
        b = a + 2;
      return sx > 0 ? [a, b] : [-b, -a];
    };
    const near = SS.z[1] - SS.landing,
      far = SS.z[0] + SS.landing;
    for (let k = 0; k < 4; k++) {
      const outer = k % 2 === 0;
      const [a, b] = lane(outer);
      const yNear = stepY(k % 2 === 0 ? k : k + 1),
        yFar = stepY(k % 2 === 0 ? k + 1 : k);
      const top: Vec3[] = [
        [a, yFar, far],
        [b, yFar, far],
        [b, yNear, near],
        [a, yNear, near],
      ];
      block(m, top, top.map((p) => add(p, [0, -0.4, 0])), stoneShade);
      if (k < 3) slab(m, [x0 + SS.wall, x1 - SS.wall], k % 2 === 0 ? [SS.z[0] + SS.wall, far] : [near, SS.z[1] - SS.wall], stepY(k + 1), 0.4, stoneShade);
    }
    // The top landing, level with the lounge, at the inner lane's pillar end.
    slab(m, lane(false), [near, SS.z[1]], r.observation, 0.4, floorGray);
  }

  // The elevator's tube: four silver posts, a glass back toward the tower and a band every 30 m,
  // with its lit cabin; and the stone core it arrives in at the crown.
  const e = r.elevator;
  const tubeTop = r.observation + 4;
  for (const [ox, oz] of [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ])
    beam(m, [e.x + ox * e.radius, 0, e.z + oz * e.radius], [e.x + ox * e.radius, tubeTop, e.z + oz * e.radius], 0.45, silver);
  const back: Vec3[] = [
    [e.x + e.radius - 0.1, 0, e.z - e.radius],
    [e.x + e.radius - 0.1, 0, e.z + e.radius],
    [e.x + e.radius - 0.1, tubeTop, e.z + e.radius],
    [e.x + e.radius - 0.1, tubeTop, e.z - e.radius],
  ];
  panes.polygon(orientToward(back, [e.x - 10, 100, e.z]), glassPale);
  panes.polygon(orientToward(back, [e.x + 10, 100, e.z]), glassPale);
  for (let y = 30; y < tubeTop; y += 30) slab(m, [e.x - e.radius - 0.2, e.x + e.radius + 0.2], [e.z - e.radius - 0.2, e.z + e.radius + 0.2], y + 0.3, 0.6, silver);
  // The core: stone walls round the vestibule, with a doorway into the lounge, and a stone cap.
  const K = r.core,
    kt = 0.3,
    o = r.observation,
    kTop = o + K.height;
  const coreWall = (x: readonly [number, number], z: readonly [number, number], y0 = o) => slab(m, x, z, kTop, kTop - y0, stone);
  coreWall([K.x[0], K.x[0] + kt], K.z);
  coreWall([K.x[1] - kt, K.x[1]], [K.z[0], K.door[0]]);
  coreWall([K.x[1] - kt, K.x[1]], [K.door[1], K.z[1]]);
  coreWall([K.x[1] - kt, K.x[1]], K.door, o + 3.2);
  coreWall(K.x, [K.z[0], K.z[0] + kt]);
  coreWall(K.x, [K.z[1] - kt, K.z[1]]);
  slab(m, K.x, K.z, kTop + 0.5, 0.5, stone);

  // The launch platform two-thirds up: a walkway from the elevator's middle stop to an armored
  // wedge pointing 5° right of the runway (toward −x), lit along its edges, with the launch
  // spot's ring, a chevron and the button on its pillar.
  slab(m, [e.x - 2.5, e.x + 2.5], [e.z + e.radius, shaftAlong(r.launch) + 1], r.launch, 1.2, armor);
  const veer = rad(-5);
  const along = (s: number, x: number): Vec3 => [-28 + x * Math.cos(veer) + s * Math.sin(veer), r.launch, shaftAlong(r.launch) - 1 + s * Math.cos(veer) - x * Math.sin(veer)];
  const len = 17;
  const plate = [along(0, -5), along(0, 5), along(len, 3.5), along(len, -3.5)];
  block(
    m,
    plate,
    plate.map((p) => add(p, [0, -1.6, 0])),
    armor,
  );
  // An armored wedge under it, deep at the shaft and thin at the tip.
  block(
    m,
    plate.map((p) => add(p, [0, -1.6, 0])),
    [add(plate[0], [0, -9, 0]), add(plate[1], [0, -9, 0]), add(plate[2], [0, -2.2, 0]), add(plate[3], [0, -2.2, 0])],
    0x3a3f47,
  );
  for (const sx of [-1, 1]) {
    const a = along(0.5, sx * 4.9),
      b = along(len - 0.3, sx * 3.45);
    beam(m, add(a, [0, 0.35, 0]), add(b, [0, 0.35, 0]), 0.5, armor);
    beam(m, add(a, [0, 0.7, 0]), add(b, [0, 0.7, 0]), 0.18, edgeLight);
    beam(m, add(a, [0, -1.55, 0]), add(b, [0, -1.55, 0]), 0.16, edgeLight);
  }
  const spot = len - 3;
  for (let i = 0; i < 12; i++) {
    const a0 = (i / 12) * Math.PI * 2,
      a1 = ((i + 1) / 12) * Math.PI * 2;
    const p = (a: number, rr: number) => add(along(spot + Math.sin(a) * rr, Math.cos(a) * rr), [0, 0.02, 0]);
    mark(m, [p(a0, 0.85), p(a1, 0.85), p(a1, 1.0), p(a0, 1.0)], edgeLight);
  }
  mark(m, [along(spot + 1.6, -0.9), along(spot + 1.6, -0.5), along(spot + 2.4, 0.1), along(spot + 2.4, -0.3)].map((p) => add(p, [0, 0.02, 0])), edgeLight);
  mark(m, [along(spot + 2.4, -0.3), along(spot + 2.4, 0.1), along(spot + 1.6, 0.9), along(spot + 1.6, 0.5)].map((p) => add(p, [0, 0.02, 0])), edgeLight);
  const button = along(spot, 2.2);
  m.box(button[0], r.launch + 0.55, button[2], 0.4, 1.1, 0.4, armor);
  m.box(button[0], r.launch + 1.17, button[2], 0.3, 0.14, 0.3, 0xff5a3c);
}

/** The crown and spire, on the axis (the same in either frame but for the spikes' line). */
function crown(m: MeshData) {
  const { radius, glass } = r.crown;
  const o = r.observation;
  const ringAt = (rr: number, y: number, n = 16): Vec3[] =>
    Array.from({ length: n }, (_, i) => {
      const a = -(i / n) * Math.PI * 2;
      return [Math.cos(a) * rr, y, Math.sin(a) * rr];
    });
  // The floor slab with its terrace (its underside is the arch's top), the lounge's glass and its V braces.
  const under = r.deck + r.arch.clear;
  m.loft([ringAt(radius - 4, under).reverse(), ringAt(radius, under + 1).reverse(), ringAt(radius, o).reverse()], silver, false);
  m.polygon(orientToward(ringAt(radius - 4, under), [0, under - 10, 0]), silver);
  // Its top, the lounge's and terrace's floor, open over the two side stairs: the disc cut into
  // convex pieces round them (in the runway's frame, then turned onto the site).
  const SS = r.sideStair;
  const disc = ringAt(radius, o, 32).map(([x, , z]): Vec3 => {
    const [u, , v] = toRunwayVec([x, 0, z]);
    return [u, o, v];
  });
  const clip = (poly: Vec3[], axis: 0 | 2, at: number, keepAbove: boolean): Vec3[] => {
    const out: Vec3[] = [];
    const inside = (p: Vec3) => (keepAbove ? p[axis] >= at : p[axis] <= at);
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i],
        b = poly[(i + 1) % poly.length];
      if (inside(a)) out.push(a);
      if (inside(a) !== inside(b)) out.push(lerp(a, b, (at - a[axis]) / (b[axis] - a[axis])));
    }
    return out;
  };
  const pieces: Vec3[][] = [clip(disc, 2, SS.z[0], false), clip(disc, 2, SS.z[1], true)];
  const band = clip(clip(disc, 2, SS.z[0], true), 2, SS.z[1], false);
  pieces.push(clip(band, 0, -SS.x[1], false), clip(clip(band, 0, -SS.x[0], true), 0, SS.x[0], false), clip(band, 0, SS.x[1], true));
  for (const piece of pieces) if (piece.length >= 3) m.polygon(orientToward(piece.map((p) => toSite(p)), [0, o + 10, 0]), floorGray);
  // The glass in panels, but for the four doors onto the terrace: bronze frames there instead.
  {
    const sides = r.crown.sides,
      doors = heroHQCrownDoors();
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2,
        a1 = ((i + 1) / sides) * Math.PI * 2;
      const p = (a: number, y: number): Vec3 => [Math.cos(a) * glass, y, Math.sin(a) * glass];
      const isDoor = doors.some(([d0]) => Math.abs(d0 - a0) < 1e-6);
      const y0 = isDoor ? o + 3.2 : o;
      const quad = [p(a0, y0), p(a1, y0), p(a1, o + r.crown.ceiling), p(a0, o + r.crown.ceiling)];
      panes.polygon(quad, glassPale);
      panes.polygon(quad.slice().reverse(), glassPale);
      if (isDoor) {
        beam(m, p(a0, o), p(a0, o + 3.2), 0.25, bronze);
        beam(m, p(a1, o), p(a1, o + 3.2), 0.25, bronze);
        beam(m, p(a0, o + 3.2), p(a1, o + 3.2), 0.25, bronze);
      }
    }
  }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2,
      b = ((i + 0.5) / 16) * Math.PI * 2,
      c = ((i + 1) / 16) * Math.PI * 2;
    const p = (ang: number, y: number): Vec3 => [Math.cos(ang) * (glass + 0.25), y, Math.sin(ang) * (glass + 0.25)];
    beam(m, p(a, o), p(b, o + 10), 0.3, silver, 3);
    beam(m, p(b, o + 10), p(c, o), 0.3, silver, 3);
  }
  // The terrace's glass parapet and rail.
  ringWall(panes, radius - 0.3, o, o + 1.3, 24, glassPale);
  ringWall(m, radius - 0.3, o + 1.3, o + 1.45, 24, silver);
  // The roof: a wide overhanging rim, a shallow dome and the spire's collar.
  m.loft([ringAt(glass, o + 10).reverse(), ringAt(radius + 3, o + 11.5).reverse(), ringAt(radius + 3, o + 13).reverse(), ringAt(radius * 0.6, r.roof - 1).reverse(), ringAt(7, r.roof).reverse()], silver);
  m.cylinder([0, r.roof - 0.5, 0], [0, r.roof + 5, 0], 6, 4, 8, silver);
  m.cone([0, r.roof + 5, 0], [0, r.height, 0], 3.2, 6, silver);
  for (const sx of [-1, 1]) {
    const [x, , z] = toSite([sx * 8, 0, 0]);
    m.cylinder([x, r.roof - 2, z], [x, r.roof + 4, z], 2.4, 1.8, 6, silver);
    m.cone([x, r.roof + 4, z], [x, r.roof + 36, z], 1.6, 6, silver);
  }
}

/** The legs: open triangular trusses from the collar out to a knee and down to a footing. */
function legs(m: MeshData, groundAt: Ground, placements?: Placements) {
  const L = r.legs;
  for (const leg of heroHQLegs(groundAt, placements)) {
    const d = norm([leg.foot[0], 0, leg.foot[2]]);
    const side: Vec3 = [-d[2], 0, d[0]];
    const pts = leg.path;
    // The truss's frame at each point: tangent along the leg, "up" across it in the leg's plane.
    const chordsAt = pts.map((p, i) => {
      const tangent = norm(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]));
      const n = norm(cross(side, tangent));
      const h = L.depth;
      return [add(p, scale(n, h * 0.58)), add(add(p, scale(n, -h * 0.29)), scale(side, h / 2)), add(add(p, scale(n, -h * 0.29)), scale(side, -h / 2))];
    });
    let flip = false;
    for (let j = 1; j < pts.length; j++) {
      const a = chordsAt[j - 1],
        b = chordsAt[j];
      for (let k = 0; k < 3; k++) beam(m, a[k], b[k], 1.6, silver, 3);
      const bays = Math.max(1, Math.round(Math.hypot(...sub(pts[j], pts[j - 1])) / L.bay));
      for (let s = 0; s < bays; s++) {
        const at = (k: number, t: number) => lerp(a[k], b[k], t);
        const t0 = s / bays,
          t1 = (s + 1) / bays;
        // Zigzag bracing on both side faces, and ties across the bottom.
        for (const k of [1, 2]) beam(m, flip ? at(0, t0) : at(k, t0), flip ? at(k, t1) : at(0, t1), 0.8, silver, 3);
        beam(m, at(1, t1), at(2, t1), 0.7, silver, 3);
        flip = !flip;
      }
    }
    const [fx, fy, fz] = leg.foot;
    m.box(fx, fy + L.plinth / 2 - 0.5, fz, 14, L.plinth + 1, 14, concrete, [0.6, 0.6]);
  }
}

/**
 * The podium round the shaft's foot, set into the hill (site frame): the garage's face and door at
 * the forecourt's level, the lobby's glass front over it, stone walls the hill buries, and the
 * roof overhanging them; the forecourt, the entry terrace on its stone base and the steps up to it.
 */
function podium(m: MeshData) {
  const { x, z, height, roof, wall, door } = r.podium;
  const F = r.forecourt.y,
    G = r.garage,
    T = r.terrace,
    St = r.steps;
  // The forecourt's paving, level with the road's end.
  slab(m, r.forecourt.x, r.forecourt.z, F + 0.03, 0.8, plaza);
  // The terrace on its stone base, and the steps up to it between sloping cheeks, with bollards at their foot.
  slab(m, T.x, T.z, 0.03, -F + 0.4, stone);
  const treads = 16;
  for (let i = 0; i < treads; i++) {
    const x0 = St.x[0] + ((St.x[1] - St.x[0]) * i) / treads,
      x1 = St.x[0] + ((St.x[1] - St.x[0]) * (i + 1)) / treads;
    slab(m, [x0, x1 + 0.01], St.z, F + (-F * (i + 0.75)) / treads, (-F * (i + 0.75)) / treads + 0.2, i % 2 ? stone : stoneShade);
  }
  for (const [z0, z1] of [
    [St.z[0] - 0.3, St.z[0]],
    [St.z[1], St.z[1] + 0.3],
  ]) {
    const ring = (y0: number, y1: number): Vec3[] => [
      [St.x[0], y0, z0],
      [St.x[1], y1, z0],
      [St.x[1], y1, z1],
      [St.x[0], y0, z1],
    ];
    block(m, ring(F + 1.1, 1.1), ring(F, F), stone);
  }
  for (let k = 0; k < 6; k++) m.cylinder([St.x[0] - 0.6, F, St.z[0] + k * 2], [St.x[0] - 0.6, F + 1, St.z[0] + k * 2], 0.25, 0.22, 6, stoneShade);
  for (const [px, pz] of [
    [T.x, [T.z[0], T.z[0] + 0.1]],
    [T.x, [T.z[1] - 0.1, T.z[1]]],
    [[T.x[0], T.x[0] + 0.1], [T.z[0], St.z[0]]],
    [[T.x[0], T.x[0] + 0.1], [St.z[1], T.z[1]]],
  ] as [readonly [number, number], readonly [number, number]][])
    slab(panes, px, pz, 1.1, 1.1, glassPale);
  // The west face: stone at the garage's level round its door, glass between stone piers above,
  // with the bronze doors onto the terrace.
  const wx: [number, number] = [x[0], x[0] + wall];
  slab(m, wx, [z[0], G.door.z[0]], 0, -F, stone);
  slab(m, wx, [G.door.z[1], z[1]], 0, -F, stone);
  slab(m, wx, G.door.z, 0, -G.ceiling, stone);
  slab(panes, [x[0] + 0.35, x[0] + 0.65], [z[0], door.z[0]], height, height, glassPale);
  slab(panes, [x[0] + 0.35, x[0] + 0.65], [door.z[1], z[1]], height, height, glassPale);
  slab(panes, [x[0] + 0.35, x[0] + 0.65], door.z, height, height - door.height, glassPale);
  for (let k = 0; k <= 9; k++) {
    const zz = z[0] + ((z[1] - z[0]) * k) / 9;
    if (zz > door.z[0] - 1 && zz < door.z[1] + 1) continue;
    slab(m, [x[0] - 0.4, x[0] + wall], [zz - 0.7, zz + 0.7], height, height, stone);
  }
  for (const dz of door.z) slab(m, [x[0] - 0.2, x[0] + wall], [dz - 0.25, dz + 0.25], door.height + 0.3, door.height + 0.3, bronze);
  slab(m, [x[0] - 0.2, x[0] + wall], door.z, door.height + 0.3, 0.3, bronze);
  // The south wall: glass along its western 30 m above the garage, stone beyond and below.
  const glassTo = x[0] + 30;
  slab(m, x, [z[1] - wall, z[1]], 0, -F, stone);
  slab(panes, [x[0], glassTo], [z[1] - 0.65, z[1] - 0.35], height, height, glassPale);
  slab(m, [glassTo, x[1]], [z[1] - wall, z[1]], height, height, stone);
  for (let xx = x[0] + 7.5; xx < glassTo; xx += 7.5) slab(m, [xx - 0.7, xx + 0.7], [z[1] - wall, z[1] + 0.4], height, height, stone);
  // The north and east walls, which the hill buries.
  slab(m, x, [z[0], z[0] + wall], height, height - F, stone);
  slab(m, [x[1] - wall, x[1]], z, height, height - F, stone);
  // The roof slab, overhanging the north, east and south walls, with an angled stone canopy over the entrance.
  slab(m, [x[0] - 1, x[1] + 5], [z[0] - 5, z[1] + 5], roof, roof - height, stone);
  block(
    m,
    [
      [x[0] - 8, roof, T.z[0] + 1],
      [x[0], roof + 1.2, T.z[0] + 1],
      [x[0], roof + 1.2, T.z[1] - 1],
      [x[0] - 8, roof, T.z[1] - 1],
    ],
    [
      [x[0] - 8, roof - 0.8, T.z[0] + 1],
      [x[0], height, T.z[0] + 1],
      [x[0], height, T.z[1] - 1],
      [x[0] - 8, roof - 0.8, T.z[1] - 1],
    ],
    stone,
  );
}

/** The tower's outside: podium, shaft, collar, legs, arch, decks, crown and spire. */
export function heroHQMesh(groundAt: Ground, placements?: Placements): MeshData {
  return heroHQModel(groundAt, placements).solid;
}

/** The whole model: the opaque outside, its see-through panes, and the inside. */
export function heroHQModel(groundAt: Ground, placements?: Placements) {
  panes = new MeshData();
  const solid = outside(groundAt, placements);
  const inside = heroHQInterior();
  const glass = panes;
  panes = new MeshData();
  return { solid, glass, inside };
}

function outside(groundAt: Ground, placements?: Placements): MeshData {
  const m = new MeshData();
  podium(m);
  // The upper works and their panes are laid out in the runway's frame, then turned onto the site.
  const sitePanes = panes;
  panes = new MeshData();
  const upper = new MeshData();
  upperWorks(upper);
  m.append(upper, runwayPoint, runwayNormal);
  sitePanes.append(panes, runwayPoint, runwayNormal);
  panes = sitePanes;
  crown(m);
  legs(m, groundAt, placements);
  return m;
}

/**
 * The garage under the lobby's south half: its floor, ceiling and back wall, the painted bays and
 * aisle arrows, the columns, strip lights, and the stair up into the lobby with its wall and bollard.
 */
function garage(m: MeshData) {
  const F = r.forecourt.y,
    G = r.garage,
    S = r.stair,
    { x: px, wall } = r.podium;
  slab(m, [px[0] + wall, G.x[1]], G.z, F + 0.02, 0.3, asphalt);
  m.polygon(
    orientToward(
      [
        [px[0] + wall, G.ceiling, G.z[0]],
        [G.x[1], G.ceiling, G.z[0]],
        [G.x[1], G.ceiling, G.z[1]],
        [px[0] + wall, G.ceiling, G.z[1]],
      ],
      [-30, F, 8],
    ),
    concrete,
  );
  // The back wall: the foundation's face along the north side.
  m.polygon(
    orientToward(
      [
        [px[0] + wall, F, G.z[0]],
        [G.x[1], F, G.z[0]],
        [G.x[1], G.ceiling, G.z[0]],
        [px[0] + wall, G.ceiling, G.z[0]],
      ],
      [-30, F, 8],
    ),
    stoneShade,
  );
  // Bays: white side lines and a number block at each one's back; arrows down the aisle.
  for (const b of heroHQBays()) {
    const back = b.z - (b.noseZ * G.bay.depth) / 2;
    for (const sx of [-1, 1]) {
      const lx = b.x + (sx * G.bay.width) / 2;
      mark(
        m,
        [
          [lx - 0.06, F + 0.04, b.z - G.bay.depth / 2],
          [lx + 0.06, F + 0.04, b.z - G.bay.depth / 2],
          [lx + 0.06, F + 0.04, b.z + G.bay.depth / 2],
          [lx - 0.06, F + 0.04, b.z + G.bay.depth / 2],
        ],
        white,
      );
    }
    mark(
      m,
      [
        [b.x - 0.4, F + 0.04, back - 0.2 * b.noseZ],
        [b.x + 0.4, F + 0.04, back - 0.2 * b.noseZ],
        [b.x + 0.4, F + 0.04, back + 0.5 * b.noseZ],
        [b.x - 0.4, F + 0.04, back + 0.5 * b.noseZ],
      ],
      yellow,
    );
  }
  const az = (G.aisle.z[0] + G.aisle.z[1]) / 2;
  for (let ax = px[0] + 6; ax < G.turnaround.x[0]; ax += 14)
    for (const [dir, dz] of [
      [1, -2],
      [-1, 2],
    ]) {
      const tip = ax + dir * 1.2;
      mark(
        m,
        [
          [ax - dir * 1.2, F + 0.04, az + dz - 0.12],
          [tip, F + 0.04, az + dz - 0.12],
          [tip, F + 0.04, az + dz + 0.12],
          [ax - dir * 1.2, F + 0.04, az + dz + 0.12],
        ],
        white,
      );
      mark(
        m,
        [
          [tip, F + 0.04, az + dz - 0.5],
          [tip + dir * 0.8, F + 0.04, az + dz],
          [tip, F + 0.04, az + dz + 0.5],
        ],
        white,
      );
    }
  for (const s of heroHQSolids)
    if (s.name === 'garage column') m.cylinder([s.x[0], F, s.z[0]], [s.x[0], G.ceiling, s.z[0]], s.radius!, s.radius!, 8, concrete);
  for (let lx = px[0] + 4; lx < G.x[1] - 2; lx += 8) slab(m, [lx, lx + 4], [az - 0.12, az + 0.12], G.ceiling, 0.08, warm);
  // The stair up into the lobby, its wall along the open side, and the bollard at its foot.
  const treads = 16;
  for (let i = 0; i < treads; i++) {
    const x0 = S.x[0] + ((S.x[1] - S.x[0]) * i) / treads,
      x1 = S.x[0] + ((S.x[1] - S.x[0]) * (i + 1)) / treads;
    slab(m, [x0, x1 + 0.01], S.z, F + (-F * (i + 0.75)) / treads, (-F * (i + 0.75)) / treads + 0.2, i % 2 ? stone : stoneShade);
  }
  slab(m, S.x, [S.z[1], S.z[1] + 0.3], 0, -F, stoneShade);
  slab(panes, S.x, [S.z[1], S.z[1] + 0.08], 1.1, 1.1, glassPale);
  slab(panes, S.x, [S.z[0] - 0.08, S.z[0]], 1.1, 1.1, glassPale);
  slab(panes, [S.x[0] - 0.08, S.x[0]], S.z, 1.1, 1.1, glassPale);
  const bollard = heroHQSolids.find((s) => s.name === 'stair bollard')!;
  m.cylinder([bollard.x[0], F, bollard.z[0]], [bollard.x[0], F + 1, bollard.z[0]], 0.25, 0.22, 6, yellow);
}

/**
 * What you see inside: the lobby's floor, wood ceiling and ring light, the Mt. Tam model on its
 * glowing plinth, the hero cases and benches, and the lounge's floor furniture, ceiling and light.
 */
export function heroHQInterior(): MeshData {
  const m = new MeshData();
  const { x, z, height, wall } = r.podium;
  const G = r.garage,
    S = r.stair;
  // The lobby's floor round the stair's opening, its underside the garage's ceiling.
  for (const [fx, fz] of [
    [[x[0] + wall, x[1] - wall], [z[0] + wall, S.z[0]]],
    [[x[0] + wall, x[1] - wall], [S.z[1], z[1] - wall]],
    [[x[0] + wall, S.x[0]], S.z],
    [[S.x[1], x[1] - wall], S.z],
  ] as [readonly [number, number], readonly [number, number]][])
    slab(m, fx, fz, 0.02, 0.02 - G.ceiling, floorGray);
  m.polygon(
    orientToward(
      [
        [x[0] + wall, height - 0.05, z[0] + wall],
        [x[1] - wall, height - 0.05, z[0] + wall],
        [x[1] - wall, height - 0.05, z[1] - wall],
        [x[0] + wall, height - 0.05, z[1] - wall],
      ],
      [0, 0, 0],
    ),
    wood,
  );
  garage(m);
  // The Mt. Tam model: a round glowing plinth and the mountain's two peaks and ridge.
  const mc: Vec3 = [-38, 0.02, 5];
  m.cylinder(mc, add(mc, [0, 1.0, 0]), 3.6, 3.6, 14, stone);
  m.cylinder(add(mc, [0, 0.0, 0]), add(mc, [0, 0.15, 0]), 3.68, 3.68, 14, warm);
  m.lump(mc[0] + 0.8, 1.2, mc[2] - 0.3, 1.6, 1.2, 1.2, 0x6e7d4c);
  m.lump(mc[0] - 0.9, 1.2, mc[2] + 0.5, 1.4, 0.9, 1.3, 0x7d8a55);
  m.lump(mc[0] - 0.2, 1.2, mc[2] - 1.2, 2.4, 0.5, 1.0, 0x6a7a48);
  // A ring light over it.
  for (let i = 0; i < 16; i++) {
    const a0 = (i / 16) * Math.PI * 2,
      a1 = ((i + 1) / 16) * Math.PI * 2;
    beam(m, [mc[0] + Math.cos(a0) * 6, height - 0.4, mc[2] + Math.sin(a0) * 6], [mc[0] + Math.cos(a1) * 6, height - 0.4, mc[2] + Math.sin(a1) * 6], 0.25, warm);
  }
  // Hero cases along the north wall: a lit plinth, a figure and a slim frame.
  const suits = [0xb3262b, 0x2b2f3a, 0x8a1f24, 0x6f7a86, 0x1f2a44, 0x4f8a3a];
  suits.forEach((color, k) => {
    const cx = x[0] + 6 + k * 4.2,
      cz = z[0] + 2.2;
    slab(m, [cx - 1.4, cx + 1.4], [cz - 0.9, cz + 0.9], 0.9, 0.7, 0x3a3d42);
    m.cylinder([cx, 0.9, cz], [cx, 2.0, cz], 0.32, 0.38, 6, color);
    m.cylinder([cx, 2.0, cz], [cx, 2.55, cz], 0.38, 0.3, 6, color);
    m.blob(cx, 2.8, cz, 0.2, 0.25, 0.2, color, 5);
    for (const [ox, oz] of [
      [-1.35, -0.85],
      [1.35, -0.85],
      [-1.35, 0.85],
      [1.35, 0.85],
    ])
      beam(m, [cx + ox, 0.9, cz + oz], [cx + ox, 3.4, cz + oz], 0.08, bronze);
    slab(m, [cx - 1.4, cx + 1.4], [cz - 0.9, cz + 0.9], 3.5, 0.1, warm);
  });
  // Benches by the front glass.
  for (const zz of [-12, 12]) slab(m, [x[0] + 2, x[0] + 3.2], [zz - 2.5, zz + 2.5], 0.65, 0.45, leather);
  // The elevator's bronze doors at the foot of its tube.
  const [ex, , ez] = toSite([r.elevator.x, 0, r.elevator.z]);
  const door = heroHQLiftDoor();
  m.box(door.x, 1.6, door.z, 1.6, 3.2, 1.6, bronze);
  panes.box(ex, 1.6, ez, 4.6, 3.2, 4.6, glassPale);

  // The lounge: wood ceiling, ring light, benches facing out and potted trees.
  const o = r.observation;
  const g = r.crown.glass;
  const disc = Array.from({ length: 16 }, (_, i): Vec3 => [Math.cos((i / 16) * Math.PI * 2) * (g - 0.2), o + 9.9, Math.sin((i / 16) * Math.PI * 2) * (g - 0.2)]);
  m.polygon(orientToward(disc, [0, 0, 0]), wood);
  for (let i = 0; i < 16; i++) {
    const a0 = (i / 16) * Math.PI * 2,
      a1 = ((i + 1) / 16) * Math.PI * 2;
    beam(m, [Math.cos(a0) * 9, o + 9.3, Math.sin(a0) * 9], [Math.cos(a1) * 9, o + 9.3, Math.sin(a1) * 9], 0.3, warm);
  }
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    const bx = Math.cos(a) * 19,
      bz = Math.sin(a) * 19;
    const bench = new MeshData();
    bench.box(0, 0.45, 0, 4, 0.45, 1.2, leather);
    const [place, rotate] = turn('y', -a + Math.PI / 2, [bx, o, bz]);
    m.append(bench, place, rotate);
    const pa = a + Math.PI / 8;
    const px = Math.cos(pa) * 22,
      pz = Math.sin(pa) * 22;
    if (i % 2 === 0) {
      m.cylinder([px, o, pz], [px, o + 1.1, pz], 0.9, 0.9, 8, silver);
      m.cylinder([px, o + 1.1, pz], [px, o + 2.4, pz], 0.12, 0.12, 4, 0x6b4b30);
      m.blob(px, o + 3.2, pz, 1.2, 1.1, 1.2, 0x5c8a3e, 6);
    }
  }
  return m;
}

/**
 * The elevator's cabin, its floor at the origin and its doors facing the runway frame's −z turned
 * onto the site: a lit box with bronze trim and a glass front, drawn wherever a rider is.
 */
export function heroHQCabin(): { solid: MeshData; glass: MeshData } {
  const m = new MeshData(),
    g = new MeshData();
  const c = new MeshData(),
    cg = new MeshData();
  const half = 1.5,
    tall = 3.2;
  // Floor and roof, a lit ceiling, bronze corner posts, and glass on the three sides but the back.
  c.box(0, 0.1, 0, half * 2, 0.2, half * 2, bronze);
  c.box(0, tall - 0.1, 0, half * 2, 0.2, half * 2, bronze);
  c.box(0, tall - 0.25, 0, half * 1.4, 0.1, half * 1.4, warm);
  for (const [x, z] of [
    [-half, -half],
    [half, -half],
    [-half, half],
    [half, half],
  ])
    c.box(x, tall / 2, z, 0.15, tall, 0.15, bronze);
  c.box(half - 0.05, tall / 2, 0, 0.1, tall, half * 2, warm);
  for (const face of [
    [
      [-half, 0, -half],
      [half, 0, -half],
      [half, tall, -half],
      [-half, tall, -half],
    ],
    [
      [-half, 0, half],
      [half, 0, half],
      [half, tall, half],
      [-half, tall, half],
    ],
    [
      [-half, 0, -half],
      [-half, 0, half],
      [-half, tall, half],
      [-half, tall, -half],
    ],
  ] as Vec3[][]) {
    cg.polygon(face, glassPale);
    cg.polygon(face.slice().reverse(), glassPale);
  }
  m.append(c, runwayPoint, runwayNormal);
  g.append(cg, runwayPoint, runwayNormal);
  return { solid: m, glass: g };
}
