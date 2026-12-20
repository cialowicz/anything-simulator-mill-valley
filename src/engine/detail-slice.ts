/** Finish a chunk during loading. In play, stop between batches after
 * 3 ms or eight batches, even when the browser clock stands still. */
export function runDetailSlice(steps: Generator<void>, whole: boolean, now = () => performance.now()) {
  const until = now() + 3;
  for (let batches = 1; ; batches++) {
    if (steps.next().done) return true;
    if (!whole && (batches >= 8 || now() >= until)) return false;
  }
}
