import { describe, expect, it } from 'vitest';
import { FrameStats, formatStats } from '../../src/engine/frame-stats';

describe('frame stats', () => {
  it('averages the frame rate and finds the slowest frame over the last second', () => {
    const stats = new FrameStats();
    for (let i = 0; i < 60; i++) stats.push(1 / 60);
    expect(stats.fps).toBeCloseTo(60, 0);
    expect(stats.worst).toBeCloseTo(16.7, 1);
    stats.push(0.1);
    expect(stats.worst).toBeCloseTo(100, 5);
    expect(stats.fps).toBeLessThan(60);
  });

  it('forgets a slow frame once a second has passed after it', () => {
    const stats = new FrameStats();
    stats.push(0.1);
    for (let i = 0; i < 61; i++) stats.push(1 / 60);
    expect(stats.worst).toBeCloseTo(16.7, 1);
    expect(stats.fps).toBeCloseTo(60, 0);
  });

  it('reads zero before any frame', () => {
    const stats = new FrameStats();
    expect(stats.fps).toBe(0);
    expect(stats.worst).toBe(0);
  });

  it('formats the overlay, with the heap only when the browser reports it', () => {
    const lines = formatStats({ fps: 59.6, worst: 21.04, drawCalls: 262, primitives: 181_500 });
    expect(lines).toEqual(['60 fps', 'worst 21.0 ms', '262 draw calls', '182k primitives']);
    expect(formatStats({ fps: 30, worst: 40, drawCalls: 10, primitives: 900, heap: 412.4 * 2 ** 20 })).toContain('heap 412 MB');
  });
});
