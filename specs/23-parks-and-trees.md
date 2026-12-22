# Parks and trees

**Status** — Approved and implemented

Mill Valley's trees stand where the real ones stand, at their real height and spread, measured from the USGS LiDAR scan. Its parks have real sports courts and fields where OpenStreetMap maps them, playgrounds full of equipment, benches and picnic tables.

## Sources

| Data | Source | License |
| --- | --- | --- |
| Tree positions, heights and crowns; bushes | [USGS 3DEP LiDAR on AWS](https://github.com/hobuinc/usgs-lidar), the ARRA Golden Gate survey (2010), now fetched over the whole map to octree depth 8 (about 1 point per m²) | Public domain |
| Sports pitches, playgrounds, parks, gardens | OpenStreetMap ways already in the map extract (`leisure=pitch` with its `sport`, `leisure=playground`, `leisure=park`, `leisure=garden`) | ODbL 1.0 |
| Street trees, benches, picnic tables, drinking fountains, playground equipment, peaks | OpenStreetMap nodes and ways from a separate Overpass query, cached as `.cache/map/parks.json` | ODbL 1.0 |

## Trees from the scan

The map build reads every LiDAR point once. Roofs come from the points inside buildings, as before. All the other points build a 2 m canopy grid:

- **Ground.** The lowest ground-class point in each cell. Cells without one use the elevation grid.
- **Canopy.** The highest point that isn't ground or noise, minus the ground. Cells inside a building footprint (plus 1 m) and over water are zero. Lone empty cells take the median of their neighbors.
- **Tree tops.** The canopy is lightly smoothed (3 × 3). A cell 3 m or more above the ground is a tree top if nothing within its window is taller. The window radius grows with height: 1.5 m + 8% of the height, at most 5 m. A top only counts if at least half the cells within 3 m (or the window, if wider) are above half its height. Wires, poles and single noisy points fail that test. Each tree's crown radius is the average distance, over 8 directions, to where the canopy drops below half its height or starts rising toward a neighbor. It is limited to 1–10 m.
- **Thinning.** Of two tops closer than 3.5 m, or a quarter of the taller one's height, only the taller is kept. Each crown is capped at 55% of the distance to its nearest neighbor, since a continuous canopy never drops below half height between trees.
- **Bushes.** Tops 0.8–3 m high, at least 3 m apart, with 40% filled around them, are bushes.
- **Kinds.** Trees under 4.5 m are drawn as big shrubs. Each taller tree's kind comes from its shape and setting:
  - Tall trees, 22 m or more, in shady north-facing canyons or with narrow crowns, are redwoods. Otherwise they are eucalyptus.
  - Trees 12–22 m tall are redwoods if they are narrow and on north-facing ground. They are bay laurels if shady. Broad sunny ones are oaks.
  - Shorter trees are oaks when broad and sunny, and bay laurels otherwise.
  - On the low flats by the bay, below 25 m elevation, tall narrow-crowned trees are eucalyptus.
- **Clearances.** A trunk that lands on a road (within 2.5 m) or within 2 m of a building moves to the nearest clear spot within 4 m, else it is dropped. Its crown can still hang over the street. Nothing grows within 220 m of the runway.
- **Street trees.** OpenStreetMap `natural=tree` nodes with no scanned tree within 3 m are added as 8 m trees, since the scan is from 2010.
- **Storage.** Trees are packed into [the terrain file](03-mill-valley-map.md#the-terrain-file), `mill-valley.pack.bin`, after the terrain: x and z in 1/8 m steps, height in 1/3 m steps (up to 85 m), crown radius in decimeters, and kind (8 bytes per tree). `mill-valley.json` records the offset and count. Grid points the scan covered carry a `LIDAR_BIT` (64) in the land-cover byte.
- **Fallback.** Outside the scan's coverage the old land-cover forest still grows: redwoods in shady canyons, oaks on sunny slopes, and so on.

In the game each tree model is scaled so its top is the measured height and its crown the measured spread. The crown's scale stays within 0.6–1.6 times the height's scale, so shapes stay natural.

Trunks are solid exactly where they're drawn. Each model's trunk is measured from its own mesh in two height bands, 0–1.1 m and 1.1–2.2 m. In each band, the trunk gets a circle just inside the corners of its faceted outline. The upper circle reaches up the whole tree. A bay laurel gets a circle for each of its three stems. In the world, a trunk's circles are scaled, turned and sunk just as its model is drawn: as wide as the crown's scale, as tall as the height's. Because the whole model is drawn as wide as the crown, a broad old redwood stands on a fat trunk. Wherever a drawn trunk would come within 0.3 m of a road or path, that tree is drawn narrower, down to 0.4 times its height's scale, until its trunk is clear. Bushes are never solid. The renderer draws two variants of each tree kind, and the trees carry the variant that's drawn.

### Close trees

On Medium, High and Ultra the close tree vertex shader bends the upper trunk and crown with the weather. The lowest 1.7 m stay fixed. Two waves in simulation time give nearby trees related motion. At 16 m/s the maximum movement is 42 cm. The close draw bounds include this much horizontal slack. Motion fades out between 55% and 95% of the close radius. The depth pass uses the same displacement and the usual-mesh shadow proxy stays still. Low keeps the static shader.

On Medium, High and Ultra, trees and bushes within 150 m of the camera are drawn with fuller crowns. From 150 m to about 420 m they keep the usual crowns. Farther out, redwoods have three overlapping, staggered whorls and a tapered trunk in 18 triangles. Their crown bounds match the usual tree. Low uses the same distant stand-ins and omits the close trees.

Use the chunk's nearest estimated distance for the switch to distant trees. A loaded chunk switches to stand-ins past 420 m and back to usual crowns at 360 m, even in the 600 m margin where it stays loaded after leaving the build radius. On Low this means trees load inside 350 m, simplify as you drive away and unload past 950 m. Swap the shared meshes in place. Keep the same instance buffers for positions and autumn colors, with bounds covering both crowns.

- **Fuller crowns.** An oak's, a bay's or a eucalyptus's crown is the same mass in 320 faces (a bush's in 80), with the same lobes and gaps, stretched to exactly the usual crown's bounds. A redwood tier keeps its six bough tips, with a notch drawn in between each pair and a ring halfway out where the boughs arch up. A crown keeps its height and its spread within 3%.
- **Eucalyptus.** The two main limbs set the axis of a dip across the crown and a higher opening underneath. Both levels fit the same bounds so the split follows the fork as the viewer approaches. [Compare the four shapes](../docs/model-review-2026-12-13/index.html#detail-land-gum).
- **Same trunks.** Trunks and limbs are exactly those of the trees farther out, so they stay as solid as drawn.
- **Where each tree is drawn.** A tree within 150 m of the camera (by where it stands) is drawn only in its fuller form and one farther away only in its usual form, decided per tree on the graphics chip, so none is ever drawn twice or missing as you move. The close set is gathered for 190 m around a spot and gathered again once the camera is 20 m from that spot (or a tree falls or stands again), so it always holds every tree within 150 m.
- **Budget.** A close tree is under 380 triangles and a close bush under 140. Close trees cast no shadows of their own: the usual crowns, hidden in the main view, cast them, which saves drawing every close tree again for each shadow cascade. Only about a tenth of the trees in reach are within 150 m, so this costs far less than fuller crowns everywhere would (2–3 million more triangles a frame over the town and the hills).

### Leafy edges

On Medium, High and Ultra a close tree's outline is ragged with leaves instead of cut along its facets (`src/world/models/leaf-edges.ts`). The shader takes bites the size of leaves out of an oak's, bay's, eucalyptus's or bush's crown where it turns away from the eye, and out of the rim of a redwood's boughs. They're deepest near you and ease away from 50 to 90 m off. The bites ride along as the wind moves the crown, and the pass that darkens corners cuts the same ones. No triangles or draw calls are added, and the shadow stays the usual crown's.

## Parks

- **Off the roads.** `npm run map:build` keeps no pitch or playground that touches a driveable road (motorway to fire road, and slip roads) or comes within 2 m of its edge: its fences would stand across the road, as the Kentfield tennis and pickleball courts did across Shore Drive ([made-up roads](03-mill-valley-map.md#made-up-roads)). Mapped benches, tables and fountains are kept, and stand beside any road they're mapped in (below).
- **Pitches.** Each `leisure=pitch` gets a minimum-area rectangle, which sets the direction of its lines and equipment. It is drawn on the ground in its sport's colors:
  - Tennis and pickleball: a green court with a red-clay border, white lines and a net.
  - Basketball: an asphalt court with lines, a center circle, keys and two hoops.
  - Baseball and softball: a grass outfield, a dirt infield diamond with white bases, a pitcher's mound and a backstop behind home plate.
  - Soccer and American football: grass with white lines and two goals.
  - Four square: painted squares.
  - Skateboard: concrete.
  - Anything else: plain green.
- **Playgrounds.** Each playground is covered in wood chips. Old Mill Park's is only a named point on the map, so it has an outline of ours, in the clearing beside the path the [Dipsea](60-dipsea.md#the-start) takes. Mapped equipment (`playground=swing`, `slide`, `structure`, `springy`, `seesaw`, `sandpit`, `climbingframe`, `roundabout`) stands where it is mapped, and the rest of a standard set is fitted around it: a play structure in the middle if there is room, then swings, a slide, spring riders, a seesaw, a sandbox, a climbing dome and a merry-go-round. Each piece keeps 1 m from the edge and from the other pieces.
- **Benches and tables.** Mapped benches, picnic tables and drinking fountains are placed where mapped. Parks with fewer than one bench per 1500 m² also get benches beside their paths, every 40 m, facing the path. They get picnic tables in open grass too.
- **Solid.** Play structures, swing frames and seats, slides, seesaws, spring riders, climbing domes, merry-go-rounds, hoops, goals and their nets, tennis nets, backstops, bleachers, fitness bars, benches, tables and drinking fountains are solid to people and vehicles. Sandboxes and court surfaces are not. Each piece's solid parts are upright circles and turned boxes fitted to its model: an A-frame narrows toward its top bar, a slide's chute steps down with it, a seesaw's beam leaves room under its raised end, a goal's net slopes back from the crossbar. Parts under 0.3 m (curbs, feet, ground bars) are stepped and driven over.
- Everything is built with its terrain chunk, inside the detail radius.

### Crowns

[Model comparisons](../docs/model-review-2026-12-12/comparison/index.html) show the four variants. The eucalyptus crown begins above the fork at both detail levels. Each redwood has one wider gap below a closer pair of tiers. Its close and usual crowns share the same tips.

Every crown is shaped as one form (see [the house style](07-low-poly-look.md#form)), not a pile of balls or a stack of cones:

- **Oaks, bays, eucalyptus and bushes** each have one irregular leafy mass: a sphere of 80 faces (a bush's 20) pushed out into a few lobes and pulled in at a few gaps, leaning a little to a side of its own, and flatter underneath. An oak's is broad and low and flat beneath, as wide as 0.55–0.65 of its height on each side; a bay's an upright dome; a eucalyptus's high, open and lopsided over its forked limbs; a bush's sits on the ground. Each crown keeps its old reach from the trunk as a share of its height (the world draws a tree, trunk and all, as wide as its measured crown over the model's, so this keeps every trunk as thick as it was) and stays above its trunk's solid bands: an oak's starts no lower than 38% of its height, a bay's 32%, a eucalyptus's 50%.
- **Redwoods** have seven ragged tiers of drooping boughs, a column (as the scan shows them) that narrows only near the top, to a spire. Each tier has six bough tips at uneven reach and droop under a point on the trunk; its underside rises from the tips to the trunk, so it's hollow from below. The tiers are unevenly spaced and sized, and some sit a little off the trunk.
- **Shading.** Each corner's normal points mostly out of the ellipsoid the crown fills, with a third of its own face's kept, so the whole crown lights as one form while its clusters still show, and no normal turns away from its own face. The colors darken toward the inside and underneath: in the dents, under the boughs and at the trunk, lighter on the lobes facing up and out at a redwood's bough tips. Far crowns get the same normals, so only the outline changes when they swap.

### Redwood stands

[Redwood groves](../src/world/redwood-groves.ts) give the measured trees overlapping crowns and irregular openings. An 82 m pattern follows groups of trees. A second pattern at 31 m and variation by individual tree break up the edges. The woodland floor picks up the broader pattern in its vertex colors. No tree moves or changes height. The scan still determines the trunk, collision and base spread.

Width, hanging depth, sideways reach and color vary only on foliage. Spread can reach 1.95 times the base. The adjustment fades in between 14 and 26 m of height, with no adjustment on fallen trees or within 90 m of the Canopy Line station bounds. The same values apply to close, usual and distant meshes. Ultra's outer pyramids inherit the width alone.

## Acceptance checks

| Check | Pass condition |
| --- | --- |
| Redwood stands | Nearby widths are more alike than widths 120 m apart. Short trees, the Canopy Line, trunk vertices and treetop heights are unchanged. The High watershed flyover draws both usual and distant redwoods without shader errors. |
| Tree finding | `tests/unit/vegetation.test.ts`: two synthetic crowns 10 m apart become two trees with heights within 10% and crowns within 30%. A 1-cell-wide "wire" 8 m up finds nothing. A flat field finds nothing. A shrub field finds bushes at least 3 m apart. A tall narrow crown in a north-facing canyon is a redwood. A broad 8 m crown on a sunny slope is an oak. |
| Real trees | On the real map, over 50,000 trees (not counting shrubs) come from the scan. Over 10% are redwoods and over 15% are oaks. Every tree is off the roads and out of buildings, and the tallest is between 40 and 80 m. Old Mill Park's redwoods are tall: the median tree within 80 m of its center is over 25 m. |
| Pitches | Every mapped tennis court becomes a rectangle 12–45 m long (mini courts included), aligned within 10° of its footprint's long side, with a net across its middle. Every basketball court has two hoops facing each other. |
| Playgrounds | Every playground gets at least two pieces of equipment, every piece is inside its polygon, and no two pieces overlap. |
| Solid equipment | A unit test shows that a person walking into a swing set's post is stopped, and one walking across a sandbox is not. |
| Trunks off the road (`mill-valley.test.ts`) | Within 3 km of town, fewer than 25 of the more than 50,000 trees' drawn trunks reach a road. Every trunk's colliders reach exactly as far, and as high, as the tree is drawn. |
| Solid where drawn (`colliders.test.ts`) | At every height from 0.3 m to 1.8 m, no part of any piece's or tree trunk's model is more than 0.1 m outside its solid parts (0.12 m for trunks), and no solid part reaches more than 0.3 m past the model (0.15 m for trunks). |
| Into a tree (`colliders.test.ts`, and the e2e test in the browser) | A car driven corner-first into a trunk stops with less than 0.12 m of the trunk inside its body outline (0.15 m in the browser). In the browser it touches the trunk, glances off and loses speed. |
| In the browser | The e2e test flies the camera over Old Mill Park and a playground, finds tree, park and playground geometry in the scene, and screenshots them. |
| Crowns (`models.test.ts`) | Each oak, bay, eucalyptus and bush crown, usual and close, is one connected surface whose reach from its middle varies by more than 15% around it. Every crown's normals point out from its middle (from its trunk, for a redwood), more than 80% of its triangles shade softly across, its top quarter is more than 15% lighter than its bottom quarter, and its outer third is lighter than its inner third. A redwood's outline up the tree has at least five teeth, its top tenth is narrower than 30% of its widest, its lowest bough tips hang below where its lowest tier meets the trunk, and most tips have nothing reaching as far out just under them. |
| Crowns (e2e, `23-parks-and-trees.spec.ts`) | On High at Old Mill Park, every full tree mesh the renderer draws, usual and close, read back from its buffers: over 80% of its crown's triangles shade softly, and its crown's top quarter is over 10% lighter than its bottom quarter. |
| Close trees (`models.test.ts`) | Each kind's close model is well formed, within its budget (380, bushes 140), nearly twice the triangles of its usual model or more, as tall within 3% and as wide within 3%, with exactly the usual model's trunk and limb triangles, and the same every time. |
| Close trees (`close-trees.test.ts`) | The close set is gathered again only once the camera is 20 m from where it was gathered, and always holds every tree within 150 m of the camera; a tree that falls gathers it again. |
| Close trees (e2e, `23-parks-and-trees.spec.ts`) | On High, in a forest, the close trees are drawn and number fewer than the usual trees in reach; on Medium they're drawn too, and on Low there are none. |

### Visual changes on 13 December 2026

Oaks vary their count of broad lobes, bays their gaps. Both blend cooler shade with warmer exposed foliage at both levels with the existing geometry budgets. See [spec 62](62-models-and-motion.md).
