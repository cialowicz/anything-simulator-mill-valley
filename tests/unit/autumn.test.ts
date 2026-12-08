// Autumn foliage, leaf piles and wakes (specs/52-autumn.md).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readTerrain } from './map-files';
import { Cover, parseMap, Terrain, type MapJson, type MillValley } from '../../src/world/map';
import { autumnFoliageRules, autumnTreeTint, leafAltitudeFade, leafFall, packAutumnTint } from '../../src/world/autumn-foliage';
import { LeafPiles, leafPileRules } from '../../src/gameplay/leaf-piles';
import { treeParts } from '../../src/world/models/nature';

const rgb = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255] as const;

function syntheticWorld(cover: number, withCreek = false): MillValley {
  const cols = 60,
    rows = 60;
  const heights = new Float32Array(cols * rows).fill(30);
  const covers = new Uint8Array(cols * rows).fill(cover);
  const terrain = new Terrain(0, 0, cols, rows, 5, heights, covers);
  return { terrain, streams: withCreek ? [[{ x: 150, z: 0 }, { x: 150, z: 300 }]] : [] } as unknown as MillValley;
}

describe('autumn foliage (specs/52-autumn.md)', () => {
  it('never turns redwoods, bays or eucalyptus, and oak trunks stay brown', () => {
    const world = syntheticWorld(Cover.developed, true);
    for (const kind of ['redwood', 'bay', 'eucalyptus'] as const) {
      for (let i = 0; i < 100; i++) {
        const tint = autumnTreeTint(world, kind, 10 + i * 2.5, 10 + i * 2);
        expect(tint.turns).toBe(false);
        expect(tint.mix).toBe(0);
        expect(packAutumnTint(tint)).toEqual([0, 0, 0, 0]);
      }
    }
    // Verify oak trunk vertices stay brown (g <= r) while crown vertices are green (g > r * 1.05).
    for (let v = 0; v < 4; v++) {
      const { trunk, crown } = treeParts('oak', v);
      for (let i = 0; i < trunk.colors.length; i += 4) {
        expect(trunk.colors[i + 1]).toBeLessThanOrEqual(trunk.colors[i]);
      }
      for (let i = 0; i < crown.colors.length; i += 4) {
        expect(crown.colors[i + 1]).toBeGreaterThan(crown.colors[i] * 1.05);
      }
    }
  });

  it('turns wild oaks (~1/3), wild bushes (~40%), town trees (~60%) within 5%, and creek trees yellow', () => {
    const wild = syntheticWorld(Cover.wild);
    const town = syntheticWorld(Cover.developed);
    const creek = syntheticWorld(Cover.wild, true);
    const N = 1200;
    let wildOak = 0,
      wildBush = 0,
      townOak = 0,
      townBush = 0,
      creekYellow = 0,
      creekTurned = 0;
    for (let i = 0; i < N; i++) {
      const x = 15 + (i % 40) * 6.5;
      const z = 15 + Math.floor(i / 40) * 8.5;
      if (autumnTreeTint(wild, 'oak', x, z).turns) wildOak++;
      if (autumnTreeTint(wild, 'bush', x, z).turns) wildBush++;
      if (autumnTreeTint(town, 'oak', x, z).turns) townOak++;
      if (autumnTreeTint(town, 'bush', x, z).turns) townBush++;
      // Within 30 m of the creek at x = 150.
      const ct = autumnTreeTint(creek, 'oak', 135 + (i % 30), 10 + Math.floor(i / 30) * 6);
      if (ct.turns) {
        creekTurned++;
        const [r, g, b] = rgb(ct.color);
        if (r > 180 && g > 140 && b < 80) creekYellow++;
      }
    }
    expect(Math.abs(wildOak / N - autumnFoliageRules.wildOakShare)).toBeLessThan(0.05);
    expect(Math.abs(wildBush / N - autumnFoliageRules.wildBushShare)).toBeLessThan(0.05);
    expect(Math.abs(townOak / N - autumnFoliageRules.townShare)).toBeLessThan(0.05);
    expect(Math.abs(townBush / N - autumnFoliageRules.townShare)).toBeLessThan(0.05);
    expect(creekTurned).toBeGreaterThan(200);
    expect(creekYellow).toBe(creekTurned);
  });

  it('is deterministic for every tree position (matching across near, far and FarView)', () => {
    const world = syntheticWorld(Cover.developed, true);
    const a = autumnTreeTint(world, 'oak', 142.34, 88.12);
    const b = autumnTreeTint(world, 'oak', 142.34, 88.12);
    expect(a).toEqual(b);
    expect(packAutumnTint(a)).toEqual(packAutumnTint(b));
  });
});

describe('leaf piles and wakes (specs/52-autumn.md)', () => {
  it('places piles in Mill Valley parks, yards and Depot Plaza, bursts on contact/wake/rotor/shot and reforms', () => {
    const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
    const bin = readTerrain();
    const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
    const piles = new LeafPiles(world);
    expect(piles.piles.length).toBeGreaterThan(20);
    // At least one pile near Depot Plaza.
    const dp = leafPileRules.depotPlaza;
    expect(piles.piles.some((p) => Math.hypot(p.x - dp.x, p.z - dp.z) < 12)).toBe(true);

    const p0 = piles.piles[0];
    // Walking through bursts it.
    piles.step(10, [{ x: p0.x, y: p0.y, z: p0.z, vx: 2, vz: 0, radius: 0.4, speed: 2, local: true }]);
    expect(piles.intact(p0, 10)).toBe(false);
    expect(piles.takeBursts()).toHaveLength(1);
    // Reforms after 5 game minutes (5 real seconds).
    expect(piles.intact(p0, 10 + leafPileRules.reformSeconds - 0.1)).toBe(false);
    expect(piles.intact(p0, 10 + leafPileRules.reformSeconds + 0.1)).toBe(true);

    // Fast car wake (> 18 m/s within 4 m) bursts a pile without touching it directly.
    const p1 = piles.piles[1];
    piles.step(20, [{ x: p1.x + p1.radius + 3, y: p1.y, z: p1.z, vx: 0, vz: 22, radius: 0.9, speed: 22, local: true }]);
    expect(piles.intact(p1, 20)).toBe(false);

    // Low aircraft / helicopter (< 25 m AGL) bursts piles under downwash.
    const p2 = piles.piles[2];
    piles.step(25, [{ x: p2.x + 10, y: p2.y + 15, z: p2.z, vx: 10, vz: 0, radius: 2, speed: 10, agl: 15, air: true, local: true }]);
    expect(piles.intact(p2, 25)).toBe(false);

    // Shots / explosions burst piles in radius.
    const p3 = piles.piles[3];
    expect(piles.hit(p3.x + 1, p3.z, 2, 30)).toBeGreaterThanOrEqual(1);
    expect(piles.intact(p3, 30)).toBe(false);
  });
});

describe('falling leaves near the ground', () => {
  it('keeps leaves within about 50 ft of the ground and hides them from high above', () => {
    expect(leafFall.leafBand).toBeLessThanOrEqual(15.3);
    expect(leafAltitudeFade(1.7)).toBe(1);
    expect(leafAltitudeFade(15)).toBe(1);
    expect(leafAltitudeFade(30)).toBeGreaterThan(0);
    expect(leafAltitudeFade(30)).toBeLessThan(1);
    expect(leafAltitudeFade(60)).toBe(0);
    expect(leafAltitudeFade(300)).toBe(0);
  });
});
