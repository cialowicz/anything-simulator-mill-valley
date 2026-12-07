// Duxbury Point Light (specs/03-mill-valley-map.md#duxbury-point-light): a white tower on the
// seaward side of its pad on the bluff, a keeper's cottage on the landward side, both solid.
// The lantern's glow and sweeping beam at night are the engine's (src/engine/lighthouse-light.ts).
import { boxCollider, placeColliders, type Obstacle } from '../physics/world';
import { MeshData, orientToward, turn, type Vec3 } from './lowpoly';

type Point = { x: number; z: number };

export const lighthouseRules = {
  /** How far the tower stands from the pad's middle, toward the sea, m. */
  towerOffset: 8,
  /** The tower's width at its foot and at its top, m. */
  towerBase: 3.2,
  towerTop: 2.4,
  /** From the ground to the gallery under the lantern, m. */
  towerHeight: 16,
  /** The cottage: how far from the pad's middle, how far round from straight landward, its size. */
  cottageOffset: 10,
  cottageTurn: (50 * Math.PI) / 180,
  cottage: { w: 9, d: 6, wall: 3, roof: 2.2 },
  /** One turn of the beam, s. */
  beamPeriod: 10,
};

export interface LighthouseLayout {
  /** The pad's height, where everything stands. */
  base: number;
  tower: Point;
  /** From the pad's middle toward the sea. */
  seaward: Point;
  /** The lantern's middle. */
  lantern: { x: number; y: number; z: number };
  /** The cottage's middle, its turn (its front, local +z, faces the tower) and its corners. */
  cottage: Point & { yaw: number; corners: Point[] };
}

/** Where the tower and cottage stand on a lighthouse's pad: the tower toward the lowest ground round it. */
export function lighthouseLayout(pad: { x: number; z: number; y: number; radius: number }, heightAt: (x: number, z: number) => number): LighthouseLayout {
  const r = lighthouseRules;
  // The mean height 50–110 m out in 24 directions; seaward is the middle of the lowest.
  const means = Array.from({ length: 24 }, (_, k) => {
    const angle = (k / 24) * Math.PI * 2;
    let sum = 0;
    for (const d of [50, 70, 90, 110]) sum += heightAt(pad.x + Math.cos(angle) * d, pad.z + Math.sin(angle) * d);
    return { angle, mean: sum / 4 };
  });
  const lowest = Math.min(...means.map((m) => m.mean));
  const sum = means.filter((m) => m.mean <= lowest + 1).reduce((v, m) => ({ x: v.x + Math.cos(m.angle), z: v.z + Math.sin(m.angle) }), { x: 0, z: 0 });
  const best = { angle: Math.atan2(sum.z, sum.x) };
  const seaward = { x: Math.cos(best.angle), z: Math.sin(best.angle) };
  const tower = { x: pad.x + seaward.x * r.towerOffset, z: pad.z + seaward.z * r.towerOffset };
  const away = best.angle + Math.PI + r.cottageTurn;
  const cottage = { x: pad.x + Math.cos(away) * r.cottageOffset, z: pad.z + Math.sin(away) * r.cottageOffset };
  // Local +z maps to (sin yaw, cos yaw): toward the tower.
  const yaw = Math.atan2(tower.x - cottage.x, tower.z - cottage.z);
  const [at] = turn('y', yaw, [cottage.x, 0, cottage.z]);
  const corners = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([sx, sz]) => {
    const p = at([(sx * r.cottage.w) / 2, 0, (sz * r.cottage.d) / 2]);
    return { x: p[0], z: p[2] };
  });
  return {
    base: pad.y,
    tower,
    seaward,
    lantern: { x: tower.x, y: pad.y + r.towerHeight + 1.25, z: tower.z },
    cottage: { ...cottage, yaw, corners },
  };
}

/** Whether (x, z) is at least `margin` m clear of the tower and the cottage. */
export function lighthouseClear(layout: LighthouseLayout, x: number, z: number, margin: number) {
  const r = lighthouseRules;
  if (Math.hypot(x - layout.tower.x, z - layout.tower.z) < r.towerBase / 2 + margin) return false;
  // Into the cottage's own frame: local +z is (sin yaw, cos yaw), local +x (cos yaw, −sin yaw).
  const { cottage } = layout;
  const dx = x - cottage.x,
    dz = z - cottage.z;
  const lx = dx * Math.cos(cottage.yaw) - dz * Math.sin(cottage.yaw),
    lz = dx * Math.sin(cottage.yaw) + dz * Math.cos(cottage.yaw);
  return Math.abs(lx) > r.cottage.w / 2 + margin || Math.abs(lz) > r.cottage.d / 2 + margin;
}

/** The tower and the cottage, solid to people and cars. */
export function lighthouseObstacles(layout: LighthouseLayout): Obstacle[] {
  const r = lighthouseRules;
  const { tower, cottage, base } = layout;
  return [
    { x: tower.x, z: tower.z, radius: r.towerBase / 2 + 0.1, height: base + r.towerHeight + 3.5 },
    ...placeColliders([boxCollider(0, 0, r.cottage.w, r.cottage.d, r.cottage.wall + r.cottage.roof)], cottage.x, cottage.z, cottage.yaw, base),
  ];
}

const white = 0xf2f0ea,
  plinth = 0x9d9a93,
  iron = 0x2a2c2e,
  glass = 0xbcd3da,
  red = 0xa3271f,
  clapboard = 0xeeebe2,
  roofing = 0x8e2f27,
  trim = 0x3b3f44,
  brick = 0x8a5040;

/** The lighthouse drawn: tower, gallery, lantern and roof, and the keeper's cottage. */
export function lighthouseMesh(layout: LighthouseLayout) {
  const r = lighthouseRules;
  const { tower, base, cottage } = layout;
  const m = new MeshData();
  const at = (y: number): Vec3 => [tower.x, base + y, tower.z];
  const top = r.towerHeight;
  m.cylinder(at(-0.6), at(0.5), r.towerBase / 2 + 0.6, r.towerBase / 2 + 0.6, 12, plinth);
  m.cylinder(at(0.5), at(top), r.towerBase / 2, r.towerTop / 2, 12, white);
  // The gallery and its rail, the lantern room, its roof and vent ball.
  m.cylinder(at(top), at(top + 0.25), r.towerTop / 2 + 0.7, r.towerTop / 2 + 0.7, 12, iron);
  m.cylinder(at(top + 0.95), at(top + 1.05), r.towerTop / 2 + 0.65, r.towerTop / 2 + 0.65, 12, iron);
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2,
      rr = r.towerTop / 2 + 0.65;
    m.box(tower.x + Math.cos(a) * rr, base + top + 0.6, tower.z + Math.sin(a) * rr, 0.06, 0.8, 0.06, iron);
  }
  m.cylinder(at(top + 0.25), at(top + 0.55), 1.05, 1.05, 8, iron);
  m.cylinder(at(top + 0.55), at(top + 2.25), 1.0, 1.0, 8, glass);
  m.cone(at(top + 2.25), at(top + 3.3), 1.25, 8, red);
  m.blob(tower.x, base + top + 3.45, tower.z, 0.22, 0.22, 0.22, iron, 4);
  // A door and two windows on the landward face, toward the cottage.
  const toward = Math.atan2(cottage.x - tower.x, cottage.z - tower.z);
  const [face, spin] = turn('y', toward, [tower.x, base, tower.z]);
  const front = new MeshData();
  front.box(0, 1.1, r.towerBase / 2 - 0.02, 0.9, 2.0, 0.12, trim);
  front.box(0, 6.5, r.towerBase / 2 - 0.13, 0.5, 0.8, 0.12, trim);
  front.box(0, 11.5, r.towerTop / 2 + 0.12, 0.5, 0.8, 0.12, trim);
  m.append(front, face, spin);

  // The keeper's cottage: walls, a gabled roof along its length, a chimney, a door and windows
  // on its front, which faces the tower.
  const { w, d, wall, roof } = r.cottage;
  const house = new MeshData();
  house.box(0, -0.3 + (wall + 0.3) / 2, 0, w, wall + 0.3, d, clapboard);
  const o = 0.4,
    e = wall;
  const ridge: Vec3[] = [
    [-w / 2 - o, e + roof, 0],
    [w / 2 + o, e + roof, 0],
  ];
  // Each slope, from the eave up to the ridge, and the gable ends, facing out.
  const out = (points: Vec3[], toward: Vec3) => orientToward(points, toward);
  house.polygon(out([[-w / 2 - o, e - 0.2, d / 2 + o], [w / 2 + o, e - 0.2, d / 2 + o], ridge[1], ridge[0]], [0, e + 40, d + 40]), roofing);
  house.polygon(out([[w / 2 + o, e - 0.2, -d / 2 - o], [-w / 2 - o, e - 0.2, -d / 2 - o], ridge[0], ridge[1]], [0, e + 40, -d - 40]), roofing);
  house.polygon(out([[w / 2, e, d / 2], [w / 2, e, -d / 2], [w / 2, e + roof - 0.15, 0]], [w + 40, e + 1, 0]), clapboard);
  house.polygon(out([[-w / 2, e, -d / 2], [-w / 2, e, d / 2], [-w / 2, e + roof - 0.15, 0]], [-w - 40, e + 1, 0]), clapboard);
  house.box(w / 4, e + roof * 0.75, -d / 6, 0.7, roof + 0.6, 0.7, brick);
  house.box(0, 1.05, d / 2 + 0.03, 1.0, 2.1, 0.08, trim);
  for (const x of [-w / 3, w / 3]) house.box(x, 1.6, d / 2 + 0.03, 1.1, 1.0, 0.08, trim);
  for (const x of [-w / 4, w / 4]) house.box(x, 1.6, -d / 2 - 0.03, 1.1, 1.0, 0.08, trim);
  const [place, rotate] = turn('y', cottage.yaw, [cottage.x, base, cottage.z]);
  m.append(house, place, rotate);
  return m;
}

/** The beam's heading at time `t` s: once round every `beamPeriod` s. */
export function beamYaw(t: number) {
  const p = lighthouseRules.beamPeriod;
  return (((t % p) + p) % p) * ((Math.PI * 2) / p);
}
