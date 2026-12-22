import { mean } from './metrics';
// The full bench: every maneuver for one vehicle, as played and raw, reduced to figures and a few
// short traces for the report (specs/67-dynamics-lab.md#running-it).
import type { CarSpec } from '../gameplay/vehicles';
import { calibration, fleetRun } from './calibration';
import { landing, rideBends, slideTrace } from './riding';
import type { Setup } from './aids';
import { physicalAids, physicalRaw } from './aids';
import {
  downhillBrake,
  downhillHold,
  fullLock,
  laneChange,
  testSpeed,
  trailRun,
  sineDwell,
  steadyCircle,
  stepSteer,
  turnChange,
  type Hill,
  type TurnChange,
} from './maneuvers';
import { physicalGradient } from './textbook';
import { ratingAt } from '../physics/car';
import type { Sample } from './telemetry';
import type { Descent } from './trails';
import type { PhysicsWorld } from '../physics/world';

/** The real map and the trail descents picked from it, when the runner has loaded them. */
export interface Trails {
  world: PhysicsWorld;
  descents: (Descent & { label: string })[];
}
/** Trail speeds, m/s: a steady ride and a brisk one. */
export const trailSpeeds = [8, 12];
/** The groups that ride the trails: not the heavy trucks, the snowmobile or the Formula car. */
export const ridesTrails = (key: string, spec: CarSpec) =>
  groupOf(key, spec) !== 'heavy' && spec.style !== 'snowmobile' && !spec.formula && spec.style !== 'transporter';

const deg = 180 / Math.PI;
/** Four significant figures, so the saved results stay readable and diff cleanly. */
export const round = (x: number) => (Number.isFinite(x) ? Number(x.toPrecision(4)) : null);

export type Group = 'road' | 'performance' | 'off-road' | 'heavy' | 'motorcycle' | 'bicycle' | 'snow';
export const groupOf = (key: string, spec: CarSpec): Group => {
  if (spec.bike) return spec.bike;
  if (spec.style === 'snowmobile') return 'snow';
  if (['sport', 'coupe', 'nightcar', 'rs6', 'rstron', 'grpb', 'wrc', 'webcar', 'formula'].includes(key)) return 'performance';
  if (['offroad', 'pickup', 'suv', 'humvee', 'wildland'].includes(key)) return 'off-road';
  if (spec.mass > 3000) return 'heavy';
  return 'road';
};

/** The step-steer target: 0.4 g (ISO 7401's 4 m/s²), or 60% of a gentle vehicle's rating. */
export const stepTarget = (spec: CarSpec) => Math.min(0.4, 0.6 * spec.cornering);

/** The quick maneuvers the baseline test repeats: steady circle and step steer. */
export function quick(spec: CarSpec, aids: Setup, dt = 1 / 120) {
  const circle = steadyCircle(spec, aids, { dt });
  const step = stepSteer(spec, aids, stepTarget(spec), dt);
  return { circle, step };
}

export function quickFigures(q: ReturnType<typeof quick>) {
  const { circle: c, step: s } = q;
  return {
    skidpad: round(c.skidpad),
    gradient: round(c.gradient),
    steeringGradient: round(c.steeringGradient),
    sideslipGradient: round(c.sideslipGradient),
    limitAxle: c.limitAxle,
    yawGain: round(s.yawGain),
    responseTime: round(s.responseTime),
    overshoot: round(s.overshoot),
    keyDelay: round(s.keyDelay),
  };
}

export const hills: (Hill & { label: string })[] = [
  ...[0.1, 0.2, 0.3].flatMap((grade) =>
    (['pavement', 'dirt'] as const).flatMap((surface) =>
      [false, true].map((faceted) => ({
        grade,
        surface,
        faceted,
        label: `${Math.round(grade * 100)}% ${surface}${faceted ? ', faceted' : ''}`,
      })),
    ),
  ),
  { grade: 0.2, surface: 'pavement', faceted: false, across: 20, label: '20% pavement, 20° across' },
  { grade: 0.2, surface: 'dirt', faceted: true, across: 20, label: '20% dirt, faceted, 20° across' },
];
export const descents: (Hill & { label: string })[] = [
  { grade: 0.25, surface: 'pavement', faceted: true, label: '25% pavement, faceted' },
  { grade: 0.25, surface: 'dirt', faceted: true, label: '25% dirt, faceted' },
];

/** Every `n`th sample, mapped to a row of rounded numbers. */
const thin = (samples: Sample[], n: number, row: (s: Sample) => number[]) =>
  samples.filter((_, i) => i % n === 0).map((s) => row(s).map((x) => round(x) ?? 0));

function mode(spec: CarSpec, aids: Setup, start?: number, trails?: Trails) {
  const q = quick(spec, aids);
  const { circle, step } = q;
  const h03 = stepSteer(spec, aids, 0.75 * stepTarget(spec)).handwheel;
  // FMVSS 126 steps up to 6.5 times the angle for 0.3 g, or 270° at the handwheel: about 18° at the road wheels.
  const sine = [...[2, 4, 6.5].map((k) => k * h03), 18 / deg / spec.steer].map((h) => sineDwell(spec, aids, h));
  // Pedal changes start from 60% of the skidpad as played, for both modes.
  const g0 = start ?? 0.6 * circle.skidpad;
  const turns = Object.fromEntries(
    (['liftOff', 'powerOn', 'brakeLight', 'brakeFull'] as TurnChange[]).map((c) => [c, turnChange(spec, aids, g0, c)]),
  ) as Record<TurnChange, ReturnType<typeof turnChange>>;
  const lane = laneChange(spec, aids);
  const hill = hills.map((h) => ({ h, r: downhillBrake(spec, aids, h) }));
  const descent = descents.map((h) => ({ h, r: downhillHold(spec, aids, h) }));
  const trail = (trails?.descents ?? []).flatMap((d) =>
    trailSpeeds.map((speed) => ({ d, speed, r: trailRun(spec, aids, trails!.world, d.points, speed) })),
  );
  const bike = spec.bike;
  const exercises = bike && (spec.style === 'mountainBike' || spec.style === 'dirtBike');
  function withoutBraking(points: [number, number][], speed: number) {
    const coast = trailRun(spec, aids, trails!.world, points, speed, 1 / 120, true);
    return { finished: coast.finished, maxBeta: round(coast.maxBeta), drift: round(coast.drift), slide: slideTrace(coast.samples) };
  }
  const t0 = 2;
  return {
    figures: {
      fleet: !spec.bike && !spec.tracks && spec.style !== 'snowmobile' ? fleetRun(spec, aids) : undefined,
      riding: exercises
        ? {
            landings: [-5, 5].map((pitch) => landing(spec, aids, pitch)),
            linked: [-1, 1].map((sign) => rideBends(spec, aids, 'linked', sign)),
            exits: spec.style === 'dirtBike' ? [rideBends(spec, aids, 'power'), rideBends(spec, aids, 'coast')] : undefined,
          }
        : undefined,
      ...quickFigures(q),
      frontAtLimit: round(circle.frontAtLimit),
      rearAtLimit: round(circle.rearAtLimit),
      betaAtLimit: round(circle.betaAtLimit),
      end: circle.end,
      radius: round(circle.radius),
      fullLock: round(fullLock(spec, aids, testSpeed(spec))),
      rating: round(ratingAt(spec, testSpeed(spec))),
      stepSpeed: round(step.speed),
      stepG: round(step.ay),
      stepBeta: round(step.beta),
      fromKey: round(step.fromKey),
      sensitivity: round(step.sensitivity),
      sine: sine.map((s) => ({
        amplitude: round(s.amplitude),
        ratio1: round(s.ratio1),
        ratio175: round(s.ratio175),
        displacement: round(s.displacement),
        maxBeta: round(s.maxBeta),
      })),
      turns: Object.fromEntries(
        Object.entries(turns).map(([k, t]) => [
          k,
          {
            g: round(t.g),
            settled: t.settled,
            yawRatio: round(t.yawRatio),
            balanceChange: round(t.balanceChange),
            ayChange: round(t.ayChange),
            balanceShift: round(t.balanceChange - circle.gradient * t.ayChange),
            betaChange: round(t.betaChange),
            curvatureRatio: round(t.curvatureRatio),
            ...(spec.physical && {
              pathCurvatureRatio: t.pathCurvatureRatio === null ? null : round(t.pathCurvatureRatio),
              exitSpeed: round(t.exitSpeed),
            }),
            ax: round(t.ax),
            maxBeta: round(t.maxBeta),
          },
        ]),
      ),
      lane: { kmh: lane.kmh, driver: lane.driver },
      hills: hill.map(({ h, r }) => ({
        label: h.label,
        minUp: bike ? round(r.minUp) : undefined,
        distance: round(r.distance),
        maxBeta: round(r.maxBeta),
        rmsBeta: round(r.rmsBeta),
        maxYaw: round(r.maxYaw),
        drift: round(r.drift),
        airTime: round(r.airTime),
        stopped: r.stopped,
      })),
      trails: trail.map(({ d, speed, r }) => ({
        label: d.label,
        speed,
        ...(bike && {
          edge: d.edge,
          elapsed: round(r.elapsed),
          meanSpeed: round(r.meanSpeed),
          progress: round(r.progress),
          clean: r.finished && r.maxBeta <= 30 && r.drift <= 6 && r.progress >= 0.8 * speed,
          slide: slideTrace(r.samples),
          noBrake: withoutBraking(d.points, speed),
        }),
        maxBeta: round(r.maxBeta),
        rmsBeta: round(r.rmsBeta),
        sliding: round(r.sliding),
        maxYaw: round(r.maxYaw),
        drift: round(r.drift),
        airTime: round(r.airTime),
        finished: r.finished,
      })),
      descents: descent.map(({ h, r }) => ({
        label: h.label,
        meanSpeed: bike ? round(mean(r.samples.filter((s) => s.t > 2).map((s) => s.speed))) : undefined,
        maxBeta: round(r.maxBeta),
        rmsBeta: round(r.rmsBeta),
        maxYaw: round(r.maxYaw),
        rmsYaw: round(r.rmsYaw),
        drift: round(r.drift),
        airTime: round(r.airTime),
      })),
    },
    traces: {
      /** Lateral g, front-minus-rear slip (deg), tail-out sideslip (deg), road wheel (deg). */
      circle: thin(circle.samples, 30, (s) => [s.ay, deg * (s.slipFront - s.slipRear), -deg * s.beta, deg * s.roadWheel]),
      /** Seconds from the step, road wheel and yaw rate as shares of their steady values. */
      step: thin(
        step.samples.filter((s) => s.t > t0 - 0.2 && s.t < t0 + 2.5),
        2,
        (s) => [s.t - t0, s.roadWheel / (step.handwheel * spec.steer), s.yaw / (step.yawGain * step.handwheel * spec.steer)],
      ),
      /** Seconds, handwheel (deg), yaw rate (deg/s): the largest sine with dwell. */
      sine: thin(sine[3].samples, 3, (s) => [s.t - sine[3].t0, deg * s.handwheel, deg * s.yaw]),
      /** Seconds from the change, yaw rate as a share of before. */
      turns: Object.fromEntries(
        Object.entries(turns).map(([k, t]) => {
          const tc = t.samples[0].t + 1;
          const yaw0 = t.samples.filter((s) => s.t < tc).reduce((a, s) => a + s.yaw, 0) / t.samples.filter((s) => s.t < tc).length;
          return [k, thin(t.samples, 3, (s) => [s.t - tc, s.yaw / yaw0, -deg * s.beta])];
        }),
      ),
      /** Seconds, sideslip (deg), yaw rate (deg/s): holding speed down the faceted dirt. */
      descent: thin(descent[1].r.samples, 3, (s) => [s.t, deg * s.beta, deg * s.yaw]),
    },
  };
}

/** Everything for one vehicle. */
export function benchVehicle(key: string, spec: CarSpec, trails?: Trails) {
  const ride = trails && ridesTrails(key, spec) ? trails : undefined;
  const physical = mode(spec, physicalAids(), undefined, ride);
  const physicalBare = mode(spec, physicalRaw(), physical.figures.turns.liftOff.g ?? undefined, ride);
  const fine = {
    physical: quickFigures(quick(spec, physicalAids(), 1 / 240)),
    physicalRaw: quickFigures(quick(spec, physicalRaw(), 1 / 240)),
  };
  return {
    key,
    calibration: calibration(key, spec),
    name: spec.name,
    group: groupOf(key, spec),
    drive: spec.drive,
    spec: {
      mass: spec.mass,
      power: spec.power,
      wheelbase: spec.wheelbase,
      track: spec.track,
      cgHeight: spec.cgHeight,
      cgBehind: spec.cgBehind,
      frontWeight: round((spec.wheelbase / 2 - spec.cgBehind) / spec.wheelbase),
      grip: spec.grip,
      cornering: spec.cornering,
      springHz: spec.springHz,
      damping: spec.damping,
      steer: round(spec.steer * deg),
      topSpeed: spec.topSpeed,
      offroadGrip: spec.offroadGrip ?? 1,
    },
    physicalTextbook: round(physicalGradient(spec)),
    physical,
    physicalRaw: physicalBare,
    fine,
  };
}
