// The powerboats, up close (specs/50-vehicle-silhouettes.md#other-vehicles-up-close): hulls drawn
// smoothly through the same lines as the plain ones (`hullLines` in ./boats.ts), with crowned
// decks, curved glass, cushions and engines. The fittings both share are added there.
import { MeshData, shade, type Color, type Vec3 } from '../lowpoly';
import type { BoatSpec } from '../../gameplay/vehicles';
import { helm, hullLines, hulls, sheerAt, type HullOptions } from './boats';
import { BikeKit } from './close-bikes';
import { loft, pod, strut, type Loft } from './close-air';
import { kept, pieces, rounded } from './close-kit';
import { chrome, disc, flat, glassy, lerp, pad, patch, pipe, plus, raise, rim, seam, skinOf, turned, wrap, type P2, type Skin, type Tint } from './close-skin';

const black = 0x232528,
  steel = 0xb4babf,
  cushion = 0xe9e2d0,
  piping = 0xb7a98c,
  teak = 0xa77a4f;
const tinted: [Color, Color] = [0x11191d, 0x313b43];

/** What a boat is drawn in: the right half, mirrored at the end, and what there's one of. */
class Yard {
  readonly half = new MeshData();
  readonly one = new MeshData();
  done() {
    return new MeshData().append(this.half).mirrorX().append(this.one);
  }
}

/** A hull's right half from z0 to z1: its keel, chine, boot top and sheer are corners 0 to 3, then three more across its top or down into its cockpit. */
function hullForm(spec: BoatSpec, o: HullOptions, z0: number, z1: number, top: 'deck' | 'open', crown = 0, count = 26) {
  const { shape, lines, side, beam: [bc, bw, bs] } = hullLines(spec, o);
  const all = Array.from({ length: count + 1 }, (_, i) => shape.bow + (shape.stern - shape.bow) * (i / count) ** 1.35);
  const zs = [z0, ...all.filter((z) => z > z0 + 0.05 && z < z1 - 0.05), z1];
  const h = loft(
    zs.map((z) => {
      const { hb, top: y, yb, chine, water } = lines(z),
        b = bs * hb;
      const outside: P2[] = [[0, yb], [bc * hb, chine], [bw * hb, water], [b, y]];
      if (top === 'deck') {
        const c = crown * Math.min(1, hb / (spec.width / 2));
        return { z, at: [...outside, [b * 0.72, y + c * 0.48], [b * 0.36, y + c * 0.87], [0, y + c]] };
      }
      const w = Math.min(o.open!.wall, hb * 0.5),
        floor = Math.max(chine + 0.03, Math.min(o.open!.floor, y - 0.1));
      return { z, at: [...outside, [b - w, y], [o.beam ? Math.min(b - w, side(z, floor) - 0.03) : b - w, floor], [0, floor]] };
    }),
    { edge: 0.13, every: 99 },
  );
  /** v where the side reaches height y at z. */
  const level = (z: number, y: number) => {
    let [lo, hi] = [0, 3];
    for (let i = 0; i < 24; i++) {
      const v = (lo + hi) / 2;
      if (h.at(z, v)[1] < y) lo = v;
      else hi = v;
    }
    return lo;
  };
  return { ...h, level };
}
type HullForm = ReturnType<typeof hullForm>;

/** Paints a hull's outside in two colors, parted at the height `at(z)`. */
function twoTone(m: MeshData, h: HullForm, at: (z: number) => number, low: Color, high: Color) {
  const v = h.us.map((z) => h.level(z, at(z)));
  for (let i = 1; i < h.us.length; i++) {
    const [a, b] = [h.us[i - 1], h.us[i]];
    if (Math.max(v[i - 1], v[i]) > 1e-3) patch(m, h, [[a, 0], [b, 0], [b, v[i]], [a, v[i - 1]]], low);
    if (Math.min(v[i - 1], v[i]) < 3 - 1e-3) patch(m, h, [[a, v[i - 1]], [b, v[i]], [b, 3], [a, 3]], high);
  }
}
/** A stretch of a hull from corner v0 to v1. */
const strip = (m: MeshData, h: Loft, v0: number, v1: number, tint: Tint) => patch(m, h, [[h.us[0], v0], [h.us[h.us.length - 1], v0], [h.us[h.us.length - 1], v1], [h.us[0], v1]], tint);
/** A hull's end, in two colors parted at height `at`. */
function transom(m: MeshData, h: Loft, z: number, dir: 1 | -1, at: number, low: Color, high: Color) {
  const end = flat([0, 0, z], [1, 0, 0], [0, 1, 0], [0, 0, dir]);
  for (const q of pieces(h.ring(z).map(([x, y]): P2 => [x, y])))
    for (const [part, tint] of [[kept(q, ([, y]) => at - y), low], [kept(q, ([, y]) => y - at), high]] as const) if (part.length > 2) patch(m, end, part, tint);
}
/** A flat wall across the boat at z, from y0, where it reaches out to x0, up to y1 and x1. */
const bulkhead = (m: MeshData, z: number, dir: 1 | -1, x0: number, x1: number, y0: number, y1: number, tint: Tint) => patch(m, flat([0, 0, z], [1, 0, 0], [0, 1, 0], [0, 0, dir]), [[0, y0], [x0, y0], [x1, y1], [0, y1]], tint);

/** Glass that can be looked at from both sides. */
function pane(m: MeshData, skin: Skin, outline: P2[], tint: Tint = glassy) {
  patch(m, skin, outline, tint, { off: 0.003 });
  const back: Skin = { ...skin, at: (u, v, off = 0) => skin.at(u, v, -off), normal: (u, v) => skin.normal(u, v).map((c) => -c) as Vec3 };
  patch(m, back, outline, tint, { off: 0.003 });
}

/** A helm seat facing forward: cushions with bolsters round them on a pedestal. (x, z) is its middle and y the floor. */
function chair(m: MeshData, x: number, y: number, z: number, w: number, tint: Color, base: Color) {
  const h = w / 2;
  pad(m, [x - 0.12, y, z - 0.12], [x + 0.12, y + 0.24, z + 0.14], 0.02, base);
  pad(m, [x - h + 0.05, y + 0.22, z - 0.25], [x + h - 0.05, y + 0.385, z + 0.24], 0.05, tint);
  for (const s of [-1, 1]) pad(m, [x + s * (h - 0.05) - 0.05, y + 0.2, z - 0.2], [x + s * (h - 0.05) + 0.05, y + 0.45, z + 0.26], 0.04, shade(tint, -0.05));
  const lean = ([px, py, pz]: Vec3): Vec3 => [px, py, pz + (py - y - 0.36) * 0.16];
  pad(m, [x - h + 0.04, y + 0.34, z + 0.2], [x + h - 0.04, y + 0.74, z + 0.31], 0.045, tint, lean);
  pad(m, [x - h + 0.08, y + 0.72, z + 0.2], [x + h - 0.08, y + 0.88, z + 0.3], 0.045, shade(tint, -0.04), lean);
}
/** A bench across the boat in `n` cushions, its back toward the stern. */
function bench(m: MeshData, half: number, y: number, z: number, n: number, tint: Color, high = 0.72) {
  const w = (half * 2) / n;
  pad(m, [-half, y, z - 0.24], [half, y + 0.22, z + 0.36], 0.02, shade(tint, -0.25));
  for (let i = 0; i < n; i++) {
    const [a, b] = [-half + i * w + 0.006, -half + (i + 1) * w - 0.006];
    pad(m, [a, y + 0.2, z - 0.28], [b, y + 0.38, z + 0.24], 0.045, tint);
    pad(m, [a, y + 0.34, z + 0.22], [b, y + high, z + 0.36], 0.045, tint);
  }
}
/** A propeller of three broad blades on its hub, turning about z. */
function screw(m: MeshData, x: number, y: number, z: number, r: number) {
  turned(m, [x, y, z - 0.1], [0, 0, 1], [[0, r * 0.34], [0.2, r * 0.3], [0.26, r * 0.12], [0.26, 0]], steel, { sides: 10 });
  for (let i = 0; i < 3; i++) {
    const a = (i * 2 * Math.PI) / 3 + 0.5;
    const p = (t: number, d: number, k: number): Vec3 => [x + Math.cos(a + d) * r * t, y + Math.sin(a + d) * r * t, z + k * 0.06];
    const q = [p(0.28, -0.4, -1), p(0.75, -0.42, -0.9), p(1, -0.05, -0.1), p(0.85, 0.4, 0.8), p(0.28, 0.4, 1)];
    m.polygon(q, chrome);
    m.polygon(q.slice().reverse(), shade(chrome, -0.2));
  }
}
/** A mooring cleat on the deck. */
function cleat(m: MeshData, [x, y, z]: Vec3, long = 0.09) {
  pipe(m, [[x, y + 0.028, z - long], [x, y + 0.034, z], [x, y + 0.028, z + long]], 0.01, chrome, { sides: 6 });
  for (const d of [-0.35, 0.35]) pipe(m, [[x, y - 0.01, z + long * d], [x, y + 0.03, z + long * d]], 0.009, chrome, { sides: 5, caps: false });
}

/** The offshore speedboat (docs/vehicle-references/water/speedboat.png). */
function speedboat(spec: BoatSpec) {
  const y = new Yard(),
    { half, one } = y,
    o = hulls.speedboat(spec),
    { shape, side } = hullLines(spec, o),
    white = spec.trim,
    floor = o.open!.floor;
  const deckAt = (z: number) => sheerAt(spec, shape, z, o.rise);
  const hb = (z: number) => shape.halfBeam(z) * 0.97 - 0.1;
  const [ex, , ez] = spec.eye,
    w0 = -1.35,
    fore = -0.95,
    stern = shape.stern,
    seats = ez + 1.15,
    hatch = seats + 0.4;
  // White below and red above, parting along a line that sweeps down from the bow.
  const parting = (z: number) => {
    const t = (z - shape.bow) / (stern - shape.bow);
    return 0.5 + 0.36 * Math.max(0, 1 - t * 1.7) ** 1.6;
  };
  const bow = hullForm(spec, o, shape.bow, fore, 'deck', 0.12, 30),
    waist = hullForm(spec, o, fore, hatch, 'open'),
    aft = hullForm(spec, o, hatch, stern, 'deck', 0.05);
  for (const h of [bow, waist, aft]) twoTone(half, h, parting, white, spec.paint);
  // The long foredeck, a white stripe widening back down its middle.
  const wide = bow.us.map((z) => {
    const x = 0.17 * Math.min(1, 0.2 + (0.8 * (z - shape.bow)) / 3),
      { hb: b } = hullLines(spec, o).lines(z);
    return 6 - Math.min(1, x / (b * 0.36));
  });
  for (let i = 1; i < bow.us.length; i++) {
    const [a, b] = [bow.us[i - 1], bow.us[i]];
    patch(half, bow, [[a, 3], [b, 3], [b, wide[i]], [a, wide[i - 1]]], spec.paint);
    patch(half, bow, [[a, wide[i - 1]], [b, wide[i]], [b, 6], [a, 6]], white);
  }
  strip(half, waist, 3, 4.13, spec.paint);
  strip(half, waist, 4.13, 5, 0xe6e1d5);
  strip(half, waist, 5, 6, 0xcfc9ba);
  strip(half, aft, 3, 6, spec.paint);
  // Its top follows the foredeck's crown.
  const [bf, df] = [shape.halfBeam(fore), deckAt(fore) - 0.004];
  patch(half, flat([0, 0, fore], [1, 0, 0], [0, 1, 0], [0, 0, 1]), [[0, floor], [side(fore, floor) - 0.03, floor], [hb(fore), df], [bf * 0.72, df + 0.05], [bf * 0.36, df + 0.09], [0, df + 0.1]], 0x3a3d42);
  bulkhead(half, hatch, -1, side(hatch, floor) - 0.03, hb(hatch) + 0.06, floor, deckAt(hatch) + 0.03, spec.paint);
  transom(half, aft, stern, 1, parting(stern), white, spec.paint);
  transom(half, bow, shape.bow, -1, parting(shape.bow), white, spec.paint);
  // Spray strakes along the bottom.
  for (const v of [0.42, 0.72]) raise(half, waist, [[fore, v], [hatch, v], [hatch, v + 0.05], [fore, v + 0.05]], 0.018, white, { bevel: 0.012 });
  for (const v of [0.42, 0.72]) raise(half, aft, [[hatch, v], [stern, v], [stern, v + 0.05], [hatch, v + 0.05]], 0.018, white, { bevel: 0.012 });
  // The windshield: one curved sheet of glass swept back to the gunwales, in a dark frame.
  const high = spec.height - 0.02;
  const foot = (x: number): Vec3 => {
      const z = w0 + 1.8 * x * x;
      return [x * hb(z), deckAt(z) + 0.05, z];
    },
    crest = (x: number): Vec3 => [x * 0.85, high - 0.1 * x * x, w0 + 0.5 + 1.25 * x * x];
  const within = (z: number) => Math.sqrt(Math.min(1, Math.max(0, (z - w0) / 1.8)));
  const xs = Array.from({ length: 11 }, (_, i) => i / 10);
  const glass = skinOf((x, t) => [0, 1, 2].map((i) => lerp(foot(x)[i], crest(x)[i], t) + (i === 1 ? 0.03 * Math.sin(t * Math.PI) : 0)) as Vec3, xs, [0.5], (p) => [p[0], 0.5, -1], [0.3, 0.5]);
  pane(half, glass, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  pipe(half, [...xs.map((x) => glass.at(x, 1)), glass.at(1, 0.5), glass.at(1, 0)], 0.014, black, { sides: 6, caps: false });
  pipe(half, xs.map((x) => plus(foot(x), [0, -0.008, 0])), 0.02, black, { sides: 6, caps: false });
  // The dash with its dials, the wheel and the throttles.
  const wz = ez - 0.85;
  pad(one, [-hb(wz), deckAt(wz) - 0.3, w0 + 0.35], [hb(wz), deckAt(wz) + 0.03, wz + 0.4], 0.05, 0x2a2c30, ([x, py, z]) => [x * within(z) * 0.95, py, z]);
  // The deck outside the glass, where it curves in from the gunwales.
  const ledge = skinOf((s, t) => {
    const z = lerp(fore - 0.04, w0 + 1.8, s);
    const x = lerp(hb(z) * within(z) * 0.94, shape.halfBeam(z) - 0.045, t);
    // Level with the crowned foredeck where they meet, down to the gunwales behind.
    return [x, deckAt(z) + lerp(0.014, 0.006, t) + 0.12 * (1 - s) * (1 - (x / shape.halfBeam(z)) ** 2), z];
  }, [0.2, 0.4, 0.6, 0.8], [0.33, 0.67], [0, 1, 0], [0.5, 0.5]);
  pane(half, ledge, [[0, 0], [1, 0], [1, 1], [0, 1]], spec.paint);
  const dash = flat([ex, deckAt(wz) - 0.08, wz + 0.4], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
  for (const [x, r] of [[-0.2, 0.05], [-0.07, 0.065], [0.09, 0.065], [0.22, 0.05]] as const) {
    rim(one, dash, disc(x, 0, r, 10), 0.01, 0.01, chrome, 0);
    patch(one, dash, disc(x, 0, r, 10), 0x10181c, { off: 0.004 });
    seam(one, dash, [[x, 0], [x + r * 0.5, r * 0.6]], 0.008, 0xe5532d, { off: 0.006 });
  }
  helm(one, ex, 1.26, wz + 0.5);
  pad(one, [ex + 0.26, 1.02, ez - 0.52], [ex + 0.45, 1.12, ez - 0.34], 0.02, black);
  for (const dx of [0.31, 0.4]) {
    pipe(one, [[ex + dx, 1.1, ez - 0.45], [ex + dx, 1.26, ez - 0.4]], 0.012, chrome, { sides: 6 });
    turned(one, [ex + dx, 1.25, ez - 0.4], [0, 1, 0.3], [[0, 0], [0.01, 0.024], [0.04, 0.02], [0.05, 0]], black, { sides: 8 });
  }
  for (const x of [ex, -ex]) chair(one, x, floor, ez, 0.56, cushion, 0x55595d);
  bench(one, hb(seats) - 0.03, floor, seats, 4, cushion, 0.74);
  for (const x of [ex, -ex]) seam(one, flat([x, 0, ez + 0.245], [1, 0, 0], [0, 1, 0], [0, 0, -1]), [[-0.2, floor + 0.5], [0.2, floor + 0.5]], 0.012, piping, { off: 0.03 });
  // The engine hatch, its raised lid parted down the middle, louvers either side.
  const top = deckAt(stern) + 0.04,
    [h0, h1] = [hatch + 0.12, stern - 0.4];
  pad(one, [-0.92, top - 0.05, h0], [0.92, top + 0.1, h1], 0.045, spec.paint);
  const cover = flat([0, top + 0.1, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0]);
  raise(half, cover, rounded([[0.03, h0 + 0.12], [0.42, h0 + 0.12], [0.42, h1 - 0.12], [0.03, h1 - 0.12]], 0.05), 0.03, shade(spec.paint, 0.05), { bevel: 0.02 });
  for (let i = 0; i < 6; i++) raise(half, cover, [[0.52, h0 + 0.3 + i * 0.22], [0.82, h0 + 0.3 + i * 0.22], [0.82, h0 + 0.38 + i * 0.22], [0.52, h0 + 0.38 + i * 0.22]], 0.012, 0x1d1f22, { bevel: 0.006 });
  for (const z of [h0 + 0.05, h1 - 0.05]) turned(half, [0.7, top + 0.098, z], [0, 1, 0], [[0, 0.03], [0.012, 0.026], [0.012, 0]], chrome, { sides: 8 });
  for (const z of [-4.2, -2.2, 3.4, stern - 0.25]) cleat(half, [hb(z) + (z < 0 ? 0.02 : 0.06), deckAt(z) + 0.015, z]);
  // Bow eye, vents along the topsides, and the exhaust tips.
  pipe(one, [[0, 0.72, shape.bow + 0.62], [0, 0.71, shape.bow + 0.5], [0, 0.78, shape.bow + 0.46]], 0.012, chrome, { sides: 6 });
  for (const z of [2.9, 3.35]) raise(half, aft, rounded([[z, aft.level(z, 0.92)], [z + 0.34, aft.level(z, 0.92)], [z + 0.28, aft.level(z, 1.02)], [z - 0.06, aft.level(z, 1.02)]], 0.02), 0.01, 0x1d1f22);
  for (const dx of [0.72, 0.95]) turned(half, [dx, spec.draft + 0.15, stern - 0.02], [0, 0, 1], [[0, 0.07], [0.02, 0.085], [0.11, 0.08], [0.12, 0.072], [0.1, 0.066, 0x111214]], chrome, { sides: 12 });
  // The two sterndrives on their transom plates.
  const tz = stern + 0.24;
  pad(half, [0.13, 0.12, stern - 0.02], [0.47, 0.5, stern + 0.08], 0.03, 0x34393e);
  pad(half, [0.18, 0.2, stern + 0.04], [0.42, 0.44, tz + 0.12], 0.05, 0x2a2c2f);
  strut(half, [0.3, 0.32, tz + 0.02], [0.3, -spec.keel + 0.08, tz + 0.06], [0.44, 0.3], [0.16, 0.07], 0x2a2c2f, 10);
  pad(half, [0.15, 0.065, tz - 0.2], [0.45, 0.095, tz + 0.28], 0.012, 0x2a2c2f);
  strut(half, [0.3, -spec.keel + 0.14, tz + 0.05], [0.3, -spec.keel, tz + 0.08], [0.26, 0.12], [0.03, 0.02], 0x2a2c2f, 6);
  turned(half, [0.3, -spec.keel + 0.14, tz - 0.16], [0, 0, 1], [[0, 0], [0.04, 0.045], [0.14, 0.065], [0.3, 0.062], [0.34, 0.05]], 0x2a2c2f, { sides: 10, soft: true });
  screw(half, 0.3, -spec.keel + 0.14, tz + 0.26, 0.125);
  return y.done();
}

/** A stack of rounded outlines from the middle of the front round to the back: u runs 0 to 1 across the front, to 2 round the corner and to 3 down the side; v counts the levels. */
function drum(levels: readonly { y: number; w: number; bow: number; r: number }[], back: number): Skin {
  return skinOf(
    (u, v) => {
      const i = Math.min(levels.length - 2, Math.max(0, Math.floor(v))),
        [a, b] = [levels[i], levels[i + 1]],
        t = v - i;
      const [y, w, bow, r] = [lerp(a.y, b.y, t), lerp(a.w, b.w, t), lerp(a.bow, b.bow, t), lerp(a.r, b.r, t)];
      if (u <= 1) return [u * (w - r), y, bow];
      if (u >= 2) return [w, y, lerp(bow + r, back, u - 2)];
      const q = ((u - 1) * Math.PI) / 2;
      return [w - r + Math.sin(q) * r, y, bow + r - Math.cos(q) * r];
    },
    [0.5, 1, 1.25, 1.5, 1.75, 2, 2.5],
    levels.map((_, i) => i),
    [1, 0, 0],
    [2.5, 0.5],
  );
}

/** The flybridge cruiser (docs/vehicle-references/water/flybridge.png). */
function yacht(spec: BoatSpec) {
  const y = new Yard(),
    { half, one } = y,
    o = hulls.yacht(spec),
    { shape } = hullLines(spec, o),
    { bow, stern } = shape,
    paint = spec.paint;
  const h = hullForm(spec, o, bow, stern, 'deck', 0.05, 30);
  twoTone(half, h, () => o.boot!, o.bottom, paint);
  strip(half, h, 3, 3.22, paint);
  strip(half, h, 3.22, 6, o.deck);
  transom(half, h, stern, 1, o.boot!, o.bottom, paint);
  transom(half, h, bow, -1, o.boot!, o.bottom, paint);
  // The rubbing strake under the sheer, and a boot stripe over the bottom paint.
  const sheer = h.us.filter((z) => z > bow + 0.05).map((z) => h.at(z, 2.84, 0.012));
  pipe(half, [h.at(bow, 2.84, 0.012), ...sheer], 0.028, 0x8d9398, { sides: 6 });
  for (let i = 1; i < h.us.length; i++) {
    const [a, b] = [h.us[i - 1], h.us[i]];
    const v = [a, b].map((z) => [h.level(z, 0.76), h.level(z, 0.81)]);
    if (a > bow + 0.6) patch(half, h, [[a, v[0][0]], [b, v[1][0]], [b, v[1][1]], [a, v[0][1]]], 0x6d747a, { off: 0.003, layer: 1 });
  }
  // The hull's long windows, their ends raked, in bright frames.
  for (const [z0, z1, bars] of [[-5.0, -3.6, 1], [-3.2, -0.6, 2]]) {
    const at = (z: number, up: number): P2 => [z, h.level(z, up)];
    const slot = rounded([at(z0 + 0.25, 1.28), at(z1, 1.28), at(z1 - 0.25, 1.56), at(z0, 1.56)], 0.04);
    rim(half, h, slot, 0.02, 0.01, 0xc9ced2, 0.004);
    patch(half, h, slot, tinted, { off: 0.005, layer: 1 });
    for (let i = 1; i <= bars; i++) {
      const z = lerp(z0, z1, i / (bars + 1));
      seam(half, h, [at(z + 0.1, 1.29), at(z - 0.02, 1.55)], 0.02, 0x0c1114, { off: 0.008, layer: 2 });
    }
  }
  for (let i = 0; i < 3; i++) seam(half, h, [[3.3, h.level(3.3, 1.5 + i * 0.07)], [4.5, h.level(4.5, 1.5 + i * 0.07)]], 0.03, 0x3a4046, { off: 0.004, layer: 1 });
  // The saloon: rounded at its corners, raked back at the front, a dark band of windows round it.
  const deck = spec.depth + 0.04,
    s1 = 3.0;
  const saloon = drum(([[0, 1.72, -3.4, 0.5], [0.1, 1.71, -3.25, 0.5], [0.64, 1.62, -2.3, 0.5], [1.12, 1.55, -1.6, 0.45], [1.29, 1.5, -1.35, 0.4]] as const).map(([up, w, z, r]) => ({ y: deck + up, w, bow: z, r })), s1);
  const all = (v0: number, v1: number): P2[] => [[0, v0], [3, v0], [3, v1], [0, v1]];
  patch(half, saloon, all(0, 1), paint);
  patch(half, saloon, [[0, 1], [2.9, 1], [2.9, 2], [0, 2]], tinted);
  patch(half, saloon, [[2.9, 1], [3, 1], [3, 2], [2.9, 2]], paint);
  patch(half, saloon, all(2, 4), paint);
  for (const [u, w] of [[0.38, 0.018], [1.5, 0.06], [2.24, 0.012], [2.55, 0.012]]) raise(half, saloon, [[u - w, 1], [u + w, 1], [u + w * 1.2, 2], [u - w * 0.8, 2]], 0.014, paint, { bevel: 0.006 });
  pipe(half, [saloon.at(0.12, 1.02, 0.015), saloon.at(0.26, 1.5, 0.03), saloon.at(0.34, 1.85, 0.015)], 0.012, black, { sides: 5 });
  pipe(half, [saloon.at(0.85, 1.02, 0.015), saloon.at(0.92, 1.5, 0.03), saloon.at(0.98, 1.85, 0.015)], 0.012, black, { sides: 5 });
  patch(half, flat([0, deck + 1.29, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0]), rounded([[0, -1.35], [1.5, -1.35], [1.5, -0.9], [0, -0.9]], 0.38, ([x, z]) => x === 0 || z > -1), paint);
  // Its back: sliding glass doors onto the aft deck.
  const back = flat([0, deck, s1], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
  patch(half, back, [[0, 0], [1.72, 0], [1.62, 0.64], [1.5, 1.29], [0, 1.29]], paint);
  patch(half, back, rounded([[0, 0.02], [1.48, 0.02], [1.44, 0.84], [0, 0.84]], 0.03, ([x]) => x === 0), tinted, { off: 0.01, layer: 1 });
  for (const x of [0.018, 0.72]) raise(half, back, [[x - 0.018, 0.04], [x + 0.018, 0.04], [x + 0.018, 0.85], [x - 0.018, 0.85]], 0.03, 0xc9ced2);
  // A sun pad on the aft deck, low enough to leave the doors in view.
  pad(one, [-0.9, deck - 0.02, 3.75], [0.9, deck + 0.05, 4.75], 0.02, shade(cushion, -0.25));
  for (const x of [-0.45, 0.45]) {
    pad(one, [x - 0.435, deck + 0.03, 3.78], [x + 0.435, deck + 0.11, 4.72], 0.035, cushion);
    pad(one, [x - 0.3, deck + 0.09, 4.46], [x + 0.3, deck + 0.17, 4.68], 0.04, shade(cushion, -0.05));
  }
  // A hatch and the anchor on the foredeck.
  const fd = sheerAt(spec, shape, -4, o.rise) + 0.06;
  pad(one, [-0.36, fd - 0.02, -4.36], [0.36, fd + 0.05, -3.66], 0.03, shade(paint, -0.06));
  pad(one, [-0.28, fd + 0.045, -4.28], [0.28, fd + 0.062, -3.74], 0.008, 0x1d272d);
  pad(one, [-0.09, spec.depth + 0.08, bow + 0.04], [0.09, spec.depth + 0.15, bow + 0.62], 0.02, 0xaab0b5);
  pipe(one, [[0, spec.depth + 0.13, bow + 0.5], [0, spec.depth + 0.1, bow + 0.06], [0, spec.depth - 0.12, bow + 0.13]], 0.03, 0x8a9095, { sides: 6 });
  turned(one, [0, spec.depth + 0.14, bow + 0.85], [0, 1, 0], [[0, 0.09], [0.06, 0.07], [0.12, 0.08], [0.13, 0]], chrome, { sides: 10 });
  for (const z of [-5.2, -1.2, 3.6, stern - 0.3]) cleat(half, [shape.halfBeam(z) - 0.12, sheerAt(spec, shape, z, o.rise) + 0.02, z], 0.13);
  // The bow rail: posts and two lines, meeting round the pulpit.
  const posts = [-1.6, -2.6, -3.6, -4.6, -5.4, -6.1].filter((z) => z > bow + 0.3).map((z): Vec3 => [shape.halfBeam(z) - 0.28, sheerAt(spec, shape, z, o.rise), z]);
  const upTo = (k: number) => [...posts.map(([x, py, z]): Vec3 => [x, py + k, z]), [0.12, spec.depth + o.rise + k, bow + 0.12] as Vec3, [0, spec.depth + o.rise + k, bow + 0.08] as Vec3];
  pipe(half, [[posts[0][0], posts[0][1], posts[0][2] + 0.3], ...upTo(0.34)], 0.018, steel, { sides: 6, caps: false });
  pipe(half, upTo(0.18), 0.01, steel, { sides: 5, caps: false });
  for (const [x, py, z] of posts) pipe(half, [[x, py - 0.02, z], [x, py + 0.34, z]], 0.014, steel, { sides: 5, caps: false });
  // The flybridge: its deck, a coaming round the helm with a smoked wind deflector, and its seats.
  const fly = deck + 1.29;
  pad(one, [-1.56, fly - 0.01, -1.45], [1.56, fly + 0.09, 3.7], 0.045, paint);
  const plan = [[0, -0.4], [1.36, -0.4, 0.5], [1.36, 1.75]] as const;
  const coaming = wrap(plan, [[0, fly + 0.06], [0.03, fly + 0.34, 0.03], [0.1, fly + 0.34, 0.03], [0.11, fly + 0.06]]);
  patch(half, coaming, [[0, 0], [coaming.plan.length, 0], [coaming.plan.length, coaming.section.length], [0, coaming.section.length]], paint);
  patch(half, flat([0, fly, 1.75], [1, 0, 0], [0, 1, 0], [0, 0, 1]), [[1.25, 0.06], [1.36, 0.06], [1.33, 0.34], [1.26, 0.34]], paint);
  const deflector = wrap(plan, [[0.065, fly + 0.33], [0.12, fly + 0.53]]);
  pane(half, deflector, [[0, 0], [deflector.side(0.75), 0], [deflector.side(0.35), deflector.section.length], [0, deflector.section.length]]);
  pad(one, [0.12, fly + 0.08, 0.1], [1.12, fly + 0.46, 0.5], 0.05, shade(paint, -0.04));
  pad(one, [0.2, fly + 0.36, 0.42], [1.04, fly + 0.47, 0.53], 0.02, black);
  turned(one, [0.6, fly + 0.46, 0.55], [0, 0.55, 0.8], [[0, 0.03], [0.05, 0.03], [0.05, 0]], black, { sides: 8 });
  const ring = Array.from({ length: 14 }, (_, i): Vec3 => {
    const a = (i * 2 * Math.PI) / 14;
    return [0.6 + Math.cos(a) * 0.18, fly + 0.49 + Math.sin(a) * 0.15, 0.61 - Math.sin(a) * 0.1];
  });
  pipe(one, ring, 0.014, black, { sides: 5, closed: true });
  for (let i = 0; i < 3; i++) pipe(one, [[0.6, fly + 0.49, 0.61], ring[Math.round((i * 14) / 3) % 14]], 0.009, chrome, { sides: 4 });
  for (const x of [-0.7, 0.6]) chair(one, x, fly + 0.08, 0.98, 0.6, cushion, 0xd8d8d4);
  bench(one, 1.3, fly + 0.08, 2.4, 4, cushion, 0.48);
  pipe(half, [[1.45, fly + 0.36, 1.78], [1.45, fly + 0.46, 1.95], [1.45, fly + 0.46, 3.35], [1.38, fly + 0.46, 3.58], [1.2, fly + 0.46, 3.63], [0, fly + 0.46, 3.63]], 0.02, steel, { sides: 6, caps: false });
  for (const [x, z] of [[1.45, 2.0], [1.45, 2.7], [1.44, 3.4], [0.9, 3.63], [0.3, 3.63]]) pipe(half, [[x, fly + 0.07, z], [x, fly + 0.46, z]], 0.014, steel, { sides: 5, caps: false });
  // The hardtop on its raked legs, the radar and an aerial.
  const roof = 4.0;
  const canopy = new MeshData();
  pad(canopy, [-1.3, roof - 0.05, 1.3], [1.3, roof + 0.08, 3.6], 0.05, paint, ([x, py, z]) => [x * (1 - 0.06 * Math.max(0, 2 - z)), py - 0.03 * (x / 1.3) ** 2, z]);
  one.append(canopy);
  const inboard = (dy: number) => 1.24 - (dy / (roof - fly)) * 0.14;
  const leg: Skin = flat([0, 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0]);
  const slab = rounded([[3.12, 0.05], [3.66, 0.05], [3.3, roof - fly - 0.02], [2.7, roof - fly - 0.02]], 0.03);
  for (const s of [-1, 1]) patch(half, { ...leg, at: (z, dy, off = 0) => [inboard(dy) + s * (0.05 + off), fly + dy, z], normal: () => [s, 0, 0] }, slab, paint);
  for (let i = 0; i < slab.length; i++) {
    const [a, b] = [slab[i], slab[(i + 1) % slab.length]];
    const at = ([z, dy]: P2, s: number): Vec3 => [inboard(dy) + s * 0.05, fly + dy, z];
    half.polygon([at(a, -1), at(a, 1), at(b, 1), at(b, -1)], paint);
  }
  turned(one, [0, roof + 0.05, 2.95], [0, 1, 0], [[0, 0.17], [0.1, 0.13], [0.12, 0.27], [0.18, 0.3], [0.38, 0.29], [0.46, 0.22], [0.49, 0.1], [0.5, 0]], 0xeeeeec, { sides: 16, soft: false });
  pipe(one, [[-0.3, roof + 0.04, 3.2], [-0.3, spec.height, 3.2]], 0.014, steel, { sides: 5 });
  turned(one, [-0.3, roof + 0.04, 3.2], [0, 1, 0], [[0, 0.04], [0.08, 0.025], [0.1, 0]], steel, { sides: 8 });
  // The swim platform.
  pad(one, [-1.82, spec.draft + 0.08, stern - 0.05], [1.82, spec.draft + 0.19, stern + 0.9], 0.04, paint);
  pad(one, [-1.74, spec.draft + 0.18, stern + 0.02], [1.74, spec.draft + 0.212, stern + 0.84], 0.008, teak);
  for (const x of [0.75]) {
    pipe(half, [[x, 0.1, stern - 0.7], [x, -0.02, stern - 0.1]], 0.03, steel, { sides: 6 });
    screw(half, x, -0.07, stern - 0.02, 0.2);
  }
  return y.done();
}

/** The bowrider, and the Sea Pickle built on the same hull with a closed foredeck for its gun (docs/vehicle-references/water/bowrider.png, sea-pickle.png). */
function bowrider(spec: BoatSpec) {
  const y = new Yard(),
    { half, one } = y,
    o = hulls.runabout(spec),
    { shape, side } = hullLines(spec, o),
    { bow, stern } = shape,
    armed = Boolean(spec.turret),
    floor = o.open!.floor;
  const seat = armed ? 0x5d6062 : cushion,
    accent = armed ? 0x3f4244 : spec.trim,
    w0 = -1.75;
  const deckAt = (z: number) => sheerAt(spec, shape, z, o.rise);
  const hb = (z: number) => shape.halfBeam(z) - 0.09;
  const open = hullForm(spec, o, armed ? w0 + 0.05 : bow, stern, 'open', 0, 30),
    parts = armed ? [hullForm(spec, o, bow, w0 + 0.05, 'deck', 0.06, 34), open] : [open];
  for (const h of parts) twoTone(half, h, () => o.boot!, o.bottom, o.topsides);
  if (armed) {
    strip(half, parts[0], 3, 6, spec.paint);
    bulkhead(half, w0 + 0.05, 1, side(w0, floor) - 0.03, hb(w0), floor, deckAt(w0) + 0.04, shade(spec.paint, -0.2));
  }
  strip(half, open, 3, 4.13, o.deck);
  strip(half, open, 4.13, 5, shade(o.deck, -0.04));
  strip(half, open, 5, 6, armed ? shade(spec.paint, -0.3) : 0xc9c3b4);
  transom(half, open, stern, 1, o.boot!, o.bottom, o.topsides);
  transom(half, parts[0], bow, -1, o.boot!, o.bottom, o.topsides);
  // The rub rail round the gunwale, and a stripe over the boot top.
  for (const h of parts) {
    const inside = h.us.map((z) => h.at(z, 3, 0.006));
    pipe(half, inside, 0.03, armed ? shade(spec.paint, -0.25) : 0x565f66, { sides: 7 });
  }
  if (!armed)
    for (let i = 1; i < open.us.length; i++) {
      const [a, b] = [open.us[i - 1], open.us[i]];
      if (a < bow + 0.5) continue;
      const v = [a, b].map((z) => [0.66, 0.7].map((up) => open.level(z, up)));
      patch(half, open, [[a, v[0][0]], [b, v[1][0]], [b, v[1][1]], [a, v[0][1]]], spec.trim, { off: 0.003, layer: 1 });
    }
  // The windshield: framed panes round the consoles, with a walk-through in the middle.
  const high = spec.height - 0.03;
  const foot = (x: number): Vec3 => {
    const z = w0 + 0.5 * x * x;
    return [x * 0.91, deckAt(z) + 0.02, z];
  };
  const crest = (x: number): Vec3 => [x * 0.78, high - 0.06 * x, -1.05 + 0.22 * x * x];
  const glass = skinOf((x, t) => [0, 1, 2].map((i) => lerp(foot(x)[i], crest(x)[i], t)) as Vec3, [0.24, 0.43, 0.62, 0.81], [], (p) => [p[0], 0.6, -1], [0.4, 0.5]);
  const rail = (points: Vec3[], r = 0.017) => pipe(half, points, r, black, { sides: 6 });
  for (const [x0, x1] of [[0, 0.24], [0.24, 0.62], [0.62, 1]]) {
    if (armed && !x0) continue;
    pane(half, glass, [[x0, 0], [x1, 0], [x1, 1], [x0, 1]]);
    if (x0) rail([foot(x0), crest(x0)]);
  }
  const xs = [...(armed ? [] : [0]), 0.24, 0.43, 0.62, 0.81, 1];
  rail(xs.map(crest));
  rail(xs.map(foot), 0.014);
  const zb = -0.05,
    behind: Vec3 = [hb(zb) + 0.03, deckAt(zb) + 0.02, zb],
    peak: Vec3 = [hb(zb) - 0.12, high - 0.24, zb - 0.2];
  const wing = skinOf((s, t) => [0, 1, 2].map((i) => lerp(lerp(foot(1)[i], behind[i], s), lerp(crest(1)[i], peak[i], s), t)) as Vec3, [0.5], [], [1, 0.3, 0], [0.5, 0.5]);
  pane(half, wing, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  rail([foot(1), crest(1), peak, behind]);
  rail([foot(1), behind], 0.014);
  // The consoles, the wheel, dials and throttle.
  const console = shade(spec.paint, -0.05);
  pad(half, [0.28, floor, -1.0], [0.92, floor + 0.62, -0.26], 0.05, console);
  pad(half, [0.31, floor + 0.55, -0.72], [0.89, floor + 0.66, -0.24], 0.035, black);
  const dash = flat([0.55, floor + 0.55, -0.262], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
  for (const x of [-0.17, 0, 0.17]) {
    rim(one, dash, disc(x, 0.0, 0.045, 10), 0.009, 0.01, chrome, 0);
    patch(one, dash, disc(x, 0.0, 0.045, 10), 0x10181c, { off: 0.004 });
  }
  helm(one, 0.55, 1.08, -0.12);
  pad(one, [0.8, 0.9, -0.33], [0.9, 1.0, -0.2], 0.015, black);
  pipe(one, [[0.85, 0.98, -0.26], [0.85, 1.13, -0.19]], 0.012, chrome, { sides: 6 });
  turned(one, [0.85, 1.12, -0.195], [0, 1, 0.4], [[0, 0], [0.01, 0.025], [0.04, 0.022], [0.05, 0]], black, { sides: 8 });
  chair(half, 0.55, floor, 0.6, 0.54, seat, armed ? 0x3d4043 : 0x8b9196);
  const rear = stern - 0.5;
  bench(one, hb(rear) - 0.04, floor, rear, 3, seat, 0.74);
  if (!armed) {
    pad(one, [-(hb(rear) - 0.1), floor + 0.5, rear + 0.21], [hb(rear) - 0.1, floor + 0.62, rear + 0.226], 0.004, 0xb7804d);
    seam(half, flat([0.55, 0, 0.8], [1, 0, 0], [0, 1, 0], [0, 0, -1]), [[-0.18, floor + 0.66], [0.18, floor + 0.66]], 0.05, 0xb7804d, { off: 0.045 });
    // Cushions round the open bow, kept inside the hull's sides where they narrow.
    for (const z of [-2.45, -1.95]) {
      const inner = Math.min(side(z - 0.26, floor + 0.02), side(z + 0.26, floor + 0.02)) - 0.04;
      pad(half, [inner - 0.4, floor, z - 0.25], [inner, floor + 0.38, z + 0.25], 0.045, seat);
      const against = Math.min(hb(z - 0.26), side(z - 0.26, floor + 0.38)) - 0.06;
      pad(half, [against - 0.05, floor + 0.32, z - 0.25], [against + 0.045, floor + 0.62, z + 0.25], 0.035, seat);
    }
  }
  for (const z of armed ? [-2.9, -2.0] : [-2.7]) {
    const x = shape.halfBeam(z) - (armed ? 0.2 : 0.06);
    pipe(half, [[x, deckAt(z) + 0.01, z - 0.2], [x, deckAt(z) + 0.085, z - 0.15], [x, deckAt(z) + 0.085, z + 0.15], [x, deckAt(z) + 0.01, z + 0.2]], 0.013, armed ? black : chrome, { sides: 6 });
  }
  for (const z of [0.2, stern - 0.2]) cleat(half, [shape.halfBeam(z) - 0.055, deckAt(z) + 0.012, z]);
  pipe(one, [[0, 0.62, bow + 0.4], [0, 0.6, bow + 0.28], [0, 0.68, bow + 0.26]], 0.012, chrome, { sides: 6 });
  // The outboard: a rounded cowling with its stripe, the leg, the anti-ventilation plate and the propeller.
  const tz = stern + 0.3,
    d = spec.depth;
  const cowl = new MeshData();
  const wide = armed ? 0.3 : 0.24;
  const kit = new BikeKit({ fa: 0, trim: cowl, one });
  const hood = kit.form(cowl, [
    { z: tz - 0.34, y0: d - 0.3, y1: d + 0.12, w: wide * 0.6 }, { z: tz - 0.24, y0: d - 0.36, y1: d + 0.2, w: wide * 0.96 }, { z: tz, y0: d - 0.38, y1: d + 0.225, w: wide }, { z: tz + 0.2, y0: d - 0.36, y1: d + 0.17, w: wide * 0.94 }, { z: tz + 0.33, y0: d - 0.28, y1: d + 0.05, w: wide * 0.62 },
  ].map((q) => ({ ...q, top: 3.6, bottom: 3.6 })), 0x26282b, { every: 0.1, around: 14 });
  patch(cowl, hood, hood.line([[tz - 0.26, d - 0.06], [tz + 0.26, d - 0.06], [tz + 0.26, d + 0.0], [tz - 0.26, d + 0.0]], 0.12), accent, { off: 0.003, layer: 1 });
  half.append(cowl);
  pad(one, [-0.14, d - 0.5, stern - 0.03], [0.14, d - 0.1, tz - 0.2], 0.03, 0x34383c);
  strut(one, [0, d - 0.34, tz - 0.02], [0, 0.02, tz + 0.02], [0.5, 0.34], [0.24, 0.12], 0x2a2c2f, 10);
  pad(one, [-0.18, 0.035, tz - 0.22], [0.18, 0.062, tz + 0.24], 0.01, 0x2a2c2f);
  strut(one, [0, 0.05, tz + 0.01], [0, -spec.keel, tz + 0.06], [0.32, 0.12], [0.1, 0.03], 0x2a2c2f, 8);
  turned(one, [0, -spec.keel + 0.14, tz - 0.17], [0, 0, 1], [[0, 0], [0.04, 0.04], [0.13, 0.062], [0.3, 0.058], [0.34, 0.045]], 0x2a2c2f, { sides: 10, soft: true });
  screw(one, 0, -spec.keel + 0.14, tz + 0.24, 0.16);
  return y.done();
}

/** The jet ski (docs/vehicle-references/water/jet-ski.png). */
function jetski(spec: BoatSpec) {
  const y = new Yard(),
    { half, one } = y,
    o = hulls.jetski(spec),
    { shape } = hullLines(spec, o),
    { bow, stern } = shape,
    paint = spec.paint;
  const b = new BikeKit({ fa: 0, trim: half, one });
  const dark = 0x2a2c30;
  const h = hullForm(spec, o, bow, stern, 'deck', 0.02, 22);
  twoTone(half, h, () => o.boot!, o.bottom, dark);
  strip(half, h, 3, 6, dark);
  transom(half, h, stern, 1, o.boot!, o.bottom, dark);
  transom(half, h, bow, -1, o.boot!, o.bottom, dark);
  // The rubber bumper round its widest line.
  pipe(half, h.us.map((z) => h.at(z, 2.6, 0.004)), 0.032, 0x141518, { sides: 7 });
  // The hood in the paint, its flanks sweeping back into a rail along each side.
  const hood = b.form(half, [
    { z: -2.0, y0: 0.5, y1: 0.56, w: 0.06 }, { z: -1.82, y0: 0.49, y1: 0.68, w: 0.26 }, { z: -1.55, y0: 0.49, y1: 0.79, w: 0.42 }, { z: -1.2, y0: 0.49, y1: 0.885, w: 0.5 }, { z: -0.92, y0: 0.49, y1: 0.95, w: 0.49 }, { z: -0.72, y0: 0.5, y1: 0.93, w: 0.44 }, { z: -0.58, y0: 0.52, y1: 0.82, w: 0.36 },
  ].map((q) => ({ ...q, top: 2.1, bottom: 5, mid: 0.2 })), [shade(paint, -0.04), shade(paint, 0.04)], { every: 0.1, around: 16, ends: dark });
  pod(half, [{ z: -1.0, y0: 0.52, y1: 0.7, w: 0.07 }, { z: -0.6, y0: 0.52, y1: 0.75, w: 0.1 }, { z: 0.0, y0: 0.52, y1: 0.665, w: 0.1 }, { z: 0.45, y0: 0.52, y1: 0.69, w: 0.1 }, { z: 0.75, y0: 0.52, y1: 0.655, w: 0.085 }, { z: 0.95, y0: 0.53, y1: 0.58, w: 0.04 }].map((q) => ({ ...q, top: 2.4, bottom: 4 })), 0.42, paint, { around: 10, every: 0.16 });
  // A black dart up the middle of the nose, and a crease along each flank.
  raise(half, hood, hood.line([[-1.52, 0.62], [-0.95, 0.66], [-0.9, 0.7], [-1.45, 0.66]], 0.12), 0.006, dark, { bevel: 0.004 });
  // The smoked visor, wrapped round in front of the bars.
  b.sheet(one, [[-1.64, 0.79, 0.13], [-1.5, 0.87, 0.27], [-1.3, 0.965, 0.29], [-1.12, 1.04, 0.22], [-1.04, 1.07, 0.12]], { droop: 0.09, thick: 0.008, tint: { bottom: 0x1b3443, top: 0x3f6b7c }, across: 8 });
  // The black console the rider sits astride, up into the riser for the bars.
  b.form(half, [{ z: -1.0, y0: 0.7, y1: 0.93, w: 0.2 }, { z: -0.8, y0: 0.6, y1: 1.0, w: 0.22 }, { z: -0.58, y0: 0.55, y1: 0.93, w: 0.2 }, { z: -0.4, y0: 0.54, y1: 0.76, w: 0.2 }, { z: 0.3, y0: 0.54, y1: 0.74, w: 0.22 }, { z: 0.7, y0: 0.54, y1: 0.78, w: 0.22 }, { z: 0.86, y0: 0.54, y1: 0.7, w: 0.19 }].map((q) => ({ ...q, top: 3, bottom: 5 })), dark, { every: 0.12 });
  strut(one, [0, 0.9, -0.84], [0, 1.08, -0.66], [0.2, 0.15], [0.17, 0.14], black, 12);
  pad(one, [-0.1, 1.05, -0.76], [0.1, 1.13, -0.58], 0.03, black);
  patch(one, flat([0, 1.131, -0.66], [1, 0, 0], [0, 0, 1], [0, 1, 0]), [[-0.05, -0.05], [0.05, -0.05], [0.05, 0.03], [-0.05, 0.03]], 0x4d6975, { layer: 1 });
  b.bars([[0, 1.075, -0.66], [0.12, 1.075, -0.66], [0.26, 1.07, -0.65], [0.46, 1.055, -0.62]], 0.14, 0.018);
  // The saddle in two steps, its seams, and a grab rail behind.
  const saddle = b.form(half, [
    { z: -0.56, y0: 0.7, y1: 0.8, w: 0.1 }, { z: -0.42, y0: 0.66, y1: 0.835, w: 0.17 }, { z: -0.1, y0: 0.66, y1: 0.845, w: 0.235 }, { z: 0.24, y0: 0.66, y1: 0.86, w: 0.245 }, { z: 0.34, y0: 0.66, y1: 0.915, w: 0.24 },
    { z: 0.6, y0: 0.66, y1: 0.93, w: 0.235 }, { z: 0.76, y0: 0.68, y1: 0.955, w: 0.2 }, { z: 0.84, y0: 0.72, y1: 0.91, w: 0.14 },
  ].map((q) => ({ ...q, top: 3, bottom: 3 })), 0x25272a, { every: 0.09 });
  for (const z of [-0.12, 0.27, 0.58]) seam(half, saddle, [[z, 0.12], [z, saddle.crown]], 0.012, 0x4b4f54, { off: 0.003, layer: 1 });
  pipe(half, [[0.2, 0.7, 0.76], [0.24, 0.82, 0.86], [0.2, 0.86, 0.93], [0.08, 0.87, 0.95], [0, 0.87, 0.95]], 0.016, black, { sides: 7, caps: false });
  // Mirrors on the hood's shoulders.
  pod(half, [{ z: -1.12, y0: 0.8, y1: 0.83, w: 0.02 }, { z: -1.05, y0: 0.778, y1: 0.858, w: 0.066 }, { z: -0.95, y0: 0.775, y1: 0.866, w: 0.075 }], 0.3, black, { around: 8, every: 0.06, caps: 0x7c8d99 });
  strut(half, [0.24, 0.8, -1.0], [0.29, 0.8, -1.0], [0.06, 0.05], [0.03, 0.03], black, 6);
  // Ribbed mats in the footwells and on the platform behind.
  const mat = flat([0, 0.572, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0]);
  for (let i = 0; i < 6; i++) raise(half, mat, [[0.05 + i * 0.075, 0.98], [0.085 + i * 0.075, 0.98], [0.085 + i * 0.075, stern - 0.07], [0.05 + i * 0.075, stern - 0.07]], 0.008, 0x43474c, { bevel: 0.004 });
  for (let i = 0; i < 8; i++) patch(half, mat, [[0.24, -0.4 + i * 0.12], [0.33, -0.4 + i * 0.12], [0.33, -0.34 + i * 0.12], [0.24, -0.34 + i * 0.12]], 0x43474c, { layer: 1 });
  // The jet's nozzle in its tunnel, and the step under it.
  turned(one, [0, 0.27, stern - 0.02], [0, 0, 1], [[0, 0.17], [0.03, 0.17], [0.03, 0.12], [0.08, 0.115], [0.17, 0.095], [0.17, 0.075], [0.06, 0.07, 0x0e0f10], [0.06, 0]], 0x34373b, { sides: 16 });
  for (const x of [0.36]) pad(half, [x - 0.07, 0.36, stern - 0.01], [x + 0.07, 0.43, stern + 0.03], 0.012, 0x15171a);
  return y.done();
}

const builders: Partial<Record<BoatSpec['style'], (spec: BoatSpec) => MeshData>> = { speedboat, yacht, runabout: bowrider, jetski };

/** A powerboat's detailed body, or null if it has none (the sloop keeps its plain one). */
export const closeBoat = (spec: BoatSpec) => builders[spec.style]?.(spec) ?? null;
