import { describe, expect, it } from 'vitest';
import { gunnerChase, planeChase } from '../../src/engine/chase';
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
