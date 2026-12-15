// The view from the seat (specs/58-seat-view.md): sight lines from each vehicle's eye through
// its model at rest, as the renderer draws it from the seat: the glass hidden, back faces culled.
import { describe, expect, it } from 'vitest';
import { bikeTilt, looksThroughGlass, modelIds, seatEye, seatTilt, specs, type ModelId } from '../../src/gameplay/vehicles';
import { vehicleModel } from '../../src/world/models/vehicles';
import { bikeModel } from '../../src/world/models/bikes';
import { keepSnowOffGlass, snowless } from '../../src/world/models/glass';
import { seatInterior } from '../../src/world/models/interior';
import type { MeshData } from '../../src/world/lowpoly';
import { assemble, vertices } from '../../src/gallery-parts';
import type { Vec3 } from '../../src/world/lowpoly';

type Tri = [Vec3, Vec3, Vec3];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** What's drawn from the seat at rest: every part but spinning blades and light passes, less the glass. */
function solids(id: ModelId) {
  const model = vehicleModel(specs[id]);
  keepSnowOffGlass(model);
  const out: { tri: Tri; part: string; color: string }[] = [];
  for (const p of assemble(model)) {
    if (p.name === 'blade' || p.name === 'effect') continue;
    const v = vertices(p);
    for (let i = 0; i < v.length; i += 3) {
      if (snowless(p.mesh.colors[i * 4 + 3])) continue;
      const color = p.mesh.colors
        .slice(i * 4, i * 4 + 3)
        .map((x) => x.toString(16).padStart(2, '0'))
        .join('');
      out.push({ tri: [v[i], v[i + 1], v[i + 2]], part: p.name, color });
    }
  }
  return out;
}

const trianglesOf = (m: MeshData): Tri[] => {
  const p = m.positions,
    out: Tri[] = [];
  for (let i = 0; i < p.length; i += 9)
    out.push([
      [p[i], p[i + 1], p[i + 2]],
      [p[i + 3], p[i + 4], p[i + 5]],
      [p[i + 6], p[i + 7], p[i + 8]],
    ]);
  return out;
};
/** What's drawn inside from the seat: the interior and its glowing faces. */
function interior(id: ModelId): Tri[] {
  const c = seatInterior(specs[id], vehicleModel(specs[id]));
  return c ? [...trianglesOf(c.body), ...trianglesOf(c.lit)] : [];
}

/** Whether a sight line from `o` along `d` meets the front of `t` (Möller–Trumbore). */
function hits(o: Vec3, d: Vec3, t: Tri) {
  const e1 = sub(t[1], t[0]),
    e2 = sub(t[2], t[0]);
  if (dot(cross(e1, e2), d) >= 0) return false;
  const p = cross(d, e2);
  const det = dot(e1, p);
  if (Math.abs(det) < 1e-12) return false;
  const s = sub(o, t[0]);
  const u = dot(s, p) / det;
  if (u < 0 || u > 1) return false;
  const q = cross(s, e1);
  const v = dot(d, q) / det;
  if (v < 0 || u + v > 1) return false;
  return dot(e2, q) / det > 0;
}

/**
 * Whether any of triangle `t` lies within `near` of the eye and within 50° of straight ahead,
 * where the near clip would cut it as you look round ahead (sampled finely enough for 0.12 m).
 */
function atYourNose(eye: Vec3, t: Tri, near: number) {
  const n = 16;
  for (let i = 0; i <= n; i++)
    for (let j = 0; i + j <= n; j++) {
      const a = i / n,
        b = j / n,
        c = 1 - a - b;
      const q: Vec3 = [t[0][0] * c + t[1][0] * a + t[2][0] * b, t[0][1] * c + t[1][1] * a + t[2][1] * b, t[0][2] * c + t[1][2] * a + t[2][2] * b];
      const d = sub(q, eye);
      const r = Math.hypot(...d);
      if (r < near && -d[2] > r * Math.cos((50 * Math.PI) / 180)) return true;
    }
  return false;
}

/** How far along a sight line it meets `t` (assuming it does). */
function hitDistance(o: Vec3, d: Vec3, t: Tri) {
  const e1 = sub(t[1], t[0]),
    e2 = sub(t[2], t[0]);
  const p = cross(d, e2);
  const q = cross(sub(o, t[0]), e1);
  return dot(e2, q) / dot(e1, p);
}

const direction = (yaw: number, pitch: number): Vec3 => {
  const y = (yaw * Math.PI) / 180,
    p = (pitch * Math.PI) / 180;
  return [-Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p)];
};
const steps = (a: number, b: number, step: number) => Array.from({ length: Math.floor((b - a) / step) + 1 }, (_, i) => a + i * step);

/** The share of sight lines 40° either side of ahead, 2° below to 10° above level, that get out, and what stops the rest. */
function ahead(id: ModelId, inside = false) {
  const parts = inside ? [...solids(id), ...interior(id).map((tri) => ({ tri, part: 'interior', color: '' }))] : solids(id);
  const eye = specs[id].eye as Vec3;
  let open = 0,
    all = 0;
  const blockers = new Map<string, number>();
  for (const yaw of steps(-40, 40, 5))
    for (const pitch of steps(-2, 10, 2)) {
      all++;
      const d = direction(yaw, pitch);
      const hit = parts.find((s) => hits(eye, d, s.tri));
      if (!hit) open++;
      else blockers.set(`${hit.part} #${hit.color}`, (blockers.get(`${hit.part} #${hit.color}`) ?? 0) + 1);
    }
  return { clear: open / all, blockers: [...blockers].sort((a, b) => b[1] - a[1]).slice(0, 4) };
}

/** The sloop's mast, boom and mainsail stand on the centreline ahead of its helm. */
const needs = (id: ModelId) => (id === 'sloop' ? 0.5 : 0.85);

describe('the view from the seat (specs/58-seat-view.md)', () => {
  it.each(modelIds)('%s: sees out ahead', (id) => {
    const { clear, blockers } = ahead(id);
    expect(clear, `blocked by ${blockers.map(([k, n]) => `${k} ×${n}`).join(', ')}`).toBeGreaterThanOrEqual(needs(id));
  });

  it.each(modelIds)('%s: has nothing at your nose', (id) => {
    const eye = specs[id].eye as Vec3;
    const close = solids(id).filter((s) => {
      const [a, b, c] = s.tri;
      // Only faces turned toward the eye are drawn.
      if (dot(cross(sub(b, a), sub(c, a)), sub(eye, a)) <= 0) return false;
      return atYourNose(eye, s.tri, 0.12);
    });
    expect(close.map((s) => `${s.part} #${s.color} ${s.tri.map((v) => `(${v.map((x) => x.toFixed(2))})`).join(' ')}`)).toEqual([]);
  });

  it("puts the tank's eye in the commander's hatch, turning with the turret over the gun", () => {
    const tank = specs.tank;
    if (tank.kind !== 'car' || !tank.turret?.hatch) throw new Error('the tank has a hatch');
    const { ring, hatch } = tank.turret;
    // At rest, the spec's eye is the hatch.
    expect(seatEye(tank, 0)).toEqual(tank.eye);
    expect(tank.eye[1]).toBeGreaterThan(ring[1] + 0.6);
    // Above the gun's pivot, so the barrel runs out ahead below the eye.
    expect(tank.eye[1]).toBeGreaterThan(ring[1] + tank.turret.gun[1] + 0.4);
    // Turned a quarter left, the hatch swings round the ring with it.
    const turned = seatEye(tank, Math.PI / 2);
    expect(turned[0]).toBeCloseTo(ring[0] + hatch[2], 5);
    expect(turned[2]).toBeCloseTo(ring[2] - hatch[0], 5);
    expect(turned[1]).toBeCloseTo(tank.eye[1], 5);
    // Anything without a hatch keeps its eye.
    expect(seatEye(specs.humvee, 1)).toEqual(specs.humvee.eye);
    // Head out of the hatch, no glass to rain on, as on a bike or a boat; in a cab or a cockpit there is.
    expect(looksThroughGlass(tank)).toBe(false);
    for (const id of ['roadBike', 'speedboat', 'webcar', 'gyro', 'glider'] as const) expect(looksThroughGlass(specs[id]), id).toBe(false);
    for (const id of ['sedan', 'humvee', 'bus', 'plane', 'apache', 'rstron'] as const) expect(looksThroughGlass(specs[id]), id).toBe(true);
  });

  const bikes = modelIds.filter((id) => {
    const s = specs[id];
    return s.kind === 'car' && Boolean(s.bike);
  });
  it.each(bikes)('%s: shows a little of the handlebars, looking straight ahead', (id) => {
    const spec = specs[id];
    if (spec.kind !== 'car') throw new Error('a bike');
    const { grip } = bikeModel(spec);
    const eye = spec.eye;
    // The view tips down a little on a bike, as a rider looks at the road ahead.
    expect(seatTilt(spec)).toBeCloseTo(-bikeTilt, 9);
    const forward = eye[2] - grip[2];
    expect(forward, 'the bars are ahead of the eye').toBeGreaterThan(0.3);
    // How far below the middle of the tipped view the grips' ends are: in the bottom of a 60°
    // view (30° below its middle at the edge), not halfway up it.
    const below = (Math.atan2(eye[1] - grip[1], forward) * 180) / Math.PI - (bikeTilt * 180) / Math.PI;
    expect(below).toBeGreaterThan(18);
    expect(below).toBeLessThan(28);
    // Within the sides of a 4:3 screen.
    expect((Math.atan2(Math.abs(grip[0] - eye[0]), forward) * 180) / Math.PI).toBeLessThan(36);
  });

  it('keeps the view level from the seat of anything but a bike', () => {
    for (const id of modelIds) if (!bikes.includes(id)) expect(seatTilt(specs[id])).toBe(0);
  });

  describe('interiors', () => {
    it.each(['maluch', 'sedan', 'pickup'] as const)('%s: looking down sees the wheel and cabin floor through the exterior shell', (id) => {
      const eye = specs[id].eye as Vec3;
      const outside = solids(id).map(p => p.tri);
      const inside = interior(id);
      for (const pitch of [-35, -45, -55, -75, -88]) {
        const d = direction(0, pitch);
        const nearest = (tris: Tri[]) => Math.min(...tris.filter(t => hits(eye, d, t)).map(t => hitDistance(eye, d, t)));
        const cabin = nearest(inside);
        expect(cabin, String(pitch)).toBeLessThan(1.4);
        expect(cabin, String(pitch)).toBeLessThan(nearest(outside));
      }
    });

    it.each(['maluch', 'sedan', 'pickup'] as const)('%s: the footwell is closed beneath the dash', (id) => {
      const eye = specs[id].eye as Vec3;
      const inside = interior(id);
      for (const yaw of steps(-60, 60, 5))
        for (const pitch of steps(-85, -40, 5)) {
          const d = direction(yaw, pitch);
          expect(inside.some(t => hits(eye, d, t) && hitDistance(eye, d, t) < 1.7), [yaw, pitch].join()).toBe(true);
        }
    });

    const inside = modelIds.filter((id) => seatInterior(specs[id], vehicleModel(specs[id])) !== null);
    it('fits out closed cabins and cockpits, not bikes, boats, open seats or the hatch', () => {
      for (const id of ['maluch', 'sedan', 'police', 'nightcar', 'humvee', 'bus', 'schoolBus', 'fireEngine', 'plow', 'plane', 'cub', 'beaver', 'spooky', 'jet', 'f16', 'md500', 'apache'] as const) expect(inside, id).toContain(id);
      for (const id of ['bmx', 'cruiser', 'snowmobile', 'webcar', 'rstron', 'tank', 'tractor', 'glider', 'gyro', 'sleigh', 'runabout', 'speedboat', 'jetski', 'sloop', 'yacht'] as const) expect(inside, id).not.toContain(id);
    });

    it.each(inside)('%s: has a dash or panel ahead below the eye, out of the view', (id) => {
      const eye = specs[id].eye as Vec3;
      const tris = interior(id);
      let near = 0,
        all = 0;
      for (const yaw of steps(-10, 10, 5))
        for (const pitch of steps(-40, -15, 5)) {
          all++;
          const d = direction(yaw, pitch);
          if (tris.some((t) => hits(eye, d, t) && hitDistance(eye, d, t) < 1.5)) near++;
        }
      expect(near / all).toBeGreaterThan(0.35);
      const { clear, blockers } = ahead(id, true);
      expect(clear, `blocked by ${blockers.map(([k, n]) => `${k} ×${n}`).join(', ')}`).toBeGreaterThanOrEqual(needs(id));
    });

    it('glows a HUD in the F-16 alone', () => {
      const green = (id: ModelId) => {
        const lit = seatInterior(specs[id], vehicleModel(specs[id]))?.lit;
        return lit ? lit.colors.some((_, i) => i % 4 === 0 && lit.colors[i] === 0x63 && lit.colors[i + 1] === 0xff) : false;
      };
      expect(green('f16')).toBe(true);
      expect(green('jet')).toBe(false);
    });
  });
});

it.each(['plane', 'sedan', 'pickup', 'cub', 'md500'] as const)('keeps the %s control vertices separate from the panel, column and illuminated instruments', id => {
  const seat = seatInterior(specs[id], vehicleModel(specs[id]))!;
  const control = seat.control!;
  expect(control.first).toBeGreaterThan(0);
  expect(control.end - control.first).toBeGreaterThan(36);
  expect(control.end).toBeLessThanOrEqual(seat.body.vertexCount);
  for (let i = control.first; i < control.end; i++) {
    const [x, y, z] = seat.body.positions.slice(3 * i, 3 * i + 3);
    expect(Math.hypot(x - control.pivot[0], y - control.pivot[1], z - control.pivot[2])).toBeLessThan(0.85);
  }
});
