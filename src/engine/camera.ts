import { dinoRules } from '../gameplay/dinosaurs';
import { type Entity, Quat, Vec3 } from 'playcanvas';
import type { Simulation, VehicleEntry } from '../gameplay/simulation';
import type { MillValley } from '../world/map';
import { Quat as BodyQuat, V3 } from '../physics/math';
import { mirrorOffset } from '../physics/trailer';
import { seatEye, seatTilt, specs, type VehicleSpec } from '../gameplay/vehicles';
import { mtbChase } from '../gameplay/mtb';
import { chaseUp, easeChase, gunnerChase, gunnerView, planeChase } from './chase';
import { tremor } from '../gameplay/flight-effects';
import { Shake } from '../gameplay/shake';
import { rush, rushRules } from '../gameplay/rush';
import { fitFov } from '../gameplay/lens';
import { clearReach, easeReach } from '../gameplay/camera-reach';
import { FlickView } from '../gameplay/driving-model';
import { easeGlance, glancePose, type Glance } from '../gameplay/glance';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** A blend that was `amount` per frame at 60 fps, adjusted for a frame of `dt` seconds. */
const perFrame = (amount: number, dt: number) => 1 - Math.pow(1 - amount, dt * 60);
const angleLerp = (a: number, b: number, t: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

/**
 * Near clip planes. First-person views (on foot, in a cockpit, through a scope) need a close
 * one so nothing near the eye clips. Third-person cameras keep 0.3 m clear of walls and ground
 * (see `CameraRig.clear`), so they can use a farther one, which gives the depth buffer 2.5× the
 * precision everywhere and keeps distant surfaces from flickering.
 */
export const nearClip = { firstPerson: 0.12, thirdPerson: 0.3 };

/** The AC-130 gunner's zoomed view, degrees. */
export const gunnerFov = 30;

export class CameraRig {
  private chaseYaw = 0;
  /** A mountain bike's slope, smoothed (rad, negative downhill), for its chase camera. */
  private trailPitch = 0;
  private smoothed: Vec3 | null = null;
  /** The airplane chase camera's place relative to the airplane, eased (with `smoothed` set). */
  private planeOffset: [number, number, number] | null = null;
  /** On a retardant run the airplane's chase view tips down, to see where it lands (specs/63-fire-season.md#danger-close); how far it has, 0–1. */
  dropRun = false;
  private tip = 0;
  private lastMode = '';

  constructor(
    readonly camera: Entity,
    private readonly world: MillValley,
  ) {}

  /** Pulls a desired camera point toward the focus until it clears buildings and the ground. */
  private clear(focus: Vec3, desired: Vec3) {
    return new Vec3().lerp(focus, desired, clearReach(this.world, focus, desired));
  }

  /** The on-foot camera's reach last frame (0–1), eased back out after a wall; null when it wasn't in use. */
  private footReach: number | null = null;
  private carReach: number | null = null;

  private turn = 0;
  // The creator panel docks below the preview on narrow portrait screens.
  private readonly stacked = typeof matchMedia !== 'undefined' && matchMedia('(max-width: 700px) and (orientation: portrait)');

  /** A slow turntable around the walker, for the character creator. */
  showcase(dt: number, sim: Simulation) {
    this.camera.camera!.nearClip = nearClip.thirdPerson;
    const w = sim.walker;
    this.turn += dt * 0.45;
    // A front three-quarter view that sways from side to side.
    const yaw = w.yaw + 0.35 + Math.sin(this.turn) * 0.75;
    const center = new Vec3(w.x, w.y + 0.95, w.z);
    const stacked = this.stacked && this.stacked.matches;
    const halfAngle = this.camera.camera!.fov * Math.PI / 360;
    const range = stacked ? 2.8 / Math.tan(halfAngle) : 2.5;
    const desired = new Vec3(center.x - Math.sin(yaw) * range, center.y + 0.35, center.z - Math.cos(yaw) * range);
    this.camera.setPosition(this.clear(center, desired));
    // Look a little to the right of the body so the panel doesn't cover it.
    const right = new Vec3(Math.cos(yaw), 0, -Math.sin(yaw));
    if (stacked) {
      this.camera.lookAt(center);
      this.camera.rotateLocal(-Math.atan(.5 * Math.tan(halfAngle)) * 180 / Math.PI, 0, 0);
    } else this.camera.lookAt(center.clone().sub(right.mulScalar(0.6)));
    this.smoothed = null;
  }

  /** A slow turn round the car in a garage, so every side of it shows (specs/21-garage.md#the-garage-panel). Starts from behind it. */
  showroom(dt: number, car: VehicleEntry) {
    const lens = this.camera.camera!;
    lens.nearClip = nearClip.thirdPerson;
    if (this.shown !== car) (this.shown = car), (this.turn = 0);
    // Held at a rear three-quarter view for anyone who'd rather nothing moved.
    this.turn = this.shake.reduced ? 0.6 : this.turn + dt * 0.35;
    const { position: p, orientation } = car.physics.body;
    const f = orientation.rotate(new V3(0, 0, -1));
    const yaw = Math.atan2(-f.x, -f.z) + this.turn;
    const spec = car.spec;
    const size = spec.kind === 'car' ? spec.length : 4;
    const stacked = this.stacked && this.stacked.matches;
    const range = (size * 0.8 + 2.3) * (stacked ? 1.7 : 1);
    const center = new Vec3(p.x, p.y + 0.15, p.z);
    const desired = new Vec3(center.x + Math.sin(yaw) * range, center.y + size * 0.26, center.z + Math.cos(yaw) * range);
    this.camera.setPosition(this.clear(center, desired));
    this.camera.lookAt(center);
    // The panel covers the right of the screen, or the lower half of a phone's.
    if (stacked) this.camera.rotateLocal(-lens.fov * 0.2, 0, 0);
    else this.camera.rotateLocal(0, -lens.fov * 0.22, 0);
    this.smoothed = null;
  }
  private shown?: VehicleEntry;

  /** Jolts from blasts, hard landings and crashes (specs/35-graphics.md#camera-shake). */
  readonly shake = new Shake();

  /** The rush of speed now, 0–1, easing toward what you're doing (specs/35-graphics.md#speed). */
  rush = 0;
  /** The degrees the view was widened by last frame, taken back off before placing it again. */
  private widened = 0;
  /** The degrees a tall screen opened the view by last frame, taken back off likewise. */
  private opened = 0;

  /** The glance the view shows: the simulation's while glancing, swinging back ahead after. */
  private glance: Glance = { yaw: 0, pitch: 0 };
  /**
   * What the view just placed turns about when glancing: the focus of a third-person view, the
   * eye of a first-person one, or null for views that don't glance (aiming, the intro).
   */
  private pivot: Vec3 | null = null;

  update(dt: number, sim: Simulation, intro: boolean) {
    const lens = this.camera.camera!;
    lens.fov -= this.widened + this.opened;
    this.pivot = null;
    this.place(dt, sim, intro);
    this.glance = easeGlance(this.glance, { yaw: sim.glanceYaw, pitch: sim.glancePitch }, sim.glancing, sim.paused ? 0 : dt);
    if (intro || !this.pivot) this.glance = { yaw: 0, pitch: 0 };
    else if (this.glance.yaw || this.glance.pitch) this.turnByGlance(this.pivot);
    if (!intro && sim.firstPerson && sim.car?.trailer) {
      const offset = mirrorOffset(sim.lookYaw + this.glance.yaw, specs.transporter.eye[0]);
      const side = sim.current!.physics.body.orientation.rotate(new V3(offset, 0, 0));
      this.camera.translate(side.x, side.y, side.z);
    }
    // Fast enough, the view widens a little.
    const zoomed = sim.binoculars > 0 || (sim.armory.current === 'rifle' && sim.armory.aiming);
    const c = sim.mode === 'passenger' ? null : sim.current;
    const f = sim.walker.flight;
    const target =
      intro || zoomed || sim.mode === 'passenger'
        ? 0
        : c
          ? rush({ kind: c.spec.kind, speed: c.physics.speed })
          : rush({ kind: 'foot', speed: f ? f.velocity.length() : 0, boost: f?.boost });
    if (!sim.paused) this.rush += (target - this.rush) * (1 - Math.exp(-dt * 3));
    this.widened = rushRules.fov * this.rush;
    this.widened = Math.max(this.widened, sim.car?.arcade && !intro && !zoomed && !sim.firstPerson ? this.flick.fov : 0);
    lens.fov += this.widened;
    // On a phone held upright, as wide across as a square screen would see.
    const device = lens.system.app.graphicsDevice;
    const fitted = fitFov(lens.fov, device.width / Math.max(1, device.height));
    this.opened = fitted - lens.fov;
    lens.fov = fitted;
    const o = this.shake.update(intro || sim.paused ? 0 : dt);
    if (!intro && !this.shake.reduced && sim.plane?.buffet) this.camera.rotateLocal(0.2 * sim.plane.buffet * tremor(sim.time), 0, 0);
    if (!intro && (o.pitch || o.yaw || o.roll)) this.camera.rotateLocal(o.pitch, o.yaw, o.roll);
  }

  /** What flick handling adds to the view behind a car (specs/82-driving-model.md#seeing-and-hearing-it). */
  private readonly flick = new FlickView();

  private place(dt: number, sim: Simulation, intro: boolean) {
    // Kept only while the on-foot view goes on being used, frame after frame.
    if (intro || sim.firstPerson || sim.mode !== this.lastMode) this.carReach = null;
    const footPrior = this.footReach;
    this.footReach = null;
    const cam = this.camera;
    const w = sim.walker;
    const scoped = !sim.current && ((sim.armory.current === 'rifle' && sim.armory.aiming) || sim.binoculars > 0);
    cam.camera!.nearClip = !intro && (sim.firstPerson || scoped) ? nearClip.firstPerson : nearClip.thirdPerson;
    if (sim.dino && sim.mode === 'foot') {
      const { height, length } = dinoRules.species[sim.dino];
      const yaw = w.yaw + (intro ? 2.32 : 0.16 + sim.lookYaw);
      const focus = new Vec3(w.x, w.y + Math.max(0.7, height * 0.54), w.z);
      const range = Math.max(3.4, length * (intro || sim.dino === 'brachio' ? 1.15 : 0.95) + 2);
      const angle = intro ? 0.15 : Math.max(0.04, 0.32 - sim.lookPitch * 0.65);
      const desired = new Vec3(w.x + Math.sin(yaw) * range * Math.cos(angle), focus.y + range * Math.sin(angle), w.z + Math.cos(yaw) * range * Math.cos(angle));
      this.footReach = easeReach(footPrior, clearReach(this.world, focus, desired), dt);
      cam.setPosition(new Vec3().lerp(focus, desired, this.footReach));
      cam.lookAt(focus);
      this.pivot = focus;
      return;
    }
    if (intro) {
      // An establishing shot of your car at the curb, or of you, starting somewhere else.
      const maluch = sim.entry(sim.layout.yours);
      const car = maluch?.physics.body;
      const b = car && Math.hypot(car.position.x - w.x, car.position.z - w.z) < 60 ? car : undefined;
      const yaw = (b?.yaw ?? w.yaw) + 2.3;
      const center = b ? b.position : new V3(w.x, w.y + 0.9, w.z);
      cam.setPosition(center.x - Math.sin(yaw) * 6.5, center.y + 1.3, center.z - Math.cos(yaw) * 6.5);
      cam.lookAt(new Vec3(center.x, center.y + 0.2, center.z));
      this.smoothed = null;
      return;
    }
    if (sim.mode !== 'foot') cam.camera!.fov = 60;
    if (sim.mode !== this.lastMode) {
      this.smoothed = null;
      this.lastMode = sim.mode;
      const c = sim.current;
      this.chaseYaw = c ? c.physics.body.yaw : w.yaw;
    }
    const c = sim.current;
    const pitch = sim.lookPitch;
    // On a bike or a horse with the pistol out, over the rider's shoulder, looking where they
    // aim (specs/18-weapons.md#while-riding). In first person the usual views do it.
    const rider = sim.armory.current ? sim.rider : null;
    if (rider && !sim.firstPerson && !sim.binoculars) return this.riderView(sim, rider);
    // Riding along in another player's vehicle: its views, from your seat.
    const ride = sim.mode === 'passenger' ? sim.passenger : null;
    if (ride) return this.vehicleView(dt, sim, specs[ride.model], { base: ride.position, orientation: ride.orientation, eye: ride.eye, aim: null });
    if (!c) {
      // On horseback you see from higher up, and from farther back (specs/44-horses.md#riding).
      const mounted = sim.horses?.riding ? 0.95 : 0;
      const eye = new Vec3(w.x, w.y + 1.55 + mounted, w.z);
      const tumbling = w.tumble !== null || w.getUp < 1;
      if (tumbling) {
        // Follow the tumble from behind its direction of travel, in third person.
        const center = w.tumble ? w.tumble.center : new V3(w.x, w.y + 0.6, w.z);
        const focus = new Vec3(center.x, center.y + 0.3, center.z);
        const yaw = (w.tumble?.heading ?? w.yaw) + sim.lookYaw;
        const range = 5.5,
          e = 0.35 - pitch * 0.65;
        const desired = new Vec3(
          focus.x + Math.sin(yaw) * range * Math.cos(e),
          focus.y + range * Math.sin(e),
          focus.z + Math.cos(yaw) * range * Math.cos(e),
        );
        const point = this.clear(focus, desired);
        this.smoothed = this.smoothed ? this.smoothed.lerp(this.smoothed, point, 1 - Math.exp(-dt * 6)) : point;
        cam.setPosition(this.smoothed);
        cam.lookAt(focus);
        this.pivot = focus;
        return;
      }
      if (sim.binoculars) {
        // Binoculars: from the eyes, zoomed.
        cam.camera!.fov = 60 / sim.binoculars;
        cam.setPosition(eye);
        cam.lookAt(eye.clone().add(new Vec3(-Math.sin(w.yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(w.yaw) * Math.cos(pitch))));
        this.smoothed = null;
        return;
      }
      // Webshot's webs and Steelsuit's blasters aim like a gun (specs/37-superheroes.md); swinging or boosting, the chase view follows.
      const armed = sim.armory.current ?? (sim.aimingPower ? sim.powers.current : null);
      const zoom = armed === 'rifle' && sim.armory.aiming ? 3 : 1;
      cam.camera!.fov = 60 / zoom;
      if (armed && !sim.firstPerson) {
        // Over the right shoulder, looking exactly where the crosshair points.
        const dir = new Vec3(-Math.sin(w.yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(w.yaw) * Math.cos(pitch));
        const right = new Vec3(Math.cos(w.yaw), 0, -Math.sin(w.yaw));
        const aiming = sim.armory.aiming;
        // A zoomed rifle looks through the scope from the eyes; otherwise over the shoulder.
        const scope = zoom > 1;
        const shoulder = scope
          ? new Vec3(w.x, w.y + 1.5, w.z).add(dir.clone().mulScalar(0.35))
          : new Vec3(w.x, w.y + 1.6, w.z).add(right.clone().mulScalar(aiming ? 0.45 : 0.6));
        const desired = scope ? shoulder.clone() : shoulder.clone().sub(dir.clone().mulScalar(aiming ? 1.6 : 2.8));
        const point = this.clear(shoulder, desired);
        this.smoothed = this.smoothed ? this.smoothed.lerp(this.smoothed, point, 1 - Math.exp(-dt * 20)) : point;
        cam.setPosition(this.smoothed);
        cam.lookAt(this.smoothed.clone().add(dir));
        return;
      }
      // Riding the elevator (specs/53-hero-headquarters.md#elevator), from your eyes: the cabin's glass
      // and the valley falling away, rather than a camera squeezed into the tube.
      if (sim.firstPerson || sim.lift) {
        // Riding with the pistol out, the eyes follow the aim rather than the horse.
        // On a zip line the view turns on its own, the body hanging along the cable.
        const yaw = rider ? rider.yaw + sim.lookYaw : w.yaw + (w.zip ? sim.lookYaw : 0);
        cam.setPosition(eye);
        this.pivot = eye;
        cam.lookAt(eye.clone().add(new Vec3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch))));
        return;
      }
      this.smoothed = null;
      // In a cargo plane's hold, kept in between its walls (specs/63-fire-season.md#smokejumpers).
      const inside = w.hold ? sim.holdView(w.yaw, pitch) : null;
      if (inside) {
        const at = new Vec3(inside.eye.x, inside.eye.y, inside.eye.z);
        cam.setPosition(at);
        cam.lookAt(new Vec3(inside.focus.x, inside.focus.y, inside.focus.z));
        this.pivot = at;
        this.footReach = 1;
        return;
      }
      // Under a canopy the view backs off and up as it fills, to take in the wing over you (specs/54-steerable-canopy.md#how-it-looks).
      const wing = w.fall?.opened ? w.fall.open : 0;
      const focus = new Vec3(w.x, w.y + 1.45 + mounted + 2 * wing, w.z);
      const e = 0.25 - pitch * 0.65,
        range = mounted ? 6.2 : 4.4 + 8 * wing + (w.fall?.seat ? 5.6 * (1 - wing) : 0);
      // See the pilot clear the cockpit from the side, then settle behind the opening chute.
      const side = w.fall?.seat && !this.shake.reduced ? 1.15 * (1 - wing) ** 2 : 0;
      const yaw = w.yaw + side + (w.zip ? sim.lookYaw : 0);
      const desired = new Vec3(
        w.x + Math.sin(yaw) * range * Math.cos(e),
        focus.y + range * Math.sin(e),
        w.z + Math.cos(yaw) * range * Math.cos(e),
      );
      // In at once as a wall comes between, and back out gently after.
      this.footReach = easeReach(footPrior, clearReach(this.world, focus, desired), dt);
      cam.setPosition(new Vec3().lerp(focus, desired, this.footReach));
      cam.lookAt(focus);
      this.pivot = focus;
      return;
    }
    const p = c.physics;
    const b = p.body;
    this.vehicleView(dt, sim, c.spec, {
      base: b.position.add(b.up.scale(-p.cgHeight)),
      orientation: b.orientation,
      // From a tank's hatch, round the ring with the turret (specs/58-seat-view.md#where-the-eye-sits).
      eye: p.toWorld(new V3(...seatEye(c.spec, c.turret?.yaw ?? 0))),
      // Flying by the yoke, the view looks along the nose (and around, with the right button).
      aim: c.spec.kind === 'plane' && !sim.yoking ? sim.viewAim : null,
      velocity: b.velocity,
    });
  }

  /**
   * Turns the view just placed by the glance about `pivot` (specs/01-browser-prototype.md#camera-and-mouse):
   * round the focus in third person, clear of walls and the ground, or in place in first person.
   */
  private turnByGlance(pivot: Vec3) {
    const cam = this.camera;
    const p = cam.getPosition(),
      r = cam.getRotation();
    const pose = glancePose(new V3(p.x, p.y, p.z), new BodyQuat(r.x, r.y, r.z, r.w), new V3(pivot.x, pivot.y, pivot.z), this.glance.yaw, this.glance.pitch);
    const at = new Vec3(pose.position.x, pose.position.y, pose.position.z);
    const orbit = at.distance(pivot) > 0.01;
    cam.setPosition(orbit ? this.clear(pivot, at) : at);
    const q = pose.rotation;
    cam.setRotation(new Quat(q.x, q.y, q.z, q.w));
  }

  /** Over a rider's right shoulder, looking exactly where the crosshair points. */
  private riderView(sim: Simulation, rider: NonNullable<Simulation['rider']>) {
    const cam = this.camera;
    cam.camera!.fov = 60;
    const yaw = rider.yaw + sim.lookYaw,
      pitch = sim.lookPitch;
    const dir = new Vec3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    const right = new Vec3(Math.cos(yaw), 0, -Math.sin(yaw));
    const aiming = sim.armory.aiming;
    const shoulder = new Vec3(rider.x, rider.y + 0.55, rider.z).add(right.mulScalar(aiming ? 0.55 : 0.75));
    const desired = shoulder.clone().sub(dir.clone().mulScalar(aiming ? 2 : 3.6));
    // No easing: at speed a trailing camera would fall meters behind.
    const point = this.clear(shoulder, desired);
    cam.setPosition(point);
    cam.lookAt(point.clone().add(dir));
    this.smoothed = null;
    // The chase view behind, for when the pistol's put away.
    this.chaseYaw = rider.yaw;
  }

  /**
   * The view from a vehicle: from its seat in first person, or the chase camera behind it.
   * `base` is its model-frame origin (on the ground below the center of gravity) and `eye` the
   * seat's eye point, both in the world. `aim` is where a pilot's mouse aims; without one (in
   * a car, or riding along as a passenger) you look around the cabin with the mouse.
   */
  private vehicleView(dt: number, sim: Simulation, spec: VehicleSpec, at: { base: V3; orientation: BodyQuat; eye: V3; aim: V3 | null; velocity?: V3 }) {
    const cam = this.camera;
    const pitch = sim.lookPitch;
    const { base, orientation, eye } = at;
    const up = orientation.rotate(new V3(0, 1, 0));
    if (sim.gunner && spec.kind === 'plane' && spec.gun) {
      // The AC-130's gunner (specs/39-military-vehicles.md#the-ac-130): out the left side by
      // the gun, zoomed, looking where you aim as the airplane circles.
      const g = spec.gun;
      const seat = orientation.rotate(new V3(g.ring[0] - 1.6, g.ring[1] + 0.6, g.ring[2]));
      const eye = base.add(seat);
      const yaw = Math.PI / 2 + sim.lookYaw,
        pitch = sim.lookPitch;
      const dir = orientation.rotate(new V3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)));
      cam.camera!.fov = gunnerFov;
      cam.setPosition(eye.x, eye.y, eye.z);
      cam.lookAt(new Vec3(eye.x + dir.x, eye.y + dir.y, eye.z + dir.z), new Vec3(up.x, up.y, up.z));
      return;
    }
    if (sim.firstPerson) {
      cam.setPosition(eye.x, eye.y, eye.z);
      this.pivot = new Vec3(eye.x, eye.y, eye.z);
      let dir: V3;
      let view = up;
      if (at.aim) {
        dir = at.aim;
        view = up.add(new V3(0, 1, 0)).normalize();
      } else {
        // Tipped down a little on a bike, to see the bars (specs/58-seat-view.md#where-the-eye-sits).
        const look = pitch + seatTilt(spec);
        const local = new V3(-Math.sin(sim.lookYaw) * Math.cos(look), Math.sin(look), -Math.cos(sim.lookYaw) * Math.cos(look));
        dir = orientation.rotate(local);
      }
      cam.lookAt(new Vec3(eye.x + dir.x, eye.y + dir.y, eye.z + dir.z), new Vec3(view.x, view.y, view.z));
      return;
    }
    const forward = orientation.rotate(new V3(0, 0, -1));
    if (spec.kind === 'plane') {
      const aim =
        at.aim ??
        orientation.rotate(new V3(-Math.sin(sim.lookYaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(sim.lookYaw) * Math.cos(pitch)));
      const focus = new Vec3(base.x, base.y + spec.cgHeight, base.z);
      // Flown by the yoke the view goes over the top of a loop with the airplane; aimed by the
      // mouse it keeps the horizon level (specs/05-flight.md#the-chase-camera).
      const top = at.aim ? null : chaseUp([aim.x, aim.y, aim.z], [up.x, up.y, up.z]);
      this.tip += ((this.dropRun ? 1 : 0) - this.tip) * (1 - Math.exp(-dt * 0.8));
      const view = planeChase(spec, [aim.x, aim.y, aim.z], top ?? undefined, this.tip);
      const desired = new Vec3(base.x + view.eye[0], base.y + view.eye[1], base.z + view.eye[2]);
      const point = this.clear(focus, desired);
      // Eased relative to the airplane, so it doesn't trail behind at speed.
      const offset: [number, number, number] = [point.x - focus.x, point.y - focus.y, point.z - focus.z];
      this.planeOffset = this.smoothed && this.planeOffset ? easeChase(this.planeOffset, offset, dt) : offset;
      this.smoothed = new Vec3(focus.x + this.planeOffset[0], focus.y + this.planeOffset[1], focus.z + this.planeOffset[2]);
      cam.setPosition(this.smoothed);
      const target = new Vec3(base.x + view.target[0], base.y + view.target[1], base.z + view.target[2]);
      if (top) cam.lookAt(target, new Vec3(top[0], top[1], top[2]));
      else cam.lookAt(target);
      this.pivot = focus;
      return;
    }
    // Chase camera: swing in behind the car's heading, a little lazily.
    const nose = Math.atan2(-forward.x, -forward.z);
    const flick = this.flick;
    const flicked = !!sim.car?.arcade && !!at.velocity;
    const behind = flicked ? flick.behind(nose, at.velocity!) : nose;
    this.chaseYaw = angleLerp(this.chaseYaw, behind, 1 - Math.exp(-dt * 3.5));
    flick.step(sim.paused ? 0 : dt, flicked, flicked ? Math.hypot(at.velocity!.x, at.velocity!.z) : 0, behind - this.chaseYaw);
    const yaw = this.chaseYaw + sim.lookYaw;
    if (spec.turret) {
      // At a turret's gun: look along the aim over the top, the crosshair clear of the vehicle.
      const view = gunnerChase(spec, yaw, pitch);
      const sight = new Vec3(base.x, base.y + spec.height + gunnerView.above, base.z);
      const point = this.clear(sight, new Vec3(base.x + view.eye[0], base.y + view.eye[1], base.z + view.eye[2]));
      this.smoothed = this.smoothed ? this.smoothed.lerp(this.smoothed, point, 1 - Math.exp(-dt * 20)) : point;
      cam.setPosition(this.smoothed);
      cam.lookAt(new Vec3(base.x + view.target[0], base.y + view.target[1], base.z + view.target[2]));
      this.pivot = sight;
      return;
    }
    if (spec.kind === 'car' && spec.style === 'mountainBike' && at.velocity) {
      this.trailView(dt, sim, spec, base, forward, at.velocity, yaw);
      return;
    }
    // A boat: from its own distance, looking at its deck rather than up its mast.
    const boat = spec.kind === 'boat' ? spec : null;
    const truck = spec.style === 'transporter';
    const range = truck ? 27 : boat?.chase?.range ?? spec.length + 3.4 + flick.range;
    const focus = new Vec3(base.x, base.y + (boat ? boat.depth + 0.9 : spec.height * 0.75 + 0.3), base.z);
    // Frame both ends from the driver's rear quarter. Looking straight down
    // the box hid the cab and cut the rear doors off at the bottom of the view.
    if (truck) {
      focus.x -= forward.x * 6;
      focus.z -= forward.z * 6;
    }
    const orbit = truck ? yaw - 0.46 : yaw;
    const e = (truck ? 0.39 : boat?.chase?.rise ?? 0.2 + flick.rise) - pitch * 0.65;
    const desired = new Vec3(
      focus.x + Math.sin(orbit) * range * Math.cos(e),
      focus.y + range * Math.sin(e),
      focus.z + Math.cos(orbit) * range * Math.cos(e),
    );
    if (spec.kind === 'car') {
      // Follow translation exactly. Easing absolute positions makes the car
      // pull away from the camera on short frames and snap back on long ones.
      // Yaw is already eased above. Only obstacles should shorten the boom.
      const reach = clearReach(this.world, focus, desired);
      this.carReach = easeReach(this.carReach, reach, dt);
      cam.setPosition(new Vec3().lerp(focus, desired, this.carReach));
      cam.lookAt(focus);
      // Into the bend: the car moves to the outside and the road ahead opens up.
      if (!truck && flick.into) cam.rotate(0, (flick.into * 180) / Math.PI, 0);
      this.pivot = focus;
      return;
    }
    const point = this.clear(focus, desired);
    // The same follow at any frame rate: these were the per-frame blends at 60 fps.
    const across = perFrame(0.6, dt),
      vertical = perFrame(0.35, dt);
    this.smoothed = this.smoothed
      ? new Vec3(lerp(this.smoothed.x, point.x, across), lerp(this.smoothed.y, point.y, vertical), lerp(this.smoothed.z, point.z, across))
      : point;
    cam.setPosition(this.smoothed);
    cam.lookAt(focus);
    this.pivot = focus;
  }

  /**
   * The chase camera on a mountain bike (specs/52-autumn.md#r3--the-downhill-feel): raised by the
   * slope it's riding down, so the trail below stays in view, 6–7 m back as it speeds up, and
   * looking 8 m down the line it's travelling.
   */
  private trailView(dt: number, sim: Simulation, spec: VehicleSpec, base: V3, forward: V3, velocity: V3, yaw: number) {
    const cam = this.camera;
    const speed = velocity.length();
    // Down the travel once it's moving, else the way the bike points.
    const travel = speed > 2 ? velocity.scale(1 / speed) : forward;
    const flat = Math.hypot(travel.x, travel.z) || 1;
    this.trailPitch = lerp(this.trailPitch, Math.atan2(travel.y, flat), 1 - Math.exp(-dt * 3));
    const view = mtbChase(speed, this.trailPitch);
    const focus = new Vec3(base.x, base.y + spec.height * 0.75 + 0.3, base.z);
    const e = view.rise - sim.lookPitch * 0.65;
    const desired = new Vec3(
      focus.x + Math.sin(yaw) * view.range * Math.cos(e),
      focus.y + view.range * Math.sin(e),
      focus.z + Math.cos(yaw) * view.range * Math.cos(e),
    );
    const point = this.clear(focus, desired);
    const across = perFrame(0.6, dt),
      vertical = perFrame(0.35, dt);
    this.smoothed = this.smoothed
      ? new Vec3(lerp(this.smoothed.x, point.x, across), lerp(this.smoothed.y, point.y, vertical), lerp(this.smoothed.z, point.z, across))
      : point;
    cam.setPosition(this.smoothed);
    // Down the line, along the (smoothed) slope: away from the camera, as the player looks round.
    const level = Math.cos(this.trailPitch);
    cam.lookAt(
      new Vec3(
        focus.x - Math.sin(yaw) * view.ahead * level,
        focus.y + Math.sin(this.trailPitch) * view.ahead,
        focus.z - Math.cos(yaw) * view.ahead * level,
      ),
    );
    this.pivot = focus;
  }
}
