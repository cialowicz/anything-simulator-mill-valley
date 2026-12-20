// Spec 68. Keep the measured full lap separate from the rising-speed half-second peak.
import type { CarSpec } from '../gameplay/vehicles';
import { gravity } from '../physics/rigid-body';
import { flatWorld } from '../physics/world';
import { physicalAids, physicalRaw, type Setup } from './aids';
import { onCircle, rig, skidpadRadius as radius, step } from './maneuvers';
import { SpeedHold } from './driver';
import { at, pathCurvature } from './metrics';

export const mph = 0.44704,
  foot = 0.3048,
  pound = 0.45359237;

export function launchTimes(time: number[], speed: number[], distance: number[]) {
  if (speed.at(-1)! < 60 * mph || distance.at(-1)! < foot) return null;
  const standing = at(speed, time, 60 * mph);
  return { standing, foot: standing - at(distance, time, foot), threeMph: standing - at(speed, time, 3 * mph) };
}

export function stoppingDistance(time: number[], speed: number[], distance: number[]) {
  let start = -1;
  for (let i = 0; i < time.length; i++) {
    if (speed[i] >= 0.3) start = -1;
    else if (start < 0) start = i;
    else if (time[i] - time[start] >= 0.5 - 1e-9) return distance[start];
  }
  return null;
}

/** Unwrap the polar angle in the direction of travel. Interpolate both start-line crossings. */
export function timedLap(sign: number) {
  let last = 0,
    progress = 0,
    time = 0,
    start = 0;
  const turn = 2 * Math.PI;
  return (t: number, x: number, z: number, lift: boolean, spin: boolean) => {
    const dx = radius - sign * x;
    if (lift || spin || Math.abs(Math.hypot(dx, z) - radius) > 1) return null;
    const angle = Math.atan2(-z, dx);
    const delta = Math.atan2(Math.sin(angle - last), Math.cos(angle - last));
    const next = progress + delta;
    const crossing = (target: number) => time + ((t - time) * (target - progress)) / delta;
    if (!start && next >= turn) start = crossing(turn);
    if (next >= 2 * turn) return crossing(2 * turn) - start;
    last = angle;
    progress = next;
    time = t;
    return undefined;
  };
}

function fastest(spec: CarSpec, mode: Setup, dt: number, sign: number) {
  let best: { seconds: number; target: number; g: number } | null = null;
  for (let i = 30; i <= 180; i++) {
    const target = i / 100,
      speed = Math.sqrt(target * gravity * radius);
    const { r, follower, hold } = onCircle(spec, mode, speed, dt, radius, sign);
    const clock = timedLap(sign);
    const { car } = r,
      b = car.body;
    for (let t = dt; t < (6 * Math.PI * radius) / speed; t += dt) {
      car.controls = { ...hold.update(car.speed, speed, dt), steer: follower.steer(car, dt), handbrake: false };
      car.step(dt, r.world);
      const spin = Math.abs(b.velocity.dot(b.right)) > car.speed * Math.tan(Math.PI / 6);
      const seconds = clock(
        t,
        b.position.x,
        b.position.z,
        car.wheels.some((w) => !w.contact),
        spin,
      );
      if (seconds === undefined) continue;
      if (seconds !== null && (!best || seconds < best.seconds)) {
        best = { seconds, target, g: (4 * Math.PI ** 2 * radius) / (gravity * seconds ** 2) };
      }
      break;
    }
  }
  return best && { ...best, limited: best.target === 1.8 || best.target === 0.3 };
}

/** Coast through 70 mph and interpolate body and wheel speeds at the same
 * crossing. Keep the settled suspension and the small amount of tire slip. */
export function brakingEntry(spec: CarSpec, mode: Setup, dt: number) {
  const stop = rig(spec, mode, flatWorld(), 0, 0, 0, 72 * mph, dt);
  const wheels = stop.car.wheels;
  const previous = wheels.map(w => w.rate);
  while (stop.t < 15 && stop.car.speed > 70 * mph) {
    for (let i = 0; i < wheels.length; i++) previous[i] = wheels[i].rate;
    step(stop);
  }
  const coast = stop.rec.samples;
  const a = coast.at(-2)!,
    b = coast.at(-1)!;
  const crossing = (from: number, to: number) => at([-a.speed, -b.speed], [from, to], -70 * mph);
  stop.car.body.position.z = crossing(a.z, b.z);
  stop.car.body.velocity = stop.car.body.forward.scale(70 * mph);
  wheels.forEach((w, i) => {
    if (w.rotation) w.rate = crossing(previous[i], w.rate);
  });
  stop.car.controls.brake = 1;
  return stop;
}

export function roadTests(spec: CarSpec, mode: Setup, dt = 1 / 120) {
  const run = rig(spec, mode, flatWorld(), 0, 0, 0, 0, dt);
  run.car.controls.throttle = 1;
  run.car.controls.brake = 0.02;
  while (run.t < 30 && run.car.speed < 60 * mph) step(run);
  const samples = run.rec.samples;
  const launch = launchTimes([0, ...samples.map((s) => s.t)], [0, ...samples.map((s) => s.speed)], [0, ...samples.map((s) => -s.z)]);

  const stop = brakingEntry(spec, mode, dt);
  const crossing = stop.car.body.position.z;
  const t0 = stop.t;
  let still = 0;
  const times: number[] = [],
    speeds: number[] = [],
    distances: number[] = [];
  while (stop.t - t0 < 15 && still < 0.5 + dt) {
    const s = step(stop);
    times.push(s.t - t0);
    const v = stop.car.body.velocity.length();
    speeds.push(v);
    distances.push(crossing - s.z);
    still = v < 0.3 ? still + dt : 0;
  }
  const braking = stoppingDistance(times, speeds, distances);
  const left = fastest(spec, mode, dt, -1),
    right = fastest(spec, mode, dt, 1);
  return { launch, braking, pad: { left, right, mean: left && right ? (left.g + right.g) / 2 : null } };
}

/** Full steering from a straight approach. Measure the actual path during the fourth second. */
export function matchedTurn(spec: CarSpec, mode: Setup, targetMph: number, steer: number) {
  const speed = targetMph * mph;
  const hz = 120;
  const r = rig(spec, mode, flatWorld(), 0, 0, 0, speed, 1 / hz);
  const hold = new SpeedHold();
  for (let i = 0; i < 4 * hz; i++) {
    r.car.controls = { ...hold.update(r.car.speed, speed, r.dt), steer, handbrake: false };
    step(r);
  }
  const samples = r.rec.samples;
  const settled = samples.slice(-hz - 1);
  const distance = settled.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - settled[i].x, p.z - settled[i].z), 0);
  const curve = pathCurvature(settled);
  // Positive is into the requested turn. Heading in the recorder is positive left.
  return {
    targetMph,
    mph: distance / mph,
    radius: curve ? -Math.sign(steer) / curve : null,
    entryDegrees: (-Math.sign(steer) * samples[hz / 2 - 1].heading * 180) / Math.PI,
    peakSlip: Math.max(...samples.map((s) => Math.abs(s.beta))) * (180 / Math.PI),
  };
}

export function compare(value: number | null, reference: number | null, tolerance: number) {
  const difference = value === null || reference === null ? null : value - reference;
  const status = reference === null ? 'missing' : value === null ? 'failed' : Math.abs(difference!) > tolerance ? 'review' : 'within';
  return { value, reference, difference, status };
}

const references = {
  minivan: {
    year: 2017,
    trim: 'Toyota Sienna FWD',
    url: 'https://www.caranddriver.com/reviews/a15092846/2017-toyota-sienna-fwd-test-review/',
    conditions: 'Different year and powertrain. Stability control limited the skidpad result.',
    pounds: 4602,
    seconds: 6.8,
    feet: 184,
    g: 0.73,
    rollout: 'threeMph',
    static: {
      year: 2018,
      trim: 'Toyota Sienna FWD',
      url: 'https://data.ntsb.gov/Docket/Document/docBLOB?FileExtension=.PDF&FileName=Vehicle+Factors+Attachment+-+2018+Toyota+Sienna+Expert+AutoStats-Master.PDF&ID=40484575',
      front: 56,
      heightInches: 27.8,
    },
  },
  sport: {
    year: 2020,
    trim: 'Porsche 718 Cayman GT4 manual',
    url: 'https://www.caranddriver.com/reviews/a32417763/2020-porsche-718-cayman-gt4-by-the-numbers/',
    conditions: 'Manual gearbox, rear drive.',
    pounds: 3149,
    seconds: 3.7,
    feet: 148,
    g: 1.1,
    rollout: 'foot',
    static: {
      year: 2021,
      trim: 'Cayman GT4 manual',
      url: 'https://www.motortrend.com/reviews/2020-bmw-m2-cs-vs-2021-porsche-718-cayman-gt4-comparison-review',
      front: 44,
      heightInches: null,
    },
  },
  rs6: {
    year: 2021,
    trim: 'Audi RS6 Avant',
    url: 'https://www.caranddriver.com/reviews/a34631077/2021-audi-rs6-avant-by-the-numbers/',
    conditions: 'AWD wagon.',
    pounds: 5031,
    seconds: 3.1,
    feet: 160,
    g: 0.94,
    rollout: 'foot',
    static: {
      year: 2021,
      trim: 'RS6 Avant',
      url: 'https://www.motortrend.com/reviews/2021-mercedes-amg-e63-s-wagon-audi-rs6-avant-comparison-test-review',
      front: 55,
      heightInches: null,
    },
  },
} as const;

export function calibration(key: string, spec: CarSpec) {
  if (key !== 'minivan' && key !== 'sport' && key !== 'rs6') return undefined;
  const source = references[key];
  return { enabled: compareRun(source, spec, physicalAids()), disabled: compareRun(source, spec, physicalRaw()) };
}

function compareRun(source: (typeof references)[keyof typeof references], spec: CarSpec, mode: Setup) {
  const measured = roadTests(spec, mode);
  const mass = source.pounds * pound,
    braking = source.feet * foot;
  const estimate = (g: number) => (50 * mph) ** 2 / (gravity * g);
  return {
    source,
    measured,
    ...(spec.physical?.sustainedGrip !== undefined && {
      turns: [50, 100].map((speed) => matchedTurn(spec, mode, speed, 1)),
    }),
    radiusAt50Mph: { game: measured.pad.mean ? estimate(measured.pad.mean) : null, reference: estimate(source.g) },
    metrics: {
      'Mass (kg)': compare(spec.mass, mass, 0.05 * mass),
      'Front (%)': compare(100 * (0.5 - spec.cgBehind / spec.wheelbase), source.static.front, 3),
      'CG (m)': compare(spec.cgHeight, source.static.heightInches === null ? null : (source.static.heightInches * foot) / 12, 0.05),
      '0–60 mph (s)': compare(measured.launch?.[source.rollout] ?? null, source.seconds, 0.4),
      '70–0 mph (m)': compare(measured.braking, braking, 0.1 * braking),
      '300 ft (g)': compare(measured.pad.mean, source.g, 0.05),
      Slalom: compare(null, null, 0),
    },
  };
}

/** Standing game launch, dry stop and power slide. Slower machines use attainable speeds. */
export function fleetRun(spec: CarSpec, mode: Setup) {
  // Keep the same heavy-vehicle comparisons when their highway gearing changes.
  const heavy = ['bus', 'schoolBus', 'fireEngine', 'wildland', 'plow', 'humvee'].includes(spec.style);
  const launchMph = spec.style === 'tractor' ? 20 : heavy ? 40 : 60;
  const brakeMph = Math.min(50, launchMph);
  const start = (speed: number) => rig(spec, mode, flatWorld(), 0, 0, 0, speed * mph, 1 / 120);
  const launch = start(0);
  launch.car.controls.throttle = 1;
  launch.car.controls.brake = 0.02;
  while (launch.t < 40 && launch.car.speed < launchMph * mph) step(launch);

  const stop = start(brakeMph);
  stop.car.controls.brake = 1;
  while (stop.t < 12 && stop.car.body.velocity.length() > 0.3) step(stop);

  const bend = start(Math.min(30, brakeMph));
  bend.car.controls = { throttle: 1, brake: 0.02, steer: 1, handbrake: false };
  let peakSlip = 0, exitSlip = 0;
  for (let i = 0; i < 180; i++) peakSlip = Math.max(peakSlip, Math.abs(step(bend).beta));
  bend.car.controls.steer = bend.car.controls.throttle = 0;
  for (let i = 0; i < 180; i++) {
    const sample = step(bend);
    if (i >= 150) exitSlip = Math.max(exitSlip, Math.abs(sample.beta));
  }
  return {
    launchMph,
    brakeMph,
    seconds: launch.car.speed >= launchMph * mph ? launch.t : null,
    meters: stop.car.body.velocity.length() <= 0.3 ? -stop.car.body.position.z : null,
    peakSlip: peakSlip * 180 / Math.PI,
    exitSlip: exitSlip * 180 / Math.PI,
    turn: matchedTurn(spec, mode, brakeMph, 1),
  };
}
