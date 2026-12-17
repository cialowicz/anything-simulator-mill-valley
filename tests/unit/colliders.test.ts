import { describe, expect, it } from 'vitest';
import { boxCollider, flatWorld, obstacleContact, obstacleSpans, placeColliders, type Collider } from '../../src/physics/world';
import { Car, bodyCircles, carCircles } from '../../src/physics/car';
import { V3 } from '../../src/physics/math';
import { poseFootprint } from '../../src/gameplay/town';
import { specs, type CarSpec } from '../../src/gameplay/vehicles';
import { Furniture, poleModel, poleRules, type PoleKind } from '../../src/gameplay/furniture';
import { carModel, parkColliders, parkKinds, parkModel, propColliders, propKinds, propModel, treeModel } from '../../src/world/models';
import { treeKinds, trunkColliders } from '../../src/world/models/nature';
import { pieceColliders, pieceModel } from '../../src/world/parks';
import { ObstacleGrid } from '../../src/world/solids';
import { bodyHeights, colliderFit, outside } from './collider-fit';

const dt = 1 / 120;
const cars = Object.values(specs).filter((s): s is CarSpec => s.kind === 'car');

describe('obstacle contacts', () => {
  it('pushes a circle out of a round obstacle along the line between centers', () => {
    const c = obstacleContact({ x: 0, z: 0, radius: 1, height: 2 }, 1.2, 0, 0.5)!;
    expect(c.nx).toBeCloseTo(1, 6);
    expect(c.depth).toBeCloseTo(0.3, 6);
    expect(obstacleContact({ x: 0, z: 0, radius: 1, height: 2 }, 1.6, 0, 0.5)).toBeNull();
  });

  it('pushes a circle off the face of a turned box, and out of its nearest side from inside', () => {
    // A 4 × 1 box turned a quarter: its long side runs along z.
    const box = boxCollider(0, 0, 4, 1, 2, Math.PI / 2);
    const side = obstacleContact(box, 0.8, 1, 0.5)!;
    expect(side.nx).toBeCloseTo(1, 6);
    expect(side.nz).toBeCloseTo(0, 6);
    expect(side.depth).toBeCloseTo(0.2, 6);
    expect(obstacleContact(box, 0.8, 2.6, 0.5)).toBeNull();
    // Past its end, off the corner.
    const corner = obstacleContact(box, 0.8, 2.3, 0.5)!;
    expect(Math.hypot(corner.nx, corner.nz)).toBeCloseTo(1, 6);
    expect(corner.nx).toBeGreaterThan(0);
    expect(corner.nz).toBeGreaterThan(0);
    // Inside, nearer the +x face than any other.
    const inside = obstacleContact(box, 0.3, 0, 0.5)!;
    expect(inside.nx).toBeCloseTo(1, 6);
    expect(inside.depth).toBeCloseTo(0.2 + 0.5, 6);
  });

  it('counts an overhead part only for bodies that reach up into it', () => {
    const arch = { x: 0, z: 0, radius: 1, height: 6, bottom: 4 };
    expect(obstacleSpans(arch, 0, 3)).toBe(false);
    expect(obstacleSpans(arch, 3, 4.5)).toBe(true);
    expect(obstacleSpans(arch, 6, 7)).toBe(false);
  });

  it('places colliders where the model is drawn, turned the same way', () => {
    // A model point (x, z) lands at (X + x cos + z sin, Z − x sin + z cos), as `placed` draws it.
    const yaw = 0.7;
    const [o] = placeColliders([boxCollider(1, 2, 0.5, 0.3, 1, 0.2)], 10, 20, yaw, 5);
    expect(o.x).toBeCloseTo(10 + Math.cos(yaw) + 2 * Math.sin(yaw), 6);
    expect(o.z).toBeCloseTo(20 - Math.sin(yaw) + 2 * Math.cos(yaw), 6);
    expect(o.height).toBeCloseTo(6, 6);
    expect(o.box!.yaw).toBeCloseTo(0.9, 6);
  });
});

/** How a model's colliders fit it: nothing drawn pokes out more than `poke`, no collider reaches `phantom` past the drawing. */
function expectFit(mesh: Parameters<typeof colliderFit>[0], colliders: Collider[], { poke = 0.1, phantom = 0.3, heights = bodyHeights } = {}) {
  const fit = colliderFit(mesh, colliders, heights);
  expect(fit.poke, `drawn geometry outside the colliders at ${fit.where?.map((v) => v.toFixed(2))}`).toBeLessThanOrEqual(poke);
  expect(fit.phantom, 'a collider reaches past the drawing').toBeLessThanOrEqual(phantom);
}

describe('colliders fit what is drawn', () => {
  it.each(parkKinds.filter((k) => k !== 'sandbox').map((k) => [k] as const))('park %s', (kind) => {
    expectFit(parkModel(kind), parkColliders(kind));
  });

  it.each((['bench', 'picnicTable', 'fountain'] as const).map((k) => [k] as const))('park %s', (kind) => {
    expectFit(pieceModel({ kind, x: 0, z: 0, yaw: 0, variant: 0 }), pieceColliders(kind));
  });

  const underwater = new Set(['reef', 'kelp', 'wreck', 'sailboat']);
  const tall = new Set(['hangar', 'controlTower', 'raceGate', 'windsock']);
  it.each(propKinds.filter((k) => !underwater.has(k)).map((k) => [k] as const))('prop %s', (kind) => {
    // Buildings and the gate also face trucks and low-flying airplanes.
    // Inside the hangar, only up to where its arched roof starts to rise away.
    const heights = tall.has(kind) ? [...bodyHeights, 2.5, 3.5, 4.5, 5.5, ...(kind === 'hangar' ? [] : [8, 12])] : bodyHeights;
    expectFit(propModel(kind), propColliders(kind), { heights });
  });

  it('gives the props in or on the bay nothing to bump', () => {
    for (const kind of underwater) expect(propColliders(kind as (typeof propKinds)[number])).toEqual([]);
  });

  it.each(treeKinds.filter((k) => k !== 'bush').flatMap((k) => [0, 1].map((v) => [k, v] as const)))('%s %s trunk', (kind, variant) => {
    const trunk = trunkColliders(kind, variant);
    // One trunk, or the bay's three stems, in each band.
    expect(trunk.length).toBe(kind === 'bay' ? 6 : 2);
    for (const c of trunk) expect(c.radius).toBeGreaterThan(0.1);
    // Up to head height: the trunk tapers a little, and branches start well above.
    expectFit(treeModel(kind, variant), trunk, { poke: 0.12, phantom: 0.15 });
  });

  it.each(cars.map((s) => [s.name, s] as const))('%s body', (_, spec) => {
    const { body, wheels, wheel } = carModel(spec);
    // The Formula car's exposed slicks form the outside of its footprint.
    if (spec.formula) for (const { position: [x, y, z], widthScale } of wheels) {
      body.append(wheel, ([a, b, c]) => [x + a * (widthScale ?? 1), y + b, z + c]);
    }
    const { min } = body.bounds();
    // The model's nose is its most forward point (−z).
    const circles = carCircles(spec).map((c) => ({ ...c, z: min[2] + c.z, height: spec.height }));
    const heights = bodyHeights.filter((h) => h > spec.clearance + 0.05 && h < spec.height - 0.05);
    // Mirrors and handlebars stand a little proud; a bike is narrow but long-bodied.
    // A bike's circles also cover its rider, who isn't part of the body model.
    expectFit(body, circles, { heights, poke: spec.bike ? 0.12 : 0.13, phantom: spec.bike ? 0.8 : 0.3 });
  });
});

describe('car footprints', () => {
  it.each(cars.filter((s) => !s.bike).map((s) => [s.name, s] as const))('%s covers its corners', (_, spec) => {
    const circles = spec.formula ? carCircles(spec) : bodyCircles(spec.length, spec.width);
    const w = spec.width / 2;
    for (const z of [0, spec.length]) {
      const edge = spec.formula && z > 0 ? 0.55 : w;
      for (const x of [-edge, edge]) expect(Math.min(...circles.map((c) => Math.hypot(c.x - x, c.z - z) - c.radius))).toBeLessThan(0.13);
    }
    // And nothing reaches past the body.
    for (const c of circles) {
      expect(Math.abs(c.x) + c.radius).toBeLessThanOrEqual(w + 1e-9);
      expect(c.z - c.radius).toBeGreaterThanOrEqual(-1e-9);
      expect(c.z + c.radius).toBeLessThanOrEqual(spec.length + 1e-9);
    }
  });

  it('uses the same Formula footprint for the driver and other players', () => {
    const car = new Car(specs.formula);
    car.place(flatWorld(), 5, 7, 0.8);
    const local = car.footprint();
    const remote = poseFootprint('formula', 5, 0, 7, 0.8);
    expect(remote).toHaveLength(local.length);
    for (const [i, c] of local.entries()) {
      expect(remote[i].x).toBeCloseTo(c.x);
      expect(remote[i].z).toBeCloseTo(c.z);
      expect(remote[i].radius).toBe(c.radius);
    }
  });

  it('stops a car whose front corner meets a tree without the corner sinking into the trunk', () => {
    // A eucalyptus trunk just inside the line of the hatchback's right side.
    const spec = specs.hatchback;
    const r = trunkColliders('eucalyptus', 0)[0].radius;
    const trunk = { x: spec.width / 2 - 0.1 + r, z: -12, radius: r, height: 30 };
    const world = flatWorld({ obstacles: () => [trunk] });
    const car = new Car(spec);
    car.place(world, 0, 0, 0);
    car.body.wake();
    car.body.velocity = new V3(0, 0, -6);
    let deepest = -Infinity;
    for (let t = 0; t < 3; t += dt) {
      car.controls = { throttle: 0.2, brake: 0, steer: 0, handbrake: false };
      car.step(dt, world);
      // The body's outline in the plane: centered between its footprint's ends.
      const f = car.footprint();
      const cx = f.reduce((s, c) => s + c.x, 0) / f.length,
        cz = f.reduce((s, c) => s + c.z, 0) / f.length;
      const yaw = Math.atan2(-car.body.forward.x, -car.body.forward.z);
      const body: Collider = boxCollider(cx, cz, spec.width, spec.length, 2, yaw);
      // How far the trunk's edge reaches inside the body.
      deepest = Math.max(deepest, -(outside(body, trunk.x, trunk.z) - trunk.radius));
    }
    expect(deepest).toBeLessThan(0.12);
  });
});

describe('street furniture on a hill', () => {
  it.each(Object.keys(poleRules).map((k) => [k as PoleKind] as const))('a %s stands solid on high ground', (kind) => {
    const furniture = new Furniture([{ kind, x: 0, z: 0, yaw: 0.4 }], () => 120);
    const world = flatWorld({ height: () => 120, obstacles: (x, z, r) => furniture.near(x, z, r) });
    const reach = Math.max(...propColliders(poleModel(kind)).map((c) => c.radius));
    expect(world.solid(reach + 0.2, 0, 0.3, 120.2, 121.5)).not.toBeNull();
    expect(world.solid(reach + 0.4, 0, 0.3, 120.2, 121.5)).toBeNull();
  });
});

describe('airfield buildings', () => {
  it('walls the hangar but leaves its doorway open, and stops you at the tower', () => {
    const grid = ObstacleGrid.ofProps([
      { kind: 'hangar', x: 0, y: 0, z: 0, yaw: 0 },
      { kind: 'controlTower', x: 60, y: 0, z: 0, yaw: 0 },
    ]);
    const world = flatWorld({ obstacles: (x, z, r) => grid.near(x, z, r) });
    const car = (x: number, z: number, top = 1.5) => world.solid(x, z, 0.9, 0.2, top);
    expect(car(0, -14)).toBeNull();
    expect(car(0, -12)).toBeNull();
    expect(car(0, 0)).toBeNull();
    expect(car(16.5, 0)).not.toBeNull();
    expect(car(-16.5, 0)).not.toBeNull();
    expect(car(0, 11.5)).not.toBeNull();
    expect(car(16, -12)).not.toBeNull();
    // A tall tail fin meets the wall over the door.
    expect(car(0, -12, 6)).not.toBeNull();
    expect(car(60, -2.6)).not.toBeNull();
    expect(car(60, -3.6)).toBeNull();
  });
});
