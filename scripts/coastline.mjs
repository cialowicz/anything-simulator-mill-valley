// A made-up coast for the map's edges, where the real land would otherwise stop at a wall.
// The coastline runs a set distance in from each shaped edge, wandering in coves and points.
// Inland of it the ground may be no higher than a ramp up from the waterline: gentle behind a
// wide beach where the land near the coast is low, a cliff behind a strip of sand where it's
// high. Seaward, the floor shelves down to 25 m. An edge that is already open water (`rim`)
// gets no coast: its water only deepens toward the edge. See specs/03-mill-valley-map.md.

/**
 * The map's own coast. The real land runs on past the north of the map, into Fairfax, San
 * Rafael and Richmond, so the map cuts it off along a made-up line (map meters, west to east,
 * the land on its south): out of the Pacific south-east of Palomarin, north of the head of
 * Bolinas Lagoon, over Bolinas Ridge, across Kent Lake, north of the Mt. Tamalpais watershed's
 * lakes, through Ross, north of Kentfield and Greenbrae, and out across the bay north of
 * Tiburon. The map's four edges are open water that only deepens.
 */
export const mapEdges = {
  north: { rim: true },
  west: { rim: true },
  south: { rim: true },
  east: { rim: true },
  cuts: [
    {
      wiggle: 150,
      line: [
        [-21500, -2400],
        [-16900, -2500],
        [-15300, -3300],
        [-14100, -3950],
        [-13000, -4700],
        [-12000, -5500],
        [-10600, -6500],
        [-9000, -7300],
        [-7000, -7600],
        [-5500, -7500],
        [-3600, -7000],
        [-2200, -6500],
        [-300, -5950],
        [1000, -5450],
        [2000, -5000],
        [2700, -4650],
        [3300, -4150],
        [4500, -3300],
        [6500, -2700],
        [9000, -2350],
        [16000, -2100],
      ],
    },
  ],
};

/**
 * The Mt. Tamalpais watershed's reservoirs, open to the sea now the land north of them is gone:
 * drowned into fjords (see `carveFjords`), joined in a chain down Lagunitas Creek to Kent Lake,
 * which the coast cuts across, and Phoenix Lake by a channel north past Ross.
 */
export const fjordLakes = {
  chain: ['Kent Lake', 'Alpine Lake', 'Bon Tempe Lake', 'Lake Lagunitas'],
  outlets: { 'Phoenix Lake': [[-2506, -5260], [-2300, -6100], [-2200, -6900]] },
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
 * each `{ inset, wiggle }` in meters, and along each of `options.edges.cuts`: `{ line, wiggle }`,
 * a polyline of [x, z] points with the land on its right as you walk along it (south of a line
 * running east). Everything on a cut's far side is sea, however far from the line. Returns, for
 * every grid point, how far inland of the coastline it is (`inland`, m, negative out to sea),
 * whether the coast lowered it, and whether it is on a cliff's rock face.
 */
export function shapeCoast(grid, { edges = mapEdges, seed = 1 } = {}) {
  const { heights, cols, rows, minX, minZ, cell } = grid;
  const maxX = minX + (cols - 1) * cell,
    maxZ = minZ + (rows - 1) * cell;
  const all = ['north', 'west', 'south', 'east'].map((name, i) => ({ name, i, ...edges[name] })).filter((e) => edges[e.name]);
  const distance = (e, x, z) => (e.name === 'north' ? z - minZ : e.name === 'south' ? maxZ - z : e.name === 'west' ? x - minX : maxX - x);
  // Every shaped coast, as a nominal line: `offset` is how far inland of it a point is (before
  // the wander), `stretch` which stretch of it is nearest (an index into its profile), `wander`
  // the noise that moves the coastline in and out there, and `band` how far inland it can matter.
  const coasts = [];
  for (const e of all.filter((e) => e.inset !== undefined)) {
    const along = e.name === 'north' || e.name === 'south';
    coasts.push({
      ...e,
      band: e.inset + e.wiggle + REACH,
      offset: (x, z) => distance(e, x, z) - e.inset,
      // The wander depends only on where along the edge, so the field only ever grows
      // inland: no pockets of "coast" far up in the hills.
      wander: (x, z) => (along ? fbm(x, 0, seed * 4 + e.i) : fbm(0, z, seed * 4 + e.i)),
      stretch: (c, r) => (along ? c : r),
      count: along ? cols : rows,
      /** The point `d` meters inland of stretch `i`'s nominal line. */
      across: (i, d) => {
        const at = e.inset + d;
        return along ? { x: minX + i * cell, z: e.name === 'north' ? minZ + at : maxZ - at } : { x: e.name === 'west' ? minX + at : maxX - at, z: minZ + i * cell };
      },
    });
  }
  (edges.cuts ?? []).forEach((cut, n) => coasts.push(cutCoast(cut, n)));
  const band = Math.max(0, ...coasts.map((e) => e.band));
  const far = 1e4;

  /** A coast cut along a polyline, the land on its right. */
  function cutCoast({ line, wiggle }, n) {
    const pts = line.map(([x, z]) => ({ x, z }));
    const at = [0];
    for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    const total = at[at.length - 1];
    // The sea side, as a polygon: the line, closed round behind it far beyond the map.
    const first = pts[0],
      last = pts[pts.length - 1];
    const away = (p, q) => {
      // Out to the left of the line's direction at an end, far off.
      const dx = q.x - p.x,
        dz = q.z - p.z,
        l = Math.hypot(dx, dz);
      return { x: p.x + (dz / l) * 1e6, z: p.z - (dx / l) * 1e6 };
    };
    const sea = [...pts, away(pts[pts.length - 2], last), away(first, pts[1])];
    const inSea = (x, z) => {
      let inside = false;
      for (let i = 0, j = sea.length - 1; i < sea.length; j = i++) {
        const a = sea[i],
          b = sea[j];
        if (a.z > z !== b.z > z && x < a.x + ((z - a.z) / (b.z - a.z)) * (b.x - a.x)) inside = !inside;
      }
      return inside;
    };
    /** Distance to the line, and how far along it the nearest point is. */
    const nearest = (x, z) => {
      let best = Infinity,
        s = 0;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1],
          b = pts[i];
        const dx = b.x - a.x,
          dz = b.z - a.z;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
        const d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
        if (d < best) (best = d), (s = at[i - 1] + (at[i] - at[i - 1]) * t);
      }
      return { d: best, s };
    };
    /** The point `s` along the line, and the unit normal toward the land. */
    const pointAt = (s) => {
      let i = 1;
      while (i < pts.length - 1 && at[i] < s) i++;
      const a = pts[i - 1],
        b = pts[i];
      const l = at[i] - at[i - 1];
      const t = Math.max(0, Math.min(1, (s - at[i - 1]) / l));
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, nx: -(b.z - a.z) / l, nz: (b.x - a.x) / l };
    };
    // One lookup per point, kept for both passes.
    let memoKey = NaN,
      memo = { d: 0, s: 0, sea: false };
    const look = (x, z) => {
      const key = x * 1e7 + z;
      if (key !== memoKey) {
        memoKey = key;
        memo = { ...nearest(x, z), sea: inSea(x, z) };
      }
      return memo;
    };
    return {
      name: `cut ${n}`,
      cut: true,
      wiggle,
      band: wiggle + REACH,
      offset: (x, z) => {
        const h = look(x, z);
        return h.sea ? -h.d : h.d;
      },
      wander: (x, z) => fbm(look(x, z).s, 0, seed * 4 + 10 + n),
      stretch: (c, r) => Math.min(Math.ceil(total / cell), Math.round(look(minX + c * cell, minZ + r * cell).s / cell)),
      count: Math.ceil(total / cell) + 1,
      across: (i, d) => {
        const p = pointAt(i * cell);
        return { x: p.x + p.nx * d, z: p.z + p.nz * d };
      },
    };
  }

  // How far inland of the coastline, before it's scaled to meters.
  const raw = new Float32Array(cols * rows).fill(far);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const x = minX + c * cell,
        z = minZ + r * cell;
      let v = far;
      for (const e of coasts) {
        const d = e.offset(x, z);
        // A cut's sea runs on however far it reaches; inland, only the band matters.
        if (d + (e.inset ?? 0) > band) continue;
        v = smin(v, d - e.wiggle * e.wander(x, z), CORNER);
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
  // Far out to sea beyond a cut, the coastline may be beyond the passes' reach: plain deep sea.
  for (let k = 0; k < n; k++) if (raw[k] < far) inland[k] = (land(k) ? 1 : -1) * Math.min(far, dist[k] === Infinity ? -raw[k] : dist[k]);

  // Each stretch of coast has one profile, running straight inland: cliffs where the land
  // where the coast runs is high, beaches where it's low. Taking it from each point instead
  // would let it change far inland, where it would gouge pits out of the hills.
  for (const e of coasts) {
    const count = e.count;
    const height = new Float32Array(count);
    // The land's mean height across the strip the coastline can wander over.
    const d0 = e.cut ? -e.wiggle : Math.max(0, e.inset - e.wiggle) - e.inset,
      d1 = e.wiggle;
    for (let i = 0; i < count; i++) {
      let sum = 0,
        num = 0;
      for (let d = d0; d <= d1; d += cell) {
        const p = e.across(i, d);
        const c = Math.round((p.x - minX) / cell),
          r = Math.round((p.z - minZ) / cell);
        if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
        sum += Math.max(0, heights[r * cols + c]);
        num++;
      }
      height[i] = num ? sum / num : 0;
    }
    const smooth = boxMean(height, count, 1, Math.round(NEAR / cell));
    e.cliff = new Float32Array(count);
    e.sand = new Float32Array(count);
    e.face = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      // Noise along the coast itself, at its nominal line.
      const p = e.across(i, 0);
      // Stretched four times along the coast, so the profile changes no faster than every 400 m or so.
      const along = e.cut || e.name === 'north' || e.name === 'south';
      const [sx, sz] = e.cut ? [(i * cell) / 4, 1e5 * (e.i ?? 0)] : along ? [p.x / 4, p.z] : [p.x, p.z / 4];
      e.cliff[i] = smoothstep(20, 90, smooth[i] + 25 * fbm(sx, sz, seed * 4 + 101));
      e.sand[i] = (fbm(sx, sz, seed * 4 + 202) + 1) / 2;
      e.face[i] = mix(30, 80, (fbm(sx, sz, seed * 4 + 303) + 1) / 2);
    }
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
      // The profile of the nearest stretch of coast, blended between coasts around a corner.
      let cliff = 0,
        sand = 0,
        rockHeight = 0,
        weights = 0,
        nearest = far;
      const offsets = coasts.map((e) => e.offset(x, z));
      for (const o of offsets) nearest = Math.min(nearest, o);
      coasts.forEach((e, j) => {
        const w = Math.exp(-(offsets[j] - nearest) / 300);
        if (!(w > 1e-6)) return;
        const i = e.stretch(c, r);
        cliff += w * e.cliff[i];
        sand += w * e.sand[i];
        rockHeight += w * e.face[i];
        weights += w;
      });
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

/** Fjords: how deep the drowned lakes and channels get, and how steeply their walls rise. */
export const fjordRules = {
  /** Channels between the lakes, and out to the sea: half their width, m. */
  halfWidth: 45,
  /** The water deepens by this much per meter from its edge, to at most `deepest`. */
  deepen: 0.25,
  shallow: 1.5,
  deepest: 30,
  /** The walls rise this steeply from just above the water until they meet the old ground. */
  wall: 1.4,
  lip: 0.8,
};

/**
 * Drowns lakes into fjords (in place): every point inside `lakes` (rings of {x, z}) or within
 * the half-width of a `channels` polyline becomes water below the sea, deeper toward the middle,
 * and the ground around it falls to the water in steep walls. Updates the coast's `inland`
 * (negative under the water), `lowered` and `face` (rock walls) to match.
 */
export function carveFjords(grid, coast, { lakes = [], channels = [] }) {
  const { heights, cols, rows, minX, minZ, cell } = grid;
  const r = fjordRules;
  const reach = 400;
  const points = [...lakes.flat(), ...channels.flat()];
  if (!points.length) return 0;
  const c0 = Math.max(0, Math.floor((Math.min(...points.map((p) => p.x)) - reach - minX) / cell)),
    c1 = Math.min(cols - 1, Math.ceil((Math.max(...points.map((p) => p.x)) + reach - minX) / cell));
  const r0 = Math.max(0, Math.floor((Math.min(...points.map((p) => p.z)) - reach - minZ) / cell)),
    r1 = Math.min(rows - 1, Math.ceil((Math.max(...points.map((p) => p.z)) + reach - minZ) / cell));
  const w = c1 - c0 + 1,
    h = r1 - r0 + 1;
  const water = new Uint8Array(w * h);
  const inRing = (ring, x, z) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i],
        b = ring[j];
      if (a.z > z !== b.z > z && x < a.x + ((z - a.z) / (b.z - a.z)) * (b.x - a.x)) inside = !inside;
    }
    return inside;
  };
  for (const ring of lakes) {
    const xs = ring.map((p) => p.x),
      zs = ring.map((p) => p.z);
    for (let rr = Math.floor((Math.min(...zs) - minZ) / cell); rr <= Math.ceil((Math.max(...zs) - minZ) / cell); rr++)
      for (let cc = Math.floor((Math.min(...xs) - minX) / cell); cc <= Math.ceil((Math.max(...xs) - minX) / cell); cc++) {
        if (rr < r0 || rr > r1 || cc < c0 || cc > c1) continue;
        if (inRing(ring, minX + cc * cell, minZ + rr * cell)) water[(rr - r0) * w + (cc - c0)] = 1;
      }
  }
  for (const line of channels)
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1],
        b = line[i];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      for (let s = 0; s <= len; s += cell / 2) {
        const x = a.x + ((b.x - a.x) * s) / len,
          z = a.z + ((b.z - a.z) * s) / len;
        const span = Math.ceil(r.halfWidth / cell);
        const cc = Math.round((x - minX) / cell),
          rr = Math.round((z - minZ) / cell);
        for (let dr = -span; dr <= span; dr++)
          for (let dc = -span; dc <= span; dc++) {
            const C = cc + dc,
              R = rr + dr;
            if (R < r0 || R > r1 || C < c0 || C > c1) continue;
            if (Math.hypot(minX + C * cell - x, minZ + R * cell - z) <= r.halfWidth) water[(R - r0) * w + (C - c0)] = 1;
          }
      }
    }
  // Distance from each point to the other side of the water's edge: two chamfer passes.
  const toEdge = (inside) => {
    const d = new Float32Array(w * h).fill(Infinity);
    for (let k = 0; k < w * h; k++) if (Boolean(water[k]) !== inside) d[k] = 0;
    const D = cell,
      D2 = cell * Math.SQRT2;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const k = y * w + x;
        let v = d[k];
        if (x > 0) v = Math.min(v, d[k - 1] + D);
        if (y > 0) {
          v = Math.min(v, d[k - w] + D);
          if (x > 0) v = Math.min(v, d[k - w - 1] + D2);
          if (x < w - 1) v = Math.min(v, d[k - w + 1] + D2);
        }
        d[k] = v;
      }
    for (let y = h - 1; y >= 0; y--)
      for (let x = w - 1; x >= 0; x--) {
        const k = y * w + x;
        let v = d[k];
        if (x < w - 1) v = Math.min(v, d[k + 1] + D);
        if (y < h - 1) {
          v = Math.min(v, d[k + w] + D);
          if (x < w - 1) v = Math.min(v, d[k + w + 1] + D2);
          if (x > 0) v = Math.min(v, d[k + w - 1] + D2);
        }
        d[k] = v;
      }
    return d;
  };
  const deep = toEdge(true),
    out = toEdge(false);
  let carved = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = (r0 + y) * cols + (c0 + x),
        j = y * w + x;
      const old = heights[k];
      if (water[j]) {
        const floor = -Math.min(r.deepest, r.shallow + deep[j] * r.deepen);
        if (old > floor) (heights[k] = floor), carved++;
        coast.inland[k] = -deep[j] - cell / 2;
        coast.lowered[k] = 1;
        continue;
      }
      const top = r.lip + out[j] * r.wall;
      if (old <= top) continue;
      heights[k] = top;
      coast.lowered[k] = 1;
      coast.inland[k] = Math.min(coast.inland[k], out[j] + cell / 2);
      if (old - top > 2) coast.face[k] = 1;
    }
  return carved;
}
