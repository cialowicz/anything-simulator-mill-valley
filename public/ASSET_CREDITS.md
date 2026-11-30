# Anything Simulator credits

## Map data

Streets, fire roads, trails, footways, traffic signals, stop signs, building footprints, land cover, creeks, ponds, pools, sports pitches, playgrounds, benches, picnic tables, peaks and pizza places come from **OpenStreetMap**. © OpenStreetMap contributors. The data is available under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/). [Copyright and license](https://www.openstreetmap.org/copyright)

`data/mill-valley.json` and `data/mill-valley.pack.bin` (terrain, land cover and trees, rearranged and gzipped by `src/world/map-pack.ts` in the game's repository) are derived from that data. The derived database is also available under the ODbL. To regenerate it, run `npm run map:fetch` and then `npm run map:build`. The build simplifies the data, rasterizes land cover, and grades roads into the hillsides. It also adds a fictional airfield, Richardson Bay Airfield, which does not exist in the real world.

## Building heights

Building heights are estimated from **Microsoft Global ML Building Footprints**, © Microsoft, available under the [Open Data Commons Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/). [Dataset](https://github.com/microsoft/GlobalMLBuildingFootprints)

## Roofs

Roof shapes and heights, and every tree's position, height and spread, are measured from **USGS 3D Elevation Program LiDAR**, the ARRA Golden Gate survey (2010), which is in the public domain. It's read from the [USGS LiDAR collection on AWS](https://github.com/hobuinc/usgs-lidar) with [laz-perf](https://github.com/hobuinc/laz-perf) when the map is built. The game ships no LiDAR.

## Elevation

The heights come from [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/), Terrarium encoding, zoom 15. For Mill Valley this data is derived from the USGS 3D Elevation Program (3DEP), which is in the public domain. See the [Terrain Tiles attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).

## Sound

Car and motorcycle engines, tires, wind, horns, the bicycle's freewheel and bell, and the stand-ins used until recordings load are synthesized in the browser with the Web Audio API.

The recordings in `audio/` are trimmed from these sources, all released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) or in the public domain, except the speedboat's V8 idle, the dinosaurs' calls, and the guns in hand, footsteps and horse (below). These are the airplane and helicopter engines, gunshots, the F-16's cannon, rocket launches, explosions, bat hits, crashes, footsteps, and the voices of townspeople, dogs, wild animals and monsters. Credit isn't required, but we're glad to give it. `scripts/build-sounds.mjs` lists which file each sound comes from.

- **The Free Firearm Sound Library** ([freefirearmsfx.com](http://freefirearmsfx.com)): the Mosin–Nagant, for the Humvee's machine gun (below). [OpenGameArt](https://opengameart.org/content/the-free-firearm-sound-library)
- **Independent.nu**: wood impacts for the bat. [OpenGameArt](https://opengameart.org/content/35-wooden-crackshitsdestructions)
- **qubodup** (Iwan Gabovitch): punch thuds and metal impacts. [Punch](https://opengameart.org/content/punch), [Impact](https://opengameart.org/content/impact), [Metal Interactions](https://opengameart.org/content/metal-interactions). Also a slime's attack and jump, and a dog's yelp, on Freesound: [751338](https://freesound.org/people/qubodup/sounds/751338/), [751341](https://freesound.org/people/qubodup/sounds/751341/), [827539](https://freesound.org/people/qubodup/sounds/827539/)
- **Joseph Sardin, BigSoundBank** ([bigsoundbank.com](https://bigsoundbank.com)): dog barks ([big dog](https://bigsoundbank.com/barking-dog-s0916.html), [sled dog](https://bigsoundbank.com/barking-dog-2-s2954.html)), a cat's growl, lowered into a mountain lion's ([1](https://bigsoundbank.com/cat-roar-1-s1881.html), [2](https://bigsoundbank.com/cat-roar-2-s1882.html)), and, with Axeline T., a [surprised exclamation](https://bigsoundbank.com/surprise-exclamation-s3534.html). Dorian Clair's [cry of pain](https://bigsoundbank.com/cry-of-pain-s2361.html) is from the same library.
- **National Park Service**: coyote yips and a howl from the [Great Sand Dunes coyote chase](https://www.nps.gov/subjects/sound/sounds-coyote-chase.htm), public domain.
- **artisticdude**: zombie groans. [Zombies sound pack](https://opengameart.org/content/zombies-sound-pack)
- **EmoPreben**: zombie moans. [Zombie moans](https://opengameart.org/content/zombie-moans-01-by-emopreben)
- **trazzz123** and **ecfike**: the brute's roars. [Deep monster roar](https://opengameart.org/content/cc0-deep-monster-roar), [Monster short roar](https://freesound.org/people/ecfike/sounds/132874/)
- **ezduzziteh**: squishes for small slimes. [Squish sounds](https://opengameart.org/content/squish-sounds-effects)
- **ArcadeParty**: men's yells. [Zombie, skeleton and monster voice effects](https://opengameart.org/content/zombie-skeleton-monster-voice-effects)
- **cicifyre** (Cici Fyre): women's hurt sounds. [Female RPG voice starter pack](https://opengameart.org/content/female-rpg-voice-starter-pack)
- **unfa**: an "oof". [Oof](https://freesound.org/people/unfa/sounds/719053/)
- **kwahmah_02**: a single dog bark. [Single dog bark](https://freesound.org/people/kwahmah_02/sounds/277058/)
- **msantoro11**: deer bleats. [Deer meewing](https://freesound.org/people/msantoro11/sounds/351113/)
- **dkaufman**: a coyote howling. [Coyote barks and howls](https://freesound.org/people/dkaufman/sounds/256533/)
- **lauramellis**: a tiger's roar, for the mountain lion. [Tiger roar](https://freesound.org/people/lauramellis/sounds/263115/)
- **TheRandomSoundByte2637**: a Cessna 172S cruising, the Cessna's engine. [Cessna 172S cruise loop](https://freesound.org/people/TheRandomSoundByte2637/sounds/737571/)
- **mycompasstv**: a Dash 8 Q400 taking off, the C-130's four turboprops. [Dash 8 Q400 takeoff](https://freesound.org/people/mycompasstv/sounds/476932/)
- **qubodup**'s [jet engine test](https://freesound.org/people/qubodup/sounds/205581/), from a US government film, is the A-37's jet.
- **schneidi67**: a Bell 206 JetRanger's turbine and rotor at full speed on the ground, the MD 500 helicopter's engine. [Helicopter turbine startup (Bell 206)](https://freesound.org/people/schneidi67/sounds/425480/)
- **PauliusI**, **moxobna**, **RichieMcMullen**, **squareal** and **buzzatsea**: crashes. [Real car crash](https://freesound.org/people/PauliusI/sounds/346299/), [Loud metal crash](https://freesound.org/people/moxobna/sounds/40158/), [Metal collision](https://freesound.org/people/RichieMcMullen/sounds/386798/), [Layered car crash](https://freesound.org/people/squareal/sounds/237375/), [Dumpster booms](https://freesound.org/people/buzzatsea/sounds/602896/)
- **LukaCafuka** and **unfa**: breaking glass. [Glass panel shatter](https://freesound.org/people/LukaCafuka/sounds/758207/), [Glass pane break](https://freesound.org/people/unfa/sounds/221528/)
- **xkeril** and **SamsterBirdies**: falling debris. [Debris fall](https://freesound.org/people/xkeril/sounds/703248/), [Scrap metal dropping](https://freesound.org/people/SamsterBirdies/sounds/587443/)
- **C-V**: a dually pickup's V8 diesel idling, the Humvee's engine. [Diesel idle 1](https://freesound.org/people/C-V/sounds/565598/)
- **qubodup**'s extracts from US government videos (public domain): an M1 Abrams idling, the tank's turbine ([M1 Abrams tank engine and shots](https://freesound.org/people/qubodup/sounds/169743/)); a cannon shot, the tank's cannon ([Cannon shot](https://freesound.org/people/qubodup/sounds/187767/)); artillery, a shell bursting ([Artillery shots](https://freesound.org/people/qubodup/sounds/182822/)); and a LAV-25's 25 mm chain gun, the Apache's ([Autocannon three-shot burst](https://freesound.org/people/qubodup/sounds/854186/))
- **qubodup**'s extracts from US military videos (public domain), for the rockets and explosions: an M142 HIMARS rocket launch ([M142 HIMARS rocket launch 8](https://freesound.org/people/qubodup/sounds/854476/)) and a Hellfire missile ([AGM-114 Hellfire launch](https://freesound.org/people/qubodup/sounds/162368/)), a rocket or missile leaving its rail; a Marine Corps disposal blast ([Blast](https://freesound.org/people/qubodup/sounds/855893/)) and an explosion ([Explosion](https://freesound.org/people/qubodup/sounds/182429/)), a rocket's burst; and a windswept explosion ([Windy explosion](https://freesound.org/people/qubodup/sounds/182797/)), a vehicle blowing up
- **Rmutt**: a UH-1 Huey flying over and landing, the Apache's rotor. [UH-1 helicopter](https://freesound.org/people/Rmutt/sounds/156906/)
- **Seidhepriest**: an M61A2 cannon firing on an F-35, the F-16's Vulcan. [M61A2 Minigun](https://freesound.org/people/Seidhepriest/sounds/611449/)
- **Nox_Sound**: an explosion with debris, a vehicle blowing up. [Explosion debris short](https://freesound.org/people/Nox_Sound/sounds/560510/)
- **GaryQ**: a tank firing, the tank's cannon. [Tank fire mixed](https://freesound.org/people/GaryQ/sounds/127845/)
- **unfa**: a tank exploding, a shell bursting. [Tank explosion](https://freesound.org/people/unfa/sounds/231765/)
- **The ambience on foot**, each a steady stretch looped: **BurghRecords**' [birds in spring](https://freesound.org/s/463903/), **hdfreema**'s [night crickets on a back porch](https://freesound.org/s/333221/), **janbezouska**'s [late-night distant traffic in downtown LA](https://freesound.org/s/330427/) (the town's hum), and **Noted451**'s [ocean waves](https://freesound.org/s/531015/).
- **Getting in and out of a car**: **RutgerMuller**'s [door handle](https://freesound.org/s/50697/) and [ignition and engine starting](https://freesound.org/s/50898/), **monotraum**'s and **ninebilly**'s door slams ([1](https://freesound.org/s/208695/), [2](https://freesound.org/s/173009/)), **snakebarney**'s [car start](https://freesound.org/s/138099/), and **Caitlin_100**'s [engine turned off](https://freesound.org/s/384412/).
- **Impacts**: ricochets by **aust_paul** ([1](https://freesound.org/s/30932/)) and **cedarstudios** ([2](https://freesound.org/s/148840/), [3](https://freesound.org/s/148827/)), and **leonelmail**'s [heavy body fall](https://freesound.org/s/504626/) (landing hard).
- **The horse you ride**: hoofbeats at a walk or trot from **Oscar de Ávila**'s [trotting horse on a rural road](https://freesound.org/s/139325/) and **swiftoid**'s [horse clip-clopping downhill](https://freesound.org/s/182504/); now and then a whinny (**foxen10**'s [whinny](https://freesound.org/s/149024/), **shadoWisp**'s [neigh](https://freesound.org/s/269571/)) or a snort (**bruno.auzet**'s [snorts](https://freesound.org/s/538697/), **o_ciz**'s [snort](https://freesound.org/s/475483/)).
- **Fire**: **florianreichelt**'s [car on fire](https://freesound.org/s/563765/), looped, where the nearest fire burns.
- **The water**: **qubodup**'s [splash](https://freesound.org/s/212143/) and **Nox_Sound**'s [jump into water](https://freesound.org/s/585744/) (going in), **tbsounddesigns**' [pool swimming](https://freesound.org/s/530158/) (strokes), and **Fission9**'s [underwater ambience](https://freesound.org/s/504641/).
- The Humvee's machine gun is the Free Firearm Sound Library's Mosin–Nagant, pitched down.
- **karlosdearma** on Pixabay: a Dodge Charger's big-cammed V8 idling, the speedboat's idle. [Motor V8 Dodge Charger](https://pixabay.com/sound-effects/film-special-effects-motor-v8-dodge-charger-243223/). Unlike the rest, it's under the [Pixabay Content License](https://pixabay.com/service/license-summary/), not CC0: free to use and adapt, as it is here inside the game, but not to be sold or distributed on a standalone basis (as a sound file by itself). It isn't covered by the project's MIT License.
- **Mesozoic Mountain's dinosaurs**, from Pixabay: [edited dinosaur roars](https://pixabay.com/sound-effects/film-special-effects-edited-dinosaur-roars-15-566149/) by **febixaj5** (the T. rex), a [dinosaur growl](https://pixabay.com/sound-effects/horror-dinosaur-growl-487679/) by **dragon-studio**, a [roar or scream](https://pixabay.com/sound-effects/film-special-effects-dinosaur-roar-or-scream-2-431297/) by **gsmsea** (raptors), and by **freesound_community** [a long low call](https://pixabay.com/sound-effects/horror-dinosaur-1-86566/) (the plant eaters), [high cries](https://pixabay.com/sound-effects/film-special-effects-dinosaur-99810/) (pteranodons and compys) and a snarl (Pixabay sound 86565, raptors). Like the V8 above, they're under the [Pixabay Content License](https://pixabay.com/service/license-summary/), not CC0: free to use and adapt inside the game, not to be sold or distributed on a standalone basis, and not covered by the project's MIT License.
- **The guns in hand, footsteps and a horse**, from Pixabay: by **freesound_community** a [9 mm pistol shot](https://pixabay.com/sound-effects/film-special-effects-9mm-pistol-shot-6349/) (the pistol), an [M1 Garand](https://pixabay.com/sound-effects/film-special-effects-m1-garand-rifle-80192/) (the rifle), shotgun shots (Pixabay sound 105837, the shotgun), an [AR-15](https://pixabay.com/sound-effects/film-special-effects-ar15-real-recording-99253/) (the vehicles' machine guns) and a [shotgun's pump](https://pixabay.com/sound-effects/film-special-effects-realistic-shotgun-cocking-sound-38640/); a [gun reload](https://pixabay.com/sound-effects/film-special-effects-gun-reload-2-511308/) by **dragon-studio**; [running on a floor](https://pixabay.com/sound-effects/film-special-effects-running-on-the-floor-359909/) by **thumblegray** (steps on pavement) and [walking on gravel](https://pixabay.com/sound-effects/film-special-effects-person-walking-on-gravel-loop-528372/) by **blendertimer** (steps on dirt, grass and sand); and a [horse running](https://pixabay.com/sound-effects/nature-horse-running-hq-247600/) by **tanweraman** (gallop strides). Like the V8 above, they're under the [Pixabay Content License](https://pixabay.com/service/license-summary/), not CC0: free to use and adapt inside the game, not to be sold or distributed on a standalone basis, and not covered by the project's MIT License.
- BigSoundBank's bike bells ([2](https://bigsoundbank.com/detail-0275.html), [5](https://bigsoundbank.com/detail-1102.html)) ring on the bicycle.

## Models and textures

Every vehicle, person, tree, building and prop is generated in code by the game, in `src/world/`. The game uses no image textures and no downloaded 3D models.

The first builds used Sketchfab vehicle models by NETRUNNER_pl, Comrade1280, KOG_THORNS and 42manako (CC BY 4.0) and Poly Haven textures (CC0). Those files were removed when the game switched to its low-poly style. They remain in the project's git history.

## Animation

The walk, jog, sprint, jump, swim and zombie motions (and talking, sitting and getting-up clips kept for later) come from two CC0 packs by Quaternius, retargeted onto the game's code-built people by `scripts/bake-clips.mjs` into `src/gameplay/clips.json`:

| Pack | Source | License |
| --- | --- | --- |
| Universal Animation Library (Standard) | https://opengameart.org/content/universal-animation-library | CC0 |
| Universal Animation Library 2 (Standard) | https://opengameart.org/content/universal-animation-library-2 | CC0 |
