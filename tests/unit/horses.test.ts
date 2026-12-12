// Horse Hill's herd, riding and taming (specs/44-horses.md).
import { describe, expect, it } from 'vitest';
import { Horses, horseRoster, horseRules, loadTamed, type Horse, type HorseStorage, type Pasture } from '../../src/gameplay/horses';
import type { Simulation } from '../../src/gameplay/simulation';
import type { FlatWorldOptions } from '../../src/physics/world';
import { dt, testGame } from './helpers';
import { saveKeys } from '../../src/gameplay/saves';

/** Four patches of open grass, water west of x = -150, and stalls by the yard. */
const pasture: Pasture = {
  paddocks: [
    { x: 0, z: 100, range: 30 },
    { x: 120, z: 100, range: 30 },
    { x: 0, z: 240, range: 30 },
    { x: 120, z: 240, range: 30 },
  ],
  stalls: [
    { x: -40, z: 40, yaw: 0 },
    { x: -46, z: 40, yaw: 0 },
    { x: -52, z: 40, yaw: 0 },
  ],
  ok: (x) => x > -140,
  water: (x) => x < -150,
};

function memory(): HorseStorage {
  const kept = new Map<string, string>();
  return { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) };
}

function setup(o: { storage?: HorseStorage; world?: FlatWorldOptions } = {}) {
  const game = testGame(o.world ?? { height: (x) => (x < -150 ? -3 : 0), waterLevel: 0 }, [{ id: 'maluch', model: 'maluch', x: 2.5, z: -60, yaw: 0 }]);
  game.resume();
  const horses = new Horses(game.world, pasture, { seed: 3, storage: o.storage });
  game.horses = horses;
  return { game, horses };
}

const run = (game: Simulation, seconds: number, keys: string[] = [], each?: () => void) => {
  const set = new Set(keys);
  for (let t = 0; t < seconds; t += dt) {
    game.step(dt, set);
    each?.();
  }
};
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** Puts one horse alone at (x, z), still, the others far off. */
function alone(horses: Horses, id: string, x: number, z: number, yaw = 0) {
  let i = 0;
  for (const h of horses.horses) if (h.id !== id) Object.assign(h, { x: 1500 + 5 * i++, z: 1500, left: { x: 1500 + 5 * i, z: 1500 } });
  const h = horses.horse(id)!;
  Object.assign(h, { x, z, yaw, state: 'graze', left: { x, z }, drift: { x, z, time: 1e9 }, speed: 0 });
  return h;
}

/** Stands the walker at (x, z) facing the horse. */
function face(game: Simulation, h: { x: number; z: number }, x: number, z: number) {
  Object.assign(game.walker, { x, z, y: 0, yaw: Math.atan2(-(h.x - x), -(h.z - z)) });
}

/** Swings up onto `h` from beside it. */
function mount(game: Simulation, h: Horse) {
  face(game, h, h.x - 1.5, h.z);
  run(game, dt);
  game.interact();
  expect(game.horses!.riding).toBe(h);
}

/** Presses Space every `every` seconds for up to `seconds`, until the struggle ends. */
function soothe(game: Simulation, every: number, seconds: number) {
  let t = 0,
    next = 0;
  for (; t < seconds && game.horses!.struggle; t += dt) {
    const press = t >= next;
    if (press) next += every;
    game.step(dt, new Set(press ? ['Space'] : []));
  }
  return t;
}

describe('the herd', () => {
  it('has ten named horses, three of them wild and much the fastest', () => {
    expect(horseRoster).toHaveLength(10);
    expect(new Set(horseRoster.map((h) => h.name)).size).toBe(10);
    expect(new Set(horseRoster.map((h) => h.kind)).size).toBe(10);
    const wild = horseRoster.filter((h) => h.presses !== undefined);
    expect(wild.map((h) => h.name)).toEqual(['Comet', 'Ember', 'Storm']);
    const gentle = Math.max(...horseRoster.filter((h) => h.presses === undefined).map((h) => h.top));
    for (const h of wild) expect(h.top).toBeGreaterThanOrEqual(gentle + 3);
  });

  it('wanders in groups that keep together, move to new patches, keep to the grass and graze slowly', () => {
    const { game, horses } = setup();
    Object.assign(game.walker, { x: 60, z: 20 });
    const start = horses.horses.map((h) => ({ x: h.x, z: h.z }));
    let moved = 0;
    run(game, 180, [], () => {
      for (const h of horses.horses) {
        expect(pasture.ok(h.x, h.z)).toBe(true);
        if (h.state === 'graze') expect(h.speed).toBeLessThan(2);
        const group = horses.horses.filter((o) => o.paddock === h.paddock);
        const mid = { x: group.reduce((s, o) => s + o.x, 0) / group.length, z: group.reduce((s, o) => s + o.z, 0) / group.length };
        expect(dist(h, mid)).toBeLessThan(25);
        expect(dist(h, pasture.paddocks[h.paddock])).toBeLessThan(pasture.paddocks[h.paddock].range + 15);
      }
    });
    horses.horses.forEach((h, i) => (moved += dist(h, start[i]) > 5 ? 1 : 0));
    expect(moved).toBeGreaterThanOrEqual(5);
  });

  it('stops you walking through a horse', () => {
    const { game, horses } = setup();
    const h = alone(horses, 'clover', 0, 40);
    face(game, h, 0, 46);
    run(game, 3, ['KeyW']);
    expect(dist(game.walker, h)).toBeGreaterThan(0.75);
  });
});

describe('creeping up', () => {
  it('warns and then bolts from someone walking up to a wild horse', () => {
    const { game, horses } = setup();
    const comet = alone(horses, 'comet', 0, 40);
    face(game, comet, 0, 60);
    let warned = false,
      closest = Infinity;
    run(game, 5, ['KeyW'], () => {
      if (comet.state === 'wary') warned = true;
      closest = Math.min(closest, dist(game.walker, comet));
    });
    expect(warned).toBe(true);
    expect(closest).toBeGreaterThan(3);
    expect(dist(game.walker, comet)).toBeGreaterThan(20);
  });

  it('lets you creep right up to it with C', () => {
    const { game, horses } = setup();
    const comet = alone(horses, 'comet', 0, 40);
    face(game, comet, 0, 56);
    run(game, 9.5, ['KeyW', 'KeyC']);
    expect(game.walker.sneaking).toBe(true);
    expect(game.walker.speed).toBeLessThanOrEqual(1.5);
    expect(comet.state).not.toBe('bolt');
    expect(dist(game.walker, comet)).toBeLessThan(horseRules.reach);
  });

  it('relaxes if you stop during the warning', () => {
    const { game, horses } = setup();
    const comet = alone(horses, 'comet', 0, 40);
    face(game, comet, 0, 56);
    let t = 0;
    while (comet.state !== 'wary' && t++ < 600) run(game, dt, ['KeyW']);
    expect(comet.state).toBe('wary');
    run(game, 4);
    expect(comet.state).not.toBe('bolt');
    expect(comet.wariness).toBe(0);
    expect(dist(game.walker, comet)).toBeLessThan(16);
  });

  it("doesn't bother a gentle horse", () => {
    const { game, horses } = setup();
    const clover = alone(horses, 'clover', 0, 40);
    face(game, clover, 0, 56);
    run(game, 4, ['KeyW', 'ShiftLeft']);
    expect(clover.state).not.toBe('bolt');
    expect(dist(game.walker, clover)).toBeLessThan(2);
  });

  it('sends any horse off at a shot', () => {
    const { game, horses } = setup();
    const clover = alone(horses, 'clover', 0, 40);
    face(game, clover, 15, 60);
    game.walker.yaw = Math.PI;
    game.selectWeapon('pistol');
    run(game, 0.5, ['Mouse0']);
    expect(clover.state).toBe('bolt');
  });
});

describe('riding', () => {
  // The prompt offered a haircut on horseback beside a shop, while E got you off the horse:
  // the prompt and the key each kept their own order (finding 4.22).
  it('names what E does on horseback beside a shop: getting off, which E does', () => {
    const { game, horses } = setup();
    const clover = alone(horses, 'clover', 0, 40);
    mount(game, clover);
    game.spots = [{ kind: 'barber', name: "Russ' Barber Shop", x: 1, z: 40, yaw: 0 }];
    const visits: string[] = [];
    game.onVisit = (spot) => visits.push(spot.kind);
    run(game, 0.2);
    expect(game.eAction()).toMatchObject({ kind: 'getOff' });
    game.interact();
    expect(horses.riding).toBeNull();
    expect(visits).toEqual([]);
    // Off the horse, the shop is next.
    Object.assign(game.walker, { x: 1.5, z: 40 });
    expect(game.eAction()).toMatchObject({ kind: 'visit' });
    game.interact();
    expect(visits).toEqual(['barber']);
  });

  it('mounts a gentle horse with E, trots, gallops, stops and gets off', () => {
    const { game, horses } = setup();
    const clover = alone(horses, 'clover', 0, 40);
    mount(game, clover);
    expect(horses.struggle).toBeNull();
    run(game, 3, ['KeyW']);
    expect(clover.speed).toBeCloseTo(horseRules.trot, 0);
    expect(dist(game.walker, clover)).toBeLessThan(0.01);
    expect(game.walker.speed).toBeCloseTo(clover.speed, 5);
    run(game, 5, ['KeyW', 'ShiftLeft']);
    expect(Math.abs(clover.speed - clover.top)).toBeLessThan(1);
    // Too fast to get off.
    game.interact();
    expect(horses.riding).toBe(clover);
    expect(game.notice).toContain('Slow down');
    run(game, 3, ['KeyS']);
    run(game, 0.2);
    expect(Math.abs(clover.speed)).toBeLessThan(1.5);
    game.interact();
    expect(horses.riding).toBeNull();
    expect(dist(game.walker, clover)).toBeLessThan(2);
    expect(dist(game.walker, clover)).toBeGreaterThan(0.9);
  });

  it('steers with A and D', () => {
    const { game, horses } = setup();
    const clover = alone(horses, 'clover', 0, 40);
    mount(game, clover);
    run(game, 0.8, ['KeyW', 'KeyA']);
    // Left is positive yaw.
    expect(clover.yaw).toBeGreaterThan(1);
  });

  it('rides on the arrow keys as on WASD', () => {
    const ride = (keys: string[]) => {
      const { game, horses } = setup();
      const clover = alone(horses, 'clover', 0, 40);
      mount(game, clover);
      run(game, 0.8, keys);
      return { yaw: clover.yaw, speed: clover.speed };
    };
    expect(ride(['ArrowUp', 'ArrowLeft'])).toEqual(ride(['KeyW', 'KeyA']));
    expect(ride(['ArrowDown', 'ArrowRight'])).toEqual(ride(['KeyS', 'KeyD']));
  });

  it('gallops faster on a wild horse once tamed', () => {
    const storage = memory();
    storage.setItem(saveKeys.horses.key, JSON.stringify(['comet']));
    const { game, horses } = setup({ storage });
    const comet = alone(horses, 'comet', 0, 40, Math.PI);
    mount(game, comet);
    expect(horses.struggle).toBeNull();
    run(game, 6, ['KeyW', 'ShiftLeft']);
    expect(Math.abs(comet.speed - 15.6)).toBeLessThan(1);
  });

  it('jumps over a meter', () => {
    const { game, horses } = setup();
    const clover = alone(horses, 'clover', 0, 40);
    mount(game, clover);
    let high = 0;
    run(game, dt, ['Space']);
    run(game, 1.5, ['Space'], () => (high = Math.max(high, clover.y)));
    expect(high).toBeGreaterThan(1.2);
    expect(clover.y).toBeCloseTo(0, 2);
    expect(game.health).toBe(100);
  });

  it("won't wade deep water", () => {
    const { game, horses } = setup();
    const clover = alone(horses, 'clover', -135, 40, Math.PI / 2);
    mount(game, clover);
    run(game, 8, ['KeyW']);
    expect(clover.x).toBeGreaterThan(-151);
    expect(clover.x).toBeLessThan(-145);
  });

  it('stops at a wall', () => {
    const wall = { x: 0, z: 0, radius: 10, height: 3, box: { hx: 10, hz: 0.2, yaw: 0 } };
    const { game, horses } = setup({ world: { obstacles: () => [wall] } });
    const clover = alone(horses, 'clover', 0, 25);
    mount(game, clover);
    run(game, 8, ['KeyW', 'ShiftLeft']);
    expect(clover.z).toBeGreaterThan(0.6);
    expect(clover.z).toBeLessThan(2.5);
  });

  it('puts you off when you are moved away, leaving the horse where it was', () => {
    const { game, horses } = setup();
    const clover = alone(horses, 'clover', 0, 40);
    mount(game, clover);
    game.travel({ x: 80, z: -20, yaw: 0 });
    expect(horses.riding).toBeNull();
    run(game, 1);
    expect(dist(clover, { x: 0, z: 40 })).toBeLessThan(2);
    expect(game.walker.x).toBe(80);
  });

  it('keeps you in the saddle when fast travel is refused', () => {
    const { game, horses } = setup();
    const clover = alone(horses, 'clover', 0, 40);
    mount(game, clover);
    game.knockedOut = 0;
    game.wanted = { jailed: false, state: 'chase' } as never;
    expect(game.travel({ x: 80, z: -20, yaw: 0 })).toBe(false);
    expect(horses.riding).toBe(clover);
  });

  it('puts two-handed weapons away and keeps them there', () => {
    const { game, horses } = setup();
    const clover = alone(horses, 'clover', 0, 40);
    game.selectWeapon('bat');
    mount(game, clover);
    expect(game.armory.current).toBeNull();
    for (const id of ['bat', 'rifle', 'shotgun', 'rpg'] as const) game.selectWeapon(id);
    run(game, 0.5, ['Mouse0']);
    expect(game.armory.current).toBeNull();
    expect(game.shots).toHaveLength(0);
  });

  it('shoots the pistol from the saddle, the mouse aiming while A still steers', () => {
    const { game, horses } = setup();
    const clover = alone(horses, 'clover', 0, 40);
    mount(game, clover);
    game.selectWeapon('pistol');
    run(game, 0.5, ['Mouse0']);
    expect(game.armory.current).toBe('pistol');
    expect(game.shots.length).toBeGreaterThan(0);
    // The shots leave from the saddle, ahead.
    expect(game.shots[0].from.y).toBeGreaterThan(1.5);
    expect(game.shots[0].to.z).toBeLessThan(clover.z - 5);
    // The mouse turns the aim, not the horse.
    const heading = clover.yaw;
    game.look(400, 0);
    run(game, 1, ['KeyW']);
    expect(clover.yaw).toBeCloseTo(heading, 3);
    expect(game.lookYaw).toBeLessThan(-0.5);
    run(game, 1, ['KeyW', 'KeyA']);
    expect(clover.yaw).toBeGreaterThan(heading + 0.5);
    // Put away, the mouse steers again.
    game.selectWeapon(null);
    expect(game.lookYaw).toBe(0);
    const yaw = game.walker.yaw;
    game.look(200, 0);
    expect(game.walker.yaw).toBeLessThan(yaw - 0.2);
  });

  it('takes both hands to tame a wild one', () => {
    const { game, horses } = setup();
    const comet = alone(horses, 'comet', 0, 40);
    game.selectWeapon('pistol');
    mount(game, comet);
    expect(horses.struggle).not.toBeNull();
    run(game, dt);
    expect(game.armory.current).toBeNull();
    game.selectWeapon('pistol');
    expect(game.armory.current).toBeNull();
  });

  it('keeps a pistol already in hand as you swing up', () => {
    const { game, horses } = setup();
    const clover = alone(horses, 'clover', 0, 40);
    game.selectWeapon('pistol');
    mount(game, clover);
    run(game, 0.2);
    expect(game.armory.current).toBe('pistol');
  });
});

describe('taming', () => {
  for (const id of ['comet', 'ember', 'storm']) {
    it(`tames ${id} by pressing Space 2.5 times a second`, () => {
      const storage = memory();
      const { game, horses } = setup({ storage });
      const h = alone(horses, id, 0, 40);
      mount(game, h);
      expect(horses.struggle).not.toBeNull();
      expect(h.state).toBe('buck');
      soothe(game, 0.4, 10);
      expect(h.tamed).toBe(true);
      expect(horses.riding).toBe(h);
      expect(game.notice).toContain('trusts you');
      expect(loadTamed(storage)).toEqual([id]);
    });
  }

  it('throws you within 8 s if you only hold on, unhurt, keeping half the calming', () => {
    const { game, horses } = setup();
    const comet = alone(horses, 'comet', 0, 40);
    mount(game, comet);
    // A few presses, then nothing.
    for (let i = 0; i < 6; i++) {
      run(game, dt, ['Space']);
      run(game, 0.2);
    }
    const calm = horses.struggle!.calm;
    expect(calm).toBeGreaterThan(0.3);
    let t = 0;
    let tumbled = false;
    while (horses.riding && t < 10) {
      run(game, dt);
      t += dt;
      tumbled ||= game.walker.tumble !== null;
    }
    run(game, dt);
    expect(t).toBeLessThan(8);
    expect(tumbled || game.walker.tumble !== null).toBe(true);
    expect(game.health).toBe(100);
    expect(comet.tamed).toBe(false);
    expect(comet.state).toBe('bolt');
    expect(comet.memory).toBeGreaterThan(0);
    expect(comet.memory).toBeLessThan(calm * 0.6);
  });

  it('keeps its feet on a hillside while it bucks, downhill as well as up', () => {
    // A steep slope falling away to the east.
    const { game, horses } = setup({ world: { height: (x) => -0.4 * x, waterLevel: -1000 } });
    const comet = alone(horses, 'comet', 0, 40);
    comet.y = game.world.ground(comet.x, comet.z, 1e4).y;
    mount(game, comet);
    let worst = 0;
    run(game, 5, [], () => {
      if (horses.struggle) worst = Math.max(worst, Math.abs(comet.y - game.world.ground(comet.x, comet.z, 1e4).y));
    });
    expect(worst).toBeLessThan(0.25);
  });

  it('counts a held Space once', () => {
    const { game, horses } = setup();
    mount(game, alone(horses, 'comet', 0, 40));
    run(game, 3, ['Space']);
    expect(horses.struggle!.calm).toBeLessThanOrEqual(1 / 12);
  });

  it('lets you jump off with E, and the horse runs', () => {
    const { game, horses } = setup();
    const comet = alone(horses, 'comet', 0, 40);
    mount(game, comet);
    run(game, 1);
    game.interact();
    expect(horses.riding).toBeNull();
    expect(comet.state).toBe('bolt');
  });

  it("keeps a tamed horse after a reload, in its stall, and isn't wary of you", () => {
    const storage = memory();
    const first = setup({ storage });
    mount(first.game, alone(first.horses, 'ember', 0, 40));
    soothe(first.game, 0.4, 10);
    const { game, horses } = setup({ storage });
    const ember = horses.horse('ember')!;
    expect(ember.tamed).toBe(true);
    expect(horses.wild(ember)).toBe(false);
    expect(dist(ember, pasture.stalls[0])).toBeLessThan(0.5);
    face(game, ember, ember.x, ember.z + 20);
    run(game, 4, ['KeyW', 'ShiftLeft']);
    expect(ember.state).not.toBe('bolt');
    expect(dist(ember, pasture.stalls[0])).toBeLessThan(4);
  });

  it('drops nonsense from the saved list', () => {
    const storage = memory();
    storage.setItem(saveKeys.horses.key, JSON.stringify(['comet', 'clover', 'unicorn', 7, 'comet']));
    expect(loadTamed(storage)).toEqual(['comet']);
    storage.setItem(saveKeys.horses.key, '{oops');
    expect(loadTamed(storage)).toEqual([]);
  });
});

describe('knockouts and going home', () => {
  it('is knocked over by a car, then gets up and runs', () => {
    const { game, horses } = setup();
    const clover = alone(horses, 'clover', 2.5, 40);
    const car = game.entry('maluch')!.physics;
    car.place(game.world, 2.5, 45, 0);
    car.body.velocity = car.body.forward.scale(14);
    car.body.wake();
    Object.assign(game.walker, { x: 30, z: 60 });
    let down = false;
    run(game, 2, [], () => (down ||= clover.state === 'down'));
    expect(down).toBe(true);
    run(game, 2);
    expect(['bolt', 'walk', 'graze']).toContain(clover.state);
  });

  it('is knocked over by a bat', () => {
    const { game, horses } = setup();
    const clover = alone(horses, 'clover', 0, 40);
    face(game, clover, 0, 41.6);
    game.selectWeapon('bat');
    let down = false;
    run(game, 1, ['Mouse0'], () => (down ||= clover.state === 'down'));
    expect(down).toBe(true);
  });

  it('a car running into you on horseback knocks you off', () => {
    const { game, horses } = setup();
    const clover = alone(horses, 'clover', 2.5, 40);
    mount(game, clover);
    const car = game.entry('maluch')!.physics;
    car.place(game.world, 2.5, 45, 0);
    car.body.velocity = car.body.forward.scale(14);
    car.body.wake();
    run(game, 2);
    expect(horses.riding).toBeNull();
    expect(game.health).toBeLessThan(100);
  });

  it('goes home once you are far from it and its home', () => {
    const { game, horses } = setup();
    const clover = horses.horse('clover')!;
    Object.assign(clover, { x: 0, z: 100 });
    mount(game, clover);
    Object.assign(clover, { x: 400, z: 400 });
    run(game, dt);
    Object.assign(game.walker, { x: clover.x, z: clover.z });
    horses.release();
    Object.assign(game.walker, { x: 410, z: 400 });
    run(game, 2);
    // Still where it was left, while you're near.
    expect(dist(clover, { x: 400, z: 400 })).toBeLessThan(10);
    game.travel({ x: -60, z: -400, yaw: 0 });
    run(game, 1);
    expect(dist(clover, pasture.paddocks[0])).toBeLessThan(45);
  });

  it('waits where it ends up when startled far from home, rather than trekking back', () => {
    const { game, horses } = setup();
    const clover = horses.horse('clover')!;
    Object.assign(clover, { x: 500, z: 500, state: 'graze', left: { x: 500, z: 500 } });
    Object.assign(game.walker, { x: 520, z: 520 });
    horses.alarm(495, 495);
    run(game, 5);
    const after = { x: clover.x, z: clover.z };
    expect(clover.left).not.toBeNull();
    run(game, 10);
    expect(dist(clover, after)).toBeLessThan(10);
  });

  it("follows another player's mount, then stays where they left it", () => {
    const { game, horses } = setup();
    const clover = horses.horse('clover')!;
    horses.remote('clover', { x: 50, y: 0, z: 30, yaw: 1, speed: 5 });
    expect(clover.state).toBe('remote');
    expect(horses.near(50, 0, 30)).toBeNull();
    run(game, 2);
    expect(clover.state).not.toBe('remote');
    expect(dist(clover, { x: 50, z: 30 })).toBeLessThan(3);
  });
});
