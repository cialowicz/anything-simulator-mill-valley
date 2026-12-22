import { BLEND_NORMAL, Entity, type AppBase, type Mesh, type StandardMaterial } from 'playcanvas';
import { formulaModel, formulaChassis, formulaMounts, formulaPanels, formulaRim, formulaWheel, rainLens } from '../world/models/formula';
import { seatedDriver } from '../world/models/racing-gear';
import { cached } from './actors';
import { lampHalo } from '../world/building-mesh';
import { MeshData } from '../world/lowpoly';
import type { Driver, Location } from '../gameplay/formula';
import { widthAt, type Profile } from '../world/ridge-profile';
import { RivalCues } from '../gameplay/formula-effects';
import { showCues, type FormulaEffects } from './formula-effects';
import type { Car } from '../physics/car';
import { glowMaterial, haloMaterial, letGoOfCopy, lowPolyMaterial, meshEntity, toMesh } from './meshes';

// The preview projects the very same triangles without opening another WebGL context.
export function preview(canvas: HTMLCanvasElement, paint: number, view: number, gear = { helmet: paint, suit: paint }) {
  const { body, wheel, wheels } = formulaModel(paint);
  for (const w of wheels) body.append(wheel, ([x, y, z]) => [w.x + x * w.width, w.y + y, w.z + z]);
  body.append(seatedDriver(gear.helmet, gear.suit));
  projectPreview(canvas, body, [-0.72, 0, 1.29][view], [0.27, 0.085, 0.185][view], [0.174, 0.189, 0.23][view] * canvas.width, .47, -.235);
}

export function projectPreview(canvas: HTMLCanvasElement, body: MeshData, angle: number, tilt: number, scale: number, centerY: number, centerZ = 0) {
  const ctx = canvas.getContext('2d')!;
  const { width, height } = canvas;
  const image = ctx.createImageData(width, height),
    pixels = image.data;
  const depth = new Float32Array(width * height).fill(-Infinity);
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const ct = Math.cos(tilt),
    st = Math.sin(tilt);
  const project = (i: number) => {
    const x = body.positions[i],
      y = body.positions[i + 1] - centerY,
      z = body.positions[i + 2] - centerZ;
    const d = -c * x + s * z;
    return { x: width / 2 + (s * x + c * z) * scale, y: height / 2 - (ct * y - st * d) * scale, z: ct * d + st * y };
  };
  for (let i = 0; i < body.positions.length; i += 9) {
    const a = project(i),
      b = project(i + 3),
      q = project(i + 6);
    const det = (b.x - a.x) * (q.y - a.y) - (q.x - a.x) * (b.y - a.y);
    if (det >= 0) continue;
    const light = 0.79 + 0.27 * body.normals[i + 1] - 0.1 * body.normals[i] - 0.08 * body.normals[i + 2];
    const left = Math.max(0, Math.ceil(Math.min(a.x, b.x, q.x))),
      right = Math.min(width - 1, Math.max(a.x, b.x, q.x));
    for (let y = Math.max(0, Math.ceil(Math.min(a.y, b.y, q.y))); y <= Math.min(height - 1, Math.max(a.y, b.y, q.y)); y++) {
      for (let x = left; x <= right; x++) {
        const u = ((x - a.x) * (q.y - a.y) - (y - a.y) * (q.x - a.x)) / det;
        const v = ((y - a.y) * (b.x - a.x) - (x - a.x) * (b.y - a.y)) / det;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const z = a.z + u * (b.z - a.z) + v * (q.z - a.z),
          k = y * width + x;
        if (z <= depth[k]) continue;
        depth[k] = z;
        for (let j = 0; j < 3; j++) pixels[k * 4 + j] = body.colors[(i / 3) * 4 + j] * light;
        pixels[k * 4 + 3] = 255;
      }
    }
  }
  ctx.putImageData(image, 0, 0);
}

// Mesh instances own the buffers. Once the last car leaves render range
// PlayCanvas releases them, so rebuild on demand when the field returns.
export class FormulaMeshes {
  private chassis?: Mesh;
  private wheels = new Map<number, Mesh>();

  get(app: AppBase, paint: number) {
    const device = app.graphicsDevice;
    if (!this.chassis?.refCount) {
      this.chassis = toMesh(device, formulaChassis());
      letGoOfCopy(this.chassis);
    }
    const rim = formulaRim(paint);
    let wheel = this.wheels.get(rim);
    if (!wheel?.refCount) {
      wheel = toMesh(device, formulaWheel(rim));
      letGoOfCopy(wheel);
      this.wheels.set(rim, wheel);
    }
    return { chassis: this.chassis, wheel };
  }
}

// One shared lens and halo mesh for the whole field, including free-drive cars.
// Only allocate an attachment the first time the lamp actually flashes.
const lamps = new WeakMap<Entity, Entity>();
export function setFormulaLight(app: AppBase, root: Entity, on: boolean) {
  let lamp = lamps.get(root);
  if (!lamp && on) {
    const options = { castShadows: false, receiveShadows: false };
    lamp = meshEntity(app.graphicsDevice, 'Formula rain light', cached(app, 'formula:rain', () =>
      new MeshData().box(0, 0, 0, rainLens.width, rainLens.height, 0.006, 0xff2618)),
      { ...options, material: glowMaterial() });
    const halo = cached(app, 'formula:rain-halo', () => {
      const m = new MeshData();
      lampHalo(m, 0, 0, 0.022, 0.35, 0xff1808);
      return m;
    });
    lamp.addChild(meshEntity(app.graphicsDevice, 'Rain light halo', halo, { ...options, material: haloMaterial() }));
    lamp.setLocalPosition(0, rainLens.y, rainLens.z + 0.009);
    root.addChild(lamp);
    lamps.set(root, lamp);
  }
  if (lamp) lamp.enabled = on;
}

// One detachable driver per occupied seat. Changes leave the rig, physics,
// wheels and car paint intact. At most six by six meshes per device.
const drivers = new WeakMap<AppBase, Map<string, Mesh>>();
const occupants = new WeakMap<Entity, Entity>();
export function dressDriver(app: AppBase, root: Entity, gear: { helmet: number; suit: number } | null, cockpit = false, faded?: StandardMaterial) {
  const current = occupants.get(root);
  const name = gear && 'Driver ' + gear.helmet + '/' + gear.suit;
  if (current && current.name !== name) {
    current.destroy();
    occupants.delete(root);
  }
  if (!gear || !name) return;
  if (current?.name === name) {
    current.enabled = !cockpit;
    return;
  }
  let cache = drivers.get(app);
  if (!cache) drivers.set(app, cache = new Map());
  let mesh = cache.get(name);
  if (!mesh?.refCount) {
    mesh = toMesh(app.graphicsDevice, seatedDriver(gear.helmet, gear.suit));
    letGoOfCopy(mesh);
    cache.set(name, mesh);
  }
  const driver = meshEntity(app.graphicsDevice, name, mesh, { material: faded });
  driver.enabled = !cockpit;
  occupants.set(root, driver);
  root.addChild(driver);
}

const deg = 180 / Math.PI;
export class FormulaActor {
  root = new Entity('Formula 88');
  private wheels: Entity[] = [];
  private faded?: StandardMaterial;
  private spin = 0;
  private ghost = false;
  private cues?: RivalCues;
  private reset = -1;
  private hit = 0;
  private grade = 0;
  private paved = false;
  constructor(
    private readonly app: AppBase,
    readonly key: string,
    d: Driver,
    meshes: FormulaMeshes,
  ) {
    const { chassis, wheel } = meshes.get(app, d.paint);
    const device = app.graphicsDevice;
    this.root.addChild(meshEntity(device, 'Monocoque', chassis));
    this.root.addChild(meshEntity(device, 'Livery', formulaPanels(d.paint, d.number), { letGo: true }));
    for (const w of formulaMounts) {
      const e = meshEntity(device, 'Slick', wheel);
      e.setLocalScale(w.width, 1, 1);
      e.setLocalPosition(w.x, w.y, w.z);
      this.root.addChild(e);
      this.wheels.push(e);
    }
    app.root.addChild(this.root);
  }
  destroy() {
    this.root.destroy();
    this.faded?.destroy();
  }
  dress(gear: { helmet: number; suit: number }, cockpit: boolean) {
    dressDriver(this.app, this.root, gear, cockpit, this.ghost ? this.faded : undefined);
  }
  drawGhost(p: Location, lap: Profile, car: Car) {
    if (!this.faded) {
      this.dress({ helmet: 0, suit: 0 }, false);
      this.root.name = 'Formula practice ghost';
      this.faded = lowPolyMaterial().clone() as StandardMaterial;
      this.faded.blendType = BLEND_NORMAL;
      this.faded.depthWrite = false;
      this.faded.diffuse.set(0.3, 0.82, 1);
      this.faded.emissive.set(0.14, 0.67, 1);
      for (const child of this.root.children) {
        const render = (child as Entity).render!;
        render.castShadows = false;
        render.meshInstances[0].material = this.faded;
      }
    }
    const b = car.body.position;
    const distance = Math.hypot(p.x - b.x, p.z - b.z);
    this.root.enabled = distance < 600;
    if (!this.root.enabled) return;
    const alpha = 0.05 + 0.29 * Math.min(1, distance / 7);
    if (this.faded.opacity !== alpha) {
      this.faded.opacity = alpha;
      this.faded.update();
    }
    const grade = lap.project(p.x, p.z)?.grade ?? 0;
    this.root.setPosition(p.x, p.y - car.cgHeight, p.z);
    this.root.setEulerAngles(Math.atan(grade) * deg, p.yaw * deg, 0);
  }
  /** Its sparks and flames. Returns the size, 0-1, of a bang out of its exhaust. */
  effects(pool: FormulaEffects | undefined, d: Driver, dt: number, car: Car | null, compression: number) {
    if (!pool || d.protected || d.out || d.finish) {
      this.cues?.reset();
      return 0;
    }
    const cues = this.cues ??= new RivalCues();
    const hit = d.impacts?.at(-1)?.sequence ?? this.hit;
    if (this.reset !== d.reset || hit !== this.hit) cues.reset();
    this.reset = d.reset;
    this.hit = hit;
    if (car) cues.update(dt, car.speed, car.controls.brake, car.controls.throttle * car.power, compression);
    else cues.observe(dt, d.x, d.z, d.speed, this.grade, this.paved);
    showCues(pool, this.root, car?.speed ?? d.speed, cues, dt);
    return cues.bark;
  }

  draw(d: Driver, lap: Profile, dt: number, car: Car | null, overlap: boolean, networked: boolean) {
    if (overlap !== this.ghost) {
      this.ghost = overlap;
      if (overlap && !this.faded) {
        this.faded = lowPolyMaterial().clone() as StandardMaterial;
        this.faded.blendType = BLEND_NORMAL;
        this.faded.opacity = 0.24;
        this.faded.depthWrite = false;
        this.faded.update();
      }
      for (const e of this.root.children) {
        if (e !== lamps.get(this.root)) (e as Entity).render!.meshInstances[0].material = overlap ? this.faded! : lowPolyMaterial();
      }
    }
    if (car) {
      const b = car.body,
        p = b.position.addScaled(b.up, -car.cgHeight),
        q = b.orientation;
      this.root.setPosition(p.x, p.y, p.z);
      this.root.setRotation(q.x, q.y, q.z, q.w);
      this.wheels.forEach((e, i) => {
        const w = car.wheels[i];
        e.setLocalPosition(w.rest.x, w.radius + w.compression, w.rest.z);
        e.setLocalEulerAngles(-w.spin * deg, -w.steer * deg, 0);
      });
    } else {
      const p = lap.project(d.x, d.z);
      this.grade = p?.grade ?? 0;
      this.paved = !!p && Math.abs(p.d) <= widthAt(p.s) && Math.abs(p.y - d.y) < 1;
      const x = this.root.getPosition(),
        // A local rival already moves every physics tick. Lagging behind that pose
        // by even 50 ms would put its visible rear wing inside the chasing car.
        blend = !networked || Math.hypot(x.x - d.x, x.z - d.z) > 18 ? 1 : 1 - Math.exp(-dt * 21);
      this.root.setPosition(x.x + (d.x - x.x) * blend, x.y + ((p?.y ?? d.y) - x.y) * blend, x.z + (d.z - x.z) * blend);
      this.root.setEulerAngles(Math.atan(p?.grade ?? 0) * deg, d.yaw * deg, 0);
      this.spin = (this.spin - (d.speed * dt) / 0.33) % (2 * Math.PI);
      for (const w of this.wheels) w.setLocalEulerAngles(this.spin * deg, 0, 0);
    }
  }
}
