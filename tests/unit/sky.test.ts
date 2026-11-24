import { describe, expect, it } from 'vitest';
import { GameClock, clockText, fogAt, fogDistance, litWindow, skyAt } from '../../src/gameplay/sky';

const deg = (r: number) => (r * 180) / Math.PI;

describe('sun path', () => {
  it('peaks at 60° at 1 pm, touches the horizon at 6:30 am and 7:30 pm, and sets below it at night', () => {
    expect(deg(skyAt(13).sunElevation)).toBeCloseTo(60, 1);
    expect(deg(skyAt(6.5).sunElevation)).toBeCloseTo(0, 1);
    expect(deg(skyAt(19.5).sunElevation)).toBeCloseTo(0, 1);
    expect(skyAt(0).sunElevation).toBeLessThan(-0.3);
    for (let h = 0; h < 24; h += 0.25) expect(Math.abs(skyAt(h).sunDirection.length() - 1)).toBeLessThan(1e-6);
  });

  it('rises in the east, crosses the south and sets in the west', () => {
    expect(skyAt(7).sunDirection.x).toBeGreaterThan(0.8);
    expect(skyAt(13).sunDirection.z).toBeGreaterThan(0.4);
    expect(skyAt(19).sunDirection.x).toBeLessThan(-0.8);
  });
});

describe('colors and lights', () => {
  it('warms the light at sunset and darkens the night sky without going black', () => {
    const noon = skyAt(12),
      sunset = skyAt(19.1),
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
    expect(skyAt(6).lightsOn).toBe(true);
    expect(skyAt(12).lightsOn).toBe(false);
    for (let h = 0; h < 24; h += 0.05) {
      const s = skyAt(h);
      if (Math.abs(deg(s.sunElevation) - 4) > 0.2) expect(s.lightsOn).toBe(deg(s.sunElevation) < 4);
    }
  });
});

describe('marine layer', () => {
  it('is thick in the morning and evening and clear in the afternoon', () => {
    expect(fogAt(7)).toBeGreaterThan(0.9);
    expect(fogAt(20)).toBeGreaterThan(0.9);
    expect(fogAt(13)).toBeLessThan(0.05);
  });

  it('closes in to about 250 m near the ground and clears above 450 m', () => {
    const clear = { start: 700, end: 2400 };
    expect(fogDistance(1, 10, clear).end).toBeCloseTo(250, -1);
    expect(fogDistance(1, 500, clear)).toEqual(clear);
    expect(fogDistance(0, 10, clear)).toEqual(clear);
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
    expect(clock.hour).toBe(18.75);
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
