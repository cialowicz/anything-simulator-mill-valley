// Each car's own close-up body (specs/50-vehicle-silhouettes.md#detailed-bodies): what its shape
// needs beyond its profile, its lamps, grille, bumpers and trim, and its wheels. Lengths and heights
// are read off its sheet in docs/vehicle-references; those along the car count from its nose.
import type { CarSpec, CarStyle } from '../../gameplay/vehicles';
import { MeshData, shade, type Color, type Vec3 } from '../lowpoly';
import { along, amber, black, CloseKit, closeWheel, dark, face, kept, lerp, pieces, plastic, red, silver, skin, type Design, type P2, type WheelLook } from './close-kit';
import { exhaustTips } from './rally-cars';
import type { VehicleModel } from './types';

/** A car's body: how it's shaped, given its nose's and tail's z, and what's put on it. */
interface CloseCar {
  design: (at: { zF: number; zR: number; axles: P2; spec: CarSpec; paint: Color }) => Design;
  trim: (k: CloseKit, z: (fromNose: number) => number) => void;
  wheel: WheelLook;
}

const clear: [Color, Color] = [0x74818a, 0xdde4e8];
const housing: [Color, Color] = [0x2a2e33, 0x646e77];

/** The lines round a door: down its front edge, along its bottom, up its back. */
function door(k: CloseKit, points: P2[], closed = false) {
  k.seam(k.side(points), 0.006, black, closed);
}

const sedan: CloseCar = {
  design: ({ zF, zR }) => ({
    nose: zF + 0.006,
    tail: zR - 0.006,
    noseRound: [0.46, 2.9],
    tailRound: [0.34, 3.4],
    side: [[0.2, 0.03], [0.3, 0.012], [0.5, 0], [0.7, 0.006], [0.84, 0.034], [0.9, 0.038], [1.05, 0.1]],
    front: [[0.2, 0.05], [0.26, 0.008], [0.42, 0], [0.56, 0.008], [0.7, 0.028], [0.8, 0.075]],
    back: [[0.2, 0.1], [0.3, 0.03], [0.42, 0], [0.64, 0.004], [0.7, 0.03], [0.9, 0.05], [1.02, 0.03], [1.06, 0.03]],
    top: [[zF, 0.8], [zF + 0.2, 0.845], [zF + 0.45, 0.905], [-1.2, 0.99], [-0.47, 1.005], [0.4, 1.015], [1.2, 1.035], [1.78, 1.06], [2.2, 1.085], [zR - 0.1, 1.09], [zR, 1.085]],
    foot: [0.2, 0.2, 0.25],
    rows: [0.68],
    shoulder: [0.035, 0.05],
    crown: [0.03, 0.012],
    hood: (u, t) => 0.008 * Math.min(1, 5 * t, 5 * (1 - t)) * Math.max(0, 1 - Math.abs(u - 0.62) / 0.12),
    frame: [0.016, black],
    bright: 0.012,
    darkPosts: [0, 1],
    corners: 0.05,
  }),
  trim: (k, z) => {
    // Kidneys in chrome over a wide lower intake, with a fog lamp in each corner opening.
    const kidney = k.soft(k.nose([[0.028, 0.6], [0.05, 0.572], [0.34, 0.572], [0.392, 0.62], [0.38, 0.735], [0.05, 0.748], [0.028, 0.73]]), 0.022);
    k.recess(kidney, 0.035, dark);
    k.rim(kidney, 0.014, 0.012, silver);
    for (let i = 0; i < 8; i++) {
      const x = 0.066 + i * 0.039;
      k.sweep(k.N(x), k.N(x + 0.012), [[-0.034, 0.582], [-0.004, 0.584], [-0.008, 0.73], [-0.034, 0.732]], 0x3c4044);
    }
    k.recess(k.nose([[0, 0.258], [0.31, 0.258], [0.355, 0.385], [0, 0.385]]), 0.04, dark);
    for (const y of [0.29, 0.32, 0.35]) k.sweep(0, k.N(0.325), [[-0.036, y - 0.004], [-0.006, y - 0.003], [-0.006, y + 0.003], [-0.036, y + 0.005]], 0x33373b);
    k.recess(k.soft([[k.N(0.44), 0.262], [k.Z(z(0.24)), 0.268], [k.Z(z(0.26)), 0.41], [k.N(0.6), 0.415]], 0.02), 0.04, dark);
    k.projector(k.N(0.705), 0.345, 0.042, -0.02);
    k.sweep(0, k.Z(z(0.33)), [[-0.01, 0.202], [0.004, 0.204], [0.009, 0.222], [-0.002, 0.24]], k.painted(0.3), (w) => Math.max(0.3, w.nz ** 2));
    // Lamps back round the corners, two ringed bowls in each.
    const lampLine: P2[] = [[k.N(0.44), 0.655], [k.N(0.62), 0.628], [k.Z(z(0.19)), 0.668], [k.Z(z(0.43)), 0.79], [k.Z(z(0.2)), 0.79], [k.N(0.43), 0.762]];
    const lens = k.soft(lampLine, 0.02);
    k.recess(lens, 0.03, housing, 0x1d2023);
    k.projector(k.N(0.545), 0.705, 0.043, -0.024);
    k.projector(k.N(0.7), 0.71, 0.045, -0.022);
    k.sweep(k.N(0.45), k.Z(z(0.3)), [[-0.03, 0.767], [-0.004, 0.769], [-0.004, 0.779], [-0.03, 0.782]], 0xdfe5e8);
    k.decal([[k.Z(z(0.21)), 0.7], [k.Z(z(0.29)), 0.735], [k.Z(z(0.34)), 0.768], [k.Z(z(0.21)), 0.76]], -0.014, amber, 1);
    k.headlit(lens, -0.004);
    k.roundel([0, 0.795, k.at(0, 0.775)[2] + 0.004], 0.03, -1);

    // The tail: L-shaped lamps round the corners, a pressed panel for the plate, reflectors low down.
    const tail: P2[] = [[k.T(0.39), 0.885], [k.T(0.4), 0.99], [k.T(0.62), 1.02], [k.Z(z(4.36)), 1.02], [k.Z(z(4.42)), 0.9], [k.T(0.66), 0.86]];
    k.block(k.soft(tail, 0.02), 0.012, [shade(red, -0.35), shade(red, -0.05)], 0x3a1215);
    k.decal([[k.T(0.42), 0.955], [k.T(0.43), 0.978], [k.T(0.64), 0.998], [k.Z(z(4.4)), 0.99], [k.Z(z(4.42)), 0.965], [k.T(0.64), 0.972]], 0.0145, 0xf06a5a, 2);
    k.decal([[k.T(0.6), 0.88], [k.T(0.61), 0.9], [k.Z(z(4.42)), 0.93], [k.Z(z(4.43)), 0.912]], 0.0145, 0xf06a5a, 2);
    k.seam([[k.T(0.6), 0.862], [k.T(0.612), 1.02]], 0.007, dark);
    k.taillit(k.soft(tail, 0.02));
    k.recess([[k.T(0.285), 0.735], [k.round, 0.735], [k.round, 0.905], [k.T(0.262), 0.905]], 0.02, k.painted(0.6), shade(k.paint, -0.35), 0.012);
    k.plate(1, 0.82, -0.004);
    k.seam([[k.T(0.6), 0.862], [k.T(0.56), 0.712], [k.round, 0.712]]);
    k.sweep(k.T(0.29), k.round, [[0, 0.912], [0.014, 0.914], [0.016, 0.93], [0, 0.938]], k.painted(0.95));
    k.roundel([0, 0.995, k.at(k.round, 0.995)[2] + 0.001], 0.032, 1);
    k.block(k.soft([[k.T(0.47), 0.462], [k.T(0.72), 0.476], [k.T(0.72), 0.505], [k.T(0.47), 0.5]], 0.008), 0.008, [shade(red, -0.25), red]);
    k.decal([[k.T(0.62), 0.25], [k.round, 0.25], [k.round, 0.33], [k.T(0.55), 0.33]], 0.002, 0x1d1f22, 1);
    for (const x of [-0.41, -0.5]) k.pipe(x, 0.262, k.zR - 0.005, 0.036);
    k.shutTop('trunk');
    k.shutTop('hood');

    for (const a of k.axles) k.lip(a, 0.035, 0.007, k.painted(0.55));
    door(k, [[z(1.44), 1.0], [z(1.45), 0.72], [z(1.41), 0.32], [z(2.5), 0.3], [z(2.52), 0.72], [z(2.545), 1.03]]);
    door(k, [[z(2.5), 0.3], [z(3.14), 0.3], [z(3.26), 0.55], [z(3.5), 0.74], [z(3.6), 0.86], [z(3.62), 1.05]]);
    k.sweep(k.Z(k.archAt(k.axles[0], 1, k.arch + 0.04, 0.25)), k.Z(k.archAt(k.axles[1], -1, k.arch + 0.04, 0.25)), [[-0.014, 0.2], [0.008, 0.203], [0.01, 0.262], [-0.002, 0.29]], k.painted(0.3));
    for (const x of [2.36, 3.42]) k.handle(z(x), x < 3 ? 0.9 : 0.925, k.painted(0.95));
    k.mirrors(-0.13, 1.055, k.painted(1), { under: plastic });
    k.wipers(0, [[-0.1, -0.62], [0.52, 0.0]]);
    // A shark-fin antenna.
    fin(k, z(3.37));
  },
  wheel: { color: 0xc9ced2, rim: 0.78, spokes: 5, wide: [0.035, 0.032, 0.045], split: 0.17, hub: 0.19, cap: 0x3a3e42 },
};

/** A shark-fin antenna on the back of the roof. */
function fin(k: CloseKit, z: number, color = k.painted(1), high = 0.055) {
  const y = k.topY(0, z)! - 0.004;
  k.one.tube([[-0.07, 0, 0.026], [-0.01, 0.45, 0.02], [0.04, 1, 0.008], [0.062, 0.95, 0.005], [0.075, 0, 0.018]].map(([dz, up, w]) => [[-w, y, z + dz], [-w * 0.4, y + up * high, z + dz], [w * 0.4, y + up * high, z + dz], [w, y, z + dz]]), color);
}

const compact: CloseCar = {
  design: ({ zF, zR }) => ({
    nose: zF + 0.006,
    tail: zR - 0.006,
    noseRound: [0.58, 2.35],
    tailRound: [0.4, 2.7],
    side: [[0.19, 0.03], [0.3, 0.01], [0.5, 0], [0.68, 0.008], [0.82, 0.04], [1.0, 0.1]],
    front: [[0.18, 0.06], [0.25, 0.015], [0.45, 0], [0.53, 0.012], [0.58, 0.05], [0.7, 0.13]],
    back: [[0.2, 0.09], [0.3, 0.02], [0.5, 0], [0.61, 0.012], [0.64, 0.045], [0.85, 0.06], [1.02, 0.09]],
    top: [[zF, 0.67], [zF + 0.1, 0.73], [zF + 0.2, 0.785], [zF + 0.35, 0.845], [zF + 0.6, 0.895], [-1.017, 0.935], [-0.33, 0.95], [0.4, 0.965], [1.23, 0.985], [1.85, 1.035], [zR - 0.2, 1.03], [zR, 1.005]],
    foot: [0.19, 0.2, 0.25],
    rows: [0.555, 0.625],
    shoulder: [0.05, 0.075],
    crown: [0.055, 0.02],
    frame: [0.018, black],
    darkPosts: [0, 1],
    corners: 0.055,
  }),
  trim: (k, z) => {
    // Round lamps lying back on the fenders, over a thin smile and a slotted intake.
    k.dome([0.572, 0.735, z(0.2)], [0.32, 0.62, -1], 0.15, 0.13, { bulge: 0.04 });
    k.recess(k.soft(k.nose([[0.075, 0.6], [0.36, 0.594], [0.39, 0.62], [0.075, 0.634]]), 0.012), 0.03, dark, black, 0.006);
    k.recess(k.soft(k.nose([[0, 0.28], [0.36, 0.285], [0.41, 0.385], [0, 0.4]]), 0.02), 0.045, dark);
    k.sweep(0, k.N(0.385), [[-0.04, 0.332], [-0.002, 0.334], [-0.002, 0.345], [-0.04, 0.348]], 0x3a3e42);
    for (const x of [0.12, 0.255]) k.sweep(k.N(x) - 0.007, k.N(x) + 0.007, [[-0.04, 0.29], [-0.006, 0.292], [-0.006, 0.388], [-0.04, 0.39]], 0x3a3e42);
    k.block(k.soft([[k.N(0.51), 0.432], [k.Z(z(0.17)), 0.442], [k.Z(z(0.17)), 0.49], [k.N(0.51), 0.482]], 0.014), 0.007, [shade(amber, -0.15), amber]);
    k.roundel([0, 0.605, k.at(0, 0.605)[2] - 0.004], 0.034, -1);

    // Tall lamps round the corners, red over clear and amber; the plate low in the bumper.
    const tail: P2[] = [[k.T(0.4), 0.68], [k.T(0.4), 0.86], [k.T(0.46), 0.895], [k.Z(z(4.16)), 0.905], [k.Z(z(4.14)), 0.85], [k.Z(z(4.17)), 0.69]];
    const lens = k.soft(tail, 0.035);
    k.block(lens, 0.01, [shade(red, -0.2), red]);
    k.decal([[k.T(0.415), 0.7], [k.T(0.415), 0.765], [k.T(0.55), 0.768], [k.T(0.55), 0.7]], 0.0125, [0xb4babf, 0xe8ecee], 2);
    k.reverselit([[k.T(0.42), 0.705], [k.T(0.42), 0.76], [k.T(0.545), 0.763], [k.T(0.545), 0.705]]);
    k.decal([[k.T(0.55), 0.7], [k.T(0.55), 0.768], [k.Z(z(4.2)), 0.77], [k.Z(z(4.2)), 0.703]], 0.0125, [shade(amber, -0.15), amber], 2);
    k.taillit(k.soft([[k.T(0.4), 0.77], [k.T(0.4), 0.86], [k.T(0.46), 0.895], [k.Z(z(4.16)), 0.905], [k.Z(z(4.14)), 0.85], [k.Z(z(4.15)), 0.775]], 0.03));
    k.seam([[k.T(0.4), 0.68], [k.T(0.39), 0.645], [k.round, 0.64]]);
    k.recess([[k.T(0.23), 0.36], [k.round, 0.36], [k.round, 0.545], [k.T(0.23), 0.545]], 0.016, k.painted(0.4), shade(k.paint, -0.35));
    k.plate(1, 0.452, -0.002);
    k.roundel([0, 0.88, k.at(k.round, 0.88)[2]], 0.036, 1);
    k.decal(k.soft(k.tail([[0.012, 0.76], [0, 0.76], [0, 0.784], [0.012, 0.784]]), 0.005), 0.004, silver, 1);
    k.shutTop('trunk');
    k.shutTop('hood');

    for (const a of k.axles) k.lip(a, 0.045, 0.009, k.painted(0.55));
    const [c, d] = [k.Z(k.archAt(k.axles[0], 1, k.arch + 0.06, 0.51)), k.Z(k.archAt(k.axles[1], -1, k.arch + 0.06, 0.51))];
    const strip: P2[] = [[-0.002, 0.492], [0.012, 0.497], [0.013, 0.522], [-0.002, 0.53]];
    const post = k.Z(z(2.43));
    k.sweep(c, post - 0.006, strip, plastic);
    k.sweep(post + 0.006, d, strip, plastic);
    door(k, [[z(1.33), 0.93], [z(1.3), 0.6], [z(1.26), 0.3], [z(2.42), 0.285], [z(2.43), 0.6], [z(2.46), 0.98]]);
    door(k, [[z(2.42), 0.285], [z(3.12), 0.29], [z(3.24), 0.5], [z(3.4), 0.64], [z(3.47), 0.8], [z(3.44), 1.0]]);
    for (const x of [2.24, 3.27]) k.handle(z(x), x < 3 ? 0.83 : 0.86, plastic, { long: 0.15, out: 0.016 });
    k.seam(k.soft(k.side([[z(3.69), 0.78], [z(3.85), 0.78], [z(3.85), 0.93], [z(3.69), 0.93]]), 0.06), 0.005, black, true);
    k.mirrors(-0.5, 0.965, plastic);
    k.wipers(0, [[-0.02, -0.55], [0.56, 0.05]]);
    k.pipe(0.42, 0.21, k.zR - 0.06, 0.028);
  },
  wheel: { color: 0xd9dcdf, rim: 0.68, spokes: 5, wide: [0.11, 0.09, 0.15], hub: 0.24, cap: 0xb9bec2 },
};

/** Rails along the roof on feet, `x` out from its middle, the top `high` over it. */
function rails(k: CloseKit, z0: number, z1: number, x: number, top: number, color: Color, foot: Color = color) {
  const y = (z: number) => k.topY(x, z) ?? k.topY(x, z - 0.03) ?? top - 0.05;
  const ring = (z: number, h: number, w: number): [number, number, number][] => [[x - w, h - 0.022, z], [x - w * 0.8, h, z], [x + w * 0.8, h, z], [x + w, h - 0.022, z]];
  k.t.tube([ring(z0, y(z0) + 0.006, 0.02), ring(z0 + 0.16, top - 0.004, 0.017), ring((z0 + z1) / 2, top, 0.017), ring(z1 - 0.16, top - 0.004, 0.017), ring(z1, y(z1) + 0.006, 0.02)], color);
  for (const z of [z0 + 0.12, (z0 + z1) / 2, z1 - 0.12]) k.t.box(x, (y(z) + top) / 2 - 0.012, z, 0.024, Math.max(0.01, top - y(z)), 0.05, foot);
}

/** A foil lying across the car: its section [z, y] at the middle, and at its end `x` out. */
function foil(k: CloseKit, x: number, section: P2[], color: Color, end: P2[] = section, tip = 0) {
  const at = (xx: number, s: P2[], dy = 0): [number, number, number][] => s.map(([z, y]) => [xx, y + dy, z]);
  k.t.tube([at(0, section), at(x * 0.88, end), at(x, end, tip)], color);
}

const coupe: CloseCar = {
  design: ({ zF, zR }) => ({
    nose: zF + 0.006,
    tail: zR - 0.006,
    noseRound: [0.46, 2.7],
    tailRound: [0.36, 3],
    side: [[0.17, 0.03], [0.26, 0.012], [0.45, 0], [0.62, 0.004], [0.78, 0.034], [0.9, 0.075], [1, 0.11]],
    front: [[0.17, 0.05], [0.23, 0.004], [0.5, 0], [0.58, 0.012], [0.63, 0.034], [0.76, 0.1]],
    back: [[0.2, 0.08], [0.28, 0.01], [0.5, 0], [0.62, 0.01], [0.66, 0.05], [0.9, 0.06], [1, 0.07]],
    top: [[zF, 0.755], [zF + 0.15, 0.79], [zF + 0.4, 0.84], [zF + 0.7, 0.885], [-1.058, 0.925], [-0.5, 0.93], [0.4, 0.95], [1.3, 0.985], [1.61, 1.015], [1.95, 1.012], [zR, 0.985]],
    foot: [0.18, 0.18, 0.26],
    rows: [0.6],
    shoulder: [0.04, 0.05],
    crown: [0.035, 0.012],
    frame: [0.016, black],
    darkPosts: [0],
    corners: 0.045,
  }),
  trim: (k, z) => {
    const lampLine = k.soft([[k.N(0.35), 0.606], [k.Z(z(0.2)), 0.616], [k.Z(z(0.45)), 0.71], [k.Z(z(0.4)), 0.755], [k.Z(z(0.15)), 0.74], [k.N(0.45), 0.725]], 0.018);
    k.recess(lampLine, 0.022, clear, 0x2a2d30);
    k.projector(k.N(0.52), 0.665, 0.044, -0.018, 0xe8edf0);
    k.projector(k.N(0.66), 0.672, 0.04, -0.018, 0xe8edf0);
    k.decal([[k.Z(z(0.17)), 0.622], [k.Z(z(0.21)), 0.627], [k.Z(z(0.43)), 0.712], [k.Z(z(0.38)), 0.745], [k.Z(z(0.17)), 0.735]], -0.012, [shade(amber, -0.18), amber], 1);
    k.seam([[k.Z(z(0.17)), 0.616], [k.Z(z(0.17)), 0.74]], 0.008, 0x2a2d30);
    k.headlit(lampLine, 0.002);
    const grille = k.soft(k.nose([[0, 0.615], [0.285, 0.622], [0.33, 0.695], [0, 0.7]]), 0.012);
    k.recess(grille, 0.03, dark);
    k.sweep(0, k.N(0.3), [[-0.028, 0.65], [-0.002, 0.652], [-0.002, 0.662], [-0.028, 0.665]], 0x33373b);
    k.recess(k.soft(k.nose([[0, 0.262], [0.385, 0.265], [0.4, 0.44], [0, 0.445]]), 0.02), 0.045, dark);
    for (const y of [0.295, 0.33, 0.365, 0.4]) k.sweep(0, k.N(0.385), [[-0.042, y - 0.004], [-0.018, y - 0.003], [-0.018, y + 0.003], [-0.042, y + 0.005]], 0x33373b);
    k.recess(k.soft(k.nose([[0.58, 0.285], [0.72, 0.29], [0.72, 0.4], [0.58, 0.395]]), 0.012), 0.03, dark);
    k.sweep(0, k.Z(z(0.42)), [[-0.02, 0.175], [0.012, 0.178], [0.014, 0.2], [-0.002, 0.225]], k.painted(0.28), (w) => Math.max(0.3, w.nz ** 2));
    k.seam([[0, 0.592], [k.N(0.35), 0.588], [k.Z(z(0.45)), 0.6]]);
    k.roundel([0, 0.658, k.at(0, 0.658)[2] - 0.004], 0.036, -1);

    // Two-tone lamps, the spoiler on its feet, and one big tailpipe.
    const tail = k.soft([[k.T(0.355), 0.75], [k.T(0.37), 0.945], [k.Z(z(4.23)), 0.94], [k.Z(z(4.25)), 0.755]], 0.016);
    k.block(tail, 0.01, [0xaab1b6, 0xe2e7ea]);
    k.decal([[k.T(0.368), 0.835], [k.T(0.372), 0.938], [k.Z(z(4.235)), 0.932], [k.Z(z(4.245)), 0.835]], 0.0125, [shade(red, -0.2), red], 2);
    k.decal([[k.T(0.62), 0.762], [k.T(0.62), 0.83], [k.Z(z(4.25)), 0.83], [k.Z(z(4.255)), 0.762]], 0.0125, [0xc9a08a, 0xe9c2a6], 2);
    k.taillit([[k.T(0.368), 0.835], [k.T(0.372), 0.938], [k.Z(z(4.235)), 0.932], [k.Z(z(4.245)), 0.835]]);
    k.recess([[k.T(0.27), 0.725], [k.round, 0.725], [k.round, 0.885], [k.T(0.285), 0.885]], 0.02, k.painted(0.6), shade(k.paint, -0.35));
    k.plate(1, 0.805, -0.004);
    k.seam([[k.T(0.37), 0.75], [k.T(0.36), 0.665], [k.round, 0.665]]);
    k.roundel([0, 0.935, k.at(k.round, 0.935)[2]], 0.032, 1);
    k.shutTop('hood');
    k.shutTop('trunk');
    const zz = k.zR - 0.16,
      deck = k.topY(0, zz)!;
    foil(k, 0.6, [[zz - 0.09, deck + 0.075], [zz - 0.05, deck + 0.066], [zz + 0.11, deck + 0.098], [zz + 0.11, deck + 0.112], [zz - 0.04, deck + 0.098]], k.painted(1), [[zz - 0.09, deck + 0.055], [zz - 0.05, deck + 0.046], [zz + 0.1, deck + 0.08], [zz + 0.1, deck + 0.094], [zz - 0.04, deck + 0.078]], -0.055);
    k.pipe(0.43, 0.235, k.zR - 0.004, 0.05);

    for (const a of k.axles) k.lip(a, 0.04, 0.008, k.painted(0.55));
    door(k, [[z(1.31), 0.93], [z(1.3), 0.6], [z(1.36), 0.45], [z(1.385), 0.29], [z(2.7), 0.275], [z(2.72), 0.62], [z(2.7), 0.97]]);
    const strip: P2[] = [[-0.002, 0.542], [0.011, 0.546], [0.012, 0.57], [-0.002, 0.578]];
    k.sweep(k.Z(k.archAt(k.axles[0], 1, k.arch + 0.05, 0.56)), k.Z(z(1.29)), strip, k.painted(0.5));
    k.sweep(k.Z(z(1.31)), k.Z(z(2.7)), strip, k.painted(0.5));
    k.sweep(k.Z(z(2.72)), k.Z(k.archAt(k.axles[1], -1, k.arch + 0.05, 0.56)), strip, k.painted(0.5));
    k.sweep(k.Z(k.archAt(k.axles[0], 1, k.arch + 0.05, 0.22)), k.Z(k.archAt(k.axles[1], -1, k.arch + 0.05, 0.22)), [[-0.016, 0.172], [0.012, 0.176], [0.014, 0.235], [-0.002, 0.262]], k.painted(0.3));
    k.handle(z(2.5), 0.825, k.painted(0.95));
    k.seam(k.soft(k.side([[z(3.74), 0.72], [z(3.9), 0.72], [z(3.9), 0.85], [z(3.74), 0.85]]), 0.03), 0.005, black, true);
    k.mirrors(-0.76, 0.965, k.painted(1), { under: plastic });
    k.wipers(0, [[-0.02, -0.55], [0.56, 0.05]]);
  },
  wheel: { color: 0xdfe2e4, rim: 0.7, spokes: 5, wide: [0.085, 0.07, 0.1], hub: 0.21, cap: 0x3a3e42 },
};

const sport: CloseCar = {
  design: ({ zF, zR, axles }) => ({
    nose: zF + 0.006,
    tail: zR - 0.006,
    noseRound: [0.62, 2.5],
    tailRound: [0.46, 2.6],
    side: [[0.12, 0.04], [0.22, 0.012], [0.45, 0.014], [0.6, 0.012], [0.72, 0.02], [0.82, 0.06], [0.95, 0.13]],
    front: [[0.12, 0.05], [0.18, 0.01], [0.32, 0], [0.45, 0.012], [0.55, 0.05], [0.72, 0.2]],
    back: [[0.12, 0.16], [0.24, 0.05], [0.4, 0], [0.6, 0.006], [0.72, 0.03], [0.83, 0.04], [0.92, 0.06]],
    top: [[zF, 0.56], [zF + 0.12, 0.63], [zF + 0.3, 0.74], [zF + 0.5, 0.83], [zF + 0.75, 0.895], [zF + 1.05, 0.91], [-0.98, 0.9], [-0.3, 0.9], [0.5, 0.925], [1.4, 0.955], [1.7, 0.95], [zR - 0.1, 0.9], [zR, 0.875]],
    // Hips over both axles, the waist between them.
    swell: (z, y) => axles.reduce((t, a, i) => t + (i ? 0.03 : 0.016) * Math.exp(-(((z - a) / 0.5) ** 2)) * Math.max(0, 1 - Math.abs(y - 0.62) / 0.5), 0),
    foot: [0.13, 0.135, 0.17],
    rows: [0.42, 0.7],
    shoulder: [0.06, 0.07],
    crown: [-0.03, 0.02],
    bow: [0.07, 0.05],
    frame: [0.014, black],
    darkPosts: [0],
    corners: 0.05,
  }),
  trim: (k, z) => {
    // Lamps lying back on the fenders: a dark bowl with four points of light.
    k.dome([0.62, 0.74, z(0.42)], [0.3, 1, -0.95], 0.145, 0.205, { glass: [0x272b31, 0x7d8a95], bulge: 0.028, square: 2.3, turn: 0.2, lights: [[-0.42, -0.4], [0.36, -0.4], [-0.36, 0.34], [0.42, 0.34]], light: 0.026 });
    // The wide lower opening, ducts either side of it, and the splitter.
    k.recess(k.soft(k.nose([[0, 0.17], [0.4, 0.17], [0.3, 0.35], [0, 0.35]]), 0.015), 0.05, dark);
    for (const y of [0.21, 0.25, 0.29, 0.325]) k.sweep(0, k.N(0.3), [[-0.048, y - 0.004], [-0.02, y - 0.003], [-0.02, y + 0.003], [-0.048, y + 0.005]], 0x2c3034);
    k.recess(k.soft([[k.N(0.5), 0.185], [k.Z(z(0.32)), 0.2], [k.Z(z(0.34)), 0.42], [k.N(0.68), 0.46], [k.N(0.385), 0.44]], 0.02), 0.05, dark);
    k.sweep(k.N(0.44), k.Z(z(0.3)), [[-0.045, 0.38], [-0.004, 0.383], [-0.004, 0.398], [-0.045, 0.402]], 0x9aa3a9);
    k.block(k.soft([[k.N(0.6), 0.5], [k.Z(z(0.38)), 0.515], [k.Z(z(0.38)), 0.545], [k.N(0.6), 0.528]], 0.01), 0.006, 0xe3e9ed);
    k.sweep(0, k.Z(z(0.5)), [[-0.08, 0.1], [0.018, 0.102], [0.02, 0.122], [-0.01, 0.15]], plastic, (w) => Math.max(0.25, w.nz ** 2));
    k.roundel([0, 0.565, k.at(0, 0.59)[2] - 0.004], 0.03, -1, 0xc9a24a);

    // The tail: slim lamps joined by a dark strip, and a black diffuser round two pipes.
    const tail = k.soft([[k.T(0.5), 0.755], [k.T(0.49), 0.805], [k.T(0.66), 0.845], [k.Z(z(4.05)), 0.84], [k.Z(z(4.1)), 0.755], [k.T(0.62), 0.735]], 0.014);
    k.block(tail, 0.008, [0x2a1012, 0x4a1518]);
    const glow: P2[] = [[k.T(0.54), 0.775], [k.T(0.54), 0.793], [k.T(0.66), 0.815], [k.Z(z(4.09)), 0.812], [k.Z(z(4.1)), 0.79], [k.T(0.66), 0.79]];
    k.decal(glow, 0.0105, [0xd03a30, 0xff6a58], 2);
    k.taillit(glow);
    k.decal(k.tail([[0.5, 0.765], [0, 0.77], [0, 0.8], [0.5, 0.795]]), 0.003, black, 1);
    k.recess(k.soft(k.tail([[0.72, 0.13], [0, 0.13], [0, 0.35], [0.56, 0.35], [0.72, 0.28]]), 0.02), 0.03, 0x1d1f22, dark);
    for (const x of [0.14, 0.52]) k.sweep(k.T(x + 0.012), k.T(x), [[-0.028, 0.14], [0.012, 0.142], [0, 0.335], [-0.028, 0.34]], plastic);
    k.pipe(0.33, 0.232, k.zR - 0.012, 0.072, { both: true });
    k.block(k.soft([[k.T(0.6), 0.47], [k.Z(z(4.1)), 0.475], [k.Z(z(4.1)), 0.5], [k.T(0.6), 0.498]], 0.006), 0.006, [shade(red, -0.25), red]);
    k.plate(1, 0.55, 0.004);
    k.seam([[k.T(0.45), 0.73], [k.round, 0.725]]);
    k.roundel([0, 0.69, k.at(k.round, 0.69)[2] + 0.002], 0.028, 1, 0xc9a24a);
    // The wing on two struts.
    const wz = k.zR - 0.21,
      wy = 0.83;
    foil(k, 0.8, [[wz - 0.12, wy + 0.16], [wz - 0.05, wy + 0.138], [wz + 0.16, wy + 0.185], [wz + 0.158, wy + 0.202], [wz - 0.06, wy + 0.176]], k.painted(1), [[wz - 0.08, wy + 0.17], [wz - 0.02, wy + 0.15], [wz + 0.165, wy + 0.2], [wz + 0.163, wy + 0.216], [wz - 0.03, wy + 0.187]], 0.004);
    const strut = (x: number): [number, number, number][] => [[x, wy - 0.02, wz - 0.1], [x, wy + 0.155, wz - 0.03], [x, wy + 0.163, wz + 0.05], [x, wy - 0.02, wz + 0.02]];
    k.t.tube([strut(0.42), strut(0.436)], plastic);
    const cap: P2[] = [[wz - 0.12, wy + 0.135], [wz + 0.17, wy + 0.155], [wz + 0.185, wy + 0.23], [wz - 0.06, wy + 0.205]];
    k.t.tube([cap.map(([q, y]) => [0.8, y, q]), cap.map(([q, y]) => [0.812, y, q])], plastic);

    for (const a of k.axles) k.lip(a, 0.03, 0.006, k.painted(0.5));
    k.shutTop('hood', 0.05);
    door(k, [[z(1.62), 0.88], [z(1.6), 0.55], [z(1.68), 0.23], [z(2.78), 0.215], [z(2.92), 0.48], [z(2.9), 0.92]]);
    // The intake behind the door.
    k.recess(k.soft(k.side([[z(2.945), 0.36], [z(3.02), 0.36], [z(3.2), 0.68], [z(3.16), 0.72], [z(2.97), 0.66]]), 0.02), 0.05, dark);
    k.sweep(k.Z(k.archAt(k.axles[0], 1, k.arch + 0.02, 0.14)), k.Z(z(3.0)), [[-0.02, 0.128], [0.012, 0.13], [0.014, 0.168], [-0.002, 0.2]], k.painted(0.2));
    k.handle(z(2.72), 0.79, k.painted(0.95), { long: 0.19, high: 0.02 });
    k.mirrors(-0.52, 0.945, k.painted(1), { under: plastic });
    k.wipers(0, [[0.0, -0.52], [0.5, 0.02]]);
  },
  wheel: { color: 0x34383c, rim: 0.83, spokes: 5, wide: [0.03, 0.028, 0.035], split: 0.17, hub: 0.16, cap: 0xc9a24a, caliper: 0xe2b400 },
};

/** The word on a patrol car's doors, each letter's strokes on a grid 4 wide and 6 high. */
const bar = (x0: number, y0: number, x1: number, y1: number): P2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const police6: P2[][][] = [
  [bar(0, 0, 1.2, 6), bar(1.2, 4.9, 3.4, 6), bar(1.2, 2.2, 3.4, 3.3), bar(2.9, 3.3, 4, 4.9)],
  [bar(0, 0.7, 1.2, 5.3), bar(2.8, 0.7, 4, 5.3), bar(0.7, 4.9, 3.3, 6), bar(0.7, 0, 3.3, 1.1)],
  [bar(0, 0, 1.2, 6), bar(1.2, 0, 3.8, 1.1)],
  [bar(1.3, 0, 2.5, 6)],
  [bar(0, 0.7, 1.2, 5.3), bar(0.7, 4.9, 3.8, 6), bar(0.7, 0, 3.8, 1.1)],
  [bar(0, 0, 1.2, 6), bar(1.2, 4.9, 3.9, 6), bar(1.2, 2.5, 3.4, 3.5), bar(1.2, 0, 3.9, 1.1)],
];
const white = 0xf3f1ea;

const police: CloseCar = {
  design: ({ zF, zR }) => ({
    nose: zF + 0.02,
    tail: zR - 0.012,
    noseRound: [0.42, 3],
    tailRound: [0.36, 3.2],
    side: [[0.22, 0.035], [0.32, 0.01], [0.5, 0], [0.75, 0.004], [0.9, 0.036], [1.05, 0.085]],
    front: [[0.22, 0.07], [0.32, 0.01], [0.42, 0], [0.62, 0.004], [0.7, 0.045], [0.9, 0.09]],
    back: [[0.25, 0.08], [0.34, 0.01], [0.6, 0], [0.71, 0.012], [0.74, 0.06], [1.0, 0.09], [1.08, 0.11]],
    top: [[zF, 0.905], [zF + 0.2, 0.935], [zF + 0.5, 0.97], [zF + 0.9, 1.0], [-1.29, 1.03], [-0.62, 1.05], [0.4, 1.06], [1.45, 1.075], [2.01, 1.12], [2.4, 1.105], [zR - 0.1, 1.075], [zR, 1.06]],
    foot: [0.25, 0.23, 0.29],
    rows: [0.66],
    zs: [zF + 1.667, zF + 3.36, zF + 3.75],
    shoulder: [0.04, 0.05],
    crown: [0.02, 0.012],
    frame: [0.014, black],
    corners: 0.045,
    roofPaint: white,
    postPaint: white,
    zone: (w, y) => {
      const z = w.z - zF;
      if (z < 1.667 || z > 3.75 || w.nx < 0.7) return null;
      return z < 3.36 || y > 1.03 ? white : null;
    },
  }),
  trim: (k, z) => {
    const lampLine = k.soft([[k.N(0.475), 0.722], [k.Z(z(0.16)), 0.715], [k.Z(z(0.5)), 0.735], [k.Z(z(0.46)), 0.86], [k.Z(z(0.14)), 0.872], [k.N(0.475), 0.872]], 0.016);
    k.recess(lampLine, 0.02, clear, 0x2a2d30);
    for (const x of [0.57, 0.74]) k.projector(k.N(x), 0.795, 0.055, -0.016, 0xdfe5e8, [0x8a969e, 0xffffff]);
    k.seam([[k.N(0.655), 0.722], [k.N(0.655), 0.87]], 0.006, 0x7d888f);
    k.decal([[k.Z(z(0.17)), 0.724], [k.Z(z(0.48)), 0.742], [k.Z(z(0.44)), 0.852], [k.Z(z(0.17)), 0.862]], -0.01, [shade(amber, -0.15), amber], 1);
    k.headlit([[k.N(0.48), 0.728], [k.Z(z(0.16)), 0.722], [k.Z(z(0.16)), 0.864], [k.N(0.48), 0.866]], 0.002);
    const grille = k.soft(k.nose([[0, 0.7], [0.325, 0.7], [0.35, 0.865], [0, 0.868]]), 0.02);
    k.recess(grille, 0.03, dark);
    k.rim(grille, 0.013, 0.008, 0x3a3d41);
    for (let i = 0; i < 9; i++) k.sweep(k.N(0.02 + i * 0.036), k.N(0.028 + i * 0.036), [[-0.028, 0.708], [-0.006, 0.71], [-0.006, 0.858], [-0.028, 0.86]], 0x3f4347);
    k.recess(k.soft(k.nose([[0, 0.31], [0.44, 0.31], [0.46, 0.39], [0, 0.39]]), 0.015), 0.035, dark);
    k.seam([[0, 0.695], [k.N(0.475), 0.705], [k.Z(z(0.52)), 0.7]]);
    // The push bar: two padded uprights and three rails.
    const pipe = (points: [number, number, number][], r = 0.024) => {
      for (let i = 1; i < points.length; i++) k.t.cylinder(points[i - 1], points[i], r, r, 8, 0x1c1e21);
    };
    const f = z(-0.012);
    pipe([[0.4, 0.33, f + 0.03], [0.4, 0.44, f], [0.4, 0.84, f + 0.015], [0.4, 0.94, f + 0.06]], 0.028);
    for (const [y, zz] of [[0.47, f], [0.64, f + 0.008], [0.92, f + 0.05]]) pipe([[0, y, zz], [0.4, y, zz]]);

    const tail = k.soft([[k.T(0.52), 0.775], [k.T(0.69), 1.045], [k.Z(z(5.12)), 1.05], [k.Z(z(5.16)), 0.79]], 0.018);
    k.block(tail, 0.01, [shade(red, -0.2), red]);
    k.decal([[k.T(0.535), 0.785], [k.T(0.585), 0.862], [k.Z(z(5.15)), 0.865], [k.Z(z(5.16)), 0.798]], 0.0125, [0xc98a86, 0xe6b8b2], 2);
    k.taillit([[k.T(0.6), 0.875], [k.T(0.69), 1.03], [k.Z(z(5.125)), 1.035], [k.Z(z(5.15)), 0.878]]);
    k.recess([[k.T(0.3), 0.79], [k.round, 0.79], [k.round, 0.97], [k.T(0.36), 0.97]], 0.02, k.painted(0.6), shade(k.paint, -0.35));
    k.plate(1, 0.88, -0.004);
    k.seam([[k.T(0.52), 0.775], [k.T(0.51), 0.745], [k.round, 0.745]]);
    k.sweep(k.T(0.75), k.round, [[0, 0.44], [0.012, 0.445], [0.012, 0.475], [0, 0.48]], plastic);
    k.shutTop('hood');
    k.shutTop('trunk');
    k.roundel([0, 1.02, k.at(k.round, 1.02)[2]], 0.03, 1);

    // The rear door's white runs back over the wheel to its shut line.
    k.decal(k.side([[z(3.36), 0.29], [z(3.42), 0.5], [z(3.62), 0.7], [z(3.75), 0.8], [z(3.75), 1.03], [z(3.36), 1.03]]), 0.0012, [k.painted(0.35, white), k.painted(1, white)], 1);
    for (const a of k.axles) k.lip(a, 0.035, 0.007, k.painted(0.55));
    door(k, [[z(1.667), 1.03], [z(1.667), 0.28], [z(2.87), 0.28], [z(2.87), 1.06]]);
    door(k, [[z(2.87), 0.28], [z(3.36), 0.28], [z(3.42), 0.5], [z(3.62), 0.7], [z(3.75), 0.8], [z(3.75), 1.06]]);
    for (const [a, b] of [[1.69, 2.85], [2.89, 3.36]]) k.sweep(k.Z(z(a)), k.Z(z(b)), [[-0.002, 0.52], [0.012, 0.525], [0.013, 0.565], [-0.002, 0.572]], k.painted(0.6, white));
    k.letters(police6, z(2.68), 0.68, 0.2, 0x1b1d20);
    for (const x of [2.72, 3.6]) k.handle(z(x), 0.975, black, { high: 0.022 });
    k.mirrors(-0.32, 1.055, plastic);
    k.wipers(0, [[-0.02, -0.62], [0.62, 0.05]]);
    k.seam(k.soft(k.side([[z(4.42), 0.8], [z(4.58), 0.8], [z(4.58), 0.95], [z(4.42), 0.95]]), 0.06), 0.005, 0x3c4044, true);
    lightBar(k);
  },
  wheel: { color: 0x26292c, rim: 0.7, spokes: 0, wide: [0, 0, 0], hub: 0.17, cap: 0xd9dde0, holes: 10, hole: [0.72, 0.045] },
};

/** The cruiser's light bar, its lenses where the flashing ones sit. */
function lightBar(k: CloseKit) {
  const { cabin } = k.s,
    z = (cabin[1][0] + cabin[3][0]) / 2,
    roof = Math.max(...cabin.map((p) => p[1])),
    W = k.spec.width;
  const pod = (x0: number, x1: number, y0: number, y1: number, deep: number, color: Color) => {
    const ring = (x: number, s: number): [number, number, number][] => [[x, y0, z - deep], [x, lerpY(y0, y1, 0.6 * s), z - deep], [x, y0 + (y1 - y0) * s, z - deep * 0.72], [x, y0 + (y1 - y0) * s, z + deep * 0.72], [x, lerpY(y0, y1, 0.6 * s), z + deep], [x, y0, z + deep]];
    k.one.tube([ring(x0, 0.8), ring(x0 + 0.02, 1), ring(x1 - 0.02, 1), ring(x1, 0.8)], color);
  };
  const lerpY = (a: number, b: number, t: number) => a + (b - a) * t;
  pod(-W * 0.275, W * 0.275, roof + 0.018, roof + 0.068, 0.135, 0x202326);
  pod(-W * 0.262, -W * 0.035, roof + 0.066, roof + 0.148, 0.108, 0x8a2420);
  pod(W * 0.035, W * 0.262, roof + 0.066, roof + 0.148, 0.108, 0x1f3f8a);
  pod(-W * 0.033, W * 0.033, roof + 0.066, roof + 0.14, 0.1, 0xb9c1c6);
  for (const x of [0.3, 0.44]) k.t.box(x, roof - 0.005, z, 0.05, 0.05, 0.12, 0x202326);
}

/** A visor over the rear window: the roof carried on from z0 to z1, dropping by `drop`, half its width x. */
function visor(k: CloseKit, x: number, z0: number, z1: number, drop: number, color: Color) {
  const at = (xx: number): P2[] => {
    const y = (k.topY(xx, z0) ?? k.topY(xx * 0.96, z0)!) + 0.004;
    return [[z0, y - 0.03], [z1 - 0.01, y - drop - 0.024], [z1, y - drop], [z0, y]];
  };
  const ring = (xx: number, inward = 0): [number, number, number][] => at(xx).map(([z, y], i) => [xx, y, i === 1 || i === 2 ? z - inward : z]);
  k.t.tube([ring(0), ring(x * 0.6, 0.004), ring(x * 0.92, 0.02), ring(x, 0.05)], color);
}

const minivan: CloseCar = {
  design: ({ zF, zR }) => ({
    nose: zF + 0.006,
    tail: zR - 0.006,
    noseRound: [0.6, 2.6],
    tailRound: [0.24, 3.6],
    side: [[0.2, 0.05], [0.32, 0.018], [0.5, 0.012], [0.8, 0], [0.97, 0.016], [1.1, 0.055]],
    front: [[0.2, 0.06], [0.28, 0.008], [0.42, 0], [0.62, 0.012], [0.74, 0.035], [0.87, 0.11]],
    back: [[0.24, 0.08], [0.3, 0.01], [0.55, 0], [0.6, 0.02], [0.75, 0.035], [0.95, 0.045], [1.12, 0.08]],
    top: [[zF, 0.905], [zF + 0.1, 0.95], [zF + 0.3, 1.01], [zF + 0.6, 1.075], [zF + 0.9, 1.115], [-1.3, 1.14], [-0.6, 1.135], [0.6, 1.15], [2.2, 1.175], [zR, 1.17]],
    foot: [0.21, 0.24, 0.28],
    rows: [0.6],
    shoulder: [0.045, 0.06],
    crown: [0.035, 0.01],
    hatch: true,
    frame: [0.014, black],
    darkPosts: [0, 1, 2],
    corners: 0.045,
    rear: [0.12, 0.95],
  }),
  trim: (k, z) => {
    // A wide smile of chrome bars, lamps sweeping back up the fenders, a slotted intake and fogs.
    const smile = k.soft(k.nose([[0, 0.69], [0.4, 0.7], [0.52, 0.815], [0.55, 0.845], [0, 0.835]]), 0.012);
    k.recess(smile, 0.025, dark);
    k.rim(smile, 0.012, 0.008, silver);
    for (const [y, x] of [[0.727, 0.43], [0.764, 0.47], [0.801, 0.505]]) k.sweep(0, k.N(x), [[-0.026, y - 0.007], [0.003, y - 0.006], [0.004, y + 0.006], [-0.026, y + 0.008]], silver);
    const lampLine = k.soft([[k.N(0.56), 0.735], [k.N(0.78), 0.765], [k.Z(z(0.42)), 0.865], [k.Z(z(0.78)), 1.03], [k.Z(z(0.6)), 1.015], [k.Z(z(0.32)), 0.95], [k.N(0.62), 0.86]], 0.025);
    k.recess(lampLine, 0.018, clear, 0x2a2d30);
    k.projector(k.N(0.7), 0.82, 0.052, -0.014, 0xeef2f4);
    k.projector(k.Z(z(0.3)), 0.862, 0.04, -0.014, 0xeef2f4);
    k.decal([[k.Z(z(0.42)), 0.885], [k.Z(z(0.7)), 1.005], [k.Z(z(0.6)), 1.005], [k.Z(z(0.42)), 0.965]], -0.009, [shade(amber, -0.12), amber], 1);
    k.headlit(lampLine, 0.002);
    const intake = k.soft(k.nose([[0, 0.315], [0.5, 0.32], [0.56, 0.42], [0, 0.43]]), 0.016);
    k.recess(intake, 0.04, dark);
    for (const y of [0.345, 0.373, 0.4]) k.sweep(0, k.N(0.52), [[-0.038, y - 0.004], [-0.008, y - 0.003], [-0.008, y + 0.003], [-0.038, y + 0.005]], 0x383c40);
    k.recess(k.soft([[k.N(0.7), 0.33], [k.N(0.9), 0.345], [k.N(0.9), 0.455], [k.N(0.75), 0.46]], 0.03), 0.022, 0x2b2e31);
    k.projector(k.N(0.815), 0.397, 0.045, -0.018);
    k.sweep(0, k.Z(z(0.5)), [[-0.02, 0.205], [0.012, 0.208], [0.016, 0.24], [-0.002, 0.275]], k.painted(0.3), (w) => Math.max(0.3, w.nz ** 2));
    k.roundel([0, 0.79, k.at(0, 0.79)[2] - 0.006], 0.045, -1);

    // Lamps from the tailgate out round the corners under a chrome line.
    const tail = k.soft([[k.T(0.46), 0.985], [k.T(0.46), 1.085], [k.T(0.75), 1.115], [k.Z(z(4.6)), 1.12], [k.Z(z(4.78)), 1.02], [k.T(0.74), 0.955]], 0.018);
    k.block(tail, 0.012, [shade(red, -0.2), red]);
    const pale: P2[] = [[k.T(0.5), 0.998], [k.T(0.5), 1.035], [k.T(0.75), 1.035], [k.Z(z(4.8)), 1.045], [k.Z(z(4.8)), 1.022], [k.T(0.75), 0.972]];
    k.decal(pale, 0.0145, [0xc9b9b4, 0xefe5e0], 2);
    k.taillit([[k.T(0.48), 1.04], [k.T(0.48), 1.08], [k.T(0.75), 1.108], [k.Z(z(4.64)), 1.112], [k.Z(z(4.76)), 1.045], [k.T(0.75), 1.04]]);
    k.seam([[k.T(0.6), 0.96], [k.T(0.605), 1.11]], 0.006, dark);
    k.recess([[k.T(0.36), 0.75], [k.round, 0.74], [k.round, 0.9], [k.T(0.36), 0.9]], 0.018, k.painted(0.6), shade(k.paint, -0.35));
    k.sweep(k.T(0.4), k.round, [[0, 0.905], [0.012, 0.908], [0.014, 0.93], [0, 0.94]], k.painted(0.95));
    k.plate(1, 0.82, -0.004);
    k.roundel([0, 1.03, k.at(k.round, 1.03)[2] + 0.002], 0.045, 1);
    k.seam([[k.T(0.78), 1.14], [k.T(0.82), 0.95], [k.T(0.8), 0.6], [k.round, 0.585]]);
    k.block(k.soft([[k.T(0.6), 0.375], [k.T(0.8), 0.38], [k.T(0.8), 0.415], [k.T(0.6), 0.41]], 0.008), 0.006, [shade(red, -0.25), red]);
    k.shutTop('hood');

    for (const a of k.axles) k.lip(a, 0.04, 0.009, k.painted(0.55));
    door(k, [[z(1.42), 1.09], [z(1.4), 0.6], [z(1.42), 0.29], [z(2.52), 0.275], [z(2.53), 0.7], [z(2.55), 1.12]]);
    door(k, [[z(2.52), 0.275], [z(3.4), 0.3], [z(3.5), 0.6], [z(3.62), 0.8], [z(3.66), 1.13]]);
    for (const x of [2.36, 2.72]) k.handle(z(x), 0.945, k.painted(0.95), { long: 0.2 });
    // The sliding door's rail.
    k.sweep(k.Z(z(3.68)), k.Z(z(4.55)), [[-0.002, 1.075], [0.008, 1.078], [0.008, 1.092], [-0.002, 1.095]], silver);
    k.seam(k.soft(k.side([[z(3.84), 0.85], [z(4.02), 0.85], [z(4.02), 1.0], [z(3.84), 1.0]]), 0.03), 0.005, black, true);
    k.sweep(k.Z(k.archAt(k.axles[0], 1, k.arch + 0.05, 0.27)), k.Z(k.archAt(k.axles[1], -1, k.arch + 0.05, 0.27)), [[-0.02, 0.215], [0.012, 0.22], [0.014, 0.29], [-0.002, 0.32]], k.painted(0.35));
    rails(k, z(2.75), z(4.4), 0.62, 1.765, plastic);
    visor(k, 0.62, k.s.cabin[5][0] - 0.12, k.s.cabin[5][0] + 0.13, 0.03, k.painted(1));
    k.mirrors(-0.76, 1.185, k.painted(1), { wide: 0.17, high: 0.13 });
    k.wipers(0, [[-0.05, -0.68], [0.62, 0.02]]);
    k.wipers(1, [[0.08, -0.36]], 0.14);
  },
  wheel: { color: 0xd3d7da, rim: 0.68, spokes: 5, wide: [0.13, 0.12, 0.11], hub: 0.22, cap: 0xb4babf },
};

const suv: CloseCar = {
  design: ({ zF, zR }) => ({
    nose: zF + 0.012,
    tail: zR - 0.01,
    half: 0.98,
    noseRound: [0.42, 3.2],
    tailRound: [0.24, 3.6],
    side: [[0.28, 0.05], [0.4, 0.012], [0.53, 0], [0.75, 0.012], [0.98, 0], [1.08, 0.022], [1.18, 0.055]],
    front: [[0.28, 0.09], [0.4, 0.012], [0.55, 0], [0.8, 0.008], [1.0, 0.02], [1.12, 0.06]],
    back: [[0.3, 0.08], [0.4, 0], [0.62, 0.004], [0.66, 0.05], [0.9, 0.055], [1.05, 0.05], [1.17, 0.08]],
    top: [[zF, 1.12], [zF + 0.15, 1.145], [zF + 0.45, 1.18], [zF + 0.85, 1.2], [-1.12, 1.215], [0, 1.215], [2, 1.225], [zR, 1.22]],
    foot: [0.29, 0.31, 0.34],
    rows: [0.53, 0.62],
    shoulder: [0.04, 0.055],
    crown: [0.028, 0.01],
    hood: (u, t) => 0.01 * Math.min(1, 5 * t, 5 * (1 - t)) * Math.max(0, 1 - Math.abs(u - 0.66) / 0.14),
    hatch: true,
    frame: [0.012, black],
    darkPosts: [0],
    corners: 0.035,
    rear: [0.09, 0.94],
    zone: (_, y) => (y < 0.53 ? plastic : null),
  }),
  trim: (k, z) => {
    // Three heavy bars in a wide grille between lamps; a mesh intake; cladding with a pale skid plate.
    const grille = k.soft(k.nose([[0, 0.815], [0.43, 0.82], [0.5, 0.9], [0.5, 1.045], [0, 1.055]]), 0.022);
    k.recess(grille, 0.04, dark);
    k.rim(grille, 0.012, 0.01, 0x54585c);
    for (const y of [0.862, 0.93, 0.998]) k.sweep(0, k.N(0.465), [[-0.038, y - 0.015], [0.002, y - 0.012], [0.004, y + 0.01], [-0.038, y + 0.015]], 0x6b7075);
    const lampLine = k.soft([[k.N(0.535), 0.895], [k.N(0.8), 0.875], [k.Z(z(0.33)), 0.91], [k.Z(z(0.6)), 1.02], [k.Z(z(0.56)), 1.075], [k.Z(z(0.2)), 1.07], [k.N(0.535), 1.055]], 0.018);
    k.recess(lampLine, 0.022, clear, 0x2a2d30);
    k.projector(k.N(0.65), 0.965, 0.055, -0.018, 0xe8edf0);
    k.projector(k.N(0.79), 0.965, 0.045, -0.018, 0xe8edf0);
    k.sweep(k.N(0.55), k.Z(z(0.5)), [[-0.02, 1.038], [-0.002, 1.04], [-0.002, 1.052], [-0.02, 1.055]], 0xf4f7f9);
    k.decal([[k.Z(z(0.32)), 0.925], [k.Z(z(0.55)), 1.02], [k.Z(z(0.52)), 1.04], [k.Z(z(0.32)), 1.03]], -0.01, [shade(amber, -0.12), amber], 1);
    k.headlit(lampLine, 0.002);
    const lower = k.soft(k.nose([[0, 0.43], [0.46, 0.43], [0.52, 0.565], [0, 0.57]]), 0.012);
    k.recess(lower, 0.035, dark);
    k.mesh(lower, -0.024, 0.1, 0.01, 0x3a3e42);
    k.recess(k.soft([[k.N(0.64), 0.575], [k.Z(z(0.3)), 0.6], [k.Z(z(0.26)), 0.74], [k.N(0.62), 0.73]], 0.02), 0.03, 0x1f2224);
    k.sweep(k.N(0.65), k.Z(z(0.27)), [[-0.03, 0.715], [0.003, 0.717], [0.004, 0.735], [-0.03, 0.738]], silver);
    k.projector(k.N(0.78), 0.655, 0.04, -0.024);
    k.sweep(0, k.N(0.86), [[-0.004, 0.335], [0.012, 0.34], [0.014, 0.4], [-0.002, 0.412]], 0xb4b9bd, (w) => Math.max(0.2, w.nz ** 2));
    k.seam([[0, 0.765], [k.N(0.5), 0.775], [k.Z(z(0.3)), 0.8]]);
    k.roundel([0, 0.93, k.at(0, 0.93)[2] - 0.008], 0.055, -1);

    // C-shaped lamps, a chrome bar across, and the bumper's cladding with two square pipes.
    const tail = k.soft([[k.T(0.69), 0.93], [k.T(0.67), 1.13], [k.Z(z(4.5)), 1.145], [k.Z(z(4.56)), 1.1], [k.Z(z(4.78)), 0.94]], 0.02);
    k.block(tail, 0.014, [shade(red, -0.25), red]);
    const clearLens = k.soft([[k.T(0.74), 0.985], [k.T(0.73), 1.075], [k.T(0.88), 1.08], [k.T(0.88), 0.99]], 0.012);
    k.decal(clearLens, 0.0165, [0xc9cdd0, 0xf0f2f3], 2);
    k.reverselit(clearLens);
    k.taillit([[k.T(0.7), 1.085], [k.T(0.69), 1.12], [k.Z(z(4.52)), 1.135], [k.Z(z(4.6)), 1.07]]);
    k.sweep(k.T(0.665), k.round, [[0, 1.085], [0.018, 1.09], [0.02, 1.125], [0, 1.135]], silver);
    k.recess([[k.T(0.33), 0.86], [k.round, 0.86], [k.round, 1.035], [k.T(0.33), 1.035]], 0.018, k.painted(0.7), shade(k.paint, -0.35));
    k.plate(1, 0.947, -0.002);
    k.recess(k.soft(k.tail([[0.11, 0.725], [0, 0.725], [0, 0.765], [0.11, 0.765]]), 0.008), 0.015, dark);
    k.roundel([0, 1.11, k.at(k.round, 1.11)[2] + 0.02], 0.05, 1);
    k.seam([[k.T(0.76), 1.17], [k.T(0.7), 0.92], [k.T(0.72), 0.67], [k.round, 0.665]]);
    k.decal([[k.Z(z(4.42)), 0.53], [k.round, 0.53], [k.round, 0.605], [k.T(0.86), 0.605], [k.Z(z(4.5)), 0.6]], 0.0015, plastic, 1);
    k.block(k.soft([[k.T(0.5), 0.52], [k.T(0.72), 0.525], [k.T(0.72), 0.565], [k.T(0.5), 0.56]], 0.008), 0.006, [shade(red, -0.25), red]);
    k.sweep(k.T(0.8), k.round, [[0, 0.375], [0.014, 0.38], [0.016, 0.455], [0, 0.465]], 0xb4b9bd);
    k.pipe(0.56, 0.4, k.zR + 0.022, [0.095, 0.042], { both: true, long: 0.16 });
    k.shutTop('hood');

    for (const a of k.axles) k.lip(a, 0.075, 0.024, plastic, 0.33);
    const [a, b] = [k.Z(k.archAt(k.axles[0], 1, k.arch + 0.08, 0.42)), k.Z(k.archAt(k.axles[1], -1, k.arch + 0.08, 0.42))];
    k.sweep(a, b, [[-0.02, 0.31], [0.02, 0.32], [0.022, 0.5], [0, 0.535]], plastic);
    k.sweep(a + 0.06, b - 0.06, [[0.018, 0.448], [0.029, 0.459], [0.018, 0.47]], silver);
    door(k, [[z(1.63), 1.17], [z(1.62), 0.8], [z(1.63), 0.54], [z(2.64), 0.54], [z(2.67), 0.85], [z(2.7), 1.18]]);
    door(k, [[z(2.64), 0.54], [z(3.33), 0.54], [z(3.43), 0.72], [z(3.7), 0.9], [z(3.83), 1.05], [z(3.86), 1.18]]);
    for (const x of [2.48, 3.68]) k.handle(z(x), 1.05, x < 3 ? silver : k.painted(1), { long: 0.2 });
    rails(k, z(2.15), z(4.3), 0.6, 1.775, 0xb4b9bd, plastic);
    visor(k, 0.6, k.s.cabin[5][0] - 0.12, k.s.cabin[5][0] + 0.14, 0.02, k.painted(1));
    fin(k, z(4.1), k.painted(1), 0.05);
    k.mirrors(-0.5, 1.27, plastic, { wide: 0.18, high: 0.13 });
    k.wipers(0, [[-0.05, -0.66], [0.6, 0.02]]);
    k.wipers(1, [[0.02, 0.42]], 0.11);
  },
  wheel: { color: 0xc4c8cc, rim: 0.68, spokes: 5, wide: [0.045, 0.045, 0.06], split: 0.16, hub: 0.2, cap: 0x8d9398 },
};

const wagon: CloseCar = {
  design: ({ zF, zR }) => ({
    nose: zF + 0.1,
    tail: zR - 0.085,
    noseRound: [0.16, 3.6],
    tailRound: [0.16, 3.6],
    side: [[0.2, 0.05], [0.33, 0.012], [0.6, 0], [0.75, 0.004], [0.92, 0.036]],
    front: [[0.24, 0.05], [0.4, 0], [0.7, 0.004], [0.83, 0.02]],
    back: [[0.24, 0.06], [0.34, 0], [0.7, 0.004], [0.92, 0.03]],
    top: [[zF + 0.1, 0.855], [zF + 0.4, 0.895], [zF + 0.8, 0.94], [-0.85, 0.965], [-0.4, 0.97], [1, 0.97], [zR - 0.08, 0.965]],
    foot: [0.25, 0.21, 0.29],
    rows: [0.755],
    shoulder: [0.035, 0.035],
    crown: [0.02, 0.01],
    hood: (u, t) => 0.012 * Math.min(1, 8 * (1 - t)) * Math.max(0, 1 - Math.abs(u - 0.42) / 0.1),
    bow: [0.05, 0.02],
    hatch: true,
    bright: 0.014,
    corners: 0.03,
    rear: [0.05, 0.93],
  }),
  trim: (k, z) => {
    // The upright grille in its chrome shell, paired lamps, amber corners.
    const grille = k.soft(k.nose([[0, 0.535], [0.36, 0.535], [0.375, 0.8], [0, 0.808]]), 0.02);
    k.recess(grille, 0.02, dark);
    k.rim(grille, 0.024, 0.032, silver);
    for (let i = 1; i < 7; i++) k.sweep(0, k.N(0.365), [[-0.018, 0.532 + i * 0.038], [0.006, 0.535 + i * 0.038], [-0.018, 0.54 + i * 0.038]], 0x8f969b);
    for (const x of [0, 0.18]) k.sweep(k.N(x), k.N(x) + (x ? 0.012 : 0.007), [[-0.018, 0.54], [0.012, 0.542], [0.012, 0.8], [-0.018, 0.802]], silver);
    k.roundel([0, 0.832, k.at(0, 0.8)[2] - 0.03], 0.02, -1);
    const cluster = k.soft([[k.N(0.415), 0.56], [k.N(0.735), 0.56], [k.N(0.735), 0.782], [k.N(0.415), 0.782]], 0.018);
    k.recess(cluster, 0.018, [0xa9b3ba, 0xe6ecef], 0x2a2d30);
    k.rim(cluster, 0.01, 0.008, silver);
    k.seam([[k.N(0.575), 0.565], [k.N(0.575), 0.777]], 0.008, 0x6d767c);
    for (const x of [0.495, 0.655]) k.projector(k.N(x), 0.672, 0.066, -0.014, 0xf2f5f6, [0x8f9ba3, 0xffffff]);
    k.headlit(cluster, 0.002);
    k.block(k.soft([[k.N(0.755), 0.56], [k.Z(z(0.3)), 0.565], [k.Z(z(0.3)), 0.778], [k.N(0.755), 0.782]], 0.014), 0.012, [shade(amber, -0.15), amber]);
    // Rubber bumpers, chrome along their tops, lying closer along the sides.
    const hug = (w: { nz: number }) => 0.3 + 0.7 * w.nz ** 2;
    const bumper = (s0: number, s1: number, y: number, out: number) => {
      k.sweep(s0, s1, [[0, y - 0.07], [out - 0.008, y - 0.062], [out, y - 0.02], [out, y + 0.022], [out - 0.006, y + 0.03]], black, hug);
      k.sweep(s0, s1, [[out - 0.012, y + 0.024], [out + 0.004, y + 0.028], [out + 0.002, y + 0.052], [out - 0.02, y + 0.064], [0, y + 0.066]], silver, hug);
    };
    bumper(0, k.Z(k.archAt(k.axles[0], -1, k.arch + 0.05, 0.42)), 0.435, 0.092);
    bumper(k.Z(k.archAt(k.axles[1], 1, k.arch + 0.05, 0.42)), k.round, 0.435, 0.078);

    const tail = k.soft([[k.T(0.68), 0.525], [k.T(0.68), 0.79], [k.Z(z(4.42)), 0.79], [k.Z(z(4.44)), 0.525]], 0.016);
    k.block(tail, 0.014, [shade(red, -0.2), red]);
    k.decal([[k.T(0.69), 0.715], [k.T(0.69), 0.782], [k.Z(z(4.43)), 0.782], [k.Z(z(4.435)), 0.715]], 0.0165, [shade(amber, -0.15), amber], 2);
    k.decal([[k.T(0.69), 0.535], [k.T(0.69), 0.59], [k.T(0.85), 0.59], [k.T(0.85), 0.535]], 0.0165, [0xc6cbce, 0xf0f2f3], 2);
    k.reverselit([[k.T(0.695), 0.54], [k.T(0.695), 0.585], [k.T(0.845), 0.585], [k.T(0.845), 0.54]]);
    k.taillit([[k.T(0.69), 0.595], [k.T(0.69), 0.71], [k.Z(z(4.43)), 0.71], [k.Z(z(4.435)), 0.595]]);
    k.recess([[k.T(0.3), 0.575], [k.round, 0.575], [k.round, 0.765], [k.T(0.3), 0.765]], 0.016, k.painted(0.6), shade(k.paint, -0.35));
    k.plate(1, 0.665, -0.002);
    k.sweep(k.T(0.3), k.round, [[0, 0.775], [0.016, 0.778], [0.018, 0.795], [0, 0.802]], silver);
    k.roundel([0, 0.86, k.at(k.round, 0.86)[2] + 0.002], 0.04, 1);
    k.seam([[k.T(0.74), 0.93], [k.T(0.66), 0.82], [k.T(0.655), 0.52], [k.round, 0.52]]);
    k.shutTop('hood');

    for (const a of k.axles) k.lip(a, 0.03, 0.01, k.painted(0.6));
    door(k, [[z(1.44), 0.93], [z(1.42), 0.6], [z(1.4), 0.36], [z(2.51), 0.35], [z(2.52), 0.7], [z(2.53), 0.935]]);
    door(k, [[z(2.51), 0.35], [z(3.15), 0.35], [z(3.22), 0.52], [z(3.38), 0.68], [z(3.42), 0.935]]);
    // Chrome and rubber along the waist, a dark sill, chrome handles.
    k.sweep(k.Z(z(0.34)), k.Z(z(4.4)), [[-0.002, 0.742], [0.009, 0.748], [0.011, 0.762], [-0.002, 0.768]], (j) => (j === 2 ? black : silver));
    k.sweep(k.Z(k.archAt(k.axles[0], 1, k.arch + 0.04, 0.27)), k.Z(k.archAt(k.axles[1], -1, k.arch + 0.04, 0.27)), [[-0.012, 0.215], [0.01, 0.22], [0.012, 0.31], [-0.002, 0.33]], plastic);
    for (const x of [2.37, 3.24]) k.handle(z(x), 0.832, silver, { high: 0.02 });
    rails(k, z(2.05), z(4.02), 0.53, 1.455, silver);
    k.mirrors(-0.33, 1.02, 0xb9bec2, { wide: 0.16, high: 0.105, under: black });
    k.wipers(0, [[-0.1, -0.56], [0.48, -0.02]]);
    k.wipers(1, [[-0.02, 0.36]], 0.06);
    k.pipe(-0.55, 0.27, k.zR - 0.07, 0.026);
  },
  wheel: { color: 0xc9cdd0, rim: 0.7, spokes: 0, wide: [0, 0, 0], hub: 0.24, cap: 0xdfe2e4, holes: 14, hole: [0.86, 0.03] },
};

const rs6: CloseCar = {
  design: ({ zF, zR, axles }) => ({
    nose: zF + 0.004,
    tail: zR + 0.008,
    noseRound: [0.5, 2.8],
    tailRound: [0.36, 3],
    side: [[0.16, 0.05], [0.26, 0.02], [0.45, 0.018], [0.7, 0.014], [0.8, 0.028], [0.98, 0.1]],
    front: [[0.14, 0.04], [0.22, 0], [0.5, 0.004], [0.66, 0.02], [0.76, 0.08]],
    back: [[0.16, 0.12], [0.24, 0.03], [0.44, 0], [0.62, 0.012], [0.68, 0.04], [0.88, 0.05], [1.0, 0.075]],
    top: [[zF, 0.775], [zF + 0.15, 0.81], [zF + 0.4, 0.865], [zF + 0.8, 0.935], [-1.1, 0.985], [-0.7, 1.005], [0.5, 1.015], [2, 1.03], [2.48, 1.03], [zR, 0.985]],
    // Blistered arches, as if set on over the doors.
    swell: (z, y) => axles.reduce((t, a) => t + 0.016 * Math.exp(-(((z - a) / 0.52) ** 4)) * Math.max(0, 1 - Math.abs(y - 0.55) / 0.42), 0),
    foot: [0.17, 0.17, 0.24],
    rows: [0.44, 0.66],
    shoulder: [0.045, 0.06],
    crown: [0.03, 0.012],
    hood: (u, t) => 0.011 * Math.min(1, 5 * t, 5 * (1 - t)) * (Math.max(0, 1 - Math.abs(u - 0.38) / 0.12) + Math.max(0, 1 - Math.abs(u - 0.72) / 0.12)),
    frame: [0.014, black],
    darkPosts: [0, 1],
    corners: 0.045,
  }),
  trim: (k, z) => {
    // One great woven grille, and a woven duct standing each side of it.
    const grille = k.soft(k.nose([[0, 0.275], [0.4, 0.275], [0.55, 0.47], [0.49, 0.67], [0, 0.68]]), 0.018);
    k.recess(grille, 0.05, dark);
    k.rim(grille, 0.012, 0.012, 0x1c1e21);
    k.mesh(k.nose([[0, 0.285], [0.39, 0.285], [0.535, 0.47], [0.48, 0.655], [0, 0.665]]), -0.03, 0.075, 0.009, 0x3b3f44, 0.8);
    const duct = k.soft([[k.N(0.56), 0.24], [k.Z(z(0.34)), 0.26], [k.Z(z(0.36)), 0.52], [k.N(0.8), 0.45], [k.N(0.68), 0.36]], 0.015);
    k.recess(duct, 0.045, dark);
    k.mesh([[k.N(0.66), 0.265], [k.Z(z(0.32)), 0.275], [k.Z(z(0.34)), 0.48], [k.N(0.82), 0.43]], -0.026, 0.065, 0.008, 0x3b3f44, 0.8);
    k.sweep(0, k.Z(z(0.5)), [[-0.06, 0.135], [0.0, 0.138], [0.002, 0.165], [-0.02, 0.19]], plastic);
    const lampLine = k.soft([[k.N(0.56), 0.695], [k.N(0.76), 0.672], [k.Z(z(0.3)), 0.7], [k.Z(z(0.6)), 0.81], [k.Z(z(0.5)), 0.825], [k.Z(z(0.25)), 0.782], [k.N(0.56), 0.73]], 0.01);
    k.recess(lampLine, 0.024, [0x15181b, 0x3a4249], 0x15171a);
    for (let i = 0; i < 6; i++) {
      const s = lerp(k.N(0.6), k.Z(z(0.42)), i / 5);
      const y = 0.705 + i * 0.012;
      k.decal([[s, y], [s + 0.022, y], [s + 0.034, y + 0.055], [s + 0.012, y + 0.055]], -0.012, 0xf2f7fb, 2);
    }
    k.headlit(lampLine, -0.004);
    k.roundel([0, 0.63, k.at(0, 0.63)[2] - 0.004], 0.04, -1);
    k.seam([[0, 0.71], [k.N(0.5), 0.7]]);

    // Lamps drawn out thin toward the middle; a black diffuser and two great oval pipes.
    const tail = k.soft([[k.T(0.35), 0.845], [k.T(0.36), 0.9], [k.T(0.7), 0.935], [k.Z(z(4.6)), 0.94], [k.Z(z(4.72)), 0.86], [k.T(0.72), 0.805]], 0.014);
    k.block(tail, 0.01, [0x3a1215, 0x7a1c1e]);
    k.decal([[k.T(0.37), 0.875], [k.T(0.375), 0.89], [k.T(0.7), 0.922], [k.Z(z(4.62)), 0.928], [k.Z(z(4.64)), 0.908], [k.T(0.7), 0.9]], 0.0125, 0xff5a48, 2);
    for (let i = 0; i < 5; i++) k.decal([[k.T(0.72 - i * 0.055), 0.83 + i * 0.006], [k.T(0.735 - i * 0.055), 0.83 + i * 0.006], [k.T(0.735 - i * 0.055), 0.89 - i * 0.002], [k.T(0.72 - i * 0.055), 0.89 - i * 0.002]], 0.0125, 0xe8463a, 2);
    k.taillit(tail);
    k.recess([[k.T(0.3), 0.66], [k.round, 0.655], [k.round, 0.8], [k.T(0.3), 0.8]], 0.018, k.painted(0.6), shade(k.paint, -0.35));
    k.plate(1, 0.728, -0.004, { h: 0.125 });
    k.roundel([0, 0.9, k.at(k.round, 0.9)[2] + 0.002], 0.04, 1);
    k.seam([[k.T(0.6), 0.81], [k.T(0.55), 0.64], [k.round, 0.63]]);
    k.recess(k.soft([[k.T(0.86), 0.25], [k.round, 0.25], [k.round, 0.42], [k.T(0.5), 0.42], [k.T(0.62), 0.45], [k.T(0.86), 0.45]], 0.012), 0.03, 0x1d1f22, dark);
    for (const x of [0.12, 0.27, 0.42]) k.sweep(k.T(x + 0.01), k.T(x), [[-0.028, 0.255], [0.004, 0.258], [-0.006, 0.39], [-0.028, 0.4]], plastic);
    k.pipe(0.63, 0.33, k.zR - 0.005, [0.115, 0.062], { both: true });
    k.block([[k.Z(z(4.66)), 0.34], [k.Z(z(4.69)), 0.34], [k.Z(z(4.69)), 0.47], [k.Z(z(4.66)), 0.47]], 0.005, [shade(red, -0.25), red]);
    k.shutTop('hood', 0.02);

    for (const a of k.axles) k.lip(a, 0.03, 0.008, k.painted(0.5));
    door(k, [[z(1.62), 0.985], [z(1.62), 0.6], [z(1.6), 0.25], [z(2.76), 0.24], [z(2.77), 0.6], [z(2.8), 1.0]]);
    door(k, [[z(2.76), 0.24], [z(3.35), 0.25], [z(3.46), 0.46], [z(3.66), 0.72], [z(3.72), 0.85], [z(3.7), 1.0]]);
    k.seam([[k.Z(z(1.7)), 0.46], [k.Z(z(3.38)), 0.52]], 0.005, shade(k.paint, -0.4));
    k.sweep(k.Z(k.archAt(k.axles[0], 1, k.arch + 0.04, 0.2)), k.Z(k.archAt(k.axles[1], -1, k.arch + 0.04, 0.2)), [[-0.03, 0.135], [0.012, 0.14], [0.016, 0.185], [-0.004, 0.225]], plastic);
    for (const x of [2.6, 3.52]) k.handle(z(x), x < 3 ? 0.875 : 0.905, k.painted(0.95), { long: 0.19 });
    rails(k, z(2.3), z(4.1), 0.52, 1.445, black);
    visor(k, 0.52, k.s.cabin[5][0] - 0.06, k.s.cabin[6][0] + 0.12, 0.05, black);
    fin(k, z(3.85), k.painted(1), 0.05);
    k.mirrors(-0.47, 1.06, black, { wide: 0.16 });
    k.wipers(0, [[-0.05, -0.56], [0.52, 0.02]]);
    k.wipers(1, [[0.02, 0.38]], 0.1);
  },
  wheel: { color: 0x2b2e31, rim: 0.83, spokes: 5, wide: [0.034, 0.03, 0.04], split: 0.2, hub: 0.17, cap: 0x4a4f54, caliper: 0xc0281f },
};

const circle = (s: number, y: number, r: number, n = 12): P2[] => Array.from({ length: n }, (_, i): P2 => [s + Math.cos((i * 2 * Math.PI) / n) * r, y + Math.sin((i * 2 * Math.PI) / n) * r]);

/** Rubber hanging behind each wheel. */
function mudFlaps(k: CloseKit, color: Color, low = 0.11, axles: readonly number[] = k.axles) {
  const { track, wheelWidth, wheelRadius } = k.spec;
  for (const a of axles) k.t.box(track / 2, (wheelRadius * 0.98 + low) / 2, a + wheelRadius * 1.1 + 0.03, wheelWidth - 0.006, wheelRadius * 0.98 - low, 0.014, color);
}

const offroad: CloseCar = {
  design: ({ zF, zR }) => ({
    nose: zF + 0.08,
    tail: zR - 0.21,
    half: 0.872,
    noseRound: [0.09, 6],
    tailRound: [0.08, 6],
    side: [[0.5, 0], [1.16, 0], [1.22, 0.012], [1.3, 0.03]],
    front: [[0.5, 0.01], [1.05, 0], [1.2, 0.015]],
    back: [[0.5, 0], [1.3, 0.005]],
    top: [[zF, 1.1], [zF + 0.14, 1.17], [zF + 0.28, 1.225], [-0.86, 1.262], [-0.6, 1.285], [2.4, 1.285]],
    foot: [0.62, 0.5, 0.6],
    rows: [0.71, 1.07],
    shoulder: [0.02, 0.03],
    crown: [0.012, 0.01],
    // The bonnet stands proud between the flat-topped wings.
    hood: (u, t) => 0.02 * Math.min(1, 10 * t, 12 * (1 - t)) * (u < 0.66 ? 1 : 0),
    bow: [0.01, 0.004],
    hatch: true,
    rearFrom: 7,
    corners: 0.03,
    darkPosts: [1],
    roofPaint: 0xefe7cf,
  }),
  trim: (k, z) => {
    const cream = 0xefe7cf,
      steel = 0x34383b;
    // A flat black face between the wings: a slatted grille, a round lamp each side of it.
    const mask = k.nose([[0, 0.715], [0.7, 0.715], [0.7, 1.055], [0, 1.055]]);
    k.block(mask, 0.012, 0x26292b, 0x26292b, 0.006);
    k.block(k.soft(k.nose([[0, 0.735], [0.385, 0.735], [0.385, 1.04], [0, 1.04]]), 0.01), 0.026, dark, 0x33373a);
    for (let i = 0; i < 7; i++) k.sweep(0, k.N(0.372), [[0.024, 0.752 + i * 0.041], [0.038, 0.756 + i * 0.041], [0.036, 0.772 + i * 0.041], [0.024, 0.776 + i * 0.041]], 0x4b5054);
    const face = k.at(0, 0.9)[2] - 0.012;
    k.roundLamp([0.56, 0.905, face - 0.012], 0.092);
    for (const [y, r, lo, hi] of [[1.105, 0.032, 0xb9c1c6, 0xf4f7f9], [0.8, 0.036, shade(amber, -0.15), amber]] as const) k.block(circle(k.N(0.775), y, r), 0.022, [lo, hi], 0x2a2d30);
    // A channel of steel for a bumper, on the chassis's ends.
    k.t.tube([[0, 0], [0.86, 0], [0.895, 0.02]].map(([x, back]): Vec3[] => [[x, 0.505, k.zF + 0.06 + back], [x, 0.505, k.zF + back], [x, 0.655, k.zF + back], [x, 0.655, k.zF + 0.06 + back]]), steel);
    for (const x of [0.42]) k.t.box(x, 0.56, k.zF + 0.16, 0.09, 0.12, 0.26, 0x222426);
    k.one.box(0.08, 0.32, k.axles[0], 0.26, 0.21, 0.26, 0x2a2b2d);
    k.t.box(0.4, 0.46, (k.axles[0] + k.axles[1]) / 2, 0.08, 0.1, k.axles[1] - k.axles[0] + 0.5, 0x232527);
    k.spare([0, 1.385, z(0.83)], 'y', 0.372, 0.21, cream);

    // The tail: a door with a spare on it, glass in it and at the corners, small round lamps.
    const pane: [Color, Color] = [0x1b3443, 0x4c7f90];
    for (const [x0, x1, y0, y1] of [[0, 0.36, 1.36, 1.78], [0.545, 0.71, 1.36, 1.73]]) {
      const ring = (d: number): P2[] => [[x0 ? x0 - d : 0, y0 - d], [x1 + d, y0 - d], [x1 + d, y1 + d], [x0 ? x0 - d : 0, y1 + d]];
      k.onTail(ring(0.014), 0.014, 0x24272a, { layer: 2 });
      k.onTail(ring(0), 0.0155, pane, { layer: 3 });
    }
    k.onTail([[0, 1.8], [0.78, 1.8], [0.76, 1.97], [0, 1.97]], 0.013, cream, { layer: 1 });
    k.onTail([[0.436, 1.3], [0.442, 1.3], [0.442, 1.8], [0.436, 1.8]], 0.012, black, { layer: 2 });
    k.seam([[k.T(0.44), 1.27], [k.T(0.44), 0.66], [k.round, 0.655]]);
    k.spare([0, 1.12, k.zR - 0.112], 'z', k.spec.wheelRadius * 0.98, 0.21, cream);
    k.t.box(0, 1.12, k.zR - 0.21, 0.16, 0.16, 0.06, 0x2a2d30);
    const round = (y: number, r: number, lo: Color, hi: Color) => k.block(circle(k.T(0.75), y, r), 0.022, [lo, hi], 0x2a2d30);
    round(1.12, 0.045, shade(red, -0.25), red);
    round(0.86, 0.04, shade(amber, -0.15), amber);
    k.taillit(circle(k.T(0.75), 1.12, 0.04), 0.024);
    k.block(k.tail([[0.66, 0.685], [0.77, 0.685], [0.77, 0.745], [0.66, 0.745]]), 0.012, [shade(red, -0.25), red]);
    k.t.tube([0, 0.86].map((x): Vec3[] => [[x, 0.5, k.zR - 0.21], [x, 0.5, k.zR - 0.1], [x, 0.635, k.zR - 0.1], [x, 0.635, k.zR - 0.21]]), steel);
    k.plate(1, 0.78, 0.01, { w: 0.28, h: 0.1 });
    // The spare hides that one, so a plate of your own goes on the bumper.
    k.plateAt = { y: 0.5675, z: k.zR - 0.1, w: 0.28, h: 0.12 };

    // The cream hardtop's sides over the glass, with the alpine lights let into them.
    k.onSide([[-0.42, 1.79], [2.29, 1.8], [2.29, 1.975], [0.32, 1.97], [-0.18, 1.86], [-0.38, 1.83]], 0.013, cream, 1);
    for (const [d, off, c] of [[0.014, 0.015, 0x24272a], [0, 0.0165, 0x2f5566]] as const) k.onSide([[0.68 - d, 1.845 - d], [1.71 + d, 1.845 - d], [1.71 + d, 1.925 + d], [0.68 - d, 1.925 + d]], off, c, 2);
    k.shutTop('hood', 0.004);
    for (const a of k.axles) k.lip(a, 0.095, 0.032, 0x303336, 0.55, 14);
    // Doors between capping strips, their hinges outside, and flat black handles.
    const cab = z(1.26);
    k.sweep(k.Z(z(0.3)), k.Z(z(4.3)), [[0, 1.17], [0.008, 1.174], [0.008, 1.196], [0, 1.2]], k.painted(1));
    door(k, [[cab, 1.26], [cab, 0.53], [z(2.19), 0.53], [z(2.19), 1.27]]);
    door(k, [[z(2.19), 0.53], [z(2.86), 0.53], [z(3.08), 0.9], [z(3.08), 1.27]]);
    for (const x of [1.3, 2.24]) for (const y of [0.68, 1.1]) k.t.box(k.half + 0.004, y, z(x), 0.016, 0.075, 0.07, k.painted(0.8));
    for (const x of [2.03, 2.88]) k.handle(z(x), 1.06, black, { long: 0.15, high: 0.032, out: 0.014 });
    k.block(k.side([[z(0.34), 1.065], [z(0.43), 1.065], [z(0.43), 1.1], [z(0.34), 1.1]]), 0.01, [shade(amber, -0.15), amber]);
    mudFlaps(k, 0x232527, 0.23);
    k.mirrors(-0.74, 1.45, plastic, { x: 0.94, wide: 0.1, high: 0.19, deep: 0.05, stalk: true, foot: false });
    k.wipers(0, [[-0.12, -0.58], [0.5, 0.04]]);
  },
  wheel: { color: 0xe5e0cb, rim: 0.54, spokes: 0, wide: [0, 0, 0], hub: 0.16, cap: 0x2a2d30, holes: 8, hole: [0.72, 0.045], knobs: true },
};

const pickup: CloseCar = {
  design: ({ zF, zR }) => ({
    nose: zF + 0.14,
    tail: zR - 0.09,
    half: 0.832,
    noseRound: [0.2, 4],
    tailRound: [0.07, 6],
    side: [[0.55, 0.03], [0.68, 0], [1.05, 0], [1.1, 0.012], [1.33, 0.04]],
    front: [[0.6, 0.05], [0.72, 0], [0.92, 0.002], [0.95, 0.03], [1.13, 0.04]],
    back: [[0.6, 0.02], [0.9, 0], [1.3, 0]],
    top: [[zF + 0.14, 1.135], [zF + 0.3, 1.225], [zF + 0.55, 1.31], [-1.2, 1.345], [-0.7, 1.35], [0.7, 1.35], [zR, 1.35]],
    foot: [0.68, 0.58, 0.68],
    rows: [0.92],
    shoulder: [0.025, 0.03],
    crown: [0.016, 0.01],
    hood: (u, t) => 0.01 * Math.min(1, 5 * t, 5 * (1 - t)) * Math.max(0, 1 - Math.abs(u - 0.6) / 0.2),
    bow: [0.04, 0.008],
    bed: true,
    corners: 0.035,
    frame: [0.012, black],
  }),
  trim: (k, z) => {
    const tube = (points: Vec3[], r: number, color: Color = 0x1d2023) => {
      for (let i = 1; i < points.length; i++) k.t.cylinder(points[i - 1], points[i], r, r, 6, color);
    };
    const yellow = { glass: [0xb98a10, 0xffd84a] as [Color, Color], lit: false, n: 12 };
    // Square lamps and amber corners either side of a slatted grille, over a heavy black bumper.
    k.recess(k.nose([[0, 0.965], [0.415, 0.965], [0.415, 1.095], [0, 1.095]]), 0.025, dark);
    for (const y of [0.995, 1.03, 1.065]) k.sweep(0, k.N(0.41), [[-0.024, y - 0.008], [0, y - 0.006], [0, y + 0.006], [-0.024, y + 0.008]], 0x3a3e42);
    const lens = k.soft([[k.N(0.44), 0.965], [k.N(0.66), 0.965], [k.N(0.66), 1.095], [k.N(0.44), 1.095]], 0.012);
    k.recess(lens, 0.014, clear, 0x9aa3a9);
    k.rim(lens, 0.01, 0.006, silver);
    k.projector(k.N(0.55), 1.03, 0.055, -0.01, 0xf2f5f6, [0x8f9ba3, 0xffffff]);
    k.headlit(lens, 0.002);
    k.block([[k.N(0.68), 0.955], [k.Z(z(0.36)), 0.955], [k.Z(z(0.36)), 1.1], [k.N(0.68), 1.1]], 0.012, [shade(amber, -0.15), amber]);
    const close = (w: { nz: number }) => 0.35 + 0.65 * w.nz ** 2;
    k.sweep(0, k.Z(z(0.42)), [[0, 0.715], [0.05, 0.72], [0.062, 0.75], [0.062, 0.86], [0.05, 0.885], [0, 0.905]], 0x2a2d30, close);
    k.block(k.nose([[0.47, 0.775], [0.65, 0.775], [0.65, 0.83], [0.47, 0.83]]), 0.066, [shade(amber, -0.15), amber]);
    // The bull bar with its two lamps.
    const f = k.zF + 0.036;
    tube([[0.4, 0.62, f + 0.05], [0.4, 0.72, f], [0.39, 0.94, f], [0.33, 1.03, f + 0.004], [0, 1.03, f + 0.004]], 0.033);
    tube([[0, 0.665, f + 0.02], [0.4, 0.665, f + 0.02]], 0.026);
    k.roundLamp([0.19, 0.86, f + 0.03], 0.072, yellow);
    tube([[0.19, 0.78, f + 0.05], [0.19, 0.67, f + 0.03]], 0.014);
    k.one.box(0, 0.36, k.axles[0] - 0.1, 1.0, 0.06, 0.5, 0x8c9095);
    for (const a of k.axles) {
      k.one.cylinder([-0.6, k.hubY, a], [0.6, k.hubY, a], 0.045, 0.045, 8, 0x232527);
      k.one.blob(0.06, k.hubY, a, 0.13, 0.13, 0.14, 0x232527, 7);
    }
    k.t.box(0.42, 0.55, (k.axles[0] + k.axles[1]) / 2 + 0.2, 0.08, 0.1, 3.6, 0x232527);

    // The bed, the hoop over its front with four lamps, braced back to the rails.
    const cabEnd = k.s.cabin[7][0];
    k.bed(cabEnd + 0.012, 0.95, 0x33363a);
    const [hz, top] = [cabEnd + 0.1, 1.9];
    tube([[0.62, 1.345, hz], [0.6, top - 0.09, hz], [0.53, top, hz], [0, top, hz]], 0.042);
    tube([[0.59, top - 0.08, hz + 0.02], [0.63, 1.35, hz + 0.72]], 0.036);
    for (const x of [0.12, 0.36]) {
      k.roundLamp([x, 1.974, hz - 0.05], 0.072, yellow);
      k.t.cone([x, 1.974, hz - 0.02], [x, 1.974, hz + 0.06], 0.078, 8, 0x1d2023);
      k.t.box(x, 1.915, hz, 0.03, 0.05, 0.03, 0x1d2023);
    }
    // The cab's back window, its sliding frames.
    for (const x of [0.18]) k.onTail([[x - 0.012, 1.43], [x + 0.012, 1.43], [x + 0.012, 1.75], [x - 0.012, 1.75]], 0.008, black, { layer: 2 });
    const line = k.Z(cabEnd + 0.035);
    k.seam([[line, 0.6], [line, 1.33]], 0.016, 0x121315);

    // The tailgate between upright lamps, a step bumper under it.
    const tail: P2[] = [[k.T(0.665), 0.88], [k.T(0.665), 1.245], [k.Z(z(4.63)), 1.245], [k.Z(z(4.63)), 0.88]];
    k.block(tail, 0.012, [shade(red, -0.2), red]);
    k.decal([[k.T(0.675), 1.13], [k.T(0.675), 1.237], [k.Z(z(4.64)), 1.237], [k.Z(z(4.64)), 1.13]], 0.0145, [shade(amber, -0.15), amber], 2);
    k.decal([[k.T(0.675), 1.05], [k.T(0.675), 1.125], [k.Z(z(4.64)), 1.125], [k.Z(z(4.64)), 1.05]], 0.0145, [0xc6cbce, 0xf0f2f3], 2);
    k.reverselit([[k.T(0.68), 1.055], [k.T(0.68), 1.12], [k.Z(z(4.63)), 1.12], [k.Z(z(4.63)), 1.055]]);
    k.taillit([[k.T(0.675), 0.89], [k.T(0.675), 1.045], [k.Z(z(4.64)), 1.045], [k.Z(z(4.64)), 0.89]]);
    k.seam([[k.T(0.63), 1.33], [k.T(0.63), 0.9], [k.round, 0.9]]);
    k.block(k.soft(k.tail([[0.1, 1.215], [0, 1.215], [0, 1.27], [0.1, 1.27]]), 0.01), 0.012, black);
    k.block(k.tail([[0.55, 0.95], [0, 0.95], [0, 1.16], [0.55, 1.16]]), 0.004, k.painted(0.8), k.painted(0.6), 0.012);
    k.plate(1, 1.05, 0.014);
    k.t.tube([0, 0.3, 0.8].map((x): Vec3[] => [[x, x < 0.4 ? 0.7 : 0.74, k.zR - 0.12], [x, x < 0.4 ? 0.7 : 0.74, k.zR], [x, 0.84, k.zR], [x, 0.85, k.zR - 0.12]]), 0x2a2d30);
    k.pipe(0.5, 0.62, k.zR - 0.12, 0.03);
    k.shutTop('hood', 0.004);

    for (const a of k.axles) k.lip(a, 0.1, 0.036, 0x26282b, 0.66, 10);
    door(k, [[z(1.49), 1.33], [z(1.49), 0.9], [z(1.53), 0.62], [z(2.37), 0.62], [z(2.37), 1.34]]);
    k.sweep(k.Z(z(1.35)), k.Z(z(2.7)), [[-0.01, 0.58], [0.01, 0.585], [0.012, 0.625], [0, 0.64]], plastic);
    k.sweep(k.Z(z(0.75)), k.Z(z(4.6)), [[0, 1.095], [0.006, 1.098], [0.006, 1.108], [0, 1.112]], k.painted(0.9));
    k.handle(z(2.22), 1.215, silver, { long: 0.15, high: 0.02 });
    mudFlaps(k, 0x232527, 0.335, [k.axles[1]]);
    k.mirrors(-0.38, 1.44, plastic, { x: 0.89, wide: 0.15, high: 0.13, deep: 0.07 });
    k.wipers(0, [[-0.05, -0.5], [0.5, 0.05]]);
  },
  wheel: { color: 0xbfc5cb, rim: 0.56, spokes: 0, wide: [0, 0, 0], hub: 0.15, cap: 0x54595d, holes: 8, hole: [0.68, 0.075], knobs: true },
};

const maluch: CloseCar = {
  design: ({ zF, zR }) => ({
    nose: zF + 0.075,
    tail: zR - 0.06,
    noseRound: [0.12, 4.5],
    tailRound: [0.12, 4.5],
    side: [[0.18, 0.03], [0.3, 0.004], [0.56, 0], [0.68, 0.012], [0.85, 0.05]],
    front: [[0.18, 0.03], [0.3, 0], [0.6, 0.006], [0.7, 0.03]],
    back: [[0.18, 0.04], [0.3, 0], [0.6, 0.006], [0.68, 0.02]],
    top: [[zF + 0.075, 0.735], [zF + 0.18, 0.785], [zF + 0.5, 0.85], [-0.8, 0.868], [0.3, 0.875], [1.1, 0.89], [1.2, 0.84], [1.3, 0.76], [zR - 0.06, 0.7]],
    foot: [0.2, 0.18, 0.21],
    rows: [0.68],
    shoulder: [0.026, 0.03],
    crown: [0.018, 0.008],
    bow: [0.035, 0.012],
    square: true,
    corners: 0.035,
    frame: [0.006, 0x3a3e42],
  }),
  trim: (k, z) => {
    // Square lamps at the corners of a plain nose, amber under them, black bumpers right round.
    const lens = k.soft([[k.N(0.335), 0.5], [k.N(0.59), 0.5], [k.N(0.59), 0.672], [k.N(0.335), 0.672]], 0.022);
    k.recess(lens, 0.012, clear, 0x2a2d30);
    k.rim(lens, 0.012, 0.012, 0x3a3e42);
    k.projector(k.N(0.462), 0.587, 0.075, -0.008, 0xf2f5f6, [0x8f9ba3, 0xffffff]);
    k.headlit(lens, 0.002);
    k.block(k.soft([[k.N(0.36), 0.418], [k.N(0.57), 0.418], [k.N(0.57), 0.475], [k.N(0.36), 0.475]], 0.01), 0.01, [shade(amber, -0.15), amber]);
    k.block(k.soft(k.nose([[0, 0.535], [0.085, 0.535], [0.085, 0.578], [0, 0.578]]), 0.006), 0.006, 0x1e2022, silver, 0.003);
    const hug = (w: { nz: number }) => 0.3 + 0.7 * w.nz ** 2;
    const bumper = (s0: number, s1: number, out: number) => k.sweep(s0, s1, [[0, 0.235], [out * 0.8, 0.24], [out, 0.27], [out, 0.345], [out * 0.8, 0.385], [0, 0.392]], 0x2a2d30, hug);
    bumper(0, k.Z(k.archAt(k.axles[0], -1, k.arch + 0.04, 0.3)), 0.07);
    bumper(k.Z(k.archAt(k.axles[1], 1, k.arch + 0.04, 0.3)), k.round, 0.055);

    const tail = k.soft([[k.T(0.45), 0.455], [k.T(0.45), 0.645], [k.Z(z(2.93)), 0.645], [k.Z(z(2.93)), 0.455]], 0.012);
    k.block(tail, 0.014, [shade(red, -0.2), red]);
    k.decal([[k.T(0.46), 0.565], [k.T(0.46), 0.637], [k.Z(z(2.935)), 0.637], [k.Z(z(2.935)), 0.565]], 0.0165, [shade(amber, -0.15), amber], 2);
    k.taillit([[k.T(0.46), 0.462], [k.T(0.46), 0.56], [k.Z(z(2.935)), 0.56], [k.Z(z(2.935)), 0.462]]);
    k.plate(1, 0.52, 0.004, { w: 0.3, h: 0.13 });
    k.block(circle(k.round - 0.0, 0.632, 0.012, 8).map(([s, y]): P2 => [Math.min(s, k.round), y]), 0.01, black);
    k.seam([[k.T(0.43), 0.67], [k.T(0.43), 0.43], [k.round, 0.42]]);
    // The engine lid's two louvers, five slots each.
    for (let i = 0; i < 5; i++) {
      const at = k.s.cabin[7][0] + 0.055 + i * 0.024;
      k.onTop([[0.09, at], [0.43, at], [0.43, at + 0.012], [0.09, at + 0.012]], 0.004, 0x1e2022);
    }
    k.shutTop('hood', 0.02);

    for (const a of k.axles) k.lip(a, 0.032, 0.012, k.painted(0.55));
    door(k, [[z(0.93), 0.84], [z(0.92), 0.55], [z(0.94), 0.27], [z(1.96), 0.27], [z(1.97), 0.6], [z(1.96), 0.86]]);
    // The crease along the side, the ear-like slots on the back pillar, repeaters, a flat handle.
    k.seam([[k.Z(z(0.3)), 0.685], [k.Z(z(2.85)), 0.685]], 0.009, shade(k.paint, -0.28));
    for (let i = 0; i < 5; i++) {
      const at = z(2.58) + i * 0.042;
      k.decal(k.side([[at, 0.725], [at + 0.02, 0.725], [at + 0.052, 0.8], [at + 0.032, 0.8]]), 0.002, 0x1e2022, 1);
    }
    for (const [x, y] of [[0.22, 0.6], [0.8, 0.735]]) k.block(k.soft(k.side([[z(x) - 0.028, y - 0.016], [z(x) + 0.028, y - 0.016], [z(x) + 0.028, y + 0.016], [z(x) - 0.028, y + 0.016]]), 0.008), 0.008, [shade(amber, -0.15), amber]);
    k.handle(z(1.83), 0.765, 0x2a2d30, { long: 0.13, high: 0.026, out: 0.014 });
    k.sweep(k.Z(k.archAt(k.axles[0], 1, k.arch + 0.03, 0.22)), k.Z(k.archAt(k.axles[1], -1, k.arch + 0.03, 0.22)), [[-0.014, 0.176], [0.004, 0.18], [0.005, 0.212], [-0.002, 0.22]], shade(k.paint, -0.3));
    k.mirrors(-0.5, 0.95, 0x2a2d30, { x: 0.73, wide: 0.11, high: 0.085, deep: 0.05 });
    k.wipers(0, [[-0.06, -0.4], [0.34, 0.0]]);
    k.pipe(0.36, 0.205, k.zR - 0.04, 0.022);
  },
  wheel: { color: 0xc4c9cc, rim: 0.64, spokes: 0, wide: [0, 0, 0], hub: 0.2, cap: 0x3a3e42, holes: 10, hole: [0.72, 0.055] },
};

/** Livery the two rally cars keep whatever their paint (specs/86-rally-cars.md). */
const livery = { yellow: 0xf6c514, white: 0xf3f1ea, red: 0xe0361f, gray: 0xb3aca4, black: 0x1c1d20, flap: 0xc8641c } as const;
const two6: P2[][] = [bar(0, 4.95, 4, 6), bar(2.8, 3, 4, 4.95), bar(0, 2.5, 4, 3.5), bar(0, 1, 1.2, 2.5), bar(0, 0, 4, 1)];
const one6: P2[][] = [bar(1.5, 0.9, 2.6, 6), bar(0.6, 0, 3.5, 0.9), [[0.6, 4.1], [1.5, 4.6], [1.5, 5.9], [0.6, 5.2]]];

const grpb: CloseCar = {
  design: ({ zF, zR, axles: [fa, ra] }) => {
    const R = 0.325 * 1.1;
    const top: P2[] = [[zF + 0.1, 0.28], [-1.8, 0.42], [-1.55, 0.6], [-1.34, 0.725], [-1.06, 0.775], [fa + R + 0.1, 0.785]];
    const line = (z: number) => along(top, z);
    return {
      nose: zF + 0.155,
      tail: zR - 0.05,
      noseRound: [0.1, 5],
      tailRound: [0.1, 5],
      side: [[0.2, 0.012], [0.3, 0], [0.7, 0], [0.9, 0.028]],
      front: [[0.2, 0], [0.5, 0.004], [0.75, 0.006]],
      back: [[0.3, 0.02], [0.4, 0], [0.9, 0.01]],
      top: [[zF + 0.15, 0.775], [zF + 0.25, 0.8], [-1.2, 0.872], [-0.6, 0.935], [0.4, 0.945], [1.62, 0.955], [zR, 0.93]],
      foot: [0.2, 0.2, 0.33],
      rows: [0.44, 0.7, 0.735, 0.785],
      zs: [fa + R + 0.1, fa + R + 0.155, ra - R - 0.26, ra - R - 0.09, zR - 0.21],
      // The square arches, set out over all four wheels.
      swell: (z, y) => {
        const ramp = (t: number) => Math.min(1, Math.max(0, t));
        if (z < fa + R + 0.155) return 0.06 * ramp((line(z) - 0.005 - y) / 0.09) * ramp((fa + R + 0.155 - z) / 0.055) * ramp((z - zF - 0.12) / 0.06);
        return 0.06 * ramp((0.772 - y) / 0.04) * ramp((z - (ra - R - 0.26)) / 0.17);
      },
      shoulder: [0.028, 0.03],
      crown: [0.012, 0.008],
      bow: [0.045, 0.02],
      corners: 0.035,
      frame: [0.02, livery.black],
      darkPosts: [0],
      zone: (w, y) => {
        if (w.nx < 0.6) return null;
        if (y > 0.7 && y > (w.z < fa + R + 0.15 ? line(w.z) : 0)) return livery.yellow;
        if (y < 0.74 && ((w.z > ra - R - 0.26 && w.z < ra - R - 0.09) || w.z > zR - 0.21)) return 0x2b2d31;
        return y < 0.44 && w.z > fa ? livery.yellow : null;
      },
    };
  },
  trim: (k) => {
    const { zF, zR } = k,
      [fa, ra] = k.axles,
      R = k.arch,
      out = 0.924,
      { yellow, black: ink, gray } = livery;
    // The air dam slopes out ahead of the nose, its lip yellow, its ends running back to the wheels.
    const front = zF + 0.16;
    const dam = [0, out - 0.14, out - 0.05, out].map((x, i): Vec3[] => {
      const back = [0.008, 0.012, 0.04, 0.11][i],
        inside = i === 3 ? 0.866 : i === 2 ? 0.835 : x;
      return [[x, 0.2, zF + back + 0.09], [x, 0.202, zF + back], [x, 0.268, zF + back - 0.004], [inside, 0.5, front - 0.016 + back * 0.5], [inside, 0.515, front + 0.07]];
    });
    for (let i = 1; i < dam.length; i++)
      for (let j = 0; j < 4; j++) face(k.t, [dam[i - 1][j], dam[i][j], dam[i][j + 1], dam[i - 1][j + 1]], j < 2 ? yellow : k.painted(0.55), [i === 3 ? 3 : 0, j === 0 ? -9 : j === 3 ? 9 : 1, j === 0 || j === 3 ? 0 : -6]);
    face(k.t, [[out, 0.2, zF + 0.2], [out, 0.202, zF + 0.11], [out, 0.268, zF + 0.106], [out, 0.268, zF + 0.4], [out, 0.2, zF + 0.4]], yellow, [1, 0, 0]);
    face(k.t, [[out, 0.268, zF + 0.106], [0.866, 0.5, front + 0.04], [0.868, 0.5, zF + 0.4], [out, 0.268, zF + 0.4]], k.painted(0.55), [1, 0.4, -0.3]);

    // A black band across the nose: square lamps, a slatted grille, six round lamps before it.
    k.recess(k.nose([[0, 0.588], [0.82, 0.588], [0.82, 0.735], [0, 0.735]]), 0.02, livery.black, livery.black, 0.004);
    for (const y of [0.615, 0.645, 0.675, 0.705]) k.sweep(0, k.N(0.47), [[-0.019, y - 0.007], [-0.002, y - 0.005], [-0.002, y + 0.004], [-0.019, y + 0.007]], 0x3f4347);
    const head = k.soft([[k.N(0.54), 0.61], [k.N(0.745), 0.61], [k.N(0.745), 0.718], [k.N(0.54), 0.718]], 0.01);
    k.block(head, -0.002, clear, 0x8d979d, 0.006);
    k.projector(k.N(0.643), 0.664, 0.046, 0, 0xf2f5f6, [0x8f9ba3, 0xffffff]);
    k.headlit(head, 0.012);
    k.decal(k.nose([[0, 0.56], [0.82, 0.56], [0.82, 0.586], [0, 0.586]]), 0.002, yellow, 1);
    k.block(k.nose([[0.55, 0.52], [0.77, 0.52], [0.77, 0.554], [0.55, 0.554]]), 0.008, [shade(amber, -0.15), amber]);
    for (const [x, y, zz] of [[0.23, 0.7, 0.035], [0.155, 0.49, 0.03], [0.385, 0.49, 0.03]]) {
      k.roundLamp([x, y, zF + zz + 0.02], 0.078, { n: 16, ring: 0x1a1c1e });
      k.t.cone([x, y, zF + zz + 0.045], [x, y, zF + zz + 0.13], 0.086, 12, livery.black);
    }

    // The swoosh along the front arch's edge, and the yellow running down ahead of the wheel.
    const edge: P2[] = [[zF + 0.2, 0.36], [-1.8, 0.42], [-1.55, 0.6], [-1.34, 0.725], [-1.06, 0.775], [fa + R + 0.15, 0.785]];
    const last = edge[edge.length - 1][0];
    const spots = edge.slice(1).flatMap((q, i): P2[] => {
      const n = Math.ceil((q[0] - edge[i][0]) / 0.1);
      return Array.from({ length: n }, (_, j): P2 => [lerp(edge[i][0], q[0], j / n), lerp(edge[i][1], q[1], j / n)]);
    });
    spots.push([last - 0.05, 0.785], [last, 0.785]);
    // The arch's top edge is a strip of its own, for the wall's rows can't follow its slope: up from
    // the wheel's opening, black over its shelf, in to where the side starts again.
    const strip = spots.map(([q, y]) => {
      const set = Math.min(1, (last - q) / 0.05),
        low = Math.min(y - 0.02, Math.max(y - 0.11, k.hubY + Math.sqrt(Math.max(0, (R + 0.03) ** 2 - (q - fa) ** 2))));
      return [[out + 0.002, low], [out + 0.003, y - 0.012], [out - 0.002, y], [k.half + 0.008, y + 0.05], [k.half - 0.008, y + 0.062]].map(([x, h], j): Vec3 => [j < 3 ? lerp(k.half + 0.004, x, set) : x - Math.max(0, h - 0.7) * 0.14, h, q]);
    });
    skin(k.t, strip, (_, j) => (j ? ink : k.painted(0.55)), () => [1, 0.4, 0]);
    k.decal(k.side([[zF + 0.27, 0.2], [fa - R - 0.004, 0.2], [fa - R - 0.004, 0.42], [zF + 0.27, 0.28]]), 0.002, yellow, 1);
    k.mesh(k.side([[ra - R - 0.245, 0.24], [ra - R - 0.1, 0.24], [ra - R - 0.1, 0.71], [ra - R - 0.245, 0.71]]), 0.002, 0.03, 0.006, 0x565b60, 0);
    k.seam([[k.Z(ra - R - 0.255), 0.22], [k.Z(ra - R - 0.255), 0.73]], 0.01, ink);
    for (const a of k.axles) k.lip(a, 0.014, 0.004, livery.black, 0.24, 14);
    door(k, [[-0.53, 0.9], [-0.535, 0.5], [-0.52, 0.29], [0.5, 0.29], [0.52, 0.6], [0.52, 0.92]]);
    k.sweep(k.Z(fa + R + 0.12), k.Z(ra - R - 0.2), [[-0.03, 0.19], [0.045, 0.192], [0.04, 0.262], [0.004, 0.3]], yellow);
    k.handle(0.4, 0.82, ink, { long: 0.15 });
    k.letters([two6], -0.06, 0.47, 0.19, ink, 0);

    // Red, gray and black sweeping across the hood's corners and down the back pillars.
    for (const [z0, z1, color] of [[-1.28, -1.17, livery.red], [-1.17, -1.07, gray], [-1.07, -0.88, ink]] as const) k.onTop([[0.74, z0], [0.74, z1], [0.3, z1 + 0.17], [0.3, z0 + 0.17]], 0.003, color, { layer: 2 });
    const slope = (0.85 - 1.2) / (1.28 - 0.93),
      behind = ([z, y]: P2) => z - (1.2 + (y - 0.93) * slope);
    for (const [d0, d1, color] of [[0.055, 0.115, livery.red], [0.115, 0.175, gray], [0.175, 0.4, ink]] as const) {
      const whole: P2[] = [[0.7, 0.955], [1.7, 0.955], [1.7, 1.24], [0.7, 1.24]];
      const band = kept(kept(kept(whole, (p) => behind(p) - d0), (p) => d1 - behind(p)), ([z, y]) => lerp(1.545, 0.9, (y - 0.945) / 0.31) - z);
      if (band.length > 2) k.onSide(band, 0.003, color, 2);
    }
    // Vents pressed in the hood.
    for (const x of [0.12, 0.28]) k.onTop([[x, -1.62], [x + 0.12, -1.62], [x + 0.12, -1.54], [x, -1.54]], 0.004, 0x26282b);

    // The wing level with the roof, black caps on its upturned ends, a panel between its plates.
    const span = 0.85,
      H = k.spec.height;
    const section: P2[] = [[1.6, 1.262], [1.72, 1.222], [1.92, 1.245], [zR - 0.015, 1.325], [zR - 0.02, H - 0.005], [1.9, 1.29], [1.74, 1.262]];
    k.t.tube([0, span].map((x) => section.map(([q, y]): Vec3 => [x, y, q])), k.painted(1));
    const cap: P2[] = [[1.56, 1.25], [1.68, 1.185], [1.92, 1.215], [zR - 0.01, 1.32], [zR - 0.012, H], [1.9, 1.305], [1.72, 1.285]];
    k.t.tube([span, span + 0.012].map((x) => cap.map(([q, y]): Vec3 => [x, y, q])), livery.black);
    const back = zR - 0.05;
    const plate = (x: number): Vec3[] => [[x, 0.92, 1.56], [x, 0.91, back - 0.02], [x + 0.02, 1.27, back - 0.03], [x + 0.02, 1.24, 1.72]];
    k.t.tube([plate(0.68), plate(0.702)], k.painted(1));
    k.t.tube([0, 0.68].map((x): Vec3[] => [[x, 0.92, back - 0.055], [x, 0.92, back - 0.035], [x, 1.12, back - 0.1], [x, 1.12, back - 0.12]]), k.painted(1));
    const at = (y: number) => back - 0.035 - ((y - 0.92) / 0.2) * 0.065 + 0.003;
    const board = (x0: number, x1: number, y0: number, y1: number, color: Color, off: number, layer: number) => face(k.one, [[x0, y0, at(y0) + off], [x1, y0, at(y0) + off], [x1, y1, at(y1) + off], [x0, y1, at(y1) + off]], color, [0, 0.3, 1], layer);
    k.plateAt = { y: 1.0125, z: at(0.965), w: 0.38, h: 0.095 };
    board(-0.19, 0.19, 0.965, 1.06, 0xe4e0d4, 0, 1);
    for (const x of [-0.12, -0.06, 0.02, 0.08, 0.14]) board(x - 0.016, x + 0.016, 0.985, 1.04, ink, 0.002, 3);

    // The tail: two deep black grilles between smoked lamps, yellow over and under them.
    k.decal(k.tail([[0.84, 0.79], [0, 0.79], [0, 0.885], [0.84, 0.885]]), 0.002, yellow, 1);
    const vent = k.soft(k.tail([[0.51, 0.58], [0.03, 0.58], [0.03, 0.775], [0.51, 0.775]]), 0.008);
    k.recess(vent, 0.03, dark);
    for (const y of [0.612, 0.645, 0.678, 0.711, 0.744]) k.sweep(k.T(0.5), k.T(0.04), [[-0.028, y - 0.008], [0, y - 0.004], [0, y + 0.004], [-0.028, y + 0.008]], 0x3f4347);
    const smoked = k.soft([[k.T(0.55), 0.572], [k.T(0.55), 0.783], [k.T(0.81), 0.783], [k.T(0.81), 0.572]], 0.01);
    k.block(smoked, 0.012, [0x4e1d20, 0x34161a]);
    k.seam([[k.T(0.55), 0.68], [k.T(0.81), 0.68]], 0.006, 0x1c0c0e);
    k.taillit([[k.T(0.56), 0.58], [k.T(0.56), 0.675], [k.T(0.8), 0.675], [k.T(0.8), 0.58]]);
    k.decal(k.tail([[0.62, 0.45], [0, 0.45], [0, 0.52], [0.62, 0.52]]), 0.002, gray, 1);
    for (let i = 0; i < 9; i++) k.decal(circle(k.T(0.05 + i * 0.065), 0.485, 0.018, 7), 0.003, 0x4c4a48, 2);
    k.decal(k.tail([[0.84, 0.338], [0, 0.338], [0, 0.42], [0.84, 0.42]]), 0.002, yellow, 1);
    const [px, py, pz] = exhaustTips.grpb;
    k.pipe(px, py, pz, 0.055, { long: 0.3, color: 0x54585c });

    mudFlaps(k, livery.flap);
    k.one.cone([0.24, H - 0.09, 0.35], [0.24, H + 0.04, 0.42], 0.008, 5, livery.black, false);
    k.mirrors(-0.3, 0.995, livery.black, { x: 0.87, wide: 0.15, high: 0.095, deep: 0.09 });
    k.wipers(0, [[-0.05, -0.56], [0.5, 0.04]]);
  },
  wheel: { color: 0xf0eee6, rim: 0.74, spokes: 5, wide: [0.075, 0.06, 0.085], hub: 0.2, cap: 0x2a2d30, caliper: 0xb9bec2 },
};

/** A brush stroke as strips: a bar from its foot to its head, bowed by `bow` and tapering to its ends. */
function stroke(foot: P2, head: P2, wide: number, bow: number): P2[][] {
  const at = (t: number, side: number): P2 => {
    const w = wide * (bow ? 0.3 + 0.7 * Math.sin(Math.PI * t) : 0.7 + 0.3 * Math.sin(Math.PI * t));
    return [lerp(foot[0], head[0], t) + bow * Math.sin(Math.PI * t) + (side * w) / 2, lerp(foot[1], head[1], t)];
  };
  const n = bow ? 8 : 2;
  return Array.from({ length: n }, (_, i) => [at(i / n, -1), at(i / n, 1), at((i + 1) / n, 1), at((i + 1) / n, -1)]);
}

const wrc: CloseCar = {
  design: ({ zF, zR, axles }) => ({
    nose: zF - 0.002,
    tail: zR + 0.002,
    noseRound: [0.42, 2.8],
    tailRound: [0.34, 3],
    side: [[0.2, 0.03], [0.32, 0.008], [0.5, 0], [0.66, 0.004], [0.82, 0.03], [0.95, 0.07]],
    front: [[0.13, 0.05], [0.2, 0.012], [0.32, 0], [0.52, 0], [0.56, 0.04], [0.7, 0.055], [0.76, 0.085]],
    back: [[0.24, 0.06], [0.32, 0.006], [0.55, 0], [0.59, 0.05], [0.7, 0.06], [0.95, 0.075]],
    top: [[zF, 0.75], [zF + 0.15, 0.785], [zF + 0.4, 0.84], [-1.4, 0.89], [-0.76, 0.948], [0.2, 0.965], [1.2, 0.985], [1.66, 1.005], [2.05, 1.005], [zR, 0.98]],
    swell: (z, y) => axles.reduce((t, a) => t + 0.012 * Math.exp(-(((z - a) / 0.5) ** 4)) * Math.max(0, 1 - Math.abs(y - 0.5) / 0.4), 0),
    foot: [0.13, 0.2, 0.25],
    rows: [0.555, 0.6],
    shoulder: [0.042, 0.055],
    crown: [0.028, 0.012],
    bow: [0.055, 0.035],
    corners: 0.045,
    frame: [0.018, livery.black],
    darkPosts: [0],
  }),
  trim: (k, z) => {
    const { zR } = k,
      [fa, ra] = k.axles,
      R = k.arch,
      H = k.spec.height,
      { yellow, white: chalk, black: ink } = livery;
    // Wide lamps, yellow inside and clear outside, a slim grille between them.
    const lamps = k.soft([[k.N(0.355), 0.59], [k.N(0.66), 0.592], [k.Z(z(0.34)), 0.605], [k.Z(z(0.4)), 0.69], [k.Z(z(0.2)), 0.702], [k.N(0.375), 0.698]], 0.016);
    k.recess(lamps, 0.02, clear, 0x1d2023);
    k.decal([[k.N(0.375), 0.603], [k.N(0.625), 0.603], [k.N(0.64), 0.689], [k.N(0.39), 0.688]], -0.0185, [0xc9a640, 0xffe9a0], 1);
    k.projector(k.N(0.51), 0.646, 0.04, -0.015, 0xf6e3a2, [0xb08a24, 0xfff6cf]);
    k.projector(k.N(0.715), 0.65, 0.036, -0.015, 0xf2f5f6);
    k.seam([[k.N(0.645), 0.595], [k.N(0.66), 0.697]], 0.008, 0x2a2d30);
    k.headlit(lamps, 0.002);
    const slot = k.soft(k.nose([[0, 0.592], [0.33, 0.592], [0.335, 0.682], [0, 0.686]]), 0.012);
    k.recess(slot, 0.025, dark);
    k.sweep(0, k.N(0.325), [[-0.024, 0.63], [0.002, 0.632], [0.003, 0.648], [-0.024, 0.652]], k.painted(0.8));
    // The bumper: a deep meshed intake, square covers over the fog lamps, a splitter.
    const intake = k.soft(k.nose([[0, 0.3], [0.33, 0.3], [0.385, 0.49], [0, 0.492]]), 0.014);
    k.recess(intake, 0.05, dark);
    k.mesh(k.nose([[0, 0.31], [0.32, 0.31], [0.365, 0.48], [0, 0.48]]), -0.034, 0.05, 0.006, 0x3f4448);
    k.plate(-1, 0.42, 0.004, { w: 0.32, h: 0.075, chars: 3 });
    const cover = k.soft([[k.N(0.425), 0.325], [k.N(0.63), 0.325], [k.N(0.63), 0.49], [k.N(0.425), 0.49]], 0.03);
    k.recess(cover, 0.014, 0x15171a, 0x15171a, 0.004);
    k.block(k.soft([[k.N(0.437), 0.337], [k.N(0.618), 0.337], [k.N(0.618), 0.478], [k.N(0.437), 0.478]], 0.026), 0.008, [k.painted(0.6, shade(k.paint, 0.14)), k.painted(1, shade(k.paint, 0.2))], ink, 0.008);
    k.recess(k.soft([[k.N(0.7), 0.3], [k.Z(z(0.34)), 0.31], [k.Z(z(0.36)), 0.42], [k.N(0.7), 0.44]], 0.016), 0.03, dark);
    k.sweep(0, k.Z(z(0.45)), [[-0.05, 0.115], [0.004, 0.118], [0.006, 0.14], [-0.02, 0.165]], ink, (w) => Math.max(0.2, w.nz ** 2));
    k.block(k.soft(k.side([[z(0.42), 0.51], [z(0.56), 0.51], [z(0.56), 0.542], [z(0.42), 0.542]]), 0.008), 0.008, [shade(amber, -0.15), amber]);
    k.roundel([0, 0.64, k.at(0, 0.64)[2] - 0.006], 0.03, -1, 0xc9a24a);

    // The hood's scoop, vents either side of it, and the roof's vent, open to the front.
    const hoodY = (q: number) => k.topY(0, q)!;
    const hump = (q: number, half: number, rise: number): Vec3[] => {
      const y = hoodY(q);
      return [[-half, y - 0.03, q], [-half * 0.98, y + rise * 0.55, q], [-half * 0.86, y + rise, q], [half * 0.86, y + rise, q], [half * 0.98, y + rise * 0.55, q], [half, y - 0.03, q]];
    };
    k.one.append(new MeshData().tube([hump(-1.37, 0.27, 0.06), hump(-1.24, 0.28, 0.068), hump(-1.05, 0.265, 0.04), hump(-0.9, 0.24, 0.002)], k.painted(1), { caps: false }).smooth(45));
    face(k.one, [hump(-1.355, 0.262, 0.052)[0], ...hump(-1.355, 0.262, 0.052).slice(1)], 0x111315, [0, 0, -1]);
    for (let i = 0; i < 4; i++) k.onTop([[0.36, -1.38 + i * 0.05], [0.56, -1.38 + i * 0.05], [0.56, -1.355 + i * 0.05], [0.36, -1.355 + i * 0.05]], 0.004, 0x17191b);
    const roof = (q: number, half: number, rise: number): Vec3[] => {
      const y = k.topY(half, q) ?? H - 0.07;
      return [[-half, y - 0.012, q], [-half * 0.9, y + rise, q], [half * 0.9, y + rise, q], [half, y - 0.012, q]];
    };
    k.one.tube([roof(0.21, 0.24, 0.06), roof(0.3, 0.24, 0.058), roof(0.5, 0.22, 0.022)], k.painted(1));
    face(k.one, roof(0.208, 0.22, 0.05), 0x111315, [0, 0, -1], 1);
    k.shutTop('hood');
    k.shutTop('trunk');

    // Rolled arches, skirts, four doors.
    for (const a of k.axles) k.lip(a, 0.085, 0.032, k.painted(0.6), 0.23);
    k.sweep(k.Z(fa + R + 0.03), k.Z(ra - R - 0.03), [[-0.03, 0.185], [0.02, 0.187], [0.02, 0.25], [0, 0.31]], k.painted(0.35));
    door(k, [[-0.63, 0.93], [-0.635, 0.55], [-0.62, 0.32], [0.4, 0.32], [0.4, 0.96]]);
    door(k, [[0.4, 0.32], [0.92, 0.32], [1.03, 0.55], [1.18, 0.7], [1.24, 0.85], [1.22, 0.98]]);
    for (const x of [0.27, 1.07]) k.handle(x, 0.84, ink, { long: 0.15 });
    k.mirrors(-0.42, 0.985, ink, { x: 0.89, wide: 0.13, high: 0.09, deep: 0.09, stalk: true });
    k.wipers(0, [[-0.05, -0.54], [0.5, 0.03]]);

    // The yellow strokes, and the white plates with a 1.
    for (const bars of [
      stroke([-0.02, 0.36], [0.0, 0.86], 0.07, -0.075),
      stroke([0.16, 0.45], [0.2, 0.74], 0.05, 0),
      stroke([0.36, 0.49], [0.42, 0.79], 0.05, 0),
      stroke([0.57, 0.53], [0.64, 0.84], 0.05, 0),
      stroke([1.62, 0.77], [1.68, 0.91], 0.03, -0.03),
      stroke([1.73, 0.8], [1.77, 0.89], 0.024, 0),
      stroke([1.82, 0.81], [1.86, 0.9], 0.024, 0),
      stroke([1.91, 0.82], [1.95, 0.91], 0.024, 0),
    ])
      for (const p of bars) k.decal(k.side(p), 0.0024, yellow, 2);
    k.decal(k.side([[-0.54, 0.37], [-0.18, 0.37], [-0.18, 0.85], [-0.54, 0.85]]), 0.0022, chalk, 2);
    k.decal(k.side([[-0.54, 0.77], [-0.18, 0.77], [-0.18, 0.83], [-0.54, 0.83]]), 0.0026, 0x2a4fb0, 3);
    k.letters([one6], -0.36, 0.42, 0.29, ink, 0);

    // The hooped wing on the trunk.
    const z0 = zR - 0.26,
      deck = k.topY(0, z0)!;
    const wing = (x: number, rise: number, back: number, thick = 0.024): Vec3[] => [[x, deck + rise - thick / 2, z0 - 0.1 + back], [x, deck + rise + thick / 2, z0 - 0.09 + back], [x, deck + rise + 0.03, z0 + 0.12 + back], [x, deck + rise + 0.005, z0 + 0.12 + back]];
    k.t.append(new MeshData().tube([wing(0, 0.19, 0.02), wing(0.56, 0.19, 0.02), wing(0.63, 0.18, 0.015), wing(0.68, 0.14, 0), wing(0.71, -0.06, -0.06)], k.painted(1)).smooth(35));

    // The tail: red lamps over amber, a dark plate, strokes across the trunk, one big pipe.
    const tail = k.soft([[k.T(0.325), 0.675], [k.T(0.375), 0.86], [k.T(0.66), 0.865], [k.Z(z(4.13)), 0.86], [k.Z(z(4.16)), 0.68]], 0.014);
    k.block(tail, 0.012, [shade(red, -0.2), red]);
    k.decal([[k.T(0.335), 0.683], [k.T(0.345), 0.728], [k.Z(z(4.155)), 0.73], [k.Z(z(4.165)), 0.685]], 0.0145, [shade(amber, -0.2), amber], 2);
    k.decal([[k.T(0.44), 0.745], [k.T(0.445), 0.79], [k.T(0.55), 0.79], [k.T(0.55), 0.745]], 0.0145, [0xd9c6c2, 0xf3e8e5], 2);
    k.reverselit([[k.T(0.44), 0.745], [k.T(0.445), 0.79], [k.T(0.55), 0.79], [k.T(0.55), 0.745]]);
    k.taillit([[k.T(0.355), 0.735], [k.T(0.38), 0.852], [k.T(0.66), 0.857], [k.Z(z(4.14)), 0.853], [k.Z(z(4.16)), 0.735]]);
    for (const bars of [stroke([-0.24, 0.67], [-0.24, 0.89], 0.045, -0.05), stroke([-0.09, 0.73], [-0.09, 0.87], 0.035, 0.03), stroke([0.05, 0.74], [0.05, 0.88], 0.035, 0.035), stroke([0.19, 0.75], [0.19, 0.89], 0.035, 0.035)])
      for (const p of bars) k.paintSide(p[0][0] < 0 ? -1 : 1, k.tail(p.map(([x, y]): P2 => [Math.abs(x), y])), 0.0024, yellow, 2);
    k.seam([[k.T(0.33), 0.66], [k.round, 0.655]]);
    k.plate(1, 0.46, 0.002, { w: 0.4, h: 0.1, color: 0x202226, ink: livery.gray, chars: 4 });
    k.decal(k.tail([[0.6, 0.255], [0, 0.255], [0, 0.31], [0.55, 0.31]]), 0.002, 0x1d1f22, 1);
    const [px, py, pz] = exhaustTips.wrc;
    k.pipe(px, py, pz, 0.065, { long: 0.3 });
    mudFlaps(k, 0x1c1d20);
    k.one.cone([0.24, H - 0.12, 0.75], [0.24, H + 0.04, 0.82], 0.008, 5, ink, false);
  },
  wheel: { color: 0xc9a24a, rim: 0.76, spokes: 6, wide: [0.07, 0.05, 0.06], hub: 0.2, cap: 0x8a6f30, caliper: 0x3a3e42 },
};

const nightcar: CloseCar = {
  design: ({ zF, zR, axles }) => ({
    nose: zF + 0.17,
    tail: zR - 0.04,
    noseRound: [0.8, 2.9],
    tailRound: [0.3, 3.4],
    side: [[0.14, 0.07], [0.24, 0], [0.45, 0.03], [0.62, 0.06], [0.8, 0.13], [0.95, 0.2]],
    front: [[0.14, 0.02], [0.2, 0], [0.32, 0.02], [0.48, 0.09]],
    back: [[0.14, 0.12], [0.3, 0.02], [0.6, 0], [0.95, 0.06]],
    top: [[zF + 0.17, 0.5], [zF + 0.35, 0.63], [zF + 0.6, 0.755], [zF + 1.0, 0.845], [zF + 1.4, 0.862], [-0.5, 0.842], [0.4, 0.86], [1.1, 0.9], [1.9, 0.975], [zR, 0.99]],
    // Muscled out over all four wheels, drawn in between.
    swell: (z, y) => axles.reduce((t, a) => t + 0.05 * Math.exp(-(((z - a) / 0.55) ** 2)) * Math.max(0, 1 - Math.abs(y - 0.66) / 0.45), -0.02),
    foot: [0.145, 0.15, 0.2],
    rows: [0.3, 0.62],
    shoulder: [0.055, 0.09],
    crown: [0.02, 0.02],
    // A long round spine to the turbine, a hollow either side of it.
    hood: (u, t) => 0.075 * Math.max(0, 1 - (u / 0.3) ** 2) * Math.min(1, 1.6 - 1.6 * t) - 0.05 * Math.exp(-(((u - 0.48) / 0.14) ** 2)) * Math.min(1, 6 * (1 - t), 5 * t),
    bow: [0.12, 0.09],
    reach: 0.36,
    corners: 0.05,
    frame: [0.012, black],
    rearFrom: 3,
    glassRoof: true,
  }),
  trim: (k) => {
    const steel = 0x3a3e44;
    const round = (r: number, y: number, zz: number, n = 24): Vec3[] => Array.from({ length: n }, (_, i): Vec3 => [Math.cos((i * 2 * Math.PI) / n) * r, y + Math.sin((i * 2 * Math.PI) / n) * r, zz]);
    const lathe = (rings: [number, number][], y: number, color: (i: number) => Color, inward = false) => {
      const m = new MeshData();
      for (let i = 1; i < rings.length; i++) {
        const [a, b] = [round(rings[i - 1][0], y, rings[i - 1][1]), round(rings[i][0], y, rings[i][1])];
        const [dr, dz] = [rings[i][0] - rings[i - 1][0], rings[i][1] - rings[i - 1][1]];
        for (let j = 0; j < a.length; j++) {
          const q = (j + 1) % a.length,
            [ox, oy] = [a[j][0] + a[q][0], a[j][1] + a[q][1] - 2 * y],
            l = Math.hypot(ox, oy);
          const flip = inward ? -1 : 1;
          face(m, [a[j], a[q], b[q], b[j]], color(i), [(ox / l) * dz * flip, (oy / l) * dz * flip, -dr * flip]);
        }
      }
      k.one.append(m.smooth(40));
    };
    // The turbine in the nose: a rolled lip, a dark duct, its blades and spinner.
    const [ty, tz] = [0.445, k.zF - 0.002];
    lathe([[0.29, tz + 1.0], [0.29, tz + 0.12], [0.275, tz + 0.03], [0.255, tz]], ty, () => k.painted(0.9));
    lathe([[0.255, tz], [0.235, tz + 0.02], [0.225, tz + 0.14]], ty, (i) => (i === 1 ? steel : 0x17191c));
    face(k.one, round(0.226, ty, tz + 0.138), 0x0d0e10, [0, 0, -1]);
    for (let i = 0; i < 18; i++) {
      const at = (a: number, r: number, zz: number): Vec3 => [Math.cos(a) * r, ty + Math.sin(a) * r, zz];
      const a = (i * Math.PI) / 9;
      face(k.one, [at(a, 0.07, tz + 0.08), at(a + 0.22, 0.07, tz + 0.12), at(a + 0.2, 0.224, tz + 0.12), at(a, 0.224, tz + 0.08)], [0x4c525a, 0x2b2f35, 0x23262b, 0x565d66], [0, 0, -1]);
    }
    lathe([[0.001, tz + 0.02], [0.035, tz + 0.045], [0.06, tz + 0.08], [0.078, tz + 0.13]], ty, () => 0x545b64);
    // Thin yellow lamps low in the fenders.
    const lens = k.soft([[k.N(0.46), 0.33], [k.N(0.86), 0.34], [k.N(0.86), 0.39], [k.N(0.46), 0.385]], 0.012);
    k.block(lens, 0.012, [0xd99a14, 0xffe27a], 0x111214, 0.006);
    k.headlit(lens, 0.016);
    k.sweep(0, k.Z(k.archAt(k.axles[0], -1, k.arch + 0.04, 0.2)), [[-0.06, 0.143], [0.09, 0.146], [0.092, 0.168], [-0.01, 0.2]], 0x15171a, (w) => Math.max(0.3, w.nz ** 2));

    // The engine bared behind the front wheels, and gills.
    const bay = k.soft(k.side([[-1.12, 0.3], [0.12, 0.3], [0.12, 0.62], [-0.35, 0.6], [-0.85, 0.46], [-1.14, 0.36]]), 0.03);
    k.recess(bay, 0.12, 0x0e0f11, 0x17191c, 0.02);
    const tube = (points: Vec3[], r: number, color: Color) => {
      for (let i = 1; i < points.length; i++) k.t.cylinder(points[i - 1], points[i], r, r, 9, color);
    };
    const x = k.at(k.Z(-0.4), 0.4)[0] - 0.055;
    tube([[x, 0.37, -0.98], [x, 0.37, -0.42], [x, 0.4, -0.34], [x, 0.4, -0.02]], 0.036, 0x6d747c);
    tube([[x - 0.01, 0.4, -0.2], [x, 0.49, -0.13], [x, 0.53, 0.05]], 0.032, 0x5a6068);
    tube([[x - 0.01, 0.4, -0.36], [x, 0.49, -0.29], [x, 0.51, -0.14]], 0.032, 0x5a6068);
    for (let i = 0; i < 5; i++) {
      const at = 0.24 + i * 0.12;
      k.recess(k.side([[at, 0.3], [at + 0.065, 0.3], [at + 0.045, 0.66], [at - 0.02, 0.66]]), 0.05, 0x0d0e10, 0x24272b, 0.006);
    }
    k.sweep(k.Z(k.archAt(k.axles[0], 1, k.arch + 0.05, 0.2)), k.Z(k.archAt(k.axles[1], -1, k.arch + 0.05, 0.2)), [[-0.04, 0.145], [0.02, 0.148], [0.02, 0.19], [-0.01, 0.24]], 0x17191c);
    for (const a of k.axles) k.lip(a, 0.05, 0.012, k.painted(0.7), 0.2);

    // Two scalloped fins sweeping up off the rear fenders, ribbed.
    const T = k.zR - 0.04;
    const up: P2[] = [[T - 1.55, 0.86], [T - 1.25, 1.0], [T - 0.9, 1.17], [T - 0.55, 1.31], [T - 0.25, 1.41], [T + 0.03, 1.47]];
    const down: P2[] = [[T - 0.06, 1.37], [T - 0.1, 1.27], [T - 0.02, 1.24], [T - 0.13, 1.17], [T - 0.17, 1.08], [T - 0.08, 1.045], [T - 0.15, 0.97], [T - 0.12, 0.88]];
    const line = [...up, ...down];
    const fin = (side: number, y: number, inner = 0): number => 0.79 + side * (0.05 - 0.036 * ((y - 0.86) / 0.61)) + (y - 0.86) * 0.03 + inner;
    for (const side of [-1, 1]) for (const p of pieces(line)) face(k.t, p.map(([q, y]): Vec3 => [fin(side, y), y, q]), p.map(([, y]) => k.painted(0.4 + y * 0.4)), [side, 0, 0]);
    line.forEach((p, i) => {
      const q = line[(i + 1) % line.length];
      const n: Vec3 = [0, i < up.length - 1 ? 1 : i === line.length - 1 ? -1 : 0.01, i < up.length - 1 ? -0.4 : i === line.length - 1 ? 0 : 1];
      face(k.t, [[fin(-1, p[1]), p[1], p[0]], [fin(-1, q[1]), q[1], q[0]], [fin(1, q[1]), q[1], q[0]], [fin(1, p[1]), p[1], p[0]]], k.painted(1), n);
    });
    for (const [a, b] of [[T - 1.2, T - 0.05], [T - 1.3, T - 0.12], [T - 1.4, T - 0.13]].map(([q, e], i): [P2, P2] => [[q, 0.9], [e, [1.36, 1.17, 0.99][i]]]))
      for (const side of [-1, 1]) {
        const p = ([q, y]: P2, d: number): Vec3 => [fin(side, y) + side * 0.002, y + d, q];
        face(k.t, [p(a, -0.006), p(b, -0.006), p(b, 0.006), p(a, 0.006)], shade(k.paint, 0.12), [side, 0, 0], 1);
      }

    // Slats over the engine, the jet between the fins, and round red lamps.
    for (let i = 0; i < 6; i++) {
      const at = 1.24 + i * 0.13,
        y = k.topY(0.2, at)!;
      k.one.tube([-0.34, 0.34].map((q): Vec3[] => [[q, y - 0.01, at], [q, y + 0.03, at + 0.075], [q, y + 0.018, at + 0.085], [q, y - 0.012, at + 0.03]]), 0x2c3036);
    }
    const jy = 0.6;
    lathe([[0.27, T - 0.12], [0.27, T + 0.06], [0.25, T + 0.12], [0.225, T + 0.125]], jy, (i) => (i > 1 ? steel : 0x24272b));
    lathe([[0.225, T + 0.125], [0.2, T + 0.06], [0.19, T + 0.02]], jy, (i) => (i === 1 ? 0x6b3a16 : 0xa34d12));
    face(k.one, round(0.192, jy, T + 0.03), 0xe06a12, [0, 0, 1]);
    face(k.one, round(0.115, jy, T + 0.045), 0xffb044, [0, 0, 1], 1);
    face(k.one, round(0.055, jy, T + 0.055), 0xffe9a8, [0, 0, 1], 2);
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6,
        at = (r: number, d: number): Vec3 => [Math.cos(a + d) * r, jy + Math.sin(a + d) * r, T + 0.075];
      face(k.one, [at(0.1, -0.05), at(0.215, -0.03), at(0.215, 0.03), at(0.1, 0.05)], 0x3a2010, [0, 0, 1]);
    }
    for (const y of [0.85, 0.72]) {
      const spot = circle(k.T(0.68), y, 0.05);
      k.block(spot, 0.016, [shade(red, -0.1), 0xf04a38], 0x0f1012, 0.008);
      k.taillit(circle(k.T(0.68), y, 0.042), 0.018);
    }
    door(k, [[-0.42, 0.8], [-0.5, 0.63]]);
    k.wipers(0, [[0.1, -0.3]]);
  },
  wheel: { color: 0x3a3e44, rim: 0.7, spokes: 0, wide: [0, 0, 0], hub: 0.24, cap: 0x5a6068, holes: 0, dish: 0.01 },
};

const cars: Partial<Record<CarStyle, CloseCar>> = { sedan, compact, coupe, sport, police, minivan, suv, wagon, rs6, offroad, pickup, maluch, grpb, wrc, nightcar };

/** Whether a car has a body here. */
export const hasKitBody = (spec: CarSpec) => !spec.formula && Object.hasOwn(cars, spec.style);

/** A car's body built with the kit. */
export function kitCar(spec: CarSpec, paint: Color, plain: VehicleModel): VehicleModel {
  const car = cars[spec.style]!;
  const axles: P2 = [plain.wheels[0].position[2], plain.wheels[2].position[2]];
  const zF = axles[0] - spec.frontOverhang;
  const k = new CloseKit(spec, paint, plain, car.design({ zF, zR: zF + spec.length, axles, spec, paint }));
  car.trim(k, (m) => zF + m);
  return k.finish(closeWheel(spec, car.wheel));
}
