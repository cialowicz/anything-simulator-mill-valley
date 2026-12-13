// The ?stats overlay: frame rate, the slowest recent frame, draw calls and the heap, for
// judging how the game runs on a device such as an iPad. And the Frame rate setting's small
// counter, for players (specs/09-settings.md#other-settings).
import type { AppBase } from 'playcanvas';

/** A longer gap between frames than this, in seconds, is the tab having been in the background. */
const away = 2;

/** Frame times over the last second. */
export class FrameStats {
  private readonly frames: number[] = [];
  private total = 0;

  /** Adds a frame that took `dt` seconds. */
  push(dt: number) {
    if (dt > away) return;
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
  /** Bytes of JavaScript heap in use, where the browser reports it. */
  heap?: number;
}

export function formatStats(s: StatsReading): string[] {
  const lines = [
    `${Math.round(s.fps)} fps`,
    `worst ${s.worst.toFixed(1)} ms`,
    `${s.drawCalls} draw calls`,
  ];
  if (s.heap !== undefined) lines.push(`heap ${Math.round(s.heap / 2 ** 20)} MB`);
  return lines;
}

/**
 * Calls `show` twice a second with the last second's frames, until the function it returns is
 * called. Timed by `frameupdate`, in real time: `update`'s step is never over 100 ms, which
 * would read 10 fps however slow the game ran.
 */
function measureFrames(app: AppBase, show: (stats: FrameStats) => void): () => void {
  const stats = new FrameStats();
  let since = 0;
  const frame = (ms: number) => {
    stats.push(ms / 1000);
    since += ms;
    if (since < 500) return;
    since = 0;
    show(stats);
  };
  app.on('frameupdate', frame);
  return () => void app.off('frameupdate', frame);
}

/** The Frame rate setting's counter: call the function it returns to turn it on or off. */
export function frameRateCounter(app: AppBase): (on: boolean) => void {
  let hide: (() => void) | null = null;
  return (on) => {
    if (on === (hide !== null)) return;
    if (!on) {
      hide!();
      hide = null;
      return;
    }
    const counter = document.createElement('div');
    counter.id = 'fps';
    counter.setAttribute('aria-hidden', 'true');
    document.body.append(counter);
    const stop = measureFrames(app, (stats) => (counter.textContent = `${Math.round(stats.fps)} FPS`));
    hide = () => {
      stop();
      counter.remove();
    };
  };
}

/** Shows the overlay, refreshed twice a second. */
export function showFrameStats(app: AppBase) {
  const overlay = document.createElement('pre');
  overlay.id = 'stats';
  overlay.setAttribute('aria-hidden', 'true');
  document.body.append(overlay);
  measureFrames(app, (stats) => {
    const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    overlay.textContent = formatStats({
      fps: stats.fps,
      worst: stats.worst,
      drawCalls: app.stats.drawCalls.total,
      heap: memory?.usedJSHeapSize,
    }).join('\n');
  });
}
