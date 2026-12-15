// Muir Woods drawn (specs/55-muir-woods.md#the-place): the log arch and its carved sign, the
// ranger's kiosk, the flagstone plaza, the boardwalk, the tree slice in its frame, the hollow
// giant and the fallen logs. Built from the site the map works out (muir-woods.ts), in one mesh
// for the world's props. The ferns are instanced near the camera by the engine (ferns.ts).
import { Kind, type MillValley, type Point } from './map';
import { decalLayer, MeshData, mix, orientToward, shade, turn, type Color, type Vec3 } from './lowpoly';
import { treeParts } from './models/nature';
import { modelSize } from './trees';
import { muirWoodsRules, type FallenLog, type HollowTree, type MuirWoods, type Spot } from './muir-woods';
import { pixelText } from './pixel-font';
import { canopyLineMesh, signpost } from './canopy-line-mesh';
import { lift, ribbon, roadColor } from './road-mesh';

const log = 0x8a7258,
  logEnd = 0xb59c7a,
  stone = 0x7d776c,
  stoneCap = 0x9a9488,
  plank = 0x8d6a48,
  plankDark = 0x7a5a3c,
  sign = 0x5b4632,
  carve = 0xeee8da,
  chain = 0x3a3a3a,
  bark = 0x7a3b25,
  charred = 0x3b2418,
  moss = 0x5f7d36,
  timber = 0x8a6440,
  shingle = 0x4d3a2c,
  glass = 0x2f3a40;

/** A polygon turned to face `toward`. */
function face(m: MeshData, points: Vec3[], toward: Vec3, color: Color, layer = 0) {
  m.polygon(orientToward(points, toward), color, layer);
}

/** A local model placed at a spot: local −z is the spot's forward, +x its right. */
function place(out: MeshData, local: MeshData, at: Spot | (Point & { y: number; yaw: number })) {
  const [point, spin] = turn('y', at.yaw, [at.x, at.y, at.z]);
  out.append(local, point, spin);
}

/** The arch: log posts on stone plinths, a beam with its ends out past them, braces, and the sign on chains. */
function archModel() {
  const r = muirWoodsRules.arch;
  const m = new MeshData();
  const half = r.span / 2;
  for (const s of [-1, 1]) {
    const x = s * half;
    // A stone-clad plinth with a flat cap, coursed in two tones.
    m.box(x, r.plinthHeight / 2 - 0.15, 0, r.plinth, r.plinthHeight + 0.3, r.plinth, { bottom: shade(stone, -0.15), top: stone });
    for (let k = 0; k < 3; k++) m.box(x, 0.18 + k * 0.3, 0, r.plinth + 0.02, 0.03, r.plinth + 0.02, shade(stone, -0.25));
    m.box(x, r.plinthHeight + 0.05, 0, r.plinth + 0.14, 0.1, r.plinth + 0.14, stoneCap);
    m.cylinder([x, r.plinthHeight, 0], [x, r.height + 0.25, 0], r.post, r.post * 0.92, 9, { bottom: shade(log, -0.12), top: log });
    // A brace from the post up to the beam, inward.
    m.cylinder([x, r.height - 1.25, 0], [x - s * 1.15, r.height - 0.05, 0], 0.13, 0.13, 7, log);
  }
  // The beam, its ends past the posts, with lighter cut ends.
  m.cylinder([-half - 0.7, r.height + 0.2, 0], [half + 0.7, r.height + 0.2, 0], 0.25, 0.25, 9, log);
  for (const s of [-1, 1]) m.cylinder([s * (half + 0.7), r.height + 0.2, 0], [s * (half + 0.72), r.height + 0.2, 0], 0.22, 0.22, 9, logEnd);
  // The sign on two chains.
  const top = r.height - 0.35,
    w = 3.5,
    h = 0.86;
  for (const s of [-1, 1]) m.cylinder([s * 1.3, r.height - 0.02, 0], [s * 1.3, top, 0], 0.018, 0.018, 4, chain);
  m.box(0, top - h / 2, 0, w, h, 0.08, { bottom: shade(sign, -0.1), top: sign });
  // Carved white capitals on both faces.
  const face = new MeshData();
  pixelText(face, 'MUIR WOODS', 0, top - 0.25, -0.04, 0.058, carve);
  pixelText(face, 'NATIONAL MONUMENT', 0, top - 0.62, -0.04, 0.043, carve);
  m.append(face);
  const [back, backSpin] = turn('y', Math.PI);
  m.append(face, back, backSpin);
  return m;
}

/** The kiosk: a timber booth with a window on its front (−z), a counter, a sign and a hipped shingle roof. */
function kioskModel() {
  const r = muirWoodsRules.kiosk;
  const m = new MeshData();
  m.box(0, r.wall / 2, 0, r.w, r.wall, r.d, { bottom: shade(timber, -0.15), top: timber });
  // Board lines up the walls.
  for (let k = -3; k <= 3; k++) m.box((k * r.w) / 7, r.wall / 2, -r.d / 2 - 0.01, 0.03, r.wall, 0.02, shade(timber, -0.3));
  m.box(0, 1.55, -r.d / 2 - 0.02, 1.5, 0.9, 0.04, glass);
  m.box(0, 1.08, -r.d / 2 - 0.15, 1.7, 0.06, 0.3, shade(timber, 0.1));
  m.box(0, r.wall + 0.45, 0, r.w + 0.8, 0.9, r.d + 0.8, { bottom: shingle, top: shade(shingle, 0.1) }, [0.2, 0.2]);
  m.box(0, r.wall - 0.25, -r.d / 2 - 0.05, 1.5, 0.32, 0.05, sign);
  pixelText(m, 'RANGER', 0, r.wall - 0.25, -r.d / 2 - 0.08, 0.04, carve);
  return m;
}

/** The tree slice in its log frame, its face (−z) to the boardwalk: rings, white lines and dated tags. */
function sliceModel() {
  const r = muirWoodsRules.slice;
  const m = new MeshData();
  const fw = r.frame / 2;
  for (const s of [-1, 1]) m.cylinder([s * (fw - 0.15), -0.3, 0], [s * (fw - 0.15), r.height, 0], 0.15, 0.14, 8, timber);
  m.cylinder([-fw - 0.1, 0.35, 0], [fw + 0.1, 0.35, 0], 0.16, 0.16, 8, timber);
  m.cylinder([-fw - 0.1, r.height - 0.1, 0], [fw + 0.1, r.height - 0.1, 0], 0.15, 0.15, 8, timber);
  for (const s of [-1, 1]) m.cylinder([s * (fw - 0.15), r.height - 0.75, 0], [s * (fw - 0.75), r.height - 0.1, 0], 0.08, 0.08, 6, timber);
  // The slab, bark round its rim.
  const cy = 0.5 + r.radius;
  m.cylinder([0, cy, 0.18], [0, cy, -0.18], r.radius, r.radius, 24, 0x4f2a1c);
  m.cylinder([0, cy, 0.17], [0, cy, -0.17], r.radius + 0.05, r.radius + 0.05, 24, 0x3a2418);
  // The face in rings, alternating browns, with a white line at each dated ring: discs from the
  // bark in, each smaller one a layer nearer, so every ring shows as a band.
  const face0 = -0.18;
  const years: [string, number][] = [
    ['909 A.D. TREE IS BORN', 0],
    ['1492 COLUMBUS SAILS', 0.45],
    ['1776 INDEPENDENCE', 0.8],
    ['1849 GOLD RUSH', 0.95],
    ['1908 MUIR WOODS', 1.1],
    ['1930 TREE FALLS', r.radius],
  ];
  const discs: [number, Color][] = [];
  const rings = 14;
  for (let k = 0; k < rings; k++) discs.push([r.radius * (1 - k / rings), k % 2 ? 0x8a4a2c : 0x6a3622]);
  for (const [, at] of years.slice(1, 5)) discs.push([at + 0.014, carve], [at - 0.014, 0x7a4026]);
  discs.push([0.03, 0x1c120c]);
  discs.sort((a, b) => b[0] - a[0]);
  discs.forEach(([radius, color], i) => {
    const lift = 0.002 + i * 0.0012;
    const pts: Vec3[] = Array.from({ length: 28 }, (_, j) => {
      const a = (j / 28) * Math.PI * 2;
      return [Math.cos(a) * radius, cy + Math.sin(a) * radius, face0 - lift];
    });
    face(m, pts, [0, cy, face0 - 1], color, decalLayer(lift));
  });
  years.forEach(([text], i) => {
    const y = cy + 0.62 - i * 0.24,
      x = 0.25;
    m.box(x, y, face0 - 0.05, 1.0, 0.13, 0.012, 0x3c3c3a);
    pixelText(m, text, x, y, face0 - 0.056, 0.016, carve, 0.004);
  });
  return m;
}

/** Flagstones on the plaza, draped over the ground, with dark joints showing between them. */
function plaza(m: MeshData, site: MuirWoods, world: MillValley) {
  const { x: cx, z: cz, radius } = site.plaza;
  const lift = muirWoodsRules.boardwalk.raise - 0.06;
  const y = (x: number, z: number) => world.terrain.heightAt(x, z) + lift;
  const step = 1.25;
  for (let gx = -radius; gx < radius; gx += step)
    for (let gz = -radius; gz < radius; gz += step) {
      const corners: [number, number][] = [
        [gx + 0.04, gz + 0.04],
        [gx + step - 0.04, gz + 0.04],
        [gx + step - 0.04, gz + step - 0.04],
        [gx + 0.04, gz + step - 0.04],
      ];
      if (corners.some(([x, z]) => Math.hypot(x, z) > radius - 0.2)) continue;
      const k = Math.floor((gx + 100) * 7 + (gz + 100) * 13);
      const tone = mix(0x9a9284, 0x7f786c, ((k * 2654435761) >>> 0) / 4294967296);
      const pts: Vec3[] = corners.map(([x, z], i) => {
        const jx = (((k + i * 31) * 40503) % 100) / 100 - 0.5,
          jz = (((k + i * 17) * 9973) % 100) / 100 - 0.5;
        const px = cx + x + jx * 0.12,
          pz = cz + z + jz * 0.12;
        return [px, y(px, pz), pz];
      });
      face(m, pts, [pts[0][0], pts[0][1] + 50, pts[0][2]], tone, decalLayer(lift));
    }
}

/** The boardwalk: planks across in two tones, an edge board each side, and a railing where it runs near the creek. */
function boardwalk(m: MeshData, site: MuirWoods, world: MillValley) {
  const r = muirWoodsRules.boardwalk;
  const half = r.width / 2;
  const walk = site.boardwalk;
  const surface = (x: number, z: number) => world.terrain.heightAt(x, z) + r.raise;
  // Points every meter along the center line, with the way across at each.
  const line: { x: number; z: number; ax: number; az: number }[] = [];
  for (let i = 1; i < walk.length; i++) {
    const a = walk[i - 1],
      b = walk[i];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (length < 0.01) continue;
    const ax = -(b.z - a.z) / length,
      az = (b.x - a.x) / length;
    const n = Math.max(1, Math.round(length));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) line.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n, ax, az });
  }
  // Smooth the way across through the bends.
  for (let i = 1; i < line.length - 1; i++) {
    const ax = line[i - 1].ax + line[i + 1].ax,
      az = line[i - 1].az + line[i + 1].az;
    const l = Math.hypot(ax, az) || 1;
    line[i] = { ...line[i], ax: ax / l, az: az / l };
  }
  // Each corner at the ground under it plus the raise, as the walk's ground has it, so the
  // footway under it never shows through where the ground slopes across.
  const edge = (p: (typeof line)[number], s: number): Vec3 => {
    const x = p.x + p.ax * s * half,
      z = p.z + p.az * s * half;
    return [x, surface(x, z), z];
  };
  const mid = (p: (typeof line)[number]): Vec3 => [p.x, surface(p.x, p.z), p.z];
  for (let i = 1; i < line.length; i++) {
    const p = line[i - 1],
      q = line[i];
    if (world.onDeck(p.x, p.z, 0.5) || world.onDeck(q.x, q.z, 0.5)) continue;
    // Planks: each meter in two tones, a dark seam between.
    const color = i % 2 ? plank : plankDark;
    for (const s of [-1, 1]) face(m, [edge(p, s), edge(q, s), mid(q), mid(p)], [p.x, mid(p)[1] + 50, p.z], color);
    // Edge boards, 10 cm proud and down to the ground.
    for (const s of [-1, 1]) {
      const pa = edge(p, s),
        qa = edge(q, s);
      const top = 0.1;
      const outer = (v: Vec3): Vec3 => [v[0], v[1] + top, v[2]];
      const foot = (v: Vec3): Vec3 => [v[0], v[1] - r.raise - 0.1, v[2]];
      const inner = (v: Vec3, back: number): Vec3 => [v[0] - p.ax * s * back, v[1] + top, v[2] - p.az * s * back];
      const away: Vec3 = [pa[0] + p.ax * s * 5, pa[1], pa[2] + p.az * s * 5];
      face(m, [foot(pa), foot(qa), outer(qa), outer(pa)], away, shade(plank, -0.2));
      face(m, [outer(pa), outer(qa), inner(qa, 0.12), inner(pa, 0.12)], [pa[0], pa[1] + 50, pa[2]], shade(plank, 0.08));
    }
  }
  // A two-rail railing along the creek side wherever the creek comes within reach.
  for (let i = 0; i < line.length; i += 2) {
    const p = line[i];
    if (world.onDeck(p.x, p.z, 1)) continue;
    for (const s of [-1, 1]) {
      const x = p.x + p.ax * s * (half + 0.05),
        z = p.z + p.az * s * (half + 0.05);
      if (site.creekDistance(x, z) > r.rail) continue;
      const y = surface(p.x, p.z);
      m.box(x, y + 0.5, z, 0.1, 1.0, 0.1, shade(plank, -0.1));
      const q = line[i + 2];
      if (!q) continue;
      const qx = q.x + q.ax * s * (half + 0.05),
        qz = q.z + q.az * s * (half + 0.05),
        qy = surface(q.x, q.z);
      if (site.creekDistance(qx, qz) > r.rail) continue;
      for (const h of [0.5, 0.95]) m.cylinder([x, y + h, z], [qx, qy + h, qz], 0.045, 0.045, 4, plank);
    }
  }
}

/** The hollow giant: a burned-out base with an opening and a dark room, its trunk going on up to a redwood's crown. */
function hollowModel(h: HollowTree): MeshData {
  const r = muirWoodsRules.hollow;
  const m = new MeshData();
  const top = r.doorHeight + 2.2;
  const doorOut = Math.asin(Math.min(0.95, r.door / 2 / h.outer)),
    doorIn = Math.asin(Math.min(0.95, r.door / 2 / h.room));
  // Angles from the opening's middle (local −z), round the tree.
  const at = (a: number, radius: number, y: number): Vec3 => [-Math.sin(a) * radius, y, -Math.cos(a) * radius];
  const bump = (a: number) => 1 + 0.07 * Math.sin(a * 5 + 1.3) + 0.05 * Math.sin(a * 9);
  const sides = 22;
  const span = (from: number, to: number, n = sides) => Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
  const outward = (a: number, y: number): Vec3 => at(a, h.outer * 3, y);
  // The trunk narrows to `neck` at the top of the hollow, and goes on up from there like any redwood's:
  // dark red at the foot, warming toward the crown.
  const neck = h.outer * 0.9,
    trunkTop = Math.max(top + 1, h.height * 0.3),
    barkTop = mix(bark, 0x93502f, top / trunkTop);
  const inward: Vec3 = [0, top / 2, 0];
  // The outside, from below the ground to the top of the hollow, but for the opening.
  const outer = span(doorOut, Math.PI * 2 - doorOut);
  for (let i = 1; i < outer.length; i++) {
    const a0 = outer[i - 1],
      a1 = outer[i];
    face(m, [at(a0, h.outer * bump(a0), -0.4), at(a1, h.outer * bump(a1), -0.4), at(a1, neck, top), at(a0, neck, top)], outward((a0 + a1) / 2, top / 2), mix(bark, barkTop, 0.5));
  }
  // Over the opening the trunk closes, outside and underneath.
  const over = span(-doorOut, doorOut, 4),
    overIn = span(-doorIn, doorIn, 4);
  for (let i = 1; i < over.length; i++) {
    const fd = r.doorHeight / top;
    face(m, [at(over[i - 1], h.outer * (1 - 0.1 * fd), r.doorHeight), at(over[i], h.outer * (1 - 0.1 * fd), r.doorHeight), at(over[i], neck, top), at(over[i - 1], neck, top)], outward(0, top), mix(bark, barkTop, (1 + fd) / 2));
    face(m, [at(overIn[i - 1], h.room, r.doorHeight), at(over[i - 1], h.outer, r.doorHeight), at(over[i], h.outer, r.doorHeight), at(overIn[i], h.room, r.doorHeight)], [0, -10, -h.outer], charred);
    face(m, [at(overIn[i - 1], h.room, r.doorHeight), at(overIn[i], h.room, r.doorHeight), at(overIn[i], h.room, top), at(overIn[i - 1], h.room, top)], inward, charred);
  }
  // The inside, charred, facing in.
  const inner = span(doorIn, Math.PI * 2 - doorIn);
  for (let i = 1; i < inner.length; i++) {
    const a0 = inner[i - 1],
      a1 = inner[i];
    face(m, [at(a0, h.room, -0.4), at(a1, h.room, -0.4), at(a1, h.room, top), at(a0, h.room, top)], inward, charred);
  }
  // The jambs, from the inside to the outside at each side of the opening, facing into it.
  for (const s of [-1, 1]) {
    const o = s * doorOut,
      n = s * doorIn;
    face(m, [at(n, h.room, -0.4), at(o, h.outer * bump(o), -0.4), at(o, h.outer * (1 - 0.1 * (r.doorHeight / top)), r.doorHeight), at(n, h.room, r.doorHeight)], at(0, (h.room + h.outer) / 2, 1), 0x4a2a1a);
  }
  // The room's ceiling, the top of the wall, and the plank floor.
  face(
    m,
    Array.from({ length: 16 }, (_, i) => at((i / 16) * Math.PI * 2, h.room, top)),
    [0, 0, 0],
    0x24160f,
  );
  const floor = h.floor - h.y;
  face(
    m,
    Array.from({ length: 16 }, (_, i) => at((i / 16) * Math.PI * 2, h.room + 0.02, floor)),
    [0, floor + 10, 0],
    plankDark,
  );
  for (let k = -2; k <= 2; k++) m.box(k * 0.42, floor + 0.01, 0, 0.03, 0.02, h.room * 1.8, shade(plankDark, -0.25));
  // The trunk on up, and the crown: a redwood's, sized as the scan saw it.
  const variant = 0;
  const size = modelSize('redwood', variant);
  const scale = h.height / size.height;
  const spread = Math.min(1.6 * scale, Math.max(0.6 * scale, h.crown / size.crown));
  m.cylinder([0, top, 0], [0, trunkTop, 0], neck, h.outer * 0.58, sides, { bottom: barkTop, top: 0x93502f });
  m.cylinder([0, trunkTop, 0], [0, h.height * 0.75, 0], h.outer * 0.58, h.outer * 0.22, 9, { bottom: 0x8c4a2c, top: 0x9a5434 });
  const { crown } = treeParts('redwood', variant);
  m.append(
    crown,
    (p) => [p[0] * spread, p[1] * scale - 0.2, p[2] * spread],
    (n) => {
      const x = n[0] / spread,
        y = n[1] / scale,
        z = n[2] / spread;
      const l = Math.hypot(x, y, z) || 1;
      return [x / l, y / l, z / l];
    },
  );
  return m;
}

/** A fallen log: bark round it, lighter cut ends, moss along its top. */
function logModel(m: MeshData, l: FallenLog) {
  const a: Vec3 = [l.a.x, l.ya, l.a.z],
    b: Vec3 = [l.b.x, l.yb, l.b.z];
  m.cylinder(a, b, l.radius, l.radius * 0.85, 12, { bottom: 0x5a4030, top: 0x6e5038 });
  const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const d: Vec3 = [(b[0] - a[0]) / length, (b[1] - a[1]) / length, (b[2] - a[2]) / length];
  m.cylinder(a, [a[0] - d[0] * 0.02, a[1] - d[1] * 0.02, a[2] - d[2] * 0.02], l.radius * 0.9, l.radius * 0.9, 12, logEnd);
  m.cylinder(b, [b[0] + d[0] * 0.02, b[1] + d[1] * 0.02, b[2] + d[2] * 0.02], l.radius * 0.76, l.radius * 0.76, 12, logEnd);
  // Moss in clumps along the top.
  const n = Math.max(3, Math.floor(length / 1.6));
  for (let k = 0; k < n; k++) {
    const t = (k + 0.5) / n;
    const r = l.radius * (1 - 0.15 * t);
    const wobble = Math.sin(k * 2.7 + l.a.x) * 0.25;
    m.blob(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + r * 0.86, a[2] + (b[2] - a[2]) * t, r * (0.55 + wobble * 0.4), r * 0.22, r * (0.55 + wobble * 0.4), mix(moss, 0x76913e, (k % 3) / 2), 5);
  }
}

/** Everything at Muir Woods but the ferns, the Canopy Line's decks and cables included, in world coordinates. */
export function muirWoodsMesh(site: MuirWoods, world: MillValley): MeshData {
  const m = new MeshData();
  place(m, archModel(), site.arch);
  place(m, kioskModel(), site.kiosk);
  place(m, sliceModel(), site.slice);
  if (site.hollow.outer) place(m, hollowModel(site.hollow), site.hollow);
  plaza(m, site, world);
  boardwalk(m, site, world);
  for (const l of site.logs) logModel(m, l);
  if (site.course) m.append(canopyLineMesh(site.course, world));
  canopyTrail(m, site, world);
  return m;
}

/**
 * The Canopy Line Trail (specs/55-muir-woods.md#the-course): dirt, drawn as the map's paths are,
 * except where it runs on one of them; and its signpost where it leaves them.
 */
function canopyTrail(m: MeshData, site: MuirWoods, world: MillValley) {
  const trail = site.canopyTrail;
  if (trail.length < 2) return;
  const r = muirWoodsRules.canopyTrail;
  const color = roadColor({ kind: Kind.Path, unpaved: true });
  // Each stretch with an end off the other trails is its own, drawn straight by itself: joined
  // into one ribbon, the switchbacks' sharp corners would flare out into wedges.
  const surface = (x: number, z: number) => world.terrain.heightAt(x, z) + lift[Kind.Path];
  const drape = { terrain: world.terrain, raise: lift[Kind.Path] };
  for (let i = 1; i < trail.length; i++) {
    if (!site.canopyTrailOwn[i - 1] && !site.canopyTrailOwn[i]) continue;
    // Run on past each bend by half the width, so the stretches overlap round the corner.
    const p = trail[i - 1],
      q = trail[i];
    const l = Math.hypot(q.x - p.x, q.z - p.z) || 1;
    const ux = (q.x - p.x) / l,
      uz = (q.z - p.z) / l;
    const back = i > 1 ? r.width / 2 : 0,
      on = i < trail.length - 1 ? r.width / 2 : 0;
    ribbon(m, [{ x: p.x - ux * back, z: p.z - uz * back }, { x: q.x + ux * on, z: q.z + uz * on }], r.width, surface, color, 0, drape);
  }
  // The signpost where it leaves the other trails, beside its first stretch of its own, facing
  // back down it.
  const k = Math.max(1, site.canopyTrailOwn.indexOf(true));
  const a = trail[k - 1],
    b = trail[k];
  const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const ux = (b.x - a.x) / l,
    uz = (b.z - a.z) / l;
  const at = { x: a.x + ux * 2 - uz * 2.2, z: a.z + uz * 2 + ux * 2.2 };
  signpost(m, at.x, world.terrain.heightAt(at.x, at.z) - 0.1, at.z, Math.atan2(ux, uz), 'CANOPY LINE TRAIL');
}

/**
 * A clump of sword fern, its base at the origin, about 1.5 m across: seven arching fronds, each
 * a long leaf drawn from both sides, darker at the stem and lighter toward the tip.
 */
export function fernModel(): MeshData {
  const m = new MeshData();
  const fronds = 7;
  for (let k = 0; k < fronds; k++) {
    const a = (k / fronds) * Math.PI * 2 + (k % 2) * 0.3;
    const reach = 0.62 + (k % 3) * 0.09,
      rise = 0.42 + (k % 2) * 0.12;
    const c = Math.cos(a),
      s = Math.sin(a);
    const base: Vec3 = [c * 0.05, 0.02, s * 0.05];
    const mid: Vec3 = [c * reach * 0.5, rise, s * reach * 0.5];
    const tip: Vec3 = [c * reach, rise * 0.45, s * reach];
    const w = 0.075 + ((k * 3) % fronds) * 0.012;
    const twist = 0.035 * Math.sin(a * 2);
    const left: Vec3 = [mid[0] - s * w, mid[1] + twist, mid[2] + c * w],
      right: Vec3 = [mid[0] + s * w, mid[1] - twist, mid[2] - c * w];
    // Fan both faces from the same shoulder. Reversing all four points
    // put the underside across the stem-to-tip diagonal, flattening the arch.
    const blade = mix(0x305d2d, 0x558438, (k % 3) / 2);
    m.polygon([left, tip, right, base], [blade, mix(blade, 0xabc653, 0.45), shade(blade, -0.11), 0x193827]);
    m.polygon([left, base, right, tip], [0x294e28, 0x132c20, 0x234422, 0x496934]);
  }
  return m;
}
