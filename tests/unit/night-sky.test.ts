import { describe, expect, it } from 'vitest';
import { V3 } from '../../src/physics/math';
import { celestialPole, galacticNormal, milkyPatches, milkyWay, moonAt, moonlightDirection, skyRules, skyTurn, starField } from '../../src/gameplay/night-sky';

const deg = (r: number) => (r * 180) / Math.PI;

describe('the stars', () => {
  const stars = starField();

  it('scatters 2,500 stars, the same every time', () => {
    expect(stars).toHaveLength(skyRules.stars);
    for (const s of stars) expect(Math.abs(s.direction.length() - 1)).toBeLessThan(1e-9);
    expect(starField()[123].direction).toEqual(stars[123].direction);
  });

  it('crowds them along the Milky Way', () => {
    // Stars per steradian within 15° of the galactic plane, and beyond it.
    const band = Math.sin((15 * Math.PI) / 180);
    const near = stars.filter((s) => Math.abs(s.direction.dot(galacticNormal)) < band).length;
    const bandArea = 4 * Math.PI * band;
    expect(near / bandArea / ((stars.length - near) / (4 * Math.PI - bandArea))).toBeGreaterThan(3);
  });

  it('makes a few bright and many faint, in several colors', () => {
    const bright = stars.filter((s) => s.brightness > 0.7).length;
    expect(bright / stars.length).toBeLessThan(0.1);
    expect(bright).toBeGreaterThan(20);
    const warm = stars.filter((s) => s.color[2] < s.color[0] - 0.1).length;
    const blue = stars.filter((s) => s.color[2] > s.color[0]).length;
    expect(warm).toBeGreaterThan(100);
    expect(blue).toBeGreaterThan(100);
  });

  it('turns the sky 15° an hour about the pole 38° above the north', () => {
    expect(deg(Math.asin(celestialPole.y))).toBeCloseTo(38, 6);
    expect(celestialPole.z).toBeLessThan(0);
    expect(skyTurn(5.3).rotate(celestialPole).sub(celestialPole).length()).toBeLessThan(1e-9);
    // A star due south on the celestial equator moves west.
    const south = new V3(0, Math.sin((52 * Math.PI) / 180), Math.cos((52 * Math.PI) / 180));
    const later = skyTurn(1).multiply(skyTurn(0).conjugate()).rotate(south);
    expect(deg(Math.acos(later.dot(south)))).toBeCloseTo(15, 4);
    expect(later.x).toBeLessThan(0);
  });

  it('arches the Milky Way up from the south late in the evening', () => {
    const band = milkyWay();
    expect(band.length).toBeGreaterThan(200);
    const turn = skyTurn(23);
    const brightest = band.reduce((a, b) => (b.brightness > a.brightness ? b : a));
    const core = turn.rotate(brightest.direction);
    // The core sits low in the south.
    expect(core.z).toBeGreaterThan(0.6);
    expect(core.y).toBeGreaterThan(0);
    expect(core.y).toBeLessThan(0.5);
  });
});

// Each 3° row across the band took its own patchiness, so the band was drawn in stripes along it.
describe("the Milky Way's patches", () => {
  it('blend smoothly across the band as along it, with no steps', () => {
    const rad = Math.PI / 180;
    let worst = 0;
    for (let l = 0; l < 2 * Math.PI; l += 0.37)
      for (let b = -16 * rad; b < 16 * rad; b += 0.05 * rad) {
        worst = Math.max(worst, Math.abs(milkyPatches(l, b + 0.05 * rad) - milkyPatches(l, b)), Math.abs(milkyPatches(l + 0.05 * rad, b) - milkyPatches(l, b)));
      }
    expect(worst).toBeLessThan(0.02);
  });
});

describe('the moon', () => {
  it('rises in the east near sunset, rides the southern sky and sets in the west near sunrise', () => {
    expect(moonAt(0).y).toBeGreaterThan(0.3);
    expect(moonAt(12).y).toBeLessThan(0);
    const high = [21, 22, 23, 0, 1, 2, 3, 4].map((h) => ({ h, y: moonAt(h).y }));
    expect(high.reduce((a, b) => (b.y > a.y ? b : a)).h).toBe(1);
    expect(moonAt(1).z).toBeGreaterThan(0.5);
    expect(moonAt(20.5).x).toBeGreaterThan(0.8);
    expect(moonAt(5.5).x).toBeLessThan(-0.8);
  });

  it('lights the town from where it is, never lower than 20°', () => {
    for (const h of [20, 21, 23, 1, 3, 5]) {
      const d = moonlightDirection(h);
      expect(Math.abs(d.length() - 1)).toBeLessThan(1e-9);
      expect(d.y).toBeGreaterThanOrEqual(Math.sin((20 * Math.PI) / 180) - 1e-9);
      const m = moonAt(h);
      // Same compass direction.
      expect(d.x * m.x + d.z * m.z).toBeGreaterThan(0);
    }
    expect(moonlightDirection(1).y).toBeCloseTo(moonAt(1).y, 6);
  });
});
