// The finish on the rendered frame for each graphics level: on High a post-processing pass
// with ambient occlusion, a touch of grading and edges smoothed by SMAA, and on Ultra the same
// with bloom (from dusk to dawn, none by day), smoothed by multisampling instead. Both work surface detail
// (textures made in code) into the still scenery.
// See specs/35-graphics.md.
import { type AppBase, CameraFrame, type Entity, LAYERID_WORLD, type RenderPass, SmaaEffect, SSAOTYPE_COMBINE, SSAOTYPE_NONE, TONEMAP_LINEAR } from 'playcanvas';
import { limitContactDepth } from './contact-depth';
import { postFor, postPass } from '../gameplay/graphics';
import { detailOn } from '../gameplay/surface-detail';
import { useSurfaceDetail } from './meshes';
import { setSoft } from './soft';
import type { QualityLevel } from '../settings';

export class PostEffects {
  private frame: CameraFrame | null = null;
  /** High's edge smoothing, made the first time it's wanted (its lookup textures cost a little). */
  private smaa: SmaaEffect | null = null;
  private level: QualityLevel = 'low';
  private bloom = -1;
  private readonly limited = new WeakSet<RenderPass>();

  constructor(
    private readonly app: AppBase,
    private readonly camera: Entity,
    private readonly sun: Entity,
    /** Surface detail forced on or off by the address, whatever the level (`?detail=`). */
    private readonly detail: boolean | null = null,
  ) {}

  setQuality(level: QualityLevel) {
    this.level = level;
    const detail = detailOn(level, this.detail);
    useSurfaceDetail(this.app.graphicsDevice, detail);
    setSoft(detail, this.app.graphicsDevice);
    const post = postFor(level);
    const light = this.sun.light!;
    light.shadowDistance = post.shadows.distance;
    light.numCascades = post.shadows.cascades;
    const cam = this.camera.camera!;
    // Ultra is High near you: it had none of this, so it looked flatter than High (no ambient
    // occlusion in the corners or under the cars, no grading, no smoothing).
    if (postPass(level)) {
      if (!this.frame) this.frame = new CameraFrame(this.app, cam);
      const f = this.frame;
      f.enabled = true;
      // No film curve: its toe crushes the dark night to black.
      f.rendering.toneMapping = TONEMAP_LINEAR;
      f.rendering.samples = post.samples;
      if (post.smaa && !this.smaa) {
        this.smaa = new SmaaEffect(this.app.graphicsDevice);
        f.addEffect(this.smaa);
      }
      if (this.smaa) this.smaa.enabled = post.smaa;
      f.ssao.type = post.ssao ? SSAOTYPE_COMBINE : SSAOTYPE_NONE;
      // Keep contact shade tight to wheels, feet and door reveals.
      f.ssao.intensity = 0.53;
      f.ssao.radius = 0.65;
      f.ssao.samples = 8;
      f.ssao.blurEnabled = true;
      f.ssao.scale = 0.5;
      f.grading.enabled = !!post.grading;
      if (post.grading) {
        f.grading.contrast = post.grading.contrast;
        f.grading.saturation = post.grading.saturation;
        f.grading.brightness = 1;
      }
      // At 0 (all but Ultra, and Ultra by day) the pass skips its bloom altogether: it costs
      // 2–3 ms of the graphics card's frame (docs/performance-findings-2026-12-04.md).
      f.bloom.blurLevel = 7;
      f.bloom.threshold = 0.85;
      this.bloom = -1;
      cam.toneMapping = TONEMAP_LINEAR;
    } else {
      if (this.frame) this.frame.enabled = false;
      cam.toneMapping = TONEMAP_LINEAR;
    }
    this.update(0);
  }

  /** Brings Ultra's bloom in as night falls (`night` 0–1; none by day); applies the level's settings. */
  update(night: number) {
    const f = this.frame;
    if (!f || !postPass(this.level)) return;
    const bloom = postFor(this.level, night).bloom;
    if (Math.abs(bloom - this.bloom) < 0.0005) return;
    this.bloom = bloom;
    f.bloom.intensity = bloom;
    f.update();
    // CameraFrame can replace the pass on a preset or bloom change.
    // High normally writes depth alongside color in its main pass, the water too; where the
    // device can't, it has a depth pass like Ultra's. Either way the pass draws the water's
    // surface, and on Ultra it skips the solid things too far off to matter.
    const depth: RenderPass | undefined = f.renderPassCamera?.prePass;
    if (depth && !this.limited.has(depth)) {
      const world = this.app.scene.layers.getLayerById(LAYERID_WORLD);
      const cam = this.camera.camera!;
      if (world) {
        limitContactDepth(depth, () => world.getCulledInstances(cam.camera), this.camera, this.level === 'ultra' ? f.ssao.radius : Infinity);
        this.limited.add(depth);
      }
    }
  }

  get active() {
    return postPass(this.level) && !!this.frame?.enabled;
  }
}
