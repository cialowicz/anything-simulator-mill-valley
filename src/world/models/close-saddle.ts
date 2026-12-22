// The scooter and the snowmobile, up close (specs/50-vehicle-silhouettes.md#other-vehicles-up-close),
// drawn with the motorcycles' kit (./close-bikes.ts).
import { MeshData, shade, type Vec3 } from '../lowpoly';
import { face, grown, rounded } from './close-kit';
import { chrome, disc, flat, pad, patch, pipe, raise, rim, turned, unit, type P2 } from './close-skin';
import { strut } from './close-air';
import { amber, type Shop } from './close-shop';
import { alloy, BikeKit, bikeWheel, black, steel } from './close-bikes';
import type { VehicleModel } from './types';

/** A step-through scooter (docs/vehicle-references/land/scooter.png). Measured back from the front axle. */
export function scooter(k: Shop): VehicleModel {
  const b = new BikeKit(k),
    { skin, skinOne, trim, one, paint, spec, fa } = k,
    wb = spec.wheelbase,
    r = spec.wheelRadius;
  const at = b.at.bind(b);
  // The deep mudguard over the front wheel, on a leg each side.
  b.form(skin, [
    { z: -0.205, y0: 0.4, y1: 0.43, w: 0.035 }, { z: -0.16, y0: 0.402, y1: 0.52, w: 0.088, mid: 0.2 }, { z: -0.06, y0: 0.41, y1: 0.6, w: 0.112, mid: 0.2 }, { z: 0.05, y0: 0.42, y1: 0.625, w: 0.12, mid: 0.25 },
    { z: 0.15, y0: 0.36, y1: 0.615, w: 0.12, mid: 0.4 }, { z: 0.26, y0: 0.27, y1: 0.5, w: 0.11, mid: 0.4 },
  ].map((q) => ({ ...q, bottom: 6, top: 2.3 })), paint, { every: 0.04, around: 14 });
  strut(trim, at([0.1, 0.43], 0.078), at([0, r], 0.078), [0.05, 0.038], [0.024, 0.024], alloy, 8);
  turned(trim, at([0, r], 0.06), [1, 0, 0], [[0, 0.034], [0.03, 0.032], [0.036, 0.022], [0.036, 0]], alloy, { sides: 12 });
  // The leg shield in its bright edging, with a horn grille and the indicators.
  const shield = [[0.38, 0.235, 0.19], [0.285, 0.3, 0.21], [0.205, 0.42, 0.22], [0.14, 0.55, 0.224], [0.118, 0.67, 0.222], [0.165, 0.79, 0.208], [0.235, 0.9, 0.165], [0.285, 0.965, 0.1]] as const;
  const edge = b.sheet(skinOne, shield, { droop: 0.088, thick: 0.03, tint: paint, across: 8 });
  pipe(trim, [...edge.map(([x, y, z]): Vec3 => [x, y, z + 0.012]).reverse(), at([0.52, 0.232], 0.2), at([0.97, 0.232], 0.2), at([1.0, 0.262], 0.19)], 0.009, chrome, { sides: 6 });
  for (let i = 0; i < 3; i++) pad(one, at([0.146 + i * 0.012, 0.755 + i * 0.028], -0.05), at([0.165 + i * 0.012, 0.768 + i * 0.028], 0.05), 0.003, black);
  const lens = flat(at([0.181, 0.67], 0.176), unit([1, 0, 0.62]), [0, 1, 0], unit([0.62, 0, -1]));
  k.lens(lens, rounded([[-0.02, -0.055], [0.022, -0.055], [0.022, 0.06], [-0.014, 0.06]], 0.01), amber, chrome, 0.018);
  strut(skinOne, at([0.42, 0.3]), at([0.36, 1.0]), [0.17, 0.12], [0.22, 0.13], paint, 14);
  // The headset: a round lamp in a chrome ring, the speedometer behind it, and an arm out to each grip.
  b.form(skin, [{ z: 0.235, y0: 0.985, y1: 1.168, w: 0.09 }, { z: 0.3, y0: 0.97, y1: 1.182, w: 0.102 }, { z: 0.38, y0: 0.98, y1: 1.16, w: 0.1 }, { z: 0.45, y0: 1.0, y1: 1.105, w: 0.082 }, { z: 0.485, y0: 1.025, y1: 1.07, w: 0.045 }].map((q) => ({ ...q, top: 2.2, bottom: 2.4 })), paint, { every: 0.035, around: 14 });
  strut(skin, at([0.4, 1.035], 0.06), at([0.44, 1.032], 0.235), [0.09, 0.05], [0.085, 0.05], paint, 10);
  turned(one, at([0.25, 1.077]), [0, 0, -1], [[0, 0.094], [0.02, 0.095], [0.032, 0.09], [0.034, 0.08], [0.028, 0.079]], chrome, { sides: 22 });
  const face0 = flat(at([0.223, 1.077]), [1, 0, 0], [0, 1, 0], [0, 0, -1]);
  patch(one, face0, disc(0, 0, 0.08, 20), [0x9fb2bc, 0xf3f7f8], { off: 0.001 });
  turned(one, at([0.222, 1.077]), [0, 0, -1], [[0, 0.076], [0.012, 0.055], [0.017, 0.025], [0.018, 0]], 0xdfe8ec, { sides: 16, soft: true });
  patch(k.lamps, face0, disc(0, 0, 0.078, 16).filter(([x]) => x > -1e-6).sort((p, q) => p[1] - q[1]), 0xfffbe8, { off: 0.021 });
  const dial = flat(at([0.425, 1.135]), [1, 0, 0], [0, 0.6, -0.8], [0, 0.8, 0.6]);
  rim(one, dial, disc(0, 0, 0.04, 12), 0.01, 0.012, chrome, 0);
  patch(one, dial, disc(0, 0, 0.04, 12), 0xe8ecea, { off: 0.004 });
  b.bars([at([0.44, 1.032], 0.2), at([0.455, 1.03], 0.25), at([0.49, 1.03], 0.37)], 0.12, 0.014, steel);
  pipe(trim, [at([0.41, 1.09], 0.1), at([0.44, 1.16], 0.2), at([0.525, 1.235], 0.34)], 0.007, chrome, { sides: 6 });
  turned(trim, at([0.515, 1.248], 0.352), [0, 0, 1], [[0, 0], [0.004, 0.036], [0.014, 0.054], [0.026, 0.058], [0.028, 0.05], [0.026, 0, 0x8fa2ae]], chrome, { sides: 14, soft: false });
  // The flat floor and its mat, up into the cowl, whose side panel stands proud with its vents.
  b.form(skin, [{ z: 0.34, y0: 0.235, y1: 0.36, w: 0.15 }, { z: 0.42, y0: 0.205, y1: 0.378, w: 0.19 }, { z: 0.85, y0: 0.205, y1: 0.378, w: 0.195 }, { z: 1.02, y0: 0.24, y1: 0.38, w: 0.17 }].map((q) => ({ ...q, top: 7, bottom: 5 })), paint, { every: 0.12 });
  pad(one, at([0.435, 0.372], -0.135), at([0.74, 0.391], 0.135), 0.008, 0x2b2d30);
  for (let i = -3; i <= 3; i++) pad(one, at([0.455, 0.39], i * 0.034 - 0.006), at([0.72, 0.3945], i * 0.034 + 0.006), 0.001, 0x43464a);
  const cowl = b.form(skin, [
    { z: 0.735, y0: 0.35, y1: 0.655, w: 0.075 }, { z: 0.77, y0: 0.34, y1: 0.67, w: 0.12 }, { z: 0.86, y0: 0.315, y1: 0.688, w: 0.17 }, { z: 1.0, y0: 0.31, y1: 0.7, w: 0.2 }, { z: 1.2, y0: 0.31, y1: 0.705, w: 0.215 },
    { z: 1.38, y0: 0.315, y1: 0.69, w: 0.2 }, { z: 1.5, y0: 0.322, y1: 0.615, w: 0.16 }, { z: 1.585, y0: 0.33, y1: 0.49, w: 0.11 }, { z: 1.615, y0: 0.34, y1: 0.42, w: 0.07 },
  ].map((q) => ({ ...q, top: 2.8, bottom: 6, mid: 0.4 })), paint, { every: 0.055, around: 16 });
  const line = (points: P2[]) => cowl.line(points.map(([z, y]): P2 => [z + fa, y]), 0.06);
  raise(skin, cowl, line([[0.93, 0.36], [0.915, 0.5], [0.97, 0.6], [1.08, 0.65], [1.25, 0.655], [1.4, 0.62], [1.5, 0.51], [1.54, 0.36]]), 0.026, paint, { bevel: 0.024 });
  for (let i = 0; i < 3; i++) raise(trim, cowl, line([[1.29 + i * 0.008, 0.382 + i * 0.026], [1.45 + i * 0.004, 0.384 + i * 0.026], [1.45 + i * 0.004, 0.393 + i * 0.026], [1.29 + i * 0.008, 0.391 + i * 0.026]]), 0.029, black, { from: 0.02, bevel: 0.001 });
  k.lens(cowl, line([[1.545, 0.4], [1.585, 0.4], [1.57, 0.465], [1.535, 0.475]]), amber, chrome, 0.014);
  // The taillight on the slope of the tail.
  pad(one, at([1.475, 0.492], -0.072), at([1.585, 0.614], 0.072), 0.02, 0x9aa0a4);
  const tail = flat(at([1.586, 0]), [1, 0, 0], [0, 1, 0], [0, 0, 1]);
  raise(one, tail, rounded([[-0.062, 0.502], [0.062, 0.502], [0.062, 0.604], [-0.062, 0.604]], 0.018), 0.024, [0xa5231d, 0xd8392f], { bevel: 0.01, from: -0.004 });
  k.taillit(tail, rounded([[0, 0.508], [0.056, 0.508], [0.056, 0.598], [0, 0.598]], 0.01), 0.028);
  // The seat with its strap, and the rail behind it.
  const seat = b.form(trim, [{ z: 0.705, y0: 0.69, y1: 0.755, w: 0.085 }, { z: 0.75, y0: 0.672, y1: 0.812, w: 0.125 }, { z: 0.85, y0: 0.668, y1: 0.838, w: 0.145 }, { z: 1.02, y0: 0.675, y1: 0.84, w: 0.15 }, { z: 1.2, y0: 0.682, y1: 0.868, w: 0.148 }, { z: 1.36, y0: 0.695, y1: 0.878, w: 0.13 }, { z: 1.43, y0: 0.72, y1: 0.83, w: 0.09 }].map((q) => ({ ...q, top: 3.2, bottom: 3 })), 0x292b2e, { every: 0.06 });
  patch(trim, seat, [[fa + 1.09, 0.02], [fa + 1.135, 0.02], [fa + 1.135, seat.crown], [fa + 1.09, seat.crown]], 0x3d4044, { off: 0.004, layer: 1 });
  turned(trim, seat.at(...seat.on(fa + 1.112, 0.715), 0.003), [1, 0, 0], [[0, 0.012], [0.006, 0.01], [0.008, 0]], chrome, { sides: 8 });
  pipe(trim, [at([1.28, 0.69], 0.165), at([1.4, 0.7], 0.165), at([1.5, 0.775], 0.14), at([1.535, 0.81], 0.1), at([1.54, 0.815], 0)], 0.012, chrome, { sides: 8, caps: false });
  // The engine on the right of the back wheel, a silencer on the left, and the stand underneath.
  b.cut(one, [[1.02, 0.2], [1.06, 0.29], [1.33, 0.31], [1.4, 0.27], [1.41, 0.18], [1.36, 0.135], [1.12, 0.15]], 0.165, 0.09, 0xa9aeb2, { bevel: 0.018, r: 0.03 });
  turned(one, at([wb, r], 0.16), [1, 0, 0], [[0, 0.08], [0.018, 0.076], [0.024, 0.055], [0.018, 0.05], [0.018, 0]], alloy, { sides: 16 });
  for (let i = 0; i < 4; i++) pad(one, at([1.1 + i * 0.03, 0.2], 0.162), at([1.112 + i * 0.03, 0.272], 0.17), 0.002, 0x7e8488);
  turned(k.left, at([1.05, 0.2], 0.145), [0, 0.02, 1], [[0, 0], [0.02, 0.03], [0.05, 0.045], [0.4, 0.045], [0.43, 0.02], [0.46, 0.018], [0.46, 0]], 0x33363a, { sides: 12 });
  pad(one, at([0.95, 0.2], -0.12), at([1.12, 0.31], 0.12), 0.02, 0x2b2d30);
  pipe(trim, [at([0.98, 0.21], 0.1), at([1.12, 0.165], 0.13), at([1.2, 0.17], 0.13)], 0.012, 0x2b2d30, { sides: 6 });
  return k.finish({ color: 0, rim: 0.7, spokes: 0, wide: [0, 0, 0], hub: 0.2, cap: 0 }, { wheel: bikeWheel({ r, w: 0.105, deep: 0.078, rim: 0xb4b9bd, spokes: 'disc', hub: 0x8c9297 }) });
}

/** The two-seat touring snowmobile (docs/vehicle-references/winter/snowmobile.png). Measured from its middle. */
export function snowmobile(k: Shop): VehicleModel {
  const b = new BikeKit(k, 0),
    { skin, trim, one, paint, spec, back } = k;
  const dark = 0x2a2c30;
  // The hood: its painted top sweeps back over a black belly.
  const hood = [
    { z: -1.31, y0: 0.49, y1: 0.545, w: 0.06 }, { z: -1.2, y0: 0.42, y1: 0.63, w: 0.235 }, { z: -1.0, y0: 0.32, y1: 0.75, w: 0.36 }, { z: -0.8, y0: 0.24, y1: 0.85, w: 0.44 }, { z: -0.6, y0: 0.21, y1: 0.9, w: 0.465 },
    { z: -0.35, y0: 0.22, y1: 0.9, w: 0.455 }, { z: -0.12, y0: 0.25, y1: 0.82, w: 0.42 }, { z: 0.03, y0: 0.28, y1: 0.66, w: 0.36 },
  ].map((q) => ({ ...q, top: 2.6, bottom: 2.8, mid: 0.45 }));
  const h = b.form(new MeshData(), hood, paint, { every: 0.13, around: 12 });
  const cut = h.line([[-1.31, 0.505], [-1.12, 0.52], [-0.98, 0.545], [-0.78, 0.565], [-0.68, 0.44], [-0.42, 0.33], [0.03, 0.31]], 0.14);
  patch(skin, h, [...cut, [0.03, h.crown], [-1.31, h.crown]], [shade(paint, -0.05), shade(paint, 0.05)]);
  patch(trim, h, [[-1.31, 0], [0.03, 0], ...cut.slice().reverse()], dark);
  for (const [z, dir] of [[-1.31, -1], [0.03, 1]] as const) {
    const ring = h.ring(z);
    for (let i = 1; i + 1 < ring.length; i++) face(dir < 0 ? skin : trim, [ring[0], ring[i], ring[i + 1]], dir < 0 ? paint : dark, [0, 0, dir]);
  }
  // Slashes of black down its flank, a lighter crease over them, and a lamp each side.
  raise(trim, h, h.line([[-0.7, 0.545], [-0.46, 0.6], [-0.58, 0.43], [-0.66, 0.455]]), 0.006, dark, { bevel: 0.004 });
  raise(skin, h, h.line([[-0.62, 0.72], [-0.2, 0.745], [-0.05, 0.6], [-0.32, 0.42], [-0.4, 0.62]]), 0.014, shade(paint, 0.05), { bevel: 0.012 });
  const lens = h.line([[-1.16, 0.6], [-0.98, 0.628], [-0.8, 0.745], [-1.05, 0.69]], 0.06);
  k.lens(h, lens, [0x8d9fa8, 0xf1f6f8], black, 0.012);
  k.headlit(h, grown(lens, -0.008), 0.016);
  // The black cowl the screen stands in, and the smoked screen, wrapped round.
  b.form(trim, [{ z: -1.03, y0: 0.66, y1: 0.77, w: 0.12 }, { z: -0.85, y0: 0.7, y1: 0.89, w: 0.27 }, { z: -0.62, y0: 0.74, y1: 0.985, w: 0.27 }, { z: -0.45, y0: 0.74, y1: 0.975, w: 0.22 }, { z: -0.3, y0: 0.72, y1: 0.93, w: 0.15 }, { z: -0.1, y0: 0.7, y1: 0.84, w: 0.13 }], black, { every: 0.08 });
  b.sheet(one, [[-1.04, 0.765, 0.2], [-0.93, 0.89, 0.31], [-0.8, 1.02, 0.335], [-0.68, 1.15, 0.29], [-0.6, 1.24, 0.17]], { droop: 0.2, thick: 0.006, tint: { bottom: 0x1b3443, top: 0x3f6b7c }, across: 8 });
  pad(one, [-0.13, 0.93, -0.48], [0.13, 1.0, -0.42], 0.015, black);
  pad(one, [-0.1, 0.94, -0.424], [0.1, 0.985, -0.415], 0.003, 0x4d6975);
  // Handlebars on their riser.
  strut(one, [0, 0.86, -0.34], [0, 1.03, -0.21], [0.1, 0.07], [0.1, 0.12], black, 10);
  b.bars([[0, 1.035, -0.21], [0.12, 1.035, -0.21], [0.25, 1.035, -0.2], [0.42, 1.03, -0.175]], 0.13, 0.014);
  pad(one, [-0.07, 1.02, -0.25], [0.07, 1.075, -0.17], 0.02, black);
  // The side panels over the track, a crease of black along their foot, and the running boards.
  const rail = b.form(skin, [{ z: -0.2, y0: 0.3, y1: 0.6, w: 0.36 }, { z: 0.02, y0: 0.31, y1: 0.61, w: 0.4 }, { z: 0.55, y0: 0.4, y1: 0.645, w: 0.4 }, { z: 1.25, y0: 0.47, y1: 0.7, w: 0.37 }, { z: 1.48, y0: 0.49, y1: 0.71, w: 0.32 }, { z: back - 0.02, y0: 0.55, y1: 0.68, w: 0.24 }].map((q) => ({ ...q, top: 4, bottom: 4 })), [shade(paint, -0.05), shade(paint, 0.04)], { every: 0.22, around: 12 });
  patch(trim, rail, rail.line([[0.05, 0.42], [0.55, 0.5], [1.4, 0.56], [1.4, 0.572], [0.55, 0.516], [0.05, 0.44]], 0.15), shade(paint, -0.45), { off: 0.002, layer: 1 });
  pad(trim, [0.3, 0.285, -0.45], [0.55, 0.312, 1.15], 0.01, 0x54585e);
  const board = flat([0, 0.313, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0]);
  for (let i = 0; i < 14; i++) patch(trim, board, [[0.42, -0.36 + i * 0.105], [0.54, -0.36 + i * 0.105], [0.54, -0.32 + i * 0.105], [0.42, -0.32 + i * 0.105]], 0x33363a, { layer: 1 });
  // The tunnel the track runs up into.
  pad(one, [-0.27, 0.26, -0.3], [0.27, 0.5, 1.44], 0.02, 0x1d1e21);
  // The seat, stepped up for the passenger, a backrest, and the rail round it.
  b.form(trim, [{ z: -0.12, y0: 0.6, y1: 0.83, w: 0.12 }, { z: 0.06, y0: 0.58, y1: 0.775, w: 0.21 }, { z: 0.3, y0: 0.59, y1: 0.77, w: 0.24 }, { z: 0.54, y0: 0.6, y1: 0.785, w: 0.235 }, { z: 0.66, y0: 0.62, y1: 0.855, w: 0.225 }, { z: 0.8, y0: 0.63, y1: 0.86, w: 0.23 }, { z: 1.0, y0: 0.64, y1: 0.85, w: 0.22 }].map((q) => ({ ...q, top: 3.4, bottom: 3 })), 0x26282b, { every: 0.09 });
  b.form(trim, [{ z: 0.98, y0: 0.66, y1: 0.86, w: 0.17 }, { z: 1.06, y0: 0.66, y1: 0.98, w: 0.195 }, { z: 1.18, y0: 0.67, y1: 1.005, w: 0.195 }, { z: 1.28, y0: 0.68, y1: 0.985, w: 0.17 }, { z: 1.31, y0: 0.7, y1: 0.92, w: 0.12 }].map((q) => ({ ...q, top: 3.4, bottom: 3 })), 0x303236, { every: 0.05 });
  pipe(trim, [[0.36, 0.62, 0.9], [0.375, 0.79, 1.02], [0.36, 0.82, 1.1], [0.34, 0.845, 1.48], [0.28, 0.85, 1.53], [0, 0.85, 1.535]], 0.017, black, { sides: 8, caps: false });
  pipe(trim, [[0.31, 0.845, 1.51], [0.3, 0.68, 1.46]], 0.015, black, { sides: 7 });
  // The flap behind the track, with the taillight over it.
  b.sheet(one, [[1.44, 0.54, 0.25], [1.55, 0.44, 0.25], [1.585, 0.3, 0.25], [1.59, 0.17, 0.24]], { droop: 0, thick: 0.012, tint: black });
  const tail = flat([0, 0, back - 0.02], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
  pad(one, [-0.2, 0.485, back - 0.09], [0.2, 0.565, back - 0.018], 0.015, black);
  const red: P2[] = rounded([[-0.185, 0.5], [0.185, 0.5], [0.17, 0.55], [-0.17, 0.55]], 0.012);
  raise(one, tail, red, 0.014, [0xa5231d, 0xd8392f], { from: 0 });
  k.taillit(tail, rounded([[0, 0.504], [0.178, 0.504], [0.165, 0.546], [0, 0.546]], 0.006), 0.018);
  // The track: a ribbed rubber belt round its idlers, on two runners.
  const belt = rounded([[-0.14, 0.2], [0.02, 0.012], [1.26, 0.012], [1.53, 0.2], [1.5, 0.4], [-0.1, 0.4]], 0.09);
  const inner = grown(belt, -0.028),
    n = belt.length;
  for (let i = 0; i < n; i++) {
    const [p, q, s, t] = [belt[i], belt[(i + 1) % n], inner[(i + 1) % n], inner[i]];
    const out: Vec3 = [0, -(q[0] - p[0]), q[1] - p[1]],
      w = 0.25;
    const facing: Vec3 = (p[0] + q[0]) / 2 > 0.65 === out[2] > 0 || Math.abs(out[2]) < 1e-6 ? out : [-out[0], -out[1], -out[2]];
    face(trim, [[0, p[1], p[0]], [w, p[1], p[0]], [w, q[1], q[0]], [0, q[1], q[0]]], 0x1c1d20, facing);
    face(trim, [[0, t[1], t[0]], [w, t[1], t[0]], [w, s[1], s[0]], [0, s[1], s[0]]], 0x141517, [-facing[0], -facing[1], -facing[2]]);
    face(trim, [[w, p[1], p[0]], [w, q[1], q[0]], [w, s[1], s[0]], [w, t[1], t[0]]], 0x2b2d31, [1, 0, 0]);
    // Lugs across it, all along.
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]),
      count = Math.round(l / 0.085);
    const nl = Math.hypot(facing[1], facing[2]);
    for (let j = 0; j < count; j++) {
      const c = (j + 0.5) / count,
        [z, y] = [p[0] + (q[0] - p[0]) * c, p[1] + (q[1] - p[1]) * c];
      if (y > 0.36) continue;
      const [dz, dy] = [((q[0] - p[0]) / l) * 0.017, ((q[1] - p[1]) / l) * 0.017],
        [oz, oy] = [(facing[2] / nl) * 0.012, (facing[1] / nl) * 0.012];
      const corner = (x: number, s2: number, up: number): Vec3 => [x, y + dy * s2 + oy * up, z + dz * s2 + oz * up];
      face(trim, [corner(0, -1, 1), corner(w, -1, 1), corner(w, 1, 1), corner(0, 1, 1)], 0x34363b, facing);
      for (const s2 of [-1, 1]) face(trim, [corner(0, s2, 0), corner(w, s2, 0), corner(w, s2, 1), corner(0, s2, 1)], 0x232528, [0, dy * s2, dz * s2]);
      face(trim, [corner(w, -1, 0), corner(w, 1, 0), corner(w, 1, 1), corner(w, -1, 1)], 0x34363b, [1, 0, 0]);
    }
  }
  for (const [z, y, r] of [[0.06, 0.14, 0.095], [0.36, 0.13, 0.085], [0.66, 0.13, 0.085], [0.96, 0.13, 0.085], [1.24, 0.14, 0.095], [1.4, 0.26, 0.11]] as const)
    turned(trim, [0.17, y, z], [1, 0, 0], [[0, r], [0.05, r], [0.05, r * 0.72], [0.035, r * 0.6, 0x4a4d52], [0.045, 0, 0x4a4d52]], 0x2c2e32, { sides: 11 });
  pipe(trim, [[0.2, 0.26, 0.0], [0.2, 0.06, 0.2], [0.2, 0.05, 1.2]], 0.022, 0x484b50, { sides: 6 });
  // The skis: turned up at their tips into a loop, on spindles between A-arms, with coil-over shocks.
  const x = spec.track / 2;
  const ski = new MeshData();
  b.sheet(ski, [[-1.585, 0.215, 0.035], [-1.53, 0.12, 0.06], [-1.42, 0.05, 0.075], [-1.28, 0.022, 0.08], [-0.9, 0.018, 0.08], [-0.55, 0.018, 0.078], [-0.46, 0.045, 0.06]], { droop: -0.012, thick: 0.016, tint: black, across: 4 });
  trim.append(ski, ([a, y, z]) => [a + x, y, z]);
  pipe(trim, [[x - 0.03, 0.2, -1.575], [x - 0.035, 0.235, -1.5], [x - 0.03, 0.16, -1.3], [x - 0.02, 0.04, -1.16]], 0.011, black, { sides: 6 });
  pipe(trim, [[x + 0.03, 0.2, -1.575], [x + 0.035, 0.235, -1.5], [x + 0.03, 0.16, -1.3], [x + 0.02, 0.04, -1.16]], 0.011, black, { sides: 6 });
  pad(trim, [x - 0.032, 0.02, -1.0], [x + 0.032, 0.13, -0.84], 0.015, 0x3a3d42);
  strut(trim, [x, 0.1, -0.92], [x - 0.03, 0.34, -0.88], [0.055, 0.045], [0.05, 0.04], steel, 8);
  for (const [y0, y1] of [[0.15, 0.27], [0.31, 0.42]])
    for (const dz of [-0.17, 0.17]) pipe(trim, [[x - 0.02, y0, -0.91], [0.3, y1, -0.9 + dz]], 0.014, black, { sides: 6 });
  b.spring(trim, [x - 0.05, 0.17, -0.93], [0.32, 0.55, -0.86], 0.036, chrome, 4);
  // A flag on a whip off the back, to be seen over the drifts.
  pipe(one, [[0.24, 0.66, back - 0.2], [0.24, spec.height - 0.02, back - 0.25]], 0.007, black, { sides: 5 });
  const flag: Vec3[] = [[0.245, spec.height - 0.03, back - 0.25], [0.245, spec.height - 0.19, back - 0.245], [0.45, spec.height - 0.11, back - 0.24]];
  for (const s of [-1, 1]) face(one, flag, 0xff7a1a, [0, 0, s]);
  return k.finish({ color: 0, rim: 0.7, spokes: 0, wide: [0, 0, 0], hub: 0.2, cap: 0 });
}
