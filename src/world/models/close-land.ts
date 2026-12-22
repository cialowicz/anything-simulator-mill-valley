// The close-up bodies of the Humvee, the snowplow and the farm tractor
// (specs/50-vehicle-silhouettes.md#other-vehicles-up-close), each fitted over its plain model in
// ./armor.ts.
import { shade } from '../lowpoly';
import { curve, face, rounded } from './close-kit';
import { amber, chassis, clear, dome, halfGlass, housing, rail, red, Shop, steelWheel, tread } from './close-shop';
import { archway, band, chrome, coat, disc, flat, gasket, glaze, hoodTop, lerp, lid, louvers, MeshData, pad, patch, pipe, plus, raise, recess, rect, rim, round, seam, shadow, skinOf, turned, wheelhouse, wrap, type Color, type P2, type Skin, type Vec3 } from './close-skin';
import type { VehicleModel } from './types';

const clamp = (v: number) => Math.max(0, Math.min(1, v));
/** A skin moved out from its own surface. */
const lifted = (s: Skin, by: number): Skin => ({ ...s, at: (u, v, off = 0) => s.at(u, v, off + by) });
/** A straight stroke `wide` across from a to b. */
const stroke = (a: P2, b: P2, wide: number): P2[] => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]),
    [x, y] = [((a[1] - b[1]) / l) * (wide / 2), ((b[0] - a[0]) / l) * (wide / 2)];
  return [[a[0] - x, a[1] - y], [b[0] - x, b[1] - y], [b[0] + x, b[1] + y], [a[0] + x, a[1] + y]];
};
/** A round lamp standing out of a skin: its bezel, its lens and what it lights. */
function lamp(m: MeshData, skin: Skin, u: number, v: number, r: number, tint: Color, bezel: Color, out = 0.035) {
  const n = skin.normal(u, v);
  turned(m, skin.at(u, v, -0.004), n, [[0, r * 1.2], [out * 0.7, r * 1.2], [out * 0.8, r * 1.05]], bezel, { sides: 16 });
  turned(m, skin.at(u, v, 0), n, [[out * 0.55, r * 1.05], [out * 0.8, r * 0.75, shade(tint, 0.06)], [out, r * 0.35, shade(tint, 0.14)], [out * 1.03, 0, shade(tint, 0.2)]], tint, { sides: 16, soft: true });
}

/** The Humvee: a wide flat hood falling to a slotted grille, a cab leaning in all round, X-braced doors, and the gun in its shield. */
export function humvee(k: Shop): VehicleModel {
  const { spec, paint, fa, ra, nose, back, trim, skin, one, skinOne } = k;
  const W = spec.width / 2,
    dark = 0x222527,
    deep = shade(paint, -0.22),
    pale = shade(paint, 0.08);
  const face0 = nose + 0.085,
    tail = back - 0.07,
    low = 0.62,
    belt = 1.41,
    screen = -1.25,
    deck = 1.33,
    roof = spec.height;
  const coated = coat(paint, 0.4, 2);

  // The lower body: one wall round it, its hood end falling to the nose, over angular wheel openings.
  const drop = 0.21,
    fall = (z: number) => drop * clamp((screen - z) / (screen - face0));
  const body = wrap([[0, face0], [W - 0.01, face0, 0.09], [W - 0.01, tail, 0.07], [0, tail]], [[0, low], [0, belt, 0.05], [0.05, belt]], {
    warp: ([x, y, z]) => [x, y - fall(z) * clamp((y - 0.95) / (belt - 0.95)), z],
    steps: 3,
  });
  body.us.push(body.side(screen));
  /** v where the wall stands at height y at the nose. */
  const N = (y: number) => body.up(y < 0.95 ? y : 0.95 + ((y - 0.95) * (belt - 0.95)) / (belt - 0.95 - drop)),
    Y = body.up,
    Z = body.side;
  const opening = (z: number): P2[] => [[Z(z - 0.62), Y(low)], [Z(z + 0.62), Y(low)], [Z(z + 0.58), Y(0.94)], [Z(z + 0.4), Y(1.13)], [Z(z - 0.4), Y(1.13)], [Z(z - 0.58), Y(0.94)]];
  const grille = rect(-0.44, N(0.82), 0.44, N(1.1));
  patch(skin, body, rect(0, 0, body.plan.length, body.section.length), coated, { holes: [grille, opening(fa), opening(ra)] });
  hoodTop(skin, body, Z(screen + 0.06), coated);
  lid(skin, [[0, belt, screen], [W - 0.06, belt, screen], [W - 0.06, belt, tail - 0.1], [W - 0.1, belt, tail - 0.055], [0, belt, tail - 0.055]], 1, coated);
  for (const z of [fa, ra]) {
    housing(trim, 0.6, W - 0.012, [[z - 0.62, low], [z - 0.58, 0.94], [z - 0.4, 1.13], [z + 0.4, 1.13], [z + 0.58, 0.94], [z + 0.62, low]]);
    // A lip turned out round the opening.
    const [a, b] = [opening(z), [[Z(z - 0.665), Y(low)], [Z(z + 0.665), Y(low)], [Z(z + 0.62), Y(0.965)], [Z(z + 0.42), Y(1.175)], [Z(z - 0.42), Y(1.175)], [Z(z - 0.62), Y(0.965)]] as P2[]];
    const line = (o: P2[]) => [...o.slice(1), o[0]];
    band(trim, body, line(b), 0, line(a), 0.018, deep, 'out', 0, false);
    band(trim, body, line(a), 0.018, line(a), -0.02, deep, 'in', 0, false);
  }

  // The hood: a raised panel with its vent and lines, latches, and lifting eyes.
  const slope = drop / (screen - face0);
  const top = flat([0, belt - drop, face0], [1, 0, 0], [0, slope, 1], [0, 1, -slope]);
  raise(skinOne, top, [[-0.5, 0.1], [0.5, 0.1], [0.72, 1.12], [-0.72, 1.12]], 0.035, coated, { bevel: 0.035 });
  const panel = lifted(top, 0.036);
  patch(one, panel, rect(-0.34, 0.5, 0.34, 0.86), dark, { off: 0.001, layer: 1 });
  louvers(one, lifted(panel, 0.022), [-0.33, 0.51, 0.33, 0.85], 6, 0.02, deep);
  rim(one, panel, rect(-0.34, 0.5, 0.34, 0.86), 0.025, 0.018, paint, 0);
  for (const [a, b] of [[[0.86, 0.12], [0.86, 1.16]], [[0.02, 0.06], [0.86, 0.12]]] as [P2, P2][]) seam(trim, top, [a, b], 0.012, deep);
  for (const v of [0.3, 0.86]) {
    raise(trim, top, rect(0.8, v, 0.92, v + 0.05), 0.02, dark);
    pipe(trim, [top.at(0.98, v + 0.1, 0), top.at(0.98, v + 0.1, 0.05), top.at(0.98, v + 0.17, 0.05), top.at(0.98, v + 0.17, 0)], 0.011, dark, { sides: 5, caps: false });
  }

  // The face: seven slots, round headlamps, turn signals at the corners, and the guard over them.
  recess(one, body, grille, 0.05, shadow);
  for (let i = 0; i <= 7; i++) raise(one, body, rect(-0.44 + i * 0.1186, N(0.82), -0.39 + i * 0.1186, N(1.1)), 0.012, paint, { bevel: 0.01, from: -0.05 });
  lamp(trim, body, 0.58, N(0.98), 0.095, 0xe9eef0, dark, 0.04);
  k.headlit(body, disc(0.58, N(0.98), 0.1, 14), 0.045);
  k.lens(body, round(0.8, N(0.92), 0.98, N(1.05), 0.02), amber, dark, 0.028);
  const g = nose + 0.024;
  pipe(one, [[-0.8, 0.56, g + 0.08], [-0.8, 0.7, g], [-0.8, 1.1, g], [-0.74, 1.16, g], [0.74, 1.16, g], [0.8, 1.1, g], [0.8, 0.7, g], [0.8, 0.56, g + 0.08]], 0.022, dark, { sides: 7 });
  pipe(one, [[-0.8, 0.76, g], [0.8, 0.76, g]], 0.016, dark, { sides: 6, caps: false });
  for (const x of [0.46, 0.7]) pipe(trim, [[x, 0.6, g + 0.05], [x, 0.72, g], [x, 1.16, g]], 0.015, dark, { sides: 6, caps: false });
  // The bumper with its winch plate, hook and shackles.
  pad(one, [-1.02, 0.42, nose + 0.002], [1.02, 0.6, nose + 0.2], 0.03, [0x1a1c1e, 0x33373a]);
  pad(trim, [0.6, 0.44, nose + 0.16], [0.7, 0.58, nose + 0.5], 0.01, dark);
  pad(one, [-0.13, 0.45, nose], [0.13, 0.57, nose + 0.03], 0.01, 0x44494c);
  for (const y of [0.485, 0.53]) pipe(one, [[-0.1, y, nose + 0.002], [0.1, y, nose + 0.002]], 0.006, shadow, { sides: 5 });
  const shackle = (x: number, y: number, z: number, out: number) => {
    const ring = Array.from({ length: 8 }, (_, i): Vec3 => [x, y - 0.045 + Math.cos((i * Math.PI) / 4) * 0.045, z + out * (0.035 + Math.sin((i * Math.PI) / 4) * 0.03)]);
    pipe(trim, ring, 0.013, 0x565b5e, { sides: 5, closed: true });
  };
  shackle(0.46, 0.56, nose + 0.01, 1);

  // The doors: shut lines, a pressed X in each, handles and hinges; and the filler and tie-downs behind.
  for (const [a, b] of [[-1.02, -0.06], [-0.02, 0.86]]) {
    seam(trim, body, rounded([[Z(a), Y(0.67)], [Z(b), Y(0.67)], [Z(b), Y(belt - 0.03)], [Z(a), Y(belt - 0.03)]], 0.05), 0.016, deep, { closed: true });
    const [u0, u1, v0, v1] = [Z(a + 0.12), Z(b - 0.12), Y(0.75), Y(1.24)];
    for (const [p, q] of [[[u0, v0], [u1, v1]], [[u0, v1], [u1, v0]]] as [P2, P2][]) raise(trim, body, stroke(p, q, 0.05), 0.014, pale, { bevel: 0.012 });
    raise(trim, body, rounded([[(u0 + u1) / 2 - 0.09, (v0 + v1) / 2 - 0.05], [(u0 + u1) / 2 + 0.09, (v0 + v1) / 2 - 0.05], [(u0 + u1) / 2 + 0.09, (v0 + v1) / 2 + 0.05], [(u0 + u1) / 2 - 0.09, (v0 + v1) / 2 + 0.05]], 0.02), 0.016, pale);
    raise(trim, body, round(Z(b - 0.13), Y(1.29), Z(b - 0.03), Y(1.33), 0.012), 0.03, dark);
    for (const y of [0.8, 1.2]) raise(trim, body, rect(Z(a - 0.02), Y(y), Z(a + 0.05), Y(y + 0.05)), 0.014, deep);
  }
  pad(trim, [W - 0.2, 0.55, fa + 0.64], [W + 0.0, 0.62, ra - 0.64], 0.02, dark);
  turned(trim, body.at(Z(2.02), Y(1.26)), [1, 0, 0], [[0, 0.055], [0.01, 0.055], [0.014, 0.04], [0.014, 0]], dark, { sides: 14 });

  // The tail: a tailgate with its own X, round lamps, markers, the bumper and its pintle.
  const B = body.back;
  const gate = [B(0.7), B(-0.7)];
  seam(one, body, rounded([[gate[0], Y(0.74)], [gate[1], Y(0.74)], [gate[1], Y(1.36)], [gate[0], Y(1.36)]], 0.05), 0.016, deep, { closed: true });
  raise(one, body, rounded([[B(0.6), Y(0.82)], [B(-0.6), Y(0.82)], [B(-0.6), Y(1.28)], [B(0.6), Y(1.28)]], 0.06), 0.014, paint);
  for (const [p, q] of [[[B(0.52), Y(0.88)], [B(-0.52), Y(1.22)]], [[B(0.52), Y(1.22)], [B(-0.52), Y(0.88)]]] as [P2, P2][]) raise(one, body, stroke(p, q, 0.045), 0.024, pale, { from: 0.012, bevel: 0.01 });
  lamp(trim, body, B(0.88), Y(1.08), 0.08, red, dark);
  k.taillit(body, disc(B(0.88), Y(1.08), 0.085, 14), 0.04);
  k.lens(body, round(B(0.93), Y(0.86), B(0.83), Y(0.93), 0.015), amber, dark, 0.02);
  for (const x of [0.62]) raise(trim, body, rect(B(x + 0.05), Y(1.31), B(x - 0.05), Y(1.36)), 0.03, dark);
  pad(one, [-1.04, 0.5, back - 0.2], [1.04, 0.7, back - 0.002], 0.03, [0x1a1c1e, 0x33373a]);
  turned(one, [0, 0.6, back - 0.03], [0, 0, 1], [[0, 0.07], [0.026, 0.07], [0.028, 0.03]], 0x565b5e, { sides: 12 });
  shackle(0.55, 0.62, back - 0.01, -1);
  // The cargo deck: ribs and tie-downs.
  const bed = flat([0, belt, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0]);
  for (const x of [0.02, 0.36, 0.7]) raise(x > 0.1 ? trim : one, bed, x > 0.1 ? rect(x - 0.03, deck + 0.1, x + 0.03, tail - 0.1) : rect(-0.03, deck + 0.1, 0.03, tail - 0.1), 0.012, paint, { bevel: 0.01 });
  seam(trim, bed, [[1.0, deck + 0.06], [1.0, tail - 0.08], [0, tail - 0.08]], 0.014, deep);

  // The cab: its sides lean in, its windshield stands nearly upright, its back slopes to the deck.
  const lean = (y: number) => clamp((y - 1.38) / (roof - 1.38));
  const cab = wrap([[0, screen], [1.075, screen, 0.05], [1.075, deck, 0.05], [0, deck]], [[0, 1.38], [0, roof, 0.045], [0.045, roof]], {
    warp: ([x, y, z]) => [x * (1 - 0.125 * lean(y)), y, z + lean(y) * (0.17 * clamp(1 - (z - screen) / 0.4) - 0.34 * clamp((z - 0.72) / 0.5))],
    steps: 3,
  });
  cab.us.push(cab.side(screen + 0.4), cab.side(0.72), cab.side(1.22));
  const C = cab.up,
    D = cab.side;
  const pane = rounded([[0.05, C(1.46)], [0.95, C(1.46)], [0.95, C(1.82)], [0.05, C(1.82)]], 0.03);
  const doors = [[-0.86, -0.17], [0.09, 0.72]].map(([a, b]) => rounded([[D(a), C(1.46)], [D(b), C(1.46)], [D(b), C(1.8)], [D(a), C(1.8)]], 0.035));
  patch(skin, cab, rect(0, 0, cab.plan.length, cab.section.length), coated, { holes: [pane, ...doors] });
  lid(skin, cab.ring(cab.section.length), 1, coated);
  for (const p of [pane, ...doors]) {
    glaze(trim, cab, p, { frame: 0.022, high: 0.008 });
    rim(trim, cab, rounded(p, 0), 0.05, 0.014, paint, 0);
  }
  for (const [a, b] of [[-1.0, -0.06], [-0.02, 0.86]]) seam(trim, cab, [[D(a), 0], [D(a), C(1.85)], [D(b), C(1.85)], [D(b), 0]], 0.016, deep);
  k.wiper(cab, [0.3, C(1.44)], [0.5, C(1.62)], 0.36, 0.5);
  // Along the roof, stiffeners and a rain gutter; round the gun, its ring.
  const over = flat([0, roof, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0]);
  for (const x of [0.62]) raise(trim, over, rect(x - 0.03, -0.9, x + 0.03, 0.82), 0.012, paint, { bevel: 0.01 });
  raise(one, over, rect(-0.42, 0.36, 0.42, 0.78), 0.014, paint);
  seam(one, over, rect(-0.36, 0.42, 0.36, 0.72), 0.014, deep, { closed: true, off: 0.016 });
  // The sloping back: its own panel.
  raise(one, cab, rounded([[cab.back(0.78), C(1.48)], [cab.back(-0.78), C(1.48)], [cab.back(-0.78), C(1.8)], [cab.back(0.78), C(1.8)]], 0.04), 0.014, paint);

  // Mirrors on their brackets, and the whip antenna.
  pad(trim, [1.09, 1.46, screen + 0.12], [W + 0.018, 1.74, screen + 0.22], 0.02, dark);
  pad(trim, [1.1, 1.49, screen + 0.216], [W + 0.01, 1.71, screen + 0.224], 0.004, [0x33505e, 0x86a9b5]);
  for (const y of [1.5, 1.7]) pipe(trim, [cab.at(D(screen + 0.24), C(y), 0), [1.12, y, screen + 0.17]], 0.012, dark, { sides: 5 });
  chassis(k, 0.5, 0.62, nose + 0.24, back - 0.2, 0.62);

  // The gun: a turned ring, a shield with armored glass open in the middle, and a heavy machine gun.
  const t = spec.turret!,
    mesh = new MeshData(),
    gun = new MeshData();
  turned(mesh, [0, 0, 0], [0, 1, 0], [[0, 0.52], [0.05, 0.52], [0.07, 0.47], [0.1, 0.47], [0.1, 0.36], [0.05, 0.36, shadow], [0.05, 0, shadow]], dark, { sides: 20 });
  const plates: [P2, P2][] = [[[-0.44, -0.42], [-0.13, -0.55]], [[0.13, -0.55], [0.44, -0.42]], [[0.44, -0.42], [0.47, 0.2]], [[-0.47, 0.2], [-0.44, -0.42]]];
  plates.forEach(([[x0, z0], [x1, z1]], i) => {
    const l = Math.hypot(x1 - x0, z1 - z0),
      along: Vec3 = [(x1 - x0) / l, 0, (z1 - z0) / l],
      out: Vec3 = [along[2], 0, -along[0]];
    const high = i < 2 ? 0.46 : 0.4;
    const outer = flat(plus([x0, 0.09, z0], out, 0.02), along, [0, 1, 0], out),
      inner = flat(plus([x0, 0.09, z0], out, -0.02), along, [0, 1, 0], out.map((v) => -v) as Vec3);
    const edge: P2[] = i < 2 ? rounded(rect(0, 0, l, high - 0.09), 0.03) : i === 2 ? rounded([[0, 0], [l, 0], [l, 0.22], [l - 0.12, 0.31], [0, 0.31]], 0.02) : rounded([[0, 0], [l, 0], [l, 0.31], [0.12, 0.31], [0, 0.22]], 0.02);
    const glass = rounded(i < 2 ? rect(l * 0.22, 0.14, l * 0.78, 0.28) : rect(l * 0.34, 0.12, l * 0.66, 0.25), 0.015);
    for (const s of [outer, inner]) {
      patch(mesh, s, edge, s === outer ? paint : deep, { holes: [glass] });
      patch(mesh, s, glass, [0x1b3443, 0x5f97a8], { off: -0.01 });
      if (s === outer) rim(mesh, s, glass, 0.02, 0.012, dark, 0.012);
    }
    band(mesh, outer, edge, 0, edge, -0.04, deep, 'out');
  });
  turned(mesh, [0, 0.08, t.gun[2]], [0, 1, 0], [[0, 0.09], [0.04, 0.06], [t.gun[1] - 0.16, 0.045], [t.gun[1] - 0.12, 0.06], [t.gun[1] - 0.12, 0]], dark, { sides: 12 });
  for (const s of [-1, 1]) pad(mesh, [s * 0.075 - 0.012, t.gun[1] - 0.06, t.gun[2] - 0.06], [s * 0.075 + 0.012, t.gun[1] + 0.03, t.gun[2] + 0.06], 0.008, dark);
  const iron = 0x2f3336;
  pad(gun, [-0.055, -0.07, -0.1], [0.055, 0.075, 0.33], 0.018, [0x26292b, 0x43484b]);
  pad(gun, [-0.045, 0.07, -0.02], [0.045, 0.1, 0.25], 0.012, iron);
  pad(gun, [0.06, -0.13, -0.02], [0.17, 0.05, 0.2], 0.012, 0x4f5636);
  pipe(gun, [[0.1, 0.045, 0.06], [0.08, 0.075, 0.06], [0.05, 0.075, 0.06]], 0.018, 0xb99a4b, { sides: 6 });
  turned(gun, [0, 0.02, -0.08], [0, 0, -1], [[0, 0.045], [0.06, 0.045], [0.06, 0.036], [0.42, 0.036], [0.42, 0.02], [t.barrel - 0.19, 0.02], [t.barrel - 0.18, 0.03], [t.barrel - 0.08, 0.03], [t.barrel - 0.08, 0.012], [t.barrel - 0.14, 0.01, shadow]], iron, { sides: 12 });
  for (let i = 0; i < 4; i++) turned(gun, [0, 0.02, -0.18 - i * 0.075], [0, 0, -1], [[0, 0.0365], [0.03, 0.0365]], shadow, { sides: 12, layer: 1 });
  pad(gun, [-0.006, 0.05, -t.barrel + 0.06], [0.006, 0.075, -t.barrel + 0.09], 0.002, iron);
  for (const s of [-1, 1]) pipe(gun, [[s * 0.045, 0.03, 0.32], [s * 0.05, 0.035, 0.42], [s * 0.05, -0.05, 0.43]], 0.013, shadow, { sides: 6 });
  return k.finish({ color: 0x4b5235, rim: 0.56, spokes: 0, wide: [0, 0, 0], hub: 0.2, cap: 0x35391f, holes: 8, hole: [0.84, 0.035], knobs: true }, { turret: { mesh, ring: t.ring, gun: { mesh: gun, pivot: t.gun } } }, false);
}

/** Public works' snowplow: a sloping orange hood and cab, a ribbed grey dump body open on top, the sander behind and a curved yellow blade ahead. */
export function plowTruck(k: Shop): VehicleModel {
  const { spec, paint, fa, ra, nose, back, trim, skin, one, skinOne } = k;
  const W = spec.width / 2 - 0.04,
    hub = spec.wheelRadius,
    dark = 0x25282a,
    steel = 0x868c91,
    yellow = 0xe2b42a,
    line = shade(paint, -0.4);
  const bumper = fa - 0.95,
    cowl = fa + 0.9,
    cabBack = cowl + 1.95,
    bed = cabBack + 0.2,
    end = back - 0.95,
    roof = 2.98,
    r = 0.7;
  const coated = coat(paint, 0.6, 3);

  // Fenders round at the front with the hood standing between them.
  const face1 = bumper + 0.1;
  const rise = (z: number) => clamp((z - face1) / (cowl - face1));
  const fender = wrap([[0, face1], [W, face1, 0.2], [W, cowl + 0.02], [0, cowl + 0.02]], [[0, 0.72], [0, 1.47, 0.14], [0.15, 1.47]], {
    warp: ([x, y, z]) => [x, y + 0.16 * rise(z) * clamp((y - 1.0) / 0.47), z],
  });
  const F = fender.up,
    at = fender.side(fa);
  patch(skin, fender, rect(0, 0, fender.side(cowl), fender.section.length), coated, { holes: [archway(at, F(hub), r, -1)] });
  hoodTop(skin, fender, fender.side(cowl), coated);
  k.arch(fender, at, F(hub), r, F(0.72), 0.07, 0.022, line);
  wheelhouse(trim, 0.62, W - 0.002, hub, fa, r, 0.72);
  const hood = wrap([[0, face1 - 0.05], [0.66, face1 - 0.05, 0.2], [0.98, cowl + 0.12], [0, cowl + 0.12]], [[0, 0.95], [0, 1.86, 0.15], [0.16, 1.86]], {
    warp: ([x, y, z]) => [x, y + 0.24 * rise(z) * clamp((y - 1.1) / 0.75), z],
  });
  const H = hood.up,
    mouthOf = round(-0.52, H(1.02), 0.52, H(1.62), 0.05);
  patch(skin, hood, rect(0, 0, hood.side(cowl + 0.04), hood.section.length), coated, { holes: [mouthOf] });
  hoodTop(skin, hood, hood.side(cowl + 0.04), coated);
  recess(one, hood, mouthOf, 0.07, shadow);
  louvers(one, hood, [-0.51, H(1.04), 0.51, H(1.6)], 5, 0.06, 0x54595d, { thick: 0.42 });
  rim(one, hood, mouthOf, 0.05, 0.03, 0x33373a, 0.02);
  seam(trim, hood, [[hood.side(cowl - 0.35), H(1.3)], [hood.side(cowl - 0.35), hood.section.length]], 0.012, line);
  seam(trim, hood, [[hood.side(face1 + 0.3), H(1.62)], [hood.side(cowl - 0.36), H(1.68)]], 0.012, line);
  for (let i = 0; i < 4; i++) raise(trim, hood, stroke([hood.side(cowl - 0.78 + i * 0.09), H(1.66)], [hood.side(cowl - 0.72 + i * 0.09), H(1.78)], 0.035), 0.012, dark);
  pipe(trim, [[0.8, 1.72, cowl - 0.42], [0.8, 1.8, cowl - 0.42], [0.8, 1.8, cowl - 0.34], [0.8, 1.72, cowl - 0.34]], 0.012, dark, { sides: 5, caps: false });
  // The headlamps in the fenders' fronts, with the turn signals outside them.
  const head = round(0.72, F(1.13), 0.98, F(1.37), 0.03);
  k.lens(fender, head, clear, dark, 0.03);
  k.headlit(fender, head, 0.036);
  k.lens(fender, round(fender.side(face1 + 0.24), F(1.14), fender.side(face1 + 0.38), F(1.32), 0.02), amber, dark);

  // The bumper, the push frame's towers, and tow hooks.
  pad(one, [-1.19, 0.56, bumper - 0.02], [1.19, 0.92, bumper + 0.18], 0.05, [0x1a1c1e, 0x3a3e41]);
  for (const s of [0.95]) recess(trim, flat([0, 0, bumper - 0.02], [1, 0, 0], [0, 1, 0], [0, 0, -1]), round(s - 0.1, 0.68, s + 0.1, 0.8, 0.03), -0.003, 0x0c0d0e);

  // The cab: a raked windshield, doors, a visor with its markers, and the back light.
  const cab = wrap([[0, cowl], [1.11, cowl, 0.16], [1.11, cabBack, 0.15], [0, cabBack]], [[0, 0.98], [0, roof, 0.12], [0.13, roof]], {
    warp: ([x, y, z]) => [x * (1 - 0.05 * clamp((y - 1.9) / 1.08)), y, z + 0.27 * clamp((y - 2.0) / 0.98) * clamp(1 - (z - cowl) / 0.9)],
  });
  cab.vs.push(cab.up(1.9), cab.up(2.0));
  cab.us.push(cab.side(cowl + 0.9));
  const C = cab.up,
    D = cab.side;
  const shield = halfGlass([[0, C(2.08)], [D(cowl + 0.1), C(2.08)], [D(cowl + 0.06), C(2.8)], [0, C(2.8)]], 0.08);
  const door = rounded([[D(cowl + 0.32), C(2.02)], [D(cowl + 1.38), C(2.02)], [D(cowl + 1.38), C(2.78)], [D(cowl + 0.36), C(2.78)]], 0.07);
  const rear = round(cab.back(0.62), C(2.2), cab.back(-0.62), C(2.68), 0.06);
  patch(skin, cab, rect(0, 0, cab.plan.length, cab.section.length), coated, { holes: [shield, door, rear.map(([u, v]): P2 => [Math.min(u, cab.plan.length), v])] });
  lid(skin, cab.ring(cab.section.length), 1, coated);
  // One pane across, so its frame leaves out the middle.
  patch(trim, cab, shield, [0x1b3443, 0x5f97a8], { off: -0.006, layer: 1 });
  for (const [v0, v1] of [[C(2.05), C(2.08)], [C(2.8), C(2.83)]]) patch(trim, cab, rect(0, v0, D(cowl + 0.08), v1), gasket, { off: 0.008, layer: 1 });
  patch(trim, cab, stroke([D(cowl + 0.115), C(2.05)], [D(cowl + 0.075), C(2.83)], 0.035), gasket, { off: 0.008, layer: 1 });
  glaze(trim, cab, door);
  glaze(one, cab, rear);
  k.wiper(cab, [0.3, C(2.04)], [0.45, C(2.32)], 0.6, 1.1);
  seam(trim, cab, rounded([[D(cowl + 0.24), C(1.08)], [D(cowl + 1.5), C(1.08)], [D(cowl + 1.5), C(2.86)], [D(cowl + 0.29), C(2.86)], [D(cowl + 0.24), C(2.0)]], 0.05), 0.014, line, { closed: true });
  recess(trim, cab, round(D(cowl + 1.24), C(1.82), D(cowl + 1.44), C(1.94), 0.02), -0.003, shadow);
  raise(trim, cab, round(D(cowl + 1.26), C(1.88), D(cowl + 1.42), C(1.92), 0.012), 0.032, dark);
  rail(trim, cab, D(cowl + 1.66), C(1.35), C(2.3), dark);
  raise(trim, cab, rect(D(cowl + 0.3), C(1.5), D(cowl + 1.46), C(1.54)), 0.012, paint);
  pad(one, [-1.0, 2.84, cowl + 0.02], [1.0, 2.93, cowl + 0.3], 0.03, coated);
  for (const x of [0, 0.22, 0.86]) dome(x ? trim : one, [x - 0.05, 2.925, cowl + 0.1], [x + 0.05, 2.975, cowl + 0.2], amber);
  for (const y of [2.05, 2.62]) pipe(trim, [cab.at(D(cowl + 0.3), C(y), 0), [1.18, y, cowl + 0.12]], 0.014, dark, { sides: 6 });
  pad(trim, [1.14, 1.98, cowl + 0.02], [W + 0.055, 2.68, cowl + 0.16], 0.03, dark);
  pad(trim, [1.15, 2.02, cowl + 0.157], [W + 0.045, 2.64, cowl + 0.165], 0.004, [0x33505e, 0x86a9b5]);
  // Steps and the tanks behind them, and the exhaust stack up the cab's back.
  for (const y of [0.52, 0.8]) pad(trim, [0.86, y, cowl + 0.02], [W - 0.01, y + 0.06, cowl + 0.72], 0.012, tread);
  pad(trim, [0.62, 0.5, cowl + 0.0], [0.88, 1.0, cabBack], 0.02, dark);
  turned(trim, [0.93, 0.76, cowl + 0.8], [0, 0, 1], [[0, 0], [0.01, 0.2], [0.05, 0.26], [cabBack - cowl - 0.88, 0.26], [cabBack - cowl - 0.84, 0.2], [cabBack - cowl - 0.83, 0]], chrome, { sides: 18 });
  for (const z of [0.98, 1.6]) turned(trim, [0.93, 0.76, cowl + z], [0, 0, 1], [[0, 0.268], [0.05, 0.268]], dark, { sides: 18 });
  turned(one, [0.92, 1.1, cabBack + 0.1], [0, 1, 0], [[0, 0.06], [0.3, 0.06], [0.3, 0.085, 0x9aa0a4], [1.3, 0.085, 0x9aa0a4], [1.3, 0.06], [1.95, 0.06], [1.95, 0.045, shadow], [1.8, 0.04, shadow]], chrome, { sides: 14 });

  // The dump body: folded steel sides with ribs, open on top, and the shield over the cab.
  const box = wrap([[0, bed], [W, bed, 0.03], [W, end + 0.04, 0.03], [0, end + 0.04]], [[0.03, 1.33], [0, 1.4], [0, 2.56]], { steps: 1 });
  const V = box.up,
    U = box.side;
  const grey = coat(steel, 1.2, 2.8);
  patch(trim, box, rect(0, 0, box.plan.length, box.section.length), grey);
  const inner = W - 0.1;
  for (const [a, b, out] of [
    [[inner, bed + 0.12], [inner, end - 0.03], [-1, 0, 0]],
    [[0, bed + 0.12], [inner, bed + 0.12], [0, 0, 1]],
    [[0, end - 0.03], [inner, end - 0.03], [0, 0, -1]],
  ] as [P2, P2, Vec3][]) face(trim, [[a[0], 1.5, a[1]], [b[0], 1.5, b[1]], [b[0], 2.6, b[1]], [a[0], 2.6, a[1]]], shade(steel, -0.18), out);
  lid(trim, [[0, 1.5, bed + 0.12], [inner, 1.5, bed + 0.12], [inner, 1.5, end - 0.03], [0, 1.5, end - 0.03]], 1, shade(steel, -0.32));
  lid(trim, [[0, 1.33, bed], [W - 0.03, 1.33, bed], [W - 0.03, 1.33, end], [0, 1.33, end]], -1, shadow);
  pad(trim, [W - 0.13, 2.53, bed - 0.02], [W + 0.035, 2.65, end + 0.12], 0.025, [shade(steel, -0.1), shade(steel, 0.1)]);
  pad(one, [-W + 0.1, 2.5, end - 0.05], [W - 0.1, 2.62, end + 0.07], 0.025, [shade(steel, -0.1), shade(steel, 0.1)]);
  for (let i = 0; i < 7; i++) {
    const z = lerp(bed + 0.12, end - 0.12, i / 6);
    raise(trim, box, rect(U(z - 0.06), V(1.42), U(z + 0.06), V(2.54)), 0.045, grey, { bevel: 0.025, edge: shade(steel, -0.18) });
  }
  pad(trim, [W - 0.03, 1.36, bed + 0.02], [W + 0.03, 1.44, end], 0.015, shade(steel, -0.12));
  const strip = flat([W + 0.05, 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0]);
  for (let i = 0; i < 8; i++) {
    const z = lerp(bed + 0.08, end - 0.44, i / 7);
    raise(trim, strip, rect(z, 1.53, z + 0.36, 1.61), 0.006, i % 2 ? 0xe9e6dc : 0xc8241c, { from: -0.04 });
  }
  const back1 = box.back;
  for (const x of [0, 0.42, 0.84]) raise(x ? trim : one, box, rect(back1(x + 0.05), V(1.44), back1(x - 0.05), V(2.5)), 0.04, grey, { bevel: 0.02, edge: shade(steel, -0.18) });
  pad(one, [-W + 0.04, 1.36, end + 0.03], [W - 0.04, 1.45, end + 0.09], 0.015, shade(steel, -0.12));
  for (let i = 0; i < 6; i++) raise(one, box, rect(back1(-0.9 + i * 0.36), V(1.48), back1(-1.08 + i * 0.36), V(1.55)), 0.056, i % 2 ? 0xe9e6dc : 0xc8241c, { from: 0 });
  // The cab shield, folded forward from the front wall.
  pad(one, [-W + 0.02, 1.5, bed - 0.015], [W - 0.02, 2.72, bed + 0.1], 0.02, grey);
  face(trim, [[W - 0.01, 2.55, bed], [W - 0.01, 2.55, bed + 0.5], [W - 0.05, 2.93, bed + 0.12], [W - 0.05, 2.93, bed - 0.12]], steel, [1, 0, 0]);
  face(trim, [[W - 0.05, 2.6, bed + 0.02], [W - 0.05, 2.6, bed + 0.44], [W - 0.09, 2.9, bed + 0.12], [W - 0.09, 2.9, bed - 0.08]], shade(steel, -0.2), [-1, 0, 0]);
  pad(one, [-W + 0.03, 2.88, bed - 0.15], [W - 0.03, 2.95, bed + 0.14], 0.02, [shade(steel, -0.1), shade(steel, 0.08)]);
  face(one, [[-W + 0.04, 2.7, bed], [W - 0.04, 2.7, bed], [W - 0.05, 2.9, bed - 0.12], [-W + 0.05, 2.9, bed - 0.12]], steel, [0, 0, -1]);
  face(one, [[-W + 0.06, 2.6, bed + 0.1], [W - 0.06, 2.6, bed + 0.1], [W - 0.08, 2.9, bed + 0.02], [-W + 0.08, 2.9, bed + 0.02]], shade(steel, -0.15), [0, 0, 1]);

  // Its frame, fenders over the back wheels, flaps, lamps and the sander on its stand.
  pad(trim, [0.36, 1.0, bed - 0.05], [0.5, 1.33, end + 0.02], 0.02, dark);
  pad(trim, [W - 0.62, 1.29, ra - r - 0.02], [W - 0.02, 1.335, ra + r + 0.05], 0.015, dark);
  pad(trim, [0.6, 0.32, ra + r + 0.08], [W - 0.02, 1.32, ra + r + 0.11], 0.008, 0x1c1e20);
  pipe(one, [[0, 0.98, bed + 0.5], [0, 1.3, bed + 1.9]], 0.09, 0x6b7278, { sides: 12 });
  pad(trim, [0.55, 0.62, bed + 0.12], [W - 0.06, 1.12, bed + 0.92], 0.025, dark);
  raise(trim, flat([W - 0.06, 0, 0], [0, 0, 1], [0, 1, 0], [1, 0, 0]), round(bed + 0.2, 0.7, bed + 0.84, 1.04, 0.03), 0.014, 0x3a3e41);
  const plate = flat([0, 0, end + 0.09], [-1, 0, 0], [0, 1, 0], [0, 0, 1]);
  pad(trim, [0.84, 1.0, end - 0.02], [1.14, 1.32, end + 0.09], 0.02, dark);
  const tl = rounded(rect(-1.1, 1.05, -0.88, 1.17), 0.02);
  k.lens(plate, tl, red, dark, 0.02);
  k.taillit(plate, tl, 0.03);
  k.lens(plate, rounded(rect(-1.1, 1.2, -0.88, 1.28), 0.02), amber, dark, 0.02);
  const sz = back - 0.45;
  pad(one, [-W + 0.06, 0.62, back - 0.3], [W - 0.06, 0.79, back - 0.18], 0.02, dark);
  for (const y of [0.9, 1.33]) pipe(trim, [[0.44, y, end + 0.02], [0.44, y, sz + 0.02], [0.2, y, sz + 0.12]], 0.03, dark, { sides: 7 });
  pipe(trim, [[W - 0.1, 0.72, end - 0.15], [W - 0.1, 0.72, back - 0.24]], 0.045, dark, { sides: 8 });
  turned(one, [0, 0, sz], [0, 1, 0], [[1.3, 0.13], [1.36, 0.17], [1.72, 0.42], [1.74, 0.44], [1.8, 0.44, paint], [1.82, 0.44], [2.05, 0.4], [2.09, 0.36], [2.1, 0, 0x5a6167]], 0x8d9399, { sides: 8 });
  turned(one, [0, 0, sz], [0, 1, 0], [[0.9, 0.09], [1.3, 0.11]], dark, { sides: 12 });
  turned(one, [0, 0, sz], [0, 1, 0], [[0.8, 0], [0.8, 0.34], [0.84, 0.36], [0.86, 0.36], [0.86, 0.1], [0.9, 0.1]], 0x767c80, { sides: 18 });
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.4;
    pad(one, [0.1, 0.86, -0.012], [0.33, 0.92, 0.012], 0.004, 0x5a6167, ([x, y, z]) => [Math.cos(a) * x - Math.sin(a) * z, y, sz + Math.sin(a) * x + Math.cos(a) * z], ([x, y, z]) => [Math.cos(a) * x - Math.sin(a) * z, y, Math.sin(a) * x + Math.cos(a) * z]);
  }

  // The blade: a curved moldboard angled across the nose, ribbed behind, on its frame and rams.
  const half = W + 0.04,
    lean = 0.1,
    lead = nose + lean * half;
  const bow = curve([[0.12, 0], [0.3, 0.12], [0.55, 0.22], [0.85, 0.24], [1.1, 0.16], [1.25, 0.02]]);
  const heights = [0.12, 0.24, 0.38, 0.54, 0.7, 0.86, 1.0, 1.12, 1.25];
  // Hollow side forward: its foot and its lip lead, its middle stands back.
  const moldboard = (behind: boolean) => skinOf((x, y) => [x, y, lead + lean * x + 0.02 + bow(y) + (behind ? 0.06 : 0)], [-half, half], heights, [0, 0, behind ? 1 : -1], [0, 0.7]);
  const [front, rearOf] = [moldboard(false), moldboard(true)];
  const sheet = rect(-half, 0.12, half, 1.25);
  patch(skinOne, front, sheet, [0xc79a1e, 0xeec040]);
  patch(skinOne, rearOf, sheet, shade(yellow, -0.1));
  for (const [y, up] of [[1.25, 1], [0.12, -1]] as const) face(one, [front.at(-half, y), front.at(half, y), rearOf.at(half, y), rearOf.at(-half, y)], yellow, [0, up, 0]);
  for (const s of [-1, 1]) for (let i = 1; i < heights.length; i++) face(one, [front.at(s * half, heights[i - 1]), front.at(s * half, heights[i]), rearOf.at(s * half, heights[i]), rearOf.at(s * half, heights[i - 1])], yellow, [s, 0, 0]);
  pipe(one, [front.at(-half, 1.25, -0.02), front.at(half, 1.25, -0.02)], 0.035, yellow, { sides: 8 });
  for (let i = 0; i < 6; i++) {
    const x = lerp(-half + 0.08, half - 0.08, i / 5);
    for (const s of [-1, 1]) for (let j = 1; j < heights.length - 1; j++) face(one, [rearOf.at(x + s * 0.02, heights[j]), rearOf.at(x + s * 0.02, heights[j + 1]), [x + s * 0.02, heights[j + 1], lead + lean * x + 0.4], [x + s * 0.02, heights[j], lead + lean * x + 0.4]], shade(yellow, -0.2), [s, 0, 0]);
    face(one, [[x - 0.02, heights[1], lead + lean * x + 0.4], [x + 0.02, heights[1], lead + lean * x + 0.4], [x + 0.02, 1.25, lead + lean * x + 0.4], [x - 0.02, 1.25, lead + lean * x + 0.4]], shade(yellow, -0.1), [0, 0, 1]);
  }
  // The cutting edge with its bolts, a marker rod up from each end.
  const blade = flat([0, 0, lead + 0.004], [1, 0, lean], [0, 1, 0], [lean, 0, -1]);
  raise(one, blade, rect(-half + 0.01, 0.02, half - 0.01, 0.2), 0.012, 0x33373a, { from: -0.03 });
  for (let i = 0; i < 7; i++) raise(one, blade, disc(lerp(-half + 0.15, half - 0.15, i / 6), 0.13, 0.025, 6), 0.024, chrome, { from: 0.012, bevel: 0.004 });
  for (const s of [-1, 1]) {
    const x = s * (half - 0.08);
    pipe(one, [[x, 1.0, lead + lean * x + 0.34], [x, 1.75, lead + lean * x + 0.34]], 0.014, dark, { sides: 6 });
    turned(one, [x, 1.68, lead + lean * x + 0.34], [0, 1, 0], [[0, 0], [0, 0.03], [0.08, 0.03], [0.09, 0]], 0xf06a1e, { sides: 8 });
  }
  const push = lead + 0.36;
  pad(one, [-0.42, 0.42, push], [0.42, 0.6, bumper + 0.02], 0.03, dark);
  for (const s of [-1, 1]) {
    pipe(one, [[s * 1.02, 0.6, bumper], [s * 1.02, 0.52, lead + lean * s * 1.02 + 0.36]], 0.05, dark, { sides: 8 });
    pad(one, [s * 0.4 - 0.05, 0.5, bumper - 0.2], [s * 0.4 + 0.05, 1.46, bumper - 0.08], 0.02, dark);
    pipe(one, [[s * 0.62, 0.55, bumper - 0.02], [s * 0.72, 0.6, lead + lean * s * 0.72 + 0.4]], 0.055, 0x6b7278, { sides: 10 });
    pipe(one, [[s * 0.4, 1.2, bumper - 0.1], [s * 0.4, 1.1, bumper + 0.16]], 0.03, dark, { sides: 6 });
  }
  pad(one, [-0.5, 1.38, bumper - 0.24], [0.5, 1.5, bumper - 0.1], 0.02, dark);
  turned(one, [0, 1.4, bumper - 0.2], [0, -0.7, push + 0.3 - bumper + 0.2], [[0, 0.065], [0.42, 0.065], [0.42, 0.035, chrome], [0.8, 0.035, chrome]], 0x6b7278, { sides: 12 });

  // The amber bar on the cab, its lit lenses a hair over the dark ones, flashing in turn.
  const lit = [new MeshData(), new MeshData()];
  pad(one, [-0.97, roof - 0.005, cowl + 0.38], [0.97, roof + 0.05, cowl + 0.64], 0.015, dark);
  for (let i = 0; i < 4; i++) {
    const x = -0.94 + i * 0.475;
    dome(one, [x, roof + 0.05, cowl + 0.36], [x + 0.455, 3.11, cowl + 0.66], amber);
    pad(lit[1 - (i % 2)], [x - 0.004, roof + 0.07, cowl + 0.354], [x + 0.459, 3.15, cowl + 0.666], 0.05, 0xffa21c);
  }
  chassis(k, 0.66, 0.6, bumper + 0.2, end, r);
  return k.finish({ ...steelWheel, color: 0xa9b0b6 }, { beacons: { red: lit[1], blue: lit[0] } });
}

/** The farm's tractor: a rounded red hood with a slotted grille, an open seat between broad fenders, and its hay wagon of planks and bales. */
export function farmTractor(k: Shop): VehicleModel {
  const { spec, paint, fa, ra, nose, back, trim, skin, one } = k;
  const W = spec.width / 2,
    dark = 0x26282a,
    iron = 0x3a3e41,
    yellow = 0xdfb238,
    line = shade(paint, -0.4),
    hub = spec.wheelRadius;
  const front = nose + 0.12,
    dash = -1.75;
  const coated = coat(paint, 0.6, 1.8);

  // The hood: rounded over its top and round its nose, a bright-ribbed grille in front.
  const hood = wrap([[0, front], [0.46, front, 0.22], [0.46, dash, 0.2], [0, dash]], [[0, 0.72], [0, 1.6, 0.17], [0.18, 1.6]], {
    warp: ([x, y, z]) => [x * (1 - 0.06 * clamp((dash - z) / (dash - front))), y - 0.05 * clamp((fa - z) / (fa - front)) * clamp((y - 1.2) / 0.4), z],
  });
  const H = hood.up,
    Z = hood.side;
  const grille = round(-0.27, H(0.92), 0.27, H(1.42), 0.06);
  patch(skin, hood, rect(0, 0, hood.plan.length, hood.section.length), coated, { holes: [grille] });
  lid(skin, hood.ring(hood.section.length), 1, coated);
  recess(one, hood, grille, 0.06, shadow);
  for (let i = 0; i < 7; i++) raise(one, hood, rect(-0.245 + i * 0.077, H(0.93), -0.217 + i * 0.077, H(1.41)), 0.006, 0xb4bbc1, { from: -0.06, bevel: 0.004 });
  rim(one, hood, grille, 0.035, 0.02, 0xc4cad0, 0.02);
  // A yellow flash along it, side louvers, shut lines, and the cap over the radiator.
  raise(trim, hood, rounded([[Z(front + 0.28), H(1.34)], [Z(dash - 0.08), H(1.38)], [Z(dash - 0.08), H(1.45)], [Z(front + 0.24), H(1.4)]], 0.015), 0.008, yellow);
  for (let i = 0; i < 9; i++) raise(trim, hood, round(Z(front + 0.52 + i * 0.1), H(1.0), Z(front + 0.565 + i * 0.1), H(1.27), 0.012), 0.014, i % 2 ? line : dark);
  seam(trim, hood, [[Z(front + 0.4), H(0.8)], [Z(front + 0.4), hood.section.length]], 0.012, line);
  seam(trim, hood, [[Z(front + 0.42), H(0.92)], [Z(dash - 0.06), H(0.92)]], 0.012, line);
  turned(one, [0, 1.5, front + 0.24], [0, 1, 0], [[0, 0.06], [0.07, 0.06], [0.09, 0.05], [0.1, 0]], chrome, { sides: 14 });
  // Round headlamps on the cheeks.
  const lampAt: Vec3 = [0.58, 1.24, front + 0.02];
  pipe(trim, [[0.42, 1.2, front + 0.2], [0.58, 1.2, front + 0.2]], 0.03, dark, { sides: 7 });
  turned(trim, lampAt, [0, 0, 1], [[0, 0.105], [0.03, 0.115], [0.1, 0.1], [0.17, 0.06], [0.19, 0]], coated([0, 1.3, 0]), { sides: 18, soft: true });
  const beam = flat([0, 0, lampAt[2]], [1, 0, 0], [0, 1, 0], [0, 0, -1]);
  rim(trim, beam, disc(0.58, 1.24, 0.092, 18), 0.018, 0.014, chrome, 0.01);
  turned(trim, lampAt, [0, 0, -1], [[-0.005, 0.095], [0.008, 0.06], [0.013, 0, 0xffffff]], 0xe9eef0, { sides: 18, soft: true });
  k.headlit(beam, disc(0.58, 1.24, 0.092, 14), 0.018);

  // The weight across the nose, the engine block under the hood, and the axle.
  pad(one, [-1.08, 0.52, nose], [1.08, 0.94, nose + 0.24], 0.05, [0x1c1e20, 0x35393c]);
  for (let i = -4; i <= 4; i++) pad(one, [i * 0.22 - 0.085, 0.56, nose - 0.0], [i * 0.22 + 0.085, 0.9, nose + 0.05], 0.02, i % 2 ? 0x2b2e30 : 0x323639);
  pad(trim, [0.5, 0.6, nose + 0.2], [0.6, 0.78, front + 0.5], 0.02, dark);
  pad(one, [-0.34, 0.4, front + 0.1], [0.34, 0.8, -0.8], 0.06, dark);
  for (const z of [-3.0, -2.6, -2.2]) turned(trim, [0.34, 0.6, z], [1, 0, 0], [[0, 0.09], [0.05, 0.09], [0.07, 0.05], [0.07, 0]], iron, { sides: 10 });
  // Mudguards curved over the front wheels, on brackets.
  const guard = skinOf((x, a) => [x, 1.22 - 0.16 * a * a, fa + 0.56 * a], [0.72, 1.12], [-1, -0.7, -0.35, 0, 0.35, 0.7, 1], [0, 1, 0], [0.9, 0]);
  const under = skinOf((x, a) => [x, 1.185 - 0.16 * a * a, fa + 0.56 * a], [0.72, 1.12], guard.vs, [0, -1, 0], [0.9, 0]);
  patch(skin, guard, rect(0.72, -1, 1.12, 1), coated);
  patch(trim, under, rect(0.72, -1, 1.12, 1), dark);
  for (const x of [0.72, 1.12]) for (let i = 1; i < guard.vs.length; i++) face(trim, [guard.at(x, guard.vs[i - 1]), guard.at(x, guard.vs[i]), under.at(x, guard.vs[i]), under.at(x, guard.vs[i - 1])], paint, [x > 1 ? 1 : -1, 0, 0]);
  for (const a of [-1, 1]) face(trim, [guard.at(0.72, a), guard.at(1.12, a), under.at(1.12, a), under.at(0.72, a)], paint, [0, 0, a]);
  pipe(trim, [[0.44, 1.0, fa], [0.62, 1.14, fa], [0.74, 1.19, fa]], 0.03, dark, { sides: 7 });

  // The operator's place: a floor of tread plate between broad round fenders.
  lid(one, [[-1.03, 0.93, -2.02], [1.03, 0.93, -2.02], [1.03, 0.93, -0.82], [-1.03, 0.93, -0.82]], 1, 0x5a6066);
  pad(one, [-1.04, 0.72, -2.02], [1.04, 0.925, -0.82], 0.03, dark);
  const wing = wrap([[0.6, -1.98], [1.1, -1.98, 0.2], [1.1, -0.82, 0.2], [0.6, -0.82]], [[0, 0.8], [0, 1.48, 0.14], [0.15, 1.5]]);
  patch(skin, wing, rect(0, 0, wing.plan.length, wing.section.length), coated);
  lid(skin, wing.ring(wing.section.length).slice(1), 1, coated);
  face(trim, [[0.6, 0.92, -1.98], [0.6, 0.92, -0.82], [0.6, 1.5, -0.97], [0.6, 1.5, -1.83]], shade(paint, -0.15), [-1, 0, 0]);
  seam(trim, wing, [[wing.side(-1.7), wing.up(0.92)], [wing.side(-1.1), wing.up(0.92)]], 0.014, line);
  k.lens(wing, round(wing.side(-1.75), wing.up(1.2), wing.side(-1.62), wing.up(1.28), 0.02), amber, dark);
  pipe(trim, [[0.9, 1.49, -1.72], [0.9, 1.62, -1.68], [0.9, 1.62, -1.32], [0.9, 1.49, -1.28]], 0.016, dark, { sides: 6, caps: false });
  // Dash, wheel, levers and a sprung bucket seat.
  pad(one, [-0.36, 0.95, dash - 0.02], [0.36, 1.52, dash + 0.12], 0.05, dark);
  const dials = flat([0, 0, dash + 0.121], [-1, 0, 0], [0, 1, 0], [0, 0, 1]);
  for (const x of [-0.2, 0, 0.2]) {
    raise(one, dials, disc(x, 1.4, 0.055, 12), 0.008, chrome);
    patch(one, dials, disc(x, 1.4, 0.045, 12), 0xeef0ee, { off: 0.01, layer: 1 });
    seam(one, dials, [[x, 1.4], [x + 0.025, 1.425]], 0.008, red, { off: 0.012 });
  }
  const tilt = (a: number, q: number): Vec3 => [Math.cos(a) * q, 1.7 + Math.sin(a) * q * 0.5, dash + 0.37 - Math.sin(a) * q * 0.86];
  pipe(one, [[0, 1.3, dash + 0.08], tilt(0, 0)], 0.028, dark, { sides: 8 });
  pipe(one, Array.from({ length: 16 }, (_, i) => tilt((i * Math.PI) / 8, 0.22)), 0.018, shadow, { sides: 6, closed: true });
  for (const a of [Math.PI / 2, (7 * Math.PI) / 6, (11 * Math.PI) / 6]) pipe(one, [tilt(0, 0), tilt(a, 0.22)], 0.012, chrome, { sides: 5, caps: false });
  for (const [x, tint] of [[0.44, red], [0.5, yellow]] as const) {
    pipe(one, [[x, 0.95, -1.42], [x, 1.42, -1.5]], 0.012, chrome, { sides: 5 });
    turned(one, [x, 1.41, -1.5], [0, 1, 0], [[0, 0.012], [0.015, 0.03], [0.04, 0.03], [0.055, 0]], tint, { sides: 10, soft: true });
  }
  pad(one, [-0.2, 0.93, -1.24], [0.2, 1.14, -1.0], 0.02, iron);
  pad(one, [-0.28, 1.14, -1.36], [0.28, 1.3, -0.92], 0.06, [0x1d1f21, 0x33373a]);
  pad(one, [-0.27, 1.27, -1.03], [0.27, 1.74, -0.92], 0.05, [0x1d1f21, 0x33373a]);
  // The roll bar, the exhaust with its flap, and the air cleaner's bowl.
  pipe(one, [[-0.78, 0.95, -0.9], [-0.78, 2.5, -0.9], [-0.68, 2.6, -0.9], [0.68, 2.6, -0.9], [0.78, 2.5, -0.9], [0.78, 0.95, -0.9]], 0.045, dark, { sides: 10 });
  raise(one, flat([0, 0, -0.856], [-1, 0, 0], [0, 1, 0], [0, 0, 1]), [[-0.16, 2.47], [0.16, 2.47], [0, 2.72]].map(([x, y]): P2 => [x, y - 0.14]), 0.01, 0xf06a1e, { edge: red });
  turned(one, [0.3, 1.52, front + 0.75], [0, 1, 0], [[0, 0.045], [0.22, 0.045], [0.22, 0.085], [0.27, 0.095], [0.62, 0.095], [0.67, 0.085], [0.67, 0.045], [1.04, 0.045], [1.04, 0.035, shadow], [0.9, 0.03, shadow]], 0x4a4f53, { sides: 14 });
  pad(one, [0.25, 2.565, front + 0.7], [0.35, 2.58, front + 0.8], 0.005, iron, ([x, y, z]) => [x, y + (z - front - 0.7) * 0.6, z]);
  turned(one, [-0.26, 1.54, front + 1.15], [0, 1, 0], [[0, 0.03], [0.18, 0.03], [0.18, 0.08], [0.3, 0.085], [0.34, 0.06], [0.36, 0]], dark, { sides: 14 });

  // The drawbar between the two.
  pipe(trim, [[0.5, 0.62, -0.86], [0.12, 0.61, -0.2], [0.12, 0.61, 0.3]], 0.05, dark, { sides: 8 });
  pad(one, [-0.2, 0.55, -0.9], [0.2, 0.68, -0.7], 0.02, iron);
  turned(one, [0, 0.52, -0.78], [0, 1, 0], [[0, 0.03], [0.22, 0.03], [0.22, 0.05], [0.25, 0.05], [0.25, 0]], chrome, { sides: 10 });

  // The hay wagon: planks on bolsters, low slatted sides, a headboard, and bales tied with twine.
  const [d0, d1, y0, y1] = [0.15, back - 0.02, 1.12, 1.26];
  const woods = [0x8b623b, 0x946a41, 0x7f5834, 0x8f6640];
  for (let i = 0; i < 10; i++) {
    const w = (2 * W) / 10,
      x = -W + i * w;
    pad(one, [x + 0.006, y0, d0], [x + w - 0.006, y1, d1], 0.012, woods[(i * 3) % 4]);
  }
  lid(one, [[-W + 0.02, y0 + 0.02, d0 + 0.02], [W - 0.02, y0 + 0.02, d0 + 0.02], [W - 0.02, y0 + 0.02, d1 - 0.02], [-W + 0.02, y0 + 0.02, d1 - 0.02]], -1, shadow);
  pad(trim, [0.34, 0.9, d0 + 0.2], [0.46, y0, d1 - 0.2], 0.015, 0x674627);
  for (const z of [0.7, 1.35, 2.65, 3.6]) pad(one, [-W + 0.1, 0.98, z - 0.05], [W - 0.1, y0, z + 0.05], 0.015, 0x674627);
  pad(one, [-0.09, 0.52, 0.25], [0.09, 0.72, ra], 0.02, dark);
  pad(one, [-0.36, 0.5, ra - 0.12], [0.36, 0.98, ra + 0.12], 0.03, dark);
  pipe(one, [[-spec.track / 2 + 0.05, hub, ra], [spec.track / 2 - 0.05, hub, ra]], 0.05, dark, { sides: 8 });
  pipe(one, [[-spec.track / 2 + 0.05, hub, fa], [spec.track / 2 - 0.05, hub, fa]], 0.05, dark, { sides: 8 });
  for (const y of [1.31, 1.45]) {
    pad(trim, [W - 0.055, y, d0 + 0.09], [W - 0.012, y + 0.1, d1], 0.01, woods[y > 1.4 ? 1 : 2]);
    pad(one, [-0.94, y, d1 - 0.045], [0.94, y + 0.1, d1], 0.01, woods[y > 1.4 ? 0 : 3]);
  }
  for (let i = 0; i < 5; i++) {
    const z = lerp(d0 + 0.2, d1 - 0.1, i / 4);
    pad(trim, [W - 0.012, y0 - 0.02, z - 0.04], [W, 1.57, z + 0.04], 0.006, iron);
  }
  for (const y of [1.28, 1.43, 1.58]) pad(one, [-W, y, d0], [W, y + 0.12, d0 + 0.05], 0.012, woods[Math.round(y * 10) % 4]);
  for (const x of [0.4, 1.02]) pad(trim, [x - 0.04, y0, d0 - 0.03], [x + 0.04, 1.7, d0 + 0.002], 0.01, iron);
  const bale = (x0: number, x1: number, b0: number, high: number, z0: number, z1: number, tint: Color) => {
    pad(one, [x0, b0, z0], [x1, b0 + high, z1], 0.055, [shade(tint, -0.16), shade(tint, 0.06)]);
    // Twine, standing a hair off the straw.
    for (const t of [0.27, 0.73]) {
      const x = lerp(x0, x1, t);
      pipe(one, [[x, b0, z0 - 0.002], [x, b0 + high - 0.05, z0 - 0.002], [x, b0 + high + 0.002, z0 + 0.05], [x, b0 + high + 0.002, z1 - 0.05], [x, b0 + high - 0.05, z1 + 0.002], [x, b0, z1 + 0.002]], 0.008, 0x8a6a2c, { sides: 4, caps: false });
    }
    // Loose stalks across its faces.
    const near = flat([0, 0, z1], [1, 0, 0], [0, 1, 0], [0, 0, 1]);
    for (let i = 0; i < 6; i++) {
      const [u, v] = [lerp(x0 + 0.08, x1 - 0.1, ((i * 37) % 60) / 60), lerp(b0 + 0.07, b0 + high - 0.08, ((i * 23) % 50) / 50)];
      seam(one, near, [[u, v], [u + 0.09, v + (i % 2 ? 0.025 : -0.02)]], 0.01, i % 2 ? shade(tint, 0.2) : shade(tint, -0.25));
    }
  };
  const hay = 0xd6b052;
  for (const s of [-1, 1]) {
    const [a, b] = s < 0 ? [-0.98, -0.02] : [0.02, 0.98];
    bale(a, b, y1 + 0.004, 0.26, d0 + 0.13, d0 + 0.68, hay);
    bale(a + 0.01 * s, b + 0.01 * s, y1 + 0.268, 0.25, d0 + 0.14, d0 + 0.67, shade(hay, 0.05));
    bale(s < 0 ? -0.96 : 0.24, s < 0 ? -0.24 : 0.96, y1 + 0.004, 0.23, d1 - 0.66, d1 - 0.14, shade(hay, -0.05));
    bale(s < 0 ? -0.94 : 0.26, s < 0 ? -0.26 : 0.94, y1 + 0.238, 0.22, d1 - 0.65, d1 - 0.15, hay);
  }
  // Its lamps on the tail.
  const rear = flat([0, 0, d1 + 0.004], [-1, 0, 0], [0, 1, 0], [0, 0, 1]);
  pad(trim, [0.47, 1.1, d1 - 0.02], [0.69, 1.26, d1 + 0.004], 0.01, dark);
  const tail = rounded(rect(-0.67, 1.12, -0.49, 1.24), 0.02);
  k.lens(rear, tail, red, dark, 0.02);
  k.taillit(rear, tail, 0.03);
  return k.finish({ color: yellow, rim: 0.6, spokes: 0, wide: [0, 0, 0], hub: 0.22, cap: 0x8a6a1e, holes: 6, hole: [0.72, 0.06], knobs: true });
}
