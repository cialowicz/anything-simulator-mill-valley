// Rooms behind the shops' display glass, on Medium, High and Ultra (specs/35-graphics.md#shop-windows).
// Nothing is built in there: the shader follows the line of sight through the pane to a stand of
// goods just inside, then to the floor, the ceiling and the shelves along the back wall, so the
// room shifts behind the glass as you walk past. Each pane's lower corners are on the display
// glass's own depth layer and its upper ones on the next (`addDetailedBuilding`), which tells the
// shader the panes from the other lights and how high up one a spot is.
import { decalLayer } from '../world/lowpoly';
import { displayOffset, displayPane } from '../world/lit-windows';
import { skySeenPS } from './car-paint';

const { low, high, deep, ceiling, stand } = displayPane;
const f = (n: number) => n.toFixed(3);
const layer = decalLayer(displayOffset);

/** Vertex side, after `depthLayerVS`: x is 1 on display glass, y how far up the pane, 0-1. */
export const shopPaneVS = {
  declare: '\nvarying vec2 vShop;\n',
  main: `
vShop = vec2(0.0);
#ifdef VERTEX_COLOR
  if (layer > ${layer - 1}.5 && layer < ${layer + 1}.5) vShop = vec2(1.0, layer - ${layer}.0);
#endif
`,
};

/** The glass's own light: 'lit' as the material had it, the rooms and what the panes reflect. */
export const shopRoomPS = `
varying vec2 vShop;
uniform vec3 material_emissive;
uniform float material_emissiveIntensity;
${skySeenPS}
#if defined(FORWARD_PASS) && defined(LIT_NEEDS_NORMAL)
float shopHash(vec2 c) {
  return fract(sin(dot(mod(c, 512.0), vec2(12.9898, 78.233))) * 43758.5453);
}
// Paint, cloth and paper: a shop leans to a few colors of its own, none of them loud.
vec3 shopHue(float h, float shop) {
  float hue = fract(shop * 0.37 + 0.06 + 0.34 * (h - 0.5));
  vec3 pure = clamp(abs(fract(hue + vec3(0.0, 0.67, 0.33)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
  float value = 0.36 + 0.5 * fract(h * 7.31);
  return value * mix(vec3(1.0, 0.95, 0.86), pure, 0.12 + 0.42 * fract(h * 13.7));
}
// What's seen from 'at' (meters along the wall, above the floor) along 'ray' (along, up, in).
// The result's alpha is how much of it is a lamp. 'wide' is a pixel's width on the glass.
vec4 shopRoom(vec2 at, vec3 ray, float wide, float shop) {
  // The stand in the window, a thing for sale here and there on it.
  float t = ${f(stand)} / ray.z;
  vec2 p = at + ray.xy * t;
  if (p.y < 0.42) return vec4(vec3(0.3, 0.22, 0.15) * (p.y > 0.37 ? 1.5 : 0.8), 0.0);
  vec2 cell = vec2(floor(p.x / 0.62), shop);
  float kind = shopHash(cell);
  if (kind > 0.3) {
    float x = abs(fract(p.x / 0.62) - 0.5) * 0.62, y = p.y - 0.42;
    float tall = 0.25 + 0.75 * shopHash(cell + 3.0), broad = 0.1 + 0.15 * shopHash(cell + 7.0);
    // Boxes and bags, or things that narrow toward the top.
    if (kind > 0.62) broad *= 1.0 - 0.75 * smoothstep(0.45, 1.0, y / tall);
    if (y < tall && x < broad) return vec4(shopHue(shopHash(cell + 11.0), shop) * (1.05 - 0.35 * x / broad), 0.0);
  }
  float floorAt = ray.y < -1e-4 ? -at.y / ray.y : 1e4;
  float ceilingAt = ray.y > 1e-4 ? (${f(ceiling)} - at.y) / ray.y : 1e4;
  float backAt = ${f(deep)} / ray.z;
  t = min(backAt, min(floorAt, ceilingAt));
  vec3 q = vec3(at, 0.0) + ray * t;
  float dim = 1.0 - 0.45 * clamp(q.z / ${f(deep)}, 0.0, 1.0);
  if (ceilingAt <= t) {
    // Lamps in rows across the ceiling.
    float lamp = step(abs(fract(q.z / 1.5) - 0.5), 0.09) * step(abs(fract(q.x / 2.2) - 0.5), 0.36);
    return vec4(vec3(0.62, 0.6, 0.55) * dim + lamp * 0.4, lamp);
  }
  if (floorAt <= t) return vec4(mix(vec3(0.34, 0.25, 0.17), vec3(0.42, 0.41, 0.39), step(0.5, shopHash(vec2(shop, 1.0)))) * dim, 0.0);
  // Shelves of goods along the back, blurred to their average where they'd be finer than a pixel.
  vec3 wall = mix(vec3(0.62, 0.55, 0.45), vec3(0.45, 0.52, 0.5), shopHash(vec2(shop, 2.0)));
  if (q.y > 2.25) return vec4(wall * dim, 0.0);
  // Cases of shelves with bare wall and a picture between some of them.
  float bay = q.x / 1.9;
  vec2 rack = vec2(floor(bay), shop + 31.0);
  float across = fract(bay);
  if (shopHash(rack) < 0.34) {
    vec2 frame = abs(vec2(across - 0.5, (q.y - 1.5) / 1.9));
    bool picture = frame.x < 0.24 && frame.y < 0.2;
    return vec4((picture ? shopHue(shopHash(rack + 3.0), shop) * (frame.x > 0.21 || frame.y > 0.17 ? 0.35 : 1.0) : wall) * dim, 0.0);
  }
  if (across < 0.035 || across > 0.965) return vec4(vec3(0.3, 0.22, 0.15) * dim, 0.0);
  float row = q.y / 0.45;
  vec2 box = vec2(floor(q.x / 0.24), floor(row) + shop * 9.0);
  float up = fract(row), full = 0.35 + 0.5 * shopHash(box);
  vec3 goods = up > 0.92 ? vec3(0.45, 0.33, 0.22) : up < full && shopHash(box + 5.0) > 0.12 ? shopHue(shopHash(box + 9.0), shop) : wall * 0.35;
  return vec4(mix(goods, vec3(0.3, 0.26, 0.21), smoothstep(0.1, 0.3, wide)) * dim, 0.0);
}
#endif
void getEmission() {
  dEmission = material_emissive * material_emissiveIntensity;
  #ifdef STD_EMISSIVE_VERTEX
  dEmission *= saturate(vVertexColor.a);
  #endif
#if defined(FORWARD_PASS) && defined(LIT_NEEDS_NORMAL)
  if (uDetail.w > 0.5 && vShop.x > 0.5) {
    vec3 n = dVertexNormalW;
    vec2 along = normalize(vec2(-n.z, n.x));
    vec3 look = -dViewDirW;
    vec3 ray = vec3(dot(look.xz, along), look.y, max(0.06, -dot(look, n)));
    float s = dot(vPositionW.xz, along);
    // One look to a wall: walls standing on other lines are other shops.
    float shop = floor(sdNoise(vec2(dot(vPositionW.xz, n.xz) * 0.31, 0.5), 21.0) * 6.0);
    vec4 room = shopRoom(vec2(s, mix(${f(low)}, ${f(high)}, vShop.y)), ray, fwidth(s) / ray.z, shop);
    float day = dot(uPaintSky.rgb, vec3(0.3, 0.6, 0.1));
    // Whiter than a home's window glow.
    vec3 light = vec3(0.5 * day) + dot(dEmission, vec3(0.3, 0.6, 0.1)) * vec3(1.0, 0.86, 0.66);
    float facing = saturate(dot(n, dViewDirW));
    float share = 0.16 + 0.7 * pow(1.0 - facing, 4.0);
    vec3 seen = skySeen(2.0 * dot(n, dViewDirW) * n - dViewDirW, vPositionW);
    dEmission = mix(room.rgb * room.rgb * light * (1.6 + 1.6 * room.a), seen, share);
    litArgs_albedo *= 0.06;
  }
#endif
}
`;
