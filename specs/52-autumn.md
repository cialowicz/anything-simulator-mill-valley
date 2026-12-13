# Autumn

**Status** — Phases 1–4 built (2026-12-07). A [refinement pass](#refinements-2026-12-07) is under way after the first playtest: the fixes (R1) are done; the recordings (R2), the downhill feel (R3), Halloween night (R4), the haunted house (R5) and the Bolinas farm (R6) follow it.

The game gets a third season: **autumn**, a late-October Marin. The hills are dry and straw-colored, the deciduous trees and bushes turn red, orange and yellow, the afternoons glow warm and crisp, the evenings come early with valley ground fog, and rain showers and Diablo wind gusts blow through. Autumn brings downhill mountain biking on Mt. Tam (the ski runs plus a Repack fire-road descent), Halloween in town with a harvest display in Depot Plaza and a haunted house at Mountain Home Inn, and a pumpkin patch, farm tractor and corn maze at Bolinas.

Autumn follows [the seasons spec](48-seasons.md): a season is a record of data that the game's systems read (`src/gameplay/seasons.ts`), plus whatever is new about it. **Summer and winter stay exactly as they are.**

How autumn looks is tuned by eye: **slightly fun, but not cartoonish**. Evergreens stay green. What turns is about what turns in Marin, with the colors a little richer and a little more common than in real life, to make it pretty.

## Phases

| Phase | What | Check-in shows |
| --- | --- | --- |
| 1 | The Season setting's third choice and its leaf icon, the October day and warm light, canyon night fog, autumn weather with showers and Diablo gusts, the dry ground and minimap, autumn trees and bushes, falling leaves, coastal monarchs, leaf piles and vehicle/rotor leaf wakes, the audit of season checks, autumn's sounds | The same viewpoints in summer, autumn and winter; summer and winter screenshots unchanged; iPad memory and frame time |
| 2 | Downhill mountain biking on the ski runs and Old Railroad Grade (Repack): bikes at the racks, gravity downhill speed, bunny hops, jumps and berms, airborne tricks, dirt/leaf spray, touch controls, medals | Every run ridden to a medal by a scripted rider; a trick of each kind landed; touch layout verified |
| 3 | Halloween: Depot Plaza harvest display, Sycamore and Tam Valley neighborhoods decorated and crowded, trick-or-treaters in costumes, costumes and candy bags for you (and hero suits), your trick-or-treat round (with dusk shift and candy bonuses), walk-through haunted house at Mountain Home Inn | Both neighborhoods and Depot Plaza at dusk; a full crowd's frame time on the iPad; a trick-or-treat round and haunted house played through |
| 4 | The Bolinas pumpkin patch, farm tractor with hay-wagon, pumpkin haul and physics toys, and corn maze | The patch, tractor and maze from the air and on foot; the challenges played to a medal |

Each phase ends with its unit tests, unchanged summer and winter screenshots, iPad memory and frame time within budget, and its part of `52-autumn.spec.ts`. New activities go on the [Activities tab](46-activities-tab.md#keeping-it-current) and new save keys go in `src/gameplay/saves.ts` in the same change.

## The season

- **The Season toggle** beside Play ([menus](41-menus.md#next-to-play)) gets a third choice, in the year's order: **☀ Summer | Autumn | ❄ Winter**. Autumn's icon is a plain leaf, drawn as a small inline vector shape in the button's text color, so it brightens and dims like ☀ and ❄. It is not the 🍂 emoji, which always draws in full color. With three choices the toggle is wider. The menu still shows every choice in full, so the column beside Play widens, or drops under Play on narrow screens.
- **The setting:** `Season` becomes `'summer' | 'autumn' | 'winter'`. It's saved with the settings, and in multiplayer it's the host's, carried in the town clock (`SkyState`, `LocalSky` and the `sky` message, `src/net/town-clock.ts`).
- **Switching** works as it does for winter: at once, with no reload, behind the brief fade. A season a device doesn't know (from a newer host) reads as summer: `LobbyClient` (`src/net/client.ts`) sanitizes incoming `sky.season` to `'summer'` when not in `seasons`, alongside the server's validation in `src/net/protocol.ts`.
- **Autumn's record** in `seasonRules` gives its day, light tint, weather kinds and odds, ground and foliage colors, light schedules, which activities and decorations are in play, and which sounds load.
- **Activities tab (`src/gameplay/activity-list.ts`, `src/engine/activities-menu.ts`):** Following [specs/46-activities-tab.md](46-activities-tab.md#the-tab), seasonal rows are **shown only in their season** and hidden out of season. `ActivityRow.winter?: true` generalizes to `season?: Season`: winter rows keep the `❄` prefix and autumn rows get the inline leaf vector icon.

### The October day, light and fog

A day around October 25 at 37.9° N, still on daylight saving time:

| | Summer | Autumn | Winter |
| --- | --- | --- | --- |
| Sunrise | 6:00 | 7:28 | 7:20 |
| Sunset | 20:00 | 18:17 | 16:55 |
| Sun at noon | 60° | 40° | 29° |
| Pinned **Sunset** time setting | 19:45 | 18:02 | 16:40 |

- **Crisp Indian-summer light (`src/gameplay/sky.ts`):** Autumn adds a subtle warm late-afternoon shift to `sunColor` and `ambient` (driven by `seasonRules`, zero in summer and winter so they stay identical), giving October's low 40° sun a golden amber cast over the dry hills.
- **Canyon night fog ([fog](12-day-and-night.md#fog), `src/gameplay/fog.ts`):** on some nights, about one in three, fog pools in the low canyons and valleys from shortly after sunset until mid-morning. It lies lower than summer's marine layer, its top at 90–150 m, with the ridges clear above it. It's one fog, through the night and the morning after.
- **The light schedules (`src/gameplay/night-lights.ts`)** already follow the season:
  - Windows and porch lights come on relative to sunset. In autumn they start around 17:15.
  - People go to bed by the clock, the same in every season. Lit windows peak around 9 pm and thin out by midnight.
  - Early risers' lights stay on until after sunrise.

### Autumn weather

Autumn uses summer's four kinds plus a new one, **showers**: light rain without a storm's wind.

| Kind | Odds | Wind (m/s) | Rain | Haze |
| --- | --- | --- | --- | --- |
| Clear | 0.30 | 2 | 0 | 0 |
| Breezy | 0.25 | 6 | 0 | 0 |
| Windy | 0.20 | 11 | 0 | 0.25 |
| Showers | 0.20 | 5 | 0.35 | 0.4 |
| Stormy | 0.03 | 16 | 1 | 1 |
| Thunderstorm | 0.02 | 16 | 1 | 1 |

- Rain falls a quarter of the time, against 0.15 in summer, but a full storm is rare, and one with thunder and lightning rarer still ([thunderstorms](20-water.md#thunderstorms)).
- Showers (`rain = 0.35`) bring light rain streaks, water ripples (clearing the `> 0.3` threshold in `src/engine/game.ts`), windshield rain/wipers and wet roads (grip follows wetness, less slick than a storm).
- **The schedule** is the same kind of seeded schedule as the others (changing every 2–5 game hours, blending over 20 minutes), with autumn's own seed and `repeats = true` (like winter's in `src/gameplay/weather.ts`), so each kind's long-run share equals its listed odds rather than shifting under no-repeat transitions. Summer's and winter's schedules draw exactly as before.
- **The Weather setting** follows the season, as winter's does: **Changing, Clear, Showers, Stormy, Thunderstorm** in autumn (`weatherLabels` in `src/net/town-clock.ts`, used by the menu and lobby chat announcements). These are the same setting values as summer's Changing, Clear, Windy and Stormy, relabeled, so saved settings and the `sky` message are unchanged. Because `Windy` isn't a separate pinned choice, leaf flurries also trigger noticeably in `Breezy`, `Showers` and `Stormy`.
- **Diablo wind gusts:** On `Windy` and `Stormy` autumn days, periodic gusts sweep across the hills and town (reusing the gust envelope math from `sailingWind` / `storm.ts`). Each gust shakes a fresh flurry of leaves from nearby turned trees, sways Halloween inflatables harder, swells `windAutumn`, and gently buffets hang gliders and light aircraft along Mt. Tam's ridges. Winter's synthesized wind `howl` (`src/engine/game.ts`) stays 0 in autumn so it never doubles up with the recorded `windAutumn`.
- **Summer's and winter's odds are unchanged** but for thunderstorms, which take a share of each season's Stormy (summer: clear 0.35, breezy 0.30, windy 0.20, stormy 0.10, thunderstorm 0.05; winter: sunny 0.45, snowy 0.35, stormy 0.17, thundersnow 0.03). Diablo gusts don't blow in a thunderstorm.

## How it looks

### The dry ground

The ground's colors are worked out from its land cover (`groundColor` in `src/world/terrain-mesh.ts`). Autumn gives the covers it changes their own colors:

- **Wild hills:** the golden grass on sunny slopes turns paler and more straw-colored, and spreads a little further into the shady canyons, which keep a duller green.
- **Lawns, parks and yards** (`Cover.grass`, `Cover.park`, `Cover.developed` and `settledness()` around buildings) fade to a tired yellow-green, with patches of tan.
- **Scrub** turns a dustier olive.
- **Forest floor, marsh, sand, rock and water** stay as they are.

The far ground matches the near ground, so the far hills look dry too.

- **Switching without a hitch:** The colors live in the season record. Switching seasons updates the loaded terrain chunks' vertex color buffers in place (or applies a season-palette remap in the terrain and far-ground shaders), without rebuilding chunk positions/indices, behind the brief fade so the iPad stays smooth.
- **Minimap and big map (`src/engine/map-tiles.ts`):** Map tiles read `groundColor` for the current season; switching seasons clears the tile cache and overview canvas so the minimap and big map match the dry hills.

### Autumn trees and bushes

The trees are the five kinds in `src/world/trees.ts`. Which ones turn:

| Kind | In autumn |
| --- | --- |
| Redwood, bay, eucalyptus | Stay green: they're evergreens |
| Oak | About a third turn russet, gold or tan (Marin's black and valley oaks); the rest stay green (coast live oaks) |
| Bush | About 40% turn: half a poison-oak red, half a rusty tan |
| Trees in town (oaks and bushes standing on developed ground or in a yard) | About 60% of oaks and bushes turn, redder and more orange, standing in for planted maples and sweetgums |
| Trees within 30 m of a creek | Oaks and bushes that turn take a clear yellow, standing in for bigleaf maples |

- **Which ones turn, and their color,** comes from a hash of where each one stands, so the same tree is the same color on every device and every visit.
- **Each turned crown has some variety:** a mix of two neighboring hues, with a little green left in some.
- **How the GPU draws it:** Because all five `TreeKind`s currently share one `treeMaterial` with only a 4×4 instance matrix (`src/engine/world-render.ts`, `src/engine/meshes.ts`) and the GPU has no map-cover or creek data, autumn adds an explicit, lightweight tint path:
  - Only **oak and bush crowns** take the autumn tint; evergreens keep their untouched material and oak trunks/branches stay brown (flagged by vertex color / crown marker in `src/world/models/nature.ts`, with no new meshes).
  - Each oak and bush instance carries a compact **per-instance autumn tint/zone attribute** (e.g., 1 packed float or `vec4` RGB+mix computed once on the CPU when building the chunk's instance buffer from the position hash, `Cover.developed`/`settledness()`, and distance to `world.streams`), multiplied by a `uAutumn` uniform (`0` in summer and winter, `1` in autumn). That adds negligible memory (a few bytes per oak/bush instance, zero textures) and switches seasons in one uniform flip.
  - **Far stand-ins match:** Both chunk `treeFarModel` instances and `FarView`’s `treePyramidModel` instances (`src/engine/far-view.ts`) carry the same per-instance autumn tint attribute and shader chunk, so hills stay seamless as you fly or drive toward them.

### Falling leaves and coastal monarchs

- **Falling leaves:** Leaves drift down from turned trees near you: a few at a time in calm weather, more in wind, and a flurry during a Diablo gust. They use the rain and snow particle shader (`src/engine/snowfall.ts` pattern), with their own leaf shape, flutter and colors taken from nearby turned trees. Cosmetic, local to each device, and off on Low graphics.
- **Coastal monarchs:** In October, Marin's coastal eucalyptus groves host overwintering monarch butterflies. Near Bolinas and Stinson Beach eucalyptus clusters, a small local swirl of orange-and-black monarchs drifts through the trees, reusing the falling-leaf particle shader with a slower bobbing flutter. Cosmetic, local only, and off on Low graphics.

### Leaf piles and wakes

- Raked piles stand in yards and in Mill Valley's and Tiburon's parks (plus around Depot Plaza).
- Walking, running, riding or driving through one bursts it in a spray of leaves, with a crunch (`leafPile`). It reforms after 5 game minutes. Like everything hittable, it reacts to shots and explosions too.
- **Vehicle and rotor wakes:** Cars driving fast (> 18 m/s) past a leaf pile within ~4 m, or low-flying helicopters and aircraft (< 25 m AGL), kick up a swirling wake of leaves and burst piles under their slipstream or rotor downwash.
- **In the shared town,** burst leaf piles are replicated as a `TownEvent` / `ObjectEvent` in `src/net/town-net.ts`.

### Graphics levels

Autumn's tint and dry ground are drawn at every level. Falling leaves and coastal monarchs are off on Low. Autumn never costs more than 0.5 ms per frame on the reference iPad over summer at the same place.

## Sound

Autumn's recordings **load only in autumn** and are let go when it ends, generalizing `SoundSystem.setSeason` (`src/audio/sound.ts`) so it manages seasonal banks for both winter and autumn cleanly. Summer and winter decode exactly what they do now (aside from the two all-season upgrades below). The Halloween sounds load only the first time a Halloween scene is near (dusk in town, or the haunted house), as the carols do, since together they're the largest part, and are released when autumn ends.

The user picked the recordings by ear (2026-12-06). They're cut into masters by `scripts/build-sounds.mjs`, credited in `public/ASSET_CREDITS.md`, and the Pixabay and CC BY ones are listed among LICENSE's exceptions. Full source files aren't kept in the repo.

| Sound | Kind | Phase | Source | Cut |
| --- | --- | --- | --- | --- |
| `stepLeaves` | One-shot set | 1 | Pixabay "leaves" (14478) and Freesound 867127 (Diim_1, CC0) | The strongest separate crunches, about 0.4 s × 6. Played for footsteps on grass and dirt in autumn when on `Cover.park`/`Cover.developed` (parks and yards) or within a nearby turned tree's crown radius (`forest.within`) |
| `stepLeavesRun` | One-shot set | 1 | Pixabay "walking through leaves" (44621) | Running strides, × 4 |
| `leafPile` | One-shot | 1 | Freesound 106130 (j1987, CC0) | The whole 1.2 s hit |
| `windAutumn` | Ambience loop | 1 | Pixabay "wind blowing sfx 01" (423673) | A seamless 12 s loop, mixed in by wind speed and Diablo gusts (Windy and Stormy) |
| `crow` | One-shot set | 1 | Pixabay "crow sound effect HD" (336784) | Separate caws × 4; crows call from the trees by day |
| `owl` | One-shot | 1 | Pixabay "owl hooting" (223549) | One hoot phrase; at night in the woods |
| `mtbRoll` | Loop, every season | 2 | Freesound 636542 (L.Finck, CC0) and Pixabay "bicycle forward movement" (31186) | 4–6 s of knobby tires rolling, sped up with speed |
| `mtbFreewheel` | Loop, every season | 2 | Pixabay "bicycle wheel spinning" (49716) | From its steady middle, sped up with the wheel |
| `mtbSkid` | One-shot set, every season | 2 | Freesound 524276 (Garuda1982, CC0) | Skids on dirt × 3, loaded with the bicycle sounds so dirt skids match year-round |
| `knock` | One-shot | 3 | Pixabay "intense door knocking" (637240) | Trimmed under 2 s |
| `doorbell` | One-shot | 3 | Pixabay "doorbell" (223669) | The two-tone chime |
| `doorCreak` | One-shot | 3 | Pixabay "creaking door 03" (487855) | The haunted house's doors |
| `houseDoorOpen` | One-shot | 3 | Pixabay "opening door" (450444); closing uses the game's `doorClose` | Named separately from `doorOpen` (car doors) |
| `trickOrTreat` | One-shot | 3 | A small group of children calling it out, generated by the user with ElevenLabs (`A_small_group_of_six_#2`) | The whole 1.2 s. Called by trick-or-treaters at a door and by you. Made on ElevenLabs' free plan: credited to ElevenLabs (elevenlabs.io), non-commercial use only, and listed among LICENSE's exceptions like the CC BY-NC carols |
| `kidsPlaying` | Ambience loop | 3 | Freesound 417551 "Kids_playing_school" (rui_aires, CC0) | A seamless 12 s loop of distant chatter and shouts, faded in by how many trick-or-treaters are near you |
| `kidsLaugh` | One-shot set | 3 | Pixabay "children giggling, kids laughing HD" (378111) | Separate giggles × 4, under 2 s each. A group laughs now and then, and when a door opens |
| `witchLaugh` | One-shot | 3 | Pixabay "evil witch laugh" (140135) | |
| `ghostScream` | One-shot | 3 | Pixabay "scream horror sfx" (490916) | The ghostly echo part, about 5 s |
| `organ` | Song | 3 | Pixabay "Bach Toccata and Fugue in D minor" (250589) | Only the opening, about 15 s, easing out |
| `organShort` | One-shot | 3 | Freesound 145421 "Haunted Organ 1" (Soughtaftersounds, **CC BY 3.0**) | Credit required |
| `smash` | One-shot | 4 | Pixabay "slime impact" (352473) | A pumpkin smashing. It also joins the existing `slime` set as a variant in every season (the user's choice) |

**Lengths and limits:** one-shots are capped at 2 s in `samples.test.ts`. `doorbell`, `witchLaugh`, `owl` and `ghostScream` run 3–5 s, so they go under a longer cap, as the dinosaurs' 3.5 s and the propellers' 5 s do (`trickOrTreat` is 1.2 s and stays under the 2 s cap).

**Budget:**
- About 95 s of sound in all: roughly 0.75 MB of shipped MP3s and 4.2 MB of masters. Today they're 3.64 MB of a 4 MB cap and 17.0 MB of an 18 MB cap, so the caps rise to **5 MB** and **22 MB**.
- Decoded on the iPad, a second of sound takes about 190 KB. Autumn's own sounds (about 30 s) cost about 6 MB while it's autumn. Halloween's (about 50 s) cost about 10 MB more once loaded. The bicycles' recordings (`mtbRoll`, `mtbFreewheel`, `mtbSkid`, about 11 s) load in every season, about 2 MB.

## Downhill mountain biking *(phase 2)*

Mill Valley and Mt. Tam are the birthplace of mountain biking, so autumn turns Tam's slopes into downhill trails.

- **The runs:**
  - Birch's three ski runs on Mt. Tam (**Cascade Run**, **West Run**, and **Mayor's Drop**), traced with the same `traceRuns` lines as winter (without requiring live `world.snow > 0`), with their glades cut on both clients and the LAN server (`src/net/town-host.ts`) so the woods are thinned beside them. Mayor's Drop is only about 100 m, so it becomes a short jump line rather than a long timed descent.
  - **Repack (Old Railroad Grade):** a fourth timed downhill run down the fire road to the Old Railroad Grade trailhead, honoring Marin's real Repack race.
- **Starter & racks:** Mountain bikes stand at racks at each launch (and at the Repack top), taken with **E** as skis are. **Birch** stands at Gardner Lookout in an autumn trail-steward look (light jacket) to start the timed runs (or you can start straight from a run's launch gate).
- **Riding & downhill feel:** They're the game's existing mountain bike with its knobby-tire physics on dirt, extended for downhill:
  - **Gravity speed:** pedaling still caps at 11 m/s on flat ground (`17-bikes.md`), but steep descents let gravity carry you faster (up to ~22 m/s), with drag and braking tuned so berms and jumps feel fast and controllable.
  - **Bunny hop:** tapping **Space** while rolling hops the bike cleanly off tabletops, rollers and lips (braking moves to **S** while rolling forward, or tap vs. hold, settled at phase start).
  - **Dirt and leaf spray:** hard turns, skids and landings throw dirt and shredded-leaf spray off the rear tire through `SurfaceEffects` (as wheels and skis throw snow in winter).
- **On each run:** built features along the line, with smooth drivable ramp surfaces integrated into `world.ground()` and removed cleanly outside autumn:
  - tabletops and step-downs (jumps)
  - banked berms on the switchbacks (as built in [R3](#r3--the-downhill-feel), the trail's tread banks through every bend)
  - a few drops and rollers
- **Airborne tricks:** While airborne (`!grounded`), the bike physics temporarily suspends the grounded upright-snap (`src/physics/car.ts`) so you can perform tricks scored by airtime and rotation:
  - a **360**
  - a **tabletop** (the bike laid flat)
  - a **tail whip**
  - a **backflip** on the biggest jumps

  Landing crooked beyond the tolerance wipes you out into a ragdoll tumble (as on skis). Trick poses replicate in `RidePose` (`src/net/presence.ts`) so friends in multiplayer see your flips and whips.
- **Touch controls (`src/controls/touch-layout.ts`):** Riding a mountain bike adds a **Hop / Trick** control on touch (and directional trick flicks while airborne) so iPad players can land every trick and gold medal.
- **Medals, Activities tab & saves:** Medals come from a run's time with trick points taken off it, like the ski challenges. Bests save under a new `mtb` key (`kind: 'progress'`) in `src/gameplay/saves.ts`, and appear under Around town on the Activities tab (with the leaf icon, shown in autumn only).
- **Sounds:** `mtbRoll`, `mtbFreewheel` and `mtbSkid`. The recorded pedaling, freewheel and dirt skids replace the bicycles' synthesized sound in **every season**, so they load with the game rather than with autumn (the user's choice; a deliberate change to summer).

Exact trick keybindings, touch layout and feature coordinates are settled at this phase's start.

## Halloween *(phase 3)*

The season is one representative late-October day, so **every autumn evening is Halloween night**: from sunset (18:17) to about 22:00 the trick-or-treat neighborhoods fill up, and they thin out by 22:30.

### Depot Plaza harvest display

- Mill Valley's **Depot Plaza** (around `(13, 64)`, where winter's Christmas tree stands) gets an autumn centerpiece visible day and night: stacked hay bales, a giant prize pumpkin, raked leaf piles, and warm orange string lights and lit jack-o'-lanterns from dusk until midnight.

### The trick-or-treat neighborhoods

Two Mill Valley neighborhoods, the user's picks (2026-12-06), all on the map:

| Neighborhood | Streets | Around |
| --- | --- | --- |
| **Sycamore** | Sycamore Avenue from La Goma Street to East Blithedale Avenue, and the streets around it: Walnut Avenue, Fern Avenue, Locust Avenue | (1150, 800) |
| **Tam Valley** | The streets around Kay Park: Linda Way, Jean Street, Ross Drive, Robin Road, Starling Road | Kay Park, (1532, 3180) |

Each neighborhood's area is the houses within 40 m of its streets, measured from the map when this phase starts.

- **House fronts:** Since OSM footprints have no door tags, each house's front door is derived deterministically from the midpoint of the ground-level wall facing its nearest street; houses whose front is blocked by a cliff, wall or unwalkable slope are skipped for trick-or-treating.
- **Decorated heavily.** About 80% of the houses there are decorated, against about 15% elsewhere in Mill Valley and Tiburon. Each decorated house gets two or three of these, picked by hashing where it stands:
  - **orange (and purple) string lights** along the eaves, drawn through a `'halloween'` group in `SwitchedLights` (`src/engine/night-lights.ts`, switched on from dusk to 23:00 in autumn only, zero cost in summer/winter)
  - **jack-o'-lanterns** on the porch and steps, lit at dusk as dynamic actors with candle glows (kept separate from static `SwitchedLights` chunk meshes so smashing one cleanly breaks and extinguishes it)
  - **an inflatable** in the yard: a ghost, a pumpkin or a black cat, swaying in the wind (and leaning harder in Diablo gusts)
  - **a skeleton** sitting on the porch or climbing out of the lawn
  - **foam gravestones** in the yard
  - **cobwebs** on the porch and in the bushes
- **Crowded.** From sunset to about 22:00, trick-or-treaters walk the sidewalks and front paths (below). The rest of town keeps its usual pedestrians.
- **Elsewhere:** a few decorated houses on every street in Mill Valley and Tiburon, and decorations downtown (string lights and jack-o'-lanterns on the shops).
- **Smashable,** like everything: jack-o'-lanterns break, inflatables deflate and skeletons fall apart, and they're all back the next evening. Smashed props replicate in the shared town (`src/net/town-net.ts`).

### Trick-or-treaters

Children in simple costumes go door to door in small groups, with a parent following.

- **Who:** groups of 2–4 children (the game's existing 1.2–1.4 m children), each with a costume and a candy bag, and one adult a few steps behind. About one group in six is older kids on their own. The parents wear their everyday clothes (with light autumn jackets), and one in five wears a witch hat or cat ears.
- **What they do:** they walk the sidewalk, turn up a front path to a decorated door, wait there a few seconds while one knocks or rings (the `knock`, `doorbell` and `houseDoorOpen` sounds within 25 m), then walk on to the next lit house. They skip dark houses. Now and then a child runs ahead, or the group stops to point at an inflatable.
- **They're townspeople** in every other way: they react, flee and get knocked over as the [ragdoll rules](34-ragdolls.md) say. Children aren't exempt.
- **How many:** up to 36 children and 12 parents at once in the neighborhood nearest you (High and Ultra), 24 and 8 on Medium, 12 and 4 on Low. They come on top of the town's 80 pedestrians, and only in the one neighborhood you're within 400 m of, so the town never has more than one crowd. Away from both neighborhoods there are a few groups on any street with decorated houses.
- **In the shared town,** the server spawns them like the other townspeople, and their costume comes from the same seed as their look, so nothing more is sent.

### Costumes

Simple and cheap: each costume is a **layer over a person's usual look**, as winter's coats and beanies are (`src/world/models/people.ts`), built from the shapes the people and hero suits already have: recolored clothes, hat shells, the hero suits' cape, and boxes. Nothing is fancy, and no costume needs its own animation.

| Costume | How it's made | Modeling effort |
| --- | --- | --- |
| **Ghost** | A white sheet: a bell-shaped shell from the head to the shins, hiding the arms, with two dark eye holes painted on | The one genuinely new shape (a lofted shell) |
| **Pumpkin** | An orange, round tunic over the torso, ribbed in two shades, with a green stem cap | Low: a rounder torso shell and a hat shell |
| **Skeleton** | A black outfit with white bones painted across the ribs, arms and legs by vertex color, and a white face | Low: recolor plus painted bands |
| **Witch** | A long black or purple top and a tall pointy hat with a brim | Low: one new hat style (a cone) |
| **Black cat** | All black with two ear triangles and a tail | Low: two ears and a thin box |
| **Vampire** | Dark clothes, a pale face and the hero suits' cape, black with a red lining | Low: the cape exists |
| **Superhero** | A bright outfit, a mask band and the cape in a bright color | Low |

- **Candy bags:** each child carries one in a hand, held as the winter crowds hold their cups. There are three kinds: an orange plastic pumpkin bucket (a short cylinder with a handle), a pillowcase, or a paper bag. A bag is at most 120 triangles.
- **Model cache & budget (`src/engine/person-models.ts`):** `townsfolkKey` gains an `'autumn-'` prefix (for light jackets) and pools costumed trick-or-treaters across a bounded set of costume+look keys so the iPad doesn't cache 36+ unique skinned meshes. A costumed child is at most about 600 triangles more than a plain one, and the costumes add about 0.2 MB of mesh memory at the High crowd. Their frame time counts in the [frame-time check](#acceptance-checks): with a full crowd in view, the reference iPad stays within 1 ms of the same street on a summer evening. If it doesn't, the crowd's caps come down before the costumes get simpler.
- **For you (saves & multiplayer):** the same costumes and candy bags go in the character creator (`src/gameplay/character.ts`, `sanitizeHero`), wearable in any season and replicated in multiplayer (`parseLook` in `src/net/presence.ts`). Playing in any **superhero suit** (`look.suit`) also counts as wearing a costume for trick-or-treating, with cheeky reactions at doors.

### More of Halloween

- **Your trick-or-treat round:**
  - With a costume (or superhero suit) and a bag, you go door to door through Sycamore or Tam Valley. If you click **Go** from the Activities tab (or start the round) during daylight, the sky smoothly shifts to dusk (~18:45) and holds Halloween evening for the round (like Santa's night override), easing back afterward so clicking Go at 2 pm never drops you onto an empty street.
  - At each lit door, **E** (and the touch **Use** button) knocks or rings (`knock`, `doorbell`, `houseDoorOpen`) and calls out (`trickOrTreat`). Candy comes out, more at the most-decorated houses, with rare **"Full-size candy bar!"** jackpot houses for extra points.
  - **Sugar rush:** eating a piece of candy (or hitting a jackpot) gives a brief sprint-speed boost with a fun HUD note.
  - You score the candy you collect against the clock, with medals saved in `src/gameplay/saves.ts` (`halloween`) and a row on the Activities tab (leaf icon, autumn only). In multiplayer, lobby players see each other knock/ring and can race each other's candy tally (see [Playing together](#r7--halloween-together)).
- **A haunted house at Mountain Home Inn** (about −2524, −395) on Panoramic Highway, dark in Tam's woods but reachable by car:
  - Because OSM buildings are solid exterior boxes (`world.solid`), in autumn Mountain Home Inn's footprint swaps to a custom **open walk-through structure** (creaky front porch, dim haunted corridor/rooms, and spooky yard, like Horse Hill Stable's custom geometry). Winter's snowshoe rack stands there too, but the two never share a season.
  - Visiting from the Activities tab's **Haunted house · Mountain Home Inn** row (leaf icon, autumn only) shifts/holds night if it's daytime. As you walk through, `organ` / `organShort` plays, doors creak (`doorCreak`), a witch cackles (`witchLaugh`), a ghost screams (`ghostScream`), and the finale rewards you with an interactive payoff: a **candy jackpot bowl** on the back porch and a **pop-out giant skeleton** you can knock over into a ragdoll (triggers replicate so friends in a lobby can set off scares for each other).

## The Bolinas pumpkin patch *(phase 4)*

- **The patch:** on flat, open farmland at Bolinas (exact spot picked from the map clear of Bolinas Mesa Air Base and Bolinas Lagoon at this phase's start): rows of pumpkins of every size, hay bales, a farm stand and a scarecrow.
- **Signature autumn vehicle — the farm tractor:** A slow, torquey **farm tractor towing a flatbed hay-wagon** (car-kind vehicle, ~12 m/s top speed, high hill-climbing torque, hay bales on the deck) parks by the Bolinas farm stand in autumn only (replicated like winter's snowmobiles/plow). It has dedicated cargo slots on the hay-wagon for hauling giant pumpkins.
- **Carrying, loading & physics toys:**
  - **On foot:** **E** (and touch **Use**) picks up a pumpkin—bigger pumpkins slow your walk more—and **E** sets it down.
  - **Vehicle loading:** Carrying a pumpkin up to the farm tractor's hay-wagon, a pickup bed, a car trunk, or the C-130's open cargo ramp and pressing **E** snaps it into a cargo slot (capacity by vehicle: e.g., 1 in a trunk, 3 in a pickup bed, 6 on the hay-wagon, 12 in the C-130), so pumpkins ride smoothly without loose-rigid-body jitter.
  - **Sandbox physics:** Pumpkins can be hit, rammed, batted, shot and smashed (`smash`), hurled by Mr. Hangreen, or dropped out of the C-130's open ramp over Mill Valley. Smashed and moved pumpkins replicate via `TownEvent` / `ObjectEvent` (`src/net/town-net.ts`).
- **The haul:** Carry or drive the biggest pumpkins you can find back to the farm stand against the clock, scored by total weight for medals. Saved in `src/gameplay/saves.ts` (`pumpkinHaul`) with a row on the Activities tab (leaf icon, autumn only).
- **The corn maze:** Beside the patch, walled by tall 2.8 m solid corn stalks, with a timed run to its middle and back out for medals (`cornMaze` in `src/gameplay/saves.ts`, Activities tab row with leaf icon in autumn only). Timed runs start on foot, keep the camera low inside the rows, and disqualify/end if you mount a vehicle, fly, or jump/jetpack over the stalks.

## Refinements (2026-12-07)

The first playtest of all four phases found the pumpkin patch empty and its goal thin, the tractor impossible to drive once loaded, the Halloween streets quiet and full of cars, the Halloween models crude, the haunted house a dark box on a slope, every autumn sound still a synthesized stand-in, the downhill bike hard to control, and leaves swirling around a hang glider hundreds of feet up. The user's decisions (2026-12-07):

1. The pumpkin patch's main goal is **pumpkin chunkin'**, with people on the farm.
2. The corn maze gets **both** punch-card checkpoints and a **haunted version after dark**.
3. During trick-or-treating the neighborhoods' streets are **closed to cars**, with **police blockades** at the entry points.
4. The Kay Park neighborhood is called **Tam Valley** (the label; the save and code id stay `kayPark`).
5. Order: R1 and R2, then R3–R6, each with its tests first.

| Pass | What | Shows it's done |
| --- | --- | --- |
| R1 | Fixes: the tractor, leaves near the ground, hops and tricks on a press, autumn in the shared town | Unit tests (`bolinas`, `autumn`, `mtb`, `town-host`) |
| R2 | The 19 recordings cut and playing; the organ, the kids' chatter and the trick-or-treaters' call added | `samples.test.ts`, `sound-system.test.ts`, the sound e2e |
| R3 | The downhill feel | `mtb.test.ts`: every run ridden down by a scripted rider without leaving the line |
| R4 | Halloween night: closed streets and blockades, a big crowd of real townspeople, people at the doors, the models remade | `halloween.test.ts`; screenshots at dusk; iPad frame time with a full crowd |
| R5 | The haunted house rebuilt | `haunted-house.test.ts`; walked through in the e2e; screenshots |
| R6 | The Bolinas farm: visitors, a hayride, pumpkin chunkin', remade pumpkins, a bigger corn maze, haunted after dark | `bolinas.test.ts`; played to medals in the e2e |
| R7 | Halloween together: dusk falls for everyone, friends see your doors open | `lobby.test.ts`, `lobby-protocol.test.ts`, `town-host.test.ts`; the multiplayer e2e |

### R1 · Fixes (done)

- **The tractor:** autumn's E actions are checked before "get in" (`Simulation.eAction`), and loading or unloading a pumpkin was offered anywhere within 5 m of a vehicle, so a loaded hay-wagon could never be driven. Now the deck answers E only within 2.2 m of a cargo slot and nearer it than the door (`cargoAccess` in `src/gameplay/bolinas-patch.ts`); the C-130 keeps its ramp reach.
- **Leaves near the ground:** falling leaves drift in a band from the ground up to 15 m (about 50 ft), laid along the slope under the eye, and monarchs in a 14 m band; with the eye 22–40 m above the ground they fade out (`leafFall`, `leafAltitudeFade` in `src/world/autumn-foliage.ts`).
- **Hops and tricks on a press:** a fresh press of Space hops (holding it no longer hops again every 0.45 s), and a trick starts only on a fresh press after 0.1 s in the air, and only if the air left (from the bike's climb rate and height) can finish it (`mtbTrickFits`). The touch Hop / Trick button is a tap.
- **Autumn in the shared town:** a burst leaf pile, a smashed pumpkin, a broken Halloween prop and a haunted-house scare go to the server as a `use`, which passes it on to everyone near as an event, and every device does the same to its own copy (`src/net/autumn-relay.ts`). Before, the server dropped them.

### R2 · The recordings

The Sound table's 19 recordings (from 21 files) are cut by `scripts/build-sounds.mjs` and replace the synthesized stand-ins. The six Freesound sources are taken from their higher-quality previews. What was missing is added:

- `organ` plays once as you step into the haunted house, and again only after you've left and come back.
- `kidsPlaying` fades in with the number of trick-or-treaters within 40 m.
- Trick-or-treaters call out `trickOrTreat` at about every other door, and a group laughs (`kidsLaugh`) now and then, and when your own door opens.

### R3 · The downhill feel

Measured on the real runs, these made the bike hard to ride. Each gets the fix beside it:

| Problem | Fix |
| --- | --- |
| The lines reuse the ski tracer, which allows 40–80° kinks every 8 m: at 20 m/s that needs about 3.5 g, and the bike holds 0.75 g | The lines are smoothed (resampled every 2 m along a centripetal Catmull-Rom curve, and eased until no turn is tighter than a 30 m radius) before gates, features and glades are placed. Repack's switchbacks are eased to 12 m instead: at 30 m the easing cuts across them by up to 170 m, at 12 m by under 6 m, and it's ridden at 10–12 m/s. No gate stands within the finish's reach of the end, where reaching the finish would skip it |
| The ravines (Cascade Creek, below West Run's knoll) drop and twist under the line by 1–2 m, so the bike flies off every crease | Each line has a **tread** 3 m wide, built up (never cut) where the hillside dips under it: its height is the hillside's raised to a running average 6 m either way (twice), by at most 2 m, and high enough that the hillside nowhere rises through it across its width; it slopes straight back down to the hillside over 1.5 m either side. Where two lines cross (Cascade's foot and Repack), the one filling more wins and neither is banked within 12 m |
| Coasting reaches 28–31 m/s on 25–30° slopes; the 22 m/s cap is never used; braking can't hold you | The trail-hugging push acts along the ground's normal, not straight down; above 18 m/s a drag grows to stop gravity's pull by 23 m/s on a 30° slope; full braking takes 22 m/s under 8 m/s within 3 s on 25°, without lifting the rear wheel on slopes up to 30° |
| Cornering is held to 0.75 g though the knobby tires grip about 1.4 on dirt | A mountain bike's cornering rating is 0.95 on dirt and leaves, plus the bank's `tan` when the ground leans into the turn |
| Berms bank about 3.5° and then slope outward, pushing you wide | Every bend is banked: the tread leans 20° into any turn of 45 m radius or tighter (less out to 120 m), held through the bend and eased in and out over 8 m, each way through an S-bend; its normal is taken from its height. (Separate berm pieces, tried first, rose 0.6 m into the line over 3 m and threw the bike like kickers, and dropped off at their ends; the jumps now stand on straights only, except on Mayor's Drop, which is all jumps) |
| Jumps and berms are drawn flat at their center's height, up to 2 m off what you ride | Each run's tread and its jumps are one mesh, built from the same heights the bike rides: rows square across the line every 2 m, split down to 12.5 cm wherever the tread or a jump bends between them by more than 3.5 cm. Jumps are as wide as the tread and fall away over its embankment |
| In the air the bike's rotation is damped away in 65 ms, so it lands nose-high off drops | Rotation in the air is damped by `exp(-4·dt)`, and the nose eases toward the flight path at about 3 rad/s (toward the landing slope, within 4°, as the ground closes in) and its heading toward the travel; off a step-down it lands within 10° of the slope. On the ground, a lip's bump can't pitch it faster than 3 rad/s, and above 4 m/s the bike tracks its travel (its slip and yaw rate pulled toward the line it's riding), so a hard landing doesn't spin it out |
| The chase camera holds 0.2 rad over level, so on a 27° slope the trail ahead drops out of view | The camera's height follows the slope's pitch, it sits 6–7 m back (farther with speed) and looks 8 m ahead along the travel |
| The line is hard to see: one gate shown, 65 m apart, no trail | The tread is drawn 3 cm up as a dirt ribbon (packed in the middle, leaf litter at its foot), in autumn only, and the next three gates show |
| The 5 m terrain's facets kick a bike with 0.1 m of travel | A mountain bike's suspension travel is 0.16 m |

### R4 · Halloween night

**Streets closed to cars.** From 17:45 to 22:30 in autumn, the named streets of Sycamore and Tam Valley, and the residential streets within their areas, are closed:

- Traffic doesn't route onto them or spawn on them. Cars already on them drive off or leave out of sight.
- The parked cars along them are put away (not drawn, not solid) and come back after 22:30.
- **Police blockades** stand at every entry point, where a closed street meets an open one. Each is a police cruiser parked across the lane with its light bar flashing, two sawhorse barricades reading ROAD CLOSED, and an officer standing beside them.
- The sawhorses knock over like any prop. Your own vehicle isn't stopped, and the usual wanted rules apply to what you do inside.
- The closures and blockades are the same on every device and on the server, from the clock.

**A big crowd of real townspeople.** Trick-or-treaters become townspeople (`traffic.people`) with a costume and a group:

- They walk the sidewalks, cross at corners and turn up a front path to a lit door, like a bench visit (go, wait, come back). Dark houses are skipped.
- A group follows its leader, a parent trails a few steps behind, and now and then a child runs ahead.
- They ragdoll, flee and get knocked over like everyone, and in the shared town the server runs them like other townspeople.
- **How many**, in the neighborhood you're in (its area plus 150 m), never both at once:

  | Graphics | Trick-or-treaters | Of them, parents |
  | --- | --- | --- |
  | High and Ultra | 120 | 30 |
  | Medium | 70 | 18 |
  | Low | 36 | 9 |

  The neighborhood's ordinary pedestrians double too, and one adult in three wears a costume. People more than 60 m away animate at a lower rate.
- A few groups walk any street with decorated houses elsewhere in Mill Valley and Tiburon.
- **Variety:** hair, skin and clothes come from each child's seed, and every costume comes in three colorways.
- **Budget:** with a full crowd in view, the reference iPad stays within 2 ms of the same street on a summer evening. If it doesn't, the caps come down.

**At the doors.** When you or a group knock at a lit door, a homeowner opens it and holds out a bowl. About one decorated house in five has a self-serve bowl on the porch instead, with a "Please take one" sign.

**How it's built** (`src/gameplay/halloween-streets.ts`, drawn by `src/engine/halloween-street-actors.ts`):

- The street map is worked out once from the map: the closed streets, each neighborhood's zone, the blockades and the doors. A door counts only if the straight front path from the sidewalk to it is clear of every house, with room for two abreast.
- The cruisers are traffic's own cars, numbered from 1,000,000,000, parked and silent (no siren) with their light bars flashing. The officers are townspeople standing at a post spot.
- The doors and the posts are stand spots added after the benches, in the same order on the server and every device, so a door visit goes over the wire like a bench visit.
- A costume rides in the person's look number, so nothing new goes over the wire. Costumed people share a small set of models: 42 for children, 21 for adults and 8 for parents' hats.
- Children and parents follow the path their leader walked. A child held back from the group by a wall for 3 s goes off on their own as an ordinary walker.
- A car on a one-way street whose only ways on are closed leaves traffic, to come back elsewhere.
- In the shared town, the server runs the crowd at Medium's size.
- The sawhorses fall locally, standing up again once you're out of range.

**The models, remade** to the standard of the people and the trees (lofted, smoothed shapes, not boxes). The props are in `src/world/models/halloween-props.ts`, placed by `housePropPlacements` (`src/gameplay/halloween-decor.ts`) and drawn instanced, one draw per kind of prop (`src/engine/halloween-props.ts`):

- **Where they stand:** each from the door the building draws (`frontDoorWall` in `src/world/building-mesh.ts`, shared with the Halloween doors, so a house's door and its props agree). Every prop faces the street with its own house not in front of it, stands clear of every building and road on fairly level lawn, and is left out where there's no room. Small props are drawn to 50 m (cobwebs) and 85–95 m (gravestones, skeletons), the rest to 150 m. A smashed house's props are down until the next evening.
- **Jack-o'-lanterns:**
  - Two or three by the porch step and on it: an 8-lobe ribbed body with a curled stem, in three sizes.
  - Four carved faces (classic, angry, surprised, goofy), cut as dark insets facing the street (not the house).
  - At night the faces glow from inside, with a flickering candle halo and a pool of light on the ground.
- **Inflatables** face the street:
  - A ghost with a wavy hem and arms out.
  - A pumpkin with ribs and a tilted witch hat.
  - A black cat sitting with its tail curled, and a collar.
  - They're 2–3 m tall, tethered, with a blower, and sway in the wind.
- **Skeletons:** a skull with eye sockets and teeth, a ribcage of rib loops, a pelvis and jointed limbs. One sits on a hay bale beside the porch step (the step is only 15 cm high), or one climbs out of a dirt mound on the lawn (upper body only), never inside a house.
- **Gravestones:** two or three in a row on the lawn, rounded, cross and obelisk shapes with an inset RIP, some leaning, some mossy.
- **Cobwebs:** thin pale fans in the porch roof's corners, with a hanging spider, and a web over a bush on the lawn.
- **Porch lights:** a house with Halloween `lights` also gets a string of orange and purple bulbs along its porch roof's edge, hanging down at the posts (the eaves' strings are `addHalloweenLights`).
- **Depot Plaza**, facing the street on its west side:
  - A stepped hay bale pyramid with twine.
  - A 2 m ribbed prize pumpkin on a pallet with a blue ribbon.
  - Corn stalk bundles at the four posts, a scarecrow and leaf piles.
  - String lights overhead between the posts and lit jack-o'-lanterns along the steps.
- **Costumes**, as the [Costumes](#costumes) table says, each in three colorways (`PersonLook.colorway`, 0–2; `src/world/models/costumes.ts`):
  - The ghost's lofted bell sheet hides the arms.
  - The pumpkin tunic is ribbed, with a carved face.
  - The skeleton's bones run down the arms and legs too.
  - The witch's crooked cone hat has a round brim, over a robe that flares.
  - The cat's tail is a curled tube.
  - The vampire and the superhero wear a folded, lined cape (`capeModel`).
  - A parent out with the kids may wear only the hat (`PersonLook.hatOnly`): the witch's hat or the cat's ears over their own clothes.
- **Candy bags:**
  - The pumpkin bucket is a turned shape with a face and a handle.
  - There's also a pillowcase and a paper bag.

### R5 · The haunted house

Mountain Home Inn's haunted house is rebuilt on the inn's real footprint (about 34 × 35 m) and turned to it. It steps down the hillside's 10 m slope in two levels:

- You go in from Panoramic Highway on the uphill side, go down a stair inside, and come out into the lower yard.
- Its walls are solid (segment contacts, as the corn maze's are) and its floors are walked on (`world.ground` within the footprint).
- On the server the inn's old solid is replaced the same way.

**Outside:**

- A Victorian front with gables and boarded windows, lit from within by a flicker.
- A porch lined with jack-o'-lanterns, and mist spilling from the door.
- A yard with gravestones behind an iron fence.

**Inside**, six rooms on one route, dim but readable, never black. Candles and colored glows light it, and inside the footprint the ambient light is raised to a dim level:

1. **Foyer:** portraits, and the `organ` starts.
2. **Hall of doors:** they creak (`doorCreak`) and one slams.
3. **Dining room:** a witch at a green-lit cauldron (`witchLaugh`).
4. **Library:** a ghost slides out through a wall (`ghostScream`).
5. **Cellar stair:** a strobe.
6. **Crypt:** the giant skeleton pops out and can be knocked over as a real rag doll, and the candy jackpot bowl waits on the back porch.

The scares are figures that appear on their trigger and fade. They and the skeleton replicate through the autumn relay. It's open all autumn day and night, and visiting it from the Activities tab still holds dusk.

**As built** (`src/gameplay/haunted-house.ts`, `src/world/models/haunted.ts`, `src/engine/haunted-actors.ts`):

- **Levels.** The upper floor (foyer, hall, dining room, library) is at 292.45 m. The lower floor (the crypt in the east wing, and the back porch) is at 286.6 m. A 33° stair runs down between the dining room and the library wall, and an outside stair runs from the back porch down to the yard (about 280 m), which you leave by a gate in the south fence.
- **Ceilings.** Inside the footprint, the house answers `world.solid` with an empty contact above each room's ceiling, so the camera stays under it.
- **Scares** fire as you come within about 2.5 m of their spot. A visit ends 12 s after you leave the grounds, and the next visit fires them all again.
  - The portraits' eyes glow red.
  - The hall's end door creaks, then slams.
  - The witch rises behind the cauldron and sinks away.
  - A see-through ghost glides out of the library's north wall.
  - The stair's bare bulb strobes, with the kids' laugh.
  - The skeleton (3.2 m) lunges out of its standing coffin.
- **Knocking down the skeleton.** E or a shot through it knocks it over as a rag doll. Relayed scares use their ids 1–6, and the knock uses 99.
- **Lights.** Seven colored omni lights, plus the strobe, light the rooms within 45 m, except on Low graphics. Inside, the ambient light is raised to at least (0.3, 0.26, 0.3).
- **From far away.** The far view still draws the inn's plain box past the chunk distance. The house itself is drawn within 3 km.
- **The organ.** Until the `organ` recording (R2) is in, the foyer plays `organShort`.

### R6 · The Bolinas farm

- **Visitors:**
  - From 10:00 to sunset, families wander the rows, pick pumpkins and carry them to a small dirt lot of six parked cars. Kids climb on the hay bales.
  - The lot's six cars are real parked cars, there all autumn like the tractor (`lotSpots` in `src/gameplay/farm-visitors.ts`, ids `farm-lot-0`…`5`): E gets you in and you can drive off, or load a pumpkin into the trunk. (They were first drawn as scenery you couldn't get into.)
  - Up to 24 people on High and Ultra, 14 on Medium, 8 on Low.
  - A **farmer** (Farmer Dale) at the stand is the giver for the chunkin' and the haul: E at his counter starts a chunkin' round (it takes you to the cannon), and E beside the empty scale starts the haul. Where his counter, the scale and the stand are all in reach, E takes the nearest ([what E does](08-player-and-carjacking.md#what-e-does)).
- **The hayride:**
  - A second tractor and hay-wagon, driven by a farmhand, loops a 600 m farm track at 3 m/s with visitors on the wagon.
  - It stops at the stand for 20 s, and you can hop on and ride.
  - The parked tractor stays free for you to drive.
- **Pumpkin chunkin'** (the farm's main goal):
  - A farm air cannon (a long barrel on a trailer, with an air tank) stands at the field's edge.
  - A round gives you six pumpkins from a crate at the breech; outside a round, E loads one you carry.
  - You aim with the look (±40° of yaw, 15–60° of elevation) and hold fire to build pressure (20–75 m/s at the muzzle). On a touch screen the button reads **Fire** (not Punch) while you man the cannon.
  - The pumpkin flies with drag and smashes where it lands.
  - Each shot scores its distance from the cannon, plus a bonus for a target hit:
    - Hay-bale rings at 80, 150 and 220 m (+50, +100, +200).
    - An old junk car at 180 m (+300).
    - The scarecrow (+150).
  - Medals for the round's total: bronze 600, silver 1000, gold 1500. Tuned in play: the barrel's drag tops a shot out at about 237 m (at 39°), so six of the longest shots make about 1420 and gold takes at least one target hit. The HUD shows the pressure as a gauge, the muzzle speed, the aim, and where that shot would land, so a careful player can drop one on the junk car. Saved under `pumpkinChunkin`, with an Activities row (leaf icon, autumn only).
  - Smashes of the patch's pumpkins replicate through the autumn relay. The round's six crate pumpkins are your own: they splat only on your device.
- **The haul** stays as a second challenge. A pumpkin counts once it's set on the stand's scale (E beside the scale sets it there) or unloaded from a vehicle within 7.5 m of the stand, not while it's carried past. A weighed pumpkin goes onto the stand's display, clearing the scale.
- **Where it all is** (the open mesa between Mesa Road and the road 450 m north, east of the side road to the west and west of the farm track): the stand stays beside its parking (-13355, -400); the patch runs north of it (6 rows of 20, z -418 to -446); the maze is north of the patch (x -13440 to -13377, z -527 to -464, its gate on the east side); the cannon stands north of that at (-13400, -575) and fires north over open field (targets out to 220 m, the farm track 60 m east of the junk car); the dirt lot is between the stand and Mesa Road; the hayride's loop goes round the patch and the maze.
- **Visitors** stop and tumble as rag dolls when they're hit (shots, punches, a car or a blast), and get up a few seconds later. The hayride stops for anyone in front of it.
- **Riding the hayride:** E beside the wagon while it's stopped (or crawling) puts you on its deck; standing on the deck, it carries you round. Walk off its edge to get down.
- **Pumpkins remade:**
  - Ribbed, turned bodies (8 lobes) with curly stems, in several shapes and varieties: orange field pumpkins, flat red-orange Cinderellas, white Luminas and blue-green Jarrahdales.
  - About 120 in rows among low green vines.
- **The corn maze:**
  - **Bigger:** 21 × 21 cells of 3 m, about 63 m across, from the same seed on every device.
  - **Real-looking stalks:** tapered, with leaf blades and tassels, merged into one draw of at most 60k triangles, and boxes beyond 150 m. Collision is unchanged.
  - **Punch cards:** five numbered stations with hole punches stand in dead ends, one toward each side of the maze. Walking up to one (within 1.5 m) punches your card. A run is finished by punching all five and coming out. The HUD shows the card, and medals go by time with all five: gold 135 s, silver 210 s, bronze 330 s (the shortest round through all five is about 650 m, 86 s at a flat-out run). About 45% of the dead ends open into loops, as a real corn maze has, so the round is not one long corridor.
  - **The middle:** a 3 × 3-cell clearing with a small lookout platform (1.9 m up, with steps) you can stand on. Standing on it isn't jumping over the stalks.
  - **Haunted after dark** (sunset to 23:00):
    - Mist and dim light.
    - Six costumed scarecrow-men and ghouls wait in alcoves. Each lunges with a scream when you pass within 3 m, once per run, and follows a few steps before stopping. Outside a run, they wait for you again once you've left the maze.
    - The mist closes the view to about 28 m while you're in the maze, in a pale cold grey.
    - The same medals apply; a haunted finish adds a "Brave" note.

### R7 · Halloween together

<a id="playing-together"></a>Found in a LAN game the same evening: the host started trick-or-treating and their own sky went to dusk, but the son's stayed at afternoon. His doors stayed dark, so he couldn't trick-or-treat, and he never saw or heard the host's door open. The dusk hold was each device's own, and door knocks weren't shared.

- **One evening for everyone.**
  - In a lobby, starting trick-or-treating (from the Activities tab, or at a first door) or the haunted house sends `{ t: 'dusk', why, where }` to the server (`LobbyClient.sendDusk`). No device holds dusk on its own there. The test is whether the device's clock follows the server's (`skyNow()`), not whether town snapshots are coming in, which can lapse.
  - In an autumn town, out of a match, the server's `Lobby.dusk` checks the clock. If it's outside Halloween's evening (18:12–22:30, `halloweenDusk` in `src/net/town-clock.ts`), it moves the town clock to 18:45 for everyone, and the day goes by from there. A pinned time of day goes back to the cycle.
  - The server's townspeople follow the same clock, so the closures, blockades and crowd come out for everyone.
  - Alone, the clock still holds at dusk for the round, as before.
- **Friends know.** Going trick-or-treating is announced in the chat, in the game and the lobby: "Dad went trick-or-treating in Tam Valley. Dusk falls on the town." (the second sentence only if the clock moved). The haunted house is announced only when it brings dusk.
- **Doors open for everyone.**
  - A knock goes out through the autumn relay as `doorstep`.
  - Every device within 90 m of that door plays it: the bell or knock, the door opening, the homeowner with the bowl, and the call and giggles from the door.
  - The candy and the round stay each player's own: everyone knocks on their own doors and races the same clock.

### Acceptance checks for the refinements

| Check | Pass condition |
| --- | --- |
| R1 (`bolinas`, `autumn`, `mtb`, `town-host`, `halloween` tests) | E at a loaded tractor's driver door gets in; at its deck it loads or unloads. Leaves stay within 15 m of the ground and are gone 40 m up. A trick can't start in the first 0.1 s or when its airtime won't fit; the touch Hop is a tap. A burst pile, a smashed pumpkin and a scare reach another player near as events. The neighborhood reads Tam Valley. |
| R2 (`samples`, `sound-system`) | As the [Sound](#sound) checks say, with every one of the 19 recorded and none left synthesized. |
| R3 (`mtb.test.ts`) | No turn on any smoothed line is tighter than a 30 m radius. Coasting stays at or under 23 m/s on 30°. Braking from 22 m/s on 25° is under 8 m/s within 3 s, with both wheels down. The tread banks at least 15° into every bend of 45 m radius or tighter (away from S-bend flips and crossings), with a normal matching its height. The trail mesh, jumps included, matches `world.ground` within 5 cm on the tread. A scripted rider follows each run from gate to gate at race speed without leaving the line by more than 4 m. |
| R4 (`halloween.test.ts`, `traffic` tests) | Between 17:45 and 22:30 in autumn, no traffic car routes onto or spawns on a closed street, no parked car stands on one, and a blockade stands at every entry point. At other hours and in other seasons, none. The crowd holds its graphics level's count of townspeople with costumes and groups, visiting only lit doors. Every remade model stays within its triangle budget. |
| R5 (`haunted-house.test.ts`, e2e) | The house's walls are solid and its floors walkable from the uphill door through all six rooms to the lower yard, and a flood fill finds no way between rooms but the doorways. The inn's old footprint no longer blocks, in autumn only, on the client and the server. Every scare fires once per visit and again on the next. The knocked skeleton falls and stays inside. The house's meshes stay within budget (shell under 12,000 triangles, rooms under 7,000). |
| R6 (`bolinas.test.ts`, e2e) | The lot's cars are real cars: E beside one gets you in. Visitors and the hayride run only in autumn by day. A chunkin' round of six shots scores distances and target bonuses to a medal. The maze is solvable through all five punch stations. The haunted maze's figures lunge once each per run. |
| R7 (`lobby`, `lobby-protocol`, `town-host` tests; multiplayer e2e) | Anyone going trick-or-treating or to the haunted house in an autumn town at 14:00 (or with the time pinned) brings everyone's clock to 18:45, and it runs on. It's announced with the neighborhood. Nothing moves in summer, during a match, or when it's already evening. The other player can then trick-or-treat too (multiplayer e2e). A friend's knock reaches the other player near the door (`town-host.test.ts`). |

## The audit: existing things in autumn

`Season` gains a value, so every place that compares seasons is checked. There are 35 comparisons in 16 files. Those that test `=== 'summer'` or `!== 'winter'` (9 today) are where autumn could wrongly be treated as winter or as summer. Each gets the right answer for autumn:

| Thing | In autumn |
| --- | --- |
| Snow, ice, skis, skates, snowshoes, the plow, Santa, the sleigh, festive towns, winter holiday lights | None, as in summer |
| Townspeople's clothes | Summer clothes, with a light jacket on about half of them (`townsfolkKey` uses `'autumn-'`) |
| Brush fires | As in summer. Fire season is an idea for later, not part of this spec |
| Glades down the ski runs | Cut on clients and LAN server (`src/net/town-host.ts`), for the bikes (phase 2) |
| The TS-11 Iskra at the airfield | As in summer |
| Winter's sounds & synthesized wind `howl` | Not loaded / off |
| Gear racks out of season | Autumn counts as "out of season" for winter gear |
| Activities tab seasonal rows | Only autumn's seasonal rows show (with the leaf icon); winter's rows stay hidden |

## Decisions

Decided 2026-12-06:

1. **Tree colors** are slightly fun: evergreens stay green, and the deciduous trees and bushes turn a little more often and more richly than in real life, without going cartoonish.
2. **The day** is a late-October day, not the equinox, with warm crisp October afternoon light and canyon night fog.
3. **Weather odds:** summer and winter are unchanged. Autumn is clear 0.30, breezy 0.25, windy 0.20, showers 0.20, stormy 0.05 (`repeats = true`), with Diablo wind gusts on Windy and Stormy days.
4. **The icon** is a plain leaf drawn to match ☀ and ❄, not an emoji, used both on the Season toggle and on autumn's Activities tab rows.
5. **Sound budget:** roughly 0.5–0.8 MB shipped, loaded only in autumn. The user picked the recordings (19 sounds from 21 files, in the table above).
6. **The pumpkin patch** is at Bolinas, with a farm tractor and hay-wagon as autumn's signature vehicle.
7. **The haunted house** is a walk-through structure at Mountain Home Inn (the user offered it or West Point Inn; only Mountain Home Inn is named on the map).
8. **Halloween's neighborhoods** are Sycamore Avenue (La Goma to East Blithedale, with Walnut, Fern and Locust) and Tam Valley, the streets around Kay Park (Linda Way, Jean Street, Ross Drive, Robin Road, Starling Road), the most decorated and crowded from sunset to about 22:00, plus a harvest display in Depot Plaza.
9. **Trick-or-treaters** are children in simple costumes (ghosts, pumpkins and the like) carrying candy bags, built carefully within the modeling and frame budget; player superhero suits also count as costumes.
10. **`trickOrTreat`** is the user's ElevenLabs clip, made on the free plan: attribution required and non-commercial use only, as with the carols under CC BY-NC.
11. **Two changes to every season:** the bicycles play the recorded pedaling, freewheel and dirt skids (`mtbRoll`, `mtbFreewheel`, `mtbSkid`), and the `slime` set gains the slime-impact recording.
12. **Mt. Tam MTB heritage:** Phase 2 includes a Repack / Old Railroad Grade fire-road downhill alongside the three ski-run descents, with gravity downhill speed, bunny hops, dirt/leaf spray and touch trick controls.

## Open questions

None at the moment.

## Acceptance checks

| Check | Pass condition |
| --- | --- |
| Summer and winter unchanged (`seasons.test.ts`, screenshots) | With Season on Summer or Winter, every existing unit test passes unchanged, and the screenshot script's shots match today's pixel for pixel. The only intended changes are the bicycles' recorded sound (`mtbRoll`, `mtbFreewheel`, `mtbSkid`) and the `slime` set's new variant. Their sun, light schedules, weather odds and schedules equal today's values. |
| Autumn's day, light & fog (`seasons.test.ts`, `sky.test.ts`, `fog.test.ts`) | Sunrise 7:28, sunset 18:17, sun 40° at noon; pinned Sunset holds 18:02; windows start coming on around 17:15; late-afternoon sun is warmer than summer's; canyon fog comes only on some nights, from 6:30 pm, with its top at 90–150 m. |
| Autumn's weather (`weather.test.ts`) | Over many seeded days (`repeats = true`), each kind's share of the time is within 0.02 of its odds. Showers rain at 0.35. Diablo gusts fire on Windy/Stormy days. `weatherLabels('autumn')` names Showers. Summer's and winter's schedules draw the same kinds at the same hours as before. |
| Season in the town clock (`town-clock.test.ts`, `client.test.ts`) | `'autumn'` round-trips through the `sky` message. An unknown season from a newer host reads as `'summer'` on the client. |
| Foliage (`autumn.test.ts`) | Redwoods, bays and eucalyptus never turn, and oak trunks stay brown. The share of oaks and bushes that turn is within 5% of the table's, in the wild, in town (`developed`/yards) and within 30 m of creeks. A tree's color is the same on every call and matches across near, chunk-far and `FarView` stand-ins. |
| The ground (`terrain-mesh.test.ts`) | In autumn, golden hill, lawn, park and `developed`/yard colors are drier (less green) than summer's, and forest, marsh, sand and water colors are unchanged. Minimap tiles update when the season switches. |
| Sounds (`samples.test.ts`) | Autumn's sets load only in autumn and release on leaving autumn; Halloween sets lazy-load and release on leaving autumn. Lengths, loops and loudness pass the existing checks (only `doorbell`, `witchLaugh`, `owl` and `ghostScream` under the extended cap). Shipped MP3s stay under 5 MB and masters under 22 MB. |
| Frame time and memory | Autumn costs at most 0.5 ms per frame more than summer on the reference iPad at the same place, and memory grows by no more than its sounds and tiny per-instance oak/bush tint data. |
| Activities tab & saves (`activity-list.test.ts`, `saves.test.ts`) | Autumn rows show only in autumn with the leaf icon (winter rows hidden in autumn). All new bests/medals back up, restore and clear with Start over. Costumes and candy bags round-trip through `sanitizeHero` and `parseLook`. |
| Downhill MTB (`mtb.test.ts`, phase 2) | All four runs (Cascade, West Run, Mayor's Drop, Repack) trace cleanly with glades cut on client and server. Bunny hops, gravity downhill speeds, all four airborne tricks, crooked-landing wipeouts and touch controls pass unit tests. |
| Trick-or-treaters & Halloween (`halloween.test.ts`, phase 3) | On an autumn evening between sunset and 22:00 the neighborhood nearest you holds its graphics level's crowd and no more; at 23:00 it's empty, and in summer and winter there are none. Every child carries a bag and wears a costume, pooled within the model cache budget. About 80% of the neighborhoods' houses are decorated, and about 15% elsewhere. Clicking Go during daylight shifts to dusk/night for the round/haunted house. Mountain Home Inn is walkable inside. |
| Bolinas patch & maze (`bolinas.test.ts`, phase 4) | Pumpkins pick up on foot, load into vehicle/tractor/C-130 cargo slots, and smash. Farm tractor parks in autumn only. Corn maze timed run enforces on-foot play and scores medals. |
| In the browser (`52-autumn.spec.ts`) | Clicking Autumn beside Play turns the season to autumn and saves it; the leaf icon shows. The sun sets at 18:17. A leaf pile bursts when walked or sped past. In a lobby, joiners see the host's autumn. Phase 2–4 activities play through to medals. |
