import type { SettingsStorage } from '../settings';
import type { Location } from './formula';
import { saveKeys } from './saves';

// Seconds, world position and yaw. Keep at most two packed paths. At 20 Hz
// a two-minute lap takes about 96 KiB. Thin unusually long laps as needed.
const stride = 5, capacity = 6000 * stride;
const key = saveKeys.formula.key;
const angle = (delta: number) => Math.atan2(Math.sin(delta), Math.cos(delta));

function read(storage?: SettingsStorage): number[] {
  try {
    const raw = storage?.getItem(key);
    if (!raw || raw.length > 600_000) return [];
    const record = JSON.parse(raw);
    const a = record.samples;
    if (record.version !== 1 || !Array.isArray(a) || a.length < 2 * stride ||
        a.length > capacity || a.length % stride || a[0] !== 0) return [];
    // Even at the director's maximum accepted speed a lap takes over 40 s.
    const finish = a.length - stride;
    if (a[finish] < 40 || Math.hypot(a[finish + 1] - a[1], a[finish + 3] - a[3]) > 21) return [];
    for (let i = 0; i < a.length; i += stride) {
      for (let j = 0; j < stride; j++) if (!Number.isFinite(a[i+j]) || Math.abs(a[i+j]) > 100000) return [];
      if (i) {
        const dt = a[i] - a[i-stride];
        if (dt <= 0 || Math.hypot(a[i+1] - a[i+1-stride], a[i+3] - a[i+3-stride]) > 110 * dt + 4) return [];
      }
    }
    return a;
  } catch {
    return [];
  }
}

export class PracticeGhost {
  private fastest: number[];
  private current: number[] = [];
  private interval = 0.05;

  constructor(private readonly storage?: SettingsStorage) {
    this.fastest = read(storage);
  }
  get best() {
    return this.fastest[this.fastest.length - stride] ?? 0;
  }
  private add(time: number, p: Location) {
    const a = this.current;
    if (a.length >= capacity) {
      for (let i = stride; i < capacity / 2; i += stride) a.copyWithin(i, 2 * i, 2 * i + stride);
      a.length = capacity / 2;
      this.interval *= 2;
    }
    a.push(time, Math.round(p.x * 1000) / 1000, Math.round(p.y * 1000) / 1000,
      Math.round(p.z * 1000) / 1000, Math.round(p.yaw * 10000) / 10000);
  }
  sample(time: number, p: Location) {
    const a = this.current;
    if (a.length && time - a[a.length - stride] >= this.interval - 1e-7) this.add(time, p);
  }
  /** Finish the previous lap and start the next with the very same line pose. */
  cross(before: Location, after: Location, fraction: number, duration: number, clean: boolean) {
    const p = {
      x: before.x + fraction * (after.x - before.x),
      y: before.y + fraction * (after.y - before.y),
      z: before.z + fraction * (after.z - before.z),
      yaw: before.yaw + fraction * angle(after.yaw - before.yaw),
    };
    if (clean && this.current.length && duration > 0 && (!this.best || duration < this.best - 1e-6)) {
      if (this.current[this.current.length - stride] === duration) this.current.length -= stride;
      this.add(duration, p);
      this.fastest = this.current;
      try {
        this.storage?.setItem(key, JSON.stringify({ version: 1, samples: this.fastest }));
      } catch {
        // Quota or private browsing. The lap is still available in this session.
      }
    }
    this.current = [];
    this.interval = 0.05;
    this.add(0, p);
  }
  at(time: number) {
    const a = this.fastest;
    if (!a.length || time < 0 || time >= this.best) return;
    let lo = 0, hi = a.length / stride - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (a[mid * stride] > time) hi = mid;
      else lo = mid;
    }
    const i = lo * stride, j = hi * stride;
    const dt = a[j] - a[i], f = (time - a[i]) / dt;
    const dx = a[j+1] - a[i+1], dz = a[j+3] - a[i+3];
    return {
      x: a[i+1] + f * dx, y: a[i+2] + f * (a[j+2] - a[i+2]), z: a[i+3] + f * dz,
      yaw: a[i+4] + f * angle(a[j+4] - a[i+4]),
    };
  }
}
