// Run from the repository root with node docs/dynamics-lab/keyboard.mjs.
// Replay binary controls in the lab at 120 Hz. B denotes the Space bar.
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

const hz = 120, mph = 0.44704, deg = 180 / Math.PI;
const round = n => Number(n.toFixed(2));
const peak = (rows, key) => Math.max(...rows.map(p => p[key]));
const inBand = p => p.beta >= 8 && p.beta <= 25 && p.yaw > 5 && p.speed > 8;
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
  const { defaultAids } = await load('src/physics/car');
  const { flatWorld } = await load('src/physics/world');
  const { rig, step } = await load('src/lab/maneuvers');
  const modes = {
    on: defaultAids(), off: defaultAids(false),
    noESC: { ...defaultAids(), stability: false }, noTC: { ...defaultAids(), traction: false },
  };

  function drive(model, aids, surface, speed, sequence) {
    const r = rig(specs[model], modes[aids], flatWorld({ surface }), 0, 0, 0, speed, 1 / hz);
    const { car } = r, rows = [];
    const rear = car.wheels.filter(w => !w.front);
    for (const [keys, ms] of sequence) {
      car.controls = {
        steer: +keys.includes('D') - +keys.includes('A'), throttle: +keys.includes('W'),
        brake: 0.02, handbrake: keys.includes('B'),
      };
      for (let i = 0; i < Math.round(ms * hz / 1000); i++) {
        const p = step(r), speed = car.body.velocity.length();
        rows.push({
          t: r.t, keys, speed, turn: -p.heading * deg, beta: p.beta * deg, yaw: -p.yaw * deg,
          rack: -p.roadWheel * deg, front: Math.abs(p.slipFront) / p.peakSlipFront,
          rear: Math.abs(p.slipRear) / p.peakSlipRear, cut: car.engineCut,
          g: -car.pathRate * speed / 9.81, radius: -speed / car.pathRate,
          rearDrive: rear.reduce((sum, w) => sum + w.patch.longitudinal, 0) / car.spec.mass / 9.81,
        });
      }
    }
    return rows;
  }

  // Hold D for five 200 ms cycles. Vary W by one step per cycle and select
  // the closest exit speed in hundredths of a mph, including both endpoints.
  const corners = [];
  for (const model of ['sport', 'coupe', 'nightcar', 'rs6', 'formula', 'hatchback']) {
    for (const aids of model === 'sport' ? Object.keys(modes) : ['on', 'off']) {
      const runs = Array.from({ length: 25 }, (_, n) => {
        const cycle = [['WD', n / hz * 1000], ['D', (24 - n) / hz * 1000]];
        const rows = drive(model, aids, 'pavement', 50 * mph, Array(5).fill(cycle).flat());
        const { speed, turn, radius, g } = rows.at(-1);
        const mean = key => rows.slice(-30).reduce((sum, p) => sum + p[key], 0) / 30;
        return {
          model, aids, W: n / 24, exitMph: round(speed / mph), turn, radius, g, peak: peak(rows, 'beta'),
          rack: mean('rack'), front: mean('front'), rear: mean('rear'), cut: peak(rows, 'cut'), rearDrive: mean('rearDrive'),
        };
      });
      const error = row => Math.abs(row.exitMph - 50);
      const closest = runs.reduce((a, b) => error(a) <= error(b) ? a : b);
      corners.push({ keys: 'D', ...runs[0] }, { keys: 'WD', ...runs[24] }, { keys: 'pulsed', ...closest });
    }
  }
  table('50 mph, 1 s on pavement. W is throttle duty. Rack and slip ratios average the final 250 ms.', corners);

  const sustained = [];
  for (const model of ['sport', 'coupe', 'nightcar', 'rs6']) for (const entryMph of [30, 40, 50]) {
    const rows = drive(model, 'on', 'pavement', entryMph * mph, [['WD', 3000], ['', 1200]]);
    const powered = longestRun(rows, p => p.keys === 'WD' && inBand(p) && p.rearDrive > 0.05);
    sustained.push({ model, entryMph, peak: peak(rows, 'beta'), powered, residual: rows.at(-1).beta });
  }
  table('Default aids, 3 s on W+D. Longest powered slide in seconds and residual angle after 1.2 s coasting.', sustained);

  const slides = Object.keys(modes).map(aids => {
    const rows = drive('sport', aids, 'pavement', 14, [['D', 500], ['DB', 150], ['W', 2000], ['', 1000]]);
    const power = rows.filter(p => p.keys === 'W'), band = power.filter(inBand);
    const { beta, turn, speed } = power.at(-1);
    return {
      aids, peak: peak(power, 'beta'), end: beta, turn, exit: speed, inBand: band.length / hz,
      powered: band.filter(p => p.rearDrive > 0.05).length / hz, cut: power.filter(p => p.cut > 0.99).length / hz,
      residual: rows.at(-1).beta,
    };
  });
  table('Sports car at 14 m/s. Measure 2 s on W after D 500 ms and D+Space 150 ms. Residual after 1 s coasting.', slides);

  const pulses = [];
  for (const model of ['hatchback', 'rs6']) for (const aids of ['on', 'off']) for (const pulse of [125, 150, 175]) {
    const cycle = [['WDB', pulse], ['WA', 100], ['W', 100], ['WD', 200]];
    const trial = drive(model, aids, 'dirt', 14, [['WD', 300], ...Array(4).fill(cycle).flat(), ['', 1000]]);
    const rows = trial.slice(0, -hz);
    const { beta, turn, speed } = rows.at(-1);
    const afterEntry = rows.filter(p => p.t > 0.55);
    pulses.push({
      model, aids, pulse, peak: peak(rows, 'beta'), end: beta, turn, exit: speed,
      longest: longestRun(afterEntry, inBand), inBand: afterEntry.filter(inBand).length / hz, residual: trial.at(-1).beta,
    });
  }
  table('14 m/s on dirt. Four Space pulses (ms). Durations in seconds for 8–25° slip, yaw >5°/s and speed >8 m/s. Residual after 1 s coasting.', pulses);

  const { widthAt } = await load('src/world/ridge-profile');
  const { parseMap } = await load('src/world/map');
  const { readTerrain } = await load('tests/unit/map-files');
  const map = parseMap(JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')), readTerrain().slice().buffer);
  const { lap } = map.lagunitas;
  const surfaces = [], hits = [];
  for (const model of ['sport', 'formula']) {
    for (const surface of ['pavement', 'dirt', 'grass', 'sand', 'mud', 'ice']) {
      const row = { model, surface };
      for (const test of ['stop', 'slide', 'start']) {
        const start = test === 'start';
        const r = rig(specs[model], modes.on, flatWorld({ surface }), 0, 0, 0, start ? 0 : 40 * mph, 1 / hz);
        const { car } = r, b = car.body;
        if (test === 'slide') b.velocity = b.right.scale(10);
        car.controls = { brake: test === 'stop' ? 1 : 0.02, throttle: +start, steer: 0, handbrake: false };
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
