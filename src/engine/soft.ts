// Soft smoke, spray and clouds (specs/35-graphics.md#soft-smoke-spray-and-clouds): round shapes
// whose shader thins them out where they turn away from the eye, in ragged wisps cut by the
// surfaces' noise, with no more draw calls. Low and Medium draw them solid.
import { BLEND_NONE, BLEND_NORMAL, Color as Rgb, SEMANTIC_ATTR12, SEMANTIC_ATTR13, type GraphicsDevice, type StandardMaterial } from 'playcanvas';
import { detailRules } from '../gameplay/surface-detail';
import { MeshData, type Color } from '../world/lowpoly';
import { glowMaterial, lowPolyMaterial } from './meshes';

/** Ragged wisps, about -0.8 to 0.8 and 0 on average, at `p`. */
/**
 * The wisps' three layers of noise: how fine each is, how much it counts, and its own turn in
 * space. The noise lies on a square lattice, so layers turned alike line up into a checkerboard
 * on a big puff. Every layer changes in all three directions: noise laid flat through a puff
 * draws streaks along the direction it doesn't change in.
 */
export const wispLayers = [
  { scale: 0.55, share: 0.9, turn: turned(0.6, 0.9, 0.35) },
  { scale: 1.27, share: 0.62, turn: turned(1.35, 0.4, 1.1) },
  { scale: 3.1, share: 0.28, turn: turned(0.25, 1.2, 2.05) },
] as const;

/** A turn about y, then x, then z, as the rows of its matrix. */
function turned(y: number, x: number, z: number) {
  const [cy, sy, cx, sx, cz, sz] = [Math.cos(y), Math.sin(y), Math.cos(x), Math.sin(x), Math.cos(z), Math.sin(z)];
  return [
    [cz * cy - sz * sx * sy, -sz * cx, cz * sy + sz * sx * cy],
    [sz * cy + cz * sx * sy, cz * cx, sz * sy - cz * sx * cy],
    [-cx * sy, sx, cx * cy],
  ];
}

const layerGLSL = (k: number, p: string) => {
  const { scale, turn } = wispLayers[k];
  return `softNoise3(vec3(${turn.map((row) => `dot(${p}, vec3(${row.map((n) => (n * scale).toFixed(4)).join(', ')}))`).join(', ')}))`;
};

const wispGLSL = `
uniform float uSoft;
// The surfaces' own noise, under a second name: some of these materials declare it already.
uniform sampler2D uSoftNoise;
// The flat noise stacked in slices a cell apart, each starting somewhere else in it. Its fineness
// is worked out before the slice is picked: across the step from one to the next the picture
// jumps, and the GPU would read its coarsest copy there and draw a dashed line.
float softNoise3(vec3 p) {
  vec2 across = dFdx(p.xy) / ${detailRules.wrap.toFixed(1)};
  vec2 down = dFdy(p.xy) / ${detailRules.wrap.toFixed(1)};
  float slice = floor(p.z);
  float f = p.z - slice;
  slice = mod(slice, ${detailRules.wrap.toFixed(1)});
  vec2 a = (p.xy + slice * vec2(37.0, 59.0)) / ${detailRules.wrap.toFixed(1)};
  vec2 b = (p.xy + (slice + 1.0) * vec2(37.0, 59.0)) / ${detailRules.wrap.toFixed(1)};
  return mix(textureGrad(uSoftNoise, a, across, down).r, textureGrad(uSoftNoise, b, across, down).r, f * f * (3.0 - 2.0 * f));
}
float softWisp(vec3 p) {
  float broad = ${layerGLSL(0, 'p')};
  p += broad * vec3(1.1, -0.7, 0.6);
  float middle = ${layerGLSL(1, 'p')};
  p += middle * vec3(-0.4, 0.5, 0.4);
  float fine = ${layerGLSL(2, 'p')};
  return broad * ${wispLayers[0].share} + middle * ${wispLayers[1].share} + fine * ${wispLayers[2].share} - 0.9;
}
// How much shows where the shape is this deep (0 at its outline, 1 at its middle).
float softEdge(float deep, float wisp) {
  return smoothstep(0.28, 1.0, deep + wisp) * smoothstep(0.0, 0.65, deep);
}
`;

export const softPS = `
#ifndef MESH_COLOR
uniform float material_opacity;
#endif
${wispGLSL}
void getOpacity() {
  dAlpha = material_opacity;
  if (uSoft > 0.5) dAlpha *= softEdge(abs(dot(normalize(vNormalW), normalize(view_position - vPositionW))), 0.7 * softWisp(vPositionW * 2.6));
}
`;

/** Smoke columns seen from far off, whose puffs are tens of meters across. */
export const plumeSoftPS = softPS.replace('0.7 * softWisp(vPositionW * 2.6)', '0.55 * softWisp(vPositionW * 0.07)');

/** Hands the cloud shader each corner's place on its lobe's round shape, and grows the coarse lobe to hold all of it. */
const cloudRoundVS = {
  declare: `
attribute vec3 aMiddle;
attribute vec3 aRadii;
uniform float uSoft;
varying vec3 vRound;
varying vec3 vMiddle;
varying vec3 vRadii;
`,
  main: `
vRound = (vertex_position.xyz - aMiddle) / aRadii;
vMiddle = aMiddle;
vRadii = aRadii;
if (uSoft > 0.5) {
  vRound *= 1.4;
  vPositionW += 0.4 * (vertex_position.xyz - aMiddle);
  gl_Position = matrix_viewProjection * vec4(vPositionW, 1.0);
}
`,
};

/**
 * The clouds': how much of its lobe's round shape the view passes through, whatever facets it's
 * drawn with. Those not in yet are cut out whole by `cloudCutPS`.
 */
export const cloudSoftPS = `
varying vec3 vRound;
varying vec3 vMiddle;
varying vec3 vRadii;
${wispGLSL}
void getOpacity() {
  dAlpha = 1.0;
  if (uSoft > 0.5) {
    vec3 ray = normalize((vPositionW - view_position) / vRadii);
    vec3 nearest = vRound - ray * dot(vRound, ray);
    float deep = sqrt(max(0.0, 1.0 - dot(nearest, nearest)));
    // Through the lobe's middle, not on its face, where the wisps would bunch into arcs at the rim.
    dAlpha = softEdge(deep, 0.6 * softWisp((vMiddle + nearest * vRadii) * 0.011));
  }
}
`;
/** Cuts out the clouds past the cover by their own number in the vertex color, whatever their softness. */
export const cloudCutPS = `
uniform float alpha_ref;
void alphaTest(float a) {
  if (vVertexColor.a < alpha_ref) discard;
}
`;

/**
 * Where a puff covers what's behind, the corner shading sees open air, far off
 * (specs/35-graphics.md#soft-smoke-spray-and-clouds): else the shade between the blades of grass behind
 * a cloud of dust was painted over the dust. The puff's own place would put a dark rim round it.
 */
const softDepthPS = `
#ifdef SCENE_TEXTURE_DEPTH
  writeSceneTextureDepth(30000.0, step(0.2, dAlpha));
#endif
`;

/** Materials see-through only on High and Ultra. */
const switched = new Set<StandardMaterial>();
let on = false;
const apply = (m: StandardMaterial) => {
  m.blendType = on ? BLEND_NORMAL : BLEND_NONE;
  m.depthWrite = !on;
  m.update();
};

/** Makes a material soft on High and Ultra: ragged edges for one that's see-through anyway, else see-through as well. */
export function soften(m: StandardMaterial, glsl = softPS) {
  m.getShaderChunks('glsl').set('opacityPS', glsl);
  if (!m.useLighting && glsl.includes('vNormalW')) {
    // An unlit material has no surface normal in its shader to fade by. Lit, but reflecting
    // nothing, it still shows only its own glow.
    m.useLighting = true;
    m.diffuse = new Rgb(0, 0, 0);
  }
  // Not the clouds, out of any corner's reach.
  if (glsl.includes('vNormalW')) {
    const chunks = m.getShaderChunks('glsl');
    chunks.set('litUserMainEndPS', ((chunks.get('litUserMainEndPS') as string | undefined) ?? '') + softDepthPS);
    m.sceneTexturesWrite = true;
  }
  if (m.blendType === BLEND_NONE) {
    switched.add(m);
    apply(m);
  } else m.update();
  return m;
}

/** The same for the clouds, whose mesh carries its lobes' round shapes (`cloudMesh`'s `rounds`). */
export function softenClouds(m: StandardMaterial) {
  m.setAttribute('aMiddle', SEMANTIC_ATTR12);
  m.setAttribute('aRadii', SEMANTIC_ATTR13);
  m.getShaderChunks('glsl').set('litUserDeclarationVS', cloudRoundVS.declare);
  m.getShaderChunks('glsl').set('litUserMainEndVS', cloudRoundVS.main);
  return soften(m, cloudSoftPS);
}

/** Soft puffs on or off, for the graphics level. */
export function setSoft(soft: boolean, device?: GraphicsDevice) {
  device?.scope.resolve('uSoft').setValue(soft ? 1 : 0);
  if (soft === on) return;
  on = soft;
  switched.forEach(apply);
}

const puffs: { lit?: StandardMaterial; glowing?: StandardMaterial } = {};
/** What smoke, steam, dust and splashes are drawn with; `glowing`, fire. */
export function softPuffMaterial(glowing: boolean) {
  return (puffs[glowing ? 'glowing' : 'lit'] ??= soften((glowing ? glowMaterial() : lowPolyMaterial()).clone() as StandardMaterial));
}

/** A puff 1 m across, shaded round. */
export const puffBlob = (color: Color, detail: number, height = 0.42) => new MeshData().blob(0, 0, 0, 0.5, height, 0.5, color, detail, true).smooth(180);
