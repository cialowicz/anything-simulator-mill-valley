// The raptors' kill by Fort McDowell's generator (specs/45-mesozoic-mountain.md#at-the-generator):
// a doe and a buck on their sides, from the power cut until the story ends; lying in blood, with
// red wounds, only with Settings → Blood and gore on.
import { type AppBase, type Entity, Vec3 } from 'playcanvas';
import { storySpots } from '../world/mesozoic';
import { MeshData } from '../world/lowpoly';
import { AnimalActor } from './animals';
import { meshEntity } from './meshes';

const blood = { bottom: 0x5e0806, top: 0x8e0e0c };

/** A pool of blood: overlapping flat discs, ragged at the edge. */
export function bloodPool(seed: number) {
  const m = new MeshData();
  const discs: [number, number, number][] = [
    [0, 0, 0.55],
    [0.35, 0.2, 0.32],
    [-0.3, 0.28, 0.3],
    [0.15 + seed * 0.1, -0.38, 0.26],
    [-0.45, -0.15, 0.2],
  ];
  discs.forEach(([x, z, r], i) => m.cylinder([x, 0, z], [x, 0.012 + i * 0.002, z], r, r, 9, blood));
  return m;
}

/** Torn red patches on the up-turned flank and the belly, in the body's frame (`w` wide, `d` deep). */
function wounds(w: number, d: number) {
  const m = new MeshData();
  // The body lies rolled onto its side: its local +x faces up.
  m.box(w / 2 + 0.004, -d * 0.1, 0.05, 0.012, d * 0.55, 0.36, blood);
  m.box(w / 2 + 0.006, d * 0.15, -0.22, 0.012, d * 0.25, 0.16, blood);
  m.box(0, -d / 2 - 0.004, 0.1, w * 0.7, 0.012, 0.42, blood);
  return m;
}

export class DeadDeer {
  private readonly deer: { actor: AnimalActor; wounds: Entity; pool: Entity }[] = [];

  constructor(app: AppBase, ground: (x: number, z: number) => number) {
    storySpots.deer.forEach((d, i) => {
      const actor = new AnimalActor(app, d.kind, 'Dead deer', 11 + i);
      // Knocked over for good: one long step settles it on its side.
      actor.update(5, d.x, ground(d.x, d.z), d.z, d.yaw, { speed: 0, down: true });
      const cut = meshEntity(app.graphicsDevice, 'Wounds', wounds(actor.model.width, actor.model.depth));
      actor.attach(cut);
      // The pool spreads from under the belly.
      const belly = actor.bodyPoint(new Vec3(0, -actor.model.depth * 0.6, 0)).point;
      const spill = meshEntity(app.graphicsDevice, 'Blood', bloodPool(i));
      spill.setPosition(belly.x, ground(belly.x, belly.z) + 0.01, belly.z);
      spill.setEulerAngles(0, d.yaw * 57.3, 0);
      app.root.addChild(spill);
      this.deer.push({ actor, wounds: cut, pool: spill });
    });
    this.update(false, false);
  }

  /** Shown or not; with blood only if `gore`. */
  update(show: boolean, gore: boolean) {
    for (const d of this.deer) {
      d.actor.visible = show;
      d.wounds.enabled = gore;
      d.pool.enabled = show && gore;
    }
  }
}
