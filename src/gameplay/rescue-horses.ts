// Loose Horses (specs/57-rescues.md#webshot--webbing-and-swinging): the paddock fence is down at
// Horse Hill, and six horses wander toward the road and its traffic. A web on a horse ties it in a
// soft cocoon, saved; the stable hand leads it home. One that reaches the road is caught by a
// deputy's trailer, as not saved.
import type { Simulation, Target } from './simulation';
import type { HorsesSite } from './rescue-sites';
import type { RescueScene, ScenePerson, SceneProp } from './rescue-runner';

export const horsesRules = {
  rescueTime: 150,
  /** When each reaches the road, s after you arrive, if nothing stops it. */
  arrive: [55, 70, 85, 100, 115, 130],
  /** The cocoon holds this long, s, before the stable hand leads it home at `home` m/s. */
  lead: 6,
  home: 1.4,
  /** At the road within this, m. */
  road: 3,
  radius: 1.1,
};

type HorseState = 'loose' | 'webbed' | 'led' | 'home' | 'lost';

export interface LooseHorse {
  x: number;
  z: number;
  yaw: number;
  state: HorseState;
  /** Its pace toward the road, m/s, and seconds since it was webbed. */
  speed: number;
  t: number;
}

export class HorsesScene implements RescueScene {
  readonly total: number;
  readonly rescueTime = horsesRules.rescueTime;
  readonly center;
  readonly landing;
  slips = 0;
  readonly horses: LooseHorse[];
  private began = false;
  private time = 0;

  constructor(
    private readonly site: HorsesSite,
    private readonly ground: (x: number, z: number) => number,
  ) {
    this.center = site.center;
    this.landing = site.landing;
    this.horses = site.horses.map((h, i) => {
      const d = Math.hypot(h.to.x - h.from.x, h.to.z - h.from.z);
      return { x: h.from.x, z: h.from.z, yaw: Math.atan2(-(h.to.x - h.from.x), -(h.to.z - h.from.z)), state: 'loose', speed: d / horsesRules.arrive[i % horsesRules.arrive.length], t: 0 };
    });
    this.total = this.horses.length;
  }

  saved() {
    return this.horses.filter((h) => h.state === 'webbed' || h.state === 'led' || h.state === 'home').length;
  }

  over() {
    return this.horses.every((h) => h.state !== 'loose');
  }

  begin() {
    this.began = true;
  }

  step(dt: number, sim: Simulation, say: (text: string) => void) {
    if (!this.began) return;
    this.time += dt;
    const yard = this.site.yard;
    for (const [i, h] of this.horses.entries()) {
      if (h.state === 'loose') {
        const to = this.site.horses[i].to;
        const d = Math.hypot(to.x - h.x, to.z - h.z);
        if (d <= horsesRules.road) {
          h.state = 'lost';
          say('One’s made the road. The deputy’s trailer has it.');
          continue;
        }
        const k = Math.min(1, (h.speed * dt) / d);
        h.yaw = Math.atan2(-(to.x - h.x), -(to.z - h.z));
        h.x += (to.x - h.x) * k;
        h.z += (to.z - h.z) * k;
      } else if (h.state === 'webbed') {
        h.t += dt;
        if (h.t >= horsesRules.lead) h.state = 'led';
      } else if (h.state === 'led') {
        const d = Math.hypot(yard.x - h.x, yard.z - h.z);
        if (d < 6) {
          h.state = 'home';
          continue;
        }
        const k = Math.min(1, (horsesRules.home * dt) / d);
        h.yaw = Math.atan2(-(yard.x - h.x), -(yard.z - h.z));
        h.x += (yard.x - h.x) * k;
        h.z += (yard.z - h.z) * k;
      }
    }
    void sim;
  }

  targets(x: number, z: number, range: number): Target[] {
    const out: Target[] = [];
    for (const h of this.horses) {
      if (h.state !== 'loose' || Math.hypot(h.x - x, h.z - z) > range + 2) continue;
      const y = this.ground(h.x, h.z);
      out.push({
        kind: 'animal',
        x: h.x,
        z: h.z,
        y0: y,
        y1: y + 2.2,
        radius: horsesRules.radius,
        hit: (_damage, _push, _point, _melee, weapon) => {
          if (weapon !== 'web' || h.state !== 'loose') return;
          h.state = 'webbed';
          h.t = 0;
        },
      });
    }
    return out;
  }

  timeUp(_sim: Simulation, say: (text: string) => void) {
    let n = 0;
    for (const h of this.horses)
      if (h.state === 'loose') {
        h.state = 'lost';
        n++;
      }
    if (n) say(`The deputies are rounding up the last ${n === 1 ? 'one' : n}.`);
  }

  action() {
    return null;
  }

  objective(sim: Simulation) {
    const w = sim.walker;
    const loose = this.horses.filter((h) => h.state === 'loose');
    const next = loose.reduce((a, b) => (Math.hypot(b.x - w.x, b.z - w.z) < Math.hypot(a.x - w.x, a.z - w.z) ? b : a), loose[0] ?? this.horses[0]);
    return { text: `Web the horses before they reach the road: ${loose.length} loose`, target: { x: next.x, z: next.z, label: 'Horse' } };
  }

  stop() {}

  people(): ScenePerson[] {
    // The stable hand, leading the first horse on its way home.
    const led = this.horses.find((h) => h.state === 'led');
    if (!led) return [];
    const x = led.x + Math.cos(led.yaw) * 1.2,
      z = led.z - Math.sin(led.yaw) * 1.2;
    return [{ key: 'hand', x, y: this.ground(x, z), z, yaw: led.yaw, pose: 'walk', look: 'ranger', speed: horsesRules.home }];
  }

  props(): SceneProp[] {
    const out: SceneProp[] = [];
    for (const [i, h] of this.horses.entries()) {
      if (h.state === 'lost') continue;
      const y = this.ground(h.x, h.z);
      out.push({ key: `horse${i}`, kind: 'horse', x: h.x, y, z: h.z, yaw: h.yaw, size: i });
      if (h.state === 'webbed') out.push({ key: `cocoon${i}`, kind: 'cocoon', x: h.x, y, z: h.z, yaw: h.yaw });
    }
    return out;
  }

  shaking() {
    return 0;
  }

  cars() {
    return [];
  }
}
