// The detailed helicopters (specs/50-vehicle-silhouettes.md#other-vehicles-up-close): the MD 500's
// round cabin of glass on its skids, and the Apache, flat-sided and hung about with its weapons.
import type { PlaneSpec } from '../../gameplay/vehicles';
import { MeshData, shade, turn, type Color, type Vec3 } from '../lowpoly';
import { Airframe, endCap, finRib, hull, loft, mouth, pod, ribbon, rings, rotorBlade, shell, shrunk, strut, tip, tire, wall, wingRib, type Rib } from './close-air';
import { chrome, disc, flat, glaze, lerp, louvers, pad, patch, pipe, raise, rect, seam, turned, type P2 } from './close-skin';
import { rounded } from './close-kit';
import type { VehicleModel } from './types';

const steel = 0x5b6064,
  ink = 0x202325;

/** A rocket pod of nineteen tubes on its pylon, under a wing whose height is `wingY`, `k` times the Apache's size. */
export function rocketPod(m: MeshData, [x, y, z]: Vec3, wingY: number, pylon: Color, tint: Color, k = 1) {
  const profile: [number, number, Color?][] = [[0, 0, ink], [0, 0.2, ink], [-0.01, 0.24], [0.04, 0.3], [0.5, 0.3], [0.5, 0.306], [0.54, 0.306], [0.54, 0.3], [1.66, 0.3], [1.72, 0.275], [1.7, 0.265], [1.7, 0]];
  strut(m, [x, wingY, z], [x, y + 0.24 * k, z], [0.6, 0.5], [0.09 * k, 0.09 * k], pylon, 8);
  turned(m, [x, y, z + 0.85 * k], [0, 0, -1], profile.map(([d, r, c]) => (c === undefined ? [d * k, r * k] : [d * k, r * k, c])), tint, { sides: 20 });
  const face = flat([x, y, z - 0.85 * k], [1, 0, 0], [0, 1, 0], [0, 0, -1]);
  for (const [n, r] of [[1, 0], [6, 0.1], [12, 0.2]] as const)
    for (let i = 0; i < n; i++) patch(m, face, disc(r * k * Math.cos((i * 2 * Math.PI) / n), r * k * Math.sin((i * 2 * Math.PI) / n), 0.038 * k, 8), ink, { off: 0.004, layer: 1 });
}

/** Main and tail rotors on the plain model's hubs: fine blades on a head with grips, dampers and pitch links. */
function rotors(spec: PlaneSpec, plain: VehicleModel, look: { chord: number; thick: number; tail: number; sweep?: number; cap: Color }): Pick<VehicleModel, 'rotor' | 'tailRotor'> {
  const { rotor, tailRotor } = plain,
    { radius: R, blades: count, tail } = spec.rotor!;
  const main = new MeshData();
  const { root, color, tip: painted } = rotor!.sweep;
  const blade = rotorBlade(root + 0.02, R, look.chord, look.thick, color, painted, look.sweep);
  for (let k = 0; k < count; k++) main.append(blade, ...turn('y', (k * 2 * Math.PI) / count));
  const bladeVertices = main.vertexCount;
  const big = root * 0.95;
  turned(main, [0, -0.14, 0], [0, 1, 0], [[0, big * 0.55], [0.06, big * 0.75], [0.1, big * 0.9], [0.18, big * 0.9], [0.22, big * 0.6], [0.26, big * 0.95, look.cap], [0.31, big * 0.9, look.cap], [0.33, 0, look.cap]], steel, { sides: 18 });
  const arm = new MeshData();
  pad(arm, [big * 0.7, -0.05, -look.chord * 0.26], [root + look.chord * 0.75, 0.05, look.chord * 0.26], 0.02, 0x3a3e41);
  for (const z of [-0.13, 0.13]) turned(arm, [root + look.chord * 0.5, 0.045, z * look.chord], [0, 1, 0], [[0, 0.022], [0.02, 0.022], [0.02, 0]], chrome, { sides: 8 });
  pipe(arm, [[big * 1.15, -0.24, look.chord * 0.36], [big * 1.25, 0, look.chord * 0.36]], 0.013, chrome, { sides: 6 });
  for (let k = 0; k < count; k++) main.append(arm, ...turn('y', (k * 2 * Math.PI) / count));
  turned(main, [0, -0.3, 0], [0, 1, 0], [[0, 0], [0, big * 1.2], [0.05, big * 1.25], [0.07, big * 0.6], [0.16, big * 0.5]], 0x74797c, { sides: 18 });

  const back = tailRotor!.sweep,
    small = new MeshData();
  // Up along y, turning about x.
  const one = new MeshData().append(rotorBlade(back.root * 0.9, tail.radius, look.tail, 0.03, back.color, back.tip), ([x, y, z]) => [-y, x, z], ([x, y, z]) => [-y, x, z]);
  for (let k = 0; k < tail.blades; k++) small.append(one, ...turn('x', (k * 2 * Math.PI) / tail.blades + (back.phase ?? 0)));
  const smallVertices = small.vertexCount;
  turned(small, [-0.07, 0, 0], [1, 0, 0], [[0, 0], [0, back.root * 0.6], [0.03, back.root], [0.1, back.root], [0.13, back.root * 0.5]], steel, { sides: 12 });
  return { rotor: { ...rotor!, mesh: main, sweep: { ...rotor!.sweep, bladeVertices } }, tailRotor: { ...tailRotor!, mesh: small, sweep: { ...back, bladeVertices: smallVertices } } };
}

function md500(spec: PlaneSpec, plain: VehicleModel): VehicleModel {
  const f = new Airframe();
  const { paint, trim: gold } = spec,
    rotor = spec.rotor!,
    black = 0x2a2f3a,
    line = shade(paint, -0.45);
  const b = (z: number, y0: number, y1: number, w: number): Rib => ({ z, y0, y1, w, top: 2.15, bottom: 2.2 });
  const h = hull([b(-1.88, 1.0, 1.2, 0.12), b(-1.83, 0.86, 1.34, 0.28), b(-1.7, 0.72, 1.5, 0.45), b(-1.48, 0.59, 1.71, 0.6), b(-1.1, 0.48, 1.92, 0.7), b(-0.6, 0.45, 2.06, 0.735), b(0, 0.45, 2.11, 0.735), b(0.45, 0.47, 2.08, 0.7), b(0.95, 0.6, 2.0, 0.6), b(1.35, 0.9, 1.92, 0.42), b(1.7, 1.24, 1.83, 0.22)], { around: 20, every: 0.2 });
  // The bubble either side of its post, then a window in each door.
  const bubble: P2[] = [h.over(-1.82, 0.035), h.on(-1.82, 1.0), ...h.line([[-1.68, 0.86], [-1.4, 0.8], [-1.05, 0.86], [-0.98, 1.0], [-0.88, 1.5], [-0.72, 1.92]], 0.4), h.over(-0.66, 0.035)];
  const front = rounded(h.line([[-0.8, 1.06], [-0.02, 1.12], [-0.02, 1.86], [-0.56, 1.86], [-0.7, 1.55]], 9), 0.07),
    rear = rounded(h.line([[0.12, 1.14], [0.62, 1.2], [0.7, 1.4], [0.56, 1.82], [0.12, 1.86]], 9), 0.07);
  shell(f.skin, h, paint, [bubble, front, rear]);
  endCap(f.skin, h, -1.88, -1, paint);
  glaze(f.trim, h, bubble, { frame: 0.022, high: 0.006, color: black });
  for (const g of [front, rear]) glaze(f.trim, h, g, { frame: 0.022, high: 0.006, color: black });
  pipe(f.one, [-1.82, -1.6, -1.3, -1, -0.68].map((z) => h.at(z, h.crown, -0.015)), 0.022, paint, { sides: 6 });
  // Its frame from the seat: the door post, meeting a rail round the foot of the glass.
  pipe(f.trim, h.line([[-0.98, 0.84], [-0.93, 1.0], [-0.83, 1.5], [-0.66, 1.92]], 0.3).map(([z, v]) => h.at(z, v, -0.018)), 0.024, paint, { sides: 6 });
  pipe(f.trim, [h.over(-1.82, 0), h.over(-1.82, 0.13), ...h.line([[-1.82, 0.98], [-1.69, 0.83], [-1.4, 0.77], [-0.98, 0.83]], 0.25)].map(([z, v]) => h.at(z, v, -0.015)), 0.022, paint, { sides: 6 });
  // The gold line from the chin up to the boom.
  ribbon(f.trim, h, [[-1.74, 0.78, 0.84], [-1.4, 0.66, 0.76], [-0.6, 0.76, 0.9], [0.2, 0.98, 1.14], [0.9, 1.28, 1.44], [1.6, 1.46, 1.58]], gold, { off: 0.004, step: 0.2 });
  // Doors with handles and hinges, the engine's clamshells and its louvers.
  for (const [z0, z1, top] of [[-0.88, 0.05, 1.93], [0.05, 0.8, 1.9]]) seam(f.trim, h, h.line([[z0, 0.95], [z0 + 0.08, 0.66], [z1, 0.66], [z1, top], [z0 + 0.2, top]], 0.25), 0.01, line, { closed: true });
  for (const z of [-0.12, 0.68]) raise(f.trim, h, rounded([h.on(z - 0.13, 1.0), h.on(z, 1.0), h.on(z, 1.03), h.on(z - 0.13, 1.03)], 0.012), 0.022, chrome);
  seam(f.trim, h, h.line([[0.95, 0.66], [0.95, 1.95]], 0.3), 0.01, line);
  for (let i = 0; i < 4; i++) raise(f.trim, h, rounded([h.on(1.02 + i * 0.07, 1.6), h.on(1.05 + i * 0.07, 1.6), h.on(1.05 + i * 0.07, 1.76), h.on(1.02 + i * 0.07, 1.76)], 0.01), 0.01, black);
  // A landing light in the chin.
  turned(f.one, [0, 0.72, -1.58], [0, -0.55, -0.83], [[0, 0.075], [0.03, 0.08], [0.04, 0.06, chrome], [0.03, 0, 0xf4f2dc]], black, { sides: 14 });

  // The mast's fairing with its intake, the mast, and the exhaust under the boom.
  const [hx, hy, hz] = rotor.hub;
  const dog = pod(f.one, [{ z: -0.62, y0: 1.96, y1: 2.2, w: 0.2, top: 3.4, bottom: 3 }, { z: -0.25, y0: 1.9, y1: 2.32, w: 0.27, top: 3.2, bottom: 3 }, { z: 0.65, y0: 1.9, y1: 2.32, w: 0.28, top: 3.2, bottom: 3 }, { z: 1.25, y0: 1.8, y1: 2.08, w: 0.2, top: 2.6, bottom: 3 }], 0, paint, { around: 12, every: 0.35, caps: null, more: (m, g) => rings(m, g, [0.1, 0.7], line, 0.01) });
  mouth(f.one, dog, 0, -0.62, -1, { lip: 0.03, deep: 0.25, color: paint });
  endCap(f.one, dog, 1.25, 1, paint);
  turned(f.one, [hx, 2.2, hz], [0, 1, 0], [[0, 0.17], [0.09, 0.14], [0.11, 0.075], [hy - 2.32, 0.07]], steel, { sides: 14 });
  turned(f.one, [0, 1.12, 1.4], [0, -0.15, 1], [[0, 0.17], [0.26, 0.15], [0.27, 0.13], [0.2, 0.12, 0x17191b], [0.1, 0, 0x0d0e10]], 0x6a5e54, { sides: 14 });

  // The boom with the line along it, the T-tail and its lower fin.
  const tz = rotor.tail.hub[2];
  const boom = pod(f.one, [b(1.45, 1.22, 1.86, 0.27), b(2.0, 1.29, 1.81, 0.21), b(3.4, 1.38, 1.75, 0.155), b(tz - 0.25, 1.45, 1.68, 0.105), b(tz + 0.12, 1.48, 1.64, 0.07)], 0, paint, { around: 10, every: 0.7, more: (m, g) => ribbon(m, g, [[1.55, 1.47, 1.59], [tz - 0.2, 1.52, 1.6]], gold, { off: 0.004, step: 0.7 }) });
  void boom;
  const [tipX, tipY, tipZ] = spec.nav!.tip;
  const bounds = { y0: 0.45, y1: spec.height };
  const lerpFin = (y: number) => (y < 1.55 ? finRib(y, lerp(tz - 0.08, tz - 0.42, (y - 0.78) / 0.77), lerp(tz + 0.14, tz + 0.16, (y - 0.78) / 0.77), 0.07) : finRib(y, lerp(tz - 0.42, tz - 0.12, (y - 1.55) / (tipY - 1.55)), lerp(tz + 0.16, tz + 0.27, (y - 1.55) / (tipY - 1.55)), 0.075));
  f.foils.tube([0.86, 1.55, tipY].map(lerpFin), paint, bounds);
  tip(f.foils, (k) => shrunk(lerpFin(lerp(0.86, 0.78, k)), Math.sqrt(1 - (k * 0.9) ** 2), 0.5).reverse(), gold, bounds);
  const stab = (x: number) => wingRib(x, tipZ - 0.21, tipZ + 0.2, tipY, 0.055);
  f.foils.tube([-tipX, 0, tipX].map(stab), paint, bounds);
  for (const s of [-1, 1]) pad(f.one, [s * tipX - 0.018, tipY - 0.13, tipZ - 0.2], [s * tipX + 0.018, tipY + 0.13, tipZ + 0.18], 0.015, gold);
  turned(f.one, [0, rotor.tail.hub[1], tz], [-1, 0, 0], [[0, 0.09], [0.08, 0.1], [0.12, 0.07], [0.24, 0.035]], steel, { sides: 12 });
  pipe(f.one, [[0, 0.8, tz + 0.05], [0, 0.72, tz + 0.12], [0, 0.72, tz + 0.3]], 0.015, black, { sides: 6 });

  // Skids turned up in front, on faired legs with shoes, dampers and a step.
  const [z0, z1] = [spec.gear[0][2], spec.gear[2][2]],
    x = Math.abs(spec.gear[0][0]);
  pipe(f.trim, [[x, 0.3, z0 - 0.66], [x, 0.17, z0 - 0.54], [x, 0.08, z0 - 0.4], [x, 0.05, z0 - 0.22], [x, 0.05, z1 + 0.35]], 0.048, black, { sides: 10 });
  for (const z of [z0 + 0.3, z1 - 0.25]) {
    strut(f.trim, [0.5, 0.62, z - 0.06], [x, 0.07, z], [0.24, 0.13], [0.09, 0.06], black);
    pad(f.trim, [x - 0.065, 0.0, z - 0.14], [x + 0.065, 0.11, z + 0.14], 0.02, black);
    pipe(f.trim, [[0.46, 0.56, z + 0.16], [x - 0.12, 0.17, z + 0.06]], 0.018, chrome, { sides: 7 });
  }
  pad(f.trim, [x - 0.26, 0.27, z0 + 0.42], [x - 0.12, 0.3, z1 - 0.4], 0.01, black);
  for (const z of [z0 + 0.45, z1 - 0.44]) pipe(f.trim, [[x - 0.14, 0.28, z], [x - 0.2, 0.26, z + (z < 0 ? -0.12 : 0.16)]], 0.015, black, { sides: 5 });
  pipe(f.one, [[0, 0.47, 0.4], [0, 0.2, 0.55]], 0.008, ink, { sides: 5 });
  return { ...plain, body: f.body(), ...rotors(spec, plain, { chord: 0.19, thick: 0.045, tail: 0.13, cap: paint }) };
}

function apache(spec: PlaneSpec, plain: VehicleModel): VehicleModel {
  const f = new Airframe();
  const { paint, trim } = spec,
    pale = shade(paint, 0.07),
    deep = shade(paint, -0.12),
    line = shade(paint, -0.4),
    bounds = { y0: 0.5, y1: 3 };
  const nose = -spec.length / 2 + 0.35,
    tail = nose + spec.length;
  // Corners from the keel round to the spine: keel, lower side, sill, shoulder.
  const at = (z: number, yb: number, ys: number, yt: number, wb: number, ws: number, wt: number, crease = false) => {
    const yl = yb + (ys - yb) * 0.3;
    return { z, crease, at: [[0, yb], [wb, yb], [ws, yl], [ws, ys], [wt, yt], [0, yt]] as P2[] };
  };
  const h = loft(
    [
      at(nose + 0.45, 1.0, 1.55, 1.68, 0.16, 0.26, 0.16),
      at(nose + 0.9, 0.78, 1.62, 1.76, 0.28, 0.42, 0.28),
      at(-5.75, 0.72, 1.82, 1.98, 0.3, 0.46, 0.32, true),
      at(-5.0, 0.66, 1.9, 2.4, 0.32, 0.48, 0.3, true),
      at(-4.15, 0.64, 1.95, 2.63, 0.32, 0.48, 0.28, true),
      at(-3.72, 0.66, 2.0, 2.66, 0.33, 0.48, 0.28, true),
      at(-3.3, 0.64, 2.15, 2.88, 0.34, 0.5, 0.3, true),
      at(-2.45, 0.58, 2.2, 2.93, 0.38, 0.6, 0.36, true),
      at(-1.9, 0.55, 2.1, 2.98, 0.4, 0.66, 0.5),
      at(-1.0, 0.56, 2.1, 2.84, 0.4, 0.66, 0.5),
      at(0.1, 0.62, 2.0, 2.54, 0.38, 0.58, 0.4),
      at(0.95, 0.62, 1.7, 2.02, 0.32, 0.42, 0.28),
      at(2.1, 0.67, 1.56, 1.78, 0.26, 0.34, 0.2),
      at(4.2, 0.75, 1.44, 1.6, 0.2, 0.26, 0.14),
      at(6.3, 0.82, 1.4, 1.56, 0.15, 0.19, 0.1),
    ],
    { every: 0.7 },
  );
  // Glass: each seat's side panes and roof, stepped one above the other.
  const side = (z0: number, z1: number, a = 3.16, c = 3.84): P2[] => rounded([[z0, a], [z1, a], [z1, c], [z0, c]], 0.05);
  const panes = [side(-5.66, -5.06, 3.16, 3.86), side(-4.94, -4.2), side(-3.24, -2.52), side(-3.68, -3.36, 3.3, 3.84), rect(-5.68, 4.18, -5.06, 5.02), rect(-4.94, 4.18, -4.2, 5.02), rect(-3.68, 4.18, -3.36, 5.02), rect(-3.24, 4.2, -2.52, 5.02)];
  const end = h.us[h.us.length - 1];
  shell(f.skin, h, (p) => (p[1] < 0.8 ? deep : paint), panes);
  endCap(f.skin, h as never, h.us[0], -1, paint);
  endCap(f.skin, h as never, end, 1, paint);
  for (const g of panes) glaze(f.trim, h, g, { frame: 0.035, high: 0.012, color: trim });
  for (const z of [-5.72, -5.0, -4.15, -3.72, -3.3, -2.46]) {
    const up = [3.05, 3.9, 4.08].map((v) => h.at(z, v, -0.02));
    pipe(f.one, [...up, ...up.map(([x, y, w]): Vec3 => [-x, y, w]).reverse()], 0.02, trim, { sides: 5, caps: false });
  }
  // Panels, doors, handles, slots and the boom's lines.
  for (const z of [-2.4, -1.4, 0.6, 1.5, 2.8, 4.1, 5.4]) seam(f.trim, h, [[z, 0.05], [z, 4.9]], 0.016, line);
  for (const [z0, z1, a, c] of [[-1.25, -0.55, 2.25, 2.8], [1.0, 1.42, 2.2, 2.85], [3.0, 3.6, 2.25, 2.8]]) seam(f.trim, h, rounded([[z0, a], [z1, a], [z1, c], [z0, c]], 0.05), 0.014, line, { closed: true });
  for (const [z, v] of [[-2.2, 2.7], [-2.2, 2.3], [0.7, 2.6]]) raise(f.trim, h, rounded([[z, v], [z + 0.24, v], [z + 0.24, v + 0.16], [z, v + 0.16]], 0.03), 0.02, deep);
  louvers(f.trim, h, [0.12, 3.25, 0.62, 3.8], 4, 0.03, deep);

  // The nose: the sight's two drums with their lenses, the night eye above, on a round neck.
  turned(f.one, [0, 1.25, nose + 0.62], [0, 0, -1], [[0, 0.44], [0.22, 0.43], [0.3, 0.36], [0.34, 0]], deep, { sides: 20 });
  for (const s of [-1, 1]) {
    turned(f.one, [s * 0.235, 1.25, nose + 0.42], [0, 0, -1], [[-0.1, 0.2], [0.1, 0.235], [0.26, 0.225], [0.36, 0.18], [0.4, 0.13], [0.385, 0.115, ink], [0.36, 0, 0x2f5566]], paint, { sides: 18, soft: true });
    pad(f.one, [s * 0.5 - 0.06, 1.08, nose + 0.24], [s * 0.5 + 0.06, 1.42, nose + 0.62], 0.03, deep);
  }
  turned(f.one, [0, 1.52, nose + 0.62], [0, 1, 0], [[0, 0.14], [0.12, 0.13], [0.14, 0]], deep, { sides: 14 });
  pad(f.one, [-0.17, 1.62, nose + 0.4], [0.17, 1.84, nose + 0.8], 0.04, paint);
  patch(f.one, flat([0, 0, nose + 0.4], [1, 0, 0], [0, 1, 0], [0, 0, -1]), rounded(rect(-0.1, 1.67, 0.1, 1.79), 0.03), 0x2f5566, { off: 0.004, layer: 1 });

  // Avionics bays along the lower sides, and the engines on their pylons.
  pod(f.trim, [{ z: -5.75, y0: 1.0, y1: 1.24, w: 0.12, top: 5, bottom: 4 }, { z: -4.9, y0: 0.82, y1: 1.42, w: 0.3, top: 5, bottom: 4 }, { z: -0.6, y0: 0.78, y1: 1.47, w: 0.31, top: 5, bottom: 4 }, { z: 0.1, y0: 0.9, y1: 1.36, w: 0.14, top: 5, bottom: 4 }], 0.67, paint, {
    around: 8,
    every: 1.6,
    more: (m, g) => {
      rings(m, g, [-4.6, -3.7, -2.0, -1.2], line, 0.014);
      for (const z of [-4.3, -1.75]) raise(m, g, rounded([g.on(z, 1.05), g.on(z + 0.14, 1.05), g.on(z + 0.14, 1.12), g.on(z, 1.12)], 0.02), 0.012, deep);
    },
  });
  const e = (z: number, r: number, k = 3): Rib => ({ z, y0: 2.25 - r, y1: 2.25 + r, w: r, top: k, bottom: k });
  const cowl = pod(f.trim, [e(-2.36, 0.29, 2.2), e(-2.12, 0.37, 2.6), e(-1.4, 0.4), e(-0.1, 0.4), e(0.24, 0.36, 4)], 1.0, pale, { around: 12, every: 0.9, caps: null, more: (m, g) => rings(m, g, [-1.8, -0.9, -0.05], line, 0.012) });
  mouth(f.trim, cowl, 1.0, -2.36, -1, { lip: 0.05, deep: 0.35, color: deep });
  turned(f.trim, [1, 2.25, -2.1], [0, 0, -1], [[0, 0.1], [0.16, 0.085], [0.24, 0.045], [0.27, 0]], steel, { sides: 12, soft: true });
  pad(f.trim, [0.42, 1.9, -1.95], [0.78, 2.42, 0.1], 0.06, paint);
  // The exhausts: boxes of stacked vanes that hide the heat.
  const box = pod(f.trim, [{ z: 0.2, y0: 1.93, y1: 2.57, w: 0.34, top: 8, bottom: 8 }, { z: 0.98, y0: 1.96, y1: 2.54, w: 0.31, top: 8, bottom: 8 }], 1.0, deep, { around: 12, every: 0.5, caps: null });
  mouth(f.trim, box, 1.0, 0.98, 1, { lip: 0.04, deep: 0.3, color: deep });
  for (const y of [2.1, 2.25, 2.4]) pad(f.trim, [0.73, y - 0.014, 0.76], [1.27, y + 0.014, 0.95], 0.006, steel);

  // The mast in its fairing.
  const hub = spec.rotor!.hub;
  pod(f.one, [{ z: -1.5, y0: 2.5, y1: 2.9, w: 0.34, top: 3 }, { z: -0.74, y0: 2.45, y1: 3.1, w: 0.42, top: 3.2 }, { z: 0.02, y0: 2.35, y1: 3.02, w: 0.42, top: 3.2 }, { z: 0.9, y0: 1.95, y1: 2.24, w: 0.24, top: 3 }], 0, paint, { around: 12, every: 0.4, more: (m, g) => rings(m, g, [-0.75, 0.05], line, 0.012) });
  turned(f.one, [hub[0], 2.95, hub[2]], [0, 1, 0], [[0, 0.38], [0.12, 0.36], [0.16, 0.26], [0.28, 0.24], [0.3, 0.17], [hub[1] - 3.05, 0.16]], steel, { sides: 18 });

  // Stub wings, each with a rack of missiles and a rocket pod.
  const [nx, wy, wz] = spec.nav!.tip;
  const wing = (x: number) => wingRib(x, wz - 0.64 + 0.06 * Math.abs(x), wz + 0.68, wy, 0.21 - 0.02 * Math.abs(x));
  f.foils.tube([-nx + 0.05, -0.5, 0.5, nx - 0.05].map(wing), paint, bounds);
  pad(f.trim, [nx - 0.06, wy - 0.12, wz - 0.5], [nx + 0.06, wy + 0.12, wz + 0.58], 0.04, deep);
  const hx = 1.6;
  strut(f.trim, [hx, wy, wz], [hx, wy - 0.36, wz], [0.7, 0.55], [0.09, 0.09], trim, 8);
  pad(f.trim, [hx - 0.24, wy - 0.4, wz - 0.62], [hx + 0.24, wy - 0.34, wz + 0.62], 0.02, trim);
  for (const dx of [-0.14, 0.14])
    for (const y of [wy - 0.52, wy - 0.78]) {
      turned(f.trim, [hx + dx, y, wz + 0.75], [0, 0, -1], [[0, 0], [0, 0.09], [1.36, 0.09], [1.4, 0.082, ink], [1.5, 0.078, 0x8f9a9c], [1.62, 0.045, 0x8f9a9c], [1.66, 0, 0x8f9a9c]], shade(paint, -0.25), { sides: 10 });
      for (const a of [0, 1, 2, 3]) {
        const q = Math.PI / 4 + (a * Math.PI) / 2;
        wall(f.trim, [[hx + dx + 0.08 * Math.cos(q), y + 0.08 * Math.sin(q), wz + 0.4], [hx + dx + 0.13 * Math.cos(q), y + 0.13 * Math.sin(q), wz + 0.56], [hx + dx + 0.13 * Math.cos(q), y + 0.13 * Math.sin(q), wz + 0.72], [hx + dx + 0.08 * Math.cos(q), y + 0.08 * Math.sin(q), wz + 0.72]], [-Math.sin(q), Math.cos(q), 0], ink);
      }
    }
  for (const at of (spec.rocketPods ?? []).filter((p) => p[0] > 0)) rocketPod(f.trim, at, wy, trim, deep);

  // The tail: a thick swept fin, the stabilator at its foot, and the gearbox for the tail rotor.
  const th = spec.rotor!.tail.hub;
  const fin = (y: number) => {
    const t = (y - 1.05) / (th[1] + 0.4 - 1.05);
    return finRib(y, lerp(5.8, th[2] - 0.85, t), lerp(tail - 0.6, tail + 0.05, t), 0.26 - 0.1 * t);
  };
  f.foils.tube([1.05, 1.7, 2.6, th[1] + 0.3].map(fin), paint, bounds);
  tip(f.foils, (k) => shrunk(fin(lerp(th[1] + 0.3, th[1] + 0.4, k)), Math.sqrt(1 - (k * 0.85) ** 2), 0.55), paint, bounds);
  const stab = (x: number) => wingRib(x, tail - 1.17 + 0.05 * Math.abs(x), tail - 0.4, 1.25, 0.1);
  f.foils.tube([-1.36, 0, 1.36].map(stab), paint, bounds);
  for (const s of [-1, 1]) tip(f.foils, (k) => shrunk(stab(s * lerp(1.36, 1.45, k)), Math.sqrt(1 - (k * 0.9) ** 2), 0.5), paint, bounds);
  pod(f.one, [e(th[2] - 0.42, 0.08), e(th[2] - 0.15, 0.2), e(th[2] + 0.16, 0.2), e(th[2] + 0.3, 0.1)].map((r) => ({ ...r, y0: r.y0 + th[1] - 2.25, y1: r.y1 + th[1] - 2.25 })), 0, deep, { around: 8, every: 0.5 });
  turned(f.one, [0, th[1], th[2]], [-1, 0, 0], [[0, 0.17], [0.24, 0.13], [0.26, 0.07], [-th[0] - 0.02, 0.06]], steel, { sides: 12 });
  for (const z of [1.7, 5.2]) strut(f.one, [0, 1.7 - 0.05 * (z - 1.7), z], [0, 2.25 - 0.05 * (z - 1.7), z + 0.12], [0.1, 0.03], [0.02, 0.012], ink, 6);
  for (const s of [-1, 1]) pipe(f.one, [[s * 0.8, 2.6, -0.4], [s * 0.8, 3.05, -0.36]], 0.012, ink, { sides: 5 });

  // Wheels on trailing arms with their struts, and the tail wheel in its fork.
  const r = 0.32,
    [gx, , gz] = spec.gear[1],
    x = gx - 0.2;
  const roll = (m: MeshData, radius: number, w: number, to: Vec3) => m.append(tire(radius, w, 0x596246, { sides: 14 }), ([px, y, z]) => [px + to[0], y + to[1], z + to[2]]);
  roll(f.trim, r, 0.24, [x, r, gz]);
  strut(f.trim, [0.64, 0.92, gz - 0.75], [x - 0.17, r, gz], [0.17, 0.12], [0.12, 0.09], paint);
  pipe(f.trim, [[x - 0.19, r, gz], [x, r, gz]], 0.05, steel, { sides: 8 });
  pipe(f.trim, [[0.62, 0.95, gz - 0.02], [0.72, 0.72, gz - 0.02]], 0.055, deep, { sides: 9 });
  pipe(f.trim, [[0.72, 0.72, gz - 0.02], [x - 0.17, r + 0.08, gz - 0.03]], 0.034, chrome, { sides: 8 });
  const tz = spec.gear[2][2];
  roll(f.one, 0.22, 0.13, [0, 0.22, tz]);
  for (const s of [-1, 1]) strut(f.one, [s * 0.05, 0.98, tz - 0.32], [s * 0.095, 0.22, tz], [0.12, 0.08], [0.045, 0.035], deep, 8);
  pipe(f.one, [[0, 1.02, tz - 0.05], [0, 0.5, tz - 0.13]], 0.032, chrome, { sides: 8 });

  // The chain gun in its cradle: a ring, a yoke, the receiver, feed, and a long braced barrel.
  const g = spec.gun!,
    turret = new MeshData(),
    gun = new MeshData();
  turned(turret, [0, 0.12, 0], [0, -1, 0], [[0, 0.32], [0.08, 0.32], [0.1, 0.27], [0.2, 0.26], [0.22, 0]], trim, { sides: 18 });
  for (const s of [-1, 1]) pad(turret, [s * 0.17 - 0.025, -0.36, -0.12], [s * 0.17 + 0.025, -0.06, 0.14], 0.015, deep);
  pad(gun, [-0.1, -0.1, -0.24], [0.1, 0.1, 0.32], 0.02, ink);
  pad(gun, [-0.07, 0.08, -0.12], [0.07, 0.15, 0.2], 0.015, steel);
  turned(gun, [0, 0, -0.22], [0, 0, -1], [[0, 0.075], [0.18, 0.07], [0.2, 0.048], [g.barrel - 0.44, 0.04], [g.barrel - 0.42, 0.062], [g.barrel - 0.26, 0.062], [g.barrel - 0.22, 0.05], [g.barrel - 0.22, 0.026, 0x0c0d0e], [g.barrel - 0.3, 0, 0x0c0d0e]], steel, { sides: 12 });
  pipe(gun, [[0, -0.075, -0.2], [0, -0.075, -0.85], [0, -0.03, -0.92]], 0.016, ink, { sides: 6 });
  return { ...plain, body: f.body(), ...rotors(spec, plain, { chord: 0.53, thick: 0.07, tail: 0.24, sweep: 0.16, cap: paint }), turret: { mesh: turret, ring: g.ring, gun: { mesh: gun, pivot: g.gun } } };
}

export const copters = { md500, apache };
