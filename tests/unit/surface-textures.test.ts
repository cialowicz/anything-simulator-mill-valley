// The textures made in code and which one each surface wears (specs/35-graphics.md#surface-detail).
import { beforeAll, describe, expect, it } from 'vitest';
import {
  buildingTexture,
  groundTexture,
  propTexture,
  roadTexture,
  roofUV,
  surfaceTextures,
  textureLayers,
  textureNames,
  textureSize,
  treeTexture,
  wallUV,
} from '../../src/gameplay/surface-textures';

const rgb = (c: number): [number, number, number] => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];

describe('the textures', () => {
  let layers: Uint8Array[];
  beforeAll(() => {
    layers = textureLayers();
  });
  const n = textureSize;

  it('are 13 layers of 256 × 256, the same every time', () => {
    expect(n).toBe(256);
    expect(textureNames).toHaveLength(13);
    expect(layers).toHaveLength(13);
    for (const l of layers) expect(l).toHaveLength(n * n * 4);
    expect(textureLayers()[0]).toEqual(layers[0]);
  });

  it('average the same middle gray in each channel, so paint keeps its color from afar', () => {
    layers.forEach((l, k) => {
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let i = c; i < l.length; i += 4) sum += l[i];
        expect(Math.abs(sum / (n * n) / 127.5 - 1), `${textureNames[k]} channel ${c}`).toBeLessThan(0.01);
      }
    });
  });

  it('can be seen, without clipping to black or white', () => {
    layers.forEach((l, k) => {
      let sum = 0,
        clipped = 0;
      for (let i = 1; i < l.length; i += 4) {
        sum += (l[i] / 127.5 - 1) ** 2;
        if (l[i] === 0 || l[i] === 255) clipped++;
      }
      expect(Math.sqrt(sum / (n * n)), textureNames[k]).toBeGreaterThan(0.05);
      expect(Math.sqrt(sum / (n * n)), textureNames[k]).toBeLessThan(0.4);
      expect(clipped / (n * n), textureNames[k]).toBeLessThan(0.01);
    });
  });

  it('hold no broad light and dark patches, which would show their repeats across a field', () => {
    for (const name of ['grass', 'sand', 'asphalt', 'concrete', 'gravel', 'stucco', 'leaf', 'needle', 'rock'] as const) {
      const l = layers[textureNames.indexOf(name)];
      // 4 × 4 blocks of the tile, each a quarter of it across: all much the same.
      for (let k = 0; k < 16; k++) {
        let sum = 0;
        for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) sum += l[(((k >> 2) * 64 + y) * n + (k & 3) * 64 + x) * 4 + 1];
        expect(Math.abs(sum / 4096 / 127.5 - 1), `${name} ${k}`).toBeLessThan(0.03);
      }
    }
  });

  it('tile: the step across an edge is no bigger than the steps inside', () => {
    layers.forEach((l, k) => {
      const at = (x: number, y: number) => l[(y * n + x) * 4 + 1];
      const across = (x: number) => {
        let s = 0;
        for (let y = 0; y < n; y++) s += Math.abs(at(x, y) - at((x + 1) % n, y));
        return s / n;
      };
      const down = (y: number) => {
        let s = 0;
        for (let x = 0; x < n; x++) s += Math.abs(at(x, y) - at(x, (y + 1) % n));
        return s / n;
      };
      for (const step of [across, down]) {
        const inside = Math.max(...Array.from({ length: n - 1 }, (_, i) => step(i)));
        expect(step(n - 1), `${textureNames[k]} ${step.name}`).toBeLessThanOrEqual(inside * 1.1 + 1);
      }
    });
  });
});

describe('which texture a surface wears', () => {
  it('puts grass on greens and golds, and sand on pale and gray ground', () => {
    for (const c of [0xc6b26a, 0x8f9a55, 0x5d7d45, 0x86a85c, 0x203f34, 0xb8a46c, 0x8b9b6e]) expect(groundTexture(rgb(c)), c.toString(16)).toBe('grass');
    for (const c of [0xd8c9a1, 0xcdbf98, 0x9b968a, 0x868579, 0x6b5e48, 0x6f8c86, 0x5d8b96]) expect(groundTexture(rgb(c)), c.toString(16)).toBe('sand');
  });

  it('knows a road from a sidewalk, a trail, a lawn, a court and a pool', () => {
    for (const c of [0x5a5e61, 0x4b4f52, 0x676a6b, 0x4c5056]) expect(roadTexture(rgb(c), 0, 1), c.toString(16)).toBe('asphalt');
    for (const c of [0xc2bcae, 0xb4afa4, 0xa9a59c]) expect(roadTexture(rgb(c), 0, 1), c.toString(16)).toBe('concrete');
    for (const c of [0xb59c72, 0xc4ab84, 0xb98656, 0xb08a5a]) expect(roadTexture(rgb(c), 8, 1), c.toString(16)).toBe('sand');
    for (const c of [0x5f9a45, 0x6ea34f]) expect(roadTexture(rgb(c), 2, 1), c.toString(16)).toBe('grass');
    // Pools and painted courts stay plain, and so does road paint.
    for (const c of [0x4fb7c9, 0x6cc9d8, 0x3f7f5a]) expect(roadTexture(rgb(c), 0, 1), c.toString(16)).toBeNull();
    expect(roadTexture(rgb(0xe8e6df), 13, 1)).toBeNull();
    // Bridge railings stand: planks on trail bridges, concrete on roads.
    expect(roadTexture(rgb(0x8a6440), 0, 0)).toBe('plank');
    expect(roadTexture(rgb(0xb9b4a8), 0, 0)).toBe('concrete');
  });

  it('sides houses, stuccoes shops, shingles pitched roofs and gravels flat ones, leaving trim and soffits', () => {
    const wall = rgb(0xd9c3a0);
    expect(buildingTexture('siding', 0, 0, wall)).toBe('siding');
    expect(buildingTexture('stucco', 0, 0, wall)).toBe('stucco');
    for (const kind of ['siding', 'stucco'] as const) {
      expect(buildingTexture(kind, 0.85, 0, rgb(0x8c513f))).toBe('shingle');
      expect(buildingTexture(kind, 1, 0, rgb(0x8c8a85))).toBe('gravel');
      // A white windowsill isn't a roof.
      expect(buildingTexture(kind, 1, 0, rgb(0xf1ede2))).toBeNull();
      expect(buildingTexture(kind, -1, 0, wall)).toBeNull();
      for (const layer of [1, 4, 10, 130]) expect(buildingTexture(kind, 0, layer, wall)).toBeNull();
    }
  });

  it('gives trees leaves or needles, and bark', () => {
    for (const c of [0x5d7934, 0x618237, 0x7a9f8a, 0x587a35]) expect(treeTexture(rgb(c), false)).toBe('leaf');
    expect(treeTexture(rgb(0x36673b), true)).toBe('needle');
    for (const c of [0x694635, 0x5a4838, 0xc8bea8, 0x4a3a2d]) expect(treeTexture(rgb(c), c === 0x694635)).toBe('bark');
  });

  it('planks brown props and leaves painted, metal and glass ones plain', () => {
    for (const c of [0xa8794a, 0x6d5038, 0x8f6a48, 0x4b3524, 0x5a4a3a]) expect(propTexture(rgb(c), 0), c.toString(16)).toBe('plank');
    for (const c of [0xbab6ad, 0x7d776b, 0x9c978c]) expect(propTexture(rgb(c), 0), c.toString(16)).toBe('concrete');
    for (const c of [0xf4f1ea, 0xb04a3a, 0xe8732c, 0x2b5fa8, 0x9aa0a4, 0x3f4a46, 0x2c2e30, 0xe9dfc6, 0xf3c86a]) expect(propTexture(rgb(c), 0), c.toString(16)).toBeNull();
    // Glass is flagged 128 layers up.
    expect(propTexture(rgb(0xa8794a), 128)).toBeNull();
  });
});

describe('how a texture is laid', () => {
  it('runs a siding board every 20 cm up a wall', () => {
    expect(surfaceTextures.siding.meters / surfaceTextures.siding.rows).toBeCloseTo(0.2, 9);
    const at = (y: number) => wallUV([3, y, 4], [1, 0, 0], 'siding')[1] * surfaceTextures.siding.rows;
    expect(Math.abs(at(5) - at(4))).toBeCloseTo(5, 6);
  });

  it('lays shingle courses 33 cm apart along the slope, whatever the pitch', () => {
    for (const pitch of [22, 35]) {
      const a = (pitch * Math.PI) / 180;
      const n: [number, number, number] = [0, Math.cos(a), Math.sin(a)];
      const at = (along: number) => roofUV([7, 5 + along * Math.sin(a), -along * Math.cos(a)], n)[1] * surfaceTextures.shingle.rows;
      expect(Math.abs(at(3.3) - at(0))).toBeCloseTo(10, 6);
    }
  });
});
