// How the dinosaurs move (specs/45-mesozoic-mountain.md#dinosaurs): a walking gait whose
// planted feet stay where they are on the ground, and each state's own carriage. Pure, so the
// renderer and the tests share it. Angles are degrees in each part's frame, as PlayCanvas
// takes them: a positive turn about x lifts what's ahead (−z).
import { dinoModel, type DinoLeg, type DinoModel } from '../world/models/dinosaurs';
import { hash01 } from '../net/objects';

export { dinoModel };

/**
 * What a dinosaur's pose is made from, the same on every device (docs/object-model-design.md):
 * its walked distance and seconds in its state as its owner keeps them, and its breathing on
 * the shared clock `now`, set apart from the others by its id.
 */
export function dinoPoseInputs(d: { id: number; state: string; speed: number; distance: number; since: number }, now: number): DinoMotion {
  return { state: d.state, speed: d.speed, distance: d.distance, time: now + hash01(`dino:${d.id}`, 0) * 20, since: d.since };
}

export interface DinoMotion {
  state: string;
  /** Forward speed, m/s, and how far it has walked, m (the gait's phase). */
  speed: number;
  distance: number;
  /** Seconds, running on, for breathing and the like; `since` seconds into the state. */
  time: number;
  since?: number;
}

export interface DinoPose {
  /** The body joint's height and pitch (degrees). */
  height: number;
  pitch: number;
  /** Each joint's turn, degrees about x, y and z. */
  joints: Record<string, [number, number, number]>;
  /** Which legs are bearing weight. */
  planted: boolean[];
}

export const dinoGait = {
  /** The share of the stride each foot is down, walking and running. */
  walk: 0.65,
  run: 0.45,
  /** Faster than this many strides a second, it runs. */
  runStrides: 1.6,
};

/** Whether it runs at `speed`: faster than `runStrides` walking strides a second. */
export function running(model: DinoModel, speed: number) {
  return speed / model.stride > dinoGait.runStrides;
}

/**
 * Its stride at `speed`, m: walking, or a longer running one past `runStrides` a second. A heavy
 * runner (`bound`) lengthens it smoothly instead, so its steps quicken only a little as it speeds up.
 */
export function gaitStride(model: DinoModel, speed: number) {
  const b = model.bound;
  if (!b) return running(model, speed) ? model.stride * (model.run ?? 1.6) : model.stride;
  const [slow, fast] = b.steps;
  if ((120 * speed) / model.stride <= slow) return model.stride;
  const from = (slow * model.stride) / 120;
  const t = Math.min(1, (speed - from) / Math.max(1e-6, b.full - from));
  return (120 * speed) / (slow + (fast - slow) * t);
}

/** Its footfalls a minute at `speed`, m/s: two to a stride. */
export function stepsPerMinute(model: DinoModel, speed: number) {
  return (120 * speed) / gaitStride(model, speed);
}

/**
 * How far along its gait `metres` walked at `speed` take it. Its gait (a dinosaur's `distance`)
 * counts walking strides, so a stride is the same length of it at any speed: the legs keep their
 * place in the stride as it speeds up or slows, and no step is skipped or doubled.
 */
export function gaitAdvance(model: DinoModel, speed: number, metres: number) {
  return (metres * model.stride) / gaitStride(model, speed);
}

/**
 * How many of its feet plant (the moment each comes down, as drawn) as its gait goes from
 * `from` to `to` (specs/45-mesozoic-mountain.md#footfalls). The gait wraps at 8 strides.
 */
export function footfalls(model: DinoModel, from: number, to: number, speed: number) {
  if (speed <= 0.1) return 0;
  const end = to < from ? to + 8 * model.stride : to;
  return model.legs.reduce((n, leg) => n + Math.floor(end / model.stride + leg.phase) - Math.floor(from / model.stride + leg.phase), 0);
}

const deg = 180 / Math.PI;
const fract = (v: number) => v - Math.floor(v);
const smooth = (t: number) => t * t * (3 - 2 * t);

/** The hip's turn that puts the leg's foot `z` back from where it stands at rest. */
function swingAngle(leg: DinoLeg, z: number) {
  const y = leg.knee[1] + leg.foot[1],
    rest = leg.knee[2] + leg.foot[2];
  const r = Math.hypot(y, rest);
  return Math.atan2(y, rest) + Math.acos(Math.max(-1, Math.min(1, (rest + z) / r)));
}

const turned = (v: readonly number[], a: number) => ({ y: v[1] * Math.cos(a) - v[2] * Math.sin(a), z: v[1] * Math.sin(a) + v[2] * Math.cos(a) });

/** Where a leg's foot is in the model's frame for `pose` (body pitch aside). */
export function footAt(model: DinoModel, leg: DinoLeg, pose: DinoPose) {
  const hip = model.parts.find((p) => p.name === leg.upper)!.pivot;
  const upper = pose.joints[leg.upper][0] / deg,
    lower = upper + pose.joints[leg.lower][0] / deg;
  const knee = turned(leg.knee, upper),
    foot = turned(leg.foot, lower);
  return { x: hip[0], y: pose.height + hip[1] + knee.y + foot.y, z: hip[2] + knee.z + foot.z };
}

/**
 * A bounding biped's rise and fall (its two feet half a stride apart): up through the air between
 * footfalls as far as it would fly (never past 0.6 m), and down onto each foot as it lands, heavily.
 */
function bounce(model: DinoModel, m: DinoMotion, stride: number, duty: number) {
  const flight = 0.5 - duty;
  if (flight <= 0) return 0;
  const T = (flight * stride) / m.speed;
  const rise = Math.min(0.6, (9.8 * T * T) / 8);
  let since = Infinity,
    down = -1;
  for (const leg of model.legs) {
    const p = fract(m.distance / model.stride + leg.phase);
    if (p < duty) down = p / duty;
    else since = Math.min(since, p - duty);
  }
  if (down >= 0) return -0.5 * rise * Math.sin(Math.PI * down);
  return rise * Math.sin(Math.PI * Math.min(1, since / flight));
}

/**
 * Solve a rex leg in the vertical plane. Pin the ankle along the stride, and put the
 * lowest edge of the foot on the floor. Since the foot is part of the shin it rolls
 * from toe to heel as the shin turns. Solve for the shin's horizontal reach on the
 * knee-forward branch. Bisection avoids an unstable derivative at that change of edge.
 */
function rexLeg(leg: DinoLeg, drop: number, z: number, pitch: number, joints: DinoPose['joints']) {
  const thigh = Math.hypot(leg.knee[1], leg.knee[2]);
  const shin = Math.hypot(leg.foot[1], leg.foot[2]);
  const sole = leg.sole;
  let lo = z * shin / (thigh + shin);
  let hi = Math.min(shin, z + thigh);
  for (let i = 0; i < 12; i++) {
    const reach = (lo + hi) / 2;
    const down = Math.sqrt(Math.max(0, shin * shin - reach * reach));
    const sin = (leg.foot[1] * reach + leg.foot[2] * down) / (shin * shin);
    const cos = (-leg.foot[1] * down + leg.foot[2] * reach) / (shin * shin);
    const floor = sole.drop * cos + (sin < 0 ? -sole.toe : sole.heel) * sin;
    const depth = Math.sqrt(Math.max(0, thigh * thigh - (z - reach) ** 2)) + down + floor;
    if (depth > drop) lo = reach;
    else hi = reach;
  }
  const reach = (lo + hi) / 2;
  const angle = (s: number) => Math.asin(Math.min(1, Math.max(-1, s)));
  const upper = angle(leg.knee[2] / thigh) - angle((z - reach) / thigh);
  const lower = angle(leg.foot[2] / shin) - angle(reach / shin);
  joints[leg.upper][0] = upper * deg - pitch;
  joints[leg.lower][0] = (lower - upper) * deg;
}

export function dinoPose(model: DinoModel, m: DinoMotion): DinoPose {
  const joints: DinoPose['joints'] = {};
  for (const p of model.parts) joints[p.name] = [0, 0, 0];
  const planted = model.legs.map(() => true);
  const set = (name: string, x: number, y = 0, z = 0) => {
    if (joints[name]) joints[name] = [x, y, z];
  };
  const since = m.since ?? m.time;
  const t = m.time;
  let height = model.hip;
  let pitch = 0;

  if (m.state === 'asleep') {
    // Down on its belly, legs folded, head on the ground.
    height = Math.min(model.girth * 0.92, model.hip * 0.5);
    model.legs.forEach((leg, i) => {
      planted[i] = false;
      const fore = leg.upper.startsWith('f');
      set(leg.upper, fore ? 78 : -72);
      set(leg.lower, fore ? -140 : 135);
    });
    set('neck1', model.species === 'brachio' ? -55 : -18 + Math.sin(t * 0.9) * 1.5);
    set('neck2', model.species === 'brachio' ? -22 : 0);
    set('head', model.species === 'brachio' ? 60 : 12);
    set('tail1', -4, 18);
    set('tail2', 2, 25);
    return { height: height + Math.sin(t * 0.9) * 0.03, pitch, joints, planted };
  }

  const airborne = model.species === 'ptero' && ['fly', 'circle', 'dive', 'flee', 'carry'].includes(m.state);
  if (model.species === 'ptero' || model.species === 'mosa') {
    if (airborne) {
      // Wings beating as it circles, folded back to dive, and laboring when it carries someone
      // or makes off.
      const hard = m.state === 'carry' || m.state === 'flee';
      const beat = m.state === 'dive' ? 0 : Math.sin(t * (hard ? 9 : 3.5)) * (hard ? 34 : 22);
      set('wingl', 0, m.state === 'dive' ? 38 : 0, -beat);
      set('wingr', 0, m.state === 'dive' ? -38 : 0, beat);
      model.legs.forEach((leg, i) => {
        planted[i] = false;
        set(leg.upper, -70);
        set(leg.lower, 30);
      });
      set('neck1', m.state === 'dive' ? -20 : 6);
      return { height, pitch: m.state === 'dive' ? -28 : 0, joints, planted };
    }
    if (model.species === 'mosa') {
      // Swimming: the tail sweeping side to side, paddles stroking.
      // Whole cycles per eight-stride wrap, so neither the tail nor the paddles snap back.
      const cycle = (m.distance / (8 * model.stride)) * 2 * Math.PI;
      const stroke = cycle * 7 + t;
      const paddle = Math.sin(cycle * 5 + t * 0.8) * 18;
      set('tail1', 0, Math.sin(stroke) * 16);
      set('tail2', 0, Math.sin(stroke - 1.1) * 26);
      for (const [fin, side] of [['finfl', -1], ['finfr', 1], ['finbl', -1], ['finbr', 1]] as const) set(fin, 0, 0, side * paddle);
      const biting = m.state === 'hold' || m.state === 'hunt';
      set('head', biting ? 10 : 0, m.state === 'hold' ? Math.sin(t * 12) * 18 : 0);
      set('jaw', biting ? -24 - Math.sin(t * 6) * 8 : -2);
      return { height, pitch: 0, joints, planted };
    }
    // Grounded, a pteranodon folds its wings up.
    set('wingl', 0, 0, -62);
    set('wingr', 0, 0, 62);
  }

  const moving = m.speed > 0.1;
  const run = running(model, m.speed);
  const stride = gaitStride(model, m.speed);
  // A heavy runner's foot is down only as far as its leg reaches; the rest of the stride it's in the air.
  const duty = Math.min(run ? dinoGait.run : dinoGait.walk, model.bound ? model.bound.reach / stride : 1);
  const rex = model.species === 'rex';
  const start = rex ? smooth(Math.min(1, Math.max(0, (m.speed - 0.1) / 0.7))) : 1;
  const bound = rex ? smooth(Math.min(1, Math.max(0, (m.speed / model.stride - dinoGait.runStrides) * 2))) : 0;
  if (m.state === 'hunt' || m.state === 'chase') pitch = -3;
  // Lower the hips as the stride lengthens, including in flight. Previously the
  // reach correction vanished on toe-off, lifting the body up to 87 cm in one frame.
  if (moving && rex && model.bound) height -= start * 0.36 * (duty * stride / model.bound.reach) ** 2;
  const rise = moving && run && model.bound && model.legs.length === 2 ? bound * bounce(model, m, stride, duty) : 0;
  const swing = 42;
  let sunk = 0,
    bearing = 0;
  if (moving)
    model.legs.forEach((leg, i) => {
      const p = fract(m.distance / model.stride + leg.phase);
      let z: number,
        lift = 0;
      if (p < duty) z = -(duty * stride) / 2 + p * stride;
      else {
        const s = (p - duty) / (1 - duty);
        z = (duty * stride) / 2 - smooth(s) * duty * stride;
        lift = Math.sin(Math.PI * s);
        planted[i] = false;
      }
      if (rex) {
        const hip = model.parts.find(p => p.name === leg.upper)!.pivot;
        const drop = height + Math.min(0, rise) + turned(hip, pitch / deg).y;
        rexLeg(leg, drop - start * lift * (0.32 + bound * 0.36), leg.knee[2] + leg.foot[2] + z * start, pitch, joints);
        return;
      }
      const a = swingAngle(leg, z);
      set(leg.upper, a * deg);
      set(leg.lower, -lift * swing);
      if (planted[i]) {
        // A turned leg reaches less far down: the body sinks to keep the foot on the ground.
        const y = leg.knee[1] + leg.foot[1];
        sunk += turned([0, y, leg.knee[2] + leg.foot[2]], a).y - y;
        bearing++;
      }
    });
  if (bearing) height -= sunk / bearing;
  height += rise;

  // Breathing, and the tail and head swaying as it goes.
  height += Math.sin(t * 1.4) * 0.015;
  const phase = (m.distance / model.stride) * Math.PI * 2;
  const idle = Math.sin(t * 0.7) * 0.6;
  const sway = moving ? idle * (1 - start) + Math.sin(phase) * start : idle;
  set('tail1', 0, sway * 7);
  set('tail2', 0, (moving && rex ? idle * (1 - start) + Math.sin(phase - Math.PI / 4) * start : sway) * 10);
  set('neck1', Math.sin(t * 0.8) * 1.5);

  const [n1, n2, h] = model.graze;
  const ease = (seconds: number) => smooth(Math.max(0, Math.min(1, since / seconds)));
  switch (m.state) {
    case 'graze': {
      // Down to eat, with a little tearing at it; now and then up to look round.
      const down = smooth(Math.max(0, Math.min(1, 0.5 + 1.6 * Math.sin(t * 0.35))));
      set('neck1', n1 * down, model.species === 'brachio' ? Math.sin(t * 0.3) * 12 : 0);
      set('neck2', n2 * down, model.species === 'brachio' ? Math.sin(t * 0.3 + 1) * 10 : 0);
      set('head', h * down + Math.sin(t * 5) * 3 * down);
      break;
    }
    case 'alert':
    case 'watch':
      set('neck1', 8);
      set('head', -4, Math.sin(t * 1.3) * 12);
      break;
    case 'call':
      set('neck1', 14 * ease(0.4));
      set('head', 24 * ease(0.4) + Math.sin(t * 18) * 2);
      break;
    case 'eat': {
      // The brachiosaurus brings its head all the way down to whoever's feeding it.
      const e = ease(1.2) * (since > 4 ? smooth(Math.max(0, 5 - since)) : 1);
      const brachio = model.species === 'brachio';
      set('neck1', (brachio ? -68 : n1) * e);
      set('neck2', (brachio ? -40 : n2) * e);
      set('head', (brachio ? 75 : h) * e + Math.sin(t * 7) * 4 * e);
      break;
    }
    case 'hunt':
    case 'chase':
      set('neck1', -14);
      set('head', 8);
      set('jaw', -14 - Math.sin(t * 5) * 6);
      break;
    case 'roar': {
      if (rex) {
        // Brace, lift, then open the jaw. Follow through with the tail and
        // bring the head back down before the end of the stand.
        const ramp = (start: number, duration: number) => smooth(Math.max(0, Math.min(1, (since - start) / duration)));
        const load = ease(0.12) - ramp(0.12, 0.22);
        const lift = ramp(0.12, 0.33) - ramp(1, 0.8);
        const gape = ramp(0.18, 0.28) - ramp(0.94, 0.68);
        set('neck1', 20 * lift - 7 * load);
        set('head', 18 * gape, Math.sin(since * 7) * 5 * lift);
        set('jaw', (-42 + Math.sin(since * 22) * 3) * gape);
        set('tail1', 8 * lift - 3 * load, 7 * sway * (1 - lift));
        break;
      }
      // Head thrown up, jaws wide.
      const e = ease(0.35);
      set('neck1', 20 * e);
      set('head', 18 * e, Math.sin(t * 7) * 5);
      set('jaw', -42 * e + Math.sin(t * 22) * 3);
      set('tail1', 8 * e);
      break;
    }
    case 'hold':
      // Shaking whoever it has.
      set('neck1', 16);
      set('head', 4, Math.sin(t * 11) * 22, Math.sin(t * 8) * 10);
      set('jaw', -16 - Math.abs(Math.sin(t * 5)) * 12);
      break;
    case 'stalk':
      // Low and creeping, head forward; stood still, staring, its head barely moving.
      height -= model.hip * (m.speed > 0.1 ? 0.12 : 0.18);
      set('neck1', -22);
      set('head', 18, m.speed > 0.1 ? Math.sin(t * 1.7) * 14 : Math.sin(t * 0.5) * 4, m.speed > 0.1 ? 0 : Math.max(0, Math.sin(t * 0.9)) * 12);
      set('jaw', -6);
      break;
    case 'lunge':
      set('neck1', -10);
      set('head', 14);
      set('jaw', -38);
      pitch = 6;
      break;
    case 'charge':
      set('neck1', -24);
      set('head', -18);
      pitch = -4;
      break;
    case 'warn':
      // Head down, a forefoot stamping.
      set('neck1', -22);
      set('head', -14 + Math.sin(t * 9) * 4);
      if (model.legs[0]) set(model.legs[0].upper, Math.max(0, Math.sin(t * 9)) * 28);
      break;
    case 'swing': {
      // The tail sweeps out one way and back across.
      const s = Math.sin(Math.min(1, since / 1.2) * Math.PI * 2);
      set('tail1', 6, s * 42);
      set('tail2', 8, s * 55);
      set('neck1', 6, -s * 10);
      break;
    }
    default:
      break;
  }
  return { height, pitch, joints, planted };
}
