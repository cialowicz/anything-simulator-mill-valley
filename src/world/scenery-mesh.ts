import { AppBase, Entity, Mesh, MeshInstance, StandardMaterial, Texture } from 'playcanvas';

export type Point = [number, number, number];
type UV = [number, number];
type Surface = 'paint' | 'asphalt' | 'dirt' | 'mud' | 'concrete' | 'rock' | 'bark' | 'signs';

class Geometry {
  positions: number[] = [];
  normals: number[] = [];
  colors: number[] = [];
  uvs: number[] = [];
  indices: number[] = [];
}

// Static scenery shares one mesh per surface, including the many small windows and branches.
export class SceneryMesh {
  private batches = new Map<Surface, Geometry>();
  private atlas = document.createElement('canvas');
  private labels = new Map<string, number>();

  constructor() {
    this.atlas.width = 2048;
    this.atlas.height = 1024;
  }

  face(points: Point[], color: number, surface: Surface = 'paint', uvs?: UV[]) {
    let batch = this.batches.get(surface);
    if (!batch) {
      batch = new Geometry();
      this.batches.set(surface, batch);
    }
    const [a, b, c] = points;
    const ab = b.map((v, i) => v - a[i]);
    const ac = c.map((v, i) => v - a[i]);
    const nx = ab[1] * ac[2] - ab[2] * ac[1];
    const ny = ab[2] * ac[0] - ab[0] * ac[2];
    const nz = ab[0] * ac[1] - ab[1] * ac[0];
    const length = Math.hypot(nx, ny, nz);
    if (length < 0.00001) return;
    const start = batch.positions.length / 3;
    for (const [i, p] of points.entries()) {
      batch.positions.push(...p);
      batch.normals.push(nx / length, ny / length, nz / length);
      batch.colors.push(color >> 16, (color >> 8) & 255, color & 255, 255);
      const top = Math.abs(ny) > Math.max(Math.abs(nx), Math.abs(nz));
      const u = Math.abs(nx) > Math.abs(nz) && !top ? p[2] : p[0];
      batch.uvs.push(...(uvs?.[i] ?? [u / 3, (top ? -p[2] : p[1]) / 3]));
    }
    for (let i = 1; i < points.length - 1; i++) batch.indices.push(start, start + i, start + i + 1);
  }

  box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    surface: Surface = 'paint',
  ) {
    const l = x - w / 2,
      r = x + w / 2,
      back = z - d / 2,
      front = z + d / 2,
      t = y + h;
    this.face(
      [
        [l, y, front],
        [r, y, front],
        [r, t, front],
        [l, t, front],
      ],
      color,
      surface,
    );
    this.face(
      [
        [r, y, back],
        [l, y, back],
        [l, t, back],
        [r, t, back],
      ],
      color,
      surface,
    );
    this.face(
      [
        [r, y, front],
        [r, y, back],
        [r, t, back],
        [r, t, front],
      ],
      color,
      surface,
    );
    this.face(
      [
        [l, y, back],
        [l, y, front],
        [l, t, front],
        [l, t, back],
      ],
      color,
      surface,
    );
    this.face(
      [
        [l, t, back],
        [l, t, front],
        [r, t, front],
        [r, t, back],
      ],
      color,
      surface,
    );
  }

  strip(
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    width: number,
    y: number,
    color: number,
    surface: Surface = 'paint',
  ) {
    this.face(
      [
        [x0 - width / 2, y, z0],
        [x1 - width / 2, y, z1],
        [x1 + width / 2, y, z1],
        [x0 + width / 2, y, z0],
      ],
      color,
      surface,
    );
  }

  // Ring profiles make faceted tree crowns, boulders, and hills with a single silhouette.
  mound(
    x: number,
    y: number,
    z: number,
    rx: number,
    rz: number,
    h: number,
    color: number,
    surface: Surface = 'paint',
    lobes = 7,
  ) {
    const point = (i: number, radius: number, height: number, twist: number): Point => {
      const angle = (2 * Math.PI * i) / lobes + twist;
      return [x + rx * radius * Math.cos(angle), y + h * height, z + rz * radius * Math.sin(angle)];
    };
    for (let i = 0; i < lobes; i++) {
      const bottom = point(i, 0.63, 0, 0),
        nextBottom = point(i + 1, 0.63, 0, 0);
      const mid = point(i, 1, 0.35, 0.12),
        nextMid = point(i + 1, 1, 0.35, 0.12);
      const top = point(i, 0.61, 0.8, 0),
        nextTop = point(i + 1, 0.61, 0.8, 0);
      this.face([[x, y, z], bottom, nextBottom], color, surface);
      this.face([bottom, mid, nextMid, nextBottom], color, surface);
      this.face([mid, top, nextTop, nextMid], color, surface);
      this.face([top, [x + rx * 0.12, y + h, z], nextTop], color, surface);
    }
  }

  sign(text: string, points: Point[], background: string, foreground = '#fff3df') {
    let cell = this.labels.get(text);
    if (cell === undefined) {
      cell = this.labels.size;
      if (cell >= 32) throw new Error('Scenery sign atlas is full');
      this.labels.set(text, cell);
      const x = (cell % 4) * 512,
        y = Math.floor(cell / 4) * 128;
      const ctx = this.atlas.getContext('2d')!;
      ctx.fillStyle = background;
      ctx.fillRect(x, y, 512, 128);
      ctx.fillStyle = foreground;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 65px system-ui, sans-serif';
      ctx.fillText(text, x + 256, y + 62, 470);
    }
    const left = ((cell % 4) * 512 + 2) / 2048,
      right = left + 508 / 2048;
    const top = 1 - (Math.floor(cell / 4) * 128 + 2) / 1024,
      bottom = top - 124 / 1024;
    this.face(points, 0xffffff, 'signs', [
      [left, bottom],
      [right, bottom],
      [right, top],
      [left, top],
    ]);
  }

  build(app: AppBase) {
    const scenery = new Entity('Town and countryside');
    const instances: MeshInstance[] = [];
    for (const [surface, geometry] of this.batches) {
      const mesh = new Mesh(app.graphicsDevice);
      mesh.setPositions(geometry.positions);
      mesh.setNormals(geometry.normals);
      mesh.setColors32(geometry.colors);
      mesh.setUvs(0, geometry.uvs);
      mesh.setIndices(geometry.indices);
      mesh.update();
      const material = new StandardMaterial();
      material.diffuseVertexColor = true;
      material.useMetalness = true;
      material.metalness = 0;
      material.gloss = 0.1;
      if (surface !== 'paint') {
        const texture = new Texture(app.graphicsDevice, { name: surface, srgb: true, flipY: true });
        const apply = (source: HTMLCanvasElement | HTMLImageElement) => {
          texture.setSource(source);
          material.diffuseMap = texture;
          material.update();
        };
        if (surface === 'signs') {
          apply(this.atlas);
        } else {
          const image = new Image();
          image.onload = () => apply(image);
          image.src = `${import.meta.env.BASE_URL}assets/textures/${surface}.jpg`;
        }
      }
      material.update();
      instances.push(new MeshInstance(mesh, material, scenery));
    }
    scenery.addComponent('render', { meshInstances: instances, castShadows: false });
    app.root.addChild(scenery);
  }
}
