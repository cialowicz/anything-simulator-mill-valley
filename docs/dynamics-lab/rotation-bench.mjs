// Run from the repo root with node docs/dynamics-lab/rotation-bench.mjs.
// Compare two configurations of the same build on the Lagunitas pit straight.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { createServer } from 'vite';

const batches = 40, warmups = 10, dt = 1 / 120;
const percentile = (values, p) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * p) - 1];
const median = values => (percentile(values, 0.5) + percentile(values, 0.5 + 0.5 / values.length)) / 2;
const p95 = values => percentile(values, 0.95);

const server = await createServer({
  configFile: false, appType: 'custom', optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, watch: null, ws: false, hmr: false },
});
try {
  const load = path => server.ssrLoadModule('/' + path + '.ts');
  const { specs } = await load('src/gameplay/vehicles');
  const { Car, defaultAids, minimumBrake } = await load('src/physics/car');
  const { parseMap } = await load('src/world/map');
  const { readTerrain } = await load('tests/unit/map-files');
  const map = parseMap(JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')), readTerrain().slice().buffer);
  const old = { ...specs.sport, physical: { ...specs.sport.physical, rotation: undefined } };
  const cruise = { throttle: 0.45, brake: minimumBrake, steer: 0, handbrake: false, player: true, playerKeys: true };
  const power = { ...cruise, throttle: 1 }, brake = { ...cruise, throttle: 0, brake: 1, directBrake: true };
  const workloads = [
    { name: 'dry', speed: 24, phases: [[180, cruise]] },
    // The paved track is always dry. Use its exposed dirt shoulder for
    // repeated full-power spin and hard braking with traction control off.
    { name: 'spin and brake', dirt: true, speed: 8, phases: Array(3).fill([[36, power], [24, brake]]).flat() },
    { name: 'asleep', speed: 0, phases: [[30000, null]] },
  ];
  function vehicles(spec, count, work) {
    return Array.from({ length: count }, (_, i) => {
      const car = new Car(spec);
      const p = map.lagunitas.lap.at(380 + 20 * i, work.dirt ? -11 : 0);
      car.place(map, p.x, p.z, p.yaw);
      if (work.speed) {
        car.aids = defaultAids(!work.dirt);
        car.body.velocity = car.body.forward.scale(work.speed);
        car.body.wake();
        car.driven = true;
      }
      return car;
    });
  }

  // A separate, untimed run checks that the spin workload actually exercises
  // the intended states, without enabling the lab recorder in the benchmark.
  function verify() {
    const work = workloads[1];
    const [car] = vehicles(specs.sport, 1, work);
    assert(car.wheels.every(w => w.rotation));
    assert(vehicles(old, 1, work)[0].wheels.every(w => !w.rotation));
    for (const [frames, controls] of work.phases) {
      car.controls = controls;
      let observed = false;
      for (let i = 0; i < frames * 2; i++) {
        car.step(dt, map);
        assert(car.wheels.every(w => w.contact && w.surface === 'dirt'));
        observed ||= car.wheels.some(w => {
          const r = w.rotation;
          return controls === power ? !w.front && r.ratio > 1.2 * r.peak : r.brake > 0 && r.fx < 0;
        });
      }
      assert(observed, controls === power ? 'No wheelspin in this cycle' : 'No braking in this cycle');
    }
  }

  function measure(spec, count, work) {
    const cars = vehicles(spec, count, work);
    let ms = 0, total = 0;
    for (const [frames, controls] of work.phases) {
      if (controls) for (const car of cars) car.controls = controls;
      const start = performance.now();
      for (let i = 0; i < 2 * frames; i++) {
        for (let j = 0; j < count; j++) cars[j].step(dt, map);
      }
      ms += performance.now() - start;
      total += frames;
    }
    assert(cars.every(c => Number.isFinite(c.speed) && c.body.sleeping === !work.speed));
    return ms / total;
  }

  verify();
  const rows = [];
  for (const work of workloads) for (const cars of [1, 8]) {
    const before = [], after = [];
    for (let i = -warmups; i < batches; i++) {
      for (const spec of i % 2 ? [old, specs.sport] : [specs.sport, old]) {
        const cost = measure(spec, cars, work);
        if (i >= 0) (spec === old ? before : after).push(cost);
      }
    }
    const paired = after.map((ms, i) => ms - before[i]);
    rows.push({
      workload: work.name, cars,
      oldMedian: median(before), newMedian: median(after), medianDelta: median(after) - median(before),
      oldP95: p95(before), newP95: p95(after), p95Delta: p95(after) - p95(before),
      pairedMedian: median(paired), pairedP95: p95(paired),
    });
  }
  console.log(JSON.stringify({
    cpu: cpus()[0].model, node: process.version, units: 'ms per simulated 60 Hz frame',
    batches, warmups, workloads: workloads.map(w => ({
      name: w.name, frames: w.phases.reduce((sum, [n]) => sum + n, 0),
    })), rows,
  }, null, 2));
} finally {
  await server.close();
}
