// A raptor pack thinking as one (specs/45-mesozoic-mountain.md#raptors): it surrounds you,
// creeps up while you stand still, runs you down when you run, and strikes one at a time.
import { describe, expect, it } from 'vitest';
import { Dinosaurs, type Dino } from '../../src/gameplay/dinosaurs';
import { predatorRules } from '../../src/gameplay/predators';
import type { Town, TownPlayer } from '../../src/gameplay/town';
import { flatWorld } from '../../src/physics/world';
import { testPark, testPaddocks } from './park-fixture';
import { otherPlayer } from './helpers';

const r = predatorRules.raptor;
const plain = flatWorld({ height: () => 2 });
const middle = testPaddocks[4];
const dt = 1 / 30;

/** One pack, 22 m north of someone on foot who faces north, toward them. */
function hunt() {
  const dinos = new Dinosaurs(testPark, plain, { seed: 45 });
  dinos.fenced = false;
  const pack = dinos.dinos.filter((d) => d.species === 'raptor' && d.pack === 0);
  for (const d of dinos.dinos) if (!pack.includes(d)) Object.assign(d, { state: 'asleep', timer: 1e9 });
  pack.forEach((d, i) => Object.assign(d, { x: middle.x - 3 + i * 3, z: middle.z - 22, yaw: Math.PI, state: 'graze', timer: 30, calm: 0, home: null }));
  const { player, log } = otherPlayer('sam', middle.x, middle.z);
  player.y = 2;
  player.foot!.y = 2;
  player.bitten = (by, n) => log.push(`bitten ${by} ${n}`);
  const town: Town = { time: 0, world: plain, players: [player], vehicles: [] };
  const run = (seconds: number, each?: (t: number) => void, speed = 0, dir = { x: 0, z: 1 }) => {
    for (let t = 0; t < seconds; t += dt) {
      player.x += dir.x * speed * dt;
      player.z += dir.z * speed * dt;
      Object.assign(player.foot!, { x: player.x, z: player.z });
      player.speed = speed;
      town.time += dt;
      dinos.step(dt, town);
      each?.(town.time);
    }
  };
  return { dinos, pack, player, log, run };
}
const from = (p: TownPlayer, d: Dino) => Math.hypot(d.x - p.x, d.z - p.z);
const bearing = (p: TownPlayer, d: Dino) => Math.atan2(d.x - p.x, -(d.z - p.z));

describe('a raptor pack', () => {
  it('spreads into a half ring around you', () => {
    const h = hunt();
    h.run(4);
    const angles = h.pack.map((d) => bearing(h.player, d)).sort((a, b) => a - b);
    expect(angles[2] - angles[0]).toBeGreaterThan(2.2);
    expect(angles[1]).toBeGreaterThan(angles[0] + 0.7);
    expect(angles[2]).toBeGreaterThan(angles[1] + 0.7);
    // A half ring: all within 120° either side of where they came from.
    for (const a of angles) expect(Math.abs(a)).toBeLessThan((Math.PI * 2) / 3);
  });

  it('stares and creeps closer while you stand still, then one strikes', () => {
    const h = hunt();
    const mean = () => h.pack.reduce((s, d) => s + from(h.player, d), 0) / 3;
    h.run(4);
    const early = mean();
    h.run(3);
    const later = mean();
    expect(later).toBeLessThan(early - 1);
    // Creeping, not rushing, and facing you.
    for (const d of h.pack) {
      expect(d.speed).toBeLessThan(3);
      const face = Math.atan2(-(h.player.x - d.x), -(h.player.z - d.z));
      if (d.state === 'stalk' && d.speed === 0) expect(Math.cos(d.yaw - face)).toBeGreaterThan(0.9);
    }
    h.run(12);
    expect(h.log).toContain(`bitten raptor ${r.bite}`);
  });

  it('strikes from where you aren’t looking', () => {
    const h = hunt();
    let striker: Dino | undefined;
    let at = 0;
    h.run(20, () => {
      striker ??= h.pack.find((d) => d.state === 'lunge');
      if (striker && !at) at = bearing(h.player, striker);
    });
    expect(striker).toBeDefined();
    // Facing north (bearing 0): it comes from well round to a side.
    expect(Math.abs(at)).toBeGreaterThan(0.9);
  });

  it('gives chase when you run, flankers cutting ahead', () => {
    const h = hunt();
    h.run(4);
    let fastest = 0,
      wide = 0;
    let closest = Infinity;
    h.run(
      9,
      () => {
        for (const d of h.pack) {
          fastest = Math.max(fastest, d.speed);
          closest = Math.min(closest, from(h.player, d));
          // Out to a side, level with you or ahead of you (you run south, +z).
          if (Math.abs(d.x - h.player.x) > 3 && d.z > h.player.z - 3) wide++;
        }
      },
      7.5,
    );
    expect(fastest).toBeGreaterThan(8);
    expect(wide).toBeGreaterThan(0);
    expect(h.pack.some((d) => d.state === 'hunt' || d.state === 'lunge' || d.state === 'flee')).toBe(true);
    // Running doesn't shake them.
    expect(closest).toBeLessThan(4);
  });

  it('calls back and forth', () => {
    const h = hunt();
    h.run(10);
    const callers = h.dinos.calls.filter((c) => c.species === 'raptor');
    expect(callers.length).toBeGreaterThanOrEqual(4);
    expect(new Set(callers.map((c) => `${Math.round(c.x)},${Math.round(c.z)}`)).size).toBeGreaterThan(2);
  });

  it('backs off while you’re down, and regroups farther out after a horn', () => {
    const h = hunt();
    h.run(8);
    h.player.helpless = true;
    h.run(4);
    for (const d of h.pack) expect(from(h.player, d)).toBeGreaterThan(r.ring - 3);
    expect(h.log.some((l) => l.startsWith('bitten'))).toBe(false);
    h.player.helpless = false;
    h.run(6);
    h.dinos.scare(h.player.x, h.player.z);
    h.run(2);
    for (const d of h.pack) expect(from(h.player, d)).toBeGreaterThan(8);
  });

  it('loses you in a shelter', () => {
    const h = hunt();
    h.run(5);
    h.player.hidden = true;
    h.run(5);
    expect(h.pack.every((d) => d.state === 'graze' || d.state === 'walk')).toBe(true);
  });
});
