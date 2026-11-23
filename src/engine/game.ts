import {
  AppBase,
  AppOptions,
  CameraComponentSystem,
  Color,
  ContainerHandler,
  TextureHandler,
  type ContainerResource,
  createGraphicsDevice,
  DEVICETYPE_WEBGL2,
  Entity,
  FILLMODE_FILL_WINDOW,
  LightComponentSystem,
  RenderComponentSystem,
  RESOLUTION_AUTO,
  Vec3,
  WasmModule,
  AmmoPhysicsWorld,
  RigidBodyComponentSystem,
  CollisionComponentSystem,
} from 'playcanvas';
import { bindControls } from '../controls/input';
import { Simulation, radians } from '../gameplay/simulation';
import { buildScenery, trailCenter } from '../world/scenery';
import { createWalker } from '../world/actors';
import { createHud } from './hud';

export async function startGame(canvas: HTMLCanvasElement) {
  const device = await createGraphicsDevice(canvas, { deviceTypes: [DEVICETYPE_WEBGL2] });
  device.maxPixelRatio = Math.min(window.devicePixelRatio, 1.5);
  await new Promise<void>((resolve, reject) => {
    const base = import.meta.env.BASE_URL + 'physics/';
    WasmModule.setConfig('Ammo', {
      glueUrl: base + 'ammo.wasm.js',
      wasmUrl: base + 'ammo.wasm.wasm',
      errorHandler: reject,
    });
    WasmModule.getInstance('Ammo', (instance) => {
      Object.assign(window, { Ammo: instance });
      resolve();
    });
  });
  const app = new AppBase(canvas);
  const options = new AppOptions();
  options.graphicsDevice = device;
  options.componentSystems = [
    CameraComponentSystem,
    LightComponentSystem,
    RenderComponentSystem,
    RigidBodyComponentSystem,
    CollisionComponentSystem,
  ];
  options.resourceHandlers = [TextureHandler, ContainerHandler];
  options.physicsWorld = new AmmoPhysicsWorld();
  app.init(options);
  app.setCanvasFillMode(FILLMODE_FILL_WINDOW);
  app.setCanvasResolution(RESOLUTION_AUTO);
  window.addEventListener('resize', () => app.resizeCanvas());
  const sky = new Color(0.67, 0.83, 0.86);
  app.scene.fog.type = 'linear';
  app.scene.fog.color = sky;
  app.scene.fog.start = 190;
  app.scene.fog.end = 950;
  app.scene.ambientLight = new Color(0.68, 0.72, 0.73);
  const camera = new Entity('Camera');
  camera.addComponent('camera', { clearColor: sky, nearClip: 0.04, farClip: 1800, fov: 57 });
  app.root.addChild(camera);
  const sun = new Entity('Afternoon sun');
  sun.addComponent('light', {
    type: 'directional',
    intensity: 1.7,
    color: new Color(1, 0.94, 0.82),
    castShadows: true,
    shadowDistance: 50,
    shadowResolution: 1024,
  });
  sun.setEulerAngles(48, 32, 0);
  app.root.addChild(sun);
  const { obstacles } = buildScenery(app);
  function collider(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    group: number,
  ) {
    const box = new Entity('Static collision');
    box.setPosition(x, y, z);
    app.root.addChild(box);
    box.addComponent('collision', { type: 'box', halfExtents: new Vec3(w / 2, h / 2, d / 2) });
    box.addComponent('rigidbody', { type: 'static', group });
  }
  collider(0, -0.5, 0, 3800, 1, 3800, 2);
  for (const o of obstacles) collider(o.x, o.h / 2, o.z, o.w, o.h, o.d, 1);
  const game = new Simulation(
    (x, z, r, y) =>
      obstacles.some(
        (o) =>
          y < o.h &&
          Math.hypot(
            Math.max(0, Math.abs(x - o.x) - o.w / 2),
            Math.max(0, Math.abs(z - o.z) - o.d / 2),
          ) < r,
      ),
    (x, z) => z <= -85 && z >= -120 && Math.abs(x - trailCenter(z)) <= 6,
    (x, z) =>
      app.systems.rigidbody!.raycastFirst(new Vec3(x, 3, z), new Vec3(x, -2, z), {
        filterCollisionMask: 2,
      })?.point.y ?? 0,
  );
  const actors: Record<string, Entity> = { foot: createWalker() };
  app.root.addChild(actors.foot);
  await Promise.all(
    game.vehicles.map(async ({ id, model }) => {
      const container = await new Promise<ContainerResource>((resolve, reject) => {
        const url = import.meta.env.BASE_URL + 'assets/models/' + model + '.glb';
        app.assets.loadFromUrl(url, 'container', (error, asset) => {
          if (error) reject(new Error('Loading ' + model + ': ' + error));
          else resolve(asset!.resource as ContainerResource);
        });
      });
      const actor = new Entity(id);
      actor.addChild(container.instantiateRenderEntity());
      app.root.addChild(actor);
      actors[id] = actor;
    }),
  );
  const keys = bindControls(canvas, game);
  const updateHud = createHud(game);
  let played = false,
    hudTime = 0,
    accumulator = 0;
  function frame(dt: number) {
    if (!game.paused) {
      played = true;
      accumulator += Math.min(dt, 0.2);
      while (accumulator >= 1 / 60) {
        game.step(1 / 60, keys);
        accumulator -= 1 / 60;
      }
    } else accumulator = 0;
    actors.foot.enabled = game.mode === 'foot' && !game.firstPerson && played;
    for (const id in actors) {
      const b = game.bodies[id],
        actor = actors[id];
      actor.setPosition(b.x, b.y + 0.052, b.z);
      actor.setEulerAngles(b.pitch, b.yaw / radians, b.bank);
    }
    const p = game.active;
    if (!played) {
      camera.setPosition(-0.65, 1.65, -3.75);
      camera.lookAt(3.65, 0.87, -1.35);
    } else {
      const yaw = p.yaw + game.lookYaw,
        pitch = game.lookPitch;
      const seat = game.vehicle?.eye ?? [0, 1.59, 0];
      const eye = seat[1];
      if (game.firstPerson) {
        const origin = actors[game.mode].getWorldTransform().transformPoint(new Vec3(...seat));
        camera.setPosition(origin);
        const transform = actors[game.mode].getRotation();
        const direction = new Vec3(
          -Math.sin(game.lookYaw) * Math.cos(pitch),
          Math.sin(pitch),
          -Math.cos(game.lookYaw) * Math.cos(pitch),
        );
        camera.lookAt(
          origin.clone().add(transform.transformVector(direction)),
          transform.transformVector(Vec3.UP),
        );
      } else {
        const range = game.flying ? 16 : game.vehicle ? game.vehicle.length + 2.6 : 4;
        const focus = new Vec3(p.x, p.y + eye * 0.8, p.z);
        const elevation = 0.25 - pitch * 0.65;
        const desired = new Vec3(
          p.x + Math.sin(yaw) * range * Math.cos(elevation),
          Math.max(0.32, focus.y + range * Math.sin(elevation)),
          p.z + Math.cos(yaw) * range * Math.cos(elevation),
        );
        const hit = app.systems.rigidbody!.raycastFirst(focus, desired);
        if (hit) desired.copy(hit.point).lerp(hit.point, focus, 0.12);
        camera.setPosition(desired);
        camera.lookAt(focus);
      }
    }
    hudTime += dt;
    if (hudTime >= 0.07 && !game.paused) {
      updateHud();
      hudTime = 0;
    }
  }
  frame(0);
  updateHud();
  app.on('update', frame);
  app.start();
}
