// Shared rigid-body vehicle: sprung wheels with tires, body corners that rest on the ground,
// and circle footprints that collide with buildings and other vehicles.
import type { WheelRotation } from './drivetrain';
import { lateralCurve } from './wheel-rotation';
export { lateralCurve };
import { V3, Quat, clamp } from './math';
import { RigidBody, gravity } from './rigid-body';
import { gripOn, rollingDragOn, type PhysicsWorld, type Snow, type Surface, type Tires } from './world';

export interface WheelSetup {
  /** Wheel center at rest in the model frame (origin on the ground below the CG). */
  position: V3;
  radius: number;
  travel: number;
  /** Static load on this wheel in newtons. */
  load: number;
  springHz: number;
  dampingRatio: number;
  front: boolean;
  /** Slip angle of the tire's peak grip, radians (8° unless given). */
  peakSlip?: number;
  /** A stiffer performance tire on pavement. */
  pavementSlip?: number;
}

const carPeakSlip = 8 * (Math.PI / 180);
/** How much loose material piles up against a sliding tire. */
const digIn: Partial<Record<Surface, number>> = { dirt: 0.5, grass: 0.75, sand: 1, mud: 1 };
/** Left with its brakes set, creeping slower than `creep` (m/s, rad/s) counts as stopped. */
export const brakedRules = { creep: 0.3 };


/**
 * Physical handling's tire constants (specs/67-dynamics-lab.md#tires): grip and cornering
 * stiffness per newton fall off with load, a steered tire builds its force more slowly through the
 * steering's give, and drive and brake force take side force along a friction ellipse.
 */
export const physicalTires = {
  /** Grip per newton lost per unit of load over nominal (dfz). */
  gripFall: 0.12,
  /** Cornering stiffness per newton lost per unit of dfz: faster than grip, as on real tires. */
  stiffnessFall: 0.35,
  /** The steered axle's cornering stiffness, as a share of the tire's own. */
  compliance: 0.9,
  /** The range dfz is held to. */
  least: -0.8,
  most: 1.5,
  /** Share of its grip a spinning tire pulls with (a quarter of its side force left). */
  spin: 0.97,
  /** ABS: the most of its grip a tire brakes with. */
  abs: 0.9,
  /** How quickly sideways slip reduces longitudinal force, per multiple of peak slip. */
  driveSlip: 0.45,
  brakeSlip: 0.65,
  /** Traction control: the most of its grip a driven tire gets. */
  traction: 0.8,
};

/** One tire under physical handling: its load sensitivity about a nominal load shared by every wheel of the vehicle. */
export class PhysicalTire {
  constructor(
    /** Nominal load, N: a quarter of the vehicle's weight. */
    readonly nominal: number,
    /** Cornering stiffness as a share of the tire's own (the steered axle's compliance). */
    readonly stiffness: number,
    /** Full pedal force per newton of actual load for a bike's linked brakes. */
    readonly linkedBrake?: number,
    /** Lateral sampling point on a narrow tire. Placement still uses the support span. */
    readonly tread?: number,
    /** Tread multiplier for each exposed loose surface. */
    readonly terrain?: Partial<Record<Surface, number>>,
  ) {}

  /** Load over nominal, as a share of nominal. */
  dfz(load: number) {
    return clamp(load / this.nominal - 1, physicalTires.least, physicalTires.most);
  }

  /** Peak force, N, at friction coefficient `mu` under `load`. */
  grip(mu: number, load: number) {
    return mu * load * (1 - physicalTires.gripFall * this.dfz(load));
  }

  /** Slip angle of peak force, rad: peak force over cornering stiffness, `peak` at nominal load. */
  peakSlip(peak: number, load: number) {
    const dfz = this.dfz(load);
    return (peak / this.stiffness) * (1 - physicalTires.gripFall * dfz) / (1 - physicalTires.stiffnessFall * dfz);
  }
}

export class Wheel {
  /** Wheel center at rest relative to the center of gravity, body frame. */
  readonly rest: V3;
  readonly radius: number;
  readonly travel: number;
  readonly front: boolean;
  /** -1 for the left side, 1 for the right. */
  readonly side: number;
  readonly stiffness: number;
  readonly damping: number;
  readonly preload: number;
  private readonly defaultSlip: number;
  private readonly pavementSlip: number;
  get peakSlip() {
    return this.surface === 'pavement' && !this.snow ? this.pavementSlip : this.defaultSlip;
  }
  contact = false;
  /** Spring compression beyond rest in meters (positive is compressed). */
  compression = 0;
  private lastCompression = 0;
  load = 0;
  /** Actual forces and available grip at a contact patch, for a shared tire heat gauge. */
  patch?: { slip: number; longitudinal: number; lateral: number; limit: number; requestedBrake?: number; deliveredBrake?: number };
  steer = 0;
  spin = 0;
  /** How fast the tire turns, rad/s, rolling forward positive (0 when locked). */
  rate = 0;
  /**
   * How far the wheel center sits above its rest position along the body's up axis, m:
   * positive when the spring is compressed, negative when it hangs in the air.
   */
  rise = 0;
  skidding = false;
  /** Share of sideways travel the tire feels: none while flick handling bends the path (specs/82-driving-model.md#flick-handling). */
  sideShare = 1;
  /** How near its grip it's working there, 0-1: it sings before it slides. */
  effort = 0;
  /** Raised into the airplane (retractable gear up or moving): it touches nothing. */
  stowed = false;
  /** How fast the tire slides over the ground (sideways, or all of it when locked), m/s. */
  slide = 0;
  surface: Surface = 'pavement';
  /** How wet the ground under the tire is (0 to 1), and the grip that leaves it. */
  wetness = 0;
  surfaceGrip = 1;
  private tread = 1;
  /** Snow, slush or ice under the tire (specs/48-seasons.md#grip), or null on bare ground. */
  snow: Snow | null = null;
  /** What the tire is (set by its vehicle). */
  tires: Tires = 'standard';
  /** Under physical handling, the slip angle of peak force at the last step's load, rad. */
  physicalPeak = 0;
  groundY = 0;
  /** Ground normal under the wheel at the last step. */
  normal = new V3(0, 1, 0);
  /** Wheel center in world space after the last step: on its strut, `rise` above rest. */
  center = new V3();
  readonly brakeDrop: number;
  rotation?: WheelRotation;

  /** The spot's own rolling drag, where it has one (a circuit's gravel bed). */
  private ownDrag?: number;
  /** Rolling drag at `speed`, m/s, as a share of the wheel's load. */
  rollingDrag(speed: number, floats = false) {
    if (this.ownDrag !== undefined) return this.ownDrag * clamp(speed / 10, 0.25, 1);
    return rollingDragOn(this.surface, this.wetness, floats ? null : this.snow);
  }

  get digging() {
    return Math.max(0, 1 - this.tread) * (digIn[this.surface] ?? 0);
  }

  // Tracks and aircraft landing gear use the simpler ground contact.
  constructor(setup: WheelSetup, cgHeight: number, readonly physical: PhysicalTire | null = null) {
    this.rest = new V3(setup.position.x, setup.position.y - cgHeight, setup.position.z);
    // The suspension model applies forces at the hub. On very low cars that
    // can put the brake force above the CG and unload the front under braking.
    // Keep a minimum pitch arm of 12% of CG height at rest. Linked brakes
    // use the rider's pitch model instead.
    this.brakeDrop = physical && physical.linkedBrake === undefined ? Math.max(0, this.rest.y + 0.12 * cgHeight) : 0;
    this.radius = setup.radius;
    this.travel = setup.travel;
    this.front = setup.front;
    this.side = Math.sign(setup.position.x) || 1;
    const mass = setup.load / gravity;
    const omega = 2 * Math.PI * setup.springHz;
    this.stiffness = mass * omega * omega;
    this.damping = 2 * setup.dampingRatio * Math.sqrt(this.stiffness * mass);
    this.preload = setup.load / this.stiffness;
    this.defaultSlip = setup.peakSlip ?? carPeakSlip;
    this.pavementSlip = setup.pavementSlip ?? this.defaultSlip;
  }

  /** Sample the contact and suspension before the vehicle chooses forces for any wheel. */
  sampleGround(body: RigidBody, world: PhysicsWorld, dt: number) {
    const up = body.up;
    const down = up.scale(-1);
    const local = this.rest.addScaled(new V3(0, 1, 0), this.travel);
    local.x = this.physical?.tread ?? local.x;
    const mount = body.toWorld(local);
    const hit = world.ground(mount.x, mount.z, mount.y);
    const n = hit.normal;
    this.groundY = hit.y;
    this.normal = n;
    this.surface = hit.surface;
    this.wetness = hit.dry ? 0 : world.wetness ?? 0;
    this.snow = hit.dry ? null : world.snowAt?.(mount.x, mount.z, hit.surface) ?? null;
    this.surfaceGrip = gripOn(hit.surface, this.wetness, this.snow, this.tires) * (world.gripAt?.(mount.x, mount.z) ?? 1);
    this.tread = this.snow ? 1 : this.physical?.terrain?.[hit.surface] ?? 1;
    this.surfaceGrip *= this.tread;
    if (hit.grip !== undefined) this.surfaceGrip = hit.grip;
    if (hit.tread !== undefined) this.tread = hit.tread;
    this.ownDrag = hit.drag;
    const facing = -n.dot(down);
    const reach = this.travel + this.preload;
    // Distance from the mount to the wheel center along the strut.
    const above = n.dot(mount.sub(new V3(mount.x, hit.y, mount.z)));
    const s = facing > 0.2 ? (above - this.radius) / facing : Infinity;
    const wasContact = this.contact;
    this.contact = !this.stowed && s < reach;
    const length = clamp(s, 0, reach);
    this.center = mount.addScaled(down, length);
    this.rise = this.travel - length;
    this.skidding = false;
    this.slide = 0;
    if (!this.contact) {
      this.load = 0;
      this.compression = this.lastCompression = -this.preload;
      return;
    }
    this.compression = this.travel - s;
    const rate = wasContact ? (this.compression - this.lastCompression) / dt : 0;
    this.lastCompression = this.compression;
    let load = this.stiffness * (this.preload + this.compression) + this.damping * rate;
    if (s < 0) load += this.stiffness * 12 * -s;
    this.load = Math.max(0, load);
  }

  /** Drive and brake requests are forces in newtons except for a bike's linked brake pedal fraction. */
  applyForces(
    body: RigidBody,
    dt: number,
    drive: number,
    brake: number,
    locked: boolean,
    grip: number,
    rolling: number,
    traction = true,
  ) {
    const { normal: n, load, surface } = this;
    const linked = this.physical?.linkedBrake;
    if (this.patch) {
      this.patch.requestedBrake = linked === undefined ? brake : 0;
      this.patch.deliveredBrake = 0;
    }
    if (!this.contact) {
      if (this.patch) this.patch.longitudinal = this.patch.lateral = this.patch.limit = this.patch.slip = 0;
      this.rate = locked ? 0 : this.spinRate(body);
      this.spin = (this.spin + this.rate * dt) % (2 * Math.PI);
      return;
    }
    if (linked !== undefined) {
      brake *= linked * load;
      if (this.patch) this.patch.requestedBrake = brake;
    }

    // Tire frame on the ground plane.
    const heading = body.orientation.rotate(new V3(Math.sin(this.steer), 0, -Math.cos(this.steer)));
    const forward = heading.reject(n).normalize();
    const lateral = forward.cross(n);
    const at = this.center;
    const v = body.pointVelocity(at).reject(n);
    const vLong = v.dot(forward),
      vLat = v.dot(lateral);
    const mu = grip * this.surfaceGrip;
    const tire = this.physical;
    const limit = tire ? tire.grip(mu, load) : mu * load;
    // A sliding tire pushes loose material ahead of it. Recover part of the
    // tread penalty under braking and sideways scrub, never as extra thrust.
    const dig = this.digging;
    const brakeLimit = limit * (1 + dig);
    let patchLimit = limit;
    let fLong: number, fLat: number;
    const slide = Math.hypot(vLong, vLat);
    if (tire) this.physicalPeak = tire.peakSlip(this.peakSlip, load);
    if (locked) {
      // Fade friction continuously to zero at rest. A locked tire cannot transmit engine thrust.
      patchLimit = brakeLimit;
      const f = 0.85 * brakeLimit / Math.max(slide, 0.5);
      fLong = -vLong * f;
      fLat = -vLat * f;
      this.skidding = slide > 2;
      this.slide = slide;
    } else if (tire) {
      // Physical: the side force for the slip, then the friction ellipse with the drive or brake
      // force asked of it (specs/67-dynamics-lab.md#tires).
      const slip = Math.atan2(vLat, Math.max(Math.abs(vLong), 1));
      const sideLimit = limit * (1 + dig * Math.min(1, Math.abs(vLat) / 2));
      const pure = -sideLimit * lateralCurve(slip, this.physicalPeak, surface === 'pavement' && !this.snow ? this.wetness : 0);
      const resist = Math.min(1, Math.abs(vLong) / 0.3);
      const brakeForce = -Math.sign(vLong) * Math.min(brake, physicalTires.abs * brakeLimit) * resist;
      const roll = -Math.sign(vLong) * rolling * load * resist;
      let want = drive + brakeForce + roll;
      // Hold still on slopes when braking at a standstill.
      if (brake > 0 && Math.abs(vLong) < 0.3) want -= vLong * Math.min(brake, brakeLimit) * 3;
      const braking = Math.abs(brakeForce) > Math.abs(drive);
      const longLimit = braking ? brakeLimit : limit;
      let cap = braking ? physicalTires.abs : traction ? physicalTires.traction : physicalTires.spin;
      // On wet loose ground the driven rear wheels can sustain a slide even
      // after the driver straightens out. Keep grip in reserve as slip builds.
      if (traction && !braking && drive > 0 && !this.front && linked === undefined &&
          this.wetness > 0 && !this.snow && surface !== 'pavement' && surface !== 'ice') {
        const slide = clamp(1.5 * Math.abs(slip) / this.physicalPeak, 0, 1);
        cap *= 1 - 0.8 * clamp(this.wetness, 0, 1) * slide;
      }
      const demand = longLimit > 0 ? Math.min(Math.abs(want) / longLimit, cap) : 0;
      // Combined slip works both ways. As the tire scrubs sideways it transmits less
      // thrust or braking. Otherwise braking along a sharply steered wheel can produce
      // more outward force than the contact patch has left to turn the car.
      const cross = (braking ? physicalTires.brakeSlip : physicalTires.driveSlip) * slip / this.physicalPeak;
      const r = demand / Math.hypot(1, cross);
      fLong = Math.sign(want) * r * longLimit;
      // Attribute the same reduction from saturation and combined slip to
      // the service brake as to the whole longitudinal request.
      if (braking && want && (this.patch || this.brakeDrop)) {
        const delivered = brakeForce * Math.min(1, Math.abs(fLong / want));
        if (this.patch) this.patch.deliveredBrake = Math.abs(delivered);
        if (this.brakeDrop) body.applyTorque(lateral.scale(this.brakeDrop * delivered));
      }
      fLat = pure * Math.sqrt(Math.max(0, 1 - r * r));
      // Telemetry reports one envelope for both axes.
      patchLimit = Math.max(longLimit, sideLimit);
      this.skidding = (Math.abs(slip) > this.physicalPeak * 1.05 || demand >= physicalTires.spin - 1e-6) && slide > 3;
      this.slide = Math.abs(vLat);
    } else {
      const slip = Math.atan2(vLat, Math.max(Math.abs(vLong), 1));
      // Wet pavement lets go suddenly past the peak; snow and ice let go gently, so a slide comes back.
      fLat = -limit * lateralCurve(slip, this.peakSlip, surface === 'pavement' && !this.snow ? this.wetness : 0);
      const resist = Math.min(1, Math.abs(vLong) / 0.3);
      // ABS: the brakes get only the grip cornering leaves, so a tire braking hard in a turn
      // keeps its side force. Asking for more cut both by the friction circle below, the side
      // force to about 40%: no steering under braking, and the tail stepped out.
      const left = Math.sqrt(Math.max(0, limit * limit - fLat * fLat));
      const brakeForce = -Math.sign(vLong) * Math.min(brake, left) * resist;
      const roll = -Math.sign(vLong) * rolling * load * resist;
      // Tracks can drive only with the grip left after scrubbing sideways.
      const spare = left * 0.95;
      fLong = clamp(drive, -spare, spare) + brakeForce + roll;
      // Hold still on slopes when braking at a standstill.
      if (brake > 0 && Math.abs(vLong) < 0.3) fLong -= vLong * Math.min(brake, limit) * 3;
      const total = Math.hypot(fLong, fLat);
      if (total > limit) {
        fLong *= limit / total;
        fLat *= limit / total;
      }
      this.skidding = Math.abs(slip) > this.peakSlip * 1.6 && slide > 3;
      this.slide = Math.abs(vLat);
    }
    if (this.patch) {
      this.patch.slip = Math.atan2(vLat, Math.max(Math.abs(vLong), 1));
      this.patch.longitudinal = fLong;
      this.patch.lateral = Math.abs(fLat);
      this.patch.limit = patchLimit;
    }
    body.applyForce(n.scale(load).add(forward.scale(fLong)).add(lateral.scale(fLat)), at);
    if (linked !== undefined && fLong < 0 && vLong > 0) {
      // Rider moves low and rearward under deceleration. Offset part of
      // the pitch moment without adding grip or changing the braking force.
      body.applyLocalTorque(new V3(0.55 * fLong * this.rest.y, 0, 0));
    }
    this.rate = locked ? 0 : vLong / this.radius;
    this.spin = (this.spin + this.rate * dt) % (2 * Math.PI);
  }

  /**
   * Puts the center back on its strut under the body where it is now. `sampleGround` finds it
   * before the body moves, so without this the wheel trails by speed × step.
   */
  follow(body: RigidBody) {
    this.center = body.toWorld(this.rest.addScaled(new V3(0, 1, 0), this.rise));
  }

  /** At rest under the body: placed, parked or carried. */
  settle(body: RigidBody) {
    // The next damper velocity starts from rest, even after a heavily loaded turn.
    if (this.rotation) this.compression = this.lastCompression = 0;
    this.rise = 0;
    this.center = body.toWorld(this.rest);
  }

  private spinRate(body: RigidBody) {
    return body.velocity.dot(body.forward) / this.radius;
  }
}

export interface Circle {
  /** Center in the model frame (y ignored). */
  z: number;
  x: number;
  radius: number;
  /** Heights above the ground it covers, when not the whole body's (a big airplane's wing). */
  y0?: number;
  y1?: number;
}

/**
 * Base class for cars and aircraft. Subclasses add drivetrain or aerodynamic forces in
 * `applyForces` and pick wheel inputs in `wheelInputs`.
 */
export abstract class Vehicle {
  readonly body: RigidBody;
  wheels: Wheel[] = [];
  /** Hull points in the model frame that rest on the ground when the vehicle tips. */
  protected hull: V3[] = [];
  protected circles: Circle[] = [];
  /** Height range of the body above the ground, model frame. */
  protected bottom = 0.2;
  protected top = 1.5;
  /** Seconds the vehicle has been nearly still while not driven. */
  private stillTime = 0;
  driven = false;
  /** Its tires (specs/48-seasons.md#snow-tires-and-chains): standard unless fitted otherwise. */
  tires: Tires = 'standard';
  /** Rides on top of powder, with no drag from its depth (a snowmobile). */
  protected floatsOnSnow = false;
  /** Strongest impact this step, m/s, as the speed change it forced on this vehicle: for damage and hurt. */
  impact = 0;
  /** Strongest closing speed of a crash this step, m/s, however it was shared: how loud it was. */
  loud = 0;
  /** Where the strongest impact happened, with the normal pushing into the body. */
  contact: { point: V3; normal: V3 } | null = null;

  /** Records an impact if it's the strongest this step: what this vehicle felt, and the crash's closing speed. */
  hit(speed: number, point: V3, normal: V3, closing = speed) {
    this.loud = Math.max(this.loud, closing);
    if (speed <= this.impact) return;
    this.impact = speed;
    this.contact = { point, normal };
  }
  hullContact = false;

  constructor(
    mass: number,
    inertia: V3,
    readonly cgHeight: number,
  ) {
    this.body = new RigidBody(mass, inertia);
  }

  protected abstract applyForces(dt: number, world: PhysicsWorld): void;
  /** Runs right after the body moves each step, for constraints such as a bike's balance. */
  protected afterIntegrate(_dt: number) {}
  protected abstract wheelInput(
    wheel: Wheel,
    index: number,
  ): { drive: number; brake: number; locked: boolean; grip: number; traction?: boolean };

  /** Model-frame point to world space. */
  toWorld(p: V3) {
    return this.body.toWorld(new V3(p.x, p.y - this.cgHeight, p.z));
  }

  /** Forward speed in m/s (negative when reversing). */
  get speed() {
    return this.body.velocity.dot(this.body.forward);
  }

  /** Rests the vehicle on the ground at (x, z) facing `yaw`, settled and asleep. */
  /** Sets the vehicle down at rest, on the highest ground below `fromY` (the top of the world by default). */
  place(world: PhysicsWorld, x: number, z: number, yaw: number, fromY = 1e4) {
    const b = this.body;
    // Fit the body to the ground under its wheels.
    let orientation = Quat.fromYawPitchRoll(yaw);
    let y = world.ground(x, z, fromY).y;
    for (let pass = 0; pass < 3; pass++) {
      const heights = this.wheels.map((w) => {
        const p = orientation.rotate(new V3(w.rest.x, 0, w.rest.z));
        return { p, y: world.ground(x + p.x, z + p.z, fromY).y };
      });
      // Least-squares plane through the wheel contact heights.
      let sx = 0,
        sz = 0,
        sy = 0,
        sxx = 0,
        szz = 0,
        sxz = 0,
        sxy = 0,
        szy = 0;
      for (const { p, y: h } of heights) {
        sx += p.x;
        sz += p.z;
        sy += h;
        sxx += p.x * p.x;
        szz += p.z * p.z;
        sxz += p.x * p.z;
        sxy += p.x * h;
        szy += p.z * h;
      }
      const n = heights.length;
      const mx = sx / n,
        mz = sz / n,
        my = sy / n;
      const cxx = sxx / n - mx * mx,
        czz = szz / n - mz * mz,
        cxz = sxz / n - mx * mz;
      const cxy = sxy / n - mx * my,
        czy = szy / n - mz * my;
      const det = cxx * czz - cxz * cxz || 1;
      const gx = (cxy * czz - czy * cxz) / det,
        gz = (czy * cxx - cxy * cxz) / det;
      y = my - gx * mx - gz * mz;
      orientation = Quat.fromUpAndYaw(new V3(-gx, 1, -gz), yaw);
    }
    b.orientation = orientation;
    b.position = new V3(x, y, z).add(orientation.rotate(new V3(0, this.cgHeight, 0)));
    b.velocity = new V3();
    b.angular = new V3();
    for (const w of this.wheels) {
      w.compression = 0;
      w.contact = true;
      w.load = w.stiffness * w.preload;
      w.rate = 0;
      w.settle(b);
    }
    b.sleeping = true;
    this.stillTime = 0;
  }

  /** Moved by hand rather than by physics (riding in a cargo hold): wheels at rest under the body. */
  carried() {
    for (const w of this.wheels) w.settle(this.body);
  }

  step(dt: number, world: PhysicsWorld) {
    this.impact = 0;
    this.loud = 0;
    this.contact = null;
    this.hullContact = false;
    if (this.body.sleeping) return;
    // Braking and off-road traction can depend on more than one contact.
    for (const w of this.wheels) {
      w.tires = this.tires;
      w.sampleGround(this.body, world, dt);
    }
    this.applyWheelForces(dt);
    this.groundHull(world);
    this.floatInWater(world);
    this.applyForces(dt, world);
    this.body.integrate(dt);
    this.afterIntegrate(dt);
    this.collideBuildings(world);
    for (const w of this.wheels) w.follow(this.body);
    // Fall asleep when left alone and still, so parked vehicles never creep.
    // On its side or roof the body's grip holds it only by sliding, so it settles into a slow
    // pivot rather than stopping dead: let that count as still, or it creeps downhill for good.
    const onBody = this.hullContact && !this.wheels.some((w) => w.contact);
    // Braked on a slope its tires can hold, a barely creeping vehicle has stopped: the tires'
    // friction eases off near a standstill (so they never jitter), which lets it creep on
    // forever down a steep grade.
    const held = this.braced() && this.body.velocity.length() < brakedRules.creep && this.body.angular.length() < brakedRules.creep;
    const still = held || (this.body.velocity.length() < (onBody ? 0.15 : 0.06) && this.body.angular.length() < (onBody ? 0.2 : 0.06));
    this.stillTime = !this.driven && still ? this.stillTime + dt : 0;
    if (this.stillTime > 1 && this.resting()) {
      this.body.sleeping = true;
      this.body.velocity = new V3();
      this.body.angular = new V3();
    }
  }

  protected applyWheelForces(dt: number) {
    this.wheels.forEach((w, i) => {
      const input = this.wheelInput(w, i);
      const rolling = w.rollingDrag(Math.abs(this.speed), this.floatsOnSnow);
      w.applyForces(this.body, dt, input.drive, input.brake, input.locked, input.grip, rolling, input.traction);
    });
  }

  /** True when its brakes are set and its tires grip well enough to hold it where it stands. */
  protected braced() {
    return false;
  }

  /** True when held up by something (wheels, or the body on its side or roof), so it may fall asleep when still. */
  protected resting() {
    return this.hullContact || this.wheels.some((w) => w.contact);
  }

  /** True while any hull point is under the water. */
  wet = false;

  /**
   * Water holds a vehicle up, but only to 90% of its weight, so it settles slowly; heavy
   * drag on every hull point under the surface slows it (sinking ≤ ~0.5 m/s) and stops it
   * tumbling.
   */
  protected floatInWater(world: PhysicsWorld) {
    const b = this.body;
    const under: V3[] = [];
    for (const p of this.hull) {
      const w = this.toWorld(p);
      if (w.y < world.waterLevel) under.push(w);
    }
    this.wet = under.length > 0;
    if (!this.wet) return;
    const share = under.length / this.hull.length;
    const each = (0.9 * b.mass * gravity * share) / under.length;
    for (const w of under) {
      const v = b.pointVelocity(w);
      b.applyForce(new V3(0, each, 0).add(v.scale((-b.mass * 3.2) / this.hull.length)), w);
    }
  }

  /**
   * How far above a hull point a deck counts as the ground under it, m. A boat's is below the
   * point, so a dock it noses under never lifts it onto the deck.
   */
  protected hullReach = 0.5;

  /** Stiff, damped, frictional contacts for hull points that dip below the ground. */
  private groundHull(world: PhysicsWorld) {
    const b = this.body;
    const k = b.mass * gravity * 25;
    const c = 2 * Math.sqrt(k * b.mass) * 0.35;
    for (const p of this.hull) {
      const w = this.toWorld(p);
      const hit = world.ground(w.x, w.z, w.y + this.hullReach);
      const depth = (hit.y - w.y) * hit.normal.y;
      if (depth <= 0) continue;
      this.hullContact = true;
      const v = b.pointVelocity(w);
      const vn = v.dot(hit.normal);
      this.hit(-vn, w, hit.normal);
      const fn = Math.max(0, k * depth - c * vn);
      const vt = v.reject(hit.normal);
      const st = vt.length();
      // Full grip from a crawl up, so a car on its roof holds on a slope rather than creeping.
      const friction = st > 1e-6 ? vt.scale((-0.6 * fn * Math.min(1, st / 0.05)) / st) : new V3();
      b.applyForce(hit.normal.scale(fn).add(friction), w);
    }
  }

  /** World-space footprint circles for collisions. */
  footprint(): KinematicBox['circles'] {
    const b = this.body;
    const y0 = b.position.y - this.cgHeight + this.bottom,
      y1 = b.position.y - this.cgHeight + this.top;
    const base = b.position.y - this.cgHeight;
    return this.circles.map((c) => {
      const p = b.toWorld(new V3(c.x, 0, c.z));
      // Some circles (a big airplane's wings) cover only their own heights.
      return { x: p.x, z: p.z, radius: c.radius, y0: c.y0 === undefined ? y0 : base + c.y0, y1: c.y1 === undefined ? y1 : base + c.y1 };
    });
  }

  private collideBuildings(world: PhysicsWorld) {
    const b = this.body;
    const start = b.position;
    for (const c of this.footprint()) {
      // Each circle where the pushes before it have moved it: nose-on into a wall, the first
      // circle backs the car out and the rest find themselves clear, rather than each pushing
      // the full depth again.
      const x = c.x + b.position.x - start.x,
        z = c.z + b.position.z - start.z;
      const contact = world.solid(x, z, c.radius, c.y0, c.y1);
      if (!contact) continue;
      const n = new V3(contact.nx, 0, contact.nz);
      b.position = b.position.addScaled(n, contact.depth);
      const at = new V3(x - n.x * c.radius, b.position.y, z - n.z * c.radius);
      const load = c.pin ?? at;
      const vn = b.pointVelocity(load).dot(n);
      if (vn >= 0) continue;
      // Padding takes the normal speed out of the car with very little
      // spring-back. Keep the full closing speed for sound. Only the load
      // transmitted through the cushion counts toward damage and injury.
      if (contact.padded) {
        this.hit(Math.min(7.5, -vn * 0.18), at, n, -vn);
        Vehicle.impulse(b, null, load, n, vn, 0.012, 0.14);
      } else {
        this.hit(-vn, at, n);
        Vehicle.impulse(b, null, load, n, vn, 0.2, 0.3);
      }
    }
  }

  /**
   * Resolves an impact along `n` (pointing toward `a`) at `at`; `b` null is immovable, moving
   * at `moving` (traffic) or still.
   */
  static impulse(a: RigidBody, b: RigidBody | null, at: V3, n: V3, vn: number, restitution: number, friction: number, moving?: V3, atB = at) {
    const inverse = a.inverseMassAt(at, n) + (b ? b.inverseMassAt(atB, n) : 0);
    const j = (-(1 + restitution) * vn) / inverse;
    a.applyImpulse(n.scale(j), at);
    b?.applyImpulse(n.scale(-j), atB);
    // Coulomb friction along the sliding direction, against how the other surface moves: a
    // car alongside going your way doesn't drag on you.
    const rel = a.pointVelocity(at).sub(b ? b.pointVelocity(atB) : (moving ?? new V3()));
    const tangent = rel.reject(n);
    const slide = tangent.length();
    if (slide < 1e-4) return;
    const t = tangent.scale(1 / slide);
    const inverseT = a.inverseMassAt(at, t) + (b ? b.inverseMassAt(atB, t) : 0);
    const jt = Math.min(slide / inverseT, friction * j);
    a.applyImpulse(t.scale(-jt), at);
    b?.applyImpulse(t.scale(jt), atB);
  }

  /** The part of a crash's speed change along `n` at `at` that `a` takes, against `b`: 0–1. */
  static share(a: RigidBody, b: RigidBody, at: V3, n: V3, atB = at) {
    const ia = a.inverseMassAt(at, n),
      ib = b.inverseMassAt(atB, n);
    return ia / (ia + ib);
  }

  /** How fast `a`'s footprint closes on `other`'s where they overlap, m/s: 0 if they don't. */
  static closing(a: Vehicle, other: KinematicBox): number {
    let most = 0;
    for (const ca of a.footprint())
      for (const cb of other.circles) {
        if (ca.y1 < cb.y0 || cb.y1 < ca.y0) continue;
        const dx = ca.x - cb.x,
          dz = ca.z - cb.z;
        const d = Math.hypot(dx, dz);
        if (d >= ca.radius + cb.radius || d < 1e-6) continue;
        const n = new V3(dx / d, 0, dz / d);
        const at = new V3(cb.x + n.x * cb.radius, a.body.position.y, cb.z + n.z * cb.radius);
        most = Math.max(most, -a.body.pointVelocity(ca.pin ?? at).sub(other.velocity).dot(n));
      }
    return most;
  }

  /** Whether `a`'s footprint overlaps `other`'s at all. */
  static touches(a: Vehicle, other: Vehicle | KinematicBox): boolean {
    const others = other instanceof Vehicle ? other.footprint() : other.circles;
    for (const ca of a.footprint())
      for (const cb of others) {
        if (ca.y1 < cb.y0 || cb.y1 < ca.y0) continue;
        if (Math.hypot(ca.x - cb.x, ca.z - cb.z) < ca.radius + cb.radius) return true;
      }
    return false;
  }

  /**
   * Collides two vehicles' footprints, or a vehicle with a kinematic box the physics doesn't
   * move (NPC traffic), which acts as an immovable obstacle with its velocity. Returns the
   * strongest closing speed.
   */
  static collide(a: Vehicle, other: Vehicle | KinematicBox): number {
    let strongest = 0;
    const others = other instanceof Vehicle ? other.footprint() : other.circles;
    const bodyB = other instanceof Vehicle ? other.body : null;
    // Where each body started, so every pair of circles is tested where the pushes before it
    // have moved them: side by side, two cars come apart by their overlap, not once per pair.
    const startA = a.body.position,
      startB = bodyB?.position;
    for (const fa of a.footprint()) {
      for (const fb of others) {
        if (fa.y1 < fb.y0 || fb.y1 < fa.y0) continue;
        const ca = { x: fa.x + a.body.position.x - startA.x, z: fa.z + a.body.position.z - startA.z, radius: fa.radius };
        const cb = bodyB && startB ? { x: fb.x + bodyB.position.x - startB.x, z: fb.z + bodyB.position.z - startB.z, radius: fb.radius } : fb;
        const dx = ca.x - cb.x,
          dz = ca.z - cb.z;
        const d = Math.hypot(dx, dz);
        const overlap = ca.radius + cb.radius - d;
        if (overlap <= 0 || d < 1e-6) continue;
        const n = new V3(dx / d, 0, dz / d);
        const at = new V3(cb.x + n.x * cb.radius, (Math.max(fa.y0, fb.y0) + Math.min(fa.y1, fb.y1)) / 2, cb.z + n.z * cb.radius);
        // The articulated box transfers load at the fifth wheel. Keep the
        // real contact point for effects and the other vehicle's lever.
        const atA = fa.pin ?? at, atB = fb.pin ?? at;
        const va = a.body.pointVelocity(atA);
        const vb = bodyB ? bodyB.pointVelocity(atB) : (other as KinematicBox).velocity;
        const vn = va.sub(vb).dot(n);
        if (bodyB) {
          a.body.wake();
          bodyB.wake();
          const total = a.body.mass + bodyB.mass;
          a.body.position = a.body.position.addScaled(n, (overlap * bodyB.mass) / total);
          bodyB.position = bodyB.position.addScaled(n, (-overlap * a.body.mass) / total);
        } else if (fa.pin && vb.dot(n) > 0 && va.dot(n) >= -0.05) {
          // Scripted traffic yields to a parked or receding trailer. Report
          // the hit to traffic without towing the rig along its path.
          strongest = Math.max(strongest, -vn);
          continue;
        } else a.body.position = a.body.position.addScaled(n, overlap);
        if (vn >= 0) continue;
        strongest = Math.max(strongest, -vn);
        // Each takes the speed change the crash forces on it: its share of the closing speed,
        // by the other's mass at the point of contact. A fire engine hitting a car feels a
        // tenth of it; a car hitting traffic (immovable here) or a wall, all of it.
        const share = bodyB ? Vehicle.share(a.body, bodyB, atA, n, atB) : 1;
        a.hit(-vn * share, at, n, -vn);
        if (other instanceof Vehicle) other.hit(-vn * (1 - share), at, n.scale(-1), -vn);
        Vehicle.impulse(a.body, bodyB, atA, n, vn, 0.25, 0.3, bodyB ? undefined : vb, atB);
      }
    }
    return strongest;
  }
}

/** An obstacle the physics does not move, such as an NPC car. */
export interface KinematicBox {
  circles: { x: number; z: number; radius: number; y0: number; y1: number; pin?: V3 }[];
  velocity: V3;
}
