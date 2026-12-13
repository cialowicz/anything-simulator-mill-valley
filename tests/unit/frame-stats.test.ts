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

  it('reads below 10 frames a second, and leaves out the time the tab was away', () => {
    const stats = new FrameStats();
    for (let i = 0; i < 8; i++) stats.push(0.25);
    expect(stats.fps).toBeCloseTo(4, 5);
    expect(stats.worst).toBeCloseTo(250, 5);
    stats.push(60);
    expect(stats.fps).toBeCloseTo(4, 5);
    expect(stats.worst).toBeCloseTo(250, 5);
  });

  it('reads zero before any frame', () => {
    const stats = new FrameStats();
    expect(stats.fps).toBe(0);
    expect(stats.worst).toBe(0);
  });

  it('formats the overlay, with the heap only when the browser reports it', () => {
    const lines = formatStats({ fps: 59.6, worst: 21.04, drawCalls: 262 });
    expect(lines).toEqual(['60 fps', 'worst 21.0 ms', '262 draw calls']);
    expect(formatStats({ fps: 30, worst: 40, drawCalls: 10, heap: 412.4 * 2 ** 20 })).toEqual(['30 fps', 'worst 40.0 ms', '10 draw calls', 'heap 412 MB']);
  });
});
