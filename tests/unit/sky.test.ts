import { describe, expect, it } from 'vitest';
import { GameClock, canyonFogAt, clockText, fogAt, fogDistance, litWindow, skyAt } from '../../src/gameplay/sky';
import { dayOf } from '../../src/gameplay/seasons';

const deg = (r: number) => (r * 180) / Math.PI;

describe('sun path', () => {
  it('peaks at 60° at 1 pm, touches the horizon at 6 am and 8 pm, and sets below it at night', () => {
    expect(deg(skyAt(13).sunElevation)).toBeCloseTo(60, 1);
    expect(deg(skyAt(6).sunElevation)).toBeCloseTo(0, 1);
    expect(deg(skyAt(20).sunElevation)).toBeCloseTo(0, 1);
    expect(skyAt(0).sunElevation).toBeLessThan(-0.3);
    for (let h = 0; h < 24; h += 0.25) expect(Math.abs(skyAt(h).sunDirection.length() - 1)).toBeLessThan(1e-6);
  });

  it('rises in the east, crosses the south and sets in the west', () => {
    expect(skyAt(7).sunDirection.x).toBeGreaterThan(0.8);
    expect(skyAt(13).sunDirection.z).toBeGreaterThan(0.4);
    expect(skyAt(19).sunDirection.x).toBeLessThan(-0.8);
  });
});

describe('a summer day', () => {
  // Minutes in each part of the day, sampled once a game minute.
  const parts = () => {
    let day = 0,
      night = 0,
      dusk = 0,
      dawn = 0;
    for (let m = 0; m < 24 * 60; m++) {
      const h = m / 60,
        light = skyAt(h).daylight;
      if (light >= 0.999) day++;
      else if (light <= 0.001) night++;
      else if (h > 12) dusk++;
      else dawn++;
    }
    return { day: day / 60, night: night / 60, dusk: dusk / 60, dawn: dawn / 60 };
  };

  it('gives about 13 hours of daylight, an hour each of dusk and dawn, and 9 hours of night', () => {
    const p = parts();
    expect(p.day).toBeGreaterThan(12.75);
    expect(p.day).toBeLessThan(13.25);
    expect(p.night).toBeGreaterThan(8.75);
    expect(p.night).toBeLessThan(9.25);
    for (const t of [p.dusk, p.dawn]) {
      expect(t).toBeGreaterThan(0.8);
      expect(t).toBeLessThan(1.2);
    }
  });

  it('starts dusk around 7:30 pm and ends dawn around 6:30 am', () => {
    expect(skyAt(19.4).daylight).toBe(1);
    expect(skyAt(19.75).daylight).toBeLessThan(1);
    expect(skyAt(20.6).daylight).toBe(0);
    expect(skyAt(5.4).daylight).toBe(0);
    expect(skyAt(6.25).daylight).toBeGreaterThan(0);
    expect(skyAt(6.6).daylight).toBe(1);
  });

  it('holds a full-day sky through daylight and a full-night sky through the night', () => {
    for (let h = 6.6; h < 19.4; h += 0.1) {
      const s = skyAt(h);
      expect(s.sunIntensity).toBeCloseTo(1.6, 6);
      for (const c of s.skyTint) expect(c).toBeCloseTo(1, 6);
      expect(s.stars).toBe(0);
      expect(s.moonIntensity).toBe(0);
      expect(s.lightsOn).toBe(false);
    }
    for (let h = 20.6; h < 24 + 5.4; h += 0.1) {
      const s = skyAt(h);
      expect(s.sunIntensity).toBe(0);
      expect(s.stars).toBe(1);
      expect(s.moonIntensity).toBeCloseTo(0.35, 6);
      expect(s.lightsOn).toBe(true);
    }
  });
});

describe('colors and lights', () => {
  it('warms the light at sunset and darkens the night sky without going black', () => {
    const noon = skyAt(12),
      sunset = skyAt(19.75),
      night = skyAt(23);
    expect(sunset.sunColor[0] - sunset.sunColor[2]).toBeGreaterThan(noon.sunColor[0] - noon.sunColor[2] + 0.2);
    const brightness = (c: number[]) => c[0] + c[1] + c[2];
    expect(brightness(night.horizon)).toBeLessThan(brightness(noon.horizon) * 0.4);
    for (let h = 0; h < 24; h += 0.5) expect(brightness(skyAt(h).ambient)).toBeGreaterThan(0.25);
    expect(night.stars).toBeGreaterThan(0.9);
    expect(noon.stars).toBe(0);
  });

  it('turns the lights on below 4° of sun elevation', () => {
    expect(skyAt(23).lightsOn).toBe(true);
    expect(skyAt(5.5).lightsOn).toBe(true);
    expect(skyAt(12).lightsOn).toBe(false);
    for (let h = 0; h < 24; h += 0.05) {
      const s = skyAt(h);
      if (Math.abs(deg(s.sunElevation) - 4) > 0.2) expect(s.lightsOn).toBe(deg(s.sunElevation) < 4);
    }
  });
});

describe('marine layer', () => {
  it('rolls in after 1 am, stays thick through the early morning, and burns off by 10 am', () => {
    expect(fogAt(1)).toBeLessThan(0.05);
    expect(fogAt(2)).toBeGreaterThan(0.3);
    expect(fogAt(2)).toBeLessThan(0.7);
    for (const h of [3, 5, 7, 8]) expect(fogAt(h)).toBeGreaterThan(0.9);
    expect(fogAt(9)).toBeGreaterThan(0.4);
    expect(fogAt(10)).toBeLessThan(0.05);
  });

  it('leaves the afternoon, evening and night before 1 am clear', () => {
    for (const h of [11, 13, 16, 19, 20, 21.5, 23, 0, 0.5]) expect(fogAt(h)).toBeLessThan(0.05);
  });

  it('closes in to about 250 m near the ground and clears above 450 m', () => {
    const clear = { start: 700, end: 2400 };
    expect(fogDistance(1, 10, clear).end).toBeCloseTo(250, -1);
    expect(fogDistance(1, 500, clear)).toEqual(clear);
    expect(fogDistance(0, 10, clear)).toEqual(clear);
  });
});

describe('autumn light and canyon fog (specs/52-autumn.md)', () => {
  it('gives autumn late afternoons a warmer sun and ambient light than summer', () => {
    const summer = skyAt(16, dayOf('summer'));
    const autumn = skyAt(16, dayOf('autumn'));
    expect(autumn.sunColor[0] - autumn.sunColor[2]).toBeGreaterThan(summer.sunColor[0] - summer.sunColor[2] + 0.05);
    expect(autumn.ambient[0] - autumn.ambient[2]).toBeGreaterThan(summer.ambient[0] - summer.ambient[2] + 0.02);
    // Summer and winter stay completely untouched.
    expect(skyAt(16, dayOf('summer'))).toEqual(skyAt(16));
  });

  it('pools canyon fog after sunset through early morning below ~120 m and clears on the ridges above ~250 m', () => {
    expect(canyonFogAt(14, 'autumn')).toBe(0);
    expect(canyonFogAt(21, 'autumn')).toBeGreaterThan(0.8);
    expect(canyonFogAt(4, 'autumn')).toBeGreaterThan(0.8);
    expect(canyonFogAt(10, 'autumn')).toBe(0);
    expect(canyonFogAt(21, 'summer')).toBe(0);
    expect(canyonFogAt(21, 'winter')).toBe(0);
    const clear = { start: 700, end: 2400 };
    const valley = fogDistance(0, 10, clear, { fog: canyonFogAt(21, 'autumn'), elevation: 40 });
    const ridge = fogDistance(0, 10, clear, { fog: canyonFogAt(21, 'autumn'), elevation: 280 });
    expect(valley.end).toBeLessThan(300);
    expect(ridge).toEqual(clear);
  });
});

describe('the clock', () => {
  it('runs one game hour per real minute, wraps at midnight, and pins set times', () => {
    const clock = new GameClock();
    expect(clock.hour).toBe(14);
    clock.step(60);
    expect(clock.hour).toBeCloseTo(15, 6);
    clock.step(60 * 10);
    expect(clock.hour).toBeCloseTo(1, 6);
    clock.setting = 'night';
    clock.step(600);
    expect(clock.hour).toBe(23);
    clock.setting = 'sunset';
    expect(clock.hour).toBe(19.75);
    clock.setting = 'morning';
    expect(clock.hour).toBe(8);
    clock.setting = 'noon';
    expect(clock.hour).toBe(12);
    clock.setting = 'cycle';
    clock.step(30);
    expect(clock.hour).toBeCloseTo(12.5, 6);
  });

  it('formats the time for the HUD', () => {
    expect(clockText(14 + 5 / 60)).toBe('2:05 pm');
    expect(clockText(0)).toBe('12:00 am');
    expect(clockText(12)).toBe('12:00 pm');
    expect(clockText(23)).toBe('11:00 pm');
  });
});

describe('lit windows', () => {
  it('lights about 60% of windows, the same ones every night', () => {
    let lit = 0;
    for (let b = 0; b < 400; b++) for (let w = 0; w < 10; w++) if (litWindow(b, w)) lit++;
    expect(lit / 4000).toBeGreaterThan(0.55);
    expect(lit / 4000).toBeLessThan(0.65);
    expect(litWindow(17, 3)).toBe(litWindow(17, 3));
  });
});
