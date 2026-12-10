// More fast-travel places (specs/13-navigation.md#places): the Mill Valley schools, the
// Community Center, Mayor's Lookout, the police and fire stations, Mesozoic Mountain Landing and Fort
// Baker, where you arrive at each, and what's parked there.
import type { MillValley, Place } from '../world/map';
import { specs, type ModelId } from './vehicles';
import { policeStation } from './police';
import { mesozoicRules } from '../world/mesozoic';
import { lighthouseClear, lighthouseLayout } from '../world/lighthouse';
import { heroHQRules } from '../world/hero-hq-site';
import { fireCrew, ridgeCrew, throckmortonStation } from './fire-stations';

type Point = { x: number; z: number };
type Parked = Point & { id: string; model: ModelId; yaw: number };
type Clutter = { clutter(x: number, z: number, radius: number): boolean };

/** How the layout finds room for things (fleet.ts). */
export interface Placers {
  carSpot(world: MillValley, near: Place, taken: Parked[], arrivals: Point[], plants?: Clutter, model?: ModelId, ok?: (x: number, z: number) => boolean): Place | null;
}

/** Each Mill Valley school without a place of its own already: its fast-travel name and its name on the map. */
const schools: [name: string, mapped: string, id: string][] = [
  ['Old Mill Elementary', 'Old Mill Elementary School', 'old-mill'],
  ['Park Elementary', 'Park Elementary School', 'park-school'],
  ['Edna Maguire Elementary', 'Edna Maguire Elementary School', 'edna-maguire'],
  ['Strawberry Point School', 'Strawberry Point School', 'strawberry'],
  ['Mill Valley Middle School', 'Mill Valley Middle School', 'middle-school'],
  ['Tamalpais High School', 'Tamalpais High School', 'tam-high'],
  ['Marin Horizon School', 'Marin Horizon School', 'marin-horizon'],
  ['Mt. Tam School', 'Mt. Tam School', 'mt-tam-school'],
  ['Terra Marin School', 'Terra Marin School', 'terra-marin'],
];

/** The cars waiting at the places, in turn. */
const cars: ModelId[] = ['hatchback', 'wagon', 'minivan', 'compact', 'suv', 'sedan', 'coupe', 'offroad'];

/** Lat/lon to world meters, as the map build projects them. */
const projected = (lat: number, lon: number): Point => ({
  x: (lon + 122.54801) * (Math.PI / 180) * 6378137 * Math.cos(37.90649 * (Math.PI / 180)),
  z: -(lat - 37.90649) * (Math.PI / 180) * 6378137,
});

const communityCenter = projected(37.8987822, -122.527883);
/** North of Mill Valley (specs/13-navigation.md#places): where each is, and what you face arriving. */
const larkspur = projected(37.93459, -122.53519);
const redwoodHigh = projected(37.9381, -122.5242);
const corteMaderaPark = projected(37.92698, -122.52454);
const collegeOfMarin = projected(37.9515, -122.5488);
const fortBaker = projected(37.837055, -122.479662);

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
/** The yaw at `from` that faces `to`: forward is (−sin yaw, −cos yaw). */
const toward = (from: Point, to: Point) => Math.atan2(from.x - to.x, from.z - to.z);

function reach(model: ModelId) {
  const s = specs[model];
  return s.kind === 'plane' ? s.wingspan / 2 : Math.max(s.length, s.width) / 2;
}

/**
 * The nearest spot to stand within `within` m of `near`: dry, level, off the road and runway,
 * clear of buildings, plants, park pieces and parked vehicles, 4 m from `avoid`, and, with
 * `street`, within 8 m of a road. `ok` can turn a spot down.
 */
export function standSpot(
  world: MillValley,
  near: Point,
  within: number,
  taken: Parked[],
  pieces: Point[],
  plants: Clutter | undefined,
  { avoid = [] as Point[], street = false, ok = (_: Point) => true },
): Point | null {
  const beside = (x: number, z: number) =>
    [4, 8].some((r) => [0, 1, 2, 3, 4, 5, 6, 7].some((k) => world.roadAt(x + Math.cos((k * Math.PI) / 4) * r, z + Math.sin((k * Math.PI) / 4) * r)));
  for (let r = 0; r <= within; r += 2) {
    const count = Math.max(1, Math.ceil(Math.PI * r));
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2;
      const x = near.x + Math.cos(a) * r,
        z = near.z + Math.sin(a) * r;
      const y = world.ground(x, z, 1e4).y;
      if (y < world.waterLevel + 0.5 || world.roadAt(x, z) || world.onRunway(x, z)) continue;
      if (world.solid(x, z, 0.8, y + 0.2, y + 1.8) || plants?.clutter(x, z, 0.8)) continue;
      if ([-1.5, 1.5].some((d) => Math.abs(world.ground(x + d, z, 1e4).y - y) > 0.4 || Math.abs(world.ground(x, z + d, 1e4).y - y) > 0.4)) continue;
      // Room past each vehicle for what sticks out of it, like a tank's gun.
      if (taken.some((t) => Math.hypot(t.x - x, t.z - z) < reach(t.model) + 3)) continue;
      if (pieces.some((p) => Math.hypot(p.x - x, p.z - z) < 1.5) || avoid.some((p) => Math.hypot(p.x - x, p.z - z) < 4)) continue;
      if (street && !beside(x, z)) continue;
      if (ok({ x, z })) return { x, z };
    }
  }
  return null;
}

/** Ahead of an arrival this far is open, and this far behind it, where the camera follows, m. */
const view = { ahead: 14, behind: 7 };

/**
 * The yaw nearest `wanted` with an open view from (x, z): nothing solid or growing from the
 * camera's place behind to `view.ahead` in front. Null if it's walled in every way.
 */
function openYaw(world: MillValley, { x, z }: Point, wanted: number, plants?: Clutter) {
  const y = world.ground(x, z, 1e4).y;
  const open = (yaw: number) => {
    for (let d = -view.behind; d <= view.ahead; d++) {
      const px = x - Math.sin(yaw) * d,
        pz = z - Math.cos(yaw) * d;
      if (world.solid(px, pz, 0.8, y + 1, y + 2.5) || plants?.clutter(px, pz, 0.6)) return false;
    }
    return true;
  };
  // Straight at it, then turning a little more each way.
  for (let k = 0; k <= 16; k++) {
    const turn = (Math.ceil(k / 2) * (k % 2 ? 1 : -1) * Math.PI) / 8;
    if (open(wanted + turn)) return wanted + turn;
  }
  return null;
}

/**
 * The places, in the order the layout lists them. What each needs parked is added to
 * `vehicles`, and where you arrive to `arrivals`, which everything placed later keeps clear of.
 */
export function addDestinations(
  world: MillValley,
  vehicles: Parked[],
  arrivals: Point[],
  pieces: Point[],
  plants: Clutter | undefined,
  { carSpot }: Placers,
) {
  const places: { name: string; place: Place }[] = [];
  let next = 0;
  const carNear = (q: Point) => vehicles.some((v) => specs[v.model].kind === 'car' && !(specs[v.model] as { bike?: string }).bike && dist(v, q) < 38);
  /**
   * A place near `near`, facing `face` as nearly as an open view allows, with a car within
   * reach: one already there, or one parked for it as `${id}-car`, the next in `cars` unless
   * `model` names it. Spots that are walled in or have no room for the car are passed over.
   * `straight` faces `face` dead on, whatever stands behind it, for a `clear` that sees to the way there.
   */
  const add = (
    name: string,
    id: string,
    near: Point,
    within: number,
    face: Point,
    options: { avoid?: Point[]; street?: boolean; clear?: (q: Point, margin: number) => boolean; model?: ModelId; straight?: boolean } = {},
  ) => {
    const { clear, model, straight, ...where } = options;
    let car: Place | null = null;
    let yaw = 0;
    const find = (street: boolean) =>
      standSpot(world, near, within, vehicles, pieces, plants, {
        ...where,
        street,
        ok: (q) => {
          if (clear && !clear(q, 1.5)) return false;
          const open = straight ? toward(q, face) : openYaw(world, q, toward(q, face), plants);
          if (open === null) return false;
          yaw = open;
          if (carNear(q)) return true;
          car = carSpot(world, { ...q, yaw: 0 }, vehicles, [...arrivals, q], plants, model, clear ? (x, z) => clear({ x, z }, 3.5) : undefined);
          return car !== null;
        },
      });
    // Out front by the street if there's room, or anywhere near.
    const spot = (options.street ? find(true) : null) ?? find(false);
    if (!spot) return;
    if (car) vehicles.push({ ...(car as Place), id: `${id}-car`, model: model ?? cars[next++ % cars.length] });
    arrivals.push(spot);
    places.push({ name, place: { ...spot, yaw } });
  };

  // Mesozoic Mountain Landing at Ayala Cove, the island's only place, facing the park gate
  // (specs/45-mesozoic-mountain.md#the-island).
  if (world.mesozoic) add('Mesozoic Mountain Landing', 'mesozoic', mesozoicRules.landing, 40, world.mesozoic.gate);

  const station = policeStation(world);
  // Facing the cruisers, if the view's open that way.
  const cruiser = vehicles.find((v) => v.id === 'police-0');
  if (station) add('Mill Valley Police Station', 'station', station.door, 40, cruiser ?? station, { avoid: station.posts });

  // The fire stations: downtown beside Chief Ruiz and Dana, facing the fire engine, clear of
  // them both; and Throckmorton Ridge's up on Panoramic Highway, on its west side facing Captain Hollis and the wildland engine.
  const { dana, ruiz } = fireCrew(world);
  const engine = vehicles.find((v) => v.id === 'fire-engine');
  // Somewhere the engine is in plain sight: it's parked round the side of the station from them.
  const seesEngine = (q: Point) => {
    if (!engine) return true;
    const y = world.ground(q.x, q.z, 1e4).y,
      d = dist(q, engine);
    for (let t = 1; t < d - reach('fireEngine'); t++) if (world.solid(q.x + ((engine.x - q.x) * t) / d, q.z + ((engine.z - q.z) * t) / d, 0.8, y + 1, y + 2.5)) return false;
    return true;
  };
  add('Mill Valley Fire Station', 'fire-station', ruiz, 35, engine ?? ruiz, { avoid: [dana, ruiz], clear: seesEngine });
  const throckmorton = throckmortonStation(world);
  const ridge = ridgeCrew(world);
  if (ridge) {
    // West of Hollis, across the fire road from him, so he and the engine behind him are in view.
    const { hollis, engine } = ridge;
    const west = { x: hollis.x - Math.sin(hollis.yaw) * 9, z: hollis.z - Math.cos(hollis.yaw) * 9 };
    // With nothing in the way of him: no wall, tree, bush or rise of the ground between, nor where the camera hangs behind you.
    const seesHollis = (q: Point) => {
      const d = dist(q, hollis),
        eye = world.ground(q.x, q.z, 1e4).y + 1.6,
        face = world.ground(hollis.x, hollis.z, 1e4).y + 1.5;
      for (let t = -4; t < d - 1; t += 0.5) {
        const x = q.x + ((hollis.x - q.x) * t) / d,
          z = q.z + ((hollis.z - q.z) * t) / d;
        const sight = eye + ((face - eye) * Math.max(0, t)) / d;
        if (plants?.clutter(x, z, 0.6) || world.solid(x, z, 0.5, sight - 0.5, sight + 0.5) || world.ground(x, z, 1e4).y > sight - 0.7) return false;
      }
      return true;
    };
    add('Throckmorton Ridge Fire Station', 'throckmorton', west, 18, hollis, { avoid: [hollis, engine], model: 'offroad', clear: seesHollis, straight: true });
  } else if (throckmorton) add('Throckmorton Ridge Fire Station', 'throckmorton', throckmorton, 120, throckmorton, { street: true, model: 'offroad' });

  for (const [name, mapped, id] of schools) {
    const school = world.pois.find((p) => p.kind === 'school' && p.name === mapped);
    if (school) add(name, id, school, 150, school, { street: true });
  }

  add('Community Center', 'community', communityCenter, 120, vehicles.find((v) => v.id === 'community-apache') ?? communityCenter, { street: true });

  const fort = vehicles.find((v) => v.id === 'fort-apache');
  add('Fort Baker', 'fort-baker', fort ?? fortBaker, 120, fort ?? fortBaker);

  // North of town: downtown Larkspur by the street, the schools and the park facing their
  // aircraft, and Hero Headquarters by the Meadow Club out on its peninsula.
  add('Larkspur', 'larkspur', larkspur, 120, larkspur, { street: true });
  const redwood = world.pois.find((p) => p.name === 'Redwood High School') ?? redwoodHigh;
  add('Redwood High School', 'redwood', redwood, 150, vehicles.find((v) => v.id === 'redwood-heli') ?? redwood, { street: true });
  add('Corte Madera Town Park', 'corte-madera', corteMaderaPark, 150, vehicles.find((v) => v.id === 'corte-madera-gyro') ?? corteMaderaPark);
  add('College of Marin', 'college-of-marin', collegeOfMarin, 150, collegeOfMarin, { street: true });
  // Hero Headquarters, in place of the Meadow Club's clubhouse (specs/53-hero-headquarters.md#fast-travel):
  // on the forecourt facing the entry steps, with a car beside you, both clear of the garage's door.
  if (world.hq) {
    const hq = world.hq,
      r = heroHQRules;
    const local = (q: Point) => ({ x: q.x - hq.x, z: q.z - hq.z });
    const onForecourt = (q: Point, margin: number) => {
      const p = local(q);
      return p.x > r.forecourt.x[0] + margin && p.x < r.terrace.x[0] - margin && p.z > r.terrace.z[1] + margin && p.z < r.garage.door.z[0] - margin;
    };
    const foot = { x: hq.x + r.steps.x[0], z: hq.z + (r.steps.z[0] + r.steps.z[1]) / 2 };
    add('Vindicators Viewtower', 'hero-hq', { x: hq.x + r.steps.x[0] - 3, z: hq.z + r.terrace.z[1] + 4 }, 8, foot, { clear: onForecourt });
  }
  // Duxbury Point Light: on its pad, facing the tower, clear of it and the keeper's cottage
  // (specs/03-mill-valley-map.md#duxbury-point-light), which the layout doesn't see as solid.
  if (world.lighthouse) {
    const layout = lighthouseLayout(world.lighthouse, (x, z) => world.terrain.heightAt(x, z));
    add('Duxbury Point Light', 'lighthouse', world.lighthouse, world.lighthouse.radius - 4, layout.tower, { clear: (q, margin) => lighthouseClear(layout, q.x, q.z, margin) });
  }

  // Muir Woods: on the plaza, facing the arch, clear of it, the kiosk and the slice (specs/55-muir-woods.md#the-place).
  const woods = world.muirWoods;
  if (woods) add('Muir Woods', 'muir-woods', woods.plaza, woods.plaza.radius - 3, woods.arch, { clear: (q, margin) => woods.clear(q.x, q.z, margin) });

  // Mayor's Lookout: beside its glider, looking down the launch. The glider is the ride.
  const launch = world.mayorsLaunch;
  if (launch) {
    const spot = standSpot(world, launch, 30, vehicles, pieces, plants, {});
    if (spot) {
      arrivals.push(spot);
      places.push({ name: "Mayor's Lookout", place: { ...spot, yaw: launch.yaw } });
    }
  }
  return places;
}
