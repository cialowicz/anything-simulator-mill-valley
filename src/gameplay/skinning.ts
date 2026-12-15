// The skinned body (specs/07-low-poly-look.md#people): where each skin bone is at rest and in a
// pose, the shell bent by a pose (for checks and the gallery), and the one mesh the renderer
// draws, with the parts' rigid pieces folded in on their own bones.
import { Quat, V3 } from '../physics/math';
import { MeshData } from '../world/lowpoly';
import { halfJoints, personJoints, skinBoneCount, type PersonModel, type PersonPart } from '../world/models/types';
import { ankleHeight } from './bike-rider';
import type { Pose } from './animation';
import { eulerQuat, jointFrames, skeleton, type Joint } from './ik';

export interface Frame {
  origin: V3;
  rotation: Quat;
}

/** Half of a rotation, the short way round: what a half-turn bone does. */
export function halfTurn(q: Quat): Quat {
  const s = q.w < 0 ? -1 : 1;
  return new Quat(q.x * s, q.y * s, q.z * s, q.w * s + 1).normalize();
}

const rest: Pose = { bob: 0, joints: Object.fromEntries(personJoints.map((j) => [j, [0, 0, 0]])) as unknown as Pose['joints'] };

/** Each joint's place at rest, in the person's frame. */
export function restOrigins(model: PersonModel): Record<Joint, V3> {
  const f = jointFrames(skeleton(model), rest);
  return Object.fromEntries(personJoints.map((j) => [j, f[j].origin])) as Record<Joint, V3>;
}

export const shoeJoints = ['leftShin', 'rightShin'] as const;
const eyeBone = skinBoneCount + shoeJoints.length;

export function shoeOrigins(model: PersonModel, origins = restOrigins(model)) {
  return shoeJoints.map(j => new V3(origins[j].x, ankleHeight(model.height), 0));
}

/** Every skin bone's frame in a pose: the joints, half turns and shoes. */
export function boneFrames(model: PersonModel, pose: Pose): Frame[] {
  const bones = skeleton(model);
  const f = jointFrames(bones, pose);
  const out: Frame[] = personJoints.map((j) => f[j]);
  for (const j of halfJoints) {
    const parent = bones[j].parent;
    const base: Frame = parent ? f[parent] : { origin: new V3(0, pose.bob, 0), rotation: new Quat() };
    out.push({ origin: f[j].origin, rotation: base.rotation.multiply(halfTurn(eulerQuat(pose.joints[j]))) });
  }
  for (const j of shoeJoints) {
    const shin = f[j];
    const length = pose.legs?.shin ?? bones.torso.pivot.y + bones[j].pivot.y - ankleHeight(model.height);
    out.push({ origin: shin.origin.add(shin.rotation.rotate(new V3(0, -length, 0))), rotation: pose.legs ? new Quat() : shin.rotation });
  }
  return out;
}

/** Bends positions (and normals, if given) skinned `per` bones a vertex into a pose. */
function bend(model: PersonModel, pose: Pose, positions: ArrayLike<number>, per: number, joints: number[], weights: number[], normals?: ArrayLike<number>) {
  const origins = restOrigins(model);
  const shoes = shoeOrigins(model, origins);
  const restOf = (b: number) => b >= skinBoneCount ? shoes[b - skinBoneCount] : origins[boneJoint(b)];
  const frames = boneFrames(model, pose);
  const out = new Float32Array(positions.length);
  const turned = normals ? new Float32Array(normals.length) : null;
  for (let v = 0; v < positions.length / 3; v++) {
    const at = new V3(positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]);
    const n = normals ? new V3(normals[v * 3], normals[v * 3 + 1], normals[v * 3 + 2]) : null;
    let x = 0,
      y = 0,
      z = 0,
      nx = 0,
      ny = 0,
      nz = 0;
    for (let k = 0; k < per; k++) {
      const w = weights[v * per + k];
      if (!w) continue;
      const b = joints[v * per + k];
      const q = frames[b].origin.add(frames[b].rotation.rotate(at.sub(restOf(b))));
      x += q.x * w;
      y += q.y * w;
      z += q.z * w;
      if (n) {
        const r = frames[b].rotation.rotate(n);
        nx += r.x * w;
        ny += r.y * w;
        nz += r.z * w;
      }
    }
    out.set([x, y, z], v * 3);
    if (turned) {
      const l = Math.hypot(nx, ny, nz) || 1;
      turned.set([nx / l, ny / l, nz / l], v * 3);
    }
  }
  return { positions: out, normals: turned };
}

/** The shell's vertices bent into a pose (linear blend of their two bones). */
export function posedShell(model: PersonModel, pose: Pose): Float32Array {
  const { mesh, joints, weights } = model.shell;
  return bend(model, pose, mesh.positions, 2, joints, weights).positions;
}

/** The whole person, pieces and all, bent into a pose as one plain mesh (the gallery, silhouettes). */
export function posedPerson(model: PersonModel, pose: Pose): MeshData {
  const bound = bindPerson(model);
  const { positions, normals } = bend(model, pose, bound.mesh.positions, 4, bound.joints, bound.weights, bound.mesh.normals);
  const out = new MeshData();
  out.positions.push(...positions);
  out.normals.push(...normals!);
  out.colors.push(...bound.mesh.colors);
  return out;
}

/**
 * The whole person as one mesh at rest, with four bone indices and weights per vertex for
 * the renderer's skinning: the shell, then each part's pieces moved to their joint and riding
 * only it.
 */
export function bindPerson(model: PersonModel, animateEyes = false) {
  // CPU posing uses the ordinary rigid head. Live faces move lids and brows independently.
  const eyes = animateEyes && model.eyes;
  const mesh = new MeshData().append(model.shell.mesh);
  const joints: number[] = [];
  const weights: number[] = [];
  // The last ring of each leg stays tucked into its shoe as the ankle flexes.
  const cuff = ankleHeight(model.height) + 0.02;
  for (let v = 0; v < model.shell.mesh.vertexCount; v++) {
    if (mesh.positions[v * 3 + 1] < cuff) {
      const shoe = mesh.positions[v * 3] < 0 ? skinBoneCount : skinBoneCount + 1;
      joints.push(shoe, shoe, 0, 0);
    } else joints.push(model.shell.joints[v * 2], model.shell.joints[v * 2 + 1], 0, 0);
    weights.push(model.shell.weights[v * 2], model.shell.weights[v * 2 + 1], 0, 0);
  }
  const origins = restOrigins(model);
  personJoints.forEach((j, b) => {
    const part = model.parts[j].mesh;
    const bone = j === 'leftShin' ? skinBoneCount : j === 'rightShin' ? skinBoneCount + 1 : b;
    const o = origins[j];
    mesh.append(part, (q) => [q[0] + o.x, q[1] + o.y, q[2] + o.z]);
    for (let v = 0; v < part.vertexCount; v++) {
      const lid = j === 'head' && eyes && eyes.spans.some(([start, end]) => v >= start && v < end);
      const brow = j === 'head' && eyes && !lid ? eyes.brows.findIndex(([start, end]) => v >= start && v < end) : -1;
      joints.push(lid ? eyeBone : brow >= 0 ? eyeBone + 1 + brow : bone, 0, 0, 0);
      weights.push(1, 0, 0, 0);
    }
  });
  return { mesh, joints, weights, bones: eyeBone + (eyes ? 3 : 0) };
}

/** The joint a skin bone belongs to (a half-turn bone's is the joint it halves). */
export function boneJoint(b: number): Joint {
  if (b >= skinBoneCount) return shoeJoints[b - skinBoneCount];
  return b < personJoints.length ? personJoints[b] : halfJoints[b - personJoints.length];
}

/**
 * A part as it would be drawn on its own, in its joint's frame: its pieces, and the shell's
 * triangles that mostly ride it (for checks on one part's shape and colors).
 */
export function partSurface(model: PersonModel, part: PersonPart): MeshData {
  const out = new MeshData().append(model.parts[part].mesh);
  const o = restOrigins(model)[part];
  const { mesh, joints, weights } = model.shell;
  // A triangle belongs to the joint carrying most of its corners' weight.
  const owner = (t: number) => {
    const by = new Map<Joint, number>();
    for (let v = t; v < t + 3; v++) for (let k = 0; k < 2; k++) by.set(boneJoint(joints[v * 2 + k]), (by.get(boneJoint(joints[v * 2 + k])) ?? 0) + weights[v * 2 + k]);
    return [...by].reduce((a, b) => (b[1] > a[1] + 1e-9 ? b : a))[0];
  };
  const tri = new MeshData();
  for (let t = 0; t < mesh.vertexCount; t += 3) {
    if (owner(t) !== part) continue;
    for (let k = 0; k < 3; k++) {
      const v = t + k;
      tri.positions.push(mesh.positions[v * 3] - o.x, mesh.positions[v * 3 + 1] - o.y, mesh.positions[v * 3 + 2] - o.z);
      tri.normals.push(mesh.normals[v * 3], mesh.normals[v * 3 + 1], mesh.normals[v * 3 + 2]);
      tri.colors.push(...mesh.colors.slice(v * 4, v * 4 + 4));
    }
  }
  return out.append(tri);
}
