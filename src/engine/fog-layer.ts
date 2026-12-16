// Draws the fog that lies on the low ground (specs/12-day-and-night.md#how-it-lies): the engine's
// own fog step, replaced for every lit material by one that also measures each line of sight
// through the layer, and the same step for lights and overlays. Its measure is src/gameplay/fog.ts's.
import { Color, ShaderChunks, type AppBase } from 'playcanvas';
import { fogLayerGLSL, fogRules, type FogLayer } from '../gameplay/fog';

/**
 * The haze of the air (PlayCanvas's linear fog, its distance divided by `reach`) and the fog layer,
 * together: what the fog hides shows its color, hazed only for the air before it, and the rest is
 * hazed as ever. `thin`: how much of the layer counts where a material's haze is off: none, but for
 * lights. (The sky's dome and bands have theirs off, and are kilometers away.)
 */
const fogPS = (reach: string, thin = 0, bank = false) => `
float dBlendModeFogFactor = 1.0;
#if (FOG != NONE)
  #define FOG_THIN 1.0
  uniform vec3 fog_color;
  uniform float fog_start;
  uniform float fog_end;
#else
  #define FOG_THIN ${thin.toFixed(4)}
#endif
${fogLayerGLSL}
// How much the air leaves of a color, \`along\` of the way to what's drawn here.
float getFogFactor(float along) {
  #if (FOG != NONE)
    float depth = along * gl_FragCoord.z / gl_FragCoord.w / ${reach};
    return clamp((fog_end - depth) / (fog_end - fog_start), 0.0, 1.0);
  #else
    return 1.0;
  #endif
}
vec3 addFog(vec3 color) {
  #if (FOG != NONE)
    ${bank ? `// Fully hidden clouds must leave no depth in front of the sky haze.
    if (uSkyDeck.a == 1.0 && getFogFactor(1.0) == 0.0) discard;` : ''}
    vec3 haze = ${bank ? 'mix(fog_color, uSkyDeck.rgb, uSkyDeck.a)' : 'fog_color'} * dBlendModeFogFactor;
  #else
    vec3 haze = vec3(0.0);
  #endif
  color = mix(haze, color, getFogFactor(1.0));
  if (uFogLayer.x * FOG_THIN <= 0.0) return color;
  vec3 fog = fogAcross(view_position, vPositionW, FOG_THIN);
  return mix(color, mix(haze, uFogPaint * fog.z * dBlendModeFogFactor, getFogFactor(fog.y)), fog.x);
}
`;

/** For clouds and smoke: hazed at 1 ÷ `uFogReach` of the distance, so they fade toward the edge of what's drawn. */
export const cloudFogPS = `uniform float uFogReach;\n${fogPS('max(uFogReach, 1.0)')}`;

/** In overcast weather distant clouds merge into the deck behind them.
 * Smoke still fades to the ordinary haze over the land. */
export const bankFogPS = `uniform float uFogReach;
uniform vec4 uSkyDeck;
${fogPS('max(uFogReach, 1.0)', 0, true)}`;

/** For lamps and lit windows: with their haze off (at night), they shine through the layer too, dimmed. */
export const lampFogPS = fogPS('1.0', fogRules.lamps);

const overlay = (result: string, thin: number) => `
float dBlendModeFogFactor = 1.0;
${fogLayerGLSL}
vec3 addFog(vec3 color) {
  if (uFogLayer.x <= 0.0) return color;
  float hidden = fogAcross(view_position, vPositionW, ${thin.toFixed(4)}).x;
  return ${result};
}
`;
/** For light added onto what's there (pools, halos): the layer dims it. */
export const addedFogPS = overlay('color * (1.0 - hidden)', fogRules.lamps);
/** For what darkens what's there (ground shadows, skid marks): the layer fades it out. */
export const darkenFogPS = overlay('mix(color, vec3(1.0), hidden)', 1);

/** What the shaders are given each frame. */
export interface FogLook {
  layer: FogLayer;
  /** How far its top has drifted on the wind, m. */
  drift: { x: number; z: number };
  /** The camera's height, and how far it is above the top, 0–1. */
  eye: number;
  above: number;
  paint: [number, number, number];
}

/** Puts the layer into every lit material's fog (call before any is drawn), and returns what feeds it. */
export function useFogLayer(app: AppBase) {
  const device = app.graphicsDevice;
  ShaderChunks.get(device, 'glsl').set('fogPS', fogPS('1.0'));
  const layer = device.scope.resolve('uFogLayer'),
    drift = device.scope.resolve('uFogDrift'),
    paint = device.scope.resolve('uFogPaint');
  const l = new Float32Array(4),
    d = new Float32Array(3),
    p = new Float32Array(3);
  const linear = new Color();
  const give = () => {
    layer.setValue(l);
    drift.setValue(d);
    paint.setValue(p);
  };
  give();
  return (look: FogLook) => {
    const { density, top, soft } = look.layer;
    // Level with its top, the top lies flat: rolling there, it would show a line across the view.
    const near = Math.min(1, Math.abs(look.eye - top) / 60);
    l[0] = density;
    l[1] = top;
    l[2] = soft;
    l[3] = fogRules.swell * near * near * (3 - 2 * near);
    d[0] = look.drift.x;
    d[1] = look.drift.z;
    d[2] = look.above;
    linear.set(look.paint[0], look.paint[1], look.paint[2]).linear();
    p[0] = linear.r;
    p[1] = linear.g;
    p[2] = linear.b;
    give();
  };
}
