// The white lamps that light at the back while a car reverses (specs/35-graphics.md#headlights).
// Each is a clear lens set into the car's own brake lamp, worked out from that lamp's shape, so
// every model has them, detailed bodies included.
import { lampHalo } from '../building-mesh';
import { MeshData, orientToward, type Vec3 } from '../lowpoly';

const colors = { top: 0xffffff, bottom: 0xe8eeff, halo: 0x74767c };
/** How far proud of the brake lamp, m. */
const proud = 0.008;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** The rearmost point of `mesh` at (x, y), or null beside it. */
function backAt(mesh: MeshData, x: number, y: number) {
  const p = mesh.positions;
  let back: number | null = null;
  for (let i = 0; i < p.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = p.slice(i, i + 9);
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-9) continue;
    const v = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area, w = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area;
    if (v < -1e-6 || w < -1e-6 || v + w > 1 + 1e-6) continue;
    back = Math.max(back ?? -Infinity, az + v * (bz - az) + w * (cz - az));
  }
  return back;
}

/** The lenses, and their halos at night, for a car with these brake lamps; null without a pair of them (a bike's one, or none). */
export function reverseLamps(brakes: MeshData | undefined): { lenses: MeshData; halos: MeshData } | null {
  if (!brakes?.vertexCount) return null;
  const lenses = new MeshData(), halos = new MeshData(), p = brakes.positions;
  for (const side of [-1, 1]) {
    let inner = Infinity, outer = -Infinity, low = Infinity, high = -Infinity, back = -Infinity;
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i] * side;
      // One lamp in the middle, as on a bike.
      if (x < 0.1 && x > -0.1) return null;
      if (x < 0) continue;
      inner = Math.min(inner, x);
      outer = Math.max(outer, x);
      low = Math.min(low, p[i + 1]);
      high = Math.max(high, p[i + 1]);
      back = Math.max(back, p[i + 2]);
    }
    if (inner > outer) return null;
    // Toward the inside of the lamp, a little below its middle.
    const wide = outer - inner, tall = high - low, w = Math.min(0.9 * wide, clamp(0.36 * wide, 0.075, 0.17)), h = Math.min(0.72 * tall, clamp(0.5 * tall, 0.055, 0.12));
    const x0 = inner + 0.12 * (wide - w), y0 = low + 0.4 * (tall - h);
    const corners = [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]] as const;
    // Lying on the lamp's own face, however it curves; a corner past its edge goes as far back as the rest.
    const depths = corners.map(([x, y]) => backAt(brakes, x * side, y)), rest = Math.max(...depths.map((d) => d ?? -Infinity));
    const at = corners.map(([x, y], i): Vec3 => [x * side, y, (depths[i] ?? (Number.isFinite(rest) ? rest : back)) + proud]);
    const facing = orientToward(at, [at[0][0], at[0][1], back + 10]);
    lenses.polygon(facing, facing.map(([, y]) => (y > y0 + h / 2 ? colors.top : colors.bottom)), 8);
    lampHalo(halos, side * (x0 + w / 2), y0 + h / 2, back + 0.08, 0.4, colors.halo);
  }
  return { lenses, halos };
}
