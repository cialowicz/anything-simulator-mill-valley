import type { Pet } from '../gameplay/pets';
import { MeshData, type Vec3 } from './lowpoly';
import { animalModel, type AnimalPart } from './models/animals';
import { pixelText, textWidth } from './pixel-font';

const cream = 0xfff1cd,
  ink = 0x242236,
  coral = 0xf57c6a,
  teal = 0x117572;
const sides = [-1, 1];
export interface PetPart {
  name: string;
  pivot: Vec3;
  mesh: MeshData;
  glow?: boolean;
}

/** Build in meters, facing -Z. The moving parts share their rest pose with the shop portraits. */
export function petParts(kind: Pet): PetPart[] {
  if (kind === 'dog') {
    const { parts } = animalModel('golden');
    const origin = (key: AnimalPart): Vec3 => {
      const { pivot, parent } = parts[key];
      if (!parent) return pivot;
      const [x, y, z] = origin(parent);
      return [x + pivot[0], y + pivot[1], z + pivot[2]];
    };
    return (Object.keys(parts) as AnimalPart[]).map((name) => ({ name, mesh: parts[name].mesh, pivot: origin(name) }));
  }
  const parts: PetPart[] = [];
  function part(name: string, pivot: Vec3, glow = false) {
    const mesh = new MeshData();
    parts.push({ name, pivot, mesh, glow });
    return mesh;
  }
  const body = part('body', [0, 0, 0]);
  if (kind === 'fireflies') {
    for (const y of [0.01, 0.23]) body.cylinder([0, y - 0.01, 0], [0, y + 0.01, 0], 0.095, 0.095, 12, 0xd2a053);
    body.cylinder([0, 0.24, 0], [0, 0.26, 0], 0.09, 0.08, 12, teal);
    for (const s of sides) {
      body.cylinder([s * 0.09, 0, 0], [s * 0.09, 0.23, 0], 0.007, 0.007, 5, 0xb1e7e9);
      body.cylinder([s * 0.078, 0.25, 0], [0, 0.34, 0], 0.008, 0.008, 5, 0x92503c);
    }
    for (let i = 0; i < 7; i++)
      part('fly' + i, [Math.sin(i * 3) * 0.06, 0.045 + i * 0.025, Math.cos(i * 3) * 0.05], true).blob(
        0,
        0,
        0,
        0.014,
        0.017,
        0.014,
        i % 2 ? 0xfff873 : 0xc8ff51,
      );
    return parts;
  }
  if (kind === 'parrot') {
    body.blob(0, 0.126, 0, 0.085, 0.123, 0.09, 0x10b99b, 9);
    body.blob(0, 0.126, -0.056, 0.065, 0.1, 0.058, 0xffc342, 8);
    body.blob(0, 0.247, -0.039, 0.09, 0.09, 0.09, 0xe73b36, 9);
    body.cone([0, 0.24, -0.12], [0, 0.185, -0.185], 0.049, 7, ink);
    for (const s of sides) {
      body.blob(s * 0.059, 0.25, -0.089, 0.028, 0.039, 0.03, cream);
      body.blob(s * 0.074, 0.256, -0.108, 0.013, 0.014, 0.014, ink);
      body.cylinder([s * 0.036, 0.09, 0], [s * 0.036, 0, -0.02], 0.012, 0.014, 6, 0xff9b3c);
      body.cone([0, 0.085, 0.05], [s * 0.038, -0.1, 0.21], 0.04, 6, 0x105ebe);
      const wing = part('wing' + s, [s * 0.068, 0.188, 0]);
      wing.blob(0, -0.063, 0.02, 0.036, 0.093, 0.063, 0x1665ba);
      wing.blob(0, -0.015, 0, 0.04, 0.057, 0.062, 0xf44739);
      wing.cone([0, -0.085, 0.04], [0, -0.18, 0.117], 0.045, 6, 0x193573);
    }
    return parts;
  }
  const cat = kind === 'cat';
  const fur = cat ? 0xe98b36 : 0xf1decc;
  body.blob(0, 0.27, 0, 0.145, 0.153, 0.268, fur, 9);
  body.blob(0, 0.265, -0.148, 0.119, 0.14, 0.135, cream, 8);
  if (cat) {
    for (const z of [-0.06, 0.04, 0.14]) body.blob(0, 0.328, z, 0.139, 0.098, 0.024, 0xa44d2b, 8);
    body.cylinder([0, 0.32, -0.19], [0, 0.365, -0.19], 0.126, 0.126, 10, teal);
    body.blob(0, 0.312, -0.309, 0.03, 0.034, 0.03, 0xffc538);
  }
  const head = part('head', [0, 0.435, -0.225]);
  head.blob(0, 0, 0, 0.16, 0.143, 0.141, fur, 10);
  for (const s of sides) {
    head.blob(s * 0.066, 0.017, -0.12, 0.028, 0.034, 0.02, ink, 8);
    head.blob(s * 0.069, 0.03, -0.138, 0.009, 0.009, 0.006, 0xffffff);
    head.blob(s * 0.031, -0.045, -0.122, 0.053, 0.042, 0.039, cream);
    if (cat) {
      head.cone([s * 0.088, 0.078, 0], [s * 0.135, 0.217, 0], 0.083, 5, fur);
      head.cone([s * 0.089, 0.087, -0.041], [s * 0.132, 0.202, -0.018], 0.044, 5, coral);
      for (const h of [-1, 1]) head.cylinder([s * 0.06, -0.046, -0.15], [s * 0.205, -0.045 + h * 0.025, -0.138], 0.004, 0.002, 4, cream);
    } else {
      head.blob(s * 0.07, 0.215, 0, 0.053, 0.181, 0.048, fur, 8);
      head.blob(s * 0.07, 0.226, -0.027, 0.032, 0.135, 0.027, 0xf29893, 8);
      body.blob(s * 0.09, 0.196, 0.154, 0.094, 0.15, 0.133, fur);
    }
    for (const end of [-1, 1]) {
      const leg = part('leg' + s + ',' + end, [s * 0.092, 0.235, end * 0.154]);
      leg.cylinder([0, 0, 0], [0, -0.182, 0], 0.047, 0.036, 7, fur);
      leg.blob(0, -0.19, -0.023, 0.054, 0.046, cat ? 0.07 : 0.099, cream);
    }
  }
  head.blob(0, -0.023, -0.162, 0.022, 0.016, 0.012, coral);
  const tail = part('tail', [0, 0.304, 0.233]);
  if (cat) {
    tail.cylinder([0, 0, 0], [0, 0.315, 0.102], 0.044, 0.036, 7, fur);
    tail.cylinder([0, 0.315, 0.102], [0, 0.39, 0.043], 0.036, 0.035, 7, cream);
    tail.blob(0, 0.39, 0.043, 0.036, 0.036, 0.036, cream);
  } else tail.blob(0, 0.02, 0.03, 0.074, 0.074, 0.074, 0xffffff);
  return parts;
}

/** Turn a pet toward the street, feet on its cushion, and fit it inside a window. */
function windowPet(kind: Pet, x: number, floor: number, turn: number, size: number) {
  const model = new MeshData();
  const c = Math.cos(turn),
    s = Math.sin(turn);
  const rotate = ([u, v, w]: Vec3): Vec3 => [c * u + s * w, v, c * w - s * u];
  for (const { mesh, pivot } of petParts(kind)) {
    model.append(mesh, ([u, v, w]) => rotate([u + pivot[0], v + pivot[1], w + pivot[2]]), rotate);
  }
  const { min, max } = model.bounds();
  const scale = Math.min(size, 0.82 / (max[2] - min[2]), 1.27 / (max[0] - min[0]));
  const mesh = new MeshData();
  // The parrot's feet are at the origin. Its tail hangs behind and below the bar.
  const feet = kind === 'parrot' ? 0 : min[1];
  mesh.append(model, ([u, v, w]) => [x + (u - (max[0] + min[0]) / 2) * scale, floor + (v - feet) * scale, 0.57 + (w - (max[2] + min[2]) / 2) * scale]);
  return { kind, mesh };
}

/** +Z points toward the street. A recessed glazed door between two projecting bays. */
export function petStorefront(name: string) {
  const frame = new MeshData(),
    glass = new MeshData(),
    lit = new MeshData();
  const pine = 0x0b4747,
    mint = 0x76c5ad,
    honey = 0xefae5b;
  const word = (label: string, x: number, y: number, z: number, size: number, color: number) => {
    const text = new MeshData();
    pixelText(text, label, 0, 0, 0, size, color);
    lit.append(
      text,
      ([u, v, w]) => [x - u, y + v, z - w],
      ([u, v, w]) => [-u, v, -w],
    );
  };
  frame.box(0, 1.48, 0.045, 7.82, 4.14, 0.16, pine);
  frame.box(0, 1.24, 0.15, 1.74, 2.5, 0.18, teal);
  frame.box(0, 1.48, 0.248, 1.44, 1.66, 0.04, { bottom: 0x183648, top: 0x598198 });
  frame.box(0, 0.36, 0.25, 1.43, 0.46, 0.047, pine);
  frame.box(0, 0.06, 0.26, 1.72, 0.11, 0.39, 0xdca46c);
  frame.box(0.56, 1.04, 0.32, 0.056, 0.46, 0.1, honey);
  frame.box(0, 1.57, 0.29, 0.78, 0.31, 0.048, coral);
  word('OPEN', 0, 1.57, 0.32, 0.036, cream);
  for (const side of sides) {
    const x = side * 2.38;
    frame.box(x, 1.28, 0.14, 3, 2.5, 0.08, { bottom: 0x193849, top: 0x62a697 });
    frame.box(x, 0.055, 0.55, 3, 0.92, 1.09, teal);
    frame.box(x, 0.49, 0.56, 3.09, 0.086, 1.16, cream);
    frame.box(x, 0.29, 1.099, 2.74, 0.23, 0.04, mint);
    frame.box(x, 0.28, 1.13, 2.62, 0.14, 0.04, pine);
    for (const edge of sides) {
      frame.box(x + edge * 1.45, 1.52, 0.6, 0.126, 2.08, 1.01, teal);
      frame.box(x + edge * 1.45, 1.52, 1.116, 0.067, 2.08, 0.035, cream);
    }
    frame.box(x, 2.2, 1.078, 3, 0.068, 0.07, cream);
    frame.box(x, 2.48, 0.58, 3, 0.11, 1.1, pine);
    glass.box(x, 1.49, 1.041, 2.89, 1.94, 0.015, 0xd8fdff);
    for (const dx of [-0.69, 0.69]) {
      frame.cylinder([x + dx, 2.12, 0.48], [x + dx, 2.48, 0.48], 0.016, 0.016, 6, pine);
      frame.cylinder([x + dx, 2.01, 0.48], [x + dx, 2.19, 0.48], 0.18, 0.039, 9, coral);
      lit.blob(x + dx, 2.007, 0.48, 0.115, 0.071, 0.115, 0xfff0ac);
    }
    for (const dx of [-0.67, 0.67]) {
      frame.blob(x + dx, 0.58, 0.57, 0.64, 0.11, 0.456, dx < 0 ? coral : mint, 10);
    }
  }
  // Parrot perch and toys.
  frame.cylinder([3, 0.65, 0.55], [3, 1.14, 0.55], 0.052, 0.052, 7, pine);
  frame.cylinder([2.66, 1.14, 0.55], [3.34, 1.14, 0.55], 0.049, 0.049, 8, 0x915733);
  frame.blob(-2.25, 0.625, 0.88, 0.097, 0.097, 0.097, 0xf3d44c);
  frame.blob(2.39, 0.63, 0.86, 0.102, 0.102, 0.102, coral);
  frame.cylinder([-0.57, 0, 0.69], [-0.57, 0.15, 0.69], 0.225, 0.19, 12, coral);
  frame.cylinder([-0.57, 0.15, 0.69], [-0.57, 0.155, 0.69], 0.164, 0.164, 12, 0x91daf3);

  // A lettered fascia above a pitched canvas awning, with a paw at each end.
  frame.box(0, 3.185, 0.28, 7.86, 0.82, 0.61, teal);
  for (const h of [2.82, 3.58]) frame.box(0, h, 0.29, 7.95, 0.072, 0.71, cream);
  word(name.toUpperCase(), 0, 3.196, 0.59, Math.min(0.108, 5.72 / textWidth(name.toUpperCase())), cream);
  for (const side of sides) {
    const x = side * 3.37;
    lit.blob(x, 3.114, 0.61, 0.158, 0.119, 0.039, honey);
    for (const a of [-1.2, -0.4, 0.4, 1.2]) lit.blob(x + Math.sin(a) * 0.223, 3.14 + Math.cos(a) * 0.229, 0.61, 0.051, 0.067, 0.022, honey);
  }
  for (let i = -9; i <= 9; i++) {
    const x = i * 0.412,
      color = i % 2 ? cream : coral;
    const stripe = new MeshData();
    stripe.box(x, 2.8, 0.69, 0.412, 0.075, 1.38, color);
    frame.append(stripe, ([u, v, w]) => [u, v - 0.215 * w, w]);
    frame.box(x, 2.435, 1.345, 0.412, 0.18, 0.07, color);
    frame.blob(x, 2.35, 1.345, 0.207, 0.077, 0.035, color);
  }
  return {
    frame,
    glass,
    lit,
    display: [
      windowPet('dog', -3, 0.635, -2.1, 1),
      windowPet('cat', -1.71, 0.635, 2.53, 1.23),
      windowPet('rabbit', 1.71, 0.635, -2.58, 1.25),
      windowPet('parrot', 3, 1.18, 2.48, 1.54),
    ],
  };
}
