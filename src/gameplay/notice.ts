// Who a townsperson or story character watches, waves at and turns to: the nearest player on
// foot within reach, so every device shows them looking at the same person
// (docs/object-model-design.md).

/** The nearest of `players` to `at` within `reach` m, or null. */
export function watchedBy<T extends { x: number; z: number }>(players: readonly T[], at: { x: number; z: number }, reach: number): T | null {
  let best: T | null = null,
    bestD = reach;
  for (const p of players) {
    const d = Math.hypot(p.x - at.x, p.z - at.z);
    if (d <= bestD) [best, bestD] = [p, d];
  }
  return best;
}
