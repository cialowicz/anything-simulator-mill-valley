// Procedural motion for four-legged animals. A gait planner moves each foot: planted on the
// ground while it bears weight, sliding back under the body at exactly the animal's speed,
// then lifted in an arc to its next step. Two-bone IK bends each leg to reach its foot (front
// knees fold backward, hocks forward). Walk, trot, gallop and bound blend by speed, and each
// species adds its own carriage: grazing deer, sniffing and sitting dogs, a stalking and
// pouncing mountain lion. Knocked-over animals lie on their side and roll back up.
//
// Frames: the animal's root has its feet at y = 0 and faces -z. The body hangs at its height
// above the root, pitched (x, nose up positive) and rolled (z); every other joint's Euler
// degrees are in its parent's frame, as in ik.ts.

import { Quat, V3 } from '../physics/math';
import { horseKinds, type AnimalKind, type AnimalModel } from '../world/models/animals';
import { eulerQuat, solveArm, type Angles, type Frame } from './ik';

export const legs = ['frontLeft', 'frontRight', 'backLeft', 'backRight'] as const;
export type Leg = (typeof legs)[number];
export type AnimalJoint = 'neck' | 'head' | 'tail' | `${Leg}Upper` | `${Leg}Lower`;
const animalJoints: AnimalJoint[] = ['neck', 'head', 'tail', ...legs.flatMap((l) => [`${l}Upper` as const, `${l}Lower` as const])];

export type AnimalStyle = 'dog' | 'deer' | 'coyote' | 'lion' | 'horse';
export const styleOf = (kind: AnimalKind): AnimalStyle =>
  (horseKinds as readonly string[]).includes(kind)
    ? 'horse'
    : kind === 'doe' || kind === 'buck' || kind === 'fawn'
      ? 'deer'
      : kind === 'coyote'
        ? 'coyote'
        : kind === 'lion'
          ? 'lion'
          : 'dog';

export interface AnimalRig {
  hip: number;
  length: number;
  width: number;
  /** Each joint's pivot in its parent's frame ('body' for the body itself). */
  pivots: Record<AnimalJoint, V3>;
  parents: Record<AnimalJoint, AnimalJoint | 'body'>;
  upper: number;
  lower: number;
  muzzle: V3;
  /** Neck and head angles that bring the muzzle to the grass. */
  grazeNeck: number;
  grazeHead: number;
  /** Standing height, and the crouch and chest dip (degrees) to graze. */
  stand: number;
  crouch: number;
  dip: number;
}

export function animalRig(model: AnimalModel): AnimalRig {
  const pivots = {} as Record<AnimalJoint, V3>;
  const parents = {} as Record<AnimalJoint, AnimalJoint | 'body'>;
  for (const j of animalJoints) {
    pivots[j] = new V3(...model.parts[j].pivot);
    parents[j] = (model.parts[j].parent ?? 'body') as AnimalJoint | 'body';
  }
  const lowerPart = model.parts.frontLeftLower.mesh.positions;
  let sole = 0;
  for (let i = 1; i < lowerPart.length; i += 3) sole = Math.min(sole, lowerPart[i]);
  const rig: AnimalRig = {
    hip: model.hip,
    length: model.length,
    width: model.width,
    pivots,
    parents,
    upper: -model.parts.frontLeftLower.pivot[1],
    lower: -sole,
    muzzle: new V3(...model.muzzle),
    grazeNeck: 0,
    grazeHead: 0,
    stand: model.stance?.stand ?? 0.92,
    crouch: model.stance?.crouch ?? graze.crouch,
    dip: model.stance?.dip ?? graze.dip,
  };
  // The least neck bend that brings the muzzle to the grass in the grazing stance (or the
  // lowest it gets), with the head tipped to point the muzzle at the ground.
  const grazing = grazeStance(rig);
  let best = Infinity;
  for (let n = 0; n >= -150; n -= 2) {
    const head = clamp(-80 - n, -70, 60);
    grazing.joints.neck = [n, 0, 0];
    grazing.joints.head = [head, 0, 0];
    const y = muzzleOf(rig, grazing).y;
    if (y < best) [best, rig.grazeNeck, rig.grazeHead] = [y, n, head];
    if (y < 0.04) break;
  }
  return rig;
}

export interface AnimalMotion {
  ground?: (x: number, z: number) => number;
  /** Forward speed in m/s. */
  speed: number;
  /** Heading in radians (positive turns left), so the head can lead turns. */
  yaw?: number;
  graze?: boolean;
  /** Head up, watching. */
  alert?: boolean;
  /** A horse being tamed: rearing and kicking out (specs/44-horses.md#taming). */
  buck?: boolean;
  /** Running away: deer bound and raise their tails. */
  flee?: boolean;
  stalk?: boolean;
  pounce?: boolean;
  down?: boolean;
  sit?: boolean;
  sniff?: boolean;
  wag?: boolean;
  /**
   * The gait phase (0–1) as whoever simulates the animal keeps it (`gaitRate`): the legs are
   * eased onto it, so every device steps them alike (docs/object-model-design.md).
   */
  gait?: number;
}

export interface AnimalPose {
  body: { height: number; pitch: number; roll: number };
  joints: Record<AnimalJoint, Angles>;
  /** Where each foot is meant to be, in the root's frame. */
  targets?: Record<Leg, V3>;
}

/** Head down to the grass: crouched a little, chest dipped, head tipped down. */
const graze = { crouch: 0.86, dip: -12 };
function grazeStance(rig: AnimalRig): AnimalPose {
  const pose = restPose(rig);
  pose.body = { height: rig.hip * rig.stand * rig.crouch, pitch: rig.dip, roll: 0 };
  return pose;
}

function restPose(rig: AnimalRig): AnimalPose {
  return { body: { height: rig.hip, pitch: 0, roll: 0 }, joints: Object.fromEntries(animalJoints.map((j) => [j, [0, 0, 0]])) as Record<AnimalJoint, Angles> };
}

/** Every joint's frame (and the body's) in the root's frame. */
export function animalFrames(rig: AnimalRig, pose: AnimalPose): Record<AnimalJoint | 'body', Frame> {
  const out = { body: { origin: new V3(0, pose.body.height, 0), rotation: eulerQuat([pose.body.pitch, 0, pose.body.roll]) } } as Record<AnimalJoint | 'body', Frame>;
  const frame = (j: AnimalJoint): Frame => {
    if (out[j]) return out[j];
    const parent = rig.parents[j] === 'body' ? out.body : frame(rig.parents[j] as AnimalJoint);
    return (out[j] = { origin: parent.origin.add(parent.rotation.rotate(rig.pivots[j])), rotation: parent.rotation.multiply(eulerQuat(pose.joints[j])) });
  };
  for (const j of animalJoints) frame(j);
  return out;
}

export function footOf(rig: AnimalRig, pose: AnimalPose, leg: Leg) {
  const f = animalFrames(rig, pose)[`${leg}Lower`];
  return f.origin.add(f.rotation.rotate(new V3(0, -rig.lower, 0)));
}

export function muzzleOf(rig: AnimalRig, pose: AnimalPose) {
  const f = animalFrames(rig, pose).head;
  return f.origin.add(f.rotation.rotate(rig.muzzle));
}

// ---------------------------------------------------------------------------------------
// Gaits: when each foot lifts (a share of the stride), how much of the stride it spends on
// the ground, the stride length and how high a foot lifts, both in hip heights. Strides are
// sized so a planted foot never travels farther than the legs reach; faster gaits spend more
// of the stride in the air rather than taking impossible steps.

interface Gait {
  offsets: Record<Leg, number>;
  duty: number;
  stride: number;
  lift: number;
}
const walk: Gait = { offsets: { backLeft: 0, frontLeft: 0.25, backRight: 0.5, frontRight: 0.75 }, duty: 0.62, stride: 1.2, lift: 0.1 };
const trot: Gait = { offsets: { frontLeft: 0, backRight: 0, frontRight: 0.5, backLeft: 0.5 }, duty: 0.45, stride: 1.8, lift: 0.14 };
const gallop: Gait = { offsets: { backLeft: 0, backRight: 0.1, frontRight: 0.45, frontLeft: 0.55 }, duty: 0.22, stride: 3.8, lift: 0.2 };
const bound: Gait = { offsets: { backLeft: 0, backRight: 0.04, frontLeft: 0.46, frontRight: 0.5 }, duty: 0.2, stride: 4.2, lift: 0.25 };

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const smooth = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const wrap01 = (v: number) => v - Math.floor(v);
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * How fast an animal of hip height `hip` cycles its gait at `speed`, cycles a second: as the
 * animator steps it, without its easing between gaits, so whoever simulates the animal can keep
 * its gait phase for every device to draw (docs/object-model-design.md).
 */
export function gaitRate(hip: number, speed: number, flee = false, style: AnimalStyle = 'dog') {
  const s = Math.max(0, speed);
  const vRef = Math.sqrt(9.8 * hip);
  const toTrot = smooth(clamp((s / vRef - 0.45) / 0.2, 0, 1));
  const toFast = smooth(clamp((s / vRef - 1.6) / 0.5, 0, 1));
  const g = mixGait(mixGait(walk, trot, toTrot), flee && style === 'deer' ? bound : gallop, toFast);
  return s / (g.stride * hip);
}

function mixGait(a: Gait, b: Gait, t: number): Gait {
  const offsets = {} as Record<Leg, number>;
  for (const leg of legs) {
    // Around the circle the short way.
    const d = wrap01(b.offsets[leg] - a.offsets[leg] + 0.5) - 0.5;
    offsets[leg] = wrap01(a.offsets[leg] + d * t);
  }
  return { offsets, duty: lerp(a.duty, b.duty, t), stride: lerp(a.stride, b.stride, t), lift: lerp(a.lift, b.lift, t) };
}

function mixPose(a: AnimalPose, b: AnimalPose, t: number): AnimalPose {
  const joints = {} as Record<AnimalJoint, Angles>;
  for (const j of animalJoints) joints[j] = [0, 1, 2].map((k) => lerp(a.joints[j][k], b.joints[j][k], t)) as Angles;
  return {
    body: { height: lerp(a.body.height, b.body.height, t), pitch: lerp(a.body.pitch, b.body.pitch, t), roll: lerp(a.body.roll, b.body.roll, t) },
    joints,
    targets: t < 0.5 ? a.targets : b.targets,
  };
}

/** Reaches a leg to a target in the body's frame: hocks bend forward, front knees backward. */
function reach(rig: AnimalRig, leg: Leg, target: V3) {
  const pivot = rig.pivots[`${leg}Upper`];
  if (leg.startsWith('back')) {
    const s = solveArm(pivot, target, new V3(0, -0.3, 1), rig.upper, rig.lower);
    return { upper: s.upperArm, lower: s.forearm };
  }
  // A front knee is a hock mirrored front to back.
  const m = (v: V3) => new V3(v.x, v.y, -v.z);
  const s = solveArm(m(pivot), m(target), new V3(0, -0.3, 1), rig.upper, rig.lower);
  return { upper: [-s.upperArm[0], -s.upperArm[1], s.upperArm[2]] as Angles, lower: [-s.forearm[0], 0, 0] as Angles };
}

export class AnimalAnimator {
  private phase: number;
  private time: number;
  private random: number;
  private lastYaw: number | undefined;
  private turn = 0;
  private tailTurn = 0;
  private listen = 0;

  /** Each ear swivels on its own clock. A soft ear instead trails the head bob. */
  ear(side: number, floppy: boolean) {
    const phase = this.time * (side < 0 ? 1.73 : 2.09) + side;
    const flick = Math.max(0, Math.sin(phase)) ** 18 * Math.sin(phase * 7);
    const beat = Math.sin(this.phase * 4 * Math.PI - 0.7 + side * 0.12);
    const bounce = floppy ? 14 * this.toTrot * beat : 0;
    return (flick * (floppy ? 12 : 19) + bounce - this.listen * (floppy ? 4 : 15)) * (1 - this.downBlend);
  }
  /** Eased carriage: neck and head pitch, tail lift, crouch (share of standing height). */
  private carriage = { neck: 0, head: 0, tail: 0, crouch: 1, look: 0, pitch: 0 };
  private grazing = { down: true, next: 0, look: 0 };
  private downBlend = 0;
  /** Eased gait blends: walk to trot, and trot to the fast gait. */
  private toTrot = 0;
  private toFast = 0;
  private sitBlend = 0;
  private pounceBlend = 0;
  private buckBlend = 0;
  private buckTime = 0;

  constructor(
    private readonly rig: AnimalRig,
    seed = 0,
    private readonly style: AnimalStyle = 'dog',
  ) {
    this.phase = wrap01(seed * 0.618);
    this.time = seed * 3.7;
    this.random = (Math.imul(seed + 7, 2654435761) >>> 0) || 1;
    this.grazing.next = this.time + 2 + this.rand() * 3;
  }

  private rand() {
    this.random = (Math.imul(this.random, 1664525) + 1013904223) >>> 0;
    return this.random / 4294967296;
  }

  /** The gait phase it's stepping at, 0–1. */
  get gaitPhase() {
    return this.phase;
  }

  /** Standing with straight legs, as modeled. */
  rest(): AnimalPose {
    return restPose(this.rig);
  }

  update(dt: number, m: AnimalMotion, pose = restPose(this.rig)): AnimalPose {
    this.time += dt;
    const rig = this.rig;
    if (m.yaw !== undefined) {
      if (this.lastYaw !== undefined && dt > 0) this.turn += (wrapAngle(m.yaw - this.lastYaw) / dt - this.turn) * (1 - Math.exp(-dt * 6));
      this.lastYaw = m.yaw;
    }
    const ease = (rate: number) => 1 - Math.exp(-dt * rate);
    this.listen += ((m.alert || m.flee ? 1 : 0) - this.listen) * ease(10);
    this.downBlend = m.down ? Math.min(1, this.downBlend + dt / 0.15) : Math.max(0, this.downBlend - dt / 0.5);
    this.sitBlend = clamp(this.sitBlend + (m.sit && m.speed < 0.2 ? dt : -dt) / 0.4, 0, 1);
    this.pounceBlend = clamp(this.pounceBlend + (m.pounce ? dt : -dt) / 0.12, 0, 1);
    this.buckBlend = clamp(this.buckBlend + (m.buck ? dt : -dt) / 0.2, 0, 1);
    this.buckTime = this.buckBlend > 0 ? this.buckTime + dt : 0;
    // Up at the front, then up behind, about once a second each.
    const buck = Math.sin(this.buckTime * 6.5) * smooth(this.buckBlend);

    // The gait for this speed, blended with its neighbors.
    const speed = Math.max(0, m.speed);
    const vRef = Math.sqrt(9.8 * rig.hip);
    const fast = m.flee && this.style === 'deer' ? bound : gallop;
    // Changing gait takes a moment, so a quick start doesn't shuffle the feet.
    this.toTrot += (smooth(clamp((speed / vRef - 0.45) / 0.2, 0, 1)) - this.toTrot) * ease(6);
    this.toFast += (smooth(clamp((speed / vRef - 1.6) / 0.5, 0, 1)) - this.toFast) * ease(6);
    const { toTrot, toFast } = this;
    const gait = mixGait(mixGait(walk, trot, toTrot), fast, toFast);
    const stride = gait.stride * rig.hip;
    this.phase = wrap01(this.phase + (speed / stride) * dt);
    // Eased onto the phase its owner keeps, the short way round.
    if (m.gait !== undefined) {
      let off = m.gait - this.phase;
      off -= Math.round(off);
      this.phase = wrap01(this.phase + off * ease(6));
    }
    const moving = smooth(clamp(speed / (0.25 * vRef), 0, 1));

    // Carriage by species and state, eased so changes never snap.
    const walkNod = (1 - toTrot) * moving;
    let neck = 0,
      head = 0,
      tail = 0,
      crouch = 1,
      dip = 0;
    if (this.style === 'horse') {
      // A horse holds its head high with its nose down, grazes like a deer, and stretches out galloping.
      if (m.graze && speed < 1) {
        if (this.time >= this.grazing.next) {
          this.grazing.down = !this.grazing.down;
          this.grazing.look = this.grazing.down ? 0 : (this.rand() * 2 - 1) * 25;
          this.grazing.next = this.time + (this.grazing.down ? 5 + this.rand() * 6 : 1.5 + this.rand() * 2);
        }
        if (this.grazing.down) [neck, head, dip, crouch] = [rig.grazeNeck, rig.grazeHead, rig.dip, rig.crouch];
        else [neck, head] = [2, -42];
      } else if (m.alert) [neck, head] = [12, -28];
      else [neck, head] = [-24 * toFast, -46 + 28 * toFast];
      if (buck !== 0) [neck, head] = [neck - 22 * buck, head - 8 * Math.abs(buck)];
      tail = m.flee || toFast > 0.5 ? -28 : 0;
    } else if (this.style === 'deer') {
      // Grazing deer drift along slowly, heads down.
      if (m.graze && speed < 1) {
        if (this.time >= this.grazing.next) {
          this.grazing.down = !this.grazing.down;
          this.grazing.look = this.grazing.down ? 0 : (this.rand() * 2 - 1) * 30;
          this.grazing.next = this.time + (this.grazing.down ? 3.5 + this.rand() * 3 : 1.2 + this.rand() * 1.5);
        }
        // Head down to the grass, the chest dipping a little.
        if (this.grazing.down) [neck, head, dip, crouch] = [rig.grazeNeck, rig.grazeHead, rig.dip, rig.crouch];
        else [neck, head] = [8, 4];
      } else if (m.alert) [neck, head] = [14, 10];
      tail = m.flee ? -75 : 0;
    } else if (this.style === 'coyote') {
      [neck, head] = [-12 - 6 * toFast, 6];
      tail = toFast * -15;
    } else if (this.style === 'lion') {
      if (m.stalk) [neck, head, crouch] = [-14, 12, 0.72];
      tail = -10 * toFast;
    } else {
      if (m.sniff && speed < 0.4) [neck, head, dip, crouch] = [rig.grazeNeck, rig.grazeHead, rig.dip, rig.crouch];
      tail = -15;
    }
    if (this.pounceBlend > 0) [neck, head] = [lerp(neck, 25, this.pounceBlend), lerp(head, -10, this.pounceBlend)];
    const c = this.carriage;
    const k = ease(6);
    c.neck += (neck - c.neck) * k;
    c.head += (head - c.head) * k;
    c.tail += (tail - c.tail) * k;
    c.crouch += (crouch - c.crouch) * k;
    c.pitch += (dip - c.pitch) * k;
    c.look += (((this.style === 'deer' || this.style === 'horse') && m.graze ? this.grazing.look : 0) - c.look) * ease(3);

    // The body: standing height (lower in a crouch), bobbing twice a stride at a walk or trot
    // and rocking through a gallop or bound.
    const p2 = this.phase * Math.PI * 2;
    const rock = toFast * moving;
    let height = rig.hip * rig.stand * c.crouch - (1 - rock) * moving * 0.015 * rig.hip * (1 - Math.cos(2 * p2)) + rock * 0.06 * rig.hip * Math.sin(p2);
    let pitch = c.pitch + rock * (fast === bound ? 10 : 6) * Math.sin(p2 + Math.PI / 2);
    const lead = clamp(((this.turn * 180) / Math.PI) * 0.15, -25, 25);

    // Foot targets in the root's frame.
    const targets = pose.targets ??= {} as Record<Leg, V3>;
    for (const leg of legs) {
      const hipAt = rig.pivots[`${leg}Upper`];
      const u = wrap01(this.phase - gait.offsets[leg]);
      const travel = gait.duty * stride;
      let z: number, y: number;
      if (u < gait.duty) {
        z = hipAt.z + travel * (u / gait.duty - 0.5);
        y = 0;
      } else {
        // A Hermite curve whose ends move halfway to the ground's speed under the body, so the
        // foot leaves and lands without dragging, yet swings through smoothly.
        const s = (u - gait.duty) / (1 - gait.duty);
        const k = (0.5 * (1 - gait.duty)) / gait.duty;
        const h = 3 * s * s - 2 * s * s * s - k * (2 * s * s * s - 3 * s * s + s);
        z = hipAt.z + travel * (0.5 - h);
        y = gait.lift * rig.hip * Math.sin(Math.PI * s);
      }
      const target = targets[leg] ??= new V3();
      target.x = hipAt.x;
      target.y = y * moving;
      target.z = lerp(hipAt.z, z, moving);
    }
    // Sitting: the front feet stay under the shoulders and the hind feet tuck forward, with
    // the chest raised.
    if (this.sitBlend > 0) {
      const t = smooth(this.sitBlend);
      pitch = lerp(pitch, 28, t);
      for (const leg of legs) {
        const hipAt = rig.pivots[`${leg}Upper`];
        const target = targets[leg];
        target.y = lerp(target.y, 0, t);
        target.z = lerp(target.z, hipAt.z - (leg.startsWith('front') ? 0.04 : 0.25 * rig.hip), t);
      }
      const front = eulerQuat([pitch, 0, 0]).rotate(rig.pivots.frontLeftUpper).y;
      height = lerp(height, (rig.upper + rig.lower) * 0.95 - front, t);
    }

    // Bucking: the forelegs paw the air as it rears, the hind legs kick out behind.
    if (this.buckBlend > 0) {
      pitch += 22 * buck;
      height += 0.12 * rig.hip * Math.abs(buck);
      for (const leg of legs) {
        const front = leg.startsWith('front');
        const up = Math.max(0, front ? buck : -buck);
        targets[leg].y += up * (front ? 0.5 : 0.4) * rig.hip;
        targets[leg].z += up * (front ? -0.12 : 0.3) * rig.hip;
      }
    }

    if (m.ground) for (const leg of legs) {
      const p = targets[leg];
      const rise = clamp(m.ground(p.x, p.z), -0.17 * rig.hip, 0.17 * rig.hip);
      p.y += rise * (1 - this.pounceBlend);
    }
    pose.body.height = height;
    pose.body.pitch = pitch;
    pose.body.roll = 0;
    // Lower the body if any foot would be out of reach, keeping every leg a little bent: near
    // full stretch a tiny move of the foot would swing the knee a long way.
    const legLength = (rig.upper + rig.lower) * 0.94;
    const rotation = eulerQuat([pitch, 0, 0]);
    for (const leg of legs) {
      const hipAt = rotation.rotate(rig.pivots[`${leg}Upper`]);
      const dx = targets[leg].x - hipAt.x, dz = targets[leg].z - hipAt.z;
      const room = Math.sqrt(Math.max(0, legLength * legLength - dx * dx - dz * dz)) + targets[leg].y;
      pose.body.height = Math.min(pose.body.height, room - hipAt.y);
    }
    const body = { origin: new V3(0, pose.body.height, 0), rotation };
    for (const leg of legs) {
      // A pounce stretches the front legs ahead and the hind legs behind, in the body's frame.
      let local = rotation.unrotate(targets[leg].sub(body.origin));
      if (this.pounceBlend > 0) {
        const hipAt = rig.pivots[`${leg}Upper`];
        const reachOut = leg.startsWith('front') ? new V3(0, -0.2, -0.97) : new V3(0, -0.35, 0.9);
        const stretched = hipAt.add(reachOut.normalize().scale(legLength * 0.98));
        local = local.scale(1 - this.pounceBlend).add(stretched.scale(this.pounceBlend));
        targets[leg] = body.origin.add(rotation.rotate(local));
      }
      const s = reach(rig, leg, local);
      pose.joints[`${leg}Upper`] = s.upper;
      pose.joints[`${leg}Lower`] = s.lower;
    }
    // Neck, head and tail: the walk's nod, the head leading turns, the tail's wag or swish.
    pose.joints.neck = [c.neck + 3 * walkNod * Math.sin(2 * p2), lead * 0.4, 0];
    pose.joints.head = [c.head - 2 * walkNod * Math.sin(2 * p2), lead * 0.6 + c.look, 0];
    if (this.style === 'horse' && rock > 0) {
      // Reach through suspension, then lift the neck as the forelegs load.
      // The poll follows a little later and stabilizes the muzzle.
      pose.joints.neck[0] -= 5 * rock * Math.sin(p2 + 1.0);
      pose.joints.head[0] += 2.8 * rock * Math.sin(p2 + 0.55);
    } else if (this.style === 'dog' && this.sitBlend > 0) {
      // A brief listening tilt to either side, separated by a level hold.
      const listen = Math.sin(1.54 * this.time);
      const tilt = smooth(this.sitBlend) * smooth(clamp((Math.abs(listen) - 0.5) * 2, 0, 1));
      pose.joints.head[2] = 12 * tilt * listen;
      pose.joints.head[1] += 7 * tilt * listen;
    }
    const swish =
      this.style === 'lion' ? 18 * Math.sin(this.time * (m.stalk ? 3 : 1.2)) : this.style === 'deer' ? 0 : this.style === 'horse' ? 14 * Math.sin(this.time * 1.7) * Math.max(0, Math.sin(this.time * 0.43)) : 6 * Math.sin(this.time * 2);
    // Filter the already wrapped head lead a second time for the trailing tail.
    // A horse's long dock swings out to the side, a deer's short flag barely turns.
    const weight = this.style === 'horse' ? 0.95 : this.style === 'deer' ? 0.2 : this.style === 'lion' ? 1.1 : 0.72;
    this.tailTurn += (-lead * weight - this.tailTurn) * ease(this.style === 'horse' ? 5 : 9);
    const wag = m.wag && !m.down ? (27 + 8 * Math.sin(this.time * 2.6)) * Math.sin(this.time * 12) : swish;
    pose.joints.tail = [c.tail + 8 * rock * Math.sin(p2), wag + this.tailTurn, this.style === 'horse' ? this.tailTurn * 0.54 : 0];

    if (this.downBlend <= 0) return pose;
    // Knocked over: on its side, legs loose, head on the ground.
    const lying = restPose(rig);
    lying.body = { height: rig.width * 0.5 + 0.03, pitch: 0, roll: 88 };
    for (const leg of legs) {
      const front = leg.startsWith('front');
      lying.joints[`${leg}Upper`] = [front ? 12 : -12, 0, 0];
      lying.joints[`${leg}Lower`] = [front ? -25 : 30, 0, 0];
    }
    lying.joints.neck = [-15, 0, 0];
    lying.joints.head = [-10, 0, 0];
    return mixPose(pose, lying, smooth(this.downBlend));
  }
}

/**
 * A leash from the hand to the collar as a polyline: straight when taut, sagging in a
 * parabola that keeps its length when slack, never below `ground` + 3 cm.
 */
export function leashPoints(hand: V3, collar: V3, length: number, ground: number, segments = 8, out: V3[] = []): V3[] {
  const d = Math.hypot(collar.x - hand.x, collar.y - hand.y, collar.z - hand.z);
  const sag = d < length ? Math.sqrt((3 * d * (length - d)) / 8) : 0;
  out.length = segments + 1;
  out[0] = hand;
  out[segments] = collar;
  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    const p = out[i] ??= new V3();
    p.x = lerp(hand.x, collar.x, t);
    p.y = Math.max(ground + 0.03, lerp(hand.y, collar.y, t) - 4 * sag * t * (1 - t));
    p.z = lerp(hand.z, collar.z, t);
  }
  return out;
}

/** The world quaternion for a root at `yaw` (positive turns left). */
export const yawQuat = (yaw: number) => Quat.axisAngle(new V3(0, 1, 0), yaw);
