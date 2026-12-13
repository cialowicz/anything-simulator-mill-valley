import { describe, expect, it } from 'vitest';
import { dinoModel, dinoPose, gaitAdvance, gaitStride } from '../../src/gameplay/dino-motion';

const model = dinoModel('rex');
const rad = Math.PI / 180;

function sample(speed: number, t: number) {
  return dinoPose(model, {
    state: speed < 4 ? 'walk' : speed < 12 ? 'hunt' : 'chase',
    speed, time: t, since: t, distance: gaitAdvance(model, speed, speed * t),
  });
}

describe('T. rex ground contact, spec 62', () => {
  it.each([1.5, 4, 9, 17, 20])('plants the actual sole and carries its weight smoothly at %s m/s', speed => {
    for (const hz of [30, 60, 120]) {
      let last = sample(speed, 0);
      let change = 0, error = 0, lowest = Infinity;
      for (let tick = 1; tick <= 2 * hz; tick++) {
        const pose = sample(speed, tick / hz);
        change = Math.max(change, Math.abs(pose.height - last.height));
        last = pose;
        model.legs.forEach((leg, i) => {
          const pitch = pose.pitch * rad;
          const hip = model.parts.find(part => part.name === leg.upper)!.pivot;
          const upper = pitch + pose.joints[leg.upper][0] * rad;
          const lower = upper + pose.joints[leg.lower][0] * rad;
          const knee = pose.height + hip[1] * Math.cos(pitch) - hip[2] * Math.sin(pitch)
            + leg.knee[1] * Math.cos(upper) - leg.knee[2] * Math.sin(upper);
          const vertices = model.parts.find(part => part.name === leg.lower)!.mesh.positions;
          let sole = Infinity;
          for (let j = 0; j < vertices.length; j += 3) {
            sole = Math.min(sole, knee + vertices[j + 1] * Math.cos(lower) - vertices[j + 2] * Math.sin(lower));
          }
          if (pose.planted[i]) error = Math.max(error, Math.abs(sole));
          lowest = Math.min(lowest, sole);
        });
      }
      expect(change).toBeLessThan((speed < 6 ? 0.05 : 0.12) * 60 / hz);
      expect(error).toBeLessThan(0.05);
      expect(lowest).toBeGreaterThan(-0.05);
    }
  });

  it('has no step in height at contact boundaries', () => {
    for (const speed of [9, 17, 20]) {
      const stride = gaitStride(model, speed);
      for (const t of [4 / speed, stride / (2 * speed), (stride / 2 + 4) / speed, stride / speed]) {
        expect(Math.abs(sample(speed, t - 0.0005).height - sample(speed, t + 0.0005).height)).toBeLessThan(0.01);
      }
    }
  });

  it('loads the neck before a roar, opens the jaw and recovers', () => {
    const pose = (t: number) => dinoPose(model, { state: 'roar', since: t, time: t, distance: 0, speed: 0 }).joints;
    expect(pose(0.12).neck1[0]).toBeLessThan(0);
    expect(pose(0.12).jaw[0]).toBeGreaterThan(-5);
    expect(pose(0.55).jaw[0]).toBeLessThan(-36);
    expect(pose(1.9).jaw[0]).toBeGreaterThan(-8);
  });

  it('lets the tail tip follow by an eighth of a stride through the wrap', () => {
    const stride = gaitStride(model, 20) / 20;
    const start = sample(20, 0).joints;
    expect(start.tail2[1]).toBeLessThan(-5);
    expect(sample(20, stride / 8).joints.tail2[1]).toBeCloseTo(0);
    expect(sample(20, 8 * stride).joints.tail2[1]).toBeCloseTo(start.tail2[1]);
  });
});

it('distinguishes the rex with broad cheekbones, a narrower muzzle and three weight-bearing toes per foot', () => {
  const head = model.parts.find(p => p.name === 'head')!.mesh;
  const widthAt = (min: number, max: number) => {
    const x = head.positions.filter((_, i, p) => i % 3 === 0 && p[i + 2] > min && p[i + 2] < max);
    return Math.max(...x) - Math.min(...x);
  };
  expect(widthAt(-0.8, 0)).toBeGreaterThan(1.2);
  expect(widthAt(-1.85, -1.55)).toBeLessThan(0.8);
  for (const leg of model.legs) {
    const { positions } = model.parts.find(p => p.name === leg.lower)!.mesh;
    const tips = new Set<number>();
    for (let i = 0; i < positions.length; i += 3) {
      if (positions[i + 1] <= leg.foot[1] - leg.sole.drop + 0.001 && positions[i + 2] < leg.foot[2] - 0.68) {
        tips.add(Math.round(positions[i] * 3));
      }
    }
    expect([...tips].sort()).toEqual([-1, 0, 1]);
  }
  expect(model.parts).toHaveLength(10);
  expect(model.parts.reduce((sum, p) => sum + p.mesh.triangleCount, 0)).toBeLessThanOrEqual(1600);
});

it('eases into the first step and through the running threshold without popping', () => {
  for (const speed of [0.1, 1.6 * model.stride]) {
    for (let phase = 0; phase < 1; phase += 0.0625) {
      const at = (speed: number) => dinoPose(model, { state: 'walk', speed, distance: phase * model.stride, time: 1 });
      const a = at(speed - 0.001), b = at(speed + 0.001);
      expect(Math.abs(b.height - a.height)).toBeLessThan(0.01);
      for (const joint of ['blu', 'bll', 'bru', 'brl', 'tail1', 'tail2']) {
        for (let k = 0; k < 3; k++) expect(Math.abs(b.joints[joint][k] - a.joints[joint][k])).toBeLessThan(1);
      }
    }
  }
});
