# Anything Simulator credits

## Map data

Streets, fire roads, trails, footways, traffic signals, stop signs, building footprints, land cover, creeks, ponds, pools, sports pitches, playgrounds, benches, picnic tables, peaks and pizza places come from **OpenStreetMap**. © OpenStreetMap contributors. The data is available under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/). [Copyright and license](https://www.openstreetmap.org/copyright)

`data/mill-valley.json` and `data/mill-valley.bin` are derived from that data. The derived database is also available under the ODbL. To regenerate it, run `npm run map:fetch` and then `npm run map:build`. The build simplifies the data, rasterizes land cover, and grades roads into the hillsides. It also adds a fictional airfield, Richardson Bay Airfield, which does not exist in the real world.

## Building heights

Building heights are estimated from **Microsoft Global ML Building Footprints**, © Microsoft, available under the [Open Data Commons Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/). [Dataset](https://github.com/microsoft/GlobalMLBuildingFootprints)

## Roofs

Roof shapes and heights, and every tree's position, height and spread, are measured from **USGS 3D Elevation Program LiDAR**, the ARRA Golden Gate survey (2010), which is in the public domain. It's read from the [USGS LiDAR collection on AWS](https://github.com/hobuinc/usgs-lidar) with [laz-perf](https://github.com/hobuinc/laz-perf) when the map is built. The game ships no LiDAR.

## Elevation

The heights come from [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/), Terrarium encoding, zoom 15. For Mill Valley this data is derived from the USGS 3D Elevation Program (3DEP), which is in the public domain. See the [Terrain Tiles attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).

## Sound

Engines, tires, wind, propellers, jets, horns and the town's sounds are synthesized in the browser with the Web Audio API.

Gunshots, the rocket burst, bat hits, crashes and footsteps in `audio/` are trimmed from these recordings, all released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Credit isn't required, but we're glad to give it. `scripts/build-sounds.mjs` lists which file each sound comes from.

- **The Free Firearm Sound Library** ([freefirearmsfx.com](http://freefirearmsfx.com)): the Walther PPQ, Colt 1911, Benelli Nova, Mossberg 190, Tikka T3 and AK-47 shots. [OpenGameArt](https://opengameart.org/content/the-free-firearm-sound-library)
- **Fantozzi**: stone and sand footsteps. [OpenGameArt](https://opengameart.org/content/fantozzis-footsteps-grasssand-stone)
- **Independent.nu**: wood impacts for the bat. [OpenGameArt](https://opengameart.org/content/35-wooden-crackshitsdestructions)
- **qubodup** (Iwan Gabovitch): punch thuds, metal impacts and the synthesized explosion. [Punch](https://opengameart.org/content/punch), [Impact](https://opengameart.org/content/impact), [Metal Interactions](https://opengameart.org/content/metal-interactions), [Synthesized explosion](https://opengameart.org/content/synthesized-explosion)

## Models and textures

Every vehicle, person, tree, building and prop is generated in code by the game, in `src/world/`. The game uses no image textures and no downloaded 3D models.

The first builds used Sketchfab vehicle models by NETRUNNER_pl, Comrade1280, KOG_THORNS and 42manako (CC BY 4.0) and Poly Haven textures (CC0). Those files were removed when the game switched to its low-poly style. They remain in the project's git history.
