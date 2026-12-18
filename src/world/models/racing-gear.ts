import { formulaPaints as paints } from '../../gameplay/vehicles';
import { MeshData, orientToward, shade, type Vec3 } from '../lowpoly';
import type { Body } from './body-shell';

const black = 0x171a23,
  blue = 0x1056b7,
  red = 0xed2a23,
  cream = 0xfff4d6;

/** Full-face shell in metres, centred between the visor pivots, facing -Z. */
export function racingHelmet(id: number) {
  const m = new MeshData(),
    { body, trim, ink } = paints[id];
  // Front and back half rings share their edges. Split the middle of each
  // ring at the paint boundaries so fine stripes hold up in close-up.
  const profile = [
    // y, width, nose, back
    [-0.145, 0.114, 0.168, 0.098],
    [-0.135, 0.123, 0.181, 0.109],
    [-0.097, 0.136, 0.187, 0.135],
    [-0.046, 0.146, 0.171, 0.156],
    [-0.035, 0.148, 0.174, 0.158],
    [0.017, 0.15, 0.167, 0.161],
    [0.044, 0.148, 0.16, 0.157],
    [0.054, 0.145, 0.155, 0.155],
    [0.079, 0.138, 0.145, 0.146],
    [0.119, 0.116, 0.119, 0.12],
    [0.15, 0.075, 0.078, 0.078],
    [0.165, 0.031, 0.033, 0.033],
  ];
  for (const front of [true, false]) {
    const sign = front ? -1 : 1;
    const rings = profile.map(([y, w, nose, back], j) => {
      const stripe =
        id === 0 ? (front ? 0.065 + Math.max(0, j - 7) * 0.014 : 0.11 - Math.abs(j - 6) * 0.015) : id === 4 ? 0.056 : id === 3 ? 0.017 : 0.041;
      const edge = Math.min(0.84, stripe / w),
        inner = edge * (id === 5 ? 0.75 : id === 1 ? 0.46 : 0.81);
      const a = (0.91 + edge) / 2;
      return [-1, -0.97, -0.91, -a, -edge, -inner, 0, inner, edge, a, 0.91, 0.97, 1].map((u): Vec3 => [
        u * w,
        y,
        sign * Math.sqrt(1 - u * u) * (front ? nose : back),
      ]);
    });
    for (let j = 0; j < rings.length - 1; j++) {
      const r = rings[j],
        t = rings[j + 1];
      for (let i = 0; i < r.length - 1; i++) {
        const mid = Math.abs(i - 5.5);
        let color = body;
        if (id === 2) color = j < 3 ? red : j < 7 ? blue : j === 7 ? trim : body;
        else if (id === 1 || id === 5) {
          if (mid === 1.5 || (id === 1 && j === 6)) color = trim;
        } else if (id === 3) color = j < 3 ? black : mid < 1 ? cream : body;
        else if (mid < 2 && (!front || j >= 7)) color = id === 4 && mid > 1 ? ink : trim;
        if (!j) color = black;
        if (front && j >= 3 && j <= 6 && mid < 5) {
          color = j === 3 || j === 6 || mid > 4 ? 0x0b111c : j === 5 ? 0x345274 : 0x142438;
        }
        const quad = [r[i], r[i + 1], t[i + 1], t[i]];
        m.polygon(front ? quad.reverse() : quad, color);
      }
    }
    for (const j of [0, rings.length - 1]) {
      const r = rings[j];
      for (let i = 0; i < r.length - 1; i++)
        m.polygon(
          orientToward([r[i], r[i + 1], [0, profile[j][0], 0]], [0, j ? 1 : -1, 0]),
          !j ? black : id === 0 || id === 4 ? trim : id === 3 ? cream : body,
        );
    }
  }
  // A sky reflection along the top of the smoked visor.
  m.polygon(
    [
      [-0.055, 0.038, -0.155],
      [0.012, 0.038, -0.165],
      [0.012, 0.031, -0.167],
      [-0.065, 0.031, -0.152],
    ],
    0x7096ae,
  );
  for (const s of [-1, 1]) {
    m.cylinder([0.14 * s, 0, -0.035], [0.154 * s, 0, -0.035], 0.023, 0.02, 10, black);
    m.cylinder([0.154 * s, 0, -0.035], [0.156 * s, 0, -0.035], 0.012, 0.012, 8, 0xa7b3ba);
    for (let i = 0; i < 3; i++) m.box(s * (0.012 + i * 0.013), -0.093, -0.185 + i * 0.003, 0.007, 0.018, 0.006, black);
  }
  return m;
}

export function suitColors(id: number) {
  const { body, trim, ink } = paints[id];
  const base = id === 4 ? trim : body;
  const stripe = id === 3 ? black : id === 4 ? body : trim;
  return {
    base,
    stripe,
    legs: id === 2 ? blue : base,
    sleeve: id === 1 || id === 4 ? stripe : base,
    belt: id === 2 ? red : id === 4 ? ink : id === 3 ? trim : shade(base, -0.24),
    glove: id === 3 ? black : stripe,
  };
}

export function suitPanels(id: number, b: Body) {
  const { base, stripe, legs, sleeve, belt } = suitColors(id);
  return {
    torso(band: number, [x]: Vec3) {
      if (band >= 8) return stripe;
      if (band === 3) return belt;
      if (band <= 2) return id === 0 && Math.abs(x) > b.hipW * (0.38 - band * 0.11) ? stripe : legs;
      if (id === 4 && band >= 6) return stripe;
      return Math.abs(x) > b.shoulderHalf * 0.67 ? stripe : base;
    },
    arm(band: number) {
      if (band <= 1 || band === 8) return stripe;
      if (band === 7) return id === 3 ? paints[id].trim : shade(sleeve, -0.3);
      return sleeve;
    },
    leg(band: number, [x]: Vec3) {
      if (band >= 8) return black;
      if (Math.abs(x) > b.hipHalf + b.legW * 0.27) return stripe;
      return band === 4 ? shade(legs, -0.1) : legs;
    },
  };
}

export function seatedDriver(helmet: number, suit: number) {
  const m = new MeshData(),
    c = suitColors(suit);
  m.append(racingHelmet(helmet), ([x, y, z]) => [x, 0.77 + y, -0.213 + z]);
  for (const s of [-1, 1]) {
    m.blob(0.17 * s, 0.592, -0.215, 0.094, 0.072, 0.112, c.stripe, 8);
    m.cylinder([0.194 * s, 0.591, -0.24], [0.139 * s, 0.61, -0.478], 0.058, 0.039, 8, c.sleeve);
    m.blob(0.135 * s, 0.63, -0.5, 0.046, 0.055, 0.047, c.glove, 8);
  }
  return m;
}
