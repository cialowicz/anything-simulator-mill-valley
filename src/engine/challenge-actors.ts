// What a flight challenge draws (specs/43-flight-challenges.md#whats-in-a-course): its gold
// rings (the next two bright), red balloons, the bullseye target with a windsock, and each
// thermal as a tall column of pale motes spiraling up. A speedboat challenge's buoy gates and
// finish ride on the water, and its sacks of sugar in the boat (specs/47-speedboat-challenges.md).
import { BLEND_NORMAL, Entity, StandardMaterial, type AppBase, type Mesh } from 'playcanvas';
import { MeshData, type Vec3 } from '../world/lowpoly';
import { drapePolygon, type DrapePoint } from '../world/drape';
import type { MillValley, Terrain } from '../world/map';
import { pacePose } from '../gameplay/dot';
import { specs, type BoatSpec } from '../gameplay/vehicles';
import { boatModel, propModel } from '../world/models';
import type { Activities } from '../gameplay/activities';
import { airRules } from '../gameplay/air';
import type { Course } from '../gameplay/challenges';
import { glowMaterial, haloMaterial, lowPolyMaterial, meshEntity, toMesh } from './meshes';
import { roadSurfaceMaterial } from './world-render';

/** A hoop standing up, its hole `radius` across, facing along -z. */
function ringModel(radius: number, color: number) {
  const m = new MeshData();
  const thick = 0.35;
  const around = 28,
    sides = 6;
  const rings: Vec3[][] = [];
  for (let k = 0; k <= around; k++) {
    const a = (k / around) * Math.PI * 2;
    const cx = Math.cos(a) * (radius + thick),
      cy = Math.sin(a) * (radius + thick);
    rings.push(
      Array.from({ length: sides }, (_, s): Vec3 => {
        const b = (s / sides) * Math.PI * 2;
        const out = Math.cos(b) * thick;
        return [cx + Math.cos(a) * out, cy + Math.sin(a) * out, Math.sin(b) * thick];
      }),
    );
  }
  m.tube(rings, color, { caps: false });
  return m;
}

/** A red balloon, 3 m across, its middle at the origin, with its knot and a short string. */
function balloonModel() {
  const m = new MeshData();
  m.blob(0, 0, 0, 1.5, 1.7, 1.5, { bottom: 0xb3261e, top: 0xf0473a }, 7);
  m.cone([0, -1.62, 0], [0, -1.9, 0], 0.14, 5, 0xb3261e);
  m.cylinder([0, -1.9, 0], [0, -4.2, 0], 0.02, 0.02, 3, 0xe8e2d4);
  return m;
}

/** A small pale mote of rising air. */
function moteModel() {
  const m = new MeshData();
  m.blob(0, 0, 0, 0.45, 0.45, 0.45, 0xd8e4ec, 3);
  return m;
}

/**
 * The bullseye laid on the ground at `t`, its rings red and white out to the target's radius,
 * draped exactly over the terrain `raise` above it (over a ball field's paint, or a runway
 * drawn above the terrain), in world coordinates.
 */
function targetModel(t: { x: number; z: number; radius: number }, terrain: Terrain, raise: number) {
  const m = new MeshData();
  const R = t.radius;
  const radii = [R, R * 0.8, R * 0.6, R * 0.4, R * 0.2, R * 0.06, 0];
  const segments = 36;
  const at = (r: number, a: number): DrapePoint => ({ x: t.x + Math.cos(a) * r, z: t.z + Math.sin(a) * r, t: 0 });
  for (let i = 0; i < radii.length - 1; i++) {
    const color = i % 2 ? 0xf4f1ea : 0xd23a2c;
    for (let k = 0; k < segments; k++) {
      const a0 = (k / segments) * Math.PI * 2,
        a1 = ((k + 1) / segments) * Math.PI * 2;
      const piece = radii[i + 1] > 0 ? [at(radii[i], a0), at(radii[i], a1), at(radii[i + 1], a1), at(radii[i + 1], a0)] : [at(radii[i], a0), at(radii[i], a1), at(0, 0)];
      // Counter-clockwise seen from above, as the drape wants.
      const p = piece;
      const up = (p[1].z - p[0].z) * (p[2].x - p[0].x) - (p[1].x - p[0].x) * (p[2].z - p[0].z);
      drapePolygon(m, terrain, raise, up < 0 ? p.reverse() : p, color, color, [8, 8]);
    }
  }
  return m;
}

/** A gate's inflatable racing buoy, 4.6 m from its waterline to its tip, floating at y = 0. */
function buoyModel(color: number) {
  const m = new MeshData();
  m.blob(0, 0.35, 0, 1.4, 0.9, 1.4, color, 7);
  m.cylinder([0, 0.8, 0], [0, 2.4, 0], 0.8, 0.55, 8, color);
  m.cylinder([0, 2.4, 0], [0, 2.9, 0], 0.56, 0.48, 8, 0xf4f1ea);
  m.cone([0, 2.9, 0], [0, 4.6, 0], 0.48, 8, color);
  return m;
}

/** A small marker of the finish off a dock. */
function markerModel() {
  const m = new MeshData();
  m.blob(0, 0.15, 0, 0.35, 0.3, 0.35, { bottom: 0xd23a2c, top: 0xf4f1ea }, 5);
  return m;
}

/** A paper sack of powdered sugar, tied at the top, its base at y = 0. */
function sackModel() {
  const m = new MeshData();
  m.box(0, 0.19, 0, 0.36, 0.38, 0.26, 0xf7f4ec, [0.85, 0.8]);
  m.box(0, 0.41, 0, 0.2, 0.08, 0.1, 0xe9e2d0, [1.3, 1.2]);
  m.box(0, 0.2, 0.135, 0.26, 0.16, 0.01, 0x3f74c4);
  m.box(0, 0.2, 0.142, 0.16, 0.05, 0.01, 0xf7f4ec);
  return m;
}

/** Blue enamel, rolled brass rim, flower on the lid and two canvas straps. */
function tinModel() {
  const m = new MeshData();
  m.cylinder([0, 0, 0], [0, 0.25, 0], 0.32, 0.32, 24, 0x1956ad);
  m.cylinder([0, 0.21, 0], [0, 0.27, 0], 0.335, 0.335, 24, 0xf3c575);
  m.cylinder([0, 0.27, 0], [0, 0.29, 0], 0.31, 0.31, 24, 0x3078cb);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    m.blob(0.09 * Math.cos(a), 0.29, 0.09 * Math.sin(a), 0.04, 0.01, 0.04, 0xfff3db, 4);
  }
  m.blob(0, 0.29, 0, 0.05, 0.01, 0.05, 0xeeb34b, 5);
  for (const side of [-0.18, 0.18]) {
    m.box(side, 0.3, 0, 0.06, 0.018, 0.6, 0x73462e);
    for (const z of [-0.29, 0.29]) m.box(side, 0.07, z, 0.06, 0.46, 0.02, 0x73462e);
  }
  return m;
}

/** Where the sacks sit, on the speedboat's bench behind the two seats (the model's frame). */
const sackSpots: readonly Vec3[] = [
  [-0.48, 0.9, 2.02],
  [0, 0.9, 2.08],
  [0.46, 0.9, 2.0],
];

export class ChallengeRenderer {
  private meshes = new Map<string, Mesh>();
  /** What's drawn for the course flying now, built when it starts. */
  private shown: {
    course: Course;
    rings: Entity[];
    balloons: Entity[];
    target: Entity | null;
    sock: Entity | null;
    motes: { e: Entity; thermal: number; u: number; a: number; r: number }[];
    /** Buoys riding the water, and the sacks in the boat. */
    floats: Entity[];
    sacks: Entity[];
    tin?: Entity;
    pace?: Entity;
  } | null = null;
  private time = 0;
  private lavender?: StandardMaterial;

  constructor(
    private readonly app: AppBase,
    private readonly world: MillValley,
    private readonly activities: Activities,
  ) {
    // The landing target lets go of its copy of the geometry, so after a graphics reset it's
    // gone: drop what's drawn, and the next frame draws the course afresh from the run.
    app.graphicsDevice.on('devicerestored', () => this.clear());
  }

  private mesh(key: string, build: () => MeshData) {
    let m = this.meshes.get(key);
    if (!m) {
      m = toMesh(this.app.graphicsDevice, build());
      m.incRefCount();
      this.meshes.set(key, m);
    }
    return m;
  }

  private groundAt = (x: number, z: number) => this.world.ground(x, z, 1e4).y;

  /** Entities on the root, for each part of the course. */
  private build(course: Course) {
    const device = this.app.graphicsDevice;
    const add = (e: Entity) => (this.app.root.addChild(e), e);
    const boat = course.craft === 'speedboat';
    const floats: Entity[] = [];
    const rings = course.rings.map((r) => {
      const e = add(new Entity('Challenge ring'));
      e.setPosition(r.x, r.y, r.z);
      e.setEulerAngles(0, (Math.atan2(-r.dx, -r.dz) * 180) / Math.PI, 0);
      for (const [key, color, glow] of [
        ['ring-next', 0xffc93a, true],
        ['ring-soon', 0xe8a823, false],
        ['ring-later', 0xb9ad8c, false],
      ] as const) {
        const material = glow ? glowMaterial() : undefined;
        let part: Entity;
        if (boat) {
          // A buoy at each side of the gate.
          const hue = key === 'ring-next' ? 0xffc93a : 0xf0761f;
          part = new Entity(key);
          for (const side of [-1, 1]) {
            const b = meshEntity(device, 'Gate buoy', this.mesh(`buoy-${hue}`, () => buoyModel(hue)), { castShadows: false, material });
            b.setLocalPosition(side * r.radius, 0, 0);
            part.addChild(b);
            floats.push(b);
          }
        } else part = meshEntity(device, key, this.mesh(key, () => ringModel(r.radius, color)), { castShadows: false, material });
        part.name = key;
        e.addChild(part);
      }
      return e;
    });
    const balloons = course.balloons.map((b) => {
      const e = add(meshEntity(device, 'Challenge balloon', this.mesh('balloon', balloonModel), { castShadows: false }));
      e.setPosition(b.x, b.y, b.z);
      return e;
    });
    let target: Entity | null = null,
      sock: Entity | null = null;
    if (course.target && boat) {
      // A ring of small buoys round the finish, where there's water to float them.
      const t = course.target;
      target = add(new Entity('Finish buoys'));
      for (let k = 0; k < 16; k++) {
        const x = t.x + Math.cos((k / 16) * Math.PI * 2) * t.radius,
          z = t.z + Math.sin((k / 16) * Math.PI * 2) * t.radius;
        const wl = this.world.waterLevel;
        if (wl - this.world.ground(x, z, wl - 1).y < 0.5 || this.world.solid(x, z, 1, wl - 0.5, wl + 1)) continue;
        const b = meshEntity(device, 'Finish buoy', this.mesh('marker', markerModel), { castShadows: false });
        b.setLocalPosition(x, wl, z);
        target.addChild(b);
        floats.push(b);
      }
    } else if (course.target) {
      // Drawn like the roads and a ball field's paint, so it lies on top of them.
      // Just above whatever is drawn there: the grass, or a runway's surface.
      const t0 = course.target;
      const raise = Math.max(0.1, this.world.ground(t0.x, t0.z, 1e4).y - this.world.terrain.heightAt(t0.x, t0.z) + 0.04);
      target = add(meshEntity(device, 'Landing target', targetModel(t0, this.world.terrain, raise), { castShadows: false, letGo: true, material: roadSurfaceMaterial() }));
      const t = course.target;
      const sx = t.x + t.radius + 6,
        sz = t.z;
      sock = add(meshEntity(device, 'Target windsock', this.mesh('sock', () => propModel('windsock')), { castShadows: false }));
      sock.setPosition(sx, this.groundAt(sx, sz), sz);
      // The sock streams out downwind (its sock points along +z in the model).
      const w = course.air.wind;
      sock.setEulerAngles(0, w ? (Math.atan2(w.x, w.z) * 180) / Math.PI : 90, 0);
    }
    const motes: NonNullable<typeof this.shown>['motes'] = [];
    course.air.thermals.forEach((_, thermal) => {
      for (let k = 0; k < 90; k++) {
        const e = add(meshEntity(device, 'Thermal mote', this.mesh('mote', moteModel), { castShadows: false, receiveShadows: false, material: haloMaterial() }));
        motes.push({ e, thermal, u: (k * 0.618) % 1, a: k * 2.4, r: 0.15 + 0.6 * ((k * 0.377) % 1) });
      }
    });
    const sacks = course.parts.sugar ? sackSpots.map(() => meshEntity(device, 'Sugar sack', this.mesh('sack', sackModel))) : [];
    const tin = course.id === 'slalom' ? meshEntity(device, 'Cookie tin', this.mesh('tin', tinModel)) : undefined;
    let pace: Entity | undefined;
    if (course.id === 'goldenGate') {
      if (!this.lavender) {
        const m = lowPolyMaterial().clone() as StandardMaterial;
        this.lavender = m;
        m.emissive.set(0.38, 0.22, 0.72);
        m.blendType = BLEND_NORMAL;
        m.opacity = 0.52;
        m.depthWrite = false;
        m.update();
      }
      const hull = this.mesh('pace', () => boatModel({ ...(specs.speedboat as BoatSpec), paint: 0x9764e8, trim: 0xe4d8ff }).body);
      pace = add(meshEntity(device, 'Dot and Ruth', hull, { castShadows: false, receiveShadows: false, material: this.lavender }));
      // Bay waves is a transparent grid centered on the camera. Blend after
      // that grid, still depth-testing against its surface and solid boats.
      pace.render!.meshInstances[0].calculateSortDistance = () => -1000;
    }
    this.shown = { course, rings, balloons, target, sock, motes, floats, sacks, tin, pace };
  }

  private clear() {
    const s = this.shown;
    if (!s) return;
    for (const e of [...s.rings, ...s.balloons, ...s.motes.map((m) => m.e), ...s.sacks, s.target, s.sock, s.tin, s.pace]) e?.destroy();
    this.shown = null;
  }

  /** `surface` is the water's height at a point, and `boat` your speedboat's model as drawn. */
  update(dt: number, camera: { x: number; z: number }, surface?: (x: number, z: number) => number, boat?: Entity | null) {
    this.time += dt;
    const r = this.activities.running;
    const course = r?.kind === 'challenge' ? this.activities.map.courses[r.course] : null;
    if (!course || !r || r.kind !== 'challenge') return this.clear();
    if (this.shown?.course !== course) {
      this.clear();
      this.build(course);
    }
    const s = this.shown!;
    const run = r.run;
    // Rings: those flown or skipped are gone; the next one glows, the one after is gold, the rest faint.
    s.rings.forEach((e, i) => {
      e.enabled = i >= run.next;
      if (!e.enabled) return;
      const look = i === run.next ? 'ring-next' : i === run.next + 1 ? 'ring-soon' : 'ring-later';
      for (const part of e.children as Entity[]) part.enabled = part.name === look;
    });
    s.balloons.forEach((e, i) => {
      e.enabled = !run.popped.has(i);
      if (!e.enabled) return;
      const b = course.balloons[i];
      e.setPosition(b.x, b.y + Math.sin(this.time * 1.3 + i) * 0.25, b.z);
    });
    // Buoys bob on the water.
    if (surface)
      for (const b of s.floats) {
        const p = b.getPosition();
        if (Math.hypot(p.x - camera.x, p.z - camera.z) < 800) b.setPosition(p.x, surface(p.x, p.z), p.z);
      }
    if (s.tin && boat && s.tin.parent !== boat) {
      boat.addChild(s.tin);
      s.tin.setLocalPosition(...sackSpots[1]);
    }
    if (s.pace) {
      const pose = pacePose(course, run.clock);
      s.pace.enabled = !!pose;
      if (pose) {
        const water = surface?.(pose.x, pose.z) ?? this.world.waterLevel;
        const planing = Math.min(1, run.clock / 12);
        s.pace.setPosition(pose.x, water - 0.5 + planing * 0.2, pose.z);
        s.pace.setEulerAngles(4 * planing, pose.yaw * 180 / Math.PI, pose.bank * 180 / Math.PI);
      }
    }
    // The sacks ride in the boat, slumping lower as the sugar goes.
    s.sacks.forEach((e, i) => {
      if (boat && e.parent !== boat) {
        boat.addChild(e);
        e.setLocalPosition(...sackSpots[i]);
        e.setLocalEulerAngles(0, (i - 1) * 14, 0);
      }
      e.enabled = Boolean(boat);
      e.setLocalScale(1, 0.55 + 0.45 * run.sugar, 1);
    });
    // Thermals: motes rise at the thermal's lift, spiraling, leaning downwind, near you only.
    const wind = course.air.wind;
    for (const m of s.motes) {
      const t = course.air.thermals[m.thermal];
      const show = Math.hypot(t.x - camera.x, t.z - camera.z) < 2500;
      m.e.enabled = show;
      if (!show) continue;
      const base = this.groundAt(t.x, t.z);
      const span = Math.max(50, t.top - base);
      m.u = (m.u + (t.lift * dt) / span) % 1;
      const y = base + m.u * span;
      const lean = wind ? (airRules.lean * (y - base)) / t.lift : 0;
      const a = m.a + this.time * 0.35 + y * 0.01;
      const radius = t.radius * m.r;
      m.e.setPosition(t.x + (wind?.x ?? 0) * lean + Math.cos(a) * radius, y, t.z + (wind?.z ?? 0) * lean + Math.sin(a) * radius);
      // Fading in at the bottom and out at the top, and growing with distance so the column
      // stays easy to spot from afar.
      const fade = Math.min(1, m.u * 6, (1 - m.u) * 6);
      const size = fade * Math.max(2.5, Math.hypot(m.e.getPosition().x - camera.x, m.e.getPosition().z - camera.z) / 55);
      m.e.setLocalScale(size, size, size);
    }
  }
}
