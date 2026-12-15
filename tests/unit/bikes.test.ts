import { describe, expect, it } from 'vitest';
import { skinBoneCount } from '../../src/world/models/types';
import { frontDepth } from './front-depth';
import { Car } from '../../src/physics/car';
import { V3 } from '../../src/physics/math';
import { flatWorld } from '../../src/physics/world';
import { bikeStyles, boardVerbs, leanAngle, pedalRate, postureOf, specs, type CarSpec } from '../../src/gameplay/vehicles';
import { Animator, type Motion } from '../../src/gameplay/animation';
import { boneFrames, posedPerson } from '../../src/gameplay/skinning';
import { bodyRig, handPoint, jointFrames } from '../../src/gameplay/ik';
import { bikeModel, heroLook, personModel, type BikeModel } from '../../src/world/models';

const dt = 1 / 120;
const bikes = bikeStyles.map((s) => specs[s] as CarSpec);
const ride = (spec: CarSpec, seconds: number, controls: Partial<Car['controls']>, world = flatWorld(), speed = 0) => {
  const bike = new Car(spec);
  bike.place(world, 0, 0, 0);
  bike.body.wake();
  if (speed) bike.body.velocity = new V3(0, 0, -speed);
  bike.controls = { throttle: 0, brake: 0, steer: 0, handbrake: false, ...controls };
  let minUp = 1;
  for (let t = 0; t < seconds; t += dt) {
    bike.step(dt, world);
    minUp = Math.min(minUp, bike.body.up.y);
  }
  return { bike, minUp };
};

describe('bikes', () => {
  it('has three bicycles and four motorcycles', () => {
    expect(bikes.filter((b) => b.bike === 'bicycle').map((b) => b.style)).toEqual(['bmx', 'roadBike', 'mountainBike']);
    expect(bikes.filter((b) => b.bike === 'motorcycle').map((b) => b.style)).toEqual(['scooter', 'dirtBike', 'sportBike', 'cruiser']);
  });

  it.each(bikes.map((b) => [b.name, b] as const))('%s stays upright parked and at full lock', (_, spec) => {
    expect(ride(spec, 2, { brake: 1 }).minUp).toBeGreaterThan(0.99);
    const { minUp } = ride(spec, 5, { throttle: 0.3, steer: 1 }, flatWorld(), 10);
    expect(minUp).toBeGreaterThan(Math.cos((10 * Math.PI) / 180));
  });

  it.each(bikes.map((b) => [b.name, b] as const))('%s pulls away and brakes hard without flipping', (_, spec) => {
    const go = ride(spec, 4, { throttle: 1 });
    expect(go.minUp).toBeGreaterThan(0.95);
    expect(go.bike.speed).toBeGreaterThan(3);
    const stop = ride(spec, 4, { brake: 1 }, flatWorld(), Math.min(spec.topSpeed, 20));
    expect(stop.minUp).toBeGreaterThan(0.95);
    expect(Math.abs(stop.bike.speed)).toBeLessThan(0.5);
  });

  it.each(bikes.map((b) => [b.name, b] as const))('%s tops out near its top speed', (_, spec) => {
    const { bike } = ride(spec, 40, { throttle: 1 }, flatWorld(), spec.topSpeed * 0.7);
    expect(bike.speed).toBeGreaterThan(spec.topSpeed * 0.85);
    expect(bike.speed).toBeLessThan(spec.topSpeed * 1.15);
  });

  it.each(bikes.map((b) => [b.name, b] as const))('%s left across a slope rests square to it and falls asleep, with nothing left spinning', (_, spec) => {
    const world = flatWorld({ slope: 0.3 });
    const bike = new Car(spec);
    // Facing along the slope's contour, so the ground falls away to one side.
    bike.place(world, 0, 0, Math.PI / 2);
    // Parked square to the slope on all its wheels, like a car, and it stays that way when it
    // wakes: no swinging upright from a standstill.
    const parked = bike.body.up;
    bike.body.wake();
    for (let t = 0; t < 4; t += dt) {
      bike.step(dt, world);
      expect(bike.body.up.dot(parked)).toBeGreaterThan(Math.cos(1 * (Math.PI / 180)));
    }
    expect(bike.body.angular.length()).toBeLessThan(0.06);
    expect(bike.body.sleeping).toBe(true);
  });

  it('launches the dirt bike briskly on dirt and on a grassy 25% climb', () => {
    const gas = { throttle: 1, brake: 0.02 };
    const flat = ride(specs.dirtBike, 3, gas, flatWorld({ surface: 'dirt' }));
    expect(flat.bike.speed).toBeGreaterThan(18);
    const hill = ride(specs.dirtBike, 3, gas, flatWorld({ surface: 'grass', slope: 0.25 }));
    expect(hill.bike.speed).toBeGreaterThan(10);
    expect(hill.minUp).toBeGreaterThan(0.9);
  });

  it('pulls harder in mud with knobby tires', () => {
    const dirt = flatWorld({ surface: 'mud' });
    const gain = (style: string) => ride(specs[style as 'bmx'] as CarSpec, 2, { throttle: 1 }, dirt).bike.speed;
    expect(gain('mountainBike')).toBeGreaterThan(gain('roadBike'));
    expect(gain('dirtBike')).toBeGreaterThan(gain('sportBike'));
  });

  it('launches, stops and corners the sport bike like a real one: 0–100 km/h under 3.2 s, 100–0 in under 38 m, 1.04 g', () => {
    const spec = specs.sportBike as CarSpec;
    const world = flatWorld();
    const dt = 1 / 120;
    let bike = new Car(spec);
    bike.place(world, 0, 0, 0);
    bike.body.wake();
    bike.controls = { throttle: 1, brake: 0, steer: 0, handbrake: false };
    let t = 0;
    for (; t < 10 && bike.speed < 27.78; t += dt) {
      bike.step(dt, world);
      expect(bike.body.up.y, 'stays upright').toBeGreaterThan(0.98);
    }
    expect(t).toBeLessThan(3.2);
    bike = new Car(spec);
    bike.place(world, 0, 0, 0);
    bike.body.wake();
    bike.body.velocity = new V3(0, 0, -27.78);
    bike.controls = { throttle: 0, brake: 1, steer: 0, handbrake: false };
    for (let s = 0; s < 10 && bike.speed > 0.2; s += dt) {
      bike.step(dt, world);
      expect(bike.body.up.y, 'stays upright').toBeGreaterThan(0.98);
    }
    expect(Math.abs(bike.body.position.z)).toBeLessThan(38);
    expect(spec.cornering).toBe(1.04);
  });

  it('leans into turns, never past 52°', () => {
    expect(leanAngle(10, 0)).toBe(0);
    // Turning left (positive yaw rate) leans left (positive roll toward -x).
    expect(leanAngle(10, 0.5)).toBeGreaterThan(0.3);
    expect(leanAngle(10, -0.5)).toBeLessThan(-0.3);
    expect(Math.abs(leanAngle(60, 3))).toBeLessThanOrEqual((52 * Math.PI) / 180 + 1e-9);
    // The sport bike at its 1.04 g leans about 46°.
    expect((leanAngle(20, (1.04 * 9.81) / 20) * 180) / Math.PI).toBeGreaterThan(45.5);
  });

  it.each(bikes.map((b) => [b.style, b] as const))('%s model has two wheels in line at its wheelbase', (_, spec) => {
    const model = bikeModel(spec);
    expect(model.wheels).toHaveLength(2);
    const [front, rear] = model.wheels;
    expect(front.position[0]).toBeCloseTo(0, 6);
    expect(rear.position[0]).toBeCloseTo(0, 6);
    expect(rear.position[2] - front.position[2]).toBeCloseTo(spec.wheelbase, 3);
    expect(front.position[1]).toBeCloseTo(spec.wheelRadius, 3);
    expect(model.body.triangleCount).toBeLessThan(1200);
    expect(model.seat[1]).toBeGreaterThan(spec.wheelRadius);
  });
});

describe('riding pose', () => {
  const still: Motion = { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: 1.62 };
  const pose = (riding: Motion['riding'], seconds = 1) => {
    const a = new Animator();
    const out = [];
    for (let t = 0; t < seconds; t += 1 / 60) out.push(a.update(1 / 60, { ...still, riding }));
    return out;
  };

  it.each(bikeStyles)('%s has a bar under each palm with room for the hand', (style) => {
    const { body, hand: [x, y, z] } = bikeModel(specs[style]);
    // Look straight down at the grip. Only the upper half of the tube should
    // sit above the palm center, even on the bike with hand guards.
    const top: number[] = [];
    const v = body.positions;
    for (let i = 0; i < v.length; i += 9) {
      if (Math.max(v[i + 1], v[i + 4], v[i + 7]) > y + 0.08) continue; // Mirrors above the grips
      for (let j = i; j < i + 9; j += 3) top.push(v[j], v[j + 2], -v[j + 1]);
    }
    for (const side of [-1, 1]) {
      const radius = -frontDepth(top, side * x, z, top.length / 3) - y;
      expect(radius).toBeGreaterThan(0.009);
      expect(radius).toBeLessThan(0.023);
    }
  });

  it.each(bikeStyles)('%s puts each palm on the bar with a bent elbow across rider sizes', (style) => {
    const model = bikeModel(specs[style]);
    const hand = new V3(...model.hand).sub(new V3(...model.seat));
    for (const height of [1.2, 1.3, heroLook.height, 1.95]) {
      const rig = bodyRig(personModel({ ...heroLook, height }));
      const riding = { posture: postureOf(style), pedal: 0, bike: model };
      const p = new Animator(rig).update(1 / 60, { ...still, height, riding });
      const hips = rig.bones.torso.pivot;
      for (const side of ['left', 'right'] as const) {
        const target = new V3(side === 'left' ? -hand.x : hand.x, hand.y, hand.z);
        const palm = handPoint(rig, p, side).sub(hips);
        expect(palm.sub(target).length(), `${height} m, ${side}`).toBeLessThan(0.005);
        expect(p.joints[`${side}Forearm`][0]).toBeGreaterThan(10);
      }
    }
  });

  const seated = (model: BikeModel, height: number) => {
    const person = personModel({ ...heroLook, height });
    const rig = bodyRig(person);
    const animator = new Animator(rig);
    const hip = rig.bones.torso.pivot;
    const poseAt = (phase: number) => {
      const riding = { posture: postureOf(model.style), pedal: 0, bike: model, phase };
      return animator.update(1 / 60, { ...still, height, riding });
    };
    return { person, rig, hip, poseAt };
  };

  it.each(bikeStyles)('%s keeps both shoes level on the supports through the whole stroke', (style) => {
    const bike = bikeModel(specs[style]);
    for (const height of [1.3, heroLook.height, 1.95]) {
      const { person, rig, hip, poseAt } = seated(bike, height);
      for (let k = 0; k < (bike.crank ? 24 : 1); k++) {
        const phase = k * Math.PI / 12;
        const pose = poseAt(phase);
        const frames = boneFrames(person, pose);
        const legs = jointFrames(rig.bones, pose);
        for (const [i, side] of (['left', 'right'] as const).entries()) {
          const sign = i ? 1 : -1;
          const [x, y, z] = bike.support;
          const target = new V3(sign * x, y, z);
          if (bike.crank) {
            const angle = phase + bike.crank.start;
            target.y -= sign * bike.crank.radius * Math.sin(angle);
            target.z -= sign * bike.crank.radius * Math.cos(angle);
          }
          const shoe = frames[skinBoneCount + i];
          const sole = shoe.origin.add(shoe.rotation.rotate(new V3(0, -height * 0.06 / 1.75, -height * 0.055)));
          const foot = sole.sub(hip).add(new V3(...bike.seat));
          expect(foot.sub(target).length(), `${height}m ${side} at ${k}`).toBeLessThan(0.004);
          expect(shoe.rotation.rotate(V3.up).y).toBeGreaterThan(0.999);
          const knee = legs[`${side}Shin`].origin;
          expect(sign * knee.x).toBeGreaterThan(bike.crank ? 0.06 : 0.18);
          expect(pose.joints[`${side}Shin`][0]).toBeLessThan(-5);
        }
      }
    }
  });

  it('keeps trouser cuffs joined to the shoes when short riders reach the dirt bike pegs', () => {
    const bike = bikeModel(specs.dirtBike);
    const { person, poseAt } = seated(bike, 1.3);
    const pose = poseAt(0);
    const posed = posedPerson(person, pose).positions;
    const ankle = boneFrames(person, pose)[skinBoneCount + 1].origin;
    const rest = person.shell.mesh.positions;
    const hem = [];
    for (let i = 0; i < rest.length; i += 3) {
      if (rest[i] > 0 && rest[i + 1] < 0.08) hem.push(posed[i + 1]);
    }
    expect(Math.max(...hem)).toBeLessThan(ankle.y + 0.01);
  });

  it.each(['dirtBike', 'sportBike', 'cruiser', 'scooter'] as const)('%s keeps the bent legs outside the bodywork', (style) => {
    const bike = bikeModel(specs[style]);
    // Project the bodywork from the right, then compare each leg vertex
    // with the outer surface at that height and distance along the bike.
    const v = bike.body.positions;
    const sideView = v.map((x, i) => i % 3 === 0 ? v[i + 2] : i % 3 === 2 ? -v[i - 2] : x);
    for (const height of [1.3, heroLook.height, 1.95]) {
      const { person, hip, poseAt } = seated(bike, height);
      const points = posedPerson(person, poseAt(0)).positions;
      let worst = 0;
      for (let i = 0; i < points.length; i += 3) {
        const x = Math.abs(points[i]), y = points[i + 1] - hip.y + bike.seat[1], z = points[i + 2] + bike.seat[2];
        if (y < bike.support[1] + 0.002 || y > bike.seat[1] - 0.04) continue;
        const width = -frontDepth(sideView, z, y, bike.body.vertexCount);
        worst = Math.max(worst, width - x);
      }
      expect(worst, `${height} m`).toBeLessThan(0.002);
    }
  });

  it.each(['bmx', 'roadBike', 'mountainBike'] as const)('%s holds the pedal stroke while coasting, then resumes', (style) => {
    const a = new Animator();
    const bike = bikeModel(specs[style]);
    const step = (throttle: number) => {
      const riding = { posture: 'bicycle' as const, bike, pedal: pedalRate(specs[style], 6, throttle) };
      const { leftThigh, rightThigh, leftShin, rightShin } = a.update(1 / 30, { ...still, riding }).joints;
      return [leftThigh, rightThigh, leftShin, rightShin];
    };
    const start = step(1);
    const moving = step(1);
    expect(moving).not.toEqual(start);
    for (let i = 0; i < 15; i++) expect(step(0)).toEqual(moving);
    expect(step(-1)).toEqual(moving);
    expect(step(1)).not.toEqual(moving);
  });

  it('sits with bent hips and knees, and pedals in opposite phase', () => {
    const poses = pose({ posture: 'bicycle', pedal: 6 });
    for (const p of poses) {
      expect(p.joints.leftThigh[0]).toBeGreaterThan(30);
      expect(p.joints.leftShin[0]).toBeLessThan(-20);
    }
    const left = poses.map((p) => p.joints.leftThigh[0]);
    expect(Math.max(...left) - Math.min(...left)).toBeGreaterThan(20);
    for (const p of poses.slice(10)) expect(Math.abs(p.joints.leftThigh[0] - 70 + (p.joints.rightThigh[0] - 70))).toBeLessThan(2);
    // Coasting: legs still.
    const coast = pose({ posture: 'bicycle', pedal: 0 }).map((p) => p.joints.leftThigh[0]);
    expect(Math.max(...coast) - Math.min(...coast)).toBeLessThan(1);
  });

  it('puts the cruiser rider’s feet forward and tucks the sport bike rider', () => {
    const cruiser = pose({ posture: 'cruiser', pedal: 0 }).at(-1)!;
    const sport = pose({ posture: 'sport', pedal: 0 }).at(-1)!;
    expect(cruiser.joints.leftThigh[0]).toBeGreaterThan(sport.joints.leftThigh[0] - 5);
    expect(cruiser.joints.leftShin[0]).toBeGreaterThan(sport.joints.leftShin[0]);
    expect(sport.joints.torso[0]).toBeLessThan(cruiser.joints.torso[0] - 20);
  });
});

describe('the prompt to get on', () => {
  it('rides and gets off every two-wheeler, and enters and exits anything else', () => {
    const all = Object.values(specs);
    const twoWheelers = all.filter((s) => s.kind === 'car' && s.bike);
    expect(twoWheelers.length).toBeGreaterThanOrEqual(7);
    for (const s of twoWheelers) expect(boardVerbs(s), s.name).toEqual({ on: 'Ride', off: 'Get off' });
    for (const s of all.filter((s) => !(s.kind === 'car' && s.bike))) expect(boardVerbs(s), s.name).toEqual({ on: 'Enter', off: 'Exit' });
    expect(boardVerbs(specs.mountainBike).on).toBe('Ride');
    expect(boardVerbs(specs.cruiser).on).toBe('Ride');
    expect(boardVerbs(specs.sedan).on).toBe('Enter');
  });
});
