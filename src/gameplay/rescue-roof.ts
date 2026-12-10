// Fire on the Roof (specs/57-rescues.md#the-brooding-benevolent-billionaire--gliding-grappling-and-wingblades):
// at night, four people trapped on a burning flat roof by Lytton Square. The Billionaire's grapple
// gets him up; from the roof, a grapple hooked into the ground 10–40 m off rigs a rescue line, and
// the people slide down it one at a time, 4 s apart. The fire takes another patch of roof every
// 25 s; whoever's still up there when it's all burning comes down the fire department's ladder.
import type { V3 } from '../physics/math';
import type { Point } from '../world/map';
import type { Simulation } from './simulation';
import type { RoofSite } from './rescue-sites';
import type { RescueScene, ScenePerson, SceneProp } from './rescue-runner';

export const roofRules = {
  rescueTime: 125,
  /** The line's foot must hook the ground this far from the building, m. */
  line: [10, 40] as const,
  /** People slide down it this far apart, s, at this speed, m/s; they hurry to its top at `walk` m/s. */
  apart: 4,
  slide: 8,
  walk: 2.5,
  /** A new patch of roof catches every `spread` s; a patch's reach (radius, m) and what it does, health a second. */
  spread: 25,
  patch: 2.5,
  burn: 8,
};

type State = 'waiting' | 'toLine' | 'queued' | 'sliding' | 'safe' | 'lost';

interface Trapped {
  state: State;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Sliding: seconds into it. */
  t: number;
}

/** Whether (x, z) is inside `ring`. */
function inside(ring: Point[], x: number, z: number) {
  let yes = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i],
      b = ring[j];
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) yes = !yes;
  }
  return yes;
}

/** The nearest point on `ring`'s edge to (x, z), and how far it is. */
function edgeNear(ring: Point[], x: number, z: number) {
  let best = { x: ring[0].x, z: ring[0].z, d: Infinity };
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      b = ring[(i + 1) % ring.length];
    const vx = b.x - a.x,
      vz = b.z - a.z;
    const k = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / (vx * vx + vz * vz || 1)));
    const p = { x: a.x + vx * k, z: a.z + vz * k };
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < best.d) best = { ...p, d };
  }
  return best;
}

export class RoofScene implements RescueScene {
  readonly total: number;
  readonly rescueTime = roofRules.rescueTime;
  readonly center;
  readonly landing;
  slips = 0;
  /** The patches burning. */
  readonly burning: Point[];
  /** The rescue line, once rigged: its top at the roof's edge and its foot on the ground. */
  line: { top: { x: number; y: number; z: number }; bottom: { x: number; y: number; z: number } } | null = null;
  private trapped: Trapped[];
  private clock = -1;
  private spreadNext = 0;
  /** When the last one started down, s on the clock. */
  private lastSlide = -Infinity;

  constructor(private readonly site: RoofSite) {
    this.center = site.center;
    this.landing = site.landing;
    this.burning = site.fires.map((p) => ({ ...p }));
    this.trapped = site.people.map((p) => ({ state: 'waiting', x: p.x, y: site.roof.y, z: p.z, yaw: 0, t: 0 }));
    this.total = this.trapped.length;
  }

  night() {
    return true;
  }

  saved() {
    return this.trapped.filter((p) => p.state === 'safe').length;
  }

  over() {
    return this.trapped.every((p) => p.state === 'safe' || p.state === 'lost');
  }

  begin() {
    this.clock = 0;
    this.spreadNext = roofRules.spread;
  }

  /** On the roof: a grapple into the ground 10–40 m off rigs the line (or moves it), and he stays put. */
  grapple(sim: Simulation, at: V3) {
    const w = sim.walker;
    const roof = this.site.roof;
    if (Math.abs(w.y - roof.y) > 1.5 || !inside(roof.ring, w.x, w.z) || at.y > roof.y - 4) return false;
    const edge = edgeNear(roof.ring, at.x, at.z);
    if (edge.d < roofRules.line[0] || edge.d > roofRules.line[1] || inside(roof.ring, at.x, at.z)) return false;
    const fresh = !this.line;
    this.line = { top: { x: edge.x, y: roof.y + 1.2, z: edge.z }, bottom: { x: at.x, y: at.y, z: at.z } };
    if (fresh) sim.message('Line rigged! They’re coming down.', 3);
    for (const p of this.trapped) if (p.state === 'waiting') p.state = 'toLine';
    return true;
  }

  step(dt: number, sim: Simulation, say: (text: string) => void) {
    if (this.clock < 0) return;
    this.clock += dt;
    if (this.clock >= this.spreadNext) {
      this.spreadNext += roofRules.spread;
      const next = this.site.spread[this.burning.length - this.site.fires.length];
      if (next) {
        this.burning.push({ ...next });
        say('More of the roof’s gone up!');
      }
    }
    const w = sim.walker;
    const roof = this.site.roof;
    if (sim.mode === 'foot' && Math.abs(w.y - roof.y) < 1.5 && this.burning.some((p) => Math.hypot(p.x - w.x, p.z - w.z) < roofRules.patch)) sim.hurt(roofRules.burn * dt, true);
    const line = this.line;
    if (!line) return;
    const len = Math.hypot(line.bottom.x - line.top.x, line.bottom.y - line.top.y, line.bottom.z - line.top.z);
    for (const p of this.trapped) {
      if (p.state === 'toLine') {
        // Back from the edge a step, queuing for the line.
        const d = Math.hypot(line.top.x - p.x, line.top.z - p.z);
        if (d < 1.2) {
          p.state = 'queued';
          continue;
        }
        const k = Math.min(1, (roofRules.walk * dt) / d);
        p.yaw = Math.atan2(-(line.top.x - p.x), -(line.top.z - p.z));
        p.x += (line.top.x - p.x) * k;
        p.z += (line.top.z - p.z) * k;
      } else if (p.state === 'queued' && this.clock - this.lastSlide >= roofRules.apart && !this.trapped.some((q) => q.state === 'sliding' && q.t < 0.5)) {
        p.state = 'sliding';
        p.t = 0;
        this.lastSlide = this.clock;
      } else if (p.state === 'sliding') {
        p.t += dt;
        const k = Math.min(1, (p.t * roofRules.slide) / len);
        p.x = line.top.x + (line.bottom.x - line.top.x) * k;
        p.y = line.top.y + (line.bottom.y - line.top.y) * k - 1.9;
        p.z = line.top.z + (line.bottom.z - line.top.z) * k;
        p.yaw = Math.atan2(-(line.bottom.x - line.top.x), -(line.bottom.z - line.top.z));
        if (k >= 1) {
          p.state = 'safe';
          p.y = line.bottom.y;
          sim.message(`Down safe! ${this.saved()} of ${this.total}`, 2.5);
        }
      }
    }
  }

  timeUp(_sim: Simulation, say: (text: string) => void) {
    let n = 0;
    for (const p of this.trapped)
      if (p.state !== 'safe' && p.state !== 'sliding') {
        p.state = 'lost';
        n++;
      } else if (p.state === 'sliding') p.state = 'safe';
    if (n) say(`The whole roof's burning. The fire department's ladder has the last ${n === 1 ? 'one' : n}.`);
  }

  action() {
    return null;
  }

  objective(sim: Simulation) {
    const roof = this.site.roof;
    const w = sim.walker;
    const up = Math.abs(w.y - roof.y) < 1.5 && inside(roof.ring, w.x, w.z);
    if (!this.line)
      return up
        ? { text: 'Grapple (2) the street 10–40 m out to rig a rescue line', target: { x: this.site.lineTo.x, z: this.site.lineTo.z, label: 'Line' } }
        : { text: 'Grapple (2) up onto the burning roof', target: { x: roof.x, z: roof.z, label: 'Fire' } };
    return { text: `Get them down the line: ${this.saved()} of ${this.total} safe`, target: { x: roof.x, z: roof.z, label: 'Fire' } };
  }

  stop() {}

  people(): ScenePerson[] {
    return this.trapped.flatMap((p, i): ScenePerson[] => {
      if (p.state === 'lost') return [];
      const pose = p.state === 'toLine' ? 'walk' : 'stand';
      return [{ key: `roof${i}`, x: p.x, y: p.y, z: p.z, yaw: p.yaw, pose, wave: p.state === 'waiting', sliding: p.state === 'sliding', look: 'office', speed: pose === 'walk' ? roofRules.walk : 0 }];
    });
  }

  props(): SceneProp[] {
    const roof = this.site.roof;
    const a = this.site.ambulance;
    const out: SceneProp[] = [{ key: 'ambulance', kind: 'ambulance', x: a.x, y: 0, z: a.z, yaw: a.yaw }, ...this.burning.map((p, i): SceneProp => ({ key: `fire${i}`, kind: 'fire', x: p.x, y: roof.y, z: p.z, yaw: 0, size: roofRules.patch }))];
    if (this.line) out.push({ key: 'line', kind: 'line', ...this.line.top, yaw: 0, to: this.line.bottom });
    return out;
  }

  shaking() {
    return 0;
  }

  cars() {
    return [];
  }
}
