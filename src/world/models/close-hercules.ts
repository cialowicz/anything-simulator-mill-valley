// The detailed C-130s, Spooky and the tanker (specs/50-vehicle-silhouettes.md#other-vehicles-up-close):
// a round radome and a framed flight deck, the belly swept up round the ramp's opening, engines
// with their own intakes, and the hold inside, open to drive into.
import type { PlaneSpec } from '../../gameplay/vehicles';
import { MeshData, shade, type Color } from '../lowpoly';
import { Airframe, blades, endCap, finRib, finSkin, hull, mouth, pod, ribbon, rings, shell, shrunk, spinner, strut, tip, tire, wall, wingRib, wingSkin, type WingPlan } from './close-air';
import { disc, glaze, lerp, pipe, raise, seam, signText, turned, type P2 } from './close-skin';
import { rounded } from './close-kit';
import { surface, type Panel } from './flight-surfaces';
import type { VehicleModel } from './types';

export function closeHercules(spec: PlaneSpec, plain: VehicleModel, panels?: Panel[]): VehicleModel {
  const f = new Airframe();
  const { paint, trim: dark } = spec,
    hold = spec.hold!,
    calfire = spec.livery === 'calfire',
    line = shade(paint, -0.2),
    radome = calfire ? 0x2c3034 : 0x3b4248,
    frame = calfire ? 0x3a4046 : shade(paint, -0.25),
    bounds = { y0: 0.5, y1: spec.height };
  const nose = -spec.length / 2,
    tail = spec.length / 2,
    lip = hold.back + 3.42;
  const h = hull(
    [
      { z: nose - 0.12, y0: 2.4, y1: 2.72, w: 0.16, top: 2, bottom: 2 },
      { z: nose + 0.02, y0: 2.08, y1: 3.04, w: 0.47, top: 2, bottom: 2 },
      { z: nose + 0.35, y0: 1.78, y1: 3.33, w: 0.76, top: 2, bottom: 2 },
      { z: nose + 1.15, y0: 1.5, y1: 3.58, w: 1.01, top: 2, bottom: 2, crease: true },
      { z: nose + 1.7, y0: 1.26, y1: 4.06, w: 1.4, top: 2.3, bottom: 2.3, crease: true },
      { z: nose + 2.8, y0: 0.94, y1: 5.1, w: 1.9, top: 2.5, bottom: 2.6, crease: true },
      { z: nose + 4.6, y0: 0.73, y1: 5.28, w: 2.13, top: 2.5, bottom: 3 },
      { z: hold.front, y0: 0.7, y1: 5.3, w: 2.15, top: 2.6, bottom: 3.4 },
      { z: hold.back - 0.02, y0: 0.7, y1: 5.3, w: 2.15, top: 2.6, bottom: 5, crease: true },
      { z: lip, y0: 3.52, y1: 5.5, w: 1.76, top: 2.4, bottom: 6, crease: true },
      { z: tail - 1.9, y0: 4.4, y1: 5.75, w: 0.95, top: 2.2, bottom: 2.4 },
      { z: tail - 0.2, y0: 4.9, y1: 5.85, w: 0.36, top: 2, bottom: 2 },
      { z: tail + 0.1, y0: 5.2, y1: 5.55, w: 0.12, top: 2, bottom: 2 },
    ],
    { around: 18, every: 1.5 },
  );
  // The flight deck: the front panes either side of a post, then round the side, and the low ones.
  const n = (z: number) => nose + z;
  const holes: P2[][] = [
    [h.over(n(1.77), 0.035), h.over(n(1.77), 0.58), h.over(n(2.72), 0.62), h.over(n(2.72), 0.035)],
    [h.over(n(1.77), 0.68), h.on(n(1.88), 3.86), h.on(n(2.6), 4.62), h.over(n(2.72), 0.72)],
    [h.on(n(2.0), 3.88), h.on(n(2.66), 3.94), h.on(n(2.76), 4.7)],
    [h.on(n(2.78), 3.94), h.on(n(3.5), 3.94), h.on(n(3.5), 4.84), h.on(n(2.92), 4.84)],
    [h.on(n(1.95), 2.95), h.on(n(2.42), 2.95), h.on(n(2.42), 3.5), h.on(n(2.05), 3.5)],
  ].map((p) => rounded(p, 0.05));
  const door: P2[] = [
    [hold.back + 0.03, 0],
    [lip, 0],
    ...[1, 0.75, 0.5, 0.25, 0].map((t) => h.over(lerp(hold.back + 0.03, lip, t), 1.6, true)),
  ];
  const ports = [-8.6, -5.4, -4.3, 3.9, 5.3].map((z) => h.on(z, 3.25)).map(([z, v]) => disc(z, v, 0.17, 12));
  const join = n(1.15);
  shell(f.skin, h, radome, [], h.us[0], join);
  shell(f.skin, h, paint, [...holes, door, ...ports], join);
  endCap(f.skin, h, h.us[0], -1, radome);
  endCap(f.skin, h, tail + 0.1, 1, paint);
  for (const g of holes) glaze(f.trim, h, g, { frame: 0.045, high: 0.008, color: frame });
  for (const g of ports) glaze(f.trim, h, g, { frame: 0.04, high: 0.01, color: frame });
  // The posts between the panes, seen from the seat.
  pipe(f.one, [h.at(n(1.71), h.crown, -0.02), h.at(n(2.79), h.crown, -0.02)], 0.03, frame, { sides: 6 });
  for (const [a, b] of [[h.over(n(1.77), 0.63), h.over(n(2.72), 0.67)], [h.on(n(1.94), 3.87), h.on(n(2.68), 4.68)], [h.on(n(2.72), 3.94), h.on(n(2.84), 4.78)]]) pipe(f.trim, [0, 0.5, 1].map((t) => h.at(lerp(a[0], b[0], t), lerp(a[1], b[1], t), -0.03)), 0.028, frame, { sides: 6 });

  // And the rails they stand between, over the panes and under them.
  for (const rail of [
    [h.over(n(1.71), 0), h.over(n(1.71), 0.63), h.on(n(1.92), 3.84), h.on(n(2.7), 3.9), h.on(n(3.54), 3.9)],
    [h.over(n(2.79), 0), h.over(n(2.79), 0.7), h.on(n(2.84), 4.8), h.on(n(3.54), 4.9)],
  ]) pipe(f.trim, rail.map(([z, v]) => h.at(z, v, -0.03)), 0.028, frame, { sides: 6 });

  // The stripe and lettering of the tanker.
  if (calfire) {
    ribbon(f.trim, h, [[n(1.2), 2.42, 2.56], [n(3.2), 2.25, 3.35], [n(4.6), 2.2, 3.72], [hold.back, 2.2, 3.72], [lip, 4.2, 4.72], [tail - 0.6, 5.2, 5.5]], dark, { off: 0.006, step: 0.95 });
    for (const [m, run] of [[f.one, -1], [f.left, 1]] as const) signText(m, h, 'CAL FIRE', run, hold.front - 2.5, h.on(hold.front - 2.5, 2.96)[1] - 0.45, 0.13, 0xffffff, 0.012);
  }
  // Doors, panel lines and the wipers.
  for (const [z0, z1] of [[-9.0, -8.15], [4.85, 5.75]]) {
    seam(f.trim, h, h.line([[z0, 1.35], [z1, 1.35], [z1, 3.6], [z0, 3.6]], 0.8), 0.03, line, { closed: true, off: 0.012, layer: 3 });
    raise(f.trim, h, rounded([h.on(z1 - 0.2, 2.35), h.on(z1 - 0.08, 2.35), h.on(z1 - 0.08, 2.42), h.on(z1 - 0.2, 2.42)], 0.02), 0.04, 0x9aa0a4);
  }
  rings(f.trim, h, [join, n(4.7), hold.front, -3.6, 1.6, 4.1, 10.6, 12.4], line, 0.022);
  seam(f.trim, h, h.line([[n(4.7), 4.35], [hold.back, 4.35]], 3), 0.018, line);
  for (const x of [0.3, 0.85]) seam(f.trim, h, [h.over(n(1.79), x), h.over(n(2.2), x - 0.16)], 0.018, 0x1b1e20, { off: 0.02, layer: 3 });

  // The hold, open at the back, and the tail's inside over the ramp.
  const w = hold.width / 2,
    fl = hold.floor,
    roof = 4.55,
    [z0, z1] = [hold.front, hold.back];
  const m = f.one;
  wall(m, [[-w, fl, z0], [w, fl, z0], [w, fl, z1 + 0.05], [-w, fl, z1 + 0.05]], [0, 1, 0], 0x4a4f53);
  wall(m, [[-w, roof, z0], [w, roof, z0], [w, roof, lip], [-w, roof, lip]], [0, -1, 0], 0x5d6469);
  wall(m, [[-w, fl, z0], [w, fl, z0], [w, roof, z0], [-w, roof, z0]], [0, 0, 1], 0x50575c);
  wall(m, [[-w, 3.7, lip], [w, 3.7, lip], [w, roof, lip], [-w, roof, lip]], [0, 0, -1], 0x50575c);
  for (const s of [-1, 1]) {
    wall(m, [[s * w, fl, z0], [s * w, roof, z0], [s * w, roof, z1], [s * w, fl, z1]], [-s, 0, 0], 0x6c7378);
    wall(m, [[s * w, fl, z1], [s * w, roof, z1], [s * w, roof, lip], [s * w, 3.62, lip]], [-s, 0, 0], 0x646b70);
    // The sill between the skin and the hold's wall, along the opening.
    wall(m, [[s * 1.62, 0.86, z1], [s * w, fl, z1], [s * w, 3.62, lip], [s * 1.62, 3.56, lip]], [s * 0.3, -0.8, 0.5], shade(paint, -0.2));
    for (let i = 0; i < 9; i++) m.box(s * (w - 0.03), (fl + roof) / 2, z0 + 0.65 + i * 1.45, 0.06, roof - fl, 0.1, 0x7b8287);
    m.box(s * (w - 0.3), fl + 0.03, (z0 + z1) / 2, 0.08, 0.06, z1 - z0, 0x8a9094);
    m.box(s * (w - 0.12), roof - 0.06, (z0 + z1) / 2, 0.14, 0.05, z1 - z0 - 1, 0xf3f1dc);
  }

  // The wing over its fairing, tapering a little, with lines along its spars.
  const half = spec.wingspan / 2;
  const plan: WingPlan = (x) => {
    const t = Math.abs(x) / half;
    return { le: -3.2 + 0.9 * t, te: 1.1 - 0.6 * t, y: spec.wingHeight + 0.15 * t, t: 0.55 - 0.25 * t };
  };
  const at = (x: number) => {
    const q = plan(x);
    return wingRib(x, q.le, q.te, q.y, q.t);
  };
  const end = half - 0.45;
  surface(f.foils, panels, 'aileron', 11.05, [-end, -2, 2, end].map(at), (_, j) => (j >= 7 ? { bottom: paint, top: shade(paint, 0.08) } : paint), bounds);
  for (const s of [-1, 1]) tip(f.foils, (k) => shrunk(at(s * lerp(end, half, k)), Math.sqrt(1 - (k * 0.94) ** 2), 0.45), paint, bounds);
  pod(f.one, [{ z: -4.6, y0: 4.9, y1: 5.32, w: 0.7 }, { z: -3.4, y0: 4.8, y1: 5.82, w: 1.75 }, { z: -1.6, y0: 4.8, y1: 5.99, w: 1.95 }, { z: 0.6, y0: 4.8, y1: 5.8, w: 1.8 }, { z: 2.6, y0: 4.8, y1: 5.34, w: 0.8 }], 0, paint, { around: 10, every: 1.2 });
  const top = wingSkin(plan, 1, [2.2]);
  for (const s of [0.14, 0.66]) seam(f.trim, top, [[2.2, s], [end, s]], 0.02, line, { off: 0.006 });
  for (const x of [4.2, 6.6, 8.1, 9.6, 12, 14.5, 17]) for (const [a, b] of [[0.05, 0.14], [0.14, 0.3], [0.3, 0.5], [0.5, 0.66]]) seam(f.trim, top, [[x, a], [x, b]], 0.02, line, { off: 0.006 });

  // The engines: a round cowl with a deep intake under its chin and its exhaust under the wing.
  for (const [hx, hy, hz] of spec.propellers!.filter((p) => p[0] > 0)) {
    const e = (z: number, y: number, rx: number, ry: number) => ({ z: hz + z, y0: hy + y - ry, y1: hy + y + ry, w: rx, top: 2.2, bottom: 2.2 });
    pod(f.trim, [e(0.22, 0, 0.45, 0.47), e(0.42, -0.03, 0.57, 0.6), e(1.65, -0.04, 0.62, 0.69), e(3.12, 0, 0.58, 0.6), e(5.2, 0.07, 0.3, 0.34)], hx, paint, { around: 9, every: 1.1, more: (q, g) => rings(q, g, [hz + 0.62, hz + 1.9], line, 0.018) });
    const chin = pod(f.trim, [e(0.24, -0.62, 0.35, 0.2), e(0.5, -0.62, 0.4, 0.25), e(1.6, -0.52, 0.38, 0.25), e(2.7, -0.4, 0.22, 0.14)], hx, paint, { around: 6, every: 1.2, caps: null });
    mouth(f.trim, chin, hx, hz + 0.24, -1, { lip: 0.045, deep: 0.3, color: paint });
    turned(f.trim, [hx, hy - 0.28, hz + 4.2], [0, -0.18, 1], [[0, 0.24], [0.75, 0.22], [0.77, 0.2], [0.72, 0.18, 0x17191b], [0.4, 0, 0x0d0e10]], 0x55504a, { sides: 12 });
  }
  // A fuel tank under each wing between the engines.
  pod(f.trim, [{ z: -4.6, y0: 4.66, y1: 4.78, w: 0.06 }, { z: -4.1, y0: 4.4, y1: 5.02, w: 0.31 }, { z: -3, y0: 4.27, y1: 5.13, w: 0.43 }, { z: -0.6, y0: 4.27, y1: 5.13, w: 0.43 }, { z: 1.4, y0: 4.66, y1: 4.8, w: 0.07 }], 8.1, calfire ? dark : paint, { around: 7, every: 1.2 });
  strut(f.trim, [8.1, 5.0, -1.9], [8.1, 5.6, -1.7], [2.2, 2.4], [0.12, 0.12], paint, 6);

  // Tailplane, fin, its fillet, and the tanker's number.
  const stab = (x: number) => {
    const t = Math.abs(x) / 8;
    return wingRib(x, tail - 4.4 + 1.2 * t, tail - 0.6 - 0.2 * t, 5.35, 0.3 - 0.12 * t);
  };
  surface(f.foils, panels, 'elevator', 0.88, [-7.75, 0, 7.75].map(stab), paint, bounds);
  for (const s of [-1, 1]) tip(f.foils, (k) => shrunk(stab(s * lerp(7.75, 8, k)), Math.sqrt(1 - (k * 0.93) ** 2), 0.5), paint, bounds);
  const finAt = (y: number) => {
    const t = (y - 5.5) / (spec.height - 5.5);
    return { le: tail - 6.4 + 3.1 * t, te: tail - 0.4 - 0.65 * t, t: 0.4 - 0.18 * t };
  };
  const fin = (y: number) => {
    const q = finAt(y);
    return finRib(y, q.le, q.te, q.t);
  };
  const cap = spec.height - 0.3,
    red = calfire ? dark : paint;
  surface(f.foils, panels, 'rudder', 5.5, [5.5, 8.5, cap].map(fin), red, bounds);
  tip(f.foils, (k) => shrunk(fin(lerp(cap, spec.height, k)), Math.sqrt(1 - (k * 0.93) ** 2), 0.6), red, bounds);
  f.foils.tube([finRib(5.3, tail - 9.4, tail - 3, 0.42), finRib(6.9, tail - 5.72, tail - 3, 0.35)], red, bounds);
  const side = finSkin(finAt);
  for (const y of [7.2, 9.6]) seam(f.trim, side, [[finAt(y).le + 0.1, y], [lerp(finAt(y).le, finAt(y).te, 0.7), y]], 0.02, shade(red, -0.2), { off: 0.006 });
  if (calfire) for (const [q, run] of [[f.one, -1], [f.left, 1]] as const) signText(q, side, '122', run, tail - 3.04, 8.3, 0.17, 0xffffff, 0.012);

  // Sponsons over the main wheels, antennas, and what Spooky carries down its left side.
  const [ng, , mg] = spec.gear,
    r = spec.wheelRadius,
    sz = mg[2] + 0.2;
  const s = (z: number, y: number, rx: number, ry: number) => ({ z: sz + z, y0: y - ry, y1: y + ry, w: rx, top: 2.6, bottom: 3 });
  pod(f.trim, [s(-3.25, 1.36, 0.07, 0.13), s(-2.52, 1.4, 0.44, 0.6), s(-1.46, 1.4, 0.58, 0.77), s(1.55, 1.4, 0.58, 0.77), s(2.7, 1.43, 0.43, 0.59), s(3.25, 1.47, 0.07, 0.17)], 2.19, paint, {
    around: 10,
    every: 0.9,
    more: (q, g) => {
      seam(q, g, g.line([[sz - 1.3, 0.8], [sz - 1.3, 1.45], [sz + 1.3, 1.45], [sz + 1.3, 0.8]], 1), 0.02, line);
      rings(q, g, [sz - 2.1, sz + 2.1], line, 0.018);
    },
  });
  for (const z of [-9.5, -7.2]) strut(f.one, [0, 5.25, z], [0, 5.66, z + 0.12], [0.42, 0.2], [0.05, 0.03], paint, 6);
  pipe(f.one, [[0, 5.3, -10.2], [0, 5.62, -10.1], [0, 8.6, tail - 4.7]], 0.012, 0x3a3f43, { sides: 4, caps: false });
  if (spec.gun) {
    // A sensor ball low on each cheek, and two cannon ports ahead of the wheels.
    turned(f.trim, [1.5, 1.55, n(5.1)], [0.93, -0.36, 0], [[0, 0.5], [0.3, 0.56], [0.55, 0.53], [0.76, 0.41], [0.88, 0.24], [0.92, 0]], 0x8b9094, { sides: 18, soft: true });
    for (const [z, len, thick] of [[-4.9, 1.1, 0.05], [0.4, 1.5, 0.07]] as const) {
      const from = h.at(z, h.on(z, 2.35)[1]);
      turned(f.one, [-from[0] + 0.12, 2.35, z], [-1, 0, 0], [[0, 0.42], [0.2, 0.36], [0.22, 0]], 0x33383c, { sides: 14 });
      turned(f.one, [-from[0] + 0.1, 2.35, z], [-1, -0.12, 0], [[0, thick * 2], [0.5, thick * 2], [0.55, thick], [len, thick], [len, thick * 1.5], [len + 0.16, thick * 1.5], [len + 0.16, thick * 0.6, 0x0d0e10], [len + 0.05, 0, 0x0d0e10]], 0x3e4246, { sides: 12 });
    }
  }

  // Twin wheels on each leg.
  const wheel = new MeshData();
  for (const x of [-0.13, 0.13]) wheel.append(tire(r, 0.2, 0xaeb3b4, { sides: 20 }), ([px, y, z]) => [px + x, y, z]);
  void ng;
  const steel = 0xc6cbcd;
  const front = new MeshData();
  pipe(front, [[0, 0.05, 0], [0, -0.5, 0]], 0.13, steel as Color, { sides: 12 });
  pipe(front, [[0, -0.5, 0], [0, r - 1.6, 0]], 0.075, 0xe2e5e6, { sides: 10 });
  pipe(front, [[0, -0.45, 0.08], [0, -0.75, 0.3], [0, r - 1.56, 0.04]], 0.035, 0x8b9194, { sides: 6 });
  const main = (q: number) => {
    const leg = new MeshData(),
      down = r - 1.5;
    pipe(leg, [[q * 0.02, 0.05, 0], [q * 0.02, -0.12, 0.7], [q * 0.02, down + 0.05, 1.1]], 0.085, steel, { sides: 10 });
    pipe(leg, [[-0.24, down, 1.1], [0.24, down, 1.1]], 0.06, 0x8b9194, { sides: 8 });
    return leg;
  };
  const gear = plain.gear!.map((g, i) => ({ ...g, mesh: [front, main(-1), main(1)][i] }));

  const old = plain.propellers!,
    { sweep } = old;
  const mesh = blades({ r: sweep.radius, count: sweep.count, chord: 0.46, thick: 0.13, color: sweep.color, tip: sweep.tip, twist: [0.9, 0.35] }),
    bladeVertices = mesh.vertexCount;
  spinner(mesh, 0.43, 0.75, dark, 0.22);
  return { ...plain, body: f.body(), wheel, gear, propellers: { ...old, mesh, sweep: { ...sweep, bladeVertices } } };
}
