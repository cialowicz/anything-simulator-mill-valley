// Other players in the town: their characters walking (or tumbling, swimming, under a
// parachute), their vehicles, name tags over their heads, and markers for the map. Drawn
// from the lobby client's pose tracks, a little in the past so motion is smooth. Also builds
// the pose this device sends.
import { type AppBase, Quat, Vec3 } from 'playcanvas';
import { sanitizeHero } from '../gameplay/character';
import { beaconColor } from '../gameplay/police';
import type { Simulation, Tumble, Walker } from '../gameplay/simulation';
import { specs, type ModelId } from '../gameplay/vehicles';
import { Quat as BodyQuat, V3 } from '../physics/math';
import type { PhysicsWorld } from '../physics/world';
import { carModel, planeModel, type VehicleModel } from '../world/models';
import { VehicleRig, WalkerActor, type Hold } from './actors';
import { night } from './meshes';
import type { LobbyClient } from '../net/client';
import { playerColor, presenceRules, type FootPose, type NetPose, type Quaternion, type RidePose } from '../net/presence';

/** Heading from a rotation: 0 faces north (-z), positive turns left. */
function headingOf(q: Quat) {
  const f = q.transformVector(new Vec3(0, 0, -1));
  return Math.atan2(-f.x, -f.z);
}

/** The pose this device sends: on foot, or the vehicle you're in as your screen draws it. */
export function localPose(game: Simulation, drawn: (id: string) => { position: Vec3; rotation: Quat } | null, hold: Hold | undefined): NetPose | null {
  const e = game.current;
  if (e) {
    const at = drawn(e.id);
    if (!at) return null;
    const r = at.rotation;
    const physics = e.physics;
    const steer = 'wheels' in physics && physics.wheels[0] ? physics.wheels[0].steer : 0;
    return {
      k: 'ride',
      model: e.model,
      paint: e.paint ?? null,
      x: at.position.x,
      y: at.position.y,
      z: at.position.z,
      q: [r.x, r.y, r.z, r.w],
      yaw: headingOf(r),
      speed: physics.speed,
      steer: Math.max(-2, Math.min(2, steer)),
      siren: Boolean(e.siren),
      ramp: Math.max(0, Math.min(1, e.ramp ?? 0)),
    };
  }
  const w = game.walker;
  const t = w.tumble;
  return {
    k: 'foot',
    x: t ? t.center.x : w.x,
    y: t ? t.center.y : w.y,
    z: t ? t.center.z : w.z,
    yaw: w.yaw,
    fw: w.forward,
    sd: w.side,
    vy: Math.max(-500, Math.min(500, w.vy)),
    air: w.airborne,
    swim: w.swimming,
    dive: w.underwater,
    fall: w.fall ? (w.fall.opened ? 2 : 1) : 0,
    open: w.fall?.open ?? 0,
    w: hold?.weapon ?? null,
    pitch: hold ? Math.max(-4, Math.min(4, hold.pitch)) : 0,
    tq: t ? [t.orientation.x, t.orientation.y, t.orientation.z, t.orientation.w] : null,
  };
}

/** A Walker for the character animation, from a pose on foot. */
function walkerOf(p: FootPose): Walker {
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
    fall: p.fall ? { vx: 0, vz: 0, opened: p.fall === 2, open: p.open } : null,
  };
}

const models = new Map<string, VehicleModel>();

/** A vehicle someone else is driving: the model, with turning wheels and propellers. */
class RemoteVehicle {
  readonly rig: VehicleRig;
  private spin = 0;
  private flash = 0;

  constructor(
    app: AppBase,
    readonly key: string,
    readonly model: ModelId,
    paint: number | null,
  ) {
    const spec = specs[model];
    let built = models.get(key);
    if (!built) {
      built = spec.kind === 'car' ? carModel(spec, paint ?? undefined) : planeModel(spec);
      models.set(key, built);
    }
    this.rig = new VehicleRig(app, 'remote:' + key, built);
  }

  update(dt: number, p: RidePose) {
    const spec = specs[this.model];
    this.rig.root.setPosition(p.x, p.y, p.z);
    this.rig.root.setRotation(new Quat(p.q[0], p.q[1], p.q[2], p.q[3]));
    this.spin += (p.speed / spec.wheelRadius) * dt;
    const roll = new Quat().setFromEulerAngles((-this.spin * 180) / Math.PI, 0, 0);
    this.rig.wheels.forEach((holder, i) => {
      // The front wheels (listed first) steer.
      const steer = new Quat().setFromEulerAngles(0, (-(i < 2 ? p.steer : 0) * 180) / Math.PI, 0);
      holder.setLocalRotation(new Quat().mul2(steer, roll));
    });
    if (this.rig.propeller) {
      const turn = ((this.spin * 3 + p.speed) * 180) / Math.PI;
      this.rig.propeller.setLocalEulerAngles(0, 0, turn);
      this.rig.extraProps.forEach((e, i) => e.setLocalEulerAngles(0, 0, turn + (i + 1) * 40));
    }
    if (this.rig.lamps) this.rig.lamps.enabled = night.on;
    this.flash += dt;
    if (this.rig.beacons) {
      const lit = p.siren ? beaconColor(this.flash) : null;
      this.rig.beacons.red.enabled = lit === 'red';
      this.rig.beacons.blue.enabled = lit === 'blue';
    }
    const ramp = this.rig.model.ramp;
    if (this.rig.ramp && ramp) this.rig.ramp.setLocalEulerAngles(((ramp.closed + (ramp.open - ramp.closed) * p.ramp) * 180) / Math.PI, 0, 0);
  }

  /** For bikes: the saddle in the world, and the bike's rotation. */
  get saddle() {
    const seat = (this.rig.model as Partial<{ seat: [number, number, number] }>).seat;
    if (!seat) return null;
    const point = new Vec3();
    this.rig.root.getWorldTransform().transformPoint(new Vec3(...seat), point);
    return { point, rotation: this.rig.root.getRotation().clone() };
  }

  destroy() {
    this.rig.root.destroy();
  }
}

interface Remote {
  walker: WalkerActor;
  look: string;
  vehicle: RemoteVehicle | null;
  tag: HTMLElement;
  pose: NetPose | null;
}

export interface PlayerMarker {
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export class RemotePlayers {
  private readonly remotes = new Map<string, Remote>();
  private readonly tags: HTMLElement;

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

  /** Draws everyone present where they were a moment ago; `eye` is the camera. */
  update(dt: number, eye: { x: number; y: number; z: number }) {
    const client = this.client();
    const present = client?.present() ?? [];
    const here = new Set(present.map((p) => p.id));
    for (const [id, r] of this.remotes) if (!here.has(id)) this.remove(id, r);
    if (!client || !client.view) return;
    const time = client.drawTime();
    for (const player of present) {
      const pose = client.tracks.get(player.id)?.sample(time) ?? null;
      if (!pose) continue;
      const look = JSON.stringify(player.look ?? {});
      let r = this.remotes.get(player.id);
      if (!r) {
        const tag = document.createElement('div');
        tag.className = 'nametag';
        this.tags.append(tag);
        r = { walker: new WalkerActor(this.app, this.world, sanitizeHero({ look: player.look ?? {} }).look), look, vehicle: null, tag, pose };
        this.remotes.set(player.id, r);
      }
      if (r.look !== look) {
        r.look = look;
        r.walker.setLook(sanitizeHero({ look: player.look ?? {} }).look);
      }
      r.pose = pose;
      this.place(dt, r, pose);
      // The name tag, in the player's color, within range and in front of the camera.
      const color = playerColor(client.view, player.id);
      // Just above the head, or the roof of the vehicle.
      const head = pose.y + (pose.k === 'ride' ? (specs[pose.model as ModelId]?.height ?? 2) + 0.5 : 2.0);
      const near = Math.hypot(pose.x - eye.x, pose.y - eye.y, pose.z - eye.z) < presenceRules.tagRange;
      const screen = near ? this.project(pose.x, head, pose.z) : null;
      r.tag.hidden = !screen;
      if (screen) {
        if (r.tag.textContent !== player.name) r.tag.textContent = player.name;
        r.tag.style.borderColor = color;
        r.tag.style.transform = `translate(${Math.round(screen.x)}px, ${Math.round(screen.y)}px) translate(-50%, -100%)`;
      }
    }
  }

  private place(dt: number, r: Remote, p: NetPose) {
    if (p.k === 'foot') {
      this.dropVehicle(r);
      const hold: Hold | undefined = p.w ? { weapon: p.w, pitch: p.pitch, swing: -1, recoil: 0 } : undefined;
      r.walker.update(dt, walkerOf(p), true, hold);
      return;
    }
    if (!(p.model in specs)) {
      this.dropVehicle(r);
      r.walker.person.visible = false;
      return;
    }
    const model = p.model as ModelId;
    const key = `${model}-${(p.paint ?? -1).toString(16)}`;
    if (r.vehicle?.key !== key) {
      this.dropVehicle(r);
      r.vehicle = new RemoteVehicle(this.app, key, model, p.paint);
    }
    r.vehicle.update(dt, p);
    const spec = specs[model];
    const saddle = spec.kind === 'car' && spec.bike ? r.vehicle.saddle : null;
    if (saddle && spec.kind === 'car') r.walker.ride(dt, saddle, spec.style, p.speed, spec.wheelRadius);
    else r.walker.person.visible = false;
  }

  private dropVehicle(r: Remote) {
    r.vehicle?.destroy();
    r.vehicle = null;
  }

  private remove(id: string, r: Remote) {
    this.dropVehicle(r);
    r.walker.person.root.destroy();
    r.tag.remove();
    this.remotes.delete(id);
  }

  /** Everyone present, where they're drawn, in their colors: for the map. */
  markers(): PlayerMarker[] {
    const client = this.client();
    if (!client?.view) return [];
    const out: PlayerMarker[] = [];
    for (const player of client.view.players) {
      const pose = this.remotes.get(player.id)?.pose;
      if (pose) out.push({ id: player.id, name: player.name, color: playerColor(client.view, player.id), x: pose.x, y: pose.y, z: pose.z, yaw: pose.yaw });
    }
    return out;
  }

  /** Where player `id` was last drawn, if they're here. */
  poseOf(id: string): NetPose | null {
    return this.remotes.get(id)?.pose ?? null;
  }
}
