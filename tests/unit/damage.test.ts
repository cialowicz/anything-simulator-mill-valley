import { describe, expect, it } from 'vitest';
import { breakPane, conditionLoss, dent, damageRules, engineAt, enginePower, onBody, shattered, stage, type Pane } from '../../src/gameplay/damage';
import { carModel } from '../../src/world/models';
import type { CarSpec } from '../../src/gameplay/vehicles';
import { specs } from '../../src/gameplay/vehicles';
import { toughness } from '../../src/gameplay/explosions';
import type { Simulation } from '../../src/gameplay/simulation';
import { Quat, V3 } from '../../src/physics/math';
import { hold, testGame } from './helpers';

function crash(speed: number, boxes: [number, number, number, number, number][] = [[-10, -40, 20, -35, 6]]) {
  const game = testGame({ boxes });
  game.resume();
  game.interact();
  const body = game.car!.body;
  body.wake();
  body.velocity = body.forward.scale(speed);
  hold(game, [], 3.5);
  return game;
}
const maluch = (game: Simulation) => game.entry('maluch')!;

/** The Maluch dropped on its roof at `speed`, stepped at `fps`: the condition it lost and the health it cost you. */
function roofLanding(speed: number, fps: number) {
  const game = testGame();
  game.resume();
  game.interact();
  const body = game.car!.body;
  body.wake();
  body.orientation = Quat.axisAngle(new V3(0, 0, 1), Math.PI);
  body.position = new V3(body.position.x, 2.2, body.position.z);
  body.velocity = new V3(0, -speed, 0);
  const health = game.health;
  const keys = new Set<string>();
  let peak = 0;
  // Isolate the first landing. A hard drop can bounce onto the roof again a second later.
  for (let t = 0; t < 0.5; t += 1 / fps) {
    game.step(1 / fps, keys);
    peak = Math.max(peak, game.impact);
  }
  return { peak, lost: 100 - maluch(game).condition, hurt: health - game.health };
}

describe('condition', () => {
  it('costs 3% per m/s over 4 m/s, and nothing for bumps', () => {
    expect(conditionLoss(10)).toBeCloseTo(18, 6);
    expect(conditionLoss(4)).toBe(0);
    expect(conditionLoss(2)).toBe(0);
  });

  it('wears down in a crash and never goes below zero', () => {
    const game = crash(12);
    const c = maluch(game).condition;
    expect(c).toBeLessThan(90);
    expect(c).toBeGreaterThan(50);
    maluch(game).condition = 5;
    game.car!.body.velocity = game.car!.body.forward.scale(15);
    hold(game, [], 1.5);
    expect(maluch(game).condition).toBeGreaterThanOrEqual(0);
  });

  it('steams, smokes, loses power and finally dies', () => {
    expect(stage(100)).toBe('fine');
    expect(stage(59)).toBe('steam');
    expect(stage(29)).toBe('smoke');
    expect(stage(0)).toBe('wrecked');
    expect(enginePower(70)).toBe(1);
    expect(enginePower(29)).toBe(damageRules.weakPower);
    expect(enginePower(0)).toBe(0);
  });

  it('ignores the gas in a wrecked car, and R tows it back good as new', () => {
    const game = testGame();
    game.resume();
    game.interact();
    const e = maluch(game);
    e.condition = 0;
    hold(game, ['KeyW'], 3);
    expect(Math.abs(game.car!.speed)).toBeLessThan(0.3);
    expect(game.notice || '').not.toBe('');
    e.dents.push({ point: [0, 0.5, -1.5], normal: [0, 0, 1], depth: 0.1 });
    game.reset();
    expect(e.condition).toBe(100);
    expect(e.dents.length).toBe(0);
    hold(game, ['KeyW'], 2);
    expect(game.car!.speed).toBeGreaterThan(3);
  });

  it('charges a landing on the roof once, the same at any frame rate (finding 4.12)', () => {
    // The hull settles over several steps; each used to be charged as a fresh crash, so a
    // 12 m/s landing cost 52% at 60 fps and 85% at 144, where one hit costs about 46%.
    const share = 100 / toughness(specs.maluch);
    for (const speed of [12, 20]) {
      const runs = [30, 60, 144].map((fps) => roofLanding(speed, fps));
      for (const r of runs) {
        // The hull pitches on impact. Compare against the hardest actual contact.
        const landed = r.peak;
        expect(landed).toBeLessThan(speed + 2);
        expect(r.lost).toBeGreaterThan(conditionLoss(speed) * share * 0.9);
        expect(r.lost).toBeCloseTo(Math.min(100, conditionLoss(landed) * share), 5);
        // You're hurt as for one hit: 5 per m/s over 8.
        expect(r.hurt).toBeLessThanOrEqual(5 * (landed - 8) + 1e-6);
      }
      const lost = runs.map((r) => r.lost);
      expect(Math.max(...lost) - Math.min(...lost)).toBeLessThan(3);
    }
  });

  it('still charges a second crash after the first has settled', () => {
    const game = crash(12);
    const once = 100 - maluch(game).condition;
    game.car!.body.velocity = game.car!.body.forward.scale(12);
    hold(game, [], 2);
    expect(100 - maluch(game).condition).toBeGreaterThan(once * 1.6);
  });

  it('records a dent where the car hit, in the car frame', () => {
    const game = crash(12);
    const d = maluch(game).dents;
    expect(d.length).toBeGreaterThan(0);
    // The Maluch drove nose first (-z) into the wall: the dent is at the front, pushed back.
    expect(d[0].point[2]).toBeLessThan(-0.5);
    expect(d[0].normal[2]).toBeGreaterThan(0.7);
  });
});

// A car striking a building's corner at an angle: the contact was measured at the corner, beside
// the car, so a hard hit's dent missed every pane (Firefox's run of 14-car-damage broke no glass).
describe('a dent on the body', () => {
  it('lies on the car however the contact was measured, and still breaks the glass by it', () => {
    const spec = specs.maluch as CarSpec;
    const front = -spec.wheelbase / 2 - spec.cgBehind - spec.frontOverhang;
    // Inside the body: as it is.
    expect(onBody([0.1, 0.6, front + 0.3], spec)).toEqual([0.1, 0.6, front + 0.3]);
    // Beside the nose (as the Firefox run measured it, 1.36 m out): pulled onto its side.
    const [x, y, z] = onBody([1.36, 0.74, front - 0.2], spec);
    expect(x).toBeCloseTo(spec.width / 2, 6);
    expect(y).toBeCloseTo(0.74, 6);
    expect(z).toBeCloseTo(front, 6);
    // Under the ground or over the roof: onto it.
    expect(onBody([0, -1, 0], spec)[1]).toBe(0);
    expect(onBody([0, 9, 0], spec)[1]).toBe(spec.height);
    // A hard hit there breaks glass.
    const model = carModel(spec);
    const point = onBody([1.36, 0.74, front - 0.2], spec);
    expect(shattered(model.panes ?? [], model.body.positions, { point, normal: [0, 0, 1], depth: 0.27 }, new Set()).length).toBeGreaterThan(0);
  });

  it('records a corner hit beside the car on the car', () => {
    const game = crash(12);
    const spec = specs.maluch as CarSpec;
    for (const d of maluch(game).dents) expect(Math.abs(d.point[0])).toBeLessThanOrEqual(spec.width / 2 + 1e-9);
  });
});

describe('dents', () => {
  const grid = () => {
    const out: number[] = [];
    for (let x = -2; x <= 2; x += 0.25) for (let y = 0; y <= 1; y += 0.25) out.push(x, y, -2);
    return out;
  };

  it('pushes nearby vertices in along the impact, nearer ones more, and leaves far ones alone', () => {
    const original = grid();
    const positions = original.slice();
    dent(positions, original, { point: [0, 0.5, -2], normal: [0, 0, 1], depth: 0.2 });
    const moved = (i: number) => positions[i * 3 + 2] - original[i * 3 + 2];
    const index = (x: number, y: number) => original.findIndex((_, i) => i % 3 === 0 && Math.abs(original[i] - x) < 1e-6 && Math.abs(original[i + 1] - y) < 1e-6) / 3;
    expect(moved(index(0, 0.5))).toBeCloseTo(0.2, 6);
    expect(moved(index(0.75, 0.5))).toBeGreaterThan(0);
    expect(moved(index(0.75, 0.5))).toBeLessThan(moved(index(0.25, 0.5)));
    expect(moved(index(1.5, 0.5))).toBe(0);
    for (let i = 0; i < positions.length; i += 3) {
      expect(positions[i]).toBe(original[i]);
      expect(positions[i + 1]).toBe(original[i + 1]);
    }
  });

  it('never moves a vertex more than 25 cm, however many crashes', () => {
    const original = grid();
    const positions = original.slice();
    for (let k = 0; k < 20; k++) dent(positions, original, { point: [0, 0.5, -2], normal: [0, 0, 1], depth: 0.2 });
    for (let i = 0; i < positions.length; i += 3) {
      const d = Math.hypot(positions[i] - original[i], positions[i + 1] - original[i + 1], positions[i + 2] - original[i + 2]);
      expect(d).toBeLessThanOrEqual(damageRules.maxDent + 1e-9);
    }
  });

  it('smokes from the Maluch’s rear engine and every other car’s front', () => {
    expect(engineAt(specs.maluch)[2]).toBeGreaterThan(0.5);
    expect(engineAt(specs.sedan)[2]).toBeLessThan(-0.5);
  });
});

describe('broken glass', () => {
  const cars = Object.values(specs).filter((s): s is CarSpec => s.kind === 'car' && !s.bike && !s.formula && !['humvee', 'tank', 'webcar', 'fireEngine', 'wildland', 'bus', 'schoolBus', 'transporter', 'snowmobile', 'plow', 'tractor'].includes(s.style));
  const centerOf = (positions: number[], p: Pane) => {
    let x = 0,
      y = 0,
      z = 0;
    const n = (p.end - p.start) || 1;
    for (let v = p.start; v < p.end; v++) {
      x += positions[v * 3];
      y += positions[v * 3 + 1];
      z += positions[v * 3 + 2];
    }
    return [x / n, y / n, z / n] as [number, number, number];
  };

  it('knows every car’s window panes: a windshield in front, and the rest', () => {
    for (const spec of cars) {
      const m = carModel(spec);
      expect(m.panes?.length, spec.style).toBeGreaterThanOrEqual(3);
      const shield = m.panes!.filter((p) => p.kind === 'windshield');
      expect(shield.length, spec.style).toBe(1);
      // The windshield reaches furthest forward (a quarter window by its foot may sit ahead of
      // its middle, as the Sienna's does).
      const front = (p: { start: number; end: number }) => Math.min(...Array.from({ length: p.end - p.start }, (_, k) => m.body.positions[(p.start + k) * 3 + 2]));
      expect(front(shield[0])).toBe(Math.min(...m.panes!.map(front)));
    }
  });

  it('a hard hit beside a pane breaks it, a bump or a far hit doesn’t, and a bullet breaks one it hits', () => {
    const m = carModel(specs.sedan as CarSpec);
    const side = m.panes!.find((p) => p.kind === 'window')!;
    const at = centerOf(m.body.positions, side);
    const near: [number, number, number] = [at[0], at[1] - 0.5, at[2]];
    const hard = shattered(m.panes!, m.body.positions, { point: near, normal: [-Math.sign(at[0]), 0, 0], depth: (10 - damageRules.free) * damageRules.dentPerSpeed }, new Set());
    expect(hard).toContain(m.panes!.indexOf(side));
    expect(shattered(m.panes!, m.body.positions, { point: near, normal: [-1, 0, 0], depth: 0.02 }, new Set())).toEqual([]);
    expect(shattered(m.panes!, m.body.positions, { point: [at[0], 0.2, at[2] + 30], normal: [-1, 0, 0], depth: 0.25 }, new Set())).toEqual([]);
    // A pistol round (a dent of 6 cm) right on the glass.
    expect(shattered(m.panes!, m.body.positions, { point: at, normal: [-1, 0, 0], depth: 0.06 }, new Set())).toContain(m.panes!.indexOf(side));
    // Already broken: not again.
    expect(shattered(m.panes!, m.body.positions, { point: at, normal: [-1, 0, 0], depth: 0.06 }, new Set([m.panes!.indexOf(side)]))).not.toContain(m.panes!.indexOf(side));
  });

  it('knocks a side window out and crazes the windshield white', () => {
    const m = carModel(specs.sedan as CarSpec);
    const positions = Float32Array.from(m.body.positions),
      colors = Uint8Array.from(m.body.colors);
    const side = m.panes!.findIndex((p) => p.kind === 'window'),
      shield = m.panes!.findIndex((p) => p.kind === 'windshield');
    breakPane(positions, colors, m.panes![side]);
    breakPane(positions, colors, m.panes![shield]);
    // The window's triangles collapse to nothing.
    const p = m.panes![side];
    for (let v = p.start + 1; v < p.end; v++) for (let k = 0; k < 3; k++) expect(positions[v * 3 + k]).toBeCloseTo(positions[p.start * 3 + k], 6);
    // The windshield stays, paler.
    const w = m.panes![shield];
    const light = (c: ArrayLike<number>, v: number) => c[v * 4] + c[v * 4 + 1] + c[v * 4 + 2];
    for (let v = w.start; v < w.end; v++) expect(light(colors, v)).toBeGreaterThan(light(m.body.colors, v) + 60);
    expect(positions[w.start * 3]).toBeCloseTo(m.body.positions[w.start * 3], 5);
  });
});

// Only cars took collision damage: ramming a Cessna or a mid-air collision did nothing, and
// boats never took any (finding 4.18).
describe('crashes in everything', () => {
  it('dents a parked Cessna a car drives into, as it would a car', () => {
    const game = testGame({}, [
      { id: 'maluch', model: 'maluch', x: 0, z: 0, yaw: 0 },
      { id: 'plane', model: 'plane', x: 0, z: -25, yaw: Math.PI / 2 },
    ]);
    game.resume();
    Object.assign(game.walker, game.entryPoint('maluch', -1));
    game.interact();
    const body = game.car!.body;
    body.velocity = body.forward.scale(14);
    hold(game, [], 3);
    expect(game.entry('plane')!.condition).toBeLessThan(95);
  });

  it('crashes and wears both aircraft in a mid-air collision', () => {
    const game = testGame({}, [
      { id: 'a', model: 'plane', x: 0, z: 0, yaw: 0 },
      { id: 'b', model: 'plane', x: 0, z: -60, yaw: Math.PI },
    ]);
    game.resume();
    const fly = (id: string, z: number, vz: number) => {
      const p = game.entry(id)!.physics as import('../../src/physics/plane').Plane;
      p.body.wake();
      p.body.position = new V3(0, 300, z);
      p.body.velocity = new V3(0, 0, vz);
      p.airborne = true;
      p.engine = 0.7;
      p.driven = true;
      return p;
    };
    const a = fly('a', 0, -40),
      b = fly('b', -60, 40);
    hold(game, [], 1.2);
    expect(a.crashed).toBe(true);
    expect(b.crashed).toBe(true);
    expect(game.entry('a')!.condition).toBeLessThan(80);
    expect(game.entry('b')!.condition).toBeLessThan(80);
  });

  it('wears a boat driven into a dock wall', () => {
    const game = testGame({ height: () => -12, waterLevel: 0, surface: 'water', boxes: [[-20, -45, 20, -40, 3]] }, [{ id: 'boat', model: 'speedboat', x: 0, z: 0, yaw: 0 }]);
    game.resume();
    Object.assign(game.walker, game.entryPoint('boat', -1));
    game.interact();
    expect(game.mode).toBe('boat');
    hold(game, [], 1);
    const body = game.current!.physics.body;
    body.velocity = body.forward.scale(14);
    hold(game, [], 3);
    expect(game.entry('boat')!.condition).toBeLessThan(95);
  });
});
