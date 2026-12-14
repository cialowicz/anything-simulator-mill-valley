// Soft dark ovals on the ground under people, vehicles and animals, for graphics levels with no
// shadow map (Low, which iPads start on), so nothing seems to float (specs/35-graphics.md#ground-shadows).
// The engine draws them all as one mesh, multiplied onto the ground: white leaves it as it is.

/** Something to shade the ground under. */
export interface ShadowBlob {
  x: number;
  z: number;
  /** The ground's height under it. */
  ground: number;
  /** How far it is above that ground, m: the shadow fades as it rises. */
  above: number;
  /** Heading: forward is (−sin yaw, −cos yaw). */
  yaw: number;
  /** Its length along the heading and width across it, m. */
  length: number;
  width: number;
  /** Vehicle bodies need shade out to their wheel tracks. */
  vehicle?: boolean;
  /** The ground's rise per meter east (x) and south (z), when it slopes. */
  slope?: { x: number; z: number };
}

const segments = 12;

// Same fan and number of vertices. A fourth-power superellipse rounds the
// corners of a vehicle footprint without lengthening or widening its shadow.
const circle = Array.from({ length: segments }, (_, i) => {
  const angle = (i / segments) * Math.PI * 2;
  return { along: Math.cos(angle), across: Math.sin(angle) };
});
const corner = (n: number) => Math.sign(n) * Math.sqrt(Math.abs(n));
const vehicle = circle.map(({ along, across }) => ({ along: corner(along), across: corner(across) }));

export const shadowRules = {
  /** The most drawn at once; the nearest first. */
  max: 64,
  /** Points round each oval. */
  segments,
  /** Each oval's vertices: its middle, an inner ring and the rim. */
  vertsPerBlob: 1 + 2 * segments,
  /** Its triangles' indices: a fan to the inner ring, then a band out to the rim. */
  indicesPerBlob: segments * 9,
  /** How dark the middle is (the ground's brightness times this), and the inner ring. */
  middle: 0.42,
  ring: 0.68,
  /** The inner ring's share of the radius. */
  ringAt: 0.55,
  /** How much past the thing's own outline the shadow reaches, as a share of its size. */
  spread: 1.15,
  /** Height over the ground, m, and the depth layer that keeps it on top without flickering. */
  lift: 0.03,
  layer: 23, // Above the highest paint layer (22), even at a grazing angle.
  /** Gone by this height above the ground, m. */
  fadeHeight: 4,
  /** Only things within this distance of the camera get one, m. */
  range: 70,
};

/**
 * The vertex arrays for every shadow, the same size every frame so the buffer is reused, and
 * the triangles' indices, which never change.
 */
export class ShadowBuffer {
  readonly positions = new Float32Array(shadowRules.max * shadowRules.vertsPerBlob * 3);
  readonly normals = new Float32Array(shadowRules.max * shadowRules.vertsPerBlob * 3);
  readonly colors = new Uint8Array(shadowRules.max * shadowRules.vertsPerBlob * 4);
  readonly indices = new Uint16Array(shadowRules.max * shadowRules.indicesPerBlob);
  /** Vertices drawn this frame; the rest are gathered at one point. */
  used = 0;

  constructor() {
    const R = shadowRules;
    for (let i = 0; i < this.normals.length; i += 3) this.normals[i + 1] = 1;
    this.colors.fill(255);
    let n = 0;
    for (let b = 0; b < R.max; b++) {
      const base = b * R.vertsPerBlob;
      // Vertex 0 is the middle, 1…segments the inner ring, then the rim.
      const inner = (k: number) => base + 1 + (k % R.segments),
        rim = (k: number) => base + 1 + R.segments + (k % R.segments);
      for (let k = 0; k < R.segments; k++) {
        this.indices.set([base, inner(k + 1), inner(k)], n);
        this.indices.set([inner(k), inner(k + 1), rim(k + 1), inner(k), rim(k + 1), rim(k)], n + 3);
        n += 9;
      }
    }
  }

  /** Writes `blobs` (at most `shadowRules.max` of them) and gathers every vertex after them at one point. */
  fill(blobs: readonly ShadowBlob[]) {
    const R = shadowRules;
    const alpha = 255 - R.layer;
    let v = 0;
    const put = (x: number, y: number, z: number, shade: number) => {
      const p = v * 3,
        c = v * 4;
      this.positions[p] = x;
      this.positions[p + 1] = y;
      this.positions[p + 2] = z;
      const g = Math.round(255 * Math.max(0, Math.min(1, shade)));
      this.colors[c] = this.colors[c + 1] = this.colors[c + 2] = g;
      this.colors[c + 3] = alpha;
      v++;
    };
    for (let i = 0; i < blobs.length && v < R.max * R.vertsPerBlob; i++) {
      const b = blobs[i];
      // Lighter as it rises, gone at the fade height.
      const strength = 1 - Math.min(1, Math.max(0, b.above) / R.fadeHeight);
      if (strength <= 0) continue;
      const fx = -Math.sin(b.yaw),
        fz = -Math.cos(b.yaw);
      const a = (b.length / 2) * R.spread,
        w = (b.width / 2) * R.spread;
      const sx = b.slope?.x ?? 0,
        sz = b.slope?.z ?? 0;
      const y0 = b.ground + R.lift;
      const outline = b.vehicle ? vehicle : circle;
      const ring = (share: number, shade: number) => {
        for (let k = 0; k < R.segments; k++) {
          const along = outline[k].along * a * share,
            across = outline[k].across * w * share;
          // Right of forward is (−fz, fx).
          const dx = fx * along - fz * across,
            dz = fz * along + fx * across;
          put(b.x + dx, y0 + dx * sx + dz * sz, b.z + dz, shade);
        }
      };
      put(b.x, y0, b.z, 1 - (1 - R.middle) * strength);
      ring(b.vehicle ? 0.78 : R.ringAt, 1 - (1 - (b.vehicle ? 0.54 : R.ring)) * strength);
      ring(1, 1);
    }
    // The rest, last frame's included: all at one point, so their triangles have no area.
    this.positions.fill(0, v * 3, Math.max(this.used, v) * 3);
    this.used = v;
  }
}
