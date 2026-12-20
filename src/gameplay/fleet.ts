// Where everything starts: the player, the parked vehicles and the airfield.
import { heroHQAircraft, heroHQBays, heroHQRules } from '../world/hero-hq-site';
import { teamColors } from '../world/lagunitas';
import { pointInRing, type Airfield, type MillValley, type Place } from '../world/map';
import { specs, type ModelId } from './vehicles';
import { policeStation } from './police';
import { mooringRules, phoenixSeaplane, seaplaneAnchor, seaplaneBase } from './seaplane-base';
import { anchorages, marinaDock, marinas, phoenixLanding } from './marinas';
import { baldHillCars, baldHillSummit } from './bald-hill';
import { layOutParks } from '../world/parks';
import { airfieldMilitarySpots, baseArrival, baseFrame, militaryVehicleSpots } from '../world/military-base';
import { streetlightSpots } from '../world/street';
import { shopSpots } from './shops';
import { garageSpots } from './garage';
import { addDestinations } from './destinations';
import { downtownFireStation, ridgeCrew, throckmortonStation } from './fire-stations';
import { flightCourses } from './challenges';
import { trialCars } from './trial-cars';
import { dealerLotSpots } from './dealer-lot';
import { mesozoicRules, onIsland, storySpots } from '../world/mesozoic';
import { parkPaint } from '../world/models/liveries';
import { lighthouseClear, lighthouseLayout } from '../world/lighthouse';

/** Bushes and trunks, so nothing is parked in them. */
export interface Clutter {
  clutter(x: number, z: number, radius: number): boolean;
}

export interface ParkingSpot {
  id: string;
  model: ModelId;
  x: number;
  z: number;
  yaw: number;
  /** Road height, when the spot might be under a bridge. */
  y?: number;
  /** Its own paint, where it isn't the model's (Mesozoic Mountain's liveries). */
  paint?: number;
}

export interface JetpackRack extends Place {
  name: string;
}

export interface Layout {
  start: Place;
  vehicles: ParkingSpot[];
  /** Your car: the one waiting at the start. */
  yours: string;
  onRunway(x: number, z: number): boolean;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** Named fast-travel destinations for the pause menu. */
  places: { name: string; place: Place }[];
  /** The seaplane base's dock, where floatplanes head home to. */
  seaplaneBase?: { x: number; z: number };
  /** Every seaplane base's dock, the main one first: a floatplane heads to the nearer. */
  seaplaneBases?: { x: number; z: number }[];
  /** The marinas with docks, for boats to head to ([watercraft](../../specs/40-watercraft.md)). */
  marinas?: { name: string; x: number; z: number }[];
  /** The jet pack racks around town, Richardson Bay Airfield's (Swift's) first ([flight challenges](../../specs/43-flight-challenges.md#the-jet-pack)). */
  jetpackRacks?: JetpackRack[];
}

export const passengerCars: ModelId[] = ['compact', 'coupe', 'hatchback', 'minivan', 'offroad', 'sedan', 'sport', 'suv', 'wagon'];
/** A car waiting in each town over the hill and across the bay, in town order. */
export const townCars: ModelId[] = ['wagon', 'offroad', 'coupe'];

/** The muddy stretch on the Old Railroad Grade's trail (once the old pickup race's course), as fractions of its length. */
export const mudFractions: [number, number] = [0.33, 0.42];

/**
 * Clear spots for bikes near a place: off the road, out of buildings and water, and at
 * least 1.8 m from every other parked vehicle.
 */
function bikeSpots(
  world: MillValley,
  near: { x: number; z: number },
  count: number,
  taken: { x: number; z: number }[],
  yaw: number,
  arrivals: { x: number; z: number }[],
  plants?: Clutter,
) {
  const out: Place[] = [];
  for (let r = 4.5; r < 40 && out.length < count; r += 1)
    for (let k = 0; k < 24 && out.length < count; k++) {
      const a = (k / 24) * Math.PI * 2;
      const x = near.x + Math.cos(a) * r,
        z = near.z + Math.sin(a) * r;
      const y = world.ground(x, z, 1e4).y;
      // Off bridges too (specs/03-mill-valley-map.md#bridge-decks): roadAt leaves their decks out.
      if (y < world.waterLevel + 0.3 || world.roadAt(x, z) || world.onDeck(x, z, 1.5) || world.solid(x, z, 1.1, y + 0.2, y + 1.6)) continue;
      if (Math.abs(world.terrain.heightAt(x + 1, z) - world.terrain.heightAt(x - 1, z)) > 0.4) continue;
      if ([...taken, ...out].some((o) => Math.hypot(o.x - x, o.z - z) < 2.2)) continue;
      // Leave room where the player arrives, so the vehicle waiting there is the nearest.
      if (arrivals.some((o) => Math.hypot(o.x - x, o.z - z) < 5)) continue;
      if (plants?.clutter(x, z, 1.2)) continue;
      out.push({ x, z, yaw });
    }
  return out;
}

/**
 * A clear spot for a car near a place: level, dry, off the road, bridges and runway, out of buildings,
 * 6–35 m from where the player arrives and at least 4.5 m from other vehicles.
 */
/**
 * Mesozoic Mountain's spare cars (specs/45-mesozoic-mountain.md#vehicles): one by each ranger hut
 * with no park vehicle within `byHut` m, looked for from `door` m in front of it; along Perimeter
 * Road, looked for every `step` m wherever there's none within `road`, no more than `off` m from
 * it. Kept `paddock` m beyond a fence, `pieces` m from the story's set pieces and `hut` m from a hut.
 */
export const sparePlan = { byHut: 150, door: 10, road: 400, step: 100, off: 30, paddock: 6, pieces: 60, hut: 5 };

function carSpot(
  world: MillValley,
  near: Place,
  taken: { x: number; z: number; model?: ModelId }[],
  arrivals: { x: number; z: number }[],
  plants?: Clutter,
  model?: ModelId,
  ok?: (x: number, z: number) => boolean,
): Place | null {
  // Room for an ordinary car, or more for a big one (a Humvee or a tank), out to 60 m.
  const own = model ? reach(model) : 0;
  const big = own > 2.3;
  const room = big ? own + 0.6 : 2.6,
    corner = big ? own - 0.6 : 2.2,
    curb = big ? own : 2;
  // From the others: 4.5 m between ordinary cars, or both reaches and a meter when either is bigger.
  const apart = (o: { model?: ModelId }) => {
    const theirs = o.model ? reach(o.model) : 0;
    return big || theirs > 2.6 ? own + Math.max(theirs, 2.25) + 1 : 4.5;
  };
  for (let r = 6; r < (big ? 60 : 35); r += 1)
    for (let k = 0; k < 32; k++) {
      const a = (k / 32) * Math.PI * 2;
      const x = near.x + Math.cos(a) * r,
        z = near.z + Math.sin(a) * r;
      const y = world.ground(x, z, 1e4).y;
      // Off bridges too, its whole length (specs/03-mill-valley-map.md#bridge-decks): roadAt leaves their decks out.
      if (y < world.waterLevel + 0.5 || world.roadAt(x, z) || world.onDeck(x, z, Math.max(own, 2.5) + 0.5) || world.onRunway(x, z)) continue;
      if (world.solid(x, z, room, y + 0.2, y + 1.8)) continue;
      let level = true;
      for (const dx of [-corner, corner]) for (const dz of [-corner, corner]) if (Math.abs(world.ground(x + dx, z + dz, 1e4).y - y) > (big ? 0.5 : 0.3)) level = false;
      if (!level || world.roadAt(x + curb, z) || world.roadAt(x - curb, z) || world.roadAt(x, z + curb) || world.roadAt(x, z - curb)) continue;
      if (taken.some((o) => Math.hypot(o.x - x, o.z - z) < apart(o))) continue;
      if (arrivals.some((o) => Math.hypot(o.x - x, o.z - z) < 6)) continue;
      if (plants?.clutter(x, z, big ? room + 0.2 : 2.8)) continue;
      if (ok && !ok(x, z)) continue;
      // Parked facing the place, so you see it as you arrive.
      return { x, z, yaw: Math.atan2(x - near.x, z - near.z) };
    }
  return null;
}

/** How far a parked vehicle reaches from its spot: half a wingspan or rotor, or half a car. */
function reach(model: ModelId) {
  const s = specs[model];
  return s.kind === 'plane' ? s.wingspan / 2 : Math.max(s.length, s.width) / 2;
}

/**
 * A spot on an airfield's apron for a helicopter: inside the apron, off the runway, level, and
 * with its rotor at least 4 m clear of every other parked vehicle's reach. The one nearest the
 * apron's middle; null if there's no room.
 */
export function heliSpot(world: MillValley, field: Airfield, taken: { x: number; z: number; model: ModelId }[]): Place | null {
  const rotor = specs.md500.wingspan / 2;
  const ring = field.apron;
  if (ring.length < 3) return null;
  const cx = ring.reduce((t, p) => t + p.x, 0) / ring.length,
    cz = ring.reduce((t, p) => t + p.z, 0) / ring.length;
  const [a, b] = field.centerline;
  // Facing along the runway, like the airplanes beside it.
  const yaw = Math.atan2(-(b.x - a.x), -(b.z - a.z));
  let best: Place | null = null,
    nearest = Infinity;
  const minX = Math.min(...ring.map((p) => p.x)),
    maxX = Math.max(...ring.map((p) => p.x)),
    minZ = Math.min(...ring.map((p) => p.z)),
    maxZ = Math.max(...ring.map((p) => p.z));
  for (let x = minX; x <= maxX; x += 3)
    for (let z = minZ; z <= maxZ; z += 3) {
      const d = Math.hypot(x - cx, z - cz);
      if (d >= nearest) continue;
      // The whole rotor disc over the apron.
      if (![0, 1, 2, 3, 4, 5, 6, 7].every((k) => pointInRing(ring, x + Math.cos((k * Math.PI) / 4) * rotor, z + Math.sin((k * Math.PI) / 4) * rotor))) continue;
      if (world.onRunway(x, z) || taken.some((t) => Math.hypot(t.x - x, t.z - z) < reach(t.model) + rotor + 4)) continue;
      if (world.solid(x, z, rotor, field.apronElevation, field.apronElevation + 3)) continue;
      best = { x, z, yaw };
      nearest = d;
    }
  return best;
}

/** Tam Valley Elementary, as the map's points of interest name it. */
const schoolName = 'Tamalpais Valley Elementary School';

/**
 * A spot for a helicopter on the ball field at Tam Valley Elementary (the mapped pitch nearest
 * the school, within 150 m): the whole rotor disc over the field, the ground under it level
 * within 0.3 m, clear of buildings, trees, the field's backstop and bleachers, and every other
 * parked vehicle's reach by 2 m. Facing the school; the one nearest the field's middle, which
 * leans out into the outfield. Null if there's no field or no room on it.
 */
export function schoolHeliSpot(world: MillValley, taken: { x: number; z: number; model: ModelId }[], plants?: Clutter, parkPieces = layOutParks(world).pieces): Place | null {
  const school = world.pois.find((p) => p.kind === 'school' && p.name === schoolName);
  if (!school) return null;
  const middle = (ring: { x: number; z: number }[]) => ({
    x: ring.reduce((t, p) => t + p.x, 0) / ring.length,
    z: ring.reduce((t, p) => t + p.z, 0) / ring.length,
  });
  const fields = world.parks.pitches
    .map((p) => ({ ring: p.ring, mid: middle(p.ring) }))
    .filter((f) => f.ring.length >= 3 && Math.hypot(f.mid.x - school.x, f.mid.z - school.z) < 150)
    .sort((a, b) => Math.hypot(a.mid.x - school.x, a.mid.z - school.z) - Math.hypot(b.mid.x - school.x, b.mid.z - school.z));
  const field = fields[0];
  if (!field) return null;
  const ring = field.ring;
  const rotor = specs.md500.wingspan / 2;
  // The field's own equipment, and anything else of the parks' standing on it.
  const pieces = parkPieces.filter((q) => Math.hypot(q.x - field.mid.x, q.z - field.mid.z) < 80);
  const minX = Math.min(...ring.map((p) => p.x)),
    maxX = Math.max(...ring.map((p) => p.x)),
    minZ = Math.min(...ring.map((p) => p.z)),
    maxZ = Math.max(...ring.map((p) => p.z));
  let best: Place | null = null,
    nearest = Infinity;
  for (let x = minX; x <= maxX; x += 1)
    for (let z = minZ; z <= maxZ; z += 1) {
      const d = Math.hypot(x - field.mid.x, z - field.mid.z);
      if (d >= nearest) continue;
      const y = world.ground(x, z, 1e4).y;
      if (y < world.waterLevel + 0.5) continue;
      let ok = true,
        lo = y,
        hi = y;
      for (let k = 0; k < 16 && ok; k++) {
        const px = x + Math.cos((k * Math.PI) / 8) * rotor,
          pz = z + Math.sin((k * Math.PI) / 8) * rotor;
        if (!pointInRing(ring, px, pz)) ok = false;
        const g = world.ground(px, pz, 1e4).y;
        lo = Math.min(lo, g);
        hi = Math.max(hi, g);
      }
      if (!ok || hi - lo > 0.3) continue;
      if (pieces.some((q) => Math.hypot(q.x - x, q.z - z) < rotor + 2)) continue;
      if (taken.some((t) => Math.hypot(t.x - x, t.z - z) < reach(t.model) + rotor + 2)) continue;
      if (world.roadAt(x, z) || world.solid(x, z, rotor, y + 0.2, y + 3) || plants?.clutter(x, z, rotor + 0.5)) continue;
      best = { x, z, yaw: Math.atan2(x - school.x, z - school.z) };
      nearest = d;
    }
  return best;
}

/** Lat/lon to world meters, as the map build projects them. */
const projected = (lat: number, lon: number) => ({
  x: (lon + 122.54801) * (Math.PI / 180) * 6378137 * Math.cos(37.90649 * (Math.PI / 180)),
  z: -(lat - 37.90649) * (Math.PI / 180) * 6378137,
});

/**
 * Aircraft around town (specs/05-flight.md#aircraft-around-town): where each stands ready,
 * the place's coordinates, and how far from them it may be. With `stand`, the aircraft stands
 * as near that spot as there's room, still facing the place; with `longestLane`, a gyrocopter
 * faces along the longest takeoff lane open from there.
 */
export const townAircraft: {
  place: string;
  near: { x: number; z: number };
  within: number;
  aircraft: [string, ModelId][];
  stand?: { x: number; z: number };
  longestLane?: boolean;
}[] = [
  { place: 'Boyle Park', near: projected(37.905204, -122.53819), within: 150, aircraft: [['boyle-heli', 'md500']] },
  {
    place: 'the community center',
    near: projected(37.8987822, -122.527883),
    within: 400,
    aircraft: [
      ['community-gyro', 'gyro'],
      ['community-apache', 'apache'],
      ['community-heli', 'md500'],
    ],
  },
  {
    place: 'Fort Baker',
    near: projected(37.837055, -122.479662),
    within: 400,
    aircraft: [
      ['fort-gyro', 'gyro'],
      ['fort-apache', 'apache'],
      ['fort-heli', 'md500'],
    ],
  },
  { place: 'Old Mill Elementary', near: projected(37.906137, -122.552533), within: 60, aircraft: [['oldmill-heli', 'md500']] },
  // Hawk Hill's ride is a helicopter on the summit, not a car.
  { place: 'Hawk Hill', near: projected(37.88359183428171, -122.53014940189036), within: 80, aircraft: [['hawk-hill-heli', 'md500']] },
  // On the open ground south of the school's grove, not in it.
  { place: 'Redwood High School', near: projected(37.9381, -122.5242), within: 250, aircraft: [['redwood-heli', 'md500']], stand: projected(37.93731, -122.5242) },
  // At the north end of the park's east field, facing down its length for a long takeoff run.
  {
    place: 'Corte Madera Town Park',
    near: projected(37.92698, -122.52454),
    within: 200,
    aircraft: [['corte-madera-gyro', 'gyro']],
    stand: projected(37.92783, -122.52295),
    longestLane: true,
  },
];

/**
 * The aircraft on the bluff by Duxbury Point Light (specs/05-flight.md#aircraft-around-town),
 * within `within` m of its pad's middle: the map has the pad, so they aren't in the table above.
 * Each stands as near as there's room to its `aim`, m from the pad's middle toward the sea and
 * across it (along (−seaward.z, seaward.x), the side Lighthouse Road leaves by), facing the
 * tower; or, with none, to where you arrive.
 */
export const lighthouseAircraft: { within: number; aircraft: [string, ModelId, { seaward: number; across: number } | null][] } = {
  within: 250,
  aircraft: [
    ['duxbury-gyro', 'gyro', null],
    // Out on the grass halfway between Lighthouse Road and the cliff's edge, clear of the pad.
    ['duxbury-apache', 'apache', { seaward: 14, across: 40 }],
  ],
};

/** A jet pack rack: the room it takes, m, and Swift stands this far from the airfield's toward where you arrive. */
export const jetpackRackRules = { room: 1.5, swift: 3 };

/**
 * The jet pack racks around town (specs/43-flight-challenges.md#the-jet-pack), besides the
 * airfield's: each stands on open ground within `within` m of its place.
 */
export const jetpackPlaces: { name: string; near: { x: number; z: number }; within: number }[] = (
  [
    ['Downtown', 37.90649, -122.54801, 100],
    ['Old Mill Elementary', 37.90612, -122.55294, 100],
    ['Edna Maguire Elementary', 37.90836, -122.52449, 100],
    ['Tam Valley Elementary', 37.87425, -122.5276, 100],
    ['Strawberry Point School', 37.89634, -122.50396, 100],
    ['Mill Valley Middle School', 37.89723, -122.5282, 100],
    ['Tamalpais High School', 37.89207, -122.53035, 100],
    ['Sycamore Park', 37.8971, -122.53392, 100],
    ['Boyle Park', 37.90529, -122.53886, 150],
    ['Horse Hill', 37.91405, -122.5167, 80],
    ['Angel Island', 37.86153, -122.43095, 80],
    ['Hawk Hill', 37.88359, -122.53015, 80],
    ['Gardner Lookout', 37.92904, -122.57772, 80],
  ] as const
).map(([name, lat, lon, within]) => ({ name, near: projected(lat, lon), within }));

/**
 * Where things stand around the arrival at Richardson Bay Airfield's apron, spread out so
 * there's room where you arrive (specs/43-flight-challenges.md#the-airfields-apron): `t`
 * meters along the apron from its middle and `depth` in from its runway-side edge.
 */
const apronPlan = {
  gyro: { t: -12, depth: 12 },
  rack: { t: 12, depth: 12 },
  // The Humvees fill the gap between the SUV and MD 500 (airfieldMilitarySpots).
  suv: { t: 9, depth: 55 },
  heli: { t: 33, depth: 55 },
  transporter: { t: -16, depth: 65, along: true },
};

/** Face the runway, except for the rig parked parallel to the back edge. */
function apronSpot(field: Airfield, { t, depth, along }: { t: number; depth: number; along?: boolean }): Place {
  const frame = baseFrame(field);
  const edge = frame.local((field.apron[0].x + field.apron[1].x) / 2, (field.apron[0].z + field.apron[1].z) / 2).s;
  return { ...frame.world(t, edge + depth), yaw: along ? Math.atan2(-frame.u.x, -frame.u.z) : frame.facing };
}

/**
 * A gyrocopter's takeoff lane: at least this long, and level within `rise` of its start. The
 * longest lane a gyrocopter can be given is measured out to `longest`.
 */
const laneRules = { length: 120, longest: 300, rise: 1.5, step: 5 };

/**
 * Open, level ground for an aircraft near `near`, within `within` m: its whole reach over
 * ground level within 0.4 m and above the water, off the roads and runways, clear of
 * buildings, trees, park equipment, the `keepOut` circles (landing targets) and every `taken`
 * vehicle's reach by 2 m. The nearest such spot, facing `near`; with `lane`, facing along a
 * level, open lane that long (for a gyrocopter's takeoff run): with `'longest'`, the longest
 * such lane from there. `open`, if given, must also pass
 * for the spot (by its reach and 2 m) and the lane, for what the world doesn't see as solid.
 * Null if there's none.
 */
export function aircraftSpot(
  world: MillValley,
  model: ModelId | number,
  near: { x: number; z: number },
  within: number,
  taken: { x: number; z: number; model: ModelId }[],
  keepOut: { x: number; z: number; radius: number }[],
  pieces: { x: number; z: number }[],
  plants?: Clutter,
  lane: boolean | 'longest' = false,
  open?: (x: number, z: number, margin: number) => boolean,
): Place | null {
  const R = typeof model === 'number' ? model : reach(model);
  const clear = (x: number, z: number, y: number, r: number) => !world.solid(x, z, r, y + 0.2, y + 3) && !plants?.clutter(x, z, r) && (!open || open(x, z, r));
  /** How far the lane from (x, z, ground y) runs level, dry and open along `yaw`, up to `max` m. */
  const laneLength = (x: number, z: number, y: number, yaw: number, max: number) => {
    const fx = -Math.sin(yaw),
      fz = -Math.cos(yaw);
    for (let d = laneRules.step; d <= max; d += laneRules.step)
      for (const side of [-R, 0, R]) {
        const px = x + fx * d + fz * side,
          pz = z + fz * d - fx * side;
        const g = world.ground(px, pz, 1e4).y;
        if (Math.abs(g - y) > laneRules.rise || g < world.waterLevel + 0.3) return d - laneRules.step;
        if (!clear(px, pz, g, 1.5) || world.onRunway(px, pz) || taken.some((t) => Math.hypot(t.x - px, t.z - pz) < reach(t.model) + 1)) return d - laneRules.step;
      }
    return max;
  };
  /** A heading along which the lane from (x, z) is level and open: the first round from north, or the longest. Null if none. */
  const laneFrom = (x: number, z: number, y: number) => {
    let best: { yaw: number; length: number } | null = null;
    for (let k = 0; k < 24; k++) {
      const yaw = (k / 24) * Math.PI * 2;
      const length = laneLength(x, z, y, yaw, lane === 'longest' ? laneRules.longest : laneRules.length);
      if (length < laneRules.length) continue;
      if (lane !== 'longest') return yaw;
      if (!best || length > best.length) best = { yaw, length };
    }
    return best?.yaw ?? null;
  };
  for (let r = 0; r <= within; r += 2) {
    const count = Math.max(1, Math.ceil((2 * Math.PI * r) / 2));
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2;
      const x = near.x + Math.cos(a) * r,
        z = near.z + Math.sin(a) * r;
      const y = world.ground(x, z, 1e4).y;
      if (y < world.waterLevel + 0.5 || world.roadAt(x, z) || world.onDeck(x, z, R + 1) || world.onRunway(x, z)) continue;
      if (taken.some((t) => Math.hypot(t.x - x, t.z - z) < reach(t.model) + R + 2.5)) continue;
      if (keepOut.some((o) => Math.hypot(o.x - x, o.z - z) < o.radius + R + 1)) continue;
      if (pieces.some((q) => Math.hypot(q.x - x, q.z - z) < R + 1.5)) continue;
      let ok = true;
      for (let s = 0; s < 16 && ok; s++) {
        const px = x + Math.cos((s * Math.PI) / 8) * R,
          pz = z + Math.sin((s * Math.PI) / 8) * R;
        if (Math.abs(world.ground(px, pz, 1e4).y - y) > 0.2 || world.roadAt(px, pz)) ok = false;
      }
      if (!ok || !clear(x, z, y, R + 0.5) || (open && !open(x, z, R + 2))) continue;
      if (lane) {
        const yaw = laneFrom(x, z, y);
        if (yaw !== null) return { x, z, yaw };
        continue;
      }
      return { x, z, yaw: Math.atan2(x - near.x, z - near.z) };
    }
  }
  return null;
}

/** Who's parked in Hero Headquarters' garage, and in which of its bays (by `heroHQBays` order). */
export const hqGarageCars: [string, ModelId, number][] = [
  ['hq-suv', 'suv', 20],
  ['hq-coupe', 'coupe', 24],
];

export function millValleyLayout(world: MillValley, plants?: Clutter): Layout {
  const base = world.airfields.find((f) => f.military);
  // At the air base you arrive by its Humvees and tanks rather than at the gate the map was built with.
  const p = { ...world.places, airstrips: world.places.airstrips.map((s) => (base && s.name === base.name ? { ...s, arrival: baseArrival(base) } : s)) };
  const L = world.raceLength;
  world.mud = [[mudFractions[0] * L, mudFractions[1] * L]];
  const t = world.terrain;
  const vehicles: ParkingSpot[] = [
    { id: 'mine', model: 'maluch', ...p.maluch },
    { id: 'pickup', model: 'pickup', ...p.trailhead },
    { id: 'plane', model: 'plane', ...p.aircraft[0] },
    { id: 'jet', model: 'jet', ...p.aircraft[1] },
    // The Hercules, past the Cessna along the apron, wingtips well clear: Tanker 122, the Cal Fire
    // C-130 (specs/27-cargo-plane.md), in Spooky's old place. Its id stays 'cargo', as Jo's drops
    // and saved places know it.
    { id: 'cargo', model: 'tanker', ...beyond(p.aircraft[0], p.aircraft[1], -37) },
    ...passengerCars.map((model, i) => ({ id: model, model, ...p.parking[i % p.parking.length] })),
  ];
  // An off-roader beside Horse Hill's stable (specs/44-horses.md#the-stable).
  if (world.stable) vehicles.push({ id: 'stable-car', model: 'offroad', ...world.stable.parking });
  // An SUV and a coupe in Hero Headquarters' garage, nosed into their bays (specs/53-hero-headquarters.md#garage-44-m).
  if (world.hq) {
    const bays = heroHQBays();
    for (const [id, model, k] of hqGarageCars) {
      const b = bays[k];
      vehicles.push({ id, model, x: world.hq.x + b.x, z: world.hq.z + b.z, y: world.hq.plaza + heroHQRules.garage.floor, yaw: b.noseZ < 0 ? 0 : Math.PI });
    }
    // Two F-16s in their bays on the apron and two Apaches on the helipad, 440 m up (specs/53-hero-headquarters.md#aircraft-level-440-m).
    const { f16, apache } = heroHQAircraft();
    const up = (kind: 'f16' | 'apache', p: { x: number; y: number; z: number; yaw: number }, i: number): ParkingSpot => ({ id: `hq-${kind}-${i}`, model: kind, x: world.hq!.x + p.x, z: world.hq!.z + p.z, y: world.hq!.plaza + p.y, yaw: p.yaw });
    vehicles.push(...f16.map((p, i) => up('f16', p, i)), ...apache.map((p, i) => up('apache', p, i)));
  }
  // Two off-roaders on Bald Hill, among its wild dinosaurs (specs/45-mesozoic-mountain.md#bald-hills-wild-dinosaurs):
  // on the east shore across the water from Phoenix Landing and by the houses at the north-east end, facing up the hill.
  if (world.ground(baldHillSummit.x, baldHillSummit.z, 1e4).y > world.waterLevel + 100)
    baldHillCars.forEach((near, i) => {
      const spot = carSpot(world, { ...near, yaw: 0 }, vehicles, [], plants, 'offroad');
      if (spot) vehicles.push({ id: `bald-hill-${i ? 'north' : 'landing'}`, model: 'offroad', x: spot.x, z: spot.z, yaw: Math.atan2(spot.x - baldHillSummit.x, spot.z - baldHillSummit.z) });
    });
  // Bikes: downtown by the start, at the trailhead, and outside the motorcycle shop.
  const shop = world.pois.find((poi) => poi.kind === 'motorcycle') ?? p.start;
  // A Cessna on each of the other airfields' aprons.
  p.airstrips.forEach((strip, i) => strip.aircraft.forEach((spot, j) => vehicles.push({ id: `strip-${i}-plane-${j}`, model: 'plane', ...spot })));
  // The air base's Humvees and tanks, in front of its motor pool.
  for (const field of world.airfields) if (field.military) vehicles.push(...militaryVehicleSpots(field));
  // A detachment from the base at Richardson Bay: two F-16s, two Apaches and two Humvees.
  const richardson = world.airfields.find((f) => !f.military);
  if (richardson && base) vehicles.push(...airfieldMilitarySpots(richardson));
  // An MD 500 helicopter on each civilian airfield's apron.
  world.airfields.forEach((field, i) => {
    if (field.military) return;
    const spot = field === richardson ? apronSpot(field, apronPlan.heli) : heliSpot(world, field, vehicles);
    if (spot) vehicles.push({ id: i ? `strip-${i - 1}-heli` : 'heli', model: 'md500', ...spot });
  });
  // The gyrocopter on Richardson Bay's apron, its way across to the runway clear (specs/43-flight-challenges.md#the-gyrocopter).
  if (richardson) vehicles.push({ id: 'gyro', model: 'gyro', ...apronSpot(richardson, apronPlan.gyro) });
  // The seaplane base: a dock out into the bay's channel, the Beaver and Super Cub moored at it.
  const roadNear = (x: number, z: number) => {
    for (let r = 0; r <= mooringRules.roadReach; r += 8)
      for (let k = 0; k < Math.max(1, r); k++) {
        const a = (k / Math.max(1, r)) * 2 * Math.PI;
        const px = x + Math.cos(a) * r,
          pz = z + Math.sin(a) * r;
        if (world.roadAt(px, pz)) return { x: px, z: pz };
      }
    return null;
  };
  const sea = seaplaneBase(world, seaplaneAnchor, roadNear);
  // The second, at Phoenix Landing on Phoenix Inlet, beside its marina (specs/40-watercraft.md#phoenix-landing).
  const phoenix = seaplaneBase(world, phoenixSeaplane, roadNear);
  // The marinas: a dock at each, its boats moored along it (specs/40-watercraft.md#where-they-are).
  const harbors = marinas.flatMap((m) => {
    const dock = marinaDock(world, m);
    return dock ? [dock] : [];
  });
  world.docks = [...(sea ? [sea.dock, ...sea.fingers] : []), ...harbors.map((h) => h.dock), ...(phoenix ? [phoenix.dock, ...phoenix.fingers] : [])];
  if (sea) vehicles.push({ id: 'beaver', model: 'beaver', ...sea.spots.beaver }, { id: 'cub', model: 'cub', ...sea.spots.cub });
  if (phoenix) vehicles.push({ id: 'phoenix-beaver', model: 'beaver', ...phoenix.spots.beaver }, { id: 'phoenix-cub', model: 'cub', ...phoenix.spots.cub });
  harbors.forEach((h, i) => h.spots.forEach((spot) => vehicles.push({ id: `marina-${i}-${spot.model}`, model: spot.model, x: spot.x, z: spot.z, yaw: spot.yaw })));
  // Sailboats at anchor out in the bay, clear of the docks.
  anchorages(world, world.docks, world.airfield.centerline).forEach((a, i) => vehicles.push({ id: `anchored-${i}`, model: 'sloop', ...a }));
  const hawkHill = hilltop(37.88359183428171, -122.53014940189036);
  // Gardner Lookout on the East Peak: the hang glider waits at the top of its east launch.
  const lookout = world.lookout;
  if (lookout) vehicles.push({ id: 'glider', model: 'glider', x: lookout.east.x, z: lookout.east.z, yaw: lookout.east.yaw });
  // And another at the top of Mayor's Lookout's launch (specs/43-flight-challenges.md#more-launches).
  const mayors = world.mayorsLaunch;
  if (mayors) vehicles.push({ id: 'mayor-glider', model: 'glider', x: mayors.x, z: mayors.z, yaw: mayors.yaw });
  const arrivals = [p.start, offset(p.trailhead, 3.2), offset(p.aircraft[1], -2.6), p.school, hawkHill, ...(lookout ? [lookout.arrival] : []), ...p.towns, ...p.airstrips.map((s) => s.arrival), ...(sea ? [sea.arrival] : []), ...(phoenix ? [phoenix.arrival] : []), ...harbors.map((h) => h.arrival)];
  // One more car in each town, and at each of the other airfields.
  for (const [i, town] of p.towns.entries()) {
    const id = `town-${i}`;
    const spot = carSpot(world, town, vehicles, arrivals, plants);
    if (spot) vehicles.push({ id, model: townCars[i % townCars.length], ...spot });
  }
  // Two police cruisers outside the Mill Valley Police Department.
  const station = policeStation(world);
  if (station)
    for (let i = 0; i < 2; i++) {
      const spot = carSpot(world, station.door, vehicles, [...arrivals, ...station.posts], plants);
      if (spot) vehicles.push({ id: `police-${i}`, model: 'police', ...spot });
    }
  // The fire engine at the fire station nearest downtown (specs/42-jobs.md#fires).
  const fireStation = downtownFireStation(world);
  if (fireStation) {
    const spot = carSpot(world, { x: fireStation.x, z: fireStation.z, yaw: 0 }, vehicles, arrivals, plants, 'fireEngine');
    if (spot) vehicles.push({ id: 'fire-engine', model: 'fireEngine', ...spot });
  }
  // The wildland engine at Throckmorton Ridge, along the station's west wall (specs/42-jobs.md#wildfires).
  const ridge = throckmortonStation(world);
  const crew = ridgeCrew(world);
  if (crew) vehicles.push({ id: 'wildland-engine', model: 'wildland', ...crew.engine });
  else if (ridge) {
    const spot = carSpot(world, { x: ridge.x, z: ridge.z, yaw: 0 }, vehicles, arrivals, plants, 'wildland');
    if (spot) vehicles.push({ id: 'wildland-engine', model: 'wildland', ...spot });
  }
  // And the station's armor: a Humvee and a tank.
  if (station)
    for (const model of ['humvee', 'tank'] as const) {
      const spot = carSpot(world, station.door, vehicles, [...arrivals, ...station.posts], plants, model);
      if (spot) vehicles.push({ id: `police-${model}`, model, ...spot });
    }
  for (const [i, strip] of p.airstrips.entries()) {
    // The base's Humvees are the car waiting there.
    if (strip.name === base?.name) continue;
    const spot = carSpot(world, strip.arrival, vehicles, arrivals, plants);
    if (spot) vehicles.push({ id: `strip-${i}-car`, model: 'hatchback', ...spot });
  }
  // And a car on the shore by the seaplane dock.
  if (sea) {
    const near = sea.road ? { ...sea.road, yaw: 0 } : sea.arrival;
    const spot = carSpot(world, sea.arrival, vehicles, arrivals, plants) ?? carSpot(world, near, vehicles, arrivals, plants);
    if (spot) vehicles.push({ id: 'seaplane-car', model: 'hatchback', ...spot });
  }
  // And one in Phoenix Landing's car park.
  if (phoenix) {
    const spot = carSpot(world, { ...phoenixLanding, yaw: 0 }, vehicles, arrivals, plants);
    if (spot) vehicles.push({ id: 'phoenix-landing-car', model: 'offroad', ...spot });
  }
  // A car waits at the airfield and at the school too, so every start has one. The airfield's
  // waits at the back of the apron, out of the way.
  for (const [id, spot] of [
    ['suv', richardson ? apronSpot(richardson, apronPlan.suv) : carSpot(world, arrivals[2], vehicles.filter((v) => v.id !== 'suv'), arrivals, plants)],
    ['compact', carSpot(world, p.school, vehicles.filter((v) => v.id !== 'compact'), arrivals, plants)],
  ] as [ModelId, Place | null][]) {
    const v = vehicles.find((v) => v.id === id);
    if (spot && v) Object.assign(v, spot, { y: undefined });
  }
  // The parks' equipment, which parked aircraft keep clear of.
  const pieces = layOutParks(world).pieces;
  // And an MD 500 out on the school's ball field.
  {
    const spot = schoolHeliSpot(world, vehicles, plants, pieces);
    if (spot) vehicles.push({ id: 'school-heli', model: 'md500', ...spot });
  }
  for (const [models, near] of [
    [['bmx', 'roadBike', 'scooter'], p.start],
    [['mountainBike', 'dirtBike'], p.trailhead],
    [['sportBike', 'cruiser'], shop],
  ] as [ModelId[], { x: number; z: number; yaw?: number }][]) {
    const spots = bikeSpots(world, near, models.length, vehicles, near.yaw ?? 0, arrivals, plants);
    models.forEach((model, i) => spots[i] && vehicles.push({ id: model, model, ...spots[i] }));
  }
  // Two mountain bikes at the foot of the Canopy Line Trail, near the landing deck, for the ride
  // back up (specs/55-muir-woods.md#the-course): off the deck, pointing up the trail.
  {
    const woods = world.muirWoods;
    const course = woods?.course;
    const trail = woods?.canopyTrail ?? [];
    if (course && trail.length >= 2) {
      const landing = course.decks[course.decks.length - 1];
      const up = Math.atan2(-(trail[1].x - trail[0].x), -(trail[1].z - trail[0].z));
      const spots = bikeSpots(world, trail[0], 6, vehicles, up, arrivals, plants).filter((p) => !course.onDeck(landing, p.x, p.z, 1.5) && Math.hypot(p.x - trail[0].x, p.z - trail[0].z) < 10);
      spots.slice(0, 2).forEach((spot, i) => vehicles.push({ id: `canopy-bike-${i + 1}`, model: 'mountainBike', ...spot }));
    }
  }
  // The RS Wagon waits downtown, off the street near where you start (or by a curb spot), clear of the bikes.
  for (const near of [p.start, ...p.parking]) {
    const spot = carSpot(world, near, vehicles, arrivals, plants);
    if (!spot) continue;
    vehicles.push({ id: 'rs6', model: 'rs6', ...spot });
    break;
  }
  // The RS Tron waits at the Old Railroad Grade trailhead, beside the trail pickup (specs/51-rs-tron.md).
  // Facing as near the trailhead as it can with a clear run of 12 m ahead: no tree, building or
  // railing to ride into. (Straight at it, the fire road's little bridge is mostly in the way.)
  {
    const t = p.trailhead;
    const clear = (x: number, z: number, heading: number) => {
      for (let s = 1; s <= 12; s += 0.5) {
        const px = x + Math.sin(heading) * s,
          pz = z + Math.cos(heading) * s,
          y = world.ground(px, pz, 1e4).y;
        if (world.solid(px, pz, 0.7, y + 0.3, y + 1.4) || plants?.clutter(px, pz, 0.7)) return false;
      }
      return true;
    };
    let heading = 0;
    const clearRun = (x: number, z: number) => {
      const toward = Math.atan2(t.x - x, t.z - z);
      // Straight at the trailhead first, then turning away from it a sixteenth of a turn at a time.
      for (let k = 0; k <= 8; k++)
        for (const side of k && k < 8 ? [1, -1] : [1]) {
          heading = toward + (side * k * Math.PI) / 8;
          if (clear(x, z, heading)) return true;
        }
      return false;
    };
    const spot = carSpot(world, t, vehicles, arrivals, plants, 'rstron', clearRun);
    // A vehicle's yaw points back from its nose.
    if (spot) vehicles.push({ id: 'rstron', model: 'rstron', ...spot, yaw: heading + Math.PI });
  }
  // Aircraft around town and the jet pack racks, clear of the challenges' landing targets and where you arrive.
  const keepOut = [
    ...flightCourses(world, lookout).flatMap((c) => (c.target ? [{ x: c.target.x, z: c.target.z, radius: c.target.radius + 10 }] : [])),
    ...arrivals.map((a) => ({ x: a.x, z: a.z, radius: 4 })),
  ];
  for (const town of townAircraft)
    for (const [id, model] of town.aircraft) {
      const gyro = model === 'gyro';
      const lane = gyro && town.longestLane ? 'longest' : gyro;
      const from = town.stand ?? town.near;
      const within = town.stand ? town.within - Math.hypot(town.stand.x - town.near.x, town.stand.z - town.near.z) : town.within;
      const spot = aircraftSpot(world, model, from, within, vehicles, keepOut, pieces, plants, lane);
      // From a stand, still facing the place, unless along its takeoff lane.
      if (spot) vehicles.push({ id, model, ...spot, yaw: town.stand && !gyro ? Math.atan2(spot.x - town.near.x, spot.z - town.near.z) : spot.yaw });
    }
  // Mesozoic Mountain's vehicles (specs/45-mesozoic-mountain.md#vehicles): tour cars and a
  // ranger truck at the landing; at each garrison a park helicopter and both trucks.
  const park = world.mesozoic;
  if (park) {
    const wait = (id: string, model: ModelId, near: { x: number; z: number }, paint: number, keep: { x: number; z: number }[] = []) => {
      // Near there, or failing that a little to one side.
      for (const [dx, dz] of [[0, 0], [20, 0], [0, 20], [20, 20], [-20, 20]]) {
        const spot = carSpot(world, { x: near.x + dx, z: near.z + dz, yaw: 0 }, vehicles, [...arrivals, ...keep], plants, model);
        if (spot) return void vehicles.push({ id, model, ...spot, paint });
      }
    };
    const { landing } = mesozoicRules;
    wait('park-tour-0', 'suv', landing, parkPaint.tour);
    wait('park-tour-1', 'suv', landing, parkPaint.tour);
    wait('park-ranger-0', 'offroad', landing, parkPaint.ranger);
    park.helipads.forEach((pad, i) => {
      vehicles.push({ id: `park-heli-${i}`, model: 'md500', x: pad.x, z: pad.z, yaw: pad.yaw });
      // Off the helipad and clear of the tower.
      const keep = [pad, park.watchtowers[i], ...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => ({ x: pad.x + Math.cos((k * Math.PI) / 4) * 7, z: pad.z + Math.sin((k * Math.PI) / 4) * 7 }))];
      wait(`park-ranger-${i + 1}`, 'offroad', { x: pad.x - 14, z: pad.z - 18 }, parkPaint.ranger, keep);
      wait(`park-rescue-${i}`, 'humvee', { x: pad.x, z: pad.z - 20 }, parkPaint.ranger, keep);
    });
    // Spares, so a wrecked car is never far from another: a tour car outside each ranger hut with
    // no park vehicle near, then a ranger truck pulled over beside Perimeter Road wherever there's
    // none within `road`. Off the road, out of the paddocks, clear of the story's set pieces.
    const spare = sparePlan;
    const pieces = [storySpots.tree, storySpots.fork, storySpots.kill, storySpots.generator, park.gate];
    const clear = (x: number, z: number) =>
      park.paddocks.every((q) => Math.hypot(x - q.x, z - q.z) > q.radius * 1.08 + spare.paddock) &&
      pieces.every((q) => Math.hypot(x - q.x, z - q.z) > spare.pieces) &&
      park.huts.every((h) => Math.hypot(x - h.x, z - h.z) > spare.hut);
    const parkCars = () => vehicles.filter((v) => specs[v.model].kind === 'car' && onIsland(v.x, v.z));
    const near = (q: { x: number; z: number }, r: number) => parkCars().some((v) => Math.hypot(v.x - q.x, v.z - q.z) < r);
    park.huts.forEach((h, i) => {
      if (near(h, spare.byHut)) return;
      // In front of its door, toward the road it faces.
      const door = { x: h.x - Math.sin(h.yaw) * spare.door, z: h.z - Math.cos(h.yaw) * spare.door, yaw: 0 };
      const spot = carSpot(world, door, vehicles, arrivals, plants, 'suv', clear);
      if (spot && Math.hypot(spot.x - h.x, spot.z - h.z) < spare.byHut) vehicles.push({ id: `park-spare-hut-${i}`, model: 'suv', ...spot, paint: parkPaint.tour });
    });
    let k = 0;
    for (const e of world.edges) {
      if (e.name !== 'Perimeter Road') continue;
      for (let i = 1; i < e.points.length; i++) {
        const a = e.points[i - 1],
          b = e.points[i];
        const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / spare.step);
        for (let j = 0; j <= n; j++) {
          const q = { x: a.x + ((b.x - a.x) * j) / n, z: a.z + ((b.z - a.z) * j) / n, yaw: 0 };
          if (!onIsland(q.x, q.z) || near(q, spare.road)) continue;
          const spot = carSpot(world, q, vehicles, arrivals, plants, 'offroad', clear);
          if (spot && Math.hypot(spot.x - q.x, spot.z - q.z) < spare.off) vehicles.push({ id: `park-spare-road-${k++}`, model: 'offroad', ...spot, paint: parkPaint.ranger });
        }
      }
    }
    // The island's one powerful vehicle, kept back until the story earns it.
    vehicles.push({ id: 'park-apache', model: 'apache', ...storySpots.apache, yaw: 0 });
  }
  // More places to jump to, with what's parked at them (specs/13-navigation.md#places).
  const destinations = addDestinations(world, vehicles, arrivals, pieces, plants, { carSpot });
  keepOut.push(...destinations.map((d) => ({ x: d.place.x, z: d.place.z, radius: 4 })));
  // Duxbury Point Light's RS Tron (specs/51-rs-tron.md#where-it-is), gyrocopter and Apache,
  // after its place and car, clear of the tower and the keeper's cottage, which the layout
  // doesn't see as solid.
  if (world.lighthouse) {
    const pad = world.lighthouse;
    const light = lighthouseLayout(pad, (x, z) => t.heightAt(x, z));
    const open = (x: number, z: number, margin: number) => lighthouseClear(light, x, z, margin);
    const tron = carSpot(world, { x: pad.x, z: pad.z, yaw: 0 }, vehicles, arrivals, plants, 'rstron', (x, z) => open(x, z, 3.5));
    if (tron) vehicles.push({ id: 'duxbury-rstron', model: 'rstron', ...tron });
    const arrival = destinations.find((d) => d.name === pad.name)?.place ?? pad;
    const { seaward: s } = light;
    for (const [id, model, aim] of lighthouseAircraft.aircraft) {
      const near = aim ? { x: pad.x + s.x * aim.seaward - s.z * aim.across, z: pad.z + s.z * aim.seaward + s.x * aim.across } : arrival;
      const spot = aircraftSpot(world, model, near, lighthouseAircraft.within, vehicles, keepOut, pieces, plants, model === 'gyro', open);
      // Facing the tower (forward is (−sin yaw, −cos yaw)), or as the search left it.
      if (spot) vehicles.push({ id, model, ...spot, yaw: aim ? Math.atan2(spot.x - light.tower.x, spot.z - light.tower.z) : spot.yaw });
    }
  }
  // The jet pack racks (specs/43-flight-challenges.md#the-jet-pack): Richardson Bay's on the
  // apron, then one near each place, clear of the street furniture too.
  const racks: JetpackRack[] = [];
  if (richardson) {
    // Facing where you arrive.
    const at = apronSpot(richardson, apronPlan.rack),
      arrival = offset(p.aircraft[1], -2.6);
    racks.push({ name: 'Richardson Bay Airfield', ...at, yaw: Math.atan2(at.x - arrival.x, at.z - arrival.z) });
  }
  const furniture = [...streetlightSpots(world), ...shopSpots(world), ...garageSpots(world).map((g) => g.sign)];
  for (const place of jetpackPlaces) {
    // Only what's near enough to be in the way, so the search stays quick.
    const near = [...pieces, ...furniture].filter((q) => Math.hypot(q.x - place.near.x, q.z - place.near.z) < place.within + 10);
    const spot = aircraftSpot(world, jetpackRackRules.room, place.near, place.within, vehicles, keepOut, near, plants);
    if (spot) racks.push({ name: place.name, ...spot });
  }
  // A car by each time trial's gate (specs/46-activities-tab.md#where-you-land). Last, so
  // nothing else parks differently for it.
  for (const car of trialCars(world, (near, ok) => carSpot(world, near, vehicles, arrivals, plants, undefined, ok), vehicles, plants)) vehicles.push(car);
  // Porsche Marin's sports cars and RS Trons, on the lawn by its showroom (specs/28-parked-cars.md#the-dealers-lot),
  // clear of the garage pads.
  vehicles.push(...dealerLotSpots(world, vehicles, plants, garageSpots(world)));
  // Behind the flight line, parallel to the rear edge of the apron.
  const hauler = richardson && apronSpot(richardson, apronPlan.transporter);
  const course = world.lagunitas;
  if (course) {
    vehicles.push({ id: 'ridge-sport', model: 'sport', ...course.car });
    vehicles.push({ id: 'ridge-van', model: 'minivan', x: -5643, z: -4076, yaw: -Math.PI / 2, paint: 0xebe9d8 });
    for (const b of course.bikes) vehicles.push({ ...b, model: 'dirtBike', paint: 0x13877f });
    // Leave one bay per team open. The service trucks behind the bays
    // face away from each other so both can pull straight out.
    const park = (id: string, model: ModelId, s: number, d: number, turn: number, team: number) => {
      const p = course.lap.at(s, d);
      vehicles.push({ id: 'ridge-team-' + id, model, ...p, yaw: p.yaw + turn, paint: teamColors[team] });
    };
    const cars: ModelId[] = ['coupe', 'sport', 'hatchback', 'sport', 'coupe', 'rs6'];
    cars.forEach((model, i) => park('garage-' + (2 * i + 2), model, 515 + 20 * i, 27, Math.PI / 2, i));
    park('hauler-1', 'transporter', 540, 39, Math.PI, 0);
    park('hauler-2', 'transporter', 594, 39, 0, 1);
    park('pickup-1', 'pickup', 470, 28, Math.PI / 2, 2);
    park('pickup-2', 'pickup', 630, 28, Math.PI / 2, 3);
  }
  if (hauler) vehicles.push({ id: 'transporter', model: 'transporter', ...hauler });
  return {
    start: p.start,
    vehicles,
    yours: 'mine',
    onRunway: (x, z) => world.onRunway(x, z),
    bounds: { minX: t.minX + 20, maxX: t.maxX - 20, minZ: t.minZ + 20, maxZ: t.maxZ - 20 },
    places: [
      { name: 'Downtown Mill Valley', place: p.start },
      // Land beside the race pickup's door, and by the Iskra's cockpit step: 3 m ahead of the
      // jet's middle, clear of its wing, which stands at waist height.
      { name: 'Old Railroad Grade', place: offset(p.trailhead, 3.2) },
      { name: 'Richardson Bay Airfield', place: forward(offset(p.aircraft[1], -2.6), 3) },
      { name: 'Tam Valley Elementary', place: p.school },
      { name: 'Hawk Hill', place: hawkHill },
      // Gardner Lookout, on Mt. Tam's East Peak.
      ...(lookout ? [{ name: 'Mt. Tam Peak', place: lookout.arrival }] : []),
      ...p.towns.map((t) => ({ name: t.name, place: t })),
      ...p.airstrips.map((s) => ({ name: s.name, place: s.arrival })),
      ...(sea ? [{ name: 'Manzanita Seaplane Base', place: sea.arrival }] : []),
      ...(phoenix ? [{ name: 'Phoenix Landing Seaplane Base', place: phoenix.arrival }] : []),
      ...harbors.filter((h) => h.place).map((h) => ({ name: h.name, place: h.arrival })),
      ...destinations,
      ...(world.stable ? [{ name: 'Horse Hill Stables', place: world.stable.arrival }] : []),
      ...(course ? [{ name: 'Lagunitas Ridge Racetrack', place: { ...course.arrival, yaw: course.arrival.yaw + Math.PI / 2 } },
        { name: 'Ridge Paddock', place: { x: -5614.35, z: -4067.8, yaw: 0 } }] : []),
    ],
    seaplaneBase: sea ? sea.dock.b : undefined,
    seaplaneBases: [...(sea ? [sea.dock.b] : []), ...(phoenix ? [phoenix.dock.b] : [])],
    ...(racks.length ? { jetpackRacks: racks } : {}),
    marinas: harbors.map((h) => ({ name: h.name, x: h.dock.b.x, z: h.dock.b.z })),
  };
}

/**
 * A hilltop lookout at (lat, lon), as the map build projects it: on the summit, facing
 * downtown Mill Valley (the map's origin).
 */
function hilltop(lat: number, lon: number): Place {
  const rad = Math.PI / 180;
  const x = (lon - mapOrigin.lon) * rad * 6378137 * Math.cos(mapOrigin.lat * rad),
    z = -(lat - mapOrigin.lat) * rad * 6378137;
  // Forward is (-sin yaw, -cos yaw): toward the origin.
  return { x, z, yaw: Math.atan2(x, z) };
}

/** Lytton Square, downtown Mill Valley: the map's origin (scripts/map-area.mjs). */
const mapOrigin = { lat: 37.90649, lon: -122.54801 };

/** A point beside a place, to the right of its heading. */
/** `distance` m ahead of `place`, the way it faces. */
function forward(place: Place, distance: number): Place {
  return { x: place.x - Math.sin(place.yaw) * distance, z: place.z - Math.cos(place.yaw) * distance, yaw: place.yaw };
}

function offset(place: Place, distance: number): Place {
  return {
    x: place.x + Math.cos(place.yaw) * distance,
    z: place.z - Math.sin(place.yaw) * distance,
    yaw: place.yaw,
  };
}

/** A spot along the line from `a` to `b`, `distance` past `a` (negative: back past it), facing as `a`. */
function beyond(a: Place, b: Place, distance: number): Place {
  const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return { x: a.x + ((b.x - a.x) / l) * distance, z: a.z + ((b.z - a.z) / l) * distance, yaw: a.yaw };
}
