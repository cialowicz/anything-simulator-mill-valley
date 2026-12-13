// Draws the airports' lights (specs/61-airfield-lights.md#how-its-drawn): every runway and taxiway
// light of a field as one set of points, the PAPIs and the beacons' flashes as another, and the
// beacons' turning heads and beams. Points keep a least size on screen, so they show from afar.
import {
  type AppBase,
  BLEND_PREMULTIPLIED,
  Entity,
  Mesh,
  MeshInstance,
  PRIMITIVE_POINTS,
  SEMANTIC_ATTR8,
  SEMANTIC_ATTR9,
  SEMANTIC_ATTR10,
  SEMANTIC_POSITION,
  ShaderMaterial,
} from 'playcanvas';
import { MeshData } from '../world/lowpoly';
import type { MillValley } from '../world/map';
import {
  airfieldBeacons,
  beaconFlash,
  beaconHead,
  beaconRules,
  beaconYaw,
  fieldLights,
  lightColors,
  papiBeam,
  papis,
  papiSpread,
  papiWhite,
  type Beacon,
  type Papi,
} from '../world/airfield-lights';
import { fogLayerGLSL, fogRules } from '../gameplay/fog';
import { bulbGlowMaterial, meshEntity, relativeProjectionVS } from './meshes';

/** How the points look: their glow's width near you (m) and least width from afar (radians), and the bulb's share of it. */
const looks = {
  field: { size: 1.1, angle: 0.0055, core: 0.34 },
  papi: { size: 1.6, angle: 0.0115, core: 0.46 },
  beacon: { size: 9, angle: 0.04, core: 0.26 },
};
/** Lights show this many times farther than you can see in the haze; the PAPIs and beacons farther still. */
const throughHaze = { field: 3, bright: 5 };
/** The beacons' faint beams: how far they reach and how wide they are there, m, and how bright they start (of 255). */
const beam = { reach: 130, spread: 11, bright: 46 };
/** The turning heads are drawn within this, m. */
const headReach = 500;

const vertexStart = `
uniform mat4 matrix_viewProjection;
uniform vec3 view_position;
${relativeProjectionVS}
uniform float uPixels;
uniform float uReach;
varying vec3 vColor;
varying float vLight;
varying float vCore;
${fogLayerGLSL}
/** A light at \`world\`: \`size\` is its glow's width (m), \`angle\` its least width (radians), \`core\` the bulb's share. */
void point(vec3 world, vec3 color, float light, float size, float angle, float core, float lift) {
  vec3 to = view_position - world;
  float d = max(length(to), 0.5);
  // Out of its own fixture, toward you: \`lift\` of the way more for a row spread over ground it doesn't stand on.
  gl_Position = projectRelative(vec4(world + to * min(0.5, 0.5 / d + lift), 1.0));
  vColor = color;
  vLight = light * (1.0 - smoothstep(0.5 * uReach, uReach, d)) * (1.0 - fogAcross(view_position, world, ${fogRules.lamps.toFixed(4)}).x);
  vCore = core;
  gl_PointSize = clamp((size / d + angle) * uPixels, 2.0, 96.0);
  if (vLight < 0.004) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
}
`;

const fieldVertex = `
attribute vec3 aPosition;
attribute vec3 aFront;
attribute vec3 aBack;
attribute vec2 aToward;
uniform float uLight;
${vertexStart}
void main(void) {
  vec2 to = view_position.xz - aPosition.xz;
  float front = smoothstep(-0.02, 0.02, dot(to, aToward) / max(length(to), 0.01));
  point(aPosition, mix(aBack, aFront, front), uLight, ${looks.field.size.toFixed(3)}, ${looks.field.angle.toFixed(5)}, ${looks.field.core.toFixed(3)}, 0.0);
}
`;

const signalVertex = (count: number) => `
attribute vec3 aPosition;
// Each light's place and brightness, its color, and its look (size, angle, core, lift).
uniform vec4 uPlace[${count}];
uniform vec4 uColor[${count}];
uniform vec4 uLook[${count}];
${vertexStart}
void main(void) {
  int i = int(aPosition.x + 0.5);
  point(uPlace[i].xyz, uColor[i].rgb, uPlace[i].w, uLook[i].x, uLook[i].y, uLook[i].z, uLook[i].w);
}
`;

const fragment = `
uniform float uLinear;
varying vec3 vColor;
varying float vLight;
varying float vCore;
void main(void) {
  float r = length(gl_PointCoord * 2.0 - 1.0);
  if (r > 1.0) discard;
  // The bulb covers what's behind it, so it shows by day; the glow round it only adds light.
  float bulb = (1.0 - smoothstep(vCore * 0.75, vCore * 1.15, r)) * min(1.0, vLight * 1.5);
  float glow = pow(1.0 - r, 1.8) * 0.6 * vLight;
  vec3 c = mix(vColor, vec3(1.0), 0.18 * bulb) * bulb + vColor * glow * (1.0 - bulb);
  // The camera frame (High and Ultra) encodes the finished picture for the screen.
  if (uLinear > 0.5) c = pow(c, vec3(2.2));
  gl_FragColor = vec4(c, bulb);
}
`;

const rgb = (hex: number): [number, number, number] => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
const red = rgb(lightColors.red),
  white = rgb(lightColors.white);

/** What the lights are drawn by, each frame. */
export interface AirfieldLightsView {
  /** The camera, and whose eye the PAPIs are read by: the pilot's, flying, else the camera's. */
  eye: { x: number; y: number; z: number };
  pilot: { x: number; y: number; z: number } | null;
  /** The shared clock, s. */
  time: number;
  /** Lit from sunset to early morning, as the street lights, and how fully (0–1). */
  on: boolean;
  glow: number;
  /** Pixels per meter at 1 m. */
  pixels: number;
  /** Where the haze closes in, m. */
  haze: number;
  /** Whether the picture is encoded for the screen after it's drawn (`PostEffects.active`). */
  linear: boolean;
}

export class AirfieldLights {
  readonly papis: Papi[];
  readonly beacons: Beacon[];
  private readonly fields = new Entity('Runway lights');
  private readonly fieldMaterial: ShaderMaterial;
  private readonly signalMaterial: ShaderMaterial;
  private readonly heads: { beacon: Beacon; head: Entity; beams: Entity }[] = [];
  private lit = false;
  private readonly place: Float32Array;
  private readonly color: Float32Array;

  constructor(app: AppBase, world: MillValley) {
    const device = app.graphicsDevice;
    this.papis = world.airfields.flatMap(papis);
    this.beacons = airfieldBeacons(world);
    const points = (name: string, vertexGLSL: string, attributes: Record<string, string>) => {
      const m = new ShaderMaterial({ uniqueName: name, vertexGLSL, fragmentGLSL: fragment, attributes });
      m.blendType = BLEND_PREMULTIPLIED;
      m.depthWrite = false;
      m.update();
      return m;
    };
    const show = (entity: Entity, mesh: Mesh, material: ShaderMaterial, cull: boolean) => {
      const instance = new MeshInstance(mesh, material);
      instance.cull = cull;
      // After the water, which would paint over them: they leave no depth for it to stop at.
      instance.drawBucket = 100;
      entity.addComponent('render', { meshInstances: [instance], castShadows: false, receiveShadows: false });
    };
    this.fieldMaterial = points('AirfieldLights', fieldVertex, { aPosition: SEMANTIC_POSITION, aFront: SEMANTIC_ATTR8, aBack: SEMANTIC_ATTR9, aToward: SEMANTIC_ATTR10 });
    for (const af of world.airfields) {
      const lights = fieldLights(world, af);
      const mesh = new Mesh(device);
      mesh.setPositions(lights.flatMap((l) => [l.x, l.y, l.z]));
      mesh.setVertexStream(SEMANTIC_ATTR8, new Float32Array(lights.flatMap((l) => rgb(l.front))), 3);
      mesh.setVertexStream(SEMANTIC_ATTR9, new Float32Array(lights.flatMap((l) => rgb(l.back))), 3);
      mesh.setVertexStream(SEMANTIC_ATTR10, new Float32Array(lights.flatMap((l) => [l.toward.x, l.toward.z])), 2);
      mesh.update(PRIMITIVE_POINTS);
      const field = new Entity(`${af.name} lights`);
      show(field, mesh, this.fieldMaterial, true);
      this.fields.addChild(field);
    }
    app.root.addChild(this.fields);
    // The PAPIs' lights, then the beacons', placed and colored afresh each frame.
    const count = this.papis.length * 4 + this.beacons.length;
    this.place = new Float32Array(count * 4);
    this.color = new Float32Array(count * 4);
    const look = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const l = i < this.papis.length * 4 ? looks.papi : looks.beacon;
      look.set([l.size, l.angle, l.core, l === looks.papi ? 0.02 : 0], i * 4);
    }
    this.signalMaterial = points('AirfieldSignals', signalVertex(count), { aPosition: SEMANTIC_POSITION });
    this.signalMaterial.setParameter('uLook[0]', look);
    const signals = new Mesh(device);
    signals.setPositions(Array.from({ length: count }, (_, i) => [i, 0, 0]).flat());
    signals.update(PRIMITIVE_POINTS);
    const signal = new Entity('PAPIs and beacons');
    show(signal, signals, this.signalMaterial, false);
    app.root.addChild(signal);
    // The turning heads, and their faint beams at night.
    for (const beacon of this.beacons) {
      const head = meshEntity(device, 'Airfield beacon', beaconHead(beacon.kind), { castShadows: false });
      head.setPosition(beacon.x, beacon.y, beacon.z);
      const cones = new MeshData();
      for (const { at, color } of beaconRules.lobes[beacon.kind]) {
        const a = (at * Math.PI) / 180,
          x = Math.sin(a),
          z = Math.cos(a);
        // Open-ended, in lengths fading to nothing, so a beam has no end to see.
        const dim = (k: number) => rgb(color).reduce((c, v) => (c << 8) | Math.round(v * beam.bright * k), 0);
        const ring = (d: number, n: number): [number, number, number] => {
          const r = 0.16 + (beam.spread / 2) * (d / beam.reach),
            t = (n / 8) * Math.PI * 2;
          return [x * d + z * Math.cos(t) * r, Math.sin(t) * r, z * d - x * Math.cos(t) * r];
        };
        const along = [0, 0.1, 0.25, 0.5, 0.75, 1];
        for (let k = 1; k < along.length; k++) {
          const [d0, d1] = [0.4 + beam.reach * along[k - 1], 0.4 + beam.reach * along[k]];
          const [c0, c1] = [dim((1 - along[k - 1]) ** 2), dim((1 - along[k]) ** 2)];
          for (let n = 0; n < 8; n++) cones.polygon([ring(d0, n), ring(d0, n + 1), ring(d1, n + 1), ring(d1, n)], [c0, c0, c1, c1]);
        }
      }
      const beams = meshEntity(device, 'Airfield beacon beams', cones, { castShadows: false, receiveShadows: false, material: bulbGlowMaterial() });
      head.addChild(beams);
      app.root.addChild(head);
      this.heads.push({ beacon, head, beams });
    }
  }

  /** Whether the runway and taxiway lights are lit, what each PAPI shows (0 red – 1 white, far to near), and the beacons' flashes. */
  get shown() {
    return {
      runwayLights: this.fields.enabled,
      papis: this.papis.map((p, k) => ({ runway: p.runway, light: this.place[k * 16 + 3], white: [0, 1, 2, 3].map((i) => this.color[(k * 4 + i) * 4 + 3]) })),
      beacons: this.beacons.map((b, k) => ({ kind: b.kind, turning: this.lit, light: this.place[(this.papis.length * 4 + k) * 4 + 3] })),
    };
  }

  update(v: AirfieldLightsView) {
    const { place, color } = this;
    const read = v.pilot ?? v.eye;
    let i = 0;
    for (const p of this.papis) {
      const light = papiBeam(p, read) * (v.on ? 0.85 : 1);
      const wide = papiSpread(p, Math.hypot(v.eye.x - p.center.x, v.eye.z - p.center.z));
      for (const u of p.units) {
        const w = papiWhite(u, read);
        place[i * 4] = p.aim.x + (u.x - p.aim.x) * wide;
        place[i * 4 + 1] = u.y;
        place[i * 4 + 2] = p.aim.z + (u.z - p.aim.z) * wide;
        place[i * 4 + 3] = light;
        for (let c = 0; c < 3; c++) color[i * 4 + c] = red[c] + (white[c] - red[c]) * w;
        color[i * 4 + 3] = w;
        i++;
      }
    }
    const yaw = (beaconYaw(v.time) * 180) / Math.PI;
    for (const { beacon: b, head, beams } of this.heads) {
      const dx = v.eye.x - b.x,
        dz = v.eye.z - b.z;
      const flash = beaconFlash(b.kind, v.time, Math.atan2(dx, dz));
      place[i * 4] = b.x;
      place[i * 4 + 1] = b.y;
      place[i * 4 + 2] = b.z;
      place[i * 4 + 3] = v.on ? flash.strength * (0.5 + 0.5 * v.glow) : 0;
      const c = rgb(flash.color);
      color.set(c, i * 4);
      i++;
      const d = Math.hypot(dx, dz);
      // Its beams carry farther than its drum can be made out.
      head.enabled = d < (v.on ? 4000 : headReach);
      beams.enabled = v.on;
      if (head.enabled && v.on) head.setLocalEulerAngles(0, yaw, 0);
    }
    this.fields.enabled = v.on;
    this.lit = v.on;
    for (const [m, reach] of [
      [this.fieldMaterial, throughHaze.field],
      [this.signalMaterial, throughHaze.bright],
    ] as const) {
      m.setParameter('uPixels', v.pixels);
      m.setParameter('uReach', v.haze * reach);
      m.setParameter('uLinear', v.linear ? 1 : 0);
    }
    this.fieldMaterial.setParameter('uLight', 0.5 + 0.5 * v.glow);
    this.signalMaterial.setParameter('uPlace[0]', place);
    this.signalMaterial.setParameter('uColor[0]', color);
  }
}
