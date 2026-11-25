// The ?stats overlay: frame rate, the slowest recent frame, draw calls and the heap, for
// judging how the game runs on a device such as an iPad.
import type { AppBase } from 'playcanvas';

/** Frame times over the last second. */
export class FrameStats {
  private readonly frames: number[] = [];
  private total = 0;

  /** Adds a frame that took `dt` seconds. */
  push(dt: number) {
    this.frames.push(dt);
    this.total += dt;
    // Keep a second's worth, never dropping the newest frame.
    while (this.frames.length > 1 && this.total - this.frames[0] >= 1 - 1e-9) this.total -= this.frames.shift()!;
  }

  get fps() {
    return this.total > 0 ? this.frames.length / this.total : 0;
  }

  /** The slowest frame, in milliseconds. */
  get worst() {
    return this.frames.length ? Math.max(...this.frames) * 1000 : 0;
  }
}

export interface StatsReading {
  fps: number;
  /** Milliseconds. */
  worst: number;
  drawCalls: number;
  primitives: number;
  /** Bytes of JavaScript heap in use, where the browser reports it. */
  heap?: number;
}

export function formatStats(s: StatsReading): string[] {
  const lines = [
    `${Math.round(s.fps)} fps`,
    `worst ${s.worst.toFixed(1)} ms`,
    `${s.drawCalls} draw calls`,
    s.primitives >= 1000 ? `${Math.round(s.primitives / 1000)}k primitives` : `${s.primitives} primitives`,
  ];
  if (s.heap !== undefined) lines.push(`heap ${Math.round(s.heap / 2 ** 20)} MB`);
  return lines;
}

/** Shows the overlay, refreshed twice a second. */
export function showFrameStats(app: AppBase) {
  const overlay = document.createElement('pre');
  overlay.id = 'stats';
  overlay.setAttribute('aria-hidden', 'true');
  document.body.append(overlay);
  const stats = new FrameStats();
  let shown = 0;
  app.on('update', (dt: number) => {
    stats.push(dt);
    shown += dt;
    if (shown < 0.5) return;
    shown = 0;
    const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    overlay.textContent = formatStats({
      fps: stats.fps,
      worst: stats.worst,
      drawCalls: app.stats.drawCalls.total,
      primitives: app.stats.frame.primitives,
      heap: memory?.usedJSHeapSize,
    }).join('\n');
  });
}
