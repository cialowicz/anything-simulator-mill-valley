import { AppBase, Entity, Mesh, MeshInstance, StandardMaterial } from 'playcanvas';

type Point = [number, number, number];
type Ring = [halfWidth: number, y: number, front: number, rear: number];

const rubber = 0x24272a;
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

  instance(entity: Entity) {
    const device = AppBase.getApplication()!.graphicsDevice;
    const mesh = new Mesh(device);
    mesh.setPositions(this.positions);
    mesh.setNormals(this.normals);
    mesh.setColors32(this.colors);
    mesh.setIndices(this.indices);
    mesh.update();
    const material = new StandardMaterial();
    material.diffuseVertexColor = true;
    material.update();
    return new MeshInstance(mesh, material, entity);
  }
}

export function createWalker(): Entity {
  const entity = new Entity('Walker');
  const body = new Surface();
  body.box(0x995f48, 0, 1.53, 0, 0.27, 0.27, 0.25);
  body.box(0x324547, 0, 1.68, -0.025, 0.32, 0.12, 0.34);
  body.shell(0xce6c47, [0.18, 0.78, -0.125, 0.125], [0.235, 1.39, -0.13, 0.13]);
  for (const side of [-1, 1]) {
    body.box(0x283e4c, side * 0.106, 0.45, 0, 0.18, 0.76, 0.22);
    body.box(rubber, side * 0.106, 0.072, -0.04, 0.19, 0.14, 0.31);
    body.box(0xb16f51, side * 0.255, 1.06, 0.008, 0.11, 0.51, 0.13);
  }
  entity.addComponent('render', { meshInstances: [body.instance(entity)] });
  return entity;
}
