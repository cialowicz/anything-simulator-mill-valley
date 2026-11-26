import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, pointInRing, type MapJson } from '../../src/world/map';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { aimSpeed } from '../../src/gameplay/simulation';
import { hold, testGame } from './helpers';
import { Helicopter, heliRules } from '../../src/physics/helicopter';
import { flatWorld, type PhysicsWorld } from '../../src/physics/world';
import { specs, type PlaneSpec } from '../../src/gameplay/vehicles';
import { Quat, V3 } from '../../src/physics/math';
import { navLights } from '../../src/gameplay/nav-lights';
import { planeModel } from '../../src/world/models';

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

/** Parked on flat ground, someone at the controls, the rotor up to speed. */
function ready(world = flatWorld()) {
  const h = new Helicopter(spec);
  h.place(world, 0, 0, 0);
  h.driven = true;
  h.body.wake();
  h.controls.throttle = 1;
  h.rotor = 1;
  h.command = { speed: 0, side: 0, climb: 0, heading: 0 };
  return { h, world };
}

/** Hovering at `height` meters, level, facing north. */
function hovering(height = 60) {
  const { h, world } = ready();
  h.body.position = new V3(0, height, 0);
  h.airborne = true;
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
    h.command = { speed: 0, side: 0, climb: 4, heading: 0 };
    run(h, world, heliRules.spoolUp * 0.5);
    expect(h.airborne).toBe(false);
    run(h, world, heliRules.spoolUp + 4);
    expect(h.rotor).toBeGreaterThan(0.95);
    expect(h.airborne).toBe(true);
  });

  it('lifts off, climbs, then hovers in place holding its height', () => {
    const { h, world } = ready();
    h.command.climb = 6;
    run(h, world, 12);
    expect(h.body.position.y).toBeGreaterThan(30);
    h.command.climb = 0;
    run(h, world, 3);
    const y = h.body.position.y,
      x = h.body.position.x,
      z = h.body.position.z;
    run(h, world, 10);
    expect(Math.abs(h.body.position.y - y)).toBeLessThan(1.5);
    expect(Math.hypot(h.body.position.x - x, h.body.position.z - z)).toBeLessThan(3);
    expect(Math.abs(Math.asin(h.body.right.y))).toBeLessThan(3 * rad);
    expect(h.crashed).toBe(false);
  });

  it('flies forward at cruise speed nose down, holding its height, and comes back to a hover', () => {
    const { h, world } = hovering();
    h.command.speed = heliRules.cruise;
    let pitch = 0;
    run(h, world, 30, () => void (pitch = Math.min(pitch, Math.asin(h.body.forward.y))));
    expect(h.speed).toBeGreaterThan(heliRules.cruise * 0.9);
    expect(h.speed).toBeLessThan(heliRules.cruise * 1.1);
    expect(pitch).toBeLessThan(-8 * rad);
    expect(Math.abs(h.body.position.y - 60)).toBeLessThan(10);
    h.command.speed = 0;
    run(h, world, 20);
    expect(h.body.velocity.length()).toBeLessThan(2);
  });

  it('turns to face the aim, banking into the turn at speed', () => {
    const { h, world } = hovering();
    h.command.speed = 40;
    run(h, world, 15);
    h.command.heading = -Math.PI / 2;
    let bank = 0;
    run(h, world, 10, () => void (bank = Math.max(bank, -Math.asin(h.body.right.y))));
    expect(Math.abs(angle(h.body.yaw + Math.PI / 2))).toBeLessThan(10 * rad);
    // Banked right (right wing down) while turning right.
    expect(bank).toBeGreaterThan(10 * rad);
    // The path follows the nose.
    run(h, world, 5);
    const v = h.body.velocity;
    expect(v.x).toBeGreaterThan(30);
  });

  it('sidesteps', () => {
    const { h, world } = hovering();
    h.command.side = heliRules.sidestep;
    run(h, world, 6);
    expect(h.body.velocity.dot(h.body.right)).toBeGreaterThan(heliRules.sidestep * 0.8);
    expect(Math.abs(angle(h.body.yaw))).toBeLessThan(5 * rad);
  });

  it('eases its descent near the ground and lands softly', () => {
    const { h, world } = hovering(40);
    h.command.climb = -heliRules.descend;
    let sink = 0;
    run(h, world, 40, () => {
      if (!h.landed) sink = -h.body.velocity.y;
      return h.landed && h.body.velocity.length() < 0.1;
    });
    expect(h.landed).toBe(true);
    expect(h.crashed).toBe(false);
    expect(sink).toBeLessThan(1.5);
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
    h.command = { speed: 0, side: 0, climb: -heliRules.descend * 0.5, heading: 0 };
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
  const bin = readFileSync('public/data/mill-valley.bin');
  const mv = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
  const layout = millValleyLayout(mv);
  const helis = layout.vehicles.filter((v) => v.model === 'md500');

  it('parks one on every airfield’s apron, its rotor clear of everything parked nearby', () => {
    expect(helis).toHaveLength(mv.airfields.length);
    mv.airfields.forEach((field) => {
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

describe('flying it in the game', () => {
  const inHeli = () => {
    const game = testGame({}, [{ id: 'heli', model: 'md500', x: 0, z: 0, yaw: 0 }]);
    game.resume();
    const door = game.entryPoint('heli', -1);
    Object.assign(game.walker, { x: door.x, z: door.z });
    game.interact();
    expect(game.mode).toBe('heli');
    return game;
  };
  /** Raises the aim by `radians`, as the mouse would. */
  const aimUp = (game: ReturnType<typeof testGame>, radians: number) => game.look(0, ((game.yoke ? 1 : -1) * radians) / aimSpeed / game.sensitivity);

  it('spools up, lifts off when you aim up, flies forward on W and hovers on Space', () => {
    const game = inHeli();
    const h = game.plane as Helicopter;
    hold(game, [], heliRules.spoolUp + 1);
    expect(h.airborne).toBe(false);
    aimUp(game, 20 * rad);
    hold(game, [], 8);
    expect(h.airborne).toBe(true);
    expect(game.active.y).toBeGreaterThan(20);
    aimUp(game, -20 * rad);
    hold(game, ['KeyW'], 3);
    expect(h.setting).toBe(1);
    hold(game, [], 20);
    expect(h.speed).toBeGreaterThan(heliRules.cruise * 0.8);
    hold(game, ['Space'], 0.1);
    expect(h.setting).toBe(0);
    hold(game, [], 20);
    expect(h.body.velocity.length()).toBeLessThan(3);
    expect(h.crashed).toBe(false);
  });

  it('settles to the ground by itself after you bail out', () => {
    const game = inHeli();
    const h = game.plane as Helicopter;
    hold(game, [], heliRules.spoolUp + 1);
    aimUp(game, 25 * rad);
    hold(game, [], 10);
    expect(h.airborne).toBe(true);
    game.interact();
    expect(game.mode).toBe('foot');
    hold(game, [], 40);
    expect(h.crashed).toBe(false);
    expect(h.airborne).toBe(false);
    expect(game.entry('heli')!.physics.body.velocity.length()).toBeLessThan(0.5);
  });
});
