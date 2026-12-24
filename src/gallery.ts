// Dev-only gallery of the low-poly model library. Served by Vite at /gallery.html; not part
// of the production build. Query parameters:
//   ?only=rex|brachio|chestnut|plane&geometry=current|rich|maximum[&close][&count=12]
//   &shine=1       paint and glass as in the game; &close=1 the detailed body, on a car that has one
//   ?only=<name>   frame one item closely (a vehicle id, tree kind, prop kind, park kind, "people", "heroes", "headgear",
//                  "costumes" ("costumes1", "costumes2" for the other colorways), "jacks", "inflatables", "yard", "porch",
//                  "depot", "weapons" or "signs")
//   &angle=<deg>   fix the orbit angle instead of orbiting
//   &pitch=<deg>   camera elevation (default 22)
//   &view=eye      for vehicles: look forward from the driver's or pilot's eye
//   &look=<deg>    with view=eye: look up (or down, negative) from level
//   &seat=1        draw vehicles as from their own seat: without their glass (specs/58-seat-view.md)
//   &zoom=<n>      move the camera n times closer (default 1)
//   &rise=<m>      raise every wheel this far above rest, as if the suspension compressed
//                  ("full" for the spec's whole travel); the drawn wheel still stops at its bump limit
//   &bump=off      ignore the bump limit, to see where the tire would poke through the body
//   &steer=<deg>   turn the steered wheels (positive is left)
//   &gear=<0–1>    retractable gear: 1 down (default), 0 up
//   &flaps=<0–1>   flaps: 0 up (default), 1 full
//   &trees=close   draw trees with the fuller crowns close trees get on High
//   &eye=x,y,z&at=x,y,z[&fov=<deg>]   place the camera exactly (with only=heroHQ, for its interiors)
import {
  AppBase,
  AppOptions,
  CameraComponentSystem,
  Color,
  createGraphicsDevice,
  DEVICETYPE_WEBGL2,
  Entity,
  FILLMODE_FILL_WINDOW,
  LightComponentSystem,
  type RenderComponent,
  RenderComponentSystem,
  RESOLUTION_AUTO,
  SHADOW_PCF3_32F,
  Quat,
  Vec3,
} from 'playcanvas';
import { mountGeometry } from './geometry-gallery';
import { glowMaterial, lowPolyMaterial, meshEntity as plainMeshEntity, seatMaterial, toMesh, useCameraRelativeProjection, useCloudShadows, useSnow, useSurfaceDetail, vehicleMaterial } from './engine/meshes';
import { usePaintSky } from './engine/car-paint';
import { setSoft } from './engine/soft';
import { detailFor } from './gameplay/surface-detail';
import { closeCar } from './world/models/close-car';
import { boatModel } from './world/models/boats';
import { keepSnowOffGlass, shinePaint } from './world/models/glass';
import { dressCar } from './world/models/car-look';
import { finishes, readLook } from './gameplay/car-look';
import { seatInterior } from './world/models/interior';
import { cabYellow, emptyLoadout } from './gameplay/garage';
import { modelIds, seatTilt, specs, type CarSpec, type VehicleSpec } from './gameplay/vehicles';
import { heroIds } from './gameplay/heroes';
import type { Angles, Pose } from './gameplay/animation';
import { weaponIds } from './gameplay/weapons';
import { posedPerson } from './gameplay/skinning';
import { personJoints } from './world/models/types';
import { galleryLayout, overlapsLabel, type GalleryLabel } from './gallery-layout';
import { assemble, vertices } from './gallery-parts';
import { foldPoint } from './gameplay/gear';
import { MeshData, type Vec3 as V3 } from './world/lowpoly';
import {
  carModel,
  carParts,
  parkKinds,
  parkModel,
  personModel,
  heroLook,
  type PersonLook,
  propKinds,
  propModel,
  randomLook,
  treeKinds,
  treeModel,
  planeModel,
  vehicleModel,
  animalModel,
  dogKinds,
  monsterLook,
  scuttlerModel,
  slimeModel,
  swimmerModel,
  type AnimalKind,
} from './world/models';
import { horseKinds } from './world/models/animals';
import { dinoModel, dinoSpecies } from './world/models/dinosaurs';
import { weaponModel } from './world/models/weapons';
import { depotHarvestModel, halloweenPropMeshes } from './world/models/halloween-props';
import { heroHQAircraft, heroHQModel, heroHQRules } from './world/hero-hq';
import { paneMaterial } from './engine/hero-hq-render';
import { terrainLayout, unpackTerrain } from './world/map-pack';

// &shade=smooth|soft[&angle=<deg>]: try smoothing groups on every model. Faces meeting at less
// than `angle` (default 40°) share an averaged normal; "soft" goes only halfway there from flat.
const shadeParams = new URLSearchParams(location.search);
const shadeMode = shadeParams.get('shade');
const smoothAngle = Number(shadeParams.get('angle') ?? 40);
function smoothed(data: MeshData): MeshData {
  const out = new MeshData();
  out.positions.push(...data.positions);
  out.colors.push(...data.colors);
  const P = data.positions;
  const n = P.length / 9;
  const face: number[][] = [];
  const area: number[] = [];
  for (let t = 0; t < n; t++) {
    const o = t * 9;
    const ux = P[o + 3] - P[o], uy = P[o + 4] - P[o + 1], uz = P[o + 5] - P[o + 2];
    const vx = P[o + 6] - P[o], vy = P[o + 7] - P[o + 1], vz = P[o + 8] - P[o + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    const l = Math.hypot(cx, cy, cz) || 1;
    face.push([cx / l, cy / l, cz / l]);
    area.push(l);
  }
  const key = (i: number) => `${Math.round(P[i * 3] * 1000)},${Math.round(P[i * 3 + 1] * 1000)},${Math.round(P[i * 3 + 2] * 1000)}`;
  const at = new Map<string, number[]>();
  for (let v = 0; v < n * 3; v++) {
    const k = key(v);
    if (!at.has(k)) at.set(k, []);
    at.get(k)!.push(Math.floor(v / 3));
  }
  const cos = Math.cos((smoothAngle * Math.PI) / 180);
  for (let v = 0; v < n * 3; v++) {
    const f = face[Math.floor(v / 3)];
    let x = 0, y = 0, z = 0;
    for (const t of new Set(at.get(key(v)))) {
      const g = face[t];
      if (g[0] * f[0] + g[1] * f[1] + g[2] * f[2] < cos) continue;
      x += g[0] * area[t];
      y += g[1] * area[t];
      z += g[2] * area[t];
    }
    let l = Math.hypot(x, y, z) || 1;
    [x, y, z] = [x / l, y / l, z / l];
    if (shadeMode === 'soft') {
      [x, y, z] = [x + f[0], y + f[1], z + f[2]];
      l = Math.hypot(x, y, z) || 1;
      [x, y, z] = [x / l, y / l, z / l];
    }
    out.normals.push(x, y, z);
  }
  return out;
}
const meshEntity: typeof plainMeshEntity = (device, name, data, options) =>
  plainMeshEntity(device, name, shadeMode && data instanceof MeshData ? smoothed(data) : data, options);

interface Item {
  name: string;
  entity: Entity;
  center: V3;
  radius: number;
  top: number;
  width: number;
  depth: number;
}

function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function start() {
  const canvas = document.querySelector<HTMLCanvasElement>('#gallery')!;
  const params = new URLSearchParams(location.search);
  const only = params.get('only');
  const fixedAngle = params.get('angle');
  const pitch = (Number(params.get('pitch') ?? 22) * Math.PI) / 180;
  const eyeView = params.get('view') === 'eye';
  const seatView = params.get('seat') === '1';
  const zoom = Number(params.get('zoom') ?? 1) || 1;

  const device = await createGraphicsDevice(canvas, { deviceTypes: [DEVICETYPE_WEBGL2] });
  device.maxPixelRatio = Math.min(window.devicePixelRatio, 2);
  const app = new AppBase(canvas);
  const options = new AppOptions();
  options.graphicsDevice = device;
  options.componentSystems = [CameraComponentSystem, LightComponentSystem, RenderComponentSystem];
  app.init(options);
  app.setCanvasFillMode(FILLMODE_FILL_WINDOW);
  app.setCanvasResolution(RESOLUTION_AUTO);
  window.addEventListener('resize', () => app.resizeCanvas());
  // Vertex colors are authored in sRGB; let the shader linearize them before lighting.
  const material = lowPolyMaterial();
  material.vertexColorGamma = true;
  material.update();
  // The shared shaders still need the town's weather uniforms on a clear gallery day.
  useSnow(app);
  useCloudShadows(app);
  const detail = detailFor('high', params.get('shine') === '1');
  useSurfaceDetail(device, detail);
  const sky = new Color(0.72, 0.84, 0.86);
  setSoft(detail.soft, device);
  usePaintSky(device)(sky.r, sky.g, sky.b, 0);
  app.scene.ambientLight = new Color(0.62, 0.66, 0.68);

  const camera = new Entity('Camera');
  const huge = only === 'heroHQ';
  camera.addComponent('camera', { clearColor: sky, nearClip: huge ? 0.3 : 0.05, farClip: huge ? 12000 : 2000, fov: Number(params.get('fov') ?? 45) });
  app.root.addChild(camera);
  useCameraRelativeProjection(app, camera);
  const sun = new Entity('Sun');
  sun.addComponent('light', {
    type: 'directional',
    intensity: 1.35,
    color: new Color(1, 0.95, 0.85),
    castShadows: true,
    shadowType: SHADOW_PCF3_32F,
    shadowDistance: huge ? 1400 : only ? 120 : 400,
    shadowResolution: 2048,
    shadowBias: 0.2,
    normalOffsetBias: 0.05,
  });
  sun.setEulerAngles(50, 35, 0);
  app.root.addChild(sun);

  const g = huge ? 6000 : 600;
  // Under the real terrain when the tower stands on its site (&site).
  const gy = huge && params.has('site') ? -60 : 0;
  const ground = new MeshData().polygon(
    [
      [-g, gy, g],
      [g, gy, g],
      [g, gy, -g],
      [-g, gy, -g],
    ],
    0xc3cbab,
  );
  app.root.addChild(meshEntity(device, 'Ground', ground, { castShadows: false }));

  if (params.has('geometry') && mountGeometry(app, camera, params)) return;

  const items: Item[] = [];
  const stats: Record<string, number> = {};
  const add = (name: string, entity: Entity, mesh: MeshData | MeshData[]) => {
    const meshes = Array.isArray(mesh) ? mesh : [mesh];
    const min = [Infinity, Infinity, Infinity],
      max = [-Infinity, -Infinity, -Infinity];
    for (const m of meshes) {
      const b = m.bounds();
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], b.min[k]);
        max[k] = Math.max(max[k], b.max[k]);
      }
    }
    const center: V3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
    const radius = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2;
    items.push({ name, entity, center, radius, top: max[1], width: max[0] - min[0], depth: max[2] - min[2] });
    app.root.addChild(entity);
  };

  // Vehicles with wheels on their mounts and the propeller on its hub.
  for (const id of modelIds) {
    // Only the vehicle asked for, when it's one.
    if (only && only in specs && only !== id) continue;
    const spec: VehicleSpec = specs[id];
    const plainModel = vehicleModel(spec);
    // &close=1: the detailed body, on a vehicle that has one.
    const built = (params.get('close') === '1' && (spec.kind === 'car' ? closeCar(spec, spec.paint, plainModel) : spec.kind === 'boat' ? boatModel(spec, true) : planeModel(spec, undefined, true))) || plainModel;
    // &dress=41204-ZOOM: dressed at a garage, by its look's code (src/gameplay/car-look.ts).
    const look = readLook(params.get('dress'), spec);
    const model = look && spec.kind === 'car' ? dressCar(built, spec, look, params.get('close') === '1') : built;
    // &seat=1: drawn as from its own seat, without its glass (specs/58-seat-view.md#glass).
    if (seatView) keepSnowOffGlass(model);
    // &shine=1: paint and glass as in the game.
    if (params.get('shine') === '1') {
      keepSnowOffGlass(model);
      shinePaint(model);
    }
    const root = new Entity(id);
    const body = meshEntity(device, id + ' body', model.body);
    if (look?.finish) body.render!.meshInstances[0].setParameter('uFinish', finishes.indexOf(look.finish) + 1);
    root.addChild(body);
    const mounts = model.hiddenWheels ? [] : model.wheels;
    const wheelMesh = mounts.length ? toMesh(device, model.wheel) : null;
    const down = Math.min(1, Math.max(0, Number(params.get('gear') ?? 1)));
    mounts.forEach((w, i) => {
      const e = meshEntity(device, 'wheel', wheelMesh!);
      if (w.widthScale) e.setLocalScale(w.widthScale, 1, 1);
      const travel = 'travel' in spec ? spec.travel : 0;
      const asked = params.get('rise') === 'full' ? travel : Number(params.get('rise') ?? 0);
      const rise = params.get('bump') === 'off' ? asked : Math.min(asked, w.bump ?? Infinity);
      const leg = model.gear?.[i];
      const turn = leg ? new Quat().setFromAxisAngle(new Vec3(...leg.axis), (leg.angle * (1 - down) * 180) / Math.PI) : new Quat();
      const at: V3 = [w.position[0], w.position[1] + rise, w.position[2]];
      e.setLocalPosition(...(leg ? foldPoint(leg, at, down) : at));
      const steer = new Quat().setFromEulerAngles(0, w.steer ? Number(params.get('steer') ?? 0) : 0, 0);
      e.setLocalRotation(new Quat().mul2(turn, steer));
      root.addChild(e);
      if (leg) {
        const l = meshEntity(device, 'gear leg', leg.mesh);
        l.setLocalPosition(...leg.pivot);
        l.setLocalRotation(turn);
        root.addChild(l);
      }
    });
    // Flaps, lowered as far as &flaps says (specs/05-flight.md#flaps).
    const lowered = Math.min(1, Math.max(0, Number(params.get('flaps') ?? 0)));
    for (const flap of model.flaps ?? []) {
      const e = meshEntity(device, 'flap', flap.mesh);
      e.setLocalPosition(flap.hinge[0] + flap.slide[0] * lowered, flap.hinge[1] + flap.slide[1] * lowered, flap.hinge[2] + flap.slide[2] * lowered);
      e.setLocalRotation(new Quat().setFromAxisAngle(new Vec3(...flap.axis), (flap.angle * lowered * 180) / Math.PI));
      root.addChild(e);
    }
    const posed = new MeshData();
    let tris = 0;
    for (const part of assemble(model)) {
      if (part.name === 'effect') continue;
      tris += part.mesh.triangleCount;
      for (const point of vertices(part)) posed.positions.push(...point);
      if (['body', 'wheel', 'gear', 'flap'].includes(part.name)) continue;
      const e = meshEntity(device, part.name, part.mesh);
      e.setLocalPosition(...part.at);
      const pitch = part.name === 'ramp' && params.get('ramp') === 'open' ? model.ramp!.open : part.pitch;
      e.setLocalEulerAngles(pitch * 180 / Math.PI, part.name === 'sail' ? Number(params.get('sail') ?? 25) : 0, 0);
      root.addChild(e);
    }
    stats[id + ' body'] = model.body.triangleCount;
    stats[id + ' wheel'] = model.wheel.triangleCount;
    stats[id + ' total'] = tris;
    if (params.get('shine') === '1' && !seatView)
      for (const r of root.findComponents('render') as RenderComponent[]) for (const mi of r.meshInstances) if (mi.material === lowPolyMaterial()) mi.material = vehicleMaterial();
    if (seatView) {
      for (const r of root.findComponents('render') as RenderComponent[]) for (const mi of r.meshInstances) mi.material = seatMaterial();
      const inside = seatInterior(spec, model);
      if (inside) {
        root.addChild(meshEntity(device, id + ' interior', inside.body, { castShadows: false }));
        if (inside.lit.vertexCount) root.addChild(meshEntity(device, id + ' interior glow', inside.lit, { castShadows: false, receiveShadows: false, material: glowMaterial() }));
      }
    }
    add(id, root, posed);
  }

  // People: a few adults and children, and the superheroes in their suits.
  const random = seeded(42);
  const people = (name: string, looks: PersonLook[], spacing: number) => {
    const crowd = new Entity(name);
    const crowdMeshes: MeshData[] = [];
    looks.forEach((look, i) => {
      const person = personModel(look);
      const p = new Entity('person');
      const x = (i - (looks.length - 1) / 2) * spacing;
      p.setLocalPosition(x, 0, 0);
      // A mid-stride pose shows off the knees and elbows, the skin bent over them.
      const stride: Record<string, Angles> = { leftUpperArm: [18, 0, 0], leftForearm: [30, 0, 0], rightUpperArm: [-12, 0, 0], rightForearm: [15, 0, 0], leftThigh: [-15, 0, 0], rightThigh: [22, 0, 0], rightShin: [-35, 0, 0] };
      const pose = { bob: 0, joints: Object.fromEntries(personJoints.map((j) => [j, stride[j] ?? [0, 0, 0]])) } as Pose;
      const body = posedPerson(person, pose);
      p.addChild(meshEntity(device, 'body', body));
      const tris = body.triangleCount;
      const b = body.bounds();
      const box = new MeshData();
      box.positions.push(b.min[0] + x, b.min[1], b.min[2], b.max[0] + x, b.max[1], b.max[2]);
      crowdMeshes.push(box);
      stats[name + ' ' + i] = tris;
      crowd.addChild(p);
    });
    add(name, crowd, crowdMeshes);
  };
  people('people', Array.from({ length: 8 }, (_, i) => randomLook(random, i >= 5)), 0.9);
  people('heroes', heroIds.map((suit) => ({ ...heroLook, suit })), 1.4);
  // The weapons, one above another, pointing left.
  const rack = new MeshData();
  weaponIds.forEach((id, i) => rack.append(weaponModel(id), ([x, y, z]) => [z, y + 1.2 - i * 0.27, -x], ([x, y, z]) => [z, y, -x]));
  add('weapons', meshEntity(device, 'weapons', rack), rack);
  // Every hat and helmet, on an adult and a child.
  const bare: PersonLook = { ...heroLook, height: 1.75, beard: 'none', glasses: 'none', cap: 0x2f5f9e };
  people(
    'headgear',
    [
      { ...bare, hairStyle: 'cap' },
      { ...bare, hairStyle: 'beanie', cap: 0x5d8f37 },
      { ...bare, hairStyle: 'sunhat', cap: 0xebe6da },
      { ...bare, hairStyle: 'short', helmet: 'army', camo: 'woodland' },
      { ...bare, hairStyle: 'long', helmet: 'army', nvg: 'goggles' },
      { ...bare, height: 1.3, hairStyle: 'cap', cap: 0xb33a35 },
      { ...bare, height: 1.3, hairStyle: 'beanie', cap: 0xe6b532 },
    ],
    0.9,
  );

  // Halloween (specs/52-autumn.md#r4--halloween-night): every costume in each colorway with a candy bag, and the props.
  const kid: PersonLook = { ...heroLook, height: 1.3, build: 0.45, hairStyle: 'short', beard: 'none', glasses: 'none' };
  const costumeKinds = ['ghost', 'pumpkin', 'skeleton', 'witch', 'cat', 'vampire', 'superhero'] as const;
  const bagKinds = ['bucket', 'pillowcase', 'paper'] as const;
  for (const colorway of [0, 1, 2]) people(`costumes${colorway || ''}`, costumeKinds.map((costume, i) => ({ ...kid, costume, colorway: colorway, candyBag: bagKinds[(i + colorway) % 3] })), 0.75);
  {
    const groups: [string, string[]][] = [
      ['jacks', ['jack-0', 'jack-1', 'jack-2', 'jack-3']],
      ['inflatables', ['inflatable-ghost', 'inflatable-pumpkin', 'inflatable-cat']],
      ['yard', ['skeleton-sitting', 'skeleton-climbing', 'grave-rounded-1', 'grave-cross-0', 'grave-obelisk-1', 'grave-rounded-0', 'web-bush']],
      ['porch', ['web-cornerLeft', 'lights-porch', 'web-cornerRight']],
    ];
    for (const [name, keys] of groups) {
      const group = new Entity(name);
      const boxes: MeshData[] = [];
      let x = 0;
      for (const k of keys) {
        const parts = halloweenPropMeshes(k);
        const mesh = new MeshData().append(parts.body);
        if (parts.glow) mesh.append(parts.glow);
        const b = mesh.bounds();
        const w = b.max[0] - b.min[0];
        const e = meshEntity(device, k, mesh);
        // Corner webs hang at the porch roof's corners, as the porch lights do.
        e.setLocalPosition(k === 'web-cornerLeft' ? x - 1 : k === 'web-cornerRight' ? x - w - 1.6 : x - b.min[0], k.startsWith('web-corner') ? 2.66 : 0, k.startsWith('web-corner') ? -1.2 : 0);
        group.addChild(e);
        const box = new MeshData();
        box.positions.push(x, 0, b.min[2], x + w, b.max[1], b.max[2]);
        boxes.push(box);
        stats[k] = mesh.triangleCount;
        x += w + (name === 'jacks' ? 0.15 : 0.4);
      }
      add(name, group, boxes);
    }
    const depot = depotHarvestModel();
    const d = new MeshData().append(depot.body).append(depot.glow);
    stats.depot = d.triangleCount + depot.halos.triangleCount;
    add('depot', meshEntity(device, 'depot', d), d);
  }

  // Animals, dinosaurs and monsters: jointed models standing at rest, side by side.
  type Jointed = { name: string; mesh: MeshData; pivot: V3; parent: string | null };
  const jointed = (name: string, models: Jointed[][], spacing: number) => {
    const group = new Entity(name);
    const boxes: MeshData[] = [];
    models.forEach((parts, i) => {
      const x = (i - (models.length - 1) / 2) * spacing;
      const root = new Entity(name + i);
      root.setLocalPosition(x, 0, 0);
      const entities = new Map<string, Entity>();
      const at = (n: string): V3 => {
        const p = parts.find((q) => q.name === n)!;
        const base = p.parent ? at(p.parent) : ([0, 0, 0] as V3);
        return [base[0] + p.pivot[0], base[1] + p.pivot[1], base[2] + p.pivot[2]];
      };
      let tris = 0;
      for (const p of parts) {
        const e = meshEntity(device, p.name, p.mesh);
        e.setLocalPosition(...p.pivot);
        entities.set(p.name, e);
        tris += p.mesh.triangleCount;
        const b = p.mesh.bounds();
        const o = at(p.name);
        const box = new MeshData();
        box.positions.push(b.min[0] + o[0] + x, b.min[1] + o[1], b.min[2] + o[2], b.max[0] + o[0] + x, b.max[1] + o[1], b.max[2] + o[2]);
        boxes.push(box);
      }
      for (const p of parts) (p.parent ? entities.get(p.parent)! : root).addChild(entities.get(p.name)!);
      group.addChild(root);
      stats[`${name} ${i}`] = tris;
    });
    add(name, group, boxes);
  };
  const animal = (kind: AnimalKind): Jointed[] => Object.entries(animalModel(kind).parts).map(([n, p]) => ({ name: n, mesh: p.mesh, pivot: p.pivot, parent: p.parent }));
  jointed('dogs', dogKinds.map(animal), 1.6);
  jointed('deer', (['doe', 'buck', 'fawn', 'coyote', 'lion'] as AnimalKind[]).map(animal), 2.2);
  jointed('horses', horseKinds.slice(0, 4).map(animal), 3.2);
  people('zombies', [...[0, 1, 2, 3].map((v) => monsterLook('zombie', v)), monsterLook('runner', 0), monsterLook('brute', 0)], 1.1);
  // Slimes big and small, and the sea's.
  // The jobs' signs (specs/21-garage.md#signs), each on a car, and Gio's box on a scooter.
  const signs = new MeshData();
  ([['sedan', 'checker', cabYellow], ['maluch', 'taxi', undefined], ['pickup', 'pizza', undefined], ['sport', 'checker', cabYellow], ['scooter', 'pizza', 0xc9302a]] as const).forEach(([id, badge, paint], i) => {
    const spec = specs[id] as CarSpec, body = carModel(spec, paint).body;
    for (const part of [body, carParts(spec, { ...emptyLoadout(), badge }, body)]) signs.append(part, ([x, y, z]) => [x + (2 - i) * 2.6, y, z]);
  });
  add('signs', meshEntity(device, 'signs', signs), signs);
  const goo = new MeshData();
  [slimeModel(false), slimeModel(true), scuttlerModel(), swimmerModel()].forEach((g, i) => goo.append(g, ([x, y, z]) => [x + (1.5 - i) * 1.6, y, z]));
  add('slimes', meshEntity(device, 'slimes', goo), goo);
  for (const species of dinoSpecies) {
    const d = dinoModel(species);
    jointed(species, [d.parts.map((p) => ({ name: p.name, mesh: p.mesh, pivot: p.pivot, parent: p.parent }))], 1);
  }

  for (const kind of treeKinds) {
    const group = new Entity(kind);
    const meshes: MeshData[] = [];
    const spacing = { redwood: 14, oak: 13, bay: 11, eucalyptus: 12, bush: 2.6 }[kind];
    for (let v = 0; v < 4; v++) {
      const mesh = treeModel(kind, v, params.get('trees') === 'close');
      const e = meshEntity(device, kind + v, mesh);
      e.setLocalPosition((v - 1.5) * spacing, 0, 0);
      group.addChild(e);
      const b = mesh.bounds();
      const box = new MeshData();
      box.positions.push(b.min[0] + (v - 1.5) * spacing, b.min[1], b.min[2], b.max[0] + (v - 1.5) * spacing, b.max[1], b.max[2]);
      meshes.push(box);
      stats[`${kind} ${v}`] = mesh.triangleCount;
    }
    add(kind, group, meshes);
  }

  for (const kind of propKinds) {
    const mesh = propModel(kind);
    stats[kind] = mesh.triangleCount;
    add(kind, meshEntity(device, kind, mesh), mesh);
  }

  // Park equipment, each in a different variant's colors.
  parkKinds.forEach((kind, i) => {
    const mesh = parkModel(kind, i % 4);
    stats[kind] = mesh.triangleCount;
    add(kind, meshEntity(device, kind, mesh), mesh);
  });

  // Hero Headquarters (specs/53-hero-headquarters.md) on flat ground, with its F-16s and Apaches.
  // Only built when asked for: it's 533 m tall.
  if (huge) {
    const hq = new Entity('heroHQ');
    // &site: stand it on the real terrain round its site, with the legs where &legs=bearing:out,…
    // puts them (the site layout's footings), the ground under the podium cut flat.
    let groundAt = (_x: number, _z: number) => 0;
    let placements: { bearing: number; out: number }[] | undefined;
    if (params.has('site')) {
      const [json, packed] = await Promise.all(['/data/mill-valley.json', '/data/mill-valley.pack.bin'].map((u) => fetch(u).then((res) => res.arrayBuffer())));
      const map = JSON.parse(new TextDecoder().decode(json));
      const raw = new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
      const t = map.terrain;
      const heights = new Uint16Array(unpackTerrain(raw, terrainLayout(map)).buffer, 0, t.cols * t.rows);
      const site = heroHQRules.site;
      groundAt = (x, z) => {
        const fx = (x + site.x - t.minX) / t.cell,
          fz = (z + site.z - t.minZ) / t.cell;
        const c = Math.floor(fx),
          r = Math.floor(fz),
          u = fx - c,
          v = fz - r;
        const at = (cc: number, rr: number) => t.heightBase + heights[rr * t.cols + cc] * t.heightStep - site.plaza;
        return at(c, r) * (1 - u) * (1 - v) + at(c + 1, r) * u * (1 - v) + at(c, r + 1) * (1 - u) * v + at(c + 1, r + 1) * u * v;
      };
      placements = params
        .get('legs')
        ?.split(',')
        .map((s) => s.split(':').map(Number))
        .map(([bearing, out]) => ({ bearing, out }));
      const { x: px, z: pz } = heroHQRules.podium;
      const shown = (x: number, z: number) => (x > px[0] - 3 && x < px[1] + 3 && z > pz[0] - 3 && z < pz[1] + 3 ? Math.min(groundAt(x, z), -0.3) : groundAt(x, z));
      const patch = new MeshData();
      const R = 520,
        step = 5;
      for (let x = -R; x < R; x += step)
        for (let z = -R; z < R; z += step) {
          const y = (xx: number, zz: number): [number, number, number] => [xx, shown(xx, zz), zz];
          const h = (shown(x, z) + shown(x + step, z + step)) / 2;
          const color = h < -25 ? 0x9fae7c : h < -5 ? 0xa9b885 : h < 10 ? 0xb5c08e : 0xa2ad7a;
          patch.polygon([y(x, z + step), y(x + step, z + step), y(x + step, z), y(x, z)], color);
        }
      app.root.addChild(meshEntity(device, 'site terrain', patch, { castShadows: false }));
    }
    const { solid: outside, glass, inside } = heroHQModel(groundAt, placements);
    hq.addChild(meshEntity(device, 'heroHQ outside', outside));
    hq.addChild(meshEntity(device, 'heroHQ inside', inside));
    // Its panes, see-through.
    hq.addChild(meshEntity(device, 'heroHQ glass', glass, { material: paneMaterial(), castShadows: false }));
    const aircraft = heroHQAircraft();
    for (const [id, spots] of [
      ['f16', aircraft.f16],
      ['apache', aircraft.apache],
    ] as const)
      for (const spot of spots) {
        const model = vehicleModel(specs[id]);
        const rest = new MeshData();
        for (const part of assemble(model)) if (part.name !== 'effect') rest.append(part.mesh, (p) => [p[0] + part.at[0], p[1] + part.at[1], p[2] + part.at[2]]);
        const e = meshEntity(device, id, rest);
        e.setPosition(spot.x, spot.y, spot.z);
        e.setEulerAngles(0, (spot.yaw * 180) / Math.PI, 0);
        hq.addChild(e);
      }
    stats.heroHQ = outside.triangleCount;
    stats['heroHQ inside'] = inside.triangleCount;
    add('heroHQ', hq, outside);
  }

  // Lay everything out in rows, or show one item at the origin.
  const shown = only ? items.filter((i) => i.name === only) : items;
  for (const item of items) item.entity.enabled = shown.includes(item);
  const focus = new Vec3();
  let radius = 1;
  if (only && shown[0]) {
    const it = shown[0];
    focus.set(...it.center);
    radius = it.radius;
  } else {
    const { centers, width, depth } = galleryLayout(items, 180);
    items.forEach((item, i) => {
      const { x, z } = centers[i];
      item.entity.setPosition(x - item.center[0], 0, z - item.center[2]);
      item.center = [x, item.center[1], z];
    });
    focus.set(0, 2, depth / 2);
    // Leave room for the near corners when the camera looks along a diagonal.
    radius = Math.hypot(width, depth);
  }

  const labels = document.querySelector<HTMLDivElement>('#labels')!;
  const tags = shown.map((item) => {
    const span = document.createElement('span');
    span.textContent = item.name;
    labels.appendChild(span);
    return span;
  });

  const boxes = tags.map((tag) => ({ x: 0, y: 0, width: tag.offsetWidth, height: tag.offsetHeight }));
  const placed: GalleryLabel[] = [];
  Object.assign(window, { galleryStats: stats });
  let time = 0;
  const screen = new Vec3();
  app.on('update', (dt: number) => {
    time += dt;
    const angle = fixedAngle !== null ? (Number(fixedAngle) * Math.PI) / 180 : -0.6 + time * 0.12;
    const spec = only && only in specs ? specs[only as keyof typeof specs] : undefined;
    const eye = params.get('eye')?.split(',').map(Number),
      at = params.get('at')?.split(',').map(Number);
    if (eye?.length === 3 && at?.length === 3) {
      camera.setPosition(eye[0], eye[1], eye[2]);
      camera.lookAt(at[0], at[1], at[2]);
    } else if (eyeView && spec) {
      camera.camera!.fov = 60;
      // Level, as from the seat at rest (tipped down on a bike), or `&look=<deg>` up or down from there.
      camera.setPosition(...spec.eye);
      camera.setEulerAngles((seatTilt(spec) * 180) / Math.PI + Number(params.get('look') ?? 0), (Number(fixedAngle ?? 0) * 1) || 0, 0);
    } else {
      const distance = (only ? radius * 2.6 + 1.5 : radius) / zoom;
      camera.setPosition(
        focus.x + Math.sin(angle) * Math.cos(pitch) * distance,
        focus.y + Math.sin(pitch) * distance,
        focus.z - Math.cos(angle) * Math.cos(pitch) * distance,
      );
      camera.lookAt(focus);
    }
    placed.length = 0;
    shown.forEach((item, i) => {
      const top = new Vec3(item.center[0], item.top + 0.4, item.center[2]);
      camera.camera!.worldToScreen(top, screen);
      const box = boxes[i];
      box.x = screen.x;
      box.y = screen.y;
      const visible = screen.z > 0 && !eyeView && !placed.some((other) => overlapsLabel(box, other));
      if (visible) placed.push(box);
      tags[i].style.display = visible ? '' : 'none';
      tags[i].style.left = screen.x + 'px';
      tags[i].style.top = screen.y + 'px';
    });
    (window as unknown as { galleryFrames: number }).galleryFrames = ((window as unknown as { galleryFrames?: number }).galleryFrames ?? 0) + 1;
  });
  app.start();
}

void start();
