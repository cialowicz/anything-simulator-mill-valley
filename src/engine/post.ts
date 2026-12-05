// The finish on the rendered frame for each graphics level: on High a post-processing pass
// with ambient occlusion and a touch of grading (no bloom), and on Ultra the same, with surface
// detail worked into the ground, roads and buildings. See specs/35-graphics.md.
import { type AppBase, CameraFrame, type Entity, SSAOTYPE_COMBINE, SSAOTYPE_NONE, TONEMAP_LINEAR } from 'playcanvas';
import { postFor, postPass } from '../gameplay/graphics';
import { detailOn } from '../gameplay/surface-detail';
import { useSurfaceDetail } from './meshes';
import type { QualityLevel } from '../settings';

export class PostEffects {
  private frame: CameraFrame | null = null;
  private level: QualityLevel = 'low';

  constructor(
    private readonly app: AppBase,
    private readonly camera: Entity,
    private readonly sun: Entity,
  ) {}

  setQuality(level: QualityLevel) {
    this.level = level;
    useSurfaceDetail(this.app.graphicsDevice, detailOn(level));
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
      f.ssao.type = post.ssao ? SSAOTYPE_COMBINE : SSAOTYPE_NONE;
      f.ssao.intensity = 0.45;
      f.ssao.radius = 0.9;
      f.ssao.samples = 8;
      f.ssao.blurEnabled = true;
      f.ssao.scale = 0.5;
      f.grading.enabled = !!post.grading;
      if (post.grading) {
        f.grading.contrast = post.grading.contrast;
        f.grading.saturation = post.grading.saturation;
        f.grading.brightness = 1;
      }
      // At 0 the pass skips its bloom altogether: it cost 2–3 ms of the graphics card's frame
      // (docs/performance-findings-2026-12-04.md).
      f.bloom.intensity = post.bloom;
      f.update();
      cam.toneMapping = TONEMAP_LINEAR;
    } else {
      if (this.frame) this.frame.enabled = false;
      cam.toneMapping = TONEMAP_LINEAR;
    }
  }

  get active() {
    return postPass(this.level) && !!this.frame?.enabled;
  }
}
