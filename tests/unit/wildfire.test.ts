import { describe, expect, it } from 'vitest';
import { Fires } from '../../src/gameplay/fires';
import { Wildfire, fireWeather, plumeAt, plumeHaze, plumeOf, plumeRules, plumeThin, smokeSlant, wildfireRules, type WildGround } from '../../src/gameplay/wildfire';
import { weatherKinds } from '../../src/gameplay/weather';
import { V3 } from '../../src/physics/math';

/** Flat open grass everywhere, unless told otherwise. */
const grass = (over: Partial<WildGround> = {}): WildGround => ({ burnable: () => true, height: () => 0, ...over });
const still = { x: 0, z: 0 };

/** Runs the fire (and the patches' own creeping back) for `seconds`. */
function run(fires: Fires, fire: Wildfire, seconds: number, wind = still, each?: (t: number) => void) {
  const dt = 0.1;
  for (let t = 0; t < seconds && !fire.done; t += dt) {
    each?.(t);
    fire.step(dt, wind);
    fires.step(dt);
  }
}

describe('a wildfire’s smoke up close (specs/42-jobs.md#wildfires)', () => {
  it('is whole from afar; its foot thins to a wisp as you come near, and its top never does', () => {
    expect(plumeThin(1500, 0)).toBe(1);
    expect(plumeThin(5000, 100)).toBe(1);
    expect(plumeThin(800, 0)).toBeCloseTo(0.2);
    expect(plumeThin(100, 200)).toBeCloseTo(0.2);
    expect(plumeThin(1150, 0)).toBeGreaterThan(0.5);
    for (const d of [0, 800, 1200]) expect(plumeThin(d, 450)).toBe(1);
  });
});

describe('a wildfire’s flames (specs/42-jobs.md#wildfires)', () => {
  it('spread across 7 m of hillside, where a town fire’s are small', () => {
    expect(wildfireRules.flames).toBe(7);
    const fires = new Fires();
    const town = fires.ignite(0, 0, 0, 1)[0];
    expect(town.spread).toBeUndefined();
    const wild = new Wildfire(fires, grass(), { x: 0, z: 0 }, 1);
    expect(wild.burning.length).toBeGreaterThan(0);
    for (const p of wild.burning) expect(p.spread).toBe(7);
  });
});

describe('the smoke plume (specs/42-jobs.md#wildfires)', () => {
  const at = (n: number, x0 = 100, z0 = -50) => Array.from({ length: n }, (_, i) => ({ x: x0 + (i % 5) * 8, z: z0 + Math.floor(i / 5) * 8 }));
  const still = { x: 0, z: 0 };

  it('stands over the middle of what’s burning, and is gone once nothing is', () => {
    expect(plumeOf([], still)).toBeNull();
    const p = plumeOf([{ x: 0, z: 0 }, { x: 40, z: 20 }], still)!;
    expect(p.x).toBeCloseTo(20);
    expect(p.z).toBeCloseTo(10);
  });

  it('grows with the fire, from 600 m for one patch to 1,500 m at 20 or more', () => {
    expect(plumeOf(at(1), still)!.height).toBeCloseTo(plumeRules.low);
    expect(plumeRules.low).toBe(600);
    const heights = [1, 5, 10, 20].map((n) => plumeOf(at(n), still)!.height);
    for (let i = 1; i < heights.length; i++) expect(heights[i]).toBeGreaterThan(heights[i - 1]);
    expect(heights[3]).toBeCloseTo(1500);
    expect(plumeOf(at(30), still)!.height).toBeCloseTo(1500);
  });

  it('is never more than a third lost in the haze, however far off; close by, it hazes like the clouds', () => {
    // Linear fog: how much of the color is left at `depth`, the shader's depth over the reach.
    const left = (depth: number, fog: { start: number; end: number }, reach: number) => Math.min(1, Math.max(0, (fog.end - depth / reach) / (fog.end - fog.start)));
    for (const fog of [{ start: 360, end: 900 }, { start: 960, end: 2400 }, { start: 1360, end: 3400 }, { start: 6400, end: 16_000 }])
      for (const d of [100, 1000, 3000, 6000, 9000, 20_000]) {
        const clouds = Math.min(3, 9000 / fog.end);
        const reach = plumeHaze(d, fog, clouds);
        expect(reach).toBeGreaterThanOrEqual(clouds);
        expect(left(d, fog, reach)).toBeGreaterThanOrEqual(2 / 3 - 1e-9);
        if (left(d, fog, clouds) >= 2 / 3) expect(reach).toBe(clouds);
      }
  });

  it('leans downwind, plainly on a breezy day and more on a windy one, never past 45°, and goes straight up in still air', () => {
    expect(plumeOf(at(10), still)!.lean).toEqual({ x: 0, z: 0 });
    const breeze = plumeOf(at(10), { x: 3, z: 0 })!;
    expect(breeze.lean.x).toBeGreaterThan(0);
    expect(Math.abs(breeze.lean.z)).toBeLessThan(1e-9);
    const gale = plumeOf(at(10), { x: 0, z: -40 })!;
    expect(gale.lean.z).toBeLessThan(0);
    expect(Math.hypot(gale.lean.x, gale.lean.z)).toBeCloseTo(gale.height);
    // Whatever its height, the same wind gives the same slant, and the puffs off each patch share it.
    for (const n of [1, 20])
      for (const [wind, low, high] of [[weatherKinds.clear.wind, 5, 12], [weatherKinds.breezy.wind, 20, 30], [weatherKinds.windy.wind, 35, 45]]) {
        const p = plumeOf(at(n), { x: 0, z: wind })!;
        const degrees = (Math.atan2(p.lean.z, p.height) * 180) / Math.PI;
        expect(degrees).toBeGreaterThan(low);
        expect(degrees).toBeLessThan(high);
        expect(smokeSlant({ x: 0, z: wind }).z).toBeCloseTo(p.lean.z / p.height);
      }
    expect(Math.hypot(plumeOf(at(10), { x: 0, z: -6 })!.lean.z, 0)).toBeGreaterThan(Math.abs(breeze.lean.x));
  });

  it('curves over in the stronger wind aloft, flattening toward the top, and stands straight in still air', () => {
    const steps = Array.from({ length: 21 }, (_, i) => i / 20);
    /** How far off vertical it goes between each step and the next, degrees. */
    const angles = (wind: number) => {
      const p = plumeOf(at(20), { x: wind, z: 0 })!;
      const path = steps.map((t) => plumeAt(p, t));
      return path.slice(1).map((q, i) => {
        expect(q.y).toBeGreaterThan(path[i].y);
        return (Math.atan2(q.x - path[i].x, q.y - path[i].y) * 180) / Math.PI;
      });
    };
    expect(angles(0).every((a) => Math.abs(a) < 1e-9)).toBe(true);
    for (const wind of [weatherKinds.clear.wind, weatherKinds.breezy.wind, weatherKinds.windy.wind, 40]) {
      const a = angles(wind);
      for (let i = 1; i < a.length; i++) expect(a[i]).toBeGreaterThan(a[i - 1]);
    }
    expect(angles(weatherKinds.clear.wind).at(-1)).toBeLessThan(30);
    expect(angles(weatherKinds.breezy.wind).at(-1)).toBeGreaterThan(50);
    expect(angles(weatherKinds.windy.wind).at(-1)).toBeGreaterThan(75);
    const p = plumeOf(at(20), { x: weatherKinds.windy.wind, z: 0 })!;
    expect(plumeAt(p, 1).y / p.height).toBeGreaterThan(0.6);
    expect(plumeAt(p, 1).y / p.height).toBeLessThan(0.75);
    expect(plumeAt(p, 0)).toEqual({ x: 0, y: 0, z: 0 });
  });
});

describe('fire weather', () => {
  const day = { season: 'summer' as const, kind: 'clear', rain: 0, snow: 0, hail: 0, haze: 0, storm: 0 };
  it('is a clear or breezy summer or autumn day, with nothing falling, no haze and no storm', () => {
    expect(fireWeather(day)).toBe(true);
    expect(fireWeather({ ...day, kind: 'breezy' })).toBe(true);
    expect(fireWeather({ ...day, season: 'autumn' })).toBe(true);
    expect(fireWeather({ ...day, season: 'autumn', kind: 'breezy' })).toBe(true);
  });
  it('is never windy, stormy, showery, rainy, hazy, the island storm, or winter', () => {
    expect(fireWeather({ ...day, kind: 'windy', haze: 0.25 })).toBe(false);
    expect(fireWeather({ ...day, kind: 'stormy', rain: 1, haze: 1 })).toBe(false);
    expect(fireWeather({ ...day, season: 'autumn', kind: 'showers', rain: 0.35, haze: 0.4 })).toBe(false);
    // Blending toward rain from a clear day, or a haze coming in.
    expect(fireWeather({ ...day, rain: 0.1 })).toBe(false);
    expect(fireWeather({ ...day, haze: 0.3 })).toBe(false);
    expect(fireWeather({ ...day, storm: 0.2 })).toBe(false);
    expect(fireWeather({ ...day, season: 'winter', kind: 'sunny' })).toBe(false);
  });
});

describe('a wildfire', () => {
  it('starts as 5 patches on the grid, burning at full heat', () => {
    const fires = new Fires();
    const fire = new Wildfire(fires, grass(), { x: 100, z: 50 }, 1);
    expect(fire.burning).toHaveLength(wildfireRules.start);
    expect(fire.burning.every((p) => p.heat === 100)).toBe(true);
    for (const p of fire.burning) for (const q of fire.burning) if (p !== q) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(wildfireRules.cell * 0.6);
    expect(fires.burning).toHaveLength(wildfireRules.start);
  });

  it('left alone, grows, and reaches the burned limit within 6 minutes, never dying down by itself', () => {
    for (let seed = 10; seed < 20; seed++) {
      const f = new Fires();
      const w = new Wildfire(f, grass(), { x: 0, z: 0 }, seed);
      run(f, w, 360);
      expect(w.lost, `seed ${seed}`).toBe(true);
    }
    const fires = new Fires();
    const fire = new Wildfire(fires, grass(), { x: 0, z: 0 }, 2);
    run(fires, fire, 30);
    expect(fire.burning.length + fire.burned).toBeGreaterThan(wildfireRules.start);
    run(fires, fire, 330);
    expect(fire.burned).toBeGreaterThanOrEqual(wildfireRules.limit);
    expect(fire.lost).toBe(true);
    expect(fire.done).toBe(true);
  });

  it('smolders while you’re far off: no spreading, nothing burning out', () => {
    const fires = new Fires();
    const fire = new Wildfire(fires, grass(), { x: 0, z: 0 }, 9);
    const far = { x: wildfireRules.wake + 50, z: 0 };
    for (let t = 0; t < 120; t += 0.1) {
      fire.step(0.1, { x: 5, z: 0 }, far);
      fires.step(0.1);
    }
    expect(fire.burning).toHaveLength(wildfireRules.start);
    expect(fire.burned).toBe(0);
    // Close by, it wakes.
    for (let t = 0; t < 60; t += 0.1) {
      fire.step(0.1, still, { x: 100, z: 0 });
      fires.step(0.1);
    }
    expect(fire.cells().length).toBeGreaterThan(wildfireRules.start);
  });

  it('never has more than 30 patches burning at once', () => {
    const fires = new Fires();
    const fire = new Wildfire(fires, grass(), { x: 0, z: 0 }, 3);
    let most = 0;
    run(fires, fire, 300, { x: 6, z: 0 }, () => (most = Math.max(most, fire.burning.length)));
    expect(most).toBeLessThanOrEqual(wildfireRules.most);
    expect(most).toBeGreaterThan(wildfireRules.start);
  });

  it('runs uphill faster than down, and downwind faster than up', () => {
    let up = 0,
      down = 0,
      lee = 0,
      windward = 0;
    for (let seed = 1; seed <= 8; seed++) {
      // A slope rising to the east, 1 in 3.
      const slope = new Fires();
      const a = new Wildfire(slope, grass({ height: (x) => x / 3 }), { x: 0, z: 0 }, seed);
      run(slope, a, 60);
      for (const c of a.cells()) (c.x > 4 ? (up += 1) : c.x < -4 ? (down += 1) : 0);
      // Flat, the wind blowing toward +z at 8 m/s.
      const flat = new Fires();
      const b = new Wildfire(flat, grass(), { x: 0, z: 0 }, seed);
      run(flat, b, 60, { x: 0, z: 8 });
      for (const c of b.cells()) (c.z > 4 ? (lee += 1) : c.z < -4 ? (windward += 1) : 0);
    }
    expect(up).toBeGreaterThan(down * 1.5);
    expect(lee).toBeGreaterThan(windward * 1.5);
  });

  it('never lights a road, water or a building: only what can burn', () => {
    const fires = new Fires();
    // A road 20 m wide across the slope from x = 12 to 32; nothing burns there.
    const road = (x: number) => x > 12 && x < 32;
    const fire = new Wildfire(fires, grass({ burnable: (x) => !road(x) }), { x: 0, z: 0 }, 4);
    let lit = 0;
    run(fires, fire, 300, { x: 10, z: 0 }, () => {
      for (const p of fire.burning) if (road(p.x)) lit++;
    });
    expect(lit).toBe(0);
    expect(fire.cells().every((c) => !road(c.x))).toBe(true);
    expect(fire.cells().some((c) => c.x > 32)).toBe(false);
  });

  it('never lights burned or doused ground again', () => {
    const fires = new Fires();
    const fire = new Wildfire(fires, grass(), { x: 0, z: 0 }, 5);
    // Douse the first patch at once: it's saved.
    const first = fire.burning[0];
    for (let t = 0; t < 3; t += 0.1) fires.douse(new V3(first.x, 0, first.z), 2, 0.1);
    fire.step(0.1, still);
    expect(fire.saved).toBe(1);
    const seen = new Map<string, number>();
    run(fires, fire, 300, still, () => {
      for (const c of fire.cells()) {
        const k = `${c.i},${c.j}`;
        const was = seen.get(k);
        if (was !== undefined && was !== 0 && c.state === 'burning') throw new Error(`${k} caught again`);
        seen.set(k, c.state === 'burning' ? 0 : 1);
      }
    });
    expect(fire.cells().find((c) => c.i === first.i && c.j === first.j)?.state).toBe('saved');
  });

  it('is contained by water landing on its patches, one every 2 s, with 12 or fewer caught', () => {
    const fires = new Fires();
    const fire = new Wildfire(fires, grass(), { x: 0, z: 0 }, 6);
    // The engine has a few seconds' drive first, then works the hottest patch for 2 s at a time.
    let target: { x: number; z: number } | null = null;
    run(fires, fire, 600, { x: 3, z: 0 }, (t) => {
      if (t < 10) return;
      if (Math.round(t * 10) % 20 === 0 || !target || !fire.burning.some((p) => p.x === target!.x && p.z === target!.z)) {
        const hottest = [...fire.burning].sort((a, b) => b.heat - a.heat)[0];
        target = hottest ? { x: hottest.x, z: hottest.z } : null;
      }
      if (target) fires.douse(new V3(target.x, 0, target.z), 6, 0.1);
    });
    expect(fire.contained).toBe(true);
    expect(fire.caught).toBeLessThanOrEqual(wildfireRules.stars[0]);
    expect(fire.starsFor()).toBe(3);
  });

  it('gives stars by how much ground caught, and puts its flames out when called off', () => {
    const fires = new Fires();
    const fire = new Wildfire(fires, grass(), { x: 0, z: 0 }, 7);
    expect(wildfireRules.stars).toEqual([12, 25]);
    expect(fire.caught).toBe(wildfireRules.start);
    expect(fire.starsFor()).toBe(3);
    // Let it spread a while (you close by), then count.
    const grown = (n: number) => {
      while (fire.caught < n && !fire.done) {
        fire.step(0.1, { x: 0, z: 0 });
        fires.step(0.1);
      }
      return fire.starsFor();
    };
    expect(grown(13)).toBe(fire.caught <= 12 ? 3 : fire.caught <= 25 ? 2 : 1);
    expect(grown(26)).toBe(1);
    fires.ignite(500, 0, 500, 1);
    fire.extinguish();
    expect(fire.burning).toHaveLength(0);
    // Only its own patches go: another fire burns on.
    expect(fires.burning).toHaveLength(1);
  });

  it('starts only where the ground can burn, moving off a road to the nearest grass', () => {
    const fires = new Fires();
    const fire = new Wildfire(fires, grass({ burnable: (x) => x > 20 }), { x: 0, z: 0 }, 8);
    expect(fire.burning.length).toBeGreaterThan(0);
    expect(fire.burning.every((p) => p.x > 20)).toBe(true);
  });

  it('for the air attack: starts as a 3 × 3 block, wakes within its own distance, and has its own stars and pace', () => {
    const fires = new Fires();
    const fire = new Wildfire(fires, grass(), { x: 0, z: 0 }, 3, { start: 9, wake: 2000, chance: 0.15, stars: [30, 50] });
    expect(fire.burning).toHaveLength(9);
    const xs = new Set(fire.burning.map((p) => p.i)),
      zs = new Set(fire.burning.map((p) => p.j));
    expect(xs.size).toBe(3);
    expect(zs.size).toBe(3);
    // 2.5 km off it smolders; 1.5 km off it spreads.
    for (let t = 0; t < 60; t += 0.1) fire.step(0.1, still, { x: 2500, z: 0 });
    expect(fire.caught).toBe(9);
    for (let t = 0; t < 60; t += 0.1) fire.step(0.1, still, { x: 1500, z: 0 });
    expect(fire.caught).toBeGreaterThan(9);
    expect(fire.starsFor()).toBe(fire.caught <= 30 ? 3 : fire.caught <= 50 ? 2 : 1);
  });

  it('can’t spread onto coated ground, and coating a burning patch puts it out', () => {
    const fires = new Fires();
    const fire = new Wildfire(fires, grass(), { x: 0, z: 0 }, 5);
    // A ring of retardant round the start: the fire burns out inside it and goes no further.
    for (let a = 0; a < Math.PI * 2; a += 0.2) fire.coat(Math.cos(a) * 30, Math.sin(a) * 30, 12);
    run(fires, fire, 400);
    for (const c of fire.cells()) if (c.state !== 'coated') expect(Math.hypot(c.x, c.z)).toBeLessThan(30);
    expect(fire.done).toBe(true);
    // A fresh one coated where it burns: out, and saved, at the next step.
    const second = new Wildfire(fires, grass(), { x: 500, z: 0 }, 6);
    for (const p of second.burning) second.coat(p.x, p.z, 12);
    second.step(0.1, still);
    expect(second.burning).toHaveLength(0);
    expect(second.contained).toBe(true);
    expect(second.saved).toBe(5);
  });
});
