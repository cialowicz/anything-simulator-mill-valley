import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { parseMap, type MapJson, type MillValley } from '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/src/world/map';
import { terrainLayout, unpackTerrain } from '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/src/world/map-pack';
import { Forest } from '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/src/world/trees';
import { millValleyLayout } from '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/src/gameplay/fleet';
import { Simulation } from '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/src/gameplay/simulation';
import { horseHerd, roadCreatures, townSystems } from '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/src/gameplay/town-setup';
import { Wanted, jailCell, roadsFrom } from '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/src/gameplay/wanted';
import { parkedCars } from '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/src/gameplay/parked';

const REPO = '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley';

let cached: { world: MillValley; forest: Forest } | null = null;

export function loadRealWorld() {
  if (cached) return cached;
  const json = JSON.parse(readFileSync(`${REPO}/public/data/mill-valley.json`, 'utf8')) as MapJson;
  const layout = terrainLayout(json);
  const bin = unpackTerrain(gunzipSync(readFileSync(`${REPO}/public/data/mill-valley.pack.bin`)), layout);
  const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
  const forest = new Forest(world);
  world.obstacles = (x, z, r) => forest.trunks(x, z, r);
  cached = { world, forest };
  return cached;
}

export function createFullSim(opts: { cars?: number; people?: number; night?: boolean; withParked?: boolean } = {}) {
  const { world, forest } = loadRealWorld();
  const layout = millValleyLayout(world, forest);
  const game = new Simulation(world, layout);
  game.trees = forest;
  game.bushes = forest;
  let isNight = opts.night ?? false;
  const town = townSystems(world, {
    cars: opts.cars ?? 40,
    people: opts.people ?? 80,
    benches: [],
    night: () => isNight,
  });
  const horses = horseHerd(world);
  if (horses) {
    game.horses = horses;
    town.traffic.creatures.push(roadCreatures({ horses }));
  }
  game.npcs = town.traffic;
  game.wildlife = town.wildlife;
  game.monsters = town.monsters;
  game.police = town.police;
  game.dinos = town.dinos ?? undefined;
  game.baldHill = town.baldHill ?? undefined;
  game.sheltersAt = world.mesozoic ?? undefined;
  const wanted = new Wanted(roadsFrom(world), town.station ? jailCell(town.station, world, game.layout.vehicles) : null);
  game.wanted = wanted;
  if (opts.withParked) {
    game.parked = parkedCars(world, [...layout.vehicles]);
  }
  town.traffic.spawnAll(game.active, 25, 700);
  town.wildlife.spawnAll(game.active);
  town.monsters.spawnAll(game.active);
  game.resume();
  return {
    world,
    forest,
    layout,
    game,
    town,
    horses,
    wanted,
    setNight: (v: boolean) => {
      isNight = v;
    },
  };
}
