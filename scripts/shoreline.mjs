// The shore as the map shows it. The elevation data puts Richardson Bay's mud flats and
// Bolinas Lagoon a little above the sea, so they'd be dry land in the game; OpenStreetMap's
// coastline is the high-water line, and the bay reaches it. This floods the low ground on the
// water side of the coastline, levels salt marsh just above the water, and cuts the marsh's
// tidal channels and the tidal flats to water. See specs/03-mill-valley-map.md.

export const shoreRules = {
  /** How far either side of the coastline it decides which side a point is on, m. */
  band: 150,
  /** Ground lower than this on the water side is flooded, m above the sea. */
  flats: 0.8,
  /** Where flooded ground ends up (the bay floor is deepened from there later), m. */
  flooded: -0.3,
  /** Salt marsh: level just above the water, with a little unevenness, m. */
  marsh: 0.35,
  marshVariation: 0.06,
  /** Marsh mapped on ground higher than this is left alone, m. */
  marshTop: 2.5,
  /** Tidal channels, pools and flats, m. */
  channel: -0.6,
};

/** Calls `visit(k)` for every grid point inside the polygon `ring`. */
function fill(grid, ring, visit) {
  const { cols, rows, minX, minZ, cell } = grid;
  let z0 = Infinity,
    z1 = -Infinity;
  for (const p of ring) (z0 = Math.min(z0, p.z)), (z1 = Math.max(z1, p.z));
  const r0 = Math.max(0, Math.ceil((z0 - minZ) / cell)),
    r1 = Math.min(rows - 1, Math.floor((z1 - minZ) / cell));
  for (let r = r0; r <= r1; r++) {
    const z = minZ + r * cell;
    const xs = [];
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i],
        b = ring[j];
      if (a.z > z !== b.z > z) xs.push(a.x + ((z - a.z) / (b.z - a.z)) * (b.x - a.x));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const c0 = Math.max(0, Math.ceil((xs[k] - minX) / cell)),
        c1 = Math.min(cols - 1, Math.floor((xs[k + 1] - minX) / cell));
      for (let c = c0; c <= c1; c++) visit(r * cols + c);
    }
  }
}

/**
 * Which side of the coastline each point within `band` of it is on: 1 land, -1 water, 0 too
 * far to say. OpenStreetMap draws the coastline with the land on its left. Near a corner the
 * nearest point is a vertex, and the side comes from both segments' normals together.
 */
function sides(grid, coastlines, band) {
  const { cols, rows, minX, minZ, cell } = grid;
  const side = new Int8Array(cols * rows);
  const best = new Float32Array(cols * rows).fill(Infinity);
  for (const line of coastlines) {
    const n = line.length;
    // Left-hand normals: walking east, the land is north (−z).
    const normals = [];
    for (let i = 0; i + 1 < n; i++) {
      const dx = line[i + 1].x - line[i].x,
        dz = line[i + 1].z - line[i].z;
      const L = Math.hypot(dx, dz) || 1;
      normals.push({ x: dz / L, z: -dx / L });
    }
    const vertexNormal = (i) => {
      const a = normals[i - 1],
        b = normals[i];
      if (!a) return b;
      if (!b) return a;
      return { x: a.x + b.x, z: a.z + b.z };
    };
    for (let i = 0; i + 1 < n; i++) {
      const a = line[i],
        b = line[i + 1];
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const L2 = dx * dx + dz * dz || 1;
      const c0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - band - minX) / cell)),
        c1 = Math.min(cols - 1, Math.ceil((Math.max(a.x, b.x) + band - minX) / cell));
      const r0 = Math.max(0, Math.floor((Math.min(a.z, b.z) - band - minZ) / cell)),
        r1 = Math.min(rows - 1, Math.ceil((Math.max(a.z, b.z) + band - minZ) / cell));
      for (let r = r0; r <= r1; r++)
        for (let c = c0; c <= c1; c++) {
          const x = minX + c * cell,
            z = minZ + r * cell;
          const t = ((x - a.x) * dx + (z - a.z) * dz) / L2;
          const tc = Math.max(0, Math.min(1, t));
          const px = a.x + dx * tc,
            pz = a.z + dz * tc;
          const d = Math.hypot(x - px, z - pz);
          const k = r * cols + c;
          if (d > band || d >= best[k]) continue;
          best[k] = d;
          const normal = t <= 0 ? vertexNormal(i) : t >= 1 ? vertexNormal(i + 1) : normals[i];
          const s = normal.x * (x - px) + normal.z * (z - pz);
          side[k] = s > 0 ? 1 : s < 0 ? -1 : side[k];
        }
    }
  }
  return side;
}

/**
 * Shapes the shore into `grid.heights`, in place. `coastlines` are polylines with the land on
 * their left; `beaches`, `marshes` and `tidalWater` are polygons; `dry(x, z)` says where ground
 * by a road or building must stay above water. Returns which points it flooded and which are
 * salt marsh.
 */
export function shapeShore(grid, { coastlines, beaches = [], marshes = [], tidalWater = [], dry = () => false }, rules = shoreRules) {
  const { heights, cols, rows, minX, minZ, cell } = grid;
  const n = cols * rows;
  const side = sides(grid, coastlines, rules.band);
  const beach = new Uint8Array(n),
    marsh = new Uint8Array(n),
    tidal = new Uint8Array(n);
  for (const ring of beaches) fill(grid, ring, (k) => (beach[k] = 1));
  for (const ring of marshes) fill(grid, ring, (k) => (marsh[k] = 1));
  for (const ring of tidalWater) fill(grid, ring, (k) => (tidal[k] = 1));
  const isDry = (k) => dry(minX + (k % cols) * cell, minZ + Math.floor(k / cols) * cell);

  // Out from the open water (below the sea, and not behind a coastline), across low ground
  // that isn't on the land side of a coastline, a beach or marsh.
  const flooded = new Uint8Array(n);
  const seen = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0,
    tail = 0;
  for (let k = 0; k < n; k++) {
    const c = k % cols,
      r = Math.floor(k / cols);
    const rim = c === 0 || r === 0 || c === cols - 1 || r === rows - 1;
    if (heights[k] < 0 && side[k] !== 1 && (side[k] === -1 || rim)) (seen[k] = 1), (queue[tail++] = k);
  }
  while (head < tail) {
    const k = queue[head++];
    const c = k % cols,
      r = Math.floor(k / cols);
    for (const o of [c > 0 ? k - 1 : -1, c < cols - 1 ? k + 1 : -1, r > 0 ? k - cols : -1, r < rows - 1 ? k + cols : -1]) {
      if (o < 0 || seen[o]) continue;
      seen[o] = 1;
      const h = heights[o];
      if (side[o] === 1 || beach[o] || marsh[o] || h >= rules.flats) continue;
      if (h >= 0) {
        if (isDry(o)) continue;
        flooded[o] = 1;
      }
      queue[tail++] = o;
    }
  }
  for (let k = 0; k < n; k++) if (flooded[k]) heights[k] = rules.flooded;

  // Salt marsh, level just above the water; its channels and pools, and tidal flats, below it.
  for (let k = 0; k < n; k++) {
    if (marsh[k] && !tidal[k] && heights[k] < rules.marshTop && !isDry(k)) {
      const x = minX + (k % cols) * cell,
        z = minZ + Math.floor(k / cols) * cell;
      const wobble = Math.sin(x * 0.031 + z * 0.017) * Math.cos(x * 0.013 - z * 0.029);
      heights[k] = rules.marsh + rules.marshVariation * wobble;
    } else marsh[k] = 0;
    if (tidal[k] && !isDry(k)) heights[k] = Math.min(heights[k], rules.channel);
  }
  return { flooded, marsh };
}
