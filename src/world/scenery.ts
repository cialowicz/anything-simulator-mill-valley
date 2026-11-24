import type { AppBase } from 'playcanvas';
import { SceneryMesh, type Point } from './scenery-mesh';

export interface Obstacle {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
}

export function trailCenter(z: number) {
  return 2.8 * Math.sin((z + 50) / 13);
}

function randomSequence(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function buildScenery(app: AppBase): { obstacles: Obstacle[] } {
  const scene = new SceneryMesh();
  const obstacles: Obstacle[] = [];
  const random = randomSequence(126);
  const obstacle = (x: number, z: number, w: number, d: number, h: number) =>
    obstacles.push({ x, z, w, d, h });

  function ground(
    x: number,
    z: number,
    w: number,
    d: number,
    y: number,
    color: number,
    surface: 'paint' | 'asphalt' | 'concrete' = 'paint',
  ) {
    scene.strip(x, z - d / 2, x, z + d / 2, w, y, color, surface);
  }

  ground(0, 0, 3800, 3800, -0.06, 0x8faa62);

  // Streets and a continuous sidewalk around a walkable block on both sides of the start.
  // The right-hand curb of the center street lies between the parked Maluch and the player.
  for (const x of [-68, -2.4, 68]) {
    ground(x, 12, 14, 108, 0.006, 0xc9c7af, 'concrete');
    ground(x, 12, 8.8, 108, 0.014, 0xd7d9d7, 'asphalt');
    for (let z = -36; z < 65; z += 8) ground(x, z, 0.13, 3.6, 0.028, 0xe8dfbe);
  }
  // Paved shop forecourts meet the curb, with expansion joints and concrete edging.
  for (const [x, width] of [
    [5.6, 7.1],
    [-7.8, 2.25],
  ]) {
    ground(x, -4, width, 52, 0.033, 0xe7ebed, 'concrete');
    for (let z = -28; z < 22; z += 2.4) {
      ground(x, z, width, 0.035, 0.039, 0x98998e);
    }
    const curbX = x > 0 ? x - width / 2 : x + width / 2;
    scene.box(curbX, 0.012, -4, 0.22, 0.062, 52, 0xc2c7bb);
  }
  for (const z of [-32, 26, 62]) {
    ground(0, z, 150, 14, 0.018, 0xc9c7af, 'concrete');
    ground(0, z, 150, 8.8, 0.023, 0xd7d9d7, 'asphalt');
    for (let x = -71; x <= 72; x += 8) {
      if (Math.abs(x) > 8) ground(x, z, 3.4, 0.13, 0.029, 0xe8dfbe);
    }
    for (const x of [-7, 7]) {
      for (let s = -3; s < 4; s++) ground(x, z + s, 2.5, 0.52, 0.031, 0xeee9d5);
    }
    for (const offset of [-7, 7]) {
      for (let s = -3; s <= 3; s++) ground(s, z + offset, 0.5, 2.5, 0.031, 0xeee9d5);
    }
  }

  const facades = [0xe0ae77, 0xc3836c, 0xe2c995, 0xc0c7ac, 0xd9a491, 0x94ab9e];
  const roofs = [0x76524d, 0x565864, 0x597375];
  const signs = ['PIEKARNIA', 'KAWIARNIA', 'POCZTA', 'WARZYWA', 'KSIĄŻKI', 'WARSZTAT'];
  const awnings = [0xaf493b, 0x25716b, 0xbf7445, 0x4d7855, 0x69649a, 0x3c6880];

  function building(
    x: number,
    z: number,
    w: number,
    d: number,
    floors: number,
    style: number,
    shop: boolean,
  ) {
    const h = floors * 2.9 + 0.8;
    obstacle(x, z, w, d, h + 0.25);
    scene.box(x, 0, z, w, h, d, facades[style % facades.length]);
    scene.box(x, 0, z, w + 0.12, 0.45, d + 0.12, 0x989384);
    scene.box(x, h - 0.23, z, w + 0.4, 0.28, d + 0.4, 0xe6d9bc);
    scene.box(x, h, z, w + 0.25, 0.25, d + 0.25, roofs[style % roofs.length]);
    scene.box(x + w * 0.23, h + 0.25, z + d * 0.24, 0.65, 1.05, 0.85, 0x99765f);
    for (let floor = 1; floor < floors; floor++) {
      scene.box(x, floor * 2.9 + 0.23, z, w + 0.14, 0.12, d + 0.14, 0xb3a994);
    }
    if (style % 3 !== 1) {
      const y = h + 0.25,
        eave = w / 2 + 0.18,
        end = d / 2 + 0.18,
        ridge = y + 1.7;
      const roof = roofs[style % roofs.length],
        ridgeEnd = end * 0.67;
      scene.face(
        [
          [x - eave, y, z + end],
          [x + eave, y, z + end],
          [x, ridge, z + ridgeEnd],
        ],
        roof,
      );
      scene.face(
        [
          [x + eave, y, z - end],
          [x - eave, y, z - end],
          [x, ridge, z - ridgeEnd],
        ],
        roof,
      );
      scene.face(
        [
          [x + eave, y, z + end],
          [x + eave, y, z - end],
          [x, ridge, z - ridgeEnd],
          [x, ridge, z + ridgeEnd],
        ],
        roof,
      );
      scene.face(
        [
          [x - eave, y, z - end],
          [x - eave, y, z + end],
          [x, ridge, z + ridgeEnd],
          [x, ridge, z - ridgeEnd],
        ],
        roof,
      );
      scene.box(x + w * 0.23, h + 0.6, z + d * 0.24, 0.65, 1.3, 0.85, 0x987260);
    }
    const roadSide = x < 0 ? 1 : -1;
    const sideX = x + roadSide * (w / 2 + 0.035);
    const sideQuad = (
      zc: number,
      width: number,
      base: number,
      height: number,
      offset: number,
    ): Point[] => {
      const sx = sideX + roadSide * offset;
      const start = zc + (roadSide * width) / 2,
        end = zc - (roadSide * width) / 2;
      return [
        [sx, base, start],
        [sx, base, end],
        [sx, base + height, end],
        [sx, base + height, start],
      ];
    };
    for (let floor = 0; floor < floors; floor++) {
      const y = 0.95 + floor * 2.9;
      for (let zw = z - d / 2 + 1.7; zw < z + d / 2 - 0.8; zw += 2.9) {
        const glass = random() < 0.2 ? 0xd5b489 : 0x42616b;
        scene.face(sideQuad(zw, 1.65, y, 1.6, 0.01), 0xf2e2be);
        scene.face(sideQuad(zw, 1.39, y + 0.14, 1.34, 0.02), glass);
        scene.face(sideQuad(zw, 0.075, y + 0.14, 1.34, 0.027), 0xd4c8a9);
        scene.face(sideQuad(zw, 1.4, y + 1.1, 0.065, 0.028), 0xd4c8a9);
        if (floor === 1 && style % 2 === 1) {
          scene.box(sideX + roadSide * 0.16, y - 0.12, zw, 0.32, 0.2, 1.5, 0x92583e);
          scene.box(sideX + roadSide * 0.17, y + 0.08, zw, 0.29, 0.13, 1.42, 0x507747);
          for (const bud of [-0.5, 0, 0.47]) {
            scene.box(sideX + roadSide * 0.2, y + 0.17, zw + bud, 0.15, 0.12, 0.16, 0xc85a57);
          }
        }
      }
      for (let xx = x - w / 2 + 1.45; xx < x + w / 2 - 0.7; xx += 2.8) {
        for (const dir of [-1, 1]) {
          const zz = z + dir * (d / 2 + 0.035);
          const l = xx - dir * 0.72,
            r = xx + dir * 0.72;
          scene.face(
            [
              [l, y, zz],
              [r, y, zz],
              [r, y + 1.5, zz],
              [l, y + 1.5, zz],
            ],
            0x567180,
          );
          scene.box(xx, y - 0.08, zz, 1.6, 0.1, 0.18, 0xe6d5aa);
        }
      }
    }
    if (!shop) return;
    scene.face(sideQuad(z, 4.9, 0.48, 1.95, 0.08), 0x263e46);
    scene.face(sideQuad(z, 0.12, 0.48, 1.95, 0.1), 0xe2c99c);
    scene.face(sideQuad(z - 0.97, 1.8, 0.63, 1.6, 0.105), 0x60858c);
    scene.face(sideQuad(z + 1.03, 1.83, 0.63, 1.6, 0.105), 0x719297);
    scene.face(sideQuad(z + 0.1, 0.06, 0.72, 0.55, 0.112), 0xd6c188);
    scene.box(sideX + roadSide * 0.14, 0.12, z + d / 2 - 0.28, 0.12, h - 0.06, 0.12, 0x7b8c83);
    scene.sign(signs[style], sideQuad(z, 5.5, 2.65, 0.95, 0.11), '#31514d');
    for (let i = 0; i < 9; i++) {
      scene.box(
        sideX + roadSide * 0.52,
        2.4,
        z + (i - 4) * 0.64,
        1.15,
        0.23,
        0.64,
        i % 2 ? 0xf6e5bf : awnings[style],
      );
    }
    if (style === 3) {
      for (const offset of [-2.6, 2.6]) {
        scene.box(sideX + roadSide * 0.55, 0, z + offset, 0.8, 0.6, 1.25, 0xb18655);
        scene.box(sideX + roadSide * 0.55, 0.6, z + offset, 0.72, 0.08, 1.15, 0x6b8a42);
        for (const n of [-1, 0, 1]) {
          scene.mound(sideX + roadSide * 0.56, 0.66, z + offset + n * 0.35, 0.21, 0.18, 0.2, 0xdf9a48);
        }
      }
    }
  }

  for (const side of [-1, 1]) {
    for (let row = 0; row < 3; row++) {
      const z = -18 + row * 16;
      building(
        side * (15 + (row % 2)),
        z,
        13,
        12 + (row % 2),
        2 + (row % 2),
        (row + (side > 0 ? 3 : 0)) % 6,
        true,
      );
      building(side * 44, z, 17, 12, 3 + (row % 2), (row + 1) % 6, false);
    }
    for (let col = 0; col < 3; col++) {
      building(side * (15 + 17 * col), 45, 12, 17, 2 + (col % 2), (col + 3) % 6, false);
    }
  }

  // Street trees and lamps reinforce the walking scale.
  function tree(x: number, z: number, size: number) {
    scene.box(x, 0, z, size * 0.17, size * 0.72, size * 0.17, 0xd0b298, 'bark');
    obstacle(x, z, size * 0.17, size * 0.17, size * 1.4);
    const foliage = [0x608348, 0x71954c, 0x54794b, 0x87a85a, 0x688959];
    const shade = foliage[Math.floor(random() * foliage.length)];
    scene.mound(x, size * 0.48, z, size * 0.49, size * 0.45, size * 0.98, shade);
    scene.mound(
      x + size * 0.23,
      size * 0.51,
      z - size * 0.14,
      size * 0.31,
      size * 0.3,
      size * 0.64,
      shade,
    );
  }

  for (const side of [-1, 1]) {
    for (const z of [-23, -5, 17, 35, 55]) {
      tree(side * 6.35, z, 3.6);
      scene.box(side * 5.25, 0, z + 3.5, 0.14, 4.7, 0.14, 0x4b6261);
      scene.box(side * 4.72, 4.62, z + 3.5, 1.16, 0.13, 0.13, 0x4b6261);
      scene.box(side * 4.21, 4.52, z + 3.5, 0.7, 0.14, 0.32, 0xd8cec0);
    }
  }

  // Tiled strips follow the same centerline the driving controller uses for grip.
  for (let z = -154; z < -40; z += 2) {
    const x0 = trailCenter(z),
      x1 = trailCenter(z + 2);
    const muddy = z >= -120 && z < -85;
    scene.strip(x0, z, x1, z + 2, 13.5, 0.018, 0xd0b88a, 'dirt');
    scene.strip(x0, z, x1, z + 2, 12, 0.024, muddy ? 0xc8ad91 : 0xe4cc9e, muddy ? 'mud' : 'dirt');
    for (const track of [-1.05, 1.05]) {
      scene.strip(
        x0 + track,
        z,
        x1 + track,
        z + 2,
        0.4,
        0.028,
        muddy ? 0x968374 : 0xb9a481,
        muddy ? 'mud' : 'dirt',
      );
    }
  }
  for (let i = 0; i < 165; i++) {
    const side = i % 2 ? 1 : -1;
    const z = -45 - random() * 115;
    const offset = 11 + random() * 88;
    const x = trailCenter(z) + side * offset;
    if (x > 4 && x < 32 && z < -138) continue;
    if (i % 4 === 0) {
      const size = 0.75 + random() * 2;
      scene.mound(x, 0, z, size, size * 0.77, size * 0.85, 0xcbc9b5, 'rock');
      obstacle(x, z, size * 1.65, size * 1.25, size * 0.8);
    } else tree(x, z, 3.2 + random() * 3.5);
  }

  for (const [i, z] of [-50, -75, -100, -125, -150].entries()) {
    const edge = i === 0 || i === 4;
    const color = edge ? 0x315953 : 0xc8753b;
    for (const x of [-8, 8]) {
      scene.box(x, 0, z, 0.28, 4.8, 0.28, color);
      scene.box(x, 0.55, z, 0.3, 0.45, 0.3, 0xf2dfa9);
    }
    scene.box(0, 4.52, z, 16.3, 0.25, 0.27, color);
    const text = ['START', '01', '02', '03', 'FINISH'][i];
    scene.sign(
      text,
      [
        [-1.8, 4.23, z + 0.17],
        [1.8, 4.23, z + 0.17],
        [1.8, 5.12, z + 0.17],
        [-1.8, 5.12, z + 0.17],
      ],
      edge ? '#2d514a' : '#aa512a',
    );
  }

  // Taxi apron meets the trail and the runway's south threshold.
  ground(27, -189, 24, 14, 0.031, 0xdcdac9, 'asphalt');
  ground(8, -160, 35, 24, 0.032, 0xdcdac9, 'asphalt');
  ground(15, -365, 18, 430, 0.036, 0xb3b7ae, 'asphalt');
  for (const side of [-1, 1]) ground(15 + side * 8.5, -365, 0.18, 428, 0.043, 0xede9d8);
  for (let z = -178; z > -557; z -= 17) ground(15, z, 0.27, 7.7, 0.045, 0xede7ce);
  for (const z of [-156, -574]) {
    for (const track of [-6, -4, -2, 2, 4, 6]) ground(15 + track, z, 0.64, 8.4, 0.045, 0xf0eddf);
  }
  scene.sign(
    '36',
    [
      [12.5, 0.05, -165],
      [17.5, 0.05, -165],
      [17.5, 0.05, -170],
      [12.5, 0.05, -170],
    ],
    '#585a55',
  );
  scene.box(41, 0, -180, 16, 5, 21, 0xcac5a9, 'concrete');
  obstacle(41, -180, 16, 21, 6.3);
  scene.box(41, 4.95, -180, 16.5, 0.4, 21.5, 0x506e68);
  scene.box(33, 0, -180, 0.25, 4.25, 15, 0x526e6d);
  scene.sign(
    'AEROKLUB',
    [
      [34, 3, -169.45],
      [48, 3, -169.45],
      [48, 4.72, -169.45],
      [34, 4.72, -169.45],
    ],
    '#3c6059',
  );
  scene.box(31, 0, -157, 0.12, 6, 0.12, 0xd5d2b8);
  for (let i = 0; i < 4; i++)
    scene.box(
      31 + i * 0.48,
      5.65 - i * 0.08,
      -157,
      0.49,
      0.46 - i * 0.07,
      0.46 - i * 0.07,
      i % 2 ? 0xf9eacd : 0xe38149,
    );

  // Farmland and hills give the pilot a horizon and landmarks on the return leg.
  for (let i = 0; i < 90; i++) {
    const side = i % 2 ? 1 : -1,
      x = side * (120 + random() * 580),
      z = 210 - random() * 950;
    ground(
      x,
      z,
      30 + random() * 75,
      35 + random() * 70,
      -0.033,
      [0xabaf68, 0xb9ae71, 0x869b58, 0xa9b16c][i % 4],
    );
  }
  for (let i = 0; i < 42; i++) {
    const a = (2 * Math.PI * i) / 42;
    const radius = 660 + random() * 170;
    scene.mound(
      Math.cos(a) * radius,
      -12,
      -180 + Math.sin(a) * radius,
      80 + random() * 120,
      90,
      40 + random() * 85,
      [0x78936e, 0x8ba180, 0x8fa788][i % 3],
      'paint',
      9,
    );
  }
  // Pale low clouds break up the open sky and give the approach a sense of distance.
  for (let i = 0; i < 18; i++) {
    const a = (2 * Math.PI * i) / 18,
      r = 570 + random() * 180;
    const x = Math.cos(a) * r,
      z = -110 + Math.sin(a) * r,
      y = 118 + random() * 105;
    scene.mound(x, y, z, 68, 28, 12, 0xe6eeea, 'paint', 10);
    scene.mound(x - 18, y + 4, z + 5, 29, 20, 16, 0xe6eeea, 'paint', 9);
    scene.mound(x + 11, y + 3, z + 1, 25, 18, 11, 0xe6eeea, 'paint', 9);
  }
  scene.build(app);
  return { obstacles };
}
