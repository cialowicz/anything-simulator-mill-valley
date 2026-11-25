import { describe, expect, it } from 'vitest';
import { Quat, V3 } from '../../src/physics/math';
import { flatWorld } from '../../src/physics/world';
import { Ragdoll, dollPose, dollRig, type DollMover } from '../../src/gameplay/ragdoll';
import { jointFrames, joints, type Joint } from '../../src/gameplay/ik';
import type { Pose } from '../../src/gameplay/animation';

const dt = 1 / 60;
const flat = flatWorld();

function run(doll: Ragdoll, seconds: number, world = flat, movers: DollMover[] = [], each?: () => void) {
  for (let t = 0; t < seconds && !doll.settled; t += dt) {
    doll.step(dt, world, movers);
    each?.();
  }
}

const p = (doll: Ragdoll, name: Parameters<Ragdoll['point']>[0]) => doll.point(name);

describe('the rag doll', () => {
  it('falls over from standing and comes to rest lying, above the ground', () => {
    const doll = Ragdoll.standing(1.75, new V3(0, 0, 0), 0.3);
    doll.setVelocity(new V3(0.5, 0, 0));
    let lowest = Infinity;
    run(doll, 8, flat, [], () => {
      for (const q of doll.points()) lowest = Math.min(lowest, q.y);
    });
    expect(doll.settled).toBe(true);
    expect(doll.time).toBeLessThanOrEqual(7 + dt);
    expect(p(doll, 'pelvis').y).toBeLessThan(0.4);
    expect(lowest).toBeGreaterThan(-0.02);
  });

  it('keeps every bone its length through a hard tumble', () => {
    const doll = Ragdoll.standing(1.75, new V3(0, 0, 0), 0);
    doll.setVelocity(new V3(14, 4, -3), new V3(3, 6, -2));
    run(doll, 8);
    for (const b of doll.bones()) expect(Math.abs(b.length / b.rest - 1)).toBeLessThan(0.03);
  });

  it('settles on its back or front, not propped on one side', () => {
    for (const [vx, vz, spin] of [
      [14, -2, 0.4],
      [-6, 9, 1.3],
      [3, 12, 2.9],
      [0, -15, 4.1],
    ]) {
      const doll = Ragdoll.standing(1.75, new V3(0, 0, 0), spin);
      doll.setVelocity(new V3(vx, 3, vz), new V3(Math.sin(spin), Math.cos(spin * 1.7), Math.sin(spin * 2.3)).scale(4));
      run(doll, 8);
      expect(doll.settled).toBe(true);
      const q = doll.orientation();
      expect(Math.abs(q.rotate(new V3(0, 1, 0)).y)).toBeLessThan(Math.sin((20 * Math.PI) / 180) + 0.01);
      expect(Math.abs(q.rotate(new V3(1, 0, 0)).y)).toBeLessThan(Math.sin((20 * Math.PI) / 180) + 0.01);
    }
  });

  it('never goes into a wall', () => {
    const world = flatWorld({ boxes: [[-3, -14, 3, -12, 4]] });
    const doll = Ragdoll.standing(1.75, new V3(0, 0, -6), 0);
    doll.setVelocity(new V3(0, 2, -15));
    run(doll, 8, world, [], () => {
      for (const q of doll.points()) if (q.y < 4 && Math.abs(q.x) < 3) expect(q.z).toBeGreaterThan(-12 - 0.01);
    });
  });

  it('slides to a stop on flat ground', () => {
    const doll = Ragdoll.standing(1.75, new V3(0, 0, 0), 0);
    doll.setVelocity(new V3(20, 0, 0));
    run(doll, 8);
    expect(doll.settled).toBe(true);
    expect(p(doll, 'pelvis').x).toBeLessThan(40);
    expect(p(doll, 'pelvis').x).toBeGreaterThan(5);
  });

  it('flips over when a car sweeps its legs', () => {
    const doll = Ragdoll.standing(1.75, new V3(0, 0, 0), 0);
    doll.launch(new V3(0, 0, -15), { vehicle: true, away: new V3(1, 0, 0) });
    let tilt = 0;
    for (let t = 0; t < 0.45; t += dt) {
      doll.step(dt, flat);
      const up = p(doll, 'head').sub(p(doll, 'pelvis')).normalize();
      tilt = Math.max(tilt, Math.acos(up.y));
    }
    expect(tilt).toBeGreaterThan(Math.PI / 4);
    // It flies ahead of the car that hit it.
    expect(p(doll, 'pelvis').z).toBeLessThan(-15 * 0.45);
  });

  it('is shoved out of the way by a car driving through it', () => {
    const doll = Ragdoll.standing(1.75, new V3(0, 0, 0), 0);
    run(doll, 8);
    expect(doll.settled).toBe(true);
    let z = 6;
    const car = (): DollMover => ({ circles: [{ x: 0, z, radius: 1, y0: 0.15, y1: 1.4 }], velocity: new V3(0, 0, -8) });
    for (let t = 0; t < 1.5; t += dt) {
      z -= 8 * dt;
      const m = car();
      doll.step(dt, flat, [m]);
      // Limbs flat on the road pass under the car's floor; the rest is shoved aside.
      for (const q of doll.points()) {
        if (q.y > 1.4 || q.y < 0.15) continue;
        expect(Math.hypot(q.x - 0, q.z - z)).toBeGreaterThan(1 - 0.02);
      }
    }
  });

  it('keeps knees from folding flat and bends drawn knees and elbows the right way', () => {
    for (const seed of [0.2, 1.1, 2.5, 3.3]) {
      const doll = Ragdoll.standing(1.75, new V3(0, 0, 0), seed);
      doll.setVelocity(new V3(10 * Math.cos(seed), 5, 10 * Math.sin(seed)), new V3(Math.sin(seed * 3), 2, Math.cos(seed * 5)).scale(5));
      const leg = p(doll, 'hipL').sub(p(doll, 'kneeL')).length() + p(doll, 'kneeL').sub(p(doll, 'footL')).length();
      run(doll, 8, flat, [], () => {
        for (const side of ['L', 'R'] as const)
          expect(p(doll, `hip${side}`).sub(p(doll, `foot${side}`)).length()).toBeGreaterThan(0.4 * leg - 0.01);
        const pose = dollPose(doll);
        expect(pose.joints.leftShin[0]).toBeLessThanOrEqual(0);
        expect(pose.joints.rightShin[0]).toBeLessThanOrEqual(0);
        expect(pose.joints.leftForearm[0]).toBeGreaterThanOrEqual(0);
        expect(pose.joints.rightForearm[0]).toBeGreaterThanOrEqual(0);
      });
    }
  });

  it('turns back into the pose it was made from', () => {
    const rig = dollRig(1.75);
    const j = Object.fromEntries(joints.map((n) => [n, [0, 0, 0]])) as Pose['joints'];
    j.chest = [10, 25, -5];
    j.head = [-20, 30, 0];
    j.leftUpperArm = [40, 10, -30];
    j.leftForearm = [70, 0, 0];
    j.rightUpperArm = [-30, 0, 50];
    j.rightForearm = [20, 0, 0];
    j.leftThigh = [60, 0, -10];
    j.leftShin = [-80, 0, 0];
    j.rightThigh = [-20, 0, 15];
    j.rightShin = [-10, 0, 0];
    const pose: Pose = { bob: 0, joints: j };
    const at = new V3(3, 1, -2),
      turn = Quat.fromYawPitchRoll(0.7, 0.4, -0.3);
    const doll = Ragdoll.fromPose(rig.bones, pose, at, turn);
    const back = dollPose(doll);
    const world = (q: Pose, place: V3, rot: Quat) => {
      const f = jointFrames(rig.bones, q);
      const out = {} as Record<string, V3>;
      const end = (name: Joint) => f[name].origin.add(f[name].rotation.rotate(rig.bones[name].points[1]));
      for (const name of ['leftForearm', 'rightForearm', 'leftShin', 'rightShin', 'head'] as Joint[]) {
        out[name] = place.add(rot.rotate(f[name].origin));
        out[name + ':end'] = place.add(rot.rotate(end(name)));
      }
      return out;
    };
    const want = world(pose, at, turn);
    // The doll is placed by its pelvis and turn.
    const hip = rig.bones.torso.pivot;
    const root = doll.center.sub(doll.orientation().rotate(hip));
    const got = world(back, root, doll.orientation());
    for (const k of Object.keys(want)) expect(got[k].sub(want[k]).length()).toBeLessThan(0.02);
  });

  it('jolts again when hit after settling', () => {
    const doll = Ragdoll.standing(1.75, new V3(0, 0, 0), 0);
    run(doll, 8);
    expect(doll.settled).toBe(true);
    const x = doll.center.x;
    doll.kick(new V3(4, 1, 0), doll.point('spine'));
    expect(doll.settled).toBe(false);
    run(doll, 1);
    expect(doll.center.x).toBeGreaterThan(x + 0.2);
  });
});
