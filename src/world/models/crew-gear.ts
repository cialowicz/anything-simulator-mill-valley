// What marks two crews out at a glance (specs/42-jobs.md#air-attack): a firefighter's helmet, banded
// coat and radio, and a loadmaster's hi-vis vest, headset and coiled tie-down strap.
import { MeshData, shade, type Vec3 } from '../lowpoly';
import { skullCover, type Body } from './body-shell';
import type { PersonLook } from './types';

const silver = 0xdfe3e6;
export const vestOrange = 0xff6a1c;

/** A band round a body part, `y0` to `y1`: the part's rounded outline, half-sizes `w` by `d`, a little proud of it. */
export function hoop(m: MeshData, y0: number, y1: number, w: number, d: number, sides = 8) {
  const ring = (y: number): Vec3[] =>
    Array.from({ length: sides }, (_, i) => {
      const a = (i / sides) * Math.PI * 2;
      const c = Math.cos(a),
        s = Math.sin(a);
      return [w * Math.sign(c) * Math.abs(c) ** (2 / 2.3), y, d * Math.sign(s) * Math.abs(s) ** (2 / 2.3)];
    });
  m.loft([ring(y0), ring(y1)], silver, false);
}

/** The helmet or headset that goes with the uniform, on the head. */
export function crewHeadGear(head: MeshData, look: PersonLook, b: Body) {
  const { s, cy, rx, ry, rz, hairCap } = b;
  if (look.uniform === 'fire' || look.helmet === 'crew') {
    const red = look.uniform === 'fire' ? (look.cap ?? 0xc3261e) : 0xf0c020;
    const over = hairCap + 0.018 * s;
    const hem = { front: 0.76, side: 0.62, nape: 0.5 };
    skullCover(head, b, over, { ...hem, peak: 0.02 * s }, red);
    // Its brim, all the way round and longer behind.
    const y = cy + ry * 0.36;
    const rim = new MeshData().cylinder([0, y, 0], [0, y + 0.014 * s, 0], 1, 0.86, 10, shade(red, -0.14));
    head.append(rim, ([x, h, z]) => [x * rx * 1.62, h - Math.max(0, z) * 0.035 * s, z * rz * (z > 0 ? 1.85 : 1.62)]);
    // The ridge over the top, and the white shield in front.
    head.box(0, cy + ry + over + 0.004 * s, rz * 0.08, 0.03 * s, 0.026 * s, rz * 1.5, shade(red, 0.1), [0.7, 0.8]);
    head.box(0, cy + ry * 0.83, -rz * 1.36, rx * 0.72, ry * 0.56, 0.016 * s, 0xf6f4ec, [0.72, 1]);
    return;
  }
  if (look.uniform !== 'cargo') return;
  // Headphones over the cap, with a microphone on a boom.
  const black = 0x1b1d20;
  const out = rx * 1.2 + hairCap;
  for (const side of [-1, 1])
    head.cylinder([side * (out - 0.03 * s), cy - ry * 0.04, rz * 0.06], [side * (out + 0.022 * s), cy - ry * 0.04, rz * 0.06], 0.044 * s, 0.037 * s, 6, 0x2c5f34);
  const arc: Vec3[] = Array.from({ length: 7 }, (_, i) => {
    const a = (i / 6) * Math.PI;
    return [Math.cos(a) * out, cy + Math.sin(a) * (ry + hairCap + 0.02 * s), rz * 0.06];
  });
  for (let i = 0; i < 6; i++) head.cylinder(arc[i], arc[i + 1], 0.011 * s, 0.011 * s, 4, black);
  const mouth: Vec3 = [-rx * 0.3, cy - ry * 0.62, -rz * 1.3];
  head.cylinder([-out, cy - ry * 0.1, 0], mouth, 0.005 * s, 0.005 * s, 4, black);
  head.box(...mouth, 0.03 * s, 0.022 * s, 0.02 * s, black);
}

/** The bands and kit on the body. Each mesh is in its own joint's coordinates. */
export function crewKit(
  look: PersonLook,
  parts: { chest: MeshData; torso: MeshData; forearm: MeshData; shin: MeshData },
  size: { s: number; chestHalf: number; chestH: number; depth: number; hipW: number; armR: number; armL: number; legW: number; shinL: number },
) {
  const { s, chestHalf, chestH, depth: D, hipW, armR, armL, legW, shinL } = size;
  const { chest, torso } = parts;
  const front = -D * 1.1;
  if (look.uniform === 'fire') {
    hoop(chest, chestH * 0.3, chestH * 0.3 + 0.05 * s, chestHalf * 1.07, D * 1.1, 10);
    hoop(parts.forearm, -armL * 0.25, -armL * 0.25 + 0.035 * s, armR * 0.94, armR * 0.88);
    hoop(parts.shin, -shinL * 0.42, -shinL * 0.42 + 0.05 * s, legW * 0.46, legW * 0.52);
    // The coat's closing down the front, and a radio with its aerial.
    chest.box(0, chestH * 0.42, front, 0.035 * s, chestH * 0.8, 0.012 * s, shade(look.shirt, -0.2));
    const x = chestHalf * 0.55;
    chest.box(x, chestH * 0.68, front - 0.008 * s, 0.055 * s, 0.1 * s, 0.035 * s, 0x1b1d20);
    chest.cylinder([x + 0.015 * s, chestH * 0.68 + 0.05 * s, front - 0.008 * s], [x + 0.015 * s, chestH * 0.68 + 0.15 * s, front * 0.94], 0.005 * s, 0.004 * s, 3, 0x1b1d20);
  } else if (look.uniform === 'cargo') {
    // The vest itself is painted on the shell; its bands round the chest and over the shoulders, and its zip.
    hoop(chest, chestH * 0.18, chestH * 0.18 + 0.045 * s, chestHalf * 1.06, D * 1.08, 10);
    for (const side of [-1, 1]) for (const z of [front, -front]) chest.box(side * chestHalf * 0.5, chestH * 0.6, z * 0.99, 0.04 * s, chestH * 0.6, 0.014 * s, silver);
    chest.box(0, chestH * 0.45, front, 0.014 * s, chestH * 0.85, 0.012 * s, 0x2a2c30);
    // A yellow tie-down strap coiled at the hip, its ratchet hanging from it.
    const x = hipW * 0.5 + 0.02 * s;
    torso.cylinder([x - 0.02 * s, 0.0, 0], [x + 0.025 * s, 0.0, 0], 0.075 * s, 0.075 * s, 10, 0xf2c21c);
    torso.cylinder([x + 0.025 * s, 0.0, 0], [x + 0.029 * s, 0.0, 0], 0.03 * s, 0.03 * s, 8, 0x3a3c40);
    torso.box(x + 0.005 * s, -0.1 * s, 0, 0.03 * s, 0.09 * s, 0.04 * s, 0x8a9098);
    torso.box(0, 0.14 * s, 0, hipW * 1.03, 0.045 * s, D * 2.1, 0x2a2c30);
  }
}
