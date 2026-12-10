// Trees Down on Bolinas Road (specs/57-rescues.md#mr-hangreen--lifting-and-smashing): after a
// storm, five big trees lie across the road, and an ambulance waits behind them. A smash breaks a
// tree in two; each half is picked up and thrown off the road. The ambulance rolls up to the next
// tree still down, and drives on once the road is clear.
import type { Carriable, Simulation, Target } from './simulation';
import type { TreesSite } from './rescue-sites';
import type { RescueScene, ScenePerson, SceneProp } from './rescue-runner';
import { along, nearestAlong } from './road-path';
import { V3 } from '../physics/math';

export const treesRules = {
  rescueTime: 150,
  /** Each trunk's length across the road, and its radius, m. */
  length: 16,
  radius: 0.55,
  /** A half is off the road once its middle is this far from the road's middle, m. */
  offRoad: 6,
  /** The ambulance stops this far short of a tree still down, and drives at `drive` m/s. */
  stopShort: 12,
  drive: 10,
  /** It's on its way once this far past the first tree. */
  past: 10,
};

export interface TreeHalf {
  x: number;
  y: number;
  z: number;
  /** Its long axis's heading, radians, and its tumble. */
  yaw: number;
  roll: number;
  /** Which side of the road's middle it fell from: 1 right, −1 left. */
  side: number;
  held: boolean;
  flying: boolean;
  /** Down off the road. */
  clear: boolean;
}

export interface DownedTree {
  /** Where it lies along the road, m. */
  d: number;
  x: number;
  z: number;
  /** Its long axis's heading, across the road. */
  yaw: number;
  halves: TreeHalf[] | null;
  cleared: boolean;
}

export class TreesScene implements RescueScene {
  readonly total: number;
  readonly rescueTime = treesRules.rescueTime;
  readonly center;
  readonly landing;
  slips = 0;
  readonly trees: DownedTree[];
  /** Where the ambulance is along the road, m. */
  ambulanceAt: number;
  private handedOn = false;
  private began = false;

  constructor(
    private readonly site: TreesSite,
    private readonly ground: (x: number, z: number) => number,
  ) {
    this.center = site.center;
    this.landing = site.landing;
    this.trees = site.trees.map((d) => {
      const a = along(site.path, d);
      // Across the road, a little skewed, as trees fall.
      return { d, x: a.x, z: a.z, yaw: Math.atan2(-a.dx, -a.dz) + Math.PI / 2 + ((d * 7) % 5) * 0.04 - 0.08, halves: null, cleared: false };
    });
    this.total = this.trees.length;
    this.ambulanceAt = site.ambulance;
  }

  saved() {
    return this.trees.filter((t) => t.cleared).length;
  }

  over() {
    return this.handedOn || (this.trees.every((t) => t.cleared) && this.ambulanceAt >= this.site.trees[0] + treesRules.past);
  }

  begin() {
    this.began = true;
  }

  /** How far (x, z) is from the road's middle. */
  private offRoad(x: number, z: number) {
    const a = along(this.site.path, nearestAlong(this.site.path, { x, z }));
    return Math.hypot(x - a.x, z - a.z);
  }

  step(dt: number, sim: Simulation, say: (text: string) => void) {
    if (!this.began) return;
    // The ambulance creeps up to the next tree still down, or on past them all.
    const down = this.trees.filter((t) => !t.cleared).map((t) => t.d);
    const stop = down.length ? Math.min(...down) - treesRules.stopShort : this.site.through;
    if (this.ambulanceAt < stop) this.ambulanceAt = Math.min(stop, this.ambulanceAt + treesRules.drive * dt);
    for (const t of this.trees) {
      if (t.cleared || !t.halves) continue;
      if (t.halves.every((h) => h.clear)) {
        t.cleared = true;
        const left = this.trees.filter((q) => !q.cleared).length;
        say(left ? `That one’s clear. ${left} to go.` : 'Road’s open! The ambulance is through.');
      }
    }
    void sim;
  }

  targets(x: number, z: number, range: number): Target[] {
    const out: Target[] = [];
    for (const t of this.trees) {
      if (t.halves || Math.hypot(t.x - x, t.z - z) > range + treesRules.length / 2) continue;
      const y = this.ground(t.x, t.z);
      out.push({
        kind: 'vehicle',
        x: t.x,
        z: t.z,
        y0: y,
        y1: y + treesRules.radius * 2 + 0.4,
        radius: 3,
        hit: (_damage, _push, _point, _melee, weapon) => {
          if (weapon !== 'smash' || t.halves) return;
          // In two, each half's middle a quarter of the trunk out from the break.
          const q = treesRules.length / 4;
          const ux = -Math.sin(t.yaw),
            uz = -Math.cos(t.yaw);
          t.halves = [1, -1].map((k) => {
            const hx = t.x + ux * q * k,
              hz = t.z + uz * q * k;
            const a = along(this.site.path, t.d);
            // Which side of the road it's on: right of the road's heading is +.
            const side = Math.sign((hx - a.x) * -a.dz + (hz - a.z) * a.dx) || k;
            return { x: hx, y: this.ground(hx, hz), z: hz, yaw: t.yaw, roll: 0, side, held: false, flying: false, clear: false };
          });
        },
      });
    }
    return out;
  }

  carriables(x: number, z: number, range: number): Carriable[] {
    const out: Carriable[] = [];
    for (const t of this.trees)
      for (const h of t.halves ?? []) {
        if (h.held || h.flying || Math.hypot(h.x - x, h.z - z) > range + 2) continue;
        out.push({
          kind: 'vehicle',
          x: h.x,
          z: h.z,
          y0: h.y,
          y1: h.y + treesRules.radius * 2,
          radius: 1.2,
          hold: (at: V3, yaw: number) => {
            h.held = true;
            h.clear = false;
            Object.assign(h, { x: at.x, y: at.y - treesRules.radius, z: at.z, yaw: yaw + Math.PI / 2 });
          },
          toss: () => {
            h.held = false;
            h.flying = true;
            return false;
          },
          place: (at: V3) => {
            Object.assign(h, { x: at.x, y: at.y - treesRules.radius, z: at.z });
            h.roll += 0.12;
          },
          land: () => {
            h.flying = false;
            h.y = this.ground(h.x, h.z);
            h.clear = this.offRoad(h.x, h.z) >= treesRules.offRoad;
          },
        });
      }
    return out;
  }

  timeUp(_sim: Simulation, say: (text: string) => void) {
    if (this.over()) return;
    this.handedOn = true;
    say('The road crew’s here with saws. They’ll clear the rest.');
  }

  action() {
    return null;
  }

  objective(sim: Simulation) {
    const w = sim.walker;
    const left = this.trees.filter((t) => !t.cleared);
    if (!left.length) {
      const a = along(this.site.path, this.ambulanceAt);
      return { text: 'The road’s clear: the ambulance is through', target: { x: a.x, z: a.z, label: 'Ambulance' } };
    }
    const next = left.reduce((a, b) => (Math.hypot(b.x - w.x, b.z - w.z) < Math.hypot(a.x - w.x, a.z - w.z) ? b : a));
    return { text: `Smash the trees and throw them off the road: ${left.length} down`, target: { x: next.x, z: next.z, label: 'Tree' } };
  }

  stop() {}

  people(): ScenePerson[] {
    // The driver, beside the ambulance until the road's clear.
    if (this.trees.every((t) => t.cleared)) return [];
    const a = along(this.site.path, this.ambulanceAt);
    const x = a.x - a.dz * 2.2,
      z = a.z + a.dx * 2.2;
    return [{ key: 'driver', x, y: this.ground(x, z), z, yaw: Math.atan2(-a.dx, -a.dz), pose: 'stand', wave: true, look: 'driver' }];
  }

  props(): SceneProp[] {
    const out: SceneProp[] = [];
    const a = along(this.site.path, this.ambulanceAt);
    out.push({ key: 'ambulance', kind: 'ambulance', x: a.x, y: this.ground(a.x, a.z), z: a.z, yaw: Math.atan2(-a.dx, -a.dz) });
    for (const [i, t] of this.trees.entries()) {
      if (!t.halves) {
        out.push({ key: `tree${i}`, kind: 'log', x: t.x, y: this.ground(t.x, t.z), z: t.z, yaw: t.yaw, size: treesRules.length });
        continue;
      }
      for (const [k, h] of t.halves.entries()) out.push({ key: `tree${i}h${k}`, kind: 'log', x: h.x, y: h.y, z: h.z, yaw: h.yaw, size: treesRules.length / 2, roll: h.roll });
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
