// Points for slides, near misses and jumps (specs/84-driving-points.md).
import { describe, expect, it } from 'vitest';
import { drivingView, DrivingPoints, pointRules, type DrivingView } from '../../src/gameplay/driving-points';
import { driveAs } from '../../src/gameplay/driving-model';
import { saveKeys } from '../../src/gameplay/saves';
import { specs, type CarSpec } from '../../src/gameplay/vehicles';
import { Car } from '../../src/physics/car';
import { V3 } from '../../src/physics/math';
import { flatWorld } from '../../src/physics/world';

function memory() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
}
const deg = Math.PI / 180;

function setUp(hz = 60, storage = memory()) {
  const points = new DrivingPoints(storage);
  let time = 0, x = 0;
  const run = (seconds: number, over: Partial<DrivingView> = {}) => {
    for (let i = 0; i < Math.round(seconds * hz); i++) {
      time += 1 / hz;
      const speed = over.speed ?? 25;
      x += speed / hz;
      points.step(time, { id: 'mine', x, z: 0, speed, slide: 0, grounded: 4, up: 1, condition: 100, circles: () => [{ x, z: 0, radius: 1, y0: 0, y1: 1.5 }], velocity: { x: speed, z: 0 }, traffic: [], ...over });
    }
    return points;
  };
  return { points, run, storage, at: () => x, now: () => time };
}

describe('a slide', () => {
  it('scores its angle and speed for as long as it lasts, at any frame rate', () => {
    for (const hz of [30, 120]) {
      const t = setUp(hz);
      t.run(1);
      t.run(2, { slide: 30 * deg });
      expect(t.points.now?.label).toBe('Slide');
      expect(t.points.now!.points).toBeGreaterThan(270);
      expect(t.points.now!.points).toBeLessThan(330);
      t.run(3);
      expect(t.points.now).toBeNull();
      expect(t.points.total).toBeGreaterThan(270);
      expect(t.points.best).toBe(t.points.total);
    }
  });

  it('needs the angle, the speed and half a second', () => {
    for (const [seconds, over] of [
      [3, { slide: 10 * deg }],
      [3, { slide: 30 * deg, speed: 7 }],
      [0.4, { slide: 30 * deg }],
      [3, { slide: 30 * deg, grounded: 0 }],
    ] as const) {
      const t = setUp();
      t.run(seconds, over);
      t.run(3);
      expect(t.points.total, JSON.stringify(over)).toBeLessThanOrEqual('grounded' in over ? 750 : 0);
    }
  });

  it('is worth at most so much, so circles in a parking lot run dry', () => {
    const t = setUp();
    t.run(60, { slide: 60 * deg });
    expect(t.points.chain).toBe(pointRules.slide.most);
  });

  it('counts again swung to the other side', () => {
    const t = setUp();
    t.run(1.5, { slide: 30 * deg });
    t.run(0.2, { slide: 0 });
    t.run(1.5, { slide: -30 * deg });
    expect(t.points.feats).toBe(2);
    expect(t.points.multiplier).toBe(2);
  });
});

describe('a near miss', () => {
  /** A car coming the other way, `gap` m clear of this one's side, passing half a second in. */
  const pass = (gap: number, { id = 7 as number | null, speed = -15, mine = 25, up = 0 } = {}) => {
    const t = setUp();
    t.run(0.1, { speed: mine });
    const from = t.at() + (mine - speed) * 0.5, start = t.now();
    for (let i = 0; i < 60; i++) {
      const other = from + speed * (t.now() + 1 / 60 - start);
      t.run(1 / 60, { speed: mine, traffic: [{ id: id ?? undefined, circles: [{ x: other, z: 2 + gap, radius: 1, y0: up, y1: up + 1.5 }], velocity: new V3(speed, 0, 0) }] });
    }
    return t;
  };

  it('scores once, for passing close', () => {
    const t = pass(0.6);
    expect(t.points.feats).toBe(1);
    expect(t.points.now?.label).toBe('Near miss');
    expect(t.points.chain).toBe(100 + 4 * 40);
  });

  it('doesn’t for a wide pass, a touch, slow going, keeping pace, a parked car, a bridge overhead or a person', () => {
    expect(pass(2).points.feats).toBe(0);
    expect(pass(-0.3).points.feats).toBe(0);
    expect(pass(0.6, { mine: 8, speed: -10 }).points.feats).toBe(0);
    expect(pass(0.6, { speed: 20 }).points.feats).toBe(0);
    expect(pass(0.6, { speed: 0 }).points.feats).toBe(0);
    expect(pass(0.6, { up: 6 }).points.feats).toBe(0);
    expect(pass(0.6, { id: null }).points.feats).toBe(0);
  });
});

describe('a jump', () => {
  it('scores its time in the air once it lands on its wheels', () => {
    const t = setUp();
    t.run(1);
    t.run(1.2, { grounded: 0 });
    expect(t.points.feats).toBe(0);
    t.run(0.5);
    expect(t.points.now?.label).toBe('Jump');
    expect(t.points.chain).toBeGreaterThan(280);
    expect(t.points.chain).toBeLessThan(320);
  });

  it('doesn’t for a hop, or on its roof', () => {
    const t = setUp();
    t.run(0.3, { grounded: 0 });
    t.run(0.5);
    expect(t.points.feats).toBe(0);
    t.run(1.2, { grounded: 0 });
    t.run(0.5, { up: -1 });
    expect(t.points.feats).toBe(0);
  });
});

describe('the chain', () => {
  const slide = (t: ReturnType<typeof setUp>, side = 1) => t.run(1.5, { slide: 30 * side * deg });

  it('multiplies by its feats, up to five', () => {
    const t = setUp();
    for (let i = 0; i < 7; i++) {
      slide(t, i % 2 ? 1 : -1);
      t.run(0.3);
    }
    expect(t.points.feats).toBe(7);
    expect(t.points.multiplier).toBe(5);
    const { chain } = t.points;
    t.run(3);
    expect(t.points.total).toBe(chain * 5);
    expect(t.points.ended).toMatchObject({ banked: true, points: chain * 5, best: true });
  });

  it('waits for a slide still going', () => {
    const t = setUp();
    slide(t);
    t.run(5, { slide: 30 * deg });
    expect(t.points.total).toBe(0);
  });

  it('is lost to damage, a spin or a reset', () => {
    const hurt = setUp();
    slide(hurt);
    hurt.run(0.1, { condition: 90 });
    expect(hurt.points.chain).toBe(0);
    expect(hurt.points.ended).toMatchObject({ banked: false });

    const spin = setUp();
    slide(spin);
    spin.run(0.2, { slide: 130 * deg });
    expect(spin.points.chain).toBe(0);

    const reset = setUp();
    slide(reset);
    reset.points.step(reset.now() + 0.02, { ...view(), x: reset.at() + 500 });
    expect(reset.points.chain).toBe(0);
    for (const t of [hurt, spin, reset]) {
      t.run(4, t === hurt ? { condition: 90 } : {});
      expect(t.points.total).toBe(0);
    }
  });

  it('is banked when you get out', () => {
    const t = setUp();
    slide(t);
    t.points.step(t.now() + 0.02, null);
    expect(t.points.total).toBeGreaterThan(0);
  });

  it('isn’t lost to damage from before you got in, or a repair', () => {
    const t = setUp();
    t.run(1, { condition: 60 });
    t.run(1.5, { slide: 30 * deg, condition: 60 });
    t.run(3, { condition: 100 });
    expect(t.points.total).toBeGreaterThan(0);
  });

  it('keeps the total and the best chain, and shrugs off a damaged save', () => {
    const storage = memory(), t = setUp(60, storage);
    slide(t);
    t.run(3);
    const first = t.points.best;
    t.run(0.8, { slide: 20 * deg });
    t.run(3);
    expect(t.points.ended).toMatchObject({ banked: true, best: false });
    const again = new DrivingPoints(storage);
    expect(again.best).toBe(first);
    expect(again.total).toBe(t.points.total);
    expect(again.total).toBeGreaterThan(first);
    for (const raw of ['{', 'null', '{"total":-4,"best":"x"}', '[]']) {
      storage.setItem(saveKeys.drivingPoints.key, raw);
      expect(new DrivingPoints(storage)).toMatchObject({ total: 0, best: 0 });
    }
    expect(saveKeys.drivingPoints.kind).toBe('progress');
  });
});

/** A plain view, standing in for a car driving straight. */
const view = (): DrivingView => ({ id: 'mine', x: 0, z: 0, speed: 25, slide: 0, grounded: 4, up: 1, condition: 100, circles: () => [], velocity: { x: 25, z: 0 }, traffic: [] });

describe('a real car', () => {
  it('scores a flicked slide on the Default model', () => {
    const world = flatWorld(), car = new Car(specs.rstron as CarSpec), points = new DrivingPoints();
    driveAs(car, 'default');
    car.driven = car.controls.player = true;
    car.place(world, 0, 0, 0);
    car.body.wake();
    car.body.velocity = car.body.forward.scale(26);
    const entry = { id: 'mine', condition: 100 };
    let time = 0;
    for (const [seconds, throttle, steer] of [[0.35, 0, -1], [0.35, 0, 1], [1.5, 1, 1], [2, 1, 0], [3, 0.3, 0]] as const)
      for (let i = 0; i < seconds * 120; i++) {
        car.controls = { ...car.controls, throttle, steer, brake: 0, handbrake: false, player: true };
        car.step(1 / 120, world);
        points.step((time += 1 / 120), drivingView(entry, car, []));
      }
    expect(points.feats).toBe(0);
    expect(points.total).toBeGreaterThan(100);
  });
});
