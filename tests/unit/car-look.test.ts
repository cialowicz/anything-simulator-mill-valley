import { describe, expect, it } from 'vitest';
import { finishes, lookCode, plateText, readLook, rims, stripeColors, stripes, takesLook, takesStripes, wheelPatterns, type CarLook } from '../../src/gameplay/car-look';
import { loadCar, saveCar, sanitizeCar } from '../../src/gameplay/your-car';
import { modelIds, specs, type CarSpec } from '../../src/gameplay/vehicles';
import { carModel } from '../../src/world/models';
import { closeCar } from '../../src/world/models/close-car';
import { dressCar } from '../../src/world/models/car-look';
import { painted, snowless } from '../../src/world/models/glass';
import type { ParkingSpot } from '../../src/gameplay/fleet';
import { testGame } from './helpers';

const full: CarLook = { wheels: 'deep', rim: 'gold', stripe: 'flames', stripeColor: 'red', plate: 'ZOOM 7', finish: 'chrome' };
const cars = modelIds.filter((id) => takesLook(specs[id]));

describe('a car’s look', () => {
  it('fits the shaped cars and trucks only, and stripes not the rally cars', () => {
    for (const id of ['sedan', 'maluch', 'pickup', 'sport', 'wrc'] as const) expect(takesLook(specs[id]), id).toBe(true);
    for (const id of ['bmx', 'scooter', 'bus', 'police', 'tank', 'rstron', 'webcar', 'formula', 'plane'] as const) expect(takesLook(specs[id]), id).toBe(false);
    expect(takesStripes(specs.wrc)).toBe(false);
    expect(takesStripes(specs.sedan)).toBe(true);
  });

  it('survives its code, every choice of it', () => {
    expect(lookCode(undefined)).toBe('');
    expect(lookCode({})).toBe('');
    expect(readLook(lookCode(full), specs.sedan)).toEqual(full);
    for (const wheels of wheelPatterns) for (const rim of rims) expect(readLook(lookCode({ wheels, rim }), specs.sedan)).toEqual({ wheels, rim });
    for (const stripe of stripes) for (const stripeColor of stripeColors) expect(readLook(lookCode({ stripe, stripeColor }), specs.sedan)).toEqual({ stripe, stripeColor });
    for (const finish of finishes) expect(readLook(lookCode({ finish }), specs.sedan)).toEqual({ finish });
    expect(readLook(lookCode({ plate: 'MV 1' }), specs.sedan)).toEqual({ plate: 'MV 1' });
  });

  it('drops what makes no sense', () => {
    for (const bad of [null, 5, '', '00000', '99999', '1111', 'constructor', '00000-', '00000-TOOLONG8', '00000-ab', '11111<b>']) expect(readLook(bad, specs.sedan), String(bad)).toBeUndefined();
    expect(readLook(lookCode(full), specs.bus)).toBeUndefined();
    expect(readLook(lookCode(full), specs.wrc)).toEqual({ wheels: 'deep', rim: 'gold', plate: 'ZOOM 7', finish: 'chrome' });
    expect(plateText(' my car!! 99999')).toBe('MY CAR');
    expect(plateText('<b>é')).toBe('B');
  });

  it('is remembered with your car', () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    saveCar(storage, { model: 'sedan', look: lookCode(full) });
    expect(loadCar(storage)).toEqual({ model: 'sedan', look: lookCode(full) });
    expect(sanitizeCar({ model: 'sedan', look: '99' })).toEqual({ model: 'sedan' });
    expect(sanitizeCar({ model: 'bmx', look: lookCode(full) })).toEqual({ model: 'bmx' });
  });
});

describe('dressing at a garage', () => {
  const spots: ParkingSpot[] = [
    { id: 'a', model: 'sedan', x: 0, z: 0, yaw: 0 },
    { id: 'b', model: 'bmx', x: 0, z: 60, yaw: 0 },
  ];
  it('changes one thing at a time, and takes it off again', () => {
    const game = testGame({}, spots);
    const e = game.entry('a')!;
    expect(game.fit(e, { look: { wheels: 'ten', rim: 'black' } })).toBe(true);
    expect(game.fit(e, { look: { finish: 'matte' } })).toBe(true);
    expect(e.look).toEqual({ wheels: 'ten', rim: 'black', finish: 'matte' });
    game.fit(e, { look: { wheels: undefined } });
    expect(e.look).toEqual({ finish: 'matte' });
    game.fit(e, { look: { finish: undefined } });
    expect(e.look).toBeUndefined();
    expect(game.fit(game.entry('b')!, { look: { finish: 'matte' } })).toBe(false);
  });

  it('gives a checker cab’s sides to one or the other', () => {
    const game = testGame({}, spots);
    const e = game.entry('a')!;
    game.fit(e, { look: { stripe: 'flames' } });
    game.fit(e, { badge: 'checker' });
    expect(e.look).toBeUndefined();
    game.fit(e, { look: { stripe: 'racing' } });
    expect(e.loadout!.badge).toBe('checker');
    game.fit(e, { look: { stripe: 'side' } });
    expect(e.loadout!.badge).toBe('taxi');
  });
});

describe('a dressed car’s model', () => {
  const build = (id: (typeof cars)[number], close: boolean, look: CarLook) => {
    const spec = specs[id] as CarSpec;
    const plain = carModel(spec);
    const model = close ? closeCar(spec, spec.paint, plain)! : plain;
    const before = model.body.vertexCount;
    return { spec, model, before, dressed: dressCar(model, spec, look, close) };
  };

  it('leaves a car as it came alone', () => {
    const { model, dressed, before } = build('sedan', false, {});
    expect(dressed.body.vertexCount).toBe(before);
    expect(dressed.wheel).toBe(model.wheel);
  });

  it('cuts stripes from painted panels, inside the car’s own bounds', () => {
    for (const id of cars.filter((c) => takesStripes(specs[c])))
      for (const close of [false, true])
        for (const stripe of stripes) {
          const { before, dressed } = build(id, close, { stripe, stripeColor: 'blue' });
          const { body } = dressed;
          const name = `${id} ${stripe} ${close ? 'close' : 'plain'}`;
          const added = body.vertexCount - before;
          expect(added, name).toBeGreaterThan(30);
          expect(added / 3, name).toBeLessThan(6500);
          let area = 0;
          const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
          for (let v = 0; v < before; v++) for (let k = 0; k < 3; k++) (box[k] = Math.min(box[k], body.positions[v * 3 + k])), (box[k + 3] = Math.max(box[k + 3], body.positions[v * 3 + k]));
          for (let v = before; v < body.vertexCount; v += 3) {
            const p = [0, 1, 2].map((i) => body.positions.slice((v + i) * 3, (v + i) * 3 + 3));
            for (let i = 0; i < 3; i++) {
              const alpha = body.colors[(v + i) * 4 + 3];
              expect(painted(alpha) && !snowless(alpha), name).toBe(true);
              for (let k = 0; k < 3; k++) expect(p[i][k] >= box[k] - 0.01 && p[i][k] <= box[k + 3] + 0.01, name).toBe(true);
              expect(Math.hypot(...body.normals.slice((v + i) * 3, (v + i) * 3 + 3)), name).toBeCloseTo(1, 2);
            }
            const [a, b, c] = p;
            const u = b.map((q, k) => q - a[k]),
              w = c.map((q, k) => q - a[k]);
            area += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
          }
          // Big enough to see from the chase camera.
          expect(area, name).toBeGreaterThan(stripe === 'side' ? 0.15 : 0.35);
        }
  });

  it('keeps the tire’s size on every pattern of wheel', () => {
    for (const id of cars)
      for (const wheels of wheelPatterns)
        for (const close of [false, true]) {
          const { model, dressed, spec } = build(id, close, { wheels, rim: 'gold' });
          const [was, now] = [model.wheel.bounds(), dressed.wheel.bounds()];
          const name = `${id} ${wheels}`;
          expect(now.max[1], name).toBeCloseTo(spec.wheelRadius, 2);
          expect(Math.abs(now.max[0] - was.max[0]), name).toBeLessThan(0.03);
          expect(dressed.wheel.triangleCount, name).toBeLessThan(1500);
        }
  });

  it('letters the rear plate, readable from behind', () => {
    const hidden: string[] = [];
    for (const id of cars)
      for (const close of [false, true]) {
        const { before, dressed } = build(id, close, { plate: 'WWWWWWW' });
        const { body } = dressed;
        const name = `${id} ${close ? 'close' : 'plain'}`;
        const at = dressed.plate;
        expect(at, name).toBeDefined();
        const xs: number[] = [],
          ys: number[] = [];
        for (let v = before; v < body.vertexCount; v++) {
          xs.push(body.positions[v * 3]);
          ys.push(body.positions[v * 3 + 1]);
          expect(body.normals[v * 3 + 2], name).toBeCloseTo(1, 3);
          expect(Math.abs(body.positions[v * 3 + 2] - at!.z), name).toBeLessThan(0.02);
        }
        expect(xs.length, name).toBeGreaterThan(200);
        expect(Math.max(...xs), name).toBeLessThanOrEqual(at!.w / 2 + 1e-6);
        expect(Math.min(...xs), name).toBeGreaterThanOrEqual(-at!.w / 2 - 1e-6);
        expect(Math.max(...ys) - Math.min(...ys), name).toBeLessThanOrEqual(at!.h + 1e-6);
        // Nothing of the car's own stands over any of it.
        let over = 0;
        const p = body.positions;
        for (let gx = -3; gx <= 3; gx++)
          for (let gy = -2; gy <= 2; gy++) {
            const [x, y] = [(gx / 6) * at!.w * 0.95 + 0.001, at!.y + (gy / 4) * at!.h * 0.95 + 0.0007];
            for (let i = 0; i < before * 9; i += 9) {
              if (i / 3 >= before) break;
              const d = (p[i + 4] - p[i + 7]) * (p[i] - p[i + 6]) + (p[i + 6] - p[i + 3]) * (p[i + 1] - p[i + 7]);
              if (Math.abs(d) < 1e-10) continue;
              const s = ((p[i + 4] - p[i + 7]) * (x - p[i + 6]) + (p[i + 6] - p[i + 3]) * (y - p[i + 7])) / d,
                t = ((p[i + 7] - p[i + 1]) * (x - p[i + 6]) + (p[i] - p[i + 6]) * (y - p[i + 7])) / d;
              if (s < 0 || t < 0 || s + t > 1) continue;
              if (s * p[i + 2] + t * p[i + 5] + (1 - s - t) * p[i + 8] > at!.z + 0.0051) {
                over++;
                break;
              }
            }
          }
        if (over) hidden.push(`${name}: ${over} of 35`);
      }
    expect(hidden).toEqual([]);
  });
});
