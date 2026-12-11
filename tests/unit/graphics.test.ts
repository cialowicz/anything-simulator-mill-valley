import { describe, expect, it } from 'vitest';
import { skyHazeStrength, BrakeLight, Bits, Puffs, SkidMarks, TrafficLook, Wetness, bitRules, drawnPropStep, drawnSpinStep, trafficLookRules, hazeColor, headlightBeam, postFor, postPass, skidRules, skiSpray, snowDebris, sprayRate, wheelDebris, windDrift, rainInWind, rainWindRules } from '../../src/gameplay/graphics';
import { skyAt } from '../../src/gameplay/sky';
import { qualityLevels } from '../../src/settings';

describe('graphics levels', () => {
  it('keeps ambient occlusion and grading to High', () => {
    expect(postFor('medium').grading).toBeNull();
    expect(postFor('high').grading).not.toBeNull();
    expect(postFor('low').ssao || postFor('medium').ssao).toBe(false);
    expect(postFor('high').ssao).toBe(true);
  });

  // Bloom cost 2–3 ms of the graphics card's frame even by day, when it was all but invisible
  // (docs/performance-findings-2026-12-04.md, finding 2): Ultra alone keeps it, and only as the
  // light goes, so by day the pass skips it there too.
  it('blooms on Ultra only, and only from dusk to dawn, strongest at night', () => {
    for (const level of ['low', 'medium', 'high'] as const) for (const night of [0, 0.5, 1]) expect(postFor(level, night).bloom).toBe(0);
    expect(postFor('ultra', 0).bloom).toBe(0);
    expect(postFor('ultra', 0.5).bloom).toBeGreaterThan(0);
    expect(postFor('ultra', 1).bloom).toBeGreaterThan(postFor('ultra', 0.5).bloom);
    // As strong at night as it always was.
    expect(postFor('ultra', 1).bloom).toBeCloseTo(0.04, 9);
  });

  // Any multisampling, 2× too, makes ambient occlusion draw the whole scene twice: about 2,400
  // more draw calls and 4 ms of the processor's frame on High (finding 1).
  it('smooths edges with 4× multisampling on Ultra only', () => {
    expect(postFor('ultra').samples).toBe(4);
    expect(postFor('high').samples).toBe(1);
    expect(postFor('low').samples).toBe(1);
    expect(postFor('medium').samples).toBe(1);
  });

  it('smooths High with SMAA instead, which adds no draw calls (specs/35-graphics.md#by-graphics-level)', () => {
    expect(postFor('high').smaa).toBe(true);
    expect(postFor('ultra').smaa).toBe(false);
    expect(postFor('low').smaa).toBe(false);
    expect(postFor('medium').smaa).toBe(false);
  });

  it('finishes Ultra as High, with bloom and smoothed edges', () => {
    for (const night of [0, 1]) expect({ ...postFor('ultra', night), bloom: 0, samples: 1, smaa: true }).toEqual(postFor('high', night));
    // Through the same pass: Ultra had none, so it looked flatter than High.
    expect(qualityLevels.filter(postPass)).toEqual(['high', 'ultra']);
  });

  it('casts longer shadows on High', () => {
    expect(postFor('high').shadows).toEqual({ distance: 200, cascades: 3 });
    expect(postFor('medium').shadows).toEqual({ distance: 75, cascades: 2 });
  });

  it('casts headlight shadows on Medium and High only', () => {
    expect(postFor('low').headlightShadows).toBe(0);
    expect(postFor('medium').headlightShadows).toBe(512);
    expect(postFor('high').headlightShadows).toBe(2048);
  });

  it('throws your headlight beam far, fading with the square of the distance', () => {
    expect(headlightBeam.range).toBeGreaterThanOrEqual(80);
    expect(headlightBeam.falloff).toBe('inverse-square');
  });
});

describe('distance haze', () => {
  it('is bluer than the horizon by day and the same as it at night', () => {
    const noon = skyAt(13),
      night = skyAt(23);
    const h = hazeColor(noon);
    expect(h[2] - h[0]).toBeGreaterThan(noon.horizon[2] - noon.horizon[0] + 0.05);
    expect(hazeColor(night)).toEqual(night.horizon);
  });
});

describe('skid marks', () => {
  const wheel = (x: number, slide: number, skidding = true) => ({ key: 'w', x, y: 0, z: 0, width: 0.2, skidding, slide, surface: 'pavement' as const });

  it('lay a segment every 0.3 m while a wheel slides, darker the harder it slides', () => {
    const hard = new SkidMarks();
    for (let x = 0; x <= 3.001; x += 0.05) hard.update(0, [wheel(x, 4)]);
    expect(hard.segments.length).toBeGreaterThanOrEqual(9);
    expect(hard.segments.length).toBeLessThanOrEqual(11);
    for (const s of hard.segments) expect(Math.hypot(s.bx - s.ax, s.bz - s.az)).toBeCloseTo(skidRules.spacing, 1);
    const soft = new SkidMarks();
    for (let x = 0; x <= 3.001; x += 0.05) soft.update(0, [wheel(x, 2.6)]);
    expect(soft.segments[0].dark).toBeLessThan(hard.segments[0].dark);
  });

  it("leave none for a wheel that isn't sliding hard enough, or off the pavement", () => {
    const marks = new SkidMarks();
    for (let x = 0; x <= 3; x += 0.05) marks.update(0, [wheel(x, 2), { ...wheel(x, 6), key: 'dirt', surface: 'dirt' as const }, { ...wheel(x, 6, false), key: 'grip' }]);
    expect(marks.segments).toHaveLength(0);
  });

  it('fade over their last 10 s, are gone after 40 s, and never number more than 600', () => {
    const marks = new SkidMarks();
    for (let x = 0; x <= 1; x += 0.05) marks.update(0, [wheel(x, 5)]);
    const s = marks.segments[0];
    expect(marks.fade(s, 20)).toBe(1);
    expect(marks.fade(s, 35)).toBeCloseTo(0.5, 2);
    marks.update(40.1, []);
    expect(marks.segments).toHaveLength(0);
    for (let x = 0; x <= 400; x += 0.1) marks.update(41, [wheel(x, 5)]);
    expect(marks.segments.length).toBe(skidRules.max);
  });
});

describe('dust and spray', () => {
  it('puffs dust behind a car on dirt in clear weather, not on pavement or at a crawl', () => {
    expect(wheelDebris('dirt', 10, 0).dust).toBeGreaterThan(0);
    expect(wheelDebris('dirt', 20, 0).dust).toBeGreaterThan(wheelDebris('dirt', 10, 0).dust);
    expect(wheelDebris('pavement', 10, 0).dust).toBe(0);
    expect(wheelDebris('dirt', 3, 0).dust).toBe(0);
  });

  it('fades puffs out by their end, and keeps at most the limit', () => {
    const puffs = new Puffs(120);
    for (let i = 0; i < 200; i++) puffs.add({ x: i, y: 0, z: 0, vx: 0, vy: 0.5, vz: 0, size: 0.5, life: 1.5 });
    expect(puffs.list.length).toBe(120);
    puffs.step(0.75);
    expect(puffs.list[0].y).toBeGreaterThan(0.3);
    expect(puffs.opacity(puffs.list[0])).toBeLessThan(1);
    puffs.step(0.8);
    expect(puffs.list).toHaveLength(0);
  });

  it('throws spray from a boat moving on the water, not a slow one or a car on land', () => {
    expect(sprayRate(true, 6)).toBeGreaterThan(0);
    expect(sprayRate(true, 2)).toBe(0);
    expect(sprayRate(false, 12)).toBe(0);
  });
});

describe('wheel debris', () => {
  const none = { dust: 0, spray: 0, pebbles: 0, clippings: 0, clods: 0 };

  it('throws dust and pebbles off dry dirt, clippings off grass, and nothing off dry pavement', () => {
    const dirt = wheelDebris('dirt', 12, 0);
    expect(dirt.dust).toBeGreaterThan(0);
    expect(dirt.pebbles).toBeGreaterThan(0);
    expect(dirt.spray).toBe(0);
    expect(wheelDebris('grass', 12, 0).clippings).toBeGreaterThan(0);
    expect(wheelDebris('grass', 12, 0).dust).toBe(0);
    expect(wheelDebris('pavement', 12, 0)).toEqual(none);
    const mud = wheelDebris('mud', 12, 0);
    expect(mud.dust).toBeGreaterThan(0);
    expect(mud.clods).toBeGreaterThan(0);
  });

  it('throws spray off wet pavement, and clods but no dust off wet dirt, more off mud', () => {
    const road = wheelDebris('pavement', 12, 1);
    expect(road.spray).toBeGreaterThan(0);
    expect(road.dust + road.pebbles + road.clods + road.clippings).toBe(0);
    const dirt = wheelDebris('dirt', 12, 1);
    expect(dirt.dust).toBe(0);
    expect(dirt.clods).toBeGreaterThan(0);
    expect(dirt.spray).toBeGreaterThan(0);
    expect(wheelDebris('mud', 12, 1).clods).toBeGreaterThan(dirt.clods);
    expect(wheelDebris('grass', 12, 1).clods).toBeGreaterThan(0);
    expect(wheelDebris('grass', 12, 1).clippings).toBeGreaterThan(0);
    // Half wet: no dust left, some spray.
    expect(wheelDebris('dirt', 12, 0.5).dust).toBe(0);
    expect(wheelDebris('pavement', 12, 0.5).spray).toBeGreaterThan(0);
    expect(wheelDebris('pavement', 12, 0.5).spray).toBeLessThan(road.spray);
  });

  it('throws more the faster it goes, and nothing under 4 m/s', () => {
    for (const [surface, wet] of [['pavement', 1], ['dirt', 0], ['dirt', 1], ['grass', 0], ['mud', 1]] as const) {
      expect(wheelDebris(surface, 3.9, wet), `${surface} ${wet}`).toEqual(none);
      const slow = wheelDebris(surface, 8, wet),
        fast = wheelDebris(surface, 20, wet);
      const total = (r: typeof slow) => r.dust + r.spray + r.pebbles + r.clippings + r.clods;
      expect(total(fast), `${surface} ${wet}`).toBeGreaterThan(total(slow));
    }
    // Water is the boats' spray, not the wheels'.
    expect(wheelDebris('water', 12, 1)).toEqual(none);
  });

  it('lets the wind carry dust and spray downwind, and with no wind they stay put', () => {
    expect(windDrift(0, 0)).toEqual({ x: 0, z: 0 });
    // Blowing toward +x.
    const east = windDrift(12, 0);
    expect(east.x).toBeCloseTo(12);
    expect(east.z).toBeCloseTo(0);
    const south = windDrift(10, Math.PI / 2);
    expect(south.z).toBeCloseTo(10);

    const still = new Puffs(10, 1 / 3);
    const windy = new Puffs(10, 1 / 3);
    for (const p of [still, windy]) p.add({ x: 0, y: 0, z: 0, vx: 0, vy: 0.5, vz: 0, size: 0.5, life: 1.5 });
    for (let i = 0; i < 60; i++) {
      still.step(1 / 60);
      windy.step(1 / 60, east);
    }
    expect(still.list[0].x).toBe(0);
    expect(still.list[0].z).toBe(0);
    expect(windy.list[0].x).toBeGreaterThan(0.5);
    // At most a third of the wind's speed for dust.
    expect(windy.list[0].vx).toBeLessThanOrEqual(4 + 1e-9);
  });

  it('flings bits that arc under gravity, land on the ground and fade out', () => {
    const bits = new Bits();
    bits.add({ x: 0, y: 0.2, z: 0, vx: 1, vy: 3, vz: 0, size: 0.06, ground: 0, kind: 'pebble' });
    let top = 0;
    for (let t = 0; t < 0.5; t += 1 / 120) {
      bits.step(1 / 120);
      top = Math.max(top, bits.list[0]?.y ?? 0);
    }
    expect(top).toBeGreaterThan(0.5);
    // Down and resting on the ground by about 0.65 s, then gone 0.4 s after landing.
    for (let t = 0; t < 0.2; t += 1 / 120) bits.step(1 / 120);
    const b = bits.list[0];
    expect(b.y).toBe(0);
    expect(b.landed).not.toBeNull();
    const x = b.x;
    bits.step(0.1);
    expect(b.x).toBe(x);
    expect(bits.scaleOf(b)).toBeLessThan(b.size);
    bits.step(bitRules.fade);
    expect(bits.list).toHaveLength(0);
  });

  it('keeps at most 160 bits', () => {
    const bits = new Bits();
    for (let i = 0; i < 300; i++) bits.add({ x: i, y: 1, z: 0, vx: 0, vy: 0, vz: 0, size: 0.05, ground: 0, kind: 'clod' });
    expect(bits.list).toHaveLength(bitRules.max);
    expect(bitRules.max).toBe(160);
    expect(bits.list[0].x).toBe(140);
  });
});

describe('wet roads', () => {
  it('stay as they are when dry, darken and shine in heavy rain, and dry after it stops', () => {
    const w = new Wetness();
    expect(w.look()).toEqual({ darken: 0, gloss: 0 });
    expect(w.level).toBe(0);
    for (let t = 0; t < 30; t += 0.1) w.step(0.1, 1);
    expect(w.level).toBeCloseTo(1, 2);
    expect(w.look().darken).toBeCloseTo(0.35, 2);
    expect(w.look().gloss).toBeGreaterThan(0.3);
    for (let t = 0; t < 10; t += 0.1) w.step(0.1, 0);
    expect(w.look().darken).toBeGreaterThan(0.1);
    for (let t = 0; t < 25; t += 0.1) w.step(0.1, 0);
    expect(w.look().darken).toBe(0);
  });
});

describe('drawn propeller spin (finding 3.6)', () => {
  it('turns a propeller at full power under 40% of a four-bladed one’s repeat each frame, always forward', () => {
    for (const fps of [30, 60, 120, 144]) {
      const step = drawnPropStep(8 + 70, 1 / fps);
      expect(step).toBeGreaterThan(0);
      expect(step).toBeLessThanOrEqual(0.4 * ((2 * Math.PI) / 4) + 1e-9);
    }
    // Idling, it turns as fast as it really does.
    expect(drawnPropStep(8, 1 / 60)).toBeCloseTo(8 / 60, 9);
  });
});

describe('drawn wheel spin', () => {
  const facet = (2 * Math.PI) / 16;
  it('turns a slow wheel exactly as fast as it rolls', () => {
    expect(drawnSpinStep(5, 1 / 60)).toBeCloseTo(5 / 60, 9);
    expect(drawnSpinStep(-5, 1 / 60)).toBeCloseTo(-5 / 60, 9);
    expect(drawnSpinStep(0, 1 / 60)).toBe(0);
  });

  it('never turns a fast wheel far enough between frames to strobe', () => {
    // A tire's 16 tread facets repeat every 22.5°: turning near or past that between frames
    // makes the wheel seem to stand still, crawl backward or jitter. 40% of a facet always
    // reads as rolling forward.
    for (const fps of [30, 60, 120])
      for (let speed = 1; speed <= 60; speed += 0.5) {
        const step = drawnSpinStep(speed / 0.33, 1 / fps);
        expect(step).toBeGreaterThan(0);
        expect(step).toBeLessThanOrEqual(facet * 0.4 + 1e-9);
        expect(drawnSpinStep(-speed / 0.33, 1 / fps)).toBeCloseTo(-step, 9);
      }
    // Once fast enough to strobe it turns at that most, every frame alike.
    expect(drawnSpinStep(30 / 0.33, 1 / 60)).toBeCloseTo(facet * 0.4, 9);
  });
});

describe('brake lights', () => {
  const run = (light: BrakeLight, speeds: number[], pedal?: (i: number) => boolean, dt = 1 / 60) => speeds.map((v, i) => light.update(dt, v, pedal?.(i)));

  it('light while the pedal is down, and stay off at a steady speed or speeding up', () => {
    const light = new BrakeLight();
    expect(run(light, [10, 10, 10, 10], () => false).every((on) => !on)).toBe(true);
    expect(run(light, [10, 9.9, 9.8], () => true).every(Boolean)).toBe(true);
    expect(run(new BrakeLight(), Array.from({ length: 60 }, (_, i) => 5 + i * 0.05)).at(-1)).toBe(false);
  });

  it('light from slowing alone when nobody says (traffic, other players), and stay lit a moment', () => {
    const light = new BrakeLight();
    // Slowing at 4 m/s², as a car stopping for a light does.
    const slowing = Array.from({ length: 30 }, (_, i) => 12 - (i * 4) / 60);
    expect(run(light, slowing).slice(5).every(Boolean)).toBe(true);
    // Coasting at well under 1.5 m/s² doesn't.
    expect(run(new BrakeLight(), Array.from({ length: 60 }, (_, i) => 12 - (i * 0.5) / 60)).at(-1)).toBe(false);
    // Speed held again: still lit for under 0.3 s, then off.
    const after = run(light, Array.from({ length: 30 }, () => 10));
    expect(after[5]).toBe(true);
    expect(after.at(-1)).toBe(false);
  });

  it('stay lit while stopped, as a driver holds the brake, and when reversing slows down too', () => {
    expect(run(new BrakeLight(), [0, 0, 0, 0.1]).every(Boolean)).toBe(true);
    // Backing up at a steady speed: off; slowing from reverse: on.
    expect(run(new BrakeLight(), Array.from({ length: 30 }, () => -3)).at(-1)).toBe(false);
    expect(run(new BrakeLight(), Array.from({ length: 30 }, (_, i) => -4 + (i * 4) / 60)).slice(5).every(Boolean)).toBe(true);
  });
});

// Traffic cars were drawn rigid: front wheels that never steered, no roll or pitch (finding 3.5).
describe('traffic cars drawn alive', () => {
  const settle = (yawRate: number, speed: number, accel = 0) => {
    const look = new TrafficLook();
    let yaw = 0,
      v = speed,
      out = look.update(yaw, v, 1 / 60, 2.7);
    for (let t = 0; t < 2; t += 1 / 60) {
      yaw += yawRate / 60;
      v += accel / 60;
      out = look.update(yaw, v, 1 / 60, 2.7);
    }
    return out;
  };

  it('steers the front wheels into a turn by the angle the turn needs', () => {
    const left = settle(0.5, 8);
    expect(left.steer).toBeCloseTo(Math.atan((2.7 * 0.5) / 8), 1);
    expect(settle(-0.5, 8).steer).toBeCloseTo(-left.steer, 3);
    expect(settle(0, 8).steer).toBeCloseTo(0, 3);
  });

  it('leans out of a turn and dips its nose braking, a few degrees at most', () => {
    // Turning left, it leans right (outward).
    const turn = settle(0.6, 10);
    expect(turn.roll).toBeGreaterThan(0.01);
    expect(turn.roll).toBeLessThanOrEqual(trafficLookRules.roll + 1e-9);
    expect(settle(-0.6, 10).roll).toBeCloseTo(-turn.roll, 3);
    // Braking at 4 m/s², the nose dips; speeding up, it squats.
    expect(settle(0, 12, -4).pitch).toBeLessThan(-0.005);
    expect(settle(0, 2, 2).pitch).toBeGreaterThan(0.002);
    expect(Math.abs(settle(0, 12, -20).pitch)).toBeLessThanOrEqual(trafficLookRules.pitch + 1e-9);
  });

  it('turns on the spot without spinning its wheels to full lock at a crawl', () => {
    expect(Math.abs(settle(0.5, 0.1).steer)).toBeLessThanOrEqual(trafficLookRules.lock + 1e-9);
  });
});

describe('snow thrown up (specs/48-seasons.md#how-it-looks)', () => {
  it('flies off wheels in snow, more the faster and deeper, and a track throws a rooster tail', () => {
    const powder = { condition: 'powder' as const, depth: 0.3 };
    expect(snowDebris(null, 15, false).powder).toBe(0);
    expect(snowDebris({ condition: 'packed', depth: 0.01 }, 15, false).powder).toBe(0);
    expect(snowDebris(powder, 3, false).powder).toBe(0);
    expect(snowDebris(powder, 20, false).powder).toBeGreaterThan(snowDebris(powder, 10, false).powder);
    expect(snowDebris(powder, 10, false).powder).toBeGreaterThan(snowDebris({ condition: 'packed', depth: 0.05 }, 10, false).powder);
    expect(snowDebris(powder, 10, true).powder).toBeGreaterThan(snowDebris(powder, 10, false).powder * 1.5);
    expect(snowDebris(powder, 10, false).clumps).toBeGreaterThan(0);
    // Ice throws nothing up.
    expect(snowDebris({ condition: 'ice', depth: 0.3 }, 20, false)).toEqual({ powder: 0, clumps: 0 });
  });

  it('sprays off skis as they scrub: nothing gliding straight, more the harder the turn or stop', () => {
    expect(skiSpray(0)).toBe(0);
    expect(skiSpray(0.5)).toBe(0);
    expect(skiSpray(8)).toBeGreaterThan(skiSpray(3));
    expect(skiSpray(100)).toBeLessThanOrEqual(60);
  });
});

describe('the haze low on the sky', () => {
  it('always fades the horizon some, more in haze and falling rain or snow, never wholly', () => {
    expect(skyHazeStrength(0, 0)).toBeGreaterThan(0.3);
    expect(skyHazeStrength(0.25, 0)).toBeGreaterThan(skyHazeStrength(0, 0));
    expect(skyHazeStrength(0.6, 0.7)).toBeGreaterThan(skyHazeStrength(0.25, 0));
    expect(skyHazeStrength(1, 1)).toBeLessThanOrEqual(0.95);
  });
});

describe('rain in the wind (specs/20-water.md#weather)', () => {
  const slope = (r: ReturnType<typeof rainInWind>) => Math.hypot(r.drift.x, r.drift.z) / rainWindRules.fall;

  it('falls straight down in still air, at a slight angle in a breeze, and near sideways in a gale', () => {
    expect(slope(rainInWind(1, 0, 0, 0))).toBe(0);
    const breeze = slope(rainInWind(1, 7, 0, 0));
    expect(breeze).toBeGreaterThan(0.08);
    expect(breeze).toBeLessThan(0.3);
    const gale = slope(rainInWind(1, 21, 0, 0));
    expect(gale).toBeGreaterThan(0.8);
    expect(slope(rainInWind(1, 21, 0, 1))).toBeGreaterThan(gale);
    expect(slope(rainInWind(1, 21, 0, 1))).toBeLessThan(1.6);
  });

  it('drifts the way the wind blows', () => {
    const r = rainInWind(1, 16, Math.PI / 2, 0);
    const w = windDrift(16, Math.PI / 2);
    expect(r.drift.x * w.x + r.drift.z * w.z).toBeGreaterThan(0);
    expect(Math.abs(r.drift.x)).toBeLessThan(1e-9);
  });

  it('comes in waves with the gusts in heavy rain and a high wind, and steady otherwise', () => {
    // Heaviest in a gust, thinnest in the lull between.
    const gust = rainInWind(1, 21, 0, 1).amount,
      lull = rainInWind(1, 21, 0, -1).amount;
    expect(gust).toBeCloseTo(1, 5);
    expect(lull).toBeGreaterThan(0.45);
    expect(lull).toBeLessThan(0.65);
    // A light wind: steady.
    expect(rainInWind(1, 6, 0, -1).amount).toBeCloseTo(1, 5);
    // Never more than is falling.
    expect(rainInWind(0.4, 21, 0, -1).amount).toBeLessThan(0.4);
    expect(rainInWind(0, 21, 0, 1).amount).toBe(0);
  });
});
