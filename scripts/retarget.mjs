// Retargets humanoid animation onto the game's jointed people (see src/gameplay/ik.ts): hips
// (the torso part) pivoting at the hip joints, a chest on them at the waist, a head, and
// hinged arms and legs. Each frame of a source clip is read as a few joint positions (waist,
// neck, shoulders, elbows, wrists, hips, knees, ankles) plus the pelvis's and head's turns,
// then turned into our Euler angles:
//
// - The hips turn with the source's pelvis bone. The chest's frame runs from the waist up to
//   the neck, with the shoulders across it, relative to the hips. Both are measured from the
//   source's rest pose so a straight stance is zero.
// - Each limb's upper bone points from its joint to the next, and the elbow or knee is a
//   hinge in the plane of the two bones. A nearly straight limb takes its twist from the
//   source bone, through an axis calibrated on the clips' bent frames.
//
// Frames here are "ours": +x right, +y up, +z back (the character faces -z). Vectors are
// [x, y, z] arrays and rotations are 3x3 matrices stored as three column vectors.

export const jointOrder = ['torso', 'chest', 'head', 'leftUpperArm', 'leftForearm', 'rightUpperArm', 'rightForearm', 'leftThigh', 'leftShin', 'rightThigh', 'rightShin'];

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a) => Math.hypot(a[0], a[1], a[2]);
export const normalize = (a) => {
  const l = length(a);
  return l > 1e-12 ? scale(a, 1 / l) : [0, 0, 0];
};
const reject = (a, n) => sub(a, scale(n, dot(a, n)));

/** Matrix (as columns X, Y, Z) times vector. */
export const apply = (m, v) => add(add(scale(m[0], v[0]), scale(m[1], v[1])), scale(m[2], v[2]));
/** Transpose times vector: a world vector in the matrix's own frame. */
export const unapply = (m, v) => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
export const multiply = (a, b) => [apply(a, b[0]), apply(a, b[1]), apply(a, b[2])];
export const transpose = (m) => [
  [m[0][0], m[1][0], m[2][0]],
  [m[0][1], m[1][1], m[2][1]],
  [m[0][2], m[1][2], m[2][2]],
];

const toDegrees = 180 / Math.PI;

/** Euler degrees [x, y, z] for a rotation, in PlayCanvas' order (R = Rz·Ry·Rx), as in ik.ts. */
export function eulerOf([X, Y, Z]) {
  const sy = Math.max(-1, Math.min(1, -X[2]));
  const y = Math.asin(sy);
  let x, z;
  if (Math.abs(sy) < 1 - 1e-9) {
    x = Math.atan2(Y[2], Z[2]);
    z = Math.atan2(X[1], X[0]);
  } else {
    z = 0;
    x = sy > 0 ? Math.atan2(Y[0], Y[1]) : Math.atan2(-Y[0], Y[1]);
  }
  return [x * toDegrees, y * toDegrees, z * toDegrees];
}

/** The same rotation as `a`, written with angles as close as possible to `near`. */
export function nearestAngles(a, near) {
  const wrap = (v, to) => v + 360 * Math.round((to - v) / 360);
  const direct = [wrap(a[0], near[0]), wrap(a[1], near[1]), wrap(a[2], near[2])];
  const flipped = [wrap(a[0] + 180, near[0]), wrap(180 - a[1], near[1]), wrap(a[2] + 180, near[2])];
  const cost = (b) => Math.abs(b[0] - near[0]) + Math.abs(b[1] - near[1]) + Math.abs(b[2] - near[2]);
  return cost(flipped) < cost(direct) ? flipped : direct;
}

/** An orthonormal frame with Y along `y` and X as near `x` as it can be. */
export function frameFrom(x, y) {
  const Y = normalize(y);
  let X = reject(x, Y);
  if (length(X) < 1e-9) X = reject([1, 0, 0], Y);
  X = normalize(X);
  return [X, Y, cross(X, Y)];
}

const smoothstep = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * A hinged limb's two joint rotations, in its parent's frame. `u` and `f` are the unit
 * directions of the upper and lower bone; `knee` hinges bend backward (negative x), elbows
 * forward. `twist` is the hinge axis to fall back on when the limb is nearly straight.
 * Returns the upper bone's frame (columns X, Y, Z), the bend in degrees, and the hinge axis
 * measured from the bend (or null when too straight to tell).
 */
export function limb(u, f, knee, twist) {
  const Y = scale(u, -1);
  const bend = Math.acos(Math.max(-1, Math.min(1, dot(u, f))));
  const off = reject(f, u);
  // Elbows bend toward local -z, knees toward +z: Z points away from or toward the bend.
  let measured = null;
  if (length(off) > 1e-6) {
    const Z = scale(normalize(off), knee ? 1 : -1);
    measured = normalize(cross(Y, Z));
  }
  let X;
  const fallback = twist ? reject(twist, Y) : null;
  const w = smoothstep(5, 20, bend * toDegrees);
  if (measured && fallback && length(fallback) > 1e-6) {
    const cal = normalize(fallback);
    // A limb bent the wrong way (a locked-out elbow or knee) counts as straight.
    X = dot(measured, cal) < 0 ? cal : normalize(add(scale(measured, w), scale(cal, 1 - w)));
  } else X = measured ?? (fallback && length(fallback) > 1e-6 ? normalize(fallback) : normalize(reject([1, 0, 0], Y)));
  const frame = frameFrom(X, Y);
  // The bend about the chosen hinge: the lower bone's angle within the hinge's plane.
  const lowY = dot(f, frame[1]),
    lowZ = dot(f, frame[2]);
  let b = Math.atan2(knee ? lowZ : -lowZ, -lowY) * toDegrees;
  b = Math.max(0, b);
  return { frame, bend: b, measured: w > 0.99 && measured && (!fallback || dot(measured, normalize(fallback)) >= 0) ? measured : null };
}

/** The chest's frame before calibration: shoulders across, waist up to the neck. */
export const chestFrame = (p) => frameFrom(sub(p.shoulder.right, p.shoulder.left), sub(p.neck, p.waist));

/**
 * One frame's points, in our axes (+x right, +y up, +z back): `waist`, `neck`, `shoulder`,
 * `elbow`, `wrist`, `hip`, `knee`, `ankle` as { left, right }, and the frames (column
 * matrices) of the `pelvis`, `head`, upper arms and thighs. `rest` holds the rest pose's
 * pelvis, chest and head frames.
 */
export function poseAngles(p, rest, twists) {
  const torso = multiply(p.pelvis, transpose(rest.torso));
  const chestWorld = multiply(chestFrame(p), transpose(rest.chest));
  const chest = multiply(transpose(torso), chestWorld);
  const head = multiply(transpose(chestWorld), multiply(p.head, transpose(rest.head)));
  const local = (v) => unapply(chestWorld, v);
  const out = { torso: eulerOf(torso), chest: eulerOf(chest), head: eulerOf(head) };
  const measured = {};
  for (const side of ['left', 'right']) {
    const arm = limb(
      normalize(local(sub(p.elbow[side], p.shoulder[side]))),
      normalize(local(sub(p.wrist[side], p.elbow[side]))),
      false,
      twists && local(apply(p.upperArm[side], twists[side + 'Arm'])),
    );
    const leg = limb(normalize(sub(p.knee[side], p.hip[side])), normalize(sub(p.ankle[side], p.knee[side])), true, twists && apply(p.thigh[side], twists[side + 'Leg']));
    out[side + 'UpperArm'] = eulerOf(arm.frame);
    out[side + 'Forearm'] = [arm.bend, 0, 0];
    out[side + 'Thigh'] = eulerOf(leg.frame);
    out[side + 'Shin'] = [-leg.bend, 0, 0];
    // In the source bones' own frames, for calibrating twist axes.
    if (arm.measured) measured[side + 'Arm'] = unapply(p.upperArm[side], apply(chestWorld, arm.measured));
    if (leg.measured) measured[side + 'Leg'] = unapply(p.thigh[side], leg.measured);
  }
  return { angles: out, measured };
}
