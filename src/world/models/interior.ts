// The view from the seat (specs/58-seat-view.md#interiors): what you see of a vehicle's inside
// from its seat, built only for the vehicle you're in, in first person. Traffic, parked cars and
// other players' vehicles never draw it. The style follows the RS Tron's cockpit: dark charcoal,
// accents in the body's paint, gauges and screens that glow.
//
// Two layers: a model's own cockpit (`VehicleModel.cockpit`: a car's dash and wheel, an airplane's
// panel and yoke, placed by the model that knows its shape) and what the seat adds by feeling
// round the cabin from the eye (`seatInterior`): door panels, a headliner, a floor, a mirror, and
// a dash or panel where the model has none.
import { MeshData, orientToward, turn, type Color, type Vec3 } from '../lowpoly';
import type { VehicleSpec } from '../../gameplay/vehicles';
import type { VehicleModel } from './types';
import { snowless } from './glass';

/** A cockpit's parts: `body` lit like the rest of the vehicle, `lit` glowing on its own (gauge faces, screens, a HUD). */
export interface Cockpit {
  body: MeshData;
  lit: MeshData;
  /** A contiguous span in body. Keep the panel and lit instruments rigid. */
  control?: { kind: 'wheel' | 'stick' | 'yoke'; first: number; end: number; pivot: Vec3; tilt: number };
}
export const newCockpit = (): Cockpit => ({ body: new MeshData(), lit: new MeshData() });

/** Colors: the dark base, the lighter faces, the headliner, the floor and the bright trim. */
export interface Palette {
  base: Color;
  face: Color;
  liner: Color;
  floor: Color;
  trim: Color;
}
export const charcoal: Palette = { base: 0x2a2b2e, face: 0x3e4145, liner: 0x6b6760, floor: 0x1f2022, trim: 0x9aa0a6 };
/** Military vehicles: olive drab. */
export const drab: Palette = { base: 0x3c4130, face: 0x535a3d, liner: 0x6c7056, floor: 0x2a2d21, trim: 0x8a8f76 };
const gaugeFace = 0xd8e6ee,
  needle = 0xff5a2e,
  screen = 0x2f86cc,
  screenBand = 0x8fd3f4,
  hudGreen = 0x63ff8e;

/** A flat disc of `sides` facing along `normal` (a unit axis), as a polygon. */
function disc(m: MeshData, c: Vec3, r: number, normal: Vec3, color: Color, sides = 12) {
  const helper: Vec3 = Math.abs(normal[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = norm(cross(normal, helper)),
    v = cross(normal, u);
  const points = Array.from({ length: sides }, (_, i): Vec3 => {
    const a = (2 * Math.PI * i) / sides;
    return [c[0] + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * r, c[1] + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * r, c[2] + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * r];
  });
  m.polygon(orientToward(points, [c[0] + normal[0], c[1] + normal[1], c[2] + normal[2]]), color);
}
/** A flat rectangle `w` wide and `h` tall, centered at `c`, facing +z. */
function plate(m: MeshData, c: Vec3, w: number, h: number, color: Color | Color[]) {
  const [x, y, z] = c;
  m.polygon(
    [
      [x - w / 2, y - h / 2, z],
      [x + w / 2, y - h / 2, z],
      [x + w / 2, y + h / 2, z],
      [x - w / 2, y + h / 2, z],
    ],
    color,
  );
}

/** A round gauge on a face toward +z at `at`: a bright bezel, a glowing face and a needle. */
export function dial(c: Cockpit, at: Vec3, r: number, p: Palette, reading = 0.3) {
  const [x, y, z] = at;
  c.body.cylinder([x, y, z - 0.012], [x, y, z], r + 0.01, r + 0.01, 12, p.trim);
  disc(c.lit, [x, y, z + 0.004], r, [0, 0, 1], gaugeFace);
  // The needle, from the middle out toward its reading (0 at lower left, 1 at lower right).
  const a = Math.PI * 1.25 - reading * Math.PI * 1.5;
  const tip: Vec3 = [x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8, z + 0.007];
  const side: Vec3 = [-Math.sin(a) * r * 0.08, Math.cos(a) * r * 0.08, 0];
  c.lit.polygon(
    orientToward(
      [
        [x + side[0], y + side[1], z + 0.007],
        [x - side[0], y - side[1], z + 0.007],
        tip,
      ],
      [x, y, z + 1],
    ),
    needle,
  );
}

/** A glowing screen `w` by `h` on a face toward +z at `at`, in a dark bezel. */
export function screenAt(c: Cockpit, at: Vec3, w: number, h: number, p: Palette) {
  const [x, y, z] = at;
  c.body.box(x, y, z - 0.008, w + 0.03, h + 0.03, 0.016, p.base);
  plate(c.lit, [x, y, z + 0.004], w, h, screen);
  // A brighter band across its top, as if a map or a menu showed.
  plate(c.lit, [x, y + h * 0.3, z + 0.006], w * 0.9, h * 0.2, screenBand);
}

/** A round steering wheel at `hub`, its top leaning `tilt` radians toward the windshield, on a column forward. */
export function steeringWheel(c: Cockpit, hub: Vec3, radius: number, tilt: number, p: Palette, accent: Color) {
  const wheel = new MeshData();
  const t = radius * 0.13;
  const rim: Vec3[] = Array.from({ length: 13 }, (_, i) => {
    const a = (Math.PI * 2 * i) / 12;
    return [Math.cos(a) * radius, Math.sin(a) * radius, 0];
  });
  for (let i = 0; i < 12; i++) wheel.cylinder(rim[i], rim[i + 1], t, t, 5, p.base);
  // Three spokes, a hub with a badge in the body's color, and the column into the dash.
  for (const a of [0, Math.PI, -Math.PI / 2]) wheel.cylinder([0, 0, 0.005], [Math.cos(a) * radius, Math.sin(a) * radius, 0.005], 0.014, 0.014, 4, p.face);
  wheel.cylinder([0, 0, -0.03], [0, 0, 0.03], radius * 0.3, radius * 0.3, 8, p.face);
  disc(wheel, [0, 0, 0.032], radius * 0.14, [0, 0, 1], accent, 8);
  const first = c.body.vertexCount;
  c.control = { kind: 'wheel', first, end: first + wheel.vertexCount, pivot: hub, tilt };
  wheel.cylinder([0, 0, -0.03], [0, -0.04, -0.24], 0.028, 0.028, 6, p.floor);
  c.body.append(wheel, ...turn('x', -tilt, hub));
}

/** A control stick from `base` up to `top`, with a grip. */
export function stick(c: Cockpit, base: Vec3, top: Vec3, p: Palette) {
  const first = c.body.vertexCount;
  c.body.cylinder(base, top, 0.018, 0.016, 6, p.base);
  c.body.cylinder(top, [top[0], top[1] + 0.09, top[2] - 0.01], 0.026, 0.024, 6, p.floor);
  c.body.box(top[0], top[1] + 0.1, top[2] - 0.01, 0.03, 0.02, 0.03, 0xc8402a);
  c.control = { kind: 'stick', first, end: c.body.vertexCount, pivot: base, tilt: 0 };
}

/** A yoke `half` wide at `at` on a column running forward to `z`. */
export function yoke(c: Cockpit, at: Vec3, z: number, half: number, p: Palette) {
  const [x, y, zz] = at;
  // Leave enough column inside the panel at full aft travel.
  const first = c.body.vertexCount;
  c.body.cylinder([x, y, z - 0.07], [x, y, zz], 0.022, 0.022, 6, p.trim);
  c.body.box(x, y, zz, half * 2, 0.04, 0.04, p.base);
  c.body.box(x, y, zz, 0.09, 0.085, 0.055, p.face);
  for (const s of [-1, 1]) {
    c.body.box(x + s * half, y + 0.05, zz, 0.04, 0.12, 0.04, p.base);
    c.body.box(x + s * half, y + 0.103, zz + 0.021, 0.02, 0.013, 0.006, s < 0 ? 0xc8402a : p.trim);
  }
  c.control = { kind: 'yoke', first, end: c.body.vertexCount, pivot: at, tilt: 0 };
}

/**
 * A dash across the cabin: a lighter face under a dark pad (its back edge overhanging as a brow
 * over the gauges), from `front` to `back` along z and `half` either side.
 */
export function dash(c: Cockpit, d: { top: number; bottom: number; front: number; back: number; half: number }, p: Palette) {
  const { top, bottom, front, back, half } = d;
  c.body.box(0, (bottom + top - 0.035) / 2, (front + back) / 2, half * 2, top - 0.035 - bottom, back - front, p.face);
  c.body.box(0, top - 0.0175, (front + back + 0.03) / 2, half * 2, 0.035, back + 0.03 - front, p.base);
}

/**
 * A car's dash, gauges, screen and steering wheel, where the model lays them out
 * (specs/58-seat-view.md#interiors): two dials behind the wheel, a screen in the middle.
 */
export function carDash(c: Cockpit, eye: Vec3, d: { top: number; bottom: number; front: number; back: number; half: number; wheelZ: number; wheelY: number }, p: Palette, accent: Color, wheel = { radius: 0.17, tilt: 0.5 }) {
  dash(c, d, p);
  // The gauges in a hooded pod on the dash behind the wheel, high enough to show over its rim but
  // under the eye line, 7° down at the pod's far end, in a low car shorter.
  const pod = d.back - 0.02;
  const room = Math.max(0.05, Math.min(0.12, eye[1] - d.top - (eye[2] - pod + 0.2) * Math.tan((7 * Math.PI) / 180)));
  const r = Math.min(0.04, (room - 0.03) / 2);
  c.body.box(eye[0], d.top + (room - 0.02) / 2, pod - 0.07, 0.3, room - 0.02, 0.14, p.face);
  c.body.box(eye[0], d.top + room - 0.011, pod - 0.055, 0.34, 0.022, 0.17, p.base);
  for (const dx of [-0.075, 0.075]) dial(c, [eye[0] + dx, d.top + (room - 0.02) / 2, pod + 0.002], r, p, dx < 0 ? 0.35 : 0.55);
  // A screen standing on the dash in the middle, or toward the middle from a driver who sits there.
  const sx = Math.abs(eye[0]) > 0.2 ? 0 : eye[0] + 0.42;
  if (Math.abs(sx) + 0.12 < d.half) {
    const h = Math.min(0.12, room - 0.03);
    c.body.box(sx, d.top + 0.01, pod - 0.08, 0.08, 0.02, 0.08, p.base);
    screenAt(c, [sx, d.top + 0.02 + h / 2, pod - 0.05], h * 1.8, h, p);
  }
  // Its rim no more than 2 cm over the dash top: nearer than the gauges, it shows below them.
  const hubY = Math.min(d.wheelY, d.top + 0.02 - wheel.radius * (Math.cos(wheel.tilt) + 0.13));
  steeringWheel(c, [eye[0], hubY, d.wheelZ], wheel.radius, wheel.tilt, p, accent);
}

/** An airplane's panel: a dark glareshield over a lighter face with a row of round gauges in front of the pilot. */
export function planePanel(c: Cockpit, eye: Vec3, z: number, top: number, half: number, p: Palette) {
  // The face, 0.18 deep under the glareshield's lip, which overhangs it toward the pilot.
  c.body.box(0, top - 0.11, z, half * 2, 0.18, 0.12, p.face);
  c.body.box(0, top - 0.01, z - 0.01, half * 2 + 0.04, 0.03, 0.18, p.base);
  const cx = Math.max(-half + 0.19, Math.min(half - 0.19, eye[0]));
  const dx = Math.min(0.075, (half * 2 - 0.08) / 5);
  [-2, -1, 0, 1, 2].forEach((k) => dial(c, [cx + k * dx, top - 0.09, z + 0.062], Math.min(0.03, dx * 0.4), p, 0.2 + 0.15 * (k + 2)));
}

/** A head-up display: a glowing green frame and sight on the glareshield, ahead of the pilot. */
export function hud(c: Cockpit, at: Vec3, w: number, h: number) {
  const [x, y, z] = at;
  const t = 0.006;
  for (const [cx, cy, bw, bh] of [
    [x, y + h / 2, w, t],
    [x, y - h / 2, w, t],
    [x - w / 2, y, t, h],
    [x + w / 2, y, t, h],
    [x, y, w * 0.3, t],
    [x, y, t, h * 0.3],
  ])
    plate(c.lit, [cx, cy, z], bw, bh, hudGreen);
}

// Feeling round the cabin from the eye.

type Tri = [Vec3, Vec3, Vec3];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** The body's triangles, each with whether it's glass, for the probes. */
function triangles(body: MeshData) {
  const p = body.positions,
    out: { t: Tri; glass: boolean }[] = [];
  for (let i = 0; i < p.length; i += 9)
    out.push({
      t: [
        [p[i], p[i + 1], p[i + 2]],
        [p[i + 3], p[i + 4], p[i + 5]],
        [p[i + 6], p[i + 7], p[i + 8]],
      ],
      glass: snowless(body.colors[(i / 3) * 4 + 3]),
    });
  return out;
}

/** The nearest face (either side) along a ray from `o` in direction `d`, within `far`: its distance and whether it's glass. */
function probe(tris: ReturnType<typeof triangles>, o: Vec3, d: Vec3, far: number) {
  let best = far,
    glass = false,
    hit = false;
  for (const { t, glass: g } of tris) {
    const e1 = sub(t[1], t[0]),
      e2 = sub(t[2], t[0]);
    const p = cross(d, e2);
    const det = dot(e1, p);
    if (Math.abs(det) < 1e-12) continue;
    const s = sub(o, t[0]);
    const u = dot(s, p) / det;
    if (u < 0 || u > 1) continue;
    const q = cross(s, e1);
    const v = dot(d, q) / det;
    if (v < 0 || u + v > 1) continue;
    const k = dot(e2, q) / det;
    if (k > 1e-4 && k < best) {
      best = k;
      glass = g;
      hit = true;
    }
  }
  return hit ? { distance: best, glass } : null;
}

/** What kind of inside a vehicle shows from its seat: a closed cabin, an aircraft's cockpit, or none. */
export function insideKind(spec: VehicleSpec): 'cabin' | 'cockpit' | null {
  if (spec.kind === 'car') {
    if (spec.bike || spec.formula || spec.open || spec.turret?.hatch || spec.style === 'rstron') return null;
    return 'cabin';
  }
  if (spec.kind === 'plane') return spec.feet || spec.gyro || spec.style === 'sleigh' ? null : 'cockpit';
  return null;
}

/** Olive drab inside the military's vehicles, charcoal elsewhere. */
export function paletteFor(spec: VehicleSpec): Palette {
  return spec.kind === 'car' && spec.turret && spec.turret.weapon !== 'water' ? drab : spec.kind === 'plane' && (spec.style === 'apache' || spec.style === 'f16') ? drab : charcoal;
}

/**
 * Everything drawn inside a vehicle from its seat (specs/58-seat-view.md#interiors): its model's
 * own cockpit, and what feeling round the cabin from the eye adds. Null for what has no inside
 * to show (bikes, open cars, boats, the tank's hatch).
 */
export function seatInterior(spec: VehicleSpec, model: VehicleModel): Cockpit | null {
  const kind = insideKind(spec);
  if (!kind) return null;
  const c = newCockpit();
  if (model.cockpit) {
    c.control = model.cockpit.control;
    c.body.append(model.cockpit.body);
    c.lit.append(model.cockpit.lit);
  }
  const p = paletteFor(spec);
  const tris = triangles(model.body);
  const eye = spec.eye as Vec3;
  const [ex, ey, ez] = eye;
  const ahead = (y: number, x = ex) => probe(tris, [x, y, ez], [0, 0, -1], 2.5)?.distance ?? null;
  const wall = (y: number, z: number, side: number) => probe(tris, [0, y, z], [side, 0, 0], 3)?.distance ?? null;

  if (kind === 'cockpit') {
    if (!model.cockpit) {
      // No panel of its own (the Apache): one under the nose line, and a cyclic stick.
      const top = ey - 0.24;
      const front = ahead(top - 0.05);
      const z = front === null ? ez - 0.6 : Math.max(ez - front + 0.08, ez - 0.75);
      const half = Math.max(0.2, Math.min(wall(top, z, -1) ?? 0.4, wall(top, z, 1) ?? 0.4) - 0.04);
      planePanel(c, eye, z, top, half, p);
      stick(c, [ex, ey - 0.95, ez - 0.25], [ex, ey - 0.55, ez - 0.3], p);
    }
    if (spec.kind === 'plane' && spec.style === 'f16') hud(c, [ex, ey - 0.1, ez - 0.55], 0.13, 0.1);
    return c;
  }

  // A closed cabin: one with a roof over the seat, unless the model fits its own dash (an open-topped tractor has none).
  if (spec.kind !== 'car') return c;
  if (!model.cockpit && !probe(tris, eye, [0, 1, 0], 0.8)) return null;
  const accent = spec.paint;
  const big = spec.style === 'bus' || spec.style === 'schoolBus' || spec.style === 'fireEngine';
  const top = ey - 0.26;
  if (!model.cockpit) {
    const front = ahead(top - 0.02);
    const dashFront = front === null ? ez - 1.0 : ez - front + 0.01;
    const back = Math.max(ez - 0.62, dashFront + 0.12);
    const half = Math.max(0.3, Math.min(wall(top, back, -1) ?? spec.width / 2, wall(top, back, 1) ?? spec.width / 2) - 0.03);
    carDash(c, eye, { top, bottom: top - 0.22, front: dashFront, back, half, wheelZ: Math.max(ez - 0.46, back + 0.14), wheelY: ey - (big ? 0.42 : 0.36) }, p, accent, big ? { radius: 0.23, tilt: 1.0 } : undefined);
  }
  // Door panels each side, up to the dash's height, in the body's paint at the top.
  const zFront = ez - 0.9,
    zBack = ez + 0.6;
  for (const side of [-1, 1]) {
    const reach = wall(top, ez, side);
    if (reach === null) continue;
    const x = side * (reach - 0.012);
    const floor = ey - 0.95;
    const card = (y0: number, y1: number, color: Color) =>
      c.body.polygon(
        orientToward(
          [
            [x, y0, zFront],
            [x, y0, zBack],
            [x, y1, zBack],
            [x, y1, zFront],
          ],
          [0, (y0 + y1) / 2, ez],
        ),
        color,
      );
    card(floor, top - 0.12, p.base);
    card(top - 0.12, top + 0.02, accent);
    // An armrest along it.
    c.body.box(x - side * 0.04, top - 0.2, ez + 0.05, 0.08, 0.05, 0.4, p.face);
  }
  // A headliner under the roof, where it's solid, from just behind the windshield back.
  const up = probe(tris, eye, [0, 1, 0], 0.8);
  if (up && !up.glass) {
    const roof = ey + up.distance;
    let z0 = ez,
      z1 = ez;
    const solid = (z: number) => {
      const h = probe(tris, [ex, ey, z], [0, 1, 0], 0.8);
      return h !== null && !h.glass && Math.abs(ey + h.distance - roof) < 0.12;
    };
    while (z0 - ez > -1.5 && solid(z0 - 0.1)) z0 -= 0.1;
    while (z1 - ez < spec.length && solid(z1 + 0.1)) z1 += 0.1;
    const y = roof - 0.02;
    const half = Math.max(0.3, Math.min(wall(y - 0.05, ez, -1) ?? spec.width / 2, wall(y - 0.05, ez, 1) ?? spec.width / 2) - 0.02);
    c.body.polygon(
      orientToward(
        [
          [-half, y, z0],
          [half, y, z0],
          [half, y, z1],
          [-half, y, z1],
        ],
        [0, y - 1, (z0 + z1) / 2],
      ),
      p.liner,
    );
    // The rear-view mirror, hanging at the top of the windshield in the middle.
    const my = y - 0.08;
    const mz = ahead(my, 0);
    if (mz !== null && mz < 1.5) {
      const z = ez - mz + 0.1;
      c.body.box(0, my, z, 0.22, 0.065, 0.025, p.base);
      c.body.cylinder([0, my + 0.03, z - 0.005], [0, y, z - 0.03], 0.008, 0.008, 4, p.base);
      plate(c.lit, [0, my, z + 0.014], 0.2, 0.05, 0x9fb4c2);
    }
  }
  // A floor, if nothing solid lies under the seat.
  const down = probe(tris, eye, [0, -1, 0], 1.4);
  if (!down || down.glass) {
    const y = ey - 1.05;
    const half = Math.max(0.3, Math.min(wall(top, ez, -1) ?? spec.width / 2, wall(top, ez, 1) ?? spec.width / 2) - 0.02);
    c.body.polygon(
      orientToward(
        [
          [-half, y, zFront],
          [half, y, zFront],
          [half, y, zBack + 0.6],
          [-half, y, zBack + 0.6],
        ],
        [0, y + 1, ez],
      ),
      p.floor,
    );
  }
  // The seat beside the driver's, in a car or a cab with one.
  if (spec.seats >= 2 && Math.abs(ex) > 0.2 && !big) {
    const x = -ex,
      y = ey - 0.78;
    c.body.box(x, y, ez + 0.05, 0.46, 0.1, 0.5, p.base);
    c.body.box(x, y + 0.32, ez + 0.3, 0.46, 0.56, 0.1, p.base);
    c.body.box(x, y + 0.66, ez + 0.32, 0.26, 0.14, 0.09, p.face);
    c.body.box(x, y + 0.32, ez + 0.247, 0.12, 0.5, 0.008, accent);
  }
  return c;
}
