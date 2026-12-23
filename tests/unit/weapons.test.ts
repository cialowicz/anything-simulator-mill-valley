import { describe, expect, it } from 'vitest';
import { Armory, fistStats, weaponIds, weaponStats } from '../../src/gameplay/weapons';
import { matchRules } from '../../src/net/match';
import { Monsters, monsterRules } from '../../src/gameplay/monsters';
import { Traffic, type RoadNetwork } from '../../src/gameplay/traffic';
import { Wildlife } from '../../src/gameplay/animals';
import { buildEdge, Kind } from '../../src/world/map';
import { V3 } from '../../src/physics/math';
import type { Simulation } from '../../src/gameplay/simulation';
import { blastRules, toughnessOf } from '../../src/gameplay/explosions';
import { specs } from '../../src/gameplay/vehicles';
import { dt, testGame } from './helpers';

const trigger = new Set(['Mouse0']);
const run = (game: Simulation, seconds: number, keys: Set<string> = new Set()) => {
  for (let t = 0; t < seconds; t += dt) game.step(dt, keys);
};

describe('the armory', () => {
  it('fires each gun at its rate, empties the magazine, reloads, and fires again', () => {
    for (const id of ['pistol', 'shotgun', 'rifle'] as const) {
      const a = new Armory(1);
      a.select(id);
      const s = weaponStats[id];
      const times: number[] = [];
      for (let t = 0; t < s.rate * (s.magazine! - 1) + s.reload! + s.rate * 0.5; t += dt) if (a.update(dt, true)) times.push(t);
      expect(times.length).toBe(s.magazine! + 1);
      for (let i = 1; i < s.magazine!; i++) expect(times[i] - times[i - 1]).toBeCloseTo(s.rate, 1);
      const gap = times[s.magazine!] - times[s.magazine! - 1];
      expect(gap).toBeGreaterThanOrEqual(s.reload! - 0.02);
      expect(gap).toBeLessThan(s.reload! + s.rate + 0.05);
    }
  });

  // Switching zeroed the cooldown: rifle, wheel away and back, and the rifle fired again at once.
  it('keeps each weapon’s pause between shots across a quick swap, but not a switch long after', () => {
    const a = new Armory(1);
    a.select('rifle');
    expect(a.update(dt, true)?.weapon).toBe('rifle');
    a.select('pistol');
    a.update(dt, false);
    a.select('rifle');
    let next = -1;
    for (let t = 0; t < 2 && next < 0; t += dt) if (a.update(dt, true)) next = t;
    expect(next).toBeGreaterThan(weaponStats.rifle.rate - 0.1);
    // Long after, it's ready at once.
    a.select('pistol');
    for (let t = 0; t < 2; t += dt) a.update(dt, false);
    a.select('rifle');
    expect(a.update(dt, true)?.weapon).toBe('rifle');
  });

  it('reloads early on F, and switching cancels a reload', () => {
    const a = new Armory(1);
    a.select('pistol');
    a.update(dt, true);
    expect(a.loaded.pistol).toBe(11);
    a.reload();
    for (let t = 0; t < 1.25; t += dt) a.update(dt, false);
    expect(a.loaded.pistol).toBe(12);
    a.update(dt, true);
    a.reload();
    a.update(0.5, false);
    a.select('rifle');
    a.select('pistol');
    expect(a.reloading).toBe(0);
    expect(a.loaded.pistol).toBe(11);
  });

  it('sprays shotgun pellets inside a 5° cone', () => {
    const a = new Armory(9);
    a.select('shotgun');
    const fire = a.update(dt, true)!;
    expect(fire.pellets).toHaveLength(8);
    const forward = new V3(0, 0, -1);
    for (const d of a.spread(forward, fire.pellets)) expect(Math.acos(d.dot(forward))).toBeLessThanOrEqual((5 * Math.PI) / 180 / 2 + 1e-9);
  });
});

/** One long north–south street with the player standing on it at z = 0, facing north. */
function town() {
  const nodes = [
    { x: 0, z: 200 },
    { x: 0, z: -400 },
  ];
  const network: RoadNetwork = { nodes, edges: [buildEdge(0, 0, 1, nodes, Kind.Residential, 8)] };
  const game = testGame({ boxes: [[-5, -32, 5, -30, 6]] }, [{ id: 'maluch', model: 'maluch', x: 30, z: 0, yaw: 0 }]);
  game.resume();
  const traffic = new Traffic(network, game.world, { cars: 0, people: 0, seed: 2 });
  game.npcs = traffic;
  Object.assign(game.walker, { x: 0, z: 0, yaw: 0 });
  return { game, traffic, edge: network.edges[0] };
}
/** A pedestrian standing still at distance `ahead` north of the player. */
function bystander(traffic: Traffic, edge: RoadNetwork['edges'][number], ahead: number) {
  // The edge runs north from z = 200, so `s` = 200 + ahead puts them at z = -ahead.
  const p = traffic.addPerson(edge, true, 200 + ahead);
  p.dog = null;
  p.cycle = null;
  p.side = p.baseSide = 0;
  p.x = 0;
  p.pace = 0.0001;
  return p;
}

describe('headshots and hit markers', () => {
  /** You, and one monster `ahead` m north of you, standing still. */
  function facing(kind: 'zombie' | 'brute', ahead = 12) {
    const { game } = town();
    const monsters = new Monsters(game.world, () => 'open', { seed: 5, night: () => false, safe: [], groupsDay: 0, groupsNight: 0 });
    game.monsters = monsters;
    const [m] = monsters.addGroup(kind, 0, -ahead, 1);
    Object.assign(m, { x: 0, z: -ahead });
    /** Fires one round at `height` m up it. */
    const shoot = (weapon: 'pistol' | 'rifle', height: number) => {
      game.selectWeapon(null);
      run(game, 1.2);
      Object.assign(m, { x: 0, z: -ahead, flinch: 0 });
      game.selectWeapon(weapon);
      game.lookPitch = Math.atan2(m.y + height - (game.walker.y + 1.5), Math.hypot(m.x - game.walker.x, m.z - game.walker.z));
      const before = m.health;
      game.hitMark = null;
      run(game, dt, trigger);
      return before - m.health;
    };
    return { game, monsters, m, shoot };
  }

  it('do double, on the head of a zombie or a brute standing up', () => {
    const { m, shoot } = facing('zombie');
    m.health = 1000;
    expect(shoot('pistol', 1.1)).toBeCloseTo(20, 5);
    expect(shoot('pistol', 1.6)).toBeCloseTo(40, 5);
    m.state = 'down';
    m.timer = 60;
    expect(shoot('pistol', 0.4)).toBeCloseTo(20, 5);
    const b = facing('brute');
    expect(b.shoot('rifle', 2.8)).toBeCloseTo(280, 5);
  });

  it('mark a hit, a headshot and a defeat, and nothing for a wall or the bat', () => {
    const { game, m, shoot } = facing('zombie');
    m.health = 90;
    shoot('pistol', 1.1);
    expect(game.hitMark?.kind).toBe('hit');
    shoot('pistol', 1.6);
    expect(game.hitMark?.kind).toBe('head');
    shoot('rifle', 1.1);
    expect(m.state).toBe('defeated');
    expect(game.hitMark?.kind).toBe('down');
    // The wall 30 m off.
    game.hitMark = null;
    game.monsters = undefined;
    game.selectWeapon('pistol');
    game.lookPitch = 0;
    run(game, 0.5, trigger);
    expect(game.shots.at(-1)!.hit).toBe('world');
    expect(game.hitMark).toBeNull();
  });

  it('mark nothing for a swing of the bat', () => {
    const { game, m } = facing('brute', 2);
    game.selectWeapon('bat');
    const before = m.health;
    run(game, 0.2, trigger);
    expect(before - m.health).toBeCloseTo(34, 5);
    expect(game.hitMark).toBeNull();
  });
});

describe('shooting', () => {
  it('works on foot only', () => {
    const { game } = town();
    game.selectWeapon('pistol');
    Object.assign(game.walker, game.entryPoint('maluch', -1));
    game.interact();
    expect(game.mode).toBe('maluch');
    expect(game.armory.current).toBeNull();
    run(game, 0.5, trigger);
    expect(game.shots).toHaveLength(0);
  });

  it('stops at the first thing it meets', () => {
    const { game, traffic, edge } = town();
    const near = bystander(traffic, edge, 10);
    const far = bystander(traffic, edge, 20);
    game.selectWeapon('rifle');
    run(game, dt, trigger);
    expect(game.shots[0].hit).toBe('person');
    expect(near.down).toBeGreaterThan(0);
    expect(far.down).toBe(0);
    // A wall stands 30 m north; a person behind it is safe.
    const hidden = bystander(traffic, edge, 40);
    traffic.people.splice(0, 2);
    game.shots.length = 0;
    run(game, 1.2, trigger);
    expect(game.shots[0].hit).toBe('world');
    expect(hidden.down).toBe(0);
    // Aiming down hits the ground in front of you.
    game.lookPitch = -0.6;
    game.shots.length = 0;
    run(game, 1.2, trigger);
    expect(game.shots[0].hit).toBe('world');
    expect(game.shots[0].to.y).toBeLessThan(0.05);
  });

  it('knocks people over; they get up and run, and gunshots scatter the crowd within 40 m', () => {
    const { game, traffic, edge } = town();
    const target = bystander(traffic, edge, 8);
    const nearby = bystander(traffic, edge, -30);
    const distant = traffic.addPerson(edge, true, 200 - 120);
    distant.pace = 0.0001;
    game.selectWeapon('pistol');
    run(game, dt, trigger);
    expect(target.down).toBeGreaterThan(2.5);
    expect(nearby.panic).toBeGreaterThan(7);
    expect(distant.panic).toBe(0);
    run(game, 3.2);
    expect(target.down).toBe(0);
    expect(target.panic).toBeGreaterThan(0);
    expect(target.speed).toBeGreaterThan(3);
    // Running away: farther than before.
    expect(Math.hypot(target.x - game.walker.x, target.z - game.walker.z)).toBeGreaterThan(8);
  });

  it('stalls an NPC sedan after five pistol hits, and the driver runs', () => {
    const { game, traffic, edge } = town();
    const car = traffic.addCar(edge, true, 200 + 12, 'cautious');
    // A sedan: tougher cars take more hits (specs/36-explosions.md).
    Object.assign(car, { style: 'sedan', health: toughnessOf.sedan });
    car.speed = 0;
    car.stunned = 1e9;
    game.walker.x = car.x;
    // Let traffic register the car, and aim at its doors rather than over its roof.
    run(game, dt);
    game.lookPitch = -0.03;
    game.selectWeapon('pistol');
    const people = traffic.people.length;
    run(game, 0.22 * 4 + 0.05, trigger);
    expect(car.disabled).toBe(true);
    expect(car.health).toBeLessThanOrEqual(0);
    expect(traffic.people.length).toBe(people + 1);
    expect(traffic.people.at(-1)!.panic).toBeGreaterThan(0);
  });

  it('defeats a coyote, which fades away, but only knocks a deer over', () => {
    const { game } = town();
    const wild = new Wildlife(game.world, () => 'open', { herds: 0, packs: 0, lions: 0, seed: 1 });
    game.wildlife = wild;
    const [coyote] = wild.addGroup('coyote', 0, -10, 1);
    coyote.state = 'roam';
    // Aim down a little, at a coyote's height 10 m away.
    game.lookPitch = -0.11;
    game.selectWeapon('rifle');
    run(game, dt, trigger);
    expect(coyote.state).toBe('defeated');
    run(game, 2.1);
    expect(wild.animals).not.toContain(coyote);
    const [deer] = wild.addGroup('deer', 0, -10, 1);
    for (let i = 0; i < 4; i++) run(game, 1.2, trigger);
    expect(wild.animals).toContain(deer);
    expect(['down', 'flee']).toContain(deer.state);
  });

  it('dents and wears your own parked car', () => {
    const { game } = town();
    game.walker.yaw = -Math.PI / 2; // face east, toward the Maluch at x = 30
    game.lookPitch = -0.02;
    game.selectWeapon('pistol');
    run(game, dt, trigger);
    const e = game.entry('maluch')!;
    expect(e.condition).toBeLessThan(100);
    expect(e.dents.length).toBe(1);
  });
});

describe('the bat', () => {
  it('hits and shoves someone in front, and misses someone behind', () => {
    const { game, traffic, edge } = town();
    const front = bystander(traffic, edge, 1.5);
    const behind = bystander(traffic, edge, -1.5);
    game.selectWeapon('bat');
    const at = { x: front.x, z: front.z };
    run(game, dt, trigger);
    run(game, 0.2);
    expect(front.down).toBeGreaterThan(0);
    // Knocked back as a rag doll.
    expect(Math.hypot(front.x - at.x, front.z - at.z)).toBeGreaterThan(0.1);
    expect(behind.down).toBe(0);
  });
});

describe('fists', () => {
  it('punch with nothing in hand, alternating hands, at their rate', () => {
    const a = new Armory(1);
    const hands: string[] = [];
    const times: number[] = [];
    for (let t = 0; t < 1.3; t += dt) {
      const fire = a.update(dt, true);
      if (fire) {
        expect(fire.weapon).toBe('fists');
        hands.push(fire.hand!);
        times.push(t);
      }
    }
    expect(times.length).toBe(4);
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeCloseTo(fistStats.rate, 1);
    expect(hands).toEqual(['right', 'left', 'right', 'left']);
    a.select('pistol');
    expect(a.update(dt, true)?.weapon).toBe('pistol');
  });

  it('knock over and shove someone in front, and miss someone behind or out of reach', () => {
    const { game, traffic, edge } = town();
    const front = bystander(traffic, edge, 1);
    const behind = bystander(traffic, edge, -1);
    const far = bystander(traffic, edge, 2.2);
    expect(game.armory.current).toBeNull();
    const at = { x: front.x, z: front.z };
    run(game, dt, trigger);
    run(game, 0.2);
    expect(game.swings.at(-1)?.hand).toBe('right');
    expect(front.down).toBeGreaterThan(0);
    expect(Math.hypot(front.x - at.x, front.z - at.z)).toBeGreaterThan(0.05);
    expect(behind.down).toBe(0);
    expect(far.down).toBe(0);
  });
});

describe('binoculars', () => {
  it('B raises and lowers them, the wheel zooms, and nothing fires while looking', () => {
    const { game } = town();
    game.selectWeapon('pistol');
    game.toggleBinoculars();
    expect(game.binoculars).toBe(6);
    // The wheel zooms instead of switching weapons, within 3× and 12×.
    for (let i = 0; i < 10; i++) game.cycleWeapon(1);
    expect(game.binoculars).toBe(12);
    for (let i = 0; i < 10; i++) game.cycleWeapon(-1);
    expect(game.binoculars).toBe(3);
    expect(game.armory.current).toBe('pistol');
    run(game, 0.3, trigger);
    expect(game.shots).toHaveLength(0);
    game.toggleBinoculars();
    expect(game.binoculars).toBe(0);
    run(game, 0.1, trigger);
    expect(game.shots.length).toBeGreaterThan(0);
  });

  it('R reloads a gun in hand on foot, and only with one out', () => {
    const { game } = town();
    expect(game.reloads).toBe(false);
    game.selectWeapon('bat');
    expect(game.reloads).toBe(false);
    game.selectWeapon('pistol');
    expect(game.reloads).toBe(true);
  });

  it("zoom round by touch: the Weapon button's one way wraps from 12× back to 3×", () => {
    const { game } = town();
    game.toggleBinoculars();
    const seen: number[] = [];
    for (let i = 0; i < 12; i++) {
      game.cycleWeapon(1, true);
      seen.push(game.binoculars);
    }
    expect(Math.max(...seen)).toBe(12);
    expect(seen).toContain(3);
    // Straight from 12× to 3×.
    expect(seen[seen.indexOf(12) + 1]).toBe(3);
    // The wheel still stops at the ends.
    for (let i = 0; i < 20; i++) game.cycleWeapon(1);
    expect(game.binoculars).toBe(12);
  });

  it('go down when the game pauses', () => {
    const { game } = town();
    game.toggleBinoculars();
    expect(game.binoculars).toBe(6);
    game.pause();
    expect(game.binoculars).toBe(0);
    game.resume();
    expect(game.binoculars).toBe(0);
  });

  it('look more slowly the closer they zoom', () => {
    const { game } = town();
    game.look(100, 0);
    const turn = -game.walker.yaw;
    game.walker.yaw = 0;
    game.toggleBinoculars();
    game.look(100, 0);
    expect(-game.walker.yaw).toBeCloseTo(turn / 6, 5);
  });

  it('come down when you run, pick a weapon or get in a vehicle, and B in a vehicle does nothing', () => {
    const { game } = town();
    game.toggleBinoculars();
    run(game, 0.2, new Set(['KeyW']));
    expect(game.binoculars).toBeGreaterThan(0);
    run(game, 0.2, new Set(['KeyW', 'ShiftLeft']));
    expect(game.binoculars).toBe(0);
    game.toggleBinoculars();
    game.selectWeapon('rifle');
    expect(game.binoculars).toBe(0);
    game.toggleBinoculars();
    Object.assign(game.walker, game.entryPoint('maluch', -1));
    game.interact();
    expect(game.mode).toBe('maluch');
    expect(game.binoculars).toBe(0);
    game.toggleBinoculars();
    expect(game.binoculars).toBe(0);
  });
});

describe('switching while running', () => {
  it('picks weapons while Shift and W are held', () => {
    const { game } = town();
    const keys = new Set(['KeyW', 'ShiftLeft']);
    run(game, 0.3, keys);
    expect(game.walker.speed).toBeGreaterThan(5);
    game.selectWeapon('pistol');
    run(game, 0.1, keys);
    expect(game.armory.current).toBe('pistol');
    game.selectWeapon('rifle');
    run(game, 0.1, keys);
    expect(game.armory.current).toBe('rifle');
  });
});

describe('the RPG', () => {
  it('is picked with 5, holds one rocket and reloads for 2.5 s', () => {
    expect(weaponIds).toContain('rpg');
    const s = weaponStats.rpg;
    expect(s).toMatchObject({ name: 'RPG', magazine: 1, reload: 2.5, range: 300 });
    const { game } = town();
    game.selectWeapon('rpg');
    expect(game.armory.current).toBe('rpg');
    run(game, 6, trigger);
    expect(game.shots.filter((s) => s.weapon === 'rpg')).toHaveLength(3);
  });

  it('fires a rocket from the muzzle toward the crosshair at 70 m/s', () => {
    const { game } = town();
    game.selectWeapon('rpg');
    run(game, dt, trigger);
    expect(game.rockets).toHaveLength(1);
    const r = game.rockets[0];
    expect(r.velocity.length()).toBeCloseTo(70, 1);
    // From about where the launcher is (one step's flight on), heading north (the way the player faces).
    expect(Math.hypot(r.position.x - game.walker.x, r.position.z - game.walker.z)).toBeLessThan(0.8 + 70 * dt);
    expect(r.velocity.z).toBeLessThan(-69);
  });

  it('blows up your parked Maluch 30 m away', () => {
    const { game } = town();
    // Face east, at the Maluch, aiming a touch down at its middle.
    game.walker.yaw = -Math.PI / 2;
    game.lookPitch = -0.025;
    game.selectWeapon('rpg');
    run(game, dt, trigger);
    run(game, 1);
    const m = game.entry('maluch')!;
    expect(m.burnt || m.burning !== undefined).toBe(true);
    expect(game.blasts.length).toBeGreaterThan(0);
  });

  it('blows up a city bus, a school bus, a fire engine or an SUV in one shot, but only hurts a Humvee and barely scratches a tank', () => {
    const shoot = (model: 'bus' | 'schoolBus' | 'fireEngine' | 'suv' | 'humvee' | 'tank') => {
      const game = testGame({}, [{ id: 'target', model, x: 30, z: 0, yaw: 0 }]);
      game.resume();
      // Face east, at its middle.
      Object.assign(game.walker, { x: 0, z: 0, yaw: -Math.PI / 2 });
      game.lookPitch = Math.atan2(specs[model].height / 2 - 1.6, 30);
      game.selectWeapon('rpg');
      run(game, dt, trigger);
      run(game, 1);
      return game.entry('target')!;
    };
    for (const model of ['bus', 'schoolBus', 'fireEngine', 'suv'] as const) {
      const e = shoot(model);
      // Going up at once, not burning on a fuse first.
      expect(e.burnt || (e.burning !== undefined && e.burning <= blastRules.chain), model).toBe(true);
    }
    const humvee = shoot('humvee');
    expect(humvee.burning).toBeUndefined();
    expect(humvee.condition).toBeLessThan(60);
    expect(shoot('tank').condition).toBeGreaterThan(90);
    expect(weaponStats.rpg.power).toEqual({ damage: 450, radius: 6, shove: 10 });
  });

  it('knocks a person over and sends people within 40 m running', () => {
    const { game, traffic, edge } = town();
    const target = bystander(traffic, edge, 20);
    const nearby = bystander(traffic, edge, -30);
    game.lookPitch = -0.02;
    game.selectWeapon('rpg');
    run(game, dt, trigger);
    run(game, 0.6);
    expect(target.down).toBeGreaterThan(0);
    expect(nearby.panic).toBeGreaterThan(0);
  });

  it("reaches a rival 200 m away in a deathmatch, as the RPG", () => {
    const { game } = town();
    const hits: (string | undefined)[] = [];
    game.rivals = {
      targets: (x, z, range) =>
        Math.hypot(x + 200, z) <= range + 8
          ? [{ kind: 'person', x: -200, z: 0, y0: 0, y1: 1.8, radius: 0.4, hit: (_d, _p, _pt, _m, w) => hits.push(w) }]
          : [],
    };
    // Facing west, over open ground.
    game.walker.yaw = Math.PI / 2;
    game.lookPitch = 0;
    game.selectWeapon('rpg');
    run(game, dt, trigger);
    run(game, 3.5);
    expect(hits).toContain('rpg');
    expect(matchRules.ranges.rpg).toBe(300);
  });

  it('hurts monsters as a shotgun does', () => {
    for (const kind of Object.values(monsterRules.kinds)) expect(kind.weak.rpg, JSON.stringify(kind.weak)).toBe(kind.weak.shotgun);
  });
});

describe('shooting while riding', () => {
  /** On the bike at the origin facing -z. */
  function onBike(model: 'bmx' | 'sportBike' = 'bmx', others: { id: string; model: 'sedan'; x: number; z: number; yaw: number }[] = [], weapon: 'pistol' | 'rifle' | null = null) {
    const game = testGame({}, [{ id: 'bike', model, x: 0, z: 0, yaw: 0 }, ...others]);
    game.resume();
    Object.assign(game.walker, game.entryPoint('bike', -1));
    game.selectWeapon(weapon);
    game.interact();
    expect(game.mode).toBe('bike');
    run(game, dt);
    return game;
  }

  it('draws the pistol, and only the pistol', () => {
    const game = onBike();
    game.selectWeapon('pistol');
    run(game, 0.1);
    expect(game.armory.current).toBe('pistol');
    for (const id of ['bat', 'shotgun', 'rifle', 'rpg'] as const) game.selectWeapon(id);
    expect(game.armory.current).toBe('pistol');
    expect(game.notice).toContain('one-handed');
    game.cycleWeapon(1);
    expect(game.armory.current).toBeNull();
    game.cycleWeapon(1);
    expect(game.armory.current).toBe('pistol');
    game.cycleWeapon(-1);
    expect(game.armory.current).toBeNull();
  });

  it('fires ahead, damaging a car there and never its own bike', () => {
    for (const model of ['bmx', 'sportBike'] as const) {
      const game = onBike(model, [{ id: 'target', model: 'sedan', x: 0, z: -20, yaw: Math.PI / 2 }]);
      game.selectWeapon('pistol');
      game.lookPitch = -0.03;
      run(game, 1, trigger);
      expect(game.armory.loaded.pistol).toBeLessThan(12);
      expect(game.entry('target')!.condition).toBeLessThan(100);
      expect(game.entry('bike')!.condition).toBe(100);
      // Shot right down past the bike itself, too.
      game.lookPitch = -0.6;
      run(game, 0.5, trigger);
      expect(game.entry('bike')!.condition).toBe(100);
    }
  });

  it('aims to the side, as far as 150° round', () => {
    const game = onBike();
    game.selectWeapon('pistol');
    game.look(Math.PI / 2 / 0.0025, 0);
    expect(game.lookYaw).toBeCloseTo(-Math.PI / 2, 2);
    run(game, dt, trigger);
    const shot = game.shots.at(-1)!;
    expect(shot.to.x).toBeGreaterThan(20);
    expect(Math.abs(shot.to.z)).toBeLessThan(10);
    game.look(1e5, 1e5);
    expect(game.lookYaw).toBeCloseTo((-150 * Math.PI) / 180, 3);
    expect(game.lookPitch).toBeCloseTo(-0.6, 3);
  });

  it('reloads on R', () => {
    const game = onBike();
    game.selectWeapon('pistol');
    run(game, 0.5, trigger);
    game.reloadWeapon();
    expect(game.armory.reloading).toBeGreaterThan(0);
  });

  it('keeps a pistol in hand getting on, and puts a rifle away', () => {
    expect(onBike('bmx', [], 'pistol').armory.current).toBe('pistol');
    expect(onBike('bmx', [], 'rifle').armory.current).toBeNull();
  });

  it('puts it away bailing out', () => {
    const game = onBike('sportBike');
    game.selectWeapon('pistol');
    run(game, 3, new Set(['KeyW']));
    game.interact();
    expect(game.armory.current).toBe('pistol');
    game.interact();
    run(game, 0.1);
    expect(game.mode).toBe('foot');
    expect(game.armory.current).toBeNull();
  });

  it('isn’t for heroes', () => {
    const game = onBike();
    game.hero = 'webshot';
    game.selectWeapon('pistol');
    expect(game.armory.current).toBeNull();
  });
});

// Past 20 m the line was sampled every metre with a 2 cm probe: shots went through poles and
// tree trunks (finding 4.23).
describe('what a shot hits along its line', () => {
  it('stops at a thin pole or trunk at any range, where it stands', () => {
    for (const [z, x, radius] of [
      [-12, 0, 0.1],
      [-60, 0, 0.1],
      [-60, 0.08, 0.1],
      [-347.5, -0.05, 0.06],
      [-800, 0, 0.6],
    ] as const) {
      const game = testGame({ obstacles: (qx, qz, r) => (Math.hypot(qx - x, qz - z) < r + radius + 1 ? [{ x, z, radius, height: 6 }] : []) }, []);
      const hit = game.raycast(new V3(0, 1.5, 0), new V3(0, 0, -1), 1000);
      expect(hit, `${radius} m pole at ${-z} m`).not.toBeNull();
      // On its near side, within 5 cm.
      const near = z + Math.sqrt(Math.max(0, radius * radius - x * x));
      expect(Math.abs(hit!.point.z - near), `${radius} m pole at ${-z} m`).toBeLessThan(0.05);
    }
  });

  it('flies over a post it passes above, and hits the ground where it comes down', () => {
    const game = testGame({ obstacles: (qx, qz) => (Math.hypot(qx, qz + 60) < 2 ? [{ x: 0, z: -60, radius: 0.1, height: 0.5 }] : []) }, []);
    expect(game.raycast(new V3(0, 1.5, 0), new V3(0, 0, -1), 300)).toBeNull();
    const down = new V3(0, -1, -100).normalize();
    const hit = game.raycast(new V3(0, 1.5, 0), down, 300)!;
    expect(hit.point.y).toBeCloseTo(0, 1);
    expect(hit.point.z).toBeCloseTo(-150, 0);
  });
});
