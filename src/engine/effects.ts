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
  private meshes: Record<'tracer' | 'flash' | 'dust' | 'spark' | 'pow' | 'rocket' | 'smoke' | 'fire', Mesh>;
  private flying: Entity[] = [];
  private trailTime = 0;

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
      // A rocket along -z with a bright exhaust.
      rocket: make((m) => {
        m.cylinder([0, 0, 0.3], [0, 0, -0.25], 0.06, 0.06, 6, 0xd9d4c8);
        m.cylinder([0, 0, -0.25], [0, 0, -0.42], 0.06, 0.0, 6, 0xc8312c);
        m.blob(0, 0, 0.38, 0.07, 0.07, 0.12, 0xffc05a, 4);
      }),
      smoke: make((m) => m.blob(0, 0, 0, 0.5, 0.45, 0.5, 0x8d8a85, 4)),
      fire: make((m) => m.blob(0, 0, 0, 0.5, 0.5, 0.5, 0xffa63d, 5)),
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

  /** Keeps one rocket entity per rocket in flight, with a puff of smoke trailing each. */
  rockets(list: readonly { position: { x: number; y: number; z: number }; velocity: { x: number; y: number; z: number } }[], dt: number) {
    while (this.flying.length < list.length) {
      const e = meshEntity(this.app.graphicsDevice, 'Rocket', this.meshes.rocket, { castShadows: false });
      this.app.root.addChild(e);
      this.flying.push(e);
    }
    while (this.flying.length > list.length) this.flying.pop()!.destroy();
    this.trailTime += dt;
    const trail = this.trailTime > 0.03;
    if (trail) this.trailTime = 0;
    list.forEach((r, i) => {
      const e = this.flying[i];
      const p = new Vec3(r.position.x, r.position.y, r.position.z);
      e.setPosition(p);
      e.lookAt(p.x + r.velocity.x, p.y + r.velocity.y, p.z + r.velocity.z);
      if (trail) this.add(this.meshes.smoke, p, 0.7, 0.18, 1.8, false);
    });
  }

  /** A rocket's burst: a flash of fire inside a growing puff of smoke. */
  blast(at: { x: number; y: number; z: number }) {
    const p = new Vec3(at.x, at.y, at.z);
    this.add(this.meshes.fire, p, 0.35, 1.2, 2.2, true);
    this.add(this.meshes.smoke, p, 1.4, 1.4, 2.4, false);
    this.add(this.meshes.dust, p, 1.1, 1.6, 1.4, false);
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
