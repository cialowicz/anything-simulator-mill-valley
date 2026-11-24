# Low-poly look

**Status** — Approved and implemented

Every model in the game is generated in code in one consistent style: low poly, flat-shaded facets, and no image textures. Each surface is colored with a soft vertical gradient. It is a little darker at its base and a little lighter at its top, as if lit by the afternoon sun. This replaces the textured Sketchfab vehicle models and Poly Haven ground textures from the first builds.

## Rules

- **One builder.** All geometry goes through `MeshData` in `src/world/lowpoly.ts`. Faces are wound counter-clockwise from outside, and each face has its own vertices so lighting stays faceted. A plain color becomes a gradient from 20% darker at the bottom to 8% lighter at the top of the primitive.
- **One material.** A single matte, vertex-colored material from `src/engine/meshes.ts` draws everything except the sky and water.
- **Models fit their physics.** Vehicle models are built from `src/gameplay/vehicles.ts`. Their wheels sit exactly where the physics wheels are, and the driver's or pilot's eye is inside the cabin. Tires have 16 sides, with a corner straight down so each tire touches the ground at exactly its radius.
- **Budgets.** Car bodies stay under 1,800 triangles, aircraft under 3,000, people under 650 (with curly hair, a full beard and glasses), trees under 120 (bushes under 40), props under 600, and the hangar under 1,200.
- **The world.** Terrain uses vertex colors by land cover, slope, and height: golden grass on sunny slopes, deep green in the redwood canyons, sand at the shore, and blue-grey shallows. Roads are flat gradient ribbons, darker asphalt for streets and warm tan for fire roads and trails. Buildings are extruded from their footprints with hip roofs on small houses and flat roofs elsewhere. The sky is a gradient dome that fades into the haze.
- **Gallery.** In development, `/gallery.html` shows every vehicle, person, tree, and prop on a turntable.

## Acceptance checks

| Check | Pass condition |
| --- | --- |
| Builder correctness | `tests/unit/lowpoly.test.ts` shows every primitive faces outward and gradients run from bottom to top. |
| Models match specs | `tests/unit/models.test.ts` shows each vehicle's bounds, wheel positions, and eye point match its spec, and every model is within budget and deterministic. Each tire has at least 16 sides and its lowest point is one wheel radius below its center. |
| No textures | The production build contains no image textures or GLB models. |
| Credits | The vehicle model credits are removed. The map and elevation credits are added. |
