// Creatures reach only what's beside them (specs/15-animals.md#reach): someone flying overhead
// is never bitten, clawed or rammed, however close they are across the ground.
import { describe, expect, it } from 'vitest';
import { Wildlife } from '../../src/gameplay/animals';
import { Monsters } from '../../src/gameplay/monsters';
import { Dinosaurs } from '../../src/gameplay/dinosaurs';
import type { Town, TownPlayer, TownVehicle } from '../../src/gameplay/town';
import { fenceSegments, type MesozoicPark, type Paddock } from '../../src/world/mesozoic';
import { flatWorld } from '../../src/physics/world';
import { V3 } from '../../src/physics/math';
import type { DinoSpecies } from '../../src/world/models/dinosaurs';
import { otherPlayer } from './helpers';

const plain = flatWorld({ height: () => 0 });

/** A player at (x, y, z) on foot, or driving there, with what's done to them written down. */
function someone(x: number, y: number, z: number, driving = false) {
  const vehicle: TownVehicle | null = driving
    ? { circles: [{ x, z, radius: 2, y0: y, y1: y + 2 }], position: new V3(x, y + 1, z), forward: new V3(0, 0, -1), right: new V3(1, 0, 0), velocity: new V3(), speed: 6, sleeping: false, width: 2, body: null, driver: null }
    : null;
  const { player, log } = otherPlayer('sam', x, z, vehicle);
  player.y = y;
  if (player.foot) player.foot.y = y;
  player.speed = 3;
  player.bitten = (by, n) => log.push(`bitten ${by} ${n}`);
  return { p: player, log };
}

function run(system: { step(dt: number, town: Town): void }, p: TownPlayer, seconds: number) {
  const town: Town = { time: 0, world: plain, players: [p], vehicles: p.vehicle ? [p.vehicle] : [] };
  for (let s = 0; s < seconds; s += 1 / 30) {
    town.time += 1 / 30;
    system.step(1 / 30, town);
  }
}

const hurtful = (log: string[]) => log.filter((l) => /hurt|tumble|bitten|damage|shove|grab/.test(l));

describe('animals', () => {
  for (const type of ['coyote', 'lion'] as const) {
    it(`a ${type} leaves someone flying overhead alone, and stops coming`, () => {
      const wild = new Wildlife(plain, () => (type === 'lion' ? 'wood' : 'open'), { herds: 0, packs: 0, lions: 0, seed: 4 });
      const animals = wild.addGroup(type, 8, 0);
      const up = someone(0, 40, 0);
      run(wild, up.p, 20);
      expect(hurtful(up.log)).toEqual([]);
      expect(animals.map((a) => a.state)).not.toContain(type === 'coyote' ? 'chase' : 'stalk');
      const low = someone(0, 0, 0);
      wild.animals.length = wild.groups.length = 0;
      wild.addGroup(type, 8, 0);
      run(wild, low.p, 10);
      expect(hurtful(low.log).length).toBeGreaterThan(0);
    });
  }

  it('a coyote under a low roof can’t bite someone standing on it', () => {
    const wild = new Wildlife(plain, () => 'open', { herds: 0, packs: 0, lions: 0, seed: 4 });
    wild.addGroup('coyote', 8, 0);
    const roof = someone(0, 4, 0);
    run(wild, roof.p, 15);
    expect(hurtful(roof.log)).toEqual([]);
  });
});

describe('monsters', () => {
  for (const kind of ['zombie', 'runner', 'brute', 'slime'] as const) {
    it(`a ${kind} leaves someone flying overhead alone, on foot or not`, () => {
      for (const driving of [false, true]) {
        const monsters = new Monsters(plain, () => 'open', { seed: 5, night: () => false, safe: [], groupsDay: 0, groupsNight: 0 });
        monsters.addGroup(kind, 6, 0, 1);
        const up = someone(0, 30, 0, driving);
        run(monsters, up.p, 15);
        expect(hurtful(up.log), `driving ${driving}`).toEqual([]);
        expect(monsters.monsters[0].state).not.toBe('chase');
      }
    });
  }

  it('still claws someone beside it', () => {
    const monsters = new Monsters(plain, () => 'open', { seed: 5, night: () => false, safe: [], groupsDay: 0, groupsNight: 0 });
    monsters.addGroup('runner', 6, 0, 1);
    const low = someone(0, 0, 0);
    run(monsters, low.p, 10);
    expect(hurtful(low.log).length).toBeGreaterThan(0);
  });
});

const paddocks: Paddock[] = [
  { name: 'Brachiosaur Valley', x: 10880, z: 5360, radius: 115 },
  { name: 'Triceratops Flats', x: 9660, z: 5340, radius: 95 },
  { name: 'Stegosaur Ridge', x: 10820, z: 4940, radius: 85 },
  { name: 'Rex Paddock', x: 10080, z: 5160, radius: 100 },
  { name: 'Raptor Pen', x: 10020, z: 5520, radius: 60 },
  { name: 'Parasaur Hollow', x: 9940, z: 4640, radius: 26 },
];
const park: MesozoicPark = { gate: { x: 9961, z: 4401, yaw: 0 }, helipads: [], watchtowers: [], huts: [], paddocks, fences: paddocks.map(fenceSegments) };

describe('dinosaurs', () => {
  /** Only one `species` awake, at a spot of its own with the fences down, `ahead` m in front of it. */
  function one(species: DinoSpecies) {
    const dinos = new Dinosaurs(park, plain, { seed: 45 });
    dinos.fenced = false;
    const d = dinos.dinos.find((q) => q.species === species)!;
    for (const q of dinos.dinos) if (q !== d) Object.assign(q, { state: 'asleep', timer: 1e9 });
    Object.assign(d, { x: 10500, z: 4900, yaw: 0, state: 'graze', timer: 2, calm: 0, home: { x: 10500, z: 4900 } });
    return { dinos, d };
  }

  for (const species of ['rex', 'raptor', 'trike', 'stego', 'compy'] as DinoSpecies[]) {
    it(`a ${species} leaves someone flying over it alone`, () => {
      for (const driving of [false, true]) {
        const { dinos, d } = one(species);
        // Behind it for a stegosaurus' tail, in front for the rest.
        const up = someone(d.x, 25, d.z + (species === 'stego' ? 6 : -3), driving);
        run(dinos, up.p, 12);
        expect(hurtful(up.log), `driving ${driving}`).toEqual([]);
      }
    });
  }
});
