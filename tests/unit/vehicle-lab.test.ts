// The drivable lab at Bolinas Mesa Air Base (specs/67-dynamics-lab.md#the-drivable-lab-lab): its
// row of vehicles and its cones on the real map, the driving models O steps through, the readout's gauge, and the
// cones themselves.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseMap, type MapJson } from '../../src/world/map';
import { readTerrain } from './map-files';
import { baseFrame, militaryBaseProps, militaryFootprint, militaryVehicleSpots, airfieldMilitarySpots } from '../../src/world/military-base';
import { specs, type CarSpec } from '../../src/gameplay/vehicles';
import { LabGauge, labDepth, labModels, labSearch, nextDrivingModel, vehicleLabLayout, vehicleLabRules, wantsLab } from '../../src/gameplay/vehicle-lab';
import { driveAs } from '../../src/gameplay/driving-model';
import { Car } from '../../src/physics/car';
import { Furniture, poleRules } from '../../src/gameplay/furniture';
import { V3 } from '../../src/physics/math';
import { proving } from '../../src/lab/worlds';
import { PathFollower, SpeedHold, polyline } from '../../src/lab/driver';

const bin = readTerrain();
const world = parseMap(JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const base = world.airfields.find((f) => f.military)!;
const frame = baseFrame(base);
const lab = vehicleLabLayout(base);

/** A parked vehicle's footprint in the base's frame: t (along) and s (out) ranges. */
function box(spot: { model: string; x: number; z: number }) {
  const spec = specs[spot.model as keyof typeof specs] as CarSpec;
  const { t, s } = frame.local(spot.x, spot.z);
  const { ahead, behind } = labDepth(spec);
  // Nosed toward the runway (s falling): the front bumper is `ahead` nearer it than the center.
  return { t0: t - spec.width / 2, t1: t + spec.width / 2, s0: s - ahead, s1: s + behind };
}

describe('the address', () => {
  it('turns the lab on with ?lab and starts there unless ?at= says otherwise', () => {
    expect(wantsLab('?lab')).toBe(true);
    expect(wantsLab('?quality=low&lab')).toBe(true);
    expect(wantsLab('?quality=low')).toBe(false);
    expect(new URLSearchParams(labSearch('?lab&quality=low')).get('at')).toBe(vehicleLabRules.place);
    expect(new URLSearchParams(labSearch('?lab&at=Downtown')).get('at')).toBe('Downtown');
    expect(labSearch('?quality=low')).toBe('?quality=low');
  });
});

describe('the row of vehicles', () => {
  it('has every wheeled vehicle including the Formula 88 once, excluding the tracked tank', () => {
    const models = labModels();
    expect(models).toContain('formula');
    expect(models).toHaveLength(35);
    expect(lab.vehicles.find((v) => v.model === 'formula')?.id).toBe('lab-formula');
    expect(models).not.toContain('tank');
    for (const m of ['sedan', 'sport', 'offroad', 'dirtBike', 'mountainBike', 'bus', 'transporter', 'snowmobile', 'maluch', 'nightcar'] as const) expect(models).toContain(m);
    expect(new Set(models).size).toBe(models.length);
    expect(lab.vehicles.map((v) => v.model)).toEqual(models);
    expect(lab.vehicles.every((v) => v.id === `lab-${v.model}`)).toBe(true);
  });

  it('stands on the apron, level, nosed toward the runway, 1.8 m apart', () => {
    const boxes = lab.vehicles.map(box);
    for (const [i, v] of lab.vehicles.entries()) {
      const b = boxes[i];
      // The base's frame is a hair off square (its runway's far end is 0.8 m off the line), so a few cm either way.
      expect(Math.abs(b.s0 - vehicleLabRules.row.s), v.model).toBeLessThan(0.25);
      expect(Math.cos(v.yaw - frame.facing), v.model).toBeCloseTo(1, 6);
      for (const [t, s] of [[b.t0, b.s0], [b.t1, b.s0], [b.t0, b.s1], [b.t1, b.s1]]) {
        const p = frame.world(t, s);
        const g = world.ground(p.x, p.z, 1e4);
        expect(g.surface, `${v.model} at t ${t.toFixed(0)} s ${s.toFixed(0)}`).toBe('pavement');
        expect(Math.abs(g.y - base.apronElevation), v.model).toBeLessThan(0.3);
      }
    }
    const byT = [...boxes].sort((a, b) => a.t0 - b.t0);
    for (let i = 1; i < byT.length; i++) expect(byT[i].t0 - byT[i - 1].t1).toBeGreaterThan(vehicleLabRules.row.gap - 0.01);
  });

  it('keeps clear of the base: its buildings, aircraft and vehicles', () => {
    const boxes = lab.vehicles.map(box);
    const clear = (t: number, s: number, ht: number, hs = ht) => boxes.every((b) => t + ht < b.t0 - 1 || t - ht > b.t1 + 1 || s + hs < b.s0 - 1 || s - hs > b.s1 + 1);
    for (const p of militaryBaseProps(base)) {
      const { t, s } = frame.local(p.x, p.z);
      const f = militaryFootprint(p.kind, frame.turn(p.yaw));
      expect(clear(t, s, f.ht, f.hs), `${p.kind} at t ${t.toFixed(0)} s ${s.toFixed(0)}`).toBe(true);
    }
    for (const p of [...militaryVehicleSpots(base), ...airfieldMilitarySpots(base)]) {
      const { t, s } = frame.local(p.x, p.z);
      expect(clear(t, s, 9), `${p.model} at t ${t.toFixed(0)} s ${s.toFixed(0)}`).toBe(true);
    }
  });

  it('starts you on foot between the row and the runway, facing the row', () => {
    const { t, s } = frame.local(lab.place.x, lab.place.z);
    expect(s).toBeGreaterThan(33);
    expect(s).toBeLessThan(vehicleLabRules.row.s - 2);
    expect(t).toBeGreaterThan(Math.min(...lab.vehicles.map((v) => frame.local(v.x, v.z).t)));
    expect(world.ground(lab.place.x, lab.place.z, 1e4).surface).toBe('pavement');
    // Facing away from the runway: toward the row.
    expect(Math.cos(lab.place.yaw - frame.facing - Math.PI)).toBeCloseTo(1, 6);
  });
});

describe('the cones', () => {
  it('stand on the runway: a slalom, a lane change and a skidpad', () => {
    expect(lab.cones.length).toBeGreaterThan(10 + 25 + 20);
    for (const c of lab.cones) {
      const { t, s } = frame.local(c.x, c.z);
      expect(Math.abs(s), `cone at t ${t.toFixed(0)}`).toBeLessThan(base.width / 2 - 0.5);
      expect(t).toBeGreaterThan(500);
      expect(t).toBeLessThan(1090);
      expect(world.ground(c.x, c.z, 1e4).surface).toBe('pavement');
    }
    const slalom = lab.cones.filter((c) => frame.local(c.x, c.z).t < vehicleLabRules.lane.t0 - 30);
    expect(slalom.length).toBe(vehicleLabRules.slalom.count);
    // In the world, since the base's frame is a hair off square this far down the runway.
    const { t: ct, radius } = vehicleLabRules.skidpad;
    const center = frame.world(ct, 0);
    const ring = lab.cones.map((c) => Math.hypot(c.x - center.x, c.z - center.z)).filter((r) => r < radius + 1);
    expect(ring.length).toBe(vehicleLabRules.skidpad.cones + 1);
    for (const r of ring) expect(r < 0.01 || Math.abs(r - radius) < 0.01).toBe(true);
  });

  it('tip at 2 m/s at no cost to the car, and stand back up 5 s after landing, even in sight', () => {
    const furniture = new Furniture([{ kind: 'cone', x: 0, z: -1, yaw: 0 }]);
    const striker = { physics: { footprint: () => [{ x: 0, z: 0, radius: 1, y0: 0.2, y1: 1.4 }], body: { velocity: { x: 0, y: 0, z: -2.1 }, mass: 1500 } } };
    const knocks: { keep: number; damage: number }[] = [];
    for (let i = 0; i < 20; i++) furniture.strike([striker], 1 / 60, (_, rule) => knocks.push(rule));
    expect(knocks.length).toBe(1);
    expect(knocks[0].keep).toBe(1);
    expect(knocks[0].damage).toBe(0);
    expect(poleRules.cone.breakSpeed).toBeLessThan(2);
    const seen = () => false;
    // 0.8 s to fall, then 5 s down.
    for (let i = 0; i < 55; i++) furniture.step(0.1, seen);
    expect(furniture.poles[0].state).toBe('down');
    for (let i = 0; i < 5; i++) furniture.step(0.1, seen);
    expect(furniture.poles[0].state).toBe('up');
  });
});

describe('the driving models O steps through', () => {
  it('leaves tracked vehicles on their own controls', () => {
    const tank = new Car(specs.tank);
    const aids = tank.aids;
    expect(driveAs(tank, 'unassisted')).toBe(false);
    expect(tank.aids).toBe(aids);
  });

  it('changes how the car handles without rebuilding the tires or changing motion', () => {
    expect((['default', 'realistic', 'unassisted'] as const).map(nextDrivingModel)).toEqual(['realistic', 'unassisted', 'default']);
    const car = new Car(specs.sedan);
    const tire = car.wheels[0].physical;
    car.body.velocity = car.body.forward.scale(15);
    expect(driveAs(car, 'realistic')).toBe(false);
    expect(driveAs(car, 'unassisted')).toBe(true);
    expect(Object.values(car.aids).some(Boolean)).toBe(false);
    expect(driveAs(car, 'default')).toBe(true);
    expect(car.handling).toBe('arcade');
    expect(Object.values(car.aids).every(Boolean)).toBe(true);
    expect(car.wheels[0].physical).toBe(tire);
    expect(car.speed).toBeCloseTo(15);
  });
});

describe('the readout', () => {
  it('reads lateral g and speed on a steady circle', () => {
    const spec = specs.sedan as CarSpec;
    const world = proving(spec, {});
    const radius = 45.72,
      speed = Math.sqrt(0.4 * 9.81 * radius);
    const points = Array.from({ length: 360 }, (_, i) => {
      const a = (i / 360) * 2 * Math.PI;
      return [radius - radius * Math.cos(a), -radius * Math.sin(a)] as [number, number];
    });
    const car = new Car(spec);
    car.place(world, 0, 0, 0);
    car.body.wake();
    car.body.velocity = new V3(0, 0, -speed);
    const follower = new PathFollower(polyline(points, true), (v) => Math.min(16, Math.max(6, 0.6 * v)), 0.015);
    const hold = new SpeedHold();
    const gauge = new LabGauge();
    const dt = 1 / 120;
    let reading = gauge.update(car, dt);
    for (let t = 0; t < 10; t += dt) {
      car.controls = { ...hold.update(car.speed, speed, dt), steer: follower.steer(car, dt), handbrake: false };
      car.step(dt, world);
      reading = gauge.update(car, dt);
    }
    expect(reading.kmh).toBeCloseTo(speed * 3.6, 0);
    expect(reading.g).toBeGreaterThan(0.38);
    expect(reading.g).toBeLessThan(0.42);
    expect(Math.abs(reading.slide)).toBeLessThan(5);
    expect(reading.sliding).toBe(null);
  });
});
