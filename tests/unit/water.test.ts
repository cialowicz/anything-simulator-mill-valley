import { describe, expect, it } from 'vitest';
import { Ripples, flatSea, fold, pacificEdge, seaAt, seaSurface, shallows, waterName, waveAmplitude, waveHeight, waveSet, waveShaderSource, waveShift, waveSteepness, waveUniforms, type Sea } from '../../src/gameplay/water';
import { Wakes, wakeSpread } from '../../src/gameplay/wakes';

describe('waves', () => {
  it('never rise above their summed amplitudes, which grow with the wind', () => {
    for (const wind of [2, 6, 11, 16]) {
      const set = waveSet(wind, 0);
      const total = set.reduce((s, w) => s + w.amp, 0);
      expect(total).toBeCloseTo(waveAmplitude(wind), 6);
      expect(waveAmplitude(wind)).toBeCloseTo(0.08 + 0.02 * wind + 0.0016 * wind * wind, 6);
      for (let k = 0; k < 400; k++) {
        const h = waveHeight(k * 7.3, k * 3.1, k * 0.37, set, 20);
        expect(Math.abs(h)).toBeLessThanOrEqual(total + 1e-9);
      }
    }
    expect(waveAmplitude(16)).toBeGreaterThan(waveAmplitude(2) * 5);
  });

  it('travel at deep-water speed with the wind, and calm down in the shallows', () => {
    const set = waveSet(11, 0);
    expect(set).toHaveLength(4);
    for (const w of set) {
      const lambda = (2 * Math.PI) / w.k;
      expect(w.omega / w.k).toBeCloseTo(Math.sqrt((9.81 * lambda) / (2 * Math.PI)), 6);
      // Within 60° of the wind (blowing toward +x when the direction is 0).
      expect(w.dx).toBeGreaterThan(0.45);
    }
    let deep = 0,
      shallow = 0;
    for (let k = 0; k < 200; k++) {
      deep = Math.max(deep, Math.abs(waveHeight(k * 1.7, k * 2.3, k * 0.21, set, 10)));
      shallow = Math.max(shallow, Math.abs(waveHeight(k * 1.7, k * 2.3, k * 0.21, set, 0.5)));
    }
    expect(shallow).toBeLessThanOrEqual(deep * 0.25 + 1e-9);
  });

  it('feeds the shader the very same numbers', () => {
    const set = waveSet(9, 0.3);
    const glsl = waveShaderSource();
    expect(glsl).toContain('uniform vec4 uWaves[4]');
    expect(glsl).toContain('uniform vec4 uChop;');
    expect(glsl).toContain('uniform vec4 uRipples[16]');
    expect(glsl).toContain('vec3 seaOffset(vec2 p, float shallow, float open)');
    // Evaluating the shader's formula on the packed uniforms gives the game's wave height and
    // sideways shift.
    const u = waveUniforms(set);
    const shader = (x: number, z: number, t: number, depth: number) => {
      let h = 0,
        dx = 0,
        dz = 0;
      for (let i = 0; i < 4; i++) {
        const [kx, kz, omega, amp] = u.waves.slice(i * 4, i * 4 + 4);
        const k = Math.hypot(kx, kz);
        const theta = kx * x + kz * z - omega * t + u.phases[i];
        h += amp * Math.sin(theta);
        dx += u.chop[i] * amp * (kx / k) * Math.cos(theta);
        dz += u.chop[i] * amp * (kz / k) * Math.cos(theta);
      }
      const s = Math.max(0, Math.min(1, depth / 2));
      return { h: h * s, dx: dx * s, dz: dz * s };
    };
    for (let k = 0; k < 50; k++) {
      const [x, z, t, depth] = [k * 3.3, k * 1.9, k * 0.4, 1 + (k % 4)];
      const drawn = shader(x, z, t, depth);
      expect(drawn.h).toBeCloseTo(waveHeight(x, z, t, set, depth), 9);
      const [sx, sz] = waveShift(x, z, t, set, shallows(depth));
      expect(drawn.dx).toBeCloseTo(sx, 9);
      expect(drawn.dz).toBeCloseTo(sz, 9);
    }
  });
});

describe('sharp crests', () => {
  it('steepen with the wind, and the sea never folds over itself', () => {
    for (const wind of [0, 2, 6, 11, 16, 25]) {
      expect(waveSteepness(wind)).toBeCloseTo(Math.min(1, 0.3 + 0.045 * wind), 9);
      for (const w of [...waveSet(wind, 0.7), ...swellSet(wind)]) expect(w.q).toBeCloseTo(waveSteepness(wind), 9);
      expect(fold(waveSet(wind, 0.7)) + fold(swellSet(wind))).toBeLessThan(1);
    }
    expect(waveSteepness(16)).toBeGreaterThan(waveSteepness(2));
  });

  it('are narrower than the troughs in a storm', () => {
    // The storm's longest wave alone, along its direction: its top half is narrower than its bottom half.
    const wave = waveSet(16, 0)[0];
    const sea: Sea = { waves: [wave], swell: [], depth: () => 20, exposure: () => 1 };
    const lambda = (2 * Math.PI) / wave.k;
    let top = 0,
      bottom = 0;
    const step = 0.01;
    for (let s = 0; s < lambda * 4; s += step) {
      const h = seaSurface(sea, wave.dx * s, wave.dz * s, 1.3).height;
      if (h > wave.amp / 2) top += step;
      if (h < -wave.amp / 2) bottom += step;
    }
    expect(top).toBeLessThan(bottom * 0.9);
  });

  it("finds the drawn surface's height within 2 cm, in a storm with swell", () => {
    const sea = openSea(16);
    for (let k = 0; k < 400; k++) {
      // A point of water, where the shader draws it, and the game's height there.
      const x0 = ((k * 37.1) % 300) - 150,
        z0 = ((k * 53.7) % 300) - 150,
        t = k * 0.173;
      const drawn = seaAt(sea, x0, z0, t);
      expect(Math.abs(seaSurface(sea, drawn.x, drawn.z, t).height - drawn.height)).toBeLessThan(0.02);
    }
  });

  it('calm down sideways in the shallows as well', () => {
    const set = waveSet(16, 0);
    const [dx, dz] = waveShift(12, 7, 3, set, shallows(0.5));
    const [fx, fz] = waveShift(12, 7, 3, set, shallows(10));
    expect(Math.hypot(dx, dz)).toBeCloseTo(Math.hypot(fx, fz) * 0.25, 9);
  });

  it('carry wakes, which calm in the shallows too', () => {
    const wakes = new Wakes();
    wakes.add('boat', 0, 0, 0, 0.3, 12);
    const deep = { ...openSea(0), wakes },
      shoal = { ...deep, depth: () => 0.5 };
    const r = wakeSpread(12) * 2;
    const still = (s: typeof deep) => seaSurface({ ...s, waves: [], swell: [] }, r, 0, 2).height;
    expect(still(deep)).toBeCloseTo(wakes.height(r, 0, 2), 9);
    expect(still(shoal)).toBeCloseTo(wakes.height(r, 0, 2) * shallows(0.5), 9);
  });
});

/** Open Pacific water 20 m deep in a wind of `wind` m/s. */
function openSea(wind: number): Sea {
  return { waves: waveSet(wind, 0.4), swell: swellSet(wind), depth: () => 20, exposure: () => 1 };
}

describe('ripples', () => {
  it('keeps the newest 16, each fading out over 3 s', () => {
    const r = new Ripples();
    r.add(0, 0, 0, 1);
    expect(r.height(0.5, 0, 0.2)).not.toBe(0);
    expect(r.height(0.5, 0, 3.01)).toBe(0);
    for (let i = 1; i <= 16; i++) r.add(i * 10, 0, 1, 1);
    expect(r.active(1)).toHaveLength(16);
    expect(r.active(1).some((p) => p.x === 0)).toBe(false);
  });
});

import { V3 } from '../../src/physics/math';
import { dt, testGame, testLayout } from './helpers';
import { Simulation } from '../../src/gameplay/simulation';
import { flatWorld } from '../../src/physics/world';

/** Land west of x = 20, a beach down to x = 30, then 12 m of water. */
const bay = (x: number) => (x < 20 ? 0.5 : x < 30 ? 0.5 - (x - 20) * 1.25 : -12);
function swimmer(surface = (_x: number, _z: number, _t: number) => 0) {
  const game = testGame({ height: (x) => bay(x), waterLevel: 0 }, [
    { id: 'maluch', model: 'maluch', x: 12, z: 0, yaw: -Math.PI / 2 },
    { id: 'plane', model: 'plane', x: -200, z: 0, yaw: 0 },
  ]);
  game.resume();
  game.water = { surface };
  return game;
}
const hold = (game: Simulation, keys: string[], seconds: number, each?: () => void) => {
  const set = new Set(keys);
  for (let t = 0; t < seconds; t += dt) {
    game.step(dt, set);
    each?.();
  }
};

describe('swimming and diving', () => {
  it('floats on the waves', () => {
    const game = swimmer((_x, _z, t) => 0.3 * Math.sin(t * 2));
    Object.assign(game.walker, { x: 60, z: 0, y: -1.25 });
    let worst = 0;
    hold(game, [], 4, () => {
      if (game.time > 1) worst = Math.max(worst, Math.abs(game.walker.y + 1.25 - 0.3 * Math.sin(game.time * 2)));
    });
    expect(game.walker.swimming).toBe(true);
    expect(worst).toBeLessThan(0.08);
  });

  // At the depth where swimming starts, a little swell switched it on and off every few steps.
  it('keeps swimming, or wading, as a small swell rises and falls at the depth where swimming starts', () => {
    const game = swimmer((_x, _z, t) => 0.1 * Math.sin(t * 3));
    // 1.3 m of water: the swell takes it between 1.2 and 1.4 m.
    const x = 20 + 1.8 / 1.25;
    Object.assign(game.walker, { x, z: 0, y: -1.3 });
    let flips = 0,
      was = game.walker.swimming;
    hold(game, [], 6, () => {
      if (game.walker.swimming !== was) flips++;
      was = game.walker.swimming;
    });
    expect(flips).toBeLessThanOrEqual(1);
  });

  it('dives with C to the floor, and floats back up when let go', () => {
    const game = swimmer();
    Object.assign(game.walker, { x: 60, z: 0, y: -1.25 });
    hold(game, ['KeyC'], 10);
    expect(game.walker.y).toBeLessThan(-11.5);
    expect(game.walker.underwater).toBe(true);
    hold(game, [], 22);
    expect(game.walker.y).toBeGreaterThan(-1.4);
    expect(game.walker.underwater).toBe(false);
  });

  it('holds its breath for 25 s, refills it in 5 s, and drowning hurts and knocks you out', () => {
    const game = swimmer();
    // 10 s on the bottom costs 10 s of breath.
    Object.assign(game.walker, { x: 60, z: 0, y: -6 });
    hold(game, ['KeyC'], 10);
    expect(game.breath).toBeCloseTo(15, 0);
    // Back at the surface it refills at 5 a second.
    Object.assign(game.walker, { y: -1.25 });
    hold(game, [], 3);
    expect(game.breath).toBeGreaterThan(24.9);
    const health = game.health;
    Object.assign(game.walker, { y: -8 });
    hold(game, ['KeyC'], 28);
    expect(game.health).toBeLessThan(health - 10);
    hold(game, ['KeyC'], 20);
    expect(game.knockedOut > 0 || game.health === 100).toBe(true);
  });
});

describe('falling into the water', () => {
  // The swim began on the water's depth alone: stepping off a dock or a cliff over deep water
  // put you at the surface at once, and C sank you through the air.
  it('falls from a height over deep water, splashes in unhurt, and swims once there', () => {
    const game = swimmer();
    Object.assign(game.walker, { x: 60, z: 0, y: 8 });
    hold(game, ['KeyC'], 0.5);
    expect(game.walker.swimming).toBe(false);
    expect(game.walker.airborne).toBe(true);
    expect(game.walker.y).toBeGreaterThan(5);
    expect(game.walker.y).toBeLessThan(7.5);
    hold(game, [], 2);
    expect(game.walker.swimming).toBe(true);
    expect(game.walker.y).toBeCloseTo(-1.25, 1);
    expect(game.health).toBe(100);
    expect(game.splashes).toHaveLength(1);
    expect(game.splashes[0].speed).toBeGreaterThan(3);
  });

  it('jumps off the end of a quay and drops to the water', () => {
    const world = flatWorld({ height: (x) => (x < 50 ? 3 : -5), waterLevel: 0 });
    const game = new Simulation(world, testLayout([{ id: 'maluch', model: 'maluch', x: 12, z: 0, yaw: 0 }]));
    game.resume();
    Object.assign(game.walker, { x: 49.8, z: 0, y: 3, yaw: -Math.PI / 2 });
    hold(game, ['KeyW'], 0.4);
    expect(game.walker.x).toBeGreaterThan(50);
    expect(game.walker.swimming).toBe(false);
    expect(game.walker.y).toBeGreaterThan(0);
    hold(game, [], 1.5);
    expect(game.walker.swimming).toBe(true);
  });
});

describe('climbing out', () => {
  /** A quay `top` m above the water west of x = 50, 5 m of water east of it; a dock 0.45 m up over the water along z = 0 from x = 60 to 80. */
  function quay(top = 0.45) {
    const world = flatWorld({ height: (x) => (x < 50 ? top : -5), waterLevel: 0 });
    const ground = world.ground;
    world.ground = (x, z, fromY) => (x > 60 && x < 80 && Math.abs(z) < 1.2 && fromY >= -0.05 ? { ...ground(x, z, fromY), y: 0.45 } : ground(x, z, fromY));
    const game = new Simulation(world, testLayout([{ id: 'maluch', model: 'maluch', x: 12, z: 0, yaw: 0 }]));
    game.resume();
    return game;
  }
  const swimAt = (game: Simulation, x: number, z: number, yaw: number) => {
    Object.assign(game.walker, { x, z, yaw, y: -1.25, swimming: true });
    hold(game, [], 0.5);
    expect(game.walker.swimming).toBe(true);
  };

  it('climbs out onto a low quay with Space, on your feet, facing the same way', () => {
    const game = quay();
    swimAt(game, 50.6, 0, Math.PI / 2);
    expect(game.canClimb).toBe(true);
    hold(game, ['Space'], 0.1);
    hold(game, [], 0.5);
    expect(game.walker.swimming).toBe(false);
    expect(game.walker.x).toBeLessThan(50);
    expect(game.walker.y).toBeCloseTo(0.45, 2);
    expect(game.walker.yaw).toBeCloseTo(Math.PI / 2, 5);
    // And walks on from there.
    hold(game, ['KeyW'], 1);
    expect(game.walker.x).toBeLessThan(47);
  });

  it('climbs out even facing away from the quay', () => {
    const game = quay();
    swimAt(game, 50.6, 0, -Math.PI / 2);
    hold(game, ['Space'], 0.1);
    expect(game.walker.swimming).toBe(false);
    expect(game.walker.x).toBeLessThan(50);
  });

  it("can't climb a wall 2.5 m high, or a quay 3 m away", () => {
    const high = quay(2.5);
    swimAt(high, 50.6, 0, Math.PI / 2);
    hold(high, ['Space'], 0.5);
    expect(high.walker.swimming).toBe(true);
    const far = quay();
    swimAt(far, 53, 0, Math.PI / 2);
    expect(far.canClimb).toBe(false);
    hold(far, ['Space'], 0.1);
    expect(far.walker.swimming).toBe(true);
    expect(far.walker.x).toBeGreaterThan(52);
  });

  it('climbs onto a dock from beside it, but not up through it from underneath', () => {
    const game = quay();
    swimAt(game, 70, 0, 0);
    hold(game, ['Space'], 0.3);
    expect(game.walker.swimming).toBe(true);
    swimAt(game, 70, 1.6, 0);
    hold(game, ['Space'], 0.1);
    expect(game.walker.swimming).toBe(false);
    expect(Math.abs(game.walker.z)).toBeLessThan(1.2);
    expect(game.walker.y).toBeCloseTo(0.45, 2);
  });
});

describe('vehicles in the water', () => {
  it('a car driven into the bay floods and sinks slowly, the driver runs out of air, and E gets them out swimming', () => {
    const game = swimmer();
    Object.assign(game.walker, game.entryPoint('maluch', -1));
    game.interact();
    expect(game.mode).toBe('maluch');
    let fastest = 0;
    hold(game, ['KeyW'], 6);
    hold(game, [], 30, () => (fastest = Math.min(fastest, game.car!.body.velocity.y)));
    expect(game.car!.flooded).toBe(true);
    // Well under, on the sloping bay floor.
    expect(game.car!.body.position.y).toBeLessThan(-3);
    expect(fastest).toBeGreaterThan(-0.6);
    expect(game.breath).toBeLessThan(25);
    expect(game.notice).toContain('Sinking');
    game.interact();
    expect(game.mode).toBe('foot');
    expect(game.walker.swimming).toBe(true);
    expect(game.walker.y).toBeLessThan(-3);
  });

  it('an airplane that hits the water at 30 m/s crashes', () => {
    const game = swimmer();
    const plane = game.entry('plane')!.physics;
    plane.place(game.world, 100, 0, 0);
    plane.body.wake();
    plane.body.position = new V3(100, 3, 0);
    plane.body.velocity = new V3(0, -10, -28);
    hold(game, [], 2);
    expect((plane as import('../../src/physics/plane').Plane).crashed).toBe(true);
    expect((plane as import('../../src/physics/plane').Plane).crashReason).toBe('Crashed into the water');
  });
});

import { Terrain } from '../../src/world/map';
import { exposureAt, oceanField, surf, swellAmplitude, swellHeight, swellSet, swellUniforms } from '../../src/gameplay/water';

/**
 * A test coast, 20 m cells, x −4000…0 and z −2000…1000. The Pacific lies west of x = −1500.
 * A headland reaches west to x = −2000 at z −200…0. A lagoon sits behind a spit, open only at
 * its north end. In the south-east, a bay opens off the south edge east of the Pacific.
 */
function testCoast() {
  const cell = 20,
    minX = -4000,
    minZ = -2000;
  const cols = 201,
    rows = 151;
  const heights = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const x = minX + c * cell,
        z = minZ + r * cell;
      let land = x > -1500;
      if (z >= -200 && z <= 0 && x > -2000) land = true;
      if (x >= -1450 && x <= -1000 && z >= 300 && z <= 700) land = false; // lagoon
      if (x >= -1500 && x < -1450 && z >= 320) land = true; // spit
      if (x >= -400 && z >= 600) land = false; // bay
      heights[r * cols + c] = land ? 10 : -10;
    }
  return new Terrain(minX, minZ, cols, rows, cell, heights, new Uint8Array(cols * rows));
}

describe('the Pacific', () => {
  const field = oceanField(testCoast(), { cell: 20, openSea: (x) => x < -2000 });

  it('finds open water off the Pacific edge and shelter in the lagoon, the bay and behind the headland', () => {
    expect(exposureAt(field, -3500, -1500)).toBeGreaterThan(0.95);
    expect(exposureAt(field, -3500, 800)).toBeGreaterThan(0.95);
    expect(exposureAt(field, -1200, 550)).toBeLessThan(0.1);
    expect(exposureAt(field, -200, 900)).toBeLessThan(0.1);
    expect(exposureAt(field, -1000, -1000)).toBe(0); // land
    // Just north of the headland is in its shadow; farther north the swell gets past its tip.
    const behind = exposureAt(field, -1600, -260);
    const past = exposureAt(field, -1600, -1700);
    expect(behind).toBeLessThan(0.35);
    expect(past).toBeGreaterThan(0.8);
    // The shadow's edge is soft.
    let soft = false;
    for (let z = -260; z >= -1700; z -= 20) {
      const e = exposureAt(field, -1600, z);
      if (e > 0.2 && e < 0.8) soft = true;
    }
    expect(soft).toBe(true);
  });

  it('rolls long swell in from the south-south-west, growing with the wind', () => {
    for (const wind of [1, 6, 16]) {
      const set = swellSet(wind);
      expect(set).toHaveLength(2);
      expect(set.reduce((s, w) => s + w.amp, 0)).toBeCloseTo(swellAmplitude(wind), 6);
      expect(swellAmplitude(wind)).toBeCloseTo(0.35 + 0.0055 * wind * wind, 6);
      for (const w of set) {
        expect(w.dz).toBeLessThan(-0.6); // toward the north…
        expect(w.dx).toBeGreaterThan(0.1); // …and east
      }
      const periods = set.map((w) => (2 * Math.PI) / w.omega).sort((a, b) => a - b);
      expect(periods[0]).toBeCloseTo(7.6, 1);
      expect(periods[1]).toBeCloseTo(9.5, 1);
    }
    const set = swellSet(8);
    let open = 0;
    for (let k = 0; k < 400; k++) {
      const h = swellHeight(k * 7.3, k * 3.1, k * 0.37, set, 20, 1);
      expect(Math.abs(h)).toBeLessThanOrEqual(swellAmplitude(8) + 1e-9);
      open = Math.max(open, Math.abs(h));
      expect(swellHeight(k * 7.3, k * 3.1, k * 0.37, set, 20, 0)).toBe(0);
      expect(swellHeight(k * 7.3, k * 3.1, k * 0.37, set, 0, 1)).toBe(0);
      expect(Math.abs(swellHeight(k * 7.3, k * 3.1, k * 0.37, set, 20, 0.5))).toBeCloseTo(Math.abs(swellHeight(k * 7.3, k * 3.1, k * 0.37, set, 20, 1)) / 2, 9);
    }
    expect(open).toBeGreaterThan(swellAmplitude(8) * 0.8);
  });

  it('breaks into surf only on open shallow water, and the surf rolls shoreward', () => {
    const set = swellSet(6);
    let most = 0,
      white = 1;
    for (let k = 0; k < 300; k++) {
      const t = k * 0.13;
      expect(surf(k * 3, 0, t, set, 6, 1)).toBe(0);
      expect(surf(k * 3, 0, t, set, 2, 0)).toBe(0);
      most = Math.max(most, surf(k * 3, 0, t, set, 3, 1));
      // In the last 0.4 m the whitewater never quite clears.
      white = Math.min(white, surf(k * 3, 0, t, set, 0.3, 1));
    }
    expect(most).toBeGreaterThan(0.5);
    expect(white).toBeGreaterThanOrEqual(0.35 - 1e-9);
    // With one wave, the foam pattern moves along at the wave's speed.
    const one = [set[0]];
    const c = one[0].omega / one[0].k;
    for (let s = 0; s < 100; s += 7) {
      const x = s * one[0].dx,
        z = s * one[0].dz;
      const later = surf(x + one[0].dx * c * 0.8, z + one[0].dz * c * 0.8, 3.8, one, 2, 1);
      expect(later).toBeCloseTo(surf(x, z, 3, one, 2, 1), 6);
    }
  });

  it('gives the shader the same swell and surf', () => {
    const glsl = waveShaderSource();
    expect(glsl).toContain('uniform vec4 uSwell[2]');
    expect(glsl).toContain('float swellHeight(vec2 p, float depth, float exposure)');
    expect(glsl).toContain('float surf(vec2 p, float depth, float exposure)');
    const set = swellSet(7);
    const u = swellUniforms(set);
    // The swell's sideways shift, as the wind waves'.
    expect(glsl).toContain('uniform vec2 uSwellChop;');
    expect(u.chop).toEqual(set.map((w) => w.q));
    const total = set.reduce((s, w) => s + w.amp, 0);
    const raw = (x: number, z: number, t: number) => {
      let h = 0;
      for (let i = 0; i < 2; i++) h += u.waves[i * 4 + 3] * Math.sin(u.waves[i * 4] * x + u.waves[i * 4 + 1] * z - u.waves[i * 4 + 2] * t + u.phases[i]);
      return h;
    };
    const smooth = (a: number, b: number, v: number) => {
      const q = Math.max(0, Math.min(1, (v - a) / (b - a)));
      return q * q * (3 - 2 * q);
    };
    for (let k = 0; k < 50; k++) {
      const x = k * 3.3,
        z = k * 1.9,
        t = k * 0.4,
        depth = 0.5 + (k % 7),
        e = (k % 5) / 4;
      expect(raw(x, z, t) * e * Math.max(0, Math.min(1, depth / 3))).toBeCloseTo(swellHeight(x, z, t, set, depth, e), 9);
      const r = raw(x, z, t) / u.total;
      const foam = e * Math.min(1, (1 - smooth(2, 6, depth)) * smooth(0.05, 0.55, r) + (1 - smooth(0.4, 2.5, depth)) * (0.35 + 0.65 * smooth(-0.4, 0.4, r)));
      expect(u.total).toBeCloseTo(total, 9);
      expect(foam).toBeCloseTo(surf(x, z, t, set, depth, e), 9);
    }
  });
});

describe('naming the water', () => {
  // Lat/lon to world meters, as the map build projects them.
  const at = (lat: number, lon: number) => ({
    x: (lon + 122.54801) * (Math.PI / 180) * 6378137 * Math.cos(37.90649 * (Math.PI / 180)),
    z: -(lat - 37.90649) * (Math.PI / 180) * 6378137,
  });
  const name = (lat: number, lon: number) => {
    const p = at(lat, lon);
    return waterName(p.x, p.z);
  };

  it('knows the Pacific, the Golden Gate, Richardson Bay and San Francisco Bay', () => {
    expect(name(37.8925, -122.648)).toBe('Pacific Ocean'); // off Stinson Beach
    expect(name(37.82, -122.54)).toBe('Pacific Ocean'); // off Point Bonita
    expect(name(37.832, -122.555)).toBe('Pacific Ocean'); // off Tennessee Valley
    expect(name(37.818, -122.49)).toBe('Golden Gate');
    expect(name(37.875, -122.49)).toBe('Richardson Bay'); // beside the airfield
    expect(name(37.89, -122.525)).toBe('Richardson Bay'); // off Mill Valley's shore
    expect(name(37.862, -122.418)).toBe('San Francisco Bay'); // off Angel Island
    expect(name(37.827, -122.42)).toBe('San Francisco Bay'); // by Alcatraz
    expect(name(37.94, -122.52)).toBe('San Francisco Bay'); // off the made-up north coast
  });

  it('names the drowned watershed lakes Lagunitas Fjord, the drowned valleys either side Kent Sound and Phoenix Inlet, and the sea beyond the Pacific', () => {
    expect(name(37.9445, -122.6295)).toBe('Lagunitas Fjord'); // Alpine Lake
    expect(name(37.953, -122.604)).toBe('Lagunitas Fjord'); // Bon Tempe Lake
    expect(name(37.9467, -122.5964)).toBe('Lagunitas Fjord'); // Lake Lagunitas
    expect(name(37.9451, -122.6451)).toBe('Lagunitas Fjord'); // Lagunitas Creek's gorge below Alpine Dam
    expect(name(37.9502, -122.6513)).toBe('Kent Sound'); // where Kent Lake was
    expect(name(37.968, -122.665)).toBe('Kent Sound'); // where Carson Creek ran
    expect(name(37.9555, -122.5745)).toBe('Phoenix Inlet'); // Phoenix Lake
    expect(name(37.9655, -122.5915)).toBe('Phoenix Inlet'); // where Deer Park was
    expect(name(37.92, -122.69)).toBe('Pacific Ocean'); // Bolinas Lagoon
    expect(name(37.99, -122.62)).toBe('Pacific Ocean'); // where Fairfax was
  });

  it("lets the swell in off the west edge and the Golden Gate's mouth, not from the bay", () => {
    expect(pacificEdge(at(37.9, -122.684).x)).toBe(true);
    expect(pacificEdge(at(37.81435, -122.53).x)).toBe(true); // south of Point Bonita
    expect(pacificEdge(at(37.81435, -122.48).x)).toBe(false); // behind San Francisco
    expect(pacificEdge(at(37.85, -122.41679).x)).toBe(false);
  });
});

describe('the flat sea', () => {
  it('covers the whole map with at least 40 km to spare on every side', () => {
    const map = { minX: -18995, minZ: -9500, maxX: 11525, maxZ: 10255 };
    const sea = flatSea(map);
    const half = (sea.cells * sea.spacing) / 2;
    expect(sea.x - half).toBeLessThanOrEqual(map.minX - 40_000);
    expect(sea.x + half).toBeGreaterThanOrEqual(map.maxX + 40_000);
    expect(sea.z - half).toBeLessThanOrEqual(map.minZ - 40_000);
    expect(sea.z + half).toBeGreaterThanOrEqual(map.maxZ + 40_000);
  });
});
