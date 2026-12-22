// Soft smoke, spray and clouds (specs/35-graphics.md#soft-smoke-spray-and-clouds).
import { BLEND_NONE, BLEND_NORMAL, StandardMaterial } from 'playcanvas';
import { expect, it } from 'vitest';
import { cloudSoftPS, plumeSoftPS, puffBlob, setSoft, soften, softenClouds, softPS, softPuffMaterial, wispLayers } from '../../src/engine/soft';
import { lowPolyMaterial } from '../../src/engine/meshes';
import { detailNoise, detailRules } from '../../src/gameplay/surface-detail';
import { cloudMesh } from '../../src/world/cloud-mesh';
import type { MeshData } from '../../src/world/lowpoly';

const dot = (a: readonly number[], b: readonly number[]) => a.reduce((s, n, k) => s + n * b[k], 0);
const chunk = (m: StandardMaterial, name: string) => m.getShaderChunks('glsl').get(name) as string | undefined;

it('fades puffs at their edges on High and Ultra, and draws them solid below', () => {
  const smoke = softPuffMaterial(false),
    fire = softPuffMaterial(true);
  for (const m of [smoke, fire]) {
    expect(chunk(m, 'opacityPS')).toBe(softPS);
    setSoft(true);
    expect([m.blendType, m.depthWrite]).toEqual([BLEND_NORMAL, false]);
    setSoft(false);
    expect([m.blendType, m.depthWrite]).toEqual([BLEND_NONE, true]);
  }
  expect(softPuffMaterial(false)).toBe(smoke);
  expect(chunk(lowPolyMaterial(), 'opacityPS')).not.toBe(softPS);
  expect(plumeSoftPS).not.toBe(softPS);
  for (const glsl of [softPS, cloudSoftPS, plumeSoftPS]) {
    expect(glsl).toContain('uSoft');
    // One texture, the surfaces' noise, and no name the shared material already uses.
    expect(glsl.match(/sampler2D \w+/g)).toEqual(['sampler2D uSoftNoise']);
    // Read at a set fineness: the slices' steps would show as dashed lines.
    expect(glsl).not.toContain('texture2D(uSoftNoise');
    expect(glsl).toMatch(/^[\x00-\x7f]*$/);
  }
});

it('keeps the shade of corners behind a puff from being painted over it, all but the clouds', () => {
  const smoke = softPuffMaterial(false);
  expect(smoke.sceneTexturesWrite).toBe(true);
  expect(chunk(smoke, 'litUserMainEndPS')).toContain('writeSceneTextureDepth(30000.0, step(');
  // What the material already did at the end of its shader stays.
  const m = new StandardMaterial();
  m.getShaderChunks('glsl').set('litUserMainEndPS', '// before\n');
  soften(m);
  expect(chunk(m, 'litUserMainEndPS')).toMatch(/^\/\/ before\n[^]*writeSceneTextureDepth/);
  const cloud = new StandardMaterial();
  softenClouds(cloud);
  expect(chunk(cloud, 'litUserMainEndPS') ?? '').not.toContain('writeSceneTextureDepth');
});

it('only ragged-edges a material that is see-through at every level', () => {
  const m = new StandardMaterial();
  m.blendType = BLEND_NORMAL;
  soften(m);
  setSoft(false);
  expect(m.blendType).toBe(BLEND_NORMAL);
  expect(chunk(m, 'opacityPS')).toBe(softPS);
});

/** The least a corner's normal agrees with the way out from the middle of its round shape. */
function roundness(m: MeshData, at: [number, number, number]) {
  let least = 1;
  for (let v = 0; v < m.vertexCount; v++) {
    const out = [0, 1, 2].map((k) => m.positions[v * 3 + k] - at[k]);
    const l = Math.hypot(...out) || 1;
    least = Math.min(least, out.reduce((sum, o, k) => sum + (o / l) * m.normals[v * 3 + k], 0));
  }
  return least;
}

it('fades each cloud lobe as the round shape its corners stand on', () => {
  const cloud = cloudMesh([{ x: 40, y: 1000, z: -70, size: 200, appear: 0 } as never]);
  expect(cloud.rounds).toHaveLength(cloud.vertexCount * 6);
  const lobes = new Set<string>();
  for (let v = 0; v < cloud.vertexCount; v++) {
    const round = cloud.rounds.slice(v * 6, v * 6 + 6);
    lobes.add(round.join());
    const out = [0, 1, 2].map((k) => (cloud.positions[v * 3 + k] - round[k]) / round[3 + k]);
    expect(Math.hypot(...out)).toBeCloseTo(1, 4);
  }
  expect(lobes.size).toBe(4);
  // By its round shape, it needs no light or surface normal.
  const m = new StandardMaterial();
  m.useLighting = false;
  softenClouds(m);
  expect(m.useLighting).toBe(false);
  expect(cloudSoftPS).not.toContain('vNormalW');
});

it('folds no face of a puff or cloud inward, which would show twice through it', () => {
  for (const detail of [4, 5, 6, 8, 9]) {
    const m = puffBlob(0xffffff, detail);
    const corner = (v: number) => m.positions.slice(v * 3, v * 3 + 3);
    for (let t = 0; t < m.vertexCount; t += 3) {
      const [a, b, c] = [corner(t), corner(t + 1), corner(t + 2)];
      const u = b.map((n, k) => n - a[k]),
        w = c.map((n, k) => n - a[k]);
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const l = Math.hypot(...n) || 1;
      // Every other corner lies on or behind each face.
      for (let v = 0; v < m.vertexCount; v++) expect(corner(v).reduce((s, p, k) => s + (p - a[k]) * (n[k] / l), 0)).toBeLessThan(1e-4);
    }
  }
});

it('turns each layer of the wisps its own way, so they never line up into a checkerboard', () => {
  const axes = wispLayers.map((l) => l.turn);
  for (const turn of axes) for (const [i, a] of turn.entries()) for (const [j, b] of turn.entries()) expect(dot(a, b)).toBeCloseTo(i === j ? 1 : 0, 9);
  // No axis of one layer's lattice runs along another's, or along the map's.
  const map = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const all = [map, ...axes];
  for (const [i, a] of all.entries()) for (const b of all.slice(0, i)) for (const u of a) for (const v of b) expect(Math.abs(dot(u, v))).toBeLessThan(Math.cos((8 * Math.PI) / 180));
});

it('varies the wisps in every direction, so none is a streak', () => {
  // Each layer as the shader reads it (`softNoise3`): the flat noise stacked in slices.
  const noise = (k: number, p: number[]) => {
    const { turn, scale } = wispLayers[k];
    const [x, y, z] = turn.map((row) => dot(row, p) * scale);
    const s = Math.floor(z),
      f = z - s;
    const slice = (n: number) => detailNoise(x, y, ((n % detailRules.wrap) + detailRules.wrap) % detailRules.wrap);
    return slice(s) + (slice(s + 1) - slice(s)) * f * f * (3 - 2 * f);
  };
  for (const k of [0, 1, 2]) {
    const changes: number[] = [];
    for (let i = 0; i < 60; i++) {
      // Directions spread evenly over a half sphere.
      const y = 1 - (i + 0.5) / 60,
        r = Math.sqrt(1 - y * y),
        a = i * 2.399963;
      const way = [r * Math.cos(a), y, r * Math.sin(a)];
      let sum = 0;
      for (let n = 0; n < 400; n++) {
        const at = [n * 3.7, ((n * 7) % 90) * 1.3, ((n * 13) % 71) * 2.1];
        const step = 0.6 / wispLayers[k].scale;
        sum += (noise(k, at.map((v, j) => v + way[j] * step)) - noise(k, at)) ** 2;
      }
      changes.push(Math.sqrt(sum / 400));
    }
    // Along its slowest direction the noise changes at least half as much as along its fastest.
    expect(Math.min(...changes)).toBeGreaterThan(0.5 * Math.max(...changes));
  }
});

it('shades puffs and clouds round, so they fade evenly', () => {
  expect(roundness(puffBlob(0xffffff, 5), [0, 0, 0])).toBeGreaterThan(0.9);
  const cloud = cloudMesh([{ x: 0, y: 1000, z: 0, size: 200, appear: 0 } as never]);
  // No two corners at one spot of a lobe are lit apart.
  const seen = new Map<string, string>();
  for (let v = 0; v < cloud.vertexCount; v++) {
    const key = cloud.positions.slice(v * 3, v * 3 + 3).map((n) => n.toFixed(3)).join();
    const normal = cloud.normals.slice(v * 3, v * 3 + 3).map((n) => n.toFixed(2)).join();
    expect(seen.get(key) ?? normal).toBe(normal);
    seen.set(key, normal);
  }
});
