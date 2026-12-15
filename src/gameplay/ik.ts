// Kinematics for the jointed people: the joint list and skeleton read from a model, Euler
// angles in PlayCanvas' order and back, forward kinematics to place any joint, and two-bone
// inverse kinematics so hands can reach what they hold.
//
// Frames: the body frame has the feet at the origin, +x right, +y up and -z forward. Each
// joint's frame sits at its pivot in its parent's frame, turned by its pose angles.

import { Quat, V3 } from '../physics/math';
import { halfJoints, personJoints, type PersonModel } from '../world/models/types';
import type { Pose } from './animation';

export type Joint =
  | 'torso'
  | 'chest'
  | 'head'
  | 'leftUpperArm'
  | 'leftForearm'
  | 'rightUpperArm'
  | 'rightForearm'
  | 'leftThigh'
  | 'leftShin'
  | 'rightThigh'
  | 'rightShin';

export const joints: Joint[] = [...personJoints];

/** Euler degrees [x, y, z] in a joint's parent frame. */
export type Angles = [number, number, number];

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
  // Each part's reach counts its own pieces and the shell's vertices that mostly ride it.
  const origin = (j: Joint): number[] => {
    const part = model.parts[j];
    const base = part.parent ? origin(part.parent) : [0, 0, 0];
    return base.map((v, k) => v + part.pivot[k]);
  };
  const shell = model.shell;
  const owner = (b: number): Joint => (b < personJoints.length ? personJoints[b] : halfJoints[b - personJoints.length]);
  for (const j of joints) {
    const part = model.parts[j];
    const p = part.mesh.positions;
    let lo = Infinity,
      hi = -Infinity,
      wide = 0;
    const reach = (x: number, y: number) => {
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
      wide = Math.max(wide, Math.abs(x));
    };
    for (let i = 0; i < p.length; i += 3) reach(p[i], p[i + 1]);
    const o = origin(j);
    const sp = shell.mesh.positions;
    for (let v = 0; v < shell.mesh.vertexCount; v++) {
      const main = shell.weights[v * 2] >= 0.5 ? shell.joints[v * 2] : shell.joints[v * 2 + 1];
      if (owner(main) === j) reach(sp[v * 3] - o[0], sp[v * 3 + 1] - o[1]);
    }
    // A part reaches at least to the joints hung on it (the skin over a joint rides both).
    for (const child of joints) if (model.parts[child].parent === j) reach(0, model.parts[child].pivot[1]);
    const points =
      j === 'torso' || j === 'chest'
        ? [new V3(-wide, 0, 0), new V3(wide, 0, 0), new V3(-wide, hi, 0), new V3(wide, hi, 0), new V3(0, hi / 2, 0)]
        : j === 'head'
          ? [new V3(0, hi, 0), new V3(0, hi / 2, 0)]
          : [new V3(0, 0, 0), new V3(0, lo, 0)];
    out[j] = { pivot: new V3(...part.pivot), parent: part.parent, points };
  }
  return out;
}

/** What the animator needs to know about a body to pose its arms. */
export interface BodyRig {
  bones: Skeleton;
  /** Shoulder to elbow. */
  upper: number;
  /** Elbow to the middle of the palm. */
  lower: number;
  height: number;
  /** A senior's forward stoop, in degrees. */
  stoop: number;
}

export function bodyRig(model: PersonModel): BodyRig {
  return { bones: skeleton(model), upper: model.arm.upper, lower: model.arm.lower, height: model.height, stoop: model.stoop };
}

const toRadians = Math.PI / 180;
/** The same Euler order PlayCanvas uses for local angles: x first, then y, then z. */
export function eulerQuat([x, y, z]: Angles) {
  return Quat.axisAngle(new V3(0, 0, 1), z * toRadians)
    .multiply(Quat.axisAngle(new V3(0, 1, 0), y * toRadians))
    .multiply(Quat.axisAngle(new V3(1, 0, 0), x * toRadians));
}

/** Euler degrees for a rotation, the inverse of `eulerQuat`. */
export function eulerOf(q: Quat): Angles {
  const X = q.rotate(new V3(1, 0, 0)),
    Y = q.rotate(new V3(0, 1, 0)),
    Z = q.rotate(new V3(0, 0, 1));
  // The matrix Rz·Ry·Rx has columns X, Y, Z: R20 = X.z, R21 = Y.z, R22 = Z.z, R10 = X.y, R00 = X.x.
  const sy = Math.max(-1, Math.min(1, -X.z));
  const y = Math.asin(sy);
  let x: number, z: number;
  if (Math.abs(sy) < 1 - 1e-9) {
    x = Math.atan2(Y.z, Z.z);
    z = Math.atan2(X.y, X.x);
  } else {
    // Gimbal lock: only x - z (or x + z) is known, so put it all in x.
    z = 0;
    x = sy > 0 ? Math.atan2(Y.x, Y.y) : Math.atan2(-Y.x, Y.y);
  }
  return [x / toRadians, y / toRadians, z / toRadians];
}

/** The same rotation as `a`, written with angles as close as possible to `near`. */
export function nearestAngles(a: Angles, near: Angles): Angles {
  const wrap = (v: number, to: number) => v + 360 * Math.round((to - v) / 360);
  const direct: Angles = [wrap(a[0], near[0]), wrap(a[1], near[1]), wrap(a[2], near[2])];
  const flipped: Angles = [wrap(a[0] + 180, near[0]), wrap(180 - a[1], near[1]), wrap(a[2] + 180, near[2])];
  const cost = (b: Angles) => Math.abs(b[0] - near[0]) + Math.abs(b[1] - near[1]) + Math.abs(b[2] - near[2]);
  return cost(flipped) < cost(direct) ? flipped : direct;
}

export interface Frame {
  origin: V3;
  rotation: Quat;
}

/** The riding stance widens the hips around the saddle. Both skin bones at
 * each joint use the same pivot, in the renderer and in forward kinematics. */
export function jointPivot(bones: Skeleton, j: Joint, pose: Pose) {
  const p = bones[j].pivot;
  if (pose.legs) {
    if (j === 'leftThigh' || j === 'rightThigh') return new V3(Math.sign(p.x) * pose.legs.hipHalf, p.y, 0);
    if (j === 'leftShin' || j === 'rightShin') return new V3(0, -pose.legs.thigh, 0);
  }
  return p;
}

/** Every joint's frame in the body frame (feet at the origin, hips raised by the pose's bob). */
export function jointFrames(bones: Skeleton, pose: Pose): Record<Joint, Frame> {
  const out = {} as Record<Joint, Frame>;
  const body: Frame = { origin: new V3(0, pose.bob, -(pose.seatForward ?? 0)), rotation: new Quat() };
  const frame = (j: Joint): Frame => {
    if (out[j]) return out[j];
    const bone = bones[j];
    const parent = bone.parent ? frame(bone.parent) : body;
    return (out[j] = {
      origin: parent.origin.add(parent.rotation.rotate(jointPivot(bones, j, pose))),
      rotation: parent.rotation.multiply(eulerQuat(pose.joints[j])),
    });
  };
  for (const j of joints) frame(j);
  return out;
}

/** Where a posed hand's palm is, in the body frame. */
export function handPoint(rig: BodyRig, pose: Pose, side: 'left' | 'right') {
  const f = jointFrames(rig.bones, pose)[side === 'left' ? 'leftForearm' : 'rightForearm'];
  return f.origin.add(f.rotation.rotate(new V3(0, -rig.lower, 0)));
}

/** Where a posed body's held prop is, in the body frame, or null with empty hands. */
export function propFrame(rig: BodyRig, pose: Pose): Frame | null {
  if (!pose.prop) return null;
  const f = jointFrames(rig.bones, pose).rightForearm;
  return { origin: f.origin.add(f.rotation.rotate(pose.prop.position)), rotation: f.rotation.multiply(pose.prop.rotation) };
}

/**
 * Two-bone IK for an arm hanging down from `shoulder` (in its parent's frame): the upper arm
 * and forearm angles that put the palm on `target`, with the elbow bent toward `pole`. The
 * elbow is a hinge about its local x axis and only bends forward. A target out of reach gets a
 * straight arm pointing at it.
 */
export function solveArm(shoulder: V3, target: V3, pole: V3, upper: number, lower: number): { upperArm: Angles; forearm: Angles } {
  let toTarget = target.sub(shoulder);
  let d = toTarget.length();
  const t = d > 1e-9 ? toTarget.scale(1 / d) : new V3(0, -1, 0);
  d = Math.max(Math.abs(upper - lower) + 1e-6, Math.min(upper + lower, d));
  toTarget = t.scale(d);
  // The elbow's direction off the shoulder–hand line, from the pole.
  let side = pole.reject(t);
  if (side.length() < 1e-6) side = new V3(0, -1, 0).reject(t);
  if (side.length() < 1e-6) side = new V3(0, 0, 1).reject(t);
  side = side.normalize();
  const along = (upper * upper - lower * lower + d * d) / (2 * d);
  const off = Math.sqrt(Math.max(0, upper * upper - along * along));
  const elbow = t.scale(along).add(side.scale(off));
  const u = elbow.normalize();
  const f = toTarget.sub(elbow).normalize();
  // The forearm leaves the upper arm's line toward local -z.
  let back = f.reject(u);
  back = back.length() > 1e-6 ? back.normalize() : side.reject(u).normalize().scale(-1);
  const Y = u.scale(-1),
    Z = back.scale(-1),
    X = Y.cross(Z);
  const upperArm = eulerOf(Quat.fromBasis(X, Y, Z));
  const bend = Math.acos(Math.max(-1, Math.min(1, u.dot(f))));
  return { upperArm, forearm: [bend / toRadians, 0, 0] };
}
