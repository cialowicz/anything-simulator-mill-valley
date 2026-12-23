// The sergeant's missions (specs/42-jobs.md#the-sergeants-missions): Getaway, stop a robber's
// car before it reaches its hideout; Escort, keep an armored van moving to the bank through a
// zombie ambush; Roadblock, park across a road before a speeder gets there. Their cars are real
// vehicles the game drives along the roads, as the police do in a chase.
import { Car, type CarControls } from '../physics/car';
import type { Place, Point } from '../world/map';
import { tailRules } from './regulars';
import type { Simulation, VehicleEntry } from './simulation';
import { specs, type ModelId } from './vehicles';
import { aboutTurns, followRoute, pursue, unstick, type Driver, type Roads } from './wanted';

export const missionOrder = ['getaway', 'escort', 'roadblock'] as const;
export type MissionId = (typeof missionOrder)[number];

export const missionNames: Record<MissionId, string> = { getaway: 'Getaway', escort: 'Escort', roadblock: 'Roadblock' };

export const missionRules = {
  /**
   * The robber drives at up to `top` m/s with you close behind, and eases off to `ease` once you're
   * `clear` m back, so any car can catch up. In each mission `road` is how far its car has to drive, m.
   */
  getaway: { near: 300, far: 600, hideout: [1300, 3000] as const, road: [1800, 2800] as const, top: 38, ease: 22, close: 120, clear: 350, wreck: 30, boxed: 3, box: 15, lose: 1200, loseFor: 10, reach: 30, time: 210 },
  escort: { near: 15, far: 80, bank: [1000, 2600] as const, road: [1500, 3000] as const, top: 14, wait: 80, monsters: 25, ambushAt: 0.4, ambushAhead: 60, pack: 4, reach: 25, speed: 8, extra: 120 },
  roadblock: { near: 150, far: 300, from: [600, 1200] as const, road: [900, 1500] as const, speed: 28, block: 12, sees: 60, past: 30, time: 180 },
  /** Ways to drive are picked from `spots` places to set off from or guard, `ends` other ends for each; doubling back once counts as `about` m out. */
  ways: { spots: 4, ends: 12, about: 2000 },
  /** Seconds stuck in all before a mission's car is put back on the road, once you can't see it. */
  lost: 6,
  /** Seconds between plans of its route. */
  replan: 3,
};

type Run =
  | { id: 'getaway'; car: VehicleEntry; driver: Driver; hideout: Point; time: number; boxed: number; behind: number; caught: boolean }
  | { id: 'escort'; car: VehicleEntry; driver: Driver; bank: Point; start: Point; time: number; limit: number; ambushed: boolean }
  | { id: 'roadblock'; car: VehicleEntry; driver: Driver; spot: Place; beyond: Point | null; nearest: number; time: number; stopping: boolean };

/** A driver with nowhere to go yet, or setting off along `route`. */
const freshDriver = (route: Point[] | null = null): Driver => ({ stuck: 0, reverse: 0, lost: 0, route, routeTo: route && route[route.length - 1], along: 0, replan: route ? missionRules.replan : 0 });
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** The way a car faces to set off along `route` (`yaw` if it goes nowhere): toward the first of it at least 6 m on. */
function setOff(route: Point[], yaw: number) {
  const from = route[0],
    to = route.find((p) => dist(p, from) >= 6) ?? route[route.length - 1];
  return dist(to, from) > 0.1 ? Math.atan2(from.x - to.x, from.z - to.z) : yaw;
}

/** Cars the game drives along the roads for a job. */
class RoadCars {
  protected count = 0;

  constructor(protected readonly roads: Roads) {}

  /**
   * A way to drive from one of `spots` to somewhere `range` m from it (or the other way, `toSpot`):
   * the first of a few picks that's `road` m long and never doubles back, or the nearest to it. A
   * hairpin up a narrow street put the cars off the road.
   */
  protected way(spots: Place[], range: readonly [number, number], road: readonly [number, number], toSpot = false) {
    const W = missionRules.ways;
    let best: { spot: Place; end: Place; route: Point[]; length: number; miss: number } | null = null;
    for (let i = 0; i < Math.min(W.spots, spots.length); i++) {
      const spot = spots[(this.count * 7 + 3 + i * 977) % spots.length];
      const ends = this.roads.around(spot.x, spot.z, range[0], range[1]);
      for (let j = 0; j < Math.min(W.ends, ends.length); j++) {
        const end = ends[(this.count * 7 + 3 + j * 977) % ends.length];
        const route = (toSpot ? this.roads.route?.(end, spot) : this.roads.route?.(spot, end)) ?? null;
        if (!route || route.length < 2) continue;
        const length = route.reduce((sum, p, k) => (k ? sum + dist(route[k - 1], p) : 0), 0);
        const miss = Math.max(0, road[0] - length, length - road[1]) + aboutTurns(route) * W.about;
        if (!best || miss < best.miss) best = { spot, end, route, length, miss };
        if (!miss) return best;
      }
      if (best && best.miss < W.about) return best;
    }
    return best;
  }

  /** A new car driven by the game, on the road at `at`, its nose to `route`: turning round in the street, one ended up among the houses. */
  protected spawn(sim: Simulation, model: ModelId, at: Place, route: Point[], paint: number): VehicleEntry {
    const spec = specs[model];
    const yaw = setOff(route, at.yaw);
    if (spec.kind !== 'car') throw new Error('Missions drive cars');
    const physics = new Car(spec);
    physics.place(sim.world, at.x, at.z, yaw);
    physics.body.wake();
    physics.driven = true;
    const id = `mission-${model}-${++this.count}`;
    const entry: VehicleEntry = { id, model, spec, spot: { id, model, x: at.x, z: at.z, yaw }, physics, complete: false, taken: false, condition: 100, dents: [], paint, mission: true };
    sim.addVehicle(entry);
    return entry;
  }

  /** Drives `car` toward `target` at up to `most` m/s, following the roads and backing out when stuck. */
  protected drive(car: Car, d: Driver, target: Point, most: number, dt: number, sim: Simulation) {
    const at = car.body.position;
    if (d.lost > missionRules.lost && sim.outOfSight(at.x, at.z)) {
      const spot = this.roads.around(at.x, at.z, 0, 80).sort((a, b) => dist(a, at) - dist(b, at))[0];
      const route = spot && this.roads.route?.(spot, target);
      if (route) {
        car.place(sim.world, spot.x, spot.z, setOff(route, spot.yaw));
        Object.assign(d, freshDriver(route));
      } else d.lost = 0;
    }
    car.driven = true;
    car.body.wake();
    let controls: CarControls =
      followRoute(car, d, target, dt, { route: this.roads.route, direct: 40, replan: missionRules.replan, mayPlan: () => true }) ?? pursue(car, target, most, 0, most);
    if (car.speed > most) controls = { ...controls, throttle: 0, brake: Math.max(controls.brake, car.speed > most + 3 ? 0.3 : 0) };
    car.controls = unstick(d, car, controls, dt);
  }

  protected hold(car: Car) {
    car.driven = true;
    car.controls = { throttle: 0, brake: 1, steer: 0, handbrake: true };
  }
}

export class SergeantMissions extends RoadCars {
  run: Run | null = null;

  /** `monsters` for the escort's ambush: where they are, and adding a pack. */
  constructor(
    roads: Roads,
    private readonly monsters?: { monsters: { x: number; z: number; state: string }[]; addGroup(kind: 'zombie', x: number, z: number, n: number): unknown },
  ) {
    super(roads);
  }

  /** Starts mission `id` around you; false if there's no road for it here. */
  start(id: MissionId, sim: Simulation) {
    this.stop(sim);
    const me = sim.active;
    if (id === 'getaway') {
      const R = missionRules.getaway;
      const way = this.way(this.roads.around(me.x, me.z, R.near, R.far), R.hideout, R.road);
      if (!way) return false;
      const car = this.spawn(sim, 'sport', way.spot, way.route, 0x161616);
      this.run = { id, car, driver: freshDriver(way.route), hideout: way.end, time: 0, boxed: 0, behind: 0, caught: false };
      return true;
    }
    if (id === 'escort') {
      const R = missionRules.escort;
      const near = this.roads.around(me.x, me.z, R.near, R.far).sort((a, b) => dist(a, me) - dist(b, me));
      const way = this.way(near.slice(0, 1), R.bank, R.road);
      if (!way) return false;
      const car = this.spawn(sim, 'minivan', way.spot, way.route, 0x6b7078);
      const limit = Math.ceil(way.length / R.speed + R.extra);
      this.run = { id, car, driver: freshDriver(way.route), bank: way.end, start: way.spot, time: 0, limit, ambushed: false };
      return true;
    }
    const R = missionRules.roadblock;
    // It comes along the road to the spot, and races on past.
    const way = this.way(this.roads.around(me.x, me.z, R.near, R.far), R.from, R.road, true);
    if (!way) return false;
    const car = this.spawn(sim, 'sport', way.end, way.route, 0xc8261e);
    this.run = { id, car, driver: freshDriver(way.route), spot: way.spot, beyond: null, nearest: Infinity, time: 0, stopping: false };
    return true;
  }

  /** Ends the mission, taking its car away. */
  stop(sim: Simulation) {
    if (this.run) sim.dropVehicle(this.run.car);
    this.run = null;
  }

  /** Steps the mission; its outcome once it's over (and the mission is then done), else null. */
  step(dt: number, sim: Simulation): { won: boolean; message: string } | null {
    const r = this.run;
    if (!r) return null;
    const car = r.car.physics as Car;
    const at = car.body.position;
    const me = sim.active;
    const end = (won: boolean, message: string) => {
      this.run = null;
      sim.dropVehicle(r.car);
      return { won, message };
    };
    if (r.id === 'getaway') {
      const R = missionRules.getaway;
      r.time += dt;
      if (r.caught || r.car.condition <= R.wreck || r.car.burnt) {
        // Wrecked: pulls over, then the officers take it from here.
        r.caught = true;
        this.hold(car);
        return Math.abs(car.speed) < 1 ? end(true, 'Got them! The robbers are under arrest.') : null;
      }
      const near = dist(at, me) <= R.box;
      r.boxed = near && Math.abs(car.speed) < 1 ? r.boxed + dt : 0;
      if (r.boxed >= R.boxed) {
        r.caught = true;
        return null;
      }
      r.behind = dist(at, me) > R.lose ? r.behind + dt : 0;
      if (dist(at, r.hideout) <= R.reach || r.behind >= R.loseFor || r.time >= R.time) return end(false, 'The robbers got away!');
      const left = Math.min(1, Math.max(0, (dist(at, me) - R.close) / (R.clear - R.close)));
      this.drive(car, r.driver, r.hideout, R.top + (R.ease - R.top) * left, dt, sim);
      return null;
    }
    if (r.id === 'escort') {
      const R = missionRules.escort;
      r.time += dt;
      if (r.car.condition <= 0 || r.car.burnt) return end(false, 'The van was wrecked!');
      if (dist(at, r.bank) <= R.reach) return end(true, 'The van made it to the bank. Nice work!');
      if (r.time >= r.limit) return end(false, 'Too slow: the bank closed for the day.');
      // Two fifths of the way: an ambush of zombies up ahead.
      const total = dist(r.start, r.bank);
      if (!r.ambushed && total > 0 && 1 - dist(at, r.bank) / total >= R.ambushAt) {
        r.ambushed = true;
        const d = dist(at, r.bank) || 1;
        this.monsters?.addGroup('zombie', at.x + ((r.bank.x - at.x) / d) * R.ambushAhead, at.z + ((r.bank.z - at.z) / d) * R.ambushAhead, R.pack);
        sim.message('Zombies ahead! Clear the way for the van.', 3);
      }
      const monsters = this.monsters?.monsters.some((m) => m.state !== 'defeated' && dist(m, at) < R.monsters) ?? false;
      if (dist(at, me) > R.wait || monsters) this.hold(car);
      else this.drive(car, r.driver, r.bank, R.top, dt, sim);
      return null;
    }
    const R = missionRules.roadblock;
    r.time += dt;
    // Blocked: your vehicle stopped on the spot, the one you're in or the one you left there
    // (not a parked car of the town's that happens to stand there).
    const yours = [sim.current, sim.lastDriven()].filter((e): e is VehicleEntry => e !== undefined && e !== r.car);
    const blocked = yours.some((e) => dist(e.physics.body.position, r.spot) <= R.block && Math.abs(e.physics.speed) < 1);
    if (!r.stopping && blocked && dist(at, r.spot) <= R.sees) r.stopping = true;
    if (r.stopping) {
      car.driven = true;
      car.controls = { throttle: 0, brake: 1, steer: 0, handbrake: false };
      return Math.abs(car.speed) < 0.5 ? end(true, 'Roadblock worked! The speeder is stopped.') : null;
    }
    // Through the spot and on past it: it got away.
    const off = dist(at, r.spot);
    r.nearest = Math.min(r.nearest, off);
    if (r.nearest < R.sees && off > r.nearest + R.past) return end(false, 'The speeder got through!');
    if (r.time > R.time) return end(false, 'The speeder turned off somewhere. Better luck next time!');
    const f = car.body.forward;
    if (!r.beyond && off < R.block) r.beyond = { x: at.x + f.x * 200, z: at.z + f.z * 200 };
    this.drive(car, r.driver, r.beyond ?? r.spot, R.speed, dt, sim);
    return null;
  }

  /** What to do now, and where. */
  objective(): { text: string; target: { x: number; z: number; label: string; radius?: number } } | null {
    const r = this.run;
    if (!r) return null;
    const p = r.car.physics.body.position;
    if (r.id === 'getaway') return { text: r.caught ? 'Getaway · the robbers are pulling over' : 'Getaway · stop the black sports car', target: { x: p.x, z: p.z, label: 'Robbers' } };
    if (r.id === 'escort') return { text: 'Escort · keep the armored van moving to the bank', target: { x: p.x, z: p.z, label: 'Van' } };
    return { text: 'Roadblock · park across the road before the speeder gets there', target: { x: r.spot.x, z: r.spot.z, label: 'Block here', radius: missionRules.roadblock.block } };
  }
}

const tailCars: readonly ModelId[] = ['sedan', 'hatchback', 'wagon', 'coupe'];
const tailPaints = [0x2f6f5a, 0x7a2f3a, 0x5a6f8a, 0xb0752c];

/** The car a fare wants followed (specs/42-jobs.md#regulars): off along the roads, waiting if you drop back, then parked. */
export class TailedCar extends RoadCars {
  private car: VehicleEntry | null = null;
  private driver = freshDriver();
  private end: Point = { x: 0, z: 0 };
  private time = 0;
  private behind = 0;
  private seen = 0;
  private kept = 0;
  private parked = false;
  /** Ones left parked, till you can't see them. */
  private left: VehicleEntry[] = [];

  /** Pulls out near you; false with no road for it here. */
  start(sim: Simulation) {
    this.stop(sim);
    const me = sim.active;
    const way = this.way(this.roads.around(me.x, me.z, tailRules.near, tailRules.far), tailRules.end, tailRules.road);
    if (!way) return false;
    const pick = this.count % tailCars.length;
    this.car = this.spawn(sim, tailCars[pick], way.spot, way.route, tailPaints[pick]);
    this.driver = freshDriver(way.route);
    this.end = way.end;
    this.time = this.behind = this.seen = this.kept = 0;
    this.parked = false;
    return true;
  }

  /** Where it is now. */
  at() {
    const p = this.car?.physics.body.position;
    return p ? { x: p.x, z: p.z } : this.end;
  }

  /** Leaves it parked where it is; it goes once you can't see it. */
  stop(sim: Simulation) {
    if (this.car) {
      this.hold(this.car.physics as Car);
      this.left.push(this.car);
    }
    this.car = null;
    this.tidy(sim);
  }

  tidy(sim: Simulation) {
    this.left = this.left.filter((e) => {
      const p = e.physics.body.position;
      if (!sim.outOfSight(p.x, p.z)) return true;
      sim.dropVehicle(e);
      return false;
    });
  }

  /** Drives it on: how far off you are, whether it's parked or lost, and the share of the way you've kept your distance. */
  step(dt: number, sim: Simulation): { gap: number; parked: boolean; lost: boolean; share: number } {
    const T = tailRules;
    if (!this.car) return { gap: Infinity, parked: false, lost: true, share: 0 };
    const car = this.car.physics as Car;
    const gap = dist(car.body.position, sim.active);
    this.time += dt;
    this.behind = gap > T.lose ? this.behind + dt : 0;
    if (!this.parked && (dist(car.body.position, this.end) <= T.reach || this.time > T.time || this.car.condition <= 0 || this.car.burnt)) this.parked = true;
    if (this.parked || gap > T.wait) this.hold(car);
    else this.drive(car, this.driver, this.end, T.top + (T.ease - T.top) * Math.min(1, Math.max(0, (gap - T.close) / (T.clear - T.close))), dt, sim);
    // Counted from when you first caught up with it.
    if (!this.parked && (this.seen > 0 || gap <= T.keep[1])) {
      this.seen += dt;
      if (gap >= T.keep[0] && gap <= T.keep[1]) this.kept += dt;
    }
    return { gap, parked: this.parked && Math.abs(car.speed) < 1, lost: this.behind >= T.loseFor, share: this.seen > 0 ? this.kept / this.seen : 0 };
  }
}
