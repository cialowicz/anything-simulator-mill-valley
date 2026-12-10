// Snagged above Stinson (specs/57-rescues.md#the-brooding-benevolent-billionaire--gliding-grappling-and-wingblades):
// three paragliders' wings have caught in the treetops on the slope above Stinson Beach, and they
// hang by their lines. A wingblade thrown at a glider's lines (a target about 1 m across) cuts
// them; their reserve chute pops and they float down, drifting toward the beach, safe once down.
import type { Simulation, Target } from './simulation';
import type { StinsonSite } from './rescue-sites';
import type { RescueScene, ScenePerson, SceneProp } from './rescue-runner';

export const stinsonRules = {
  rescueTime: 120,
  /** The lines' reach, m (about 1 m across), and how far up and down them a blade catches. */
  radius: 0.6,
  span: 0.9,
  /** Under the reserve: sinking, m/s, and drifting toward the beach, m/s. */
  sink: 3.5,
  drift: 3,
};

type State = 'snagged' | 'floating' | 'landed' | 'lost';

export interface Glider {
  state: State;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export class StinsonScene implements RescueScene {
  readonly total: number;
  readonly rescueTime = stinsonRules.rescueTime;
  readonly center;
  readonly landing;
  slips = 0;
  readonly gliders: Glider[];
  private started = false;

  constructor(
    private readonly site: StinsonSite,
    private readonly ground: (x: number, z: number) => number,
  ) {
    this.center = site.center;
    this.landing = site.landing;
    this.gliders = site.gliders.map((g) => ({ state: 'snagged', x: g.x, y: g.y, z: g.z, yaw: Math.atan2(-(site.beach.x - g.x), -(site.beach.z - g.z)) }));
    this.total = this.gliders.length;
  }

  saved() {
    return this.gliders.filter((g) => g.state === 'landed').length;
  }

  over() {
    return this.gliders.every((g) => g.state === 'landed' || g.state === 'lost');
  }

  begin() {
    this.started = true;
  }

  step(dt: number, sim: Simulation) {
    if (!this.started) return;
    const beach = this.site.beach;
    for (const g of this.gliders) {
      if (g.state !== 'floating') continue;
      const d = Math.hypot(beach.x - g.x, beach.z - g.z);
      if (d > 1) {
        const k = Math.min(1, (stinsonRules.drift * dt) / d);
        g.x += (beach.x - g.x) * k;
        g.z += (beach.z - g.z) * k;
      }
      g.y -= stinsonRules.sink * dt;
      const floor = this.ground(g.x, g.z);
      if (g.y <= floor) {
        g.y = floor;
        g.state = 'landed';
        sim.message(`Down safe! ${this.saved()} of ${this.total}`, 2.5);
      }
    }
  }

  targets(x: number, z: number, range: number): Target[] {
    const out: Target[] = [];
    for (const [i, g] of this.gliders.entries()) {
      const snag = this.site.gliders[i].snag;
      if (g.state !== 'snagged' || Math.hypot(snag.x - x, snag.z - z) > range + 1) continue;
      out.push({
        kind: 'vehicle',
        x: snag.x,
        z: snag.z,
        y0: snag.y - stinsonRules.span,
        y1: snag.y + stinsonRules.span,
        radius: stinsonRules.radius,
        hit: (_damage, _push, _point, _melee, weapon) => {
          if (weapon !== 'wingblade' || g.state !== 'snagged') return;
          g.state = 'floating';
        },
      });
    }
    return out;
  }

  timeUp(_sim: Simulation, say: (text: string) => void) {
    let n = 0;
    for (const g of this.gliders)
      if (g.state === 'snagged') {
        g.state = 'lost';
        n++;
      } else if (g.state === 'floating') {
        g.state = 'landed';
      }
    if (n) say(`The fire department's tree crew is bringing down the last ${n === 1 ? 'one' : n}.`);
  }

  action() {
    return null;
  }

  objective(sim: Simulation) {
    const w = sim.walker;
    const left = this.gliders.filter((g) => g.state === 'snagged');
    const next = left.reduce((a, b) => (Math.hypot(b.x - w.x, b.z - w.z) < Math.hypot(a.x - w.x, a.z - w.z) ? b : a), left[0] ?? this.gliders[0]);
    return { text: `Throw a wingblade (3) at their lines to cut them free: ${left.length} snagged`, target: { x: next.x, z: next.z, label: 'Glider' } };
  }

  stop() {}

  people(): ScenePerson[] {
    return this.gliders.flatMap((g, i): ScenePerson[] => {
      if (g.state === 'lost') return [];
      const hanging = g.state !== 'landed';
      return [{ key: `glider${i}`, x: g.x, y: hanging ? g.y - 1.6 : g.y, z: g.z, yaw: g.yaw, pose: 'stand', sliding: hanging, wave: g.state === 'snagged' || g.state === 'landed', look: 'hiker' }];
    });
  }

  props(): SceneProp[] {
    const out: SceneProp[] = [];
    for (const [i, g] of this.gliders.entries()) {
      const snag = this.site.gliders[i].snag;
      if (g.state === 'snagged') {
        // The wing tangled in the crown, and the lines down to them.
        out.push({ key: `wing${i}`, kind: 'glider', x: snag.x, y: snag.y + 2.5, z: snag.z, yaw: g.yaw, size: 1 });
        out.push({ key: `lines${i}`, kind: 'line', x: snag.x, y: snag.y + 2.5, z: snag.z, yaw: 0, to: { x: g.x, y: g.y, z: g.z } });
      } else {
        // The torn wing left in the tree; the reserve open over them while they float.
        out.push({ key: `wing${i}`, kind: 'glider', x: snag.x, y: snag.y + 2.5, z: snag.z, yaw: g.yaw, size: 1 });
        if (g.state === 'floating') {
          out.push({ key: `reserve${i}`, kind: 'reserve', x: g.x, y: g.y + 3.5, z: g.z, yaw: g.yaw });
          out.push({ key: `rlines${i}`, kind: 'line', x: g.x, y: g.y + 3.3, z: g.z, yaw: 0, to: { x: g.x, y: g.y, z: g.z } });
        }
      }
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
