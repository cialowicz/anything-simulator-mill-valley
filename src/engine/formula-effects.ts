import { BLEND_NORMAL, CULLFACE_NONE, Mesh, PRIMITIVE_TRIANGLES, type AppBase, type Entity, type StandardMaterial } from 'playcanvas';
import { floorLoad, FormulaCues } from '../gameplay/formula-effects';
import { ShiftFlames, throwsFlames } from '../gameplay/shift-flames';
import type { ModelId } from '../gameplay/vehicles';
import type { Car } from '../physics/car';
import type { Vec3 } from '../world/lowpoly';
import { exhaustTip } from '../world/models/formula';
import { exhaustTips } from '../world/models/rally-cars';
import { glowMaterial, meshEntity } from './meshes';

const capacity = 128;
const formulaTips: readonly Vec3[] = [-1, 1].map((side) => [side * exhaustTip.x, exhaustTip.y, exhaustTip.z]);
// Two triangles per streak, plus two four-sided cones per grid slot.
const vertices = capacity * 6 + 12 * 2 * 12;

/** A fireball's rings from the pipe to its tip: how far along, and how wide as a share of its widest. */
const fireRings = [[0, 0.3], [0.3, 1], [0.68, 0.62], [1, 0.05]] as const;
/** The flame and the core inside it: their size, and each ring's green, blue and opacity (red is full). */
const fireShells = [
  { size: 1, reach: 1, colors: [[190, 90, 230], [150, 36, 225], [84, 8, 190], [36, 0, 30]] },
  { size: 0.55, reach: 0.68, colors: [[250, 225, 255], [240, 190, 255], [214, 120, 235], [150, 40, 60]] },
] as const;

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

  /** Flames come out of `tips`, in the model's own meters. */
  constructor(app: AppBase, private readonly tips = formulaTips, name = 'Formula sparks and flames') {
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
    this.entity = meshEntity(app.graphicsDevice, name, this.mesh,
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
    for (const [u, v, w] of this.tips) {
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

  /**
   * A rally car's flame, `flame` m long: a ragged fireball round a white-hot core, new every frame
   * so it flickers. It bulges behind the pipe and licks up, to show from the chase camera above.
   */
  fireball(root: Entity, flame: number) {
    const m = root.getWorldTransform().data;
    const sides = 6;
    for (const [u, v, w] of this.tips) {
      const stretch = 0.85 + 0.3 * this.random(), lean = (this.random() - 0.5) * 0.3 * flame;
      for (const { size, reach, colors } of fireShells) {
        const long = flame * reach * stretch, wide = size * (0.05 + 0.2 * flame), turn = this.random() * Math.PI;
        const rings = fireRings.map(([along, radius], i) => Array.from({ length: sides }, (_, k) => {
          const a = turn + (k * 2 * Math.PI) / sides, r = radius * wide * (i ? 0.7 + 0.6 * this.random() : 1);
          const x = u + Math.cos(a) * r + lean * along, y = v + Math.sin(a) * r + 0.22 * flame * along * along, z = w + along * long;
          return [m[12] + m[0] * x + m[4] * y + m[8] * z, m[13] + m[1] * x + m[5] * y + m[9] * z, m[14] + m[2] * x + m[6] * y + m[10] * z] as const;
        }));
        for (let i = 1; i < rings.length; i++)
          for (let k = 0; k < sides; k++) {
            const next = (k + 1) % sides;
            for (const [ring, q] of [[i - 1, k], [i, k], [i, next], [i - 1, k], [i, next], [i - 1, next]]) {
              const [x, y, z] = rings[ring][q], [green, blue, alpha] = colors[ring];
              this.vertex(x, y, z, green, blue, alpha);
            }
          }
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

/** The car you're driving, and what it's drawn at. */
export interface Driven {
  id: string;
  model: ModelId;
  root: Entity;
  car: Car;
}

/** Whether a model has flames or sparks of its own on the road. */
export const hasRoadEffects = (model: ModelId) => model === 'formula' || throwsFlames(model);

/**
 * The flames and sparks of the car you're driving: a Formula 88 out of any race, against the clock
 * at the Ridge or on the road (specs/73-formula-runoff-and-effects.md), or a rally car changing
 * gear (specs/86-rally-cars.md#flames-on-the-shift).
 */
export class RoadEffects {
  private drive: { id: string; pool: FormulaEffects; formula?: FormulaCues; rally?: ShiftFlames } | null = null;
  private load = -1;

  constructor(private readonly app: AppBase) {}

  /** After each physics step of the one you're driving. */
  step(car: Car) {
    this.load = floorLoad(car.wheels, this.load);
  }

  private start({ id, model }: Driven) {
    if (!throwsFlames(model)) return { id, pool: new FormulaEffects(this.app), formula: new FormulaCues() };
    return { id, pool: new FormulaEffects(this.app, [exhaustTips[model]], 'Exhaust flames'), rally: new ShiftFlames(model) };
  }

  /** Once a frame, with what you're driving if it has any, or null. Returns the size of a rally car's bang, or 0. */
  draw(dt: number, driven: Driven | null) {
    if (this.drive && this.drive.id !== driven?.id) {
      this.drive.pool.destroy();
      this.drive = null;
    }
    let bark = 0;
    if (driven) {
      const { root, car } = driven;
      const { formula, rally, pool } = (this.drive ??= this.start(driven));
      if (dt > 0) {
        const throttle = car.controls.throttle * car.power;
        if (formula) {
          formula.update(dt, car.speed, car.controls.brake, throttle, this.load);
          showCues(pool, root, car.speed, formula);
        }
        if (rally) {
          // Nothing to burn in a dead engine.
          if (car.power > 0) rally.update(dt, car.speed, throttle);
          else rally.reset();
          if (rally.flame > 0) pool.fireball(root, rally.flame);
          bark = rally.bark;
        }
        pool.draw(dt);
      }
    }
    this.load = -1;
    return bark;
  }
}
