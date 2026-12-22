import { BLEND_NORMAL, CULLFACE_NONE, Mesh, PRIMITIVE_TRIANGLES, type AppBase, type Entity, type StandardMaterial } from 'playcanvas';
import { floorLoad, FormulaCues } from '../gameplay/formula-effects';
import type { Car } from '../physics/car';
import { exhaustTip } from '../world/models/formula';
import { glowMaterial, meshEntity } from './meshes';

const capacity = 128;
// Two triangles per streak, plus two four-sided cones per grid slot.
const vertices = capacity * 6 + 12 * 2 * 12;

// One dynamic mesh for the field. Sparks detach from the floor, while the
// exhaust cones are transformed from the actual tailpipes on each draw.
export class FormulaEffects {
  private readonly sparks = Array.from({ length: capacity }, () => ({
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, lift: 0, age: 1, life: 0,
  }));
  private next = 0;
  private seed = 73;
  private readonly positions = new Float32Array(vertices * 3);
  private readonly colors = new Uint8Array(vertices * 4);
  private count = 0;
  private mesh: Mesh;
  private entity: Entity;
  private readonly material = glowMaterial().clone() as StandardMaterial;

  constructor(app: AppBase) {
    const m = this.material;
    m.blendType = BLEND_NORMAL;
    m.opacityVertexColor = true;
    m.opacityVertexColorChannel = 'a';
    m.emissiveIntensity = 2;
    m.cull = CULLFACE_NONE;
    m.depthWrite = false;
    m.update();
    this.mesh = new Mesh(app.graphicsDevice);
    this.upload();
    this.entity = meshEntity(app.graphicsDevice, 'Formula sparks and flames', this.mesh,
      { material: m, castShadows: false, receiveShadows: false });
    this.entity.render!.meshInstances[0].cull = false;
    this.entity.enabled = false;
    app.root.addChild(this.entity);
  }

  private upload() {
    this.mesh.setPositions(this.positions);
    this.mesh.setColors32(this.colors);
    this.mesh.update(PRIMITIVE_TRIANGLES, false);
    this.mesh.primitive[0].count = this.count;
  }

  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  private vertex(x: number, y: number, z: number, green: number, blue: number, alpha: number) {
    const i = this.count++;
    this.positions[3 * i] = x;
    this.positions[3 * i + 1] = y;
    this.positions[3 * i + 2] = z;
    this.colors[4 * i] = 255;
    this.colors[4 * i + 1] = green;
    this.colors[4 * i + 2] = blue;
    this.colors[4 * i + 3] = alpha;
  }

  /** A burst of `count` sparks from under the floor, and the flames, `flame` m long. */
  emit(root: Entity, speed: number, count: number, flame: number) {
    const m = root.getWorldTransform().data;
    for (let i = 0; i < count; i++) {
      const p = this.sparks[this.next];
      this.next = (this.next + 1) % capacity;
      const x = (this.random() - 0.5) * 0.78;
      const lateral = 11 * x + this.random() * 4 - 2;
      const forward = speed * (0.35 + 0.5 * this.random());
      p.x = m[12] + m[0] * x + m[8] * 1.35;
      p.y = m[13] + m[1] * x + m[9] * 1.35 + 0.08;
      p.z = m[14] + m[2] * x + m[10] * 1.35;
      p.vx = m[0] * lateral - m[8] * forward;
      p.vy = m[1] * lateral - m[9] * forward;
      p.vz = m[2] * lateral - m[10] * forward;
      p.lift = 0.7 + this.random() * 2.6;
      p.age = 0;
      p.life = 0.17 + this.random() * 0.28;
    }
    if (flame <= 0) return;
    for (let side = -1; side <= 1; side += 2) {
      const u = side * exhaustTip.x, v = exhaustTip.y, w = exhaustTip.z;
      const x = m[12] + m[0] * u + m[4] * v + m[8] * w;
      const y = m[13] + m[1] * u + m[5] * v + m[9] * w;
      const z = m[14] + m[2] * u + m[6] * v + m[10] * w;
      const radius = 0.035 + flame * 0.092;
      const alpha = Math.min(1, flame * 7);
      for (let j = 0; j < 4; j++) {
        for (let k = j; k <= j + 1; k++) {
          const a = Math.cos(k * Math.PI / 2) * radius, b = Math.sin(k * Math.PI / 2) * radius;
          this.vertex(x + m[0] * a + m[4] * b, y + m[1] * a + m[5] * b, z + m[2] * a + m[6] * b, 207, 147, 255 * alpha);
        }
        this.vertex(x + m[8] * flame, y + m[9] * flame, z + m[10] * flame, 39, 0, 200 * alpha);
      }
    }
  }

  draw(dt: number) {
    for (const p of this.sparks) {
      if (p.age >= p.life) continue;
      const t = p.age, heat = 1 - t / p.life;
      const x = p.x + t * p.vx, z = p.z + t * p.vz;
      const y = p.y + t * p.vy + Math.max(0, t * (p.lift - 4.905 * t));
      const r = 0.007 + heat * 0.019;
      const trail = 0.006 + 0.023 * (p.life - 0.17) / 0.28;
      // Crossed tapered streaks stay visible from behind as well as broadside.
      for (let j = 0; j < 2; j++) {
        const a = j ? r : 0, b = j ? 0 : r;
        this.vertex(x - a, y - b, z - b, 104 + 151 * heat, 200 * heat * heat, 255 * heat);
        this.vertex(x + a, y + b, z + b, 104 + 151 * heat, 200 * heat * heat, 255 * heat);
        this.vertex(x - p.vx * trail, y - (p.vy + p.lift - 9.81 * t) * trail, z - p.vz * trail, 43, 0, 100 * heat);
      }
      p.age += dt;
    }
    this.entity.enabled = this.count > 0;
    if (this.count) this.upload();
    this.count = 0;
  }

  destroy() {
    this.entity.destroy();
    this.material.destroy();
  }
}

/** Shows what `cues` call for on the car drawn at `root`. */
export function showCues(pool: FormulaEffects, root: Entity, speed: number, cues: FormulaCues) {
  const sparks = cues.sparks ? 32 : cues.scrape ? 20 : 0;
  if (sparks || cues.flame > 0) pool.emit(root, speed, sparks, cues.flame);
}

/** Your Formula 88's flames and sparks out of any race: against the clock at the Ridge, or on the road (specs/73-formula-runoff-and-effects.md). */
export class RoadFormulaEffects {
  private drive: { id: string; cues: FormulaCues; pool: FormulaEffects } | null = null;
  private load = -1;

  constructor(private readonly app: AppBase) {}

  /** After each physics step of the one you're driving. */
  step(car: Car) {
    this.load = floorLoad(car.wheels, this.load);
  }

  /** Once a frame, with the one you're driving and what it's drawn at, or null. */
  draw(dt: number, driven: { id: string; root: Entity; car: Car } | null) {
    if (this.drive && this.drive.id !== driven?.id) {
      this.drive.pool.destroy();
      this.drive = null;
    }
    if (driven) {
      const { id, root, car } = driven;
      const { cues, pool } = (this.drive ??= { id, cues: new FormulaCues(), pool: new FormulaEffects(this.app) });
      if (dt > 0) {
        cues.update(dt, car.speed, car.controls.brake, car.controls.throttle * car.power, this.load);
        showCues(pool, root, car.speed, cues);
        pool.draw(dt);
      }
    }
    this.load = -1;
  }
}
