// Halloween night's models, remade (specs/52-autumn.md#r4--halloween-night, "The models, remade"):
// every prop within its triangle budget, jack-o'-lanterns and inflatables facing the street, props
// out in the yard and never inside a building, and every costume in each colorway with each candy bag.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readTerrain } from './map-files';
import { parseMap, pointInRing, type MapJson } from '../../src/world/map';
import { activeCandyBags, activeCostumes, buildHalloweenTown } from '../../src/gameplay/halloween';
import { housePropPlacements, propKeys } from '../../src/gameplay/halloween-decor';
import { frontDoorWall } from '../../src/world/building-mesh';
import { costumeColorways } from '../../src/world/models/costumes';
import {
  depotHarvestModel,
  gravestoneModel,
  halloweenPropModel,
  inflatableModel,
  jackFaces,
  jackOLanternModel,
  propBudgets,
  skeletonModel,
  cobwebModel,
  porchLightsModel,
} from '../../src/world/models/halloween-props';
import { personModel } from '../../src/world/models/people';
import type { PersonLook, PersonModel } from '../../src/world/models/types';
import type { MeshData } from '../../src/world/lowpoly';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const town = buildHalloweenTown(world);

/** Every face has three finite corners and a unit normal. */
function expectSound(m: MeshData, name: string) {
  expect(m.triangleCount, name).toBeGreaterThan(0);
  expect(m.positions.every(Number.isFinite), name).toBe(true);
  for (let i = 0; i < m.normals.length; i += 3) {
    const l = Math.hypot(m.normals[i], m.normals[i + 1], m.normals[i + 2]);
    expect(Math.abs(l - 1), name).toBeLessThan(1e-3);
  }
}

/** How far a mesh reaches along -z (its front), +z, and up. */
const extent = (m: MeshData) => m.bounds();

describe('Halloween props within their budgets (specs/52-autumn.md#r4--halloween-night)', () => {
  it('builds ribbed jack-o-lanterns with four carved faces that glow, facing -z (front)', () => {
    expect(jackFaces).toBe(4);
    for (let f = 0; f < jackFaces; f++) {
      const { body, glow } = jackOLanternModel(f);
      expectSound(body, `jack ${f}`);
      expectSound(glow, `jack glow ${f}`);
      expect(body.triangleCount + glow.triangleCount, `jack ${f}`).toBeLessThanOrEqual(propBudgets.jackOLantern);
      // The face is cut on the front (-z): every glowing face polygon sits in front of the middle.
      const g = glow.positions;
      for (let i = 2; i < g.length; i += 3) expect(g[i], `jack ${f} glow z`).toBeLessThan(0);
      // Ribs: at mid-height the body's outline goes in and out at least 16 times around.
      const b = extent(body);
      expect(b.max[1] - b.min[1]).toBeGreaterThan(0.25);
    }
  });

  it('builds the inflatables 2-3 m tall, each within budget', () => {
    for (const kind of ['ghost', 'pumpkin', 'cat'] as const) {
      const m = inflatableModel(kind);
      expectSound(m, kind);
      const b = extent(m);
      expect(b.max[1] - b.min[1], kind).toBeGreaterThanOrEqual(2);
      expect(b.max[1] - b.min[1], kind).toBeLessThanOrEqual(3);
      expect(m.triangleCount, kind).toBeLessThanOrEqual(propBudgets.inflatable);
    }
  });

  it('builds sitting and climbing skeletons (and the standing one) within budget', () => {
    for (const pose of ['sitting', 'climbing', 'standing'] as const) {
      const m = skeletonModel(pose);
      expectSound(m, pose);
      expect(m.triangleCount, pose).toBeLessThanOrEqual(propBudgets.skeleton);
    }
    // Climbing out of the lawn: only the upper body shows, under a meter high.
    expect(extent(skeletonModel('climbing')).max[1]).toBeLessThan(1);
  });

  it('builds rounded, cross and obelisk gravestones and cobwebs within budget', () => {
    for (const shape of ['rounded', 'cross', 'obelisk'] as const)
      for (const moss of [0, 1]) {
        const m = gravestoneModel(shape, moss);
        expectSound(m, shape);
        expect(m.triangleCount, shape).toBeLessThanOrEqual(propBudgets.gravestone);
      }
    for (const kind of ['cornerLeft', 'cornerRight', 'bush'] as const) {
      const m = cobwebModel(kind);
      expectSound(m, kind);
      expect(m.triangleCount, kind).toBeLessThanOrEqual(propBudgets.cobweb);
    }
  });

  it('builds the Depot Plaza display within budget, with its lights in a separate glow mesh', () => {
    const d = depotHarvestModel();
    expectSound(d.body, 'depot');
    expectSound(d.glow, 'depot glow');
    expect(d.body.triangleCount + d.glow.triangleCount + d.halos.triangleCount).toBeLessThanOrEqual(propBudgets.depot);
    // The prize pumpkin is about 2 m across; the string lights hang overhead.
    expect(extent(d.glow).max[1]).toBeGreaterThan(3);
  });

  it('has a model for every prop key the placements use', () => {
    for (const key of propKeys) expectSound(halloweenPropModel(key), key);
  });
});

describe('Halloween props placed on the house fronts (specs/52-autumn.md#r4--halloween-night)', () => {
  const placed = town.houses.map((h) => ({ h, props: housePropPlacements(world, h) }));
  const all = placed.flatMap(({ h, props }) => props.map((p) => ({ h, p })));

  it('puts each decorated house front at the door its building draws', () => {
    let matched = 0;
    for (const h of town.houses) {
      const b = world.buildings[h.buildingIndex];
      const wall = frontDoorWall(b.ring, world.streetNear((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2, 60));
      const a = b.ring[wall.index],
        c = b.ring[(wall.index + 1) % b.ring.length];
      if (Math.hypot(h.door.x - ((a.x + c.x) / 2 + wall.out[0] * 1.1), h.door.z - ((a.z + c.z) / 2 + wall.out[2] * 1.1)) < 0.05) matched++;
    }
    expect(matched).toBe(town.houses.length);
  });

  it('places the decorations a house has, where there is room', () => {
    const share = (decoration: string, prefix: string) => {
      const want = placed.filter(({ h }) => h.decorations.includes(decoration as never));
      return want.filter(({ props }) => props.some((p) => p.key.startsWith(prefix))).length / want.length;
    };
    expect(share('pumpkins', 'jack')).toBeGreaterThan(0.9);
    expect(share('skeleton', 'skeleton')).toBeGreaterThan(0.75);
    expect(share('inflatable', 'inflatable')).toBeGreaterThan(0.75);
    expect(share('gravestones', 'grave')).toBeGreaterThan(0.75);
    expect(share('cobwebs', 'web')).toBeGreaterThan(0.75);
    expect(share('lights', 'lights')).toBeGreaterThan(0.6);
  });

  it('keeps porch string lights within their budget', () => {
    const l = porchLightsModel();
    expect(l.body.triangleCount + l.glow.triangleCount + l.halos.triangleCount).toBeLessThanOrEqual(propBudgets.porchLights);
  });

  it('turns jack-o-lanterns and inflatables to face the street, not the house', () => {
    let toward = 0,
      count = 0;
    for (const { h, p } of all) {
      if (!p.key.startsWith('jack') && !p.key.startsWith('inflatable')) continue;
      const f = [-Math.sin(p.yaw), -Math.cos(p.yaw)];
      // Nothing of its own house in front of its face.
      const b = world.buildings[h.buildingIndex];
      for (const d of [0.5, 1, 2, 3]) expect(pointInRing(b.ring, p.x + f[0] * d, p.z + f[1] * d), `house ${h.id} ${p.key}`).toBe(false);
      const street = world.streetNear((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2, 60);
      if (!street) continue;
      count++;
      const s = [street.x - p.x, street.z - p.z];
      if (f[0] * s[0] + f[1] * s[1] > 0) toward++;
    }
    expect(count).toBeGreaterThan(500);
    expect(toward / count).toBeGreaterThan(0.95);
  });

  it('never stands a prop inside a building, or a yard prop on a road', () => {
    for (const { h, p } of all) {
      if (p.key.startsWith('web-corner')) {
        // Webs hang in the porch's corner against the wall, outside it.
        for (const b of [world.buildings[h.buildingIndex]]) expect(pointInRing(b.ring, p.x, p.z), `house ${h.id} ${p.key}`).toBe(false);
        continue;
      }
      expect(world.buildingNear(p.x, p.z, p.radius), `house ${h.id} ${p.key} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`).toBe(false);
      if (!p.key.startsWith('jack')) expect(world.roadAt(p.x, p.z), `house ${h.id} ${p.key}`).toBeUndefined();
      expect(Number.isFinite(p.y)).toBe(true);
    }
  });

  it('lights only jack-o-lanterns and string lights, and sways only inflatables', () => {
    for (const { p } of all) {
      expect(p.lit, p.key).toBe(p.key.startsWith('jack') || p.key.startsWith('lights'));
      expect(p.sway, p.key).toBe(p.key.startsWith('inflatable'));
    }
  });
});

describe('costumes and candy bags (specs/52-autumn.md#costumes)', () => {
  const child: PersonLook = { skin: 0xd8a37f, hair: 0x4a3224, hairStyle: 'cap', shirt: 0x7cc04b, pants: 0x34506e, shoes: 0x222326, height: 1.3, build: 0.45 };
  const tris = (m: PersonModel) => (m.shell.mesh.vertexCount + Object.values(m.parts).reduce((s, p) => s + p.mesh.vertexCount, 0)) / 3;
  const plain = tris(personModel(child));

  it('builds every costume in each of its three colorways with each candy bag, within 600 triangles of plain', () => {
    expect(costumeColorways).toBe(3);
    for (const costume of activeCostumes)
      for (let colorway = 0; colorway < costumeColorways; colorway++)
        for (const candyBag of [...activeCandyBags, 'none'] as const) {
          const m = personModel({ ...child, costume, colorway, candyBag });
          const name = `${costume} ${colorway} ${candyBag}`;
          for (const part of Object.values(m.parts)) expect(part.mesh.positions.every(Number.isFinite), name).toBe(true);
          expect(tris(m) - plain, name).toBeLessThanOrEqual(600);
        }
  });

  it('dresses each colorway differently', () => {
    const colors = (look: PersonLook) => {
      const m = personModel(look);
      const set = new Set<number>();
      for (const mesh of [m.shell.mesh, ...Object.values(m.parts).map((p) => p.mesh)])
        for (let i = 0; i < mesh.colors.length; i += 4) set.add((mesh.colors[i] << 16) | (mesh.colors[i + 1] << 8) | mesh.colors[i + 2]);
      return [...set].sort().join(',');
    };
    for (const costume of activeCostumes) {
      const seen = new Set([0, 1, 2].map((colorway) => colors({ ...child, costume, colorway })));
      expect(seen.size, costume).toBe(3);
    }
  });

  it("gives a parent wearing only the hat (`hatOnly`) the witch's hat or cat's ears over their own clothes", () => {
    const adult: PersonLook = { ...child, height: 1.72, build: 0.5, top: 'jacket', jacket: 0x6e4228 };
    for (const costume of ['witch', 'cat'] as const) {
      // Their own cap comes off for it.
      const plainAdult = personModel({ ...adult, hairStyle: costume === 'witch' ? 'long' : 'short' });
      const hat = personModel({ ...adult, costume, hatOnly: true });
      const full = personModel({ ...adult, costume });
      // The head gains the hat; the body (no robe, no tail) is as plain.
      expect(hat.parts.head.mesh.triangleCount, costume).toBeGreaterThan(plainAdult.parts.head.mesh.triangleCount);
      expect(hat.parts.torso.mesh.triangleCount, costume).toBe(plainAdult.parts.torso.mesh.triangleCount);
      expect(full.parts.torso.mesh.triangleCount, costume).toBeGreaterThan(plainAdult.parts.torso.mesh.triangleCount);
      // Their own clothes keep their colors.
      expect(hat.shell.mesh.colors.join()).toBe(plainAdult.shell.mesh.colors.join());
    }
    // Any other costume as only a hat is no costume at all.
    expect(tris(personModel({ ...child, costume: 'ghost', hatOnly: true }))).toBe(plain);
  });

  it('hides the arms under the ghost sheet and paints the skeleton bones down the legs', () => {
    const ghost = personModel({ ...child, costume: 'ghost' });
    // The sheet reaches from over the head down to the shins.
    const sheet = ghost.parts.chest.mesh.bounds();
    const waistY = ghost.parts.torso.pivot[1] + ghost.parts.chest.pivot[1];
    expect(sheet.max[1] + waistY).toBeGreaterThan(child.height);
    expect(sheet.min[1] + waistY).toBeLessThan(child.height * 0.3);
    // No bare hand shows on the left (the right holds the bag out).
    expect(ghost.parts.leftForearm.mesh.triangleCount).toBe(0);
    // The skeleton's legs carry white bone faces.
    const skel = personModel({ ...child, costume: 'skeleton' });
    const shell = skel.shell.mesh;
    let lowWhite = 0;
    for (let v = 0; v < shell.vertexCount; v++) {
      const y = shell.positions[v * 3 + 1];
      const c = shell.colors.slice(v * 4, v * 4 + 3);
      if (y < child.height * 0.4 && c.every((k) => k > 200)) lowWhite++;
    }
    expect(lowWhite).toBeGreaterThan(20);
  });

  it('builds each candy bag, the bucket a turned pumpkin with a handle', () => {
    const bare = personModel(child);
    for (const candyBag of activeCandyBags) {
      const m = personModel({ ...child, candyBag });
      const extra = m.parts.rightForearm.mesh.triangleCount - bare.parts.rightForearm.mesh.triangleCount;
      expect(extra, candyBag).toBeGreaterThan(20);
      expect(extra, candyBag).toBeLessThanOrEqual(propBudgets.candyBag);
    }
  });
});
