// The ragged outlines of close trees (specs/23-parks-and-trees.md#leafy-edges).
import { expect, it } from 'vitest';
import { treeMaterial } from '../../src/engine/meshes';
import { leafEdges } from '../../src/world/models/leaf-edges';
import { treeKinds, treeModel, treeParts } from '../../src/world/models';

it('gives every corner of a close tree its edge, and none to its wood', () => {
  for (const kind of treeKinds)
    for (const variant of [0, 1]) {
      const model = treeModel(kind, variant, true),
        edges = leafEdges(kind, variant),
        wood = treeParts(kind, variant, true).trunk.vertexCount;
      expect(edges).toHaveLength(model.vertexCount * 4);
      expect(edges.slice(0, wood * 4).every((n) => n === 0)).toBe(true);
      let rim = 0;
      for (let v = wood; v < model.vertexCount; v++) {
        const [x, y, z, w] = edges.slice(v * 4, v * 4 + 4);
        if (kind === 'redwood') {
          expect([x, y, z]).toEqual([0, 0, 0]);
          rim += w;
        } else {
          expect(Math.hypot(x, y, z)).toBeCloseTo(1, 3);
          expect(w).toBe(0);
        }
      }
      if (kind === 'redwood') {
        // Every tier's rim: 5 of the 12 corners of each of its slices, on the low boughs as on the high.
        expect(rim / (model.vertexCount - wood)).toBeCloseTo(5 / 12, 1);
      }
    }
});

it('cuts the close trees alone', () => {
  const chunk = (m: ReturnType<typeof treeMaterial>) => m.getShaderChunks('glsl').get('litUserMainStartPS') as string | undefined;
  for (const autumn of [false, true]) {
    expect(chunk(treeMaterial('close', autumn))).toContain('discard');
    expect(chunk(treeMaterial('usual', autumn)) ?? '').not.toContain('discard');
  }
});
