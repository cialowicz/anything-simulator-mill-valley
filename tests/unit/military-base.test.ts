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

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readFileSync('public/data/mill-valley.bin');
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
    expect(militarySizes.bigHangar.door).toBeGreaterThan(specs.cargo.wingspan + 4);
    expect(militarySizes.bigHangar.depth).toBeGreaterThan(specs.cargo.length + 4);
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
