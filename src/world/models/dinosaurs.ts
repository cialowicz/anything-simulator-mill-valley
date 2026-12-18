// Mesozoic Mountain's dinosaurs (specs/45-mesozoic-mountain.md#dinosaurs), low-poly like
// the rest of the game. Each is a tree of jointed parts, facing −z with its feet at y = 0
// standing at rest; src/gameplay/dino-motion.ts poses them.
import { MeshData, type Paint, type Vec3 } from '../lowpoly';
import { eyes, fourLegs, spine, type DinoLeg, type DinoModel, type DinoPart } from './dino-parts';
import { compy, mosa, ptero, raptor, rex } from './predators';

export type { DinoLeg, DinoModel, DinoPart };

export const dinoSpecies = ['brachio', 'parasaur', 'trike', 'stego', 'rex', 'raptor', 'ptero', 'compy', 'mosa'] as const;
export type DinoSpecies = (typeof dinoSpecies)[number];

function brachio(): DinoModel {
  const hide: Paint = { bottom: 0xa8a48c, top: 0x6f8170 };
  const legColor = 0x6c7a69;
  const hip = 4.5;
  const body = spine(new MeshData(), [[[0, 1.25, -3.4], 0.55], [[0, 1.15, -2.6], 1.75], [[0, 0.55, -0.6], 2.05], [[0, 0.2, 1.6], 1.8], [[0, 0.15, 3.0], 0.95]], 0.92, hide, 9);
  const neck1 = spine(new MeshData(), [[[0, -0.2, 0.5], 1.0], [[0, 1.5, -1.3], 0.68], [[0, 3.0, -2.8], 0.48]], 0.85, hide);
  const neck2 = spine(new MeshData(), [[[0, -0.1, 0.05], 0.5], [[0, 1.6, -1.3], 0.38], [[0, 3.0, -2.2], 0.3]], 0.85, hide);
  const head = spine(new MeshData(), [[[0, 0, 0.35], 0.3], [[0, 0.1, -0.3], 0.42], [[0, -0.08, -1.0], 0.26], [[0, -0.12, -1.4], 0.12]], 0.85, hide);
  head.blob(0, 0.38, -0.45, 0.2, 0.18, 0.28, 0x7c8f7a, 6);
  eyes(head, 0.36, 0.16, -0.45, 0.13);
  const tail1 = spine(new MeshData(), [[[0, 0, -0.3], 0.95], [[0, -0.5, 2.5], 0.6], [[0, -0.9, 5.0], 0.36]], 0.85, hide);
  const tail2 = spine(new MeshData(), [[[0, 0, -0.1], 0.36], [[0, -0.7, 2.4], 0.18], [[0, -1.2, 4.5], 0.03]], 0.9, hide, 5);
  const parts: DinoPart[] = [
    { name: 'body', mesh: body, pivot: [0, hip, 0], parent: null },
    { name: 'neck1', mesh: neck1, pivot: [0, 1.35, -3.0], parent: 'body' },
    { name: 'neck2', mesh: neck2, pivot: [0, 3.0, -2.8], parent: 'neck1' },
    { name: 'head', mesh: head, pivot: [0, 3.05, -2.2], parent: 'neck2' },
    { name: 'tail1', mesh: tail1, pivot: [0, 0.4, 2.9], parent: 'body' },
    { name: 'tail2', mesh: tail2, pivot: [0, -0.9, 5.0], parent: 'tail1' },
  ];
  const legs: DinoLeg[] = [];
  fourLegs(parts, legs, { x: 1.35, front: [0, 0.5, -2.3], back: [0, -0.1, 2.0], hip, radius: 0.52, color: legColor, foot: 1.1, bend: 0.12 });
  return { species: 'brachio', parts, legs, hip, girth: 1.9, stride: 3.6, bound: { steps: [56, 78], full: 3, reach: 3 }, graze: [-8, -14, -10], mouth: [0, -0.1, -1.4] };
}

function parasaur(): DinoModel {
  const hide: Paint = { bottom: 0xdcc59a, top: 0xb5763c };
  const legColor = 0xa86c38;
  const crest = 0xd9562f;
  const hip = 2.45;
  const body = spine(new MeshData(), [[[0, 0.35, -2.0], 0.35], [[0, 0.25, -1.3], 0.82], [[0, 0.05, 0], 0.98], [[0, 0.1, 1.2], 0.82], [[0, 0.1, 1.9], 0.45]], 0.78, hide, 9);
  // Stripes down its back.
  for (const z of [-0.7, 0.1, 0.9]) body.box(0, 0.98, z, 0.9, 0.12, 0.25, 0x8a4f28);
  const neck1 = spine(new MeshData(), [[[0, -0.15, 0.3], 0.46], [[0, 0.8, -0.9], 0.27]], 0.85, hide);
  const head = spine(new MeshData(), [[[0, 0, 0.2], 0.25], [[0, 0.06, -0.3], 0.34], [[0, -0.15, -0.95], 0.16], [[0, -0.2, -1.15], 0.12]], 0.75, hide);
  // The long crest, sweeping back from the top of the head.
  spine(head, [[[0, 0.25, -0.35], 0.14], [[0, 0.62, 0.35], 0.11], [[0, 0.72, 1.15], 0.05]], 0.6, crest, 5);
  eyes(head, 0.26, 0.12, -0.35);
  const tail1 = spine(new MeshData(), [[[0, 0, -0.2], 0.5], [[0, -0.2, 2.0], 0.25]], 0.7, hide);
  const tail2 = spine(new MeshData(), [[[0, 0, -0.05], 0.25], [[0, -0.35, 1.6], 0.03]], 0.7, hide, 5);
  const parts: DinoPart[] = [
    { name: 'body', mesh: body, pivot: [0, hip, 0], parent: null },
    { name: 'neck1', mesh: neck1, pivot: [0, 0.45, -1.7], parent: 'body' },
    { name: 'head', mesh: head, pivot: [0, 0.8, -0.9], parent: 'neck1' },
    { name: 'tail1', mesh: tail1, pivot: [0, 0.15, 1.8], parent: 'body' },
    { name: 'tail2', mesh: tail2, pivot: [0, -0.2, 2.0], parent: 'tail1' },
  ];
  const legs: DinoLeg[] = [];
  fourLegs(parts, legs, { x: 0.62, front: [0, -0.45, -1.25], back: [0, 0, 1.05], hip, radius: 0.22, color: legColor, foot: 0.6, bend: 0.18 });
  return { species: 'parasaur', parts, legs, hip, girth: 0.95, stride: 2.2, bound: { steps: [110, 136], full: 7, reach: 2.05 }, graze: [-55, 0, -20], mouth: [0, -0.2, -1.15] };
}

function trike(): DinoModel {
  const hide: Paint = { bottom: 0xb3a183, top: 0x7c6c52 };
  const legColor = 0x75664e;
  const frill = 0xb5653a;
  const horn = 0xeadfc2;
  const hip = 1.85;
  const body = spine(new MeshData(), [[[0, 0.15, -2.0], 0.55], [[0, 0.2, -1.2], 1.02], [[0, 0.25, 0.1], 1.12], [[0, 0.1, 1.2], 0.95], [[0, 0, 1.9], 0.5]], 0.95, hide, 9);
  const neck1 = spine(new MeshData(), [[[0, 0, 0.3], 0.62], [[0, 0.05, -0.35], 0.5]], 0.9, hide);
  const head = spine(new MeshData(), [[[0, 0.05, 0.1], 0.45], [[0, -0.05, -0.55], 0.48], [[0, -0.35, -1.1], 0.28], [[0, -0.55, -1.3], 0.12]], 0.8, hide);
  // The frill, a broad shield standing behind the face, rimmed in red.
  const rim = (r: number, z: number) => Array.from({ length: 11 }, (_, i): Vec3 => {
    const a = (i / 10) * Math.PI;
    return [Math.cos(a) * r, 0.05 + Math.sin(a) * r * 0.95, z + Math.sin(a) * 0.15];
  });
  for (const [r, z, color] of [
    [1.05, 0.12, frill],
    [0.82, 0.07, 0x8f7a5c],
  ] as const) {
    const face = [[r * 0.6, -0.15, z] as Vec3, ...rim(r, z), [-r * 0.6, -0.15, z] as Vec3];
    head.polygon(face, color, r < 1 ? 3 : 0);
    head.polygon(face.slice().reverse(), color);
  }
  for (const s of [-1, 1]) head.cylinder([s * 0.3, 0.3, -0.5], [s * 0.46, 0.72, -1.75], 0.13, 0.01, 6, horn);
  head.cylinder([0, -0.02, -1.0], [0, 0.42, -1.4], 0.11, 0.01, 6, horn);
  // The beak.
  head.cone([0, -0.5, -1.2], [0, -0.72, -1.52], 0.2, 5, 0x4f4434);
  eyes(head, 0.4, 0.05, -0.55, 0.12);
  const tail1 = spine(new MeshData(), [[[0, 0, -0.25], 0.55], [[0, -0.3, 1.1], 0.32]], 0.9, hide);
  const tail2 = spine(new MeshData(), [[[0, 0, -0.05], 0.32], [[0, -0.5, 1.2], 0.03]], 0.9, hide, 5);
  const parts: DinoPart[] = [
    { name: 'body', mesh: body, pivot: [0, hip, 0], parent: null },
    { name: 'neck1', mesh: neck1, pivot: [0, 0.25, -1.9], parent: 'body' },
    { name: 'head', mesh: head, pivot: [0, 0.05, -0.4], parent: 'neck1' },
    { name: 'tail1', mesh: tail1, pivot: [0, 0.15, 1.8], parent: 'body' },
    { name: 'tail2', mesh: tail2, pivot: [0, -0.3, 1.1], parent: 'tail1' },
  ];
  const legs: DinoLeg[] = [];
  fourLegs(parts, legs, { x: 0.82, front: [0, -0.25, -1.3], back: [0, 0, 1.15], hip, radius: 0.32, color: legColor, foot: 0.68, bend: 0.12 });
  return { species: 'trike', parts, legs, hip, girth: 1.1, stride: 1.8, bound: { steps: [94, 140], full: 15, reach: 1.65 }, graze: [-14, 0, -12], mouth: [0, -0.55, -1.35] };
}

function stego(): DinoModel {
  const hide: Paint = { bottom: 0xafa874, top: 0x667542 };
  const legColor = 0x637040;
  const plate = 0xc2552f;
  const spike = 0xe8dcc0;
  const hip = 2.2;
  // The back arches high over the hips and falls to the low shoulders.
  const body = spine(new MeshData(), [[[0, -0.8, -2.3], 0.4], [[0, -0.45, -1.4], 0.78], [[0, 0.15, -0.1], 1.08], [[0, 0.3, 1.0], 0.95], [[0, 0.05, 1.9], 0.5]], 0.8, hide, 9);
  /** A flat diamond plate standing on the back. */
  const diamond = (m: MeshData, x: number, y: number, z: number, h: number, w: number) => {
    const face: Vec3[] = [
      [x, y, z - w * 0.35],
      [x, y + h * 0.55, z - w / 2],
      [x, y + h, z],
      [x, y + h * 0.55, z + w / 2],
      [x, y, z + w * 0.35],
    ];
    m.polygon(face, plate);
    m.polygon(face.slice().reverse(), plate);
  };
  for (const [z, y, h] of [
    [-1.6, 0.15, 0.62],
    [-0.9, 0.7, 0.85],
    [-0.15, 1.15, 1.05],
    [0.65, 1.25, 1.15],
    [1.45, 0.9, 0.9],
  ] as const)
    diamond(body, Math.round(z * 10) % 2 ? 0.16 : -0.16, y - 0.1, z, h, h * 0.85);
  const neck1 = spine(new MeshData(), [[[0, 0, 0.3], 0.42], [[0, -0.15, -0.8], 0.24]], 0.85, hide);
  diamond(neck1, 0, 0.18, -0.3, 0.4, 0.38);
  const head = spine(new MeshData(), [[[0, 0, 0.1], 0.22], [[0, -0.02, -0.45], 0.24], [[0, -0.12, -0.85], 0.1]], 0.75, hide);
  eyes(head, 0.18, 0.06, -0.35, 0.08);
  const tail1 = spine(new MeshData(), [[[0, 0, -0.25], 0.52], [[0, -0.25, 1.7], 0.28]], 0.8, hide);
  diamond(tail1, 0.08, 0.32, 0.35, 0.65, 0.55);
  diamond(tail1, -0.08, 0.12, 1.15, 0.45, 0.4);
  const tail2 = spine(new MeshData(), [[[0, 0, -0.1], 0.28], [[0, -0.15, 1.6], 0.07]], 0.85, hide, 5);
  // Four long spikes at the tip.
  for (const s of [-1, 1])
    for (const z of [0.9, 1.35]) tail2.cylinder([s * 0.08, -0.08, z], [s * 0.75, 0.45, z + 0.25], 0.09, 0.005, 5, spike);
  const parts: DinoPart[] = [
    { name: 'body', mesh: body, pivot: [0, hip, 0], parent: null },
    { name: 'neck1', mesh: neck1, pivot: [0, -0.75, -2.2], parent: 'body' },
    { name: 'head', mesh: head, pivot: [0, -0.15, -0.8], parent: 'neck1' },
    { name: 'tail1', mesh: tail1, pivot: [0, 0.2, 1.8], parent: 'body' },
    { name: 'tail2', mesh: tail2, pivot: [0, -0.25, 1.7], parent: 'tail1' },
  ];
  const legs: DinoLeg[] = [];
  fourLegs(parts, legs, { x: 0.7, front: [0, -0.9, -1.55], back: [0, 0, 1.0], hip, radius: 0.27, color: legColor, foot: 0.62, bend: 0.1 });
  return { species: 'stego', parts, legs, hip, girth: 1.0, stride: 1.7, bound: { steps: [86, 106], full: 4, reach: 1.55 }, graze: [-22, 0, -10], mouth: [0, -0.12, -0.85] };
}

const builders: Record<DinoSpecies, () => DinoModel> = { brachio, parasaur, trike, stego, rex, raptor, ptero, compy, mosa };
const built = new Map<DinoSpecies, DinoModel>();

export function dinoModel(species: DinoSpecies): DinoModel {
  let m = built.get(species);
  if (!m) built.set(species, (m = builders[species]()));
  return m;
}
