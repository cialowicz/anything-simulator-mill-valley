// The airports' lights (specs/61-airfield-lights.md): the PAPI at each end of both runways, the
// runway, threshold and taxiway lights, and the rotating beacons, at the seaplane bases too.
// Where each stands and what it shows; `src/engine/airfield-lights.ts` draws them.
import { MeshData, type Vec3 } from './lowpoly';
import { closestOnSegment, pointInRing, type Airfield, type MillValley, type Point } from './map';
import { ObstacleGrid, airfieldProps, type PlacedProp } from './solids';
import { obstacleContact } from '../physics/world';

const deg = Math.PI / 180;
type Spot = { x: number; y: number; z: number };

/** The lights' colors, brighter than their glass so they read as light. */
export const lightColors = { white: 0xfff0d0, green: 0x18e070, red: 0xff2010, yellow: 0xffac18, blue: 0x3468ff };

/** How wide the map draws taxiways, m (scripts/build-map.mjs). */
export const taxiwayWidth = 12;

// PAPIs ---------------------------------------------------------------------------------------

interface PapiSite {
  /** The glide slope, degrees. */
  slope: number;
  /** From the threshold to the row, m. */
  setback: number;
  /** Which side of the runway as you land: the left, unless the ground there won't do. */
  side: 'left' | 'right';
  /** From the runway's edge to the nearest light, and between lights, m. */
  out: number;
  apart: number;
}

export const papiRules = {
  /** The lights' angles over the glide slope, degrees, from the farthest from the runway to the nearest. */
  steps: [-0.5, -1 / 6, 1 / 6, 0.5],
  /** A light turns from red to white over this much, degrees. */
  blend: 0.05,
  /** Full within `full` degrees of the approach's line, gone by `gone`. */
  beam: { full: 12, gone: 30 },
  /** The lamps' height over the runway, m. */
  height: 0.9,
  /** Drawn at least `angle` radians apart, by spreading the row out from the runway up to `most` times. */
  spread: { angle: 0.008, most: 5 },
  /**
   * How far the glide slope and the lowest light's red clear what's under the approach, degrees:
   * out to `within` m and `side` degrees either way (specs/61-airfield-lights.md#each-runways-glide-slope).
   */
  clearance: { within: 4630, side: 5, onSlope: 0.9, allRed: 0.4 },
  /** Each runway's, by the centerline's end landed over: 31 and 13 at Richardson Bay, 15 and 33 at the base. */
  sites: {
    civil: [
      { slope: 3, setback: 150, side: 'left', out: 9, apart: 8 },
      { slope: 5, setback: 250, side: 'left', out: 9, apart: 8 },
    ],
    military: [
      { slope: 3.5, setback: 360, side: 'right', out: 15, apart: 9 },
      { slope: 3, setback: 460, side: 'right', out: 15, apart: 9 },
    ],
  } satisfies Record<string, [PapiSite, PapiSite]> as Record<'civil' | 'military', [PapiSite, PapiSite]>,
};

export interface PapiUnit extends Spot {
  /** Where its red turns to white, radians above the horizon. */
  angle: number;
}

export interface Papi {
  /** The runway landed on: 31 for a heading of 308°. */
  runway: number;
  /** Degrees. */
  slope: number;
  setback: number;
  /** The way you land, a unit vector. */
  landing: Point;
  /** The row's middle, at the lamps' height. */
  center: Spot;
  /** The runway's centerline beside it, at the same height. */
  aim: Spot;
  apart: number;
  /** From the farthest from the runway to the nearest. */
  units: PapiUnit[];
}

/** The PAPI at each end of a field's runway. */
export function papis(af: Airfield): Papi[] {
  const sites = papiRules.sites[af.military ? 'military' : 'civil'];
  return sites.map((site, i) => {
    const from = af.centerline[i],
      to = af.centerline[1 - i];
    const length = Math.hypot(to.x - from.x, to.z - from.z);
    const landing = { x: (to.x - from.x) / length, z: (to.z - from.z) / length };
    // Out from the runway on the row's side: left is (z, −x).
    const k = site.side === 'left' ? 1 : -1;
    const out = { x: landing.z * k, z: -landing.x * k };
    // The runway's height beside the row (`grade` rises toward the centerline's second end).
    const y = af.elevation + af.grade * (site.setback - length / 2) * (i ? -1 : 1) + papiRules.height;
    const at = (off: number) => ({ x: from.x + landing.x * site.setback + out.x * off, y, z: from.z + landing.z * site.setback + out.z * off });
    const near = af.width / 2 + site.out;
    const last = papiRules.steps.length - 1;
    const course = (Math.atan2(landing.x, -landing.z) / deg + 360) % 360;
    return {
      runway: Math.round(course / 10) || 36,
      slope: site.slope,
      setback: site.setback,
      landing,
      apart: site.apart,
      aim: at(0),
      center: at(near + (last / 2) * site.apart),
      units: papiRules.steps.map((step, n) => ({ ...at(near + (last - n) * site.apart), angle: (site.slope + step) * deg })),
    };
  });
}

/** How white a light is from `eye`: 0 red, 1 white, pink between. */
export function papiWhite(unit: PapiUnit, eye: Spot) {
  const up = Math.atan2(eye.y - unit.y, Math.hypot(eye.x - unit.x, eye.z - unit.z));
  return Math.min(1, Math.max(0, (up - unit.angle) / (papiRules.blend * deg) + 0.5));
}

/** How brightly a row shines at `eye`, 0–1: it's aimed down the approach. */
export function papiBeam(papi: Papi, eye: Spot) {
  const dx = eye.x - papi.center.x,
    dy = eye.y - papi.center.y,
    dz = eye.z - papi.center.z;
  const d = Math.hypot(dx, dy, dz) || 1;
  const off = Math.acos(Math.max(-1, Math.min(1, -(dx * papi.landing.x + dz * papi.landing.z) / d))) / deg;
  const { full, gone } = papiRules.beam;
  return Math.min(1, Math.max(0, (gone - off) / (gone - full)));
}

/** How many times farther out from the centerline than it stands a row is drawn from `distance` m away. */
export const papiSpread = (papi: Papi, distance: number) => Math.min(papiRules.spread.most, Math.max(1, (distance * papiRules.spread.angle) / papi.apart));

// Runway and taxiway lights ---------------------------------------------------------------------

export interface FieldLight extends Spot {
  kind: 'edge' | 'threshold' | 'taxi';
  /** `front` shows to whoever is on the side `toward` points to, `back` on the other. */
  toward: Point;
  front: number;
  back: number;
  /** Set in pavement, rather than standing on a stake. */
  flush: boolean;
}

export const fieldLightRules = {
  /** Runway edge lights: at most this far apart, and this far off the edge, m. */
  edge: 60,
  off: 1.5,
  /** Yellow over the last this much of the runway, or half of it if that's less, m. */
  caution: 600,
  /** Threshold lights: about this far apart, m. */
  threshold: 3,
  /** Taxiway and apron lights: at most this far apart, and this far off the edge, m. */
  taxi: 30,
  taxiOff: 1,
  /** A lamp's height over grass, on its stake, and over pavement, m. */
  stake: 0.4,
  flush: 0.08,
};

/** Every runway, threshold, taxiway and apron light on a field. */
export function fieldLights(world: MillValley, af: Airfield): FieldLight[] {
  const r = fieldLightRules;
  const [a, b] = af.centerline;
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  const u = { x: (b.x - a.x) / length, z: (b.z - a.z) / length };
  const at = (t: number, s: number) => ({ x: a.x + u.x * t + u.z * s, z: a.z + u.z * t - u.x * s });
  const lights: FieldLight[] = [];
  const height = (x: number, z: number) => world.terrain.heightAt(x, z);
  const solid = ObstacleGrid.ofProps(airfieldProps(af, af === world.airfield, height));
  const toTaxiway = (x: number, z: number) =>
    Math.min(Infinity, ...af.taxiways.flatMap((way) => way.slice(1).map((q, i) => closestOnSegment(x, z, way[i], q).distance))) - taxiwayWidth / 2;
  const add = (kind: FieldLight['kind'], p: Point, toward: Point, front: number, back = front) => {
    const { x, z } = p;
    if (solid.near(x, z, 0.5).some((o) => obstacleContact(o, x, z, 0.5))) return;
    // On pavement the lamp is let into it, over the height it's drawn at.
    const paved = world.ground(x, z, 1e4).y - height(x, z) > 0.05 || toTaxiway(x, z) < 0.6 || pointInRing(af.apron, x, z);
    const y = paved ? Math.max(world.ground(x, z, 1e4).y, height(x, z)) + r.flush : height(x, z) + r.stake;
    lights.push({ kind, x, y, z, toward, front, back, flush: paved });
  };
  const { white, yellow, green, red, blue } = lightColors;
  // The runway's edges. Toward the first end (−u) you're rolling out along u.
  const caution = Math.min(r.caution, length / 2);
  const back = { x: -u.x, z: -u.z };
  const n = Math.ceil(length / r.edge);
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * length;
    for (const side of [-1, 1]) add('edge', at(t, side * (af.width / 2 + r.off)), back, t > length - caution ? yellow : white, t < caution ? yellow : white);
  }
  // The thresholds, a meter past each end.
  const across = Math.round(af.width / r.threshold);
  for (let i = 0; i <= across; i++) {
    const s = (i / across - 0.5) * af.width;
    add('threshold', at(-1, s), back, green, red);
    add('threshold', at(length + 1, s), u, green, red);
  }
  const ring = af.richardson?.apron ?? af.apron;
  // The taxiways' edges, but for where they meet the runway, the apron or each other.
  const offRunway = (p: Point) => closestOnSegment(p.x, p.z, a, b).distance > af.width / 2 + 3.5;
  const line = (p: Point, q: Point, keep: (p: Point) => boolean) => {
    const d = Math.hypot(q.x - p.x, q.z - p.z);
    const steps = Math.max(1, Math.ceil(d / r.taxi));
    for (let i = 0; i <= steps; i++) {
      const spot = { x: p.x + ((q.x - p.x) * i) / steps, z: p.z + ((q.z - p.z) * i) / steps };
      if (!offRunway(spot) || toTaxiway(spot.x, spot.z) < r.taxiOff - 0.1 || !keep(spot)) continue;
      if (lights.some((l) => l.kind === 'taxi' && Math.hypot(l.x - spot.x, l.z - spot.z) < 4)) continue;
      add('taxi', spot, u, blue);
    }
  };
  for (const way of af.taxiways)
    for (let i = 1; i < way.length; i++) {
      const p = way[i - 1],
        q = way[i];
      const d = Math.hypot(q.x - p.x, q.z - p.z) || 1;
      const off = (taxiwayWidth / 2 + r.taxiOff) / d;
      for (const side of [-1, 1]) {
        const o = { x: (q.z - p.z) * off * side, z: -(q.x - p.x) * off * side };
        line({ x: p.x + o.x, z: p.z + o.z }, { x: q.x + o.x, z: q.z + o.z }, (s) => !pointInRing(ring, s.x, s.z));
      }
    }
  // Round the apron. Its corners run along the runway's side (0 to 1), then out, back and in
  // again. A civil field's faces its parallel taxiway, which is lit already; the base's own runs
  // on into its grounds, so its side along the runway is lit instead, and its ends inside the fence.
  if (ring.length === 4) {
    const mid = { x: (ring[0].x + ring[2].x) / 2, z: (ring[0].z + ring[2].z) / 2 };
    for (let i = 0; i < 4; i++) {
      if (af.military ? i === 2 : i === 0) continue;
      const p = ring[i],
        q = ring[(i + 1) % 4];
      const d = Math.hypot(q.x - p.x, q.z - p.z) || 1;
      let o = { x: (q.z - p.z) / d, z: -(q.x - p.x) / d };
      if ((mid.x - p.x) * o.x + (mid.z - p.z) * o.z > 0) o = { x: -o.x, z: -o.z };
      const off = af.military ? (i === 0 ? -1.5 : -7) : r.taxiOff;
      line({ x: p.x + o.x * off, z: p.z + o.z * off }, { x: q.x + o.x * off, z: q.z + o.z * off }, () => true);
    }
  }
  return lights;
}

// Beacons -----------------------------------------------------------------------------------------

export interface Beacon extends Spot {
  kind: 'civil' | 'military' | 'seaplane';
}

export const beaconRules = {
  /** Seconds a turn: 12 a minute. */
  period: 5,
  /** How wide each beam is, degrees from its middle to about 60% as bright. */
  beam: 5,
  /** Where each beam points round the head, degrees, and its color. */
  lobes: {
    civil: [
      { at: 0, color: lightColors.white },
      { at: 180, color: lightColors.green },
    ],
    // Two whites close together, so it can't be taken for a civil field's.
    military: [
      { at: -14, color: lightColors.white },
      { at: 14, color: lightColors.white },
      { at: 180, color: lightColors.green },
    ],
    seaplane: [
      { at: 0, color: lightColors.white },
      { at: 180, color: lightColors.yellow },
    ],
  } as Record<Beacon['kind'], { at: number; color: number }[]>,
  /** On the control tower's roof, in the tower's own frame. */
  tower: [-0.3, 14.35, 1.2] as Vec3,
  /** The seaplane bases' pole: how far along the dock from its shore end, and how high over the deck, m. */
  pole: { along: 5, height: 6.5 },
};

/** The head's turn at the shared time `t` s, radians. */
export const beaconYaw = (t: number) => (((t / beaconRules.period) % 1) + 1) % 1 * Math.PI * 2;

/** What a beacon shows at time `t` to someone at `bearing` (atan2(x, z)) from it: the beam's color, and how squarely it's on them, 0–1. */
export function beaconFlash(kind: Beacon['kind'], t: number, bearing: number) {
  const yaw = beaconYaw(t);
  let color = lightColors.white,
    strength = 0;
  for (const lobe of beaconRules.lobes[kind]) {
    const d = bearing - yaw - lobe.at * deg;
    const off = Math.atan2(Math.sin(d), Math.cos(d)) / deg / beaconRules.beam;
    const s = Math.exp((-off * off) / 2);
    if (s > strength) (strength = s), (color = lobe.color);
  }
  return { color, strength };
}

/** The seaplane bases' beacon poles: each beside its dock, off the deck's edge near the shore. */
export function seaplaneBeaconPoles(world: MillValley): PlacedProp[] {
  return world.docks
    .filter((d) => d.seaplane)
    .map((d) => {
      const length = Math.hypot(d.b.x - d.a.x, d.b.z - d.a.z) || 1;
      const u = { x: (d.b.x - d.a.x) / length, z: (d.b.z - d.a.z) / length };
      const off = d.width / 2 + 0.2;
      const { along } = beaconRules.pole;
      return { kind: 'beaconPole' as const, x: d.a.x + u.x * along - u.z * off, y: d.y, z: d.a.z + u.z * along + u.x * off, yaw: Math.atan2(-u.x, -u.z) };
    });
}

/** Every beacon: on each airfield's control tower, and each seaplane base's pole. */
export function airfieldBeacons(world: MillValley): Beacon[] {
  const out: Beacon[] = [];
  const [tx, ty, tz] = beaconRules.tower;
  for (const af of world.airfields) {
    const tower = airfieldProps(af, af === world.airfield, (x, z) => world.terrain.heightAt(x, z)).find((p) => p.kind === 'controlTower');
    if (!tower) continue;
    const c = Math.cos(tower.yaw),
      s = Math.sin(tower.yaw);
    out.push({ kind: af.military ? 'military' : 'civil', x: tower.x + tx * c + tz * s, y: tower.y + ty, z: tower.z - tx * s + tz * c });
  }
  for (const p of seaplaneBeaconPoles(world)) out.push({ kind: 'seaplane', x: p.x, y: p.y + beaconRules.pole.height + 0.4, z: p.z });
  return out;
}

// What you see of them by day -------------------------------------------------------------------------

/** The lights' fixtures, the PAPIs' boxes on their legs and the beacons' mounts, unlit. */
export function airfieldFixtures(world: MillValley): MeshData {
  const m = new MeshData();
  const dim = new Map([
    [lightColors.white, 0xd8dcd8],
    [lightColors.yellow, 0xd8dcd8],
    [lightColors.green, 0x2f7a52],
    [lightColors.red, 0x8a2f28],
    [lightColors.blue, 0x2f4fb0],
  ]);
  const height = (x: number, z: number) => world.terrain.heightAt(x, z);
  for (const af of world.airfields) {
    for (const l of fieldLights(world, af)) {
      const glass = dim.get(l.front) ?? 0xd8dcd8;
      if (l.flush) {
        m.box(l.x, l.y - 0.05, l.z, 0.3, 0.06, 0.3, glass, [0.6, 0.6]);
        continue;
      }
      const foot = height(l.x, l.z) - 0.05;
      m.box(l.x, (foot + l.y - 0.08) / 2, l.z, 0.06, l.y - 0.08 - foot, 0.06, 0xd9822b);
      m.box(l.x, l.y, l.z, 0.17, 0.17, 0.17, glass, [0.7, 0.7]);
    }
    for (const papi of papis(af)) {
      const f = papi.landing;
      const yaw = Math.atan2(f.x, f.z);
      const c = Math.cos(yaw),
        s = Math.sin(yaw);
      for (const p of papi.units) {
        const box = new MeshData();
        // Facing −z, back down the approach: a white box with an orange lid and its dark lens.
        box.box(0, 0, 0.45, 0.8, 0.42, 0.9, 0xe9e7df);
        box.box(0, 0.24, 0.45, 0.86, 0.06, 0.96, 0xe0702a);
        box.box(0, 0, -0.02, 0.6, 0.24, 0.05, 0x23282c);
        const floor = Math.min(...[-0.3, 0.3].flatMap((lx) => [0.1, 0.8].map((lz) => height(p.x + lx * c + lz * s, p.z - lx * s + lz * c)))) - p.y - 0.1;
        for (const lx of [-0.3, 0.3]) for (const lz of [0.1, 0.8]) box.cylinder([lx, floor, lz], [lx, -0.2, lz], 0.035, 0.035, 4, 0xe0702a);
        m.append(
          box,
          ([x, y, z]) => [p.x + x * c + z * s, p.y + y, p.z - x * s + z * c],
          ([x, y, z]) => [x * c + z * s, y, -x * s + z * c],
        );
      }
    }
  }
  // A short mount under each beacon's turning head, down to the tower's roof or the pole's top.
  for (const b of airfieldBeacons(world)) {
    m.cylinder([b.x, b.y - 0.8, b.z], [b.x, b.y - 0.3, b.z], 0.12, 0.09, 6, 0x9aa0a4);
    m.box(b.x, b.y - 0.3, b.z, 0.3, 0.08, 0.3, 0x9aa0a4);
  }
  return m;
}

/** A beacon's turning head about its middle: a drum with a lens for each beam, unlit. */
export function beaconHead(kind: Beacon['kind']): MeshData {
  const m = new MeshData();
  m.cylinder([0, -0.22, 0], [0, 0.22, 0], 0.26, 0.26, 8, 0xd2542f);
  m.cylinder([0, 0.22, 0], [0, 0.32, 0], 0.26, 0.08, 8, 0xd2542f);
  for (const lobe of beaconRules.lobes[kind]) {
    const a = lobe.at * deg,
      x = Math.sin(a),
      z = Math.cos(a);
    const glass = lobe.color === lightColors.green ? 0x2f9a62 : lobe.color === lightColors.yellow ? 0xd8a030 : 0xe6ece8;
    const r = kind === 'military' && lobe.at !== 180 ? 0.07 : 0.16;
    m.cylinder([x * 0.2, 0, z * 0.2], [x * 0.36, 0, z * 0.36], r, r * 1.1, 8, glass);
  }
  return m;
}
