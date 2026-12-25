import { type AppBase, BLEND_NORMAL, Color, CULLFACE_NONE, Entity, Mesh, PRIMITIVE_TRIANGLES, StandardMaterial } from 'playcanvas';
import { moistureAt, Trail, trailStrength, wingMist } from '../gameplay/flight-effects';
import type { Simulation } from '../gameplay/simulation';
import type { FogLayer } from '../gameplay/fog';
import { approach, V3 } from '../physics/math';
import type { Plane } from '../physics/plane';
import { MeshData, type Vec3 } from '../world/lowpoly';
import { planeModel } from '../world/models/vehicles';
import { glowMaterial, meshEntity } from './meshes';

function translucent() {
  const m = new StandardMaterial();
  m.useLighting = false;
  m.diffuse = new Color(0, 0, 0);
  m.emissive = new Color(1, 1, 1);
  m.emissiveVertexColor = true;
  m.opacityVertexColor = true;
  m.opacityVertexColorChannel = 'a';
  m.blendType = BLEND_NORMAL;
  m.depthWrite = false;
  m.cull = CULLFACE_NONE;
  m.update();
  return m;
}

const unlit = { castShadows: false, receiveShadows: false };

/** A solid luminous core stays visible against the daytime sky through the translucent plume. */
export class Burner {
  private readonly flame: Entity;
  constructor(app: AppBase, root: Entity, nozzle: Vec3) {
    const data = new MeshData();
    const core = new MeshData();
    core.cylinder([0, 0, 0], [0, 0, 0.38], 0.38, 0.31, 16, 0xfff1c8);
    for (let j = 0; j < 3; j++) {
      const z = 0.38 + 0.65 * j;
      const r = 0.31 - 0.065 * j;
      core.cylinder([0, 0, z], [0, 0, z + 0.36], r, 0.09, 12, j === 0 ? 0x649aff : 0xff9037);
      core.cylinder([0, 0, z + 0.36], [0, 0, z + 0.65], 0.09, r - 0.065, 12, 0xffdf90);
    }
    const ring = (a: number, r: number, z: number): Vec3 => [Math.cos(a) * r, Math.sin(a) * r, z];
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8,
        b = a + Math.PI / 8;
      const band = (z: number, end: number, r: number, tip: number, color: number, fade: number, alpha: number, last: number) => {
        data.polygon([ring(a, r, z), ring(b, r, z), ring(b, tip, end), ring(a, tip, end)], [color, color, fade, fade], [alpha, alpha, last, last]);
      };
      band(0, 0.55, 0.38, 0.31, 0xfff3ca, 0x84baff, 0, 110);
      band(0, 1.1, 0.43, 0.5, 0x69abff, 0xff9855, 123, 192);
      band(1.1, 3, 0.5, 0.05, 0xff9855, 0xff6222, 192, 255);
    }
    this.flame = meshEntity(app.graphicsDevice, 'Afterburner', data, { ...unlit, material: translucent() });
    this.flame.addChild(meshEntity(app.graphicsDevice, 'Flame core', core, { ...unlit, material: glowMaterial() }));
    root.addChild(this.flame);
    this.flame.setLocalPosition(...nozzle);
  }

  update(level: number, t: number) {
    this.flame.enabled = level > 0;
    if (!level) return;
    const width = 0.5 + 0.5 * level;
    this.flame.setLocalScale(width, width, level * (1 + 0.04 * Math.sin(57 * t)));
  }
}

// An arched veil above each half-wing and stabilator, fading at every edge.
function vaporSheet() {
  const m = new MeshData();
  for (const side of [-1, 1])
    for (const tail of [false, true]) {
      const point = (i: number, j: number): Vec3 => {
        const u = i / 10,
          v = j / 10;
        const rise = Math.sin(Math.PI * v) * (1 - 0.65 * u);
        return tail
          ? [side * (0.78 + u * 1.88), 2.03 + rise * 0.35, 5.72 + u + v * (2.45 - u)]
          : [side * (0.72 + u * 3.85), 2.1 + rise * 0.94, -2.3 + 3.65 * u + v * (6.5 - 4.45 * u)];
      };
      const fade = (i: number, j: number) => 255 - 188 * Math.sin((i * Math.PI) / 10) * Math.sin((j * Math.PI) / 10);
      for (let i = 0; i < 10; i++)
        for (let j = 0; j < 10; j++) {
          m.polygon([point(i, j), point(i + 1, j), point(i + 1, j + 1), point(i, j + 1)], 0xeaf6ff, [
            fade(i, j),
            fade(i + 1, j),
            fade(i + 1, j + 1),
            fade(i, j + 1),
          ]);
        }
    }
  return m;
}

export class FlightEffects {
  private readonly trails = [new Trail(), new Trail()];
  private readonly mesh: Mesh;
  private readonly ribbons: Entity;
  // Two trails, at most 91 samples each. Feather both sides of each strip.
  private readonly positions = new Float32Array(2 * 96 * 3 * 3);
  private readonly colors = new Uint8Array(2 * 96 * 3 * 4);
  private plane?: Plane;
  private previous?: V3;
  private sheet?: Entity;
  private mist = 0;
  private seat?: Entity;
  private canopy?: Entity;
  private readonly released = new Map<string, Entity>();
  private puff?: Entity;
  private drogue?: Entity;

  constructor(private readonly app: AppBase) {
    const indices = [];
    for (let i = 0; i < 192; i++) {
      const b = i * 3;
      indices.push(b, b + 1, b + 3, b + 1, b + 4, b + 3, b + 1, b + 2, b + 4, b + 2, b + 5, b + 4);
    }
    this.mesh = new Mesh(app.graphicsDevice);
    this.mesh.setPositions(this.positions);
    this.mesh.setColors32(this.colors);
    this.mesh.setIndices(indices.slice(0, -12));
    this.mesh.update();
    this.ribbons = meshEntity(app.graphicsDevice, 'Wingtip vapor', this.mesh, { ...unlit, material: translucent() });
    this.ribbons.render!.meshInstances[0].cull = false;
    // After the water, which would paint over it: vapor leaves no depth for it to stop at.
    this.ribbons.render!.meshInstances[0].drawBucket = 100;
    app.root.addChild(this.ribbons);
  }

  update(game: Simulation, dt: number, rain: number, fog: number, layer: FogLayer, eye: { x: number; y: number; z: number }) {
    this.eject(game);
    const p = game.plane;
    if (this.plane !== p || !p || p.crashed || (this.previous && p.body.position.sub(this.previous).length() > 10 + 600 * dt)) {
      this.plane = p;
      this.mist = 0;
      this.previous = undefined;
      for (const trail of this.trails) trail.points.length = 0;
    }
    this.ribbons.enabled = false;
    if (this.sheet) this.sheet.enabled = false;
    if (!p?.flightEffects || !p.spec.nav || p.crashed) return;
    this.previous = p.body.position;
    const moisture = moistureAt(rain, fog, p.body.position.y, layer.top, layer.soft);
    const emitting = p.airborne && p.forwardFlow;
    const strength = emitting ? trailStrength(moisture, p.indicatedAirspeed / p.flapStallSpeed, p.normalG) : 0;
    const target = emitting && p.spec.style === 'f16' ? wingMist(moisture, p.normalG, p.angleOfAttack / p.criticalAngle) : 0;
    this.mist = approach(this.mist, target, dt * 4);
    if (this.mist > 0) {
      if (!this.sheet) {
        this.sheet = meshEntity(this.app.graphicsDevice, 'Wing condensation', vaporSheet(), { ...unlit, material: translucent() });
        this.app.root.addChild(this.sheet);
      }
      const base = p.toWorld(new V3()),
        q = p.body.orientation;
      this.sheet.enabled = true;
      this.sheet.setPosition(base.x, base.y, base.z);
      this.sheet.setRotation(q.x, q.y, q.z, q.w);
      const material = this.sheet.render!.meshInstances[0].material as StandardMaterial;
      material.opacity = this.mist;
      material.update();
    }
    const [x, y, z] = p.spec.nav.tip;
    const camera = new V3(eye.x, eye.y, eye.z);
    let rows = 0;
    for (const [i, trail] of this.trails.entries()) {
      const tip = p.toWorld(new V3(i ? x : -x, y, z));
      trail.step(dt, tip, strength, game.wind.x, game.wind.z);
      if (trail.points.length < 2) continue;
      let previous = tip;
      // The first and last rows are transparent, including the join between strips.
      for (let j = trail.points.length - 1; j >= 0; j--) {
        const a = trail.points[j],
          b = trail.points[j - 1];
        const at = new V3(a.x, a.y, a.z);
        const dir = b ? new V3(b.x, b.y, b.z).sub(previous) : at.sub(previous);
        const side = dir
          .cross(camera.sub(at))
          .normalize()
          .scale(0.11 + 0.6 * a.age);
        const opacity = j && j < trail.points.length - 1 ? a.strength * (1 - a.age / 1.5) ** 2 : 0;
        for (const offset of [-1, 0, 1]) {
          const v = 3 * rows + offset + 1;
          this.positions[3 * v] = at.x + offset * side.x;
          this.positions[3 * v + 1] = at.y + offset * side.y;
          this.positions[3 * v + 2] = at.z + offset * side.z;
          this.colors[4 * v] = 230;
          this.colors[4 * v + 1] = 246;
          this.colors[4 * v + 2] = 255;
          this.colors[4 * v + 3] = offset ? 0 : Math.round(238 * opacity);
        }
        previous = at;
        rows++;
      }
    }
    if (!rows) return;
    this.mesh.setPositions(this.positions);
    this.mesh.setColors32(this.colors);
    this.mesh.update(PRIMITIVE_TRIANGLES, false);
    this.mesh.primitive[0].count = (rows - 1) * 12;
    this.ribbons.enabled = true;
  }

  private eject(game: Simulation) {
    const e = game.ejection;
    if (!e) {
      if (this.seat) this.seat.enabled = this.canopy!.enabled = this.drogue!.enabled = false;
      return;
    }
    if (!this.seat) {
      const seat = new MeshData();
      seat.box(0, 0.36, 0.23, 0.57, 1.22, 0.15, 0x303438);
      seat.box(0, -0.09, 0, 0.6, 0.18, 0.62, 0x4c5842);
      seat.box(0, 0.88, 0.18, 0.42, 0.33, 0.27, 0x24262a);
      for (const side of [-1, 1]) {
        seat.box(0.28 * side, 0.13, -0.03, 0.075, 0.3, 0.56, 0x333638);
        seat.box(0.28 * side, 0.27, -0.18, 0.08, 0.04, 0.22, 0xffbd2a);
      }
      this.seat = meshEntity(this.app.graphicsDevice, 'Ejection seat', seat);
      this.app.root.addChild(this.seat);
      const puff = new MeshData();
      puff.cylinder([0, -0.15, 0], [0, -1.7, 0], 0.18, 0.02, 9, 0xffb349);
      this.puff = meshEntity(this.app.graphicsDevice, 'Seat rocket', puff, { ...unlit, material: translucent() });
      this.seat.addChild(this.puff);

      const drogue = new MeshData();
      const rim = (i: number, r: number, z: number): Vec3 => [r * Math.cos((i * Math.PI) / 6), r * Math.sin((i * Math.PI) / 6), z];
      for (let i = 0; i < 12; i++) {
        const color = i % 3 === 0 ? 0xf47932 : 0xfaf3dc;
        const edge = rim(i, 0.72, 3.15);
        drogue.cylinder([0, 0, 0], edge, 0.012, 0.012, 3, 0xddd9be);
        drogue.polygon([edge, rim(i + 1, 0.72, 3.15), rim(i + 1, 0.56, 3.55), rim(i, 0.56, 3.55)], color);
        drogue.polygon([rim(i, 0.56, 3.55), rim(i + 1, 0.56, 3.55), rim(i + 1, 0.13, 3.78), rim(i, 0.13, 3.78)], color);
      }
      this.drogue = meshEntity(this.app.graphicsDevice, 'Seat drogue', drogue, unlit);
      this.app.root.addChild(this.drogue);
    }
    if (!this.canopy || this.canopy !== this.released.get(e.jet.style)) {
      if (this.canopy) this.canopy.enabled = false;
      let canopy = this.released.get(e.jet.style);
      if (!canopy) {
        const glass = new MeshData();
        planeModel(e.jet, undefined, false, glass);
        for (let i = 0; i < glass.positions.length; i++) glass.positions[i] -= e.jet.eye[i % 3];
        canopy = meshEntity(this.app.graphicsDevice, 'Released canopy', glass);
        this.app.root.addChild(canopy);
        this.released.set(e.jet.style, canopy);
      }
      this.canopy = canopy;
    }
    const t = e.age,
      q = e.orientation;
    this.seat.enabled = this.canopy.enabled = true;
    this.puff!.enabled = t < 0.38;
    const w = game.walker;
    const free = e.separation ? t - e.separation.at : 0;
    const origin = e.separation?.position ?? new V3(w.x, w.y, w.z);
    const seat = origin
      .add(q.rotate(new V3(0, 0.9, 0)))
      .addScaled(e.separation?.velocity ?? e.velocity, free * 0.85)
      .add(new V3(0, -4.9 * free * free, 0));
    this.drogue!.enabled = e.drogue;
    if (e.drogue) {
      const anchor = seat.add(q.rotate(new V3(0, 0.85, 0.3)));
      this.drogue!.setPosition(anchor.x, anchor.y, anchor.z);
      this.drogue!.lookAt(anchor.x + w.fall!.vx - game.wind.x, anchor.y + w.vy, anchor.z + w.fall!.vz - game.wind.z);
      const spread = Math.min(1, (t - 0.25) / 0.18);
      this.drogue!.setLocalScale(spread, spread, 0.7 * Math.sqrt(spread));
    }
    this.seat.setPosition(seat.x, seat.y, seat.z);
    this.seat.setRotation(q.x, q.y, q.z, q.w);
    this.seat.rotateLocal(240 * free, 0, 130 * free);
    const cap = e.origin
      .addScaled(e.velocity, t * 0.92)
      .add(q.rotate(new V3(5 * t, 1 + 29 * t, 4 * t)))
      .add(new V3(0, -4.9 * t * t, 0));
    this.canopy!.setPosition(cap.x, cap.y, cap.z);
    this.canopy!.setRotation(q.x, q.y, q.z, q.w);
    this.canopy!.rotateLocal(115 * t, 0, 180 * t);
  }
}
