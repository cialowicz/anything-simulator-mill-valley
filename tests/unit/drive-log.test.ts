import { describe, expect, it } from 'vitest';
import { DriveLog, driveLogFile, driveLogRules, offsetFrom, reversals, runMeasures, type DriveFrame, type DriveSample, type TrialRoute } from '../../src/gameplay/drive-log';

// The drive log for playtesting the driving controls (specs/30-touch-controls.md#drive-log).

const frame = (over: Partial<DriveFrame> = {}): DriveFrame => ({
  vehicle: 'sedan',
  touch: false,
  finger: null,
  push: null,
  keys: new Set(),
  steer: 0,
  gas: 0,
  brake: 0,
  wheel: 0,
  speed: 10,
  x: 0,
  z: 0,
  yaw: 0,
  g: 0,
  trial: null,
  ...over,
});

const sample = (over: Partial<DriveSample> = {}): DriveSample => ({
  t: 0,
  v: 'sedan',
  touch: false,
  keys: '',
  steer: 0,
  gas: 0,
  brake: 0,
  wheel: 0,
  speed: 10,
  x: 0,
  z: 0,
  yaw: 0,
  g: 0,
  ...over,
});

/** A straight road north (−z) 200 m long, 4 m to each side of its center line. */
const straight: TrialRoute = {
  id: 'straight',
  name: 'Straight',
  points: [
    { x: 0, z: 0 },
    { x: 0, z: -100 },
    { x: 0, z: -200 },
  ],
  halfWidths: [4, 4],
};

describe('recording', () => {
  it('samples 30 times a second of game time, whatever the step', () => {
    for (const step of [1 / 120, 1 / 60, 1 / 50]) {
      const log = new DriveLog();
      for (let t = 0; t < 2 - 1e-9; t += step) log.step(step, frame());
      expect(log.samples.length, `step ${step}`).toBeGreaterThanOrEqual(59);
      expect(log.samples.length, `step ${step}`).toBeLessThanOrEqual(61);
    }
  });

  it('records only while driving, and nothing in between', () => {
    const log = new DriveLog();
    for (let i = 0; i < 30; i++) log.step(1 / 30, frame());
    for (let i = 0; i < 30; i++) log.step(1 / 30, null);
    for (let i = 0; i < 30; i++) log.step(1 / 30, frame());
    expect(log.samples.length).toBe(60);
    // Game time runs on while you're out of the car.
    expect(log.samples[59].t - log.samples[0].t).toBeCloseTo(3 - 1 / 30, 3);
  });

  it('records the finger, the push and the keys by touch; neither finger nor push on the keys', () => {
    const log = new DriveLog();
    log.step(1 / 30, frame({ touch: true, finger: { x: 30.26, y: -41.04 }, push: { x: 0.4, y: 0.7 }, keys: new Set(['KeyW', 'KeyD', 'ShiftLeft', 'Space', 'KeyE']) }));
    log.step(1 / 30, frame({ keys: new Set(['KeyW', 'KeyA']) }));
    const [touch, keys] = log.samples;
    expect(touch).toMatchObject({ touch: true, fx: 30.3, fy: -41, px: 0.4, py: 0.7, keys: 'WDRH' });
    expect(keys.fx).toBeUndefined();
    expect(keys.px).toBeUndefined();
    expect(keys.keys).toBe('WA');
    // The arrow keys drive too, and go down as the letters they stand in for.
    log.step(1 / 30, frame({ keys: new Set(['ArrowUp', 'KeyW', 'ArrowRight']) }));
    expect(log.samples[2].keys).toBe('WD');
  });

  it('keeps the newest 20 minutes', () => {
    const log = new DriveLog();
    const keep = driveLogRules.rate * driveLogRules.keep;
    for (let i = 0; i < keep + 100; i++) log.step(1 / driveLogRules.rate, frame({ x: i }));
    expect(log.samples.length).toBe(keep);
    expect(log.samples.at(-1)!.x).toBe(keep + 99);
  });
});

describe('runs', () => {
  /** A trial's running record, as the activities keep it: its times grow as gates are passed. */
  const running = () => ({ id: 'straight', phase: 'countdown' as 'countdown' | 'run', clock: 0, next: 0, times: [] as number[], gates: 2 });

  it('a run starts at Go and ends at the finish, with its time, even though the trial is gone the step it finishes', () => {
    const log = new DriveLog();
    const r = running();
    for (let i = 0; i < 90; i++) log.step(1 / 30, frame({ trial: r }));
    r.phase = 'run';
    for (let i = 0; i < 60; i++) {
      r.clock += 1 / 30;
      log.step(1 / 30, frame({ trial: r }));
    }
    r.times.push(1.5);
    r.times.push(2.25);
    log.step(1 / 30, frame());
    expect(log.runs).toHaveLength(1);
    const run = log.runs[0];
    expect(run).toMatchObject({ trial: 'straight', finished: true, time: 2.25, gates: 2, vehicle: 'sedan', input: 'keys' });
    // Not the countdown: only the samples from Go.
    expect(run.to - run.from).toBe(60);
    expect(log.samples[run.from].clock).toBeGreaterThan(0);
  });

  it('a run abandoned, or raced again from the start, ends unfinished', () => {
    const log = new DriveLog();
    const r = running();
    r.phase = 'run';
    for (let i = 0; i < 30; i++) log.step(1 / 30, frame({ trial: r, touch: true }));
    r.times.push(1);
    // R: back in the countdown, the same trial.
    r.phase = 'countdown';
    log.step(1 / 30, frame({ trial: r }));
    const again = running();
    again.phase = 'run';
    for (let i = 0; i < 30; i++) log.step(1 / 30, frame({ trial: again }));
    // Getting out.
    log.step(1 / 30, null);
    expect(log.runs.map((x) => [x.finished, x.time, x.gates, x.input])).toEqual([
      [false, null, 1, 'touch'],
      [false, null, 0, 'keys'],
    ]);
  });

  it("a run is by touch, on the keys, or both, by what drove it", () => {
    const log = new DriveLog();
    const r = running();
    r.phase = 'run';
    log.step(1 / 30, frame({ trial: r, touch: true }));
    log.step(1 / 30, frame({ trial: r, touch: false }));
    log.step(1 / 30, null);
    expect(log.runs[0].input).toBe('both');
  });
});

describe('measures', () => {
  it('measures how far from the center line, and the time off the road', () => {
    // 3 s on the line, then 2 s 6 m to the right: past the 4 m half-width.
    const samples = [...Array(90)].map((_, i) => sample({ t: i / 30, z: -i })).concat([...Array(60)].map((_, i) => sample({ t: 3 + i / 30, x: 6, z: -90 - i })));
    const m = runMeasures(samples, straight);
    expect(m.offRoad).toBeCloseTo(2, 1);
    expect(m.maxOffset).toBeCloseTo(6, 3);
    expect(m.meanOffset).toBeCloseTo((6 * 60) / 150, 2);
  });

  it('the distance from a route is to its nearest piece, ends included', () => {
    expect(offsetFrom({ x: 3, z: -50 }, straight.points)).toBeCloseTo(3, 6);
    expect(offsetFrom({ x: 0, z: 5 }, straight.points)).toBeCloseTo(5, 6);
    expect(offsetFrom({ x: -2, z: -150 }, straight.points)).toBeCloseTo(2, 6);
  });

  it('times the finger at the rim, full steering with full gas, and turning at the grip limit', () => {
    const r = 56;
    const samples = [
      ...[...Array(30)].map((_, i) => sample({ t: i / 30, touch: true, fx: 0, fy: -r, px: 0, py: 1, gas: 1 })),
      ...[...Array(30)].map((_, i) => sample({ t: 1 + i / 30, touch: true, fx: 60, fy: -60, px: 1, py: 1, steer: 1, gas: 1, g: 0.95 })),
      ...[...Array(30)].map((_, i) => sample({ t: 2 + i / 30, touch: true, fx: 20, fy: -20, px: 0.2, py: 0.2, steer: 0.2, gas: 0.2, g: 0.5 })),
    ];
    const m = runMeasures(samples, null, r);
    expect(m.atRim).toBeCloseTo(2, 1);
    expect(m.fullBoth).toBeCloseTo(1, 1);
    expect(m.gripLimited).toBeCloseTo(1, 1);
    expect(m.offRoad).toBeNull();
  });

  it('on the keys there is no finger to time', () => {
    expect(runMeasures([sample(), sample({ t: 1 / 30 })], null).atRim).toBeNull();
  });

  it('counts steering reversals of at least the gap, not the wobbles under it', () => {
    expect(reversals([0, 0.1, 0, 0.1, 0], 0.02)).toBe(3);
    expect(reversals([0, 0.01, 0, 0.01, 0, 0.015], 0.02)).toBe(0);
    expect(reversals([0, 0.5, 1, 1, 0.9, 0.95, -1], 0.02)).toBe(3);
    // Steady turning in one way is none.
    expect(reversals([0, 0.1, 0.2, 0.3, 0.3], 0.02)).toBe(0);
  });

  it('reversals are a rate per minute of the run', () => {
    // Weaving ±0.1 once a second for 10 s: two reversals a second, but for the first turn in.
    const samples = [...Array(300)].map((_, i) => sample({ t: i / 30, wheel: 0.1 * Math.sin((2 * Math.PI * i) / 30) }));
    const rate = runMeasures(samples, null).reversals;
    expect(rate).toBeGreaterThan(110);
    expect(rate).toBeLessThan(125);
  });
});

describe('the file', () => {
  it('holds the device, the stick, every sample, and each run with its route and measures', () => {
    const log = new DriveLog();
    const r = { id: 'straight', phase: 'run' as const, clock: 0, next: 0, times: [] as number[], gates: 2 };
    for (let i = 0; i < 30; i++) log.step(1 / 30, frame({ trial: r, z: -i, touch: true, finger: { x: 0, y: -20 }, push: { x: 0, y: 0.3 } }));
    log.step(1 / 30, null);
    const file = driveLogFile(log, (id) => (id === 'straight' ? straight : undefined), { width: 1180, height: 820, dpr: 2 }, { reach: 56, band: 0.15 });
    const parsed = JSON.parse(JSON.stringify(file));
    expect(parsed.device).toEqual({ width: 1180, height: 820, dpr: 2 });
    expect(parsed.stick).toEqual({ reach: 56, band: 0.15 });
    expect(parsed.samples).toHaveLength(30);
    expect(parsed.runs).toHaveLength(1);
    expect(parsed.runs[0].route.points).toHaveLength(3);
    expect(parsed.runs[0].measures.offRoad).toBe(0);
    expect(parsed.runs[0].measures.atRim).toBe(0);
  });
});
