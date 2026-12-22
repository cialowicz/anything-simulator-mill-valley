import { BLEND_NORMAL, CULLFACE_NONE, Mesh, PRIMITIVE_TRIANGLES, type AppBase, type Entity, type StandardMaterial } from 'playcanvas';
import { floorLoad, FormulaCues } from '../gameplay/formula-effects';
import { ExhaustFlames } from '../gameplay/exhaust-flames';
import type { ModelId } from '../gameplay/vehicles';
import type { Car } from '../physics/car';
import type { Vec3 } from '../world/lowpoly';
import { exhaustTip } from '../world/models/formula';
import { exhaustTips } from '../world/models/rally-cars';
import { glowMaterial, meshEntity } from './meshes';

const capacity = 384;
const formulaTips: readonly Vec3[] = [-1, 1].map((side) => [side * exhaustTip.x, exhaustTip.y, exhaustTip.z]);

/** A fireball's rings from the pipe to its tip: how far along, and how wide as a share of its widest. */
const fireRings = [[0, 0.3], [0.3, 1], [0.68, 0.62], [1, 0.05]] as const;
const fireSides = 9;
type Glow = readonly [red: number, green: number, blue: number, alpha: number];
/** The flame and the core inside it: their size, and each ring's color and opacity. */
const fireShells: readonly { size: number; reach: number; colors: readonly Glow[] }[] = [
  { size: 1, reach: 1, colors: [[255, 170, 60, 200], [255, 122, 18, 125], [255, 78, 6, 150], [255, 36, 0, 0]] },
  { size: 0.55, reach: 0.68, colors: [[255, 252, 235, 255], [255, 240, 185, 245], [255, 205, 100, 235], [255, 190, 80, 170]] },
];
/** Segments round a disc of glow. */
const discSides = 12;
/** Rings of a glow, as a share of its size, and how much is left there: steep, then a long faint tail, so no rim shows at night. */
const discRings: [out: number, left: number][] = [[0.28, 0.42], [0.6, 0.09], [1, 0]];
const perDisc = discSides * (3 + 6 * (discRings.length - 1));
/** How high the road's glow is drawn over the car's own floor, m, which the downforce pushes down onto the road. */
const overRoad = 0.13;
const perFlame = fireShells.length * (fireRings.length - 1) * fireSides * 6 + 2 * perDisc;
// Two triangles a spark, and flames and glows for six cars at once; any more wait their turn.
const vertices = capacity * 6 + 12 * perFlame + 6 * perDisc;

/** How a spark flies: air drag, 1/s, gravity, m/s², and how much of its speed a bounce off the road keeps. */
const flight = { drag: 1.3, gravity: 9.81, bounce: 0.45 };
/** How long the eye holds a spark, s: at speed each is a streak this long along its motion past the car. */
const shutter = 0.02;

/** How high a spark that left the road at `lift` m/s is after `t` seconds, bouncing once. */
function hop(lift: number, t: number) {
  const { gravity, bounce } = flight, first = (2 * lift) / gravity;
  if (t < first) return t * (lift - (gravity / 2) * t);
  const again = t - first, up = lift * bounce;
  return Math.max(0, again * (up - (gravity / 2) * again));
}

// One dynamic mesh for the field. Sparks stream off the floor and stay behind in the world, while
// the flames are drawn from the actual tailpipes each frame.
export class FormulaEffects {
  private readonly sparks = Array.from({ length: capacity }, () => ({
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, carX: 0, carY: 0, carZ: 0, lift: 0, size: 0, age: 1, life: 0,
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

  private vertex(x: number, y: number, z: number, red: number, green: number, blue: number, alpha: number) {
    const i = this.count++;
    this.positions[3 * i] = x;
    this.positions[3 * i + 1] = y;
    this.positions[3 * i + 2] = z;
    this.colors[4 * i] = red;
    this.colors[4 * i + 1] = green;
    this.colors[4 * i + 2] = blue;
    this.colors[4 * i + 3] = alpha;
  }

  private spark(m: Float32Array, at: Vec3, speed: number, ago: number, forward: number, side: number, lift: number, size: number, life: number) {
    const p = this.sparks[this.next];
    this.next = (this.next + 1) % capacity;
    const [u, v, w] = at;
    // Where that part of the car was when it flew off, a moment ago.
    const back = w + speed * ago;
    p.x = m[12] + m[0] * u + m[4] * v + m[8] * back;
    p.y = m[13] + m[1] * u + m[5] * v + m[9] * back;
    p.z = m[14] + m[2] * u + m[6] * v + m[10] * back;
    p.vx = m[0] * side - m[8] * forward;
    p.vy = m[1] * side - m[9] * forward;
    p.vz = m[2] * side - m[10] * forward;
    p.carX = -m[8] * speed;
    p.carY = -m[9] * speed;
    p.carZ = -m[10] * speed;
    p.lift = lift;
    p.size = size;
    p.age = ago;
    p.life = life;
  }

  /**
   * About `count` sparks thrown off the floor in the last `dt` seconds, streaming back from the
   * skid at a car doing `speed`, and the road's glow under them, `grind` 0-1 bright.
   */
  shower(root: Entity, speed: number, count: number, dt: number, grind: number) {
    const m = root.getWorldTransform().data;
    const whole = Math.floor(count + this.random());
    for (let i = 0; i < whole; i++) {
      const ember = this.random() < 1 / 6, x = (this.random() - 0.5) * 0.9;
      const forward = speed * (ember ? 0.55 + 0.35 * this.random() : 0.25 + 0.6 * this.random());
      const lift = ember ? 2 + 2.6 * this.random() : 0.3 + 2 * this.random() ** 2;
      this.spark(m, [x, 0.1, 1.45 + 0.2 * this.random()], speed, this.random() * dt, forward, 7 * x + 3 * (this.random() - 0.5), lift,
        ember ? 0.014 : 0.006 + 0.005 * this.random(), ember ? 0.45 + 0.35 * this.random() : 0.14 + 0.3 * this.random());
    }
    if (grind <= 0) return;
    const flicker = grind * (0.7 + 0.3 * this.random());
    this.disc(m, [0, overRoad, 1.9], 0.8, 1.5, true, [255, 175, 70, 95 * flicker]);
  }

  /** A soft disc of glow round `at`, fading to nothing at its edge: flat on the road or facing back. */
  private disc(m: Float32Array, [u, v, w]: Vec3, wide: number, tall: number, flat: boolean, [red, green, blue, alpha]: Glow) {
    if (this.count + perDisc > vertices) return;
    const j = flat ? 8 : 4;
    const x = m[12] + m[0] * u + m[4] * v + m[8] * w, y = m[13] + m[1] * u + m[5] * v + m[9] * w, z = m[14] + m[2] * u + m[6] * v + m[10] * w;
    const rim = (n: number, out: number, left: number) => {
      const a = (n * 2 * Math.PI) / discSides, p = Math.cos(a) * wide * out, q = Math.sin(a) * tall * out;
      this.vertex(x + m[0] * p + m[j] * q, y + m[1] * p + m[j + 1] * q, z + m[2] * p + m[j + 2] * q, red, green * (0.6 + 0.4 * left), blue * left, alpha * left);
    };
    for (let k = 0; k < discSides; k++) {
      this.vertex(x, y, z, red, green, blue, alpha);
      rim(k, ...discRings[0]);
      rim(k + 1, ...discRings[0]);
      for (let i = 1; i < discRings.length; i++) {
        const near = discRings[i - 1], far = discRings[i];
        rim(k, ...near);
        rim(k, ...far);
        rim(k + 1, ...far);
        rim(k, ...near);
        rim(k + 1, ...far);
        rim(k + 1, ...near);
      }
    }
  }

  /**
   * A flame `flame` m long out of each tailpipe: a ragged fireball round a white-hot core, new
   * every frame so it flickers, with a glow round it and on the road below. It bulges behind the
   * pipe and licks up, to show from the chase camera above. A `bark`, 0-1, spits embers too.
   */
  fireball(root: Entity, flame: number, speed: number, bark: number, dt: number) {
    const m = root.getWorldTransform().data;
    for (const tip of this.tips) {
      if (this.count + perFlame > vertices) return;
      const [u, v, w] = tip;
      for (let i = Math.round(5 * bark); i > 0; i--)
        this.spark(m, tip, speed, this.random() * dt, speed - 4 - 9 * this.random(), 3 * (this.random() - 0.5), 0.4 + 1.6 * this.random(), 0.007, 0.15 + 0.25 * this.random());
      const stretch = 0.85 + 0.3 * this.random(), lean = (this.random() - 0.5) * 0.3 * flame;
      this.disc(m, [u, v + 0.05 * flame, w + 0.25 * flame], 0.2 + 0.45 * flame, 0.2 + 0.4 * flame, false, [255, 150, 50, 80 * Math.min(1, flame)]);
      this.disc(m, [u, overRoad, w + 0.35 * flame], 0.25 + 0.4 * flame, 0.3 + 0.7 * flame, true, [255, 140, 45, 48 * Math.min(1, flame)]);
      for (const { size, reach, colors } of fireShells) {
        const long = flame * reach * stretch, wide = size * (0.05 + 0.2 * flame), turn = this.random() * Math.PI;
        const rings = fireRings.map(([along, radius], i) => Array.from({ length: fireSides }, (_, k) => {
          const a = turn + (k * 2 * Math.PI) / fireSides, up = Math.max(0, Math.sin(a));
          // Uneven tongues, longest upward.
          const r = radius * wide * (i ? (0.45 + 1.1 * this.random() ** 1.5) * (1 + 0.55 * up) : 1);
          const x = u + Math.cos(a) * r + lean * along, y = v + Math.sin(a) * r + 0.32 * flame * along * along, z = w + along * long;
          return [m[12] + m[0] * x + m[4] * y + m[8] * z, m[13] + m[1] * x + m[5] * y + m[9] * z, m[14] + m[2] * x + m[6] * y + m[10] * z] as const;
        }));
        for (let i = 1; i < rings.length; i++)
          for (let k = 0; k < fireSides; k++) {
            const next = (k + 1) % fireSides;
            for (const [ring, q] of [[i - 1, k], [i, k], [i, next], [i - 1, k], [i, next], [i - 1, next]]) {
              const [x, y, z] = rings[ring][q], [red, green, blue, alpha] = colors[ring];
              this.vertex(x, y, z, red, green, blue, alpha);
            }
          }
      }
    }
  }

  draw(dt: number) {
    for (const p of this.sparks) {
      if (p.age >= p.life || this.count + 6 > vertices) continue;
      const t = p.age, heat = 1 - t / p.life, slowed = Math.exp(-flight.drag * t), far = (1 - slowed) / flight.drag;
      const x = p.x + far * p.vx, y = p.y + far * p.vy + hop(p.lift, t), z = p.z + far * p.vz;
      // The streak trails toward the car it flew off, no further than it has come.
      const held = Math.min(shutter, t + 0.004), rise = (y - p.y - far * p.vy - hop(p.lift, Math.max(0, t - held))) / held;
      const tx = (p.vx * slowed - p.carX) * held, ty = (p.vy * slowed - p.carY + rise) * held, tz = (p.vz * slowed - p.carZ) * held;
      const r = p.size * (0.5 + 0.5 * heat), alpha = 255 * Math.min(1, 1.7 * heat) * (0.7 + 0.3 * this.random());
      const green = 70 + 185 * Math.min(1, 1.15 * heat) ** 1.5, blue = 225 * heat ** 3;
      // Crossed tapered streaks stay visible from behind as well as broadside.
      for (let j = 0; j < 2; j++) {
        const a = j ? r : 0, b = j ? 0 : r;
        this.vertex(x - a, y - b, z - b, 255, green, blue, alpha);
        this.vertex(x + a, y + b, z + b, 255, green, blue, alpha);
        this.vertex(x - tx, y - ty, z - tz, 255, 60, 0, alpha * 0.25);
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

/** Shows what `cues` call for over the last `dt` seconds on the car drawn at `root`. */
export function showCues(pool: FormulaEffects, root: Entity, speed: number, cues: FormulaCues, dt: number) {
  if (cues.shower > 0) pool.shower(root, speed, cues.shower, dt, cues.grind);
  if (cues.flame > 0) pool.fireball(root, cues.flame, speed, cues.bark, dt);
}

/** The car you're driving, and what it's drawn at. */
export interface Driven {
  id: string;
  model: ModelId;
  root: Entity;
  car: Car;
}

/**
 * The flames and sparks of the car you're driving: a Formula 88 out of any race, against the clock
 * at the Ridge or on the road (specs/73-formula-runoff-and-effects.md), or a rally car changing
 * gear or lifting off (specs/86-rally-cars.md#flames-on-the-shift).
 */
export class RoadEffects {
  private drive: { id: string; pool: FormulaEffects; formula?: FormulaCues; rally?: ExhaustFlames } | null = null;
  private load = -1;

  constructor(private readonly app: AppBase) {}

  /** After each physics step of the one you're driving. */
  step(car: Car) {
    this.load = floorLoad(car.wheels, this.load);
  }

  private start({ id, model }: Driven) {
    if (model !== 'grpb' && model !== 'wrc') return { id, pool: new FormulaEffects(this.app), formula: new FormulaCues() };
    return { id, pool: new FormulaEffects(this.app, [exhaustTips[model]], 'Exhaust flames'), rally: new ExhaustFlames(model) };
  }

  /** Once a frame, with what you're driving if it has any, or null. Returns the size of a bang out of its exhaust, or 0. */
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
          showCues(pool, root, car.speed, formula, dt);
          bark = formula.bark;
        }
        if (rally) {
          // Nothing to burn in a dead engine.
          if (car.power > 0) rally.update(dt, car.speed, throttle);
          else rally.reset();
          if (rally.flame > 0) pool.fireball(root, rally.flame, car.speed, rally.bark, dt);
          bark = rally.bark;
        }
        pool.draw(dt);
      }
    }
    this.load = -1;
    return bark;
  }
}
