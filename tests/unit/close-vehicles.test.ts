// The detailed bodies of the vehicles that aren't cars (specs/50-vehicle-silhouettes.md#other-vehicles-up-close).
import { describe, expect, it } from 'vitest';
import { specs, type CarSpec, type ModelId } from '../../src/gameplay/vehicles';
import type { MeshData, Vec3 } from '../../src/world/lowpoly';
import { closeCar } from '../../src/world/models/close-car';
import { hasTruckBody } from '../../src/world/models/close-trucks';
import { isGlass, painted, snowless } from '../../src/world/models/glass';
import { parkPaint } from '../../src/world/models/liveries';
import type { VehicleModel } from '../../src/world/models/types';
import { carModel } from '../../src/world/models/vehicles';
import { expectWellFormed } from './well-formed';

const trucks: ModelId[] = ['fireEngine', 'wildland', 'bus', 'schoolBus'];

/** Every mesh of a model that a close body may bring its own of. */
function meshes(m: VehicleModel): [string, MeshData][] {
  const all: [string, MeshData | undefined][] = [
    ['body', m.body],
    ['wheel', m.wheel],
    ['lamps', m.lamps],
    ['brakes', m.brakes],
    ['red', m.beacons?.red],
    ['blue', m.beacons?.blue],
    ['turret', m.turret?.mesh],
    ['gun', m.turret?.gun.mesh],
  ];
  return all.filter((p): p is [string, MeshData] => !!p[1]?.vertexCount);
}

/** Triangles of `m` that a line from `a` to `b` goes through. */
function hits(m: MeshData, a: Vec3, b: Vec3) {
  const p = m.positions,
    out: number[] = [];
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  for (let i = 0; i < p.length; i += 9) {
    const e1 = [p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]],
      e2 = [p[i + 6] - p[i], p[i + 7] - p[i + 1], p[i + 8] - p[i + 2]];
    const h = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
    const det = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2];
    if (Math.abs(det) < 1e-9) continue;
    const s = [a[0] - p[i], a[1] - p[i + 1], a[2] - p[i + 2]];
    const u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / det;
    const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
    const v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det;
    const t = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det;
    if (u >= 0 && v >= 0 && u + v <= 1 && t > 0 && t < 1) out.push(i / 9);
  }
  return out;
}

describe('close-up trucks and buses', () => {
  it('cover these and no others', () => {
    for (const [id, spec] of Object.entries(specs)) if (spec.kind === 'car') expect(hasTruckBody(spec), id).toBe(trucks.includes(id as ModelId));
  });

  it.each([parkPaint.tour, parkPaint.ranger])('leave the park\u2019s markings %i on the plain body', (paint) => {
    const spec = specs.fireEngine as CarSpec;
    expect(closeCar(spec, paint, carModel(spec, paint))).toBeNull();
    expect(carModel(spec, paint).paint).toBeUndefined();
  });

  describe.each(trucks)('%s', (id) => {
    const spec = specs[id] as CarSpec,
      plain = carModel(spec),
      close = closeCar(spec, spec.paint, plain)!;

    it('keeps the plain one\u2019s size, mounts and moving parts', () => {
      const [a, b] = [plain.body.bounds(), close.body.bounds()];
      for (const k of [0, 1, 2]) {
        // The plain body's lowest part is its wheels' wells or its chassis; mud flaps hang lower.
        if (k !== 1) expect(Math.abs(a.min[k] - b.min[k]), `min ${k}`).toBeLessThan(0.05);
        expect(Math.abs(a.max[k] - b.max[k]), `max ${k}`).toBeLessThan(0.07);
      }
      expect(b.min[1]).toBeGreaterThan(0.15);
      for (const part of ['wheels', 'halos', 'beam', 'cockpit'] as const) expect(close[part], part).toBe(plain[part]);
      expect(!!close.beacons).toBe(!!plain.beacons);
      expect(close.turret?.ring).toEqual(plain.turret?.ring);
      expect(close.turret?.gun.pivot).toEqual(plain.turret?.gun.pivot);
      const [w, pw] = [close.wheel.bounds(), plain.wheel.bounds()];
      for (const k of [1, 2]) expect(w.max[k]).toBeCloseTo(pw.max[k], 2);
      expect(Math.abs(w.max[0] - pw.max[0])).toBeLessThan(0.02);
    });

    it('is well formed, detailed, and within its budget', () => {
      for (const [name, m] of meshes(close)) expectWellFormed(m, name);
      expect(close.body.triangleCount).toBeGreaterThan(6000);
      expect(close.body.triangleCount).toBeLessThan(14_000);
      expect(close.wheel.triangleCount).toBeLessThan(1500);
      for (const [name, m] of meshes(close).slice(4)) expect(m.triangleCount, name).toBeLessThan(1500);
    });

    it('ends its water cannon where the plain one\u2019s does', () => {
      if (!plain.turret) return;
      expect(close.turret!.gun.mesh.bounds().min[2]).toBeCloseTo(plain.turret.gun.mesh.bounds().min[2], 1);
    });

    it('lights its lamps, and its beacons, near the plain one\u2019s', () => {
      const pairs = [
        [plain.lamps!, close.lamps!],
        [plain.brakes!, close.brakes!],
        ...(plain.beacons ? [[plain.beacons.red, close.beacons!.red], [plain.beacons.blue, close.beacons!.blue]] : []),
      ];
      pairs.forEach(([p, c], i) => {
        const [a, b] = [p.bounds(), c.bounds()];
        for (const k of [0, 1, 2]) expect(Math.abs((a.min[k] + a.max[k] - b.min[k] - b.max[k]) / 2), `${i} axis ${k}`).toBeLessThan(0.5);
      });
    });

    it('has windows, and paint that shines', () => {
      const c = close.body.colors;
      let glass = 0,
        shiny = 0;
      for (let v = 0; v < close.body.vertexCount; v++) {
        if (isGlass(c[v * 4], c[v * 4 + 1], c[v * 4 + 2])) glass++;
        if (painted(c[v * 4 + 3])) shiny++;
        expect(painted(c[v * 4 + 3]) && snowless(c[v * 4 + 3])).toBe(false);
      }
      expect(glass).toBeGreaterThan(100);
      expect(shiny).toBeGreaterThan(1000);
    });

    it('is closed: nothing shows through from side to side or from above', () => {
      const b = close.body.bounds();
      // Between the bumpers; a truck's cab stands a hand's width clear of the box behind it.
      const open: number[] = [];
      for (let k = 3; k < 58; k++) {
        const z = b.min[2] + ((b.max[2] - b.min[2]) * k) / 60;
        const covered = [-1, 1].every((s) => hits(close.body, [s * 2, 1.3, z], [0, 1.3, z]).length) && [0.05, 0.4, 0.8].every((x) => hits(close.body, [x, 4, z], [x, 0.6, z]).length);
        if (!covered) open.push(+z.toFixed(2));
      }
      expect(open.length, open.join(' ')).toBeLessThanOrEqual(spec.turret ? 1 : 0);
    });

    it('leaves the wheels room to rise and steer', () => {
      const p = close.body.positions,
        travel = spec.travel;
      for (const w of close.wheels) {
        const [x, y, z] = w.position,
          half = (plain.wheel.bounds().max[0] - 0.01) * (w.widthScale ?? 1);
        let inside = 0;
        for (let v = 0; v < p.length; v += 3) {
          if (Math.sign(p[v]) !== Math.sign(x) || Math.abs(p[v] - x) > half) continue;
          const dy = Math.max(0, Math.abs(p[v + 1] - y - travel / 4) - travel / 4);
          // The axle's end is inside the hub.
          const out = Math.hypot(dy, p[v + 2] - z);
          if (out > 0.13 && out < spec.wheelRadius * 0.98) inside++;
        }
        expect(inside, `wheel ${x} ${z}`).toBe(0);
      }
    });
  });
});
