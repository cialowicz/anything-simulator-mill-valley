import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, pointInRing, type MapJson } from '../../src/world/map';
import { millValleyLayout, townAircraft } from '../../src/gameplay/fleet';
import { aimSpeed } from '../../src/gameplay/simulation';
import { hold, testGame } from './helpers';
import { Helicopter, heliRules } from '../../src/physics/helicopter';
import { flatWorld, type PhysicsWorld } from '../../src/physics/world';
import { specs, type PlaneSpec } from '../../src/gameplay/vehicles';
import { Quat, V3 } from '../../src/physics/math';
import { navLights } from '../../src/gameplay/nav-lights';
import { planeModel } from '../../src/world/models';
import { Forest } from '../../src/world/trees';
import { layOutParks } from '../../src/world/parks';
import { readTerrain } from './map-files';

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const centroid = (ring: { x: number; z: number }[]) => ({
  x: ring.reduce((t, p) => t + p.x, 0) / ring.length,
  z: ring.reduce((t, p) => t + p.z, 0) / ring.length,
});

const dt = 1 / 120;
const rad = Math.PI / 180;
const spec = specs.md500 as PlaneSpec;
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function run(h: Helicopter, world: PhysicsWorld, seconds: number, each?: (t: number) => boolean | void) {
  for (let t = 0; t < seconds; t += dt) {
    h.step(dt, world);
    if (each?.(t)) return;
  }
}

/** The collective that holds a level hover with the rotor up to speed. */
const hoverCollective = 1 / heliRules.maxThrust;

/** Parked on flat ground, someone at the controls, the rotor up to speed. */
function ready(world = flatWorld()) {
  const h = new Helicopter(spec);
  h.place(world, 0, 0, 0);
  h.driven = true;
  h.body.wake();
  h.controls.throttle = 1;
  h.rotor = 1;
  h.command = { collective: 0, pitch: 0, side: 0, heading: 0 };
  return { h, world };
}

/** Hovering at `height` meters, level, facing north, the collective at a hover. */
function hovering(height = 60) {
  const { h, world } = ready();
  h.body.position = new V3(0, height, 0);
  h.airborne = true;
  h.command.collective = hoverCollective;
  return { h, world };
}

describe('the MD 500', () => {
  it('is a five-seat helicopter on skids with a five-bladed rotor', () => {
    expect(spec.seats).toBe(5);
    expect(spec.pads).toBe(true);
    expect(spec.rotor!.blades).toBe(5);
    expect(spec.rotor!.radius * 2).toBeCloseTo(8.05, 2);
  });

  it('rests level on its skids, rotor still, until someone flies it', () => {
    const world = flatWorld();
    const h = new Helicopter(spec);
    h.place(world, 0, 0, 0);
    h.body.wake();
    run(h, world, 2);
    expect(h.wheels.every((w) => w.contact)).toBe(true);
    expect(Math.abs(Math.asin(h.body.forward.y))).toBeLessThan(1 * rad);
    expect(h.rotor).toBe(0);
    expect(h.crashed).toBe(false);
  });

  it('spools the rotor up before it can lift off', () => {
    const world = flatWorld();
    const h = new Helicopter(spec);
    h.place(world, 0, 0, 0);
    h.driven = true;
    h.body.wake();
    h.controls.throttle = 1;
    h.command = { collective: 0.8, pitch: 0, side: 0, heading: 0 };
    run(h, world, heliRules.spoolUp * 0.5);
    expect(h.airborne).toBe(false);
    run(h, world, heliRules.spoolUp + 4);
    expect(h.rotor).toBeGreaterThan(0.95);
    expect(h.airborne).toBe(true);
  });

  it('rests on its skids with less collective than a hover takes', () => {
    const { h, world } = ready();
    h.command.collective = hoverCollective * 0.9;
    run(h, world, 4);
    expect(h.airborne).toBe(false);
    expect(h.body.velocity.length()).toBeLessThan(0.1);
  });

  it('climbs, holds and sinks on the collective, the cyclic centered', () => {
    const { h, world } = ready();
    h.command.collective = 1;
    run(h, world, 12);
    expect(h.airborne).toBe(true);
    expect(h.body.velocity.y).toBeGreaterThan(6.5);
    expect(h.body.velocity.y).toBeLessThan(9.5);
    h.command.collective = hoverCollective;
    run(h, world, 6);
    const y = h.body.position.y,
      x = h.body.position.x,
      z = h.body.position.z;
    run(h, world, 10);
    expect(Math.abs(h.body.velocity.y)).toBeLessThan(0.5);
    expect(Math.abs(h.body.position.y - y)).toBeLessThan(3);
    expect(Math.hypot(h.body.position.x - x, h.body.position.z - z)).toBeLessThan(3);
    expect(Math.abs(Math.asin(h.body.right.y))).toBeLessThan(3 * rad);
    h.command.collective = 0.3;
    run(h, world, 4);
    expect(h.body.velocity.y).toBeLessThan(-3);
    expect(h.crashed).toBe(false);
  });

  it('pitched nose down at a hover collective, trades height for speed', () => {
    const { h, world } = hovering(200);
    h.command.pitch = -20 * rad;
    run(h, world, 15);
    expect(h.speed).toBeGreaterThan(20);
    expect(Math.asin(h.body.forward.y)).toBeLessThan(-15 * rad);
    expect(h.body.position.y).toBeLessThan(200 - 10);
  });

  it('pitched nose down at full collective, cruises at speed without losing height', () => {
    const { h, world } = hovering(100);
    h.command.pitch = -heliRules.maxTilt;
    h.command.collective = 1;
    run(h, world, 40);
    expect(h.speed).toBeGreaterThan(55);
    expect(h.speed).toBeLessThan(80);
    expect(h.body.position.y).toBeGreaterThan(100);
  });

  it('pitched back at speed, slows down and climbs', () => {
    const { h, world } = hovering(100);
    h.command.pitch = -heliRules.maxTilt;
    h.command.collective = 1;
    run(h, world, 40, () => h.speed > 50);
    h.command.collective = hoverCollective;
    // Level the nose a moment, then pull back.
    h.command.pitch = 0;
    run(h, world, 1);
    const y = h.body.position.y;
    h.command.pitch = heliRules.backTilt;
    let climbed = 0;
    run(h, world, 5, () => void (climbed = Math.max(climbed, h.body.position.y - y)));
    expect(h.speed).toBeLessThan(40);
    expect(climbed).toBeGreaterThan(2);
    expect(h.crashed).toBe(false);
  });

  const level = (h: Helicopter) => Math.hypot(h.body.velocity.x, h.body.velocity.z);
  /** Flying north at about 150 mph (over 65 m/s), nose down at full collective, 300 m up. */
  function cruising() {
    const { h, world } = hovering(300);
    h.command.pitch = -heliRules.maxTilt;
    h.command.collective = 1;
    run(h, world, 60, () => level(h) > 65);
    expect(level(h)).toBeGreaterThan(65);
    return { h, world };
  }

  it('pulled all the way back at 150 mph with the collective down, slows hard without falling', () => {
    const { h, world } = cruising();
    const y = h.body.position.y;
    h.command.collective = 0;
    h.command.pitch = heliRules.backTilt;
    let low = 0,
      high = 0;
    run(h, world, 4, () => {
      low = Math.min(low, h.body.position.y - y);
      high = Math.max(high, h.body.position.y - y);
    });
    expect(level(h)).toBeLessThan(38);
    // The flare holds it up: the air rushing up through the tilted-back rotor.
    expect(low).toBeGreaterThan(-10);
    expect(high).toBeLessThan(25);
    // Pitched well past the hover's back tilt.
    expect(Math.asin(h.body.forward.y)).toBeGreaterThan(heliRules.backTilt + 5 * rad);
    expect(h.crashed).toBe(false);
  });

  it('pulled all the way back at 150 mph with the collective up, slows and climbs', () => {
    const { h, world } = cruising();
    const y = h.body.position.y;
    h.command.pitch = heliRules.backTilt;
    run(h, world, 4);
    expect(level(h)).toBeLessThan(40);
    expect(h.body.position.y - y).toBeGreaterThan(35);
    expect(h.crashed).toBe(false);
  });

  it('turned around at 150 mph, sheds its old speed and flies off the new way', () => {
    const { h, world } = cruising();
    h.command.heading = Math.PI;
    const ahead = () => new V3(-Math.sin(h.body.yaw), 0, -Math.cos(h.body.yaw));
    const right = () => new V3(Math.cos(h.body.yaw), 0, -Math.sin(h.body.yaw));
    run(h, world, 4);
    expect(Math.abs(angle(h.body.yaw - Math.PI))).toBeLessThan(5 * rad);
    // Little left of the old speed, and soon no slide sideways.
    expect(level(h)).toBeLessThan(35);
    run(h, world, 1);
    expect(Math.abs(h.body.velocity.dot(right()))).toBeLessThan(3);
    // Nose down, flying off the new way within a few seconds more.
    run(h, world, 4);
    expect(h.body.velocity.dot(ahead())).toBeGreaterThan(2);
    expect(h.crashed).toBe(false);
  });

  it('with the cyclic centered and slow, settles into a hover by itself', () => {
    const { h, world } = hovering();
    h.body.velocity = new V3(2, 0, -4);
    run(h, world, 10);
    expect(Math.hypot(h.body.velocity.x, h.body.velocity.z)).toBeLessThan(2);
  });

  it('hovers on the autopilot from speed, holding its height, and leaves the collective at a hover', () => {
    const { h, world } = hovering();
    h.command.pitch = -15 * rad;
    h.command.collective = 0.75;
    run(h, world, 30, () => h.speed > 40);
    const y = h.body.position.y;
    h.command.hover = 0;
    run(h, world, 20);
    expect(h.body.velocity.length()).toBeLessThan(2);
    expect(Math.abs(h.body.position.y - y)).toBeLessThan(5);
    expect(h.command.collective).toBeGreaterThan(hoverCollective * 0.9);
    expect(h.command.collective).toBeLessThan(hoverCollective * 1.1);
    // Let go: it keeps hovering.
    h.command.hover = undefined;
    h.command.pitch = 0;
    run(h, world, 5);
    expect(h.body.velocity.length()).toBeLessThan(2);
  });

  it('turns to face the aim, banking into the turn at speed', () => {
    const { h, world } = hovering(100);
    h.command.pitch = -12 * rad;
    h.command.collective = 0.7;
    run(h, world, 30, () => h.speed > 35);
    h.command.heading = -Math.PI / 2;
    let bank = 0;
    run(h, world, 10, () => void (bank = Math.max(bank, -Math.asin(h.body.right.y))));
    expect(Math.abs(angle(h.body.yaw + Math.PI / 2))).toBeLessThan(10 * rad);
    // Banked right (right wing down) while turning right.
    expect(bank).toBeGreaterThan(10 * rad);
    // The path follows the nose.
    run(h, world, 3);
    const v = h.body.velocity;
    expect(v.x).toBeGreaterThan(25);
  });

  it('sidesteps', () => {
    const { h, world } = hovering();
    h.command.side = heliRules.sidestep;
    run(h, world, 6);
    expect(h.body.velocity.dot(h.body.right)).toBeGreaterThan(heliRules.sidestep * 0.8);
    expect(Math.abs(angle(h.body.yaw))).toBeLessThan(5 * rad);
  });

  it('eases its descent near the ground and lands softly with the collective down', () => {
    const { h, world } = hovering(40);
    h.command.collective = 0;
    let sink = 0;
    run(h, world, 40, () => {
      if (!h.landed) sink = -h.body.velocity.y;
      return h.landed && h.body.velocity.length() < 0.1;
    });
    expect(h.landed).toBe(true);
    expect(h.crashed).toBe(false);
    expect(sink).toBeLessThan(1.5);
  });

  it('keeps its blades clear of the ground, nose down at the hover', () => {
    const { h, world } = hovering(1.5);
    h.command.pitch = -heliRules.maxTilt;
    h.command.collective = hoverCollective * 1.05;
    run(h, world, 4, () => h.crashed);
    expect(h.crashed).toBe(false);
  });

  it('crashes falling from height with no power, or touching a rotor blade to the ground', () => {
    const { h, world } = hovering(25);
    h.controls.throttle = 0;
    h.rotor = 0;
    run(h, world, 6, () => h.crashed);
    expect(h.crashed).toBe(true);
    const tipped = hovering(1.6);
    tipped.h.body.orientation = Quat.fromYawPitchRoll(0, 0, 50 * rad);
    run(tipped.h, tipped.world, 3, () => tipped.h.crashed);
    expect(tipped.h.crashed).toBe(true);
  });

  it('holds a level hover with nobody aboard, then settles to the ground', () => {
    const { h, world } = hovering(30);
    h.driven = false;
    h.command = { collective: hoverCollective, pitch: 0, side: 0, heading: 0, hover: -3 };
    run(h, world, 40, () => h.landed && h.body.velocity.length() < 0.1);
    expect(h.landed).toBe(true);
    expect(h.crashed).toBe(false);
  });
});

describe('its model', () => {
  const model = planeModel(spec);

  it('has a main rotor and a tail rotor that spin, and skids instead of wheels', () => {
    expect(model.wheels).toHaveLength(0);
    expect(model.rotor).toBeDefined();
    expect(model.tailRotor).toBeDefined();
    const r = model.rotor!.mesh.bounds();
    expect(r.max[0] - r.min[0]).toBeGreaterThan(spec.rotor!.radius * 1.8);
    expect(r.max[1] - r.min[1]).toBeLessThan(0.6);
    expect(model.rotor!.hub).toEqual(spec.rotor!.hub);
    const t = model.tailRotor!.mesh.bounds();
    expect(t.max[0] - t.min[0]).toBeLessThan(0.3);
    expect(t.max[1] - t.min[1]).toBeGreaterThan(spec.rotor!.tail.radius * 1.8);
  });

  it('stands on the ground, with the rotor above the cabin and the lights on the tail', () => {
    const { min, max } = model.body.bounds();
    expect(min[1]).toBeGreaterThanOrEqual(-1e-6);
    expect(max[1]).toBeLessThanOrEqual(spec.rotor!.hub[1] + 0.05);
    expect(spec.eye[1]).toBeLessThan(spec.rotor!.hub[1] - 0.6);
    for (let k = 0; k < 3; k++) {
      expect(spec.eye[k]).toBeGreaterThan(min[k]);
      expect(spec.eye[k]).toBeLessThan(max[k]);
    }
    const lights = navLights(spec);
    expect(lights.find((l) => l.color === 'red')!.at[0]).toBeLessThan(0);
    for (const l of lights) expect(l.at[2]).toBeGreaterThan(0);
  });
});

describe('at the airfields', () => {
  const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
  const bin = readTerrain();
  const mv = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
  const layout = millValleyLayout(mv);
  // Mesozoic Mountain's two stand on its garrisons' helipads (specs/45-mesozoic-mountain.md#garrisons).
  const helis = layout.vehicles.filter((v) => v.model === 'md500' && !v.id.startsWith('park-'));

  it('parks one on every civilian airfield’s apron, its rotor clear of everything parked nearby', () => {
    // One per civilian airfield (not the air base), one on Tam Valley Elementary's field, and
    // those around town (specs/05-flight.md#aircraft-around-town).
    const civilian = mv.airfields.filter((f) => !f.military);
    const around = townAircraft.flatMap((t) => t.aircraft).filter(([, model]) => model === 'md500').length;
    expect(around).toBe(6);
    expect(helis).toHaveLength(civilian.length + 1 + around);
    civilian.forEach((field) => {
      const h = helis.find((v) => pointInRing(field.apron, v.x, v.z));
      expect(h).toBeDefined();
      expect(mv.onRunway(h!.x, h!.z)).toBe(false);
      for (const v of layout.vehicles) {
        if (v === h) continue;
        const s = specs[v.model];
        const reach = s.kind === 'plane' ? s.wingspan / 2 : Math.max(s.length, s.width) / 2;
        expect(Math.hypot(v.x - h!.x, v.z - h!.z)).toBeGreaterThan(reach + spec.rotor!.radius + 1);
      }
    });
  });

  it('rests there, level, without crashing', () => {
    for (const spot of helis) {
      const h = new Helicopter(spec);
      h.place(mv, spot.x, spot.z, spot.yaw);
      h.body.wake();
      run(h, mv, 2);
      expect(h.crashed).toBe(false);
      expect(Math.abs(Math.asin(h.body.forward.y))).toBeLessThan(3 * rad);
    }
  });
});

describe('at Tam Valley Elementary', () => {
  const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
  const bin = readTerrain();
  const mv = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
  const forest = new Forest(mv);
  mv.obstacles = (x, z, r) => forest.trunks(x, z, r);
  const layout = millValleyLayout(mv, forest);
  const school = mv.pois.find((p) => p.kind === 'school' && p.name === 'Tamalpais Valley Elementary School')!;
  const field = layOutParks(mv).pitches.reduce((best, p) => (dist(centroid(p.ring), school) < dist(centroid(best.ring), school) ? p : best));
  const heli = layout.vehicles.find((v) => v.id === 'school-heli')!;
  const r = spec.rotor!.radius;

  it('parks one on the school’s ball field, its rotor over level grass and clear of everything', () => {
    expect(dist(centroid(field.ring), school)).toBeLessThan(150);
    expect(heli).toBeDefined();
    expect(heli.model).toBe('md500');
    const ys: number[] = [];
    for (let k = 0; k < 16; k++) {
      const x = heli.x + Math.cos((k * Math.PI) / 8) * r,
        z = heli.z + Math.sin((k * Math.PI) / 8) * r;
      expect(pointInRing(field.ring, x, z)).toBe(true);
      ys.push(mv.ground(x, z, 1e4).y);
    }
    ys.push(mv.ground(heli.x, heli.z, 1e4).y);
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(0.4);
    const y = mv.ground(heli.x, heli.z, 1e4).y;
    expect(y).toBeGreaterThan(mv.waterLevel + 0.5);
    expect(mv.solid(heli.x, heli.z, r, y + 0.2, y + 3)).toBeNull();
    expect(forest.clutter(heli.x, heli.z, r)).toBe(false);
    for (const piece of layOutParks(mv).pieces) expect(dist(piece, heli), piece.kind).toBeGreaterThan(r + 1);
    for (const v of layout.vehicles) {
      if (v === heli) continue;
      const s = specs[v.model];
      const reach = s.kind === 'plane' ? s.wingspan / 2 : Math.max(s.length, s.width) / 2;
      expect(dist(v, heli), v.id).toBeGreaterThan(reach + r + 1);
    }
    // Facing the school: forward is (-sin yaw, -cos yaw).
    const to = { x: school.x - heli.x, z: school.z - heli.z };
    expect((-Math.sin(heli.yaw) * to.x - Math.cos(heli.yaw) * to.z) / Math.hypot(to.x, to.z)).toBeGreaterThan(0.99);
  });

  it('rests there, level, without crashing', () => {
    const h = new Helicopter(spec);
    h.place(mv, heli.x, heli.z, heli.yaw);
    h.body.wake();
    run(h, mv, 2);
    expect(h.crashed).toBe(false);
    expect(Math.abs(Math.asin(h.body.forward.y))).toBeLessThan(3 * rad);
  });
});

// By mouse aim: Pro and Arcade fly it by the cyclic (specs/59-flight-controls.md#helicopters-pro-and-arcade).
describe('flying it in the game', () => {
  const inHeli = () => {
    const game = testGame({}, [{ id: 'heli', model: 'md500', x: 0, z: 0, yaw: 0 }]);
    game.flight = game.heliFlight = 'aim';
    game.resume();
    const door = game.entryPoint('heli', -1);
    Object.assign(game.walker, { x: door.x, z: door.z });
    game.interact();
    expect(game.mode).toBe('heli');
    return game;
  };
  /** Raises the aim (the look) by `radians`, as the mouse would. */
  const aimUp = (game: ReturnType<typeof testGame>, radians: number) => game.look(0, ((game.yoke ? 1 : -1) * radians) / aimSpeed / game.sensitivity);

  it('lifts off on W, flies forward looking down, slows looking up, hovers on Space and lands on S', () => {
    const game = inHeli();
    const h = game.plane as Helicopter;
    hold(game, [], heliRules.spoolUp + 1);
    expect(h.airborne).toBe(false);
    // Looking up or down, or holding Space, on the ground doesn't lift it.
    aimUp(game, 20 * rad);
    hold(game, ['Space'], 2);
    expect(h.airborne).toBe(false);
    expect(h.command.collective).toBe(0);
    aimUp(game, -20 * rad);
    // Raise the collective: it holds its setting.
    hold(game, ['KeyW'], 2.5);
    expect(h.command.collective).toBe(1);
    hold(game, [], 5);
    expect(h.airborne).toBe(true);
    expect(game.active.y).toBeGreaterThan(20);
    // Look down toward the ground: the nose goes down and it flies forward.
    aimUp(game, -30 * rad);
    hold(game, [], 15);
    expect(h.speed).toBeGreaterThan(30);
    expect(Math.asin(h.body.forward.y)).toBeLessThan(-12 * rad);
    // Look up: it pitches back and slows.
    const level = () => Math.hypot(h.body.velocity.x, h.body.velocity.z);
    aimUp(game, 50 * rad);
    const fast = level();
    hold(game, [], 4);
    expect(Math.asin(h.body.forward.y)).toBeGreaterThan(5 * rad);
    expect(level()).toBeLessThan(fast - 8);
    // Space brings it to a hover, whatever the look.
    hold(game, ['Space'], 15);
    expect(h.body.velocity.length()).toBeLessThan(2);
    const collective = h.command.collective;
    expect(collective).toBeLessThan(0.7);
    aimUp(game, -20 * rad);
    // S lowers the collective and it settles onto the ground.
    hold(game, ['KeyS'], 0.5);
    expect(h.command.collective).toBeLessThan(collective);
    hold(game, [], 60);
    expect(h.airborne).toBe(false);
    expect(h.crashed).toBe(false);
    expect(game.entry('heli')!.complete).toBe(true);
  });

  it('yaws on A and D at speed, as the pedals do, and sidesteps on them in a hover', () => {
    const game = inHeli();
    const h = game.plane as Helicopter;
    hold(game, [], heliRules.spoolUp + 1);
    hold(game, ['KeyW'], 2.5);
    hold(game, [], 6);
    // Flying forward at speed.
    aimUp(game, -30 * rad);
    hold(game, [], 12);
    expect(h.speed).toBeGreaterThan(25);
    const heading = h.body.yaw;
    const turned = () => Math.atan2(Math.sin(h.body.yaw - heading), Math.cos(h.body.yaw - heading));
    // D swings the nose right (yaw falls), banking into the turn with it, and it doesn't slide.
    let slide = 0;
    for (let t = 0; t < 2; t += 0.1) {
      hold(game, ['KeyD'], 0.1);
      // Sideways speed over the ground, square to where the nose points.
      const v = h.body.velocity;
      slide = Math.max(slide, Math.abs(v.x * Math.cos(h.body.yaw) - v.z * Math.sin(h.body.yaw)));
    }
    // As fast as its path can follow at its steepest bank: about 12° a second at 35 m/s.
    expect(turned()).toBeLessThan(-18 * rad);
    expect(slide).toBeLessThan(4);
    expect(h.crashed).toBe(false);
    // Let go and it flies on the new heading.
    const after = h.body.yaw;
    hold(game, [], 3);
    expect(Math.abs(Math.atan2(Math.sin(h.body.yaw - after), Math.cos(h.body.yaw - after)))).toBeLessThan(25 * rad);
    // Hovering, A sidesteps left without turning.
    hold(game, ['Space'], 15);
    const still = h.body.yaw;
    hold(game, ['KeyA'], 3);
    expect(-h.body.velocity.dot(h.body.right)).toBeGreaterThan(heliRules.sidestep * 0.7);
    expect(Math.abs(Math.atan2(Math.sin(h.body.yaw - still), Math.cos(h.body.yaw - still)))).toBeLessThan(5 * rad);
  });

  it('settles to the ground by itself after you bail out', () => {
    const game = inHeli();
    const h = game.plane as Helicopter;
    hold(game, [], heliRules.spoolUp + 1);
    hold(game, ['KeyW'], 2.5);
    hold(game, [], 6);
    expect(h.airborne).toBe(true);
    game.interact();
    game.interact();
    expect(game.mode).toBe('foot');
    hold(game, [], 40);
    expect(h.crashed).toBe(false);
    expect(h.airborne).toBe(false);
    expect(game.entry('heli')!.physics.body.velocity.length()).toBeLessThan(0.5);
    // Down on the ground, nobody aboard: the rotor runs down.
    hold(game, [], heliRules.spoolDown + 2);
    expect(h.rotor).toBeLessThan(0.05);
  });

  it('bails you out into free fall even low and hovering, and E opens the parachute', () => {
    const game = inHeli();
    const h = game.plane as Helicopter;
    hold(game, [], heliRules.spoolUp + 1);
    hold(game, ['KeyW'], 8);
    hold(game, ['Space'], 2);
    expect(h.airborne).toBe(true);
    expect(h.body.position.y).toBeLessThan(150);
    game.interact();
    game.interact();
    // Still holding Space from the hover: the parachute stays packed.
    hold(game, ['Space'], 0.5);
    expect(game.walker.fall).toMatchObject({ opened: false });
    game.interact();
    expect(game.walker.fall!.opened).toBe(true);
  });
});
