// The car radio's stations, sets and lists (specs/89-car-radio.md).
import { describe, expect, it } from 'vitest';
import { CarRadio, hasRadio, needsRadioTip, radioTip, radioTipShown, stations } from '../../src/gameplay/car-radio';
import { specs } from '../../src/gameplay/vehicles';
import { padMenu } from '../../src/controls/pad-layout';
import { radioChoices, touchActions, touchButtons, type TouchSituation } from '../../src/controls/touch-layout';
import { pressHandlers } from '../../src/controls/bindings';

const base: TouchSituation = { mode: 'car', swimming: false, freeFall: false, weapon: null, mounted: false, police: false, ramp: false, bicycle: false, lobby: false };

describe('stations', () => {
  it('each have their own id and a secure address', () => {
    expect(new Set(stations.map((s) => s.id)).size).toBe(stations.length);
    for (const s of stations) {
      expect(s.url).toMatch(/^https:/);
      expect(s.loudness).toBeGreaterThan(-30);
      expect(s.loudness).toBeLessThan(0);
      expect(s.name.length).toBeLessThanOrEqual(16);
    }
  });
});

describe('which vehicles have a radio', () => {
  it('cars, trucks, buses and aircraft you sit in do; bikes, boats, the hang glider and the rest do not', () => {
    const having = Object.entries(specs).filter(([, s]) => hasRadio(s)).map(([id]) => id);
    expect(having).toEqual(expect.arrayContaining(['maluch', 'pickup', 'bus', 'police', 'wrc', 'plane', 'cub', 'beaver', 'spooky', 'tanker', 'gyro', 'md500', 'apache', 'f16', 'jet']));
    for (const s of Object.values(specs)) {
      if (s.kind === 'plane') expect(hasRadio(s)).toBe(s.style !== 'glider');
      else if (s.kind === 'boat' || s.bike || s.formula || ['tank', 'tractor', 'snowmobile'].includes(s.style)) expect(hasRadio(s)).toBe(false);
      else expect(hasRadio(s)).toBe(true);
    }
    expect(hasRadio(undefined)).toBe(false);
  });
});

describe('the radio', () => {
  it('start off, and go on and off', () => {
    const r = new CarRadio();
    r.here = true;
    expect(r.station).toBeNull();
    r.toggle();
    expect(r.station).toBe(stations[0]);
    r.toggle();
    expect(r.station).toBeNull();
  });

  it('go round the stations both ways, and only while on', () => {
    const r = new CarRadio();
    r.here = true;
    expect(r.step(1)).toBe(false);
    expect(r.station).toBeNull();
    r.toggle();
    expect(r.step(-1)).toBe(true);
    expect(r.station).toBe(stations.at(-1));
    r.step(1);
    r.step(1);
    expect(r.station).toBe(stations[1]);
  });

  it('go with you from vehicle to vehicle, on or off as you left them', () => {
    const r = new CarRadio();
    r.here = true;
    r.pick(stations[2].id);
    // Out, and into the next.
    r.here = false;
    expect(r.station).toBeNull();
    r.here = true;
    expect(r.station).toBe(stations[2]);
    r.step(1);
    r.pick(null);
    r.here = false;
    r.here = true;
    expect(r.station).toBeNull();
    // Back on where it was.
    r.toggle();
    expect(r.station).toBe(stations[3]);
  });

  it('do nothing on foot, or for a station there is none of', () => {
    const r = new CarRadio();
    r.toggle();
    r.pick(stations[1].id);
    expect(r.step(1)).toBe(false);
    expect(r.station).toBeNull();
    r.here = true;
    expect(r.station).toBeNull();
    r.pick('pirate');
    expect(r.station).toBeNull();
  });
});

describe('the lists', () => {
  it('have Radio before what cannot be taken back, only where there is one', () => {
    const with_ = { ...base, radio: { station: null } };
    const ids = touchActions(with_).map((i) => i.id);
    expect(ids).toContain('radio');
    expect(ids.indexOf('radio')).toBeLessThan(ids.indexOf('reset'));
    expect(padMenu(with_).map((i) => i.id)).toContain('radio');
    expect(touchActions(base).map((i) => i.id)).not.toContain('radio');
    expect(radioChoices(base)).toEqual([]);
  });

  it('are there for a passenger', () => {
    const s = { ...base, mode: 'passenger' as const, radio: { station: null } };
    expect(touchActions(s).map((i) => i.id)).toEqual(['radio']);
    expect(touchButtons(s).map((b) => b.id)).toContain('actions');
  });

  it('offer Off and every station, the one playing marked', () => {
    const list = radioChoices({ ...base, radio: { station: stations[1].id } });
    expect(list.map((i) => i.key)).toEqual(['back', 'Radio:off', ...stations.map((s) => 'Radio:' + s.id)]);
    expect(list.filter((i) => i.label.startsWith('♪')).map((i) => i.key)).toEqual(['Radio:' + stations[1].id]);
    expect(radioChoices({ ...base, radio: { station: null } })[1].label).toBe('♪ Off');
  });
});

describe('the keys', () => {
  it('are / , and .', () => {
    const pressed: string[] = [];
    const say = (what: string) => () => (pressed.push(what), true);
    const keys = pressHandlers({ radioPower: say('power'), radioBefore: say('before'), radioAfter: say('after') });
    for (const k of ['Slash', 'Comma', 'Period']) keys[k]();
    expect(pressed).toEqual(['power', 'before', 'after']);
  });
});

describe('the tip', () => {
  it('names the controls you have', () => {
    expect(radioTip('keys')).toMatch(/\/.*comma.*period/i);
    expect(radioTip('touch')).toContain('power button');
    expect(radioTip('pad', 'D-pad ←')).toContain('D-pad ←');
  });

  it('shows once', () => {
    const saved = new Map<string, string>();
    const storage = { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) };
    expect(needsRadioTip(storage)).toBe(true);
    radioTipShown(storage);
    expect(needsRadioTip(storage)).toBe(false);
  });
});
