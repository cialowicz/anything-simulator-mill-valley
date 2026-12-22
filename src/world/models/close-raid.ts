// The RS Tron up close (specs/50-vehicle-silhouettes.md#other-vehicles-up-close): the plain body's
// own sections (./rstron.ts) drawn through with curves and rounded edges, in an angular livery cut
// from its skin, with lamps, lattice and suspension of its own.
import type { Pane } from '../../gameplay/damage';
import { MeshData, shade, type Color, type Vec3 } from '../lowpoly';
import { loft } from './close-air';
import { face, grown, rounded } from './close-kit';
import { chrome, disc, flat, glassy, pad, patch, pipe, raise, recess, rim, seam, shadow, signText, turned, turnedOver, type P2 } from './close-skin';
import { Shop } from './close-shop';
import { rearLamps } from './headlight-pool';
import { sections } from './rstron';
import type { VehicleModel } from './types';

const black = 0x1c1d20,
  coal = 0x2a2c2f,
  red = 0xd8301f,
  led = 0xf4f7ff;

/** Where each side of the section runs, by the corner it starts from (./rstron.ts): floor, sill, door, belt, shoulder, cabin foot and roof. */
const at = { floor: 0, low: 1, sill: 2, door: 3, belt: 4, shoulder: 5, cabin: 6, roof: 7, spine: 8 };

export function raider(k: Shop): VehicleModel {
  const { spec, paint, fa, ra, plain } = k;
  const { trim, one, skin } = k;
  const dark = shade(paint, -0.5),
    pale = shade(paint, 0.38);
  const sharp = [-2.38, -2.24, -2.1, -1.12, -1.02, -0.36, -0.13, -0.02, 0.95, 1.05, 1.97, 2.04, 2.12];
  const h = loft(
    sections.map(([z, right]) => ({ z, at: [[0, right[0][1]], ...right, [0, right[6][1] + (z > -2.3 && z < 2.1 ? 0.012 : 0)]] as P2[], crease: sharp.includes(z) })),
    { edge: 0.13, every: 0.17 },
  );
  const [z0, z1] = [h.us[0], h.us[h.us.length - 1]];
  // The panes: the windshield's right half, and the door's glass.
  const screen = rounded([[-1.09, 7.16], [-0.39, 7.2], [-0.39, 8], [-1.09, 8]], 0.04, ([, v]) => v > 7.99),
    door = rounded([[-0.86, 6.2], [-0.42, 6.2], [-0.42, 6.84], [-0.74, 6.6]], 0.03),
    quarter = rounded([[-0.36, 6.2], [-0.16, 6.2], [-0.16, 6.84], [-0.36, 6.84]], 0.03);
  const mouth = rounded([[-0.105, 7.12], [-0.035, 7.12], [-0.035, 8], [-0.105, 8]], 0.02, ([, v]) => v > 7.99);

  // The skin: painted above the doors' sills, bare black in the arches, the nose's mouth and the tail's.
  const strip = (from: number, to: number, a: number, b: number): P2[] => [[a, from], [b, from], [b, to], [a, to]];
  const arch = (a: number, b: number) => a >= -2.1 - 1e-6 && b <= -1.12 + 1e-6 || a >= 1.05 - 1e-6 && b <= 1.97 + 1e-6;
  const spans: [number, number][] = [[z0, -2.24], [-2.24, -2.1], [-2.1, -1.12], [-1.12, -1.02], [-1.02, 0.95], [0.95, 1.05], [1.05, 1.97], [1.97, 2.04], [2.04, z1]];
  for (const [a, b] of spans) {
    const end = a === z0 || b === z1,
      open = arch(a, b);
    const top = a === z0 ? at.shoulder - 0.13 : end ? at.belt - 0.13 : open ? at.belt + 0.13 : at.sill;
    patch(trim, h, strip(0, top, a, b), open ? coal : black);
    const holes = [screen, door, quarter, mouth].filter((q) => q[0][0] > a && q[0][0] < b);
    // The cabin's roof, its pillars and the scoop are black; the rest is in the livery.
    if (a === -1.12 || a === -1.02) {
      patch(skin, h, strip(top, at.cabin - 0.13, a, b), paint);
      const cut = a === -1.12 ? [[a, b]] : [[a, -0.02], [-0.02, b]];
      for (const [c, d] of cut) patch(c < -0.03 ? trim : skin, h, strip(at.cabin - 0.13, at.spine, c, d), c < -0.03 ? black : paint, { holes: holes.length || a === -1.12 ? [screen, door, quarter, mouth].filter((q) => Math.min(...q.map((p) => p[0])) < d && Math.max(...q.map((p) => p[0])) > c) : [] });
    } else patch(skin, h, strip(top, at.spine, a, b), paint);
  }
  for (const [z, dir] of [[z0, -1], [z1, 1]] as const) {
    const ring = h.ring(z);
    for (let i = 1; i + 1 < ring.length; i++) face(trim, [ring[0], ring[i], ring[i + 1]], black, [0, 0, dir]);
  }

  // Its steps between fenders and doors are sharp, and the rest rounds: take the shading from the faces.
  for (const m of [skin, trim]) m.smooth(38);

  // The livery: blocks and slashes in a lighter and a darker grey, leaning with the car's speed.
  const slash = (z: number, long: number, v0: number, v1: number, rake: number, tint: Color) => patch(trim, h, [[z, v0], [z + long, v0], [z + long + rake, v1], [z + rake, v1]], tint, { off: 0.006, layer: 1 });
  for (const [z, long, v0, v1, rake, tint] of [
    // The hood and the fenders' tops.
    [-2.08, 0.2, 7.15, 7.95, 0.12, dark], [-1.72, 0.24, 7.14, 7.7, 0.16, pale], [-1.38, 0.13, 7.3, 7.96, -0.1, dark],
    [-1.95, 0.24, 5.2, 5.86, 0.14, pale], [-1.5, 0.2, 5.2, 6.3, 0.16, dark], [-1.22, 0.08, 6.2, 6.8, 0.0, pale],
    // The doors.
    [-0.96, 0.26, 3.2, 3.86, 0.14, dark], [-0.08, 0.16, 3.16, 3.86, 0.14, pale], [-0.62, 0.62, 2.72, 2.86, 0.03, dark], [-0.86, 0.24, 4.18, 4.84, 0.1, pale], [-0.2, 0.36, 4.18, 4.84, 0.12, dark], [0.36, 0.22, 4.18, 4.84, 0.1, pale],
    // The flanks and the scoop, slashed back toward the tail.
    [0.1, 0.12, 6.2, 6.84, 0.12, dark], [0.34, 0.14, 6.2, 6.84, 0.14, pale], [0.62, 0.12, 6.2, 6.84, 0.14, dark],
    [1.1, 0.22, 5.2, 5.84, 0.14, dark], [1.56, 0.2, 5.2, 5.84, 0.16, pale],
    [0.3, 0.3, 7.16, 7.6, 0.24, dark], [1.12, 0.26, 7.16, 7.7, 0.2, dark],
  ] as [number, number, number, number, number, Color][]) slash(z, long, v0, v1, rake, tint);
  // Red slashes along the foot of the door, thinning out toward the back.
  for (let i = 0; i < 13; i++) patch(trim, h, [[-0.9 + i * 0.095, 2.2], [-0.855 + i * 0.095, 2.2], [-0.8 + i * 0.095, 2.62 - i * 0.014], [-0.845 + i * 0.095, 2.62 - i * 0.014]], red, { off: 0.003, layer: 1 });
  const side0 = flat([1.064, 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0]);
  // The race number on each door, reading forward to back on either side.
  for (const [m, run] of [[one, -1], [k.left, 1]] as const) signText(m, side0, '22', run, -0.36, 0.94, 0.042, 0xf3f1ea, 0);
  // Shut lines and quick-release pins.
  seam(trim, h, [[-0.92, 2.7], [0.1, 2.7], [0.16, 3.2], [0.1, 5.7]], 0.01, black);
  for (const [z, v] of [[-1.98, 7.3], [-1.2, 7.2], [-1.98, 5.5], [1.12, 6.4], [1.86, 6.5]]) {
    raise(trim, h, disc(z, v, 1, 8).map(([a, b]): P2 => [z + (a - z) * 0.016, v + (b - v) * 0.05]), 0.008, chrome, { bevel: 0.002 });
  }

  // Glass, each pane its own run of vertices so it can break (specs/14-car-damage.md#broken-glass).
  const [windshield, side] = [new MeshData(), new MeshData()];
  patch(windshield, h, grown(screen, 0.002).map(([a, v]): P2 => [a, Math.min(8, v)]), glassy, { off: -0.006, layer: 1 });
  windshield.mirrorX();
  for (const q of [door, quarter]) {
    // A little larger than its opening, so no slit shows round a pane set under the skin.
    patch(side, h, grown(q, 0.02), glassy, { off: -0.006, layer: 1 });
    seam(trim, h, q, 0.018, black, { off: 0.003, closed: true });
  }

  // The scoop's mouth in a red frame, the light pod over the windshield, and the fin down its spine.
  recess(trim, h, mouth, 0.06, shadow);
  pad(one, [-0.44, 1.655, -0.49], [0.44, 1.78, -0.24], 0.035, red);
  const pod = flat([0, 0, -0.49], [1, 0, 0], [0, 1, 0], [0, 0, -1]);
  for (const s of [-1, 1]) {
    const o = rounded([[s * 0.025, 1.678], [s * 0.4, 1.678], [s * 0.38, 1.757], [s * 0.025, 1.757]], 0.015);
    recess(one, pod, o, -0.002, 0x2a1210);
    rim(one, pod, o, 0.008, 0.006, 0x7a1a12, 0.004);
    for (const x of [0.12, 0.28]) turned(one, [s * x, 1.717, -0.492], [0, 0, -1], [[0, 0.03], [0.004, 0.02], [0.008, 0]], 0x6a5a58, { sides: 10, soft: true });
  }
  const spine = (z: number) => h.at(z, 8, 0)[1];
  const crest: P2[] = [[-0.03, 0.004], [0.1, 0.05], [0.4, 0.055], [1.0, 0.05], [1.6, 0.036], [2.08, 0.012]];
  for (let i = 1; i < crest.length; i++) {
    const [[a, p], [b, q]] = [crest[i - 1], crest[i]];
    for (const s of [-1, 1]) face(one, [[s * 0.012, spine(a) - 0.03, a], [s * 0.012, spine(b) - 0.03, b], [s * 0.008, spine(b) + q, b], [s * 0.008, spine(a) + p, a]], red, [s, 0, 0]);
    face(one, [[-0.008, spine(a) + p, a], [0.008, spine(a) + p, a], [0.008, spine(b) + q, b], [-0.008, spine(b) + q, b]], red, [0, 1, 0]);
  }

  // The face: on the sloping panel under the nose, a red-framed grille with fog lamps, and the lamps' slim strips over it.
  const [, n0] = sections[0],
    [y0, y1] = [sections[1][1][0][1], n0[0][1]],
    long = Math.hypot(y1 - y0, -2.24 - z0);
  const slope: [number, number] = [(y1 - y0) / long, (z0 + 2.24) / long];
  const front = flat([0, y0, -2.24], [1, 0, 0], [0, slope[0], slope[1]], [0, slope[1], -slope[0]]);
  const f = (y: number) => (y - y0) / slope[0];
  const box: P2[] = rounded([[-0.6, f(0.4)], [0.6, f(0.4)], [0.64, f(0.7)], [-0.64, f(0.7)]], 0.03);
  raise(one, front, box, 0.03, black, { edge: red, bevel: 0.006 });
  rim(one, front, rounded([[-0.56, f(0.435)], [0.56, f(0.435)], [0.6, f(0.665)], [-0.6, f(0.665)]], 0.03), 0.032, 0.05, red, -0.03);
  for (let i = 0; i < 4; i++) raise(one, front, [[-0.34, f(0.455 + i * 0.05)], [0.34, f(0.455 + i * 0.05)], [0.34, f(0.475 + i * 0.05)], [-0.34, f(0.475 + i * 0.05)]], 0.042, 0x3a3d41, { from: 0.03 });
  const fog = rounded([[0.4, f(0.475)], [0.52, f(0.475)], [0.52, f(0.625)], [0.4, f(0.625)]], 0.02);
  raise(trim, front, fog, 0.05, [0x9aa3a8, 0xe6eaec], { from: 0.03, edge: 0x3a3d41 });
  patch(k.lamps, front, grown(fog, -0.01), led, { off: 0.056 });
  const lip = flat([0, 0, z0], [1, 0, 0], [0, 1, 0], [0, 0, -1]),
    strips = rounded([[0.3, 0.905], [0.73, 0.935], [0.755, 0.965], [0.3, 0.94]], 0.006);
  raise(trim, lip, strips, 0.012, led, { edge: 0x9aa3a8 });
  patch(k.lamps, lip, strips, led, { off: 0.016 });
  pad(one, [-0.45, 0.3, -2.23], [0.45, 0.36, -1.9], 0.015, black);
  pipe(one, [[-0.03, 0.4, -2.29], [-0.03, 0.31, -2.31], [0.03, 0.31, -2.31], [0.03, 0.4, -2.29]], 0.012, red, { sides: 6 });

  // The tail: a light bar right across in a dark frame, vents under it, and a red-edged diffuser.
  const rear = flat([0, 0, z1], [-1, 0, 0], [0, 1, 0], [0, 0, 1]);
  const bar = rounded([[-0.97, 1.12], [0.97, 1.12], [0.95, 1.205], [-0.95, 1.205]], 0.02);
  raise(one, rear, grown(bar, 0.02), 0.01, black);
  raise(one, rear, bar, 0.018, [0x8e1712, 0xc4211c], { from: 0.01 });
  for (let i = 0; i < 9; i++) raise(one, rear, [[-0.92 + i * 0.2075, 1.135], [-0.745 + i * 0.2075, 1.135], [-0.745 + i * 0.2075, 1.19], [-0.92 + i * 0.2075, 1.19]], 0.024, 0xe0221c, { from: 0.018, bevel: 0.003 });
  patch(k.lamps, rear, [[-0.96, 1.13], [0, 1.13], [0, 1.195], [-0.945, 1.195]], rearLamps.running.top, { off: 0.03 });
  patch(k.brakes, rear, [[-0.96, 1.12], [-0.55, 1.12], [-0.55, 1.2], [-0.945, 1.2]], rearLamps.braking.top, { off: 0.036 });
  const [, r0] = sections[sections.length - 2];
  const depth = Math.hypot(0.95 - r0[0][1], z1 - 2.04),
    under = flat([0, r0[0][1], 2.04], [-1, 0, 0], [0, (0.95 - r0[0][1]) / depth, (z1 - 2.04) / depth], [0, -(z1 - 2.04) / depth, (0.95 - r0[0][1]) / depth]);
  const u = (y: number) => ((y - r0[0][1]) / (0.95 - r0[0][1])) * depth;
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) raise(one, under, [[s * 0.4, u(0.72 + i * 0.045)], [s * (0.86 + i * 0.01), u(0.72 + i * 0.045)], [s * (0.87 + i * 0.01), u(0.742 + i * 0.045)], [s * 0.4, u(0.742 + i * 0.045)]], 0.014, 0x3a3d41);
  }
  raise(one, under, [[-0.9, u(0.64)], [0.9, u(0.64)], [0.92, u(0.668)], [-0.92, u(0.668)]], 0.012, red);
  for (const x of [-0.3, -0.1, 0.1, 0.3]) pad(one, [x - 0.012, 0.34, 1.98], [x + 0.012, 0.62, 2.09], 0.004, coal);
  turned(one, [-0.42, 0.5, 1.98], [0, 0, 1], [[0, 0.06], [0.13, 0.06], [0.135, 0.05], [0.06, 0.045, shadow], [0.06, 0, shadow]], 0x5a5f63, { sides: 14 });

  // The spare in its round well behind each door, and the mirrors on their stalks.
  const well: Vec3 = [1.0, 0.82, 0.55];
  turned(trim, well, [1, 0, 0], [[-0.06, 0.4], [0.07, 0.385], [0.075, 0.36]], coal, { sides: 24 });
  turned(trim, well, [1, 0, 0], [[0.05, 0.37], [0.095, 0.35], [0.11, 0.3], [0.1, 0.24]], 0x232427, { sides: 24, soft: true });
  turned(trim, well, [1, 0, 0], [[0.1, 0.245], [0.105, 0.23], [0.112, 0.06], [0.112, 0]], shade(paint, -0.2), { sides: 24 });
  for (let i = 0; i < 12; i++) {
    const a0 = (i * Math.PI) / 6;
    face(trim, [[0, 0.27], [0.12, 0.27], [0.12, 0.315], [0, 0.315]].map(([d, r]): Vec3 => [well[0] + 0.112, well[1] + Math.sin(a0 + d * 1.6) * r, well[2] + Math.cos(a0 + d * 1.6) * r]), 0x34363a, [1, 0, 0], 1);
  }
  pipe(trim, [[0.84, 1.34, -0.95], [0.88, 1.43, -0.96], [0.9, 1.46, -0.96]], 0.014, black, { sides: 6 });
  pad(trim, [0.865, 1.41, -1.01], [0.995, 1.525, -0.91], 0.035, black);
  pad(trim, [0.88, 1.425, -0.912], [0.98, 1.51, -0.905], 0.004, [0x33505e, 0x86a9b5]);
  // Antennas on the roof.
  for (const x of [0.2]) pipe(trim, [[x, 1.67, -0.2], [x, 1.76, -0.17]], 0.008, black, { sides: 5 });

  // Wishbones, driveshafts and red coil-overs in the open arches.
  const y = spec.wheelRadius,
    outer = spec.track / 2 - 0.205;
  for (const z of [fa, ra]) {
    for (const [from, dy, drop] of [[0.44, -0.1, -0.17], [0.52, 0.28, 0.17]]) {
      pipe(trim, [[from, y + dy, z - 0.27], [outer - 0.045, y + drop, z], [from, y + dy, z + 0.27]], 0.022, 0x3a3d41, { sides: 7 });
    }
    pipe(trim, [[0.3, y - 0.02, z], [outer + 0.04, y, z]], 0.028, 0x54585c, { sides: 8 });
    turned(trim, [outer - 0.05, y - 0.15, z + 0.1], [0.56 - outer, 0.66, -0.03], [[0, 0.03], [0.1, 0.03], [0.1, 0.045], [0.12, 0.045], [0.12, 0.028, chrome], [0.34, 0.028, chrome], [0.34, 0.045], [0.58, 0.045], [0.6, 0.03]], red, { sides: 10 });
    const coil = Array.from({ length: 33 }, (_, i): Vec3 => {
      const t = 0.12 + (i / 32) * 0.24,
        a = (i * Math.PI) / 4,
        l = Math.hypot(0.56 - outer, 0.66);
      return [outer - 0.05 + ((0.56 - outer) / l) * t + Math.cos(a) * 0.05, y - 0.15 + (0.66 / l) * t, z + 0.1 + Math.sin(a) * 0.05];
    });
    pipe(trim, coil, 0.009, red, { sides: 4 });
    pad(trim, [outer - 0.06, y - 0.2, z - 0.05], [outer - 0.012, y + 0.2, z + 0.05], 0.02, 0x3a3d41);
  }

  const model = k.finish({ color: red, rim: 0.62, spokes: 10, wide: [0.04, 0.034, 0.045], hub: 0.17, cap: 0x3a3e42, knobs: true, caliper: 0x3a3e42 });
  const panes: Pane[] = [];
  const add = (m: MeshData, kind: Pane['kind']) => {
    const start = model.body.vertexCount;
    model.body.append(m);
    panes.push({ start, end: model.body.vertexCount, kind });
  };
  add(windshield, 'windshield');
  add(side, 'window');
  add(turnedOver(side), 'window');
  return { ...model, panes, wheels: plain.wheels };
}
