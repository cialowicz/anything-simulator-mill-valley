// Where grass tufts grow (specs/35-graphics.md#grass-tufts): anywhere the ground underfoot is bare
// grass, clear of roads, buildings, pitches and playgrounds, each in the color of the ground it
// stands in. Worked out a square at a time as the camera comes near.
import type { Season } from '../net/town-clock';
import { MeshData, type Vec3 } from './lowpoly';
import { Cover, type MillValley, type Point } from './map';
import type { ParkLayout } from './parks';
import { groundColor, groundColorAt, settledness } from './terrain-mesh';
import { latticeNoise } from '../gameplay/surface-detail';

export const tuftRules = {
  /** One tuft to a square this wide, m; squares are worked out `patch` of them across. */
  cell: 0.62,
  patch: 8,
  /** Tufts shrink away between these distances from the camera, m. */
  fadeFrom: 13,
  fadeTo: 24,
  /** Mown grass and wild, m. */
  lawn: [0.09, 0.16] as const,
  wild: [0.15, 0.3] as const,
  /** Steepest slope they grow on: the ground normal's y. */
  steep: 0.62,
  /** Snow this deep buries them, cm. */
  buried: 14,
};

/** Numbers kept for each tuft: x, y, z, yaw, height, the ground's normal (x, y, z) and its color (r, g, b, 0-1). */
export const tuftStride = 11;

/** Repeatable 0-1 value for a square and a salt. */
function hash(a: number, b: number, salt: number) {
  let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(salt, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const inRing = (ring: readonly Point[], x: number, z: number) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++)
    if (ring[i].z > z !== ring[j].z > z && x < ((ring[j].x - ring[i].x) * (z - ring[i].z)) / (ring[j].z - ring[i].z) + ring[i].x) inside = !inside;
  return inside;
};

export class TuftField {
  private readonly bare: { ring: readonly Point[]; minX: number; maxX: number; minZ: number; maxZ: number }[];
  private colors = new Map<number, number>();
  private season: Season = 'summer';

  constructor(
    private readonly world: MillValley,
    parks: Pick<ParkLayout, 'pitches' | 'playgrounds'>,
  ) {
    this.bare = [...parks.pitches, ...parks.playgrounds].map(({ ring }) => ({
      ring,
      minX: Math.min(...ring.map((p) => p.x)),
      maxX: Math.max(...ring.map((p) => p.x)),
      minZ: Math.min(...ring.map((p) => p.z)),
      maxZ: Math.max(...ring.map((p) => p.z)),
    }));
  }

  setSeason(season: Season) {
    if (season === this.season) return;
    this.season = season;
    this.colors.clear();
  }

  /** A terrain corner's color, 0xrrggbb. */
  private corner(c: number, r: number) {
    const t = this.world.terrain;
    const key = r * t.cols + c;
    let color = this.colors.get(key);
    if (color === undefined) {
      if (this.colors.size > 20000) this.colors.clear();
      this.colors.set(key, (color = groundColor(t, c, r, this.season) as number));
    }
    return color;
  }

  /** The tufts in patch (px, pz), `tuftStride` numbers each. */
  patch(px: number, pz: number) {
    const { cell, patch, lawn, wild, steep } = tuftRules;
    const w = this.world,
      t = w.terrain;
    const out: number[] = [];
    const size = cell * patch;
    const corner = (c: number, r: number) => this.corner(c, r);
    // Unmapped ground among the houses is mown too.
    const settled = settledness(t, Math.round(((px + 0.5) * size - t.minX) / t.cell), Math.round(((pz + 0.5) * size - t.minZ) / t.cell)) > 0.5;
    const near = this.bare.filter((b) => (px + 1) * size > b.minX && px * size < b.maxX && (pz + 1) * size > b.minZ && pz * size < b.maxZ);
    for (let i = 0; i < patch; i++)
      for (let j = 0; j < patch; j++) {
        const cx = px * patch + i,
          cz = pz * patch + j;
        const x = (cx + 0.1 + hash(cx, cz, 1) * 0.8) * cell,
          z = (cz + 0.1 + hash(cx, cz, 2) * 0.8) * cell;
        const y = t.heightAt(x, z);
        if (y < 0.6) continue;
        const cover = t.coverAt(x, z) & 15;
        if (cover === Cover.sand || cover === Cover.rock || cover === Cover.water || cover === Cover.wetland) continue;
        const ground = w.ground(x, z, y + 0.4);
        // On the ground itself: no road, deck, dock, apron or ice there.
        if (ground.surface !== 'grass' || Math.abs(ground.y - y) > 0.01 || ground.normal.y < steep) continue;
        if (near.some((b) => inRing(b.ring, x, z)) || w.buildingNear(x, z, 0.12)) continue;
        const rgb = groundColorAt(t, x, z, corner);
        if (!rgb) continue;
        // Bare earth and leaf litter grow none.
        if (rgb[1] < rgb[0] * 0.74 || rgb[1] < rgb[2] * 1.08) continue;
        const unkempt = cover === Cover.scrub || cover === Cover.wood || (cover === Cover.wild && !settled);
        const [low, high] = unkempt ? wild : lawn;
        // Wild grass grows in drifts, thin between them.
        if (unkempt && hash(cx, cz, 5) > 0.25 + 1.5 * latticeNoise(x / 2.4, z / 2.4)) continue;
        out.push(x, y - 0.01, z, hash(cx, cz, 3) * Math.PI * 2, low + (high - low) * hash(cx, cz, 4), ground.normal.x, ground.normal.y, ground.normal.z, rgb[0], rgb[1], rgb[2]);
      }
    return new Float32Array(out);
  }
}

/**
 * A tuft 1 m tall and about 0.7 m across before it's scaled: blades leaning out from a scatter of
 * roots. Each corner's green is how far up it stands.
 */
export function tuftModel() {
  const m = new MeshData();
  const blades = 11;
  for (let k = 0; k < blades; k++) {
    const a = (k / blades) * Math.PI * 2 + hash(k, 1, 1) * 0.8,
      r = 0.05 + 0.27 * hash(k, 2, 1);
    const x = Math.cos(a) * r,
      z = Math.sin(a) * r;
    const turn = hash(k, 3, 1) * Math.PI,
      half = 0.026 + 0.014 * hash(k, 4, 1);
    const lean = 0.05 + 0.13 * hash(k, 5, 1),
      tall = 0.6 + 0.4 * hash(k, 6, 1);
    const root = (s: number): Vec3 => [x + Math.cos(turn) * half * s, 0, z + Math.sin(turn) * half * s];
    m.polygon([root(-1), root(1), [x + Math.cos(a) * lean, tall, z + Math.sin(a) * lean]], [0xff0000, 0xff0000, 0xffff00]);
  }
  // Lit as the ground it stands in is, not as its blades face.
  for (let v = 0; v < m.vertexCount; v++) m.normals.splice(v * 3, 3, 0, 1, 0);
  return m;
}
