// Arrows on the road: orange, hovering along the next stretch of a route, all pointing the way
// you'll drive it, see-through and never snowed on. Hal's snowplow routes
// (specs/48-seasons.md#the-snowplow) and the island story's drives
// (specs/45-mesozoic-mountain.md#directions).
import { BLEND_NORMAL, Color, Entity, type AppBase, type Mesh, MeshInstance, StandardMaterial } from 'playcanvas';
import { type PlowArrow, type PlowRoute, plowRunRules } from '../gameplay/plow-runs';
import { arrowsAhead as routeArrowsAhead, type RouteArrow } from '../gameplay/navigation';
import type { MillValley } from '../world/map';
import { MeshData, type Vec3 } from '../world/lowpoly';
import { toMesh } from './meshes';

const arrowColor = 0xf07a18;
/** The arrow's outline (m): along the street (`f`) and across it (`r`), a shaft and a head. */
const shaft = [
  [-1.8, -0.28],
  [0.2, -0.28],
  [0.2, 0.28],
  [-1.8, 0.28],
];
const head = [
  [0.2, -0.95],
  [1.8, 0],
  [0.2, 0.95],
];
let material: StandardMaterial | undefined;
/**
 * The arrows' own material: their orange, unlit, `arrowOpacity` opaque, and without the shared
 * material's snow (which covered them in a plow run's storm). Hovering clear of the road, they
 * need no depth layer, and they don't write depth, so what's behind shows through.
 */
export function arrowMaterial() {
  if (!material) {
    material = new StandardMaterial();
    material.diffuse = new Color(0, 0, 0);
    material.emissiveVertexColor = true;
    material.vertexColorGamma = true;
    material.emissive = new Color(1, 1, 1);
    material.useLighting = false;
    material.blendType = BLEND_NORMAL;
    material.opacity = plowRunRules.arrowOpacity;
    material.depthWrite = false;
    material.update();
  }
  return material;
}

/** Lays an arrow's outline `arrowHover` m over the drawn road, following its slope. */
export function arrowMesh(mesh: MeshData, a: Pick<PlowArrow, 'x' | 'z' | 'dx' | 'dz'>, height: (x: number, z: number) => number) {
  for (const outline of [shaft, head]) {
    const pts: Vec3[] = outline.map(([f, r]) => {
      const x = a.x + a.dx * f - a.dz * r,
        z = a.z + a.dz * f + a.dx * r;
      return [x, height(x, z) + plowRunRules.arrowHover, z];
    });
    // Facing up.
    const up = (pts[1][2] - pts[0][2]) * (pts[2][0] - pts[0][0]) - (pts[1][0] - pts[0][0]) * (pts[2][2] - pts[0][2]);
    mesh.polygon(up > 0 ? pts : pts.reverse(), arrowColor);
  }
}

/** The arrows to show: those from just behind `along` m to `arrowsAhead` m on. */
export function arrowsAhead(route: PlowRoute, along: number) {
  return routeArrowsAhead(route.arrows, along, plowRunRules.arrowEvery, plowRunRules.arrowsAhead);
}

/** Arrows over the road, rebuilt only when which ones are shown changes. */
export class RouteArrows {
  private entity: Entity | null = null;
  private mesh: Mesh | null = null;
  /** Which arrows are drawn, as a key, so the mesh is rebuilt only when that changes. */
  private shown = '';

  constructor(
    private readonly app: AppBase,
    private readonly world: MillValley,
    /** The entity's name, so each set of arrows can be found. */
    private readonly name = 'Plow route arrows',
  ) {}

  /** Draws `arrows`, known by `route` (which route they're on): none for an empty list. */
  show(route: string, arrows: readonly RouteArrow[]) {
    const key = arrows.length ? `${route}:${arrows[0].along}:${arrows.length}` : '';
    if (key !== this.shown) this.build(arrows, key);
  }

  private build(arrows: readonly RouteArrow[], key: string) {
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
    this.entity = new Entity(this.name);
    this.entity.addComponent('render', { meshInstances: [new MeshInstance(this.mesh, arrowMaterial())], castShadows: false, receiveShadows: false });
    this.app.root.addChild(this.entity);
  }
}

/** Hal's plow route's arrows along the drive (specs/48-seasons.md#the-snowplow). */
export class PlowArrows extends RouteArrows {
  /** Draws `route`'s arrows along the drive ahead of `along` m; none for no route. */
  update(route: PlowRoute | null, along: number) {
    this.show(route ? `${route.id}:${route.par}` : '', route ? arrowsAhead(route, along) : []);
  }
}
