import { describe, expect, it } from 'vitest';
import { ChunkOrder } from '../../src/engine/chunk-order';

const grid = (n: number, size: number) =>
  Array.from({ length: n * n }, (_, i) => ({ id: i, settled: true, center: { x: (i % n) * size, z: Math.floor(i / n) * size } }));
type C = ReturnType<typeof grid>[number];
const settled = (c: C) => c.settled;
const dist = (c: C, at: { x: number; z: number }) => Math.hypot(c.center.x - at.x, c.center.z - at.z);

describe('the order chunks are looked at in', () => {
  it('includes the exact padded radius and keeps ties in survey order among neighbors and stragglers', () => {
    const chunks = [41, -40, -42, 40, -41, 0, 1].map(x => ({ center: { x, z: 0 } }));
    const list = new ChunkOrder(chunks).around({ x: 0, z: 0 }, 0, c => c.center.x === -42);
    expect(list.map(c => c.center.x)).toEqual([0, 1, -40, 40, 41, -41]);
  });

  it('is nearest first', () => {
    const chunks = grid(10, 100);
    const order = new ChunkOrder(chunks).around({ x: 420, z: 610 }, Infinity, settled);
    for (let i = 1; i < order.length; i++) expect(dist(order[i], { x: 420, z: 610 })).toBeGreaterThanOrEqual(dist(order[i - 1], { x: 420, z: 610 }));
    expect(order).toHaveLength(100);
  });

  // All 5,952 chunks were mapped and sorted every frame.
  it('is sorted again only once the camera has moved 40 m', () => {
    const chunks = grid(10, 100);
    const o = new ChunkOrder(chunks);
    const first = o.around({ x: 0, z: 0 }, Infinity, settled);
    expect(o.around({ x: 30, z: 20 }, Infinity, settled)).toBe(first);
    const moved = o.around({ x: 500, z: 500 }, Infinity, settled);
    expect(moved).not.toBe(first);
    expect(moved[0].id).toBe(55);
  });

  // Every frame still walked all ~5,950 chunks, though only those within a few kilometers
  // ever change (docs/performance-findings-2026-12-04.md, finding 7).
  it('holds only the chunks within reach, and misses none after the camera moves up to 40 m', () => {
    const chunks = grid(40, 100);
    const o = new ChunkOrder(chunks);
    const at = { x: 2000, z: 2000 };
    const list = o.around(at, 600, settled);
    for (const c of chunks) if (dist(c, at) <= 600) expect(list).toContain(c);
    for (const c of list) expect(dist(c, at)).toBeLessThanOrEqual(640);
    expect(list.length).toBeLessThan(chunks.length / 10);
    // Moved 39 m on: not sorted again, and still covers everything within reach.
    const on = { x: 2030, z: 2025 };
    expect(o.around(on, 600, settled)).toBe(list);
    for (const c of chunks) if (dist(c, on) <= 600) expect(list).toContain(c);
  });

  it('is sorted again when the reach changes', () => {
    const chunks = grid(20, 100);
    const o = new ChunkOrder(chunks);
    const near = o.around({ x: 1000, z: 1000 }, 300, settled).length;
    expect(o.around({ x: 1000, z: 1000 }, 800, settled).length).toBeGreaterThan(near);
  });

  // After fast travel, a graphics reset or a lower graphics level, chunks far away may still
  // hold detail: they must be looked at until they let go of it.
  it('keeps chunks left outside the reach that have not settled, after the near ones, until they settle', () => {
    const chunks = grid(20, 100);
    const o = new ChunkOrder(chunks);
    const far = chunks.filter((c) => c.id === 0 || c.id === 399);
    for (const c of far) c.settled = false;
    const list = o.around({ x: 1000, z: 1000 }, 300, settled);
    const near = list.filter((c) => dist(c, { x: 1000, z: 1000 }) <= 340);
    expect(list.slice(0, near.length)).toEqual(near);
    expect(list.slice(near.length)).toEqual(expect.arrayContaining(far));
    expect(list).toHaveLength(near.length + 2);
    chunks[0].settled = true;
    expect(o.around({ x: 1000, z: 1000 }, 300, settled)).toHaveLength(near.length + 1);
    chunks[399].settled = true;
    expect(o.around({ x: 1000, z: 1000 }, 300, settled)).toHaveLength(near.length);
  });

  it('looks at every chunk again after being told everything changed', () => {
    const chunks = grid(20, 100);
    const o = new ChunkOrder(chunks);
    const at = { x: 1000, z: 1000 };
    const before = o.around(at, 300, settled).length;
    // A graphics reset: every chunk lost its terrain.
    for (const c of chunks) c.settled = false;
    o.invalidate();
    expect(o.around(at, 300, settled)).toHaveLength(chunks.length);
    for (const c of chunks) c.settled = true;
    expect(o.around(at, 300, settled)).toHaveLength(before);
  });
});
