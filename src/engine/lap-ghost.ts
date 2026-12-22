// The see-through vehicle you chase round Lagunitas Ridge (specs/83-ridge-lap-times.md#the-ghost)
// and on time trials (specs/24-activities.md#ghosts): your best, drawn in the Formula practice ghost's blue.
import { type AppBase, BLEND_NORMAL, type RenderComponent, type StandardMaterial } from 'playcanvas';
import type { GhostPose } from '../gameplay/ghost-path';
import { leanAngle, specs, type ModelId } from '../gameplay/vehicles';
import { carModel } from '../world/models';
import { VehicleRig, vehicleModelFor } from './actors';
import { lowPolyMaterial } from './meshes';

const deg = 180 / Math.PI;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class LapGhostActor {
  private rig?: VehicleRig;
  private model?: ModelId;
  private faded?: StandardMaterial;
  private last: GhostPose | null = null;
  private spin = 0;
  private lean = 0;

  constructor(private readonly app: AppBase) {}

  /** Where it's drawn, for checking it in the browser; null while it isn't. */
  get shown() {
    const root = this.rig?.root;
    return root?.enabled ? { model: this.model!, x: root.getPosition().x, z: root.getPosition().z } : null;
  }

  /** `slope`: how steeply the road climbs ahead of it, rise over run. */
  draw(dt: number, model: ModelId, pose: GhostPose | null, eye: { x: number; z: number }, slope: (p: GhostPose) => number) {
    const spec = specs[model];
    const distance = pose ? Math.hypot(pose.x - eye.x, pose.z - eye.z) : Infinity;
    if (!pose || distance > 600 || spec.kind !== 'car') {
      if (this.rig) this.rig.root.enabled = false;
      this.last = null;
      return;
    }
    if (this.model !== model) this.build(model);
    const { root, wheels, trailer } = this.rig!;
    root.enabled = true;
    // Fainter as you close on it, so it never hides the road. A longer one starts sooner.
    const alpha = 0.05 + 0.29 * Math.min(1, Math.max(0, distance - spec.length / 3) / 7);
    if (Math.abs(this.faded!.opacity - alpha) > 0.002) {
      this.faded!.opacity = alpha;
      this.faded!.update();
    }
    const grade = slope(pose);
    const speed = this.last && dt > 0 ? Math.hypot(pose.x - this.last.x, pose.z - this.last.z) / dt : 0;
    if (spec.bike) {
      const turn = this.last && dt > 0 ? wrap(pose.yaw - this.last.yaw) / dt : 0;
      this.lean += (leanAngle(speed, turn) - this.lean) * (1 - Math.exp(-dt * 6));
    }
    root.setPosition(pose.x, pose.y - spec.cgHeight, pose.z);
    root.setEulerAngles(Math.atan(grade) * deg, pose.yaw * deg, 0);
    if (spec.bike) root.rotateLocal(0, 0, this.lean * deg);
    trailer?.root.setLocalEulerAngles(0, pose.trailer * deg, 0);
    this.spin = (this.spin + (speed * dt) / spec.wheelRadius) % (2 * Math.PI);
    for (const w of [...wheels, ...(trailer?.wheels ?? [])]) w.setLocalEulerAngles(-this.spin * deg, 0, 0);
    this.last = { ...pose };
  }

  private build(model: ModelId) {
    this.rig?.root.destroy();
    const spec = specs[model], key = 'lap-ghost:' + model;
    if (spec.kind !== 'car') return;
    this.model = model;
    this.last = null;
    this.lean = 0;
    this.rig = new VehicleRig(this.app, key, vehicleModelFor(key, () => carModel(spec)));
    if (!this.faded) {
      this.faded = lowPolyMaterial().clone() as StandardMaterial;
      this.faded.blendType = BLEND_NORMAL;
      this.faded.depthWrite = false;
      this.faded.diffuse.set(0.3, 0.82, 1);
      this.faded.emissive.set(0.14, 0.67, 1);
    }
    for (const r of this.rig.root.findComponents('render') as RenderComponent[]) {
      r.castShadows = false;
      r.receiveShadows = false;
      for (const mi of r.meshInstances) mi.material = this.faded;
    }
    this.app.root.addChild(this.rig.root);
  }
}
