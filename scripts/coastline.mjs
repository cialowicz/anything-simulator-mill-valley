// A made-up coast for the map's edges, where the real land would otherwise stop at a wall.
// The coastline runs a set distance in from each shaped edge, wandering in coves and points.
// Inland of it the ground may be no higher than a ramp up from the waterline: gentle behind a
// wide beach where the land near the coast is low, a cliff behind a strip of sand where it's
// high. Seaward, the floor shelves down to 25 m. An edge that is already open water (`rim`)
// gets no coast: its water only deepens toward the edge. See specs/03-mill-valley-map.md.

/** The map's own coast: in from the north and west, where the land carries on. */
export const mapEdges = {
  north: { inset: 900, wiggle: 500 },
  west: { inset: 700, wiggle: 350 },
  south: { rim: true },
  east: { rim: true },
};

// Layered noise: wavelengths (m) and their shares of the wiggle.
const octaves = [
  [6000, 0.4],
  [2500, 0.3],
  [900, 0.18],
  [300, 0.09],
  [100, 0.03],
];
const CORNER = 600; // rounding of the coast around a corner of the map, m
const REACH = 1500; // how far inland of the coastline the ramp can matter, m
const NEAR = 250; // the land where the coast runs is averaged along it over this, m
const RIM = 400; // the floor sinks toward the map's edge within this, m
const RIM_DEPTH = 12;
const FLOOR = 25;

function hash(i, j, seed) {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const fade = (t) => t * t * (3 - 2 * t);
/** Value noise in -1…1, smooth between integer lattice points. */
function noise(x, y, seed) {
  const i = Math.floor(x),
    j = Math.floor(y);
  const fx = fade(x - i),
    fy = fade(y - j);
  const a = hash(i, j, seed),
    b = hash(i + 1, j, seed),
    c = hash(i, j + 1, seed),
    d = hash(i + 1, j + 1, seed);
  return ((a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy) * 2 - 1;
}
/** Layered noise in -1…1. Summed layers cluster near 0, so the sum is spread back out. */
export function fbm(x, z, seed) {
  let sum = 0;
  octaves.forEach(([wavelength, share], k) => {
    sum += share * noise(x / wavelength + k * 17.3, z / wavelength - k * 9.1, seed * 16 + k);
  });
  return Math.tanh(2.5 * sum);
}
const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
/** Smooth minimum: like Math.min, rounded where a and b are within k of each other. */
function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - (h * h * k) / 4;
}

/** The mean of `values` within `radius` cells, as two passes of a running box sum. */
function boxMean(values, cols, rows, radius) {
  const across = new Float32Array(values.length),
    out = new Float32Array(values.length);
  for (let r = 0; r < rows; r++) {
    let sum = 0,
      n = 0;
    const row = r * cols;
    for (let c = 0; c < Math.min(radius, cols); c++, n++) sum += values[row + c];
    for (let c = 0; c < cols; c++) {
      if (c + radius < cols) (sum += values[row + c + radius]), n++;
      if (c - radius - 1 >= 0) (sum -= values[row + c - radius - 1]), n--;
      across[row + c] = sum / n;
    }
  }
  for (let c = 0; c < cols; c++) {
    let sum = 0,
      n = 0;
    for (let r = 0; r < Math.min(radius, rows); r++, n++) sum += across[r * cols + c];
    for (let r = 0; r < rows; r++) {
      if (r + radius < rows) (sum += across[(r + radius) * cols + c]), n++;
      if (r - radius - 1 >= 0) (sum -= across[(r - radius - 1) * cols + c]), n--;
      out[r * cols + c] = sum / n;
    }
  }
  return out;
}

/**
 * Shapes a made-up coast into `grid.heights` (in place) along the edges in `options.edges`,
 * each `{ inset, wiggle }` in meters. Returns, for every grid point, how far inland of the
 * coastline it is (`inland`, m, negative out to sea), whether the coast lowered it, and
 * whether it is on a cliff's rock face.
 */
export function shapeCoast(grid, { edges = mapEdges, seed = 1 } = {}) {
  const { heights, cols, rows, minX, minZ, cell } = grid;
  const maxX = minX + (cols - 1) * cell,
    maxZ = minZ + (rows - 1) * cell;
  const all = ['north', 'west', 'south', 'east'].map((name, i) => ({ name, i, ...edges[name] })).filter((e) => edges[e.name]);
  const shaped = all.filter((e) => e.inset !== undefined);
  const distance = (e, x, z) => (e.name === 'north' ? z - minZ : e.name === 'south' ? maxZ - z : e.name === 'west' ? x - minX : maxX - x);
  const band = Math.max(0, ...shaped.map((e) => e.inset + e.wiggle)) + REACH;
  const far = 1e4;

  // How far inland of the coastline, before it's scaled to meters.
  const raw = new Float32Array(cols * rows).fill(far);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const x = minX + c * cell,
        z = minZ + r * cell;
      let v = far;
      for (const e of shaped) {
        const d = distance(e, x, z);
        if (d > band) continue;
        // The wander depends only on where along the edge, so the field only ever grows
        // inland: no pockets of "coast" far up in the hills.
        const along = e.name === 'north' || e.name === 'south' ? fbm(x, 0, seed * 4 + e.i) : fbm(0, z, seed * 4 + e.i);
        v = smin(v, d - e.inset - e.wiggle * along, CORNER);
      }
      raw[r * cols + c] = v;
    }
  // The true distance to the coastline (where the field crosses 0), so the profile is the same
  // however the coast turns. Points beside the line get its exact distance from the field's
  // local slope; two raster passes spread it from there.
  const n = cols * rows;
  const dist = new Float32Array(n).fill(Infinity);
  const land = (k) => raw[k] > 0;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const k = r * cols + c;
      if (raw[k] >= far) continue;
      const beside = [c > 0 && k - 1, c < cols - 1 && k + 1, r > 0 && k - cols, r < rows - 1 && k + cols].filter(
        (o) => o !== false && raw[o] < far && land(o) !== land(k),
      );
      if (!beside.length) continue;
      let slope = 0;
      for (const o of beside) slope = Math.max(slope, Math.abs(raw[o] - raw[k]) / cell);
      dist[k] = Math.min(cell, Math.abs(raw[k]) / Math.max(slope, 1e-6));
    }
  const D = cell,
    D2 = cell * Math.SQRT2;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const k = r * cols + c;
      let d = dist[k];
      if (c > 0) d = Math.min(d, dist[k - 1] + D);
      if (r > 0) {
        d = Math.min(d, dist[k - cols] + D);
        if (c > 0) d = Math.min(d, dist[k - cols - 1] + D2);
        if (c < cols - 1) d = Math.min(d, dist[k - cols + 1] + D2);
      }
      dist[k] = d;
    }
  for (let r = rows - 1; r >= 0; r--)
    for (let c = cols - 1; c >= 0; c--) {
      const k = r * cols + c;
      let d = dist[k];
      if (c < cols - 1) d = Math.min(d, dist[k + 1] + D);
      if (r < rows - 1) {
        d = Math.min(d, dist[k + cols] + D);
        if (c < cols - 1) d = Math.min(d, dist[k + cols + 1] + D2);
        if (c > 0) d = Math.min(d, dist[k + cols - 1] + D2);
      }
      dist[k] = d;
    }
  const inland = new Float32Array(n).fill(far);
  for (let k = 0; k < n; k++) if (raw[k] < far) inland[k] = (land(k) ? 1 : -1) * Math.min(far, dist[k]);

  // Each stretch of coast has one profile, running straight inland: cliffs where the land
  // where the coast runs is high, beaches where it's low. Taking it from each point instead
  // would let it change far inland, where it would gouge pits out of the hills.
  for (const e of shaped) {
    const along = e.name === 'north' || e.name === 'south';
    const n = along ? cols : rows;
    const height = new Float32Array(n);
    // The land's mean height across the strip the coastline can wander over.
    const d0 = Math.max(0, e.inset - e.wiggle),
      d1 = e.inset + e.wiggle;
    for (let i = 0; i < n; i++) {
      let sum = 0,
        count = 0;
      for (let d = d0; d <= d1; d += cell) {
        const step = Math.round(d / cell);
        const c = along ? i : e.name === 'west' ? step : cols - 1 - step,
          r = along ? (e.name === 'north' ? step : rows - 1 - step) : i;
        if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
        sum += Math.max(0, heights[r * cols + c]);
        count++;
      }
      height[i] = count ? sum / count : 0;
    }
    const smooth = boxMean(height, n, 1, Math.round(NEAR / cell));
    e.cliff = new Float32Array(n);
    e.sand = new Float32Array(n);
    e.face = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      // Noise along the coast itself, at its nominal line.
      const x = along ? minX + i * cell : distanceToX(e),
        z = along ? distanceToZ(e) : minZ + i * cell;
      // Stretched four times, so the profile changes no faster than every 400 m or so.
      const [sx, sz] = along ? [x / 4, z] : [x, z / 4];
      e.cliff[i] = smoothstep(20, 90, smooth[i] + 25 * fbm(sx, sz, seed * 4 + 101));
      e.sand[i] = (fbm(sx, sz, seed * 4 + 202) + 1) / 2;
      e.face[i] = mix(30, 80, (fbm(sx, sz, seed * 4 + 303) + 1) / 2);
    }
  }
  function distanceToX(e) {
    return e.name === 'west' ? minX + e.inset : maxX - e.inset;
  }
  function distanceToZ(e) {
    return e.name === 'north' ? minZ + e.inset : maxZ - e.inset;
  }

  const lowered = new Uint8Array(cols * rows);
  const face = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const k = r * cols + c;
      const u = inland[k];
      const x = minX + c * cell,
        z = minZ + r * cell;
      let rim = far;
      for (const e of all) rim = Math.min(rim, distance(e, x, z));
      // The floor sinks toward the map's edge.
      const sink = rim < RIM ? -RIM_DEPTH * (1 - rim / RIM) ** 2 : 0;
      if (u > band) {
        // Off an edge with no coast, only water deepens, more so the deeper it already is.
        const h = heights[k];
        if (sink < h && h < 0) {
          heights[k] = h + (sink - h) * smoothstep(0, 1, -h);
          lowered[k] = 1;
        }
        continue;
      }
      // The profile of the nearest stretch of coast, blended between edges around a corner.
      let cliff = 0,
        sand = 0,
        rockHeight = 0,
        weights = 0,
        nearest = far;
      for (const e of shaped) nearest = Math.min(nearest, distance(e, x, z) - e.inset);
      for (const e of shaped) {
        const w = Math.exp(-(distance(e, x, z) - e.inset - nearest) / 300);
        const i = e.name === 'north' || e.name === 'south' ? c : r;
        cliff += w * e.cliff[i];
        sand += w * e.sand[i];
        rockHeight += w * e.face[i];
        weights += w;
      }
      (cliff /= weights), (sand /= weights), (rockHeight /= weights);
      let ceiling;
      if (u >= 0) {
        // A beach, then a rock face, then the land eases back up to its own height, keeping
        // its ridges and valleys.
        const beach = mix(20 + 30 * sand, 6 + 9 * sand, cliff);
        const height = cliff * rockHeight,
          steep = mix(0.1, 2.2, cliff),
          ease = mix(150, 700, cliff);
        const rise = u - beach,
          run = height / steep,
          top = 1.5 + height;
        ceiling =
          rise < 0 ? (1.5 * u) / beach : rise < run ? 1.5 + rise * steep : top + Math.max(0, heights[k] - top) * smoothstep(0, ease, rise - run);
        if (cliff > 0.3 && rise >= 0 && rise < run + cell && heights[k] > ceiling) face[k] = 1;
      } else ceiling = -Math.min(FLOOR, -u * mix(0.04, 0.25, cliff));
      if (rim < RIM) ceiling = Math.min(ceiling, sink);
      if (heights[k] > ceiling) {
        heights[k] = ceiling;
        lowered[k] = 1;
      }
    }
  return { inland, lowered, face };
}
