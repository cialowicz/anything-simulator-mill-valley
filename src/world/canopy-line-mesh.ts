// The Canopy Line drawn (specs/55-muir-woods.md#the-canopy-line): the decks ringing the trunks on
// their braces, the launch and landing decks on stilts, the rope rails, the steel posts and the
// cables between them, the red sleeve over each line's braking stretch and its spring block, the
// rope ladders, and the launch deck's sign. In world coordinates, for the world's props. The
// trolley you ride under is drawn with you (`trolleyModel`).
import type { MillValley } from './map';
import { MeshData, orientToward, shade, turn, type Color, type Vec3 } from './lowpoly';
import { CanopyLine, canopyRules, type Deck } from './canopy-line';
import { ziplineRules } from '../gameplay/zipline';
import { pixelText } from './pixel-font';
import { treeParts } from './models/nature';

const plank = 0x8d6a48,
  plankEdge = 0x6f5236,
  beam = 0x5e4630,
  rope = 0xb59a6a,
  steel = 0x6c7177,
  cableColor = 0x3d4146,
  red = 0xc23a2c,
  block = 0x222222,
  sign = 0x5b4632,
  carve = 0xeee8da;

/** A polygon turned to face `toward`. */
const face = (m: MeshData, points: Vec3[], toward: Vec3, color: Color, layer = 0) => m.polygon(orientToward(points, toward), color, layer);

/** A ring of `n` points round (x, z) at radius `r`, height y. */
const ring = (x: number, y: number, z: number, r: number, n: number): Vec3[] => Array.from({ length: n }, (_, k) => [x + Math.cos((k / n) * Math.PI * 2) * r, y, z + Math.sin((k / n) * Math.PI * 2) * r]);

/** A ring deck: its floor round the trunk, the rim, the boards' seams and the braces under it. */
function ringDeck(m: MeshData, d: Deck) {
  const n = 28;
  const t = canopyRules.deck.thick;
  // The floor runs on into the trunk, hidden there: the trunk as drawn tapers inside its collider
  // (`d.bark`), and a floor cut at the collider would leave a gap down to the ground.
  const inner = Math.max(0.25, d.bark * 0.3);
  const topIn = ring(d.x, d.y, d.z, inner, n),
    topOut = ring(d.x, d.y, d.z, d.outer, n),
    lowOut = ring(d.x, d.y - t, d.z, d.outer, n),
    lowIn = ring(d.x, d.y - t, d.z, inner, n);
  for (let k = 0; k < n; k++) {
    const j = (k + 1) % n;
    const a = ((k + 0.5) / n) * Math.PI * 2;
    const out: Vec3 = [d.x + Math.cos(a) * (d.outer + 5), d.y - t / 2, d.z + Math.sin(a) * (d.outer + 5)];
    face(m, [topIn[k], topIn[j], topOut[j], topOut[k]], [d.x, d.y + 50, d.z], k % 2 ? plank : shade(plank, -0.05));
    face(m, [topOut[k], topOut[j], lowOut[j], lowOut[k]], out, plankEdge);
    face(m, [lowOut[k], lowOut[j], lowIn[j], lowIn[k]], [d.x, d.y - 50, d.z], shade(plankEdge, -0.2));
  }
  // Braces from the trunk out under the edge.
  for (let k = 0; k < 6; k++) {
    const a = ((k + 0.5) / 6) * Math.PI * 2;
    const c = Math.cos(a),
      s = Math.sin(a);
    m.cylinder([d.x + c * d.bark * 0.5, d.y - 2.6, d.z + s * d.bark * 0.5], [d.x + c * (d.outer - 0.3), d.y - t, d.z + s * (d.outer - 0.3)], 0.08, 0.08, 5, beam);
    m.cylinder([d.x + c * inner, d.y - t - 0.12, d.z + s * inner], [d.x + c * (d.outer - 0.1), d.y - t - 0.12, d.z + s * (d.outer - 0.1)], 0.07, 0.07, 4, beam);
  }
}

/** A ground deck: a square floor on stilts down to the ground under it. */
function groundDeck(m: MeshData, d: Deck, world: MillValley) {
  const t = canopyRules.deck.thick;
  const c = Math.cos(d.yaw),
    s = Math.sin(d.yaw);
  const at = (a: number, b: number, y: number): Vec3 => [d.x + a * c - b * s, y, d.z + a * s + b * c];
  const h = d.outer;
  const corners: [number, number][] = [
    [-h, -h],
    [h, -h],
    [h, h],
    [-h, h],
  ];
  const top = corners.map(([a, b]) => at(a, b, d.y)),
    low = corners.map(([a, b]) => at(a, b, d.y - t));
  face(m, top, [d.x, d.y + 50, d.z], plank);
  face(m, low, [d.x, d.y - 50, d.z], shade(plankEdge, -0.2));
  for (let k = 0; k < 4; k++) {
    const j = (k + 1) % 4;
    const mid = at((corners[k][0] + corners[j][0]) * 2, (corners[k][1] + corners[j][1]) * 2, d.y - t / 2);
    face(m, [top[k], top[j], low[j], low[k]], mid, plankEdge);
  }
  // The boards' seams across the floor.
  for (let k = 1; k < 9; k++) {
    const a = -h + (k / 9) * 2 * h;
    face(m, [at(a - 0.015, h, d.y + 0.004), at(a + 0.015, h, d.y + 0.004), at(a + 0.015, -h, d.y + 0.004), at(a - 0.015, -h, d.y + 0.004)], [d.x, d.y + 50, d.z], shade(plank, -0.25), 1);
  }
  // Stilts at the corners and the middles of the sides, down to the ground.
  for (const [a, b] of [...corners, [0, -h], [h, 0], [0, h], [-h, 0]] as [number, number][]) {
    const [x, , z] = at(a * 0.95, b * 0.95, 0);
    const ground = world.terrain.heightAt(x, z);
    if (d.y - t - ground > 0.05) m.cylinder([x, ground - 0.3, z], [x, d.y - t, z], 0.11, 0.11, 6, beam);
  }
}

/** The rope rail round a deck: timber posts, and two ropes between them. */
function rail(m: MeshData, course: CanopyLine, d: Deck) {
  const height = canopyRules.deck.rail;
  for (const run of course.railRuns(d, 1.3)) {
    run.forEach((p, i) => {
      m.cylinder([p.x, d.y, p.z], [p.x, d.y + height + 0.05, p.z], 0.06, 0.05, 5, beam);
      const q = run[i + 1];
      if (!q) return;
      for (const y of [0.55, height]) m.cylinder([p.x, d.y + y, p.z], [q.x, d.y + y - 0.03, q.z], 0.022, 0.022, 4, rope);
    });
  }
}

/** A rope ladder from a deck's edge to the ground: two ropes and rungs every 0.4 m. */
function ladder(m: MeshData, d: Deck) {
  const l = d.ladder;
  if (!l) return;
  const side = { x: -l.out.z * 0.25, z: l.out.x * 0.25 };
  const top = l.top.y,
    foot = l.foot.y;
  for (const s of [-1, 1]) m.cylinder([l.foot.x + side.x * s, top, l.foot.z + side.z * s], [l.foot.x + side.x * s, foot, l.foot.z + side.z * s], 0.025, 0.025, 4, rope);
  for (let y = top - 0.35; y > foot + 0.1; y -= 0.4) m.cylinder([l.foot.x - side.x, y, l.foot.z - side.z], [l.foot.x + side.x, y, l.foot.z + side.z], 0.03, 0.03, 4, plank);
  // The hooks over the deck's edge.
  m.cylinder([l.top.x, top + 0.05, l.top.z], [l.foot.x, top + 0.05, l.foot.z], 0.04, 0.04, 4, steel);
}

/** A line: its posts, the cable along its curve, the red sleeve over the braking stretch, and the spring block. */
function cable(m: MeshData, course: CanopyLine, k: number) {
  const l = course.lines[k];
  for (const [p, d] of [
    [l.start, course.decks[l.from]],
    [l.end, course.decks[l.to]],
  ] as const) {
    m.cylinder([p.x, d.y - 0.05, p.z], [p.x, p.y + 0.35, p.z], 0.09, 0.08, 7, steel);
    m.cylinder([p.x, p.y + 0.35, p.z], [p.x, p.y + 0.4, p.z], 0.12, 0.12, 7, shade(steel, -0.2));
  }
  const c = l.cable;
  const flag = c.length - ziplineRules.flag;
  const step = 4;
  for (let s = 0; s < c.length; s += step) {
    const e = Math.min(c.length, s + step);
    const a = c.at(s),
      b = c.at(e);
    m.cylinder([a.x, a.y, a.z], [b.x, b.y, b.z], 0.018, 0.018, 4, cableColor);
  }
  // The braking stretch: a red sleeve, a flag where it starts, and the spring block at its end.
  for (let s = flag; s < c.length - ziplineRules.block; s += 3) {
    const a = c.at(s),
      b = c.at(Math.min(c.length - ziplineRules.block, s + 3));
    m.cylinder([a.x, a.y, a.z], [b.x, b.y, b.z], 0.032, 0.032, 5, red);
  }
  const f = c.at(flag);
  m.polygon([[f.x, f.y - 0.02, f.z], [f.x, f.y - 0.5, f.z], [f.x + 0.25, f.y - 0.26, f.z + 0.25]], red);
  m.polygon([[f.x + 0.25, f.y - 0.26, f.z + 0.25], [f.x, f.y - 0.5, f.z], [f.x, f.y - 0.02, f.z]], red);
  const s0 = c.at(c.length - ziplineRules.block),
    s1 = c.at(c.length - ziplineRules.block + 0.5);
  m.cylinder([s0.x, s0.y, s0.z], [s1.x, s1.y, s1.z], 0.09, 0.09, 7, block);
}

/** The launch deck's sign, CANOPY LINE, on two posts at its back edge, facing the way on. */
function launchSign(m: MeshData, d: Deck) {
  const c = Math.cos(d.yaw),
    s = Math.sin(d.yaw);
  // Back edge (local −a), just inside the rail, turned to face out the back.
  const back = { x: d.x - c * (d.outer - 0.4), z: d.z - s * (d.outer - 0.4) };
  const local = new MeshData();
  const w = 2.6,
    h = 0.6,
    up = 2.2;
  for (const x of [-1.5, 1.5]) local.cylinder([x, 0, 0], [x, up + h / 2 + 0.1, 0], 0.07, 0.07, 5, beam);
  local.box(0, up, 0, w, h, 0.08, { bottom: shade(sign, -0.1), top: sign });
  const face = new MeshData();
  pixelText(face, 'CANOPY LINE', 0, up + 0.12, -0.04, 0.05, carve);
  local.append(face);
  const [backTurn, backSpin] = turn('y', Math.PI);
  local.append(face, backTurn, backSpin);
  // Local −z faces out of the back edge: the way on is at angle yaw + π.
  const out = { x: -c, z: -s };
  const yaw = Math.atan2(-out.x, -out.z);
  const [point, spin] = turn('y', yaw, [back.x, d.y, back.z]);
  m.append(local, point, spin);
}

/**
 * The tiers of a crown: its triangles grouped by the corners they share (each tier a closed form
 * of its own), each with its lowest point.
 */
export function crownTiers(crown: MeshData): { triangles: number[]; low: number }[] {
  const p = crown.positions;
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let r = k;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(k, r);
    return r;
  };
  const key = (v: number) => `${p[v * 3].toFixed(4)},${p[v * 3 + 1].toFixed(4)},${p[v * 3 + 2].toFixed(4)}`;
  const n = crown.triangleCount;
  for (let t = 0; t < n; t++) {
    const ks = [key(t * 3), key(t * 3 + 1), key(t * 3 + 2)];
    for (const k of ks) if (!parent.has(k)) parent.set(k, k);
    for (const k of ks.slice(1)) parent.set(find(k), find(ks[0]));
  }
  const tiers = new Map<string, { triangles: number[]; low: number }>();
  for (let t = 0; t < n; t++) {
    const root = find(key(t * 3));
    let tier = tiers.get(root);
    if (!tier) tiers.set(root, (tier = { triangles: [], low: Infinity }));
    tier.triangles.push(t);
    for (let c = 0; c < 3; c++) tier.low = Math.min(tier.low, p[(t * 3 + c) * 3 + 1]);
  }
  return [...tiers.values()];
}

/**
 * A deck's anchor, drawn as the forest would draw it (the same model, turn and scale), its crown
 * trimmed of every tier reaching below the deck's `crownCut`.
 */
export function anchorModel(d: Deck): MeshData {
  const t = d.anchor!;
  const { trunk, crown } = treeParts(t.kind, t.variant, true);
  const kept = new MeshData();
  const cut = (d.crownCut - (t.y - 0.2)) / t.scale;
  for (const tier of crownTiers(crown)) {
    if (tier.low < cut) continue;
    for (const tri of tier.triangles)
      for (let c = 0; c < 3; c++) {
        const v = tri * 3 + c;
        kept.positions.push(crown.positions[v * 3], crown.positions[v * 3 + 1], crown.positions[v * 3 + 2]);
        kept.normals.push(crown.normals[v * 3], crown.normals[v * 3 + 1], crown.normals[v * 3 + 2]);
        for (let k = 0; k < 4; k++) kept.colors.push(crown.colors[v * 4 + k]);
      }
  }
  const c = Math.cos(t.yaw),
    s = Math.sin(t.yaw);
  // Scaled, then turned about the vertical as the forest's instances are, then placed.
  const point = (q: Vec3): Vec3 => {
    const x = q[0] * t.spread,
      z = q[2] * t.spread;
    return [t.x + x * c + z * s, t.y - 0.2 + q[1] * t.scale, t.z - x * s + z * c];
  };
  const normal = (n: Vec3): Vec3 => {
    const x = n[0] / t.spread,
      y = n[1] / t.scale,
      z = n[2] / t.spread;
    const l = Math.hypot(x, y, z) || 1;
    return [(x * c + z * s) / l, y / l, (-x * s + z * c) / l];
  };
  return new MeshData().append(trunk, point, normal).append(kept, point, normal);
}

/** The Canopy Line, in world coordinates. */
export function canopyLineMesh(course: CanopyLine, world: MillValley): MeshData {
  const m = new MeshData();
  course.decks.forEach((d) => {
    if (d.tree === null) groundDeck(m, d, world);
    else {
      m.append(anchorModel(d));
      ringDeck(m, d);
    }
    rail(m, course, d);
    ladder(m, d);
  });
  course.lines.forEach((_, k) => cable(m, course, k));
  launchSign(m, course.decks[0]);
  return m;
}

/**
 * The trolley you ride under, its origin on the cable and its length along −z: two sheaves on
 * the cable in a red frame, and the strap down to your harness.
 */
export function trolleyModel(): MeshData {
  const m = new MeshData();
  const color: Color = red;
  for (const z of [-0.09, 0.09]) m.cylinder([-0.03, 0.035, z], [0.03, 0.035, z], 0.045, 0.045, 8, block);
  m.box(0, -0.02, 0, 0.07, 0.17, 0.32, { bottom: shade(color, -0.15), top: color });
  m.box(0, -0.13, 0, 0.05, 0.06, 0.08, steel);
  // The strap from the trolley down to the harness at your waist.
  const harness = ziplineRules.hang - 1.05;
  m.box(0, -0.16 - (harness - 0.16) / 2, 0, 0.035, harness - 0.16, 0.06, 0x2b2b2b);
  return m;
}
