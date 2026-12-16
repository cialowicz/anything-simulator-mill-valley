import { deckHeight } from './bridges';
import type { Edge, Terrain } from './map';
import type { Contact } from '../physics/world';
import type { MeshData, Vec3 } from './lowpoly';

const first = 90,
  last = 480,
  step = 6.5;
const concrete = 0xb6b1a2;

// Sample the existing curved centerline. The two feet penetrate the banks
// and the crown sits just below the sloping deck.
export function inletArch(edges: Edge[], terrain: Terrain) {
  const edge = edges.find(
    e => e.deck && e.name === 'Fairfax-Bolinas Road' && e.length > last && Math.hypot(e.points[0].x + 7540, e.points[0].z + 3942) < 2,
  );
  if (!edge) return;
  const sections = [];
  let i = 1;
  for (let s = first; s <= last; s += step) {
    while (edge.lengths[i] < s) i++;
    const a = edge.points[i - 1],
      b = edge.points[i],
      length = edge.lengths[i] - edge.lengths[i - 1];
    const dx = (b.x - a.x) / length,
      dz = (b.z - a.z) / length;
    const x = a.x + dx * (s - edge.lengths[i - 1]),
      z = a.z + dz * (s - edge.lengths[i - 1]);
    const t = (s - first) / (last - first),
      u = (2 * t - 1) ** 2;
    const top = deckHeight(edge, s) - 0.55;
    const y = top - 5 - (190 + 24 * t) * u;
    sections.push({
      s,
      x,
      z,
      dx,
      dz,
      top,
      y: u === 1 ? Math.min(y, terrain.heightAt(x, z) - 10) : y,
      depth: 5 + 7 * u,
      post: (s - first) % (5 * step) === 0 && u < 1,
    });
  }
  const xs = sections.map(p => p.x),
    zs = sections.map(p => p.z);
  return {
    edge,
    sections,
    first,
    last,
    minX: Math.min(...xs) - 5,
    maxX: Math.max(...xs) + 5,
    minZ: Math.min(...zs) - 5,
    maxZ: Math.max(...zs) + 5,
  };
}

export type InletArch = NonNullable<ReturnType<typeof inletArch>>;
type Rib = InletArch['sections'][number];
function point(p: Rib, d: number, y: number, along = 0): Vec3 {
  return [p.x - p.dz * d + p.dx * along, y, p.z + p.dx * d + p.dz * along];
}

export function addArch(mesh: MeshData, arch: InletArch, from: number, to: number) {
  for (const d of [-3, 3]) {
    const ring = (p: Rib) => [
      point(p, d - 1.3, p.y),
      point(p, d + 1.3, p.y),
      point(p, d + 1.3, p.y + p.depth),
      point(p, d - 1.3, p.y + p.depth),
    ];
    for (let i = 1; i < arch.sections.length; i++) {
      const a = arch.sections[i - 1],
        b = arch.sections[i];
      if (a.s < from || a.s >= to) continue;
      mesh.loft([ring(a), ring(b)], concrete, false);
      if (a.post) {
        const ends = [a.y + a.depth - 0.6, a.top + 0.1].map(y => [
          point(a, d - 1, y, -1),
          point(a, d - 1, y, 1),
          point(a, d + 1, y, 1),
          point(a, d + 1, y, -1),
        ]);
        mesh.loft(ends, concrete);
      }
    }
  }
}

export function archContact(arch: InletArch, x: number, z: number, radius: number, y0: number, y1: number): Contact | null {
  if (x < arch.minX - radius || x > arch.maxX + radius || z < arch.minZ - radius || z > arch.maxZ + radius) return null;
  for (let i = 1; i < arch.sections.length; i++) {
    const a = arch.sections[i - 1],
      b = arch.sections[i];
    if (Math.abs(x - a.x) > radius + 12 || Math.abs(z - a.z) > radius + 12) continue;
    for (const d of [-3, 3]) {
      const dx = b.x - a.x - (b.dz - a.dz) * d,
        dz = b.z - a.z + (b.dx - a.dx) * d;
      const u = x - a.x + a.dz * d,
        v = z - a.z - a.dx * d;
      const t = Math.max(0, Math.min(1, (u * dx + v * dz) / (dx * dx + dz * dz)));
      const y = a.y + (b.y - a.y) * t;
      const post = a.post && Math.hypot(u, v) < radius + 1 && y1 > a.y + a.depth - 0.6 && y0 < a.top;
      if (!post && (y1 <= y || y0 >= y + a.depth + (b.depth - a.depth) * t)) continue;
      const nx = post ? u : u - t * dx,
        nz = post ? v : v - t * dz,
        len = Math.hypot(nx, nz);
      const depth = radius + (post ? 1 : 1.3) - len;
      if (depth > 0) return { nx: len ? nx / len : 1, nz: len ? nz / len : 0, depth };
    }
  }
  return null;
}
