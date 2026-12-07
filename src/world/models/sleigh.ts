// Santa's sleigh (specs/48-seasons.md#the-sleigh): a wooden sleigh with a gold-trimmed red body,
// a seat for two, a sack of presents behind it and gold runners, pulled by eight reindeer in
// pairs on long traces out ahead, and strung with colored holiday bulbs that glow at night. Plane model frame: facing −z, the origin on the ground under the
// center of gravity.
import { MeshData } from '../lowpoly';
import { bulbGlow, holidayRules } from '../holiday-lights';
import type { PlaneSpec } from '../../gameplay/vehicles';
import type { Vec3 } from '../lowpoly';
import type { TeamLink, VehicleModel } from './types';
import { wheelMesh } from './vehicles';

const gold = 0xd9a830;
const seat = 0x6b1414;
const fur = 0x7a5232;
const pale = 0xe8dcc4;
const antler = 0xcdb89a;
const dark = 0x2a2420;

/** Where a reindeer's legs hang from (its frame, facing −z): left hind, right hind, left fore, right fore. */
export const reindeerHips: Vec3[] = [
  [-0.16, 0.76, 0.52],
  [0.16, 0.76, 0.52],
  [-0.16, 0.76, -0.4],
  [0.16, 0.76, -0.4],
];

/** A reindeer without its legs, facing −z, its hooves' middle at the origin: drawn with `reindeerLeg`s swinging at `reindeerHips`. */
export function reindeerBody(): MeshData {
  const m = new MeshData();
  // Drawn to its sheet (specs/50-vehicle-silhouettes.md#closer-fit): a deep, round barrel on a
  // level back, the brisket out ahead of the forelegs under an upright neck, and a pale rump.
  const torso = (z: number, w: number, low: number, high: number): Vec3[] => [
    [-w * 0.62, low, z],
    [w * 0.62, low, z],
    [w, low + (high - low) * 0.45, z],
    [w * 0.8, high - 0.05, z],
    [w * 0.4, high, z],
    [-w * 0.4, high, z],
    [-w * 0.8, high - 0.05, z],
    [-w, low + (high - low) * 0.45, z],
  ];
  m.tube(
    [
      torso(-0.78, 0.12, 0.92, 1.16),
      torso(-0.62, 0.23, 0.74, 1.24),
      torso(-0.3, 0.29, 0.68, 1.22),
      torso(0.15, 0.3, 0.68, 1.2),
      torso(0.45, 0.28, 0.74, 1.21),
      torso(0.6, 0.2, 0.84, 1.16),
      torso(0.7, 0.08, 0.95, 1.08),
    ],
    (segment, side) => (segment >= 5 || (side === 0 && segment >= 0) ? pale : fur),
  );
  // The neck, upright from the shoulders with a pale ruff down its front, and the head.
  const neck = (y: number, z: number, w: number, d: number): Vec3[] => [
    [-w, y, z - d],
    [w, y, z - d],
    [w, y, z + d],
    [-w, y, z + d],
  ];
  m.tube([neck(1.02, -0.56, 0.17, 0.22), neck(1.3, -0.62, 0.13, 0.16), neck(1.56, -0.66, 0.09, 0.1)], (_, side) => (side === 3 ? pale : fur));
  const head = (z: number, y: number, w: number, h: number): Vec3[] => [
    [-w, y - h, z],
    [w, y - h, z],
    [w, y + h, z],
    [-w, y + h, z],
  ];
  m.tube([head(-1.04, 1.48, 0.065, 0.06), head(-0.8, 1.56, 0.11, 0.12), head(-0.6, 1.6, 0.1, 0.1)], (segment) =>
    segment === -1 ? dark : fur,
  );
  for (const s of [-1, 1]) {
    const eye: Vec3[] = [
      [s * 0.107, 1.6, -0.8],
      [s * 0.114, 1.63, -0.76],
      [s * 0.115, 1.59, -0.75],
    ];
    m.polygon(s > 0 ? eye : eye.reverse(), dark);
    // The ears, broad leaves out to the side.
    m.cylinder([s * 0.08, 1.66, -0.62], [s * 0.27, 1.72, -0.58], 0.07, 0.01, 3, fur);
    // The antlers: each beam sweeps up, out and back from the brow, its tines standing up off
    // it, and a brow tine forward over the face.
    const beam: Vec3[] = [
      [s * 0.06, 1.7, -0.64],
      [s * 0.22, 1.84, -0.55],
      [s * 0.36, 1.97, -0.43],
      [s * 0.44, 2.1, -0.26],
    ];
    for (let k = 0; k < 3; k++) m.cylinder(beam[k], beam[k + 1], 0.03 - k * 0.004, 0.026 - k * 0.004, 3, antler);
    m.cylinder([s * 0.1, 1.73, -0.62], [s * 0.08, 1.86, -0.78], 0.02, 0.008, 3, antler);
    m.cylinder(beam[1], [s * 0.2, 2.02, -0.6], 0.02, 0.008, 3, antler);
    m.cylinder(beam[2], [s * 0.32, 2.1, -0.5], 0.02, 0.008, 3, antler);
    m.cylinder(beam[2], [s * 0.46, 2.04, -0.46], 0.018, 0.008, 3, antler);
  }
  // A short pale tail, a collar with a bell.
  m.cylinder([0, 1.1, 0.68], [0, 1.02, 0.78], 0.06, 0.02, 3, pale);
  m.tube([neck(1.24, -0.6, 0.15, 0.18), neck(1.32, -0.62, 0.14, 0.17)], 0xbd2422);
  m.box(0, 1.2, -0.8, 0.08, 0.08, 0.08, gold);
  return m;
}

/** One leg, hanging from its hip at the origin down to the hoof: a furred thigh tapering to a slim cannon, and a dark hoof. */
export function reindeerLeg(): MeshData {
  const m = new MeshData();
  const ring = (y: number, w: number, d: number): Vec3[] => [
    [-w, y, -d],
    [w, y, -d],
    [w, y, d],
    [-w, y, d],
  ];
  m.tube([ring(0.02, 0.095, 0.14), ring(-0.3, 0.065, 0.085), ring(-0.66, 0.042, 0.05)], fur);
  m.box(0, -0.72, 0, 0.1, 0.08, 0.11, dark);
  return m;
}

export function sleighModel(spec: PlaneSpec, harnessed = true): VehicleModel {
  const body = new MeshData();
  // The sleigh (drawn to its sheet, specs/50-vehicle-silhouettes.md#closer-fit): its back at the
  // spec's tail, about 3 m long from the runners' curls.
  const back = 1.6,
    front = back - 3.0;
  // Runners: gold rails close under the tub on short posts, rolled up at the front into a curl.
  const runner = 0.57;
  for (const s of [-1, 1]) {
    const x = s * runner;
    // Sweep the rectangular rail around the curl, its radius shrinking as it rolls in.
    const rail = (z: number, y: number, a: number): Vec3[] =>
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([u, v]) => [x + u * 0.045, y + v * 0.055 * Math.cos(a), z + v * 0.055 * Math.sin(a)]);
    // From the back's little upturn, forward along the ground, into the curl.
    const rings = [rail(back - 0.02, 0.1, -0.6), rail(back - 0.08, 0.055, 0)];
    const cz = front + 0.29,
      cy = 0.36;
    for (let i = 0; i <= 9; i++) {
      const a = (i * 1.75 * Math.PI) / 9;
      const R = 0.31 - 0.18 * (i / 9);
      rings.push(rail(cz - R * Math.sin(a), cy - R * Math.cos(a), a));
    }
    body.tube(rings, gold);
    // The posts up to the tub, each with a scrolled brace.
    for (const z of [front + 0.8, back - 1.2, back - 0.45]) {
      body.cylinder([x, 0.08, z], [x * 1.02, 0.42, z], 0.04, 0.04, 4, gold);
      body.cylinder([x, 0.1, z + 0.22], [x * 1.01, 0.36, z + 0.02], 0.025, 0.025, 4, gold);
    }
  }
  // The body: a round-bellied red tub, its widest at the gold rim, high and curled at the front
  // dash and at the back, low between them where you step in.
  const tub = (z: number, w: number, bottom: number, top: number): Vec3[] => {
    const h = top - bottom;
    const left: Vec3[] = [
      [-w * 0.62, bottom, z],
      [-w * 0.88, bottom + 0.22 * h, z],
      [-w * 0.98, bottom + 0.55 * h, z],
      [-w, top - 0.07, z],
      [-w, top, z],
    ];
    return [...left, ...left.map(([x, y]): Vec3 => [-x, y, z]).reverse()];
  };
  const stations: [number, number, number, number][] = [
    [front + 0.33, 0.5, 0.9, 1.4],
    [front + 0.5, 0.7, 0.5, 1.42],
    [front + 0.68, 0.8, 0.38, 1.25],
    [front + 0.92, 0.85, 0.34, 1.0],
    [back - 1.62, 0.86, 0.34, 0.99],
    [back - 1.25, 0.86, 0.34, 1.2],
    [back - 0.95, 0.85, 0.34, 1.55],
    [back - 0.5, 0.83, 0.38, 1.68],
    [back - 0.27, 0.78, 0.55, 1.72],
    [back - 0.12, 0.7, 0.98, 1.74],
  ];
  body.tube(
    stations.map(([z, w, b, t]) => tub(z, w, b, t)),
    // The gold rim down each side; across the top, the tub's shadowed inside.
    (_, side) => (side === 3 || side === 5 ? gold : side === 4 ? 0x5a1212 : spec.paint),
  );
  // The gold rolls across the front dash and along the top of the back.
  body.cylinder([-0.52, 1.4, front + 0.28], [0.52, 1.4, front + 0.28], 0.1, 0.1, 8, gold);
  body.cylinder([-0.7, 1.75, back - 0.1], [0.7, 1.75, back - 0.1], 0.08, 0.08, 8, gold);
  // The seat for two, and the sack of presents behind it.
  body.box(0, 1.25, back - 0.75, 1.3, 0.18, 0.6, seat);
  body.box(0, 1.6, back - 0.5, 1.3, 0.5, 0.15, seat);
  body.blob(0, 1.82, back - 0.32, 0.55, 0.44, 0.42, 0x984727, 6);
  for (const [dx, c] of [
    [-0.33, 0x2f7d3a],
    [0.04, 0xd9a830],
    [0.34, 0x3d6fd6],
  ] as const)
    body.box(dx, 2.15, back - 0.32, 0.25, 0.22, 0.25, c);
  // The traces: two long lines out to the team, and the four pairs of reindeer (drawn on their own, to gallop).
  const teamBack = front - 1.0;
  const deer: Vec3[] = [];
  for (let pair = 0; harnessed && pair < 4; pair++) {
    const z = teamBack - 0.4 - pair * 2.0;
    for (const s of [-1, 1]) deer.push([s * 0.45, 0, z]);
  }
  // Hitched in a chain to bend as the sleigh turns: a link for each pair, the first from the
  // traces' start, the rest from the gap ahead of the pair behind (each reindeer reaches 0.6 m
  // behind its hooves' middle and 1.05 m ahead). Each link carries its stretch of the traces.
  const traces = { start: front + 0.1, end: front - 8.1 };
  const links: TeamLink[] = [];
  for (let k = 0; k * 2 < deer.length; k++)
    links.push({ hitch: [0, 1.0, k ? deer[2 * k][2] + 0.775 : traces.start], deer: [2 * k, 2 * k + 1], traces: new MeshData(), lamps: new MeshData(), halos: new MeshData() });
  links.forEach((link, k) => {
    const from = link.hitch[2],
      to = links[k + 1]?.hitch[2] ?? traces.end;
    for (const s of [-1, 1]) link.traces.box(s * 0.35, 1.0, (from + to) / 2, 0.03, 0.03, from - to, dark);
  });
  const { lamps, halos } = sleighLights(body, front, back, teamBack, deer, links);
  const wheel = wheelMesh(spec.wheelRadius, 0.05, gold);
  return {
    body,
    wheel,
    wheels: [],
    lamps,
    halos,
    seat: [0, 1.25, back - 0.75],
    team: harnessed ? { body: reindeerBody(), leg: reindeerLeg(), deer, hips: reindeerHips, links } : undefined,
  };
}

/**
 * Holiday bulbs, the houses' colors in turn: down both sides along the gold rim, across the
 * back and the front scroll, and hanging from the traces between the reindeer. By day each is a
 * colored bulb on `body`; at night the vehicle's `lamps` light them and its `halos` glow round them.
 * Those on the traces are their team link's, on its `traces`, `lamps` and `halos`.
 */
function sleighLights(body: MeshData, front: number, back: number, teamBack: number, deer: Vec3[], links: TeamLink[]) {
  // The rim's height along the sides, as the tub's stations have it.
  const rim: [number, number][] = [
    [front + 0.68, 1.25],
    [front + 0.92, 1.0],
    [back - 1.62, 0.99],
    [back - 1.25, 1.2],
    [back - 0.95, 1.55],
    [back - 0.5, 1.68],
  ];
  const rimAt = (z: number) => {
    for (let i = 1; i < rim.length; i++)
      if (z <= rim[i][0]) return rim[i - 1][1] + ((rim[i][1] - rim[i - 1][1]) * (z - rim[i - 1][0])) / (rim[i][0] - rim[i - 1][0]);
    return rim[rim.length - 1][1];
  };
  const lamps = new MeshData(),
    halos = new MeshData();
  const bulbs: { at: Vec3; ax: number; az: number; link?: TeamLink }[] = [];
  // Along each side of the rim, facing out.
  for (const s of [-1, 1])
    for (let z = front + 0.65; z <= back - 0.3; z += 0.24) bulbs.push({ at: [s * 0.865, rimAt(z) - 0.1, z], ax: 0, az: 1 });
  // Across the raised back and the front dash.
  for (let x = -0.55; x <= 0.56; x += 0.22) bulbs.push({ at: [x, 1.58, back - 0.1], ax: 1, az: 0 });
  for (let x = -0.4; x <= 0.41; x += 0.2) bulbs.push({ at: [x, 1.22, front + 0.3], ax: 1, az: 0 });
  // Hanging under the traces, where no reindeer stands (each reaches 0.6 m behind its hooves' middle at the traces' height, its tail above them, and 1.05 m ahead).
  const clear = (z: number) => deer.every((d) => z > d[2] + 0.65 || z < d[2] - 1.1);
  for (const s of [-1, 1])
    for (let z = front - 0.15; z >= teamBack - 7.5; z -= 0.3)
      if (deer.length && clear(z)) bulbs.push({ at: [s * 0.35, 0.95, z], ax: 0, az: 1, link: links.filter((l) => l.hitch[2] >= z).pop() ?? links[0] });
  bulbs.forEach(({ at, ax, az, link }, i) => {
    const day = link?.traces ?? body,
      lit = link?.lamps ?? lamps,
      glow = link?.halos ?? halos;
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
      day.polygon([[x, y, z], b, a], color);
      day.polygon([[x, y - 0.08, z], a, b], color);
    }
    lit.box(at[0], at[1] - 0.04, at[2], 0.08, 0.08, 0.08, color);
    bulbGlow(glow, at[0], at[1], at[2], 0.3, color, ax, az);
  });
  return { lamps, halos };
}
