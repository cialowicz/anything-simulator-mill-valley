import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { millValleyLayout } from '../../src/gameplay/fleet';
import { loadStartPlace, saveStartPlace } from '../../src/gameplay/start-place';
import { readTerrain } from './map-files';

const names = ['Downtown Mill Valley', 'Old Railroad Grade', 'Hawk Hill'];

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
}

describe('the start place', () => {
  it('takes old 18-wheeler starts and links to Richardson Bay Airfield', () => {
    const list = [...names, 'Richardson Bay Airfield'];
    expect(loadStartPlace(memory({ 'anything-simulator:start': '18-wheeler' }), list)).toBe(names.length);
    expect(loadStartPlace(memory(), list, '?at=18-wheeler')).toBe(names.length);
  });

  it('keeps saved and linked Lagunitas starts at the racetrack', () => {
    const list = [...names, 'Lagunitas Ridge Racetrack'];
    const store = memory();
    saveStartPlace(store, 'Lagunitas Ridge');
    expect(loadStartPlace(store, list)).toBe(names.length);
    expect(loadStartPlace(memory(), list, '?at=Lagunitas-Ridge')).toBe(names.length);
    expect(loadStartPlace(memory(), list, '?at=racetrack')).toBe(names.length);
  });

  it('starts downtown with nothing saved, and gives back a saved choice', () => {
    const store = memory();
    expect(loadStartPlace(store, names)).toBe(0);
    saveStartPlace(store, 'Hawk Hill');
    expect(loadStartPlace(store, names)).toBe(2);
  });

  it('falls back to downtown for an unknown place, unreadable data or blocked storage', () => {
    expect(loadStartPlace(memory({ 'anything-simulator:start': 'Atlantis' }), names)).toBe(0);
    expect(loadStartPlace(memory({ 'anything-simulator:start': '{not json' }), names)).toBe(0);
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(loadStartPlace(blocked, names)).toBe(0);
    expect(() => saveStartPlace(blocked, 'Hawk Hill')).not.toThrow();
  });

  it('takes a place that was renamed to its new name: the Meadow Club, then Hero Headquarters, is Vindicators Viewtower now', () => {
    const list = [...names, 'Vindicators Viewtower'];
    expect(loadStartPlace(memory({ 'anything-simulator:start': 'Meadow Club' }), list)).toBe(3);
    expect(loadStartPlace(memory(), list, '?at=meadow-club')).toBe(3);
    expect(loadStartPlace(memory({ 'anything-simulator:start': 'Hero Headquarters' }), list)).toBe(3);
    expect(loadStartPlace(memory(), list, '?at=hero-headquarters')).toBe(3);
  });

  it('takes the first seaplane base by its old name, Seaplane base, to Manzanita Seaplane Base', () => {
    const list = [...names, 'Manzanita Seaplane Base', 'Phoenix Landing Seaplane Base'];
    expect(loadStartPlace(memory({ 'anything-simulator:start': 'Seaplane base' }), list)).toBe(names.length);
    expect(loadStartPlace(memory(), list, '?at=seaplane-base')).toBe(names.length);
  });

  it('takes ?at= from the address over the saved place, by name in any case and with hyphens or + for spaces, saving nothing', () => {
    const store = memory({ 'anything-simulator:start': 'Old Railroad Grade' });
    for (const search of ['?at=Hawk%20Hill', '?at=hawk-hill', '?at=HAWK+HILL', '?quality=low&at=hawk-hill']) expect(loadStartPlace(store, names, search)).toBe(2);
    expect(store.getItem('anything-simulator:start')).toBe('Old Railroad Grade');
    // A name the list doesn't have leaves the saved place, or downtown.
    expect(loadStartPlace(store, names, '?at=atlantis')).toBe(1);
    expect(loadStartPlace(memory(), names, '?at=atlantis')).toBe(0);
    expect(loadStartPlace(memory(), names, '?at=')).toBe(0);
    // Without the option, as before.
    expect(loadStartPlace(store, names, '?quality=low')).toBe(1);
  });
});

describe('Hawk Hill', () => {
  const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
  const bin = readTerrain();
  const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
  const layout = millValleyLayout(world);
  const project = (lat: number, lon: number) => ({
    x: (lon + 122.54801) * (Math.PI / 180) * 6378137 * Math.cos(37.90649 * (Math.PI / 180)),
    z: -(lat - 37.90649) * (Math.PI / 180) * 6378137,
  });

  it('is a fast-travel place on the dry summit north of Joyce Way, facing downtown, with an MD 500 near', () => {
    const hill = layout.places.find((p) => p.name === 'Hawk Hill')!.place;
    expect(hill).toBeTruthy();
    const top = project(37.88359183428171, -122.53014940189036);
    expect(Math.hypot(hill.x - top.x, hill.z - top.z)).toBeLessThan(30);
    const y = world.ground(hill.x, hill.z, 1e4).y;
    expect(y).toBeGreaterThan(110);
    expect(world.solid(hill.x, hill.z, 0.4, y + 0.2, y + 1.8)).toBeNull();
    // Facing downtown (north-west): forward is (-sin yaw, -cos yaw).
    const fx = -Math.sin(hill.yaw),
      fz = -Math.cos(hill.yaw);
    expect((fx * -hill.x + fz * -hill.z) / Math.hypot(hill.x, hill.z)).toBeGreaterThan(0.9);
    // The summit is rounded: the nearest level ground for its rotor is a short walk down.
    expect(layout.vehicles.some((v) => v.model === 'md500' && Math.hypot(v.x - hill.x, v.z - hill.z) < 60)).toBe(true);
    expect(layout.vehicles.some((v) => v.id === 'hawk-hill-car')).toBe(false);
  });
});
