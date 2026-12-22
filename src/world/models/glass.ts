// Keeping snow off vehicles' glass (specs/48-seasons.md#snow-on-vehicles). The shared material
// reads a vertex's depth layer from its alpha as `255 − layer`; a layer of 128 or more also says
// "no snow here", and the shader pulls it by the layer under that flag alone. Depth layers in use
// stay below 64, so the flag never mixes with a real layer. 64 marks a car's shiny paint
// (specs/50-vehicle-silhouettes.md#paint-and-glass).
import type { MeshData } from '../lowpoly';
import type { VehicleModel } from './types';
import { glass } from './vehicles';

/** Added to a vertex's depth layer to keep snow off it. */
export const snowlessLayer = 128;

/** Whether a vertex's alpha byte carries the no-snow flag. */
export const snowless = (alpha: number) => 255 - alpha >= snowlessLayer;

/** Added to a vertex's depth layer where it's a car's shiny paint. */
export const paintLayer = 64;
/** Whether a vertex's alpha byte carries the paint flag. */
export const painted = (alpha: number) => (255 - alpha) % snowlessLayer >= paintLayer;

/** Flags vertices `start` to `end` of `mesh` to take no snow (once: flagging twice changes nothing). */
export function keepSnowOff(mesh: MeshData, start: number, end: number) {
  for (let v = start; v < end; v++) if (!snowless(mesh.colors[v * 4 + 3])) mesh.colors[v * 4 + 3] -= snowlessLayer;
}

/** Colors of a car's parts that aren't painted, even on a car whose paint is close to one: chrome, plastic, rubber, plates and lamps. */
const unpainted = [0xc8cdd1, 0x303336, 0x2b2d30, 0x2a2b2d, 0x3e3b38, 0xf3f1ea, 0xfff3cf, 0xd43a2e, 0xf3a537];
/** Whether (r, g, b) is `of` times a number from `low` to `high`, as `shade` and the mesh builder's gradient make it. */
function shadeOf(r: number, g: number, b: number, of: number[], low: number, high: number, slack: number) {
  const top = of.indexOf(Math.max(...of));
  const at = [r, g, b],
    k = at[top] / Math.max(1, of[top]);
  // A pale color's lighter shade stops at 255, which bends the whole gradient a little.
  const give = of[top] * 1.08 > 255 ? slack + 12 : slack;
  return k > low && k < high && of.every((v, i) => Math.abs(Math.min(255, v * k) - at[i]) <= give);
}
const shone = new WeakSet<MeshData>();
/** Marks a car's painted panels, the faces in its paint or a shade of it, once per model. */
export function shinePaint(model: VehicleModel) {
  const { body, paint } = model;
  if (paint === undefined || shone.has(body)) return;
  shone.add(body);
  const coat = channels(paint);
  // On a silver car, chrome in the same silver may as well shine.
  const others = unpainted.map(channels).filter((of) => of.some((v, i) => Math.abs(v - coat[i]) > 10));
  mark(body, (r, g, b) => shadeOf(r, g, b, coat, 0.52, 1.35, 4) && !others.some((of) => shadeOf(r, g, b, of, 0.78, 1.1, 2)));
}

/** Marks a mesh's faces in shades of `paint` as painted metal, where its builder knows no trim looks like them. */
export function markPaint(m: MeshData, paint: number) {
  const coat = channels(paint);
  mark(m, (r, g, b) => shadeOf(r, g, b, coat, 0.52, 1.35, 4));
}

function mark(m: MeshData, inCoat: (r: number, g: number, b: number) => boolean) {
  const c = m.colors;
  const inPaint = (v: number) => !snowless(c[v * 4 + 3]) && !painted(c[v * 4 + 3]) && inCoat(c[v * 4], c[v * 4 + 1], c[v * 4 + 2]);
  for (let v = 0; v < m.vertexCount; v += 3) if (inPaint(v) && inPaint(v + 1) && inPaint(v + 2)) for (let k = 0; k < 3; k++) c[(v + k) * 4 + 3] -= paintLayer;
}

const channels = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
// Read when first needed: models that mark their own glass import this module while
// vehicles.ts, which defines the shared glass, is still loading.
let ends: number[][] | undefined;

/** Whether an RGB color lies on the glass's gradient (as `paintedPolygon` paints it, to rounding). */
export function isGlass(r: number, g: number, b: number) {
  ends ??= typeof glass === 'number' ? [channels(glass), channels(glass)] : [channels(glass.bottom), channels(glass.top)];
  const [low, high] = ends;
  const span = high[0] - low[0] || 1;
  const t = (r - low[0]) / span;
  if (t < -0.02 || t > 1.02) return false;
  return Math.abs(g - (low[1] + (high[1] - low[1]) * t)) <= 2.5 && Math.abs(b - (low[2] + (high[2] - low[2]) * t)) <= 2.5;
}

const marked = new WeakSet<MeshData>();
/**
 * Keeps snow off a vehicle's glass, once per model: its panes (a car's windows, by vertex) and
 * anything else painted in the glass's colors (canopies, a bus's or a plow's windows).
 */
export function keepSnowOffGlass(model: VehicleModel) {
  const body = model.body;
  if (marked.has(body)) return;
  marked.add(body);
  for (const p of model.panes ?? []) keepSnowOff(body, p.start, p.end);
  const c = body.colors;
  for (let tri = 0; tri < body.vertexCount; tri += 3) {
    let all = true;
    for (let v = tri; v < tri + 3 && all; v++) all = isGlass(c[v * 4], c[v * 4 + 1], c[v * 4 + 2]);
    if (all) keepSnowOff(body, tri, tri + 3);
  }
}
