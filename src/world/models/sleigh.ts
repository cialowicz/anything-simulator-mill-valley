// Santa's sleigh (specs/48-seasons.md#the-sleigh): a wooden sleigh with a gold-trimmed red body,
// a seat for two, a sack of presents behind it and gold runners, pulled by eight reindeer in
// pairs on long traces out ahead, and strung with colored holiday bulbs that glow at night. Plane model frame: facing −z, the origin on the ground under the
// center of gravity.
import { MeshData } from '../lowpoly';
import { bulbGlow, holidayRules } from '../holiday-lights';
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
  // Six-sided chest and haunches narrow towards the neck and pale rump.
  const torso = (z: number, w: number, low: number, high: number): Vec3[] => [
    [-w * 0.68, low, z],
    [w * 0.68, low, z],
    [w, high - 0.12, z],
    [w * 0.57, high, z],
    [-w * 0.57, high, z],
    [-w, high - 0.12, z],
  ];
  m.tube(
    [torso(-0.58, 0.18, 0.72, 1.28), torso(0.08, 0.21, 0.78, 1.17), torso(0.49, 0.22, 0.72, 1.2), torso(0.64, 0.13, 0.86, 1.11)],
    (segment, side) => (segment === 3 || (side === 0 && segment >= 0) ? pale : fur),
  );
  const neck = (y: number, z: number, w: number, d: number): Vec3[] => [
    [-w, y, z - d],
    [w, y, z - d],
    [w, y, z + d],
    [-w, y, z + d],
  ];
  m.tube([neck(1, -0.38, 0.17, 0.2), neck(1.56, -0.69, 0.09, 0.11)], fur);
  const head = (z: number, y: number, w: number, h: number): Vec3[] => [
    [-w, y - h, z],
    [w, y - h, z],
    [w, y + h, z],
    [-w, y + h, z],
  ];
  m.tube([head(-1.04, 1.51, 0.065, 0.05), head(-0.76, 1.59, 0.12, 0.13), head(-0.58, 1.58, 0.09, 0.11)], (segment) =>
    segment === -1 ? dark : fur,
  );
  for (const s of [-1, 1]) {
    const eye: Vec3[] = [
      [s * 0.117, 1.61, -0.81],
      [s * 0.124, 1.64, -0.77],
      [s * 0.125, 1.6, -0.76],
    ];
    m.polygon(s > 0 ? eye : eye.reverse(), dark);
    m.cylinder([s * 0.08, 1.62, -0.64], [s * 0.22, 1.73, -0.52], 0.055, 0.006, 3, fur);
    m.cylinder([s * 0.18, 1.84, -0.73], [s * 0.14, 1.99, -0.84], 0.02, 0.008, 3, antler);
    m.cylinder([s * 0.08, 1.7, -0.75], [s * 0.32, 2.05, -0.7], 0.025, 0.02, 4, antler);
    m.cylinder([s * 0.24, 1.92, -0.71], [s * 0.3, 2.1, -0.9], 0.02, 0.015, 4, antler);
  }
  // A collar with a bell.
  m.tube([neck(1.24, -0.51, 0.15, 0.18), neck(1.32, -0.56, 0.14, 0.17)], 0xbd2422);
  m.box(0, 1.21, -0.7, 0.08, 0.08, 0.08, gold);
  return m;
}

/** One leg, hanging from its hip at the origin down to the hoof: furred, with a dark hoof. */
export function reindeerLeg(): MeshData {
  const m = new MeshData();
  m.box(0, -0.34, 0, 0.068, 0.68, 0.08, fur, [1.9, 2]);
  m.box(0, -0.72, 0, 0.1, 0.08, 0.11, dark);
  return m;
}

export function sleighModel(spec: PlaneSpec, harnessed = true): VehicleModel {
  const body = new MeshData();
  // The sleigh: its back at the spec's tail, about 3 m long.
  const back = 1.6,
    front = back - 3.0;
  // Runners: long gold rails on posts, curling up at the front.
  for (const s of [-1, 1]) {
    const x = s * 0.8;
    // Sweep the rectangular rail around a half circle into a returned tip.
    const rail = (z: number, y: number, a: number): Vec3[] =>
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([u, v]) => [x + u * 0.045, y + v * 0.05 * Math.cos(a), z + v * 0.05 * Math.sin(a)]);
    const rings = [rail(back, 0.05, 0)];
    for (let i = 0; i <= 5; i++) {
      const a = (i * Math.PI) / 4;
      rings.push(rail(front + 0.25 - 0.26 * Math.sin(a), 0.33 - 0.28 * Math.cos(a), a));
    }
    body.tube(rings, gold);
    for (const z of [front + 0.6, back - 0.4]) body.cylinder([x, 0.07, z], [x * 0.76, 0.67, z], 0.043, 0.04, 4, gold);
  }
  // The body: a red tub, taller at the back, with a gold rim, and a scrolled front.
  // A continuous rolled lip follows the dipped sides up to the high back.
  const section = (z: number, w: number, bottom: number, top: number): Vec3[] => [
    [-w * 0.86, bottom, z],
    [w * 0.86, bottom, z],
    [w, top - 0.065, z],
    [w, top, z],
    [-w, top, z],
    [-w, top - 0.065, z],
  ];
  body.tube(
    [
      section(front + 0.16, 0.59, 0.9, 1.3),
      section(front + 0.45, 0.76, 0.57, 1.24),
      section(front + 0.88, 0.78, 0.46, 1.15),
      section(back - 1.0, 0.78, 0.46, 1.15),
      section(back - 0.52, 0.77, 0.48, 1.32),
      section(back - 0.08, 0.73, 0.66, 1.64),
    ],
    (_, side) => (side === 2 || side === 4 ? gold : spec.paint),
  );
  body.cylinder([-0.61, 1.25, front + 0.16], [0.61, 1.25, front + 0.16], 0.1, 0.1, 8, gold);
  // The seat for two, and the sack of presents behind it.
  body.box(0, 1.25, back - 0.75, 1.3, 0.18, 0.6, seat);
  body.box(0, 1.6, back - 0.5, 1.3, 0.5, 0.15, seat);
  body.blob(0, 1.82, back - 0.25, 0.6, 0.43, 0.39, 0x984727, 6);
  for (const [dx, c] of [
    [-0.35, 0x2f7d3a],
    [0.05, 0xd9a830],
    [0.35, 0x3d6fd6],
  ] as const)
    body.box(dx, 2.15, back - 0.25, 0.25, 0.22, 0.25, c);
  // The traces: two long lines out to the team, and the four pairs of reindeer (drawn on their own, to gallop).
  const teamBack = front - 1.0;
  if (harnessed) for (const s of [-1, 1]) body.box(s * 0.35, 1.0, (teamBack + front) / 2 - 3.5, 0.03, 0.03, 8.2, dark);
  const deer: Vec3[] = [];
  for (let pair = 0; harnessed && pair < 4; pair++) {
    const z = teamBack - 0.4 - pair * 2.0;
    for (const s of [-1, 1]) deer.push([s * 0.45, 0, z]);
  }
  const { lamps, halos } = sleighLights(body, front, back, teamBack, deer);
  const wheel = wheelMesh(spec.wheelRadius, 0.05, gold);
  return {
    body,
    wheel,
    wheels: [],
    lamps,
    halos,
    seat: [0, 1.25, back - 0.75],
    team: harnessed ? { body: reindeerBody(), leg: reindeerLeg(), deer, hips: reindeerHips } : undefined,
  };
}

/**
 * Holiday bulbs, the houses' colors in turn: down both sides along the gold rim, across the
 * back and the front scroll, and hanging from the traces between the reindeer. By day each is a
 * colored bulb on `body`; at night the vehicle's `lamps` light them and its `halos` glow round them.
 */
function sleighLights(body: MeshData, front: number, back: number, teamBack: number, deer: Vec3[]) {
  const lamps = new MeshData(),
    halos = new MeshData();
  const bulbs: { at: Vec3; ax: number; az: number }[] = [];
  // Along each side of the rim, facing out.
  for (const s of [-1, 1])
    for (let z = front + 0.65; z <= back - 0.05; z += 0.24)
      bulbs.push({ at: [s * 0.785, 1.08 + Math.max(0, z - 0.68) * 0.54, z], ax: 0, az: 1 });
  // Across the raised back and the front scroll.
  for (let x = -0.66; x <= 0.67; x += 0.22) bulbs.push({ at: [x, 1.5, back - 0.07], ax: 1, az: 0 });
  for (let x = -0.5; x <= 0.51; x += 0.25) bulbs.push({ at: [x, 1.12, front + 0.14], ax: 1, az: 0 });
  // Hanging under the traces, where no reindeer stands (each reaches 0.6 m behind its hooves' middle and 1.05 m ahead).
  const clear = (z: number) => deer.every((d) => z > d[2] + 0.65 || z < d[2] - 1.1);
  for (const s of [-1, 1])
    for (let z = front - 0.15; z >= teamBack - 7.5; z -= 0.3)
      if (deer.length && clear(z)) bulbs.push({ at: [s * 0.35, 0.95, z], ax: 0, az: 1 });
  bulbs.forEach(({ at, ax, az }, i) => {
    const color = holidayRules.colors[i % holidayRules.colors.length];
    const [x, y, z] = at;
    const ring: Vec3[] = [
      [x + 0.04, y - 0.04, z],
      [x, y - 0.04, z + 0.04],
      [x - 0.04, y - 0.04, z],
      [x, y - 0.04, z - 0.04],
    ];
    for (let j = 0; j < 4; j++) {
      const a = ring[j],
        b = ring[(j + 1) % 4];
      body.polygon([[x, y, z], b, a], color);
      body.polygon([[x, y - 0.08, z], a, b], color);
    }
    lamps.box(at[0], at[1] - 0.04, at[2], 0.08, 0.08, 0.08, color);
    bulbGlow(halos, at[0], at[1], at[2], 0.3, color, ax, az);
  });
  return { lamps, halos };
}
