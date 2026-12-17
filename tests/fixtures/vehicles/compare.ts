import frames from './frames.json';
import { targets } from './targets';
import { assemble, vertices } from './project';
import type { ModelId } from '../../../src/gameplay/vehicles';
import type { VehicleModel } from '../../../src/world/models/types';

type Point = number[];
// Scan at cell centers. Padding penalizes geometry outside the fixed target frame.
const N = 128,
  PAD = 16,
  W = N + 2 * PAD;
function fill(mask: Uint8Array, points: Point[]) {
  const ys = points.map((p) => p[1]);
  for (let y = Math.max(0, Math.ceil(Math.min(...ys) - 0.5)); y < Math.min(W, Math.max(...ys) - 0.5); y++) {
    const row = y + 0.5,
      xs: number[] = [];
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [a, b] = points[j],
        [c, d] = points[i];
      if (b > row !== d > row) xs.push(a + ((row - b) * (c - a)) / (d - b));
    }
    xs.sort((a, b) => a - b);
    for (let j = 1; j < xs.length; j += 2) {
      const start = Math.max(0, Math.ceil(xs[j - 1] - 0.5)),
        end = Math.min(W, Math.ceil(xs[j] - 0.5));
      if (end > start) mask.fill(1, y * W + start, y * W + end);
    }
  }
}
export function compare(id: ModelId, m: VehicleModel) {
  const t = targets[id];
  if (!t || id === 'formula') return [];
  let [lo, hi] = frames[id];
  let vs: Point[];
  if (t.loft) {
    const [count, front, back, half, bottom, top] = t.loft;
    lo = [-half, bottom, front];
    hi = [half, top, back];
    vs = vertices(assemble(m)[0]).slice(0, 3 * count);
  } else
    vs = assemble(m)
      .filter((p) => p.name !== 'effect' && p.name !== 'deer')
      .flatMap(vertices);
  const norm = (n: number, i: number) => (n - lo[i]) / (hi[i] - lo[i]);
  return (['front', 'side', 'rear'] as const).map((view) => {
    const side = view === 'side',
      axis = side ? 2 : 0;
    const cell = (x: number, y: number) => [PAD + N * (view === 'front' ? 1 - x : x), PAD + N * y];
    const project = (p: Point) => cell(norm(p[axis], axis), norm(p[1], 1));
    const actual = new Uint8Array(W * W),
      goal = new Uint8Array(W * W);
    for (let i = 0; i < vs.length; i += 3) {
      const tri = vs.slice(i, i + 3);
      if (id === 'sleigh' && tri.some((v) => v[2] < -1.7)) continue;
      fill(actual, tri.map(project));
    }
    const wheels = m.wheels.map((w) => norm(w.position[2], 2));
    const fit = (x: number) => {
      if (!side || !t.axles) return x / 100;
      const a = [0, ...t.axles, 100],
        b = [0, Math.min(...wheels), Math.max(...wheels), 1];
      const j = x <= a[1] ? 1 : x <= a[2] ? 2 : 3;
      return b[j - 1] + ((x - a[j - 1]) * (b[j] - b[j - 1])) / (a[j] - a[j - 1]);
    };
    const polygons = (side ? t.side : t.end).split('|').map((poly) =>
      poly.split(' ').map((pair) => {
        const [x, y] = pair.split(',').map(Number);
        return cell(fit(x), y / 100);
      }),
    );
    for (const poly of polygons) fill(goal, poly);
    if (!t.loft && id !== 'snowmobile' && id !== 'tank' && id !== 'sleigh')
      for (const w of m.wheels) {
        const [x, y, z] = w.position,
          r = w.radius;
        if (side)
          fill(
            goal,
            Array.from({ length: 16 }, (_, i) => project([x, y + r * Math.cos((i * Math.PI) / 8), z + r * Math.sin((i * Math.PI) / 8)])),
          );
        else {
          const half = (m.wheel.bounds().max[0] - m.wheel.bounds().min[0]) / 2;
          fill(
            goal,
            [
              [x - half, y - r],
              [x + half, y - r],
              [x + half, y + r],
              [x - half, y + r],
            ].map(project),
          );
        }
      }
    let intersection = 0,
      union = 0;
    const edge: Point[] = [];
    for (let i = 0; i < goal.length; i++) {
      intersection += goal[i] & actual[i];
      union += goal[i] | actual[i];
      if (actual[i] && (!actual[i - 1] || !actual[i + 1] || !actual[i - W] || !actual[i + W]))
        edge.push([(i % W) + 0.5, Math.floor(i / W) + 0.5]);
    }
    // Score silhouette corners. Internal joins and support roots aren't
    // exposed boundaries. Keep them in the mask but score the appendage tips.
    const joins: Partial<Record<ModelId, number[]>> = side
      ? { webcar: [5, 6], plow: [6, 10], speedboat: [1] }
      : { nightcar: [2, 4, 7, 9], sleigh: [2, 7, 15, 18] };
    const distances = polygons.flat().map(([x, y]) => Math.min(...edge.map(([a, b]) => Math.max(Math.abs(a - x), Math.abs(b - y)))) / N);
    // These stations are visible in the surface but can be covered in silhouette
    // by another part. Measure to projected triangle edges at those stations.
    const errors = distances.slice();
    for (const k of joins[id] ?? []) {
      const [x, y] = polygons.flat()[k];
      const surface = t.loft ? vertices(assemble(m)[0]) : vs;
      for (let i = 0; i < surface.length; i++) {
        const [a, b] = project(surface[i]);
        const [c, d] = project(surface[i % 3 === 2 ? i - 2 : i + 1]);
        const dx = c - a,
          dy = d - b;
        const u = Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy || 1)));
        errors[k] = Math.min(errors[k], Math.max(Math.abs(a + u * dx - x), Math.abs(b + u * dy - y)) / N);
      }
    }
    return { view, iou: intersection / union, errors, distances, actual, goal };
  });
}
