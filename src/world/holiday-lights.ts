// Holiday lights on houses in winter (specs/48-seasons.md#lights-on-houses): about a quarter of
// houses, more of them down in the towns and fewer up the hills, string bulbs along their eaves,
// all warm white or all multicolored. They're a lit kind of their own beside the porch lamps,
// switched by draw range, so switching costs nothing.
import type { Season } from '../net/town-clock';
import type { Building } from './map';
import { hash } from './trees';
import type { LitWindows } from './lit-windows';
import { signedArea } from './triangulate';
import { mix, type MeshData } from './lowpoly';

export const holidayRules = {
  /** Share of houses lit down in the towns (below `low` m) and up the hills (above `high` m). */
  town: 0.32,
  hills: 0.12,
  low: 40,
  high: 200,
  /** Bulbs this far apart along the eaves (m), each this big (m), this far out from the wall. */
  spacing: 0.55,
  bulb: 0.14,
  out: 0.08,
  /** Each bulb's glow: a soft disc this wide (m) round it, this bright at its middle. */
  glow: 0.65,
  /** Share of lit houses that also light the tree or bush in their yard. */
  yard: 0.35,
  glowBright: 1,
  /** Warm white, and the multicolored strings' colors. */
  warm: 0xffd98a,
  colors: [0xff3b30, 0x34c759, 0x3d7bff, 0xffcc00, 0xff7ad9],
};

const isHouse = (b: Building) => b.type === 'house' || b.type === 'houseboat';

/** Whether building `seed` has lights, by its height above the sea: more in the towns. */
export function hasHolidayLights(b: Building, seed: number) {
  if (!isHouse(b)) return false;
  const r = holidayRules;
  const k = Math.max(0, Math.min(1, (b.base - r.low) / (r.high - r.low)));
  return hash(seed, 41, 17) < r.town + (r.hills - r.town) * k;
}

/** A yard tree or bush by a lit house: where it stands, how tall, and its crown's radius (m). */
export interface YardTree {
  x: number;
  y: number;
  z: number;
  height: number;
  crown: number;
}

/** Whether a lit house (by its seed) also lights its yard's tree or bush. */
export const litsYard = (seed: number) => hash(seed, 44, 17) < holidayRules.yard;

/** The bulbs wound round a yard tree's crown: a spiral from a quarter of its height to near its top, round 90% of its spread narrowing upward. */
export function yardSpiral(t: YardTree) {
  const out: { x: number; y: number; z: number; a: number }[] = [];
  const turns = 4,
    count = 56;
  const from = Math.max(0.3, t.height * 0.25),
    to = t.height * 0.88;
  for (let k = 0; k < count; k++) {
    const u = k / count;
    const a = u * turns * Math.PI * 2;
    const r = Math.max(0.3, t.crown * (0.95 - 0.55 * u));
    out.push({ x: t.x + Math.cos(a) * r, y: t.y + from + (to - from) * u, z: t.z + Math.sin(a) * r, a });
  }
  return out;
}

/**
 * A bulb's glow (drawn additively): two crossed discs round (x, y, z), `radius` m wide, the
 * bulb's color in the middle fading to nothing at the rim. One disc stands upright along
 * (ax, az) (along the eaves, so it faces the street), the other (unless `flat` is false: a
 * house's eaves, seen from the street, need only the upright one) lies flat.
 */
export function bulbGlow(m: MeshData, x: number, y: number, z: number, radius: number, color: number, ax: number, az: number, flat = true, bright = holidayRules.glowBright) {
  // Seen up close round a tree, rounder; on a house's eaves, seen from the street, six sides do.
  const n = flat ? 10 : 6;
  // A bright core a quarter of the way out, then a faint skirt to the rim.
  const middle = mix(0x000000, color, bright);
  const core = mix(0x000000, color, bright * 0.6);
  const discs: ((a: number, r: number) => [number, number, number])[] = [
    (a, r) => [x + ax * Math.cos(a) * r, y + Math.sin(a) * r, z + az * Math.cos(a) * r],
    (a, r) => [x + Math.cos(a) * r, y, z + Math.sin(a) * r],
  ];
  const inner = radius * 0.2;
  for (const at of flat ? discs : discs.slice(0, 1))
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * Math.PI * 2,
        a1 = ((k + 1) / n) * Math.PI * 2;
      m.polygon([[x, y, z], at(a0, inner), at(a1, inner)], [middle, core, core]);
      m.polygon([at(a0, inner), at(a0, radius), at(a1, radius), at(a1, inner)], [core, 0, 0, core]);
    }
}

/**
 * Adds the house's string of bulbs along its eaves to `into`, at a bedtime level of its own, and
 * each bulb's glow to `glows`.
 */
export function addHolidayLights(into: LitWindows, b: Building, seed: number, glows?: LitWindows, yard?: YardTree | null) {
  if (!hasHolidayLights(b, seed)) return;
  const r = holidayRules;
  const multi = hash(seed, 42, 17) < 0.5;
  // A few also wind a string round the tree or bush in their yard.
  if (yard && litsYard(seed)) {
    const level = hash(seed, 43, 17);
    const spiral = yardSpiral(yard);
    into.add(level, (m) => spiral.forEach((p, k) => m.box(p.x, p.y, p.z, r.bulb * 0.85, r.bulb * 0.85, r.bulb * 0.85, multi ? r.colors[k % r.colors.length] : r.warm)));
    glows?.add(level, (m) => spiral.forEach((p, k) => bulbGlow(m, p.x, p.y, p.z, r.glow * 0.8, multi ? r.colors[k % r.colors.length] : r.warm, -Math.sin(p.a), Math.cos(p.a), false)));
  }
  // They go off between 23:00 and 1:00, house by house.
  const level = hash(seed, 43, 17);
  const ring = b.ring;
  const orientation = Math.sign(signedArea(ring)) || 1;
  const y = b.top - 0.12;
  into.add(level, (m) => {
    let n = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        c = ring[(i + 1) % ring.length];
      const dx = c.x - a.x,
        dz = c.z - a.z;
      const length = Math.hypot(dx, dz);
      if (length < 0.5) continue;
      // Outward from the wall.
      const ox = (orientation * dz) / length,
        oz = (-orientation * dx) / length;
      const count = Math.max(1, Math.floor(length / r.spacing));
      for (let k = 0; k < count; k++, n++) {
        const t = (k + 0.5) / count;
        const x = a.x + dx * t + ox * r.out,
          z = a.z + dz * t + oz * r.out;
        // A string sags a little between its hooks.
        const sag = 0.06 * Math.sin(Math.PI * ((k % 4) + 0.5) / 4);
        m.box(x, y - sag, z, r.bulb, r.bulb, r.bulb, multi ? r.colors[n % r.colors.length] : r.warm);
      }
    }
  });
  // The glows, bulb by bulb in the same order and colors.
  glows?.add(level, (m) => {
    let n = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        c = ring[(i + 1) % ring.length];
      const dx = c.x - a.x,
        dz = c.z - a.z;
      const length = Math.hypot(dx, dz);
      if (length < 0.5) continue;
      const ox = (orientation * dz) / length,
        oz = (-orientation * dx) / length;
      const count = Math.max(1, Math.floor(length / r.spacing));
      for (let k = 0; k < count; k++, n++) {
        const t = (k + 0.5) / count;
        const sag = 0.06 * Math.sin(Math.PI * ((k % 4) + 0.5) / 4);
        bulbGlow(m, a.x + dx * t + ox * r.out * 2, y - sag, a.z + dz * t + oz * r.out * 2, r.glow, multi ? r.colors[n % r.colors.length] : r.warm, dx / length, dz / length, false);
      }
    }
  });
}

/**
 * Adds the lights a house wears in `season`: holiday lights in winter, Halloween lights in autumn,
 * none in summer. Only the season's own are built: they're the most geometry in town
 * (specs/35-graphics.md#memory). `yard` finds the tree or bush a few also wind a string round.
 */
export function addSeasonLights(season: Season, into: LitWindows, b: Building, seed: number, glows?: LitWindows, yard?: () => YardTree | null) {
  if (season === 'winter') addHolidayLights(into, b, seed, glows, yard && hasHolidayLights(b, seed) && litsYard(seed) ? yard() : null);
  else if (season === 'autumn') addHalloweenLights(into, b, seed, glows);
}

const halloweenColors = [0xff7a18, 0xff9422, 0xa840ff];
const sycamoreCenter = { x: 1150, z: 800 };
const kayParkCenter = { x: 1532, z: 3180 };
const depotCenter = { x: 13, z: 64 };

/** Whether a building gets orange/purple Halloween string lights along its eaves in autumn. */
export function hasHalloweenLights(b: Building, seed: number): boolean {
  const cx = (b.minX + b.maxX) * 0.5,
    cz = (b.minZ + b.maxZ) * 0.5;
  const inHood = Math.hypot(cx - sycamoreCenter.x, cz - sycamoreCenter.z) < 420 || Math.hypot(cx - kayParkCenter.x, cz - kayParkCenter.z) < 420;
  const downtown = Math.hypot(cx - depotCenter.x, cz - depotCenter.z) < 220;
  if (!isHouse(b) && !downtown) return false;
  const rate = inHood ? 0.72 : downtown ? 0.45 : 0.14;
  return hash(seed, 51, 29) < rate;
}

/** Adds orange (and purple) Halloween eave string lights to the `'halloween'` switched-lights group. */
export function addHalloweenLights(into: LitWindows, b: Building, seed: number, glows?: LitWindows) {
  if (!hasHalloweenLights(b, seed)) return;
  const r = holidayRules;
  const withPurple = hash(seed, 52, 29) < 0.4;
  const level = hash(seed, 53, 29);
  const ring = b.ring;
  const orientation = Math.sign(signedArea(ring)) || 1;
  const y = b.top - 0.14;
  const pick = (n: number) => (withPurple ? halloweenColors[n % halloweenColors.length] : halloweenColors[n % 2]);
  into.add(level, (m) => {
    let n = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        c = ring[(i + 1) % ring.length];
      const dx = c.x - a.x,
        dz = c.z - a.z;
      const length = Math.hypot(dx, dz);
      if (length < 0.5) continue;
      const ox = (orientation * dz) / length,
        oz = (-orientation * dx) / length;
      const count = Math.max(1, Math.floor(length / r.spacing));
      for (let k = 0; k < count; k++, n++) {
        const t = (k + 0.5) / count;
        const x = a.x + dx * t + ox * r.out,
          z = a.z + dz * t + oz * r.out;
        const sag = 0.06 * Math.sin(Math.PI * ((k % 4) + 0.5) / 4);
        m.box(x, y - sag, z, r.bulb, r.bulb, r.bulb, pick(n));
      }
    }
  });
  glows?.add(level, (m) => {
    let n = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        c = ring[(i + 1) % ring.length];
      const dx = c.x - a.x,
        dz = c.z - a.z;
      const length = Math.hypot(dx, dz);
      if (length < 0.5) continue;
      const ox = (orientation * dz) / length,
        oz = (-orientation * dx) / length;
      const count = Math.max(1, Math.floor(length / r.spacing));
      for (let k = 0; k < count; k++, n++) {
        const t = (k + 0.5) / count;
        const sag = 0.06 * Math.sin(Math.PI * ((k % 4) + 0.5) / 4);
        bulbGlow(m, a.x + dx * t + ox * r.out * 2, y - sag, a.z + dz * t + oz * r.out * 2, r.glow * 0.9, pick(n), dx / length, dz / length, false);
      }
    }
  });
}
