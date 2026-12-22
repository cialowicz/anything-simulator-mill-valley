// What the close-up bodies of trucks and other vehicles built by hand share
// (specs/50-vehicle-silhouettes.md#other-vehicles-up-close): the meshes one is drawn in, its lamps,
// arches, chassis and rails.
import type { CarSpec } from '../../gameplay/vehicles';
import { shade } from '../lowpoly';
import { closeWheel, face, rounded, type WheelLook } from './close-kit';
import { archway, band, chrome, disc, gasket, lerp, lid, MeshData, pad, patch, pipe, raise, rim, shadow, turned, turnedOver, type Color, type P2, type Skin, type Tint, type Vec3 } from './close-skin';
import { markPaint } from './glass';
import { rearLamps } from './headlight-pool';
import type { VehicleModel } from './types';

export const amber = 0xf59624,
  red = 0xc4211c,
  clear: [Color, Color] = [0xaab4ba, 0xf6f8f9],
  brass = 0xc9a245,
  tread = 0xa9b0b6;

/** The meshes a body is drawn in: the right half, mirrored at the end, and what there's one of. */
export class Shop {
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

  /** The whole vehicle; `shiny` unless its paint is flat, as the army's is. */
  finish(look: WheelLook, extra: Partial<VehicleModel> = {}, shiny = true): VehicleModel {
    if (shiny) for (const m of [this.skin, this.skinOne, this.leftSkin]) if (m.vertexCount) markPaint(m, this.paint);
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
export function dome(m: MeshData, [x0, y0, z0]: Vec3, [x1, y1, z1]: Vec3, color: Color) {
  pad(m, [x0, y0, z0], [x1, y1, z1], Math.min(0.05, (y1 - y0) * 0.4), [shade(color, -0.35), shade(color, 0.1)]);
}

/** The chassis under a truck between its wheels' wells: rails, axles, tanks and a dark floor. */
export function chassis(k: Shop, floor: number, half: number, z0: number, z1: number, well: number) {
  const { spec, fa, ra } = k;
  for (const [a, b] of [[z0, fa - well], [fa + well, ra - well], [ra + well, z1]]) if (b > a) lid(k.trim, [[0, floor, a], [half, floor, a], [half, floor, b], [0, floor, b]], -1, shadow);
  lid(k.trim, [[0, floor + 0.35, z0], [0.7, floor + 0.35, z0], [0.7, floor + 0.35, z1], [0, floor + 0.35, z1]], -1, shadow);
  pad(k.trim, [0.32, floor - 0.12, z0 + 0.1], [0.42, floor + 0.12, z1 - 0.1], 0.015, 0x25282a);
  for (const z of [fa, ra]) {
    pipe(k.one, [[-spec.track / 2 + 0.05, spec.wheelRadius, z], [spec.track / 2 - 0.05, spec.wheelRadius, z]], 0.07, 0x2b2d30, { sides: 8 });
    if (z === ra) turned(k.one, [0, spec.wheelRadius, z - 0.2], [0, 0, 1], [[0, 0], [0.04, 0.14], [0.2, 0.2], [0.36, 0.14], [0.4, 0]], 0x2b2d30, { sides: 12, soft: true });
  }
}

export const steelWheel: WheelLook = { color: 0xc4cad0, rim: 0.62, spokes: 0, wide: [0, 0, 0], hub: 0.2, cap: 0x8f979d, holes: 10, hole: [0.72, 0.05] };

/** The outline of a windshield's right half, or any that starts at the middle: its corners rounded but for those there. */
export const halfGlass = (points: P2[], r: number, edge = 0.035) => rounded(points, r, ([u]) => u <= edge + 1e-6);

/** A grab rail standing off a skin on two feet. */
export function rail(m: MeshData, skin: Skin, u: number, v0: number, v1: number, tint: Color = chrome, off = 0.055) {
  pipe(m, [skin.at(u, v0, 0), skin.at(u, v0, off * 0.7), skin.at(u, v0 + 0.03, off), skin.at(u, v1 - 0.03, off), skin.at(u, v1, off * 0.7), skin.at(u, v1, 0)], 0.014, tint, { sides: 7, caps: false });
  for (const v of [v0, v1]) raise(m, skin, disc(u, v, 0.028, 6), 0.012, tint);
}

/** The inside of an angular wheel opening on the right side, from the wall at `x1` in to `x0`; `line` is [z, y] from one foot over the top to the other. */
export function housing(m: MeshData, x0: number, x1: number, line: P2[], tint: Color = 0x1a1c1e) {
  const [z, y] = [(line[0][0] + line[line.length - 1][0]) / 2, line[0][1]];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    face(m, [[x0, a[1], a[0]], [x1, a[1], a[0]], [x1, b[1], b[0]], [x0, b[1], b[0]]], tint, [0, y - (a[1] + b[1]) / 2, z - (a[0] + b[0]) / 2]);
  }
  face(m, line.map(([w, h]): Vec3 => [x0, h, w]), tint, [1, 0, 0]);
}
