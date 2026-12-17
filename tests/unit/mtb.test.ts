// Downhill mountain biking on Mt. Tam (specs/52-autumn.md#downhill-mountain-biking).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readTerrain } from './map-files';
import { parseMap, type MapJson } from '../../src/world/map';
import { Forest } from '../../src/world/trees';
import {
  MtbFeatureField,
  MtbTrickController,
  MtbTry,
  loadMtbBests,
  mtbChase,
  mtbGround,
  featureHeight,
  mtbBank,
  mtbLineRules,
  mtbTread,
  mtbMedal,
  mtbRules,
  mtbTrickFits,
  saveMtbBests,
  traceMtbRuns,
  turnRadius,
  type MtbRun,
  type MtbTrickKind,
} from '../../src/gameplay/mtb';
import { mtbTrailRules, trailRibbonMesh } from '../../src/world/mtb-trail';
import { Car } from '../../src/physics/car';
import { specs } from '../../src/gameplay/vehicles';
import { Quat, V3 } from '../../src/physics/math';
import { flatWorld, type PhysicsWorld } from '../../src/physics/world';
import { touchButtons } from '../../src/controls/touch-layout';
import { parsePose } from '../../src/net/presence';
import { testGame } from './helpers';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const forest = new Forest(world);

// Exercise the setup actually used on the mountain.
function mountainBike() {
  const bike = new Car(specs.mountainBike);
  return bike;
}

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

  it('builds smooth drivable ramp surfaces and a tread in MtbFeatureField', () => {
    const field = new MtbFeatureField(runs);
    const sample = runs[0].features[0];
    expect(field.heightAt(sample.x, sample.z)).toBeGreaterThan(0.1);
    expect(field.treadAt(sample.x, sample.z, 0)).not.toBeNull();
    // Far from any run, nothing.
    expect(field.heightAt(5000, 5000)).toBe(0);
    expect(field.treadAt(5000, 5000, 0)).toBeNull();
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
    const bike = mountainBike();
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
    const dh = mountainBike();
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

  it('starts a trick only once properly airborne, and only when the airtime left can finish it', () => {
    // A press in the first instant after the wheels leave (still holding the hop's Space) does nothing.
    const t = new MtbTrickController();
    t.step(0.03, true, { trick: 'whip' });
    expect(t.active).toBe(null);
    t.step(0.1, true, { trick: 'whip' });
    expect(t.active).toBe('whip');
    // Pressed late, coming down 0.3 m over the ground, no trick fits; a real jump fits them all.
    for (const kind of ['360', 'tabletop', 'whip', 'backflip'] as MtbTrickKind[]) {
      expect(mtbTrickFits(kind, -1, 0.3), kind).toBe(false);
      expect(mtbTrickFits(kind, 4, 3), kind).toBe(true);
    }
    // A backflip needs more air than a tabletop.
    expect(mtbTrickFits('tabletop', 0, 0.9)).toBe(true);
    expect(mtbTrickFits('backflip', 0, 0.9)).toBe(false);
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
    // A tap, not a hold: holding Space would turn every hop into a trick.
    expect(groundedButtons.some((b) => b.label === 'Hop' && b.key === 'Space' && b.press === 'tap')).toBe(true);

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

// The downhill feel (specs/52-autumn.md#r3--the-downhill-feel).
describe('the downhill feel: smooth lines, gravity speed, brakes, berms, flight, the trail and a scripted rider', () => {
  const runs = traceMtbRuns(world, (x, z, r) => forest.clutter(x, z, r));
  const field = new MtbFeatureField(runs);
  const trailGround = mtbGround(world.ground.bind(world), field);
  const trailWorld: PhysicsWorld = { waterLevel: world.waterLevel, ground: trailGround, solid: world.solid.bind(world) };
  const groundY = (x: number, z: number) => trailGround(x, z, 1e4).y;
  const deg = Math.PI / 180;
  const sim = 1 / 120;

  it("smooths every line before gates and features: no turn tighter than 30 m (12 m on Repack's fire-road hairpins)", () => {
    for (const r of runs) {
      const least = r.id === 'repack' ? mtbLineRules.fireRoad : mtbLineRules.minRadius;
      for (let i = 1; i < r.points.length - 1; i++) {
        const a = r.points[i - 1],
          b = r.points[i],
          c = r.points[i + 1];
        expect(Math.abs(Math.hypot(b.x - a.x, b.z - a.z) - mtbLineRules.spacing), `${r.id} spacing`).toBeLessThan(0.2);
        expect(turnRadius(a, b, c), `${r.id} at point ${i}`).toBeGreaterThanOrEqual(least);
      }
      // The gates and features stand on the smoothed line.
      const off = (x: number, z: number) => Math.min(...r.points.map((p) => Math.hypot(p.x - x, p.z - z)));
      for (const g of r.gates) expect(off(g.x, g.z), `${r.id} gate`).toBeLessThan(1.5);
      for (const f of r.features) expect(off(f.x, f.z), `${r.id} ${f.kind}`).toBeLessThan(1.5);
      expect(r.bank.some((b) => Math.abs(b) > 0.9 * mtbBank.most) || r.jumpLine, `${r.id} has banked bends`).toBe(true);
    }
  });

  /** A mountain bike rolling down a `grade`° dirt slope at `speed` m/s, nose downhill (+z). */
  const downhill = (grade: number, speed: number) => {
    const slope = flatWorld({ slope: Math.tan(grade * deg), surface: 'dirt' });
    const bike = mountainBike();
    bike.place(slope, 0, 0, Math.PI);
    bike.driven = true;
    bike.body.wake();
    for (let i = 0; i < 30; i++) bike.step(sim, slope);
    bike.body.velocity = bike.body.forward.scale(speed);
    return { bike, slope };
  };

  it('coasts no faster than 23 m/s down a 30° slope, though gravity still carries it well past pedaling speed', () => {
    const { bike, slope } = downhill(30, 12);
    let most = 0;
    for (let t = 0; t < 30; t += sim) {
      bike.step(sim, slope);
      most = Math.max(most, bike.speed);
    }
    expect(most).toBeLessThanOrEqual(23);
    expect(bike.speed).toBeGreaterThan(18);
  });

  it('brakes from 22 m/s to under 8 m/s within 3 s on 25°, both wheels down, and never lifts the rear wheel on 30°', () => {
    for (const grade of [25, 30]) {
      const { bike, slope } = downhill(grade, 22);
      bike.controls = { throttle: 0, brake: 1, steer: 0, handbrake: false };
      let t = 0;
      for (; t < 3; t += sim) {
        bike.step(sim, slope);
        const front = bike.wheels.filter((w) => w.front).some((w) => w.contact),
          rear = bike.wheels.filter((w) => !w.front).some((w) => w.contact);
        expect(front && rear, `${grade}°: both wheels down at ${t.toFixed(2)} s`).toBe(true);
        if (grade === 25 && bike.speed < 8) break;
      }
      if (grade === 25) expect(t, 'seconds to slow under 8 m/s').toBeLessThan(3);
      else expect(bike.speed, 'slowing on 30°').toBeLessThan(12);
    }
  });

  it('corners at about 0.95 g on dirt, more on a bank leaning into the turn, and as before on pavement', () => {
    const corner = (on: PhysicsWorld, speed: number) => {
      const bike = mountainBike();
      bike.place(on, 0, 0, 0);
      bike.driven = true;
      bike.body.wake();
      bike.body.velocity = new V3(0, 0, -speed);
      let g = 0;
      for (let t = 0; t < 3; t += sim) {
        bike.controls = { throttle: bike.speed < speed ? 1 : 0, brake: bike.speed > speed + 0.5 ? 0.3 : 0, steer: 1, handbrake: false };
        bike.step(sim, on);
        if (t > 2) g = Math.max(g, (Math.abs(bike.body.angular.y) * Math.hypot(bike.body.velocity.x, bike.body.velocity.z)) / 9.81);
      }
      return g;
    };
    const dirt = corner(flatWorld({ surface: 'dirt' }), 10);
    expect(dirt).toBeGreaterThan(0.85);
    expect(corner(flatWorld({ surface: 'pavement' }), 10)).toBeLessThan(0.85);
    // The bank's tan adds to the rating: a right turn round a bowl whose sides lean in at 20°.
    const bowl = flatWorld({ surface: 'dirt', height: (x, z) => Math.hypot(x - 9, z) * Math.tan(20 * deg) });
    expect(corner(bowl, 10)).toBeGreaterThan(dirt + 0.15);
  });

  it('banks the tread at least 15° into every bend of 45 m or tighter, with a normal matching its height', () => {
    let bends = 0;
    for (const r of runs) {
      const pts = r.points;
      for (let i = 4; i < pts.length - 4; i++) {
        const a = pts[i - 4],
          b = pts[i],
          c = pts[i + 4];
        if (turnRadius(a, b, c) > mtbBank.full) continue;
        // Inside a bend, not where an S-bend flips from one way to the other within 8 m.
        const way = (j: number) => Math.sign((pts[j].x - pts[j - 4].x) * (pts[j + 4].z - pts[j].z) - (pts[j].z - pts[j - 4].z) * (pts[j + 4].x - pts[j].x));
        let flips = false;
        for (let j = Math.max(4, i - 4); j <= Math.min(pts.length - 5, i + 4); j++) if (way(j) !== way(i)) flips = true;
        if (flips) continue;
        // Where another line crosses, the tread lies flat both ways.
        const crossing = runs.some((o) => o !== r && o.points.some((q) => Math.hypot(q.x - b.x, q.z - b.z) < mtbBank.apart + mtbBank.reach));
        if (crossing) continue;
        bends++;
        // The turn's inside, square to the line's heading there: (-fz, fx) when it turns that
        // way (cross > 0). On a 30° slope, a few degrees off square would read the fall line.
        const cross = (b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x);
        const fx = pts[i + 1].x - pts[i - 1].x,
          fz = pts[i + 1].z - pts[i - 1].z,
          fl = Math.hypot(fx, fz);
        const side = cross > 0 ? 1 : -1;
        const inX = (-fz / fl) * side,
          inZ = (fx / fl) * side;
        // Where the bike rides: on the line and three quarters of a meter either side.
        for (const across of [-0.75, 0, 0.75]) {
          const x = b.x + inX * across,
            z = b.z + inZ * across;
          const hit = trailGround(x, z, 1e4);
          // Its tilt toward the inside of the turn.
          const bank = (hit.normal.x * inX + hit.normal.z * inZ) / hit.normal.y;
          expect(Math.atan(bank) / deg, `${r.id} at ${i * 2} m, ${across} m in`).toBeGreaterThanOrEqual(15);
          // Its normal is its height's slope.
          const e = 0.05;
          const gx = (groundY(x + e, z) - groundY(x - e, z)) / (2 * e),
            gz = (groundY(x, z + e) - groundY(x, z - e)) / (2 * e);
          expect(Math.abs(-hit.normal.x / hit.normal.y - gx), `${r.id} slope east`).toBeLessThan(0.03);
          expect(Math.abs(-hit.normal.z / hit.normal.y - gz), `${r.id} slope south`).toBeLessThan(0.03);
        }
      }
    }
    expect(bends).toBeGreaterThan(20);
  });

  it("keeps the bike's rotation in the air (damped by exp(-4·dt)) and eases its nose toward the flight path", () => {
    const air = flatWorld({ height: () => -100 });
    const bike = mountainBike();
    bike.body.position = new V3(0, 10, 0);
    bike.body.velocity = new V3(0, 0, -14);
    bike.body.angular = new V3(0, 0, -1.2);
    for (let t = 0; t < 0.25; t += sim) bike.step(sim, air);
    // A quarter second on, about e^-1 of the roll rate is left: not gone in 65 ms.
    expect(Math.abs(bike.body.angular.dot(bike.body.forward))).toBeGreaterThan(1.2 * Math.exp(-1) * 0.7);
    // Thrown nose-high (25°), it lines up with where it's flying within half a second.
    const nose = mountainBike();
    nose.body.position = new V3(0, 10, 0);
    nose.body.orientation = Quat.axisAngle(new V3(1, 0, 0), 25 * deg);
    nose.body.velocity = new V3(0, 0, -14);
    for (let t = 0; t < 0.5; t += sim) nose.step(sim, air);
    const v = nose.body.velocity.normalize();
    expect(Math.acos(Math.min(1, nose.body.forward.dot(v))) / deg).toBeLessThan(10);
  });

  it('lands off a kicker onto a step-down within 10° of the slope', () => {
    // 20° downhill toward +z, a 0.6 m kicker over 6 m, then a face down to the slope 1.2 m lower.
    const grade = Math.tan(20 * deg);
    const height = (_x: number, z: number) => {
      let y = -z * grade;
      const ease = (q: number) => q * q * (3 - 2 * q);
      if (z > -6 && z <= 0) y += 0.6 * ease((z + 6) / 6);
      else if (z > 0 && z < 3) y += 0.6 - 1.8 * ease(z / 3);
      else if (z >= 3) y -= 1.2;
      return y;
    };
    const slope = flatWorld({ height, surface: 'dirt' });
    const bike = mountainBike();
    bike.place(slope, 0, -30, Math.PI);
    bike.driven = true;
    bike.body.wake();
    for (let i = 0; i < 20; i++) bike.step(sim, slope);
    bike.body.velocity = bike.body.forward.scale(13);
    let flew = false,
      landed = false;
    for (let t = 0; t < 6 && !landed; t += sim) {
      bike.step(sim, slope);
      const down = bike.wheels.some((w) => w.contact);
      if (!down && bike.body.position.z > -1) flew = true;
      if (flew && down) {
        landed = true;
        const pitch = Math.asin(bike.body.forward.y);
        expect(Math.abs(pitch + 20 * deg) / deg, 'landing pitch off the slope, degrees').toBeLessThan(10);
      }
    }
    expect(flew && landed, 'left the lip and landed').toBe(true);
  });

  it('rides on 16 cm of travel', () => {
    expect(specs.mountainBike.travel).toBe(0.16);
  });

  it('draws the trail and its features at the heights the bike rides (within 5 cm)', () => {
    for (const r of runs) {
      const mesh = trailRibbonMesh(r.points, groundY, r.features);
      let worst = 0,
        overFeatures = 0;
      for (let i = 0; i < mesh.positions.length; i += 9) {
        // Each triangle's first corner and its middle.
        const xs = [0, 3, 6].map((k) => mesh.positions[i + k]),
          ys = [1, 4, 7].map((k) => mesh.positions[i + k]),
          zs = [2, 5, 8].map((k) => mesh.positions[i + k]);
        const middle = [(xs[0] + xs[1] + xs[2]) / 3, (ys[0] + ys[1] + ys[2]) / 3, (zs[0] + zs[1] + zs[2]) / 3];
        // On the tread, where the bike rides, features and all (out on the embankment, the
        // hillside's own creases show), and not where another line's tread meets it.
        const near = (run: MtbRun, d: number) => run.points.some((p) => Math.hypot(p.x - middle[0], p.z - middle[2]) < d);
        if (r.features.some((f) => featureHeight(f, middle[0], middle[2]) > 0.01)) overFeatures++;
        if (!near(r, mtbTread.half) || runs.some((o) => o !== r && near(o, mtbTread.half + mtbTread.blend + 1))) continue;
        for (const [x, y, z] of [[xs[0], ys[0], zs[0]], middle]) worst = Math.max(worst, Math.abs(y - mtbTrailRules.ribbonLift - groundY(x, z)));
      }
      expect(overFeatures, `${r.id} draws its features`).toBeGreaterThan(r.features.length * 20);
      expect(worst, `${r.id} trail`).toBeLessThan(0.05);
    }
  });

  it('frames the trail ahead: the camera rises with the slope, sits 6–7 m back and looks 8 m ahead', () => {
    const level = mtbChase(0, 0);
    expect(level.rise).toBeCloseTo(0.2, 2);
    expect(level.range).toBeCloseTo(6, 1);
    expect(level.ahead).toBe(8);
    const steep = mtbChase(22, -27 * deg);
    expect(steep.rise).toBeCloseTo(0.2 + 27 * deg, 2);
    expect(steep.range).toBeCloseTo(7, 1);
  });

  it.each(['cascade', 'westRun', 'mayorsDrop', 'repack'] as const)('a scripted rider follows %s from gate to gate at race speed, never more than 4 m off the line', (id) => {
    const run = runs.find((r) => r.id === id)!;
    const result = rideLine(run, trailWorld);
    expect(result.finished, `${id} finished`).toBe(true);
    expect(result.gates, `${id} gates`).toBe(run.gates.length);
    expect(result.worst, `${id}: farthest off the line, m`).toBeLessThanOrEqual(4);
  });
});

/**
 * A scripted rider on the real bike physics: steering by pure pursuit toward a point on the line
 * ahead, and riding as fast as the line's turns ahead allow (up to the downhill top speed).
 */
function rideLine(run: MtbRun, on: PhysicsWorld) {
  const sim = 1 / 120;
  const pts = run.points;
  const bike = mountainBike();
  const p0 = pts[0],
    p1 = pts[3];
  bike.place(on, p0.x, p0.z, Math.atan2(-(p1.x - p0.x), -(p1.z - p0.z)));
  bike.driven = true;
  bike.body.wake();
  const attempt = new MtbTry(run);
  const radius = pts.map((_, i) => (i === 0 || i === pts.length - 1 ? Infinity : turnRadius(pts[i - 1], pts[i], pts[i + 1])));
  // How fast each point can be taken: round its turn at 80% of the trail cornering rating, and
  // over a crest no faster than the bike stays on the ground (the slope's share of gravity and the
  // trail-hugging push, over the crest's bend down).
  const heights = pts.map((p) => on.ground(p.x, p.z, 1e4).y);
  const fastest = pts.map((_, i) => {
    let most = Math.sqrt(0.8 * 0.95 * 9.81 * radius[i]);
    for (let k = 1; k <= 3; k++) {
      if (i < k || i >= pts.length - k) continue;
      const span = k * mtbLineRules.spacing;
      const crest = -(heights[i + k] - 2 * heights[i] + heights[i - k]) / (span * span);
      const slope = Math.atan2(heights[i - k] - heights[i + k], 2 * span);
      if (crest > 0) most = Math.min(most, Math.sqrt((9.81 * Math.cos(slope) * (1 + mtbRules.downforce)) / crest));
    }
    return Math.min(mtbRules.downhillTopSpeed, most);
  });
  let at = 0,
    worst = 0,
    top = 0;
  for (let t = 0; t < run.length / 4; t += sim) {
    const pos = bike.body.position;
    // Where along the line, and how far off it.
    let best = Infinity;
    for (let i = at; i < Math.min(pts.length - 1, at + 20); i++) {
      const a = pts[i],
        b = pts[i + 1];
      const ex = b.x - a.x,
        ez = b.z - a.z;
      const q = Math.max(0, Math.min(1, ((pos.x - a.x) * ex + (pos.z - a.z) * ez) / (ex * ex + ez * ez)));
      const d = Math.hypot(pos.x - (a.x + ex * q), pos.z - (a.z + ez * q));
      if (d < best) {
        best = d;
        at = i;
      }
    }
    worst = Math.max(worst, best);
    if (attempt.step(sim, pos.x, pos.z)) break;
    const speed = Math.max(0, bike.speed);
    top = Math.max(top, speed);
    const look = Math.max(6, Math.min(14, 4 + 0.45 * speed));
    const aim = pts[Math.min(pts.length - 1, at + Math.round(look / mtbLineRules.spacing))];
    const v = bike.body.velocity;
    const heading = speed > 2 ? new V3(v.x, 0, v.z).normalize() : new V3(bike.body.forward.x, 0, bike.body.forward.z).normalize();
    const tx = aim.x - pos.x,
      tz = aim.z - pos.z;
    // Positive to the right (yaw 0 faces -z, right is +x).
    const err = Math.atan2(heading.x * tz - heading.z * tx, heading.x * tx + heading.z * tz);
    const curvature = (2 * Math.sin(err)) / Math.max(1, Math.hypot(tx, tz));
    const steer = Math.max(-1, Math.min(1, (1.6 * curvature * specs.mountainBike.wheelbase) / specs.mountainBike.steer));
    const reach = Math.round((speed * speed) / (2 * 6) / mtbLineRules.spacing) + 8;
    let target = mtbRules.downhillTopSpeed;
    for (let i = at; i < Math.min(pts.length, at + reach); i++) target = Math.min(target, fastest[i]);
    bike.controls = { throttle: speed < target - 0.3 ? 1 : 0, brake: Math.max(0, Math.min(1, (speed - target) * 0.5)), steer, handbrake: false };
    bike.step(sim, on);
  }
  return { finished: attempt.finished, gates: attempt.hitGates, worst, top, time: attempt.elapsed };
}
