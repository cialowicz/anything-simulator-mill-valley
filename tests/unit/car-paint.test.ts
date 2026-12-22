// Shiny paint and glass on cars (specs/50-vehicle-silhouettes.md#paint-and-glass).
import { describe, expect, it } from 'vitest';
import { charredMaterial, depthLayerVS, lowPolyMaterial, seatMaterial, vehicleMaterial } from '../../src/engine/meshes';
import { specs, type CarSpec } from '../../src/gameplay/vehicles';
import { keepSnowOffGlass, painted, shinePaint, snowless } from '../../src/world/models/glass';
import { closeCar } from '../../src/world/models/close-car';
import { carModel } from '../../src/world/models/vehicles';
import { shattered, type Dent } from '../../src/gameplay/damage';
import { expectWellFormed } from './well-formed';

/** How much of a car's body area is marked as paint, and the colors marked and not. */
function marked(spec: CarSpec, paint = spec.paint) {
  const model = carModel(spec, paint);
  keepSnowOffGlass(model);
  shinePaint(model);
  const { colors, positions: p } = model.body;
  let on = 0,
    all = 0;
  const shiny = new Set<number>(),
    dull = new Set<number>();
  for (let v = 0; v < model.body.vertexCount; v += 3) {
    const [a, b] = [1, 2].map((k) => [0, 1, 2].map((i) => p[(v + k) * 3 + i] - p[v * 3 + i]));
    const area = Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]) / 2;
    all += area;
    for (let k = 0; k < 3; k++) {
      const o = (v + k) * 4;
      (painted(colors[o + 3]) ? shiny : dull).add((colors[o] << 16) | (colors[o + 1] << 8) | colors[o + 2]);
      expect(painted(colors[o + 3]) && snowless(colors[o + 3])).toBe(false);
    }
    if (painted(colors[v * 4 + 3])) on += area;
  }
  return { share: on / all, shiny, dull, model };
}

describe('shiny paint', () => {
  it('marks a car’s painted panels, whole faces at a time, and never its plastic, rubber or glass', () => {
    const charcoal = 0x303336,
      underbody = 0x2a2b2d;
    // The Golf's blue, and a black, a gray, a silver and a white one: colors near the trim's own.
    for (const paint of [specs.hatchback.paint!, 0x16181a, 0x808588, 0xc9ccd0, 0xf0efe9]) {
      const { share, shiny, dull } = marked(specs.hatchback as CarSpec, paint);
      expect(share, paint.toString(16)).toBeGreaterThan(0.25);
      expect(share, paint.toString(16)).toBeLessThan(0.75);
      // The mesh builder shades each color from 0.8 of itself at the bottom to 1.08 at the top.
      const near = (set: Set<number>, color: number) =>
        [...set].filter((c) => {
          const k = ((c >> 8) & 255) / ((color >> 8) & 255);
          return k > 0.79 && k < 1.09 && [16, 0].every((s) => Math.abs(((c >> s) & 255) - ((color >> s) & 255) * k) < 1.5);
        }).length;
      for (const c of [charcoal, underbody]) {
        expect(near(dull, c)).toBeGreaterThan(0);
        expect(near(shiny, c)).toBe(0);
      }
    }
  });

  it('finds as much paint on a white, black or red car as on one in its own color', () => {
    for (const spec of [specs.hatchback, specs.sedan, specs.suv, specs.wagon, specs.offroad, specs.compact] as CarSpec[]) {
      const own = marked(spec).share;
      for (const paint of [0xf3f1ea, 0x1d1f22, 0xc8312c]) expect(Math.abs(marked(spec, paint).share - own), `${spec.name} ${paint.toString(16)}`).toBeLessThan(0.12);
    }
  });

  it('marks them once however often it’s asked', () => {
    const { model } = marked(specs.sedan as CarSpec);
    const before = [...model.body.colors];
    shinePaint(model);
    expect(model.body.colors).toEqual(before);
  });

  it('takes both flags off the layer before the depth is pulled', () => {
    expect(depthLayerVS).toContain('float coat = step(63.5, layer - 128.0 * snowless);');
    expect(depthLayerVS).toContain('(layer - 128.0 * snowless - 64.0 * coat)');
  });

  it('reflects the game’s sky on High and Ultra alone, with no texture of its own, and not on soot', () => {
    const chunk = (m: ReturnType<typeof vehicleMaterial>, name: string) => m.getShaderChunks('glsl').get(name) as string | undefined;
    const shine = chunk(vehicleMaterial(), 'emissivePS')!;
    expect(shine).toContain('uPaintSky');
    expect(shine).toContain('uDetail.x > 0.5');
    // Snow lies over it.
    expect(shine).toContain('1.0 - snowLaid');
    expect(shine).not.toContain('sampler');
    expect(shine).toMatch(/^[\x00-\x7f]*$/);
    expect(chunk(vehicleMaterial(), 'glossPS')).toContain('uDetail.x > 0.5');
    expect(chunk(seatMaterial(), 'emissivePS')).toBe(shine);
    for (const m of [charredMaterial(), lowPolyMaterial()]) expect(chunk(m, 'emissivePS') ?? '').not.toContain('uPaintSky');
  });
});

describe('the close-up Golf', () => {
  const spec = specs.hatchback as CarSpec;
  const plain = carModel(spec),
    close = closeCar(spec, spec.paint, plain)!;

  it('is the only detailed car so far', () => {
    expect(close).not.toBeNull();
    expect(closeCar(specs.sedan as CarSpec, 0xffffff, carModel(specs.sedan as CarSpec))).toBeNull();
  });

  it('keeps the plain car’s size, mounts and seat', () => {
    const a = plain.body.bounds(),
      b = close.body.bounds();
    for (const k of [0, 1, 2]) {
      expect(Math.abs(a.min[k] - b.min[k]), `min ${k}`).toBeLessThan(0.03);
      expect(Math.abs(a.max[k] - b.max[k]), `max ${k}`).toBeLessThan(0.03);
    }
    expect(close.wheels).toBe(plain.wheels);
    expect(close.cockpit).toBe(plain.cockpit);
    const w = close.wheel.bounds(),
      pw = plain.wheel.bounds();
    for (const k of [0, 1, 2]) expect(w.max[k]).toBeCloseTo(pw.max[k], 2);
  });

  it('is well formed, detailed, and within its budget', () => {
    for (const m of [close.body, close.wheel, close.lamps!, close.brakes!]) expectWellFormed(m);
    expect(close.body.triangleCount).toBeGreaterThan(3000);
    expect(close.body.triangleCount).toBeLessThan(10_000);
    expect(close.wheel.triangleCount).toBeLessThan(1500);
  });

  it('has the same panes in the same order, so what breaks on one breaks on the other', () => {
    const at = (m: typeof plain) =>
      m.panes!.map((p) => {
        const c = [0, 0, 0];
        for (let v = p.start; v < p.end; v++) for (const k of [0, 1, 2]) c[k] += m.body.positions[v * 3 + k] / (p.end - p.start);
        return c;
      });
    expect(close.panes!.map((p) => p.kind)).toEqual(plain.panes!.map((p) => p.kind));
    at(close).forEach((c, i) => expect(Math.hypot(...c.map((v, k) => v - at(plain)[i][k])), `pane ${i}`).toBeLessThan(0.2));
    const shot = { point: [0.6, 1.1, 0.3], normal: [-1, 0, 0], depth: 0.06 } as Dent;
    expect(shattered(close.panes!, close.body.positions, shot, new Set())).toEqual(shattered(plain.panes!, plain.body.positions, shot, new Set()));
  });

  it('leaves the wheels their arches', () => {
    // No body face crosses the space a standing wheel fills.
    for (const w of close.wheels) {
      const p = close.body.positions;
      for (let v = 0; v < p.length; v += 3) {
        if (Math.abs(p[v]) < 0.66 || Math.sign(p[v]) !== Math.sign(w.position[0])) continue;
        expect(Math.hypot(p[v + 1] - w.position[1], p[v + 2] - w.position[2])).toBeGreaterThan(w.radius + 0.01);
      }
    }
  });
});
