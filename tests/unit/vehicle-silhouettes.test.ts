import { sleighModel } from '../../src/world/models/sleigh';
import { describe, expect, it } from 'vitest';
import { specs, modelIds, bikeStyles } from '../../src/gameplay/vehicles';
import { vehicleModel, carShape } from '../../src/world/models/vehicles';
import { landmarkErrors } from '../fixtures/vehicles/landmarks';
import { compare } from '../fixtures/vehicles/compare';
import { budget } from '../fixtures/vehicles/project';
import baseline from '../fixtures/vehicles/budget.json';

describe('spec 50 · fitted reference shapes', () => {
  it.each(modelIds)('%s retains its geometry and instance budgets', (id) => {
    const model = vehicleModel(specs[id]),
      b = budget(model),
      old = baseline[id];
    const kind = specs[id].kind;
    const limit = kind === 'plane' ? 3000 : kind === 'boat' ? 2500 : bikeStyles.some((s) => s === id) ? 1200 : 1800;
    expect(b.body).toBeLessThan(limit);
    expect(b.body).toBeLessThanOrEqual(Math.floor(old.body * 1.1));
    expect(b.total).toBeLessThanOrEqual(Math.floor(old.total * 1.1));
    expect(b.passes).toBeLessThanOrEqual(old.passes);
    const scores = compare(id, model);
    if (!['glider', ...bikeStyles].includes(id)) expect(scores).toHaveLength(3);
    const landmarks = landmarkErrors(id, model);
    for (const s of scores) {
      expect(s.iou, s.view).toBeGreaterThanOrEqual(0.85);
      landmarks.push(...s.errors);
    }
    expect(landmarks.length).toBeGreaterThanOrEqual(5);
    expect(Math.max(...landmarks)).toBeLessThanOrEqual(0.05);
  });
  it.each(['bmx', 'roadBike', 'mountainBike'] as const)('%s has open spokes', (id) => {
    const wheel = vehicleModel(specs[id]).wheel;
    const width = wheel.bounds().max[0] - wheel.bounds().min[0];
    expect(width).toBeLessThan(id === 'roadBike' ? 0.08 : 0.12);
    const p = wheel.positions;
    const r = specs[id].wheelRadius;
    // No tire or rim cap may span the wheel opening.
    for (let i = 0; i < p.length; i += 9) {
      const area = Math.abs((p[i + 4] - p[i + 1]) * (p[i + 8] - p[i + 2]) - (p[i + 7] - p[i + 1]) * (p[i + 5] - p[i + 2]));
      expect(area).toBeLessThan(0.18 * r * r);
    }
  });
  it('keeps the detached sleigh free of traces and the full team in four pairs', () => {
    const solo = sleighModel(specs.sleigh, false);
    expect(solo.body.bounds().min[2]).toBeGreaterThan(-1.6);
    expect(solo.team).toBeUndefined();
    expect(Math.max(...landmarkErrors('reindeer', vehicleModel(specs.sleigh)))).toBeLessThanOrEqual(0.05);
    const { deer } = vehicleModel(specs.sleigh).team!;
    expect(deer).toHaveLength(8);
    deer.forEach(([x, , z], i) => {
      expect(x).toBeCloseTo(i % 2 ? 0.45 : -0.45);
      expect(z).toBeCloseTo(-2.8 - 2 * Math.floor(i / 2));
    });
  });
  it('sweeps the hang glider down towards the wingtips', () => {
    const p = vehicleModel(specs.glider).body.positions;
    expect(p.some((x, i) => i % 3 === 0 && Math.abs(x) > 4.85 && p[i + 1] < specs.glider.wingHeight - 0.22)).toBe(true);
  });
  it('puts four yellow lenses behind the Hilux cab and two on its front guard', () => {
    const { body } = vehicleModel(specs.pickup);
    const groups = new Map<string, Set<string>>();
    for (let i = 0; i < body.vertexCount; i++) {
      const [red, green, blue] = body.colors.slice(i * 4, i * 4 + 3);
      if (red !== 241 || green !== 196 || blue !== 52) continue;
      const [x, y, z] = body.positions.slice(i * 3, i * 3 + 3);
      expect(body.normals[i * 3 + 2]).toBeCloseTo(-1);
      const centers = z > 0 ? [-0.42, -0.14, 0.14, 0.42] : [-0.19, 0.19];
      const center = centers.find((c) => Math.abs(x - c) < 0.08);
      expect(center).toBeDefined();
      expect(y).toBeCloseTo(z > 0 ? 1.91 : 0.69, 0);
      const key = String(center);
      if (!groups.has(key)) groups.set(key, new Set());
      groups.get(key)!.add(x + ',' + y);
    }
    expect([...groups.values()].map((g) => g.size)).toEqual([8, 8, 8, 8, 8, 8]);
  });
  it('preserves aircraft and watercraft assemblies', () => {
    for (const id of ['cargo', 'spooky'] as const) {
      const m = vehicleModel(specs[id]);
      expect(m.propellers!.hubs).toHaveLength(4);
      expect(m.ramp!.closed).toBeLessThan(m.ramp!.open);
    }
    for (const id of ['md500', 'apache', 'gyro'] as const) {
      const m = vehicleModel(specs[id]);
      expect(m.rotor).toBeDefined();
      expect(id === 'gyro' ? m.propeller : m.tailRotor).toBeDefined();
    }
    expect(Object.keys(vehicleModel(specs.sloop).sails!)).toEqual(['main', 'jib']);
    expect(vehicleModel(specs.snowmobile).hiddenWheels).toBe(true);
    expect(vehicleModel(specs.snowmobile).wheels).toHaveLength(4);
  });
  it('keeps vertical and horizontal rear light signatures distinct', () => {
    for (const id of ['wagon', 'pickup', 'suv', 'sedan', 'rs6', 'sport'] as const) {
      const points = vehicleModel(specs[id]).brakes!.positions;
      const xs: number[] = [],
        ys: number[] = [];
      for (let i = 0; i < points.length; i += 3)
        if (points[i] > 0) {
          xs.push(points[i]);
          ys.push(points[i + 1]);
        }
      const aspect = (Math.max(...xs) - Math.min(...xs)) / (Math.max(...ys) - Math.min(...ys));
      if (['wagon', 'pickup', 'suv'].includes(id)) expect(aspect, id).toBeLessThan(1);
      else expect(aspect, id).toBeGreaterThan(2.6);
    }
  });
  it('rejects a flattened car without rescaling the projection', () => {
    const m = vehicleModel(specs.sedan);
    for (let i = 1; i < m.body.positions.length; i += 3) m.body.positions[i] *= 0.65;
    expect(compare('sedan', m)[1].iou).toBeLessThan(0.85);
  });
  it('gives the Explorer a sloped hatch and the Civic a distinct deck', () => {
    const suv = carShape(specs.suv).cabin;
    expect(suv.at(-1)![0] - suv.at(-2)![0]).toBeGreaterThan(0.26);
    expect(carShape(specs.coupe).cabin.at(-1)![1]).toBeLessThan(1);
    expect(carShape(specs.compact).roofPaint).toBeUndefined();
  });
  it('has a low hood spare, cream roof and black pickup with an empty bed', () => {
    const hood = vehicleModel(specs.offroad).body.positions;
    expect(hood.some((x, i) => i % 3 === 0 && Math.abs(x) < 0.44 && hood[i + 1] > 1.34 && hood[i + 2] < -1)).toBe(true);
    expect(carShape(specs.offroad).roofPaint).toBeDefined();
    expect(specs.pickup.paint).toBeLessThan(0x303030);
    const bed = vehicleModel(specs.pickup).body.positions;
    expect(bed.some((x, i) => i % 3 === 0 && Math.abs(x) < 0.5 && bed[i + 1] > 1.45 && bed[i + 2] > 2)).toBe(false);
  });
});
