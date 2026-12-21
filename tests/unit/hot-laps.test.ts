// Lap times and ghosts at Lagunitas Ridge (specs/83-ridge-lap-times.md), on the real circuit.
import { describe, expect, it } from 'vitest';
import { HotLaps, LapBook, lapKey, lapRules, type LapCar } from '../../src/gameplay/hot-laps';
import { driveAs } from '../../src/gameplay/driving-model';
import { saveKeys } from '../../src/gameplay/saves';
import { specs, type ModelId } from '../../src/gameplay/vehicles';
import { Car } from '../../src/physics/car';
import { pitEdge } from '../../src/world/lagunitas';
import { barrier, Profile, widthAt } from '../../src/world/ridge-profile';

const lap = new Profile(true);
const line = lapRules.line;

function memory() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

function setUp(storage = memory(), key = 'sport') {
  const book = new LapBook(storage);
  const laps = new HotLaps(lap, book);
  const car = (s: number, d = 0, over: Partial<LapCar> = {}): LapCar => ({ id: 'mine', key, ...lap.at(s, d), trailer: 0, ...over });
  let time = 10;
  /** One look at the car, `dt` later. */
  const go = (s: number, d = 0, dt = 0.05, over: Partial<LapCar> = {}) => {
    time += dt;
    laps.step(time, car(s, d, over));
    return laps;
  };
  /** Drives from s to s at `speed`, on a line that wanders `sway` m from side to side. */
  const drive = (from: number, to: number, speed: number, { fps = 60, d = 0, sway = 0, over = {} as Partial<LapCar> } = {}) => {
    const steps = Math.ceil((Math.abs(to - from) / speed) * fps);
    for (let i = 1; i <= steps; i++) go(from + ((to - from) * i) / steps, d + sway * Math.sin((from + ((to - from) * i) / steps) / 160), 1 / fps, over);
    return laps;
  };
  return { storage, book, laps, car, go, drive, now: () => time };
}

/** Out of the last corner, over the line and round once more. */
const whole = (t: ReturnType<typeof setUp>, speed = 50, options: Parameters<typeof t.drive>[3] = {}) => {
  t.go(line - 10, options.d ?? 0, 0.05, options.over);
  return t.drive(line - 10, line + lap.length + 10, speed, options);
};

describe('a lap', () => {
  it('starts when the line is crossed forward, and not before', () => {
    const t = setUp();
    t.go(line - 20);
    expect(t.laps.running).toBe(false);
    t.drive(line - 20, line - 1, 20);
    expect(t.laps.running).toBe(false);
    t.drive(line - 1, line + 5, 20);
    expect(t.laps.running).toBe(true);
    expect(t.laps.time(t.now())).toBeCloseTo(5 / 20, 1);
  });

  it('does not start backward, or from a standing start past the line', () => {
    const t = setUp();
    t.go(line + 10);
    t.drive(line + 10, line - 10, 10);
    expect(t.laps.running).toBe(false);

    const past = setUp();
    past.go(line + 30);
    past.drive(line + 30, line + 200, 30);
    expect(past.laps.running).toBe(false);
  });

  it('finishes at the line to a hundredth, and starts the next', () => {
    const t = setUp();
    whole(t, 50);
    expect(t.laps.last).toBeCloseTo(lap.length / 50, 1);
    expect(t.book.best('sport')).toBeCloseTo(t.laps.last, 2);
    expect(t.laps.running).toBe(true);
    expect(t.laps.time(t.now())).toBeCloseTo(10 / 50, 1);
    expect(t.laps.result).toMatchObject({ best: true });
  });

  it('is timed the same at 20 and 120 frames a second', () => {
    const times = [20, 60, 120].map((fps) => whole(setUp(), 47, { fps }).last);
    for (const time of times) expect(Math.abs(time - lap.length / 47)).toBeLessThan(0.06);
    expect(Math.max(...times) - Math.min(...times)).toBeLessThan(0.05);
  });

  it('keeps the quicker of two laps', () => {
    const t = setUp();
    whole(t, 40);
    const slow = t.book.best('sport');
    whole(t, 50);
    const quick = t.book.best('sport');
    expect(quick).toBeLessThan(slow);
    whole(t, 45);
    expect(t.book.best('sport')).toBe(quick);
    expect(t.laps.last).toBeGreaterThan(quick);
    expect(t.laps.result).toMatchObject({ best: false });
  });

  it('counts running wide as far as the barrier', () => {
    const t = setUp();
    // Hard against the left-hand barrier wherever there is one, clear of the wall itself.
    t.go(line - 10);
    for (let s = line - 10; s <= line + lap.length + 10; s += 1) {
      const wall = barrier(s % lap.length, -1);
      t.go(s, -(Math.abs(wall ?? widthAt(s % lap.length)) - 1), 0.02);
    }
    expect(t.laps.last).toBeGreaterThan(0);
  });
});

describe('the pit lane', () => {
  const lane = (s: number) => (widthAt(s) + pitEdge(s)) / 2;
  it('starts a lap that counts', () => {
    const t = setUp();
    t.go(560, lane(560));
    for (let s = 560; s < 900; s += 0.5) t.go(s, Math.min(lane(s), pitEdge(s) - 1.5), 0.02);
    expect(t.laps.running).toBe(true);
    t.drive(900, line + lap.length + 5, 50);
    expect(t.laps.last).toBeGreaterThan(0);
  });

  it('never finishes one, and starts afresh instead', () => {
    const t = setUp();
    t.go(line - 10);
    t.drive(line - 10, lap.length + 230, 50);
    for (let s = lap.length + 230; s < lap.length + line + 5; s += 0.5) t.go(s, Math.max(0, lane(s % lap.length)), 0.01);
    expect(t.laps.last).toBe(0);
    expect(t.book.best('sport')).toBe(0);
    expect(t.laps.running).toBe(true);
    expect(t.laps.time(t.now())).toBeLessThan(1);
  });
});

describe('losing a lap', () => {
  const started = () => {
    const t = setUp();
    t.go(line - 10);
    t.drive(line - 10, 1200, 40);
    expect(t.laps.running).toBe(true);
    return t;
  };

  it('by cutting past a gate', () => {
    const t = started();
    // Straight across the infield, at a believable speed, to a place further round.
    const a = lap.at(1200), b = lap.at(1700);
    const far = Math.hypot(b.x - a.x, b.z - a.z);
    for (let i = 1; i <= far; i++) t.go(1200, 0, 0.025, { x: a.x + ((b.x - a.x) * i) / far, z: a.z + ((b.z - a.z) * i) / far, y: a.y + ((b.y - a.y) * i) / far });
    expect(t.laps.running).toBe(false);
    expect(t.laps.lost).toBeTruthy();
    t.drive(1700, line + lap.length + 5, 50);
    expect(t.laps.last).toBe(0);
    expect(t.laps.running).toBe(true);
  });

  it('by turning back for more than two gates, but not for one', () => {
    const t = started();
    t.drive(1200, 1130, 15);
    expect(t.laps.running).toBe(true);
    t.drive(1130, 1200, 15);
    t.drive(1200, 900, 15);
    expect(t.laps.running).toBe(false);
    expect(t.laps.lost).toMatch(/back/i);
  });

  it('by getting out, a reset, a wreck or a different vehicle', () => {
    const out = started();
    out.laps.step(out.now() + 0.02, null);
    expect(out.laps.running).toBe(false);

    const reset = started();
    reset.go(560, 14);
    expect(reset.laps.running).toBe(false);

    const wreck = started();
    wreck.go(1201, 0, 0.02, { wrecked: true });
    expect(wreck.laps.running).toBe(false);
    expect(wreck.laps.lost).toMatch(/wreck/i);

    const swap = started();
    swap.go(1201, 0, 0.02, { id: 'other' });
    expect(swap.laps.running).toBe(false);
  });

  it('by changing the driving model on the way round', () => {
    const t = started();
    t.go(1201, 0, 0.02, { key: 'sport:realistic' });
    expect(t.laps.running).toBe(false);
    expect(t.laps.lost).toMatch(/driving model/i);
  });

  it('by leaving the circuit or taking half an hour', () => {
    const t = started();
    const p = lap.at(1200);
    t.go(1200, 0, 0.02, { x: p.x + 5, y: p.y + 30, z: p.z });
    for (let i = 0; i < 400; i++) t.go(1200, 0, 0.02, { x: p.x + 5, y: p.y + 30, z: p.z });
    expect(t.laps.running).toBe(false);

    const slow = started();
    slow.go(1200, 0, lapRules.longest);
    expect(slow.laps.running).toBe(false);
  });

  it('says nothing is lost when no lap was running', () => {
    const t = setUp();
    t.go(1200);
    t.laps.step(t.now() + 1, null);
    expect(t.laps.lost).toBe('');
  });
});

describe('bests', () => {
  it('are kept for each vehicle', () => {
    const storage = memory();
    whole(setUp(storage, 'bus'), 25);
    whole(setUp(storage, 'transporter'), 20);
    const book = new LapBook(storage);
    expect(book.best('bus')).toBeCloseTo(lap.length / 25, 0);
    expect(book.best('transporter')).toBeCloseTo(lap.length / 20, 0);
    expect(book.best('sport')).toBe(0);
    expect(book.keys().sort()).toEqual(['bus', 'transporter']);
  });

  it('keep Realistic apart for the vehicles the Default model handles', () => {
    const key = (model: ModelId, driving: 'default' | 'realistic' | 'unassisted') => {
      const spec = specs[model];
      if (spec.kind !== 'car') throw new Error(model);
      const car = new Car(spec);
      driveAs(car, driving);
      return lapKey(model, car);
    };
    expect(key('sport', 'default')).toBe('sport');
    expect(key('sport', 'realistic')).toBe('sport:realistic');
    expect(key('sport', 'unassisted')).toBe('sport:realistic');
    for (const model of ['sportBike', 'transporter', 'tank', 'formula', 'snowmobile'] as const)
      for (const driving of ['default', 'realistic', 'unassisted'] as const) expect(key(model, driving)).toBe(model);
  });

  it('are progress, so they are backed up and cleared by Start over', () => {
    expect(saveKeys.laps.kind).toBe('progress');
  });
});

describe('the gap', () => {
  it('compares each gate with the best lap', () => {
    const t = setUp();
    expect(t.laps.gap).toBeNull();
    whole(t, 50);
    // The next lap, a tenth slower.
    t.drive(line + 10, line + 1000, 45);
    const gates = Math.floor(1000 / (lap.length / lapRules.gates));
    const at = (gates * lap.length) / lapRules.gates;
    expect(t.laps.gap!).toBeGreaterThan(0);
    expect(t.laps.gap!).toBeCloseTo(at / 45 - at / 50, 0);
    // And quicker from there on.
    t.drive(line + 1000, line + 4000, 70);
    expect(t.laps.gap!).toBeLessThan(0);
  });
});

describe('the ghost', () => {
  it('drives the best lap again within 20 cm', () => {
    const t = setUp();
    whole(t, 50, { sway: 3 });
    const saved = new LapBook(t.storage);
    const replay = saved.ghost('sport')!;
    for (let time = 0.5; time < replay.time - 0.5; time += 0.37) {
      const s = line + (time / replay.time) * lap.length;
      const want = lap.at(s, 3 * Math.sin(s / 160));
      const p = replay.at(time)!;
      expect(Math.hypot(p.x - want.x, p.y - want.y, p.z - want.z)).toBeLessThan(0.2);
      expect(Math.abs(Math.atan2(Math.sin(p.yaw - want.yaw), Math.cos(p.yaw - want.yaw)))).toBeLessThan(0.03);
    }
    expect(replay.at(-1)).toBeNull();
    expect(replay.at(replay.time + 1)).toBeNull();
  });

  it('is the lap before, until the next one starts', () => {
    const t = setUp();
    whole(t, 40);
    const slow = t.laps.ghost!.time;
    t.drive(line + 10, line + lap.length - 1, 50);
    expect(t.laps.ghost!.time).toBe(slow);
    t.drive(line + lap.length - 1, line + lap.length + 5, 50);
    expect(t.laps.ghost!.time).toBeLessThan(slow);
  });

  it('keeps the trailer’s angle', () => {
    const t = setUp(memory(), 'transporter');
    whole(t, 20, { over: { trailer: 0.3 } });
    expect(new LapBook(t.storage).ghost('transporter')!.at(30)!.trailer).toBeCloseTo(0.3, 2);
  });

  it('saves small enough for every vehicle, however slow', () => {
    const t = setUp();
    whole(t, 48, { sway: 3 });
    expect(t.storage.getItem(saveKeys.laps.key)!.length).toBeLessThan(16_000);
    const crawl = setUp(memory(), 'bmx');
    whole(crawl, 7, { fps: 20 });
    expect(crawl.book.best('bmx')).toBeGreaterThan(700);
    expect(crawl.storage.getItem(saveKeys.laps.key)!.length).toBeLessThan(32_000);
  });

  it('ignores a damaged or impossible save, for that vehicle alone', () => {
    const storage = memory();
    whole(setUp(storage, 'sport'), 50);
    whole(setUp(storage, 'bus'), 25);
    const key = saveKeys.laps.key;
    const good = JSON.parse(storage.getItem(key)!);
    const broken = (change: (lap: { time: number; path: number[]; splits: number[] }) => void) => {
      const copy = structuredClone(good);
      change(copy.laps.sport);
      storage.setItem(key, JSON.stringify(copy));
      const book = new LapBook(storage);
      expect(book.best('bus')).toBeGreaterThan(0);
      return book.best('sport');
    };
    expect(broken(() => {})).toBeGreaterThan(0);
    expect(broken((l) => (l.time = 3))).toBe(0);
    expect(broken((l) => (l.path[500] = 9e6))).toBe(0);
    expect(broken((l) => l.path.pop())).toBe(0);
    expect(broken((l) => (l.splits.length = 3))).toBe(0);
    expect(broken((l) => ((l.path as unknown[])[7] = 'x'))).toBe(0);
    for (const raw of ['{oops', '[]', 'null', '{"version":2,"laps":{}}']) {
      storage.setItem(key, raw);
      expect(new LapBook(storage).keys()).toEqual([]);
    }
  });

  it('is still there this visit when the browser won’t save', () => {
    const storage = { getItem: () => null, removeItem: () => {}, setItem: () => { throw new Error('full'); } };
    const book = new LapBook(storage);
    const t = setUp();
    const laps = new HotLaps(lap, book);
    let time = 0;
    for (let s = line - 5; s < line + lap.length + 5; s += 1) laps.step((time += 0.02), t.car(s));
    expect(book.best('sport')).toBeGreaterThan(0);
  });
});
