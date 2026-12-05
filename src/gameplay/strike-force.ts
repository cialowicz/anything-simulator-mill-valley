// ★★★★★: the military comes in (specs/32-wanted.md#five-stars-the-military). Three Humvees
// chase you in place of the cruisers, their roof gunners firing the M249; two Apaches circle
// low with the chain gun and Hydra rockets; Spooky, an AC-130, circles high with its 105 mm.
// They shoot in bursts with pauses, missing more the farther and faster you go, so you can
// last a while. Hold out four minutes and they pull out.
import { Quat, V3, clamp } from '../physics/math';
import { gravity } from '../physics/rigid-body';
import { Plane } from '../physics/plane';
import { Helicopter } from '../physics/helicopter';
import { specs, type TurretSpec } from './vehicles';
import { aimOf, muzzleOf, slewTurret, type TurretAim } from './turrets';
import type { BlastPower } from './explosions';
import type { Shot, Simulation, VehicleEntry } from './simulation';

export const strikeRules = {
  /** Police takedowns in one chase that bring the military: ten more past ★★★★. */
  takedowns: 12,
  /** Seconds to hold out before they pull out. */
  holdOut: 240,
  humvees: 3,
  apaches: 2,
  /** Seconds before an Apache shot down is replaced. */
  apacheBack: 30,
  /** A Humvee keeps this far back from you, m, rather than ram. */
  humveeGap: 30,
  apache: {
    /** Over the ground, m, flying at up to `speed` m/s, `ring` m out from you, circling at `circle` m/s. */
    height: 60,
    speed: 60,
    ring: 250,
    circle: 14,
    /** How quickly it changes speed, m/s². */
    accel: 8,
    /** New ones come in from this far off, m. */
    arrive: [900, 1100] as const,
  },
  spooky: {
    /** Its circle around you, m, at this height over the ground below you, m (at least `clear` over its own), at `speed` m/s. */
    radius: 1000,
    height: 650,
    clear: 300,
    speed: 75,
    /** Its circle's middle follows you at up to this, m/s. */
    drift: 25,
  },
  /** Gun rounds: how many to a burst, s between rounds and bursts, the damage of one that hits on foot and its wear to a vehicle, and its chance close in on a still target. */
  guns: {
    lmg: { range: 200, burst: 8, rate: 0.075, pause: 2.5, foot: 4, wear: 12, chance: 0.3 },
    chaingun: { range: 600, burst: 6, rate: 0.1, pause: 3, foot: 6, wear: 20, chance: 0.25 },
  },
  /** Rockets and shells: s between (a pair of rockets), m/s, how far off they land on average, m, and their blast. */
  hydra: { range: 600, every: 10, pair: 0.25, speed: 150, off: 10, power: { damage: 35, radius: 7, shove: 8 } satisfies BlastPower },
  howitzer: { range: 2000, every: 8, first: 8, speed: 470, off: 20, power: { damage: 100, radius: 12, shove: 14 } satisfies BlastPower },
  /** A round's chance at its gun's reach, as a share of close in. */
  farChance: 0.4,
  /** Moving at this, m/s, halves a round's chance (a third at twice it). */
  speedHalf: 10,
  /** Moving at this, m/s, shells and rockets land half again as far off. */
  speedSpread: 40,
  /** In a vehicle, you take this share of a round's wear. */
  cabin: 0.2,
  /** Seeing you: looked along every this many m for anything in the way (Spooky's, from far off, `sightFar`). */
  sight: 1.5,
  sightFar: 3,
  /** Pulled out, aircraft are taken away this far from you, m. */
  gone: 2500,
};

type Gun = keyof typeof strikeRules.guns;

/** The chance one round hits: less with distance (to `farChance` at `range`) and with your speed. */
export function hitChance(base: number, distance: number, range: number, speed: number) {
  const R = strikeRules;
  const far = 1 - (1 - R.farChance) * clamp(distance / range, 0, 1);
  return (base * far) / (1 + Math.abs(speed) / R.speedHalf);
}

/** How far off, on average, a shell or rocket aimed `off` m off lands when you move at `speed`. */
export function spreadAt(off: number, speed: number) {
  return off * (1 + Math.abs(speed) / strikeRules.speedSpread);
}

/** A small seeded random, so a fight plays out the same each time in tests. */
function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const yawOf = (dx: number, dz: number) => Math.atan2(-dx, -dz);

/** A gun's state: seconds to its next round (or burst), rounds left in the burst. */
interface Gunner {
  next: number;
  rounds: number;
  /** Rockets: seconds to the next pair, and rockets left of it. */
  rocket: number;
  pair: number;
}

/** How an aircraft is flown: its place on its circle, and for Spooky the circle's middle. */
interface Flight {
  angle: number;
  center?: { x: number; z: number };
}

export class StrikeForce {
  /** The Apaches and Spooky in the air after you. */
  readonly air: VehicleEntry[] = [];
  /** Seconds left to hold out. */
  left = strikeRules.holdOut;
  /** Rounds, rockets and shells fired: for drawing (taken each frame) and tests. */
  readonly shots: Shot[] = [];
  fired = 0;
  private gunners = new Map<VehicleEntry, Gunner>();
  private flights = new Map<VehicleEntry, Flight>();
  /** Seconds until each Apache shot down is replaced. */
  private apacheIn: number[] = [];
  /** Pulled out: flying away, no longer shooting. */
  private leaving = false;
  private count = 0;
  private readonly rand: () => number;

  constructor(seed = 1) {
    this.rand = random(seed);
  }

  /** Where you are, as they aim: your middle, and how you're moving. */
  private you(sim: Simulation) {
    const c = sim.current;
    if (c && sim.mode === c.id) {
      const b = c.physics.body;
      return { at: b.position, velocity: b.velocity, foot: false };
    }
    const w = sim.walker;
    const v = sim.active;
    return { at: new V3(w.x, w.y + 1, w.z), velocity: new V3(-Math.sin(v.yaw) * v.speed, 0, -Math.cos(v.yaw) * v.speed), foot: true };
  }

  /** They come in: two Apaches from a kilometer off, and Spooky on its circle. */
  start(sim: Simulation) {
    for (let i = 0; i < strikeRules.apaches; i++) this.addApache(sim);
    this.addSpooky(sim);
  }

  private entry(sim: Simulation, model: 'apache' | 'spooky', at: V3, yaw: number): VehicleEntry {
    const spec = specs[model];
    if (spec.kind !== 'plane') throw new Error(model);
    const physics = spec.rotor ? new Helicopter(spec) : new Plane(spec);
    physics.body.position = at;
    physics.body.orientation = Quat.fromYawPitchRoll(yaw);
    physics.airborne = true;
    physics.driven = true;
    physics.controls = { ...physics.controls, throttle: 1 };
    if (physics instanceof Helicopter) physics.rotor = 1;
    const id = `military-${model}-${++this.count}`;
    const e: VehicleEntry = { id, model, spec, spot: { id, model, x: at.x, z: at.z, yaw }, physics, complete: false, taken: false, condition: 100, dents: [], pursuer: true, flown: true };
    this.air.push(e);
    // Spooky lines up before its first shell.
    const first = model === 'spooky' ? strikeRules.howitzer.first : 2;
    this.gunners.set(e, { next: first + this.rand() * 2, rounds: 0, rocket: 4 + this.rand() * 4, pair: 0 });
    sim.addVehicle(e);
    return e;
  }

  private addApache(sim: Simulation) {
    const me = sim.active;
    const [near, far] = strikeRules.apache.arrive;
    const a = this.rand() * 2 * Math.PI,
      d = near + (far - near) * this.rand();
    const x = me.x + Math.cos(a) * d,
      z = me.z + Math.sin(a) * d;
    const y = sim.world.ground(x, z, 1e4).y + strikeRules.apache.height;
    const e = this.entry(sim, 'apache', new V3(x, y, z), yawOf(me.x - x, me.z - z));
    this.flights.set(e, { angle: this.rand() * 2 * Math.PI });
  }

  private addSpooky(sim: Simulation) {
    const me = sim.active;
    const S = strikeRules.spooky;
    const angle = this.rand() * 2 * Math.PI;
    const x = me.x + Math.cos(angle) * S.radius,
      z = me.z + Math.sin(angle) * S.radius;
    const e = this.entry(sim, 'spooky', new V3(x, this.spookyHeight(sim, me, { x, z }), z), -angle);
    this.flights.set(e, { angle, center: { x: me.x, z: me.z } });
  }

  /** Spooky's height: high over the ground below you, and well clear of the hills under it. */
  private spookyHeight(sim: Simulation, me: { x: number; z: number }, at: { x: number; z: number }) {
    const S = strikeRules.spooky;
    const g = (x: number, z: number) => sim.world.ground(x, z, 1e4).y;
    return Math.max(g(me.x, me.z) + S.height, g(at.x, at.z) + S.clear);
  }

  /** Takes aircraft `e` away at once (it leaves the town). */
  remove(sim: Simulation, e: VehicleEntry) {
    const i = this.air.indexOf(e);
    if (i >= 0) this.air.splice(i, 1);
    this.gunners.delete(e);
    this.flights.delete(e);
    sim.dropVehicle(e);
  }

  /**
   * Aircraft `e` was shot down (wrecked or burning): it falls out of the sky under its own
   * physics, out of the strike force, and an Apache is sent again in a while.
   */
  downed(e: VehicleEntry) {
    const i = this.air.indexOf(e);
    if (i < 0) return;
    this.air.splice(i, 1);
    this.gunners.delete(e);
    this.flights.delete(e);
    e.flown = false;
    const p = e.physics;
    if (p instanceof Plane && !p.crashed) p.crash('Shot down');
    p.driven = false;
    p.controls = { ...p.controls, throttle: 0 };
    p.body.wake();
    // Spooky is the only one: once down, it isn't replaced.
    if (e.model === 'apache') this.apacheIn.push(strikeRules.apacheBack);
  }

  /** Pulled out: they stop shooting and fly away. */
  depart() {
    this.leaving = true;
    this.apacheIn = [];
  }

  /** Every aircraft gone at once. */
  end(sim: Simulation) {
    for (const e of [...this.air]) this.remove(sim, e);
  }

  /** One step: the clock, replacements, flying, and every gun. `humvees` are the Humvees chasing you. */
  step(dt: number, sim: Simulation, humvees: VehicleEntry[]) {
    if (this.leaving) return this.flyAway(dt, sim);
    this.left -= dt;
    this.apacheIn = this.apacheIn.map((s) => s - dt);
    while (this.apacheIn.length && this.apacheIn[0] <= 0) {
      this.apacheIn.shift();
      this.addApache(sim);
    }
    const you = this.you(sim);
    for (const e of this.air) {
      if (e.model === 'apache') this.flyApache(e, dt, sim, you.at);
      else this.flySpooky(e, dt, sim, you.at);
    }
    for (const e of humvees) this.aimHumvee(e, dt, you.at);
    for (const e of [...this.air, ...humvees]) this.shoot(e, dt, sim, you);
  }

  /** Low and fast to you, then circling about `ring` m out with its nose on you. */
  private flyApache(e: VehicleEntry, dt: number, sim: Simulation, me: V3) {
    const A = strikeRules.apache;
    const f = this.flights.get(e)!;
    const b = e.physics.body;
    const pos = b.position;
    f.angle += (A.circle / A.ring) * dt;
    const goal = { x: me.x + Math.cos(f.angle) * A.ring, z: me.z + Math.sin(f.angle) * A.ring };
    const dx = goal.x - pos.x,
      dz = goal.z - pos.z;
    const d = Math.hypot(dx, dz) || 1;
    const want = Math.min(A.speed, d * 0.4 + A.circle);
    const v = b.velocity;
    // Toward its place on the circle, changing speed no faster than it can.
    const ax = clamp((dx / d) * want - v.x, -A.accel * dt, A.accel * dt),
      az = clamp((dz / d) * want - v.z, -A.accel * dt, A.accel * dt);
    const vx = v.x + ax,
      vz = v.z + az;
    // Its height over the ground under it and just ahead, or yours if you fly higher.
    const g = (x: number, z: number) => sim.world.ground(x, z, 1e4).y;
    const floor = Math.max(g(pos.x, pos.z), g(pos.x + vx * 3, pos.z + vz * 3)) + A.height;
    const vy = clamp((Math.max(floor, me.y) - pos.y) * 0.8, -8, 25);
    b.velocity = new V3(vx, vy, vz);
    b.position = pos.add(b.velocity.scale(dt));
    // Close in, its nose on you; far off, along its way.
    const facing = Math.hypot(me.x - pos.x, me.z - pos.z) < A.ring * 2.5 ? yawOf(me.x - pos.x, me.z - pos.z) : yawOf(vx, vz);
    const yaw = b.yaw + clamp(wrap(facing - b.yaw), -1.2 * dt, 1.2 * dt);
    // Nose down for speed ahead, banked for speed sideways.
    const ahead = -Math.sin(yaw) * vx - Math.cos(yaw) * vz,
      across = Math.cos(yaw) * vx - Math.sin(yaw) * vz;
    b.orientation = Quat.fromYawPitchRoll(yaw, -clamp(ahead / A.speed, -0.5, 1) * 0.25, -clamp(across / A.speed, -1, 1) * 0.3);
    b.angular = new V3();
    const p = e.physics as Helicopter;
    p.rotor = 1;
    p.rotorAngle = (p.rotorAngle + 8.2 * 2 * Math.PI * dt) % (2 * Math.PI * 1000);
  }

  /** Round and round you, left wing in, banked for its turn, its circle's middle following you. */
  private flySpooky(e: VehicleEntry, dt: number, sim: Simulation, me: V3) {
    const S = strikeRules.spooky;
    const f = this.flights.get(e)!;
    const c = f.center!;
    const dx = me.x - c.x,
      dz = me.z - c.z;
    const d = Math.hypot(dx, dz);
    const move = Math.min(d, S.drift * dt);
    if (d > 0.01) {
      c.x += (dx / d) * move;
      c.z += (dz / d) * move;
    }
    // Left wing in: the angle runs backward, the nose along the circle.
    f.angle -= (S.speed / S.radius) * dt;
    const b = e.physics.body;
    const x = c.x + Math.cos(f.angle) * S.radius,
      z = c.z + Math.sin(f.angle) * S.radius;
    const ahead = { x: x + Math.sin(f.angle) * 200, z: z - Math.cos(f.angle) * 200 };
    const y0 = b.position.y;
    const want = Math.max(this.spookyHeight(sim, me, { x, z }), this.spookyHeight(sim, me, ahead));
    const y = y0 + clamp(want - y0, -10 * dt, 15 * dt);
    const next = new V3(x, y, z);
    b.velocity = next.sub(b.position).scale(1 / dt);
    b.position = next;
    const bank = Math.atan((S.speed * S.speed) / (gravity * S.radius));
    b.orientation = Quat.fromYawPitchRoll(-f.angle, 0, bank);
    b.angular = new V3();
    (e.physics as Plane).engine = 1;
  }

  /** Pulled out: away from you and climbing, gone once far enough. */
  private flyAway(dt: number, sim: Simulation) {
    const me = sim.active;
    for (const e of [...this.air]) {
      const b = e.physics.body;
      const out = new V3(b.position.x - me.x, 0, b.position.z - me.z);
      const d = out.length();
      if (d > strikeRules.gone) {
        this.remove(sim, e);
        continue;
      }
      const dir = d > 1 ? out.scale(1 / d) : new V3(1, 0, 0);
      const speed = e.model === 'apache' ? strikeRules.apache.speed : strikeRules.spooky.speed;
      b.velocity = new V3(dir.x * speed, 5, dir.z * speed);
      b.position = b.position.add(b.velocity.scale(dt));
      b.orientation = Quat.fromYawPitchRoll(yawOf(dir.x, dir.z));
      if (e.physics instanceof Helicopter) e.physics.rotorAngle += 8.2 * 2 * Math.PI * dt;
    }
  }

  /** The Humvee's roof gun swings toward you. */
  private aimHumvee(e: VehicleEntry, dt: number, me: V3) {
    const spec = e.spec.kind === 'car' ? e.spec.turret : undefined;
    if (!spec) return;
    const b = e.physics.body;
    const local = b.orientation.unrotate(me.sub(b.position));
    e.turret ??= { yaw: 0, pitch: 0 };
    slewTurret(e.turret, aimOf(local), spec, dt);
  }

  /** A point in a vehicle's model frame (origin on the ground below its center of gravity), in the world. */
  private modelPoint(e: VehicleEntry, x: number, y: number, z: number) {
    const p = e.physics;
    return p.body.position.add(p.body.orientation.rotate(new V3(x, y - p.cgHeight, z)));
  }

  /** Where a gun's muzzle is, pointing at you: the Humvee's roof gun, the Apache's chin gun, Spooky's howitzer. */
  private muzzle(e: VehicleEntry, me: V3) {
    const spec: TurretSpec | undefined = e.spec.kind === 'car' ? e.spec.turret : e.spec.kind === 'plane' ? e.spec.gun : undefined;
    if (!spec) return e.physics.body.position;
    let aim: TurretAim | undefined = e.turret;
    if (!aim) {
      const b = e.physics.body;
      aim = aimOf(b.orientation.unrotate(me.sub(b.position)));
    }
    const m = muzzleOf(spec, aim);
    return this.modelPoint(e, m.x, m.y, m.z);
  }

  /** Each gun's bursts, rockets and shells at you, if it can see you. */
  private shoot(e: VehicleEntry, dt: number, sim: Simulation, you: { at: V3; velocity: V3; foot: boolean }) {
    const g = this.gunners.get(e) ?? { next: 1 + this.rand() * 2, rounds: 0, rocket: 0, pair: 0 };
    this.gunners.set(e, g);
    if (e.condition <= 0 || e.burning !== undefined) return;
    const from = this.muzzle(e, you.at);
    const distance = from.sub(you.at).length();
    const speed = Math.hypot(you.velocity.x, you.velocity.z);
    if (e.model === 'spooky') {
      g.next -= dt;
      const H = strikeRules.howitzer;
      if (g.next > 0) return;
      g.next = 0.5;
      if (distance > H.range || !sim.canSee(from, you.at, strikeRules.sightFar)) return;
      g.next = H.every * (0.85 + this.rand() * 0.3);
      this.lob(sim, from, you, H.speed, H.off, H.power, true, distance + 150);
      this.shots.push({ weapon: 'cannon', from, to: from, hit: null });
      return;
    }
    if (e.model === 'apache') {
      const R = strikeRules.hydra;
      g.rocket -= dt;
      if (g.pair > 0 && g.rocket <= 0) {
        g.pair--;
        g.rocket = g.pair > 0 ? R.pair : R.every * (0.85 + this.rand() * 0.3);
        const pods = e.spec.kind === 'plane' ? e.spec.rocketPods : undefined;
        const pod = pods?.[g.pair % pods.length];
        const at = pod ? this.modelPoint(e, pod[0], pod[1], pod[2] - 1.5) : from;
        this.lob(sim, at, you, R.speed, R.off, R.power, false, distance + 60);
        this.shots.push({ weapon: 'rockets', from: at, to: at, hit: null });
      } else if (g.pair === 0 && g.rocket <= 0) {
        if (distance <= R.range && sim.canSee(from, you.at, strikeRules.sight)) g.pair = 2;
        else g.rocket = 0.5;
      }
    }
    const gun: Gun = e.model === 'humvee' ? 'lmg' : 'chaingun';
    const G = strikeRules.guns[gun];
    g.next -= dt;
    if (g.next > 0) return;
    if (g.rounds === 0) {
      // A new burst, once it can see you.
      if (distance > G.range || !sim.canSee(from, you.at, strikeRules.sight)) {
        g.next = 0.5;
        return;
      }
      g.rounds = G.burst;
    }
    g.rounds--;
    g.next = g.rounds > 0 ? G.rate : G.pause * (0.8 + this.rand() * 0.4);
    this.fired++;
    const dir = you.at.sub(from).normalize();
    if (this.rand() < hitChance(G.chance, distance, G.range, speed) && sim.canSee(from, you.at, strikeRules.sight)) {
      const to = you.at.add(new V3(this.rand() - 0.5, this.rand() - 0.5, this.rand() - 0.5).scale(0.5));
      sim.policeRound(G.foot, G.wear, to, dir);
      this.shots.push({ weapon: gun, from, to, hit: you.foot ? 'person' : 'vehicle' });
      return;
    }
    // A miss: into the ground a few meters off you, or on past you.
    const a = this.rand() * 2 * Math.PI,
      off = 2 + this.rand() * 5;
    const mx = you.at.x + Math.cos(a) * off,
      mz = you.at.z + Math.sin(a) * off;
    const to = new V3(mx, sim.world.ground(mx, mz, you.at.y + 5).y, mz);
    this.shots.push({ weapon: gun, from, to, hit: 'world' });
  }

  /** A rocket or shell at where you'll be when it gets there, landing a little off. */
  private lob(sim: Simulation, from: V3, you: { at: V3; velocity: V3 }, speed: number, off: number, power: BlastPower, shell: boolean, range: number) {
    const flight = you.at.sub(from).length() / speed;
    const lead = you.at.add(new V3(you.velocity.x, 0, you.velocity.z).scale(flight * 0.8));
    const a = this.rand() * 2 * Math.PI;
    const miss = spreadAt(off, Math.hypot(you.velocity.x, you.velocity.z)) * 2 * this.rand();
    const x = lead.x + Math.cos(a) * miss,
      z = lead.z + Math.sin(a) * miss;
    const to = new V3(x, Math.min(lead.y, sim.world.ground(x, z, lead.y + 5).y + 0.5), z);
    const dir = to.sub(from).normalize();
    sim.rockets.push({ position: from, velocity: dir.scale(speed), travelled: 0, range, power, shell: shell || undefined, police: true });
    this.fired++;
  }
}
