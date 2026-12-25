// The F-16's Sidewinders in flight (specs/39-military-vehicles.md#seeing-the-missiles): the missile
// itself, its motor's glare, and the white smoke it leaves hanging. What's far off is drawn larger
// than life, so a missile can be followed all the way to its target.
import { type AppBase, BLEND_NORMAL, CULLFACE_NONE, type Entity, Mesh, PRIMITIVE_TRIANGLES, type StandardMaterial } from 'playcanvas';
import { type SmokeTrail, smokeRules, SmokeTrails } from '../gameplay/missiles';
import { clamp, V3 } from '../physics/math';
import { MeshData } from '../world/lowpoly';
import { glowMaterial, lowPolyMaterial, meshEntity, toMesh } from './meshes';

/** How much larger than life they're drawn `far` m from the eye. */
export const missileSize = (far: number) => clamp(far / 40, 1, 3);
export const flareSize = (far: number) => clamp(far / 30, 1, 70);
/** Half the smoke's width, m: spreading as it ages, and never too thin to see from far off. */
export const smokeWidth = (age: number, far: number) => Math.max(0.3 + 1.1 * Math.sqrt(age), 0.0009 * far);
/** How thick the smoke is, 0–1: dense, then thinning away. */
export const smokeDensity = (age: number) => 0.9 * (1 - clamp(age / smokeRules.life, 0, 1)) ** 1.3;

/** Points in a trail and one for the nozzle. */
const rows = smokeRules.points + 1;

let smoke: StandardMaterial | undefined;
/** White smoke in the day's light, its thickness in the vertices. */
function smokeMaterial() {
  if (!smoke) {
    smoke = lowPolyMaterial().clone() as StandardMaterial;
    smoke.opacityVertexColor = true;
    smoke.opacityVertexColorChannel = 'a';
    smoke.blendType = BLEND_NORMAL;
    smoke.depthWrite = false;
    smoke.cull = CULLFACE_NONE;
    smoke.update();
  }
  return smoke;
}

/** The missile off the F-16's rail, its nose at the origin and pointing along -z. */
function missileMesh() {
  const m = new MeshData();
  const pale = 0xf1f2ee,
    dark = 0x2a2c2e;
  m.cylinder([0, 0, 0.12], [0, 0, 0], 0.065, 0.02, 8, dark);
  m.cylinder([0, 0, smokeRules.length], [0, 0, 0.12], 0.065, 0.065, 8, pale);
  for (const [x, y] of [
    [1, 0],
    [0, 1],
  ]) {
    m.box(0, 0, 0.55, 0.015 + x * 0.38, 0.015 + y * 0.38, 0.18, 0xcfd2cf);
    m.box(0, 0, 2.7, 0.015 + x * 0.46, 0.015 + y * 0.46, 0.34, 0xcfd2cf);
  }
  return m;
}

/** The motor's glare, from the nozzle back: a white-hot ball in an orange ring, which shows against a pale sky, and a short flame. */
function flareMesh() {
  const m = new MeshData();
  m.blob(0, 0, 0, 0.26, 0.26, 0.18, 0xff8a1f, 8);
  m.blob(0, 0, 0.12, 0.17, 0.17, 0.2, 0xfffbe6, 8);
  m.cylinder([0, 0, 0.2], [0, 0, 1.4], 0.11, 0.01, 8, 0xffb648);
  return m;
}

/** One trail's strip of smoke, turned to face the eye. */
class Ribbon {
  readonly entity: Entity;
  private readonly mesh: Mesh;
  private readonly positions = new Float32Array(rows * 9);
  private readonly colors = new Uint8Array(rows * 12);

  constructor(app: AppBase) {
    const normals = new Float32Array(rows * 9);
    for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
    const indices: number[] = [];
    for (let i = 0; i < rows - 1; i++) {
      const b = i * 3;
      indices.push(b, b + 1, b + 3, b + 1, b + 4, b + 3, b + 1, b + 2, b + 4, b + 2, b + 5, b + 4);
    }
    this.mesh = new Mesh(app.graphicsDevice);
    this.mesh.setPositions(this.positions);
    this.mesh.setNormals(normals);
    this.mesh.setColors32(this.colors);
    this.mesh.setIndices(indices);
    this.mesh.update();
    this.entity = meshEntity(app.graphicsDevice, 'Missile smoke', this.mesh, { castShadows: false, receiveShadows: false, material: smokeMaterial() });
    const instance = this.entity.render!.meshInstances[0];
    instance.cull = false;
    // After the water, which would paint over it: smoke leaves no depth for it to stop at.
    instance.drawBucket = 100;
    app.root.addChild(this.entity);
  }

  draw(t: SmokeTrail, eye: V3) {
    const points: { x: number; y: number; z: number; age: number }[] = [...t.points];
    if (t.flying) points.push({ ...t.position.addScaled(t.velocity.normalize(), -smokeRules.length), age: 0 });
    this.entity.enabled = points.length > 1;
    if (!this.entity.enabled) return;
    let across = new V3();
    points.forEach((p, i) => {
      const at = new V3(p.x, p.y, p.z);
      const a = points[Math.max(0, i - 1)],
        b = points[Math.min(points.length - 1, i + 1)];
      const sight = eye.sub(at);
      let side = new V3(b.x - a.x, b.y - a.y, b.z - a.z).cross(sight).normalize();
      // Seen end-on it could turn over from one row to the next, and pinch.
      if (side.dot(across) < 0) side = side.scale(-1);
      across = side;
      // Billows: each point a little wider or narrower than the next.
      const billow = 1 + 0.22 * Math.sin(p.x * 1.7 + p.y * 2.3 + p.z * 1.1);
      const far = sight.length();
      const half = smokeWidth(p.age, far) * billow;
      // Thin right by the eye, so your own missile's smoke doesn't hide what's ahead.
      const density = i ? smokeDensity(p.age) * clamp(far / 40, 0.15, 1) : 0;
      for (const offset of [-1, 0, 1]) {
        const v = 3 * i + offset + 1;
        this.positions[3 * v] = at.x + offset * side.x * half;
        this.positions[3 * v + 1] = at.y + offset * side.y * half;
        this.positions[3 * v + 2] = at.z + offset * side.z * half;
        this.colors.fill(246, 4 * v, 4 * v + 3);
        this.colors[4 * v + 3] = offset ? 0 : Math.round(255 * density);
      }
    });
    this.mesh.setPositions(this.positions);
    this.mesh.setColors32(this.colors);
    this.mesh.update(PRIMITIVE_TRIANGLES, false);
    this.mesh.primitive[0].count = (points.length - 1) * 12;
  }
}

export class MissileTrails {
  /** The smoke of every missile flying or lately burst (read by the e2e tests). */
  readonly smoke = new SmokeTrails();
  private readonly ribbons: Ribbon[] = [];
  private readonly bodies: { missile: Entity; flare: Entity }[] = [];
  private meshes?: { missile: Mesh; flare: Mesh };

  constructor(private readonly app: AppBase) {}

  update(missiles: Parameters<SmokeTrails['update']>[0], dt: number, wind: { x: number; z: number }, eye: { x: number; y: number; z: number }) {
    this.smoke.update(missiles, dt, wind);
    const from = new V3(eye.x, eye.y, eye.z);
    const trails = this.smoke.list;
    while (this.ribbons.length < trails.length) this.ribbons.push(new Ribbon(this.app));
    this.ribbons.forEach((r, i) => {
      if (i < trails.length) r.draw(trails[i], from);
      else r.entity.enabled = false;
    });
    while (this.bodies.length < missiles.length) this.bodies.push(this.body());
    this.bodies.forEach(({ missile, flare }, i) => {
      const m = missiles[i];
      missile.enabled = flare.enabled = m !== undefined;
      if (!m) return;
      const at = new V3(m.position.x, m.position.y, m.position.z);
      const dir = new V3(m.velocity.x, m.velocity.y, m.velocity.z).normalize();
      const ahead = at.add(dir);
      const far = from.sub(at).length();
      const size = missileSize(far),
        glare = flareSize(far) * (1 + 0.12 * Math.sin((at.x + at.y + at.z) * 0.9));
      missile.setPosition(at.x, at.y, at.z);
      missile.lookAt(ahead.x, ahead.y, ahead.z);
      missile.setLocalScale(size, size, size);
      const nozzle = at.addScaled(dir, -smokeRules.length * size);
      flare.setPosition(nozzle.x, nozzle.y, nozzle.z);
      flare.lookAt(nozzle.x + dir.x, nozzle.y + dir.y, nozzle.z + dir.z);
      flare.setLocalScale(glare, glare, glare);
    });
  }

  private body() {
    const { app } = this;
    if (!this.meshes) {
      const shared = (data: MeshData) => {
        const mesh = toMesh(app.graphicsDevice, data);
        mesh.incRefCount();
        return mesh;
      };
      this.meshes = { missile: shared(missileMesh()), flare: shared(flareMesh()) };
    }
    const missile = meshEntity(app.graphicsDevice, 'Sidewinder', this.meshes.missile, { castShadows: false });
    const flare = meshEntity(app.graphicsDevice, 'Sidewinder motor', this.meshes.flare, { castShadows: false, receiveShadows: false, material: glowMaterial() });
    app.root.addChild(missile);
    app.root.addChild(flare);
    return { missile, flare };
  }
}
