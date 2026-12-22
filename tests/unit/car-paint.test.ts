// Shiny paint and glass on cars (specs/50-vehicle-silhouettes.md#paint-and-glass).
import { describe, expect, it } from 'vitest';
import { charredMaterial, depthLayerVS, lowPolyMaterial, seatMaterial, vehicleMaterial } from '../../src/engine/meshes';
import { specs, type CarSpec } from '../../src/gameplay/vehicles';
import { keepSnowOffGlass, painted, shinePaint, snowless } from '../../src/world/models/glass';
import { exhaustTips } from '../../src/world/models/rally-cars';
import { closeCar, hasCloseBody } from '../../src/world/models/close-car';
import { hasTruckBody } from '../../src/world/models/close-trucks';
import { carModel, shapeStyles } from '../../src/world/models/vehicles';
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

describe('close-up cars', () => {
  const styles = ['compact', 'coupe', 'grpb', 'hatchback', 'maluch', 'minivan', 'nightcar', 'offroad', 'pickup', 'police', 'rs6', 'sedan', 'sport', 'suv', 'wagon', 'wrc'];
  const cars = Object.values(specs).filter((s): s is CarSpec => s.kind === 'car' && Object.hasOwn(shapeStyles, s.style) && !s.formula);

  it('cover every car built from a shape, and the trucks', () => {
    expect([...new Set(cars.map((s) => s.style))].sort()).toEqual(styles);
    for (const spec of Object.values(specs)) if (spec.kind === 'car') expect(hasCloseBody(spec), spec.name).toBe(cars.includes(spec) || hasTruckBody(spec));
  });

  it('end the rally cars’ pipes where the exhaust’s flames start', () => {
    for (const id of ['grpb', 'wrc'] as const) {
      const spec = Object.values(specs).find((s): s is CarSpec => s.kind === 'car' && s.style === id)!,
        p = closeCar(spec, spec.paint, carModel(spec))!.body.positions,
        [x, y, z] = exhaustTips[id];
      let near = Infinity;
      for (let v = 0; v < p.length; v += 3) if (Math.abs(p[v + 2] - z) < 0.003) near = Math.min(near, Math.abs(Math.hypot(p[v] - x, p[v + 1] - y) - 0.06));
      expect(near, id).toBeLessThan(0.02);
    }
  });

  it('leave a car in the park’s markings its plain body', () => {
    const spec = specs.suv as CarSpec,
      plain = carModel(spec);
    expect(closeCar(spec, spec.paint, { ...plain, paint: undefined })).toBeNull();
  });

  describe.each(cars.map((s) => [s.name, s] as const))('%s', (_, spec) => {
    const plain = carModel(spec),
      close = closeCar(spec, spec.paint, plain)!;

    it('keeps the plain car’s size, mounts and seat', () => {
      const a = plain.body.bounds(),
        b = close.body.bounds();
      for (const k of [0, 1, 2]) {
        // The plain body's lowest part is its wheels' wells, which these don't have to match.
        expect(Math.abs(a.min[k] - b.min[k]), `min ${k}`).toBeLessThan(k === 1 ? 0.06 : 0.03);
        expect(Math.abs(a.max[k] - b.max[k]), `max ${k}`).toBeLessThan(0.03);
      }
      for (const part of ['wheels', 'cockpit', 'halos', 'beacons', 'beam'] as const) expect(close[part], part).toBe(plain[part]);
      const w = close.wheel.bounds(),
        pw = plain.wheel.bounds();
      // The tire's own size, and no wider than a flatter hub makes it.
      for (const k of [1, 2]) expect(w.max[k]).toBeCloseTo(pw.max[k], 2);
      expect(Math.abs(w.max[0] - pw.max[0])).toBeLessThan(0.02);
    });

    it('is well formed, detailed, and within its budget', () => {
      for (const m of [close.body, close.wheel, close.lamps!, close.brakes!]) expectWellFormed(m);
      expect(close.body.triangleCount).toBeGreaterThan(3000);
      expect(close.body.triangleCount).toBeLessThan(10_000);
      expect(close.wheel.triangleCount).toBeLessThan(1500);
    });

    it('is the same on both sides', () => {
      const b = close.body.bounds();
      expect(b.min[0]).toBeCloseTo(-b.max[0], 2);
    });

    it('lights the lamps where the plain car’s are', () => {
      for (const part of ['lamps', 'brakes'] as const) {
        const [a, b] = [plain[part]!.bounds(), close[part]!.bounds()];
        for (const k of [0, 1, 2]) {
          // Lamps that wrap round a corner reach further up the side.
          expect(Math.abs(a.min[k] - b.min[k]), `${part} min ${k}`).toBeLessThan(k === 2 && part === 'brakes' ? 0.55 : 0.3);
          expect(Math.abs(a.max[k] - b.max[k]), `${part} max ${k}`).toBeLessThan(0.3);
        }
      }
    });

    it('lights its reversing lamps ahead of its brake lamps, inside the tail', () => {
      if (!close.reversing) return;
      expectWellFormed(close.reversing);
      const [r, b] = [close.reversing.bounds(), close.brakes!.bounds()];
      expect(r.min[0]).toBeCloseTo(-r.max[0], 5);
      expect(r.max[0]).toBeLessThan(b.max[0] + 0.01);
      expect(r.max[2]).toBeGreaterThan(b.max[2] - 0.15);
    });

    it('has the same panes in the same order, so what breaks on one breaks on the other', () => {
      const at = (m: typeof plain) =>
        m.panes!.map((p) => {
          const min = [9, 9, 9],
            max = [-9, -9, -9];
          for (let v = p.start; v < p.end; v++)
            for (const k of [0, 1, 2]) {
              min[k] = Math.min(min[k], m.body.positions[v * 3 + k]);
              max[k] = Math.max(max[k], m.body.positions[v * 3 + k]);
            }
          return min.map((v, k) => (v + max[k]) / 2);
        });
      expect(close.panes!.map((p) => p.kind)).toEqual(plain.panes!.map((p) => p.kind));
      const was = at(plain);
      at(close).forEach((c, i) => expect(Math.hypot(...c.map((v, k) => v - was[i][k])), `pane ${i}`).toBeLessThan(0.2));
      // Shots into the first door's window and the windshield.
      for (const i of [close.panes!.length - 1, 0]) {
        const shot = { point: was[i], normal: i ? [-1, 0, 0] : [0, 0, 1], depth: 0.06 } as Dent;
        expect(shattered(close.panes!, close.body.positions, shot, new Set())).toEqual(shattered(plain.panes!, plain.body.positions, shot, new Set()));
      }
    });

    it('covers none of its windows', () => {
      // Looking straight in at points over each pane, nothing much lies before the glass but trim round its edge.
      const { positions: p, colors: c } = close.body;
      const covered: string[] = [];
      close.panes!.forEach((pane, i) => {
        const middle = Array.from({ length: pane.end - pane.start }, (_, k) => p[(pane.start + k) * 3]).reduce((t, x) => t + x, 0) / (pane.end - pane.start);
        const side = Math.abs(middle) > 0.1;
        const [u, d] = side ? [2, 0] : [0, 2];
        const tris = (from: number, to: number) => Array.from({ length: (to - from) / 3 }, (_, k) => from + k * 3);
        const depth = (v: number, x: number, y: number) => {
          const [ax, ay, bx, by, cx, cy] = [p[v * 3 + u], p[v * 3 + 1], p[v * 3 + 3 + u], p[v * 3 + 4], p[v * 3 + 6 + u], p[v * 3 + 7]];
          const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
          if (Math.abs(area) < 1e-9) return null;
          const s = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area,
            t = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area;
          return s < 0 || t < 0 || s + t > 1 ? null : p[v * 3 + d] + s * (p[v * 3 + 3 + d] - p[v * 3 + d]) + t * (p[v * 3 + 6 + d] - p[v * 3 + d]);
        };
        const glass = tris(pane.start, pane.end);
        const out = Math.sign(glass.reduce((t, v) => t + p[v * 3 + d], 0)) || 1;
        let [seen, hidden] = [0, 0];
        for (const v of glass) {
          const [x, y] = [u, 1].map((k) => (p[v * 3 + k] + p[v * 3 + 3 + k] + p[v * 3 + 6 + k]) / 3);
          const size = Math.abs((p[v * 3 + 3 + u] - p[v * 3 + u]) * (p[v * 3 + 7] - p[v * 3 + 1]) - (p[v * 3 + 6 + u] - p[v * 3 + u]) * (p[v * 3 + 4] - p[v * 3 + 1]));
          const at = depth(v, x, y);
          if (at === null) continue;
          seen += size;
          // Within a few centimeters ahead of it, in the body's paint (mirrors and wings stand further off).
          for (const w of tris(0, p.length / 3)) {
            if ((w >= pane.start && w < pane.end) || (255 - c[w * 4 + 3]) % 128 < 64) continue;
            const q = depth(w, x, y);
            if (q !== null && (q - at) * out > 0 && (q - at) * out < 0.04) {
              hidden += size;
              break;
            }
          }
        }
        if (hidden > seen * 0.02) covered.push(`${pane.kind} ${i}: ${((hidden / seen) * 100).toFixed(0)}%`);
      });
      expect(covered).toEqual([]);
    });

    it('leaves the wheels their arches', () => {
      // No body face crosses the space a standing wheel fills, from its inner face out.
      for (const w of close.wheels) {
        const p = close.body.positions;
        const inner = Math.abs(w.position[0]) - spec.wheelWidth / 2;
        for (let v = 0; v < p.length; v += 3) {
          if (Math.abs(p[v]) < inner || Math.sign(p[v]) !== Math.sign(w.position[0])) continue;
          expect(Math.hypot(p[v + 1] - w.position[1], p[v + 2] - w.position[2])).toBeGreaterThan(w.radius + 0.005);
        }
      }
    });

    it('takes its paint', () => {
      const other = closeCar(spec, 0x2f8f4e, carModel(spec, 0x2f8f4e))!;
      expect(other.body.vertexCount).toBe(close.body.vertexCount);
      expect(other.body.colors).not.toEqual(close.body.colors);
    });
  });
});
