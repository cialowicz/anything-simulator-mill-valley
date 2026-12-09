// Rockslide on the Grade (specs/57-rescues.md#eyeblast--beam-work-and-careful-aim): four hikers
// cut off on the Old Railroad Grade between boulders across the trail, two more teetering above.
// Eyeblast's beam bursts a boulder in about 1.5 s; a hiker it touches is knocked down and costs a
// medal. The teetering ones roll onto the trail at 45 s and 75 s if left standing. Once the way
// down is clear, the hikers follow him to the trailhead while he's within 15 m of them.
import type { Simulation, Target } from './simulation';
import { powerStats } from './heroes';
import type { RockSite } from './rescue-sites';
import type { RescueScene, ScenePerson, SceneProp } from './rescue-runner';
import { nearestAlong, along } from './road-path';

export const rockRules = {
  rescueTime: 150,
  /** A boulder's size (radius, m) and toughness: about 1.5 s of beam. */
  radius: 1.3,
  hp: 10 * powerStats.beam.damage,
  /** When the teetering boulders roll down, s after you arrive. */
  rolls: [45, 75],
  /** How long a boulder takes to roll down onto the trail, s. */
  rollTime: 2,
  /** The hikers follow while you're within this, m, at this pace, m/s, keeping this far back. */
  follow: 15,
  walk: 2.4,
  gap: 3,
  /** Knocked down by the beam for this long, s. */
  down: 3,
};

export interface Boulder {
  x: number;
  y: number;
  z: number;
  hp: number;
  /** Teetering on the slope; and once it's come down, on the trail. */
  teeter: boolean;
  onTrail: boolean;
  /** Rolling down: seconds into the roll, and from where to where. */
  roll: { t: number; from: { x: number; y: number; z: number }; to: { x: number; y: number; z: number } } | null;
}

export interface Hiker {
  x: number;
  z: number;
  yaw: number;
  /** Knocked down: seconds left. */
  knocked: number;
  slipped: boolean;
  safe: boolean;
  /** Left for the rangers when time ran out. */
  lost: boolean;
  /** Where along the trail they are, m from its foot. */
  d: number;
}

export class RockScene implements RescueScene {
  readonly total: number;
  readonly rescueTime = rockRules.rescueTime;
  readonly center;
  readonly landing;
  slips = 0;
  readonly boulders: Boulder[];
  readonly hikers: Hiker[];
  private clock = -1;
  private rolled = 0;

  constructor(
    private readonly site: RockSite,
    /** The ground's height, for the hikers. */
    private readonly ground: (x: number, z: number) => number,
  ) {
    this.center = site.center;
    this.landing = site.landing;
    this.boulders = [...site.blocks.map((b) => ({ x: b.x, y: b.y, z: b.z, hp: rockRules.hp, teeter: false, onTrail: true, roll: null })), ...site.teeter.map((b) => ({ x: b.x, y: b.y, z: b.z, hp: rockRules.hp, teeter: true, onTrail: false, roll: null }))];
    this.hikers = site.hikers.map((h) => ({ x: h.x, z: h.z, yaw: 0, knocked: 0, slipped: false, safe: false, lost: false, d: nearestAlong(site.path, h) }));
    this.total = this.hikers.length;
  }

  saved() {
    return this.hikers.filter((h) => h.safe).length;
  }

  over() {
    return this.hikers.every((h) => h.safe || h.lost);
  }

  begin() {
    this.clock = 0;
  }

  /** Whether a standing boulder lies on the trail between `d0` and `d1` m along it. */
  private blocked(d0: number, d1: number) {
    const [lo, hi] = d0 < d1 ? [d0, d1] : [d1, d0];
    return this.boulders.some((b) => b.hp > 0 && b.onTrail && !b.roll && nearestAlong(this.site.path, b) > lo - rockRules.radius && nearestAlong(this.site.path, b) < hi + rockRules.radius);
  }

  step(dt: number, sim: Simulation, say: (text: string) => void) {
    if (this.clock < 0) return;
    this.clock += dt;
    // The teetering boulders come down in turn, if still standing.
    const teeter = this.boulders.filter((b) => b.teeter);
    while (this.rolled < rockRules.rolls.length && this.clock >= rockRules.rolls[this.rolled]) {
      const b = teeter[this.rolled];
      const to = this.site.teeter[this.rolled].lands;
      if (b && b.hp > 0 && !b.onTrail) {
        b.roll = { t: 0, from: { x: b.x, y: b.y, z: b.z }, to: { x: to.x, y: to.y, z: to.z } };
        say('Rock coming down! Clear it!');
      }
      this.rolled++;
    }
    for (const b of this.boulders) {
      if (!b.roll) continue;
      b.roll.t += dt;
      const k = Math.min(1, b.roll.t / rockRules.rollTime);
      b.x = b.roll.from.x + (b.roll.to.x - b.roll.from.x) * k;
      b.y = b.roll.from.y + (b.roll.to.y - b.roll.from.y) * k;
      b.z = b.roll.from.z + (b.roll.to.z - b.roll.from.z) * k;
      if (k >= 1) {
        b.roll = null;
        b.onTrail = true;
      }
    }
    // The hikers follow you down while you're close and the way's clear.
    const w = sim.walker;
    const head = nearestAlong(this.site.path, this.site.trailhead);
    const you = nearestAlong(this.site.path, w);
    const order = [...this.hikers].sort((p, q) => p.d - q.d);
    order.forEach((h, i) => {
      if (h.safe || h.lost) return;
      if (h.knocked > 0) {
        h.knocked = Math.max(0, h.knocked - dt);
        return;
      }
      if (h.d <= head + 1) {
        h.safe = true;
        sim.message(`Safe at the trailhead! ${this.saved()} of ${this.total}`, 2.5);
        return;
      }
      const near = Math.hypot(w.x - h.x, w.z - h.z) <= rockRules.follow;
      // Below them, keeping their place in line behind you; with you at the trailhead, all the way in.
      const goal = you - head < rockRules.follow ? head : Math.max(head, Math.min(h.d, you + rockRules.gap * (i + 1)));
      if (!near || goal >= h.d - 0.05 || this.blocked(goal - 1, h.d)) return;
      const d = Math.max(goal, h.d - rockRules.walk * dt);
      const p = along(this.site.path, d);
      h.yaw = Math.atan2(-(p.x - h.x), -(p.z - h.z));
      h.d = d;
      h.x = p.x;
      h.z = p.z;
    });
  }

  targets(x: number, z: number, range: number): Target[] {
    const out: Target[] = [];
    for (const b of this.boulders) {
      if (b.hp <= 0 || Math.hypot(b.x - x, b.z - z) > range + rockRules.radius) continue;
      out.push({
        kind: 'vehicle',
        x: b.x,
        z: b.z,
        y0: b.y - 0.3,
        y1: b.y + rockRules.radius * 1.6,
        radius: rockRules.radius,
        hit: (damage, _push, _point, _melee, weapon) => {
          if (weapon !== 'beam' && weapon !== 'blaster' && weapon !== 'smash') return;
          b.hp -= damage;
        },
      });
    }
    for (const h of this.hikers) {
      if (h.safe || h.lost || Math.hypot(h.x - x, h.z - z) > range + 1) continue;
      out.push({
        kind: 'person',
        x: h.x,
        z: h.z,
        y0: this.ground(h.x, h.z),
        y1: this.ground(h.x, h.z) + 1.8,
        radius: 0.4,
        hit: (damage) => {
          if (damage <= 0) return;
          h.knocked = rockRules.down;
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
    if (left.length) say(`The rangers' truck came for the last ${left.length === 1 ? 'hiker' : `${left.length} hikers`}.`);
  }

  action() {
    return null;
  }

  objective(sim: Simulation) {
    const standing = this.boulders.filter((b) => b.hp > 0 && b.onTrail);
    const lead = this.hikers.filter((h) => !h.safe && !h.lost).sort((p, q) => p.d - q.d)[0];
    const w = sim.walker;
    if (standing.length && lead && this.blocked(nearestAlong(this.site.path, this.site.trailhead), lead.d)) {
      const b = standing.reduce((p, q) => (Math.hypot(q.x - w.x, q.z - w.z) < Math.hypot(p.x - w.x, p.z - w.z) ? q : p));
      return { text: `Beam the boulders off the trail (careful of the hikers): ${standing.length} left`, target: { x: b.x, z: b.z, label: 'Boulder' } };
    }
    return { text: `Lead the hikers down to the trailhead: ${this.saved()} of ${this.total} safe`, target: { x: this.site.trailhead.x, z: this.site.trailhead.z, label: 'Trailhead' } };
  }

  stop() {}

  people(sim: Simulation): ScenePerson[] {
    return this.hikers.flatMap((h, i): ScenePerson[] => {
      if (h.lost) return [];
      const y = this.ground(h.x, h.z);
      const moving = !h.safe && h.knocked <= 0 && Math.hypot(sim.walker.x - h.x, sim.walker.z - h.z) <= rockRules.follow;
      return [{ key: `hiker${i}`, x: h.x, y, z: h.z, yaw: h.yaw, pose: h.knocked > 0 ? 'knocked' : moving ? 'walk' : 'stand', wave: !h.safe && !moving, look: 'hiker', speed: moving ? rockRules.walk : 0 }];
    });
  }

  props(): SceneProp[] {
    return this.boulders.map((b, i): SceneProp => ({ key: `boulder${i}`, kind: b.hp > 0 ? 'boulder' : 'rubble', x: b.x, y: b.y, z: b.z, yaw: i * 1.7, size: rockRules.radius }));
  }

  shaking() {
    return 0;
  }

  cars() {
    return [];
  }
}
