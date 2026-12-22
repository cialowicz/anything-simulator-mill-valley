// The detailed light aircraft (specs/50-vehicle-silhouettes.md#other-vehicles-up-close): the
// Cessna and the two floatplanes, each lofted through its plain model's own stations so it keeps
// its size, seats, moving surfaces, flaps and lights.
import type { PlaneSpec } from '../../gameplay/vehicles';
import { shade, type Color, type Vec3 } from '../lowpoly';
import { Airframe, blades, endCap, finRib, hull, pod, ribbon, rings, shell, shrunk, spinner, strut, tip, tire, wingRib, wingSkin, type Hull, type WingPlan } from './close-air';
import { flat, gasket, glaze, lerp, pad, patch, pipe, plus, raise, recess, rim, round, seam, signText, turned, type P2 } from './close-skin';
import { rounded } from './close-kit';
import { copters } from './close-copters';
import { closeHercules } from './close-hercules';
import { jets } from './close-jets';
import { surface, type Panel } from './flight-surfaces';
import type { VehicleModel } from './types';

const alloy = 0xb9c0c4,
  white = 0xf3f1ea;

/** A window through points [z, y] on a hull, its corners rounded. */
const pane = (h: Hull, points: P2[], r = 0.05) => rounded(points.map(([z, y]) => h.on(z, y)), r);

/** A windshield reaching the spine: from its foot in the middle, down round the side and back up. */
const shieldOf = (h: Hull, foot: number, side: P2[], head: number): P2[] => [h.over(foot, 0.016), ...side.map(([z, y]) => h.on(z, y)), h.over(head, 0.016)];

/** Pillars seen from the seat too, just under a hull's skin. */
const post = (f: Airframe, h: Hull, points: P2[], r: number, tint: Color) => pipe(f.trim, h.line(points).map(([z, v]) => h.at(z, v, -r * 0.8)), r, tint, { sides: 6 });

/** A high wing on top of a cabin: its ribs, its rounded tips and the aileron cut out of it. */
function highWing(f: Airframe, plan: WingPlan, half: number, root: number, aileron: number, panels: Panel[] | undefined, paint: Color, trim: Color, bands: P2, bounds: { y0: number; y1: number }) {
  const at = (x: number) => {
    const w = plan(x);
    return wingRib(x, w.le, w.te, w.y, w.t);
  };
  const end = half - 0.16;
  const xs = [-end, -bands[1], -bands[0], -root, root, bands[0], bands[1], end];
  surface(f.foils, panels, 'aileron', aileron, xs.map(at), (i, j) => (i === 1 || i === 5 ? trim : j >= 7 ? { bottom: paint, top: shade(paint, 0.05) } : paint), bounds);
  for (const s of [-1, 1])
    tip(
      f.foils,
      (k) => {
        const rib = at(s * lerp(end, half, k));
        return shrunk(rib, Math.sqrt(1 - (k * 0.93) ** 2), 0.45);
      },
      paint,
      bounds,
    );
  // The ribs' lines and the tank's cap, over the top.
  const top = wingSkin(plan, 1, [root, end]);
  const line = shade(paint, -0.22);
  for (let x = root + 0.5; x < bands[0] - 0.1; x += 0.62) for (const [a, b] of [[0.03, 0.14], [0.14, 0.3], [0.3, 0.5], [0.5, 0.68]]) seam(f.trim, top, [[x, a], [x, b]], 0.008, line, { off: 0.002 });
  turned(f.trim, top.at(root + 0.75, 0.3, 0.002), [0, 1, 0], [[0, 0.06], [0.018, 0.055], [0.02, 0]], alloy, { sides: 12 });
  return top;
}

function cessna(spec: PlaneSpec, plain: VehicleModel, panels?: Panel[]): VehicleModel {
  const f = new Airframe();
  const { paint, trim: blue } = spec,
    bounds = { y0: 0.4, y1: 2.5 };
  const line = shade(paint, -0.28);
  const h = hull(
    [
      { z: -2.96, y0: 0.99, y1: 1.49, w: 0.36, top: 2.8, bottom: 2.6 },
      { z: -2.9, y0: 0.93, y1: 1.53, w: 0.42, top: 2.8 },
      { z: -2.72, y0: 0.87, y1: 1.56, w: 0.47 },
      { z: -2.3, y0: 0.76, y1: 1.585, w: 0.53, top: 2.9, bottom: 2.8 },
      { z: -1.65, y0: 0.64, y1: 1.61, w: 0.56, top: 3, bottom: 3.2, crease: true },
      { z: -1.05, y0: 0.62, y1: 2.0, w: 0.565, top: 4, bottom: 3.4, crease: true },
      { z: 0.5, y0: 0.64, y1: 1.98, w: 0.56, top: 4, bottom: 3.4, crease: true },
      { z: 1.1, y0: 0.7, y1: 1.73, w: 0.48, top: 2.8, bottom: 3 },
      { z: 2.6, y0: 0.9, y1: 1.665, w: 0.3 },
      { z: 4.1, y0: 1.1, y1: 1.62, w: 0.15 },
      { z: 4.75, y0: 1.2, y1: 1.56, w: 0.06, top: 2.2, bottom: 2.2 },
    ],
    { around: 16 },
  );
  // Windshield, door and rear windows, and the screen behind the cabin.
  const shield = shieldOf(h, -1.62, [[-1.57, 1.53], [-0.98, 1.47], [-0.82, 1.94]], -1.07);
  const front = pane(h, [[-0.68, 1.48], [0.09, 1.48], [0.09, 1.86], [-0.53, 1.86]]),
    rear = pane(h, [[0.2, 1.48], [0.95, 1.49], [1.06, 1.57], [0.66, 1.86], [0.2, 1.86]]);
  const screen: P2[] = [h.over(0.6, 0.012), h.on(0.66, 1.84), h.on(1.12, 1.64), h.over(1.14, 0.012)];
  shell(f.skin, h, paint, [shield, front, rear, screen]);
  for (const g of [shield, front, rear, screen]) glaze(f.trim, h, g, { frame: 0.022, high: 0.005, color: 0x4a5056 });
  post(f, h, [[-0.89, 1.47], [-0.73, 1.94]], 0.02, paint);
  endCap(f.skin, h, -2.96, -1, paint);
  // The blue band, from a point on the cowl back over the tail.
  ribbon(f.trim, h, [[-2.86, 1.2, 1.22], [-2.55, 1.13, 1.25], [-1.6, 1.11, 1.28], [0.2, 1.14, 1.33], [2.2, 1.27, 1.42], [4.6, 1.4, 1.52]], blue);
  // Door, cowl and panel lines, the handle and hinges.
  seam(f.trim, h, h.line([[-0.66, 1.9], [-0.82, 1.44], [-0.82, 0.95], [-0.73, 0.8], [0.06, 0.8], [0.145, 0.92], [0.145, 1.9]]), 0.01, line);
  rings(f.trim, h, [-1.72, 1.5, 2.9], line);
  seam(f.trim, h, h.line([[-2.94, 1.24], [-1.72, 1.35]]), 0.008, line);
  raise(f.trim, h, pane(h, [[-0.08, 1.38], [0.08, 1.38], [0.08, 1.41], [-0.08, 1.41]], 0.012), 0.022, alloy);
  for (const y of [1.0, 1.32]) raise(f.trim, h, pane(h, [[-0.84, y], [-0.8, y], [-0.8, y + 0.07], [-0.84, y + 0.07]], 0.01), 0.014, paint);
  // Louvers in the cowl, the baggage door behind the cabin on the left.
  for (let i = 0; i < 5; i++) recess(f.trim, h, pane(h, [[-1.98 - i * 0.07, 0.9], [-1.95 - i * 0.07, 0.9], [-1.95 - i * 0.07, 1.02], [-1.98 - i * 0.07, 1.02]], 0.01), -0.002, gasket);
  seam(f.left, h, h.line([[0.62, 1.0], [1.05, 1.0], [1.05, 1.36], [0.62, 1.36]]), 0.008, line, { closed: true });

  // The cowl's face: an intake each side of the spinner, the landing light and scoop below.
  const face = flat([0, 0, -2.96], [1, 0, 0], [0, 1, 0], [0, 0, -1]);
  const intake = round(0.12, 1.2, 0.32, 1.36, 0.05);
  patch(f.trim, face, intake, 0x14171a, { off: 0.004, layer: 1 });
  rim(f.trim, face, intake, 0.014, 0.012, shade(paint, -0.1), 0);
  raise(f.one, face, round(-0.13, 1.02, 0.13, 1.1, 0.03), 0.012, 0x1b1e21, { edge: alloy });
  pipe(f.trim, [[0.2, 0.86, -1.95], [0.2, 0.74, -1.98], [0.2, 0.68, -1.9]], 0.032, 0x5a5e61, { sides: 8 });

  // The wing: a constant chord to the bend, then tapered; and the tail.
  const half = spec.wingspan / 2;
  const plan: WingPlan = (x) => {
    const ax = Math.abs(x),
      t = Math.max(0, (ax - 2.6) / 2.9);
    return { le: -1.12 + 0.17 * t, te: 0.5 - 0.33 * t, y: spec.wingHeight + 0.025 * Math.max(0, ax - 0.6), t: 0.2 - 0.08 * t };
  };
  highWing(f, plan, half, 0.6, 2.6, panels, paint, blue, [half - 0.75, half - 0.45], bounds);
  const stab = (x: number) => {
    const t = Math.abs(x) / 1.7;
    return wingRib(x, 3.95 + 0.2 * t, 4.95 - 0.1 * t, 1.42, 0.1 - 0.03 * t);
  };
  surface(f.foils, panels, 'elevator', 0.17, [stab(-1.6), stab(0), stab(1.6)], paint, bounds);
  for (const s of [-1, 1]) tip(f.foils, (k) => shrunk(stab(s * lerp(1.6, 1.7, k)), Math.sqrt(1 - (k * 0.9) ** 2), 0.5), paint, bounds);
  const fin = (t: number) => finRib(1.76 + (spec.height - 1.76) * t, 3.4 + 1.02 * t, 4.98 - 0.06 * t, 0.12 - 0.05 * t);
  surface(f.foils, panels, 'rudder', 1.76, [finRib(1.5, 2.6, 4.98, 0.1), fin(0), fin(0.5), fin(0.58), fin(0.7), fin(0.95)], (i) => (i === 2 || i >= 4 ? blue : paint), bounds);
  tip(f.foils, (k) => shrunk(fin(lerp(0.95, 1, k)), Math.sqrt(1 - (k * 0.9) ** 2) * 0.98, 0.55), blue, bounds);
  signText(f.one, h, 'N172MV', -1, 2.55, h.on(2.55, 1.32)[1] - 0.24, 0.032, 0x3a4046, 0.006);
  signText(f.left, h, 'N172MV', 1, 2.55, h.on(2.55, 1.32)[1] - 0.24, 0.032, 0x3a4046, 0.006);

  // Struts with their cuffs, spring legs with brakes, a step, and the nose leg with its fork and links.
  const foot: Vec3 = [0.53, 0.88, -0.15],
    top: Vec3 = [2.55, spec.wingHeight - 0.03, -0.62];
  strut(f.trim, foot, top, [0.13, 0.12], [0.05, 0.045], paint);
  for (const [p, r] of [[foot, 0.055], [top, 0.05]] as const) pad(f.trim, [p[0] - r, p[1] - r * 0.9, p[2] - 0.11], [p[0] + r, p[1] + r * 0.9, p[2] + 0.13], 0.03, paint);
  const [nose, main] = spec.gear,
    r = spec.wheelRadius,
    x = Math.abs(main[0]);
  strut(f.trim, [0.36, 0.7, main[2] - 0.02], [x - 0.12, r + 0.02, main[2]], [0.17, 0.09], [0.05, 0.032], paint);
  turned(f.trim, [x - 0.15, r, main[2]], [1, 0, 0], [[0, 0], [0, 0.085], [0.02, 0.085], [0.02, 0.03], [0.12, 0.03]], alloy, { sides: 14 });
  pad(f.trim, [x - 0.17, r + 0.03, main[2] - 0.05], [x - 0.12, r + 0.11, main[2] + 0.05], 0.012, gasket);
  pipe(f.trim, [[0.44, 0.68, main[2] - 0.75], [0.66, 0.46, main[2] - 0.75]], 0.018, alloy, { sides: 6 });
  pad(f.trim, [0.6, 0.44, main[2] - 0.84], [0.76, 0.462, main[2] - 0.64], 0.006, 0x33373b);
  turned(f.one, [0, 0.8, nose[2]], [0, -1, 0], [[0, 0.05], [0.16, 0.05], [0.16, 0.03, 0xe3e7e9], [0.26, 0.03, 0xe3e7e9], [0.26, 0.055], [0.33, 0.055], [0.33, 0]], paint, { sides: 12 });
  pipe(f.trim, [[0.0, r + 0.25, nose[2]], [0.085, r + 0.21, nose[2]], [0.09, r + 0.02, nose[2]], [0.09, r - 0.02, nose[2]]], 0.02, paint, { sides: 7 });
  pipe(f.one, [[0, 0.68, nose[2] + 0.05], [0, 0.57, nose[2] + 0.15], [0, 0.47, nose[2] + 0.05]], 0.012, alloy, { sides: 6 });
  // Antennas, the beacon's foot, and the fuel vents.
  pipe(f.one, [[0, 1.9, 0.72], [0, 2.12, 0.92]], 0.008, 0x4a4f54, { sides: 5 });
  pipe(f.trim, [[0.16, 2.1, 0.12], [0.2, 2.42, 0.36]], 0.005, 0x4a4f54, { sides: 5 });
  strut(f.one, [0, 1.68, 1.75], [0, 1.86, 1.86], [0.12, 0.07], [0.02, 0.012], white);
  pipe(f.trim, [[2.1, spec.wingHeight - 0.05, -0.7], [2.1, spec.wingHeight - 0.16, -0.72], [2.1, spec.wingHeight - 0.17, -0.84]], 0.009, alloy, { sides: 5 });

  const prop = plain.propeller!;
  const mesh = blades({ r: 0.93, count: 2, chord: 0.15, thick: 0.04, color: 0x34383b, tip: [0.09, white] }),
    bladeVertices = mesh.vertexCount;
  spinner(mesh, 0.19, 0.3, paint);
  return { ...plain, body: f.body(), wheel: tire(r, 0.14, 0xe6e6e2), propeller: { ...prop, mesh, sweep: { ...prop.sweep, bladeVertices } } };
}

/** A pair of floats: a raised bow, a keel down to the step under the balance, then up to the stern; with deck, bumpers, cleats and water rudders. */
function floats(f: Airframe, spec: PlaneSpec, belly: P2, color: Color, bow: Color, panels?: Panel[]) {
  const { x, front, back, width, depth: d } = spec.floats!;
  const w = width / 2,
    L = back - front,
    [z0, z1] = [front + 0.33 * L, front + 0.62 * L];
  const v = { top: 3.4, bottom: 1.75, mid: 0.52 };
  pod(
    f.trim,
    [
      { z: front, y0: 0.62 * d, y1: 0.84 * d, w: 0.16 * w, ...v, bottom: 2 },
      { z: front + 0.03 * L, y0: 0.4 * d, y1: 0.91 * d, w: 0.5 * w, ...v },
      { z: front + 0.08 * L, y0: 0.2 * d, y1: 0.96 * d, w: 0.78 * w, ...v },
      { z: front + 0.2 * L, y0: 0.02 * d, y1: d, w, ...v },
      { z: -0.02, y0: 0, y1: d, w, ...v, crease: true },
      { z: 0.02, y0: 0.12 * d, y1: d, w: 0.97 * w, ...v, crease: true },
      { z: back - 0.3 * L, y0: 0.32 * d, y1: 0.97 * d, w: 0.75 * w, ...v },
      { z: back, y0: 0.62 * d, y1: 0.86 * d, w: 0.14 * w, ...v },
    ],
    x,
    (p) => (p[2] < front + 0.045 * L ? bow : p[1] < 0.3 * d ? shade(color, -0.12) : color),
    {
      around: 9,
      every: 0.55,
      more: (m, h) => {
        const line = shade(color, -0.35);
        rings(m, h, [0.12, 0.27, 0.42, 0.62, 0.78, 0.9].map((k) => front + k * L), line, 0.008);
        // The chine's rub strip, the tread on deck, hatches, and a keel shoe.
        ribbon(m, h, [[front + 0.1 * L, 0.5 * d, 0.55 * d], [back - 0.05 * L, 0.66 * d, 0.7 * d]], 0x596168);
        patch(m, h, [h.over(z0 - 0.1, 0.001), h.over(z0 - 0.1, w * 0.52), h.over(z1 + 0.1, w * 0.5), h.over(z1 + 0.1, 0.001)], 0x45494c, { off: 0.004, layer: 1 });
      },
    },
  );
  for (const k of [0.2, 0.52, 0.78]) turned(f.trim, [x, d * 0.985, front + k * L], [0, 1, 0], [[0, 0.055], [0.016, 0.05], [0.018, 0]], alloy, { sides: 10 });
  for (const k of [0.1, 0.86]) pipe(f.trim, [[x, 0.93 * d, front + k * L - 0.05], [x, 0.93 * d + 0.07, front + k * L - 0.04], [x, 0.93 * d + 0.07, front + k * L + 0.04], [x, 0.93 * d, front + k * L + 0.05]], 0.011, alloy, { sides: 6 });
  // Struts to the fuselage, a brace, spreader bars and bracing wires.
  const root = (z: number): Vec3 => [belly[0], belly[1], z];
  for (const z of [z0, z1]) {
    strut(f.trim, [x, d * 0.96, z], root(z), [0.13, 0.12], [0.05, 0.05], alloy);
    pad(f.trim, [x - 0.07, d * 0.95, z - 0.1], [x + 0.07, d + 0.045, z + 0.1], 0.02, shade(alloy, -0.15));
    pipe(f.one, [[-x, d * 0.9, z], [x, d * 0.9, z]], 0.032, alloy, { sides: 8 });
    pipe(f.trim, [[x - 0.02, d, z], [-belly[0], belly[1], z]], 0.006, 0x6d7478, { sides: 4, caps: false });
  }
  strut(f.trim, [x, d, z0], root(z1), [0.1, 0.09], [0.04, 0.04], alloy);
  // The water rudders, hinged on their posts, with their lifting cables.
  for (const s of [-1, 1]) {
    f.foils.cylinder([s * x, 0.36 * d, back], [s * x, 0.84 * d, back], 0.022, 0.022, 8, alloy);
    const first = f.foils.vertexCount;
    f.foils.box(s * x, 0.46 * d, back + 0.1, 0.026, 0.36 * d, 0.24, bow, [1, 1]);
    panels?.push({ kind: 'water', side: s, from: [s * x, 0, back], to: [s * x, d, back], first, end: f.foils.vertexCount });
  }
}

function floatplane(spec: PlaneSpec, plain: VehicleModel, panels?: Panel[]): VehicleModel {
  const f = new Airframe();
  const cub = spec.style === 'cub',
    { paint, trim } = spec,
    bounds = { y0: 0.5, y1: spec.height },
    line = shade(paint, cub ? -0.22 : -0.28);
  const h = hull(
    cub
      ? [
          { z: -2.62, y0: 1.5, y1: 2.02, w: 0.29, top: 2.6, bottom: 2.4 },
          { z: -2.55, y0: 1.45, y1: 2.1, w: 0.34 },
          { z: -2.36, y0: 1.39, y1: 2.19, w: 0.375, top: 2.8 },
          { z: -1.75, y0: 1.3, y1: 2.28, w: 0.4, top: 3, bottom: 3.2, crease: true },
          { z: -1.2, y0: 1.28, y1: 2.7, w: 0.4, top: 4, bottom: 3.4, crease: true },
          { z: 0.45, y0: 1.3, y1: 2.7, w: 0.38, top: 4, bottom: 3.4, crease: true },
          { z: 1.25, y0: 1.42, y1: 2.42, w: 0.3, top: 2.8, bottom: 3.2 },
          { z: 2.9, y0: 1.62, y1: 2.25, w: 0.16, bottom: 3 },
          { z: 4.42, y0: 1.75, y1: 2.2, w: 0.04, top: 2.2, bottom: 2.2 },
        ]
      : [
          { z: -3.0, y0: 1.82, y1: 2.98, w: 0.55, top: 2.2, bottom: 2.2 },
          { z: -2.86, y0: 1.79, y1: 3.02, w: 0.6, top: 2.3, bottom: 2.3 },
          { z: -2.4, y0: 1.62, y1: 3.12, w: 0.66, top: 2.8, bottom: 3, crease: true },
          { z: -1.6, y0: 1.6, y1: 3.42, w: 0.66, top: 3.6, bottom: 3.6, crease: true },
          { z: -1.0, y0: 1.58, y1: 3.45, w: 0.66, top: 4, bottom: 3.8 },
          { z: 1.4, y0: 1.6, y1: 3.42, w: 0.63, top: 3.6, bottom: 3.6 },
          { z: 2.3, y0: 1.72, y1: 3.24, w: 0.49, top: 2.8, bottom: 3 },
          { z: 4.4, y0: 2.0, y1: 3.15, w: 0.26 },
          { z: 6.45, y0: 2.3, y1: 3.15, w: 0.05, top: 2.2, bottom: 2.2 },
        ],
    { around: 16 },
  );
  const holes: P2[][] = cub
    ? [
        shieldOf(h, -1.71, [[-1.62, 2.16], [-1.24, 2.04], [-1.1, 2.6]], -1.22),
        pane(h, [[-1.13, 1.98], [-0.2, 1.98], [-0.2, 2.6], [-1.0, 2.6]]),
        pane(h, [[-0.1, 1.98], [0.42, 1.98], [0.42, 2.6], [-0.1, 2.6]]),
        pane(h, [[0.52, 1.98], [1.08, 2.02], [0.62, 2.58], [0.52, 2.6]]),
      ]
    : [
        shieldOf(h, -2.33, [[-2.24, 2.92], [-1.86, 2.78], [-1.62, 3.24]], -1.66),
        pane(h, [[-1.74, 2.7], [-1.32, 2.68], [-1.32, 3.18], [-1.52, 3.18]]),
        pane(h, [[-1.2, 2.68], [-0.5, 2.68], [-0.5, 3.18], [-1.2, 3.18]]),
        pane(h, [[-0.36, 2.74], [0.12, 2.74], [0.12, 3.14], [-0.36, 3.14]], 0.09),
        pane(h, [[0.28, 2.74], [0.76, 2.74], [0.76, 3.14], [0.28, 3.14]], 0.09),
        pane(h, [[0.92, 2.76], [1.36, 2.76], [1.36, 3.12], [0.92, 3.12]], 0.09),
      ];
  shell(f.skin, h, paint, holes);
  for (const g of holes) glaze(f.trim, h, g, { frame: 0.022, high: 0.005, color: cub ? 0x3b3a30 : 0x4a5056 });
  if (cub) post(f, h, [[-1.22, 2.0], [-1.06, 2.62]], 0.018, paint);
  else for (const [a, b] of [[-1.8, -1.57], [-1.26, -1.26]] as const) post(f, h, [[a, 2.72], [b, 3.2]], 0.024, paint);
  if (cub) {
    // The lightning stripe down each side.
    ribbon(f.trim, h, [[-1.75, 1.66, 1.68], [-1.15, 1.6, 1.7]], trim);
    ribbon(f.trim, h, [[-1.42, 1.72, 1.74], [-1.28, 1.74, 1.86], [-1.05, 1.62, 1.8], [0.6, 1.72, 1.82], [2.4, 1.9, 1.95], [4.0, 2.02, 2.03]], trim);
    // The nose: an eye each side of the spinner, the chin scoop, exhaust and cowl lines.
    endCap(f.skin, h, -2.62, -1, paint);
    const face = flat([0, 0, -2.62], [1, 0, 0], [0, 1, 0], [0, 0, -1]);
    const intake = round(0.11, 1.72, 0.26, 1.87, 0.045);
    patch(f.trim, face, intake, 0x14171a, { off: 0.004, layer: 1 });
    rim(f.trim, face, intake, 0.014, 0.014, shade(paint, -0.12), 0);
    raise(f.one, face, round(-0.09, 1.52, 0.09, 1.6, 0.03), 0.014, 0x1b1e21, { edge: shade(paint, -0.12) });
    for (let i = 0; i < 4; i++) recess(f.trim, h, pane(h, [[-2.2 + i * 0.07, 1.55], [-2.17 + i * 0.07, 1.55], [-2.17 + i * 0.07, 1.68], [-2.2 + i * 0.07, 1.68]], 0.01), -0.002, gasket);
    pipe(f.trim, [[0.14, 1.42, -2.0], [0.15, 1.27, -2.02], [0.15, 1.2, -1.92]], 0.03, 0x5a5e61, { sides: 8 });
    // The door, split across its middle.
    seam(f.trim, h, h.line([[-1.08, 1.96], [-1.08, 1.46], [-0.2, 1.46], [-0.2, 1.96]]), 0.01, line);
    rings(f.trim, h, [-2.42, -1.8, 1.3, 2.1, 2.9, 3.6], line, 0.008);
    for (const y of [1.62, 1.86, 2.06]) seam(f.trim, h, h.line([[1.3, y], [4.2, lerp(y, 1.98, 0.8)]]), 0.007, line);
  } else {
    // The red band, and the doors.
    ribbon(f.trim, h, [[-2.98, 2.2, 2.46], [-1, 2.18, 2.44], [2, 2.32, 2.54], [6.2, 2.72, 2.84]], trim);
    seam(f.trim, h, h.line([[-1.8, 2.68], [-1.8, 1.82], [-1.26, 1.82], [-1.26, 3.2]]), 0.01, line);
    seam(f.trim, h, h.line([[-0.44, 3.22], [-0.44, 1.8], [0.84, 1.8], [0.84, 3.2]]), 0.01, line);
    for (const z of [-1.36, 0.72]) raise(f.trim, h, pane(h, [[z - 0.08, 2.56], [z + 0.06, 2.56], [z + 0.06, 2.595], [z - 0.08, 2.595]], 0.012), 0.024, alloy);
    rings(f.trim, h, [-2.42, 1.5, 2.4, 3.4, 4.4, 5.4], line);
    // The radial engine: its cowl open at the front on nine finned cylinders round a crankcase.
    const [, cy, cz] = spec.propeller!;
    const at: Vec3 = [0, cy, cz];
    turned(f.one, at, [0, 0, 1], [[0.2, 0.47], [0.135, 0.5], [0.115, 0.535], [0.14, 0.575], [0.24, 0.615], [0.42, 0.645], [0.7, 0.66], [0.86, 0.655]], trim, { sides: 28, soft: true });
    turned(f.one, at, [0, 0, 1], [[0.86, 0.655], [0.88, 0.63], [0.8, 0.6]], shade(trim, -0.3), { sides: 28 });
    turned(f.one, at, [0, 0, -1], [[-0.2, 0.47], [-0.5, 0.5], [-0.5, 0]], 0x15171a, { sides: 20 });
    turned(f.one, at, [0, 0, -1], [[-0.5, 0.21], [-0.2, 0.2], [-0.12, 0.15], [-0.05, 0.12], [-0.05, 0]], 0x6d7478, { sides: 14 });
    for (let i = 0; i < 9; i++) {
      const a = (i * 2 * Math.PI) / 9,
        out: Vec3 = [Math.sin(a), Math.cos(a), 0];
      const fins: [number, number, Color?][] = [[0.16, 0.05]];
      for (let k = 0; k < 3; k++) fins.push([0.2 + k * 0.07, 0.076, 0x8a9094], [0.24 + k * 0.07, 0.076, 0x4e5357]);
      fins.push([0.44, 0.06, 0x8a9094], [0.44, 0]);
      turned(f.one, [0, cy, cz + 0.3], out, fins, 0x4e5357, { sides: 6 });
      pipe(f.one, [plus([0, cy, cz + 0.2], out, 0.15), plus([0.03 * Math.cos(a), cy - 0.03 * Math.sin(a), cz + 0.19], out, 0.43)], 0.011, 0x9da4a8, { sides: 5, caps: false });
    }
    pipe(f.trim, [[0.34, 1.86, -2.86], [0.4, 1.68, -2.7], [0.42, 1.6, -2.4]], 0.055, 0x5a4c42, { sides: 10 });
    for (let i = 0; i < 4; i++) recess(f.trim, h, pane(h, [[-2.8 + i * 0.08, 2.66], [-2.765 + i * 0.08, 2.66], [-2.765 + i * 0.08, 2.84], [-2.8 + i * 0.08, 2.84]], 0), -0.002, gasket);
  }

  // The straight wing, with rounded tips in the trim's color.
  const half = spec.wingspan / 2;
  const [le, te] = cub ? [-1.05, 0.55] : [-1.5, 0.4];
  const plan: WingPlan = (x) => ({ le, te, y: spec.wingHeight + 0.02 * Math.max(0, Math.abs(x) - 0.6), t: cub ? 0.18 : 0.2 });
  highWing(f, plan, half, 0.6, cub ? 2.45 : 3.65, panels, paint, trim, [half - 0.75, half - 0.2], bounds);
  const st = cub ? { y: 2.05, le: 3.7, te: 4.42, half: 1.6 } : { y: 2.9, le: 5.35, te: 6.45, half: 2.55 };
  const stab = (x: number) => {
    const t = Math.abs(x) / st.half;
    return wingRib(x, st.le + 0.15 * t, st.te - 0.05 * t, st.y, 0.09 - 0.03 * t);
  };
  const inner = st.half - 0.14;
  surface(f.foils, panels, 'elevator', 0.15, [stab(-inner), stab(0), stab(inner)], paint, bounds);
  for (const s of [-1, 1]) tip(f.foils, (k) => shrunk(stab(s * lerp(inner, st.half, k)), Math.sqrt(1 - (k * 0.92) ** 2), 0.55), cub ? paint : trim, bounds);
  // The Cub's fin is round, the Beaver's straight with a red top.
  const [y0, top] = [st.y - 0.05, spec.height];
  const fin = (t: number) =>
    cub
      ? finRib(lerp(y0, top, t), lerp(3.12, 3.72, Math.min(1, t * 1.5) ** 1.4), 4.44 - 0.1 * t ** 4, 0.09 - 0.03 * t)
      : finRib(lerp(y0, top, t), lerp(4.2, 5.1, Math.min(1, t * 2.2) ** 0.8) + 0.12 * t, 6.45 - 0.4 * t, 0.13 - 0.05 * t);
  const cut = cub ? 0.8 : 0.93;
  surface(f.foils, panels, 'rudder', y0, [0, 0.15, 0.3, 0.45, 0.62, cut].map(fin), (i) => (!cub && i >= 4 ? trim : paint), bounds);
  tip(f.foils, (k) => shrunk(fin(lerp(cut, 1, k)), Math.sqrt(1 - (k * 0.93) ** 2), 0.55), cub ? paint : trim, bounds);
  // Tail braces on the Cub, a ventral fin on the Beaver.
  if (cub) for (const y of [1.8, 3.0]) pipe(f.trim, [[y < 2 ? 0.03 : 0.04, y, 4.1], [0.95, st.y, 4.0]], 0.008, 0x6d7478, { sides: 5 });

  // Wing struts: the Cub's V with its jury struts, the Beaver's single broad one.
  const under = (x: number) => spec.wingHeight + 0.02 * (x - 0.6) - 0.05;
  if (cub) {
    for (const [za, zb] of [[-1.15, -0.85], [-0.95, 0.1]] as const) strut(f.trim, [0.37, 1.38, za], [2.95, under(2.95), zb], [0.09, 0.08], [0.04, 0.035], paint);
    for (const [za, zb] of [[-1.0, -0.98], [-0.42, -0.42]] as const) pipe(f.trim, [[1.75, lerp(1.38, under(2.95), 0.535), za], [1.75, under(1.75), zb]], 0.01, paint, { sides: 5 });
  } else {
    strut(f.trim, [0.6, 1.72, -0.7], [3.3, under(3.3), -0.9], [0.2, 0.18], [0.07, 0.06], paint);
    pad(f.trim, [3.2, under(3.3) - 0.04, -1.05], [3.4, under(3.3) + 0.03, -0.68], 0.03, paint);
  }
  floats(f, spec, cub ? [0.3, 1.34] : [0.45, 1.64], cub ? 0xc6cbcf : 0xd6d9d8, trim, panels);
  pipe(f.one, [[0, st.y + (cub ? 0.55 : 0.3), cub ? 1.0 : 1.2], [0, st.y + (cub ? 0.8 : 0.95), cub ? 1.12 : 1.45]], 0.008, 0x4a4f54, { sides: 5 });
  signText(f.one, h, cub ? 'N18MV' : 'N255MV', -1, cub ? 2.4 : 3.2, h.on(cub ? 2.4 : 3.2, cub ? 1.8 : 2.2)[1] - 0.1, cub ? 0.024 : 0.045, trim, 0.006);
  signText(f.left, h, cub ? 'N18MV' : 'N255MV', 1, cub ? 2.4 : 3.2, h.on(cub ? 2.4 : 3.2, cub ? 1.8 : 2.2)[1] - 0.1, cub ? 0.024 : 0.045, trim, 0.006);

  const prop = plain.propeller!,
    length = prop.sweep.radius;
  const mesh = blades({ r: length, count: prop.sweep.count, chord: cub ? 0.15 : 0.2, thick: 0.045, color: 0x34383b, tip: [length * 0.1, white] }),
    bladeVertices = mesh.vertexCount;
  if (cub) spinner(mesh, 0.16, 0.3, paint);
  else turned(mesh, [0, 0, 0.12], [0, 0, -1], [[0, 0.16], [0.12, 0.15], [0.16, 0.1], [0.34, 0.095], [0.4, 0.07], [0.44, 0]], alloy, { sides: 16 });
  return { ...plain, body: f.body(), propeller: { ...prop, mesh, sweep: { ...prop.sweep, bladeVertices } } };
}

const planes: Partial<Record<PlaneSpec['style'], (spec: PlaneSpec, plain: VehicleModel, panels?: Panel[]) => VehicleModel>> = { cessna, cub: floatplane, beaver: floatplane, cargo: closeHercules, ...jets, ...copters };

/** Whether an aircraft has a detailed body built here. */
export const hasPlaneBody = (spec: PlaneSpec) => Object.hasOwn(planes, spec.style);

/** An aircraft's detailed model over its plain one's seats, lights and flaps. Moving surfaces' ranges go in `panels`. */
export const closePlane = (spec: PlaneSpec, plain: VehicleModel, panels?: Panel[]): VehicleModel => planes[spec.style]!(spec, plain, panels);
