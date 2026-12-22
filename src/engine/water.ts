// Draws the water. The bay is a grid of Gerstner waves that follows the camera, plus flat water
// out to the horizon, colored by the depth of the floor below, with foam on the shore, on storm
// crests and on boats' wakes, sky reflection and sun glints; ripples spread from anything
// moving in it, and wakes from boats. Creeks shimmer
// downhill. Rain falls as streaks around the camera. All in custom shaders, no textures
// except a depth map made from the terrain heights.
import {
  type AppBase,
  BLEND_ADDITIVE,
  BLEND_NORMAL,
  CULLFACE_NONE,
  Entity,
  FILTER_LINEAR,
  ADDRESS_CLAMP_TO_EDGE,
  Mesh,
  MeshInstance,
  PIXELFORMAT_R8,
  PRIMITIVE_LINES,
  SEMANTIC_NORMAL,
  SEMANTIC_POSITION,
  ShaderMaterial,
  Texture,
} from 'playcanvas';
import type { Terrain } from '../world/map';
import { flatSea, swellUniforms, waveShaderSource, waveUniforms, type OceanField, type Ripple, type Wave } from '../gameplay/water';
import { wakeShaderSource } from '../gameplay/wakes';
import { iceRules, type IceField } from '../gameplay/ice';
import { shapeShareGLSL } from '../gameplay/snow';
import { fogLayerGLSL } from '../gameplay/fog';
import { markContactSurface } from './contact-depth';
import { depthPull, relativeProjectionVS } from './meshes';

/** Deepest water the depth map records, in meters. */
const maxDepth = 16;
// Keep one metre of dry bank in the existing R8 texture. Linear filtering
// then finds the waterline between samples before we clamp depth to zero.
const bank = 1;
export function depthByte(height: number) {
  return Math.round(Math.max(0, Math.min(1, (bank - height) / (maxDepth + bank))) * 255);
}

/** The first grid point lies at the center of the first texel. */
export function waterGrid(grid: Pick<Terrain, 'minX' | 'minZ' | 'cell' | 'cols' | 'rows'>) {
  return [grid.minX - grid.cell / 2, grid.minZ - grid.cell / 2, 1 / (grid.cols * grid.cell), 1 / (grid.rows * grid.cell)];
}

const floorShader = `
uniform sampler2D uDepth;
uniform vec4 uTerrain;
float floorDepth(vec2 p) {
  vec2 uv = (p - uTerrain.xy) * uTerrain.zw;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return ${maxDepth.toFixed(1)};
  return max(0.0, texture2D(uDepth, uv).r * ${(maxDepth + bank).toFixed(1)} - ${bank.toFixed(1)});
}
`;

/** The water fades to clear over this last depth at the waterline, in meters. */
export const shoreFade = 0.15;

export interface WaterLook {
  time: number;
  waves: Wave[];
  /** The Pacific swell. */
  swell: Wave[];
  ripples: Ripple[];
  /** The wakes nearest the camera, packed for the shader (see Wakes.uniforms). */
  wakes: { rings: Float32Array; shape: Float32Array; wash: Float32Array };
  wind: number;
  rain: number;
  /** The rain blown across as it falls, m/s along x and z, and the share of it falling in this gust's wave (see rainInWind). */
  rainDrift?: { x: number; z: number };
  rainShown?: number;
  sunDirection: [number, number, number];
  sunColor: [number, number, number];
  ambient: [number, number, number];
  sky: [number, number, number];
  fogColor: [number, number, number];
  fog: [number, number];
  /** The camera frame (High's post-processing) encodes the frame again after the water: its fog aims to match. */
  doubleGamma?: boolean;
}

const common = `
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }
vec3 srgb(vec3 c) { return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)); }
// On High the camera frame encodes the frame for the screen after the water has encoded itself:
// the fog is aimed lower there, so it comes out matching the scene's (the water's own colors were
// tuned by eye as they come out).
uniform float uDoubleGamma;
vec3 fogLin(vec3 c) { return uDoubleGamma > 0.5 ? lin(lin(c)) : lin(c); }
uniform vec3 uFogColor;
uniform vec2 uFog;
${fogLayerGLSL}
// Linear fog and the fog layer, as the rest of the scene (src/engine/fog-layer.ts). Returns the
// color, and how much of the water is hidden.
float airAt(float dist) { return clamp((dist - uFog.x) / max(1.0, uFog.y - uFog.x), 0.0, 1.0); }
vec4 fogOver(vec3 color, vec3 eye, vec3 at) {
  float dist = distance(eye, at), air = airAt(dist);
  vec3 haze = fogLin(uFogColor);
  color = mix(color, haze, air);
  vec3 fog = fogAcross(eye, at, 1.0);
  vec3 paint = uDoubleGamma > 0.5 ? lin(uFogPaint) : uFogPaint;
  return vec4(mix(color, mix(paint * fog.z, haze, airAt(dist * fog.y)), fog.x), 1.0 - (1.0 - air) * (1.0 - fog.x));
}
`;

const iceShader = `
uniform sampler2D uIce;
uniform vec4 uIceRect;
uniform float uIceOn;
// The ice's grid (src/gameplay/ice.ts): 0 open water, else 1 + 2 × m to open water, over 255.
float iceAt(vec2 p) {
  if (uIceOn < 0.5) return 0.0;
  vec2 uv = (p - uIceRect.xy) * uIceRect.zw;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
  return texture2D(uIce, uv).r;
}
`;

// Water as a surface to ambient occlusion (specs/35-graphics.md#by-graphics-level), which works
// from each pixel's depth: the view depth handed to the fragment shader, which writes it in the
// depth pass and, where the device draws the depth alongside the color, in the main pass.
const viewDepthVS = `
uniform mat4 matrix_view;
varying float vViewDepth;
`;
const surfaceDepthPS = `
#ifdef PREPASS_PASS
#include "floatAsUintPS"
#endif
#include "sceneTexturesPS"
varying float vViewDepth;
`;

const waterVertex = `
attribute vec3 aPosition;
uniform mat4 matrix_model;
uniform mat4 matrix_viewProjection;
${relativeProjectionVS}
uniform vec3 view_position;
${floorShader}
uniform sampler2D uExposure;
uniform vec4 uOcean;
uniform float uFlat;
${waveShaderSource()}
${wakeShaderSource()}
${iceShader}
varying vec3 vWorld;
varying vec2 vBase;
varying float vDepth;
varying float vExposure;
${viewDepthVS}
float exposureAt(vec2 p) {
  vec2 uv = (p - uOcean.xy) * uOcean.zw;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
  return texture2D(uExposure, uv).r;
}
void main(void) {
  vec4 w = matrix_model * vec4(aPosition, 1.0);
  vec2 base = w.xz;
  float depth = floorDepth(base);
  float exposure = exposureAt(base);
  // Waves fade out far away, where the grid gives way to flat water.
  float fade = (1.0 - uFlat) * (1.0 - smoothstep(350.0, 580.0, distance(base, view_position.xz)));
  // No waves under the ice, easing out toward its edge (specs/48-seasons.md#how-ice-behaves).
  fade *= 1.0 - smoothstep(0.01, 0.1, iceAt(base));
  float shallow = clamp(depth / 2.0, 0.0, 1.0);
  float open = exposure * clamp(depth / 3.0, 0.0, 1.0);
  // The Gerstner waves move this point of water sideways into crests, and up and down; ripples
  // and wakes lift it where it ends up (as seaSurface in src/gameplay/water.ts).
  if (fade > 0.0) {
    vec3 o = seaOffset(base, shallow, open) * fade;
    w.xz += o.xz;
    w.y += o.y + (rippleHeight(w.xz) + wakeHeight(w.xz) * shallow) * fade;
  }
  vWorld = w.xyz;
  vBase = base;
  vDepth = depth;
  vExposure = exposure;
  vViewDepth = -(matrix_view * w).z;
  gl_Position = projectRelative(w);
  // The water is clear wherever the ground is at or above it (see the shore fade below), so it
  // can win a near tie with a beach or mudflat. Otherwise the two flicker against each other.
  ${depthPull('2.0')}
}
`;

export const waterFragment = `
${common}
uniform vec3 view_position;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbient;
uniform vec3 uSky;
// From the device: whether the water mirrors the sky (its z), and the sky they reflect (car-paint.ts).
uniform vec4 uDetail;
uniform vec4 uPaintSky;
uniform float uWind;
uniform float uRain;
uniform float uFlat;
uniform float uGridHalf;
${waveShaderSource(true)}
${wakeShaderSource()}
${iceShader}
varying vec3 vWorld;
varying vec2 vBase;
varying float vDepth;
varying float vExposure;
${floorShader}
${surfaceDepthPS}

// Small wind ripples, for sparkle: four running in skewed directions at unrelated lengths. Two
// lined up with the map's axes crossed in a checkerboard of glints.
vec2 ripple(vec2 p, vec2 dir, float k, float speed) {
  return dir * cos(dot(p, dir) * k - uTime * speed) * resolvedWave(dir * k);
}
vec2 chop(vec2 p) {
  vec2 g = ripple(p, vec2(0.93, 0.37), 2.3, 3.1) + ripple(p, vec2(-0.29, 0.96), 2.9, 2.7)
    + ripple(p, vec2(0.62, -0.78), 1.7, 2.3) * 0.8 + ripple(p, vec2(-0.85, -0.53), 3.7, 3.6) * 0.6;
  return (0.014 + uWind * 0.0028) * g;
}

// Smooth value noise (0–1) stretched about five times along one diagonal: foam's streaks,
// drifting slowly.
float hash12(vec2 c) { return fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453); }
float valueNoise(vec2 q) {
  vec2 i = floor(q), f = fract(q);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
float streakNoise(vec2 p) {
  vec2 q = vec2(dot(p, vec2(0.8, 0.6)) * 0.12, dot(p, vec2(-0.6, 0.8)) * 0.6) + vec2(uTime * 0.05, 0.0);
  return 0.65 * valueNoise(q) + 0.35 * valueNoise(q * 2.3 + 17.0);
}

void main(void) {
  // Derivatives need the whole pixel quad, including the grid seam.
  wavePixel = vec4(dFdx(vBase), dFdy(vBase));
  vec2 p = vWorld.xz;
  // The flat water stops where the wave grid takes over, so it can't show in a trough.
  if (uFlat > 0.5 && max(abs(p.x - view_position.x), abs(p.y - view_position.z)) < uGridHalf) discard;
  // How much of the water is drawn here, fading out over a beach; it's a surface to the
  // occlusion wherever it's mostly drawn.
  float shore = smoothstep(0.0, ${shoreFade.toFixed(2)}, floorDepth(p));
  float surface = step(0.5, shore);
#ifdef PREPASS_PASS
  if (surface < 0.5) discard;
  gl_FragColor = float2vec4(vViewDepth);
  return;
#endif
  float near = 1.0 - uFlat;
  float calm = clamp(vDepth / 2.0, 0.0, 1.0);
  // The waves' and swell's shape at the point of water drawn here.
  vec4 sea = seaShape(vBase, calm, vExposure * clamp(vDepth / 3.0, 0.0, 1.0));
  vec2 g = sea.xy + chop(p);
  float dist = distance(view_position, vWorld);
  // Ice (specs/48-seasons.md#ice): pale and slightly blue, glossy where it's bare, drifted with
  // snow, and grey and darker toward its thin edge.
  float ice = iceAt(vBase);
  if (ice > 0.02) {
    float meters = (ice * 255.0 - 1.0) * 0.5;
    float thick = smoothstep(0.0, 60.0, meters);
    vec3 iceColor = mix(lin(vec3(0.4, 0.49, 0.55)), lin(vec3(0.62, 0.77, 0.86)), thick);
    float drift = 0.5 + 0.5 * sin(p.x * 0.013 + sin(p.y * 0.009) * 3.0) * cos(p.y * 0.011 - p.x * 0.004);
    drift = drift * 0.7 + 0.3 * (0.5 + 0.5 * sin(p.x * 0.07 + p.y * 0.05) * sin(p.y * 0.09 - p.x * 0.03));
    float snowy = smoothstep(0.6, 0.82, drift) * thick;
    iceColor = mix(iceColor, lin(vec3(0.9, 0.93, 0.97)), snowy);
    vec3 up = vec3(0.0, 1.0, 0.0);
    vec3 iv = normalize(view_position - vWorld);
    vec3 isun = lin(uSunColor);
    vec3 icolor = iceColor * (lin(uAmbient) + isun * max(uSunDir.y, 0.0) * 0.8);
    // Bare ice mirrors the sky and glints in the sun.
    float ifres = 0.04 + 0.96 * pow(1.0 - clamp(iv.y, 0.0, 1.0), 5.0);
    icolor = mix(icolor, lin(uSky), ifres * 0.35 * (1.0 - snowy));
    icolor += isun * pow(max(dot(up, normalize(uSunDir + iv)), 0.0), 60.0) * 0.6 * (1.0 - snowy);
    if (view_position.y < vWorld.y) icolor = lin(vec3(0.05, 0.12, 0.15));
    vec4 ifogged = fogOver(icolor, view_position, vWorld);
    icolor = ifogged.rgb;
    // A frosty white line where it meets open water.
    icolor = mix(icolor, lin(vec3(0.88, 0.92, 0.95)), (1.0 - smoothstep(0.02, 0.05, ice)) * 0.6 * (1.0 - ifogged.a));
    gl_FragColor = vec4(srgb(icolor), shore);
    writeSceneTextureDepth(vViewDepth, surface);
    return;
  }
  // Wakes close by: their slopes, and foam on their young crests.
  float wakeFoam = 0.0;
  if (near > 0.5 && dist < 320.0) {
    vec3 wake = wakeShape(p) * calm;
    // Drawn twice as steep as they are, so the ridges catch the light from a chase camera.
    g += wake.xy * 2.0;
    wakeFoam = smoothstep(0.1, 0.3, wake.z) * (1.0 - smoothstep(200.0, 320.0, dist));
  }
  g *= mix(0.3, 1.0, near);
  vec3 n = normalize(vec3(-g.x, mix(1.0, sea.w, near), -g.y));
  vec3 v = normalize(view_position - vWorld);
  bool below = view_position.y < vWorld.y;
  if (below) n = -n;
  float facing = clamp(dot(n, v), 0.0, 1.0);
  float fresnel = 0.02 + 0.98 * pow(1.0 - facing, 5.0);
  // How deep the floor is under this pixel: the far flat water's cells are kilometres across,
  // so a depth from their corners turned a whole cell by any shore shallow (a hard seabed line).
  float here = floorDepth(p);
  // Sand lightens the shallows. Keep a band of green over the submerged shelf.
  vec3 shallow = lin(vec3(0.40, 0.69, 0.61));
  vec3 shelf = lin(vec3(0.14, 0.49, 0.51));
  vec3 deep = lin(vec3(0.04, 0.19, 0.33));
  vec3 base = mix(shallow, shelf, smoothstep(0.0, 2.0, here));
  base = mix(base, deep, smoothstep(1.5, 6.0, here));
  vec3 sun = lin(uSunColor);
  vec3 lit = base * (lin(uAmbient) + sun * max(dot(n, uSunDir), 0.0) * 0.55);
  vec3 color = mix(lit, lin(uSky), fresnel * 0.55);
  if (uDetail.z > 0.5) {
    // The sky each wave turns toward: pale at the horizon, deep blue overhead, gray under cloud
    // (specs/35-graphics.md#water-reflections). A wave seen edge on never mirrors below the horizon.
    float up = abs(reflect(-v, n).y);
    vec3 high = mix(uPaintSky.rgb * vec3(0.2, 0.42, 0.8), uPaintSky.rgb * 0.8, uPaintSky.a);
    vec3 mirrored = mix(uPaintSky.rgb, high, smoothstep(0.02, 0.6, up));
    color = mix(lit * 0.94, mirrored, below ? 0.0 : min(0.85, 0.05 + fresnel * 0.95));
  }
  vec3 h = normalize(uSunDir + v);
  color += sun * pow(max(dot(n, h), 0.0), 140.0) * 1.2 * (1.0 - uRain * 0.7);
  // Deep water keeps wind-driven whitecaps. Only shallows and wake crests
  // need the two octaves of lace and the phase of the breaking swell.
  float crest = (1.0 - smoothstep(0.55, 0.8, sea.z)) * smoothstep(6.0, 12.0, uWind);
  float foam = crest * near;
  float wash = 1.0;
  if (near > 0.0 && (here < 6.0 || wakeFoam > 0.0)) {
    float lace = streakNoise(p);
    float fringe = here + (lace - 0.5) * 0.18;
    float shore = 1.0 - smoothstep(0.08, 0.6, fringe);
    // Increasing time moves the thin lip toward decreasing depth.
    float band = smoothstep(0.1, 0.92, sin(here * 15.0 + uTime * 1.6 + lace * 3.0));
    float streaks = smoothstep(0.2, 0.8, lace);
    // A thin film drains first between streaks. Vary how far the
    // seabed shows through instead of tracing every grid corner in white.
    wash = smoothstep(0.0, mix(0.52, 0.18, streaks), here);
    // Match the flat water before the edge of the moving grid.
    wash = mix(wash, 1.0, smoothstep(320.0, 520.0, dist));
    float breakers = surf(vBase, here, vExposure) * (0.46 + 0.54 * streaks);
    float lip = shore * (0.12 + 0.88 * band) * (0.15 + 0.85 * streaks);
    foam = clamp(lip + crest + breakers + wakeFoam * (0.65 + 0.35 * streaks), 0.0, 1.0);
  }
  color = mix(color, lin(vec3(0.95, 0.97, 0.98)) * (lin(uAmbient) + sun * 0.6), foam * 0.85);
  float alpha = mix(0.5, 0.94, smoothstep(0.0, 6.0, here));
  if (below) {
    color = mix(lin(vec3(0.10, 0.36, 0.42)), lin(uSky), 0.25 * facing);
    alpha = 0.85;
  }
  vec4 fogged = fogOver(color, view_position, vWorld);
  color = fogged.rgb;
  alpha = max(alpha, foam);
  // Fogged water is as opaque as its fog: far off, nothing behind it (the sky dome's pale foot,
  // where no seabed is drawn) shows through as bright patches.
  alpha = max(alpha, fogged.a);
  // Fade to clear over the last ${shoreFade * 100} cm of depth. There the surface all but meets a gently
  // sloping beach or mudflat, and the two would fight in the depth buffer and flicker.
  if (!below) alpha *= smoothstep(0.0, ${shoreFade.toFixed(2)}, here) * wash;
  gl_FragColor = vec4(srgb(color), alpha);
  writeSceneTextureDepth(vViewDepth, surface);
}
`;

const creekVertex = `
attribute vec3 aPosition;
attribute vec3 aNormal;
uniform mat4 matrix_model;
uniform mat4 matrix_viewProjection;
${relativeProjectionVS}
varying vec3 vWorld;
varying vec3 vNormal;
${viewDepthVS}
void main(void) {
  vec4 w = matrix_model * vec4(aPosition, 1.0);
  vWorld = w.xyz;
  vNormal = aNormal;
  vViewDepth = -(matrix_view * w).z;
  // Creeks lie 7 cm above the ground: drawn like a decal on it, so they never flicker.
  gl_Position = projectRelative(w);
  ${depthPull('4.0')}
}
`;

const creekFragment = `
${common}
uniform vec3 view_position;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbient;
uniform float uTime;
// Winter's town snow (cm at share 1, 0 in summer): creeks freeze where their snow share is over 0.1.
uniform float uCreekSnow;
// Where the creeks keep running all winter (x, z, radius): Redwood Creek through Muir Woods.
uniform vec3 uCreekThaw;
${shapeShareGLSL()}
varying vec3 vWorld;
varying vec3 vNormal;
${surfaceDepthPS}
void main(void) {
  // The creeks are solid, so the depth pass draws them: with their depth, not their color.
#ifdef PREPASS_PASS
  gl_FragColor = float2vec4(vViewDepth);
  return;
#endif
  if (uCreekSnow > 0.0 && snowHeightShare(vWorld.y) > 0.1 && distance(vWorld.xz, uCreekThaw.xy) > uCreekThaw.z) {
    // Frozen over: white frost on dull blue-grey ice.
    float frost = 0.5 + 0.5 * sin(vWorld.x * 0.9 + sin(vWorld.z * 0.7) * 2.0);
    vec3 ice = mix(lin(vec3(0.62, 0.72, 0.8)), lin(vec3(0.9, 0.93, 0.96)), frost * 0.6);
    vec3 lit = ice * (lin(uAmbient) + lin(uSunColor) * max(dot(vNormal, uSunDir), 0.0) * 0.7);
    gl_FragColor = vec4(srgb(fogOver(lit, view_position, vWorld).rgb), 1.0);
    writeSceneTextureDepth(vViewDepth, 1.0);
    return;
  }
  // Water runs downhill: along the slope of the ground under it.
  vec2 down = -vNormal.xz;
  float l = length(down);
  down = l > 0.001 ? down / l : vec2(0.0, 1.0);
  vec2 across = vec2(-down.y, down.x);
  float along = dot(vWorld.xz, down);
  float wobble = sin(dot(vWorld.xz, across) * 3.0 + along * 0.7) * 0.6;
  float stripes = 0.5 + 0.5 * sin(along * 2.2 - uTime * 3.0 + wobble);
  vec3 base = mix(lin(vec3(0.25, 0.52, 0.62)), lin(vec3(0.62, 0.82, 0.88)), stripes * stripes * 0.7);
  vec3 sun = lin(uSunColor);
  vec3 color = base * (lin(uAmbient) + sun * max(dot(vNormal, uSunDir), 0.0) * 0.6);
  gl_FragColor = vec4(srgb(fogOver(color, view_position, vWorld).rgb), 1.0);
  writeSceneTextureDepth(vViewDepth, 1.0);
}
`;

const rainVertex = `
attribute vec3 aPosition;
uniform mat4 matrix_viewProjection;
uniform vec3 view_position;
uniform float uTime;
// Blown across as it falls (m/s along x and z), and the share of streaks falling in this wave.
uniform vec2 uDrift;
uniform float uShown;
varying float vFade;
void main(void) {
  // Each streak's own column of rain, wrapped in a 40 m box around the camera, carried along by the wind.
  vec3 p = aPosition;
  float fall = mod(p.y - uTime * 9.0, 24.0) - 8.0;
  vec2 blown = p.xz + uDrift * uTime;
  vec3 w = vec3(view_position.x + mod(blown.x - view_position.x + 20.0, 40.0) - 20.0,
                view_position.y + fall,
                view_position.z + mod(blown.y - view_position.z + 20.0, 40.0) - 20.0);
  // The streak's two ends: the top vertex sits 0.6 m above, upwind, along the way it falls.
  if (fract(p.y * 13.7) > 0.5) {
    w.y += 0.6;
    w.xz -= uDrift * (0.6 / 9.0);
  }
  // In the lull between gusts some streaks stop.
  float seed = fract(sin(dot(floor(p.xz * 37.0), vec2(12.9898, 78.233))) * 43758.5453);
  vFade = (1.0 - smoothstep(12.0, 20.0, distance(w.xz, view_position.xz))) * step(seed, uShown);
  gl_Position = matrix_viewProjection * vec4(w, 1.0);
}
`;

const rainFragment = `
uniform float uRain;
varying float vFade;
void main(void) {
  gl_FragColor = vec4(vec3(0.55, 0.6, 0.65) * uRain * 0.55 * vFade, 1.0);
}
`;

/** Shared look parameters for the bay and creek shaders. */
function setLook(m: ShaderMaterial, look: WaterLook) {
  m.setParameter('uTime', look.time);
  m.setParameter('uSunDir', look.sunDirection);
  m.setParameter('uSunColor', look.sunColor);
  m.setParameter('uAmbient', look.ambient);
  m.setParameter('uSky', look.sky);
  m.setParameter('uFogColor', look.fogColor);
  m.setParameter('uFog', look.fog);
  m.setParameter('uDoubleGamma', look.doubleGamma ? 1 : 0);
  m.setParameter('uWind', look.wind);
  m.setParameter('uRain', look.rain);
}

export class WaterRenderer {
  readonly material: ShaderMaterial;
  readonly creeks: ShaderMaterial;
  private grid: Entity;
  private spacing: number;
  private rain: Entity;
  private rainMaterial: ShaderMaterial;

  constructor(
    private readonly app: AppBase,
    terrain: Terrain,
    detail: number,
    ocean: OceanField,
  ) {
    const device = app.graphicsDevice;
    // A depth map of the floor, from the terrain heights. Its pixels are let go once they're on
    // the graphics chip, and made again after a graphics reset (specs/35-graphics.md#memory).
    const depthMap = (into: Uint8Array) => {
      for (let i = 0; i < into.length; i++) into[i] = depthByte(terrain.height(i));
      return into;
    };
    const data = depthMap(new Uint8Array(terrain.cols * terrain.rows));
    const depth = new Texture(device, {
      width: terrain.cols,
      height: terrain.rows,
      format: PIXELFORMAT_R8,
      mipmaps: false,
      minFilter: FILTER_LINEAR,
      magFilter: FILTER_LINEAR,
      addressU: ADDRESS_CLAMP_TO_EDGE,
      addressV: ADDRESS_CLAMP_TO_EDGE,
      levels: [data],
    });
    depth.setReleaseSourceAfterUpload();
    device.on('devicerestored', () => {
      depthMap(depth.lock() as Uint8Array);
      depth.unlock();
      depth.setReleaseSourceAfterUpload();
    });
    this.material = new ShaderMaterial({
      uniqueName: 'BayWater',
      vertexGLSL: waterVertex,
      fragmentGLSL: waterFragment,
      attributes: { aPosition: SEMANTIC_POSITION },
    });
    this.material.blendType = BLEND_NORMAL;
    this.material.cull = CULLFACE_NONE;
    this.material.depthWrite = true;
    // Its surface goes in the depth for ambient occlusion, see-through as it is: in the depth
    // pass, and where the main pass draws the depth (High), there too. A ShaderMaterial writes
    // only its color unless told otherwise.
    markContactSurface(this.material);
    this.material.sceneTexturesWrite = true;
    this.material.setParameter('uDepth', depth);
    // How open each patch of water is to the Pacific swell.
    const exposure = new Texture(device, {
      width: ocean.cols,
      height: ocean.rows,
      format: PIXELFORMAT_R8,
      mipmaps: false,
      minFilter: FILTER_LINEAR,
      magFilter: FILTER_LINEAR,
      addressU: ADDRESS_CLAMP_TO_EDGE,
      addressV: ADDRESS_CLAMP_TO_EDGE,
      levels: [Uint8Array.from(ocean.data, (v) => Math.round(Math.max(0, Math.min(1, v)) * 255))],
    });
    this.material.setParameter('uExposure', exposure);
    this.material.setParameter('uOcean', waterGrid(ocean));
    this.material.setParameter('uTerrain', waterGrid(terrain));
    this.material.setParameter('uFlat', 0);
    // No ice until winter: a single open texel.
    this.material.setParameter('uIceOn', 0);
    this.material.setParameter('uIce', new Texture(device, { width: 1, height: 1, format: PIXELFORMAT_R8, mipmaps: false, levels: [new Uint8Array(1)] }));
    this.material.setParameter('uIceRect', [0, 0, 1, 1]);
    this.material.update();

    // A grid 1.2 km across that follows the camera, snapped to its spacing.
    const n = detail > 1000 ? 240 : 140;
    this.spacing = 1200 / n;
    this.grid = this.mesh('Bay waves', n, this.spacing, 0, false);
    // The grid sits within half a spacing of the camera; the flat water starts just inside its edge.
    this.material.setParameter('uGridHalf', 600 - this.spacing);
    // Flat water out to the horizon, a little below the calm grid at its edge.
    const sea = flatSea(terrain);
    const far = this.mesh('Bay', sea.cells, sea.spacing, -0.06, true);
    far.setPosition(sea.x, 0, sea.z);

    this.creeks = new ShaderMaterial({
      uniqueName: 'CreekWater',
      vertexGLSL: creekVertex,
      fragmentGLSL: creekFragment,
      attributes: { aPosition: SEMANTIC_POSITION, aNormal: SEMANTIC_NORMAL },
    });
    this.creeks.sceneTexturesWrite = true;
    this.creeks.setParameter('uCreekSnow', 0);
    this.creeks.setParameter('uCreekThaw', [0, 0, -1]);
    this.creeks.update();

    // Rain: 900 streaks, two vertices each, animated in the shader.
    const positions: number[] = [];
    let seed = 7;
    const r = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 900; i++) {
      const x = r() * 40,
        y = r() * 24,
        z = r() * 40;
      // fract(y·13.7) tells the shader which end is which.
      const bottom = Math.floor(y * 13.7) / 13.7 + 0.1 / 13.7,
        top = Math.floor(y * 13.7) / 13.7 + 0.9 / 13.7;
      positions.push(x, bottom, z, x, top, z);
    }
    const rainMesh = new Mesh(device);
    rainMesh.setPositions(positions);
    rainMesh.update(PRIMITIVE_LINES);
    this.rainMaterial = new ShaderMaterial({
      uniqueName: 'Rain',
      vertexGLSL: rainVertex,
      fragmentGLSL: rainFragment,
      attributes: { aPosition: SEMANTIC_POSITION },
    });
    this.rainMaterial.blendType = BLEND_ADDITIVE;
    this.rainMaterial.depthWrite = false;
    this.rainMaterial.update();
    this.rain = new Entity('Rain');
    const rainInstance = new MeshInstance(rainMesh, this.rainMaterial);
    rainInstance.cull = false;
    this.rain.addComponent('render', { meshInstances: [rainInstance], castShadows: false, receiveShadows: false });
    this.rain.enabled = false;
    app.root.addChild(this.rain);
  }

  private mesh(name: string, n: number, spacing: number, y: number, flat: boolean) {
    const positions: number[] = [];
    const indices: number[] = [];
    const half = (n * spacing) / 2;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) positions.push(i * spacing - half, y, j * spacing - half);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const a = j * (n + 1) + i,
          b = a + 1,
          c = a + n + 1,
          d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    const mesh = new Mesh(this.app.graphicsDevice);
    mesh.setPositions(positions);
    mesh.setIndices(indices.length > 65535 ? new Uint32Array(indices) : new Uint16Array(indices));
    mesh.update();
    const instance = new MeshInstance(mesh, this.material);
    instance.setParameter('uFlat', flat ? 1 : 0);
    // Waves lift the moving grid above its mesh bounds: never cull it.
    if (!flat) instance.cull = false;
    const entity = new Entity(name);
    entity.addComponent('render', { meshInstances: [instance], castShadows: false, receiveShadows: false });
    this.app.root.addChild(entity);
    return entity;
  }

  /** Where the creeks keep running in winter (Redwood Creek through Muir Woods), or nowhere. */
  setCreekThaw(thaw: { x: number; z: number; radius: number } | null) {
    this.creeks.setParameter('uCreekThaw', thaw ? [thaw.x, thaw.z, thaw.radius] : [0, 0, -1]);
  }

  /**
   * Shows the bay's ice (specs/48-seasons.md#ice), from its grid with any holes opened, or none.
   * Call it again when holes open or refreeze.
   */
  setIce(ice: IceField | null) {
    // The creeks freeze with the bay, by their own height.
    this.creeks.setParameter('uCreekSnow', ice ? 1 : 0);
    const m = this.material;
    if (!ice) {
      m.setParameter('uIceOn', 0);
      return;
    }
    const data = ice.picture();
    if (!this.iceTexture || this.iceTexture.width !== ice.cols) {
      this.iceTexture?.destroy();
      this.iceTexture = new Texture(this.app.graphicsDevice, {
        name: 'Bay ice',
        width: ice.cols,
        height: ice.rows,
        format: PIXELFORMAT_R8,
        mipmaps: false,
        minFilter: FILTER_LINEAR,
        magFilter: FILTER_LINEAR,
        addressU: ADDRESS_CLAMP_TO_EDGE,
        addressV: ADDRESS_CLAMP_TO_EDGE,
        levels: [data],
      });
    } else {
      (this.iceTexture.lock() as Uint8Array).set(data);
      this.iceTexture.unlock();
    }
    const r = iceRules;
    // Each cell's texel centered on its point of the grid.
    m.setParameter('uIce', this.iceTexture);
    m.setParameter('uIceRect', [r.minX - r.cell / 2, r.minZ - r.cell / 2, 1 / (ice.cols * r.cell), 1 / (ice.rows * r.cell)]);
    m.setParameter('uIceOn', 1);
  }
  private iceTexture: Texture | null = null;

  update(camera: { x: number; y: number; z: number }, look: WaterLook) {
    const s = this.spacing;
    this.grid.setPosition(Math.round(camera.x / s) * s, 0, Math.round(camera.z / s) * s);
    const u = waveUniforms(look.waves);
    const m = this.material;
    m.setParameter('uWaves[0]', u.waves);
    m.setParameter('uPhases', u.phases);
    m.setParameter('uChop', u.chop);
    const sw = swellUniforms(look.swell);
    m.setParameter('uSwell[0]', sw.waves);
    m.setParameter('uSwellPhases', [...sw.phases, sw.total]);
    m.setParameter('uSwellChop', sw.chop);
    m.setParameter(`uWakes[0]`, look.wakes.rings);
    m.setParameter(`uWakeShape[0]`, look.wakes.shape);
    m.setParameter(`uWakeWash[0]`, look.wakes.wash);
    const ripples = new Float32Array(16 * 4);
    look.ripples.slice(-16).forEach((r, i) => ripples.set([r.x, r.z, look.time - r.t0, r.strength], i * 4));
    // Unused slots are far in the past, so they add nothing.
    for (let i = look.ripples.length; i < 16; i++) ripples[i * 4 + 2] = 99;
    m.setParameter('uRipples[0]', ripples);
    setLook(m, look);
    setLook(this.creeks, look);
    this.rain.enabled = look.rain > 0.02;
    this.rainMaterial.setParameter('uTime', look.time);
    this.rainMaterial.setParameter('uRain', look.rain);
    this.rainMaterial.setParameter('uDrift', [look.rainDrift?.x ?? 0, look.rainDrift?.z ?? 0]);
    this.rainMaterial.setParameter('uShown', look.rainShown ?? 1);
  }
}
