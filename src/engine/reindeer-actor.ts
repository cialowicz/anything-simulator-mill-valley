// A reindeer drawn to gallop (specs/48-seasons.md#the-sleigh): its body bounding and rocking
// about its middle, and four legs swinging from the hips in `gallopPose`'s order. Santa's team
// out ahead of the sleigh, and the reindeer that follow you home.
import { Entity, type AppBase } from 'playcanvas';
import { gallopPose, gallopPace, strideRate, type GallopPose } from '../gameplay/reindeer-gait';
import { reindeerBody, reindeerHips, reindeerLeg } from '../world/models/sleigh';
import type { Vec3 } from '../world/lowpoly';
import { cached } from './actors';
import { meshEntity } from './meshes';

/** The body rocks about this height (m). */
const middle = 0.95;
const degrees = 180 / Math.PI;

export class ReindeerActor {
  /** Placed at the hooves' middle, turned to its heading. */
  readonly root = new Entity('Reindeer');
  private readonly frame = new Entity('Reindeer body');
  private readonly legs: Entity[];

  constructor(app: AppBase, hips: readonly Vec3[] = reindeerHips) {
    const device = app.graphicsDevice;
    this.frame.setLocalPosition(0, middle, 0);
    this.root.addChild(this.frame);
    const body = meshEntity(device, 'Reindeer', cached(app, 'reindeer-body', reindeerBody));
    body.setLocalPosition(0, -middle, 0);
    this.frame.addChild(body);
    const leg = cached(app, 'reindeer-leg', reindeerLeg);
    this.legs = hips.map((h) => {
      const e = meshEntity(device, 'Reindeer leg', leg);
      e.setLocalPosition(h[0], h[1] - middle, h[2]);
      this.frame.addChild(e);
      return e;
    });
  }

  pose(p: GallopPose) {
    this.frame.setLocalPosition(0, middle + p.lift, 0);
    this.frame.setLocalEulerAngles(p.pitch * degrees, 0, 0);
    // Forward is −z: a positive swing about x brings the hoof forward.
    this.legs.forEach((e, i) => e.setLocalEulerAngles(p.legs[i] * degrees, 0, 0));
  }
}

/** A team galloping together, each a little out of step with the rest so they don't move as one. */
export class TeamGait {
  private phase = 0;

  /** Steps the stride for `speed` (m/s), in the air or not, and poses each of `team`. */
  update(dt: number, team: readonly ReindeerActor[], speed: number, airborne: boolean) {
    this.phase = (this.phase + dt * strideRate(speed, airborne)) % 1;
    const pace = gallopPace(speed, airborne);
    team.forEach((d, i) => d.pose(gallopPose(this.phase + Math.floor(i / 2) * 0.09 + (i % 2) * 0.035, pace)));
  }
}
