// Ponds, canals and pools: where their water stands, the creeks mapped down their middles, and
// bridge decks over them. See specs/03-mill-valley-map.md ("Water" and "Bridges").

/** Even-odd test: is (x, z) inside `ring`? */
export function insideRing(ring, x, z) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i],
      b = ring[j];
    if (a.z > z !== b.z > z && x < a.x + ((z - a.z) / (b.z - a.z)) * (b.x - a.x)) hit = !hit;
  }
  return hit;
}

const boxOf = (ring) => {
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  for (const p of ring) (minX = Math.min(minX, p.x)), (maxX = Math.max(maxX, p.x)), (minZ = Math.min(minZ, p.z)), (maxZ = Math.max(maxZ, p.z));
  return { minX, maxX, minZ, maxZ };
};

/**
 * The height of a pond's water surface, or null when the sea already covers it. The ground
 * the terrain grid shows inside a pond is mostly its water surface, but a narrow canal's
 * outline also takes in the slopes of its banks, so the water stands 15 cm over the lowest
 * quarter of the grid points inside it rather than at the top of its rim (where it would float
 * over the bed and any road crossing it). A pool with fewer than 8 grid points inside, too small
 * to sample, stands 14 cm over the highest point of its rim. A pond whose ground is a quarter or
 * more under the sea, or whose water would be within 5 cm of it, is the sea's.
 */
export function pondLevel(ring, heightAt, cell) {
  const { minX, maxX, minZ, maxZ } = boxOf(ring);
  const inside = [];
  for (let x = Math.ceil(minX / cell) * cell; x <= maxX; x += cell)
    for (let z = Math.ceil(minZ / cell) * cell; z <= maxZ; z += cell) if (insideRing(ring, x, z)) inside.push(heightAt(x, z));
  if (inside.length < 8) return Math.max(...ring.map((p) => heightAt(p.x, p.z))) + 0.14;
  inside.sort((a, b) => a - b);
  if (inside.filter((h) => h < 0).length >= inside.length / 4) return null;
  const level = inside[Math.floor((inside.length - 1) / 4)] + 0.15;
  return level > 0.05 ? level : null;
}

/**
 * Cuts out the stretches of a creek (`points`) that run inside any of `ponds` (rings), whose
 * water is drawn already. Returns the pieces left, sampled every `step` meters where the creek
 * was cut (or the creek as it was, when it misses every pond).
 */
export function cutOutPonds(points, ponds, step = 2) {
  const boxes = ponds.map((ring) => ({ ring, ...boxOf(ring) }));
  const wet = (x, z) => boxes.some((b) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && insideRing(b.ring, x, z));
  const dense = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / step));
    for (let k = 1; k <= n; k++) dense.push(k === n ? b : { x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
  }
  const dry = dense.map((p) => !wet(p.x, p.z));
  if (dry.every(Boolean)) return [points];
  const runs = [];
  let run = [];
  dense.forEach((p, i) => {
    if (dry[i]) run.push(p);
    else {
      if (run.length > 1) runs.push(run);
      run = [];
    }
  });
  if (run.length > 1) runs.push(run);
  return runs;
}

/**
 * Deck heights along a bridge that clear the water under it. `samples` run along the bridge
 * from end to end, each with its distance `s` along it, the deck height `base` it would have
 * otherwise (the blend between its ends) and the `water` surface under it (-Infinity over dry
 * ground). Over water the deck stands `full` meters above the surface, which is an exception
 * to the smooth-roads rule: from each end the deck climbs to that height as steeply as `grade`,
 * and where even that can't reach it (too near an end) it gets as high as the grade allows.
 * Both ends stay where they were, on the roads they join. A bridge with an end at or under the
 * water it crosses (a walkway already sunk in the bay) is left alone: humps couldn't lift it out.
 */
export function liftOverWater(samples, { full, grade }) {
  const first = samples[0],
    last = samples[samples.length - 1];
  const highest = Math.max(...samples.map((p) => p.water));
  if (Math.min(first.base, last.base) <= highest) return samples.map((p) => p.base);
  const need = samples.map((p) =>
    p.water === -Infinity ? -Infinity : Math.min(p.water + full, first.base + grade * (p.s - first.s), last.base + grade * (last.s - p.s)),
  );
  return samples.map((p) => {
    let y = p.base;
    need.forEach((h, j) => {
      if (h > -Infinity) y = Math.max(y, h - grade * Math.abs(p.s - samples[j].s));
    });
    return y;
  });
}
