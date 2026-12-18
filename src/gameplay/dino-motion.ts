// How the dinosaurs move (specs/45-mesozoic-mountain.md#dinosaurs): a walking gait whose
// planted feet stay where they are on the ground, and each state's own carriage. Pure, so the
// renderer and the tests share it. Angles are degrees in each part's frame, as PlayCanvas
// takes them: a positive turn about x lifts what's ahead (−z).
import { dinoModel, type DinoLeg, type DinoModel } from '../world/models/dinosaurs';
import { predatorRules } from './predators';
import { hash01 } from '../net/objects';

export { dinoModel };

/** The running jaw motion and the audio calls share the state clock and period. */
export const rexCalls = { hunt: 4, chase: 7 } as const;

/**
 * What a dinosaur's pose is made from, the same on every device (docs/object-model-design.md):
 * its walked distance and seconds in its state as its owner keeps them, and its breathing on
 * the shared clock `now`, set apart from the others by its id.
 */
export function dinoPoseInputs(d: { id: number; state: string; speed: number; distance: number; since: number }, now: number, out: DinoMotion = { state: '', speed: 0, distance: 0, time: 0 }): DinoMotion {
  out.state = d.state;
  out.speed = d.speed;
  out.distance = d.distance;
  out.time = now + hash01(`dino:${d.id}`, 0) * 20;
  out.since = d.since;
  out.ground = undefined;
  out.biteAge = undefined;
  return out;
}

export interface DinoMotion {
  state: string;
  /** Forward speed, m/s, and how far it has walked, m (the gait's phase). */
  speed: number;
  distance: number;
  /** Seconds, running on, for breathing and the like; `since` seconds into the state. */
  time: number;
  since?: number;
  /** Seconds since the same bite event that plays the crunch on this device. */
  biteAge?: number;
  /** Height relative to the feet, in unscaled local coordinates. */
  ground?: (x: number, z: number) => number;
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
 * Solve a leg in the vertical plane. Pin the ankle along the stride, and put the
 * lowest edge of the foot on the floor. Since the foot is part of the shin it rolls
 * from toe to heel as the shin turns. Solve for the shin's horizontal reach on the
 * leg’s natural bending branch. Bisection avoids an unstable derivative at that change of edge.
 */
function plantLeg(leg: DinoLeg, drop: number, z: number, pitch: number, joints: DinoPose['joints']) {
  const thigh = Math.hypot(leg.knee[1], leg.knee[2]);
  const shin = Math.hypot(leg.foot[1], leg.foot[2]);
  const sole = leg.sole;
  let lo = z * shin / (thigh + shin);
  // Forelegs bend the other way, so search toward a negative reach.
  let hi = leg.knee[2] > 0 ? Math.max(-shin, z - thigh) : Math.min(shin, z + thigh);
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

function finishPose(out: DinoPose, height: number, pitch: number) {
  out.height = height;
  out.pitch = pitch;
  return out;
}

/** A live actor can reuse its own pose storage for this model. Omit it for independent snapshots. */
export function dinoPose(model: DinoModel, m: DinoMotion, out: DinoPose = { height: 0, pitch: 0, joints: {}, planted: [] }): DinoPose {
  const { joints, planted } = out;
  for (const p of model.parts) {
    const a = joints[p.name] ??= [0, 0, 0];
    a[0] = a[1] = a[2] = 0;
  }
  planted.length = model.legs.length;
  planted.fill(true);
  const set = (name: string, x: number, y = 0, z = 0) => {
    const a = joints[name];
    if (!a) return;
    a[0] = x;
    a[1] = y;
    a[2] = z;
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
    return finishPose(out, height + Math.sin(t * 0.9) * 0.03, pitch);
  }

  const airborne = model.species === 'ptero' && ['fly', 'circle', 'dive', 'flee', 'carry'].includes(m.state);
  if (model.species === 'ptero' || model.species === 'mosa') {
    if (airborne) {
      // Wings beating as it circles, folded back to dive, and laboring when it carries someone
      // or makes off.
      const hard = m.state === 'carry' || m.state === 'flee';
      const dive = m.state === 'dive' ? smooth(Math.min(1, since / 0.36)) : 0;
      const glide = smooth(Math.max(0, Math.sin(t * 0.72)));
      const beat = (1 - dive) * (hard ? Math.sin(t * 9) * 34 : Math.sin(t * 3.5) * (22 - glide * 20) + glide * 5);
      set('wingl', 0, 38 * dive, -beat);
      set('wingr', 0, -38 * dive, beat);
      model.legs.forEach((leg, i) => {
        planted[i] = false;
        const reach = m.state === 'carry' ? 1 : dive;
        set(leg.upper, -70 + 62 * reach);
        set(leg.lower, 30 - 24 * reach);
      });
      set('neck1', 6 - 26 * dive);
      return finishPose(out, height, -28 * dive);
    }
    if (model.species === 'mosa') {
      // Swimming: the tail sweeping side to side, paddles stroking.
      // Whole cycles per eight-stride wrap, so neither the tail nor the paddles snap back.
      const cycle = (m.distance / (8 * model.stride)) * 2 * Math.PI;
      const stroke = cycle * 7 + t;
      const paddle = cycle * 5 + t * 0.8;
      set('tail1', 0, Math.sin(stroke) * 16);
      set('tail2', 0, Math.sin(stroke - 1.1) * 26);
      for (const [fin, side] of [['finfl', -1], ['finfr', 1], ['finbl', -1], ['finbr', 1]] as const) set(fin, 0, 0, side * Math.sin(paddle - (fin.startsWith('finb') ? 0.85 : 0)) * 18);
      if (m.state === 'hold') {
        const breach = smooth(Math.min(1, since / 0.44)) * smooth(Math.min(1, Math.max(0, (1.85 - since) / 1.12)));
        set('head', 8 * breach, Math.sin(since * 8) * 13 * breach);
        set('jaw', -18 - 6 * breach);
        return finishPose(out, height + 1.05 * breach, 9 * breach);
      }
      const biting = m.state === 'hunt';
      set('head', biting ? 10 : 0);
      set('jaw', biting ? -24 - Math.sin(t * 6) * 8 : -2);
      return finishPose(out, height, 0);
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
  const start = smooth(Math.min(1, Math.max(0, (m.speed - 0.1) / Math.min(0.7, model.hip * 0.6))));
  const bound = rex ? smooth(Math.min(1, Math.max(0, (m.speed / model.stride - dinoGait.runStrides) * 2))) : 0;
  if (m.state === 'hunt' || m.state === 'chase') pitch = -3;
  if (m.state === 'charge') pitch = -4;
  const spring = m.state === 'lunge' ? smooth(Math.min(1, since / 0.14)) : 0;
  if (m.state === 'lunge') pitch = 6 * spring * (1 - smooth(Math.min(1, Math.max(0, (since - 0.14) / 0.22))));
  if (m.state === 'stalk') height -= model.hip * (0.18 - 0.06 * start);
  else if (m.state === 'lunge') height -= model.hip * (0.14 - 0.075 * spring);
  else if (!rex) height -= start * model.hip * 0.065;
  // Lower the hips as the stride lengthens, including in flight. Previously the
  // reach correction vanished on toe-off, lifting the body up to 87 cm in one frame.
  if (moving && rex && model.bound) height -= start * 0.36 * (duty * stride / model.bound.reach) ** 2;
  const rise = moving && run && model.bound && model.legs.length === 2 ? bound * bounce(model, m, stride, duty) : 0;
  // Solve from the final torso height, including its breath and the pitch of a charge.
  height += Math.sin(t * 1.4) * Math.min(model.hip * 0.01, 0.015);
  const stamp = m.state === 'warn' ? Math.max(0, Math.sin(t * 9)) ** 2 : 0;
  if (moving || pitch || m.state === 'stalk' || stamp || m.ground) {
    const sin = Math.sin(pitch / deg), cos = Math.cos(pitch / deg);
    for (let i = 0; i < model.legs.length; i++) {
      const leg = model.legs[i];
      const p = fract(m.distance / model.stride + leg.phase);
      let z = 0, lift = 0;
      if (moving && p < duty) z = -(duty * stride) / 2 + p * stride;
      else if (moving) {
        const s = (p - duty) / (1 - duty);
        z = (duty * stride) / 2 - smooth(s) * duty * stride;
        lift = Math.sin(Math.PI * s);
        planted[i] = false;
      }
      const hip = model.parts.find(part => part.name === leg.upper)!.pivot;
      const drop = height + Math.min(0, rise) + (hip[1] * cos - hip[2] * sin);
      let clearance = start * lift * (rex ? 0.32 + bound * 0.36 : model.hip * (run ? 0.16 : 0.095));
      if (stamp && i === 0) {
        clearance += stamp * 0.31;
        planted[i] = false;
      }
      const reach = leg.knee[2] + leg.foot[2] + z * start;
      if (m.ground) {
        const grade = m.ground(hip[0], hip[1] * sin + hip[2] * cos + reach);
        clearance += Math.min(model.hip * 0.19, Math.max(-model.hip * 0.13, grade));
      }
      plantLeg(leg, drop - clearance, reach, pitch, joints);
    }
  }
  height += rise;

  const phase = (m.distance / model.stride) * Math.PI * 2;
  const idle = Math.sin(t * 0.7) * 0.6;
  const sway = moving ? idle * (1 - start) + Math.sin(phase) * start : idle;
  set('tail1', 0, sway * 7);
  set('tail2', 0, (moving ? idle * (1 - start) + Math.sin(phase - Math.PI / 4) * start : sway) * 10);
  set('neck1', Math.sin(t * 0.8) * 1.5);

  const [n1, n2, h] = model.graze;
  const ease = (seconds: number) => smooth(Math.max(0, Math.min(1, since / seconds)));
  switch (m.state) {
    case 'stomp':
    case 'rear': {
      const rear = m.state === 'rear';
      const phase = Math.min(1, since / (rear ? 0.9 : 0.36));
      const lift = Math.sin(Math.PI * phase ** 1.6);
      pitch += (rear ? 24 : 4) * lift;
      height += (rear ? 0.86 : 0.04) * lift;
      set('neck1', (rear ? -16 : 9) * lift);
      model.legs.forEach((leg, i) => {
        if (i > (rear ? 1 : 0)) return;
        set(leg.upper, 48 * lift);
        set(leg.lower, -70 * lift);
        planted[i] = !lift;
      });
      break;
    }
    case 'chomp': {
      const down = Math.sin(Math.PI * Math.min(1, since / 0.82));
      const long = model.species === 'brachio';
      set('neck1', (long ? -63 : n1 - 9) * down);
      set('neck2', (long ? -23 : n2) * down);
      set('head', (long ? 45 : h - 8) * down);
      set('jaw', -37 * Math.sin(Math.PI * Math.min(1, since / 0.38)));
      pitch -= (long ? 8 : 6) * down;
      break;
    }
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
      if (rex) {
        // Lift to acquire the target, lower the muzzle and hold the gaze.
        const focus = ease(0.18);
        const settle = smooth(Math.min(1, Math.max(0, (since - 0.18) / 0.55)));
        set('neck1', 11 * focus - 16 * settle);
        set('head', -8 * focus + 10 * settle, Math.sin(t * 1.3) * (8 - 6 * settle));
        set('jaw', -3 - 4 * (1 - settle));
        set('tail1', 4 * focus - 6 * settle, sway * 4);
        break;
      }
      set('neck1', 8);
      if (model.species === 'compy') {
        const turn = smooth(Math.min(1, fract(t * 2.4) * 3.5));
        const side = Math.floor(t * 2.4) % 2 ? -1 : 1;
        set('head', -4, side * (turn * 2 - 1) * 24, side * (turn * 2 - 1) * 6);
      } else set('head', -4, Math.sin(t * 1.3) * 12);
      break;
    case 'call':
      set('neck1', 14 * ease(0.4));
      set('head', 24 * ease(0.4) + Math.sin(t * 18) * 2);
      break;
    case 'eat': {
      if (rex) {
        // Remain over the meal. Only a real bite event closes the jaws.
        set('neck1', -42 + Math.sin(t * 2) * 2);
        set('head', -14 + Math.sin(t * 3) * 2);
        set('jaw', -12 + Math.sin(t * 4) * 2);
        break;
      }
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
      if (rex) {
        // Two loads per stride. Counter-rotate the head to keep the eyes
        // trained ahead. The neck leads the call and the jaw follows.
        const call = since % rexCalls[m.state];
        const ramp = (delay: number, length: number) => smooth(Math.max(0, Math.min(1, (call - delay) / length)));
        const strength = m.state === 'chase' ? 1 : 0.52;
        const lift = strength * (ramp(0, 0.28) - ramp(0.64, 0.64));
        const gape = strength * (ramp(0.07, 0.23) - ramp(0.59, 0.53));
        const load = 3.6 * start * Math.sin(2 * phase - 0.5);
        set('neck1', -14 + load + 14 * lift, -1.8 * sway);
        set('head', 8 - load * 0.78 + 9 * gape, 1.8 * sway, 2 * sway);
        set('jaw', -12 - 3 * Math.sin(2 * phase - 0.9) * start - 26 * gape);
        set('tail1', 6 * lift - load * 0.6, 7 * sway);
        break;
      }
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
    case 'hold': {
      // The player's grab runs on the herd's clock, separate from prey bite events.
      const ramp = (start: number, duration: number) => smooth(Math.min(1, Math.max(0, (since - start) / duration)));
      const until = predatorRules.rex.hold;
      const lift = ramp(0.08, 0.48);
      const shake = ramp(0.46, 0.24) - ramp(until - 0.64, 0.4);
      const close = ramp(until - 0.18, 0.18);
      const sweep = Math.sin(since * 11) * shake;
      set('neck1', -34 + 50 * lift - 14 * close, 5 * sweep);
      set('head', -14 + 17 * lift, 18 * sweep, 10 * Math.sin(since * 11 - 0.7) * shake);
      set('jaw', -35 + 12 * lift + 19 * close - 4 * Math.abs(sweep));
      set('tail1', -6 + 11 * lift, -7 * sweep);
      break;
    }
    case 'stalk':
      // Low and creeping, head forward; stood still, staring, its head barely moving.
      set('neck1', -22);
      // Settle from a brief head cant into a narrow tracking motion.
      set('head', 18, Math.sin(t * 1.7) * (2 + 2 * start), Math.max(0, Math.sin(t * 0.9)) * 10 * (1 - start));
      set('jaw', -6);
      break;
    case 'lunge': {
      // The base balances the launch and the tip follows through on landing.
      const whip = (delay: number) => {
        const f = Math.max(0, Math.min(1, (since - delay) / 0.36));
        return Math.sin(f * Math.PI) ** 2;
      };
      if (model.species === 'raptor') {
        joints.tail1[0] = 11 * whip(0);
        joints.tail2[0] = -9 * whip(0.08);
      }
      set('neck1', -22 + 12 * spring);
      set('head', 18 - 4 * spring);
      set('jaw', -6 - 32 * spring);
      break;
    }
    case 'charge':
      set('neck1', -24);
      set('head', -18);
      break;
    case 'warn':
      // Head down, a forefoot stamping.
      set('neck1', -22);
      set('head', -14 + Math.sin(t * 9) * 4);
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
  if (rex && m.biteAge !== undefined && m.biteAge >= 0 && m.biteAge < 0.5) {
    const age = m.biteAge;
    const release = smooth(Math.min(1, Math.max(0, (age - 0.06) / 0.16)));
    const recover = smooth(Math.min(1, Math.max(0, (age - 0.22) / 0.28)));
    set('jaw', -26 * release * (1 - recover) + joints.jaw[0] * recover);
    set('neck1', (-38 + 12 * release) * (1 - recover) + joints.neck1[0] * recover);
    set('head', -10 * (1 - recover) + joints.head[0] * recover);
  }
  return finishPose(out, height, pitch);
}

// Seconds to respond, then local degrees of deflection at the root and tip at
// one radian per second. A raptor keeps its balancing rod much straighter.
const response = {
  rex: [0.18, 12, 10], raptor: [0.08, 9, 4], compy: [0.06, 12, 16],
  brachio: [0.29, 10, 13], trike: [0.13, 6, 4], stego: [0.23, 9, 10],
  parasaur: [0.14, 9, 8], mosa: [0.16, 9, 12],
} as const;

/** Per visible animal. Layer inertia on the stride without feeding it back to simulation. */
export class TailBalance {
  private last = -Infinity;
  private yaw = 0;
  private speed = 0;
  private root = 0;
  private tip = 0;
  private lift = 0;

  apply(species: DinoModel['species'], now: number, yaw: number, speed: number, pose: DinoPose) {
    if (species === 'ptero') return;
    const dt = now - this.last;
    const [lag, base, end] = response[species];
    if (dt > 0.35 || dt < 0) {
      this.root = this.tip = this.lift = 0;
    } else if (dt > 0) {
      const angle = yaw - this.yaw;
      const turn = Math.atan2(Math.sin(angle), Math.cos(angle)) / dt;
      const ease = 1 - Math.exp(-dt / lag);
      const previous = this.root;
      this.root += (Math.max(-1.5, Math.min(1.5, -turn)) - this.root) * ease;
      this.tip += ((previous + this.root) / 2 - this.tip) * ease;
      this.lift += (Math.max(-4, Math.min(4, (speed - this.speed) / dt)) - this.lift) * ease;
    }
    this.last = now;
    this.yaw = yaw;
    this.speed = speed;
    pose.joints.tail1[1] += base * this.root;
    pose.joints.tail2[1] += end * this.tip;
    pose.joints.tail1[0] += this.lift;
  }
}
