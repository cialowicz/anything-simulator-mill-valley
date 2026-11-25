# Low-poly look

**Status** — Approved and implemented

Every model in the game is generated in code in one consistent style: low poly, flat-shaded facets, and no image textures. Each surface is colored with a soft vertical gradient. It is a little darker at its base and a little lighter at its top, as if lit by the afternoon sun. This replaces the textured Sketchfab vehicle models and Poly Haven ground textures from the first builds.

## Rules

- **One builder.** All geometry goes through `MeshData` in `src/world/lowpoly.ts`. Faces are wound counter-clockwise from outside, and each face has its own vertices so lighting stays faceted. A plain color becomes a gradient from 20% darker at the bottom to 8% lighter at the top of the primitive.
- **One material.** A single matte, vertex-colored material from `src/engine/meshes.ts` draws everything except the sky and water.
- **Models fit their physics.** Vehicle models are built from `src/gameplay/vehicles.ts`. Their wheels sit exactly where the physics wheels are, and the driver's or pilot's eye is inside the cabin. Tires have 16 sides, with a corner straight down so each tire touches the ground at exactly its radius.
- **Budgets.** Car bodies stay under 1,800 triangles, aircraft under 3,000, people under 650 (with curly hair, a full beard and glasses), trees under 120 (bushes under 40), props under 600, and the hangar under 1,200.
- **The world.** Terrain uses vertex colors by land cover, slope, and height: golden grass on sunny slopes, deep green in the redwood canyons, sand at the shore, and blue-grey shallows. Roads are flat gradient ribbons, darker asphalt for streets and warm tan for fire roads and trails. Buildings are extruded from their footprints. Close up they get full detail (see **Buildings** below); farther away they stay simple boxes with hip or flat roofs and a band of windows. The sky is a gradient dome that fades into the haze.
- **Buildings.** Within the close-building radius of the [graphics level](09-settings.md), each building is drawn in detail:
  - **Measured roofs.** A roof measured by LiDAR (see the [map](03-mill-valley-map.md)) decides the shape: flat, gable or hip, for any kind of building, with its measured rise. A single-wing roof turns its ridge the way the scan saw it. Flat-roofed houses get a 0.3 m lip; other flat roofs a 0.9 m parapet.
  - **Roofs.** Houses whose footprint is made of right angles (boxes, L, T and U shapes) are split into up to four overlapping rectangles. Each gets its own gable or hip roof with the ridge along its long side, pitched 22–35°, with 0.35 m overhanging eaves, a fascia edge and a soffit underneath. Gable ends are filled with wall. Other house shapes get a pyramid or flat roof as before.
  - **Walls.** A darker foundation band along the bottom and light trim boards at the corners.
  - **Windows.** Each window has a trim frame, glass, a cross of muntins and a sill. Some houses have colored shutters. Windows lit at night still glow.
  - **Front door.** On the wall facing the nearest street: a door in a frame, with a step. Houses also get a small porch roof over it. Garages get a wide garage door instead.
  - **Chimneys** stand on some pitched roofs.
  - **Flat-roofed buildings** (shops, offices, apartments, schools, civic) get a parapet with a cap and, on big roofs, rooftop units. Shops get a storefront of glass, a sign band, and a colored awning on the street side.
  - Each building's choices come from a hash of its index, so they are the same every time.
- **Camera-relative projection.** World positions run to about 11 km from the map's origin. In the GPU's 32-bit floats, multiplying them by the usual view-projection matrix loses millimeters to centimeters of depth. So in the main pass, the shared material, the bay water and the creeks project each vertex from its offset to the camera (`relative-view.ts`, fed every frame by `useCameraRelativeProjection`). Depth then stays equally precise anywhere on the map. Shadow passes keep the engine's usual projection.
- **No flicker (depth layers).** Surfaces that lie on or just proud of another surface must never flicker as the camera moves (z-fighting). The depth buffer can't separate a few centimeters a few hundred meters away, and the GPU's depth interpolation across the thin triangles of draped roads is a little noisy even up close. So each such surface also carries a *depth layer* in its vertex alpha (`255 − layer`), and the shared material pulls it toward the camera by that many layers. One layer is 4×10⁻⁵ in clip space, about 0.007% of the distance in third person, which beats the noise up close. It also adds one step of a 24-bit depth buffer, which keeps the order far away:
  - **Building details.** Anything set on a wall gets a layer of one per 5 mm it stands out (`decalLayer`): the foundation band 4, trim 5–6, shutters and signs 8, glass and doors 9–10, and muntins, door panels and anything farther out 12. Far buildings' window bands get 8.
  - **Roads.** Junction patches stay at layer 0. Road ribbons run from layer 4 at their edges to 12 along their middle, the same way their color runs from darker to lighter. Where two ribbons overlap at a junction or a bend, the one nearer its own middle always wins. When the two are equally near, their colors match, so nothing can show. Painted lines run from 14 to 22 the same way, above every road.
  - **Park ground.** Pitch and playground surfaces get 2, colored patches 4 and painted lines 6.
- **Camera near plane.** The near clip is 0.12 m in first-person views (on foot, in a cockpit, or through a scope), so nothing close clips. In every third-person view it is 0.3 m, which gives the depth buffer 2.5× the precision everywhere.
- **Gallery.** In development, `/gallery.html` shows every vehicle, person, tree, and prop on a turntable.

## Acceptance checks

| Check | Pass condition |
| --- | --- |
| Builder correctness | `tests/unit/lowpoly.test.ts` shows every primitive faces outward and gradients run from bottom to top. |
| Models match specs | `tests/unit/models.test.ts` shows each vehicle's bounds, wheel positions, and eye point match its spec, and every model is within budget and deterministic. Each tire has at least 16 sides and its lowest point is one wheel radius below its center. |
| No textures | The production build contains no image textures or GLB models. |
| Credits | The vehicle model credits are removed. The map and elevation credits are added. |
| Camera-relative projection | `tests/unit/relative-view.test.ts` shows a point projected from its offset to the camera lands exactly where the full matrix puts it, and the relative matrix's entries stay small 11 km from the origin. |
| Depth layers | `tests/unit/lowpoly.test.ts` shows `MeshData` stores a polygon's layer (one value or one per corner) as `255 − layer` in vertex alpha, clamped to 0–255, and that `decalLayer` gives one layer per 5 mm, up to 12. `tests/unit/scenery.test.ts` shows a detailed house's glass sits above its trim, its trim above its walls, and its walls at 0. A road ribbon is layered 4 at its edges and 12 in its middle, its paint above any road surface, and junction patches at 0. In the browser (e2e), with a frozen camera creeping a millimeter at a time toward the junction where the flicker was reported, fewer than 1% of pixels keep changing (only edge shimmer; it was 3–6% before). |
| Near plane | In the browser (e2e), the near clip is 0.3 m while driving in third person, 0.12 m after **V** switches to first person, and 0.3 m again after switching back. |
| Detailed buildings | `tests/unit/scenery.test.ts` (including measured roofs: a flat house stays flat, a measured ridge direction is followed, a hip's ridge stops short of its ends, and a pitched shop has no parapet) and in the browser (e2e), where buildings near the start are detailed and farther ones simple: an L-shaped house gets two overlapping roof rectangles and its roof rises above the eaves; a rectangle gets one. Every detailed face points outward or up as it should. The house has a door on the wall facing the given street. A shop gets an awning and a parapet. Detailed Mill Valley buildings average fewer than 320 triangles and are the same each time. |
