// Frozen creeks in winter (specs/48-seasons.md#where-it-freezes): the creek ribbons
// (`addStream` in src/world/road-mesh.ts) are ice wherever the creek shader draws them frozen,
// where the snow's share from height alone is over 0.1. Ice underfoot and under wheels, as the
// bay's is: you slip on it on foot, skate on it in skates, and tires find ice's grip.
import type { Point } from '../world/map';
import { heightShare } from './snow';

export const creekIceRules = {
  /** Half the creek ribbon's width (m): it's drawn 1.6 m wide. */
  half: 0.8,
  /** How far above the ground the ribbon is drawn (m): the shader judges the height there. */
  lift: 0.07,
  /** Frozen where the snow's share from height is over this (the shader's threshold). */
  share: 0.1,
  /** The lookup's cell (m). */
  cell: 20,
};

/** Where the creeks are frozen: a spatial hash of their segments. */
export class CreekIce {
  private readonly cells = new Map<number, number[]>();
  /** Segment ends, four numbers each: ax, az, bx, bz. */
  private readonly segs: number[] = [];

  constructor(
    streams: readonly (readonly Point[])[],
    private readonly terrain: { heightAt(x: number, z: number): number },
    /** Where the creeks keep running all winter: Redwood Creek through Muir Woods' sheltered canyon. */
    private readonly thaw: { x: number; z: number; radius: number } | null = null,
  ) {
    const { cell, half } = creekIceRules;
    for (const s of streams)
      for (let k = 1; k < s.length; k++) {
        const a = s[k - 1],
          b = s[k];
        const id = this.segs.length / 4;
        this.segs.push(a.x, a.z, b.x, b.z);
        const i0 = Math.floor((Math.min(a.x, b.x) - half) / cell),
          i1 = Math.floor((Math.max(a.x, b.x) + half) / cell);
        const j0 = Math.floor((Math.min(a.z, b.z) - half) / cell),
          j1 = Math.floor((Math.max(a.z, b.z) + half) / cell);
        for (let j = j0; j <= j1; j++)
          for (let i = i0; i <= i1; i++) {
            const key = cellKey(i, j);
            const list = this.cells.get(key);
            if (list) list.push(id);
            else this.cells.set(key, [id]);
          }
      }
  }

  /** True where (x, z) is on a creek high enough to freeze. */
  at(x: number, z: number) {
    const { cell, half, lift, share } = creekIceRules;
    const list = this.cells.get(cellKey(Math.floor(x / cell), Math.floor(z / cell)));
    if (!list) return false;
    if (this.thaw && Math.hypot(x - this.thaw.x, z - this.thaw.z) <= this.thaw.radius) return false;
    let on = false;
    for (const id of list) {
      const s = this.segs;
      const ax = s[id * 4],
        az = s[id * 4 + 1],
        dx = s[id * 4 + 2] - ax,
        dz = s[id * 4 + 3] - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(x - ax - dx * t, z - az - dz * t) <= half) {
        on = true;
        break;
      }
    }
    return on && heightShare(Math.max(this.terrain.heightAt(x, z), 0) + lift) > share;
  }
}

/** A cell's key: rows of 2^16 columns, offset so negative indexes stay distinct. */
const cellKey = (i: number, j: number) => (j + 32768) * 65536 + (i + 32768);
