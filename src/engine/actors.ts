// Moving things on screen: the player's vehicles (with suspension travel, steering and
// spinning wheels), animated people, and the pools of NPC cars, pedestrians and airplanes.
import { outsideGear } from '../gameplay/formula-gear';
import { hitch } from '../physics/trailer';
import { BikeDrive, bicycleMesh, type Bicycle } from './bike-drive';
import { ankleHeight } from '../gameplay/bike-rider';
import { jointPivot } from '../gameplay/ik';
import { closePersonModel } from '../world/models/people';
import { CloseGroup, closeEnough, KeptModels } from './close-models';
import { tremor } from '../gameplay/flight-effects';
import { Burner } from './flight-effects';
import { dropSkin, FlightSurfaces } from './flight-surfaces';
import { hasPlaneBody } from '../world/models/close-planes';
import { closeRoadWheel, shapeStyles } from '../world/models/vehicles';
import { BladeMotion } from './blade-motion';
import { bladeSweep, propRate, type Sweep } from '../world/models/blade-sweep';
import type { Season } from '../gameplay/seasons';
import { braking } from '../gameplay/vehicle-state';
import { hash01 } from '../net/objects';
import { watchedBy } from '../gameplay/notice';
import { type AppBase, BoundingBox, Color, Entity, type GraphicsDevice, LIGHTFALLOFF_INVERSESQUARED, type Material, Mat4, Mesh, MeshInstance, Quat, type RenderComponent, SHADOW_PCF3_32F, SkinInstance, type StandardMaterial, Vec3 } from 'playcanvas';
import { BrakeLight, ReverseLight, TrafficLook, drawnPropStep, drawnSpinStep, headlightBeam } from '../gameplay/graphics';
import type { VehicleEntry, Walker } from '../gameplay/simulation';
import { Plane } from '../physics/plane';
import { armorFlightPose } from './flight-pose';
import { Helicopter } from '../physics/helicopter';
import { Gyro } from '../physics/gyro';
import { Boat } from '../physics/boat';
import { Car } from '../physics/car';
import { leanAngle, pedalRate, postureOf, specs, type BoatStyle, type CarSpec, type CarStyle, type PlaneSpec } from '../gameplay/vehicles';
import type { Traffic } from '../gameplay/traffic';
import type { AirTraffic } from '../gameplay/air-traffic';
import { cupModel, songbookModel } from '../world/models/winter';
import { binocularsModel, boatModel, capeWingsModel, carModel, carParts, clawModel, flameModel, heroLook, officerLook, weaponGrips, weaponModel, personModel, planeModel, randomLook, suitPaints, type BikeModel, type PersonLook, type PersonModel, type PersonPart, type VehicleModel } from '../world/models';
import { jetpackModel, jetpackNozzles } from '../world/models/jetpack';
import { canopyModel, type CanopyFlap } from '../world/models/canopy';
import { newWing, wingBrakes } from '../gameplay/canopy';
import { skateModel, skiModel, skiPoleModel, snowshoeModel, tireDressModel } from '../world/models/winter';
import { beaconColor } from '../gameplay/police';
import { breakPane, dent, engineAt, shattered, stage, type Dent } from '../gameplay/damage';
import { MeshData, type Vec3 as V } from '../world/lowpoly';
import type { WeaponId } from '../gameplay/weapons';
import { Animator, mixPose, eulerQuat, groundLift, joints, posePoints, skeleton, type Gesture, type Hold, type Pose, type Punch, type Skeleton, type Slash } from '../gameplay/animation';
import { bodyRig, type BodyRig } from '../gameplay/ik';
import { dollPose, type Ragdoll } from '../gameplay/ragdoll';
import { collarOf, dogKindOf } from './animals';
import { Quat as BodyQuat, V3 } from '../physics/math';
import type { PhysicsWorld } from '../physics/world';
import { Instances } from './instances';
import { castShadowsIf, charredMaterial, glowMaterial, haloMaterial, lowPolyMaterial, meshEntity, night, poolMaterial, seatMaterial, toMesh, toSkinnedMesh, vehicleMaterial } from './meshes';
import { puffBlob, softPuffMaterial } from './soft';
import { closeCar, hasCloseBody } from '../world/models/close-car';
import { dressCar } from '../world/models/car-look';
import { finishes, lookCode, type CarLook, type Finish } from '../gameplay/car-look';
import { hasTruckBody } from '../world/models/close-trucks';
import { isLivery } from '../world/models/liveries';
import { keepSnowOffGlass, shinePaint } from '../world/models/glass';
import { type Cockpit, seatInterior } from '../world/models/interior';
import { bindPerson, halfTurn, restOrigins, shoeJoints, shoeOrigins } from '../gameplay/skinning';
import { halfJoints, personJoints } from '../world/models/types';
import { haloRadius, navState, type NavColor } from '../gameplay/nav-lights';
import { frontOf } from '../world/models/headlight-pool';
import { foldPoint } from '../gameplay/gear';
import { crushRules } from '../gameplay/crush';
import { navColors } from '../world/models/vehicles';
import { reverseLamps } from '../world/models/reverse-lamps';
import { ReindeerActor, TeamGait } from './reindeer-actor';
import { personModelFor, townsfolkCostume, townsfolkKey } from './person-models';
import { plainLook } from '../gameplay/halloween';
import { halloweenStreetRules } from '../gameplay/halloween-streets';
import { ziplineRules } from '../gameplay/zipline';
import { trolleyModel } from '../world/canopy-line-mesh';

const meshes = new Map<string, Mesh>();

/** A person's body as one skinned mesh, shared by everyone who looks the same. */
function skinnedPerson(app: AppBase, key: string, source: PersonModel | PersonLook, cache: Map<string, Mesh> | null = meshes) {
  const cacheKey = `${key}:skin`;
  let mesh = cache?.get(cacheKey);
  if (!mesh) {
    const model = 'parts' in source ? source : closePersonModel(source);
    const rest = restOrigins(model);
    const origins = [...personJoints, ...halfJoints].map((j) => rest[j]);
    const names = [...personJoints, ...halfJoints.map((j) => `${j} half`)];
    origins.push(...shoeOrigins(model, rest));
    names.push('Left shoe', 'Right shoe');
    if (model.eyes) {
      origins.push(rest.head.add(new V3(0, model.eyes.y, 0)));
      origins.push(rest.head, rest.head);
      names.push('Eyes', 'Left brow', 'Right brow');
    }
    mesh = toSkinnedMesh(app.graphicsDevice, bindPerson(model, true), origins, names);
    mesh.incRefCount();
    cache?.set(cacheKey, mesh);
  }
  return mesh;
}
export function cached(app: AppBase, key: string, build: () => Parameters<typeof toMesh>[1] | Mesh) {
  let mesh = meshes.get(key);
  if (!mesh) {
    const data = build();
    mesh = data instanceof Mesh ? data : toMesh(app.graphicsDevice, data);
    // Cached meshes are shared; keep them alive when an actor using them is destroyed.
    mesh.incRefCount();
    meshes.set(key, mesh);
  }
  return mesh;
}

const models = new Map<string, VehicleModel>();
export function vehicleModelFor(key: string, build: () => VehicleModel) {
  let model = models.get(key);
  if (!model) models.set(key, (model = build()));
  return model;
}

/** Lets go of a vehicle's detailed model and every mesh made from it, unless one is still drawn. */
export function dropModel(key: string) {
  const parts = [...meshes].filter(([id]) => id.startsWith(key + ':'));
  // The cache's own reference is the one left.
  if (parts.some(([, mesh]) => mesh.refCount > 1 || !dropSkin(mesh))) return false;
  for (const [id, mesh] of parts) {
    meshes.delete(id);
    mesh.decRefCount();
    mesh.destroy();
  }
  models.delete(key);
  return true;
}
/** The vehicles' detailed models, about 4 MB each: those near you and the last few that were. */
const keptModels = new KeptModels(8, dropModel);

/** A car's detailed body for up close (specs/50-vehicle-silhouettes.md#detailed-bodies), built once per model and paint; null if it has none. */
function closeCarFor(key: string, entry: Pick<VehicleEntry, 'spec' | 'paint' | 'look'>, plain: VehicleModel) {
  const spec = entry.spec;
  if (spec.kind !== 'car' || !hasCloseBody(spec) || (hasTruckBody(spec) ? isLivery(entry.paint ?? spec.paint) : plain.paint === undefined)) return null;
  return vehicleModelFor(key + ':close', () => {
    const close = closeCar(spec, entry.paint ?? spec.paint, plain)!;
    keepSnowOffGlass(close);
    shinePaint(close);
    return dressed(close, spec, entry.look, true);
  });
}

/** A car's model wearing its look, if it has one. */
export const dressed = (model: VehicleModel, spec: CarSpec, look: CarLook | undefined, close = false) => (look ? dressCar(model, spec, look, close) : model);

/** Lights one lens of a police light bar at a time while the siren's on; both dark when off. */
function flashBeacons(rig: VehicleRig, on: boolean, time: number) {
  if (!rig.beacons) return;
  const lit = on ? beaconColor(time) : null;
  rig.beacons.red.enabled = lit === 'red';
  rig.beacons.blue.enabled = lit === 'blue';
}

/** One unit-radius halo per light color, shared by every aircraft. */
function haloMesh(app: AppBase, color: NavColor) {
  return cached(app, 'halo:' + color, () => new MeshData().blob(0, 0, 0, 1, 1, 1, navColors[color], 4));
}

/**
 * An aircraft's lights: glowing lenses that are lit, flashed or dark by `navState`, and at
 * night a halo around each lit one that keeps its size on screen, so airplanes show from afar.
 */
class NavLightRig {
  private position: Entity;
  private beacon: Entity;
  private strobe: Entity;
  private halos: { entity: Entity; kind: 'position' | 'beacon' | 'strobe'; at: Vec3 }[] = [];
  private readonly phase: number;
  private static made = 0;

  constructor(app: AppBase, key: string, root: Entity, nav: NonNullable<VehicleModel['navLights']>) {
    const lens = (name: 'position' | 'beacon' | 'strobe') => {
      const e = meshEntity(app.graphicsDevice, 'Nav ' + name, cached(app, `${key}:nav-${name}`, () => nav[name]), {
        castShadows: false,
        receiveShadows: false,
        material: glowMaterial(),
      });
      e.enabled = false;
      root.addChild(e);
      return e;
    };
    this.position = lens('position');
    this.beacon = lens('beacon');
    this.strobe = lens('strobe');
    for (const l of nav.lights) {
      const entity = meshEntity(app.graphicsDevice, 'Halo', haloMesh(app, l.color), { castShadows: false, receiveShadows: false, material: haloMaterial() });
      entity.setLocalPosition(...l.at);
      entity.enabled = false;
      root.addChild(entity);
      this.halos.push({ entity, kind: l.kind, at: new Vec3(...l.at) });
    }
    this.phase = (NavLightRig.made++ * 0.37) % 1;
  }

  /** Which lenses are lit right now, and how many night halos show. */
  get lit() {
    return { position: this.position.enabled, beacon: this.beacon.enabled, strobe: this.strobe.enabled, halos: this.halos.filter((h) => h.entity.enabled).length };
  }

  update(time: number, powered: boolean, airborne: boolean, camera?: Vec3) {
    const state = navState(time, powered, airborne, this.phase);
    this.position.enabled = state.position;
    this.beacon.enabled = state.beacon;
    this.strobe.enabled = state.strobe;
    const at = new Vec3();
    for (const h of this.halos) {
      const lit = state[h.kind];
      // Steady lights glow only at night; a strobe's flash shows by day too.
      const show = lit && camera !== undefined && (night.on || h.kind === 'strobe');
      h.entity.enabled = show;
      if (!show) continue;
      h.entity.parent!.getWorldTransform().transformPoint(h.at, at);
      // The halo is in the aircraft's frame, which isn't scaled, so its local scale is its radius.
      const r = haloRadius(at.distance(camera!)) * (h.kind === 'strobe' ? 1.6 : 1);
      h.entity.setLocalScale(r, r, r);
    }
  }
}

/**
 * Turns a helicopter's rotors by `turns` revolutions of the main rotor. A real rotor's 8 turns a
 * second would strobe at the frame rate, so callers pass a slower, steady-looking spin.
 */
export function spinRotors(rig: VehicleRig, turns: number) {
  rig.rotor?.setLocalEulerAngles(0, (turns * 360) % 360, 0);
  rig.tailRotor?.setLocalEulerAngles((turns * 360 * 3.3) % 360, 0, 0);
}

/** How fast rotors are drawn turning at full speed, revolutions a second. */
export const drawnRotorRate = 1.6;

/**
 * Folds retractable gear `down` of the way down (1 down, 0 up): each leg turns about its pivot,
 * and its wheel, already placed and turned for the gear down, swings with it.
 */
export function foldGear(rig: VehicleRig, down: number) {
  const gear = rig.model.gear;
  if (!gear) return;
  gear.forEach((leg, i) => {
    const turn = new Quat().setFromAxisAngle(new Vec3(...leg.axis), (leg.angle * (1 - down) * 180) / Math.PI);
    rig.legs[i]?.setLocalRotation(turn);
    const wheel = rig.wheels[i];
    if (!wheel || down >= 1) return;
    const at = wheel.getLocalPosition();
    wheel.setLocalPosition(...foldPoint(leg, [at.x, at.y, at.z], down));
    wheel.setLocalRotation(new Quat().mul2(turn, wheel.getLocalRotation()));
  });
}

/**
 * Lowers an airplane's flaps `f` of the way (0 up, 1 full; specs/05-flight.md#flaps): each panel
 * turns down about its hinge line and, Fowler flaps, runs back on its tracks.
 */
export function setFlaps(rig: VehicleRig, f: number) {
  const flaps = rig.model.flaps;
  if (!flaps) return;
  flaps.forEach((flap, i) => {
    const e = rig.flaps[i];
    if (!e) return;
    e.setLocalPosition(flap.hinge[0] + flap.slide[0] * f, flap.hinge[1] + flap.slide[1] * f, flap.hinge[2] + flap.slide[2] * f);
    e.setLocalRotation(new Quat().setFromAxisAngle(new Vec3(...flap.axis), (flap.angle * f * 180) / Math.PI));
  });
}

/**
 * Swings a sailboat's boom out by `boom` radians (positive to the right), the jib following
 * it; luffing in a `flap` m/s wind, they flutter about it.
 */
export function swingSails(rig: VehicleRig, boom: number, flap: number, time: number) {
  if (!rig.sails) return;
  const flutter = flap > 0 ? Math.min(0.12, flap * 0.012) * Math.sin(time * 9) + Math.min(0.06, flap * 0.006) * Math.sin(time * 23) : 0;
  rig.sails.main.setLocalEulerAngles(0, ((boom + flutter) * 180) / Math.PI, 0);
  rig.sails.jib.setLocalEulerAngles(0, ((boom * 0.7 - flutter * 1.5) * 180) / Math.PI, 0);
}

/** Turns a rig's turret (yaw from the hull, positive left) and raises its gun (pitch, positive up). */
export function aimTurret(rig: VehicleRig, yaw: number, pitch: number) {
  if (!rig.turret) return;
  rig.turret.yaw.setLocalEulerAngles(0, (yaw * 180) / Math.PI, 0);
  rig.turret.gun.setLocalEulerAngles((pitch * 180) / Math.PI, 0, 0);
}

/** The seat follows the vehicle's lean. The bars stay fixed relative to that seat. */
export function saddleIn(rig: VehicleRig) {
  const { seat, hand } = rig.model as Partial<BikeModel>;
  if (!seat) return null;
  const point = new Vec3();
  rig.root.getWorldTransform().transformPoint(new Vec3(...seat), point);
  return {
    point,
    rotation: rig.root.getRotation().clone(),
    bike: hand ? rig.model as BikeModel : undefined,
    drive: rig.drive,
  };
}

/** A hang glider's harness points in the world (see `VehicleActor.harness`), or null for anything else. */
export function harnessIn(rig: VehicleRig) {
  const h = (rig.model as Partial<{ harness: { stand: [number, number, number]; prone: [number, number, number] } }>).harness;
  if (!h) return null;
  const m = rig.root.getWorldTransform();
  const stand = new Vec3(),
    prone = new Vec3();
  m.transformPoint(new Vec3(...h.stand), stand);
  m.transformPoint(new Vec3(...h.prone), prone);
  return { stand, prone, rotation: rig.root.getRotation().clone() };
}

/** A vehicle entity tree: body plus separately animated wheels and propeller. */
export class VehicleRig {
  readonly trailer?: VehicleRig;
  readonly root: Entity;
  readonly wheels: Entity[] = [];
  readonly drive?: BikeDrive;
  readonly propeller?: Entity;
  /** Further propellers on a multi-engine airplane (the first is `propeller`). */
  readonly extraProps: Entity[] = [];
  /** A rear ramp's hinge, turned about x to open and shut it. */
  readonly ramp?: Entity;
  /** A police light bar's red and blue lenses, glowing in turn. */
  readonly beacons?: { red: Entity; blue: Entity };
  /** Headlight and taillight glow, shown at night. */
  readonly lamps?: Entity;
  /** Soft halos round the headlights and taillights, at night. */
  readonly halos?: Entity;
  /** Brake lamps, lit while braking or standing with a driver. */
  readonly brakes?: Entity;
  /** The white lenses that light in reverse, and their halos at night. */
  private readonly reversing?: Entity;
  private readonly reverseHalos?: Entity;
  /** The drawn pool of headlight on the road ahead, at night while it's moving. */
  readonly pool?: Entity;
  /** An aircraft's position lights, beacon and strobes. */
  readonly nav?: NavLightRig;
  /** A helicopter's main rotor (turned about y) and tail rotor (about x). */
  readonly rotor?: Entity;
  readonly tailRotor?: Entity;
  /** Retractable gear's legs, each at its pivot, folded about its axis. */
  readonly legs: Entity[] = [];
  /** Flap panels, each at its hinge (specs/05-flight.md#flaps). */
  readonly flaps: Entity[] = [];
  /** A turret, turned about its ring, and its gun, pitched in it. */
  readonly turret?: { yaw: Entity; gun: Entity };
  /** A sailboat's mainsail and jib, each swung about y. */
  readonly sails?: { main: Entity; jib: Entity };
  /** Santa's reindeer out ahead of the sleigh, each galloping (`TeamGait`). */
  readonly team?: ReindeerActor[];
  /** The links of the team's chain, from the sleigh's out to the leaders', each bending at its hitch (`TeamGait`). */
  readonly teamLinks: Entity[] = [];
  /** The bulbs on the team's traces, glowing at night with the rest. */
  private readonly teamLights: Entity[] = [];

  /** The body mesh, when this rig has its own copy (to dent). */
  readonly body?: Mesh;
  readonly model: VehicleModel;
  private blades?: BladeMotion[];

  bladeBlur(engine: number, rotor = 0, collective = 0.5) {
    if (!this.blades || this.charred) return;
    for (const part of this.blades) part.update(engine, rotor, collective, this.seated);
  }

  constructor(app: AppBase, key: string, model: VehicleModel, ownBody = false) {
    this.model = model;
    // No snow on the glass (specs/48-seasons.md#snow-on-vehicles), marked before any mesh is made from it.
    keepSnowOffGlass(model);
    shinePaint(model);
    this.root = new Entity(key);
    if (model.trailer) {
      this.trailer = new VehicleRig(app, key + ':trailer', model.trailer);
      this.trailer.root.reparent(this.root);
      this.trailer.root.setLocalPosition(hitch.x, hitch.y, hitch.z);
    }
    const bicycle = (model as Partial<BikeModel>).crank ? model as Bicycle : undefined;
    const build = () => bicycle ? bicycleMesh(app.graphicsDevice, bicycle) : toMesh(app.graphicsDevice, model.body);
    if (ownBody) this.body = build();
    const mesh = this.body ?? cached(app, key + ':body', build);
    const body = meshEntity(app.graphicsDevice, 'Body', mesh);
    this.root.addChild(body);
    if (bicycle) this.drive = new BikeDrive(body, mesh, bicycle);
    if (model.lamps?.vertexCount) {
      this.lamps = meshEntity(app.graphicsDevice, 'Lamps', cached(app, key + ':lamps', () => model.lamps!), {
        castShadows: false,
        receiveShadows: false,
        material: glowMaterial(),
      });
      this.lamps.enabled = false;
      this.root.addChild(this.lamps);
    }
    if (model.brakes?.vertexCount) {
      this.brakes = meshEntity(app.graphicsDevice, 'Brake lamps', cached(app, key + ':brakes', () => model.brakes!), {
        castShadows: false,
        receiveShadows: false,
        material: glowMaterial(),
      });
      this.brakes.enabled = false;
      this.root.addChild(this.brakes);
    }
    const reverse = reverseLamps(model.brakes);
    if (reverse) {
      const lamp = (name: string, part: string, mesh: MeshData, material: StandardMaterial) => {
        const e = meshEntity(app.graphicsDevice, name, cached(app, key + part, () => mesh), { castShadows: false, receiveShadows: false, material });
        e.enabled = false;
        this.root.addChild(e);
        return e;
      };
      this.reversing = lamp('Reverse lamps', ':reversing', model.reversing ?? reverse.lenses, glowMaterial());
      this.reverseHalos = lamp('Reverse lamp halos', ':reversing:halos', reverse.halos, haloMaterial());
    }
    if (model.halos?.vertexCount) {
      this.halos = meshEntity(app.graphicsDevice, 'Lamp halos', cached(app, key + ':halos', () => model.halos!), {
        castShadows: false,
        receiveShadows: false,
        material: haloMaterial(),
      });
      this.halos.enabled = false;
      this.root.addChild(this.halos);
    }
    if (model.beam?.vertexCount) {
      this.pool = meshEntity(app.graphicsDevice, 'Headlight pool', cached(app, key + ':beam', () => model.beam!), {
        castShadows: false,
        receiveShadows: false,
        material: poolMaterial(),
      });
      this.pool.enabled = false;
      this.root.addChild(this.pool);
    }
    const wheel = !model.hiddenWheels && model.wheels.length ? cached(app, key + ':wheel', () => model.wheel) : null;
    for (const mount of wheel ? model.wheels : []) {
      const holder = new Entity('Wheel');
      holder.setLocalPosition(...mount.position);
      if (mount.widthScale) holder.setLocalScale(mount.widthScale, 1, 1);
      holder.addChild(meshEntity(app.graphicsDevice, 'Tire', wheel!));
      this.root.addChild(holder);
      this.wheels.push(holder);
    }
    const rotating = (entity: Entity, part: { mesh: MeshData; sweep: Sweep }) => {
      const cacheKey = key + ':sweep:' + part.sweep.axis;
      (this.blades ??= []).push(new BladeMotion(entity.render!.meshInstances[0], part.sweep,
        () => cached(app, cacheKey, () => bladeSweep(part.mesh, part.sweep))));
    };
    if (model.propeller) {
      this.propeller = meshEntity(app.graphicsDevice, 'Propeller', cached(app, key + ':prop', () => model.propeller!.mesh), {
        castShadows: false,
      });
      this.propeller.setLocalPosition(...model.propeller.hub);
      this.root.addChild(this.propeller);
      rotating(this.propeller, model.propeller);
    }
    if (model.propellers) {
      const mesh = cached(app, key + ':props', () => model.propellers!.mesh);
      model.propellers.hubs.forEach((hub, i) => {
        const prop = meshEntity(app.graphicsDevice, 'Propeller', mesh, { castShadows: false });
        prop.setLocalPosition(...hub);
        this.root.addChild(prop);
        rotating(prop, model.propellers!);
        if (i === 0) (this as { propeller?: Entity }).propeller = prop;
        else this.extraProps.push(prop);
      });
    }
    if (model.beacons) {
      const lens = (color: 'red' | 'blue') => {
        const e = meshEntity(app.graphicsDevice, 'Beacon ' + color, cached(app, key + ':' + color, () => model.beacons![color]), {
          castShadows: false,
          receiveShadows: false,
          material: glowMaterial(),
        });
        e.enabled = false;
        this.root.addChild(e);
        return e;
      };
      (this as { beacons?: { red: Entity; blue: Entity } }).beacons = { red: lens('red'), blue: lens('blue') };
    }
    if (model.navLights) this.nav = new NavLightRig(app, key, this.root, model.navLights);
    for (const [name, part] of [
      ['rotor', model.rotor],
      ['tailRotor', model.tailRotor],
    ] as const) {
      if (!part) continue;
      const e = meshEntity(app.graphicsDevice, name, cached(app, `${key}:${name}`, () => part.mesh), { castShadows: name === 'rotor' });
      e.setLocalPosition(...part.hub);
      this.root.addChild(e);
      rotating(e, part);
      (this as { rotor?: Entity; tailRotor?: Entity })[name] = e;
    }
    if (model.team) {
      const team = model.team;
      const deer = team.deer.map(() => new ReindeerActor(app, team.hips));
      (this as { team?: ReindeerActor[] }).team = deer;
      // The chain: each link hitched to the one behind, its pair, traces and bulbs placed from its hitch.
      let behind = this.root,
        from: V = [0, 0, 0];
      team.links.forEach((l, k) => {
        const link = new Entity('Team link');
        link.setLocalPosition(l.hitch[0] - from[0], l.hitch[1] - from[1], l.hitch[2] - from[2]);
        behind.addChild(link);
        const at = (e: Entity) => {
          e.setLocalPosition(-l.hitch[0], -l.hitch[1], -l.hitch[2]);
          link.addChild(e);
          return e;
        };
        at(meshEntity(app.graphicsDevice, 'Traces', cached(app, `${key}:traces${k}`, () => l.traces)));
        for (const [name, mesh, material] of [
          ['Trace lamps', l.lamps, glowMaterial()],
          ['Trace halos', l.halos, haloMaterial()],
        ] as const) {
          if (!mesh.vertexCount) continue;
          const e = at(meshEntity(app.graphicsDevice, name, cached(app, `${key}:${name}${k}`, () => mesh), { castShadows: false, receiveShadows: false, material }));
          e.enabled = false;
          this.teamLights.push(e);
        }
        for (const i of l.deer) {
          const d = team.deer[i];
          deer[i].root.setLocalPosition(d[0] - l.hitch[0], d[1] - l.hitch[1], d[2] - l.hitch[2]);
          link.addChild(deer[i].root);
        }
        this.teamLinks.push(link);
        behind = link;
        from = l.hitch;
      });
    }
    if (model.turret) {
      const t = model.turret;
      const yaw = meshEntity(app.graphicsDevice, 'Turret', cached(app, key + ':turret', () => t.mesh));
      yaw.setLocalPosition(...t.ring);
      const gun = meshEntity(app.graphicsDevice, 'Gun', cached(app, key + ':gun', () => t.gun.mesh));
      gun.setLocalPosition(...t.gun.pivot);
      yaw.addChild(gun);
      this.root.addChild(yaw);
      (this as { turret?: { yaw: Entity; gun: Entity } }).turret = { yaw, gun };
    }
    if (model.sails) {
      const part = (name: 'main' | 'jib') => {
        const e = meshEntity(app.graphicsDevice, name === 'main' ? 'Mainsail' : 'Jib', cached(app, `${key}:${name}`, () => model.sails![name].mesh));
        e.setLocalPosition(...model.sails![name].pivot);
        this.root.addChild(e);
        return e;
      };
      (this as { sails?: { main: Entity; jib: Entity } }).sails = { main: part('main'), jib: part('jib') };
    }
    model.gear?.forEach((leg, i) => {
      const e = meshEntity(app.graphicsDevice, 'Gear leg', cached(app, `${key}:leg${i}`, () => leg.mesh));
      e.setLocalPosition(...leg.pivot);
      this.root.addChild(e);
      this.legs.push(e);
    });
    model.flaps?.forEach((flap, i) => {
      const e = meshEntity(app.graphicsDevice, 'Flap', cached(app, `${key}:flap${i}`, () => flap.mesh));
      e.setLocalPosition(...flap.hinge);
      this.root.addChild(e);
      this.flaps.push(e);
    });
    if (model.ramp) {
      const hinge = new Entity('Ramp');
      hinge.setLocalPosition(...model.ramp.hinge);
      hinge.addChild(meshEntity(app.graphicsDevice, 'Ramp deck', cached(app, key + ':ramp', () => model.ramp!.mesh)));
      hinge.setLocalEulerAngles((model.ramp.closed * 180) / Math.PI, 0, 0);
      this.root.addChild(hinge);
      this.ramp = hinge;
    }
    // Every part in the shared colors wears the vehicles' snow, which comes and goes with the snowfall.
    for (const r of this.root.findComponents('render') as RenderComponent[]) for (const mi of r.meshInstances) if (mi.material === lowPolyMaterial()) mi.material = vehicleMaterial();
    app.root.addChild(this.root);
    this.root.once('destroy', () => this.keepDetail(false));
  }

  private detailed = false;
  /** Counts it among those drawn in this detailed model, or takes it off again. */
  private keepDetail(on: boolean) {
    if (on === this.detailed) return;
    this.detailed = on;
    if (on) keptModels.use(this.root.name + ':close');
    else keptModels.leave(this.root.name + ':close');
  }

  /** Change only shared exterior draws. A car's deformable body belongs to its own damage rig. */
  exterior(app: AppBase, entry: Pick<VehicleEntry, 'spec' | 'paint' | 'look'>, rich: boolean) {
    const key = this.root.name, spec = entry.spec;
    if (rich) this.keepDetail(true);
    if (spec.kind === 'car') {
      // One with a detailed body gets its own wheel and lamps too (its body is swapped by its damage, below).
      const model = (rich && closeCarFor(key, entry, this.model)) || this.model;
      const wheel = cached(app, key + (rich ? ':close:wheel' : ':wheel'),
        // A marked truck keeps its plain body and wheels: only the shaped cars have a finer wheel to go with theirs.
        () => rich && model === this.model && Object.hasOwn(shapeStyles, spec.style) ? closeRoadWheel(spec, entry.paint) : model.wheel);
      if (hasCloseBody(spec)) for (const part of ['lamps', 'brakes'] as const) {
        const e = this[part], data = model[part];
        if (e && data) e.render!.meshInstances[0].mesh = cached(app, key + (rich ? ':close:' : ':') + part, () => data);
      }
      if (hasCloseBody(spec) && this.reversing) this.reversing.render!.meshInstances[0].mesh = cached(app, key + (rich ? ':close' : '') + ':reversing', () => model.reversing ?? reverseLamps(model.brakes)!.lenses);
      for (const holder of this.wheels) (holder.children[0] as Entity).render!.meshInstances[0].mesh = wheel;
      if (hasTruckBody(spec)) {
        const at = key + (model === this.model ? ':' : ':close:');
        const put = (e: Entity | undefined, part: string, data: MeshData | undefined) => {
          if (e && data) e.render!.meshInstances[0].mesh = cached(app, at + part, () => data);
        };
        put(this.beacons?.red, 'red', model.beacons?.red);
        put(this.beacons?.blue, 'blue', model.beacons?.blue);
        put(this.turret?.yaw, 'turret', model.turret?.mesh);
        put(this.turret?.gun, 'gun', model.turret?.gun.mesh);
      }
    } else {
      const id = rich ? key + ':close' : key;
      const model = rich ? vehicleModelFor(id, () => {
        const close = spec.kind === 'boat' ? boatModel(spec, true) : planeModel(spec, undefined, true);
        keepSnowOffGlass(close);
        shinePaint(close);
        return close;
      }) : this.model;
      // A part it doesn't bring its own of keeps the plain one's mesh.
      const mesh = (part: string, data: MeshData, plain: MeshData) => cached(app, (data === plain ? key : id) + ':' + part, () => data);
      const put = (e: Entity | undefined, part: string, data?: MeshData, plain?: MeshData) => {
        if (e && data && plain) e.render!.meshInstances[0].mesh = mesh(part, data, plain);
      };
      put(this.root.findByName('Body') as Entity, 'body', model.body, this.model.body);
      for (const holder of this.wheels) put(holder.children[0] as Entity, 'wheel', model.wheel, this.model.wheel);
      this.legs.forEach((leg, i) => put(leg, 'leg' + i, model.gear?.[i].mesh, this.model.gear?.[i].mesh));
      put(this.turret?.yaw, 'turret', model.turret?.mesh, this.model.turret?.mesh);
      put(this.turret?.gun, 'gun', model.turret?.gun.mesh, this.model.turret?.gun.mesh);
      // In the order they were built: propellers, then a helicopter's rotors.
      const turning = (m: VehicleModel) => [
        ...(m.propeller ? [['prop', m.propeller] as const] : []),
        ...(m.propellers?.hubs.map(() => ['props', m.propellers!] as const) ?? []),
        ...(m.rotor ? [['rotor', m.rotor] as const] : []),
        ...(m.tailRotor ? [['tailRotor', m.tailRotor] as const] : []),
      ];
      const plain = turning(this.model);
      turning(model).forEach(([part, now], i) => {
        const was = plain[i][1];
        this.blades![i].replace(mesh(part, now.mesh, was.mesh), () => cached(app, (now === was ? key : id) + ':sweep:' + now.sweep.axis, () => bladeSweep(now.mesh, now.sweep)));
      });
    }
    if (!rich) this.keepDetail(false);
  }

  /** A truck or bus in traffic, which shares its meshes with others like it, in its detailed body or its plain one. */
  dress(app: AppBase, spec: CarSpec, paint: number, rich: boolean) {
    this.exterior(app, { spec, paint }, rich);
    const model = (rich && closeCarFor(this.root.name, { spec, paint }, this.model)) || this.model;
    (this.root.findByName('Body') as Entity).render!.meshInstances[0].mesh = cached(app, this.root.name + (model === this.model ? ':body' : ':close:body'), () => model.body);
  }

  /** Lamps glow at night; `pool` also throws the headlight's pool on the road ahead. */
  nightLights(pool: boolean) {
    this.trailer?.nightLights(false);
    const on = night.on && !this.charred;
    if (this.lamps) this.lamps.enabled = on;
    if (this.halos) this.halos.enabled = on;
    for (const e of this.teamLights) e.enabled = on;
    if (this.pool) this.pool.enabled = on && pool;
  }

  /** The brake lamps on or off (never on a burnt-out shell). */
  brakeLights(on: boolean) {
    this.trailer?.brakeLights(on);
    if (this.brakes) this.brakes.enabled = on && !this.charred;
  }

  /** The white reverse lights on or off (never on a burnt-out shell), with their halos at night. */
  reverseLights(on: boolean) {
    this.trailer?.reverseLights(on);
    if (!this.reversing) return;
    this.reversing.enabled = on && !this.charred;
    this.reverseHalos!.enabled = this.reversing.enabled && night.on;
  }

  /** Seen from its own seat: drawn without its glass (specs/58-seat-view.md#glass). */
  private seated = false;
  seatView(on: boolean) {
    if (on === this.seated || this.charred) return;
    this.seated = on;
    this.swap(on ? vehicleMaterial() : seatMaterial(), on ? seatMaterial() : vehicleMaterial());
  }

  /** How the body's paint is finished (specs/21-garage.md#wheels-stripes-plates-and-finishes). */
  finish(finish: Finish | undefined) {
    const body = this.root.findByName('Body') as Entity | null;
    if (finish) body?.render!.meshInstances[0].setParameter('uFinish', finishes.indexOf(finish) + 1);
  }

  private swap(from: Material, to: Material) {
    for (const r of this.root.findComponents('render') as RenderComponent[]) for (const mi of r.meshInstances) if (mi.material === from) mi.material = to;
  }

  /** Burnt out: drawn in soot, with dead lamps. */
  private charred = false;
  char(on: boolean) {
    this.trailer?.char(on);
    if (on === this.charred) return;
    // A burnt shell is drawn whole in soot, glass and all, from the seat too.
    this.seatView(false);
    if (on) this.bladeBlur(0);
    this.charred = on;
    this.swap(on ? vehicleMaterial() : charredMaterial(), on ? charredMaterial() : vehicleMaterial());
    if (on) {
      this.nightLights(false);
      this.brakeLights(false);
      this.reverseLights(false);
    }
  }
}

/**
 * A car body's own damage (specs/14-car-damage.md): dents pressed in, and the panes they break,
 * a side window knocked out or the windshield crazed. On its own copy of the body mesh.
 */
export class BodyDamage {
  private readonly original: Float32Array;
  private readonly positions: Float32Array;
  private readonly colors: Uint8Array;
  private readonly broken = new Set<number>();
  /** How many dents are pressed in. */
  count = 0;

  constructor(
    private readonly mesh: Mesh,
    private readonly model: VehicleModel,
  ) {
    this.original = Float32Array.from(model.body.positions);
    this.positions = this.original.slice();
    this.colors = Uint8Array.from(model.body.colors);
  }

  /** Presses in each dent, breaking the glass it reaches. */
  add(dents: readonly Dent[]) {
    if (!dents.length) return;
    let recolor = false;
    for (const d of dents) {
      dent(this.positions, this.original, d);
      for (const i of shattered(this.model.panes ?? [], this.original, d, this.broken)) {
        this.broken.add(i);
        const pane = this.model.panes![i];
        breakPane(this.positions, this.colors, pane);
        if (pane.kind === 'windshield') recolor = true;
      }
      this.count++;
    }
    this.mesh.setPositions(this.positions);
    if (recolor) this.mesh.setColors32(this.colors);
    this.mesh.update();
  }

  /** Good as new: repaired, or towed back. */
  reset() {
    if (!this.count) return;
    this.positions.set(this.original);
    this.mesh.setPositions(this.positions);
    if (this.broken.size) {
      this.colors.set(this.model.body.colors);
      this.mesh.setColors32(this.colors);
    }
    this.broken.clear();
    this.count = 0;
    this.mesh.update();
  }

  /** Panes broken, for checking in the browser. */
  get panesBroken() {
    return this.broken.size;
  }
}

/** Your headlight beam's shadow map size for the graphics level, 0 for none (see `postFor`). */
export const headlightShadows = { size: 0 };

/** Scratch rotations for drawing vehicles and their wheels, reused every frame rather than made per wheel. */
const bodyTurn = new Quat(),
  leanTurn = new Quat(),
  wheelSteer = new Quat(),
  wheelRoll = new Quat(),
  turned = new Quat();

const roadFrame = new Quat();
const hub = new Vec3();

/** Keep the lane heading and road slope on both the chassis and wheels,
 * but take the body's weight transfer out of the hubs so the tires stay on the pavement. */
export function poseTrafficWheels(rig: VehicleRig, yaw: number, grade: number, look: Pick<TrafficLook, 'pitch' | 'roll' | 'steer'> | null, spin: number) {
  const deg = 180 / Math.PI;
  let pitch = look?.pitch ?? 0, roll = look?.roll ?? 0;
  const mounts = rig.model.wheels;
  if (pitch || roll) {
    // Upper bound on vertical travel under the inverse rotation. Scale both
    // angles together so even combined braking and cornering fit the arches.
    let scale = 1;
    for (const { position, bump } of mounts) {
      const travel = Math.abs(position[0] * roll) + Math.abs(position[2] * pitch);
      if (bump !== undefined && travel > bump) scale = Math.min(scale, bump / travel);
    }
    pitch *= scale;
    roll *= scale;
  }
  rig.root.setEulerAngles((grade + pitch) * deg, yaw * deg, 0);
  if (roll) rig.root.rotateLocal(0, 0, -roll * deg);
  // Inverse of Rx(pitch) Rz(-roll), applied once to the two axle rotations.
  roadFrame.setFromEulerAngles(-pitch * deg, 0, roll * deg);
  wheelRoll.setFromEulerAngles(-spin * deg, 0, 0);
  wheelSteer.setFromEulerAngles(0, (look?.steer ?? 0) * deg, 0);
  turned.mul2(wheelSteer, wheelRoll);
  turned.mul2(roadFrame, turned);
  wheelRoll.mul2(roadFrame, wheelRoll);
  for (let i = 0; i < rig.wheels.length; i++) {
    const wheel = rig.wheels[i], mount = mounts[i];
    roadFrame.transformVector(hub.set(...mount.position), hub);
    const at = wheel.getLocalPosition();
    if (!at.equals(hub)) wheel.setLocalPosition(hub);
    wheel.setLocalRotation(mount.steer ? turned : wheelRoll);
  }
}

export class PlayerVehicleActor {
  /** The model as drawn, for what rides on it (the sacks of sugar). */
  get root() {
    return this.rig.root;
  }

  private rig: VehicleRig;
  /** The paint it was built with; a new coat rebuilds the actor. */
  readonly paint: number | undefined;
  /** The code of the look it was built in, likewise. */
  readonly look: string;
  private parts: Entity | null = null;
  private fitted = '';
  private device: AppBase['graphicsDevice'];
  private prop = 0;
  private rich = false;
  private readonly detailSize: number;
  private surfaces?: FlightSurfaces;
  private buffetTime = 0;
  private burner?: Burner;
  private closedCockpit?: Mesh;
  private rotorTurns = 0;
  private readonly gait = new TeamGait();
  private flash = 0;
  private beam?: Entity;
  private damage?: BodyDamage;
  /** The detailed body, while it's near enough to be drawn in one: dented the same as the plain one. */
  private closeBody?: { mesh: Mesh; damage: BodyDamage };
  private smoke: Smoke;
  private flames: Smoke;

  constructor(
    app: AppBase,
    readonly entry: VehicleEntry,
  ) {
    const spec = entry.spec;
    this.device = app.graphicsDevice;
    this.detailSize = spec.kind === 'plane' && hasPlaneBody(spec)
      ? spec.wingspan * 0.5 :
      spec.kind === 'boat' ? spec.length * 0.5 :
      spec.kind === 'car' && !spec.formula && (hasCloseBody(spec) || Object.hasOwn(shapeStyles, spec.style)) ? (hasCloseBody(spec) ? spec.length * 0.5 : spec.wheelRadius * 5) : 0;
    this.paint = entry.paint;
    this.look = lookCode(entry.look);
    const key = (entry.paint === undefined ? entry.model : `${entry.model}-${entry.paint.toString(16)}`) + (this.look && '-' + this.look);
    const model = vehicleModelFor(key, () => (spec.kind === 'car' ? dressed(carModel(spec, entry.paint), spec, entry.look) : spec.kind === 'boat' ? boatModel(spec) : planeModel(spec)));
    // Cars get their own body mesh so their dents are theirs alone.
    const car = spec.kind === 'car';
    this.rig = new VehicleRig(app, key, model, car);
    this.rig.finish(entry.look?.finish);
    if (car && this.rig.body) this.damage = new BodyDamage(this.rig.body, model);
    this.app = app;
    this.wheelSize = model.wheels.length ? { radius: model.wheels.map((w) => w.radius), width: model.wheel.bounds().max[0] - model.wheel.bounds().min[0] } : null;
    this.smoke = new Smoke(app);
    this.flames = new Smoke(app);
  }

  private readonly app: AppBase;
  /** Each wheel's radius and the tread's width, for winter tires; and what's fitted now. */
  private readonly wheelSize: { radius: number[]; width: number } | null;
  private dressed: { kind: string; entities: Entity[] } = { kind: 'standard', entities: [] };

  /** Draws snow tires' blocks or chains on the wheels when fitted (specs/48-seasons.md#snow-tires-and-chains). */
  private updateTires() {
    const tires = (this.entry.physics as { tires?: string }).tires ?? 'standard';
    if (tires === this.dressed.kind || !this.wheelSize) return;
    for (const e of this.dressed.entities) e.destroy();
    this.dressed = { kind: tires, entities: [] };
    if (tires !== 'snow' && tires !== 'chains') return;
    const { radius, width } = this.wheelSize;
    this.rig.wheels.forEach((holder, i) => {
      const r = radius[i] ?? radius[0];
      const e = meshEntity(this.device, 'Tire dress', cached(this.app, `tires:${tires}:${r.toFixed(3)}:${width.toFixed(3)}`, () => tireDressModel(tires, r, width)), { castShadows: false, material: vehicleMaterial() });
      // On the tire, so it turns and steers with it.
      (holder.children[0] as Entity | undefined)?.addChild(e);
      this.dressed.entities.push(e);
    });
  }

  /** Bolts on (or takes off) garage parts when the loadout changes. */
  private updateParts() {
    this.updateTires();
    const lo = this.entry.loadout;
    const spec = this.entry.spec;
    const fitted = lo && spec.kind === 'car' ? `${lo.weapon}|${lo.ram}|${lo.armor}|${lo.badge ?? ''}|${lo.badge === 'checker' && this.closeBody ? 'close' : ''}` : '';
    if (fitted === this.fitted) return;
    this.fitted = fitted;
    this.parts?.destroy();
    this.parts = null;
    if (!lo || spec.kind !== 'car') return;
    // A sign sits on the body that's showing.
    const shown = lo.badge ? ((this.closeBody && closeCarFor(this.rig.root.name, this.entry, this.rig.model)) || this.rig.model).body : undefined;
    const mesh = carParts(spec, lo, shown);
    if (!mesh.triangleCount) return;
    this.parts = meshEntity(this.device, 'Garage parts', toMesh(this.device, mesh), { material: vehicleMaterial() });
    this.rig.root.addChild(this.parts);
  }

  /** Shows a car's detailed body up close, or its plain one. */
  private showBody(close: boolean) {
    const plain = this.rig.body;
    if (!plain) return;
    const model = close ? closeCarFor(this.rig.root.name, this.entry, this.rig.model) : null;
    if (model && !this.closeBody) {
      const mesh = toMesh(this.device, model.body);
      this.closeBody = { mesh, damage: new BodyDamage(mesh, model) };
      this.updateDents();
    }
    const body = this.rig.root.findByName('Body') as Entity;
    body.render!.meshInstances[0].mesh = model ? this.closeBody!.mesh : plain;
    // Its dents are pressed in again if it's seen close up again.
    if (!model) {
      this.closeBody?.mesh.destroy();
      this.closeBody = undefined;
    }
  }

  /** Presses in any new dents, or smooths them all out after a repair. */
  private updateDents() {
    const dents = this.entry.dents;
    for (const d of [this.damage, this.closeBody?.damage]) {
      if (!d || dents.length === d.count) continue;
      if (dents.length < d.count) d.reset();
      d.add(dents.slice(d.count));
    }
  }

  /** Panes of glass broken, for checking in the browser. */
  get panesBroken() {
    return this.damage?.panesBroken ?? 0;
  }

  /** Its inside as seen from the seat, built the first time you look out from it; null if it has none. */
  private inside: Entity | null | undefined;
  private control?: { joint: Entity; mount: NonNullable<Cockpit['control']>; axis: Vec3 };

  /**
   * You're looking out from its seat, in first person (specs/58-seat-view.md): its glass isn't
   * drawn, and its interior is.
   */
  private seated = false;
  seatView(on: boolean) {
    this.seated = on;
    this.rig.seatView(on);
    if (on && this.inside === undefined) this.inside = this.buildInside();
    if (this.inside) this.inside.enabled = on && !this.entry.burnt;
  }

  private buildInside() {
    const c = seatInterior(this.entry.spec, this.rig.model);
    if (!c) return null;
    const e = new Entity('Seat interior');
    if (c.control) {
      const mount = c.control;
      const [x, y, z] = mount.pivot;
      const joint = new Entity('Driver control');
      joint.setLocalPosition(x, y, z);
      const data = { mesh: c.body, joints: [] as number[], weights: [] as number[] };
      for (let i = 0; i < c.body.vertexCount; i++) {
        data.joints.push(i >= mount.first && i < mount.end ? 1 : 0, 0, 0, 0);
        data.weights.push(1, 0, 0, 0);
      }
      const mesh = toSkinnedMesh(this.device, data, [{ x: 0, y: 0, z: 0 }, { x, y, z }], ['Interior', joint.name]);
      const body = meshEntity(this.device, 'Interior', mesh, { castShadows: false, material: vehicleMaterial() });
      body.addChild(joint);
      const instance = body.render!.meshInstances[0];
      instance.skinInstance = new SkinInstance(mesh.skin!);
      instance.skinInstance.bones = [body, joint];
      this.control = { joint, mount, axis: new Vec3(0, Math.sin(mount.tilt), Math.cos(mount.tilt)) };
      e.addChild(body);
    } else if (c.body.vertexCount) e.addChild(meshEntity(this.device, 'Interior', toMesh(this.device, c.body), { castShadows: false, material: vehicleMaterial() }));
    // Gauge faces, screens and a HUD glow on their own, day and night.
    if (c.lit.vertexCount) e.addChild(meshEntity(this.device, 'Interior glow', toMesh(this.device, c.lit), { castShadows: false, receiveShadows: false, material: glowMaterial() }));
    this.rig.root.addChild(e);
    return e;
  }

  /** Someone at the wheel (set by `lights`), for the brake lamps. */
  private driving = false;
  private readonly brakeLight = new BrakeLight();
  private reverseLight = new ReverseLight();

  /** Glowing lamps at night, plus a real headlight beam while you drive. */
  lights(driving: boolean) {
    this.driving = driving;
    const beam = night.on && driving && this.entry.spec.kind === 'car' && !this.entry.burnt;
    // Without the real beam, a moving car (someone else driving it) throws a drawn pool.
    this.rig.nightLights(!beam && Math.abs(this.entry.physics.speed) > 1);
    if (beam && !this.beam) {
      const spec = this.entry.spec;
      this.beam = new Entity('Headlights');
      this.beam.addComponent('light', {
        type: 'spot',
        color: new Color(1, 0.95, 0.82),
        intensity: headlightBeam.intensity,
        range: headlightBeam.range,
        // Real light thins out with the square of the distance: bright close in, a long dim reach.
        falloffMode: LIGHTFALLOFF_INVERSESQUARED,
        innerConeAngle: 16,
        outerConeAngle: 34,
        castShadows: false,
        shadowType: SHADOW_PCF3_32F,
        shadowBias: 0.2,
        normalOffsetBias: 0.06,
      });
      // Spot lights shine down their -y axis; tip it forward and a little down.
      // Just ahead of the bumper, so the car's own body doesn't shadow its beam.
      this.beam.setLocalPosition(0, spec.kind === 'car' ? spec.height * 0.45 : 1, frontOf(this.rig.model.body) - 0.3);
      this.beam.setLocalEulerAngles(84, 0, 0);
      this.rig.root.addChild(this.beam);
    }
    if (this.beam) {
      this.beam.enabled = beam;
      // People, trees, posts and parked cars throw shadows in it on Medium and High.
      const light = this.beam.light!;
      const size = headlightShadows.size;
      if (light.castShadows !== size > 0) light.castShadows = size > 0;
      if (size > 0 && light.shadowResolution !== size) light.shadowResolution = size;
    }
  }

  /** Bikes lean into turns about their tire contact line. */
  lean = 0;
  /** Seconds of a sailboat's sails flapping, for their flutter. */
  private sailTime = 0;
  /** How far each drawn wheel has turned (see `drawnSpinStep`). */
  private spins: number[] = [];

  /** `camera` sizes the aircraft lights' night halos. */
  /**
   * What the body, wheels and gear were last drawn from. A vehicle at rest (asleep, its wheels
   * not turning) drawn from the same isn't set again: setting even the same transform makes the
   * engine work out the whole model's transforms and bounds again, every frame, for every
   * parked vehicle on the map (specs/35-graphics.md#frame-rate).
   */
  private readonly posed: number[] = [];
  /** The flaps, sails, turret, rotors and ramp as last drawn (NaN: not yet). */
  private readonly drawn = { flaps: NaN, boom: NaN, flutter: false, yaw: NaN, pitch: NaN, rotor: NaN, ramp: NaN };

  /** Whether the vehicle is at rest exactly as it was last drawn; if not, remembers it as it is now. */
  private stillAsDrawn(flat: number) {
    const p = this.entry.physics,
      b = p.body;
    const now = [b.position.x, b.position.y, b.position.z, b.orientation.x, b.orientation.y, b.orientation.z, b.orientation.w, flat, p instanceof Plane ? p.gear : 1];
    let turning = false;
    for (const w of p.wheels) {
      now.push(w.rise, w.steer);
      if (drawnSpinStep(w.rate, 1) !== 0) turning = true;
    }
    const same = b.sleeping && !turning && now.length === this.posed.length && now.every((v, i) => v === this.posed[i]);
    if (!same) this.posed.splice(0, this.posed.length, ...now);
    return same;
  }

  update(dt: number, camera?: Vec3, scale = 0) {
    const p = this.entry.physics;
    const b = p.body;
    if (this.detailSize && (scale || this.rich)) {
      const at = b.position;
      // From the seat it's the plain body, which the cabin's own trim is fitted to.
      const close = !!camera && !(this.seated && this.entry.spec.kind === 'car') && closeEnough(scale, Math.hypot(at.x - camera.x, at.y - camera.y, at.z - camera.z), this.detailSize, this.rich);
      if (this.rich !== close) {
        this.surfaces?.release();
        this.surfaces = undefined;
        this.rig.exterior(this.app, this.entry, close);
        // A jet that has let its canopy go opens the new body, below.
        this.closedCockpit = undefined;
        this.rich = close;
        this.showBody(close);
      }
    }
    if (this.inside?.enabled && this.control) {
      const { joint, mount, axis } = this.control;
      if (p instanceof Car) joint.setLocalRotation(turned.setFromAxisAngle(axis, -125 * p.steerInput));
      else {
        const input = p instanceof Plane ? p.controls : p instanceof Helicopter ? p.command.cyclic : undefined;
        const roll = input?.roll ?? (p instanceof Helicopter ? p.command.side : 0);
        const pitch = input?.pitch ?? (p instanceof Helicopter ? p.command.pitch : 0);
        if (mount.kind === 'yoke') {
          const [x, y, z] = mount.pivot;
          joint.setLocalPosition(x, y, z + 0.055 * pitch);
          joint.setLocalEulerAngles(0, 0, -54 * roll);
        } else joint.setLocalEulerAngles(10 * pitch, 0, -12 * roll);
      }
    }
    // Driven over by a tank: flattened.
    const flat = this.entry.crushed ? crushRules.flat : 1;
    const bike = this.entry.spec.kind === 'car' && this.entry.spec.bike;
    const still = !bike && this.stillAsDrawn(flat);
    const base = b.position.add(b.up.scale(-p.cgHeight));
    if (!still) {
      this.rig.root.setPosition(base.x, base.y, base.z);
      this.rig.root.setLocalScale(1, flat, 1);
    }
    const q = bodyTurn.set(b.orientation.x, b.orientation.y, b.orientation.z, b.orientation.w);
    if (still) {
      // Drawn as it is already.
    } else if (bike) {
      if (p instanceof Car) this.rig.drive?.turn(dt, pedalRate(p.spec, p.speed, p.controls.throttle));
      // Lean by how fast the path turns (the sideways acceleration), not where the nose points,
      // so the bike doesn't rock as its nose lines back up with the road after a turn.
      const target = leanAngle(p.speed, p instanceof Car ? p.pathRate : b.angular.y);
      this.lean += (target - this.lean) * (1 - Math.exp(-dt * 6));
      const tr = p instanceof Car && p.tricks ? p.tricks.pose() : undefined;
      const deg = 180 / Math.PI;
      this.rig.root.setRotation(turned.mul2(q, leanTurn.setFromEulerAngles((tr?.[1] ?? 0) * deg, (tr?.[2] ?? 0) * deg, (this.lean + (tr?.[0] ?? 0)) * deg)));
      // Two drawn wheels from the physics' front and rear pairs, in the leaned frame.
      [0, 2].forEach((first, i) => {
        const holder = this.rig.wheels[i];
        const a = p.wheels[first],
          c = p.wheels[first + 1];
        const mount = this.rig.model.wheels[i].position;
        holder.setLocalPosition(mount[0], p.cgHeight + (a.rest.y + a.rise + c.rest.y + c.rise) / 2, mount[2]);
        const spin = (this.spins[i] = ((this.spins[i] ?? 0) + drawnSpinStep(a.rate, dt)) % (2 * Math.PI));
        const steer = wheelSteer.setFromEulerAngles(0, (-a.steer * 180) / Math.PI, 0);
        const roll = wheelRoll.setFromEulerAngles((-spin * 180) / Math.PI, 0, 0);
        holder.setLocalRotation(turned.mul2(steer, roll));
      });
    } else {
      this.rig.root.setRotation(q);
      if (p instanceof Car && p.trailer && this.rig.trailer) {
        const { x, y, z, w } = p.trailer.relative;
        this.rig.trailer.root.setLocalRotation(x, y, z, w);
        const spin = (this.spins[10] = ((this.spins[10] ?? 0) + drawnSpinStep(p.speed / p.spec.wheelRadius, dt)) % (2 * Math.PI));
        const trailer = this.rig.trailer, rise = p.trailer.rise;
        trailer.wheels.forEach((tire, i) => {
          const [x, y, z] = trailer.model.wheels[i].position;
          tire.setLocalPosition(x, y + rise[(i < 4 ? 0 : 2) + (x < 0 ? 0 : 1)], z);
          tire.setLocalEulerAngles(-spin * 180 / Math.PI, 0, 0);
        });
      }
      this.rig.wheels.forEach((holder, i) => {
        const mount = this.rig.model.wheels[i];
        const w = p.wheels[this.rig.trailer && i >= 2 ? (mount.position[0] < 0 ? 2 : 3) : i];
        if (!w) return;
        // On its strut under the body as drawn now, so suspension travel shows and the wheel
        // never trails the body. It stops rising where its tread would poke through the fender.
        const rise = Math.min(w.rise, this.rig.model.wheels[i]?.bump ?? Infinity);
        if (this.rig.trailer) holder.setLocalPosition(mount.position[0], p.cgHeight + w.rest.y + rise, mount.position[2]);
        else holder.setLocalPosition(w.rest.x, p.cgHeight + w.rest.y + rise, w.rest.z);
        // Steer about the body's up, then roll about the axle.
        const spin = (this.spins[i] = ((this.spins[i] ?? 0) + drawnSpinStep(w.rate, dt)) % (2 * Math.PI));
        const steer = wheelSteer.setFromEulerAngles(0, (-w.steer * 180) / Math.PI, 0);
        const roll = wheelRoll.setFromEulerAngles((-spin * 180) / Math.PI, 0, 0);
        holder.setLocalRotation(turned.mul2(steer, roll));
      });
    }
    if (p instanceof Plane) {
      const spec = this.entry.spec;
      if (p.burner && p.spec.exhausts) this.burner ??= new Burner(this.app, this.root, p.spec.exhausts[0]);
      this.burner?.update(p.burner, this.buffetTime);
      if (p.canopyGone !== !!this.closedCockpit) {
        this.surfaces?.release();
        this.surfaces = undefined;
        const body = (this.root.findByName('Body') as Entity).render!.meshInstances[0];
        if (p.canopyGone) {
          this.closedCockpit = body.mesh!;
          body.mesh = cached(this.app, p.spec.style + ':open', () => planeModel(p.spec, undefined, false, new MeshData()).body);
        } else {
          body.mesh = this.closedCockpit!;
          this.closedCockpit = undefined;
        }
      }
      if (spec.kind === 'plane' && (spec.flaps || spec.style === 'gyro') && !p.crashed && !p.canopyGone && (p.driven || this.entry.autopilot)) {
        this.surfaces ??= new FlightSurfaces(this.root.findByName('Body') as Entity, spec, this.rich);
        this.buffetTime += dt;
        this.surfaces.pose(p.controls, 2 * p.buffet * tremor(this.buffetTime));
      } else if (this.surfaces) {
        this.surfaces.release();
        this.surfaces = undefined;
      }
      // The gear folds the wheels just set, so it's set again with them.
      if (!still) foldGear(this.rig, p.gear);
      if (p.flaps !== this.drawn.flaps) setFlaps(this.rig, (this.drawn.flaps = p.flaps));
    }
    if (p instanceof Boat) {
      this.sailTime += dt;
      const flap = p.luffing && p.apparent.length() > 1 ? p.apparent.length() : 0;
      // Restore the resting angles once when the wind drops, even at the same boom setting.
      if (flap || this.drawn.flutter || p.boom !== this.drawn.boom) {
        swingSails(this.rig, (this.drawn.boom = p.boom), flap, this.sailTime);
        this.drawn.flutter = flap > 0;
      }
    }
    const turret = this.entry.turret;
    if (turret && (turret.yaw !== this.drawn.yaw || turret.pitch !== this.drawn.pitch)) aimTurret(this.rig, (this.drawn.yaw = turret.yaw), (this.drawn.pitch = turret.pitch));
    // Santa's team gallops out ahead, in the air or along the ground.
    if (this.rig.team) this.gait.update(dt, this.rig, b.velocity.length(), p instanceof Plane && p.airborne);
    // A helicopter's rotors, or a gyrocopter's free rotor, as fast as they turn.
    if ((p instanceof Helicopter || p instanceof Gyro) && (p.rotor || this.drawn.rotor !== this.rotorTurns)) {
      this.rotorTurns += dt * p.rotor * drawnRotorRate;
      spinRotors(this.rig, (this.drawn.rotor = this.rotorTurns));
    }
    let propSpeed = 0;
    if (this.rig.propeller && p instanceof Plane) {
      propSpeed = propRate(p.engine, p.driven || p.airborne);
      this.prop += drawnPropStep(propSpeed, dt);
      this.rig.propeller.setLocalEulerAngles(0, 0, (this.prop * 180) / Math.PI);
      // Each further propeller a little out of step, so they don't strobe together.
      this.rig.extraProps.forEach((e, i) => e.setLocalEulerAngles(0, 0, ((this.prop + (i + 1) * 0.7) * 180) / Math.PI));
    }
    if (p instanceof Plane && (this.rig.propeller || this.rig.rotor)) {
      const spool = p instanceof Helicopter || p instanceof Gyro ? p.rotor : 0;
      this.rig.bladeBlur(propSpeed / 78, spool, p instanceof Helicopter ? p.command.collective : 0.5);
    }
    // A cruiser's light bar flashes red and blue while its siren's on.
    this.flash += dt;
    flashBeacons(this.rig, Boolean(this.entry.siren), this.flash);
    // An aircraft's lights are on while someone's at the controls or its engine runs.
    if (this.rig.nav && p instanceof Plane)
      this.rig.nav.update(this.flash, !p.crashed && (p.driven || p.engine > 0.02 || Boolean(this.entry.autopilot)), p.airborne, camera);
    const ramp = this.rig.model.ramp;
    if (this.rig.ramp && ramp && (this.entry.ramp ?? 0) !== this.drawn.ramp) {
      const open = (this.drawn.ramp = this.entry.ramp ?? 0);
      this.rig.ramp.setLocalEulerAngles(((ramp.closed + (ramp.open - ramp.closed) * open) * 180) / Math.PI, 0, 0);
    }
    // Brake lamps while the driver brakes (or backs off the gas into reverse), or stands.
    if (p instanceof Car && this.driving) {
      this.rig.brakeLights(this.brakeLight.update(dt, p.speed, braking(p.controls, p.speed)));
      this.rig.reverseLights(this.reverseLight.update(dt, p.speed, p.controls.throttle));
    } else {
      this.rig.brakeLights(false);
      this.rig.reverseLights(false);
      this.reverseLight = new ReverseLight();
    }
    this.updateDents();
    this.updateParts();
    // Steam, then smoke, from the engine; flames once it's on fire, and soot from a burnt shell.
    // Bicycles have no engine or radiator, so they don't emit steam or engine smoke when damaged.
    const e = this.entry;
    const isBicycle = e.spec.kind === 'car' && e.spec.bike === 'bicycle';
    const s = stage(e.condition);
    const [ex, ey, ez] = engineAt(e.spec);
    const at = base.add(b.orientation.rotate(new V3(ex, ey, ez)));
    this.smoke.update(dt, isBicycle ? null : e.burnt ? 'soot' : s === 'fine' ? null : s === 'steam' ? 'steam' : 'smoke', at, b.velocity);
    this.flames.update(dt, !isBicycle && e.burning !== undefined ? 'fire' : null, at, b.velocity);
    this.rig.char(Boolean(e.burnt));
  }

  /** For bikes: where the rider sits, in the world, and the bike's leaned rotation. */
  get saddle() {
    return saddleIn(this.rig);
  }

  /**
   * Under a hang glider: where your hips go standing on the ground and lying in the harness in
   * the air, in the world, and the glider's rotation.
   */
  get harness() {
    return harnessIn(this.rig);
  }

  /** An aircraft's lights that are lit right now (for tests), or null without any. */
  get navLit() {
    return this.rig.nav?.lit ?? null;
  }

  /** What's puffing out of the engine right now: 'steam', 'smoke' or nothing. */
  get exhaust() {
    return this.smoke.active;
  }

  get entity() {
    return this.rig.root;
  }

  /** The vehicle's built model. */
  get built() {
    return this.rig.model;
  }

  destroy() {
    this.surfaces?.release();
    const key = this.rig.root.name;
    this.rig.root.destroy();
    // Up close, the plain body isn't on the rig, so it goes separately.
    if (this.closeBody) this.rig.body!.destroy();
    // A look is one car's own: plates and stripes don't pile up as they're tried on.
    if (this.look) dropModel(key);
    this.smoke.destroy();
    this.flames.destroy();
  }
}

interface Puff {
  /** Its own entity, or null drawn with the rest of a `PuffCloud`. */
  entity: Entity | null;
  kind: PuffKind;
  age: number;
  life: number;
  velocity: V3;
  position: V3;
  size: number;
}

type PuffKind = 'steam' | 'smoke' | 'fire' | 'soot' | 'orange' | 'blue' | 'gray' | 'white';
/** Puffs a second, life (s), size and rise (m/s) of each kind. */
const puffKinds: Record<PuffKind, { rate: number; life: number; size: number; rise: number }> = {
  steam: { rate: 6, life: 1.5, size: 0.3, rise: 1.1 },
  smoke: { rate: 14, life: 1.5, size: 0.42, rise: 1.1 },
  // Flames lick up fast and die quickly; a burnt shell smoulders thinly and long.
  fire: { rate: 24, life: 0.55, size: 0.4, rise: 2.2 },
  soot: { rate: 3, life: 2.6, size: 0.5, rise: 0.9 },
  // Marker smoke: a thick column that hangs about (specs/63-fire-season.md#danger-close).
  orange: { rate: 7, life: 4, size: 0.5, rise: 1 },
  blue: { rate: 7, life: 4, size: 0.5, rise: 1 },
  // A thin column miles off, seen from a lookout (specs/63-fire-season.md#first-smoke).
  gray: { rate: 5, life: 6, size: 0.5, rise: 1 },
  white: { rate: 5, life: 6, size: 0.5, rise: 1 },
};

/** Each kind's puff, one mesh shared by every puff of it. */
function puffMesh(app: AppBase, kind: PuffKind) {
  const colors: Record<PuffKind, number> = { steam: 0xe4e8ea, smoke: 0x37383b, fire: 0xff8a2a, soot: 0x37383b, orange: 0xff7a1a, blue: 0x2f6fe0, gray: 0x55565a, white: 0xf4f6f8 };
  return cached(app, `puff:${kind === 'soot' ? 'smoke' : kind}`, () => puffBlob(colors[kind], 8));
}

/**
 * Many `Smoke`s' puffs in one draw for each kind: a burning hillside's 30 patches have about a
 * thousand puffs, which drawn one by one cost over a quarter of the frame rate. Clear it, update the
 * smokes, then flush.
 */
export class PuffCloud {
  private readonly kinds = new Map<PuffKind, { draw: Instances; entity: Entity; box: BoundingBox }>();
  readonly root = new Entity('Puffs');
  private readonly m = new Mat4();
  private readonly at = new Vec3();
  private readonly size = new Vec3();
  private readonly one = new BoundingBox();

  /** `material`: what they're drawn with, if not the usual (smoke miles off). */
  constructor(
    private readonly app: AppBase,
    private readonly material?: StandardMaterial,
  ) {
    app.root.addChild(this.root);
  }

  clear() {
    for (const k of this.kinds.values()) k.draw.clear();
  }

  push(kind: PuffKind, p: V3, scale: number) {
    let k = this.kinds.get(kind);
    if (!k) {
      const draw = new Instances(this.app, puffMesh(this.app, kind), this.material ?? softPuffMaterial(kind === 'fire'));
      const entity = new Entity(`Puffs ${kind}`);
      entity.addComponent('render', { meshInstances: [draw.instance], castShadows: false, receiveShadows: false });
      this.root.addChild(entity);
      this.kinds.set(kind, (k = { draw, entity, box: new BoundingBox() }));
    }
    const one = this.one;
    one.center.set(p.x, p.y, p.z);
    one.halfExtents.set(scale, scale, scale);
    if (k.draw.count) k.box.add(one);
    else k.box.copy(one);
    k.draw.push(this.m.setTRS(this.at.set(p.x, p.y, p.z), Quat.IDENTITY, this.size.set(scale, scale, scale)));
  }

  flush() {
    for (const k of this.kinds.values()) {
      // Culled whole, by the box round them all: by default it'd be one puff's, at the map's middle.
      if (k.draw.count) k.entity.render!.customAabb = k.box;
      k.draw.flush();
    }
  }

  /** Puffs drawn, and in how many draws, for checking in the browser. */
  get drawn() {
    const on = [...this.kinds.values()].filter((k) => k.draw.count > 0);
    return { puffs: on.reduce((n, k) => n + k.draw.count, 0), draws: on.length };
  }
}

/** Low-poly puffs that rise, drift, grow and fade (by shrinking away) over 1.5 s. */
export class Smoke {
  private puffs: Puff[] = [];
  private pending = 0;
  active: PuffKind | null = null;
  private seed = 1;

  /**
   * `look.scale` makes every puff that much bigger and quicker to rise, and `look.spread` sets how
   * far across they start, m: a wildfire's patch is a stretch of burning hillside (specs/42-jobs.md#wildfires).
   * With `cloud`, its puffs are drawn with everything else in it.
   */
  constructor(
    private readonly app: AppBase,
    private readonly look: { scale?: number; spread?: number; cloud?: PuffCloud } = {},
  ) {}

  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  /** `slant`: how far the wind carries a puff for each meter it rises, along x and z. */
  update(dt: number, kind: PuffKind | null, at: V3, carVelocity: V3, slant = { x: 0, z: 0 }) {
    this.active = kind;
    if (kind) {
      const k = puffKinds[kind];
      const fire = kind === 'fire';
      this.pending += dt * k.rate;
      while (this.pending >= 1) {
        this.pending -= 1;
        const entity = this.look.cloud
          ? null
          : meshEntity(this.app.graphicsDevice, 'Puff', puffMesh(this.app, kind), {
              castShadows: false,
              receiveShadows: false,
              material: softPuffMaterial(fire),
            });
        if (entity) this.app.root.addChild(entity);
        const r = () => this.random() - 0.5;
        // Flames spread over the whole engine bay, or a patch of hillside.
        const scale = this.look.scale ?? 1;
        const spread = this.look.spread ?? (fire ? 0.9 : 0.3);
        this.puffs.push({
          entity,
          kind,
          age: 0,
          life: k.life,
          position: at.add(new V3(r() * spread, 0, r() * spread)),
          velocity: carVelocity.scale(0.6).add(new V3(r() * 0.6, (k.rise + this.random() * 0.6) * scale, r() * 0.6)),
          size: k.size * scale,
        });
      }
    } else this.pending = 0;
    for (const p of this.puffs) {
      p.age += dt;
      // Horizontal drift dies away; warm air keeps rising.
      const keep = Math.max(0, 1 - 1.8 * dt);
      const lift = 1.4 * (this.look.scale ?? 1);
      const rise = p.velocity.y + (lift - p.velocity.y) * Math.min(1, 2 * dt);
      const carried = rise * (1 - keep);
      p.velocity = new V3(p.velocity.x * keep + slant.x * carried, rise, p.velocity.z * keep + slant.z * carried);
      p.position = p.position.addScaled(p.velocity, dt);
      const t = p.age / p.life;
      // Grow, then shrink away at the end.
      const scale = p.size * (0.5 + 1.6 * t) * Math.min(1, (1 - t) * 3);
      if (p.entity) {
        p.entity.setPosition(p.position.x, p.position.y, p.position.z);
        p.entity.setLocalScale(scale, scale, scale);
      } else if (p.age < p.life) this.look.cloud?.push(p.kind, p.position, scale);
    }
    for (const p of this.puffs) if (p.age >= p.life) p.entity?.destroy();
    this.puffs = this.puffs.filter((p) => p.age < p.life);
  }

  destroy() {
    for (const p of this.puffs) p.entity?.destroy();
    this.puffs = [];
  }
}

/** Counts people made, so each one's animation runs out of step with the rest. */
let peopleMade = 0;

// A different close skin for every passer-by would grow the cache on every trip.
// Only evict entries for which the cache itself holds the sole remaining reference.
const closeSkins = new Map<string, Mesh>();
function closeSkin(app: AppBase, key: string, look: PersonLook) {
  const mesh = skinnedPerson(app, key, look, closeSkins);
  if (closeSkins.size > 12) for (const [id, old] of closeSkins) {
    if (old === mesh || old.refCount !== 1) continue;
    closeSkins.delete(id);
    old.decRefCount();
    old.destroy();
    break;
  }
  return mesh;
}

/** A jointed person whose pose comes from an Animator. */
export class PersonActor {
  private readonly skinInstance: MeshInstance;
  private readonly baseSkin: Mesh;
  private readonly key: string;
  get rich() { return this.skinInstance.mesh !== this.baseSkin; }

  detail(look: PersonLook | undefined) {
    if (!!look === this.rich) return;
    this.skinInstance.mesh = look ? closeSkin(this.app, this.key, look) : this.baseSkin;
  }

  readonly root: Entity;
  /** Carries the hip bob so the whole body moves together. */
  private readonly body: Entity;
  /** The joints, which the body's skin follows; things hang on them. */
  private parts = new Map<PersonPart, Entity>();
  /** The half-turn bones at the shoulders, elbows, hips and knees (see `halfJoints`). */
  private readonly halves: Entity[] = [];
  private readonly shoes: Entity[] = [];
  private riding = false;
  readonly animator: Animator;
  private readonly eyes?: Entity;
  private readonly brows?: { left: Entity; right: Entity; lift: number };
  private grip?: { position: Vec3; rotation: Quat; pose: Pose; elapsed: number };
  readonly hipHeight: number;
  readonly rig: BodyRig;
  private readonly app: AppBase;
  /** Something small in the right hand (`carry`), placed there by the pose. */
  private carried: { kind: Carried; entity: Entity } | null = null;

  /** `seed` sets where their steps and glances start: from their key, so every device starts them alike (by default, the order people were made here). */
  constructor(
    app: AppBase,
    key: string,
    model: PersonModel,
    seed = peopleMade++ % 97,
  ) {
    this.app = app;
    this.root = new Entity('Person');
    this.body = new Entity('Body');
    this.root.addChild(this.body);
    this.hipHeight = model.parts.torso.pivot[1];
    this.rig = bodyRig(model);
    this.animator = new Animator(this.rig, seed);
    const names = Object.keys(model.parts) as PersonPart[];
    for (const name of names) {
      const entity = new Entity(name);
      entity.setLocalPosition(...model.parts[name].pivot);
      this.parts.set(name, entity);
    }
    const parentOf = (name: PersonPart) => {
      const parent = model.parts[name].parent;
      return parent ? this.parts.get(parent)! : this.body;
    };
    for (const name of names) parentOf(name).addChild(this.parts.get(name)!);
    for (const name of halfJoints) {
      const half = new Entity(`${name} half`);
      half.setLocalPosition(...model.parts[name].pivot);
      parentOf(name).addChild(half);
      this.halves.push(half);
    }
    // One skinned mesh for the whole body (specs/07-low-poly-look.md#people).
    this.key = key;
    // Player outfits change freely. Keep their base skin alive while a
    // close skin is on screen, then release it with the actor.
    const personal = key.startsWith('hero-');
    this.baseSkin = skinnedPerson(app, key, model, personal ? null : meshes);
    if (personal) this.root.once('destroy', () => {
      this.baseSkin.decRefCount();
      if (!this.baseSkin.refCount) this.baseSkin.destroy();
    });
    const instance = this.skinInstance = new MeshInstance(this.baseSkin, lowPolyMaterial());
    instance.skinInstance = new SkinInstance(this.baseSkin.skin!);
    instance.skinInstance.bones = [...personJoints.map((j) => this.parts.get(j)!), ...this.halves];
    for (const j of shoeJoints) {
      const shoe = new Entity(j === 'leftShin' ? 'Left shoe' : 'Right shoe');
      this.part(j).addChild(shoe);
      this.shoes.push(shoe);
      instance.skinInstance.bones.push(shoe);
      shoe.setLocalPosition(0, ankleHeight(model.height) - this.hipHeight - this.rig.bones[j].pivot.y, 0);
    }
    if (model.eyes) {
      this.eyes = new Entity('Eyes');
      this.eyes.setLocalPosition(0, model.eyes.y, 0);
      this.parts.get('head')!.addChild(this.eyes);
      const left = new Entity('Left brow'), right = new Entity('Right brow');
      this.parts.get('head')!.addChild(left);
      this.parts.get('head')!.addChild(right);
      this.brows = { left, right, lift: model.eyes.lift };
      instance.skinInstance.bones.push(this.eyes, left, right);
    }
    const skin = new Entity('Skin');
    skin.addComponent('render', { meshInstances: [instance], castShadows: true, receiveShadows: true });
    this.root.addChild(skin);
    app.root.addChild(this.root);
  }

  /** The entity for a body part, to hang things on. */
  part(name: PersonPart) {
    return this.parts.get(name)!;
  }

  /** Puts a cup or a songbook in the right hand where the pose places it (`Pose.prop`), or empties the hand. */
  carry(kind: Carried | null, prop?: Pose['prop']) {
    if (this.carried?.kind !== (kind ?? undefined)) {
      this.carried?.entity.destroy();
      this.carried = null;
      if (kind) {
        const entity = meshEntity(this.app.graphicsDevice, kind, cached(this.app, 'carried:' + kind, () => (kind === 'cup' ? cupModel() : songbookModel())), { castShadows: false });
        this.part('rightForearm').addChild(entity);
        this.carried = { kind, entity };
      }
    }
    if (!this.carried) return;
    this.carried.entity.enabled = Boolean(prop);
    if (!prop) return;
    this.carried.entity.setLocalPosition(prop.position.x, prop.position.y, prop.position.z);
    this.carried.entity.setLocalRotation(new Quat(prop.rotation.x, prop.rotation.y, prop.rotation.z, prop.rotation.w));
  }

  /** Where the right palm is drawn, in the world. */
  palm(): V3 {
    const at = new Vec3();
    this.parts.get('rightForearm')!.getWorldTransform().transformPoint(new Vec3(0, -this.rig.lower, 0), at);
    return new V3(at.x, at.y, at.z);
  }

  apply(pose: Pose) {
    if (this.eyes) {
      const aperture = 1 - 0.96 * this.animator.blink;
      if (this.eyes.getLocalScale().y !== aperture) this.eyes.setLocalScale(1, aperture, 1);
    }
    if (this.brows) {
      const { left, right, lift } = this.brows;
      const a = lift * this.animator.browLeft, b = lift * this.animator.browRight;
      if (a !== left.getLocalPosition().y) left.setLocalPosition(0, a, 0);
      if (b !== right.getLocalPosition().y) right.setLocalPosition(0, b, 0);
    }
    this.body.setLocalPosition(0, pose.bob, -(pose.seatForward ?? 0));
    if (pose.legs || this.riding) {
      this.riding = !!pose.legs;
      for (const j of ['leftThigh', 'rightThigh', 'leftShin', 'rightShin'] as const) {
        const p = jointPivot(this.rig.bones, j, pose);
        this.part(j).setLocalPosition(p.x, p.y, p.z);
        this.halves[halfJoints.indexOf(j)].setLocalPosition(p.x, p.y, p.z);
      }
      shoeJoints.forEach((j, i) => {
        const shoe = this.shoes[i];
        const shin = pose.legs?.shin ?? this.hipHeight + this.rig.bones[j].pivot.y - ankleHeight(this.rig.height);
        shoe.setLocalPosition(0, -shin, 0);
        // Counter the shin rotation to keep the sole flat on the pedal or peg.
        const thigh = i ? 'rightThigh' : 'leftThigh';
        const q = pose.legs ? eulerQuat(pose.joints[thigh]).multiply(eulerQuat(pose.joints[j])).conjugate() : new BodyQuat();
        shoe.setLocalRotation(q.x, q.y, q.z, q.w);
      });
    }
    for (const joint of joints) this.parts.get(joint)?.setLocalEulerAngles(...pose.joints[joint]);
    halfJoints.forEach((joint, i) => {
      const q = halfTurn(eulerQuat(pose.joints[joint]));
      this.halves[i].setLocalRotation(q.x, q.y, q.z, q.w);
    });
  }

  /**
   * Folds a part away, with everything hung below it (gore's halves): its bones shrink to
   * nothing at its joint, and the skin over them follows.
   */
  fold(name: PersonPart) {
    this.parts.get(name)!.setLocalScale(0, 0, 0);
    const i = halfJoints.indexOf(name as (typeof halfJoints)[number]);
    if (i >= 0) this.halves[i].setLocalScale(0, 0, 0);
  }

  /** Stands the person at their feet facing `yaw`. */
  stand(x: number, y: number, z: number, yaw: number) {
    this.root.setPosition(x, y, z);
    this.root.setEulerAngles(0, (yaw * 180) / Math.PI, 0);
  }

  /** Seats the person with their hips at `seat`, turned by `rotation`. */
  sit(seat: Vec3, rotation: Quat) {
    const offset = rotation.transformVector(new Vec3(0, this.hipHeight, 0));
    this.root.setPosition(seat.x - offset.x, seat.y - offset.y, seat.z - offset.z);
    this.root.setRotation(rotation);
  }

  /** Places a rag doll's body by its pelvis and turn, for a body drawn `scale` times its size. */
  doll(doll: Ragdoll, scale = 1) {
    const q = toQuat(doll.orientation());
    const c = doll.center;
    const offset = q.transformVector(new Vec3(0, this.hipHeight * scale, 0));
    this.root.setPosition(c.x - offset.x, c.y - offset.y, c.z - offset.z);
    this.root.setRotation(q);
  }

  /** Keep the last rendered contact, independent of the network grip. */
  rememberGrip(pose: Pose) {
    const grip = this.grip ??= { position: new Vec3(), rotation: new Quat(), pose, elapsed: 0 };
    grip.pose = pose;
    grip.position.copy(this.part('torso').getPosition());
    grip.rotation.copy(this.root.getRotation());
    grip.elapsed = 0;
  }

  /** Called after the normal local or remote tumble placement. Never bridge a teleport. */
  releaseGrip(dt: number, pose?: Pose) {
    const grip = this.grip;
    if (!grip) return;
    grip.elapsed += dt;
    const pelvis = this.part('torso');
    if (!pose || grip.elapsed >= 0.18 || grip.position.distance(pelvis.getPosition()) > 10) {
      this.grip = undefined;
      return;
    }
    const t = grip.elapsed / 0.18;
    const share = t * t * (3 - 2 * t);
    const center = new Vec3().lerp(grip.position, pelvis.getPosition(), share);
    const rotation = new Quat().slerp(grip.rotation, this.root.getRotation(), share);
    const drawn = mixPose(grip.pose, pose, share);
    this.apply(drawn);
    this.root.setRotation(rotation);
    this.root.translate(center.sub(pelvis.getPosition()));
    return drawn;
  }

  /** Places a tumbling body by its center and orientation. */
  tumble(center: Vec3, orientation: Quat) {
    const offset = orientation.transformVector(new Vec3(0, this.hipHeight, 0));
    this.root.setPosition(center.x - offset.x, center.y - offset.y, center.z - offset.z);
    this.root.setRotation(orientation);
  }

  set visible(v: boolean) {
    this.root.enabled = v;
  }
}

/** What a townsperson can hold round a festive tree. */
type Carried = 'cup' | 'songbook';
/** Who in the festive crowd holds a cup: about two in five, the same on every device. */
export const crowdCup = (id: number) => hash01(`cup:${id}`, 3) < 0.4;

/** A mesh cache key for a look. */
const lookKey = (look: PersonLook) => {
  const { raceHelmet: _h, raceSuit: _s, wearHelmet: _wh, wearSuit: _ws, racePaint: _p, ...clothes } = look;
  return 'hero-' + JSON.stringify([clothes, outsideGear(look)]);
};

const toQuat = (q: { x: number; y: number; z: number; w: number }) => new Quat(q.x, q.y, q.z, q.w);

/** A world direction in a body facing `yaw` (x right, y up, -z ahead). */
const toBody = (yaw: number, d: V3) => {
  const s = Math.sin(yaw),
    c = Math.cos(yaw);
  return new V3(d.x * c - d.z * s, d.y, d.x * s + d.z * c);
};

export type { Hold };

/** Under a canopy: the harness over your feet, m, and how far a flap dips at a full pull, degrees. */
const harnessHeight = 1.45;
const flapMost = 40;

export class WalkerActor {
  person: PersonActor;
  private bones: Skeleton;
  private rig: BodyRig;
  private lift = 0;
  private look: PersonLook;

  detail(scale: number, camera: Vec3) {
    const person = this.person;
    const close = scale && person.root.enabled && !this.look.suit &&
      closeEnough(scale, camera.distance(person.root.getPosition()), this.height, person.rich);
    person.detail(close ? this.look : undefined);
  }
  private weapon: { id: WeaponId | 'binoculars'; entity: Entity } | null = null;
  private canopy: { root: Entity; flaps: { hinge: Entity; flap: CanopyFlap }[] } | null = null;
  /** A gesture standing (binoculars up, or a player's emote), unless something else moves the arms. */
  gesture: Gesture | null = null;
  /** Walking up something steep in a race (specs/60-dipsea.md#fast-feet). */
  climbing = false;
  /** Wolfclaw's claws are out (specs/37-superheroes.md). */
  claws = false;
  /** Swinging on a web line anchored here, and stuck in a web (specs/37-superheroes.md). */
  web: V3 | null = null;
  webbed = false;
  /** The right arm out straight this way (body frame), as when shooting a web. */
  reach: V3 | null = null;
  /** Eyeblast firing his eye beam: fingers to his visor, and his head turned to `gaze` (body frame). */
  visor = false;
  gaze: V3 | null = null;
  /** Mr. Hangreen crouching to leap (0–1), and holding a car over his head. */
  crouch = 0;
  lifting = false;
  /** Brooding Benevolent Billionaire gliding with his cape spread into wings, and hooked on his grappling line. */
  gliding = false;
  grapple: V3 | null = null;
  private wings: Entity | null = null;
  /** Flying in Steelsuit's armor: his velocity, and boosting. */
  flying: { velocity: V3; boost: boolean } | null = null;
  private flames: Entity[] = [];
  /**
   * Wearing the jet pack (specs/43-flight-challenges.md#the-jet-pack): its thrust (share of the
   * weight), the lean forward and right (rad), and whether you're up on it.
   */
  jetpack: { thrust: number; pitch: number; roll: number; flying: boolean } | null = null;
  private pack: { entity: Entity; flames: Entity[] } | null = null;
  /** Riding a Canopy Line zip line (specs/55-muir-woods.md#riding): the cable's heading and slope there (rad), for the trolley over your head, and how far you're tucked (0–1). */
  zipline: { yaw: number; pitch: number; tuck?: number } | null = null;
  private trolley: Entity | null = null;
  private clawBlades: Entity[] = [];
  /**
   * Winter gear worn (specs/48-seasons.md#skiing): skis with poles in hand, skates or snowshoes.
   * Snowshoes chosen in the creator are part of the body's own look and aren't drawn again.
   */
  feet: 'skis' | 'skates' | 'snowshoes' | null = null;
  private worn: { kind: 'skis' | 'skates' | 'snowshoes'; feet: Entity[]; poles: Entity[] } | null = null;
  /** The body's height (a hero stands his own), and how far below the knee the soles are. */
  private height: number;
  private sole: number;
  /** The shoulders' height above the waist (the chest's frame). */
  private shoulder: number;
  constructor(
    private readonly app: AppBase,
    private readonly world: PhysicsWorld,
    look: PersonLook = heroLook,
  ) {
    this.look = look;
    const model = personModel(look);
    this.height = model.height;
    this.sole = -model.parts.leftShin.mesh.bounds().min[1];
    this.shoulder = model.parts.head.pivot[1];
    this.person = new PersonActor(app, lookKey(look), model);
    this.bones = skeleton(model);
    this.rig = bodyRig(model);
  }

  /** Brooding Benevolent Billionaire's cape spread into wings across his shoulders, while gliding. */
  private showWings(on: boolean) {
    if (on && !this.wings) {
      const height = this.height;
      // In his Cowl & cape paint (specs/56-suit-station.md#each-heros-paints).
      const paint = suitPaints(this.look)[1];
      this.wings = meshEntity(this.app.graphicsDevice, 'Cape wings', cached(this.app, `cape-wings:${height.toFixed(2)}:${paint ?? 'classic'}`, () => capeWingsModel(height, paint)));
      this.wings.setLocalPosition(0, this.shoulder, 0);
      this.person.part('chest').addChild(this.wings);
    }
    if (this.wings) this.wings.enabled = on;
  }

  /** Thruster flames under the boots, and the palms when hovering; they flicker, longer when boosting. */
  private showFlames(on: boolean, boost: boolean) {
    if (on && !this.flames.length) {
      const mesh = cached(this.app, 'flame', flameModel);
      for (const part of ['leftShin', 'rightShin', 'leftForearm', 'rightForearm'] as const) {
        const e = meshEntity(this.app.graphicsDevice, 'Flame', mesh, { castShadows: false });
        e.setLocalPosition(0, part.endsWith('Shin') ? -this.sole : -this.rig.lower - 0.06, 0);
        this.person.part(part).addChild(e);
        this.flames.push(e);
      }
    }
    this.flames.forEach((e, i) => {
      const hand = i >= 2;
      e.enabled = on && (!hand || !boost);
      if (!e.enabled) return;
      // eslint-disable-next-line no-restricted-properties -- a flame's flicker, the same to the eye anywhere
      const flicker = 0.8 + Math.random() * 0.4;
      const length = (boost ? 0.7 : hand ? 0.22 : 0.4) * flicker;
      e.setLocalScale(1, length, 1);
    });
  }

  /** The zip line's trolley on the cable over your head, along the line, its strap down to your harness. */
  private showTrolley(at: { x: number; y: number; z: number; yaw: number; pitch: number } | null) {
    if (at && !this.trolley) {
      this.trolley = meshEntity(this.app.graphicsDevice, 'Trolley', cached(this.app, 'trolley', trolleyModel));
      this.app.root.addChild(this.trolley);
    }
    if (!this.trolley) return;
    this.trolley.enabled = !!at;
    if (!at) return;
    this.trolley.setPosition(at.x, at.y, at.z);
    this.trolley.setEulerAngles(0, (at.yaw * 180) / Math.PI, 0);
    // Tipped along the cable's slope, the strap still hanging straight.
    this.trolley.rotateLocal((at.pitch * 180) / Math.PI, 0, 0);
  }

  /** The jet pack on your back, its nozzles flaming as it burns, longer the harder. */
  private showPack(on: boolean, thrust: number) {
    if (on && !this.pack) {
      const entity = meshEntity(this.app.graphicsDevice, 'Jet pack', cached(this.app, 'jetpack', jetpackModel));
      this.person.part('chest').addChild(entity);
      const flames = jetpackNozzles.map((at) => {
        const e = meshEntity(this.app.graphicsDevice, 'Jet pack flame', cached(this.app, 'flame', flameModel), { castShadows: false });
        e.setLocalPosition(...at);
        entity.addChild(e);
        return e;
      });
      this.pack = { entity, flames };
    }
    if (!this.pack) return;
    this.pack.entity.enabled = on;
    for (const e of this.pack.flames) {
      e.enabled = on && thrust > 0.05;
      if (!e.enabled) continue;
      // eslint-disable-next-line no-restricted-properties -- a flame's flicker, the same to the eye anywhere
      const length = (0.35 + 0.5 * thrust) * (0.8 + Math.random() * 0.4);
      e.setLocalScale(1.3, length, 1.3);
    }
  }

  /** How tall the body is (a hero stands his own height). */
  get bodyHeight() {
    return this.height;
  }

  /** Shows or hides the claws out of both fists. */
  private showClaws(on: boolean) {
    if (on && !this.clawBlades.length)
      for (const part of ['leftForearm', 'rightForearm'] as const) {
        const blade = meshEntity(this.app.graphicsDevice, 'Claws', cached(this.app, 'claws', clawModel));
        blade.setLocalPosition(0, -this.rig.lower, 0);
        this.person.part(part).addChild(blade);
        this.clawBlades.push(blade);
      }
    for (const b of this.clawBlades) b.enabled = on;
  }

  /** Puts a weapon in the right hand, placed there by the pose, or empties the hand. */
  private hold(id: WeaponId | 'binoculars' | null, prop?: Pose['prop']) {
    if (this.weapon?.id !== id) {
      this.weapon?.entity.destroy();
      this.weapon = null;
      if (id) {
        const entity = meshEntity(this.app.graphicsDevice, 'Weapon', cached(this.app, 'weapon:' + id, () => (id === 'binoculars' ? binocularsModel() : weaponModel(id))));
        this.person.part('rightForearm').addChild(entity);
        this.weapon = { id, entity };
      }
    }
    if (!this.weapon) return;
    this.weapon.entity.enabled = Boolean(prop);
    if (!prop) return;
    this.weapon.entity.setLocalPosition(prop.position.x, prop.position.y, prop.position.z);
    this.weapon.entity.setLocalRotation(new Quat(prop.rotation.x, prop.rotation.y, prop.rotation.z, prop.rotation.w));
  }

  /** The palms and the held weapon's grips and muzzle, in the world, for checking a hold. */
  held() {
    const w = this.weapon;
    if (!w || !w.entity.enabled || w.id === 'binoculars') return null;
    const world = (e: Entity, p: V) => {
      const at = new Vec3();
      e.getWorldTransform().transformPoint(new Vec3(...p), at);
      return { x: at.x, y: at.y, z: at.z };
    };
    const g = weaponGrips[w.id];
    const lower = this.rig.lower;
    return {
      hands: { left: world(this.person.part('leftForearm'), [0, -lower, 0]), right: world(this.person.part('rightForearm'), [0, -lower, 0]) },
      grips: { left: world(w.entity, g.left), right: world(w.entity, g.right) },
      muzzle: world(w.entity, g.muzzle),
      behindMuzzle: world(w.entity, [g.muzzle[0], g.muzzle[1], g.muzzle[2] + 0.1]),
    };
  }

  /** The right hand, in the world: where a web line or shot starts. */
  rightHand(): V3 {
    const at = new Vec3();
    this.person.part('rightForearm').getWorldTransform().transformPoint(new Vec3(0, -this.rig.lower, 0), at);
    return new V3(at.x, at.y, at.z);
  }

  /** Where the gun in hand fires from, in the world, while it's drawn on screen. */
  muzzle(): V3 | null {
    const w = this.weapon;
    if (!w || w.id === 'bat' || w.id === 'binoculars' || !w.entity.enabled || !this.person.root.enabled) return null;
    const at = new Vec3();
    w.entity.getWorldTransform().transformPoint(new Vec3(...weaponGrips[w.id].muzzle), at);
    return new V3(at.x, at.y, at.z);
  }

  /** Rebuilds the character with a new look. */
  setLook(look: PersonLook) {
    if (lookKey(look) === lookKey(this.look)) return;
    const visible = this.person.root.enabled;
    this.person.root.destroy();
    this.weapon = null;
    this.clawBlades = [];
    this.flames = [];
    this.wings = null;
    this.look = look;
    const model = personModel(look);
    this.height = model.height;
    this.sole = -model.parts.leftShin.mesh.bounds().min[1];
    this.shoulder = model.parts.head.pivot[1];
    this.person = new PersonActor(this.app, lookKey(look), model);
    this.bones = skeleton(model);
    this.rig = bodyRig(model);
    this.person.visible = visible;
  }

  /** On horseback (specs/44-horses.md#riding): astride the saddle, moving with the horse. */
  astride(dt: number, seat: Vec3, rotation: Quat, gun?: Hold) {
    this.person.visible = true;
    this.showClaws(false);
    const pose = this.person.animator.update(dt, { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: this.height, riding: { posture: 'astride', pedal: 0 }, hold: gun });
    this.hold(pose.prop && gun ? gun.weapon : null, pose.prop);
    this.person.apply(pose);
    this.person.sit(seat, rotation);
    this.lift = 0;
  }

  /** Rides a bike: seated on its saddle, pedaling or with feet on the pegs. */
  ride(dt: number, saddle: { point: Vec3; rotation: Quat; bike?: BikeModel; drive?: BikeDrive }, style: CarStyle | BoatStyle | 'gyro', gun?: Hold) {
    this.person.visible = true;
    this.showClaws(false);
    const posture = postureOf(style);
    const pose = this.person.animator.update(dt, {
      forward: 0,
      side: 0,
      airborne: false,
      vy: 0,
      swimming: false,
      height: this.height,
      riding: { posture, pedal: 0, bike: saddle.bike, phase: saddle.drive?.phase },
      hold: gun,
    });
    this.hold(pose.prop && gun ? gun.weapon : null, pose.prop);
    this.person.apply(pose);
    this.person.sit(saddle.point, saddle.rotation);
    if (pose.legs) saddle.drive?.lowerSaddle(pose.legs.drop);
    this.lift = 0;
  }

  /**
   * Under a hang glider (specs/43-flight-challenges.md#the-hang-glider): standing and running
   * on the ground holding the frame, or lying face down in the harness in the air.
   */
  hang(dt: number, harness: { stand: Vec3; prone: Vec3; rotation: Quat }, airborne: boolean, speed: number) {
    this.person.visible = true;
    this.hold(null);
    this.showClaws(false);
    const pose = this.person.animator.update(dt, {
      forward: 0,
      side: 0,
      airborne: false,
      vy: 0,
      swimming: false,
      height: this.height,
      riding: { posture: airborne ? 'harness' : 'launch', pedal: airborne ? 0 : Math.abs(speed) * 1.6 },
    });
    this.person.apply(pose);
    // Face down: the body's up turned along the glider's nose.
    const prone = new Quat().mul2(harness.rotation, new Quat().setFromEulerAngles(-90, 0, 0));
    this.person.sit(airborne ? harness.prone : harness.stand, airborne ? prone : harness.rotation);
    this.lift = 0;
  }

  /** The rising body's orientation, from lying to standing facing `w.yaw`. */
  private rising(w: Walker) {
    const k = w.getUp * w.getUp * (3 - 2 * w.getUp);
    const upright = new Quat().setFromEulerAngles(0, (w.yaw * 180) / Math.PI, 0);
    return { q: new Quat().slerp(toQuat(w.lying!), upright, k), upright };
  }

  /** Helped up: the way to the helper's hands, ahead and up, in the rising body's frame. */
  private towardHelper(w: Walker) {
    const { q, upright } = this.rising(w);
    const world = upright.transformVector(new Vec3(0.1, 0.55, -0.83));
    const local = q.clone().invert().transformVector(world);
    return new V3(local.x, local.y, local.z);
  }

  /** Raises a tumbling or rising body so no hand, foot or head sinks into the ground. */
  private clearGround(dt: number, pose: Pose) {
    const root = this.person.root;
    const p = root.getPosition().clone(),
      r = root.getRotation();
    const points = posePoints(this.bones, pose, new V3(p.x, p.y, p.z), new BodyQuat(r.x, r.y, r.z, r.w));
    const need = groundLift(points, (x, z) => this.world.ground(x, z, p.y + 2).y);
    // Rise at once, settle back gently, so the body doesn't jitter.
    this.lift = need >= this.lift ? need : Math.max(need, this.lift - 1.5 * dt);
    root.setPosition(p.x, p.y + this.lift, p.z);
  }
  /** Puts on (or takes off) the gear on your feet and the poles in your hands. */
  private showGear(kind: 'skis' | 'skates' | 'snowshoes' | null) {
    if (kind === 'snowshoes' && this.look.boots === 'snowshoes') kind = null;
    if (this.worn?.kind !== kind) {
      for (const e of [...(this.worn?.feet ?? []), ...(this.worn?.poles ?? [])]) e.destroy();
      this.worn = null;
      if (!kind) return;
      const device = this.app.graphicsDevice;
      const h = this.height;
      const sides = ['leftShin', 'rightShin'] as const;
      const feet = sides.map((part) => {
        const mesh =
          kind === 'skis'
            ? cached(this.app, `ski:${h.toFixed(2)}`, () => skiModel(h, 0xc8362e))
            : kind === 'skates'
              ? cached(this.app, `skate:${h.toFixed(2)}`, () => skateModel(h))
              : cached(this.app, `snowshoe:${h.toFixed(2)}`, () => snowshoeModel(h));
        const e = meshEntity(device, kind, mesh);
        e.setLocalPosition(0, -this.sole, 0);
        this.person.part(part).addChild(e);
        return e;
      });
      const poles =
        kind === 'skis'
          ? (['leftForearm', 'rightForearm'] as const).map((part) => {
              const e = meshEntity(device, 'Ski pole', cached(this.app, `pole:${h.toFixed(2)}`, () => skiPoleModel(h)));
              e.setLocalPosition(0, -this.rig.lower, 0);
              this.person.part(part).addChild(e);
              return e;
            })
          : [];
      this.worn = { kind, feet, poles };
    }
  }

  /**
   * Lays the skis on the snow (along the slope, turned with each leg), and hangs the poles from
   * the hands down and a little back, swinging with the arms.
   */
  private placeGear(pose: Pose, w: Walker) {
    const g = this.worn;
    if (!g || g.kind !== 'skis') return;
    const hit = this.world.ground(w.x, w.z, w.y + 0.5);
    const n = new Vec3(hit.normal.x, hit.normal.y, hit.normal.z);
    if (w.airborne || n.y < 0.3) n.set(0, 1, 0);
    (['leftThigh', 'rightThigh'] as const).forEach((thigh, i) => {
      const yaw = w.yaw + (pose.joints[thigh][1] * Math.PI) / 180;
      const ahead = new Vec3(-Math.sin(yaw), 0, -Math.cos(yaw));
      // Along the slope: the heading with its rise or fall.
      const along = ahead.clone().sub(n.clone().mulScalar(ahead.dot(n))).normalize();
      const right = new Vec3().cross(along, n).normalize();
      const back = along.clone().mulScalar(-1);
      const m = new Mat4().set([right.x, right.y, right.z, 0, n.x, n.y, n.z, 0, back.x, back.y, back.z, 0, 0, 0, 0, 1]);
      g.feet[i].setRotation(new Quat().setFromMat4(m));
    });
    const root = new Quat().setFromEulerAngles(0, (w.yaw * 180) / Math.PI, 0);
    (['leftUpperArm', 'rightUpperArm'] as const).forEach((arm, i) => {
      const reach = pose.joints[arm][0] + pose.joints.torso[0];
      const tilt = -30 + 0.45 * reach;
      g.poles[i].setRotation(new Quat().mul2(root, new Quat().setFromEulerAngles(tilt, 0, (i ? 1 : -1) * 6)));
    });
  }

  update(dt: number, w: Walker, visible: boolean, hold?: Hold, punch?: Punch, slash?: Slash) {
    this.person.visible = visible;
    const t = w.tumble;
    const slide = w.stance && !t && !w.swimming ? w.stance : null;
    const pose = this.person.animator.update(dt, {
      stance: slide ? { ...slide, speed: Math.hypot(w.slide?.vx ?? 0, w.slide?.vz ?? 0) } : undefined,
      hold: w.help === undefined ? hold : undefined,
      help: w.help,
      helped: w.helpedUp && !t && w.getUp < 1 && w.lying ? this.towardHelper(w) : undefined,
      punch,
      slash,
      yaw: w.yaw,
      forward: slide ? 0 : w.forward,
      side: slide ? 0 : w.side,
      airborne: w.airborne,
      vy: w.vy,
      swimming: w.swimming,
      underwater: w.underwater,
      height: this.height,
      tumble: t && !t.doll ? { mode: t.mode, energy: Math.min(1, t.velocity.length() / 8 + t.spin.length() / 12), seed: t.seed } : undefined,
      ragdoll: t?.doll ? dollPose(t.doll) : undefined,
      getUp: w.getUp < 1 ? w.getUp : undefined,
      // Up the web line, along the grappling line, or out toward a web just shot.
      reach: this.web && !t ? new V3(0.1, 1, -0.12) : this.grapple && !t ? toBody(w.yaw, this.grapple.sub(new V3(w.x, w.y + 1.4, w.z))) : (this.reach ?? undefined),
      fly: this.flying && !t ? (this.flying.boost ? 'boost' : 'hover') : this.jetpack?.flying && !t ? 'hover' : undefined,
      glide: this.gliding && !t,
      // Under a canopy: a hand on each toggle (specs/54-steerable-canopy.md#how-it-looks).
      // On a zip line too: both hands up on the trolley's strap.
      canopy: w.fall?.opened && !t ? wingBrakes(w.fall.wing ?? newWing()) : this.zipline && !t ? { left: 0.08, right: 0.08 } : undefined,
      tuck: this.zipline && !t ? this.zipline.tuck : undefined,
      crouch: this.crouch,
      climb: this.climbing && !w.airborne ? 1 : 0,
      gesture: t ? undefined : this.lifting ? 'handsUp' : (this.gesture ?? undefined),
      visor: this.visor,
      lookAt: this.gaze ?? undefined,
    });
    this.hold(hold ? hold.weapon : this.gesture === 'binoculars' && pose.prop ? 'binoculars' : null, pose.prop);
    this.showClaws(this.claws && !t);
    this.showFlames(Boolean(this.flying) && !t, this.flying?.boost ?? false);
    this.showWings(this.gliding && !t);
    this.showPack(Boolean(this.jetpack), this.jetpack && !t ? this.jetpack.thrust : 0);
    this.showGear(this.feet);
    this.showTrolley(this.zipline && !t && visible ? { ...this.zipline, x: w.x, y: w.y + ziplineRules.hang, z: w.z } : null);
    if (!t || !visible) this.person.releaseGrip(0);
    if (!visible) return;
    if (w.fall?.seat && !w.fall.opened) {
      const j = pose.joints;
      j.leftThigh = j.rightThigh = [75,0,0];
      j.leftShin = j.rightShin = [-70,0,0];
      j.leftUpperArm = j.rightUpperArm = [15,0,0];
      j.leftForearm = j.rightForearm = [65,0,0];
    }
    this.person.apply(pose);
    if (t) {
      if (t.doll) this.person.doll(t.doll);
      else this.person.tumble(new Vec3(t.center.x, t.center.y, t.center.z), toQuat(t.orientation));
      this.clearGround(dt, this.person.releaseGrip(dt, pose) ?? pose);
      return;
    }
    if (w.getUp < 1 && w.lying) {
      // Rise from where the tumble left the body to standing, facing the way we were going.
      const k = w.getUp * w.getUp * (3 - 2 * w.getUp);
      const { q } = this.rising(w);
      const pelvis = w.lyingDoll?.center;
      const lyingCenter = pelvis ? new Vec3(pelvis.x, pelvis.y, pelvis.z) : new Vec3(w.x, w.y + 0.35, w.z);
      const offset = q.transformVector(new Vec3(0, this.person.hipHeight, 0));
      const lyingRoot = lyingCenter.clone().sub(offset);
      this.person.root.setPosition(lyingRoot.lerp(lyingRoot, new Vec3(w.x, w.y, w.z), k));
      this.person.root.setRotation(q);
      this.clearGround(dt, pose);
      return;
    }
    this.lift = 0;
    if (this.gliding) {
      // Leaning well forward into the glide, the way he faces.
      const lean = (55 * Math.PI) / 180;
      const up = new Vec3(-Math.sin(w.yaw) * Math.sin(lean), Math.cos(lean), -Math.cos(w.yaw) * Math.sin(lean));
      const turn = new Quat().setFromEulerAngles(0, (w.yaw * 180) / Math.PI, 0);
      const axis = new Vec3().cross(Vec3.UP, up).normalize();
      const q = new Quat().mul2(new Quat().setFromAxisAngle(axis, 55), turn);
      this.person.tumble(new Vec3(w.x + up.x * 0.95, w.y + up.y * 0.95, w.z + up.z * 0.95), q);
      return;
    }
    if (this.flying) {
      // Leaning into the way he moves; boosting, flat out along his path, head first, banked into a turn.
      const { q, up } = armorFlightPose(w.yaw, this.flying.velocity, this.flying.boost);
      this.person.tumble(new Vec3(w.x + up.x * 0.95, w.y + up.y * 0.95, w.z + up.z * 0.95), q);
      return;
    }
    const jet = this.jetpack;
    if (jet?.flying) {
      // Up on the jet pack: leaning with the thrust, the way you face.
      const turn = new Quat().setFromEulerAngles(0, (w.yaw * 180) / Math.PI, 0);
      const lean = new Quat().setFromEulerAngles((-jet.pitch * 180) / Math.PI, 0, (-jet.roll * 180) / Math.PI);
      const q = new Quat().mul2(turn, lean);
      const up = q.transformVector(new Vec3(0, 1, 0));
      this.person.tumble(new Vec3(w.x + up.x * 0.95, w.y + up.y * 0.95, w.z + up.z * 0.95), q);
      return;
    }
    if (this.web) {
      // Hanging from the line: the body leans along it, facing the way you're headed.
      const up = new Vec3(this.web.x - w.x, this.web.y - w.y, this.web.z - w.z).normalize();
      const turn = new Quat().setFromEulerAngles(0, (w.yaw * 180) / Math.PI, 0);
      const axis = new Vec3().cross(Vec3.UP, up);
      const lean = axis.length() > 1e-4 ? new Quat().setFromAxisAngle(axis.normalize(), (Math.acos(Math.min(1, up.y)) * 180) / Math.PI) : new Quat();
      const q = new Quat().mul2(lean, turn);
      this.person.tumble(new Vec3(w.x + up.x * 0.95, w.y + up.y * 0.95, w.z + up.z * 0.95), q);
      return;
    }
    const f = w.fall;
    if (this.canopy) this.canopy.root.enabled = Boolean(f?.opened);
    if (f && !f.opened) {
      if (f.seat) {
        const q = toQuat(f.seat.orientation);
        this.person.tumble(q.transformVector(new Vec3(0,0.9,0)).add(new Vec3(w.x,w.y,w.z)), q);
        return;
      }
      // Free fall: spread out, belly down, facing where you're headed.
      const q = new Quat().setFromEulerAngles(0, (w.yaw * 180) / Math.PI, 0).mul(new Quat().setFromEulerAngles(-80, 0, 0));
      this.person.tumble(new Vec3(w.x, w.y + 0.9, w.z), q);
      return;
    }
    if (f) {
      // Hanging under the wing, which spreads as it fills. You and it lean into a bank together
      // and swing forward as it slows, about the harness; each trailing edge dips with its toggle.
      const wing = f.wing ?? newWing();
      const q = new Quat().mul2(new Quat().setFromEulerAngles(0, (w.yaw * 180) / Math.PI, 0), new Quat().setFromEulerAngles((wing.swing * 180) / Math.PI, 0, (-wing.bank * 180) / Math.PI));
      const harness = new Vec3(w.x, w.y + harnessHeight, w.z);
      const hips = q.transformVector(new Vec3(0, this.person.hipHeight - harnessHeight, 0));
      this.person.tumble(new Vec3(harness.x + hips.x, harness.y + hips.y, harness.z + hips.z), q);
      const canopy = (this.canopy ??= this.buildCanopy());
      canopy.root.setPosition(harness);
      canopy.root.setRotation(q);
      const open = 0.25 + 0.75 * f.open;
      canopy.root.setLocalScale(open, 0.5 + 0.5 * f.open, open);
      const brakes = wingBrakes(wing);
      for (const { hinge, flap } of canopy.flaps) {
        const pull = flap.side === 'left' ? brakes.left : flap.side === 'right' ? brakes.right : (brakes.left + brakes.right) / 2;
        hinge.setLocalEulerAngles(pull * flap.weight * flapMost, 0, 0);
      }
      return;
    }
    if (w.underwater) {
      // Diving: the swim clip lies flat when moving and treads water when still.
      const q = new Quat().setFromEulerAngles(0, (w.yaw * 180) / Math.PI, 0);
      this.person.tumble(new Vec3(w.x, w.y + 0.9, w.z), q);
      return;
    }
    this.person.stand(w.x, w.y, w.z, w.yaw);
    this.placeGear(pose, w);
  }

  /** The ram-air wing on its lines, with a flap for each cell's trailing edge (src/world/models/canopy.ts). */
  private buildCanopy() {
    const model = canopyModel();
    const root = meshEntity(this.app.graphicsDevice, 'Parachute', model.wing);
    const flaps = model.flaps.map((flap) => {
      // On the arch at its hinge; the flap inside pitches down about it.
      const seat = new Entity('Parachute flap');
      seat.setLocalPosition(...flap.hinge);
      seat.setLocalEulerAngles(0, 0, (flap.roll * 180) / Math.PI);
      const hinge = meshEntity(this.app.graphicsDevice, 'Parachute flap mesh', flap.mesh);
      seat.addChild(hinge);
      root.addChild(seat);
      return { hinge, flap };
    });
    this.app.root.addChild(root);
    return { root, flaps };
  }
}

let wholeCanopy: Mesh | null = null;
/** A ram-air canopy with its trailing edge up, all in one mesh, for those who only hang under one (the smokejumpers). */
export function canopyMesh(device: GraphicsDevice) {
  if (wholeCanopy) return wholeCanopy;
  const model = canopyModel();
  for (const f of model.flaps) {
    const c = Math.cos(f.roll),
      s = Math.sin(f.roll);
    const turn = (p: readonly [number, number, number]): [number, number, number] => [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]];
    model.wing.append(f.mesh, (p) => {
      const q = turn(p);
      return [q[0] + f.hinge[0], q[1] + f.hinge[1], q[2] + f.hinge[2]];
    }, turn);
  }
  return (wholeCanopy = toMesh(device, model.wing));
}

// ---------------------------------------------------------------------------------------
// NPCs

const lookCount = 24;
/** Townspeople farther than this (m) are posed every other frame. */
const farAnimation = 60;

/** A dog's collar in its walker's body frame (feet at the origin, facing -z). */
function leashTarget(p: { x: number; y: number; z: number; yaw: number }, dog: { x: number; y: number; z: number; yaw: number; look: number }) {
  const collar = collarOf(dogKindOf(dog.look), dog);
  const dx = collar.x - p.x,
    dz = collar.z - p.z;
  const c = Math.cos(p.yaw),
    s = Math.sin(p.yaw);
  return new V3(dx * c - dz * s, collar.y - p.y, dx * s + dz * c);
}

export class NpcRenderer {
  private readonly closePeople = new CloseGroup<number>(3);
  private cars = new Map<
    number,
    { rig: VehicleRig; spin: number; style: CarStyle; paint: number; rich?: boolean; rider?: PersonActor; lean: number; yaw: number; smoke?: Smoke; flames?: Smoke; brake: BrakeLight; reverse: ReverseLight; look: TrafficLook }
  >();
  private people = new Map<number, PersonActor>();
  /** How near a car or townsperson must be to cast the sun's shadows (specs/35-graphics.md#frame-rate). */
  shadowReach: () => number = () => Infinity;
  /** Each townsperson's look name as drawn, so a costume put on or taken off redraws them. */
  private readonly keys = new Map<number, { look: number; key: string }>();
  /** Beyond `farAnimation`, people are posed every other frame: the time each has waited (specs/52-autumn.md#r4--halloween-night). */
  private readonly lag = new Map<number, number>();
  private frame = 0;

  /** Where the players on foot stand (you and the others), for townspeople to notice the nearest. */
  players: () => { x: number; y: number; z: number }[] = () => [];
  /** Each townsperson's reactions: greeted the hero, waving, rising, sitting, drawn heading. */
  private moods = new Map<number, { greeted: boolean; wave: number; rise: number; seat: number; yaw: number; lying: { quat: Quat; x: number; y: number; z: number } | null }>();

  /** Where townsperson `id`'s right palm is drawn, while they're drawn. */
  handOf(id: number): V3 | null {
    const actor = this.people.get(id);
    return actor && actor.root.enabled ? actor.palm() : null;
  }
  /** Bicycles under cyclists, by person id. */
  private cycles = new Map<number, { rig: VehicleRig; spin: number; lean: number; yaw: number }>();
  private planes: VehicleRig[] = [];
  /** Each NPC airplane's flames and smoke, once it has needed them. */
  private planeFires: { smoke: Smoke; flames: Smoke }[] = [];
  private looks: { adult: PersonLook[]; child: PersonLook[]; officer: PersonLook[] };
  /** Summer's looks, and winter's: the same people in coats, many in beanies (specs/48-seasons.md#clothes). */
  private seasonLooks!: Record<Season, { adult: PersonLook[]; child: PersonLook[]; officer: PersonLook[] }>;
  private season: Season = 'summer';
  private flash = 0;

  /** Dresses the town for the season: everyone drawn is redrawn in the season's clothes. */
  setSeason(season: Season) {
    if (season === this.season) return;
    this.season = season;
    this.looks = this.seasonLooks[season];
    for (const actor of this.people.values()) actor.root.destroy();
    this.people.clear();
    this.keys.clear();
    for (const c of this.cycles.values()) c.rig.root.destroy();
    this.cycles.clear();
  }

  constructor(
    private readonly app: AppBase,
    private readonly traffic: Traffic,
    private readonly air?: AirTraffic,
  ) {
    let seed = 99;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    this.looks = {
      adult: Array.from({ length: lookCount }, () => randomLook(random)),
      child: Array.from({ length: 6 }, () => randomLook(random, true)),
      officer: Array.from({ length: 6 }, () => officerLook(random)),
    };
    const coats = [0x3e5f8a, 0x2b2b2e, 0x7a2e2a, 0x4f6638, 0x8a6a3a, 0x23324d];
    const autumnJackets = [0x8b4a2b, 0x5c6b3c, 0x9c6b32, 0x4b443c, 0x7a3a2e, 0x445a64];
    const autumn = (l: PersonLook, i: number): PersonLook =>
      l.uniform || i % 2 === 0 ? l : { ...l, top: 'jacket', jacket: autumnJackets[i % autumnJackets.length] };
    const winter = (l: PersonLook, i: number): PersonLook =>
      l.uniform
        ? l
        : { ...l, top: 'jacket', jacket: coats[i % coats.length], bottom: 'pants', hairStyle: i % 2 && l.hairStyle !== 'cap' ? 'beanie' : l.hairStyle, cap: i % 2 ? coats[(i + 3) % coats.length] : l.cap };
    this.seasonLooks = {
      summer: this.looks,
      autumn: { adult: this.looks.adult.map(autumn), child: this.looks.child.map(autumn), officer: this.looks.officer },
      winter: { adult: this.looks.adult.map(winter), child: this.looks.child.map(winter), officer: this.looks.officer },
    };
    if (air)
      this.planes = air.planes.map((p, i) => {
        const spec: PlaneSpec = { ...specs.plane, paint: p.paint, trim: p.trim };
        return new VehicleRig(app, 'npc-plane-' + i, vehicleModelFor('npc-plane-' + i, () => planeModel(spec)));
      });
  }

  /** What a townsperson looks like, which also sets their voice. */
  lookOf(p: { look: number; child: boolean }): PersonLook {
    // Their summer look: the same voice whatever they wear.
    const summer = this.seasonLooks.summer;
    const looks = p.child ? summer.child : summer.adult;
    return looks[plainLook(p.look) % looks.length];
  }

  /** A townsperson's look and its name: their everyday one, or in costume on Halloween night. */
  private townsLook(p: { look: number; child: boolean; officer: boolean }): { key: string; look: PersonLook } {
    const looks = p.officer ? this.looks.officer : p.child ? this.looks.child : this.looks.adult;
    const dressed = p.officer ? null : townsfolkCostume(this.season, p.child, p.look, looks.length);
    if (!dressed) {
      const index = plainLook(p.look) % looks.length;
      return { key: townsfolkKey(this.season, p.officer ? 'officer' : p.child ? 'kid' : 'adult', index), look: looks[index] };
    }
    const c = dressed.costume;
    const base = looks[dressed.index];
    // (A parent's hat goes on their own clothes; the colorway is for the costume builders.)
    const look: PersonLook & { colorway?: number; hatOnly?: boolean } =
      c.hat !== 'none' ? { ...base, costume: c.hat, hatOnly: true } : { ...base, costume: c.costume, candyBag: p.child ? c.bag : 'none', colorway: c.colorway };
    return { key: dressed.key, look };
  }

  private person(look: number, child: boolean) {
    const looks = child ? this.looks.child : this.looks.adult;
    const index = plainLook(look) % looks.length;
    const key = townsfolkKey(this.season, child ? 'kid' : 'adult', index);
    return new PersonActor(this.app, key, personModelFor(key, looks[index]));
  }

  private cycleFor(id: number, style: CarStyle) {
    let c = this.cycles.get(id);
    if (!c) {
      const key = `npc-cycle-${style}`;
      c = { rig: new VehicleRig(this.app, key, vehicleModelFor(key, () => carModel(specs[style]))), spin: 0, lean: 0, yaw: 0 };
      this.cycles.set(id, c);
    }
    return c;
  }

  /** Leans a ridden bike into its turn and seats the rider. `store` keeps the lean state. */
  private ridden(
    actor: { rig: VehicleRig; rider?: PersonActor; lean: number; yaw: number },
    yaw: number,
    speed: number,
    dt: number,
    style: CarStyle,
    store: { lean: number; yaw: number } = actor,
  ) {
    const turn = dt > 0 ? Math.atan2(Math.sin(yaw - store.yaw), Math.cos(yaw - store.yaw)) / dt : 0;
    store.yaw = yaw;
    store.lean += (leanAngle(speed, turn) - store.lean) * (1 - Math.exp(-dt * 5));
    actor.rig.root.rotateLocal(0, 0, (store.lean * 180) / Math.PI);
    const saddle = saddleIn(actor.rig);
    if (!saddle || !actor.rider) return;
    const posture = postureOf(style);
    const spec = specs[style];
    saddle.drive?.turn(dt, pedalRate(spec, speed, 1));
    const pose = actor.rider.animator.update(dt, {
      forward: 0,
      side: 0,
      airborne: false,
      vy: 0,
      swimming: false,
      height: actor.rider.rig.height,
      riding: { posture, pedal: 0, bike: saddle.bike, phase: saddle.drive?.phase },
    });
    if (pose.legs) saddle.drive?.lowerSaddle(pose.legs.drop);
    actor.rider.apply(pose);
    actor.rider.sit(saddle.point, saddle.rotation);
  }

  update(dt: number, camera: Vec3, range: number, enabled = true, scale = 0) {
    this.flash += dt;
    const reach = this.shadowReach();
    for (const rig of this.planes) rig.root.enabled = enabled;
    const seen = new Set<number>();
    for (const car of this.traffic.cars) {
      const far = Math.hypot(car.x - camera.x, car.z - camera.z) > range;
      let actor = this.cars.get(car.id);
      if (actor && (actor.style !== car.style || actor.paint !== car.paint)) {
        actor.rig.root.destroy();
        actor.rider?.root.destroy();
        actor = undefined;
      }
      if (!actor) {
        if (far) continue;
        const key = `npc-${car.style}-${car.paint.toString(16)}`;
        const rig = new VehicleRig(this.app, key, vehicleModelFor(key, () => carModel(specs[car.style], car.paint)));
        actor = { rig, spin: 0, style: car.style, paint: car.paint, lean: 0, yaw: car.yaw, brake: new BrakeLight(), reverse: new ReverseLight(), look: new TrafficLook() };
        if (specs[car.style].bike) actor.rider = this.person(car.id % lookCount, false);
        this.cars.set(car.id, actor);
      }
      if (actor.rider) actor.rider.visible = !far;
      seen.add(car.id);
      actor.rig.root.enabled = !far;
      if (far) continue;
      const casts = Math.hypot(car.x - camera.x, car.z - camera.z) < reach;
      castShadowsIf(actor.rig.root, casts);
      if (actor.rider) castShadowsIf(actor.rider.root, casts);
      // The few trucks and buses wear their detailed bodies up close; cars, met by the dozen, stay plain.
      if (hasTruckBody(specs[car.style]) && (scale || actor.rich)) {
        const close = closeEnough(scale, Math.hypot(car.x - camera.x, car.y - camera.y, car.z - camera.z), specs[car.style].length * 0.5, !!actor.rich);
        if (close !== !!actor.rich) actor.rig.dress(this.app, specs[car.style], car.paint, (actor.rich = close));
      }
      actor.rig.nightLights(true);
      // Brake lamps as it slows for a light or a car ahead, and while it waits.
      actor.rig.brakeLights(actor.brake.update(dt, car.speed) && !car.disabled && !car.burnt);
      actor.rig.reverseLights(actor.reverse.update(dt, car.speed) && !car.disabled && !car.burnt);
      // A Halloween blockade's cruiser flashes its light bar, silent (specs/52-autumn.md#r4--halloween-night).
      flashBeacons(actor.rig, car.siren || car.id >= halloweenStreetRules.blockadeIds, this.flash);
      actor.rig.root.setPosition(car.x, car.y, car.z);
      // Driven over by a tank: flattened.
      actor.rig.root.setLocalScale(1, car.crushed ? crushRules.flat : 1, 1);
      // Steering into its turns, leaning out of them and pitching as it brakes or speeds up
      // (cars, not bikes, which lean their own way; not wrecks).
      const spec = specs[car.style];
      const alive = !spec.bike && !car.disabled && !car.burnt && !car.crushed;
      const look = alive ? actor.look.update(car.yaw, car.speed, dt, spec.wheelbase) : null;
      actor.spin = (actor.spin + drawnSpinStep(car.speed / spec.wheelRadius, dt)) % (2 * Math.PI);
      poseTrafficWheels(actor.rig, car.yaw, car.pitch, look, actor.spin);
      if (actor.rider) this.ridden(actor, car.yaw, car.speed, dt, car.style);
      // A shot-up car smokes from its engine, burns, and is left a sooty shell; its rider has run off.
      if (car.disabled || car.burnt) {
        if (actor.rider) actor.rider.visible = false;
        actor.smoke ??= new Smoke(this.app);
        const [ex, ey, ez] = engineAt(specs[car.style]);
        const c = Math.cos(car.yaw),
          s = Math.sin(car.yaw);
        const at = new V3(car.x + ex * c + ez * s, car.y + ey, car.z - ex * s + ez * c);
        actor.smoke.update(dt, car.burnt ? 'soot' : 'smoke', at, new V3(0, 0, 0));
        if (car.fire > 0 || actor.flames) {
          actor.flames ??= new Smoke(this.app);
          actor.flames.update(dt, car.fire > 0 ? 'fire' : null, at, new V3(0, 0, 0));
        }
      }
      actor.rig.char(car.burnt);
    }
    for (const [id, actor] of this.cars)
      if (!seen.has(id)) {
        actor.rig.root.destroy();
        actor.rider?.root.destroy();
        actor.smoke?.destroy();
        actor.flames?.destroy();
        this.cars.delete(id);
      }
    this.closePeople.begin(scale);
    if (scale) for (const p of this.traffic.people) {
      this.closePeople.offer(p.id, Math.hypot(p.x - camera.x, p.y - camera.y, p.z - camera.z), p.child ? 1.24 : 1.75);
    }
    const present = new Set(this.traffic.people.map((p) => p.id));
    for (const [id, actor] of this.people)
      if (!present.has(id)) {
        actor.root.destroy();
        this.people.delete(id);
        this.cycles.get(id)?.rig.root.destroy();
        this.cycles.delete(id);
        this.keys.delete(id);
        this.lag.delete(id);
      }
    const players = this.players();
    const frameDt = dt;
    this.frame++;
    for (const p of this.traffic.people) {
      const distance = Math.hypot(p.x - camera.x, p.z - camera.z);
      const far = distance > Math.min(range, 400);
      let actor = this.people.get(p.id);
      const drawn = this.keys.get(p.id);
      if (actor && drawn && drawn.look !== p.look) {
        // Put a costume on or took it off: drawn again in the new look.
        drawn.look = p.look;
        if (this.townsLook(p).key !== drawn.key) {
          actor.root.destroy();
          this.people.delete(p.id);
          actor = undefined;
        }
      }
      if (!actor) {
        if (far) continue;
        const { key, look } = this.townsLook(p);
        actor = new PersonActor(this.app, key, personModelFor(key, look), Math.floor(hash01(`person:${p.id}`, 1) * 97));
        this.people.set(p.id, actor);
        this.keys.set(p.id, { look: p.look, key });
      }
      actor.visible = !far;
      const close = !far && this.closePeople.has(p.id);
      if (actor.rich !== close) actor.detail(close ? this.townsLook(p).look : undefined);
      const cycle = p.cycle ? this.cycleFor(p.id, p.cycle) : undefined;
      if (cycle) cycle.rig.root.enabled = !far;
      if (far) continue;
      castShadowsIf(actor.root, distance < reach);
      if (cycle) castShadowsIf(cycle.rig.root, distance < reach);
      if (cycle) actor.carry(null);
      if (cycle && p.doll && p.fallen) {
        // Knocked off: the bike lies on its side where they were hit.
        const f = p.fallen;
        cycle.rig.root.setPosition(f.x, f.y + 0.12, f.z);
        cycle.rig.root.setEulerAngles(0, (f.yaw * 180) / Math.PI, 82);
      } else if (cycle && p.cycle) {
        cycle.rig.root.setPosition(p.x, p.y, p.z);
        cycle.rig.root.setEulerAngles(0, (p.yaw * 180) / Math.PI, 0);
        cycle.spin = (cycle.spin + drawnSpinStep(p.speed / specs[p.cycle].wheelRadius, dt)) % (2 * Math.PI);
        for (const w of cycle.rig.wheels) w.setLocalEulerAngles((-cycle.spin * 180) / Math.PI, 0, 0);
        this.ridden({ rig: cycle.rig, rider: actor, lean: cycle.lean, yaw: cycle.yaw }, p.yaw, p.speed, dt, p.cycle, cycle);
        continue;
      }
      // Far off (a big Halloween crowd), posed every other frame, a frame's time the later.
      let pdt = frameDt;
      if (distance > farAnimation) {
        const waited = this.lag.get(p.id) ?? 0;
        if ((this.frame + p.id) % 2) {
          this.lag.set(p.id, waited + frameDt);
          continue;
        }
        pdt += waited;
        this.lag.set(p.id, 0);
      }
      const looks = p.officer ? this.looks.officer : p.child ? this.looks.child : this.looks.adult;
      const look = looks[plainLook(p.look) % looks.length];
      let mood = this.moods.get(p.id);
      if (!mood) this.moods.set(p.id, (mood = { greeted: false, wave: 0, rise: 1, seat: 0, yaw: p.yaw, lying: null }));
      // Whatever they held is dropped while they're down or riding.
      if (p.doll || p.down > 0) actor.carry(null);
      if (p.doll) {
        // Knocked over: the rag doll as it tumbles and lies.
        actor.apply(actor.animator.update(pdt, { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: look.height, ragdoll: dollPose(p.doll) }));
        actor.doll(p.doll);
        const c = p.doll.center;
        mood.lying = { quat: toQuat(p.doll.orientation()), x: c.x, y: c.y - 0.15, z: c.z };
        mood.rise = 0;
        mood.yaw = p.yaw;
        continue;
      }
      if (p.down > 0) {
        // Knocked over: flat on their back, limbs loose.
        actor.apply(
          actor.animator.update(pdt, {
            forward: 0,
            side: 0,
            airborne: false,
            vy: 0,
            swimming: false,
            height: look.height,
            tumble: { mode: 'flop', energy: 0, seed: p.id % 7 },
          }),
        );
        const lying = new Quat().setFromEulerAngles(0, (p.yaw * 180) / Math.PI, 0).mul(new Quat().setFromEulerAngles(-90, 0, 0));
        actor.tumble(new Vec3(p.x, p.y + 0.15, p.z), lying);
        mood.lying = { quat: lying, x: p.x, y: p.y, z: p.z };
        mood.rise = 0;
        mood.yaw = p.yaw;
        continue;
      }
      // Turn smoothly: a sharp change of heading (sitting down, a held-up turn) eases round.
      const turn = Math.atan2(Math.sin(p.yaw - mood.yaw), Math.cos(p.yaw - mood.yaw));
      mood.yaw += turn * (1 - Math.exp(-pdt * 8));
      const yaw = mood.yaw;
      // Noticing someone: the nearest player on foot within 6 m, the same one on every device; one in four waves the first time.
      const hero = watchedBy(players, p, Infinity);
      const near = hero ? Math.hypot(hero.x - p.x, hero.z - p.z) : Infinity;
      if (near > 15) mood.greeted = false;
      const busy = p.panic > 0 || p.cycle;
      if (near < 6 && !mood.greeted && !busy) {
        mood.greeted = true;
        // (Not with a leash in hand.)
        if (p.id % 4 === 0 && p.held <= 0 && !p.dog) mood.wave = 1.5;
      }
      mood.wave = Math.max(0, mood.wave - pdt);
      const c = Math.cos(yaw),
        s = Math.sin(yaw);
      const local = (x: number, y: number, z: number) => new V3((x - p.x) * c - (z - p.z) * s, y - p.y, (x - p.x) * s + (z - p.z) * c);
      const watching = hero && (near < 6 || p.held > 0) && !p.panic ? local(hero.x, hero.y + 1.5, hero.z) : undefined;
      // Standing round a festive tree (specs/48-seasons.md#people-around-them): carolers sing from
      // their songbooks, every third chats, and some of the rest hold a cup of cocoa.
      const spot = p.bench?.phase === 'sit' ? this.traffic.benches[p.bench.index] : undefined;
      // (Not at a Halloween door or a blockade post: those have their own hands full.)
      const crowd = spot?.stand && !spot.kind ? (spot.carol ? 'sing' : p.id % 3 === 0 ? 'talk' : crowdCup(p.id) ? 'sip' : undefined) : undefined;
      const gesture = p.held > 0 ? (p.child || look.senior ? 'cower' : 'handsUp') : mood.wave > 0 ? 'wave' : crowd;
      // On a bench: ease from standing in front of it down onto the seat.
      const sitting = Boolean(spot) && !spot?.stand;
      mood.seat = Math.max(0, Math.min(1, mood.seat + (sitting ? pdt : -pdt) / 0.6));
      // Back up after a knockdown, over 0.8 s.
      mood.rise = Math.min(1, mood.rise + pdt / 0.8);
      const pose = actor.animator.update(pdt, {
        forward: p.speed,
        side: 0,
        yaw,
        cycle: p.gait,
        leash: p.dog ? leashTarget(p, p.dog) : undefined,
        airborne: p.hop > 0,
        vy: 1,
        swimming: false,
        height: look.height,
        lookAt: watching,
        gesture,
        sitting: mood.seat > 0.5,
        getUp: mood.rise < 1 ? mood.rise : undefined,
      });
      actor.apply(pose);
      actor.carry(gesture === 'sip' ? 'cup' : gesture === 'sing' ? 'songbook' : null, pose.prop);
      if (mood.rise < 1 && mood.lying) {
        const k = mood.rise * mood.rise * (3 - 2 * mood.rise);
        const upright = new Quat().setFromEulerAngles(0, (yaw * 180) / Math.PI, 0);
        const q = new Quat().slerp(mood.lying.quat, upright, k);
        const from = new Vec3(mood.lying.x, mood.lying.y + 0.15, mood.lying.z).sub(q.transformVector(new Vec3(0, actor.hipHeight, 0)));
        actor.root.setPosition(from.lerp(from, new Vec3(p.x, p.y, p.z), k));
        actor.root.setRotation(q);
        continue;
      }
      actor.stand(p.x, p.y, p.z, yaw);
      // (A spot this device hasn't laid out yet, a moment behind the server: standing.)
      const b = p.bench ? this.traffic.benches[p.bench.index] : undefined;
      if (mood.seat > 0 && b) {
        // Hips on the seat, a little back from its front edge.
        const hips = new Vec3(p.x + Math.sin(b.yaw) * 0.05, p.y + 0.56, p.z + Math.cos(b.yaw) * 0.05);
        const k = mood.seat * mood.seat * (3 - 2 * mood.seat);
        const standing = actor.root.getPosition().clone();
        actor.sit(hips, actor.root.getRotation());
        actor.root.setPosition(standing.lerp(standing, actor.root.getPosition(), k));
      }
    }
    for (const id of this.moods.keys()) if (!present.has(id)) this.moods.delete(id);
    for (const [id, c] of this.cycles) if (!this.people.has(id)) {
      c.rig.root.destroy();
      this.cycles.delete(id);
    }
    if (this.air && enabled)
      this.air.planes.forEach((p, i) => {
        const rig = this.planes[i];
        // Shot down: gone until a new one comes along (specs/06-living-town.md#aircraft-and-boats).
        rig.root.enabled = p.state !== 'gone';
        // Going down: flames from its engine and a trail of smoke behind.
        const down = p.state === 'down';
        const fire = (this.planeFires[i] ??= { smoke: new Smoke(this.app), flames: new Smoke(this.app) });
        const engine = new V3(p.x - Math.sin(p.yaw) * 1.8, p.y + 0.5, p.z - Math.cos(p.yaw) * 1.8);
        const v = down ? new V3(p.fall.x, p.fall.y, p.fall.z) : new V3(0, 0, 0);
        fire.smoke.update(dt, down ? 'smoke' : null, engine, v);
        fire.flames.update(dt, down ? 'fire' : null, engine, v);
        rig.root.setPosition(p.x, p.y, p.z);
        rig.root.setEulerAngles(0, (p.yaw * 180) / Math.PI, 0);
        rig.root.rotateLocal((p.pitch * 180) / Math.PI, 0, (p.bank * 180) / Math.PI);
        rig.propeller?.setLocalEulerAngles(0, 0, (p.propeller * 180) / Math.PI);
        rig.bladeBlur(down ? 0.32 : 0.75);
        rig.nav?.update(this.flash, true, true, camera);
      });
  }
}
