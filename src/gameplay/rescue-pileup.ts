// Pile-up in the Smoke (specs/57-rescues.md#wolfclaw--clawing-and-healing): three crashed cars on
// Shoreline Highway, a driver trapped behind each jammed door, brush fire beside the road. Two
// slashes of Wolfclaw's claws tear a door off, and its driver runs to the ambulance upwind. The
// fire hurts anyone standing in it and spreads every 20 s; a car with fire beside it for 15 s is
// too hot to reach, and the fire crew takes its driver out.
import { Car } from '../physics/car';
import type { HitWeapon, Simulation, VehicleEntry } from './simulation';
import { specs, type ModelId } from './vehicles';
import type { PileupSite } from './rescue-sites';
import type { RescueScene, ScenePerson, SceneProp } from './rescue-runner';

export const pileupRules = {
  rescueTime: 120,
  /** Slashes to tear a door off; slashes closer together than `again` s are one swing. */
  slashes: 2,
  again: 0.2,
  /** A fire patch's reach (radius, m) and what it does to anyone in it, health a second. */
  patch: 3,
  burn: 8,
  /** It spreads to a new patch every `spread` s; a car with a patch within `reach` m for `cook` s is lost. */
  spread: 20,
  reach: 5,
  cook: 15,
  /** The freed run to the ambulance at this pace, m/s. */
  run: 3,
};

const models: ModelId[] = ['sedan', 'pickup', 'hatchback'];
const paints = [0x6b6f75, 0x8a2f24, 0x2f4a6b];

type State = 'trapped' | 'running' | 'safe' | 'lost';

interface Trapped {
  state: State;
  car: VehicleEntry;
  slashes: number;
  lastSlash: number;
  /** Seconds the fire's been at this car. */
  heat: number;
  x: number;
  z: number;
  yaw: number;
}

export class PileupScene implements RescueScene {
  readonly total: number;
  readonly rescueTime = pileupRules.rescueTime;
  readonly center;
  readonly landing;
  slips = 0;
  /** Cars lost to the fire. */
  lost = 0;
  /** The patches burning. */
  readonly burning: { x: number; z: number }[];
  private drivers: Trapped[];
  private clock = -1;
  private time = 0;
  private spreadNext = 0;
  private count = 0;

  constructor(
    private readonly site: PileupSite,
    sim: Simulation,
  ) {
    this.center = site.center;
    this.landing = site.landing;
    this.burning = site.fires.map((p) => ({ ...p }));
    this.drivers = site.cars.map((c, i) => {
      const car = this.spawn(sim, models[i % models.length], c, paints[i % paints.length]);
      return { state: 'trapped', car, slashes: 0, lastSlash: -Infinity, heat: 0, x: c.x, z: c.z, yaw: c.yaw };
    });
    this.total = this.drivers.length;
  }

  /** Slashes each car's door has taken. */
  get slashes() {
    return this.drivers.map((d) => d.slashes);
  }

  private spawn(sim: Simulation, model: ModelId, at: { x: number; z: number; yaw: number }, paint: number): VehicleEntry {
    const spec = specs[model];
    if (spec.kind !== 'car') throw new Error('The pile-up is of cars');
    const physics = new Car(spec);
    physics.place(sim.world, at.x, at.z, at.yaw);
    const id = `rescue-pileup-${model}-${++this.count}`;
    const entry: VehicleEntry = { id, model, spec, spot: { id, model, x: at.x, z: at.z, yaw: at.yaw }, physics, complete: false, taken: false, condition: 35, dents: [], paint, mission: true };
    sim.addVehicle(entry);
    return entry;
  }

  saved() {
    return this.drivers.filter((d) => d.state === 'running' || d.state === 'safe').length;
  }

  over() {
    return this.drivers.every((d) => d.state !== 'trapped');
  }

  begin() {
    this.clock = 0;
    this.spreadNext = pileupRules.spread;
  }

  step(dt: number, sim: Simulation, say: (text: string) => void) {
    this.time += dt;
    if (this.clock < 0) return;
    this.clock += dt;
    // The fire spreads.
    if (this.clock >= this.spreadNext) {
      this.spreadNext += pileupRules.spread;
      const next = this.site.spread[this.burning.length - this.site.fires.length];
      if (next) {
        this.burning.push({ ...next });
        say('The fire’s spreading!');
      }
    }
    // Standing in it hurts.
    const w = sim.walker;
    if (sim.mode === 'foot' && this.burning.some((p) => Math.hypot(p.x - w.x, p.z - w.z) < pileupRules.patch) && w.y - sim.world.ground(w.x, w.z, w.y + 1).y < 1.5) sim.hurt(pileupRules.burn * dt, true);
    const amb = this.site.ambulance;
    for (const d of this.drivers) {
      if (d.state === 'trapped') {
        const b = d.car.physics.body.position;
        const near = this.burning.some((p) => Math.hypot(p.x - b.x, p.z - b.z) < pileupRules.reach);
        d.heat = near ? d.heat + dt : 0;
        if (d.heat >= pileupRules.cook) {
          d.state = 'lost';
          this.lost++;
          say('That car’s too hot to reach. The fire crew will get that driver out.');
        }
        continue;
      }
      if (d.state !== 'running') continue;
      const dist = Math.hypot(amb.x - d.x, amb.z - d.z);
      if (dist < 3) {
        d.state = 'safe';
        continue;
      }
      const k = Math.min(1, (pileupRules.run * dt) / dist);
      d.yaw = Math.atan2(-(amb.x - d.x), -(amb.z - d.z));
      d.x += (amb.x - d.x) * k;
      d.z += (amb.z - d.z) * k;
    }
  }

  /** A hit on one of the pile-up's cars: claws count toward its door; nothing hurts it. */
  vehicleHit(e: VehicleEntry, weapon: HitWeapon | undefined) {
    const d = this.drivers.find((q) => q.car === e);
    if (!d) return false;
    if (weapon === 'claws' && d.state === 'trapped' && this.time - d.lastSlash >= pileupRules.again) {
      d.lastSlash = this.time;
      d.slashes++;
      if (d.slashes >= pileupRules.slashes) {
        d.state = 'running';
        // Out of the driver's door.
        const b = d.car.physics.body.position;
        d.x = b.x + Math.cos(d.yaw) * 1.6;
        d.z = b.z - Math.sin(d.yaw) * 1.6;
      }
    }
    return true;
  }

  timeUp(_sim: Simulation, say: (text: string) => void) {
    let n = 0;
    for (const d of this.drivers)
      if (d.state === 'trapped') {
        d.state = 'lost';
        n++;
      }
    if (n) say(`The fire crew got the last ${n === 1 ? 'driver' : `${n} drivers`} out.`);
  }

  action() {
    return null;
  }

  objective(sim: Simulation) {
    const w = sim.walker;
    const left = this.drivers.filter((d) => d.state === 'trapped');
    const next = left.reduce((a, b) => (dist2(b.car, w) < dist2(a.car, w) ? b : a), left[0] ?? this.drivers[0]);
    const at = next.car.physics.body.position;
    return { text: `Claw the jammed doors open: ${left.length} trapped`, target: { x: at.x, z: at.z, label: 'Trapped' } };
  }

  stop(sim: Simulation) {
    for (const d of this.drivers) sim.dropVehicle(d.car);
  }

  people(sim: Simulation): ScenePerson[] {
    const out: ScenePerson[] = [];
    for (const [i, d] of this.drivers.entries()) {
      if (d.state !== 'running' && d.state !== 'safe') continue;
      const y = sim.world.ground(d.x, d.z, 1e4).y;
      out.push({ key: `driver${i}`, x: d.x, y, z: d.z, yaw: d.yaw, pose: d.state === 'running' ? 'walk' : 'stand', look: 'driver', speed: d.state === 'running' ? pileupRules.run : 0 });
    }
    return out;
  }

  props(): SceneProp[] {
    const a = this.site.ambulance;
    return [{ key: 'ambulance', kind: 'ambulance', x: a.x, y: 0, z: a.z, yaw: a.yaw }, ...this.burning.map((p, i): SceneProp => ({ key: `fire${i}`, kind: 'fire', x: p.x, y: 0, z: p.z, yaw: 0, size: pileupRules.patch }))];
  }

  shaking() {
    return 0;
  }

  cars() {
    return this.drivers.map((d) => d.car);
  }
}

const dist2 = (e: VehicleEntry, w: { x: number; z: number }) => {
  const b = e.physics.body.position;
  return (b.x - w.x) ** 2 + (b.z - w.z) ** 2;
};
