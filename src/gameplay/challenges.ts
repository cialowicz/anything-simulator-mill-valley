// Flight challenges (specs/43-flight-challenges.md): short flying tests for one small aircraft
// each, with rings to fly through, balloons to pop, thermals to ride, a climb goal or a target
// to land on, scored to 100 points and medals. And the speedboat challenges
// (specs/47-speedboat-challenges.md): buoy gates to race through and sugar to deliver. This
// module holds the courses and the rules; the activities run them in the game.
import type { MillValley } from '../world/map';
import type { Lookout } from '../world/lookout';
import type { AirSpec } from './air';
import type { Medal } from './activities';

export type ChallengeId = 'lookoutGlide' | 'thermalClimb' | 'coastRun' | 'bayCircuit' | 'marshSweep' | 'fortBakerRun' | 'runwayRings' | 'bayBalloons' | 'ridgeHop' | 'sugarRun' | 'slalom' | 'goldenGate';
export const challengeIds: readonly ChallengeId[] = ['lookoutGlide', 'thermalClimb', 'coastRun', 'bayCircuit', 'marshSweep', 'fortBakerRun', 'runwayRings', 'bayBalloons', 'ridgeHop', 'sugarRun', 'slalom', 'goldenGate'];

/** What a challenge is done in: an aircraft, by its vehicle id (the jet pack's is 'jetpack'), or the speedboat. */
export type ChallengeCraft = 'glider' | 'gyro' | 'jetpack' | 'speedboat';

/** A hoop standing across the route: its middle, the way through it (a level unit vector) and its radius inside. */
export interface Ring {
  x: number;
  y: number;
  z: number;
  dx: number;
  dz: number;
  radius: number;
}

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

export interface Course {
  id: ChallengeId;
  name: string;
  craft: ChallengeCraft;
  /** The vehicle's id, where it isn't the craft's name (which speedboat). */
  vehicle?: string;
  level: 1 | 2 | 3;
  /** What the instructor says about it. */
  briefing: string;
  /** Where it starts: on the ground, stopped, or with `y` in the air, flying level at `speed` m/s. */
  start: { x: number; z: number; yaw: number; y?: number; speed?: number };
  rings: Ring[];
  balloons: Point3[];
  air: AirSpec;
  /** The bullseye to land on, its middle on the ground, and its radius: landing points fall to none at its edge. */
  target?: Point3 & { radius: number };
  /** A height to reach, m above the sea. */
  climb?: number;
  /** Points for each part; they add up to 100. `sugar` is the share of it delivered unspilled. */
  parts: { rings: number; balloons: number; climb: number; time: number; landing: number; sugar?: number };
  /** Seconds: full time points at or under it. */
  par: number;
}

export const challengeRules = {
  /** A glider's rings' radius inside, m. */
  ring: 7,
  /** Fly within this many meters of a balloon to pop it: about the glider's half-span. */
  balloon: 5,
  /** How far a balloon's bottom hangs below its middle, m: the beacon over it stops there. */
  balloonBottom: 1.7,
  /** The glider's targets' radius: landing points fall to none here. */
  target: 25,
  /** The gyrocopter's targets' radius: it lands short. */
  gyroTarget: 15,
  /** The gyrocopter's par speed, m/s, and the time allowed to take off and land, s. */
  gyroPar: 30,
  gyroGround: 40,
  /** The jet pack's pads' radius, its par speed, m/s, and the time allowed to lift off and land, s. */
  jetTarget: 10,
  jetPar: 15,
  jetGround: 20,
  /** A touchdown under this sink is soft; firmer ones get `firm` of the landing points. */
  soft: 1.5,
  firm: 0.7,
  /** Airborne this long, the run looks for the landing (so the run down a launch isn't one). */
  flown: 2,
  /** Stopped means slower than this, m/s. */
  stopped: 0.5,
  /** The run gives up at twice par plus this, s. */
  overtime: 60,
  medals: { bronze: 50, silver: 70, gold: 90 },
  /** The glide's par speed, m/s. */
  parSpeed: 13,
  /** Delete starts it again for this long after a run ends, s. */
  again: 30,
  /** A buoy gate's half width, m, the finish's radius off a dock, and stopped there means under this, m/s. */
  gate: 14,
  dock: 25,
  boatStopped: 2,
};

/**
 * The powdered sugar (specs/47-speedboat-challenges.md#the-sugar): it spills while the boat's
 * acceleration, smoothed over `smooth` s, is over `limit` m/s², losing `rate` of the load a
 * second for each m/s² over.
 */
export const sugarRules = { limit: 6, rate: 0.012, smooth: 0.2 };

/** A medal for a score, if it earns one. */
export function medalFor(total: number): Medal | null {
  const m = challengeRules.medals;
  return total >= m.gold ? 'gold' : total >= m.silver ? 'silver' : total >= m.bronze ? 'bronze' : null;
}

export interface Outcome {
  rings: number;
  balloons: number;
  climbed: boolean;
  /** Seconds to the end, or null when the time doesn't count (a crash, or a landing off the target). */
  time: number | null;
  /** Where it first touched down, from the target's middle, and how fast it was sinking. */
  landing: { distance: number; sink: number } | null;
  /** The share of the sugar delivered. */
  sugar?: number;
}

export interface Parts {
  rings: number;
  balloons: number;
  climb: number;
  time: number;
  landing: number;
  sugar: number;
  total: number;
}

const tenth = (n: number) => Math.round(n * 10) / 10;

/** Each part's points for how a run went, to a tenth, and the total, rounded. */
export function scoreParts(course: Course, o: Outcome): Parts {
  const p = course.parts;
  const r = challengeRules;
  const rings = course.rings.length ? (p.rings * o.rings) / course.rings.length : 0;
  const balloons = course.balloons.length ? (p.balloons * o.balloons) / course.balloons.length : 0;
  const climb = o.climbed ? p.climb : 0;
  const time = o.time === null ? 0 : p.time * Math.min(1, Math.max(0, 2 - o.time / course.par));
  const radius = course.target?.radius ?? r.target;
  const landing = o.landing ? p.landing * Math.max(0, 1 - o.landing.distance / radius) * (o.landing.sink < r.soft ? 1 : r.firm) : 0;
  const sugar = (p.sugar ?? 0) * (o.sugar ?? 0);
  const parts = { rings: tenth(rings), balloons: tenth(balloons), climb: tenth(climb), time: tenth(time), landing: tenth(landing), sugar: tenth(sugar) };
  return { ...parts, total: Math.round(rings + balloons + climb + time + landing + sugar) };
}

export interface Ended {
  reason: 'landed' | 'crashed' | 'climbed' | 'time' | 'finished' | 'delivered';
  /** The share of the sugar left, for the sugar run. */
  sugar?: number;
  parts: Parts;
  total: number;
  medal: Medal | null;
  /** Seconds from the start. */
  time: number;
}

/** What the aircraft did over one step. */
export interface Flown {
  from: Point3;
  to: Point3;
  onGround: boolean;
  /** Ground speed, m/s. */
  speed: number;
  crashed: boolean;
  /** How fast it was sinking before the step, m/s. */
  sink: number;
  /** Its velocity, m/s (the speedboat's, for how it's thrown about). */
  velocity?: Point3;
}

/** A challenge being flown. */
export class ChallengeRun {
  clock = 0;
  /** The next ring to fly, and how many have been flown. */
  next = 0;
  ringsFlown = 0;
  popped = new Set<number>();
  climbed = false;
  ended: Ended | null = null;
  /** The share of the sugar still in its sacks. */
  sugar = 1;
  /** The velocity last step, and the boat's acceleration smoothed. */
  private moving: Point3 | null = null;
  private jolt = { x: 0, y: 0, z: 0 };
  /** Seconds in the air since last on the ground. */
  private aloft = 0;
  private flown = false;
  private touchdown: { x: number; z: number; sink: number } | null = null;

  constructor(readonly course: Course) {
    if (course.start.y !== undefined) this.flown = true;
  }

  step(dt: number, s: Flown) {
    if (this.ended) return;
    const c = this.course;
    this.clock += dt;
    // Rings, from the next one on: the first one crossed within its radius counts, and any skipped are lost.
    for (let k = this.next; k < c.rings.length; k++) {
      if (!crosses(c.rings[k], s.from, s.to)) continue;
      this.ringsFlown++;
      this.next = k + 1;
      break;
    }
    c.balloons.forEach((b, i) => {
      if (!this.popped.has(i) && segmentDistance(b, s.from, s.to) <= challengeRules.balloon) this.popped.add(i);
    });
    if (c.craft === 'speedboat') return this.sail(dt, s);
    if (s.crashed) return this.end('crashed');
    if (c.climb !== undefined && !this.climbed && s.to.y >= c.climb) {
      this.climbed = true;
      if (!c.target) return this.end('climbed');
    }
    if (s.onGround) this.aloft = 0;
    else if ((this.aloft += dt) >= challengeRules.flown) {
      this.flown = true;
      // Up again after touching down: that was a touch and go.
      this.touchdown = null;
    }
    if (this.flown && s.onGround && !this.touchdown) this.touchdown = { x: s.to.x, z: s.to.z, sink: s.sink };
    if (this.touchdown && s.onGround && s.speed < challengeRules.stopped && c.target) return this.end('landed');
    if (this.clock > 2 * c.par + challengeRules.overtime) return this.end('time');
  }

  /** A step on the water: the sugar shaken, and the finish, by a dock or through the last gate. */
  private sail(dt: number, s: Flown) {
    const c = this.course;
    // Capsized: whatever was aboard is in the bay.
    if (s.crashed) {
      this.sugar = 0;
      return this.end('crashed');
    }
    if (c.parts.sugar && s.velocity && dt > 0) this.shake(dt, s.velocity);
    const t = c.target;
    if (t) {
      if (Math.hypot(s.to.x - t.x, s.to.z - t.z) <= t.radius && s.speed < challengeRules.boatStopped) return this.end('delivered');
    } else if (this.next >= c.rings.length) return this.end('finished');
    if (this.clock > 2 * c.par + challengeRules.overtime) return this.end('time');
  }

  /** Spills sugar while the boat is thrown about harder than it can take. */
  private shake(dt: number, v: Point3) {
    const r = sugarRules;
    const was = this.moving;
    this.moving = { x: v.x, y: v.y, z: v.z };
    if (!was) return;
    const k = 1 - Math.exp(-dt / r.smooth);
    for (const axis of ['x', 'y', 'z'] as const) this.jolt[axis] += ((v[axis] - was[axis]) / dt - this.jolt[axis]) * k;
    const over = Math.hypot(this.jolt.x, this.jolt.y, this.jolt.z) - r.limit;
    if (over > 0) this.sugar = Math.max(0, this.sugar - r.rate * over * dt);
  }

  /** The landing so far: where it touched down, from the target. */
  private landing() {
    const t = this.course.target;
    if (!this.touchdown || !t) return null;
    return { distance: Math.hypot(this.touchdown.x - t.x, this.touchdown.z - t.z), sink: this.touchdown.sink };
  }

  private end(reason: Ended['reason']) {
    const landing = reason === 'landed' ? this.landing() : null;
    const onTarget = landing !== null && landing.distance < (this.course.target?.radius ?? challengeRules.target);
    const timed = reason === 'climbed' || reason === 'finished' || reason === 'delivered' || (reason === 'landed' && onTarget);
    const carried = this.course.parts.sugar ? this.sugar : undefined;
    const parts = scoreParts(this.course, {
      rings: this.ringsFlown,
      balloons: this.popped.size,
      climbed: this.climbed,
      time: timed ? this.clock : null,
      landing: onTarget ? landing : null,
      // Only what gets there counts.
      sugar: reason === 'delivered' ? this.sugar : 0,
    });
    this.ended = { reason, parts, total: parts.total, medal: medalFor(parts.total), time: this.clock, ...(carried !== undefined ? { sugar: carried } : {}) };
  }
}

/** Whether the step from `a` to `b` passes through the ring: across its plane, within its radius. */
function crosses(r: Ring, a: Point3, b: Point3) {
  const s0 = (a.x - r.x) * r.dx + (a.z - r.z) * r.dz;
  const s1 = (b.x - r.x) * r.dx + (b.z - r.z) * r.dz;
  if (!(s0 < 0 && s1 >= 0)) return false;
  const t = s0 / (s0 - s1);
  const x = a.x + (b.x - a.x) * t,
    y = a.y + (b.y - a.y) * t,
    z = a.z + (b.z - a.z) * t;
  return Math.hypot(x - r.x, y - r.y, z - r.z) <= r.radius;
}

/** How close the segment from `a` to `b` comes to `p`. */
function segmentDistance(p: Point3, a: Point3, b: Point3) {
  const ab = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
  const l2 = ab.x * ab.x + ab.y * ab.y + ab.z * ab.z;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y + (p.z - a.z) * ab.z) / l2)) : 0;
  return Math.hypot(a.x + ab.x * t - p.x, a.y + ab.y * t - p.y, a.z + ab.z * t - p.z);
}

// -----------------------------------------------------------------------------------------
// The courses

/** A point `distance` m from (x, z) toward a compass `bearing` (degrees, 0 north, 90 east). */
const toward = (from: { x: number; z: number }, bearing: number, distance: number) => {
  const b = (bearing * Math.PI) / 180;
  return { x: from.x + Math.sin(b) * distance, z: from.z - Math.cos(b) * distance };
};
/** The yaw that faces a compass bearing (forward is (−sin yaw, −cos yaw)). */
const yawFor = (bearing: number) => (-bearing * Math.PI) / 180;
/** The wind blowing from a compass bearing at `speed`. */
const windFrom = (bearing: number, speed: number) => {
  const b = ((bearing + 180) * Math.PI) / 180;
  return { x: Math.sin(b) * speed, z: -Math.cos(b) * speed };
};

/** Rings through points in order, each facing from the point before it to the one after. */
function ringsThrough(points: Point3[], before: { x: number; z: number }, after: { x: number; z: number }, radius = challengeRules.ring): Ring[] {
  return points.map((p, i) => {
    const a = i ? points[i - 1] : before,
      b = i < points.length - 1 ? points[i + 1] : after;
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { ...p, dx: (b.x - a.x) / l, dz: (b.z - a.z) / l, radius };
  });
}

/** The length of a route through its points, m, flat. */
const lengthOf = (points: { x: number; z: number }[]) => points.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - points[i].x, p.z - points[i].z), 0);

/** Lat/lon to world meters, as the map build projects them. */
function project(world: MillValley, lat: number, lon: number) {
  void world;
  const rad = Math.PI / 180;
  return { x: (lon + 122.54801) * rad * 6378137 * Math.cos(37.90649 * rad), z: -(lat - 37.90649) * rad * 6378137 };
}

/** The ground's height under (x, z). */
const groundOf = (world: MillValley) => (x: number, z: number) => world.terrain.heightAt(x, z);

/** Every flight challenge: the hang glider's from Gardner Lookout, then the gyrocopter's from Richardson Bay Airfield. */
export function flightCourses(world: MillValley, lookout: Lookout | null): Course[] {
  return [...gliderCourses(world, lookout), ...gyroCourses(world), ...jetpackCourses(world)];
}

/** The hang glider's three challenges, from Gardner Lookout. */
function gliderCourses(world: MillValley, lookout: Lookout | null): Course[] {
  if (!lookout) return [];
  const ground = groundOf(world);
  const top = lookout.summit;
  const at = (p: { x: number; z: number }, y: number): Point3 => ({ x: p.x, y, z: p.z });
  const onGround = (p: { x: number; z: number }): Point3 => ({ x: p.x, y: ground(p.x, p.z), z: p.z });

  // Lookout Glide: down the south-east face and over the valley to Bayfront Park's ball field.
  const bayfront = { ...onGround(project(world, 37.89878, -122.52734)), radius: challengeRules.target };
  const east = lookout.east;
  const glideRings = [300, 900, 1500, 2100, 2700, 3300, 3900, 4500].map((d, i) => {
    const along = toward(east, 127, d);
    // A gentle weave, side to side.
    const side = toward(along, 127 + 90, i % 2 ? 70 : -70);
    return at(i === 0 ? along : side, top.y - 8 - d / 8);
  });
  const lookoutGlide: Course = {
    id: 'lookoutGlide',
    name: 'Lookout Glide',
    craft: 'glider',
    level: 1,
    briefing: 'Run off the east launch, fly the 8 gold rings down the mountain and over the valley, and land on the target at Bayfront Park. Still air today.',
    start: { x: east.x, z: east.z, yaw: east.yaw },
    rings: ringsThrough(glideRings, east, bayfront),
    balloons: [],
    air: { thermals: [] },
    target: bayfront,
    parts: { rings: 40, balloons: 0, climb: 0, time: 20, landing: 40 },
    par: Math.round(lengthOf([east, ...glideRings, bayfront]) / challengeRules.parSpeed),
  };

  // Thermal Climb: three thermals over the south-east slopes, each with a balloon in it.
  const climbWind = windFrom(225, 2);
  const thermals = [
    { ...toward(top, 140, 1100), radius: 95, lift: 4, top: 1300 },
    { ...toward(top, 105, 1700), radius: 85, lift: 3.5, top: 1250 },
    { ...toward(top, 165, 1800), radius: 80, lift: 3.5, top: 1250 },
  ];
  const climbStart = toward(top, 112, 1200);
  /** A balloon on the way into a thermal, `before` m short of it from `from`, at height `y`. */
  const onTheWay = (from: { x: number; z: number }, t: { x: number; z: number }, before: number, y: number): Point3 => {
    const l = Math.hypot(t.x - from.x, t.z - from.z);
    return { x: t.x + ((from.x - t.x) * before) / l, y, z: t.z + ((from.z - t.z) * before) / l };
  };
  const thermalClimb: Course = {
    id: 'thermalClimb',
    name: 'Thermal Climb',
    craft: 'glider',
    level: 2,
    briefing: 'You start in the air below the peak. Find the thermals, the columns of rising air, and circle in them to climb to 3,600 feet. A balloon waits on the way into each one.',
    start: { ...climbStart, y: 650, speed: 14, yaw: Math.atan2(-(thermals[0].x - climbStart.x), -(thermals[0].z - climbStart.z)) },
    rings: [],
    balloons: [onTheWay(climbStart, thermals[0], 250, 540), onTheWay(thermals[0], thermals[1], 250, 880), onTheWay(thermals[1], thermals[2], 250, 980)],
    air: { wind: climbWind, thermals },
    climb: 1097,
    parts: { rings: 0, balloons: 15, climb: 40, time: 45, landing: 0 },
    par: 330,
  };

  // Coast Run: off the west launch to Stinson Beach into a sea breeze, with ridge lift and two thermals.
  const west = lookout.west;
  const stinson = { ...onGround(project(world, 37.89459, -122.63725)), radius: challengeRules.target };
  const coastWind = windFrom(247.5, 3);
  const line = (d: number) => {
    const l = Math.hypot(stinson.x - west.x, stinson.z - west.z);
    return { x: west.x + ((stinson.x - west.x) * d) / l, z: west.z + ((stinson.z - west.z) * d) / l };
  };
  const coastThermals = [
    { ...line(900), radius: 100, lift: 4, top: 1100 },
    { ...line(3000), radius: 100, lift: 4, top: 1100 },
  ];
  const coastRings = [at(line(250), 738), at(line(1500), 860), at(line(2300), 700), at(line(3700), 860), at(line(4900), 600), at(line(5900), 320)];
  const coastRun: Course = {
    id: 'coastRun',
    name: 'Coast Run',
    craft: 'glider',
    level: 3,
    briefing: "A sea breeze is blowing up the mountain's west side. Ride the thermals and the lift off the slopes, fly 6 rings to Stinson Beach, pop the balloons, and land on the target by the beach.",
    start: { x: west.x, z: west.z, yaw: west.yaw },
    rings: ringsThrough(coastRings, west, stinson),
    balloons: [at(line(700), 680), at(line(1900), 810), at(line(2700), 690), at(line(4300), 720), at(line(5400), 420)],
    air: { wind: coastWind, thermals: coastThermals },
    target: stinson,
    parts: { rings: 30, balloons: 10, climb: 0, time: 20, landing: 40 },
    par: Math.round(lengthOf([west, ...coastRings, stinson]) / 10) + 120,
  };
  void yawFor;
  return [lookoutGlide, thermalClimb, coastRun];
}

/**
 * The gyrocopter's three challenges (specs/43-flight-challenges.md#the-gyrocopters-challenges),
 * from Richardson Bay Airfield's runway: a lap of the bay, balloons over Bothin Marsh, and a run
 * down the Sausalito waterfront to Fort Baker's parade ground.
 */
function gyroCourses(world: MillValley): Course[] {
  const field = world.airfields.find((f) => f.name === 'Richardson Bay Airfield' && !f.military);
  if (!field) return [];
  const ground = groundOf(world);
  const r = challengeRules;
  // The runway's south-east end, and the way up it toward the north-west.
  const [a, b] = field.centerline;
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  const up = { x: (b.x - a.x) / length, z: (b.z - a.z) / length };
  const yaw = Math.atan2(-up.x, -up.z);
  const start = { x: a.x + up.x * 40, z: a.z + up.z * 40, yaw };
  const runwayTarget = { x: a.x + (b.x - a.x) / 3, y: field.elevation, z: a.z + (b.z - a.z) / 3, radius: r.gyroTarget };
  const over = (x: number, z: number, height: number): Point3 => ({ x, y: Math.max(ground(x, z), world.waterLevel) + height, z });
  const par = (points: { x: number; z: number }[], speed = r.gyroPar) => Math.round(lengthOf(points) / speed + r.gyroGround);

  // Bay Circuit: a lap of Richardson Bay, low over the water, and in on the final approach.
  const final = { x: a.x - up.x * 600, z: a.z - up.z * 600 };
  const lap = [over(4600, 1450, 45), over(4450, 2450, 50), over(5500, 4000, 40), over(6600, 4300, 40), over(6400, 3000, 45), over(final.x, final.z, 35)];
  const bayCircuit: Course = {
    id: 'bayCircuit',
    name: 'Bay Circuit',
    craft: 'gyro',
    level: 1,
    briefing: "Let the rotor spin up, take off up the runway, and fly a lap of the bay through the 6 rings, low over the water. Then put her down on the target painted on the runway. Still air today.",
    start,
    rings: ringsThrough(lap, start, runwayTarget),
    balloons: [],
    air: { thermals: [] },
    target: runwayTarget,
    parts: { rings: 40, balloons: 0, climb: 0, time: 20, landing: 40 },
    par: par([start, ...lap, runwayTarget]),
  };

  // Marsh Sweep: ten balloons over Bothin Marsh and the shore, in any order, then back to the runway.
  const sweepStart = { x: 4600, z: 2100, y: 150, speed: 30, yaw: yawFor(270) };
  const marsh = [over(4150, 1750, 45), over(3300, 2150, 40), over(2700, 2400, 35), over(2300, 1900, 40), over(2000, 1450, 40), over(1750, 1050, 45), over(2250, 2700, 40), over(2900, 2900, 45), over(3500, 2700, 40), over(4050, 3100, 50)];
  // Par along the nearest balloon each time.
  const route: { x: number; z: number }[] = [sweepStart];
  const left = [...marsh];
  while (left.length) {
    const q = route[route.length - 1];
    left.sort((m, n) => Math.hypot(m.x - q.x, m.z - q.z) - Math.hypot(n.x - q.x, n.z - q.z));
    route.push(left.shift()!);
  }
  const marshSweep: Course = {
    id: 'marshSweep',
    name: 'Marsh Sweep',
    craft: 'gyro',
    level: 2,
    briefing: 'You start in the air over the bay. Pop the 10 balloons over Bothin Marsh and the shore, in any order. Slow right down to turn tight; she won\'t stall. Then land on the runway target. A light breeze from the west.',
    start: sweepStart,
    rings: [],
    balloons: marsh,
    air: { wind: windFrom(270, 4), thermals: [] },
    target: runwayTarget,
    parts: { rings: 0, balloons: 50, climb: 0, time: 20, landing: 30 },
    par: par([...route, final, runwayTarget]),
  };

  // Fort Baker Run: down the bay and the Sausalito waterfront, round Cavallo Point, and in to Fort Baker.
  const fort = { ...ground3(world, project(world, 37.834, -122.477)), radius: r.gyroTarget };
  const waterfront = [over(4700, 1500, 50), over(4600, 2700, 45), over(5300, 3900, 40), over(5850, 4900, 30), over(6300, 5800, 30), over(6550, 6800, 35), over(6900, 7700, 35), over(6700, 8350, 40)];
  const fortBakerRun: Course = {
    id: 'fortBakerRun',
    name: 'Fort Baker Run',
    craft: 'gyro',
    level: 3,
    briefing: "A stiff wind off the ocean, right across the runway. Fly the 8 rings down the bay and along Sausalito's waterfront, round Cavallo Point, pop the balloons on the way, and land short on the target on Fort Baker's parade ground. Watch for sinking air off the hills.",
    start,
    rings: ringsThrough(waterfront, start, fort),
    balloons: [over(5600, 4400, 35), over(6420, 6300, 40), over(6820, 8020, 45)],
    air: { wind: windFrom(247.5, 6), thermals: [] },
    target: fort,
    parts: { rings: 40, balloons: 10, climb: 0, time: 20, landing: 30 },
    par: par([start, ...waterfront, fort], 26),
  };
  return [bayCircuit, marshSweep, fortBakerRun];
}

/**
 * The jet pack's three challenges (specs/43-flight-challenges.md#the-jet-packs-challenges), from
 * Richardson Bay Airfield's runway: rings along it and out over the water, balloons over the
 * bay, and a hop up onto the Tiburon ridge.
 */
function jetpackCourses(world: MillValley): Course[] {
  const field = world.airfields.find((f) => f.name === 'Richardson Bay Airfield' && !f.military);
  if (!field) return [];
  const ground = groundOf(world);
  const r = challengeRules;
  const [a, b] = field.centerline;
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  const up = { x: (b.x - a.x) / length, z: (b.z - a.z) / length };
  // Left of the way up the runway: out over the bay.
  const left = { x: up.z, z: -up.x };
  const start = { x: a.x + up.x * 40, z: a.z + up.z * 40, yaw: Math.atan2(-up.x, -up.z) };
  const pad = { x: a.x + (b.x - a.x) / 3, y: field.elevation, z: a.z + (b.z - a.z) / 3, radius: r.jetTarget };
  /** `along` m up the runway from its south-east end and `out` m to its left, `height` m over the ground or the water. */
  const by = (along: number, out: number, height: number): Point3 => {
    const x = a.x + up.x * along + left.x * out,
      z = a.z + up.z * along + left.z * out;
    return { x, y: Math.max(ground(x, z), world.waterLevel) + height, z };
  };
  const over = (x: number, z: number, height: number): Point3 => ({ x, y: Math.max(ground(x, z), world.waterLevel) + height, z });
  const par = (points: { x: number; z: number }[]) => Math.round(lengthOf(points) / r.jetPar + r.jetGround);

  // Runway Rings: up the runway, out over the water and back to the pad.
  const loop = [by(150, 0, 25), by(400, 0, 35), by(650, 60, 30), by(550, 220, 30), by(300, 200, 25), by(150, 80, 25)];
  const runwayRings: Course = {
    id: 'runwayRings',
    name: 'Runway Rings',
    craft: 'jetpack',
    level: 1,
    briefing: 'Space burns full, Shift holds your height, and W, A, S and D lean you. Fly the 6 rings up the runway and out over the water, then land on the pad. Mind your fuel! Still air.',
    start,
    rings: ringsThrough(loop, start, pad),
    balloons: [],
    air: { thermals: [] },
    target: pad,
    parts: { rings: 40, balloons: 0, climb: 0, time: 20, landing: 40 },
    par: par([start, ...loop, pad]),
  };

  // Bay Balloons: eight over the water south of the runway, in any order, and back to the pad.
  const floating = [by(200, 120, 20), by(350, 250, 25), by(500, 150, 18), by(650, 300, 28), by(800, 200, 22), by(600, 450, 25), by(400, 420, 20), by(250, 320, 30)];
  const route: { x: number; z: number }[] = [start];
  const left8 = [...floating];
  while (left8.length) {
    const q = route[route.length - 1];
    left8.sort((m, n) => Math.hypot(m.x - q.x, m.z - q.z) - Math.hypot(n.x - q.x, n.z - q.z));
    route.push(left8.shift()!);
  }
  const bayBalloons: Course = {
    id: 'bayBalloons',
    name: 'Bay Balloons',
    craft: 'jetpack',
    level: 2,
    briefing: "Pop the 8 balloons floating over the water south of the runway, in any order, and land back on the pad. Lean into the breeze, and don't run dry over the bay!",
    start,
    rings: [],
    balloons: floating,
    air: { wind: windFrom(270, 3), thermals: [] },
    target: pad,
    parts: { rings: 0, balloons: 50, climb: 0, time: 20, landing: 30 },
    par: par([...route, pad]),
  };

  // Ridge Hop: east across the water and up the Tiburon ridge to a pad on its top.
  const ridge = { ...ground3(world, { x: 6790, z: 1600 }), radius: r.jetTarget };
  const hop = [over(6050, 2150, 30), over(6300, 2000, 30), over(6500, 1780, 30), over(6680, 1650, 25)];
  const ridgeHop: Course = {
    id: 'ridgeHop',
    name: 'Ridge Hop',
    craft: 'jetpack',
    level: 3,
    briefing: 'A stiff wind off the ocean today. Hop east across the water and up the Tiburon ridge through the 4 rings, pop the 2 balloons, and land on the pad on the ridge top. It\'s a long climb, so save fuel where you can.',
    start,
    rings: ringsThrough(hop, start, ridge),
    balloons: [over(6180, 2080, 30), over(6600, 1700, 30)],
    air: { wind: windFrom(247.5, 5), thermals: [] },
    target: ridge,
    parts: { rings: 30, balloons: 10, climb: 0, time: 20, landing: 40 },
    par: par([start, ...hop, ridge]),
  };
  return [runwayRings, bayBalloons, ridgeHop];
}

/** Where the speedboat challenges start from, and where Grandma's dock ends. */
export interface BoatRun {
  /** The speedboat's vehicle id. */
  vehicle: string;
  /** The end of Grandma's dock, and the way it points out over the water (a unit vector). */
  dock: { x: number; z: number; ux: number; uz: number };
}

/**
 * Grandma Dot's three speedboat challenges (specs/47-speedboat-challenges.md#the-challenges),
 * from the water off Richardson Bay Marina: the sugar run round Belvedere to her dock, her
 * slalom across the upper bay, and her dash down the Sausalito waterfront to Horseshoe Cove.
 */
export function boatCourses(world: MillValley, boat: BoatRun): Course[] {
  const r = challengeRules;
  const at = (x: number, z: number): Point3 => ({ x, y: world.waterLevel, z });
  // Off the marina's dock, in open water, facing down the bay (east).
  const start = { x: 3790, z: 3285, yaw: yawFor(90) };
  const gates = (points: Point3[], after: { x: number; z: number }) => ringsThrough(points, start, after, r.gate);
  const course = { craft: 'speedboat' as const, vehicle: boat.vehicle, start, balloons: [], air: { thermals: [] } };

  const door = { ...at(boat.dock.x + boat.dock.ux * 15, boat.dock.z + boat.dock.uz * 15), radius: r.dock };
  const round = [at(4500, 3450), at(5600, 4300), at(6600, 4950), at(7900, 5150), at(8200, 4550)];
  const sugarRun: Course = {
    ...course,
    id: 'sugarRun',
    name: "Grandma's Sugar Run",
    level: 1,
    briefing: "The sugar's aboard at the marina. Bring it round Belvedere to my dock and pull up gently. Easy on the turns, dear: knock it about and it spills!",
    rings: gates(round, door),
    target: door,
    parts: { rings: 0, balloons: 0, climb: 0, time: 40, landing: 0, sugar: 60 },
    par: Math.round(lengthOf([start, ...round, door]) / 30 + 20),
  };

  // Ten gates along a line east-south-east over the upper bay, 40 m to either side of it in turn.
  // (Deep water: there's a shoal to the north.)
  const from = { x: 4150, z: 3520 },
    to = { x: 5850, z: 4080 };
  const length = Math.hypot(to.x - from.x, to.z - from.z);
  const u = { x: (to.x - from.x) / length, z: (to.z - from.z) / length };
  const weave = Array.from({ length: 10 }, (_, i) => {
    const along = 180 * i + 150,
      side = i % 2 ? -40 : 40;
    return at(from.x + u.x * along - u.z * side, from.z + u.z * along + u.x * side);
  });
  // Its start line is out in the channel, the first gate straight ahead of it.
  const line = { x: from.x - u.x * 120, z: from.z - u.z * 120, yaw: yawFor((Math.atan2(u.x, -u.z) * 180) / Math.PI) };
  const slalom: Course = {
    ...course,
    start: line,
    id: 'slalom',
    name: "Dot's Slalom",
    level: 2,
    briefing: 'My old race course from the summer of sixty-eight: ten gates weaving across the bay. Pass between every pair of buoys, and be quick about it.',
    rings: ringsThrough(weave, line, at(to.x + u.x * 200, to.z + u.z * 200), r.gate),
    parts: { rings: 60, balloons: 0, climb: 0, time: 40, landing: 0 },
    par: Math.round(lengthOf([line, ...weave]) / 28 + 12),
  };

  const south = [at(4500, 3450), at(5600, 4300), at(6500, 5100), at(6750, 6000), at(6800, 7000), at(6900, 7900), at(6850, 8500)];
  const goldenGate: Course = {
    ...course,
    id: 'goldenGate',
    name: 'Golden Gate Dash',
    level: 3,
    briefing: "My record run, down past the Sausalito waterfront to Horseshoe Cove. Seven gates and no dawdling. Nobody's beaten my time in fifty years.",
    rings: gates(south, at(6800, 9100)),
    parts: { rings: 60, balloons: 0, climb: 0, time: 40, landing: 0 },
    par: Math.round(lengthOf([start, ...south]) / 38 + 10),
  };
  return [sugarRun, slalom, goldenGate];
}

/** A point on the ground. */
const ground3 = (world: MillValley, p: { x: number; z: number }): Point3 => ({ x: p.x, y: world.terrain.heightAt(p.x, p.z), z: p.z });

/** Saved bests, keeping only known challenges with whole scores 0–100 and the medal each earns. */
export function loadChallenges(raw: unknown, ids: readonly string[] = challengeIds): Record<string, { best: number; medal: Medal | null }> {
  const out: Record<string, { best: number; medal: Medal | null }> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!ids.includes(id) || !v || typeof v !== 'object') continue;
    const { best, medal } = v as { best?: unknown; medal?: unknown };
    if (!Number.isInteger(best) || (best as number) < 0 || (best as number) > 100) continue;
    if (medal !== medalFor(best as number)) continue;
    out[id] = { best: best as number, medal: medal as Medal | null };
  }
  return out;
}
