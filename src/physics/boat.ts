// A boat ([watercraft](../../specs/40-watercraft.md)): a hull floating on the water's surface,
// held up at a grid of points over its bottom, pushed by its engine or its sails, steered by
// its outboard, jet or rudder, and slowed by the water's resistance, which rises to a hump and
// eases off once a planing hull climbs onto the plane.
import { hullShape, type BoatSpec } from '../gameplay/vehicles';
import { Quat, V3, approach, clamp } from './math';
import { RigidBody, gravity } from './rigid-body';
import { Vehicle, type Wheel } from './vehicle';
import type { PhysicsWorld } from './world';

/** Sea water, kg/m³, and air. */
const seaWater = 1025;
const air = 1.225;
const degrees = Math.PI / 180;

export interface BoatControls {
  /** −1 (full astern) to 1 (full ahead). */
  throttle: number;
  /** −1 (full left) to 1 (full right). */
  steer: number;
  /** A sailboat's sail power, 0 (let out, luffing) to 1 (hauled in). */
  sail: number;
  /** A sailboat's outboard, running ahead. */
  motor: boolean;
}

/** Drive and heeling force as shares of the sail's force, by the apparent wind's angle off the bow. */
const driveCurve: [number, number][] = [
  [28, 0.3],
  [40, 0.6],
  [55, 0.8],
  [75, 1],
  [110, 0.95],
  [150, 0.8],
  [180, 0.7],
];
const heelCurve: [number, number][] = [
  [28, 1],
  [55, 0.9],
  [90, 0.5],
  [110, 0.35],
  [150, 0.1],
  [180, 0],
];

function curve(points: [number, number][], degreesOff: number) {
  if (degreesOff <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [a, va] = points[i - 1],
      [b, vb] = points[i];
    if (degreesOff <= b) return va + ((vb - va) * (degreesOff - a)) / (b - a);
  }
  return points[points.length - 1][1];
}

export const boatRules = {
  /** Landing back on the water faster than this, m/s down, after a jump of at least `airborne` s, is a splashdown. */
  splashdown: 1.5,
  airborne: 0.15,
  /** Propulsive efficiency of each drive: thrust is η·P over the speed. */
  efficiency: { outboard: 0.6, sterndrive: 0.6, jet: 0.45, shafts: 0.6, sail: 0.3 },
  /** Below this share of top speed (or 1 m/s for a sailboat's outboard), thrust holds at its value there. */
  knee: { outboard: 0.4, sterndrive: 0.4, jet: 0.4, shafts: 0.6, sail: 0.3 },
  /** Astern, a share of the power ahead. */
  reverse: 0.4,
  /** How hard the engine can pivot the boat at a standstill, rad/s at full throttle. */
  pivot: { outboard: 0.5, sterndrive: 0.45, jet: 0.7, shafts: 0.35, sail: 0.3 },
  /** Heave damping, as a share of critical. */
  heave: 0.3,
  /** A planing hull's resistance at its hump, and once on the plane, as shares of its weight. */
  humpPeak: 0.17,
  planed: 0.07,
  /** The most of a planing hull's weight the water's lift carries, at 2.5 times its hump speed. */
  lift: 0.5,
  /**
   * A displacement hull (the sailboat): its wave resistance at hull speed as a share of its
   * weight, building as the `below` power of the speed under it and the `above` power past it; its
   * skin friction per (m/s)², and a little more per m/s at a crawl.
   */
  displacement: { wave: 0.025, below: 8, above: 6, skin: 0.0017, linear: 0.001 },
  /** Resistance per m/s at low speed, as a share of the weight, growing no more past `linearTo` m/s. */
  linear: 0.006,
  linearTo: 8,
  /** Sideways resistance per m/s and per (m/s)², as m/s² for a hull of grip 1. */
  slide: [1.2, 0.5] as const,
  /** Sails: they luff closer to the wind than this, and ease themselves past `depower` of heel. */
  irons: 28 * degrees,
  depower: 22 * degrees,
  depowerSpan: 12 * degrees,
  /** The hull and rig's drag area in the wind, m², for a sailboat. */
  windage: 2.5,
  /** Banking into turns: how stiffly the hull follows its bank, and how it's damped. */
  bankGain: 70,
  bankDamping: 16,
  /** The hump: half the square root of g·L for a planing hull; its hull speed, 0.4·√(g·L), for a displacement hull. */
  humpSpeed(spec: BoatSpec) {
    return (spec.planing ? 0.5 : 0.4) * Math.sqrt(gravity * spec.length);
  },
  /** Wave-making resistance as a share of the weight at `u` m/s. */
  wave(spec: BoatSpec, u: number) {
    const a = Math.abs(u);
    const vh = boatRules.humpSpeed(spec);
    if (!spec.planing) {
      const d = boatRules.displacement;
      return d.wave * (a / vh) ** (a < vh ? d.below : d.above);
    }
    if (a < vh) return boatRules.humpPeak * (a / vh) ** 2;
    return boatRules.planed + (boatRules.humpPeak - boatRules.planed) * Math.exp((-1.4 * (a - vh)) / vh);
  },
  /** Skin friction and spray, as a share of the weight per (m/s)²: what balances full thrust at top speed. */
  skin(spec: BoatSpec) {
    if (!spec.planing) return boatRules.displacement.skin;
    const top = spec.topSpeed;
    const thrust = (boatRules.efficiency[spec.drive] * spec.power) / top;
    const w = spec.mass * gravity;
    return Math.max(0.00005, (thrust / w - boatRules.wave(spec, top) - boatRules.linear * Math.min(top, boatRules.linearTo)) / (top * top));
  },
  /** The water's resistance at `u` m/s, N (positive, against the motion). */
  resistance(spec: BoatSpec, u: number) {
    const a = Math.abs(u);
    const linear = spec.planing ? boatRules.linear : boatRules.displacement.linear;
    return spec.mass * gravity * (boatRules.wave(spec, a) + linear * Math.min(a, boatRules.linearTo) + boatRules.skin(spec) * a * a);
  },
};

/** The sail's drive and heeling force as shares of its force, for the apparent wind `angle` radians off the bow. */
export function sailCoefficients(angle: number) {
  if (angle < boatRules.irons) return { drive: 0, heel: 0 };
  const d = angle / degrees;
  return { drive: curve(driveCurve, d), heel: curve(heelCurve, d) };
}

export type PointOfSail = 'In irons' | 'Close-hauled' | 'Close reach' | 'Beam reach' | 'Broad reach' | 'Running';

/** What sailors call sailing with the apparent wind `angle` radians off the bow. */
export function pointOfSail(angle: number): PointOfSail {
  const d = angle / degrees;
  return d < 28 ? 'In irons' : d < 55 ? 'Close-hauled' : d < 80 ? 'Close reach' : d < 110 ? 'Beam reach' : d < 150 ? 'Broad reach' : 'Running';
}

interface Sample {
  /** Model frame, relative to the center of gravity. */
  at: V3;
  /** Water's stiffness here, N/m, and its damping, N·s/m. */
  k: number;
  c: number;
  /** How deep the water can get over this point before it's over the gunwale. */
  cap: number;
}

export class Boat extends Vehicle {
  controls: BoatControls = { throttle: 0, steer: 0, sail: 0, motor: false };
  /** Engine health: 1 is full power, 0 a dead engine. */
  power = 1;
  /** The water's surface at (x, z); the world's flat water level unless set (the game's waves). */
  waterAt: ((x: number, z: number) => number) | null = null;
  /** Far from anyone: it floats on flat water at the world's level, and soon sleeps, to save work. */
  calm = false;
  /** The true wind, m/s, as the direction it blows toward. */
  windAt: (() => { x: number; z: number }) | null = null;
  /** Held up by the water. */
  afloat = false;
  /** 0 off the plane, 1 fully planing. */
  planing = 0;
  /** The engine's revs, 0 (idle) to 1 (redline), for the sound. */
  revs = 0;
  /** The sailboat: whether its sails luff, the boom's angle (positive out to the right), the point of sail and the apparent wind. */
  luffing = true;
  boom = 0;
  pointOfSail: PointOfSail = 'In irons';
  apparent = new V3();
  /** How fast the hull is slapping up and down over the waves, m/s, for the sound. */
  slap = 0;
  /**
   * How fast it was falling, m/s, as it last landed back on the water from a jump (a
   * splashdown); 0 if it hasn't. Whatever shows the splash sets it back to 0.
   */
  splashdown = 0;
  /** Held fast in the bay's ice, frozen in (specs/48-seasons.md#how-ice-behaves). */
  frozenIn = false;
  /** How long the hull has been out of the water, s. */
  private dryFor = 0;
  /** The pitch, bow up, the water holds the hull at now, radians. */
  private trim = 0;


  private readonly samples: Sample[] = [];
  private readonly stern: number;
  /** The water's surface where it fell asleep. */
  private sleptAt = 0;

  constructor(readonly spec: BoatSpec) {
    const box = RigidBody.box(spec.mass, spec.width, Math.min(spec.depth * 1.4, spec.height * 0.6), spec.length);
    super(spec.mass, box.inertia, spec.cgHeight);
    this.hullReach = -0.5;
    const shape = hullShape(spec);
    this.stern = shape.stern;
    // The grid: stations along the hull, each with a keel point and a point out toward each chine.
    const stations = 8;
    // How far the chines sit above the keel per meter of half-beam: a speedboat's deep V the most.
    const dead = spec.style === 'jetski' ? 0.06 : spec.style === 'sloop' ? 0.1 : spec.style === 'speedboat' ? 0.3 : 0.14;
    const raw: { x: number; y: number; z: number; area: number }[] = [];
    const dz = (shape.stern - shape.bow) / stations;
    for (let i = 0; i < stations; i++) {
      const z = shape.bow + dz * (i + 0.5);
      const hb = shape.halfBeam(z),
        bottom = shape.bottom(z);
      for (const across of [-0.8, 0, 0.8]) raw.push({ x: across * hb, y: bottom + Math.abs(across) * hb * dead, z, area: (dz * 2 * hb) / 3 });
    }
    // Scale the water's support so the hull floats at its draft, and center it under the CG.
    let volume = 0,
      moment = 0;
    for (const p of raw) {
      const v = p.area * Math.max(0, spec.draft - p.y);
      volume += v;
      moment += v * p.z;
    }
    const fullness = spec.mass / (seaWater * volume);
    const shift = moment / volume;
    const totalK = seaWater * gravity * fullness * raw.reduce((t, p) => t + (spec.draft > p.y ? p.area : 0), 0);
    const damping = 2 * boatRules.heave * Math.sqrt(totalK * spec.mass);
    for (const p of raw) {
      const k = seaWater * gravity * fullness * p.area;
      this.samples.push({ at: new V3(p.x, p.y - spec.cgHeight, p.z - shift), k, c: (damping * k) / totalK, cap: spec.depth - p.y });
    }
    // Hull points that rest on the ground: along the keel and chines, the bow, the transom, the
    // gunwales and the top, so it lies on its side or upside down on land too.
    const keelZ = spec.style === 'sloop' ? [-0.8, 0.5] : [shape.stern - 0.25];
    for (const z of keelZ) this.hull.push(new V3(0, -spec.keel, z));
    for (const t of [0.2, 0.45, 0.7, 0.95]) {
      const z = shape.bow + (shape.stern - shape.bow) * t;
      const hb = shape.halfBeam(z);
      for (const side of [-1, 1]) this.hull.push(new V3(side * hb * 0.9, shape.bottom(z) + hb * dead, z));
    }
    this.hull.push(new V3(0, shape.bottom(shape.bow + 0.05), shape.bow + 0.05));
    for (const side of [-1, 1]) {
      this.hull.push(new V3(side * shape.halfBeam(shape.stern) * 0.95, spec.depth, shape.stern));
      this.hull.push(new V3(side * shape.halfBeam(shape.bow + spec.length * 0.25) * 0.95, spec.depth, shape.bow + spec.length * 0.25));
    }
    this.hull.push(new V3(0, spec.height, spec.sail ? spec.sail.mast : 0));
    // Footprint circles along the hull, as wide as it is there, from the tip of the bow to the
    // transom, each within 0.8 of its radius of the last so the sides barely dip between them:
    // spaced evenly, a dock's corner slipped between two and snagged on the centreline.
    const radius = (z: number) => Math.max(0.3, shape.halfBeam(z) * 0.95);
    const last = shape.stern - radius(shape.stern);
    for (let z = shape.bow + 0.3; z < last; z += 0.8 * radius(z)) this.circles.push({ x: 0, z, radius: radius(z) });
    this.circles.push({ x: 0, z: last, radius: radius(shape.stern) });
    this.bottom = -spec.keel;
    this.top = spec.depth + 0.4;
  }

  protected wheelInput(_wheel: Wheel, _index: number) {
    return { drive: 0, brake: 0, locked: false, grip: 0 };
  }

  /** The water does its own floating, in `applyForces`. */
  protected override floatInWater() {}

  protected override resting() {
    return this.afloat || this.hullContact;
  }

  private surface(world: PhysicsWorld, x: number, z: number) {
    return this.waterAt && !this.calm ? this.waterAt(x, z) : world.waterLevel;
  }

  /** Right side down, positive, radians. */
  get heel() {
    return -Math.asin(clamp(this.body.right.y, -1, 1));
  }

  /** Floats at its draft on the water (or rests on the ground) at (x, z), facing `yaw`. */
  override place(world: PhysicsWorld, x: number, z: number, yaw: number) {
    const b = this.body;
    b.orientation = Quat.fromYawPitchRoll(yaw);
    b.velocity = new V3();
    b.angular = new V3();
    const water = this.surface(world, x, z);
    // Lowest it can sit with no hull point in the ground, ignoring decks above the water (a dock beside it).
    b.position = new V3(x, 0, z);
    let floor = -Infinity;
    for (const p of this.hull) {
      const w = this.toWorld(p);
      floor = Math.max(floor, world.ground(w.x, w.z, water - 1).y - p.y);
    }
    const floating = water - this.spec.draft;
    this.afloat = floating >= floor;
    this.dryFor = 0;
    this.splashdown = 0;
    this.trim = 0;
    b.position = new V3(x, Math.max(floating, floor) + this.cgHeight, z);
    this.sleptAt = water;
    b.sleeping = false;
  }

  override step(dt: number, world: PhysicsWorld) {
    const b = this.body;
    // Waves rising under a sleeping boat wake it, so moored boats bob.
    if (b.sleeping && this.waterAt && Math.abs(this.surface(world, b.position.x, b.position.z) - this.sleptAt) > 0.02) b.wake();
    const awake = !b.sleeping;
    super.step(dt, world);
    // Where the water was as it fell asleep.
    if (awake && b.sleeping) this.sleptAt = this.surface(world, b.position.x, b.position.z);
  }

  protected applyForces(dt: number, world: PhysicsWorld) {
    const { body: b, spec, controls } = this;
    const m = b.mass,
      weight = m * gravity;
    // Buoyancy and heave damping at each point under the surface.
    let support = 0,
      heaving = 0;
    // On the plane, the water holds the hull at its running trim, bow up, as it holds it level at
    // rest: each point feels the water as deep as it would be with the hull tipped back to it.
    for (const s of this.samples) {
      const at = b.toWorld(s.at);
      const sunk = clamp(this.surface(world, at.x, at.z) - at.y - s.at.z * this.trim, 0, s.cap);
      if (sunk <= 0) continue;
      const vy = b.pointVelocity(at).y;
      const f = Math.max(0, s.k * sunk - s.c * vy * Math.min(1, sunk / 0.05));
      support += s.k * sunk;
      heaving += Math.abs(vy) * s.k;
      b.applyForce(new V3(0, f, 0), at);
    }
    this.afloat = support > 0.05 * weight;
    this.wet = this.afloat;
    if (!this.afloat) this.dryFor += dt;
    else {
      const falling = -b.velocity.y;
      if (this.dryFor >= boatRules.airborne && falling > boatRules.splashdown) this.splashdown = Math.max(this.splashdown, falling);
      this.dryFor = 0;
    }
    this.slap = support > 0 ? heaving / Math.max(support / 0.3, 1) : 0;
    // Frozen into the bay's ice (specs/48-seasons.md#how-ice-behaves): it holds the hull where it
    // floats, so it neither drifts nor turns, and the propeller and sails can't move it.
    this.frozenIn = this.afloat && (world.frozenIn?.(b.position.x, b.position.z, spec.width / 2) ?? false);
    if (this.frozenIn) {
      b.velocity = new V3(0, b.velocity.y, 0);
      b.angular = new V3(b.angular.x, 0, b.angular.z);
    }
    const wet = clamp((2 * support) / weight, 0, 1);
    // Level frame: along the heading and to its right.
    const yaw = b.yaw;
    const ahead = new V3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const right = new V3(Math.cos(yaw), 0, -Math.sin(yaw));
    const v = b.velocity;
    const u = v.dot(ahead),
      side = v.dot(right);
    const vh = boatRules.humpSpeed(spec);
    // Propulsion: the engine through its propeller or jet, while that's in the water.
    const drive = spec.drive;
    const sailing = drive === 'sail';
    const propAt = b.toWorld(new V3(0, (drive === 'jet' ? 0.03 : -spec.keel * 0.7) - this.cgHeight, this.stern - (drive === 'jet' ? 0.6 : 0.15)));
    const propIn = !this.frozenIn && this.surface(world, propAt.x, propAt.z) > propAt.y + 0.02 && world.ground(propAt.x, propAt.z, propAt.y - 0.5).y < propAt.y;
    const engine = this.power > 0 ? this.power : 0;
    const throttle = sailing ? (controls.motor ? 1 : 0) : clamp(controls.throttle, -1, 1);
    const kneeSpeed = sailing ? 1 : boatRules.knee[drive] * spec.topSpeed;
    let thrust = 0;
    if (propIn && throttle !== 0 && engine > 0) {
      const full = (boatRules.efficiency[drive] * spec.power * engine) / Math.max(Math.abs(u), kneeSpeed);
      thrust = throttle > 0 ? throttle * full : throttle * boatRules.reverse * full;
    }
    const push = Math.abs(throttle) * engine * (propIn ? 1 : 0);
    // The engine's revs: the throttle, loaded by the propeller, rising with the speed.
    const revsTarget = sailing ? (controls.motor && engine > 0 ? 0.55 + 0.45 * clamp(u / spec.topSpeed, 0, 1) : 0) : Math.abs(throttle) * engine * (0.55 + 0.45 * clamp(Math.abs(u) / spec.topSpeed, 0, 1));
    this.revs = approach(this.revs, revsTarget, dt / 0.4);
    if (thrust) b.applyForce(ahead.scale(thrust));
    // The water: resistance along the heading, and the hull and keel against sliding sideways.
    if (wet > 0 || propIn) {
      // Skipping over chop with the propeller still biting, the hull feels all of the water's
      // drag: it's no faster in waves than on calm water.
      const resist = boatRules.resistance(spec, u) * (propIn ? 1 : wet);
      if (Math.abs(u) > 1e-4) b.applyForce(ahead.scale(-Math.sign(u) * Math.min(resist, (m * Math.abs(u)) / dt)));
      const [lin, quad] = boatRules.slide;
      const lateral = -m * spec.grip * (lin * side + quad * side * Math.abs(side)) * wet;
      const capped = Math.sign(lateral) * Math.min(Math.abs(lateral), (m * Math.abs(side)) / dt);
      // A keel resists low down, so a displacement hull heels away from a turn; a planing hull at the waterline.
      const depth = spec.planing ? -this.cgHeight + spec.draft * 0.5 : -this.cgHeight - spec.keel * 0.5;
      b.applyForce(right.scale(capped), b.toWorld(new V3(0, depth, 0)));
    }
    // On the plane: the water's lift carries part of the weight, and the bow rises over the hump.
    this.planing = spec.planing ? clamp((Math.abs(u) - vh) / (1.5 * vh), 0, 1) : 0;
    if (wet > 0 && spec.planing && u > 0) {
      b.applyForce(new V3(0, boatRules.lift * this.planing * weight * wet, 0));
      const bell = Math.exp(-(((u / vh - 1.2) / 0.5) ** 2));
      b.applyLocalTorque(new V3(weight * spec.length * 0.02 * bell * wet, 0, 0));
    }
    // Running trim: on the plane, the water holds the hull bow up (see the buoyancy above).
    this.trim = (spec.runningTrim ?? 0) * this.planing;
    const rates = b.orientation.unrotate(b.angular);
    const inertia = b.inertia;
    // Steering: toward a turning rate set by the speed, the tightest turn and the cornering
    // limit, with authority once the boat moves through the water or the engine pushes.
    const speed = Math.abs(u);
    const rate = speed > 0.1 ? Math.min(speed / spec.turnRadius, (spec.cornering * gravity) / speed) : 0;
    // The engine pivots a boat at a standstill; under way the steering's turning rate takes over.
    const pivot = boatRules.pivot[drive] * push * clamp(1 - speed / 5, 0, 1);
    const flow = sailing ? speed / 1.5 : speed / 2;
    const authority = clamp(flow + push * (sailing ? 0.5 : 0.8), 0, 1) * wet;
    const astern = u < -0.5 ? -1 : 1;
    const turnTarget = -clamp(controls.steer, -1, 1) * Math.max(rate, pivot) * astern;
    b.applyLocalTorque(new V3(0, inertia.y * ((turnTarget - rates.y) * 4 * authority - rates.y * 0.6 * wet * (1 - authority)), 0));
    // Banking into the turn on the plane, and holding level otherwise.
    if (spec.bank > 0 && wet > 0) {
      const share = clamp(speed / vh - 0.5, 0, 1);
      const bankTarget = clamp(Math.atan((-u * rates.y) / gravity), -spec.bank, spec.bank);
      const k = boatRules.bankGain,
        c = boatRules.bankDamping;
      b.applyLocalTorque(new V3(0, 0, inertia.z * (-k * (bankTarget - this.heel) - c * rates.z) * share * wet));
    }
    // Rolling and pitching lose energy to the water.
    b.applyLocalTorque(new V3(-inertia.x * rates.x * 0.8 * wet, 0, -inertia.z * rates.z * 0.8 * wet));
    // A keel's ballast rights the boat.
    if (spec.ballast) b.applyLocalTorque(new V3(0, 0, weight * spec.ballast * Math.sin(this.heel) * (b.up.y > -0.2 ? 1 : 0)));
    if (sailing && !this.frozenIn) this.sail(ahead, right);
    else if (sailing) {
      this.luffing = true;
      this.boom = 0;
    }
  }

  /** The sails on the apparent wind: drive forward, heel and leeway sideways, and the boom swung out to leeward. */
  private sail(ahead: V3, right: V3) {
    const { body: b, spec, controls } = this;
    const rig = spec.sail!;
    const wind = this.windAt?.() ?? { x: 0, z: 0 };
    const apparent = new V3(wind.x - b.velocity.x, 0, wind.z - b.velocity.z);
    this.apparent = apparent;
    const va = apparent.length();
    const power = clamp(controls.sail, 0, 1);
    if (va < 0.05) {
      this.luffing = true;
      this.pointOfSail = 'In irons';
      this.boom = 0;
      return;
    }
    // The wind comes from the opposite way it blows.
    const from = apparent.scale(-1 / va);
    const angle = Math.acos(clamp(from.dot(ahead), -1, 1));
    const leeward = apparent.dot(right) >= 0 ? 1 : -1;
    this.pointOfSail = pointOfSail(angle);
    const { drive, heel } = sailCoefficients(angle);
    // Past 22° of heel the sheets ease themselves.
    const heeled = Math.abs(this.heel);
    const ease = heeled > boatRules.depower ? clamp(1 - (heeled - boatRules.depower) / boatRules.depowerSpan, 0.1, 1) : 1;
    const effective = power * ease;
    this.luffing = drive === 0 || power < 0.05;
    const force = 0.5 * air * rig.area * va * va * effective;
    if (force > 0 && b.up.y > 0.3) {
      b.applyForce(ahead.scale(force * drive));
      b.applyForce(right.scale(force * heel * leeward), this.toWorld(new V3(0, rig.effort, rig.mast + 0.8)));
    }
    // The wind on the hull and rig, sails or not.
    b.applyForce(apparent.scale(0.5 * air * boatRules.windage * va));
    // The boom: trimmed to the wind, and out to 85° as the sail is let out.
    const trimmed = clamp((angle - 20 * degrees) * 0.6, 5 * degrees, 85 * degrees);
    const out = angle < boatRules.irons ? 0 : trimmed + (85 * degrees - trimmed) * (1 - effective);
    this.boom = out * leeward;
  }

  /** Back to calm and still, upright: after a reset or tow. */
  resetState() {
    this.controls = { throttle: 0, steer: 0, sail: 0, motor: false };
    this.revs = 0;
    this.planing = 0;
  }
}

