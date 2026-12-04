// Dev-only gallery of the low-poly model library. Served by Vite at /gallery.html; not part
// of the production build. Query parameters:
//   ?only=<name>   frame one item closely (a vehicle id, tree kind, prop kind, park kind, or "people")
//   &angle=<deg>   fix the orbit angle instead of orbiting
//   &pitch=<deg>   camera elevation (default 22)
//   &view=eye      for vehicles: look forward from the driver's or pilot's eye
//   &zoom=<n>      move the camera n times closer (default 1)
//   &rise=<m>      raise every wheel this far above rest, as if the suspension compressed
//                  ("full" for the spec's whole travel); the drawn wheel still stops at its bump limit
//   &bump=off      ignore the bump limit, to see where the tire would poke through the body
//   &steer=<deg>   turn the steered wheels (positive is left)
//   &gear=<0–1>    retractable gear: 1 down (default), 0 up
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
  RenderComponentSystem,
  RESOLUTION_AUTO,
  SHADOW_PCF3_32F,
  Quat,
  Vec3,
} from 'playcanvas';
import { lowPolyMaterial, meshEntity, toMesh, useCameraRelativeProjection, useSurfaceDetail } from './engine/meshes';
import { modelIds, specs, type VehicleSpec } from './gameplay/vehicles';
import { heroIds } from './gameplay/heroes';
import { foldPoint } from './gameplay/gear';
import { MeshData, type Vec3 as V3 } from './world/lowpoly';
import {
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
  vehicleModel,
} from './world/models';

interface Item {
  name: string;
  entity: Entity;
  center: V3;
  radius: number;
  top: number;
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
  // The shared material reads the noise texture for its snow: bind it, with no surface detail.
  useSurfaceDetail(device, false);
  const sky = new Color(0.72, 0.84, 0.86);
  app.scene.ambientLight = new Color(0.62, 0.66, 0.68);

  const camera = new Entity('Camera');
  camera.addComponent('camera', { clearColor: sky, nearClip: 0.05, farClip: 2000, fov: 45 });
  app.root.addChild(camera);
  useCameraRelativeProjection(app, camera);
  const sun = new Entity('Sun');
  sun.addComponent('light', {
    type: 'directional',
    intensity: 1.35,
    color: new Color(1, 0.95, 0.85),
    castShadows: true,
    shadowType: SHADOW_PCF3_32F,
    shadowDistance: only ? 120 : 400,
    shadowResolution: 2048,
    shadowBias: 0.2,
    normalOffsetBias: 0.05,
  });
  sun.setEulerAngles(50, 35, 0);
  app.root.addChild(sun);

  const ground = new MeshData().polygon(
    [
      [-600, 0, 600],
      [600, 0, 600],
      [600, 0, -600],
      [-600, 0, -600],
    ],
    0xc3cbab,
  );
  app.root.addChild(meshEntity(device, 'Ground', ground, { castShadows: false }));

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
    items.push({ name, entity, center, radius, top: max[1] });
    app.root.addChild(entity);
  };

  // Vehicles with wheels on their mounts and the propeller on its hub.
  for (const id of modelIds) {
    const spec: VehicleSpec = specs[id];
    const model = vehicleModel(spec);
    const root = new Entity(id);
    root.addChild(meshEntity(device, id + ' body', model.body));
    const wheelMesh = model.wheels.length ? toMesh(device, model.wheel) : null;
    const down = Math.min(1, Math.max(0, Number(params.get('gear') ?? 1)));
    model.wheels.forEach((w, i) => {
      const e = meshEntity(device, 'wheel', wheelMesh!);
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
    let tris = model.body.triangleCount + model.wheel.triangleCount * model.wheels.length;
    if (model.propeller) {
      const p = meshEntity(device, 'propeller', model.propeller.mesh);
      p.setLocalPosition(...model.propeller.hub);
      p.setLocalEulerAngles(0, 0, 20);
      root.addChild(p);
      tris += model.propeller.mesh.triangleCount;
    }
    // A sailboat's sails, swung out a little as on a reach.
    for (const part of model.sails ? [model.sails.main, model.sails.jib] : []) {
      const e = meshEntity(device, 'sail', part.mesh);
      e.setLocalPosition(...part.pivot);
      e.setLocalEulerAngles(0, 25, 0);
      root.addChild(e);
      tris += part.mesh.triangleCount;
    }
    stats[id + ' body'] = model.body.triangleCount;
    stats[id + ' wheel'] = model.wheel.triangleCount;
    stats[id + ' total'] = tris;
    add(id, root, model.body);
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
      let tris = 0;
      const entities = new Map<string, Entity>();
      const jointAt = (name: keyof typeof person.parts): number[] => {
        const part = person.parts[name];
        const base = part.parent ? jointAt(part.parent) : [0, 0, 0];
        return base.map((v, k) => v + part.pivot[k]);
      };
      for (const name of Object.keys(person.parts) as (keyof typeof person.parts)[]) {
        const part = person.parts[name];
        const e = meshEntity(device, name, part.mesh);
        e.setLocalPosition(...part.pivot);
        // A mid-stride pose shows off the knees and elbows.
        const pose: Record<string, number> = { leftUpperArm: 18, leftForearm: 30, rightUpperArm: -12, rightForearm: 15, leftThigh: -15, rightThigh: 22, rightShin: -35 };
        e.setLocalEulerAngles(pose[name] ?? 0, 0, 0);
        entities.set(name, e);
        tris += part.mesh.triangleCount;
        const b = part.mesh.bounds();
        const at = jointAt(name);
        const m = new MeshData();
        m.positions.push(...b.min.map((v, k) => v + at[k] + (k === 0 ? x : 0)));
        m.positions.push(...b.max.map((v, k) => v + at[k] + (k === 0 ? x : 0)));
        crowdMeshes.push(m);
      }
      for (const name of Object.keys(person.parts) as (keyof typeof person.parts)[]) {
        const parent = person.parts[name].parent;
        (parent ? entities.get(parent)! : p).addChild(entities.get(name)!);
      }
      stats[name + ' ' + i] = tris;
      crowd.addChild(p);
    });
    add(name, crowd, crowdMeshes);
  };
  people('people', Array.from({ length: 8 }, (_, i) => randomLook(random, i >= 5)), 0.9);
  people('heroes', heroIds.map((suit) => ({ ...heroLook, suit })), 1.4);

  for (const kind of treeKinds) {
    const group = new Entity(kind);
    const meshes: MeshData[] = [];
    const spacing = { redwood: 14, oak: 13, bay: 11, eucalyptus: 12, bush: 2.6 }[kind];
    for (let v = 0; v < 4; v++) {
      const mesh = treeModel(kind, v);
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

  // Lay everything out in rows, or show one item at the origin.
  const shown = only ? items.filter((i) => i.name === only) : items;
  for (const item of items) item.entity.enabled = shown.includes(item);
  const rows: string[][] = [
    ['maluch', 'compact', 'hatchback', 'sedan', 'coupe', 'sport', 'wagon', 'rs6', 'nightcar', 'webcar', 'minivan', 'suv', 'offroad', 'pickup'],
    ['plane', 'jet', 'cub', 'beaver', 'md500', 'people', 'streetlight', 'stopSign', 'bench', 'hydrant', 'mailbox', 'trashCan', 'fuelPump', 'picnicTable', 'windsock', 'raceGate'],
    ['bush', 'oak', 'bay', 'eucalyptus', 'redwood'],
    ['sailboat', 'controlTower', 'hangar'],
    ['swings', 'playStructure', 'slide', 'seesaw', 'springRider', 'climbingDome', 'sandbox', 'merryGoRound', 'fitnessBars'],
    ['basketballHoop', 'soccerGoal', 'tennisNet', 'backstop', 'bleachers'],
  ];
  let z = 0;
  const focus = new Vec3();
  let radius = 1;
  if (only && shown[0]) {
    const it = shown[0];
    focus.set(...it.center);
    radius = it.radius;
  } else {
    for (const row of rows) {
      const list = row.map((n) => items.find((i) => i.name === n)!).filter(Boolean);
      const depth = Math.max(...list.map((i) => i.radius));
      let x = 0;
      const widths = list.map((i) => i.radius * 1.4 + 1);
      const total = widths.reduce((a, b) => a + b, 0);
      x = -total / 2;
      list.forEach((item, k) => {
        x += widths[k] / 2;
        item.entity.setPosition(x - item.center[0], 0, z + depth - item.center[2]);
        item.center = [x, item.center[1], z + depth];
        x += widths[k] / 2;
      });
      z += depth * 2 + 2;
    }
    let x0 = Infinity,
      x1 = -Infinity;
    for (const item of items) {
      x0 = Math.min(x0, item.center[0] - item.radius);
      x1 = Math.max(x1, item.center[0] + item.radius);
    }
    focus.set((x0 + x1) / 2, 2, z / 2);
    radius = Math.max(x1 - x0, z) * 0.95;
  }

  const labels = document.querySelector<HTMLDivElement>('#labels')!;
  const tags = shown.map((item) => {
    const span = document.createElement('span');
    span.textContent = item.name;
    labels.appendChild(span);
    return span;
  });

  Object.assign(window, { galleryStats: stats });
  let time = 0;
  const screen = new Vec3();
  app.on('update', (dt: number) => {
    time += dt;
    const angle = fixedAngle !== null ? (Number(fixedAngle) * Math.PI) / 180 : -0.6 + time * 0.12;
    const spec = only && only in specs ? specs[only as keyof typeof specs] : undefined;
    if (eyeView && spec) {
      camera.camera!.fov = 60;
      camera.setPosition(...spec.eye);
      camera.setEulerAngles(-8, (Number(fixedAngle ?? 0) * 1) || 0, 0);
    } else {
      const distance = (only ? radius * 2.6 + 1.5 : radius) / zoom;
      camera.setPosition(
        focus.x + Math.sin(angle) * Math.cos(pitch) * distance,
        focus.y + Math.sin(pitch) * distance,
        focus.z - Math.cos(angle) * Math.cos(pitch) * distance,
      );
      camera.lookAt(focus);
    }
    shown.forEach((item, i) => {
      const top = new Vec3(item.center[0], item.top + 0.4, item.center[2]);
      camera.camera!.worldToScreen(top, screen);
      const visible = screen.z > 0 && !eyeView;
      tags[i].style.display = visible ? '' : 'none';
      tags[i].style.left = screen.x + 'px';
      tags[i].style.top = screen.y + 'px';
    });
    (window as unknown as { galleryFrames: number }).galleryFrames = ((window as unknown as { galleryFrames?: number }).galleryFrames ?? 0) + 1;
  });
  app.start();
}

void start();
