// Capsized in the Bay (specs/57-rescues.md#steelsuit--flying-and-carrying): three sailors in the
// water by their capsized sailboat off Sausalito. Steelsuit picks each up hovering beside them,
// flies them to the dock and sets them down; the harbor patrol takes anyone left in the cold.
import type { Simulation } from './simulation';
import type { BaySite } from './rescue-sites';
import type { RescueScene, ScenePerson, SceneProp } from './rescue-runner';

export const bayRules = {
  /** The scene's clock, s, and how long a sailor lasts in the cold water, s. */
  rescueTime: 180,
  cold: 180,
  /** Hovering within `reach` m of a sailor picks them up. */
  reach: 2.5,
  /** Setting down: on your feet within `dock` m of the dock or `medics` m of the paramedics. */
  dock: 8,
  medics: 25,
  /** The saved walk to the paramedics at this pace, m/s. */
  walk: 1.4,
};

type State = 'water' | 'carried' | 'ashore' | 'safe' | 'lost';

interface Sailor {
  state: State;
  x: number;
  z: number;
  cold: number;
  yaw: number;
}

/** Distance from a point to the segment a–b, across the ground. */
function toSegment(p: { x: number; z: number }, a: { x: number; z: number }, b: { x: number; z: number }) {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
}

export class BayScene implements RescueScene {
  readonly total = 3;
  readonly rescueTime = bayRules.rescueTime;
  readonly center;
  readonly landing;
  slips = 0;
  private sailors: Sailor[];
  private started = false;

  constructor(private readonly site: BaySite) {
    this.center = site.center;
    this.landing = site.landing;
    this.sailors = site.sailors.map((p, i) => ({ state: 'water', x: p.x, z: p.z, cold: 0, yaw: i * 2.1 }));
  }

  saved() {
    return this.sailors.filter((s) => s.state === 'safe').length;
  }

  over() {
    return this.sailors.every((s) => s.state === 'safe' || s.state === 'lost');
  }

  begin() {
    this.started = true;
  }

  private carried() {
    return this.sailors.find((s) => s.state === 'carried') ?? null;
  }

  step(dt: number, sim: Simulation, say: (text: string) => void) {
    const w = sim.walker;
    const held = this.carried();
    // Knocked out, or no longer Steelsuit: they drop where he is.
    if (held && (sim.helpless || sim.hero !== 'steelsuit' || !sim.carriesSomeone)) {
      sim.carriesSomeone = false;
      held.x = w.x;
      held.z = w.z;
      held.state = sim.world.ground(w.x, w.z, w.y + 1).y < sim.world.waterLevel ? 'water' : 'ashore';
    }
    for (const s of this.sailors) {
      if (s.state === 'carried') {
        s.x = w.x;
        s.z = w.z;
        s.yaw = w.yaw;
      } else if (s.state === 'water' && this.started) {
        s.cold += dt;
        if (s.cold >= bayRules.cold) {
          s.state = 'lost';
          say('The harbor patrol picked up a sailor. Get the others!');
        }
      } else if (s.state === 'safe') {
        const m = this.site.medics;
        const d = Math.hypot(m.x - s.x, m.z - s.z);
        if (d > 0.5) {
          const k = Math.min(1, (bayRules.walk * dt) / d);
          s.yaw = Math.atan2(-(m.x - s.x), -(m.z - s.z));
          s.x += (m.x - s.x) * k;
          s.z += (m.z - s.z) * k;
        }
      }
    }
  }

  timeUp(sim: Simulation, say: (text: string) => void) {
    let n = 0;
    for (const s of this.sailors)
      if (s.state !== 'safe' && s.state !== 'lost') {
        s.state = 'lost';
        n++;
      }
    sim.carriesSomeone = false;
    if (n) say(`The harbor patrol has the last ${n === 1 ? 'sailor' : `${n} sailors`}.`);
  }

  /** Whether you're standing at the dock (or by the paramedics), on dry feet. */
  private atDock(sim: Simulation) {
    const w = sim.walker;
    if (w.airborne || w.flight || w.swimming) return false;
    return toSegment(w, this.site.dock.a, this.site.dock.b) <= bayRules.dock || Math.hypot(w.x - this.site.medics.x, w.z - this.site.medics.z) <= bayRules.medics;
  }

  action(sim: Simulation) {
    if (sim.hero !== 'steelsuit' || sim.helpless) return null;
    const w = sim.walker;
    const held = this.carried();
    if (held) {
      if (!this.atDock(sim)) return null;
      return {
        label: 'Set down',
        run: () => {
          held.state = 'safe';
          held.x = w.x - Math.sin(w.yaw) * 0.8;
          held.z = w.z - Math.cos(w.yaw) * 0.8;
          sim.carriesSomeone = false;
          sim.message(`Safe! ${this.saved()} of ${this.total}`, 2.5);
        },
      };
    }
    // Hovering beside someone in the water, or on your feet beside someone set down ashore.
    const water = sim.world.waterLevel;
    for (const s of this.sailors) {
      if (s.state !== 'water' && s.state !== 'ashore') continue;
      const y = s.state === 'water' ? water + 0.3 : sim.world.ground(s.x, s.z, w.y + 2).y + 0.5;
      if (s.state === 'water' && !w.flight) continue;
      if (Math.hypot(w.x - s.x, w.y - y, w.z - s.z) > bayRules.reach) continue;
      return {
        label: 'Pick up',
        run: () => {
          s.state = 'carried';
          sim.carriesSomeone = true;
          sim.message('Got you! To the dock · no boost while carrying', 3);
        },
      };
    }
    return null;
  }

  objective(sim: Simulation) {
    const w = sim.walker;
    if (this.carried()) return { text: 'Fly them to the dock, land and set them down', target: { ...this.site.dock.a, label: 'The dock' } };
    const left = this.sailors.filter((s) => s.state === 'water' || s.state === 'ashore');
    const next = left.reduce((a, b) => (Math.hypot(b.x - w.x, b.z - w.z) < Math.hypot(a.x - w.x, a.z - w.z) ? b : a), left[0] ?? this.sailors[0]);
    const cold = Math.max(0, Math.ceil(bayRules.cold - Math.max(0, ...left.map((s) => s.cold))));
    return { text: `Pick up the sailors: ${left.length} in the water · coldest ${cold} s`, target: { x: next.x, z: next.z, label: 'Sailor' } };
  }

  stop(sim: Simulation) {
    if (this.carried()) sim.carriesSomeone = false;
  }

  people(sim: Simulation): ScenePerson[] {
    const water = sim.world.waterLevel;
    const out: ScenePerson[] = [];
    for (const [i, s] of this.sailors.entries()) {
      const key = `sailor${i}`;
      if (s.state === 'lost') continue;
      if (s.state === 'water') out.push({ key, x: s.x, y: water - 1.2, z: s.z, yaw: s.yaw, pose: 'swim', wave: true, look: 'sailor' });
      else if (s.state === 'carried') out.push({ key, x: s.x, y: sim.walker.y, z: s.z, yaw: s.yaw, pose: 'carried', look: 'sailor' });
      else {
        const m = this.site.medics;
        const moving = s.state === 'safe' && Math.hypot(m.x - s.x, m.z - s.z) > 0.5;
        out.push({ key, x: s.x, y: sim.world.ground(s.x, s.z, 1e4).y, z: s.z, yaw: s.yaw, pose: moving ? 'walk' : 'stand', wave: s.state === 'ashore', look: 'sailor', speed: moving ? bayRules.walk : 0 });
      }
    }
    return out;
  }

  props(): SceneProp[] {
    const b = this.site.boat,
      a = this.site.ambulance;
    return [
      { key: 'boat', kind: 'capsized', x: b.x, y: 0, z: b.z, yaw: b.yaw },
      { key: 'ambulance', kind: 'ambulance', x: a.x, y: 0, z: a.z, yaw: a.yaw },
    ];
  }

  shaking() {
    return 0;
  }

  cars() {
    return [];
  }
}
