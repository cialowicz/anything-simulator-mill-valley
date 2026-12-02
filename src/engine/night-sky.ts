// Draws the night sky: the stars and the Milky Way, turning with the hour, a ring below the
// horizon in the fog's color that hides whatever has turned below it, and the full moon with
// its glow. See specs/12-day-and-night.md#the-night-sky.
import { type AppBase, BLEND_ADDITIVE, Color, CULLFACE_NONE, Entity, MeshInstance, Quat, StandardMaterial } from 'playcanvas';
import { MeshData, type Vec3 as V } from '../world/lowpoly';
import { milkyRows, milkyWay, moonAt, skyTurn, starField } from '../gameplay/night-sky';
import type { Rgb } from '../gameplay/sky';
import type { DayRules } from '../gameplay/seasons';
import type { V3 } from '../physics/math';
import { toMesh } from './meshes';

const starRadius = 8600,
  moonRadius = 7600,
  ringRadius = 8300;
/**
 * How bright the Milky Way and the moon's glow are drawn. Their vertex colors are kept at full
 * range and dimmed by their materials: dimmed in the 8-bit colors, the Milky Way had about 36
 * levels to fall off in, and was drawn in bands.
 */
const bandBrightness = 0.14,
  glowBrightness = 0.42;

/** A color from 0–1 channels as the 0xRRGGBB the mesh builder takes. */
const hex = ([r, g, b]: Rgb, k = 1) =>
  (Math.round(Math.min(1, r * k) * 255) << 16) | (Math.round(Math.min(1, g * k) * 255) << 8) | Math.round(Math.min(1, b * k) * 255);

/** Two axes across a direction, for building something facing it. */
function across(n: V3): [V, V] {
  const ref = Math.abs(n.y) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const t: V = [n.y * ref[2] - n.z * ref[1], n.z * ref[0] - n.x * ref[2], n.x * ref[1] - n.y * ref[0]];
  const tl = Math.hypot(...t);
  const a: V = [t[0] / tl, t[1] / tl, t[2] / tl];
  const b: V = [n.y * a[2] - n.z * a[1], n.z * a[0] - n.x * a[2], n.x * a[1] - n.y * a[0]];
  return [a, b];
}

function additive(intensity = 1) {
  const m = new StandardMaterial();
  m.diffuse = new Color(0, 0, 0);
  m.emissive = new Color(1, 1, 1);
  m.emissiveVertexColor = true;
  m.emissiveIntensity = intensity;
  m.useLighting = false;
  m.useFog = false;
  m.blendType = BLEND_ADDITIVE;
  m.depthWrite = false;
  m.cull = CULLFACE_NONE;
  m.update();
  return m;
}

export class NightSkyRenderer {
  private readonly root = new Entity('Night sky');
  private readonly turning = new Entity('Turning sky');
  private readonly moon = new Entity('Moon');
  private readonly starMaterial = additive();
  private readonly bandMaterial = additive();
  private readonly moonMaterial = additive();
  private readonly haloMaterial = additive();
  private readonly ringMaterial = new StandardMaterial();
  private readonly stars: Entity;
  private readonly band: Entity;

  constructor(app: AppBase) {
    const device = app.graphicsDevice;
    const entity = (name: string, mesh: MeshData, material: StandardMaterial) => {
      const e = new Entity(name);
      e.addComponent('render', { meshInstances: [new MeshInstance(toMesh(device, mesh), material)], castShadows: false, receiveShadows: false });
      return e;
    };
    // Stars: a small diamond each, bigger the brighter.
    const stars = new MeshData();
    for (const s of starField()) {
      const c: V = [s.direction.x * starRadius, s.direction.y * starRadius, s.direction.z * starRadius];
      const [a, b] = across(s.direction);
      const size = 7 + 22 * s.brightness ** 1.5;
      const p = (u: number, v: number): V => [c[0] + (a[0] * u + b[0] * v) * size, c[1] + (a[1] * u + b[1] * v) * size, c[2] + (a[2] * u + b[2] * v) * size];
      const color = hex(s.color, s.brightness);
      stars.polygon([p(1, 0), p(0, 1), p(-1, 0), p(0, -1)], color);
    }
    this.stars = entity('Stars', stars, this.starMaterial);
    // The Milky Way: quads between neighboring points of its grid.
    const glow = milkyWay();
    const rows = milkyRows;
    const band = new MeshData();
    const at = (li: number, bi: number) => glow[(li % 120) * rows + bi];
    const point = (g: { direction: V3 }): V => [g.direction.x * (starRadius + 50), g.direction.y * (starRadius + 50), g.direction.z * (starRadius + 50)];
    for (let li = 0; li < 120; li++)
      for (let bi = 0; bi < rows - 1; bi++) {
        const q = [at(li, bi), at(li + 1, bi), at(li + 1, bi + 1), at(li, bi + 1)];
        band.polygon(
          q.map(point),
          q.map((g) => hex(g.color, g.brightness)),
        );
      }
    this.band = entity('Milky Way', band, this.bandMaterial);
    this.turning.addChild(this.band);
    this.turning.addChild(this.stars);
    // A ring below the horizon, the color of the fog, in front of anything turned below it.
    const ring = new MeshData();
    const top = -ringRadius * Math.tan((0.5 * Math.PI) / 180);
    for (let k = 0; k < 48; k++) {
      const a0 = (k / 48) * Math.PI * 2,
        a1 = ((k + 1) / 48) * Math.PI * 2;
      const p = (a: number, y: number): V => [Math.cos(a) * ringRadius, y, Math.sin(a) * ringRadius];
      ring.polygon([p(a0, -4000), p(a1, -4000), p(a1, top), p(a0, top)], 0xffffff);
    }
    const rm = this.ringMaterial;
    rm.diffuse = new Color(0, 0, 0);
    rm.useLighting = false;
    rm.useFog = false;
    rm.cull = CULLFACE_NONE;
    rm.update();
    const ringEntity = entity('Below the horizon', ring, rm);
    // The moon: a pale disc and a wide soft glow, built facing -z and turned toward the camera.
    const disc = new MeshData(),
      halo = new MeshData();
    const moonSize = moonRadius * Math.tan((0.95 * Math.PI) / 180);
    for (let k = 0; k < 32; k++) {
      const a0 = (k / 32) * Math.PI * 2,
        a1 = ((k + 1) / 32) * Math.PI * 2;
      const p = (a: number, r: number): V => [Math.cos(a) * r, Math.sin(a) * r, 0];
      disc.polygon([[0, 0, 0], p(a0, moonSize), p(a1, moonSize)], [0xf6f4e8, 0xe4e2d4, 0xe4e2d4]);
      // The glow falls off smoothly out to ten moon radii, over rings closer together near the
      // moon (three rings drew three steps).
      const rings: [number, number][] = [];
      for (let i = 0; i <= 16; i++) {
        const r = 10 * (i / 16) ** 1.6;
        rings.push([r, Math.exp(-r / 2.1) * (1 - (r / 10) ** 2)]);
      }
      for (let i = 0; i < rings.length - 1; i++) {
        const [r0, b0] = rings[i],
          [r1, b1] = rings[i + 1];
        const c0 = hex([0.75, 0.8, 0.95], b0),
          c1 = hex([0.75, 0.8, 0.95], b1);
        halo.polygon([p(a0, moonSize * r0), p(a1, moonSize * r0), p(a1, moonSize * r1), p(a0, moonSize * r1)], [c0, c0, c1, c1]);
      }
    }
    const haloEntity = entity('Moon glow', halo, this.haloMaterial);
    const discEntity = entity('Moon disc', disc, this.moonMaterial);
    discEntity.setLocalPosition(0, 0, -1);
    this.moon.addChild(haloEntity);
    this.moon.addChild(discEntity);
    this.root.addChild(this.turning);
    this.root.addChild(this.moon);
    this.root.addChild(ringEntity);
    app.root.addChild(this.root);
  }

  /** Moves the sky out with how far the camera draws (`view`, meters), so nothing hides behind it. */
  setReach(view: number) {
    const k = view / 9500;
    this.root.setLocalScale(k, k, k);
  }

  /**
   * Follows the camera, turns the sky to the hour and fades it all with `stars` (0–1 night,
   * already dimmed for haze and rain), and colors the ring below the horizon like the fog.
   */
  update(camera: { x: number; y: number; z: number }, hour: number, stars: number, fog: Color, day?: DayRules) {
    this.root.setPosition(camera.x, camera.y, camera.z);
    const visible = stars > 0.01;
    this.turning.enabled = visible;
    const turn = skyTurn(hour);
    this.turning.setRotation(new Quat(turn.x, turn.y, turn.z, turn.w));
    const set = (m: StandardMaterial, v: number) => {
      // In steps of 2% or less, so the dim Milky Way fades in smoothly at dusk.
      if (Math.abs(m.emissiveIntensity - v) > Math.max(0.0005, 0.02 * v)) {
        m.emissiveIntensity = v;
        m.update();
      }
    };
    set(this.starMaterial, stars);
    // The moon washes out the fainter Milky Way.
    set(this.bandMaterial, stars * 0.75 * bandBrightness);
    const m = moonAt(hour, day);
    this.moon.enabled = m.y > -0.08 && stars > 0.01;
    if (this.moon.enabled) {
      this.moon.setLocalPosition(m.x * moonRadius, m.y * moonRadius, m.z * moonRadius);
      // Face the camera: the disc and glow are built facing -z.
      this.moon.lookAt(camera.x, camera.y, camera.z);
      set(this.moonMaterial, 0.35 + 0.65 * stars);
      set(this.haloMaterial, stars * glowBrightness);
    }
    const rm = this.ringMaterial;
    if (!rm.emissive.equals(fog)) {
      rm.emissive = fog.clone();
      rm.update();
    }
  }
}
