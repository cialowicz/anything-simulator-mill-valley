import { describe, expect, it } from 'vitest';
import { Animator, groundLift, posePoints, punchReach, punchTime, skeleton, slashTime, type Motion, type Pose, type Posture } from '../../src/gameplay/animation';
import { bodyRig, eulerOf, eulerQuat, handPoint, jointFrames, propFrame, solveArm, type BodyRig } from '../../src/gameplay/ik';
import type { WeaponId } from '../../src/gameplay/weapons';
import { Quat, V3 } from '../../src/physics/math';
import { heroLook, personModel, weaponGrips } from '../../src/world/models';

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
    for (const forward of [1.4, 4.2, 7.5]) {
      const poses = cycle({ ...still, forward }).slice(30);
      const l = poses.map((p) => x(p, 'leftThigh')),
        r = poses.map((p) => x(p, 'rightThigh'));
      const mean = (v: number[]) => v.reduce((s, a) => s + a, 0) / v.length;
      const ml = mean(l),
        mr = mean(r);
      const cov = l.reduce((s, a, i) => s + (a - ml) * (r[i] - mr), 0);
      const sd = Math.sqrt(l.reduce((s, a) => s + (a - ml) ** 2, 0) * r.reduce((s, a) => s + (a - mr) ** 2, 0));
      expect(cov / sd).toBeLessThan(-0.5);
    }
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
      { ...still, forward: 1.4, hold: { weapon: 'pistol', pitch: 0.4, swing: -1, recoil: 0 } },
      { ...still, hold: { weapon: 'rifle', pitch: -0.5, swing: -1, recoil: 1 } },
      { ...still, hold: { weapon: 'bat', pitch: 0, swing: 0.5, recoil: 0 } },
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

  it('stands loosely when idle, never frozen, and out of step with others', () => {
    const idle = cycle(still, 10);
    for (const p of idle) for (const angles of Object.values(p.joints)) for (const a of angles) expect(Math.abs(a)).toBeLessThan(25);
    const head = idle.map((p) => p.joints.head[1]);
    expect(Math.max(...head) - Math.min(...head)).toBeGreaterThan(4);
    const other = new Animator(undefined, 7);
    let theirs: Pose = other.update(dt, still);
    for (let t = dt; t < 5; t += dt) theirs = other.update(dt, still);
    const mine = idle[Math.round(5 / dt) - 1];
    const differ = Object.keys(mine.joints).some((j) =>
      mine.joints[j as keyof Pose['joints']].some((a, k) => Math.abs(a - theirs.joints[j as keyof Pose['joints']][k]) > 2),
    );
    expect(differ).toBe(true);
  });

  it('keeps the head steadier than the torso and rolls the shoulders while walking', () => {
    const walk = cycle({ ...still, forward: 1.4 }).slice(60);
    const range = (f: (p: Pose) => number) => Math.max(...walk.map(f)) - Math.min(...walk.map(f));
    const shoulders = range((p) => p.joints.torso[1] + p.joints.chest[1]);
    expect(shoulders).toBeGreaterThan(5);
    expect(range((p) => p.joints.torso[1] + p.joints.chest[1] + p.joints.head[1])).toBeLessThan(shoulders * 0.6);
    expect(range((p) => p.joints.torso[2] + p.joints.chest[2])).toBeGreaterThan(2);
  });

  it('turns the shoulders against the hips while walking', () => {
    for (const forward of [1.4, 4.2]) {
      const walk = cycle({ ...still, forward }).slice(60);
      const hips = walk.map((p) => p.joints.torso[1]),
        chest = walk.map((p) => p.joints.chest[1]);
      const mean = (v: number[]) => v.reduce((s, a) => s + a, 0) / v.length;
      const mh = mean(hips),
        mc = mean(chest);
      const cov = hips.reduce((s, a, i) => s + (a - mh) * (chest[i] - mc), 0);
      expect(cov, `${forward} m/s`).toBeLessThan(0);
    }
  });

  it('stoops a senior forward', () => {
    const lean = (senior: boolean) => {
      const a = new Animator(bodyRig(personModel({ ...heroLook, senior, hair: 0xd9d9d6 })), 4);
      let pose = a.update(dt, still);
      for (let t = 0; t < 2; t += dt) pose = a.update(dt, still);
      return pose.joints.torso[0] + pose.joints.chest[0];
    };
    expect(lean(true)).toBeLessThan(lean(false) - 4);
  });

  it('bends into a steep climb, with a hand on each thigh', () => {
    const rig = bodyRig(personModel(heroLook));
    const walk = (climb: number) => {
      const a = new Animator(rig, 4);
      const poses: Pose[] = [];
      for (let t = 0; t < 3; t += dt) poses.push(a.update(dt, { ...still, forward: 3, climb }));
      return poses.slice(90);
    };
    const lean = (p: Pose) => p.joints.torso[0] + p.joints.chest[0];
    const up = walk(1),
      flat = walk(0);
    const mean = (v: number[]) => v.reduce((s, a) => s + a, 0) / v.length;
    expect(mean(up.map(lean))).toBeLessThan(mean(flat.map(lean)) - 20);
    for (const p of up) {
      const f = jointFrames(rig.bones, p);
      for (const side of ['left', 'right'] as const) {
        const palm = f[`${side}Forearm`].origin.add(f[`${side}Forearm`].rotation.rotate(new V3(0, -rig.lower, 0)));
        const thigh = f[`${side}Thigh`].rotation.unrotate(palm.sub(f[`${side}Thigh`].origin));
        // Along the thigh, above the knee, on the front of it.
        expect(thigh.y).toBeLessThan(-0.1);
        expect(thigh.y).toBeGreaterThan(-0.45);
        expect(Math.abs(thigh.x)).toBeLessThan(0.15);
      }
    }
  });

  it('steps sideways when strafing', () => {
    const strafe = cycle({ ...still, side: 1.4 }).slice(60);
    const z = strafe.map((p) => p.joints.leftThigh[2]);
    expect(Math.max(...z) - Math.min(...z)).toBeGreaterThan(15);
  });

  it('leads a turn with the head', () => {
    const turning = (rate: number) => {
      const a = new Animator();
      let pose = a.update(dt, { ...still, yaw: 0 });
      for (let t = dt; t < 0.5; t += dt) pose = a.update(dt, { ...still, yaw: rate * t });
      return pose.joints.head[1];
    };
    expect(turning(2)).toBeGreaterThan(5);
    expect(turning(-2)).toBeLessThan(-5);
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

  it("draws a rag doll's pose as it is, without a weapon, and gets up from it", () => {
    const doll = cycle({ ...still }, 0.1).at(-1)!;
    doll.joints.leftThigh = [95, 0, -20];
    doll.joints.leftShin = [-70, 0, 0];
    doll.joints.rightUpperArm = [10, 0, 120];
    const a = new Animator();
    let pose = a.update(dt, { ...still, ragdoll: doll });
    for (let t = 0; t < 0.3; t += dt) pose = a.update(dt, { ...still, ragdoll: doll, hold: { weapon: 'pistol', pitch: 0, swing: -1, recoil: 0 } });
    expect(pose.joints.leftThigh).toEqual(doll.joints.leftThigh);
    expect(pose.joints.rightUpperArm).toEqual(doll.joints.rightUpperArm);
    expect(pose.prop).toBeUndefined();
    const rising = a.update(dt, { ...still, getUp: 0.05 });
    expect(x(rising, 'leftThigh')).toBeGreaterThan(70);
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
    const slope = (_x: number, z: number) => z * 0.3;
    const lifted = groundLift(sunk, slope);
    for (const p of sunk) expect(p.y + lifted).toBeGreaterThanOrEqual(slope(p.x, p.z) - 1e-6);
  });
});

describe('arm IK', () => {
  const S = new V3(0.2, 1.3, 0),
    upper = 0.3,
    lower = 0.28;
  const reach = (sol: ReturnType<typeof solveArm>) => {
    const r = eulerQuat(sol.upperArm);
    const elbow = S.add(r.rotate(new V3(0, -upper, 0)));
    return { elbow, hand: elbow.add(r.multiply(eulerQuat(sol.forearm)).rotate(new V3(0, -lower, 0))) };
  };

  it('reaches a reachable target with the elbow toward its pole, bending only forward', () => {
    const targets = [new V3(0.1, 1.2, -0.45), new V3(0.3, 1.6, -0.2), new V3(-0.1, 1.0, -0.3), new V3(0.4, 1.1, 0.1), new V3(0.2, 1.0, -0.05)];
    const poles = [new V3(0.3, -1, 0), new V3(1, -0.3, 0.2), new V3(-0.2, -1, 0.3)];
    for (const t of targets)
      for (const pole of poles) {
        const sol = solveArm(S, t, pole, upper, lower);
        const { elbow, hand } = reach(sol);
        expect(hand.sub(t).length()).toBeLessThan(1e-3);
        expect(sol.forearm[0]).toBeGreaterThanOrEqual(0);
        expect(sol.forearm[1]).toBe(0);
        expect(sol.forearm[2]).toBe(0);
        const line = t.sub(S).normalize();
        expect(elbow.sub(S).reject(line).dot(pole.reject(line))).toBeGreaterThan(0);
      }
  });

  it('points a straight arm at a target out of reach', () => {
    const t = new V3(0.9, 1.5, -0.6);
    const sol = solveArm(S, t, new V3(0, -1, 0), upper, lower);
    const { hand } = reach(sol);
    const along = S.addScaled(t.sub(S).normalize(), upper + lower);
    expect(hand.sub(along).length()).toBeLessThan(1e-3);
    expect(sol.forearm[0]).toBeLessThan(1);
  });

  it('turns rotations back into Euler angles in the order PlayCanvas uses', () => {
    let seed = 3;
    const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296) * 2 - 1;
    const probes = [new V3(1, 0, 0), new V3(0, 1, 0), new V3(0, 0, 1)];
    for (let i = 0; i < 200; i++) {
      const q = eulerQuat([random() * 179, random() * 89, random() * 179]);
      const back = eulerQuat(eulerOf(q));
      for (const v of probes) expect(back.rotate(v).sub(q.rotate(v)).length()).toBeLessThan(1e-6);
    }
    // Straight up or down the y angle has no unique split, but the rotation still holds.
    for (const y of [90, -90]) {
      const q = eulerQuat([30, y, -40]);
      for (const v of probes) expect(eulerQuat(eulerOf(q)).rotate(v).sub(q.rotate(v)).length()).toBeLessThan(1e-6);
    }
  });
});

describe('holding weapons', () => {
  const walking: Motion = { ...still, forward: 1.4 };
  const rigs = new Map<number, BodyRig>();
  const rigFor = (height: number) => rigs.get(height) ?? rigs.set(height, bodyRig(personModel({ ...heroLook, height }))).get(height)!;
  const held = (rig: BodyRig, hold: NonNullable<Motion['hold']>, motion: Motion = still, seconds = 0.6) => {
    const a = new Animator(rig, 1);
    let pose = a.update(dt, { ...motion, hold });
    for (let t = dt; t < seconds; t += dt) pose = a.update(dt, { ...motion, hold });
    return pose;
  };
  const aim = (weapon: WeaponId, pitch = 0, recoil = 0) => ({ weapon, pitch, swing: -1, recoil });
  const on = (rig: BodyRig, pose: Pose) => {
    const prop = propFrame(rig, pose)!;
    return (p: readonly number[]) => prop.origin.add(prop.rotation.rotate(new V3(p[0], p[1], p[2])));
  };
  const toSegment = (p: V3, a: V3, b: V3) => {
    const ab = b.sub(a);
    const t = Math.max(0, Math.min(1, p.sub(a).dot(ab) / ab.dot(ab)));
    return p.sub(a.addScaled(ab, t)).length();
  };
  const degrees = (a: V3, b: V3) => (Math.acos(Math.max(-1, Math.min(1, a.normalize().dot(b.normalize())))) * 180) / Math.PI;

  it('puts both hands on each gun and points it along the aim, for any size and stride', () => {
    for (const weapon of ['pistol', 'shotgun', 'rifle'] as const)
      for (const height of [1.3, 1.62, 1.95])
        for (const pitch of [-0.6, 0, 0.6])
          for (const motion of [still, walking]) {
            const rig = rigFor(height);
            const pose = held(rig, aim(weapon, pitch), motion);
            const at = on(rig, pose);
            const g = weaponGrips[weapon];
            expect(handPoint(rig, pose, 'right').sub(at(g.right)).length()).toBeLessThan(0.01);
            expect(toSegment(handPoint(rig, pose, 'left'), at(g.right), at(g.left))).toBeLessThan(0.03);
            const dir = at(g.muzzle).sub(at([g.muzzle[0], g.muzzle[1], g.muzzle[2] + 0.1]));
            expect(degrees(dir, new V3(0, Math.sin(pitch), -Math.cos(pitch)))).toBeLessThan(3);
          }
  });

  it('shoulders the long guns with the left shoulder forward', () => {
    const rig = rigFor(heroLook.height);
    for (const weapon of ['shotgun', 'rifle'] as const) {
      const pose = held(rig, aim(weapon));
      const frames = jointFrames(rig.bones, pose);
      const butt = on(rig, pose)(weaponGrips[weapon].butt!);
      expect(butt.sub(frames.rightUpperArm.origin).length()).toBeLessThan(0.08);
      expect(frames.leftUpperArm.origin.z).toBeLessThan(frames.rightUpperArm.origin.z - 0.05);
    }
  });

  it('raises the muzzle to aim up, and kicks the gun back and up with recoil', () => {
    const rig = rigFor(heroLook.height);
    for (const weapon of ['pistol', 'shotgun', 'rifle'] as const) {
      const muzzle = weaponGrips[weapon].muzzle;
      expect(on(rig, held(rig, aim(weapon, 0.5)))(muzzle).y).toBeGreaterThan(on(rig, held(rig, aim(weapon, 0)))(muzzle).y + 0.1);
      const calm = propFrame(rig, held(rig, aim(weapon, 0, 0)))!,
        kick = propFrame(rig, held(rig, aim(weapon, 0, 1)))!;
      expect(kick.origin.z).toBeGreaterThan(calm.origin.z + 0.02);
      expect(kick.rotation.rotate(new V3(0, 0, -1)).y).toBeGreaterThan(calm.rotation.rotate(new V3(0, 0, -1)).y + 0.05);
    }
  });

  it('rests the bat over the shoulder in both hands, then swings it from right to left', () => {
    const rig = rigFor(heroLook.height);
    const g = weaponGrips.bat;
    const rest = held(rig, aim('bat'));
    const at = on(rig, rest);
    const up = at(g.muzzle).sub(at(g.right)).normalize();
    expect(up.y).toBeGreaterThan(0.4);
    expect(up.z).toBeGreaterThan(0);
    expect(handPoint(rig, rest, 'right').sub(at(g.right)).length()).toBeLessThan(0.01);
    expect(handPoint(rig, rest, 'left').sub(at(g.left)).length()).toBeLessThan(0.03);
    // Swing over 0.45 s, as the game does.
    const a = new Animator(rig, 1);
    for (let t = 0; t < 0.5; t += dt) a.update(dt, { ...still, hold: aim('bat') });
    const tips: V3[] = [],
      yaws: number[] = [];
    for (let t = 0; t < 0.45; t += dt) {
      const pose = a.update(dt, { ...still, hold: { weapon: 'bat', pitch: 0, swing: t / 0.45, recoil: 0 } });
      tips.push(on(rig, pose)(g.muzzle));
      yaws.push(pose.joints.torso[1] + pose.joints.chest[1]);
    }
    const at_ = (f: number) => tips[Math.floor(f * (tips.length - 1))];
    expect(at_(0.2).x).toBeGreaterThan(0.2);
    expect(Math.min(...tips.map((p) => p.z))).toBeLessThan(-0.5);
    expect(at_(0.8).x).toBeLessThan(-0.2);
    expect(yaws[yaws.length - 1]).toBeGreaterThan(yaws[Math.floor(yaws.length * 0.2)] + 40);
  });

  it('keeps walking under a held gun', () => {
    const legs = cycle({ ...walking, hold: aim('shotgun') }).map((p) => x(p, 'leftThigh'));
    expect(Math.max(...legs) - Math.min(...legs)).toBeGreaterThan(20);
  });

  it('dips the gun and brings the left hand down to the magazine to reload, then back', () => {
    const rig = rigFor(heroLook.height);
    for (const weapon of ['pistol', 'shotgun', 'rifle'] as const) {
      const g = weaponGrips[weapon];
      const ready = held(rig, aim(weapon));
      const mid = held(rig, { ...aim(weapon), reload: 0.5 });
      const done = held(rig, { ...aim(weapon), reload: 0.999 });
      const muzzleY = (pose: Pose) => on(rig, pose)(g.muzzle).y;
      // The muzzle drops well below where it aims, and comes back up by the end.
      expect(muzzleY(mid)).toBeLessThan(muzzleY(ready) - 0.1);
      expect(Math.abs(muzzleY(done) - muzzleY(ready))).toBeLessThan(0.02);
      // The right hand keeps the grip; the left leaves its grip for the magazine, under the gun.
      expect(handPoint(rig, mid, 'right').sub(on(rig, mid)(g.right)).length()).toBeLessThan(0.01);
      const left = handPoint(rig, mid, 'left');
      expect(left.sub(on(rig, mid)(g.left)).length()).toBeGreaterThan(0.05);
      expect(left.y).toBeLessThan(on(rig, mid)(g.right).y);
    }
  });

  it('raises the gun toward the eye to aim down the sights', () => {
    const rig = rigFor(heroLook.height);
    for (const weapon of ['pistol', 'shotgun', 'rifle'] as const) {
      const g = weaponGrips[weapon];
      const hip = held(rig, aim(weapon));
      const sights = held(rig, { ...aim(weapon), aim: true });
      const eye = (pose: Pose) => jointFrames(rig.bones, pose).head.origin.add(new V3(0, 0.08, 0));
      const gap = (pose: Pose) => {
        const at = on(rig, pose);
        // How far the eye is from the line along the gun's top, back from the muzzle.
        const a = at(g.muzzle),
          d = at([g.right[0], g.muzzle[1], g.right[2]]).sub(a).normalize();
        const v = eye(pose).sub(a);
        return v.sub(d.scale(v.dot(d))).length();
      };
      expect(gap(sights)).toBeLessThan(gap(hip) - 0.04);
      // Still pointing along the aim, with both hands on.
      const at = on(rig, sights);
      expect(handPoint(rig, sights, 'right').sub(at(g.right)).length()).toBeLessThan(0.01);
      expect(toSegment(handPoint(rig, sights, 'left'), at(g.right), at(g.left))).toBeLessThan(0.03);
    }
  });
});

describe('smooth changes', () => {
  it('never snaps a limb more than 15 degrees in a frame', () => {
    const a = new Animator(bodyRig(personModel(heroLook)), 2);
    const walking: Motion = { ...still, forward: 1.4 };
    const script: [Motion, number][] = [
      [walking, 1],
      [{ ...walking, hold: { weapon: 'pistol', pitch: 0.2, swing: -1, recoil: 0 } }, 1],
      [{ ...walking, hold: { weapon: 'shotgun', pitch: 0.2, swing: -1, recoil: 0 } }, 1],
      [walking, 1],
      [{ ...still, hold: { weapon: 'bat', pitch: 0, swing: -1, recoil: 0 } }, 1],
      [still, 0.5],
      [{ ...still, airborne: true, vy: 3 }, 0.5],
      [still, 0.5],
    ];
    let last: Pose | null = null;
    const limbs = ['leftUpperArm', 'leftForearm', 'rightUpperArm', 'rightForearm', 'leftThigh', 'leftShin', 'rightThigh', 'rightShin', 'torso', 'head'] as const;
    for (const [motion, seconds] of script)
      for (let t = 0; t < seconds; t += dt) {
        const pose = a.update(dt, motion);
        if (last) for (const j of limbs) for (let k = 0; k < 3; k++) expect(Math.abs(pose.joints[j][k] - last.joints[j][k])).toBeLessThan(15);
        last = pose;
      }
  });
});

describe('gestures', () => {
  const rig = bodyRig(personModel(heroLook));
  const me: Motion = { ...still, height: heroLook.height };
  const run = (m: Partial<Motion>, seconds = 1.2, seed = 2) => {
    const a = new Animator(rig, seed);
    const out: Pose[] = [];
    for (let t = 0; t < seconds; t += dt) out.push(a.update(dt, { ...me, ...m }));
    return out;
  };
  const lookYaw = (p: Pose) => p.joints.torso[1] + p.joints.chest[1] + p.joints.head[1];

  it('turns the head toward what it watches, within 70 degrees', () => {
    const right = run({ lookAt: new V3(3, 1.5, -1) }).at(-1)!;
    const left = run({ lookAt: new V3(-3, 1.5, -1) }).at(-1)!;
    expect(lookYaw(right)).toBeLessThan(-20);
    expect(lookYaw(left)).toBeGreaterThan(20);
    const behind = run({ lookAt: new V3(1, 1.5, 4) }).at(-1)!;
    expect(Math.abs(behind.joints.head[1])).toBeLessThanOrEqual(70.01);
  });

  it('waves with the right hand up and moving', () => {
    const wave = run({ gesture: 'wave' }, 1.5).slice(30);
    const hands = wave.map((p) => handPoint(rig, p, 'right'));
    for (const h of hands) expect(h.y).toBeGreaterThan(heroLook.height);
    const xs = hands.map((h) => h.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(0.08);
  });

  it('puts both hands up, or cowers with the hands by the head', () => {
    const up = run({ gesture: 'handsUp' }).at(-1)!;
    for (const side of ['left', 'right'] as const) expect(handPoint(rig, up, side).y).toBeGreaterThan(heroLook.height);
    const standing = jointFrames(rig.bones, run({}).at(-1)!).head.origin.y;
    const cower = run({ gesture: 'cower' }).at(-1)!;
    const head = jointFrames(rig.bones, cower).head.origin;
    expect(head.y).toBeLessThan(standing * 0.75);
    for (const side of ['left', 'right'] as const) expect(handPoint(rig, cower, side).sub(head).length()).toBeLessThan(0.3);
  });

  it('hangs under a canopy with both hands up on the toggles, and brings a hand down as its toggle is pulled (specs/54-steerable-canopy.md)', () => {
    const hanging = { airborne: true, vy: -4.5 };
    const up = run({ ...hanging, canopy: { left: 0, right: 0 } }).at(-1)!;
    for (const side of ['left', 'right'] as const) expect(handPoint(rig, up, side).y).toBeGreaterThan(heroLook.height);
    // Not flailing as in a long fall, though sinking fast in a dive.
    const dive = run({ ...hanging, vy: -9, canopy: { left: 0, right: 0 } }, 1);
    const ys = dive.slice(30).map((p) => handPoint(rig, p, 'left').y);
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(0.01);
    const right = run({ ...hanging, canopy: { left: 0, right: 1 } }).at(-1)!;
    const shoulder = jointFrames(rig.bones, right).rightUpperArm.origin;
    expect(handPoint(rig, right, 'right').y).toBeLessThan(shoulder.y);
    expect(handPoint(rig, right, 'left').y).toBeGreaterThan(heroLook.height);
  });

  it('tucks on a zip line: knees drawn up toward the chest as the tuck comes in (specs/55-muir-woods.md#riding)', () => {
    const hanging = { airborne: true, vy: 0 };
    const upright = run({ ...hanging, canopy: { left: 0.08, right: 0.08 } }).at(-1)!;
    const tucked = run({ ...hanging, canopy: { left: 0.08, right: 0.08 }, tuck: 1 }).at(-1)!;
    const knee = (p: typeof upright, side: 'left' | 'right') => jointFrames(rig.bones, p)[`${side}Shin`].origin;
    for (const side of ['left', 'right'] as const) expect(knee(tucked, side).y - knee(upright, side).y).toBeGreaterThan(0.25);
    // Hands stay up on the strap.
    for (const side of ['left', 'right'] as const) expect(handPoint(rig, tucked, side).y).toBeGreaterThan(heroLook.height);
  });

  it('points the right arm out straight ahead, and cheers with both fists pumping overhead', () => {
    const point = run({ gesture: 'point' }).at(-1)!;
    const shoulder = jointFrames(rig.bones, point).rightUpperArm.origin;
    const hand = handPoint(rig, point, 'right');
    // Out in front at about shoulder height, the arm nearly straight.
    expect(hand.z).toBeLessThan(shoulder.z - 0.45);
    expect(Math.abs(hand.y - shoulder.y)).toBeLessThan(0.2);
    const cheer = run({ gesture: 'cheer' }, 1.5).slice(30);
    for (const p of cheer) for (const side of ['left', 'right'] as const) expect(handPoint(rig, p, side).y).toBeGreaterThan(heroLook.height * 0.92);
    const ys = cheer.map((p) => handPoint(rig, p, 'right').y);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(0.06);
  });

  it('holds binoculars up to the eyes in both hands', () => {
    const pose = run({ gesture: 'binoculars' }).at(-1)!;
    const head = jointFrames(rig.bones, pose).head.origin;
    for (const side of ['left', 'right'] as const) {
      const hand = handPoint(rig, pose, side);
      expect(hand.sub(head).length()).toBeLessThan(0.25);
      // In front of the face.
      expect(hand.z).toBeLessThan(head.z - 0.05);
    }
    // The binoculars ride in the right hand, in front of the eyes.
    const prop = propFrame(rig, pose)!;
    expect(prop.origin.sub(head).length()).toBeLessThan(0.25);
  });

  it('talks with the arms while the legs stand as at rest', () => {
    const talk = run({ gesture: 'talk' }, 3, 5).slice(30);
    const idle = run({}, 3, 5).slice(30);
    const range = (poses: Pose[], f: (p: Pose) => number) => Math.max(...poses.map(f)) - Math.min(...poses.map(f));
    expect(range(talk, (p) => p.joints.leftForearm[0] + p.joints.rightForearm[0])).toBeGreaterThan(10);
    talk.forEach((p, i) => expect(p.joints.leftThigh[0]).toBeCloseTo(idle[i].joints.leftThigh[0], 3));
  });

  // The crowd round the festive trees (specs/48-seasons.md#people-around-them).
  it('holds a cup at the chest, now and then lifting it to the mouth', () => {
    const sip = run({ gesture: 'sip' }, 12).slice(30);
    const chest = (p: Pose) => jointFrames(rig.bones, p).chest.origin;
    const head = (p: Pose) => jointFrames(rig.bones, p).head.origin;
    let lifted = 0;
    for (const p of sip) {
      const cup = propFrame(rig, p)!;
      expect(cup).not.toBeNull();
      // In front of the body, between the chest and the chin.
      expect(cup.origin.z).toBeLessThan(chest(p).z - 0.1);
      expect(cup.origin.y).toBeGreaterThan(chest(p).y - 0.35);
      expect(cup.origin.y).toBeLessThan(head(p).y + 0.15);
      // Held upright: the cup's up stays within 25° of the world's.
      expect(cup.rotation.rotate(new V3(0, 1, 0)).y).toBeGreaterThan(Math.cos((25 * Math.PI) / 180));
      if (cup.origin.sub(head(p)).length() < 0.2) lifted++;
    }
    // A sip now and then, not all the time.
    expect(lifted).toBeGreaterThan(10);
    expect(lifted).toBeLessThan(sip.length / 2);
  });

  it('sings from a songbook held open in both hands, swaying in time', () => {
    const sing = run({ gesture: 'sing' }, 4).slice(30);
    const chest = (p: Pose) => jointFrames(rig.bones, p).chest.origin;
    for (const p of sing) {
      const l = handPoint(rig, p, 'left'),
        r = handPoint(rig, p, 'right');
      expect(l.sub(r).length()).toBeLessThan(0.4);
      expect(l.z).toBeLessThan(chest(p).z - 0.15);
      expect(Math.abs(r.y - chest(p).y)).toBeLessThan(0.3);
      expect(propFrame(rig, p)).not.toBeNull();
    }
    const sway = sing.map((p) => p.joints.chest[2]);
    expect(Math.max(...sway) - Math.min(...sway)).toBeGreaterThan(4);
  });

  it('sits with the thighs about level', () => {
    const sit = run({ sitting: true }, 1.5).at(-1)!;
    for (const thigh of ['leftThigh', 'rightThigh'] as const) {
      expect(sit.joints[thigh][0]).toBeGreaterThan(70);
      expect(sit.joints[thigh][0]).toBeLessThan(110);
    }
  });
});

describe('monster gaits', () => {
  it('shambles hunched like a zombie, hunches like a runner, and hangs heavy arms like a brute', () => {
    const zombie = cycle({ ...still, forward: 1, monster: 'zombie' }, 0.5).at(-1)!;
    expect(x(zombie, 'torso') + x(zombie, 'chest')).toBeLessThan(-25);
    const runner = cycle({ ...still, forward: 6, monster: 'runner' }, 0.5).at(-1)!;
    expect(x(runner, 'torso')).toBeLessThan(-25);
    const brute = cycle({ ...still, forward: 2, monster: 'brute' }, 0.5).at(-1)!;
    expect(Math.abs(brute.joints.leftUpperArm[2])).toBeGreaterThan(15);
  });

  it('raises a brute’s fists over its head as it winds up, and throws a zombie’s shoulders back as it flinches', () => {
    const up = cycle({ ...still, forward: 0, monster: 'brute', windup: 0.8 }, 0.5).at(-1)!;
    expect(x(up, 'leftUpperArm')).toBeGreaterThan(140);
    expect(x(up, 'rightUpperArm')).toBeGreaterThan(140);
    const calm = cycle({ ...still, forward: 0, monster: 'zombie' }, 0.5).at(-1)!;
    const hit = cycle({ ...still, forward: 0, monster: 'zombie', flinch: 1 }, 0.5).at(-1)!;
    expect(x(hit, 'torso')).toBeGreaterThan(x(calm, 'torso') + 15);
  });
});

describe('punching', () => {
  const rig = bodyRig(personModel(heroLook));
  /** The pose `t` of the way through a punch, after standing a moment. */
  const at = (hand: 'left' | 'right', t: number) => {
    const a = new Animator(rig);
    for (let s = 0; s < 0.5; s += dt) a.update(dt, still);
    let pose = a.update(dt, { ...still, punch: { hand, t: 0 } });
    for (let s = dt; s <= t * punchTime + 1e-9; s += dt) pose = a.update(dt, { ...still, punch: { hand, t: s / punchTime } });
    return pose;
  };

  it('jabs the throwing fist straight out in front and keeps the other up on guard', () => {
    for (const hand of ['right', 'left'] as const) {
      const other = hand === 'right' ? 'left' : 'right';
      const out = at(hand, 0.3);
      const fist = handPoint(rig, out, hand),
        guard = handPoint(rig, out, other);
      const reach = rig.upper + rig.lower;
      // Forward is -z: the jab reaches most of an arm out, at about shoulder height.
      expect(-fist.z).toBeGreaterThan(reach * 0.75);
      expect(fist.y).toBeGreaterThan(heroLook.height * 0.7);
      // The guard hand stays close in front of the face.
      expect(-guard.z).toBeLessThan(0.45);
      expect(guard.y).toBeGreaterThan(heroLook.height * 0.75);
      // Back on guard at the end.
      expect(-handPoint(rig, at(hand, 0.95), hand).z).toBeLessThan(0.5);
    }
  });

  it('turns the shoulders into the punch', () => {
    expect(at('right', 0.3).joints.chest[1]).toBeGreaterThan(5);
    expect(at('left', 0.3).joints.chest[1]).toBeLessThan(-5);
  });

  it('reaches out fast and comes back slower', () => {
    expect(punchReach(0)).toBe(0);
    expect(punchReach(0.3)).toBeCloseTo(1, 5);
    expect(punchReach(1)).toBe(0);
    expect(punchReach(0.15)).toBeGreaterThan(punchReach(0.65));
  });
});

describe("Wolfclaw's slashes", () => {
  const look = { ...heroLook, suit: 'wolfclaw' as const };
  const rig = bodyRig(personModel(look));
  const height = personModel(look).height;
  /** The pose `t` of the way through a swipe or jab, after standing a moment. */
  const at = (move: 'swipe' | 'jab', hand: 'left' | 'right', t: number) => {
    const a = new Animator(rig);
    for (let s = 0; s < 0.5; s += dt) a.update(dt, { ...still, height });
    let pose = a.update(dt, { ...still, height, slash: { move, hand, t: 0 } });
    for (let s = dt; s <= t * slashTime + 1e-9; s += dt) pose = a.update(dt, { ...still, height, slash: { move, hand, t: s / slashTime } });
    return pose;
  };

  it('swipes from high and out to the side, down and across the front, lunging onto that foot', () => {
    for (const [hand, sign] of [['right', 1], ['left', -1]] as const) {
      const wound = handPoint(rig, at('swipe', hand, 0.22), hand);
      const cut = handPoint(rig, at('swipe', hand, 0.55), hand);
      // Out on its own side and up high, then across to the other side, lower and in front.
      expect(wound.x * sign).toBeGreaterThan(0.25);
      expect(cut.x * sign).toBeLessThan(0);
      expect(wound.y).toBeGreaterThan(cut.y + 0.2);
      expect(-cut.z).toBeGreaterThan(0.3);
      // The shoulders turn through the cut, and the front knee bends into the lunge.
      expect(at('swipe', hand, 0.55).joints.chest[1] * sign).toBeGreaterThan(15);
      const lunge = at('swipe', hand, 0.4);
      expect(lunge.joints[`${hand}Thigh`][0]).toBeGreaterThan(20);
      expect(lunge.joints[`${hand}Shin`][0]).toBeLessThan(-20);
    }
  });

  it('jabs straight out from the shoulder, unlike a punch from the guard, and back', () => {
    for (const hand of ['right', 'left'] as const) {
      const other = hand === 'right' ? 'left' : 'right';
      const out = at('jab', hand, 0.33);
      const reach = rig.upper + rig.lower;
      expect(-handPoint(rig, out, hand).z).toBeGreaterThan(reach * 0.85);
      // The other hand up on guard.
      expect(handPoint(rig, out, other).y).toBeGreaterThan(height * 0.72);
      expect(-handPoint(rig, at('jab', hand, 0.98), hand).z).toBeLessThan(0.5);
    }
  });
});

describe('the pistol while riding', () => {
  const rig = bodyRig(personModel(heroLook));
  const seated = (posture: Posture, hold?: Motion['hold']) => {
    const a = new Animator(rig, 1);
    let pose!: Pose;
    for (let i = 0; i < 60; i++) pose = a.update(1 / 60, { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: 1.75, riding: { posture, pedal: 0 }, hold });
    return pose;
  };
  const hand = (pose: Pose, side: 'left' | 'right') => {
    const f = jointFrames(rig.bones, pose)[`${side}Forearm`];
    return f.origin.add(f.rotation.rotate(new V3(0, -rig.lower, 0)));
  };
  /** Which way the barrel points, in the body frame. */
  const barrel = (pose: Pose) => {
    const f = jointFrames(rig.bones, pose).rightForearm;
    return f.rotation.multiply(pose.prop!.rotation).rotate(new V3(0, 0, -1));
  };

  it('points along the aim in every posture, the other hand staying on the bars', () => {
    for (const posture of ['bicycle', 'scooter', 'dirt', 'sport', 'cruiser', 'astride'] as const) {
      const empty = seated(posture);
      for (const [turn, pitch] of [[0, 0], [Math.PI / 2, 0], [-Math.PI / 2, 0], [2.4, 0.3], [-2.4, -0.4], [0, 0.5]]) {
        const pose = seated(posture, { weapon: 'pistol', pitch, turn, swing: -1, recoil: 0 });
        const want = new V3(-Math.sin(turn) * Math.cos(pitch), Math.sin(pitch), -Math.cos(turn) * Math.cos(pitch));
        expect(barrel(pose).dot(want), `${posture} ${turn} ${pitch}`).toBeGreaterThan(0.98);
        expect(hand(pose, 'left').sub(hand(empty, 'left')).length(), `${posture} ${turn} left hand`).toBeLessThan(0.08);
        // The gun hand is out from the shoulder, not buried in the body.
        expect(hand(pose, 'right').sub(hand(empty, 'right')).length(), `${posture} ${turn} right hand`).toBeGreaterThan(0.05);
      }
    }
  });

  it('leaves two-handed weapons undrawn', () => {
    expect(seated('sport', { weapon: 'rifle', pitch: 0, swing: -1, recoil: 0 }).prop).toBeUndefined();
  });
});

it('absorbs a harder landing through the knees and shoulders, then returns to the same stance', () => {
  const land = (vy: number) => {
    const a = new Animator();
    for (let i = 0; i < 20; i++) a.update(dt, { ...still, airborne: true, vy });
    return Array.from({ length: 60 }, () => a.update(dt, still).joints);
  };
  const drop = land(-11), hop = land(-2);
  expect(drop[9].leftShin[0]).toBeLessThan(hop[9].leftShin[0] - 6);
  expect(drop[9].rightUpperArm[2]).toBeGreaterThan(hop[9].rightUpperArm[2] + 4);
  expect(drop[59]).toEqual(hop[59]);
});
