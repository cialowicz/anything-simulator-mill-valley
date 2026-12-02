// Hal's snowplow routes on the road (specs/48-seasons.md#the-snowplow): orange arrows down the
// route's streets while a route is on, each gone once the road under it is plowed.
import { Entity, type AppBase, type Mesh, MeshInstance } from 'playcanvas';
import type { PlowArrow, PlowRoute } from '../gameplay/plow-runs';
import type { MillValley } from '../world/map';
import { MeshData, type Vec3 } from '../world/lowpoly';
import { paintMaterial, toMesh } from './meshes';

const arrowColor = 0xf07a18;
/** The arrow's outline (m): along the street (`f`) and across it (`r`), a shaft and a head. */
const shaft = [
  [-1.6, -0.22],
  [0.2, -0.22],
  [0.2, 0.22],
  [-1.6, 0.22],
];
const head = [
  [0.2, -0.75],
  [1.6, 0],
  [0.2, 0.75],
];
/** How high over the drawn road (m), and its depth layer (as skid marks'). */
const lift = 0.035;
const layer = 6;

/** Lays an arrow's outline flat on the drawn road. */
export function arrowMesh(mesh: MeshData, a: PlowArrow, height: (x: number, z: number) => number) {
  for (const outline of [shaft, head]) {
    const pts: Vec3[] = outline.map(([f, r]) => {
      const x = a.x + a.dx * f - a.dz * r,
        z = a.z + a.dz * f + a.dx * r;
      return [x, height(x, z) + lift, z];
    });
    // Facing up.
    const up = (pts[1][2] - pts[0][2]) * (pts[2][0] - pts[0][0]) - (pts[1][0] - pts[0][0]) * (pts[2][2] - pts[0][2]);
    mesh.polygon(up > 0 ? pts : pts.reverse(), arrowColor, layer);
  }
}

export class PlowArrows {
  private entity: Entity | null = null;
  private mesh: Mesh | null = null;
  /** Which arrows are drawn, as a key, so the mesh is rebuilt only when that changes. */
  private shown = '';
  private wait = 0;

  constructor(
    private readonly app: AppBase,
    private readonly world: MillValley,
  ) {}

  /** Draws `route`'s arrows not yet plowed (`plowed(x, z)`), looked at twice a second; none for no route. */
  update(dt: number, route: PlowRoute | null, plowed: (x: number, z: number) => boolean) {
    if (!route) {
      if (this.shown) this.build([], '');
      return;
    }
    if ((this.wait -= dt) > 0 && this.shown) return;
    this.wait = 0.5;
    const left = route.arrows.filter((a) => !plowed(a.x, a.z));
    const key = `${route.id}:${left.length}:${left.length ? left[0].x : 0}`;
    if (key !== this.shown) this.build(left, key);
  }

  private build(arrows: readonly PlowArrow[], key: string) {
    this.shown = key;
    if (this.entity) {
      this.entity.destroy();
      this.entity = null;
    }
    this.mesh?.destroy();
    this.mesh = null;
    if (!arrows.length) return;
    const data = new MeshData();
    const t = this.world.terrain;
    for (const a of arrows) arrowMesh(data, a, (x, z) => t.heightAt(x, z) + this.world.roadRaise(x, z));
    this.mesh = toMesh(this.app.graphicsDevice, data);
    this.entity = new Entity('Plow route arrows');
    this.entity.addComponent('render', { meshInstances: [new MeshInstance(this.mesh, paintMaterial())], castShadows: false, receiveShadows: false });
    this.app.root.addChild(this.entity);
  }
}
