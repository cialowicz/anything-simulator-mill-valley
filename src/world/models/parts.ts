// Garage parts bolted onto a car: twin machine guns or a rocket pod on a roof mount, a steel
// ram plate across the front bumper, and riveted armor panels along the doors.
import { MeshData, type Vec3 } from '../lowpoly';
import type { CarSpec } from '../../gameplay/vehicles';
import { mountAt, type Loadout } from '../../gameplay/garage';

const gunmetal = 0x2a2b2d;
const steel = 0x3b3f44;
const plate = 0x55595e;
const rivet = 0x8a8f94;

/** `body`, the car's own, lets a checker cab's stripe follow its sides. */
export function carParts(spec: CarSpec, loadout: Loadout, body?: MeshData): MeshData {
  const m = new MeshData();
  if (loadout.badge) badge(m, spec, loadout, body);
  const H = spec.height,
    W = spec.width;
  const front = -spec.wheelbase / 2 - spec.cgBehind - spec.frontOverhang;
  if (loadout.weapon) {
    const { y, z } = mountAt(spec);
    // The mount's base plate on the roof.
    m.box(0, y + 0.03, z, 0.72, 0.06, 0.5, steel);
    if (loadout.weapon === 'guns') {
      m.box(0, y + 0.1, z + 0.05, 0.2, 0.1, 0.22, gunmetal);
      for (const side of [-1, 1]) {
        const x = side * 0.28;
        m.box(x, y + 0.16, z, 0.15, 0.15, 0.46, gunmetal);
        m.box(x, y + 0.27, z + 0.05, 0.05, 0.08, 0.12, gunmetal);
        m.cylinder([x, y + 0.16, z - 0.22], [x, y + 0.16, z - 0.6], 0.04, 0.035, 6, gunmetal);
        // A slotted cooling jacket around the barrel.
        m.cylinder([x, y + 0.16, z - 0.26], [x, y + 0.16, z - 0.42], 0.055, 0.055, 6, steel);
      }
    } else {
      m.box(0, y + 0.22, z, 0.56, 0.34, 0.72, 0x4f5a3a);
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 2; j++) m.box(-0.18 + i * 0.18, y + 0.14 + j * 0.16, z - 0.37, 0.12, 0.11, 0.03, 0x141414);
      m.box(0, y + 0.4, z, 0.58, 0.03, 0.74, 0x3e4730);
    }
  }
  if (loadout.ram) {
    // A steel wedge across the front bumper, with uprights.
    const yc = spec.wheelRadius + 0.18;
    m.box(0, yc, front - 0.12, W * 0.96, 0.5, 0.1, steel, [1, 0.6]);
    for (const x of [-W * 0.32, 0, W * 0.32]) m.box(x, yc, front - 0.18, 0.08, 0.56, 0.06, gunmetal);
    m.box(0, yc - 0.22, front - 0.2, W * 0.9, 0.06, 0.12, gunmetal);
  }
  if (loadout.armor) {
    const fa = -spec.wheelbase / 2 - spec.cgBehind,
      ra = spec.wheelbase / 2 - spec.cgBehind;
    const y0 = spec.clearance + 0.12,
      y1 = Math.min(H * 0.62, y0 + 0.6);
    const z0 = fa + spec.wheelRadius + 0.15,
      z1 = ra - spec.wheelRadius - 0.15;
    if (z1 > z0)
      for (const side of [-1, 1]) {
        const x = side * (W / 2 + 0.03);
        m.box(x, (y0 + y1) / 2, (z0 + z1) / 2, 0.05, y1 - y0, z1 - z0, plate);
        for (const z of [z0 + 0.1, z1 - 0.1]) for (const y of [y0 + 0.08, y1 - 0.08]) m.box(x + side * 0.03, y, z, 0.02, 0.05, 0.05, rivet);
      }
  }
  return m;
}

const signYellow = 0xffd23a;
const signBlack = 0x17181a;
const signRed = 0xc9302a;
const signWhite = 0xf6f2e8;

/** Letters three wide and five tall, a row to a string. */
const letters: Record<string, readonly string[]> = {
  T: ['###', ' # ', ' # ', ' # ', ' # '],
  A: [' # ', '# #', '###', '# #', '# #'],
  X: ['# #', '# #', ' # ', '# #', '# #'],
  I: ['###', ' # ', ' # ', ' # ', '###'],
};

/** A job's sign (specs/21-garage.md#signs). */
function badge(m: MeshData, spec: CarSpec, loadout: Loadout, body?: MeshData) {
  if (spec.bike) return deliveryBox(m, spec);
  if (loadout.badge === 'checker') checkers(m, spec, loadout.armor ? 0.035 : 0, body);
  // A roof weapon stands where it would.
  if (loadout.weapon) return;
  // A little back from the windshield.
  const at = { ...mountAt(spec), z: mountAt(spec).z + 0.2 };
  const y = (body ? roofAt(body, at.z) : null) ?? at.y;
  m.box(0, y + 0.02, at.z, 0.5, 0.05, 0.2, signBlack);
  if (loadout.badge === 'pizza') slice(m, y + 0.05, at.z);
  else taxiSign(m, y + 0.045, at.z);
}

function taxiSign(m: MeshData, y: number, z: number) {
  const w = 0.62, h = 0.2, d = 0.2, top = 0.6;
  m.box(0, y + h / 2, z, w, h, d, signYellow, [0.96, top]);
  // TAXI, fore and aft, on the leaning faces.
  const px = 0.034;
  for (const side of [-1, 1]) {
    const face = (u: number, v: number): Vec3 => [-side * u, y + v, z + side * (d / 2 - (d / 2) * (1 - top) * (v / h) + 0.004)];
    [...'TAXI'].forEach((c, n) => letters[c].forEach((row, r) => [...row].forEach((dot, k) => {
      if (dot !== '#') return;
      const u = -((n - 1.5) * 4 + (k - 1)) * px, v = h / 2 + (2 - r) * px;
      const q = [face(u + px / 2, v - px / 2), face(u - px / 2, v - px / 2), face(u - px / 2, v + px / 2), face(u + px / 2, v + px / 2)];
      m.polygon(q, signBlack, 2);
    })));
  }
}

/** A slice of pepperoni, its point to the front, standing on the roof. */
function slice(m: MeshData, y: number, z: number) {
  const point: Vec3 = [0, y + 0.24, z - 0.42], low: Vec3 = [0, y + 0.02, z + 0.2], high: Vec3 = [0, y + 0.5, z + 0.2];
  const thick = 0.05;
  const out = ([, py, pz]: Vec3, side: number): Vec3 => [side * thick, py, pz];
  for (const side of [-1, 1]) {
    const face = [point, low, high].map((p) => out(p, side));
    m.polygon(side > 0 ? [face[0], face[2], face[1]] : face, 0xf5c542);
    for (const [py, pz, r] of [[0.25, -0.12, 0.05], [0.17, 0.06, 0.055], [0.35, 0.08, 0.055]] as const) m.cylinder([side * thick, y + py, z + pz], [side * (thick + 0.012), y + py, z + pz], r, r, 8, signRed);
  }
  for (const [a, b] of [[point, high], [low, point]] as const) m.polygon([out(a, -1), out(b, -1), out(b, 1), out(a, 1)], 0xe0a030);
  m.cylinder([0, y - 0.01, z + 0.21], [0, y + 0.53, z + 0.21], 0.075, 0.075, 8, 0xb8712e);
}

/** Gio's box behind a scooter's seat, a slice on each side. */
function deliveryBox(m: MeshData, spec: CarSpec) {
  const z = -spec.wheelbase / 2 - spec.cgBehind + 1.62, y = 0.84;
  m.box(0, y + 0.02, z, 0.3, 0.04, 0.4, signBlack);
  m.box(0, y + 0.24, z, 0.46, 0.4, 0.46, signRed);
  m.box(0, y + 0.465, z, 0.49, 0.06, 0.49, signWhite, [0.94, 0.94]);
  for (const side of [-1, 1]) {
    const x = side * 0.234;
    const tri: Vec3[] = [[x, y + 0.1, z], [x, y + 0.36, z + 0.13], [x, y + 0.36, z - 0.13]];
    m.polygon(side > 0 ? tri.slice().reverse() : tri, signYellow, 2);
    for (const [py, pz] of [[0.3, 0.05], [0.3, -0.05], [0.21, 0]] as const) m.cylinder([x, y + py, z + pz], [x + side * 0.006, y + py, z + pz], 0.022, 0.022, 6, signRed);
  }
}

/** Every triangle of `body` once, as its corners. */
function eachFace(body: MeshData, visit: (a: Vec3, b: Vec3, c: Vec3) => void) {
  const p = body.positions;
  for (let i = 0; i < p.length; i += 9) visit([p[i], p[i + 1], p[i + 2]], [p[i + 3], p[i + 4], p[i + 5]], [p[i + 6], p[i + 7], p[i + 8]]);
}

/** The most of coordinate `out` where `body` crosses the line at (u, v) along it, or null. */
function reach(body: MeshData, out: 0 | 1, iu: 0 | 2 | 1, iv: 0 | 2, u: number, v: number) {
  let best: number | null = null;
  eachFace(body, (a, b, c) => {
    const d = (b[iv] - c[iv]) * (a[iu] - c[iu]) + (c[iu] - b[iu]) * (a[iv] - c[iv]);
    if (Math.abs(d) < 1e-9) return;
    const s = ((b[iv] - c[iv]) * (u - c[iu]) + (c[iu] - b[iu]) * (v - c[iv])) / d;
    const t = ((c[iv] - a[iv]) * (u - c[iu]) + (a[iu] - c[iu]) * (v - c[iv])) / d;
    if (s < -1e-6 || t < -1e-6 || s + t > 1 + 1e-6) return;
    const at = s * a[out] + t * b[out] + (1 - s - t) * c[out];
    if (best === null || at > best) best = at;
  });
  return best;
}

const roofAt = (body: MeshData, z: number) => reach(body, 1, 0, 2, 0.02, z);

/** Two rows of black and white along both sides between the wheels, on the body's own surface; `proud` clears armor plates. */
function checkers(m: MeshData, spec: CarSpec, proud: number, body?: MeshData) {
  const middle = -spec.cgBehind;
  const half = spec.wheelbase / 2 - spec.wheelRadius - 0.1;
  const cells = Math.round((half * 2) / 0.12);
  const size = (half * 2) / cells;
  const y0 = spec.clearance + (spec.height - spec.clearance) * 0.34;
  const x = [0, 1, 2].map((r) => Array.from({ length: cells + 1 }, (_, i) => {
    const y = y0 + r * size, z = middle - half + i * size;
    const side = proud ? spec.width / 2 + 0.03 : (body && reach(body, 0, 1, 2, y, z)) ?? spec.width / 2;
    return side + proud + 0.008;
  }));
  for (const side of [-1, 1])
    for (let r = 0; r < 2; r++)
      for (let i = 0; i < cells; i++) {
        const at = (dr: number, di: number): Vec3 => [side * x[r + dr][i + di], y0 + (r + dr) * size, middle - half + (i + di) * size];
        const cell = [at(0, 0), at(1, 0), at(1, 1), at(0, 1)];
        m.polygon(side > 0 ? cell : cell.reverse(), (r + i) % 2 ? signWhite : signBlack, 3);
      }
}
