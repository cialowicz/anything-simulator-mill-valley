import { describe, expect, it } from 'vitest';
import { AnimalAnimator, animalFrames, animalRig, footOf, leashPoints, legs, muzzleOf, styleOf, type AnimalMotion, type AnimalPose, type Leg } from '../../src/gameplay/animal-motion';
import { Animator, type Motion } from '../../src/gameplay/animation';
import { bodyRig, handPoint } from '../../src/gameplay/ik';
import { V3 } from '../../src/physics/math';
import { animalKinds, animalModel, heroLook, personModel, type AnimalKind } from '../../src/world/models';

const dt = 1 / 60;
const rigOf = (kind: AnimalKind) => animalRig(animalModel(kind));
const calm: AnimalMotion = { speed: 0 };

/** Runs an animator, moving the animal forward (-z) at the motion's speed; feet come back in world space. */
function run(kind: AnimalKind, motion: AnimalMotion | ((t: number) => AnimalMotion), seconds: number, seed = 1) {
  const rig = rigOf(kind);
  const a = new AnimalAnimator(rig, seed, styleOf(kind));
  const frames: { pose: AnimalPose; z: number; feet: Record<Leg, V3> }[] = [];
  let z = 0;
  for (let t = 0; t < seconds; t += dt) {
    const m = typeof motion === 'function' ? motion(t) : motion;
    z -= m.speed * dt;
    const pose = a.update(dt, m);
    const feet = Object.fromEntries(legs.map((leg) => [leg, footOf(rig, pose, leg).add(new V3(0, 0, z))])) as Record<Leg, V3>;
    frames.push({ pose, z, feet });
  }
  return { rig, frames };
}

describe('animal models with knees and hocks', () => {
  it('stands every animal on its feet with straight legs, with the joints in order', () => {
    for (const kind of animalKinds) {
      const rig = rigOf(kind);
      const straight: AnimalPose = new AnimalAnimator(rig, 1, styleOf(kind)).rest();
      for (const leg of legs) expect(Math.abs(footOf(rig, straight, leg).y)).toBeLessThan(0.01);
      const f = animalFrames(rig, straight);
      expect(f.frontLeftLower.origin.y).toBeLessThan(f.frontLeftUpper.origin.y);
      expect(muzzleOf(rig, straight).z).toBeLessThan(f.body.origin.z - rig.length * 0.4);
    }
  });
});

describe('planted feet', () => {
  for (const [kind, speed] of [
    ['golden', 1.3],
    ['golden', 3],
    ['coyote', 9],
    ['doe', 1],
    ['doe', 11],
    ['lion', 2],
    ['chestnut', 1.6],
    ['chestnut', 5],
    ['blaze', 15],
  ] as const)
    it(`${kind} at ${speed} m/s keeps each foot still on the ground, reached by its leg`, () => {
      const { rig, frames } = run(kind, { speed }, 4);
      const a = new AnimalAnimator(rig, 1, styleOf(kind));
      for (const leg of legs) {
        let planted: V3 | null = null;
        for (const f of frames.slice(60)) {
          const foot = f.feet[leg];
          if (foot.y < 0.01) {
            planted ??= foot;
            expect(Math.hypot(foot.x - planted.x, foot.z - planted.z)).toBeLessThan(0.03);
          } else planted = null;
        }
      }
      // IK reaches every target.
      for (const f of frames.slice(60, 120)) {
        const pose = a.update(dt, { speed });
        for (const leg of legs) expect(footOf(rig, pose, leg).sub(pose.targets![leg]).length()).toBeLessThan(0.01);
        for (const leg of legs) {
          const bend = pose.joints[`${leg}Lower`][0];
          if (leg.startsWith('front')) expect(bend).toBeLessThanOrEqual(0.01);
          else expect(bend).toBeGreaterThanOrEqual(-0.01);
        }
        void f;
      }
    });
});

describe('gaits', () => {
  const down = (frames: ReturnType<typeof run>['frames'], leg: Leg) => frames.map((f) => f.feet[leg].y < 0.01);
  it('walks with at least two feet down, lifting one at a time', () => {
    const { frames } = run('golden', { speed: 1 }, 4);
    for (let i = 60; i < frames.length; i++) {
      const planted = legs.filter((leg) => frames[i].feet[leg].y < 0.01).length;
      expect(planted).toBeGreaterThanOrEqual(2);
    }
    // Every foot gets lifted.
    for (const leg of legs) expect(down(frames.slice(60), leg).some((d) => !d)).toBe(true);
  });

  it('trots on diagonal pairs and gallops or bounds with the hind pair, then the front', () => {
    /** How often `b` is down while `a` is. */
    const withIt = (a: boolean[], b: boolean[]) => a.filter((v, i) => v && b[i]).length / Math.max(1, a.filter(Boolean).length);
    const trot = run('golden', { speed: 3 }, 4).frames.slice(60);
    expect(withIt(down(trot, 'frontLeft'), down(trot, 'backRight'))).toBeGreaterThan(0.85);
    expect(withIt(down(trot, 'frontLeft'), down(trot, 'frontRight'))).toBeLessThan(0.3);
    for (const [kind, speed] of [
      ['coyote', 9],
      ['doe', 11],
    ] as const) {
      const fast = run(kind, { speed, flee: kind === 'doe' }, 4).frames.slice(60);
      expect(withIt(down(fast, 'backLeft'), down(fast, 'backRight'))).toBeGreaterThan(0.5);
      expect(withIt(down(fast, 'frontLeft'), down(fast, 'frontRight'))).toBeGreaterThan(0.5);
      expect(withIt(down(fast, 'backLeft'), down(fast, 'frontLeft'))).toBeLessThan(0.2);
    }
  });

  it('speeds up from a stand to a gallop without snapping a joint', () => {
    // A snap is as big at any frame rate, while smooth motion halves its step at twice the rate.
    const largest = (rate: number) => {
      const a = new AnimalAnimator(rigOf('coyote'), 1, 'coyote');
      let last = a.update(1 / rate, calm),
        most = 0;
      for (let t = 0; t < 5; t += 1 / rate) {
        const pose = a.update(1 / rate, { speed: Math.min(10, t * 2.5) });
        for (const [j, angles] of Object.entries(pose.joints))
          for (let k = 0; k < 3; k++) most = Math.max(most, Math.abs(angles[k] - last.joints[j as keyof AnimalPose['joints']][k]));
        last = pose;
      }
      return most;
    };
    const at60 = largest(60),
      at120 = largest(120);
    expect(at60).toBeLessThan(40);
    expect(at120).toBeLessThan(at60 * 0.65);
  });
});

describe('behaviors', () => {
  const last = (kind: AnimalKind, m: AnimalMotion, seconds = 2) => {
    const r = run(kind, m, seconds);
    return { rig: r.rig, pose: r.frames.at(-1)!.pose, frames: r.frames };
  };

  it('grazes with the muzzle at the grass, and holds the head high when alarmed', () => {
    const graze = run('doe', { speed: 0, graze: true }, 12);
    const lowest = Math.min(...graze.frames.map((f) => muzzleOf(graze.rig, f.pose).y));
    expect(lowest).toBeLessThan(0.1);
    const alert = last('doe', { speed: 0, alert: true });
    const walking = last('doe', { speed: 1 });
    expect(muzzleOf(alert.rig, alert.pose).y).toBeGreaterThan(muzzleOf(walking.rig, walking.pose).y + 0.05);
  });

  it('grazes a horse with its muzzle at the grass, its head high when watching', () => {
    const graze = run('palomino', { speed: 0, graze: true }, 15);
    expect(Math.min(...graze.frames.map((f) => muzzleOf(graze.rig, f.pose).y))).toBeLessThan(0.1);
    const alert = last('palomino', { speed: 0, alert: true });
    const standing = last('palomino', { speed: 0 });
    expect(muzzleOf(alert.rig, alert.pose).y).toBeGreaterThan(muzzleOf(standing.rig, standing.pose).y + 0.1);
  });

  it('bucks a horse up at the front and then behind, without snapping a joint', () => {
    const { frames, rig } = run('blaze', { speed: 0, buck: true }, 3);
    const pitches = frames.map((f) => f.pose.body.pitch);
    expect(Math.max(...pitches)).toBeGreaterThan(15);
    expect(Math.min(...pitches)).toBeLessThan(-15);
    // Rearing lifts the forefeet well off the ground; kicking lifts the hind feet.
    expect(Math.max(...frames.map((f) => Math.min(f.feet.frontLeft.y, f.feet.frontRight.y)))).toBeGreaterThan(rig.hip * 0.2);
    expect(Math.max(...frames.map((f) => Math.min(f.feet.backLeft.y, f.feet.backRight.y)))).toBeGreaterThan(rig.hip * 0.15);
    for (let i = 1; i < frames.length; i++)
      for (const [j, angles] of Object.entries(frames[i].pose.joints))
        for (let k = 0; k < 3; k++) expect(Math.abs(angles[k] - frames[i - 1].pose.joints[j as keyof AnimalPose['joints']][k])).toBeLessThan(40);
  });

  it('raises a fleeing deer tail', () => {
    const calmTail = last('doe', { speed: 1 }).pose.joints.tail[0];
    const flagged = last('doe', { speed: 11, flee: true }).pose.joints.tail[0];
    // Tails lift with negative x.
    expect(flagged).toBeLessThan(calmTail - 30);
  });

  it('crouches a stalking lion and stretches a pouncing one', () => {
    const walk = last('lion', { speed: 2 });
    const stalk = last('lion', { speed: 2, stalk: true });
    expect(stalk.pose.body.height).toBeLessThan(walk.pose.body.height - walk.rig.hip * 0.15);
    const pounce = last('lion', { speed: 14, pounce: true }, 0.5);
    const nose = muzzleOf(pounce.rig, pounce.pose).z;
    expect(Math.min(footOf(pounce.rig, pounce.pose, 'frontLeft').z, footOf(pounce.rig, pounce.pose, 'frontRight').z)).toBeLessThan(nose);
  });

  it('wags, sniffs and sits like a dog', () => {
    const wag = run('golden', { speed: 1, wag: true }, 2).frames.map((f) => f.pose.joints.tail[1]);
    expect(Math.max(...wag) - Math.min(...wag)).toBeGreaterThan(30);
    const sniff = last('golden', { speed: 0, sniff: true });
    expect(muzzleOf(sniff.rig, sniff.pose).y).toBeLessThan(0.12);
    const sit = last('golden', { speed: 0, sit: true });
    expect(sit.pose.body.pitch).toBeGreaterThan(15);
    const f = animalFrames(sit.rig, sit.pose);
    expect(f.backLeftUpper.origin.y).toBeLessThan(f.frontLeftUpper.origin.y - 0.1);
  });

  it('lies on its side when knocked over, and rolls back up over half a second', () => {
    const rig = rigOf('doe');
    const a = new AnimalAnimator(rig, 1, 'deer');
    let pose = a.update(dt, calm);
    for (let t = 0; t < 1; t += dt) pose = a.update(dt, { speed: 0, down: true });
    expect(Math.abs(pose.body.roll)).toBeGreaterThan(70);
    const rolls: number[] = [];
    for (let t = 0; t < 0.7; t += dt) rolls.push(Math.abs(a.update(dt, calm).body.roll));
    expect(rolls[Math.round(0.25 / dt)]).toBeGreaterThan(10);
    expect(rolls[Math.round(0.25 / dt)]).toBeLessThan(75);
    expect(rolls.at(-1)!).toBeLessThan(2);
  });
});

describe('leashes', () => {
  it('puts the owner’s right hand at the leash', () => {
    const rig = bodyRig(personModel(heroLook));
    const a = new Animator(rig, 1);
    const motion: Motion = { forward: 1.3, side: 0, airborne: false, vy: 0, swimming: false, height: heroLook.height };
    for (const collar of [new V3(0.8, 0.5, 0.3), new V3(1.5, 0.4, -1.2), new V3(-0.6, 0.3, 1.5)]) {
      let pose = a.update(dt, { ...motion, leash: collar });
      for (let t = 0; t < 1; t += dt) pose = a.update(dt, { ...motion, leash: collar });
      expect(pose.leash).toBeDefined();
      expect(handPoint(rig, pose, 'right').sub(pose.leash!).length()).toBeLessThan(0.03);
    }
  });

  it('sags a slack leash above the ground and runs a taut one straight', () => {
    const hand = new V3(0, 0.85, 0);
    const slack = leashPoints(hand, new V3(2, 0.55, 0), 2.5, 0);
    expect(slack[0]).toEqual(hand);
    expect(slack.at(-1)!.sub(new V3(2, 0.55, 0)).length()).toBeLessThan(1e-9);
    const mid = slack[Math.floor(slack.length / 2)];
    expect(mid.y).toBeLessThan((0.85 + 0.55) / 2 - 0.2);
    for (const p of slack) expect(p.y).toBeGreaterThan(0.02);
    const length = slack.slice(1).reduce((s, p, i) => s + p.sub(slack[i]).length(), 0);
    expect(length).toBeGreaterThan(2.5 * 0.9);
    expect(length).toBeLessThan(2.5 * 1.08);
    const taut = leashPoints(hand, new V3(2.5, 0.85, 0), 2.5, 0);
    for (const p of taut) expect(Math.abs(p.y - 0.85)).toBeLessThan(0.01);
  });
});

it.each(['golden', 'lion', 'chestnut', 'doe'] as const)('%s counterbalances turns, then lets the tail settle', kind => {
  const arc = (sign: number) => run(kind, t => ({ speed: 2.2, yaw: sign * Math.min(t, 1) * 1.6 }), 3).frames;
  const left = arc(1), right = arc(-1);
  const spread = (i: number) => right[i].pose.joints.tail[1] - left[i].pose.joints.tail[1];
  expect(spread(55)).toBeGreaterThan(kind === 'doe' ? 2 : 10);
  expect(spread(64)).toBeGreaterThan(spread(55) * 0.45);
  expect(Math.abs(spread(175))).toBeLessThan(0.1);
});

it('curves the horse tail past the dock and broadens the thigh above the stifle', () => {
  const { tail, backLeftUpper } = animalModel('chestnut').parts;
  const sections = (p: number[]) => new Set(p.filter((_, i) => i % 3 === 1).map(y => y.toFixed(4))).size;
  expect(sections(backLeftUpper.mesh.positions)).toBeGreaterThanOrEqual(5);
  expect(sections(tail.mesh.positions)).toBe(5);
});

it('flares the base of the horse neck into the chest, tapering toward the poll', () => {
  const { neck } = animalModel('chestnut').parts;
  const p = neck.mesh.positions;
  const radius = (lo: number, hi: number) => Math.max(...p.filter((_, i) => i % 3 === 0 && p[i+1] >= lo && p[i+1] <= hi).map(Math.abs));
  expect(radius(-0.18, 0.12)).toBeGreaterThan(0.23);
  expect(radius(0.3, 0.49)).toBeGreaterThan(0.17);
  expect(radius(0.61, 0.8)).toBeLessThan(0.16);
});

it('reuses live foot targets and leash samples while independent snapshots stay intact', () => {
  const a = new AnimalAnimator(rigOf('coyote'));
  const pose = a.update(dt, calm);
  const foot = pose.targets!.backLeft;
  const moving = a.update(dt, { speed: 2, ground: () => 0.05 }, pose);
  expect(moving).toBe(pose);
  expect(moving.targets!.backLeft).toBe(foot);
  expect(a.update(dt, calm).targets!.backLeft).not.toBe(foot);
  const points = leashPoints(new V3(), new V3(1, 0, 0), 2, 0);
  const mid = points[4];
  expect(leashPoints(new V3(), new V3(2, 0, 0), 2, 0, 8, points)[4]).toBe(mid);
  expect(mid.x).toBe(1);
});
