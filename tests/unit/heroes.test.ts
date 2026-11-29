// Superheroes, phase 1 (specs/37-superheroes.md): picking and saving a hero, the suits, each
// hero's stats, Wolfclaw's claws, matches, and what goes over the network.
import { describe, expect, it } from 'vitest';
import { defaultHero, loadHero, saveHero, sanitizeHero } from '../../src/gameplay/character';
import { clawMoves, heroIds, heroMatch, heroStats, humanStats, powerStats, Powers } from '../../src/gameplay/heroes';
import { Traffic, type RoadNetwork } from '../../src/gameplay/traffic';
import { toughnessOf } from '../../src/gameplay/explosions';
import type { Simulation, Target } from '../../src/gameplay/simulation';
import { Match, matchRules } from '../../src/net/match';
import { parseLook, parsePose, type FootPose } from '../../src/net/presence';
import { buildEdge, Kind } from '../../src/world/map';
import { personModel } from '../../src/world/models';
import { dt, testGame } from './helpers';

const trigger = new Set(['Mouse0']);
const run = (game: Simulation, seconds: number, keys: Set<string> = new Set()) => {
  for (let t = 0; t < seconds; t += dt) game.step(dt, keys);
};

/** A flat street running north with the player at the origin facing north. */
function town() {
  const nodes = [
    { x: 0, z: 200 },
    { x: 0, z: -400 },
  ];
  const network: RoadNetwork = { nodes, edges: [buildEdge(0, 0, 1, nodes, Kind.Residential, 8)] };
  const game = testGame({}, [{ id: 'maluch', model: 'maluch', x: 30, z: 0, yaw: 0 }]);
  game.resume();
  const traffic = new Traffic(network, game.world, { cars: 0, people: 0, seed: 2 });
  game.npcs = traffic;
  Object.assign(game.walker, { x: 0, z: 0, yaw: 0 });
  return { game, traffic, edge: network.edges[0] };
}

/** Someone standing still `ahead` m north of the player (negative: behind). */
function bystander(traffic: Traffic, edge: RoadNetwork['edges'][number], ahead: number) {
  const p = traffic.addPerson(edge, true, 200 + ahead);
  p.dog = null;
  p.cycle = null;
  p.side = p.baseSide = 0;
  p.x = 0;
  p.pace = 0.0001;
  return p;
}

function memoryStorage() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
}

describe('picking a hero', () => {
  it('saves the hero with the character, and falls back to Human', () => {
    const storage = memoryStorage();
    expect(loadHero(storage).look.suit).toBeUndefined();
    saveHero(storage, { ...defaultHero, look: { ...defaultHero.look, suit: 'wolfclaw' } });
    expect(loadHero(storage).look.suit).toBe('wolfclaw');
    expect(sanitizeHero({ look: { ...defaultHero.look, suit: 'superman' } }).look.suit).toBeUndefined();
    // A save from before heroes existed.
    const { suit: _none, ...old } = defaultHero.look;
    expect(sanitizeHero({ name: 'Old', look: old }).look.suit).toBeUndefined();
  });
});

describe('the suits', () => {
  const lowest = (positions: number[]) => Math.min(...positions.filter((_, i) => i % 3 === 1));
  const highest = (positions: number[]) => Math.max(...positions.filter((_, i) => i % 3 === 1));

  it('builds every suit standing on its soles at the hero’s height, deterministically', () => {
    const person = personModel(defaultHero.look);
    for (const suit of heroIds) {
      const m = personModel({ ...defaultHero.look, suit });
      expect(Object.keys(m.parts).sort()).toEqual(Object.keys(person.parts).sort());
      expect(m.height).toBe(heroStats[suit].height);
      const head = m.parts.head;
      const top = m.parts.torso.pivot[1] + m.parts.chest.pivot[1] + head.pivot[1] + highest(head.mesh.positions);
      // Wolfclaw's fins and Brooding Benevolent Billionaire's ears stand a little above the head.
      const allowance = suit === 'wolfclaw' || suit === 'billionaire' ? 0.16 : 0.08;
      expect(top, suit).toBeGreaterThan(m.height - 0.08);
      expect(top, suit).toBeLessThan(m.height + allowance);
      const shin = m.parts.leftShin;
      expect(m.parts.leftThigh.pivot[1] + shin.pivot[1] + lowest(shin.mesh.positions), suit).toBeCloseTo(0, 3);
      for (const part of Object.values(m.parts)) {
        expect(part.mesh.positions.length % 9).toBe(0);
        expect(part.mesh.positions.every(Number.isFinite)).toBe(true);
        expect(part.mesh.colors.length / 4).toBe(part.mesh.positions.length / 3);
      }
      expect(personModel({ ...defaultHero.look, suit }).parts.chest.mesh.colors).toEqual(m.parts.chest.mesh.colors);
    }
  });

  it('ignores your clothes, but keeps your skin where the face shows', () => {
    const dressed = { ...defaultHero.look, top: 'hoodie' as const, bottom: 'skirt' as const, bag: 'backpack' as const, shirt: 0xc0392b, hairStyle: 'sunhat' as const };
    const darker = { ...defaultHero.look, skin: 0x5c3a24 };
    for (const suit of heroIds) {
      const plain = personModel({ ...defaultHero.look, suit });
      const clothed = personModel({ ...dressed, suit });
      for (const part of ['torso', 'chest', 'head', 'leftThigh'] as const) expect(clothed.parts[part].mesh.colors, `${suit} ${part}`).toEqual(plain.parts[part].mesh.colors);
      const head = (look: typeof defaultHero.look) => JSON.stringify(personModel({ ...look, suit }).parts.head.mesh.colors);
      // Masked faces (Webshot, Steelsuit) and Mr. Hangreen's green don't show your skin.
      const shows = suit === 'wolfclaw' || suit === 'eyeblast' || suit === 'billionaire';
      expect(head(darker) !== head(defaultHero.look), suit).toBe(shows);
    }
  });
});

describe('powers only', () => {
  it('keeps heroes off the guns; Wolfclaw draws and sheathes his claws', () => {
    const { game } = town();
    game.hero = 'wolfclaw';
    // His claws are out from the start.
    expect(game.powers.current).toBe('claws');
    game.selectWeapon('pistol');
    expect(game.armory.current).toBeNull();
    game.choose(2);
    expect(game.armory.current).toBeNull();
    expect(game.powers.current).toBe('claws');
    game.choose(null);
    game.choose(1);
    expect(game.powers.current).toBe('claws');
    game.choose(null);
    expect(game.powers.current).toBeNull();
    game.cycleWeapon(1);
    expect(game.powers.current).toBe('claws');
    // Back to Human: the claws go away and guns work again.
    game.hero = null;
    expect(game.powers.current).toBeNull();
    game.choose(2);
    expect(game.armory.current).toBe('pistol');
  });

  it('keeps a power’s pause between blows across a quick swap', () => {
    const p = new Powers('hangreen');
    p.select('pound');
    expect(p.update(dt, true)?.power).toBe('pound');
    p.select('smash');
    p.update(dt, false);
    p.select('pound');
    let next = -1;
    for (let t = 0; t < 2 && next < 0; t += dt) if (p.update(dt, true)) next = t;
    expect(next).toBeGreaterThan(powerStats.pound.rate - 0.1);
  });

  it('slashes every 0.3 s while held: a swipe, then a jab, switching hands', () => {
    const p = new Powers('wolfclaw');
    p.select('claws');
    const times: number[] = [];
    const blows: string[] = [];
    for (let t = 0; t < 1.0; t += dt) {
      const f = p.update(dt, true);
      if (f) {
        times.push(t);
        blows.push(`${f.move} ${f.hand}`);
      }
    }
    expect(times).toHaveLength(4);
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeCloseTo(powerStats.claws.rate, 1);
    expect(blows).toEqual(['swipe right', 'jab left', 'swipe left', 'jab right']);
  });
});

describe('Wolfclaw’s claws', () => {
  it('hit someone in front and shove them, and miss someone behind', () => {
    const { game, traffic, edge } = town();
    game.hero = 'wolfclaw';
    const front = bystander(traffic, edge, 1.5);
    const back = bystander(traffic, edge, -1.5);
    game.choose(1);
    run(game, dt, trigger);
    expect(front.down).toBeGreaterThan(0);
    expect(back.down).toBe(0);
    expect(game.swings.at(-1)?.hit).toBe(true);
  });

  it('lunge forward a step on a swipe, and reach farther, in a narrower line, on a jab', () => {
    const { game, traffic, edge } = town();
    game.hero = 'wolfclaw';
    // 2 m ahead: past a swipe's reach (once he's lunged it's in reach), and a jab's.
    const ahead = bystander(traffic, edge, 2.6);
    // Ahead and well off to the side: inside a swipe's wide arc, outside a jab's narrow one.
    const aside = bystander(traffic, edge, 0.8);
    aside.x = 1.2;
    run(game, dt, trigger);
    expect(game.swings.at(-1)?.move).toBe('swipe');
    expect(aside.down).toBeGreaterThan(0);
    expect(ahead.down).toBe(0);
    run(game, clawMoves.swipe.time + 0.02);
    expect(-game.walker.z).toBeGreaterThan(clawMoves.swipe.lunge * 0.8);
    expect(-game.walker.z).toBeLessThan(clawMoves.swipe.lunge * 1.2);
    // The jab reaches the one ahead.
    run(game, powerStats.claws.rate, trigger);
    expect(game.swings.at(-1)?.move).toBe('jab');
    expect(ahead.down).toBeGreaterThan(0);
  });

  it('wreck an NPC sedan in two slashes', () => {
    const { game, traffic, edge } = town();
    game.hero = 'wolfclaw';
    const car = traffic.addCar(edge, true, 200 + 2.6, 'cautious');
    Object.assign(car, { style: 'sedan', health: toughnessOf.sedan });
    car.speed = 0;
    car.stunned = 1e9;
    run(game, dt);
    game.choose(1);
    run(game, powerStats.claws.rate + 0.05, trigger);
    expect(car.disabled).toBe(true);
  });
});

describe('hero stats', () => {
  it('walks, runs and jumps at each hero’s speeds', () => {
    for (const hero of [null, ...heroIds]) {
      const s = hero ? heroStats[hero] : humanStats;
      const { game } = town();
      game.hero = hero;
      run(game, 0.5, new Set(['KeyW']));
      expect(game.walker.speed, `${hero} walk`).toBeCloseTo(s.walk, 1);
      run(game, 0.5, new Set(['KeyW', 'ShiftLeft']));
      expect(game.walker.speed, `${hero} run`).toBeCloseTo(s.run, 1);
      run(game, dt, new Set(['Space']));
      // Mr. Hangreen jumps when Space comes up (held, he crouches to leap).
      if (hero === 'hangreen') run(game, dt);
      expect(game.walker.vy, `${hero} jump`).toBeGreaterThan(s.jump - 0.5);
      // Down again from his own jump, unhurt.
      run(game, 4);
      expect(game.walker.airborne).toBe(false);
      expect(game.health, `${hero} landing`).toBe(100);
    }
  });

  it('takes each hero’s share of a hit', () => {
    for (const hero of heroIds) {
      const { game } = town();
      game.hero = hero;
      game.hurt(40, true);
      expect(game.health, hero).toBeCloseTo(100 - 40 * heroStats[hero].takes, 5);
    }
  });

  it('lands safely up to each hero’s landing speed, and hurts above it', () => {
    for (const hero of heroIds) {
      const { game } = town();
      game.hero = hero;
      const s = heroStats[hero];
      // Falling just above the ground at a little under that speed.
      Object.assign(game.walker, { y: 0.2, vy: -(s.landing - 0.5) });
      run(game, 0.2);
      expect(game.health, hero).toBe(100);
    }
    const { game } = town();
    game.hero = 'billionaire';
    Object.assign(game.walker, { y: 0.3, vy: -(heroStats.billionaire.landing + 6) });
    run(game, 0.2);
    expect(game.health).toBeLessThan(100);
  });

  it('heals Wolfclaw 25 a second, starting 1 s after a hit', () => {
    const { game } = town();
    game.hero = 'wolfclaw';
    game.hurt(80, true);
    const hurt = game.health;
    run(game, 0.9);
    expect(game.health).toBe(hurt);
    run(game, 1.1);
    expect(game.health).toBeGreaterThan(hurt + 25 * 0.9);
    expect(game.health).toBeLessThan(hurt + 25 * 1.2);
    run(game, 3);
    expect(game.health).toBe(100);
  });
});

describe('heroes in a match', () => {
  it('take at least 75% of each hit and heal no faster than 6 a second', () => {
    const { game } = town();
    game.hero = 'hangreen';
    game.inMatch = true;
    game.hurt(40, true);
    expect(game.health).toBeCloseTo(100 - 40 * heroMatch.takes, 5);
    game.hero = 'wolfclaw';
    const hurt = game.health;
    run(game, heroMatch.healDelay - 0.2);
    expect(game.health).toBe(hurt);
    run(game, 1.2);
    expect(game.health - hurt).toBeLessThan(heroMatch.healRate * 1.05 + 0.01);
    expect(game.health - hurt).toBeGreaterThan(0);
  });

  it('claws do their match damage to other players, and the server checks their reach', () => {
    const { game } = town();
    game.hero = 'wolfclaw';
    game.inMatch = true;
    const log: [number, string | undefined][] = [];
    const rival: Target = { kind: 'person', x: 0, z: -1.5, y0: 0, y1: 1.8, radius: 0.4, hit: (n, _push, _point, _melee, w) => void log.push([n, w]) };
    game.rivals = { targets: () => [rival] };
    game.choose(1);
    run(game, dt, trigger);
    expect(log).toEqual([[powerStats.claws.matchDamage, 'claws']]);
    // A hero's bare punch does the match punch.
    game.choose(null);
    run(game, 0.5, trigger);
    expect(log.at(-1)).toEqual([heroMatch.punch, undefined]);
    expect(matchRules.ranges.claws).toBe(powerStats.claws.range);
    const m = new Match('deathmatch', 'downtown', 0);
    const team = () => null;
    expect(m.hitOk('a', 'b', 30, 'claws', { x: 0, z: 0 }, { x: 1.8, z: 0 }, team, 1)).toBe(true);
    expect(m.hitOk('a', 'b', 30, 'claws', { x: 0, z: 0 }, { x: 30, z: 0 }, team, 1)).toBe(false);
  });
});

describe('heroes over the network', () => {
  it('send the hero with the look, and drawn claws with the pose', () => {
    const look = JSON.parse(JSON.stringify({ ...defaultHero.look, suit: 'webshot' }));
    const back = parseLook(look)!;
    expect(sanitizeHero({ look: back }).look.suit).toBe('webshot');
    const pose: FootPose = { k: 'foot', x: 1, y: 0, z: 2, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: 'claws', pitch: 0, tq: null };
    expect(parsePose(pose)).toMatchObject({ w: 'claws' });
    expect(parsePose({ ...pose, w: 'lightsaber' })).toBeNull();
  });
});
