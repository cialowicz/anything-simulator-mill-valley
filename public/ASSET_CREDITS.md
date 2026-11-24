# Anything Simulator credits

## Map data

Streets, fire roads, trails, footways, traffic signals, stop signs, building footprints, land cover, creeks, ponds and pools come from **OpenStreetMap**. © OpenStreetMap contributors. The data is available under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/). [Copyright and license](https://www.openstreetmap.org/copyright)

`data/mill-valley.json` and `data/mill-valley.bin` are derived from that data. The derived database is also available under the ODbL. To regenerate it, run `npm run map:fetch` and then `npm run map:build`. The build simplifies the data, rasterizes land cover, and grades roads into the hillsides. It also adds a fictional airfield, Richardson Bay Airfield, which does not exist in the real world.

## Building heights

Building heights are estimated from **Microsoft Global ML Building Footprints**, © Microsoft, available under the [Open Data Commons Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/). [Dataset](https://github.com/microsoft/GlobalMLBuildingFootprints)

## Roofs

Roof shapes and heights are measured from **USGS 3D Elevation Program LiDAR**, the ARRA Golden Gate survey (2010), which is in the public domain. It's read from the [USGS LiDAR collection on AWS](https://github.com/hobuinc/usgs-lidar) with [laz-perf](https://github.com/hobuinc/laz-perf) when the map is built. The game ships no LiDAR.

## Elevation

The heights come from [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/), Terrarium encoding, zoom 15. For Mill Valley this data is derived from the USGS 3D Elevation Program (3DEP), which is in the public domain. See the [Terrain Tiles attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).

## Sound

Every sound is synthesized in the browser with the Web Audio API. The game ships no audio files.

## Models and textures

Every vehicle, person, tree, building and prop is generated in code by the game, in `src/world/`. The game uses no image textures and no downloaded 3D models.

The first builds used Sketchfab vehicle models by NETRUNNER_pl, Comrade1280, KOG_THORNS and 42manako (CC BY 4.0) and Poly Haven textures (CC0). Those files were removed when the game switched to its low-poly style. They remain in the project's git history.
