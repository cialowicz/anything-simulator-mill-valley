// Snow and hail falling round your eye (specs/48-seasons.md#winter-weather): like the rain's
// streaks, a box of points wrapped round the camera and moved in the shader, so it costs one draw.
// Flakes drift slowly with the wind and sway; hail falls fast as small white pellets.
import { type AppBase, BLEND_NORMAL, Entity, Mesh, MeshInstance, PRIMITIVE_POINTS, SEMANTIC_POSITION, ShaderMaterial } from 'playcanvas';

const vertex = `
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
varying float vFade;
void main(void) {
  vec3 p = aPosition;
  float seed = fract(p.x * 7.13 + p.z * 3.71);
  // Only as many points as it's falling hard show; the rest sit far below.
  float shown = step(seed, uAmount);
  float t = uTime * (0.8 + 0.4 * seed);
  float fall = mod(p.y - t * uFall, 24.0) - 8.0;
  vec2 drift = uWind * uTime + uSway * vec2(sin(t * 1.3 + seed * 40.0), cos(t * 0.9 + seed * 25.0));
  vec3 w = vec3(view_position.x + mod(p.x + drift.x - view_position.x + 20.0, 40.0) - 20.0,
                view_position.y + fall,
                view_position.z + mod(p.z + drift.y - view_position.z + 20.0, 40.0) - 20.0);
  float d = distance(w, view_position);
  vFade = (1.0 - smoothstep(12.0, 20.0, distance(w.xz, view_position.xz))) * shown;
  gl_Position = matrix_viewProjection * vec4(w, 1.0);
  gl_PointSize = shown > 0.5 ? clamp(uSize * uPixels / max(d, 0.5), 1.0, 24.0) : 0.0;
}
`;

const fragment = `
uniform vec3 uColor;
varying float vFade;
void main(void) {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r = dot(c, c);
  if (r > 1.0 || vFade < 0.01) discard;
  gl_FragColor = vec4(uColor, (1.0 - r * r) * 0.85 * vFade);
}
`;

/** How each kind falls: m/s down, m of sway, the flake's size (m), and its color. */
const kinds = {
  snow: { fall: 1.3, sway: 0.6, size: 0.05, color: [0.95, 0.96, 1] },
  hail: { fall: 13, sway: 0, size: 0.025, color: [0.88, 0.9, 0.94] },
};

type Kind = keyof typeof kinds;

/**
 * Snow and hail, each its own layer over the same points, so both show together in thundersnow
 * (specs/20-water.md#thunderstorms) and while one blends into the other: a draw for each falling.
 */
export class Snowfall {
  private layers: Record<Kind, { entity: Entity; material: ShaderMaterial }>;

  constructor(app: AppBase, count = 9000) {
    const positions: number[] = [];
    let seed = 11;
    const r = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < count; i++) positions.push(r() * 40, r() * 24, r() * 40);
    const mesh = new Mesh(app.graphicsDevice);
    mesh.setPositions(positions);
    mesh.update(PRIMITIVE_POINTS);
    const layer = (name: string) => {
      const material = new ShaderMaterial({ uniqueName: 'Snowfall', vertexGLSL: vertex, fragmentGLSL: fragment, attributes: { aPosition: SEMANTIC_POSITION } });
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
    this.layers = { snow: layer('Snowfall'), hail: layer('Hailfall') };
  }

  /**
   * Draws what's falling: `snow` and `hail` 0–1, the wind (m/s along x and z), and the screen's
   * pixels per meter at 1 m (its height over twice the tangent of half the field of view).
   */
  update(s: { time: number; snow: number; hail: number; wind: { x: number; z: number }; pixels: number; light: number }) {
    for (const kind of ['snow', 'hail'] as Kind[]) {
      const { entity, material: m } = this.layers[kind];
      const amount = s[kind];
      entity.enabled = amount > 0.02;
      if (!entity.enabled) continue;
      const k = kinds[kind];
      m.setParameter('uTime', s.time);
      // Flakes drift with the full wind; hail is barely pushed.
      m.setParameter('uWind', kind === 'hail' ? [s.wind.x * 0.15, s.wind.z * 0.15] : [s.wind.x * 0.8, s.wind.z * 0.8]);
      m.setParameter('uFall', k.fall);
      m.setParameter('uSway', k.sway);
      m.setParameter('uSize', k.size);
      m.setParameter('uPixels', s.pixels);
      m.setParameter('uAmount', amount);
      // Dimmer at night, lit a little by the town.
      const l = 0.25 + 0.75 * s.light;
      m.setParameter('uColor', k.color.map((v) => v * l));
    }
  }
}
