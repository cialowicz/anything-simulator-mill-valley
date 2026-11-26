import { describe, expect, it } from 'vitest';
import { Puffs, SkidMarks, Wetness, dustRate, hazeColor, headlightBeam, postFor, skidRules, sprayRate } from '../../src/gameplay/graphics';
import { skyAt } from '../../src/gameplay/sky';

describe('graphics levels', () => {
  it('keeps bloom, ambient occlusion and grading to High', () => {
    expect(postFor('medium', 0).grading).toBeNull();
    expect(postFor('high', 0).grading).not.toBeNull();
    expect(postFor('low', 1).bloom).toBe(0);
    expect(postFor('medium', 1).bloom).toBe(0);
    expect(postFor('low', 0).ssao || postFor('medium', 0).ssao).toBe(false);
    expect(postFor('high', 0).ssao).toBe(true);
    expect(postFor('high', 1).bloom).toBeGreaterThan(postFor('high', 0).bloom);
    expect(postFor('high', 0).bloom).toBeGreaterThan(0);
  });

  it('casts longer shadows on High', () => {
    expect(postFor('high', 0).shadows).toEqual({ distance: 200, cascades: 3 });
    expect(postFor('medium', 0).shadows).toEqual({ distance: 75, cascades: 2 });
  });

  it('casts headlight shadows on Medium and High only', () => {
    expect(postFor('low', 1).headlightShadows).toBe(0);
    expect(postFor('medium', 1).headlightShadows).toBe(512);
    expect(postFor('high', 1).headlightShadows).toBe(2048);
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
  it('puffs dust behind a car on dirt, not on pavement or at a crawl', () => {
    expect(dustRate('dirt', 10)).toBeGreaterThan(0);
    expect(dustRate('dirt', 20)).toBeGreaterThan(dustRate('dirt', 10));
    expect(dustRate('pavement', 10)).toBe(0);
    expect(dustRate('dirt', 3)).toBe(0);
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

describe('wet roads', () => {
  it('stay as they are when dry, darken and shine in heavy rain, and dry after it stops', () => {
    const w = new Wetness();
    expect(w.look()).toEqual({ darken: 0, gloss: 0 });
    for (let t = 0; t < 30; t += 0.1) w.step(0.1, 1);
    expect(w.look().darken).toBeCloseTo(0.35, 2);
    expect(w.look().gloss).toBeGreaterThan(0.3);
    for (let t = 0; t < 10; t += 0.1) w.step(0.1, 0);
    expect(w.look().darken).toBeGreaterThan(0.1);
    for (let t = 0; t < 25; t += 0.1) w.step(0.1, 0);
    expect(w.look().darken).toBe(0);
  });
});
