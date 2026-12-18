// Spec 74. Copy the hot part of the opaque view once. One depth-tested batch samples
// it through soft, moving patches, without redrawing the scene or the HUD.
import {
  ADDRESS_CLAMP_TO_EDGE,
  type AppBase,
  BLEND_NORMAL,
  type CameraComponent,
  Entity,
  type Layer,
  LAYERID_WORLD,
  Mat4,
  Mesh,
  MeshInstance,
  PRIMITIVE_TRIANGLES,
  RenderTarget,
  SEMANTIC_ATTR8,
  SEMANTIC_ATTR9,
  SEMANTIC_POSITION,
  ShaderMaterial,
  Texture,
  Vec3,
  Vec4,
  type WebglGraphicsDevice,
} from 'playcanvas';
import { chooseHeat, exhausts, heat, outletLimit, visibleHeat } from '../gameplay/exhaust-heat';
import type { PlaneSpec } from '../gameplay/vehicles';
import type { QualityLevel } from '../settings';
import { Plane } from '../physics/plane';
import type { PlayerVehicleActor } from './actors';
import type { RemotePlayers } from './remote-players';

const vertex = `
attribute vec3 aPosition;
attribute vec4 aAxis;
attribute vec4 aShape;
varying vec4 axis;
varying vec4 shape;
void main() {
  gl_Position = vec4(aPosition.xy, 0., 1.);
  axis = aAxis;
  shape = aShape;
}`;
const fragment = `
uniform sampler2D uBackground;
uniform float uSeconds;
varying vec4 axis;
varying vec4 shape;
void main() {
  vec2 p = gl_FragCoord.xy - axis.xy;
  vec2 line = axis.zw;
  float t = clamp(dot(p, line) / max(1., dot(line, line)), 0., 1.);
  vec2 local = p - t * line;
  float r = length(local) / (shape.x * (0.55 + 0.45*t));
  if (r >= 1.) discard;
  // Clip foreground geometry at the interpolated depth of the exhaust stream.
  gl_FragDepth = mix(shape.z, shape.w, t);
  float fade = (1. - smoothstep(0.12, 1., r)) * (1. - smoothstep(0.35, 1., t));
  vec2 q = p / max(4., shape.x * 0.4);
  float phase = uSeconds * 8. - t * 13.;
  vec2 wave = sin(q.yx * 2.6 + phase + sin(q * 1.7 - uSeconds * 3.));
  vec2 offset = wave * (0.707 * shape.y * fade);
  vec2 uv = (gl_FragCoord.xy + offset) / vec2(textureSize(uBackground, 0));
  gl_FragColor = vec4(texture2D(uBackground, uv).rgb, fade);
}`;

type Plume = { start: Vec4; end: Vec4; r: number; strength: number; distance: number };
// The 1080p measurements for these defaults are in specs/74-exhaust-heat-shimmer.md.
const qualified = new Set<QualityLevel>(['medium', 'high', 'ultra']);

export class ExhaustHeat {
  /** For the paired performance runs, independent of the shipped preset choices. */
  override?: boolean;
  count = 0;
  copies = 0;
  private level: QualityLevel = 'low';
  private readonly projection = new Mat4();
  private readonly plumes: Plume[] = [];
  private readonly positions = new Float32Array(12 * outletLimit);
  private readonly axes = new Float32Array(16 * outletLimit);
  private readonly shapes = new Float32Array(16 * outletLimit);
  private lastVisible = 0;
  private readonly point = new Vec3();
  private pixels = 0;
  private draw?: { entity: Entity; mesh: Mesh; material: ShaderMaterial };
  private target?: RenderTarget;
  private left = 0;
  private bottom = 0;
  private width = 0;
  private height = 0;

  constructor(
    private readonly app: AppBase,
    private readonly camera: Entity,
  ) {
    app.on('destroy', () => this.release());
  }

  private release() {
    this.app.scene.off('prerender:layer', this.capture);
    this.draw?.entity.destroy();
    this.draw?.material.destroy();
    this.draw = undefined;
    this.target?.colorBuffer.destroy();
    this.target?.destroy();
    this.target = undefined;
  }

  private create() {
    const mesh = new Mesh(this.app.graphicsDevice);
    const indices: number[] = [];
    for (let i = 0; i < outletLimit * 4; i += 4) indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
    mesh.setIndices(indices);
    const material = new ShaderMaterial({
      uniqueName: 'ExhaustHeat',
      vertexGLSL: vertex,
      fragmentGLSL: fragment,
      attributes: { aPosition: SEMANTIC_POSITION, aAxis: SEMANTIC_ATTR8, aShape: SEMANTIC_ATTR9 },
    });
    material.blendType = BLEND_NORMAL;
    material.depthWrite = false;
    material.update();
    const entity = new Entity('Exhaust heat');
    const instance = new MeshInstance(mesh, material);
    instance.cull = false;
    entity.addComponent('render', { meshInstances: [instance], castShadows: false, receiveShadows: false });
    this.app.root.addChild(entity);
    this.app.scene.on('prerender:layer', this.capture);
    return { entity, mesh, material };
  }

  // WebGL2 can resolve a subrectangle directly from a multisampled buffer, including
  // Ultra. Keep the read framebuffer bound and restore PlayCanvas's binding after the blit.
  private capture = (camera: CameraComponent, layer: Layer, transparent: boolean) => {
    if (!this.count || !transparent || layer.id !== LAYERID_WORLD || camera !== this.camera.camera) return;
    const device = this.app.graphicsDevice as WebglGraphicsDevice;
    const gl = device.gl;
    const source = device.activeFramebuffer;
    const format = device.renderTarget?.colorBuffer?.format ?? device.backBufferFormat;
    const { width, height, left, bottom } = this;
    if (!this.target || this.target.width !== device.width || this.target.height !== device.height || this.target.colorBuffer.format !== format) {
      // WebGL requires identical source and destination coordinates for a multisample resolve.
      const colorBuffer = new Texture(device, {
        name: 'Exhaust backdrop',
        width: device.width,
        height: device.height,
        format,
        mipmaps: false,
        addressU: ADDRESS_CLAMP_TO_EDGE,
        addressV: ADDRESS_CLAMP_TO_EDGE,
      });
      this.target?.colorBuffer.destroy();
      this.target?.destroy();
      this.target = new RenderTarget({ colorBuffer, depth: false });
    }
    device.initRenderTarget(this.target);
    device.setFramebuffer(source);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.target.impl._glFrameBuffer);
    gl.blitFramebuffer(left, bottom, left + width, bottom + height, left, bottom, left + width, bottom + height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, source);
    this.draw!.material.setParameter('uBackground', this.target.colorBuffer);
    this.copies++;
  };

  private project(world: Mat4, x: number, y: number, z: number) {
    const p = world.transformPoint(this.point.set(x, y, z), this.point);
    const clip = new Vec4(p.x, p.y, p.z, 1);
    this.projection.transformVec4(clip, clip);
    const device = this.app.graphicsDevice;
    clip.x = ((clip.x / clip.w + 1) * device.width) / 2;
    clip.y = ((clip.y / clip.w + 1) * device.height) / 2;
    clip.z = (clip.z / clip.w + 1) / 2;
    return clip;
  }

  add(root: Entity, spec: PlaneSpec, power: number, burner: number) {
    if (!root.enabled || power <= 0) return;
    const distance = this.camera.getPosition().distance(root.getPosition());
    const strength = heat(this.level, power, burner, distance);
    if (!strength) return;
    const device = this.app.graphicsDevice;
    const jet = !!spec.exhausts;
    const reach = (jet ? 5 + 2 * burner : spec.style === 'cargo' ? 4 : 2.4) * (0.6 + 0.4 * power);
    const world = root.getWorldTransform();
    for (const [x, y, z] of exhausts(spec)) {
      const start = this.project(world, x, y, z);
      const end = this.project(world, x, y + (spec.style === 'md500' ? 0.3 : 0), z + reach);
      if (Math.min(start.w, end.w) < 0.5) continue;
      const r = ((jet ? 0.94 : spec.style === 'md500' ? 0.38 : 0.62) * this.pixels) / start.w;
      if (visibleHeat(start.x, start.y, end.x, end.y, r, device.width, device.height))
        this.plumes.push({ start, end, r, strength: (strength * device.height) / 1080, distance });
    }
  }

  update(level: QualityLevel, time: number, actors: Iterable<PlayerVehicleActor>, remotes: RemotePlayers) {
    const device = this.app.graphicsDevice;
    this.count = 0;
    if (this.level !== level) {
      this.release();
      this.level = level;
    }
    if (level === 'low' || !device.isWebGL2 || !(this.override ?? qualified.has(level))) {
      if (this.draw) this.draw.entity.enabled = false;
      return;
    }
    const cam = this.camera.camera!;
    this.projection.mul2(cam.projectionMatrix, cam.viewMatrix);
    const { width, height } = device;
    // Focal length stays positive through a roll, even inverted.
    this.pixels = (height * cam.projectionMatrix.data[5]) / 2;
    this.plumes.length = 0;
    for (const actor of actors) {
      const p = actor.entry.physics;
      if (p instanceof Plane && !p.crashed && p.engine > 0) this.add(actor.root, p.spec, p.engine, p.burner);
    }
    remotes.addHeat(this);
    this.count = chooseHeat(this.plumes).length;
    if (!this.count) {
      if (this.draw) {
        this.draw.entity.enabled = false;
        // A brief glance away should not rebuild the framebuffer.
        if (time - this.lastVisible > 2 || time < this.lastVisible) this.release();
      }
      return;
    }
    this.lastVisible = time;
    const { entity, mesh, material } = (this.draw ??= this.create());
    let minX = width,
      minY = height,
      maxX = 0,
      maxY = 0;
    let i = 0;
    for (const { start: a, end: b, r, strength } of this.plumes) {
      const x = Math.min(a.x, b.x) - r,
        y = Math.min(a.y, b.y) - r,
        right = Math.max(a.x, b.x) + r,
        top = Math.max(a.y, b.y) + r;
      const pad = 1 + strength;
      minX = Math.min(minX, x - pad);
      minY = Math.min(minY, y - pad);
      maxX = Math.max(maxX, right + pad);
      maxY = Math.max(maxY, top + pad);
      for (let j = 0; j < 4; j++, i++) {
        this.positions.set([(2 * (j === 0 || j === 3 ? x : right)) / width - 1, (2 * (j < 2 ? y : top)) / height - 1, 0], i * 3);
        this.axes.set([a.x, a.y, b.x - a.x, b.y - a.y], i * 4);
        this.shapes.set([r, strength, a.z, b.z], i * 4);
      }
    }
    this.left = Math.max(0, Math.floor(minX));
    this.bottom = Math.max(0, Math.floor(minY));
    this.width = Math.min(width, Math.ceil(maxX)) - this.left;
    this.height = Math.min(height, Math.ceil(maxY)) - this.bottom;
    mesh.setPositions(this.positions);
    mesh.setVertexStream(SEMANTIC_ATTR8, this.axes, 4);
    mesh.setVertexStream(SEMANTIC_ATTR9, this.shapes, 4);
    mesh.update(PRIMITIVE_TRIANGLES, false);
    mesh.primitive[0].count = this.count * 6;
    material.setParameter('uSeconds', time);
    entity.enabled = true;
  }
}
