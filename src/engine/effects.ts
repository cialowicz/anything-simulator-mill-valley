// Brief visual effects for shots: a muzzle flash, a bright tracer line, and a puff where it
// lands — dust on the ground and buildings, sparks on vehicles, a white "pow" on people and
// animals. No blood. And vehicles blowing up: a fireball, a flash, smoke and debris.
import { type AppBase, BLEND_NORMAL, Color, Entity, type Mesh, StandardMaterial, Vec3 } from 'playcanvas';
import { MeshData } from '../world/lowpoly';
import type { Shot } from '../gameplay/simulation';
import { turretWeapons } from '../gameplay/turrets';
import { glowMaterial, meshEntity, toMesh } from './meshes';
import { MissileTrails } from './missile-trails';
import { puffBlob, soften, softPuffMaterial } from './soft';

interface Effect {
  entity: Entity;
  age: number;
  life: number;
  grow: number;
  size: number;
  /** Moving pieces: m/s, and how hard they fall (smoke rises with a negative pull). */
  velocity?: Vec3;
  gravity?: number;
  /** Tumbling debris, degrees per second about each axis. */
  spin?: Vec3;
  /** A flash of light that fades with the effect: its starting intensity. */
  light?: number;
  /** Drawn out this many times as long along the way it's going (streams of water). */
  stretch?: number;
}

/** Water in the air: pale, a little see-through, and bright even from underneath. */
let wet: StandardMaterial | undefined;
function waterMaterial() {
  if (!wet) {
    wet = new StandardMaterial();
    wet.diffuse = new Color(0.8, 0.9, 1);
    wet.emissive = new Color(0.28, 0.36, 0.46);
    wet.opacity = 0.7;
    wet.blendType = BLEND_NORMAL;
    wet.depthWrite = false;
    wet.update();
  }
  return wet;
}

let pink: StandardMaterial | undefined;
/** The tanker's retardant: the deep pink-red of the real stuff, a little see-through. */
function retardantMaterial() {
  if (!pink) {
    pink = new StandardMaterial();
    pink.diffuse = new Color(0.82, 0.22, 0.24);
    pink.emissive = new Color(0.3, 0.06, 0.07);
    pink.opacity = 0.8;
    pink.blendType = BLEND_NORMAL;
    pink.depthWrite = false;
    soften(pink);
  }
  return pink;
}

export class Effects {
  private live: Effect[] = [];
  private meshes: Record<'tracer' | 'bolt' | 'flash' | 'dust' | 'spark' | 'pow' | 'rocket' | 'smoke' | 'fire' | 'core' | 'flame' | 'soot' | 'debris' | 'drop' | 'splash', Mesh>;
  private seed = 7;
  /** Vehicle explosions drawn so far (for tests). */
  explosions = 0;
  private flying: Entity[] = [];
  private trailTime = 0;
  /** The F-16's Sidewinders in flight, and their smoke. */
  readonly missiles: MissileTrails;

  constructor(private readonly app: AppBase) {
    this.missiles = new MissileTrails(app);
    const make = (build: (m: MeshData) => void) => {
      const m = new MeshData();
      build(m);
      const mesh = toMesh(app.graphicsDevice, m);
      mesh.incRefCount();
      return mesh;
    };
    const puff = (color: number, height: number) => make((m) => m.append(puffBlob(color, 9, height)));
    this.meshes = {
      // A unit-long bar along -z from the origin.
      tracer: make((m) => m.box(0, 0, -0.5, 0.03, 0.03, 1, 0xfff1a8)),
      // Steelsuit's blaster bolt: thicker, white-blue.
      bolt: make((m) => {
        m.box(0, 0, -0.5, 0.09, 0.09, 1, 0xbfefff);
        m.box(0, 0, -0.5, 0.04, 0.04, 1.01, 0xffffff);
      }),
      flash: make((m) => {
        m.blob(0, 0, 0, 0.09, 0.09, 0.16, 0xffd25a, 4);
        m.box(0, 0, -0.1, 0.22, 0.03, 0.03, 0xffe9a0);
        m.box(0, 0, -0.1, 0.03, 0.22, 0.03, 0xffe9a0);
      }),
      dust: puff(0xb9ab8e, 0.42),
      drop: make((m) => m.blob(0, 0, 0, 0.5, 0.5, 0.5, 0xffffff, 5)),
      splash: puff(0xeaf6ff, 0.35),
      spark: make((m) => {
        for (const [x, y, z] of [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ])
          m.box(0, 0, 0, 0.06 + x * 0.5, 0.06 + y * 0.5, 0.06 + z * 0.5, 0xffd96a);
      }),
      pow: puff(0xf6f4ef, 0.5),
      // A rocket along -z with a bright exhaust.
      rocket: make((m) => {
        m.cylinder([0, 0, 0.3], [0, 0, -0.25], 0.06, 0.06, 6, 0xd9d4c8);
        m.cylinder([0, 0, -0.25], [0, 0, -0.42], 0.06, 0.0, 6, 0xc8312c);
        m.blob(0, 0, 0.38, 0.07, 0.07, 0.12, 0xffc05a, 4);
      }),
      smoke: puff(0x8d8a85, 0.45),
      fire: puff(0xffa63d, 0.5),
      core: puff(0xfff0a8, 0.5),
      flame: puff(0xf2541b, 0.5),
      soot: puff(0x2c2a29, 0.45),
      debris: make((m) => {
        m.box(0, 0, 0, 0.42, 0.08, 0.3, 0x2b2826);
        m.box(0.12, 0.06, 0, 0.12, 0.1, 0.24, 0x4a4541);
      }),
    };
    const { dust, splash, pow, smoke, fire, core, flame, soot } = this.meshes;
    this.puffs = new Set([dust, splash, pow, smoke, fire, core, flame, soot]);
  }

  /** The round soft ones among the shapes. */
  private readonly puffs: ReadonlySet<Mesh>;

  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  private add(mesh: Mesh, at: Vec3, life: number, size: number, grow: number, look: boolean | StandardMaterial, motion?: Pick<Effect, 'velocity' | 'gravity' | 'spin' | 'stretch'>) {
    const entity = meshEntity(this.app.graphicsDevice, 'Effect', mesh, {
      castShadows: false,
      receiveShadows: false,
      material: this.puffs.has(mesh) ? (typeof look === 'boolean' ? softPuffMaterial(look) : look) : look === true ? glowMaterial() : look || undefined,
    });
    entity.setPosition(at);
    entity.setLocalScale(size, size, size);
    this.app.root.addChild(entity);
    this.live.push({ entity, age: 0, life, grow, size, ...motion });
    return entity;
  }

  shot(s: Shot) {
    const from = new Vec3(s.from.x, s.from.y, s.from.z),
      to = new Vec3(s.to.x, s.to.y, s.to.z);
    const flash = this.add(this.meshes.flash, from, 0.05, 1, 0, true);
    flash.lookAt(to);
    const length = from.distance(to);
    if (length > 0.5) {
      const tracer = this.add(s.weapon === 'blaster' ? this.meshes.bolt : this.meshes.tracer, from, s.weapon === 'blaster' ? 0.12 : 0.06, 1, 0, true);
      tracer.lookAt(to);
      tracer.setLocalScale(1, 1, length);
    }
    if (s.hit) {
      const kind = s.hit === 'world' ? 'dust' : s.hit === 'car' || s.hit === 'vehicle' ? 'spark' : 'pow';
      this.add(this.meshes[kind], to, kind === 'spark' ? 0.15 : 0.45, kind === 'pow' ? 0.35 : 0.25, kind === 'spark' ? 0 : 1.6, kind === 'spark');
    }
  }

  /**
   * A burst of the fire engine's water, in the air `flight` s: a thick stream of droplets that
   * spread as they arc to where it lands, and a splash as they get there.
   */
  water(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }, flight: number) {
    const t = Math.max(0.15, flight);
    // The pull that lands them on time: the sim's arc is sped up, so it falls harder.
    const pull = 9.8 / turretWeapons.water.pace ** 2;
    for (let i = 0; i < 3; i++) {
      // Each strays a little as it goes, up to about 1 m by the time it lands.
      const r = () => ((this.random() - 0.5) * 1.8) / t;
      const velocity = new Vec3((to.x - from.x) / t + r(), (to.y - from.y) / t + 0.5 * pull * t + r() * 0.5, (to.z - from.z) / t + r());
      // Spread along the way gone since the last burst, so the stream has no gaps.
      const gone = ((i + this.random()) / 3) * turretWeapons.water.rate;
      const at = new Vec3(from.x + velocity.x * gone, from.y + velocity.y * gone - 0.5 * pull * gone ** 2, from.z + velocity.z * gone);
      velocity.y -= pull * gone;
      const size = 0.24 + this.random() * 0.14;
      const drop = this.add(this.meshes.drop, at, Math.max(0.1, t - gone), size, 2.6, waterMaterial(), { velocity, gravity: pull, stretch: 4 });
      drop.lookAt(at.x + velocity.x, at.y + velocity.y, at.z + velocity.z);
      drop.setLocalScale(size, size, size * 4);
    }
    if (this.random() < 0.5) {
      const r = () => (this.random() - 0.5) * 5;
      const splash = this.add(this.meshes.splash, new Vec3(to.x + r(), to.y + 0.25, to.z + r()), 0.55, 0.9, 2.6, false);
      // Not before the water gets there.
      splash.enabled = false;
      this.live[this.live.length - 1].age = -t;
    }
  }

  /**
   * A burst of the tanker's retardant, falling `flight` s (specs/27-cargo-plane.md#retardant):
   * red blobs that spread and fall behind the airplane, and a red splash where they land.
   */
  retardant(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }, flight: number) {
    const t = Math.max(0.3, flight);
    for (let i = 0; i < 2; i++) {
      // Straight from the belly to the ground, spreading as it goes: the sim's slowing fall is
      // drawn as a steady one, which looks much the same from the cockpit or the chase view.
      const r = () => (this.random() - 0.5) * 6;
      const velocity = new Vec3((to.x + r() - from.x) / t, (to.y - from.y) / t, (to.z + r() - from.z) / t);
      const blob = this.add(this.meshes.pow, new Vec3(from.x, from.y - i * 0.5, from.z), t, 1.2 + this.random(), 1.6, retardantMaterial(), { velocity });
      blob.setLocalScale(1.4, 1.4, 1.4);
    }
    const r = () => (this.random() - 0.5) * 8;
    const splash = this.add(this.meshes.pow, new Vec3(to.x + r(), to.y + 0.6, to.z + r()), 1.4, 3, 1.2, retardantMaterial());
    // Not before it gets there.
    splash.enabled = false;
    this.live[this.live.length - 1].age = -t;
  }

  /** Powdered sugar puffing out of its sacks (specs/47-speedboat-challenges.md#the-sugar). */
  spill(at: { x: number; y: number; z: number }) {
    const r = () => (this.random() - 0.5) * 1.2;
    for (let i = 0; i < 3; i++)
      this.add(this.meshes.pow, new Vec3(at.x + r() * 0.6, at.y + this.random() * 0.3, at.z + r() * 0.6), 0.9, 0.28, 2.8, false, { velocity: new Vec3(r(), 0.8 + this.random(), r()), gravity: -0.4 });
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

  /**
   * A vehicle blowing up: a bright fireball swelling from about 4 m to 10 m across, flame
   * blobs bursting out of it, a flash that lights the street, a column of black smoke and
   * chunks of debris thrown out to fall back.
   */
  explosion(at: { x: number; y: number; z: number }) {
    this.explosions++;
    const p = new Vec3(at.x, at.y, at.z);
    const r = () => this.random() * 2 - 1;
    this.add(this.meshes.fire, p, 0.7, 4, 1.5, true);
    this.add(this.meshes.core, p, 0.4, 2.6, 1.4, true);
    for (let i = 0; i < 7; i++) {
      const from = new Vec3(p.x + r() * 1.5, p.y + this.random() * 1.2, p.z + r() * 1.5);
      this.add(i % 2 ? this.meshes.flame : this.meshes.core, from, 0.5 + this.random() * 0.4, 1.6 + this.random() * 1.4, 1.2, true, { velocity: new Vec3(r() * 5, 3 + this.random() * 5, r() * 5), gravity: 2 });
    }
    for (let i = 0; i < 9; i++) {
      const from = new Vec3(p.x + r() * 1.2, p.y + 0.5 + this.random() * 1.5, p.z + r() * 1.2);
      this.add(this.meshes.soot, from, 2.4 + this.random() * 1.2, 1.6 + this.random(), 1.6, false, { velocity: new Vec3(r() * 1.2, 2.5 + this.random() * 2.5, r() * 1.2), gravity: -0.3 });
    }
    for (let i = 0; i < 12; i++) {
      const velocity = new Vec3(r() * 9, 6 + this.random() * 8, r() * 9);
      this.add(this.meshes.debris, p.clone(), 1.4 + this.random() * 0.6, 0.6 + this.random() * 0.8, 0, false, { velocity, gravity: 9.8, spin: new Vec3(r() * 700, r() * 700, r() * 700) });
    }
    this.add(this.meshes.dust, new Vec3(p.x, p.y - 0.5, p.z), 1.4, 3, 1.4, false);
    // The flash: a short-lived warm light.
    const flash = new Entity('Explosion flash');
    flash.addComponent('light', { type: 'omni', color: new Color(1, 0.62, 0.25), intensity: 6, range: 30, castShadows: false });
    flash.setPosition(p.x, p.y + 1.5, p.z);
    this.app.root.addChild(flash);
    this.live.push({ entity: flash, age: 0, life: 0.5, grow: 0, size: 1, light: 6 });
  }

  /** A puff where the bat connects. */
  /** Mr. Hangreen's ground pound: a ring of dust rolling out to `radius`, and one in the middle. */
  pound(at: { x: number; y: number; z: number }, radius: number) {
    const n = 12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = radius * 0.35;
      this.add(this.meshes.dust, new Vec3(at.x + Math.cos(a) * r, at.y + 0.3, at.z + Math.sin(a) * r), 0.9, 0.7, 2.2, false, {
        velocity: new Vec3(Math.cos(a) * radius * 1.2, 0.6, Math.sin(a) * radius * 1.2),
      });
    }
    this.add(this.meshes.dust, new Vec3(at.x, at.y + 0.4, at.z), 1, 1.2, 1.8, false);
  }

  thwack(at: { x: number; y: number; z: number }) {
    this.add(this.meshes.pow, new Vec3(at.x, at.y, at.z), 0.3, 0.25, 1.2, false);
  }

  update(dt: number) {
    for (const e of this.live) {
      e.age += dt;
      // Waiting its turn.
      if (e.age < 0) continue;
      e.entity.enabled = true;
      const t = e.age / e.life;
      if (e.light !== undefined) {
        e.entity.light!.intensity = e.light * Math.max(0, 1 - t) ** 2;
        continue;
      }
      const v = e.velocity;
      if (v) {
        v.y -= (e.gravity ?? 0) * dt;
        const at = e.entity.getPosition();
        e.entity.setPosition(at.x + v.x * dt, at.y + v.y * dt, at.z + v.z * dt);
        // Smoke slows as it spreads; flames and debris keep going.
        if ((e.gravity ?? 0) < 0) v.mulScalar(Math.max(0, 1 - 0.6 * dt));
      }
      if (e.spin) e.entity.rotateLocal(e.spin.x * dt, e.spin.y * dt, e.spin.z * dt);
      // Flashes and tracers just blink; puffs grow, then shrink away at the end.
      if (e.life <= 0.1) continue;
      const scale = e.size * (1 + e.grow * t) * Math.min(1, (1 - t) * 4);
      if (e.stretch && v) {
        const at = e.entity.getPosition();
        e.entity.lookAt(at.x + v.x, at.y + v.y, at.z + v.z);
      }
      e.entity.setLocalScale(scale, scale, scale * (e.stretch ?? 1));
    }
    for (const e of this.live) if (e.age >= e.life) e.entity.destroy();
    this.live = this.live.filter((e) => e.age < e.life);
  }
}
