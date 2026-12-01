// The police chasing another player in the shared town, as this device draws them: what your
// shots and blasts can hit, and the wear each sends to the player whose device drives them
// (specs/31-multiplayer.md#one-town-for-everyone).
import { poseFootprint } from './town';
import { blastDistance, falloff, type BlastPower } from './explosions';
import { conditionLoss } from './damage';
import { specs, type ModelId } from './vehicles';
import type { Target } from './simulation';
import { V3 } from '../physics/math';
import type { KinematicBox } from '../physics/vehicle';
import type { RidePose } from '../net/presence';

/** One of another player's chasing cruisers (or their roadblock), where it's drawn here. */
export interface DrawnEscort {
  owner: string;
  pose: RidePose;
}

/** Sends `points` of wear and a shove (m/s) for cruiser `vid` to player `owner`. */
export type CopHit = (owner: string, vid: string, points: number, push: { x: number; z: number }) => void;

/** A round wears a vehicle by this share of its damage, as it does your own vehicles. */
export const escortHitRules = { shot: 0.3 };

const footprint = (p: RidePose) => (p.model in specs ? poseFootprint(p.model as ModelId, p.x, p.y, p.z, p.yaw) : []);

/**
 * Their cruisers within `range` of (x, z): police vehicles, a hit on one sent to its owner.
 * With `police` false, their cars left standing: the same, but no offense against the police.
 */
export function escortTargets(list: readonly DrawnEscort[], x: number, z: number, range: number, send: CopHit, police = true): Target[] {
  const out: Target[] = [];
  for (const { owner, pose } of list) {
    if (!pose.vid || Math.hypot(pose.x - x, pose.z - z) > range + 8) continue;
    const vid = pose.vid;
    const hit: Target['hit'] = (damage, push, _point, _melee, weapon) => {
      if (weapon !== 'web' && damage > 0) send(owner, vid, damage * escortHitRules.shot, push);
    };
    for (const c of footprint(pose)) out.push({ kind: 'vehicle', ...c, police, hit });
  }
  return out;
}

/**
 * A blast at `point`: each of their cruisers it catches gets its force there and a shove away
 * from it, as your own vehicles do. Whether it caught any.
 */
export function escortBlast(list: readonly DrawnEscort[], point: V3, power: BlastPower, send: CopHit) {
  let caught = false;
  for (const { owner, pose } of list) {
    if (!pose.vid || Math.hypot(pose.x - point.x, pose.z - point.z) > power.radius + 10) continue;
    const circles = footprint(pose);
    if (!circles.length) continue;
    const f = falloff(Math.min(...circles.map((c) => blastDistance(c, point))), power.radius);
    if (f <= 0) continue;
    const dx = pose.x - point.x,
      dz = pose.z - point.z;
    const d = Math.hypot(dx, dz);
    const kick = power.shove * f;
    send(owner, pose.vid, power.damage * f, d > 0.01 ? { x: (dx / d) * kick, z: (dz / d) * kick } : { x: 0, z: 0 });
    caught = true;
  }
  return caught;
}

/**
 * Their cruisers within `radius` of (x, z) as solid moving boxes. Running into one sends it
 * the wear a crash at that speed does (as to your own car) and a shove away from you, and is
 * attacking the police.
 */
export function escortObstacles(list: readonly DrawnEscort[], x: number, z: number, radius: number, send: CopHit, police = true) {
  const out: (KinematicBox & { onHit: (from?: { x: number; z: number }, impact?: number) => void; police: boolean })[] = [];
  for (const { owner, pose } of list) {
    const spec = specs[pose.model as ModelId];
    if (!spec || !pose.vid || Math.hypot(pose.x - x, pose.z - z) > radius + spec.length) continue;
    const vid = pose.vid;
    const forward = new V3(-Math.sin(pose.yaw), 0, -Math.cos(pose.yaw));
    out.push({
      circles: poseFootprint(pose.model as ModelId, pose.x, pose.y, pose.z, pose.yaw),
      velocity: forward.scale(pose.speed),
      police,
      onHit: (from, impact = 0) => {
        const points = conditionLoss(impact);
        if (points <= 0) return;
        const dx = pose.x - (from?.x ?? pose.x),
          dz = pose.z - (from?.z ?? pose.z);
        const d = Math.hypot(dx, dz) || 1;
        const shove = Math.min(20, impact * 0.5);
        send(owner, vid, points, { x: (dx / d) * shove, z: (dz / d) * shove });
      },
    });
  }
  return out;
}
