import { describe, expect, it } from 'vitest';
import { Animator, groundLift, posePoints, skeleton, type Motion, type Pose } from '../../src/gameplay/animation';
import { Quat, V3 } from '../../src/physics/math';
import { heroLook, personModel } from '../../src/world/models';

const still: Motion = { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: 1.75 };
const dt = 1 / 60;

function cycle(motion: Motion, seconds = 3) {
  const a = new Animator();
  const poses: Pose[] = [];
  for (let t = 0; t < seconds; t += dt) poses.push(a.update(dt, motion));
  return poses;
}
const x = (pose: Pose, joint: keyof Pose['joints']) => pose.joints[joint][0];
const peak = (poses: Pose[], f: (p: Pose) => number) => Math.max(...poses.map((p) => Math.abs(f(p))));

describe('walk and run cycles', () => {
  it('swings the legs in opposite phase', () => {
    for (const p of cycle({ ...still, forward: 1.4 }).slice(30))
      expect(x(p, 'leftThigh') + x(p, 'rightThigh')).toBeCloseTo(0, 0);
  });

  it('bends knees only backward and elbows only forward in every state', () => {
    const states: Motion[] = [
      still,
      { ...still, forward: 1.4 },
      { ...still, forward: 7 },
      { ...still, forward: -1.4 },
      { ...still, airborne: true, vy: 3 },
      { ...still, airborne: true, vy: -12 },
      { ...still, swimming: true, forward: 2 },
    ];
    for (const m of states)
      for (const p of cycle(m)) {
        for (const knee of ['leftShin', 'rightShin'] as const) expect(x(p, knee)).toBeLessThanOrEqual(0.01);
        for (const elbow of ['leftForearm', 'rightForearm'] as const) expect(x(p, elbow)).toBeGreaterThanOrEqual(-0.01);
      }
  });

  it('runs with a wider stride, bent elbows and a forward lean', () => {
    const walk = cycle({ ...still, forward: 1.4 }),
      run = cycle({ ...still, forward: 7 });
    expect(peak(run, (p) => x(p, 'leftThigh'))).toBeGreaterThan(peak(walk, (p) => x(p, 'leftThigh')) * 1.3);
    expect(peak(run, (p) => x(p, 'leftForearm'))).toBeGreaterThan(peak(walk, (p) => x(p, 'leftForearm')) + 20);
    const lean = (poses: Pose[]) => poses.slice(30).reduce((s, p) => s + x(p, 'torso'), 0) / (poses.length - 30);
    expect(lean(run)).toBeLessThan(lean(walk) - 4);
    // The body bobs while moving.
    expect(peak(run, (p) => p.bob)).toBeGreaterThan(0.02);
  });

  it('stands nearly still when idle', () => {
    for (const p of cycle(still)) for (const angles of Object.values(p.joints)) for (const a of angles) expect(Math.abs(a)).toBeLessThan(12);
  });
});

describe('jumping, falling, swimming and tumbling', () => {
  it('tucks the knees in the air and squats on landing', () => {
    const a = new Animator();
    let air: Pose = a.update(dt, still);
    for (let i = 0; i < 20; i++) air = a.update(dt, { ...still, airborne: true, vy: 1 });
    expect(x(air, 'leftThigh')).toBeGreaterThan(20);
    expect(x(air, 'leftShin')).toBeLessThan(-30);
    const land = a.update(dt, still);
    expect(land.bob).toBeLessThan(-0.03);
    let later = land;
    for (let i = 0; i < 40; i++) later = a.update(dt, still);
    expect(Math.abs(later.bob)).toBeLessThan(0.01);
  });

  it('flails the arms in a long fall', () => {
    const fall = cycle({ ...still, airborne: true, vy: -12 }, 1);
    expect(peak(fall, (p) => p.joints.leftUpperArm[2])).toBeGreaterThan(50);
  });

  it('curls up for a tuck and flails for a ragdoll', () => {
    const tuck = cycle({ ...still, tumble: { mode: 'tuck', energy: 1, seed: 1 } }, 0.5).at(-1)!;
    expect(x(tuck, 'leftThigh')).toBeGreaterThan(80);
    expect(x(tuck, 'leftShin')).toBeLessThan(-90);
    const flop = cycle({ ...still, tumble: { mode: 'flop', energy: 1, seed: 1 } }, 1);
    const spread = Math.max(...flop.map((p) => p.joints.leftUpperArm[2])) - Math.min(...flop.map((p) => p.joints.leftUpperArm[2]));
    expect(spread).toBeGreaterThan(40);
    // Getting up blends back toward standing.
    const a = new Animator();
    a.update(dt, { ...still, tumble: { mode: 'tuck', energy: 0, seed: 1 } });
    const half = a.update(dt, { ...still, getUp: 0.5 });
    const done = a.update(dt, { ...still, getUp: 1 });
    expect(x(half, 'leftThigh')).toBeGreaterThan(x(done, 'leftThigh'));
  });

  it('strokes with the arms while swimming', () => {
    const swim = cycle({ ...still, swimming: true, forward: 1.5 });
    expect(peak(swim, (p) => x(p, 'leftUpperArm'))).toBeGreaterThan(60);
  });
});

describe('keeping a tumbling body out of the ground', () => {
  const bones = skeleton(personModel(heroLook));
  const standing = new Animator().update(dt, still);
  const lowest = (points: V3[]) => Math.min(...points.map((p) => p.y));

  it('places a standing body from its soles to the top of its head', () => {
    const points = posePoints(bones, standing, new V3(0, 0, 0), new Quat(0, 0, 0, 1));
    expect(lowest(points)).toBeGreaterThan(-0.05);
    expect(lowest(points)).toBeLessThan(0.08);
    expect(Math.max(...points.map((p) => p.y))).toBeGreaterThan(heroLook.height - 0.25);
    expect(groundLift(points, () => 0)).toBeLessThan(0.06);
  });

  it('follows the joints: a thigh raised forward puts the foot out in front', () => {
    const kick: Pose = { ...standing, joints: { ...standing.joints, leftThigh: [90, 0, 0], leftShin: [0, 0, 0] } };
    const points = posePoints(bones, kick, new V3(0, 0, 0), new Quat(0, 0, 0, 1));
    expect(Math.min(...points.map((p) => p.z))).toBeLessThan(-0.6);
  });

  it('lifts a body lying on its back until every limb clears the ground', () => {
    const onBack = Quat.axisAngle(new V3(1, 0, 0), -Math.PI / 2);
    const sunk = posePoints(bones, standing, new V3(0, -0.85, 0), onBack);
    const lift = groundLift(sunk, () => 0);
    expect(lift).toBeGreaterThan(0.5);
    const raised = sunk.map((p) => new V3(p.x, p.y + lift, p.z));
    expect(lowest(raised)).toBeGreaterThanOrEqual(-1e-6);
    // On a slope, each point is checked against the ground beneath it.
    const slope = (x: number, z: number) => z * 0.3;
    const lifted = groundLift(sunk, slope);
    for (const p of sunk) expect(p.y + lifted).toBeGreaterThanOrEqual(slope(p.x, p.z) - 1e-6);
  });
});

describe('holding weapons', () => {
  const walking: Motion = { ...still, forward: 1.4 };
  const held = (hold: NonNullable<Motion['hold']>, motion = walking, seconds = 0.5) => cycle({ ...motion, hold }, seconds).at(-1)!;

  it('raises the arms forward to aim, following the aim up and down, while the legs keep walking', () => {
    const level = held({ weapon: 'pistol', pitch: 0, swing: -1, recoil: 0 });
    expect(x(level, 'rightUpperArm')).toBeGreaterThan(70);
    expect(x(level, 'leftUpperArm')).toBeGreaterThan(60);
    const up = held({ weapon: 'pistol', pitch: 0.5, swing: -1, recoil: 0 });
    expect(x(up, 'rightUpperArm')).toBeGreaterThan(x(level, 'rightUpperArm') + 20);
    const legs = cycle({ ...walking, hold: { weapon: 'long', pitch: 0, swing: -1, recoil: 0 } }).map((p) => x(p, 'leftThigh'));
    expect(Math.max(...legs) - Math.min(...legs)).toBeGreaterThan(20);
  });

  it('rests the bat on the shoulder, then swings it across the body', () => {
    const rest = held({ weapon: 'bat', pitch: 0, swing: -1, recoil: 0 }, still);
    const start = held({ weapon: 'bat', pitch: 0, swing: 0.05, recoil: 0 }, still);
    const end = held({ weapon: 'bat', pitch: 0, swing: 0.95, recoil: 0 }, still);
    expect(x(rest, 'rightUpperArm')).toBeGreaterThan(100);
    expect(start.joints.torso[1]).toBeGreaterThan(end.joints.torso[1] + 40);
    expect(x(end, 'rightUpperArm')).toBeLessThan(x(start, 'rightUpperArm'));
  });

  it('kicks the arms up a little with recoil', () => {
    const calm = held({ weapon: 'long', pitch: 0, swing: -1, recoil: 0 }, still);
    const kick = held({ weapon: 'long', pitch: 0, swing: -1, recoil: 1 }, still);
    expect(x(kick, 'rightUpperArm')).toBeGreaterThan(x(calm, 'rightUpperArm') + 5);
  });
});

describe('monster gaits', () => {
  it('reaches forward like a zombie, hunches like a runner, and hangs heavy arms like a brute', () => {
    const zombie = cycle({ ...still, forward: 1, monster: 'zombie' }, 0.5).at(-1)!;
    expect(x(zombie, 'leftUpperArm')).toBeGreaterThan(70);
    expect(x(zombie, 'rightUpperArm')).toBeGreaterThan(70);
    const runner = cycle({ ...still, forward: 6, monster: 'runner' }, 0.5).at(-1)!;
    expect(x(runner, 'torso')).toBeLessThan(-25);
    const brute = cycle({ ...still, forward: 2, monster: 'brute' }, 0.5).at(-1)!;
    expect(Math.abs(brute.joints.leftUpperArm[2])).toBeGreaterThan(15);
  });
});
