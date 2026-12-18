// How finely a chunk is drawn at a distance. A chunk goes finer as soon as it's inside a line, but
// coarser again only once it's well past it, so one sitting on a line isn't rebuilt back and
// forth: not as the camera sways about it, and not while fast travel builds around where you land
// and each frame builds around the camera a few meters off, which never finished at all
// (specs/35-graphics.md#memory). Roads, buildings and trees have margins of their own.

/** How far past its line a chunk must be before it's drawn coarser again, in meters. */
export const coarserAfter = 60;

/**
 * The terrain level for a chunk `d` m away (1 for 5 m cells, 2 for 10 m, `far` beyond the detail
 * radius), drawn at level `current` now (0 before it has any terrain).
 */
export function terrainLevel(d: number, current: number, q: { fineTerrain: number; detail: number }, far: number) {
  const plain = d < q.fineTerrain ? 1 : d < q.detail ? 2 : far;
  if (!current || plain <= current) return plain;
  const line = current === 1 ? q.fineTerrain : q.detail;
  return d < line + coarserAfter ? current : plain;
}

/** Whether a chunk's parked cars are drawn in full `d` m away; `current` is whether they are now (null before they're built). */
export function fullParked(d: number, current: boolean | null, close: number) {
  return current ? d < close + coarserAfter : d < close;
}

export type TreeLevel = 'usual' | 'far';
export const treeMargin = 600;

/** Retained trees still change detail, even on Low where the loading
 * radius is smaller than the distance to the simpler crowns. */
export function treeLevel(d: number, current: TreeLevel | null, radius: number): TreeLevel | null {
  if (current === null ? d >= radius : d > radius + treeMargin) return null;
  return d > (current === 'far' ? 360 : 420) ? 'far' : 'usual';
}
