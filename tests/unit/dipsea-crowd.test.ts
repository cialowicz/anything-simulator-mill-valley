// The Dipsea's crowd, gates, barricades, and the playground it passes (specs/60-dipsea.md#the-start), on the real map.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseMap, pointInRing, type MapJson } from '../../src/world/map';
import { Forest } from '../../src/world/trees';
import { layOutParks, pieceRadius } from '../../src/world/parks';
import { onStreet } from '../../src/world/stairs';
import { dipseaRunners, DipseaRace, traceDipsea } from '../../src/gameplay/dipsea';
import { crowdRules, dipseaBarricades, dipseaFans, gateTowers, gateWidth, throckmorton } from '../../src/gameplay/dipsea-crowd';
import { fanLook, fanLooks, fanSignModel, gateModel, gateSize, lineModel } from '../../src/world/models/dipsea';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const forest = new Forest(world);
const course = traceDipsea(world, (x, z, r) => {
  const y = world.ground(x, z, 1e4).y;
  return Boolean(world.solid(x, z, r, y + 0.3, y + 1.7)) || forest.clutter(x, z, r);
})!;
const { main, gate, park } = course;
const barricades = dipseaBarricades(course, world.edges);

describe('the crowd', () => {
  it.each(dipseaRunners.map((r) => r.id))('is large, whoever you run as (%s), and leaves the course to the runners', (id) => {
    const race = new DipseaRace(course, id, 1);
    const clear = [...gateTowers(course), ...barricades.map((b) => ({ ...b, radius: 1 }))];
    const fans = dipseaFans(course, race.penBack, clear);
    const of = (part: string) => fans.filter((f) => f.part === part);
    expect(of('start').length).toBeGreaterThanOrEqual(150);
    expect(of('street').length).toBeGreaterThanOrEqual(80);
    expect(of('finish').length).toBeGreaterThanOrEqual(60);
    // Most of those at the start are behind it.
    expect(of('start').filter((f) => main.nearest(f.x, f.z, 0, 120).s < gate).length).toBeGreaterThan(of('start').length * 0.75);
    for (const f of fans) {
      const n = f.part === 'finish' ? main.nearest(f.x, f.z, park) : main.nearest(f.x, f.z, 0, park);
      // Out of the runners' way: off the street, or behind the last of those waiting.
      if (f.part === 'start' && (n.s < race.penBack - 1)) continue;
      expect(n.away, `${f.part} at ${n.s.toFixed(0)} m`).toBeGreaterThan(Math.min(crowdRules.aisle - 0.3, main.use(n.s) + 0.3));
    }
    for (const f of fans) {
      expect(course.blocked(f.x, f.z, 0.35)).toBe(false);
      for (const c of clear) expect(Math.hypot(c.x - f.x, c.z - f.z)).toBeGreaterThan(c.radius);
    }
    // Nobody standing in anybody else.
    const sorted = [...fans].sort((a, b) => a.x - b.x);
    for (let i = 0; i < sorted.length; i++) for (let j = i + 1; j < sorted.length && sorted[j].x - sorted[i].x < 0.6; j++) expect(Math.hypot(sorted[j].x - sorted[i].x, sorted[j].z - sorted[i].z)).toBeGreaterThanOrEqual(0.6);
  });

  it('lines both sides of Throckmorton all the way to the park, thickest near the start, facing the runners', () => {
    const fans = dipseaFans(course, course.start).filter((f) => f.part === 'street');
    const at = fans.map((f) => main.nearest(f.x, f.z, 0, park));
    for (const side of [-1, 1]) expect(at.filter((n) => Math.sign(n.off) === side).length).toBeGreaterThan(40);
    const near = at.filter((n) => n.s < gate + (park - gate) / 3).length,
      far = at.filter((n) => n.s > park - (park - gate) / 3).length;
    expect(far).toBeGreaterThan(15);
    expect(near).toBeGreaterThan(far * 1.3);
    fans.forEach((f, i) => {
      const p = main.at(at[i].s - 5, 0);
      const look = { x: -Math.sin(f.yaw), z: -Math.cos(f.yaw) };
      expect((p.x - f.x) * look.x + (p.z - f.z) * look.z).toBeGreaterThan(0);
    });
  });

  it('thins with the graphics level, still round the line', () => {
    const all = dipseaFans(course, course.start, [], 1).length,
      few = dipseaFans(course, course.start, [], 0.3).length;
    expect(few / all).toBeCloseTo(0.3, 1);
  });

  it('has looks and signs to tell them apart', () => {
    expect(new Set(Array.from({ length: fanLooks }, (_, i) => JSON.stringify(fanLook(i)))).size).toBe(fanLooks);
    const b = fanSignModel(['GO', 'WINNIE'], 0xff0000).bounds();
    expect(b.max[0] - b.min[0]).toBeLessThan(1);
    expect(b.min[1]).toBeGreaterThan(1.6);
  });
});

describe('the gates', () => {
  it('stand over the whole street, big, with room to run under', () => {
    for (const kind of ['start', 'finish'] as const) {
      const wide = gateWidth(course, kind),
        s = kind === 'start' ? gate : course.length;
      expect(wide).toBeGreaterThan(main.half(s) * 2 + 2);
      const { body, lights } = gateModel(kind, wide);
      const { min, max } = body.bounds();
      expect(max[1]).toBeGreaterThan(7.5);
      expect(gateSize.clear).toBeGreaterThan(3.5);
      expect(min[1]).toBeGreaterThanOrEqual(0);
      expect(body.triangleCount).toBeLessThan(40_000);
      expect(lights.vertexCount).toBeGreaterThan(0);
      // Nothing hangs into the way between the towers.
      const { positions } = body;
      for (let i = 0; i < positions.length; i += 3) if (Math.abs(positions[i]) < wide / 2 - 0.8) expect(positions[i + 1]).toBeGreaterThan(gateSize.clear - 0.5);
    }
    for (const t of gateTowers(course)) expect(course.blocked(t.x, t.z, 0.4), `${t.x.toFixed(1)}, ${t.z.toFixed(1)}`).toBe(false);
  });

  it('paint a line on the ground under them', () => {
    const { min, max } = lineModel(8, () => 0.5).bounds();
    expect(max[0] - min[0]).toBeCloseTo(8, 5);
    expect(min[1]).toBe(0.5);
    expect(max[2] - min[2]).toBeCloseTo(1.2, 5);
  });
});

describe('Throckmorton on race day', () => {
  it('is barricaded at every street that joins it, off the runners’ way', () => {
    const streets = course.streets(main.at(park / 2, 0), park * 0.75);
    const closed = throckmorton(course, streets);
    const nodes = new Set(closed.flatMap((e) => [e.a, e.b]));
    const joins = streets.filter((e) => !closed.includes(e) && (nodes.has(e.a) || nodes.has(e.b)));
    expect(new Set(joins.map((e) => e.name))).toEqual(new Set([...new Set(joins.map((e) => e.name))]));
    for (const name of ['Miller Avenue', 'Bernard Street', 'Madrona Street', 'Corte Madera Avenue', 'Olive Street']) expect(joins.some((e) => e.name === name), name).toBe(true);
    for (const e of joins) expect(barricades.some((b) => onStreet(b, e, 0.8)), `${e.name || 'a service road'} at ${JSON.stringify(e.points[0])}`).toBe(true);
    expect(barricades.length).toBeLessThan(60);
    for (const b of barricades) {
      const n = main.nearest(b.x, b.z, 0, park + 60);
      expect(n.away).toBeGreaterThan(main.half(n.s) + 0.8);
      for (const e of closed) expect(onStreet(b, e, 1)).toBe(false);
    }
  });
});

describe('Old Mill Park’s playground', () => {
  it('is beside the course, full of equipment, and off the path', () => {
    const g = layOutParks(world).playgrounds.find((p) => p.name === 'Old Mill Park Playground')!;
    expect(g.pieces.length).toBeGreaterThanOrEqual(5);
    expect(g.pieces.some((p) => p.kind === 'swings')).toBe(true);
    const past = main.nearest(g.ring.reduce((s, p) => s + p.x, 0) / g.ring.length, g.ring.reduce((s, p) => s + p.z, 0) / g.ring.length);
    expect(past.s).toBeGreaterThan(park);
    expect(past.s).toBeLessThan(park + 200);
    expect(past.away).toBeLessThan(15);
    for (let s = past.s - 30; s < past.s + 30; s++) for (const o of [-1.15, 0, 1.15]) {
      const p = main.at(s, o);
      expect(pointInRing(g.ring, p.x, p.z)).toBe(false);
    }
    for (const p of g.pieces) {
      expect(world.buildingNear(p.x, p.z, pieceRadius[p.kind] ?? 1)).toBeFalsy();
      expect(forest.clutter(p.x, p.z, 0.8), p.kind).toBe(false);
    }
  });
});
