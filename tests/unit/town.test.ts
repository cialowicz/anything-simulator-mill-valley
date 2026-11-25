import { describe, expect, it } from 'vitest';
import { farFromAll, nearestPlayer, playerForTurn, townShare, type Town } from '../../src/gameplay/town';
import { otherPlayer, testGame } from './helpers';

function town(...at: [number, number][]): Town {
  const game = testGame();
  return { ...game.town(), players: at.map(([x, z], i) => otherPlayer(`p${i}`, x, z).player) };
}

describe('a town for a list of players', () => {
  it('finds the nearest player and how far they are', () => {
    const t = town([0, 0], [1000, 0]);
    expect(nearestPlayer(t, 900, 0)).toEqual({ player: t.players[1], distance: 100 });
    expect(nearestPlayer(t, -30, 40)!.distance).toBeCloseTo(50);
    expect(nearestPlayer(town(), 0, 0)).toBeNull();
  });

  it('is far from all only past every player', () => {
    const t = town([0, 0], [1000, 0]);
    expect(farFromAll(t, 950, 0, 100)).toBe(false);
    expect(farFromAll(t, 50, 0, 100)).toBe(false);
    expect(farFromAll(t, 500, 0, 100)).toBe(true);
    expect(farFromAll(town(), 0, 0, 1e9)).toBe(true);
  });

  it('keeps half again per further player, up to twice', () => {
    expect([1, 2, 3, 6].map(townShare)).toEqual([1, 1.5, 2, 2]);
  });

  it('takes turns among the players', () => {
    const t = town([0, 0], [1, 0], [2, 0]);
    expect([0, 1, 2, 3, 4].map((k) => t.players.indexOf(playerForTurn(t, k)!))).toEqual([0, 1, 2, 0, 1]);
  });
});
