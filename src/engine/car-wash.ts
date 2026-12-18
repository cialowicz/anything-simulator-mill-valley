import { type AppBase, BLEND_NORMAL, Entity, Mesh, MeshInstance, PRIMITIVE_POINTS, SEMANTIC_ATTR8, SEMANTIC_POSITION, ShaderMaterial } from 'playcanvas';
import { type CarWash, washStage } from '../gameplay/car-wash';
import type { CarSpec } from '../gameplay/vehicles';
import { washLane, washLift, washLocal, type WashSite } from '../world/wash-sites';
import { washBrush, washPavement, washTunnel } from '../world/wash-tunnel';
import { carModel, ceilingAbove } from '../world/models/vehicles';
import { MeshData } from '../world/lowpoly';
import type { Terrain } from '../world/map';
import { glowMaterial, meshEntity, toMesh } from './meshes';
import { vehicleModelFor } from './actors';

type Ride = NonNullable<CarWash['ride']>;
const unit = (x: number) => Math.min(1, Math.max(0, x));
const frac = (x: number) => x - Math.floor(x);

// A single batch of soft foam clusters, iridescent bubbles and falling spray.
// The point diameter is in meters. Fade close to the eye as the camera passes a jet.
const vertex = `
attribute vec3 aPosition;
attribute vec4 aDrop;
uniform mat4 matrix_model;
uniform mat4 matrix_viewProjection;
uniform float uPixels;
varying vec3 drop;
void main() {
  gl_Position = matrix_viewProjection * matrix_model * vec4(aPosition, 1.);
  gl_PointSize = clamp(uPixels * aDrop.x / max(0.1, gl_Position.w), 1., 180.);
  drop = vec3(aDrop.y, aDrop.z, aDrop.w * smoothstep(.22, .65, gl_Position.w));
}`;
const fragment = `
varying vec3 drop;
void main() {
  vec2 p = gl_PointCoord * 2. - 1.;
  if (drop.x > 1.5) p.x *= 3.;
  float r = dot(p,p);
  if (r > 1.) discard;
  vec3 tint = mix(vec3(.53,.94,1.), vec3(1.,.64,.87), drop.y);
  vec3 color = mix(tint, vec3(1.), .76 - .27*p.y - .38*r);
  float a = .96;
  if (drop.x > 1.5) {
    color = vec3(.73,.94,1.);
    a = .68 * (1. - r);
  } else if (drop.x > .5) {
    color = mix(tint,vec3(1.),smoothstep(.62,.96,r));
    a = .12 + .78 * smoothstep(.48,.92,r);
  }
  float glint = 1. - smoothstep(.12,.27,length(p+vec2(.38,.45)));
  gl_FragColor = vec4(mix(color,vec3(1.),glint), max(a,glint)*drop.z*(1.-smoothstep(.86,1.,r)));
}`;

class Suds {
  private readonly positions = new Float32Array(2000 * 3);
  private readonly drops = new Float32Array(2000 * 4);
  private readonly mesh: Mesh;
  private readonly material = new ShaderMaterial({
    uniqueName: 'WashSuds', vertexGLSL: vertex, fragmentGLSL: fragment,
    attributes: { aPosition: SEMANTIC_POSITION, aDrop: SEMANTIC_ATTR8 },
  });
  readonly entity = new Entity('Soap and spray');
  private count = 0;
  private coat: { x: number; y: number; z: number; seed: number }[] = [];
  private model = '';

  constructor(app: AppBase) {
    this.mesh = new Mesh(app.graphicsDevice);
    this.upload();
    this.material.blendType = BLEND_NORMAL;
    this.material.depthWrite = false;
    this.material.update();
    const instance = new MeshInstance(this.mesh, this.material);
    instance.cull = false;
    this.entity.addComponent('render', { meshInstances: [instance], castShadows: false, receiveShadows: false });
    this.entity.enabled = false;
    app.root.addChild(this.entity);
  }

  private upload() {
    this.mesh.setPositions(this.positions);
    this.mesh.setVertexStream(SEMANTIC_ATTR8, this.drops, 4);
    this.mesh.update(PRIMITIVE_POINTS, false);
    this.mesh.primitive[0].count = this.count;
  }

  private drop(x: number, y: number, z: number, size: number, kind: number, tint: number, opacity: number) {
    if (opacity <= 0) return;
    const i = this.count++;
    this.positions[3*i] = x;
    this.positions[3*i+1] = y;
    this.positions[3*i+2] = z;
    this.drops[4*i] = size;
    this.drops[4*i+1] = kind;
    this.drops[4*i+2] = tint;
    this.drops[4*i+3] = opacity;
  }

  // Sample the real roofline, hood, windows and tailgate once per model.
  private coatCar(model: string, spec: CarSpec) {
    this.model = model;
    this.coat.length = 0;
    const { body } = vehicleModelFor(model, () => carModel(spec));
    const { min, max } = body.bounds();
    for (let i = 0; i < 540; i++) {
      const seed = frac(i * 0.618034);
      const x = (seed - 0.5) * spec.width;
      const z = min[2] + frac(i * 0.7548777) * (max[2] - min[2]);
      const y = ceilingAbove(body, x, z);
      if (y !== null) this.coat.push({ x, y, z, seed: frac(i * 0.39127) });
    }
  }

  draw(ride: Ride, car: Entity, pixels: number, low: boolean) {
    const { spec, model } = ride.entry;
    if (spec.kind !== 'car') return;
    if (model !== this.model) this.coatCar(model, spec);
    const t = ride.elapsed;
    this.entity.setPosition(car.getPosition());
    this.entity.setRotation(car.getRotation());
    this.material.setParameter('uPixels', pixels);
    this.count = 0;
    for (let i = 0; i < this.coat.length; i += low ? 2 : 1) {
      const { x, y, z, seed } = this.coat[i];
      const f = z / spec.length + 0.5;
      const cover = unit((t - 1.3*f - seed*0.4)*4);
      const run = unit((t - 5 - f - seed*0.46)*2);
      const slide = unit((t - 2 - seed*2.7)*2) * 0.12 + run * 0.7;
      this.drop(x + Math.sign(x) * slide * Math.abs(x), y + 0.04 - slide*slide, z, (0.16 + seed*0.26) * (1-run),
        0, frac(i*0.137), cover*(1-run));
    }
    // Bubbles drift off the brushes. The dryer throws the last beads backwards.
    for (let i = 0; i < (low ? 60 : 165); i++) {
      const seed = frac(i*0.6177), phase = frac(t*(0.46 + seed*0.33) + i*0.773);
      const blow = unit(t-7);
      const x = (i%2 ? 1 : -1) * (spec.width*0.44 + phase*(0.15 + seed) + 0.12*Math.sin(i+t*4));
      const y = 0.35 + (i%5)*0.25 + 2.2*phase;
      const z = (frac(i*0.3913)-0.5)*spec.length + phase*1.6 + blow*4;
      this.drop(x, y, z, 0.06 + 0.25*seed, 1, seed, unit(t*2)*unit((8-t)*4)*Math.sin(Math.PI*phase));
    }
    const stage = washStage(t);
    if (stage === 'foam' || stage === 'rinse') {
      const foam = stage === 'foam';
      const z = washLocal(ride.site, ride).along + (foam ? 6.65 : -4);
      for (let i = 0; i < (low ? 400 : 1050); i++) {
        const u = frac(t*2.7 + i*0.618034);
        const nozzle = (i % 17) - 8;
        const side = Math.sign(nozzle);
        const jitter = (frac(i*0.3987) - 0.5)*u;
        const x = Math.abs(nozzle) <= 4 ? nozzle*0.41 + jitter : side*(2.35 - 1.9*u) + jitter;
        const y = (Math.abs(nozzle) <= 4 ? 3.56 : 0.5 + (Math.abs(nozzle)-5)*0.75) * (1-u*u);
        this.drop(x, y, z + 1.6*u + jitter, foam ? 0.11+0.16*u : 0.24+u*0.19, foam ? 0 : 2, frac(i*0.13), 1-u*u);
      }
    }
    this.upload();
  }
}

function install(app: AppBase, site: WashSite, terrain: Terrain, roller: Mesh) {
  const root = new Entity(site.name);
  app.root.addChild(root);
  root.setPosition(site.x, terrain.heightAt(site.x, site.z) + washLift, site.z);
  root.setEulerAngles(0, site.yaw * 180 / Math.PI, 0);
  const { shell, lit } = washTunnel(site);
  const device = app.graphicsDevice;
  app.root.addChild(meshEntity(device, 'Wash lane', washPavement(site, terrain), { castShadows: false }));
  root.addChild(meshEntity(device, 'Wash tunnel', shell));
  const light = (name: string, m: MeshData) => {
    const e = meshEntity(device, name, m, { material: glowMaterial(), castShadows: false });
    root.addChild(e);
    return e;
  };
  light('Wash sign', lit);
  function signal(stop: boolean) {
    const m = new MeshData();
    for (const side of [-1, 1]) {
      for (const z of [7.18, -6.32]) m.blob(side * 2.83, stop ? 2.36 : 1.85, z, 0.18, 0.18, 0.065, stop ? 0xff3345 : 0x35ff8d, 10);
    }
    return light(stop ? 'Wash busy' : 'Wash ready', m);
  }
  const red = signal(true), green = signal(false);
  const brushes = [-1, 1, 0].map(side => {
    const e = meshEntity(device, 'Wash roller', roller, { castShadows: false });
    root.addChild(e);
    return { e, side };
  });
  return (wash: CarWash, eye: { x: number; z: number }) => {
    root.enabled = Math.hypot(eye.x-site.x, eye.z-site.z) < 500;
    if (!root.enabled) return;
    const ride = wash.ride?.site === site ? wash.ride : null;
    red.enabled = !!ride || wash.waiting === site;
    green.enabled = !red.enabled;
    const t = ride?.elapsed ?? 0;
    const reach = unit((t-1.6)*1.8)*unit((5.1-t)*2);
    const spec = ride?.entry.spec;
    const height = spec?.height ?? 1.6;
    const roof = unit((t - 2.5)*1.5)*unit((5.05-t)*2.5);
    // Lift into the skylight ahead of the chase camera. Keep it up until
    // the camera has passed the roller, even after the car is released.
    const camera = washLocal(site, eye);
    const raised = !ride && Math.abs(camera.right) < 3 && Math.abs(camera.along - 0.55) < 2;
    const lift = raised ? 1 : unit((t-4.75)*1.6);
    for (const { e, side } of brushes) {
      if (side) {
        e.setLocalPosition(side * (2.04 - reach*(1.46 - (spec?.kind === 'car' ? spec.width : 2)*0.5)), 1.42, -washLane.sideBrushes);
        e.setLocalEulerAngles(0, side * t * 405, 0);
      } else {
        e.setLocalPosition(0, 3.02 - roof*(2.42 - height) + 1.42*lift, -0.55);
        e.setLocalEulerAngles(0, t*360, 90);
      }
    }
  };
}

export class WashRenderer {
  private readonly sites;
  private readonly suds;
  constructor(app: AppBase, sites: WashSite[], terrain: Terrain) {
    const roller = toMesh(app.graphicsDevice, washBrush());
    this.sites = sites.map(site => install(app, site, terrain, roller));
    this.suds = new Suds(app);
  }

  update(wash: CarWash, car: Entity | undefined, eye: { x: number; z: number }, pixels: number, low: boolean) {
    for (const update of this.sites) update(wash, eye);
    this.suds.entity.enabled = !!car && !!wash.ride;
    if (car && wash.ride) this.suds.draw(wash.ride, car, pixels, low);
  }
}
