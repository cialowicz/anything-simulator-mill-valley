import { vehicleModel } from '../../src/world/models/vehicles';
import { labVehicles } from '../../src/lab/vehicles';
import { mph } from '../../src/gameplay/units';
import { specs } from '../../src/gameplay/vehicles';
import { describe, expect, it } from 'vitest';
import { Car, aeroLoad, tireHeat } from '../../src/physics/car';
import { flatWorld } from '../../src/physics/world';
import { formulaSpec, FormulaRace, gridOffer, numbers, paints, storedPaint } from '../../src/gameplay/formula';
import { formulaChassis, formulaModel, formulaPanels } from '../../src/world/models/formula';
import { Profile } from '../../src/world/ridge-profile';
import { parseTownEvent } from '../../src/net/town-net';
import { engineOf, Gearbox } from '../../src/audio/mix';

const lap = new Profile(true);
it('keeps the six liveries interchangeable and reserves original numbers first', () => {
  expect(paints.map((p) => p.number)).toEqual([12, 2, 20, 28, 5, 11]);
  expect(numbers([0, 0, 0, 1, 2])).toEqual([12, 1, 3, 2, 20]);
  expect(storedPaint('4')).toBe(4);
  expect(storedPaint('6')).toBe(0);
  for (const [i, p] of paints.entries()) {
    const m = formulaModel(i, p.number);
    expect(m.body.bounds().max[2] - m.body.bounds().min[2]).toBeCloseTo(formulaSpec.length, 0);
    expect(m.body.positions.every(Number.isFinite)).toBe(true);
    expect(m.wheels).toHaveLength(4);
    expect(m.wheels[2].width).toBeGreaterThan(m.wheels[0].width);
  }
});

it('uses the same single-seater and staggered slicks on the grid, in town and on the bench', () => {
  expect(specs.formula).toBe(formulaSpec);
  expect(labVehicles().filter(([id]) => id === 'formula')).toEqual([['formula', formulaSpec]]);
  const model = vehicleModel(specs.formula);
  const race = formulaModel(0);
  expect(model.body.positions).toEqual(race.body.positions);
  expect(model.body.colors).toEqual(race.body.colors);
  expect(model.wheel.positions).toEqual(race.wheel.positions);
  expect(model.panes).toBeUndefined();
  expect(model.lamps).toBeUndefined();
  expect(model.wheels.map((w) => w.position)).toEqual(race.wheels.map((w) => [w.x, w.y, w.z]));
  expect(model.wheels.map((w) => w.steer)).toEqual([true, true, false, false]);
  expect(model.wheels.map((w) => w.widthScale)).toEqual(race.wheels.map((w) => w.width));
});

it('caps downforce and heats only under load', () => {
  for (const [v, load] of [
    [0, 0],
    [100, 0.2],
    [200, 0.8],
    [300, 1.6],
  ])
    expect(aeroLoad(v / 3.6)).toBeCloseTo(load);
  expect(tireHeat(0, 1, 45)).toBe(1);
  expect(tireHeat(1, 0, 90)).toBe(0);
});
it.each([30, 60])('meets warm acceleration and top speed at %i fps', (fps) => {
  const c = new Car(formulaSpec),
    world = flatWorld();
  c.place(world, 0, 0, 0);
  c.body.wake();
  c.heat = 1;
  c.controls.throttle = 1;
  let launch = 0;
  for (let i = 1; i <= fps * 40; i++) {
    for (let j = 0; j < 120 / fps; j++) c.step(1 / 120, world);
    if (!launch && c.speed * 3.6 >= 100) launch = i / fps;
  }
  expect(launch).toBeGreaterThanOrEqual(2.5);
  expect(launch).toBeLessThanOrEqual(3.5);
  if (process.env.FORMULA_TRACE) console.log({ fps, launch, mph: mph(c.speed) });
  expect(Math.abs(mph(c.speed) - 215)).toBeLessThanOrEqual(2);
});
function turn(speed: number, steer: number, braking = false) {
  const c = new Car(formulaSpec),
    world = flatWorld();
  c.place(world, 0, 0, 0);
  c.body.wake();
  c.body.velocity.z = -speed;
  c.controls.steer = steer;
  let g = 0;
  for (let i = 0; i < 120; i++) {
    c.heat = 1;
    c.controls.brake = braking && i < 60 ? 1 : 0;
    const { x, z } = c.body.velocity;
    c.step(1 / 120, world);
    // Resolve the actual change in velocity perpendicular to the path.
    const lateral = (((x * c.body.velocity.z - z * c.body.velocity.x) / Math.hypot(x, z)) * 120) / 9.81;
    if (i >= 60) g += Math.abs(lateral) / 60;
    if (speed === 31.29 && [11, 29, 59, 119].includes(i)) {
      const { position, velocity } = c.body;
      const front = c.wheels.filter((w) => w.front).map((w) => (w.patch!.slip * 180) / Math.PI);
      expect([lateral, velocity.length(), position.x, position.z, ...front].every(Number.isFinite)).toBe(true);
      if (process.env.FORMULA_TRACE)
        console.log([steer, braking, (i + 1) / 120, lateral, velocity.length(), position.x, position.z, ...front].join(','));
    }
  }
  return { g, yaw: -steer * c.body.yaw };
}
it.each([-1, 1])('steers through braking in both directions (%i)', (side) => {
  expect(turn(200 / 3.6, side).g).toBeGreaterThan(turn(100 / 3.6, side).g * 1.25);
  const coast = turn(31.29, side);
  expect(coast.yaw).toBeGreaterThan(0.2);
  // Braking consumes some lateral grip but must preserve the requested turn.
  expect(turn(31.29, side, true).yaw).toBeGreaterThan(0.9 * coast.yaw);
});

it('ignores pit, reversed, skipped and implausible crossings, resets at the last gate', () => {
  const race = new FormulaRace(lap, 'Practice');
  race.join('me', 0);
  race.start('me', 0, false);
  const d = race.state.drivers[0];
  const go = (s: number, t: number, offset = 0) => race.move(d, lap.at(s, offset), t);
  go(640, 10, 14);
  go(650, 11, 14);
  go(650, 14);
  go(635, 15);
  expect(d.lap).toBe(0);
  go(645, 16);
  expect(d.lap).toBe(1);
  go(1000, 16.1);
  expect(d.gate).toBe(0);
  expect(d.missed).toBe(true);
  expect(d.x).toBeCloseTo(lap.at(1000).x);
  race.recover(d, 16.3);
  go(830, 19);
  expect(d.gate).toBe(2);
  race.recover(d, 20);
  expect(d.clean).toBe(false);
  expect(d.gate).toBe(2);
});
it('locks a human grid, fills empty places, retires a lost driver after grace', () => {
  const r = new FormulaRace(lap, 'Club');
  r.join('a', 0);
  r.join('b', 0);
  expect(r.start('b', 1, true)).toBe(false);
  expect(r.start('a', 1, true)).toBe(true);
  r.join('late', 3);
  expect(r.state.drivers).toHaveLength(8);
  expect(r.state.drivers[1].number).toBe(1);
  r.step(14, new Set(['a']));
  expect(r.state.drivers[1].out).toBe(false);
  r.step(30, new Set(['a']));
  expect(r.state.drivers[1].out).toBe(true);
});
it('transfers an unattended lobby to its remaining organizer after the grace period', () => {
  const r = new FormulaRace(lap, 'Club');
  for (const id of ['a', 'b', 'c']) r.join(id, 0);
  r.step(1, new Set(['c']));
  r.step(17, new Set(['c']));
  expect(r.state.drivers.map((d) => d.id)).toEqual(['c']);
  expect(r.state.host).toBe('c');
});
it('admits twelve humans, with no AI and no duplicate numbers', () => {
  const r = new FormulaRace(lap, 'Club');
  for (let i = 0; i < 14; i++) r.join(String(i), i % 6);
  r.start('0', 0, true);
  expect(r.state.drivers).toHaveLength(12);
  expect(new Set(r.state.drivers.map((d) => d.number)).size).toBe(12);
  expect(r.state.drivers.some((d) => d.ai)).toBe(false);
});
it('completes every AI lap through the timing gates at distinct pace levels', () => {
  const times = (['Rookie', 'Club', 'Pro'] as const).map((pace) => {
    const r = new FormulaRace(lap, pace);
    r.join('me', 0);
    r.start('me', 0, true);
    const field = r.state.drivers.slice(1);
    for (let i = 1; i < 6000 && field.some((d) => !d.finish); i++) r.step(i / 10);
    expect(field.every((d) => d.finish && d.best && d.lap === 3)).toBe(true);
    return Math.min(...field.map((d) => d.finish!));
  });
  expect(times[0]).toBeGreaterThan(times[1]);
  expect(times[1]).toBeGreaterThan(times[2]);
});

it('admits only known commands and liveries, never client positions or results', () => {
  expect(parseTownEvent({ k: 'formula', do: 'join', paint: 6 })).toBeNull();
  expect(parseTownEvent({ k: 'formula', do: 'finish', place: 1 })).toBeNull();
  expect(parseTownEvent({ k: 'formula', do: 'start', fill: 1 })).toBeNull();
  expect(parseTownEvent({ k: 'formula', do: 'join', paint: 2, place: 1 })).toEqual({ k: 'formula', do: 'join', paint: 2 });
});
it('uses a high-revving V12 with a stepped transmission', () => {
  const engine = engineOf(formulaSpec);
  expect(engine.cylinders).toBe(12);
  expect(engine.redline).toBeGreaterThan(14000);
  expect(new Gearbox(formulaSpec.topSpeed, engine).gear).toBe(1);
});

it('finishes once after three complete circuits, with an invalid lap excluded from the best time', () => {
  const r = new FormulaRace(lap, 'Club');
  r.join('one', 0);
  r.start('one', 0, true);
  const d = r.state.drivers[0];
  for (let s = 635; s < 644 + 3 * lap.length + 90; s += 5) {
    const t = 5 + (s - 634) / 45;
    r.move(d, lap.at(s, s >= 950 && s <= 960 ? 10 : 0), t);
    if (s === 6000) expect(d.best).toBe(0);
  }
  expect(d.finish).toBeCloseTo((3 * lap.length + 9) / 45, 1);
  expect(d.best).toBeCloseTo(lap.length / 45, 1);
  expect(d.lap).toBe(3);
});
it('threads past a stationary car and finishes a full lap with warmed tires', () => {
  const r = new FormulaRace(lap, 'Pro');
  r.join('me', 0);
  r.start('me', 0, true);
  const d = r.state.drivers[1];
  for (let i = 1; i <= 1800 && d.lap < 2; i++) r.step(i / 10);
  expect(d.lap).toBe(2);
  expect(d.heat).toBe(1);
});

it('uses the available power under load, coasts to cool, and takes no heat from airborne wheelspin', () => {
  const c = new Car(formulaSpec),
    world = flatWorld();
  c.place(world, 0, 0, 0);
  c.body.wake();
  c.controls.throttle = 1;
  for (let i = 0; i < 120 * 10; i++) c.step(1 / 120, world);
  expect(c.heat).toBeGreaterThan(0.15);
  const hot = c.heat;
  c.body.position.y += 120;
  for (let i = 0; i < 120; i++) c.step(1 / 120, world);
  expect(c.heat).toBeCloseTo(hot - 1 / 90, 4);
});

function solo(ai = false) {
  const race = new FormulaRace(lap, 'Club');
  race.join('one', 0, ai);
  race.start('one', 0, false);
  const d = race.state.drivers[0];
  return { race, d, go: (s: number, t: number, offset = 0) => race.move(d, lap.at(s, offset), t) };
}

it('counts the full clean corridor and allows a spin back through the last gate', () => {
  const { d, go } = solo();
  go(670, 6, 9.6);
  go(740, 7, 9.6);
  expect(d.clean).toBe(true);
  expect(d.gate).toBe(1);
  go(620, 9);
  expect(d.missed).toBe(false);
  go(740, 11);
  expect(d.missed).toBe(false);
  expect(d.gate).toBe(1);
});

it('does not mistake rolling backwards across start for almost a lap', () => {
  const { d, go } = solo();
  go(660, 6);
  go(620, 7);
  expect(d.missed).toBe(false);
  expect(d.progress).toBe(0);
});

it('warns on a pit-lane finish even across the station wrap', () => {
  const { d, go } = solo();
  for (let s = 640; s < 680 + lap.length; s += 10)
    go(s, 5 + (s - 634) / 40, s > lap.length + 595 ? 14 : 0);
  expect(d.gate).toBe(63);
  expect(d.lap).toBe(1);
  expect(d.missed).toBe(true);
});

it('re-anchors after a LAN stall without granting progress or wedging future samples', () => {
  const { go, d } = solo();
  go(660, 6);
  const before = d.progress;
  go(910, 9);
  expect(d.missed).toBe(true);
  expect(d.progress).toBe(before);
  go(930, 9.3);
  expect(d.gate).toBe(0);
  expect(d.x).toBeCloseTo(lap.at(930).x);
  expect(d.clean).toBe(false);
});

it.each([120, 10])('launches straight from both grid columns without snapping at %i Hz', (hz) => {
  const race = new FormulaRace(lap, 'Club');
  race.join('lead', 0, true);
  race.start('lead', 0, true);
  const drivers = race.state.drivers;
  const grid = drivers.map((d) => ({ ...d }));
  race.step(5);
  expect(drivers).toEqual(grid);
  let maxTurn = 0;
  const yaw = drivers.map((d) => d.yaw);
  for (let i = 1; i <= 6 * hz; i++) {
    race.step(5 + i / hz);
    for (const d of drivers) {
      const angle = d.yaw - yaw[d.slot];
      maxTurn = Math.max(maxTurn, Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle))) * hz);
      yaw[d.slot] = d.yaw;
      if (i === hz) {
        const a = grid[d.slot];
        expect(lap.project(d.x, d.z)!.d).toBeCloseTo(lap.project(a.x, a.z)!.d, 2);
        expect(d.progress).toBeGreaterThan(a.progress);
      }
    }
  }
  expect(maxTurn).toBeLessThan(0.8);
  expect(drivers.every((d) => d.lap === 1 && !d.reset)).toBe(true);
});

it('gives a cold full-throttle player a competitive launch at every pace', () => {
  const car = new Car(formulaSpec);
  const world = flatWorld();
  car.place(world, 0, 0, 0);
  car.body.wake();
  car.controls.throttle = 1;
  const fields = (['Rookie', 'Club', 'Pro'] as const).map((pace) => {
    const race = new FormulaRace(lap, pace);
    race.join('lead', 0, true);
    race.start('lead', 0, true);
    return race;
  });
  for (let i = 1; i <= 120 * 5; i++) {
    car.step(1 / 120, world);
    for (const race of fields) race.step(5 + i / 120);
  }
  const player = -car.body.position.z;
  const [rookie, club, pro] = fields.map((race) =>
    Math.max(...race.state.drivers.map((d) => d.progress + 9 * (1 + d.slot))),
  );
  expect(pro).toBeLessThanOrEqual(player + 1);
  expect(pro).toBeGreaterThan(0.88 * player);
  expect(club).toBeLessThan(pro);
  expect(club).toBeGreaterThan(0.75 * player);
  expect(rookie).toBeLessThan(club);
});

it('pulls out to pass a slower car on the straight', () => {
  const race = new FormulaRace(lap, 'Club');
  race.join('slow', 0);
  race.join('rival', 1, true);
  race.start('slow', 0, false);
  const [slow, rival] = race.state.drivers;
  for (let i = 1; i <= 150; i++) {
    const time = 5 + i / 10;
    race.move(slow, lap.at(634 + 2 * i, -1.5), time);
    race.step(time);
    if (rival.progress >= slow.progress) {
      expect(Math.abs(lap.project(rival.x, rival.z)!.d + 1.5)).toBeGreaterThan(formulaSpec.width);
      return;
    }
  }
  throw new Error('Rival never caught the slower car');
});

it('follows the straight racing line after merging when there is nobody to pass', () => {
  const { race, d } = solo(true);
  for (let i = 100; i <= 110; i++) {
    race.step(i / 10);
    expect(lap.project(d.x, d.z)!.d).toBeCloseTo(-1.5, 0);
  }
});

it('reserves trail braking for players in road cars and uses the current surface for peak slip', () => {
  class Probe extends Car {
    brake() {
      return this.wheelInput(this.wheels[0]).brake;
    }
  }
  for (const spec of [formulaSpec, specs.sport, specs.police]) {
    const car = new Probe(spec);
    const world = flatWorld();
    car.place(world, 0, 0, 0);
    car.body.wake();
    car.body.velocity.z = -20;
    car.controls.steer = 1;
    for (let i = 0; i < 45; i++) car.step(1 / 120, world);
    car.controls.brake = 1;
    const manual = car.brake();
    car.controls.directBrake = true;
    const direct = car.brake();
    car.steerInput = 0;
    expect(direct).toBeCloseTo(car.brake());
    if (spec.formula) expect(manual).toBeCloseTo(direct);
    else expect(manual).toBeLessThan(direct);
    const rear = car.wheels.find((w) => !w.front)!;
    const pavement = rear.peakSlip;
    rear.surface = 'dirt';
    expect(rear.peakSlip).toBeCloseTo(8 * Math.PI / 180);
    if (spec.style === 'sport') expect(rear.peakSlip).toBeGreaterThan(pavement);
  }
});

it('assembles every garage preview from the shared chassis and its painted panels', () => {
  const base = formulaChassis();
  for (const [i, p] of paints.entries()) {
    const panels = formulaPanels(i, p.number);
    expect(base.vertexCount).toBeGreaterThan(0);
    expect(panels.vertexCount).toBeGreaterThan(0);
    expect(formulaModel(i).body.vertexCount).toBe(base.vertexCount + panels.vertexCount);
  }
});

it('clears a missed gate prompt when sliding back behind the last credited gate', () => {
  const { d, go } = solo();
  go(740, 7);
  go(795, 8, 14);
  go(820, 9, 14);
  expect(d.missed).toBe(true);
  go(700, 11);
  expect(d.gate).toBe(1);
  expect(d.missed).toBe(false);
  expect(d.clean).toBe(false);
});

it('updates LAN entry as town snapshots stall, return and show a locked grid', () => {
  const race = new FormulaRace(lap, 'Club');
  race.join('host', 0);
  expect(gridOffer(false, race.state).enabled).toBe(false);
  expect(gridOffer(true, race.state)).toMatchObject({ enabled: true, label: 'Join grid · 1 ready' });
  race.start('host', 0, true);
  expect(gridOffer(true, race.state).enabled).toBe(false);
  race.retire(race.state.drivers[0]);
  expect(gridOffer(true, race.state)).toMatchObject({ enabled: true, label: 'Open a grid' });
});

describe('over a real network (specs/64-formula-racing.md)', () => {
  /** Updates 15 times a second at 80 m/s down the middle, from station 650 at 6 s. */
  const at = (i: number) => ({ s: 650 + (80 / 15) * i, t: 6 + i / 15 });

  it('credits every gate when updates come late and bunched together', () => {
    const { d, go } = solo();
    go(650, 6);
    for (let i = 1; i <= 15 * 20; i++) {
      // The link stalls for the last third of every second, then delivers all at once.
      const { s, t } = at(i), late = t % 1 > 0.66 ? Math.floor(t) + 1 + (t % 1) / 1000 : t;
      go(s, Math.max(late, 6));
      expect(d.missed, `at ${t.toFixed(2)} s`).toBe(false);
      expect(d.clean).toBe(true);
    }
    expect(d.gate).toBe(Math.floor(((650 + 1600 - 643) * 64) / lap.length));
  });

  it('takes in a two-second stall delivered in one instant', () => {
    const { d, go } = solo();
    for (let i = 0; i <= 15; i++) go(at(i).s, at(i).t);
    for (let i = 16; i <= 45; i++) go(at(i).s, at(45).t);
    expect(d.missed).toBe(false);
    expect(d.gate).toBe(Math.floor(((at(45).s - 643) * 64) / lap.length));
    // Speed is what the car reports, not a leap over no time.
    expect(Number.isFinite(d.speed)).toBe(true);
  });

  it('still refuses a jump no car could make, and asks for a recovery only if it skipped a gate', () => {
    const near = solo(), far = solo();
    // Stopped at the start line by a recovery, then a hundredth of a second later: 40 m on, short of the next gate, or 150 m on.
    for (const { race, d, go } of [near, far]) {
      go(645, 6);
      race.recover(d, 6);
    }
    near.go(685, 6.01);
    expect(near.d).toMatchObject({ gate: 0, missed: false, clean: false, speed: 0 });
    far.go(795, 6.01);
    expect(far.d).toMatchObject({ gate: 0, missed: true, clean: false });
    // Never more ground than time allows: a car can't bank a head start by standing still.
    const parked = solo();
    parked.go(645, 6);
    for (let t = 7; t < 40; t++) parked.go(645, t);
    parked.go(645 + 400, 40.01);
    expect(parked.d).toMatchObject({ gate: 0, missed: true });
  });

  it('is not put off by a recovery the car hears about late', () => {
    const { race, d, go } = solo();
    for (let i = 0; i <= 30; i++) go(at(i).s, at(i).t);
    expect(d.gate).toBe(2);
    race.recover(d, 8.05);
    // The car went back to the gate before, as it last knew, then to where the race put it.
    const gate = (n: number) => 643 + (n * lap.length) / 64;
    go(gate(1), 8.1);
    expect(d.missed).toBe(false);
    go(gate(2), 8.2);
    expect(d).toMatchObject({ gate: 2, missed: false });
    for (let i = 1; i < 30; i++) go(gate(2) + 3 * i, 8.2 + i / 15);
    expect(d).toMatchObject({ gate: 3, missed: false });
  });
});
