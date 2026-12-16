// The town's NPC systems, built the same way by the game and by the server's shared town:
// traffic with its townspeople and air traffic, the signals they obey, wildlife, monsters and
// the officers at the police station. See specs/31-multiplayer.md#one-town-for-everyone.
import { festiveSpots } from './festive';
import { BUILDING_BIT, Cover, Kind, ROAD_BIT, type Edge, type MillValley } from '../world/map';
import { townFullAt, Traffic, type Bench } from './traffic';
import { AirTraffic } from './air-traffic';
import { TrafficControl } from './traffic-control';
import { Wildlife, type Habitat } from './animals';
import { Monsters, monsterRules } from './monsters';
import { PoliceForce, policeStation } from './police';
import { townSafeAreas } from './story-map';
import { Horses, type HorseStorage } from './horses';
import { grazingGround } from '../world/stable';
import { onIsland } from '../world/mesozoic';
import { Dinosaurs } from './dinosaurs';
import { baldHillDinos, onBaldHill } from './bald-hill';
import { SeaLife } from './sealife';
import { heroHQDriveway } from '../world/hero-hq-site';

/** What the ground is at (x, z), for animals and monsters. */
export function habitatOf(world: MillValley) {
  return (x: number, z: number): Habitat => {
    if (world.terrain.heightAt(x, z) < 0.3) return 'water';
    const c = world.terrain.coverAt(x, z);
    if (c & (BUILDING_BIT | ROAD_BIT)) return 'town';
    const kind = c & 15;
    return kind === Cover.water ? 'water' : kind === Cover.developed ? 'town' : kind === Cover.wood ? 'wood' : 'open';
  };
}

/** Horse Hill's herd on its grazing ground (specs/44-horses.md), or null on a map without the stable. */
export function horseHerd(world: MillValley, storage?: HorseStorage | null) {
  const stable = world.stable;
  if (!stable) return null;
  const habitat = habitatOf(world);
  return new Horses(
    world,
    { paddocks: stable.paddocks, stalls: stable.stalls, ok: grazingGround(world, stable), water: (x, z) => habitat(x, z) === 'water' },
    { seed: 44, storage },
  );
}

export interface TownOptions {
  cars: number;
  people: number;
  /** Park benches townspeople may sit on. */
  benches: Pick<Bench, 'x' | 'z' | 'yaw'>[];
  /** Night falls: more coyotes and monsters about. */
  night: () => boolean;
  /** Winter's crowds are out round the festive trees (specs/48-seasons.md#people-around-them). */
  crowd?: () => boolean;
}

/** The runways, the taxiways and the roads out to the aprons, where NPCs never go. */
export function airfieldOffLimits(world: MillValley) {
  const roads = new Set(['Taxiway', 'Airfield Road', 'Airport Road', 'Air Base Road']);
  return (e: Edge) => e.kind === Kind.Runway || roads.has(e.name) || e.points.some((p) => world.onRunway(p.x, p.z));
}

/** The kinds of place townspeople walk to. */
const townPlaces = new Set(['park', 'school', 'library', 'post_office', 'townhall', 'museum', 'pizza', 'restaurant', 'cafe', 'clothes', 'bicycle', 'hardware', 'hairdresser', 'playground', 'shoes', 'attraction']);

/** How wide a horse is to a driver: about half its length, m. */
const horseRadius = 1;

/**
 * The creatures in the road that drivers stop for: deer and wildlife up and about, monsters not
 * yet defeated, and horses nobody is riding (specs/06-living-town.md#traffic).
 */
export function roadCreatures(o: { wildlife?: Pick<Wildlife, 'animals'> | null; monsters?: Pick<Monsters, 'monsters'> | null; horses?: Pick<Horses, 'horses'> | null }) {
  return function* () {
    for (const a of o.wildlife?.animals ?? []) yield { x: a.x, z: a.z, radius: a.radius };
    for (const m of o.monsters?.monsters ?? []) if (m.state !== 'defeated' && !m.carried) yield { x: m.x, z: m.z, radius: monsterRules.kinds[m.kind].radius };
    for (const h of o.horses?.horses ?? []) if (h.state !== 'ridden' && h.state !== 'remote') yield { x: h.x, z: h.z, radius: horseRadius };
  };
}

export function townSystems(world: MillValley, options: TownOptions) {
  // NPCs keep off the airfields: the runways, the taxiways and the roads out to the aprons.
  // Nor onto Mesozoic Mountain (specs/45-mesozoic-mountain.md#the-island), nor Bald Hill, the
  // dinosaurs' island in Phoenix Inlet (specs/45-mesozoic-mountain.md#bald-hills-wild-dinosaurs).
  const airfields = airfieldOffLimits(world);
  const traffic = new Traffic(world, world, {
    cars: options.cars,
    people: options.people,
    seed: 2026,
    benches: options.benches,
    festive: { ...festiveSpots(world), open: options.crowd ?? (() => false) },
    // Not up the road that dead-ends at Hero Headquarters' doors, only to turn round there.
    offLimits: (e) => world.lagunitas?.closedTrails.has(e) || airfields(e) || e.points.some((p) => onIsland(p.x, p.z) || onBaldHill(p.x, p.z)) || (world.hq !== null && heroHQDriveway(e, world.hq)),
    // A few city buses on the big roads, and a school bus stopping at the schools (specs/06-living-town.md#buses).
    buses: options.cars >= 20 ? 3 : 1,
    // As busy as downtown for its roads, wherever you are (specs/06-living-town.md#traffic).
    fullAt: townFullAt,
    schoolBus: true,
    schools: world.pois.filter((p) => p.kind === 'school'),
    // Townspeople head for shops, cafés, parks and the like (specs/06-living-town.md#people).
    destinations: world.pois.filter((p) => townPlaces.has(p.kind)),
  });
  traffic.air = new AirTraffic(world.airfield, world);
  const control = new TrafficControl(world, world.controls);
  traffic.control = control;
  // Deer, coyotes and mountain lions in their habitats around the players.
  const habitat = habitatOf(world);
  const offLimits = (x: number, z: number, margin: number) => world.lagunitas?.onCourse(x, z, margin) ?? false;
  const wildlife = new Wildlife(world, habitat, {
    offLimits,
    herds: 4,
    packs: 2,
    lions: 1,
    seed: 77,
    night: options.night,
    lionHabitat: (x, z) => habitat(x, z) === 'wood' && world.terrain.heightAt(x, z) > 120,
  });
  // Monsters out past the edges of town; downtown, the airfield and the school are safe.
  const monsters = new Monsters(world, habitat, {
    seed: 66,
    night: options.night,
    safe: townSafeAreas(world),
    offLimits,
    groupsDay: 3,
    groupsNight: 6,
  });
  // The Mill Valley Police Department: two officers on duty at its door.
  const station = policeStation(world);
  const police = new PoliceForce(station?.posts ?? [], (x, z) => world.terrain.heightAt(x, z));
  // Mesozoic Mountain's dinosaurs (specs/45-mesozoic-mountain.md#dinosaurs).
  const dinos = world.mesozoic ? new Dinosaurs(world.mesozoic, world, { seed: 45 }) : null;
  // And Bald Hill's wild ones, a herd of their own (specs/45-mesozoic-mountain.md#bald-hills-wild-dinosaurs).
  const baldHill = baldHillDinos(world);
  // Fish, sharks, rays, seals and crabs in the bay around the players (specs/20-water.md).
  const sealife = new SeaLife(world, (x, z) => world.waterLevel - world.terrain.heightAt(x, z), { seed: 12 });
  traffic.creatures.push(roadCreatures({ wildlife, monsters }));
  return { traffic, control, habitat, wildlife, monsters, police, station, dinos, baldHill, sealife };
}
