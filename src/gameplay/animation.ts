// Procedural body animation for the player and pedestrians: walk and run cycles with knees
// and elbows, idle breathing, jumps, landings, falls, swimming, tuck-and-roll and ragdoll
// tumbles, and getting back up. Angles are Euler degrees [x, y, z] in each joint's parent
// frame. For limbs hanging down, +x swings them forward, which flexes a hip or shoulder. A
// knee bends with negative x and an elbow with positive x. For arms, z raises them sideways
// (negative for the left arm).

import { Quat, V3 } from '../physics/math';
import type { PersonModel } from '../world/models/types';

export type Joint =
  | 'torso'
  | 'head'
  | 'leftUpperArm'
  | 'leftForearm'
  | 'rightUpperArm'
  | 'rightForearm'
  | 'leftThigh'
  | 'leftShin'
  | 'rightThigh'
  | 'rightShin';

export const joints: Joint[] = [
  'torso',
  'head',
  'leftUpperArm',
  'leftForearm',
  'rightUpperArm',
  'rightForearm',
  'leftThigh',
  'leftShin',
  'rightThigh',
  'rightShin',
];

export type Angles = [number, number, number];

export interface Pose {
  /** Vertical offset of the hips in meters. */
  bob: number;
  joints: Record<Joint, Angles>;
}

export interface Motion {
  /** Speed along the facing direction in m/s (negative walks backward). */
  forward: number;
  /** Sideways speed, positive to the right. */
  side: number;
  airborne: boolean;
  vy: number;
  swimming: boolean;
  height: number;
  tumble?: { mode: 'tuck' | 'flop'; energy: number; seed: number };
  /** 0–1 progress of standing back up after a tumble. */
  getUp?: number;
  /**
   * A weapon in hand: which kind, the aim pitch in radians (up positive), the bat swing's
   * progress (0–1, or -1 when not swinging) and recoil (0–1).
   */
  hold?: { weapon: 'bat' | 'pistol' | 'long'; pitch: number; swing: number; recoil: number };
  /** Monsters move their own way. */
  monster?: 'zombie' | 'runner' | 'brute';
  /** Seated on a bike: how to sit, and the pedaling rate in radians per second. */
  riding?: { posture: Posture; pedal: number };
}

export type Posture = 'bicycle' | 'scooter' | 'dirt' | 'sport' | 'cruiser';

/** Seated poses: torso lean, hip and knee angles, and arms reaching for the bars. */
const postures: Record<Posture, { torso: number; head: number; thigh: number; shin: number; arm: number; elbow: number }> = {
  bicycle: { torso: -20, head: 12, thigh: 70, shin: -70, arm: 55, elbow: 20 },
  scooter: { torso: -5, head: 4, thigh: 80, shin: -85, arm: 50, elbow: 25 },
  dirt: { torso: -15, head: 10, thigh: 65, shin: -95, arm: 60, elbow: 40 },
  sport: { torso: -40, head: 28, thigh: 75, shin: -120, arm: 70, elbow: 30 },
  cruiser: { torso: 5, head: -4, thigh: 75, shin: -20, arm: 45, elbow: 10 },
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const blank = (): Record<Joint, Angles> =>
  Object.fromEntries(joints.map((j) => [j, [0, 0, 0] as Angles])) as Record<Joint, Angles>;

function mixPose(a: Pose, b: Pose, t: number): Pose {
  const out = blank();
  for (const j of joints) out[j] = [0, 1, 2].map((k) => a.joints[j][k] + (b.joints[j][k] - a.joints[j][k]) * t) as Angles;
  return { bob: a.bob + (b.bob - a.bob) * t, joints: out };
}

function tuckPose(): Pose {
  const j = blank();
  j.torso = [-35, 0, 0];
  j.head = [-25, 0, 0];
  j.leftThigh = j.rightThigh = [115, 0, 0];
  j.leftShin = j.rightShin = [-135, 0, 0];
  j.leftUpperArm = [70, 0, -10];
  j.rightUpperArm = [70, 0, 10];
  j.leftForearm = j.rightForearm = [100, 0, 0];
  return { bob: 0, joints: j };
}

function flopPose(time: number, energy: number, seed: number): Pose {
  const e = 0.25 + 0.75 * energy;
  const s = (rate: number, offset: number) => Math.sin(time * rate + seed * offset);
  const j = blank();
  j.torso = [s(5, 1) * 20 * e, s(3.7, 2) * 15 * e, 0];
  j.head = [s(7, 3) * 25 * e, s(6, 4) * 20 * e, 0];
  j.leftUpperArm = [s(7, 5) * 80 * e, 0, -(60 + 55 * s(9, 6) * e)];
  j.rightUpperArm = [s(6.3, 7) * 80 * e, 0, 60 + 55 * s(8.3, 8) * e];
  j.leftForearm = [20 + 50 * Math.abs(s(10, 9)) * e, 0, 0];
  j.rightForearm = [20 + 50 * Math.abs(s(9.1, 10)) * e, 0, 0];
  j.leftThigh = [s(6.5, 11) * 55 * e, 0, -(10 + 20 * Math.abs(s(5, 12)))];
  j.rightThigh = [s(5.9, 13) * 55 * e, 0, 10 + 20 * Math.abs(s(5.5, 14))];
  j.leftShin = [-(15 + 50 * Math.abs(s(8, 15)) * e), 0, 0];
  j.rightShin = [-(15 + 50 * Math.abs(s(7.4, 16)) * e), 0, 0];
  return { bob: 0, joints: j };
}

export class Animator {
  private phase = 0;
  private time = 0;
  private wasAirborne = false;
  private land = 0;
  private lastTumble: { mode: 'tuck' | 'flop'; seed: number } = { mode: 'tuck', seed: 0 };

  update(dt: number, m: Motion): Pose {
    this.time += dt;
    let pose: Pose;
    if (m.riding) {
      pose = this.ride(dt, m.riding);
      this.wasAirborne = false;
    } else if (m.tumble) {
      this.lastTumble = { mode: m.tumble.mode, seed: m.tumble.seed };
      pose = m.tumble.mode === 'tuck' ? tuckPose() : flopPose(this.time, m.tumble.energy, m.tumble.seed);
      this.wasAirborne = false;
    } else if (m.getUp !== undefined && m.getUp < 1) {
      const lying = this.lastTumble.mode === 'tuck' ? tuckPose() : flopPose(0, 0, this.lastTumble.seed);
      const t = m.getUp * m.getUp * (3 - 2 * m.getUp);
      pose = mixPose(lying, this.stand(dt, { ...m, forward: 0, side: 0 }), t);
    } else if (m.swimming) {
      pose = this.swim(dt, m);
    } else if (m.airborne) {
      pose = this.air(m);
      this.wasAirborne = true;
    } else {
      if (this.wasAirborne) this.land = 0.25;
      this.wasAirborne = false;
      pose = this.stand(dt, m);
      if (this.land > 0) {
        const k = this.land / 0.25;
        pose.bob -= 0.12 * k;
        for (const t of ['leftThigh', 'rightThigh'] as const) pose.joints[t][0] += 40 * k;
        for (const s of ['leftShin', 'rightShin'] as const) pose.joints[s][0] -= 70 * k;
        pose.joints.torso[0] -= 10 * k;
        this.land = Math.max(0, this.land - dt);
      }
    }
    if (m.monster && !m.tumble) this.monsterGait(pose, m.monster);
    if (m.hold && !m.tumble && !m.riding && !(m.getUp !== undefined && m.getUp < 1) && !m.swimming) this.holdWeapon(pose, m.hold);
    // Joints only bend the way joints bend.
    for (const knee of ['leftShin', 'rightShin'] as const) pose.joints[knee][0] = Math.min(0, pose.joints[knee][0]);
    for (const elbow of ['leftForearm', 'rightForearm'] as const) pose.joints[elbow][0] = Math.max(0, pose.joints[elbow][0]);
    return pose;
  }

  /** Standing, walking and running, blended by speed. */
  private stand(dt: number, m: Motion): Pose {
    const speed = Math.hypot(m.forward, m.side);
    const run = clamp((speed - 2.4) / 2.6, 0, 1);
    const a = clamp(speed / 1.3, 0, 1);
    const stride = m.height * (0.82 + 0.55 * run);
    const direction = m.forward < -0.1 ? -1 : 1;
    this.phase += (2 * Math.PI * speed * dt * direction) / stride;
    const p = this.phase;
    const j = blank();
    const swing = (26 + 22 * run) * a;
    j.leftThigh = [Math.sin(p) * swing, 0, 0];
    j.rightThigh = [-Math.sin(p) * swing, 0, 0];
    // The knee folds as the leg swings through, more when running.
    const fold = (22 + 60 * run) * a;
    j.leftShin = [-(6 * a + fold * Math.max(0, Math.cos(p))), 0, 0];
    j.rightShin = [-(6 * a + fold * Math.max(0, -Math.cos(p))), 0, 0];
    const arm = (18 + 30 * run) * a;
    const breathe = Math.sin(this.time * 1.7);
    j.leftUpperArm = [-Math.sin(p) * arm + breathe * (1 - a), 0, -4];
    j.rightUpperArm = [Math.sin(p) * arm + breathe * (1 - a), 0, 4];
    j.leftForearm = [8 + (6 + 58 * run) * a + 10 * a * Math.max(0, -Math.sin(p)), 0, 0];
    j.rightForearm = [8 + (6 + 58 * run) * a + 10 * a * Math.max(0, Math.sin(p)), 0, 0];
    const lean = -(2 + 11 * run) * a;
    const strafe = speed > 0.1 ? clamp(m.side / speed, -1, 1) : 0;
    j.torso = [lean + breathe * 1.2 * (1 - a), Math.sin(p) * (5 + 5 * run) * a - strafe * 15 * a, 0];
    j.head = [-lean * 0.5, 0, 0];
    const bob = (0.015 + 0.04 * run) * a * Math.cos(2 * p) - (0.01 + 0.03 * run) * a;
    return { bob, joints: j };
  }

  /** Arms and posture for monsters, over the walk cycle. */
  private monsterGait(pose: Pose, kind: 'zombie' | 'runner' | 'brute') {
    const j = pose.joints;
    const sway = Math.sin(this.phase) * 6;
    if (kind === 'zombie') {
      j.leftUpperArm = [84 + sway, 0, -6];
      j.rightUpperArm = [80 - sway, 0, 6];
      j.leftForearm = j.rightForearm = [10, 0, 0];
      j.torso = [j.torso[0] - 6, j.torso[1], 6 * Math.sin(this.phase * 0.5)];
      j.head = [-10, 0, 12];
    } else if (kind === 'runner') {
      j.torso = [-35, j.torso[1], 0];
      j.head = [30, 0, 0];
      j.leftUpperArm = [j.leftUpperArm[0] + 20, 0, -14];
      j.rightUpperArm = [j.rightUpperArm[0] + 20, 0, 14];
    } else {
      j.leftUpperArm = [j.leftUpperArm[0] * 0.5 + 10, 0, -22];
      j.rightUpperArm = [j.rightUpperArm[0] * 0.5 + 10, 0, 22];
      j.leftForearm = j.rightForearm = [25, 0, 0];
      j.torso = [-12, j.torso[1], 0];
      j.head = [8, 0, 0];
    }
  }

  /** Arms (and for the bat, the torso) for holding, aiming and swinging a weapon. */
  private holdWeapon(pose: Pose, h: NonNullable<Motion['hold']>) {
    const j = pose.joints;
    const aim = (h.pitch * 180) / Math.PI;
    const kick = h.recoil * 12;
    if (h.weapon === 'pistol') {
      j.rightUpperArm = [82 + aim + kick, 0, 12];
      j.rightForearm = [8, 0, 0];
      j.leftUpperArm = [74 + aim + kick, 0, -28];
      j.leftForearm = [32, 0, 0];
      j.torso = [j.torso[0], j.torso[1] * 0.3, 0];
    } else if (h.weapon === 'long') {
      j.rightUpperArm = [40 + aim * 0.8 + kick, 0, 38];
      j.rightForearm = [95, 0, 0];
      j.leftUpperArm = [78 + aim + kick, 0, -12];
      j.leftForearm = [22, 0, 0];
      j.torso = [j.torso[0], -12 + j.torso[1] * 0.3, 0];
    } else if (h.swing < 0) {
      // Bat on the shoulder.
      j.rightUpperArm = [125, 0, 25];
      j.rightForearm = [110, 0, 0];
      j.leftUpperArm = [95, 0, -5];
      j.leftForearm = [90, 0, 0];
    } else {
      // Wind up and swing through, twisting from right to left.
      const t = h.swing;
      const arc = t < 0.25 ? t / 0.25 : 1 - (t - 0.25) / 0.75;
      const through = Math.min(1, Math.max(0, (t - 0.15) / 0.5));
      j.torso = [j.torso[0] - 8, 45 - 100 * through, 0];
      j.rightUpperArm = [125 - 75 * through, 0, 25 + 30 * through];
      j.rightForearm = [100 - 80 * through * (1 - arc * 0.2), 0, 0];
      j.leftUpperArm = [95 - 40 * through, 0, -5];
      j.leftForearm = [90 - 60 * through, 0, 0];
    }
  }

  /** Sitting on a bike, pedaling a bicycle. */
  private ride(dt: number, r: { posture: Posture; pedal: number }): Pose {
    const p = postures[r.posture];
    this.phase += r.pedal * dt;
    const pedaling = r.posture === 'bicycle';
    const swing = pedaling ? Math.sin(this.phase) * 22 : 0;
    const knee = pedaling ? Math.cos(this.phase) * 25 : 0;
    const j = blank();
    j.torso = [p.torso, 0, 0];
    j.head = [p.head, 0, 0];
    j.leftThigh = [p.thigh + swing, 0, -4];
    j.rightThigh = [p.thigh - swing, 0, 4];
    j.leftShin = [p.shin - knee, 0, 0];
    j.rightShin = [p.shin + knee, 0, 0];
    // The arms reach forward for the bars, a little outward.
    j.leftUpperArm = [p.arm - p.torso, 0, -10];
    j.rightUpperArm = [p.arm - p.torso, 0, 10];
    j.leftForearm = j.rightForearm = [p.elbow, 0, 0];
    return { bob: 0, joints: j };
  }

  private air(m: Motion): Pose {
    const j = blank();
    const t = this.time;
    if (m.vy < -6) {
      // A long fall: arms and legs flail.
      j.leftUpperArm = [Math.sin(t * 11) * 40, 0, -(70 + 25 * Math.sin(t * 13))];
      j.rightUpperArm = [Math.sin(t * 10 + 1) * 40, 0, 70 + 25 * Math.sin(t * 12 + 2)];
      j.leftForearm = j.rightForearm = [40 + 20 * Math.sin(t * 9), 0, 0];
      j.leftThigh = [Math.sin(t * 9) * 30, 0, 0];
      j.rightThigh = [-Math.sin(t * 9) * 30, 0, 0];
      j.leftShin = [-(30 + 20 * Math.sin(t * 10)), 0, 0];
      j.rightShin = [-(30 - 20 * Math.sin(t * 10)), 0, 0];
      j.torso = [-5, 0, 0];
      return { bob: 0, joints: j };
    }
    j.leftThigh = [40, 0, 0];
    j.rightThigh = [25, 0, 0];
    j.leftShin = [-70, 0, 0];
    j.rightShin = [-55, 0, 0];
    j.leftUpperArm = [-15, 0, -35];
    j.rightUpperArm = [-15, 0, 35];
    j.leftForearm = j.rightForearm = [35, 0, 0];
    j.torso = [-8, 0, 0];
    return { bob: 0, joints: j };
  }

  private swim(dt: number, m: Motion): Pose {
    this.phase += dt * (2 * Math.PI) * (0.6 + 0.3 * Math.min(1, Math.abs(m.forward)));
    const p = this.phase;
    const j = blank();
    j.leftUpperArm = [70 + 60 * Math.sin(p), 0, -(20 + 20 * Math.cos(p))];
    j.rightUpperArm = [70 + 60 * Math.sin(p), 0, 20 + 20 * Math.cos(p)];
    j.leftForearm = j.rightForearm = [30 + 30 * Math.max(0, Math.sin(p)), 0, 0];
    j.leftThigh = [20 + 15 * Math.sin(p + Math.PI), 0, -8];
    j.rightThigh = [20 + 15 * Math.sin(p + Math.PI), 0, 8];
    j.leftShin = j.rightShin = [-(40 + 30 * Math.max(0, Math.cos(p))), 0, 0];
    j.torso = [-10, 0, 0];
    j.head = [12, 0, 0];
    return { bob: 0, joints: j };
  }
}

// ---------------------------------------------------------------------------------------
// Forward kinematics, so a tumbling body can be kept out of the ground.

export interface Bone {
  pivot: V3;
  parent: Joint | null;
  /** Points on this part, in its own frame, that can touch the ground. */
  points: V3[];
}
export type Skeleton = Record<Joint, Bone>;

/** Reads joint pivots and contact points (limb ends, head top, shoulders, hips) from a model. */
export function skeleton(model: PersonModel): Skeleton {
  const out = {} as Skeleton;
  for (const j of joints) {
    const part = model.parts[j];
    const p = part.mesh.positions;
    let lo = Infinity,
      hi = -Infinity,
      wide = 0;
    for (let i = 0; i < p.length; i += 3) {
      lo = Math.min(lo, p[i + 1]);
      hi = Math.max(hi, p[i + 1]);
      wide = Math.max(wide, Math.abs(p[i]));
    }
    const points =
      j === 'torso'
        ? [new V3(-wide, 0, 0), new V3(wide, 0, 0), new V3(-wide, hi, 0), new V3(wide, hi, 0), new V3(0, hi / 2, 0)]
        : j === 'head'
          ? [new V3(0, hi, 0), new V3(0, hi / 2, 0)]
          : [new V3(0, 0, 0), new V3(0, lo, 0)];
    out[j] = { pivot: new V3(...part.pivot), parent: part.parent, points };
  }
  return out;
}

const toRadians = Math.PI / 180;
/** The same Euler order PlayCanvas uses for local angles: x first, then y, then z. */
export function eulerQuat([x, y, z]: Angles) {
  return Quat.axisAngle(new V3(0, 0, 1), z * toRadians)
    .multiply(Quat.axisAngle(new V3(0, 1, 0), y * toRadians))
    .multiply(Quat.axisAngle(new V3(1, 0, 0), x * toRadians));
}

/** World positions of a posed body's contact points, with the feet origin at `position`. */
export function posePoints(bones: Skeleton, pose: Pose, position: V3, orientation: Quat) {
  const frames = new Map<Joint, { origin: V3; rotation: Quat }>();
  const body = { origin: position.add(orientation.rotate(new V3(0, pose.bob, 0))), rotation: orientation };
  const frame = (j: Joint): { origin: V3; rotation: Quat } => {
    let f = frames.get(j);
    if (f) return f;
    const bone = bones[j];
    const parent = bone.parent ? frame(bone.parent) : body;
    f = {
      origin: parent.origin.add(parent.rotation.rotate(bone.pivot)),
      rotation: parent.rotation.multiply(eulerQuat(pose.joints[j])),
    };
    frames.set(j, f);
    return f;
  };
  const out: V3[] = [];
  for (const j of joints) {
    const f = frame(j);
    for (const p of bones[j].points) out.push(f.origin.add(f.rotation.rotate(p)));
  }
  return out;
}

/** How far to raise a body so no contact point is below the ground under it. */
export function groundLift(points: V3[], ground: (x: number, z: number) => number, clearance = 0.04) {
  let lift = 0;
  for (const p of points) lift = Math.max(lift, ground(p.x, p.z) + clearance - p.y);
  return lift;
}
