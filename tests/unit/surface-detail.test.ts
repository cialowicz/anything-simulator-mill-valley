// Surface detail (specs/35-graphics.md#surface-detail): the shader's recipe, in TypeScript.
import { describe, expect, it } from 'vitest';
import type { StandardMaterial } from 'playcanvas';
import {
  buildingMaterial,
  charredMaterial,
  darkenMaterial,
  depthLayerVS,
  farMaterial,
  groundShadowMaterial,
  lowPolyMaterial,
  poolMaterial,
  snowAlbedoPS,
  snowSpaceVS,
  treeMaterial,
  vehicleMaterial,
  windowMaterial,
} from '../../src/engine/meshes';
import {
  asphaltDetail,
  asphaltShare,
  buildingDetail,
  detailFade,
  detailNoise,
  detailNoiseGLSL,
  detailNoiseSize,
  detailNoiseTexels,
  detailOn,
  detailRules,
  earthShare,
  gravelDetail,
  groundDetail,
  latticeNoise,
  snowLook,
  snowPatchNoise,
  snowTexture,
  paintDetail,
  rockColor,
  rockDetail,
  rockGLSL,
  rockRules,
  rockSeam,
  rockShare,
  roadDetail,
  shingleAt,
  shingleDetail,
  sidingDetail,
  stuccoDetail,
  surfaceDetailGLSL,
  wallKind,
} from '../../src/gameplay/surface-detail';

const rgb = (c: number): [number, number, number] => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
const near = 0.002;

/** The average and range of `f` over 200,000 spots spread over 600 m (a fixed, made-up scatter). */
function stats(f: (x: number, z: number) => number) {
  let sum = 0,
    lo = Infinity,
    hi = -Infinity,
    seed = 12345;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const n = 200_000;
  for (let i = 0; i < n; i++) {
    const v = f(-300 + rand() * 600, -300 + rand() * 600);
    sum += v;
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  return { mean: sum / n, lo, hi };
}

describe('surface detail', () => {
  it('shows on High and Ultra only', () => {
    expect(detailOn('low')).toBe(false);
    expect(detailOn('medium')).toBe(false);
    expect(detailOn('high')).toBe(true);
    expect(detailOn('ultra')).toBe(true);
  });

  it('keeps every surface within its strength and, over the town, its painted color', () => {
    const r = detailRules;
    const checks: [string, (x: number, z: number) => number, number][] = [
      ['ground', (x, z) => groundDetail(x, z, near)[1], 2 * r.ground.mottle + r.ground.grainAmp + r.ground.tint],
      ['asphalt', (x, z) => asphaltDetail(x, z, near), r.asphalt.gritAmp + r.asphalt.speckleAmp + r.asphalt.wearAmp + r.asphalt.patchDark],
      ['paint', (x, z) => paintDetail(x, z, near), r.paint.wearDark],
      ['siding', (x, z) => sidingDetail(x * 0.7 + z * 0.3, near), r.siding.lineDark + r.siding.boardAmp],
      ['stucco', (x, z) => stuccoDetail(x, z, near), r.stucco.grainAmp + r.stucco.stainAmp],
      ['shingles', (x, z) => shingleDetail([x, z * 0.5, 3], [0, 0.85, 0.527], near), r.shingle.lineDark + r.shingle.tabAmp],
      ['gravel', (x, z) => gravelDetail(x, z, near), r.gravel.amp],
    ];
    for (const [name, f, strength] of checks) {
      const s = stats(f);
      expect(s.lo, name).toBeGreaterThanOrEqual(1 - strength - 1e-9);
      expect(s.hi, name).toBeLessThanOrEqual(1 + strength + 1e-9);
      expect(Math.abs(s.mean - 1), name).toBeLessThan(0.015);
      // And it does something.
      expect(s.hi - s.lo, name).toBeGreaterThan(0.03);
    }
  });

  it('fades each pattern out once a pixel covers half its finest step, broad ones last', () => {
    expect(detailFade(1, 0.2)).toBe(1);
    expect(detailFade(1, 0.5)).toBe(0);
    expect(detailFade(1, 0.37)).toBeGreaterThan(0);
    expect(detailFade(1, 0.37)).toBeLessThan(1);
    // Far off, a pixel 40 cm across: the asphalt's speckle is gone but its wear still shows.
    const far = stats((x, z) => asphaltDetail(x, z, 0.4));
    expect(far.hi - far.lo).toBeGreaterThan(0.03);
    // Spots 1 cm apart differ by the grit close up, and hardly at all with it faded.
    const step = (fp: number) => stats((x, z) => Math.abs(asphaltDetail(x, z, fp) - asphaltDetail(x + 0.01, z, fp))).hi;
    expect(step(near)).toBeGreaterThan(0.03);
    expect(step(0.4)).toBeLessThan(0.008);
    // A pixel 10 m across: none at all.
    for (const [x, z] of [[1, 2], [300.3, -50.7], [-4000.1, 2.2]]) {
      expect(asphaltDetail(x, z, 10)).toBeCloseTo(1, 12);
      expect(groundDetail(x, z, 10)).toEqual([1, 1, 1]);
      expect(sidingDetail(x, 10)).toBeCloseTo(1, 12);
      expect(shingleDetail([x, z, 1], [0, 0.9, 0.436], 10)).toBeCloseTo(1, 12);
    }
  });

  it('puts asphalt detail on gray road surfaces, the ground’s on dirt and park grass, and none on pools', () => {
    for (const gray of [0x5a5e61, 0x4b4f52, 0x676a6b, 0xc2bcae]) expect(asphaltShare(rgb(gray))).toBeCloseTo(1, 6);
    for (const colored of [0x4fb7c9, 0x6ea34f, 0x3f7f5a, 0xb59c72]) expect(asphaltShare(rgb(colored))).toBe(0);
    expect(earthShare(rgb(0xb59c72))).toBe(1);
    expect(earthShare(rgb(0xc4ab84))).toBe(1);
    expect(earthShare(rgb(0x4fb7c9))).toBe(0);
    expect(earthShare(rgb(0x4f8ea3))).toBe(0);
    expect(earthShare(rgb(0x6ea34f))).toBe(1);
    expect(earthShare(rgb(0x5f9a45))).toBe(1);
    // A pool is drawn as painted.
    const pool = stats((x, z) => {
      const k = roadDetail(x, z, rgb(0x4fb7c9), 0, near);
      return Math.abs(k[0] - 1) + Math.abs(k[1] - 1) + Math.abs(k[2] - 1);
    });
    expect(pool.hi).toBe(0);
    // Asphalt matches the asphalt recipe; dirt the ground's.
    expect(roadDetail(12.3, 4.5, rgb(0x5a5e61), 8, near)[0]).toBeCloseTo(asphaltDetail(12.3, 4.5, near), 9);
    expect(roadDetail(12.3, 4.5, rgb(0xb59c72), 8, near)).toEqual(groundDetail(12.3, 4.5, near));
    expect(roadDetail(12.3, 4.5, rgb(0x6ea34f), 2, near)).toEqual(groundDetail(12.3, 4.5, near));
    // Paint is worn by its own recipe, whatever its color.
    expect(roadDetail(12.3, 4.5, rgb(0xe3b833), 16, near)[2]).toBeCloseTo(paintDetail(12.3, 4.5, near), 9);
  });

  it('runs lap siding a board every 20 cm up a wall, with a shadow line under each', () => {
    const board = detailRules.siding.board;
    for (let k = 3; k < 20; k++) {
      // Just under the board above: in the shadow. Mid-board: not.
      const line = sidingDetail(k * board - 0.01, near),
        mid = sidingDetail(k * board - board / 2, near);
      expect(line).toBeLessThan(mid);
      expect(1 - line).toBeGreaterThan(0.15);
    }
  });

  it('lays shingle courses 33 cm apart along the slope on any pitch, staggered by half a tab', () => {
    for (const pitch of [22, 35]) {
      const a = (pitch * Math.PI) / 180;
      // A roof facing south (+z), rising toward -z.
      const n: [number, number, number] = [0, Math.cos(a), Math.sin(a)];
      const at = (along: number, across: number) => shingleAt([across, 5 + along * Math.sin(a), -along * Math.cos(a)], n);
      // Ten courses along 3.3 m of slope.
      expect(at(3.3 + 0.001, 0).row - at(0.001, 0).row).toBe(10);
      // Neighboring courses' tab edges are half a tab apart.
      const lower = at(0.1, 0.0),
        upper = at(0.1 + detailRules.shingle.course, 0.0);
      expect(Math.abs(lower.along - upper.along)).toBeCloseTo(0.5, 6);
    }
  });

  it('details only the wall and roof themselves, not trim, windows or soffits', () => {
    const wall: [number, number, number] = [1, 0, 0];
    const p: [number, number, number] = [3.2, 4.37, -8.1];
    let changed = 0;
    for (let y = 0; y < 2; y += 0.013) {
      if (buildingDetail('siding', [p[0], y, p[2]], wall, 0, near) !== 1) changed++;
      for (const layer of [4, 5, 8, 10, 12]) expect(buildingDetail('siding', [p[0], y, p[2]], wall, layer, near)).toBe(1);
      expect(buildingDetail('stucco', [p[0], y, p[2]], [0, -1, 0], 0, near)).toBe(1);
    }
    expect(changed).toBeGreaterThan(50);
    expect(buildingDetail('stucco', p, [0, 1, 0], 0, near)).toBe(gravelDetail(p[0], p[2], near));
    expect(wallKind('house')).toBe('siding');
    expect(wallKind('houseboat')).toBe('siding');
    expect(wallKind('commercial')).toBe('stucco');
  });

  it('reads its noise from a 256 KB texture made in code, which tiles without a seam', () => {
    const t = detailNoiseTexels();
    expect(detailNoiseSize).toBe(512);
    expect(t.length).toBe(512 * 512);
    // Each texel is the smooth noise at its center.
    for (const [i, j] of [[0, 0], [17, 300], [511, 511], [256, 3]])
      expect(t[j * 512 + i] / 255).toBeCloseTo(latticeNoise((i + 0.5) / detailRules.perCell, (j + 0.5) / detailRules.perCell), 2);
    // Across the texture's edge the noise runs on as smoothly as anywhere inside it.
    const cell = 1 / detailRules.perCell;
    let edge = 0,
      inside = 0;
    for (let k = 0; k < 512; k++) {
      const y = k * cell;
      edge = Math.max(edge, Math.abs(detailNoise(detailRules.wrap - 0.01, y) - detailNoise(detailRules.wrap + 0.01, y)));
      inside = Math.max(inside, Math.abs(detailNoise(40 - 0.01, y) - detailNoise(40 + 0.01, y)));
    }
    expect(edge).toBeLessThan(Math.max(inside * 2, 0.02));
  });

  it('is the same pattern 11 km out as near the origin', () => {
    const w = detailRules.wrap;
    for (const [x, z] of [[0.37, 1.91], [5.5, -3.25]]) expect(detailNoise(x + w * 43, z - w * 17, 3)).toBeCloseTo(detailNoise(x, z, 3), 6);
    const cell = detailRules.asphalt.speckle;
    expect(detailNoise(11_000 / cell, 0.3, 4)).toBeGreaterThanOrEqual(0);
    expect(detailNoise(11_000 / cell, 0.3, 4)).toBeLessThanOrEqual(1);
  });

  it('writes the same numbers into the shader, gated by uDetail and the main pass', () => {
    for (const kind of ['ground', 'road', 'siding', 'stucco'] as const) {
      const glsl = surfaceDetailGLSL(kind);
      expect(glsl).toContain('vec3 surfaceDetail(vec3 albedo)');
      expect(glsl).toContain('uDetail.x < 0.5');
      expect(glsl).toContain('#ifdef FORWARD_PASS');
      // Noise is one texture lookup, from the shared prelude, not worked out per pixel.
      expect(glsl).not.toContain('uDetailNoise');
      // No reserved words of later GLSL versions as names.
      expect(glsl).not.toMatch(/\b(patch|sample|input|output|filter)\b/);
      // ASCII only: some GLSL compilers refuse anything else, even in comments.
      expect(glsl).toMatch(/^[\x00-\x7f]*$/);
    }
    expect(detailNoiseGLSL()).toContain('texture2D(uDetailNoise');
    expect(detailNoiseGLSL()).toMatch(/^[\x00-\x7f]*$/);
    expect(surfaceDetailGLSL('road')).toContain(detailRules.asphalt.patchShare.toFixed(6));
    expect(surfaceDetailGLSL('siding')).toContain(detailRules.siding.board.toFixed(6));
    expect(surfaceDetailGLSL('stucco')).toContain(detailRules.stucco.grain.toFixed(6));
  });

  it('feeds the snow its noise from the same texture, declared once in every shader', () => {
    for (const kind of ['shape', 'vehicle', 'terrain', 'road'] as const)
      for (const detail of [undefined, 'ground', 'road', 'siding', 'stucco'] as const) {
        const glsl = snowAlbedoPS(kind, undefined, undefined, detail);
        expect(glsl.match(/uniform sampler2D uDetailNoise;/g)).toHaveLength(1);
        expect(glsl.match(/float sdNoise\(/g)).toHaveLength(1);
        // No noise worked out per pixel from sines.
        expect(glsl).not.toContain('fract(sin(');
        // ASCII only, comments included.
        expect(glsl).toMatch(/^[\x00-\x7f]*$/);
        expect(glsl.match(/uniform vec4 uDetail;/g)).toHaveLength(1);
        // The ground and roads in the world; shapes in their own frame (below).
        expect(glsl).toContain(kind === 'shape' || kind === 'vehicle' ? 'snowPatchNoise(vSnowP.xz, depth, sfp)' : 'snowPatchNoise(vPositionW.xz, depth, sfp)');
      }
  });

  // specs/48-seasons.md#how-it-looks: the patches stay on what they lie on.
  it("takes a shape's snow patches in its model's frame, so they ride along with a car", () => {
    const shape = snowAlbedoPS('shape');
    expect(shape).toContain('varying vec4 vSnowP;');
    expect(shape).toContain('snowTexture(vSnowP.xz, depth, sfp)');
    expect(shape).toContain('fwidth(vSnowP.xyz)');
    expect(shape).not.toMatch(/snow(PatchNoise|Texture)\(vPositionW/);
    // The ground and the roads stay in the world, and don't read the shapes' varying.
    for (const kind of ['terrain', 'road'] as const) expect(snowAlbedoPS(kind)).not.toContain('vSnowP');
    // The vertex shader hands it over: the model's own position, or the world's for instances (trees).
    expect(snowSpaceVS).toContain('varying vec4 vSnowP;');
    expect(depthLayerVS).toMatch(/#ifdef INSTANCING\s+vSnowP\.xyz = dPositionW;\s+#else\s+vSnowP\.xyz = vertex_position\.xyz;/);
    // Glass is flagged 128 layers up (specs/48-seasons.md#snow-on-vehicles): no snow, and pulled by its own layer alone.
    expect(depthLayerVS).toContain('float snowless = step(127.5, layer);');
    expect(depthLayerVS).toContain('vSnowP.w = snowless;');
    expect(depthLayerVS).toContain('(layer - 128.0 * snowless)');
    expect(shape).toContain('cover *= 1.0 - vSnowP.w;');
    // Vehicles carry their own amount of snow (uSnow.w); buildings and trees the town's.
    expect(snowAlbedoPS('vehicle')).toContain('* uSnow.w');
    expect(shape).not.toContain('uSnow.w');
  });

  it('declares the PlayCanvas diffuse chunk contract on the base and its clones', () => {
    for (const material of [lowPolyMaterial(), vehicleMaterial(), treeMaterial('close'), groundShadowMaterial()]) {
      expect(material.shaderChunksVersion).toBe('1.57');
      const code = material.getShaderChunks('glsl').get('diffusePS');
      expect(code).toContain('void getAlbedo()');
      expect(code).toContain('dAlbedo =');
    }
  });

  it('gives every material with the shapes\' snow the varying it reads, and the overlays no snow', () => {
    const chunks = (m: StandardMaterial) => m.getShaderChunks('glsl');
    const shaped = [lowPolyMaterial(), vehicleMaterial(), buildingMaterial('siding'), buildingMaterial('stucco'), treeMaterial('usual'), treeMaterial('close'), charredMaterial(), windowMaterial(), farMaterial(lowPolyMaterial(), 500, 'pixel'), farMaterial(lowPolyMaterial(), 500, 'instance')];
    for (const m of shaped) {
      expect(chunks(m).get('diffusePS')).toContain('vSnowP');
      expect(chunks(m).get('litUserDeclarationVS')).toContain('varying vec4 vSnowP;');
      expect(chunks(m).get('litUserMainEndVS')).toContain('vSnowP.xyz = vertex_position.xyz;');
    }
    // Light pools, ground shadows and skid marks add to or darken what's under them: no snow of their own.
    for (const m of [poolMaterial(), groundShadowMaterial(), darkenMaterial()]) expect(chunks(m).get('diffusePS')).not.toContain('snowOn');
    // Vehicles, burnt out too, wear the vehicles' snow.
    for (const m of [vehicleMaterial(), charredMaterial()]) expect(chunks(m).get('diffusePS')).toContain('* uSnow.w');
  });

  it('makes thin snow grainy with ragged patches and deep snow smooth', () => {
    const range = (depth: number) => stats((x, z) => snowTexture(x, z, depth, near));
    const thin = range(3),
      deep = range(60);
    // A dusting is grainy: up to its grain and clumps either way, its average still white.
    expect(thin.hi - thin.lo).toBeGreaterThan(0.12);
    expect(thin.hi).toBeLessThanOrEqual(1 + snowLook.grainAmp + snowLook.clumpAmp + 1e-9);
    expect(Math.abs(thin.mean - 1)).toBeLessThan(0.01);
    // Deep snow has only its soft drifts.
    expect(deep.hi).toBeLessThanOrEqual(1 + snowLook.driftAmp + 1e-9);
    expect(deep.lo).toBeGreaterThanOrEqual(1 - snowLook.driftAmp - 1e-9);
    expect(deep.hi - deep.lo).toBeLessThan((thin.hi - thin.lo) / 2);
    // And spots 5 cm apart in deep snow hardly differ, while in a dusting they do.
    const step = (depth: number) => stats((x, z) => Math.abs(snowTexture(x, z, depth, near) - snowTexture(x + 0.05, z, depth, near))).hi;
    expect(step(60)).toBeLessThan(0.003);
    expect(step(3)).toBeGreaterThan(0.02);
    // Far off, the grain is gone.
    expect(stats((x, z) => snowTexture(x, z, 3, 0.5)).hi).toBeLessThan(1 + snowLook.clumpAmp + 1e-9);
  });

  it('roughens the edges of thin snow’s patches, and leaves deep snow’s as they were', () => {
    // At 10 cm and deeper the patch noise is the two broad layers alone.
    const plain = (x: number, z: number) => detailNoise(x * snowLook.broad, z * snowLook.broad, 13) * 0.65 + detailNoise(x * snowLook.fine, z * snowLook.fine, 13) * 0.35;
    for (const [x, z] of [[3.3, 7.1], [-120.4, 55.5]]) expect(snowPatchNoise(x, z, 12, near)).toBeCloseTo(plain(x, z), 12);
    // A dusting's edges wander over 17 cm cells, up to the ragged share either way.
    const r = stats((x, z) => snowPatchNoise(x, z, 2, near) - plain(x, z));
    expect(r.hi - r.lo).toBeGreaterThan(0.15);
    expect(Math.max(r.hi, -r.lo)).toBeLessThanOrEqual(snowLook.ragged / 2 + 1e-9);
    // Far off, no ragged edges to shimmer.
    expect(snowPatchNoise(3.3, 7.1, 2, 1)).toBeCloseTo(plain(3.3, 7.1), 12);
  });
});

// specs/35-graphics.md#rock-faces
describe('rock faces', () => {
  const ny = (deg: number) => Math.cos((deg * Math.PI) / 180);
  const spots = [[0, 0], [13.7, -402.2], [-8800.4, -3600.9], [55.5, 7.25], [1234.5, 4321.1]];

  it('turns ground steeper than 50° to rock, none at the fjords\' 45° sides and all of it from 60°', () => {
    for (const [x, z] of spots) {
      expect(rockShare(ny(45), x, z)).toBe(0);
      expect(rockShare(ny(47), x, z)).toBe(0);
      expect(rockShare(ny(60), x, z)).toBe(1);
      expect(rockShare(ny(85), x, z)).toBe(1);
      let last = 0;
      for (let d = 45; d <= 62; d += 0.5) {
        const s = rockShare(ny(d), x, z);
        expect(s).toBeGreaterThanOrEqual(last - 1e-9);
        last = s;
      }
    }
    // Its edge wobbles from place to place.
    const mid = spots.map(([x, z]) => rockShare(ny(53.5), x, z));
    expect(Math.max(...mid) - Math.min(...mid)).toBeGreaterThan(0.1);
  });

  it('takes no lone steep triangle on a gentle hillside, only ground that is steep as a whole', () => {
    for (const [x, z] of spots) {
      // A sheer wall: its corners' smooth normals lean as steeply as it does.
      expect(rockShare(ny(80), x, z, ny(70))).toBe(1);
      // A triangle steeper than 60° whose corners, shared with gentler ground round it, average under 40°.
      expect(rockShare(ny(65), x, z, ny(38))).toBe(0);
      // Nor on the fjords' 45° sides, where across the grid every other triangle comes out steeper.
      expect(rockShare(ny(65), x, z, ny(45))).toBe(0);
      // Near the top of a cliff the corners lean about 50°: rock, though fading in.
      expect(rockShare(ny(80), x, z, ny(50))).toBeGreaterThan(0.3);
      // More rock the steeper the ground is as a whole.
      let last = 0;
      for (let d = 36; d <= 54; d += 0.5) {
        const s = rockShare(ny(80), x, z, ny(d));
        expect(s).toBeGreaterThanOrEqual(last - 1e-9);
        last = s;
      }
      expect(last).toBe(1);
    }
  });

  it('is gray whatever the ground, keeping a touch of its color', () => {
    const forest = rockColor(rgb(0x3d5a2e)),
      golden = rockColor(rgb(0xc2a160));
    for (const c of [forest, golden]) {
      const hi = Math.max(...c),
        lo = Math.min(...c);
      expect((hi - lo) / hi).toBeLessThan(0.2);
    }
    expect(forest[1] / forest[0]).toBeGreaterThan(golden[1] / golden[0]);
  });

  it('keeps its texture within its strength and its color over a face', () => {
    const r = rockRules;
    const strength = r.lineDark + r.layerAmp + r.streakAmp + r.blotchAmp + r.grainAmp;
    // Walls facing north, east and south-west, 600 m across and 300 m high.
    for (const n of [[0, 0.3, -0.954], [0.954, 0.3, 0], [-0.67, 0.3, 0.67]] as [number, number, number][]) {
      const s = stats((u, v) => rockDetail([u * -n[2] / Math.hypot(n[0], n[2]), v / 2 + 150, u * n[0] / Math.hypot(n[0], n[2])], n, near, true));
      expect(s.lo).toBeGreaterThanOrEqual(1 - strength - 1e-9);
      expect(s.hi).toBeLessThanOrEqual(1 + strength + 1e-9);
      expect(Math.abs(s.mean - 1)).toBeLessThan(0.015);
      expect(s.hi - s.lo).toBeGreaterThan(0.1);
    }
  });

  it('lays a darker seam every 1.7 m up, on a wall facing any way', () => {
    for (const n of [[0, 0.2, -0.98], [0.98, 0.2, 0], [0.69, 0.2, 0.69]] as [number, number, number][])
      for (const [x, z] of [[3.3, 7.1], [-120.2, 45.6]]) {
        let seams = 0,
          was = rockSeam([x, 100, z]);
        for (let y = 100; y < 117; y += 0.02) {
          const now = rockSeam([x, y, z]);
          if (now && !was) seams++;
          was = now;
          // Darker there than the layer's own level.
          if (now) expect(rockDetail([x, y, z], n, near, false, true)).toBeLessThan(rockDetail([x, y, z], n, near, false, false));
        }
        expect(seams).toBeGreaterThanOrEqual(9);
        expect(seams).toBeLessThanOrEqual(11);
      }
  });

  it('fades out fully for a pixel 10 m across', () => {
    for (const [x, z] of spots) expect(rockDetail([x, 80.3, z], [0, 0.3, -0.954], 10, true)).toBeCloseTo(1, 12);
  });

  it('is only in the terrain\'s shader, at every level, sloped by the triangle itself', () => {
    const terrain = snowAlbedoPS('terrain', undefined, undefined, 'ground');
    expect(terrain).toContain('rockFace(');
    expect(terrain).toContain('dFdx(vPositionW)');
    expect(terrain).toMatch(/^[\x00-\x7f]*$/);
    // The rock doesn't wait for surface detail: only its grain does.
    const body = rockGLSL();
    expect(body).toContain(rockRules.strata.toFixed(6));
    expect(body).toContain(rockRules.lineDark.toFixed(6));
    expect(body.match(/uDetail\.x/g)).toHaveLength(1);
    for (const kind of ['shape', 'vehicle', 'road'] as const) expect(snowAlbedoPS(kind, undefined, undefined, kind === 'road' ? 'road' : undefined)).not.toContain('rockFace(');
    expect(snowAlbedoPS('shape', undefined, undefined, 'siding')).not.toContain('rockFace(');
  });
});

