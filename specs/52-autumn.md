# Autumn

**Status** — Draft, with the user's [decisions](#decisions) of 2026-12-06. Nothing is built yet.

The game gets a third season: **autumn**, a late-October Marin. The hills are dry and straw-colored, the deciduous trees and bushes turn red, orange and yellow, the evenings come early, and rain showers blow through. Autumn brings downhill mountain biking on Mt. Tam's ski runs, Halloween in town and a pumpkin patch at Bolinas.

Autumn follows [the seasons spec](48-seasons.md): a season is a record of data that the game's systems read (`src/gameplay/seasons.ts`), plus whatever is new about it. **Summer and winter stay exactly as they are.**

How autumn looks is tuned by eye: **slightly fun, but not cartoonish**. Evergreens stay green. What turns is about what turns in Marin, with the colors a little richer and a little more common than in real life, to make it pretty.

## Phases

| Phase | What | Check-in shows |
| --- | --- | --- |
| 1 | The Season setting's third choice and its leaf icon, the October day, autumn weather with showers, the dry ground, autumn trees and bushes, falling leaves, leaf piles, the audit of season checks, autumn's sounds | The same viewpoints in summer, autumn and winter; summer and winter screenshots unchanged; iPad memory and frame time |
| 2 | Downhill mountain biking on the ski runs: bikes at the racks, jumps and berms, tricks, medals | Every run ridden to a medal by a scripted rider; a trick of each kind landed |
| 3 | Halloween: the Sycamore and Kay Park neighborhoods decorated and crowded, trick-or-treaters in costumes, costumes for you, your trick-or-treat round, a haunted house | Both neighborhoods at dusk; a full crowd's frame time on the iPad; a trick-or-treat round played through |
| 4 | The Bolinas pumpkin patch and corn maze | The patch and maze from the air and on foot; the challenges played to a medal |

Each phase ends with its unit tests, unchanged summer and winter screenshots, iPad memory and frame time within budget, and its part of `52-autumn.spec.ts`. New activities go on the [Activities tab](46-activities-tab.md#keeping-it-current) in the same change.

## The season

- **The Season toggle** beside Play ([menus](41-menus.md#next-to-play)) gets a third choice, in the year's order: **☀ Summer | Autumn | ❄ Winter**. Autumn's icon is a plain leaf, drawn as a small inline vector shape in the button's text color, so it brightens and dims like ☀ and ❄. It is not the 🍂 emoji, which always draws in full color. With three choices the toggle is wider. The menu still shows every choice in full, so the column beside Play widens, or drops under Play on narrow screens.
- **The setting:** `Season` becomes `'summer' | 'autumn' | 'winter'`. It's saved with the settings, and in multiplayer it's the host's, carried in the town clock (`SkyState`, `LocalSky` and the `sky` message, `src/net/town-clock.ts`).
- **Switching** works as it does for winter: at once, with no reload, behind the brief fade. A season a device doesn't know (from a newer host) reads as summer.
- **Autumn's record** in `seasonRules` gives its day, weather kinds and odds, ground and foliage colors, light schedules, which activities and decorations are in play, and which sounds load.

### The October day

A day around October 25 at 37.9° N, still on daylight saving time:

| | Summer | Autumn | Winter |
| --- | --- | --- | --- |
| Sunrise | 6:00 | 7:28 | 7:20 |
| Sunset | 20:00 | 18:17 | 16:55 |
| Sun at noon | 60° | 40° | 29° |
| Pinned **Sunset** time setting | 19:45 | 18:02 | 16:40 |

The light schedules (`src/gameplay/night-lights.ts`) already follow the season:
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
| Stormy | 0.05 | 16 | 1 | 1 |

- Rain falls a quarter of the time, against 0.15 in summer, but a full storm is rare.
- Showers wet the roads as rain always does (grip follows wetness), but less than a storm.
- **The schedule** is the same kind of seeded schedule as the others (changing every 2–5 game hours, blending over 20 minutes), with autumn's own seed. So summer's and winter's schedules draw exactly as before.
- **The Weather setting** follows the season, as winter's does: **Changing, Clear, Showers, Stormy** in autumn. These are the same setting values as summer's Changing, Clear, Windy and Stormy, relabeled, so saved settings and the `sky` message are unchanged.
- **The wind** blows leaves off the turned trees (below), and on Windy and Stormy days plays the recorded wind bed.
- **Summer's and winter's odds are unchanged** (summer: clear 0.35, breezy 0.30, windy 0.20, stormy 0.15; winter: sunny 0.45, snowy 0.35, stormy 0.20).

## How it looks

### The dry ground

The ground's colors are worked out from its land cover (`groundColor` in `src/world/terrain-mesh.ts`). Autumn gives the covers it changes their own colors:

- **Wild hills:** the golden grass on sunny slopes turns paler and more straw-colored, and spreads a little further into the shady canyons, which keep a duller green.
- **Lawns and parks** fade to a tired yellow-green, with patches of tan.
- **Scrub** turns a dustier olive.
- **Forest floor, marsh, sand, rock and water** stay as they are.

The far ground matches the near ground, so the far hills look dry too.

The colors live in the season record. Switching seasons rewrites the loaded terrain chunks' vertex colors (their shapes don't change), behind the fade.

### Autumn trees and bushes

The trees are the five kinds in `src/world/trees.ts`. Which ones turn:

| Kind | In autumn |
| --- | --- |
| Redwood, bay, eucalyptus | Stay green: they're evergreens |
| Oak | About a third turn russet, gold or tan (Marin's black and valley oaks); the rest stay green (coast live oaks) |
| Bush | About 40% turn: half a poison-oak red, half a rusty tan |
| Trees in town (any oak, bay or bush standing on developed ground or in a yard) | About 60% of oaks and bushes turn, redder and more orange, standing in for planted maples and sweetgums |
| Trees within 30 m of a creek | Oaks and bushes that turn take a clear yellow, standing in for bigleaf maples |

- **Which ones turn, and their color,** comes from a hash of where each one stands, so the same tree is the same color on every device and every visit.
- **Each turned crown has some variety:** a mix of two neighboring hues, with a little green left in some.
- **Drawn by the tree shader.** The crowns' vertex colors are tinted on the GPU by kind and by the hash, as the snow is. There is no new geometry, no textures and no new memory. The far stand-ins (single crowns and pyramids) take the same tint.

### Falling leaves

- Leaves drift down from turned trees near you: a few at a time in calm weather, more in wind, and a flurry in a gust. They use the rain and snow particle system, with their own shape, flutter and colors taken from the tree they fall from.
- They're cosmetic, local to each device, and off on Low graphics.

### Leaf piles

- Raked piles stand in yards and in Mill Valley's and Tiburon's parks.
- Walking, running, riding or driving through one bursts it in a spray of leaves, with a crunch (`leafPile`). It reforms after 5 game minutes. Like everything hittable, it reacts to shots and explosions too.
- In the shared town, a burst pile is replicated.

### Graphics levels

Autumn's tint and dry ground are drawn at every level. Falling leaves are off on Low. Autumn never costs more than 0.5 ms per frame on the reference iPad over summer at the same place.

## Sound

Autumn's recordings **load only in autumn** and are let go when it ends, using the loading that winter built (`SoundSystem.setSeason`). Summer and winter decode exactly what they do now. The Halloween sounds load only the first time a Halloween scene is near (dusk in town, or the haunted house), as the carols do, since together they're the largest part.

The user picked the recordings by ear (2026-12-06). They're cut into masters by `scripts/build-sounds.mjs`, credited in `public/ASSET_CREDITS.md`, and the Pixabay and CC BY ones are listed among LICENSE's exceptions. Full source files aren't kept in the repo.

| Sound | Kind | Phase | Source | Cut |
| --- | --- | --- | --- | --- |
| `stepLeaves` | One-shot set | 1 | Pixabay "leaves" (14478) and Freesound 867127 (Diim_1, CC0) | The strongest separate crunches, about 0.4 s × 6. Played for footsteps on grass and dirt under turned trees, and in parks and yards |
| `stepLeavesRun` | One-shot set | 1 | Pixabay "walking through leaves" (44621) | Running strides, × 4 |
| `leafPile` | One-shot | 1 | Freesound 106130 (j1987, CC0) | The whole 1.2 s hit |
| `windAutumn` | Ambience loop | 1 | Pixabay "wind blowing sfx 01" (423673) | A seamless 12 s loop, mixed in by wind speed (Windy and Stormy) |
| `crow` | One-shot set | 1 | Pixabay "crow sound effect HD" (336784) | Separate caws × 4; crows call from the trees by day |
| `owl` | One-shot | 1 | Pixabay "owl hooting" (223549) | One hoot phrase; at night in the woods |
| `mtbRoll` | Loop, every season | 2 | Freesound 636542 (L.Finck, CC0) and Pixabay "bicycle forward movement" (31186) | 4–6 s of knobby tires rolling, sped up with speed |
| `mtbFreewheel` | Loop, every season | 2 | Pixabay "bicycle wheel spinning" (49716) | From its steady middle, sped up with the wheel |
| `mtbSkid` | One-shot set | 2 | Freesound 524276 (Garuda1982, CC0) | Skids on dirt × 3 |
| `knock` | One-shot | 3 | Pixabay "intense door knocking" (637240) | Trimmed under 2 s |
| `doorbell` | One-shot | 3 | Pixabay "doorbell" (223669) | The two-tone chime |
| `doorCreak` | One-shot | 3 | Pixabay "creaking door 03" (487855) | The haunted house's doors |
| Door opening, closing | — | 3 | Pixabay "opening door" (450444); closing uses the game's `doorClose` | |
| `trickOrTreat` | One-shot | 3 | A small group of children calling it out, generated by the user with ElevenLabs (`A_small_group_of_six_#2`) | The whole 1.2 s. Called by trick-or-treaters at a door and by you. Made on ElevenLabs' free plan: credited to ElevenLabs (elevenlabs.io), non-commercial use only, and listed among LICENSE's exceptions like the CC BY-NC carols |
| `kidsPlaying` | Ambience loop | 3 | Freesound 417551 "Kids_playing_school" (rui_aires, CC0) | A seamless 12 s loop of distant chatter and shouts, faded in by how many trick-or-treaters are near you |
| `kidsLaugh` | One-shot set | 3 | Pixabay "children giggling, kids laughing HD" (378111) | Separate giggles × 4, under 2 s each. A group laughs now and then, and when a door opens |
| `witchLaugh` | One-shot | 3 | Pixabay "evil witch laugh" (140135) | |
| `ghostScream` | One-shot | 3 | Pixabay "scream horror sfx" (490916) | The ghostly echo part, about 5 s |
| `organ` | Song | 3 | Pixabay "Bach Toccata and Fugue in D minor" (250589) | Only the opening, about 15 s, easing out |
| `organShort` | One-shot | 3 | Freesound 145421 "Haunted Organ 1" (Soughtaftersounds, **CC BY 3.0**) | Credit required |
| `smash` | One-shot | 4 | Pixabay "slime impact" (352473) | A pumpkin smashing. It also joins the existing `slime` set as a variant in every season (the user's choice) |

**Lengths and limits:** one-shots are capped at 2 s in `samples.test.ts`. The doorbell, witch laugh, trick-or-treat call, owl and ghost scream run 3–5 s, so they go under a longer cap, as the dinosaurs' 3.5 s and the propellers' 5 s do.

**Budget:**
- About 95 s of sound in all: roughly 0.75 MB of shipped MP3s and 4.2 MB of masters. Today they're 3.64 MB of a 4 MB cap and 17.0 MB of an 18 MB cap, so the caps rise to **5 MB** and **22 MB**.
- Decoded on the iPad, a second of sound takes about 190 KB. Autumn's own sounds (about 30 s) cost about 6 MB while it's autumn. Halloween's (about 50 s) cost about 10 MB more once loaded. The bicycles' recordings (about 10 s) load in every season, about 2 MB.

## Downhill mountain biking *(phase 2)*

- **The runs:** Birch's three ski runs on Mt. Tam (the West Run, the Cascade Run and Mayor's Drop), with their glades cut as in winter so the woods are thinned beside them. Mayor's Drop is only about 100 m, so it may become a short jump line rather than a timed run.
- **Bikes:** mountain bikes stand at the ski racks at the launches, taken with E as skis are. They're the game's existing mountain bike, with its physics on dirt.
- **On each run:** built features along the line, made of the terrain and props:
  - tabletops and step-downs (jumps)
  - berms on the switchbacks
  - a few drops and rollers
- **Tricks in the air,** scored by airtime and rotation:
  - a 360
  - a tabletop (the bike laid flat)
  - a tail whip
  - a backflip on the biggest jumps
  
  Landing crooked wipes you out, a tumble as on skis.
- **Medals** come from a run's time with trick points taken off it, like the ski challenges. Each run gets a row on the Activities tab, which says "Autumn" out of season.
- **Sounds:** `mtbRoll`, `mtbFreewheel` and `mtbSkid`. The recorded pedaling and freewheel replace the bicycles' synthesized sound in **every season**, so they load with the game rather than with autumn (the user's choice; a deliberate change to summer).

Controls, trick inputs and the features' exact places are settled at this phase's start.

## Halloween *(phase 3)*

The season is one representative late-October day, so **every autumn evening is Halloween night**: from sunset (18:17) to about 22:00 the trick-or-treat neighborhoods fill up, and they thin out by 22:30.

### The trick-or-treat neighborhoods

Two Mill Valley neighborhoods, the user's picks (2026-12-06), all on the map:

| Neighborhood | Streets | Around |
| --- | --- | --- |
| **Sycamore** | Sycamore Avenue from La Goma Street to East Blithedale Avenue, and the streets around it: Walnut Avenue, Fern Avenue, Locust Avenue | (1150, 800) |
| **Kay Park** | The streets around Kay Park: Linda Way, Jean Street, Ross Drive, Robin Road, Starling Road | Kay Park, (1532, 3180) |

Each neighborhood's area is the houses within 40 m of its streets, measured from the map when this phase starts.

- **Decorated heavily.** About 80% of the houses there are decorated, against about 15% elsewhere in Mill Valley and Tiburon. Each decorated house gets two or three of these, picked by hashing where it stands:
  - jack-o'-lanterns on the porch and steps, lit at dusk (each candle glows, through the holiday-lights pipeline)
  - orange string lights along the eaves, some with purple (each bulb glows, like winter's)
  - an inflatable in the yard: a ghost, a pumpkin or a black cat, swaying in the wind
  - a skeleton sitting on the porch or climbing out of the lawn
  - foam gravestones in the yard
  - cobwebs on the porch and in the bushes
- **Crowded.** From sunset to about 22:00, trick-or-treaters walk the sidewalks and front paths (below). The rest of town keeps its usual pedestrians.
- **Elsewhere:** a few decorated houses on every street in Mill Valley and Tiburon, and decorations downtown (string lights and jack-o'-lanterns on the shops).
- **Smashable,** like everything: jack-o'-lanterns break, inflatables deflate and skeletons fall apart, and they're all back the next evening.

### Trick-or-treaters

Children in simple costumes go door to door in small groups, with a parent following.

- **Who:** groups of 2–4 children (the game's existing 1.2–1.4 m children), each with a costume and a candy bag, and one adult a few steps behind. About one group in six is older kids on their own. The parents wear their everyday clothes, and one in five wears a witch hat or cat ears.
- **What they do:** they walk the sidewalk, turn up a front path to a decorated door, wait there a few seconds while one knocks or rings (the `knock` and `doorbell` sounds within 25 m), then walk on to the next lit house. They skip dark houses. Now and then a child runs ahead, or the group stops to point at an inflatable.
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

- **Candy bags:** each child carries one in a hand, held as the winter crowds hold their cups. There are three kinds: an orange plastic pumpkin bucket (a short cylinder with a handle), a pillowcase, or a paper bag. A bag is about 30 triangles.
- **Budget:** a costumed child is at most about 600 triangles more than a plain one, and the costumes add about 0.2 MB of mesh memory at the High crowd. Their frame time counts in the [frame-time check](#acceptance-checks): with a full crowd in view, the reference iPad stays within 1 ms of the same street on a summer evening. If it doesn't, the crowd's caps come down before the costumes get simpler.
- **For you:** the same costumes go in the character creator, wearable in any season, along with a candy bag to carry.

### More of Halloween

- **Your trick-or-treat round:** with a costume and a bag, you go door to door through one of the two neighborhoods. At each lit door you knock or ring (`knock`, `doorbell`) and call out (`trickOrTreat`). Candy comes out, more at the most-decorated houses. You score the candy you collect against the clock, with medals. A row on the Activities tab says "Autumn" out of season.
- **A haunted house** at **Mountain Home Inn** (about −2524, −395) on Panoramic Highway, dark in Tam's woods but reachable by car. You walk through it, with the organ playing, creaking doors, a cackling witch and a ghostly scream. Winter's snowshoe rack stands there too, but the two never share a season.
- **Spooky nights:** autumn nights get a thicker ground fog in the canyons, crows by day, and owls by night.

## The Bolinas pumpkin patch *(phase 4)*

- **A pumpkin patch** on farmland at Bolinas: rows of pumpkins of every size, hay bales, a farm stand and a scarecrow. Pumpkins can be hit and smashed (`smash`), and they knock over like everything else.
- **The haul:** carry or drive the biggest pumpkins you can find back to the farm stand against the clock, scored by their weight.
- **A corn maze** beside it, with a timed run to its middle and out.

The exact place is picked from the map at this phase's start.

## The audit: existing things in autumn

`Season` gains a value, so every place that compares seasons is checked. There are 35 comparisons in 16 files. Those that test `=== 'summer'` or `!== 'winter'` (9 today) are where autumn could wrongly be treated as winter or as summer. Each gets the right answer for autumn:

| Thing | In autumn |
| --- | --- |
| Snow, ice, skis, skates, snowshoes, the plow, Santa, the sleigh, festive towns, holiday lights | None, as in summer |
| Townspeople's clothes | Summer clothes, with a light jacket on about half of them |
| Brush fires | As in summer. Fire season is an idea for later, not part of this spec |
| Glades down the ski runs | Cut, for the bikes (phase 2) |
| The A-37B at the airfield | As in summer |
| Winter's sounds | Not loaded |
| Gear racks out of season | Autumn counts as "out of season" for winter gear |

## Decisions

Decided 2026-12-06:

1. **Tree colors** are slightly fun: evergreens stay green, and the deciduous trees and bushes turn a little more often and more richly than in real life, without going cartoonish.
2. **The day** is a late-October day, not the equinox.
3. **Weather odds:** summer and winter are unchanged. Autumn is clear 0.30, breezy 0.25, windy 0.20, showers 0.20, stormy 0.05.
4. **The icon** is a plain leaf drawn to match ☀ and ❄, not an emoji.
5. **Sound budget:** roughly 0.5–0.8 MB shipped, loaded only in autumn. The user picked the recordings (19 sounds from 21 files, in the table above).
6. **The pumpkin patch** is at Bolinas.
7. **The haunted house** is at Mountain Home Inn (the user offered it or West Point Inn; only Mountain Home Inn is named on the map).
8. **Halloween's neighborhoods** are Sycamore Avenue (La Goma to East Blithedale, with Walnut, Fern and Locust) and the streets around Kay Park (Linda Way, Jean Street, Ross Drive, Robin Road, Starling Road), the most decorated and crowded from sunset to about 22:00.
9. **Trick-or-treaters** are children in simple costumes (ghosts, pumpkins and the like) carrying candy bags, built carefully within the modeling and frame budget.
10. **`trickOrTreat`** is the user's ElevenLabs clip, made on the free plan: attribution required and non-commercial use only, as with the carols under CC BY-NC.
11. **Two changes to every season:** the bicycles play the recorded pedaling and freewheel, and the `slime` set gains the slime-impact recording.

## Open questions

None at the moment.

## Acceptance checks

| Check | Pass condition |
| --- | --- |
| Summer and winter unchanged (`seasons.test.ts`, screenshots) | With Season on Summer or Winter, every existing unit test passes unchanged, and the screenshot script's shots match today's pixel for pixel. The only intended changes are the bicycles' recorded sound and the `slime` set's new variant. Their sun, light schedules, weather odds and schedules equal today's values. |
| Autumn's day (`seasons.test.ts`) | Sunrise 7:28, sunset 18:17, sun 40° at noon; pinned Sunset holds 18:02; windows start coming on around 17:15. |
| Autumn's weather (`weather.test.ts`) | Over many seeded days, each kind's share of the time is within 0.02 of its odds. Showers rain at 0.35. Summer's and winter's schedules draw the same kinds at the same hours as before. |
| Season in the town clock (`town-clock.test.ts`) | `'autumn'` round-trips through the `sky` message. An unknown season reads as summer. |
| Foliage (`autumn.test.ts`) | Redwoods, bays and eucalyptus never turn. The share of oaks and bushes that turn is within 5% of the table's, in the wild and in town. A tree's color is the same on every call. |
| The ground (`terrain-mesh.test.ts`) | In autumn, golden hill and lawn colors are drier (less green) than summer's, and forest, marsh, sand and water colors are unchanged. |
| Sounds (`samples.test.ts`) | Autumn's sets load only in autumn. Lengths, loops and loudness pass the existing checks. Shipped MP3s stay under 5 MB and masters under 22 MB. |
| Frame time and memory | Autumn costs at most 0.5 ms per frame more than summer on the reference iPad at the same place, and memory grows by no more than its sounds. |
| Trick-or-treaters (`halloween.test.ts`) | On an autumn evening between sunset and 22:00 the neighborhood nearest you holds its graphics level's crowd and no more; at 23:00 it's empty, and in summer and winter there are none. Every child carries a bag and wears a costume. A costume's look is the same from the same seed. About 80% of the neighborhoods' houses are decorated, and about 15% elsewhere. |
| In the browser (`52-autumn.spec.ts`) | Clicking Autumn beside Play turns the season to autumn and saves it; the leaf icon shows. The sun sets at 18:17. A leaf pile bursts when walked through. In a lobby, joiners see the host's autumn. |
