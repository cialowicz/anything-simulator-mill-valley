// Renders the Bolinas farm (specs/52-autumn.md#r6--the-bolinas-farm): the stand and its farmer,
// the patch's ribbed pumpkins (instanced, a draw per variety) among their vines, hay bales, the
// dirt lot's cars, the corn maze (stalks near, boxes beyond 150 m) with its stations, lookout and
// after-dark haunts, the visitors, and the hayride with its farmhand and riders.
import { type AppBase, BUFFER_DYNAMIC, Entity, Mat4, type Mesh, MeshInstance, Quat, Vec3, VertexBuffer, VertexFormat } from 'playcanvas';
import { MeshData } from '../world/lowpoly';
import type { MillValley } from '../world/map';
import { bolinasRules, pumpkinVarieties, type BolinasFarm, type MazeHaunt, type PumpkinVariety } from '../gameplay/bolinas-patch';
import { lotCars, type FarmVisitor, type Hayride } from '../gameplay/farm-visitors';
import { dollPose } from '../gameplay/ragdoll';
import type { Pose } from '../gameplay/animation';
import { specs } from '../gameplay/vehicles';
import {
  cornMazeMesh,
  farmStandMesh,
  hayBaleMesh,
  mazePropsMesh,
  placedMesh,
  pumpkinMesh,
  scarecrowMesh,
  smashedPumpkinMesh,
  vineRowsMesh,
} from '../world/farm-models';
import { tractorModel } from '../world/models/armor';
import { randomLook, type PersonLook } from '../world/models';
import type { QualityLevel } from '../settings';
import { lowPolyMaterial, toMesh } from './meshes';
import { PersonActor } from './actors';
import { personModelFor } from './person-models';

/** The hayride wagon's deck top over the ground, and its seats (wagon frame: +x right, -z ahead) and which way each faces. */
export const hayrideDeck = { top: 1.26, x: 1.05, z0: 0.3, z1: 4.2 };
export const hayrideSeats = [
  { x: -0.78, z: 1.6, yaw: Math.PI / 2 },
  { x: 0.78, z: 1.6, yaw: -Math.PI / 2 },
  { x: -0.78, z: 3.0, yaw: Math.PI / 2 },
  { x: 0.78, z: 3.0, yaw: -Math.PI / 2 },
];

/** The hayride: the farm tractor in green, its wagon with bales down both sides to sit on. */
function hayrideMesh(): MeshData {
  const model = tractorModel(specs.tractor, 0x3f7a3a);
  const m = new MeshData().append(model.body);
  for (const w of model.wheels) m.append(model.wheel, ([x, y, z]) => [x + w.position[0], y + w.position[1], z + w.position[2]]);
  for (const s of [-1, 1]) for (const z of [1.6, 3.0]) m.box(s * 0.78, hayrideDeck.top + 0.22, z, 0.5, 0.44, 1.25, { bottom: 0xb48c38, top: 0xe2c060 });
  return m;
}

/** The farm's people's looks: adults and kids in autumn layers, the same on every device. */
function visitorLook(i: number, child: boolean): PersonLook {
  let seed = 4411 + i * 97;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const look = randomLook(random, child);
  if (!child && i % 2 === 0) return { ...look, top: 'jacket', jacket: [0x8a5a2e, 0x3d5a3a, 0x5a3a4a, 0x2f4a6a][i % 4] };
  return look;
}

const farmerLook = (): PersonLook => ({ ...visitorLook(900, false), skin: 0xc89a78, hair: 0x9a9a96, shirt: 0xa8382a, top: 'long', pants: 0x34507a, shoes: 0x4a3020, hairStyle: 'sunhat', cap: 0xc8a860, height: 1.78, build: 0.65, beard: 'stubble', bag: 'none', glasses: 'none' });
const farmhandLook = (): PersonLook => ({ ...visitorLook(901, false), shirt: 0x5a7a4a, top: 'long', pants: 0x4a3a2a, hairStyle: 'cap', cap: 0x2f5a2a, height: 1.74, bag: 'none' });

/** The haunts' costumes: straw-hatted scarecrow-men and ghouls. */
function hauntLook(id: number, kind: MazeHaunt['kind']): PersonLook {
  const base = visitorLook(950 + id, false);
  if (kind === 'scarecrow') return { ...base, skin: 0xb99658, hair: 0xd8b454, hairStyle: 'sunhat', cap: 0x7b5c30, shirt: id % 4 ? 0xb53a28 : 0x7a5a2a, top: 'long', pants: 0x35537a, shoes: 0x3a2a1a, height: 1.86, build: 0.3, beard: 'none', glasses: 'none', bag: 'none' };
  return { ...base, skin: 0x8fa58a, costume: (['skeleton', 'vampire', 'ghost'] as const)[Math.floor(id / 2) % 3], height: 1.8, bag: 'none', glasses: 'none' };
}

/** Arms forward round a pumpkin held at the chest. */
function carryPose(pose: Pose): Pose {
  const joints = { ...pose.joints };
  joints.leftUpperArm = [52, 0, 14];
  joints.rightUpperArm = [52, 0, -14];
  joints.leftForearm = [48, 0, 0];
  joints.rightForearm = [48, 0, 0];
  return { ...pose, joints };
}

/** Every pumpkin in one instanced draw per variety (and one per variety for the smashed). */
class PumpkinCloud {
  private readonly parts: { instance: MeshInstance; buffer: VertexBuffer; data: Float32Array; count: number }[] = [];
  private readonly capacity = 220;
  private readonly m = new Mat4();
  private readonly q = new Quat();
  private readonly v = new Vec3();
  private readonly s = new Vec3();

  constructor(app: AppBase, root: Entity, meshes: Mesh[]) {
    const device = app.graphicsDevice;
    const format = VertexFormat.getDefaultInstancingFormat(device);
    const entity = new Entity('Pumpkins');
    for (const smashed of [false, true])
      for (const v of pumpkinVarieties) {
        const mesh = toMesh(device, smashed ? smashedPumpkinMesh(v) : pumpkinMesh(v));
        meshes.push(mesh);
        const buffer = new VertexBuffer(device, format, this.capacity, { usage: BUFFER_DYNAMIC });
        const instance = new MeshInstance(mesh, lowPolyMaterial());
        instance.setInstancing(buffer);
        instance.cull = false;
        instance.instancingCount = 0;
        this.parts.push({ instance, buffer, data: new Float32Array(this.capacity * 16), count: 0 });
      }
    entity.addComponent('render', { meshInstances: this.parts.map((p) => p.instance), castShadows: true, receiveShadows: true });
    root.addChild(entity);
  }

  begin() {
    for (const p of this.parts) p.count = 0;
  }

  add(variety: PumpkinVariety, smashed: boolean, x: number, y: number, z: number, radius: number, yaw: number, tumble = 0) {
    const part = this.parts[(smashed ? pumpkinVarieties.length : 0) + pumpkinVarieties.indexOf(variety)];
    if (!part || part.count >= this.capacity) return;
    this.q.setFromEulerAngles(tumble * 57, (yaw * 180) / Math.PI, tumble * 31);
    const r = smashed ? radius * 1.1 : radius;
    this.m.setTRS(this.v.set(x, y, z), this.q, this.s.set(r, smashed ? radius : r, r));
    part.data.set(this.m.data, part.count * 16);
    part.count++;
  }

  end() {
    for (const p of this.parts) {
      if (p.count) p.buffer.setData(p.data);
      p.instance.instancingCount = p.count;
      p.instance.visible = p.count > 0;
    }
  }
}

export interface FarmView {
  dt: number;
  eye: { x: number; y: number; z: number };
  farm: BolinasFarm;
  visitors: readonly FarmVisitor[];
  /** The hayride while the farm's open, or null (parked, nobody on it). */
  hayride: Hayride;
  hayrideRunning: boolean;
  haunts: readonly MazeHaunt[] | null;
  quality: QualityLevel;
  /** The player is near the farmer (he looks up and talks). */
  farmerTalk: boolean;
}

export class BolinasRenderer {
  private readonly root: Entity;
  private readonly mat;
  private built = false;
  private meshes: Mesh[] = [];
  private pumpkins: PumpkinCloud | null = null;
  private mazeNear: Entity | null = null;
  private mazeFar: Entity | null = null;
  private hayride: Entity | null = null;
  private farmer: PersonActor | null = null;
  private farmhand: PersonActor | null = null;
  private readonly people = new Map<number, PersonActor>();
  private readonly haunts = new Map<number, PersonActor>();
  private readonly turn = new Quat();

  constructor(
    private readonly app: AppBase,
    private readonly world: MillValley,
  ) {
    this.root = new Entity('bolinas-farm');
    this.root.enabled = false;
    app.root.addChild(this.root);
    this.mat = lowPolyMaterial();
  }

  private addStatic(name: string, data: MeshData, castShadows = true) {
    const mesh = toMesh(this.app.graphicsDevice, data);
    this.meshes.push(mesh);
    const e = new Entity(name);
    e.addComponent('render', { meshInstances: [new MeshInstance(mesh, this.mat)], castShadows, receiveShadows: true });
    this.root.addChild(e);
    return e;
  }

  private build(farm: BolinasFarm) {
    this.built = true;
    const ground = (x: number, z: number) => this.world.terrain.heightAt(x, z);
    const still = new MeshData();
    still.append(placedMesh(farmStandMesh(), farm.stand.x, farm.stand.y, farm.stand.z));
    still.append(placedMesh(scarecrowMesh(), farm.scarecrow.x, farm.scarecrow.y, farm.scarecrow.z, Math.PI / 2 + 0.3));
    const bale = hayBaleMesh();
    for (const b of farm.hayBales) still.append(placedMesh(bale, b.x, b.y, b.z, b.yaw + Math.PI / 2));
    // The dirt lot and its six cars.
    const lot = farmLot();
    // Packed dirt laid over the ground in 2 m squares, so it follows the slope.
    const nx = Math.ceil(lot.w / 2),
      nz = Math.ceil(lot.d / 2);
    const corner = (i: number, k: number): [number, number, number] => {
      const x = lot.x - lot.w / 2 + (lot.w * i) / nx,
        z = lot.z - lot.d / 2 + (lot.d * k) / nz;
      return [x, ground(x, z) + 0.05, z];
    };
    for (let i = 0; i < nx; i++)
      for (let k = 0; k < nz; k++) {
        const shadeOf = 0x8e7048 + (((i * 7 + k * 3) % 3) - 1) * 0x060402;
        still.polygon([corner(i, k), corner(i, k + 1), corner(i + 1, k + 1), corner(i + 1, k)], shadeOf);
      }
    this.addStatic('bolinas-farm-still', still);
    this.addStatic('bolinas-vines', vineRowsMesh(ground), false);
    this.addStatic('bolinas-maze-props', mazePropsMesh(farm.maze, ground));
    this.mazeNear = this.addStatic('bolinas-corn-maze', cornMazeMesh(farm.maze, ground, 'near'));
    this.mazeFar = this.addStatic('bolinas-corn-maze-far', cornMazeMesh(farm.maze, ground, 'far'), false);
    this.pumpkins = new PumpkinCloud(this.app, this.root, this.meshes);
    this.hayride = this.addStatic('bolinas-hayride', hayrideMesh());
    this.farmer = new PersonActor(this.app, 'farm-farmer', personModelFor('farm-farmer', farmerLook()));
    this.farmer.root.reparent(this.root);
    this.farmhand = new PersonActor(this.app, 'farm-farmhand', personModelFor('farm-farmhand', farmhandLook()));
    this.farmhand.root.reparent(this.root);
  }

  /** The hayride's pose in the world (on the ground, pitched along it). */
  private placeHayride(ride: Hayride) {
    const e = this.hayride!;
    const p = ride.pose();
    const g = (x: number, z: number) => this.world.terrain.heightAt(x, z);
    const fx = -Math.sin(p.yaw),
      fz = -Math.cos(p.yaw);
    const front = g(p.x + fx * 3, p.z + fz * 3),
      back = g(p.x - fx * 3, p.z - fz * 3);
    const pitch = Math.atan2(front - back, 6);
    e.setPosition(p.x, Math.min(front, back, g(p.x, p.z)) + (Math.abs(front - back) > 0.05 ? Math.abs(front - back) / 2 : 0), p.z);
    e.setEulerAngles((pitch * 180) / Math.PI, (p.yaw * 180) / Math.PI, 0);
  }

  /** A point in the hayride's frame, in the world. */
  hayridePoint(x: number, y: number, z: number) {
    const out = new Vec3();
    this.hayride?.getWorldTransform().transformPoint(new Vec3(x, y, z), out);
    return out;
  }

  update(season: string, view: FarmView | null) {
    if (season !== 'autumn' || !view) {
      this.root.enabled = false;
      return;
    }
    const { farm, eye, dt } = view;
    if (!this.built) this.build(farm);
    const far = Math.hypot(eye.x - farm.stand.x, eye.z - farm.stand.z);
    this.root.enabled = far < 2500;
    if (!this.root.enabled) return;
    // The maze's stalks close up, plain boxes beyond 150 m.
    const m = farm.maze;
    const mx = Math.max(m.x0, Math.min(m.x0 + m.cols * m.cellSize, eye.x)),
      mz = Math.max(m.z0, Math.min(m.z0 + m.rows * m.cellSize, eye.z));
    const nearMaze = Math.hypot(eye.x - mx, eye.z - mz) < 150;
    this.mazeNear!.enabled = nearMaze;
    this.mazeFar!.enabled = !nearMaze;

    this.placeHayride(view.hayride);
    const close = far < 300;

    // People: drawn within a few hundred meters.
    const seen = new Set<number>();
    const pumpkins = this.pumpkins!;
    pumpkins.begin();
    for (const p of farm.pumpkins) {
      if (p.launched || !p.smashed) pumpkins.add(p.variety, false, p.x, p.y, p.z, p.radius, p.yaw, p.launched ? p.x * 0.3 : 0);
      else pumpkins.add(p.variety, true, p.x, p.y - p.radius * 0.85, p.z, p.radius, p.yaw);
    }
    if (close) {
      for (const v of view.visitors) {
        seen.add(v.id);
        let actor = this.people.get(v.id);
        if (!actor) {
          const key = `farm-${v.child ? 'kid' : 'adult'}-${v.look % 16}`;
          actor = new PersonActor(this.app, key, personModelFor(key, visitorLook(v.look % 16, v.child)));
          actor.root.reparent(this.root);
          this.people.set(v.id, actor);
        }
        actor.visible = true;
        const height = v.child ? 1.3 : 1.72;
        if (v.doll) {
          actor.apply(actor.animator.update(dt, { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height, ragdoll: dollPose(v.doll) }));
          actor.doll(v.doll);
          continue;
        }
        if (v.state === 'ride') {
          const s = hayrideSeats[v.seat % hayrideSeats.length];
          const at = this.hayridePoint(s.x, hayrideDeck.top + 0.44, s.z);
          actor.apply(actor.animator.update(dt, { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height, sitting: true, gesture: v.id % 3 === 0 ? 'wave' : undefined }));
          this.turn.copy(this.hayride!.getRotation()).mul(new Quat().setFromEulerAngles(0, (s.yaw * 180) / Math.PI, 0));
          actor.sit(at, this.turn);
          continue;
        }
        const crouch = v.state === 'pick' || v.state === 'load';
        let pose = actor.animator.update(dt, {
          forward: v.speed,
          side: 0,
          airborne: false,
          vy: 0,
          swimming: false,
          height,
          yaw: v.yaw,
          crouch: crouch ? 0.8 : 0,
          gesture: v.state === 'play' ? (v.id % 2 ? 'cheer' : 'wave') : v.state === 'browse' && v.id % 3 === 0 ? 'point' : undefined,
        });
        if (v.carrying) pose = carryPose(pose);
        actor.apply(pose);
        actor.stand(v.x, v.y + v.perch + (v.state === 'play' ? Math.max(0, Math.sin(v.timer * 5 + v.id)) * 0.25 : 0), v.z, v.yaw);
        if (v.carrying) {
          const fx = -Math.sin(v.yaw),
            fz = -Math.cos(v.yaw);
          pumpkins.add(v.carrying, false, v.x + fx * 0.42, v.y + height * 0.62, v.z + fz * 0.42, v.carrySize, v.yaw);
        }
      }
    }
    pumpkins.end();
    for (const [id, actor] of this.people) {
      if (!seen.has(id)) {
        actor.root.destroy();
        this.people.delete(id);
      }
    }

    // The farmer behind his counter, and the farmhand at the hayride's wheel.
    const f = bolinasRules.farmer;
    this.farmer!.visible = close;
    if (close) {
      this.farmer!.apply(this.farmer!.animator.update(dt, { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: 1.78, yaw: f.yaw, gesture: view.farmerTalk ? 'talk' : undefined }));
      this.farmer!.stand(f.x, this.world.terrain.heightAt(f.x, f.z), f.z, f.yaw);
    }
    this.farmhand!.visible = close && view.hayrideRunning;
    if (close && view.hayrideRunning) {
      this.farmhand!.apply(this.farmhand!.animator.update(dt, { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: 1.74, sitting: true }));
      this.farmhand!.sit(this.hayridePoint(0, 1.36, -1.12), this.hayride!.getRotation());
    }

    // The haunts in their alcoves after dark.
    const shown = new Set<number>();
    if (view.haunts && close) {
      for (const h of view.haunts) {
        shown.add(h.id);
        let actor = this.haunts.get(h.id);
        if (!actor) {
          const key = `farm-haunt-${h.id}`;
          actor = new PersonActor(this.app, key, personModelFor(key, hauntLook(h.id, h.kind)));
          actor.root.reparent(this.root);
          this.haunts.set(h.id, actor);
        }
        actor.visible = true;
        const lunging = h.state === 'lunge' || h.state === 'hold';
        let pose = actor.animator.update(dt, { forward: h.speed, side: 0, airborne: false, vy: 0, swimming: false, height: 1.84, yaw: h.yaw, gesture: lunging ? 'handsUp' : undefined, monster: lunging ? 'zombie' : undefined });
        if (h.state === 'wait') pose = { ...pose, joints: { ...pose.joints, head: [12, 0, 18] } };
        actor.apply(pose);
        actor.stand(h.x, this.world.terrain.heightAt(h.x, h.z), h.z, h.yaw);
      }
    }
    for (const [id, actor] of this.haunts) if (!shown.has(id)) actor.visible = false;
  }

  destroy() {
    this.root.destroy();
    for (const m of this.meshes) m.destroy();
    this.mat.destroy();
  }
}

/** The dirt lot under the six cars. */
export function farmLot() {
  const cars = lotCars();
  const x0 = cars[0].x - 2.2,
    x1 = cars[cars.length - 1].x + 2.2;
  return { x: (x0 + x1) / 2, z: cars[0].z + 0.8, w: x1 - x0, d: 9 };
}
