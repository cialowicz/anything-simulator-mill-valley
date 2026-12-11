import { describe, expect, it } from 'vitest';
import { Match, matchRules } from '../../src/net/match';
import type { Team } from '../../src/net/lobby';

const bases = { red: { x: -60, y: 0, z: 0 }, blue: { x: 60, y: 0, z: 0 } };
const teams: Record<string, Team> = { sam: 'red', ben: 'red', leo: 'blue', ada: 'blue' };
const team = (id: string) => teams[id] ?? null;

describe('deathmatch', () => {
  it('credits a knockout to the hitter, and ends at 15', () => {
    const m = new Match('deathmatch', 'downtown', 0);
    expect(m.down('leo', 'sam', team, 1)).toEqual(['sam knocked out leo.']);
    expect(m.view().score).toEqual({ sam: 1 });
    // Nobody to credit.
    m.down('sam', null, team, 2);
    expect(m.view().score).toEqual({ sam: 1 });
    // Each time Leo is back up.
    let t = 1;
    for (let i = 0; i < 14; i++) m.down('leo', 'sam', team, (t += matchRules.respawn));
    expect(m.view().score.sam).toBe(15);
    const end = m.tick(t + 1);
    expect(end.over).toBe(true);
    expect(m.view().over?.text).toBe('sam wins with 15!');
    // The result shows for 10 s, then the match is done.
    expect(m.tick(t + 6).done).toBe(false);
    expect(m.tick(t + 1 + matchRules.showEnd).done).toBe(true);
  });

  it('counts a knockout once: told again while still out, it does nothing', () => {
    const m = new Match('deathmatch', 'downtown', 0);
    expect(m.down('leo', 'sam', team, 1)).toEqual(['sam knocked out leo.']);
    expect(m.down('leo', 'sam', team, 2)).toEqual([]);
    expect(m.down('leo', 'sam', team, 1 + matchRules.respawn - 0.1)).toEqual([]);
    expect(m.view().score).toEqual({ sam: 1 });
    expect(m.down('leo', 'sam', team, 1 + matchRules.respawn)).toEqual(['sam knocked out leo.']);
    expect(m.view().score).toEqual({ sam: 2 });
  });

  it('ends at 10 minutes with the most, or a tie', () => {
    const m = new Match('deathmatch', 'downtown', 0);
    m.down('leo', 'sam', team, 1);
    m.down('sam', 'leo', team, 2);
    expect(m.tick(matchRules.length - 1).over).toBe(false);
    expect(m.tick(matchRules.length).over).toBe(true);
    expect(m.view().over?.text).toBe('A tie!');
  });
});

describe('capture the flag', () => {
  const at = (p: { x: number; z: number }) => ({ x: p.x, y: 0, z: p.z });

  it('takes, carries and captures a flag', () => {
    const m = new Match('ctf', 'downtown', 0, bases);
    // Sam (Red) reaches Blue's flag.
    expect(m.pose('sam', team, at({ x: 58, z: 0 }), 1)).toEqual(['sam took the Blue flag!']);
    expect(m.view().flags!.blue).toEqual({ at: 'carried', by: 'sam' });
    // Walking it home with Red's flag there: a capture.
    expect(m.pose('sam', team, at({ x: -58, z: 1 }), 5)).toEqual(['sam captured the Blue flag! Red 1–0.']);
    expect(m.view().score).toEqual({ red: 1 });
    expect(m.view().flags).toEqual({ red: { at: 'home' }, blue: { at: 'home' } });
  });

  it("can't capture while its own flag is away, nor take its own", () => {
    const m = new Match('ctf', 'downtown', 0, bases);
    expect(m.pose('leo', team, at({ x: 59, z: 0 }), 1)).toEqual([]);
    m.pose('leo', team, at({ x: -59, z: 0 }), 2);
    m.pose('sam', team, at({ x: 59, z: 0 }), 3);
    expect(m.pose('sam', team, at({ x: -59, z: 0 }), 4)).toEqual([]);
    expect(m.view().score).toEqual({});
  });

  it('drops a flag where its carrier went down; its team returns it, or it goes home after 30 s', () => {
    const m = new Match('ctf', 'downtown', 0, bases);
    m.pose('sam', team, at({ x: 59, z: 0 }), 1);
    m.pose('sam', team, at({ x: 20, z: 5 }), 2);
    m.down('sam', 'leo', team, 3);
    expect(m.view().flags!.blue).toMatchObject({ at: 'dropped', x: 20, z: 5 });
    expect(m.pose('leo', team, at({ x: 21, z: 5 }), 4)).toEqual(['leo returned the Blue flag.']);
    expect(m.view().flags!.blue).toEqual({ at: 'home' });
    // Again, and this time nobody comes: home after 30 s.
    m.pose('ben', team, at({ x: 59, z: 0 }), 5);
    m.leave('ben', 6);
    expect(m.view().flags!.blue.at).toBe('dropped');
    m.tick(6 + matchRules.flagReturn - 1);
    expect(m.view().flags!.blue.at).toBe('dropped');
    m.tick(6 + matchRules.flagReturn);
    expect(m.view().flags!.blue).toEqual({ at: 'home' });
  });

  it('is won by the first team to 3 captures, and teammates score nothing', () => {
    const m = new Match('ctf', 'downtown', 0, bases);
    m.down('ben', 'sam', team, 1);
    expect(m.view().score).toEqual({});
    for (let i = 0; i < 3; i++) {
      m.pose('sam', team, at({ x: 59, z: 0 }), 10 + i * 2);
      m.pose('sam', team, at({ x: -59, z: 0 }), 11 + i * 2);
    }
    expect(m.view().score).toEqual({ red: 3 });
    expect(m.tick(20).over).toBe(true);
    expect(m.view().over?.text).toBe('Red wins 3–0!');
  });
});

describe('hits between players', () => {
  const near = { x: 0, z: 0 },
    far = { x: 500, z: 0 };
  it('pass on in range during a match, between enemies, from someone standing', () => {
    const m = new Match('ctf', 'downtown', 0, bases);
    expect(m.hitOk('sam', 'leo', 20, 'pistol', near, { x: 100, z: 0 }, team, 1)).toBe(true);
    // Too far for a pistol (120 m + 20).
    expect(m.hitOk('sam', 'leo', 20, 'pistol', near, { x: 150, z: 0 }, team, 1)).toBe(false);
    expect(m.hitOk('sam', 'leo', 70, 'rifle', near, { x: 400, z: 0 }, team, 1)).toBe(true);
    expect(m.hitOk('sam', 'leo', 70, 'rifle', near, far, team, 1)).toBe(false);
    // A teammate, too much damage, an unknown weapon.
    expect(m.hitOk('sam', 'ben', 20, 'pistol', near, near, team, 1)).toBe(false);
    expect(m.hitOk('sam', 'leo', 250, 'pistol', near, near, team, 1)).toBe(false);
    expect(m.hitOk('sam', 'leo', 20, 'laser', near, near, team, 1)).toBe(false);
    // Knocked out, Leo can't hit back until he's up.
    m.down('leo', 'sam', team, 2);
    expect(m.hitOk('leo', 'sam', 20, 'pistol', near, near, team, 3)).toBe(false);
    expect(m.hitOk('leo', 'sam', 20, 'pistol', near, near, team, 2 + matchRules.respawn + 0.1)).toBe(true);
    // Nor can he be hit while he's down.
    expect(m.hitOk('sam', 'leo', 20, 'pistol', near, near, team, 3)).toBe(false);
    expect(m.hitOk('sam', 'leo', 20, 'pistol', near, near, team, 2 + matchRules.respawn + 0.1)).toBe(true);
  });

  it('count between anyone in deathmatch, and not at all once it is over', () => {
    const m = new Match('deathmatch', 'downtown', 0);
    expect(m.hitOk('sam', 'ben', 20, 'pistol', near, near, team, 1)).toBe(true);
    m.tick(matchRules.length);
    expect(m.hitOk('sam', 'ben', 20, 'pistol', near, near, team, matchRules.length + 1)).toBe(false);
  });
});
