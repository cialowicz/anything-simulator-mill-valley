// Renders raked autumn leaf piles near the camera and burst sprays of leaves when kicked or
// blown apart (specs/52-autumn.md#leaf-piles-and-wakes).
import { type AppBase, Entity, type Mesh, MeshInstance } from 'playcanvas';
import { MeshData, mix, shade } from '../world/lowpoly';
import { lowPolyMaterial, toMesh } from './meshes';
import type { LeafBurst, LeafPile, LeafPiles } from '../gameplay/leaf-piles';

interface SprayParticle {
  entity: Entity;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  spin: number;
  life: number;
  maxLife: number;
}

function pileMeshData(color: number): MeshData {
  const m = new MeshData();
  const dark = shade(color, -0.35),
    light = shade(color, 0.18),
    gold = mix(color, 0xe0a828, 0.45);
  // Low, irregular raked mound of leaves.
  m.lump(0, 0.22, 0, 1.0, 0.36, 0.95, { bottom: dark, top: light });
  m.lump(0.35, 0.14, 0.22, 0.55, 0.24, 0.5, { bottom: dark, top: gold });
  m.lump(-0.32, 0.15, -0.25, 0.52, 0.22, 0.58, { bottom: dark, top: color });
  return m;
}

function leafChipMeshData(color: number): MeshData {
  const m = new MeshData();
  m.box(0, 0, 0, 0.18, 0.03, 0.12, color);
  return m;
}

export class LeafPilesRenderer {
  private readonly root = new Entity('Leaf piles');
  private readonly pileEntities = new Map<number, Entity>();
  private readonly pileMeshes = new Map<number, Mesh>();
  private readonly chipMeshes = new Map<number, Mesh>();
  private readonly sprays: SprayParticle[] = [];

  constructor(private readonly app: AppBase) {
    app.root.addChild(this.root);
  }

  private pileMesh(color: number): Mesh {
    let mesh = this.pileMeshes.get(color);
    if (!mesh) {
      mesh = toMesh(this.app.graphicsDevice, pileMeshData(color));
      mesh.incRefCount();
      this.pileMeshes.set(color, mesh);
    }
    return mesh;
  }

  private chipMesh(color: number): Mesh {
    let mesh = this.chipMeshes.get(color);
    if (!mesh) {
      mesh = toMesh(this.app.graphicsDevice, leafChipMeshData(color));
      mesh.incRefCount();
      this.chipMeshes.set(color, mesh);
    }
    return mesh;
  }

  spawnBurst(b: LeafBurst) {
    // Cap total active spray particles for iPad budget.
    const count = 14;
    for (let i = 0; i < count && this.sprays.length < 96; i++) {
      const angle = (i / count) * Math.PI * 2 + (b.id * 0.7);
      const speed = 2.2 + ((i * 37) % 10) * 0.35;
      const entity = new Entity('LeafChip');
      entity.addComponent('render', {
        meshInstances: [new MeshInstance(this.chipMesh(b.color), lowPolyMaterial())],
        castShadows: false,
        receiveShadows: false,
      });
      this.root.addChild(entity);
      this.sprays.push({
        entity,
        x: b.x + Math.cos(angle) * 0.5,
        y: b.y + 0.25 + (i % 3) * 0.15,
        z: b.z + Math.sin(angle) * 0.5,
        vx: b.vx + Math.cos(angle) * speed,
        vy: b.vy + 1.5 + (i % 4) * 0.7,
        vz: b.vz + Math.sin(angle) * speed,
        yaw: angle * 57.3,
        spin: 220 + (i % 5) * 90,
        life: 0,
        maxLife: 1.1 + (i % 4) * 0.25,
      });
    }
  }

  update(dt: number, now: number, camera: { x: number; z: number }, piles: LeafPiles, active: boolean) {
    this.root.enabled = active;
    if (!active) return;

    const range = 140;
    const seen = new Set<number>();
    for (const p of piles.piles) {
      if (Math.hypot(p.x - camera.x, p.z - camera.z) > range) continue;
      const intact = piles.intact(p, now);
      if (!intact) continue;
      seen.add(p.id);
      let e = this.pileEntities.get(p.id);
      if (!e) {
        e = this.makePile(p);
        this.pileEntities.set(p.id, e);
      }
      e.enabled = true;
    }
    for (const [id, e] of this.pileEntities) {
      if (!seen.has(id)) {
        e.destroy();
        this.pileEntities.delete(id);
      }
    }

    // Step burst leaf spray particles.
    for (let i = this.sprays.length - 1; i >= 0; i--) {
      const s = this.sprays[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        s.entity.destroy();
        this.sprays.splice(i, 1);
        continue;
      }
      s.vy -= 7.5 * dt;
      s.vx *= Math.max(0, 1 - 1.8 * dt);
      s.vz *= Math.max(0, 1 - 1.8 * dt);
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      s.yaw += s.spin * dt;
      s.entity.setPosition(s.x, s.y, s.z);
      s.entity.setEulerAngles(s.yaw * 0.6, s.yaw, s.yaw * 0.4);
    }
  }

  private makePile(p: LeafPile): Entity {
    const e = new Entity(`LeafPile-${p.id}`);
    e.addComponent('render', {
      meshInstances: [new MeshInstance(this.pileMesh(p.color), lowPolyMaterial())],
      castShadows: false,
      receiveShadows: true,
    });
    e.setPosition(p.x, p.y, p.z);
    e.setLocalScale(p.radius, 1, p.radius);
    e.setEulerAngles(0, (p.id * 47) % 360, 0);
    this.root.addChild(e);
    return e;
  }
}
