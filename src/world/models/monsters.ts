// Monster looks: green-skinned zombies in torn, faded clothes, gaunt runners, hulking
// brutes (people scaled up by the renderer), and wobbling slimes with slit eyes.
import { MeshData, mix, type Vec3 } from '../lowpoly';
import type { PersonLook } from './types';

const faded = (c: number) => mix(c, 0x8a8a7a, 0.45);

/** A monster's look; `variant` picks clothes. */
export function monsterLook(kind: 'zombie' | 'runner' | 'brute', variant: number): PersonLook {
  const shirts = [0xc0392b, 0x3a6ea5, 0xf2c14e, 0x2e7d5b, 0x7b5ea7, 0xebe6da];
  const pants = [0x2f4a6d, 0x5b5f45, 0x3b3b3e, 0x7a5b3e];
  const v = Math.abs(variant);
  if (kind === 'zombie')
    return {
      monster: kind,
      skin: [0x8fb56a, 0x7fa66a, 0x9cbc7a][v % 3],
      hair: [0x3b3328, 0x55503f, 0x2a2a28][v % 3],
      shirt: faded(shirts[v % shirts.length]),
      pants: faded(pants[v % pants.length]),
      shoes: 0x3a3226,
      height: 1.62 + (v % 5) * 0.05,
      build: (v % 4) / 3,
      hairStyle: (['short', 'long', 'bald', 'curly'] as const)[v % 4],
      beard: 'none',
      glasses: 'none',
    };
  if (kind === 'runner')
    return {
      monster: kind,
      skin: 0xa6b89a,
      hair: 0x1b1b1d,
      shirt: 0x3d3f45,
      pants: 0x2a2b2e,
      shoes: 0x1b1b1d,
      height: 1.75,
      build: 0,
      hairStyle: 'bald',
      beard: 'none',
      glasses: 'none',
    };
  return {
    monster: kind,
    skin: 0x8c7f9e,
    hair: 0x2a2228,
    shirt: 0x5a4636,
    pants: 0x3a3a44,
    shoes: 0x2a2228,
    height: 1.7,
    build: 1,
    hairStyle: 'bald',
    beard: 'none',
    glasses: 'none',
  };
}

/** A wobbling green blob with two glaring eyes and a gaping mouth, facing -z. Small slimes are half size. */
export function slimeModel(small: boolean): MeshData {
  const m = new MeshData();
  const s = small ? 0.6 : 1;
  m.blob(0, 0.42 * s, 0, 0.62 * s, 0.45 * s, 0.6 * s, { bottom: 0x3c8f2e, top: 0x8fe063 }, 7);
  m.blob(0.05 * s, 0.72 * s, 0.1 * s, 0.25 * s, 0.18 * s, 0.25 * s, 0xa6ee7c, 5);
  // Yellow eyes with slits for pupils, under lids slanting down to the middle.
  for (const side of [-1, 1]) {
    const x = side * 0.21 * s;
    m.blob(x, 0.575 * s, -0.5 * s, 0.12 * s, 0.09 * s, 0.08 * s, 0xf3e25c, 6);
    m.blob(x - side * 0.01 * s, 0.57 * s, -0.565 * s, 0.022 * s, 0.065 * s, 0.03 * s, 0x141414, 4);
    // Its outer end tucks back into the slime.
    const lid = (dx: number, y: number, back: number): Vec3[] => {
      const at = x + side * dx * s;
      return [[at, y * s, (back - 0.42) * s], [at, (y - 0.02) * s, (back - 0.61) * s], [at, (y + 0.12) * s, (back - 0.4) * s]];
    };
    m.tube([lid(-0.16, 0.6, 0), lid(0.02, 0.655, 0.01), lid(0.15, 0.69, 0.12)], 0x2f7a26);
  }
  // A gaping mouth, dripping goo for teeth.
  m.blob(0, 0.32 * s, -0.5 * s, 0.33 * s, 0.13 * s, 0.13 * s, 0x12260f, 8);
  for (const [x, long] of [[-0.21, 0.09], [-0.12, 0.15], [-0.02, 0.1], [0.08, 0.17], [0.19, 0.1]]) {
    const y = 0.42 - 1.1 * x * x,
      z = -0.62 + 1.4 * x * x;
    m.cone([x * s, y * s, z * s], [x * s, (y - long) * s, (z - 0.01) * s], 0.045 * s, 4, 0xc9f5a4);
    if (long > 0.12) m.cone([(x + 0.05) * s, (0.225 + 1.1 * x * x) * s, z * s], [(x + 0.05) * s, (0.33 + x * x) * s, (z - 0.01) * s], 0.04 * s, 4, 0xc9f5a4);
  }
  return m;
}

/** The nest on Mt. Tamalpais: a huge dark purple pod on roots, with spikes. */
export function nestModel(): MeshData {
  const m = new MeshData();
  // Roots spreading over the ground.
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2 + 0.3;
    m.cylinder([Math.cos(a) * 1.4, 0.3, Math.sin(a) * 1.4], [Math.cos(a) * 3.4, 0, Math.sin(a) * 3.4], 0.32, 0.08, 5, 0x3b2238);
  }
  m.blob(0, 1.7, 0, 2.2, 1.9, 2.2, { bottom: 0x2a1530, top: 0x6b2f6f }, 9);
  m.blob(0.3, 3.2, -0.2, 1.1, 0.8, 1.1, 0x7d3a80, 7);
  // Spikes out of the top and sides.
  for (let k = 0; k < 9; k++) {
    const a = k * 2.3,
      up = 1.4 + (k % 3) * 0.7;
    const x = Math.cos(a) * 1.6,
      z = Math.sin(a) * 1.6;
    m.cylinder([x, up, z], [x * 1.6, up + 0.9, z * 1.6], 0.18, 0.01, 5, 0x1d0f22);
  }
  return m;
}

/** The nest's glowing veins and eyes, drawn with a glowing material. */
export function nestGlow(): MeshData {
  const m = new MeshData();
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    const c = Math.cos(a),
      s = Math.sin(a);
    m.cylinder([c * 1.9, 0.6, s * 1.9], [c * 2.05, 1.9, s * 2.05], 0.06, 0.05, 4, 0xd8ff6a);
    m.cylinder([c * 2.05, 1.9, s * 2.05], [c * 1.5, 2.9, s * 1.5], 0.05, 0.04, 4, 0xd8ff6a);
  }
  for (const x of [-0.45, 0.45]) m.blob(x, 2.4, -2.05, 0.22, 0.16, 0.08, 0xffd34a, 5);
  return m;
}

/**
 * The nest cracked open (specs/22-story.md#the-nest-fight): its roots, and its shell split
 * into five petals peeled back from the core, which `nestCore` draws glowing.
 */
export function nestOpenModel(): MeshData {
  const m = new MeshData();
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2 + 0.3;
    m.cylinder([Math.cos(a) * 1.4, 0.3, Math.sin(a) * 1.4], [Math.cos(a) * 3.4, 0, Math.sin(a) * 3.4], 0.32, 0.08, 5, 0x3b2238);
  }
  m.blob(0, 0.6, 0, 2.1, 0.7, 2.1, { bottom: 0x2a1530, top: 0x4a2050 }, 9);
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    const c = Math.cos(a),
      s = Math.sin(a);
    // A petal leaning out, with a spike at its tip.
    m.blob(c * 2.1, 1.7, s * 2.1, 0.55 + Math.abs(c) * 0.5, 1.5, 0.55 + Math.abs(s) * 0.5, { bottom: 0x2a1530, top: 0x6b2f6f }, 6);
    m.cylinder([c * 2.3, 2.9, s * 2.3], [c * 3.1, 3.8, s * 3.1], 0.2, 0.01, 5, 0x1d0f22);
  }
  return m;
}

/** The open nest's core, drawn glowing: a throbbing heart, and veins up the petals. */
export function nestCore(): MeshData {
  const m = new MeshData();
  m.blob(0, 1.6, 0, 1.2, 1.1, 1.2, { bottom: 0xa8e83a, top: 0xf2ff9a }, 8);
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + 0.3;
    m.cylinder([Math.cos(a) * 1.0, 1.2, Math.sin(a) * 1.0], [Math.cos(a) * 2.4, 2.7, Math.sin(a) * 2.4], 0.07, 0.04, 4, 0xd8ff6a);
  }
  return m;
}

/** A pod on the nest's shell: a dark stalk, and a bulb drawn glowing by `podGlow`. */
export function podModel(): MeshData {
  const m = new MeshData();
  m.cylinder([0, 0, 0], [0, 0.8, 0], 0.45, 0.28, 6, 0x3b2238);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    m.cylinder([0, 0.1, 0], [Math.cos(a) * 1.1, 0, Math.sin(a) * 1.1], 0.15, 0.05, 4, 0x3b2238);
  }
  return m;
}

export function podGlow(): MeshData {
  const m = new MeshData();
  m.blob(0, 1.35, 0, 0.85, 0.7, 0.85, { bottom: 0xc8f04a, top: 0xfaffb0 }, 7);
  return m;
}

/**
 * A scuttler (specs/49-the-tide-things.md#tide-pools): a crab of green goo about the size of a
 * dog, facing -z, with two claws up front, three legs a side and eyes on stalks.
 */
export function scuttlerModel(): MeshData {
  const m = new MeshData();
  const shell = { bottom: 0x1f6b34, top: 0x7fe08a };
  m.blob(0, 0.3, 0, 0.45, 0.2, 0.38, shell, 7);
  m.blob(0, 0.42, 0.04, 0.26, 0.1, 0.22, 0x9cf0a4, 5);
  m.blob(0, 0.29, -0.31, 0.18, 0.08, 0.08, 0x0d2414, 7);
  for (const s of [-1, 1]) {
    // A claw: an arm forward, and a pincer.
    m.cylinder([s * 0.28, 0.3, -0.22], [s * 0.46, 0.36, -0.52], 0.07, 0.05, 5, 0x2e8a44);
    m.blob(s * 0.48, 0.38, -0.62, 0.15, 0.1, 0.17, shell, 5);
    m.cylinder([s * 0.44, 0.4, -0.72], [s * 0.4, 0.42, -0.84], 0.05, 0.01, 4, 0x1f6b34);
    m.cylinder([s * 0.54, 0.36, -0.72], [s * 0.5, 0.34, -0.82], 0.05, 0.01, 4, 0x1f6b34);
    // Three legs, out and down to the ground.
    for (const z of [-0.12, 0.08, 0.26]) {
      m.cylinder([s * 0.34, 0.28, z], [s * 0.62, 0.32, z * 1.2], 0.045, 0.035, 4, 0x2e8a44);
      m.cylinder([s * 0.62, 0.32, z * 1.2], [s * 0.74, 0, z * 1.35], 0.035, 0.015, 4, 0x2e8a44);
    }
    // Fangs either side of its mouth, one up and one down.
    m.cone([s * 0.1, 0.36, -0.37], [s * 0.08, 0.2, -0.42], 0.035, 4, 0xd8ffe0);
    m.cone([s * 0.03, 0.22, -0.37], [s * 0.035, 0.34, -0.42], 0.03, 4, 0xd8ffe0);
    // An eye stalk (the eyes themselves glow, drawn by the renderer).
    m.cylinder([s * 0.12, 0.44, -0.26], [s * 0.14, 0.58, -0.3], 0.03, 0.025, 4, 0x2e8a44);
  }
  return m;
}

/**
 * A swimmer (specs/49-the-tide-things.md#run-the-bay): a sleek seal of goo with a fin on its
 * back, its head forward along -z, its middle at the surface (its eyes glow, drawn by the renderer).
 */
export function swimmerModel(): MeshData {
  const m = new MeshData();
  const skin = { bottom: 0x174f2a, top: 0x5fcf74 };
  m.blob(0, 0, 0.05, 0.36, 0.26, 0.85, skin, 7);
  m.blob(0, 0.08, -0.72, 0.24, 0.2, 0.3, skin, 6);
  // A fin on its back, and a forked tail.
  m.cylinder([0, 0.2, 0.05], [0, 0.55, 0.3], 0.12, 0.01, 4, 0x2e8a44);
  for (const s of [-1, 1]) {
    m.cylinder([0, 0, 0.8], [s * 0.32, 0.05, 1.15], 0.1, 0.02, 4, 0x2e8a44);
    // Flippers, and the jaws' teeth of goo.
    m.cylinder([s * 0.3, -0.05, -0.2], [s * 0.62, -0.12, 0.05], 0.08, 0.02, 4, 0x2e8a44);
    for (const [x, long] of [[0.04, 0.09], [0.11, 0.13], [0.17, 0.08]]) m.cone([s * x, 0.08, -1.0 + x * 0.7], [s * x, 0.08 - long, -1.03 + x * 0.7], 0.03, 4, 0xd8ffe0);
    for (const x of [0.075, 0.14]) m.cone([s * x, -0.09, -0.98 + x * 0.7], [s * x, 0.01, -1.01 + x * 0.7], 0.026, 4, 0xd8ffe0);
  }
  // Its mouth, wide open.
  m.blob(0, 0, -0.88, 0.2, 0.1, 0.12, 0x0d2414, 8);
  return m;
}

/**
 * The Tide Mother (specs/49-the-tide-things.md#the-tide-mother): a hill of dark goo rising about
 * 15 m out of the water, her origin 1 m under it, facing -z, with kelp ridges down her back and
 * tentacles out into the water (her eye and the spots along her glow, drawn by `tideMotherGlow`).
 */
export function tideMotherModel(): MeshData {
  const m = new MeshData();
  const s = 1.5;
  const skin = { bottom: 0x123d24, top: 0x3f8a4c };
  m.blob(0, 2.5 * s, 0, 5.2 * s, 8.5 * s, 4.6 * s, skin, 9);
  m.blob(0, 8.6 * s, -0.6 * s, 3.2 * s, 2.6 * s, 3 * s, skin, 8);
  // Kelp ridges down her back, and lumps of goo.
  for (let k = 0; k < 5; k++) m.cylinder([0, (10.4 - k * 1.6) * s, (1.2 + k * 0.7) * s], [0, (11.3 - k * 1.6) * s, (2.4 + k * 0.8) * s], 0.5 * s, 0.05 * s, 4, 0x5d7f2e);
  for (const [x, y, z, r] of [
    [-3.4, 4, -2.4, 1.2],
    [3.2, 5.5, -1.8, 1],
    [-2.6, 7, 2, 0.9],
    [3.5, 2.5, 2.2, 1.3],
  ])
    m.blob(x * s, y * s, z * s, r * s, r * 0.8 * s, r * s, 0x24583a, 6);
  // Tentacles, out into the water on each side.
  for (const side of [-1, 1])
    for (const z of [-2.5, 0.5, 3]) {
      m.cylinder([side * 4.2 * s, 2 * s, z * s], [side * 7.5 * s, 0.6 * s, z * 1.4 * s], 0.9 * s, 0.5 * s, 6, 0x1c4a2c);
      m.cylinder([side * 7.5 * s, 0.6 * s, z * 1.4 * s], [side * 10 * s, -0.4 * s, z * 1.8 * s], 0.5 * s, 0.1 * s, 5, 0x1c4a2c);
    }
  // A wide mouth of goo under the eye.
  m.box(0, 4.6 * s, -4.4 * s, 3.2 * s, 0.5 * s, 0.4 * s, 0x081a10);
  return m;
}

/** Her glowing eye, and the spots of light down her back and sides. */
export function tideMotherGlow(): MeshData {
  const m = new MeshData();
  const s = 1.5;
  const glow = { bottom: 0x7cff5a, top: 0xf0ffb0 };
  m.blob(0, 7.2 * s, -4.2 * s, 1.7 * s, 1.3 * s, 0.7 * s, glow, 8);
  for (const [x, y, z, r] of [
    [0, 10.6, 0.4, 0.45],
    [0, 9.4, 2.2, 0.4],
    [0, 7.8, 3.6, 0.4],
    [-4.4, 4.5, 1.2, 0.35],
    [4.5, 3.8, 0.4, 0.35],
    [-3, 8, -1.2, 0.3],
    [3, 8.4, -1, 0.3],
  ])
    m.blob(x * s, y * s, z * s, r * s, r * s, r * s, 0xc8ff8a, 5);
  return m;
}

/** An egg cluster on Tide Pools' beach: a dark mound of goo, its eggs drawn glowing by `clutchGlow`. */
export function clutchModel(): MeshData {
  const m = new MeshData();
  m.blob(0, 0.12, 0, 1.05, 0.25, 0.95, { bottom: 0x14301c, top: 0x2a5a34 }, 8);
  return m;
}

export function clutchGlow(): MeshData {
  const m = new MeshData();
  const eggs: [number, number, number][] = [
    [0, 0, 0.42],
    [0.5, 0.25, 0.32],
    [-0.45, 0.3, 0.34],
    [0.2, -0.5, 0.3],
    [-0.35, -0.4, 0.28],
    [0.6, -0.25, 0.24],
    [0.05, 0.05, 0.3],
  ];
  eggs.forEach(([x, z, r], i) => m.blob(x, r * 1.1 + (i === 6 ? 0.55 : 0.1), z, r, r * 1.35, r, { bottom: 0x2c9a44, top: 0xb8ffc4 }, 6));
  return m;
}
