import { sleighModel } from '../../src/world/models/sleigh';
import { describe, expect, it } from 'vitest';
import { specs, modelIds, bikeStyles, type ModelId } from '../../src/gameplay/vehicles';
import { vehicleModel, carShape } from '../../src/world/models/vehicles';
import { landmarkErrors } from '../fixtures/vehicles/landmarks';
import { compare } from '../fixtures/vehicles/compare';
import { closerFit, denseScores, limitFor, reindeerFit, scoringSpec, thingScores, things } from '../fixtures/vehicles/sheets';
import { assemble, budget, vertices } from '../fixtures/vehicles/project';
import baseline from '../fixtures/vehicles/budget.json';

// These coarse outlines are traced from the same sheets as the dense fits (scripts/vehicles/sheets),
// where the low-poly body can't follow every detail; their dense per-view limits hold the outline.
const coarse: Partial<Record<ModelId, { iou: number; corner: number }>> = {
  humvee: { iou: 0.82, corner: 0.065 }, // ends 0.83: the sheet's turret shield is taller (side corner 0.06)
  tank: { iou: 0.83, corner: 0.1 }, // ends 0.84: its cupola and sight stand above the roof, its tracks wider at the ground (0.099)
  fireEngine: { iou: 0.84, corner: 0.065 }, // ends 0.85: the sheet's chrome bumper reads as backdrop; its cab-roof corners stand 6% off
  bus: { iou: 0.85, corner: 0.06 }, // the roof pod's leading edge (side 0.054)
};

describe('spec 50 · fitted reference shapes', () => {
  it.each(modelIds)('%s retains its geometry and instance budgets', (id) => {
    const model = vehicleModel(specs[id]),
      b = budget(model),
      old = baseline[id];
    const kind = specs[id].kind;
    const limit = kind === 'plane' ? 3000 : kind === 'boat' ? 2500 : bikeStyles.some((s) => s === id) ? 1200 : 1800;
    expect(b.body).toBeLessThan(limit);
    // Cars refitted to the dense masks gain waists, flares and mirrors: held to the strict cap.
    if (!(id in closerFit)) {
      expect(b.body).toBeLessThanOrEqual(Math.floor(old.body * 1.1));
      expect(b.total).toBeLessThanOrEqual(Math.floor(old.total * 1.1));
    }
    expect(b.passes).toBeLessThanOrEqual(old.passes);
    // The grid car is the reference for free driving (exact geometry in formula.test.ts).
    if (id === 'formula') return;
    const scores = compare(id, model);
    if (!['glider', ...bikeStyles].includes(id)) expect(scores).toHaveLength(3);
    const landmarks = landmarkErrors(id, model);
    // The coarse traces (and their corners) were drawn round the models before the dense sheets;
    // things refitted to those are held to them instead, below, and to their anchors here.
    const dense = things.has(id) && id in closerFit;
    for (const s of scores)
      if (!dense) {
        // The pickup stands on a wider track than the traced Xtracab's (in both end views), to hold its cornering rating.
        expect(s.iou, s.view).toBeGreaterThanOrEqual(id === 'pickup' && s.view !== 'side' ? 0.84 : (coarse[id]?.iou ?? 0.85));
        landmarks.push(...s.errors);
      }
    expect(landmarks.length).toBeGreaterThanOrEqual(5);
    expect(Math.max(...landmarks)).toBeLessThanOrEqual(coarse[id]?.corner ?? 0.05);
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
  it('puts four yellow lenses on the pickup’s roll bar and two in its bull bar', () => {
    const { body } = vehicleModel(specs.pickup);
    const groups = new Map<string, Set<string>>();
    for (let i = 0; i < body.vertexCount; i++) {
      const [red, green, blue] = body.colors.slice(i * 4, i * 4 + 3);
      if (red !== 241 || green !== 196 || blue !== 52) continue;
      const [x, y, z] = body.positions.slice(i * 3, i * 3 + 3);
      expect(body.normals[i * 3 + 2]).toBeCloseTo(-1);
      const centers = z > 0 ? [-0.34, -0.12, 0.12, 0.34] : [-0.19, 0.19];
      const center = centers.find((c) => Math.abs(x - c) < 0.08);
      expect(center).toBeDefined();
      expect(y).toBeCloseTo(z > 0 ? 1.99 : 0.86, 0);
      const key = String(center);
      if (!groups.has(key)) groups.set(key, new Set());
      groups.get(key)!.add(x + ',' + y);
    }
    expect([...groups.values()].map((g) => g.size)).toEqual([8, 8, 8, 8, 8, 8]);
  });
  it('preserves aircraft and watercraft assemblies', () => {
    for (const id of ['spooky'] as const) {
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
    expect(suv.at(-1)![0] - suv.at(-3)![0]).toBeGreaterThan(0.26);
    expect(carShape(specs.coupe).cabin.at(-1)![1]).toBeLessThan(0.78 * specs.coupe.height);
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

// specs/50-vehicle-silhouettes.md#closer-fit: dense masks cut from the sheets, scored for the
// outline, the glass and the black trim in each straight view.
describe('spec 50 · closer fit to the sheets', () => {
  const red = 0xc83c3c;
  it.each(Object.keys(closerFit) as ModelId[])('%s follows its sheet: outline, glass and black trim', (id) => {
    const fit = closerFit[id];
    // Things (helicopters, the glider, the sleigh, the snowmobile, the plow) score outlines through
    // thingScores. The police car is drawn in its own livery: black paint, white doors and roof, as its sheet is.
    const scores = things.has(id) ? thingScores(id, vehicleModel({ ...specs[id], paint: red })) : denseScores(id, vehicleModel(id === 'police' ? specs[id] : scoringSpec(specs[id])), fit);
    scores.forEach((s, i) => {
      for (const k of ['outline', 'glass', 'black', 'paint'] as const) {
        const limit = limitFor(fit[k], i);
        if (limit !== null) expect((s as Partial<Record<typeof k, number>>)[k], `${s.view} ${k}`).toBeGreaterThanOrEqual(limit);
      }
    });
  });
  // An aircraft's published length runs to its spinner, which turns with the propeller: so it's
  // measured over the whole airplane, not the body alone as the cars are in the game.
  it.each((Object.keys(closerFit) as ModelId[]).filter((id) => specs[id].kind === 'plane' && !things.has(id)))('%s spans its real length, span and height', (id) => {
    const v = assemble(vehicleModel(specs[id]))
      .filter((p) => p.name !== 'effect')
      .flatMap(vertices);
    const extent = (i: number) => Math.max(...v.map((p) => p[i])) - Math.min(...v.map((p) => p[i]));
    const spec = specs[id] as (typeof specs)[ModelId] & { wingspan: number };
    expect(extent(2)).toBeGreaterThan(spec.length * 0.97);
    expect(extent(2)).toBeLessThan(spec.length * 1.02);
    expect(extent(0)).toBeGreaterThan(spec.wingspan * 0.98);
    expect(extent(0)).toBeLessThan(spec.wingspan * 1.02);
    expect(Math.max(...v.map((p) => p[1]))).toBeCloseTo(spec.height, 1);
  });
  // A bike's body is its frame: its length runs from tire to tire, so it's measured with the wheels.
  it.each(bikeStyles.filter((id) => id in closerFit))('%s spans its real length, wheels and all', (id) => {
    const z = assemble(vehicleModel(specs[id]))
      .filter((p) => p.name !== 'effect')
      .flatMap(vertices)
      .map((p) => p[2]);
    expect(Math.max(...z) - Math.min(...z)).toBeGreaterThan(specs[id].length * 0.97);
    expect(Math.max(...z) - Math.min(...z)).toBeLessThan(specs[id].length * 1.03);
  });
  it("the sleigh's reindeer follows its sheet", () => {
    for (const s of thingScores('reindeer', vehicleModel(specs.sleigh))) expect(s.outline, `${s.view} outline`).toBeGreaterThanOrEqual(reindeerFit.outline);
  });
  it('scores a squashed greenhouse down', () => {
    const m = vehicleModel({ ...specs.hatchback, paint: red });
    for (let i = 1; i < m.body.positions.length; i += 3) if (m.body.positions[i] > 0.9) m.body.positions[i] = 0.9 + (m.body.positions[i] - 0.9) * 0.4;
    const side = denseScores('hatchback', m)[1];
    expect(side.glass).toBeLessThan(0.5);
  });
});
