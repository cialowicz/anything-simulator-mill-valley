// Firebreak on Homestead Hill (specs/57-rescues.md#eyeblast--beam-work-and-careful-aim): a grass
// fire creeps up the hill toward four hikers on top in eight lanes, a tree marked for a firebreak in
// each. Holding the beam on a marked tree for `hold` s fells it, away from the top; felled before the
// fire reaches it, it stops that lane. A lane that gets near the top brings the rangers' truck, and
// the hikers are driven off, as not saved. Each lane counts as one person. Far from any building
// (specs/42-jobs.md#no-home-ever-burns).
import type { Simulation } from './simulation';
import type { FirebreakSite } from './rescue-sites';
import type { RescueScene, ScenePerson, SceneProp } from './rescue-runner';

export const firebreakRules = {
  rescueTime: 120,
  /** The fire starts this far down each lane from the top, m; the marked trees stand about `tree` m out; a lane is lost `lost` m from the top. */
  start: 120,
  tree: 50,
  lost: 22,
  /** The beam held on a tree this long, s, fells it; within `hit` m of its trunk, up to `height` m. */
  hold: 1,
  hit: 1.6,
  height: 14,
  /** When the fire reaches each lane's tree, s after you arrive: the first at `first`, then `every` s apart, in a scattered order. */
  first: 20,
  every: 12,
  order: [3, 0, 5, 2, 7, 4, 1, 6],
  /** A felled tree takes this long to come down, s. */
  fall: 1.2,
};

type LaneState = 'burning' | 'stopped' | 'lost';

export interface FireLane {
  state: LaneState;
  /** How far the fire is from the top, m, and how fast it climbs, m/s. */
  front: number;
  speed: number;
  /** When it reaches the tree, s. */
  reach: number;
  /** The beam's time on its tree, s; the tree's fall, 0 standing to 1 down. */
  held: number;
  felled: boolean;
  fall: number;
}

export class FirebreakScene implements RescueScene {
  readonly total: number;
  readonly rescueTime = firebreakRules.rescueTime;
  readonly center;
  readonly landing;
  slips = 0;
  readonly lanes: FireLane[];
  private began = false;

  constructor(
    private readonly site: FirebreakSite,
    private readonly ground: (x: number, z: number) => number,
  ) {
    this.center = site.center;
    this.landing = site.landing;
    const r = firebreakRules;
    this.lanes = site.lanes.map((_, i) => {
      const reach = r.first + r.every * r.order[i % r.order.length];
      return { state: 'burning', front: r.start, speed: (r.start - r.tree) / reach, reach, held: 0, felled: false, fall: 0 };
    });
    this.total = this.lanes.length;
  }

  saved() {
    return this.lanes.filter((l) => l.state === 'stopped').length;
  }

  over() {
    return this.lanes.every((l) => l.state !== 'burning');
  }

  begin() {
    this.began = true;
  }

  /** Whether the beam from `from` to `to` passes within `hit` m of the trunk at `t`, below its top. */
  private onTree(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }, t: { x: number; y: number; z: number }) {
    const dx = to.x - from.x,
      dz = to.z - from.z;
    const len2 = dx * dx + dz * dz;
    const k = len2 > 1e-9 ? Math.max(0, Math.min(1, ((t.x - from.x) * dx + (t.z - from.z) * dz) / len2)) : 0;
    const x = from.x + dx * k,
      z = from.z + dz * k,
      y = from.y + (to.y - from.y) * k;
    return Math.hypot(x - t.x, z - t.z) <= firebreakRules.hit && y >= t.y - 0.5 && y <= t.y + firebreakRules.height;
  }

  step(dt: number, sim: Simulation, say: (text: string) => void) {
    if (!this.began) return;
    const r = firebreakRules;
    const beam = sim.beam;
    for (const [i, l] of this.lanes.entries()) {
      const tree = this.site.lanes[i].tree;
      const treeAt = Math.hypot(tree.x - this.site.top.x, tree.z - this.site.top.z);
      if (l.felled) l.fall = Math.min(1, l.fall + dt / r.fall);
      else if (beam && this.onTree(beam.from, beam.to, tree)) {
        l.held += dt;
        if (l.held >= r.hold) {
          l.felled = true;
          if (l.state === 'burning' && l.front > treeAt) {
            l.state = 'stopped';
            say(`Timber! That lane’s stopped. ${this.lanes.filter((q) => q.state === 'burning').length} to go.`);
          }
        }
      } else l.held = 0;
      if (l.state === 'stopped') {
        // It burns out against the fallen tree.
        l.front = Math.max(l.front, treeAt + 2);
        continue;
      }
      if (l.state !== 'burning') continue;
      l.front -= l.speed * dt;
      if (l.front <= r.lost) {
        l.state = 'lost';
        say('The fire’s nearly at the top! The rangers are driving the hikers down.');
      }
    }
  }

  timeUp(_sim: Simulation, say: (text: string) => void) {
    let n = 0;
    for (const l of this.lanes)
      if (l.state === 'burning') {
        l.state = 'lost';
        n++;
      }
    if (n) say('The fire crews are here. They’ll hold the rest.');
  }

  action() {
    return null;
  }

  objective() {
    // The lane whose fire is nearest its tree.
    let next = -1,
      soonest = Infinity;
    for (const [i, l] of this.lanes.entries()) {
      if (l.state !== 'burning' || l.felled) continue;
      const tree = this.site.lanes[i].tree;
      const left = (l.front - Math.hypot(tree.x - this.site.top.x, tree.z - this.site.top.z)) / l.speed;
      if (left < soonest) {
        soonest = left;
        next = i;
      }
    }
    const t = next >= 0 ? this.site.lanes[next].tree : this.site.top;
    const burning = this.lanes.filter((l) => l.state === 'burning').length;
    return { text: `Beam the marked trees down for a firebreak: ${burning} lanes burning`, target: { x: t.x, z: t.z, label: next >= 0 ? 'Marked tree' : 'Hilltop' } };
  }

  stop() {}

  people(): ScenePerson[] {
    // The hikers on top, on the side away from the fire, until a lane is lost.
    if (this.lanes.some((l) => l.state === 'lost')) return [];
    const top = this.site.top;
    const away = this.site.lanes.reduce((s, l) => ({ x: s.x - l.out.x, z: s.z - l.out.z }), { x: 0, z: 0 });
    const k = Math.hypot(away.x, away.z) || 1;
    const ux = away.x / k,
      uz = away.z / k;
    return [-3, -1, 1, 3].map((s, i) => {
      const x = top.x + ux * 8 - uz * s,
        z = top.z + uz * 8 + ux * s;
      return { key: `hiker${i}`, x, y: this.ground(x, z), z, yaw: Math.atan2(ux, uz), pose: 'stand', wave: true, look: 'hiker' };
    });
  }

  props(): SceneProp[] {
    const out: SceneProp[] = [];
    const top = this.site.top;
    for (const [i, l] of this.lanes.entries()) {
      const lane = this.site.lanes[i];
      const tree = lane.tree;
      // Falling away from the top.
      out.push({ key: `tree${i}`, kind: 'tree', x: tree.x, y: tree.y, z: tree.z, yaw: Math.atan2(-lane.out.x, -lane.out.z), size: l.fall });
      if (l.state === 'lost') continue;
      const x = top.x + lane.out.x * l.front,
        z = top.z + lane.out.z * l.front;
      out.push({ key: `fire${i}`, kind: 'fire', x, y: this.ground(x, z), z, yaw: 0, size: l.state === 'stopped' ? 1 : 2.5 });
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
