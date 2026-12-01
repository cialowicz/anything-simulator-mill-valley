// The shared object core (docs/object-model-design.md): what every device works out the same
// way from an object's key and the shared clock — a hash, ambient calls, animation phase — and
// one-off events, kept by their owner for a while and played once on each device. Shared by the
// browser and the server: only erasable TypeScript, so Node runs it as is.

/** A number in [0, 1) from a key and a counter, the same on every device. */
export function hash01(key: string | number, n: number): number {
  // FNV-1a over the key's characters and the counter's bytes, then a final mix.
  let h = 0x811c9dc5;
  const s = String(key);
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  let c = n | 0;
  for (let i = 0; i < 4; i++, c >>>= 8) h = Math.imul(h ^ (c & 0xff), 0x01000193);
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * When object `key` makes an ambient call (a bark, a growl, a snort) in the time after `from`
 * up to `to`, on the shared clock: at most once each `period` s, with chance `chance`, at a
 * moment within the period set by the hash. The same on every device, however its frames fall.
 */
export function ambientCalls(key: string | number, from: number, to: number, period: number, chance: number): number[] {
  const out: number[] = [];
  if (!(to > from)) return out;
  for (let k = Math.floor(from / period); k * period <= to; k++) {
    if (hash01(key, 2 * k) >= chance) continue;
    const at = (k + hash01(key, 2 * k + 1)) * period;
    if (at > from && at <= to) out.push(at);
  }
  return out;
}

/** A sequence of numbers in [0, 1) from one `choice`, the same on every device: for a sound made of several random layers. */
export function seeded(choice: number) {
  let n = 0;
  return () => hash01(choice, n++);
}

/** An animation's phase (0–1) at `now`: from `seed` when the action began at `since`, at `rate` cycles a second. */
export function phaseAt(seed: number, since: number, now: number, rate: number) {
  const p = (seed + (now - since) * rate) % 1;
  return p < 0 ? p + 1 : p;
}

/** Something an object did once, at `t` on the shared clock: its kind `k`, number `i`, what `e`, and the owner's count `n`. */
export interface ObjectEvent {
  k: string;
  i: number;
  e: string;
  t: number;
  n: number;
  /** Where, to send it only to players near enough. */
  x?: number;
  z?: number;
  /** The player it happened to, if any (a bite). */
  p?: string;
}

/** The owner's events of the last `keep` seconds, numbered in order, to go out with every message until they're old. */
export class EventBuffer {
  private list: ObjectEvent[] = [];
  private count = 0;
  private readonly keep: number;

  constructor(keep = 0.5) {
    this.keep = keep;
  }

  push(k: string, i: number, e: string, t: number, at?: { x: number; z: number }, player?: string) {
    this.list.push({ k, i, e, t, n: ++this.count, ...(at ? { x: Math.round(at.x), z: Math.round(at.z) } : {}), ...(player ? { p: player } : {}) });
  }

  /** Those no older than `keep` at `now`. */
  recent(now: number) {
    while (this.list.length && now - this.list[0].t > this.keep) this.list.shift();
    return this.list.slice();
  }
}

/** Events heard on a device: each played once, when its time comes, and forgotten once too old to play. */
export class EventLog {
  private seen = new Map<string, number>();
  private waiting: ObjectEvent[] = [];
  private readonly stale: number;

  constructor(stale = 2) {
    this.stale = stale;
  }

  /** Events from a message; ones already heard are left out. */
  add(list: readonly ObjectEvent[]) {
    for (const e of list) {
      const id = `${e.k}:${e.i}:${e.n}`;
      if (this.seen.has(id)) continue;
      this.seen.set(id, e.t);
      this.waiting.push(e);
    }
  }

  /** Those whose time has come at `now`, in order; too old ones are dropped unplayed. */
  due(now: number): ObjectEvent[] {
    const out: ObjectEvent[] = [];
    this.waiting = this.waiting.filter((e) => {
      if (e.t > now) return true;
      if (now - e.t <= this.stale) out.push(e);
      return false;
    });
    for (const [id, t] of this.seen) if (now - t > this.stale * 2) this.seen.delete(id);
    return out.sort((a, b) => a.t - b.t || a.n - b.n);
  }
}
