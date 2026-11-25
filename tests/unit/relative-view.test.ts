import { describe, expect, it } from 'vitest';
import { relativeViewProjection } from '../../src/engine/relative-view';

// Column-major 4×4 helpers in double precision.
const mul = (a: number[], b: number[]) => {
  const out = Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
};
const apply = (m: number[], p: number[]) => [0, 1, 2, 3].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r] * p[3]);
const perspective = (fov: number, aspect: number, n: number, f: number) => {
  const t = 1 / Math.tan(fov / 2);
  return [t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0];
};
// A camera's world transform: rotate about y by `yaw`, then x by `pitch`, at `pos`.
const world = (yaw: number, pitch: number, pos: number[]) => {
  const cy = Math.cos(yaw),
    sy = Math.sin(yaw),
    cp = Math.cos(pitch),
    sp = Math.sin(pitch);
  const ry = [cy, 0, -sy, 0, 0, 1, 0, 0, sy, 0, cy, 0, 0, 0, 0, 1];
  const rx = [1, 0, 0, 0, 0, cp, sp, 0, 0, -sp, cp, 0, 0, 0, 0, 1];
  const m = mul(ry, rx);
  m[12] = pos[0];
  m[13] = pos[1];
  m[14] = pos[2];
  return m;
};
const invertRigid = (m: number[]) => {
  const out = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, 0, 0, 0, 1];
  for (let r = 0; r < 3; r++) out[12 + r] = -(out[r] * m[12] + out[4 + r] * m[13] + out[8 + r] * m[14]);
  return out;
};

describe('camera-relative view-projection', () => {
  it('projects a point relative to the camera exactly as the full matrix projects the point', () => {
    const proj = perspective(1.05, 16 / 9, 0.3, 9500);
    for (const [yaw, pitch, pos] of [
      [0.3, -0.2, [-9500, 40, 2600]],
      [2.1, 0.4, [12, 3, -7]],
      [-1.2, 0, [6000, 300, 5000]],
    ] as [number, number, number[]][]) {
      const cam = world(yaw, pitch, pos);
      const full = mul(proj, invertRigid(cam));
      const rel = relativeViewProjection(proj, cam);
      for (const offset of [
        [1, 0, -20],
        [-300, 15, 40],
        [2, -1.5, 0.5],
      ]) {
        const p = [pos[0] + offset[0], pos[1] + offset[1], pos[2] + offset[2], 1];
        const a = apply(full, p);
        const b = apply(rel, [offset[0], offset[1], offset[2], 1]);
        for (let k = 0; k < 4; k++) expect(b[k]).toBeCloseTo(a[k], 6);
      }
    }
  });

  it('keeps every entry small however far the camera is from the origin', () => {
    const proj = perspective(1.05, 16 / 9, 0.3, 9500);
    const rel = relativeViewProjection(proj, world(0.7, -0.1, [-10800, 500, 6400]));
    for (const v of rel) expect(Math.abs(v)).toBeLessThan(5);
  });
});
