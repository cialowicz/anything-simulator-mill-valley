// Run from the repository root with node docs/dynamics-lab/keyboard.mjs.
// Replay binary controls in the lab at 120 Hz. B denotes the Space bar.
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

const hz = 120, mph = 0.44704, deg = 180 / Math.PI;
const round = n => Number(n.toFixed(2));
const peak = (rows, key) => Math.max(...rows.map(p => p[key]));
const peakSlip = rows => Math.max(...rows.map(p => Math.abs(p.beta)));
const inBand = p => p.beta >= 8 && p.beta <= 25 && p.yaw > 5 && p.forward > 8;
const powered = p => p.keys.includes('W') && p.loaded && p.overspeed && p.rearDrive > 0.05;
// Count power only within a continuous second that follows the intended turn.
function slideWindow(rows, qualifies) {
  let best = 0, stretch = 0, count = 0, longest = 0, turn = 0;
  for (let i = 0; i < rows.length; i++) {
    stretch = qualifies(rows[i]) ? stretch + 1 : 0;
    longest = Math.max(longest, stretch);
    count += +powered(rows[i]);
    if (i >= hz) count -= +powered(rows[i - hz]);
    if (stretch >= hz) {
      const angle = rows[i].turn - rows[i - hz + 1].turn;
      turn = Math.max(turn, angle);
      if (angle >= 5) best = Math.max(best, count);
    }
  }
  return { longest: longest / hz, powered: best / hz, turn };
}
function longestRun(rows, qualifies) {
  let longest = 0, stretch = 0;
  for (const p of rows) {
    stretch = qualifies(p) ? stretch + 1 : 0;
    longest = Math.max(longest, stretch);
  }
  return longest / hz;
}
function table(title, rows) {
  console.log(title);
  console.table(rows.map(row => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, typeof v === 'number' ? round(v) : v]))));
}

const server = await createServer({
  configFile: false, appType: 'custom', optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, watch: null, ws: false, hmr: false },
});
try {
  const load = path => server.ssrLoadModule('/' + path + '.ts');
  const { specs } = await load('src/gameplay/vehicles');
  const { defaultAids, minimumBrake } = await load('src/physics/car');
  const { flatWorld } = await load('src/physics/world');
  const { rig, step } = await load('src/lab/maneuvers');
  const modes = {
    on: defaultAids(), off: defaultAids(false),
    noESC: { ...defaultAids(), stability: false }, noTC: { ...defaultAids(), traction: false },
  };

  const wheelModel = model => specs[model].physical?.rotation ? 'rotation-v1' : 'physical-v1';

  // D is the intended turn, A countersteers. Mirror the inputs and normalize
  // the readings so positive angles always mean travel into the intended turn.
  function drive(model, aids, surface, speed, sequence, direction = 1, source = 'keyboard', spec = specs[model]) {
    const r = rig(spec, modes[aids], flatWorld({ surface }), 0, 0, 0, speed, 1 / hz);
    if (!speed) {
      const { car } = r;
      car.controls = { player: true, playerKeys: true, steer: 0, throttle: 1, handbrake: false, brake: minimumBrake };
      while (car.speed < 31 * mph && r.t < 15) step(r);
      if (car.speed < 31 * mph) throw new Error(model + ' failed to reach 31 mph');
    }
    return replay(r, sequence, direction, source);
  }

  function replay(r, sequence, direction = 1, source = 'keyboard') {
    const { car } = r, rows = [];
    const rear = car.wheels.filter(w => !w.front);
    const front = car.wheels.filter(w => w.front);
    const weight = car.spec.mass * 9.81;
    const forward = car.body.forward;
    let turn = 0, heading = Math.atan2(-forward.x, -forward.z);
    for (const [keys, ms] of sequence) {
      car.controls = {
        steer: direction * (+keys.includes('D') - +keys.includes('A')), throttle: +keys.includes('W'),
        // S starts on a straight in the braking approach below. The game
        // keeps that full pressure when the steering key joins it.
        brake: keys.includes('S') ? 1 : minimumBrake, handbrake: keys.includes('B'),
        player: source !== 'direct', playerKeys: source === 'keyboard', byStick: source === 'stick',
      };
      for (let i = 0; i < Math.round(ms * hz / 1000); i++) {
        const p = step(r), speed = car.body.velocity.length();
        const delta = p.heading - heading;
        turn -= direction * Math.atan2(Math.sin(delta), Math.cos(delta)) * deg;
        heading = p.heading;
        rows.push({
          x: p.x, z: p.z, heading, groundSpeed: p.groundSpeed,
          t: r.t, keys, speed, forward: p.speed, turn, beta: direction * p.beta * deg, yaw: -direction * p.yaw * deg,
          rack: -direction * p.roadWheel * deg, front: Math.abs(p.slipFront) / p.peakSlipFront,
          rear: Math.abs(p.slipRear) / p.peakSlipRear, cut: car.engineCut,
          g: -direction * car.pathRate * speed / 9.81, radius: -direction * speed / car.pathRate,
          rearDrive: (rear[0].patch.longitudinal + rear[1].patch.longitudinal) / weight,
          frontDrive: (front[0].patch.longitudinal + front[1].patch.longitudinal) / weight,
          overspeed: rear.some(w => w.rotation?.ratio > 0.05),
          loaded: !car.controls.handbrake && rear.every(w => w.contact && w.load > 0),
        });
      }
    }
    return rows;
  }

  // Hold D for five 200 ms cycles. Vary W by one step per cycle and select
  // the closest exit speed before rounding, including both endpoints.
  function corner(model, source, aids, direction, n) {
    const cycle = [['WD', n / hz * 1000], ['D', (24 - n) / hz * 1000]];
    const rows = drive(model, aids, 'pavement', 50 * mph, Array(5).fill(cycle).flat(), direction, source);
    const { speed, turn, radius, g } = rows.at(-1);
    const mean = key => rows.slice(-30).reduce((sum, p) => sum + p[key], 0) / 30;
    return {
      model, tires: wheelModel(model), source, aids, W: n / 24, exitMph: speed / mph, turn, radius, g, peak: peak(rows, 'beta'),
      rack: mean('rack'), front: mean('front'), rear: mean('rear'), cut: peak(rows, 'cut'), rearDrive: mean('rearDrive'),
    };
  }
  const corners = [];
  for (const model of ['sport', 'coupe', 'nightcar', 'rs6', 'formula', 'hatchback', 'sedan', 'compact', 'maluch', 'police']) {
    const sources = specs[model].physical?.rotation ? ['keyboard', 'direct', 'stick'] : ['keyboard'];
    for (const source of sources) for (const direction of [1, -1]) {
      const key = direction === 1 ? 'D' : 'A';
      const modesToTest = model === 'sport' && source === 'keyboard' ? Object.keys(modes) : ['on', 'off'];
      for (const aids of modesToTest) {
        const runs = Array.from({ length: 25 }, (_, n) => corner(model, source, aids, direction, n));
        const error = row => Math.abs(row.exitMph - 50);
        const closest = runs.reduce((a, b) => error(a) <= error(b) ? a : b);
        corners.push({ input: key, ...runs[0] }, { input: 'W' + key, ...runs[24] }, { input: 'pulse ' + key, ...closest });
      }
    }
  }
  table('50 mph, 1 s on pavement. W is throttle duty. Rack and slip ratios average the final 250 ms.', corners);

  const sustained = [];
  for (const model of ['sport', 'coupe', 'nightcar', 'rs6']) for (const entryMph of [30, 40, 50]) {
    for (const direction of [1, -1]) {
      const rows = drive(model, 'on', 'pavement', entryMph * mph, [['WD', 3000], ['', 1200]], direction);
      const window = slideWindow(rows.slice(0, 3 * hz), inBand);
      const residual = rows.at(-1).beta;
      sustained.push({
        model, keys: direction > 0 ? 'WD' : 'WA', entryMph, peak: peakSlip(rows),
        longest: window.longest, powered: window.powered, residual,
        pass: window.powered >= 0.75 && Math.abs(residual) < 3,
      });
    }
  }
  table('Default aids, 3 s under power. The 8–25° drift check targets coupe and Nightcar. The sports car has a smaller target below.', sustained);

  // Spec 81. A small powered arc in the sports car stays below the drift
  // threshold above. Measure each bend separately, including the reversal.
  const bends = [];
  for (const model of ['sport', 'coupe']) for (const direction of [1, -1]) {
    for (const [input, keys] of [
      ['repeat', [['D', 500], ['WD', 1000], ['D', 400], ['WD', 1000]]],
      ['link, lift', [['D', 400], ['WD', 1000], ['A', 300], ['WA', 1100]]],
      ['link, hold', [['D', 400], ['WD', 1000], ['WA', 1400]]],
    ]) {
      const rows = drive(model, 'on', 'pavement', 40 * mph, [...keys, ['', 1200]], direction);
      const split = (keys[0][1] + keys[1][1]) * hz / 1000;
      const first = rows.slice(0, split), second = rows.slice(split, -144);
      const sign = second[0].keys.includes('A') ? -1 : 1;
      const time = (arc, side) => longestRun(arc, p => powered(p) && side * p.beta >= 4 && side * p.yaw > 5);
      bends.push({
        model, start: direction === 1 ? 'D' : 'A', input,
        peak1: peak(first, 'beta'), peak2: Math.max(...second.filter(p => p.keys.includes('W')).map(p => sign * p.beta)),
        powered1: time(first, 1), powered2: time(second, sign),
        turn1: first.at(-1).turn, turn2: sign * (second.at(-1).turn - first.at(-1).turn),
        exitMph: second.at(-1).speed / mph, residual: rows.at(-1).beta,
      });
    }
  }
  table('40 mph, default aids, no Space. Outward peak degrees, continuous powered seconds at 4° or above and path change per bend.', bends);

  const approaches = [];
  for (const entry of [45, 50, 55, 70, 80]) {
    const braking = entry >= 70;
    const sequence = braking
      ? [['S', 500], ['SD', 250], ['D', 500], ['WD', 1000]]
      : [['D', 250], ['WD', 250], ['W', 250], ['WD', 250]];
    const run = drive('sport', 'on', 'pavement', entry * mph, [...sequence, ['W', 1200]]);
    const exit = run.slice(run.findIndex(p => p.keys.includes('W')), -144);
    approaches.push({
      entry, braking, turn250: run[braking ? 89 : 29].turn, atPower: exit[0].speed / mph,
      peak: peak(exit, 'beta'), powered: longestRun(exit, p => powered(p) && p.beta >= 4 && p.yaw > 5),
      residual: run.at(-1).beta, yaw: run.at(-1).yaw,
    });
  }
  table('Sports car, 250 ms corrections or braking approach. First 250 ms of turn, mph at W, exit slip and recovery on W alone.', approaches);

  // Isolate the tire, differential and steering changes under the same
  // full-power input. Keep the old gear limit for the first three variants.
  const stock = specs.sport;
  const variant = rotation => ({ ...stock, physical: { ...stock.physical, launch: 0.72, rotation } });
  const stages = [
    ['Previous', variant(undefined), 'direct'],
    ['Wheel speeds, open', variant({ inertia: 1.2, rearDiff: 'open' }), 'direct'],
    ['Wheel speeds, LSD', variant({ inertia: 1.2, rearDiff: 'sport' }), 'direct'],
    ['Geared, LSD', stock, 'direct'],
    ['Geared, LSD, keys', stock, 'keyboard'],
  ];
  table('Sports car stages at 50 mph, 1 s on W+D. Front use is the angle ratio over the final quarter second.',
    stages.flatMap(([stage, spec, source]) => ['on', 'off'].map(aids => {
      const rows = drive('sport', aids, 'pavement', 50 * mph, [['WD', 1000]], 1, source, spec);
      const front = rows.slice(-30).reduce((sum, p) => sum + p.front, 0) / 30;
      return {
        stage, aids, turn: rows.at(-1).turn, exitMph: rows.at(-1).speed / mph, front,
        peak: peakSlip(rows),
      };
    })));

  // Fixed for every pulse, direction, speed and aid setting. Keep a countersteered control.
  const counterMs = 0; // Release directly into W.
  const corrections = new Set([counterMs, 150]);
  const qualifies = p => inBand(p) && p.beta <= 20;
  function drift(model, aids, direction, entry, ticks, counter, turnIn = 500, delay = 0) {
    const pulse = 1000 * ticks / hz;
    const rows = drive(model, aids, 'pavement', entry,
      [['D', turnIn], ['DB', pulse], ['', delay], ['WA', counter], ['W', 2000 - counter], ['', 1000]], direction);
    const power = rows.slice(-3 * hz, -hz), coast = rows.slice(-hz);
    const window = slideWindow(power, qualifies);
    const maxSlip = peakSlip(rows);
    const lastSlide = coast.findLastIndex(p => Math.abs(p.beta) >= 3);
    const recovered = lastSlide < hz - 1;
    const exit = power.at(-1).forward;
    const safe = maxSlip < 30 && recovered && exit >= 8 && rows.every(p => p.forward >= 0);
    return {
      model, aids, turnKey: direction > 0 ? 'D' : 'A', entry, pulse, counter, peak: maxSlip,
      yaw: peak(rows, 'yaw'), turn: power.at(-1).turn - rows.at(-3 * hz - 1).turn, exit,
      overspeed: power.filter(p => p.overspeed).length / hz, longest: window.longest,
      powered: window.powered, cut: power.filter(p => p.cut > 0.99).length / hz,
      residual: coast.at(-1).beta, recovery: recovered ? (lastSlide + 2) / hz : null,
      safe, pass: safe && window.powered >= 0.75,
    };
  }
  const sweep = [[14, 15], [14, 18], [14, 21], [12, 18], [16, 18], [14, 16], [14, 20]];
  function summary(scored) {
    return ['D', 'A'].map(turnKey => {
      const direction = scored.filter(p => p.turnKey === turnKey);
      const cases = direction.filter(p => [125, 150, 175].includes(p.pulse));
      const passed = cases.filter(p => p.pass);
      const neighbors = direction.filter(p => !cases.includes(p)).every(p => p.peak < 30 && Math.abs(p.residual) < 3);
      return {
        model: cases[0].model, turnKey, shortest: passed.at(0)?.pulse ?? null, longest: passed.at(-1)?.pulse ?? null,
        count: passed.length, pass: passed.length >= 2 && cases.every(p => p.safe), neighbors,
      };
    });
  }
  for (const model of ['sport', 'coupe']) {
    const slides = [];
    for (const counter of corrections) for (const aids of Object.keys(modes)) for (const direction of [1, -1]) {
      for (const [entry, ticks] of sweep) slides.push(drift(model, aids, direction, entry, ticks, counter));
    }
    table(specs[model].name + ' keyboard, ' + wheelModel(model) + '. Entry and exit in m/s. Space pulse and countersteer in ms. ' +
      'After release measure 2 s on W, then 1 s of recovery. Powered time is within a qualifying second.', slides);
    table('Default aids, 14 m/s, ' + counterMs + ' ms countersteer. Successful Space pulses in ms. Neighboring input frames checked separately.',
      summary(slides.filter(p => p.aids === 'on' && p.entry === 14 && p.counter === counterMs)));
  }

  // Treat key timing as uncertain. List only the taps that succeed with every
  // combination of steering duration, throttle delay and turn direction.
  const timing = [];
  for (const speed of [24, 26, 28, 30, 32, 34, 36, 38, 40]) {
    const taps = [];
    for (let frames = 5; frames <= 12; frames++) {
      let ok = true;
      for (const turnIn of [400, 500, 600]) for (const delay of [0, 50, 100]) for (const sign of [1, -1]) {
        if (!drift('sport', 'on', sign, speed * mph, frames * 2, 0, turnIn, delay).pass) ok = false;
      }
      if (ok) taps.push(Math.round(1000 * frames / 60));
    }
    timing.push({ mph: speed, 'Space ms': taps.join(', ') || 'none' });
  }
  table('Sports car with aids. Taps passing both directions at 400/500/600 ms turn-in and 0/50/100 ms throttle delay.', timing);

  const noSpace = [];
  for (const aids of ['on', 'off']) for (const direction of [1, -1]) {
    const taps = Array(4).fill([['W', 80], ['WD', 240]]).flat();
    // Use the same number of physical ticks as the rounded taps and correction combined.
    const tapped = [['WD', 448], ...taps, ['WA', 224]];
    const hold = tapped.reduce((ticks, [, ms]) => ticks + Math.round(ms * hz / 1000), 0) * 1000 / hz;
    for (const [input, sequence] of [['taps', tapped], ['held', [['WD', hold]]]]) {
      const rows = drive('sport', aids, 'pavement', 0, [...sequence, ['', 880]], direction);
      const power = rows.filter(p => p.keys.includes('W'));
      noSpace.push({
        aids, turnKey: direction > 0 ? 'D' : 'A', input, peak: peak(power, 'beta'),
        exit: power.at(-1).forward, turn: power.at(-1).turn, residual: rows.at(-1).beta,
        rearDrive: power.reduce((sum, p) => sum + p.rearDrive, 0) / power.length,
        powered: longestRun(power, p => qualifies(p) && powered(p)),
      });
    }
  }
  table('Sports car keyboard without Space. From rest use W to 31 mph. Rear drive in multiples of weight. Residual after 880 ms.', noSpace);

  function dirt(model, aids, direction, entry, ticks) {
    const pulse = ticks * 1000 / hz;
    const cycle = [['WDB', pulse], ['WA', 100], ['W', 100], ['WD', 200]];
    const trial = drive(model, aids, 'dirt', entry, [['WD', 300], ...Array(4).fill(cycle).flat(), ['', 1000]], direction);
    const rows = trial.slice(0, -hz);
    // Each unlocked interval between consecutive pulses lasts 400 ms.
    const between = [0, 1, 2].map(i => {
      const start = 36 + ticks + i * (ticks + 48);
      return rows.slice(start, start + 48).reduce((sum, p) => sum + p.frontDrive, 0) / 48;
    });
    const front = Math.min(...between);
    const afterEntry = rows.slice(66); // Begin scoring at 550 ms.
    const window = slideWindow(afterEntry, inBand);
    const maxSlip = peakSlip(trial), residual = trial.at(-1).beta;
    const safe = maxSlip < 30 && Math.abs(residual) < 3 && front > 0;
    return {
      model, aids, turnKey: direction > 0 ? 'D' : 'A', entry, pulse,
      peak: maxSlip, end: rows.at(-1).beta, turn: rows.at(-1).turn, exit: rows.at(-1).forward,
      longest: window.longest, inBand: afterEntry.filter(inBand).length / hz,
      bestTurn: window.turn, front, residual, safe, pass: safe && window.turn >= 5,
    };
  }
  for (const model of ['hatchback', 'rs6']) {
    const pulses = [];
    for (const aids of ['on', 'off']) for (const direction of [1, -1]) {
      for (const [entry, ticks] of sweep) pulses.push(dirt(model, aids, direction, entry, ticks));
    }
    table(specs[model].name + ' keyboard, ' + wheelModel(model) + '. Four Space pulses on dirt. Speeds in m/s, pulses in ms. ' +
      'Best turn during 1 s at 8–25° slip. Front shows the lowest mean drive between locks in multiples of weight.', pulses);
    table('Default aids, 14 m/s. Successful Space pulse lengths in ms. Neighboring input frames checked separately.',
      summary(pulses.filter(p => p.aids === 'on' && p.entry === 14)));
  }

  const { widthAt } = await load('src/world/ridge-profile');
  const { parseMap } = await load('src/world/map');
  const { readTerrain } = await load('tests/unit/map-files');
  const map = parseMap(JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')), readTerrain().slice().buffer);
  const { lap } = map.lagunitas;
  const exits = [];
  for (const model of ['sport', 'coupe']) {
    const p = lap.at(1195, -1);
    const r = rig(specs[model], modes.on, map, p.x, p.z, p.yaw - 0.12, 60 * mph, 1 / hz);
    const approach = replay(r, [['W', 250], ['S', 250], ['D', 500], ['', 750], ['D', 250]]);
    const exit = replay(r, [['WD', 250], ['W', 250], ['WD', 250], ['W', 750]]);
    const offsets = approach.map(row => lap.project(row.x, row.z).d);
    const apex = approach[offsets.indexOf(Math.max(...offsets))];
    const end = exit.at(-1);
    const error = end.heading - lap.at(lap.project(end.x, end.z).s).yaw;
    exits.push({
      model, delay: exit[0].t - apex.t, atPower: exit[0].groundSpeed / mph, peak: peak(exit, 'beta'),
      powered: exit.filter(row => powered(row) && row.beta > 4 && row.yaw > 5).length / hz,
      exitError: Math.abs(Math.atan2(Math.sin(error), Math.cos(error))) * deg, exitMph: end.groundSpeed / mph,
    });
  }
  table('Lagunitas, 60 mph entry, default aids. Delay from apex to W, mph at W, peak slip, total powered seconds above 4°, exit error and mph.', exits);

  const surfaces = [], hits = [];
  for (const model of ['sport', 'formula']) {
    for (const surface of ['pavement', 'dirt', 'grass', 'sand', 'mud', 'ice']) {
      const row = { model, surface };
      for (const test of ['stop', 'slide', 'start']) {
        const start = test === 'start';
        const r = rig(specs[model], modes.on, flatWorld({ surface }), 0, 0, 0, start ? 0 : 40 * mph, 1 / hz);
        const { car } = r, b = car.body;
        if (test === 'slide') b.velocity = b.right.scale(10);
        car.controls = { brake: test === 'stop' ? 1 : minimumBrake, throttle: +start, steer: 0, handbrake: false };
        for (let i = 0; i < (start ? 6 : 25) * hz; i++) {
          step(r);
          if (!start && i > 1 && b.velocity.length() < 0.3) break;
        }
        row[test] = start ? car.speed : Math.hypot(b.position.x, b.position.z);
      }
      surfaces.push(row);
    }
    for (const speed of [18, 21, 24]) {
      const locations = [0, 1250, 1650, 2100, 2650, 3800, 4810];
      const impacts = locations.filter(s => {
        const side = s === 2100 || s === 3800 ? 1 : -1;
        const p = lap.at(s, side * (widthAt(s) + 4));
        const r = rig(specs[model], modes.on, map, p.x, p.z, p.yaw - side * 0.1, speed, 1 / hz);
        const { car } = r;
        car.controls = { brake: 1, throttle: 0, steer: -side, handbrake: false };
        while (r.t < 8) {
          step(r);
          if (car.loud > 0.01 || car.impact > 0.01) return true;
          const q = lap.project(car.body.position.x, car.body.position.z);
          if (side * q.d - widthAt(q.s) < -1 || car.speed < 0.8) break;
        }
        return false;
      });
      hits.push({ model, speed, hits: impacts.length, locations: impacts.join(', ') });
    }
  }
  table('Dry ground, aids on. Stop from 40 mph and sideways slide from 10 m/s in meters. Start speed after 6 s in m/s.', surfaces);
  table('Lagunitas, aids on. Impacts at seven locations by entry speed (m/s).', hits);
} finally {
  await server.close();
}
