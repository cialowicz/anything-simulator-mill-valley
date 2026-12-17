import { describe, expect, it } from 'vitest';
import {
  bolinasRules,
  standOffer,
  buildBolinasFarm,
  carrySpeedFactor,
  cargoAccess,
  CornMazeTry,
  cornMazeMedal,
  loadCornMazeBest,
  loadPumpkinHaulBest,
  mazeHaunted,
  MazeHaunts,
  PumpkinHaulTry,
  pumpkinHaulMedal,
  pumpkinVarieties,
  saveCornMazeBest,
  savePumpkinHaulBest,
  tractorSpot,
  vehicleCargoSlots,
  type MazeRunnerState,
} from '../../src/gameplay/bolinas-patch';
import {
  ChunkinCannon,
  chunkinMedal,
  chunkinRules,
  chunkinTargets,
  loadChunkinBest,
  muzzleSpeed,
  predictLanding,
  saveChunkinBest,
} from '../../src/gameplay/chunkin';
import { farmCrowdSize, farmOpen, FarmVisitors, Hayride, hayrideLoop, hayrideRules, lotCars, lotSpots } from '../../src/gameplay/farm-visitors';
import { passengerCars } from '../../src/gameplay/fleet';
import { cornMazeMesh, pumpkinMesh } from '../../src/world/farm-models';
import { saveKeys } from '../../src/gameplay/saves';
import { specs } from '../../src/gameplay/vehicles';
import { engineForStyle, engines } from '../../src/audio/mix';
import { V3 } from '../../src/physics/math';

const flatGround = (x: number, z: number) => ({ y: 59, nx: 0, ny: 1, nz: 0, x, z });
const flat = () => 59;
const memory = () => {
  const mem = new Map<string, string>();
  return { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
};

// Audit C5: Farmer Dale's counter answered E before a nearer scale or stand.
describe("the farm stand's E: the nearest of its three offers", () => {
  const { stand, scale } = bolinasRules;
  const counter = { x: stand.x - 0.8, z: stand.z + 1.4 };
  it('Farmer Dale at the counter, the haul at the scale or the stand, whichever is nearest within reach', () => {
    expect(standOffer(counter.x, counter.z + 1)).toBe('dale');
    expect(standOffer(scale.x - 0.3, scale.z)).toBe('scale');
    // Behind the counter, nearer the stand's middle than the counter: the stand's haul.
    expect(standOffer(stand.x - 0.3, stand.z - 0.6)).toBe('stand');
    expect(standOffer(stand.x, stand.z + 20)).toBeNull();
  });
});

describe('Phase 4 · Bolinas pumpkin patch, farm tractor and corn maze', () => {
  it('places the Bolinas patch and corn maze on open mesa clear of the air base and lagoon', () => {
    const farm = buildBolinasFarm((x, z) => flatGround(x, z).y);
    // Clear of Bolinas Mesa Air Base (-14994, -994) by >1 km.
    expect(Math.hypot(farm.stand.x - -14994, farm.stand.z - -994)).toBeGreaterThan(1000);
    expect(farm.pumpkins.length).toBeGreaterThanOrEqual(36);
    // Varied pumpkin sizes from small to giant prize pumpkins.
    const weights = farm.pumpkins.map((p) => p.weight);
    expect(Math.min(...weights)).toBeLessThan(15);
    expect(Math.max(...weights)).toBeGreaterThan(100);
    // Hay bales and scarecrow present.
    expect(farm.hayBales.length).toBeGreaterThanOrEqual(4);
    expect(farm.scarecrow).toBeDefined();
    // Tractor parks beside the farm stand.
    const spot = tractorSpot(farm);
    expect(spot.id).toBe('tractor');
    expect(spot.model).toBe('tractor');
    expect(Math.hypot(spot.x - farm.stand.x, spot.z - farm.stand.z)).toBeLessThan(20);
  });

  it('defines the farm tractor with a 30 mph top speed, high torque and diesel engine', () => {
    const t = specs.tractor;
    expect(t.kind).toBe('car');
    expect(t.topSpeed).toBeCloseTo(30 * 0.44704, 4);
    expect(t.power).toBeGreaterThanOrEqual(160_000);
    expect(t.drive).toBe('all');
    expect(engineForStyle('tractor')).toBe(engines.diesel);
  });

  it('slows walk speed more for heavier pumpkins and lets you pick up, set down and load cargo slots', () => {
    expect(carrySpeedFactor(8)).toBeGreaterThan(0.9);
    expect(carrySpeedFactor(150)).toBeLessThan(0.6);
    expect(carrySpeedFactor(150)).toBeGreaterThan(0.35);

    expect(vehicleCargoSlots('tractor').length).toBe(6);
    expect(vehicleCargoSlots('pickup').length).toBe(3);
    expect(vehicleCargoSlots('spooky').length).toBe(12);
    // Richardson Bay's Hercules is the Cal Fire tanker: the same hold.
    expect(vehicleCargoSlots('tanker')).toEqual(vehicleCargoSlots('spooky'));
    expect(vehicleCargoSlots('sedan').length).toBe(1);
    expect(vehicleCargoSlots('mountainBike').length).toBe(0);

    const farm = buildBolinasFarm(() => 59);
    const p0 = farm.pumpkins[0];
    expect(farm.pickUp(p0.id)).toBe(true);
    expect(farm.carried?.id).toBe(p0.id);

    // Load into the farm tractor hay-wagon (6 slots).
    expect(farm.loadIntoVehicle('tractor', 'tractor', 1)).toBe(true);
    expect(farm.carried).toBeNull();
    expect(p0.loadedIn).toEqual({ vehicleId: 'tractor', slot: 0 });

    // C-130 requires ramp open (>0.5) to load.
    const p1 = farm.pumpkins[1];
    farm.pickUp(p1.id);
    expect(farm.loadIntoVehicle('spooky-1', 'spooky', 0)).toBe(false);
    expect(farm.loadIntoVehicle('cargo', 'tanker', 0)).toBe(false);
    expect(farm.loadIntoVehicle('spooky-1', 'spooky', 1)).toBe(true);
    expect(p1.loadedIn).toEqual({ vehicleId: 'spooky-1', slot: 0 });

    // Dropping a pumpkin from the C-130's open ramp releases it into free-fall and smashes on hard impact.
    const dropped = farm.dropFromRamp(
      'spooky-1',
      { x: 0, y: 120, z: 0 },
      { x: 0, y: 0, z: -40 },
      (v: V3) => new V3(v.x, v.y + 120, v.z),
    );
    expect(dropped?.id).toBe(p1.id);
    expect(p1.loadedIn).toBeNull();
    // Simulate falling to ground at y = 59.
    for (let i = 0; i < 60; i++) farm.stepPumpkins(0.1, () => 59);
    expect(p1.smashed).toBe(true);
  });

  it('smashes pumpkins on hits/blasts and scores the timed pumpkin haul by weight', () => {
    const farm = buildBolinasFarm(() => 59);
    const p = farm.pumpkins[2];
    expect(farm.smash(p.id)).toBe(true);
    expect(p.smashed).toBe(true);
    expect(farm.pickUp(p.id)).toBe(false);

    const haul = new PumpkinHaulTry(farm);
    // Set a giant pumpkin on the farm stand's scale.
    const giant = farm.pumpkins.find((x) => !x.smashed && x.weight > 100)!;
    farm.pickUp(giant.id);
    farm.setOnScale(59);
    haul.step(0.5, farm);
    expect(haul.weight).toBeCloseTo(giant.weight, 1);
    expect(haul.count).toBe(1);

    expect(pumpkinHaulMedal(50)).toBeNull();
    expect(pumpkinHaulMedal(130)).toBe('Bronze');
    expect(pumpkinHaulMedal(270)).toBe('Silver');
    expect(pumpkinHaulMedal(460)).toBe('Gold');

    const store = memory();
    savePumpkinHaulBest(store, 310);
    expect(loadPumpkinHaulBest(store)).toBe(310);
  });

  it('builds a solvable solid-walled corn maze and enforces on-foot timed runs', () => {
    const farm = buildBolinasFarm(() => 59);
    const maze = farm.maze;
    expect(maze.walls.length).toBeGreaterThan(20);
    expect(maze.wallHeight).toBeCloseTo(2.8, 1);

    // Every wall blocks solid contact below wallHeight and clears above it.
    for (const w of [maze.walls[0], maze.walls[Math.floor(maze.walls.length / 2)], maze.walls[maze.walls.length - 1]]) {
      const mx = (w.x1 + w.x2) / 2;
      const mz = (w.z1 + w.z2) / 2;
      expect(maze.solidContact(mx, mz, 0.35, 59, 60.8, () => 59)).not.toBeNull();
      expect(maze.solidContact(mx, mz, 0.35, 62.5, 64.2, () => 59)).toBeNull();
    }

    // Solvable path exists from entrance cell to center cell via BFS.
    expect(maze.solvable()).toBe(true);

    // Mounting a vehicle or flying/jumping over stalks disqualifies.
    const dqVehicle = new CornMazeTry(maze);
    dqVehicle.step(2, { x: maze.center.x + 6, y: 59, z: maze.center.z, onFoot: false, flying: false, groundY: 59 });
    expect(dqVehicle.disqualified).toBe(true);

    const dqJump = new CornMazeTry(maze);
    dqJump.step(2, { x: maze.center.x + 6, y: 62.2, z: maze.center.z, onFoot: true, flying: false, groundY: 59 });
    expect(dqJump.disqualified).toBe(true);

    const store = memory();
    saveCornMazeBest(store, 38.4);
    expect(loadCornMazeBest(store)).toBeCloseTo(38.4, 1);
    expect(bolinasRules.maze.wallHeight).toBe(2.8);
  });

  it('offers the cargo deck only at the deck, so E at the driver door still gets in a loaded tractor', () => {
    const slots = [
      { x: 0, z: 2 },
      { x: 0, z: 3 },
    ];
    // Standing at the driver door (door 0.4 m away), the deck 2.5 m behind: get in wins.
    expect(cargoAccess(slots, 1.0, 0.1, 0.4)).toBe(false);
    // Standing beside the deck, door far: the deck wins.
    expect(cargoAccess(slots, 1.2, 2.4, 3.5)).toBe(true);
    // Too far from every slot: nothing.
    expect(cargoAccess(slots, 6, 2, Infinity)).toBe(false);
    // No door within reach (moving vehicle, say): the deck within reach still works.
    expect(cargoAccess(slots, 0.5, 2.9, Infinity)).toBe(true);
  });
});

describe('R6 · The Bolinas farm (specs/52-autumn.md#r6--the-bolinas-farm)', () => {
  it("parks the lot's cars as real cars you can get in, each in its own paint, where the visitors load them", () => {
    const spots = lotSpots();
    const cars = lotCars();
    expect(spots).toHaveLength(cars.length);
    expect(new Set(spots.map((s) => s.id)).size).toBe(spots.length);
    spots.forEach((s, i) => {
      expect(s.id).toBe(`farm-lot-${i}`);
      expect([...passengerCars, 'pickup']).toContain(s.model);
      expect(s).toMatchObject({ x: cars[i].x, z: cars[i].z, yaw: cars[i].yaw, paint: cars[i].paint });
    });
  });

  it('runs visitors and the hayride only in autumn by day, sized by graphics level', () => {
    expect(farmCrowdSize('ultra')).toBe(24);
    expect(farmCrowdSize('high')).toBe(24);
    expect(farmCrowdSize('medium')).toBe(14);
    expect(farmCrowdSize('low')).toBe(8);
    expect(farmOpen('autumn', 12)).toBe(true);
    expect(farmOpen('autumn', 9.5)).toBe(false);
    expect(farmOpen('autumn', 18.5)).toBe(false);
    expect(farmOpen('summer', 12)).toBe(false);
    expect(farmOpen('winter', 12)).toBe(false);

    const farm = buildBolinasFarm(flat);
    const visitors = new FarmVisitors(farm);
    const ride = new Hayride();
    const run = (season: 'summer' | 'autumn' | 'winter', hour: number, quality: 'low' | 'medium' | 'high' | 'ultra', seconds = 1) => {
      for (let t = 0; t < seconds; t += 0.1) {
        visitors.step(0.1, { season, hour, quality }, flat);
        ride.step(0.1, farmOpen(season, hour), visitors.blockers());
      }
    };
    run('summer', 12, 'ultra');
    expect(visitors.visitors.length).toBe(0);
    run('autumn', 21, 'ultra');
    expect(visitors.visitors.length).toBe(0);
    expect(ride.running).toBe(false);
    run('autumn', 12, 'medium');
    expect(visitors.visitors.length).toBe(14);
    run('autumn', 12, 'low');
    expect(visitors.visitors.length).toBe(8);
    run('autumn', 12, 'ultra');
    expect(visitors.visitors.length).toBe(24);
    expect(visitors.visitors.filter((v) => v.state === 'ride').length).toBeGreaterThanOrEqual(2);
    expect(visitors.visitors.some((v) => v.child)).toBe(true);
    expect(ride.running).toBe(true);

    // Over a few minutes families pick pumpkins, carry them to the lot and kids climb the bales.
    const seen = new Set<string>();
    let carried = false;
    for (let t = 0; t < 300; t += 0.1) {
      visitors.step(0.1, { season: 'autumn', hour: 13, quality: 'ultra' }, flat);
      for (const v of visitors.visitors) {
        seen.add(v.state);
        if (v.carrying) carried = true;
      }
    }
    expect(seen).toContain('pick');
    expect(seen).toContain('load');
    expect(seen).toContain('play');
    expect(carried).toBe(true);
    // Nobody walks into the corn maze.
    for (const v of visitors.visitors) expect(farm.maze.inside(v.x, v.z, -0.5)).toBe(false);

    // A hit knocks a visitor over as a rag doll; they get up again.
    const v = visitors.visitors.find((q) => q.state !== 'ride')!;
    visitors.knock(v, new V3(6, 2, 0));
    expect(v.doll).toBeTruthy();
    expect(visitors.blockers().length).toBeGreaterThan(0);
  });

  it('loops the hayride 600 m at 3 m/s with a 20 s stop at the stand', () => {
    const loop = hayrideLoop();
    expect(loop.length).toBeGreaterThan(585);
    expect(loop.length).toBeLessThan(615);
    const farm = buildBolinasFarm(flat);
    // The loop stays clear of the maze, the patch and the stand.
    for (let s = 0; s < loop.length; s += 2) {
      const p = loop.at(s);
      expect(farm.maze.inside(p.x, p.z, 6)).toBe(false);
      expect(Math.hypot(p.x - farm.stand.x, p.z - farm.stand.z)).toBeGreaterThan(8);
    }
    const ride = new Hayride();
    let stopped = 0;
    let moved = 0;
    let last = ride.pose();
    for (let t = 0; t < 230; t += 0.1) {
      ride.step(0.1, true, []);
      const p = ride.pose();
      const d = Math.hypot(p.x - last.x, p.z - last.z);
      if (d < 1e-4) stopped += 0.1;
      else expect(d / 0.1).toBeLessThan(hayrideRules.speed + 0.05);
      moved += d;
      last = p;
    }
    expect(stopped).toBeGreaterThan(19);
    expect(stopped).toBeLessThan(26);
    expect(moved).toBeGreaterThan(560);
    // Stops at the stand.
    expect(Math.hypot(loop.at(hayrideRules.stopAt).x - farm.stand.x, loop.at(hayrideRules.stopAt).z - farm.stand.z)).toBeLessThan(25);
    // Someone in front of the tractor holds it up.
    const held = new Hayride();
    held.step(25, true, []);
    const before = held.pose();
    const ahead = { x: before.x - Math.sin(before.yaw) * 6, z: before.z - Math.cos(before.yaw) * 6 };
    held.step(1, true, [ahead]);
    const after = held.pose();
    expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThan(0.01);
  });

  it('plays a chunkin round of six scripted shots to gold, scoring distance plus target bonuses', () => {
    const targets = chunkinTargets();
    expect(targets.map((t) => t.bonus).sort((a, b) => a - b)).toEqual([50, 100, 150, 200, 300]);
    expect(muzzleSpeed(0)).toBe(20);
    expect(muzzleSpeed(1)).toBe(75);
    // The longest shot is about 237 m, so gold takes a target.
    let longest = 0;
    for (let e = 15; e <= 60; e++) longest = Math.max(longest, predictLanding(0, (e * Math.PI) / 180, 75, flat).distance);
    expect(longest).toBeGreaterThan(225);
    expect(longest).toBeLessThan(250);
    expect(longest * 6).toBeLessThan(chunkinRules.medals.gold);

    const farm = buildBolinasFarm(flat);
    const cannon = new ChunkinCannon(farm, true);
    expect(cannon.shotsLeft).toBe(6);
    const plan = ['car', 'car', 'ring220', 'ring150', 'scarecrow', 'ring80'];
    const dt = 1 / 60;
    for (const id of plan) {
      const t = targets.find((q) => q.id === id)!;
      const c = chunkinRules.cannon;
      const yaw = Math.atan2(-(t.x - c.x), -(t.z - c.z));
      const elevation = (35 * Math.PI) / 180;
      // The speed that lands on the target, then hold fire until the gauge reaches it.
      const want = Math.hypot(t.x - c.x, t.z - c.z);
      let lo = 20,
        hi = 75;
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (predictLanding(yaw, elevation, mid, flat).distance < want) lo = mid;
        else hi = mid;
      }
      cannon.aim(yaw, elevation);
      let fired = false;
      for (let i = 0; i < 600 && !fired; i++) fired = cannon.trigger(dt, muzzleSpeed(cannon.pressure) < lo) !== null;
      expect(fired).toBe(true);
      let landed = null;
      for (let i = 0; i < 2000 && !landed; i++) landed = cannon.step(dt, flat);
      expect(landed).not.toBeNull();
      expect(landed!.target).toBe(id);
      expect(landed!.distance).toBeGreaterThan(want - 6);
      // The pumpkin smashed where it landed.
      expect(farm.pumpkins[landed!.pumpkin].smashed).toBe(true);
      for (let i = 0; i < 120; i++) cannon.step(dt, flat);
    }
    expect(cannon.done).toBe(true);
    expect(cannon.total).toBeGreaterThanOrEqual(chunkinRules.medals.gold);
    expect(cannon.medal()).toBe('Gold');
    expect(chunkinMedal(599)).toBeNull();
    expect(chunkinMedal(600)).toBe('Bronze');
    expect(chunkinMedal(1000)).toBe('Silver');

    // Aim is held within ±40° of yaw and 15–60° of elevation.
    const single = new ChunkinCannon(farm, false);
    single.aim(2, 2);
    expect(single.yaw).toBeCloseTo(chunkinRules.cannon.yaw + chunkinRules.yawLimit, 5);
    expect(single.elevation).toBeCloseTo(chunkinRules.elevation[1], 5);
    single.aim(-2, 0);
    expect(single.elevation).toBeCloseTo(chunkinRules.elevation[0], 5);

    expect(saveKeys.pumpkinChunkin.kind).toBe('progress');
    const store = memory();
    saveChunkinBest(store, 1620);
    expect(loadChunkinBest(store)).toBe(1620);
  });

  it('loads a carried pumpkin for a single shot outside a round', () => {
    const farm = buildBolinasFarm(flat);
    const p = farm.pumpkins.find((q) => !q.crate)!;
    farm.pickUp(p.id);
    const cannon = new ChunkinCannon(farm, false);
    expect(cannon.loadCarried()).toBe(true);
    expect(farm.carried).toBeNull();
    cannon.aim(0, 0.6);
    let shot = null;
    for (let i = 0; i < 60 && !shot; i++) shot = cannon.trigger(1 / 60, i < 30);
    expect(shot?.id).toBe(p.id);
    let landed = null;
    for (let i = 0; i < 2000 && !landed; i++) landed = cannon.step(1 / 60, flat);
    expect(landed?.distance).toBeGreaterThan(20);
    expect(p.smashed).toBe(true);
    expect(cannon.done).toBe(true);
  });

  it('counts a hauled pumpkin only on the scale or unloaded at the stand, not carried past', () => {
    const farm = buildBolinasFarm(flat);
    const haul = new PumpkinHaulTry(farm);
    const a = farm.pumpkins.find((p) => !p.crate && p.weight > 20)!;
    farm.pickUp(a.id);
    // Carried right across the scale: not counted.
    a.x = bolinasRules.scale.x;
    a.z = bolinasRules.scale.z;
    haul.step(0.5, farm);
    expect(haul.count).toBe(0);
    // Set on the scale: counted once, then moved to the stand's display.
    expect(farm.setOnScale(59)).toBe(a);
    haul.step(0.5, farm);
    haul.step(0.5, farm);
    expect(haul.count).toBe(1);
    expect(haul.weight).toBe(a.weight);
    expect(Math.hypot(a.x - bolinasRules.scale.x, a.z - bolinasRules.scale.z)).toBeGreaterThan(bolinasRules.haul.scaleRadius);
    // Unloaded from the tractor beside the stand: counted.
    const b = farm.pumpkins.find((p) => !p.crate && p !== a && p.weight > 20)!;
    farm.pickUp(b.id);
    farm.loadIntoVehicle('tractor', 'tractor');
    const u = farm.unloadFromVehicle('tractor')!;
    expect(haul.unloaded(u, farm.stand.x + 4, farm.stand.z)).toBe(true);
    expect(haul.count).toBe(2);
    // Unloaded far away: not counted.
    farm.setDown(0, 59, 0);
    const c = farm.pumpkins.find((p) => !p.crate && p !== a && p !== b)!;
    farm.pickUp(c.id);
    farm.loadIntoVehicle('tractor', 'tractor');
    expect(haul.unloaded(farm.unloadFromVehicle('tractor')!, farm.stand.x + 60, farm.stand.z)).toBe(false);
    expect(haul.count).toBe(2);
  });

  it('remakes the patch: about 120 pumpkins of four varieties with ribbed bodies', () => {
    const farm = buildBolinasFarm(flat);
    const field = farm.pumpkins.filter((p) => !p.crate);
    expect(field.length).toBeGreaterThanOrEqual(110);
    expect(field.length).toBeLessThanOrEqual(130);
    expect(new Set(field.map((p) => p.variety))).toEqual(new Set(pumpkinVarieties));
    expect(farm.pumpkins.filter((p) => p.crate).length).toBe(chunkinRules.shots);
    for (const v of pumpkinVarieties) {
      const m = pumpkinMesh(v);
      expect(m.triangleCount).toBeGreaterThan(150);
      expect(m.triangleCount).toBeLessThan(700);
    }
  });

  it('builds a 21 × 21 maze solvable through all five punch stations, with a lookout and stalks under 60k triangles', () => {
    const farm = buildBolinasFarm(flat);
    const maze = farm.maze;
    expect(maze.cols).toBe(21);
    expect(maze.rows).toBe(21);
    expect(maze.cellSize).toBe(3);
    // The same maze on every device.
    expect(buildBolinasFarm(flat).maze.walls).toEqual(maze.walls);
    expect(maze.stations.length).toBe(5);
    for (const s of maze.stations) {
      expect(maze.deadEnd(s.col, s.row)).toBe(true);
      expect(maze.path(maze.entrance, s).length).toBeGreaterThan(1);
    }
    // Five stations spread out: no two within 15 m.
    for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) expect(Math.hypot(maze.stations[i].x - maze.stations[j].x, maze.stations[i].z - maze.stations[j].z)).toBeGreaterThan(15);

    // A runner following the shortest round through all five at a jog finishes with gold.
    const route = maze.tour();
    expect(route.length).toBeGreaterThan(20);
    const run = new CornMazeTry(maze);
    const at = (x: number, z: number, y = 59): MazeRunnerState => ({ x, y, z, onFoot: true, flying: false, groundY: 59 });
    const pts = [{ x: maze.entrance.x + 3, z: maze.entrance.z }, ...route, { x: maze.entrance.x + 3, z: maze.entrance.z }];
    let finished = false;
    const speed = 6;
    for (let i = 1; i < pts.length && !finished; i++) {
      const a = pts[i - 1],
        b = pts[i];
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / (speed * 0.1)));
      for (let k = 1; k <= n && !finished; k++) {
        const ev = run.step(0.1, at(a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n));
        expect(ev).not.toBe('disqualified');
        if (ev === 'finish') finished = true;
      }
    }
    expect(run.punched.every(Boolean)).toBe(true);
    expect(finished).toBe(true);
    expect(run.medal()).toBe('Gold');
    // Gold needs a quick runner: not much slower than the route at a run.
    const meters = route.reduce((sum, p, i) => (i ? sum + Math.hypot(p.x - route[i - 1].x, p.z - route[i - 1].z) : sum), 0);
    expect(bolinasRules.maze.medals.gold).toBeLessThan((meters / 7.5) * 2.2);
    expect(cornMazeMedal(bolinasRules.maze.medals.gold + 1)).toBe('Silver');

    // Coming out without all five punched doesn't finish.
    const early = new CornMazeTry(maze);
    early.step(1, at(maze.entrance.x - 2, maze.entrance.z));
    expect(early.step(1, at(maze.entrance.x + 4, maze.entrance.z))).toBe('incomplete');
    expect(early.done).toBe(false);

    // Standing on the lookout platform isn't jumping over the stalks.
    const top = maze.floorAt(maze.center.x, maze.center.z);
    expect(top).toBeGreaterThan(1.5);
    const look = new CornMazeTry(maze);
    look.step(1, at(maze.center.x, maze.center.z, 59 + top));
    expect(look.disqualified).toBe(false);
    // Its steps climb in rises a walker can take (under 0.5 m).
    for (let s = 0; s < 1; s += 0.05) {
      const a = maze.stairs(s),
        b = maze.stairs(s + 0.05);
      expect(Math.abs(maze.floorAt(b.x, b.z) - maze.floorAt(a.x, a.z))).toBeLessThan(0.5);
    }

    // The stalks: one draw within budget, plain boxes far away.
    const near = cornMazeMesh(maze, flat, 'near');
    const far = cornMazeMesh(maze, flat, 'far');
    expect(near.triangleCount).toBeLessThanOrEqual(60_000);
    expect(near.triangleCount).toBeGreaterThan(20_000);
    expect(far.triangleCount).toBeLessThan(near.triangleCount / 4);
  });

  it('haunts the maze after dark: six figures lunge once each per run', () => {
    expect(mazeHaunted('autumn', 19)).toBe(true);
    expect(mazeHaunted('autumn', 22.9)).toBe(true);
    expect(mazeHaunted('autumn', 23.5)).toBe(false);
    expect(mazeHaunted('autumn', 15)).toBe(false);
    expect(mazeHaunted('summer', 21)).toBe(false);

    const farm = buildBolinasFarm(flat);
    const maze = farm.maze;
    const haunts = new MazeHaunts(maze);
    expect(haunts.figures.length).toBe(6);
    expect(new Set(haunts.figures.map((f) => f.kind))).toEqual(new Set(['scarecrow', 'ghoul']));
    for (const f of haunts.figures) expect(maze.deadEnd(f.col, f.row)).toBe(true);
    // Every figure stands where the round through the stations passes within 3 m.
    const route = maze.tour();
    const lunged = new Map<number, number>();
    const walk = () => {
      for (let i = 1; i < route.length; i++) {
        const a = route[i - 1],
          b = route[i];
        const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.3));
        for (let k = 1; k <= n; k++) for (const f of haunts.step(0.05, a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n, true)) lunged.set(f.id, (lunged.get(f.id) ?? 0) + 1);
      }
    };
    walk();
    expect(lunged.size).toBe(6);
    for (const n of lunged.values()) expect(n).toBe(1);
    // A lunging figure steps toward you, then stops and goes back.
    const f = haunts.figures[0];
    expect(Math.hypot(f.x - f.homeX, f.z - f.homeZ)).toBeLessThan(4);
    // Once each per run: a second pass in the same run stays quiet; a new run scares again.
    walk();
    for (const n of lunged.values()) expect(n).toBe(1);
    haunts.reset();
    walk();
    for (const n of lunged.values()) expect(n).toBe(2);
    // By day they don't move.
    haunts.reset();
    const quiet = haunts.step(0.1, haunts.figures[0].x, haunts.figures[0].z, false);
    expect(quiet.length).toBe(0);

    // A haunted finish is Brave.
    const run = new CornMazeTry(maze, true);
    expect(run.haunted).toBe(true);
  });
});
