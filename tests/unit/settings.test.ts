import { describe, expect, it } from 'vitest';
import { defaultSettings, detailMargin, graphics, loadSettings, markQualityPicked, needsQualityPick, saveSettings, type Settings } from '../../src/settings';

function memory(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
  };
}
const broken = {
  getItem: () => {
    throw new Error('blocked');
  },
  setItem: () => {
    throw new Error('blocked');
  },
};

describe('settings', () => {
  it('falls back to the defaults with empty, broken or throwing storage', () => {
    expect(loadSettings(memory(), '')).toEqual(defaultSettings);
    expect(loadSettings(memory({ 'anything-simulator:settings': '{not json' }), '')).toEqual(defaultSettings);
    expect(loadSettings(broken, '')).toEqual(defaultSettings);
    expect(() => saveSettings(broken, defaultSettings)).not.toThrow();
    expect(defaultSettings).toMatchObject({ quality: 'high', traffic: true, mouse: 1, planeFlight: 'arcade', heliFlight: 'arcade', yoke: true, volume: 0.7, time: 'cycle', weather: 'changing', gore: true, fps: false });
  });

  it('shows the frame rate only once turned on', () => {
    const store = memory({ 'anything-simulator:settings': JSON.stringify({ fps: 'yes' }) });
    expect(loadSettings(store, '').fps).toBe(false);
    saveSettings(store, { ...defaultSettings, fps: true });
    expect(loadSettings(store, '').fps).toBe(true);
  });

  it('clamps numbers, rejects unknown choices and round-trips', () => {
    const store = memory({
      'anything-simulator:settings': JSON.stringify({ quality: 'extreme', traffic: 'yes', mouse: 9, volume: -1, time: 'night', yoke: false, weather: 'stormy' }),
    });
    const s = loadSettings(store, '');
    expect(s).toEqual({ ...defaultSettings, mouse: 2.5, volume: 0, time: 'night', yoke: false, weather: 'stormy' });
    const changed: Settings = { ...s, quality: 'medium', mouse: 0.5 };
    saveSettings(store, changed);
    expect(loadSettings(store, '')).toEqual(changed);
  });

  it('starts with driving aids enabled and saves the choice independently of flight controls', () => {
    for (const value of [undefined, null, false, 'sometimes']) {
      const store = memory({ 'anything-simulator:settings': JSON.stringify({ drivingAids: value, heliFlight: 'pro' }) });
      expect(loadSettings(store, '').drivingAids).toBe('enabled');
      saveSettings(store, { ...loadSettings(store, ''), drivingAids: 'disabled' });
      expect(loadSettings(store, '', { touch: true })).toMatchObject({ drivingAids: 'disabled', heliFlight: 'pro' });
    }
  });

  it('flies airplanes and helicopters each as picked, Arcade unless picked otherwise (specs/59-flight-controls.md#steps)', () => {
    const load = (saved: object, touch = false) => loadSettings({ getItem: () => JSON.stringify(saved), setItem() {} }, '', { touch });
    for (const touch of [false, true]) expect(load({}, touch)).toMatchObject({ planeFlight: 'arcade', heliFlight: 'arcade' });
    expect(load({ planeFlight: 'joystick' }).planeFlight).toBe('arcade');
    expect(load({ planeFlight: 'pro', heliFlight: 'arcade' })).toMatchObject({ planeFlight: 'pro', heliFlight: 'arcade' });
    expect(load({ planeFlight: 'aim', heliFlight: 'pro' })).toMatchObject({ planeFlight: 'aim', heliFlight: 'pro' });
    const stored = new Map<string, string>();
    const storage = { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v) };
    saveSettings(storage, { ...defaultSettings, planeFlight: 'pro', heliFlight: 'aim' });
    expect(loadSettings(storage, '')).toMatchObject({ planeFlight: 'pro', heliFlight: 'aim' });
  });

  it('from the one Flying setting before: mouse aim carries into both, and the rest start on Arcade', () => {
    const load = (saved: object, touch = false) => loadSettings({ getItem: () => JSON.stringify(saved), setItem() {} }, '', { touch });
    expect(load({ flight: 'aim' })).toMatchObject({ planeFlight: 'aim', heliFlight: 'aim' });
    // Pro was the default for a day, so a saved Pro wasn't necessarily picked.
    for (const flight of ['pro', 'arcade', 'yoke']) expect(load({ flight }, flight === 'yoke')).toMatchObject({ planeFlight: 'arcade', heliFlight: 'arcade' });
    // Once saved split, the old one doesn't count.
    expect(load({ flight: 'aim', planeFlight: 'pro', heliFlight: 'arcade' })).toMatchObject({ planeFlight: 'pro', heliFlight: 'arcade' });
    expect(load({ flight: 'aim' })).not.toHaveProperty('flight');
  });

  it('lets the URL override graphics and traffic for one visit without saving', () => {
    const store = memory();
    saveSettings(store, { ...defaultSettings, quality: 'high' });
    const s = loadSettings(store, '?quality=low&traffic=off');
    expect(s.quality).toBe('low');
    expect(s.traffic).toBe(false);
    expect(loadSettings(store, '').quality).toBe('high');
    expect(loadSettings(store, '?quality=medium').quality).toBe('medium');
  });

  it('lets the URL pick how aircraft fly for one visit, ignoring unknown values', () => {
    const store = memory();
    saveSettings(store, { ...defaultSettings, planeFlight: 'pro', heliFlight: 'pro' });
    // ?flight= sets both, ?heli= helicopters alone.
    expect(loadSettings(store, '?flight=aim')).toMatchObject({ planeFlight: 'aim', heliFlight: 'aim' });
    expect(loadSettings(store, '?flight=arcade', { touch: true })).toMatchObject({ planeFlight: 'arcade', heliFlight: 'arcade' });
    expect(loadSettings(store, '?flight=aim&heli=arcade')).toMatchObject({ planeFlight: 'aim', heliFlight: 'arcade' });
    expect(loadSettings(store, '?flight=yoke&heli=x')).toMatchObject({ planeFlight: 'pro', heliFlight: 'pro' });
    expect(loadSettings(store, '')).toMatchObject({ planeFlight: 'pro', heliFlight: 'pro' });
  });

  it('lets the URL set the time of day, weather and season for one visit without saving, ignoring unknown values', () => {
    const store = memory();
    saveSettings(store, { ...defaultSettings, time: 'night', weather: 'windy', season: 'autumn' });
    const s = loadSettings(store, '?time=noon&weather=stormy&season=winter');
    expect([s.time, s.weather, s.season]).toEqual(['noon', 'stormy', 'winter']);
    const saved = loadSettings(store, '');
    expect([saved.time, saved.weather, saved.season]).toEqual(['night', 'windy', 'autumn']);
    const odd = loadSettings(store, '?time=teatime&weather=soup&season=spring');
    expect([odd.time, odd.weather, odd.season]).toEqual(['night', 'windy', 'autumn']);
    expect(loadSettings(memory(), '?weather=clear').weather).toBe('clear');
  });

  it('defines three graphics levels with growing reach', () => {
    expect(graphics.low).toMatchObject({ detail: 700, close: 250, trees: 350, fineTerrain: 200, shadows: 0, cars: 30, haze: 900 });
    expect(graphics.medium).toMatchObject({ detail: 1500, close: 450, trees: 800, fineTerrain: 350, shadows: 1024, cars: 50, haze: 2400 });
    expect(graphics.high).toMatchObject({ detail: 3600, close: 900, trees: 1900, fineTerrain: 650, shadows: 2048, cars: 70, haze: 3400 });
    // On High the haze ends just inside what's built, so the far edge of town doesn't show.
    expect(graphics.high.haze).toBeLessThan(graphics.high.detail);
  });

  it('adds Ultra: High near you, built 1.5 times as far out, then the whole map out to 40 km', () => {
    const { view, airHaze, haze, far } = graphics.ultra;
    for (const k of ['shadows', 'cars', 'pixelRatio', 'closeTrees'] as const) expect(graphics.ultra[k]).toBe(graphics.high[k]);
    // Twice as far cost twice the graphics card's frame and 3.2 GB of its memory; 1.5 times, about
    // 1–3 ms and 600 MB (docs/performance-findings-2026-12-04.md).
    for (const k of ['detail', 'close', 'trees', 'fineTerrain'] as const) expect(graphics.ultra[k]).toBe(graphics.high[k] * 1.5);
    expect({ view, haze, airHaze, far }).toEqual({ view: 40_000, haze: 16_000, airHaze: 38_000, far: true });
    // The other levels draw to 9.5 km, their haze 5.5 km farther from the air, as before.
    for (const level of ['low', 'medium', 'high'] as const) {
      expect(graphics[level].view).toBe(9500);
      expect(graphics[level].airHaze).toBe(graphics[level].haze + 5500);
      expect(graphics[level].far).toBe(false);
    }
  });

  it('keeps a picked Ultra on a touch screen too, and the URL may ask for it anywhere', () => {
    const store = memory();
    saveSettings(store, { ...defaultSettings, quality: 'ultra' });
    markQualityPicked(store);
    expect(loadSettings(store, '').quality).toBe('ultra');
    expect(loadSettings(store, '', { touch: true }).quality).toBe('ultra');
    expect(loadSettings(memory(), '?quality=ultra', { touch: true }).quality).toBe('ultra');
    expect(loadSettings(memory(), '?quality=ultra').quality).toBe('ultra');
  });

  it('starts touch screens on Medium until a level is picked, and computers on High', () => {
    const touch = { touch: true };
    expect(loadSettings(memory(), '', touch).quality).toBe('medium');
    expect(loadSettings(memory(), '').quality).toBe('high');
    // Settings saved before the rule (or from changing something else) don't count as a pick.
    const store = memory();
    saveSettings(store, { ...defaultSettings, quality: 'high', volume: 0.4 });
    expect(loadSettings(store, '', touch)).toMatchObject({ quality: 'medium', volume: 0.4 });
    expect(loadSettings(store, '').quality).toBe('high');
    // Picking a level in Settings sticks on either.
    markQualityPicked(store);
    expect(loadSettings(store, '', touch).quality).toBe('high');
    saveSettings(store, { ...defaultSettings, quality: 'low' });
    expect(loadSettings(store, '', touch).quality).toBe('low');
    // The URL still overrides it for one visit.
    expect(loadSettings(memory(), '?quality=high', touch).quality).toBe('high');
    expect(() => markQualityPicked(broken)).not.toThrow();
  });

  it('asks for a graphics level on the first visit ever, and never again (specs/09-settings.md#picking-a-level-first)', () => {
    expect(needsQualityPick(memory(), '')).toBe(true);
    // A level picked here, Play pressed before, or settings saved: someone who has played.
    const picked = memory();
    markQualityPicked(picked);
    expect(needsQualityPick(picked, '')).toBe(false);
    expect(needsQualityPick(memory({ 'anything-simulator:welcomed': '1' }), '')).toBe(false);
    const saved = memory();
    saveSettings(saved, { ...defaultSettings, volume: 0.4 });
    expect(needsQualityPick(saved, '')).toBe(false);
    // The URL's level counts as a pick for the visit, and isn't saved as one.
    const visit = memory();
    expect(needsQualityPick(visit, '?quality=low')).toBe(false);
    expect(needsQualityPick(visit, '?quality=extreme')).toBe(true);
    expect(needsQualityPick(visit, '?traffic=off')).toBe(true);
    expect(visit.data).toEqual({});
    // Storage that can't be read knows nothing of earlier visits.
    expect(needsQualityPick(broken, '')).toBe(true);
    expect(needsQualityPick(undefined, '')).toBe(true);
  });

  it('lets go of roads and buildings 300 m past the radius, and draws fewer pixels on Low', () => {
    expect(detailMargin).toBe(300);
    expect(graphics.low.detail + detailMargin).toBe(1000);
    expect(graphics.low.pixelRatio).toBe(1.25);
    expect(graphics.medium.pixelRatio).toBe(1.5);
    expect(graphics.high.pixelRatio).toBe(1.5);
  });
});
