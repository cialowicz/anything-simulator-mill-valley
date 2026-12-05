// Bolinas Mesa Air Base's buildings (specs/38-military-base.md).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, pointInRing, type MapJson } from '../../src/world/map';
import { allAirfieldProps, ObstacleGrid } from '../../src/world/solids';
import { baseFrame, militaryBaseProps, militaryFootprint, militarySizes, militaryVehicleSpots } from '../../src/world/military-base';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { propModel, type PropKind } from '../../src/world/models';
import { specs, type CarSpec, type PlaneSpec } from '../../src/gameplay/vehicles';
import { testGame, hold } from './helpers';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const base = world.airfields.find((f) => f.military)!;

describe('the base', () => {
  it('is Bolinas Mesa Air Base, with a flight line and grounds', () => {
    expect(base).toBeDefined();
    expect(base.name).toBe('Bolinas Mesa Air Base');
    expect(base.grounds!.length).toBe(4);
  });
});

describe('its buildings', () => {
  const props = militaryBaseProps(base);
  const count = (kind: PropKind) => props.filter((p) => p.kind === kind).length;

  it('has everything a base needs', () => {
    expect(count('shelter')).toBe(4);
    expect(count('bigHangar')).toBe(2);
    expect(count('controlTower')).toBe(1);
    expect(count('headquarters')).toBe(1);
    expect(count('flagpole')).toBe(1);
    expect(count('messHall')).toBe(1);
    expect(count('barracks')).toBe(3);
    expect(count('motorPool')).toBe(1);
    expect(count('fuelTank')).toBe(3);
    expect(count('waterTower')).toBe(1);
    expect(count('radarDome')).toBe(1);
    expect(count('obstacleCourse')).toBe(1);
    expect(count('firingRange')).toBe(1);
    expect(count('helipad')).toBe(3);
    expect(count('guardHouse')).toBe(1);
    expect(count('fence')).toBeGreaterThanOrEqual(150);
    // The civilian airfield's hangar and picnic tables aren't here.
    expect(count('hangar')).toBe(0);
    expect(count('picnicTable')).toBe(0);
    // The renderer and the physics see the same buildings.
    expect(allAirfieldProps(world).filter((p) => p.kind === 'barracks')).toHaveLength(3);
  });

  it('stands everything on the level pad, inside the base and clear of the runway', () => {
    const frame = baseFrame(base);
    const area = [...base.apron, ...base.grounds!];
    for (const p of props) {
      if (p.kind === 'windsock') continue;
      const inside = pointInRing(base.apron, p.x, p.z) || pointInRing(base.grounds!, p.x, p.z);
      expect(inside, `${p.kind} at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`).toBe(true);
      expect(Math.abs(world.terrain.heightAt(p.x, p.z) - base.apronElevation), p.kind).toBeLessThan(0.15);
      // Its footprint stays off the runway strip.
      const { s } = frame.local(p.x, p.z);
      const f = militaryFootprint(p.kind, frame.turn(p.yaw));
      expect(s - f.hs, p.kind).toBeGreaterThan(base.width / 2 + 10);
    }
    expect(area.length).toBe(8);
  });

  it('keeps every building clear of the others', () => {
    const frame = baseFrame(base);
    const solid = props.filter((p) => p.kind !== 'windsock' && p.kind !== 'helipad');
    const boxes = solid.map((p) => {
      const { t, s } = frame.local(p.x, p.z);
      return { p, t, s, ...militaryFootprint(p.kind, frame.turn(p.yaw)) };
    });
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i],
          b = boxes[j];
        // Fence panels meet end to end.
        if (a.p.kind === 'fence' && b.p.kind === 'fence') continue;
        const overlap = Math.abs(a.t - b.t) < a.ht + b.ht - 0.01 && Math.abs(a.s - b.s) < a.hs + b.hs - 0.01;
        expect(overlap, `${a.p.kind} and ${b.p.kind}`).toBe(false);
      }
    // The helipads lie clear of everything solid.
    for (const h of props.filter((p) => p.kind === 'helipad')) {
      const { t, s } = frame.local(h.x, h.z);
      for (const b of boxes) expect(Math.abs(b.t - t) < b.ht + 12 && Math.abs(b.s - s) < b.hs + 12, `helipad and ${b.p.kind}`).toBe(false);
    }
  });

  it('opens the shelters and hangars toward the runway, big enough for their airplanes', () => {
    const frame = baseFrame(base);
    for (const p of props.filter((q) => q.kind === 'shelter' || q.kind === 'bigHangar')) {
      // A model's front is -z: turned by its yaw, it should point back across the runway.
      const front = { x: -Math.sin(p.yaw), z: -Math.cos(p.yaw) };
      expect(front.x * frame.out.x + front.z * frame.out.z).toBeLessThan(-0.99);
    }
    expect(militarySizes.bigHangar.door).toBeGreaterThan(specs.spooky.wingspan + 4);
    expect(militarySizes.bigHangar.depth).toBeGreaterThan(specs.spooky.length + 4);
    expect(militarySizes.shelter.door).toBeGreaterThan(specs.jet.wingspan + 4);
    expect(militarySizes.shelter.depth).toBeGreaterThan(specs.jet.length + 4);
  });

  it.each(['shelter', 'bigHangar', 'headquarters', 'messHall', 'barracks', 'motorPool', 'fuelTank', 'waterTower', 'radarDome', 'flagpole', 'obstacleCourse', 'firingRange', 'helipad', 'guardHouse', 'fence'] as const)(
    'the %s is well formed and in budget',
    (kind) => {
      const m = propModel(kind);
      expect(m.triangleCount).toBeGreaterThan(0);
      expect(m.triangleCount).toBeLessThan(kind === 'fence' ? 60 : 2500);
      expect(m.positions.every((v) => Number.isFinite(v))).toBe(true);
      // Standing on the ground: nothing far below the base.
      expect(Math.min(...m.positions.filter((_, i) => i % 3 === 1))).toBeGreaterThan(-0.05);
    },
  );
});

describe('its vehicles', () => {
  it('parks three Humvees and three tanks on the grounds in front of the motor pool, clear of everything', () => {
    const spots = militaryVehicleSpots(base).filter((v) => v.model === 'humvee' || v.model === 'tank');
    expect(spots.filter((v) => v.model === 'humvee')).toHaveLength(3);
    expect(spots.filter((v) => v.model === 'tank')).toHaveLength(3);
    const frame = baseFrame(base);
    const props = militaryBaseProps(base).filter((p) => p.kind !== 'windsock' && p.kind !== 'helipad');
    // A vehicle's footprint in the base frame (they face the runway); the tank's gun reaches 2.2 m past its nose.
    const box = (v: (typeof spots)[number]) => {
      const spec = specs[v.model] as CarSpec;
      const { t, s } = frame.local(v.x, v.z);
      const reach = v.model === 'tank' ? 2.2 : 0;
      return { t, s: s - reach / 2, ht: spec.width / 2, hs: spec.length / 2 + reach / 2 };
    };
    for (const v of spots) {
      expect(pointInRing(base.grounds!, v.x, v.z), v.id).toBe(true);
      expect(Math.abs(frame.turn(v.yaw))).toBeLessThan(1e-9);
      const a = box(v);
      for (const p of props) {
        const { t, s } = frame.local(p.x, p.z);
        const f = militaryFootprint(p.kind, frame.turn(p.yaw));
        expect(Math.abs(a.t - t) < a.ht + f.ht + 1 && Math.abs(a.s - s) < a.hs + f.hs + 1, `${v.id} and ${p.kind}`).toBe(false);
      }
      for (const w of spots) {
        if (w === v) continue;
        const b = box(w);
        expect(Math.abs(a.t - b.t) < a.ht + b.ht + 1 && Math.abs(a.s - b.s) < a.hs + b.hs + 1, `${v.id} and ${w.id}`).toBe(false);
      }
    }
    // They're in the town's fleet.
    const ids = new Set(millValleyLayout(world).vehicles.map((v) => v.id));
    for (const v of spots) expect(ids.has(v.id)).toBe(true);
  });
});

describe('its F-16s', () => {
  it('stand inside the three westernmost shelters, noses toward the runway, clear of the walls', () => {
    const jets = militaryVehicleSpots(base).filter((v) => v.model === 'f16');
    expect(jets.map((j) => j.id)).toEqual(['base-f16-0', 'base-f16-1', 'base-f16-2']);
    const frame = baseFrame(base);
    const spec = specs.f16 as PlaneSpec;
    const shelters = militaryBaseProps(base)
      .filter((p) => p.kind === 'shelter')
      .map((p) => frame.local(p.x, p.z))
      .sort((a, b) => a.t - b.t);
    jets.forEach((j, i) => {
      expect(Math.abs(frame.turn(j.yaw))).toBeLessThan(1e-9);
      const { t, s } = frame.local(j.x, j.z);
      const shelter = shelters[i];
      // Wingtips 2 m inside the door's width, and nose to tail inside the shelter's depth.
      expect(Math.abs(t - shelter.t) + spec.wingspan / 2).toBeLessThan(militarySizes.shelter.door / 2 - 2);
      expect(Math.abs(s - shelter.s) + spec.length / 2).toBeLessThan(militarySizes.shelter.depth / 2 - 1);
    });
  });
});

describe('its Apaches', () => {
  it('stand one on each helipad, their rotors clear of every building and of each other', () => {
    const apaches = militaryVehicleSpots(base).filter((v) => v.model === 'apache');
    const pads = militaryBaseProps(base).filter((p) => p.kind === 'helipad');
    expect(apaches).toHaveLength(3);
    const frame = baseFrame(base);
    const radius = (specs.apache as PlaneSpec).rotor!.radius;
    for (const a of apaches) {
      expect(pads.some((p) => Math.hypot(p.x - a.x, p.z - a.z) < 0.5)).toBe(true);
      const { t, s } = frame.local(a.x, a.z);
      for (const p of militaryBaseProps(base)) {
        if (p.kind === 'helipad' || p.kind === 'windsock') continue;
        const q = frame.local(p.x, p.z);
        const f = militaryFootprint(p.kind, frame.turn(p.yaw));
        // The nearest point of the building's footprint, from the rotor's center.
        const dt = Math.max(0, Math.abs(q.t - t) - f.ht),
          ds = Math.max(0, Math.abs(q.s - s) - f.hs);
        expect(Math.hypot(dt, ds), `${a.id} and ${p.kind}`).toBeGreaterThan(radius + 2);
      }
      for (const b of apaches) if (b !== a) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(2 * radius + 4);
    }
  });
});

describe('its AC-130', () => {
  it('stands on the apron in front of the big hangars, nose to the runway, wings clear of every building and vehicle', () => {
    const [gunship] = militaryVehicleSpots(base).filter((v) => v.model === 'spooky');
    expect(gunship.id).toBe('base-spooky');
    const frame = baseFrame(base);
    expect(Math.abs(frame.turn(gunship.yaw))).toBeLessThan(1e-9);
    const spec = specs.spooky as PlaneSpec;
    const { t, s } = frame.local(gunship.x, gunship.z);
    for (const p of militaryBaseProps(base)) {
      if (p.kind === 'windsock') continue;
      const q = frame.local(p.x, p.z);
      const f = militaryFootprint(p.kind, frame.turn(p.yaw));
      const clear = Math.abs(q.t - t) > f.ht + spec.wingspan / 2 + 3 || Math.abs(q.s - s) > f.hs + spec.length / 2 + 3;
      expect(clear, p.kind).toBe(true);
    }
    for (const v of militaryVehicleSpots(base)) if (v.id !== gunship.id) expect(Math.hypot(v.x - gunship.x, v.z - gunship.z), v.id).toBeGreaterThan(spec.wingspan / 2 + 8);
    // Clear of the runway, on the apron's level ground.
    expect(s - spec.length / 2).toBeGreaterThan(30);
  });
});

describe('solid buildings', () => {
  it('stops you walking into a barracks wall', () => {
    const props = militaryBaseProps(base);
    const grid = ObstacleGrid.ofProps(props);
    // A flat world at the base's height, with the base's buildings standing in it.
    const game = testGame({ height: () => base.apronElevation, obstacles: (x: number, z: number, r: number) => grid.near(x, z, r) });
    game.resume();
    const barracks = props.find((p) => p.kind === 'barracks')!;
    // From 15 m out in front of it, walk at it.
    const front = { x: -Math.sin(barracks.yaw), z: -Math.cos(barracks.yaw) };
    Object.assign(game.walker, { x: barracks.x + front.x * 15, z: barracks.z + front.z * 15, y: base.apronElevation, yaw: barracks.yaw });
    // Facing the building: turned around from its front.
    game.walker.yaw = barracks.yaw + Math.PI;
    hold(game, ['KeyW'], 6);
    const d = Math.hypot(game.walker.x - barracks.x, game.walker.z - barracks.z);
    expect(d).toBeGreaterThan(militaryFootprint('barracks', 0).hs - 0.5);
  });
});

describe('arriving at the base', () => {
  it('puts you just behind the row of Humvees and tanks, facing the runway', () => {
    const layout = millValleyLayout(world);
    const place = layout.places.find((p) => p.name === 'Bolinas Mesa Air Base')!.place;
    const frame = baseFrame(base);
    expect(pointInRing(base.grounds!, place.x, place.z)).toBe(true);
    expect(Math.abs(frame.turn(place.yaw))).toBeLessThan(1e-9);
    const row = militaryVehicleSpots(base);
    const nearest = (model: string) => Math.min(...row.filter((v) => v.model === model).map((v) => Math.hypot(v.x - place.x, v.z - place.z)));
    expect(nearest('humvee')).toBeLessThan(20);
    expect(nearest('tank')).toBeLessThan(20);
    // Behind them (farther from the runway), not standing in one.
    const { s } = frame.local(place.x, place.z);
    for (const v of row.filter((v) => v.model === 'humvee' || v.model === 'tank')) expect(s - frame.local(v.x, v.z).s).toBeGreaterThan((specs[v.model] as CarSpec).length / 2 + 2);
    const y = world.ground(place.x, place.z, 1e4).y;
    expect(world.solid(place.x, place.z, 0.5, y + 0.2, y + 1.6)).toBeNull();
    // The Humvees are the car waiting there: no hatchback on the base.
    const onBase = (v: { x: number; z: number }) => pointInRing(base.apron, v.x, v.z) || pointInRing(base.grounds!, v.x, v.z);
    expect(layout.vehicles.filter((v) => onBase(v) && v.model === 'hatchback')).toHaveLength(0);
  });
});

describe('military vehicles at Richardson Bay Airfield', () => {
  const field = world.airfields.find((f) => f.name === 'Richardson Bay Airfield')!;
  const layout = millValleyLayout(world);
  const reach = (v: { model: keyof typeof specs }) => {
    const s = specs[v.model];
    return s.kind === 'plane' ? s.wingspan / 2 : Math.max(s.length, s.width) / 2;
  };

  it('parks two Humvees, two Apaches and two F-16s on its apron, clear of everything', () => {
    const ours = layout.vehicles.filter((v) => v.id.startsWith('rb-'));
    for (const model of ['humvee', 'apache', 'f16'] as const) expect(ours.filter((v) => v.model === model), model).toHaveLength(2);
    expect(ours).toHaveLength(6);
    const frame = baseFrame(field);
    const props = allAirfieldProps(world);
    for (const v of ours) {
      const r = reach(v);
      // Wholly on the apron, facing the runway, off the runway and the roads.
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        expect(pointInRing(field.apron, v.x + Math.cos(a) * r, v.z + Math.sin(a) * r), v.id).toBe(true);
      }
      expect(Math.abs(frame.turn(v.yaw))).toBeLessThan(1e-9);
      expect(world.onRunway(v.x, v.z)).toBe(false);
      expect(world.solid(v.x, v.z, r, field.apronElevation + 0.2, field.apronElevation + 3), v.id).toBeNull();
      for (const p of props) if (p.kind !== 'windsock') expect(Math.hypot(p.x - v.x, p.z - v.z), `${v.id} and ${p.kind}`).toBeGreaterThan(r + 2);
      // At least 1 m beyond the reach of every other vehicle.
      for (const w of layout.vehicles) if (w !== v) expect(Math.hypot(w.x - v.x, w.z - v.z), `${v.id} and ${w.id}`).toBeGreaterThan(r + reach(w) + 1);
    }
  });

  /** Vehicles whose reach comes within `half` of the stretch from `from` to `to` (each a point in the runway's frame). */
  const inTheWay = (from: { t: number; s: number }, to: { t: number; s: number }, half: number, except: string) => {
    const frame = baseFrame(field);
    const dt = to.t - from.t,
      ds = to.s - from.s;
    const l2 = dt * dt + ds * ds;
    return layout.vehicles.filter((w) => {
      if (w.id === except) return false;
      const p = frame.local(w.x, w.z);
      const k = Math.max(0, Math.min(1, ((p.t - from.t) * dt + (p.s - from.s) * ds) / l2));
      return Math.hypot(p.t - (from.t + dt * k), p.s - (from.s + ds * k)) < half + reach(w);
    });
  };
  const airplanes = () =>
    layout.vehicles.filter((v) => {
      const s = specs[v.model];
      const p = baseFrame(field).local(v.x, v.z);
      // Not the helicopter, nor the gyrocopter: they turn on the spot and taxi any way out.
      return s.kind === 'plane' && !s.rotor && !s.gyro && Math.abs(p.t) < 200 && p.s > 0 && p.s < 250;
    });

  it('leaves the gyrocopter a clear way across to the runway, its rotor and 2 m wide', () => {
    const frame = baseFrame(field);
    const g = layout.vehicles.find((v) => v.id === 'gyro')!;
    const at = frame.local(g.x, g.z);
    const half = (specs.gyro as PlaneSpec).gyro!.radius + 2;
    expect(inTheWay(at, { t: at.t, s: field.width / 2 }, half, 'gyro').map((w) => w.id)).toEqual([]);
  });

  it('leaves every airplane a clear way straight ahead to the runway, a wingspan and 2 m wide', () => {
    const frame = baseFrame(field);
    expect(airplanes().map((v) => v.id).sort()).toEqual(['cargo', 'jet', 'plane', 'rb-f16-0', 'rb-f16-1']);
    for (const v of airplanes()) {
      const spec = specs[v.model] as PlaneSpec;
      const at = frame.local(v.x, v.z);
      expect(Math.abs(frame.turn(v.yaw)), v.id).toBeLessThan(1e-3);
      const half = spec.wingspan / 2 + 2;
      // From its nose to the runway's edge.
      const nose = { t: at.t, s: at.s - spec.length / 2 };
      expect(inTheWay(nose, { t: at.t, s: field.width / 2 }, half, v.id).map((w) => w.id), v.id).toEqual([]);
    }
  });

  it("keeps the flight line's lane clear past the A-37B to the end of the apron, where it taxis out", () => {
    const frame = baseFrame(field);
    const jet = layout.vehicles.find((v) => v.id === 'jet')!;
    const at = frame.local(jet.x, jet.z);
    const end = Math.max(...field.apron.map((p) => frame.local(p.x, p.z).t));
    const half = (specs.jet as PlaneSpec).wingspan / 2 + 2;
    // From just right of where it turns (the arrival's SUV waits off its left wingtip).
    expect(inTheWay({ t: at.t + 4, s: at.s }, { t: end + 200, s: at.s }, half, 'jet').map((w) => w.id)).toEqual([]);
  });
});
