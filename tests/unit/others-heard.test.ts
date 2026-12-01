// Other players' own sounds, worked out on each device from their pose (specs/31-multiplayer.md):
// their footsteps, strokes, splashes, landings, grunts and eye beam, where they are.
import { describe, expect, it } from 'vitest';
import { OthersHeard, type OtherSound } from '../../src/gameplay/others-heard';
import { parsePose, type FootPose } from '../../src/net/presence';

const foot = (more: Partial<FootPose> = {}): FootPose => ({ k: 'foot', x: 0, y: 0, z: 0, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null, ...more });

/** Moves a player along x at `speed` m/s for `seconds`, 30 frames a second, collecting what's heard. */
function walk(heard: OthersHeard, speed: number, seconds: number, more: Partial<FootPose> = {}, from = 0, t0 = 0) {
  const out: OtherSound[] = [];
  for (let i = 1; i <= seconds * 30; i++) out.push(...heard.update('p2', foot({ x: from + speed * (i / 30), ...more }), t0 + i / 30));
  return out;
}
const kinds = (list: OtherSound[]) => list.map((s) => s.k);

describe("another player's footsteps", () => {
  it('fall a step every 0.75 m walking, every 1.15 m running, and none standing', () => {
    const heard = new OthersHeard();
    heard.update('p2', foot(), 0);
    expect(walk(heard, 0, 3).length).toBe(0);
    const walking = walk(new OthersHeard(), 1.5, 6);
    expect(walking.length).toBeGreaterThanOrEqual(11);
    expect(walking.length).toBeLessThanOrEqual(12);
    expect(walking.every((s) => s.k === 'step' && !s.running)).toBe(true);
    const running = walk(new OthersHeard(), 6, 4);
    expect(running.length).toBeGreaterThanOrEqual(19);
    expect(running.length).toBeLessThanOrEqual(21);
    expect(running.every((s) => s.k === 'step' && s.running)).toBe(true);
  });

  it('stay quiet in the air, tumbling, riding, flying, or after a jump across town', () => {
    for (const more of [{ air: true }, { tq: [0, 0, 0, 1] as [number, number, number, number] }, { hr: [0, 3] as [number, number] }, { fl: 1 as const }, { gl: 1 as const }])
      expect(walk(new OthersHeard(), 2, 2, more)).toEqual([]);
    const heard = new OthersHeard();
    heard.update('p2', foot(), 0);
    expect(heard.update('p2', foot({ x: 500 }), 0.1)).toEqual([]);
  });
});

describe('in the water', () => {
  it('splashes as they go in, harder the faster they fell, then strokes every 1.6 m', () => {
    const heard = new OthersHeard();
    heard.update('p2', foot({ y: 10, air: true, vy: -12 }), 0);
    const into = heard.update('p2', foot({ y: 0, swim: true, vy: 0 }), 0.05);
    expect(into).toEqual([{ k: 'splash', strength: 1 }]);
    const strokes = walk(heard, 1.6, 5, { swim: true }, 0, 0.05);
    expect(kinds(strokes).every((k) => k === 'stroke')).toBe(true);
    expect(strokes.length).toBeGreaterThanOrEqual(4);
    expect(strokes.length).toBeLessThanOrEqual(5);
    // Diving under: no strokes heard.
    expect(walk(heard, 1.6, 3, { swim: true, dive: true }, 8, 5.05)).toEqual([]);
  });
});

describe('landing, hurting and the beam', () => {
  it('thuds as they land hard, not soft', () => {
    const heard = new OthersHeard();
    heard.update('p2', foot({ air: true, vy: -12 }), 0);
    expect(heard.update('p2', foot(), 0.05)).toEqual([{ k: 'land', strength: 0.5 }]);
    heard.update('p2', foot({ air: true, vy: -4 }), 0.1);
    expect(heard.update('p2', foot(), 0.15)).toEqual([]);
  });

  it('grunts each time they are hurt, not on first sight', () => {
    const heard = new OthersHeard();
    expect(heard.update('p2', foot({ hn: 12 }), 0)).toEqual([]);
    expect(heard.update('p2', foot({ hn: 12 }), 0.1)).toEqual([]);
    expect(heard.update('p2', foot({ hn: 31 }), 0.2)).toEqual([{ k: 'grunt' }]);
    // Their first hurt of all, too: never hurt before, so no count until now.
    const fresh = new OthersHeard();
    expect(fresh.update('p3', foot(), 0)).toEqual([]);
    expect(fresh.update('p3', foot({ hn: 7 }), 0.1)).toEqual([{ k: 'grunt' }]);
  });

  it('crackles with their eye beam, every 0.15 s while it fires', () => {
    const heard = new OthersHeard();
    const out = walk(heard, 0, 1, { bm: [5, 1, 5] });
    expect(out.length).toBeGreaterThanOrEqual(6);
    expect(out.length).toBeLessThanOrEqual(7);
    expect(kinds(out).every((k) => k === 'beam')).toBe(true);
  });

  it('forgets players who are gone', () => {
    const heard = new OthersHeard();
    heard.update('p2', foot({ hn: 1 }), 0);
    heard.keep(new Set());
    expect(heard.update('p2', foot({ hn: 2 }), 1)).toEqual([]);
  });

  it("carries the hurt count in a pose, checked", () => {
    expect(parsePose({ ...foot(), hn: 31 })).toMatchObject({ hn: 31 });
    expect(parsePose({ ...foot(), hn: 5000 })).not.toHaveProperty('hn');
    expect(parsePose({ ...foot(), hn: 'x' })).not.toHaveProperty('hn');
  });
});
