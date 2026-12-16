import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { parseMap, type MapJson, type MillValley } from '../../src/world/map';
import { millValleyLayout, type Layout } from '../../src/gameplay/fleet';
import { specs, type PlaneSpec } from '../../src/gameplay/vehicles';
import { ChallengeRun, challengeRules, flightCourses, loadChallenges, medalFor, scoreParts, type Course } from '../../src/gameplay/challenges';
import { type Lookout } from '../../src/world/lookout';
import { MovingAir } from '../../src/gameplay/air';
import { Plane, mouseAim } from '../../src/physics/plane';
import { Gyro } from '../../src/physics/gyro';
import { jetpackRules, jetpackStep, newPack } from '../../src/gameplay/jetpack';
import { clamp } from '../../src/physics/math';
import { ObstacleGrid, lookoutProps } from '../../src/world/solids';
import { V3 } from '../../src/physics/math';
import { readTerrain } from './map-files';

// Flight challenges (specs/43-flight-challenges.md).

/** A made-up course on flat ground for the scoring rules. */
function course(over: Partial<Course> = {}): Course {
  return {
    id: 'lookoutGlide',
    name: 'Test',
    craft: 'glider',
    level: 1,
    briefing: '',
    start: { x: 0, z: 0, yaw: 0 },
    rings: [0, 1, 2, 3].map((i) => ({ x: 0, y: 100, z: -100 - 100 * i, dx: 0, dz: -1, radius: challengeRules.ring })),
    balloons: [],
    air: { thermals: [] },
    target: { x: 0, y: 0, z: -800, radius: challengeRules.target },
    parts: { rings: 40, balloons: 0, climb: 0, time: 20, landing: 40 },
    par: 60,
    ...over,
  };
}

/** Drives a run with straight-line moves, one step per call. */
function mover(run: ChallengeRun, start: { x: number; y: number; z: number }) {
  let at = { ...start };
  return (to: { x: number; y: number; z: number }, state: { onGround?: boolean; speed?: number; crashed?: boolean; sink?: number; dt?: number } = {}) => {
    run.step(state.dt ?? 1, { from: at, to, onGround: state.onGround ?? false, speed: state.speed ?? 14, crashed: state.crashed ?? false, sink: state.sink ?? 1 });
    at = { ...to };
  };
}

describe('scoring', () => {
  it('counts rings flown in order, and loses the ones skipped', () => {
    const run = new ChallengeRun(course());
    const move = mover(run, { x: 0, y: 100, z: -50 });
    move({ x: 0, y: 100, z: -150 });
    expect(run.ringsFlown).toBe(1);
    // Around ring 2, then through ring 3: ring 2 is lost.
    move({ x: 30, y: 100, z: -250 });
    move({ x: 0, y: 100, z: -280 });
    move({ x: 0, y: 100, z: -350 });
    expect(run.ringsFlown).toBe(2);
    expect(run.next).toBe(3);
    // A ring passed outside its radius doesn't count.
    move({ x: 0, y: 100 + challengeRules.ring + 1, z: -360 });
    move({ x: 0, y: 100 + challengeRules.ring + 1, z: -450 });
    expect(run.ringsFlown).toBe(2);
  });

  it("pops balloons within 5 m, about the glider's half-span, in any order", () => {
    expect(challengeRules.balloon).toBe(5);
    const run = new ChallengeRun(course({ balloons: [{ x: 0, y: 100, z: -60 }, { x: 0, y: 100, z: -40 }, { x: 50, y: 100, z: -50 }] }));
    const move = mover(run, { x: 4.5, y: 100, z: -30 });
    move({ x: 4.5, y: 100, z: -70 });
    expect(run.popped.size).toBe(2);
    move({ x: 44, y: 100, z: -50 });
    expect(run.popped.size).toBe(2);
  });

  it('gives full time points at par, none at twice par', () => {
    const c = course();
    const parts = (time: number) => scoreParts(c, { rings: 4, balloons: 0, climbed: false, time, landing: { distance: 0, sink: 1 } }).time;
    expect(parts(30)).toBe(20);
    expect(parts(60)).toBe(20);
    expect(parts(90)).toBe(10);
    expect(parts(120)).toBe(0);
    expect(parts(500)).toBe(0);
  });

  it('gives landing points from full at the center to none at 25 m, and 70% for a firm touchdown', () => {
    const c = course();
    const landing = (distance: number, sink: number) => scoreParts(c, { rings: 4, balloons: 0, climbed: false, time: 60, landing: { distance, sink } }).landing;
    expect(landing(0, 1)).toBe(40);
    expect(landing(12.5, 1)).toBe(20);
    expect(landing(25, 1)).toBe(0);
    expect(landing(40, 1)).toBe(0);
    expect(landing(0, 2.5)).toBe(28);
  });

  it("measures the landing against each target's own radius: the gyrocopter's 15 m", () => {
    const c = course({ target: { x: 0, y: 0, z: -800, radius: 15 } });
    const landing = (distance: number) => scoreParts(c, { rings: 4, balloons: 0, climbed: false, time: 60, landing: { distance, sink: 1 } }).landing;
    expect(landing(7.5)).toBe(20);
    expect(landing(15)).toBe(0);
    // Off the target, the time doesn't count either.
    const run = new ChallengeRun(course({ rings: [], target: { x: 0, y: 0, z: -800, radius: 15 } }));
    const move = mover(run, { x: 0, y: 20, z: -700 });
    move({ x: 0, y: 5, z: -770 }, { dt: 3 });
    move({ x: 0, y: 0, z: -780 }, { onGround: true, sink: 1, speed: 0.2 });
    expect(run.ended!.reason).toBe('landed');
    expect(run.ended!.parts).toMatchObject({ landing: 0, time: 0 });
  });

  it('rounds the total, and gives medals from 50, 70 and 90', () => {
    expect(scoreParts(course(), { rings: 4, balloons: 0, climbed: false, time: 60, landing: { distance: 0, sink: 1 } }).total).toBe(100);
    expect(scoreParts(course(), { rings: 3, balloons: 0, climbed: false, time: 60, landing: { distance: 1, sink: 1 } }).total).toBe(Math.round(30 + 20 + 40 * (1 - 1 / 25)));
    expect(medalFor(49)).toBeNull();
    expect(medalFor(50)).toBe('bronze');
    expect(medalFor(70)).toBe('silver');
    expect(medalFor(89)).toBe('silver');
    expect(medalFor(90)).toBe('gold');
  });

  it('ends with the landing: first touchdown point and sink, scored once stopped', () => {
    const run = new ChallengeRun(course({ rings: [] }));
    const move = mover(run, { x: 0, y: 20, z: -700 });
    move({ x: 0, y: 5, z: -790 }, { dt: 3 });
    move({ x: 0, y: 0, z: -805 }, { onGround: true, sink: 1, speed: 8 });
    expect(run.ended).toBeNull();
    move({ x: 0, y: 0, z: -810 }, { onGround: true, sink: 0, speed: 2 });
    move({ x: 0, y: 0, z: -811 }, { onGround: true, sink: 0, speed: 0.2 });
    expect(run.ended).not.toBeNull();
    expect(run.ended!.parts.landing).toBe(Math.round(40 * (1 - 5 / 25) * 10) / 10);
    expect(run.ended!.reason).toBe('landed');
  });

  it("ignores the ground before it's first airborne: the launch", () => {
    const run = new ChallengeRun(course({ rings: [] }));
    const move = mover(run, { x: 0, y: 0, z: 0 });
    move({ x: 0, y: 0, z: -1 }, { onGround: true, speed: 0.1 });
    move({ x: 0, y: 0, z: -2 }, { onGround: true, speed: 0.1 });
    expect(run.ended).toBeNull();
  });

  it('keeps ring, balloon and climb points after a crash, but no time or landing points', () => {
    const run = new ChallengeRun(course());
    const move = mover(run, { x: 0, y: 100, z: -50 });
    move({ x: 0, y: 100, z: -150 });
    move({ x: 0, y: 100, z: -250 });
    move({ x: 0, y: 0, z: -260 }, { crashed: true });
    expect(run.ended!.reason).toBe('crashed');
    expect(run.ended!.parts).toMatchObject({ rings: 20, time: 0, landing: 0 });
    expect(run.ended!.total).toBe(20);
    expect(run.ended!.medal).toBeNull();
  });

  it('ends a climb challenge at its height, timed to then', () => {
    const c = course({ rings: [], target: undefined, climb: 500, parts: { rings: 0, balloons: 15, climb: 40, time: 45, landing: 0 }, balloons: [{ x: 0, y: 300, z: 0 }], par: 100 });
    const run = new ChallengeRun(c);
    const move = mover(run, { x: 0, y: 290, z: 0 });
    move({ x: 0, y: 310, z: 0 }, { dt: 50 });
    move({ x: 0, y: 499, z: 0 }, { dt: 10 });
    expect(run.ended).toBeNull();
    move({ x: 0, y: 501, z: 0 }, { dt: 10 });
    expect(run.ended!.reason).toBe('climbed');
    expect(run.ended!.parts).toMatchObject({ climb: 40, balloons: 15, time: 45 });
    expect(run.ended!.total).toBe(100);
  });

  it('runs out of time at twice par plus 60 s', () => {
    const run = new ChallengeRun(course());
    const move = mover(run, { x: 500, y: 100, z: 0 });
    for (let t = 0; t < 2 * 60 + 59; t++) move({ x: 500, y: 100, z: 0 });
    expect(run.ended).toBeNull();
    move({ x: 500, y: 100, z: 0 }, { dt: 2 });
    expect(run.ended!.reason).toBe('time');
  });
});

describe('saving', () => {
  const ids = ['lookoutGlide', 'thermalClimb', 'coastRun'];
  it('loads best scores back, dropping unknown challenges, bad scores and medals that do not match', () => {
    const saved = loadChallenges(
      {
        lookoutGlide: { best: 93, medal: 'gold' },
        thermalClimb: { best: 71.5, medal: 'silver' },
        coastRun: { best: 55, medal: 'gold' },
        atlantis: { best: 80, medal: 'silver' },
      },
      ids,
    );
    expect(saved).toEqual({ lookoutGlide: { best: 93, medal: 'gold' } });
    expect(loadChallenges('nonsense', ids)).toEqual({});
    expect(loadChallenges({ coastRun: { best: 40, medal: null } }, ids)).toEqual({ coastRun: { best: 40, medal: null } });
    expect(loadChallenges({ coastRun: { best: 140, medal: 'gold' } }, ids)).toEqual({});
  });
});

describe('on the real map', () => {
  let world: MillValley;
  let layout: Layout;
  let lookout: Lookout;
  let courses: Course[];
  const project = (lat: number, lon: number) => ({
    x: (lon + 122.54801) * (Math.PI / 180) * 6378137 * Math.cos(37.90649 * (Math.PI / 180)),
    z: -(lat - 37.90649) * (Math.PI / 180) * 6378137,
  });

  beforeAll(() => {
    const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
    const bin = readTerrain();
    world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
    layout = millValleyLayout(world);
    lookout = world.lookout!;
    courses = flightCourses(world, lookout);
  });

  it('puts Gardner Lookout on the East Peak, as a fast-travel place clear to stand on', () => {
    const peak = world.pois.find((p) => p.kind === 'peak' && p.name === 'Mount Tamalpais East Peak')!;
    expect(Math.hypot(lookout.cabin.x - peak.x, lookout.cabin.z - peak.z)).toBeLessThan(25);
    const place = layout.places.find((p) => p.name === 'Mt. Tam Peak')!.place;
    expect(Math.hypot(place.x - peak.x, place.z - peak.z)).toBeLessThan(25);
    const y = world.ground(place.x, place.z, 1e4).y;
    expect(y).toBeGreaterThan(700);
    expect(world.solid(place.x, place.z, 0.4, y + 0.2, y + 1.8)).toBeNull();
    // The cabin is solid, and you arrive clear of it.
    const solid = ObstacleGrid.ofProps(lookoutProps(lookout, (x, z) => world.terrain.heightAt(x, z)));
    expect(solid.near(lookout.cabin.x, lookout.cabin.z, 0.5).some((o) => o.radius > 2)).toBe(true);
    expect(solid.near(place.x, place.z, 0.5)).toEqual([]);
  });

  it('parks the hang glider at the top of the east launch, nose downhill', () => {
    const glider = layout.vehicles.find((v) => v.model === 'glider')!;
    expect(glider).toBeTruthy();
    const place = layout.places.find((p) => p.name === 'Mt. Tam Peak')!.place;
    expect(Math.hypot(glider.x - place.x, glider.z - place.z)).toBeLessThan(40);
    expect(Math.hypot(glider.x - lookout.east.x, glider.z - lookout.east.z)).toBeLessThan(3);
    const ahead = (d: number) => world.ground(glider.x - Math.sin(glider.yaw) * d, glider.z - Math.cos(glider.yaw) * d, 1e4).y;
    expect(ahead(0) - ahead(40)).toBeGreaterThan(8);
  });

  it.each(['east', 'west'] as const)('clears the %s launch: it falls away, with no trees along it', (side) => {
    const l = lookout[side];
    const fx = -Math.sin(l.yaw),
      fz = -Math.cos(l.yaw);
    const at = (d: number) => world.ground(l.x + fx * d, l.z + fz * d, 1e4).y;
    expect(at(0) - at(60)).toBeGreaterThan(15);
    for (let d = 0; d <= 150; d += 10) expect(at(d + 10), `${d} m`).toBeLessThan(at(d) + 0.5);
    const trees = world.trees!;
    for (let i = 0; i < trees.count; i++) {
      const dx = trees.x[i] - l.x,
        dz = trees.z[i] - l.z;
      const along = dx * fx + dz * fz;
      if (along < -10 || along > 150) continue;
      if (Math.abs(dx * fz - dz * fx) <= 30) expect.fail(`tree ${i} at ${along.toFixed(0)} m`);
    }
  });

  it("clears a launch at Mayor's Lookout, with a hang glider at its top, nose downhill", () => {
    const view = world.pois.find((p) => p.kind === 'viewpoint' && p.name === "Mayor's Lookout")!;
    const l = world.mayorsLaunch!;
    expect(l).toBeTruthy();
    expect(Math.hypot(l.x - view.x, l.z - view.z)).toBeLessThan(20);
    const fx = -Math.sin(l.yaw),
      fz = -Math.cos(l.yaw);
    const at = (d: number) => world.ground(l.x + fx * d, l.z + fz * d, 1e4).y;
    expect(at(0) - at(60)).toBeGreaterThan(15);
    for (let d = 0; d < 150; d += 10) expect(at(d + 10), `${d} m`).toBeLessThan(at(d) + 0.5);
    const trees = world.trees!;
    for (let i = 0; i < trees.count; i++) {
      const dx = trees.x[i] - l.x,
        dz = trees.z[i] - l.z;
      const along = dx * fx + dz * fz;
      if (along < -10 || along > 150) continue;
      if (Math.abs(dx * fz - dz * fx) <= 30) expect.fail(`tree ${i} at ${along.toFixed(0)} m`);
    }
    const glider = layout.vehicles.find((v) => v.id === 'mayor-glider')!;
    expect(glider.model).toBe('glider');
    expect(Math.hypot(glider.x - l.x, glider.z - l.z)).toBeLessThan(3);
    expect(Math.abs(Math.atan2(Math.sin(glider.yaw - l.yaw), Math.cos(glider.yaw - l.yaw)))).toBeLessThan(0.01);
  });

  it("builds the glider's and the gyrocopter's challenges, each numbered by level", () => {
    expect(courses.map((c) => [c.id, c.level, c.craft])).toEqual([
      ['lookoutGlide', 1, 'glider'],
      ['thermalClimb', 2, 'glider'],
      ['coastRun', 3, 'glider'],
      ['bayCircuit', 1, 'gyro'],
      ['marshSweep', 2, 'gyro'],
      ['fortBakerRun', 3, 'gyro'],
      ['runwayRings', 1, 'jetpack'],
      ['bayBalloons', 2, 'jetpack'],
      ['ridgeHop', 3, 'jetpack'],
    ]);
    for (const c of courses) if (c.target) expect(c.target.radius, c.id).toBe({ glider: 25, gyro: 15, jetpack: 10, speedboat: 25 }[c.craft]);
    for (const c of courses) {
      const p = c.parts;
      expect(p.rings + p.balloons + p.climb + p.time + p.landing, c.id).toBe(100);
    }
    const coast = courses[2];
    expect(Math.hypot(coast.target!.x - project(37.8935, -122.6435).x, coast.target!.z - project(37.8935, -122.6435).z)).toBeLessThan(1500);
  });

  it('stands every ring and balloon in open air, and lays each target on open, level ground', () => {
    for (const c of courses) {
      for (const [i, r] of c.rings.entries()) {
        let low = Infinity;
        for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
          const x = r.x + Math.cos(a) * r.dz * r.radius,
            z = r.z - Math.cos(a) * r.dx * r.radius;
          low = Math.min(low, r.y + Math.sin(a) * r.radius - world.ground(x, z, 1e4).y);
        }
        expect(low, `${c.id} ring ${i}`).toBeGreaterThan(15);
      }
      for (const [i, b] of c.balloons.entries()) expect(b.y - world.ground(b.x, b.z, 1e4).y, `${c.id} balloon ${i}`).toBeGreaterThan(15);
      if (!c.target) continue;
      const t = c.target;
      const R = t.radius;
      let lo = Infinity,
        hi = -Infinity;
      for (let dx = -R; dx <= R; dx += 5)
        for (let dz = -R; dz <= R; dz += 5) {
          if (dx * dx + dz * dz > R * R) continue;
          const y = world.ground(t.x + dx, t.z + dz, 1e4).y;
          lo = Math.min(lo, y);
          hi = Math.max(hi, y);
        }
      expect(hi - lo, c.id).toBeLessThanOrEqual(1.5);
      expect(lo, c.id).toBeGreaterThan(world.waterLevel + 0.5);
      expect(world.buildingNear(t.x, t.z, R), c.id).toBeFalsy();
      const trees = world.trees!;
      let nearest = Infinity;
      for (let i = 0; i < trees.count; i++) if (trees.h[i] > 2) nearest = Math.min(nearest, Math.hypot(trees.x[i] - t.x, trees.z[i] - t.z));
      expect(nearest, c.id).toBeGreaterThan(R);
    }
  });

  it("paints the gyrocopter's runway targets on Richardson Bay Airfield's runway, a third of the way up it", () => {
    const field = world.airfields[0];
    const [a, b] = field.centerline;
    const third = { x: a.x + (b.x - a.x) / 3, z: a.z + (b.z - a.z) / 3 };
    for (const id of ['bayCircuit', 'marshSweep']) {
      const t = courses.find((c) => c.id === id)!.target!;
      expect(Math.hypot(t.x - third.x, t.z - third.z), id).toBeLessThan(5);
      for (let k = 0; k < 8; k++) expect(world.onRunway(t.x + Math.cos((k * Math.PI) / 4) * 12, t.z + Math.sin((k * Math.PI) / 4) * 12), id).toBe(true);
    }
    // The jet pack's runway pad is in the same place.
    for (const id of ['runwayRings', 'bayBalloons']) {
      const t = courses.find((c) => c.id === id)!.target!;
      expect(Math.hypot(t.x - third.x, t.z - third.z), id).toBeLessThan(5);
      expect(world.onRunway(t.x, t.z), id).toBe(true);
    }
    // The Ridge Hop's pad, up on the Tiburon ridge.
    const ridge = courses.find((c) => c.id === 'ridgeHop')!.target!;
    expect(ridge.y).toBeGreaterThan(120);
    // Fort Baker's parade ground, inside the Golden Gate.
    const fort = courses.find((c) => c.id === 'fortBakerRun')!.target!;
    expect(Math.hypot(fort.x - project(37.834, -122.477).x, fort.z - project(37.834, -122.477).z)).toBeLessThan(150);
  });

  it("starts the gyrocopter's runway challenges at the runway's south-east end, facing up it", () => {
    const [a, b] = world.airfields[0].centerline;
    const up = Math.atan2(-(b.x - a.x), -(b.z - a.z));
    for (const c of courses.filter((c) => c.craft !== 'glider' && c.start.y === undefined)) {
      expect(world.onRunway(c.start.x, c.start.z), c.id).toBe(true);
      expect(Math.hypot(c.start.x - a.x, c.start.z - a.z), c.id).toBeLessThan(80);
      expect(Math.abs(Math.atan2(Math.sin(c.start.yaw - up), Math.cos(c.start.yaw - up))), c.id).toBeLessThan(0.01);
    }
  });

  it('keeps the straight line between one gyrocopter ring and the next clear of the ground', () => {
    for (const c of courses.filter((c) => c.craft === 'gyro'))
      for (let i = 1; i < c.rings.length; i++) {
        const r0 = c.rings[i - 1],
          r1 = c.rings[i];
        let low = Infinity;
        for (let u = 0; u <= 1; u += 0.02) {
          const x = r0.x + (r1.x - r0.x) * u,
            y = r0.y + (r1.y - r0.y) * u,
            z = r0.z + (r1.z - r0.z) * u;
          low = Math.min(low, y - world.ground(x, z, 1e4).y);
        }
        expect(low, `${c.id} ring ${i - 1} to ${i}`).toBeGreaterThan(12);
      }
  });

  it('parks the gyrocopter on the apron, off the runway, its rotor clear of the other aircraft', () => {
    const field = world.airfields[0];
    const g = layout.vehicles.find((v) => v.model === 'gyro')!;
    expect(g).toBeTruthy();
    const R = (specs.gyro as PlaneSpec).gyro!.radius;
    for (let k = 0; k < 8; k++) {
      const x = g.x + Math.cos((k * Math.PI) / 4) * R,
        z = g.z + Math.sin((k * Math.PI) / 4) * R;
      expect(world.onRunway(x, z)).toBe(false);
    }
    expect(Math.abs(world.ground(g.x, g.z, 1e4).y - field.apronElevation)).toBeLessThan(0.5);
    for (const v of layout.vehicles) {
      if (v === g) continue;
      const s = specs[v.model];
      const reach = s.kind === 'plane' ? Math.max(s.wingspan, s.length) / 2 : Math.max(s.length, s.kind === 'car' ? s.width : s.width) / 2;
      expect(Math.hypot(v.x - g.x, v.z - g.z), v.id).toBeGreaterThan(reach + R);
    }
  });

  it.each([0, 1, 2])('lets a scripted pilot fly course %i through every ring, and on to land or reach the climb', (index) => {
    const c = courses[index];
    const { result, log } = flyCourse(world, c);
    if (process.env.PILOT_LOG) console.log(log.join('\n'));
    expect(result, log.join('\n')).not.toBeNull();
    expect(result!.reason, log.join('\n')).toBe(c.target ? 'landed' : 'climbed');
    expect(result!.parts.rings, log.join('\n')).toBe(c.parts.rings);
    if (c.climb !== undefined) expect(result!.medal, log.join('\n')).not.toBeNull();
  }, 60000);

  it.each([3, 4, 5])('lets a scripted pilot fly gyrocopter course %i through every ring and balloon without a crash', (index) => {
    const c = courses[index];
    const { done, crashed, log } = flyGyro(world, c);
    if (process.env.PILOT_LOG) console.log(log.join('\n'));
    expect(crashed, log.join('\n')).toBe(false);
    expect(done, log.join('\n')).toBe(true);
  }, 60000);

  it.each([6, 7, 8])('lets a scripted pilot fly jet pack course %i through every ring and balloon, and land on the pad', (index) => {
    const c = courses[index];
    const { result, log } = flyJetpack(world, c);
    if (process.env.PILOT_LOG) console.log(log.join('\n'));
    expect(result, log.join('\n')).not.toBeNull();
    expect(result!.reason, log.join('\n')).toBe('landed');
    expect(result!.parts.rings, log.join('\n')).toBe(c.parts.rings);
    expect(result!.parts.balloons, log.join('\n')).toBe(c.parts.balloons);
    expect(result!.parts.landing, log.join('\n')).toBeGreaterThan(0);
  }, 60000);

  it('leaves each target within a glide of the last ring, with height to spare but not too much', () => {
    for (const c of courses) {
      if (c.craft !== 'glider' || !c.target || !c.rings.length) continue;
      const r = c.rings[c.rings.length - 1];
      const d = Math.hypot(c.target.x - r.x, c.target.z - r.z);
      expect(r.y - c.target.y, c.id).toBeGreaterThan(d / 8 + 20);
      expect(r.y - c.target.y, c.id).toBeLessThan(d / 2 + 150);
    }
  });
});

/**
 * A scripted pilot for the glider: on to the next ring or balloon, circling in a thermal
 * whenever it's too low to glide there, then down to the target in circles and a flare.
 */
/**
 * The way to land on a course's target: of the eight compass directions, the one whose final
 * approach (300 m in, and the circle over its start) passes lowest over the ground, a little
 * in favor of landing into the wind.
 */
function approachFor(world: MillValley, c: Course) {
  const tg = c.target!;
  const w = c.air.wind;
  let best = { cost: Infinity, f: new V3(1, 0, 0) };
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    const f = new V3(Math.cos(a), 0, Math.sin(a));
    let high = -Infinity;
    for (let d = 0; d <= 300; d += 15) high = Math.max(high, world.ground(tg.x - f.x * d, tg.z - f.z * d, 1e4).y);
    for (let b = 0; b < 12; b++) {
      const x = tg.x - f.x * 300 + Math.cos((b * Math.PI) / 6) * 110,
        z = tg.z - f.z * 300 + Math.sin((b * Math.PI) / 6) * 110;
      high = Math.max(high, world.ground(x, z, 1e4).y);
    }
    const tail = w ? (f.x * w.x + f.z * w.z) * 3 : 0;
    const cost = high - tg.y + tail;
    if (cost < best.cost) best = { cost, f };
  }
  return best.f;
}

function flyCourse(world: MillValley, c: Course) {
  const dt = 1 / 60;
  const spec = specs.glider as PlaneSpec;
  const plane = new Plane(spec);
  const air = new MovingAir(c.air, (x, z) => world.ground(x, z, 1e4).y);
  plane.place(world, c.start.x, c.start.z, c.start.yaw);
  plane.body.wake();
  if (c.start.y !== undefined) {
    plane.body.position = new V3(c.start.x, c.start.y, c.start.z);
    plane.body.velocity = new V3(-Math.sin(c.start.yaw), 0, -Math.cos(c.start.yaw)).scale(c.start.speed ?? 14);
    plane.airborne = true;
  }
  const run = new ChallengeRun(c);
  const log: string[] = [];
  const recent: string[] = [];
  let prev = { x: plane.body.position.x, y: plane.body.position.y, z: plane.body.position.z };
  let sink = 0;
  let mode: 'cruise' | 'thermal' = 'cruise';
  let final = false;
  let approach: V3 | undefined;
  let extending = false;
  const skipped = new Set<number>();
  for (let t = 0; t < 2 * c.par + 120 && !run.ended; t += dt) {
    const p = plane.body.position;
    plane.air = air.at(p.x, p.y, p.z);
    const ground = world.ground(p.x, p.z, p.y).y;
    const ring = c.rings[run.next];
    // The next thing to reach: the next ring, else the next balloon left (they're listed along the route), else the climb or the target.
    // Along the course from its start toward its end, to skip balloons already passed.
    const end = c.target ?? c.rings[c.rings.length - 1] ?? c.start;
    const ex = end.x - c.start.x,
      ez = end.z - c.start.z;
    const along = (q: { x: number; z: number }) => ((q.x - c.start.x) * ex + (q.z - c.start.z) * ez) / (Math.hypot(ex, ez) || 1);
    // A balloon too far below to dive to is given up.
    const balloons = c.balloons.filter((b, i) => !run.popped.has(i) && !skipped.has(i) && (!c.rings.length || along(b) > along(p) - 60));
    c.balloons.forEach((b, i) => {
      if (!run.popped.has(i) && p.y - b.y > Math.hypot(b.x - p.x, b.z - p.z) / 3 + 10) skipped.add(i);
    });
    const near = (q?: { x: number; z: number }) => (q ? Math.hypot(q.x - p.x, q.z - p.z) : Infinity);
    const goal = balloons[0] && near(balloons[0]) < near(ring) ? balloons[0] : (ring ?? balloons[0]);
    const thermal = c.air.thermals.map((th) => ({ th, d: Math.hypot(th.x - p.x, th.z - p.z) })).sort((a, b) => a.d - b.d)[0];
    const need = goal ? goal.y + Math.hypot(goal.x - p.x, goal.z - p.z) / 7 + 10 : c.climb !== undefined ? c.climb + 30 : c.target ? c.target.y + Math.hypot(c.target.x - p.x, c.target.z - p.z) / 6 + 60 : 0;
    // A goal short of the thermal, still within a glide: get it first.
    const gd = goal ? Math.hypot(goal.x - p.x, goal.z - p.z) : Infinity;
    const first = goal !== undefined && thermal !== undefined && gd < thermal.d && p.y >= goal.y + gd / 9;
    if (mode === 'cruise' && !first && thermal && thermal.d < 900 && p.y < need && p.y < thermal.th.top - 80) mode = 'thermal';
    if (mode === 'thermal' && (p.y > Math.min(need + 30, thermal.th.top - 60) || !thermal || thermal.d > 1000)) {
      mode = 'cruise';
      extending = false;
    }
    let aim: V3;
    if (mode === 'thermal') {
      const th = thermal.th;
      const lean = c.air.wind ? (0.5 * (p.y - world.ground(th.x, th.z, 1e4).y)) / th.lift : 0;
      const cx = th.x + (c.air.wind?.x ?? 0) * lean,
        cz = th.z + (c.air.wind?.z ?? 0) * lean;
      const d = Math.hypot(p.x - cx, p.z - cz);
      if (d > th.radius * 0.8) aim = new V3(cx - p.x, 0, cz - p.z).normalize();
      else {
        const out = new V3(p.x - cx, 0, p.z - cz).normalize();
        aim = new V3(-out.z, 0, out.x).addScaled(out, -0.32 - 0.02 * (d - th.radius * 0.4));
      }
    } else if (goal) aim = chase(goal);
    else if (c.target) {
      const tg = c.target;
      const to = new V3(tg.x - p.x, 0, tg.z - p.z);
      const flat = Math.hypot(to.x, to.z);
      const high = p.y - tg.y;
      // The final approach runs along `f`: into the wind, or on along the course. It starts at
      // `F`, 300 m short of the target; circle down over F, then glide in and flare.
      const f = (approach ??= approachFor(world, c));
      const F = { x: tg.x - f.x * 300, z: tg.z - f.z * 300 };
      const toF = Math.hypot(F.x - p.x, F.z - p.z);
      // Allow for the turn out of the circle and the headwind on final. At 14 m/s
      // trim, a headwind reduces the distance covered per meter of height lost.
      const glide = 8 * (1 + plane.air.dot(f) / 14);
      if (!final && toF < 150 && high <= Math.max(300, flat) / glide + 4) final = true;
      if (final && high < 6) {
        // Wings level, and the bar worked to sink ever more gently as the ground comes up.
        const b = plane.body;
        const rollRate = -b.orientation.unrotate(b.angular).z;
        const want = -Math.max(0.4, (high - plane.cgHeight) * 0.35);
        plane.controls = { ...plane.controls, pitch: Math.max(-0.6, Math.min(0.8, 0.05 + 0.2 * (want - b.velocity.y))), roll: Math.max(-1, Math.min(1, b.right.y * 3 - rollRate * 0.5)), yaw: 0, throttle: 0, brake: 1 };
        sink = -plane.body.velocity.y;
        plane.step(dt, world);
        stepRun();
        continue;
      }
      if (final) {
        // Down a 1:7 glide path to 40 m short of the target, where the flare floats it on;
        // below it, stretch the glide.
        const path = 5 + Math.max(0, flat - 40) / 7;
        const remaining = Math.max(1, flat - (plane.indicatedAirspeed < 15 ? 40 : 0));
        aim = new V3(to.x, high < path - 3 ? 0 : (-(high - 5) * flat) / remaining, to.z);
      } else if (toF < 220) {
        // Circle down over F, 90 m out.
        const d = toF || 1;
        const out = new V3((p.x - F.x) / d, 0, (p.z - F.z) / d);
        aim = new V3(-out.z, high > 120 ? -0.3 : -0.12, out.x).addScaled(out, -0.25 - 0.01 * (d - 90));
      } else aim = new V3(F.x - p.x, -Math.max(0, high - toF / 8 - 40), F.z - p.z);
    } else aim = plane.body.forward;
    const cmd = mouseAim(plane, aim);
    plane.controls = { ...plane.controls, ...cmd, throttle: 1, brake: 0 };
    sink = -plane.body.velocity.y;
    plane.step(dt, world);
    stepRun();


    /** Toward a point, unless it's too close to turn onto: then out and back. */
    function chase(goal: { x: number; y: number; z: number }) {
      const to = new V3(goal.x - p.x, goal.y - p.y, goal.z - p.z);
      const flat = Math.hypot(to.x, to.z);
      const v = plane.body.velocity;
      const off = Math.acos(Math.max(-1, Math.min(1, (v.x * to.x + v.z * to.z) / (Math.hypot(v.x, v.z) * flat || 1))));
      if (!extending && flat < 45 && off > Math.PI / 4) extending = true;
      if (extending && flat > 110) extending = false;
      if (extending) return new V3(v.x, 0, v.z).normalize().add(new V3(0, Math.max(-0.25, Math.min(0.25, to.y / 100)), 0));
      // Too high to dive to it: spiral down 120 m out.
      if (to.y < -flat / 3 - 15 && flat < 400) {
        const out = new V3(-to.x / flat, 0, -to.z / flat);
        return new V3(-out.z, -0.35, out.x).addScaled(out, -0.25 - 0.01 * (flat - 120));
      }
      // Never dive at the ground.
      const agl = p.y - world.ground(p.x, p.z, p.y).y;
      return new V3(to.x, agl < 40 ? Math.max(0, to.y) : Math.max(to.y, -flat / 3), to.z);
    }

    function stepRun() {
      const line = `${t.toFixed(1)} s ${mode} at ${p.x.toFixed(0)},${p.y.toFixed(0)},${p.z.toFixed(0)} agl ${(p.y - ground).toFixed(1)} v ${plane.airspeed.toFixed(1)} vy ${plane.body.velocity.y.toFixed(1)} bank ${((Math.asin(plane.body.right.y) * 180) / Math.PI).toFixed(0)} rings ${run.ringsFlown}/${c.rings.length} next ${run.next} popped ${run.popped.size} ${final ? 'FINAL' : ''} tgt ${c.target ? Math.hypot(c.target.x - p.x, c.target.z - p.z).toFixed(0) : '-'} balloon ${balloons.length ? Math.hypot(balloons[0].x - p.x, balloons[0].y - p.y, balloons[0].z - p.z).toFixed(0) : '-'} ${extending ? 'ext' : ''}${plane.crashed ? ' ' + plane.crashReason : ''}`;
      if (Math.round(t / dt) % (60 * Number(process.env.EVERY ?? 20)) === 0) log.push(line);
      recent.push(line);
      if (recent.length > 8 * 60) recent.shift();
      const q = plane.body.position;
      run.step(dt, { from: prev, to: { x: q.x, y: q.y, z: q.z }, onGround: plane.onGround, speed: Math.hypot(plane.body.velocity.x, plane.body.velocity.z), crashed: plane.crashed, sink });
      prev = { x: q.x, y: q.y, z: q.z };
    }
  }
  log.push('…', ...recent.filter((_, i) => i % 15 === 0), recent[recent.length - 1]);
  log.push(`ended ${JSON.stringify(run.ended)}`);
  return { result: run.ended, log };
}

/**
 * A scripted pilot for the gyrocopter: full throttle and back off the runway, then on to the
 * next ring (lined up along its axis) or the nearest balloon left, at about 30 m/s (slower
 * near a balloon), climbing over any ground in the way. Done once every ring and balloon is.
 */
function flyGyro(world: MillValley, c: Course) {
  const dt = 1 / 60;
  const plane = new Gyro(specs.gyro as PlaneSpec);
  const air = new MovingAir(c.air, (x, z) => world.ground(x, z, 1e4).y);
  plane.place(world, c.start.x, c.start.z, c.start.yaw);
  plane.driven = true;
  plane.body.wake();
  if (c.start.y !== undefined) {
    plane.body.position = new V3(c.start.x, c.start.y, c.start.z);
    plane.body.velocity = new V3(-Math.sin(c.start.yaw), 0, -Math.cos(c.start.yaw)).scale(c.start.speed ?? 30);
    plane.airborne = true;
    plane.rotor = 1;
  }
  const run = new ChallengeRun(c);
  const log: string[] = [];
  let prev = { x: plane.body.position.x, y: plane.body.position.y, z: plane.body.position.z };
  let flown = c.start.y !== undefined;
  let committed = -1;
  const done = () => run.ringsFlown === c.rings.length && run.popped.size === c.balloons.length;
  for (let t = 0; t < 2 * c.par + 60 && !done() && !plane.crashed && !run.ended; t += dt) {
    const p = plane.body.position;
    plane.air = air.at(p.x, p.y, p.z);
    const agl = p.y - world.ground(p.x, p.z, p.y).y;
    if (plane.airborne && agl > 20) flown = true;
    const ring = c.rings[run.next];
    const balloon = c.balloons
      .map((b, i) => ({ b, i, d: Math.hypot(b.x - p.x, b.z - p.z) }))
      .filter((q) => !run.popped.has(q.i))
      .sort((a, b) => a.d - b.d)[0]?.b;
    let aim: V3;
    let speed = 30;
    if (!flown) aim = new V3(plane.body.forward.x, 0.35, plane.body.forward.z);
    else if (ring) {
      // Lined up on the ring, or once past a point 250 m before it along its axis: straight at
      // it; otherwise to that point. Past the ring without counting it: round again.
      const s = (p.x - ring.x) * ring.dx + (p.z - ring.z) * ring.dz;
      const lateral = Math.abs((p.x - ring.x) * ring.dz - (p.z - ring.z) * ring.dx);
      const lead = { x: ring.x - ring.dx * 250, y: ring.y, z: ring.z - ring.dz * 250 };
      if (s > 0) committed = -1;
      else if ((s < -20 && lateral < Math.max(8, -s * 0.3)) || Math.hypot(lead.x - p.x, lead.z - p.z) < 90) committed = run.next;
      const at = committed === run.next ? ring : lead;
      aim = new V3(at.x - p.x, at.y - p.y, at.z - p.z);
    } else if (balloon) {
      aim = new V3(balloon.x - p.x, balloon.y - p.y, balloon.z - p.z);
      const flat = Math.hypot(aim.x, aim.z);
      // Too close to turn onto it: fly on and come back round.
      const v = plane.body.velocity;
      const off = Math.acos(clamp((v.x * aim.x + v.z * aim.z) / (Math.hypot(v.x, v.z) * flat || 1), -1, 1));
      if (flat < 70 && off > Math.PI / 3) aim = new V3(v.x, 0, v.z);
      speed = flat < 300 ? 20 : 28;
    } else break;
    // Crabbed into the wind, so the track over the ground runs at the aim.
    const w = c.air.wind;
    if (w && flown) {
      const flat = Math.hypot(aim.x, aim.z) || 1;
      const V = plane.airspeed;
      aim = new V3((aim.x / flat) * V - w.x, (aim.y / flat) * V, (aim.z / flat) * V - w.z);
    }
    // Never toward the ground: hold at least 25 m over whatever is ahead.
    const fwd = new V3(aim.x, 0, aim.z).normalize();
    let ahead = -Infinity;
    for (let d = 0; d <= 300; d += 25) ahead = Math.max(ahead, world.ground(p.x + fwd.x * d, p.z + fwd.z * d, 1e4).y);
    if (flown && p.y < ahead + 25) aim = new V3(fwd.x, Math.max(0.15, aim.normalize().y), fwd.z);
    const cmd = mouseAim(plane, aim);
    const throttle = flown ? clamp(0.55 + (speed - plane.airspeed) * 0.15, 0, 1) : 1;
    plane.controls = { ...plane.controls, ...cmd, throttle, brake: 0 };
    plane.engine = throttle;
    const sink = -plane.body.velocity.y;
    plane.step(dt, world);
    const q = plane.body.position;
    run.step(dt, { from: prev, to: { x: q.x, y: q.y, z: q.z }, onGround: plane.onGround, speed: Math.hypot(plane.body.velocity.x, plane.body.velocity.z), crashed: plane.crashed, sink });
    prev = { x: q.x, y: q.y, z: q.z };
    if (Math.round(t / dt) % (60 * Number(process.env.EVERY ?? 10)) === 0)
      log.push(`${t.toFixed(1)} s at ${q.x.toFixed(0)},${q.y.toFixed(0)},${q.z.toFixed(0)} agl ${agl.toFixed(0)} v ${plane.airspeed.toFixed(1)} rotor ${plane.rotor.toFixed(2)} rings ${run.ringsFlown}/${c.rings.length} next ${run.next} popped ${run.popped.size}/${c.balloons.length}`);
  }
  log.push(`end at ${run.clock.toFixed(0)} s, par ${c.par} s, rings ${run.ringsFlown}/${c.rings.length} popped ${run.popped.size}/${c.balloons.length} ${plane.crashed ? plane.crashReason : ''}`);
  return { done: done(), crashed: plane.crashed, log };
}

/**
 * A scripted pilot for the jet pack: on to the next ring (lined up along its axis) or the
 * nearest balloon left, leaning toward the speed it wants over the ground and burning to hold
 * the goal's height; then over the pad, slowing, and down gently onto it.
 */
function flyJetpack(world: MillValley, c: Course) {
  const dt = 1 / 60;
  const pack = newPack();
  const air = new MovingAir(c.air, (x, z) => world.ground(x, z, 1e4).y);
  let p = new V3(c.start.x, world.ground(c.start.x, c.start.z, 1e4).y, c.start.z);
  let v = new V3();
  let yaw = c.start.yaw;
  let flying = false;
  const run = new ChallengeRun(c);
  const log: string[] = [];
  let committed = -1;
  for (let t = 0; t < 2 * c.par + 60 && !run.ended; t += dt) {
    const ring = c.rings[run.next];
    const balloon = c.balloons
      .map((b, i) => ({ b, i, d: Math.hypot(b.x - p.x, b.z - p.z) }))
      .filter((q) => !run.popped.has(q.i))
      .sort((a, b) => a.d - b.d)[0]?.b;
    const tg = c.target!;
    let goal: { x: number; y: number; z: number };
    let cruise = 22;
    let landing = false;
    // A balloon close by, nearer than the next ring: get it first.
    const near = balloon && Math.hypot(balloon.x - p.x, balloon.z - p.z) < 160 && (!ring || Math.hypot(balloon.x - p.x, balloon.z - p.z) < Math.hypot(ring.x - p.x, ring.z - p.z));
    if (ring && !near) {
      const s = (p.x - ring.x) * ring.dx + (p.z - ring.z) * ring.dz;
      const lateral = Math.abs((p.x - ring.x) * ring.dz - (p.z - ring.z) * ring.dx);
      const lead = { x: ring.x - ring.dx * 60, y: ring.y, z: ring.z - ring.dz * 60 };
      if (s > 0) committed = -1;
      else if ((s < -10 && lateral < Math.max(3, -s * 0.3)) || Math.hypot(lead.x - p.x, lead.z - p.z) < 25) committed = run.next;
      goal = committed === run.next ? { x: ring.x + ring.dx * 20, y: ring.y, z: ring.z + ring.dz * 20 } : lead;
    } else if (balloon) goal = balloon;
    else {
      landing = true;
      goal = { x: tg.x, y: tg.y, z: tg.z };
    }
    const to = new V3(goal.x - p.x, 0, goal.z - p.z);
    const flat = to.length();
    // The ground speed it wants: toward the goal, slowing in close.
    if (landing || ((!ring || near) && balloon)) cruise = Math.min(cruise, Math.max(3, flat * 0.4));
    const want = flat > 0.5 ? to.scale(Math.min(cruise, flat * 0.6) / flat) : new V3();
    // Face the goal; lean toward the wanted velocity in its frame.
    if (flat > 5) yaw = Math.atan2(-to.x, -to.z);
    const err = want.sub(new V3(v.x, 0, v.z));
    const sn = Math.sin(yaw),
      cs = Math.cos(yaw);
    const ahead = Math.max(-1, Math.min(1, (-sn * err.x - cs * err.z) * 0.25));
    const side = Math.max(-1, Math.min(1, (cs * err.x - sn * err.z) * 0.25));
    const ground = world.ground(p.x, p.z, p.y + 1).y;
    let full = false,
      hover = false;
    if (!landing) {
      // Climb to the goal's height, hold it there, and never sink near the ground.
      const high = goal.y + (balloon && !ring ? 0 : 0) - p.y;
      if (high > 2 || p.y - ground < 8) full = true;
      else hover = high > -3 || v.y < -3;
    } else {
      const above = p.y - ground;
      if (flat > 6 || Math.hypot(v.x, v.z) > 2) hover = above < 15 ? true : v.y < -3;
      else hover = v.y < -Math.min(3, 0.6 + above * 0.2);
      if (above < 4 && flat > 6) full = true;
    }
    const sink = -v.y;
    v = jetpackStep(pack, v, yaw, { full: full && flying !== null, hover, ahead, side }, air.at(p.x, p.y + 1, p.z), dt, false);
    const from = { x: p.x, y: p.y, z: p.z };
    p = p.addScaled(v, dt);
    const floor = world.ground(p.x, p.z, p.y + 1).y;
    let onGround = false;
    if (p.y <= floor) {
      if (full && v.y >= -1) {
        p = new V3(p.x, floor, p.z);
        v = new V3(v.x * 0.5, Math.max(0, v.y), v.z * 0.5);
      } else {
        if (-v.y > jetpackRules.knock) {
          run.step(dt, { from, to: { x: p.x, y: floor, z: p.z }, onGround: true, speed: 0, crashed: true, sink });
          log.push(`knocked flat at ${t.toFixed(1)} s, ${(-v.y).toFixed(1)} m/s`);
          break;
        }
        p = new V3(p.x, floor, p.z);
        v = new V3(0, 0, 0);
        onGround = true;
      }
    } else if (p.y > floor + 1) flying = true;
    run.step(dt, { from, to: { x: p.x, y: p.y, z: p.z }, onGround, speed: Math.hypot(v.x, v.z), crashed: false, sink });
    if (Math.round(t / dt) % (60 * Number(process.env.EVERY ?? 5)) === 0)
      log.push(`${t.toFixed(1)} s at ${p.x.toFixed(0)},${p.y.toFixed(0)},${p.z.toFixed(0)} agl ${(p.y - floor).toFixed(1)} v ${v.length().toFixed(1)} vy ${v.y.toFixed(1)} fuel ${(pack.fuel * 100).toFixed(0)}% rings ${run.ringsFlown}/${c.rings.length} popped ${run.popped.size}/${c.balloons.length}${landing ? ' LAND ' + flat.toFixed(1) : ''}`);
  }
  log.push(`end ${JSON.stringify(run.ended)} fuel ${(pack.fuel * 100).toFixed(0)}%`);
  return { result: run.ended, log };
}
