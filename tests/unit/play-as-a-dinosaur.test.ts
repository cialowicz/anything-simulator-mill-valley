import { describe, expect, it } from 'vitest';
import { sanitizeHero } from '../../src/gameplay/character';
import { Furniture } from '../../src/gameplay/furniture';
import { dinoStrike, visibleDino } from '../../src/gameplay/dino-encounters';
import { Monsters } from '../../src/gameplay/monsters';
import type { Target } from '../../src/gameplay/simulation';
import { DinoTown, playDinos, type PlayDino } from '../../src/gameplay/play-dino';
import { parseTownEvent } from '../../src/net/town-net';
import { dt, hold, testGame } from './helpers';

function start(kind: PlayDino) {
  const game = testGame({}, []);
  game.resume();
  expect(game.changeDino(kind)).toBe('');
  return game;
}

describe('Play as a dinosaur', () => {
  it('notices a dinosaur on sight unless a wall intervenes', () => {
    const g = start('rex');
    const town = g.town();
    expect(visibleDino(town, { x: 5, y: 0, z: -12 })).toMatchObject({ x: 5, z: 0 });
    g.world.solid = () => ({ nx: 1, nz: 0, depth: 1 });
    expect(visibleDino(town, { x: 5, y: 0, z: -12 })).toBeUndefined();
  });

  it('breaks a zombie chase immediately, even within striking distance', () => {
    const g = start('compy');
    const monsters = new Monsters(g.world, () => 'open', { seed: 1, night: () => false, groupsDay: 0, groupsNight: 0, safe: [] });
    g.monsters = monsters;
    const [z] = monsters.addGroup('zombie', 5, 0, 1);
    Object.assign(z, { x: 5, z: -0.8, state: 'chase', cooldown: 0 });
    const hp = g.health;
    hold(g, [], 0.5);
    expect(g.health).toBe(hp);
    expect(z.z).toBeLessThan(-1.4);
    expect(z.state).not.toBe('chase');
  });

  it('a T. rex stomp defeats nearby zombies only on impact', () => {
    const g = start('rex');
    const monsters = new Monsters(g.world, () => 'open', { seed: 1, night: () => false, groupsDay: 0, groupsNight: 0, safe: [] });
    g.monsters = monsters;
    const [near, far] = monsters.addGroup('zombie', 5, 0, 2);
    Object.assign(near, { x: 5, z: -3 });
    Object.assign(far, { x: 5, z: 8 });
    hold(g, ['Mouse2'], 0.3);
    expect(near.health).toBe(60);
    hold(g, ['Mouse2'], 0.15);
    expect(near.state).toBe('defeated');
    expect(far.health).toBe(60);
  });

  it('bites one target in front and stomps all within reach, never through walls or floors', () => {
    const rex = { x: 0, y: 0, z: 0, yaw: 0, species: 'rex' as const };
    const hits: string[] = [];
    const target = (kind: Target['kind'], z: number, y = 0): Target => ({
      kind, x: 0, y0: y, y1: y + 1, z, radius: 0.3, hit: damage => { if (damage > 0) hits.push(kind); },
    });
    const targets = [target('animal', 3), target('monster', -4), target('person', -5), target('person', -5, 8)];
    const wall = testGame({ obstacles: () => [{ x: 0, z: -2, height: 2, radius: 0.7 }] }, []).world;
    dinoStrike({ ...rex, move: 'chomp' }, [{ targets: () => targets }], wall);
    expect(hits).toEqual([]);
    dinoStrike({ ...rex, move: 'chomp' }, [{ targets: () => targets }]);
    expect(hits).toEqual(['person']);
    dinoStrike({ ...rex, move: 'stomp' }, [{ targets: () => targets }]);
    expect(hits).toEqual(['person', 'animal', 'monster', 'person']);
  });

  it('saves only land species and never combines a hero with a dinosaur', () => {
    expect(Object.keys(playDinos)).toHaveLength(7);
    for (const dino of Object.keys(playDinos)) {
      const hero = sanitizeHero({ dino, look: { suit: 'hangreen' } });
      expect(hero.dino).toBe(dino);
      expect(hero.look.suit).toBeUndefined();
    }
    for (const dino of ['mosa', 'ptero', 'toString', 42]) expect(sanitizeHero({ dino }).dino).toBeUndefined();
  });

  it.each([
    ['raptor', 3, 10],
    ['compy', 1.6, 6],
    ['rex', 0.65, 11],
    ['parasaur', 1.25, 7],
  ] as const)('%s jumps just once and sprints', (kind, height, speed) => {
    const g = start(kind);
    let top = 0,
      landings = 0,
      distance = 0;
    for (let n = 0; n < 120; n++) {
      const was = g.walker.airborne;
      g.step(dt, new Set(['KeyW', 'ShiftLeft', 'Space']));
      top = Math.max(top, g.walker.y);
      if (was && !g.walker.airborne) {
        landings++;
        distance = -g.walker.z;
      }
    }
    expect(landings).toBe(1);
    expect(top).toBeCloseTo(height, 1);
    expect(g.walker.z).toBeCloseTo(-2 * speed);
    if (kind === 'raptor') expect(distance).toBeGreaterThan(10);
    expect(g.dinoTown.effects.filter((e) => e.move === 'stomp')).toHaveLength(kind === 'rex' ? 1 : 0);
  });

  it('requires a run for a parasaur and blocks equipment, driving and midair changes', () => {
    const g = start('parasaur');
    hold(g, ['Space'], 0.1);
    expect(g.walker.y).toBeCloseTo(0);
    g.selectWeapon('bat');
    expect(g.armory.current).toBeNull();
    hold(g, [], dt);
    hold(g, ['KeyW', 'Space'], 0.1);
    expect(g.changeDino('rex')).toBeTruthy();
    expect(g.dino).toBe('parasaur');
  });

  it('stomps only at contact, respects the radius and cancels on switching', () => {
    const g = start('rex');
    const f = (g.furniture = new Furniture([6, 7, 3].map((z, i) => ({ x: 5, z, yaw: 0, kind: i === 2 ? 'signal' : 'stopSign' }))));
    hold(g, ['Mouse2'], 0.1);
    expect(f.poles[0].state).toBe('up');
    g.changeDino(null);
    hold(g, [], 1);
    expect(f.poles[0].state).toBe('up');
    g.changeDino('rex');
    hold(g, ['Mouse2'], 2);
    expect(f.poles.map((p) => p.state)).toEqual(['down', 'up', 'up']);
    expect(g.dinoTown.effects).toHaveLength(1);
  });

  it.each([
    ['stego', 0, [true, false, false]],
    ['brachio', 0, [true, true, true]],
    ['trike', -15, [false, true, true]],
  ] as const)('%s special has its own reach', (kind, z, fallen) => {
    const g = start(kind);
    const f = (g.furniture = new Furniture([7, -6, -12].map((z) => ({ x: 5, z, yaw: 0, kind: 'streetlight' }))));
    hold(g, ['Space'], 1.6);
    expect(g.walker.z).toBeCloseTo(z, 1);
    expect(f.poles.map((p) => p.state !== 'up')).toEqual(fallen);
  });

  it('scares only in range, drops food once and resolves a contested bite once', () => {
    const town = new DinoTown();
    const people = [-5, -6, -7].map((z) => ({ x: 0, y: 0, z, panic: 0, down: 0, held: 0 }));
    const at = { x: 0, y: 0, z: 0, yaw: 0, species: 'compy' as const };
    for (let i = 0; i < 2; i++) town.act({ ...at, move: 'roar' }, people);
    expect(people.map((p) => p.panic)).toEqual([8, 8, 0]);
    expect(town.food).toHaveLength(2);
    for (let i = 0; i < 2; i++) town.act({ ...at, z: -4, move: 'chomp' }, people);
    expect(town.food).toHaveLength(0);
    town.act({ ...at, z: -4, move: 'chomp' }, people);
    expect(town.effects.filter((e) => e.food === 'sandwich')).toHaveLength(2);
    for (let i = 0; i < 15; i++) {
      people.forEach((p) => (p.panic = 0));
      town.act({ ...at, move: 'roar' }, people);
    }
    expect(town.food).toHaveLength(24);
    town.step(30);
    expect(town.food).toHaveLength(0);
  });

  it('rejects unknown LAN moves or species and impossible combinations', () => {
    const event = { k: 'dino', species: 'rex', move: 'roar', x: 0, y: 0, z: 0, yaw: 0 };
    expect(parseTownEvent(event)).toEqual(event);
    for (const bad of [{ species: 'mosa' }, { move: 'charge' }, { move: 'unknown' }, { yaw: NaN }])
      expect(parseTownEvent({ ...event, ...bad })).toBeNull();
  });
});

describe('where dinosaurs can go', () => {
  it('lands on a car and walks off it', () => {
    const g = testGame({}, [{ id: 'maluch', model: 'maluch', x: 5, z: -5, yaw: 0 }]);
    g.resume();
    expect(g.changeDino('raptor')).toBe('');
    hold(g, ['Space', 'KeyW', 'ShiftLeft'], 0.5);
    hold(g, [], 0.9);
    expect(g.walker.y).toBeGreaterThan(0.8);
    expect(g.walker.airborne).toBe(false);
    hold(g, ['KeyW', 'ShiftLeft'], 1);
    expect(g.walker.y).toBeCloseTo(0);
  });
  it('lands on a picnic table and cannot tunnel through a wall', () => {
    const g = testGame(
      {
        obstacles: () => [
          { x: 5, z: -2, height: 0.8, radius: 0.8 },
          { x: 5, z: -8, height: 10, radius: 2 },
        ],
      },
      [],
    );
    g.tableTop = (x, z) => (Math.hypot(x - 5, z + 2) < 0.8 ? 0.8 : undefined);
    g.resume();
    g.changeDino('compy');
    hold(g, ['Space', 'KeyW', 'ShiftLeft'], 0.34);
    hold(g, [], 1);
    expect(g.walker.y).toBeCloseTo(0.8);
    hold(g, ['KeyW', 'ShiftLeft'], 1.2);
    expect(g.walker.z).toBeGreaterThan(-6);
    expect(g.walker.z).toBeLessThan(-5);
  });
  it('keeps the Compy when no larger footprint fits', () => {
    const g = start('compy');
    g.world.solid = () => ({ nx: 1, nz: 0, depth: 1 });
    expect(g.changeDino('brachio')).toContain('open ground');
    expect(g.dino).toBe('compy');
  });
  it('bites in front, stops at walls and lets only grazers browse bushes', () => {
    const town = new DinoTown();
    const rex = { x: 0, y: 0, z: 0, yaw: 0, species: 'rex' as const };
    town.food.push({ x: 0, y: 0, z: -5, id: 1, life: 10 });
    expect(town.bite(rex)).toMatchObject({ id: 1 });
    expect(town.bite({ ...rex, yaw: Math.PI })).toBeNull();
    const g = testGame({ obstacles: () => [{ x: 0, z: -3, height: 2, radius: 1 }] }, []);
    expect(town.bite(rex, g.world)).toBeNull();
    town.food.length = 0;
    const bush = { brush: () => 1 };
    expect(town.bite(rex, undefined, bush)).toBeNull();
    expect(town.bite({ ...rex, species: 'trike' }, undefined, bush)).toBe('leaves');
  });
});

it('suspends dinosaur controls during competitive matches and resumes them in free roam',()=>{
  const g=start('rex');
  g.inMatch=true;
  expect(g.dino).toBeNull();
  g.selectWeapon('bat');
  expect(g.armory.current).toBe('bat');
  expect(g.changeDino('raptor')).toContain('match');
  g.inMatch=false;
  expect(g.dino).toBe('rex');
  expect(g.armory.current).toBeNull();
});

it('a grounded Triceratops stops charging at a solid wall',()=>{
  const g=testGame({obstacles:()=>[{x:5,z:-6,height:6,radius:1}]},[]);
  g.resume();
  g.changeDino('trike');
  hold(g,['Space'],0.6);
  expect(g.dinoControls.move).toBeUndefined();
  expect(g.walker.z).toBeCloseTo(-3.6);
});
