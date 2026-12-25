import { describe, expect, it } from 'vitest';
import { FxOutbox, TownOutbox, fitPose, outboxRules, parseFx } from '../../src/net/outbox';
import type { TownEvent } from '../../src/net/town-net';
import type { RidePose } from '../../src/net/presence';

const menace = (x: number): TownEvent => ({ k: 'menace', o: [x, 1.5, 0], d: [0, 0, -1], r: 20 });
const alarm = (x: number, r = 40): TownEvent => ({ k: 'alarm', x, z: 0, r });
const hit = (id: number): TownEvent => ({ k: 'hit', on: 'person', id, dmg: 20, push: [1, 0], at: [0, 1, 0], melee: false });

describe('batching town events', () => {
  it('sends a gun held up for a second about 4 times, ending on the newest aim', () => {
    const box = new TownOutbox();
    const sent: TownEvent[] = [];
    for (let frame = 0; frame < 60; frame++) {
      const now = frame / 60;
      box.push(menace(frame));
      // The pose goes out 15 times a second, carrying the batch.
      if (frame % 4 === 0) sent.push(...box.flush(now));
    }
    sent.push(...box.flush(1.1));
    const aims = sent.filter((e) => e.k === 'menace');
    expect(aims.length).toBeLessThanOrEqual(5);
    expect(aims.length).toBeGreaterThanOrEqual(4);
    // The last aim of the second is the one held at the end.
    expect((aims.at(-1) as Extract<TownEvent, { k: 'menace' }>).o[0]).toBeGreaterThanOrEqual(56);
  });

  it('merges alarms close together, keeping the biggest radius, and caps them', () => {
    const box = new TownOutbox();
    box.push(alarm(0, 40));
    box.push(alarm(10, 60));
    box.push(alarm(20, 30));
    let out = box.flush(0);
    expect(out).toEqual([{ k: 'alarm', x: 20, z: 0, r: 60 }]);
    for (let i = 0; i < 10; i++) box.push(alarm(i * 100));
    out = box.flush(1);
    expect(out.filter((e) => e.k === 'alarm').length).toBe(outboxRules.alarms);
  });

  // Twenty blast hits with long ids and unrounded numbers came to about 4,000 bytes, and one
  // more name or digit closed the socket.
  it('keeps a batch of town events under the server’s limit, the rest waiting', () => {
    const o = new TownOutbox();
    // Full-precision doubles, as a blast's falloff and positions come out.
    const hit = (i: number) => ({ k: 'hit' as const, on: 'monster', id: 100_000_000 + i, dmg: 130 / 3, push: [-Math.PI, Math.E] as [number, number], at: [-5321 - 1 / 7, 41 + 1 / 3, 6789 + 1 / 9] as [number, number, number], melee: false, w: 'shotgun' });
    expect(JSON.stringify({ t: 'town', list: Array.from({ length: outboxRules.batch }, (_, i) => hit(i)) }).length).toBeGreaterThan(4096);
    for (let i = 0; i < 40; i++) o.push(hit(i));
    let sent = 0;
    for (let now = 0; sent < 40; now += 1) {
      const list = o.flush(now);
      expect(list.length).toBeGreaterThan(0);
      expect(JSON.stringify({ t: 'town', list }).length).toBeLessThan(outboxRules.maxBytes);
      sent += list.length;
    }
  });

  it('keeps other events in order, up to 20 a batch, the rest waiting', () => {
    const box = new TownOutbox();
    for (let i = 0; i < 25; i++) box.push(hit(i));
    const first = box.flush(0);
    expect(first.length).toBe(outboxRules.batch);
    expect(first.map((e) => (e as { id: number }).id)).toEqual([...Array(20).keys()]);
    expect(box.flush(0.07).map((e) => (e as { id: number }).id)).toEqual([20, 21, 22, 23, 24]);
    expect(box.flush(0.14)).toEqual([]);
  });
});

const v = (x: number, y = 0, z = 0) => ({ x, y, z });
const ride: RidePose = { k: 'ride', model: 'apache', paint: null, x: 0, y: 50, z: 0, q: [0, 0, 0, 1], yaw: 0, speed: 40, steer: 0, siren: false, ramp: 0 };

describe('sending effects', () => {
  it('keeps the newest 4 shots of each weapon, and every blast and horn', () => {
    const box = new FxOutbox();
    for (let i = 0; i < 10; i++) box.shot({ weapon: 'vulcan', from: v(i), to: v(i, 0, -100), hit: 'world' });
    box.shot({ weapon: 'pistol', from: v(0), to: v(0, 0, -10), hit: null });
    box.blast({ at: v(5), big: true });
    box.honk(false);
    const out = box.take();
    const vulcan = out.filter((f) => f.k === 'shot' && f.w === 'vulcan');
    expect(vulcan.length).toBe(outboxRules.perWeapon);
    expect(vulcan.map((f) => (f as { f: number[] }).f[0])).toEqual([6, 7, 8, 9]);
    expect(out.some((f) => f.k === 'shot' && f.w === 'pistol')).toBe(true);
    expect(out).toContainEqual({ k: 'blast', at: [5, 0, 0], big: 1 });
    expect(out).toContainEqual({ k: 'honk' });
    expect(box.take()).toEqual([]);
  });

  it('sends each swing of a bat, fist or claw, with where it landed, and keeps them over shots', () => {
    const box = new FxOutbox();
    box.swing({ move: 'bat' });
    box.swing({ move: 'punch', hand: 'left', at: v(1, 1, -1) });
    box.swing({ move: 'swipe', hand: 'right' });
    for (let i = 0; i < 40; i++) box.shot({ weapon: ['pistol', 'rifle', 'shotgun', 'vulcan', 'lmg', 'chaingun', 'cannon'][i % 7], from: v(i), to: v(i, 0, -10), hit: null });
    const out = box.take();
    expect(out).toContainEqual({ k: 'swing', m: 'bat' });
    expect(out).toContainEqual({ k: 'swing', m: 'punch', h: 'l', at: [1, 1, -1] });
    expect(out).toContainEqual({ k: 'swing', m: 'swipe', h: 'r' });
    expect(out.length).toBeLessThanOrEqual(outboxRules.fx);
  });

  it('checks swings from others, refusing unknown moves and hands', () => {
    expect(parseFx([{ k: 'swing', m: 'jab', h: 'r' }])).toEqual([{ k: 'swing', m: 'jab', h: 'r' }]);
    expect(parseFx([{ k: 'swing', m: 'bat', at: [1, 2, 3], extra: 1 }])).toEqual([{ k: 'swing', m: 'bat', at: [1, 2, 3] }]);
    expect(parseFx([{ k: 'swing', m: 'kick' }])).toBeNull();
    expect(parseFx([{ k: 'swing', m: 'punch', h: 'x' }])).toBeNull();
    expect(parseFx([{ k: 'swing', m: 'punch', at: [1e9, 0, 0] }])).toBeNull();
  });

  it("sends each new dent in the vehicle you drive, in its own frame, kept over shots", () => {
    const box = new FxOutbox();
    box.dent({ point: [0.5, 0.6, -1.9], normal: [0, 0, 1], depth: 0.06 });
    for (let i = 0; i < 40; i++) box.shot({ weapon: ['pistol', 'rifle', 'shotgun', 'vulcan', 'lmg', 'chaingun', 'cannon'][i % 7], from: v(i), to: v(i, 0, -10), hit: null });
    expect(box.take()).toContainEqual({ k: 'dent', p: [0.5, 0.6, -1.9], n: [0, 0, 1], d: 0.06 });
    expect(parseFx([{ k: 'dent', p: [0, 1, 2], n: [0, 1, 0], d: 0.1 }])).toEqual([{ k: 'dent', p: [0, 1, 2], n: [0, 1, 0], d: 0.1 }]);
    // Off the car, not a direction, or too deep: refused.
    expect(parseFx([{ k: 'dent', p: [0, 40, 0], n: [0, 1, 0], d: 0.1 }])).toBeNull();
    expect(parseFx([{ k: 'dent', p: [0, 1, 0], n: [0, 9, 0], d: 0.1 }])).toBeNull();
    expect(parseFx([{ k: 'dent', p: [0, 1, 0], n: [0, 1, 0], d: 2 }])).toBeNull();
  });

  it('leaves out effects not worth sending', () => {
    const box = new FxOutbox();
    // A bat's swing, Webshot's web and Brooding Benevolent Billionaire's lines are drawn from the pose already.
    for (const weapon of ['bat', 'web', 'wingblade', 'grapple']) box.shot({ weapon, from: v(0), to: v(1), hit: null });
    box.blast({ at: v(0), remote: true });
    expect(box.take()).toEqual([]);
  });

  it('keeps an update with many shots and rockets under 4 KB', () => {
    const box = new FxOutbox();
    for (const weapon of ['vulcan', 'chaingun', 'cannon', 'rockets', 'sidewinder', 'lmg', 'pistol', 'rifle', 'shotgun'])
      for (let i = 0; i < 6; i++) box.shot({ weapon, from: v(1234.567 + i, 89.123, -4567.891), to: v(2345.678, 12.345, -3456.789), hit: 'vehicle' });
    for (let i = 0; i < 12; i++) box.blast({ at: v(1000 + i, 20, -2000), shell: true });
    const rockets = Array.from({ length: 30 }, (_, i) => ({ position: v(1000.123 + i, 200.456, -3000.789), velocity: v(-123.456, -12.345, 234.567) }));
    const escorts = Array.from({ length: 6 }, (_, i) => ({ ...ride, vid: `police-chase-${i}`, model: 'police', siren: true, x: 1000 + i }));
    const m = fitPose(ride, box.take(), rockets, escorts);
    expect(JSON.stringify({ t: 'pose', ...m }).length).toBeLessThan(outboxRules.maxBytes);
    expect(m.es!.length).toBe(outboxRules.escorts);
    expect(m.rk!.length).toBeLessThanOrEqual(outboxRules.rockets);
    expect(m.fx!.length).toBeGreaterThan(0);
    // A guided missile is marked, so others see its smoke; a plain rocket isn't.
    const [missile, rocket] = fitPose(ride, [], [{ ...rockets[0], missile: true }, rockets[1]], []).rk!;
    expect(missile).toHaveLength(7);
    expect(missile[6]).toBe(1);
    expect(rocket).toHaveLength(6);
    // With the most hits a pose carries too, those stay whole: shots and rockets give way first.
    const hits = Array.from({ length: outboxRules.hits }, (_, i) => ({ to: `p${i}`, on: 'cruiser' as const, vid: `police-chase-${i}`, n: 123.45, push: [-12.34, 23.45] as [number, number] }));
    const box2 = new FxOutbox();
    for (let i = 0; i < 6; i++) box2.shot({ weapon: 'vulcan', from: v(1234.567 + i, 89.123, -4567.891), to: v(2345.678, 12.345, -3456.789), hit: 'vehicle' });
    const busy = fitPose(ride, box2.take(), rockets, escorts, undefined, hits);
    expect(JSON.stringify({ t: 'pose', ...busy }).length).toBeLessThan(outboxRules.maxBytes);
    expect(busy.ht).toEqual(hits);
  });

  it('sends nothing extra when nothing happened', () => {
    const m = fitPose(ride, [], [], []);
    expect(m).toEqual({ p: ride });
  });
});
