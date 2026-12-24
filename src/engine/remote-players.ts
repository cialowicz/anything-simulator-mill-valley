import { PlayerDino } from './player-dino';
import { dinoRules } from '../gameplay/dinosaurs';
// Other players in the town: their characters walking (or tumbling, swimming, under a
// parachute), their vehicles, name tags over their heads, and markers for the map. Drawn
// from the lobby client's pose tracks, a little in the past so motion is smooth. Also builds
// the pose this device sends.
import type { ExhaustHeat } from './exhaust-heat';
import { Burner } from './flight-effects';
import { vehicleState } from '../gameplay/vehicle-state';
import { type AppBase, type Entity, Quat, Vec3 } from 'playcanvas';
import { sanitizeHero } from '../gameplay/character';
import { beaconColor } from '../gameplay/police';
import type { Simulation, Target, Tumble, VehicleEntry, Walker } from '../gameplay/simulation';
import type { KinematicBox } from '../physics/vehicle';
import { Car } from '../physics/car';
import { Plane } from '../physics/plane';
import { Boat } from '../physics/boat';
import { poseFootprint } from '../gameplay/town';
import { Ragdoll } from '../gameplay/ragdoll';
import { dressDriver, setFormulaLight } from './formula-actors';
import { racingGear } from '../gameplay/formula-gear';
import { formulaRaceId, pedalRate, ridesInView, specs, type ModelId } from '../gameplay/vehicles';
import { Quat as BodyQuat, V3 } from '../physics/math';
import type { PhysicsWorld } from '../physics/world';
import { boatModel, carModel, planeModel, type VehicleModel } from '../world/models';
import { lookCode, readLook } from '../gameplay/car-look';
import { type PersonActor, BodyDamage, Smoke, VehicleRig, WalkerActor, aimTurret, dressed, dropModel, drawnRotorRate, foldGear, harnessIn, saddleIn, setFlaps, spinRotors, swingSails, type Hold } from './actors';
import type { Horses } from '../gameplay/horses';
import type { Saddle } from './horse-actors';
import { jetpackRules } from '../gameplay/jetpack';
import type { LobbyClient } from '../net/client';
import type { SharedVehicle } from '../net/lobby';
import { escortObstacles, type CopHit, type DrawnEscort } from '../gameplay/escort-hits';
import type { PersonLook } from '../world/models';
import { allyOf, heldPose, releasedRide, playerColor, presenceRules, statusIcons, type FootPose, type NetPose, type Quaternion, type RidePose } from '../net/presence';
import { pillion, playersAboard, type Ride, type Rides } from '../gameplay/seats';
import { propRate } from '../world/models/blade-sweep';
import { BrakeLight, ReverseLight, drawnPropStep, drawnSpinStep } from '../gameplay/graphics';
import { weaponIds, type WeaponId } from '../gameplay/weapons';
import type { DownedFriend } from '../gameplay/help-up';
import { engineAt, stage, type Dent } from '../gameplay/damage';
import type { SwingMove } from '../net/outbox';
import { punchTime, slashTime, type Punch, type Slash } from '../gameplay/animation';
import { TeamGait } from './reindeer-actor';
import { EarlyDents } from '../net/early-dents';

/** Heading from a rotation: 0 faces north (-z), positive turns left. */
function headingOf(q: Quat) {
  const f = q.transformVector(new Vec3(0, 0, -1));
  return Math.atan2(-f.x, -f.z);
}

/** How hard the driver has the throttle open, 0–1, for the engine's sound on others' devices. */
function throttleOf(game: Simulation, e: NonNullable<Simulation['current']>) {
  const p = e.physics;
  if (p instanceof Car) {
    const bicycle = e.spec.kind === 'car' && e.spec.bike === 'bicycle';
    const t = bicycle ? Math.max(0, p.controls.throttle) : Math.abs(p.controls.throttle);
    return Math.round(Math.min(1, t * (p.power > 0 ? 1 : 0)) * 100) / 100;
  }
  return Math.round(Math.max(0, Math.min(1, game.plane?.engine ?? 0.5)) * 100) / 100;
}

/** A car Mr. Hangreen holds or has just thrown, as drawn: its model origin and rotation. */
function heldCarPose(game: Simulation): { hc?: { m: string; p: [number, number, number]; q: [number, number, number, number] } } {
  const e = game.held ?? (game.thrown && game.time < game.thrown.until ? game.thrown.e : null);
  if (!e || !(e.physics instanceof Car)) return {};
  const b = e.physics.body;
  const base = b.position.add(b.up.scale(-e.physics.cgHeight));
  const q = b.orientation;
  return { hc: { m: e.model, p: [r2(base.x), r2(base.y), r2(base.z)], q: [q.x, q.y, q.z, q.w] } };
}

/** On horseback: which horse, how fast, and facing its way. */
function horsePose(game: Simulation): { yaw?: number; hr?: [number, number, 0 | 1, number] } {
  const h = game.horses?.riding;
  return h && !game.walker.tumble ? { yaw: h.yaw, hr: [game.horses!.horses.indexOf(h), r2(Math.max(-10, Math.min(30, h.speed))), h.state === 'buck' ? 1 : 0, Math.round((h.gait ?? 0) * 1000) / 1000] } : {};
}

/** A rider's aim with the pistol out: turned from the way they head, and pitched. */
const gunAim = (game: Simulation): [number, number] => [r2(game.lookYaw), r2(game.lookPitch)];

/** Centimeters are plenty over the network. */
const r2 = (v: number) => Math.round(v * 100) / 100;

/** The pose this device sends: on foot, or the vehicle you're in as your screen draws it. */
export function localPose(game: Simulation, drawn: (id: string) => { position: Vec3; rotation: Quat } | null, hold: Hold | undefined): NetPose | null {
  const seat = game.mode === 'passenger' ? game.passenger : null;
  if (seat) {
    // At a friend's gun, where you aim it (specs/49-the-tide-things.md#dees-boat).
    const tu = game.gunnerAim ? { tu: [r2(game.gunnerAim.yaw), r2(game.gunnerAim.pitch)] as [number, number] } : {};
    return { k: 'seat', of: seat.driver, seat: seat.seat, ...tu, x: seat.eye.x, y: seat.eye.y, z: seat.eye.z, yaw: game.walker.yaw };
  }
  const e = game.current;
  if (e) {
    const pose = vehiclePose(game, e, drawn);
    // On a bike with the pistol out, where it aims.
    return pose && hold?.turn !== undefined ? { ...pose, ga: gunAim(game) } : pose;
  }
  const w = game.walker;
  const t = w.tumble;
  // Getting up: how the body lay and where its pelvis was, so others see the rise.
  const rising = !t && w.getUp < 1 && w.lying ? w.lying : null;
  const lay = rising ? (w.lyingDoll?.center ?? new V3(w.x, w.y + 0.35, w.z)) : null;
  const at = t ? t.center : (lay ?? w);
  return {
    k: 'foot',
    ...(game.dino ? { dino: game.dinoFrame } : {}),
    ...(game.activePet ? {pet:game.activePet} : {}),
    x: at.x,
    y: at.y,
    z: at.z,
    yaw: w.yaw,
    fw: w.forward,
    sd: w.side,
    vy: Math.max(-500, Math.min(500, w.vy)),
    air: w.airborne,
    swim: w.swimming,
    dive: w.underwater,
    fall: w.fall ? (w.fall.opened ? 2 : 1) : 0,
    open: w.fall?.open ?? 0,
    ...(game.ejection?.pilot ? { eject: 1 as const } : {}),
    w: hold?.weapon ?? game.powers.current,
    pitch: hold ? Math.max(-4, Math.min(4, hold.pitch)) : 0,
    ...(hold?.reload !== undefined ? { rl: Math.round(hold.reload * 100) / 100 } : {}),
    ...(hold?.aim ? { ad: 1 as const } : {}),
    ...(hold?.turn !== undefined ? { ga: gunAim(game) } : {}),
    ...(game.binoculars ? { bn: 1 as const } : {}),
    ...(game.lift ? { lf: [game.lift.from, game.lift.to, Math.round(game.lift.t * 100) / 100] as [number, number, number] } : {}),
    ...(w.zip ? { zl: [w.zip.line, r2(w.zip.ride.d), r2(w.zip.ride.twist)] as [number, number, number] } : {}),
    tq: t ? [t.orientation.x, t.orientation.y, t.orientation.z, t.orientation.w] : rising ? [rising.x, rising.y, rising.z, rising.w] : null,
    ...(t?.doll ? { rd: t.doll.relative() } : rising && w.lyingDoll ? { rd: w.lyingDoll.relative() } : {}),
    ...(rising ? { gu: w.getUp, ...(w.helpedUp ? { hu: 1 as const } : {}) } : {}),
    ...(w.help !== undefined ? { hp: Math.round(w.help * 100) / 100 } : {}),
    ...(game.grabbed ? { gb: [game.grabbed.on, game.grabbed.id] as [string, number] } : {}),
    ...(w.sneaking ? { qt: 1 as const } : {}),
    ...(game.footRace?.walking ? { wl: 1 as const } : {}),
    ...(game.shelter ? { sh: game.shelter.kind === 'hut' ? (1 as const) : (2 as const) } : {}),
    ...(game.knockedOut > 0 && game.bitePose() ? { bt: game.bitePose()! } : {}),
    ...(w.swing ? { sw: [r2(w.swing.anchor.x), r2(w.swing.anchor.y), r2(w.swing.anchor.z)] as [number, number, number] } : {}),
    ...(w.fall?.opened && w.fall.wing ? { cw: [r2(w.fall.wing.bank), r2(w.fall.wing.swing), r2(w.fall.wing.pull), r2(w.fall.wing.turn)] as [number, number, number, number] } : {}),
    ...(game.webbed > 0 ? { wb: 1 as const } : {}),
    ...(w.flight ? { fl: w.flight.boost ? (2 as const) : (1 as const) } : {}),
    ...(w.glide ? { gl: 1 as const } : {}),
    ...(game.mode === 'foot' && game.jetpack?.worn
      ? { jp: [r2(game.jetpack.pack.thrust / jetpackRules.full), r2(game.jetpack.pack.pitch), r2(game.jetpack.pack.roll), w.jet ? 1 : 0] as [number, number, number, 0 | 1] }
      : {}),
    ...(game.hero === 'hangreen' ? { pd: game.poundCount } : {}),
    // When you were last hurt, so others hear you grunt.
    ...(game.lastHurt > 0 ? { hn: Math.round(game.lastHurt * 10) % 1000 } : {}),
    ...horsePose(game),
    ...heldCarPose(game),
    ...(w.grapple ? { gp: [r2(w.grapple.hook.x), r2(w.grapple.hook.y), r2(w.grapple.hook.z)] as [number, number, number] } : {}),
    ...(game.beam ? { bm: [r2(game.beam.to.x), r2(game.beam.to.y), r2(game.beam.to.z)] as [number, number, number] } : {}),
    ...gearPose(game),
  };
}

/** Winter's gear on your feet, and how you ski or skate on it (specs/48-seasons.md#skiing). */
function gearPose(game: Simulation): Pick<FootPose, 'gr'> {
  const g = game.gear?.kind ?? (game.snowshoes ? 'snowshoes' : null);
  if (!g) return {};
  const st = game.walker.stance;
  const climb = st?.climb === 'scoot' ? 1 : st?.climb === 'herringbone' ? 2 : st?.climb === 'sidestep' ? 3 : 0;
  return { gr: [g === 'skis' ? 1 : g === 'skates' ? 2 : 3, st ? Math.max(-1, Math.min(1, r2(st.turn))) : 0, st?.brake ? 1 : 0, st ? Math.max(0, Math.min(1, r2(st.push))) : 0, climb] };
}

/** Another player's gear and stance from their pose: what their feet wear, and the walker's stance on skis or skates. */
export function gearOf(p: FootPose) {
  if (!p.gr) return { feet: null, stance: null };
  const [g, turn, brake, push, climb] = p.gr;
  const feet = g === 1 ? ('skis' as const) : g === 2 ? ('skates' as const) : ('snowshoes' as const);
  const stance =
    feet === 'snowshoes' || p.air || p.swim
      ? null
      : { gear: feet, turn, brake: brake === 1, push, scrub: 0, climb: climb === 1 ? ('scoot' as const) : climb === 2 ? ('herringbone' as const) : climb === 3 ? ('sidestep' as const) : null };
  return { feet, stance };
}

/** A vehicle's pose as this screen draws it: yours, or a police car chasing you. */
export function vehiclePose(game: Simulation, e: VehicleEntry, drawn: (id: string) => { position: Vec3; rotation: Quat } | null): RidePose | null {
  const racing = e.id === formulaRaceId;
  const { position, orientation: q } = e.physics.body;
  const at = racing ? { position: new Vec3(position.x, position.y, position.z), rotation: new Quat(q.x,q.y,q.z,q.w) } : drawn(e.id);
  if (!at) return null;
  const r = at.rotation;
  const physics = e.physics;
  const steer = 'wheels' in physics && physics.wheels[0] ? physics.wheels[0].steer : 0;
  return {
    k: 'ride',
    model: racing ? formulaRaceId : e.model,
    ...(game.isTownVehicle(e) || (e.pursuer && e !== game.current) ? { vid: e.id } : game.isOwnVehicle(e) ? { vid: e.id, ow: 1 as const } : {}),
    paint: e.paint ?? null,
    ...(e.look ? { lk: lookCode(e.look) } : {}),
    x: at.position.x,
    y: at.position.y,
    z: at.position.z,
    q: [r.x, r.y, r.z, r.w],
    yaw: headingOf(r),
    speed: physics.speed,
    th: throttleOf(game, e),
    ...(physics instanceof Plane && physics.burner ? { ab: r2(physics.burner) } : {}),
    steer: Math.max(-2, Math.min(2, steer)),
    siren: Boolean(e.siren),
    ramp: Math.max(0, Math.min(1, e.ramp ?? 0)),
    ...(physics instanceof Plane && physics.spec.retract ? { gr: physics.gear } : {}),
    // Flaps, while they're down at all (specs/05-flight.md#flaps).
    ...(physics instanceof Plane && physics.flaps > 0 ? { fl: Math.round(physics.flaps * 100) / 100 } : {}),
    ...(e.turret ? { tu: [e.turret.yaw, e.turret.pitch] as [number, number] } : {}),
    ...(physics instanceof Boat && physics.spec.sail ? { sl: [Math.round(physics.boom * 100) / 100, physics.luffing ? 1 : 0] as [number, 0 | 1] } : {}),
    ...(physics instanceof Car && physics.trailer ? { trailer: [physics.trailer.angle, physics.trailer.pitch, physics.trailer.roll] as [number, number, number] } : {}),
    ...(physics instanceof Car && physics.tricks?.pose() ? { tr: physics.tricks.pose()!.map((v) => Math.round(v * 100) / 100) as [number, number, number] } : {}),
    // Its damage, for others to see it smoke, burn and crumple.
    ...(e.condition < 100 ? { cd: Math.max(0, Math.round(e.condition)) } : {}),
    ...(e.burning !== undefined ? { fi: 1 as const } : {}),
    ...(e.burnt ? { bt: 1 as const } : {}),
    ...(e.dents.length ? { dn: e.dents.length } : {}),
    // Its lamps, rotors and engine, as drawn here.
    ...vehicleState(e),
  };
}

/**
 * Another player's own vehicle (their car, or one they took) as the server keeps it where they
 * got out, as a pose to draw it by: standing still, engine off, damaged as they left it.
 */
export function leftPose(v: SharedVehicle): RidePose | null {
  if (v.own === undefined || v.by !== null || !v.at || !v.m || !(v.m in specs)) return null;
  const [x, y, z, qx, qy, qz, qw] = v.at;
  return {
    k: 'ride',
    model: v.m,
    paint: v.pt ?? null,
    ...(v.lk ? { lk: v.lk } : {}),
    x,
    y,
    z,
    q: [qx, qy, qz, qw],
    yaw: headingOf(new Quat(qx, qy, qz, qw)),
    speed: 0,
    steer: 0,
    siren: false,
    ramp: 0,
    ...(v.dm && v.dm.cd < 100 ? { cd: v.dm.cd } : {}),
    ...(v.dm?.fi ? { fi: 1 as const } : {}),
    ...(v.dm?.bt ? { bt: 1 as const } : {}),
    bk: 0,
    en: 0,
    ro: 0,
    nv: 0,
  };
}

/** The police cars chasing you and your roadblock, as this screen draws them, for others to see. */
export function escortPoses(game: Simulation, drawn: (id: string) => { position: Vec3; rotation: Quat } | null): RidePose[] {
  const w = game.wanted;
  if (!w) return [];
  const out: RidePose[] = [];
  for (const e of w.cruisers()) {
    const p = vehiclePose(game, e, drawn);
    if (p) out.push(p);
  }
  return out;
}

/**
 * A Walker for the character animation, from a pose on foot; `height` sizes a rag doll (the
 * Mr. Hangreen's is bigger), and `ground` stands a rising body on its feet.
 */
function walkerOf(p: FootPose, height = 1.75, ground?: (x: number, z: number, y: number) => number): Walker {
  if (p.gu !== undefined && p.tq) {
    // Getting up from where the body lay, (x, y, z) its pelvis.
    const doll = p.rd ? Ragdoll.fromPoints(height, new V3(p.x, p.y, p.z), p.rd) : null;
    return {
      ...walkerOf({ ...p, tq: null }),
      y: ground ? ground(p.x, p.z, p.y + 0.5) : p.y - 0.35,
      speed: 0,
      forward: 0,
      side: 0,
      getUp: p.gu,
      lying: new BodyQuat(...p.tq),
      lyingDoll: doll,
      helpedUp: p.hu === 1,
    };
  }
  const tumble: Tumble | null = p.tq
    ? {
        mode: 'flop',
        center: new V3(p.x, p.y, p.z),
        velocity: new V3(0, 0, 0),
        orientation: new BodyQuat(...(p.tq as Quaternion)),
        spin: new V3(0, 0, 0),
        rest: 1,
        time: 1,
        seed: 1,
        heading: p.yaw,
        doll: p.rd ? Ragdoll.fromPoints(height, new V3(p.x, p.y, p.z), p.rd) : undefined,
      }
    : null;
  return {
    x: p.x,
    y: p.y,
    z: p.z,
    yaw: p.yaw,
    vy: p.vy,
    speed: Math.hypot(p.fw, p.sd),
    forward: p.fw,
    side: p.sd,
    airborne: p.air,
    swimming: p.swim,
    underwater: p.dive,
    tumble,
    getUp: 1,
    lying: null,
    fall: p.fall ? { vx: 0, vz: 0, opened: p.fall === 2, open: p.open, ...(p.cw ? { wing: { bank: p.cw[0], swing: p.cw[1], pull: p.cw[2], turn: p.cw[3] } } : {}) } : null,
    ...(p.hp !== undefined ? { help: p.hp } : {}),
    // On skis or skates: posed on them, sliding at the pose's speed.
    stance: gearOf(p).stance,
    slide: { vx: -Math.sin(p.yaw) * p.fw + Math.cos(p.yaw) * p.sd, vz: -Math.cos(p.yaw) * p.fw - Math.sin(p.yaw) * p.sd },
  };
}

const models = new Map<string, VehicleModel>();

/** Names the model a pose is drawn in. */
const remoteKey = (p: Pick<RidePose, 'model' | 'paint' | 'lk'>) => `${p.model}-${(p.paint ?? -1).toString(16)}${p.lk ? '-' + p.lk : ''}`;

/** A motorcycle's pillion seat in the world (where a passenger sits), and the bike's rotation. */
function pillionSaddle(root: Entity, model: VehicleModel) {
  const seat = (model as Partial<{ seat: [number, number, number] }>).seat;
  if (!seat) return null;
  const point = new Vec3();
  root.getWorldTransform().transformPoint(new Vec3(seat[0] + pillion[0], seat[1] + pillion[1], seat[2] + pillion[2]), point);
  return { point, rotation: root.getRotation().clone() };
}

/** The vehicle you're driving, as your screen draws it: where others' passengers in it sit. */
export interface OwnVehicle {
  root: Entity;
  /** Its built model, and which vehicle it is. */
  built: VehicleModel;
  model: ModelId;
  speed: number;
}

/** Scratch for `RemoteVehicle.update`, reused every frame rather than made per wheel. */
const scratch = { body: new Quat(), roll: new Quat(), steer: new Quat(), wheel: new Quat(), eye: new Vec3(), engine: new Vec3(), at: new Vec3() };

/** A vehicle someone else is driving: the model, with turning wheels and propellers. */
export class RemoteVehicle {
  readonly rig: VehicleRig;
  private readonly burner?: Burner;
  private spin = 0;
  /** How far the drawn wheels have turned (see `drawnSpinStep`). */
  private wheelTurn = 0;
  private sailTime = 0;
  private rotorTurns = 0;
  private readonly gait = new TeamGait();
  /** The propeller's turn, radians, from the engine. */
  private prop = 0;
  private flash = 0;
  private readonly brake = new BrakeLight();
  private readonly reverse = new ReverseLight();
  /** Smoke and flames from its engine, and the dents pressed into its own body (cars). */
  private readonly smoke: Smoke;
  private readonly flames: Smoke;
  private readonly damage?: BodyDamage;
  private readonly dressed: boolean;

  constructor(
    app: AppBase,
    readonly key: string,
    readonly model: ModelId,
    paint: number | null,
    dressing?: string,
  ) {
    const spec = specs[model];
    const look = readLook(dressing, spec);
    this.dressed = !!look;
    let built = models.get(key);
    if (!built) {
      built = spec.kind === 'car' ? dressed(carModel(spec, paint ?? undefined), spec, look) : spec.kind === 'boat' ? boatModel(spec) : planeModel(spec);
      models.set(key, built);
    }
    // A car gets its own copy of its body, to dent.
    const car = spec.kind === 'car';
    this.rig = new VehicleRig(app, 'remote:' + key, built, car);
    this.rig.finish(look?.finish);
    if (spec.kind === 'plane' && spec.fighter && spec.exhausts) this.burner = new Burner(app, this.rig.root, spec.exhausts[0]);
    if (car && this.rig.body) this.damage = new BodyDamage(this.rig.body, built);
    this.smoke = new Smoke(app);
    this.flames = new Smoke(app);
  }

  /** Presses in a dent its driver's vehicle took (model frame). */
  dent(d: Dent) {
    this.damage?.add([d]);
  }

  /** How many dents it shows, and panes of glass broken. */
  get dented() {
    return this.damage?.count ?? 0;
  }
  get panesBroken() {
    return this.damage?.panesBroken ?? 0;
  }

  /** `now`: the shared clock (the server's, drawn as late as everyone), so lights flash in step on every screen. */
  update(dt: number, p: RidePose, world: PhysicsWorld, eye: { x: number; y: number; z: number }, now?: number) {
    const spec = specs[this.model];
    this.rig.root.setPosition(p.x, p.y, p.z);
    this.burner?.update(p.ab ?? 0, now ?? 0);
    this.rig.root.setRotation(scratch.body.set(p.q[0], p.q[1], p.q[2], p.q[3]));
    this.rig.drive?.turn(dt, pedalRate(spec, p.speed, p.th ?? 1));
    const wheelRadius = spec.kind === 'boat' ? 1 : spec.wheelRadius;
    this.spin += (p.speed / wheelRadius) * dt;
    this.wheelTurn = (this.wheelTurn + drawnSpinStep(p.speed / wheelRadius, dt)) % (2 * Math.PI);
    const roll = scratch.roll.setFromEulerAngles((-this.wheelTurn * 180) / Math.PI, 0, 0);
    if (this.rig.trailer && p.trailer) {
      const [angle, pitch, bank] = p.trailer;
      const q = BodyQuat.fromYawPitchRoll(p.yaw + angle, pitch, bank);
      this.rig.trailer.root.setRotation(q.x, q.y, q.z, q.w);
      for (const holder of this.rig.trailer.wheels) holder.setLocalRotation(roll);
    }
    this.rig.wheels.forEach((holder, i) => {
      // Two-wheelers and aircraft have a single steering wheel.
      const steer = scratch.steer.setFromEulerAngles(0, (-(this.rig.model.wheels[i].steer ? p.steer : 0) * 180) / Math.PI, 0);
      holder.setLocalRotation(scratch.wheel.mul2(steer, roll));
      if (this.rig.model.gear) holder.setLocalPosition(...this.rig.model.wheels[i].position);
    });
    foldGear(this.rig, p.gr ?? 1);
    setFlaps(this.rig, p.fl ?? 0);
    if (p.tu) aimTurret(this.rig, p.tu[0], p.tu[1]);
    if (p.sl) {
      this.sailTime += dt;
      swingSails(this.rig, p.sl[0], p.sl[1] ? 6 : 0, this.sailTime);
    }
    // Propellers with the engine, rotors as fast as they're spinning and brake lamps with the
    // pedal, as the driver's screen has them (an older build's poses: from speed, as before).
    const propSpeed = p.en !== undefined ? propRate(p.en, true) : 0;
    if (this.rig.propeller) {
      this.prop += drawnPropStep(propSpeed, dt);
      const turn = p.en !== undefined ? (this.prop * 180) / Math.PI : ((this.spin * 3 + p.speed) * 180) / Math.PI;
      this.rig.propeller.setLocalEulerAngles(0, 0, turn);
      this.rig.extraProps.forEach((e, i) => e.setLocalEulerAngles(0, 0, turn + (i + 1) * 40));
    }
    if (this.rig.rotor) spinRotors(this.rig, (this.rotorTurns += dt * (p.ro ?? 1) * drawnRotorRate));
    if (this.rig.propeller || this.rig.rotor) this.rig.bladeBlur(propSpeed / 78, p.ro ?? 1);
    // Santa's team galloping, in the air or along the ground.
    if (this.rig.team) this.gait.update(dt, this.rig, Math.abs(p.speed), p.y - world.ground(p.x, p.z, p.y + 1).y > 1.5);
    this.rig.nightLights(true);
    this.rig.brakeLights(spec.kind === 'car' && this.brake.update(dt, p.speed, p.bk === undefined ? undefined : p.bk === 1));
    this.rig.reverseLights(spec.kind === 'car' && this.reverse.update(dt, p.speed));
    this.flash = now ?? this.flash + dt;
    if (this.rig.beacons) {
      const lit = p.siren ? beaconColor(this.flash) : null;
      this.rig.beacons.red.enabled = lit === 'red';
      this.rig.beacons.blue.enabled = lit === 'blue';
    }
    // Their aircraft's lights: on while they fly it, strobing off the ground.
    this.rig.nav?.update(this.flash, p.nv !== 0, p.y - world.ground(p.x, p.z, p.y + 1).y > 1.5, scratch.eye.set(eye.x, eye.y, eye.z));
    const ramp = this.rig.model.ramp;
    if (this.rig.ramp && ramp) this.rig.ramp.setLocalEulerAngles(((ramp.closed + (ramp.open - ramp.closed) * p.ramp) * 180) / Math.PI, 0, 0);
    // Its damage: fewer dents than shown means it was repaired; steam, smoke and fire from its engine; a sooty shell.
    if (this.damage && (p.dn ?? 0) < this.damage.count) this.damage.reset();
    const s = stage(p.cd ?? 100);
    const [ex, ey, ez] = engineAt(spec);
    const at = scratch.at;
    this.rig.root.getWorldTransform().transformPoint(scratch.engine.set(ex, ey, ez), at);
    const going = new V3(-Math.sin(p.yaw) * p.speed, 0, -Math.cos(p.yaw) * p.speed);
    const isBicycle = spec.kind === 'car' && spec.bike === 'bicycle';
    this.smoke.update(dt, isBicycle ? null : p.bt ? 'soot' : s === 'fine' ? null : s === 'steam' ? 'steam' : 'smoke', new V3(at.x, at.y, at.z), going);
    this.flames.update(dt, !isBicycle && p.fi ? 'fire' : null, new V3(at.x, at.y, at.z), going);
    this.rig.char(Boolean(p.bt));
  }

  /** Smoke or fire showing now, for checking it in the browser. */
  get smoking() {
    return this.flames.active ?? this.smoke.active;
  }

  /** Under a hang glider: where the pilot's hips go, standing and in the harness. */
  get harness() {
    return harnessIn(this.rig);
  }

  /** For bikes: the saddle in the world, and the bike's rotation. */
  get saddle() {
    return saddleIn(this.rig);
  }

  destroy() {
    this.rig.root.destroy();
    // A look is one car's own: plates and stripes don't pile up as they're tried on.
    if (this.dressed && dropModel('remote:' + this.key)) models.delete(this.key);
    this.smoke.destroy();
    this.flames.destroy();
  }
}

/** Something another player did with their hands: fired, or swung a bat, a fist or claws. */
export interface RemoteAction {
  move: 'shot' | SwingMove;
  hand?: 'left' | 'right';
}

/** When a player last fired and swung, on this device's clock, for their body's moves. */
interface Acts {
  shot: number;
  bat: number;
  punch: { hand: 'left' | 'right'; at: number } | null;
  slash: { move: 'swipe' | 'jab'; hand: 'left' | 'right'; at: number } | null;
}

interface Remote {
  dino?: PlayerDino;
  acts: Acts;
  walker: WalkerActor;
  look: string;
  vehicle: RemoteVehicle | null;
  tag: HTMLElement;
  pose: NetPose | null;
  /** Eyeblast's beam, firing: where it ends. */
  beam?: V3 | null;
  /** Mr. Hangreen's pounds seen so far, and the car he holds or has just thrown. */
  pounds?: number;
  heldCar?: RemoteVehicle | null;
  /** Dents in their vehicle not yet counted by the pose drawn here. */
  early?: EarlyDents;
}

/** What another player wears in the Dipsea: the same until `key` changes. */
export interface RaceKit {
  key: string;
  look: PersonLook;
  /** Puts their number on. */
  dress?: (person: PersonActor) => void;
  /** They've won it, and have the trophy up. */
  won: boolean;
}

export interface PlayerMarker {
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** On your side: everyone in co-op, your team in capture the flag (see allyOf). */
  ally: boolean;
}

/** Weapons drawn in hand (a hero's powers aren't). */
const gunsInHand = weaponIds;

const handWeapons: string[] = ['bat', 'pistol', 'shotgun', 'rifle', 'rpg', 'claws', 'web', 'blaster', 'beam', 'wingblade'];

export class RemotePlayers implements Rides {
  /** The herd here, and where its saddles are drawn, for others on horseback (specs/44-horses.md). */
  horses: Horses | null = null;
  saddle: (id: string) => Saddle | null = () => null;
  private readonly remotes = new Map<string, Remote>();

  walkerFor(id: string) {
    return this.remotes.get(id)?.walker;
  }
  /** Others' own vehicles left where they got out, by the server's id for each. */
  private readonly left = new Map<string, { vehicle: RemoteVehicle; pose: RidePose; owner: string }>();
  private readonly tags: HTMLElement;
  /** The vehicle you're driving (for drawing your passengers), set by the game. */
  own: () => OwnVehicle | null = () => null;
  /** Someone took a seat in your vehicle. */
  onBoard: (name: string) => void = () => {};
  attachCaptives(herds: readonly import('./dinos').DinoRenderer[]) {
    for (const { pose, walker } of this.remotes.values()) {
      if (pose?.k === 'foot' && pose.gb) {
        for (const herd of herds) herd.attach(pose.gb[0], pose.gb[1], walker.person);
      }
    }
  }

  /** Where something in the shared town holds a player, as drawn here. */
  grips?: Parameters<typeof heldPose>[1];
  /** Another player bitten by a predator, drawn with blood where they were (specs/45-mesozoic-mountain.md#being-attacked). */
  onBitten?: (pose: FootPose, look: PersonLook) => void;
  private readonly bitten = new Set<string>();
  private riders = new Set<string>();
  /** Friends riding with you who aim a gun from their seat, and where (specs/49-the-tide-things.md#dees-boat). */
  crew: { seat: number; tu: [number, number] }[] = [];

  constructor(
    private readonly app: AppBase,
    private readonly world: PhysicsWorld,
    private readonly client: () => LobbyClient | null,
    private readonly project: (x: number, y: number, z: number) => { x: number; y: number } | null,
  ) {
    this.tags = document.createElement('div');
    this.tags.id = 'nametags';
    // First in the HUD, so the big map (drawn later, and opaque) covers the tags.
    document.getElementById('hud')!.prepend(this.tags);
  }

  /** Player `id` fired or swung just now (as drawn): their body recoils, swings, punches or slashes. */
  act(id: string, a: RemoteAction) {
    const acts = this.remotes.get(id)?.acts;
    if (!acts) return;
    if (a.move === 'shot') acts.shot = this.elapsed;
    else if (a.move === 'bat') acts.bat = this.elapsed;
    else if (a.move === 'punch') acts.punch = { hand: a.hand ?? 'right', at: this.elapsed };
    else acts.slash = { move: a.move, hand: a.hand ?? 'right', at: this.elapsed };
  }

  /** A dent in the vehicle player `id` drives: pressed in once the pose drawn here counts it. */
  dent(id: string, d: Dent) {
    const r = this.remotes.get(id);
    if (r) (r.early ??= new EarlyDents()).add(d, this.elapsed);
  }

  /** What others' vehicles show of their damage, for checking it in the browser. */
  damage() {
    const out: { id: string; dents: number; panes: number; smoke: string | null }[] = [];
    for (const [id, r] of this.remotes) if (r.vehicle) out.push({ id, dents: r.vehicle.dented, panes: r.vehicle.panesBroken, smoke: r.vehicle.smoking });
    return out;
  }

  /** Frames drawn with others' moves, for checking them in the browser. */
  readonly drew = { swing: 0, recoil: 0, reload: 0, aim: 0, punch: 0, slash: 0, binoculars: 0, emotes: {} as Record<string, number> };

  /** Seconds this has run, for timing others' moves. */
  private elapsed = 0;

  /** Draws everyone present where they were a moment ago; `eye` is the camera. */
  update(dt: number, eye: { x: number; y: number; z: number }, rainLight = false) {
    this.elapsed += dt;
    const client = this.client();
    const present = client?.present() ?? [];
    const here = new Set(present.map((p) => p.id));
    for (const [id, r] of this.remotes) if (!here.has(id)) this.remove(id, r);
    this.placeLeft(dt, eye, client?.status === 'open' ? (client.view?.vehicles ?? []) : [], client?.id ?? null);
    if (!client || !client.view) return;
    const time = client.drawTime();
    // The driver hears when someone climbs into their vehicle.
    const riders = new Set<string>();
    const crew: { seat: number; tu: [number, number] }[] = [];
    for (const player of present) {
      const pose = client.tracks.get(player.id)?.sample(time);
      if (pose?.k === 'seat' && pose.of === client.id && this.own()) {
        riders.add(player.id);
        if (pose.tu) crew.push({ seat: pose.seat, tu: pose.tu });
      }
    }
    this.crew = crew;
    for (const id of riders) if (!this.riders.has(id)) this.onBoard(client.view.players.find((p) => p.id === id)?.name ?? 'Someone');
    this.riders = riders;
    for (const player of present) {
      const sampled = client.tracks.get(player.id)?.sample(time) ?? null;
      if (!sampled) continue;
      if (sampled.k === 'ride' && releasedRide(sampled, player.id, client.view.vehicles)) {
        const stale = this.remotes.get(player.id);
        if (stale) this.remove(player.id, stale);
        continue;
      }
      // Held by something in the town: drawn on it, where this screen has it.
      const pose = this.grips ? heldPose(sampled, this.grips) : sampled;
      // Dressed for the Dipsea, or as themselves.
      const kit = this.kit?.(player.id) ?? null;
      const look = kit?.key ?? JSON.stringify(player.look ?? {});
      const worn = () => kit?.look ?? sanitizeHero({ look: player.look ?? {} }).look;
      let r = this.remotes.get(player.id);
      if (!r) {
        const tag = document.createElement('div');
        tag.className = 'nametag';
        this.tags.append(tag);
        r = { acts: { shot: -Infinity, bat: -Infinity, punch: null, slash: null }, walker: new WalkerActor(this.app, this.world, worn()), look, vehicle: null, tag, pose };
        this.remotes.set(player.id, r);
        kit?.dress?.(r.walker.person);
      }
      if (r.look !== look) {
        r.look = look;
        r.walker.setLook(worn());
        kit?.dress?.(r.walker.person);
      }
      r.walker.lifting = kit?.won ?? false;
      r.pose = pose;
      if (pose.k === 'foot' && pose.dino) {
        this.dropVehicle(r);
        r.walker.person.visible = false;
        (r.dino ??= new PlayerDino(this.app)).draw(pose, pose.dino, time);
      } else {
        r.dino?.destroy();
        r.dino = undefined;
        this.place(dt, r, pose, eye, time, player.look ?? {});
      }
      if (pose.k === 'ride' && pose.model === 'formula' && r.vehicle)
        setFormulaLight(this.app, r.vehicle.rig.root, rainLight && !pose.bt);
      // A predator's bite shows once; halved or in a hut, there's nobody to draw.
      if (pose.k === 'foot' && pose.bt) {
        if (!this.bitten.has(player.id)) this.onBitten?.(pose, worn());
        this.bitten.add(player.id);
      } else this.bitten.delete(player.id);
      if (pose.k === 'foot' && (pose.sh === 1 || pose.bt === 2)) r.walker.person.visible = false;
      // The name tag, in the player's color, within range and in front of the camera.
      const color = playerColor(client.view, player.id);
      // Just above the head, or the roof of the vehicle.
      const head =
        pose.y + (pose.k === 'ride' ? (specs[pose.model as ModelId]?.height ?? 2) + 0.5 : pose.k === 'seat' ? 0.6 : pose.dino ? dinoRules.species[pose.dino.species].height + 0.4 : 2.0);
      const near = Math.hypot(pose.x - eye.x, pose.y - eye.y, pose.z - eye.z) < presenceRules.tagRange;
      const screen = near ? this.project(pose.x, head, pose.z) : null;
      r.tag.hidden = !screen;
      // The name, after an icon for what they're up to, kept current even off screen.
      const label = pose.st ? `${statusIcons[pose.st]} ${player.name}` : player.name;
      if (r.tag.textContent !== label) r.tag.textContent = label;
      if (screen) {
        r.tag.style.borderColor = color;
        r.tag.style.transform = `translate(${Math.round(screen.x)}px, ${Math.round(screen.y)}px) translate(-50%, -100%)`;
      }
    }
  }

  private place(dt: number, r: Remote, p: NetPose, eye: { x: number; y: number; z: number }, time: number, look: Record<string, unknown>) {
    if (p.k === 'foot') {
      this.dropVehicle(r);
      // On horseback: your copy of their horse goes where they have it, them in its saddle.
      const horse = p.hr && !p.tq ? this.horses?.horses[p.hr[0]] : undefined;
      if (horse && p.hr && horse !== this.horses!.riding) {
        this.horses!.remote(horse.id, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, speed: p.hr[1], buck: p.hr[2] === 1, gait: p.hr[3] });
        const seat = this.saddle(horse.id);
        if (seat) return r.walker.astride(dt, seat.point, seat.rotation, this.riderGun(r, p.ga));
      }
      const a = r.acts;
      const since = (t: number) => this.elapsed - t;
      const hold: Hold | undefined =
        p.w && (gunsInHand as readonly string[]).includes(p.w)
          ? {
              weapon: p.w as WeaponId,
              pitch: p.pitch,
              swing: p.w === 'bat' && since(a.bat) < 0.45 ? since(a.bat) / 0.45 : -1,
              recoil: Math.max(0, 1 - since(a.shot) / 0.15),
              ...(p.rl !== undefined ? { reload: p.rl } : {}),
              ...(p.ad ? { aim: true } : {}),
            }
          : undefined;
      const punch: Punch | undefined = !hold && a.punch && since(a.punch.at) < punchTime ? { hand: a.punch.hand, t: since(a.punch.at) / punchTime } : undefined;
      const slash: Slash | undefined = p.w === 'claws' && a.slash && since(a.slash.at) < slashTime ? { move: a.slash.move, hand: a.slash.hand, t: since(a.slash.at) / slashTime } : undefined;
      r.walker.gesture = p.em ?? (p.bn ? 'binoculars' : null);
      const d = this.drew;
      if (hold && hold.swing >= 0) d.swing++;
      if (hold && hold.recoil > 0) d.recoil++;
      if (hold?.reload !== undefined) d.reload++;
      if (hold?.aim) d.aim++;
      if (punch) d.punch++;
      if (slash) d.slash++;
      if (p.bn) d.binoculars++;
      if (p.em) d.emotes[p.em] = (d.emotes[p.em] ?? 0) + 1;
      r.walker.climbing = p.wl === 1;
      r.walker.claws = p.w === 'claws';
      r.walker.web = p.sw ? new V3(...p.sw) : null;
      r.walker.webbed = p.wb === 1;
      r.walker.visor = !!p.bm;
      r.walker.gliding = p.gl === 1;
      r.walker.grapple = p.gp ? new V3(...p.gp) : null;
      r.beam = p.bm ? new V3(...p.bm) : null;
      // Flying: his velocity from the pose's speeds along and across his heading, and climb.
      const s = Math.sin(p.yaw),
        c = Math.cos(p.yaw);
      r.walker.flying = p.fl ? { velocity: new V3(-s * p.fw + c * p.sd, p.vy, -c * p.fw - s * p.sd), boost: p.fl === 2 } : null;
      r.walker.jetpack = p.jp ? { thrust: p.jp[0], pitch: p.jp[1], roll: p.jp[2], flying: p.jp[3] === 1 } : null;
      // On a zip line: the trolley along the cable where they hang (specs/55-muir-woods.md#riding).
      const zipLine = p.zl ? this.world.muirWoods?.course?.lines[p.zl[0]] : undefined;
      const along = p.zl && zipLine ? zipLine.cable.tangent(p.zl[1]) : null;
      r.walker.zipline = along ? { yaw: Math.atan2(-along.x, -along.z), pitch: Math.asin(along.y) } : null;
      r.walker.feet = gearOf(p).feet;
      // Mr. Hangreen: a new pound rings out dust; a car over his head or flying from his hands.
      if (p.pd !== undefined) {
        if (r.pounds !== undefined && p.pd > r.pounds) this.pounds.push({ x: p.x, y: p.y, z: p.z });
        r.pounds = p.pd;
      }
      const held = p.hc && specs[p.hc.m as ModelId] ? p.hc : null;
      if (r.heldCar && (!held || r.heldCar.model !== held.m)) {
        r.heldCar.destroy();
        r.heldCar = null;
      }
      if (held) {
        r.heldCar ??= new RemoteVehicle(this.app, 'held:' + held.m, held.m as ModelId, null);
        r.heldCar.rig.root.setPosition(held.p[0], held.p[1], held.p[2]);
        r.heldCar.rig.root.setRotation(new Quat(held.q[0], held.q[1], held.q[2], held.q[3]));
      }
      r.walker.update(dt, walkerOf(p, r.walker.bodyHeight, (x, z, y) => this.world.ground(x, z, y).y), true, hold, punch, slash);
      return;
    }
    if (p.k === 'seat') {
      // A passenger: hidden inside cars and airplanes, as drivers are; on a motorcycle's pillion.
      this.dropVehicle(r);
      const host = this.hostOf(p.of);
      const spec = host ? specs[host.model] : null;
      const seat = host && spec?.kind === 'car' && spec.bike ? pillionSaddle(host.root, host.built) : null;
      if (seat && spec?.kind === 'car') r.walker.ride(dt, seat, spec.style);
      else r.walker.person.visible = false;
      return;
    }
    if (!(p.model in specs)) {
      this.dropVehicle(r);
      r.walker.person.visible = false;
      return;
    }
    const model = p.model as ModelId;
    const key = remoteKey(p);
    if (r.vehicle?.key !== key) {
      this.dropVehicle(r);
      r.vehicle = new RemoteVehicle(this.app, key, model, p.paint, p.lk);
    }
    if (r.early) for (const d of r.early.take(this.elapsed, (p.dn ?? 0) - r.vehicle.dented)) r.vehicle.dent(d);
    if (model === 'formula') dressDriver(this.app, r.vehicle.rig.root, racingGear(look, 0));
    r.vehicle.update(dt, p, this.world, eye, time);
    const spec = specs[model];
    const saddle = ridesInView(spec) ? r.vehicle.saddle : null;
    const harness = saddle && spec.kind === 'plane' ? r.vehicle.harness : null;
    if (harness) {
      // In the air once well clear of the ground under it.
      const at = harness.stand;
      r.walker.hang(dt, harness, at.y - this.world.ground(at.x, at.z, at.y + 1).y > 1.2, p.speed);
    } else if (saddle && spec.kind !== 'plane') r.walker.ride(dt, saddle, spec.style, this.riderGun(r, p.ga));
    else if (saddle && spec.kind === 'plane' && spec.gyro) r.walker.ride(dt, saddle, 'gyro');
    else r.walker.person.visible = false;
  }

  /** A rider's pistol out at their aim, kicking with each shot (specs/18-weapons.md#while-riding). */
  private riderGun(r: Remote, ga: [number, number] | undefined): Hold | undefined {
    return ga && { weapon: 'pistol', turn: ga[0], pitch: ga[1], swing: -1, recoil: Math.max(0, 1 - (this.elapsed - r.acts.shot) / 0.15) };
  }

  /** Others' cars left standing, with whose they are: for shots, blasts and crashes to hit. */
  leftDrawn(): DrawnEscort[] {
    return [...this.left.values()].map(({ owner, pose }) => ({ owner, pose }));
  }

  /** Sends a hit on another player's left car to them: `points` of wear and a shove. */
  onLeftHit?: CopHit;

  /** Where others' vehicles are on fire: driven, or left where they got out. */
  burning(): { x: number; y: number; z: number }[] {
    const out: { x: number; y: number; z: number }[] = [];
    for (const r of this.remotes.values()) if (r.pose?.k === 'ride' && r.pose.fi) out.push(r.pose);
    for (const { pose } of this.left.values()) if (pose.fi) out.push(pose);
    return out;
  }

  /** Others' own vehicles drawn where they left them, for checking in the browser. */
  leftVehicles() {
    return [...this.left].map(([id, l]) => ({ id, model: l.pose.model, x: l.pose.x, z: l.pose.z, smoke: l.vehicle.smoking, look: l.pose.lk ?? '' }));
  }

  /** What a player wears over their own look: their runner's kit in the Dipsea (specs/60-dipsea.md#together). */
  kit?: (id: string) => RaceKit | null;
  /** Whether a vehicle left here is put aside for now, off the Dipsea's course. */
  putAside?: (at: { x: number; z: number }) => boolean;
  /** Player `id`'s figure, if they're drawn. */
  figure(id: string): PersonActor | null {
    const person = this.remotes.get(id)?.walker.person;
    return person?.root.enabled ? person : null;
  }

  /** Draws others' own vehicles where they left them, and lets go of those driven off or gone. */
  private placeLeft(dt: number, eye: { x: number; y: number; z: number }, list: readonly SharedVehicle[], me: string | null) {
    const keep = new Set<string>();
    for (const v of list) {
      const pose = v.own !== me ? leftPose(v) : null;
      if (!pose || this.putAside?.(pose)) continue;
      keep.add(v.id);
      const key = remoteKey(pose);
      let l = this.left.get(v.id);
      if (l?.vehicle.key !== key) {
        l?.vehicle.destroy();
        l = { vehicle: new RemoteVehicle(this.app, key, pose.model as ModelId, pose.paint, pose.lk), pose, owner: v.own! };
        this.left.set(v.id, l);
      }
      // Named as its owner's device names it, for hits on it to go back to them.
      l.pose = { ...pose, vid: v.id.slice(v.own!.length + 1) };
      l.vehicle.update(dt, pose, this.world, eye);
    }
    for (const [id, l] of this.left)
      if (!keep.has(id)) {
        l.vehicle.destroy();
        this.left.delete(id);
      }
  }

  private dropVehicle(r: Remote) {
    r.vehicle?.destroy();
    r.vehicle = null;
  }

  private remove(id: string, r: Remote) {
    this.dropVehicle(r);
    r.heldCar?.destroy();
    r.dino?.destroy();
    r.walker.person.root.destroy();
    r.tag.remove();
    this.remotes.delete(id);
  }

  /** The vehicle player `id` is driving as drawn here: someone else's, or yours. */
  private hostOf(id: string): OwnVehicle | null {
    if (id === this.client()?.id) return this.own();
    const r = this.remotes.get(id);
    if (!r?.vehicle || r.pose?.k !== 'ride') return null;
    return { root: r.vehicle.rig.root, built: r.vehicle.rig.model, model: r.vehicle.model, speed: r.pose.speed };
  }

  /** Your seat on the pillion of motorcycle someone else rides, if that's where you are. */
  pillionOf(driver: string) {
    const host = this.hostOf(driver);
    const spec = host ? specs[host.model] : null;
    const seat = host && spec?.kind === 'car' && spec.bike === 'motorcycle' ? pillionSaddle(host.root, host.built) : null;
    return seat && spec?.kind === 'car' ? { seat, style: spec.style } : null;
  }

  // Rides: the vehicles others drive, for riding along.

  get me() {
    return this.client()?.id ?? null;
  }

  all(): Ride[] {
    const client = this.client();
    if (!client?.view) return [];
    const time = client.drawTime();
    const out: Ride[] = [];
    for (const [id, r] of this.remotes) {
      const p = r.pose;
      if (p?.k !== 'ride' || !r.vehicle) continue;
      const spec = specs[r.vehicle.model];
      // Velocity from where it was drawn a tenth of a second ago.
      const before = client.tracks.get(id)?.sample(time - 0.1);
      const position = new V3(p.x, p.y, p.z);
      const orientation = new BodyQuat(...p.q);
      const velocity =
        before?.k === 'ride' && before.model === p.model ? position.sub(new V3(before.x, before.y, before.z)).scale(10) : orientation.rotate(new V3(0, 0, -1)).scale(p.speed);
      const airborne = spec.kind === 'plane' && p.y - this.world.ground(p.x, p.z, p.y + 1).y > 1.5;
      const aboard: Ride['aboard'] = [];
      for (const [other, o] of this.remotes) if (other !== id && o.pose?.k === 'seat' && o.pose.of === id) aboard.push({ id: other, seat: o.pose.seat });
      const name = client.view.players.find((pl) => pl.id === id)?.name ?? 'Player';
      out.push({ driver: id, name, model: r.vehicle.model, position, orientation, velocity, airborne, ramp: p.ramp, aboard });
    }
    return out;
  }

  addHeat(heat: ExhaustHeat) {
    for (const r of this.remotes.values()) {
      if (!r.vehicle || r.pose?.k !== 'ride') continue;
      const spec = specs[r.vehicle.model];
      if (spec.kind === 'plane') heat.add(r.vehicle.rig.root, spec, r.pose.th ?? 0, r.pose.ab ?? 0);
    }
  }

  ejected(driver: string) {
    const pose = this.poseOf(driver);
    return pose?.k === 'foot' && pose.eject === 1;
  }

  get(driver: string) {
    return this.all().find((r) => r.driver === driver);
  }

  /**
   * The other players riding with you, as drawn here, for the Aboard list: `driver` is whose
   * vehicle you're in (your own id when you drive), null on foot (specs/08-player-and-carjacking.md#whos-aboard).
   */
  aboard(driver: string | null): { name: string; color: string }[] {
    const client = this.client();
    const view = client?.status === 'open' ? client.view : null;
    if (!client?.id || !view) return [];
    const players = view.players.map((p) => {
      const pose = this.remotes.get(p.id)?.pose;
      const seated = pose?.k === 'seat' ? pose : null;
      return { id: p.id, name: p.name, color: playerColor(view, p.id), in: seated?.of ?? null, seat: seated?.seat ?? 0 };
    });
    return playersAboard(client.id, driver, players);
  }

  /** Everyone present, where they're drawn, in their colors: for the map. */
  markers(): PlayerMarker[] {
    const client = this.client();
    if (!client?.view) return [];
    const out: PlayerMarker[] = [];
    for (const player of client.view.players) {
      const pose = this.remotes.get(player.id)?.pose;
      if (pose) out.push({ id: player.id, name: player.name, color: playerColor(client.view, player.id), x: pose.x, y: pose.y, z: pose.z, yaw: pose.yaw, ally: allyOf(client.view, client.id, player.id) });
    }
    return out;
  }

  /**
   * Other players as things to hit, in a match, where they're drawn: on foot an upright body,
   * in a vehicle its body. A hit goes to `hit` with the weapon's name as the server knows it.
   */
  /** Where other players' Hangreens pounded since the game last took them, for the dust. */
  readonly pounds: { x: number; y: number; z: number }[] = [];

  /** Other players' web lines (from the hand to the anchor), and anyone stuck in a web (specs/37-superheroes.md). */
  webs(): { lines: { from: V3; to: V3 }[]; stuck: { x: number; y: number; z: number; yaw: number }[]; beams: { from: V3; to: V3 }[]; cables: { from: V3; to: V3 }[] } {
    const lines: { from: V3; to: V3 }[] = [],
      cables: { from: V3; to: V3 }[] = [],
      beams: { from: V3; to: V3 }[] = [],
      stuck: { x: number; y: number; z: number; yaw: number }[] = [];
    for (const r of this.remotes.values()) {
      const p = r.pose;
      if (p?.k !== 'foot') continue;
      // Eyeblast's beam, from his visor.
      if (r.beam) beams.push({ from: new V3(p.x - Math.sin(p.yaw) * 0.12, p.y + 1.7, p.z - Math.cos(p.yaw) * 0.12), to: r.beam });
      if (r.walker.web) lines.push({ from: r.walker.rightHand(), to: r.walker.web });
      if (r.walker.grapple) cables.push({ from: r.walker.rightHand(), to: r.walker.grapple });
      if (r.walker.webbed) stuck.push({ x: p.x, y: p.y, z: p.z, yaw: p.yaw });
    }
    return { lines, stuck, beams, cables };
  }

  rivalTargets(x: number, z: number, range: number, hit: (id: string, damage: number, push: { x: number; z: number }, weapon: string) => void): Target[] {
    const out: Target[] = [];
    for (const [id, r] of this.remotes) {
      const p = r.pose;
      if (!p || p.k === 'seat' || Math.hypot(p.x - x, p.z - z) > range + 8) continue;
      const onHit: Target['hit'] = (damage, push, _point, melee, weapon) =>
        hit(id, damage, push, weapon && handWeapons.includes(weapon) ? weapon : melee ? 'fists' : 'vehicle');
      if (p.k === 'foot') {
        const down = p.tq !== null;
        out.push({ kind: 'person', x: p.x, z: p.z, y0: down ? p.y - 0.4 : p.y, y1: down ? p.y + 0.5 : p.y + 1.8, radius: down ? 0.8 : 0.4, hit: onHit });
        continue;
      }
      const spec = specs[p.model as ModelId];
      if (!spec) continue;
      const fx = -Math.sin(p.yaw),
        fz = -Math.cos(p.yaw);
      const half = spec.kind === 'car' ? spec.width / 2 : 1.3;
      const height = spec.kind === 'car' ? spec.height : 2.5;
      for (const t of [-0.33, 0, 0.33])
        out.push({ kind: 'vehicle', x: p.x + fx * t * spec.length, z: p.z + fz * t * spec.length, y0: p.y, y1: p.y + height, radius: half, hit: onHit });
    }
    return out;
  }

  /**
   * Other players' vehicles near (x, z) as moving obstacles, where they're drawn: your vehicle
   * bounces off them and they shove you on foot. Not the one driven by `skip` (the vehicle you
   * ride in).
   */
  obstacles(x: number, z: number, radius: number, skip?: string): KinematicBox[] {
    const client = this.client();
    if (!client?.view) return [];
    const out: KinematicBox[] = [];
    for (const [id, r] of this.remotes) {
      const p = r.pose;
      if (id === skip || p?.k !== 'ride' || !r.vehicle) continue;
      // Physics can run before the draw that retires the former driver's pose.
      if (releasedRide(p, id, client.view.vehicles)) continue;
      const spec = specs[p.model as ModelId];
      if (!spec || Math.hypot(p.x - x, p.z - z) > radius + (p.model === 'transporter' ? 17 : spec.length)) continue;
      out.push({ circles: poseFootprint(p.model as ModelId, p.x, p.y, p.z, p.yaw, p.trailer, p.q), velocity: this.velocityOf(id, p) });
    }
    // Those they left standing.
    out.push(...escortObstacles(this.leftDrawn(), x, z, radius, (owner, vid, n, push) => this.onLeftHit?.(owner, vid, n, push), false));
    return out;
  }

  /** A vehicle's velocity from where it was drawn a tenth of a second ago. */
  private velocityOf(id: string, p: RidePose) {
    const client = this.client();
    const before = client?.tracks.get(id)?.sample(client.drawTime() - 0.1);
    const position = new V3(p.x, p.y, p.z);
    return before?.k === 'ride' && before.model === p.model
      ? position.sub(new V3(before.x, before.y, before.z)).scale(10)
      : new BodyQuat(...p.q).rotate(new V3(0, 0, -1)).scale(p.speed);
  }

  /** Friends lying down (knocked out or over, not yet getting up), where they're drawn: to help up in co-op. */
  downed(): DownedFriend[] {
    const client = this.client();
    if (!client?.view) return [];
    const out: DownedFriend[] = [];
    for (const player of client.view.players) {
      const p = this.remotes.get(player.id)?.pose;
      if (p?.k === 'foot' && p.tq !== null && p.gu === undefined && allyOf(client.view, client.id, player.id))
        out.push({ id: player.id, name: player.name, x: p.x, y: p.y, z: p.z });
    }
    return out;
  }

  /** Others on foot, where they're drawn, for running into them in a match. */
  onFoot(): { id: string; x: number; y: number; z: number }[] {
    const out: { id: string; x: number; y: number; z: number }[] = [];
    for (const [id, r] of this.remotes) if (r.pose?.k === 'foot') out.push({ id, x: r.pose.x, y: r.pose.y, z: r.pose.z });
    return out;
  }

  /** Where player `id` was last drawn, if they're here. */
  poseOf(id: string): NetPose | null {
    return this.remotes.get(id)?.pose ?? null;
  }
}
