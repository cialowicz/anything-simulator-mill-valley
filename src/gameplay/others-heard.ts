// Other players' own sounds, worked out on each device from their pose as it's drawn
// (specs/31-multiplayer.md#hearing-each-other): their footsteps and swim strokes by how far they
// go, a splash as they go in, a thud as they land hard, a grunt each time they're hurt, and the
// crackle of an eye beam. Nothing more is sent for them. Pure, so tests can run it.
import type { FootPose } from '../net/presence';

export type OtherSound =
  | { k: 'step'; running: boolean }
  | { k: 'stroke' }
  | { k: 'splash'; strength: number }
  | { k: 'land'; strength: number }
  | { k: 'grunt' }
  | { k: 'beam' };

/** As your own: a step every 0.75 m walking and 1.15 m running (above 5 m/s), a stroke every 1.6 m. */
export const othersHeardRules = { walk: 0.75, run: 1.15, running: 5, stroke: 1.6, beam: 0.15, hardLanding: 7, jump: 8, gap: 1.5 };

interface Seen {
  x: number;
  z: number;
  time: number;
  air: boolean;
  swim: boolean;
  vy: number;
  /** How fast they were falling before reaching the water (m/s). */
  fall: number;
  hn?: number;
  step: number;
  stroke: number;
  beam: number;
}

export class OthersHeard {
  private readonly seen = new Map<string, Seen>();

  /** Player `id` drawn at `p` at `time` (s): what's heard of them since they were last drawn. */
  update(id: string, p: FootPose, time: number): OtherSound[] {
    const r = othersHeardRules;
    const last = this.seen.get(id);
    const now: Seen = { x: p.x, z: p.z, time, air: p.air, swim: p.swim, vy: p.vy, fall: p.swim ? 0 : Math.max(0, -p.vy), hn: p.hn, step: 0, stroke: 0, beam: -Infinity };
    this.seen.set(id, now);
    if (!last) return [];
    now.step = last.step;
    now.stroke = last.stroke;
    now.beam = last.beam;
    if (!p.swim) now.fall = Math.max(0, -p.vy);
    const out: OtherSound[] = [];
    // Hurt since last drawn: their count changed, or appeared (their first hurt of all).
    if (p.hn !== undefined && p.hn !== last.hn) out.push({ k: 'grunt' });
    if (p.bm && time - last.beam >= r.beam - 1e-9) {
      now.beam = time;
      out.push({ k: 'beam' });
    }
    const dt = time - last.time;
    const moved = Math.hypot(p.x - last.x, p.z - last.z);
    // Fast travel, or a long gap: no steps for the distance.
    if (dt <= 0 || dt > r.gap || moved > r.jump) return out;
    if (p.swim && !last.swim) out.push({ k: 'splash', strength: Math.min(1, last.fall / 10) });
    if (last.air && !p.air && !p.swim && -last.vy > r.hardLanding) out.push({ k: 'land', strength: Math.min(1, (-last.vy - r.hardLanding) / 10) });
    const speed = moved / dt;
    if (p.swim) {
      // At the surface only: under it, their strokes aren't heard.
      if (!p.dive && speed > 0.3 && (now.stroke += moved) >= r.stroke) {
        now.stroke = 0;
        out.push({ k: 'stroke' });
      }
      return out;
    }
    // On their feet, on the ground: not tumbling, riding a horse, flying or gliding.
    const walking = !p.air && p.tq === null && !p.hr && !p.fl && !p.gl && !(p.jp && p.jp[3]);
    if (walking && speed > 0.5) {
      const running = speed > r.running;
      if ((now.step += moved) >= (running ? r.run : r.walk)) {
        now.step = 0;
        out.push({ k: 'step', running });
      }
    }
    return out;
  }

  /** Forgets everyone but `ids`. */
  keep(ids: ReadonlySet<string>) {
    for (const id of this.seen.keys()) if (!ids.has(id)) this.seen.delete(id);
  }
}
