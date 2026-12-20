import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { MeshData, decalLayer } from '../../src/world/lowpoly';
import { apronLift, Kind, parseMap, type Building, type Edge, type MapJson } from '../../src/world/map';
import { addBuilding, addDetailedBuilding, lightPool, roofRectangles, streetlightPool } from '../../src/world/building-mesh';
import { LitWindows } from '../../src/world/lit-windows';
import { addJunction, addRoad, apronMesh, edgePieces, lift, surfaceLayers } from '../../src/world/road-mesh';
import { CHUNK_CELLS, terrainChunk } from '../../src/world/terrain-mesh';
import { triangulate, signedArea } from '../../src/world/triangulate';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));

function normalsY(mesh: MeshData) {
  const out: number[] = [];
  for (let i = 1; i < mesh.normals.length; i += 9) out.push(mesh.normals[i]);
  return out;
}

describe('triangulation', () => {
  it('covers concave polygons with triangles of the same winding', () => {
    const L = [
      { x: 0, z: 0 },
      { x: 2, z: 0 },
      { x: 2, z: 1 },
      { x: 1, z: 1 },
      { x: 1, z: 2 },
      { x: 0, z: 2 },
    ];
    for (const ring of [L, L.slice().reverse()]) {
      const tris = triangulate(ring);
      expect(tris).toHaveLength(4);
      const total = tris.reduce((s, [a, b, c]) => s + signedArea([ring[a], ring[b], ring[c]]), 0);
      expect(total).toBeCloseTo(signedArea(ring));
      for (const [a, b, c] of tris) expect(Math.sign(signedArea([ring[a], ring[b], ring[c]]))).toBe(Math.sign(signedArea(ring)));
    }
  });
});

describe('buildings', () => {
  const box = (ring: { x: number; z: number }[], type = 'house'): Building => ({
    ring,
    type,
    height: 6,
    base: 0,
    top: 6,
    minX: 0,
    maxX: 10,
    minZ: 0,
    maxZ: 8,
  });
  const rect = [
    { x: 0, z: 0 },
    { x: 10, z: 0 },
    { x: 10, z: 8 },
    { x: 0, z: 8 },
  ];

  it.each([
    ['clockwise', rect],
    ['counter-clockwise', rect.slice().reverse()],
  ])('faces walls outward and roofs upward for %s footprints', (_, ring) => {
    for (const type of ['house', 'commercial']) {
      const mesh = new MeshData();
      addBuilding(mesh, box(ring, type), 3);
      const p = mesh.positions,
        n = mesh.normals;
      for (let i = 0; i < p.length; i += 9) {
        const cx = (p[i] + p[i + 3] + p[i + 6]) / 3,
          cy = (p[i + 1] + p[i + 4] + p[i + 7]) / 3,
          cz = (p[i + 2] + p[i + 5] + p[i + 8]) / 3;
        if (cy > 6.001 || Math.abs(n[i + 1]) > 0.5) expect(n[i + 1]).toBeGreaterThan(0);
        else expect((cx - 5) * n[i] + (cz - 4) * n[i + 2]).toBeGreaterThan(0);
      }
      expect(mesh.triangleCount).toBeGreaterThan(12);
    }
  });

  it('keeps real Mill Valley buildings within a sensible triangle budget', () => {
    const mesh = new MeshData();
    world.buildings.slice(0, 2000).forEach((b, i) => addBuilding(mesh, b, i));
    expect(mesh.triangleCount / 2000).toBeLessThan(45);
  });
});

describe('detailed buildings', () => {
  const building = (ring: { x: number; z: number }[], type = 'house', height = 6): Building => ({
    ring,
    type,
    height,
    base: 0,
    top: height,
    minX: Math.min(...ring.map((p) => p.x)),
    maxX: Math.max(...ring.map((p) => p.x)),
    minZ: Math.min(...ring.map((p) => p.z)),
    maxZ: Math.max(...ring.map((p) => p.z)),
  });
  const rect = [
    { x: 0, z: 0 },
    { x: 10, z: 0 },
    { x: 10, z: 8 },
    { x: 0, z: 8 },
  ];
  const L = [
    { x: 0, z: 0 },
    { x: 12, z: 0 },
    { x: 12, z: 5 },
    { x: 5, z: 5 },
    { x: 5, z: 12 },
    { x: 0, z: 12 },
  ];
  const turn = (ring: { x: number; z: number }[], a: number) =>
    ring.map((p) => ({ x: p.x * Math.cos(a) - p.z * Math.sin(a) + 40, z: p.x * Math.sin(a) + p.z * Math.cos(a) - 7 }));
  const area = (r: { length: number; width: number }) => r.length * r.width;

  it('covers right-angled footprints with overlapping roof rectangles', () => {
    expect(roofRectangles(rect)).toHaveLength(1);
    expect(area(roofRectangles(rect)[0])).toBeCloseTo(80, 1);
    for (const ring of [L, L.slice().reverse(), turn(L, 0.5)]) {
      const rects = roofRectangles(ring);
      expect(rects).toHaveLength(2);
      // The two bars of the L, each the full length of its arm.
      expect(rects.map((r) => Math.round(area(r))).sort((a, b) => a - b)).toEqual([60, 60]);
    }
    // A footprint that isn't made of right angles gets none.
    const pentagon = [0, 1, 2, 3, 4].map((k) => ({ x: Math.cos((k * 2 * Math.PI) / 5) * 6, z: Math.sin((k * 2 * Math.PI) / 5) * 6 }));
    expect(roofRectangles(pentagon)).toHaveLength(0);
  });

  it('gives a house outward walls, a pitched roof and a door facing the street', () => {
    for (const ring of [rect, rect.slice().reverse()]) {
      const mesh = new MeshData();
      // The street is to the north (−z).
      const info = addDetailedBuilding(mesh, building(ring), 4, { front: { x: 5, z: -15 } });
      expect(info.door).toBeDefined();
      expect(info.door!.out[0]).toBeCloseTo(0, 5);
      expect(info.door!.out[2]).toBeCloseTo(-1, 5);
      const p = mesh.positions,
        n = mesh.normals;
      let highest = 0;
      const jambTriangles = [0, 0];
      for (let i = 0; i < p.length; i += 9) {
        const cx = (p[i] + p[i + 3] + p[i + 6]) / 3,
          cy = (p[i + 1] + p[i + 4] + p[i + 7]) / 3,
          cz = (p[i + 2] + p[i + 5] + p[i + 8]) / 3;
        highest = Math.max(highest, p[i + 1], p[i + 4], p[i + 7]);
        // The two inner jambs face into the opening. All other vertical
        // faces below the roof must point away from the house center.
        const jamb = [4.5, 5.5].findIndex(x => p[i] === x && p[i + 3] === x && p[i + 6] === x);
        if (jamb >= 0 && cz < -0.05 && cz > -0.15 && cy < 2.3) {
          expect(n[i]).toBeCloseTo(jamb === 0 ? 1 : -1);
          jambTriangles[jamb]++;
        } else if (Math.abs(n[i + 1]) < 0.5 && cy < 5.99) {
          expect((cx - 5) * n[i] + (cz - 4) * n[i + 2]).toBeGreaterThan(0);
        }
        // Soffits, the porch roof and the door lintel face down, high up.
        if (n[i + 1] < -0.5) expect(cy).toBeGreaterThan(2);
      }
      expect(jambTriangles).toEqual([2, 2]);
      expect(highest).toBeGreaterThan(7);
    }
  });

  it('roofs an L-shaped house with two crossing gables', () => {
    const info = addDetailedBuilding(new MeshData(), building(L), 1, {});
    expect(info.roofs).toBe(2);
  });

  it('gives a shop a parapet and an awning on the street side', () => {
    const mesh = new MeshData();
    const info = addDetailedBuilding(mesh, building(rect, 'commercial', 7), 2, { front: { x: -12, z: 4 } });
    expect(info.parapet).toBe(true);
    expect(info.awning).toBe(true);
    expect(info.door!.out[0]).toBeCloseTo(-1, 5);
    const { max } = mesh.bounds();
    expect(max[1]).toBeGreaterThan(7.5);
  });

  it('layers everything on a wall by how far it stands out, so it never flickers', () => {
    // The rectangle's walls lie on x = 0, x = 10, z = 0 and z = 8.
    const mesh = new MeshData();
    addDetailedBuilding(mesh, building(rect), 4, { front: { x: 5, z: -15 } });
    const p = mesh.positions,
      n = mesh.normals,
      c = mesh.colors;
    const seen = new Set<number>();
    let glass = 0;
    for (let i = 0; i < p.length; i += 9) {
      const v = i / 3;
      const layer = 255 - c[v * 4 + 3];
      // A face keeps one layer at all three corners.
      expect(255 - c[(v + 1) * 4 + 3]).toBe(layer);
      expect(255 - c[(v + 2) * 4 + 3]).toBe(layer);
      const nx = n[i],
        ny = n[i + 1],
        nz = n[i + 2];
      if (Math.abs(ny) > 0.1) continue;
      const x = (p[i] + p[i + 3] + p[i + 6]) / 3,
        z = (p[i + 2] + p[i + 5] + p[i + 8]) / 3;
      const out = nx < -0.9 ? -x : nx > 0.9 ? x - 10 : nz < -0.9 ? -z : nz > 0.9 ? z - 8 : NaN;
      if (!(out > -0.001 && out < 0.08)) continue;
      expect(layer).toBe(decalLayer(out));
      seen.add(layer);
      const isGlass = (k: number) => c[k * 4] === 0x35 && c[k * 4 + 1] === 0x50 && c[k * 4 + 2] === 0x5d;
      if (isGlass(v) || isGlass(v + 1) || isGlass(v + 2)) {
        glass++;
        expect(layer).toBe(9);
      }
    }
    expect(glass).toBeGreaterThan(0);
    // Walls, foundation, trim, glass and muntins all show up.
    for (const layer of [0, 4, 5, 9, 12]) expect(seen.has(layer)).toBe(true);
  });

  it('layers a far building\'s windows above its walls', () => {
    const mesh = new MeshData();
    addBuilding(mesh, building(rect, 'commercial', 9), 3);
    const layers = new Set(mesh.colors.filter((_, i) => i % 4 === 3).map((a) => 255 - a));
    expect([...layers].sort((a, b) => a - b)).toEqual([0, 8]);
  });

  describe('roofs measured by LiDAR', () => {
    const measured = (roof: 'flat' | 'gable' | 'hip', ridge?: number, type = 'house'): Building => ({ ...building(rect, type), roof, ridge, rise: roof === 'flat' ? undefined : 2.5 });
    /** The highest point of the mesh, and the vertices along the ridge (at 6 + 2.5 m; a chimney may stand higher). */
    const peak = (mesh: MeshData) => {
      const p = mesh.positions;
      let top = -Infinity;
      for (let i = 1; i < p.length; i += 3) top = Math.max(top, p[i]);
      const out: { x: number; z: number }[] = [];
      for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i + 1] - 8.5) < 0.01) out.push({ x: p[i], z: p[i + 2] });
      return { top, out };
    };

    it('keeps a flat-roofed house flat, with a low parapet', () => {
      const mesh = new MeshData();
      const info = addDetailedBuilding(mesh, measured('flat'), 3, {});
      expect(info.roofs).toBe(0);
      expect(peak(mesh).top).toBeLessThan(6.4);
    });

    it('runs the ridge the way the scan saw it, and rises as measured', () => {
      // Default: along the long side (x). Measured across it: along z.
      for (const [ridge, along] of [
        [undefined, 'x'],
        [Math.PI / 2, 'z'],
        [0.05, 'x'],
      ] as const) {
        const mesh = new MeshData();
        addDetailedBuilding(mesh, { ...measured('gable', ridge), roof: ridge === undefined ? undefined : 'gable' }, 6, {});
        const { out } = peak(mesh);
        expect(out.length).toBeGreaterThan(1);
        const xs = out.map((p) => p.x),
          zs = out.map((p) => p.z);
        const spread = (v: number[]) => Math.max(...v) - Math.min(...v);
        if (along === 'x') expect(spread(xs)).toBeGreaterThan(spread(zs));
        else expect(spread(zs)).toBeGreaterThan(spread(xs));
      }
    });

    it('gives a hip roof sloping ends, and a shop with a pitched roof no parapet', () => {
      const hip = new MeshData();
      addDetailedBuilding(hip, measured('hip', 0), 6, {});
      const { out } = peak(hip);
      // The ridge stops short of the ends: 10 − 8 = 2 m long.
      expect(Math.max(...out.map((p) => p.x)) - Math.min(...out.map((p) => p.x))).toBeLessThan(2.1);
      const shop = new MeshData();
      const info = addDetailedBuilding(shop, measured('gable', 0, 'commercial'), 2, {});
      expect(info.parapet).toBe(false);
      expect(info.roofs).toBe(1);
    });
  });

  it('keeps detailed Mill Valley buildings within budget and the same each time', () => {
    const build = () => {
      const mesh = new MeshData();
      world.buildings.slice(0, 2000).forEach((b, i) => addDetailedBuilding(mesh, b, i, {}));
      return mesh;
    };
    const a = build();
    expect(a.triangleCount / 2000).toBeLessThan(320);
    expect(a.triangleCount / 2000).toBeGreaterThan(60);
    expect(Array.from(build().positions)).toEqual(Array.from(a.positions));
    // Two builds of 2000 buildings: give it room beside the rest of the suite.
  }, 120_000);
});

describe('roads and terrain', () => {
  it('shades both parking ramps in panels covering exactly the flat apron', () => {
    for (const af of world.airfields) {
      const mesh = apronMesh(af);
      const red = mesh.colors.filter((_, i) => i % 4 === 0);
      expect(new Set(red).size).toBeGreaterThan(5);
      expect(Math.max(...red) - Math.min(...red)).toBeLessThan(20);
      expect(normalsY(mesh).every(y => y > 0.999)).toBe(true);
      const v = mesh.positions;
      let area = 0;
      for (let i = 0; i < v.length; i += 9) {
        area += signedArea([0, 3, 6].map(k => ({ x: v[i + k], z: v[i + k + 2] })));
      }
      const extra = (Math.abs(area) - Math.abs(signedArea(af.apron))) / 2;
      if (af === world.airfield) {
        // About 180 × 9 m of connector plus the tapered truck bay.
        expect(extra).toBeGreaterThan(1850);
        expect(extra).toBeLessThan(2020);
      } else expect(extra).toBeCloseTo(0, 3);
      expect(v.every((value, i) => i % 3 !== 1 || value === af.apronElevation + apronLift)).toBe(true);
    }
  });

  it('varies taxiway wear along the center as well as across the width', () => {
    const taxiways = world.edges.filter(e => e.name === 'Taxiway');
    expect(taxiways.length).toBeGreaterThanOrEqual(world.airfields.length);
    for (const edge of taxiways) {
      const mesh = new MeshData();
      addRoad(mesh, world, edge);
      const reds = mesh.colors.filter((_, i) => i % 4 === 0 && mesh.colors[i + 3] === 255 - surfaceLayers[1]);
      expect(Math.max(...reds) - Math.min(...reds)).toBeGreaterThan(4);
    }
  });

  it('drapes roads just above the ground with upward faces', () => {
    const edge = world.edges.find((e) => e.name === 'Throckmorton Avenue' && !e.deck)!;
    const mesh = new MeshData();
    addRoad(mesh, world, edge);
    expect(normalsY(mesh).every((y) => y > 0.6)).toBe(true);
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const ground = world.terrain.heightAt(mesh.positions[i], mesh.positions[i + 2]);
      expect(mesh.positions[i + 1] - ground).toBeGreaterThan(lift[edge.kind] - 0.05);
      expect(mesh.positions[i + 1] - ground).toBeLessThan(0.4);
    }
  });

  it('never lets the hillside poke through a road, even on steep slopes', () => {
    // Every road triangle lies within one terrain triangle at the road's height above it, so
    // the surface everywhere inside it (sampled at its centroid and edge midpoints) is
    // exactly the terrain plus the road's lift.
    const hilly = world.edges
      .filter((e) => !e.deck && e.kind <= Kind.Residential)
      .map((e) => {
        const p = e.points[e.points.length >> 1];
        const n = world.terrain.normalAt(p.x, p.z);
        return { e, steep: 1 - n.y };
      })
      .sort((a, b) => b.steep - a.steep)
      .slice(0, 25);
    let checked = 0;
    for (const { e } of hilly) {
      const mesh = new MeshData();
      addRoad(mesh, world, e);
      const p = mesh.positions;
      for (let t = 0; t < p.length; t += 9) {
        const v = [0, 1, 2].map((k) => [p[t + k * 3], p[t + k * 3 + 1], p[t + k * 3 + 2]]);
        const samples = [
          [(v[0][0] + v[1][0] + v[2][0]) / 3, (v[0][1] + v[1][1] + v[2][1]) / 3, (v[0][2] + v[1][2] + v[2][2]) / 3],
          ...[0, 1, 2].map((k) => {
            const a = v[k],
              b = v[(k + 1) % 3];
            return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
          }),
        ];
        for (const [x, y, z] of samples) {
          expect(y - world.terrain.heightAt(x, z)).toBeGreaterThan(lift[e.kind] - 0.012);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it("stands a dry-land bridge's piers on the ground, not down to the sea's level through the hill", () => {
    // The longest bridge that stands over dry land all along, well clear of it.
    const dry = world.edges
      .filter((e) => e.deck && e.points.every((p) => world.terrain.heightAt(p.x, p.z) > 5))
      .filter((e) => e.points.some((p, i) => e.deck![i] - world.terrain.heightAt(p.x, p.z) > 10))
      .sort((a, b) => b.length - a.length)[0];
    expect(dry, 'a high bridge over dry land').toBeTruthy();
    const mesh = new MeshData();
    addRoad(mesh, world, dry);
    let lowest = Infinity;
    for (let i = 0; i < mesh.positions.length; i += 3) lowest = Math.min(lowest, mesh.positions[i + 1] - world.terrain.heightAt(mesh.positions[i], mesh.positions[i + 2]));
    // Its piers reach half a meter into the ground under their middles (a little more at a
    // corner on a slope), not tens of meters down to the sea's level.
    expect(lowest, dry.name).toBeGreaterThan(-3);
    expect(lowest, dry.name).toBeLessThan(0);
  });

  it('paints white dashes between lanes going the same way, on the ground and on bridges', () => {
    const white = (mesh: MeshData) => {
      let n = 0;
      for (let v = 0; v < mesh.vertexCount; v++) {
        const [r, g, b] = mesh.colors.slice(v * 4, v * 4 + 4);
        if (r > 200 && g > 200 && b > 190) n++;
      }
      return n;
    };
    for (const deck of [false, true]) {
      const edge = world.edges.find((e) => !e.unpaved && !!e.deck === deck && e.length > 60 && (e.lanes[0] > 1 || e.lanes[1] > 1))!;
      expect(edge, `a multi-lane ${deck ? 'bridge' : 'road'}`).toBeTruthy();
      const mesh = new MeshData();
      addRoad(mesh, world, edge);
      // 3 m on, 9 m off: about a dash every 12 m along each line between lanes.
      expect(white(mesh), edge.name).toBeGreaterThan((edge.length / 12) * 4 * 0.6);
      for (let i = 0; i < mesh.positions.length; i++) expect(Number.isFinite(mesh.positions[i])).toBe(true);
    }
  });

  it('draws junction patches facing up, on the ground', () => {
    const counts = new Map<number, number>();
    for (const e of world.edges) for (const n of [e.a, e.b]) counts.set(n, (counts.get(n) ?? 0) + 1);
    const node = [...counts].find(([n, c]) => c >= 3 && Math.hypot(world.nodes[n].x, world.nodes[n].z) < 300)![0];
    const mesh = new MeshData();
    addJunction(mesh, world, world.nodes[node], world.edges.filter((e) => e.a === node || e.b === node));
    expect(mesh.triangleCount).toBeGreaterThan(0);
    expect(normalsY(mesh).every((y) => y > 0.6)).toBe(true);
    // Patches sit under the ribbons, at layer 0.
    expect(mesh.colors.filter((_, i) => i % 4 === 3).every((a) => a === 255)).toBe(true);
  });

  it('layers road ribbons from their edges to their middle, and paint above every road', () => {
    const edge = world.edges.find((e) => e.name === 'Miller Avenue' && !e.deck && !e.unpaved && e.kind >= Kind.Primary && e.kind <= Kind.Tertiary && !e.oneway)!;
    const mesh = new MeshData();
    addRoad(mesh, world, edge);
    const surface: number[] = [],
      paint: number[] = [];
    for (let v = 0; v < mesh.vertexCount; v++) {
      const [r, g, b, a] = mesh.colors.slice(v * 4, v * 4 + 4);
      // The yellow center lines; everything else is asphalt.
      (r > 150 && g > 120 && b < 100 ? paint : surface).push(255 - a);
    }
    expect(paint.length).toBeGreaterThan(0);
    expect(Math.min(...surface)).toBe(4);
    expect(Math.max(...surface)).toBe(12);
    expect(Math.min(...paint)).toBeGreaterThanOrEqual(14);
    expect(Math.max(...paint)).toBe(22);
    // The layer follows the color: lighter toward the middle is higher.
    for (let v = 0; v < mesh.vertexCount; v++) {
      const [r, g, b, a] = mesh.colors.slice(v * 4, v * 4 + 4);
      if (r > 150 && g > 120 && b < 100) continue;
      // Edge 12% darker than the asphalt, middle 6% toward white.
      const edgeR = Math.round(0x5a * 0.88),
        middleR = Math.round(0x5a * 0.94 + 255 * 0.06);
      const light = (r - edgeR) / (middleR - edgeR);
      expect(255 - a).toBeCloseTo(4 + 8 * light, -0.5);
    }
  });

  it('builds terrain chunks whose triangles match the physics ground exactly', () => {
    const g = terrainChunk(world.terrain, 4, 5, 1);
    const p = g.positions;
    for (let k = 0; k < 2000; k += 7) {
      const [a, b, c] = [g.indices[k * 3], g.indices[k * 3 + 1], g.indices[k * 3 + 2]];
      // Centroid of each triangle lies on the physics surface.
      const x = (p[a * 3] + p[b * 3] + p[c * 3]) / 3,
        y = (p[a * 3 + 1] + p[b * 3 + 1] + p[c * 3 + 1]) / 3,
        z = (p[a * 3 + 2] + p[b * 3 + 2] + p[c * 3 + 2]) / 3;
      expect(world.terrain.heightAt(x, z)).toBeCloseTo(y, 3);
      // Counter-clockwise from above: the winding normal points up.
      const ux = p[b * 3] - p[a * 3],
        uz = p[b * 3 + 2] - p[a * 3 + 2],
        vx = p[c * 3] - p[a * 3],
        vz = p[c * 3 + 2] - p[a * 3 + 2];
      expect(uz * vx - ux * vz).toBeGreaterThan(0);
    }
  });
});

describe('roads in pieces, one per chunk', () => {
  const t = world.terrain;
  const size = CHUNK_CELLS * t.cell;
  const origin = { x: t.minX, z: t.minZ };
  const cellOf = (x: number, z: number) => [Math.floor((x - origin.x) / size), Math.floor((z - origin.z) / size)];
  /** The point `along` meters down an edge. */
  const pointAt = (e: Edge, along: number) => {
    let i = 1;
    while (i < e.lengths.length - 1 && e.lengths[i] < along) i++;
    const span = e.lengths[i] - e.lengths[i - 1] || 1;
    const k = Math.max(0, Math.min(1, (along - e.lengths[i - 1]) / span));
    const a = e.points[i - 1],
      b = e.points[i];
    return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
  };
  /** Surface area by color class: white paint, yellow paint and everything else. */
  const areas = (mesh: MeshData) => {
    const out = { white: 0, yellow: 0, other: 0 };
    const p = mesh.positions;
    for (let v = 0; v < mesh.vertexCount; v += 3) {
      const [r, g, b] = mesh.colors.slice(v * 4, v * 4 + 3);
      const u = [p[v * 3 + 3] - p[v * 3], p[v * 3 + 4] - p[v * 3 + 1], p[v * 3 + 5] - p[v * 3 + 2]];
      const w = [p[v * 3 + 6] - p[v * 3], p[v * 3 + 7] - p[v * 3 + 1], p[v * 3 + 8] - p[v * 3 + 2]];
      const area = Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
      out[r > 200 && g > 200 && b > 190 ? 'white' : r > 150 && g > 120 && b < 100 ? 'yellow' : 'other'] += area;
    }
    return out;
  };
  const bounds = (mesh: MeshData) => {
    const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = 0; i < mesh.positions.length; i += 3)
      for (let k = 0; k < 3; k++) {
        b[k] = Math.min(b[k], mesh.positions[i + k]);
        b[k + 3] = Math.max(b[k + 3], mesh.positions[i + k]);
      }
    return b;
  };

  it("runs every road's pieces end to end over its whole length, each inside one chunk", () => {
    let cut = 0;
    for (const e of world.edges) {
      const pieces = edgePieces(e, size, origin);
      expect(pieces[0].from).toBe(0);
      expect(pieces[pieces.length - 1].to).toBeCloseTo(e.length, 6);
      for (let k = 0; k < pieces.length; k++) {
        const piece = pieces[k];
        if (k) expect(piece.from).toBe(pieces[k - 1].to);
        expect(piece.to).toBeGreaterThanOrEqual(piece.from);
        // Its middle is in its chunk, and so are its ends, give or take rounding at the cut.
        expect(cellOf(...(Object.values(pointAt(e, (piece.from + piece.to) / 2)) as [number, number]))).toEqual([piece.ci, piece.cj]);
        for (const end of [piece.from, piece.to]) {
          const p = pointAt(e, end);
          expect(p.x - origin.x).toBeGreaterThanOrEqual(piece.ci * size - 1e-6);
          expect(p.x - origin.x).toBeLessThanOrEqual((piece.ci + 1) * size + 1e-6);
          expect(p.z - origin.z).toBeGreaterThanOrEqual(piece.cj * size - 1e-6);
          expect(p.z - origin.z).toBeLessThanOrEqual((piece.cj + 1) * size + 1e-6);
        }
      }
      if (pieces.length > 1) cut++;
    }
    expect(cut).toBeGreaterThan(1000);
    // The 2.4 km runway is two points, but crosses many chunks.
    const runway = world.edges.find((e) => e.name === 'Runway 15/33')!;
    expect(runway.points).toHaveLength(2);
    expect(edgePieces(runway, size, origin).length).toBeGreaterThanOrEqual(8);
  });

  it('draws a runway, a highway and a bridge in pieces just as they are whole, each piece in its chunk', () => {
    const longest = (list: Edge[]) => list.reduce((a, b) => (b.length > a.length ? b : a));
    const edges = [
      world.edges.find((e) => e.name === 'Runway 15/33')!,
      longest(world.edges.filter((e) => !e.deck && e.kind <= Kind.Tertiary && !e.unpaved)),
      longest(world.edges.filter((e) => e.deck && !e.unpaved && (e.lanes[0] > 1 || e.lanes[1] > 1))),
    ];
    for (const edge of edges) {
      const pieces = edgePieces(edge, size, origin);
      expect(pieces.length, edge.name).toBeGreaterThan(1);
      const whole = new MeshData();
      addRoad(whole, world, edge);
      const joined = new MeshData();
      for (const piece of pieces) {
        const mesh = new MeshData();
        addRoad(mesh, world, edge, piece);
        // Within its chunk, widened by the road's half-width and a runway's threshold markings.
        const margin = edge.width / 2 + 1 + (edge.kind === Kind.Runway ? 40 : 0);
        const [x0, , z0, x1, , z1] = bounds(mesh);
        expect(x0 - origin.x, edge.name).toBeGreaterThan(piece.ci * size - margin);
        expect(x1 - origin.x, edge.name).toBeLessThan((piece.ci + 1) * size + margin);
        expect(z0 - origin.z, edge.name).toBeGreaterThan(piece.cj * size - margin);
        expect(z1 - origin.z, edge.name).toBeLessThan((piece.cj + 1) * size + margin);
        joined.append(mesh);
      }
      for (let i = 0; i < joined.positions.length; i++) expect(Number.isFinite(joined.positions[i])).toBe(true);
      const [a, b] = [areas(whole), areas(joined)];
      // The same surface, railings and piers, and the same paint: dashes keep their rhythm across
      // the cuts and the runway's threshold markings are drawn once at each end. A cut on a bend
      // squares the ribbon's edge there instead of following its miters, a few square meters over
      // kilometers; one pier or threshold marking too many or too few is far more.
      expect(b.white + b.yellow, `${edge.name} paint`).toBeGreaterThan(0);
      for (const k of ['white', 'yellow', 'other'] as const)
        expect(Math.abs(b[k] - a[k]), `${edge.name} ${k}: ${b[k]} drawn in pieces, ${a[k]} whole`).toBeLessThan(Math.max(0.5, a[k] * 2e-4));
      bounds(joined).forEach((v, k) => expect(v, edge.name).toBeCloseTo(bounds(whole)[k], 2));
    }
  });
});

describe('salt marsh', () => {
  it('is pickleweed green with rusty patches, darker toward the water, never one flat color', async () => {
    const { groundColor } = await import('../../src/world/terrain-mesh');
    const { Terrain, Cover } = await import('../../src/world/map');
    // A 40 × 40 marsh at 0.35 m, with a channel down its middle.
    const cols = 40,
      rows = 40;
    const heights = new Float32Array(cols * rows).fill(0.35);
    for (let r = 0; r < rows; r++) heights[r * cols + 20] = -0.6;
    const terrain = new Terrain(0, 0, cols, rows, 5, heights, new Uint8Array(cols * rows).fill(Cover.wetland));
    const rgb = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
    const colors = new Set<number>();
    let rusty = 0,
      green = 0;
    for (let r = 2; r < rows - 2; r++)
      for (let c = 2; c < 15; c++) {
        const color = groundColor(terrain, c, r);
        colors.add(color);
        const [R, G] = rgb(color);
        if (R > G) rusty++;
        else green++;
      }
    expect(colors.size).toBeGreaterThan(20);
    expect(green).toBeGreaterThan(rusty);
    expect(rusty).toBeGreaterThan(10);
    // Beside the channel the marsh shades to mud.
    const bright = (c: number) => rgb(c).reduce((a, b) => a + b, 0);
    expect(bright(groundColor(terrain, 19, 20))).toBeLessThan(bright(groundColor(terrain, 8, 20)));
  });
});

describe('town ground', () => {
  // Downtown and many neighborhoods have no land-use area on the map, so the ground between
  // buildings fell through to the wild hills' gold and Lytton Square read as mustard sand.
  it('is the settled green near buildings where the map names no land use, easing back to the wild hills', async () => {
    const { groundColor } = await import('../../src/world/terrain-mesh');
    const { Terrain, Cover, BUILDING_BIT, ROAD_BIT } = await import('../../src/world/map');
    // 60 × 20 flat, unclassified ground, 10 m up, with a building at the west end and a trail
    // running across the east end.
    const cols = 60,
      rows = 20;
    const cover = new Uint8Array(cols * rows).fill(Cover.wild);
    for (let r = 8; r < 12; r++) for (let c = 0; c < 4; c++) cover[r * cols + c] |= BUILDING_BIT;
    for (let r = 0; r < rows; r++) cover[r * cols + 50] |= ROAD_BIT;
    const terrain = new Terrain(0, 0, cols, rows, 5, new Float32Array(cols * rows).fill(10), cover);
    const developed = new Terrain(0, 0, cols, rows, 5, new Float32Array(cols * rows).fill(10), new Uint8Array(cols * rows).fill(Cover.developed));
    const rgb = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
    // How far a color is from the developed ground's at the same point (speckle aside).
    const off = (c: number, r: number) => {
      const [a, b] = [rgb(groundColor(terrain, c, r)), rgb(groundColor(developed, c, r))];
      return Math.max(...a.map((v, k) => Math.abs(v - b[k])));
    };
    // A street's width from the building, the same as developed ground.
    for (let c = 4; c <= 7; c++) expect(off(c, 10)).toBeLessThan(4);
    // Well away, and beside the trail, the wild hills' gold: red above green.
    for (const c of [20, 49, 51]) {
      const [R, G] = rgb(groundColor(terrain, c, 10));
      expect(R).toBeGreaterThan(G);
      expect(off(c, 10)).toBeGreaterThan(20);
    }
    // No hard edge: it eases over the cells between.
    const steps = [6, 7, 8, 9, 10].map((c) => off(c, 10));
    for (let k = 1; k < steps.length; k++) expect(steps[k] - steps[k - 1]).toBeLessThan(40);
  });
});

describe('night light', () => {
  /** Each vertex's distance from (0, 0) and its red channel, 0–255. */
  const samples = (mesh: MeshData) => {
    const out: { r: number; v: number; y: number }[] = [];
    for (let i = 0; i < mesh.vertexCount; i++)
      out.push({ r: Math.hypot(mesh.positions[i * 3], mesh.positions[i * 3 + 2]), y: mesh.positions[i * 3 + 1], v: mesh.colors[i * 4] });
    return out;
  };

  it("throws a streetlight's pool about 22 m across that falls off smoothly like a real lamp", () => {
    const mesh = new MeshData();
    lightPool(mesh, 0, 0, 0, streetlightPool, 0xffffff);
    expect(streetlightPool * 2).toBeGreaterThan(20);
    expect(streetlightPool * 2).toBeLessThan(24);
    const s = samples(mesh);
    const at = (r: number) => {
      // The brightest vertex at (about) this distance.
      const near = s.filter((p) => Math.abs(p.r - r) < 0.05);
      return near.length ? Math.max(...near.map((p) => p.v)) : null;
    };
    const rings = [...new Set(s.map((p) => Math.round(p.r * 100) / 100))].sort((a, b) => a - b);
    expect(rings.length).toBeGreaterThanOrEqual(5);
    const middle = at(0)!;
    expect(middle).toBe(255);
    // Never brightens going out, and black at the edge.
    let last = Infinity;
    for (const r of rings) {
      const v = at(r)!;
      expect(v).toBeLessThanOrEqual(last);
      last = v;
    }
    expect(at(streetlightPool)).toBe(0);
    // Steep near the lamp: a third of the way out it's under half as bright.
    const third = rings.filter((r) => r <= streetlightPool / 3).at(-1)!;
    const thirdValue = at(third)!;
    expect(third).toBeGreaterThan(streetlightPool * 0.2);
    expect(thirdValue).toBeLessThan(middle * 0.5);
    expect(thirdValue).toBeGreaterThan(0);
  });

  const house = (height = 6): Building => {
    const ring = [
      { x: 0, z: 0 },
      { x: 12, z: 0 },
      { x: 12, z: 9 },
      { x: 0, z: 9 },
    ];
    return { ring, type: 'house', height, base: 0, top: height, minX: 0, maxX: 12, minZ: 0, maxZ: 9 };
  };

  it('glows around every lit window of a detailed house, at its bedtime, with a patch on the ground under the ground floor', () => {
    let grounded = 0;
    for (let seed = 1; seed < 40; seed++) {
      const lit = new LitWindows(),
        spill = new LitWindows();
      addDetailedBuilding(new MeshData(), house(), seed, { lit, spill, front: { x: 6, z: -10 } });
      expect(spill.count).toBe(lit.count);
      expect(spill.sorted().levels).toEqual(lit.sorted().levels);
      const ys = samples(spill.mesh).map((p) => p.y);
      if (ys.some((y) => y < 0.2)) grounded++;
    }
    expect(grounded).toBeGreaterThan(10);
  });

  it('glows around the lit windows of a simple building too', () => {
    const lit = new LitWindows(),
      spill = new LitWindows();
    let any = false;
    for (let seed = 1; seed < 20 && !any; seed++) {
      addBuilding(new MeshData(), house(9), seed, lit, spill);
      any = lit.count > 0;
    }
    expect(any).toBe(true);
    expect(spill.count).toBe(lit.count);
    expect(spill.sorted().levels).toEqual(lit.sorted().levels);
  });
});
