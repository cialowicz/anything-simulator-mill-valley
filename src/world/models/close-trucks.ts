// The close-up bodies of the trucks and buses (specs/50-vehicle-silhouettes.md#other-vehicles-up-close),
// each fitted over its plain model in ./armor.ts: the same faces, roofs, wheels, lights and guns.
import type { CarSpec } from '../../gameplay/vehicles';
import { closeWheel, rounded, type WheelLook } from './close-kit';
import { archway, band, chrome, coat, disc, flat, gasket, glaze, lerp, lid, louvers, MeshData, pad, patch, pipe, raise, recess, rect, rim, round, seam, shadow, signText, turnedOver, hoodTop, hoop, shutter, turned, wheelhouse, wrap, type Color, type P2, type Skin, type Tint, type Vec3, type Wrap } from './close-skin';
import { shade } from '../lowpoly';
import { textWidth } from '../pixel-font';
import { markPaint } from './glass';
import { rearLamps } from './headlight-pool';
import { isLivery } from './liveries';
import type { VehicleModel } from './types';

const amber = 0xf59624,
  red = 0xc4211c,
  clear: [Color, Color] = [0xaab4ba, 0xf6f8f9],
  brass = 0xc9a245,
  tread = 0xa9b0b6;

/** The meshes a body is drawn in: the right half, mirrored at the end, and what there's one of. */
class Shop {
  /** Painted panels, on both sides and on one. */
  readonly skin = new MeshData();
  readonly skinOne = new MeshData();
  /** Everything else. */
  readonly trim = new MeshData();
  readonly one = new MeshData();
  /** What's on the left side only, drawn as if on the right and turned over at the end. */
  readonly left = new MeshData();
  readonly leftSkin = new MeshData();
  readonly lamps = new MeshData();
  readonly brakes = new MeshData();
  readonly fa: number;
  readonly ra: number;
  readonly nose: number;
  readonly back: number;
  constructor(
    readonly spec: CarSpec,
    readonly paint: Color,
    readonly plain: VehicleModel,
  ) {
    this.fa = -spec.wheelbase / 2 - spec.cgBehind;
    this.ra = spec.wheelbase / 2 - spec.cgBehind;
    this.nose = this.fa - spec.frontOverhang;
    this.back = this.nose + spec.length;
  }

  finish(look: WheelLook, extra: Partial<VehicleModel> = {}): VehicleModel {
    for (const m of [this.skin, this.skinOne, this.leftSkin]) if (m.vertexCount) markPaint(m, this.paint);
    const body = new MeshData().append(this.skin).append(this.trim).mirrorX().append(this.skinOne).append(this.one).append(turnedOver(this.leftSkin)).append(turnedOver(this.left));
    return { ...this.plain, body, lamps: this.lamps.mirrorX(), brakes: this.brakes.mirrorX(), wheel: closeWheel(this.spec, look), ...extra };
  }

  /** A raised trim round a wheel's opening. */
  arch(skin: Skin, u: number, v: number, r: number, low: number, wide: number, high: number, tint: Tint) {
    const arc = (k: number) => {
      const a = archway(u, v, k, low);
      // From one foot over the top to the other.
      return low < v ? [a[a.length - 1], ...a.slice(0, -1)] : a;
    };
    const [a, b, c] = [arc(r - 0.004), arc(r + wide), arc(r + wide * 0.75)];
    band(this.trim, skin, b, 0, c, high, tint, 'out', 0, false);
    band(this.trim, skin, c, high, a, high, tint, 'face', 0, false);
    band(this.trim, skin, a, high, a, -0.03, tint, 'in', 0, false);
  }

  /** A lamp: a raised colored lens in a dark or bright bezel. */
  lens(skin: Skin, outline: P2[], tint: Tint, bezel: Color = chrome, high = 0.022, into = this.trim) {
    rim(into, skin, outline, 0.014, high * 0.8, bezel, 0);
    raise(into, skin, outline, high, tint, { bevel: 0.012 });
  }

  /** Where a lamp glows at night: over a headlight, or a taillight's running and braking faces. */
  headlit(skin: Skin, outline: P2[], off = 0.028) {
    patch(this.lamps, skin, outline, 0xfff4d6, { off });
  }
  taillit(skin: Skin, outline: P2[], off = 0.028) {
    patch(this.lamps, skin, outline, [rearLamps.running.bottom, rearLamps.running.top], { off });
    patch(this.brakes, skin, outline, [rearLamps.braking.bottom, rearLamps.braking.top], { off: off + 0.012 });
  }

  /** A wiper from its pivot to the middle of its blade, on glass. */
  wiper(skin: Skin, [pu, pv]: P2, [tu, tv]: P2, blade: number, lean: number, into = this.trim) {
    pipe(into, [skin.at(pu, pv, 0.012), skin.at(lerp(pu, tu, 0.5), lerp(pv, tv, 0.5), 0.03), skin.at(tu, tv, 0.022)], 0.009, gasket, { sides: 5 });
    const [c, s] = [Math.cos(lean) * blade * 0.5, Math.sin(lean) * blade * 0.5];
    pipe(into, [skin.at(tu - c, tv - s, 0.012), skin.at(tu + c, tv + s, 0.012)], 0.009, gasket, { sides: 4 });
  }
}

/** A rounded lens on a light bar or a roof, over a dark base. */
function dome(m: MeshData, [x0, y0, z0]: Vec3, [x1, y1, z1]: Vec3, color: Color) {
  pad(m, [x0, y0, z0], [x1, y1, z1], Math.min(0.05, (y1 - y0) * 0.4), [shade(color, -0.35), shade(color, 0.1)]);
}

/** The two fire engines' light bar and corner beacons: dark lenses in the body, and the lit ones over them. */
function lightBar(k: Shop, y: number, z: number, wide: number, deep: number, high: number) {
  const [reds, whites] = [new MeshData(), new MeshData()];
  pad(k.one, [-wide / 2 - 0.03, y, z - deep / 2 + 0.03], [wide / 2 + 0.03, y + 0.055, z + deep / 2 - 0.03], 0.02, gasket);
  const n = 6,
    step = wide / n;
  for (let i = 0; i < n; i++) {
    const x = -wide / 2 + i * step,
      white = i === 2 || i === 3;
    const [a, b]: [Vec3, Vec3] = [[x + 0.006, y + 0.055, z - deep / 2], [x + step - 0.006, y + 0.055 + high, z + deep / 2]];
    dome(k.one, a, b, white ? 0xdfe5e8 : 0xc4211c);
    // Lit, a hair outside the dark lens.
    pad(white ? whites : reds, [a[0] - 0.004, a[1] + 0.02, a[2] - 0.006], [b[0] + 0.004, b[1] + 0.006, b[2] + 0.006], 0.05, white ? 0xffffff : 0xff2a1c);
  }
  return { red: reds, blue: whites };
}

function cornerBeacon(k: Shop, lit: MeshData, x: number, y: number, z: number, r: number, high: number) {
  turned(k.trim, [x, y, z], [0, 1, 0], [[0, 0], [0, r * 1.12], [0.05, r * 1.12], [0.05, r]], gasket, { sides: 14 });
  const glassOf = (grow: number): [number, number][] => [[0.05, r + grow], [high * 0.62, r * 0.94 + grow], [high * 0.86, r * 0.74 + grow], [high + grow, r * 0.3], [high + grow, 0]];
  turned(k.trim, [x, y, z], [0, 1, 0], glassOf(0), 0xb01c17, { sides: 14, soft: true });
  for (const s of [-1, 1]) turned(lit, [s * x, y, z], [0, 1, 0], glassOf(0.006), 0xff2a1c, { sides: 14, soft: true });
}

/** A brass water cannon: its base and riser turn (about the ring), its barrel pitches on the pivot. */
function waterCannon(spec: CarSpec): NonNullable<VehicleModel['turret']> {
  const t = spec.turret!;
  const mesh = new MeshData();
  turned(mesh, [0, 0, 0], [0, 1, 0], [[0, 0.3], [0.05, 0.3], [0.08, 0.26], [0.1, 0.13], [0.1, 0.1]], gasket, { sides: 20 });
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    turned(mesh, [Math.cos(a) * 0.23, 0.07, Math.sin(a) * 0.23], [0, 1, 0], [[0, 0.018], [0.025, 0.018], [0.025, 0]], chrome, { sides: 6 });
  }
  const [, high, ahead] = t.gun;
  // The waterway splits in a loop round the pivot, as on a deck gun.
  turned(mesh, [0, 0.08, 0], [0, 1, 0], [[0, 0.08], [high - 0.2, 0.08], [high - 0.2, 0.1], [high - 0.14, 0.1], [high - 0.14, 0]], brass, { sides: 14 });
  for (const s of [-1, 1]) {
    pipe(mesh, [[0, high - 0.09, 0], [s * 0.11, high - 0.08, 0], [s * 0.165, high - 0.03, ahead * 0.5], [s * 0.165, high, ahead]], 0.045, brass, { sides: 10 });
    turned(mesh, [s * 0.215, high, ahead], [s, 0, 0], [[0, 0.03], [0.02, 0.05], [0.05, 0.05], [0.05, 0]], gasket, { sides: 12 });
  }
  const gun = new MeshData();
  const b = t.barrel;
  turned(gun, [0, 0, 0], [1, 0, 0], [[-0.17, 0], [-0.17, 0.06], [0.17, 0.06], [0.17, 0]], brass, { sides: 14 });
  turned(gun, [0, 0, 0.16], [0, 0, -1], [[0, 0], [0, 0.06], [0.03, 0.085], [0.26, 0.085], [0.3, 0.07], [b - 0.2, 0.058], [b - 0.2, 0.075], [b - 0.14, 0.075], [b - 0.12, 0.06]], brass, { sides: 16 });
  turned(gun, [0, 0, 0.16], [0, 0, -1], [[b - 0.12, 0.068], [b + 0.08, 0.075], [b + 0.12, 0.09], [b + 0.16, 0.09], [b + 0.16, 0.055], [b + 0.05, 0.045], [b + 0.05, 0]], 0x2b2d30, { sides: 16 });
  // The aiming handles behind.
  for (const s of [-1, 1]) pipe(gun, [[s * 0.05, 0, 0.12], [s * 0.16, 0.02, 0.2], [s * 0.2, 0.03, 0.34]], 0.014, gasket, { sides: 6 });
  return { mesh, ring: t.ring, gun: { mesh: gun, pivot: t.gun } };
}

/** A gauge on a pump panel: a bright ring, a white face and its needle. */
function gauge(m: MeshData, skin: Skin, u: number, v: number, r: number, turn: number) {
  const o = disc(u, v, r, r > 0.1 ? 14 : 10);
  raise(m, skin, disc(u, v, r * 1.22, o.length), 0.006, chrome);
  patch(m, skin, o, 0xeef0ee, { off: 0.008, layer: 1 });
  seam(m, skin, [[u, v], [u + Math.cos(turn) * r * 0.75, v + Math.sin(turn) * r * 0.75]], r * 0.16, red, { off: 0.01 });
}

/** The chassis under a truck between its wheels' wells: rails, axles, tanks and a dark floor. */
function chassis(k: Shop, floor: number, half: number, z0: number, z1: number, well: number) {
  const { spec, fa, ra } = k;
  for (const [a, b] of [[z0, fa - well], [fa + well, ra - well], [ra + well, z1]]) if (b > a) lid(k.trim, [[0, floor, a], [half, floor, a], [half, floor, b], [0, floor, b]], -1, shadow);
  lid(k.trim, [[0, floor + 0.35, z0], [0.7, floor + 0.35, z0], [0.7, floor + 0.35, z1], [0, floor + 0.35, z1]], -1, shadow);
  pad(k.trim, [0.32, floor - 0.12, z0 + 0.1], [0.42, floor + 0.12, z1 - 0.1], 0.015, 0x25282a);
  for (const z of [fa, ra]) {
    pipe(k.one, [[-spec.track / 2 + 0.05, spec.wheelRadius, z], [spec.track / 2 - 0.05, spec.wheelRadius, z]], 0.07, 0x2b2d30, { sides: 8 });
    if (z === ra) turned(k.one, [0, spec.wheelRadius, z - 0.2], [0, 0, 1], [[0, 0], [0.04, 0.14], [0.2, 0.2], [0.36, 0.14], [0.4, 0]], 0x2b2d30, { sides: 12, soft: true });
  }
}

const steelWheel: WheelLook = { color: 0xc4cad0, rim: 0.62, spokes: 0, wide: [0, 0, 0], hub: 0.2, cap: 0x8f979d, holes: 10, hole: [0.72, 0.05] };

/** The outline of a windshield's right half, or any that starts at the middle: its corners rounded but for those there. */
const halfGlass = (points: P2[], r: number, edge = 0.035) => rounded(points, r, ([u]) => u <= edge + 1e-6);

function fireEngine(k: Shop): VehicleModel {
  const { spec, paint, fa, ra, nose, back } = k;
  const W = spec.width / 2 - 0.04,
    white = 0xf2f0ea;
  const face = nose + 0.27,
    rake = 0.42,
    roof = 2.62,
    cabBack = face + 3.3,
    end = back - 0.2,
    top = 2.52,
    low = 0.56;
  const r = 0.68,
    hub = spec.wheelRadius;
  const red2 = coat(paint, 0.3, 2.8);
  const { trim, skin, one } = k;

  // The cab: one wall round it, its face raked back over the windshield.
  const cab = wrap([[0, face], [W, face, 0.17], [W, cabBack, 0.13], [0, cabBack]], [[0, low], [0, roof, 0.1], [0.115, roof]], {
    warp: ([x, y, z]) => [x, y, z + rake * (Math.max(0, y - 1.7) / (roof - 1.7)) * Math.max(0, 1 - (z - face) / 1.5)],
  });
  const Y = cab.up;
  cab.vs.push(Y(1.67), Y(1.73));
  cab.us.push(cab.side(face + 0.8), cab.side(face + 1.5));
  const shield = halfGlass([[0.035, Y(1.77)], [cab.side(face + 0.36), Y(1.77)], [cab.side(face + 0.33), Y(2.47)], [0.035, Y(2.47)]], 0.07);
  const door = rounded([[cab.side(face + 0.62), Y(1.8)], [cab.side(face + 1.74), Y(1.8)], [cab.side(face + 1.74), Y(2.4)], [cab.side(face + 0.6), Y(2.4)]], 0.06);
  const crew = rounded([[cab.side(face + 2.2), Y(1.8)], [cab.side(face + 3.06), Y(1.8)], [cab.side(face + 3.06), Y(2.4)], [cab.side(face + 2.2), Y(2.4)]], 0.06);
  const grille = rect(-0.5, Y(0.9), 0.5, Y(1.52));
  const wheelAt = cab.side(fa);
  patch(skin, cab, rect(0, 0, cab.plan.length, cab.section.length), red2, { holes: [shield, door, crew, grille, archway(wheelAt, Y(hub), r, -1)] });
  lid(skin, cab.ring(cab.section.length), 1, red2);
  for (const g of [shield, door, crew]) glaze(trim, cab, g);
  k.wiper(cab, [0.34, Y(1.74)], [0.5, Y(2.02)], 0.62, 1.15);
  // White stripe, shut lines, handles and rails.
  const stripe = (s: Wrap, u0: number, u1: number, holes: P2[][] = []) => patch(trim, s, rect(u0, s.up(1.04), u1, s.up(1.21)), white, { off: 0.003, layer: 1, holes });
  stripe(cab, 0.98, cab.side(cabBack - 0.03), [archway(wheelAt, Y(hub), r + 0.09, -1)]);
  const lineAt = (z: number, a: number, b: number) => seam(trim, cab, [[cab.side(z), Y(a)], [cab.side(z), Y(b)]]);
  lineAt(face + 0.5, 1.32, 2.5);
  lineAt(face + 1.99, 1.34, 2.5);
  lineAt(face + 3.18, 0.64, 2.5);
  seam(trim, cab, [[cab.side(face + 0.5), Y(2.5)], [cab.side(face + 3.18), Y(2.5)]]);
  seam(trim, cab, [[cab.side(fa + r + 0.12), Y(0.64)], [cab.side(face + 3.18), Y(0.64)]]);
  for (const z of [face + 1.72, face + 2.96]) {
    recess(trim, cab, round(cab.side(z - 0.09), Y(1.4), cab.side(z + 0.09), Y(1.54), 0.02), -0.004, chrome);
    raise(trim, cab, round(cab.side(z - 0.06), Y(1.45), cab.side(z + 0.06), Y(1.49), 0.012), 0.03, gasket);
  }
  for (const [z, y0, y1] of [[face + 2.09, 1.28, 2.0], [face + 3.25, 1.0, 2.2]]) rail(trim, cab, cab.side(z), Y(y0), Y(y1));
  k.arch(cab, wheelAt, Y(hub), r, Y(low), 0.075, 0.022, tread);

  // The face: a bright-framed grille, and each side's four square lamps in a bright bezel.
  recess(one, cab, grille, 0.05, shadow);
  louvers(one, cab, [-0.49, Y(0.92), 0.49, Y(1.5)], 7, 0.045, 0x7c858b);
  rim(one, cab, grille, 0.045, 0.03, chrome, 0.02);
  const bezel = round(0.63, Y(1.0), 1.07, Y(1.45), 0.03);
  raise(trim, cab, bezel, 0.025, chrome, { edge: shade(chrome, -0.2) });
  for (const [u, v, tint] of [[0.655, 1.24, red], [0.865, 1.24, amber], [0.655, 1.035, clear], [0.865, 1.035, clear]] as [number, number, Tint][]) {
    const o = round(u, Y(v), u + 0.18, Y(v + 0.175), 0.02);
    raise(trim, cab, round(u - 0.01, Y(v - 0.01), u + 0.19, Y(v + 0.185), 0.025, 1), 0.028, gasket, { from: 0.02, bevel: 0.002 });
    raise(trim, cab, o, 0.036, tint, { from: 0.02, bevel: 0.012 });
    if (v < 1.1) k.headlit(cab, o, 0.042);
  }
  for (const u of [0, 0.24]) {
    raise(u ? trim : one, cab, round(u - 0.05, Y(2.535), u + 0.05, Y(2.575), 0.012, 1), 0.025, amber);
  }
  // The bumper: chrome, round at its corners, with a pair of horns let into it.
  const bumper = wrap([[0, nose + 0.02], [W + 0.02, nose + 0.02, 0.12], [W + 0.02, face + 0.12]], [[0.03, 0.44], [0, 0.48], [0, 0.76], [0.03, 0.79]]);
  bumper.vs.push(...bumper.section.bends);
  const horn = disc(0.52, bumper.up(0.62), 0.062, 16);
  patch(trim, bumper, rect(0, 0, bumper.plan.length, bumper.section.length), [shade(chrome, -0.22), shade(chrome, 0.06)], { holes: [horn] });
  recess(trim, bumper, horn, 0.08, shadow, 0x5a6167);
  rim(trim, bumper, horn, 0.018, 0.014, chrome);
  lid(trim, [...bumper.ring(bumper.section.length), [0, 0.79, face + 0.12]], 1, tread);
  lid(trim, [...bumper.ring(0), [0, 0.44, face + 0.12]], -1, shadow);
  raise(one, bumper, rect(-0.18, bumper.up(0.55), 0.18, bumper.up(0.69)), 0.02, 0x3b4146);
  pad(one, [-W + 0.1, 0.33, nose + 0.12], [W - 0.1, 0.46, face + 0.3], 0.03, gasket);

  // The body: a pump panel behind the cab, then three roll-up lockers and one across the back.
  const box = wrap([[0, cabBack + 0.03], [W, cabBack + 0.03, 0.06], [W, end, 0.06], [0, end]], [[0, 0.62], [0, top, 0.035], [0.045, top]]);
  const V = box.up,
    Z = box.side;
  const pump: P2[] = rect(Z(cabBack + 0.1), V(0.72), Z(cabBack + 1.4), V(2.38));
  const lockers: [number, number, number, number][] = [
    [Z(cabBack + 1.6), V(0.68), Z(cabBack + 2.72), V(2.36)],
    [Z(cabBack + 2.84), V(1.34), Z(cabBack + 4.32), V(2.36)],
    [Z(cabBack + 4.44), V(0.68), Z(end - 0.17), V(2.36)],
  ];
  const rear: [number, number, number, number] = [box.back(0.58), V(0.86), box.back(-0.58), V(2.24)];
  const rearWheel = Z(ra);
  patch(skin, box, rect(0, 0, box.plan.length, box.section.length), red2, { holes: [pump, ...lockers.map((l) => rect(...l)), rect(...rear), archway(rearWheel, V(hub), r, -1)] });
  for (const l of lockers) shutter(trim, box, l, tread);
  shutter(one, box, rear, tread);
  k.arch(box, rearWheel, V(hub), r, V(0.62), 0.075, 0.022, tread);
  stripe(box, Z(cabBack + 1.42), Z(cabBack + 1.57));
  for (const [z0, z1] of [[cabBack + 2.75, cabBack + 2.82]]) stripe(box, Z(z0), Z(z1));
  // The pump panel: brushed steel full of gauges, levers and couplings.
  recess(trim, box, pump, 0.03, [0x8c949a, 0xb4bbc1], chrome);
  rim(trim, box, pump, 0.03, 0.014, chrome, 0);
  const panel: Skin = { ...box, at: (u, v, off = 0) => box.at(u, v, off - 0.03) };
  const pu = (z: number) => Z(cabBack + 0.1 + z);
  gauge(trim, panel, pu(0.32), V(2.14), 0.13, 2.2);
  gauge(trim, panel, pu(0.72), V(2.14), 0.13, 0.9);
  for (let i = 0; i < 4; i++) gauge(trim, panel, pu(0.2 + i * 0.24), V(1.84), 0.066, 2.6 - i * 0.6);
  for (let i = 0; i < 5; i++) {
    const [u, v] = [pu(0.17 + i * 0.2), V(1.6)];
    recess(trim, panel, rect(u - 0.022, v - 0.06, u + 0.022, v + 0.06), -0.002, shadow);
    turned(trim, panel.at(u, v + 0.02), [1, 0, 0], [[0, 0.01], [0.07, 0.01], [0.07, 0.022], [0.1, 0.022], [0.1, 0]], i % 2 ? 0x2b2d30 : red, { sides: 8 });
  }
  const coupling = (z: number, y: number, size: number, tint: Color) =>
    turned(trim, panel.at(pu(z), V(y)), [1, 0, 0], [[0, size * 1.35], [0.02, size * 1.35], [0.02, size], [0.06, size, shade(tint, -0.2)], [0.06, size * 1.18], [0.085, size * 1.18, shade(tint, 0.1)], [0.085, size * 0.85], [0.045, size * 0.8, shadow], [0.045, 0, shadow]], tint, { sides: size > 0.1 ? 16 : 10 });
  coupling(0.62, 1.2, 0.13, brass);
  coupling(0.22, 1.28, 0.066, chrome);
  coupling(1.04, 1.28, 0.066, chrome);
  coupling(0.22, 0.98, 0.066, brass);
  coupling(1.04, 0.98, 0.066, red);
  for (const z of [0.09, 1.19]) rail(trim, panel, pu(z), V(0.86), V(1.5));
  // Diamond plate along the bottom edges, and mud flaps.
  for (const [z0, z1] of [[cabBack - 0.62, ra - r - 0.1], [ra + r + 0.1, end]]) pad(trim, [W - 0.28, 0.5, z0], [W + 0.022, 0.6, z1], 0.02, tread);
  for (const z of [fa + r + 0.06, ra + r + 0.05]) pad(trim, [W - 0.36, 0.2, z], [W - 0.03, 0.56, z + 0.018], 0.004, 0x1f2123);

  // The top: a hose bed full of folded hose between plated edges, and the ladder on its racks.
  const upper = flat([0, top, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0]);
  const bed = rect(-0.01, cabBack + 1.5, 0.72, end - 0.16);
  patch(skin, upper, rect(0, cabBack + 0.03, W - 0.044, end - 0.044), red2, { holes: [bed] });
  recess(trim, upper, rect(0, cabBack + 1.5, 0.72, end - 0.16), 0.2, shadow, 0x6b7278);
  for (let i = 0; i < 6; i++) pad(trim, [0.02 + i * 0.115, top - 0.16, cabBack + 1.55 + (i % 2) * 0.06], [0.02 + i * 0.115 + 0.1, top - 0.03, end - 0.2 - (i % 2) * 0.05], 0.035, i % 3 === 1 ? 0xb9a35c : 0xd2c9a8);
  for (const x of [0.76]) patch(trim, upper, rect(x, cabBack + 0.1, W - 0.05, end - 0.06), tread, { off: 0.004, layer: 1 });
  const ly = top + 0.28,
    [l0, l1] = [cabBack + 0.35, end + 0.02];
  for (const y of [ly - 0.045, ly + 0.045]) pipe(trim, [[0.45, y, l0], [0.45, y, l1]], 0.022, chrome, { sides: 6 });
  for (let z = l0 + 0.12; z < l1 - 0.05; z += 0.3) pipe(one, [[-0.45, ly, z], [0.45, ly, z]], 0.016, 0xaab1b7, { sides: 5, caps: false });
  for (const x of [0.3]) for (const y of [ly + 0.005]) pipe(trim, [[x, y, l0 + 0.25], [x, y, l1 - 0.35]], 0.018, 0xaab1b7, { sides: 6 });
  for (const z of [cabBack + 0.9, end - 0.6]) {
    pipe(one, [[-0.5, top, z], [-0.5, ly - 0.09, z], [0.5, ly - 0.09, z], [0.5, top, z]], 0.026, 0x6b7278, { sides: 6 });
    pipe(trim, [[0.5, ly - 0.09, z], [0.5, ly + 0.09, z]], 0.02, 0x6b7278, { sides: 6 });
  }

  // The back: lamps up each side, rails beside the door, markers over it, and a plated step.
  for (const [y, tint] of [[1.355, red], [1.2, amber], [1.045, clear]] as [number, Tint][]) {
    const o = round(box.back(0.97), V(y - 0.065), box.back(0.75), V(y + 0.065), 0.015);
    k.lens(box, o, tint, chrome);
    if (y > 1.3 || y < 1.1) continue;
    k.taillit(box, round(box.back(0.97), V(1.29), box.back(0.75), V(1.42), 0.015), 0.026);
  }
  rail(trim, box, box.back(0.66), V(1.0), V(2.07));
  for (const x of [0, 0.22]) raise(x ? trim : one, box, round(box.back(x + 0.05), V(2.36), box.back(x - 0.05), V(2.4), 0.012, 1), 0.025, red);
  pad(one, [-W - 0.01, 0.64, end - 0.02], [W + 0.01, 0.79, back - 0.02], 0.03, [shade(tread, -0.2), tread]);
  const step = flat([0, 0.79, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0]);
  for (let i = 0; i < 9; i++) patch(one, step, rect(-1.05 + i * 0.24, end + 0.04, -0.87 + i * 0.24, back - 0.05), shade(tread, i % 2 ? -0.12 : 0.1), { off: 0.002, layer: 1 });
  pad(one, [-W + 0.1, 0.34, end - 0.25], [W - 0.1, 0.46, back - 0.07], 0.02, gasket);
  pipe(trim, [[0.75, 0.42, end - 0.6], [0.75, 0.42, end + 0.08]], 0.05, chrome, { sides: 10 });

  // Mirrors on their long arms, the light bar, the beacons and the horns on the roof.
  for (const y of [1.8, 2.42]) pipe(trim, [cab.at(cab.side(face + 0.42), Y(y), 0), [W + 0.07, y, face + 0.2], [W + 0.075, y, face + 0.12]], 0.014, gasket, { sides: 6 });
  pad(trim, [W + 0.035, 1.76, face + 0.02], [W + 0.098, 2.46, face + 0.18], 0.028, [shade(chrome, -0.2), chrome]);
  pad(trim, [W + 0.045, 1.8, face + 0.178], [W + 0.09, 2.42, face + 0.184], 0.004, [0x33505e, 0x86a9b5]);
  const beacons = lightBar(k, roof, face + 1.05, 2.02, 0.42, 0.17);
  cornerBeacon(k, beacons.red, 0.88, top, end - 0.24, 0.13, 0.27);
  for (const z of [face + 1.7]) {
    turned(trim, [0.72, roof + 0.07, z], [0, 0, -1], [[-0.35, 0], [-0.35, 0.05], [-0.28, 0.05], [-0.24, 0.025], [0, 0.03], [0.1, 0.05], [0.16, 0.085], [0.1, 0.04, shadow], [0.1, 0, shadow]], chrome, { sides: 12 });
    pad(trim, [0.69, roof, z + 0.05], [0.75, roof + 0.05, z + 0.12], 0.008, gasket);
  }
  // The cannon's riser from the pump house.
  const [, ringY, ringZ] = spec.turret!.ring;
  pad(one, [-0.36, top, ringZ - 0.3], [0.36, ringY - 0.04, ringZ + 0.3], 0.03, [shade(tread, -0.15), tread]);
  turned(one, [0, ringY - 0.05, ringZ], [0, 1, 0], [[0, 0.16], [0.05, 0.16], [0.05, 0]], chrome, { sides: 18 });

  for (const z of [fa, ra]) wheelhouse(trim, 0.62, W - 0.002, hub, z, r, low);
  chassis(k, 0.6, W - 0.02, face + 0.05, end - 0.05, r);
  return k.finish(steelWheel, { beacons, turret: waterCannon(spec) });
}

/** A grab rail standing off a skin on two feet. */
function rail(m: MeshData, skin: Skin, u: number, v0: number, v1: number, tint: Color = chrome, off = 0.055) {
  pipe(m, [skin.at(u, v0, 0), skin.at(u, v0, off * 0.7), skin.at(u, v0 + 0.03, off), skin.at(u, v1 - 0.03, off), skin.at(u, v1, off * 0.7), skin.at(u, v1, 0)], 0.014, tint, { sides: 7, caps: false });
  for (const v of [v0, v1]) raise(m, skin, disc(u, v, 0.028, 6), 0.012, tint);
}

/** The wildland engine: a crew cab behind a long hood and round fenders, a brush guard, and lockers behind. */
function wildland(k: Shop): VehicleModel {
  const { spec, paint, fa, ra, nose, back, trim, skin, one } = k;
  const W = spec.width / 2 - 0.04,
    white = 0xf2f0ea;
  const face = nose + 0.18,
    cowl = fa + 1,
    rake = 0.45,
    roof = 2.55,
    cabBack = cowl + 2.45,
    end = back - 0.12,
    top = 2.25,
    hood = 1.85,
    low = 0.62;
  const r = 0.67,
    hub = spec.wheelRadius;
  const red2 = coat(paint, 0.4, 2.7);

  // The fenders, round at their corners, with the hood standing between them.
  const fender = wrap([[0, face], [W, face, 0.26], [W, cowl + 0.4, 0.02], [0, cowl + 0.4]], [[0, low + 0.1], [0, 1.45, 0.13], [0.14, 1.45]], {
    warp: ([x, y, z]) => [x, y + 0.14 * Math.max(0, (z - face) / (cowl - face)) * Math.max(0, (y - 1) / 0.45), z],
  });
  const F = fender.up;
  const front = fender.side(fa);
  patch(skin, fender, rect(0, 0, fender.side(cowl + 0.1), fender.section.length), red2, { holes: [archway(front, F(hub), r, -1)] });
  hoodTop(skin, fender, fender.side(cowl + 0.1), red2);
  k.arch(fender, front, F(hub), r, F(low + 0.12), 0.09, 0.035, 0x2b2d30);
  const nosePiece = wrap([[0, face - 0.03], [0.62, face - 0.03, 0.14], [0.89, cowl + 0.4, 0.02], [0, cowl + 0.4]], [[0, 0.95], [0, 1.77, 0.12], [0.13, 1.77]], {
    warp: ([x, y, z]) => [x, y + 0.13 * Math.max(0, Math.min(1, (z - face) / (cowl - face))) * Math.max(0, (y - 1.2) / 0.57), z],
  });
  const H = nosePiece.up;
  const grille = round(-0.5, H(1.02), 0.5, H(1.58), 0.05);
  patch(skin, nosePiece, rect(0, 0, nosePiece.side(cowl + 0.12), nosePiece.section.length), red2, { holes: [grille] });
  hoodTop(skin, nosePiece, nosePiece.side(cowl + 0.12), red2);
  recess(one, nosePiece, grille, 0.06, shadow);
  louvers(one, nosePiece, [-0.49, H(1.04), 0.49, H(1.56)], 6, 0.05, 0x9aa2a8);
  rim(one, nosePiece, grille, 0.05, 0.03, chrome, 0.02);
  // Vents down the hood's sides, its shut line and its latches.
  for (let i = 0; i < 5; i++) recess(trim, nosePiece, rect(nosePiece.side(cowl - 0.75 + i * 0.09), H(1.58), nosePiece.side(cowl - 0.71 + i * 0.09), H(1.7)), -0.003, shadow);
  // Lamps in the fenders' faces: a headlight and its turn signal in a bright surround.
  const bezel = round(0.66, F(1.06), 1.02, F(1.32), 0.04);
  raise(trim, fender, bezel, 0.02, chrome, { edge: shade(chrome, -0.25) });
  const head = round(0.68, F(1.08), 0.88, F(1.3), 0.03),
    turn = round(0.9, F(1.08), 1.0, F(1.3), 0.025);
  raise(trim, fender, head, 0.034, clear, { from: 0.018 });
  raise(trim, fender, turn, 0.034, amber, { from: 0.018 });
  k.headlit(fender, head, 0.038);

  // The cab: windshield raked back from the hood, two doors a side.
  const cab = wrap([[0, cowl], [W, cowl, 0.13], [W, cabBack, 0.13], [0, cabBack]], [[0, low + 0.04], [0, roof, 0.1], [0.115, roof]], {
    warp: ([x, y, z]) => [x, y, z + rake * (Math.max(0, y - hood) / (roof - hood)) * Math.max(0, 1 - (z - cowl) / 1.1)],
  });
  const Y = cab.up,
    Z = cab.side;
  cab.vs.push(Y(hood - 0.03), Y(hood + 0.03));
  cab.us.push(Z(cowl + 0.5), Z(cowl + 1.1));
  const shield = halfGlass([[0.035, Y(1.92)], [Z(cowl + 0.16), Y(1.92)], [Z(cowl + 0.16), Y(2.42)], [0.035, Y(2.42)]], 0.05);
  const door = rounded([[Z(cowl + 0.34), Y(1.86)], [Z(cowl + 1.16), Y(1.86)], [Z(cowl + 1.16), Y(2.4)], [Z(cowl + 0.36), Y(2.4)]], 0.05);
  const crew = round(Z(cowl + 1.33), Y(1.86), Z(cabBack - 0.22), Y(2.4), 0.05);
  patch(skin, cab, rect(0, 0, cab.plan.length, cab.section.length), red2, { holes: [shield, door, crew] });
  lid(skin, cab.ring(cab.section.length), 1, red2);
  for (const g of [shield, door, crew]) glaze(trim, cab, g);
  k.wiper(cab, [0.3, Y(1.9)], [0.46, Y(2.1)], 0.46, 1.05);
  for (const z of [cowl + 0.24, cowl + 1.245, cabBack - 0.13]) seam(trim, cab, [[Z(z), Y(0.72)], [Z(z), Y(2.46)]]);
  for (const y of [0.72, 2.46]) seam(trim, cab, [[Z(cowl + 0.24), Y(y)], [Z(cabBack - 0.13), Y(y)]]);
  for (const z of [cowl + 1.12, cabBack - 0.26]) {
    raise(trim, cab, round(Z(z - 0.09), Y(1.62), Z(z + 0.09), Y(1.74), 0.02, 1), 0.006, chrome);
    raise(trim, cab, round(Z(z - 0.06), Y(1.66), Z(z + 0.06), Y(1.7), 0.012, 1), 0.03, gasket);
  }
  for (const [z, y0, y1] of [[cowl + 1.31, 1.2, 1.95], [cabBack - 0.07, 1.0, 2.1]]) rail(trim, cab, Z(z), Y(y0), Y(y1));
  // A step under the doors, on brackets, over a fuel tank.
  pad(trim, [W - 0.26, 0.47, cowl + 0.2], [W + 0.03, 0.54, cabBack - 0.05], 0.02, tread);
  for (const z of [cowl + 0.6, cowl + 1.9]) pad(trim, [W - 0.12, 0.5, z], [W - 0.05, 0.68, z + 0.05], 0.01, gasket);
  const box = wrap([[0, cabBack + 0.08], [W, cabBack + 0.08, 0.06], [W, end, 0.06], [0, end]], [[0, 0.62], [0, top, 0.035], [0.045, top]]);
  const V = box.up,
    B = box.side;
  const lockers: [number, number, number, number][] = [
    [B(ra - 0.62), V(1.36), B(ra + 0.62), V(2.16)],
    [B(ra + 0.79), V(0.7), B(end - 0.1), V(2.16)],
  ];
  const rear: [number, number, number, number] = [box.back(0.62), V(1.0), box.back(-0.62), V(2.1)];
  const wheelAt = B(ra);
  patch(skin, box, rect(0, 0, box.plan.length, box.section.length), red2, { holes: [...lockers.map((l) => rect(...l)), rect(...rear), archway(wheelAt, V(hub), r, -1)] });
  for (const l of lockers) shutter(trim, box, l, tread);
  shutter(one, box, rear, tread);
  k.arch(box, wheelAt, V(hub), r, V(0.62), 0.09, 0.035, 0x2b2d30);
  // The white stripe, along the hood, cab and body.
  const stripe = (s: Wrap, u0: number, u1: number) => patch(trim, s, rect(u0, s.up(1.43), u1, s.up(1.56)), white, { off: 0.003, layer: 1 });
  stripe(cab, Z(cowl + 0.14), Z(cabBack - 0.13));
  stripe(box, B(cabBack + 0.14), B(ra - 0.66));

  // The top: a plated deck, the hose reel with its hose wound on, and the cannon's riser.
  const deck = flat([0, top, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0]);
  patch(skin, deck, rect(0, cabBack + 0.13, W - 0.044, end - 0.045), red2);
  patch(trim, deck, rect(0, cabBack + 0.18, W - 0.12, end - 0.12), tread, { off: 0.004, layer: 1 });
  const [reelY, reelZ] = [top + 0.33, end - 0.46];
  const coils: [number, number, Color?][] = [];
  for (let i = 0; i <= 11; i++) coils.push([0.1 * i - 0.55, i % 2 ? 0.345 : 0.31]);
  turned(one, [0, reelY, reelZ], [1, 0, 0], [[-0.55, 0.12], ...coils, [0.55, 0.12]], 0xa8231c, { sides: 18, soft: true });
  for (const s of [-1, 1]) {
    turned(one, [s * 0.57, reelY, reelZ], [s, 0, 0], [[-0.012, 0.1], [-0.012, 0.37], [0.012, 0.37], [0.012, 0.3], [0.004, 0.27], [0.004, 0.1], [0.05, 0.08], [0.05, 0]], gasket, { sides: 18 });
    pipe(one, [[s * 0.66, top, reelZ - 0.26], [s * 0.66, reelY, reelZ], [s * 0.66, top, reelZ + 0.26]], 0.025, chrome, { sides: 6 });
  }
  const [, ringY, ringZ] = spec.turret!.ring;
  pad(one, [-0.3, top, ringZ - 0.24], [0.3, top + 0.08, ringZ + 0.24], 0.02, [shade(tread, -0.15), tread]);
  turned(one, [0, top + 0.08, ringZ], [0, 1, 0], [[0, 0.16], [0.03, 0.16], [0.03, 0.085], [ringY - top - 0.13, 0.085], [ringY - top - 0.13, 0.15], [ringY - top - 0.08, 0.15], [ringY - top - 0.08, 0]], chrome, { sides: 14 });

  // The brush guard: a hoop and uprights round the lamps, on the bumper; a winch between the tow hooks.
  const g = nose + 0.05;
  pipe(one, [[-1.06, 1.0, g + 0.12], [-1.06, 1.42, g + 0.12], [-0.98, 1.5, g + 0.06], [-0.66, 1.52, g], [-0.62, 1.74, g], [-0.54, 1.8, g], [0.54, 1.8, g], [0.62, 1.74, g], [0.66, 1.52, g], [0.98, 1.5, g + 0.06], [1.06, 1.42, g + 0.12], [1.06, 1.0, g + 0.12]], 0.032, gasket, { sides: 8 });
  for (const y of [1.14, 1.34]) pipe(one, [[-1.06, y, g + 0.12], [-0.62, y, g], [0.62, y, g], [1.06, y, g + 0.12]], 0.02, gasket, { sides: 6 });
  for (const x of [0.24, 0.62]) pipe(trim, [[x, 0.9, g + 0.02], [x, x > 0.5 ? 1.54 : 1.8, g]], 0.024, gasket, { sides: 6 });
  const bumper = wrap([[0, nose + 0.02], [W, nose + 0.02, 0.12], [W, face + 0.18]], [[0.03, 0.6], [0, 0.64], [0, 0.9], [0.03, 0.94]]);
  bumper.vs.push(...bumper.section.bends);
  patch(trim, bumper, rect(0, 0, bumper.plan.length, bumper.section.length), [0x232527, 0x44484c]);
  lid(trim, [...bumper.ring(bumper.section.length), [0, 0.94, face + 0.18]], 1, 0x4a4f53);
  lid(trim, [...bumper.ring(0), [0, 0.6, face + 0.18]], -1, shadow);
  recess(one, bumper, rect(-0.3, bumper.up(0.68), 0.3, bumper.up(0.86)), -0.004, shadow);
  turned(one, [-0.24, 0.77, nose + 0.03], [1, 0, 0], [[0, 0], [0, 0.07], [0.48, 0.07], [0.48, 0]], 0x8f9498, { sides: 12 });
  for (const x of [0.5]) pipe(trim, [[x, 0.7, nose + 0.03], [x, 0.7, nose - 0.01], [x, 0.8, nose - 0.01], [x, 0.8, nose + 0.03]], 0.018, 0xb02a20, { sides: 6 });

  // The back: lamps, rails, a step and a hitch.
  for (const [y, tint] of [[1.245, red], [1.1, amber], [0.955, clear]] as [number, Tint][]) k.lens(box, round(box.back(0.95), V(y - 0.06), box.back(0.75), V(y + 0.06), 0.015), tint);
  k.taillit(box, round(box.back(0.95), V(1.185), box.back(0.75), V(1.305), 0.015), 0.026);
  rail(trim, box, box.back(0.69), V(1.3), V(2.05));
  pad(one, [-W + 0.06, 0.44, end - 0.2], [W - 0.06, 0.56, back - 0.03], 0.03, [shade(tread, -0.2), tread]);
  pad(one, [-W + 0.02, 0.62, end - 0.1], [W - 0.02, 0.78, end + 0.03], 0.02, gasket);
  for (const z of [fa + r + 0.06, ra + r + 0.05]) pad(trim, [W - 0.36, 0.22, z], [W - 0.03, 0.66, z + 0.018], 0.004, 0x1f2123);

  for (const y of [1.94, 2.38]) pipe(trim, [cab.at(Z(cowl + 0.27), Y(y), 0), [W + 0.05, y, cowl + 0.12], [W + 0.055, y, cowl + 0.06]], 0.013, gasket, { sides: 6 });
  pad(trim, [W + 0.02, 1.9, cowl - 0.02], [W + 0.075, 2.42, cowl + 0.12], 0.026, [shade(chrome, -0.2), chrome]);
  pad(trim, [W + 0.028, 1.94, cowl + 0.119], [W + 0.068, 2.38, cowl + 0.125], 0.004, [0x33505e, 0x86a9b5]);
  const barZ = cowl + rake + 0.6;
  const beacons = lightBar(k, roof, barZ, 1.9, 0.36, 0.15);
  cornerBeacon(k, beacons.red, 0.96, top, end - 0.14, 0.09, 0.21);
  for (const x of [0, 0.24]) raise(x ? trim : one, cab, round(x - 0.05, Y(2.462), x + 0.05, Y(2.5), 0.012, 1), 0.025, amber);
  // A snorkel up the windshield's post, for the creeks.
  pipe(one, [[0.98, 1.5, cowl - 0.05], [1.02, 1.95, cowl + 0.02], [1.02, 2.45, cowl + 0.3]], 0.045, gasket, { sides: 8 });

  for (const z of [fa, ra]) wheelhouse(trim, 0.6, W - 0.002, hub, z, r, low);
  chassis(k, 0.64, W - 0.03, face + 0.05, end - 0.05, r);
  return k.finish({ ...steelWheel, color: 0x8b9298, rim: 0.56, knobs: true, holes: 8 }, { beacons, turret: waterCannon(spec) });
}

/** A bus's folding door on the right side: two leaves of glass in rubber, set into the wall. */
function busDoor(k: Shop, skin: Skin, z0: number, z1: number, v0: number, v1: number, frame: Color) {
  const { one } = k;
  const hole = rect(z0, v0, z1, v1);
  recess(one, skin, hole, 0.045, shadow, gasket);
  rim(one, skin, hole, 0.03, 0.012, gasket, 0);
  const set: Skin = { ...skin, at: (u, v, off = 0) => skin.at(u, v, off - 0.045) };
  const mid = (z0 + z1) / 2;
  for (const [a, b] of [[z0, mid], [mid, z1]]) {
    const leaf = rect(a + 0.02, v0 + 0.03, b - 0.02, v1 - 0.03);
    const split = lerp(v0, v1, 0.4);
    const panes = [round(a + 0.075, split + 0.03, b - 0.075, v1 - 0.09, 0.03), round(a + 0.075, v0 + 0.12, b - 0.075, split - 0.03, 0.03)];
    patch(one, set, leaf, frame, { off: 0.012, holes: panes });
    for (const p of panes) glaze(one, { ...set, at: (u, v, off = 0) => set.at(u, v, off + 0.012) }, p, { frame: 0.015 });
    const u = a === z0 ? b - 0.045 : a + 0.045;
    rail(one, { ...set, at: (x, v, off = 0) => set.at(x, v, off + 0.012) }, u, lerp(v0, v1, 0.3), lerp(v0, v1, 0.62), 0xd8b23a, 0.04);
  }
  seam(one, set, [[mid, v0], [mid, v1]], 0.03, gasket, { off: 0.014 });
}

const busGlass = { frame: 0.02, high: 0.004, back: 0.01 };

/** The city bus: a low-floor forty-footer, black round its windows, its route lit over the windshield. */
function cityBus(k: Shop): VehicleModel {
  const { spec, paint, fa, ra, nose, back, trim, skin, skinOne, leftSkin, left, one } = k;
  const W = spec.width / 2 - 0.05,
    hub = spec.wheelRadius,
    r = 0.62,
    low = 0.34;
  const at = (u: number) => nose + u * spec.length;
  const front = nose + 0.1,
    rear = back - 0.08,
    roof = spec.height - 0.23;
  const white = coat(paint, 0.2, 3);
  const body = wrap([[0, front], [W, front, 0.24], [W, rear, 0.24], [0, rear]], [[0, low], [0, roof, 0.2], [0.23, roof]], {
    warp: ([x, y, z]) => [x, y, z + 0.09 * Math.max(0, (y - 1.3) / 1.6) * Math.max(0, 1 - (z - front) / 0.8)],
  });
  const Y = body.up,
    Z = body.side;
  body.vs.push(Y(1.27), Y(1.33));
  body.us.push(Z(front + 0.8));
  const shield = halfGlass([[0.03, Y(1.32)], [Z(at(0.034)), Y(1.32)], [Z(at(0.034)), Y(2.48)], [0.03, Y(2.48)]], 0.08);
  const sign = round(-0.88, Y(2.58), 0.88, Y(2.86), 0.03);
  const backGlass = round(body.back(1.0), Y(1.68), body.back(-1.0), Y(2.58), 0.07);
  const windows: [number, number][] = [[0.055, 0.14], [0.163, 0.282], [0.3, 0.41], [0.427, 0.535], [0.552, 0.667], [0.685, 0.8], [0.82, 0.932]];
  const wheels = [archway(Z(fa), Y(hub), r, -1), archway(Z(ra), Y(hub), r, -1)];
  const doorAt: [number, number] = [Z(nose + 0.42), Z(nose + 1.48)];
  const engine = rect(body.back(0.72), Y(0.72), body.back(-0.72), Y(1.28));
  const whole = rect(0, 0, body.plan.length, body.section.length);
  for (const side of [1, -1]) {
    const [s, t] = side > 0 ? [skinOne, one] : [leftSkin, left];
    const glass = windows.filter((_, i) => side < 0 || i).map(([a, b]) => round(Z(at(a)), Y(a < 0.06 ? 1.56 : 1.7), Z(at(b)), Y(2.46), 0.06));
    const door = side > 0 ? [rect(doorAt[0], Y(0.4), doorAt[1], Y(2.5))] : [];
    patch(s, body, whole, white, { holes: [shield, sign, backGlass, engine, ...glass, ...wheels, ...door] });
    // The black band the windows are set in, from the windshield to the back.
    const [b0, b1] = [side > 0 ? doorAt[1] + 0.03 : Z(at(0.04)), Z(at(0.975))];
    patch(t, body, round(b0, Y(1.5), b1, Y(2.6), 0.08), gasket, { off: 0.003, layer: 1, holes: glass });
    for (const g of glass) {
      glaze(t, body, g, { ...busGlass, color: 0x2c3033 });
      const [g0, g1] = [Math.min(...g.map((p) => p[0])), Math.max(...g.map((p) => p[0]))];
      // A tip-in pane along the top.
      if (g1 - g0 > 1.1) band(t, body, [[g0 + 0.02, Y(2.2)], [g1 - 0.02, Y(2.2)]], 0.002, [[g0 + 0.02, Y(2.235)], [g1 - 0.02, Y(2.235)]], 0.002, 0x2c3033, 'face', 3, false);
    }
    // The red stripe under them, panel joints and side markers.
    patch(t, body, rect(b0, Y(1.28), Z(rear - 0.24) + 0.3, Y(1.39)), 0xc8231c, { off: 0.003, layer: 1 });
    for (const u of [0.3, 0.41, 0.5, 0.59, 0.67]) seam(t, body, [[Z(at(u)), Y(0.4)], [Z(at(u)), Y(1.27)]], 0.008, shade(paint, -0.4));
    seam(t, body, [[Z(fa + r + 0.1), Y(0.84)], [Z(ra - r - 0.1), Y(0.84)]], 0.008, shade(paint, -0.4));
    for (const [u, y] of [[0.285, 0.55], [0.5, 0.55], [0.955, 0.6], [0.045, 2.75], [0.965, 2.75]]) raise(t, body, round(Z(at(u) - 0.07), Y(y - 0.03), Z(at(u) + 0.07), Y(y + 0.03), 0.015, 1), 0.022, amber);
  }
  lid(skin, body.ring(body.section.length), 1, white);
  busDoor(k, body, doorAt[0], doorAt[1], Y(0.4), Y(2.5), 0x34383b);
  for (const z of [fa, ra]) {
    k.arch(body, Z(z), Y(hub), r, Y(low), 0.07, 0.03, gasket);
    wheelhouse(trim, 0.62, W - 0.002, hub, z, r, low);
  }

  // The face: the windshield's two panes and long wipers, the lit route sign, lamps low down, the bumper.
  glaze(trim, body, shield, { frame: 0.035 });
  k.wiper(body, [0.42, Y(1.3)], [0.36, Y(1.78)], 0.95, 1.5);
  recess(one, body, sign, 0.03, 0x101112, gasket);
  rim(one, body, sign, 0.03, 0.01, gasket, 0);
  signText(one, body, '8 TOWN LOOP', -1, 0, Y(2.72) - 0.0825, 0.033, 0xffb12a, -0.022);
  const lampAt = round(0.62, Y(0.66), body.side(front + 0.42), Y(0.88), 0.03);
  raise(trim, body, lampAt, 0.012, gasket);
  for (const [u0, u1, tint] of [[0.65, 0.83, clear], [0.85, 1.03, clear]] as [number, number, Tint][]) {
    const o = round(u0, Y(0.685), u1, Y(0.855), 0.03);
    raise(trim, body, o, 0.03, tint, { from: 0.01 });
    k.headlit(body, o, 0.034);
  }
  raise(trim, body, round(body.side(front + 0.17), Y(0.685), body.side(front + 0.39), Y(0.855), 0.03), 0.026, amber, { from: 0.01 });
  seam(one, body, [[-0.55, Y(0.66)], [-0.55, Y(1.14)], [0.55, Y(1.14)], [0.55, Y(0.66)]], 0.008, shade(paint, -0.4), { closed: true });
  for (const [z, dir, high] of [[nose + 0.02, 1, 0.58], [back - 0.02, -1, 0.56]] as const) {
    const bumper = wrap(dir > 0 ? [[0, z], [W + 0.03, z, 0.2], [W + 0.03, z + 0.5]] : [[0, z - 0.42], [W + 0.03, z - 0.42, 0.01], [W + 0.03, z, 0.2], [0, z]], [[0.02, 0.31], [0, 0.34], [0, high - 0.03], [0.03, high]]);
    bumper.vs.push(...bumper.section.bends);
    const u0 = dir > 0 ? 0 : bumper.side(z - 0.4);
    patch(trim, bumper, rect(u0, 0, bumper.plan.length, bumper.section.length), [0x1c1e20, 0x35393c]);
    const ring = bumper.ring(bumper.section.length);
    lid(trim, dir > 0 ? [...ring, [0, high, z + 0.5]] : [[0, high, z - 0.42], ...ring.slice(2)], 1, 0x3a3f42);
    seam(trim, bumper, [[u0, bumper.up(0.45)], [bumper.plan.length, bumper.up(0.45)]], 0.02, 0x101112);
  }

  // The back: its window, the engine's louvered door, stacked round lamps and markers.
  glaze(one, body, backGlass, { frame: 0.05 });
  recess(one, body, engine, 0.03, shadow, gasket);
  louvers(one, body, [body.back(0.7), Y(0.74), body.back(-0.7), Y(1.26)], 9, 0.028, 0xb9c0c4);
  rim(one, body, engine, 0.02, 0.01, shade(paint, -0.25), 0);
  patch(one, body, rect(body.back(0.99), Y(1.42), body.back(-0.99), Y(1.53)), 0xc8231c, { off: 0.003, layer: 1 });
  const stack = round(body.back(1.0), Y(0.68), body.back(0.78), Y(1.32), 0.04);
  raise(trim, body, stack, 0.012, gasket);
  for (const [y, tint] of [[1.21, 0xc4211c], [1.0, amber], [0.79, 0xdde3e6]] as const) {
    const c = body.at(body.back(0.89), Y(y), 0.01),
      n = body.normal(body.back(0.89), Y(y));
    turned(trim, c, n, [[0, 0.09], [0.018, 0.088], [0.028, 0.06, shade(tint, 0.12)], [0.032, 0, shade(tint, 0.25)]], tint, { sides: 14 });
  }
  k.taillit(body, disc(body.back(0.89), Y(1.21), 0.085, 12), 0.046);
  for (const x of [0, 0.16, 0.92]) for (const u of [body.back(x), x]) raise(x ? trim : one, body, round(u - 0.045, Y(2.785 + (u === x && x < 0.9 ? 0.085 : 0)), u + 0.045, Y(2.825 + (u === x && x < 0.9 ? 0.085 : 0)), 0.012, 1), 0.02, u === x ? amber : red);
  raise(one, body, round(-0.17 + body.plan.length, Y(1.32), 0.17 + body.plan.length, Y(1.4), 0.01, 1), 0.01, 0xf3f1ea);

  // The roof: the air conditioner's fairing with its grilles, a hatch at each end.
  const unit = wrap([[0, at(0.42)], [0.62, at(0.42), 0.13], [0.62, at(0.67), 0.13], [0, at(0.67)]], [[0, roof - 0.02], [0.09, spec.height - 0.01, 0.04], [0.13, spec.height - 0.01]], {
    warp: ([x, y, z]) => [x, y, z + 0.32 * Math.max(0, (y - roof) / 0.23) * (z < at(0.5) ? 1 : z > at(0.6) ? -0.6 : 0)],
  });
  patch(skin, unit, rect(0, 0, unit.plan.length, unit.section.length), white);
  lid(skin, unit.ring(unit.section.length), 1, white);
  const upper = flat([0, spec.height - 0.01, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0]);
  for (let i = 0; i < 2; i++) {
    const z = at(0.5) + i * 0.75;
    recess(one, upper, round(-0.36, z, 0.36, z + 0.6, 0.06), -0.002, 0x23272a);
    for (let j = 1; j < 6; j++) patch(one, upper, rect(-0.34, z + j * 0.1 - 0.02, 0.34, z + j * 0.1 + 0.02), 0x6b7378, { off: 0.006, layer: 2 });
  }
  for (const u of [0.13, 0.86]) pad(one, [-0.4, roof, at(u) - 0.35], [0.4, roof + 0.05, at(u) + 0.35], 0.03, white);

  // Mirrors hung from curved arms.
  pipe(trim, [body.at(body.side(front + 0.3), Y(2.6), 0), [W + 0.05, 2.62, front + 0.12], [W + 0.075, 2.56, front + 0.02], [W + 0.08, 2.46, front - 0.0]], 0.018, gasket, { sides: 7 });
  pad(trim, [W + 0.03, 2.08, front - 0.06], [W + 0.115, 2.5, front + 0.09], 0.035, gasket);
  pad(trim, [W + 0.042, 2.12, front + 0.089], [W + 0.104, 2.46, front + 0.095], 0.004, [0x33505e, 0x86a9b5]);
  chassis(k, 0.36, W - 0.02, front + 0.1, rear - 0.1, r);
  return k.finish(steelWheel);
}

/** The school bus: a round-roofed body behind a snub hood, black rails down its sides, lights at its corners. */
function schoolBus(k: Shop): VehicleModel {
  const { spec, paint, fa, ra, nose, back, trim, skin, skinOne, leftSkin, left, one } = k;
  const W = spec.width / 2 - 0.05,
    hub = spec.wheelRadius,
    r = 0.62;
  const at = (u: number) => nose + u * spec.length;
  // Behind the front wheel, as on the sheet.
  const front = fa + r + 0.07,
    rear = back - 0.08,
    top = spec.height,
    low = 0.5;
  const yellow = coat(paint, 0.3, 3.2);
  const bodyOf = hoop([[W, low], [W, 2.77, 0.2], [0.84, 2.985], [0.45, 3.137], [0, top]], [front, front + 0.03, front + 0.1, rear - 0.1, rear - 0.03, rear], (z) => {
    const d = Math.min(z - front, rear - z);
    return d < 0.1 ? 0.07 * (1 - Math.sqrt(Math.max(0, 1 - ((0.1 - d) / 0.1) ** 2))) : 0;
  });
  const Y = bodyOf.up;
  // Windows, each with a rail across its middle where its top half slides down.
  const windows: [number, number][] = [[0.207, 0.268], [0.297, 0.362], [0.376, 0.44], [0.453, 0.516], [0.53, 0.592], [0.606, 0.667], [0.681, 0.742], [0.756, 0.818], [0.832, 0.893], [0.907, 0.965]];
  const doorAt: [number, number] = [front + 0.07, front + 1.0];
  const rearWheel = archway(ra, Y(hub), r, -1);
  for (const side of [1, -1]) {
    const [s, t] = side > 0 ? [skinOne, one] : [leftSkin, left];
    const glass = windows.filter(([a]) => side < 0 || a > 0.28).map(([a, b]) => round(at(a), Y(1.95), at(b), Y(2.64), 0.035, 2));
    const door = side > 0 ? [rect(doorAt[0], Y(0.62), doorAt[1], Y(2.66))] : [];
    patch(s, bodyOf, rect(front, 0, rear, bodyOf.profile.length), yellow, { holes: [...glass, ...door, rearWheel] });
    for (const g of glass) {
      glaze(t, bodyOf, g, { frame: 0.018, high: 0.004, back: 0.012 });
      const [g0, g1] = [g.reduce((m, p) => Math.min(m, p[0]), 99), g.reduce((m, p) => Math.max(m, p[0]), -99)];
      raise(t, bodyOf, rect(g0 + 0.005, Y(2.295), g1 - 0.005, Y(2.325)), 0.004, 0x8c9296, { from: -0.012, bevel: 0 });
    }
    // Black rub rails, raised, the length of the body.
    const from = side > 0 ? doorAt[1] + 0.05 : front + 0.12;
    for (const [y, h] of [[1.81, 0.07], [1.385, 0.09], [0.955, 0.09]]) {
      const spans: [number, number][] = y - h / 2 > hub + r + 0.02 ? [[from, rear - 0.1]] : [[from, ra - r - 0.12], [ra + r + 0.12, rear - 0.1]];
      for (const [a, b] of spans) {
        raise(t, bodyOf, rect(a, Y(y - h / 2), b, Y(y + h / 2)), 0.022, 0x26282a, { bevel: 0.012 });
        seam(t, bodyOf, [[a + 0.02, Y(y)], [b - 0.02, Y(y)]], 0.012, 0x101112, { off: 0.023 });
      }
    }
    for (const z of [2.6, 3.9, 5.2, 6.5, 7.8]) if (nose + z > from + 0.3) seam(t, bodyOf, [[nose + z, Y(2.72)], [nose + z, bodyOf.profile.length]], 0.008, shade(paint, -0.25));
    seam(t, bodyOf, [[from, Y(2.72)], [rear - 0.1, Y(2.72)]], 0.02, 0x26282a);
    // The battery box and the fuel door, low down.
    for (const z of [front + 1.1, front + 1.75]) {
      seam(t, bodyOf, [[z, Y(0.56)], [z + 0.6, Y(0.56)], [z + 0.6, Y(0.87)], [z, Y(0.87)]], 0.01, shade(paint, -0.45), { closed: true });
      raise(t, bodyOf, rect(z + 0.26, Y(0.62), z + 0.34, Y(0.66)), 0.012, gasket);
    }
  }
  busDoor(k, bodyOf, doorAt[0], doorAt[1], Y(0.62), Y(2.66), 0x26282a);
  k.arch(bodyOf, ra, Y(hub), r, Y(low), 0.09, 0.03, shade(paint, -0.12));
  wheelhouse(trim, 0.6, W - 0.002, hub, ra, r, low);

  // The two ends: flat faces under the roof's arch.
  const ends = [front, rear].map((z, i) => flat([0, 0, z], [1, 0, 0], [0, 1, 0], [0, 0, i ? 1 : -1]));
  const outline = (z: number): P2[] => [[0, low + 0.07], ...bodyOf.ring(z).map(([x, y]): P2 => [x, y])];
  const shield = halfGlass([[0.035, 1.93], [1.02, 1.93], [1.02, 2.56], [0.035, 2.56]], 0.07);
  patch(skin, ends[0], outline(front), yellow, { holes: [shield] });
  glaze(trim, ends[0], shield, { frame: 0.04 });
  k.wiper(ends[0], [0.75, 1.9], [0.52, 2.12], 0.55, 2.35);
  const emergency = rect(-0.41, 0.78, 0.41, 2.64),
    doorGlass = round(-0.31, 1.95, 0.31, 2.5, 0.06),
    sideGlass = round(0.55, 1.95, 1.0, 2.5, 0.06);
  patch(skin, ends[1], outline(rear), yellow, { holes: [doorGlass, sideGlass] });
  glaze(one, ends[1], doorGlass);
  glaze(trim, ends[1], sideGlass);
  seam(one, ends[1], emergency, 0.022, gasket, { closed: true });
  raise(one, ends[1], rect(0.2, 1.6, 0.31, 1.78), 0.03, gasket);
  for (const y of [1.0, 1.75, 2.3]) raise(one, ends[1], rect(-0.47, y, -0.4, y + 0.1), 0.02, 0x3a3e41);
  for (const y of [1.385, 0.955]) raise(trim, ends[1], rect(0.5, y - 0.045, W - 0.08, y + 0.045), 0.022, 0x26282a, { bevel: 0.012 });
  // Round stop and tail lamps, square ones under them, and the reflectors.
  const round2 = (skinAt: Skin, x: number, y: number, r0: number, tint: Color, out = 0) => {
    rim(trim, skinAt, disc(x, y, r0, 14), 0.02, 0.022 + out, gasket, 0);
    const n = skinAt.normal(0, 0);
    turned(trim, skinAt.at(x, y, 0.01 + out), n, [[0, r0], [0.02, r0 * 0.92], [0.034, r0 * 0.55, shade(tint, 0.12)], [0.038, 0, shade(tint, 0.25)]], tint, { sides: 14, soft: true });
  };
  round2(ends[1], 0.66, 1.62, 0.085, 0xc4211c);
  round2(ends[1], 0.92, 1.62, 0.085, 0xc4211c);
  k.taillit(ends[1], disc(0.92, 1.62, 0.08, 12), 0.05);
  k.taillit(ends[1], disc(0.66, 1.62, 0.08, 12), 0.05);
  k.lens(ends[1], round(0.86, 1.1, 1.04, 1.2, 0.02), 0xdde3e6, gasket);
  k.lens(ends[1], round(0.66, 1.1, 0.82, 1.2, 0.02), amber, gasket);

  // Over each end the words, between a red and an amber lamp on black, flashed while it unloads.
  const beacons = { red: new MeshData(), blue: new MeshData() };
  ends.forEach((e, i) => {
    const y = 2.8;
    const boards = rect(-0.44, y - 0.12, 0.44, y + 0.12);
    raise(one, e, boards, 0.02, paint, { edge: shade(paint, -0.4) });
    raise(trim, e, round(0.47, y - 0.14, 0.95, y + 0.11, 0.04), 0.025, gasket);
    round2(e, 0.6, y - 0.015, 0.085, amber, 0.02);
    round2(e, 0.82, y - 0.015, 0.085, 0xb01c17, 0.02);
    for (const s of [-1, 1]) {
      const lit = (s < 0) === (i === 0) ? beacons.red : beacons.blue;
      turned(lit, e.at(s * 0.82, y - 0.015, 0.032), e.normal(0, 0), [[0, 0.09], [0.022, 0.084], [0.036, 0.05], [0.042, 0]], 0xff2a1c, { sides: 14, soft: true });
    }
    const words = 'SCHOOL BUS',
      wide = textWidth(words),
      dot = 0.8 / wide;
    signText(one, e, words, i ? 1 : -1, 0, y - 2.5 * dot, dot, 0x17181a, 0.022);
  });
  for (const x of [0, 0.2]) for (const z of [front + 0.16, rear - 0.16]) pad(x ? trim : one, [x - 0.05, top - 0.03 - x * 0.08, z - 0.04], [x + 0.05, top + 0.03 - x * 0.08, z + 0.04], 0.015, amber);
  for (const u of [0.36, 0.63]) pad(one, [-0.32, top - 0.02, at(u) - 0.3], [0.32, top + 0.035, at(u) + 0.3], 0.025, yellow);

  // The hood and fenders ahead of the body.
  const fender = wrap([[0, nose + 0.13], [W, nose + 0.13, 0.24], [W, front + 0.4, 0.02], [0, front + 0.4]], [[0, 0.72], [0, 1.4, 0.12], [0.13, 1.4]], {
    warp: ([x, y, z]) => [x, y + 0.2 * Math.max(0, (z - nose - 0.13) / (front - nose)) * Math.max(0, (y - 1) / 0.4), z],
  });
  const F = fender.up,
    wheelAt = fender.side(fa);
  patch(skin, fender, rect(0, 0, fender.side(front + 0.04), fender.section.length), yellow, { holes: [archway(wheelAt, F(hub), r, -1)] });
  hoodTop(skin, fender, fender.side(front + 0.04), yellow);
  k.arch(fender, wheelAt, F(hub), r, F(0.72), 0.08, 0.025, shade(paint, -0.12));
  wheelhouse(trim, 0.6, W - 0.002, hub, fa, r, 0.62);
  const hood = wrap([[0, nose + 0.09], [0.6, nose + 0.09, 0.13], [0.92, front + 0.4, 0.02], [0, front + 0.4]], [[0, 0.8], [0, 1.68, 0.14], [0.125, 1.7]], {
    warp: ([x, y, z]) => [x, y + 0.2 * Math.max(0, (z - nose - 0.09) / (front - nose)) * Math.max(0, (y - 1.1) / 0.6), z],
  });
  const H = hood.up,
    grille = round(-0.46, H(0.98), 0.46, H(1.5), 0.04);
  patch(skin, hood, rect(0, 0, hood.side(front + 0.03), hood.section.length), yellow, { holes: [grille] });
  hoodTop(skin, hood, hood.side(front + 0.03), yellow);
  recess(one, hood, grille, 0.06, shadow);
  louvers(one, hood, [-0.45, H(1.0), 0.45, H(1.48)], 7, 0.05, 0x3a3f42);
  rim(one, hood, grille, 0.035, 0.02, gasket, 0.02);
  const head = round(0.68, F(1.0), 0.97, F(1.24), 0.03);
  k.lens(fender, head, clear, gasket, 0.03);
  k.headlit(fender, head, 0.036);
  k.lens(fender, round(fender.side(nose + 0.34), F(1.0), fender.side(nose + 0.5), F(1.22), 0.025), amber, gasket);
  seam(trim, hood, [[hood.side(front - 0.02), H(0.95)], [hood.side(front - 0.02), hood.section.length]], 0.012);
  pad(trim, [0.84, 1.3, front - 0.4], [0.9, 1.36, front - 0.28], 0.01, gasket);

  // Bumpers.
  for (const [z, dir] of [[nose + 0.02, 1], [back - 0.02, -1]] as const) {
    const bumper = wrap(dir > 0 ? [[0, z], [W + 0.03, z, 0.1], [W + 0.03, z + 0.4]] : [[0, z - 0.26], [W + 0.03, z - 0.26, 0.01], [W + 0.03, z, 0.05], [0, z]], [[0.02, 0.46], [0, 0.49], [0, 0.75], [0.02, 0.78]]);
    bumper.vs.push(...bumper.section.bends);
    const u0 = dir > 0 ? 0 : bumper.side(z - 0.25);
    patch(trim, bumper, rect(u0, 0, bumper.plan.length, bumper.section.length), [0x1c1e20, 0x35393c]);
    const ring = bumper.ring(bumper.section.length);
    lid(trim, dir > 0 ? [...ring, [0, 0.78, z + 0.4]] : [[0, 0.78, z - 0.26], ...ring.slice(2)], 1, 0x3a3f42);
    if (dir > 0) for (const s of [0.42]) recess(trim, bumper, rect(s - 0.09, bumper.up(0.58), s + 0.09, bumper.up(0.66)), -0.003, 0x0c0d0e);
    const mid = dir > 0 ? 0 : bumper.plan.length;
    raise(one, bumper, round(mid - 0.17, bumper.up(0.55), mid + 0.17, bumper.up(0.7), 0.01, 1), 0.012, 0xf3f1ea);
  }
  // The stop arm on the driver's side, a red octagon rimmed in white on its hinge.
  const arm: Skin = { ...bodyOf, at: (u, v, off = 0) => bodyOf.at(u, v, off + 0.022) };
  const [stopZ, stopY] = [at(0.235), 1.58];
  raise(left, bodyOf, rect(stopZ - 0.36, Y(stopY - 0.1), stopZ - 0.16, Y(stopY + 0.1)), 0.03, gasket);
  const octagon = (r0: number) => disc(stopZ, Y(stopY), r0, 8, Math.PI / 8);
  raise(left, bodyOf, octagon(0.215), 0.022, 0xf3f1ea, { edge: 0x9aa0a4, bevel: 0.004 });
  patch(left, bodyOf, octagon(0.195), 0xb8201a, { off: 0.024, layer: 2 });
  const lit = new MeshData();
  patch(lit, arm, octagon(0.19), 0xe0221c, { off: 0.006 });
  beacons.red.append(turnedOver(lit));
  signText(left, arm, 'STOP', 1, stopZ, Y(stopY) - 0.05, 0.02, 0xf3f1ea, 0.008);

  // Mirrors: a pair on loops by the windshield, and round ones out on the fenders.
  pipe(trim, [ends[0].at(1.02, 2.6, 0), [W + 0.03, 2.62, front - 0.1], [W + 0.075, 2.56, front - 0.16], [W + 0.075, 1.86, front - 0.16], [W + 0.03, 1.8, front - 0.1], ends[0].at(1.04, 1.82, 0)], 0.014, gasket, { sides: 6 });
  pad(trim, [W + 0.03, 2.0, front - 0.2], [W + 0.1, 2.5, front - 0.09], 0.03, gasket);
  pad(trim, [W + 0.04, 2.04, front - 0.091], [W + 0.09, 2.46, front - 0.085], 0.004, [0x33505e, 0x86a9b5]);
  pipe(trim, [[0.86, 1.42, nose + 0.42], [0.95, 1.72, nose + 0.26], [0.97, 1.8, nose + 0.22]], 0.012, gasket, { sides: 6 });
  turned(trim, [0.97, 1.84, nose + 0.17], [0, 0, 1], [[0, 0], [0.01, 0.06], [0.05, 0.1], [0.08, 0.105], [0.08, 0, 0x86a9b5]], gasket, { sides: 12, soft: false });
  for (const z of [fa + r + 0.02, ra + r + 0.05]) pad(trim, [W - 0.4, 0.18, z], [W - 0.04, 0.6, z + 0.018], 0.004, 0x1f2123);
  pipe(trim, [[0.72, 0.42, ra + 0.8], [0.72, 0.42, back + 0.0]], 0.045, 0x8c9398, { sides: 10 });
  chassis(k, 0.52, W - 0.03, nose + 0.2, rear - 0.05, r);
  return k.finish({ ...steelWheel, color: 0x3a3d40, cap: 0x26282a, rim: 0.58, holes: 5, hole: [0.7, 0.075] }, { beacons });
}

const trucks: Partial<Record<CarSpec['style'], (k: Shop) => VehicleModel>> = { fireEngine, wildland, bus: cityBus, schoolBus };

export const hasTruckBody = (spec: CarSpec) => Object.hasOwn(trucks, spec.style);

/** A truck's detailed body, or null if it has none. */
export function closeTruck(spec: CarSpec, paint: Color, plain: VehicleModel): VehicleModel | null {
  // The rescue truck's markings are painted on its plain body.
  if (!hasTruckBody(spec) || isLivery(paint)) return null;
  return trucks[spec.style]!(new Shop(spec, paint, plain));
}
