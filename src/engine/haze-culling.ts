import { LAYERID_WORLD, type AppBase, type CameraComponent, type Entity, type GraphNode, type Material, type MeshInstance } from 'playcanvas';
import { beyondDepth } from './contact-depth';

// Fully hazed surfaces can still occlude the sky. Opt in only details that
// need no distant silhouette. Lights have their own fog rules.
const details = new WeakSet<Material>();
export function hazeDetail<T extends Material>(material: T): T {
  details.add(material);
  return material;
}

export function omitHazed(draws: MeshInstance[], camera: GraphNode, end: number) {
  const eye = camera.getPosition(), forward = camera.forward;
  let kept = 0;
  for (let i = 0; i < draws.length; i++) {
    const draw = draws[i];
    // Allow for the projection term in gl_FragCoord.z / gl_FragCoord.w.
    if (draw.material && details.has(draw.material) && beyondDepth(draw, eye, forward, end + 20)) continue;
    if (kept !== i) draws[kept] = draw;
    kept++;
  }
  draws.length = kept;
}

/** Filter just the main view before sorting and shader selection. Shadow
 * views still cull from the original layer, as do subsequent frames. */
export function useHazeCulling(app: AppBase, camera: Entity) {
  const world = app.scene.layers.getLayerById(LAYERID_WORLD)!;
  app.scene.on('postcull', (view: CameraComponent | null) => {
    const fog = app.scene.fog;
    if (!view || view !== camera.camera || fog.type !== 'linear') return;
    const { opaque, transparent } = world.getCulledInstances(view.camera);
    omitHazed(opaque, camera, fog.end);
    omitHazed(transparent, camera, fog.end);
  });
}
