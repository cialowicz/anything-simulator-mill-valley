// Watercraft physics (specs/40-watercraft.md): floating, righting, powerboats, sailing,
// running aground, and the boats' engine sounds.
import { describe, expect, it } from 'vitest';
import { Boat, boatRules, pointOfSail, sailCoefficients } from '../../src/physics/boat';
import { flatWorld, type PhysicsWorld } from '../../src/physics/world';
import { Quat, V3 } from '../../src/physics/math';
import { boatDeck, boatIds, hullShape, specs, type BoatSpec } from '../../src/gameplay/vehicles';
import { boatRpm, engineOf, engines, mixFor, silentState } from '../../src/audio/mix';
import { EngineSynth } from '../../src/audio/engine-dsp';
import { hold, testGame } from './helpers';
import { Wakes } from '../../src/gameplay/wakes';

const dt = 1 / 120;
const rad = Math.PI / 180;
const all = boatIds.map((id) => specs[id] as BoatSpec);
const powerboats = all.filter((s) => s.drive !== 'sail');
const sloop = specs.sloop as BoatSpec;

/** Open water 12 m deep. */
const bay = () => flatWorld({ height: () => -12, waterLevel: 0, surface: 'water' });

function afloat(spec: BoatSpec, world: PhysicsWorld = bay(), yaw = 0) {
  const boat = new Boat(spec);
  boat.place(world, 0, 0, yaw);
  boat.body.wake();
  boat.driven = true;
  return { boat, world };
}

function run(boat: Boat, world: PhysicsWorld, seconds: number, controls: Partial<Boat['controls']> = {}, each?: (t: number) => boolean | void) {
  boat.controls = { ...boat.controls, ...controls };
  for (let t = 0; t < seconds; t += dt) {
    boat.step(dt, world);
    if (each?.(t)) return;
  }
}

/** Height of the hull's bottom (the model's origin) below the water: the draft. */
const draftOf = (boat: Boat) => -(boat.body.position.y - boat.body.up.y * boat.cgHeight);
const heelOf = (boat: Boat) => Math.abs(Math.asin(Math.max(-1, Math.min(1, boat.body.right.y))));
const flat = (boat: Boat) => Math.hypot(boat.body.velocity.x, boat.body.velocity.z);

describe('the boats', () => {
  it('are a bowrider, a speedboat, a jet ski, a sailboat and a cruiser, and the Sea Pickle is an armed bowrider', () => {
    expect([...new Set(all.map((s) => s.style))].sort()).toEqual(['jetski', 'runabout', 'sloop', 'speedboat', 'yacht']);
    expect(all.filter((s) => s.turret).map((s) => s.name)).toEqual(['Sea Pickle']);
    expect(specs.seaPickle).toMatchObject({ style: 'runabout', turret: { weapon: 'lmg', gunner: 1 } });
    for (const s of all) {
      expect(s.kind).toBe('boat');
      expect(s.seats).toBeGreaterThan(0);
      expect(s.draft).toBeGreaterThan(0);
      expect(s.draft).toBeLessThan(s.depth);
    }
    expect(specs.jetski.seats).toBe(3);
    expect(specs.yacht.seats).toBe(8);
    expect(sloop.sail).toBeDefined();
  });
});

describe.each(all.map((s) => [s.name, s] as const))('%s', (_, spec) => {
  it('has a footprint from the tip of its bow to its transom, its sides barely dipping between circles (finding 4.14)', () => {
    const boat = new Boat(spec);
    const shape = hullShape(spec);
    const circles = (boat as unknown as { circles: { z: number; radius: number }[] }).circles;
    // It reaches the bow and the stern.
    expect(Math.min(...circles.map((c) => c.z - c.radius))).toBeLessThan(shape.bow + 0.05);
    expect(Math.max(...circles.map((c) => c.z + c.radius))).toBeGreaterThan(shape.stern - 0.05);
    // Along its sides it covers at least 85% of the hull's width, so a dock's corner can't slip
    // in between two circles toward the centreline.
    for (let z = shape.bow + 0.5; z <= circles[circles.length - 1].z; z += 0.05) {
      const cover = Math.max(...circles.map((c) => (Math.abs(z - c.z) < c.radius ? Math.sqrt(c.radius ** 2 - (z - c.z) ** 2) : 0)));
      expect(cover, `at z ${z.toFixed(2)}`).toBeGreaterThan(0.85 * shape.halfBeam(z) * 0.95);
    }
  });

  it('settles at its draft on calm water, level, and falls asleep', () => {
    const { boat, world } = afloat(spec);
    boat.driven = false;
    run(boat, world, 8);
    expect(Math.abs(draftOf(boat) - spec.draft)).toBeLessThan(0.05);
    expect(Math.abs(Math.asin(boat.body.forward.y))).toBeLessThan(1.5 * rad);
    expect(heelOf(boat)).toBeLessThan(1 * rad);
    expect(boat.afloat).toBe(true);
    expect(boat.body.sleeping).toBe(true);
  });

  it('dropped from a meter up, bobs and settles without sinking', () => {
    const { boat, world } = afloat(spec);
    boat.body.position = boat.body.position.add(new V3(0, 1, 0));
    let deepest = 0;
    run(boat, world, 10, {}, () => {
      deepest = Math.max(deepest, draftOf(boat));
    });
    expect(deepest).toBeLessThan(spec.depth + 0.3);
    expect(Math.abs(draftOf(boat) - spec.draft)).toBeLessThan(0.05);
  });

  it('rides up and down with a wave under it', () => {
    const world = bay();
    const boat = new Boat(spec);
    let time = 0;
    boat.waterAt = (x) => 0.4 * Math.sin((2 * Math.PI * (x - 3 * time)) / 40);
    boat.place(world, 0, 0, 0);
    boat.body.wake();
    let low = Infinity,
      high = -Infinity;
    run(boat, world, 20, {}, (t) => {
      time = t;
      if (t > 8) {
        low = Math.min(low, boat.body.position.y);
        high = Math.max(high, boat.body.position.y);
      }
    });
    expect(high - low).toBeGreaterThan(0.4);
  });

  it('rights itself from 30° of heel', () => {
    const { boat, world } = afloat(spec);
    boat.body.orientation = Quat.fromYawPitchRoll(0, 0, 30 * rad);
    run(boat, world, 12);
    expect(heelOf(boat)).toBeLessThan(3 * rad);
    expect(boat.body.up.y).toBeGreaterThan(0.99);
  });
});

describe('the sailboat', () => {
  it('rights itself from 60° of heel on its keel', () => {
    const { boat, world } = afloat(sloop);
    boat.body.orientation = Quat.fromYawPitchRoll(0, 0, 60 * rad);
    run(boat, world, 15);
    expect(heelOf(boat)).toBeLessThan(3 * rad);
  });
});

describe.each(powerboats.map((s) => [s.name, s] as const))('%s under power', (_, spec) => {
  it('reaches its top speed within 10% flat out', () => {
    const { boat, world } = afloat(spec);
    run(boat, world, 60, { throttle: 1 });
    expect(boat.speed).toBeGreaterThan(spec.topSpeed * 0.9);
    expect(boat.speed).toBeLessThan(spec.topSpeed * 1.1);
  });

  it('turns a circle near its turning radius at full speed and full steer', () => {
    const { boat, world } = afloat(spec);
    run(boat, world, 40, { throttle: 1 });
    run(boat, world, 8, { throttle: 1, steer: 1 });
    // Steady: how far it travels per radian it turns.
    let travelled = 0,
      turned = 0;
    run(boat, world, 3, {}, () => {
      travelled += flat(boat) * dt;
      turned += boat.body.angular.y * dt;
    });
    const radius = travelled / Math.abs(turned);
    const speed = flat(boat);
    const expected = Math.max(spec.turnRadius, (speed * speed) / (spec.cornering * 9.81));
    expect(radius).toBeGreaterThan(expected * 0.7);
    expect(radius).toBeLessThan(expected * 1.3);
    // A turn to the right (D) turns the bow right: the yaw falls.
    expect(turned).toBeLessThan(0);
  });

  it('barely turns stopped at idle', () => {
    const { boat, world } = afloat(spec);
    run(boat, world, 3, { throttle: 0, steer: 1 });
    expect(Math.abs(boat.body.angular.y)).toBeLessThan(0.1);
  });

  it('backs up on S', () => {
    const { boat, world } = afloat(spec);
    run(boat, world, 6, { throttle: -1 });
    expect(boat.speed).toBeLessThan(-0.8);
  });
});

describe('planing', () => {
  it("peaks the bowrider's resistance near its hump speed", () => {
    const spec = specs.runabout as BoatSpec;
    const hump = boatRules.humpSpeed(spec);
    expect(hump).toBeGreaterThan(3);
    expect(hump).toBeLessThan(4.5);
    const share = (u: number) => boatRules.resistance(spec, u) / (spec.mass * 9.81) - boatRules.skin(spec) * u * u;
    expect(share(hump)).toBeGreaterThan(share(hump * 0.6));
    expect(share(hump)).toBeGreaterThan(share(hump * 2.5));
  });

  /** Bow up, radians. */
  const pitchOf = (boat: Boat) => Math.asin(Math.max(-1, Math.min(1, boat.body.forward.y)));

  it.each(powerboats.filter((s) => s.planing).map((s) => [s.name, s] as const))('tips the %s back to its running trim flat out, and level once stopped', (_, spec) => {
    expect(spec.runningTrim).toBeGreaterThan(2 * rad);
    const { boat, world } = afloat(spec);
    run(boat, world, 40, { throttle: 1 });
    expect(boat.planing).toBeGreaterThan(0.9);
    expect(Math.abs(pitchOf(boat) - spec.runningTrim!)).toBeLessThan(1.5 * rad);
    run(boat, world, 60, { throttle: 0 });
    expect(Math.abs(boat.speed)).toBeLessThan(1);
    expect(Math.abs(pitchOf(boat))).toBeLessThan(1 * rad);
  });

  it('lifts the bowrider at least 8 cm on the plane at 15 m/s', () => {
    const spec = specs.runabout as BoatSpec;
    const { boat, world } = afloat(spec);
    const rest = boat.body.position.y;
    // Throttle held to cruise near 15 m/s.
    for (let t = 0; t < 40; t += dt) {
      boat.controls = { ...boat.controls, throttle: boat.speed < 15 ? 1 : 0.3 };
      boat.step(dt, world);
    }
    expect(boat.speed).toBeGreaterThan(13);
    expect(boat.planing).toBeGreaterThan(0.5);
    expect(boat.body.position.y - rest).toBeGreaterThan(0.08);
  });
});

describe('the speedboat', () => {
  const spec = specs.speedboat as BoatSpec;

  it('is the fastest boat, on sterndrives, past 100 mph within 60 s', () => {
    expect(spec.drive).toBe('sterndrive');
    for (const other of all) if (other !== spec) expect(spec.topSpeed).toBeGreaterThan(other.topSpeed);
    const { boat, world } = afloat(spec);
    run(boat, world, 60, { throttle: 1 });
    expect(boat.speed).toBeGreaterThan(44.7);
    expect(boat.afloat).toBe(true);
    for (const other of powerboats.filter((s) => s !== spec)) {
      const rival = afloat(other);
      run(rival.boat, rival.world, 60, { throttle: 1 });
      expect(boat.speed).toBeGreaterThan(rival.boat.speed);
    }
  });

  it('banks at least 8° into a full-speed turn, and less than the jet ski', () => {
    const { boat, world } = afloat(spec);
    run(boat, world, 30, { throttle: 1 });
    let most = 0;
    run(boat, world, 4, { throttle: 1, steer: -1 }, () => {
      most = Math.max(most, heelOf(boat));
    });
    expect(most).toBeGreaterThan(8 * rad);
    expect(most).toBeLessThan(spec.bank + 5 * rad);
    expect(boat.body.right.y).toBeGreaterThan(0);
  });
});

describe('the jet ski', () => {
  it('banks at least 15° into a full-speed turn', () => {
    const { boat, world } = afloat(specs.jetski as BoatSpec);
    run(boat, world, 30, { throttle: 1 });
    let most = 0;
    run(boat, world, 4, { throttle: 1, steer: -1 }, () => {
      most = Math.max(most, heelOf(boat));
    });
    expect(most).toBeGreaterThan(15 * rad);
    // Into the turn: turning left (A), the left side goes down.
    expect(boat.body.right.y).toBeGreaterThan(0);
  });

  it('slides sideways longer than the bowrider', () => {
    const shed = (spec: BoatSpec) => {
      const { boat, world } = afloat(spec);
      boat.body.velocity = new V3(6, 0, 0);
      run(boat, world, 1);
      return 6 - Math.abs(boat.body.velocity.x);
    };
    expect(shed(specs.jetski as BoatSpec)).toBeLessThan(shed(specs.runabout as BoatSpec));
  });
});

describe('wakes', () => {
  /**
   * A bowrider at 15 m/s crossing the path a cruiser took at 15 m/s, 40 m behind it; returns
   * how far the bowrider rises and falls while it crosses.
   */
  const crossing = (withWake: boolean) => {
    const world = bay();
    const wakes = new Wakes();
    const boat = new Boat(specs.runabout as BoatSpec);
    let time = 0;
    boat.waterAt = (x, z) => (withWake ? wakes.height(x, z, time, 'runabout') : 0);
    // Heading +x, at speed, in line to cross 40 m behind the cruiser.
    boat.place(world, -105, -65, -Math.PI / 2);
    boat.body.wake();
    boat.driven = true;
    boat.body.velocity = new V3(15, 0, 0);
    let low = Infinity,
      high = -Infinity;
    run(boat, world, 9, {}, (t) => {
      time = t;
      wakes.trail('cruiser', 0, -15 * t, 15, specs.yacht.mass, t);
      boat.controls = { ...boat.controls, throttle: boat.speed < 15 ? 1 : 0.4 };
      if (t > 5) {
        low = Math.min(low, boat.body.position.y);
        high = Math.max(high, boat.body.position.y);
      }
    });
    return high - low;
  };

  it("heaves a bowrider crossing a cruiser's wake at 15 m/s", () => {
    expect(crossing(true) - crossing(false)).toBeGreaterThan(0.15);
  });

  it('reports a splashdown landing from a jump, but not settling gently', () => {
    const { boat, world } = afloat(specs.runabout as BoatSpec);
    run(boat, world, 2);
    expect(boat.splashdown).toBe(0);
    // Lifted 0.8 m: its bottom drops about 0.45 m to the water, landing at about 3 m/s.
    boat.body.position = boat.body.position.add(new V3(0, 0.8, 0));
    boat.body.velocity = new V3();
    let landed = 0;
    run(boat, world, 1.5, {}, () => {
      landed = Math.max(landed, boat.splashdown);
    });
    expect(landed).toBeGreaterThan(2.5);
    expect(landed).toBeLessThan(4.5);
  });
});

describe('running aground', () => {
  /** Water to x = 60, then a beach rising 1 in 15 onto dry sand. */
  const beach = () => flatWorld({ height: (x) => Math.min(3, -2 + Math.max(0, x - 40) / 15), waterLevel: 0, surface: (x) => (x > 70 ? 'sand' : 'water') });

  it('stops a bowrider driven at a beach', () => {
    const world = beach();
    const boat = new Boat(specs.runabout as BoatSpec);
    boat.place(world, -80, 0, -Math.PI / 2);
    boat.body.wake();
    boat.driven = true;
    run(boat, world, 30, { throttle: 0.6 });
    const stop = boat.body.position.x;
    expect(stop).toBeLessThan(140);
    run(boat, world, 4, { throttle: 0.6 });
    expect(Math.abs(boat.body.position.x - stop)).toBeLessThan(1);
    expect(boat.hullContact).toBe(true);
  });

  it("can't drive on dry sand", () => {
    const world = beach();
    const boat = new Boat(specs.runabout as BoatSpec);
    boat.place(world, 120, 0, -Math.PI / 2);
    boat.body.wake();
    boat.driven = true;
    run(boat, world, 5, { throttle: 1 });
    expect(Math.hypot(boat.body.position.x - 120, boat.body.position.z)).toBeLessThan(0.5);
    expect(boat.afloat).toBe(false);
  });
});

describe('sailing', () => {
  /** The wind blowing from the boat's right side (it heads north, -z; the wind blows west, -x). */
  function sail(windSpeed: number, offBow: number, power: number, seconds: number) {
    const { boat, world } = afloat(sloop);
    // Wind from `offBow` off the starboard bow: it comes from that direction and blows the other way.
    const from = new V3(Math.sin(offBow), 0, -Math.cos(offBow));
    boat.windAt = () => ({ x: -from.x * windSpeed, z: -from.z * windSpeed });
    let heel = 0;
    run(boat, world, seconds, { sail: power }, () => {
      heel = Math.max(heel, heelOf(boat));
    });
    return { boat, heel };
  }

  it('names the points of sail and gives no drive in irons', () => {
    expect(pointOfSail(20 * rad)).toBe('In irons');
    expect(pointOfSail(45 * rad)).toBe('Close-hauled');
    expect(pointOfSail(90 * rad)).toBe('Beam reach');
    expect(pointOfSail(130 * rad)).toBe('Broad reach');
    expect(pointOfSail(175 * rad)).toBe('Running');
    expect(sailCoefficients(20 * rad)).toEqual({ drive: 0, heel: 0 });
    expect(sailCoefficients(90 * rad).drive).toBeGreaterThan(sailCoefficients(45 * rad).drive);
    expect(sailCoefficients(45 * rad).heel).toBeGreaterThan(sailCoefficients(150 * rad).heel);
  });

  it('beats 2 m/s on a beam reach in a 6 m/s breeze', () => {
    const { boat } = sail(6, 90 * rad, 1, 60);
    expect(boat.speed).toBeGreaterThan(2);
    expect(boat.speed).toBeLessThan(boatRules.humpSpeed(sloop) * 1.15);
    expect(boat.pointOfSail).not.toBe('In irons');
  });

  it('gets no drive pointed 20° off the wind, and drifts back', () => {
    const { boat } = sail(6, 20 * rad, 1, 20);
    expect(boat.speed).toBeLessThan(0.05);
    expect(boat.luffing).toBe(true);
  });

  it('gets no drive with the sail let out to 0%', () => {
    const { boat } = sail(6, 90 * rad, 0, 20);
    expect(Math.abs(boat.speed)).toBeLessThan(0.1);
    expect(boat.luffing).toBe(true);
  });

  it('sails faster on a reach than close-hauled', () => {
    expect(sail(6, 90 * rad, 1, 50).boat.speed).toBeGreaterThan(sail(6, 45 * rad, 1, 50).boat.speed + 0.3);
  });

  it('swings the boom out to leeward, further off the wind', () => {
    const reach = sail(6, 90 * rad, 1, 20).boat;
    const run = sail(6, 170 * rad, 1, 20).boat;
    // The wind comes over the starboard side, so the boom swings out to port (negative).
    expect(reach.boom).toBeLessThan(-20 * rad);
    expect(Math.abs(run.boom)).toBeGreaterThan(Math.abs(reach.boom));
  });

  it('heels less than 35° in a storm', () => {
    const { heel, boat } = sail(16, 60 * rad, 1, 40);
    expect(heel).toBeLessThan(35 * rad);
    expect(heel).toBeGreaterThan(8 * rad);
    expect(boat.body.up.y).toBeGreaterThan(0.8);
  });

  it("sails like a real 24-footer, held on course: the hull speed table's ranges", () => {
    const mph = 1 / 2.23694;
    /** True wind mph, true wind angle off the bow (°), and the range of speeds (mph) it should reach. */
    const table: [number, number, number, number][] = [
      [4.5, 90, 2.5, 3.5],
      [13, 45, 4, 6],
      [13, 90, 6, 7.5],
      [13, 180, 4.5, 6.5],
      [23, 45, 6, 8],
      [23, 90, 7.5, 9.5],
      [23, 180, 6, 8],
    ];
    for (const [wind, offBow, lo, hi] of table) {
      const { boat, world } = afloat(sloop);
      const from = new V3(Math.sin(offBow * rad), 0, -Math.cos(offBow * rad));
      boat.windAt = () => ({ x: -from.x * wind * mph, z: -from.z * wind * mph });
      // A helmsman holding it heading north, as a player steers.
      run(boat, world, 90, { sail: 1 }, () => {
        const f = boat.body.forward;
        boat.controls.steer = Math.max(-1, Math.min(1, -4 * Math.atan2(f.x, -f.z) + boat.body.angular.y));
      });
      const speed = boat.speed / mph;
      expect(speed, `${wind} mph at ${offBow}°`).toBeGreaterThan(lo);
      expect(speed, `${wind} mph at ${offBow}°`).toBeLessThan(hi);
    }
  });

  it('motors at 2–3 m/s on its outboard with Space held, on a calm day', () => {
    const { boat, world } = afloat(sloop);
    run(boat, world, 60, { motor: true, sail: 0 });
    expect(boat.speed).toBeGreaterThan(2);
    expect(boat.speed).toBeLessThan(3);
  });
});

describe('boat sounds', () => {
  it("gives every boat one of the engine model's profiles", () => {
    const profiles = Object.values(engines);
    for (const s of all) expect(profiles).toContain(engineOf(s));
    expect(engineOf(specs.runabout)).not.toBe(engineOf(specs.yacht));
  });

  it("gives the speedboat twin lumpy-cammed V8s that roar with the revs", () => {
    const e = engineOf(specs.speedboat);
    expect(e.cylinders).toBe(8);
    expect(e.twin).toBe(true);
    expect(e.lope).toBeGreaterThan(0.5);
    const at = (revs: number) => mixFor({ ...silentState, mode: 'car' as const, engine: e, rpm: boatRpm(e, revs), throttle: 1, speed: 20, surface: 'water' as const, boat: { slap: 0, luff: 0 } }).engine.gain;
    expect(at(0.95)).toBeGreaterThan(at(0.1) * 1.3);
    // A roar, not a blare: flat out, under half the volume.
    expect(at(1)).toBeLessThan(0.5 * silentState.volume);
  });

  it("never bounces off the rev limiter flat out: the propeller holds every engine below it", () => {
    for (const spec of all) {
      const e = engineOf(spec);
      expect(boatRpm(e, 1)).toBeLessThan(e.redline * 0.95);
      const synth = new EngineSynth(48000, e);
      const block = new Float32Array(128);
      for (let i = 0; i < 48000; i += 128) synth.render(block, { rpm: boatRpm(e, 1), load: 1, gain: 0.5 });
      expect(synth.skipped, spec.name).toBe(0);
      expect(synth.fired).toBeGreaterThan(0);
    }
  });

  it('revs with the throttle at a standstill', () => {
    const e = engineOf(specs.runabout);
    expect(boatRpm(e, 0)).toBeCloseTo(e.idle, 0);
    expect(boatRpm(e, 1)).toBeGreaterThan(boatRpm(e, 0.5));
    expect(boatRpm(e, 1)).toBeLessThanOrEqual(e.redline);
  });

  it('hisses louder with speed and flaps luffing sails', () => {
    const base = { ...silentState, mode: 'car' as const, engine: engines.none, surface: 'water' as const };
    const slow = mixFor({ ...base, speed: 2, boat: { slap: 0, luff: 0 } });
    const fast = mixFor({ ...base, speed: 15, boat: { slap: 0, luff: 0 } });
    expect(fast.wash.gain).toBeGreaterThan(slow.wash.gain);
    expect(fast.wash.freq).toBeGreaterThan(slow.wash.freq);
    // No gravel crunch from the water.
    expect(fast.crunch).toBe(0);
    expect(mixFor({ ...base, speed: 0, boat: { slap: 0, luff: 1 } }).luff).toBeGreaterThan(0);
    expect(mixFor({ ...base, speed: 0, boat: { slap: 1, luff: 0 } }).slap).toBeGreaterThan(0);
    expect(mixFor({ ...base, speed: 10 }).wash.gain).toBe(0);
  });
});

describe('at the helm', () => {
  /** Land west of x = 100, then water 5 m deep. */
  const moored = (model: 'runabout' | 'sloop') => {
    const game = testGame({ height: (x) => (x < 100 ? 1 : -5), waterLevel: 0 }, [{ id: model, model, x: 160, z: 0, yaw: -Math.PI / 2 }]);
    game.resume();
    return game;
  };

  it('boards from the water, drives off on W, and jumping in at speed is a swim', () => {
    const game = moored('runabout');
    const door = game.entryPoint('runabout', -1);
    Object.assign(game.walker, { x: door.x, z: door.z, y: -1.25, swimming: true });
    expect(game.nearby()).toBe('runabout');
    game.interact();
    expect(game.mode).toBe('runabout');
    expect(game.boat).toBeDefined();
    hold(game, ['KeyW'], 6);
    expect(game.boat!.speed).toBeGreaterThan(8);
    expect(game.boat!.controls.throttle).toBe(1);
    game.interact();
    game.interact();
    expect(game.mode).toBe('foot');
    hold(game, [], 3);
    expect(game.walker.swimming).toBe(true);
  });

  it('drives and steers on the arrow keys as on WASD, and hauls the sail', () => {
    const aboard = (model: 'runabout' | 'sloop') => {
      const game = moored(model);
      const door = game.entryPoint(model, -1);
      Object.assign(game.walker, { x: door.x, z: door.z, y: -1.25, swimming: true });
      game.interact();
      return game;
    };
    const powered = aboard('runabout');
    hold(powered, ['ArrowUp', 'ArrowRight'], 0.2);
    expect(powered.boat!.controls).toMatchObject({ throttle: 1, steer: 1 });
    hold(powered, ['ArrowDown', 'ArrowLeft'], 0.2);
    expect(powered.boat!.controls).toMatchObject({ throttle: -1, steer: -1 });
    const sailing = aboard('sloop');
    hold(sailing, ['ArrowUp'], 1);
    const sail = sailing.boat!.controls.sail;
    expect(sail).toBeGreaterThan(0.4);
    hold(sailing, ['ArrowDown'], 0.5);
    expect(sailing.boat!.controls.sail).toBeLessThan(sail - 0.2);
  });

  it('leaves a wake behind it as it drives off', () => {
    const game = moored('runabout');
    const wakes = new Wakes();
    game.water = {
      surface: (x, z, t, owner) => wakes.height(x, z, t, owner),
      wake: (owner, x, z, speed, mass) => wakes.trail(owner, x, z, speed, mass, game.time),
    };
    const door = game.entryPoint('runabout', -1);
    Object.assign(game.walker, { x: door.x, z: door.z, y: -1.25, swimming: true });
    game.interact();
    hold(game, ['KeyW'], 10);
    const boat = game.boat!;
    expect(boat.speed).toBeGreaterThan(12);
    const mine = wakes.active(game.time).filter((s) => s.owner === 'runabout');
    expect(mine.length).toBeGreaterThan(5);
    // Every source lies behind the boat, along where it went.
    const b = boat.body.position,
      ahead = boat.body.forward;
    for (const s of mine) expect((s.x - b.x) * ahead.x + (s.z - b.z) * ahead.z).toBeLessThan(0);
    // 30 m behind it, out to one side, the wake lifts the water.
    const right = new V3(-ahead.z, 0, ahead.x);
    let top = 0;
    for (let lat = 0; lat <= 20; lat += 0.25) {
      const x = b.x - ahead.x * 30 + right.x * lat,
        z = b.z - ahead.z * 30 + right.z * lat;
      top = Math.max(top, game.surfaceAt(x, z));
    }
    expect(top).toBeGreaterThan(0.1);
  });

  it("hauls a sailboat's sail in on W, holding it, and runs its outboard on Space", () => {
    const game = moored('sloop');
    const door = game.entryPoint('sloop', -1);
    Object.assign(game.walker, { x: door.x, z: door.z, y: -1.25, swimming: true });
    game.interact();
    hold(game, ['KeyW'], 1);
    const sail = game.boat!.controls.sail;
    expect(sail).toBeCloseTo(0.5, 1);
    hold(game, [], 1);
    expect(game.boat!.controls.sail).toBe(sail);
    hold(game, ['Space'], 10);
    expect(game.boat!.speed).toBeGreaterThan(1.5);
  });

  /** Where the walker stands in the boat's frame: across, up from the hull's bottom, and along. */
  const aboard = (game: ReturnType<typeof moored>, id: string) => {
    const e = game.entry(id)!;
    const b = e.physics.body;
    const w = game.walker;
    return b.orientation.unrotate(new V3(w.x, w.y, w.z).sub(b.position)).add(new V3(0, e.physics.cgHeight, 0));
  };
  const swimUp = (game: ReturnType<typeof moored>, id: string) => {
    const door = game.entryPoint(id, -1);
    Object.assign(game.walker, { x: door.x, z: door.z, y: -1.25, swimming: true });
    hold(game, [], 0.2);
  };

  it.each(['runabout', 'sloop'] as const)('stands you on the %s’s deck when you get off out on the water, and carries you as it drifts and turns', (model) => {
    const game = moored(model);
    swimUp(game, model);
    game.interact();
    expect(game.mode).toBe(model);
    hold(game, [], 2);
    game.interact();
    expect(game.mode).toBe('foot');
    hold(game, [], 0.5);
    const w = game.walker;
    expect(w.swimming).toBe(false);
    expect(w.y).toBeGreaterThan(game.surfaceAt(w.x, w.z));
    const deck = boatDeck(specs[model] as BoatSpec);
    const at = aboard(game, model);
    expect(at.y).toBeCloseTo(deck.y, 1);
    expect(Math.abs(at.x)).toBeLessThanOrEqual(deck.half(at.z) + 0.01);
    expect(at.z).toBeGreaterThanOrEqual(deck.z0 - 0.01);
    expect(at.z).toBeLessThanOrEqual(deck.z1 + 0.01);
    // It drifts off and swings round: you stay at the same spot on deck, turning with it.
    const b = game.entry(model)!.physics.body;
    b.wake();
    b.velocity = new V3(1.5, 0, 0.5);
    b.angular = new V3(0, 0.4, 0);
    const yaw = w.yaw - b.yaw;
    hold(game, [], 2);
    expect(Math.hypot(b.position.x - 160, b.position.z)).toBeGreaterThan(1);
    const now = aboard(game, model);
    expect(Math.hypot(now.x - at.x, now.z - at.z)).toBeLessThan(0.05);
    expect(now.y).toBeCloseTo(deck.y, 1);
    expect(w.yaw - b.yaw).toBeCloseTo(yaw, 2);
    expect(w.swimming).toBe(false);
    // E takes the helm again.
    game.interact();
    expect(game.mode).toBe(model);
  });

  it('keeps you aboard as you walk the deck; Space jumps, and over the side is a swim', () => {
    const game = moored('runabout');
    swimUp(game, 'runabout');
    game.interact();
    hold(game, [], 1);
    game.interact();
    const deck = boatDeck(specs.runabout as BoatSpec);
    // Walk forward, then sideways, into the boat's sides: still on deck.
    for (const keys of [['KeyW'], ['KeyA'], ['KeyD'], ['KeyS']]) {
      hold(game, keys, 2);
      const at = aboard(game, 'runabout');
      expect(at.y).toBeCloseTo(deck.y, 1);
      expect(Math.abs(at.x)).toBeLessThanOrEqual(deck.half(at.z) + 0.01);
      expect(game.walker.swimming).toBe(false);
    }
    // A jump in place lands back on deck.
    hold(game, ['Space'], 0.1);
    expect(aboard(game, 'runabout').y).toBeGreaterThan(deck.y + 0.2);
    hold(game, [], 1.5);
    expect(aboard(game, 'runabout').y).toBeCloseTo(deck.y, 1);
    // Jump over the side, facing out: into the water.
    const b = game.entry('runabout')!.physics.body;
    game.walker.yaw = b.yaw - Math.PI / 2;
    hold(game, ['Space', 'KeyD', 'KeyW'], 0.3);
    hold(game, ['KeyW'], 2);
    expect(game.walker.swimming).toBe(true);
    expect(game.mode).toBe('foot');
  });

  it('floats you off the deck if the boat goes under', () => {
    const game = moored('runabout');
    swimUp(game, 'runabout');
    game.interact();
    hold(game, [], 1);
    game.interact();
    expect(game.walker.swimming).toBe(false);
    const b = game.entry('runabout')!.physics.body;
    b.position = b.position.add(new V3(0, -2.5, 0));
    hold(game, [], 0.5);
    expect(game.walker.deck ?? null).toBeNull();
    expect(game.walker.swimming).toBe(true);
  });

  it('climbs aboard from the water with Space', () => {
    const game = moored('runabout');
    swimUp(game, 'runabout');
    expect(game.walker.swimming).toBe(true);
    hold(game, ['Space'], 0.1);
    hold(game, [], 0.5);
    expect(game.walker.swimming).toBe(false);
    const deck = boatDeck(specs.runabout as BoatSpec);
    const at = aboard(game, 'runabout');
    expect(at.y).toBeCloseTo(deck.y, 1);
    expect(Math.abs(at.x)).toBeLessThanOrEqual(deck.half(at.z) + 0.01);
  });

  it('rights a capsized boat on R, where it floats', () => {
    const game = moored('runabout');
    const door = game.entryPoint('runabout', -1);
    Object.assign(game.walker, { x: door.x, z: door.z, y: -1.25, swimming: true });
    game.interact();
    const b = game.boat!.body;
    b.orientation = Quat.fromYawPitchRoll(0, 0, Math.PI);
    hold(game, [], 0.5);
    const at = b.position;
    expect(game.rightBoat()).toBe(true);
    expect(b.up.y).toBeGreaterThan(0.99);
    expect(Math.hypot(b.position.x - at.x, b.position.z - at.z)).toBeLessThan(0.5);
  });
});
