// Bus on the Brink (specs/57-rescues.md#mr-hangreen--lifting-and-smashing): a school bus has skidded
// off a bend on Panoramic Highway and hangs nose-out over the drop, its back wheels on the road.
// Mr. Hangreen grabs the back bumper (E) and walks backward to drag it up, at most 0.5 m/s; let go
// and it slides out again. Its tip meter fills while it's over the edge and he isn't holding it,
// and empties while he is. With all its wheels on the road the kids climb out; a full tip meter
// brings a tow truck's winch instead, and no medal.
import { Car } from '../physics/car';
import { Quat, V3 } from '../physics/math';
import type { Simulation, VehicleEntry } from './simulation';
import { specs } from './vehicles';
import type { BusSite } from './rescue-sites';
import type { RescueScene, ScenePerson, SceneProp } from './rescue-runner';

export const busRules = {
  rescueTime: 90,
  /** How far its nose is out past the road's edge to start, m. */
  start: 5,
  /** The most it comes back a second while dragged, m/s; how fast it slides out when let go. */
  drag: 0.5,
  slide: 0.12,
  /** Its nose can go no further out than this before it tips. */
  most: 7.5,
  /** The tip meter: filling a second at `over` m out (more the further), emptying while held. */
  fill: 1 / 40,
  drain: 1 / 12,
  /** Back on the road once its nose is this far inside the edge (all wheels up). */
  safe: -1,
  /** Holding: within this of the back bumper, m. */
  grab: 3,
  /** The kids aboard. */
  kids: 8,
  /** How the bus tips down at the nose per meter out, rad. */
  pitch: 0.035,
};

export class BusScene implements RescueScene {
  readonly total = busRules.kids;
  readonly rescueTime = busRules.rescueTime;
  readonly center;
  readonly landing;
  slips = 0;
  /** How far its nose is out past the edge, m, and its tip meter, 0–1. */
  out = busRules.start;
  tip = 0;
  held = false;
  private result: 'hanging' | 'saved' | 'winched' = 'hanging';
  private bus: VehicleEntry;
  private readonly length: number;
  private clock = -1;
  /** The kids, once out: walking to the roadside. */
  private kidsOut: { x: number; z: number; yaw: number }[] = [];

  constructor(
    private readonly site: BusSite,
    sim: Simulation,
  ) {
    this.center = site.center;
    this.landing = site.landing;
    const spec = specs.schoolBus;
    if (spec.kind !== 'car') throw new Error('The school bus is a car');
    this.length = spec.length;
    const physics = new Car(spec);
    const id = 'rescue-bus';
    const yaw = this.yaw();
    physics.place(sim.world, site.edge.x, site.edge.z, yaw);
    this.bus = { id, model: 'schoolBus', spec, spot: { id, model: 'schoolBus', x: site.edge.x, z: site.edge.z, yaw }, physics, complete: false, taken: false, condition: 70, dents: [], mission: true };
    sim.addVehicle(this.bus);
    this.pin();
  }

  /** Facing out over the drop: the model's −z forward. */
  private yaw() {
    return Math.atan2(-this.site.out.x, -this.site.out.z);
  }

  /** The middle of the bus, `over` m nose-out past the edge. */
  private middle() {
    const s = this.out - this.length / 2;
    const e = this.site.edge;
    return { x: e.x + this.site.out.x * s, z: e.z + this.site.out.z * s };
  }

  /** Its back bumper, on the road. */
  bumper() {
    const s = this.out - this.length;
    const e = this.site.edge;
    return { x: e.x + this.site.out.x * s, y: e.y, z: e.z + this.site.out.z * s };
  }

  /** Holds the bus where the scene has it: back wheels on the road, nose down over the edge. */
  private pin() {
    const b = this.bus.physics.body;
    const m = this.middle();
    const pitch = -Math.max(0, this.out) * busRules.pitch;
    const e = this.site.edge;
    b.position.x = m.x;
    b.position.z = m.z;
    b.position.y = e.y + 1.2 + Math.sin(pitch) * (this.length / 2);
    b.orientation = Quat.fromYawPitchRoll(this.yaw(), pitch, 0);
    b.velocity = new V3();
    b.angular = new V3();
  }

  saved() {
    return this.result === 'saved' ? this.total : 0;
  }

  /** Back on the road, or winched. */
  over() {
    return this.result !== 'hanging';
  }

  begin() {
    this.clock = 0;
  }

  /** How far (x, z) is out along the drop's direction from the edge, m. */
  private outOf(p: { x: number; z: number }) {
    return (p.x - this.site.edge.x) * this.site.out.x + (p.z - this.site.edge.z) * this.site.out.z;
  }

  step(dt: number, sim: Simulation, say: (text: string) => void) {
    const w = sim.walker;
    if (this.result !== 'hanging') {
      this.pin();
      for (const k of this.kidsOut) {
        // Off to the inside of the bend, away from the edge.
        const s = this.outOf(k);
        if (s > -14) {
          k.x -= this.site.out.x * 1.5 * dt;
          k.z -= this.site.out.z * 1.5 * dt;
        }
      }
      return;
    }
    if (this.clock < 0) {
      this.pin();
      return;
    }
    this.clock += dt;
    // Still holding: Mr. Hangreen, on his feet, at the bumper.
    if (this.held) {
      const back = this.bumper();
      if (sim.hero !== 'hangreen' || sim.helpless || sim.mode !== 'foot' || Math.hypot(w.x - back.x, w.z - back.z) > busRules.grab + 1) {
        this.held = false;
        say('You let go! It’s sliding!');
      }
    }
    if (this.held) {
      // It comes as far as he's walked back, no faster than it can be dragged; and holding on, he
      // can't walk away from it faster than that either.
      const want = this.outOf(w) + 0.8 + this.length;
      if (want < this.out) this.out = Math.max(want, this.out - busRules.drag * dt);
      const lag = this.out - this.length - 0.8 - this.outOf(w);
      if (lag > 0.7) {
        w.x += this.site.out.x * (lag - 0.7);
        w.z += this.site.out.z * (lag - 0.7);
      }
      this.tip = Math.max(0, this.tip - busRules.drain * dt);
    } else {
      this.out = Math.min(busRules.most, this.out + busRules.slide * dt);
      if (this.out > 0) this.tip = Math.min(1, this.tip + busRules.fill * dt * (0.5 + this.out / busRules.start));
    }
    if (this.out <= busRules.safe) {
      this.result = 'saved';
      this.held = false;
      const back = this.bumper();
      this.kidsOut = Array.from({ length: busRules.kids }, (_, i) => ({ x: back.x - this.site.out.x * (1 + (i % 4)) + this.site.out.z * ((i >> 2) * 1.2 - 0.6), z: back.z - this.site.out.z * (1 + (i % 4)) - this.site.out.x * ((i >> 2) * 1.2 - 0.6), yaw: this.yaw() + Math.PI }));
      sim.message('All its wheels on the road! The kids are climbing out, cheering!', 4);
    } else if (this.tip >= 1) {
      this.result = 'winched';
      this.held = false;
      say('A tow truck’s winch has it. That was too close.');
    }
    this.pin();
  }

  action(sim: Simulation) {
    if (sim.hero !== 'hangreen' || sim.helpless || sim.mode !== 'foot' || this.result !== 'hanging') return null;
    if (this.held) return { label: 'Let go', run: () => void (this.held = false) };
    const back = this.bumper();
    if (Math.hypot(sim.walker.x - back.x, sim.walker.z - back.z) > busRules.grab) return null;
    return {
      label: 'Grab the bumper',
      run: () => {
        this.held = true;
        sim.message('Got it! Walk back to drag it up', 3);
      },
    };
  }

  timeUp(_sim: Simulation, say: (text: string) => void) {
    if (this.result !== 'hanging') return;
    this.result = 'winched';
    this.held = false;
    say('A tow truck’s winch has it now.');
  }

  objective() {
    const back = this.bumper();
    const tip = Math.round(this.tip * 100);
    return { text: this.held ? `Walk back to drag it up · ${Math.max(0, this.out - busRules.safe).toFixed(1)} m to go · tipping ${tip}%` : `Grab the bus's back bumper (E) · tipping ${tip}%`, target: { x: back.x, z: back.z, label: 'Bus' } };
  }

  stop(sim: Simulation) {
    sim.dropVehicle(this.bus);
  }

  people(sim: Simulation): ScenePerson[] {
    return this.kidsOut.map((k, i) => ({ key: `kid${i}`, x: k.x, y: sim.world.ground(k.x, k.z, 1e4).y, z: k.z, yaw: k.yaw, pose: 'stand', wave: true, look: 'student' }));
  }

  props(): SceneProp[] {
    return [];
  }

  shaking() {
    return 0;
  }

  cars() {
    return [this.bus];
  }
}
