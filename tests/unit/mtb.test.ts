// Downhill mountain biking on Mt. Tam (specs/52-autumn.md#downhill-mountain-biking).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readTerrain } from './map-files';
import { parseMap, type MapJson } from '../../src/world/map';
import { Forest } from '../../src/world/trees';
import { MtbFeatureField, MtbTrickController, MtbTry, loadMtbBests, mtbMedal, mtbRules, saveMtbBests, traceMtbRuns, type MtbTrickKind } from '../../src/gameplay/mtb';
import { Car } from '../../src/physics/car';
import { specs } from '../../src/gameplay/vehicles';
import { V3 } from '../../src/physics/math';
import { flatWorld } from '../../src/physics/world';
import { touchButtons } from '../../src/controls/touch-layout';
import { parsePose } from '../../src/net/presence';
import { testGame } from './helpers';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const forest = new Forest(world);

describe('Mt. Tam downhill mountain bike runs (specs/52-autumn.md)', () => {
  const runs = traceMtbRuns(world, (x, z, r) => forest.clutter(x, z, r));

  it('traces all four runs (Cascade, West Run, Mayor\'s Drop, Repack) cleanly without requiring snow', () => {
    expect(runs.map((r) => r.id)).toEqual(['cascade', 'westRun', 'mayorsDrop', 'repack']);
    for (const r of runs) {
      expect(r.points.length, r.id).toBeGreaterThan(5);
      expect(r.length, r.id).toBeGreaterThan(80);
      expect(r.features.length, r.id).toBeGreaterThan(0);
    }
    const repack = runs.find((r) => r.id === 'repack')!;
    const hStart = world.terrain.heightAt(repack.points[0].x, repack.points[0].z);
    const hEnd = world.terrain.heightAt(repack.points[repack.points.length - 1].x, repack.points[repack.points.length - 1].z);
    expect(hStart).toBeGreaterThan(hEnd + 80);
  });

  it('places every hang-glider launch MTB rack and bike start clear of the hang glider wingspan', () => {
    for (const r of runs) {
      expect(Math.hypot(r.start.x - r.rack.x, r.start.z - r.rack.z), r.id).toBeGreaterThanOrEqual(2);
      if (r.launch >= 0) {
        const launch = world.launches[r.launch];
        expect(Math.hypot(r.rack.x - launch.x, r.rack.z - launch.z), `${r.id} rack`).toBeGreaterThanOrEqual(7);
        expect(Math.hypot(r.start.x - launch.x, r.start.z - launch.z), `${r.id} start`).toBeGreaterThanOrEqual(7);
      }
    }
  });

  it('mounts the mountain bike via enterVehicle from extraAction without recursing', () => {
    const sim = testGame({}, [{ id: 'mtb-tam', model: 'mountainBike', x: 0, z: 0, yaw: 0 }]);
    sim.paused = false;
    let calls = 0;
    sim.extraAction = () => ({
      label: 'Ride Cascade Run',
      run: () => {
        calls++;
        sim.enterVehicle('mtb-tam');
      },
    });
    sim.interact();
    expect(calls).toBe(1);
    expect(sim.mode).toBe('mtb-tam');
  });

  it('builds smooth drivable ramp and berm surfaces in MtbFeatureField', () => {
    const field = new MtbFeatureField(runs);
    const sample = runs[0].features[0];
    const center = field.deltaAt(sample.x, sample.z);
    expect(center).not.toBeNull();
    expect(center!.dy).toBeGreaterThan(0.1);
    // Far from any run has zero delta.
    expect(field.deltaAt(5000, 5000)).toBeNull();
  });

  it('lets every run be ridden to a medal with trick bonuses, and saves bests', () => {
    for (const run of runs) {
      const attempt = new MtbTry(run);
      // Scripted rider hitting every gate cleanly plus two landed tricks.
      attempt.addTrick(140);
      attempt.addTrick(180);
      for (const g of run.gates) attempt.step(2, g.x, g.z);
      const end = run.points[run.points.length - 1];
      if (!attempt.finished) expect(attempt.step(1, end.x, end.z)).toBe(true);
      expect(attempt.finished).toBe(true);
      expect(attempt.medal, run.id).not.toBeNull();
      expect(attempt.score, run.id).toBeGreaterThanOrEqual(70);
    }
    expect(mtbMedal(92)).toBe('gold');
    expect(mtbMedal(75)).toBe('silver');
    expect(mtbMedal(55)).toBe('bronze');
    expect(mtbMedal(30)).toBeNull();
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    saveMtbBests(storage, { cascade: 94, repack: 88 });
    expect(loadMtbBests(storage)).toEqual({ cascade: 94, repack: 88 });
  });
});

describe('mountain bike downhill physics, bunny hops, tricks and touch controls', () => {
  it('bunny hops when tapping hop while rolling forward and coasts faster downhill than 11 m/s flat cap', () => {
    const bike = new Car(specs.mountainBike);
    const flat = flatWorld({ surface: 'dirt' });
    bike.body.position = new V3(0, 1.0, 0);
    bike.body.velocity = new V3(0, 0, -6);
    for (let i = 0; i < 20; i++) bike.step(1 / 60, flat);
    expect(bike.wheels.some((w) => w.contact)).toBe(true);
    expect(bike.bunnyHop()).toBe(true);
    expect(bike.body.velocity.y).toBeGreaterThan(mtbRules.bunnyHopSpeed * 0.7);

    // Caps upward launch speed and damps airborne tumble so jumps never catapult the bike skyward.
    bike.body.position = new V3(0, 4, 0);
    bike.body.velocity = new V3(0, 18, -14);
    bike.body.angular = new V3(12, 0, 10);
    bike.step(1 / 60, flat);
    expect(bike.body.velocity.y).toBeLessThanOrEqual(6.5);
    expect(Math.abs(bike.body.angular.x)).toBeLessThanOrEqual(1.8);
    expect(Math.abs(bike.body.angular.z)).toBeLessThanOrEqual(1.8);

    // Steep downhill (~18° slope): gravity carries the bike well past the 11 m/s flat pedaling cap.
    const slope = {
      ...flat,
      ground(_x: number, z: number) {
        return { y: z * 0.32, normal: new V3(0, 0.95, -0.31), surface: 'dirt' as const };
      },
    };
    const dh = new Car(specs.mountainBike);
    dh.place(slope, 0, 0, 0);
    dh.driven = true;
    dh.body.wake();
    dh.controls.throttle = 1;
    for (let i = 0; i < 600; i++) dh.step(1 / 60, slope);
    expect(Math.abs(dh.speed)).toBeGreaterThan(14);
    expect(Math.abs(dh.speed)).toBeLessThanOrEqual(mtbRules.downhillTopSpeed + 2);
  });

  it('lands all four airborne tricks cleanly and wipes out on a crooked landing', () => {
    const tricks = new MtbTrickController();
    for (const kind of ['360', 'tabletop', 'whip', 'backflip'] as MtbTrickKind[]) {
      // Launch airborne.
      tricks.step(0.05, true);
      expect(tricks.start(kind, 1)).toBe(true);
      let landed = false;
      for (let i = 0; i < 40; i++) {
        tricks.step(0.04, true);
        if (tricks.completed?.kind === kind) {
          landed = true;
          expect(tricks.completed.points).toBeGreaterThanOrEqual(mtbRules.tricks[kind].points);
          break;
        }
      }
      expect(landed, kind).toBe(true);
      // Clean touchdown after finishing trick.
      tricks.step(0.04, false);
      expect(tricks.wipedOut).toBe(false);
    }

    // Crooked landing mid-backflip wipes out!
    tricks.step(0.05, true);
    tricks.start('backflip', 1);
    for (let i = 0; i < 8; i++) tricks.step(0.04, true);
    expect(tricks.progress).toBeGreaterThan(0.25);
    expect(tricks.progress).toBeLessThan(0.75);
    tricks.step(0.04, false);
    expect(tricks.wipedOut).toBe(true);
  });

  it('replicates MTB trick poses in RidePose and exposes Hop / Trick on touch controls', () => {
    const pose = parsePose({
      k: 'ride',
      model: 'mountainBike',
      paint: null,
      x: 0,
      y: 10,
      z: 0,
      q: [0, 0, 0, 1],
      yaw: 0,
      speed: 14,
      steer: 0,
      siren: false,
      ramp: 0,
      tr: [0.5, 1.2, -0.4],
    });
    expect(pose && pose.k === 'ride' ? pose.tr : undefined).toEqual([0.5, 1.2, -0.4]);

    const groundedButtons = touchButtons({
      mode: 'car',
      swimming: false,
      freeFall: false,
      weapon: null,
      mounted: false,
      police: false,
      ramp: false,
      bicycle: true,
      lobby: false,
      mountainBike: true,
      airborne: false,
    });
    expect(groundedButtons.some((b) => b.label === 'Hop' && b.key === 'Space')).toBe(true);

    const airButtons = touchButtons({
      mode: 'car',
      swimming: false,
      freeFall: false,
      weapon: null,
      mounted: false,
      police: false,
      ramp: false,
      bicycle: true,
      lobby: false,
      mountainBike: true,
      airborne: true,
    });
    expect(airButtons.some((b) => b.label === 'Trick' && b.key === 'Space')).toBe(true);
  });
});
