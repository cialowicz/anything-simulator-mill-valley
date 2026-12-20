import { expect, it } from 'vitest';
import { specs, type CarSpec } from '../../src/gameplay/vehicles';
import { physicalRaw } from '../../src/lab/aids';
import { rig, step } from '../../src/lab/maneuvers';
import { flatWorld, type Surface } from '../../src/physics/world';

const dt = 1 / 120;
const drive = { throttle: 1, brake: 0, handbrake: false, steer: 0 };

it('moves the grip budget forward when braking, and rearward under power', () => {
  const measure = (throttle: number, brake: number) => {
    const r = rig(specs.sport, physicalRaw(), flatWorld(), 0, 0, 0, 15, dt);
    r.car.controls = { ...drive, throttle, brake };
    for (let i = 0; i < 45; i++) step(r);
    const axle = (front: boolean) => {
      const pair = r.car.wheels.filter(w => w.front === front);
      const load = pair.reduce((sum, w) => sum + w.load, 0);
      const force = pair.reduce((sum, w) => sum + w.rotation!.dx, 0);
      const side = pair.reduce((sum, w) => sum + w.rotation!.dy, 0);
      // Reserve after the actual braking / drive force.
      const spare = pair.reduce((sum, w) => sum + Math.sqrt(w.rotation!.dy ** 2 - w.rotation!.fx ** 2), 0);
      return { load, force, side, spare };
    };
    return { front: axle(true), rear: axle(false) };
  };
  const coast = measure(0, 0), accelerate = measure(1, 0), brake = measure(0, 1), trail = measure(0, 0.2);
  for (const key of ['load', 'force', 'side'] as const) {
    expect(brake.front[key]).toBeGreaterThan(coast.front[key]);
    expect(brake.rear[key]).toBeLessThan(coast.rear[key]);
    expect(accelerate.front[key]).toBeLessThan(coast.front[key]);
    expect(accelerate.rear[key]).toBeGreaterThan(coast.rear[key]);
  }
  // Loaded tires carry more force, with diminishing returns. A hard stop
  // consumes the extra budget and leaves less for turning than light braking.
  expect(brake.front.force / brake.front.load).toBeLessThan(coast.front.force / coast.front.load);
  expect(trail.front.spare).toBeGreaterThan(brake.front.spare);
});

it('takes longer to hook up on a heavier wheel and regains grip progressively after lift', () => {
  const coast = (inertia: number) => {
    const base = specs.sport.physical!;
    const spec = { ...specs.sport, physical: { ...base, rotation: { ...base.rotation!, inertia } } };
    const r = rig(spec, physicalRaw(), flatWorld(), 0, 0, 0, 15, dt);
    const rear = r.car.wheels.filter(w => !w.front);
    r.car.controls = { ...drive, throttle: 0 };
    step(r);
    for (const w of rear) w.rate = 35 / w.radius;
    const force = [];
    for (let i = 0; i < 60; i++) {
      step(r);
      const w = rear[0].rotation!;
      force.push({ use: w.fx / w.dx, slip: w.ratio!, peak: w.peak });
    }
    const first = force.findIndex(f => f.slip <= f.peak);
    expect(first).toBeGreaterThan(0);
    expect(Math.max(...force.map(f => f.use))).toBeGreaterThan(force[0].use + 0.04);
    expect(Math.abs(force.at(-1)!.slip)).toBeLessThan(0.01);
    expect(force.slice(first).every(f => f.slip > -0.01)).toBe(true);
    return first;
  };
  expect(coast(2.4)).toBeGreaterThan(coast(1.2));
});

function spin(tread: CarSpec['tread'], surface: Surface, wetness = 0, snow = false) {
  const world = flatWorld({ surface, wetness });
  if (snow) world.snowAt = () => ({ condition: 'packed', depth: 0.03 });
  const r = rig({ ...specs.sport, tread }, physicalRaw(), world, 0, 0, 0, 12, dt);
  r.car.controls = { ...drive, throttle: 0 };
  step(r);
  for (const w of r.car.wheels) if (!w.front) w.rate = 32 / w.radius;
  step(r);
  const w = r.car.wheels[2];
  return { peak: w.rotation!.peak, grip: w.rotation!.dx / w.load, sliding: w.rotation!.fx / w.rotation!.dx };
}

it.each(['dirt', 'grass', 'mud', 'sand'] as const)('distinguishes treads on %s at identical load and chassis tune', surface => {
  for (const wet of [0, 1]) {
    const tires = ['slick', 'performance', 'touring', 'street', 'trail'] as const;
    const grip = tires.map(t => spin(t, surface, wet).grip);
    for (let i = 1; i < grip.length; i++) expect(grip[i]).toBeGreaterThan(grip[i - 1]);
  }
});

it('gives street tires a broader, gentler breakaway than performance tires on soaked asphalt', () => {
  const sport = spin('performance', 'pavement', 1), street = spin('street', 'pavement', 1);
  const touring = spin('touring', 'pavement', 1);
  expect(sport.peak).toBeLessThan(touring.peak);
  expect(touring.peak).toBeLessThan(street.peak);
  expect(sport.sliding).toBeLessThan(touring.sliding);
  expect(touring.sliding).toBeLessThan(street.sliding);
  expect(spin('street', 'pavement', 1, true)).toEqual(spin('performance', 'pavement', 1, true));
  expect(spin('street', 'ice')).toEqual(spin('performance', 'ice'));
});

it('puts static weight on the appropriate end of each chassis', () => {
  const frontWeight = (spec: CarSpec) => {
    const r = rig(spec, physicalRaw(), flatWorld(), 0, 0, 0, 0, dt);
    step(r);
    const load = r.car.wheels.filter(w => w.front).reduce((sum, w) => sum + w.load, 0);
    return load / (spec.mass * 9.81);
  };
  // Rear-engine Maluch, mid-engine GT4 and front-engine sedan.
  expect(frontWeight(specs.maluch)).toBeCloseTo(0.38, 2);
  expect(frontWeight(specs.sport)).toBeCloseTo(0.46, 2);
  expect(frontWeight(specs.sedan)).toBeCloseTo(0.59, 2);
});

it('unloads over a crest and takes a set in a dip during the same steering input', () => {
  function cross(height: number) {
    const world = flatWorld({ height: (_x, z) => height * Math.exp(-(((z + 20) / 9) ** 2)) });
    const r = rig(specs.sport, physicalRaw(), world, 0, 0, 0, 20, dt);
    const { car } = r;
    car.controls = { ...drive, throttle: 0, brake: 0.02 };
    const loads: number[] = [], grip: number[] = [];
    let slip = 0, yaw = 0;
    for (let i = 0; i < 165; i++) {
      if (i === 80) car.controls.steer = 0.12;
      const sample = step(r);
      if (-sample.z < 17 || -sample.z > 24) continue;
      loads.push(car.wheels.reduce((sum, w) => sum + w.load, 0));
      grip.push(car.wheels.reduce((sum, w) => sum + w.rotation!.dy, 0));
      slip = Math.max(slip, sample.beta);
      yaw = Math.max(yaw, -sample.yaw);
    }
    return { lightest: Math.min(...loads), leastGrip: Math.min(...grip), slip, yaw };
  }
  const crest = cross(0.65), level = cross(0), dip = cross(-0.65);
  expect(crest.lightest).toBeLessThan(0.6 * level.lightest);
  expect(crest.leastGrip).toBeLessThan(0.7 * level.leastGrip);
  expect(crest.slip).toBeGreaterThan(2 * level.slip);
  expect(crest.yaw).toBeGreaterThan(1.1 * level.yaw);
  expect(dip.lightest).toBeGreaterThan(1.2 * level.lightest);
  expect(dip.leastGrip).toBeGreaterThan(1.2 * level.leastGrip);
  expect(dip.slip).toBeLessThan(level.slip);
});
