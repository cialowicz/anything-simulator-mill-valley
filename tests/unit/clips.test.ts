import { describe, expect, it } from 'vitest';
import { Animator, type Motion, type Pose } from '../../src/gameplay/animation';
import clipData from '../../src/gameplay/clips.json';
import { bodyRig, eulerQuat, jointFrames, joints, type Angles, type Joint } from '../../src/gameplay/ik';
import { Quat, V3 } from '../../src/physics/math';
import { heroLook, personModel } from '../../src/world/models';
// @ts-expect-error: a plain JavaScript build script.
import { poseAngles } from '../../scripts/retarget.mjs';

const rig = bodyRig(personModel(heroLook));
const dt = 1 / 60;
const still: Motion = { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: heroLook.height };
type Clip = { duration: number; loop: boolean; frames: number[][]; phase?: number };
const clips = clipData.clips as Record<string, Clip>;

const arr = (v: V3) => [v.x, v.y, v.z];
const columns = (q: Quat) => [arr(q.rotate(new V3(1, 0, 0))), arr(q.rotate(new V3(0, 1, 0))), arr(q.rotate(new V3(0, 0, 1)))];
const sameRotation = (a: Angles, b: Angles) => {
  const qa = eulerQuat(a),
    qb = eulerQuat(b);
  return Math.max(...[new V3(1, 0, 0), new V3(0, 1, 0), new V3(0, 0, 1)].map((v) => qa.rotate(v).sub(qb.rotate(v)).length()));
};

/** Our own posed skeleton, read the way the baker reads a source frame. */
function sourceFrame(pose: Pose) {
  const f = jointFrames(rig.bones, { ...pose, bob: 0 });
  const at = (j: Joint, p: V3) => arr(f[j].origin.add(f[j].rotation.rotate(p)));
  const thighLength = -rig.bones.leftShin.pivot.y;
  const pair = <T,>(l: T, r: T) => ({ left: l, right: r });
  return {
    hips: arr(f.leftThigh.origin.add(f.rightThigh.origin).scale(0.5)),
    pelvis: columns(f.torso.rotation),
    waist: arr(f.chest.origin),
    neck: arr(f.head.origin),
    head: columns(f.head.rotation),
    shoulder: pair(arr(f.leftUpperArm.origin), arr(f.rightUpperArm.origin)),
    elbow: pair(arr(f.leftForearm.origin), arr(f.rightForearm.origin)),
    wrist: pair(at('leftForearm', new V3(0, -rig.lower, 0)), at('rightForearm', new V3(0, -rig.lower, 0))),
    hip: pair(arr(f.leftThigh.origin), arr(f.rightThigh.origin)),
    knee: pair(at('leftThigh', new V3(0, -thighLength, 0)), at('rightThigh', new V3(0, -thighLength, 0))),
    ankle: pair(at('leftShin', new V3(0, -0.35, 0)), at('rightShin', new V3(0, -0.35, 0))),
    upperArm: pair(columns(f.leftUpperArm.rotation), columns(f.rightUpperArm.rotation)),
    thigh: pair(columns(f.leftThigh.rotation), columns(f.rightThigh.rotation)),
  };
}

const identity = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
// Our bones' own x axis is the hinge.
const twists = { leftArm: [1, 0, 0], rightArm: [1, 0, 0], leftLeg: [1, 0, 0], rightLeg: [1, 0, 0] };

describe('retargeting', () => {
  let seed = 11;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296) * 2 - 1;
  const randomPose = (straight: boolean): Pose => {
    const j = {} as Record<Joint, Angles>;
    j.torso = [random() * 30, random() * 30, random() * 15];
    j.chest = [random() * 25, random() * 35, random() * 15];
    j.head = [random() * 30, random() * 40, random() * 15];
    for (const side of ['left', 'right'] as const) {
      j[`${side}UpperArm`] = [random() * 80, random() * 40, random() * 60];
      j[`${side}Forearm`] = [straight ? 0 : 30 + Math.abs(random()) * 90, 0, 0];
      j[`${side}Thigh`] = [random() * 60, random() * 30, random() * 20];
      j[`${side}Shin`] = [straight ? 0 : -(30 + Math.abs(random()) * 80), 0, 0];
    }
    return { bob: 0, joints: j };
  };

  it('reads back the joint rotations of a posed body, bent or straight', () => {
    for (const straight of [false, true])
      for (let i = 0; i < 40; i++) {
        const pose = randomPose(straight);
        const { angles } = poseAngles(sourceFrame(pose), { torso: identity, chest: identity, head: identity }, twists);
        for (const j of joints) expect(sameRotation(angles[j], pose.joints[j])).toBeLessThan(0.009);
      }
  });
});

describe('baked clips', () => {
  const names = ['idle', 'talk', 'foldArms', 'phone', 'yes', 'no', 'walk', 'jog', 'sprint', 'jumpStart', 'jumpLoop', 'jumpLand', 'swim', 'swimIdle', 'sit', 'sitDown', 'standUp', 'hit', 'getUp', 'zombieWalk', 'zombieIdle'];

  it('has every clip at 30 frames a second, with hinges that bend the right way', () => {
    expect(clipData.fps).toBe(30);
    expect(clipData.joints).toEqual(joints);
    for (const name of names) {
      const c = clips[name];
      expect(c, name).toBeDefined();
      expect(c.frames.length).toBeGreaterThanOrEqual(Math.round(c.duration * 30));
      for (const f of c.frames) {
        expect(f.length).toBe(1 + joints.length * 3);
        for (const k of [joints.indexOf('leftShin'), joints.indexOf('rightShin')]) expect(f[1 + k * 3]).toBeLessThanOrEqual(0.05);
        for (const k of [joints.indexOf('leftForearm'), joints.indexOf('rightForearm')]) expect(f[1 + k * 3]).toBeGreaterThanOrEqual(-0.05);
      }
    }
  });

  it('ends each loop where it starts', () => {
    for (const [name, c] of Object.entries(clips))
      if (c.loop) {
        const first = c.frames[0],
          last = c.frames[c.frames.length - 1];
        for (let j = 0; j < joints.length; j++) {
          const a = first.slice(1 + j * 3, 4 + j * 3) as Angles,
            b = last.slice(1 + j * 3, 4 + j * 3) as Angles;
          expect(sameRotation(a, b), `${name} ${joints[j]}`).toBeLessThan(0.06);
        }
      }
  });

  it('walks with the legs in opposite phase and tucks the knees in the jump', () => {
    const thigh = (c: Clip, side: 'left' | 'right') => c.frames.map((f) => f[1 + joints.indexOf(`${side}Thigh`) * 3]);
    for (const name of ['walk', 'jog', 'sprint']) {
      const l = thigh(clips[name], 'left'),
        r = thigh(clips[name], 'right');
      const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
      const ml = mean(l),
        mr = mean(r);
      const cov = l.reduce((s, x, i) => s + (x - ml) * (r[i] - mr), 0);
      const sd = Math.sqrt(l.reduce((s, x) => s + (x - ml) ** 2, 0) * r.reduce((s, x) => s + (x - mr) ** 2, 0));
      expect(cov / sd, name).toBeLessThan(-0.5);
    }
    for (const f of clips.jumpLoop.frames) expect(f[1 + joints.indexOf('leftShin') * 3]).toBeLessThan(-60);
  });
});

describe('playing clips', () => {
  const run = (motion: Motion, seconds: number, animator = new Animator(rig, 3)) => {
    const poses: Pose[] = [];
    for (let t = 0; t < seconds; t += dt) poses.push(animator.update(dt, motion));
    return poses;
  };
  const soles = (pose: Pose) => {
    const f = jointFrames(rig.bones, pose);
    return (['leftShin', 'rightShin'] as const).map((s) => f[s].origin.add(f[s].rotation.rotate(rig.bones[s].points[1])).y);
  };

  it('strides at each clip pace for pedestrians, the hero walking and the hero running', () => {
    for (const [speed, clip] of [
      [1.3, 'walk'],
      [4.2, 'jog'],
      [7.5, 'sprint'],
    ] as const) {
      const thigh = run({ ...still, forward: speed }, 4)
        .slice(60)
        .map((p) => p.joints.leftThigh[0]);
      // Count full cycles by the thigh crossing its middle on the way forward.
      const mid = (Math.max(...thigh) + Math.min(...thigh)) / 2;
      const crossings: number[] = [];
      for (let i = 1; i < thigh.length; i++) if (thigh[i - 1] < mid && thigh[i] >= mid) crossings.push(i);
      const period = ((crossings[crossings.length - 1] - crossings[0]) / (crossings.length - 1)) * dt;
      const scale = heroLook.height / 1.75;
      expect(period, clip).toBeGreaterThan(clips[clip].duration * scale * 0.85);
      expect(period, clip).toBeLessThan(clips[clip].duration * scale * 1.15);
    }
  });

  it('keeps the lower foot on the ground standing, walking and running', () => {
    for (const speed of [0, 1.3, 4.2, 7.5])
      for (const pose of run({ ...still, forward: speed }, 3).slice(30)) expect(Math.abs(Math.min(...soles(pose)))).toBeLessThan(0.01);
  });

  it('swims flat when moving and treads water upright when still', () => {
    const crawl = run({ ...still, swimming: true, forward: 2 }, 2).at(-1)!;
    expect(crawl.joints.torso[0]).toBeLessThan(-60);
    const tread = run({ ...still, swimming: true }, 2).at(-1)!;
    expect(Math.abs(tread.joints.torso[0])).toBeLessThan(20);
    // At the surface the crawl rises to lie at the water line (where a treading swimmer's
    // shoulders are); diving it doesn't.
    expect(crawl.bob).toBeGreaterThan(0.3);
    expect(run({ ...still, swimming: true, underwater: true, forward: 2 }, 2).at(-1)!.bob).toBe(0);
  });

  it('walks a zombie hunched over', () => {
    for (const pose of run({ ...still, forward: 1, monster: 'zombie' }, 2).slice(30)) expect(pose.joints.torso[0] + pose.joints.chest[0]).toBeLessThan(-25);
  });
});
