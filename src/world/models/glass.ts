// Keeping snow off vehicles' glass (specs/48-seasons.md#snow-on-vehicles). The shared material
// reads a vertex's depth layer from its alpha as `255 − layer`; a layer of 128 or more also says
// "no snow here", and the shader pulls it by the layer under that flag alone. Depth layers in use
// stay far below 64, so the flag never mixes with a real layer.
import type { MeshData } from '../lowpoly';
import type { VehicleModel } from './types';
import { glass } from './vehicles';

/** Added to a vertex's depth layer to keep snow off it. */
export const snowlessLayer = 128;

/** Whether a vertex's alpha byte carries the no-snow flag. */
export const snowless = (alpha: number) => 255 - alpha >= snowlessLayer;

/** Flags vertices `start` to `end` of `mesh` to take no snow (once: flagging twice changes nothing). */
export function keepSnowOff(mesh: MeshData, start: number, end: number) {
  for (let v = start; v < end; v++) if (!snowless(mesh.colors[v * 4 + 3])) mesh.colors[v * 4 + 3] -= snowlessLayer;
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
