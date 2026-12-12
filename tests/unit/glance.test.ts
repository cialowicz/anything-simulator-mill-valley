// specs/01-browser-prototype.md#camera-and-mouse: glancing around with the right button held.
import { describe, expect, it } from 'vitest';
import { Quat, V3 } from '../../src/physics/math';
import { easeGlance, glancePose, glanceRules, turnGlance } from '../../src/gameplay/glance';
import { Helicopter } from '../../src/physics/helicopter';
import { dt, hold, testGame, testLayout } from './helpers';

const rad = Math.PI / 180;
const forwardOf = (q: Quat) => q.rotate(new V3(0, 0, -1));
const elevation = (q: Quat) => Math.asin(forwardOf(q).y);

describe('the glance, turned', () => {
  it('turns all the way round and stops at 70° up or down', () => {
    let g = { yaw: 0, pitch: 0 };
    g = turnGlance(g, 4, 0);
    expect(g.yaw).toBeCloseTo(4 - 2 * Math.PI, 6);
    g = turnGlance(g, 0, 3);
    expect(g.pitch).toBeCloseTo(glanceRules.pitch, 6);
    expect(glanceRules.pitch).toBeCloseTo(70 * rad, 6);
    g = turnGlance(g, 0, -6);
    expect(g.pitch).toBeCloseTo(-glanceRules.pitch, 6);
  });

  it('follows at once while glancing, and swings back most of the way in a quarter second after', () => {
    const target = { yaw: 1.2, pitch: -0.4 };
    let shown = easeGlance({ yaw: 0, pitch: 0 }, target, true, dt);
    expect(shown).toEqual(target);
    for (let t = 0; t < 0.25; t += dt) shown = easeGlance(shown, { yaw: 0, pitch: 0 }, false, dt);
    expect(Math.abs(shown.yaw)).toBeLessThan(0.1 * 1.2);
    expect(Math.abs(shown.pitch)).toBeLessThan(0.1 * 0.4);
    for (let t = 0; t < 1; t += dt) shown = easeGlance(shown, { yaw: 0, pitch: 0 }, false, dt);
    expect(shown).toEqual({ yaw: 0, pitch: 0 });
  });
});

describe('the camera, glancing', () => {
  // A chase camera 5 m behind (+z) and 2 m above its focus at the origin, looking at it.
  const pivot = new V3(0, 0, 0);
  const behind = new V3(0, 2, 5);
  const looking = Quat.fromYawPitchRoll(0, Math.atan2(-2, 5));

  it('swings a third-person camera round its focus, keeping its distance and still looking at it', () => {
    const { position, rotation } = glancePose(behind, looking, pivot, 90 * rad, 0);
    expect(position.sub(pivot).length()).toBeCloseTo(behind.length(), 6);
    // A quarter turn left puts the camera on the focus's right (+x) looking back at it.
    expect(position.x).toBeGreaterThan(4.9);
    expect(position.y).toBeCloseTo(2, 6);
    const toFocus = pivot.sub(position).normalize();
    expect(forwardOf(rotation).dot(toFocus)).toBeCloseTo(1, 6);
  });

  it('pitches up by swinging down round the focus', () => {
    const { position, rotation } = glancePose(behind, looking, pivot, 0, 20 * rad);
    expect(position.sub(pivot).length()).toBeCloseTo(behind.length(), 6);
    expect(position.y).toBeLessThan(2);
    expect(elevation(rotation)).toBeCloseTo(elevation(looking) + 20 * rad, 6);
  });

  it('turns a first-person view in place, keeping its roll level', () => {
    const eye = new V3(3, 1.6, -2);
    const { position, rotation } = glancePose(eye, Quat.fromYawPitchRoll(0.3), eye, -45 * rad, 10 * rad);
    expect(position.sub(eye).length()).toBeLessThan(1e-9);
    const f = forwardOf(rotation);
    expect(Math.atan2(-f.x, -f.z)).toBeCloseTo(0.3 - 45 * rad, 6);
    expect(elevation(rotation)).toBeCloseTo(10 * rad, 6);
    expect(rotation.rotate(new V3(1, 0, 0)).y).toBeCloseTo(0, 6);
  });

  it('never looks past straight up or down, however the view already looks', () => {
    const up = Quat.fromYawPitchRoll(0, 60 * rad);
    const { rotation } = glancePose(new V3(), up, new V3(), 0, glanceRules.pitch);
    expect(elevation(rotation)).toBeCloseTo(glanceRules.steepest, 6);
    const down = Quat.fromYawPitchRoll(0, -60 * rad);
    expect(elevation(glancePose(new V3(), down, new V3(), 0, -glanceRules.pitch).rotation)).toBeCloseTo(-glanceRules.steepest, 6);
    // Glancing the other way is still free.
    expect(elevation(glancePose(new V3(), up, new V3(), 0, -glanceRules.pitch).rotation)).toBeCloseTo(-10 * rad, 6);
  });
});

describe('glancing in the game', () => {
  const press = ['Mouse2'];

  it('on foot, turns the view and leaves you heading the way you were', () => {
    const game = testGame();
    game.resume();
    hold(game, press, 0.1);
    expect(game.glancing).toBe(true);
    const yaw = game.walker.yaw;
    const pitch = game.lookPitch;
    game.look(200, -60);
    expect(game.walker.yaw).toBe(yaw);
    expect(game.lookPitch).toBe(pitch);
    expect(game.glanceYaw).toBeLessThan(0);
    expect(game.glancePitch).toBeGreaterThan(0);
    // Walking on while glancing goes the same way.
    hold(game, ['Mouse2', 'KeyW'], 0.5);
    expect(game.walker.yaw).toBe(yaw);
    hold(game, [], dt);
    expect(game.glancing).toBe(false);
    expect(game.glanceYaw).toBe(0);
    expect(game.glancePitch).toBe(0);
    // Without the button the mouse turns you again.
    game.look(200, 0);
    expect(game.walker.yaw).not.toBe(yaw);
  });

  it('with a gun in hand, aims instead', () => {
    const game = testGame();
    game.resume();
    game.armory.select('pistol');
    hold(game, press, 0.1);
    expect(game.glancing).toBe(false);
    expect(game.armory.aiming).toBe(true);
    const yaw = game.walker.yaw;
    game.look(200, 0);
    expect(game.walker.yaw).not.toBe(yaw);
    expect(game.glanceYaw).toBe(0);
  });

  it('in a car, leaves the cabin look where it was', () => {
    const game = testGame();
    game.resume();
    game.interact();
    expect(game.mode).toBe('maluch');
    game.look(-100, 0);
    const look = game.lookYaw;
    hold(game, press, 0.1);
    game.look(300, 40);
    expect(game.lookYaw).toBe(look);
    expect(game.glanceYaw).toBeLessThan(0);
    // Changing views centers it at once.
    game.toggleView();
    expect(game.glanceYaw).toBe(0);
  });

  it("in a plane flown by mouse aim, leaves the aim it flies to", () => {
    const game = testGame();
    game.flight = game.heliFlight = 'aim';
    game.resume();
    game.mode = 'plane';
    game.center();
    hold(game, press, 0.1);
    const { aimYaw, aimPitch } = game;
    game.look(-200, 100);
    expect(game.aimYaw).toBe(aimYaw);
    expect(game.aimPitch).toBe(aimPitch);
    expect(game.glanceYaw).toBeGreaterThan(0);
  });

  it('in a helicopter flown by mouse aim, leaves the heading it holds', () => {
    const game = testGame({}, [...testLayout().vehicles, { id: 'heli', model: 'md500', x: -100, z: -200, yaw: 0 }]);
    game.flight = game.heliFlight = 'aim';
    game.resume();
    game.mode = 'heli';
    expect(game.plane).toBeInstanceOf(Helicopter);
    hold(game, press, 0.1);
    const yaw = game.aimYaw;
    game.look(150, 0);
    expect(game.aimYaw).toBe(yaw);
    expect(game.glanceYaw).not.toBe(0);
  });

  it('flying by the yoke, keeps the yoke’s own look', () => {
    const game = testGame();
    game.resume();
    game.mode = 'plane';
    hold(game, press, 0.1);
    expect(game.yoking).toBe(true);
    expect(game.glancing).toBe(false);
    game.look(200, 0);
    expect(game.lookYaw).not.toBe(0);
    expect(game.glanceYaw).toBe(0);
  });
});
