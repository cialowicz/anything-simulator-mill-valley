import { describe, expect, it } from 'vitest';
import { planeChase } from '../../src/engine/chase';
import { specs, type PlaneSpec } from '../../src/gameplay/vehicles';
import { planeModel } from '../../src/world/models';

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
    expect(planeChase(specs.jet, [0, 0, -1]).range).toBe(17);
    expect(planeChase(specs.cargo, [0, 0, -1]).range).toBeGreaterThan(specs.cargo.length);
  });
});
