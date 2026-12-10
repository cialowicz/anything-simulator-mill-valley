// The rescues' rewards (specs/57-rescues.md#rewards): the trophy wall in the Mission Room, Chrome
// and Neon paints for a hero with gold in all three of his rescues, and the badge for all eighteen.
import { describe, expect, it } from 'vitest';
import { allRescuesWon, recordRescue, rescueList, rewardPaints, type RescueProgress } from '../../src/gameplay/rescues';
import { heroIds } from '../../src/gameplay/heroes';
import { suitPaintChoices, suitPaintColors, suitPaintNames, suitRewardPaints } from '../../src/world/models';
import { heroHQMissionRoom } from '../../src/world/hero-hq-site';

const fresh = (): RescueProgress => ({ best: {}, last: {} });

describe('Chrome and Neon (specs/57-rescues.md#rewards)', () => {
  it('unlock for a hero with gold in all three of his rescues, and only him', () => {
    const p = fresh();
    const his = rescueList.filter((r) => r.hero === 'webshot');
    expect(his).toHaveLength(3);
    recordRescue(p, his[0].id, 'gold', 30);
    recordRescue(p, his[1].id, 'gold', 30);
    recordRescue(p, his[2].id, 'silver', 30);
    expect(rewardPaints(p, 'webshot')).toBe(false);
    recordRescue(p, his[2].id, 'gold', 40);
    expect(rewardPaints(p, 'webshot')).toBe(true);
    for (const h of heroIds) if (h !== 'webshot') expect(rewardPaints(p, h)).toBe(false);
  });

  it('are two more paints, offered at the station only once unlocked', () => {
    expect(suitRewardPaints).toEqual(['chrome', 'neon']);
    for (const n of suitRewardPaints) {
      expect(suitPaintNames).toContain(n);
      expect(suitPaintColors[n as keyof typeof suitPaintColors]).toBeTypeOf('number');
    }
    expect(suitPaintChoices(false)).not.toContain('chrome');
    expect(suitPaintChoices(false)).not.toContain('neon');
    expect(suitPaintChoices(false)[0]).toBe('classic');
    expect(suitPaintChoices(true)).toEqual([...suitPaintNames]);
  });
});

describe('the Vindicators badge (specs/57-rescues.md#rewards)', () => {
  it('is earned with all eighteen won, any medal', () => {
    const p = fresh();
    for (const r of rescueList.slice(0, -1)) recordRescue(p, r.id, 'bronze', 60);
    expect(allRescuesWon(p)).toBe(false);
    recordRescue(p, rescueList[rescueList.length - 1].id, 'bronze', 60);
    expect(allRescuesWon(p)).toBe(true);
  });
});

describe('the trophy wall (specs/57-rescues.md#rewards)', () => {
  const room = heroHQMissionRoom();

  it('hangs on the Mission Room’s wall, across from Nova and clear of the door and the board', () => {
    const t = room.trophies;
    expect(room.inside(t.x, t.z)).toBe(true);
    expect(Math.hypot(t.x, t.z)).toBeGreaterThan(room.radius - 1);
    const apart = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    expect(apart(t.angle, room.door.angle)).toBeGreaterThan(1);
    expect(apart(t.angle, room.board.angle)).toBeGreaterThan(1);
    expect(Math.hypot(t.x - room.nova.x, t.z - room.nova.z)).toBeGreaterThan(5);
    // Its corners clear the curved wall.
    const inner = room.radius - 0.15;
    expect(Math.hypot(t.face, t.width / 2)).toBeLessThan(inner);
  });
});
