import { frontDepth } from './front-depth';
import { describe, expect, it } from 'vitest';
import { boatDeck, hullShape, modelIds, specs, type BoatSpec, type CarSpec, type PlaneSpec } from '../../src/gameplay/vehicles';
import { badges, takesBadge } from '../../src/gameplay/garage';
import { boatModel } from '../../src/world/models/boats';
import { canopyModel } from '../../src/world/models/canopy';
import { gradient, MeshData, type Vec3 } from '../../src/world/lowpoly';
import { expectWellFormed } from './well-formed';
import { bindPerson, partSurface } from '../../src/gameplay/skinning';
import { cabinLayout, carShape, shapeStyles, vehicleModel, wheelRoom } from '../../src/world/models/vehicles';
import { seatPoints } from '../../src/gameplay/seats';
import { closerFit } from '../fixtures/vehicles/sheets';
import {
  eyePupil,
  eyeWhite,
  seniorHair,
  soleOf,
  type PersonLook,
  heroLook,
  carParts,
  monsterLook,
  scuttlerModel,
  slimeModel,
  swimmerModel,
  weaponGrips,
  weaponModel,
  animalKinds,
  animalModel,
  carModel,
  hoopRim,
  parkColliders,
  parkKinds,
  parkModel,
  personModel,
  planeModel,
  propKinds,
  propModel,
  randomLook,
  treeFarModel,
  treeKinds,
  treeModel,
  treeParts,
  type ParkKind,
  type PersonModel,
} from '../../src/world/models';
import { parkBadge, parkPaint } from '../../src/world/models/liveries';
import { mawColor, monsterFaces } from '../../src/world/models/monster-face';
import { archDepth } from '../../src/world/models/rally-cars';

// The open-wheel Formula 88 has no road lamps, fenders or glazed cabin. Its race mesh
// and staggered wheel mounts are checked in formula.test.ts.
const cars = Object.values(specs).filter((s): s is CarSpec => s.kind === 'car' && !s.bike && !s.formula);
// Airplanes; the helicopter's model has its own checks in helicopter.test.ts.
// The gyrocopter's has its own in gyrocopter.test.ts: its rotor, not its body, spans it.
const planes = Object.values(specs).filter((s): s is PlaneSpec => s.kind === 'plane' && !s.rotor && !s.gyro);

/** A small deterministic random source so tests are repeatable. */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Signed volume of the triangle soup: positive when closed parts face outward. */
function signedVolume(mesh: MeshData) {
  const p = mesh.positions;
  let v = 0;
  for (let i = 0; i < p.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = p.slice(i, i + 9);
    v += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  return v / 6;
}

const near = (actual: number, expected: number, fraction: number) =>
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(Math.abs(expected) * fraction);

const sameArrays = (a: MeshData, b: MeshData) => {
  expect(a.positions).toEqual(b.positions);
  expect(a.normals).toEqual(b.normals);
  expect(a.colors).toEqual(b.colors);
};

describe('car models', () => {
  // A tracked tank draws its road wheels in its hull (tests/unit/military-vehicles.test.ts).
  it.each(cars.filter((s) => !s.tracks).map((s) => [s.style, s] as const))('%s matches its spec', (_, spec) => {
    const model = carModel(spec);
    expectWellFormed(model.body);
    expectWellFormed(model.wheel);
    // A round tire with at least 16 sides whose lowest point is exactly one radius down.
    const ys: number[] = [];
    for (let i = 1; i < model.wheel.positions.length; i += 3) ys.push(model.wheel.positions[i]);
    expect(Math.min(...ys)).toBeCloseTo(-spec.wheelRadius, 6);
    const tread = new Set<string>();
    for (let i = 0; i < model.wheel.positions.length; i += 3) {
      const [y, z] = [model.wheel.positions[i + 1], model.wheel.positions[i + 2]];
      if (Math.abs(Math.hypot(y, z) - spec.wheelRadius) < 1e-6) tread.add(Math.atan2(y, z).toFixed(4));
    }
    expect(tread.size).toBeGreaterThanOrEqual(16);
    // Town cars (not the special vehicles with builders of their own) get alloy rims and round arches.
    const shaped = !['humvee', 'webcar', 'rstron', 'fireEngine', 'wildland', 'bus', 'schoolBus', 'transporter', 'snowmobile', 'plow', 'tractor'].includes(spec.style);
    if (shaped) expect(model.wheel.triangleCount).toBeLessThan(300);
    // Alloy rims: spokes in the rim color stand proud of a darker dish, on both faces.
    const spokes = ['offroad', 'pickup', 'wrc'].includes(spec.style) ? 6 : 5;
    const n = model.wheel.positions;
    const proud = new Set<string>();
    for (let i = 0; i < n.length; i += 9) {
      const x = n[i];
      if (Math.abs(n[i + 3] - x) > 1e-9 || Math.abs(n[i + 6] - x) > 1e-9 || Math.abs(x) < spec.wheelWidth / 2 + 0.009) continue;
      // A face out on a rim face: which way round the wheel its middle points, between hub and lip.
      const y = (n[i + 1] + n[i + 4] + n[i + 7]) / 3,
        z = (n[i + 2] + n[i + 5] + n[i + 8]) / 3;
      const r = Math.hypot(y, z) / spec.wheelRadius;
      if (r > 0.2 && r < 0.45) proud.add(Math.sign(x) + ':' + Math.floor(((Math.atan2(y, z) + 2 * Math.PI) % (2 * Math.PI)) / ((2 * Math.PI) / spokes)));
    }
    if (shaped) expect(proud.size).toBe(spokes * 2);
    // Round wheel arches: the body's side has a corner on the arch every 22.5°, over both axles.
    const b = model.body.positions;
    for (const axle of shaped ? [-spec.wheelbase / 2 - spec.cgBehind, spec.wheelbase / 2 - spec.cgBehind] : []) {
      const R = spec.wheelRadius * 1.1;
      for (let k = -3; k <= 3; k++) {
        const a = (k * Math.PI) / 8;
        const z = axle + R * Math.sin(a),
          y = spec.wheelRadius + R * Math.cos(a);
        let found = false;
        for (let i = 0; i < b.length && !found; i += 3) found = Math.abs(b[i]) > spec.width / 2 - 0.15 && Math.hypot(b[i + 1] - y, b[i + 2] - z) < 0.01;
        expect(found, `arch corner at ${k * 22.5}°`).toBe(true);
      }
    }
    expect(signedVolume(model.body)).toBeGreaterThan(0);
    expect(model.body.triangleCount).toBeLessThan(1800);
    const { min, max } = model.body.bounds();
    near(max[2] - min[2], spec.length, 0.05);
    near(max[0] - min[0], spec.width, 0.05);
    // A turret is its own mesh: the spec's height is the hull's (a Humvee's roof) or, where the
    // turret stands on a riser as a pumper's monitor does, the whole vehicle's.
    const t = model.turret;
    const top = t ? Math.max(max[1], t.ring[1] + t.mesh.bounds().max[1], t.ring[1] + t.gun.pivot[1] + t.gun.mesh.bounds().max[1]) : max[1];
    expect(Math.min(Math.abs(max[1] - spec.height), Math.abs(top - spec.height))).toBeLessThanOrEqual(spec.height * 0.05);
    expect(min[1]).toBeGreaterThanOrEqual(-1e-6);
    expect(min[1]).toBeLessThanOrEqual(spec.clearance + 0.05);
    const frontAxle = -spec.wheelbase / 2 - spec.cgBehind;
    const rearAxle = spec.wheelbase / 2 - spec.cgBehind;
    expect(Math.abs(min[2] - (frontAxle - spec.frontOverhang))).toBeLessThan(0.12);

    // Wheels: front pair steers, rear pair does not, all at the spec axles and track.
    if (spec.style === 'transporter') {
      expect(model.wheels).toHaveLength(10);
      expect(model.wheels.slice(2).every(w => !w.steer && Math.abs(Math.abs(w.position[2] - rearAxle) - 0.66) < 1e-6)).toBe(true);
      expectWellFormed(model.trailer!.body);
    } else expect(model.wheels).toHaveLength(4);
    const expected: [Vec3, boolean][] = [
      [[-spec.track / 2, spec.wheelRadius, frontAxle], true],
      [[spec.track / 2, spec.wheelRadius, frontAxle], true],
      [[-spec.track / 2, spec.wheelRadius, rearAxle], false],
      [[spec.track / 2, spec.wheelRadius, rearAxle], false],
    ];
    expected.slice(0, model.trailer ? 2 : 4).forEach(([position, steer], i) => {
      const mount = model.wheels[i];
      expect(mount.steer).toBe(steer);
      expect(mount.radius).toBeCloseTo(spec.wheelRadius, 6);
      for (let k = 0; k < 3; k++) expect(mount.position[k]).toBeCloseTo(position[k], 6);
    });
    const wheel = model.wheel.bounds();
    near(wheel.max[1] - wheel.min[1], spec.wheelRadius * 2, 0.04);
    near(wheel.max[2] - wheel.min[2], spec.wheelRadius * 2, 0.04);
    expect(Math.abs(wheel.max[0] + wheel.min[0])).toBeLessThan(1e-6);
    expect(wheel.max[0] - wheel.min[0]).toBeLessThan(spec.wheelWidth * 1.4);
    expect(model.propeller).toBeUndefined();

    // The driver's eye sits inside the cabin, under the roof.
    for (let k = 0; k < 3; k++) {
      expect(spec.eye[k]).toBeGreaterThan(min[k]);
      expect(spec.eye[k]).toBeLessThan(max[k]);
    }
    expect(spec.eye[1]).toBeLessThan(max[1] - 0.05);
  });

  it('repaints any style and is deterministic', () => {
    for (const spec of cars) sameArrays(carModel(spec).body, carModel(spec).body);
    const green = carModel(specs.sedan, 0x22aa44).body;
    const plain = carModel(specs.sedan).body;
    expect(green.positions).toEqual(plain.positions);
    expect(green.colors).not.toEqual(plain.colors);
  });

  it('gives every style its own silhouette', () => {
    const shapes = new Set(cars.map((s) => carModel(s).body.positions.length));
    expect(shapes.size).toBeGreaterThan(5);
  });
});

describe('wheels under the body', () => {
  it('rules out distant body panels once per wheel, including at full steering lock', () => {
    const shell = new MeshData().box(4, 1, 4, 1, 0.2, 1, 0x888888);
    // Count reads of the distant roof instead of timing a particular machine.
    const vertex = shell.normals.findIndex((n, i) => i % 9 === 1 && n > 0.05) - 1;
    const x = shell.positions[vertex];
    let reads = 0;
    Object.defineProperty(shell.positions, vertex, { get: () => { reads++; return x; } });
    // A narrow panel outside the straight wheel's width catches the turned tread.
    shell.box(0.18, 0.9, 0.19, 0.08, 0.2, 0.12, 0x888888);
    expect(wheelRoom(shell, [0, 0.3, 0], 0.3, 0.2, 0)).toBe(Infinity);
    expect(wheelRoom(shell, [0, 0.3, 0], 0.3, 0.2, 0.6)).toBeLessThan(0.7);
    expect(reads).toBeLessThanOrEqual(4);
  });

  it('measures how far a tire can rise before its tread meets the surface above it', () => {
    // A slab whose top is 1.1 m up over a 30 cm tire centered 0.3 m up: the tread's crown
    // (0.6 m) may rise 50 cm, less the 1.5 cm margin.
    const slab = new MeshData().box(0, 1, 0, 2, 0.2, 2, 0x888888);
    expect(wheelRoom(slab, [0, 0.3, 0], 0.3, 0.2, 0)).toBeCloseTo(0.485, 3);
    // Lowered over the back half of the tire only, the slab still limits it.
    const low = new MeshData().box(0, 0.8, 0.5, 2, 0.2, 1, 0x888888);
    expect(wheelRoom(low, [0, 0.3, 0], 0.3, 0.2, 0)).toBeLessThan(0.9 - 0.6);
    // Nothing above it: no limit. Already poking through: none at all.
    expect(wheelRoom(new MeshData().box(5, 1, 0, 1, 0.2, 1, 0x888888), [0, 0.3, 0], 0.3, 0.2, 0)).toBe(Infinity);
    expect(wheelRoom(new MeshData().box(0, 0.5, 0, 2, 0.2, 2, 0x888888), [0, 0.3, 0], 0.3, 0.2, 0)).toBe(0);
  });

  it('gives every car wheel room to ride over ordinary bumps before the drawn wheel stops', () => {
    for (const spec of cars) {
      for (const mount of carModel(spec).wheels) {
        // A 3 cm road ripple at 25 m/s compresses every car's springs about 4 cm. The coupe's front
        // tire, swung to the wider full lock (2026-12-04), keeps 4.7 cm under its fender.
        expect(mount.bump, spec.name).toBeGreaterThan(0.045);
        expect(mount.bump, spec.name).toBeLessThan(1);
      }
    }
  });
});

describe("the driver's cockpit", () => {
  it.each(cars.filter((s) => !s.tracks && !s.open && s.style in shapeStyles).map((s) => [s.name, s] as const))(
    '%s keeps its dashboard behind the windshield and the steering wheel behind the dashboard',
    (_, spec) => {
      const { windshield, dash, wheelZ, wheelY } = cabinLayout(spec);
      const [[z0, y0], [z1, y1]] = windshield;
      expect(dash.back).toBeGreaterThan(dash.front);
      expect(wheelZ).toBeGreaterThan(dash.back);
      expect(wheelZ).toBeLessThan(spec.eye[2]);
      // Risen over the hood, the dashboard starts behind the windshield's glass at its top, and
      // the wheel stays a forearm from the driver's eye.
      if (dash.top > y0) {
        expect(dash.front).toBeGreaterThanOrEqual(z0 + ((dash.top - y0) * (z1 - z0)) / (y1 - y0) - 1e-9);
        expect(spec.eye[2] - wheelZ).toBeGreaterThan(0.3);
      }
      // A driver sitting well above the beltline sees the dashboard over it, and the wheel's rim.
      if (spec.eye[1] - y0 >= 0.12) {
        expect(dash.top).toBeGreaterThan(y0);
        expect(wheelY + 0.17 * Math.cos(0.5)).toBeGreaterThan(y0);
      }
    },
  );
});

describe('the Maluch (Fiat 126p)', () => {
  const spec = specs.maluch as CarSpec;
  const s = carShape(spec);
  const roof = Math.max(...s.cabin.map(([, y]) => y));
  const f = { ra: spec.wheelbase / 2 - spec.cgBehind };

  // Measured off its sheet (specs/50-vehicle-silhouettes.md#closer-fit).
  it('is mostly greenhouse: a short nose, a long roof, and a short tail', () => {
    const [start] = s.cabin[0],
      [end] = s.cabin[s.cabin.length - 1];
    expect((end - start) / spec.length).toBeGreaterThan(0.6);
    expect(start - s.front).toBeLessThan(0.85);
    // The roof, within 4 cm of its crown, is over a metre long and reaches back toward the rear wheel.
    const crown = s.cabin.filter(([, y]) => y > roof - 0.04).map(([z]) => z);
    expect(Math.max(...crown) - Math.min(...crown)).toBeGreaterThan(0.95);
    expect(Math.max(...crown)).toBeGreaterThan(f.ra - 0.6);
  });

  it('drops the rear window steeply onto an engine lid that keeps falling to the tail', () => {
    const [end, belt] = s.cabin[s.cabin.length - 1];
    const tail = s.top.filter(([z]) => z >= end);
    expect(tail[0]).toEqual([end, belt]);
    for (let i = 1; i < tail.length; i++) expect(tail[i][1]).toBeLessThan(tail[i - 1][1]);
    // A rear-engined car: the tail is no taller than the nose.
    expect(tail[tail.length - 1][1]).toBeLessThanOrEqual(s.top[0][1] + 1e-9);
    // The rear window falls at 50-60° down to the lid, which slopes on more gently.
    const i = s.glassEdges.lastIndexOf(true);
    const slope = ([za, ya]: [number, number], [zb, yb]: [number, number]) => (ya - yb) / (zb - za);
    const glass = slope(s.cabin[i], s.cabin[i + 1]);
    expect(glass).toBeGreaterThan(1.2);
    expect(glass).toBeLessThan(1.75);
    expect(slope(s.cabin[i + 1], tail[1])).toBeLessThan(glass);
  });

  it('cuts its side glass along a raked C-pillar, wide at the roof', () => {
    const end = s.sideGlassEnd as [[number, number], [number, number]];
    expect(Array.isArray(end)).toBe(true);
    const [[, yLow], [zTop, yTop]] = end;
    const [last] = s.cabin[s.cabin.length - 1];
    expect(yTop).toBeGreaterThan(yLow);
    expect(last - zTop).toBeGreaterThan(0.3);
    expect(zTop).toBeLessThanOrEqual(Math.max(...s.cabin.filter(([, y]) => y > roof - 0.04).map(([z]) => z)));
  });

  it('seats the driver well back from the windshield, and the rear seat ahead of the engine', () => {
    const [cowl] = s.cabin[0];
    expect(spec.eye[2] - cowl).toBeGreaterThan(0.6);
    const rear = seatPoints(spec)[2];
    expect(rear[2]).toBeLessThan(s.cabin[s.cabin.length - 2][0]);
    // Room for a head under the sloping back.
    const k = s.cabin.findIndex(([z]) => z >= rear[2]);
    const [za, ya] = s.cabin[k - 1],
      [zb, yb] = s.cabin[k];
    expect(ya + ((yb - ya) * (rear[2] - za)) / (zb - za)).toBeGreaterThan(rear[1] + 0.15);
  });
});

describe('car form (specs/07-low-poly-look.md#cars)', () => {
  const town = cars.filter((s) => !s.tracks && s.style in shapeStyles);
  const upright = ['offroad', 'maluch'];
  const deg = (r: number) => (r * 180) / Math.PI;
  // A paint no trim uses, so the body's own faces can be told from its trim.
  const paint = 0x3c8f4a;
  const rgbOf = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
  /** Whether a face is a shade of `base` (its sunlit gradient): the same hue, 55–130% as bright. */
  const shadeOf = (m: MeshData, t: number, base: number) => {
    const b = rgbOf(base);
    for (let v = t * 3; v < t * 3 + 3; v++) {
      const c = [m.colors[v * 4], m.colors[v * 4 + 1], m.colors[v * 4 + 2]];
      const lc = Math.hypot(...c),
        lb = Math.hypot(...b);
      if ((c[0] * b[0] + c[1] * b[1] + c[2] * b[2]) / (lc * lb || 1) < 0.995 || lc / lb < 0.55 || lc / lb > 1.3) return false;
    }
    return true;
  };
  const faceNormal = (m: MeshData, t: number): Vec3 => {
    const p = m.positions.slice(t * 9, t * 9 + 9);
    const n = cross([p[3] - p[0], p[4] - p[1], p[5] - p[2]], [p[6] - p[0], p[7] - p[1], p[8] - p[2]]);
    const l = Math.hypot(...n) || 1;
    return [n[0] / l, n[1] / l, n[2] / l];
  };
  /** Where the faces `keep` picks cross the plane where coordinate `axis` is `at`: segments in the other two. */
  const slice = (m: MeshData, axis: 1 | 2, at: number, keep: (t: number) => boolean) => {
    const [u, w] = axis === 2 ? [0, 1] : [0, 2];
    const out: { a: [number, number]; b: [number, number]; n: Vec3 }[] = [];
    const p = m.positions;
    for (let t = 0; t < p.length / 9; t++) {
      if (!keep(t)) continue;
      const pts: [number, number][] = [];
      for (let k = 0; k < 3; k++) {
        const i = t * 9 + k * 3,
          j = t * 9 + ((k + 1) % 3) * 3;
        const da = p[i + axis] - at,
          db = p[j + axis] - at;
        if (da < 0 !== db < 0) {
          const f = da / (da - db);
          pts.push([p[i + u] + (p[j + u] - p[i + u]) * f, p[i + w] + (p[j + w] - p[i + w]) * f]);
        }
      }
      if (pts.length === 2) out.push({ a: pts[0], b: pts[1], n: faceNormal(m, t) });
    }
    return out;
  };
  /** The highest of the segments over `x`. */
  const topAt = (segments: ReturnType<typeof slice>, x: number) => {
    let top = -Infinity;
    for (const { a, b } of segments)
      if ((a[0] - x) * (b[0] - x) <= 0 && a[0] !== b[0]) top = Math.max(top, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]));
    return top;
  };
  const roofColor = (spec: CarSpec) => {
    const s = carShape(spec);
    return s.roofPaint ?? paint;
  };
  const sideGlass = (spec: CarSpec) => {
    const m = carModel(spec, paint);
    const tris: number[] = [];
    for (const pane of m.panes!.filter((p) => p.kind === 'window'))
      for (let t = pane.start / 3; t < pane.end / 3; t++) if (Math.abs(faceNormal(m.body, t)[0]) > 0.7) tris.push(t);
    return { m, tris };
  };

  // The real car each style is traced from, and its windshield's lean from the horizontal there.
  const reference: Record<string, [string, number]> = {
    hatchback: ['VW Golf GTI (Mk2)', 37.7],
    compact: ['Dodge Neon (1996)', 25],
    sedan: ['BMW 3 Series (F30)', 28],
    police: ['Ford Crown Victoria', 31.1],
    coupe: ['Honda Civic Si Coupe (1999)', 27],
    sport: ['Porsche 718 Cayman GT4', 27.9],
    // The Sienna's and the S123's as their sheets draw them (spec 50, closer fit).
    minivan: ['Toyota Sienna', 28.7],
    suv: ['Ford Explorer (2017)', 32],
    wagon: ['Mercedes-Benz W123 estate', 34.7],
    rs6: ['Audi RS 6 Avant', 26.7],
    pickup: ['Toyota pickup (1985)', 43.6],
  };

  it.each(town.map((s) => [s.name, s] as const))('%s leans its windshield back like the real car, over the front axle and ahead of the driver', (_, spec) => {
    const s = carShape(spec);
    // The windshield: the first run of glass up the cabin's profile (a cowl may stand below it).
    const first = s.glassEdges.indexOf(true);
    let last = first;
    while (first > 0 && s.glassEdges[last + 1]) last++;
    const [z0, y0] = s.cabin[first],
      [z1, y1] = s.cabin[last + 1];
    const rake = deg(Math.atan2(s.cabin[first + 1][1] - y0, s.cabin[first + 1][0] - z0));
    const real = reference[spec.style];
    if (upright.includes(spec.style)) expect(rake).toBeGreaterThan(44);
    else if (real) expect(Math.abs(rake - real[1]), real[0]).toBeLessThan(2.5);
    else {
      expect(rake).toBeGreaterThan(26);
      expect(rake).toBeLessThan(34);
    }
    expect(z0).toBeGreaterThan(-spec.wheelbase / 2 - spec.cgBehind);
    // The Nightcar's driver sits forward under its glass canopy.
    if (spec.style !== 'nightcar') expect(z1 - spec.eye[2]).toBeLessThanOrEqual(0.15);
    expect(y1 - spec.eye[1]).toBeGreaterThan(0.18);
    // The driver sits high enough to see out over the dashboard, as in the real car.
    if (real) expect(spec.eye[1] - y0).toBeGreaterThan(0.125);
  });

  it.each(town.map((s) => [s.name, s] as const))('%s crowns its roof and rounds it soft', (_, spec) => {
    const m = carModel(spec, paint).body;
    const s = carShape(spec);
    const roof = Math.max(...s.cabin.map(([, y]) => y));
    const flat = s.cabin.filter(([, y]) => y >= roof - 0.02).map(([z]) => z);
    const color = roofColor(spec);
    const cut = slice(m, 2, (Math.min(...flat) + Math.max(...flat)) / 2, (t) => shadeOf(m, t, color));
    // The crown's edge: the outermost face that is nearly level (the rail's steps are steeper).
    const edge = Math.max(...cut.filter((c) => c.n[1] > 0.97 && Math.min(c.a[1], c.b[1]) > roof - 0.15).flatMap((c) => [Math.abs(c.a[0]), Math.abs(c.b[0])]));
    const rise = topAt(cut, 0) - topAt(cut, 0.8 * edge);
    expect(rise).toBeGreaterThan(spec.style === 'offroad' ? 0.01 : 0.02);
    expect(rise).toBeLessThan(0.05);
    // Soft: the roof's corners carry normals shared with their neighbors, not their own face's.
    let soft = 0,
      all = 0;
    for (let t = 0; t < m.triangleCount; t++) {
      const n = faceNormal(m, t);
      if (n[1] < 0.9 || !shadeOf(m, t, color) || m.positions[t * 9 + 1] < roof - 0.12) continue;
      for (let v = t * 3; v < t * 3 + 3; v++) {
        all++;
        if (n[0] * m.normals[v * 3] + n[1] * m.normals[v * 3 + 1] + n[2] * m.normals[v * 3 + 2] < Math.cos((0.3 * Math.PI) / 180)) soft++;
      }
    }
    expect(all).toBeGreaterThan(0);
    expect(soft / all).toBeGreaterThan(0.8);
  });

  it.each(town.map((s) => [s.name, s] as const))('%s glazes most of its cabin side, from near the beltline to near the roof', (_, spec) => {
    const s = carShape(spec);
    const { m, tris } = sideGlass(spec);
    const ys = tris.flatMap((t) => [0, 1, 2].map((k) => m.body.positions[t * 9 + k * 3 + 1]));
    const belt = s.cabin[0][1],
      roof = Math.max(...s.cabin.map(([, y]) => y));
    expect((Math.max(...ys) - Math.min(...ys)) / (roof - belt)).toBeGreaterThan(0.5);
    expect(Math.min(...ys) - belt).toBeLessThan(0.06);
  });

  it.each(town.map((s) => [s.name, s] as const))('%s leans its side glass in and narrows its cabin toward the back', (_, spec) => {
    const { m, tris } = sideGlass(spec);
    expect(tris.length).toBeGreaterThan(0);
    for (const t of tris) {
      const n = faceNormal(m.body, t);
      const lean = deg(Math.atan2(n[1], Math.abs(n[0])));
      if (spec.style === 'offroad') expect(lean).toBeLessThan(5);
      else if (spec.style === 'nightcar') expect(lean).toBeGreaterThan(20);
      else {
        expect(lean).toBeGreaterThan(5);
        // The cars refitted to their sheets lean theirs as the sheets' end views do (spec 50): the
        // Explorer's glass leans in hard over its shoulders.
        expect(lean).toBeLessThan(spec.style in closerFit ? 31 : 20);
      }
    }
    // Along the bottom of the left side's glass, front to back.
    const p = m.body.positions;
    const left = tris.flatMap((t) => [0, 1, 2].map((k) => t * 9 + k * 3)).filter((i) => p[i] < 0);
    const low = Math.min(...left.map((i) => p[i + 1]));
    // (The Nightcar's sill rises a little toward the back.)
    const bottom = left.filter((i) => p[i + 1] < low + 0.03);
    const front = bottom.reduce((a, b) => (p[b + 2] < p[a + 2] ? b : a)),
      back = bottom.reduce((a, b) => (p[b + 2] > p[a + 2] ? b : a));
    // The cars refitted to their sheets keep the greenhouse as wide at the back as the sheets'
    // rear views draw it (spec 50, closer fit); the One Ten's and the Xtracab's square cabs keep their width to the back.
    if (spec.style === 'offroad' || spec.style === 'pickup') expect(Math.abs(p[back]) / Math.abs(p[front])).toBeCloseTo(1, 2);
    else if (!(spec.style in closerFit)) expect(Math.abs(p[back]) / Math.abs(p[front])).toBeLessThan(0.98);
    else expect(Math.abs(p[back]) / Math.abs(p[front])).toBeLessThan(1.05);
  });

  it.each(town.map((s) => [s.name, s] as const))('%s wraps its windshield at the top corners', (_, spec) => {
    const m = carModel(spec, paint);
    const pane = m.panes!.find((p) => p.kind === 'windshield')!;
    const p = m.body.positions;
    const ids = Array.from({ length: pane.end - pane.start }, (_, k) => (pane.start + k) * 3);
    const ys = ids.map((i) => p[i + 1]);
    const upper = ids.filter((i) => p[i + 1] > (Math.min(...ys) + Math.max(...ys)) / 2);
    const middle = upper.reduce((a, b) => (Math.abs(p[b]) < Math.abs(p[a]) - 1e-6 || (Math.abs(Math.abs(p[b]) - Math.abs(p[a])) <= 1e-6 && p[b + 1] > p[a + 1]) ? b : a));
    const corner = upper.reduce((a, b) => (Math.abs(p[b]) > Math.abs(p[a]) + 1e-6 || (Math.abs(Math.abs(p[b]) - Math.abs(p[a])) <= 1e-6 && p[b + 1] > p[a + 1]) ? b : a));
    // The One Ten's crowned roof drops the screen's top corners a little way down its rake.
    expect(p[corner + 2] - p[middle + 2]).toBeGreaterThan(spec.style === 'offroad' ? -0.07 : 0.03);
  });

  it.each(town.map((s) => [s.name, s] as const))('%s rounds its nose and tail in plan, and keeps the shoulder line a crease', (_, spec) => {
    const m = carModel(spec, paint).body;
    const s = carShape(spec);
    const corners = (end: number, dir: number) => Math.max(cornersAt(end, dir, false), cornersAt(end, dir, true));
    const cornersAt = (end: number, dir: number, raised: boolean) => {
      // Through the body's side, between the rocker and the shoulder at that end: from the
      // clearance, or from a raised sill and lifted ends (a slice there can land on a flat lamp band).
      const lift = !raised ? 0 : end === s.front ? (s.endsLift?.[0] ?? 0) : (s.endsLift?.[1] ?? 0);
      const y = ((raised ? Math.max(spec.clearance, s.sill ?? 0) : spec.clearance) + lift + 0.13 + interpTop(s.top, end) - 0.07) / 2;
      const cut = slice(m, 1, y, (t) => shadeOf(m, t, paint)).flatMap((c) => [c.a, c.b]);
      // Behind the nose's (or tail's) face, which a slice cuts at every x.
      const near = cut.filter(([x, z]) => x < 0 && (z - end) * dir < 0.45 && (z - end) * dir > 0.005);
      const xs = near.map(([x]) => Math.abs(x));
      const lo = Math.min(...xs),
        hi = Math.max(...xs);
      return new Set(xs.filter((x) => x > lo + 0.005 && x < hi - 0.005).map((x) => x.toFixed(3))).size;
    };
    expect(corners(s.front, 1)).toBeGreaterThanOrEqual(2);
    if (spec.style !== 'offroad') expect(corners(s.back, -1)).toBeGreaterThanOrEqual(2);
    // The shoulder line: where the side's vertical faces meet the rounding above them, the
    // corners keep two normals.
    const p = m.positions,
      n = m.normals;
    const byPlace = new Map<string, number[]>();
    for (let v = 0; v < m.vertexCount; v++) {
      // The rally cars' sides stand in behind their arches (specs/86-rally-cars.md).
      if (Math.abs(p[v * 3]) < spec.width / 2 - (archDepth[spec.style] ? 0.06 : 0.002)) continue;
      const key = p.slice(v * 3, v * 3 + 3).map((x) => x.toFixed(4)).join();
      byPlace.set(key, [...(byPlace.get(key) ?? []), v]);
    }
    let creases = 0;
    for (const vs of byPlace.values()) if (vs.some((v) => Math.abs(n[v * 3]) > 0.97) && vs.some((v) => n[v * 3 + 1] > 0.4)) creases++;
    expect(creases).toBeGreaterThanOrEqual(4);
  });
});

/** y along a [z, y] polyline. */
function interpTop(points: [number, number][], z: number) {
  if (z <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++)
    if (z <= points[i][0]) {
      const [z0, y0] = points[i - 1],
        [z1, y1] = points[i];
      return z1 === z0 ? y1 : y0 + ((y1 - y0) * (z - z0)) / (z1 - z0);
    }
  return points[points.length - 1][1];
}

function cross(a: number[], b: number[]): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/**
 * Pairs of triangles lying in one plane, facing the same way, overlapping by more than a
 * sliver, in different colors or the same depth layer: the depth buffer can't tell which is
 * in front, so they flicker (z-fighting). Faces a decal layer pulls forward are fine.
 */
function zFighting(mesh: MeshData, tolerance = 0.002) {
  const p = mesh.positions,
    c = mesh.colors;
  type Tri = { n: number[]; d: number; pts: number[][]; color: number[]; layer: number };
  const tris: Tri[] = [];
  for (let i = 0; i < p.length; i += 9) {
    const a = [p[i], p[i + 1], p[i + 2]],
      b = [p[i + 3], p[i + 4], p[i + 5]],
      e = [p[i + 6], p[i + 7], p[i + 8]];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      v = [e[0] - a[0], e[1] - a[1], e[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(n[0], n[1], n[2]);
    if (len < 1e-9) continue;
    const unit = n.map((x) => x / len);
    const k = (i / 3) * 4;
    tris.push({ n: unit, d: unit[0] * a[0] + unit[1] * a[1] + unit[2] * a[2], pts: [a, b, e], color: c.slice(k, k + 3), layer: c[k + 3] });
  }
  // Separating axes in the shared plane: the overlap must be deeper than `tolerance` on every one.
  const overlap = (s: Tri, t: Tri) => {
    const axes: number[][] = [];
    for (const tri of [s, t])
      for (let j = 0; j < 3; j++) {
        const q = tri.pts[j],
          r = tri.pts[(j + 1) % 3];
        const edge = [r[0] - q[0], r[1] - q[1], r[2] - q[2]];
        axes.push([s.n[1] * edge[2] - s.n[2] * edge[1], s.n[2] * edge[0] - s.n[0] * edge[2], s.n[0] * edge[1] - s.n[1] * edge[0]]);
      }
    for (const axis of axes) {
      const l = Math.hypot(axis[0], axis[1], axis[2]);
      if (l < 1e-12) continue;
      const proj = (tri: Tri) => tri.pts.map((q) => (q[0] * axis[0] + q[1] * axis[1] + q[2] * axis[2]) / l);
      const ps = proj(s),
        pt = proj(t);
      if (Math.min(Math.max(...ps), Math.max(...pt)) - Math.max(Math.min(...ps), Math.min(...pt)) < tolerance) return false;
    }
    return true;
  };
  const found: string[] = [];
  for (let i = 0; i < tris.length; i++)
    for (let j = i + 1; j < tris.length; j++) {
      const s = tris[i],
        t = tris[j];
      // Shades of one paint (its sunlit gradient) flicker invisibly.
      if (s.layer !== t.layer || Math.max(...s.color.map((x, k) => Math.abs(x - t.color[k]))) <= 16) continue;
      if (s.n[0] * t.n[0] + s.n[1] * t.n[1] + s.n[2] * t.n[2] < 0.9999) continue;
      // Every corner of each within a millimeter of the other's plane.
      const off = (a: Tri, b: Tri) => b.pts.some((q) => Math.abs(a.n[0] * q[0] + a.n[1] * q[1] + a.n[2] * q[2] - a.d) > 0.001);
      if (off(s, t) || off(t, s)) continue;
      if (overlap(s, t)) found.push(`(${s.pts[0].map((x) => x.toFixed(2))}) ${s.color.join()} / ${t.color.join()}`);
    }
  return found;
}

describe('no flickering faces', () => {
  it('finds two faces drawn in one place', () => {
    const doubled = new MeshData().box(0, 0, 0, 1, 1, 1, 0x888888).box(0.4, 0, 0, 0.2, 0.2, 0.2, 0x222222);
    expect(zFighting(doubled).length).toBeGreaterThan(0);
    const proud = new MeshData().box(0, 0, 0, 1, 1, 1, 0x888888).box(0.41, 0, 0, 0.2, 0.2, 0.2, 0x222222);
    expect(zFighting(proud)).toEqual([]);
  });

  it.each((['plane', 'cub', 'beaver', 'spooky', 'jet', 'f16'] as const).map((id) => [specs[id].name, specs[id] as PlaneSpec] as const))(
    "%s's stowed flaps don't flicker against its wing (specs/05-flight.md#flaps)",
    (_, spec) => {
      const model = vehicleModel(spec);
      const both = new MeshData().append(model.body);
      for (const f of model.flaps ?? []) {
        expectWellFormed(f.mesh);
        both.append(f.mesh, (p) => [p[0] + f.hinge[0], p[1] + f.hinge[1], p[2] + f.hinge[2]]);
      }
      expect(model.flaps).toHaveLength(2);
      // Only what the flaps add: a few hidden seams in the bodies themselves are another matter.
      const body = new Set(zFighting(model.body));
      expect([...new Set(zFighting(both))].filter((pair) => !body.has(pair))).toEqual([]);
    },
  );

  it.each(Object.values(specs).filter((s): s is CarSpec => s.kind === 'car').map((s) => [s.name, s] as const))(
    "%s's body has no trim lying flush in another color",
    (_, spec) => {
      expect([...new Set(zFighting(carModel(spec).body))]).toEqual([]);
    },
  );
});

describe('park liveries (specs/45-mesozoic-mountain.md#vehicles)', () => {
  const rgb = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
  /** The body's vertices, as [x, y, z, r, g, b, up] (the last its face's upward lean). */
  const vertices = (mesh: MeshData) => Array.from({ length: mesh.vertexCount }, (_, i) => [...mesh.positions.slice(i * 3, i * 3 + 3), ...mesh.colors.slice(i * 4, i * 4 + 3), mesh.normals[i * 3 + 1]]);
  const reddish = (v: number[]) => v[3] > 120 && v[4] < 0.45 * v[3] && v[5] < 0.45 * v[3];
  const greenish = (v: number[]) => v[4] > 1.15 * v[3] && v[4] > 1.4 * v[5] && v[4] > 120;
  const yellowish = (v: number[]) => v[3] > 150 && v[4] > 0.75 * v[3] && v[5] < 0.35 * v[4] && v[4] <= 1.05 * v[3];
  const tanish = (v: number[]) => {
    const [r, g, b] = rgb(parkPaint.ranger);
    const f = v[4] / g;
    return f > 0.6 && f < 1.15 && Math.abs(v[3] - r * f) < 5 && Math.abs(v[5] - b * f) < 5;
  };
  const cases = [
    ['tour car', specs.suv as CarSpec, parkPaint.tour],
    ['ranger truck', specs.offroad as CarSpec, parkPaint.ranger],
    ['rescue truck', specs.humvee as CarSpec, parkPaint.ranger],
  ] as const;

  it.each(cases)('paints the %s, keeping its shape and with no flicker', (_, spec, paint) => {
    const plain = carModel(spec).body,
      park = carModel(spec, paint).body;
    expectWellFormed(park);
    const a = plain.bounds(),
      b = park.bounds();
    for (let k = 0; k < 3; k++) {
      expect(Math.abs(b.min[k] - a.min[k])).toBeLessThan(0.03);
      expect(Math.abs(b.max[k] - a.max[k])).toBeLessThan(0.03);
    }
    expect([...new Set(zFighting(park))]).toEqual([]);
    sameArrays(park, carModel(spec, paint).body);
    // Cutting the paint at the fade's edges and round the claw marks adds a few hundred.
    // The refitted Explorer's livery cuts a few more panels (specs/50-vehicle-silhouettes.md#closer-fit).
    expect(park.triangleCount).toBeLessThan(plain.triangleCount + 750);
    // The badge on both front doors: amber.
    const [ar, ag, ab] = rgb(parkBadge.amber);
    const amber = vertices(park).filter((v) => Math.abs(v[3] - ar) < 3 && Math.abs(v[4] - ag) < 3 && Math.abs(v[5] - ab) < 3);
    expect(amber.some((v) => v[0] < -spec.width * 0.4)).toBe(true);
    expect(amber.some((v) => v[0] > spec.width * 0.4)).toBe(true);
    // Claw marks: red low on both sides.
    for (const side of [-1, 1]) expect(vertices(park).some((v) => v[0] * side > spec.width * 0.4 && v[1] < spec.height * 0.55 && reddish(v))).toBe(true);
  });

  it('fades the tour car from yellow below to green above, under a red roof', () => {
    const spec = specs.suv as CarSpec;
    const all = vertices(carModel(spec, parkPaint.tour).body);
    const side = all.filter((v) => Math.abs(v[0]) > spec.width * 0.35);
    const mean = (list: number[][]) => list.reduce((t, v) => t + v[1], 0) / list.length;
    expect(side.filter(yellowish).length).toBeGreaterThan(10);
    expect(side.filter(greenish).length).toBeGreaterThan(10);
    expect(mean(side.filter(greenish))).toBeGreaterThan(mean(side.filter(yellowish)) + 0.2);
    expect(all.some((v) => v[1] > spec.height - 0.15 && reddish(v))).toBe(true);
  });

  it.each(cases.slice(1))('paints the %s tan with a red hood', (_, spec, paint) => {
    const all = vertices(carModel(spec, paint).body);
    const nose = -spec.wheelbase / 2 - spec.cgBehind - spec.frontOverhang;
    expect(all.filter(tanish).length).toBeGreaterThan(all.length / 10);
    expect(all.some((v) => v[2] < nose + 1 && v[1] > 0.8 && v[6] > 0.6 && reddish(v))).toBe(true);
  });

  it('leaves other paints alone', () => {
    const spec = specs.suv as CarSpec;
    sameArrays(carModel(spec, 0x22aa44).body, carModel(spec, 0x22aa44).body);
    expect(vertices(carModel(spec, 0x22aa44).body).some((v) => Math.abs(v[3] - rgb(parkBadge.amber)[0]) < 3 && Math.abs(v[4] - rgb(parkBadge.amber)[1]) < 3)).toBe(false);
  });
});

describe('every vehicle model', () => {
  // An aircraft's lights are uploaded whenever it has them, and an empty mesh can't be: the game
  // failed to start when the hang glider, which has none, got empty ones.
  it.each(Object.entries(specs))('%s has no empty light meshes', (_, spec) => {
    const empty: string[] = [];
    const visit = (value: unknown, path: string) => {
      if (value instanceof MeshData) {
        if (value.vertexCount === 0 && path.startsWith('navLights')) empty.push(path);
      } else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) visit(v, path ? `${path}.${k}` : k);
    };
    visit(vehicleModel(spec), '');
    expect(empty).toEqual([]);
  });
});

describe('plane models', () => {
  it.each(planes.map((s) => [s.style, s] as const))('%s matches its spec', (_, spec) => {
    const model = planeModel(spec);
    expectWellFormed(model.body);
    expectWellFormed(model.wheel);
    expect(signedVolume(model.body)).toBeGreaterThan(0);
    expect(model.body.triangleCount).toBeLessThan(3000);
    const { min, max } = model.body.bounds();
    near(max[0] - min[0], spec.wingspan, 0.04);
    near(max[1], spec.height, 0.05);
    expect(min[1]).toBeGreaterThanOrEqual(-1e-6);
    // Length includes the spinning propeller and spinner where there is one.
    let front = min[2];
    if (model.propeller) front = Math.min(front, model.propeller.hub[2] + model.propeller.mesh.bounds().min[2]);
    near(max[2] - front, spec.length, 0.05);

    // Wingtips sit at the wing height that physics uses for wingtip strikes.
    const p = model.body.positions;
    const tips = { left: [] as number[], right: [] as number[] };
    for (let i = 0; i < p.length; i += 3) {
      if (p[i] < -spec.wingspan / 2 + 0.15) tips.left.push(p[i + 1]);
      if (p[i] > spec.wingspan / 2 - 0.15) tips.right.push(p[i + 1]);
    }
    for (const ys of [tips.left, tips.right]) {
      expect(ys.length).toBeGreaterThan(0);
      const mid = (Math.min(...ys) + Math.max(...ys)) / 2;
      expect(Math.abs(mid - spec.wingHeight)).toBeLessThan(0.25);
    }

    // Skids and floats have no wheels to draw.
    // So has the hang glider: you stand on your own feet.
    expect(model.wheels).toHaveLength(spec.pads || spec.feet ? 0 : 3);
    model.wheels.forEach((mount, i) => {
      expect(mount.steer).toBe(i === 0);
      expect(mount.radius).toBeCloseTo(spec.wheelRadius, 6);
      expect(mount.position[0]).toBeCloseTo(spec.gear[i][0], 6);
      expect(mount.position[1]).toBeCloseTo(spec.gear[i][1] + spec.wheelRadius, 6);
      expect(mount.position[2]).toBeCloseTo(spec.gear[i][2], 6);
    });
    const wheel = model.wheel.bounds();
    near(wheel.max[1] - wheel.min[1], spec.wheelRadius * 2, 0.04);
    expect(Math.abs(wheel.max[0] + wheel.min[0])).toBeLessThan(1e-6);

    if (spec.propeller && !spec.propellers) {
      expect(model.propeller).toBeDefined();
      expect(model.propeller!.hub).toEqual(spec.propeller);
      expectWellFormed(model.propeller!.mesh);
      const prop = model.propeller!.mesh.bounds();
      // Centered across; a three-bladed propeller reaches higher above the hub than below it.
      expect(Math.abs(prop.max[0] + prop.min[0])).toBeLessThan(0.1);
      expect(prop.max[1]).toBeGreaterThanOrEqual(-prop.min[1] - 0.1);
      expect(prop.max[1] - prop.min[1]).toBeGreaterThan(1.5);
      expect(prop.max[2] - prop.min[2]).toBeLessThan(0.7);
      // The blade tips clear the ground.
      expect(spec.propeller![1] + prop.min[1]).toBeGreaterThan(0.1);
    } else expect(model.propeller).toBeUndefined();

    for (let k = 0; k < 3; k++) {
      expect(spec.eye[k]).toBeGreaterThan(min[k]);
      expect(spec.eye[k]).toBeLessThan(max[k]);
    }
    sameArrays(model.body, planeModel(spec).body);
  });
});

/** Joint positions in the person's frame, following each part's parent chain (rest pose). */
function jointAt(person: PersonModel, part: keyof PersonModel['parts']): [number, number, number] {
  const p = person.parts[part];
  const base = p.parent ? jointAt(person, p.parent) : [0, 0, 0];
  return [base[0] + p.pivot[0], base[1] + p.pivot[1], base[2] + p.pivot[2]];
}

function personBounds(person: PersonModel) {
  let low = Infinity,
    high = -Infinity;
  for (const name of Object.keys(person.parts) as (keyof PersonModel['parts'])[]) {
    const b = partSurface(person, name).bounds();
    const y = jointAt(person, name)[1];
    low = Math.min(low, y + b.min[1]);
    high = Math.max(high, y + b.max[1]);
  }
  return { low, high };
}

describe('monsters', () => {
  it('builds the sea’s, small enough', () => {
    for (const m of [scuttlerModel(), swimmerModel()]) {
      expectWellFormed(m);
      expect(m.triangleCount).toBeLessThan(700);
    }
  });

  // They had townspeople's faces, smile and all.
  it('gives each a scowl, teeth and eyes of its own', () => {
    for (const kind of ['zombie', 'runner', 'brute'] as const)
      for (let v = 0; v < 6; v++) {
        const { mesh } = personModel(monsterLook(kind, v)).parts.head;
        const points = (color: number) => {
          const out: number[][] = [];
          for (let i = 0; i < mesh.vertexCount; i++)
            if (((mesh.colors[i * 4] << 16) | (mesh.colors[i * 4 + 1] << 8) | mesh.colors[i * 4 + 2]) === color) out.push(mesh.positions.slice(i * 3, i * 3 + 3));
          return out;
        };
        const { eye, teeth } = monsterFaces[kind];
        expect(points(teeth).length, kind).toBeGreaterThan(20);
        expect(points(eye).length, kind).toBeGreaterThan(8);
        expect(points(eyeWhite), kind).toHaveLength(0);
        // The maw below the eyes: its top edge is highest in the middle.
        const low = Math.min(...points(eye).map((p) => p[1]));
        const maw = points(mawColor).filter((p) => p[1] < low);
        const wide = Math.max(...maw.map((p) => p[0]));
        const top = (from: number, to: number) => Math.max(...maw.filter((p) => Math.abs(p[0]) >= from * wide && Math.abs(p[0]) <= to * wide).map((p) => p[1]));
        expect(top(0.95, 1), kind).toBeLessThan(top(0, 0.2) - 0.005);
      }
  });

  it('builds every monster look and both slimes', () => {
    for (const kind of ['zombie', 'runner', 'brute'] as const)
      for (let v = 0; v < 6; v++) {
        const model = personModel(monsterLook(kind, v));
        for (const name of Object.keys(model.parts) as (keyof PersonModel['parts'])[]) expectWellFormed(partSurface(model, name));
      }
    for (const small of [false, true]) {
      const m = slimeModel(small);
      expectWellFormed(m);
      expect(m.triangleCount).toBeLessThan(500);
      // It sits on the ground.
      expect(Math.min(...m.positions.filter((_, i) => i % 3 === 1))).toBeCloseTo(0, 1);
    }
  });
});

describe('weapons', () => {
  it.each(['bat', 'pistol', 'shotgun', 'rifle', 'rpg'] as const)('%s is well formed, small, and points forward', (id) => {
    const m = weaponModel(id);
    expectWellFormed(m);
    expect(m.triangleCount).toBeLessThan(600);
    const zs = m.positions.filter((_, i) => i % 3 === 2);
    // The business end is ahead of the grip, where shots come from.
    expect(Math.min(...zs)).toBeCloseTo(weaponGrips[id].muzzle[2], 2);
    // Something to hold at each grip, and against the shoulder.
    const near = (p: readonly number[]) => Math.min(...zs.map((z, i) => Math.hypot(m.positions[i * 3] - p[0], m.positions[i * 3 + 1] - p[1], z - p[2])));
    const { right, left, butt } = weaponGrips[id];
    for (const p of butt ? [right, left, butt] : [right, left]) expect(near(p)).toBeLessThan(0.1);
  });
});

describe('animals', () => {
  it.each(['golden', 'chestnut', 'doe', 'lion'] as const)('%s has a shaped cheek, a joined shoulder and a distinct haunch', kind => {
    const { parts, depth, muzzle } = animalModel(kind);
    // A rib cage and a tucked flank built across the whole body.
    const zs = parts.body.mesh.positions.filter((_, i) => i % 3 === 2);
    const rings = new Map<number, number>();
    for (const z of zs) rings.set(z, 1 + (rings.get(z) ?? 0));
    expect([...rings.values()].filter(n => n >= 30).length).toBeGreaterThanOrEqual(5);
    const front = parts.frontLeftUpper.mesh, back = parts.backLeftUpper.mesh;
    expect(front.bounds().max[1]).toBeGreaterThan(depth * 0.18);
    expect(back.bounds().max[1]).toBeGreaterThan(depth * 0.18);
    expect(back.bounds().max[2] - back.bounds().min[2]).toBeGreaterThan((front.bounds().max[2] - front.bounds().min[2]) * 1.1);
    // At least three cross-sections between the cheeks and the end of the nose.
    const p = parts.head.mesh.positions;
    const stations = new Map<number, number>();
    for (let i = 0; i < p.length; i += 3) {
      const z = p[i + 2];
      if (z < muzzle[2] * 0.5 && z >= muzzle[2]) stations.set(z, Math.max(stations.get(z) ?? 0, Math.abs(p[i])));
    }
    expect([...stations.values()].filter(width => width > 0.025).length).toBeGreaterThanOrEqual(3);
    expect(parts.head.mesh.bounds().min[2]).toBeCloseTo(muzzle[2], 1);
  });


  it.each(animalKinds.map((k) => [k] as const))('%s is well formed, in budget, and stands on its feet', (kind) => {
    const model = animalModel(kind);
    let triangles = 0,
      lowest = Infinity;
    for (const part of Object.values(model.parts)) {
      expectWellFormed(part.mesh);
      triangles += part.mesh.triangleCount;
    }
    expect(triangles).toBeLessThan(900);
    // Straight legs hang from the body to the ground: each lower leg's lowest point, through
    // the body, upper leg and lower leg pivots, is at y = 0.
    for (const leg of ['frontLeft', 'frontRight', 'backLeft', 'backRight'] as const) {
      const upper = model.parts[`${leg}Upper`],
        lower = model.parts[`${leg}Lower`];
      expect(upper.parent).toBe('body');
      expect(lower.parent).toBe(`${leg}Upper`);
      const ys = lower.mesh.positions.filter((_, i) => i % 3 === 1);
      const foot = model.parts.body.pivot[1] + upper.pivot[1] + lower.pivot[1] + Math.min(...ys);
      expect(foot).toBeCloseTo(0, 2);
      lowest = Math.min(lowest, foot);
    }
    expect(model.parts.head.parent).toBe('neck');
    expect(lowest).toBeCloseTo(0, 2);
    // Deterministic.
    expect(animalModel(kind).parts.body.mesh.positions).toEqual(model.parts.body.mesh.positions);
  });
});

describe('people', () => {
  it('rolls varied adult and child looks in range', () => {
    const random = seeded(7);
    const adults = Array.from({ length: 40 }, () => randomLook(random));
    const kids = Array.from({ length: 40 }, () => randomLook(random, true));
    for (const look of adults) {
      expect(look.height).toBeGreaterThanOrEqual(1.55);
      expect(look.height).toBeLessThanOrEqual(1.9);
    }
    for (const look of kids) {
      expect(look.height).toBeGreaterThanOrEqual(1.2);
      expect(look.height).toBeLessThanOrEqual(1.4);
    }
    expect(new Set(adults.map((l) => l.skin)).size).toBeGreaterThan(3);
    expect(new Set(adults.map((l) => l.shirt)).size).toBeGreaterThan(4);
    expect(new Set(adults.map((l) => l.hairStyle)).size).toBeGreaterThanOrEqual(8);
    expect(randomLook(seeded(3))).toEqual(randomLook(seeded(3)));
  });

  it('builds people of the requested height with sane pivots', () => {
    const random = seeded(11);
    const looks = [
      ...Array.from({ length: 12 }, () => randomLook(random)),
      ...Array.from({ length: 6 }, () => randomLook(random, true)),
    ];
    for (const look of looks) {
      const person = personModel(look);
      const h = look.height;
      expect(person.height).toBe(h);
      const { low, high } = personBounds(person);
      expect(Math.abs(high - h)).toBeLessThan(h * 0.02);
      expect(Math.abs(low)).toBeLessThan(0.02);
      const parts = Object.fromEntries(Object.entries(person.parts).map(([name, part]) => [name, { ...part, mesh: partSurface(person, name as keyof PersonModel['parts']) }])) as PersonModel['parts'];
      for (const part of Object.values(parts)) expectWellFormed(part.mesh);
      expect(bindPerson(person).mesh.triangleCount).toBeLessThan(1900);
      // Round limbs and heads: eight corners round the thigh's top, the shin's calf, the upper arm and the head.
      const around = (m: MeshData, y: number) => {
        const angles = new Set<string>();
        const p = m.positions;
        for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i + 1] - y) < 1e-6) angles.add(Math.atan2(p[i + 2], p[i]).toFixed(3));
        return angles.size;
      };
      const ys = (m: MeshData) => m.positions.filter((_, i) => i % 3 === 1);
      const roundest = (m: MeshData) => Math.max(...[...new Set(ys(m))].map((y) => around(m, y)));
      expect(roundest(parts.leftThigh.mesh)).toBeGreaterThanOrEqual(8);
      expect(roundest(parts.leftUpperArm.mesh)).toBeGreaterThanOrEqual(8);
      const shinTop = Math.max(...ys(parts.leftShin.mesh));
      expect(Math.max(...[...new Set(ys(parts.leftShin.mesh))].filter((y) => y > shinTop - 0.25).map((y) => around(parts.leftShin.mesh, y)))).toBeGreaterThanOrEqual(8);
      expect(jointAt(person, 'leftUpperArm')[0]).toBeLessThan(0);
      expect(jointAt(person, 'rightUpperArm')[0]).toBeGreaterThan(0);
      expect(jointAt(person, 'leftThigh')[0]).toBeLessThan(0);
      expect(jointAt(person, 'rightThigh')[0]).toBeGreaterThan(0);
      for (const side of ['left', 'right'] as const) {
        const shoulder = jointAt(person, `${side}UpperArm`)[1];
        const elbow = jointAt(person, `${side}Forearm`)[1];
        expect(shoulder).toBeGreaterThan(h * 0.7);
        expect(shoulder).toBeLessThan(h * 0.88);
        expect(elbow).toBeLessThan(shoulder - h * 0.12);
        expect(elbow).toBeGreaterThan(h * 0.5);
        expect(parts[`${side}UpperArm`].parent).toBe('chest');
        expect(parts[`${side}Forearm`].parent).toBe(`${side}UpperArm`);
        const hip = jointAt(person, `${side}Thigh`)[1];
        const knee = jointAt(person, `${side}Shin`)[1];
        expect(hip).toBeGreaterThan(h * 0.4);
        expect(hip).toBeLessThan(h * 0.58);
        expect(knee).toBeGreaterThan(h * 0.18);
        expect(knee).toBeLessThan(hip - h * 0.15);
        expect(parts[`${side}Shin`].parent).toBe(`${side}Thigh`);
        // Each segment hangs below its joint, and the feet reach the ground.
        for (const part of [`${side}UpperArm`, `${side}Forearm`, `${side}Thigh`, `${side}Shin`] as const)
          expect(parts[part].mesh.bounds().max[1]).toBeLessThan(0.1);
        expect(Math.abs(knee + parts[`${side}Shin`].mesh.bounds().min[1])).toBeLessThan(0.02);
      }
      expect(jointAt(person, 'head')[1]).toBeGreaterThan(jointAt(person, 'leftUpperArm')[1]);
      expect(parts.head.mesh.bounds().min[1]).toBeGreaterThan(-0.1);
      // The hips' lowest point is the trousers' seat, or a skirt's hem.
      expect(parts.torso.mesh.bounds().min[1]).toBeGreaterThan(look.bottom === 'skirt' ? -0.25 : -0.1);
      expect(parts.chest.parent).toBe('torso');
      expect(parts.head.parent).toBe('chest');
      expect(parts.chest.mesh.bounds().min[1]).toBeGreaterThan(-0.1);
    }
    const look = randomLook(seeded(5));
    sameArrays(personModel(look).parts.head.mesh, personModel(look).parts.head.mesh);
  });
});

describe('trees', () => {
  const heights = {
    redwood: [26, 38],
    oak: [7, 11],
    bay: [9, 14],
    eucalyptus: [22, 30],
    bush: [1, 2],
  } as const;

  it.each(treeKinds.map((k) => [k] as const))('%s stays in budget and size', (kind) => {
    const budget = kind === 'bush' ? 40 : 120;
    const meshes = [0, 1, 2, 3].map((variant) => treeModel(kind, variant));
    for (const mesh of meshes) {
      expectWellFormed(mesh);
      expect(mesh.triangleCount).toBeLessThan(budget);
      const { min, max } = mesh.bounds();
      expect(Math.abs(min[1])).toBeLessThan(0.3);
      expect(max[1]).toBeGreaterThanOrEqual(heights[kind][0]);
      expect(max[1]).toBeLessThanOrEqual(heights[kind][1]);
      // Rooted at the origin: the crown spreads around the trunk.
      expect(Math.abs(min[0] + max[0])).toBeLessThan((max[0] - min[0]) * 0.5);
      expect(Math.abs(min[2] + max[2])).toBeLessThan((max[2] - min[2]) * 0.5);
    }
    expect(meshes[0].positions).not.toEqual(meshes[1].positions);
    sameArrays(treeModel(kind, 2), meshes[2]);
  });
});

describe('crowns shaped from the LiDAR (specs/07-low-poly-look.md#form)', () => {
  const lum = (m: MeshData, v: number) => 0.3 * m.colors[v * 4] + 0.59 * m.colors[v * 4 + 1] + 0.11 * m.colors[v * 4 + 2];
  const at = (m: MeshData, v: number): Vec3 => [m.positions[v * 3], m.positions[v * 3 + 1], m.positions[v * 3 + 2]];
  const middle = (m: MeshData): Vec3 => {
    const c: Vec3 = [0, 0, 0];
    for (let v = 0; v < m.vertexCount; v++) for (let k = 0; k < 3; k++) c[k] += m.positions[v * 3 + k] / m.vertexCount;
    return c;
  };
  /** How many separate surfaces: triangles joined where they share a corner. */
  const pieces = (m: MeshData) => {
    const parent = Array.from({ length: m.triangleCount }, (_, i) => i);
    const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    const seen = new Map<string, number>();
    for (let v = 0; v < m.vertexCount; v++) {
      const key = at(m, v).map((x) => Math.round(x * 1e4)).join();
      const t = Math.floor(v / 3);
      const other = seen.get(key);
      if (other === undefined) seen.set(key, t);
      else parent[find(t)] = find(other);
    }
    return new Set(parent.map((_, i) => find(i))).size;
  };
  /** How far the crown reaches from its middle at eight headings. */
  const reach = (m: MeshData) => {
    const c = middle(m);
    const out = new Array<number>(8).fill(0);
    for (let v = 0; v < m.vertexCount; v++) {
      const [x, , z] = at(m, v);
      const a = Math.atan2(z - c[2], x - c[0]);
      const k = ((Math.round((a / (Math.PI * 2)) * 8) % 8) + 8) % 8;
      out[k] = Math.max(out[k], Math.hypot(x - c[0], z - c[2]));
    }
    return out;
  };
  const kinds = ['oak', 'bay', 'eucalyptus', 'bush'] as const;

  it.each(kinds.map((k) => [k] as const))('%s: one irregular, lopsided mass, near and close', (kind) => {
    for (const variant of [0, 1, 2, 3])
      for (const rich of [false, true]) {
        const crown = treeParts(kind, variant, rich).crown;
        expect(pieces(crown), `${kind} ${variant}`).toBe(1);
        const r = reach(crown);
        expect(Math.max(...r) / Math.min(...r), `${kind} ${variant}`).toBeGreaterThan(1.15);
      }
  });

  it.each(treeKinds.map((k) => [k] as const))('%s: shaded from its middle, soft across its facets, darker inside and underneath', (kind) => {
    for (const variant of [0, 1, 2, 3])
      for (const rich of [false, true]) {
        const crown = treeParts(kind, variant, rich).crown;
        const name = `${kind} ${variant}${rich ? ' close' : ''}`;
        // Normals point out from the crown's middle (its axis, for a redwood's tiers).
        const c = middle(crown);
        let outward = 0,
          soft = 0;
        for (let v = 0; v < crown.vertexCount; v++) {
          const p = at(crown, v);
          const d: Vec3 = kind === 'redwood' ? [p[0] - c[0], 0, p[2] - c[2]] : [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
          const l = Math.hypot(...d) || 1;
          outward += (crown.normals[v * 3] * d[0] + crown.normals[v * 3 + 1] * d[1] + crown.normals[v * 3 + 2] * d[2]) / l / crown.vertexCount;
        }
        for (let t = 0; t < crown.triangleCount; t++) {
          const n = (k: number) => crown.normals.slice((t * 3 + k) * 3, (t * 3 + k) * 3 + 3);
          if (n(0).some((x, i) => Math.abs(x - n(1)[i]) > 1e-3 || Math.abs(x - n(2)[i]) > 1e-3)) soft++;
        }
        expect(outward, name).toBeGreaterThan(kind === 'redwood' ? 0.3 : 0.6);
        expect(soft / crown.triangleCount, name).toBeGreaterThan(0.8);
        // Lighter on top than underneath, and lighter out on the lobes than in the dents.
        const ys = Array.from({ length: crown.vertexCount }, (_, v) => at(crown, v)[1]).sort((a, b) => a - b);
        const lo = ys[Math.floor(ys.length / 4)],
          hi = ys[Math.floor((ys.length * 3) / 4)];
        const mean = (keep: (v: number) => boolean) => {
          let sum = 0,
            n = 0;
          for (let v = 0; v < crown.vertexCount; v++)
            if (keep(v)) {
              sum += lum(crown, v);
              n++;
            }
          return sum / n;
        };
        expect(mean((v) => at(crown, v)[1] >= hi), name).toBeGreaterThan(mean((v) => at(crown, v)[1] <= lo) * 1.15);
        // Within the middle band of height, the outermost third against the innermost third.
        const band = Array.from({ length: crown.vertexCount }, (_, v) => v).filter((v) => at(crown, v)[1] > lo && at(crown, v)[1] < hi);
        const out = (v: number) => Math.hypot(at(crown, v)[0] - c[0], at(crown, v)[2] - c[2]);
        const byOut = band.slice().sort((a, b) => out(a) - out(b));
        const third = Math.floor(byOut.length / 3);
        const inner = new Set(byOut.slice(0, third)),
          outer = new Set(byOut.slice(-third));
        expect(mean((v) => outer.has(v)), name).toBeGreaterThan(mean((v) => inner.has(v)));
      }
  });

  it('gives redwoods ragged, irregular tiers that droop and narrow to a spire', () => {
    /** The crown's widest reach from the trunk where the plane at height `y` cuts its surface. */
    const slice = (m: MeshData, y: number, heading?: number) => {
      let r = 0;
      for (let t = 0; t < m.triangleCount; t++)
        for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) {
          const p = at(m, t * 3 + i),
            q = at(m, t * 3 + j);
          if ((p[1] - y) * (q[1] - y) > 0 || p[1] === q[1]) continue;
          const k = (y - p[1]) / (q[1] - p[1]);
          const x = p[0] + (q[0] - p[0]) * k,
            z = p[2] + (q[2] - p[2]) * k;
          if (heading !== undefined && Math.abs(Math.atan2(Math.sin(Math.atan2(z, x) - heading), Math.cos(Math.atan2(z, x) - heading))) > 0.3) continue;
          r = Math.max(r, Math.hypot(x, z));
        }
      return r;
    };
    for (const variant of [0, 1, 2, 3])
      for (const rich of [false, true]) {
        const name = `redwood ${variant}${rich ? ' close' : ''}`;
        const crown = treeParts('redwood', variant, rich).crown;
        const { min, max } = crown.bounds();
        // The outline up the tree: a sawtooth, one tooth a tier, each bough layer wider at its
        // drooping tips than the layer just above it.
        const bins = 60;
        const step = (max[1] - min[1]) / bins;
        const r = Array.from({ length: bins }, (_, b) => slice(crown, min[1] + (b + 0.5) * step));
        let teeth = 0;
        // A tooth: a peak (the lowest bin counts) the outline falls 10% from within four bins.
        for (let b = 0; b < bins - 4; b++) if (r[b] >= (r[b - 1] ?? 0) && r[b] > r[b + 1] && Math.min(...r.slice(b + 1, b + 5)) < r[b] * 0.9) teeth++;
        expect(teeth, name).toBeGreaterThanOrEqual(5);
        const widest = Math.max(...r);
        // A spire: the top tenth is a narrow point.
        expect(Math.max(...r.slice(Math.floor(bins * 0.9))), name).toBeLessThan(widest * 0.3);
        // Not round: the tiers reach out unevenly.
        const around = reach(crown);
        expect(Math.max(...around) / Math.min(...around), name).toBeGreaterThan(1.1);
        // Drooping: the lowest bough tips hang below where the lowest tier meets the trunk, and
        // the outer corners are the bottom edges of their tiers, with nothing reaching as far out just under them.
        const corners = Array.from({ length: crown.vertexCount }, (_, v) => at(crown, v));
        const axis = corners.filter((p) => Math.hypot(p[0], p[2]) < widest * 0.15);
        const tips = corners.filter((p) => Math.hypot(p[0], p[2]) > widest * 0.5);
        expect(Math.min(...tips.map((p) => p[1])), name).toBeLessThan(Math.min(...axis.map((p) => p[1])) - 0.2);
        const edges = tips.filter((p) => slice(crown, p[1] - 0.25, Math.atan2(p[2], p[0])) < Math.hypot(p[0], p[2]) * 0.9);
        expect(edges.length / tips.length, name).toBeGreaterThan(0.6);
      }
  });
});

describe('close trees', () => {
  const extent = (m: MeshData) => {
    const { min, max } = m.bounds();
    return { height: max[1], wide: max[0] - min[0], deep: max[2] - min[2] };
  };
  it.each(treeKinds.map((k) => [k] as const))('%s gets a fuller crown on the very same trunk', (kind) => {
    for (const variant of [0, 1, 2, 3]) {
      const usual = treeModel(kind, variant),
        close = treeModel(kind, variant, true);
      expectWellFormed(close);
      expect(close.triangleCount).toBeLessThan(kind === 'bush' ? 140 : 380);
      expect(close.triangleCount).toBeGreaterThan(usual.triangleCount * 1.9);
      sameArrays(treeParts(kind, variant, true).trunk, treeParts(kind, variant).trunk);
      const a = extent(usual),
        b = extent(close);
      near(b.height, a.height, 0.03);
      near(b.wide, a.wide, 0.03);
      near(b.deep, a.deep, 0.03);
      sameArrays(treeModel(kind, variant, true), close);
    }
  });
});

describe('far-away trees', () => {
  it('keeps three redwood whorls, the crown envelope and a substantial trunk in 18 triangles', () => {
    for (const variant of [0, 1, 2, 3]) {
      const { crown, trunk } = treeParts('redwood', variant);
      const far = treeFarModel('redwood', variant);
      expect(far.triangleCount).toBeLessThanOrEqual(18);
      const { min, max } = crown.bounds();
      const points = Array.from({ length: far.vertexCount }, (_, i) => far.positions.slice(i * 3, i * 3 + 3));
      const span = max[1] - min[1];
      const reach = (lo: number, hi: number) => Math.max(...points.filter(([, y]) => y >= min[1] + lo * span && y <= min[1] + hi * span).map(([x, , z]) => Math.hypot(x, z)));
      const radius = (max[0] - min[0] + max[2] - min[2]) / 4;
      expect(reach(0, 0.1)).toBeGreaterThan(radius * 0.8);
      expect(reach(0.22, 0.4)).toBeGreaterThan(radius * 0.7);
      expect(reach(0.5, 0.7)).toBeGreaterThan(radius * 0.45);
      expect(reach(-1, -0.1)).toBeGreaterThan(trunk.bounds().max[0] * 0.8);
      for (const axis of [0, 2]) {
        expect(far.bounds().min[axis]).toBeCloseTo(min[axis]);
        expect(far.bounds().max[axis]).toBeCloseTo(max[axis]);
      }
    }
  });

  it.each(treeKinds.map((k) => [k] as const))('%s keeps its size in a fraction of the triangles', (kind) => {
    for (const variant of [0, 1]) {
      const near = treeModel(kind, variant),
        far = treeFarModel(kind, variant);
      expectWellFormed(far);
      if (kind !== 'bush') expect(far.triangleCount).toBeLessThanOrEqual(Math.max(36, near.triangleCount / 3));
      const a = near.bounds(),
        b = far.bounds();
      expect(b.max[1]).toBeCloseTo(a.max[1], 0);
      const spread = (m: typeof a) => (m.max[0] - m.min[0] + m.max[2] - m.min[2]) / 4;
      expect(Math.abs(spread(b) - spread(a))).toBeLessThan(spread(a) * 0.15);
    }
  });
});

describe('props', () => {
  it.each(propKinds.map((k) => [k] as const))('%s is well formed and in budget', (kind) => {
    const mesh = propModel(kind);
    expectWellFormed(mesh);
    // The park gate's sign spells two words out in blocks.
    expect(mesh.triangleCount).toBeLessThan(kind === 'hangar' || kind === 'parkGate' ? 1200 : 600);
    const { min } = mesh.bounds();
    if (kind === 'sailboat') expect(min[1]).toBeLessThan(0);
    // Seabed things settle partly into the floor; the fallen tree's root plate reaches down the slope beside the road.
    else if (kind === 'reef' || kind === 'wreck') expect(min[1]).toBeLessThan(0.05);
    else if (kind === 'fallenTree') expect(min[1]).toBeCloseTo(-1.4, 1);
    // Its piling goes down past the dock's deck into the bank or the bed.
    else if (kind === 'beaconPole') expect(min[1]).toBeCloseTo(-2.5, 1);
    else expect(Math.abs(min[1])).toBeLessThan(0.05);
    sameArrays(mesh, propModel(kind));
  });

  it('builds the big props at their intended sizes', () => {
    const size = (kind: (typeof propKinds)[number]) => {
      const { min, max } = propModel(kind).bounds();
      return { w: max[0] - min[0], h: max[1], d: max[2] - min[2], min, max };
    };
    const light = size('streetlight');
    expect(light.h).toBeGreaterThan(5.5);
    expect(light.h).toBeLessThan(6.6);
    const boat = size('sailboat');
    expect(boat.h).toBeGreaterThan(8);
    expect(boat.h).toBeLessThan(11);
    const hangar = size('hangar');
    expect(Math.abs(hangar.w - 34)).toBeLessThan(1.5);
    expect(Math.abs(hangar.d - 24)).toBeLessThan(1.5);
    expect(Math.abs(hangar.h - 9)).toBeLessThan(1);
    const tower = size('controlTower');
    expect(tower.h).toBeGreaterThan(13);
    expect(tower.h).toBeLessThan(15.5);
    const gate = size('raceGate');
    expect(gate.w).toBeGreaterThan(12);
    expect(gate.w).toBeLessThan(13.5);
    expect(gate.h).toBeGreaterThan(5.7);
    expect(gate.h).toBeLessThan(6.8);
    const sock = size('windsock');
    expect(sock.max[2]).toBeGreaterThan(1);
  });

  it('repaints the race gate', () => {
    expect(propModel('raceGate', 0, 0x2255dd).colors).not.toEqual(propModel('raceGate').colors);
    expect(propModel('raceGate', 0, 0x2255dd).positions).toEqual(propModel('raceGate').positions);
  });
});

describe('park equipment', () => {
  // Height of the top of each piece [min, max] and, where it matters, its width along x.
  const sizes: Record<ParkKind, { h: [number, number]; w?: [number, number] }> = {
    swings: { h: [2.2, 2.8], w: [3.4, 3.9] },
    playStructure: { h: [3.0, 3.5], w: [3.2, 4.4] },
    slide: { h: [1.6, 2.0] },
    seesaw: { h: [0.9, 1.4], w: [3.4, 3.8] },
    springRider: { h: [0.8, 1.0] },
    climbingDome: { h: [1.9, 2.1], w: [3.3, 3.6] },
    sandbox: { h: [0.25, 0.5], w: [2.9, 3.1] },
    merryGoRound: { h: [0.8, 1.2], w: [2.3, 2.5] },
    basketballHoop: { h: [3.5, 4.2] },
    soccerGoal: { h: [2.3, 2.7], w: [7.2, 7.8] },
    tennisNet: { h: [1.0, 1.2], w: [12.7, 13.0] },
    backstop: { h: [3.8, 4.3], w: [11, 13] },
    bleachers: { h: [1.2, 2.4], w: [5.8, 6.3] },
    fitnessBars: { h: [2.0, 2.4] },
  };
  const playground = new Set<ParkKind>(['swings', 'playStructure', 'slide', 'seesaw', 'springRider', 'climbingDome', 'sandbox', 'merryGoRound', 'fitnessBars']);

  it.each(parkKinds.map((k) => [k] as const))('%s is well formed, in budget, and at its real size', (kind) => {
    const budget = kind === 'playStructure' || kind === 'climbingDome' ? 500 : 300;
    for (let variant = 0; variant < 4; variant++) {
      const mesh = parkModel(kind, variant);
      expectWellFormed(mesh);
      expect(mesh.triangleCount).toBeLessThan(budget);
      const { min, max } = mesh.bounds();
      expect(Math.abs(min[1])).toBeLessThan(0.05);
      expect(max[1]).toBeGreaterThanOrEqual(sizes[kind].h[0]);
      expect(max[1]).toBeLessThanOrEqual(sizes[kind].h[1]);
      const w = sizes[kind].w;
      if (w) {
        expect(max[0] - min[0]).toBeGreaterThanOrEqual(w[0]);
        expect(max[0] - min[0]).toBeLessThanOrEqual(w[1]);
      }
      sameArrays(mesh, parkModel(kind, variant));
    }
    const [a, b] = [parkModel(kind, 0), parkModel(kind, 1)];
    expect(a.positions).toEqual(b.positions);
    if (playground.has(kind)) expect(a.colors).not.toEqual(b.colors);
  });

  it.each(parkKinds.map((k) => [k] as const))('%s has colliders inside its model', (kind) => {
    const colliders = parkColliders(kind);
    if (kind === 'sandbox') expect(colliders).toEqual([]);
    else expect(colliders.length).toBeGreaterThan(0);
    const { min, max } = parkModel(kind).bounds();
    for (const c of colliders) {
      for (const v of [c.x, c.z, c.radius, c.height]) expect(Number.isFinite(v)).toBe(true);
      expect(c.x).toBeGreaterThanOrEqual(min[0] - 0.01);
      expect(c.x).toBeLessThanOrEqual(max[0] + 0.01);
      expect(c.z).toBeGreaterThanOrEqual(min[2] - 0.01);
      expect(c.z).toBeLessThanOrEqual(max[2] + 0.01);
      expect(c.radius).toBeGreaterThan(0);
      expect(c.height).toBeGreaterThan(0);
      expect(c.height).toBeLessThanOrEqual(max[1] + 0.05);
    }
  });

  it('hangs the basketball rim at regulation height in front of the board', () => {
    expect(hoopRim.y).toBeGreaterThanOrEqual(3.0);
    expect(hoopRim.y).toBeLessThanOrEqual(3.1);
    const mesh = parkModel('basketballHoop');
    const p = mesh.positions;
    const rim: number[] = [];
    for (let i = 0; i < p.length; i += 3)
      if (p[i + 1] > 2.5 && Math.abs(Math.hypot(p[i], p[i + 2] - hoopRim.z) - hoopRim.radius) < 0.03) rim.push(p[i + 1]);
    expect(rim.length).toBeGreaterThan(20);
    const mean = rim.reduce((s, y) => s + y, 0) / rim.length;
    expect(mean).toBeGreaterThanOrEqual(3.0);
    expect(mean).toBeLessThanOrEqual(3.1);
    // The rim and backboard hang out toward -z, about 1.2 m from the pole.
    expect(hoopRim.z).toBeLessThan(-1.2);
    expect(mesh.bounds().min[2]).toBeLessThan(-1.7);
  });

  it('sags the tennis net from its posts to the middle', () => {
    const p = parkModel('tennisNet').positions;
    let middle = 0,
      post = 0;
    for (let i = 0; i < p.length; i += 3) {
      if (Math.abs(p[i]) < 0.05) middle = Math.max(middle, p[i + 1]);
      if (Math.abs(Math.abs(p[i]) - 6.4) < 0.06) post = Math.max(post, p[i + 1]);
    }
    expect(middle).toBeCloseTo(0.914, 2);
    expect(post).toBeCloseTo(1.07, 2);
  });
});

describe('garage parts', () => {
  const car = specs.sedan as CarSpec;
  const loadout = (o: Partial<import('../../src/gameplay/garage').Loadout>) => ({ weapon: null, ram: false, armor: false, ammo: 0, ...o });

  it('adds nothing to a stock car', () => {
    expect(carParts(car, loadout({})).triangleCount).toBe(0);
  });

  it('puts guns on the roof pointing forward, a ram plate ahead of the bumper, and armor on the sides', () => {
    const front = -car.wheelbase / 2 - car.cgBehind - car.frontOverhang;
    const guns = carParts(car, loadout({ weapon: 'guns' }));
    expectWellFormed(guns);
    expect(guns.bounds().min[1]).toBeGreaterThan(car.height - 0.01);
    const rockets = carParts(car, loadout({ weapon: 'rockets' }));
    expectWellFormed(rockets);
    const ram = carParts(car, loadout({ ram: true })).bounds();
    expect(ram.min[2]).toBeLessThan(front);
    expect(ram.max[2]).toBeLessThan(front + 0.05);
    const armor = carParts(car, loadout({ armor: true })).bounds();
    expect(armor.max[0]).toBeGreaterThan(car.width / 2);
    expect(armor.min[0]).toBeLessThan(-car.width / 2);
  });

  it('puts a job’s sign on the roof, a checker cab’s stripe on its sides, and Gio’s box behind a scooter’s seat', () => {
    for (const id of modelIds) for (const badge of badges) {
      const spec = specs[id];
      if (spec.kind !== 'car' || !takesBadge(spec, badge)) continue;
      const body = carModel(spec).body;
      const m = carParts(spec, loadout({ badge }), body);
      expectWellFormed(m);
      expect(m.triangleCount, `${id} ${badge}`).toBeLessThan(700);
      const b = m.bounds(), all = body.bounds();
      // Standing on the roof under it, not floating over it nor sunk in it.
      if (badge === 'taxi') {
        let roof = 0;
        for (let i = 0; i < body.positions.length; i += 3) if (Math.abs(body.positions[i + 2] - (b.min[2] + b.max[2]) / 2) < 0.6 && Math.abs(body.positions[i]) < 0.7) roof = Math.max(roof, body.positions[i + 1]);
        expect(b.min[1], id).toBeLessThan(roof + 0.01);
        expect(b.max[1], id).toBeGreaterThan(roof);
      }
      expect(b.max[1] - all.max[1], `${id} ${badge}`).toBeGreaterThan(0);
      expect(b.max[1] - all.max[1], `${id} ${badge}`).toBeLessThan(0.65);
      if (badge === 'checker') expect(b.max[0], id).toBeLessThan(spec.width / 2 + 0.05);
      // A roof weapon takes its place.
      if (badge === 'taxi') expect(carParts(spec, loadout({ badge, weapon: 'guns' }), body).triangleCount).toBe(carParts(spec, loadout({ weapon: 'guns' })).triangleCount);
    }
  });
});

describe('faces, hands, shoes and clothes', () => {
  const look = (o: Partial<PersonLook> = {}): PersonLook => ({ ...heroLook, hairStyle: 'short', ...o });
  const rgb = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
  /** Vertices of `mesh` painted exactly `color`, as [x, y, z]. */
  /** Vertices of `mesh` painted `color`: on its gradient from a darker to a lighter shade. */
  const painted = (mesh: { positions: number[]; colors: number[] }, color: number) => {
    const g = gradient(color);
    const lo = rgb(g.bottom),
      hi = rgb(g.top);
    const k = [0, 1, 2].reduce((best, c) => (Math.abs(hi[c] - lo[c]) > Math.abs(hi[best] - lo[best]) ? c : best), 0);
    const out: number[][] = [];
    for (let i = 0; i < mesh.colors.length / 4; i++) {
      const v = [mesh.colors[i * 4], mesh.colors[i * 4 + 1], mesh.colors[i * 4 + 2]];
      const span = hi[k] - lo[k];
      const t = span === 0 ? 0 : (v[k] - lo[k]) / span;
      if (t < -0.02 || t > 1.02) continue;
      if ([0, 1, 2].every((c) => Math.abs(v[c] - (lo[c] + (hi[c] - lo[c]) * t)) <= 2)) out.push(mesh.positions.slice(i * 3, i * 3 + 3));
    }
    return out;
  };
  const ys = (points: number[][]) => points.map((p) => p[1]);

  it('rounds the pupil silhouettes of adults and children and keeps a bright point in each eye', () => {
    for (const height of [1.25, 1.75]) {
      const head = personModel(look({ height, glasses: 'none' })).parts.head.mesh;
      const pupils = painted(head, eyePupil);
      for (const side of [-1, 1]) {
        const eye = pupils.filter(p => Math.sign(p[0]) === side);
        expect(new Set(eye.map(p => p.join())).size).toBeGreaterThanOrEqual(6);
        const within = (v: number, i: number) => v > Math.min(...eye.map(p => p[i])) && v < Math.max(...eye.map(p => p[i]));
        expect(head.colors.some((alpha, i) => {
          const v = ((i - 3) / 4) * 3;
          return i % 4 === 3 && alpha === 252 && within(head.positions[v], 0)
            && within(head.positions[v + 1], 1) && head.colors[i - 3] > 225;
        })).toBe(true);
      }
    }
  });

  it('keeps the whites visible across the faceted cheeks', () => {
    for (const height of [1.25, 1.62, 1.75]) {
      const m = personModel(look({ height, glasses: 'none' }));
      const mesh = m.parts.head.mesh;
      const points = painted(mesh, eyeWhite);
      for (let j = 0; j < points.length; j += 3) {
        const tri = points.slice(j, j + 3);
        // Sample across both triangles, including the diagonal between corners.
        for (const weights of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.5, 0, 0.5], [0.5, 0.5, 0], [0, 0.5, 0.5]]) {
          const [x, y, z] = [0, 1, 2].map(k => tri.reduce((sum, p, i) => sum + p[k] * weights[i], 0));
          expect(z).toBeLessThan(frontDepth(mesh.positions, x, y, m.skull));
        }
      }
    }
  });

  it('gives every face white eyes with pupils in front, and ears beside the head', () => {
    for (const o of [{}, { height: 1.25 }, { hairStyle: 'bald' as const }, { glasses: 'round' as const }]) {
      const m = personModel(look(o));
      const head = m.parts.head.mesh;
      const whites = painted(head, eyeWhite);
      const pupils = painted(head, eyePupil);
      expect(whites.length).toBeGreaterThan(0);
      expect(pupils.length).toBeGreaterThan(0);
      // Intersect the actual faceted white under each pupil corner. The outer
      // corners are now clipped, so a rectangular interpolation would miss them.
      for (const side of [-1, 1]) {
        const white = whites.filter(p => Math.sign(p[0]) === side);
        const points = white.flat();
        for (const [x, y, z] of pupils.filter(p => Math.sign(p[0]) === side)) {
          const under = frontDepth(points, x, y, white.length);
          expect(Number.isFinite(under)).toBe(true);
          expect(z).toBeLessThan(under);
        }
      }
      const skin = painted(head, look(o).skin);
      const wide = Math.max(...skin.map((p) => Math.abs(p[0])));
      expect(wide).toBeGreaterThan(Math.max(...whites.map((p) => Math.abs(p[0]))) + 0.02);
    }
  });

  it('gives every hand a thumb ahead of the palm and every shoe a toe and a darker sole', () => {
    const m = personModel(look());
    const forearm = m.parts.leftForearm.mesh;
    const lower = m.arm.lower;
    const front = (lo: number, hi: number) => {
      let z = Infinity;
      for (let i = 0; i < forearm.positions.length; i += 3) if (forearm.positions[i + 1] >= lo && forearm.positions[i + 1] <= hi) z = Math.min(z, forearm.positions[i + 2]);
      return z;
    };
    expect(front(-lower * 1.3, -lower * 0.8)).toBeLessThan(front(-lower * 0.6, 0.1) - 0.015);
    const shin = m.parts.leftShin.mesh;
    const shoe = painted(shin, heroLook.shoes);
    const leg = painted(shin, heroLook.pants);
    expect(Math.min(...shoe.map((p) => p[2]))).toBeLessThan(Math.min(...leg.map((p) => p[2])) - 0.05);
    const sole = painted(shin, soleOf(heroLook.shoes));
    expect(sole.length).toBeGreaterThan(0);
    expect(Math.min(...ys(sole))).toBeLessThanOrEqual(Math.min(...ys(shoe)) + 1e-9);
  });

  it('shows skin where the clothes stop', () => {
    const skinOn = (o: Partial<PersonLook>, part: 'leftUpperArm' | 'leftForearm' | 'leftThigh' | 'leftShin', below = -Infinity) => {
      const m = personModel(look(o));
      return painted(partSurface(m, part), heroLook.skin).filter((p) => p[1] > below).length > 0;
    };
    const hand = -personModel(look()).arm.lower * 0.75;
    expect(skinOn({ top: 'tee' }, 'leftForearm', hand)).toBe(true);
    expect(skinOn({ top: 'long' }, 'leftForearm', hand)).toBe(false);
    expect(skinOn({ top: 'hoodie' }, 'leftForearm', hand)).toBe(false);
    expect(skinOn({ top: 'tank' }, 'leftUpperArm')).toBe(true);
    // A T-shirt's sleeve reaches halfway down the upper arm.
    expect(skinOn({ top: 'tee' }, 'leftUpperArm', -personModel(look()).arm.upper * 0.45)).toBe(false);
    expect(skinOn({ top: 'tee' }, 'leftUpperArm')).toBe(true);
    expect(skinOn({ bottom: 'shorts' }, 'leftShin')).toBe(true);
    expect(skinOn({ bottom: 'pants' }, 'leftShin')).toBe(false);
    expect(skinOn({ bottom: 'skirt' }, 'leftThigh')).toBe(true);
    const m = personModel(look({ bag: 'backpack' }));
    const plain = personModel(look());
    expect(m.parts.chest.mesh.bounds().max[2]).toBeGreaterThan(plain.parts.chest.mesh.bounds().max[2] + 0.06);
  });

  it('dresses townspeople in every style, with some backpacks and a few seniors', () => {
    const random = seeded(21);
    const adults = Array.from({ length: 200 }, () => randomLook(random));
    for (const top of ['tee', 'long', 'tank', 'hoodie', 'jacket']) expect(adults.some((l) => l.top === top)).toBe(true);
    for (const bottom of ['pants', 'shorts', 'skirt']) expect(adults.some((l) => l.bottom === bottom)).toBe(true);
    for (const hat of ['cap', 'beanie', 'sunhat']) expect(adults.some((l) => l.hairStyle === hat)).toBe(true);
    expect(adults.filter((l) => l.bag === 'backpack').length).toBeGreaterThan(10);
    const seniors = adults.filter((l) => l.senior);
    expect(seniors.length).toBeGreaterThan(10);
    expect(seniors.length).toBeLessThan(40);
    for (const s of seniors) expect(seniorHair).toContain(s.hair);
  });
});

describe('headlight pools', () => {
  const bikes = Object.values(specs).filter((s): s is CarSpec => s.kind === 'car' && !!s.bike);
  const lit = [...cars, ...bikes.filter((s) => s.bike === 'motorcycle')];

  it('ring every lamp with a halo at night: white in front, red behind, black at the rim', () => {
    for (const spec of lit) {
      const model = carModel(spec);
      const halos = model.halos!;
      expect(halos?.vertexCount, spec.style).toBeGreaterThan(0);
      const p = halos.positions,
        c = halos.colors;
      // Each lamp's position: the lamps mesh's white (front) and red (back) boxes.
      const centers = (red: boolean) => {
        const out: { x: number; y: number; z: number }[] = [];
        const l = model.lamps!;
        for (let v = 0; v < l.vertexCount; v++) {
          const isRed = l.colors[v * 4] > 2 * l.colors[v * 4 + 1];
          if (isRed !== red) continue;
          out.push({ x: l.positions[v * 3], y: l.positions[v * 3 + 1], z: l.positions[v * 3 + 2] });
        }
        return out;
      };
      // The brightest halo vertices sit on lamps, white ones in front and red ones behind.
      let front = 0,
        back = 0;
      for (let v = 0; v < halos.vertexCount; v++) {
        const r = c[v * 4],
          g = c[v * 4 + 1],
          b = c[v * 4 + 2];
        if (r + g + b === 0) continue;
        const at = { x: p[v * 3], y: p[v * 3 + 1], z: p[v * 3 + 2] };
        const red = r > g * 2;
        const lamps = centers(red);
        const near = Math.min(...lamps.map((q) => Math.hypot(q.x - at.x, q.y - at.y, q.z - at.z)));
        expect(near, spec.style).toBeLessThan(1);
        if (red) back++;
        else front++;
      }
      expect(front, spec.style).toBeGreaterThan(0);
      expect(back, spec.style).toBeGreaterThan(0);
    }
    const bicycle = bikes.find((s) => s.bike === 'bicycle')!;
    expect(carModel(bicycle).halos?.vertexCount ?? 0).toBe(0);
  });

  it('gives the brake face at least twice the linear luminance of a red running lamp', () => {
    const redFaces = (mesh: MeshData) => {
      const linear = (byte: number) => byte <= 10 ? byte / 3294.6 : ((byte / 255 + 0.055) / 1.055) ** 2.4;
      const values = [];
      for (let i = 0; i < mesh.colors.length; i += 4) {
        const [r, g, b] = mesh.colors.slice(i, i + 3);
        if (r > 2 * g && r > 2 * b) values.push(0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b));
      }
      return values;
    };
    for (const spec of lit) {
      const { lamps, brakes } = carModel(spec);
      const running = redFaces(lamps!), braking = redFaces(brakes!);
      expect(running.length, spec.style).toBeGreaterThan(0);
      expect(braking.length, spec.style).toBeGreaterThan(0);
      // Leave room for the additive halo before the red channel clips.
      expect(Math.max(...running), spec.style).toBeLessThan(0.10);
      expect(Math.min(...braking), spec.style).toBeGreaterThanOrEqual(2 * Math.max(...running));
    }
  });

  it('give every car and motorcycle red brake lamps on its tail, over the taillights, and a bicycle none', () => {
    for (const spec of lit) {
      const model = carModel(spec);
      const b = model.brakes!;
      expect(b?.vertexCount, spec.style).toBeGreaterThan(0);
      const lamps = model.lamps!;
      let tail = -Infinity;
      for (let v = 0; v < lamps.vertexCount; v++) if (lamps.colors[v * 4] > 2 * lamps.colors[v * 4 + 1]) tail = Math.max(tail, lamps.positions[v * 3 + 2]);
      for (let v = 0; v < b.vertexCount; v++) {
        // Red, and at the very back, just behind the taillights so it shows over them.
        expect(b.colors[v * 4], spec.style).toBeGreaterThan(200);
        expect(b.colors[v * 4 + 1], spec.style).toBeLessThan(100);
        expect(b.positions[v * 3 + 2], spec.style).toBeGreaterThan(tail - 0.08);
      }
    }
    const bicycle = bikes.find((s) => s.bike === 'bicycle')!;
    expect(carModel(bicycle).brakes?.vertexCount ?? 0).toBe(0);
  });

  it('lie on the road ahead of every car and motorcycle, and fade out at their edges', () => {
    for (const spec of lit) {
      const model = carModel(spec);
      const beam = model.beam!;
      expect(beam, spec.style).toBeDefined();
      expect(beam.vertexCount).toBeGreaterThan(0);
      expect(beam.vertexCount).toBeLessThan(400);
      const p = beam.positions;
      let minZ = Infinity,
        maxZ = -Infinity,
        maxY = -Infinity,
        minY = Infinity;
      for (let i = 0; i < p.length; i += 3) {
        minZ = Math.min(minZ, p[i + 2]);
        maxZ = Math.max(maxZ, p[i + 2]);
        minY = Math.min(minY, p[i + 1]);
        maxY = Math.max(maxY, p[i + 1]);
      }
      // The front of the body is its most forward (−z) vertex.
      let front = Infinity;
      for (let i = 2; i < model.body.positions.length; i += 3) front = Math.min(front, model.body.positions[i]);
      expect(maxZ, spec.style).toBeLessThan(front + 0.01);
      expect(front - minZ, spec.style).toBeGreaterThan(16);
      expect(front - minZ, spec.style).toBeLessThan(20);
      expect(minY).toBeGreaterThan(0);
      expect(maxY).toBeLessThan(0.15);
      // Widest away from the car.
      const widthAt = (z: number) => {
        let w = 0;
        for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i + 2] - z) < 1.5) w = Math.max(w, Math.abs(p[i]));
        return w;
      };
      expect(widthAt(minZ + 1)).toBeGreaterThan(widthAt(maxZ - 1));
      // Black (adding no light) at the far edge and the sides.
      const c = beam.colors;
      for (let i = 0, v = 0; i < p.length; i += 3, v++) {
        const rim = Math.abs(p[i + 2] - minZ) < 1e-6 || Math.abs(p[i]) >= widthAt(p[i + 2]) - 1e-6;
        if (rim) expect(c[v * 4] + c[v * 4 + 1] + c[v * 4 + 2]).toBe(0);
      }
      // And bright somewhere.
      let peak = 0;
      for (let v = 0; v < c.length; v += 4) peak = Math.max(peak, c[v]);
      expect(peak).toBeGreaterThan(80);
    }
  });

  it('are left off bicycles', () => {
    for (const spec of bikes.filter((s) => s.bike === 'bicycle')) expect(carModel(spec).beam).toBeUndefined();
  });
});

describe('the boats (specs/40-watercraft.md)', () => {
  const boats = Object.values(specs).filter((s): s is BoatSpec => s.kind === 'boat');

  it.each(boats.map((s) => [s.name, s] as const))('%s is as big as its spec, its keel below the hull, with a seat aboard', (_, spec) => {
    const model = boatModel(spec);
    // No face inside out (the runabout, the Sea Pickle, the speedboat and the jet ski had some).
    expectWellFormed(model.body, spec.name);
    const { min, max } = model.body.bounds();
    // Within the hull's length, give or take an outboard or a swim platform off the stern.
    expect(max[2] - min[2]).toBeGreaterThan(spec.length * 0.95);
    expect(max[2] - min[2]).toBeLessThan(spec.length + 1.1);
    expect(max[0] - min[0]).toBeLessThan(spec.width + 0.15);
    expect(max[0] - min[0]).toBeGreaterThan(spec.width * 0.9);
    expect(max[1]).toBeLessThan(spec.height + 0.25);
    expect(min[1]).toBeCloseTo(-spec.keel, 0);
    expect(model.body.triangleCount).toBeLessThan(2500);
    expect(model.wheels).toEqual([]);
    // The skipper's seat is aboard, under the eye.
    const seat = model.seat!;
    expect(seat).toBeDefined();
    expect(Math.abs(seat[0] - spec.eye[0])).toBeLessThan(0.05);
    expect(spec.eye[1] - seat[1]).toBeGreaterThan(0.5);
    expect(spec.eye[1] - seat[1]).toBeLessThan(0.85);
    expect(seat[1]).toBeGreaterThan(spec.draft);
  });

  it.each(boats.map((s) => [s.name, s] as const))("%s has a dry deck to stand on, inside its hull, with a spot beside the helm", (_, spec) => {
    const deck = boatDeck(spec);
    const shape = hullShape(spec);
    expect(deck.z0).toBeGreaterThanOrEqual(shape.bow);
    expect(deck.z1).toBeLessThanOrEqual(shape.stern);
    expect(deck.z1 - deck.z0).toBeGreaterThan(0.5);
    // Room to stand across it, inside the hull's sides, all along it.
    for (let z = deck.z0; z <= deck.z1; z += 0.1) {
      expect(deck.half(z)).toBeGreaterThan(0.1);
      expect(deck.half(z) + 0.3).toBeLessThan(shape.halfBeam(z));
    }
    // Dry, inside the hull at or above the waterline, and below the boat's top.
    expect(deck.y).toBeGreaterThanOrEqual(spec.draft);
    expect(deck.y).toBeLessThan(spec.height);
    // You stand up beside the helm, on the deck.
    const { x, z } = deck.stand;
    expect(z).toBeGreaterThanOrEqual(deck.z0);
    expect(z).toBeLessThanOrEqual(deck.z1);
    expect(Math.abs(x)).toBeLessThanOrEqual(deck.half(z));
    expect(Math.hypot(x - spec.eye[0], z - spec.eye[2])).toBeLessThan(spec.style === 'yacht' ? 3.5 : 1.6);
  });

  it('gives the sailboat a mainsail swung about its mast and a jib about its tack, nobody else sails', () => {
    for (const spec of boats) {
      const model = boatModel(spec);
      if (!spec.sail) {
        expect(model.sails).toBeUndefined();
        continue;
      }
      const sails = model.sails!;
      expect(sails.main.pivot[2]).toBeCloseTo(spec.sail.mast, 6);
      expect(sails.jib.pivot[2]).toBeLessThan(spec.sail.mast);
      const main = sails.main.mesh.bounds();
      // The boom runs aft from the mast; the sail reaches up the mast.
      expect(main.max[2]).toBeCloseTo(spec.sail.boom, 0);
      expect(main.max[1]).toBeGreaterThan(spec.sail.top - 1);
      expect(sails.main.mesh.triangleCount + sails.jib.mesh.triangleCount).toBeLessThan(200);
    }
  });
});

describe('the ram-air canopy (specs/54-steerable-canopy.md#how-it-looks)', () => {
  const model = canopyModel();
  const xs = (m: MeshData) => m.positions.filter((_, i) => i % 3 === 0);
  const ys = (m: MeshData) => m.positions.filter((_, i) => i % 3 === 1);
  const zs = (m: MeshData) => m.positions.filter((_, i) => i % 3 === 2);

  it('is a wing 8.5 m across and 3 m deep, arched over the harness on its lines', () => {
    expectWellFormed(model.wing);
    const x = xs(model.wing),
      z = zs(model.wing),
      y = ys(model.wing);
    near(Math.max(...x) - Math.min(...x), 8.5, 0.05);
    near(Math.max(...x), -Math.min(...x), 0.01);
    // Its depth with the trailing-edge flaps.
    const flapZ = model.flaps.flatMap((f) => zs(f.mesh).map((v) => v + f.hinge[2]));
    near(Math.max(...z, ...flapZ) - Math.min(...z), 3, 0.05);
    // The top of the arch about 5.6 m over the harness, its ends lower; the lines reach down to it.
    expect(Math.max(...y)).toBeGreaterThan(5.4);
    expect(Math.max(...y)).toBeLessThan(6.2);
    expect(Math.min(...y)).toBeLessThan(0.2);
  });

  it('has nine cells, each with a trailing-edge flap that dips on its own side', () => {
    expect(model.flaps).toHaveLength(9);
    for (const f of model.flaps) {
      expectWellFormed(f.mesh);
      if (f.hinge[0] < -0.5) expect(f.side).toBe('left');
      else if (f.hinge[0] > 0.5) expect(f.side).toBe('right');
      else expect(f.side).toBe('both');
    }
    // The outer flaps pull down furthest.
    const weights = model.flaps.map((f) => f.weight);
    expect(weights[0]).toBeGreaterThan(weights[4]);
    expect(weights[8]).toBeGreaterThan(weights[4]);
  });
});
