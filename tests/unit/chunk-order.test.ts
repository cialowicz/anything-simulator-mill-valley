import { describe, expect, it } from 'vitest';
import { ChunkOrder } from '../../src/engine/chunk-order';

const grid = (n: number, size: number) =>
  Array.from({ length: n * n }, (_, i) => ({ id: i, center: { x: (i % n) * size, z: Math.floor(i / n) * size } }));

describe('the order chunks are looked at in', () => {
  it('is nearest first', () => {
    const chunks = grid(10, 100);
    const order = new ChunkOrder(chunks).around({ x: 420, z: 610 });
    const d = (c: (typeof chunks)[number]) => Math.hypot(c.center.x - 420, c.center.z - 610);
    for (let i = 1; i < order.length; i++) expect(d(order[i])).toBeGreaterThanOrEqual(d(order[i - 1]));
    expect(order).toHaveLength(100);
  });

  // All 5,952 chunks were mapped and sorted every frame.
  it('is sorted again only once the camera has moved 40 m', () => {
    const chunks = grid(10, 100);
    const o = new ChunkOrder(chunks);
    const first = o.around({ x: 0, z: 0 });
    expect(o.around({ x: 30, z: 20 })).toBe(first);
    const moved = o.around({ x: 500, z: 500 });
    expect(moved).not.toBe(first);
    expect(moved[0].id).toBe(55);
  });
});
