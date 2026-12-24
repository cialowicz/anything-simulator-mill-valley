import { swayVS } from './tree-wind';
import { paintGlossPS, paintKindPS, paintShinePS } from './car-paint';
import { cloudRules } from '../gameplay/cloud-shadows';
import { shapeShareGLSL } from '../gameplay/snow';
import { roadSnowRules } from '../gameplay/snow-roads';
import { type Detail, detailRules, type DetailKind, detailNoiseGLSL, detailNoiseSize, detailNoiseTexels, rockGLSL, snowLookGLSL, surfaceDetailGLSL, textureSheetGLSL } from '../gameplay/surface-detail';
import { textureLayers, textureNames, textureSize } from '../gameplay/surface-textures';
import {
  type AppBase,
  BLEND_ADDITIVE,
  BLEND_NORMAL,
  BLEND_MULTIPLICATIVE,
  Color,
  CULLFACE_NONE,
  type GraphicsDevice,
  Entity,
  type IndexBuffer,
  Mat4,
  Mesh,
  MeshInstance,
  type RenderComponent,
  SEMANTIC_ATTR10,
  SEMANTIC_ATTR11,
  SEMANTIC_ATTR12,
  SEMANTIC_ATTR13,
  SEMANTIC_ATTR14,
  SEMANTIC_ATTR15,
  SEMANTIC_BLENDINDICES,
  SEMANTIC_BLENDWEIGHT,
  Skin,
  StandardMaterial,
  TYPE_FLOAT32,
  TYPE_UINT8,
  Texture,
  PIXELFORMAT_R8,
  PIXELFORMAT_RGBA8,
  FILTER_NEAREST,
  FILTER_LINEAR,
  FILTER_LINEAR_MIPMAP_LINEAR,
  ADDRESS_CLAMP_TO_EDGE,
  ADDRESS_REPEAT,
  type VertexBuffer,
  VertexFormat,
} from 'playcanvas';
import { decalLayer, type MeshData, type PackedMesh } from '../world/lowpoly';
import { displayOffset } from '../world/lit-windows';
import { shopPaneVS, shopRoomPS } from './shop-windows';
import { addedFogPS, darkenFogPS, lampFogPS } from './fog-layer';
import { relativeViewProjection } from './relative-view';
import { hazeDetail } from './haze-culling';

// PlayCanvas's GLSL validation table specifies 1.57 for both diffusePS
// (getAlbedo → dAlbedo) and emissivePS (getEmission → dEmission).
export const colorChunkVersion = '1.57';

let shared: StandardMaterial | undefined;

/**
 * One depth layer is the sum of two pulls toward the camera. Up close, the GPU's rounding when
 * it interpolates depth across thin triangles (draped roads are cut into slivers along the
 * terrain grid) is the larger error, and it is a fixed amount in clip space: the first part, a
 * pull of about 0.007% of the distance per layer in third person. Far away, the depth buffer's own steps
 * are the coarser limit: the second part, one step of a 24-bit buffer (clip z over w spans 2).
 */
export const depthLayerClip = 4e-5;
export const depthLayerStep = 2 / 2 ** 24;

/** GLSL that pulls `gl_Position` toward the camera by `layers` depth layers (a GLSL expression). */
export const depthPull = (layers: string) =>
  `gl_Position.z -= (${layers}) * (${depthLayerClip.toExponential(8)} + ${depthLayerStep.toExponential(8)} * gl_Position.w);`;

/**
 * Uniforms and a function for camera-relative projection (see `relative-view.ts`), for any
 * vertex shader drawn in the main pass. Without `useCameraRelativeProjection` it falls back to
 * the usual projection. Needs `matrix_viewProjection` declared first.
 */
export const relativeProjectionVS = `
uniform float uRelative;
uniform vec3 uRelOrigin;
uniform mat4 uRelViewProjection;
vec4 projectRelative(vec4 world) {
  return uRelative > 0.5 ? uRelViewProjection * vec4(world.xyz - uRelOrigin, 1.0) : matrix_viewProjection * world;
}
`;

/**
 * In the main pass, projects each vertex from its offset to the camera, so depth is precise
 * anywhere on the map (see `relative-view.ts`). Then pulls it toward the camera by its depth
 * layer (`255 − alpha`, see `MeshData.polygon`), so windows, trim, road paint and overlapping
 * road ribbons keep a fixed order in the depth buffer at any distance instead of flickering.
 * It also hands the fragment shader where a shape's snow patches go and whether it takes snow
 * at all (`snowSpaceVS`).
 * The depth prepass (for ambient occlusion on High) projects the same way, so the main pass
 * finds the same depths in it.
 */
export const depthLayerVS = `
#if defined(FORWARD_PASS) || defined(PREPASS_PASS)
  gl_Position = projectRelative(vec4(dPositionW, 1.0));
#endif
vSnowP.w = 0.0;
#ifdef VERTEX_COLOR
  // A layer of 128 or more flags glass (src/world/models/glass.ts): no snow, and the layer under it.
  float layer = (1.0 - vertex_color.a) * 255.0;
  float snowless = step(127.5, layer);
  // 64 more flags a car's paint (src/engine/car-paint.ts).
  float coat = step(63.5, layer - 128.0 * snowless);
  vSnowP.w = snowless + 0.25 * coat;
  ${depthPull('(layer - 128.0 * snowless - 64.0 * coat)')}
#endif
#ifdef INSTANCING
  vSnowP.xyz = dPositionW;
#else
  vSnowP.xyz = vertex_position.xyz;
#endif
`;

/**
 * Where a shape's snow patches are taken (specs/48-seasons.md#how-it-looks), set by
 * `depthLayerVS`: the vertex's place in its own model, so the snow on a car rides along with
 * it; or in the world for instanced trees, which never move, so like trees differ. Its `w` is 0.25
 * on a car's paint and 1 on glass, which takes no snow (specs/48-seasons.md#snow-on-vehicles).
 */
export const snowSpaceVS = `
varying vec4 vSnowP;
`;

/**
 * Feeds the shared material's camera-relative projection from `camera` every frame, just
 * before rendering, once the camera has moved.
 */
export function useCameraRelativeProjection(app: AppBase, camera: Entity) {
  const scope = app.graphicsDevice.scope;
  const enabled = scope.resolve('uRelative'),
    origin = scope.resolve('uRelOrigin'),
    viewProjection = scope.resolve('uRelViewProjection');
  const matrix = new Float32Array(16);
  const values: number[] = Array(16);
  const position = new Float32Array(3);
  app.on('prerender', () => {
    const world = camera.getWorldTransform();
    const p = world.getTranslation();
    position[0] = p.x;
    position[1] = p.y;
    position[2] = p.z;
    relativeViewProjection(camera.camera!.projectionMatrix.data, world.data, values);
    matrix.set(values);
    enabled.setValue(1);
    origin.setValue(position);
    viewProjection.setValue(matrix);
  });
}

/**
 * Cloud shadows (specs/35-graphics.md#cloud-shadows): the nearest few clouds' shadows on the
 * ground, as soft ellipses (center x, z and half-widths), darken whatever's under them, fading
 * out with distance so far hills don't go blotchy through the haze.
 */
export const cloudShadowPS = `
#ifdef FORWARD_PASS
uniform float uCloudShade;
uniform vec4 uCloudShadow[${cloudRules.nearest}];
float cloudShadowAt(vec3 p) {
  // The strongest shadow is the smallest normalized squared distance.
  // Apply the monotone falloff once after reducing all ellipses.
  float nearest = 1.0;
  for (int i = 0; i < ${cloudRules.nearest}; i++) {
    vec4 c = uCloudShadow[i];
    vec2 d = (p.xz - c.xy) * c.zw;
    nearest = min(nearest, dot(d, d));
  }
  float s = 1.0 - smoothstep(0.35, 1.0, nearest);
  // Only below the clouds (not the clouds themselves), fading out far away.
  return s * (1.0 - smoothstep(3000.0, 7000.0, length(p - view_position))) * (1.0 - step(950.0, p.y));
}
#endif
`;
export const cloudShadowEndPS = `
#ifdef FORWARD_PASS
  if (uCloudShade > 0.0) gl_FragColor.rgb *= 1.0 - uCloudShade * cloudShadowAt(vPositionW);
#endif
`;

/** Feeds the cloud shadows to the shaders: how dark, and the nearest shadows' ellipses. */
export function useCloudShadows(app: AppBase) {
  const scope = app.graphicsDevice.scope;
  const shade = scope.resolve('uCloudShade'),
    shadows = scope.resolve('uCloudShadow[0]');
  const values = new Float32Array(cloudRules.nearest * 4);
  shade.setValue(0);
  shadows.setValue(values);
  return (darkness: number, ellipses: readonly number[]) => {
    shade.setValue(ellipses.length ? darkness : 0);
    if (!darkness || !ellipses.length) return;
    for (let i = 0; i < values.length; i += 4) {
      // Park any unused slots outside the map. Zero radii would cast a
      // phantom shadow at the origin when fewer than 16 clouds are supplied.
      values[i] = ellipses[i] ?? 1e6;
      values[i + 1] = ellipses[i + 1] ?? 1e6;
      values[i + 2] = 1 / Math.max(1, ellipses[i + 2] ?? 1);
      values[i + 3] = 1 / Math.max(1, ellipses[i + 3] ?? 1);
    }
    shadows.setValue(values);
  };
}

/**
 * Snow (specs/48-seasons.md#how-it-looks): the albedo step of the lit shader, blending the
 * surface toward snow where it faces up, by the spot's snow share and the town's snow. `uSnow`
 * is the town's snow (cm at share 1, 0 for none: summer draws exactly as before), whether to break
 * thin snow into patches (1) or not (Low), the least that lies anywhere (a plow run's storm),
 * and how much of it vehicles wear (0–1). How a material finds its share:
 * - `shape`: from height and the normal (roofs, trees, anything), none on glass;
 * - `vehicle`: as `shape`, times the vehicles' own snow, `uSnow.w` (specs/48-seasons.md#snow-on-vehicles);
 * - `terrain`: the vertex alpha carries it, worked out on the CPU with cover and the shore;
 * - `road`: from height, packed by traffic to a dull grey-white with the asphalt showing.
 * `albedo` is GLSL that sets `dAlbedo` before the snow goes on. `detail` works that kind of
 * [surface detail](specs/35-graphics.md#surface-detail) into it first, on Medium, High and Ultra.
 */
export type SnowKind = 'shape' | 'vehicle' | 'terrain' | 'road';
const plainAlbedo = `
  dAlbedo = material_diffuse.rgb;
  #ifdef STD_DIFFUSE_VERTEX
    dAlbedo *= saturate(vVertexColor.rgb);
  #endif
`;
// Preserve the hue of light paint under direct sun. Leave medium and dark
// colors unchanged. Apply before the snow and weather layers.
const paintAlbedo = plainAlbedo + `
  float paintPeak = max(dAlbedo.r, max(dAlbedo.g, dAlbedo.b));
  dAlbedo *= 1.0 - 0.32 * smoothstep(0.46, 1.0, paintPeak);
`;

// The upper half of a pane picks up sky as the reflected view clears the
// horizon. Reuse the forward pass's normalized directions and existing flag.
// The warm, snow-free cabin floor shares the flag but isn't blue glass.
const vehicleAlbedo = paintAlbedo + `
#if defined(FORWARD_PASS) && defined(LIT_NEEDS_NORMAL)
  if (vSnowP.w > 0.5 && dAlbedo.b > dAlbedo.r) {
    // The glass is dark and reflects (src/engine/car-paint.ts), unless it's switched off.
    if (uDetail.y > 0.5) dAlbedo *= 0.45;
    else {
    float facing = dot(dVertexNormalW, dViewDirW);
    float reflectedY = 2.0 * facing * dVertexNormalW.y - dViewDirW.y;
    float sky = smoothstep(-0.14, 0.23, reflectedY);
    float edge = 1.0 - abs(facing);
    dAlbedo = mix(dAlbedo * 0.76, vec3(0.39, 0.67, 0.83), sky * (0.19 + 0.48 * edge * edge));
    }
  }
#endif
`;

export function snowAlbedoPS(kind: SnowKind, albedo = plainAlbedo, declarations = 'uniform vec3 material_diffuse;', detail?: DetailKind, dry = false) {
  // Where the patches are taken: shapes in their own frame (see snowSpaceVS), the ground in the world.
  const shaped = kind === 'shape' || kind === 'vehicle';
  const at = shaped ? 'vSnowP' : 'vPositionW';
  return `
${declarations}
${shaped ? snowSpaceVS : ''}
uniform vec4 uSnow;
${kind === 'vehicle' ? '// How far snow covers this spot, for its shine.\nfloat snowLaid = 0.0;' : ''}
${
  kind === 'road'
    ? `// The roads' rule (src/gameplay/snow-roads.ts): how hard it falls, hours since it did, the hour; and the plowed cells near the camera.
uniform vec4 uRoadSnow;
uniform sampler2D uPlowed;
uniform vec4 uPlowedRect;`
    : ''
}
${shapeShareGLSL()}
${detailNoiseGLSL()}
${snowLookGLSL()}
// Smooth noise (0-1) for the snowy roads' tracks: a lookup in the shared noise texture.
float snowNoise(vec2 p) {
  return sdNoise(p, 13.0);
}
vec3 snowOn(vec3 albedo) {
#ifdef FORWARD_PASS
  ${dry ? 'return albedo;' : 'if (uSnow.x <= 0.0) return albedo;'}
  vec3 n = normalize(vNormalW);
  ${
    kind === 'terrain'
      ? `#ifdef STD_DIFFUSE_VERTEX
  float share = vVertexColor.a;
  #else
  float share = 0.0;
  #endif`
      : 'float share = snowShapeShare(vPositionW.y, n);'
  }
  // A plow run's storm lays at least uSnow.z cm everywhere (specs/48-seasons.md#the-snowplow).
  float depth = max(share * uSnow.x, uSnow.z)${kind === 'vehicle' ? ' * uSnow.w' : ''};
  // Upward faces only: ground, roofs under 45 degrees, the tops of crowns, hoods.
  float cover = smoothstep(0.6, 0.85, n.y) * smoothstep(0.2, 1.5, depth);
  // Under about 10 cm it lies in patches with the ground showing through, their edges ragged
  // the thinner it is; thin snow is grainy, deep snow smooth (snowTexture, not on Low).
  vec3 sfw = fwidth(${at}.xyz);
  float sfp = max(sfw.x, max(sfw.y, sfw.z));
  float thin = clamp(depth / 10.0, 0.0, 1.0);
  if (uSnow.y > 0.5) {
    float noise = snowPatchNoise(${at}.xz, depth, sfp);
    thin = smoothstep(noise - 0.12, noise + 0.12, thin * 1.15);
  }
  cover *= thin;${shaped ? '\n  cover *= 1.0 - step(0.5, vSnowP.w);' : ''}${kind === 'vehicle' ? '\n  snowLaid = cover;' : ''}
  ${
    kind === 'road'
      ? `// The road's state, by the same rule as the physics (src/gameplay/snow-roads.ts).
  float falling = uRoadSnow.x, since = uRoadSnow.y, hour = uRoadSnow.z;
  bool night = hour >= ${roadSnowRules.iceFrom.toFixed(1)} || hour < ${roadSnowRules.iceTo.toFixed(1)};
  bool shaded = n.z < -0.12;
  vec2 puv = (vPositionW.xz - uPlowedRect.xy) * uPlowedRect.zw;
  float plowed = (puv.x > 0.0 && puv.y > 0.0 && puv.x < 1.0 && puv.y < 1.0) ? texture2D(uPlowed, puv).r : 0.0;
  // Plowed, or low and drained: wet, dark asphalt.
  vec3 wet = albedo * 0.62;
  if (plowed > 0.5) return wet;
  // A plow run's storm: fresh snow on every road, low ones too.
  bool deep = uSnow.z >= 2.0;
  if (!deep) {
    if (share < ${roadSnowRules.low.toFixed(3)}) {
      if (share <= 0.0) return albedo;
      if (shaded && night && since < 24.0) return mix(albedo, vec3(0.15, 0.17, 0.21), 0.85);
      return (falling > 0.1 || since < ${roadSnowRules.drain.toFixed(1)}) ? mix(albedo, vec3(0.34, 0.34, 0.35), 0.65) : wet;
    }
    if (depth < 2.0) return wet;
  }
  // Banked along a plowed swath: the snow the blade pushed aside, piled bright beside it.
  if (puv.x > 0.0 && puv.y > 0.0 && puv.x < 1.0 && puv.y < 1.0) {
    float t = 1.0 / 512.0;
    float beside = max(max(texture2D(uPlowed, puv + vec2(t, 0.0)).r, texture2D(uPlowed, puv - vec2(t, 0.0)).r), max(texture2D(uPlowed, puv + vec2(0.0, t)).r, texture2D(uPlowed, puv - vec2(0.0, t)).r));
    if (beside > 0.5) return mix(albedo, vec3(0.93, 0.95, 0.99), 0.96);
  }
  // Fresh snow while it snows and until traffic packs it; packed snow, grey-white with the asphalt in the wheel tracks.
  if (deep || falling > 0.1 || since < ${roadSnowRules.busyPack.toFixed(1)}) return mix(albedo, vec3(0.84, 0.87, 0.92), 0.9 * thin);
  if (shaded) return night ? mix(albedo, vec3(0.15, 0.17, 0.21), 0.85) : mix(albedo, vec3(0.34, 0.34, 0.35), 0.65);
  float tracks = 0.75 + 0.25 * snowNoise(vPositionW.xz * vec2(0.9, 0.25));
  return mix(albedo, vec3(0.6, 0.62, 0.65), 0.8 * tracks);`
      : `vec3 snow = vec3(0.86, 0.89, 0.94) * snowTexture(${at}.xz, depth, sfp);
  return mix(albedo, snow, cover);`
  }
#else
  return albedo;
#endif
}
${kind === 'vehicle' ? paintKindPS : ''}
${detail ? surfaceDetailGLSL(detail) : kind === 'terrain' ? textureSheetGLSL : ''}
${kind === 'terrain' ? rockGLSL() : ''}
void getAlbedo() {
${albedo}
  dAlbedo = snowOn(${(kind === 'terrain' ? (a: string) => `rockFace(${a})` : (a: string) => a)(detail ? 'surfaceDetail(dAlbedo)' : 'dAlbedo')});
}
`;
}

/**
 * Turns each part of the [detail](specs/35-graphics.md#up-close-by-level) on or off for every
 * material that has it, and binds the noise texture it shares with the snow, at every level. The
 * texture sheet is painted the first time it's wanted; until then one gray texel a layer stands in.
 */
export function useSurfaceDetail(device: GraphicsDevice, on: Detail) {
  device.scope.resolve('uSurfaceTex').setValue(textureSheet(device, on.textures));
  device.scope.resolve('uDetail').setValue(new Float32Array([on.textures, on.shine, on.water, on.shops].map(Number)));
  device.scope.resolve('uDetailNoise').setValue(detailNoise(device));
  device.scope.resolve('uSoftNoise').setValue(detailNoise(device));
}

const sheets = new WeakMap<GraphicsDevice, { full?: Texture; standIn?: Texture }>();
/** The textures as one array texture, or their stand-in. It keeps its texels, so the engine restores it after a graphics reset. */
function textureSheet(device: GraphicsDevice, full: boolean) {
  const made = sheets.get(device) ?? {};
  sheets.set(device, made);
  const key = full ? 'full' : 'standIn';
  if (!made[key]) {
    const size = full ? textureSize : 1;
    const layers = full ? textureLayers() : textureNames.map(() => new Uint8Array([128, 128, 128, 255]));
    made[key] = new Texture(device, {
      name: full ? 'Surface textures' : 'Surface textures (stand-in)',
      width: size,
      height: size,
      arrayLength: layers.length,
      format: PIXELFORMAT_RGBA8,
      mipmaps: full,
      minFilter: full ? FILTER_LINEAR_MIPMAP_LINEAR : FILTER_LINEAR,
      magFilter: FILTER_LINEAR,
      addressU: ADDRESS_REPEAT,
      addressV: ADDRESS_REPEAT,
      // Roads run off at a slant: without it they'd blur a few meters ahead.
      anisotropy: 4,
      levels: [layers],
    });
  }
  return made[key];
}

const noiseTextures = new WeakMap<GraphicsDevice, Texture>();
/**
 * The detail's noise, made in code once (256 KB, mipmapped so far-off noise evens out). The
 * texture keeps its texels, so the engine restores it after a graphics reset.
 */
function detailNoise(device: GraphicsDevice) {
  let t = noiseTextures.get(device);
  if (!t) {
    const n = detailNoiseSize;
    t = new Texture(device, {
      name: 'Surface detail noise',
      width: n,
      height: n,
      format: PIXELFORMAT_R8,
      mipmaps: true,
      minFilter: FILTER_LINEAR_MIPMAP_LINEAR,
      magFilter: FILTER_LINEAR,
      addressU: ADDRESS_REPEAT,
      addressV: ADDRESS_REPEAT,
      levels: [detailNoiseTexels()],
    });
    noiseTextures.set(device, t);
  }
  return t;
}

/**
 * Feeds the town's snow to the shaders: cm at share 1 (0 for none), whether thin snow lies in
 * patches, the least that lies anywhere (cm, a plow run's storm), and how much of it vehicles
 * wear (0–1, specs/48-seasons.md#snow-on-vehicles).
 */
export function useSnow(app: AppBase) {
  const snow = app.graphicsDevice.scope.resolve('uSnow');
  const value = new Float32Array(4);
  snow.setValue(value);
  return (depth: number, patches: boolean, floor = 0, vehicles = 0) => {
    if (value[0] === depth && value[1] === (patches ? 1 : 0) && value[2] === floor && value[3] === vehicles) return;
    value[0] = depth;
    value[1] = patches ? 1 : 0;
    value[2] = floor;
    value[3] = vehicles;
    snow.setValue(value);
  };
}

/**
 * Feeds the roads' snow to the shaders (specs/48-seasons.md#snow-on-the-roads): the weather
 * for their rule, and the plowed cells in a window around the camera.
 */
export function useRoadSnow(app: AppBase) {
  const scope = app.graphicsDevice.scope;
  const weather = scope.resolve('uRoadSnow'),
    rect = scope.resolve('uPlowedRect'),
    sampler = scope.resolve('uPlowed');
  const cells = 512;
  const data = new Uint8Array(cells * cells);
  const texture = new Texture(app.graphicsDevice, { name: 'Plowed roads', width: cells, height: cells, format: PIXELFORMAT_R8, mipmaps: false, minFilter: FILTER_NEAREST, magFilter: FILTER_NEAREST, addressU: ADDRESS_CLAMP_TO_EDGE, addressV: ADDRESS_CLAMP_TO_EDGE, levels: [data] });
  sampler.setValue(texture);
  const w = new Float32Array([0, 48, 12, 0]);
  weather.setValue(w);
  const c = roadSnowRules.cell;
  let shown = { version: -1, i0: NaN, j0: NaN };
  rect.setValue(new Float32Array([0, 0, 0, 0]));
  return {
    weather(falling: number, since: number, hour: number) {
      w[0] = falling;
      w[1] = since;
      w[2] = hour;
      weather.setValue(w);
    },
    /** The plowed cells, as (i, j) cell indices still clear, redrawn when they or the window change. */
    plowed(eye: { x: number; z: number }, version: number, clear: () => Iterable<[number, number]>) {
      // The window, snapped to 128 cells, centered on the camera.
      const i0 = Math.round(eye.x / c / 128) * 128 - cells / 2,
        j0 = Math.round(eye.z / c / 128) * 128 - cells / 2;
      if (shown.version === version && shown.i0 === i0 && shown.j0 === j0) return;
      shown = { version, i0, j0 };
      data.fill(0);
      for (const [i, j] of clear()) {
        const a = i - i0,
          b = j - j0;
        if (a >= 0 && b >= 0 && a < cells && b < cells) data[b * cells + a] = 255;
      }
      (texture.lock() as Uint8Array).set(data);
      texture.unlock();
      // Cell (i, j) covers (i ± ½) × c.
      rect.setValue(new Float32Array([(i0 - 0.5) * c, (j0 - 0.5) * c, 1 / (cells * c), 1 / (cells * c)]));
    },
  };
}

/** The camera-relative projection without the depth layers: for the terrain, whose vertex alpha is its snow share. */
const projectionOnlyVS = `
#if defined(FORWARD_PASS) || defined(PREPASS_PASS)
  gl_Position = projectRelative(vec4(dPositionW, 1.0));
#endif
`;

let terrain: StandardMaterial | undefined;
/** The ground: the shared material with its snow share in the vertex alpha instead of a depth layer (it's always layer 0), and the ground's detail. */
export function terrainMaterial() {
  if (!terrain) {
    terrain = lowPolyMaterial().clone() as StandardMaterial;
    const chunks = terrain.getShaderChunks('glsl');
    chunks.set('litUserMainEndVS', projectionOnlyVS);
    chunks.set('diffusePS', snowAlbedoPS('terrain', undefined, undefined, 'ground'));
    terrain.update();
  }
  return terrain;
}

/** One material for the whole game: vertex colors only, matte, no textures (the still scenery's copies add theirs). */
export function lowPolyMaterial() {
  if (!shared) {
    shared = new StandardMaterial();
    shared.shaderChunksVersion = colorChunkVersion;
    shared.diffuseVertexColor = true;
    // Vertex colors are authored in sRGB.
    shared.vertexColorGamma = true;
    shared.useMetalness = true;
    shared.metalness = 0;
    shared.gloss = 0.22;
    // Clones (roads, windows) copy this too.
    shared.getShaderChunks('glsl').set('litUserDeclarationVS', snowSpaceVS);
    shared.getShaderChunks('glsl').set('litUserCodeVS', relativeProjectionVS);
    shared.getShaderChunks('glsl').set('litUserMainEndVS', depthLayerVS);
    shared.getShaderChunks('glsl').set('litUserCodePS', cloudShadowPS);
    shared.getShaderChunks('glsl').set('litUserMainEndPS', cloudShadowEndPS);
    shared.getShaderChunks('glsl').set('diffusePS', snowAlbedoPS('shape'));
    shared.update();
  }
  return shared;
}

const buildings = new Map<'siding' | 'stucco', StandardMaterial>();
/** Buildings drawn in full detail: the shared material with siding or stucco walls and shingled or gravel roofs. */
export function buildingMaterial(walls: 'siding' | 'stucco') {
  let m = buildings.get(walls);
  if (!m) {
    m = lowPolyMaterial().clone() as StandardMaterial;
    m.getShaderChunks('glsl').set('diffusePS', snowAlbedoPS('shape', paintAlbedo, undefined, walls));
    m.update();
    buildings.set(walls, m);
  }
  return m;
}

let props: StandardMaterial | undefined;
/** Props that stand still: the shared material with planks on their browns and concrete on their warm grays. */
export function propMaterial() {
  if (!props) {
    props = lowPolyMaterial().clone() as StandardMaterial;
    props.getShaderChunks('glsl').set('diffusePS', snowAlbedoPS('shape', undefined, undefined, 'prop'));
    props.update();
  }
  return props;
}

/**
 * Autumn crown tint (specs/52-autumn.md#autumn-trees-and-bushes): oak and bush instances carry
 * a 4-byte normalized RGBA tint in `SEMANTIC_ATTR13` (`aAutumnTint`), applied only to green crown
 * vertices (leaving oak bark brown) when `uAutumn > 0`. Zero cost and zero visual change in
 * summer and winter.
 */
const autumnFormats = new WeakMap<GraphicsDevice, VertexFormat>();
export function autumnInstanceFormat(device: GraphicsDevice) {
  let fmt = autumnFormats.get(device);
  if (!fmt) {
    fmt = new VertexFormat(device, [
      { semantic: SEMANTIC_ATTR11, components: 4, type: TYPE_FLOAT32 },
      { semantic: SEMANTIC_ATTR12, components: 4, type: TYPE_FLOAT32 },
      { semantic: SEMANTIC_ATTR14, components: 4, type: TYPE_FLOAT32 },
      { semantic: SEMANTIC_ATTR15, components: 4, type: TYPE_FLOAT32 },
      { semantic: SEMANTIC_ATTR13, components: 4, type: TYPE_UINT8, normalize: true },
    ]);
    autumnFormats.set(device, fmt);
  }
  return fmt;
}

/** Flips the global autumn foliage uniform (1 in autumn, 0 in summer and winter). */
export function setAutumn(device: GraphicsDevice, on: boolean) {
  device.scope.resolve('uAutumn').setValue(on ? 1 : 0);
}

const autumnTreeAlbedo = `
  dAlbedo = material_diffuse.rgb;
  #ifdef STD_DIFFUSE_VERTEX
    dAlbedo *= saturate(vVertexColor.rgb);
    if (uAutumn > 0.0 && vAutumnTint.a > 0.004 && vVertexColor.g > vVertexColor.r * 1.05) {
      vec3 autumnColor = vAutumnTint.rgb * vAutumnTint.rgb;
      float baseL = max(0.04, dot(dAlbedo, vec3(0.2126, 0.7152, 0.0722)));
      float shadeK = clamp(baseL / 0.14, 0.35, 1.55);
      float hueShift = clamp((vNormalW.y * 0.5 + 0.5) * 0.3 + fract(sin(dot(floor(vSnowP.xyz * 0.7), vec3(12.9898, 78.233, 37.719))) * 43758.5453) * 0.25, 0.0, 0.45);
      vec3 warm = vec3(min(1.0, autumnColor.r * 1.12), autumnColor.g * 0.86, autumnColor.b * 0.72);
      dAlbedo = mix(dAlbedo, mix(autumnColor, warm, hueShift) * shadeK, vAutumnTint.a * uAutumn);
    }
  #endif
`;
const autumnTreeDeclPS = `uniform vec3 material_diffuse;
uniform float uAutumn;
varying vec4 vAutumnTint;`;

// Use the spare fourth row of each affine instance for crown width delta, droop,
// lateral reach and tone. Restore the affine row before projection. The translation
// remains the root, including for distance cuts, depth prepass and shadow casters.
const redwoodInstancingVS = `
attribute vec4 instance_line1;
attribute vec4 instance_line2;
attribute vec4 instance_line3;
attribute vec4 instance_line4;
attribute vec2 aBough;
mat4 getModelMatrix() {
  vec3 x = instance_line1.xyz;
  vec3 y = instance_line2.xyz;
  vec3 z = instance_line3.xyz;
  float width = 1.0 + instance_line1.w * aBough.x;
  y += (x * instance_line3.w - y * instance_line2.w) * aBough.y;
  return matrix_model * mat4(vec4(x * width, 0.0), vec4(y, 0.0), vec4(z * width, 0.0), vec4(instance_line4.xyz, 1.0));
}
`;

const redwoodTintVS = `
#if defined(FORWARD_PASS) && defined(VERTEX_COLOR)
  vVertexColor.rgb *= 1.0 + vec3(0.62, 0.39, -0.12) * ((instance_line4.w - 1.0) * aBough.x);
#endif
`;

/**
 * A close tree's ragged outline (specs/23-parks-and-trees.md#leafy-edges): bites the size of
 * leaves out of a crown where it turns away from the eye, and out of the rim of a redwood's
 * boughs (`leafEdges`). The depth prepass cuts the same ones.
 */
const leafVS = {
  declare: `
attribute vec4 aLeaf;
varying vec4 vLeaf;
varying vec3 vLeafP;
varying vec3 vLeafEye;
`,
  main: `
vLeaf = vec4(mat3(dModelMatrix) * aLeaf.xyz, aLeaf.w);
vLeafP = stillW;
vLeafEye = uRelOrigin - dPositionW;
`,
};
const leafPS = {
  declare: `
uniform sampler2D uSoftNoise;
varying vec4 vLeaf;
varying vec3 vLeafP;
varying vec3 vLeafEye;
float leafNoise(vec2 p) {
  return texture2D(uSoftNoise, p / ${detailRules.wrap.toFixed(1)}).r;
}
`,
  main: `
  float leafFar = length(vLeafEye);
  if (leafFar < 90.0 && dot(vLeaf, vLeaf) > 0.0001) {
    vec2 lq = vec2(0.8 * vLeafP.x - 0.6 * vLeafP.z, 0.6 * vLeafP.x + 0.8 * vLeafP.z) + vLeafP.y * vec2(0.71, -0.53);
    float bite = (0.6 * leafNoise(lq * 2.6) + 0.4 * leafNoise(vec2(0.88 * lq.x + 0.47 * lq.y, 0.88 * lq.y - 0.47 * lq.x) * 6.7 + 9.0) - 0.28) * (1.0 - smoothstep(50.0, 90.0, leafFar));
    if (vLeaf.w > 0.0 ? vLeaf.w > 1.0 - 0.65 * bite : dot(vLeaf.xyz, vLeaf.xyz) > 0.0001 && dot(normalize(vLeaf.xyz), vLeafEye) < 1.05 * bite * leafFar) discard;
  }
`,
};

/**
 * Close trees (specs/23-parks-and-trees.md#close-trees): each tree is drawn in its usual form
 * or its fuller one by where it stands, `uCloseTrees` meters from the camera (`uRelOrigin`), so
 * the two sets never both draw a tree. 0 turns the fuller ones off.
 */
const treeForms = new Map<string, StandardMaterial>();
export function treeMaterial(form: 'usual' | 'close', autumn = false, redwood = false) {
  const key = `${form}:${autumn}:${redwood}`;
  let m = treeForms.get(key);
  if (!m) {
    m = lowPolyMaterial().clone() as StandardMaterial;
    const chunks = m.getShaderChunks('glsl');
    chunks.set('litUserCodeVS', relativeProjectionVS + 'uniform float uCloseTrees;\n' + (form === 'close' ? 'uniform vec4 uTreeWind;\n' : ''));
    if (redwood) {
      // PlayCanvas supplies these bindings only for its default instancing chunk.
      m.setAttribute('instance_line1', SEMANTIC_ATTR11);
      m.setAttribute('instance_line2', SEMANTIC_ATTR12);
      m.setAttribute('instance_line3', SEMANTIC_ATTR14);
      m.setAttribute('instance_line4', SEMANTIC_ATTR15);
      m.setAttribute('aBough', SEMANTIC_ATTR13);
      chunks.set('transformInstancingVS', redwoodInstancingVS);
    }
    const close = 'distance(dModelMatrix[3].xyz, uRelOrigin) < uCloseTrees';
    const cut = form === 'usual' ? `uCloseTrees > 0.0 && ${close}` : `!(${close})`;
    if (autumn) {
      m.setAttribute('aAutumnTint', SEMANTIC_ATTR13);
      chunks.set('litUserDeclarationVS', snowSpaceVS + 'attribute vec4 aAutumnTint;\nvarying vec4 vAutumnTint;\n');
    }
    const leaves = redwood ? 'redwood' : 'tree';
    chunks.set('diffusePS', autumn ? snowAlbedoPS('shape', autumnTreeAlbedo, autumnTreeDeclPS, leaves) : snowAlbedoPS('shape', undefined, undefined, leaves));
    // Shadows come from the usual crowns alone (the close ones cast none), which saves drawing
    // every close tree again for each shadow cascade.
    chunks.set(
      'litUserMainEndVS',
      // Leaves and snow lie by where the crown stands still, so they ride along as the wind moves it.
      (form === 'close' ? 'vec3 stillW = dPositionW;\n' + swayVS + depthLayerVS + 'vSnowP.xyz = stillW;\n' : depthLayerVS) +
        (redwood ? redwoodTintVS : '') +
        (autumn ? '\nvAutumnTint = aAutumnTint;\n' : '') +
        (form === 'close' ? leafVS.main : '') +
        `\n#if defined(FORWARD_PASS) || defined(PREPASS_PASS)\n  if (${cut}) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);\n#endif\n`,
    );
    if (form === 'close') {
      m.setAttribute('aLeaf', SEMANTIC_ATTR10);
      chunks.set('litUserDeclarationVS', (chunks.get('litUserDeclarationVS') as string) + leafVS.declare);
      chunks.set('litUserDeclarationPS', leafPS.declare);
      chunks.set('litUserMainStartPS', leafPS.main);
    }
    m.update();
    treeForms.set(key, m);
  }
  return m;
}

/** Far-view instanced tree material, optionally carrying the per-instance autumn tint attribute. */
export function farTreeMaterial(near: number, autumn = false) {
  const m = farMaterial(lowPolyMaterial(), near, 'instance');
  if (autumn) {
    const chunks = m.getShaderChunks('glsl');
    m.setAttribute('aAutumnTint', SEMANTIC_ATTR13);
    chunks.set('litUserDeclarationVS', snowSpaceVS + 'attribute vec4 aAutumnTint;\nvarying vec4 vAutumnTint;\n');
    chunks.set('litUserMainEndVS', depthLayerVS + '\nvAutumnTint = aAutumnTint;\n' + nearCutVS);
    chunks.set('diffusePS', snowAlbedoPS('shape', autumnTreeAlbedo, autumnTreeDeclPS));
    m.update();
  }
  return m;
}

/** Sets the close trees' radius for every tree material (0 on Low). */
export function setCloseTrees(device: GraphicsDevice, radius: number) {
  device.scope.resolve('uCloseTrees').setValue(radius);
}

/**
 * The far view's near cut (specs/35-graphics.md#ultra-everything-in-view): its buildings don't
 * draw within `uFarNear` meters of the camera (`uFarEye`), where the town's own stand.
 */
const nearCutPS = `
uniform float uFarNear;
uniform vec3 uFarEye;
`;
const nearCutStartPS = `
  if (distance(vPositionW, uFarEye) < uFarNear) discard;
`;
/** Its trees vanish whole, by where each stands, within `uFarNear` (`uRelOrigin` is the camera). */
const nearCutVS = `
  if (distance(dModelMatrix[3].xyz, uRelOrigin) < uFarNear) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
`;

/** A copy of `base` for the far view, cut away within `near` meters of the camera. */
export function farMaterial(base: StandardMaterial, near: number, by: 'pixel' | 'instance') {
  const m = base.clone() as StandardMaterial;
  const chunks = m.getShaderChunks('glsl');
  if (by === 'pixel') {
    chunks.set('litUserCodePS', cloudShadowPS + nearCutPS);
    chunks.set('litUserMainStartPS', nearCutStartPS);
  } else {
    chunks.set('litUserCodeVS', relativeProjectionVS + 'uniform float uFarNear;\n');
    chunks.set('litUserMainEndVS', depthLayerVS + nearCutVS);
  }
  m.setParameter('uFarNear', near);
  m.update();
  return m;
}

/** Tells the far view's materials where the camera is, each frame. */
export function setFarEye(device: GraphicsDevice, eye: { x: number; y: number; z: number }) {
  farEye[0] = eye.x;
  farEye[1] = eye.y;
  farEye[2] = eye.z;
  device.scope.resolve('uFarEye').setValue(farEye);
}
const farEye = new Float32Array(3);

/** The far view's lit windows, cut away near the camera, glowing with the town's. */
const farWindowMaterials = new Set<StandardMaterial>();
export function farWindowMaterial(near: number) {
  const m = farMaterial(windowMaterial(), near, 'pixel');
  farWindowMaterials.add(m);
  return m;
}
export function dropFarWindowMaterial(m: StandardMaterial) {
  farWindowMaterials.delete(m);
}

let vehicles: StandardMaterial | undefined;
/**
 * Vehicles: the shared material wearing the vehicles' own snow, which comes and goes with the
 * snowfall rather than lying all winter (specs/48-seasons.md#snow-on-vehicles).
 */
export function vehicleMaterial() {
  if (!vehicles) {
    vehicles = hazeDetail(lowPolyMaterial().clone() as StandardMaterial);
    vehicles.gloss = 0.39;
    // The gloss chunk's own version in the engine's table.
    vehicles.shaderChunksVersion = '1.60';
    vehicles.getShaderChunks('glsl').set('diffusePS', snowAlbedoPS('vehicle', vehicleAlbedo));
    vehicles.getShaderChunks('glsl').set('glossPS', paintGlossPS);
    vehicles.getShaderChunks('glsl').set('emissivePS', paintShinePS);
    // Gloss, unless a car's body says otherwise.
    vehicles.setParameter('uFinish', 0);
    vehicles.update();
  }
  return vehicles;
}

let seat: StandardMaterial | undefined;
/**
 * The vehicle you're sitting in, seen from its seat (specs/58-seat-view.md#glass): the vehicles'
 * material without its glass, which the vertex flag marks (`depthLayerVS` hands it on as
 * `vSnowP.w`). Every pass drops it, so the depth prepass and the sun's shadow don't keep it.
 */
export function seatMaterial() {
  if (!seat) {
    seat = vehicleMaterial().clone() as StandardMaterial;
    const chunks = seat.getShaderChunks('glsl');
    // The forward pass declares it with the snow; the others don't run that code.
    chunks.set('litUserDeclarationPS', '#ifndef FORWARD_PASS\nvarying vec4 vSnowP;\n#endif\n');
    chunks.set('litUserMainStartPS', '  if (vSnowP.w > 0.5) discard;\n');
    seat.update();
  }
  return seat;
}

let charred: StandardMaterial | undefined;
/** A burnt-out vehicle: its own colors darkened to soot. */
export function charredMaterial() {
  if (!charred) {
    charred = vehicleMaterial().clone() as StandardMaterial;
    charred.diffuse = new Color(0.17, 0.15, 0.14);
    charred.gloss = 0.05;
    charred.getShaderChunks('glsl').set('diffusePS', snowAlbedoPS('vehicle'));
    // Soot doesn't shine.
    for (const chunk of ['glossPS', 'emissivePS']) charred.getShaderChunks('glsl').delete(chunk);
    charred.update();
  }
  return charred;
}

let windows: StandardMaterial | undefined;
/** Building glass that glows warm at night. */
export function windowMaterial() {
  if (!windows) {
    windows = lowPolyMaterial().clone() as StandardMaterial;
    windows.emissive = new Color(1, 0.78, 0.45);
    windows.emissiveIntensity = 0;
    // Projection already consumed the depth byte. Reuse the outgoing
    // alpha for emission. Keep porch lights and far window batches unchanged.
    windows.emissiveVertexColor = true;
    windows.emissiveVertexColorChannel = 'aaa';
    windows.getShaderChunks('glsl').set('litUserMainEndVS', depthLayerVS + `
#ifdef VERTEX_COLOR
  bool displayPane = layer > ${decalLayer(displayOffset) - 1}.5 && layer < ${decalLayer(displayOffset) + 1}.5;
  bool room = abs(layer - ${decalLayer(0.045)}.0) < 0.5;
  float warmth = room ? clamp(0.53 + vertex_color.r, 0.65, 1.0) : 1.0;
  vVertexColor.a = displayPane ? clamp(vertex_color.r * 2.15, 0.16, 1.0) : warmth;
#endif
` + shopPaneVS.main);
    windows.getShaderChunks('glsl').set('litUserDeclarationVS', snowSpaceVS + shopPaneVS.declare);
    windows.getShaderChunks('glsl').set('emissivePS', shopRoomPS);
    windows.getShaderChunks('glsl').set('fogPS', lampFogPS);
    windows.update();
  }
  return windows;
}

let darkWindows: StandardMaterial | undefined;
/** Building glass with no light behind it: the shared material, with the shops' rooms seen through theirs. */
export function darkWindowMaterial() {
  if (!darkWindows) {
    darkWindows = lowPolyMaterial().clone() as StandardMaterial;
    darkWindows.getShaderChunks('glsl').set('litUserDeclarationVS', snowSpaceVS + shopPaneVS.declare);
    darkWindows.getShaderChunks('glsl').set('litUserMainEndVS', depthLayerVS + shopPaneVS.main);
    darkWindows.getShaderChunks('glsl').set('emissivePS', shopRoomPS);
    darkWindows.update();
  }
  return darkWindows;
}

let darken: StandardMaterial | undefined;
/**
 * Darkens what's under it by its vertex color (white leaves it be), on the road's depth layers:
 * skid marks, and the grooves of the ski runs. Unlit, so snow doesn't cover it.
 */
export function darkenMaterial() {
  if (!darken) {
    darken = lowPolyMaterial().clone() as StandardMaterial;
    darken.diffuseVertexColor = false;
    darken.diffuse = new Color(0, 0, 0);
    darken.emissiveVertexColor = true;
    darken.emissive = new Color(1, 1, 1);
    darken.useLighting = false;
    darken.getShaderChunks('glsl').set('diffusePS', overlayAlbedoPS);
    darken.useFog = false;
    darken.getShaderChunks('glsl').set('fogPS', darkenFogPS);
    darken.blendType = BLEND_MULTIPLICATIVE;
    darken.depthWrite = false;
    darken.update();
  }
  return darken;
}

let glow: StandardMaterial | undefined;
/** Lamps that shine in their own vertex colors: streetlights, headlights, taillights. */
export function glowMaterial() {
  if (!glow) {
    glow = new StandardMaterial();
    glow.diffuse = new Color(0, 0, 0);
    glow.emissiveVertexColor = true;
    glow.vertexColorGamma = true;
    glow.emissive = new Color(1, 1, 1);
    glow.useLighting = false;
    glow.getShaderChunks('glsl').set('fogPS', lampFogPS);
    glow.update();
  }
  return glow;
}

let seenThrough: StandardMaterial | undefined;
/** Glowing marks drawn over whatever's in front of them, such as your own airplane: the drop's ring and line (specs/63-fire-season.md#danger-close). */
export function seenThroughMaterial() {
  if (!seenThrough) {
    seenThrough = glowMaterial().clone() as StandardMaterial;
    // With the see-through things, so after everything solid.
    seenThrough.blendType = BLEND_NORMAL;
    seenThrough.opacity = 0.85;
    seenThrough.depthTest = false;
    seenThrough.depthWrite = false;
    seenThrough.update();
  }
  return seenThrough;
}

let halo: StandardMaterial | undefined;
/** A soft additive glow around a light, in its vertex color: aircraft lights seen from afar. */
export function haloMaterial() {
  if (!halo) {
    halo = new StandardMaterial();
    halo.diffuse = new Color(0, 0, 0);
    halo.emissiveVertexColor = true;
    halo.vertexColorGamma = true;
    halo.emissive = new Color(1, 1, 1);
    halo.useLighting = false;
    halo.useFog = false;
    halo.getShaderChunks('glsl').set('fogPS', addedFogPS);
    halo.blendType = BLEND_ADDITIVE;
    halo.depthWrite = false;
    halo.opacity = 0.4;
    halo.update();
  }
  return halo;
}

let bulbHalo: StandardMaterial | undefined;
/** Holiday bulbs' glows (specs/48-seasons.md#lights-on-houses): the halo's additive glow, seen from both sides. */
export function bulbGlowMaterial() {
  if (!bulbHalo) {
    bulbHalo = haloMaterial().clone() as StandardMaterial;
    bulbHalo.cull = CULLFACE_NONE;
    bulbHalo.opacity = 0.9;
    bulbHalo.update();
  }
  return bulbHalo;
}

/**
 * The albedo of the overlays (light pools, ground shadows, skid marks): their plain black, no
 * snow. Unlit, they still add the ambient light times their albedo, so snow there would paint
 * patches of its own over what's under them (specs/48-seasons.md#how-it-looks).
 */
const overlayAlbedoPS = `
uniform vec3 material_diffuse;
void getAlbedo() {
  dAlbedo = material_diffuse.rgb;
}
`;

let pool: StandardMaterial | undefined;
/**
 * Pools of light on the ground under lamps: added onto whatever is there, in their vertex
 * colors, with the shared material's depth layers so they sit on the road without flickering.
 */
export function poolMaterial() {
  if (!pool) {
    pool = lowPolyMaterial().clone() as StandardMaterial;
    pool.diffuseVertexColor = false;
    pool.diffuse = new Color(0, 0, 0);
    pool.emissiveVertexColor = true;
    pool.emissive = new Color(1, 1, 1);
    pool.emissiveIntensity = 0;
    pool.useLighting = false;
    pool.getShaderChunks('glsl').set('diffusePS', overlayAlbedoPS);
    pool.useFog = false;
    pool.getShaderChunks('glsl').set('fogPS', addedFogPS);
    pool.blendType = BLEND_ADDITIVE;
    pool.depthWrite = false;
    pool.cull = CULLFACE_NONE;
    pool.update();
  }
  return pool;
}

let groundShade: StandardMaterial | undefined;
/**
 * Soft shadows on the ground where there's no shadow map (src/world/ground-shadows.ts): their
 * vertex colors multiply whatever is there, white leaving it as it is, with the shared
 * material's depth layers so they sit on the road without flickering.
 */
export function groundShadowMaterial() {
  if (!groundShade) {
    groundShade = lowPolyMaterial().clone() as StandardMaterial;
    groundShade.diffuseVertexColor = false;
    groundShade.diffuse = new Color(0, 0, 0);
    groundShade.emissiveVertexColor = true;
    groundShade.emissive = new Color(1, 1, 1);
    groundShade.useLighting = false;
    groundShade.getShaderChunks('glsl').set('diffusePS', overlayAlbedoPS);
    groundShade.useFog = false;
    groundShade.getShaderChunks('glsl').set('fogPS', darkenFogPS);
    groundShade.blendType = BLEND_MULTIPLICATIVE;
    groundShade.depthWrite = false;
    groundShade.cull = CULLFACE_NONE;
    groundShade.update();
  }
  return groundShade;
}

/** How bright a lit window's glass glows at full night (above 1 is brighter than lamp-lit paint). */
export const windowGlow = 1.8;

/** Night-light state shared by everything that glows. */
export const night = { on: false, glow: 0 };

export function setNightGlow(lightsOn: boolean, amount: number) {
  night.on = lightsOn;
  night.glow = amount;
  // Lit windows burn brighter than anything a lamp lights.
  const w = windowMaterial();
  const pane = amount * windowGlow;
  // At night lights shine through the haze: what glows isn't faded out by distance, only dimmed by fog.
  const fog = !lightsOn;
  for (const m of [w, ...farWindowMaterials])
    if (Math.abs(m.emissiveIntensity - pane) > 0.01 || m.useFog !== fog) {
      m.emissiveIntensity = pane;
      m.useFog = fog;
      m.update();
    }
  // Lamps burn brighter than daylight at night.
  const g = glowMaterial();
  const lamp = lightsOn ? 1 + 1.5 * amount : 1;
  if (Math.abs(g.emissiveIntensity - lamp) > 0.01 || g.useFog !== fog) {
    g.emissiveIntensity = lamp;
    g.useFog = fog;
    g.update();
  }
  const p = poolMaterial();
  const pools = lightsOn ? amount * 0.8 : 0;
  if (Math.abs(p.emissiveIntensity - pools) > 0.01) {
    p.emissiveIntensity = pools;
    p.update();
  }
}

export function toMesh(device: GraphicsDevice, data: MeshData | PackedMesh, boughs?: Float32Array, rounds?: readonly number[], leaves?: Float32Array) {
  const mesh = new Mesh(device);
  mesh.setPositions(data.positions);
  mesh.setNormals(data.normals);
  mesh.setColors32(data.colors);
  const count = data.vertexCount;
  if (boughs) mesh.setVertexStream(SEMANTIC_ATTR13, boughs, 2, count);
  if (leaves) mesh.setVertexStream(SEMANTIC_ATTR10, leaves, 4, count);
  // The clouds' lobes (`softenClouds`): each corner's middle and radii.
  if (rounds)
    for (const [semantic, from] of [[SEMANTIC_ATTR12, 0], [SEMANTIC_ATTR13, 3]] as const)
      mesh.setVertexStream(semantic, new Float32Array(rounds.filter((_, i) => i % 6 >= from && i % 6 < from + 3)), 3, count);
  const indices = count > 65535 ? new Uint32Array(count) : new Uint16Array(count);
  for (let i = 0; i < count; i++) indices[i] = i;
  mesh.setIndices(indices);
  mesh.update();
  return mesh;
}

/**
 * A skinned mesh (specs/07-low-poly-look.md#people): each vertex follows up to four bones by
 * weight. A bone at rest sits at `rest[b]`, unturned, in the mesh's frame.
 */
export function toSkinnedMesh(device: GraphicsDevice, data: { mesh: MeshData; joints: number[]; weights: number[] }, rest: { x: number; y: number; z: number }[], names: string[]) {
  // Every stream goes in before the one update that builds the vertex buffer.
  const mesh = new Mesh(device);
  const n = data.mesh.vertexCount;
  mesh.setPositions(data.mesh.positions);
  mesh.setNormals(data.mesh.normals);
  mesh.setColors32(data.mesh.colors);
  mesh.setVertexStream(SEMANTIC_BLENDINDICES, new Uint8Array(data.joints), 4, n, TYPE_UINT8);
  mesh.setVertexStream(SEMANTIC_BLENDWEIGHT, new Float32Array(data.weights), 4, n);
  const indices = n > 65535 ? new Uint32Array(n) : new Uint16Array(n);
  for (let i = 0; i < n; i++) indices[i] = i;
  mesh.setIndices(indices);
  mesh.update();
  mesh.skin = new Skin(
    device,
    rest.map((o) => new Mat4().setTranslate(-o.x, -o.y, -o.z)),
    names,
  );
  return mesh;
}

/**
 * Frees the engine's copy, in ordinary memory, of geometry that's already on the graphics chip
 * (specs/35-graphics.md#memory). The engine keeps that copy only to restore the buffer after a
 * graphics reset, so the buffer also leaves its restore list: whoever built it must build it
 * again then. Only for geometry that's never changed after it's made.
 */
export function letGoOfCopy(target: Mesh | VertexBuffer | IndexBuffer) {
  const buffers = target instanceof Mesh ? [target.vertexBuffer, ...target.indexBuffer] : [target];
  for (const b of buffers) {
    if (!b?.storage || !(b.storage instanceof ArrayBuffer || ArrayBuffer.isView(b.storage))) continue;
    b.device.buffers.delete(b);
    // Destroying the buffer reads only the copy's size, to keep the memory count right.
    (b as { storage: unknown }).storage = { byteLength: b.numBytes };
  }
}

/** Creates an entity that renders the given mesh data with the shared material. */
/** Whether a mesh was made to cast shadows, from before `castShadowsUnder` first turned it off. */
const castsByDesign = new WeakMap<RenderComponent, boolean>();

/** Says whether a mesh is made to cast shadows (a graphics level's choice), and sets it so. */
export function designCastShadows(r: RenderComponent, cast: boolean) {
  castsByDesign.set(r, cast);
  r.castShadows = cast;
}

/**
 * Lets everything under `root` cast shadows as each part was made to, or none of it: something
 * too far off for its shadow to be drawn costs the shadow pass a check against each of the sun's
 * cascades, every frame, all the same (specs/35-graphics.md#frame-rate).
 */
export function castShadowsUnder(root: Entity | null, cast: boolean) {
  for (const r of (root?.findComponents('render') ?? []) as RenderComponent[]) {
    let designed = castsByDesign.get(r);
    if (designed === undefined) castsByDesign.set(r, (designed = r.castShadows));
    const want = cast && designed;
    if (r.castShadows !== want) r.castShadows = want;
  }
}

/** As `castShadowsUnder`, but only does the work when `cast` changes for `root`. */
const castingNow = new WeakMap<Entity, boolean>();
export function castShadowsIf(root: Entity, cast: boolean) {
  if (castingNow.get(root) === cast) return;
  castingNow.set(root, cast);
  castShadowsUnder(root, cast);
}

export function meshEntity(
  device: GraphicsDevice,
  name: string,
  data: MeshData | Mesh,
  options: { castShadows?: boolean; receiveShadows?: boolean; material?: StandardMaterial; letGo?: boolean } = {},
) {
  const entity = new Entity(name);
  const mesh = data instanceof Mesh ? data : toMesh(device, data);
  if (options.letGo) letGoOfCopy(mesh);
  entity.addComponent('render', {
    meshInstances: [new MeshInstance(mesh, options.material ?? lowPolyMaterial())],
    castShadows: options.castShadows ?? true,
    receiveShadows: options.receiveShadows ?? true,
  });
  return entity;
}
