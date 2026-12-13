// A reindeer drawn to gallop (specs/48-seasons.md#the-sleigh): its body bounding and rocking
// about its middle, and four legs swinging from the hips in `gallopPose`'s order. Santa's team
// out ahead of the sleigh, and the reindeer that follow you home.
import { Entity, Quat, Vec3 as Vec, type AppBase, type GraphNode } from 'playcanvas';
import { TeamBend, gallopPose, gallopPace, strideRate, type GallopPose } from '../gameplay/reindeer-gait';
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

/**
 * A team galloping together, each a little out of step with the rest so they don't move as one,
 * its chain of links bending as the vehicle turns (`TeamBend`).
 */
export class TeamGait {
  private phase = 0;
  private bend?: TeamBend;
  /** The vehicle's rotation last frame, to tell how fast it's turning. */
  private last?: Quat;

  /** Steps the stride for `speed` (m/s), in the air or not, poses each of the rig's team and bends its links. */
  update(dt: number, rig: { readonly team?: readonly ReindeerActor[]; readonly teamLinks: readonly GraphNode[]; readonly root: GraphNode }, speed: number, airborne: boolean) {
    this.phase = (this.phase + dt * strideRate(speed, airborne)) % 1;
    const pace = gallopPace(speed, airborne);
    rig.team?.forEach((d, i) => d.pose(gallopPose(this.phase + Math.floor(i / 2) * 0.09 + (i % 2) * 0.035, pace)));
    if (!rig.teamLinks.length || dt <= 0) return;
    // How fast it's turning, in its own frame: the turn from last frame's rotation to this one's.
    const now = rig.root.getRotation().clone();
    const rates = { x: 0, y: 0, z: 0 };
    if (this.last) {
      const turn = new Quat().copy(this.last).invert().mul(now);
      if (turn.w < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w);
      const axis = new Vec();
      const angle = (turn.getAxisAngle(axis) * Math.PI) / 180;
      // A jump (a teleport, a respawn) isn't a turn.
      if (angle / dt < 6) Object.assign(rates, { x: (axis.x * angle) / dt, y: (axis.y * angle) / dt, z: (axis.z * angle) / dt });
    }
    this.last = now;
    this.bend ??= new TeamBend(rig.teamLinks.length);
    this.bend.update(dt, rates, speed);
    rig.teamLinks.forEach((link, k) => {
      const j = this.bend!.joints[k];
      link.setLocalEulerAngles(j.pitch * degrees, j.yaw * degrees, j.roll * degrees);
    });
  }
}
