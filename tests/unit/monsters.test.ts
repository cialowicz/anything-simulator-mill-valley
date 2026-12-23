import { describe, expect, it } from 'vitest';
import { Monsters, monsterRules, monstersNearby, type Monster } from '../../src/gameplay/monsters';
import { Traffic, type RoadNetwork } from '../../src/gameplay/traffic';
import { buildEdge, Kind } from '../../src/world/map';
import { V3 } from '../../src/physics/math';
import type { Simulation } from '../../src/gameplay/simulation';
import { dt, otherPlayer, stepTown, testGame } from './helpers';

const safe = [{ x: 0, z: 0, radius: 100 }];
function setup(night = false, extra: Partial<ConstructorParameters<typeof Monsters>[2]> = {}) {
  const game = testGame({}, [{ id: 'maluch', model: 'maluch', x: 300, z: 300, yaw: 0 }]);
  game.resume();
  const monsters = new Monsters(game.world, () => 'open', { seed: 5, night: () => night, safe, groupsDay: 0, groupsNight: 0, ...extra });
  game.monsters = monsters;
  // Stand well outside the safe area.
  Object.assign(game.walker, { x: 300, z: 0 });
  return { game, monsters };
}
const run = (game: Simulation, seconds: number, each?: () => void, keys: Set<string> = new Set()) => {
  for (let t = 0; t < seconds; t += dt) {
    game.step(dt, keys);
    each?.();
  }
};
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

describe('where monsters roam', () => {
  it('never spawn in a safe area, and stop at its edge', () => {
    const { game, monsters } = setup(true, { groupsNight: 6 });
    monsters.spawnAll({ x: 60, z: 0 });
    expect(monsters.monsters.length).toBeGreaterThan(0);
    for (const m of monsters.monsters) expect(Math.hypot(m.x, m.z)).toBeGreaterThan(100);
    // Lure a zombie toward the safe area: the player stands just inside it.
    monsters.monsters.length = 0;
    monsters.groups.length = 0;
    const [z] = monsters.addGroup('zombie', 130, 0, 1);
    Object.assign(game.walker, { x: 95, z: 0 });
    let closest = Infinity;
    run(game, 30, () => (closest = Math.min(closest, Math.hypot(z.x, z.z))));
    expect(closest).toBeGreaterThan(98);
    expect(closest).toBeLessThan(103);
  });

  // They froze at the water's edge: stand across a creek and they lined up as targets (finding 4.30).
  it('skirt a creek they can’t cross, then give up, rather than lining up on its bank', () => {
    const creek = (x: number) => x > 150 && x < 165;
    const { game, monsters } = setup(false);
    const water = new Monsters(game.world, (x) => (creek(x) ? 'water' : 'open'), { seed: 5, night: () => false, safe, groupsDay: 0, groupsNight: 0 });
    game.monsters = water;
    void monsters;
    const [z] = water.addGroup('zombie', 135, 0, 1);
    Object.assign(game.walker, { x: 168, z: 0 });
    let still = 0;
    run(game, 30, () => {
      expect(creek(z.x)).toBe(false);
      if (z.speed === 0 && z.x > 147) still += dt;
    });
    expect(still).toBeLessThan(3);
  });

  // Spec 19 says out of sight; a pack could appear 90 m ahead on open grass.
  it('turn up behind you or far off as the night goes on, never close in front', () => {
    const { game, monsters } = setup(true, { groupsNight: 8 });
    Object.assign(game.walker, { x: 600, z: 0, yaw: 0 });
    const seen = new Set<number>();
    let ahead = 0,
      total = 0;
    run(game, 40, () => {
      for (const g of monsters.groups) {
        if (seen.has(g.id)) continue;
        seen.add(g.id);
        const m = g.members[0];
        const dx = m.x - game.walker.x,
          dz = m.z - game.walker.z;
        const d = Math.hypot(dx, dz);
        total++;
        // Facing north (−z).
        if (d < monsterRules.sight && -dz / d > 0.3) ahead++;
      }
    });
    expect(total).toBeGreaterThan(4);
    expect(ahead).toBe(0);
  });

  it('come in the listed group sizes, more at night, with runners only after dark', () => {
    const count = (night: boolean) => {
      const { monsters } = setup(night, { groupsDay: 3, groupsNight: 6 });
      monsters.spawnAll({ x: 400, z: 0 });
      return monsters;
    };
    const day = count(false),
      night = count(true);
    expect(night.groups.length).toBeGreaterThan(day.groups.length);
    expect(day.monsters.some((m) => m.kind === 'runner')).toBe(false);
    let runners = 0;
    for (let seed = 1; seed < 20; seed++) {
      const { monsters } = setup(true, { groupsNight: 6, seed });
      monsters.spawnAll({ x: 400, z: 0 });
      for (const g of monsters.groups) {
        const n = g.members.length;
        if (g.kind === 'zombie') expect(n).toBeGreaterThanOrEqual(4), expect(n).toBeLessThanOrEqual(8);
        if (g.kind === 'runner') expect(n).toBeLessThanOrEqual(2), runners++;
        if (g.kind === 'brute') expect(n).toBe(1);
        if (g.kind === 'slime') expect(n).toBeGreaterThanOrEqual(2), expect(n).toBeLessThanOrEqual(4);
      }
    }
    expect(runners).toBeGreaterThan(0);
  });
});

describe('each monster', () => {
  it('zombies shamble, lurch close up, and bite for 6', () => {
    const { game, monsters } = setup();
    const [z] = monsters.addGroup('zombie', 330, 0, 1);
    let farFastest = 0,
      nearFastest = 0;
    run(game, 25, () => {
      const d = dist(z, game.walker);
      if (d > 9) farFastest = Math.max(farFastest, z.speed);
      else nearFastest = Math.max(nearFastest, z.speed);
    });
    expect(farFastest).toBeLessThanOrEqual(1.1 + 1e-6);
    expect(nearFastest).toBeLessThanOrEqual(2 + 1e-6);
    expect(nearFastest).toBeGreaterThan(1.5);
    expect(game.health).toBeLessThan(100);
    expect((100 - game.health) % 6).toBeCloseTo(0, 5);
  });

  it('runners sprint and go down to any hit', () => {
    const { game, monsters } = setup(true);
    const [r] = monsters.addGroup('runner', 335, 0, 1);
    let reached = Infinity;
    run(game, 6, () => {
      if (dist(r, game.walker) < 3 && reached === Infinity) reached = game.time;
    });
    expect(reached).toBeLessThan(6);
    monsters.hit(r, 1, { x: 1, z: 0 }, false, 'pistol');
    expect(r.state).toBe('down');
  });

  it('brutes shrug off the bat, take double from the rifle, and smash you flying', () => {
    const { game, monsters } = setup();
    const [b] = monsters.addGroup('brute', 303, 0, 1);
    const before = { x: b.x, z: b.z };
    monsters.hit(b, 34, { x: 3, z: 0 }, true, 'bat');
    expect(b.state).not.toBe('down');
    expect(dist(b, before)).toBeLessThan(0.01);
    const health = b.health;
    monsters.hit(b, 70, { x: 1, z: 0 }, false, 'rifle');
    expect(health - b.health).toBeCloseTo(140, 6);
    let flung = false;
    run(game, 4, () => {
      flung ||= game.walker.tumble !== null;
    });
    expect(game.health).toBeLessThanOrEqual(70 + 1e-6);
    expect(flung).toBe(true);
  });

  // The smash landed the instant you were in reach: nothing to see coming, nothing to do about it.
  it('brutes raise their fists before a smash, long enough to step out of it', () => {
    const start = () => {
      const { game, monsters } = setup();
      const [b] = monsters.addGroup('brute', 301.5, 0, 1);
      run(game, 0.1);
      expect(b.windup).toBeGreaterThan(0.6);
      return { game, monsters, b };
    };
    // Stand there: nothing for most of a second, then flying.
    const stay = start();
    run(stay.game, 0.6);
    expect(stay.game.health).toBe(100);
    expect(stay.b.speed).toBe(0);
    run(stay.game, 0.3);
    expect(stay.game.health).toBeLessThanOrEqual(70 + 1e-6);
    expect(stay.monsters.slams).toHaveLength(1);
    // Step back, or round behind it: it misses.
    for (const to of [{ x: 298, z: 0 }, { x: 303.2, z: 0 }]) {
      const { game, monsters } = start();
      run(game, 0.4);
      Object.assign(game.walker, to);
      run(game, 0.45);
      expect(monsters.slams).toHaveLength(1);
      expect(game.health).toBe(100);
    }
  });

  it('enough damage at once staggers a brute out of its smash, but not again for 3 s', () => {
    const { game, monsters } = setup();
    const [b] = monsters.addGroup('brute', 301.5, 0, 1);
    b.health = 5000;
    run(game, 0.3);
    monsters.hit(b, 34, { x: 1, z: 0 }, true, 'bat');
    expect(b.windup).toBeGreaterThan(0);
    monsters.hit(b, 70, { x: 1, z: 0 }, false, 'rifle');
    expect(b.windup ?? 0).toBe(0);
    expect(b.flinch).toBeCloseTo(0.9, 5);
    run(game, 0.8);
    expect(game.health).toBe(100);
    // Back at it, and this time it won't be stopped.
    run(game, 0.4);
    expect(b.windup).toBeGreaterThan(0);
    monsters.hit(b, 70, { x: 1, z: 0 }, false, 'rifle');
    expect(b.windup).toBeGreaterThan(0);
    run(game, 0.8);
    expect(game.health).toBeLessThan(100);
  });

  it('a bullet stops a zombie for a moment, and not a slime', () => {
    const { game, monsters } = setup();
    const [z] = monsters.addGroup('zombie', 320, 0, 1);
    const [s] = monsters.addGroup('slime', 320, 12, 1);
    run(game, 0.5);
    const from = { z: z.x, s: s.x };
    monsters.hit(z, 20, { x: 2, z: 0 }, false, 'pistol');
    monsters.hit(s, 20, { x: 2, z: 0 }, false, 'pistol');
    run(game, 0.3);
    expect(z.speed).toBe(0);
    expect(z.x - from.z).toBeCloseTo(0.25, 2);
    expect(s.x).toBeLessThan(from.s - 0.3);
    run(game, 1);
    expect(z.speed).toBeGreaterThan(0);
    expect(z.x).toBeLessThan(from.z);
  });

  it('stops a car that drives into a brute, and the car is damaged', () => {
    const { game, monsters } = setup();
    monsters.addGroup('brute', 300, 285, 1);
    Object.assign(game.walker, game.entryPoint('maluch', -1));
    game.interact();
    const car = game.car!;
    car.body.wake();
    car.body.velocity = car.body.forward.scale(12);
    const b = monsters.monsters[0];
    b.state = 'wander';
    run(game, 3);
    expect(car.body.position.z).toBeGreaterThan(285);
    expect(game.entry('maluch')!.condition).toBeLessThan(100);
  });

  it('slimes shrug off bullets, hate the bat, and split once', () => {
    const { monsters } = setup();
    const [s] = monsters.addGroup('slime', 320, 0, 1);
    const h = s.health;
    monsters.hit(s, 20, { x: 1, z: 0 }, false, 'pistol');
    expect(h - s.health).toBeCloseTo(12, 6);
    monsters.hit(s, 34, { x: 1, z: 0 }, true, 'bat');
    expect(h - s.health).toBeCloseTo(80, 6);
    expect(s.state).toBe('defeated');
    const small = monsters.monsters.filter((m) => m.kind === 'smallSlime');
    expect(small).toHaveLength(2);
    for (const m of small) {
      expect(m.health).toBe(25);
      monsters.hit(m, 100, { x: 1, z: 0 }, false, 'rifle');
    }
    expect(monsters.monsters.filter((m) => m.kind === 'smallSlime' && m.state !== 'defeated')).toHaveLength(0);
    expect(monsters.monsters.filter((m) => m.kind === 'smallSlime')).toHaveLength(2);
  });

  // The second act's (specs/49-the-tide-things.md#tide-pools).
  it('scuttlers walk out of the sea where a zombie turns back, pinch for 4, and flip over at any hit', () => {
    const { game } = setup();
    // The sea east of x = 340; you stand on the beach west of it.
    const sea = new Monsters(game.world, (x) => (x > 340 ? 'water' : 'open'), { seed: 5, night: () => false, safe, groupsDay: 0, groupsNight: 0 });
    game.monsters = sea;
    const [s] = sea.addGroup('scuttler', 380, 0, 1);
    const [z] = sea.addGroup('zombie', 330, 30, 1);
    s.state = 'chase';
    let dry = Infinity;
    const health = game.health;
    // 80 m at 4 m/s, 40 of it through the water.
    run(game, 25, () => {
      expect(z.x).toBeLessThan(341);
      if (s.x < 340) dry = Math.min(dry, game.time);
    });
    expect(dry).toBeLessThan(25);
    expect(dist(s, game.walker)).toBeLessThan(3);
    expect(health - game.health).toBeGreaterThan(0);
    expect((health - game.health) % 4).toBe(0);
    sea.hit(s, 1, { x: 1, z: 0 }, false, 'pistol');
    expect(s.state).toBe('down');
    expect(s.health).toBe(29);
  });

  it('swimmers swim to you through water at the surface, stop at the shore, and claw a boat they reach', () => {
    // Sea level at the flat ground, so a swimmer at the surface is level with you.
    const game = testGame({ waterLevel: 0 }, [{ id: 'skiff', model: 'runabout', x: 420, z: 0, yaw: 0 }]);
    game.resume();
    Object.assign(game.walker, { x: 300, z: 0 });
    // The sea east of x = 340; you stand on the beach west of it.
    const sea = new Monsters(game.world, (x) => (x > 340 ? 'water' : 'open'), { seed: 5, night: () => true, safe, groupsDay: 0, groupsNight: 0 });
    game.monsters = sea;
    const [s] = sea.addGroup('swimmer', 380, 0, 1);
    s.state = 'chase';
    expect(s.y).toBe(game.world.waterLevel - monsterRules.swim);
    let closest = Infinity;
    run(game, 20, () => {
      expect(s.x).toBeGreaterThan(340);
      closest = Math.min(closest, s.x);
    });
    // It came to the water's edge, as near as it could get.
    expect(closest).toBeLessThan(346);
    expect(s.y).toBe(game.world.waterLevel - monsterRules.swim);
    // Out in a boat: it comes and claws it.
    Object.assign(game.walker, game.entryPoint('skiff', -1));
    game.interact();
    expect(game.mode).toBe('skiff');
    s.wary = 0;
    s.state = 'chase';
    const condition = game.entry('skiff')!.condition;
    run(game, 25);
    expect(dist(s, game.entry('skiff')!.physics.body.position)).toBeLessThan(5);
    expect(game.entry('skiff')!.condition).toBeLessThan(condition);
  });

  it('an egg cluster never moves or fights back, and the bat does double', () => {
    const { game, monsters } = setup();
    const [c] = monsters.addGroup('clutch', 302, 0, 1);
    const health = game.health;
    run(game, 5);
    expect([c.x, c.z]).toEqual([302, 0]);
    expect(game.health).toBe(health);
    monsters.hit(c, 34, { x: 1, z: 0 }, true, 'bat');
    expect(c.health).toBe(monsterRules.kinds.clutch.health - 68);
    expect(c.state).not.toBe('down');
    monsters.hit(c, 999, { x: 1, z: 0 }, false, 'rifle');
    expect(c.state).toBe('defeated');
  });

  it('zombies take extra from shotgun pellets, and the defeated fade away', () => {
    const { game, monsters } = setup();
    const [z] = monsters.addGroup('zombie', 340, 0, 1);
    monsters.hit(z, 9, { x: 1, z: 0 }, false, 'shotgun');
    expect(monsterRules.kinds.zombie.health - z.health).toBeCloseTo(13.5, 6);
    monsters.hit(z, 100, { x: 1, z: 0 }, false, 'rifle');
    expect(z.state).toBe('defeated');
    run(game, 2.1);
    expect(monsters.monsters).not.toContain(z);
  });
});

describe('vehicles and townspeople', () => {
  it('a car at 10 m/s knocks down and defeats a zombie; zombies claw at a car you sit in', () => {
    const { game, monsters } = setup();
    const [z] = monsters.addGroup('zombie', 300, 290, 1);
    Object.assign(game.walker, game.entryPoint('maluch', -1));
    game.interact();
    const car = game.car!;
    car.body.wake();
    car.body.velocity = car.body.forward.scale(10);
    let hit = false;
    run(game, 1.5, () => (hit ||= z.state === 'defeated'), new Set(['KeyW']));
    expect(hit).toBe(true);
    // Park and let a pack surround the car.
    car.body.velocity = new V3(0, 0, 0);
    const pack = monsters.addGroup('zombie', car.body.position.x + 6, car.body.position.z, 5) as Monster[];
    expect(pack).toHaveLength(5);
    run(game, 20, undefined, new Set(['Space']));
    expect(game.entry('maluch')!.condition).toBeLessThan(90);
  });

  it('a car at 6 m/s bowls a zombie over as a rag doll, and it gets up where it lands', () => {
    const { game, monsters } = setup();
    const [z] = monsters.addGroup('zombie', 300, 292, 1);
    Object.assign(game.walker, game.entryPoint('maluch', -1));
    game.interact();
    const car = game.car!;
    car.body.wake();
    for (let s = 0; s < 2 && z.state !== 'down'; s += dt) {
      car.body.velocity = car.body.forward.scale(6);
      game.step(dt, new Set());
    }
    expect(z.state).toBe('down');
    expect(z.doll).toBeTruthy();
    car.body.velocity = new V3(0, 0, 0);
    let rest: V3 | null = null;
    run(game, 8, () => {
      if (z.doll?.settled && !rest) rest = z.doll.center;
    });
    expect(z.state).not.toBe('down');
    expect(z.doll).toBeFalsy();
    expect(rest).not.toBeNull();
    // Getting up from where the doll lay (it may have shambled a little since).
    expect(Math.hypot(z.x - rest!.x, z.z - rest!.z)).toBeLessThan(6);
  });

  it('defeated zombies fall as rag dolls while they fade', () => {
    const { monsters } = setup();
    const [z] = monsters.addGroup('zombie', 340, 0, 1);
    monsters.hit(z, 100, { x: 2, z: 0 }, false, 'rifle');
    expect(z.state).toBe('defeated');
    expect(z.doll).toBeTruthy();
  });

  it('pedestrians run from monsters within 20 m', () => {
    const { game, monsters } = setup();
    const nodes = [
      { x: 200, z: 0 },
      { x: 400, z: 0 },
    ];
    const network: RoadNetwork = { nodes, edges: [buildEdge(0, 0, 1, nodes, Kind.Residential, 8)] };
    const traffic = new Traffic(network, game.world, { cars: 0, people: 0, seed: 1 });
    game.npcs = traffic;
    const near = traffic.addPerson(network.edges[0], true, 60);
    const far = traffic.addPerson(network.edges[0], true, 190);
    near.cycle = far.cycle = null;
    monsters.addGroup('zombie', 270, 10, 1);
    run(game, 0.2);
    expect(near.panic).toBeGreaterThan(0);
    expect(far.panic).toBe(0);
  });
});

describe('with several players', () => {
  it('go for the nearer player, and hurt only them', () => {
    const { game, monsters } = setup();
    const [z] = monsters.addGroup('zombie', 300, 30, 1);
    const leo = otherPlayer('leo', 300, 36);
    const health = game.health;
    stepTown(game, monsters, [leo.player], 8);
    expect(dist(z, leo.player)).toBeLessThan(dist(z, game.walker));
    expect(leo.log.some((l) => l.startsWith('hurt'))).toBe(true);
    expect(game.health).toBe(health);
  });
});

describe('the Monsters nearby! warning', () => {
  const at = (x: number, y: number, z: number) => [{ x, y, z }];
  it('shows when one is within 60 m at your height', () => {
    expect(monstersNearby({ x: 0, y: 10, z: 0 }, at(40, 10, 30))).toBe(true);
    expect(monstersNearby({ x: 0, y: 10, z: 0 }, at(61, 10, 0))).toBe(false);
    expect(monstersNearby({ x: 0, y: 0, z: 0 }, [])).toBe(false);
  });
  it('counts height: not when you fly high over them or stand far above', () => {
    expect(monstersNearby({ x: 0, y: 300, z: 0 }, at(0, 0, 0))).toBe(false);
    // 40 m across and 50 m down is 64 m away.
    expect(monstersNearby({ x: 0, y: 50, z: 0 }, at(40, 0, 0))).toBe(false);
    expect(monstersNearby({ x: 0, y: 30, z: 0 }, at(40, 0, 0))).toBe(true);
    // From below too.
    expect(monstersNearby({ x: 0, y: 0, z: 0 }, at(0, 80, 0))).toBe(false);
  });
});
