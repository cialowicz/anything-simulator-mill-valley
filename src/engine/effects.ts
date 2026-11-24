// Brief visual effects for shots: a muzzle flash, a bright tracer line, and a puff where it
// lands — dust on the ground and buildings, sparks on vehicles, a white "pow" on people and
// animals. No blood.
import { type AppBase, Entity, type Mesh, Vec3 } from 'playcanvas';
import { MeshData } from '../world/lowpoly';
import type { Shot } from '../gameplay/simulation';
import { glowMaterial, meshEntity, toMesh } from './meshes';

interface Effect {
  entity: Entity;
  age: number;
  life: number;
  grow: number;
  size: number;
}

export class Effects {
  private live: Effect[] = [];
  private meshes: Record<'tracer' | 'flash' | 'dust' | 'spark' | 'pow', Mesh>;

  constructor(private readonly app: AppBase) {
    const make = (build: (m: MeshData) => void) => {
      const m = new MeshData();
      build(m);
      const mesh = toMesh(app.graphicsDevice, m);
      mesh.incRefCount();
      return mesh;
    };
    this.meshes = {
      // A unit-long bar along -z from the origin.
      tracer: make((m) => m.box(0, 0, -0.5, 0.03, 0.03, 1, 0xfff1a8)),
      flash: make((m) => {
        m.blob(0, 0, 0, 0.09, 0.09, 0.16, 0xffd25a, 4);
        m.box(0, 0, -0.1, 0.22, 0.03, 0.03, 0xffe9a0);
        m.box(0, 0, -0.1, 0.03, 0.22, 0.03, 0xffe9a0);
      }),
      dust: make((m) => m.blob(0, 0, 0, 0.5, 0.42, 0.5, 0xb9ab8e, 4)),
      spark: make((m) => {
        for (const [x, y, z] of [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ])
          m.box(0, 0, 0, 0.06 + x * 0.5, 0.06 + y * 0.5, 0.06 + z * 0.5, 0xffd96a);
      }),
      pow: make((m) => m.blob(0, 0, 0, 0.5, 0.5, 0.5, 0xf6f4ef, 5)),
    };
  }

  private add(mesh: Mesh, at: Vec3, life: number, size: number, grow: number, glow: boolean) {
    const entity = meshEntity(this.app.graphicsDevice, 'Effect', mesh, {
      castShadows: false,
      receiveShadows: false,
      material: glow ? glowMaterial() : undefined,
    });
    entity.setPosition(at);
    entity.setLocalScale(size, size, size);
    this.app.root.addChild(entity);
    this.live.push({ entity, age: 0, life, grow, size });
    return entity;
  }

  shot(s: Shot) {
    const from = new Vec3(s.from.x, s.from.y, s.from.z),
      to = new Vec3(s.to.x, s.to.y, s.to.z);
    const flash = this.add(this.meshes.flash, from, 0.05, 1, 0, true);
    flash.lookAt(to);
    const length = from.distance(to);
    if (length > 0.5) {
      const tracer = this.add(this.meshes.tracer, from, 0.06, 1, 0, true);
      tracer.lookAt(to);
      tracer.setLocalScale(1, 1, length);
    }
    if (s.hit) {
      const kind = s.hit === 'world' ? 'dust' : s.hit === 'car' || s.hit === 'vehicle' ? 'spark' : 'pow';
      this.add(this.meshes[kind], to, kind === 'spark' ? 0.15 : 0.45, kind === 'pow' ? 0.35 : 0.25, kind === 'spark' ? 0 : 1.6, kind === 'spark');
    }
  }

  /** A puff where the bat connects. */
  thwack(at: { x: number; y: number; z: number }) {
    this.add(this.meshes.pow, new Vec3(at.x, at.y, at.z), 0.3, 0.25, 1.2, false);
  }

  update(dt: number) {
    for (const e of this.live) {
      e.age += dt;
      const t = e.age / e.life;
      // Flashes and tracers just blink; puffs grow, then shrink away at the end.
      if (e.life <= 0.1) continue;
      const scale = e.size * (1 + e.grow * t) * Math.min(1, (1 - t) * 4);
      e.entity.setLocalScale(scale, scale, scale);
    }
    for (const e of this.live) if (e.age >= e.life) e.entity.destroy();
    this.live = this.live.filter((e) => e.age < e.life);
  }
}
