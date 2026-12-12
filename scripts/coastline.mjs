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
        // Well north of the Meadow Club, about 800 m beyond Bolinas–Fairfax Road, so the land
        // falls to the sea on its own slopes, down into Cascade Canyon and San Anselmo Creek's
        // valley, not cut away under the road (see `northOfTheClub`).
        [-7800, -7900],
        [-6800, -8250],
        [-5600, -8400],
        [-4500, -8300],
        [-3900, -7800],
        [-3600, -7000],
        [-2200, -6500],
        // Kentfield's shore bends gently out and back, not in a ruler line: the first, third and
        // fifth of these stand about 110 m out from the straight line, none in from it, so no
        // house or street drowns.
        [-1700, -6470],
        [-1150, -6200],
        [-650, -6150],
        [-300, -5950],
        [250, -5850],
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
 * Dead-end streets the made-up coast left too steep to drive: the ground under them graded no
 * steeper than `grade` from where they leave `from` (see `deadEndProfiles` in road-grading.mjs)
 * before the roads are graded over it. On Greenbrae's hilltop the coast's slope cut the hill away
 * below Corte Elena's loop, leaving it 73% down to Corte Balboa on ground that was 18%. (Corte
 * Balboa itself, about 35% up from Vista Grande, is as steep as the real street: grading it too
 * would cut 7–10 m in under both loops' houses.)
 */
export const coastStreets = [{ streets: ['Corte Elena'], from: 'Corte Balboa', grade: 0.25 }];

/**
 * The Mt. Tamalpais watershed's reservoirs, open to the sea now the land north of them is gone:
 * drowned into fjords (see `carveFjords`), joined in a chain down Lagunitas Creek to Kent Lake,
 * which lies in Kent Sound, and Phoenix Lake at the head of Phoenix Inlet (see `watershedRia`).
 * Each lake joins the next down its creek's valley (see `valleyChannel`). `outlets` are channels
 * of their own, [x, z] polylines, for lakes the sea doesn't reach.
 */
export const fjordLakes = {
  chain: ['Kent Lake', 'Alpine Lake', 'Bon Tempe Lake', 'Lake Lagunitas'],
  open: ['Phoenix Lake'],
  outlets: {},
  /**
   * Rules of their own (`valleyRules`) for the channel into a lake of the chain. Bon Tempe and
   * Lake Lagunitas sit on one plateau with Alpine Lake's head, 220–240 m up, where the ground
   * between is all within the rise of the channels' beds: spread to the rise, their water would
   * drown the plateau, Sky Oaks Road's shelf with it. They keep narrow instead.
   */
  links: { 'Bon Tempe Lake': { maxHalf: 45 }, 'Lake Lagunitas': { maxHalf: 45 } },
  /** Parts of a lake left dry, as [x, z] rings: Lake Lagunitas's long south arm. */
  dry: {
    'Lake Lagunitas': [
      [-4340, -4400],
      [-4140, -4400],
      [-4140, -4140],
      [-4340, -4140],
    ],
  },
};

/**
 * The drowned valleys between Bolinas Ridge and Ross (see `riaWater`): the guide, [x, z,
 * strength], west to east with the land on its south, both ends out in the made-up coast's sea.
 * Kent Lake, Pine Mountain and Carson Creek's country go under in the west (Kent Sound), Deer
 * Park and the hills between Fairfax and Ross in the east (Phoenix Inlet), leaving the Meadow
 * Club on a peninsula between them. Bald Hill stays, an island.
 */
export const watershedRia = {
  guide: [
    [-13300, -5300, 0],
    [-12500, -5110, 0.6],
    [-11630, -5310, 1],
    [-10750, -5020, 1],
    [-10170, -4880, 1],
    [-9430, -4580, 1],
    [-8700, -4440, 1],
    [-8260, -4730, 1],
    [-8410, -5460, 1],
    [-8120, -6340, 1],
    [-7830, -6630, 1],
    [-7390, -6780, 1],
    [-7240, -7070, 0.7],
    [-7000, -8150, 0.3],
    [-5600, -8350, 0.3],
    [-4500, -8250, 0.3],
    [-4300, -7700, 0.5],
    [-4460, -7220, 1],
    [-4320, -6780, 1],
    [-4170, -6340, 1],
    [-3730, -5900, 1],
    [-3290, -5750, 1],
    [-2860, -5810, 0.8],
    [-2560, -5750, 0.4],
    [-2270, -6050, 0.2],
    [-2200, -6500, 0],
    [-2150, -6950, 0],
  ],
  /** Kept dry: no water within `riaRules.keepClear` of these roads, nor on the golf course. */
  keepRoads: ['Fairfax-Bolinas Road', 'Sky Oaks Road'],
  /** Roads the shores mustn't cut into: they hold their height, on cliff tops where the water is near. */
  holdRoads: ['Fairfax-Bolinas Road', 'Sky Oaks Road', 'Ridgecrest Boulevard'],
  /**
   * Stretches of a held road that cross on a bridge whatever the ground under them: Bolinas–
   * Fairfax Road over the gorge where Alpine Dam stood. Its mapped line runs down off the dam's
   * crest to the gorge's foot and climbs back out, ground the fjord and its shores now take, so
   * the line between `from` and `to` (points of the road) goes, and the bridge sweeps across
   * instead, about 690 m: given a `bend`, on a curve that leaves and meets the road the way it
   * runs at each end, its pull at each end that share of the distance between them; straight
   * without one.
   */
  holdSpans: [{ road: 'Fairfax-Bolinas Road', from: [-7539.7, -3942.4], to: [-8148.2, -3634.6], bend: 0.4 }],
  keepLeisure: ['golf_course'],
  /**
   * North of the Meadow Club, between Bolinas–Fairfax Road and the coast: wooded hills falling
   * to the sea. The made-up coast doesn't cut them away under the two roads there (`hold`), and
   * the edge of Fairfax that stood on them (Cascade Drive, Pine Drive, Toyon Drive, Bolinas Road
   * on from Sky Oaks Road and the streets east to Wood Lane) is cleared (`clear`, a ring, held
   * roads excepted): it would be a piece of a town with nothing to reach it.
   */
  northOfTheClub: {
    hold: { roads: ['Fairfax-Bolinas Road', 'Sky Oaks Road'], box: { x0: -7600, x1: -3500, z0: -9500, z1: -6800 }, shoulder: 8, drop: 0.4, feather: 150 },
    clear: [
      [-7600, -9500],
      [-7600, -7650],
      [-6600, -7650],
      [-6600, -7720],
      [-6250, -7700],
      [-6000, -7660],
      [-5700, -7620],
      [-5400, -7570],
      [-5050, -7520],
      [-4985, -7420],
      [-4800, -7300],
      [-4600, -7250],
      [-3600, -6990],
      [-3400, -6990],
      [-3400, -9500],
    ],
  },
  /** Its outer `rim` m eases down to just above the water (see `shoreIsland`). */
  island: { name: 'Bald Hill', x: -2840, z: -6780, above: 170, sink: 165, reach: 2500, rim: 35 },
};

/** How the sea comes into the valleys (see `riaWater`), in meters. */
export const riaRules = {
  /** The ground is smoothed over this half-width before it's judged. */
  smooth: 30,
  /** A point's height is judged against the mean around it, out to this half-width (twice over). */
  scale: 300,
  /** At the guide, ground up to this far below the mean around it floods (times the strength). */
  atGuide: 8,
  /** Inland of the guide, that falls by this per meter (divided by the strength). */
  inland: 0.035,
  /** Seaward of the guide, it rises by this per meter. */
  seaward: 0.2,
  /** The water's edge is smoothed over this half-width. */
  edge: 20,
  /** Smaller islands drown, m². */
  minIsland: 40000,
  /** No water within this of a kept road. */
  keepClear: 200,
  /** How far round the guide the ground can change. */
  margin: 2500,
  /**
   * The shore: a rock cliff `cliff.at` high, plus `cliff.perRelief` for each meter the ground
   * stands above the mean around it (so taller on headlands, low at the heads of coves), within
   * `cliff.low`…`cliff.high`; then the ground rises at `slope` to meet the old ground.
   */
  cliff: { at: 12, perRelief: 0.6, low: 3, high: 45 },
  slope: 1,
  /** Where the cliff is under `below` m, a beach comes first, `perMeter` m wide for each meter lower. */
  beach: { below: 10, perMeter: 4 },
  /** A held road's wall over the water spreads over the water's first this many meters (see `carveFjords`). */
  band: 25,
  /** Pockets of new water under this many grid points that the sea never reaches are dry ground. */
  pocket: 100,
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
 * Drowns lakes into fjords (in place): every point inside `lakes` (rings of {x, z}), within the
 * half-width of a `channels` polyline, or set in `water` (a mask over the whole grid) becomes
 * water below the sea, deeper toward the middle, and the ground around it falls to the water in
 * steep walls. Points set in `sea` (a mask over the whole grid) are water already: they count as
 * water for how deep the new water gets beside them, but they and their own shores are left as
 * they are. Given a `cliff` height (meters, or one per grid point), the shore of the water in
 * `water` is a sea coast instead: a rock cliff that high rising like the fjords' walls, then the
 * ground rising at `slope` until it meets the old ground, however far away; the lakes and
 * channels get that shore too. Each point of the shore takes its cliff from the nearest water,
 * the cliffs smoothed over `cliffSpread` m, so a stretch of coast has one, never jumping from
 * point to point. Points set in `keep` (a mask over the grid: kept roads) hold their height,
 * with `shoulder` m either side, and the ground falls away from them at `slope` (under the
 * higher where two are near), so a road above the water runs along a hillside instead of being
 * cut away. Below `beach.below` m of cliff, a beach comes
 * first, `beach.perMeter` m wide for each meter lower, rising 1 in 20. The slope keeps its cover
 * and trees, so it isn't marked lowered. Given a `band` (m), where a kept road's slope stands
 * over the water as a wall (the ground at the water's edge higher than a cliff's first step),
 * the water's first `band` m falls from the wall's top evenly to the water's floor `band` + one
 * grid step out, bare rock, so the wall drops a step every grid point rather than all at once.
 * Given a `pocket` (grid points), a pocket of the new water smaller than that, joined to no
 * old sea, is dry ground; and a dry point (not a kept road's) with the new water on three or
 * four sides goes under, so no lone point stands up out of it. Updates the coast's `inland`
 * (negative under the water), `lowered` and `face` (rock walls) to match.
 */
export function carveFjords(grid, coast, { lakes = [], channels = [], water: mask = null, sea = null, cliff = null, slope = 1, beach = null, keep = null, shoulder = 8, cliffSpread = 60, band = 0, pocket = 0 }) {
  const { heights, cols, rows, minX, minZ, cell } = grid;
  const r = fjordRules;
  // Walls meet the old ground within 400 m. A sea coast's slope may run much further: as far as
  // it takes to climb to the highest ground there is.
  let reach = 400;
  if (cliff !== null) {
    let top = 0;
    for (let k = 0; k < heights.length; k++) if (heights[k] > top) top = heights[k];
    reach = Math.max(reach, Math.ceil(top / slope) + 100);
  }
  const points = [...lakes.flat(), ...channels.flat()];
  // Where the new water in the mask is.
  let mx0 = Infinity,
    mx1 = -Infinity,
    mz0 = Infinity,
    mz1 = -Infinity;
  if (mask)
    for (let k = 0; k < cols * rows; k++)
      if (mask[k] && !sea?.[k]) {
        const x = minX + (k % cols) * cell,
          z = minZ + Math.floor(k / cols) * cell;
        (mx0 = Math.min(mx0, x)), (mx1 = Math.max(mx1, x)), (mz0 = Math.min(mz0, z)), (mz1 = Math.max(mz1, z));
      }
  if (!points.length && mx0 === Infinity) return 0;
  const xs = [...points.map((p) => p.x), ...(mx0 < Infinity ? [mx0, mx1] : [])],
    zs = [...points.map((p) => p.z), ...(mx0 < Infinity ? [mz0, mz1] : [])];
  const c0 = Math.max(0, Math.floor((Math.min(...xs) - reach - minX) / cell)),
    c1 = Math.min(cols - 1, Math.ceil((Math.max(...xs) + reach - minX) / cell));
  const r0 = Math.max(0, Math.floor((Math.min(...zs) - reach - minZ) / cell)),
    r1 = Math.min(rows - 1, Math.ceil((Math.max(...zs) + reach - minZ) / cell));
  const w = c1 - c0 + 1,
    h = r1 - r0 + 1;
  const K = (j) => (r0 + Math.floor(j / w)) * cols + c0 + (j % w);
  const water = new Uint8Array(w * h);
  // 2 where the sea already was.
  if (mask)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const k = (r0 + y) * cols + (c0 + x);
        if (mask[k]) water[y * w + x] = sea?.[k] ? 2 : cliff === null ? 1 : 3;
      }
  // 1: water with walls; 3: water with a sea coast.
  const lakeWater = cliff === null ? 1 : 3;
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
        if (inRing(ring, minX + cc * cell, minZ + rr * cell) && water[(rr - r0) * w + (cc - c0)] !== 2) water[(rr - r0) * w + (cc - c0)] = lakeWater;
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
            if (Math.hypot(minX + C * cell - x, minZ + R * cell - z) <= r.halfWidth && water[(R - r0) * w + (C - c0)] !== 2) water[(R - r0) * w + (C - c0)] = lakeWater;
          }
      }
    }
  if (pocket > 0) {
    // Pockets of new water the old sea never reaches, under `pocket` points, are dry again. Water
    // already there (a fjord carved before, a pond) or the edge of the reach counts as the sea:
    // a short channel joining this water to that is no pocket.
    const seen = new Uint8Array(w * h),
      stack = new Int32Array(w * h),
      cells = [];
    for (let j0 = 0; j0 < w * h; j0++) {
      if (!water[j0] || seen[j0]) continue;
      let top = 0,
        joined = false;
      cells.length = 0;
      stack[top++] = j0;
      seen[j0] = 1;
      while (top) {
        const j = stack[--top];
        if (cells.length < pocket) cells.push(j);
        if (water[j] === 2) joined = true;
        const x = j % w;
        if (x === 0 || x === w - 1 || j < w || j >= w * (h - 1)) joined = true;
        for (const o of [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, j - w, j + w]) {
          if (o < 0 || o >= w * h) continue;
          if (!water[o] && heights[K(o)] < 0) joined = true;
          if (water[o] && !seen[o]) (seen[o] = 1), (stack[top++] = o);
        }
      }
      if (!joined && cells.length < pocket) for (const j of cells) water[j] = 0;
    }
    // A dry point with new water on three or four sides goes under, until none is left.
    for (let pass = 0, changed = true; changed && pass < 8; pass++) {
      changed = false;
      for (let y = 1; y < h - 1; y++)
        for (let x = 1; x < w - 1; x++) {
          const j = y * w + x;
          if (water[j] || keep?.[K(j)]) continue;
          let n = 0;
          for (const o of [j - 1, j + 1, j - w, j + w]) if (water[o] === 1 || water[o] === 3) n++;
          if (n >= 3) (water[j] = lakeWater), (changed = true);
        }
    }
  }
  // Distance from each point to the nearest `from` point: two chamfer passes.
  const toEdge = (from) => {
    const d = new Float32Array(w * h).fill(Infinity);
    for (let k = 0; k < w * h; k++) if (from(water[k])) d[k] = 0;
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
  // How far into the water from dry ground (the old sea counts as water), and how far out of
  // the new water (the old sea's own shores don't count).
  const deep = toEdge((v) => !v),
    out = toEdge((v) => v === 1),
    outCoast = cliff === null ? null : toEdge((v) => v === 3);
  // The nearest of the `from` points to each point, and the value it carries: two chamfer passes.
  const nearest = (from) => {
    const d = new Float32Array(w * h).fill(Infinity),
      v = new Float32Array(w * h);
    for (let j = 0; j < w * h; j++) {
      const got = from(j);
      if (got !== undefined) (d[j] = 0), (v[j] = got);
    }
    const D = cell,
      D2 = cell * Math.SQRT2;
    const take = (j, o, step) => {
      if (d[o] + step < d[j]) (d[j] = d[o] + step), (v[j] = v[o]);
    };
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const j = y * w + x;
        if (x > 0) take(j, j - 1, D);
        if (y > 0) {
          take(j, j - w, D);
          if (x > 0) take(j, j - w - 1, D2);
          if (x < w - 1) take(j, j - w + 1, D2);
        }
      }
    for (let y = h - 1; y >= 0; y--)
      for (let x = w - 1; x >= 0; x--) {
        const j = y * w + x;
        if (x < w - 1) take(j, j + 1, D);
        if (y < h - 1) {
          take(j, j + w, D);
          if (x < w - 1) take(j, j + w + 1, D2);
          if (x > 0) take(j, j + w - 1, D2);
        }
      }
    return { d, v };
  };
  // Each point of the shore takes the cliff of the nearest water, its heights smoothed over
  // `cliffSpread` m first: so a stretch of coast has one cliff, rising and falling along it,
  // and never jumps from beach to cliff between neighbours.
  let cliffNear = null;
  if (outCoast && typeof cliff !== 'number') {
    let n = Math.ceil(cliffSpread / cell);
    const blur = (src, step, len, count) => {
      const outA = new Float32Array(src.length);
      for (let line = 0; line < count; line++) {
        const base = step === 1 ? line * w : line;
        const at = (i) => base + i * step;
        let sum = 0,
          num = 0;
        for (let i = 0; i < Math.min(n, len); i++) (sum += src[at(i)]), num++;
        for (let i = 0; i < len; i++) {
          if (i + n < len) (sum += src[at(i + n)]), num++;
          if (i - n - 1 >= 0) (sum -= src[at(i - n - 1)]), num--;
          outA[at(i)] = sum / num;
        }
      }
      return outA;
    };
    const raw = new Float32Array(w * h);
    for (let j = 0; j < w * h; j++) raw[j] = cliff[K(j)];
    const smooth = blur(blur(raw, 1, w, h), w, h, w);
    const near = nearest((j) => (water[j] === 3 ? smooth[j] : undefined)).v;
    // Where the nearest water changes (across a point, between two coves), blur again, so the
    // cliff changes gradually there too.
    const n0 = n;
    n = Math.ceil(cliffSpread / 2 / cell);
    cliffNear = blur(blur(near, 1, w, h), w, h, w);
    n = n0;
  }
  const cliffAt = (j) => (cliffNear ? cliffNear[j] : cliff);
  // The floors the kept roads hold: their height out to their shoulders, then the highest of
  // their slopes falling away at `drop` (the higher road's where two are near, so it never jumps).
  const kept = keep ? nearest((j) => (keep[K(j)] && !water[j] ? heights[K(j)] : undefined)) : null;
  const floorAt = (drop) => {
    const floor = new Float32Array(w * h).fill(-Infinity);
    for (let j = 0; j < w * h; j++) if (kept.d[j] < shoulder + 2 * cell) floor[j] = kept.v[j] - Math.max(0, kept.d[j] - shoulder) * drop;
    const D = cell * drop,
      D2 = cell * Math.SQRT2 * drop;
    const take = (j, o, fall) => {
      if (floor[o] - fall > floor[j]) floor[j] = floor[o] - fall;
    };
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const j = y * w + x;
        if (x > 0) take(j, j - 1, D);
        if (y > 0) {
          take(j, j - w, D);
          if (x > 0) take(j, j - w - 1, D2);
          if (x < w - 1) take(j, j - w + 1, D2);
        }
      }
    for (let y = h - 1; y >= 0; y--)
      for (let x = w - 1; x >= 0; x--) {
        const j = y * w + x;
        if (x < w - 1) take(j, j + 1, D);
        if (y < h - 1) {
          take(j, j + w, D);
          if (x < w - 1) take(j, j + w + 1, D2);
          if (x > 0) take(j, j + w - 1, D2);
        }
      }
    return floor;
  };
  const held = kept ? floorAt(slope) : null;
  // The ground as it was under the new water, for the band below.
  const under = band > 0 && held ? new Float32Array(w * h) : null;
  let carved = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = (r0 + y) * cols + (c0 + x),
        j = y * w + x;
      const old = heights[k];
      if (water[j] === 2) continue;
      if (water[j]) {
        if (under) under[j] = old;
        const floor = -Math.min(r.deepest, r.shallow + deep[j] * r.deepen);
        if (old > floor) (heights[k] = floor), carved++;
        coast.inland[k] = -deep[j] - cell / 2;
        coast.lowered[k] = 1;
        continue;
      }
      let top = r.lip + out[j] * r.wall,
        onSlope = false;
      // A sea coast: a beach where the cliff would be low, the cliff, then the slope.
      const shore = (o, sl) => {
        if (o === Infinity) return;
        const c = cliffAt(j);
        const sand = beach ? Math.max(0, (beach.below - c) * beach.perMeter) : 0;
        const u = Math.max(0, o - sand);
        const t = r.lip + Math.min(o, sand) * 0.05 + Math.min(u * r.wall, c) + Math.max(0, u - c / r.wall) * sl;
        if (t < top) (top = t), (onSlope = o > sand && u * r.wall > c);
      };
      if (outCoast) shore(outCoast[j], slope);
      // Never below a kept road's slope.
      if (held && held[j] > top) (top = held[j]), (onSlope = true);
      if (old <= top) continue;
      heights[k] = top;
      coast.inland[k] = Math.min(coast.inland[k], Math.min(out[j], outCoast?.[j] ?? Infinity) + cell / 2);
      if (onSlope) continue;
      coast.lowered[k] = 1;
      if (old - top > 2) coast.face[k] = 1;
    }
  if (under) {
    // A kept road's wall over the water: the ground at the water's edge stands higher than a
    // cliff's first step, held there by the road's slope. The water's first `band` m falls from
    // it evenly to the water's floor, a step at each grid point, bare rock, never above the
    // ground as it was. It stays under the coast's reach (`inland` negative): nothing is built
    // or grown on it.
    const edge = nearest((j) => (water[j] ? undefined : heights[K(j)])).v;
    const step = r.lip + r.wall * cell;
    // Which water the sea reaches (from the old sea, or the edge of the reach) before the band.
    const wet = (j) => heights[K(j)] < -0.5;
    const queue = new Int32Array(w * h);
    const flood = (reached, from) => {
      let n = 0;
      for (const j of from) if (!reached[j] && wet(j)) (reached[j] = 1), (queue[n++] = j);
      for (let i = 0; i < n; i++) {
        const j = queue[i],
          x = j % w;
        for (const o of [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, j - w, j + w]) if (o >= 0 && o < w * h && !reached[o] && wet(o)) (reached[o] = 1), (queue[n++] = o);
      }
      return n;
    };
    const seaward = [];
    for (let j = 0; j < w * h; j++) if (water[j] === 2 || j % w === 0 || j % w === w - 1 || j < w || j >= w * (h - 1)) seaward.push(j);
    const before = new Uint8Array(w * h);
    flood(before, seaward);
    const was = new Float32Array(w * h),
      raised = new Uint8Array(w * h);
    for (let j = 0; j < w * h; j++) {
      if ((water[j] !== 1 && water[j] !== 3) || deep[j] > band) continue;
      const top = edge[j];
      if (!(top > step) || held[j] + deep[j] * slope < top - 2) continue;
      const k = K(j);
      const y = Math.min(under[j], top + (heights[k] - top) * (deep[j] / (band + cell)));
      if (y <= heights[k]) continue;
      if (heights[k] < 0 && y >= 0) carved--;
      was[j] = heights[k];
      raised[j] = 1;
      heights[k] = y;
      coast.face[k] = 1;
    }
    // A slot of water narrower than the band, filled, would leave a groove down its middle (its
    // points nearer the banks than the band's foot): any dry point of it with higher ground on
    // both sides, across or along, within 3 points, rises to the lower side (never above the
    // ground as it was), until none is left. Then the whole band is eased between the ground
    // above it and the water below (each point the mean of its four neighbours, a few dozen
    // times over, never above the ground as it was), so a slot between two held floors at
    // different heights becomes a slope from one to the other, not a ledge, and no notch is
    // left in a wall.
    const H = (o) => heights[K(o)];
    const side = (j, d) => Math.max(H(j + d), H(j + 2 * d), H(j + 3 * d));
    for (let pass = 0, changed = true; changed && pass < 12; pass++) {
      changed = false;
      for (let y = 3; y < h - 3; y++)
        for (let x = 3; x < w - 3; x++) {
          const j = y * w + x;
          if (!raised[j]) continue;
          const k = K(j);
          if (heights[k] < 0) continue;
          const fill = Math.min(under[j], Math.max(Math.min(side(j, -1), side(j, 1)), Math.min(side(j, -w), side(j, w))));
          if (fill > heights[k] + 0.01) (heights[k] = fill), (changed = true);
        }
    }
    for (let pass = 0; pass < 40; pass++)
      for (let y = 1; y < h - 1; y++)
        for (let x = 1; x < w - 1; x++) {
          const j = y * w + x;
          if (raised[j]) heights[K(j)] = Math.min(under[j], (H(j - 1) + H(j + 1) + H(j - w) + H(j + w)) / 4);
        }
    // The band never cuts water off from the sea: where it closed a channel, the shortest way
    // back through it opens again, three points wide, down to the water's floor.
    const after = new Uint8Array(w * h);
    flood(after, seaward);
    const from = new Int32Array(w * h).fill(-1),
      stamp = new Int32Array(w * h),
      corridor = new Uint8Array(w * h);
    let round = 0;
    const lower = (j) => {
      if (!raised[j]) return;
      const k = K(j);
      if (heights[k] >= 0 && was[j] < 0) carved++;
      heights[k] = was[j];
      raised[j] = 0;
      corridor[j] = 1;
    };
    for (let j0 = 0; j0 < w * h; j0++) {
      if (!before[j0] || after[j0] || !wet(j0)) continue;
      // The water cut off, then a search out through the band's points to the sea's water.
      round++;
      const comp = [];
      {
        const tmp = new Uint8Array(w * h);
        const n = flood(tmp, [j0]);
        for (let i = 0; i < n; i++) comp.push(queue[i]);
      }
      for (const j of comp) after[j] = 2;
      const open = [];
      for (const j of comp) {
        const x = j % w;
        for (const o of [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, j - w, j + w]) if (o >= 0 && o < w * h && raised[o] && stamp[o] !== round) (stamp[o] = round), (from[o] = -1), open.push(o);
      }
      let goal = -1;
      for (let i = 0; i < open.length && goal < 0; i++) {
        const j = open[i],
          x = j % w;
        for (const o of [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, j - w, j + w]) {
          if (o < 0 || o >= w * h) continue;
          if (after[o] === 1) {
            goal = j;
            break;
          }
          if (raised[o] && stamp[o] !== round) (stamp[o] = round), (from[o] = j), open.push(o);
        }
      }
      if (goal < 0) continue;
      const path = [];
      for (let j = goal; j >= 0; j = from[j]) path.push(j);
      for (const j of path) {
        const x = j % w;
        lower(j);
        for (const o of [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, j - w, j + w]) if (o >= 0 && o < w * h) lower(o);
      }
      // It and the way through are the sea's again.
      const back = new Uint8Array(w * h);
      const n = flood(back, path);
      for (let i = 0; i < n; i++) after[queue[i]] = 1;
    }
    // Beside a way through, the band's points fall evenly from the bank to it, a step a point,
    // not the band's whole height at once.
    if (corridor.some((v) => v)) {
      const near = nearest((j) => (corridor[j] ? 0 : undefined)).d;
      for (let j = 0; j < w * h; j++) {
        if (!raised[j] || near[j] >= band + cell) continue;
        const k = K(j);
        const y = was[j] + (edge[j] - was[j]) * (near[j] / (near[j] + deep[j]));
        if (y >= heights[k]) continue;
        if (heights[k] >= 0 && y < 0 && was[j] < 0) carved++;
        heights[k] = y;
      }
    }
  }
  return carved;
}

/**
 * Where the sea comes in between the hills (a ria): along `guide` ([x, z, strength], land on its
 * south, both ends in `sea`), each point is judged by how far it lies below or above the mean
 * ground around it in `natural` (the ground before any shaping). It's sea if that is below a
 * threshold, `riaRules.atGuide` × strength at the guide, falling inland (nowhere at strength 0)
 * and rising seaward, and the water can reach it from `sea` (a mask over the grid) through other
 * such points. So valleys flood inland of the guide and ridges run out past it. Nothing floods
 * within `keepClear` lines' reach (polylines of {x, z}) or inside `keepRings`. The ground above
 * `island.above` round `island` (connected to its point, within its reach) stays, sunk by
 * `island.sink` into `grid.heights`, even where it was under `sea`, with a moat of water
 * `island.moat` m wide (60) round it. Returns `water` (the sea
 * there was, less the island, and the new water, a mask over the grid), `island` (the
 * island's points) and `cliff` (how high a sea cliff each point would make, for `carveFjords`).
 */
export function riaWater(grid, natural, { guide, sea, keepClear = [], keepRings = [], island = null, rules = riaRules }) {
  const { heights, cols, rows, minX, minZ, cell } = grid;
  const water = Uint8Array.from(sea);
  const isle = new Uint8Array(cols * rows);
  const cliff = new Float32Array(cols * rows).fill(rules.cliff.at);
  // The ground the guide can change.
  const gx = guide.map((p) => p[0]),
    gz = guide.map((p) => p[1]);
  const c0 = Math.max(0, Math.floor((Math.min(...gx) - rules.margin - minX) / cell)),
    c1 = Math.min(cols - 1, Math.ceil((Math.max(...gx) + rules.margin - minX) / cell));
  const r0 = Math.max(0, Math.floor((Math.min(...gz) - rules.margin - minZ) / cell)),
    r1 = Math.min(rows - 1, Math.ceil((Math.max(...gz) + rules.margin - minZ) / cell));
  if (c1 < c0 || r1 < r0) return { water, island: isle, cliff };
  const w = c1 - c0 + 1,
    h = r1 - r0 + 1,
    n = w * h;
  const K = (x, y) => (r0 + y) * cols + (c0 + x);
  const ground = new Float32Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) ground[y * w + x] = natural[K(x, y)];
  const rs = Math.max(1, Math.round(rules.smooth / cell)),
    rt = Math.max(1, Math.round(rules.scale / cell));
  const smooth = boxMean(boxMean(ground, w, h, rs), w, h, rs);
  const around = boxMean(boxMean(smooth, w, h, rt), w, h, rt);

  // Signed distance to the guide (+ seaward) and the strength of its nearest point. The sea side
  // is closed round by straight lines north from the guide's ends.
  const far = minZ - 1e5;
  const ring = [...guide.map(([x, z]) => ({ x, z })), { x: guide[guide.length - 1][0], z: far }, { x: guide[0][0], z: far }];
  const inSea = (x, z) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i],
        b = ring[j];
      if (a.z > z !== b.z > z && x < a.x + ((z - a.z) / (b.z - a.z)) * (b.x - a.x)) inside = !inside;
    }
    return inside;
  };
  // 0: may flood, 1: may not, 2: may not, the island.
  const blocked = new Uint8Array(n);
  const want = new Uint8Array(n);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const px = minX + (c0 + x) * cell,
        pz = minZ + (r0 + y) * cell;
      let best = Infinity,
        strength = 0;
      for (let i = 1; i < guide.length; i++) {
        const [ax, az, fa] = guide[i - 1],
          [bx, bz, fb] = guide[i];
        const dx = bx - ax,
          dz = bz - az;
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)));
        const d = Math.hypot(px - ax - dx * t, pz - az - dz * t);
        if (d < best) (best = d), (strength = fa + (fb - fa) * t);
      }
      const d = inSea(px, pz) ? best : -best;
      const j = y * w + x;
      if (d < 0 && strength <= 0) {
        blocked[j] = 1;
        continue;
      }
      const threshold = d >= 0 ? rules.atGuide * strength + d * rules.seaward : rules.atGuide * strength + (d * rules.inland) / Math.max(strength, 0.05);
      if (smooth[j] - around[j] < threshold) want[j] = 1;
    }
  // Kept dry.
  const stamp = (line, radius) => {
    const m = Math.ceil(radius / cell);
    for (let i = 0; i < line.length; i++) {
      const a = line[Math.max(0, i - 1)],
        b = line[i];
      const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / cell));
      for (let s = 0; s <= steps; s++) {
        const cx = Math.round((a.x + ((b.x - a.x) * s) / steps - minX) / cell) - c0,
          cz = Math.round((a.z + ((b.z - a.z) * s) / steps - minZ) / cell) - r0;
        if (cx < -m || cz < -m || cx >= w + m || cz >= h + m) continue;
        for (let dy = -m; dy <= m; dy++)
          for (let dx = -m; dx <= m; dx++) {
            const X = cx + dx,
              Y = cz + dy;
            if (X >= 0 && Y >= 0 && X < w && Y < h && dx * dx + dy * dy <= m * m) blocked[Y * w + X] ||= 1;
          }
      }
    }
  };
  for (const line of keepClear) stamp(line, rules.keepClear);
  for (const r of keepRings) {
    stamp([...r, r[0]], 20);
    const xs = r.map((p) => p.x),
      zs = r.map((p) => p.z);
    for (let y = Math.max(0, Math.floor((Math.min(...zs) - minZ) / cell) - r0); y <= Math.min(h - 1, Math.ceil((Math.max(...zs) - minZ) / cell) - r0); y++)
      for (let x = Math.max(0, Math.floor((Math.min(...xs) - minX) / cell) - c0); x <= Math.min(w - 1, Math.ceil((Math.max(...xs) - minX) / cell) - c0); x++) {
        const px = minX + (c0 + x) * cell,
          pz = minZ + (r0 + y) * cell;
        let inside = false;
        for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
          const a = r[i],
            b = r[j];
          if (a.z > pz !== b.z > pz && px < a.x + ((pz - a.z) / (b.z - a.z)) * (b.x - a.x)) inside = !inside;
        }
        if (inside) blocked[y * w + x] ||= 1;
      }
  }
  const queue = new Int32Array(n);
  // The island: the ground above its height joined to its point.
  if (island) {
    const ix = Math.round((island.x - minX) / cell) - c0,
      iz = Math.round((island.z - minZ) / cell) - r0;
    if (ix >= 0 && iz >= 0 && ix < w && iz < h && ground[iz * w + ix] > island.above) {
      let head = 0,
        tail = 0;
      queue[tail++] = iz * w + ix;
      blocked[iz * w + ix] = 2;
      while (head < tail) {
        const j = queue[head++];
        const x = j % w,
          y = (j - x) / w;
        for (const [X, Y] of [
          [x - 1, y],
          [x + 1, y],
          [x, y - 1],
          [x, y + 1],
        ]) {
          if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
          const o = Y * w + X;
          if (blocked[o] === 2 || ground[o] <= island.above || Math.hypot((X - ix) * cell, (Y - iz) * cell) > island.reach) continue;
          blocked[o] = 2;
          queue[tail++] = o;
        }
      }
    }
  }
  // The sea there was, and the water it reaches through ground that may flood.
  const wet = new Uint8Array(n);
  const spread = (may) => {
    let head = 0,
      tail = 0;
    wet.fill(0);
    for (let j = 0; j < n; j++) if (sea[K(j % w, (j - (j % w)) / w)] && blocked[j] !== 2) (wet[j] = 1), (queue[tail++] = j);
    while (head < tail) {
      const j = queue[head++];
      const x = j % w;
      for (const o of [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, j >= w ? j - w : -1, j + w < n ? j + w : -1])
        if (o >= 0 && !wet[o] && may(o)) (wet[o] = 1), (queue[tail++] = o);
    }
  };
  spread((j) => want[j] && !blocked[j]);
  // Smooth the edge: each point takes what most of the ground round it is.
  const re = Math.max(1, Math.round(rules.edge / cell));
  const share = boxMean(Float32Array.from(wet), w, h, re);
  for (let j = 0; j < n; j++) want[j] = !blocked[j] && share[j] > 0.5 ? 1 : 0;
  spread((j) => want[j]);
  // A moat round the island: what wasn't the island within `island.moat` m of it is water, so it
  // never joins the shore across a saddle just under its height.
  if (island) {
    const reach = Math.ceil((island.moat ?? 60) / cell);
    for (let j = 0; j < n; j++) {
      if (blocked[j] !== 2) continue;
      const x = j % w,
        y = (j - x) / w;
      for (let dy = -reach; dy <= reach; dy++)
        for (let dx = -reach; dx <= reach; dx++) {
          const X = x + dx,
            Y = y + dy;
          if (X < 0 || Y < 0 || X >= w || Y >= h || dx * dx + dy * dy > reach * reach) continue;
          const o = Y * w + X;
          if (!blocked[o]) wet[o] = 1;
        }
    }
  }
  // Small islands drown (not the kept ground, nor land running off the edge of this patch).
  const seen = new Uint8Array(n);
  const small = rules.minIsland / (cell * cell);
  for (let j0 = 0; j0 < n; j0++) {
    if (seen[j0] || wet[j0]) continue;
    let head = 0,
      tail = 0,
      keep = false;
    queue[tail++] = j0;
    seen[j0] = 1;
    while (head < tail) {
      const j = queue[head++];
      const x = j % w,
        y = (j - x) / w;
      if (blocked[j] || x === 0 || y === 0 || x === w - 1 || y === h - 1) keep = true;
      for (const o of [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, y > 0 ? j - w : -1, y < h - 1 ? j + w : -1])
        if (o >= 0 && !seen[o] && !wet[o]) (seen[o] = 1), (queue[tail++] = o);
    }
    if (!keep && tail < small) for (let i = 0; i < tail; i++) wet[queue[i]] = 1;
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const j = y * w + x,
        k = K(x, y);
      if (wet[j]) water[k] = 1;
      cliff[k] = Math.min(rules.cliff.high, Math.max(rules.cliff.low, rules.cliff.at + (smooth[j] - around[j]) * rules.cliff.perRelief));
      if (blocked[j] === 2) {
        // The island stands even where the sea was.
        water[k] = 0;
        isle[k] = 1;
        heights[k] = natural[k] - island.sink;
      }
    }
  return { water, island: isle, cliff };
}

/**
 * Settles an island (`island`, a mask over the grid) into the water round it (in place): the
 * floor within `shelf` m of it rises to a shelf, 1.5 m deep at its shore and 0.25 m deeper for
 * each meter out, so it doesn't stand on a wall; and each of its points gets how far it is from
 * the water as the coast's `inland`. Given a `rim` (m), its own ground within that of the water
 * eases down evenly from its height there to just above the water (the fjords' lip) at its shore.
 */
export function shoreIsland(grid, coast, island, { shelf = 120, rim = 0 } = {}) {
  const { heights, cols, rows, cell } = grid;
  let c0 = Infinity,
    c1 = -Infinity,
    r0 = Infinity,
    r1 = -Infinity;
  for (let k = 0; k < cols * rows; k++)
    if (island[k]) {
      const c = k % cols,
        r = (k - c) / cols;
      (c0 = Math.min(c0, c)), (c1 = Math.max(c1, c)), (r0 = Math.min(r0, r)), (r1 = Math.max(r1, r));
    }
  if (c0 === Infinity) return;
  const m = Math.ceil(shelf / cell) + 2;
  (c0 = Math.max(0, c0 - m)), (c1 = Math.min(cols - 1, c1 + m)), (r0 = Math.max(0, r0 - m)), (r1 = Math.min(rows - 1, r1 + m));
  const w = c1 - c0 + 1,
    h = r1 - r0 + 1;
  const K = (j) => (r0 + Math.floor(j / w)) * cols + c0 + (j % w);
  const chamfer = (from) => {
    const d = new Float32Array(w * h).fill(Infinity);
    for (let j = 0; j < w * h; j++) if (from(K(j))) d[j] = 0;
    const D = cell,
      D2 = cell * Math.SQRT2;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const j = y * w + x;
        let v = d[j];
        if (x > 0) v = Math.min(v, d[j - 1] + D);
        if (y > 0) {
          v = Math.min(v, d[j - w] + D);
          if (x > 0) v = Math.min(v, d[j - w - 1] + D2);
          if (x < w - 1) v = Math.min(v, d[j - w + 1] + D2);
        }
        d[j] = v;
      }
    for (let y = h - 1; y >= 0; y--)
      for (let x = w - 1; x >= 0; x--) {
        const j = y * w + x;
        let v = d[j];
        if (x < w - 1) v = Math.min(v, d[j + 1] + D);
        if (y < h - 1) {
          v = Math.min(v, d[j + w] + D);
          if (x < w - 1) v = Math.min(v, d[j + w + 1] + D2);
          if (x > 0) v = Math.min(v, d[j + w - 1] + D2);
        }
        d[j] = v;
      }
    return d;
  };
  const fromIsland = chamfer((k) => island[k]);
  for (let j = 0; j < w * h; j++) {
    const k = K(j);
    if (island[k] || heights[k] >= 0 || fromIsland[j] >= shelf) continue;
    heights[k] = Math.max(heights[k], -(fjordRules.shallow + fromIsland[j] * fjordRules.deepen));
  }
  const fromWater = chamfer((k) => !island[k] && heights[k] < 0);
  for (let j = 0; j < w * h; j++) {
    const k = K(j);
    if (!island[k]) continue;
    coast.inland[k] = Math.min(1e4, fromWater[j] + cell / 2);
    if (fromWater[j] < rim) {
      const lip = fjordRules.lip;
      const t = Math.max(0, fromWater[j] - cell) / (rim - cell);
      heights[k] = Math.min(heights[k], lip + (heights[k] - lip) * t);
    }
  }
}

/**
 * A held road's line over the new water: its points (`points`, {x, z}), with more between so
 * none are over `step` m apart, each marked `wet` (over water, by `isWet(x, z)`) and `keep`
 * (it stays). A stretch over water with land at both ends, up to `maxSpan` m, stays: the road
 * crosses it on a bridge. A longer one, or one running on to the road's end, goes. `own` is
 * the index of the road's own point it is, or -1 for one added between.
 */
export function spanWater(points, isWet, { step = 5, maxSpan = 300 } = {}) {
  const out = [];
  points.forEach((b, i) => {
    if (i) {
      const a = points[i - 1];
      const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / step);
      for (let k = 1; k < n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n, own: -1 });
    }
    out.push({ x: b.x, z: b.z, own: i });
  });
  for (const p of out) (p.wet = Boolean(isWet(p.x, p.z))), (p.keep = !p.wet);
  for (let i = 0; i < out.length; ) {
    if (!out[i].wet) {
      i++;
      continue;
    }
    let end = i;
    while (end + 1 < out.length && out[end + 1].wet) end++;
    const from = out[Math.max(0, i - 1)],
      to = out[Math.min(out.length - 1, end + 1)];
    const bounded = i > 0 && end < out.length - 1;
    if (bounded && Math.hypot(to.x - from.x, to.z - from.z) <= maxSpan) for (let k = i; k <= end; k++) out[k].keep = true;
    i = end + 1;
  }
  return out;
}

/**
 * Where the made-up coast lowered the ground under or beside a road it mustn't cut (`lines`,
 * each a list of {x, z}), raises it back: the road keeps the height of the ground as it was
 * (`natural`) out to `shoulder` m either side, and beyond that the ground falls away no faster
 * than `drop` m for each meter, a hillside down to the coast's own slopes. Never above the
 * ground as it was, and only within `box` ({x0, x1, z0, z1}) when given; given a `feather` (m)
 * too, it fades out evenly over that far past the box's edges rather than stopping at them.
 * Returns how many grid points it raised.
 */
export function holdFloor(grid, natural, lines, { shoulder = 8, drop = 0.4, box = null, feather = 0 } = {}) {
  const { heights, cols, rows, minX, minZ, cell } = grid;
  const f = box ? feather : 0;
  const c0 = box ? Math.max(0, Math.floor((box.x0 - f - minX) / cell)) : 0,
    c1 = box ? Math.min(cols - 1, Math.ceil((box.x1 + f - minX) / cell)) : cols - 1;
  const r0 = box ? Math.max(0, Math.floor((box.z0 - f - minZ) / cell)) : 0,
    r1 = box ? Math.min(rows - 1, Math.ceil((box.z1 + f - minZ) / cell)) : rows - 1;
  const w = c1 - c0 + 1,
    h = r1 - r0 + 1;
  const floor = new Float32Array(w * h).fill(-Infinity);
  const sample = (x, z) => {
    const fx = Math.max(0, Math.min(cols - 1.001, (x - minX) / cell)),
      fz = Math.max(0, Math.min(rows - 1.001, (z - minZ) / cell));
    const c = Math.floor(fx),
      r = Math.floor(fz),
      tx = fx - c,
      tz = fz - r,
      k = r * cols + c;
    return (natural[k] * (1 - tx) + natural[k + 1] * tx) * (1 - tz) + (natural[k + cols] * (1 - tx) + natural[k + cols + 1] * tx) * tz;
  };
  // The road's own height, out past its shoulders by a couple of grid points.
  const reach = shoulder + 2 * cell;
  for (const line of lines)
    for (let i = 0; i < line.length; i++) {
      const a = line[Math.max(0, i - 1)],
        b = line[i];
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2));
      for (let s = i ? 1 : 0; s <= n; s++) {
        const x = a.x + ((b.x - a.x) * s) / n,
          z = a.z + ((b.z - a.z) * s) / n;
        const y = sample(x, z);
        for (let r = Math.floor((z - reach - minZ) / cell); r <= Math.ceil((z + reach - minZ) / cell); r++)
          for (let c = Math.floor((x - reach - minX) / cell); c <= Math.ceil((x + reach - minX) / cell); c++) {
            if (c < c0 || c > c1 || r < r0 || r > r1) continue;
            const d = Math.hypot(minX + c * cell - x, minZ + r * cell - z);
            if (d > reach) continue;
            const j = (r - r0) * w + (c - c0);
            floor[j] = Math.max(floor[j], y - Math.max(0, d - shoulder) * drop);
          }
      }
    }
  // Then falling away at `drop` (two passes of a chamfer).
  const D = cell * drop,
    D2 = cell * Math.SQRT2 * drop;
  const take = (j, o, fall) => {
    if (floor[o] - fall > floor[j]) floor[j] = floor[o] - fall;
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const j = y * w + x;
      if (x > 0) take(j, j - 1, D);
      if (y > 0) {
        take(j, j - w, D);
        if (x > 0) take(j, j - w - 1, D2);
        if (x < w - 1) take(j, j - w + 1, D2);
      }
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const j = y * w + x;
      if (x < w - 1) take(j, j + 1, D);
      if (y < h - 1) {
        take(j, j + w, D);
        if (x < w - 1) take(j, j + w + 1, D2);
        if (x > 0) take(j, j + w - 1, D2);
      }
    }
  let raised = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = (r0 + y) * cols + (c0 + x);
      const want = Math.min(natural[k], floor[y * w + x]);
      if (heights[k] >= want) continue;
      // Past the box, fading out over the feather.
      let fade = 1;
      if (f > 0) {
        const px = minX + (c0 + x) * cell,
          pz = minZ + (r0 + y) * cell;
        const out = Math.hypot(Math.max(0, box.x0 - px, px - box.x1), Math.max(0, box.z0 - pz, pz - box.z1));
        fade = Math.max(0, 1 - out / f);
      }
      if (fade <= 0) continue;
      heights[k] += (want - heights[k]) * fade;
      raised++;
    }
  return raised;
}

/** How a channel follows its valley (see `valleyChannel`), in meters. */
export const valleyRules = {
  /** The water reaches up the valley's sides to this far above its bed... */
  rise: 10,
  /** ...and is at least this far either side of the valley's line, at most this far. */
  minHalf: 30,
  maxHalf: 250,
  /** Ground this far above the lower end costs twice as much to cross, per meter, squared. */
  climb: 30,
  /** How far round its two ends the line may wander. */
  margin: 600,
};

/**
 * A channel between `from` and `to` (points {x, z}) down the valley that joins them, as the sea
 * would fill it: its line is the cheapest way over `grid` (the ground as it was), where a meter
 * costs 1 + (height above the lower end ÷ `climb`)², so it keeps to the valley floor and crosses
 * a ridge at its lowest pass; and the water spreads out from that line up the ground to `rise`
 * above the bed beside it (the line's height, averaged over 50 m along it), at least `minHalf`
 * and at most `maxHalf` either side. So its shores follow the lie of the land: narrow in a
 * gorge, wide where the floor is flat. Given a `wall` (a mask over the grid: the roads that hold),
 * the water spreads past none of it but where the line itself crosses. Returns `water`, a mask
 * over the grid (1 for the channel), and `path`, the line ({x, z}, a point every grid cell or so).
 */
export function valleyChannel(grid, from, to, rules = {}) {
  const { rise, minHalf, maxHalf, climb, margin, wall } = { ...valleyRules, ...rules };
  const { heights, cols, rows, minX, minZ, cell } = grid;
  const colOf = (x) => Math.max(0, Math.min(cols - 1, Math.round((x - minX) / cell))),
    rowOf = (z) => Math.max(0, Math.min(rows - 1, Math.round((z - minZ) / cell)));
  const ca = colOf(from.x),
    ra = rowOf(from.z),
    cb = colOf(to.x),
    rb = rowOf(to.z);
  const m = Math.ceil(margin / cell);
  const c0 = Math.max(0, Math.min(ca, cb) - m),
    c1 = Math.min(cols - 1, Math.max(ca, cb) + m),
    r0 = Math.max(0, Math.min(ra, rb) - m),
    r1 = Math.min(rows - 1, Math.max(ra, rb) + m);
  const w = c1 - c0 + 1,
    h = r1 - r0 + 1;
  const local = (c, r) => (r - r0) * w + (c - c0);
  const height = (i) => heights[(r0 + Math.floor(i / w)) * cols + c0 + (i % w)];
  const low = Math.min(heights[ra * cols + ca], heights[rb * cols + cb]);
  // The line: Dijkstra over the box, eight ways from each point.
  const cost = new Float64Array(w * h).fill(Infinity),
    prev = new Int32Array(w * h).fill(-1);
  const heap = [];
  const push = (d, i) => {
    heap.push([d, i]);
    for (let j = heap.length - 1; j > 0; ) {
      const p = (j - 1) >> 1;
      if (heap[p][0] <= heap[j][0]) break;
      [heap[p], heap[j]] = [heap[j], heap[p]];
      j = p;
    }
  };
  const pop = () => {
    const top = heap[0],
      last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      for (let j = 0; ; ) {
        const l = 2 * j + 1,
          r = l + 1;
        let s = j;
        if (l < heap.length && heap[l][0] < heap[s][0]) s = l;
        if (r < heap.length && heap[r][0] < heap[s][0]) s = r;
        if (s === j) break;
        [heap[s], heap[j]] = [heap[j], heap[s]];
        j = s;
      }
    }
    return top;
  };
  const start = local(ca, ra),
    goal = local(cb, rb);
  cost[start] = 0;
  push(0, start);
  const steps = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];
  while (heap.length) {
    const [d, i] = pop();
    if (d > cost[i]) continue;
    if (i === goal) break;
    const x = i % w,
      y = Math.floor(i / w);
    for (const [dx, dy] of steps) {
      const X = x + dx,
        Y = y + dy;
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const j = Y * w + X;
      const above = Math.max(0, height(j) - low) / climb;
      const next = d + Math.hypot(dx, dy) * cell * (1 + above * above);
      if (next < cost[j]) (cost[j] = next), (prev[j] = i), push(next, j);
    }
  }
  const line = [];
  for (let i = goal; i >= 0; i = prev[i]) line.push(i);
  line.reverse();
  // Its bed: the ground along it, averaged over 50 m.
  const span = Math.max(1, Math.round(25 / cell));
  const bedOf = line.map((_, n) => {
    let sum = 0,
      count = 0;
    for (let o = -span; o <= span; o++) if (line[n + o] !== undefined) (sum += height(line[n + o])), count++;
    return sum / count;
  });
  // The water: out from the line, each point taking its nearest point of the line's bed.
  const water = new Uint8Array(cols * rows);
  // Nearest first, so each point takes the bed of the point of the line nearest it.
  const source = new Int32Array(w * h).fill(-1),
    done = new Uint8Array(w * h);
  const onLine = new Uint8Array(w * h);
  for (const i of line) onLine[i] = 1;
  const blocked = (X, Y) => Boolean(wall?.[(r0 + Y) * cols + c0 + X]) && !onLine[Y * w + X];
  heap.length = 0;
  line.forEach((i, n) => {
    if (source[i] < 0) (source[i] = n), push(0, i);
  });
  while (heap.length) {
    const [, i] = pop();
    if (done[i]) continue;
    done[i] = 1;
    const x = i % w,
      y = Math.floor(i / w);
    water[(r0 + y) * cols + c0 + x] = 1;
    const s = line[source[i]],
      sx = s % w,
      sy = Math.floor(s / w);
    for (const [dx, dy] of steps) {
      const X = x + dx,
        Y = y + dy;
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const j = Y * w + X;
      if (done[j]) continue;
      // Not over a wall, nor between two of its points diagonally.
      if (blocked(X, Y) || (dx && dy && blocked(X, y) && blocked(x, Y))) continue;
      const out = Math.hypot(X - sx, Y - sy) * cell;
      if (out > maxHalf || (out > minHalf && height(j) > bedOf[source[i]] + rise)) continue;
      if (source[j] >= 0) {
        const t = line[source[j]];
        if (Math.hypot(X - (t % w), Y - Math.floor(t / w)) * cell <= out) continue;
      }
      source[j] = source[i];
      push(out, j);
    }
  }
  const path = line.map((i) => ({ x: minX + (c0 + (i % w)) * cell, z: minZ + (r0 + Math.floor(i / w)) * cell }));
  return { water, path };
}
