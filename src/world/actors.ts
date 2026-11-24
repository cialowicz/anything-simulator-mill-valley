import {
  AppBase,
  BLEND_NORMAL,
  CULLFACE_NONE,
  Entity,
  Mesh,
  MeshInstance,
  StandardMaterial,
} from 'playcanvas';

type Actor = 'foot' | 'maluch' | 'pickup' | 'plane';
type Point = [number, number, number];
type Ring = [halfWidth: number, y: number, front: number, rear: number];

const rubber = 0x24272a;
const chrome = 0xcad3ce;
const glass = 0x96cee2;
const cream = 0xffedc1;
const amber = 0xd89139;
const green = 0x80c84d;

// Build flat-shaded, vertex-colored faces in two batches per actor (solid and glass).
class Surface {
  positions: number[] = [];
  normals: number[] = [];
  colors: number[] = [];
  indices: number[] = [];

  face(color: number, ...points: Point[]) {
    const [a, b, c] = points;
    const ab = b.map((v, i) => v - a[i]);
    const ac = c.map((v, i) => v - a[i]);
    const normal = [
      ab[1] * ac[2] - ab[2] * ac[1],
      ab[2] * ac[0] - ab[0] * ac[2],
      ab[0] * ac[1] - ab[1] * ac[0],
    ];
    const length = Math.hypot(...normal);
    if (length === 0) return;
    const start = this.positions.length / 3;
    for (const point of points) {
      this.positions.push(...point);
      this.normals.push(...normal.map((v) => v / length));
      this.colors.push(color >> 16, (color >> 8) & 255, color & 255, 255);
    }
    for (let i = 1; i < points.length - 1; i++) this.indices.push(start, start + i, start + i + 1);
  }

  shell(color: number, ...rings: Ring[]) {
    const levels = rings.map(([w, y, front, rear]): Point[] => [
      [-w, y, front],
      [w, y, front],
      [w, y, rear],
      [-w, y, rear],
    ]);
    this.face(color, ...levels[0]);
    for (let j = 1; j < levels.length; j++) {
      const lower = levels[j - 1],
        upper = levels[j];
      for (let i = 0; i < 4; i++) {
        const next = (i + 1) % 4;
        this.face(color, lower[i], upper[i], upper[next], lower[next]);
      }
    }
    this.face(color, ...levels[levels.length - 1].slice().reverse());
  }

  box(color: number, x: number, y: number, z: number, w: number, h: number, d: number) {
    const front = z - d / 2,
      rear = z + d / 2;
    const bottom = y - h / 2,
      top = y + h / 2;
    const left = x - w / 2,
      right = x + w / 2;
    const lower: Point[] = [
      [left, bottom, front],
      [right, bottom, front],
      [right, bottom, rear],
      [left, bottom, rear],
    ];
    const upper: Point[] = lower.map(([px, , pz]) => [px, top, pz]);
    this.face(color, ...lower);
    this.face(color, ...upper.slice().reverse());
    for (let i = 0; i < 4; i++) {
      const next = (i + 1) % 4;
      this.face(color, lower[i], upper[i], upper[next], lower[next]);
    }
  }

  axle(color: number, x: number, y: number, z: number, width: number, radius: number) {
    const circles = [-1, 1].map((side) =>
      Array.from({ length: 14 }, (_, i): Point => {
        const angle = (Math.PI * 2 * i) / 14;
        return [x + (side * width) / 2, y + radius * Math.cos(angle), z + radius * Math.sin(angle)];
      }),
    );
    this.face(color, ...circles[0].slice().reverse());
    this.face(color, ...circles[1]);
    for (let i = 0; i < 14; i++) {
      const next = (i + 1) % 14;
      this.face(color, circles[0][i], circles[0][next], circles[1][next], circles[1][i]);
    }
  }

  wheel(x: number, y: number, z: number, width: number, radius: number) {
    this.axle(rubber, x, y, z, width, radius);
    this.axle(chrome, x, y, z, width + 0.012, radius * 0.59);
    this.axle(0x707b79, x, y, z, width + 0.025, radius * 0.27);
  }

  instance(entity: Entity, transparent: boolean) {
    const device = AppBase.getApplication()!.graphicsDevice;
    const mesh = new Mesh(device);
    mesh.setPositions(this.positions);
    mesh.setNormals(this.normals);
    mesh.setColors32(this.colors);
    mesh.setIndices(this.indices);
    mesh.update();
    const material = new StandardMaterial();
    material.diffuseVertexColor = true;
    if (transparent) {
      material.blendType = BLEND_NORMAL;
      material.cull = CULLFACE_NONE;
      material.opacity = 0.24;
      material.depthWrite = false;
    }
    material.update();
    return new MeshInstance(mesh, material, entity);
  }
}

function roadVehicle(body: Surface, windows: Surface, pickup: boolean) {
  const paint = pickup ? amber : green;
  const width = pickup ? 0.91 : 0.67;
  const nose = pickup ? -2.18 : -1.52;
  const rear = pickup ? 2.12 : 1.48;
  const belt = pickup ? 1.05 : 0.81;
  const roof = pickup ? 1.85 : 1.37;
  const glassFront = pickup ? -0.91 : -0.84;
  const glassRear = pickup ? 0.45 : 0.98;
  const roofFront = glassFront + 0.28;
  const roofRear = glassRear - 0.15;
  const tire = pickup ? 0.4 : 0.26;
  body.shell(
    paint,
    [width * 0.94, tire * 0.82, nose + 0.09, rear - 0.09],
    [width, belt - 0.12, nose, rear],
    [width * 0.98, belt, nose + 0.08, rear - 0.07],
  );
  windows.shell(
    glass,
    [width * 0.97, belt, glassFront, glassRear],
    [width * 0.83, roof - 0.06, roofFront, roofRear],
  );
  body.shell(
    paint,
    [width * 0.86, roof - 0.065, roofFront - 0.025, roofRear + 0.025],
    [width * 0.79, roof, roofFront + 0.035, roofRear - 0.035],
  );
  for (const side of [-1, 1]) {
    const x1 = side * width * 0.975,
      x2 = side * width * 0.85;
    // Windshield uprights, rear pillars and window divider.
    for (const [bottomZ, topZ, size] of [
      [glassFront, roofFront, 0.055],
      [glassRear - 0.12, roofRear - 0.12, 0.12],
      [glassRear * 0.18, glassRear * 0.18, 0.048],
    ]) {
      const points: Point[] = [
        [x1, belt, bottomZ],
        [x2, roof - 0.045, topZ],
        [x2, roof - 0.045, topZ + size],
        [x1, belt, bottomZ + size],
      ];
      body.face(paint, ...(side === 1 ? points : points.reverse()));
    }
    body.box(rubber, side * width, belt - 0.11, 0.25, 0.045, 0.035, 0.14);
    body.box(rubber, side * (width + 0.055), belt + 0.065, glassFront + 0.17, 0.115, 0.09, 0.1);
    body.box(cream, side * width * 0.72, belt - 0.17, nose - 0.006, width * 0.35, 0.14, 0.04);
    body.box(0xc43e28, side * width * 0.8, belt - 0.18, rear + 0.005, width * 0.22, 0.14, 0.035);
    for (const z of [nose * 0.65, rear * 0.69]) body.wheel(side * width, tire, z, tire * 0.65, tire);
    body.box(0x4b5253, side * width * 0.48, belt + 0.1, 0.16, width * 0.63, 0.37, 0.14);
  }
  body.box(rubber, 0, belt - 0.33, nose - 0.025, width * 2, 0.105, 0.13);
  body.box(rubber, 0, belt - 0.33, rear + 0.025, width * 2, 0.105, 0.13);
  body.box(cream, 0, belt - 0.21, rear + 0.03, 0.32, 0.1, 0.025);
  body.box(0x343d41, 0, belt + 0.055, glassFront + 0.16, width * 1.69, 0.095, 0.22);
  if (pickup) {
    body.box(0x484849, 0, belt + 0.013, 1.25, 1.58, 0.035, 1.42);
    for (const side of [-1, 1]) body.box(paint, side * 0.83, belt + 0.15, 1.25, 0.13, 0.29, 1.6);
    body.box(paint, 0, belt + 0.15, 2.01, 1.72, 0.29, 0.1);
    body.box(rubber, 0, belt - 0.13, nose - 0.025, 0.74, 0.15, 0.03);
  } else {
    for (let i = 0; i < 4; i++)
      body.box(0x495644, 0, belt + 0.004, 1.12 + i * 0.052, 0.78, 0.014, 0.018);
    body.box(chrome, 0, belt - 0.15, nose - 0.024, 0.14, 0.085, 0.025);
  }
}

function airplane(body: Surface, windows: Surface) {
  const ivory = 0xf2e2be,
    stripe = 0xdb5839;
  body.shell(ivory, [0.32, 0.58, -1.72, 2.3], [0.55, 0.92, -2.03, 2.65], [0.46, 1.12, -1.85, 2.53]);
  body.shell(stripe, [0.5, 0.94, -2.05, 2.6], [0.52, 1.015, -2.015, 2.6]);
  windows.shell(glass, [0.46, 1.12, -0.92, 0.94], [0.37, 1.76, -0.52, 0.52]);
  body.shell(ivory, [0.39, 1.76, -0.55, 0.55], [0.34, 1.82, -0.49, 0.48]);
  for (const side of [-1, 1]) {
    body.box(ivory, side * 2.14, 1.81, 0.02, 4.22, 0.1, 1.12);
    body.box(stripe, side * 4.06, 1.81, 0.02, 0.38, 0.112, 1.13);
    body.box(ivory, side * 0.42, 1.45, 0.25, 0.055, 0.65, 0.06);
    body.box(0x4d5754, side * 0.47, 0.46, 0.12, 0.08, 0.55, 0.09);
    body.wheel(side * 0.51, 0.21, 0.12, 0.15, 0.21);
  }
  body.box(ivory, 0, 1.12, 2.22, 2.53, 0.08, 0.57);
  body.shell(stripe, [0.06, 1.1, 1.47, 2.59], [0.045, 1.98, 2.15, 2.61]);
  body.box(0x485255, 0, 0.43, -1.52, 0.08, 0.48, 0.08);
  body.wheel(0, 0.17, -1.52, 0.12, 0.17);
  body.box(rubber, 0, 0.94, -2.12, 1.96, 0.1, 0.055);
  body.box(stripe, 0, 0.94, -2.16, 0.23, 0.23, 0.19);
}

export function createActorModel(kind: Actor): Entity {
  const entity = new Entity(kind);
  const body = new Surface(),
    windows = new Surface();
  if (kind === 'plane') airplane(body, windows);
  else if (kind === 'foot') {
    body.box(0x995f48, 0, 1.53, 0, 0.27, 0.27, 0.25);
    body.box(0x324547, 0, 1.68, -0.025, 0.32, 0.12, 0.34);
    body.shell(0xce6c47, [0.18, 0.78, -0.125, 0.125], [0.235, 1.39, -0.13, 0.13]);
    for (const side of [-1, 1]) {
      body.box(0x283e4c, side * 0.106, 0.45, 0, 0.18, 0.76, 0.22);
      body.box(rubber, side * 0.106, 0.072, -0.04, 0.19, 0.14, 0.31);
      body.box(0xb16f51, side * 0.255, 1.06, 0.008, 0.11, 0.51, 0.13);
    }
  } else roadVehicle(body, windows, kind === 'pickup');
  const meshInstances = [body.instance(entity, false)];
  if (windows.indices.length) meshInstances.push(windows.instance(entity, true));
  entity.addComponent('render', { meshInstances });
  return entity;
}
