import { describe, expect, it } from 'vitest';
import { MatchPlay, matchPlayRules, pvpHit } from '../../src/gameplay/match-play';
import { matchRules } from '../../src/net/match';
import type { ArenaGeometry } from '../../src/gameplay/arena';
import { healthRules } from '../../src/gameplay/simulation';
import { dt, testGame } from './helpers';

const spot = (x: number, z: number) => ({ x, y: 0, z, yaw: 0 });
const arena: ArenaGeometry = {
  center: { x: 1000, z: 0 },
  radius: 200,
  bases: { red: spot(940, 0), blue: spot(1060, 0) },
  spawns: [spot(1050, 50), spot(950, -50), spot(1000, 120)],
  teamSpawns: { red: [spot(930, 5), spot(930, -5)], blue: [spot(1070, 5), spot(1070, -5)] },
};

function setup(team: 'red' | 'blue' | null = 'red', others: { x: number; z: number }[] = []) {
  const game = testGame({}, []);
  game.resume();
  const sent: { t: 'down'; by: string | null }[] = [];
  const play = new MatchPlay(game, (m) => sent.push(m), () => others);
  play.start(arena, team);
  return { game, play, sent };
}
const run = (game: ReturnType<typeof testGame>, play: MatchPlay, seconds: number) => {
  for (let t = 0; t < seconds; t += dt) {
    game.step(dt, new Set());
    play.step(dt);
  }
};

// The RPG's 450 went over the server's 200 and was dropped (a near miss hurt, a direct hit
// didn't), and a car's guns reported as a pistol were range-checked at 140 m, not 300.
describe('a hit on another player, as sent', () => {
  it('is never more than the server takes, and a vehicle’s guns count as the vehicle’s', () => {
    const game = testGame({}, [{ id: 'maluch', model: 'maluch', x: 4, z: 0, yaw: 0 }, { id: 'bmx', model: 'bmx', x: -4, z: 0, yaw: 0 }]);
    game.resume();
    expect(pvpHit(game, 450, 'rpg')).toEqual({ n: matchRules.maxDamage, w: 'rpg' });
    expect(pvpHit(game, 20, 'pistol')).toEqual({ n: 20, w: 'pistol' });
    Object.assign(game.walker, game.entryPoint('maluch', -1));
    game.interact();
    expect(game.mode).toBe('maluch');
    expect(pvpHit(game, 14, 'pistol')).toEqual({ n: 14, w: 'vehicle' });
    expect(pvpHit(game, 12, 'shotgun')).toEqual({ n: 12, w: 'vehicle' });
    expect(matchRules.ranges.vehicle).toBeGreaterThan(matchRules.ranges.pistol);
  });
});

describe('playing a match on this device', () => {
  it('starts you at your team spawn with full health and every magazine loaded', () => {
    const game = testGame({}, []);
    game.resume();
    game.health = 30;
    game.armory.loaded.pistol = 0;
    const play = new MatchPlay(game, () => {}, () => []);
    play.start(arena, 'blue');
    expect(arena.teamSpawns.blue.some((s) => Math.hypot(s.x - game.walker.x, s.z - game.walker.z) < 0.5)).toBe(true);
    expect(game.health).toBe(healthRules.max);
    expect(game.armory.loaded.pistol).toBe(12);
    expect(game.inMatch).toBe(true);
  });

  it("takes another player's hits without the grace, and reports who knocked you out", () => {
    const { game, play, sent } = setup();
    play.shot('p2', 34, [3, 0], 'bat');
    play.shot('p2', 34, [3, 0], 'bat');
    expect(game.health).toBe(32);
    play.shot('p3', 40, [3, 0], 'pistol');
    run(game, play, 0.1);
    expect(game.knockedOut).toBeGreaterThan(0);
    expect(sent).toEqual([{ t: 'down', by: 'p3' }]);
    // Back at a spawn after 3 s, healthy.
    run(game, play, healthRules.knockout + 0.2);
    expect(game.knockedOut).toBe(0);
    expect(game.health).toBe(healthRules.max);
    expect(arena.teamSpawns.red.some((s) => Math.hypot(s.x - game.walker.x, s.z - game.walker.z) < 0.5)).toBe(true);
  });

  it('credits nobody for a knockout over 10 s after the last hit', () => {
    const { game, play, sent } = setup();
    play.shot('p2', 20, [0, 0], 'pistol');
    run(game, play, matchPlayRules.credit + 0.5);
    game.faint();
    run(game, play, 0.1);
    expect(sent).toEqual([{ t: 'down', by: null }]);
  });

  it('comes back at the spawn farthest from the others', () => {
    const { game, play } = setup(null, [{ x: 1050, z: 50 }, { x: 950, z: -50 }]);
    game.faint();
    run(game, play, healthRules.knockout + 0.2);
    expect(Math.hypot(game.walker.x - 1000, game.walker.z - 120)).toBeLessThan(0.5);
  });

  it('knocks you out after 5 s outside the arena', () => {
    const { game, play, sent } = setup();
    Object.assign(game.walker, { x: 1300, z: 0 });
    run(game, play, 2);
    expect(game.notice).toMatch(/^Back to the arena! [34]$/);
    expect(game.knockedOut).toBe(0);
    run(game, play, matchPlayRules.outside - 2 + 0.2);
    expect(game.knockedOut).toBeGreaterThan(0);
    expect(sent).toEqual([{ t: 'down', by: null }]);
  });

  it('makes nothing an offense, and ends cleanly', () => {
    const { game, play } = setup();
    const reported: string[] = [];
    game.wanted = { report: (what: string) => void reported.push(what) } as unknown as typeof game.wanted;
    game.offense('person');
    expect(reported).toEqual([]);
    play.end();
    expect(game.inMatch).toBe(false);
    expect(game.respawn).toBeUndefined();
  });
});
