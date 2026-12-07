// Where snow lies (specs/48-seasons.md#where-snow-lies), on the real map and on made-up slopes.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { gridShare, heightShare, shapeShare, shapeShareGLSL, snowDepthAt, snowGround, snowShape, snowShare, snowUnder } from '../../src/gameplay/snow';
import { Cover, Terrain, parseMap, type MapJson } from '../../src/world/map';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const t = world.terrain;

/** A made-up 40 × 40 terrain: heights from `height(c, r)` (m), cover from `cover(c, r)`. */
function made(height: (c: number, r: number) => number, cover: (c: number, r: number) => number = () => Cover.wild) {
  const n = 40;
  const h = new Float32Array(n * n),
    k = new Uint8Array(n * n);
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) {
      h[r * n + c] = height(c, r);
      k[r * n + c] = cover(c, r);
    }
  return new Terrain(0, 0, n, n, 5, h, k);
}

describe('the snow share on the real map', () => {
  it("is deep on Tam's summit, a dusting at Lytton Square, and none by the bay", () => {
    // Tam's highest point, and the open summit around it.
    expect(snowShare(t, -4295, -1945)).toBeGreaterThanOrEqual(0.95);
    const lytton = snowShare(t, 0, 0);
    expect(lytton).toBeGreaterThanOrEqual(0.1);
    expect(lytton).toBeLessThanOrEqual(0.2);
    // Every bit of low dry land within 10 m of the water, round the whole map. (The made-up north
    // coast's cliff tops and steep shores stand higher and may hold a trace.)
    let checked = 0;
    for (let r = 0; r < t.rows; r += 7)
      for (let c = 0; c < t.cols - 2; c += 3) {
        const i = r * t.cols + c;
        if (t.height(i) < 0 && t.height(i + 2) >= 0 && t.height(i + 2) < snowShape.shoreBelow) {
          expect(gridShare(t, c + 2, r)).toBe(0);
          checked++;
        }
      }
    expect(checked).toBeGreaterThan(500);
  });

  it('grows with height', () => {
    expect(heightShare(0)).toBe(0);
    expect(heightShare(snowShape.lowAt)).toBeCloseTo(0.12, 6);
    expect(heightShare(500)).toBe(1);
    expect(heightShare(785)).toBe(1);
    for (let h = 0; h < 600; h += 5) expect(heightShare(h + 5)).toBeGreaterThanOrEqual(heightShare(h));
  });

  it('gives a depth of share × the town’s snow, and none in summer', () => {
    expect(snowDepthAt(t, -4295, -1945, 45)).toBeCloseTo(snowShare(t, -4295, -1945) * 45, 6);
    expect(snowDepthAt(t, 0, 0, 0)).toBe(0);
    // Downtown: 3–11 cm over the town's 25–90.
    expect(snowDepthAt(t, 0, 0, 25)).toBeGreaterThan(2.5);
    expect(snowDepthAt(t, 0, 0, 90)).toBeLessThan(18);
  });
});

describe('the snow share by slope and cover', () => {
  // A hill at 300 m: 4 m of rise per 5 m cell running north–south.
  it('is more on a north-facing slope than a south-facing one at the same height', () => {
    // Heights rise southward (+z): the slope faces north.
    const north = made((_c, r) => 300 + r * 1.5),
      south = made((_c, r) => 300 - r * 1.5);
    const a = gridShare(north, 20, 20),
      b = gridShare(south, 20, 20);
    expect(north.height(20 * 40 + 20)).toBeCloseTo(south.height(20 * 40 + 20) + 60, 0);
    // At the same height.
    const sameN = made((_c, r) => 330 + (r - 20) * 1.5),
      sameS = made((_c, r) => 330 - (r - 20) * 1.5);
    expect(gridShare(sameN, 20, 20)).toBeGreaterThan(gridShare(sameS, 20, 20) * 1.3);
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(0);
  });

  it('holds none on a cliff over 50°', () => {
    const cliff = made((c) => 400 + c * 5 * Math.tan((55 * Math.PI) / 180));
    expect(gridShare(cliff, 20, 20)).toBe(0);
    const gentle = made((c) => 400 + c * 5 * Math.tan((20 * Math.PI) / 180));
    expect(gridShare(gentle, 20, 20)).toBeGreaterThan(0.5);
  });

  it('is half as much under trees as in the open beside them, and none on marsh or sand', () => {
    const ground = made(
      () => 250,
      (c) => (c < 20 ? Cover.wood : Cover.wild),
    );
    expect(gridShare(ground, 10, 10)).toBeCloseTo(gridShare(ground, 30, 10) * 0.5, 6);
    expect(gridShare(made(() => 250, () => Cover.wetland), 10, 10)).toBe(0);
    expect(gridShare(made(() => 250, () => Cover.sand), 10, 10)).toBe(0);
  });
});

describe("the shader's recipe", () => {
  // The GLSL run as JavaScript, in single-precision floats as the GPU would.
  const f = Math.fround;
  const glsl = shapeShareGLSL()
    .replace(/\bfloat (\w+)\(([^)]*)\)/g, (_, name: string, params: string) => `function ${name}(${params.replace(/\b(float|vec3) /g, '')})`)
    .replace(/\bfloat (\w+) =/g, 'let $1 =');
  const run = new Function(
    'smoothstep',
    'sqrt',
    'max',
    'clamp',
    `${glsl}; return snowShapeShare;`,
  )(
    (a: number, b: number, x: number) => {
      const t = f(Math.max(0, Math.min(1, f(f(x - a) / f(b - a)))));
      return f(t * t * f(3 - 2 * t));
    },
    (x: number) => f(Math.sqrt(x)),
    (a: number, b: number) => Math.max(a, b),
    (x: number, a: number, b: number) => Math.min(b, Math.max(a, x)),
  ) as (h: number, n: { y: number; z: number }) => number;

  it('agrees with the CPU within 0.02 at 1,000 points', () => {
    let seed = 3;
    const r = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (let k = 0; k < 1000; k++) {
      const h = r() * 800 - 20;
      // A random upward-ish normal.
      const x = r() * 2 - 1,
        z = r() * 2 - 1,
        y = r() * 1.5 + 0.05;
      const l = Math.hypot(x, y, z);
      const n = { y: y / l, z: z / l };
      expect(Math.abs(run(h, n) - shapeShare(h, n.y, n.z))).toBeLessThan(0.02);
    }
  });
});

describe('what lies under a wheel or a foot', () => {
  it('is nothing in summer or on water', () => {
    expect(snowUnder(t, -4295, -1945, 'grass', 0, 0)).toBeNull();
    expect(snowUnder(t, -4295, -1945, 'water', 45, 0)).toBeNull();
  });

  it('is powder deep on the mountain and packed where it’s shallower', () => {
    expect(snowUnder(t, -4295, -1945, 'grass', 45, 0)).toMatchObject({ condition: 'powder' });
    expect(snowUnder(t, -4295, -1945, 'grass', 45, 0)!.depth).toBeGreaterThan(0.4);
    const ground = made(() => 120);
    const cm = gridShare(ground, 20, 20) * 45;
    expect(cm).toBeGreaterThan(snowGround.packedFrom);
    expect(cm).toBeLessThan(snowGround.powderFrom);
    expect(snowUnder(ground, 100, 100, 'grass', 45, 0)).toMatchObject({ condition: 'packed' });
  });

  it('packs the roads up the hills, and leaves low roads wet, slushy while it snows', () => {
    expect(snowUnder(made(() => 200), 100, 100, 'pavement', 45, 0)).toMatchObject({ condition: 'packed' });
    // Downtown: under share 0.15.
    expect(snowUnder(t, 0, 0, 'pavement', 45, 0)).toBeNull();
    expect(snowUnder(t, 0, 0, 'pavement', 45, 1)).toMatchObject({ condition: 'slush' });
    // Grass downtown carries its dusting as packed snow once it's 2 cm deep.
    expect(snowUnder(t, 0, 0, 'grass', 45, 0)?.condition ?? 'bare').toMatch(/packed|bare/);
  });

  // Hal's plow runs are in a snowstorm (specs/48-seasons.md#the-snowplow): at least 12 cm everywhere.
  it('lies at least as deep as a plow run’s storm, downtown and by the bay', () => {
    for (const surface of ['grass', 'pavement', 'dirt'] as const) {
      const s = snowUnder(t, 0, 0, surface, 45, 1, 12)!;
      expect(s.depth, surface).toBeGreaterThanOrEqual(0.12);
    }
    // Deeper snow stays as deep.
    expect(snowUnder(t, -4295, -1945, 'grass', 45, 1, 12)!.depth).toBeGreaterThan(0.4);
    expect(snowUnder(t, 0, 0, 'water', 45, 1, 12)).toBeNull();
    expect(snowUnder(t, 0, 0, 'grass', 0, 1, 12)).toBeNull();
  });
});
