// The sergeant's missions (specs/42-jobs.md#the-sergeants-missions): Getaway, stop a robber's
// car before it reaches its hideout; Escort, keep an armored van moving to the bank through a
// zombie ambush; Roadblock, park across a road before a speeder gets there. Their cars are real
// vehicles the game drives along the roads, as the police do in a chase.
import { Car, type CarControls } from '../physics/car';
import type { Place, Point } from '../world/map';
import type { Simulation, VehicleEntry } from './simulation';
import { specs, type ModelId } from './vehicles';
import { followRoute, pursue, type Driver, type Roads } from './wanted';

export const missionOrder = ['getaway', 'escort', 'roadblock'] as const;
export type MissionId = (typeof missionOrder)[number];

export const missionNames: Record<MissionId, string> = { getaway: 'Getaway', escort: 'Escort', roadblock: 'Roadblock' };

export const missionRules = {
  getaway: { near: 300, far: 600, hideout: [2000, 3000] as const, wreck: 30, boxed: 3, box: 15, lose: 1200, loseFor: 10, reach: 30, time: 180 },
  escort: { near: 15, far: 80, bank: [1500, 3000] as const, top: 14, wait: 80, monsters: 25, ambushAt: 0.4, ambushAhead: 60, pack: 4, reach: 25, speed: 8, extra: 120 },
  roadblock: { near: 150, far: 300, from: [900, 1200] as const, speed: 28, block: 12, sees: 60, past: 30 },
  /** Seconds stuck before a mission's car backs up. */
  stuck: 2,
};

type Run =
  | { id: 'getaway'; car: VehicleEntry; driver: Driver; hideout: Point; time: number; boxed: number; behind: number; caught: boolean }
  | { id: 'escort'; car: VehicleEntry; driver: Driver; bank: Point; start: Point; time: number; limit: number; ambushed: boolean }
  | { id: 'roadblock'; car: VehicleEntry; driver: Driver; spot: Place; from: Point; beyond: Point; stopping: boolean };

const freshDriver = (): Driver => ({ stuck: 0, reverse: 0, lost: 0, route: null, routeTo: null, along: 0, replan: 0 });
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

export class SergeantMissions {
  run: Run | null = null;
  private count = 0;

  /** `monsters` for the escort's ambush: where they are, and adding a pack. */
  constructor(
    private readonly roads: Roads,
    private readonly monsters?: { monsters: { x: number; z: number; state: string }[]; addGroup(kind: 'zombie', x: number, z: number, n: number): unknown },
  ) {}

  /** Starts mission `id` around you; false if there's no road for it here. */
  start(id: MissionId, sim: Simulation) {
    this.stop(sim);
    const me = sim.active;
    const pick = (at: Point, range: readonly [number, number]) => {
      const spots = this.roads.around(at.x, at.z, range[0], range[1]);
      return spots.length ? spots[(this.count * 7 + 3) % spots.length] : null;
    };
    if (id === 'getaway') {
      const R = missionRules.getaway;
      const start = pick(me, [R.near, R.far]);
      const hideout = start && pick(start, R.hideout);
      if (!start || !hideout) return false;
      const car = this.spawn(sim, 'sport', start, 0x161616);
      this.run = { id, car, driver: freshDriver(), hideout, time: 0, boxed: 0, behind: 0, caught: false };
      return true;
    }
    if (id === 'escort') {
      const R = missionRules.escort;
      const start = this.roads.around(me.x, me.z, R.near, R.far).sort((a, b) => dist(a, me) - dist(b, me))[0];
      const bank = start && pick(start, R.bank);
      if (!start || !bank) return false;
      const car = this.spawn(sim, 'minivan', start, 0x6b7078);
      const limit = Math.ceil((dist(start, bank) * 1.3) / R.speed + R.extra);
      this.run = { id, car, driver: freshDriver(), bank, start, time: 0, limit, ambushed: false };
      return true;
    }
    const R = missionRules.roadblock;
    const spot = pick(me, [R.near, R.far]);
    const from = spot && pick(spot, R.from);
    if (!spot || !from) return false;
    // It races on past the spot the way it was going.
    const d = dist(from, spot) || 1;
    const beyond = { x: spot.x + ((spot.x - from.x) / d) * 300, z: spot.z + ((spot.z - from.z) / d) * 300 };
    const car = this.spawn(sim, 'sport', { ...from, yaw: Math.atan2(-(spot.x - from.x), -(spot.z - from.z)) }, 0xc8261e);
    this.run = { id, car, driver: freshDriver(), spot, from, beyond, stopping: false };
    return true;
  }

  /** Ends the mission, taking its car away. */
  stop(sim: Simulation) {
    if (this.run) sim.dropVehicle(this.run.car);
    this.run = null;
  }

  /** A new car driven by the game, on the road at `at`. */
  private spawn(sim: Simulation, model: ModelId, at: Place, paint: number): VehicleEntry {
    const spec = specs[model];
    if (spec.kind !== 'car') throw new Error('Missions drive cars');
    const physics = new Car(spec);
    physics.place(sim.world, at.x, at.z, at.yaw);
    physics.body.wake();
    physics.driven = true;
    const id = `mission-${model}-${++this.count}`;
    const entry: VehicleEntry = { id, model, spec, spot: { id, model, x: at.x, z: at.z, yaw: at.yaw }, physics, complete: false, taken: false, condition: 100, dents: [], paint, mission: true };
    sim.addVehicle(entry);
    return entry;
  }

  /** Drives `car` toward `target` at up to `most` m/s, following the roads and backing out when stuck. */
  private drive(car: Car, d: Driver, target: Point, most: number, dt: number) {
    car.driven = true;
    car.body.wake();
    let controls: CarControls =
      followRoute(car, d, target, dt, { route: this.roads.route, direct: 40, replan: 3, mayPlan: () => true }) ?? pursue(car, target, most, 0, most);
    if (controls.throttle > 0 && car.speed > most) controls = { ...controls, throttle: 0 };
    if (d.reverse > 0) {
      d.reverse -= dt;
      controls = { throttle: -1, brake: 0, steer: -controls.steer, handbrake: false };
    } else if (controls.throttle > 0.3 && Math.abs(car.speed) < 1) {
      d.stuck += dt;
      if (d.stuck > missionRules.stuck) {
        d.stuck = 0;
        d.reverse = 1.5;
      }
    } else d.stuck = 0;
    car.controls = controls;
  }

  private hold(car: Car) {
    car.driven = true;
    car.controls = { throttle: 0, brake: 1, steer: 0, handbrake: true };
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
      this.drive(car, r.driver, r.hideout, car.spec.topSpeed, dt);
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
      else this.drive(car, r.driver, r.bank, R.top, dt);
      return null;
    }
    const R = missionRules.roadblock;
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
    // Past the spot along its way: it got through.
    const dx = r.spot.x - r.from.x,
      dz = r.spot.z - r.from.z;
    const len = Math.hypot(dx, dz) || 1;
    if (((at.x - r.spot.x) * dx + (at.z - r.spot.z) * dz) / len > R.past) return end(false, 'The speeder got through!');
    this.drive(car, r.driver, r.beyond, R.speed, dt);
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
