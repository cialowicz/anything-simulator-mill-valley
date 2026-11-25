// Draws the officers on duty at the police station: standing, walking back to their posts,
// or flat on their backs for a moment after being knocked over.
import { type AppBase, Entity, Quat, Vec3 } from 'playcanvas';
import type { PoliceForce } from '../gameplay/police';
import type { Cell, Wanted } from '../gameplay/wanted';
import { MeshData, type Color, type Vec3 as V } from '../world/lowpoly';
import { officerLook, personModel } from '../world/models';
import { PersonActor } from './actors';
import { dollPose } from '../gameplay/ragdoll';
import { meshEntity } from './meshes';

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
      if (o.doll) {
        actor.apply(actor.animator.update(dt, { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: this.heights[i], ragdoll: dollPose(o.doll) }));
        actor.doll(o.doll);
        return;
      }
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

/** A box as six faces, each turned to face out from the box's middle. */
function box(m: MeshData, [x0, y0, z0]: V, [x1, y1, z1]: V, color: Color) {
  const mid: V = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
  const faces: V[][] = [
    [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]],
    [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]],
    [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]],
    [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]],
    [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]],
    [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]],
  ];
  for (const f of faces) {
    // Newell's normal against the way out of the box: reverse the winding if it faces in.
    let nx = 0,
      ny = 0,
      nz = 0;
    for (let i = 0; i < 4; i++) {
      const a = f[i],
        b = f[(i + 1) % 4];
      nx += (a[1] - b[1]) * (a[2] + b[2]);
      ny += (a[2] - b[2]) * (a[0] + b[0]);
      nz += (a[0] - b[0]) * (a[1] + b[1]);
    }
    const c = f[0];
    const out = (c[0] - mid[0]) * nx + (c[1] - mid[1]) * ny + (c[2] - mid[2]) * nz;
    m.polygon(out >= 0 ? f : f.slice().reverse(), color);
  }
}

const cellHeight = 2.5;
const doorHalf = 0.55;
const barColor = 0x2b2e33;

/** Vertical bars from (x0, z0) to (x1, z1), about 0.22 m apart, with rails at two heights. */
function bars(m: MeshData, x0: number, z0: number, x1: number, z1: number) {
  const length = Math.hypot(x1 - x0, z1 - z0);
  const n = Math.max(1, Math.round(length / 0.22));
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const x = x0 + (x1 - x0) * t,
      z = z0 + (z1 - z0) * t;
    m.cylinder([x, 0.12, z], [x, cellHeight, z], 0.025, 0.025, 5, barColor);
  }
  for (const y of [1.15, cellHeight - 0.15]) m.cylinder([x0, y, z0], [x1, y, z1], 0.035, 0.035, 4, barColor);
}

/** The cage around the origin, `half` m to each wall, its front (with the doorway) toward -z. */
export function jailModel(half: number) {
  const m = new MeshData();
  const h = half;
  box(m, [-h - 0.1, 0, -h - 0.1], [h + 0.1, 0.12, h + 0.1], 0x9a9a94);
  box(m, [-h - 0.15, cellHeight, -h - 0.15], [h + 0.15, cellHeight + 0.18, h + 0.15], 0x5c6066);
  for (const [x, z] of [
    [-h, -h],
    [h, -h],
    [-h, h],
    [h, h],
    [-doorHalf, -h],
    [doorHalf, -h],
  ])
    m.cylinder([x, 0.12, z], [x, cellHeight, z], 0.09, 0.09, 4, 0x3a3d42);
  bars(m, -h, h, h, h);
  bars(m, -h, -h, -h, h);
  bars(m, h, -h, h, h);
  bars(m, -h, -h, -doorHalf, -h);
  bars(m, doorHalf, -h, h, -h);
  return m;
}

/** The cell door's bars, hinged at the origin and reaching along +x. */
export function jailDoorModel() {
  const m = new MeshData();
  const w = doorHalf * 2;
  bars(m, 0, 0, w, 0);
  m.cylinder([w, 0.12, 0], [w, cellHeight - 0.05, 0], 0.04, 0.04, 4, barColor);
  return m;
}

/** The holding cell beside the station: always there, its door shut while you're inside. */
export class JailRenderer {
  private readonly hinge: Entity;
  private open = 1;

  constructor(
    app: AppBase,
    cell: Cell,
    groundY: number,
    private readonly wanted: Wanted,
  ) {
    const root = new Entity('Jail cell');
    root.setPosition(cell.x, groundY, cell.z);
    root.setEulerAngles(0, (cell.yaw * 180) / Math.PI, 0);
    root.addChild(meshEntity(app.graphicsDevice, 'Cell', jailModel(cell.half)));
    this.hinge = new Entity('Cell door');
    this.hinge.setLocalPosition(-doorHalf, 0, -cell.half);
    this.hinge.addChild(meshEntity(app.graphicsDevice, 'Door', jailDoorModel()));
    root.addChild(this.hinge);
    app.root.addChild(root);
  }

  update(dt: number) {
    // Swung out 100° when nobody's inside, shut in about half a second when you are.
    const target = this.wanted.jailed ? 0 : 1;
    this.open += Math.sign(target - this.open) * Math.min(Math.abs(target - this.open), dt * 2);
    this.hinge.setLocalEulerAngles(0, this.open * 100, 0);
  }
}
