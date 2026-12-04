import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, type MapJson } from '../../src/world/map';
import { ParkExtras, extraRules, extraSpots, guide } from '../../src/gameplay/park-extras';
import { Dinosaurs } from '../../src/gameplay/dinosaurs';
import { dinoSpecies } from '../../src/world/models/dinosaurs';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
const park = world.mesozoic!;
const spots = extraSpots(park);
const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
};
const make = (storage = memory()) => ({ extras: new ParkExtras(spots, storage), dinos: new Dinosaurs(park, world, { seed: 45 }), storage });

describe('the park’s extras', () => {
  it('has a field-guide entry for every dinosaur', () => {
    for (const s of dinoSpecies) {
      expect(guide[s].name.length).toBeGreaterThan(3);
      expect(guide[s].fact.length).toBeGreaterThan(20);
    }
  });

  it('hides its amber on dry, open ground, clear of the paddocks', () => {
    expect(spots.amber).toHaveLength(8);
    for (const a of spots.amber) {
      const y = world.terrain.heightAt(a.x, a.z);
      expect(y).toBeGreaterThan(1);
      expect(world.solid(a.x, a.z, 0.4, y + 0.3, y + 1.6), `${a.x}, ${a.z}`).toBeFalsy();
      for (const p of park.paddocks) expect(Math.hypot(a.x - p.x, a.z - p.z)).toBeGreaterThan(p.radius + 4);
    }
  });

  it('notes each species seen, and photographed when you face it', () => {
    const { extras, dinos } = make();
    const trike = dinos.dinos.find((d) => d.species === 'trike')!;
    expect(extras.see(dinos.dinos, { x: trike.x + 500, z: trike.z })).toEqual([]);
    expect(extras.see(dinos.dinos, { x: trike.x + 10, z: trike.z })).toContain('trike');
    expect(extras.see(dinos.dinos, { x: trike.x + 10, z: trike.z })).not.toContain('trike');
    // Facing away, no picture; facing it, one.
    const from = { x: trike.x, z: trike.z + 20 };
    expect(extras.photo(dinos.dinos, from, { x: 0, z: 1 })).toBeNull();
    expect(extras.photo(dinos.dinos, from, { x: 0, z: -1 })).toBe('trike');
    expect(extras.lines().guide.find((l) => l.startsWith('Triceratops'))).toMatch(/📷/);
  });

  it('collects amber once each, feeds three brachiosaurs and brings the visitor home', () => {
    const { extras } = make();
    expect(extras.pickUp(spots.amber[0])).toBe(0);
    expect(extras.pickUp(spots.amber[0])).toBeNull();
    for (let i = 0; i < extraRules.feed; i++) extras.fedOne();
    expect(extras.offer(spots.visitor)).toBe('visitor');
    extras.follow();
    expect(extras.offer(spots.visitor)).toBeNull();
    // Walking toward the landing, the visitor keeps up.
    let at = { ...spots.visitor };
    for (let i = 0; i < 4000; i++) {
      const dx = spots.landing.x - at.x,
        dz = spots.landing.z - at.z;
      const l = Math.hypot(dx, dz);
      if (l > 1) at = { x: at.x + (dx / l) * Math.min(l, 0.5), z: at.z + (dz / l) * Math.min(l, 0.5) };
      extras.step(0.1, at);
      if (extras.visitorState === 'safe') break;
    }
    expect(extras.visitorState).toBe('safe');
    const jobs = extras.lines().jobs;
    expect(jobs.filter((j) => j.startsWith('✓'))).toHaveLength(2);
    expect(jobs.some((j) => j.includes('1 / 8'))).toBe(true);
  });

  it('keeps the visitor waiting if you leave them behind, and takes them along if you drive', () => {
    const { extras } = make();
    extras.follow();
    const where = { ...extras.visitor };
    // Fast travel to the landing on foot: they don't come.
    expect(extras.step(0.1, spots.landing)).toBe(false);
    expect(extras.visitor).toEqual(where);
    // Nor do they turn up in a car you take there, far from them (specs/45-mesozoic-mountain.md#the-people).
    expect(extras.step(0.1, spots.landing, true)).toBe(false);
    expect(extras.visitor).toEqual(where);
    expect(extras.withYou(spots.landing)).toBe(false);
    // Back for them, then off by car.
    extras.step(0.1, where);
    expect(extras.withYou(where)).toBe(true);
    expect(extras.step(0.1, { x: where.x + 30, z: where.z }, true)).toBe(false);
    expect(extras.visitor.x).toBe(where.x + 30);
    expect(drive(extras, { ...extras.visitor }, spots.landing)).toBe(true);
    expect(extras.visitorState).toBe('safe');
  });

  it('remembers, and starts fresh from anything unreadable', () => {
    const storage = memory();
    const { extras } = make(storage);
    extras.pickUp(spots.amber[2]);
    extras.fedOne();
    const again = new ParkExtras(spots, storage);
    expect(again.pickUp(spots.amber[2])).toBeNull();
    expect(again.lines().jobs.join()).toContain(`1 / ${extraRules.feed}`);
    storage.data.set(extraRules.key, '{"amber":[99,"x"],"seen":["unicorn"],"fed":-3}');
    const broken = new ParkExtras(spots, storage);
    expect(broken.lines().jobs.join()).toContain('0 / 8');
    expect(broken.lines().guide.every((l) => l.startsWith('???'))).toBe(true);
  });
});

describe('picking up the stranded pair', () => {
  const beside = (d: number) => ({ x: spots.visitor.x + d, z: spots.visitor.z });

  it('climb in when you stop a vehicle beside them', () => {
    const { extras } = make();
    // Rolling past, or stopped too far off, they wait.
    expect(extras.board(beside(4), 6)).toBe(false);
    expect(extras.board(beside(extraRules.board + 2), 0)).toBe(false);
    expect(extras.visitorState).toBe('stranded');
    // Stopped beside them (in either direction), they're in.
    expect(extras.board(beside(extraRules.board - 1), -0.5)).toBe(true);
    expect(extras.visitorState).toBe('following');
    expect(extras.board(beside(1), 0)).toBe(false);
  });

  it('are the objective on the tour once you’re near them or have seen Triceratops Flats', () => {
    const { extras } = make();
    const far = beside(extraRules.notice + 20);
    const flats = { x: park.huts[3].x, z: park.huts[3].z };
    const valley = { x: park.huts[2].x, z: park.huts[2].z };
    expect(extras.wanted('tour', far, [])).toBeNull();
    expect(extras.wanted('tour', far, [valley])).toBeNull();
    expect(extras.wanted('tour', beside(extraRules.notice - 5), [])).toBe('Pick up Jamie and Officer Brooks');
    expect(extras.wanted('tour', far, [flats])).toBe('Pick up Jamie and Officer Brooks');
    expect('Pick up Jamie and Officer Brooks'.length).toBeLessThanOrEqual(44);
    // Not once the tour's over, or before the story.
    expect(extras.wanted('crossing', beside(5), [flats])).toBeNull();
    expect(extras.wanted('off', beside(5), [flats])).toBeNull();
    // Nor once they're with you.
    extras.follow();
    expect(extras.wanted('tour', beside(5), [flats])).toBeNull();
  });
});

/** Drives from `from` to `to` with the visitor aboard, 5 m a step: true once they're home. */
function drive(extras: ParkExtras, from: { x: number; z: number }, to: { x: number; z: number }, staying = false) {
  const n = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 5);
  let home = false;
  for (let i = 1; i <= n; i++) home = extras.step(0.1, { x: from.x + ((to.x - from.x) * i) / n, z: from.z + ((to.z - from.z) * i) / n }, true, staying) || home;
  return home;
}

describe('the stranded pair in the story', () => {
  it('are put back by Triceratops Flats, and stay with you at the landing', () => {
    const { extras } = make();
    extras.follow();
    expect(drive(extras, { ...extras.visitor }, spots.landing)).toBe(true);
    expect(extras.visitorState).toBe('safe');
    extras.restage();
    expect(extras.visitorState).toBe('stranded');
    expect(extras.visitor).toEqual(spots.visitor);
    extras.follow();
    // At the landing during the story, they stay with you.
    expect(drive(extras, { ...extras.visitor }, spots.landing, true)).toBe(false);
    expect(extras.visitorState).toBe('following');
    extras.unstage();
    expect(extras.visitorState).toBe('safe');
    expect(extras.lines().jobs[1]).toMatch(/^✓/);
  });
});

