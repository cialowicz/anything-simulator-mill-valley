// Little touches where vehicles meet the ground and water: rubber skid marks on the road, dust,
// pebbles, grass and mud flung off the wheels by the weather, and spray off wet roads and the
// water. See specs/35-graphics.md.
import {
  type AppBase,
  BLEND_NORMAL,
  Color,
  Entity,
  type Mesh,
  MeshInstance,
  StandardMaterial,
} from 'playcanvas';
import { MeshData, mix, type Vec3 as V } from '../world/lowpoly';
import { Bits, Puffs, SkidMarks, skiSpray, snowDebris, sprayRate, wheelDebris, type BitKind, type SkidWheel } from '../gameplay/graphics';
import type { Simulation } from '../gameplay/simulation';
import { tireTrace } from '../gameplay/tire-effects';
import { V3 } from '../physics/math';
import { darkenMaterial, toMesh } from './meshes';

/** A pool of puff entities sharing one mesh, each with its own opacity. */
class PuffPool {
  private entities: { e: Entity; mi: MeshInstance }[] = [];

  constructor(app: AppBase, mesh: Mesh, color: Color, size: number, lit: boolean, private readonly opacity: number, private readonly kind: 'dust' | 'spray' | 'mist' | 'snow') {
    const material = new StandardMaterial();
    // Half lit, half its own color, so the facets don't read as rock.
    material.diffuse = new Color(color.r * 0.6, color.g * 0.6, color.b * 0.6);
    material.emissive = lit ? new Color(color.r * 0.35, color.g * 0.35, color.b * 0.35) : color;
    material.useLighting = lit;
    material.opacity = opacity;
    material.blendType = BLEND_NORMAL;
    material.depthWrite = false;
    material.update();
    for (let i = 0; i < size; i++) {
      const e = new Entity('Puff');
      const mi = new MeshInstance(mesh, material);
      e.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: false });
      e.enabled = false;
      app.root.addChild(e);
      this.entities.push({ e, mi });
    }
  }

  draw(puffs: Puffs) {
    const list = puffs.list;
    for (let i = 0; i < this.entities.length; i++) {
      const { e, mi } = this.entities[i];
      const p = list[i];
      if (!p) {
        if (e.enabled) e.enabled = false;
        continue;
      }
      e.enabled = true;
      const remaining = puffs.opacity(p);
      const t = 1 - remaining;
      // The simulated center rises at vy. Bend thrown water and powder back to
      // the emission height over their lifetime. Fine mist and dust hang longer.
      const fall = this.kind === 'dust' ? 0.18 : this.kind === 'mist' ? 0.5 : 1;
      e.setPosition(p.x, p.y - fall * p.vy * p.age * t, p.z);
      // A fresh plume stretches along the fast axis, then spreads as it slows.
      const stretch = remaining * 0.045;
      const s = puffs.sizeOf(p) * (0.76 - 0.19 * t);
      const height = this.kind === 'spray' ? 0.62 + Math.min(0.78, p.vy * 0.22) * remaining : 0.58 + 0.24 * t;
      e.setLocalScale(s * (1 + Math.min(0.65, Math.abs(p.vx) * stretch)), s * height, s * (1 + Math.min(0.65, Math.abs(p.vz) * stretch)));
      // Fade the individual instance, leaving its shared material untouched.
      mi.setParameter('material_opacity', this.opacity * remaining * remaining * (1 + t));
    }
  }
}

/** Bits' colors: gray pebbles, green clippings, brown clods, darker when wet. */
const bitColors: Record<BitKind, Color> = {
  pebble: new Color(0.55, 0.52, 0.47),
  clipping: new Color(0.36, 0.55, 0.22),
  clod: new Color(0.42, 0.3, 0.19),
  wetClod: new Color(0.25, 0.17, 0.1),
  snow: new Color(0.93, 0.95, 0.98),
};

/** A pool of small solid bits sharing one mesh, colored by kind. */
class BitPool {
  private entities: { e: Entity; mi: MeshInstance }[] = [];
  private materials = {} as Record<BitKind, StandardMaterial>;

  constructor(app: AppBase, mesh: Mesh, size: number) {
    for (const kind of Object.keys(bitColors) as BitKind[]) {
      const c = bitColors[kind];
      const m = new StandardMaterial();
      m.diffuse = c;
      m.emissive = new Color(c.r * 0.25, c.g * 0.25, c.b * 0.25);
      m.update();
      this.materials[kind] = m;
    }
    for (let i = 0; i < size; i++) {
      const e = new Entity('Wheel debris');
      const mi = new MeshInstance(mesh, this.materials.pebble);
      e.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: false });
      e.enabled = false;
      app.root.addChild(e);
      this.entities.push({ e, mi });
    }
  }

  draw(bits: Bits) {
    const list = bits.list;
    for (let i = 0; i < this.entities.length; i++) {
      const { e, mi } = this.entities[i];
      const b = list[i];
      if (!b) {
        if (e.enabled) e.enabled = false;
        continue;
      }
      e.enabled = true;
      const m = this.materials[b.kind];
      if (mi.material !== m) mi.material = m;
      e.setPosition(b.x, b.y, b.z);
      const k = bits.scaleOf(b);
      // Clippings are flat blades; clods and pebbles lumps.
      if (b.kind === 'clipping') e.setLocalScale(k * 1.6, k * 0.3, k * 0.6);
      else e.setLocalScale(k, k * 0.8, k);
    }
  }
}

/** The weather where vehicles drive: how wet the ground is and the wind (m/s along x and z). */
export interface GroundWeather {
  wetness: number;
  wind: { x: number; z: number };
}

export class SurfaceEffects {
  readonly marks = new SkidMarks();
  private readonly marksEntity = new Entity('Skid marks');
  private marksMesh: Mesh | null = null;
  private builtVersion = -1;
  private rebuildIn = 0;
  private readonly dust = new Puffs(120, 1 / 3);
  private readonly spray = new Puffs(80, 1 / 2);
  /** Wet road mist and pale tire smoke share the same pool. */
  readonly roadSpray = new Puffs(100, 1 / 2);
  readonly bits = new Bits();
  /** Snow thrown up by wheels, tracks, skis, skates and the plow (specs/48-seasons.md#how-it-looks). */
  readonly snow = new Puffs(160, 0.6);
  private readonly snowPool: PuffPool;
  private readonly dustPool: PuffPool;
  private readonly sprayPool: PuffPool;
  private readonly roadSprayPool: PuffPool;
  private readonly bitPool: BitPool;
  /** Fractions of a puff owed, per source. */
  private owed = new Map<string, number>();
  private seed = 1;

  constructor(private readonly app: AppBase) {
    app.root.addChild(this.marksEntity);
    const blob = new MeshData();
    blob.blob(0, 0, 0, 0.5, 0.42, 0.5, 0xffffff, 7);
    const mesh = toMesh(app.graphicsDevice, blob);
    mesh.incRefCount();
    this.dustPool = new PuffPool(app, mesh, new Color(0.72, 0.64, 0.5), 120, true, 0.2, 'dust');
    this.sprayPool = new PuffPool(app, mesh, new Color(0.93, 0.96, 1), 80, true, 0.5, 'spray');
    this.roadSprayPool = new PuffPool(app, mesh, new Color(0.82, 0.85, 0.88), 100, true, 0.22, 'mist');
    this.snowPool = new PuffPool(app, mesh, new Color(0.97, 0.98, 1), 160, false, 0.6, 'snow');
    const lump = new MeshData();
    lump.blob(0, 0, 0, 0.5, 0.5, 0.5, 0xffffff, 3);
    const lumpMesh = toMesh(app.graphicsDevice, lump);
    lumpMesh.incRefCount();
    this.bitPool = new BitPool(app, lumpMesh, 160);
  }

  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  /** Emits `rate` puffs a second from source `key`, built by `make`. */
  private emit(key: string, rate: number, dt: number, make: () => void) {
    if (rate <= 0) {
      this.owed.delete(key);
      return;
    }
    let owed = (this.owed.get(key) ?? 0) + rate * dt;
    while (owed >= 1) {
      make();
      owed -= 1;
    }
    this.owed.set(key, owed);
  }

  update(dt: number, sim: Simulation, time: number, weather: GroundWeather = { wetness: 0, wind: { x: 0, z: 0 } }) {
    const wet = weather.wetness;
    const wheels: SkidWheel[] = [];
    for (const e of sim.vehicles) {
      const p = e.physics;
      const v = p.body.velocity;
      const pace = Math.hypot(v.x, v.z);
      if (p.body.sleeping || (pace < 1 && !p.wheels.some(w => w.rotation && w.skidding))) continue;
      const directionScale = 1 / Math.max(1, pace);
      const bike = e.spec.kind === 'car' && e.spec.bike;
      p.wheels.forEach((w, i) => {
        if (!w.contact) return;
        const trace = w.rotation ? tireTrace(w, pace) : undefined;
        if (trace === null) return;
        const key = `${e.id}:${i}`;
        wheels.push({ key, x: w.center.x, y: w.groundY, z: w.center.z, width: bike ? 0.12 : 0.22, skidding: trace?.marking ?? w.skidding, slide: w.slide, surface: w.surface });
        // Normally only the rear throws debris. A spinning front tire can dig in too.
        if (w.front && !bike && !(trace && w.skidding)) return;
        const speed = trace?.speed ?? pace;
        const wetness = trace ? w.wetness : wet;
        const rates = wheelDebris(w.surface, trace && w.snow ? 0 : speed, wetness);
        this.emit(`d${key}`, rates.dust, dt, () =>
          this.dust.add({
            x: w.center.x + (this.random() - 0.5) * 0.4,
            y: w.groundY + 0.25,
            z: w.center.z + (this.random() - 0.5) * 0.4,
            vx: -v.x * 0.15 + (this.random() - 0.5) * 1.2,
            vy: 0.5 + this.random() * 0.6,
            vz: -v.z * 0.15 + (this.random() - 0.5) * 1.2,
            size: 0.35 + this.random() * 0.3 + speed * 0.012,
            life: 1.5,
          }),
        );
        // A fine mist on wet roads, or longer-lived smoke on dry pavement.
        const smoke = trace?.smoke ?? 0;
        this.emit(`r${key}`, rates.spray + smoke, dt, () =>
          this.roadSpray.add({
            x: w.center.x - v.x * directionScale * w.radius + (this.random() - 0.5) * 0.3,
            y: w.groundY + 0.2,
            z: w.center.z - v.z * directionScale * w.radius + (this.random() - 0.5) * 0.3,
            vx: v.x * 0.25 + (this.random() - 0.5) * 0.8,
            vy: 0.3 + this.random() * 0.5,
            vz: v.z * 0.25 + (this.random() - 0.5) * 0.8,
            size: 0.3 + this.random() * 0.2 + speed * 0.015,
            life: smoke ? 1.2 : 0.7,
          }),
        );
        // Bits flung up and back off the tread: they trail the vehicle as it drives away.
        const fling = (kind: BitKind, size: number) =>
          this.bits.add({
            x: w.center.x - v.x * directionScale * w.radius * 0.8,
            y: w.groundY + 0.15,
            z: w.center.z - v.z * directionScale * w.radius * 0.8,
            vx: v.x * (0.1 + this.random() * 0.25) + (this.random() - 0.5) * 2,
            vy: 1.5 + this.random() * 2.5 + speed * 0.04,
            vz: v.z * (0.1 + this.random() * 0.25) + (this.random() - 0.5) * 2,
            size: size * (0.7 + this.random() * 0.6),
            ground: w.groundY + 0.02,
            kind,
          });
        // Snow off the tread: a fan of powder behind, and clumps; a snowmobile's track throws a rooster tail.
        const tracked = e.model === 'snowmobile';
        const snowy = snowDebris(w.snow, speed, tracked);
        this.emit(`n${key}`, snowy.powder, dt, () =>
          this.snow.add({
            x: w.center.x - v.x * directionScale * w.radius + (this.random() - 0.5) * 0.4,
            y: w.groundY + 0.25,
            z: w.center.z - v.z * directionScale * w.radius + (this.random() - 0.5) * 0.4,
            vx: v.x * (tracked ? 0.05 : 0.2) + (this.random() - 0.5) * 1.6,
            vy: (tracked ? 2.5 : 1) + this.random() * (tracked ? 2.5 : 1) + speed * 0.04,
            vz: v.z * (tracked ? 0.05 : 0.2) + (this.random() - 0.5) * 1.6,
            size: 0.15 + this.random() * 0.15 + speed * 0.008,
            life: tracked ? 1.2 : 0.8,
          }),
        );
        this.emit(`k${key}`, snowy.clumps, dt, () => fling('snow', 0.09));
        this.emit(`p${key}`, rates.pebbles, dt, () => fling('pebble', 0.06));
        this.emit(`c${key}`, rates.clippings, dt, () => fling('clipping', 0.09));
        this.emit(`m${key}`, rates.clods, dt, () => fling(wetness > 0.5 ? 'wetClod' : 'clod', 0.1));
      });
      if (pace < 1) continue;
      const speed = pace;
      // The plow's blade throws the snow it clears off to the right, in a curling arc.
      if (e.model === 'plow' && speed > 2 && e.spec.kind === 'car') {
        const fwd = p.body.forward;
        const side = new V3(-fwd.z, 0, fwd.x).normalize();
        const tip = p.body.position.addScaled(fwd, e.spec.length / 2).addScaled(side, 1.8);
        const lying = sim.world.snowAt?.(tip.x, tip.z, sim.world.ground(tip.x, tip.z, tip.y + 2).surface);
        if (lying && lying.depth > 0.03 && lying.condition !== 'ice')
          this.emit(`plow${e.id}`, Math.min(40, speed * 3 * Math.min(1, lying.depth * 4)), dt, () =>
            this.snow.add({
              x: tip.x + (this.random() - 0.5) * 0.6,
              y: sim.world.ground(tip.x, tip.z, tip.y + 2).y + 0.5,
              z: tip.z + (this.random() - 0.5) * 0.6,
              vx: v.x * 0.6 + side.x * (3 + this.random() * 3),
              vy: 1.5 + this.random() * 2,
              vz: v.z * 0.6 + side.z * (3 + this.random() * 3),
              size: 0.25 + this.random() * 0.25,
              life: 1.1,
            }),
          );
      }
      // Spray from the bow or the floats, moving on the water.
      const b = p.body.position;
      const surface = sim.surfaceAt(b.x, b.z);
      // Afloat: deep water under it (not a dock), and the hull or floats down at the surface.
      const onWater = sim.world.ground(b.x, b.z, surface - 1).y < surface - 0.4 && b.y < surface + 3.5 && b.y > surface - 2;
      const forward = p.body.forward;
      const right = new V3(-forward.z, 0, forward.x).normalize();
      const length = e.spec.kind !== 'plane' ? e.spec.length / 2 : e.spec.floats ? e.spec.floats.front : 3;
      this.emit(`s${e.id}`, sprayRate(onWater, speed), dt, () => {
        const side = this.random() < 0.5 ? -1 : 1;
        const across = e.spec.kind === 'plane' && e.spec.floats ? e.spec.floats.x : e.spec.kind === 'boat' ? e.spec.width * 0.45 : 0.8;
        this.spray.add({
          x: b.x + forward.x * length * 0.7 + right.x * side * across,
          y: surface + 0.2,
          z: b.z + forward.z * length * 0.7 + right.z * side * across,
          vx: v.x * 0.5 + right.x * side * (1.5 + this.random() * 1.5),
          vy: 1.2 + this.random() * 1.4,
          vz: v.z * 0.5 + right.z * side * (1.5 + this.random() * 1.5),
          size: 0.25 + this.random() * 0.2 + speed * 0.01,
          life: 0.8,
        });
      });
    }
    // A hull landing from a jump throws spray out to both sides, more the harder it lands.
    for (const splash of sim.splashes.splice(0)) {
      const count = Math.round(Math.min(24, 6 + splash.speed * 4));
      for (let i = 0; i < count; i++) {
        const angle = this.random() * Math.PI * 2;
        const out = 1.5 + this.random() * 2 + splash.speed * 0.6;
        this.spray.add({
          x: splash.x + Math.cos(angle) * splash.width * 0.5,
          y: splash.y + 0.2,
          z: splash.z + Math.sin(angle) * splash.width * 0.5,
          vx: Math.cos(angle) * out,
          vy: 1.5 + this.random() * 1.5 + splash.speed * 0.8,
          vz: Math.sin(angle) * out,
          size: 0.35 + this.random() * 0.3 + splash.speed * 0.05,
          life: 1,
        });
      }
    }
    this.skierSpray(dt, sim);
    this.marks.update(time, wheels);
    this.dust.step(dt, weather.wind);
    this.spray.step(dt, weather.wind);
    this.roadSpray.step(dt, weather.wind);
    this.snow.step(dt, weather.wind);
    this.bits.step(dt);
    this.dustPool.draw(this.dust);
    this.sprayPool.draw(this.spray);
    this.roadSprayPool.draw(this.roadSpray);
    this.snowPool.draw(this.snow);
    this.bitPool.draw(this.bits);
    // Rebuild the marks when they change (at most 10 times a second), and once a second to fade.
    this.rebuildIn -= dt;
    if ((this.marks.version !== this.builtVersion && this.rebuildIn <= 0) || this.rebuildIn < -1) this.buildMarks(time);
  }

  /**
   * Snow sprayed off your skis as they scrub in a turn or a snowplow (and shaved ice off skates
   * stopping): thrown out ahead and to the outside of the turn, the harder the more.
   */
  private skierSpray(dt: number, sim: Simulation) {
    const w = sim.walker;
    const st = sim.mode === 'foot' ? w.stance : null;
    const v = w.slide;
    const speed = v ? Math.hypot(v.vx, v.vz) : 0;
    const rate = st && v && speed > 1.5 ? skiSpray(st.scrub) : 0;
    this.emit('skier', rate, dt, () => {
      const fx = -Math.sin(w.yaw),
        fz = -Math.cos(w.yaw);
      // Outward: the way the body slides across the skis, else to the turn's outside.
      const along = v!.vx * fx + v!.vz * fz;
      let ox = v!.vx - fx * along,
        oz = v!.vz - fz * along;
      const l = Math.hypot(ox, oz);
      if (l > 0.2) {
        ox /= l;
        oz /= l;
      } else {
        const side = st!.turn >= 0 ? -1 : 1;
        ox = -fz * side;
        oz = fx * side;
      }
      const out = 1.5 + this.random() * 2.5 + Math.min(4, st!.scrub * 0.15);
      this.snow.add({
        x: w.x + (this.random() - 0.5) * 0.5,
        y: w.y + 0.15,
        z: w.z + (this.random() - 0.5) * 0.5,
        vx: v!.vx * 0.7 + ox * out,
        vy: 1 + this.random() * 1.8,
        vz: v!.vz * 0.7 + oz * out,
        size: 0.08 + this.random() * 0.1,
        life: 0.6,
      });
    });
  }

  private buildMarks(time: number) {
    this.builtVersion = this.marks.version;
    this.rebuildIn = 0.1;
    const mesh = new MeshData();
    for (const s of this.marks.segments) {
      const dx = s.bx - s.ax,
        dz = s.bz - s.az;
      const l = Math.hypot(dx, dz) || 1;
      const px = (-dz / l) * (s.width / 2),
        pz = (dx / l) * (s.width / 2);
      const k = s.dark * this.marks.fade(s, time);
      const color = mix(0xffffff, 0x2a2a2a, k);
      const lift = 0.03;
      const pts: V[] = [
        [s.ax - px, s.ay + lift, s.az - pz],
        [s.ax + px, s.ay + lift, s.az + pz],
        [s.bx + px, s.by + lift, s.bz + pz],
        [s.bx - px, s.by + lift, s.bz - pz],
      ];
      // Facing up, on top of the road's paint.
      const up = (pts[1][2] - pts[0][2]) * (pts[2][0] - pts[0][0]) - (pts[1][0] - pts[0][0]) * (pts[2][2] - pts[0][2]);
      mesh.polygon(up > 0 ? pts : pts.reverse(), color, 5);
    }
    if (this.marksMesh) {
      this.marksEntity.removeComponent('render');
      this.marksMesh.destroy();
      this.marksMesh = null;
    }
    if (!mesh.vertexCount) return;
    this.marksMesh = toMesh(this.app.graphicsDevice, mesh);
    this.marksEntity.addComponent('render', { meshInstances: [new MeshInstance(this.marksMesh, darkenMaterial())], castShadows: false, receiveShadows: false });
  }
}
