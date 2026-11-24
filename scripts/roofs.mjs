// Fits a roof to the LiDAR points over a building footprint: flat, a gable with its ridge
// along either side, or a hip. Heights are meters above the ground around the building.
// The fit is robust: branches hanging over a roof sit well above it and get trimmed away.

/** The footprint's main direction (angles mod 90°, weighted by edge length). */
function mainDirection(ring) {
  let C = 0,
    S = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      b = ring[(i + 1) % ring.length];
    const l = Math.hypot(b.x - a.x, b.z - a.z),
      phi = Math.atan2(b.z - a.z, b.x - a.x);
    C += l * Math.cos(4 * phi);
    S += l * Math.sin(4 * phi);
  }
  return Math.atan2(S, C) / 4;
}

/** The worst fit (RMS in meters, plus a penalty for points left over) that still counts. */
export const clean = { flat: 0.4, pitched: 0.6 };

/** Robust least squares for h = a − b·f: trims points far from the plane, mostly from above. */
function robustFit(h, f, sloped) {
  const n = h.length;
  const sorted = [...h].sort((x, y) => x - y);
  // Start below the 80th percentile, so a tree crown doesn't drag the first fit up.
  const cut = sorted[Math.floor((n - 1) * 0.8)];
  let keep = h.map((v) => v <= cut);
  let a = 0,
    b = 0;
  for (let pass = 0; pass < 5; pass++) {
    let k = 0,
      sf = 0,
      sh = 0,
      sff = 0,
      sfh = 0;
    for (let i = 0; i < n; i++) {
      if (!keep[i]) continue;
      k++;
      sf += f[i];
      sh += h[i];
      sff += f[i] * f[i];
      sfh += f[i] * h[i];
    }
    if (k < 3) return null;
    const det = k * sff - sf * sf;
    if (sloped && Math.abs(det) > 1e-9) {
      const slope = (k * sfh - sf * sh) / det;
      a = (sh - slope * sf) / k;
      b = -slope;
    } else {
      a = sh / k;
      b = 0;
    }
    const residuals = h.map((v, i) => v - (a - b * f[i]));
    const kept = residuals
      .filter((_, i) => keep[i])
      .map(Math.abs)
      .sort((x, y) => x - y);
    const mad = kept[Math.floor(kept.length / 2)] * 1.4826;
    const limit = Math.max(0.35, 3 * mad);
    keep = residuals.map((r) => Math.abs(r) < limit);
  }
  let k = 0,
    ss = 0;
  for (let i = 0; i < n; i++)
    if (keep[i]) {
      const r = h[i] - (a - b * f[i]);
      ss += r * r;
      k++;
    }
  if (k < 3) return null;
  // Points the plane couldn't explain count against it.
  return { a, b, score: Math.sqrt(ss / k) + 1.2 * (1 - k / n) };
}

/**
 * The roof over `ring` from `points` ({x, z, h}, h above the ground), or null when there are
 * too few points or the building isn't in the scan. Returns its shape, eave height, rise
 * above the eaves, and the ridge direction (radians from +x toward +z, in [0, π)).
 */
export function fitRoof(points, ring, debug = null) {
  const theta = mainDirection(ring);
  const c = Math.cos(theta),
    s = Math.sin(theta);
  const us = ring.map((p) => p.x * c + p.z * s),
    vs = ring.map((p) => -p.x * s + p.z * c);
  const u0 = Math.min(...us),
    u1 = Math.max(...us),
    v0 = Math.min(...vs),
    v1 = Math.max(...vs);
  const Lu = u1 - u0,
    Lv = v1 - v0;
  const cu = (u0 + u1) / 2,
    cv = (v0 + v1) / 2;
  // Points over the roof: above head height. Too many at ground level means no building.
  const raised = points.filter((p) => p.h >= 1.5);
  if (raised.length < 15 || raised.length < 0.4 * points.length) return null;
  const h = raised.map((p) => p.h);
  const U = raised.map((p) => Math.abs(p.x * c + p.z * s - cu)),
    V = raised.map((p) => Math.abs(-p.x * s + p.z * c - cv));
  const along = Lu >= Lv;
  const models = {
    flat: { f: h.map(() => 0), ridge: theta, half: 0 },
    gableU: { f: V, ridge: theta, half: Lv / 2 },
    gableV: { f: U, ridge: theta + Math.PI / 2, half: Lu / 2 },
    hip: along
      ? {
          f: U.map((u, i) => Math.max(V[i], u - (Lu - Lv) / 2)),
          ridge: theta,
          half: Lv / 2,
        }
      : {
          f: V.map((v, i) => Math.max(U[i], v - (Lv - Lu) / 2)),
          ridge: theta + Math.PI / 2,
          half: Lu / 2,
        },
  };
  const fits = {};
  for (const [name, m] of Object.entries(models)) fits[name] = robustFit(h, m.f, name !== 'flat');
  const flat = fits.flat;
  if (debug)
    for (const [name, f] of Object.entries(fits))
      debug[name] = f && {
        a: +f.a.toFixed(2),
        b: +f.b.toFixed(2),
        score: +f.score.toFixed(2),
      };
  if (!flat) return null;
  const pitchedOk = (name) => {
    const f = fits[name];
    return f && f.b > Math.tan((8 * Math.PI) / 180) && f.b < Math.tan((55 * Math.PI) / 180);
  };
  let best = null;
  for (const name of ['gableU', 'gableV']) if (pitchedOk(name) && (!best || fits[name].score < fits[best].score)) best = name;
  if (pitchedOk('hip') && (!best || fits.hip.score < fits[best].score - 0.03)) best = 'hip';
  const norm = (a) => ((a % Math.PI) + Math.PI) % Math.PI;
  if (best && fits[best].score < clean.pitched && fits[best].score < flat.score - 0.1 && fits[best].score < flat.score * 0.8) {
    const { a, b } = fits[best];
    const half = models[best].half;
    const rise = b * half;
    const eave = a - rise;
    if (eave < 1.8) return null;
    return {
      shape: best === 'hip' ? 'hip' : 'gable',
      eave,
      rise,
      ridge: norm(models[best].ridge),
    };
  }
  // Only a clean, level plane counts as a flat roof; anything messier is unknown.
  if (flat.a < 1.8 || flat.score > clean.flat) return null;
  return { shape: 'flat', eave: flat.a, rise: 0, ridge: norm(theta) };
}
