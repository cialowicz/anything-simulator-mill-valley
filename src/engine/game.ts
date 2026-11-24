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
  Vec3,
} from 'playcanvas';
import { bindControls } from '../controls/input';
import { Simulation } from '../gameplay/simulation';
import { millValleyLayout } from '../gameplay/fleet';
import { Traffic } from '../gameplay/traffic';
import { AirTraffic } from '../gameplay/air-traffic';
import { loadMap } from '../world/map';
import { Forest } from '../world/trees';
import { createHud } from './hud';
import { CameraRig } from './camera';
import { NpcRenderer, PlayerVehicleActor, WalkerActor } from './actors';
import { WorldRenderer, qualities } from './world-render';

const horizon = new Color(0.83, 0.9, 0.92);

export async function startGame(canvas: HTMLCanvasElement, status?: (text: string) => void) {
  const params = new URLSearchParams(location.search);
  const quality = qualities[params.get('quality') === 'low' ? 'low' : 'high'];
  const withTraffic = params.get('traffic') !== 'off';
  status?.('Loading Mill Valley…');
  const device = await createGraphicsDevice(canvas, { deviceTypes: [DEVICETYPE_WEBGL2] });
  device.maxPixelRatio = Math.min(window.devicePixelRatio, 1.5);
  const app = new AppBase(canvas);
  const options = new AppOptions();
  options.graphicsDevice = device;
  options.componentSystems = [CameraComponentSystem, LightComponentSystem, RenderComponentSystem];
  app.init(options);
  app.setCanvasFillMode(FILLMODE_FILL_WINDOW);
  app.setCanvasResolution(RESOLUTION_AUTO);
  window.addEventListener('resize', () => app.resizeCanvas());

  const world = await loadMap(import.meta.env.BASE_URL);
  const forest = new Forest(world);
  world.obstacles = (x, z, r) => forest.trunks(x, z, r);
  const layout = millValleyLayout(world);
  const game = new Simulation(world, layout);
  let traffic: Traffic | undefined;
  if (withTraffic) {
    traffic = new Traffic(world, world, { cars: params.get('quality') === 'low' ? 30 : 70, people: 80, seed: 2026 });
    traffic.air = new AirTraffic(world.airfield, world);
    game.npcs = traffic;
    traffic.spawnAll(game.active, 25, 700);
  }

  app.scene.fog.type = 'linear';
  app.scene.fog.color = horizon;
  // Warm, bright fill so walls in shade keep their paint colors.
  app.scene.ambientLight = new Color(0.6, 0.6, 0.58);
  const camera = new Entity('Camera');
  camera.addComponent('camera', { clearColor: horizon, nearClip: 0.12, farClip: 9500, fov: 60 });
  app.root.addChild(camera);
  const sun = new Entity('Afternoon sun');
  sun.addComponent('light', {
    type: 'directional',
    intensity: 1.6,
    color: new Color(1, 0.95, 0.84),
    castShadows: quality.shadows,
    shadowDistance: 75,
    shadowResolution: 2048,
    shadowType: SHADOW_PCF3_32F,
    numCascades: 2,
    shadowBias: 0.3,
    normalOffsetBias: 0.05,
  });
  sun.setEulerAngles(52, 35, 0);
  app.root.addChild(sun);

  status?.('Building the town…');
  const scenery = new WorldRenderer(app, world, forest, quality, layout.gates);
  scenery.prime(new Vec3(layout.start.x, 0, layout.start.z));
  // Player vehicles come and go as cars are taken from traffic.
  const vehicles = new Map<string, PlayerVehicleActor>();
  const syncVehicles = () => {
    for (const e of game.vehicles) if (!vehicles.has(e.id)) vehicles.set(e.id, new PlayerVehicleActor(app, e));
    for (const [id, actor] of vehicles)
      if (!game.entry(id)) {
        actor.destroy();
        vehicles.delete(id);
      }
  };
  syncVehicles();
  const walker = new WalkerActor(app);
  const npcs = traffic ? new NpcRenderer(app, traffic, traffic.air) : undefined;
  const rig = new CameraRig(camera, world);
  const { keys, stepped } = bindControls(canvas, game);
  const projected = new Vec3();
  const hud = createHud(game, world, (x, y, z) => {
    const cam = camera.camera!;
    // Points behind the camera project mirrored; report them with a negative depth.
    const toPoint = new Vec3(x, y, z).sub(camera.getPosition());
    if (toPoint.dot(camera.forward) <= 0) return null;
    cam.worldToScreen(new Vec3(x, y, z), projected);
    return { x: projected.x, y: projected.y, z: 1 };
  });

  // Fast travel from the pause menu.
  const places = document.getElementById('places')!;
  for (const { name, place } of layout.places) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = name;
    button.addEventListener('click', () => {
      game.travel(place);
      scenery.prime(new Vec3(place.x, 0, place.z));
      traffic?.spawnAll(game.active, 25, 700);
      document.getElementById('play')!.click();
    });
    places.appendChild(button);
  }

  let played = false,
    hudTime = 0,
    accumulator = 0,
    clock = 0;
  const step = 1 / 60;
  function frame(dt: number) {
    places.hidden = !played;
    if (!game.paused) {
      played = true;
      accumulator += Math.min(dt, 0.1);
      while (accumulator >= step) {
        game.step(step, keys);
        stepped();
        accumulator -= step;
      }
    } else accumulator = 0;
    clock += dt;
    syncVehicles();
    for (const v of vehicles.values()) v.update(dt);
    const tumbling = game.walker.tumble !== null || game.walker.getUp < 1;
    walker.update(dt, game.walker, game.mode === 'foot' && (!game.firstPerson || tumbling || !played));
    rig.update(dt, game, !played);
    const eye = camera.getPosition();
    // See farther from the air, keep the haze close on the ground.
    const altitude = Math.max(0, eye.y - world.terrain.heightAt(eye.x, eye.z));
    const reach = played ? Math.min(1, altitude / 600) : 0;
    app.scene.fog.start = 700 + reach * 2200;
    app.scene.fog.end = Math.min(9000, (quality.detail > 1000 ? 2400 : 900) + reach * 5500);
    scenery.update(eye, 2, clock);
    npcs?.update(dt, eye, quality.detail > 1000 ? 650 : 250);
    hud.reticle();
    hudTime += dt;
    if (hudTime >= 0.07) {
      hud.text();
      hudTime = 0;
    }
  }
  frame(0);
  hud.text();
  app.on('update', frame);
  app.start();
  Object.assign(window, { simulator: { game, world, traffic, scenery, app } });
}
