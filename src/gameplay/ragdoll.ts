// A jointed rag doll for anyone knocked over: 16 points kept at their distances (Verlet
// integration with position constraints), two rigid blocks for the pelvis and chest that
// bend and twist only so far at the waist, joint limits on the head, elbows, hips and knees,
// friction on the ground, walls and trees, and moving cars that shove it. The renderer turns
// the points back into joint angles for the same jointed people drawn everywhere else.
// See specs/34-ragdolls.md.

import { Quat, V3 } from '../physics/math';
import type { Contact, GroundHit } from '../physics/world';
import { heroLook, personModel } from '../world/models/people';
import { bodyRig, eulerOf, jointFrames, joints, type BodyRig, type Joint, type Skeleton } from './ik';
import type { Pose } from './animation';

export const dollPoints = [
  'pelvis',
  'hipL',
  'hipR',
  'kneeL',
  'kneeR',
  'footL',
  'footR',
  'spine',
  'neck',
  'shoulderL',
  'shoulderR',
  'elbowL',
  'elbowR',
  'handL',
  'handR',
  'head',
] as const;
export type DollPoint = (typeof dollPoints)[number];
const I = Object.fromEntries(dollPoints.map((n, i) => [n, i])) as Record<DollPoint, number>;
const N = dollPoints.length;

export const ragdollRules = {
  gravity: 9.81,
  /** Ground friction: horizontal speed lost per contact, as a share of the speed it lands with plus gravity. */
  friction: 0.8,
  /** A body comes to rest after nothing has moved faster than this (m/s)… */
  stillSpeed: 0.5,
  /** …for this long (s)… */
  stillTime: 0.6,
  /** …or after this long at most. */
  maxTime: 7,
  iterations: 8,
};

/** What a doll touches: the ground under it, and walls and trees. */
export interface DollWorld {
  ground(x: number, z: number, fromY: number): Pick<GroundHit, 'y'>;
  solid(x: number, z: number, radius: number, y0: number, y1: number): Contact | null;
}

/** A moving vehicle's footprint circles and velocity, which shove a doll out of the way. */
export interface DollMover {
  circles: { x: number; z: number; radius: number; y0: number; y1: number }[];
  velocity: V3;
}

/** Hardest landings this step on the pelvis, chest and head, in m/s, for damage. */
export interface DollImpact {
  ground: number;
  wall: number;
}

// ---------------------------------------------------------------------------------------
// Body shapes

const rigs = new Map<number, BodyRig>();
/** The jointed body for a height (cached by 5 cm): children are built with their own proportions. */
export function dollRig(height: number): BodyRig {
  const h = Math.round(height * 20) / 20;
  let rig = rigs.get(h);
  if (!rig) rigs.set(h, (rig = bodyRig(personModel({ ...heroLook, height: h }))));
  return rig;
}

const still = (): Pose => ({ bob: 0, joints: Object.fromEntries(joints.map((j) => [j, [0, 0, 0]])) as Pose['joints'] });

/** The 16 points of a posed body, in the body frame (feet at the origin). */
function bodyPoints(bones: Skeleton, pose: Pose): V3[] {
  const f = jointFrames(bones, pose);
  const at = (j: Joint) => f[j].origin;
  const end = (j: Joint) => f[j].origin.add(f[j].rotation.rotate(bones[j].points[1]));
  return [
    at('torso'),
    at('leftThigh'),
    at('rightThigh'),
    at('leftShin'),
    at('rightShin'),
    end('leftShin'),
    end('rightShin'),
    at('chest'),
    at('head'),
    at('leftUpperArm'),
    at('rightUpperArm'),
    at('leftForearm'),
    at('rightForearm'),
    end('leftForearm'),
    end('rightForearm'),
    end('head'),
  ];
}

interface Link {
  a: number;
  b: number;
  min: number;
  max: number;
}

/** What every doll of one body shares: its rest points, links, weights and sizes. */
interface Shape {
  bones: Skeleton;
  rest: V3[];
  links: Link[];
  /** Inverse masses. */
  w: number[];
  radius: number[];
  /** Thigh length, for the hip's backward limit. */
  thigh: number;
  scale: number;
  pelvisRest: Quat;
  chestRest: Quat;
  /** Rest bone directions in their parent's frame, for limbs and the head. */
  limbRest: Record<'leftUpperArm' | 'rightUpperArm' | 'leftThigh' | 'rightThigh', Quat>;
  headRest: V3;
}

const shapes = new WeakMap<Skeleton, Shape>();
function shapeOf(bones: Skeleton): Shape {
  let s = shapes.get(bones);
  if (s) return s;
  const rest = bodyPoints(bones, still());
  const d = (a: DollPoint, b: DollPoint) => rest[I[a]].sub(rest[I[b]]).length();
  const links: Link[] = [];
  const rigid = (...names: DollPoint[]) => {
    for (let i = 0; i < names.length; i++)
      for (let j = i + 1; j < names.length; j++) links.push({ a: I[names[i]], b: I[names[j]], min: d(names[i], names[j]), max: d(names[i], names[j]) });
  };
  const range = (a: DollPoint, b: DollPoint, lo: number, hi: number) => links.push({ a: I[a], b: I[b], min: lo * d(a, b), max: hi * d(a, b) });
  rigid('pelvis', 'hipL', 'hipR', 'spine');
  rigid('spine', 'neck', 'shoulderL', 'shoulderR');
  rigid('neck', 'head');
  range('head', 'spine', 0.85, 1);
  range('head', 'shoulderL', 0.8, 1.15);
  range('head', 'shoulderR', 0.8, 1.15);
  // The waist bends and twists only so far.
  range('pelvis', 'neck', 0.8, 1.02);
  range('shoulderL', 'hipL', 0.8, 1.08);
  range('shoulderR', 'hipR', 0.8, 1.08);
  range('shoulderL', 'hipR', 0.85, 1.1);
  range('shoulderR', 'hipL', 0.85, 1.1);
  for (const side of ['L', 'R'] as const) {
    rigid(`shoulder${side}`, `elbow${side}`);
    rigid(`elbow${side}`, `hand${side}`);
    range(`shoulder${side}`, `hand${side}`, 0.4, 1);
    rigid(`hip${side}`, `knee${side}`);
    rigid(`knee${side}`, `foot${side}`);
    range(`hip${side}`, `foot${side}`, 0.45, 1);
    // A hip doesn't swing the leg into the chest.
    range(`knee${side}`, 'spine', 0.55, 1.02);
  }
  range('kneeL', 'kneeR', 0.5, 6);
  range('footL', 'footR', 0.4, 8);
  const scale = (rest[I.head].y + 0.1) / 1.75;
  const mass: Record<DollPoint, number> = {
    pelvis: 10,
    hipL: 7,
    hipR: 7,
    kneeL: 4,
    kneeR: 4,
    footL: 3,
    footR: 3,
    spine: 10,
    neck: 6,
    shoulderL: 5,
    shoulderR: 5,
    elbowL: 3,
    elbowR: 3,
    handL: 2,
    handR: 2,
    head: 5,
  };
  const size: Record<DollPoint, number> = {
    pelvis: 0.1,
    hipL: 0.08,
    hipR: 0.08,
    kneeL: 0.06,
    kneeR: 0.06,
    footL: 0.05,
    footR: 0.05,
    spine: 0.11,
    neck: 0.07,
    shoulderL: 0.07,
    shoulderR: 0.07,
    elbowL: 0.05,
    elbowR: 0.05,
    handL: 0.05,
    handR: 0.05,
    head: 0.11,
  };
  const at = (pts: V3[]) => (n: DollPoint) => pts[I[n]];
  const r = at(rest);
  s = {
    bones,
    rest,
    links,
    w: dollPoints.map((n) => 1 / mass[n]),
    radius: dollPoints.map((n) => size[n] * scale),
    thigh: d('hipL', 'kneeL'),
    scale,
    pelvisRest: pelvisFrame(r),
    chestRest: chestFrame(r),
    limbRest: {
      leftUpperArm: limbFrame(r('elbowL').sub(r('shoulderL')), r('handL').sub(r('elbowL')), -1),
      rightUpperArm: limbFrame(r('elbowR').sub(r('shoulderR')), r('handR').sub(r('elbowR')), -1),
      leftThigh: limbFrame(r('kneeL').sub(r('hipL')), r('footL').sub(r('kneeL')), 1),
      rightThigh: limbFrame(r('kneeR').sub(r('hipR')), r('footR').sub(r('kneeR')), 1),
    },
    headRest: r('head').sub(r('neck')).normalize(),
  };
  shapes.set(bones, s);
  return s;
}

/** The pelvis block's turn: x along the hips, y up the spine. */
function pelvisFrame(p: (n: DollPoint) => V3) {
  return basis(p('hipR').sub(p('hipL')), p('spine').sub(p('pelvis')));
}
/** The chest block's turn: x along the shoulders, y up to the neck. */
function chestFrame(p: (n: DollPoint) => V3) {
  return basis(p('shoulderR').sub(p('shoulderL')), p('neck').sub(p('spine')));
}
function basis(across: V3, up: V3) {
  const X = across.normalize();
  const Y = up.reject(X).normalize();
  return Quat.fromBasis(X, Y, X.cross(Y));
}

/**
 * The turn of a limb hanging down along `bone`, with the next segment `next` bent off it:
 * toward local -z for an elbow (`bend` -1), +z for a knee (`bend` 1). A straight limb keeps
 * its twist neutral.
 */
function limbFrame(bone: V3, next: V3, bend: 1 | -1) {
  const u = bone.normalize();
  const Y = u.scale(-1);
  let back = next.normalize().reject(u);
  if (back.length() < 1e-3) back = new V3(0, 0, bend).reject(Y);
  if (back.length() < 1e-6) back = new V3(1, 0, 0).reject(Y).cross(Y);
  const Z = back.normalize().scale(bend);
  return Quat.fromBasis(Y.cross(Z), Y, Z);
}

/** The shortest turn taking unit `a` to unit `b`. */
function swing(a: V3, b: V3) {
  const c = a.cross(b);
  const w = 1 + a.dot(b);
  if (w < 1e-6) return Quat.axisAngle(Math.abs(a.x) < 0.9 ? new V3(1, 0, 0).reject(a) : new V3(0, 0, 1).reject(a), Math.PI);
  return new Quat(c.x, c.y, c.z, w).normalize();
}

const deg = 180 / Math.PI;

// ---------------------------------------------------------------------------------------
// The doll

export class Ragdoll {
  /** Positions and last positions, x, y, z per point. */
  private readonly p = new Float64Array(N * 3);
  private readonly q = new Float64Array(N * 3);
  /** The step length the last positions were taken over. */
  private lastDt = 1 / 60;
  private still = 0;
  /** Seconds since it was knocked over (or last jolted). */
  time = 0;
  /** At rest and frozen until something hits it again. */
  settled = false;
  /** Seconds it has been at rest. */
  rested = 0;
  readonly shape: Shape;

  private constructor(bones: Skeleton, points: V3[]) {
    this.shape = shapeOf(bones);
    points.forEach((v, i) => {
      this.p[i * 3] = this.q[i * 3] = v.x;
      this.p[i * 3 + 1] = this.q[i * 3 + 1] = v.y;
      this.p[i * 3 + 2] = this.q[i * 3 + 2] = v.z;
    });
  }

  /** Standing upright with its feet at `feet`, facing `yaw` (0 faces -z, positive turns left). */
  static standing(height: number, feet: V3, yaw: number) {
    return Ragdoll.fromPose(dollRig(height).bones, still(), feet, Quat.fromYawPitchRoll(yaw));
  }

  /**
   * Lying flat on its back across a carrier's shoulders, centered on `center`, the body along
   * the carrier's left–right (the carrier facing `yaw`): held over Mr. Hangreen's head.
   */
  static lying(height: number, center: V3, yaw: number) {
    const orientation = Quat.fromYawPitchRoll(yaw, 0, Math.PI / 2);
    const feet = center.sub(orientation.rotate(new V3(0, height / 2, 0)));
    return Ragdoll.fromPose(dollRig(height).bones, still(), feet, orientation);
  }

  /** In a pose, with the feet origin at `position` and the body turned by `orientation`. */
  static fromPose(bones: Skeleton, pose: Pose, position: V3, orientation: Quat) {
    return new Ragdoll(
      bones,
      bodyPoints(bones, pose).map((v) => position.add(orientation.rotate(v))),
    );
  }

  /** From points relative to the pelvis at `center` (as sent between players), settled. */
  static fromPoints(height: number, center: V3, relative: ArrayLike<number>) {
    const points = dollPoints.map((_, i) => center.add(new V3(relative[i * 3], relative[i * 3 + 1], relative[i * 3 + 2])));
    const doll = new Ragdoll(dollRig(height).bones, points);
    doll.settled = true;
    return doll;
  }

  /** The points relative to the pelvis, in centimeters, to send to other players. */
  relative(): number[] {
    const out: number[] = [];
    for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) out.push(Math.round((this.p[i * 3 + k] - this.p[k]) * 100) / 100);
    return out;
  }

  point(name: DollPoint): V3 {
    const i = I[name] * 3;
    return new V3(this.p[i], this.p[i + 1], this.p[i + 2]);
  }
  points(): V3[] {
    return dollPoints.map((n) => this.point(n));
  }
  /** The pelvis. */
  get center(): V3 {
    return this.point('pelvis');
  }
  /** The pelvis's velocity in m/s. */
  velocity(): V3 {
    return new V3(this.p[0] - this.q[0], this.p[1] - this.q[1], this.p[2] - this.q[2]).scale(1 / this.lastDt);
  }
  /** The body's turn from standing upright facing -z, taken from the pelvis block. */
  orientation(): Quat {
    return pelvisFrame((n) => this.point(n)).multiply(this.shape.pelvisRest.conjugate());
  }
  /** Each bone (fixed link) with its length now and at rest. */
  bones() {
    return this.shape.links.filter((l) => l.min === l.max).map((l) => ({ length: this.dist(l.a, l.b), rest: l.min }));
  }

  private dist(a: number, b: number) {
    const p = this.p;
    return Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]);
  }

  /** Sets every point moving at `velocity`, spinning at `spin` (rad/s, world axes) about the pelvis. */
  setVelocity(velocity: V3, spin = new V3()) {
    const c = this.center;
    this.setEach((i) => velocity.add(spin.cross(this.point(dollPoints[i]).sub(c))));
  }

  /**
   * Knocks the doll over. A vehicle hit sweeps the legs faster than the head, so the body
   * flips toward the windshield, with lift and a push `away` from the vehicle's center line.
   * Otherwise (a shot or a swing) the whole body takes `velocity` plus a little lift, and the
   * part nearest `at` takes it twice.
   */
  launch(velocity: V3, how: { vehicle?: boolean; away?: V3; at?: V3 } = {}) {
    const flat = new V3(velocity.x, 0, velocity.z);
    const speed = flat.length();
    const away = how.away ? new V3(how.away.x, 0, how.away.z).normalize().scale(2) : new V3();
    this.unsettle();
    if (how.vehicle) {
      const sweep: Record<DollPoint, number> = {
        footL: 1.3,
        footR: 1.3,
        kneeL: 1.3,
        kneeR: 1.3,
        hipL: 1.15,
        hipR: 1.15,
        pelvis: 1.15,
        spine: 1.05,
        shoulderL: 1.05,
        shoulderR: 1.05,
        elbowL: 1.05,
        elbowR: 1.05,
        handL: 1.05,
        handR: 1.05,
        neck: 0.95,
        head: 0.95,
      };
      const low = 1.5 + 0.12 * speed,
        high = 2 + 0.15 * speed;
      this.setEach((i) => {
        const n = dollPoints[i];
        const lift = i <= I.footR || n === 'pelvis' ? low : high;
        return flat.scale(sweep[n]).add(away).add(new V3(0, lift + Math.max(0, velocity.y), 0));
      });
      return;
    }
    this.kick(velocity.add(new V3(0, 1 + 0.3 * speed, 0)), how.at);
  }

  /** Adds `velocity` to every point, twice as much nearest `at`, and wakes the doll. */
  kick(velocity: V3, at?: V3) {
    this.unsettle();
    const now = this.velocities();
    this.setEach((i) => {
      let k = 1;
      if (at) {
        const d = this.point(dollPoints[i]).sub(at).length();
        k += Math.max(0, 1 - d / 0.6);
      }
      return now[i].addScaled(velocity, k);
    });
  }

  /** Comes to rest where it is now. */
  settle() {
    this.settled = true;
    this.q.set(this.p);
  }

  private unsettle() {
    this.settled = false;
    this.rested = 0;
    this.still = 0;
    this.time = 0;
  }

  private velocities(): V3[] {
    const out: V3[] = [];
    for (let i = 0; i < N; i++)
      out.push(new V3(this.p[i * 3] - this.q[i * 3], this.p[i * 3 + 1] - this.q[i * 3 + 1], this.p[i * 3 + 2] - this.q[i * 3 + 2]).scale(1 / this.lastDt));
    return out;
  }

  private setEach(velocity: (i: number) => V3) {
    for (let i = 0; i < N; i++) {
      const v = velocity(i);
      this.q[i * 3] = this.p[i * 3] - v.x * this.lastDt;
      this.q[i * 3 + 1] = this.p[i * 3 + 1] - v.y * this.lastDt;
      this.q[i * 3 + 2] = this.p[i * 3 + 2] - v.z * this.lastDt;
    }
  }

  /** Whether a mover's circle overlaps any point. */
  private touched(movers: DollMover[]) {
    for (const m of movers)
      for (const c of m.circles)
        for (let i = 0; i < N; i++) {
          const x = this.p[i * 3],
            y = this.p[i * 3 + 1],
            z = this.p[i * 3 + 2];
          const r = this.shape.radius[i];
          if (y > c.y1 + r || y < c.y0 - r) continue;
          if (Math.hypot(x - c.x, z - c.z) < c.radius + r) return true;
        }
    return false;
  }

  step(dt: number, world: DollWorld, movers: DollMover[] = []): DollImpact {
    const impact: DollImpact = { ground: 0, wall: 0 };
    if (dt <= 0) return impact;
    if (this.settled) {
      if (!movers.length || !this.touched(movers)) {
        this.rested += dt;
        return impact;
      }
      this.unsettle();
    }
    // Long frames go in steps of at most 1/60 s.
    const n = Math.ceil(dt / (1 / 55));
    for (let k = 0; k < n; k++) {
      const h = this.substep(dt / n, world, movers);
      impact.ground = Math.max(impact.ground, h.ground);
      impact.wall = Math.max(impact.wall, h.wall);
      if (this.settled) break;
    }
    return impact;
  }

  private substep(dt: number, world: DollWorld, movers: DollMover[]): DollImpact {
    const { p, q } = this;
    const s = this.shape;
    const impact: DollImpact = { ground: 0, wall: 0 };
    this.time += dt;
    // Keep velocities when the step length changes.
    const ratio = dt / this.lastDt;
    this.lastDt = dt;
    const fall = ragdollRules.gravity * dt * dt;
    const incoming = new Float64Array(N);
    for (let i = 0; i < N * 3; i += 3) {
      const vx = (p[i] - q[i]) * ratio * 0.999,
        vy = (p[i + 1] - q[i + 1]) * ratio * 0.999,
        vz = (p[i + 2] - q[i + 2]) * ratio * 0.999;
      q[i] = p[i];
      q[i + 1] = p[i + 1];
      q[i + 2] = p[i + 2];
      p[i] += vx;
      p[i + 1] += vy - fall;
      p[i + 2] += vz;
      incoming[i / 3] = vy - fall;
    }
    // Ground under each point, looked up once a step.
    const ground = new Float64Array(N);
    for (let i = 0; i < N; i++) ground[i] = world.ground(p[i * 3], p[i * 3 + 2], Math.max(p[i * 3 + 1], q[i * 3 + 1]) + 0.3).y;
    // Moving vehicles shove points out of their footprint, at least at their own speed.
    const shove = (transfer: boolean) => {
      for (const m of movers)
        for (const c of m.circles)
          for (let i = 0; i < N; i++) {
            const r = s.radius[i];
            const y = p[i * 3 + 1];
            if (y > c.y1 + r || y < c.y0 - r) continue;
            let dx = p[i * 3] - c.x,
              dz = p[i * 3 + 2] - c.z;
            let d = Math.hypot(dx, dz);
            const reach = c.radius + r;
            if (d >= reach) continue;
            if (d < 1e-6) {
              // Dead center: out sideways from the way it's going.
              dx = -m.velocity.z || 1;
              dz = m.velocity.x;
              d = Math.hypot(dx, dz);
            }
            const nx = dx / d,
              nz = dz / d;
            p[i * 3] = c.x + nx * reach;
            p[i * 3 + 2] = c.z + nz * reach;
            if (!transfer) continue;
            const vn = (p[i * 3] - q[i * 3]) * nx + (p[i * 3 + 2] - q[i * 3 + 2]) * nz;
            const want = (m.velocity.x * nx + m.velocity.z * nz) * dt;
            if (want > vn) {
              q[i * 3] -= (want - vn) * nx;
              q[i * 3 + 2] -= (want - vn) * nz;
            }
          }
    };
    if (movers.length) shove(true);
    const iterate = (times: number) => {
      for (let it = 0; it < times; it++) {
        for (const l of s.links) this.solve(l);
        this.hinges();
        if (movers.length) shove(false);
        for (let i = 0; i < N; i++) {
          const floor = ground[i] + s.radius[i];
          if (p[i * 3 + 1] < floor) p[i * 3 + 1] = floor;
        }
      }
    };
    iterate(ragdollRules.iterations);
    // Walls and trees: only looked for point by point when something is near the body.
    const c = this.center;
    const reach = 1.3 * s.scale;
    if (world.solid(c.x, c.z, reach, c.y - reach, c.y + reach)) {
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < N; i++) {
          const r = s.radius[i];
          const hit = world.solid(p[i * 3], p[i * 3 + 2], r, p[i * 3 + 1] - r, p[i * 3 + 1] + r);
          if (!hit) continue;
          p[i * 3] += hit.nx * hit.depth;
          p[i * 3 + 2] += hit.nz * hit.depth;
          const vn = (p[i * 3] - q[i * 3]) * hit.nx + (p[i * 3 + 2] - q[i * 3 + 2]) * hit.nz;
          if (vn < 0) {
            if (core[i]) impact.wall = Math.max(impact.wall, -vn / dt);
            q[i * 3] += vn * hit.nx;
            q[i * 3 + 2] += vn * hit.nz;
          }
        }
        iterate(2);
      }
    }
    // Contact with the ground: friction grows with how hard a point lands; no bounce to speak of.
    let touching = 0;
    for (let i = 0; i < N; i++) {
      const floor = ground[i] + s.radius[i];
      if (p[i * 3 + 1] > floor + 0.01) continue;
      touching++;
      const down = Math.max(0, -incoming[i]);
      if (core[i]) impact.ground = Math.max(impact.ground, down / dt);
      const hx = p[i * 3] - q[i * 3],
        hz = p[i * 3 + 2] - q[i * 3 + 2];
      const h = Math.hypot(hx, hz);
      const drop = ragdollRules.friction * (down + fall);
      const keep = h > drop ? (h - drop) / h : 0;
      q[i * 3] = p[i * 3] - hx * keep;
      q[i * 3 + 2] = p[i * 3 + 2] - hz * keep;
      const up = p[i * 3 + 1] - q[i * 3 + 1];
      if (up > 0) q[i * 3 + 1] = p[i * 3 + 1] - Math.min(up, down * 0.1);
    }
    // How fast anything is still moving.
    let fastest = 0;
    for (let i = 0; i < N * 3; i += 3) fastest = Math.max(fastest, Math.hypot(p[i] - q[i], p[i + 1] - q[i + 1], p[i + 2] - q[i + 2]) / dt);
    // Slowing on the ground, it rolls onto its back or front rather than resting on a side.
    const across = this.point('hipR').sub(this.point('hipL')).add(this.point('shoulderR').sub(this.point('shoulderL'))).normalize();
    const spineUp = this.point('neck').sub(this.point('pelvis')).normalize();
    const onSide = Math.abs(across.y) > 0.3;
    const sitting = spineUp.y > 0.3;
    if (touching >= 3 && fastest < 2.5) {
      const push = 20 * dt * dt;
      if (onSide) {
        const high = across.y > 0 ? 'R' : 'L';
        for (const name of [`shoulder${high}`, `hip${high}`, `elbow${high}`] as DollPoint[]) q[I[name] * 3 + 1] += push;
        // …and a little sideways, so it doesn't balance on the shoulder.
        const side = new V3(across.x, 0, across.z).normalize().scale(across.y > 0 ? -push : push);
        for (const name of ['spine', 'neck', 'head'] as DollPoint[]) {
          q[I[name] * 3] -= side.x;
          q[I[name] * 3 + 2] -= side.z;
        }
      }
      if (sitting) for (const name of ['neck', 'head', 'shoulderL', 'shoulderR'] as DollPoint[]) q[I[name] * 3 + 1] += push;
    }
    this.still = fastest < ragdollRules.stillSpeed ? this.still + dt : 0;
    if ((this.still >= ragdollRules.stillTime && !onSide && !sitting) || this.time >= ragdollRules.maxTime) this.settle();
    return impact;
  }

  /** Projects one link back to its allowed length range. */
  private solve(l: Link) {
    const { p } = this;
    const w = this.shape.w;
    const a = l.a * 3,
      b = l.b * 3;
    const dx = p[b] - p[a],
      dy = p[b + 1] - p[a + 1],
      dz = p[b + 2] - p[a + 2];
    const d = Math.hypot(dx, dy, dz);
    if (d < 1e-9) return;
    const target = d < l.min ? l.min : d > l.max ? l.max : d;
    if (target === d) return;
    const wa = w[l.a],
      wb = w[l.b];
    const k = (d - target) / d / (wa + wb);
    p[a] += dx * k * wa;
    p[a + 1] += dy * k * wa;
    p[a + 2] += dz * k * wa;
    p[b] -= dx * k * wb;
    p[b + 1] -= dy * k * wb;
    p[b + 2] -= dz * k * wb;
  }

  /** Knees bend forward, and a thigh swings back only so far. */
  private hinges() {
    const { p } = this;
    const s = this.shape;
    const get = (i: number) => new V3(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
    const X = get(I.hipR).sub(get(I.hipL)).normalize();
    const Y = get(I.spine).sub(get(I.pelvis)).reject(X).normalize();
    const forward = Y.cross(X);
    for (const side of ['L', 'R'] as const) {
      const hip = get(I[`hip${side}`]),
        knee = get(I[`knee${side}`]),
        foot = get(I[`foot${side}`]);
      let move = 0;
      const back = knee.sub(hip).dot(forward);
      if (back < -0.5 * s.thigh) move = -0.5 * s.thigh - back;
      const reach = foot.sub(hip).length();
      const straight = s.links.find((l) => l.a === I[`hip${side}`] && l.b === I[`foot${side}`])!.max;
      if (reach < 0.97 * straight) {
        const out = knee.sub(hip.add(foot).scale(0.5)).dot(forward);
        if (out < 0.01 * s.scale) move = Math.max(move, (0.01 * s.scale - out) * 0.5);
      }
      if (move > 0) {
        const k = I[`knee${side}`] * 3;
        p[k] += forward.x * move;
        p[k + 1] += forward.y * move;
        p[k + 2] += forward.z * move;
      }
    }
  }
}

/** The pelvis, chest, neck, head, hips and shoulders: the parts whose knocks hurt. */
const core = dollPoints.map((n) => ['pelvis', 'spine', 'neck', 'head', 'hipL', 'hipR', 'shoulderL', 'shoulderR'].includes(n));

/**
 * Joint angles that draw a jointed person in the doll's pose, for a body placed by the doll's
 * pelvis (`center`) and `orientation()`. Only directions are used, so any body's proportions
 * work. Knees bend only forward and elbows only back.
 */
export function dollPose(doll: Ragdoll): Pose {
  const s = doll.shape;
  const at = (n: DollPoint) => doll.point(n);
  const body = doll.orientation();
  const out = still();
  const chest = chestFrame(at).multiply(s.chestRest.conjugate());
  out.joints.chest = eulerOf(body.conjugate().multiply(chest));
  out.joints.head = eulerOf(swing(s.headRest, chest.unrotate(at('head').sub(at('neck'))).normalize()));
  const limb = (
    upper: 'leftUpperArm' | 'rightUpperArm' | 'leftThigh' | 'rightThigh',
    lower: Joint,
    parent: Quat,
    a: DollPoint,
    b: DollPoint,
    c: DollPoint,
    bend: 1 | -1,
  ) => {
    const bone = parent.unrotate(at(b).sub(at(a)));
    const next = parent.unrotate(at(c).sub(at(b)));
    const turn = limbFrame(bone, next, bend).multiply(s.limbRest[upper].conjugate());
    out.joints[upper] = eulerOf(turn);
    const cos = bone.normalize().dot(next.normalize());
    const angle = Math.acos(Math.max(-1, Math.min(1, cos))) * deg;
    out.joints[lower] = [bend === -1 ? angle : -angle, 0, 0];
  };
  limb('leftUpperArm', 'leftForearm', chest, 'shoulderL', 'elbowL', 'handL', -1);
  limb('rightUpperArm', 'rightForearm', chest, 'shoulderR', 'elbowR', 'handR', -1);
  limb('leftThigh', 'leftShin', body, 'hipL', 'kneeL', 'footL', 1);
  limb('rightThigh', 'rightShin', body, 'hipR', 'kneeR', 'footR', 1);
  return out;
}
