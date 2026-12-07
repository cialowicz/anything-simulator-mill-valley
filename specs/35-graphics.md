# Graphics: light, haze and little effects

**Status** — Approved and implemented

The low-poly town gets a finish: richer color and softly shaded corners on High, a blue haze over the far hills, longer shadows, and small touches that make driving feel physical: skid marks, dust, grass and mud flung off the wheels by the weather, wet streets in the rain and spray off the water. Frame rate on the iPads comes first, so the costly parts are High-only. See [day and night](12-day-and-night.md) for the night lights and the sky.

## By graphics level

| Level | Color | Bloom | Ambient occlusion | Shadows | Headlight shadows | Smoothed edges | Surface detail |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Low | As painted | Off | Off | Off | Off | The canvas's own | Off |
| Medium | As painted | Off | Off | 1024, 75 m, 2 cascades (as before) | 512 | The canvas's own | Off |
| High | Graded | Off | On | 2048, 200 m, 3 cascades | 2048 | None | On |
| Ultra | As High | On, stronger at night | As High | As High | As High | 4× multisampling in its pass | As High |

- **No film curve.** Colors go to the screen as painted. A tone-mapping curve was tried, but its toe crushed the dark night scene to black.
- **Grading (High).** 10% more color. Contrast stays as it is: raising it pivots on mid-gray and crushed the dark night to black.
- **Smoothed edges (Ultra).** High and Ultra draw through their own pass (for ambient occlusion and grading), which doesn't get the canvas's own anti-aliasing. Ultra's pass multisamples 4×; High's doesn't smooth at all. Any multisampling, 2× too, keeps the pass from reading the scene's own depth, so ambient occlusion has to draw every solid thing a second time first: on High that was about 2,400 more draw calls and 4 ms of the processor's frame, while 2× saved only 0.2–0.6 ms of the graphics card's over 4× ([the performance findings](../docs/performance-findings-2026-12-04.md)).
- **Bloom (Ultra).** Bright things spill light around them: lamps, lit windows, headlights, signals and the moon at night, and the sun's glints by day. Bloom is stronger at night than by day. Its blur costs 2–3 ms of the graphics card's frame at any hour ([the performance findings](../docs/performance-findings-2026-12-04.md)), so only Ultra has it; elsewhere lamps, windows and headlights glow by their own brightness and halos.
- **Ambient occlusion (High).** Corners, the bases of walls and the ground under cars and trees darken softly.
- **Halos (all levels).** Lamps and signals also wear simple halos drawn in geometry, so they glow on Low and Medium too.

## Surface detail

On High and Ultra the shader works fine detail into the painted colors of the ground, the roads and the buildings close by, so they read as grass, asphalt, siding and shingles rather than flat paint. It is drawn from each spot's place in the world, not from pictures: there are still no image textures and nothing is added to the models. Low and Medium draw exactly as before.

- **Cheap on the GPU.** The noise behind every pattern is worked out once, as the game starts, into a 512 × 512 texture of one byte a texel (256 KB, made in code, tiling seamlessly, 128 noise cells across), and each layer of a pattern is one filtered lookup in it. Working the noise out for every pixel instead (four hashes a layer, up to six layers on a road) cost the M1's frame rate dearly on High. Only the siding's boards and the shingles' tabs still hash, once a pixel. The [snow](48-seasons.md#how-it-looks) reads the same texture for its patches and tire tracks, so it's bound at every level.

- **Only shading.** Detail brightens or darkens a spot's painted color a little (and tints the ground a touch); it never changes a shape, the lighting or the depth. Averaged over the town each surface keeps its painted color, so its look from afar is unchanged: where a pattern darkens some spots (siding lines, sealed patches, worn paint) it lightens the rest by as much.
- **No shimmer.** Each pattern fades out as a pixel grows to cover a sizeable share of its finest step (from a quarter to a half), so fine grain shows close by and smooths away with distance instead of crawling as the camera moves. Broad patterns carry on farther than fine ones.
- **The ground.** Two broad blotches, about 9 m and 3 m across, lighten and darken it (mostly within 5%, at most 20%), leaning a little greener where lighter and a little more golden where darker, so the hills aren't one even color. A fine grain about 35 cm across, up to 8%, shows underfoot.
- **Asphalt.** On the roads' gray (asphalt, runways, service roads and concrete; the less gray a road surface, the less of it): grit 2.5 cm across (up to 6%) and stones 8 cm across (up to 5%); broad wear about 12 m across, up to 12%; and darker sealed patches here and there, about 4 m across and 12% darker, with soft edges. Dirt roads, trails, pitches and park grass get the ground's blotches and grain. Pools and creeks get none.
- **Road paint.** Lines and dashes are worn: darker specks about 15 cm across, up to 18%, over some of the paint.
- **Walls.** Only on the wall itself (decal layer 0), not on trim, windows, doors, shutters, signs or the foundation band. Houses, sheds, garages and houseboats have lap siding: a board every 20 cm up the wall, with a thin darker shadow line under each board, and each board a touch lighter or darker than the next. Shops, offices and the rest have stucco: a fine grain about 8 cm across (up to 5%) and broad weathering about 3 m across (up to 8%).
- **Roofs.** Pitched roofs have shingles: courses 33 cm apart measured along the slope, each with a darker line along its lower edge, cut into tabs 90 cm wide, staggered by half a tab every other course, each tab a little lighter or darker than its neighbors. Flat roofs have gravel: a speckle about 10 cm across.
- **Under snow.** Snow lies over the detail as it lies over the paint; where it's thin the detail shows through in its gaps.
- **Not yet.** Trees, vehicles, people, props and the far view are drawn as before.


## Sun shadows

The sun's shadow camera fits its depth to the bounds of whatever casts into it, so every mesh that casts shadows keeps to its own neighborhood: things far apart are never one mesh. (The airfields', docks' and lookouts' buildings were one, spanning the map, and nothing near the ground cast a shadow anywhere.) They are cut into 500 m squares.

## Ground shadows

Low has no shadow map, so without something else everything would seem to float. There, a soft dark oval lies on the ground under you on foot, the townspeople, the story's people and the job givers, NPC cars, the vehicles you can drive (not boats), animals, monsters and horses: the nearest 64 within 70 m. Each is a little bigger than the thing's outline, along its heading, darkest in the middle (the ground's brightness times 0.42) and fading to nothing at its rim. It lies along the ground's slope, on a deck or a dock where there is one, and fades as the thing rises off the ground, gone 4 m up. They are all one mesh with a fixed buffer, multiplied onto whatever is there, on the ground's decal layer so they never flicker into the road. Medium and higher draw real shadows instead, and none of these.

## Distance haze

- Far terrain and buildings fade toward a hazy sky blue, more the farther away, so ridges stand in layers. By day the haze is bluer than the horizon color; at dusk and night it matches the sky. The marine layer and storms still close in as before.
- **The horizon fades** into the sky rather than meeting it in a hard line: a band low on the sky dome in the fog's color, opaque from below the horizon to just above it (where the fogged sea meets the sky from any height) and eased out by 24° up. It always shows at least 45%, more in haze (0.6 × haze) and with rain or snow falling (0.5 × how hard), at most 95% (`skyHazeStrength` in `src/gameplay/graphics.ts`). Its foot, from below the horizon to just above it, is always solid, easing out over the next 6°: from the air the fogged land and sea end below the horizon, where the camera stops drawing, and at the band's own strength the sky showed through above that edge in a hard line. Under water it's off.
- **The sky dome is the backdrop.** It's drawn in the sky layer, after the land, and leaves no depth, so nothing in front of it can lose to it. On Ultra it sits 38 km out, where a depth step is about 300 m. Writing depth, it beat the haze band 1.5% in front of it in scattered places, and the darker dome showed through the haze as grey shards that flickered as you looked around (Mt. Tam, winter sunset, in snow).
- **Far water fogs like the land.** On High the camera frame encodes the frame for the screen after the water has already encoded itself, so the water aims its fog lower there to come out the scene's fog color; and fully fogged water is opaque. Before, patches of far water (where no seabed is drawn under them) showed as bright white shapes in the fog. The water's own colors were tuned by eye as they come out on High and are unchanged.

## Ultra: everything in view

Ultra draws the whole map out to the horizon, for computers with a graphics card to spare. Near you it is High with bloom and smoothed edges, and the town around you is built 1.5 times as far out: roads and simple buildings to 5.4 km, trees to 2.85 km, full buildings to 1.35 km and the finest terrain to 975 m. Twice as far cost twice the graphics card's frame and 3.2 GB of its memory; 1.5 times costs about 1–3 ms and 600 MB. Past those radii a far view takes over, drawn cheaply enough to cover the whole map:

- **Out to 40 km.** The camera draws to 40 km; the map's diagonal is 36 km, so from Mt. Tam or the air you see all of it. On the ground the haze fades everything out by 16 km, and from 600 m up by 38 km. The sky, the stars, the moon and the ring below the horizon move out with it, so nothing on the map hides behind them.
- **Roads painted on the far ground.** Beyond the roads built around you, the ground has the roads painted on it, 5 m to a texel, in their own colors: asphalt, dirt and trails, and the runways. Bridges aren't painted on the ground under them. The ground keeps its own colors everywhere else.
- **Every building.** Every building on the map is drawn in its simple shape, merged into blocks 2.56 km across, with its windows lit at night as in town. Within the town's 5.4 km, where the town's own buildings stand, the far blocks don't draw.
- **Every tree.** Every tree is drawn as a three-sided pyramid the height, width and color of its kind's far crown, many to a draw in blocks 5.12 km across. Bushes are left out. Within the 2.85 km where the town's own trees stand, the pyramids don't draw. A block is redrawn when a tree in it falls or stands again.
- **Built as you play.** The far view is built after the town around you, nearest block first and one block a frame, so arriving is no slower. Leaving Ultra lets it all go.
- **The sea reaches across the map.** On every level, the flat water out past the waves covers the whole map and runs on past its edges, so the sea off Bolinas, the air base and the east side of Richardson Bay is water, not bare seabed. (It used to cover only the middle 18 km, from before the map grew.)

## Headlights

- **Your car's beam casts shadows (Medium and High).** The real headlight beam of the car or motorcycle you drive at night casts shadows: people, animals, trees, signs, posts and parked cars throw long shadows down the road ahead and onto walls, swinging as you turn. Its shadow map is 512 on Medium and 2048 on High; on Low the beam still lights the road but casts no shadows.
- **Your beam reaches far and fades like real light (all levels).** It lights the road about 90 m ahead, bright close in and thinning out with the square of the distance, rather than fading evenly and stopping at 45 m.
- **Everyone else's headlights light the road (all levels).** Every other car and motorcycle with its lights on at night (traffic, police, other players, and cars being driven) throws a soft, warm pool of light on the road ahead of it, brightest a few meters out and fading to nothing about 18 m ahead and at the sides. These pools are drawn, not lit, so they cast no shadows and cost almost nothing. Parked cars throw none.
- **Lamps glow from afar (all levels).** At night every car's and motorcycle's headlights wear a soft white halo and its taillights a red one, like the aircraft lights, and they aren't faded by the haze, so traffic shows as moving lights across town.
- Only one shadowed light exists at a time, so the cost stays the same however much traffic there is.
- **Brake lamps (all levels, day and night).** Every car, motorcycle and military vehicle has brake lamps over its taillights, a little bigger and brighter. They light while its driver brakes (S or Space, or easing into reverse while still rolling forward), and while it stands with someone at the wheel, as a driver holds the brake. For traffic and other players, whose pedals this screen can't see, they light while the vehicle slows at 1.5 m/s² or more, and while it waits. They stay lit 0.3 s after the last reason, so they don't flicker between updates. Parked cars, burnt-out shells and bicycles have none lit.

## Skid marks

- A car or motorcycle wheel on pavement whose tire squeals (sliding past its grip, or locked under hard braking) and slides over the road faster than 2.5 m/s lays a dark rubber mark under it.
- Marks are strips the tire's width, laid down every 0.3 m, darker the harder the slide. They stay for 40 s and fade over their last 10 s. At most 600 segments are kept; the oldest go first.
- Marks follow the ground and are drawn over the road without flickering.

## Wheel debris

What a wheel throws depends on the ground and the weather (`wheelDebris` in `src/gameplay/graphics.ts`), from each rear (driven-looking) wheel of a car and both wheels of a bike, faster than 4 m/s and more the faster it goes:

| Weather | Pavement | Dirt, sand | Grass | Mud |
| --- | --- | --- | --- | --- |
| Clear | — | tan dust; a few pebbles | grass clippings | dry dust and clods |
| Breezy, windy | — | dust, streaming downwind; pebbles | clippings, blown downwind | dust and clods, blown downwind |
| Stormy (wet) | a mist of road spray off the tires | no dust: mud clods and spray | wet clumps of grass and mud | mud clods, thick and fast |

- Dust and spray are puffs that grow and fade (dust over 1.5 s, road spray over 0.7 s; at most 120 dust and 100 road-spray puffs). Wind carries them: they drift toward the wind's speed and direction, a third of it for dust and half for spray.
- Pebbles, clippings and clods are small solid bits flung up and back off the tire that arc under gravity, land and fade over 0.4 s. At most 160 bits at once. Clods are dark brown, wetter clods darker; clippings green.
- How wet it is (see below) blends dry into wet: dust thins out as the ground wets (none past half wet), spray and clods grow with it.

## Wet roads

- In rain the roads darken by up to 35% and get glossy, by how hard it's raining: they soak up rain over about 5 seconds and dry over about 30 seconds after it stops.

## Spray

- A boat, or a seaplane or a car in the water, moving faster than 3 m/s on the surface throws white spray from its bow or floats, more the faster it goes. Puffs fade over 0.8 s.

## Memory

The iPads and iPhones set the budget. An iPad mini 6 has 4 GB, and Safari closes a tab that uses much more than about 1.5 GB, so the town is built to keep only one copy of anything big. An iPhone 15 Pro (8 GB) gives a Safari page **2 GiB** (its crash report, 6 December 2026: the page was closed for `per-process-limit` at exactly 2,048 MB), and that counts the page's graphics memory as well, about 400 MB on Medium and 250 MB on Low. A page that goes over even for a moment is closed and reloaded, until Safari gives up with "A problem repeatedly occurred". So the game keeps both what it holds and its loading peak well under 2 GiB, graphics included.

- **Loading builds the town in small steps.** Before Play, the town around where you start is built a few chunks at a time, and the page gets a breath between each batch, so what building a chunk throws away (gigabytes, all told) is collected as it goes rather than piling up. In one go it took the page about 1 GB higher (measured in Safari's engine on a Mac, 2026-12-05). The town is built around the place you start at, the saved **Start at** place if there is one ([where you start](13-navigation.md#where-you-start)), not around downtown first and again there.
- **So does fast travel.** Jumping to a place (Travel, the Activities tab's buttons, Start at) moves you at once, then builds the town there the same way, while the menu stays up with **Play** or **Resume** disabled and [the loading card](41-menus.md#loading) in the middle of the screen saying **Building the town…**, its bar filling as it builds. Once it's built, traffic and animals come in around you and the game goes on, as before. Picking another place before it's done builds around that one instead: the first stops where it is. The picture behind the menu stands still while it builds: drawing a frame between each batch made a trip on Ultra take more than twice as long (24 s against 12, and 9 s built at once, which froze the page meanwhile). Built at once, a trip to Tiburon at Medium sampled as high as 1.76 GB, about 2.16 GB with graphics, over an iPhone's 2 GiB (Safari's engine on a Mac, 6 December 2026, six trips: medians of 1.75–2.0 GB with graphics). In steps the same trips stay within about 300 MB of what the page settles to, about 1.4 GB with graphics, and take 3–4 s instead of 2 on a busy Mac.
- **Checked in Safari's engine.** `npm run memory` builds the game, loads it three times at Medium in Playwright's WebKit as an iPhone on a Mac, and reads each load's peak physical footprint (macOS keeps the exact peak, so no short spike is missed), what it settles to, and the graphics memory the engine has uploaded. On a Mac the graphics memory sits in another process, so it's added to stand in for the iPhone, which counts it against the page. It fails if the median peak is over 2.1 GB, or the median settled size with the graphics memory over 1.6 GB. On 6 December 2026: a peak of about 1.8 GB and 1.0 GB settled plus 0.4 GB of graphics; before that day's fix, 1.4–1.9 GB settled, and before 5 December peaks of 3.3 GB. The numbers aren't an iPhone's own: to see those, use Safari's Web Inspector on the phone (Develop menu, Timelines, Memory), or the phone's crash report (Settings › Privacy & Security › Analytics & Improvements › Analytics Data › JetsamEvent).
- **Checked in the browser tests too.** Chrome's engine holds memory differently from Safari's, so its peaks say little, but what the game keeps alive is the same in both: after loading at Medium and a full garbage collection, the game's JavaScript keeps under 400 MB (about 280 MB on 6 December 2026, 660 MB with the lights' leak).
- **The activities' map is worked out once.** Where the activities happen (the time trials, the photo spots and the rest) is found once while loading and used both to keep parked cars clear of the trials' starts and for the activities themselves.

- **Scenery lives on the graphics chip only.** Once a chunk's terrain, roads, buildings, street furniture, parked cars, tree positions and its switched lights (windows, porch and holiday lights) are uploaded, the engine's own copy in ordinary memory is freed, and nothing keeps what they were built from. The lights' build data was kept alive by mistake from 25 November to 6 December 2026, by a listener that shared the scope it was built in: about 370 MB at Medium, more after holiday lights came on 1 December, enough to put an iPhone over its 2 GiB. Shared models (a tree, a car, a person) keep theirs, since they're small and reused.
- **A graphics reset rebuilds the scenery.** Safari can reset the graphics while the iPad is asleep or the game is in the background. The engine restores what it kept a copy of, and the town then rebuilds every chunk around you from the map, as it does when you arrive somewhere new. The water's depth map is rebuilt from the terrain the same way, so it too keeps no copy. A challenge under way (its landing target keeps no copy either) is drawn afresh on the next frame.
- **A chunk on a line settles.** A chunk's ground goes finer (5 m, 10 m, 40 m cells) as soon as it's inside a line, and its parked cars to full models, but they go coarser again only once it's 60 m past the line (`src/engine/chunk-levels.ts`), as roads, buildings and trees already did. Without that, a trip on Ultra never finished: it builds around where you land and each frame around the camera, a few meters off, and a chunk 976 m away, on Ultra's 975 m line for 5 m ground, was switched one way and back by each, forever.
- **Little work each frame for things that don't change.** The town's chunks are looked at nearest first, so each frame's bit of building goes where it shows most, but that order is sorted again only once the camera has moved 40 m, not every frame (each chunk's own distance, for its level of detail, is still worked out every frame). Each frame looks only at the chunks within reach of anything that changes with distance: the farthest point where detail, homes or trees are built or let go (3.9 km on High), plus a chunk's half-diagonal and the 40 m the camera may move between sorts. That is a few hundred chunks rather than all ~5,950. Every chunk gets its terrain once, at 40 m detail, so the ground still reaches the edge of the view. A chunk left outside the reach still holding anything finer (after fast travel, a graphics reset or a change of graphics level) keeps being looked at until it has let go of it. The far view's painted ground is fitted to a chunk whenever that chunk is looked at, and to every chunk when the far view's ground changes. The overlay over the game (the hurt flash, binoculars, crosshairs and flight aim) is cleared only when something was drawn on it the frame before.
- **Terrain stays as stored.** Heights stay in the map file's 16-bit steps (1.25 cm), half the memory of 32-bit floats, and are read as `base + step × value`. See [the map](03-mill-valley-map.md).

## Camera shake

- **What shakes the view.** A blast nearby: a vehicle blowing up or a tank shell reaches 90 m, a rocket's burst or Mr. Hangreen's pound 40 m, harder the nearer it is. Firing the tank's cannon. Landing on foot after a fall faster than 8 m/s (full at 20 m/s). The vehicle you're in hitting something at over 5 m/s (full at 30 m/s). Other players' blasts shake it too. A T. rex's [footfalls](45-mesozoic-mountain.md#footfalls) within 50 m.
- **How it looks.** Each jolt adds to a "trauma" from 0 to 1, which drains away in under a second at full. The view turns by trauma squared, up to 3° of pitch and yaw and 1.8° of roll, in an irregular 17 Hz jitter, so small jolts barely show and big ones really rattle. Only the view moves: your aim stays where the crosshair points.
- **Reduced motion.** With the browser's or the system's reduced-motion setting on, the view never shakes. Paused, it holds still.

## Speed

- **The view widens with speed.** Going really fast, the view widens by up to 12°, easing in and out over about a second: in an airplane from 90 m/s (full at 230 m/s, an F-16 flat out), in Steelsuit's boost from 12 m/s (full at 50 m/s), and a little in the fastest cars and boats, from 33 m/s (up to half at 60 m/s). Everyday speeds show nothing, and neither does a zoomed scope or binoculars, or riding along as a passenger.
- **Speed lines.** Past a quarter of the way, thin pale streaks fly out from the middle of the view at its edges, stronger the faster you go, leaving the center clear. With reduced motion they don't spin.

## Rain on the windshield

- From the driver's seat of a closed car, or a cockpit, in the rain, drops land on the glass between you and the view: more the harder it rains, up to 90 at once. Standing still the bigger ones run down; past 9 m/s the airflow blows them up and out across the glass. Each lasts up to 6 s, so the glass dries soon after the rain stops.
- A car's wipers come on in the rain and sweep the glass every 1.2 s from one side to the other and back, clearing the drops they pass over. Aircraft have none: the airflow does it.
- Only looking out through glass: not from a chase view, a bike, a boat's helm or an open car. Leaving the seat's view clears it.

## Cloud shadows

- The sky's 60 puffy clouds, 1–1.5 km up, gathered in groups of four within about 600 m of each other, each 250–700 m across, drift with the wind at six tenths of its speed, wrapping round once they've crossed the map. They're unlit: tinted by the sky, white by day, warm toward sunset, and a pale moonlit grey at night, never darker than the sky behind them, and they fade into the haze with distance like everything else. (Lit and scattered alone at 90–230 m across, they read as grey lumps by day and dark holes at night.)
- Each throws a soft shadow onto whatever is under it (ground, roads, buildings, cars, people), away from the sun by its height, so the shadows slide over the hills as the clouds go. Shadows darken direct sunlight by up to 30% at noon in fair weather, less as the sun sets, not at all at night or under a storm's overcast. They fade out between 3 and 7 km away, so distant hills don't go blotchy through the haze, and nothing above 950 m (the clouds themselves) is shaded.
- The shader looks only at the 16 shadows nearest the camera.

## Acceptance checks

These are unit tests in `tests/unit/graphics.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Ground shadows (`ground-shadows.test.ts`, e2e `35-graphics.spec.ts`) | An oval is darkest at its middle and white (no change) at its rim, gray and on the ground's decal layer; as long and wide as the thing (times the spread) along its heading, 3 cm over the ground, lying along a slope; lighter as it rises and gone past 4 m; the buffer never changes size, the unused part has no area, and every oval's triangles stay within it. In the browser on Low, there are shadows under you and those near you; on High, none. |
| Levels | Only Ultra uses bloom, stronger at night than at noon. Low and Medium use no ambient occlusion or grading; High uses both and 3 shadow cascades to 200 m. Headlight shadows are off on Low, 512 on Medium and 2048 on High. Your beam reaches at least 80 m and falls off with the square of the distance. |
| Headlight pools (`models.test.ts`) | A car's and a motorcycle's pool lies on the ground ahead of the bumper, reaches 16–20 m ahead, is widest away from the car, and is black (adds no light) along its far edge and sides. A bicycle has none. |
| Lamp halos (`models.test.ts`) | Every car and motorcycle has a halo round each headlight (white) and taillight (red), centered on the lamp, bright in the middle and black at the rim. A bicycle has none. |
| Brake lamps | Lit while the pedal is down, and not at a steady speed or speeding up. With no pedal known, lit while slowing at 4 m/s² but not coasting at 0.5 m/s², and still lit just after, then out within 0.3 s. Lit while stopped; backing up steadily, not; slowing from reverse, lit. |
| Brake lamps (`models.test.ts`) | Every car and motorcycle has red brake lamps at its tail, no farther forward than the taillights; a bicycle has none. |
| Camera shake (`shake.test.ts`) | Still with nothing going on. A big blast 10 m away shakes harder than one 50 m away or a small one at 10 m; past 90 m, not at all; never over 3°. Gone within 2.5 s. A landing at 5 m/s doesn't shake, at 18 m/s it does, and so does a 25 m/s crash. Trauma never passes 1. With reduced motion, never. |
| Speed (`rush.test.ts`) | Walking, driving at 25 m/s and a light plane at 60 m/s: nothing. A jet at 150 m/s some, at 250 m/s over 0.8, and never over 1. Steelsuit cruising at 40 m/s nothing, boosting at 45 m/s over 0.6. A boat at 47 m/s a little, and on the ground never over 0.5. |
| Windshield (`windshield.test.ts`) | Dry, no drops; a downpour fills the glass toward 90, light rain less. Standing still drops run down; at 30 m/s up. Once the rain stops they're gone within 7 s. One sweep of the wipers clears more than 70% of the lower glass. |
| Cloud shadows (`cloud-shadows.test.ts`) | The layout is the same every time, 60 clouds over the map and 1.5 km past it, above 1 km, in groups of four, each 250–700 m across. Their tint is over 0.85 at noon, warmer near sunset, and at night brighter than the sky's horizon but darker than by day. The drift follows the wind and wraps within the map's span. A shadow falls away from the sun by the cloud's height, and only the nearest few are sent. Shade is over 0.15 at noon, at most 0.3, and none at night or in a storm. |
| Haze | The haze color is bluer than the horizon at noon and the same as the horizon at night. |
| Shadow casters (`lowpoly.test.ts`, `35-graphics.spec.ts`) | A mesh splits into pieces by ground square with every triangle, normal and color kept. In the browser, no mesh that casts the sun's shadows is more than 2.2 km across. |
| Surface detail (`surface-detail.test.ts`) | On only on High and Ultra. Every pattern stays within its strength of the painted color, and over 600 m its average is within 1.5% of it. Each fades out completely once a pixel covers half its finest step: far off, spots 1 cm apart on asphalt hardly differ, while its broad wear still shows. Asphalt detail is full on gray asphalt, none on a pool's blue or a pitch's green; dirt and grass get the ground's, a pool none. The shader is ASCII only. Siding has a darker line every 20 cm up a wall; shingle courses are 33 cm apart along a 22° and a 35° roof alike, and neighboring courses' tabs are offset by half a tab. Only wall faces at decal layer 0 get detail; trim, windows and soffits don't. Each noise repeats every 128 of its cells, so 11 km out it is as fine as near the middle of the map. The noise texture is 512 × 512, each texel the smooth noise at its center, and the noise runs across its edge as smoothly as anywhere inside it; the shader reads it with one lookup a layer. |
| Surface detail (e2e, `35-graphics.spec.ts`) | On High the town's ground, roads and buildings compile with no shader errors and the detail is on; the frame has more fine contrast with it than without; switched to Medium it's off. |
| Smoothed edges (`graphics.test.ts`) | Ultra's pass multisamples 4×; High's doesn't multisample; Low and Medium leave it to the canvas. |
| Ultra levels (`graphics.test.ts`) | Ultra keeps High's shadows, ambient occlusion and grading, adds bloom and smoothed edges, builds the town around you 1.5 times as far out as High, drawn through the same post-processing pass (High and Ultra are the only levels with one), draws to 40 km, and its haze ends at 16 km on the ground and 38 km from 600 m up. Low, Medium and High still draw to 9.5 km with their haze as before. |
| Far roads (`far-view.test.ts`) | The far ground's road pictures cover the whole map in tiles of at most 2048 texels, 5 m each. The middle of the Bolinas Mesa runway is runway gray and opaque; a residential street's middle is asphalt and mostly opaque; ground 100 m from any road is clear; a bridge's middle over water is clear. |
| Far buildings (`far-view.test.ts`) | Every building is in exactly one far block, and a block's mesh is exactly its buildings' simple shapes. |
| Far trees (`far-view.test.ts`) | Each kind's far tree is three upward-facing triangles as tall and wide as its far crown, in the crown's average color; bushes have none. Sketching a block yields every scanned tree in it, the same count as the scan, and leaves the forest's cache as it was. |
| Far blocks (`far-view.test.ts`) | The far blocks cover the whole map, and are built nearest the camera first. |
| The sea (`water.test.ts`) | The flat water covers the whole map with at least 40 km to spare on every side. |
| In the browser (e2e, `35-graphics.spec.ts`) | On Ultra, on Mt. Tam's summit, once the far view is built: it draws through High's post-processing pass with bloom and 4× multisampling, the town's own buildings stand farther out than on High, the camera draws to 40 km, every far block of buildings and trees is built, the far ground carries the road pictures, the sky dome draws in the sky layer without writing depth, and no shader fails to compile. Switching to High lets the far view go. |
| Skid marks | A squealing wheel sliding at 4 m/s lays a segment every 0.3 m, darker than one sliding at 2.6 m/s; at 2 m/s, on dirt, or not squealing, none. Marks fade over their last 10 s and are gone after 40 s. Never more than 600 segments. |
| Dust | In clear weather a car at 10 m/s on dirt puffs dust; on pavement, or at 3 m/s on dirt, it doesn't. Puffs fade out by 1.5 s; never more than 120. |
| Wheel debris | Clear, a car at 12 m/s on dirt throws dust and pebbles, on grass clippings, on pavement nothing. Wet, on pavement it throws spray, on dirt clods and no dust, on mud more clods than on dirt. Under 4 m/s nothing. Wind carries dust downwind; with no wind it doesn't drift sideways. Bits fall under gravity, stop at the ground and are gone 0.4 s after landing; never more than 160. |
| Wet roads | Dry roads are unchanged; heavy rain darkens them by 35% and makes them glossier; they are still wet 10 s after the rain stops and dry by 35 s. |
| Spray | A boat at 6 m/s on the water sprays; one at 2 m/s, or a car on land, doesn't. |
| Loading in steps (e2e, `35-graphics.spec.ts`) | When Play can be pressed, the town's roads and buildings are built around the start, and a second of frames after that builds no more of them. |
| Loading peak (`npm run memory`, macOS) | Over three fresh loads at Medium in WebKit as an iPhone, the median peak is under 2.1 GB, and the median settled size plus the engine's graphics memory under 1.6 GB. |
| Fast travel in steps (e2e, `35-graphics.spec.ts`) | Jumping to Bolinas from the pause menu disables Resume and says Building the town… until the town there is built, then goes back into the game; meanwhile the loading card is in the middle of the screen with its bar showing, and the Bolinas button is busy and its bar fills, never going back; both are gone after. A second of frames after that builds no more roads or buildings. Built around where you are and 50 m off in turn, the town settles within 400 rounds. |
| Fast travel peak (`npm run memory -- --travel Tiburon`, macOS) | After each load, fast travel to the place: the page's footprint is sampled until the town there is built, and the median highest sample plus the graphics memory is under 2.1 GB. |
| What the game keeps (e2e, `35-graphics.spec.ts`, Chromium) | After loading at Medium and a full garbage collection, the JavaScript heap holds under 400 MB. |
| Switched lights (`switched-lights.test.ts`) | Once a chunk's lights are added, the sorted copy they were built from can be collected while the chunk stands; the lights still switch by bedtime (none drawn lit at 14:00, some at 21:00). |
| Loading in steps (`startup.test.ts`) | A job done in steps runs until a step says there's nothing left, with a breath before each step after the first; one with nothing to do takes no breath. |
| Chunk levels (`chunk-levels.test.ts`) | A chunk's terrain goes finer as soon as it's inside a line and coarser only 60 m past it; built from two distances 7 m apart across Ultra's 975 m line, it settles at the finer level. Parked cars go full inside the close radius and simple again only 60 m past it. |
| The latest build (`startup.test.ts`) | A build run in steps says it finished once a step says there's nothing left. A build started while another is still going stops the first at its next step: the first says it didn't finish, and the later one runs to the end. |
| Scenery copies (`scenery-memory.test.ts`) | A mesh whose copy is let go has no copy in ordinary memory and is no longer on the engine's restore list. It can still be destroyed, and the memory count goes back to where it was. A graphics reset doesn't touch it. A mesh that keeps its copy is restored as before. |
| Challenge after a reset (`challenge-actors.test.ts`) | A graphics reset during a challenge drops its drawn rings, target and the rest, for the next frame to draw again. |
| Chunk order (`chunk-order.test.ts`) | The chunks within the reach come nearest first, and only those; none farther out is left out once the camera has moved up to 40 m. They aren't sorted again until the camera has moved 40 m or the reach changes. Chunks dropped from the list that aren't settled are kept on a straggler list, in order, until they settle. |
| Overlay (e2e, `35-graphics.spec.ts`) | On foot with nothing in hand the overlay isn't cleared at all; with a pistol out it's cleared each frame for the crosshair; put away, it's cleared once more and then not again. |
| In the browser (e2e, `35-graphics.spec.ts`) | Once the town is built, its scenery keeps less than 10 MB of copies in ordinary memory. After a simulated graphics reset the terrain, roads and buildings around you are rebuilt and drawn, with no errors. |
| In the browser (e2e, `35-graphics.spec.ts`) | In a storm, from the driver's seat, drops gather on the glass and the wipers sweep; back in the chase view the glass is gone. By day the clouds drift over 3 s and shade the ground, at night not, with no shader errors. |
| In the browser (e2e, `35-graphics.spec.ts`) | Kept at 60 m/s for a couple of seconds, the view is over 3° wider and speed lines show; braking to a stop, both are gone 3 s later. |
| In the browser (e2e, `35-graphics.spec.ts`) | At the wheel standing still your brake lamps are lit; driving on with the gas they go out; braking lights them again; and the nearest car in traffic, stopped, lights its own. |
| In the browser (e2e, `35-graphics.spec.ts`) | At night High draws through its pass with no bloom and no multisampling, and Low draws without the pass. Driving at night on High, the beam casts shadows from a 2048 map; on Low it doesn't. Traffic shows its headlight pools at night and not by day. Skidding the Maluch leaves marks on the road. Driving fast on a wet road throws spray, and the physics feels the wet. |
