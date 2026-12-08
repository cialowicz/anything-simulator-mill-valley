// Falling autumn leaves and coastal monarch butterflies (specs/52-autumn.md#falling-leaves-and-coastal-monarchs).
// Reuses the Snowfall single-draw point-sprite shader pattern: wrapped around the camera with
// leaf/butterfly shape, flutter, and palette sampled from nearby turned trees. Cosmetic, local
// only, and disabled on Low graphics.
import { type AppBase, BLEND_NORMAL, Entity, Mesh, MeshInstance, PRIMITIVE_POINTS, SEMANTIC_POSITION, ShaderMaterial } from 'playcanvas';
import { leafFall } from '../world/autumn-foliage';

const leafVertex = `
attribute vec3 aPosition;
uniform mat4 matrix_viewProjection;
uniform vec3 view_position;
uniform float uTime;
uniform vec2 uWind;
uniform float uFall;
uniform float uSway;
uniform float uSize;
uniform float uPixels;
uniform float uAmount;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uColorC;
uniform float uMonarch;
uniform vec3 uGround;
uniform float uBand;
varying float vFade;
varying float vSpin;
varying vec3 vColor;
void main(void) {
  vec3 p = aPosition;
  float seed = fract(p.x * 7.13 + p.z * 3.71 + p.y * 1.93);
  float shown = step(seed, uAmount);
  float t = uTime * (0.7 + 0.5 * seed);
  // Heights within a band above the ground (uGround: height under the eye and its x/z slope), so
  // leaves never swirl around a glider hundreds of feet up.
  float span = uBand;
  float fall = uMonarch > 0.5
    ? 1.0 + mod(p.y + sin(t * 1.6 + seed * 31.0) * 1.4, span - 1.0)
    : mod(p.y - t * uFall, span) - 0.3;
  vec2 swirl = uMonarch > 0.5
    ? vec2(cos(t * 0.9 + seed * 28.0), sin(t * 0.8 + seed * 19.0)) * uSway
    : uSway * vec2(sin(t * 1.7 + seed * 40.0), cos(t * 1.2 + seed * 25.0));
  vec2 drift = uWind * uTime * (uMonarch > 0.5 ? 0.25 : 0.75) + swirl;
  vec3 w = vec3(
    view_position.x + mod(p.x + drift.x - view_position.x + 18.0, 36.0) - 18.0,
    0.0,
    view_position.z + mod(p.z + drift.y - view_position.z + 18.0, 36.0) - 18.0
  );
  w.y = uGround.x + uGround.y * (w.x - view_position.x) + uGround.z * (w.z - view_position.z) + fall;
  float d = distance(w, view_position);
  vFade = (1.0 - smoothstep(10.0, 18.0, distance(w.xz, view_position.xz))) * shown;
  vSpin = t * (2.5 + 2.0 * seed) + seed * 6.2831;
  float pick = fract(seed * 13.7);
  vColor = pick < 0.34 ? uColorA : (pick < 0.67 ? uColorB : uColorC);
  gl_Position = matrix_viewProjection * vec4(w, 1.0);
  gl_PointSize = shown > 0.5 ? clamp(uSize * uPixels / max(d, 0.5), 2.0, 20.0) : 0.0;
}
`;

const leafFragment = `
uniform float uMonarch;
uniform float uLight;
varying float vFade;
varying float vSpin;
varying vec3 vColor;
void main(void) {
  if (vFade < 0.01) discard;
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float cs = cos(vSpin), sn = sin(vSpin);
  vec2 r = vec2(c.x * cs - c.y * sn, c.x * sn + c.y * cs);
  if (uMonarch > 0.5) {
    // Two butterfly wings flapping gently: orange inside, black rim.
    float flap = 0.45 + 0.55 * abs(sin(vSpin * 2.2));
    vec2 w = vec2(abs(r.x) / max(flap, 0.2), r.y);
    float wing = length(vec2(w.x - 0.42, w.y * 0.9));
    if (wing > 0.55 || abs(r.x) < 0.08 && abs(r.y) > 0.45) discard;
    vec3 col = wing > 0.42 || abs(r.x) < 0.1 ? vec3(0.08, 0.06, 0.05) : vec3(0.95, 0.45, 0.06);
    gl_FragColor = vec4(col * uLight, 0.92 * vFade);
    return;
  }
  // Pointed oval leaf silhouette with flutter foreshortening.
  float flutter = 0.35 + 0.65 * abs(sin(vSpin * 0.8));
  vec2 l = vec2(r.x / 0.55, r.y / max(flutter, 0.25));
  float d = dot(l, l);
  if (d > 1.0) discard;
  float vein = 1.0 - 0.2 * exp(-abs(l.x) * 6.0);
  gl_FragColor = vec4(vColor * vein * uLight, 0.9 * vFade);
}
`;

/** Falling leaves around the camera in autumn, plus coastal monarchs near Bolinas / Stinson eucalyptus. */
export class AutumnLeavesFx {
  private readonly leaves: Entity;
  private readonly leavesMat: ShaderMaterial;
  private readonly monarchs: Entity;
  private readonly monarchsMat: ShaderMaterial;

  constructor(app: AppBase, leafCount = 900, monarchCount = 180) {
    const make = (name: string, count: number, seedStart: number) => {
      const positions: number[] = [];
      let seed = seedStart;
      const r = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
      for (let i = 0; i < count; i++) positions.push(r() * 36, r() * 22, r() * 36);
      const mesh = new Mesh(app.graphicsDevice);
      mesh.setPositions(positions);
      mesh.update(PRIMITIVE_POINTS);
      const material = new ShaderMaterial({
        uniqueName: name,
        vertexGLSL: leafVertex,
        fragmentGLSL: leafFragment,
        attributes: { aPosition: SEMANTIC_POSITION },
      });
      material.blendType = BLEND_NORMAL;
      material.depthWrite = false;
      material.update();
      const instance = new MeshInstance(mesh, material);
      instance.cull = false;
      const entity = new Entity(name);
      entity.addComponent('render', { meshInstances: [instance], castShadows: false, receiveShadows: false });
      entity.enabled = false;
      app.root.addChild(entity);
      return { entity, material };
    };
    const l = make('AutumnLeaves', leafCount, 41);
    this.leaves = l.entity;
    this.leavesMat = l.material;
    const m = make('CoastalMonarchs', monarchCount, 97);
    this.monarchs = m.entity;
    this.monarchsMat = m.material;
  }

  update(s: {
    enabled: boolean;
    time: number;
    leafAmount: number;
    monarchAmount: number;
    wind: { x: number; z: number };
    pixels: number;
    light: number;
    colors: [[number, number, number], [number, number, number], [number, number, number]];
    /** Ground height under the eye and its slope along x and z. */
    ground: [number, number, number];
  }) {
    const light = 0.25 + 0.75 * s.light;
    const showLeaves = s.enabled && s.leafAmount > 0.01;
    this.leaves.enabled = showLeaves;
    if (showLeaves) {
      const m = this.leavesMat;
      m.setParameter('uTime', s.time);
      m.setParameter('uWind', [s.wind.x, s.wind.z]);
      m.setParameter('uFall', 1.25);
      m.setParameter('uSway', 1.1);
      m.setParameter('uSize', 0.11);
      m.setParameter('uPixels', s.pixels);
      m.setParameter('uAmount', Math.min(1, s.leafAmount));
      m.setParameter('uColorA', s.colors[0]);
      m.setParameter('uColorB', s.colors[1]);
      m.setParameter('uColorC', s.colors[2]);
      m.setParameter('uMonarch', 0);
      m.setParameter('uGround', s.ground);
      m.setParameter('uBand', leafFall.leafBand);
      m.setParameter('uLight', light);
    }
    const showMonarchs = s.enabled && s.monarchAmount > 0.01;
    this.monarchs.enabled = showMonarchs;
    if (showMonarchs) {
      const m = this.monarchsMat;
      m.setParameter('uTime', s.time);
      m.setParameter('uWind', [s.wind.x, s.wind.z]);
      m.setParameter('uFall', 0.2);
      m.setParameter('uSway', 1.8);
      m.setParameter('uSize', 0.14);
      m.setParameter('uPixels', s.pixels);
      m.setParameter('uAmount', Math.min(1, s.monarchAmount));
      m.setParameter('uColorA', [0.95, 0.45, 0.06]);
      m.setParameter('uColorB', [0.98, 0.52, 0.08]);
      m.setParameter('uColorC', [0.9, 0.38, 0.05]);
      m.setParameter('uMonarch', 1);
      m.setParameter('uGround', s.ground);
      m.setParameter('uBand', leafFall.monarchBand);
      m.setParameter('uLight', light);
    }
  }
}
