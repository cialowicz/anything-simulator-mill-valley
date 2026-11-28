// Where everything starts: the player, the parked vehicles, the race gates and the airfield.
import { Kind, pointInRing, type Airfield, type MillValley, type Place } from '../world/map';
import { specs, type ModelId, type PlaneSpec } from './vehicles';
import { policeStation } from './police';
import { mooringRules, seaplaneAnchor, seaplaneBase } from './seaplane-base';
import { marinaDock, marinas } from './marinas';
import { layOutParks } from '../world/parks';
import { airfieldMilitarySpots, baseArrival, militaryVehicleSpots } from '../world/military-base';
import { flightCourses } from './challenges';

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
}

export interface Gate {
  x: number;
  z: number;
  /** Unit direction of travel through the gate. */
  dx: number;
  dz: number;
  halfWidth: number;
  label: string;
}

export interface Layout {
  start: Place;
  vehicles: ParkingSpot[];
  gates: Gate[];
  /** The vehicle that runs the time trial. */
  raceVehicle: string;
  /** Your car: the one waiting at the start. */
  yours: string;
  onRunway(x: number, z: number): boolean;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** Named fast-travel destinations for the pause menu. */
  places: { name: string; place: Place }[];
  /** The seaplane base's dock, where floatplanes head home to. */
  seaplaneBase?: { x: number; z: number };
  /** The marinas with docks, for boats to head to ([watercraft](../../specs/40-watercraft.md)). */
  marinas?: { name: string; x: number; z: number }[];
  /** The jet pack's rack at Richardson Bay Airfield ([flight challenges](../../specs/43-flight-challenges.md#the-jet-pack)). */
  jetpackRack?: Place;
}

export const passengerCars: ModelId[] = ['compact', 'coupe', 'hatchback', 'minivan', 'offroad', 'sedan', 'sport', 'suv', 'wagon'];
/** A car waiting in each town over the hill and across the bay, in town order. */
export const townCars: ModelId[] = ['wagon', 'offroad', 'coupe'];

/** Gate distances along the race course, as fractions of its length. */
export const gateFractions = [0.012, 0.25, 0.5, 0.75, 0.99];
export const gateLabels = ['START', '01', '02', '03', 'FINISH'];
/** The muddy stretch between checkpoints 1 and 2, as fractions of the course. */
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
      if (y < world.waterLevel + 0.3 || world.roadAt(x, z) || world.solid(x, z, 1.1, y + 0.2, y + 1.6)) continue;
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
 * A clear spot for a car near a place: level, dry, off the road and runway, out of buildings,
 * 6–35 m from where the player arrives and at least 4.5 m from other vehicles.
 */
function carSpot(
  world: MillValley,
  near: Place,
  taken: { x: number; z: number; model?: ModelId }[],
  arrivals: { x: number; z: number }[],
  plants?: Clutter,
  model?: ModelId,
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
      if (y < world.waterLevel + 0.5 || world.roadAt(x, z) || world.onRunway(x, z)) continue;
      if (world.solid(x, z, room, y + 0.2, y + 1.8)) continue;
      let level = true;
      for (const dx of [-corner, corner]) for (const dz of [-corner, corner]) if (Math.abs(world.ground(x + dx, z + dz, 1e4).y - y) > (big ? 0.5 : 0.3)) level = false;
      if (!level || world.roadAt(x + curb, z) || world.roadAt(x - curb, z) || world.roadAt(x, z + curb) || world.roadAt(x, z - curb)) continue;
      if (taken.some((o) => Math.hypot(o.x - x, o.z - z) < apart(o))) continue;
      if (arrivals.some((o) => Math.hypot(o.x - x, o.z - z) < 6)) continue;
      if (plants?.clutter(x, z, big ? room + 0.2 : 2.8)) continue;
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
 * A spot on an airfield's apron for a helicopter (or the gyrocopter, with its `rotor` radius):
 * inside the apron, off the runway, level, and with its rotor at least 4 m clear of every
 * other parked vehicle's reach. With `taxi`, also with a way straight across to the runway
 * clear of them by 2 m (the gyrocopter taxis out). The one nearest the
 * apron's middle; null if there's no room.
 */
export function heliSpot(world: MillValley, field: Airfield, taken: { x: number; z: number; model: ModelId }[], rotor = specs.md500.wingspan / 2, taxi = false): Place | null {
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
      if (taxi) {
        // The foot of the way across, on the runway's centerline.
        const lx = b.x - a.x,
          lz = b.z - a.z;
        const u = ((x - a.x) * lx + (z - a.z) * lz) / (lx * lx + lz * lz);
        const fx = a.x + lx * u,
          fz = a.z + lz * u;
        const blocked = taken.some((t) => {
          const dx = fx - x,
            dz = fz - z;
          const k = Math.max(0, Math.min(1, ((t.x - x) * dx + (t.z - z) * dz) / (dx * dx + dz * dz || 1)));
          return Math.hypot(t.x - (x + dx * k), t.z - (z + dz * k)) < reach(t.model) + rotor + 2;
        });
        if (blocked) continue;
      }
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
 * the place's coordinates, and how far from them it may be.
 */
export const townAircraft: { place: string; near: { x: number; z: number }; within: number; aircraft: [string, ModelId][] }[] = [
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
];

/** The jet pack's rack: the room it takes, m, and Swift stands this far from it toward where you arrive. */
export const jetpackRackRules = { room: 2.5, swift: 3 };

/** A gyrocopter's takeoff lane: this long, and level within `rise` of its start. */
const laneRules = { length: 120, rise: 1.5, step: 5 };

/**
 * Open, level ground for an aircraft near `near`, within `within` m: its whole reach over
 * ground level within 0.4 m and above the water, off the roads and runways, clear of
 * buildings, trees, park equipment, the `keepOut` circles (landing targets) and every `taken`
 * vehicle's reach by 2 m. The nearest such spot, facing `near`; with `lane`, facing along a
 * level, open lane that long (for a gyrocopter's takeoff run). Null if there's none.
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
  lane = false,
): Place | null {
  const R = typeof model === 'number' ? model : reach(model);
  const clear = (x: number, z: number, y: number, r: number) => !world.solid(x, z, r, y + 0.2, y + 3) && !plants?.clutter(x, z, r);
  /** A heading along which the lane from (x, z) is level and open, or null. */
  const laneFrom = (x: number, z: number, y: number) => {
    for (let k = 0; k < 24; k++) {
      const yaw = (k / 24) * Math.PI * 2;
      const fx = -Math.sin(yaw),
        fz = -Math.cos(yaw);
      const points: { x: number; z: number; g: number }[] = [];
      // Level and dry first (cheap), then open.
      let ok = true;
      for (let d = laneRules.step; d <= laneRules.length && ok; d += laneRules.step)
        for (const side of [-R, 0, R]) {
          const px = x + fx * d + fz * side,
            pz = z + fz * d - fx * side;
          const g = world.ground(px, pz, 1e4).y;
          if (Math.abs(g - y) > laneRules.rise || g < world.waterLevel + 0.3) {
            ok = false;
            break;
          }
          points.push({ x: px, z: pz, g });
        }
      if (!ok) continue;
      if (points.every((q) => clear(q.x, q.z, q.g, 1.5) && !world.onRunway(q.x, q.z) && !taken.some((t) => Math.hypot(t.x - q.x, t.z - q.z) < reach(t.model) + 1))) return yaw;
    }
    return null;
  };
  for (let r = 0; r <= within; r += 2) {
    const count = Math.max(1, Math.ceil((2 * Math.PI * r) / 2));
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2;
      const x = near.x + Math.cos(a) * r,
        z = near.z + Math.sin(a) * r;
      const y = world.ground(x, z, 1e4).y;
      if (y < world.waterLevel + 0.5 || world.roadAt(x, z) || world.onRunway(x, z)) continue;
      if (taken.some((t) => Math.hypot(t.x - x, t.z - z) < reach(t.model) + R + 2.5)) continue;
      if (keepOut.some((o) => Math.hypot(o.x - x, o.z - z) < o.radius + R + 1)) continue;
      if (pieces.some((q) => Math.hypot(q.x - x, q.z - z) < R + 1.5)) continue;
      let ok = true;
      for (let s = 0; s < 16 && ok; s++) {
        const px = x + Math.cos((s * Math.PI) / 8) * R,
          pz = z + Math.sin((s * Math.PI) / 8) * R;
        if (Math.abs(world.ground(px, pz, 1e4).y - y) > 0.2 || world.roadAt(px, pz)) ok = false;
      }
      if (!ok || !clear(x, z, y, R + 0.5)) continue;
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
    // The Hercules, past the Cessna along the apron, wingtips well clear.
    { id: 'cargo', model: 'cargo', ...beyond(p.aircraft[0], p.aircraft[1], -37) },
    ...passengerCars.map((model, i) => ({ id: model, model, ...p.parking[i % p.parking.length] })),
  ];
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
    const spot = heliSpot(world, field, vehicles);
    if (spot) vehicles.push({ id: i ? `strip-${i - 1}-heli` : 'heli', model: 'md500', ...spot });
  });
  // The gyrocopter on Richardson Bay's apron, beside the helicopter (specs/43-flight-challenges.md#the-gyrocopter).
  if (richardson) {
    const spot = heliSpot(world, richardson, vehicles, (specs.gyro as PlaneSpec).gyro!.radius, true);
    if (spot) vehicles.push({ id: 'gyro', model: 'gyro', ...spot });
  }
  // The seaplane base: a dock out into the bay's channel, the Beaver and Super Cub moored at it.
  const sea = seaplaneBase(world, seaplaneAnchor, (x, z) => {
    for (let r = 0; r <= mooringRules.roadReach; r += 8)
      for (let k = 0; k < Math.max(1, r); k++) {
        const a = (k / Math.max(1, r)) * 2 * Math.PI;
        const px = x + Math.cos(a) * r,
          pz = z + Math.sin(a) * r;
        if (world.roadAt(px, pz)) return { x: px, z: pz };
      }
    return null;
  });
  // The marinas: a dock at each, its boats moored along it (specs/40-watercraft.md#where-they-are).
  const harbors = marinas.flatMap((m) => {
    const dock = marinaDock(world, m);
    return dock ? [dock] : [];
  });
  world.docks = [...(sea ? [sea.dock, ...sea.fingers] : []), ...harbors.map((h) => h.dock)];
  if (sea) vehicles.push({ id: 'beaver', model: 'beaver', ...sea.spots.beaver }, { id: 'cub', model: 'cub', ...sea.spots.cub });
  harbors.forEach((h, i) => h.spots.forEach((spot) => vehicles.push({ id: `marina-${i}-${spot.model}`, model: spot.model, x: spot.x, z: spot.z, yaw: spot.yaw })));
  const hawkHill = hilltop(37.88359183428171, -122.53014940189036);
  // Gardner Lookout on the East Peak: the hang glider waits at the top of its east launch.
  const lookout = world.lookout;
  if (lookout) vehicles.push({ id: 'glider', model: 'glider', x: lookout.east.x, z: lookout.east.z, yaw: lookout.east.yaw });
  // And another at the top of Mayor's Lookout's launch (specs/43-flight-challenges.md#more-launches).
  const mayors = world.mayorsLaunch;
  if (mayors) vehicles.push({ id: 'mayor-glider', model: 'glider', x: mayors.x, z: mayors.z, yaw: mayors.yaw });
  const arrivals = [p.start, offset(p.trailhead, 3.2), offset(p.aircraft[1], -2.6), p.school, hawkHill, ...(lookout ? [lookout.arrival] : []), ...p.towns, ...p.airstrips.map((s) => s.arrival), ...(sea ? [sea.arrival] : []), ...harbors.map((h) => h.arrival)];
  // One more car in each town, and at each of the other airfields.
  for (const [i, town] of p.towns.entries()) {
    const id = `town-${i}`;
    const spot = carSpot(world, town, vehicles, arrivals, plants);
    if (spot) vehicles.push({ id, model: townCars[i % townCars.length], ...spot });
  }
  // A car on Hawk Hill, or failing that by the street nearest the summit.
  {
    const near = world.edges.reduce(
      (best, e) => {
        if (e.kind > Kind.Service) return best;
        for (const q of e.points) {
          const d = Math.hypot(q.x - hawkHill.x, q.z - hawkHill.z);
          if (d < best.d) best = { d, x: q.x, z: q.z };
        }
        return best;
      },
      { d: Infinity, x: hawkHill.x, z: hawkHill.z },
    );
    const spot = carSpot(world, hawkHill, vehicles, arrivals, plants) ?? carSpot(world, { x: near.x, z: near.z, yaw: 0 }, vehicles, arrivals, plants);
    if (spot) vehicles.push({ id: 'hawk-hill-car', model: 'offroad', ...spot });
  }
  // Two police cruisers outside the Mill Valley Police Department.
  const station = policeStation(world);
  if (station)
    for (let i = 0; i < 2; i++) {
      const spot = carSpot(world, station.door, vehicles, [...arrivals, ...station.posts], plants);
      if (spot) vehicles.push({ id: `police-${i}`, model: 'police', ...spot });
    }
  // The fire engine at the fire station nearest downtown (specs/42-jobs.md#fires).
  const fireStation = world.pois.filter((q) => q.kind === 'fire_station').sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
  if (fireStation) {
    const spot = carSpot(world, { x: fireStation.x, z: fireStation.z, yaw: 0 }, vehicles, arrivals, plants, 'fireEngine');
    if (spot) vehicles.push({ id: 'fire-engine', model: 'fireEngine', ...spot });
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
  // A car waits at the airfield and at the school too, so every start has one.
  for (const [id, near] of [
    ['suv', arrivals[2]],
    ['compact', p.school],
  ] as [ModelId, Place][]) {
    const spot = carSpot(world, near, vehicles.filter((v) => v.id !== id), arrivals, plants);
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
  // The Audi RS 6 waits downtown, off the street near where you start (or by a curb spot), clear of the bikes.
  for (const near of [p.start, ...p.parking]) {
    const spot = carSpot(world, near, vehicles, arrivals, plants);
    if (!spot) continue;
    vehicles.push({ id: 'rs6', model: 'rs6', ...spot });
    break;
  }
  // Aircraft around town, clear of the challenges' landing targets and where you arrive.
  {
    const keepOut = [
      ...flightCourses(world, lookout).flatMap((c) => (c.target ? [{ x: c.target.x, z: c.target.z, radius: c.target.radius + 10 }] : [])),
      ...arrivals.map((a) => ({ x: a.x, z: a.z, radius: 4 })),
    ];
    for (const town of townAircraft)
      for (const [id, model] of town.aircraft) {
        const spot = aircraftSpot(world, model, town.near, town.within, vehicles, keepOut, pieces, plants, model === 'gyro');
        if (spot) vehicles.push({ id, model, ...spot });
      }
  }
  // The jet pack's rack on Richardson Bay Airfield's apron, near where you arrive (specs/43-flight-challenges.md#the-jet-pack).
  const arrival = offset(p.aircraft[1], -2.6);
  const rack = richardson ? aircraftSpot(world, jetpackRackRules.room, { x: arrival.x, z: arrival.z }, 60, vehicles, [{ x: arrival.x, z: arrival.z, radius: 4 }], pieces, plants) : null;
  return {
    start: p.start,
    vehicles,
    gates: gateFractions.map((f, i) => {
      const g = world.raceAt(f * L);
      return { x: g.x, z: g.z, dx: g.dx, dz: g.dz, halfWidth: 8, label: gateLabels[i] };
    }),
    raceVehicle: 'pickup',
    yours: 'mine',
    onRunway: (x, z) => world.onRunway(x, z),
    bounds: { minX: t.minX + 20, maxX: t.maxX - 20, minZ: t.minZ + 20, maxZ: t.maxZ - 20 },
    places: [
      { name: 'Downtown Mill Valley', place: p.start },
      // Land beside the race pickup's door and the A-37's cockpit step.
      { name: 'Old Railroad Grade', place: offset(p.trailhead, 3.2) },
      { name: 'Richardson Bay Airfield', place: offset(p.aircraft[1], -2.6) },
      { name: 'Tam Valley Elementary', place: p.school },
      { name: 'Hawk Hill', place: hawkHill },
      ...(lookout ? [{ name: 'Gardner Lookout', place: lookout.arrival }] : []),
      ...p.towns.map((t) => ({ name: t.name, place: t })),
      ...p.airstrips.map((s) => ({ name: s.name, place: s.arrival })),
      ...(sea ? [{ name: 'Seaplane base', place: sea.arrival }] : []),
      ...harbors.map((h) => ({ name: h.name, place: h.arrival })),
    ],
    seaplaneBase: sea ? sea.dock.b : undefined,
    ...(rack ? { jetpackRack: rack } : {}),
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
