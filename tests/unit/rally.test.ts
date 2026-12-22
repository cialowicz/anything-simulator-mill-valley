// The rally stages near Lagunitas Ridge and their pace notes (specs/85-rally-stages.md).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildStage, resample } from '../../src/gameplay/activity-map';
import { driveAs } from '../../src/gameplay/driving-model';
import { calls, paceNotes, stageCars, stagePlan, StageProgress, type PaceNote } from '../../src/gameplay/rally';
import { specs, type CarSpec } from '../../src/gameplay/vehicles';
import { Car } from '../../src/physics/car';
import { parseMap, type Point } from '../../src/world/map';
import { readTerrain } from './map-files';

const terrain = readTerrain();
const world = parseMap(JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')), terrain.slice().buffer as ArrayBuffer);
const stages = stagePlan.map((p) => buildStage(world, p)!);
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

describe('the stages', () => {
  it('follow their roads, end to end, on the surfaces they say', () => {
    expect(stages.map((s) => [s.name, Math.round(s.length / 100) / 10])).toEqual([
      ['Alpine Dam Hairpins', 4],
      ['Rock Spring Drop', 4],
      ['Ridgecrest to Laurel Dell', 5.8],
    ]);
    const dirt = stages.map((s) => {
      const p = resample(s.points, 10).map((q) => world.ground(q.x, q.z, 1e4).surface);
      expect(p.filter((r) => r === 'dirt' || r === 'pavement').length / p.length, s.name).toBe(1);
      return p.filter((r) => r === 'dirt').length / p.length;
    });
    expect(dirt[0]).toBe(0);
    expect(dirt[1]).toBeGreaterThan(0.95);
    expect(dirt[2]).toBeGreaterThan(0.4);
    expect(dirt[2]).toBeLessThan(0.75);
  });

  it('keep the car level from side to side, where the road runs along a steep hillside too', () => {
    for (const s of stages) {
      const p = resample(s.points, 1), tilts: number[] = [];
      const y = (x: number, z: number) => world.ground(x, z, 1e4).y;
      for (let i = 3; i < p.length - 3; i++) {
        const dx = p[i + 2].x - p[i - 2].x, dz = p[i + 2].z - p[i - 2].z, l = Math.hypot(dx, dz);
        const nx = (-dz / l) * 0.8, nz = (dx / l) * 0.8;
        tilts.push(Math.abs(Math.atan2(y(p[i].x + nx, p[i].z + nz) - y(p[i].x - nx, p[i].z - nz), 1.6)) * (180 / Math.PI));
      }
      tilts.sort((a, b) => a - b);
      // Up to 20° before, and over 16° for 40 m of the Alpine Dam Hairpins.
      expect(tilts[Math.floor(tilts.length * 0.99)], s.name).toBeLessThan(3);
      expect(tilts[tilts.length - 1], s.name).toBeLessThan(8);
    }
  });

  it('have nothing standing in them, and gates about 400 m apart to the end', () => {
    for (const s of stages) {
      for (const p of resample(s.points, 5)) {
        const { y } = world.ground(p.x, p.z, 1e4);
        expect(world.solid(p.x, p.z, 1.1, y + 0.3, y + 1.6), `${s.name} at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`).toBeFalsy();
      }
      const apart = s.length / s.gates.length;
      expect(apart).toBeGreaterThan(300);
      expect(apart).toBeLessThanOrEqual(400);
      expect(dist(s.gates.at(-1)!, s.points.at(-1)!)).toBeLessThan(1);
    }
  });

  it.each(stageCars)('are driven in the %s waiting there within the silver time, by a careful driver', (id) => {
    for (const s of stages) {
      const time = drive(s.points, specs[id] as CarSpec, s.silver);
      expect(time, s.name).toBeLessThan(s.silver);
      expect(time, s.name).toBeGreaterThan(s.reference);
      expect(s.gold).toBeLessThan(s.silver);
      expect(s.silver).toBeLessThan(s.bronze);
    }
  }, 60_000);
});

/** Seconds to drive `route` with room to spare in the bends, or Infinity if it isn't done by `limit`. */
function drive(route: Point[], spec: CarSpec, limit: number) {
  const p = resample(route, 5), car = new Car(spec);
  driveAs(car, 'default');
  car.driven = car.controls.player = true;
  car.place(world, p[0].x, p[0].z, Math.atan2(p[0].x - p[2].x, p[0].z - p[2].z));
  car.body.wake();
  const speeds = p.map((q, i) => {
    const a = p[Math.max(0, i - 3)], c = p[Math.min(p.length - 1, i + 3)];
    const cross = Math.abs((q.x - a.x) * (c.z - a.z) - (q.z - a.z) * (c.x - a.x));
    return cross < 1e-6 ? 45 : Math.min(45, Math.sqrt((6 * dist(a, q) * dist(q, c) * dist(c, a)) / (2 * cross)));
  });
  for (let i = p.length - 2; i >= 0; i--) speeds[i] = Math.min(speeds[i], Math.sqrt(speeds[i + 1] ** 2 + 50));
  let i = 0;
  for (let t = 0; t < limit; t += 1 / 120) {
    const { position: at, forward: f, right: r } = car.body;
    while (i < p.length - 2 && dist(p[i + 1], at) < dist(p[i], at)) i++;
    if (i >= p.length - 2) return t;
    expect(dist(p[i], at)).toBeLessThan(8);
    const aim = p[Math.min(p.length - 1, i + 1 + Math.round(car.speed * 0.09))], dx = aim.x - at.x, dz = aim.z - at.z;
    const steer = Math.max(-1, Math.min(1, 3 * Math.atan2(dx * r.x + dz * r.z, dx * f.x + dz * f.z))), want = speeds[i + 1];
    car.controls = { ...car.controls, steer, throttle: car.speed < want ? 1 : 0, brake: car.speed > want + 1 ? 0.8 : 0, handbrake: false };
    car.step(1 / 120, world);
  }
  return Infinity;
}

describe('pace notes', () => {
  /** Straights and bends end to end: [length] or [radius, degrees] (right is positive). */
  const road = (...parts: ([number] | [number, number])[]) => {
    let x = 0, z = 0, yaw = 0;
    const out = [{ x, z, unpaved: false }];
    for (const [a, turn] of parts) {
      const length = turn === undefined ? a : Math.abs((turn * Math.PI) / 180) * a;
      for (let s = 0; s < length; s += 1) {
        if (turn !== undefined) yaw += Math.sign(turn) / a;
        x += Math.sin(yaw);
        z -= Math.cos(yaw);
        out.push({ x, z, unpaved: false });
      }
    }
    return out;
  };

  it('call each bend’s side and how tight it is', () => {
    const notes = paceNotes(road([200], [50, 60], [100], [120, -40], [100], [20, 60], [80], [18, -170], [100]));
    expect(notes.map((n) => n.say)).toEqual(['Right 4', 'Left 6', 'Right 2', 'Hairpin left']);
    expect(notes[0].at).toBeGreaterThan(185);
    expect(notes[0].at).toBeLessThan(215);
    expect(notes.map((n) => n.slow)).toEqual([false, false, true, true]);
    expect(notes.map((n) => n.side)).toEqual([1, -1, 1, -1]);
  });

  it('leave out a kink, and call a chicane as two', () => {
    expect(paceNotes(road([200], [60, 8], [200]))).toEqual([]);
    expect(paceNotes(road([100], [35, 50], [35, -50], [100])).map((n) => n.say)).toEqual(['Right 3', 'Left 3']);
  });

  it('call a change of surface', () => {
    const p = road([400]).map((q, i) => ({ ...q, unpaved: i > 250 }));
    expect(paceNotes(p).map((n) => [n.say, Math.round(n.at / 10)])).toEqual([['Onto dirt', 25]]);
    expect(paceNotes([...p].reverse()).map((n) => n.say)).toEqual(['Onto tarmac']);
  });

  it('come in time, nearest first, until the bend’s behind you', () => {
    const notes: PaceNote[] = [
      { at: 100, end: 130, say: 'Left 3', side: -1, slow: true },
      { at: 180, end: 200, say: 'Right 5', side: 1, slow: false },
      { at: 600, end: 640, say: 'Left 2', side: -1, slow: true },
    ];
    const say = (at: number, speed: number) => calls(notes, at, speed).map((c) => [c.note.say, Math.round(c.left)]);
    expect(say(20, 10)).toEqual([]);
    expect(say(20, 25)).toEqual([['Left 3', 80], ['Right 5', 160]]);
    expect(say(45, 5)).toEqual([['Left 3', 55], ['Right 5', 135]]);
    expect(say(110, 20)).toEqual([['Left 3', 0], ['Right 5', 70]]);
    expect(say(135, 20)).toEqual([['Right 5', 45]]);
    expect(say(210, 20)).toEqual([]);
    expect(say(500, 30)).toEqual([['Left 2', 100]]);
  });

  it('know how far along you are, on a road that doubles back and off it', () => {
    const p = road([200], [12, 180], [200]), end = p.length - 1;
    const there = new StageProgress(p);
    for (let i = 0; i <= end; i += 5) expect(there.at(p[i].x + 1.5, p[i].z)).toBeCloseTo(i, -1);
    const back = new StageProgress(p);
    expect(back.at(p[100].x, p[100].z)).toBeCloseTo(100, 0);
    // Beside the return leg, 24 m over: still on the way up.
    expect(back.at(p[100].x + 8, p[100].z)).toBeCloseTo(100, 0);
    expect(back.at(p[100].x - 60, p[100].z)).toBeCloseTo(100, 0);
    // Past the next checkpoint, however you got there.
    expect(back.at(p[end - 20].x, p[end - 20].z, end - 60)).toBeCloseTo(end - 20, 0);
  });

  it('cover the real stages: the dam road’s hairpins, and dirt off the ridge', () => {
    const [alpine, spring, dell] = stages.map((s) => s.notes!);
    expect(alpine.filter((n) => n.say.startsWith('Hairpin')).length).toBeGreaterThan(3);
    expect(spring.length).toBeGreaterThan(15);
    expect(dell.filter((n) => n.side === 0).map((n) => n.say)).toEqual(['Onto dirt']);
    for (const notes of [alpine, spring, dell]) for (let i = 1; i < notes.length; i++) expect(notes[i].at).toBeGreaterThanOrEqual(notes[i - 1].at);
  });
});
