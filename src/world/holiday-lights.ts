// Holiday lights on houses in winter (specs/48-seasons.md#lights-on-houses): about a quarter of
// houses, more of them down in the towns and fewer up the hills, string bulbs along their eaves,
// all warm white or all multicolored. They're a lit kind of their own beside the porch lamps,
// switched by draw range, so switching costs nothing.
import type { Building } from './map';
import { hash } from './trees';
import type { LitWindows } from './lit-windows';
import { signedArea } from './triangulate';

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

/** Adds the house's string of bulbs along its eaves to `into`, at a bedtime level of its own. */
export function addHolidayLights(into: LitWindows, b: Building, seed: number) {
  if (!hasHolidayLights(b, seed)) return;
  const r = holidayRules;
  const multi = hash(seed, 42, 17) < 0.5;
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
}
