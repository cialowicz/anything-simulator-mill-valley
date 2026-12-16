// Foliage only. The scan still owns tree locations, heights, colliders and save keys.
import type { MeshData } from './lowpoly';
import { hash } from './trees';
import { canopyRules } from './canopy-line';

export const groveWidth = 1.95;
export const maxLean = 0.065;
const plain = { width: 1, droop: 0, lean: 0, tone: 0 };
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => x * x * (3 - 2 * x);

// Include the cable spans, station search radius and nearby overhanging trees.
// Read the stations on first use. The map loads the canopy and ridge in
// either order, and ridge clearance also uses the trees' actual lean.
function stationBounds() {
  const xs = canopyRules.stations.map(p => p.x), zs = canopyRules.stations.map(p => p.z);
  return { west: Math.min(...xs), east: Math.max(...xs), north: Math.min(...zs), south: Math.max(...zs) };
}
let bounds: ReturnType<typeof stationBounds> | undefined;

export function patch(x: number, z: number, salt: number) {
  const i = Math.floor(x), j = Math.floor(z);
  const a = smooth(x - i), b = smooth(z - j);
  return (1 - b) * ((1 - a) * hash(i, j, salt) + a * hash(i + 1, j, salt)) +
    b * ((1 - a) * hash(i, j + 1, salt) + a * hash(i + 1, j + 1, salt));
}

/** A rotated 82 m field shared by the canopy and the woodland floor. */
export function standCover(x: number, z: number) {
  return patch((4 * x + 3 * z) / 410, (4 * z - 3 * x) / 410, 41);
}

/** Sample once when streaming a tree, independent of draw block, order and level of detail. */
export function groveStyle(x: number, z: number, height: number) {
  const { west, east, north, south } = bounds ??= stationBounds();
  const clearance = Math.max(west - x, x - east, north - z, z - south);
  const amount = clamp((height - 14) / 12) * clamp((clearance - 90) / 80);
  if (!amount) return plain;
  // Rotate the broad stands away from the scan axes. A smaller field breaks up their edges.
  const stand = standCover(x, z);
  const edge = patch(x / 31, z / 31, 43);
  const fullness = smooth(clamp(0.54 + 1.65 * (stand - 0.5) + 0.82 * (edge - 0.5)));
  const i = Math.floor(x * 8), j = Math.floor(z * 8);
  const local = hash(i, j, 47) - 0.5;
  return {
    width: 1 + amount * (Math.min(groveWidth, 0.94 + fullness * 0.9 + local * 0.34) - 1),
    droop: amount * (0.025 + fullness * 0.115 + hash(i, j, 49) * 0.06),
    lean: amount * maxLean * (2 * hash(i, j, 51) - 1),
    tone: amount * (edge - 0.5 + 1.1 * local),
  };
}

// Shared mesh attribute, including in depth and shadow passes where vertex color may
// be absent. Multiplying the y column by (h - y) / y keeps the treetop and root fixed.
export function boughWeights(mesh: MeshData) {
  const weights = new Float32Array(mesh.vertexCount * 2);
  const h = mesh.bounds().max[1];
  for (let i = 0; i < mesh.vertexCount; i++) {
    if (mesh.colors[4 * i + 1] <= mesh.colors[4 * i]) continue;
    const y = mesh.positions[i * 3 + 1];
    weights[2 * i] = 1;
    weights[2 * i + 1] = (h - y) / y;
  }
  return weights;
}
