// Renders the Bolinas pumpkin patch, farm stand, scarecrow, hay bales, dynamic pumpkins
// (carried, loaded on vehicles, rolling/falling or smashed), and the 2.8 m solid corn maze
// (specs/52-autumn.md#the-bolinas-pumpkin-patch).
import { type AppBase, Entity, type Mesh, MeshInstance } from 'playcanvas';
import { MeshData, shade } from '../world/lowpoly';
import type { MillValley } from '../world/map';
import type { BolinasFarm } from '../gameplay/bolinas-patch';
import { lowPolyMaterial, toMesh } from './meshes';

function farmStandMesh(): MeshData {
  const m = new MeshData();
  const wood = 0x875e38;
  const darkWood = 0x5c3e24;
  const awningA = 0xc94222;
  const awningB = 0xf2dfc0;
  // Counter & side shelving.
  m.box(0, 0.55, 0, 5.2, 1.1, 1.5, wood);
  m.box(0, 1.13, 0, 5.4, 0.08, 1.7, darkWood);
  // Four corner posts.
  for (const sx of [-2.45, 2.45]) {
    for (const sz of [-0.68, 0.68]) {
      m.box(sx, 1.45, sz, 0.16, 2.9, 0.16, darkWood);
    }
  }
  // Striped pitched harvest awning.
  for (let i = 0; i < 6; i++) {
    const x = -2.3 + i * 0.92;
    m.box(x, 2.96, 0, 0.92, 0.16, 2.3, i % 2 === 0 ? awningA : awningB);
  }
  // Weighing scale platform in front of the stand (+x facing Mesa Road).
  m.box(2.3, 0.08, 2.1, 2.2, 0.16, 2.2, 0x62666b);
  m.box(2.3, 0.18, 2.1, 1.9, 0.05, 1.9, 0x8d9298);
  return m;
}

function scarecrowMesh(): MeshData {
  const m = new MeshData();
  // Cross post.
  m.box(0, 1.25, 0, 0.12, 2.5, 0.12, 0x5d4126);
  m.box(0, 1.68, 0, 1.85, 0.1, 0.1, 0x5d4126);
  // Plaid flannel shirt & denim overalls.
  m.box(0, 1.45, 0, 0.58, 0.72, 0.28, 0xb53a28);
  m.box(0, 0.96, 0, 0.46, 0.44, 0.26, 0x35537a);
  // Straw tufts at cuffs and hem.
  for (const sx of [-0.88, 0.88]) m.box(sx, 1.66, 0, 0.28, 0.18, 0.16, 0xd8b454);
  // Burlap head & wide straw hat.
  m.lump(0, 2.04, 0, 0.22, 0.24, 0.22, { bottom: 0xb99658, top: 0xd8b878 });
  m.cone([0, 2.24, 0], [0, 2.66, 0], 0.26, 7, 0x6e5128);
  m.cylinder([0, 2.22, 0], [0, 2.27, 0], 0.46, 0.48, 8, 0x7b5c30);
  return m;
}

function hayBaleMesh(): MeshData {
  const m = new MeshData();
  m.box(0, 0.45, 0, 1.75, 0.9, 1.05, 0xd6b050);
  m.box(-0.42, 0.45, 0, 0.05, 0.92, 1.07, 0x8a6a2a);
  m.box(0.42, 0.45, 0, 0.05, 0.92, 1.07, 0x8a6a2a);
  return m;
}

function unitPumpkinMesh(color: number): MeshData {
  const m = new MeshData();
  // Ribbed oblate pumpkin body (unit radius ~1, scaled by p.radius).
  m.lump(0, 0, 0, 1.0, 0.86, 1.0, { bottom: shade(color, -0.22), top: shade(color, 0.1) });
  // Green woody stem on top.
  m.cylinder([0, 0.78, 0], [0.08, 1.12, 0.04], 0.14, 0.08, 5, 0x3e6628);
  return m;
}

function smashedPumpkinMesh(color: number): MeshData {
  const m = new MeshData();
  m.box(-0.35, 0.08, 0.2, 0.52, 0.14, 0.45, shade(color, -0.1));
  m.box(0.32, 0.07, -0.25, 0.48, 0.12, 0.4, shade(color, 0.06));
  m.box(0.05, 0.05, 0.35, 0.42, 0.1, 0.36, 0xf2b444);
  m.box(-0.2, 0.06, -0.32, 0.38, 0.11, 0.34, color);
  return m;
}

function buildCornMazeMesh(farm: BolinasFarm, world: MillValley): MeshData {
  const m = new MeshData();
  const { maze } = farm;
  const h = maze.wallHeight;
  const thick = maze.wallHalf * 2;
  const stalkLow = 0x7b8634;
  const stalkMid = 0xa99e3c;
  const tassel = 0xd6bc5c;

  // Merge every corn-stalk wall into one single draw call for minimal frame time!
  for (let i = 0; i < maze.walls.length; i++) {
    const w = maze.walls[i];
    const mx = (w.x1 + w.x2) / 2;
    const mz = (w.z1 + w.z2) / 2;
    const gy = world.terrain.heightAt(mx, mz);
    const dx = w.x2 - w.x1;
    const dz = w.z2 - w.z1;
    const isX = Math.abs(dx) >= Math.abs(dz);
    const sx = isX ? Math.abs(dx) + thick * 0.5 : thick;
    const sz = isX ? thick : Math.abs(dz) + thick * 0.5;
    // Dense lower stalk wall, sunlit upper leaves, and golden tassels on top.
    m.box(mx, gy + h * 0.32, mz, sx, h * 0.64, sz, i % 2 === 0 ? stalkLow : shade(stalkLow, -0.07));
    m.box(mx, gy + h * 0.78, mz, sx * 0.94, h * 0.32, sz * 0.94, stalkMid);
    m.box(mx, gy + h * 0.97, mz, sx * 0.75, h * 0.14, sz * 0.75, tassel);
  }

  // Wooden entrance arch on the east opening.
  const ex = maze.x0 + maze.cols * maze.cellSize;
  const ez = maze.entrance.z;
  const egy = world.terrain.heightAt(ex, ez);
  for (const s of [-1.45, 1.45]) m.box(ex, egy + 1.65, ez + s, 0.24, 3.3, 0.24, 0x6b4728);
  m.box(ex, egy + 3.2, ez, 0.32, 0.42, 3.3, 0xb8481c);

  // Center goal totem & golden harvest bell.
  const cx = maze.center.x;
  const cz = maze.center.z;
  const cgy = world.terrain.heightAt(cx, cz);
  m.box(cx, cgy + 1.8, cz, 0.24, 3.6, 0.24, 0x6b4728);
  m.box(cx, cgy + 3.4, cz, 1.4, 0.5, 0.14, 0xe8a828);
  m.lump(cx, cgy + 0.55, cz + 0.6, 0.45, 0.4, 0.45, { bottom: 0xc85814, top: 0xf28220 });
  return m;
}

export class BolinasRenderer {
  private readonly root: Entity;
  private readonly mat;
  private built = false;
  private pumpkinEntities: { whole: Entity; smashed: Entity; id: number }[] = [];
  private meshes: Mesh[] = [];
  private farm: BolinasFarm | null = null;

  constructor(private readonly app: AppBase, private readonly world: MillValley) {
    this.root = new Entity('bolinas-farm');
    this.root.enabled = false;
    app.root.addChild(this.root);
    this.mat = lowPolyMaterial();
  }

  private addStatic(name: string, data: MeshData, x: number, y: number, z: number, yaw = 0) {
    const mesh = toMesh(this.app.graphicsDevice, data);
    this.meshes.push(mesh);
    const e = new Entity(name);
    e.addComponent('render', { meshInstances: [new MeshInstance(mesh, this.mat)] });
    e.setPosition(x, y, z);
    if (yaw) e.setLocalEulerAngles(0, (yaw * 180) / Math.PI, 0);
    this.root.addChild(e);
    return e;
  }

  private build(farm: BolinasFarm) {
    this.built = true;
    this.farm = farm;

    // Farm stand facing east toward Mesa Road.
    this.addStatic('bolinas-stand', farmStandMesh(), farm.stand.x, farm.stand.y, farm.stand.z, 0);
    this.addStatic('bolinas-scarecrow', scarecrowMesh(), farm.scarecrow.x, farm.scarecrow.y, farm.scarecrow.z, 0.4);

    const baleMesh = toMesh(this.app.graphicsDevice, hayBaleMesh());
    this.meshes.push(baleMesh);
    for (let i = 0; i < farm.hayBales.length; i++) {
      const b = farm.hayBales[i];
      const e = new Entity(`bolinas-bale-${i}`);
      e.addComponent('render', { meshInstances: [new MeshInstance(baleMesh, this.mat)] });
      e.setPosition(b.x, b.y, b.z);
      e.setLocalEulerAngles(0, (b.yaw * 180) / Math.PI, 0);
      this.root.addChild(e);
    }

    // Solid corn maze (single merged mesh).
    this.addStatic('bolinas-corn-maze', buildCornMazeMesh(farm, this.world), 0, 0, 0);

    // Share 3 pumpkin color meshes + 1 smashed mesh across all 48 pumpkins for cheap rendering.
    const palette = [0xd96b1e, 0xe47a24, 0xc95a18];
    const wholeMeshes = palette.map((c) => {
      const mesh = toMesh(this.app.graphicsDevice, unitPumpkinMesh(c));
      this.meshes.push(mesh);
      return mesh;
    });
    const smashMesh = toMesh(this.app.graphicsDevice, smashedPumpkinMesh(0xd96b1e));
    this.meshes.push(smashMesh);

    for (const p of farm.pumpkins) {
      const whole = new Entity(`pumpkin-${p.id}`);
      whole.addComponent('render', { meshInstances: [new MeshInstance(wholeMeshes[p.id % wholeMeshes.length], this.mat)] });
      whole.setLocalScale(p.radius, p.radius, p.radius);
      whole.setPosition(p.x, p.y, p.z);
      this.root.addChild(whole);

      const smashed = new Entity(`pumpkin-smashed-${p.id}`);
      smashed.addComponent('render', { meshInstances: [new MeshInstance(smashMesh, this.mat)] });
      smashed.setLocalScale(p.radius * 1.1, p.radius, p.radius * 1.1);
      smashed.enabled = false;
      this.root.addChild(smashed);

      this.pumpkinEntities.push({ whole, smashed, id: p.id });
    }
  }

  update(season: string, farm: BolinasFarm | null) {
    if (season !== 'autumn' || !farm) {
      this.root.enabled = false;
      return;
    }
    if (!this.built) this.build(farm);
    this.root.enabled = true;
    const f = this.farm!;
    for (let i = 0; i < this.pumpkinEntities.length; i++) {
      const slot = this.pumpkinEntities[i];
      const p = f.pumpkins[i];
      if (!p) continue;
      if (p.smashed) {
        slot.whole.enabled = false;
        slot.smashed.enabled = true;
        slot.smashed.setPosition(p.x, p.y - p.radius * 0.85, p.z);
      } else {
        slot.whole.enabled = true;
        slot.smashed.enabled = false;
        slot.whole.setPosition(p.x, p.y, p.z);
      }
    }
  }

  destroy() {
    this.root.destroy();
    for (const m of this.meshes) m.destroy();
    this.mat.destroy();
  }
}
