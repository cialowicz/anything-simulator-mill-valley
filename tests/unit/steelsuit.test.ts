// Steelsuit, phase 3 of specs/37-superheroes.md: flying, blasters and missiles.
import { describe, expect, it } from 'vitest';
import { Traffic, type RoadNetwork } from '../../src/gameplay/traffic';
import { Wildlife } from '../../src/gameplay/animals';
import { Vec3 } from 'playcanvas';
import { armorRules, bankOf, boostBank, boostYokeRules, steerBoost, type BoostYoke } from '../../src/gameplay/armor';
import { boostLaw, readPilot } from '../../src/gameplay/flight-laws';
import { armorFlightPose } from '../../src/engine/flight-pose';
import { V3 } from '../../src/physics/math';
import { heroStats, powerStats } from '../../src/gameplay/heroes';
import type { Simulation, Target } from '../../src/gameplay/simulation';
import { Match, matchRules } from '../../src/net/match';
import { parsePose, type FootPose } from '../../src/net/presence';
import { buildEdge, Kind } from '../../src/world/map';
import { dt, testGame } from './helpers';

const run = (game: Simulation, seconds: number, keys: string[] = []) => {
  const set = new Set(keys);
  for (let t = 0; t < seconds; t += dt) game.step(dt, set);
};

/** Steelsuit on a flat street running north, at the origin facing north. */
function town(options: Parameters<typeof testGame>[0] = {}) {
  const nodes = [
    { x: 0, z: 200 },
    { x: 0, z: -400 },
  ];
  const network: RoadNetwork = { nodes, edges: [buildEdge(0, 0, 1, nodes, Kind.Residential, 8)] };
  const game = testGame(options, [{ id: 'maluch', model: 'maluch', x: 30, z: 0, yaw: 0 }]);
  game.resume();
  const traffic = new Traffic(network, game.world, { cars: 0, people: 0, seed: 2 });
  game.npcs = traffic;
  Object.assign(game.walker, { x: 0, z: 0, yaw: 0 });
  game.hero = 'steelsuit';
  // Boosting the way he looks (by mouse aim); Pro and Arcade fly the boost by the yoke, below.
  game.flight = 'aim';
  return { game, traffic, edge: network.edges[0] };
}

/** Jump, let go of Space, and press it again: up and flying. */
function takeOff(game: Simulation) {
  run(game, dt, ['Space']);
  run(game, 0.15);
  run(game, dt, ['Space']);
}

describe('flying', () => {
  it('takes off from a jump with a second Space, and only jumps from the ground', () => {
    const { game } = town();
    run(game, dt, ['Space']);
    expect(game.walker.vy).toBeGreaterThan(0);
    expect(game.walker.flight).toBeFalsy();
    run(game, 0.15);
    run(game, dt, ['Space']);
    expect(game.walker.flight).toBeTruthy();
    // Another hero can't.
    const other = town().game;
    other.hero = 'webshot';
    takeOff(other);
    expect(other.walker.flight).toBeFalsy();
  });

  it('hovers with no keys, climbs on Space and comes down on C at 9 m/s', () => {
    const { game } = town();
    takeOff(game);
    run(game, 1);
    const y = game.walker.y;
    run(game, 2);
    expect(Math.abs(game.walker.y - y)).toBeLessThan(0.05);
    run(game, 1.5, ['Space']);
    expect(game.walker.vy).toBeCloseTo(armorRules.climb, 0);
    const high = game.walker.y;
    expect(high).toBeGreaterThan(y + 8);
    run(game, 1.5, ['KeyC']);
    expect(game.walker.vy).toBeCloseTo(-armorRules.climb, 0);
    expect(game.walker.y).toBeLessThan(high - 8);
  });

  it('cruises at 14 m/s, and slows to a hover when you let go', () => {
    const { game } = town();
    takeOff(game);
    run(game, 2, ['KeyW']);
    expect(game.walker.speed).toBeCloseTo(armorRules.cruise, 0);
    run(game, 0.6);
    expect(game.walker.speed).toBeLessThan(1.5);
  });

  it('boosts the way he looks, up too, to 60 m/s', () => {
    const { game } = town();
    takeOff(game);
    game.lookPitch = 0.3;
    run(game, 5, ['KeyW', 'ShiftLeft']);
    const f = game.walker.flight!;
    expect(f.boost).toBe(true);
    expect(f.velocity.length()).toBeGreaterThan(armorRules.boost * 0.9);
    expect(f.velocity.length()).toBeLessThanOrEqual(armorRules.boost + 1e-6);
    expect(f.velocity.y / f.velocity.length()).toBeCloseTo(Math.sin(0.3), 1);
    expect(game.walker.z).toBeLessThan(-100);
  });

  it('lands unhurt coming down without Space, and walks off', () => {
    const { game } = town();
    takeOff(game);
    run(game, 1, ['Space']);
    run(game, 4, ['KeyC']);
    expect(game.walker.flight).toBeNull();
    expect(game.walker.airborne).toBe(false);
    expect(game.health).toBe(100);
    run(game, 0.5, ['KeyW']);
    expect(game.walker.speed).toBeCloseTo(heroStats.steelsuit.walk, 0);
  });

  it('is hurt boosting into the ground faster than his safe landing', () => {
    const { game } = town();
    takeOff(game);
    run(game, 6, ['Space']);
    game.lookPitch = -1.0;
    run(game, 6, ['KeyW', 'ShiftLeft']);
    expect(game.walker.flight).toBeNull();
    expect(game.health).toBeLessThan(100);
  });

  it('stops at a wall', () => {
    const { game } = town({ boxes: [[-30, -22, 30, -20, 60]] });
    takeOff(game);
    run(game, 4, ['KeyW']);
    expect(game.walker.z).toBeGreaterThan(-20);
  });
});

describe('blasters and missiles', () => {
  it('fire a bolt every 0.3 s that knocks someone over 20 m ahead', () => {
    const { game, traffic, edge } = town();
    expect(game.powers.current).toBe('blaster');
    const p = traffic.addPerson(edge, true, 220);
    Object.assign(p, { dog: null, cycle: null, side: 0, baseSide: 0, x: 0, pace: 0.0001 });
    game.lookPitch = -0.04;
    let bolts = 0;
    for (let t = 0; t < 1; t += dt) {
      game.step(dt, new Set(['Mouse0']));
      bolts += game.shots.filter((s) => s.weapon === 'blaster').length;
      game.shots.length = 0;
    }
    expect(bolts).toBe(4);
    expect(p.down).toBeGreaterThan(0);
  });

  it('do 30 to a coyote', () => {
    const { game } = town();
    const wild = new Wildlife(game.world, () => 'open', { herds: 0, packs: 0, lions: 0, seed: 1 });
    game.wildlife = wild;
    const [coyote] = wild.addGroup('coyote', 0, -10, 1);
    const health = coyote.health;
    game.lookPitch = -0.1;
    run(game, dt, ['Mouse0']);
    expect(health - coyote.health).toBeCloseTo(powerStats.blaster.damage, 5);
  });

  it('fire missiles from alternate shoulders every 1 s, which burst', () => {
    const { game } = town();
    game.choose(2);
    expect(game.powers.current).toBe('missiles');
    game.lookPitch = -0.1;
    const sides: number[] = [];
    for (let t = 0; t < 1.5; t += dt) {
      const before = game.rockets.length;
      game.step(dt, new Set(['Mouse0']));
      if (game.rockets.length > before) sides.push(Math.sign(game.rockets.at(-1)!.position.x));
    }
    expect(sides).toHaveLength(2);
    expect(sides[0]).toBe(-sides[1]);
    run(game, 2);
    expect(game.blasts.length).toBeGreaterThan(0);
  });

  it('do 18 to another player in a match, and the server takes a bolt from 80 m', () => {
    const { game } = town();
    game.inMatch = true;
    const log: [number, string | undefined][] = [];
    const rival: Target = { kind: 'person', x: 0, z: -15, y0: 0, y1: 1.8, radius: 0.4, hit: (n, _p, _pt, _m, w) => void log.push([n, w]) };
    game.rivals = { targets: () => [rival] };
    game.lookPitch = -0.05;
    run(game, dt, ['Mouse0']);
    expect(log).toEqual([[powerStats.blaster.matchDamage, 'blaster']]);
    expect(log[0][0]).toBe(18);
    expect(matchRules.ranges.blaster).toBe(powerStats.blaster.range);
    const m = new Match('deathmatch', 'downtown', 0);
    expect(m.hitOk('a', 'b', 18, 'blaster', { x: 0, z: 0 }, { x: 80, z: 0 }, () => null, 1)).toBe(true);
  });
});

describe('banking while boosting', () => {
  // He faces -Z at yaw 0, so his left is -X, his back +Z and his head +Y, before he leans.
  const pose = (yaw: number, v: V3) => {
    const { q } = armorFlightPose(yaw, v, true);
    const along = (x: number, y: number, z: number) => q.transformVector(new Vec3(x, y, z));
    return { head: along(0, 1, 0), back: along(0, 0, 1), left: along(-1, 0, 0) };
  };
  const tilt = (back: Vec3) => Math.acos(Math.min(1, back.y));

  it("doesn't bank flying straight: head first along his path, belly down", () => {
    const { head, back, left } = pose(0, new V3(0, 0, -60));
    expect(boostBank(0, new V3(0, 0, -60))).toBeCloseTo(0, 6);
    expect(head.z).toBeCloseTo(-1, 5);
    expect(back.y).toBeCloseTo(1, 5);
    expect(left.y).toBeCloseTo(0, 5);
  });

  it('turning left, his left side dips and his back tilts into the turn', () => {
    const v = new V3(0, 0, -60);
    expect(boostBank(0.3, v)).toBeGreaterThan(0);
    const { head, back, left } = pose(0.3, v);
    expect(left.y).toBeLessThan(-0.3);
    expect(back.x).toBeLessThan(-0.3);
    // Still head first along his path, not where he looks.
    expect(head.z).toBeCloseTo(-1, 5);
  });

  it('turning right, the other way', () => {
    const v = new V3(0, 0, -60);
    expect(boostBank(-0.3, v)).toBeLessThan(0);
    const { back, left } = pose(-0.3, v);
    expect(left.y).toBeGreaterThan(0.3);
    expect(back.x).toBeGreaterThan(0.3);
  });

  it('banks more in a sharper turn, never past 70°', () => {
    const v = new V3(0, 0, -60);
    const mild = tilt(pose(0.1, v).back);
    const sharp = tilt(pose(1.2, v).back);
    expect(sharp).toBeGreaterThan(mild);
    expect(tilt(pose(Math.PI / 2, v).back)).toBeLessThanOrEqual(armorRules.maxBank + 1e-6);
    expect(Math.abs(boostBank(Math.PI / 2, v))).toBeLessThanOrEqual(armorRules.maxBank);
  });

  it('banks the way he turns in flight', () => {
    const { game } = town();
    takeOff(game);
    run(game, 3, ['KeyW', 'ShiftLeft']);
    game.walker.yaw += 0.4; // the mouse swings his look left
    run(game, 0.2, ['KeyW', 'ShiftLeft']);
    expect(boostBank(game.walker.yaw, game.walker.flight!.velocity)).toBeGreaterThan(0.2);
  });
});

describe('boosting by the yoke (specs/59-flight-controls.md#steelsuits-boost)', () => {
  const g = 9.81;
  const deg = Math.PI / 180;
  const level = (): BoostYoke => ({ path: new V3(0, 0, -1), up: new V3(0, 1, 0) });
  /** Steers `s` by `cmd` for `seconds` at `speed`, adding up how far he climbed. */
  function steer(s: BoostYoke, cmd: { roll: number; pull: number; yaw: number }, seconds: number, speed = 60) {
    let climbed = 0;
    for (let t = 0; t < seconds; t += dt) {
      s = steerBoost(s, cmd, speed, dt);
      climbed += s.path.y * speed * dt;
    }
    return { s, climbed };
  }
  const heading = (s: BoostYoke) => Math.atan2(-s.path.x, -s.path.z);
  const still = { roll: 0, pitch: 0, trim: 0 };
  const input = (yoke: { roll: number; pitch: number }, keys: string[] = []) => readPilot({ keys: new Set(keys), stick: null, yoke: { ...still, ...yoke }, pullToClimb: true });

  it('level at 1 g with the yoke centered, he flies on level and straight', () => {
    const { s, climbed } = steer(level(), { roll: 0, pull: 1, yaw: 0 }, 5);
    expect(Math.abs(climbed)).toBeLessThan(0.01);
    expect(heading(s)).toBeCloseTo(0, 6);
    expect(bankOf(s)).toBeCloseTo(0, 6);
  });

  it('rolls as fast as the command says', () => {
    const { s } = steer(level(), { roll: 1, pull: 1, yaw: 0 }, 0.5);
    expect(bankOf(s)).toBeCloseTo(0.5, 1);
  });

  it('banked 60° at 2 g, he turns at g·tan 60°/v and holds his height', () => {
    let s = level();
    // Banked right 60°.
    s = steer(s, { roll: 1, pull: 1, yaw: 0 }, (60 * deg) / 1).s;
    s = { path: new V3(0, 0, -1), up: s.up };
    expect(bankOf(s)).toBeCloseTo(60 * deg, 1);
    const before = heading(s);
    const turned = steer(s, { roll: 0, pull: 2, yaw: 0 }, 1);
    const rate = Math.atan2(Math.sin(heading(turned.s) - before), Math.cos(heading(turned.s) - before));
    // Right is a falling heading.
    expect(rate).toBeCloseTo(-(g * Math.tan(60 * deg)) / 60, 1);
    expect(Math.abs(turned.climbed)).toBeLessThan(1);
  });

  it('rolls right over, however far, at full rate', () => {
    let s = level();
    let over = false;
    for (let t = 0; t < 2; t += dt) {
      s = steerBoost(s, { roll: boostYokeRules.rollRate, pull: 1, yaw: 0 }, 60, dt);
      over ||= s.up.y < -0.9;
    }
    expect(over).toBe(true);
  });

  it("Pro's pull: 1 g centered, 4 g full back and -1 g full forward", () => {
    expect(boostLaw(level(), input({ roll: 0, pitch: 0 }), 'pro', null, dt).command.pull).toBe(1);
    expect(boostLaw(level(), input({ roll: 0, pitch: 1 }), 'pro', null, dt).command.pull).toBe(4);
    expect(boostLaw(level(), input({ roll: 0, pitch: -1 }), 'pro', null, dt).command.pull).toBe(-1);
    expect(boostLaw(level(), input({ roll: 0.5, pitch: 0 }), 'pro', null, dt).command.roll).toBeCloseTo(0.5 * boostYokeRules.rollRate, 6);
    // D swings his path right, A left.
    expect(boostLaw(level(), input({ roll: 0, pitch: 0 }, ['KeyD']), 'pro', null, dt).command.yaw).toBeLessThan(0);
  });

  /** Flies by the arcade law for `seconds`, the yoke as `yoke(t)` says. */
  function arcade(s: BoostYoke, seconds: number, yoke: (t: number) => { roll: number; pitch: number }, each?: (s: BoostYoke) => void) {
    let hold = null as ReturnType<typeof boostLaw>['hold'];
    let climbed = 0;
    for (let t = 0; t < seconds; t += dt) {
      const out = boostLaw(s, input(yoke(t)), 'arcade', hold, dt);
      hold = out.hold;
      s = steerBoost(s, out.command, 60, dt);
      climbed += s.path.y * 60 * dt;
      each?.(s);
    }
    return { s, climbed };
  }

  it('Arcade holds the bank he is let go at, and his height, turning', () => {
    const { s, climbed } = arcade(level(), 6, (t) => ({ roll: t < 0.3 ? 1 : 0, pitch: 0 }));
    const bank = bankOf(s);
    expect(bank).toBeGreaterThan(20 * deg);
    const later = arcade(s, 4, () => ({ roll: 0, pitch: 0 }));
    expect(Math.abs(bankOf(later.s) - bank)).toBeLessThan(2 * deg);
    expect(Math.abs(climbed)).toBeLessThan(10);
    expect(Math.abs(later.climbed)).toBeLessThan(10);
  });

  it(`Arcade never banks past ${67}°`, () => {
    let most = 0;
    arcade(level(), 4, () => ({ roll: 1, pitch: 0 }), (s) => (most = Math.max(most, bankOf(s))));
    expect(boostYokeRules.arcadeBank).toBeCloseTo(67 * deg, 6);
    expect(most).toBeLessThan(70 * deg);
    expect(most).toBeGreaterThan(60 * deg);
  });

  it('Arcade holds the climb he is let go in', () => {
    const { s } = arcade(level(), 1, () => ({ roll: 0, pitch: 0.5 }));
    const path = Math.asin(s.path.y);
    expect(path).toBeGreaterThan(10 * deg);
    const later = arcade(s, 4, () => ({ roll: 0, pitch: 0 }));
    expect(Math.abs(Math.asin(later.s.path.y) - path)).toBeLessThan(2 * deg);
  });

  /** Steelsuit boosting north 200 m up, flown `flight`. */
  function boosting(flight: 'pro' | 'arcade' | 'aim', touch = false) {
    const { game } = town();
    game.flight = flight;
    game.touch = touch;
    takeOff(game);
    game.walker.y = 200;
    run(game, 0.5, ['KeyW', 'ShiftLeft']);
    expect(game.walker.flight!.boost).toBe(true);
    return game;
  }

  it('Pro with a mouse: the mouse is the yoke, a nudge right banks him and turns him right, and his heading and the view follow', () => {
    const game = boosting('pro');
    expect(game.walker.flight!.yoke).toBeDefined();
    const pitch = game.lookPitch;
    game.look(80, 0);
    expect(game.yokeRoll).toBeGreaterThan(0.1);
    expect(game.lookPitch).toBe(pitch);
    run(game, 0.4, ['KeyW', 'ShiftLeft']);
    game.centerYoke();
    run(game, 0.1, ['KeyW', 'ShiftLeft']);
    // Banked right; and pulled, he turns right.
    expect(bankOf(game.walker.flight!.yoke!)).toBeGreaterThan(0.2);
    game.look(0, 120);
    run(game, 2, ['KeyW', 'ShiftLeft']);
    const f = game.walker.flight!;
    expect(f.velocity.x).toBeGreaterThan(5);
    expect(game.walker.yaw).toBeCloseTo(heading(f.yoke!), 3);
    expect(game.lookPitch).toBeCloseTo(Math.asin(f.yoke!.path.y), 3);
  });

  it('by mouse aim, or on a touch screen, the look steers him as before', () => {
    for (const game of [boosting('aim'), boosting('arcade', true)]) {
      expect(game.walker.flight!.yoke).toBeUndefined();
      const yaw = game.walker.yaw;
      game.look(80, 0);
      expect(game.walker.yaw).not.toBe(yaw);
      expect(game.yokeRoll).toBe(0);
    }
  });

  it('letting go of Shift ends it, the yoke centered, the mouse looking again', () => {
    const game = boosting('arcade');
    game.look(80, 40);
    run(game, 0.2, ['KeyW', 'ShiftLeft']);
    run(game, 0.2, ['KeyW']);
    expect(game.walker.flight!.boost).toBe(false);
    expect(game.walker.flight!.yoke).toBeUndefined();
    expect([game.yokeRoll, game.yokePitch]).toEqual([0, 0]);
    const yaw = game.walker.yaw;
    game.look(80, 0);
    expect(game.walker.yaw).not.toBe(yaw);
  });

  it('is drawn rolled to his bank, and sends it to other players', () => {
    const v = new V3(0, 0, -60);
    const { q } = armorFlightPose(0, v, true, 60 * deg);
    const left = q.transformVector(new Vec3(-1, 0, 0));
    // Banked right: his left side up.
    expect(left.y).toBeGreaterThan(0.8);
    const pose: FootPose = { k: 'foot', x: 1, y: 40, z: 2, yaw: 0, fw: 10, sd: 0, vy: 2, air: true, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null, fl: 2, bk: 1.2 };
    expect(parsePose(pose)).toMatchObject({ bk: 1.2 });
    expect(parsePose({ ...pose, bk: 9 })).not.toHaveProperty('bk');
  });
});

describe('flying over the network', () => {
  it('sends hovering and boosting with the pose', () => {
    const pose: FootPose = { k: 'foot', x: 1, y: 40, z: 2, yaw: 0, fw: 10, sd: 0, vy: 2, air: true, swim: false, dive: false, fall: 0, open: 0, w: 'blaster', pitch: 0.1, tq: null, fl: 2 };
    expect(parsePose(pose)).toMatchObject({ fl: 2, w: 'blaster' });
    expect(parsePose({ ...pose, fl: 1 })).toMatchObject({ fl: 1 });
    expect(parsePose({ ...pose, fl: 7 })).not.toHaveProperty('fl');
  });
});
