import { expect, it } from 'vitest';
import { skyAt } from '../../src/gameplay/sky';
import { buildingMaterial, charredMaterial, lowPolyMaterial, seatMaterial, vehicleMaterial } from '../../src/engine/meshes';

it('separates cool skylight from sunlit surfaces without darkening the blue hour', () => {
  for (const hour of [9, 12.5, 16, 19.2]) {
    const { ambient: [r, g, b], sunColor } = skyAt(hour);
    expect(b - r).toBeGreaterThan(0.06);
    expect(g).toBeGreaterThan(0.5);
    expect(sunColor[0] - sunColor[2]).toBeGreaterThan(0.07);
  }
  expect(skyAt(23).ambient[1]).toBeGreaterThan(0.21);
  for (let minute = 1; minute < 1440; minute++) {
    const before = skyAt((minute - 1) / 60).ambient;
    const after = skyAt(minute / 60).ambient;
    expect(Math.max(...after.map((channel, i) => Math.abs(channel - before[i])))).toBeLessThan(0.03);
  }
});

it('uses the existing vehicle pass for a directional glass response, with matte soot and no reflection texture', () => {
  const diffuse = (m: ReturnType<typeof vehicleMaterial>) => m.getShaderChunks('glsl').get('diffusePS')!;
  expect(vehicleMaterial().gloss).toBeGreaterThan(lowPolyMaterial().gloss);
  expect(vehicleMaterial().gloss).toBeLessThan(0.5);
  expect(charredMaterial().gloss).toBeLessThan(lowPolyMaterial().gloss);
  expect(diffuse(vehicleMaterial())).toContain('dViewDirW');
  expect(diffuse(vehicleMaterial())).toContain('vSnowP.w > 0.5');
  expect(diffuse(vehicleMaterial()).match(/sampler/g)).toEqual(diffuse(lowPolyMaterial()).match(/sampler/g));
  expect(diffuse(lowPolyMaterial())).not.toContain('dViewDirW');
  expect(diffuse(charredMaterial())).not.toContain('dViewDirW');
  expect(seatMaterial().getShaderChunks('glsl').get('litUserMainStartPS')).toContain('discard');
  for (const m of [buildingMaterial('siding'), buildingMaterial('stucco'), vehicleMaterial()]) expect(diffuse(m)).toContain('paintPeak');
});
