import { expect, it } from 'vitest';
import type { AppBase } from 'playcanvas';
import { cloudRules, cloudShadows, cloudLayout } from '../../src/gameplay/cloud-shadows';
import { useCloudShadows } from '../../src/engine/meshes';

it('keeps the nearest projected ellipses in order, including ties, while reusing the output', () => {
  const all = cloudLayout({ minX: -5000, minZ: -3000, maxX: 4000, maxZ: 3000 });
  const buffer: number[] = [];
  const distances: number[] = [];
  const drift = { x: 326, z: -17 }, sun = { x: 0.43, y: 0.13, z: -0.26 };
  for (const clouds of [all, [all[1], { ...all[1], size: 10 }], [], all.slice(0, 60)]) {
    const eye = { x: 11, z: 5 };
    const expected = clouds.map(c => {
      const x = c.x + drift.x - sun.x / cloudRules.lowSun * c.y;
      const z = c.z + drift.z - sun.z / cloudRules.lowSun * c.y;
      return { d: Math.hypot(x - eye.x, z - eye.z), ellipse: [x, z, c.size * 1.2, c.size * 0.75] };
    }).sort((a, b) => a.d - b.d).slice(0, 16).flatMap(c => c.ellipse);
    const result = cloudShadows(clouds, drift, sun, eye, 16, buffer, distances);
    expect(result).toBe(buffer);
    expect(result).toEqual(expected);
  }
});

it('uploads inverse radii once per frame and leaves no phantom shadow on a short list', () => {
  const uploads = new Map<string, unknown>();
  const scope = { resolve: (key: string) => ({ setValue: (v: unknown) => uploads.set(key, v) }) };
  const send = useCloudShadows({ graphicsDevice: { scope } } as unknown as AppBase);
  send(0.2, [12, 23, 4, 8]);
  const data = uploads.get('uCloudShadow[0]') as Float32Array;
  expect(Array.from(data.slice(0, 4))).toEqual([12, 23, 0.25, 0.125]);
  expect(Math.abs(data[4] * data[6])).toBeGreaterThan(1);
  send(0.2, []);
  expect(uploads.get('uCloudShade')).toBe(0);
});
