// Mesozoic Mountain's companions (specs/45-mesozoic-mountain.md#the-people): following you
// about, and Officer Brooks seeing off predators with tranquilizer darts.
import type { Dino } from './dinosaurs';
import { aloft } from './town';
import { cast, type Speaker } from './park-script';

export const companyRules = {
  /** Keeping up, m/s; and left farther behind than `lost` m, they're beside you again. */
  run: 7.8,
  lost: 40,
};

export interface Follower {
  x: number;
  z: number;
  yaw: number;
  speed: number;
}

/**
 * Walks `f` to its place `back` m behind and `side` m right of the leader; riding with them, it
 * goes wherever they do.
 */
export function follow(f: Follower, leader: { x: number; z: number; yaw: number }, side: number, back: number, dt: number, riding: boolean) {
  if (riding) return void Object.assign(f, { x: leader.x, z: leader.z, speed: 0 });
  const s = Math.sin(leader.yaw),
    c = Math.cos(leader.yaw);
  const to = { x: leader.x + s * back + c * side, z: leader.z + c * back - s * side };
  const dx = to.x - f.x,
    dz = to.z - f.z;
  const d = Math.hypot(dx, dz);
  if (d > companyRules.lost) return void Object.assign(f, { ...to, yaw: leader.yaw, speed: 0 });
  if (d < 0.3) {
    f.speed = 0;
    return;
  }
  const step = Math.min(d, companyRules.run * dt);
  f.x += (dx / d) * step;
  f.z += (dz / d) * step;
  f.speed = step / Math.max(dt, 1e-6);
  f.yaw = Math.atan2(-dx, -dz);
}

export const officerRules = {
  /** Her darts reach this far (m), one every so often (s), hitting this often, for this much. */
  range: 28,
  every: 1.5,
  aim: 0.85,
  damage: 45,
};

const predators = new Set(['raptor', 'rex', 'compy', 'ptero']);
/** States in which a predator is after someone. */
const hunting = new Set(['hunt', 'chase', 'stalk', 'lunge', 'circle', 'dive', 'carry', 'hold']);

/** Officer Brooks' rifle: the predator nearest whom she guards, that can get at them. */
export class Guard {
  private cooldown = 0.5;
  /** Seconds since she last fired, and whom she's covering. */
  since = Infinity;
  aim: Dino | null = null;

  constructor(private readonly random: () => number) {}

  /** A dart now, from `at`, to keep `ward` safe: the target and whether it hits. */
  step(dt: number, at: { x: number; z: number }, ward: { x: number; z: number; y: number }, dinos: Dino[], canReach: (d: Dino, x: number, z: number) => boolean) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.since += dt;
    const r = officerRules;
    let target: Dino | null = null,
      nearest = Infinity;
    for (const d of dinos) {
      if (!predators.has(d.species) || !hunting.has(d.state) || Math.hypot(d.x - at.x, d.z - at.z) > r.range || aloft(d, ward.y) || !canReach(d, ward.x, ward.z)) continue;
      const k = Math.hypot(d.x - ward.x, d.z - ward.z);
      if (k < nearest) {
        target = d;
        nearest = k;
      }
    }
    this.aim = target;
    if (!target || this.cooldown > 0) return null;
    this.cooldown = r.every;
    this.since = 0;
    return { target, hit: this.random() < r.aim };
  }
}

/** Who of the park's people ride with you: the scientist on the story, the pair once they're with you. */
export function parkRiders(story: boolean, pair: boolean) {
  const who: Speaker[] = [...(story ? (['scientist'] as const) : []), ...(pair ? (['hiker', 'officer'] as const) : [])];
  return who.map((w) => ({ name: cast[w].name, color: cast[w].color }));
}
