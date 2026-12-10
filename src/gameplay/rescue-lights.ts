// Lights in the Dark (specs/57-rescues.md#brooding-benevolent-billionaire--gliding-and-gadgets):
// at night, three hikers are lost in the woods on Mt. Tam's north side, each flashing a light every
// few seconds. Spot the lights from the air, glide down and land within `reach` m of each; E gives
// a flare, and a ranger's truck comes for them. The north wind blowing up the slopes lifts the cape,
// and the grapple gets him back up for the next.
import type { Simulation } from './simulation';
import type { LightsSite } from './rescue-sites';
import type { RescueScene, ScenePerson, SceneProp } from './rescue-runner';

export const lightsRules = {
  rescueTime: 240,
  /** Each light flashes for `on` s every `every` s. */
  every: 3,
  on: 0.5,
  /** E gives a flare within this, m, on foot. */
  reach: 10,
  /**
   * The ridge wind: from the north, rising up slopes that climb southward; full `lift` m/s on a
   * slope of `slope` or steeper, up to `above` m over the ground, within `range` m of the scene.
   */
  lift: 3,
  slope: 0.35,
  above: 80,
  range: 1500,
};

/** The ridge wind's lift at (x, z), m/s: the north wind blowing up a slope that climbs to the south. */
export function ridgeLift(height: (x: number, z: number) => number, x: number, z: number) {
  const rise = (height(x, z + 15) - height(x, z - 15)) / 30;
  if (rise <= 0) return 0;
  return lightsRules.lift * Math.min(1, rise / lightsRules.slope);
}

export interface LostHiker {
  safe: boolean;
  /** Found by the rangers when time ran out. */
  handed: boolean;
}

export class LightsScene implements RescueScene {
  readonly total: number;
  readonly rescueTime = lightsRules.rescueTime;
  readonly center;
  readonly landing;
  slips = 0;
  readonly hikers: LostHiker[];
  private time = 0;
  /** His height over the ground, last step, for the lift. */
  private above = Infinity;

  constructor(
    private readonly site: LightsSite,
    private readonly ground: (x: number, z: number) => number,
  ) {
    this.center = site.center;
    this.landing = site.landing;
    this.hikers = site.hikers.map(() => ({ safe: false, handed: false }));
    this.total = this.hikers.length;
  }

  /** Whether hiker `i`'s light is on now. */
  flashing(i: number) {
    const h = this.hikers[i];
    if (h.safe || h.handed) return false;
    return (this.time + i * 1.1) % lightsRules.every < lightsRules.on;
  }

  saved() {
    return this.hikers.filter((h) => h.safe).length;
  }

  over() {
    return this.hikers.every((h) => h.safe || h.handed);
  }

  begin() {}

  step(dt: number, sim: Simulation) {
    this.time += dt;
    const w = sim.walker;
    this.above = w.y - this.ground(w.x, w.z);
  }

  lift(x: number, z: number) {
    if (this.above > lightsRules.above || Math.hypot(x - this.center.x, z - this.center.z) > lightsRules.range) return 0;
    return ridgeLift(this.ground, x, z);
  }

  /** The hiker not yet safe within reach of him on foot, if any. */
  private near(sim: Simulation) {
    const w = sim.walker;
    if (sim.mode !== 'foot' || w.airborne || w.glide) return -1;
    let best = -1,
      d = lightsRules.reach;
    for (const [i, p] of this.site.hikers.entries()) {
      const k = Math.hypot(p.x - w.x, p.z - w.z);
      if (!this.hikers[i].safe && !this.hikers[i].handed && k <= d) {
        d = k;
        best = i;
      }
    }
    return best;
  }

  timeUp(_sim: Simulation, say: (text: string) => void) {
    let n = 0;
    for (const h of this.hikers)
      if (!h.safe && !h.handed) {
        h.handed = true;
        n++;
      }
    if (n) say(`The rangers have the search now. They’ll find the last ${n === 1 ? 'one' : n}.`);
  }

  action(sim: Simulation) {
    const i = this.near(sim);
    if (i < 0) return null;
    return {
      label: 'Give a flare',
      run: () => {
        this.hikers[i].safe = true;
        const left = this.hikers.filter((h) => !h.safe && !h.handed).length;
        sim.message(left ? `Flare’s lit. A ranger’s on the way. ${left} still out there.` : 'Flare’s lit. A ranger’s on the way.', 3);
      },
    };
  }

  objective() {
    const left = this.hikers.filter((h) => !h.safe && !h.handed).length;
    return { text: `Find the hikers’ lights and give each a flare: ${left} lost`, target: { x: this.center.x, z: this.center.z, label: 'Search area' } };
  }

  stop() {}

  people(): ScenePerson[] {
    return this.site.hikers.map((p, i) => ({ key: `hiker${i}`, x: p.x, y: p.y, z: p.z, yaw: i * 2.1, pose: 'stand', wave: !this.hikers[i].safe, look: 'hiker' }));
  }

  props(): SceneProp[] {
    const out: SceneProp[] = [];
    for (const [i, p] of this.site.hikers.entries()) {
      if (this.hikers[i].safe) out.push({ key: `flare${i}`, kind: 'flare', x: p.x + 1.5, y: p.y, z: p.z + 1, yaw: 0 });
      else if (this.flashing(i)) out.push({ key: `flash${i}`, kind: 'flash', x: p.x, y: p.y + 1.6, z: p.z, yaw: 0 });
    }
    return out;
  }

  shaking() {
    return 0;
  }

  cars() {
    return [];
  }

  night() {
    return true;
  }
}
