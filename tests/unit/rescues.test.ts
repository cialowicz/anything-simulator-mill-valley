// Rescues' rules (specs/57-rescues.md): eighteen, three a hero; medals; Nova's choice; saving.
import { describe, expect, it } from 'vitest';
import { heroIds } from '../../src/gameplay/heroes';
import { loadRescueProgress, novaPick, rescueJournal, rescueList, rescueMedal, rescueRules, recordRescue, saveRescueProgress, travelAllowance, type RescueId } from '../../src/gameplay/rescues';

function memory() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
}

describe('the rescues', () => {
  it('number eighteen, three for each hero, each with a name and a place', () => {
    expect(rescueList).toHaveLength(18);
    for (const h of heroIds) expect(rescueList.filter((r) => r.hero === h)).toHaveLength(3);
    expect(new Set(rescueList.map((r) => r.id)).size).toBe(18);
    for (const r of rescueList) {
      expect(r.name.length).toBeGreaterThan(5);
      expect(r.where.length).toBeGreaterThan(3);
    }
    expect(rescueList.find((r) => r.id === 'capsized')).toMatchObject({ hero: 'steelsuit', name: 'Capsized in the Bay' });
    expect(rescueList.find((r) => r.id === 'quake')).toMatchObject({ hero: 'hangreen', name: 'Earthquake at Tam High' });
  });
});

describe('medals', () => {
  const m = (saved: number, total: number, left: number, limit = 100, slips = 0) => rescueMedal({ saved, total, left, limit, slips });
  it('are gold with everyone saved and half the time left, silver with a quarter, else bronze', () => {
    expect(m(3, 3, 50)).toBe('gold');
    expect(m(3, 3, 49)).toBe('silver');
    expect(m(3, 3, 25)).toBe('silver');
    expect(m(3, 3, 24)).toBe('bronze');
    expect(m(3, 3, 0)).toBe('bronze');
  });
  it('are bronze with at least half saved, and none with fewer', () => {
    expect(m(2, 4, 80)).toBe('bronze');
    expect(m(2, 3, 80)).toBe('bronze');
    expect(m(1, 3, 80)).toBeNull();
    expect(m(0, 4, 80)).toBeNull();
  });
  it('lose one step for each slip, never below bronze', () => {
    expect(m(3, 3, 80, 100, 1)).toBe('silver');
    expect(m(3, 3, 80, 100, 2)).toBe('bronze');
    expect(m(3, 3, 80, 100, 5)).toBe('bronze');
    expect(m(1, 3, 80, 100, 1)).toBeNull();
  });
});

describe('getting there', () => {
  it('allows the straight-line distance at the travel speed, plus a minute', () => {
    expect(travelAllowance(15000)).toBeCloseTo(15000 / rescueRules.travel.speed + rescueRules.travel.extra, 6);
  });
});

describe('Nova’s choice', () => {
  const built: RescueId[] = ['capsized', 'canopyLine', 'duxbury', 'quake'];
  it('is the hero’s first rescue not won, among those built', () => {
    const p = loadRescueProgress(memory());
    expect(novaPick('steelsuit', p, built)).toBe('capsized');
    p.best.capsized = { medal: 'bronze', time: 100 };
    expect(novaPick('steelsuit', p, built)).toBe('canopyLine');
  });
  it('then the lowest medal, then in turn after the last played', () => {
    const p = loadRescueProgress(memory());
    p.best.capsized = { medal: 'gold', time: 100 };
    p.best.canopyLine = { medal: 'bronze', time: 100 };
    p.best.duxbury = { medal: 'silver', time: 100 };
    expect(novaPick('steelsuit', p, built)).toBe('canopyLine');
    p.best.canopyLine = { medal: 'gold', time: 100 };
    p.best.duxbury = { medal: 'gold', time: 100 };
    p.last.steelsuit = 'canopyLine';
    expect(novaPick('steelsuit', p, built)).toBe('duxbury');
    p.last.steelsuit = 'duxbury';
    expect(novaPick('steelsuit', p, built)).toBe('capsized');
  });
  it('is nothing for a hero with none built, or a Human', () => {
    const p = loadRescueProgress(memory());
    expect(novaPick('webshot', p, built)).toBeNull();
    expect(novaPick(null, p, built)).toBeNull();
  });
});

describe('saving', () => {
  it('keeps the best medal, and the best time for that medal, through a reload', () => {
    const s = memory();
    const p = loadRescueProgress(s);
    expect(recordRescue(p, 'quake', 'silver', 90)).toBe(true);
    expect(recordRescue(p, 'quake', 'bronze', 50)).toBe(false);
    expect(recordRescue(p, 'quake', 'silver', 95)).toBe(false);
    expect(recordRescue(p, 'quake', 'silver', 80)).toBe(true);
    expect(recordRescue(p, 'quake', 'gold', 120)).toBe(true);
    expect(p.last.hangreen).toBe('quake');
    saveRescueProgress(s, p);
    const back = loadRescueProgress(s);
    expect(back.best.quake).toEqual({ medal: 'gold', time: 120 });
    expect(back.last.hangreen).toBe('quake');
  });
  it('drops what it can’t read and starts again at none', () => {
    const s = memory();
    s.setItem(rescueRules.storageKey, JSON.stringify({ best: { quake: { medal: 'platinum', time: 3 }, capsized: { medal: 'gold', time: -1 }, nope: { medal: 'gold', time: 9 }, crane: { medal: 'bronze', time: 40 } }, last: { hangreen: 'capsized', wolfclaw: 'pileup' } }));
    const p = loadRescueProgress(s);
    expect(p.best).toEqual({ crane: { medal: 'bronze', time: 40 } });
    // Only a rescue of his own counts as a hero's last.
    expect(p.last).toEqual({ wolfclaw: 'pileup' });
    s.setItem(rescueRules.storageKey, '{not json');
    expect(loadRescueProgress(s)).toEqual({ best: {}, last: {} });
  });
});

describe('the journal (specs/57-rescues.md#activities-journal-and-saving)', () => {
  it('lists each rescue won with its best medal and time, in the board’s order', () => {
    const p = loadRescueProgress(undefined);
    expect(rescueJournal(p)).toEqual([]);
    recordRescue(p, 'quake', 'silver', 83.4);
    recordRescue(p, 'capsized', 'gold', 125);
    expect(rescueJournal(p)).toEqual(['Capsized in the Bay · Gold · 2:05', 'Earthquake at Tam High · Silver · 1:23']);
  });
});
