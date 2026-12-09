// Earthquake at Tam High (specs/57-rescues.md#mr-hangreen--lifting-and-smashing): four cars tipped
// onto people beside the school. Lifting a car (his throw) frees whoever's under it, and they
// walk to the school's steps; a car thrown into someone freed knocks them over and costs a medal.
// Aftershocks shake the ground every 40 s.
import { Car } from '../physics/car';
import type { Simulation, VehicleEntry } from './simulation';
import { specs, type ModelId } from './vehicles';
import type { QuakeSite } from './rescue-sites';
import type { RescueScene, ScenePerson, SceneProp } from './rescue-runner';

export const quakeRules = {
  rescueTime: 120,
  /** A car this far (m) from where it lay has been lifted off its person. */
  moved: 1.5,
  /** The freed walk to the steps at this pace, m/s. */
  walk: 1.3,
  /** A car moving faster than `speed` m/s within `reach` m of someone freed knocks them over, for `down` s. */
  hit: { speed: 4, reach: 2.2, down: 3 },
  /** An aftershock every `every` s, lasting `length` s. */
  aftershock: { every: 40, length: 2 },
};

const models: ModelId[] = ['sedan', 'hatchback', 'wagon', 'compact'];
const paints = [0x9a2b2b, 0x2d5a8a, 0xd8d4c8, 0x3c6b3f];

type State = 'pinned' | 'walking' | 'knocked' | 'safe' | 'lost';

interface Pinned {
  state: State;
  car: VehicleEntry;
  /** Where the car lay. */
  from: { x: number; z: number };
  x: number;
  z: number;
  yaw: number;
  /** Knocked over: seconds left down. Slipped: already cost a medal. */
  down: number;
  slipped: boolean;
}

export class QuakeScene implements RescueScene {
  readonly total: number;
  readonly rescueTime = quakeRules.rescueTime;
  readonly center;
  readonly landing;
  slips = 0;
  private people_: Pinned[];
  private clock = -1;
  private count = 0;

  constructor(
    private readonly site: QuakeSite,
    sim: Simulation,
  ) {
    this.center = site.center;
    this.landing = site.landing;
    this.people_ = site.cars.map((c, i) => {
      const car = this.spawn(sim, models[i % models.length], c, paints[i % paints.length]);
      return { state: 'pinned', car, from: { x: c.x, z: c.z }, x: c.pinned.x, z: c.pinned.z, yaw: c.pinned.yaw, down: 0, slipped: false };
    });
    this.total = this.people_.length;
  }

  /** A parked car of the scene's, settled on the ground at `at`. */
  private spawn(sim: Simulation, model: ModelId, at: { x: number; z: number; yaw: number }, paint: number): VehicleEntry {
    const spec = specs[model];
    if (spec.kind !== 'car') throw new Error('The quake tips cars');
    const physics = new Car(spec);
    physics.place(sim.world, at.x, at.z, at.yaw);
    const id = `rescue-quake-${model}-${++this.count}`;
    const entry: VehicleEntry = { id, model, spec, spot: { id, model, x: at.x, z: at.z, yaw: at.yaw }, physics, complete: false, taken: false, condition: 100, dents: [], paint, mission: true };
    sim.addVehicle(entry);
    return entry;
  }

  saved() {
    return this.people_.filter((p) => p.state !== 'pinned' && p.state !== 'lost').length;
  }

  over() {
    return this.people_.every((p) => p.state !== 'pinned');
  }

  begin() {
    this.clock = 0;
  }

  step(dt: number, sim: Simulation, say: (text: string) => void) {
    if (this.clock >= 0) {
      const before = Math.floor(this.clock / quakeRules.aftershock.every);
      this.clock += dt;
      if (Math.floor(this.clock / quakeRules.aftershock.every) > before && this.people_.some((p) => p.state === 'pinned')) say('Aftershock! Hurry!');
    }
    const steps = this.site.steps;
    for (const p of this.people_) {
      if (p.state === 'pinned') {
        const b = p.car.physics.body.position;
        if (sim.held === p.car || Math.hypot(b.x - p.from.x, b.z - p.from.z) > quakeRules.moved) {
          p.state = 'walking';
          sim.message(`Free! ${this.saved()} of ${this.total}`, 2.5);
        }
        continue;
      }
      if (p.state === 'knocked') {
        p.down -= dt;
        if (p.down <= 0) p.state = 'walking';
        continue;
      }
      if (p.state !== 'walking') continue;
      // A car flying or rolling into them.
      for (const q of this.people_) {
        const b = q.car.physics.body;
        if (b.velocity.length() < quakeRules.hit.speed || Math.hypot(b.position.x - p.x, b.position.z - p.z) > quakeRules.hit.reach) continue;
        p.state = 'knocked';
        p.down = quakeRules.hit.down;
        if (!p.slipped) {
          p.slipped = true;
          this.slips++;
          say('Careful! That one was already free.');
        }
        break;
      }
      if (p.state !== 'walking') continue;
      const d = Math.hypot(steps.x - p.x, steps.z - p.z);
      if (d < 1) {
        p.state = 'safe';
        continue;
      }
      const k = Math.min(1, (quakeRules.walk * dt) / d);
      p.yaw = Math.atan2(-(steps.x - p.x), -(steps.z - p.z));
      p.x += (steps.x - p.x) * k;
      p.z += (steps.z - p.z) * k;
    }
  }

  timeUp(_sim: Simulation, say: (text: string) => void) {
    let n = 0;
    for (const p of this.people_)
      if (p.state === 'pinned') {
        p.state = 'lost';
        n++;
      }
    if (n) say(`The fire crew got the last ${n === 1 ? 'one' : n} out.`);
  }

  action() {
    return null;
  }

  objective(sim: Simulation) {
    const w = sim.walker;
    const left = this.people_.filter((p) => p.state === 'pinned');
    const next = left.reduce((a, b) => (Math.hypot(b.x - w.x, b.z - w.z) < Math.hypot(a.x - w.x, a.z - w.z) ? b : a), left[0] ?? this.people_[0]);
    return { text: `Lift the cars off them (3 · Throw): ${left.length} pinned`, target: { x: next.from.x, z: next.from.z, label: 'Pinned' } };
  }

  stop(sim: Simulation) {
    for (const p of this.people_) {
      if (sim.held === p.car) sim.held = null;
      sim.dropVehicle(p.car);
    }
  }

  people(sim: Simulation): ScenePerson[] {
    const out: ScenePerson[] = [];
    for (const [i, p] of this.people_.entries()) {
      if (p.state === 'lost') continue;
      const y = sim.world.ground(p.x, p.z, 1e4).y;
      const pose = p.state === 'pinned' ? 'lying' : p.state === 'knocked' ? 'knocked' : p.state === 'walking' ? 'walk' : 'stand';
      out.push({ key: `pinned${i}`, x: p.x, y, z: p.z, yaw: p.yaw, pose, wave: p.state === 'pinned', look: 'student', speed: pose === 'walk' ? quakeRules.walk : 0 });
    }
    return out;
  }

  props(): SceneProp[] {
    return [];
  }

  shaking() {
    if (this.clock < 0) return 0;
    const t = this.clock % quakeRules.aftershock.every;
    // The first comes 40 s in, not at the start.
    return this.clock >= quakeRules.aftershock.every && t < quakeRules.aftershock.length ? 1 - t / quakeRules.aftershock.length : 0;
  }

  cars() {
    return this.people_.map((p) => p.car);
  }
}
