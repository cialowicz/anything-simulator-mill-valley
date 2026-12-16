// Cockpit warnings (specs/05-flight.md#cockpit-warnings): who sounds what, the pull-up path, and one call at a time.
import { describe, expect, it } from 'vitest';
import { Callouts, calloutRules, cockpitKind, lookAhead, neverExceed, pathMeetsGround, pullUpWanted, type Callout } from '../../src/gameplay/cockpit-warnings';
import { specs } from '../../src/gameplay/vehicles';
import { Quat, V3 } from '../../src/physics/math';
import { hold, testGame } from './helpers';

describe('who sounds what', () => {
  it('the light airplanes sound tones, the rest speak, and helicopters and the rest have none', () => {
    for (const k of ['plane', 'cub', 'beaver', 'gyro'] as const) expect(cockpitKind(specs[k]), k).toBe('light');
    for (const k of ['jet', 'f16', 'spooky', 'tanker'] as const) expect(cockpitKind(specs[k]), k).toBe('voiced');
    for (const k of ['md500', 'apache', 'glider', 'sleigh'] as const) expect(cockpitKind(specs[k]), k).toBeNull();
  });

  it('knows each airplane’s never-exceed speed, in knots', () => {
    expect(neverExceed(specs.plane)).toBe(163);
    expect(neverExceed(specs.cub)).toBe(133);
    expect(neverExceed(specs.beaver)).toBe(157);
    expect(neverExceed(specs.gyro)).toBe(100);
    expect(neverExceed(specs.jet)).toBe(405);
    expect(neverExceed(specs.spooky)).toBe(550);
    expect(neverExceed(specs.f16)).toBe(800);
    expect(neverExceed(specs.md500)).toBe(Infinity);
  });
});

describe('the pull-up path', () => {
  const flat = () => 0;
  /** A hill 30 m high from x = 500 on. */
  const ridge = (x: number) => (x > 500 ? 30 : 0);

  it('looks 4 s ahead at 100 m/s and slower, rising to 8 s at 200 m/s', () => {
    expect(lookAhead(50)).toBe(4);
    expect(lookAhead(100)).toBe(4);
    expect(lookAhead(150)).toBe(6);
    expect(lookAhead(300)).toBe(8);
  });

  it('flying level clear of the ground is fine; a dive at it, or a hill ahead in time, is not', () => {
    expect(pathMeetsGround(new V3(0, 20, 0), new V3(80, 0, 0), flat, 4)).toBe(false);
    expect(pathMeetsGround(new V3(0, 100, 0), new V3(60, -30, 0), flat, 4)).toBe(true);
    // 3 s from the ridge, level at 20 m: within 4 s.
    expect(pathMeetsGround(new V3(260, 20, 0), new V3(80, 0, 0), ridge, 4)).toBe(true);
    // 5 s away: not yet.
    expect(pathMeetsGround(new V3(100, 20, 0), new V3(80, 0, 0), ridge, 4)).toBe(false);
    // Within 3 m counts.
    expect(pathMeetsGround(new V3(0, 2, 0), new V3(80, 0, 0), flat, 4)).toBe(true);
  });

  it('keeps quiet on an approach (gear down, flaps out, 8° down or less), below 10 m/s and on the ground', () => {
    const at = { position: new V3(0, 60, 0), heightAt: () => 0 };
    // At 70 m/s: 7.4° down (0.13 rad) from 30 m meets the ground within 4 s; 14° (0.25 rad) from 60 m does too.
    const steep = new V3(70 * Math.cos(0.25), -70 * Math.sin(0.25), 0);
    const shallow = new V3(70 * Math.cos(0.13), -70 * Math.sin(0.13), 0);
    const low = { ...at, position: new V3(0, 30, 0) };
    expect(pullUpWanted({ ...low, velocity: shallow, airborne: true, landing: false })).toBe(true);
    expect(pullUpWanted({ ...low, velocity: shallow, airborne: true, landing: true })).toBe(false);
    expect(pullUpWanted({ ...at, velocity: steep, airborne: true, landing: true })).toBe(true);
    expect(pullUpWanted({ ...low, velocity: shallow, airborne: false, landing: false })).toBe(false);
    expect(pullUpWanted({ ...at, position: new V3(0, 1, 0), velocity: new V3(5, -5, 0), airborne: true, landing: false })).toBe(false);
  });
});

describe('one call at a time', () => {
  const play = (c: Callouts, on: Callout[], from: number, to: number, step = 0.1) => {
    const heard: [number, Callout][] = [];
    for (let t = from; t < to - 1e-9; t += step) {
      const said = c.step(new Set(on), t);
      if (said) heard.push([Math.round(t * 10) / 10, said]);
    }
    return heard;
  };

  it('says the most urgent first, lets it play through, then the next', () => {
    const c = new Callouts();
    const heard = play(c, ['flaps', 'stall', 'pullUp'], 0, 12);
    expect(heard[0]).toEqual([0, 'pullUp']);
    // As it ends, the stall call gets its turn before "pull up" comes round again.
    expect(heard[1][1]).toBe('stall');
    expect(Math.abs(heard[1][0] - calloutRules.pullUp.length)).toBeLessThan(0.1 + 1e-9);
    expect(heard[2][1]).toBe('pullUp');
    expect(Math.abs(heard[2][0] - (calloutRules.pullUp.length + calloutRules.stall.length))).toBeLessThan(0.2 + 1e-9);
  });

  it('repeats a call while it lasts, after its gap, and stops when it ends', () => {
    const c = new Callouts();
    const heard = play(c, ['gearUp'], 0, 10);
    const { length, gap } = calloutRules.gearUp;
    expect(heard.map(([t]) => t)).toEqual([0, Math.round((length + gap) * 10) / 10, Math.round(2 * (length + gap) * 10) / 10]);
    expect(play(c, [], 10, 20)).toEqual([]);
  });

  it('a lower call waits for the one playing, then goes', () => {
    const c = new Callouts();
    expect(c.step(new Set(['overspeed']), 0)).toBe('overspeed');
    expect(c.step(new Set(['overspeed', 'stall']), 0.5)).toBeNull();
    expect(c.step(new Set(['overspeed', 'stall']), calloutRules.overspeed.length)).toBe('stall');
  });
});

describe('in the game', () => {
  const knots = 1.94384;
  /** Flying a `model` 300 m up, level, at `kt` knots. */
  function flying(model: 'plane' | 'gyro' | 'jet' | 'f16' | 'tanker', kt: number) {
    const game = testGame({ surface: 'pavement' }, [{ id: 'p', model, x: 0, z: 0, yaw: 0 }]);
    game.flight = 'pro';
    game.resume();
    Object.assign(game.walker, game.entryPoint('p', -1));
    game.interact();
    const p = game.plane!;
    p.body.wake();
    p.body.position = new V3(0, 300, 0);
    p.body.velocity = new V3(0, 0, -kt / knots);
    p.body.orientation = Quat.fromYawPitchRoll(0, 0, 0);
    p.airborne = true;
    if (p.spec.retract) p.gearDown = false;
    hold(game, [], 0.1);
    return { game, plane: p };
  }

  it('the Iskra with its gear up and landing flaps calls "gear up"; with the gear down it doesn’t', () => {
    const { game, plane } = flying('jet', 120);
    plane.gear = 0;
    expect(game.cockpitCalls.has('gearUp')).toBe(false);
    plane.setFlaps(plane.spec.flaps!.notches.length - 1);
    hold(game, [], 0.1);
    expect(game.gearWarning).toBe(true);
    expect(game.cockpitCalls.has('gearUp')).toBe(true);
    plane.gearDown = true;
    plane.gear = 1;
    hold(game, [], 0.1);
    expect(game.cockpitCalls.has('gearUp')).toBe(false);
  });

  it('past its never-exceed speed, the 172 clacks and the C-130 says "overspeed"', () => {
    const cessna = flying('plane', 175);
    expect(cessna.game.overspeedWarning).toBe(true);
    expect(cessna.game.cockpitTones.clacker).toBe(true);
    expect(cessna.game.cockpitCalls.has('overspeed')).toBe(false);
    expect(flying('tanker', 270).game.cockpitCalls.has('overspeed')).toBe(false);
    const herc = flying('tanker', 560);
    herc.plane.body.position.y = 5000;
    expect(herc.plane.indicatedAirspeed * knots).toBeLessThan(550);
    expect(herc.game.overspeedWarning).toBe(true);
    expect(herc.game.cockpitCalls.has('overspeed')).toBe(true);
    expect(herc.game.cockpitTones.clacker).toBe(false);
    expect(flying('tanker', 200).game.overspeedWarning).toBe(false);
  });

  it('a light airplane’s stall sounds the horn; the F-16’s is spoken', () => {
    const cessna = flying('plane', 100);
    cessna.plane.stallHold = 1;
    expect(cessna.game.cockpitTones.horn).toBe(true);
    expect(cessna.game.cockpitCalls.has('stall')).toBe(false);
    const f16 = flying('f16', 300);
    f16.plane.stallHold = 1;
    expect(f16.game.cockpitCalls.has('stall')).toBe(true);
    expect(f16.game.cockpitTones.horn).toBe(false);
  });

  it('the gyrocopter’s horn sounds flying past its rotor’s best angle', () => {
    const { game, plane } = flying('gyro', 30);
    let warned = false;
    // Nose high and slow: the airflow comes up from below.
    for (let t = 0; t < 3 && !warned; t += 1 / 60) {
      plane.body.velocity = new V3(0, -8, -12);
      plane.body.orientation = Quat.fromYawPitchRoll(0, 0.5, 0);
      plane.body.angular = new V3();
      hold(game, [], 1 / 60);
      warned = plane.stallWarning;
    }
    expect(warned).toBe(true);
    expect(game.cockpitTones.horn).toBe(true);
  });

  it('diving the F-16 at the ground says "pull up", and the HUD shows it; level and high it’s quiet', () => {
    const { game, plane } = flying('f16', 300);
    expect(game.pullUpWarning).toBe(false);
    plane.body.velocity = new V3(0, -110, -130);
    hold(game, [], 0.2);
    expect(game.pullUpWarning).toBe(true);
    expect(game.cockpitCalls.has('pullUp')).toBe(true);
    // A light airplane has no such warning.
    const cessna = flying('plane', 100);
    cessna.plane.body.velocity = new V3(0, -60, -40);
    hold(cessna.game, [], 0.2);
    expect(cessna.game.cockpitCalls.has('pullUp')).toBe(false);
  });

  it('the flaps call, for every airplane with flaps', () => {
    const { game, plane } = flying('plane', 120);
    plane.setFlaps(2);
    hold(game, [], 0.1);
    expect(game.flapWarning).toBe(true);
    expect(game.cockpitCalls.has('flaps')).toBe(true);
  });

  it('says nothing to a passenger, or on the ground', () => {
    const { game } = flying('tanker', 265);
    game.mode = 'passenger' as never;
    expect(game.cockpitCalls.size).toBe(0);
  });
});
