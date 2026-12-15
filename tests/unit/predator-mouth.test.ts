import { expect, it } from 'vitest';
import { dinoModel } from '../../src/gameplay/dino-motion';
import { frontDepth } from './front-depth';

it.each([['rex', 1, 1600], ['raptor', 0.33, 1500], ['compy', 0.1, 850]] as const)(
  'seats the %s teeth in both jaws and carries the rows around the muzzle', (species, scale, budget) => {
    const { parts } = dinoModel(species);
    expect(parts.reduce((sum, p) => sum + p.mesh.triangleCount, 0)).toBeLessThanOrEqual(budget);
    for (const bone of ['head', 'jaw']) {
      const { positions, colors } = parts.find(p => p.name === bone)!.mesh;
      // Look from inside the mouth, with depth increasing into the gum on either jaw.
      const direction = bone === 'head' ? 1 : -1;
      const tissue: number[] = [];
      const teeth = new Map<string, { tip: number; ring: number[][] }>();
      for (let i = 0; i < positions.length; i += 9) {
        const face = [0, 3, 6].map(j => [
          positions[i + j] / scale, positions[i + j + 2] / scale, direction * positions[i + j + 1] / scale,
        ]);
        const enamel = [0, 4, 8].some(j => {
          const c = i / 3 * 4 + j;
          return colors[c] > 233 && colors[c + 1] > 211 && colors[c + 2] > 160;
        });
        if (!enamel) tissue.push(...face.flat());
        else {
          const [tip, a, b] = face.sort((a, b) => a[2] - b[2]);
          // Each cone has one shared tip. Average its base vertices to
          // recover the root even when the tooth leans back.
          const key = tip.join();
          if (!teeth.has(key)) teeth.set(key, { tip: tip[2], ring: [] });
          teeth.get(key)!.ring.push(a, b);
        }
      }
      let frontTeeth = 0;
      const lengths = new Set<number>();
      for (const [key, { tip, ring }] of teeth) {
        const [x, z, depth] = [0, 1, 2].map(i => ring.reduce((sum, v) => sum + v[i], 0) / ring.length);
        const surface = frontDepth(tissue, x, z, tissue.length / 3);
        expect(depth, bone + ' root ' + key).toBeGreaterThanOrEqual(surface - 0.001);
        expect(tip).toBeLessThan(surface);
        lengths.add(Math.round((depth - tip) * 100));
        if (Math.abs(x) < 0.1 && z < (bone === 'head' ? -1.6 : -1.4)) frontTeeth++;
      }
      expect(frontTeeth).toBeGreaterThanOrEqual(2);
      expect(lengths.size).toBeGreaterThanOrEqual(3);
    }
  },
);

it.each([['raptor', 0.33], ['compy', 0.1]] as const)('rounds each %s pupil inside a colored iris', (species, scale) => {
  const { positions, colors } = dinoModel(species).parts.find(p => p.name === 'head')!.mesh;
  for (const side of [-1, 1]) {
    const pupil = new Set<number>();
    let iris = false;
    for (let i = 0; i < positions.length / 3; i++) {
      const [x, y, z] = positions.slice(3 * i, 3 * i + 3).map(v => v / scale);
      if (side * x < 0.32 || z < -0.7 || z > -0.3 || y < 0.2 || y > 0.5) continue;
      const [r, g, b] = colors.slice(4 * i, 4 * i + 3);
      if (r < 36 && g < 32 && b < 28) pupil.add(y);
      if (r > 180 && g > 110 && b < 90) iris = true;
    }
    expect(pupil.size).toBeGreaterThanOrEqual(3);
    expect(iris).toBe(true);
  }
});
