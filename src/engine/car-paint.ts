// Shiny paint and glass on vehicles, at every graphics level (specs/50-vehicle-silhouettes.md#paint-and-glass).
// What they reflect is worked out from the direction alone: the game's sky over a line of trees
// that slides by as the car moves. No picture of the surroundings, no extra pass. Paint is
// marked by vertex (`shinePaint`), handed over by `depthLayerVS` as a `vSnowP.w` of 0.25; glass is 1.
import type { GraphicsDevice } from 'playcanvas';

/** GLSL telling a spot's finish apart, after `vSnowP` and `uDetail` are declared. */
export const paintKindPS = `
// How the car's paint is finished: 0 gloss, 1 metallic, 2 pearl, 3 matte, 4 chrome (src/gameplay/car-look.ts).
uniform float uFinish;
bool finished(float kind) { return abs(uFinish - kind) < 0.5; }
bool glassSpot() { return vSnowP.w > 0.5; }
bool paintSpot() { return vSnowP.w > 0.1 && vSnowP.w < 0.5; }
`;

/** The sun's highlight: tight on paint and glass, broad as before on the rest. */
export const paintGlossPS = `
uniform float material_gloss;
void getGlossiness() {
  dGlossiness = material_gloss + 0.0000001;
#ifdef FORWARD_PASS
  if (uDetail.y > 0.5) dGlossiness = glassSpot() ? 0.93 : paintSpot() ? (finished(3.0) ? 0.3 : finished(4.0) ? 0.93 : 0.8) : dGlossiness;
#endif
}
`;

/** GLSL for what a shiny surface at `p` reflects looking along `r`: the sky over a line of trees. After `sdNoise`. */
export const skySeenPS = `
// The sky at the horizon (linear), and how far cloud closes it over (0-1).
uniform vec4 uPaintSky;
vec3 skySeen(vec3 r, vec3 p) {
  vec3 high = mix(uPaintSky.rgb * vec3(0.2, 0.42, 0.8), uPaintSky.rgb * 0.8, uPaintSky.a);
  vec3 sky = mix(uPaintSky.rgb, high, smoothstep(0.02, 0.7, r.y));
  // Trees round the horizon over darker ground, as bright as the sky lets them be.
  vec2 az = r.xz / max(1e-3, length(r.xz));
  float trees = 0.16 + 0.5 * (sdNoise(az * 5.0 + p.xz * 0.035, 3.0) - 0.35) + 0.07 * sdNoise(az * 22.0 + p.xz * 0.1, 5.0);
  float light = dot(uPaintSky.rgb, vec3(0.3, 0.6, 0.1));
  vec3 land = light * mix(vec3(0.2, 0.2, 0.19), vec3(0.11, 0.16, 0.09), smoothstep(-0.35, 0.0, r.y));
  return mix(land, sky, smoothstep(trees - 0.025, trees + 0.025, r.y));
}
`;

/** The reflection, laid on as light of its own, taking its share from the surface's color. */
export const paintShinePS = `
${skySeenPS}
void getEmission() {
  dEmission = vec3(0.0);
#if defined(FORWARD_PASS) && defined(LIT_NEEDS_NORMAL)
  bool pane = glassSpot(), coat = paintSpot();
  if (uDetail.y > 0.5 && (pane || coat)) {
    vec3 n = dVertexNormalW;
    float facing = saturate(dot(n, dViewDirW));
    vec3 seen = skySeen(2.0 * dot(n, dViewDirW) * n - dViewDirW, vPositionW);
    float edge = pow(1.0 - facing, 5.0);
    float share = pane ? 0.24 + 0.66 * edge : finished(4.0) ? 0.78 + 0.2 * edge : finished(3.0) ? 0.0 : finished(1.0) ? 0.1 + 0.5 * edge : 0.05 + 0.5 * edge;
    share *= 1.0 - snowLaid;
    // Paint is richer face on and deeper as it turns away.
    if (coat) {
      float gray = dot(litArgs_albedo, vec3(0.3, 0.6, 0.1));
      vec3 deep = max(vec3(0.0), mix(vec3(gray), litArgs_albedo, 1.12)) * (0.74 + 0.38 * facing);
      // Metallic: bright where it faces you, falling away fast.
      if (finished(1.0)) deep = max(vec3(0.0), mix(vec3(gray), litArgs_albedo, 1.05)) * (0.42 + 0.95 * facing * facing) + 0.035 * facing * facing;
      // Pearl: turning to its neighbors round the color wheel as it turns away.
      if (finished(2.0)) deep = mix(litArgs_albedo * 1.08, mix(litArgs_albedo.brg, vec3(gray), 0.25) * 1.25 + 0.05, smoothstep(0.85, 0.25, facing));
      if (finished(3.0)) deep = mix(vec3(gray), litArgs_albedo, 0.9) * 0.92;
      litArgs_albedo = mix(deep, litArgs_albedo, snowLaid);
    }
    // Chrome takes the paint's tint.
    if (coat && finished(4.0)) seen *= mix(vec3(1.0), litArgs_albedo / max(0.05, max(litArgs_albedo.r, max(litArgs_albedo.g, litArgs_albedo.b))), 0.75);
    litArgs_albedo *= 1.0 - share;
    dEmission = seen * share;
  }
#endif
}
`;

/** Feeds the paint the sky it reflects: the horizon's color as painted (sRGB, 0-1), and how far cloud closes the sky over. */
export function usePaintSky(device: GraphicsDevice) {
  const uniform = device.scope.resolve('uPaintSky');
  const value = new Float32Array([0.6, 0.75, 0.85, 0]);
  uniform.setValue(value);
  return (r: number, g: number, b: number, cloud: number) => {
    value[0] = r ** 2.2;
    value[1] = g ** 2.2;
    value[2] = b ** 2.2;
    value[3] = cloud;
    uniform.setValue(value);
  };
}
