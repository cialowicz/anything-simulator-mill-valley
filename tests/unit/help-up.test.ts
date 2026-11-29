import { describe, expect, it } from 'vitest';
import { HelpUp, helpRules, type DownedFriend } from '../../src/gameplay/help-up';
import { healthRules } from '../../src/gameplay/simulation';
import { Animator, posePoints, skeleton, type Motion } from '../../src/gameplay/animation';
import { bodyRig, handPoint, jointFrames } from '../../src/gameplay/ik';
import { heroLook, personModel } from '../../src/world/models';
import { Quat, V3 } from '../../src/physics/math';
import { touchPrompt } from '../../src/controls/touch-layout';
import { dt, hold, testGame } from './helpers';

/** A game with help-up wired as co-op would: `friends` are the others lying down, `coop` whether anyone could come. */
function setup(friends: DownedFriend[] = [], coop = true) {
  const game = testGame({}, []);
  game.resume();
  const sent: string[] = [];
  const list = { friends };
  game.helpUp = new HelpUp(game, (id) => sent.push(id), () => list.friends, () => coop);
  return { game, sent, list, help: game.helpUp };
}

const leo = (x: number, z: number, y = 0.15): DownedFriend => ({ id: 'p2', name: 'Leo', x, y, z });

/** Knocks the player out where they stand, falling as a rag doll. */
function knockOut(game: ReturnType<typeof testGame>) {
  game.hurt(500, true);
  expect(game.knockedOut).toBeGreaterThan(0);
  // Out cold on foot, you fall where you stand.
  expect(game.walker.tumble?.doll).toBeDefined();
}

describe('staying down for a friend in co-op', () => {
  it('waits for help in co-op, but wakes downtown after the usual 3 s otherwise', () => {
    const { game } = setup([], true);
    knockOut(game);
    expect(game.knockedOut).toBeCloseTo(helpRules.wait, 3);
    hold(game, [], healthRules.knockout + 0.5);
    expect(game.knockedOut).toBeGreaterThan(0);
    hold(game, [], helpRules.wait);
    expect(game.knockedOut).toBe(0);
    expect(game.health).toBe(healthRules.max);

    const alone = setup([], false).game;
    knockOut(alone);
    expect(alone.knockedOut).toBeCloseTo(healthRules.knockout, 3);
  });

  // A friend can't help a swimmer up, so a knockout in the water waited 30 s for nothing.
  it('doesn’t wait for a friend when knocked out in the water', () => {
    const { game } = setup([], true);
    Object.assign(game.walker, { swimming: true });
    game.hurt(500, true);
    expect(game.knockedOut).toBeCloseTo(healthRules.knockout, 3);
    expect(game.helpUp!.waiting()).toBe(false);
  });

  it('wakes downtown at once on Space after the first second', () => {
    const { game } = setup();
    game.walker.x = 30;
    knockOut(game);
    hold(game, ['Space'], 0.5);
    expect(game.knockedOut).toBeGreaterThan(0);
    hold(game, [], 0.6);
    hold(game, ['Space'], 2 * dt);
    expect(game.knockedOut).toBe(0);
    expect(Math.hypot(game.walker.x - game.layout.start.x, game.walker.z - game.layout.start.z)).toBeLessThan(13);
  });

  it('says so at once while waiting, with no "Knocked out!" notice over it; a plain knockout still has one', () => {
    const { game, help } = setup();
    knockOut(game);
    expect(help.waiting()).toBe(true);
    // The HUD shows the waiting prompt whenever there's no notice.
    expect(game.notice).toBe('');
    const alone = setup([], false).game;
    knockOut(alone);
    expect(alone.notice).toBe('Knocked out!');
  });

  it('says how long is left and how to give up while waiting', () => {
    const { game, help } = setup();
    knockOut(game);
    hold(game, [], 4);
    expect(help.waiting()).toBe(true);
    expect(help.waitLeft()).toBeCloseTo(helpRules.wait - 4, 0);
  });
});

describe('helping a friend up', () => {
  it('offers a friend lying within reach, not one too far away or a step above', () => {
    const { game, list, help } = setup();
    const w = game.walker;
    list.friends = [leo(w.x + 1.5, w.z)];
    expect(help.offer()?.name).toBe('Leo');
    list.friends = [leo(w.x + helpRules.reach + 0.5, w.z)];
    expect(help.offer()).toBeNull();
    list.friends = [leo(w.x + 1, w.z, w.y + 3)];
    expect(help.offer()).toBeNull();
  });

  it('is not offered from a vehicle, while you are down, or already helping', () => {
    const { game, list, help } = setup();
    list.friends = [leo(game.walker.x + 1, game.walker.z)];
    game.tumble(new V3(0, 0, 0), 'flop');
    expect(help.offer()).toBeNull();
  });

  it('E bends down to them: you face them, tell them, and hold still until you have pulled them up', () => {
    const { game, sent, list, help } = setup();
    const w = game.walker;
    const start = { x: w.x, z: w.z };
    list.friends = [leo(w.x + 1.5, w.z)];
    game.interact();
    expect(sent).toEqual(['p2']);
    expect(help.helping?.id).toBe('p2');
    // Facing east, toward them: heading -π/2 faces +x.
    expect(Math.cos(w.yaw + Math.PI / 2)).toBeGreaterThan(0.99);
    expect(help.offer()).toBeNull();
    hold(game, ['KeyW'], helpRules.time / 2);
    expect(Math.hypot(w.x - start.x, w.z - start.z)).toBeLessThan(0.01);
    expect(w.help).toBeGreaterThan(0.4);
    expect(w.help).toBeLessThan(0.6);
    // Pressing E again doesn't start over or send again.
    game.interact();
    expect(sent).toHaveLength(1);
    hold(game, ['KeyW'], helpRules.time / 2 + 0.1);
    expect(help.helping).toBeNull();
    expect(w.help).toBeUndefined();
    hold(game, ['KeyW'], 0.5);
    expect(Math.hypot(w.x - start.x, w.z - start.z)).toBeGreaterThan(0.3);
  });

  it('stops helping if you are knocked over yourself', () => {
    const { game, list, help } = setup();
    list.friends = [leo(game.walker.x + 1, game.walker.z)];
    game.interact();
    hold(game, [], 0.3);
    game.tumble(new V3(4, 2, 0), 'flop');
    hold(game, [], dt);
    expect(help.helping).toBeNull();
  });

  it('helps ahead of a car door that is just as close', () => {
    // The Maluch parks beside the start, its door within reach.
    const game = testGame();
    game.resume();
    expect(game.nearby()).toBe('maluch');
    const sent: string[] = [];
    game.helpUp = new HelpUp(game, (id) => sent.push(id), () => [leo(game.walker.x + 1, game.walker.z)], () => true);
    game.interact();
    expect(sent).toEqual(['p2']);
    expect(game.mode).toBe('foot');
  });
});

describe('being helped up', () => {
  it('a knocked-out player rises where they lie, facing the helper, with half health', () => {
    const { game, help } = setup();
    game.walker.x = 30;
    knockOut(game);
    hold(game, [], 4);
    const at = { x: game.walker.x, z: game.walker.z };
    help.helped('Leo', { x: at.x, z: at.z - 1.5 });
    // Not until the helper's hands reach theirs.
    hold(game, [], helpRules.grasp - 0.1);
    expect(game.knockedOut).toBeGreaterThan(0);
    hold(game, [], 0.2);
    expect(game.knockedOut).toBe(0);
    expect(game.health).toBeGreaterThanOrEqual(helpRules.health);
    expect(game.walker.getUp).toBeLessThan(0.3);
    expect(game.walker.helpedUp).toBe(true);
    expect(game.notice).toContain('Leo');
    // Facing north, toward the helper.
    expect(Math.cos(game.walker.yaw)).toBeGreaterThan(0.99);
    hold(game, [], helpRules.rise + 0.1);
    expect(game.walker.getUp).toBe(1);
    expect(game.walker.helpedUp).toBeFalsy();
    // Up where they were, not downtown.
    expect(Math.hypot(game.walker.x - at.x, game.walker.z - at.z)).toBeLessThan(0.5);
    // And they can walk again.
    const before = game.walker.z;
    hold(game, ['KeyW'], 0.5);
    expect(game.walker.z).toBeLessThan(before - 0.3);
  });

  it('takes a slower, helped rise than getting up alone', () => {
    const { game, help } = setup();
    knockOut(game);
    hold(game, [], 2);
    help.helped('Leo', { x: game.walker.x + 1, z: game.walker.z });
    hold(game, [], helpRules.grasp + 0.05 + 1);
    expect(game.walker.getUp).toBeLessThan(1);
  });

  it('a friend on the ground who is not knocked out gets up with help too', () => {
    const { game, help } = setup();
    game.tumble(new V3(0, 0, 0), 'flop');
    hold(game, [], 0.5);
    const health = game.health;
    help.helped('Leo', { x: game.walker.x + 1, z: game.walker.z });
    hold(game, [], helpRules.grasp + 0.1);
    expect(game.walker.tumble).toBeNull();
    expect(game.walker.helpedUp).toBe(true);
    expect(game.health).toBe(health);
  });

  it('ignores help when already standing, or still flying through the air', () => {
    const { game, help } = setup();
    help.helped('Leo', { x: game.walker.x + 1, z: game.walker.z });
    hold(game, [], helpRules.grasp + 0.1);
    expect(game.walker.helpedUp).toBeFalsy();
    expect(game.walker.getUp).toBe(1);
    game.tumble(new V3(12, 6, 0), 'flop');
    help.helped('Leo', { x: game.walker.x + 1, z: game.walker.z });
    hold(game, [], dt);
    expect(game.walker.tumble).not.toBeNull();
  });
});

describe('the animation', () => {
  const rig = bodyRig(personModel(heroLook));
  const bones = skeleton(personModel(heroLook));
  const still: Motion = { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: 1.75 };
  const at = (t: number, motion: Partial<Motion> = {}) => {
    const a = new Animator(rig);
    let pose = a.update(dt, still);
    for (let s = 0; s <= t * helpRules.time; s += dt) pose = a.update(dt, { ...still, ...motion, help: Math.min(1, s / helpRules.time) });
    return pose;
  };
  const graspAt = (helpRules.grasp + 0.05) / helpRules.time;

  it('bends down with both hands low in front, where a friend lies', () => {
    const standing = at(0);
    const down = at(graspAt);
    for (const side of ['left', 'right'] as const) {
      const hand = handPoint(rig, down, side);
      expect(hand.y).toBeLessThan(0.6);
      expect(hand.z).toBeLessThan(-0.4);
      expect(handPoint(rig, standing, side).z).toBeGreaterThan(-0.25);
    }
    // Bent at the hips and knees, the torso tipped forward.
    expect(down.joints.torso[0]).toBeLessThan(-25);
    expect(down.joints.leftShin[0]).toBeLessThan(-60);
  });

  it('keeps the feet on the ground while bent down', () => {
    const points = posePoints(bones, at(graspAt), new V3(0, 0, 0), new Quat(0, 0, 0, 1));
    const lowest = Math.min(...points.map((p) => p.y));
    expect(lowest).toBeGreaterThan(-0.06);
    expect(lowest).toBeLessThan(0.08);
  });

  it('pulls up and straightens, ending standing', () => {
    const down = at(graspAt);
    const pulling = at(0.85);
    expect(handPoint(rig, pulling, 'right').y).toBeGreaterThan(handPoint(rig, down, 'right').y + 0.2);
    const end = at(0.999);
    expect(Math.abs(end.joints.torso[0])).toBeLessThan(10);
  });

  it('lowers any weapon while helping', () => {
    const hold = { weapon: 'pistol' as const, pitch: 0, swing: -1, recoil: 0 };
    expect(at(graspAt, { hold }).prop).toBeUndefined();
  });

  it('a friend being helped up reaches up to the helper as they rise', () => {
    const toward = new V3(0, 0.5, -0.85).normalize();
    const rise = (helped?: V3) => {
      const a = new Animator(rig);
      for (let s = 0; s < 0.5; s += dt) a.update(dt, { ...still, tumble: { mode: 'flop', energy: 0, seed: 3 } });
      let pose = a.update(dt, { ...still, getUp: 0 });
      for (let s = 0; s < 0.5; s += dt) pose = a.update(dt, { ...still, getUp: s / helpRules.rise, helped });
      return pose;
    };
    const along = (pose: ReturnType<typeof rise>) => {
      const f = jointFrames(rig.bones, pose).rightUpperArm;
      return handPoint(rig, pose, 'right').sub(f.origin).normalize().dot(toward);
    };
    expect(along(rise(toward))).toBeGreaterThan(0.9);
    expect(along(rise())).toBeLessThan(0.8);
  });
});

describe('on a touch screen', () => {
  it('names the Jump button for waking up downtown', () => {
    expect(touchPrompt('Waiting for a friend to help you up · 20 s · Space to wake up downtown')).toBe('Waiting for a friend to help you up · 20 s · Jump to wake up downtown');
    expect(touchPrompt('E · Help Leo up')).toBe('Use · Help Leo up');
  });
});
