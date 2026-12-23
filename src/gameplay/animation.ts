// Procedural body animation for the player and pedestrians: walk and run cycles with knees
// and elbows, a loose idle, jumps, landings, falls, swimming, tuck-and-roll and ragdoll
// tumbles, getting back up, and weapons held in both hands by inverse kinematics. Angles are
// Euler degrees [x, y, z] in each joint's parent frame. For limbs hanging down, +x swings
// them forward, which flexes a hip or shoulder. A knee bends with negative x and an elbow
// with positive x. For arms, z raises them sideways (negative for the left arm). Changes of
// state crossfade so no joint snaps.

import type { BikeModel } from '../world/models/bikes';
import { ridingLegs, placeLegs, type RidingLegs } from './bike-rider';
import { Quat, V3 } from '../physics/math';
import { heroLook, personModel } from '../world/models/people';
import { weaponGrips } from '../world/models/weapons';
import { bodyRig, eulerQuat, jointFrames, joints, nearestAngles, solveArm, type Angles, type BodyRig, type Joint, type Skeleton } from './ik';
import { ridingAim, weaponStats, type WeaponId } from './weapons';
import clipData from './clips.json' with { type: 'json' };
import { helpCurve } from './help-up';

export { eulerQuat, joints, skeleton, type Angles, type Bone, type Joint, type Skeleton } from './ik';

export interface Pose {
  /** Vertical offset of the hips in meters. */
  bob: number;
  /** How far forward the rider sits on the saddle to reach low bars, in meters. */
  seatForward?: number;
  legs?: RidingLegs;
  joints: Record<Joint, Angles>;
  /** What the right hand holds: its place and turn in the right forearm's frame (elbow at the origin). */
  prop?: { position: V3; rotation: Quat };
  /** Where the right hand holds a leash, in the body frame. */
  leash?: V3;
}

export interface Hold {
  weapon: WeaponId;
  /** Aim pitch in radians, up positive. */
  pitch: number;
  /** The bat swing's progress (0–1), or -1 when not swinging. */
  swing: number;
  /** 0–1, just after a shot. */
  recoil: number;
  /** Reloading: progress 0–1 (the gun dips and the left hand goes to the magazine). */
  reload?: number;
  /** Aiming down the sights: the gun comes up to the eye. */
  aim?: boolean;
  /** Riding: how far the aim is turned from the way the mount heads, rad, positive left. */
  turn?: number;
}

export interface Motion {
  /**
   * The walk cycle's phase (0–1) as whoever simulates this body keeps it (`cycleRate`): the
   * steps are eased onto it, so every device draws them alike (docs/object-model-design.md).
   */
  cycle?: number;
  /** Speed along the facing direction in m/s (negative walks backward). */
  forward: number;
  /** Sideways speed, positive to the right. */
  side: number;
  airborne: boolean;
  vy: number;
  swimming: boolean;
  /** Diving below the surface, rather than swimming on it. */
  underwater?: boolean;
  height: number;
  /** Heading in radians (positive turns left), so the animator can tell when you turn. */
  yaw?: number;
  tumble?: { mode: 'tuck' | 'flop'; energy: number; seed: number };
  /** A rag doll's pose (see specs/34-ragdolls.md), drawn as it is; getting up blends from the last one. */
  ragdoll?: Pose;
  /** 0–1 progress of standing back up after a tumble. */
  getUp?: number;
  /** A weapon in hand. */
  hold?: Hold;
  /** A punch with nothing in hand: which fist, and its progress (0–1). */
  punch?: Punch;
  /** Wolfclaw's claws: a lunging swipe or a jab, which hand, and its progress (0–1). */
  slash?: Slash;
  /** Walking a dog: where its collar is, in the body frame; the right hand holds the leash. */
  leash?: V3;
  /** Something to watch, in the body frame: the head (and a little the shoulders) turn to it. */
  lookAt?: V3;
  /**
   * An arm and body gesture: a wave, hands up or cowering at gunpoint, talking, binoculars to the
   * eyes, or round a festive tree a cup in hand or a songbook open in both.
   */
  gesture?: Gesture;
  /** Sitting on a bench: the hips go where the renderer puts them. */
  sitting?: boolean;
  /** Monsters move their own way. */
  monster?: 'zombie' | 'runner' | 'brute';
  /** A monster raising its fists to smash: 0 (down) to 1 (as it slams them); and slamming, 1 fading to 0. */
  windup?: number;
  slam?: number;
  /** Reeling from a hit, 1 as it lands fading to 0. */
  flinch?: number;
  /** Pedal rate in radians per second and, for a bike's driver, the frame and crank angle. */
  riding?: { posture: Posture; pedal: number; bike?: BikeModel; phase?: number };
  /** The right arm reaching out straight this way, in the body frame: up a web line, or shooting one. */
  reach?: V3;
  /** Flying in Steelsuit's armor: hovering (arms out, palms down) or boosting (flat out, arms back). */
  fly?: 'hover' | 'boost';
  /** Eyeblast firing his eye beam: two fingers to the side of his visor. */
  visor?: boolean;
  /** Brooding Benevolent Billionaire gliding: arms spread wide holding his cape's wings, legs trailing together. */
  glide?: boolean;
  /** Hanging under a canopy (specs/54-steerable-canopy.md): how far each toggle is pulled, 0 (hands up) to 1 (down at the hip). */
  canopy?: { left: number; right: number };
  /** Tucked on a zip line, 0–1, while hanging (`canopy`): knees drawn up to the chest (specs/55-muir-woods.md#riding). */
  tuck?: number;
  /** Mr. Hangreen crouching to leap, 0 (standing) to 1 (deep). */
  crouch?: number;
  /** Walking up something steep, 0–1: bent into the hill, a hand on each thigh (specs/60-dipsea.md#fast-feet). */
  climb?: number;
  /** On skis or skates (specs/48-seasons.md#skiing): posed on them, not striding. */
  stance?: GearStance;
  /** Helping a friend up: 0–1 through bending down, taking their hands and pulling them up. */
  help?: number;
  /** Being pulled up by a friend: the way to their hands, in the body frame; the right arm reaches there as you rise. */
  helped?: V3;
}

export type Gesture = 'wave' | 'handsUp' | 'cower' | 'talk' | 'binoculars' | 'point' | 'cheer' | 'sip' | 'sing';

/**
 * The festive crowd's gestures (specs/48-seasons.md#people-around-them): a cup lifted to the
 * mouth for `sip` s every `every` s, and the carolers swaying `sway` degrees either way once a
 * `beat` s (two beats of the carols' 120 a minute).
 */
export const crowdGestures = { every: 7, sip: 1.4, sway: 3.5, beat: 1 };

export interface Punch {
  hand: 'left' | 'right';
  /** 0 at the throw, 1 back on guard. */
  t: number;
}

export interface Slash {
  move: 'swipe' | 'jab';
  hand: 'left' | 'right';
  t: number;
}

/** How far a reload at progress `r` (0–1) has dipped the gun: 0 at the ends, 1 halfway. */
export function reloadDip(r: number | undefined) {
  return r === undefined || r <= 0 || r >= 1 ? 0 : Math.sin(Math.PI * r);
}

/** How far a reload at progress `r` has taken the left hand to the magazine (0 on its grip, 1 there). */
export function reloadReach(r: number | undefined) {
  if (r === undefined || r <= 0.15 || r >= 0.85) return 0;
  return Math.sin((Math.PI * (r - 0.15)) / 0.7);
}

/** How long a claw swipe or jab takes, in seconds (one slash's time). */
export const slashTime = 0.3;

/** How long a punch takes to land and come back to guard, in seconds. */
export const punchTime = 0.35;

/** How far a punch is out (0 on guard, 1 at full reach) at progress `t`: a fast jab, a slower return. */
export function punchReach(t: number) {
  if (t <= 0 || t >= 1) return 0;
  return t < 0.3 ? smooth(t / 0.3) : 1 - smooth((t - 0.3) / 0.7);
}

/**
 * Standing on skis or skates: which, the turn (−1 left … 1 right), braking (snowplow or hockey
 * stop), pushing off (0–1), climbing on skis and how, and the speed over the snow (m/s).
 */
export interface GearStance {
  gear: 'skis' | 'skates';
  turn: number;
  brake: boolean;
  push: number;
  climb?: 'scoot' | 'herringbone' | 'sidestep' | null;
  speed: number;
}

export type Posture = 'bicycle' | 'scooter' | 'dirt' | 'sport' | 'cruiser' | 'launch' | 'harness' | 'astride';

/** Seated poses: torso lean, hip and knee angles, and arms reaching for the bars. */
const postures: Record<Posture, { torso: number; head: number; thigh: number; shin: number; arm: number; elbow: number; spread?: number }> = {
  bicycle: { torso: -20, head: 12, thigh: 70, shin: -70, arm: 55, elbow: 20 },
  scooter: { torso: -5, head: 4, thigh: 80, shin: -85, arm: 50, elbow: 25 },
  dirt: { torso: -15, head: 10, thigh: 65, shin: -95, arm: 60, elbow: 40 },
  sport: { torso: -40, head: 28, thigh: 75, shin: -120, arm: 70, elbow: 30 },
  cruiser: { torso: 5, head: -4, thigh: 75, shin: -20, arm: 45, elbow: 10 },
  // Under a hang glider (specs/43-flight-challenges.md): standing up holding the control frame's
  // uprights at your shoulders, running as you go; and lying face down in the harness, the
  // body turned flat by the actor, hands forward on the base bar and the head up to look ahead.
  launch: { torso: -8, head: 6, thigh: 0, shin: 0, arm: 45, elbow: 95 },
  harness: { torso: 0, head: 70, thigh: 0, shin: -8, arm: 150, elbow: 25 },
  // On horseback (specs/44-horses.md#riding): legs round its barrel, hands low on the reins.
  astride: { torso: -6, head: 4, thigh: 62, shin: -72, arm: 30, elbow: 60, spread: 26 },
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Brooding Benevolent Billionaire gliding: arms out straight to the sides, holding the cape wide; legs together, trailing. */
function glidePose(): Pose {
  const j = blank();
  j.leftUpperArm = [-6, 0, -82];
  j.rightUpperArm = [-6, 0, 82];
  j.leftForearm = [6, 0, 0];
  j.rightForearm = [6, 0, 0];
  j.leftThigh = [-4, 0, -3];
  j.rightThigh = [-4, 0, 3];
  j.leftShin = [-8, 0, 0];
  j.rightShin = [-8, 0, 0];
  // Head up to see ahead, leaning into the glide.
  j.head = [28, 0, 0];
  return { bob: 0, joints: j };
}

/** Steelsuit's flying poses: hovering with arms down and out, palms to the ground; boosting with arms swept back along his sides and legs together. */
function flyPose(mode: 'hover' | 'boost'): Pose {
  const j = blank();
  if (mode === 'hover') {
    j.leftThigh = [4, 0, -4];
    j.rightThigh = [-2, 0, 4];
    j.leftShin = [-10, 0, 0];
    j.rightShin = [-6, 0, 0];
    j.leftUpperArm = [-8, 0, -26];
    j.rightUpperArm = [-8, 0, 26];
    j.leftForearm = [18, 0, 0];
    j.rightForearm = [18, 0, 0];
  } else {
    j.leftThigh = [-2, 0, -2];
    j.rightThigh = [-2, 0, 2];
    j.leftShin = [-4, 0, 0];
    j.rightShin = [-4, 0, 0];
    // Along his sides toward his feet, just off his back.
    j.leftUpperArm = [-6, 0, -12];
    j.rightUpperArm = [-6, 0, 12];
    // Head up to see where he's going.
    j.head = [35, 0, 0];
  }
  return { bob: 0, joints: j };
}
const blank = (): Record<Joint, Angles> =>
  Object.fromEntries(joints.map((j) => [j, [0, 0, 0] as Angles])) as Record<Joint, Angles>;

export function mixPose(a: Pose, b: Pose, t: number): Pose {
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

/** Visual reaction only. Keep the pelvis at the grip while the limbs trail the lift. */
export function captivePose(since: number, carried: boolean): Pose {
  const pose = flopPose(since, carried ? 0.42 : 0.84, 0.91);
  if (carried) {
    const reach = 136 + 9 * Math.sin(since * 5);
    pose.joints.leftUpperArm = [12, 0, -reach];
    pose.joints.rightUpperArm = [8, 0, reach];
  }
  return pose;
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

const smooth = (t: number) => t * t * (3 - 2 * t);

// ---------------------------------------------------------------------------------------
// Recorded clips (see scripts/bake-clips.mjs): frames of [hip height change in hip heights,
// then each joint's Euler degrees in joint order].

type Clip = { duration: number; loop: boolean; frames: number[][]; phase?: number };
export type ClipName = keyof typeof clipData.clips;
const clips = clipData.clips as Record<ClipName, Clip>;
const fps = clipData.fps;

/** How long one pass of a clip takes, in seconds. */
export const clipLength = (name: ClipName) => (clips[name].frames.length - 1) / fps;

/** A clip's pose `time` seconds in (looping clips wrap, others hold their ends). */
export function clipPose(name: ClipName, time: number, hipHeight = 0): Pose {
  const c = clips[name];
  const last = c.frames.length - 1;
  let f = time * fps;
  f = c.loop ? ((f % last) + last) % last : clamp(f, 0, last);
  const i = Math.min(last - 1, Math.floor(f)),
    k = f - i;
  const a = c.frames[i],
    b = c.frames[i + 1];
  const j = blank();
  joints.forEach((joint, n) => {
    const o = 1 + n * 3;
    j[joint] = [a[o] + (b[o] - a[o]) * k, a[o + 1] + (b[o + 1] - a[o + 1]) * k, a[o + 2] + (b[o + 2] - a[o + 2]) * k];
  });
  return { bob: (a[0] + (b[0] - a[0]) * k) * hipHeight, joints: j };
}

/** A locomotion cycle's pose at `phase` (0–1), where 0 is the left foot reaching forward. */
function cyclePose(name: ClipName, phase: number) {
  const p = phase + (clips[name].phase ?? 0);
  return clipPose(name, (p - Math.floor(p)) * clipLength(name));
}

/** Where the landing clip touches down: a little before its deepest squat. */
const touchdown = (() => {
  const frames = clips.jumpLand.frames;
  let low = 0;
  frames.forEach((f, i) => {
    if (f[0] < frames[low][0]) low = i;
  });
  return Math.max(0, low / fps - 0.12);
})();
const landingTime = 0.55;

/** Gaits by speed (m/s for someone 1.75 m tall): which clip plays at its own pace. */
const gaits: { clip: ClipName; speed: number }[] = [
  { clip: 'walk', speed: 1.3 },
  { clip: 'jog', speed: 4.2 },
  { clip: 'sprint', speed: 7.5 },
];
const zombieGait: { clip: ClipName; speed: number }[] = [{ clip: 'zombieWalk', speed: 1 }];

/** The two gait clips around `speed` for a body `height` tall, and how far between them. */
function gaitBands(speed: number, height: number, zombie: boolean) {
  const scale = height / 1.75;
  const bands = (zombie ? zombieGait : gaits).map((g) => ({ clip: g.clip, speed: g.speed * scale }));
  let i = 0;
  while (i < bands.length - 1 && speed > bands[i + 1].speed) i++;
  const lo = bands[i],
    hi = bands[Math.min(i + 1, bands.length - 1)];
  const w = hi === lo ? 0 : clamp((speed - lo.speed) / (hi.speed - lo.speed), 0, 1);
  return { lo, hi, w, slowest: bands[0].speed };
}

/**
 * How fast a body `height` tall turns its walk or run cycle at `speed`, cycles a second, as the
 * animator steps it: each clip at a pace for its speed, sharing one phase so they blend in step.
 * Whoever simulates a person keeps their cycle with it, for every device to draw
 * (docs/object-model-design.md).
 */
export function cycleRate(speed: number, height = 1.75, zombie = false, backward = false) {
  const { lo, hi, w } = gaitBands(speed, height, zombie);
  const pace = (b: { clip: ClipName; speed: number }) => clamp(speed / b.speed, 0.6, 1.5) / clipLength(b.clip);
  return (backward ? -1 : 1) * (pace(lo) * (1 - w) + pace(hi) * w);
}
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Blends joints (not the hips' height), carrying the target's prop. */
function blendPose(from: Pose, to: Pose, t: number): Pose {
  const out = mixPose(from, to, t);
  out.bob = to.bob;
  out.seatForward = to.seatForward;
  out.legs = to.legs;
  if (to.prop && from.prop) {
    const a = from.prop.rotation,
      b = to.prop.rotation;
    const sign = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w < 0 ? -1 : 1;
    out.prop = {
      position: from.prop.position.scale(1 - t).add(to.prop.position.scale(t)),
      rotation: new Quat(a.x * (1 - t) + b.x * t * sign, a.y * (1 - t) + b.y * t * sign, a.z * (1 - t) + b.z * t * sign, a.w * (1 - t) + b.w * t * sign).normalize(),
    };
  } else out.prop = to.prop;
  out.leash = to.leash;
  return out;
}

/** A rotation whose -z points along `dir`, keeping its +y as near `up` as it can. */
function pointing(dir: V3, up = new V3(0, 1, 0)) {
  const back = dir.normalize().scale(-1);
  let x = up.cross(back);
  if (x.length() < 1e-4) x = new V3(1, 0, 0).reject(back);
  x = x.normalize();
  return Quat.fromBasis(x, back.cross(x), back);
}

/** The bat swing's keys in the chest's frame, from between the shoulders: right hand, bat direction, and the turn shared by hips and chest. */
const batKeys: { t: number; hand: [number, number, number]; dir: [number, number, number]; yaw: number }[] = [
  { t: 0, hand: [0.13, -0.1, -0.1], dir: [0.3, 0.62, 0.72], yaw: 0 },
  { t: 0.22, hand: [0.2, -0.06, 0.0], dir: [0.85, 0.35, 0.4], yaw: -35 },
  { t: 0.45, hand: [0.05, -0.2, -0.36], dir: [0.1, 0, -1], yaw: 0 },
  { t: 0.65, hand: [-0.12, -0.18, -0.3], dir: [-0.95, 0.05, -0.1], yaw: 35 },
  { t: 1, hand: [-0.15, 0, -0.12], dir: [-0.4, 0.7, 0.55], yaw: 50 },
];

/** Elbow directions for each hold, in the chest's frame. */
const poles: Record<'pistol' | 'long' | 'bat', { left: V3; right: V3 }> = {
  pistol: { left: new V3(-0.5, -1, 0.15), right: new V3(0.5, -1, 0.15) },
  long: { left: new V3(-0.15, -1, 0), right: new V3(1, -0.35, 0.3) },
  bat: { left: new V3(-0.4, -1, 0.2), right: new V3(0.5, -1, 0.2) },
};

let heroRig: BodyRig | null = null;
const defaultRig = () => (heroRig ??= bodyRig(personModel({ ...heroLook, height: 1.75 })));

/** How long to crossfade from one state to another, in seconds. */
function fadeTime(from: string, to: string) {
  if (from.startsWith('sit') || to.startsWith('sit')) return 0.5;
  if (from.startsWith('air') && to.startsWith('stand')) return 0.15;
  if (to.startsWith('air')) return 0.22;
  if (to.startsWith('tumble')) return 0.1;
  if (to.endsWith('-swing')) return 0.06;
  if (from.split('|')[1] !== to.split('|')[1]) return 0.25;
  return 0.15;
}

export class Animator {
  browLeft = 0;
  browRight = 0;
  private phase: number;
  private time: number;
  private wasAirborne = false;
  private impact = 0;
  /** Seconds into the landing, or -1 when not landing. */
  private landing = -1;
  /** Locomotion cycle phase, 0–1. */
  private cycle = 0;
  private swimTime = 0;
  private lastTumble: { mode: 'tuck' | 'flop'; seed: number } = { mode: 'tuck', seed: 0 };
  /** The last rag doll pose, to get up from. */
  private lastDoll: Pose | null = null;
  private readonly rig: BodyRig;
  private last: Pose | null = null;
  private state = '';
  private fade: { from: Pose; t: number; duration: number } | null = null;
  private lastYaw: number | undefined;
  private turn = 0;
  private shoulderSpeed?: number;
  private hipSpeed = 0;
  private random: number;
  /** How far bent into a hill, eased. */
  private bent = 0;
  private glance = { yaw: 0, pitch: 0, targetYaw: 0, targetPitch: 0, next: 0 };
  /** Where the head is turned to watch something, eased, and how much (0–1). */
  private watch = { yaw: 0, pitch: 0, weight: 0 };

  /** `rig` sizes the arms for holding things; `seed` keeps people out of step with each other. */
  constructor(rig?: BodyRig, private readonly seed = 0) {
    this.rig = rig ?? defaultRig();
    this.time = seed * 7.31;
    this.phase = seed * 1.7;
    this.cycle = (seed * 0.37) % 1;
    this.random = (Math.imul(seed + 1, 2654435761) >>> 0) || 1;
    this.glance.next = this.time + 1 + this.rand() * 2;
  }

  private rand() {
    this.random = (Math.imul(this.random, 1664525) + 1013904223) >>> 0;
    return this.random / 4294967296;
  }

  update(dt: number, m: Motion): Pose {
    this.time += dt;
    const g = m.gesture;
    if (g || this.browLeft || this.browRight || m.airborne) {
      const lift = g === 'handsUp' || g === 'cheer' ? 1 : g === 'cower' ? -0.65 :
        m.airborne && m.vy < -4 ? 0.78 : g === 'wave' ? 0.52 : 0;
      const phrase = g === 'talk' ? 0.5 + 0.5 * Math.sin(this.time * 5.1) : 0;
      const ease = 1 - Math.exp(-dt * 12);
      this.browLeft += (lift + phrase * 0.82 - this.browLeft) * ease;
      this.browRight += (lift + phrase * 0.27 - this.browRight) * ease;
      if (Math.abs(this.browLeft) + Math.abs(this.browRight) < 0.001) this.browLeft = this.browRight = 0;
    }
    if (m.yaw !== undefined) {
      if (this.lastYaw !== undefined && dt > 0) this.turn += (wrapAngle(m.yaw - this.lastYaw) / dt - this.turn) * (1 - Math.exp(-dt * 8));
      this.lastYaw = m.yaw;
    }
    const gettingUp = m.getUp !== undefined && m.getUp < 1;
    let pose: Pose;
    let state: string;
    if (m.riding) {
      pose = this.ride(dt, m.riding);
      state = 'ride';
      this.wasAirborne = false;
    } else if (m.ragdoll) {
      this.lastDoll = m.ragdoll;
      pose = mixPose(m.ragdoll, m.ragdoll, 0);
      state = 'tumble';
      this.wasAirborne = false;
    } else if (m.tumble) {
      this.lastTumble = { mode: m.tumble.mode, seed: m.tumble.seed };
      this.lastDoll = null;
      pose = m.tumble.mode === 'tuck' ? tuckPose() : flopPose(this.time, m.tumble.energy, m.tumble.seed);
      state = 'tumble';
      this.wasAirborne = false;
    } else if (gettingUp) {
      const lying = this.lastDoll ?? (this.lastTumble.mode === 'tuck' ? tuckPose() : flopPose(0, 0, this.lastTumble.seed));
      const t = smooth(m.getUp!);
      pose = mixPose(lying, this.stand(dt, { ...m, forward: 0, side: 0 }), t);
      if (m.helped) {
        // Hand up in the helper's hands, let go as you find your feet.
        const reached = mixPose(pose, pose, 0);
        const chest = jointFrames(this.rig.bones, reached).chest;
        const shoulder = chest.origin.add(chest.rotation.rotate(this.rig.bones.rightUpperArm.pivot));
        const hand = shoulder.add(m.helped.normalize().scale(0.97 * (this.rig.upper + this.rig.lower)));
        const s = solveArm(this.rig.bones.rightUpperArm.pivot, chest.rotation.unrotate(hand.sub(chest.origin)), new V3(1, -0.4, 0.3), this.rig.upper, this.rig.lower);
        reached.joints.rightUpperArm = s.upperArm;
        reached.joints.rightForearm = s.forearm;
        pose = mixPose(pose, reached, 1 - smooth(clamp((m.getUp! - 0.65) / 0.35, 0, 1)));
      }
      state = 'getup';
    } else if (m.sitting) {
      pose = { ...clipPose('sit', this.time), bob: 0 };
      state = 'sit';
    } else if (m.swimming) {
      pose = this.swim(dt, m);
      state = 'swim';
    } else if (m.glide) {
      pose = glidePose();
      state = 'glide';
      this.wasAirborne = true;
    } else if (m.canopy && m.airborne) {
      pose = this.hang(m.canopy);
      if (m.tuck) {
        // Knees up to the chest, shins folded under, leaning in a little.
        const k = clamp(m.tuck, 0, 1);
        const j = pose.joints;
        for (const t of ['leftThigh', 'rightThigh'] as const) j[t][0] += 68 * k;
        for (const s of ['leftShin', 'rightShin'] as const) j[s][0] -= 95 * k;
        j.torso[0] -= 10 * k;
      }
      state = 'canopy';
      this.wasAirborne = true;
    } else if (m.fly) {
      pose = flyPose(m.fly);
      state = 'fly-' + m.fly;
      this.wasAirborne = true;
    } else if (m.stance && !m.airborne) {
      pose = this.onGear(dt, m.stance);
      state = 'gear';
      this.wasAirborne = false;
    } else if (m.airborne) {
      this.impact = clamp((-m.vy - 3) / 7, 0, 1);
      pose = this.air(m);
      state = 'air';
      this.wasAirborne = true;
    } else {
      if (this.wasAirborne) {
        this.landing = 0;
        if (!this.state.startsWith('air|')) this.impact = 0;
      }
      this.wasAirborne = false;
      pose = this.stand(dt, m.help !== undefined ? { ...m, forward: 0, side: 0 } : m);
      state = 'stand';
      if (m.help !== undefined) {
        this.helpFriend(pose, m.help);
        state = 'stand-help';
      }
      if (m.crouch) {
        // Down on bent knees, leaning in, ready to spring.
        const k = Math.min(1, m.crouch);
        const j = pose.joints;
        for (const t of ['leftThigh', 'rightThigh'] as const) j[t][0] += 60 * k;
        for (const s of ['leftShin', 'rightShin'] as const) j[s][0] -= 110 * k;
        j.torso[0] -= 25 * k;
        j.head[0] += 20 * k;
      }
      if (this.landing >= 0) {
        // Touch down with the landing clip, fading out (quicker when moving on).
        const moving = clamp(Math.hypot(m.forward, m.side) / 2, 0, 1);
        const w = (1 - smooth(clamp(this.landing / landingTime, 0, 1))) * (1 - 0.6 * moving);
        pose = mixPose(pose, clipPose('jumpLand', touchdown + this.landing), w);
        // Let the planted legs absorb the descent, arms splaying for balance.
        // The hands stay free for authored gestures and held objects.
        if (this.impact && !m.hold && !m.gesture && !m.crouch && !m.leash && m.help === undefined) {
          const load = Math.sin(Math.PI * Math.min(1, this.landing / 0.36)) ** 2 * this.impact * w;
          for (const side of ['left', 'right'] as const) {
            pose.joints[`${side}Thigh`][0] += 9 * load;
            pose.joints[`${side}Shin`][0] -= 16 * load;
            pose.joints[`${side}UpperArm`][2] += (side === 'left' ? -12 : 12) * load;
          }
          pose.joints.chest[0] -= 7 * load;
          pose.joints.head[0] += 5 * load;
        }
        this.landing += dt;
        if (this.landing >= landingTime) this.landing = -1;
      }
    }
    // Only free locomotion. Never layer over a planted hand, a landing or a special pose.
    if (state === 'stand' && !m.monster && !m.hold && !m.crouch && !m.gesture && !m.reach && !m.visor &&
        !m.leash && !m.punch && !m.slash && this.bent <= 0.01 && this.landing < 0) {
      this.balance(dt, pose, m.forward);
    } else {
      this.shoulderSpeed = undefined;
    }
    if (m.monster && m.monster !== 'zombie' && !m.tumble && !m.ragdoll) this.monsterGait(pose, m.monster);
    if (m.monster && !m.tumble && !m.ragdoll && (m.windup || m.slam || m.flinch)) this.monsterBlow(pose, m);
    const hold = m.hold && !m.tumble && !m.ragdoll && !m.riding && !gettingUp && !m.swimming && m.help === undefined ? m.hold : undefined;
    // On a bike or a horse, a one-handed gun (specs/18-weapons.md#while-riding).
    const mounted = m.riding && m.hold && weaponStats[m.hold.weapon].oneHanded ? m.hold : undefined;
    state += '|' + (hold ? hold.weapon + (hold.weapon === 'bat' && hold.swing >= 0 ? '-swing' : '') + (hold.aim && reloadDip(hold.reload) === 0 ? '-aim' : '') : (mounted?.weapon ?? ''));
    // Joints only bend the way joints bend.
    for (const knee of ['leftShin', 'rightShin'] as const) pose.joints[knee][0] = Math.min(0, pose.joints[knee][0]);
    for (const elbow of ['leftForearm', 'rightForearm'] as const) pose.joints[elbow][0] = Math.max(0, pose.joints[elbow][0]);
    if (hold) this.holdWeapon(pose, m, hold);
    if (mounted) this.holdOneHanded(pose, mounted);
    const punch = !hold && m.punch && m.punch.t >= 0 && m.punch.t < 1 && state.startsWith('stand') ? m.punch : undefined;
    if (punch) {
      this.throwPunch(pose, punch);
      state += '|punch-swing';
    }
    const slash = !hold && !punch && m.slash && m.slash.t >= 0 && m.slash.t < 1 && (state.startsWith('stand') || state.startsWith('air')) ? m.slash : undefined;
    if (slash) {
      this.throwSlash(pose, slash, state.startsWith('stand'));
      state += '|slash-swing';
    }
    if (m.gesture && !hold && !punch && !slash && (state.startsWith('stand') || state.startsWith('sit'))) {
      this.gesture(pose, m.gesture);
      state += '|' + m.gesture;
    }
    if (m.reach && !hold && !m.tumble && !m.ragdoll && !m.riding && !m.swimming && !gettingUp) {
      this.reachOut(pose, m.reach);
      state += '|reach';
    } else if (m.visor && !hold && !m.tumble && !m.ragdoll && !m.riding && !m.swimming && !gettingUp) {
      this.touchVisor(pose);
      state += '|visor';
    }
    // On the ground, the hips sit where the lower foot touches it.
    if (state.startsWith('stand')) pose.bob = this.groundBob(pose);
    if (m.leash && !hold && state.startsWith('stand') && !m.gesture) this.holdLeash(pose, m.leash);
    this.lookToward(dt, pose, state.startsWith('stand') || state.startsWith('sit') ? m.lookAt : undefined);

    if (state !== this.state) {
      if (this.last) this.fade = { from: this.last, t: 0, duration: fadeTime(this.state, state) };
      this.state = state;
    }
    let out = pose;
    if (this.fade) {
      this.fade.t += dt;
      if (this.fade.t >= this.fade.duration) this.fade = null;
      else out = blendPose(this.fade.from, pose, smooth(this.fade.t / this.fade.duration));
    }
    this.last = out;
    return out;
  }

  /** A short close and slower reopening, with a different pause between blinks. */
  get blink() {
    const t = this.time - Math.floor(this.time / 7.4) * 7.4;
    const age = t - (t < 4 ? 2.15 : 5.21);
    if (age < 0 || age >= 0.18) return 0;
    return smooth(age < 0.065 ? age / 0.065 : (0.18 - age) / 0.115);
  }

  /** The walk cycle's phase it's stepping at, 0–1. */
  get cyclePhase() {
    return this.cycle;
  }

  /** Standing, walking and running from the clips, blended by speed, with the side-step layered in. */
  private stand(dt: number, m: Motion): Pose {
    const speed = Math.hypot(m.forward, m.side);
    const zombie = m.monster === 'zombie';
    const { lo, hi, w, slowest } = gaitBands(speed, this.rig.height, zombie);
    this.cycle += dt * cycleRate(speed, this.rig.height, zombie, m.forward < -0.1);
    this.cycle -= Math.floor(this.cycle);
    // Eased onto the cycle its owner keeps, the short way round.
    if (m.cycle !== undefined) {
      let off = m.cycle - this.cycle;
      off -= Math.round(off);
      this.cycle += off * (1 - Math.exp(-dt * 6));
      this.cycle -= Math.floor(this.cycle);
    }
    const moving = mixPose(cyclePose(lo.clip, this.cycle), cyclePose(hi.clip, this.cycle), w);
    // The clips' pelvis hardly turns: the hips follow the forward leg a little, and the chest
    // takes the opposite turn so the shoulders keep their swing.
    const hipTurn = -0.15 * (moving.joints.leftThigh[0] - moving.joints.rightThigh[0]) * 0.5;
    moving.joints.torso[1] += hipTurn;
    moving.joints.chest[1] -= hipTurn;
    // Standing: the clips' idles share a fighter's staggered stance, so townsfolk keep the
    // relaxed procedural one (zombies sway with theirs).
    const resting = zombie ? clipPose('zombieIdle', this.time) : this.sideStep(0, { ...m, forward: 0, side: 0 });
    const a = smooth(clamp(speed / (0.5 * slowest), 0, 1));
    let pose = mixPose(resting, moving, a);
    // Strafing steps sideways.
    const side = this.sideStep(dt, m);
    const aside = speed > 0.05 ? Math.abs(m.side) / speed : 0;
    if (aside > 0) pose = mixPose(pose, side, aside * a);
    // The head glances around at rest and leads turns; a runner leans into them.
    this.lookAround(dt);
    const lead = clamp(((this.turn * 180) / Math.PI) * 0.12, -25, 25);
    const lean = clamp(((Math.atan2(speed * this.turn, 9.8) * 180) / Math.PI) * 0.5, -12, 12);
    pose.joints.head[0] += this.glance.pitch * (1 - a);
    pose.joints.head[1] += this.glance.yaw * (1 - a) + lead;
    pose.joints.torso[2] += lean;
    // A senior stoops forward, head up.
    const stoop = this.rig.stoop;
    pose.joints.torso[0] -= stoop * 0.45;
    pose.joints.chest[0] -= stoop * 0.55;
    pose.joints.head[0] += stoop * 0.8;
    this.bent += ((m.climb ?? 0) * a - this.bent) * (1 - Math.exp(-dt * 5));
    if (this.bent > 0.01) this.bend(pose, this.bent);
    return pose;
  }

  /** Two response times give a brief pitch on a speed change, zero at steady speed.
   * The feet and pelvis stay on the authored cycle and the eyes hold the horizon. */
  private balance(dt: number, pose: Pose, forward: number) {
    if (this.shoulderSpeed === undefined) this.shoulderSpeed = this.hipSpeed = forward;
    const j = pose.joints;
    if (this.shoulderSpeed !== forward || this.hipSpeed !== forward) {
      this.hipSpeed += (forward - this.hipSpeed) * (1 - Math.exp(-dt * 14));
      this.shoulderSpeed += (forward - this.shoulderSpeed) * (1 - Math.exp(-dt * 5));
      const pitch = clamp((this.shoulderSpeed - this.hipSpeed) * 2.6, -7, 6);
      j.chest[0] += pitch;
      j.head[0] -= pitch * 0.85;
      j.leftUpperArm[0] -= pitch * 0.5;
      j.rightUpperArm[0] -= pitch * 0.5;
      if (Math.abs(this.shoulderSpeed - forward) < 0.001 && Math.abs(this.hipSpeed - forward) < 0.001) {
        this.shoulderSpeed = this.hipSpeed = forward;
      }
    }
    const follow = clamp((this.turn * 180) / Math.PI * 0.035, -7, 7);
    j.chest[1] += follow;
    j.head[1] -= follow;
  }

  /** Bent `k` (0–1) into a steep hill, head up, each hand pushing down on its own thigh. */
  private bend(pose: Pose, k: number) {
    const rig = this.rig,
      j = pose.joints;
    // The hips stay over the feet: it's the back that bends.
    j.chest[0] -= 30 * k;
    j.head[0] += 20 * k;
    const frames = jointFrames(rig.bones, pose);
    for (const [side, sign] of [['left', -1], ['right', 1]] as const) {
      const thigh = frames[`${side}Thigh`];
      const hand = thigh.origin.add(thigh.rotation.rotate(new V3(sign * 0.02, -0.14 * rig.height, -0.06 * rig.height)));
      const s = solveArm(rig.bones[`${side}UpperArm`].pivot, frames.chest.rotation.unrotate(hand.sub(frames.chest.origin)), new V3(sign, 0, 0.6), rig.upper, rig.lower);
      const upper = nearestAngles(s.upperArm, j[`${side}UpperArm`]),
        fore = s.forearm;
      j[`${side}UpperArm`] = j[`${side}UpperArm`].map((v, i) => v + (upper[i] - v) * k) as Angles;
      j[`${side}Forearm`] = j[`${side}Forearm`].map((v, i) => v + (fore[i] - v) * k) as Angles;
    }
  }

  /** Two fingers of the right hand to the side of the visor, the elbow out. */
  private touchVisor(pose: Pose) {
    const rig = this.rig;
    const s = rig.height / 1.75;
    const head = rig.bones.head.pivot;
    const sol = solveArm(rig.bones.rightUpperArm.pivot, head.add(new V3(0.1 * s, 0.13 * s, -0.08 * s)), new V3(1, -0.2, 0.2), rig.upper, rig.lower);
    const previous = this.last?.joints.rightUpperArm;
    pose.joints.rightUpperArm = previous ? nearestAngles(sol.upperArm, previous) : sol.upperArm;
    pose.joints.rightForearm = sol.forearm;
  }

  /**
   * Hanging in the harness under a canopy: legs down and a little forward, a hand up on each
   * toggle, coming down from overhead to the hip as that toggle is pulled.
   */
  private hang(toggles: { left: number; right: number }): Pose {
    const j = blank();
    j.leftThigh = [22, 0, -6];
    j.rightThigh = [18, 0, 6];
    j.leftShin = [-18, 0, 0];
    j.rightShin = [-14, 0, 0];
    const pose: Pose = { bob: 0, joints: j };
    const rig = this.rig;
    const reach = rig.upper + rig.lower;
    const previous = this.last?.joints;
    for (const [side, sign] of [['left', -1], ['right', 1]] as const) {
      const pull = clamp(toggles[side], 0, 1);
      const shoulder = rig.bones[`${side}UpperArm`].pivot;
      const s = solveArm(shoulder, shoulder.add(new V3(sign * (0.1 + 0.12 * pull), (0.85 - 1.2 * pull) * reach, -0.06 - 0.12 * pull)), new V3(sign, -0.2, 0.3), rig.upper, rig.lower);
      j[`${side}UpperArm`] = previous ? nearestAngles(s.upperArm, previous[`${side}UpperArm`]) : s.upperArm;
      j[`${side}Forearm`] = s.forearm;
    }
    return pose;
  }

  /** The right arm out straight along `dir` (body frame), the elbow down and out. */
  private reachOut(pose: Pose, dir: V3) {
    const rig = this.rig;
    const shoulder = rig.bones.rightUpperArm.pivot;
    const s = solveArm(shoulder, shoulder.add(dir.normalize().scale(0.97 * (rig.upper + rig.lower))), new V3(1, -0.4, 0.3), rig.upper, rig.lower);
    const previous = this.last?.joints.rightUpperArm;
    pose.joints.rightUpperArm = previous ? nearestAngles(s.upperArm, previous) : s.upperArm;
    pose.joints.rightForearm = s.forearm;
  }

  /**
   * Helping a friend up at progress `t`: squatting and bending over with both hands down to
   * theirs, then straightening, leaning back a little, as the hands come up with them.
   */
  private helpFriend(pose: Pose, t: number) {
    const { bend, pull } = helpCurve(t);
    const j = pose.joints;
    const lean = 10 * Math.sin(Math.PI * pull);
    j.torso[0] += -45 * bend + lean;
    j.chest[0] -= 15 * bend;
    j.head[0] += 30 * bend;
    for (const k of ['leftThigh', 'rightThigh'] as const) j[k][0] += 70 * bend;
    for (const k of ['leftShin', 'rightShin'] as const) j[k][0] -= 100 * bend;
    pose.bob = this.groundBob(pose);
    // The hands, in the body frame: down to a friend's on the ground, up to the chest standing.
    const rig = this.rig;
    const chest = jointFrames(rig.bones, pose).chest;
    const previous = this.last?.joints;
    for (const [side, sign] of [['left', -1], ['right', 1]] as const) {
      const hand = new V3(sign * 0.09, 1.0 - 0.62 * bend, -(0.32 + 0.33 * bend));
      const s = solveArm(rig.bones[`${side}UpperArm`].pivot, chest.rotation.unrotate(hand.sub(chest.origin)), new V3(sign * 0.5, -0.3, 1), rig.upper, rig.lower);
      j[`${side}UpperArm`] = previous ? nearestAngles(s.upperArm, previous[`${side}UpperArm`]) : s.upperArm;
      j[`${side}Forearm`] = s.forearm;
    }
  }

  /** Arms (and for cowering, the whole body) for a gesture. */
  private gesture(pose: Pose, g: Gesture) {
    const j = pose.joints;
    const rig = this.rig;
    const reach = rig.upper + rig.lower;
    const previous = this.last?.joints;
    const reachTo = (side: 'left' | 'right', target: V3, pole: V3) => {
      const s = solveArm(rig.bones[`${side}UpperArm`].pivot, target, pole, rig.upper, rig.lower);
      j[`${side}UpperArm`] = previous ? nearestAngles(s.upperArm, previous[`${side}UpperArm`]) : s.upperArm;
      j[`${side}Forearm`] = s.forearm;
    };
    const shoulder = (side: 'left' | 'right') => rig.bones[`${side}UpperArm`].pivot;
    if (g === 'talk') {
      // The talking clip's shoulders, head and hands, over this body's own stance.
      // Let gestures linger between phrases. Sampling from absolute time also
      // keeps distant actors in phase when their pose updates are skipped.
      const t = this.time;
      const c = clipPose('talk', t + 0.13 * Math.sin(t * 1.35));
      for (const k of ['chest', 'head', 'leftUpperArm', 'leftForearm', 'rightUpperArm', 'rightForearm'] as const) j[k] = c.joints[k];
      // The source speaker faced about eleven degrees to the side. Center
      // the gaze before lookToward tracks a listener. Let the eyes lead a
      // shoulder turn and occasionally dip the chin on a stressed beat.
      const turn = 3.6 * Math.sin(t * 1.72);
      const beat = Math.max(0, Math.sin(t * 2.3) * Math.cos(t * 0.8));
      j.chest[1] += turn;
      j.head[1] += 4.5 * Math.sin(t * 1.72 + 0.46) - turn - 11;
      j.head[0] -= 6 * beat * beat;
      j.rightForearm[0] += 8 * beat;
    } else if (g === 'handsUp') {
      for (const [side, sign] of [['left', -1], ['right', 1]] as const)
        reachTo(side, shoulder(side).add(new V3(sign * 0.06, 0.85 * reach, -0.08)), new V3(sign, -0.2, 0.3));
    } else if (g === 'binoculars') {
      // Both hands up at the eyes, the binoculars between them.
      const head = rig.bones.head.pivot;
      const eyes = head.add(new V3(0, 0.08, -0.17));
      for (const [side, sign] of [['left', -1], ['right', 1]] as const) reachTo(side, eyes.add(new V3(sign * 0.05, 0, 0.02)), new V3(sign, -0.6, 0.2));
      const frames = jointFrames(rig.bones, pose);
      const at = frames.chest.origin.add(frames.chest.rotation.rotate(eyes));
      const hand = frames.rightForearm;
      pose.prop = { position: hand.rotation.unrotate(at.sub(hand.origin)), rotation: hand.rotation.conjugate().multiply(frames.chest.rotation) };
    } else if (g === 'point') {
      // The right arm straight out ahead at shoulder height, a little across toward the middle.
      reachTo('right', shoulder('right').add(new V3(-0.08, 0.04, -0.98 * reach)), new V3(1, -0.5, 0));
    } else if (g === 'cheer') {
      // Both fists up overhead, pumping out of step.
      for (const [side, sign] of [['left', -1], ['right', 1]] as const) {
        const pump = 0.5 + 0.5 * Math.sin(this.time * 8 + (sign > 0 ? 0 : Math.PI));
        reachTo(side, shoulder(side).add(new V3(sign * 0.12, (0.72 + 0.22 * pump) * reach, -0.05)), new V3(sign, -0.2, 0.3));
      }
    } else if (g === 'sip') {
      // A cup at the chest in the right hand, lifted to the mouth now and then.
      const head = rig.bones.head.pivot;
      const mouth = head.add(new V3(0, 0.06, -0.12));
      const phase = this.time % crowdGestures.every;
      const lift = phase < crowdGestures.sip ? Math.sin((Math.PI * phase) / crowdGestures.sip) : 0;
      const rest = mouth.add(new V3(0.05, -0.36, -0.14));
      const target = rest.add(mouth.add(new V3(0, 0, -0.05)).sub(rest).scale(lift));
      reachTo('right', target, new V3(1, -0.6, 0.2));
      // The cup stands upright in the hand.
      const frames = jointFrames(rig.bones, pose);
      const at = frames.chest.origin.add(frames.chest.rotation.rotate(target));
      const hand = frames.rightForearm;
      pose.prop = { position: hand.rotation.unrotate(at.sub(hand.origin)), rotation: hand.rotation.conjugate() };
    } else if (g === 'sing') {
      // A songbook held open in both hands at the chest, swaying in time.
      j.chest[2] += crowdGestures.sway * Math.sin((2 * Math.PI * this.time) / crowdGestures.beat);
      const book = rig.bones.head.pivot.add(new V3(0, -0.4, -0.3));
      for (const [side, sign] of [['left', -1], ['right', 1]] as const) reachTo(side, book.add(new V3(sign * 0.11, 0, 0)), new V3(sign, -0.6, 0.3));
      // The book rides in the right hand, between the hands, its pages tipped up toward the eyes.
      const frames = jointFrames(rig.bones, pose);
      const at = frames.chest.origin.add(frames.chest.rotation.rotate(book));
      const hand = frames.rightForearm;
      const tip = Quat.axisAngle(new V3(1, 0, 0), (40 * Math.PI) / 180);
      pose.prop = { position: hand.rotation.unrotate(at.sub(hand.origin)), rotation: hand.rotation.conjugate().multiply(frames.chest.rotation).multiply(tip) };
    } else if (g === 'wave') {
      reachTo('right', shoulder('right').add(new V3(0.18 + 0.1 * Math.sin(this.time * 9), 0.72 * reach, -0.06)), new V3(1, -0.3, 0.2));
    } else {
      // Cowering: crouched, bent over, arms wrapped over the head.
      j.torso[0] -= 30;
      j.chest[0] -= 30;
      j.head[0] -= 15;
      for (const t of ['leftThigh', 'rightThigh'] as const) j[t][0] += 50;
      for (const k of ['leftShin', 'rightShin'] as const) j[k][0] -= 90;
      const head = rig.bones.head.pivot;
      for (const [side, sign] of [['left', -1], ['right', 1]] as const) reachTo(side, head.add(new V3(sign * 0.13, 0.12, -0.06)), new V3(sign * 0.4, -0.3, -1));
    }
  }

  /** Turns the head, and a little the shoulders, toward `target` (body frame), easing in and out. */
  private lookToward(dt: number, pose: Pose, target: V3 | undefined) {
    const w = this.watch;
    const k = 1 - Math.exp(-dt * 5);
    w.weight += ((target ? 1 : 0) - w.weight) * k;
    if (target) {
      const head = jointFrames(this.rig.bones, pose).head.origin;
      const d = target.sub(head);
      w.yaw += ((Math.atan2(-d.x, -d.z) * 180) / Math.PI - w.yaw) * k;
      w.pitch += ((Math.atan2(d.y, Math.hypot(d.x, d.z)) * 180) / Math.PI - w.pitch) * k;
    }
    if (w.weight < 0.01) return;
    const j = pose.joints;
    const shoulders = clamp(w.yaw * 0.25, -20, 20) * w.weight;
    j.chest[1] += shoulders;
    const head = clamp(w.yaw - j.torso[1] - j.chest[1], -70, 70);
    j.head[1] += (head - j.head[1]) * w.weight;
    j.head[0] += clamp(w.pitch * 0.7, -25, 25) * w.weight;
  }

  /** Holds a leash in the right hand, low by the hip, reaching toward the dog as it pulls. */
  private holdLeash(pose: Pose, collar: V3) {
    const rig = this.rig;
    const chest = jointFrames(rig.bones, pose).chest;
    const shoulder = chest.origin.add(chest.rotation.rotate(rig.bones.rightUpperArm.pivot));
    const reach = rig.upper + rig.lower;
    const rest = shoulder.add(new V3(0.04, -0.8 * reach, -0.16));
    const toward = collar.sub(rest);
    const tension = clamp((toward.length() - 1.6) / 0.9, 0, 1);
    const hand = rest.add(toward.normalize().scale(reach * (0.08 + 0.12 * tension)));
    const s = solveArm(rig.bones.rightUpperArm.pivot, chest.rotation.unrotate(hand.sub(chest.origin)), new V3(0.3, -0.4, 1), rig.upper, rig.lower);
    const previous = this.last?.joints;
    pose.joints.rightUpperArm = previous ? nearestAngles(s.upperArm, previous.rightUpperArm) : s.upperArm;
    pose.joints.rightForearm = s.forearm;
    pose.leash = hand;
  }

  /** How far to drop the hips so the lower sole rests on the ground. */
  private groundBob(pose: Pose) {
    const bones = this.rig.bones;
    let low = Infinity;
    for (const [thigh, shin] of [
      ['leftThigh', 'leftShin'],
      ['rightThigh', 'rightShin'],
    ] as const) {
      const q = eulerQuat(pose.joints[thigh]);
      const knee = bones[thigh].pivot.add(q.rotate(bones[shin].pivot));
      low = Math.min(low, knee.add(q.multiply(eulerQuat(pose.joints[shin])).rotate(bones[shin].points[1])).y);
    }
    return -low;
  }

  /** A procedural walk and idle: the idle stance, and stepping sideways (the clips only walk forward). */
  private sideStep(dt: number, m: Motion): Pose {
    const speed = Math.hypot(m.forward, m.side);
    const run = clamp((speed - 2.4) / 2.6, 0, 1);
    const a = clamp(speed / 1.3, 0, 1);
    const idle = 1 - a;
    const stride = m.height * (0.82 + 0.55 * run);
    const direction = m.forward < -0.1 ? -1 : 1;
    this.phase += (2 * Math.PI * speed * dt * direction) / stride;
    const p = this.phase;
    const j = blank();
    // How much of the stride goes forward and back, and how much sideways (signed).
    const ahead = speed > 0.05 ? Math.max(0.3, Math.abs(m.forward) / speed) : 1;
    const aside = speed > 0.05 ? m.side / speed : 0;
    const swing = (26 + 22 * run) * a;
    const sideStep = swing * 0.8 * Math.abs(aside);
    // At rest the weight drifts from leg to leg, easing the other knee.
    const shift = Math.sin(this.time * 0.5 + this.seed * 2.3);
    j.leftThigh = [Math.sin(p) * swing * ahead + 4 * idle * Math.max(0, shift), 0, -3 * idle - sideStep * Math.max(0, Math.sin(p))];
    j.rightThigh = [-Math.sin(p) * swing * ahead + 4 * idle * Math.max(0, -shift), 0, 3 * idle + sideStep * Math.max(0, -Math.sin(p))];
    // The knee folds as the leg swings through, more when running, and gives a little as it
    // takes the weight just after the foot lands.
    const fold = (22 + 60 * run) * a;
    const give = 12 * a * (1 - 0.5 * run);
    const loadLeft = Math.cos(p) < 0 ? Math.max(0, -Math.sin(2 * p)) : 0;
    const loadRight = Math.cos(p) > 0 ? Math.max(0, -Math.sin(2 * p)) : 0;
    j.leftShin = [-(6 * a + fold * Math.max(0, Math.cos(p)) + give * loadLeft + 9 * idle * Math.max(0, shift)), 0, 0];
    j.rightShin = [-(6 * a + fold * Math.max(0, -Math.cos(p)) + give * loadRight + 9 * idle * Math.max(0, -shift)), 0, 0];
    // Arms swing a beat behind the legs, hanging a little forward and out at rest.
    const pa = p - 0.4 * direction;
    const arm = (18 + 30 * run) * a;
    const breathe = Math.sin(this.time * 1.7);
    j.leftUpperArm = [-Math.sin(pa) * arm + (4 + breathe) * idle, 0, -(5 + 2 * run) - 1.5 * shift * idle];
    j.rightUpperArm = [Math.sin(pa) * arm + (4 + breathe) * idle, 0, 5 + 2 * run - 1.5 * shift * idle];
    j.leftForearm = [12 * idle + (6 + 58 * run) * a + 10 * a * Math.max(0, -Math.sin(pa)), 0, 0];
    j.rightForearm = [12 * idle + (6 + 58 * run) * a + 10 * a * Math.max(0, Math.sin(pa)), 0, 0];
    // The hips twist with the stride and the shoulders turn back against them; both roll.
    const lean = -(2 + 11 * run) * a;
    const twist = Math.sin(p) * (5 + 5 * run) * a;
    const roll = Math.sin(p) * 3 * a + 2.5 * shift * idle;
    j.torso = [lean * 0.5, twist * 0.8 - aside * 5 * a, roll * 0.4];
    j.chest = [lean * 0.5 + breathe * 1.2 * idle, -twist * 1.4 - aside * 3 * a, roll * 0.6];
    // The head stays steady against the shoulders.
    const shoulders = j.torso[1] + j.chest[1];
    j.head = [-lean * 0.5, -shoulders * 0.75, -roll * 0.6];
    return { bob: 0, joints: j };
  }

  /** Every few seconds a standing person glances somewhere new, or back ahead. */
  private lookAround(dt: number) {
    const g = this.glance;
    if (this.time >= g.next) {
      const look = this.rand() < 0.7;
      g.targetYaw = look ? (this.rand() * 2 - 1) * 22 : 0;
      g.targetPitch = look ? (this.rand() * 2 - 1) * 6 : 0;
      g.next = this.time + 1.8 + this.rand() * 3;
    }
    const k = 1 - Math.exp(-dt * 4);
    g.yaw += (g.targetYaw - g.yaw) * k;
    g.pitch += (g.targetPitch - g.pitch) * k;
  }

  /** A monster's fists going up for a smash and coming down, or its shoulders thrown back by a hit. */
  private monsterBlow(pose: Pose, m: Motion) {
    const j = pose.joints;
    if (m.windup || m.slam) {
      // Up in the first two thirds, then held, shaking a little: the time to step away.
      const up = smooth(clamp((m.windup ?? 0) / 0.65, 0, 1));
      const down = m.windup ? 0 : (m.slam ?? 0);
      const w = Math.max(up, down);
      const shake = up >= 1 ? Math.sin(this.time * 45) * 2 : 0;
      const arm = down ? 45 : 168;
      for (const [part, side] of [['leftUpperArm', -1], ['rightUpperArm', 1]] as const) {
        const [ax, ay, az] = j[part];
        j[part] = [ax + (arm + shake - ax) * w, ay * (1 - w), az + (side * 8 - az) * w];
      }
      for (const part of ['leftForearm', 'rightForearm'] as const) j[part] = [j[part][0] + ((down ? 10 : 35) - j[part][0]) * w, 0, 0];
      j.torso = [j.torso[0] + ((down ? -40 : 14) - j.torso[0]) * w, j.torso[1], j.torso[2]];
      j.head = [j.head[0] + ((down ? 20 : 12) - j.head[0]) * w, j.head[1], j.head[2]];
    }
    const f = clamp(m.flinch ?? 0, 0, 1);
    if (f > 0) {
      j.torso = [j.torso[0] + 26 * f, j.torso[1] + 10 * f, j.torso[2]];
      j.head = [j.head[0] + 18 * f, j.head[1], j.head[2]];
      for (const [part, side] of [['leftUpperArm', -1], ['rightUpperArm', 1]] as const) j[part] = [j[part][0] * (1 - 0.6 * f), j[part][1], j[part][2] + side * 40 * f];
    }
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

  /**
   * Holds a weapon: sets the stance, places the weapon (in the body frame), and reaches both
   * hands to its grips with IK. The weapon rides in the right hand from then on.
   */
  private holdWeapon(pose: Pose, m: Motion, h: Hold) {
    const j = pose.joints;
    const rig = this.rig;
    const s = rig.height / 1.75;
    const reach = rig.upper + rig.lower;
    const settled = 1 - clamp(Math.hypot(m.forward, m.side) / 1.3, 0, 1);
    const aimDeg = (h.pitch * 180) / Math.PI;
    const grips = weaponGrips[h.weapon];
    const long = h.weapon === 'shotgun' || h.weapon === 'rifle' || h.weapon === 'rpg';
    let place: { origin: V3; rotation: Quat };
    let style: keyof typeof poles;

    if (h.weapon === 'bat') {
      style = 'bat';
      // Rest on the shoulder, or follow the swing's keys.
      const t = h.swing < 0 ? 0 : h.swing;
      let i = 0;
      while (i < batKeys.length - 2 && t > batKeys[i + 1].t) i++;
      const k0 = batKeys[i],
        k1 = batKeys[i + 1];
      const f = smooth(clamp((t - k0.t) / (k1.t - k0.t), 0, 1));
      const mix = (a: number[], b: number[]) => new V3(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f);
      const yaw = k0.yaw + (k1.yaw - k0.yaw) * f;
      // The hips lead the turn and the shoulders follow through.
      j.torso = [j.torso[0] * 0.5 - 3, yaw * 0.4 + j.torso[1] * 0.3, j.torso[2] * 0.5];
      j.chest = [j.chest[0] * 0.5 - 3, yaw * 0.6 + j.chest[1] * 0.3, j.chest[2] * 0.5];
      j.head = [-(j.torso[0] + j.chest[0]) * 0.6, -yaw * 0.8, 0];
      const torso = jointFrames(rig.bones, pose).chest;
      const chest = rig.bones.leftUpperArm.pivot.add(rig.bones.rightUpperArm.pivot).scale(0.5);
      const hand = torso.origin.add(torso.rotation.rotate(chest.add(mix(k0.hand, k1.hand).scale(s))));
      const rotation = torso.rotation.multiply(pointing(mix(k0.dir, k1.dir)));
      place = { origin: hand.sub(rotation.rotate(new V3(...grips.right))), rotation };
    } else {
      style = long ? 'long' : 'pistol';
      // The torso leans a little with the aim, square for the pistol, left shoulder forward
      // for the long guns, and kicks back with recoil; the head looks along the aim.
      const kick = h.recoil;
      // Reloading dips the muzzle toward the ground and brings it back up by the end.
      const dip = reloadDip(h.reload);
      const pitch = h.pitch + ((long ? -0.75 : -0.6) - h.pitch) * dip;
      // Aiming down the sights lifts the gun to the eye (not while reloading).
      const sights = h.aim ? 1 - dip : 0;
      // The shoulders turn farther than the hips for a long gun, and lean more with the aim.
      j.torso = [j.torso[0] * 0.5 - 1 + aimDeg * 0.05 + 1.5 * kick, (long ? -10 : 0) + j.torso[1] * 0.3, j.torso[2] * 0.5];
      j.chest = [j.chest[0] * 0.5 - 2 + aimDeg * 0.1 + 2.5 * kick, (long ? -15 : 0) + j.chest[1] * 0.3, j.chest[2] * 0.5];
      j.head = [aimDeg * 0.7 - j.torso[0] - j.chest[0], -(j.torso[1] + j.chest[1]) * 0.9, long ? -8 : 0];
      if (long) {
        // A bladed stance: the left foot leads and the feet turn a little.
        j.leftThigh[0] += 6 * settled;
        j.leftThigh[2] -= 3 * settled;
        j.rightThigh[0] -= 4 * settled;
        j.leftShin[0] -= 6 * settled;
        j.rightShin[0] -= 8 * settled;
      }
      const frames = jointFrames(rig.bones, pose);
      const torso = frames.chest;
      const rotation = Quat.axisAngle(new V3(1, 0, 0), pitch + (long ? 0.12 : 0.15) * kick);
      if (long) {
        // The butt sits in the pocket inside the right shoulder; recoil pushes it back. Aiming
        // brings the stock up and in, to the cheek.
        const pocket = torso.origin
          .add(torso.rotation.rotate(rig.bones.rightUpperArm.pivot.add(new V3(-0.05 - 0.08 * sights, -0.03 + 0.07 * sights, -0.02).scale(s))))
          .add(new V3(0, 0, 0.04 * kick));
        place = { origin: pocket.sub(rotation.rotate(new V3(...grips.butt!))), rotation };
        // The cheek down onto the stock.
        j.head[0] -= 6 * sights;
        j.head[2] -= 6 * sights;
      } else {
        // Out in front of the chest, swung about it to aim; recoil pushes it back. Aiming
        // raises it to the eye line, under the right eye.
        const chest = torso.origin.add(torso.rotation.rotate(rig.bones.leftUpperArm.pivot.add(rig.bones.rightUpperArm.pivot).scale(0.5)));
        const hand = chest.add(rotation.rotate(new V3((0.06 - 0.03 * sights) * s, (-0.08 + 0.17 * sights) * s, -0.78 * reach + 0.05 * kick)));
        place = { origin: hand.sub(rotation.rotate(new V3(...grips.right))), rotation };
      }
    }

    // Reach both hands to their grips, in the chest's frame.
    const torso = jointFrames(rig.bones, pose).chest;
    const local = (p: V3) => torso.rotation.unrotate(p.sub(torso.origin));
    const at = (g: readonly number[]) => local(place.origin.add(place.rotation.rotate(new V3(g[0], g[1], g[2]))));
    const right = at(grips.right);
    // A support grip out of reach slides back toward the right hand.
    const leftShoulder = rig.bones.leftUpperArm.pivot;
    let left = at(grips.left);
    for (let u = 0.05; u <= 1 && left.sub(leftShoulder).length() > reach * 0.97; u += 0.05)
      left = at(grips.left.map((v, k) => v + (grips.right[k] - v) * u));
    // Reloading, the left hand leaves its grip for the magazine, under the gun, and comes back.
    const swap = h.weapon === 'bat' ? 0 : reloadReach(h.reload);
    if (swap > 0) {
      const g = grips.right;
      const magazine = h.weapon === 'pistol' ? [g[0], g[1] - 0.1, g[2]] : [g[0], g[1] - 0.1, (g[2] + grips.left[2]) / 2];
      left = left.add(at(magazine).sub(left).scale(swap));
    }
    const previous = this.last?.joints;
    const set = (joint: Joint, angles: Angles) => (j[joint] = previous ? nearestAngles(angles, previous[joint]) : angles);
    const r = solveArm(rig.bones.rightUpperArm.pivot, right, poles[style].right, rig.upper, rig.lower);
    const l = solveArm(leftShoulder, left, poles[style].left, rig.upper, rig.lower);
    set('rightUpperArm', r.upperArm);
    set('rightForearm', r.forearm);
    set('leftUpperArm', l.upperArm);
    set('leftForearm', l.forearm);
    // The weapon rides in the right hand.
    const hand = jointFrames(rig.bones, pose).rightForearm;
    pose.prop = { position: hand.rotation.unrotate(place.origin.sub(hand.origin)), rotation: hand.rotation.conjugate().multiply(place.rotation) };
  }

  /**
   * Riding with a one-handed gun: the shoulders turn toward the aim and the right arm holds
   * the gun out along it, while the left hand stays where it was, on the bars or reins.
   */
  private holdOneHanded(pose: Pose, h: Hold) {
    const j = pose.joints;
    const rig = this.rig;
    const s = rig.height / 1.75;
    const reach = rig.upper + rig.lower;
    const lower = new V3(0, -rig.lower, 0);
    // Where the left hand holds on, before the shoulders turn.
    const before = jointFrames(rig.bones, pose).leftForearm;
    const bars = before.origin.add(before.rotation.rotate(lower));
    const turn = clamp(h.turn ?? 0, -ridingAim.yaw, ridingAim.yaw);
    const dip = reloadDip(h.reload);
    const pitch = h.pitch + (-0.6 - h.pitch) * dip;
    const turnDeg = (turn * 180) / Math.PI,
      pitchDeg = (pitch * 180) / Math.PI;
    // As far as the left hand can still reach the bars.
    const torso = [...j.torso] as Angles,
      upper = [...j.chest] as Angles;
    let twist = clamp(turnDeg * 0.4, -45, 45);
    for (let k = 0; ; k++) {
      j.torso = [torso[0], torso[1] + twist * 0.4, torso[2]];
      j.chest = [upper[0], upper[1] + twist * 0.6, upper[2]];
      const f = jointFrames(rig.bones, pose).chest;
      if (k >= 8 || bars.sub(f.origin.add(f.rotation.rotate(rig.bones.leftUpperArm.pivot))).length() <= reach * 0.99) break;
      twist *= 0.7;
    }
    j.head = [j.head[0] + pitchDeg * 0.5, clamp(turnDeg - twist, -75, 75), 0];
    const chest = jointFrames(rig.bones, pose).chest;
    const local = (p: V3) => chest.rotation.unrotate(p.sub(chest.origin));
    const rotation = Quat.axisAngle(new V3(0, 1, 0), turn).multiply(Quat.axisAngle(new V3(1, 0, 0), pitch + 0.15 * h.recoil));
    const forward = rotation.rotate(new V3(0, 0, -1));
    const shoulder = chest.origin.add(chest.rotation.rotate(rig.bones.rightUpperArm.pivot));
    let hand = shoulder.add(forward.scale((0.92 - 0.06 * h.recoil) * reach));
    // Across the body to the left, the arm goes over the front of the chest, a little higher.
    const across = clamp(-chest.rotation.unrotate(forward).x, 0, 1);
    hand = hand.add(chest.rotation.rotate(new V3(0, 0.1 * across, -0.12 * across).scale(s)));
    const grip = weaponGrips[h.weapon].right;
    const origin = hand.sub(rotation.rotate(new V3(...grip)));
    const previous = this.last?.joints;
    const set = (joint: Joint, angles: Angles) => (j[joint] = previous ? nearestAngles(angles, previous[joint]) : angles);
    const r = solveArm(rig.bones.rightUpperArm.pivot, local(hand), poles.pistol.right, rig.upper, rig.lower);
    const l = solveArm(rig.bones.leftUpperArm.pivot, local(bars), poles.pistol.left, rig.upper, rig.lower);
    set('rightUpperArm', r.upperArm);
    set('rightForearm', r.forearm);
    set('leftUpperArm', l.upperArm);
    set('leftForearm', l.forearm);
    const arm = jointFrames(rig.bones, pose).rightForearm;
    pose.prop = { position: arm.rotation.unrotate(origin.sub(arm.origin)), rotation: arm.rotation.conjugate().multiply(rotation) };
  }

  /**
   * A punch: the throwing fist jabs straight out at shoulder height and comes back, the other
   * stays up on guard by the chin, and the shoulders turn into it.
   */
  private throwPunch(pose: Pose, p: Punch) {
    const j = pose.joints;
    const rig = this.rig;
    const s = rig.height / 1.75;
    const reach = rig.upper + rig.lower;
    const out = punchReach(p.t);
    const sign = p.hand === 'right' ? 1 : -1;
    // A right punch turns the shoulders to the left (positive yaw), and the hips a little.
    j.torso = [j.torso[0] * 0.6, j.torso[1] * 0.5 + sign * 6 * out, j.torso[2] * 0.5];
    j.chest = [j.chest[0] * 0.6 - 2, j.chest[1] * 0.5 + sign * 16 * out, j.chest[2] * 0.5];
    j.head = [j.head[0], j.head[1] - sign * 18 * out, j.head[2]];
    const previous = this.last?.joints;
    for (const side of ['left', 'right'] as const) {
      const shoulder = rig.bones[`${side}UpperArm`].pivot;
      const inward = side === 'right' ? -1 : 1;
      const guard = shoulder.add(new V3(inward * 0.13, 0.1, -0.3).scale(s));
      const jab = shoulder.add(new V3(inward * 0.14 * s, 0.02 * s, -0.97 * reach));
      const target = side === p.hand ? guard.add(jab.sub(guard).scale(out)) : guard;
      const sol = solveArm(shoulder, target, new V3(-inward * 0.6, -1, 0.15), rig.upper, rig.lower);
      j[`${side}UpperArm`] = previous ? nearestAngles(sol.upperArm, previous[`${side}UpperArm`]) : sol.upperArm;
      j[`${side}Forearm`] = sol.forearm;
    }
  }

  /**
   * Wolfclaw's claws. A swipe winds the hand up high and out to its side, then cuts down and
   * across the front as the shoulders turn through and he lunges onto that foot. A jab drives
   * the hand straight out from the shoulder, the body leaning in behind it. The other hand
   * stays up on guard. `standing` bends the legs into the lunge.
   */
  private throwSlash(pose: Pose, sl: Slash, standing: boolean) {
    const j = pose.joints;
    const rig = this.rig;
    const s = rig.height / 1.75;
    const reach = rig.upper + rig.lower;
    const sign = sl.hand === 'right' ? 1 : -1;
    const t = sl.t;
    const previous = this.last?.joints;
    let target: V3;
    const shoulderOf = (side: 'left' | 'right') => rig.bones[`${side}UpperArm`].pivot;
    const shoulder = shoulderOf(sl.hand);
    // Out and back: 0 → 1 over the strike, held, then back to guard.
    const ease = (a: number, b: number) => smooth(clamp((t - a) / (b - a), 0, 1));
    if (sl.move === 'swipe') {
      const wind = ease(0, 0.22),
        cut = ease(0.22, 0.55),
        back = ease(0.7, 1);
      const guard = shoulder.add(new V3(-sign * 0.13, 0.1, -0.3).scale(s));
      const high = shoulder.add(new V3(sign * 0.38, 0.32, -0.18).scale(s));
      const across = shoulder.add(new V3(-sign * 0.42, -0.22, -0.55).scale(s));
      const lerp = (a: V3, b: V3, k: number) => a.add(b.sub(a).scale(k));
      target = lerp(lerp(lerp(guard, high, wind), across, cut), guard, back);
      // Shoulders turn away on the wind-up and through on the cut; he leans into it.
      const turn = (-20 * wind + 55 * cut) * (1 - back) * sign;
      const lean = 14 * Math.sin(Math.PI * clamp(t / 0.8, 0, 1));
      j.torso = [j.torso[0] * 0.5 - lean * 0.4, j.torso[1] * 0.4 + turn * 0.35, j.torso[2] * 0.4];
      j.chest = [j.chest[0] * 0.5 - lean * 0.6, j.chest[1] * 0.4 + turn * 0.65, j.chest[2] * 0.4];
      j.head = [j.head[0] + lean * 0.7, j.head[1] - turn * 0.6, j.head[2]];
      if (standing) {
        // Lunging onto the foot on the swiping side, the other leg pushing back.
        const l = Math.sin(Math.PI * clamp(t / 0.85, 0, 1));
        const front = sl.hand === 'right' ? 'right' : 'left',
          rear = front === 'right' ? 'left' : 'right';
        j[`${front}Thigh`] = [38 * l, 0, j[`${front}Thigh`][2]];
        j[`${front}Shin`] = [-42 * l, 0, 0];
        j[`${rear}Thigh`] = [-18 * l, 0, j[`${rear}Thigh`][2]];
        j[`${rear}Shin`] = [-12 * l, 0, 0];
      }
    } else {
      const out = t < 0.22 ? smooth(t / 0.22) : t < 0.45 ? 1 : 1 - ease(0.45, 1);
      const guard = shoulder.add(new V3(-sign * 0.13, 0.1, -0.3).scale(s));
      const thrust = shoulder.add(new V3(-sign * 0.05 * s, 0.04 * s, -0.99 * reach));
      target = guard.add(thrust.sub(guard).scale(out));
      j.torso = [j.torso[0] * 0.5 - 6 * out, j.torso[1] * 0.4 + sign * 10 * out, j.torso[2] * 0.4];
      j.chest = [j.chest[0] * 0.5 - 8 * out, j.chest[1] * 0.4 + sign * 24 * out, j.chest[2] * 0.4];
      j.head = [j.head[0] + 8 * out, j.head[1] - sign * 22 * out, j.head[2]];
    }
    for (const side of ['left', 'right'] as const) {
      const at = shoulderOf(side);
      const inward = side === 'right' ? -1 : 1;
      const aim = side === sl.hand ? target : at.add(new V3(inward * 0.13, 0.12, -0.28).scale(s));
      const sol = solveArm(at, aim, new V3(-inward * 0.7, -1, 0.2), rig.upper, rig.lower);
      j[`${side}UpperArm`] = previous ? nearestAngles(sol.upperArm, previous[`${side}UpperArm`]) : sol.upperArm;
      j[`${side}Forearm`] = sol.forearm;
    }
  }

  /** Sitting on a bike, pedaling a bicycle. */
  private ride(dt: number, r: NonNullable<Motion['riding']>): Pose {
    const p = postures[r.posture];
    this.phase += r.pedal * dt;
    const pedaling = r.posture === 'bicycle';
    // Running off a launch: long strides.
    const running = r.posture === 'launch' && r.pedal > 0;
    const swing = pedaling ? Math.sin(this.phase) * 22 : running ? Math.sin(this.phase) * 38 : 0;
    const knee = pedaling ? Math.cos(this.phase) * 25 : running ? -Math.max(0, Math.cos(this.phase)) * 60 : 0;
    const j = blank();
    j.torso = [p.torso, 0, 0];
    j.head = [p.head, 0, 0];
    // Astride, the thighs part round the horse and the shins hang back in against its sides.
    const spread = p.spread ?? 4,
      tuck = p.spread ? p.spread * 0.7 : 0;
    j.leftThigh = [p.thigh + swing, 0, -spread];
    j.rightThigh = [p.thigh - swing, 0, spread];
    j.leftShin = [p.shin - knee, 0, tuck];
    j.rightShin = [p.shin + knee, 0, -tuck];
    if (r.bike) {
      const bike = r.bike;
      const legs = ridingLegs(this.rig, bike, r.phase ?? this.phase);
      const lift = bike.crank ? 0.045 : bike.style === 'scooter' ? 0.055 : 0.09;
      const bob = lift - legs.drop;
      const hand = new V3(...bike.hand).sub(new V3(...bike.seat)).sub(new V3(0, bob, 0));
      const pose = this.holdBars(j, hand);
      pose.bob = bob;
      placeLegs(pose, bike, this.rig, legs);
      return pose;
    }
    // Passengers and other mounts keep the authored arm pose.
    j.leftUpperArm = [p.arm - p.torso, 0, -10];
    j.rightUpperArm = [p.arm - p.torso, 0, 10];
    j.leftForearm = j.rightForearm = [p.elbow, 0, 0];
    return { bob: 0, joints: j };
  }

  private holdBars(j: Pose['joints'], hand: V3): Pose {
    const { bones, upper, lower } = this.rig;
    const shoulder = bones.rightUpperArm.pivot;
    const torso = bones.chest.pivot.y + shoulder.y;
    // In side view the hips, shoulder and grip form a triangle. Keep some bend in
    // the elbow and account for how far the arm has to reach out to the side.
    const reachSq = (0.96 * (upper + lower)) ** 2 - (hand.x - shoulder.x) ** 2;
    const distance = Math.hypot(hand.y, hand.z);
    const angle = Math.acos(clamp((torso ** 2 + distance ** 2 - reachSq) / (2 * torso * distance), -1, 1));
    const required = Math.atan2(-hand.z, hand.y) - angle;
    const rad = Math.PI / 180;
    const maxLean = 65 * rad;
    const lean = clamp(required, -j.torso[0] * rad, maxLean);
    // A small rider on a long frame can sit nearer the nose of the saddle.
    const drop = torso * Math.cos(lean) - hand.y;
    const forwardReach = torso * Math.sin(lean) + Math.sqrt(Math.max(0, reachSq - drop ** 2));
    const seatForward = Math.max(0, -hand.z - forwardReach);
    j.head[0] += lean / rad + j.torso[0];
    j.torso[0] = -lean / rad;
    const chest = eulerQuat(j.torso);
    for (const [side, sign] of [['left', -1], ['right', 1]] as const) {
      const palm = new V3(sign * hand.x, hand.y, hand.z + seatForward);
      const target = chest.unrotate(palm).sub(bones.chest.pivot);
      const pole = chest.unrotate(new V3(sign * 0.6, -0.7, 1));
      const arm = solveArm(bones[`${side}UpperArm`].pivot, target, pole, upper, lower);
      j[`${side}UpperArm`] = arm.upperArm;
      j[`${side}Forearm`] = arm.forearm;
    }
    return { bob: 0, seatForward, joints: j };
  }

  /**
   * On skis: knees bent and the body forward over them, poles in hand; leaning into turns; a
   * wedge for the snowplow; scooting, herringboning or sidestepping uphill; double-poling on the
   * flat. On skates: a low glide, striding out to the sides, and a wide braced hockey stop.
   */
  private onGear(dt: number, g: GearStance): Pose {
    const j = blank();
    const lean = clamp(g.turn, -1, 1) * clamp(g.speed / 8, 0.3, 1);
    let thighL = 38,
      thighR = 38,
      shinL = -58,
      shinR = -58;
    let torso = -22;
    let armL = 28,
      armR = 28,
      elbow = 35;
    if (g.gear === 'skis') {
      const climbing = g.climb ?? null;
      const poling = !climbing && g.push > 0 && g.speed < 5;
      const rate = climbing === 'scoot' ? 5 : climbing ? 4 : poling ? 4.5 : 0;
      this.phase += rate * dt;
      const ph = this.phase;
      if (climbing === 'scoot') {
        // A diagonal stride: legs glide forward and back, the opposite pole plants.
        const k = Math.sin(ph);
        thighL = 18 + 22 * k;
        thighR = 18 - 22 * k;
        shinL = -25 - 12 * Math.max(0, -k);
        shinR = -25 - 12 * Math.max(0, k);
        armL = 20 - 45 * k;
        armR = 20 + 45 * k;
        elbow = 25;
        torso = -14;
      } else if (climbing === 'herringbone' || climbing === 'sidestep') {
        // Tips out (a reverse snowplow), stepping up one ski and then the other, poles behind.
        const k = Math.sin(ph);
        const up = (s: number) => Math.max(0, s) * (climbing === 'sidestep' ? 20 : 30);
        thighL = 25 + up(k);
        thighR = 25 + up(-k);
        shinL = -35 - up(k);
        shinR = -35 - up(-k);
        j.leftThigh[1] = climbing === 'sidestep' ? 0 : 28;
        j.rightThigh[1] = climbing === 'sidestep' ? 0 : -28;
        j.leftThigh[2] = -14;
        j.rightThigh[2] = 14;
        armL = armR = -10;
        elbow = 30;
        torso = -24;
      } else if (poling) {
        // Double-poling: both arms reach forward and pull through together.
        const k = Math.sin(ph);
        armL = armR = 25 + 45 * k;
        elbow = 30 - 15 * k;
        torso = -20 - 12 * Math.max(0, -k);
        thighL = thighR = 30;
        shinL = shinR = -45;
      } else if (g.brake) {
        // The snowplow: tips together, tails apart, knees in.
        thighL = thighR = 34;
        shinL = shinR = -52;
        j.leftThigh[1] = -22;
        j.rightThigh[1] = 22;
        j.leftThigh[2] = -16;
        j.rightThigh[2] = 16;
        torso = -16;
      }
      // Carving: the knees and hips roll into the turn, the shoulders stay level-ish.
      j.leftThigh[2] += -lean * 14;
      j.rightThigh[2] += -lean * 14;
      j.torso[2] = -lean * 10;
      j.chest[2] = lean * 6;
    } else {
      // Skating: low, with a stride out to the side when pushing, and a wide hockey stop.
      const stride = g.push > 0 ? 1 : 0;
      this.phase += (stride ? 4 : 0) * dt;
      const k = Math.sin(this.phase) * stride;
      thighL = 26 - 18 * Math.max(0, k);
      thighR = 26 - 18 * Math.max(0, -k);
      shinL = -40 + 25 * Math.max(0, k);
      shinR = -40 + 25 * Math.max(0, -k);
      j.leftThigh[2] = -6 - 22 * Math.max(0, k);
      j.rightThigh[2] = 6 + 22 * Math.max(0, -k);
      armL = 10 - 35 * k;
      armR = 10 + 35 * k;
      elbow = 25;
      torso = -26;
      if (g.brake) {
        thighL = thighR = 40;
        shinL = shinR = -65;
        j.leftThigh[2] = -18;
        j.rightThigh[2] = 18;
        torso = -6;
      }
      j.torso[2] = -lean * 12;
    }
    j.leftThigh[0] = thighL;
    j.rightThigh[0] = thighR;
    j.leftShin[0] = shinL;
    j.rightShin[0] = shinR;
    j.torso[0] = torso;
    j.chest[0] = -4;
    j.head[0] = -torso * 0.8;
    j.leftUpperArm = [armL - torso, 0, -14];
    j.rightUpperArm = [armR - torso, 0, 14];
    j.leftForearm = [elbow, 0, 0];
    j.rightForearm = [elbow, 0, 0];
    // The hips drop as far as the longer leg is bent, so the feet stay on the snow.
    const thigh = -this.rig.bones.leftShin.pivot.y;
    const shin = this.rig.bones.leftThigh.pivot.y - thigh;
    const reach = (a: number, b: number) => thigh * Math.cos((a * Math.PI) / 180) + shin * Math.cos(((a + b) * Math.PI) / 180);
    const legs = Math.max(reach(thighL, shinL), reach(thighR, shinR));
    return { bob: Math.min(0, legs - thigh - shin), joints: j };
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
    // Up and over: the jump clip's tucked loop.
    return { ...clipPose('jumpLoop', t), bob: 0 };
  }

  /** The front crawl when moving, blended with treading water when still. */
  private swim(dt: number, m: Motion): Pose {
    const speed = Math.abs(m.forward);
    this.swimTime += dt * clamp(speed / 1.5, 0.7, 1.4);
    const crawl = smooth(clamp(speed / 1.2, 0, 1));
    const pose = mixPose(clipPose('swimIdle', this.time), clipPose('swim', this.swimTime), crawl);
    // At the surface a crawl lies with its back just under the water, where treading holds the head.
    const hip = this.rig.bones.torso.pivot.y;
    return { ...pose, bob: m.underwater ? 0 : crawl * (0.85 * this.rig.height - hip - 0.1) };
  }
}

// ---------------------------------------------------------------------------------------
// Keeping a tumbling body out of the ground.

/** World positions of a posed body's contact points, with the feet origin at `position`. */
export function posePoints(bones: Skeleton, pose: Pose, position: V3, orientation: Quat) {
  const frames = jointFrames(bones, pose);
  const out: V3[] = [];
  for (const j of joints) {
    const f = frames[j];
    for (const p of bones[j].points) out.push(position.add(orientation.rotate(f.origin.add(f.rotation.rotate(p)))));
  }
  return out;
}

/** How far to raise a body so no contact point is below the ground under it. */
export function groundLift(points: V3[], ground: (x: number, z: number) => number, clearance = 0.04) {
  let lift = 0;
  for (const p of points) lift = Math.max(lift, ground(p.x, p.z) + clearance - p.y);
  return lift;
}
