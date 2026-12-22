// The detailed bodies of the vehicles that aren't cars (specs/50-vehicle-silhouettes.md#other-vehicles-up-close).
import { describe, expect, it } from 'vitest';
import { hullShape, specs, type BoatSpec, type CarSpec, type ModelId, type PlaneSpec } from '../../src/gameplay/vehicles';
import { MeshData, type Vec3 } from '../../src/world/lowpoly';
import { boatModel } from '../../src/world/models/boats';
import { closeBoat } from '../../src/world/models/close-boats';
import { closeCar } from '../../src/world/models/close-car';
import { hasPlaneBody } from '../../src/world/models/close-planes';
import { hasTruckBody } from '../../src/world/models/close-trucks';
import type { Panel } from '../../src/world/models/flight-surfaces';
import { isGlass, painted, shinePaint, snowless } from '../../src/world/models/glass';
import { parkPaint } from '../../src/world/models/liveries';
import type { VehicleModel } from '../../src/world/models/types';
import { carModel, planeModel } from '../../src/world/models/vehicles';
import { closerFit, denseScores, limitFor, scoringSpec } from '../fixtures/vehicles/sheets';
import { expectWellFormed } from './well-formed';

const trucks: ModelId[] = ['fireEngine', 'wildland', 'bus', 'schoolBus', 'humvee', 'plow', 'tractor', 'rstron'];
/** Ridden astride, on wheels in line or on skis and a track. */
const bikes: ModelId[] = ['dirtBike', 'sportBike', 'scooter', 'snowmobile'];
/** With no windows, or in paint that doesn't shine. */
const open: ModelId[] = ['tractor'],
  flat: ModelId[] = ['humvee'];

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
    ['propeller', m.propeller?.mesh ?? m.propellers?.mesh],
    ['rotor', m.rotor?.mesh],
    ['tail rotor', m.tailRotor?.mesh],
    ...(m.gear ?? []).map((g, i): [string, MeshData] => ['leg ' + i, g.mesh]),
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

describe('close-up trucks, buses and others built by hand', () => {
  it('cover these and no others', () => {
    for (const [id, spec] of Object.entries(specs)) if (spec.kind === 'car') expect(hasTruckBody(spec), id).toBe([...trucks, ...bikes].includes(id as ModelId));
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
      // The plow's blade all but touches the road, as the plain one's does.
      if (id === 'plow') expect(b.min[1]).toBeCloseTo(a.min[1], 2);
      else expect(b.min[1]).toBeGreaterThan(0.15);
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

    it('ends its water cannon or gun where the plain one\u2019s does', () => {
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

    it('has windows, and paint that shines where the plain one\u2019s does', () => {
      const c = close.body.colors;
      let glass = 0,
        shiny = 0;
      for (let v = 0; v < close.body.vertexCount; v++) {
        if (isGlass(c[v * 4], c[v * 4 + 1], c[v * 4 + 2])) glass++;
        if (painted(c[v * 4 + 3])) shiny++;
        expect(painted(c[v * 4 + 3]) && snowless(c[v * 4 + 3])).toBe(false);
      }
      if (open.includes(id)) expect(glass).toBe(0);
      else expect(glass).toBeGreaterThan(50);
      if (flat.includes(id)) expect(shiny).toBe(0);
      else expect(shiny).toBeGreaterThan(1000);
    });

    it('is closed: nothing shows through from side to side or from above', () => {
      // The tractor and its wagon stand apart, and the plow's bed is open behind its cab.
      if (id === 'tractor' || id === 'plow') return;
      const b = close.body.bounds();
      // Between the bumpers; a truck's cab stands a hand's width clear of the box behind it.
      const gaps: number[] = [];
      for (let k = 3; k < 58; k++) {
        const z = b.min[2] + ((b.max[2] - b.min[2]) * k) / 60;
        const covered = [-1, 1].every((s) => hits(close.body, [s * 2, 1.1037, z], [0, 1.1037, z]).length) && [0.05, 0.4, 0.79].every((x) => hits(close.body, [x, 4, z], [x, 0.6, z]).length);
        if (!covered) gaps.push(+z.toFixed(2));
      }
      expect(gaps.length, gaps.join(' ')).toBeLessThanOrEqual(spec.turret ? 1 : 0);
    });

    it('breaks the same panes, each its own run of glass', () => {
      expect(close.panes?.map((p) => p.kind)).toEqual(plain.panes?.map((p) => p.kind));
      const c = close.body.colors;
      for (const { start, end } of close.panes ?? []) {
        expect(end).toBeGreaterThan(start);
        for (let v = start; v < end; v++) expect(isGlass(c[v * 4], c[v * 4 + 1], c[v * 4 + 2])).toBe(true);
      }
    });

    it('leaves the wheels room to rise and steer', () => {
      const p = close.body.positions;
      for (const w of close.wheels) {
        // The RS Tron's open arches let a tire tuck up behind the fender (wheelRoom), as on its plain body.
        const travel = id === 'rstron' ? 0.12 : spec.travel;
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

describe('close-up motorcycles, scooter and snowmobile', () => {
  describe.each(bikes)('%s', (id) => {
    const spec = specs[id] as CarSpec,
      plain = carModel(spec),
      close = closeCar(spec, spec.paint, plain)!;

    it('keeps the plain one\u2019s size, wheels and the rider\u2019s place', () => {
      const [a, b] = [plain.body.bounds(), close.body.bounds()];
      for (const k of [0, 1, 2]) {
        expect(Math.abs(a.min[k] - b.min[k]), `min ${k}`).toBeLessThan(0.09);
        expect(Math.abs(a.max[k] - b.max[k]), `max ${k}`).toBeLessThan(0.07);
      }
      const { body: _a, wheel: _b, lamps: _c, brakes: _d, paint: _e, panes: _f, ...rest } = close;
      const { body: _g, wheel: _h, lamps: _i, brakes: _j, paint: _k, panes: _l, ...was } = plain;
      expect(rest).toEqual(was);
      const [w, pw] = [close.wheel.bounds(), plain.wheel.bounds()];
      for (const k of [1, 2]) expect(w.max[k]).toBeCloseTo(pw.max[k], 1);
    });

    it('is well formed, detailed, within its budget, and shines', () => {
      for (const [name, m] of meshes(close)) expectWellFormed(m, name);
      expect(close.body.triangleCount).toBeGreaterThan(5000);
      expect(close.body.triangleCount).toBeLessThan(10_000);
      expect(close.wheel.triangleCount).toBeLessThan(1500);
      const c = close.body.colors;
      let shiny = 0;
      for (let v = 0; v < close.body.vertexCount; v++) if (painted(c[v * 4 + 3])) shiny++;
      expect(shiny).toBeGreaterThan(300);
    });

    it('lights its lamps near the plain one\u2019s', () => {
      for (const part of ['lamps', 'brakes'] as const) {
        const [a, b] = [plain[part]!.bounds(), close[part]!.bounds()];
        for (const k of [0, 1, 2]) expect(Math.abs((a.min[k] + a.max[k] - b.min[k] - b.max[k]) / 2), `${part} axis ${k}`).toBeLessThan(0.3);
      }
    });

    it('has a saddle under the rider and grips in their hands', () => {
      const seat = plain.seat!,
        down = (x: number, z: number) => hits(close.body, [x, seat[1] + 0.5, z], [x, 0.1, z]);
      expect(down(0.03, seat[2]).length).toBeGreaterThan(0);
      // Each end of the bars is where the plain one's is, so the hands close on it.
      const ends = (m: MeshData, side: number) => {
        const p = m.positions;
        let best = [0, 0, 0];
        for (let v = 0; v < p.length; v += 3) if (p[v + 1] > seat[1] && p[v + 2] < seat[2] - 0.2 && p[v] * side > best[0] * side) best = [p[v], p[v + 1], p[v + 2]];
        return best;
      };
      for (const side of [-1, 1]) {
        const [a, b] = [ends(plain.body, side), ends(close.body, side)];
        expect(Math.hypot(...a.map((v, k) => v - b[k]))).toBeLessThan(0.16);
      }
    });

    it('leaves the wheels room to turn and rise', () => {
      if (id === 'snowmobile') return;
      const p = close.body.positions,
        half = close.wheel.bounds().max[0] - 0.015;
      for (const { position: [, y, z] } of close.wheels) {
        let inside = 0;
        for (let v = 0; v < p.length; v += 3) {
          // The scooter's mudguard and tail are solid, their undersides buried in the tire.
          if (Math.abs(p[v]) > half || (id === 'scooter' && Math.abs(p[v]) < 1e-3)) continue;
          // A bike's mudguard sits close; the tire's last few centimeters of travel may meet it.
          const dy = Math.max(0, Math.abs(p[v + 1] - y - spec.travel / 8) - spec.travel / 8),
            out = Math.hypot(dy, p[v + 2] - z);
          if (out > 0.13 && out < spec.wheelRadius * 0.98) inside++;
        }
        expect(inside, `wheel ${z}`).toBe(0);
      }
    });
  });
});

const boats: ModelId[] = ['speedboat', 'yacht', 'runabout', 'seaPickle', 'jetski'];

describe('close-up boats', () => {
  it('cover the powerboats and no others', () => {
    for (const [id, spec] of Object.entries(specs)) if (spec.kind === 'boat') expect(!!closeBoat(spec), id).toBe(boats.includes(id as ModelId));
  });

  describe.each(boats)('%s', (id) => {
    const spec = specs[id] as BoatSpec,
      plain = boatModel(spec),
      close = boatModel(spec, true);

    it('keeps the plain one\u2019s size', () => {
      const [a, b] = [plain.body.bounds(), close.body.bounds()];
      // The propellers hang a little lower and further aft than the plain drives.
      for (const k of [0, 1, 2]) {
        expect(Math.abs(a.min[k] - b.min[k]), `min ${k}`).toBeLessThan(k === 1 ? 0.3 : 0.06);
        expect(Math.abs(a.max[k] - b.max[k]), `max ${k}`).toBeLessThan(0.13);
      }
    });

    it('is well formed, detailed, within its budget, and shines', () => {
      expectWellFormed(close.body, id);
      expect(close.body.triangleCount).toBeGreaterThan(5000);
      expect(close.body.triangleCount).toBeLessThan(10_000);
      for (const { body } of [plain, close]) {
        const m = new MeshData().append(body);
        shinePaint({ ...close, body: m });
        expect(m.colors.filter((c, i) => i % 4 === 3 && painted(c)).length).toBeGreaterThan(100);
      }
    });

    it('keeps the water out: a hull closed below its waterline, ahead of the drives', () => {
      const { bow, stern } = hullShape(spec);
      for (let k = 2; k < 18; k++) {
        const z = bow + ((stern - bow) * k) / 20;
        for (const x of [0.04, 0.3]) expect(hits(close.body, [x, -1, z], [x, spec.depth * 0.95, z]).length, `under ${x} ${z}`).toBeGreaterThan(0);
        for (const side of [-1, 1]) expect(hits(close.body, [side * 4, spec.depth * 0.7, z], [0, spec.depth * 0.7, z]).length, `beside ${z}`).toBeGreaterThan(0);
      }
      expect(hits(close.body, [0.2, spec.depth * 0.7, stern + 3], [0.2, spec.depth * 0.7, 0]).length).toBeGreaterThan(0);
    });

    it('leaves the helm clear to sit at', () => {
      const [x, y, z] = close.seat!;
      // Nothing solid stands where the skipper's chest and head are.
      for (const up of [0.3, 0.5, 0.7]) expect(hits(close.body, [x - 0.12, y + up, z - 0.05], [x + 0.12, y + up, z - 0.05]), `${up}`).toEqual([]);
    });
  });
});

const aircraft: ModelId[] = ['plane', 'cub', 'beaver', 'f16', 'jet', 'spooky', 'tanker', 'md500', 'apache'];

describe('close-up aircraft', () => {
  it('cover these and no others', () => {
    for (const [id, spec] of Object.entries(specs)) if (spec.kind === 'plane') expect(hasPlaneBody(spec), id).toBe(aircraft.includes(id as ModelId));
  });

  it('shine, but for the military ones\u2019 flat paint, near and far alike', () => {
    for (const id of aircraft) {
      const spec = specs[id] as PlaneSpec;
      for (const rich of [false, true]) expect(planeModel(spec, undefined, rich).paint, id).toBe(['f16', 'spooky', 'apache'].includes(id) ? undefined : spec.paint);
    }
  });

  describe.each(aircraft)('%s', (id) => {
    const spec = specs[id] as PlaneSpec,
      plain = planeModel(spec),
      close = planeModel(spec, undefined, true);

    it('keeps the plain one\u2019s size, mounts and lights', () => {
      const [a, b] = [plain.body.bounds(), close.body.bounds()];
      for (const k of [0, 1, 2]) {
        expect(Math.abs(a.min[k] - b.min[k]), `min ${k}`).toBeLessThan(0.18);
        expect(Math.abs(a.max[k] - b.max[k]), `max ${k}`).toBeLessThan(0.18);
      }
      for (const part of ['wheels', 'navLights', 'cockpit', 'ramp', 'flaps'] as const) expect(close[part] && Object.keys(close[part]).length, part).toBe(plain[part] && Object.keys(plain[part]).length);
      expect(close.gear?.map(({ pivot, axis, angle }) => ({ pivot, axis, angle }))).toEqual(plain.gear?.map(({ pivot, axis, angle }) => ({ pivot, axis, angle })));
      expect(close.turret?.ring).toEqual(plain.turret?.ring);
      expect(close.turret?.gun.pivot).toEqual(plain.turret?.gun.pivot);
      const [w, pw] = [close.wheel.bounds(), plain.wheel.bounds()];
      for (const k of [1, 2]) expect(w.max[k]).toBeCloseTo(pw.max[k], 2);
    });

    it('is well formed, detailed, and within its budget', () => {
      for (const [name, m] of meshes(close)) expectWellFormed(m, name);
      expect(close.body.triangleCount).toBeGreaterThan(6000);
      expect(close.body.triangleCount).toBeLessThan(14_000);
      for (const [name, m] of meshes(close).slice(1)) expect(m.triangleCount, name).toBeLessThan(1500);
    });

    it('turns its blades about the same hubs through the same disc', () => {
      for (const part of ['propeller', 'propellers', 'rotor', 'tailRotor'] as const) {
        const [a, b] = [plain[part], close[part]];
        expect(!!a, part).toBe(!!b);
        if (!a || !b) continue;
        expect({ ...b.sweep, bladeVertices: 0 }).toEqual({ ...a.sweep, bladeVertices: 0 });
        // Every blade's tip is a tip's width or less from the edge of the disc.
        const p = b.mesh.positions,
          axis = 'xyz'.indexOf(b.sweep.axis);
        let far = 0;
        for (let v = 0; v < b.sweep.bladeVertices; v++) far = Math.max(far, Math.hypot(...[0, 1, 2].filter((k) => k !== axis).map((k) => p[v * 3 + k])));
        expect(Math.abs(far - b.sweep.radius)).toBeLessThan(0.06);
      }
    });

    it('cuts the same moving surfaces out of its wings and tail, on the same hinges', () => {
      const [a, b]: Panel[][] = [[], []];
      planeModel(spec, a);
      const { body } = planeModel(spec, b, true);
      expect(b.map((p) => p.kind + p.side).sort()).toEqual(a.map((p) => p.kind + p.side).sort());
      for (const p of b) {
        const q = a.find((o) => o.kind === p.kind && o.side === p.side)!;
        // The tips past the surfaces are fixed, so a hinge may end a little short.
        for (const [x, y] of [[p.from, q.from], [p.to, q.to]]) expect(Math.hypot(...x.map((v, k) => v - y[k])), p.kind).toBeLessThan(0.5);
        // All of a surface but a tailplane that turns whole lies behind its hinge.
        if (p.kind === 'stabilator' || p.kind === 'water') continue;
        const span = p.kind === 'rudder' ? 1 : 0;
        for (let v = p.first; v < p.end; v++) {
          const at = body.positions.slice(v * 3, v * 3 + 3),
            t = (at[span] - p.from[span]) / (p.to[span] - p.from[span]);
          expect(at[2], p.kind).toBeGreaterThan(p.from[2] + (p.to[2] - p.from[2]) * t - 0.03);
        }
      }
    });

    it('lets the pilot see out: glass ahead and to each side of the eye, but for a post or two', () => {
      const [x, y, z] = spec.eye,
        c = close.body.colors;
      const blocked: number[] = [];
      for (let yaw = -42; yaw <= 42; yaw += 6) {
        const a = (yaw * Math.PI) / 180,
          to: Vec3 = [x + Math.sin(a) * 30, y + 0.6, z - Math.cos(a) * 30];
        // Faces that look away from the eye aren't drawn, so the cabin's own skin counts only if it's glass or faces it.
        const p = close.body.positions,
          n = close.body.normals;
        const solid = hits(close.body, [x, y, z], to).filter((t) => {
          const v = t * 3;
          const facing = n[v * 3] * (x - p[v * 3]) + n[v * 3 + 1] * (y - p[v * 3 + 1]) + n[v * 3 + 2] * (z - p[v * 3 + 2]) > 0;
          return facing && !isGlass(c[v * 4], c[v * 4 + 1], c[v * 4 + 2]) && Math.hypot(p[v * 3] - x, p[v * 3 + 2] - z) < 2.5;
        });
        if (solid.length) blocked.push(yaw);
      }
      expect(blocked.length, blocked.join(' ')).toBeLessThanOrEqual(3);
    });

    it('fits its sheet as closely as the plain one must', () => {
      if (id === 'md500' || id === 'apache' || id === 'tanker') return; // scored as things, in fleet-shapes.test.ts; the tanker is Spooky's airframe
      const fit = closerFit[id];
      denseScores(id, planeModel(scoringSpec(spec) as PlaneSpec, undefined, true), fit).forEach((view, i) => {
        for (const k of ['outline', 'glass'] as const) {
          const limit = limitFor(fit[k], i);
          if (limit !== null) expect(view[k], view.view + ' ' + k).toBeGreaterThanOrEqual(limit);
        }
      });
    });
  });

  it.each(['spooky', 'tanker'] as const)('%s leaves its hold open over the ramp', (id) => {
    const spec = specs[id] as PlaneSpec,
      { floor, front, back } = spec.hold!,
      { body } = planeModel(spec, undefined, true);
    // Up the lowered ramp and in to the bulkhead, at the height of a car's roof and out to its sides.
    for (const x of [-1.2, 0, 1.2]) for (const y of [0.3, 1.2, 1.9]) expect(hits(body, [x, floor + y - 0.8, back + 4], [x, floor + y, back - 1])).toEqual([]);
    for (const x of [-1.2, 0, 1.2]) expect(hits(body, [x, floor + 1, back - 0.5], [x, floor + 1, front + 0.2])).toEqual([]);
    // And from above, below and beside, nothing shows through the skin.
    for (let z = front - 4; z < back - 0.2; z += 1.1) for (const x of [0.1, 0.9]) expect(hits(body, [x, 9, z], [x, 4.6, z]).length, `${x} ${z}`).toBeGreaterThan(0);
  });
});
