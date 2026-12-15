# Water, weather and diving

**Status** — Approved and implemented

Richardson Bay comes alive. Waves roll in with the wind, grow white-capped in a storm, and ripple around you when you swim, wade or drive in. Creeks run downhill. You can dive to a reshaped bay floor to find fish schools, leopard sharks, bat rays, seals, crabs, rocky reefs, kelp and a sunken sailboat. Driving or flying into the bay is dangerous: vehicles sink, and you have to get out before your breath runs out.

## Weather

- The weather moves through **clear**, **breezy**, **windy**, **stormy** and, rarely, a **thunderstorm**. With the **Weather** [setting](09-settings.md) on **Changing**, it picks a new kind every 2–5 game hours (2–5 real minutes), from a seed, and blends into it over 20 game minutes. **Clear**, **Foggy**, **Windy**, **Stormy** and **Thunderstorm** pin it. Foggy is Clear with [fog](12-day-and-night.md#fog) lying at every hour.

| Weather | Odds | Wind | Rain | Sky |
| --- | --- | --- | --- | --- |
| Clear | 0.35 | 2 m/s | None | As the [time of day](12-day-and-night.md), a few clouds ([cloud cover](35-graphics.md#cloud-cover)) |
| Breezy | 0.30 | 6 m/s | None | As the time of day |
| Windy | 0.20 | 11 m/s | None | A little hazier, scattered clouds |
| Stormy | 0.10 | 16 m/s | Heavy | Overcast, dark and gray, with closer fog on every graphics level |
| Thunderstorm | 0.05 | 16 m/s | Heavy | As Stormy, with lightning and thunder ([thunderstorms](#thunderstorms)) |

- Summer never picks the same kind twice running, so its odds are each kind's chance at a change, not its share of the time: about 0.31 clear, 0.29 breezy, 0.22 windy, 0.12 stormy and 0.065 thunderstorm of the time. (Before thunderstorms, Stormy's odds were 0.15; the two together are as likely as Stormy alone was.)

- **Fog** lies on the low ground in some of the calm weather, in the season's fog hours ([fog](12-day-and-night.md#fog)).
- The wind blows mostly from the west, swinging slowly through 60°.
- Aboard a sailboat, the wind turns livelier for you, with a sailing breeze, gusts, shifts and squalls ([sailing weather](40-watercraft.md#sailing-weather)).
- Rain falls as streaks around the camera, patters on the water as ripples, and sounds like rain.
- **Not under a roof.** With a ceiling within 30 m over the camera (Vindicators Viewtower's lobby, garage and lounge), no rain, snow or hail falls round it, and the rain sounds as it does from inside a car, on the roof.
- **Wind drives it.** In a wind the rain drifts with it and the streaks slant along their path: none in still air, a slight angle in a breeze (about 10° off vertical at 7 m/s), and well over sideways in a storm (about 30° in a lull at 21 m/s to about 55° in a gust).
- **It comes in waves with the gusts.** Past a fresh breeze (8 m/s), the rain thickens as each gust comes and thins in the lull after it, by up to 45% at a storm's 21 m/s: fewer streaks, and softer on the roof and the water. The gusts come on the shared clock, so everyone sees and hears the same waves.

### The forecast

A row of small pictures under the minimap shows the weather to come, in the manner of *Breath of the Wild*: what it's doing **now** in a lit box on the left, then the next **14 game hours** (14 real minutes) beside it, soonest first.

- **Each picture is 2 game hours.** It shows the kind that takes up most of those hours. Every kind lasts at least 2 hours, so it fills at least half of some picture's hours: no coming change is ever left out, and it's always in the row before it starts. The picture next to the box counts only what's left of its hours.
- **The row steps left** a picture every 2 hours, with a quick slide (none with reduced motion), and stands still in between, so every picture is whole: none is cut off at the box or the row's end. On a phone, where the minimap is narrower, it shows 12 hours.
- **The pictures:** a sun for Clear and Sunny, a sun with a gust across it for Breezy, gusts alone for Windy, a cloud with a few drops for Showers, a dark cloud with heavy rain for Stormy (with hailstones in winter), a cloud with flakes for Snowy, a cloud over bars of mist for [fog](12-day-and-night.md#fog), and a cloud with a bolt for a Thunderstorm (and a flake for Thundersnow). Hours after sunset show a **moon** in place of the sun, so the row also tells when night falls.
- **Fog** takes the place of a fair picture (Clear, Sunny or Breezy) with at least half an hour of fog in its hours (or half of what's left of the first one's). The **now** box shows it whenever the fog is in, wherever you are: above it too.
- **It's always right.** It reads the weather's own seeded [schedule](#weather), the same on every device in a shared town. With the Weather setting pinned, every picture is that weather. With the time of day pinned, or held by a story, every picture is day or night alike.
- **What it doesn't foresee:** the island story's storm, a snowplow run's snowstorm and the sailor's squalls are the story's or yours alone, not the town's weather. While one is on, only the **now** box shows it.
- **Screen readers** get it in words: "Forecast: clear now, breezy in 3 hours, thunderstorm in 7 hours".

### Thunderstorms

A rare kind in every season: a **Thunderstorm** in summer and autumn, **Thundersnow** in winter ([winter weather](48-seasons.md#winter-weather), [autumn weather](52-autumn.md#autumn-weather)). It is a Stormy day with lightning and thunder that roll in, build to a height and roll away again.

| Season | Stormy | Thunderstorm | What falls in the thunderstorm |
| --- | --- | --- | --- |
| Summer | 0.10 | 0.05 | Heavy rain (as Stormy) |
| Autumn | 0.03 | 0.02 | Heavy rain (as Stormy) |
| Winter | 0.17 | 0.03 | Thundersnow: heavy snow (0.8) with hail (0.5) |

- **Its weather.** Wind 16 m/s and haze 1 in summer and autumn, rain 1, as Stormy. Winter's thundersnow: wind 16 m/s, snow 0.8, hail 0.5, haze 0.9; it falls as snow (the heavier). The town's snow grows 6.9 cm a game hour in it (8 × 0.8 + 1 × 0.5). Its snow and hail fall together: snow and hail are each their own layer of points, drawn while each falls (a draw each), so they show together here and while one kind blends into the other.
- **How fierce, 0–1** (`weather.thunder`), worked out from the game hours and the schedule alone, so every device agrees:
  - **Rolls in.** Over the game hour before it starts (a real minute), the weather before it holds but the sky darkens (haze 70% of the way to the storm's) and the wind picks up (halfway); the lightning starts far off and creeps nearer, rising smoothly from 0 to 0.45. Nothing falls until the storm starts; then its rain or snow blends in over 20 game minutes, like any kind's.
  - **Ramps up.** Over the first 40% of its time it grows smoothly from 0.45 to 1.
  - **Rolls away.** Over its last 25% it falls smoothly back to 0, as the weather after it comes.
  - Two thunderstorms in a row (autumn and winter may repeat a kind) run on at full between them, with no roll-away and roll-in.
  - Pinned (**Weather: Thunderstorm**), it is 1, and its lightning rolls in over a minute.
- **Lightning and thunder** are the island story's storm's ([the storm](45-mesozoic-mountain.md#the-storm)): its tiers by how fierce, faint flashes 5–7 km off at first with the thunder a quarter of a minute later, then nearer, brighter and more often, until at its height strikes land 40–700 m away and the crack comes with the flash. Each flash lights the sky, the fog and the land (not under water). The thunder is the island's recordings ([thunder](45-mesozoic-mountain.md#thunder)), loaded the first time a thunderstorm comes (a synthesized rumble until they load); the island's plant eaters' grunts don't load with them.
- **The same storm for everyone.** Its strikes come at moments of the shared clock, the same bearing and distance from each player (the storm is all around), with their own key so they never fall with the island storm's.
- **The island story's storm comes first.** While it blows, the town's thunderstorm's lightning holds off (fading over 20 s), so only one storm's lightning flashes. A fair morning after the story and Hal's plow runs hold it off too.
- **Unlike the island storm**, it doesn't ground aircraft: they fly in it as in any Stormy weather.

## Waves

- The bay's surface is a sum of four waves traveling with the wind. Their total height grows with the square of the wind, as real wind waves do: `0.08 + 0.02·w + 0.0016·w²` m for a wind of `w` m/s. That's about 0.13 m when clear, 0.26 m in a breeze, 0.49 m when windy and 0.81 m in a storm. Each wave's speed follows deep-water physics, `√(g·λ/2π)`.
- **Sharp crests.** The waves are Gerstner waves: the water moves in circles as a wave passes, so it bunches up into sharp crests and spreads out in wide, flat troughs. Each wave's sideways motion is its height times a steepness that grows with the wind, `min(1, 0.3 + 0.045·w)`: gentle swells when clear, and peaked, choppy water in a storm. The steepest the whole sea can fold is kept under 1, so a crest never curls over itself.
- **Whitecaps** form where the crests bunch up most tightly. That happens in strong wind, and most of all in a storm.
- Waves calm down in the shallows. Within 2 m of depth their height and sideways motion shrink in proportion to depth.
- The game computes the surface from the same numbers as the shader that draws it, so swimmers and floating things ride the surface you see. The crests move the water sideways, so to find the height at a spot the game works back to the point of water that has moved there. It does this in a few quick steps, and lands within 2 cm of the drawn surface.
- **Ripples** spread from anything moving in the water: a swimmer every 0.4 s, a splash when something enters, a vehicle every 0.25 s (boats and floatplanes only below 2 m/s, since faster than that they leave a [wake](#wakes)), and raindrops. Up to 16 ripples are active at once, the oldest replaced first. Each fades out over 3 s.

## The Pacific

West of Mt. Tamalpais the map reaches the open ocean at Stinson Beach and Muir Beach. The ocean is rougher than the bay.

- **Open water.** At load, the game works out how open each patch of water is to the Pacific swell. It uses a 20 m grid, sweeping in from the swell's direction:
  - Water whose path back to the swell leads off the map's Pacific edge is fully open (1).
  - Land in the way casts a shadow (0) that softens with distance.
  - Bolinas Lagoon behind the Seadrift spit and all of Richardson Bay are sheltered.
  - Only the map edges facing the open ocean count as the Pacific: the whole west edge, and the south edge out to about Lands End (x < 3500 m). Past that, San Francisco would block the swell, so the Golden Gate gets a little through its mouth and the bay none.
- **Swell.** Two long waves roll in from the south-south-west, toward the beaches:
  - Wavelengths of 90 m and 140 m, so periods of about 7.6 s and 9.5 s.
  - Their total height is `0.35 + 0.0055·w²` m: about 0.37 m when calm, 0.55 m in a breeze, 1.0 m when windy and 1.76 m in a storm. Peak to trough is double that, so a storm rolls in 3.5 m rollers, big enough to launch a jet ski.
  - Each is scaled by how open the water is, and fades to nothing toward the shore over the last 3 m of depth.
  - They're Gerstner waves too, rounded on top and full height, with the same steepness as the wind waves.
  - The bay's four wind waves ride on top everywhere.
- **Surf.** Where the water is open and less than 6 m deep, swell crests break into white foam. Within 2.5 m of depth, whitewater rolls on toward the beach behind each breaking wave, thickest on its face, and never quite clears in the last 0.4 m. All of it moves shoreward with the swell.
- Swimmers, divers and anything floating ride the swell, because the game uses the same numbers as the shader.

## Wakes

Every boat and floatplane moving on the water leaves a V-shaped wake behind it. Boats and swimmers feel it: cross a big wake fast and you jump it. (Floatplanes still float on calm water at sea level, as in [flight](05-flight.md#seaplanes), so they don't ride waves or wakes.)

- **How it's made.** A hull moving faster than 2 m/s drops a wave source at its stern every so often: every 1.5 crest widths it travels, at most 6 m apart, and at least every 0.6 s. Each source sends out a ring that spreads at a third of the speed the hull was going. A third is the sine of 19.5°, so the rings' edges line up into the two arms of a real boat's wake, 19.5° either side of its path, at any speed.
- **The ring.** Each ring is a crest with a shallower trough just inside it. The crest is wider the faster the hull was going: `0.6 + 0.18·v` m, between 1.2 m and 4 m. A young ring's crest is no wider than 0.4 m plus 0.6 of its radius, so the arms start right at the stern instead of piling into a mound behind it. It rises over the first 0.6 s and fades out over 8 s. It also flattens as it spreads, by `1 / √(1 + r/8)` for a ring `r` m across. Where the rings overlap along the arms, they add up into a long ridge.
- **How big.** A hull's wake grows with the cube root of its weight, and reaches full size once the hull goes 6 m/s. Behind a boat at speed, the arms stand about:

  | Craft at speed | Wake crest |
  | --- | --- |
  | Jet ski, 25 m/s | 0.25 m |
  | Bowrider, 15 m/s | 0.35 m |
  | Cruiser, 15 m/s | 0.7 m |
  | Sailboat, 3 m/s | about 0.1 m |

- **Your own wake.** A hull doesn't feel its own sources for their first 1.5 s, while it's still among them. Rings older than that do reach it: chop the throttle and your stern wave catches up and lifts you, and turn hard and you cross your own wake.
- **Where it goes.** Wakes calm in the shallows like the waves, and die out on land. Up to 256 sources are alive at once, and the oldest go first.
- **What you see.** The wake's ridges are drawn into the water, and shaded as if twice as steep, so they catch the light from behind the boat. Where young rings stack up along the arms, their crests are white with foam, so a fast boat draws a white V behind it. Straight behind the stern runs a band of churned white prop wash, 1 m either side plus 0.5 m for each second it has spread, fading out within 2 s. The 48 sources that reach nearest the camera are drawn. Farther ones still lift any boat or swimmer there.
- **Everyone's wakes.** In multiplayer, the boats and floatplanes other players drive leave wakes on your screen too, made from where you see them.
- Ripples from swimmers, splashes, rain and slow or sinking vehicles stay as they were.

## How the water looks

- A detailed patch of waves 1.2 km across follows the camera, and flat water reaches out to the horizon. The flat water is cut away under the patch, so it never shows through a wave's trough. The color runs from sandy turquoise in the shallows to deep blue offshore, using the depth of the floor below. Foam lines the shore and the crests of storm waves. Over the last 15 cm of depth the water, foam included, fades to clear at the waterline. That's where its surface nearly meets a gently sloping beach or mudflat, so the shoreline never flickers between water and sand. The water is projected relative to the camera, like the land (see the [low-poly look](07-low-poly-look.md)). It is pulled two depth layers toward the camera, so it wins any near tie with the ground. Where that ground is dry, the water is already clear, so nothing shows. Creeks are pulled four layers, like a decal on the ground under them. The surface reflects the sky color more at low angles, and the sun glints off it.
- Creeks shimmer with stripes flowing downhill.
- Ponds and canals are flat sheets at their own water level, worked out by the map build so a canal's water sits over its bed rather than up at the top of its banks. Each body of water is drawn once: a pond the sea covers is left to the sea, and a creek isn't drawn again where it runs down a pond's middle. Bridges low over a canal hump up to clear its water (see [the map](03-mill-valley-map.md), "Bridges").
- Under the surface, the view turns blue-green, the fog closes in to about 25 m, and sounds go muffled.

## The bay floor

- `npm run map:build` deepens Richardson Bay away from its shores. The floor sinks from the real shallows at the waterline to as much as 14 m out in the middle, following `1 + 13 × (1 − e^(−d/250))` m deep for a distance `d` from the shore. Anywhere the real bay is already deeper stays as it was. The airfield island, bridges and roads are untouched.

## Swimming and diving

- In water deeper than 1.25 m you swim at the surface, riding the waves. You stop swimming only where it's shallower than 1 m, so a swell at that depth doesn't switch you between swimming and wading. Stepping or jumping off a dock, a deck or a cliff over deep water, you fall to it and splash in unhurt. You hear the splash, louder the harder you hit, a stroke as you swim at the surface, and under water the deep's murmur ([sound](10-sound.md#ambience)).
- **Climbing out.** At the surface, a fresh press of **Space** climbs out onto a dock, a boat's deck, or a bank or wall beside you, if its top is no more than 1.6 m above the water and there's room to stand on it within 1.2 m. You climb out toward the way you face if you can, else onto the nearest side. From under a dock you can't climb up through it. The prompt reads **Space · Climb out** wherever you could (**Jump · Climb out** on a touch screen).
- Hold **C** to dive at 1.5 m/s, and **Space** to swim up. Let go and you float back up at 0.6 m/s. Underwater, you swim where you're looking at 2.5 m/s, or 3.5 m/s with **Shift**.
- You can hold your breath for 25 s, shown as a breath bar while you're under. At the surface it refills in 5 s. When it runs out you take 8 damage per second, and drowning knocks you out like any knockout.

## Vehicles in the water

- A car, bike or airplane in water deeper than its body floats for a moment, then sinks at no more than 0.6 m/s. Its engine floods (on the bottom, or 0.7 m under whichever way up it came to rest, on its side or roof too), and the water drags it to a stop.
- Hitting the water faster than 20 m/s in an airplane is a crash.
- Once the water is over your head inside a vehicle, your breath starts running out, and the HUD warns **Sinking! E to get out**. **E** gets you out at any depth, swimming. **Delete** tows the vehicle back, dry.

## Under the bay

- **Sea models** stay at one mesh per animal. In the usual models the shark’s spots lie on its back and its tail joins the body (141 triangles). The ray’s back and belly share a closed rim (20 triangles including the tail).
- **Nearby wildlife.** High and Ultra can show up to six detailed sharks, rays or seals at once. A creature switches in at an estimated 105 render pixels and back below 78. Each species shares its close mesh. The GPU bends each animal with a center and two moving joints. Both ray tips lift together, the shark's tail follows its body, and the seal's rear flippers trail its spine. Low and Medium use the usual meshes at all distances. Downed animals stop swimming.
- **Sea life** lives around you whenever you're near the water. There are fish schools of 10–20, leopard sharks, bat rays, harbor seals and crabs, all in water at least 2 m deep. Fish scatter from a diver within 4 m, and seals come up for air. None of them hurt you. Nothing turns up closer than 60 m to you.
- **Hitting sea life.** Shots, swings and blasts reach them under water. A hit creature is knocked out for 15 s: fish, sharks, rays and seals go limp, roll belly-up and drift up to just under the surface, and a crab flips onto its back where it is. Then it rights itself and swims (or scuttles) off, a fish back to its school. Hitting a knocked-out one again starts its 15 s over.
- **In the shared town** the server runs the sea life around every player: everyone sees the same fish, sharks, rays, seals and crabs in the same places, and the same ones knocked out ([multiplayer](31-multiplayer.md#kinds-of-things-in-the-shared-town)).
- **Reefs and kelp:** rocky reefs with sea stars and anemones grow on the floor wherever it's deeper than 3 m, and swaying kelp (fronds 3–6 m tall) wherever it's deeper than 6.5 m, so no frond ever reaches the surface or pokes up through the winter ice. Both are placed per 20 m cell from a seed.
- **A sunken sailboat** lies on the floor in the middle of the bay, ready to explore.

## Acceptance checks

These checks are unit tests in `tests/unit/water.test.ts`, `tests/unit/wakes.test.ts`, `tests/unit/weather.test.ts`, `tests/unit/sealife.test.ts`, and `tests/unit/mill-valley.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Weather | The schedule repeats for the same seed and changes kind every 2–5 hours. Pinned settings hold. Wind, rain and haze match the table and blend smoothly. |
| Forecast (`forecast.test.ts`) | Looking ahead doesn't change the schedule. Over 10 days in every season, every kind that comes is in the row before it starts, and each picture is the kind most of its hours have. Pinned weather fills the row. Night hours show a moon, by the season's sunset. The words list each change once. Over 120 days of every season, any fog of two hours or more is in the row before it comes, a picture of fog always has some, and the **now** box shows fog exactly when it's in. |
| Forecast in the browser (e2e, `20-water.spec.ts`) | The row is under the minimap, no wider than it, with a picture now and at least 12 hours of others, all whole and clear of the box, at any minute of the hour. The panel is no wider than the minimap needs, with a long place name too. Pinning Stormy fills it with rain. |
| Wave height | Never more than the summed amplitudes, which match the formula for the wind. A storm's are at least 5 times a clear day's. Shrinks in water under 2 m deep. The shader's coefficients are the ones the game uses. |
| Sharp crests | Steepness matches the formula and grows with the wind. The whole sea's fold stays under 1 in every weather. In a storm, the longest wave's top half (above half its height) is at least 10% narrower than its bottom half. The game's height at a spot is within 2 cm of the drawn surface there, for 400 points in a storm with swell. The shader displaces the water by the same formula. |
| Wakes | A source's ring spreads at a third of the hull's speed, rises over 0.6 s and is gone after 8 s. Sources dropped along a straight path form arms 19.5° ± 3° off it. The wake crests match the table within 40%. A hull ignores its own sources under 1.5 s old but feels older ones. The newest 256 are kept. Wakes shrink in the shallows. The shader's wake formula on the packed uniforms gives the game's wake height, and it gets the 48 sources nearest the camera. The prop wash runs from each source to the next one the hull dropped, and from the newest to its stern, and fades within 2 s. |
| Jumping a wake | A bowrider crossing a cruiser's wake at 15 m/s heaves at least 0.15 m more than on the same run without the wake (`tests/unit/boats.test.ts`). |
| Open water | On a test coast, water off the Pacific edge is fully open, a lagoon behind a spit and a bay opening off the non-Pacific edge are sheltered, and the shadow behind a headland softens. On the real map, open water off Stinson Beach and Muir Beach is above 0.8, and Bolinas Lagoon and Richardson Bay are below 0.1. |
| Swell and surf | The swell's height matches the formula and grows with wind. It vanishes on sheltered water and at the waterline. Surf foams only on open water shallower than 6 m, the whitewater stays in the shallows, and the foam moves shoreward over time. The shader evaluates the same swell and surf as the game. |
| Shoreline | The water shader's final alpha is multiplied by a fade that is 0 at the waterline and 1 at 15 cm deep, after foam. |
| Under a roof (`rain-shelter.test.ts`) | Nothing falls in the Viewtower's lobby, garage, lounge or Mission Room. It falls on the forecourt and the helipad, open to the sky. |
| Ripples | Entering the water adds one. They fade to nothing after 3 s, and a 17th replaces the oldest. |
| Bay floor | The middle of the bay is at least 10 m deep. Water within 15 m of the shore is less than 2 m deep. The airfield pad is still level at 2.5 m. |
| Swimming | A swimmer bobs on the waves. **C** dives to the floor and back up. Breath lasts 25 s and refills at the surface. Out of breath, damage follows, then a knockout. |
| Climbing out | Swimming beside a ledge 0.45 m above the water, the game offers a climb, and **Space** puts you on your feet on it, facing the same way. A ledge 2.5 m up, or one 3 m away, isn't offered and **Space** doesn't climb it. Under a dock, **Space** doesn't put you on it. Swimming beside a boat, **Space** puts you on its deck (`tests/unit/boats.test.ts`). |
| Vehicles | A car driven into deep water sinks, no faster than 0.6 m/s, and floods. Its driver's breath runs out after the water rises over the eyes, and **E** gets them out swimming. An airplane hitting the water at 30 m/s crashes. |
| Sea life | Schools, sharks, rays, seals and crabs spawn only in water at least 2 m deep and never leave it. Fish within 4 m of a diver scatter. |
| Hitting sea life (`sealife.test.ts`) | A round fired at a shark, a fish, a seal and a crab hits each. Each is knocked out: the swimmers rise to within 0.5 m of the surface, belly-up, and the crab stays on the floor, on its back; 15 s later each is swimming again, the fish back in its school. A blast 1 m from a ray knocks it out too. |
| Reefs | Reef and kelp spots are on floor at least 3 m deep and the same each time. Kelp is only where the floor is deeper than its tallest frond plus 0.5 m. They, and the wreck, are drawn on the floor, under any bridge deck or winter ice (`bay-props.test.ts`). |
| Falling in (`water.test.ts`) | From 8 m over deep water you fall at gravity (C doesn't sink you through the air), splash in unhurt and swim. Walking off a 3 m quay does the same. |
| Swimming or wading (`water.test.ts`) | In 1.3 m of water with a 0.1 m swell, swimming switches at most once in 6 s (it flipped six times). |
| In the browser (e2e) | Pick **Stormy** weather: rain falls and the waves grow. In the bay, hold **C** to dive: the view goes underwater and the breath bar appears. Let go and you float back up. At a marina, swim beside the dock and press **Space**: you're standing on the dock. |

### Visual changes on 13 December 2026

Use the existing water depth for the sandy shallows, a green shelf at 2 m and deep blue at 6 m. Break up the moving edge of the foam with the same noise used by breakers. Reuse the per-pixel depth for the shoreline fade. Keep buoyancy, ice and wave displacement unchanged. See [spec 62](62-models-and-motion.md).

Align terrain depth and swell exposure samples to the centers of their texels. Keep ground up to one metre above sea level in the existing one-byte depth map, with the deep limit still 16 m. Interpolate before clamping dry ground to zero depth. Use the same depth function for wave vertices and surface color. The thin line of foam travels toward decreasing depth. Deep water without a wake and the flat far sheet skip the two octaves of foam noise. Wind-driven whitecaps keep their usual range.

### Stinson Beach, 14 December 2026

At the waterline, thin the film between streaks of foam using the existing noise. Let the floor show through over the last 18–52 cm of depth. Keep the 15 cm fade at dry land and return to the ordinary opacity between 320 and 520 m from the camera, before the detailed wave grid ends. Leave ice, underwater shading, deep water, wake shapes, physics and the depth texture unchanged.

At mesh build time, blend gaps in low wild beach terrain toward sand within 15 m of mapped sand or submerged ground, tapering out by 40 m and at most 4.5 m elevation. Respect settlement, road, building and marsh cover. Blend the damp rim into the shelf down to 2.5 m depth. Shared samples must agree across terrain detail levels. [Compare Stinson Beach on Low and High](../docs/model-review-2026-12-13/shore.md).
