// Flaps, gear drag and idle propeller drag (specs/05-flight.md#flaps,
// specs/05-flight.md#propellers-at-idle, specs/59-flight-controls.md#steps step 2).
import { describe, expect, it } from 'vitest';
import { Plane } from '../../src/physics/plane';
import { flatWorld, type PhysicsWorld } from '../../src/physics/world';
import { specs, type PlaneSpec } from '../../src/gameplay/vehicles';
import { flapGain, flapPoint, flapRules, flapText } from '../../src/gameplay/flaps';
import { planeModel } from '../../src/world/models/vehicles';
import { blendPose, parsePose, type RidePose } from '../../src/net/presence';
import { gearRules } from '../../src/gameplay/gear';
import { bindings, pressHandlers } from '../../src/controls/bindings';
import { touchButtons, type TouchSituation } from '../../src/controls/touch-layout';
import { Quat, V3 } from '../../src/physics/math';
import { hold, testGame } from './helpers';

const dt = 1 / 120;
const rad = Math.PI / 180;
const knots = 1.94384;
const gravity = 9.81;

function step(plane: Plane, world: PhysicsWorld, seconds: number, each?: () => void) {
  for (let t = 0; t < seconds; t += dt) {
    each?.();
    plane.step(dt, world);
  }
}

/** A plane flying level at `speed`, high above flat ground, its engine at `engine`. */
function flying(spec: PlaneSpec, speed: number, engine = 0.7) {
  const world = flatWorld();
  const plane = new Plane(spec);
  plane.place(world, 0, 0, 0);
  plane.body.wake();
  plane.body.position = new V3(0, 800, 0);
  plane.body.velocity = new V3(0, 0, -speed);
  plane.airborne = true;
  plane.engine = engine;
  plane.controls = { ...plane.controls, throttle: engine };
  // A first step lifts the wheels off the ground they were placed on.
  plane.step(dt, world);
  return { plane, world };
}

const flapped = {
  plane: { notches: ['up', '10°', '20°', '30°'], time: 7, full: 40 },
  cub: { notches: ['up', 'half', 'full'], time: 3, full: 36 },
  beaver: { notches: ['cruise', 'climb', 'take-off', 'landing'], time: 6, full: 46 },
  spooky: { notches: ['up', '50%', '100%'], time: 12, full: 76 },
  tanker: { notches: ['up', '50%', '100%'], time: 12, full: 76 },
  jet: { notches: ['up', 'take-off', 'landing'], time: 5, full: 75 },
  f16: { notches: ['up', '10°', '20°'], time: 2, full: 109 },
} as const;
const ids = Object.keys(flapped) as (keyof typeof flapped)[];

describe('which aircraft have flaps', () => {
  it.each(ids)('the %s, with its notches and travel time', (id) => {
    const f = (specs[id] as PlaneSpec).flaps!;
    expect(f.notches.map((n) => n.name)).toEqual(flapped[id].notches);
    expect(f.time).toBe(flapped[id].time);
    // Notches step down from up (0) to full (1).
    expect(f.notches[0].share).toBe(0);
    expect(f.notches.at(-1)!.share).toBe(1);
    for (let i = 1; i < f.notches.length; i++) expect(f.notches[i].share).toBeGreaterThan(f.notches[i - 1].share);
  });

  it('none for the hang glider, gyrocopter, sleigh or helicopters', () => {
    for (const id of ['glider', 'gyro', 'sleigh', 'md500', 'apache'] as const) expect((specs[id] as PlaneSpec).flaps, id).toBeUndefined();
    expect(new Plane(specs.glider).cycleFlaps()).toBe('none');
  });
});

describe('lift early, drag late', () => {
  it('the first notch is mostly lift, the last mostly drag', () => {
    expect(flapGain(0)).toEqual({ lift: 0, drag: 0 });
    expect(flapGain(1)).toEqual({ lift: 1, drag: 1 });
    const third = flapGain(1 / 3);
    expect(third.lift).toBeCloseTo(5 / 9, 6);
    expect(third.drag).toBeCloseTo(1 / 9, 6);
  });

  it.each(ids)('the %s stalls slower with each notch, down to its full-flap stall speed', (id) => {
    const plane = new Plane(specs[id] as PlaneSpec);
    const notches = plane.spec.flaps!.notches;
    let last = Infinity;
    for (let i = 0; i < notches.length; i++) {
      plane.setFlaps(i);
      expect(plane.flapStallSpeed, notches[i].name).toBeLessThan(last);
      last = plane.flapStallSpeed;
    }
    expect(last * knots).toBeCloseTo(flapped[id].full, -0.3);
    // Up, it's the clean wing's.
    plane.setFlaps(0);
    expect(plane.flapStallSpeed).toBeCloseTo(plane.stallSpeed, 6);
  });

  it("the Cessna's book numbers: 48 kt clean, 43 at 10°, 40 at 30°", () => {
    const c = new Plane(specs.plane);
    const kt = (notch: number) => (c.setFlaps(notch), c.flapStallSpeed * knots);
    expect(kt(0)).toBeGreaterThan(47);
    expect(kt(0)).toBeLessThan(49.5);
    expect(kt(1)).toBeGreaterThan(42);
    expect(kt(1)).toBeLessThan(44);
    expect(kt(3)).toBeGreaterThan(39);
    expect(kt(3)).toBeLessThan(41);
  });

  it.each(ids)('the %s drags more with each notch', (id) => {
    const plane = new Plane(specs[id] as PlaneSpec);
    plane.engine = 1;
    let last = -Infinity;
    for (let i = 0; i < plane.spec.flaps!.notches.length; i++) {
      plane.setFlaps(i);
      expect(plane.parasiticDrag()).toBeGreaterThan(last);
      last = plane.parasiticDrag();
    }
    // The last notch adds more drag than all the others together.
    plane.setFlaps(0);
    const clean = plane.parasiticDrag();
    plane.setFlaps(plane.spec.flaps!.notches.length - 2);
    const second = plane.parasiticDrag();
    expect(last - second).toBeGreaterThan(second - clean);
  });

  it('stalls the flapped wing 1–2° lower', () => {
    const c = new Plane(specs.plane);
    const clean = c.criticalAngle;
    c.setFlaps(3);
    expect(clean - c.criticalAngle).toBeGreaterThan(1 * rad);
    expect(clean - c.criticalAngle).toBeLessThan(2 * rad);
    // The yoke still spans the flapped wing: full back trims it past the stall.
    expect(c.pitchTarget(1)).toBeGreaterThan(c.criticalAngle);
    expect(c.pitchFor(c.pitchTarget(0.4))).toBeCloseTo(0.4, 6);
  });
});

describe('moving the flaps', () => {
  it('F lowers a notch at a time, and from full brings them all the way up', () => {
    const plane = new Plane(specs.plane);
    expect([plane.cycleFlaps(), plane.cycleFlaps(), plane.cycleFlaps(), plane.cycleFlaps(), plane.cycleFlaps()]).toEqual([1, 2, 3, 0, 1]);
  });

  it('travels at its own pace: up to full takes the whole time, and it turns round mid-way', () => {
    const { plane, world } = flying(specs.spooky, 70);
    plane.cycleFlaps();
    plane.cycleFlaps();
    step(plane, world, 6);
    expect(plane.flaps).toBeCloseTo(0.5, 1);
    step(plane, world, 6.1);
    expect(plane.flaps).toBe(1);
    // Up again from full: half the travel in half the time.
    plane.cycleFlaps();
    step(plane, world, 6);
    expect(plane.flaps).toBeCloseTo(0.5, 1);
    expect(plane.flapNotch).toBe(0);
  });

  it('are up when the airplane is reset, parked or towed', () => {
    const plane = new Plane(specs.plane);
    plane.setFlaps(2);
    plane.resetState();
    expect(plane.flaps).toBe(0);
    expect(plane.flapNotch).toBe(0);
  });

  it('reads on the HUD as the notch, or where it is going', () => {
    const plane = new Plane(specs.plane);
    expect(flapText(plane)).toBe('Flaps up');
    plane.setFlaps(2);
    expect(flapText(plane)).toBe('Flaps 20°');
    plane.cycleFlaps();
    expect(flapText(plane)).toBe('Flaps → 30°');
    const beaver = new Plane(specs.beaver);
    expect(flapText(beaver)).toBe('Flaps cruise');
    expect(flapText(new Plane(specs.glider))).toBe('');
  });
});

describe('drawn on the models', () => {
  it.each(ids)('the %s has a flap under each wing, one the mirror of the other', (id) => {
    const flaps = planeModel(specs[id] as PlaneSpec).flaps!;
    expect(flaps).toHaveLength(2);
    const [left, right] = flaps;
    expect(left.hinge[0]).toBeLessThan(0);
    expect(left.hinge[0]).toBeCloseTo(-right.hinge[0], 6);
    expect(left.hinge[1]).toBeCloseTo(right.hinge[1], 6);
    expect(left.hinge[2]).toBeCloseTo(right.hinge[2], 6);
    expect(left.angle).toBe(right.angle);
  });

  it('none on the hang glider, gyrocopter, sleigh or helicopters', () => {
    for (const id of ['glider', 'gyro', 'sleigh', 'md500', 'apache'] as const) expect(planeModel(specs[id] as PlaneSpec).flaps, id).toBeUndefined();
  });

  it.each(ids)("the %s's flaps swing their trailing edge down and back as they lower", (id) => {
    for (const flap of planeModel(specs[id] as PlaneSpec).flaps!) {
      const points: V3[] = [];
      for (let i = 0; i < flap.mesh.positions.length; i += 3) points.push(new V3(flap.mesh.positions[i], flap.mesh.positions[i + 1], flap.mesh.positions[i + 2]));
      // The trailing edge: the rearmost points.
      const back = Math.max(...points.map((p) => p.z));
      const edge = points.filter((p) => p.z > back - 1e-6);
      const at = (f: number) => edge.map((p) => flapPoint(flap, [p.x, p.y, p.z], f));
      // How far each point is from the hinge line: what it swings on.
      const axis = new V3(...flap.axis);
      const reach = edge.map((p) => p.sub(axis.scale(p.dot(axis))).length());
      const up = at(0),
        half = at(0.5),
        full = at(1);
      for (let i = 0; i < edge.length; i++) {
        // Down by about the angle's share of its reach, and never much forward.
        expect(full[i][1]).toBeLessThan(up[i][1] - 0.8 * reach[i] * Math.sin(flap.angle));
        expect(half[i][1]).toBeLessThan(up[i][1]);
        expect(half[i][1]).toBeGreaterThan(full[i][1]);
        expect(full[i][2]).toBeGreaterThan(up[i][2] - reach[i] * (1 - Math.cos(flap.angle)) - 1e-6);
      }
      // Stowed, it sits where it was modeled.
      expect(up[0][0]).toBeCloseTo(edge[0].x + flap.hinge[0], 6);
    }
  });
});

describe('flying with flaps', () => {
  /** Glides at idle holding the angle of attack for indicated `speed`, and gives the glide ratio once settled. */
  function glide(spec: PlaneSpec, notch: number, speed: number) {
    const { plane, world } = flying(spec, speed, 0);
    plane.engine = 0;
    plane.setFlaps(notch);
    const hold = () => {
      const lift = plane.spec.maxLift * (plane.stallSpeed / speed) ** 2;
      plane.controls = { ...plane.controls, throttle: 0, pitch: plane.pitchFor(plane.angleFor(lift)), roll: 0, yaw: 0 };
    };
    // Settle for 10 s, then measure over 30.
    step(plane, world, 10, hold);
    const start = plane.body.position;
    step(plane, world, 30, hold);
    const end = plane.body.position;
    expect(plane.indicatedAirspeed).toBeCloseTo(speed, -0.5);
    return Math.hypot(end.x - start.x, end.z - start.z) / (start.y - end.y);
  }

  it('the Cessna glides about 9:1 at idle, and much steeper with full flaps', () => {
    const clean = glide(specs.plane, 0, 30);
    expect(clean).toBeGreaterThan(8);
    expect(clean).toBeLessThan(10);
    const full = glide(specs.plane, 3, 30);
    expect(full).toBeLessThan(clean * 0.75);
  });

  it('the C-130 glides about 7:1 at idle with the gear and flaps up', () => {
    const { plane } = flying(specs.spooky, 80);
    plane.gear = 0;
    plane.engine = 0;
    const best = 1 / (2 * Math.sqrt(plane.parasiticDrag() * plane.spec.induced));
    expect(best).toBeGreaterThan(6.5);
    expect(best).toBeLessThan(7.7);
  });

  it('balloons when the flaps go down at a held yoke', () => {
    const climb = (flaps: boolean) => {
      const { plane, world } = flying(specs.plane, 45, 0.6);
      plane.controls = { ...plane.controls, pitch: 0 };
      step(plane, world, 1);
      if (flaps) plane.setFlaps(1);
      step(plane, world, 2);
      return plane.body.velocity.y;
    };
    expect(climb(true)).toBeGreaterThan(climb(false) + 1);
  });

  it('the Cessna lifts off sooner with 10° of flaps', () => {
    const roll = (notch: number) => {
      const world = flatWorld();
      const plane = new Plane(specs.plane);
      plane.place(world, 0, 0, 0);
      plane.body.wake();
      plane.setFlaps(notch);
      let liftoff = 0;
      step(plane, world, 40, () => {
        plane.controls = { ...plane.controls, throttle: 1, pitch: 0.6, brake: 0 };
        if (!liftoff && plane.airborne) liftoff = -plane.body.position.z;
      });
      expect(plane.crashed).toBe(false);
      return liftoff;
    };
    const clean = roll(0);
    expect(clean).toBeGreaterThan(0);
    expect(roll(1)).toBeLessThan(clean * 0.95);
  });

  it('still stalls with the yoke held fully back and full flaps', () => {
    const { plane, world } = flying(specs.plane, 30, 0.3);
    plane.setFlaps(3);
    let stalled = false;
    step(plane, world, 8, () => {
      plane.controls = { ...plane.controls, pitch: 1 };
      stalled ||= plane.stalled;
    });
    expect(stalled).toBe(true);
  });
});

describe('gear drag', () => {
  it.each(['jet', 'f16', 'spooky'] as const)('the %s flies gear up exactly as before, and drags 70% more with it down', (id) => {
    const plane = new Plane(specs[id] as PlaneSpec);
    plane.engine = 1;
    plane.gear = 0;
    const up = plane.parasiticDrag();
    expect(up).toBeCloseTo(plane.spec.dragZero * (1 - gearRules.dragCut), 9);
    plane.gear = 1;
    expect(plane.parasiticDrag()).toBeCloseTo(up * (1 + gearRules.down), 9);
    plane.gear = 0.5;
    expect(plane.parasiticDrag()).toBeCloseTo(up * (1 + gearRules.down / 2), 9);
  });

  it('leaves fixed gear as it was', () => {
    const plane = new Plane(specs.plane);
    plane.engine = 1;
    expect(plane.parasiticDrag()).toBeCloseTo(specs.plane.dragZero, 9);
  });

  it('the gear down costs the jet its climb', () => {
    const climb = (gear: number) => {
      const { plane, world } = flying(specs.jet, 90, 1);
      plane.gear = gear;
      plane.gearDown = gear === 1;
      step(plane, world, 4, () => (plane.controls = { ...plane.controls, throttle: 1, pitch: 0.1 }));
      return plane.airspeed;
    };
    expect(climb(0)).toBeGreaterThan(climb(1) + 1);
  });
});

describe('propellers at idle', () => {
  it.each([
    ['plane', 0.03],
    ['cub', 0.025],
    ['beaver', 0.03],
    ['spooky', 0.085],
    ['tanker', 0.085],
  ] as const)('the %s drags more as its engine spools down', (id, idle) => {
    const spec = specs[id] as PlaneSpec;
    expect(spec.idleDrag).toBe(idle);
    const plane = new Plane(spec);
    plane.engine = 1;
    const full = plane.parasiticDrag();
    plane.engine = 0;
    expect(plane.parasiticDrag()).toBeCloseTo(full + idle, 9);
    plane.engine = 0.5;
    expect(plane.parasiticDrag()).toBeCloseTo(full + idle / 2, 9);
  });

  it('not the jets, the gyrocopter, the hang glider or the sleigh', () => {
    for (const id of ['jet', 'f16', 'gyro', 'glider', 'sleigh'] as const) expect((specs[id] as PlaneSpec).idleDrag, id).toBeUndefined();
  });

  it('the C-130 loses speed at idle much faster than it used to', () => {
    const { plane, world } = flying(specs.spooky, 100, 0);
    plane.gear = 0;
    plane.gearDown = false;
    const start = plane.airspeed;
    step(plane, world, 10, () => {
      const lift = (plane.spec.mass * gravity) / (plane.dynamicPressure(plane.airspeed) * plane.spec.wingArea);
      plane.controls = { ...plane.controls, throttle: 0, pitch: plane.pitchFor(plane.angleFor(lift)), roll: 0, yaw: 0 };
      plane.body.orientation = Quat.fromYawPitchRoll(0, Math.asin(plane.body.forward.y), 0);
    });
    // Level at idle, the drag alone: (0.024 + 0.085 + induced) q S / m ≈ 2 m/s² at 100 m/s.
    expect(start - plane.airspeed).toBeGreaterThan(12);
  });
});

describe('in the game', () => {
  function aboard(id: 'plane' | 'jet') {
    const game = testGame();
    game.resume();
    const door = game.entryPoint(id, -1);
    Object.assign(game.walker, { x: door.x, z: door.z });
    game.interact();
    expect(game.mode).toBe(id);
    return game;
  }

  it('F cycles the flaps and says the notch; reset brings them up', () => {
    const game = aboard('plane');
    expect(game.cycleFlaps()).toBe(true);
    expect(game.notice).toBe('Flaps 10°');
    game.cycleFlaps();
    game.cycleFlaps();
    expect(game.notice).toBe('Flaps 30°');
    game.cycleFlaps();
    expect(game.notice).toBe('Flaps up');
    game.cycleFlaps();
    hold(game, [], 0.5);
    expect(game.plane!.flaps).toBeGreaterThan(0);
    game.reset();
    expect(game.plane!.flaps).toBe(0);
  });

  it('says so in an aircraft without flaps, and leaves F alone on foot', () => {
    const game = testGame();
    game.resume();
    expect(game.cycleFlaps()).toBe(false);
    const glider = new Plane(specs.glider);
    expect(glider.cycleFlaps()).toBe('none');
  });

  it('F is the flaps key, tried before a hero calls a car', () => {
    expect(bindings.flaps).toEqual(['KeyF']);
    const calls: string[] = [];
    const handlers = pressHandlers({
      flaps: () => (calls.push('flaps'), false),
      heroCar: () => (calls.push('car'), true),
    });
    handlers.KeyF();
    expect(calls).toEqual(['flaps', 'car']);
  });

  it('touch screens get a direct Flaps button in an airplane with flaps', () => {
    const base: TouchSituation = { mode: 'plane', swimming: false, freeFall: false, weapon: null, mounted: false, police: false, ramp: false, bicycle: false, lobby: false, flaps: true };
    expect(touchButtons(base)).toContainEqual({ id: 'flaps', label: 'Flaps', key: 'KeyF', press: 'tap' });
    expect(touchButtons({ ...base, flaps: false }).some((b) => b.id === 'flaps')).toBe(false);
  });

  it('the flap rules', () => {
    expect(flapRules.zeroShare).toBeGreaterThan(1);
    expect(gearRules.down).toBe(0.7);
  });
});

describe('multiplayer', () => {
  const pose = { k: 'ride', model: 'plane', paint: null, x: 0, y: 10, z: 0, q: [0, 0, 0, 1], yaw: 0, speed: 40, steer: 0, siren: false, ramp: 0 };

  it("carries the flaps' position, up when it's missing", () => {
    expect((parsePose({ ...pose, fl: 0.5 }) as RidePose).fl).toBe(0.5);
    expect((parsePose(pose) as RidePose).fl).toBeUndefined();
    expect(parsePose({ ...pose, fl: 1.5 })).toBeNull();
    expect(parsePose({ ...pose, fl: 'down' })).toBeNull();
  });

  it('moves them smoothly between updates', () => {
    const a = parsePose({ ...pose, fl: 0 })!,
      b = parsePose({ ...pose, fl: 1 })!;
    expect((blendPose(a, b, 0.25) as RidePose).fl).toBeCloseTo(0.25, 6);
  });
});

describe('too fast with the flaps down', () => {
  /** The Cessna at `knots` with its flaps at `notch`, the airspeed held there. */
  function fast(notch: number, kt: number, seconds: number) {
    const { plane, world } = flying(specs.plane, kt / knots, 0.5);
    plane.setFlaps(notch);
    step(plane, world, seconds, () => {
      plane.body.velocity = new V3(0, 0, -kt / knots);
      plane.body.orientation = Quat.fromYawPitchRoll(0, 0, 0);
      plane.body.angular = new V3();
    });
    return plane;
  }

  it("each notch's limit speed holds from when the flaps leave the one above", () => {
    const c = new Plane(specs.plane);
    expect(c.flapLimit).toBe(Infinity);
    c.setFlaps(1);
    expect(c.flapLimit).toBe(110);
    c.setFlaps(2);
    expect(c.flapLimit).toBe(85);
    // On the way from 10° to 20°: already 20°'s.
    c.setFlaps(1);
    c.flaps = 0.5;
    expect(c.flapLimit).toBe(85);
  });

  it('warns past the limit, and the flaps still work up to 20 kt over', () => {
    const plane = fast(2, 100, 3);
    expect(plane.flapOverspeed).toBe(true);
    expect(plane.flapsJammed).toBe(false);
    expect(plane.cycleFlaps()).toBe(3);
    const slow = fast(2, 80, 1);
    expect(slow.flapOverspeed).toBe(false);
  });

  it('jams them where they are after 8 s more than 20 kt over, until it is reset', () => {
    expect(flapRules.damageAfter).toBe(8);
    const plane = fast(2, 110, 7.8);
    expect(plane.flapsJammed).toBe(false);
    const jammed = fast(2, 110, 8.2);
    expect(jammed.flapsJammed).toBe(true);
    expect(jammed.flapOverspeed).toBe(false);
    expect(jammed.cycleFlaps()).toBe('jammed');
    expect(flapText(jammed)).toBe('Flaps jammed');
    // They stay put: the lift and drag they give with them.
    const at = jammed.flaps;
    jammed.flapNotch = 0;
    jammed.step(dt, flatWorld());
    expect(jammed.flaps).toBe(at);
    jammed.resetState();
    expect(jammed.flapsJammed).toBe(false);
    expect(jammed.flaps).toBe(0);
  });

  it('raising them in time saves them: while they go up, the 8 s stop counting', () => {
    const { plane, world } = flying(specs.plane, 110 / knots, 0.5);
    plane.setFlaps(3);
    const at110 = () => {
      plane.body.velocity = new V3(0, 0, -110 / knots);
      plane.body.orientation = Quat.fromYawPitchRoll(0, 0, 0);
      plane.body.angular = new V3();
    };
    step(plane, world, 1, at110);
    // Full flaps at 110 kt, 25 kt past their 85: 7 s in, then up.
    step(plane, world, 6, at110);
    expect(plane.flapsJammed).toBe(false);
    plane.flapNotch = 0;
    step(plane, world, 8, at110);
    expect(plane.flapsJammed).toBe(false);
    expect(plane.flaps).toBe(0);
  });

  it('a quick spike over the margin does no harm', () => {
    const { plane, world } = flying(specs.plane, 40, 0.5);
    plane.setFlaps(2);
    step(plane, world, 0.5, () => (plane.body.velocity = new V3(0, 0, -110 / knots)));
    step(plane, world, 0.6, () => (plane.body.velocity = new V3(0, 0, -95 / knots)));
    step(plane, world, 0.5, () => (plane.body.velocity = new V3(0, 0, -110 / knots)));
    expect(plane.flapsJammed).toBe(false);
  });

  it('the HUD warns and tells you once they jam', () => {
    const game = testGame();
    game.resume();
    const door = game.entryPoint('plane', -1);
    Object.assign(game.walker, { x: door.x, z: door.z });
    game.interact();
    const p = game.plane!;
    p.body.wake();
    p.body.position = new V3(30, 500, -400);
    p.airborne = true;
    p.setFlaps(2);
    const hold110 = () => {
      p.body.velocity = new V3(0, 0, -110 / knots);
      p.body.orientation = Quat.fromYawPitchRoll(0, 0, 0);
    };
    hold110();
    hold(game, [], 1 / 60);
    expect(game.flapWarning).toBe(true);
    for (let t = 0; t < 7.5; t += 1 / 60) {
      hold110();
      hold(game, [], 1 / 60);
    }
    expect(p.flapsJammed).toBe(false);
    expect(game.flapWarning).toBe(true);
    for (let t = 0; t < 1; t += 1 / 60) {
      hold110();
      hold(game, [], 1 / 60);
    }
    expect(p.flapsJammed).toBe(true);
    expect(game.notice).toBe('Flaps jammed: too fast with them down');
    expect(game.flapWarning).toBe(false);
    game.cycleFlaps();
    expect(game.notice).toBe('Flaps jammed');
  });
});
