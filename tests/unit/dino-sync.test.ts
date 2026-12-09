// Dinosaurs on the object model (docs/object-model-design.md): the same pose, calls and
// footfalls on every device, and the same bites seen by everyone.
import { describe, expect, it } from 'vitest';
import { TownFeed, emptySnapshot } from '../../src/net/town-net';
import { dinoKind } from '../../src/net/town-kinds';
import { dinoPose, dinoPoseInputs, dinoModel, gaitAdvance, gaitStride } from '../../src/gameplay/dino-motion';
import { dinoSounds } from '../../src/gameplay/dino-voice';
import type { Dinosaurs, Dino } from '../../src/gameplay/dinosaurs';

/** The server's T. rex over 12 s, stepped 30 times a second: it stalks, then charges, keeping its walked distance and time in its state. */
function serverRex() {
  const out: { t: number; net: Record<string, unknown> }[] = [];
  const stride = dinoModel('rex').stride;
  let distance = 1.3,
    since = 0,
    state = 'stalk';
  for (let k = 0; k <= 12 * 30; k++) {
    const t = k / 30;
    if (t >= 5 && state === 'stalk') {
      state = 'charge';
      since = 0;
    }
    const speed = state === 'stalk' ? 2 : 9;
    if (k % 3 === 0)
      out.push({ t, net: { i: 7, sp: 'rex', st: state, p: 0, t: 30, x: 10 + distance, y: 0, z: 0, h: 0, v: speed, w: Math.round(distance * 100) / 100, sn: Math.round(since * 100) / 100, sm: 0.8 } });
    distance = (distance + gaitAdvance(dinoModel('rex'), speed, speed / 30)) % (8 * stride);
    since += 1 / 30;
  }
  return out;
}

/** A device taking in those snapshots and drawing at its own frames: what it hears, and its pose inputs at whole seconds. */
function device(dt: number | (() => number), start = 0) {
  const feed = new TownFeed();
  const system = { dinos: [] as Dino[], reset() {} } as unknown as Dinosaurs;
  const kind = dinoKind(system);
  const snaps = serverRex();
  const heard: { what: string; t: number }[] = [];
  const poses = new Map<number, ReturnType<typeof dinoPoseInputs>>();
  let prev: Pick<Dino, 'state' | 'since' | 'distance'> | null = null;
  let next = 0;
  for (let t = start; t < 11.5; ) {
    t = Math.min(11.5, Math.floor(t + 1e-9) + 1, t + (typeof dt === 'number' ? dt : dt()));
    // Snapshots arrive as the server sends them; the town is drawn 0.15 s behind.
    while (next < snaps.length && snaps[next].t <= t) {
      const s = { ...emptySnapshot(), dinos: [snaps[next].net] };
      feed.add(snaps[next].t, s);
      next++;
    }
    const town = feed.at(t);
    if (!town) continue;
    kind.mirror((town.dinos ?? []) as never, { dt: 0, time: t, clock: 0, boom: () => {} });
    const d = system.dinos[0];
    if (!d) continue;
    for (const { what } of dinoSounds(prev, d)) heard.push({ what, t });
    prev = { state: d.state, since: d.since, distance: d.distance };
    if (Math.abs(t - Math.round(t)) < 1e-9) poses.set(Math.round(t), dinoPoseInputs(d, t));
  }
  return { heard, poses, d: system.dinos[0] };
}

let seed = 3;
const uneven = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return 0.01 + (seed / 2147483648) * 0.05;
};

describe('dinosaurs on every device', () => {
  it('get their stamina, walked distance and time in their state from the server', () => {
    const { d } = device(1 / 60);
    expect(d.stamina).toBe(0.8);
    expect(d.since).toBeGreaterThan(5);
    expect(d.distance).toBeGreaterThan(0);
  });

  it('take the same pose on two devices drawing at different rates, one starting late', () => {
    const a = device(1 / 60);
    const b = device(uneven);
    const late = device(1 / 30, 7);
    const model = dinoModel('rex');
    // The same, but for rounding in each device's own sum of its frames.
    const same = (x: unknown, y: unknown, at: string) => {
      if (typeof x === 'number' && typeof y === 'number') expect(x, at).toBeCloseTo(y, 6);
      else if (x && typeof x === 'object') for (const k of Object.keys(x)) same((x as Record<string, unknown>)[k], (y as Record<string, unknown>)[k], `${at}.${k}`);
      else expect(x, at).toEqual(y);
    };
    for (const t of [3, 6, 9, 11]) {
      same(b.poses.get(t), a.poses.get(t), `at ${t} s`);
      same(dinoPose(model, b.poses.get(t)!), dinoPose(model, a.poses.get(t)!), `pose at ${t} s`);
    }
    for (const t of [9, 11]) same(late.poses.get(t), a.poses.get(t), `late, at ${t} s`);
  });

  it('roar and step at the same moments on two devices, within a frame', () => {
    const a = device(1 / 60).heard;
    const b = device(uneven).heard;
    expect(a.filter((s) => s.what === 'call')).toHaveLength(1);
    expect(a.filter((s) => s.what === 'step').length).toBeGreaterThan(10);
    expect(b.map((s) => s.what)).toEqual(a.map((s) => s.what));
    a.forEach((s, k) => expect(Math.abs(s.t - b[k].t)).toBeLessThan(0.07));
  });

  it('step as a T. rex\'s feet plant: two to a stride, walking then running', () => {
    const steps = device(1 / 60).heard.filter((s) => s.what === 'step').length;
    // About 11 s at 2 then 9 m/s, less the first 0.15 s drawn behind.
    const model = dinoModel('rex');
    const expected = (2 * 4.85 * 2) / gaitStride(model, 2) + (2 * 6.5 * 9) / gaitStride(model, 9);
    expect(steps).toBeGreaterThan(expected - 3);
    expect(steps).toBeLessThan(expected + 3);
  });
});
