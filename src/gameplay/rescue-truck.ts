// Runaway Truck (specs/57-rescues.md#webshot--webbing-and-swinging): a delivery truck with failed
// brakes rolls down Summit Avenue toward the junction at its foot, faster where it's steep, as
// fast as the bends let it, weaving. Each web that hits it drags off a quarter of its speed, no
// more than one a second; four stop it. The medal is by how far down it got.
import type { Medal } from './activities';
import type { Simulation, Target } from './simulation';
import type { TruckSite } from './rescue-sites';
import type { RescueScene, ScenePerson, SceneProp } from './rescue-runner';
import { along } from './road-path';

export const truckRules = {
  /** The clock: long enough for the roll down, which ends it either way. */
  rescueTime: 150,
  /** Top speed, m/s, and the sideways grip the bends allow, m/s². */
  top: 25,
  grip: 4.5,
  /** Its slowest roll, m/s: the brakes are gone. */
  least: 5,
  /** Rolling drag, m/s² per m/s. */
  drag: 0.03,
  /** How far it weaves off the road's line, m, and how fast, rad/s. */
  weave: 1.2,
  weaveRate: 0.9,
  /** Each web takes this share of its speed; webs closer together than `gap` s don't count; `stop` webs stop it. */
  drag1: 0.25,
  gap: 1,
  stop: 4,
  /** The truck as three circles along its length (m apart), this wide (radius) and high. */
  length: 7.5,
  radius: 1.3,
  height: 3.4,
};

export class TruckScene implements RescueScene {
  readonly total = 1;
  readonly rescueTime = truckRules.rescueTime;
  readonly center;
  readonly landing;
  slips = 0;
  /** The truck: how far up the road from its foot, its speed, where it is, webs taken and whether it's stopped. */
  readonly truck: { d: number; v: number; x: number; y: number; z: number; yaw: number; webs: number; stopped: boolean; crashed: boolean };
  private time = 0;
  private lastWeb = -Infinity;
  private rolling = false;

  constructor(private readonly site: TruckSite) {
    this.center = site.center;
    this.landing = site.landing;
    const a = along(site.path, site.start);
    this.truck = { d: site.start, v: 0, x: a.x, y: 0, z: a.z, yaw: Math.atan2(a.dx, a.dz), webs: 0, stopped: false, crashed: false };
  }

  saved() {
    return this.truck.stopped ? 1 : 0;
  }

  over() {
    return this.truck.stopped || this.truck.crashed;
  }

  begin(sim: Simulation) {
    this.rolling = true;
    this.place(sim);
  }

  /** The speed the road's bends allow `d` m up it, looking 25 m ahead (down). */
  private bendLimit(d: number) {
    const path = this.site.path;
    const a = along(path, d),
      b = along(path, d - 25);
    const turn = Math.acos(Math.max(-1, Math.min(1, a.dx * b.dx + a.dz * b.dz)));
    if (turn < 1e-3) return truckRules.top;
    const radius = 25 / turn;
    return Math.min(truckRules.top, Math.sqrt(truckRules.grip * radius));
  }

  step(dt: number, sim: Simulation, say: (text: string) => void) {
    this.say = say;
    this.time += dt;
    const t = this.truck;
    if (!this.rolling || t.stopped || t.crashed) {
      this.place(sim);
      return;
    }
    const path = this.site.path;
    // Downhill pull, less drag; held to what the bends allow (it scrapes round them).
    const ahead = along(path, t.d - 5),
      here = along(path, t.d);
    const h = (p: { x: number; z: number }) => sim.world.ground(p.x, p.z, 1e4).y;
    const slope = (h(here) - h(ahead)) / 5;
    const pull = 9.8 * Math.sin(Math.atan(Math.max(0, slope))) - truckRules.drag * t.v;
    t.v = Math.max(truckRules.least, Math.min(this.bendLimit(t.d), t.v + pull * dt));
    t.d -= t.v * dt;
    if (t.d <= 0) {
      t.d = 0;
      t.crashed = true;
      say('It hit the junction’s runaway gravel. The driver’s shaken but okay.');
    }
    this.place(sim);
  }

  /** Where the truck is: on the road's line, weaving off it, facing downhill. */
  private place(sim: Simulation) {
    const t = this.truck;
    const a = along(this.site.path, t.d);
    const off = t.stopped || !this.rolling ? 0 : Math.sin(this.time * truckRules.weaveRate) * truckRules.weave;
    t.x = a.x + a.dz * off;
    t.z = a.z - a.dx * off;
    t.y = sim.world.ground(t.x, t.z, 1e4).y;
    // Downhill is against the path's direction.
    t.yaw = Math.atan2(a.dx, a.dz);
  }

  /** A web on the truck: it drags, if it's been a second since the last. */
  private web(say?: (text: string) => void) {
    const t = this.truck;
    if (t.stopped || t.crashed || this.time - this.lastWeb < truckRules.gap) return;
    this.lastWeb = this.time;
    t.webs++;
    t.v *= 1 - truckRules.drag1;
    if (t.webs >= truckRules.stop) {
      t.v = 0;
      t.stopped = true;
    }
    say?.(t.stopped ? 'Stopped it! The driver’s okay.' : `It’s slowing! ${truckRules.stop - t.webs} more.`);
  }

  /** Nova, for what a web hit does: the last step's. */
  private say: ((text: string) => void) | null = null;

  targets(x: number, z: number, range: number): Target[] {
    const t = this.truck;
    if (Math.hypot(t.x - x, t.z - z) > range + truckRules.length) return [];
    const fx = -Math.sin(t.yaw),
      fz = -Math.cos(t.yaw);
    return [-1, 0, 1].map((k) => ({
      kind: 'vehicle' as const,
      x: t.x + fx * k * (truckRules.length / 3),
      z: t.z + fz * k * (truckRules.length / 3),
      y0: t.y,
      y1: t.y + truckRules.height,
      radius: truckRules.radius,
      hit: (_damage, _push, _point, _melee, weapon) => {
        if (weapon === 'web') this.web((text) => this.say?.(text));
      },
    }));
  }

  timeUp() {
    this.truck.crashed = true;
  }

  action() {
    return null;
  }

  objective() {
    const t = this.truck;
    return { text: `Web the runaway truck to a stop: ${t.webs} of ${truckRules.stop} webs`, target: { x: t.x, z: t.z, label: 'Runaway truck' } };
  }

  medal(): Medal | null {
    if (!this.truck.stopped) return null;
    // How far down it got, as a share of the way to the foot.
    const gone = 1 - this.truck.d / this.site.start;
    return gone < 1 / 3 ? 'gold' : gone < 2 / 3 ? 'silver' : 'bronze';
  }

  stop() {}

  people(): ScenePerson[] {
    const t = this.truck;
    if (!t.stopped && !t.crashed) return [];
    // The driver, out and waving his thanks by the cab.
    const fx = -Math.sin(t.yaw),
      fz = -Math.cos(t.yaw);
    const x = t.x + fx * 2.5 + fz * 2,
      z = t.z + fz * 2.5 - fx * 2;
    return [{ key: 'driver', x, y: t.y, z, yaw: t.yaw + Math.PI / 2, pose: 'stand', wave: true, look: 'driver' }];
  }

  props(): SceneProp[] {
    const t = this.truck;
    return [{ key: 'truck', kind: 'truck', x: t.x, y: t.y, z: t.z, yaw: t.yaw }];
  }

  shaking() {
    return 0;
  }

  cars() {
    return [];
  }
}
