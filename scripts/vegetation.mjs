// Trees and bushes from the LiDAR canopy: a grid of heights above the ground, in which each
// tree is a local top with a filled-in crown around it. Kinds come from shape and setting.

export const vegetationRules = {
  /** Canopy grid spacing, meters. */
  cell: 2,
  minTree: 3,
  /** Shorter trees are drawn as big shrubs. */
  smallTree: 4.5,
  minBush: 0.8,
  /** Share of the cells around a top that must be above half its height. */
  fill: 0.5,
  bushFill: 0.4,
  bushSpacing: 3,
  maxCrown: 10,
};

/** Light 3 × 3 smoothing ([1 2 1] each way). */
function smooth(chm, cols, rows) {
  const out = new Float32Array(chm.length);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      let sum = 0,
        weight = 0;
      for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++) {
          const rr = r + dr,
            cc = c + dc;
          if (rr < 0 || cc < 0 || rr >= rows || cc >= cols) continue;
          const w = (dr ? 1 : 2) * (dc ? 1 : 2);
          sum += chm[rr * cols + cc] * w;
          weight += w;
        }
      out[r * cols + c] = sum / weight;
    }
  return out;
}

/**
 * Tree tops and bushes in a canopy grid (heights above ground, `cell` meters apart). Positions
 * are meters from the grid's first cell; `crown` is the crown radius.
 */
export function findTrees(chm, cols, rows, cell = vegetationRules.cell) {
  const R = vegetationRules;
  const s = smooth(chm, cols, rows);
  const at = (x, z) => {
    // Bilinear in the smoothed grid, for marching out along the crown.
    const fc = x / cell,
      fr = z / cell;
    const c = Math.floor(fc),
      r = Math.floor(fr);
    if (c < 0 || r < 0 || c >= cols - 1 || r >= rows - 1) return -1;
    const u = fc - c,
      v = fr - r;
    const k = r * cols + c;
    return (s[k] * (1 - u) + s[k + 1] * u) * (1 - v) + (s[k + cols] * (1 - u) + s[k + cols + 1] * u) * v;
  };
  const trees = [],
    bushes = [];
  for (let r = 1; r < rows - 1; r++)
    for (let c = 1; c < cols - 1; c++) {
      const k = r * cols + c;
      const top = s[k];
      if (top < R.minBush * 0.8) continue;
      // The tallest raw point at the top.
      let h = 0;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) h = Math.max(h, chm[k + dr * cols + dc]);
      const bush = h < R.minTree;
      if (h < R.minBush) continue;
      const window = bush ? R.bushSpacing : Math.min(5, 1.5 + 0.08 * h);
      const reach = Math.ceil(window / cell);
      let highest = true,
        filled = 0,
        cells = 0;
      const fillRadius = Math.max(3, window);
      const fillReach = Math.ceil(fillRadius / cell);
      for (let dr = -Math.max(reach, fillReach); dr <= Math.max(reach, fillReach) && highest; dr++)
        for (let dc = -Math.max(reach, fillReach); dc <= Math.max(reach, fillReach); dc++) {
          const rr = r + dr,
            cc = c + dc;
          if (rr < 0 || cc < 0 || rr >= rows || cc >= cols) continue;
          const d = Math.hypot(dr, dc) * cell;
          const o = rr * cols + cc;
          if (d <= window && o !== k && (s[o] > top || (s[o] === top && o < k))) {
            highest = false;
            break;
          }
          if (d <= fillRadius) {
            cells++;
            if (chm[o] >= h / 2) filled++;
          }
        }
      if (!highest || filled < cells * (bush ? R.bushFill : R.fill)) continue;
      // Crown: out along 8 directions until the canopy drops below half or rises again.
      const x = c * cell,
        z = r * cell;
      let total = 0;
      for (let a = 0; a < 8; a++) {
        const dx = Math.cos((a * Math.PI) / 4),
          dz = Math.sin((a * Math.PI) / 4);
        let d = 0,
          last = top;
        for (let step = cell / 2; step <= R.maxCrown; step += cell / 4) {
          const v = at(x + dx * step, z + dz * step);
          if (v < 0 || v < top / 2 || v > last + 0.3) break;
          last = v;
          d = step;
        }
        total += d;
      }
      const crown = Math.max(bush ? 0.5 : 1, Math.min(R.maxCrown, total / 8));
      (bush ? bushes : trees).push({ x, z, h, crown });
    }
  return { trees, bushes };
}

/**
 * A tree's kind from its height `h`, crown radius, elevation `y`, how much its ground faces
 * north (−1…1), how steep it is (0…1), whether it stands in a canyon, and a 0–1 `roll`.
 */
export function treeKind({ h, crown, y, north, steep, canyon, roll }) {
  if (h < vegetationRules.smallTree) return 'bush';
  const ratio = crown / h;
  const shady = canyon || (north > 0.15 && steep > 0.08);
  if (y < 25 && h >= 16 && ratio < 0.3 && !canyon) return 'eucalyptus';
  if (h >= 22) return shady || ratio < 0.2 ? 'redwood' : 'eucalyptus';
  if (h >= 12) {
    if (ratio < 0.22 && (north > 0 || canyon)) return 'redwood';
    if (shady) return 'bay';
    return ratio > 0.35 || roll < 0.3 ? 'oak' : 'bay';
  }
  if (shady) return roll < 0.25 ? 'oak' : 'bay';
  return ratio >= 0.35 || roll < 0.6 ? 'oak' : 'bay';
}

/**
 * Keeps the taller of any two tops closer than max(`spacing`, a quarter of the taller one's
 * height), and caps each crown at 55% of the distance to its nearest kept neighbor.
 */
export function thinTrees(list, spacing = 3.5) {
  const G = 12;
  const grid = new Map();
  const key = (x, z) => Math.floor(x / G) * 100000 + Math.floor(z / G);
  const kept = [];
  const nearby = (x, z, r) => {
    const out = [];
    const reach = Math.ceil(r / G);
    for (let gx = -reach; gx <= reach; gx++)
      for (let gz = -reach; gz <= reach; gz++) for (const t of grid.get(key(x + gx * G, z + gz * G)) ?? []) out.push(t);
    return out;
  };
  for (const t of [...list].sort((a, b) => b.h - a.h)) {
    if (nearby(t.x, t.z, 12).some((o) => Math.hypot(o.x - t.x, o.z - t.z) < Math.max(spacing, o.h / 4))) continue;
    const copy = { ...t };
    kept.push(copy);
    const k = key(t.x, t.z);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(copy);
  }
  for (const t of kept) {
    let nearest = Infinity;
    for (const o of nearby(t.x, t.z, 24)) if (o !== t) nearest = Math.min(nearest, Math.hypot(o.x - t.x, o.z - t.z));
    t.crown = Math.max(1, Math.min(t.crown, nearest * 0.55));
  }
  return kept;
}
