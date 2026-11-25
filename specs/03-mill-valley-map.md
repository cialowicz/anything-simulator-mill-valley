# Mill Valley map

**Status** — Approved and implemented

The game world is the real Mill Valley, California, and its neighbors. It spans 17.8 km east to west and 9.7 km north to south (37.848–37.935° N, 122.672–122.470° W). It reaches west over Mt. Tamalpais to Stinson Beach and the Pacific, south to Muir Beach, and east across Richardson Bay to Sausalito. Every street, fire road, trail, and building footprint comes from OpenStreetMap. The hills come from real elevation data. You start downtown at Lytton Square.

## Sources and licenses

| Data | Source | License |
| --- | --- | --- |
| Roads, fire roads, trails, footways, buildings, land cover, creeks, ponds, and pools | [OpenStreetMap](https://www.openstreetmap.org/copyright) via the Overpass API | ODbL 1.0, attributed in the game credits |
| Elevation | [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/), Terrarium encoding, zoom 15 (≈3.8 m per pixel). In the US this is USGS 3DEP data. | Public domain (3DEP), attributed per the tile documentation |
| Roof shapes and heights | [USGS 3DEP LiDAR on AWS](https://github.com/hobuinc/usgs-lidar), the ARRA Golden Gate survey (2010), read from its Entwine octree down to depth 8 (about 1 point per m²) over the whole map, about 1.2 GB cached. It also gives every tree (see [Parks and trees](23-parks-and-trees.md)). Decoded with [laz-perf](https://github.com/hobuinc/laz-perf). | Public domain |
| Building heights | [Microsoft Global ML Building Footprints](https://github.com/microsoft/GlobalMLBuildingFootprints), the zoom-9 tile covering the map. Each footprint has a height estimated from aerial imagery by machine learning. | ODbL 1.0, attributed in the game credits |

`npm run map:fetch` downloads the raw sources into `.cache/map/`, which is not committed. `npm run map:build` writes the compact game files `public/data/mill-valley.json` and `public/data/mill-valley.bin`. These generated files are committed so the game builds offline.

## World layout

- **Coordinates.** Meters, +x east, +y up, +z south. The origin is Lytton Square (37.90649° N, 122.54801° W). Map north is -z.
- **Terrain.** A 3549 × 1937 height grid at 5 m spacing covers x −10890…6850 and z −3170…6510, with heights from −25.6 m (the Pacific floor) to 785.5 m. It is sampled from zoom 15 elevation tiles, about 3.8 m per pixel here, then lightly blurred to remove pixel noise. Road profiles are averaged over ±32 m along each road before grading, so drivable roads are smooth. Each cell is drawn and simulated as two triangles split from its north-west corner to its south-east corner. Physics and graphics therefore agree on the ground height everywhere.
- **Graded roads.** Every drivable road and fire road is cut into the hillside. Its profile is smoothed along the road and leveled across its width, with a 7 m blend back to the natural slope. Footways and trails follow the natural ground.
- **Road surfaces.** Roads are drawn a little above the terrain so they never flicker into it: 0.1 m for trails up to 0.16 m for motorways, and 0.2 m for the runway. The airfield apron is drawn 0.13 m above the pad. The physics ground includes these heights, so wheels, feet and NPCs rest on the drawn surface rather than sinking into it. Past a road's edge the ground eases back down to the terrain over 0.6 m. Roads, their paint, junction patches and creeks are cut along every terrain triangle they cross, so each piece lies flat in one triangle at a fixed height above it. The hillside can never poke through a road, however steep the slope.
- **Bridges.** OSM bridges become decks. Connected deck pieces form one bridge. Where a bridge meets an ordinary road, its deck sits exactly on that road's drawn surface, so there is no step on or off. In between, the height blends between the ends along the bridge. The deck clears the ground or water below by 1.2 m on roads and 0.4 m on trails, ramping up over the first 15 m (6 m on trails) from each end. Road bridges have low concrete railings and trail bridges wooden ones, and only decks more than 1 m up show an underside. Deck heights are stored to the centimeter. A vehicle on a deck rides on it. A vehicle passing underneath drives on the ground below. This includes the US 101 bridge over Richardson Bay.
- **Water.** The Pacific, Bolinas Lagoon, Richardson Bay and tidal channels are water wherever the ground is below sea level (y = 0). Ponds and the 362 mapped swimming pools are drawn as water.
- **Land cover.** OSM areas are rasterized onto the height grid: woods, scrub, grass, parks, wetland, sand, developed land, water, and rock. Each grid point also records whether a road or building occupies it. Trees and pedestrians use these flags.
- **Buildings.** 22,859 footprints are simplified to 0.4 m and stored with a type and height. About 90% get a real height from Microsoft's footprints: the area-weighted estimate of the Microsoft footprints centered inside the OpenStreetMap one, or else the one it sits in. That estimate is an average over the roof. For houses, sheds, garages and houseboats the build gives the roof a rise of `width/2 × tan 28°` (0.8–5 m, from the footprint's width across its main direction) and puts the eaves half that rise below the estimate. Flat-roofed buildings take the estimate as their roof height. An OpenStreetMap `height` tag wins over the estimate. Without either, a height comes from `building:levels`, or from a type default: house 6.2 m, shed 2.8 m, commercial 7.5 m, apartments 10.5 m, school 7 m, houseboat 3.6 m, garage 3 m, civic 8 m. Where the LiDAR scan shows a roof clearly, it replaces the estimate (about a third of buildings). The scan's points sit about 1.5 m east and 1 m south of OpenStreetMap's footprints, measured by sliding the footprints over the points in four neighborhoods, and are moved back. Points inside a footprint, at least 0.5 m in from its walls, are the roof. A plane through the ground points within 12 m sets the ground, and heights count from the footprint's highest corner, as the game stands buildings on slopes. A robust fit, which trims points that a roof plane can't explain such as branches above it, compares a flat roof, a gable with its ridge along either side, and a hip. A pitched roof needs a slope of 8–55° and a clearly better fit than flat. A flat roof needs a level fit within 0.4 m. Anything messier keeps the estimate. Each measured roof stores its shape, eaves, rise and ridge direction. Houseboats are skipped, since they move. Buildings are solid to people and vehicles.

## Landmarks and activities

| Place | What is there |
| --- | --- |
| Lytton Square, downtown | The starting sidewalk and the green Maluch, with the passenger cars parked along nearby curbs |
| Old Railroad Grade Fire Road | The time-trial course is the first 2.6 km of the historic railroad grade up Mt. Tamalpais, starting at its lowest point. The trail pickup waits at the bottom. |
| Stinson Beach | A fast-travel spot on Shoreline Highway in the beach town, with a wagon parked nearby. The Pacific's swell and surf roll onto the beach ([spec 20](20-water.md#the-pacific)). |
| Muir Beach | A fast-travel spot in the cove's little neighborhood, with an off-roader parked nearby. |
| Sausalito | A fast-travel spot on Bridgeway downtown, by the waterfront, with a coupe parked nearby. |
| Tamalpais Valley Elementary School | A fast-travel spot on the sidewalk outside the school, at the south edge of the map. The compact car is parked nearby. |
| Richardson Bay Airfield | A fictional 900 × 30 m runway (12/30) on a level island of fill in Richardson Bay, south-west of Strawberry Point, at 2.5 m elevation. It has a parallel taxiway, an apron, a hangar, a control tower, and a windsock. The hangar's walls, its roof where it comes down low, the tower, the fuel pump, the windsock and the picnic tables are solid. The hangar's 30 m doorway is open. The SUV is parked by the apron. A causeway road joins the Strawberry shore. Mill Valley has no airport. `npm run map:build` fails if the island overlaps any real road or building. |
| Stinson Beach Airport | A fictional 900 × 30 m runway (14/32) in the style of Shelter Cove: on the low coastal strip south-east of town, between Stinson Beach's park and the surf, running into the headland where the sand ends. A level apron on the inland side, 150 m south-east of mid-field (clear of the beach park's buildings), has a hangar, a fuel pump and a windsock; a Cessna 172 waits there, with a car nearby. Airport Road climbs from the apron to Shoreline Highway. It's a fast-travel spot and a safe area. |

### Grading an airfield into the hills

Stinson Beach Airport sits in real terrain rather than on fill, so `npm run map:build` carves its pad into the ground:

- **The pad.** The runway with 10 m shoulders and 10 m overruns past each end, a short taxiway and the apron are leveled to one plane. Along the runway, the plane follows the ground's own slope, fitted by least squares and capped at 1.5%, and never lower than 4 m above the sea. The apron is dead level at the runway's height beside it, so the parked aircraft and buildings sit flat.
- **Cut and fill.** Beyond the pad's edge, the ground may differ from the pad by at most 0.7 m per meter above it (cut banks, about 35°) and 0.5 m per meter below it (fill embankments, about 27°). Anywhere the natural ground is already within those slopes, it stays exactly as it was, so the hillside is cut back only where it must be and the seaward side gets an embankment down to the beach. Cut banks more than 1 m deep show as bare rock, and the pad and its fill as mown grass.
- **What it may touch.** The build fails if the pad or its cut and fill change the ground under any building or any road other than footpaths and trails. Footpaths and trails that cross the pad are removed, and trees found in the scan are cleared from the pad, from 20 m around it (so wingtips can't clip them), and from wherever the ground was cut or filled.
- **Airport Road** runs from the apron's gate to the nearest point on a real street, graded from the apron's height to the street's.

The location panel names the road you're on. Off the road, it names the town within 1.2 km (Stinson Beach, Muir Beach or Sausalito), and water west of the Marin Headlands is the Pacific Ocean.

## Acceptance checks

| Check | Pass condition |
| --- | --- |
| Real building heights | Over 85% of buildings have a measured height. Measured house heights vary (standard deviation over 0.6 m), roof rises stay within 0.8–5 m, and downtown's commercial buildings average taller than the houses. |
| LiDAR roofs | `tests/unit/roofs.test.ts` fits synthetic scans: a flat roof and its height, gables whichever way the ridge runs (eaves, rise and direction), a hip, a gable under a tree crown, and nothing for a jumble, too few points or a missing building. On the real map, over a quarter of buildings have measured roofs, and houses include flat, gable and hip roofs (each over 10%). |
| A car at every start | Every fast-travel place has a car (not a bike or airplane) parked within 40 m, on level, clear, dry ground off the runway, at least 5 m from where you arrive. No car or bike is parked in a bush or on a tree trunk. In the browser (e2e), each jump lands near one. |
| Rebuild from sources | With network access, `npm run map:fetch && npm run map:build` regenerates both data files. Without network access, `npm run map:build` works from an existing cache. |
| Ground agrees with the picture | Unit tests confirm that the terrain height function interpolates the two triangles of a cell exactly and clamps at the map edge. |
| Real streets | From Lytton Square, Throckmorton Avenue and Miller Avenue are recognizable on the minimap and drivable. Roads are graded so a parked car on a downtown street sits level across the road. |
| Level airfield | A unit test samples the whole pad, from the parked aircraft across the runway, and finds it level at 2.5 m. |
| Stinson Beach Airport | On the real map, its runway is at least 850 m long, within 2.5 km of the town, and has the ocean within 150 m of its seaward edge. The runway and apron match their fitted plane (within 0.15 m), the grade is at most 1.5%, and the apron is level. Around the pad, the ground never rises or falls faster than the cut and fill slopes allow, and the hillside is cut at least 3 m deep somewhere. No building stands on the pad, and only the airport's own roads cross it. Airport Road joins a real street. A plane landing there completes its landing. |
| Roads on steep hills | On the 25 steepest streets, every road triangle's center and edge midpoints are at least the road's height above the terrain. Junction patches face up. |
| Wheels on the road | A Maluch settled on its downtown parking spot has every tire's lowest point within 3 cm of the drawn road surface. Parked airplanes stand on the apron surface. |
| Smooth bridges | Every bridge end that meets an ordinary road is within 5 cm of the road's surface. The middle of every bridge over 40 m long clears what's below by over 1.1 m on roads and 0.35 m on trails. |
| Bridge decks | Unit tests show a vehicle above a deck stands on the deck and one below it stands on the ground. |
| Solid buildings | Unit tests show circles push out of building footprints, including concave ones, and pass over buildings lower than the query height. |
| Points of interest | `npm run map:fetch` also downloads schools, barbers and hairdressers, clothes and repair shops, bike shops, parks and landmarks. The map keeps each one's kind, name and position. The Tam Valley Elementary spawn spot is within 150 m of the school, on dry ground and clear of buildings. |
| Credits | The in-game credits and `public/ASSET_CREDITS.md` attribute OpenStreetMap contributors (ODbL) and the elevation sources. |
| Smooth roads | A pickup driven carefully up the whole Old Railroad Grade never hits the ground harder than the free impact speed (4 m/s). |
