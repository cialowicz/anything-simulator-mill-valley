// Spec 81, wave 2. Score continuous movement in both directions with real player travel.
import { describe, expect, it } from 'vitest';
import { specs } from '../../src/gameplay/vehicles';
import { rig, step } from '../../src/lab/maneuvers';
import { defaultAids, minimumBrake } from '../../src/physics/car';
import { gravity } from '../../src/physics/rigid-body';
import { flatWorld, type Surface } from '../../src/physics/world';

const hz = 120, deg = 180 / Math.PI, mph = 0.44704;
const pulseTicks = [15, 18, 21]; // 125, 150, 175 ms
const coupeCounter = 0; // Release steering with Space for all timings and both directions.
type Model = 'sport' | 'coupe' | 'nightcar' | 'hatchback' | 'rs6';

function replay(model: Model, side: number, speed: number, surface: Surface = 'pavement') {
  const r = rig(specs[model], defaultAids(), flatWorld({ surface }), 0, 0, 0, speed, 1 / hz);
  const { car } = r;
  const front = car.wheels.filter(w => w.front), rear = car.wheels.filter(w => !w.front);
  let heading = 0, turn = 0;
  // Separate the direction the car travels from its rotation. Unwrap across ±π.
  return (ticks: number, steer: number, throttle: number, handbrake = false, brake = minimumBrake) => {
    car.controls = { player: true, playerKeys: true, throttle, brake, steer: steer * side, handbrake };
    return Array.from({ length: ticks }, () => {
      const p = step(r);
      const delta = p.heading - heading;
      turn -= side * deg * Math.atan2(Math.sin(delta), Math.cos(delta));
      heading = p.heading;
      return {
        beta: side * p.beta * deg, yaw: -side * p.yaw * deg, turn, speed: p.speed,
        esc: (front[0].rotation!.esc + front[1].rotation!.esc) / (car.spec.wheelRadius * car.spec.mass * gravity),
        frontDrive: front[0].patch!.longitudinal + front[1].patch!.longitudinal,
        powered: throttle > 0 && !handbrake && rear.every(w => w.contact && w.load > 0)
          && rear.some(w => (w.rotation?.ratio ?? 0) > 0.05)
          && rear[0].patch!.longitudinal + rear[1].patch!.longitudinal > 0.05 * car.spec.mass * gravity,
      };
    });
  };
}

type Rows = ReturnType<ReturnType<typeof replay>>;

// A front-drive handbrake slide may turn while the rear wheels remain locked.
// Rear-drive slides need at least 90 coincident powered samples in this same second.
function slides(rows: Rows, upper: number, powered: boolean) {
  for (let i = 0; i + hz <= rows.length; i++) {
    const second = rows.slice(i, i + hz);
    if (second.at(-1)!.turn - second[0].turn < 5) continue;
    if (!second.every(p => p.beta >= 8 && p.beta <= upper && p.speed > 8 && p.yaw > 5)) continue;
    if (!powered || second.filter(p => p.powered).length >= 90) return true;
  }
  return false;
}

const peak = (rows: Rows) => Math.max(...rows.map(p => Math.abs(p.beta)));

function sustained(rows: Rows, sign = 1, seconds = 0.5) {
  let ticks = 0;
  for (const p of rows) {
    ticks = p.powered && sign * p.beta >= 4 && sign * p.yaw > 5 ? ticks + 1 : 0;
    if (ticks >= hz * seconds) return true;
  }
  return false;
}

function settled(rows: Rows) {
  expect(Math.abs(rows.at(-1)!.beta)).toBeLessThan(3);
  expect(Math.abs(rows.at(-1)!.yaw)).toBeLessThan(5);
}

it('drops the shorter ratio on the very first wet or loose contact after a dry turn', () => {
  const pull = (world: ReturnType<typeof flatWorld>, traction = true) => {
    const r = rig(specs.sport, defaultAids(), flatWorld(), 0, 0, 0, 55 * mph, 1 / hz);
    const { car } = r;
    car.controls = { player: true, playerKeys: true, throttle: 0, brake: minimumBrake, steer: 1, handbrake: false };
    for (let i = 0; i < hz / 4; i++) step(r);
    r.world = world;
    car.aids.traction = traction;
    car.controls.throttle = 1;
    step(r);
    const torque = car.wheels.reduce((sum, w) => sum + w.rotation!.requestedDrive, 0);
    return torque / (car.spec.wheelRadius * car.spec.mass * gravity);
  };
  const normal = specs.sport.physical!.rotation!.upshift!.pull;
  expect(pull(flatWorld())).toBeGreaterThan(normal + 0.05);
  expect(pull(flatWorld({ wetness: 0.5 }))).toBeCloseTo(normal);
  expect(pull(flatWorld({ surface: 'grass' }))).toBeCloseTo(normal);
  expect(pull(flatWorld(), false)).toBeCloseTo(normal);
});

describe.each([-1, 1])('sports car throttle steering, direction %i', side => {
  it('keeps turning on power after braking from 130 to 80 mph', () => {
    const hold = replay('sport', side, 130 * mph);
    hold(150, 0, 0, false, 1);
    const entry = hold(90, 1, 0, false, 1).at(-1)!;
    const turn = hold(2 * hz, 1, 1);
    const exit = turn.at(-1)!;
    expect(exit.turn - entry.turn).toBeGreaterThan(38);
    expect(exit.speed).toBeGreaterThan(entry.speed);
    expect(peak(turn)).toBeLessThan(9);
    const straight = hold(144, 0, 1);
    expect(straight.at(-1)!.speed).toBeGreaterThan(exit.speed + 5 * mph);
    settled(straight);
  });

  it.each([35, 50])('lets go promptly after a short lane correction at %i mph', speed => {
    const hold = replay('sport', side, speed * mph);
    hold(18, 1, 1);
    const straight = hold(144, 0, 1);
    expect(straight.at(-1)!.turn).toBeLessThan(9);
    settled(straight);
  });

  it.each([70, 80])('turns in under braking from %i mph and rotates when W arrives late', speed => {
    const hold = replay('sport', side, speed * mph);
    const approach = hold(60, 0, 0, false, 1);
    const entry = hold(30, 1, 0, false, 1);
    expect(entry.at(-1)!.speed).toBeLessThan(approach.at(-1)!.speed);
    expect(entry.at(-1)!.turn).toBeGreaterThan(2.7);
    hold(60, 1, 0);
    const exit = hold(hz, 1, 1);
    expect(peak(exit)).toBeGreaterThan(5);
    expect(peak(exit)).toBeLessThan(9);
    expect(sustained(exit, 1, 0.35)).toBe(true);
    settled(hold(144, 0, 1));
  });

  it.each([45, 50, 55])('carries a slide between quarter-second steering corrections from %i mph', speed => {
    const hold = replay('sport', side, speed * mph);
    hold(30, 1, 0);
    const exit = [...hold(30, 1, 1), ...hold(30, 0, 1), ...hold(30, 1, 1)];
    expect(sustained(exit, 1, 0.35)).toBe(true);
    expect(peak(exit)).toBeLessThan(9);
    settled(hold(144, 0, 1));
  });

  it.each([30, 35, 40])('straightens on W alone after a sustained turn from %i mph', speed => {
    const hold = replay('sport', side, speed * mph);
    hold(48, 1, 0);
    const turn = hold(2 * hz, 1, 1);
    expect(sustained(turn)).toBe(true);
    const exit = hold(144, 0, 1);
    expect(exit.at(-1)!.speed).toBeGreaterThan(turn.at(-1)!.speed);
    // Centering the steering should not stamp on the outside brake in a single tick.
    const pressure = [turn.at(-1)!, ...exit].map(p => p.esc);
    expect(Math.max(...pressure.slice(1).map((n, i) => n - pressure[i]))).toBeLessThan(0.04);
    settled(exit);
  });

  it('lets the driver adjust slip and corner radius by tapping W without changing steering', () => {
    const arc = (ticks: number) => {
      const hold = replay('sport', side, 40 * mph);
      hold(60, 1, 0);
      const rows = Array.from({ length: 6 }, () => [...hold(ticks, 1, 1), ...hold(24 - ticks, 1, 0)]).flat();
      return { mean: rows.reduce((sum, p) => sum + p.beta, 0) / rows.length, turn: rows.at(-1)!.turn };
    };
    const coast = arc(0), taps = arc(12), power = arc(24);
    expect(taps.mean).toBeGreaterThan(coast.mean + 0.5);
    expect(power.mean).toBeGreaterThan(taps.mean + 1);
    expect(coast.turn).toBeGreaterThan(taps.turn);
    expect(taps.turn).toBeGreaterThan(power.turn);
  });

  it.each([30, 40])('keeps a steady arc on sustained power from %i mph', speed => {
    const hold = replay('sport', side, speed * mph);
    hold(60, 1, 0);
    const arc = hold(3 * hz, 1, 1).slice(hz);
    const low = Math.min(...arc.map(p => p.beta));
    expect(low).toBeGreaterThan(4);
    expect(peak(arc)).toBeLessThan(8);
    expect(peak(arc) - low).toBeLessThan(2.5);
    expect(sustained(arc)).toBe(true);
    settled(hold(144, 0, 0));
  });

  it('adds rotation twice on W and gathers the tail on lift with the same steering key held', () => {
    const bend = (throttle: number) => {
      const hold = replay('sport', side, 40 * mph);
      hold(60, 1, 0);
      const first = hold(hz, 1, throttle), lift = hold(48, 1, 0), second = hold(hz, 1, throttle);
      return { first, lift, second, exit: hold(144, 0, 0) };
    };
    const power = bend(1), coast = bend(0);
    for (const phase of ['first', 'second'] as const) {
      expect(peak(power[phase])).toBeGreaterThanOrEqual(5);
      expect(peak(power[phase])).toBeLessThan(8);
      expect(peak(power[phase]) - peak(coast[phase])).toBeGreaterThan(1.5);
      expect(sustained(power[phase])).toBe(true);
    }
    expect(power.first.at(-1)!.beta - power.lift.at(-1)!.beta).toBeGreaterThan(1);
    settled(power.exit);
  });

  it.each([0, 1])('links two powered bends with throttle %i through the reversal', throttle => {
    const link = (model: Model) => {
      const hold = replay(model, side, 40 * mph);
      const first = [...hold(48, 1, 0), ...hold(hz, 1, 1)];
      const second = [...hold(36, -1, throttle), ...hold(132, -1, 1)];
      return { first, second, exit: hold(144, 0, 0) };
    };
    const { first, second, exit } = link('sport'), reference = link('coupe');
    expect(sustained(first)).toBe(true);
    expect(sustained(second, -1)).toBe(true);
    const outward = (rows: Rows, sign: number) => Math.max(...rows.map(p => sign * p.beta));
    expect(outward(first, 1)).toBeLessThan(outward(reference.first, 1));
    expect(outward(second, -1)).toBeLessThan(outward(reference.second, -1));
    expect(first.at(-1)!.turn).toBeGreaterThan(25);
    expect(first.at(-1)!.turn - second.at(-1)!.turn).toBeGreaterThan(25);
    expect(second[29].yaw).toBeLessThan(0);
    expect(second[59].beta).toBeLessThan(0);
    expect(peak([...first, ...second, ...exit])).toBeLessThan(10);
    settled(exit);
  });
});

it.each([
  ['coupe', { rearDiff: 'sport', slide: 'power' }],
  ['nightcar', { rearDiff: 'sport', slide: 'power' }],
  ['hatchback', { frontDiff: 'open', slide: 'loose' }],
  ['rs6', { frontDiff: 'open', rearDiff: 'mild', slide: 'loose' }],
] as const)('%s uses the specified differentials and slide profile', (model, expected) => {
  expect(specs[model].physical?.rotation).toMatchObject(expected);
});

describe.each([-1, 1])('road slides, direction %i', side => {
  it.each(['coupe', 'nightcar'] as const)('%s sustains a powered slide from 40 mph without Space', model => {
    const hold = replay(model, side, 40 * mph);
    const power = hold(3 * hz, 1, 1);
    const coast = hold(144, 0, 0);
    expect(slides(power, 25, true)).toBe(true);
    expect(Math.abs(coast.at(-1)!.beta)).toBeLessThan(3);
  });

  it('the coupe holds a powered slide after Space and recovers at neighboring pulse lengths', () => {
    const run = (ticks: number) => {
      const hold = replay('coupe', side, 14);
      const entry = hold(60, 1, 0), lock = hold(ticks, 1, 0, true);
      const power = [...hold(coupeCounter, -1, 1), ...hold(240 - coupeCounter, 0, 1)];
      const coast = hold(hz, 0, 0);
      const rows = [...entry, ...lock, ...power, ...coast];
      return {
        ticks, slide: slides(power, 20, true), peak: peak(rows), recovery: Math.abs(coast.at(-1)!.beta),
        minimum: Math.min(...rows.map(p => p.speed)), exit: power.at(-1)!.speed,
      };
    };
    const trials = pulseTicks.map(run);
    for (const trial of [...trials, run(16), run(20)]) {
      expect(trial.peak, JSON.stringify(trial)).toBeLessThan(30);
      expect(trial.recovery, JSON.stringify(trial)).toBeLessThan(3);
    }
    for (const trial of trials) {
      expect(trial.minimum).toBeGreaterThanOrEqual(0);
      expect(trial.exit).toBeGreaterThanOrEqual(8);
    }
    expect(trials.filter(p => p.slide).length, JSON.stringify(trials)).toBeGreaterThanOrEqual(2);
  });

  it.each(['hatchback', 'rs6'] as const)('%s pulls through repeated handbrake turns on dirt', model => {
    const trials = pulseTicks.map(ticks => {
      const hold = replay(model, side, 14, 'dirt');
      const turn = hold(36, 1, 1);
      const between = [];
      for (let i = 0; i < 4; i++) {
        turn.push(...hold(ticks, 1, 1, true));
        const released = [...hold(12, -1, 1), ...hold(12, 0, 1), ...hold(24, 1, 1)];
        if (i < 3) between.push(released.reduce((sum, p) => sum + p.frontDrive, 0) / released.length);
        turn.push(...released);
      }
      const coast = hold(hz, 0, 0);
      return {
        ticks, slide: slides(turn.slice(66), 25, false), peak: peak([...turn, ...coast]),
        recovery: Math.abs(coast.at(-1)!.beta), leastFrontDrive: Math.min(...between),
      };
    });
    for (const trial of trials) {
      expect(trial.peak, JSON.stringify(trial)).toBeLessThan(30);
      expect(trial.recovery, JSON.stringify(trial)).toBeLessThan(3);
      expect(trial.leastFrontDrive, JSON.stringify(trial)).toBeGreaterThan(0);
    }
    expect(trials.filter(p => p.slide).length, JSON.stringify(trials)).toBeGreaterThanOrEqual(2);
  });
});

function awd(model: 'rs6' | 'rstron' | 'webcar', handbrake: boolean) {
  const r = rig(specs[model], defaultAids(false), flatWorld({ surface: 'ice' }), 0, 0, 0, 4, 1 / hz);
  r.car.controls = { throttle: 1, steer: 0, handbrake, brake: minimumBrake, player: true, playerKeys: true };
  return r;
}

it.each(['rs6', 'rstron', 'webcar'] as const)('%s spins all four wheels past peak on ice within half a second', model => {
  const r = awd(model, false);
  let spins = false;
  for (let i = 0; i < hz / 2; i++) {
    step(r);
    spins ||= r.car.wheels.every(w => w.rotation && (w.rotation.ratio ?? 0) > w.rotation.peak);
  }
  expect(spins).toBe(true);
});

it.each(['rs6', 'rstron', 'webcar'] as const)('%s does not redirect locked rear drive to the front', model => {
  const free = awd(model, false), locked = awd(model, true);
  step(free);
  step(locked);
  const front = (r: typeof free) => r.car.wheels.filter(w => w.front).reduce((sum, w) => sum + (w.rotation?.drive ?? 0), 0);
  expect(front(free)).toBeGreaterThan(0);
  expect(front(locked)).toBeCloseTo(front(free), 6);
  for (const w of locked.car.wheels.filter(w => !w.front)) {
    expect(w.rotation?.drive).toBe(0);
    expect(w.rate).toBe(0);
  }
});

it.each(['coupe', 'nightcar'] as const)('%s hooks up after releasing steering on W alone', model => {
  for (const side of [-1, 1]) for (const speed of [45, 55, 70, 85, 95]) {
    const hold = replay(model, side, speed * mph);
    hold(30, 1, 0);
    const arc = hold(180, 1, 1);
    if (speed === 45) expect(sustained(arc)).toBe(true);
    const straight = hold(144, 0, 1);
    expect(straight.at(-1)!.speed).toBeGreaterThan(arc.at(-1)!.speed);
    expect(straight.at(-1)!.turn - arc.at(-1)!.turn).toBeLessThan(16);
    settled(straight);
  }
});
