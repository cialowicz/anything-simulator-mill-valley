import type { Entity, Vec3 } from 'playcanvas';
import { CameraRig } from '../../src/engine/camera';
import type { MillValley } from '../../src/world/map';
import { testGame } from './helpers';
import { describe, expect, it } from 'vitest';
import { chaseUp, easeChase, gunnerChase, planeChase } from '../../src/engine/chase';
import { specs, type CarSpec, type PlaneSpec } from '../../src/gameplay/vehicles';
import { carModel, planeModel } from '../../src/world/models';

const planes = Object.values(specs).filter((s): s is PlaneSpec => s.kind === 'plane');

describe('the chase camera behind an airplane', () => {
  it.each(planes.map((s) => [s.name, s] as const))('%s: sits clear of the airframe and looks over its tail', (_, spec) => {
    // Level flight, nose along -z, in the model frame (origin on the ground below the CG).
    const { eye, target } = planeChase(spec, [0, 0, -1]);
    const { min, max } = planeModel(spec).body.bounds();
    // Outside the airframe's box, grown by 2 m all round.
    const inside = [0, 1, 2].every((k) => eye[k] > min[k] - 2 && eye[k] < max[k] + 2);
    expect(inside, `camera at ${eye.map((v) => v.toFixed(1))}`).toBe(false);
    // Behind the tail, not off to one side or out in front.
    expect(eye[2]).toBeGreaterThan(max[2] + 2);
    // The middle of the view passes over the tail fin rather than into it.
    const t = (max[2] - eye[2]) / (target[2] - eye[2]);
    const y = eye[1] + (target[1] - eye[1]) * t;
    expect(y, 'sightline height over the tail').toBeGreaterThan(max[1]);
  });

  it('keeps the light airplanes where they were and pulls well back from the C-130', () => {
    expect(planeChase(specs.plane, [0, 0, -1]).range).toBe(14.5);
    // The TS-11 Iskra, 2.2 m longer and 0.8 m taller than the A-37B it replaced (17 m).
    expect(planeChase(specs.jet, [0, 0, -1]).range).toBe(19);
    expect(planeChase(specs.spooky, [0, 0, -1]).range).toBeGreaterThan(specs.spooky.length);
  });

  it('tips down on a retardant run, so where it lands is in view with the horizon still showing (specs/63-fire-season.md#danger-close)', () => {
    // Down from the middle of the view, rad, of a point ahead of and below the airplane.
    const below = (tip: number, ahead: number, under: number) => {
      const { eye, target } = planeChase(specs.tanker, [0, 0, -1], [0, 1, 0], tip);
      const pitch = Math.atan2(eye[1] - target[1], eye[2] - target[2]);
      return Math.atan2(eye[1] + under, eye[2] + ahead) - pitch;
    };
    expect(below(1, 90, 90)).toBeLessThan(below(0, 90, 90) - 0.1);
    const { eye, target } = planeChase(specs.tanker, [0, 0, -1], [0, 1, 0], 1);
    expect(Math.atan2(eye[1] - target[1], eye[2] - target[2])).toBeLessThan(0.42);
  });
});

type Vec = [number, number, number];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (a: Vec): Vec => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** Rotates `v` about the unit `axis` by `angle` (Rodrigues). */
const turn = (v: Vec, axis: Vec, angle: number): Vec => {
  const c = Math.cos(angle),
    s = Math.sin(angle),
    k = dot(axis, v);
  const x: Vec = [axis[1] * v[2] - axis[2] * v[1], axis[2] * v[0] - axis[0] * v[2], axis[0] * v[1] - axis[1] * v[0]];
  return [v[0] * c + x[0] * s + axis[0] * k * (1 - c), v[1] * c + x[1] * s + axis[1] * k * (1 - c), v[2] * c + x[2] * s + axis[2] * k * (1 - c)];
};
/** The camera's own up on screen, as lookAt makes it: `up` with the part along the line of sight taken off. */
const screenUp = (eye: Vec, target: Vec, up: Vec) => {
  const d = unit(sub(target, eye));
  return unit(sub(up, d.map((x) => x * dot(up, d)) as Vec));
};
const deg = (a: Vec, b: Vec) => (Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) * 180) / Math.PI;

/** Flies a maneuver in steps of 1/120 s, the nose and the top of the airplane turning by `step`. */
function maneuver(axis: (nose: Vec, top: Vec) => Vec, rate: number, seconds: number, start: { nose: Vec; top: Vec } = { nose: [0, 0, -1], top: [0, 1, 0] }) {
  let { nose, top } = start;
  const views: { nose: Vec; top: Vec; eye: Vec; target: Vec; up: Vec }[] = [];
  for (let t = 0; t <= seconds; t += 1 / 120) {
    const up = chaseUp(nose, top);
    const { eye, target } = planeChase(specs.f16, nose, up);
    views.push({ nose, top, eye, target, up: screenUp(eye, target, up) });
    const a = axis(nose, top);
    nose = unit(turn(nose, a, rate / 120));
    top = unit(turn(top, a, rate / 120));
  }
  return views;
}
/** The most the view turns between two steps: the camera's up, and its place around the airplane. */
function worstStep(views: ReturnType<typeof maneuver>) {
  let up = 0,
    eye = 0;
  for (let i = 1; i < views.length; i++) {
    up = Math.max(up, deg(views[i - 1].up, views[i].up));
    eye = Math.max(eye, deg(unit(views[i - 1].eye), unit(views[i].eye)));
  }
  return { up, eye };
}
const rightOf = (nose: Vec, top: Vec): Vec => [nose[1] * top[2] - nose[2] * top[1], nose[2] * top[0] - nose[0] * top[2], nose[0] * top[1] - nose[1] * top[0]];

describe('the chase camera through loops and rolls (yoke)', () => {
  it('goes over the top of a loop with the airplane, never flipping', () => {
    // A loop at 40°/s: 9 s all the way round, pitching about the right wing.
    const views = maneuver(rightOf, (40 * Math.PI) / 180, 9);
    // Each 1/120 s the airplane turns a third of a degree; the view never turns more than a degree.
    const worst = worstStep(views);
    expect(worst.up).toBeLessThan(1);
    expect(worst.eye).toBeLessThan(1);
    // At the top, upside down, the camera's up is the airplane's: it stays on the side of its back.
    const top = views[Math.round(views.length / 2)];
    expect(top.top[1]).toBeLessThan(-0.95);
    expect(deg(top.up, top.top)).toBeLessThan(5);
  });

  it('keeps the horizon level in an ordinary banked turn, and turns with the airplane through a roll', () => {
    // Banked up to 45°, nose level: the camera's up is still straight up; at 60°, only just off it.
    const banked = (bank: number) => deg(chaseUp([0, 0, -1], turn([0, 1, 0], [0, 0, -1], (bank * Math.PI) / 180)), [0, 1, 0]);
    expect(banked(30)).toBeLessThan(0.01);
    expect(banked(45)).toBeLessThan(0.01);
    expect(banked(60)).toBeLessThan(6);
    // Past 135° it's the airplane's own up.
    expect(banked(150)).toBeCloseTo(150, 3);
    // A roll at 180°/s (1.5° a step), all the way round, and one with the nose 30° up: the view
    // never turns more than about two and a half times as fast.
    expect(worstStep(maneuver((nose) => nose, Math.PI, 2)).up).toBeLessThan(3.6);
    const climbing = { nose: unit([0, 0.5, -0.866]), top: unit([0, 0.866, 0.5]) };
    expect(worstStep(maneuver((nose) => nose, Math.PI, 2, climbing)).up).toBeLessThan(3.6);
  });

  it('flies straight and level as before: up is up, and the camera sits where it did', () => {
    const before = planeChase(specs.f16, [0, 0, -1]);
    const now = planeChase(specs.f16, [0, 0, -1], chaseUp([0, 0, -1], [0, 1, 0]));
    for (const k of [0, 1, 2]) {
      expect(now.eye[k]).toBeCloseTo(before.eye[k], 6);
      expect(now.target[k]).toBeCloseTo(before.target[k], 6);
    }
  });

  it('follows at the same distance at any speed, easing only as the view swings', () => {
    // At 400 m/s, 1/60 s frames: the airplane moves, the offset behind it doesn't, so nothing lags.
    const offset: Vec = [0, 3, 20];
    let eased: Vec = [...offset];
    for (let i = 0; i < 120; i++) eased = easeChase(eased, offset, 1 / 60);
    expect(Math.hypot(...sub(eased, offset))).toBeLessThan(1e-9);
    // Swung round to the side, it catches up within half a second.
    const side: Vec = [20, 3, 0];
    for (let i = 0; i < 30; i++) eased = easeChase(eased, side, 1 / 60);
    expect(Math.hypot(...sub(eased, side))).toBeLessThan(0.1);
  });
});

describe("the gunner's chase view behind a Humvee or a tank", () => {
  const gunners = [specs.humvee, specs.tank] as CarSpec[];
  it.each(gunners.map((s) => [s.name, s] as const))('%s: the crosshair passes over the vehicle, which shows below it', (_, spec) => {
    const { min, max } = carModel(spec).body.bounds();
    for (const yaw of [0, Math.PI / 2, Math.PI, -2]) {
      for (const pitch of [-0.6, -0.2, 0, 0.3]) {
        const { eye, target } = gunnerChase(spec, yaw, pitch);
        const dir = [target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]];
        const length = Math.hypot(...dir);
        // The middle of the view, wherever it crosses over the model's footprint, stays above it.
        for (let s = 0; s < length; s += 0.1) {
          const p = [eye[0] + (dir[0] * s) / length, eye[1] + (dir[1] * s) / length, eye[2] + (dir[2] * s) / length];
          if (p[0] < min[0] - 0.3 || p[0] > max[0] + 0.3 || p[2] < min[2] - 0.3 || p[2] > max[2] + 0.3) continue;
          expect(p[1], `yaw ${yaw}, pitch ${pitch}`).toBeGreaterThan(max[1] + 0.3);
        }
        // The camera is outside the vehicle, behind it, and the vehicle is in view below the middle.
        expect(Math.hypot(eye[0], eye[2])).toBeGreaterThan(spec.length / 2 + 1);
        const center = [0 - eye[0], spec.height / 2 - eye[1], 0 - eye[2]];
        const cos = (center[0] * dir[0] + center[1] * dir[1] + center[2] * dir[2]) / (Math.hypot(...center) * length);
        const off = Math.acos(cos);
        expect(off).toBeGreaterThan(0.12);
        expect(off).toBeLessThan(0.45);
      }
    }
  });
});

describe('the car chase camera', () => {
  function setup() {
    const game = testGame({}, [{ model: 'sport', id: 'car', x: 2.5, z: 0, yaw: 0 }]);
    game.resume();
    game.interact();
    const body = game.car!.body;
    let cameraZ = 0;
    const camera = {
      camera: { fov: 60, system: { app: { graphicsDevice: { width: 1200, height: 800 } } } },
      setPosition(p: Vec3) { cameraZ = p.z; },
      lookAt() {},
    } as unknown as Entity;
    const rig = new CameraRig(camera, game.world as MillValley);
    return (dt: number, distance: number) => {
      body.position.z -= distance;
      rig.update(dt, game, false);
      return cameraZ - body.position.z;
    };
  }

  it('keeps its distance as frame intervals vary at racing speeds', () => {
    const follow = setup();
    const start = follow(1 / 60, 0);
    for (const hz of [60, 60, 120, 30, 90, 25, 60, 120, 60, 30]) {
      expect(follow(1 / hz, 55 / hz)).toBeCloseTo(start, 4);
    }
  });
});
