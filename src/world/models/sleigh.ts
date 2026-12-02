// Santa's sleigh (specs/48-seasons.md#the-sleigh): a wooden sleigh with a gold-trimmed red body,
// a seat for two, a sack of presents behind it and gold runners, pulled by eight reindeer in
// pairs on long traces out ahead. Plane model frame: facing −z, the origin on the ground under the
// center of gravity.
import { MeshData } from '../lowpoly';
import type { PlaneSpec } from '../../gameplay/vehicles';
import type { Vec3 } from '../lowpoly';
import type { VehicleModel } from './types';
import { wheelMesh } from './vehicles';

const gold = 0xd9a830;
const seat = 0x6b1414;
const fur = 0x7a5232;
const pale = 0xe8dcc4;
const antler = 0xcdb89a;
const dark = 0x2a2420;

/** Where a reindeer's legs hang from (its frame, facing −z): left hind, right hind, left fore, right fore. */
export const reindeerHips: Vec3[] = [
  [-0.13, 0.76, 0.45],
  [0.13, 0.76, 0.45],
  [-0.13, 0.76, -0.45],
  [0.13, 0.76, -0.45],
];

/** A reindeer without its legs, facing −z, its hooves' middle at the origin: drawn with `reindeerLeg`s swinging at `reindeerHips`. */
export function reindeerBody(): MeshData {
  const m = new MeshData();
  m.box(0, 1.0, 0, 0.42, 0.5, 1.2, fur);
  // A pale belly and rump.
  m.box(0, 0.8, 0.05, 0.36, 0.12, 1.0, pale);
  // Neck and head, held high, and the antlers.
  m.box(0, 1.35, -0.6, 0.22, 0.5, 0.25, fur, [0.8, 0.9]);
  m.box(0, 1.58, -0.82, 0.22, 0.24, 0.4, fur, [0.8, 0.8]);
  for (const s of [-1, 1]) {
    m.cylinder([s * 0.08, 1.7, -0.75], [s * 0.32, 2.05, -0.7], 0.025, 0.02, 4, antler);
    m.cylinder([s * 0.24, 1.92, -0.71], [s * 0.3, 2.1, -0.9], 0.02, 0.015, 4, antler);
  }
  // A collar with a bell.
  m.box(0, 1.18, -0.5, 0.3, 0.1, 0.1, 0x8b1a1a);
  m.box(0, 1.08, -0.56, 0.08, 0.08, 0.08, gold);
  return m;
}

/** One leg, hanging from its hip at the origin down to the hoof: furred, with a dark hoof. */
export function reindeerLeg(): MeshData {
  const m = new MeshData();
  m.box(0, -0.34, 0, 0.09, 0.68, 0.1, fur);
  m.box(0, -0.72, 0, 0.1, 0.08, 0.11, dark);
  return m;
}

export function sleighModel(spec: PlaneSpec): VehicleModel {
  const body = new MeshData();
  // The sleigh: its back at the spec's tail, about 3 m long.
  const back = 1.6,
    front = back - 3.0;
  // Runners: long gold rails on posts, curling up at the front.
  for (const s of [-1, 1]) {
    const x = s * 0.8;
    body.box(x, 0.04, (front + back) / 2 + 0.2, 0.08, 0.08, back - front - 0.4, gold);
    body.box(x, 0.3, front + 0.05, 0.08, 0.5, 0.08, gold);
    body.box(x, 0.5, front + 0.15, 0.08, 0.08, 0.3, gold);
    for (const z of [front + 0.6, back - 0.4]) body.box(x, 0.25, z, 0.06, 0.42, 0.06, gold);
  }
  // The body: a red tub, taller at the back, with a gold rim, and a scrolled front.
  body.box(0, 0.85, (front + back) / 2 + 0.3, 1.5, 0.7, back - front - 0.6, spec.paint);
  body.box(0, 1.35, back - 0.55, 1.5, 0.4, 0.9, spec.paint);
  body.box(0, 0.95, front + 0.35, 1.3, 0.55, 0.3, spec.paint, [0.9, 0.6]);
  body.box(0, 1.22, (front + back) / 2 + 0.3, 1.56, 0.05, back - front - 0.6, gold);
  // The seat for two, and the sack of presents behind it.
  body.box(0, 1.25, back - 0.75, 1.3, 0.18, 0.6, seat);
  body.box(0, 1.6, back - 0.5, 1.3, 0.5, 0.15, seat);
  body.box(0, 1.85, back - 0.15, 1.0, 0.7, 0.6, 0x8a2a1e, [0.7, 0.6]);
  for (const [dx, c] of [[-0.35, 0x2f7d3a], [0.05, 0xd9a830], [0.35, 0x3d6fd6]] as const) body.box(dx, 2.15, back - 0.25, 0.25, 0.22, 0.25, c);
  // The traces: two long lines out to the team, and the four pairs of reindeer (drawn on their own, to gallop).
  const teamBack = front - 1.0;
  for (const s of [-1, 1]) body.box(s * 0.35, 1.0, (teamBack + front) / 2 - 3.5, 0.03, 0.03, 8.2, dark);
  const deer: Vec3[] = [];
  for (let pair = 0; pair < 4; pair++) {
    const z = teamBack - 0.4 - pair * 2.0;
    for (const s of [-1, 1]) deer.push([s * 0.45, 0, z]);
  }
  const wheel = wheelMesh(spec.wheelRadius, 0.05, gold);
  return { body, wheel, wheels: [], seat: [0, 1.25, back - 0.75], team: { body: reindeerBody(), leg: reindeerLeg(), deer, hips: reindeerHips } };
}
