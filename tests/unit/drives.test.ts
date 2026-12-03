import { describe, expect, it } from 'vitest';
import { alongRoute, drivePlans, driveRules, Radio, type Drive } from '../../src/gameplay/drives';

// The story's long drives (specs/22-story.md#on-the-road): where along a route an ambush goes,
// and the radio calls on the way.
describe('a spot along a route', () => {
  // East 1000 m, then north 1000 m.
  const route = [
    { x: 0, z: 0 },
    { x: 1000, z: 0 },
    { x: 1000, z: 1000 },
  ];

  it('is its share of the way along, facing on', () => {
    expect(alongRoute(route, 0.25, () => true)).toEqual({ x: 500, z: 0, dx: 1, dz: 0 });
    const p = alongRoute(route, 0.75, () => true)!;
    expect(p.x).toBeCloseTo(1000, 6);
    expect(p.z).toBeCloseTo(500, 6);
    expect([p.dx, p.dz]).toEqual([0, 1]);
  });

  it('moves to the nearest spot along that passes, or none', () => {
    // Nothing allowed within 300 m of (500, 0): the nearest along is 300 m back or on.
    const p = alongRoute(route, 0.25, (q) => Math.hypot(q.x - 500, q.z) > 300)!;
    expect(Math.abs(p.x - 500)).toBeGreaterThan(299);
    expect(Math.abs(p.x - 500)).toBeLessThan(311);
    expect(alongRoute(route, 0.5, () => false)).toBeNull();
    expect(alongRoute([{ x: 0, z: 0 }], 0.5, () => true)).toBeNull();
  });
});

describe("the drives' calls", () => {
  it('has Pilot Frank spotting from the air on the way up to the nest, and Coach Sam passing on his kids’ clue', () => {
    expect(drivePlans.nest.ambushes).toEqual([]);
    expect(drivePlans.nest.radio.filter((l) => l.text.startsWith('📻 Pilot Frank:')).length).toBeGreaterThanOrEqual(2);
    expect(drivePlans.source.radio.some((l) => l.text.startsWith('📻 Coach Sam:') && /green glow/.test(l.text))).toBe(true);
  });
});

describe('the radio on a drive', () => {
  const drive: Drive = { step: 'source', from: { x: 0, z: 0 }, to: { x: 4000, z: 0 }, ambushes: [] };
  const lines = drivePlans.source.radio;
  /** Drives east from `from` to `to`, `v` m/s; the lines heard, with when. */
  const go = (radio: Radio, from: number, to: number, busy = () => false, v = 20) => {
    const heard: { at: number; text: string }[] = [];
    for (let x = from; x <= to; x += v * 0.1) {
      const text = radio.update(0.1, 'source', { x, z: 0 }, drive, busy());
      if (text) heard.push({ at: x, text });
    }
    return heard;
  };

  it('calls once each share of the way is passed, in order, once a mission', () => {
    const radio = new Radio();
    const heard = go(radio, 0, 4000);
    expect(heard.map((h) => h.text)).toEqual(lines.map((l) => l.text));
    heard.forEach((h, i) => expect(h.at).toBeGreaterThanOrEqual(lines[i].at * 4000 - 1));
    // Back and forth again: nothing new.
    expect(go(radio, 0, 4000)).toEqual([]);
    // A new mission starts the calls over.
    radio.update(0.1, 'nest', { x: 0, z: 0 }, undefined, false);
    expect(go(radio, 0, 4000)).toHaveLength(lines.length);
  });

  it('waits for another message to go, and keeps 8 s between calls', () => {
    const radio = new Radio();
    let busy = true;
    const heard = go(radio, 0, lines[0].at * 4000 + 200, () => busy);
    expect(heard).toEqual([]);
    busy = false;
    expect(radio.update(0.1, 'source', { x: lines[0].at * 4000 + 200, z: 0 }, drive, false)).toBe(lines[0].text);
    // Fast enough to pass two shares in under 8 s: the second waits.
    const r2 = new Radio();
    const quick = go(r2, 0, 4000, () => false, 400);
    for (let i = 1; i < quick.length; i++) expect(quick[i].at - quick[i - 1].at).toBeGreaterThanOrEqual(driveRules.gap * 400 - 41);
  });

  it('says nothing for a share jumped past by fast travel, or with no drive', () => {
    const radio = new Radio();
    expect(radio.update(0.1, 'source', { x: 0, z: 0 }, drive, false)).toBeNull();
    expect(radio.update(0.1, 'source', { x: 3990, z: 0 }, drive, false)).toBeNull();
    expect(go(radio, 3990, 4000)).toEqual([]);
    expect(new Radio().update(0.1, 'nest', { x: 0, z: 0 }, undefined, false)).toBeNull();
  });
});
