// Draws the officers on duty at the police station: standing, walking back to their posts,
// or flat on their backs for a moment after being knocked over.
import { type AppBase, Quat, Vec3 } from 'playcanvas';
import type { PoliceForce } from '../gameplay/police';
import { officerLook, personModel } from '../world/models';
import { PersonActor } from './actors';

export class OfficerRenderer {
  private actors: PersonActor[];
  private heights: number[];

  constructor(
    app: AppBase,
    private readonly police: PoliceForce,
  ) {
    let seed = 515;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const looks = police.officers.map(() => officerLook(random));
    this.heights = looks.map((l) => l.height);
    this.actors = looks.map((look, i) => new PersonActor(app, 'duty-officer-' + i, personModel(look)));
  }

  update(dt: number, camera: Vec3, range: number) {
    this.police.officers.forEach((o, i) => {
      const actor = this.actors[i];
      const far = Math.hypot(o.x - camera.x, o.z - camera.z) > range;
      actor.visible = !far;
      if (far) return;
      if (o.down > 0) {
        actor.apply(
          actor.animator.update(dt, { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: this.heights[i], tumble: { mode: 'flop', energy: 0, seed: o.id } }),
        );
        const lying = new Quat().setFromEulerAngles(0, (o.yaw * 180) / Math.PI, 0).mul(new Quat().setFromEulerAngles(-90, 0, 0));
        actor.tumble(new Vec3(o.x, o.y + 0.15, o.z), lying);
        return;
      }
      actor.apply(actor.animator.update(dt, { forward: o.speed, side: 0, airborne: false, vy: 0, swimming: false, height: this.heights[i] }));
      actor.stand(o.x, o.y, o.z, o.yaw);
    });
  }
}
