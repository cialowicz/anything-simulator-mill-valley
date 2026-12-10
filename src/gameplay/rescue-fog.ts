// Lost in the Fog (specs/57-rescues.md#eyeblast--beam-work-and-careful-aim): three hikers have lost
// the trail in thick fog on the ridge above Pantoll. The beam's bright spot is the one light they
// can see: on the ground within 20 m of them, they walk toward it, so Eyeblast guides them down
// to the trailhead with it. A hiker stops at the edge of a drop rather than walk off it, and one
// the beam itself touches is knocked down, costing a medal.
import type { Simulation, Target } from './simulation';
import type { FogSite } from './rescue-sites';
import type { RescueScene, ScenePerson, SceneProp } from './rescue-runner';

export const fogRules = {
  rescueTime: 180,
  /** They see the spot within this, m, and walk to it at this pace, stopping this short of it. */
  follow: 20,
  walk: 1.8,
  short: 1.5,
  /** Safe within this of the trailhead, m. */
  safe: 8,
  /** A drop of this much, m, within `look` m ahead is an edge they won't step off. */
  drop: 2.5,
  look: 2,
  /** Knocked down by the beam for this long, s. */
  down: 3,
};

/** Whether stepping from (x, z) along (dx, dz) (a unit direction) walks off an edge. */
export function stopsAtEdge(height: (x: number, z: number) => number, x: number, z: number, dx: number, dz: number) {
  const here = height(x, z);
  return here - height(x + dx * fogRules.look, z + dz * fogRules.look) > fogRules.drop;
}

export interface FogHiker {
  x: number;
  z: number;
  yaw: number;
  knocked: number;
  slipped: boolean;
  safe: boolean;
  lost: boolean;
  /** Walking this step, for drawing. */
  moving: boolean;
}

export class FogScene implements RescueScene {
  readonly total: number;
  readonly rescueTime = fogRules.rescueTime;
  readonly center;
  readonly landing;
  slips = 0;
  readonly hikers: FogHiker[];
  /** A bright spot to follow this step, as the beam's would be (set by tests; the beam's own wins). */
  spot: { x: number; y: number; z: number } | null = null;
  private started = false;

  constructor(
    private readonly site: FogSite,
    private readonly ground: (x: number, z: number) => number,
  ) {
    this.center = site.center;
    this.landing = site.landing;
    this.hikers = site.hikers.map((h) => ({ x: h.x, z: h.z, yaw: 0, knocked: 0, slipped: false, safe: false, lost: false, moving: false }));
    this.total = this.hikers.length;
  }

  fog() {
    return 1;
  }

  saved() {
    return this.hikers.filter((h) => h.safe).length;
  }

  over() {
    return this.hikers.every((h) => h.safe || h.lost);
  }

  begin() {
    this.started = true;
  }

  step(dt: number, sim: Simulation, _say?: (text: string) => void) {
    // The beam's bright spot on the ground, else one set for this step.
    const beam = sim.beam;
    const spot = beam && beam.hit === 'world' ? beam.to : this.spot;
    this.spot = null;
    if (!this.started) return;
    const head = this.site.trailhead;
    for (const h of this.hikers) {
      h.moving = false;
      if (h.safe || h.lost) continue;
      if (h.knocked > 0) {
        h.knocked = Math.max(0, h.knocked - dt);
        continue;
      }
      if (Math.hypot(head.x - h.x, head.z - h.z) <= fogRules.safe) {
        h.safe = true;
        sim.message(`At the trailhead! ${this.saved()} of ${this.total}`, 2.5);
        continue;
      }
      if (!spot) continue;
      const dx = spot.x - h.x,
        dz = spot.z - h.z;
      const d = Math.hypot(dx, dz);
      if (d > fogRules.follow || d <= fogRules.short) continue;
      const ux = dx / d,
        uz = dz / d;
      if (stopsAtEdge(this.ground, h.x, h.z, ux, uz)) continue;
      const step = Math.min(fogRules.walk * dt, d - fogRules.short);
      h.x += ux * step;
      h.z += uz * step;
      h.yaw = Math.atan2(-ux, -uz);
      h.moving = true;
    }
  }

  targets(x: number, z: number, range: number): Target[] {
    const out: Target[] = [];
    for (const h of this.hikers) {
      if (h.safe || h.lost || Math.hypot(h.x - x, h.z - z) > range + 1) continue;
      const y = this.ground(h.x, h.z);
      out.push({
        kind: 'person',
        x: h.x,
        z: h.z,
        y0: y,
        y1: y + 1.8,
        radius: 0.4,
        hit: (damage) => {
          if (damage <= 0) return;
          h.knocked = fogRules.down;
          if (!h.slipped) {
            h.slipped = true;
            this.slips++;
          }
        },
      });
    }
    return out;
  }

  timeUp(_sim: Simulation, say: (text: string) => void) {
    const left = this.hikers.filter((h) => !h.safe);
    for (const h of left) h.lost = true;
    if (left.length) say(`The search team found the last ${left.length === 1 ? 'hiker' : `${left.length} hikers`} in the fog.`);
  }

  action() {
    return null;
  }

  objective(sim: Simulation) {
    const w = sim.walker;
    const left = this.hikers.filter((h) => !h.safe && !h.lost);
    const next = left.reduce((a, b) => (Math.hypot(b.x - w.x, b.z - w.z) < Math.hypot(a.x - w.x, a.z - w.z) ? b : a), left[0] ?? this.hikers[0]);
    const near = left.length && Math.hypot(next.x - w.x, next.z - w.z) < 30;
    return near
      ? { text: `Shine your beam (hold click) on the ground ahead of them: they'll walk to it · ${this.saved()} of ${this.total} down`, target: { x: this.site.trailhead.x, z: this.site.trailhead.z, label: 'Trailhead' } }
      : { text: `Find the hikers in the fog: ${left.length} lost`, target: { x: next.x, z: next.z, label: 'Hikers' } };
  }

  stop() {}

  people(): ScenePerson[] {
    return this.hikers.flatMap((h, i): ScenePerson[] => {
      if (h.lost) return [];
      return [{ key: `fog${i}`, x: h.x, y: this.ground(h.x, h.z), z: h.z, yaw: h.yaw, pose: h.knocked > 0 ? 'knocked' : h.moving ? 'walk' : 'stand', wave: !h.safe && !h.moving && h.knocked <= 0, look: 'hiker', speed: h.moving ? fogRules.walk : 0 }];
    });
  }

  props(): SceneProp[] {
    return [];
  }

  shaking() {
    return 0;
  }

  cars() {
    return [];
  }
}
