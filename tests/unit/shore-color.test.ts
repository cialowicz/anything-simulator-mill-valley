import { waveShaderSource } from '../../src/gameplay/water';
import { expect, it } from 'vitest';
import { waterFragment, waterGrid, depthByte } from '../../src/engine/water';

it('shades the shelf between beach and bay, sharing the foam noise and the depth sample', () => {
  expect(waterFragment).toContain('mix(shallow, shelf, smoothstep(0.0, 2.0, here))');
  expect(waterFragment.match(/streakNoise\(p\)/g)).toHaveLength(1);
  // Ice has a separate early return. The final transparency uses the same depth as the foam.
  expect(waterFragment.match(/floorDepth\(p\)/g)).toHaveLength(2);
  expect(waterFragment).toMatch(/alpha \*= smoothstep\(0.0, 0.15, here\)/);
});

it('samples coastal terrain and exposure at texel centers, including distant map corners', () => {
  const grid = { minX: -12000, minZ: -5200, cols: 4001, rows: 2601, cell: 5 };
  const [x, z, u, v] = waterGrid(grid);
  for (const i of [0, 1, 1000, 4000]) expect((grid.minX + i * 5 - x) * u * grid.cols).toBeCloseTo(i + 0.5, 6);
  for (const j of [0, 1207, 2600]) expect((grid.minZ + j * 5 - z) * v * grid.rows).toBeCloseTo(j + 0.5, 6);
});

it('preserves a sloping beach through interpolation before clamping dry land', () => {
  // A beach rising from 60 cm below to 40 cm above sea level meets the
  // water 60% across the cell. Clipping the land texel first puts it at 100%.
  const a = depthByte(-0.6), b = depthByte(0.4);
  expect((a - depthByte(0)) / (a - b)).toBeCloseTo(0.6, 2);
  expect(depthByte(-16)).toBe(255);
  expect(depthByte(240)).toBe(0);
  expect(waterFragment).toContain('max(0.0, texture2D(uDepth, uv).r * 17.0 - 1.0)');
});

it('skips the two-octave foam noise on the far sheet and in deep water without wakes', () => {
  const guard = waterFragment.indexOf('if (near > 0.0 && (here < 6.0 || wakeFoam > 0.0))');
  expect(guard).toBeGreaterThan(0);
  expect(waterFragment.indexOf('streakNoise(p)')).toBeGreaterThan(guard);
});

it('filters slopes by projected phase only in the fragment stage, before any divergent water branches', () => {
  expect(waterFragment).toContain('vec4(dFdx(vBase), dFdy(vBase))');
  expect(waterFragment.indexOf('dFdx(vBase)')).toBeLessThan(waterFragment.indexOf('discard;'));
  expect(waterFragment).toMatch(/dot\(wavePixel.xy, k\).*dot\(wavePixel.zw, k\)/);
  expect(waterFragment).toContain('resolvedWave(w.xy)');
  expect(waterFragment).toContain('resolvedWave(dir * k)');
  // One cycle in two pixels is the sampling limit. Keep fully resolved
  // waves at six pixels and suppress the finest ones before they shimmer.
  expect(waterFragment).toContain('smoothstep(1.0472, 3.1416, phaseStep)');
  expect(waveShaderSource()).not.toMatch(/dFdx|dFdy|resolvedWave/);
});

it('softens the lip of foam between depth samples without moving dry land or adding depth fetches', () => {
  expect(waterFragment).toContain('float fringe = here + (lace - 0.5) * 0.18;');
  expect(waterFragment).toContain('smoothstep(0.08, 0.6, fringe)');
  expect(waterFragment).toContain('alpha *= smoothstep(0.0, 0.15, here)');
});

it('breaks the continuous white rim into drifting patches of wash without extra depth or noise taps', () => {
  expect(waterFragment.match(/texture2D\(uDepth,/g)).toHaveLength(1);
  expect(waterFragment.match(/streakNoise\(p\)/g)).toHaveLength(1);
  expect(waterFragment).toContain('float wash = 1.0;');
  expect(waterFragment).toContain('wash = smoothstep(0.0, mix(0.52, 0.18, streaks), here)');
  expect(waterFragment).toContain('if (!below) alpha *= smoothstep(0.0, 0.15, here) * wash;');
});

it('returns to the far sheet opacity before reaching the edge of the moving wave grid', () => {
  expect(waterFragment).toContain('wash = mix(wash, 1.0, smoothstep(320.0, 520.0, dist))');
});
