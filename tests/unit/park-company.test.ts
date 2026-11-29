// Mesozoic Mountain's companions (specs/45-mesozoic-mountain.md#the-people): how they follow,
// and Officer Brooks' tranquilizer darts.
import { describe, expect, it } from 'vitest';
import { companyRules, follow, Guard, officerRules, parkRiders } from '../../src/gameplay/park-company';
import { Dinosaurs, type Dino } from '../../src/gameplay/dinosaurs';
import { flatWorld } from '../../src/physics/world';
import { testPark, testPaddocks } from './park-fixture';

const dt = 1 / 30;

describe('following', () => {
  it('walks to its place behind you, rides along, and catches up if left far behind', () => {
    const f = { x: 0, z: 10, yaw: 0, speed: 0 };
    const leader = { x: 0, z: 0, yaw: 0 };
    for (let t = 0; t < 4; t += dt) follow(f, leader, 1, 2, dt, false);
    // Facing north, behind is south and to the right is east.
    expect(f.x).toBeCloseTo(1, 0);
    expect(f.z).toBeCloseTo(2, 0);
    follow(f, { x: 50, z: 50, yaw: 0 }, 1, 2, dt, true);
    expect([f.x, f.z]).toEqual([50, 50]);
    follow(f, { x: 50 + companyRules.lost + 10, z: 50, yaw: 0 }, 1, 2, dt, false);
    expect(Math.hypot(f.x - (50 + companyRules.lost + 11), f.z - 52)).toBeLessThan(1);
  });
});

describe('Officer Brooks', () => {
  const at = { x: testPaddocks[4].x, z: testPaddocks[4].z - 120, y: 0 };
  function scene(species: 'raptor' | 'rex' | 'trike', state: Dino['state'], off: number) {
    const dinos = new Dinosaurs(testPark, flatWorld({ height: () => 0 }), { seed: 45 });
    dinos.fenced = false;
    const d = dinos.dinos.find((q) => q.species === species)!;
    Object.assign(d, { x: at.x + off, z: at.z, y: 0, state });
    const guard = new Guard(() => 0);
    const shots: Dino[] = [];
    for (let t = 0; t < 6; t += dt) {
      const shot = guard.step(dt, at, at, dinos.dinos, (q, x, z) => dinos.canReach(q, x, z));
      if (shot) {
        shots.push(shot.target);
        if (shot.hit) dinos.hit(shot.target, officerRules.damage, { x: 1, z: 0 }, 'pistol');
        // A raptor that flinches comes back for more.
        if (shot.target.state === 'flee') shot.target.state = 'stalk';
      }
    }
    return { dinos, d, shots };
  }

  it('puts a raptor hunting you to sleep with three darts', () => {
    const { d, shots } = scene('raptor', 'stalk', 12);
    expect(shots).toHaveLength(3);
    expect(d.state).toBe('asleep');
  });

  it('holds fire at one too far, one minding its business, a plant eater, or into a pen', () => {
    expect(scene('raptor', 'stalk', officerRules.range + 5).shots).toEqual([]);
    expect(scene('raptor', 'graze', 10).shots).toEqual([]);
    expect(scene('trike', 'charge', 10).shots).toEqual([]);
    // Fenced in, it can't get at you.
    const dinos = new Dinosaurs(testPark, flatWorld({ height: () => 0 }), { seed: 45 });
    const d = dinos.dinos.find((q) => q.species === 'raptor')!;
    d.state = 'stalk';
    const outside = { x: d.x, z: testPaddocks[4].z - testPaddocks[4].radius - 5, y: 0 };
    expect(new Guard(() => 0).step(1, outside, outside, dinos.dinos, (q, x, z) => dinos.canReach(q, x, z))).toBeNull();
  });

  it('fires at a chasing T. rex too, though it barely notices', () => {
    const { d, shots } = scene('rex', 'hunt', 15);
    expect(shots.length).toBeGreaterThan(2);
    expect(d.state).not.toBe('asleep');
  });
});

describe('who’s aboard', () => {
  it('lists the scientist on the story, and Jamie and Officer Brooks when they’re with you', () => {
    expect(parkRiders(false, false)).toEqual([]);
    expect(parkRiders(true, false).map((r) => r.name)).toEqual(['Dr. Vance']);
    expect(parkRiders(true, true).map((r) => r.name)).toEqual(['Dr. Vance', 'Jamie', 'Officer Brooks']);
    expect(parkRiders(false, true).map((r) => r.name)).toEqual(['Jamie', 'Officer Brooks']);
    for (const r of parkRiders(true, true)) expect(r.color).toMatch(/^#/);
  });
});

