# Day and night

**Status** — Approved and implemented

The sun crosses the sky, evening turns gold and pink, and the town lights up at night. Some nights fog rolls in over the low ground in the small hours and burns off by mid-morning, the way Mill Valley's marine layer does, with the ridges standing clear above it.

## The clock

- The game starts at 2:00 pm. With the **Time of day** [setting](09-settings.md) on **Cycle**, a full day takes 24 minutes, so each game hour lasts one real minute. The clock stops while the game is paused.
- Mesozoic Mountain's island story [holds the night](45-mesozoic-mountain.md#night-and-dawn) whatever the setting.
- The other settings pin the clock: **Morning** is 8:00 am, **Noon** is 12:00 pm, **Sunset** is 7:45 pm and **Night** is 11:00 pm.
- The location panel shows the time, like *Downtown Mill Valley · 2:05 pm*.

- Playing together in the lobby, everyone shares the server's clock and the host's Time of day and Weather settings (see [one time of day](31-multiplayer.md#one-time-of-day)).

## Sun, sky and light

- In summer (the default [season](48-seasons.md)) the sun rises in the east at 6:00 am, is highest at 1:00 pm, at 60°, and sets in the west at 8:00 pm. It travels across the southern sky. In winter it rises at 7:20 am, stands only 29° high at noon, and sets at 4:55 pm. Windows, porch lights and early risers follow each season's sunset and sunrise, but people go to bed at the same hours; the pinned **Sunset** time is a quarter hour before the season's sunset ([the winter day](48-seasons.md#the-winter-day)).
- The day is weighted toward daylight, like a Northern Hemisphere summer. Every change of light, sky color and stars happens while the sun is within 6° of the horizon, which takes about half an hour on each side of sunrise and sunset:

  | Part of the day | Hours | Length |
  | --- | --- | --- |
  | Dawn | 5:30 am – 6:30 am | about 1 hour |
  | Full daylight | 6:30 am – 7:30 pm | about 13 hours |
  | Dusk | 7:30 pm – 8:30 pm | about 1 hour |
  | Night | 8:30 pm – 5:30 am | about 9 hours |

- The sun's light is white at midday, warms toward orange near the horizon, and fades out after sunset. At night, a dim blue moonlight comes from the opposite side so the town stays readable.
- The sky dome, the horizon and the fog shift through blue by day, gold and rose at sunset, and deep blue at night. Stars fade in after dusk.
- Ambient light follows the sky, so shadows are soft blue at night rather than black.

## Lights at night

From dusk to dawn, while the sun is less than 4° above the horizon:

- Every car's headlights glow white and its taillights glow red, including the player's vehicles and NPC traffic.
- The car you are driving casts a real headlight beam on the road ahead, with shadows on Medium and High; every other moving car throws a drawn pool of headlight on the road ahead of it. See [graphics](35-graphics.md#headlights).

### Streetlights

- Streetlights line the bigger streets (tertiary and up) within 900 m of downtown, every 32 m on alternating sides, as before. They also line every street, residential ones included, wherever the town is dense: at least 20 buildings within 75 m, or 8 along a main road like Miller Avenue (Mill Valley's neighborhoods, Sausalito, Tiburon, Stinson Beach and the other towns). Those go every 40 m. Trails, fire roads and empty country roads stay dark.
- At night each lamp's lens glows and wears a soft halo, and throws a warm pool of light on the ground beneath it about 22 m across: brightest right under the lamp and falling off smoothly with distance, the way a real lamp's light thins out with the square of the distance, leaving darker stretches between lamps. Streetlight vertex colors encode that linear falloff in sRGB. Samples sit 12 cm over the higher of the deck and the terrain plus the 16 cm street allowance. This keeps a triangle across the curb above the road. Check steep crests and wheel clearance from a low viewpoint.

### Traffic signals

- The lit signal lamp (red, yellow or green) wears a halo of its own color at night, so you see a junction's signals from down the street.

### Windows

- About 60% of building windows light up at some point in the night; the rest stay dark. Which ones can light stays the same from night to night.
- Each lit window belongs to a household with its own bedtime. As dusk falls they come on, from about 30% at 7:30 pm to about 90% by 9 pm. Then they go out through the evening: about 60% still lit at 11 pm, 40% at midnight, 20% at 1 am, and the night owls' 8% until 5 am.
- Early risers, the households that went to bed first, switch on again from 5 am, about 35% by 6:15 am, and switch off as the sun comes up, all off by 7:30 am.
- Shop windows downtown glow until closing, about 11 pm. Each display uses a stable tint for its daytime glass and evening brightness, with one dimmer edge. The window shader reads the display's 5 cm depth layer after projection. Other panes keep their full glow. Keep one lit draw per collection and the existing spill schedule.
- Lit windows glow brighter than anything lit by a lamp. Each lit window also throws a soft warm glow onto the wall around it, and a ground-floor window throws a faint patch of light on the ground outside it. The glow switches with its window.

### Porch lights

- About half of houses drawn in full detail have a lamp beside the front door. It comes on at dusk and throws a pool of light about 10 m across on the step and the path, fading smoothly from the door. A third of them stay on all night; the others go off between 10 pm and 1 am.

### Lights in the distance

- Lamps, lit windows, signals, headlights and taillights shine through the night haze: their glow isn't faded out by distance the way buildings and hills are, so from a hilltop the town glows across the valley.

## The night sky

- About 2,500 stars, a few bright and many faint, in white, blue-white, yellow and orange. Two in five crowd along the Milky Way.
- The Milky Way is a faint, patchy band of light across the sky, brightest toward its core low in the south, with a dark lane down its middle toward the core. Its patches and lane blend smoothly across it and along it, with no stripes or steps, and it's dimmed by its material, not its 8-bit colors, so its falloff has every level to use.
- The whole sky turns about the north celestial pole, 38° above the northern horizon, at 15° an hour, so the stars wheel through the night.
- A full moon rises in the east around sunset, crosses the southern sky (highest around 1 am) and sets in the west around sunrise. It's a pale disc wearing a wide soft glow that brightens the sky around it, falling off smoothly out to ten moon radii (not in rings). The moonlight comes from the moon, never lower than 20° so the town stays readable.
- Stars, the Milky Way and the moon fade in after dusk and out before dawn, and haze, rain and [cloud cover](35-graphics.md#cloud-cover) hide them: a broken sky shows only a few, an overcast one none.

## Fog

Fog is occasional, it lies low, and the [forecast](20-water.md#the-forecast) shows it coming (`src/gameplay/fog.ts`).

### When it comes

- **It's part of the [weather](20-water.md#weather).** The seeded schedule marks some stretches of weather foggy: every three kinds in a row share one draw, so a fog lasts. Only calm weather holds it (Clear, Breezy and winter's Sunny). Wind, rain and snow blow it away over the 20 game minutes they take to come in.
- **Only in its hours.** A foggy stretch shows only while the clock is in the season's fog hours:

| Season | Rolls in | Thick | Burns off | Its top |
| --- | --- | --- | --- | --- |
| Summer (the marine layer) | 1–3 am | 3–8:30 am | by 10 am | 120–210 m |
| Autumn ([canyon fog](52-autumn.md#the-october-day-light-and-fog)) | 6:30–8 pm | 8 pm–8:30 am | by 10 am | 90–150 m |
| Winter | 1–3 am | 3–8:30 am | by 10 am | 80–140 m |

- **Not every morning:** about one in three, in every season. The rest are clear.
- The fog draws don't touch the weather's own, so the schedule is what it was. Everyone in a shared town has the same fog.
- With the time of day pinned to Morning, fog comes and goes with the weather.
- **Pinned ([Weather: Foggy](09-settings.md)), it's always there:** thick at every hour, noon and sunset too, in calm, clear (winter: sunny) weather, its top in the middle of the season's range (165, 120 or 110 m). With any other weather pinned, there's none. Switching rolls it in or out over 4 seconds, with its top holding still as it goes.
- None through a story's own night and dawn, as before, pinned or not. The Dipsea takes the morning it gets.

### How it lies

- **A layer with a top.** It fills the low ground up to its top, level across the map, thinning out over the last 40 m. Whatever stands higher is clear of it: from the air or a ridge, the hills stand out of a pale sea of fog with the valleys, the town and the bay under it. The tops differ from fog to fog.
- **Each line of sight is measured through it:** how much fog lies between the camera and what it's looking at, rather than one distance for the whole view. Climbing out, the view opens as you come up through the top, and the fog stays below. A ridge seen from inside the fog is hidden; from above it, it's as clear as any day.
- **Inside it** you can see about 250 m. The sky closes over, the stars go out, and the sunlight goes soft; nearer the top it brightens.
- **From above** its top rolls gently and drifts with the wind. It is paler than it looks from inside, and warm at sunrise.
- **Lights carry about three times as far** through it: from above at night the town glows through the fog, and runway lights show sooner than the runway.
- As it comes in and burns off, it thins and its top sinks.
- The fog is dark blue-gray in the small hours and pale gray after sunrise.
- It draws the same on every graphics level, and costs nothing when there's none.

## Acceptance checks

These checks are unit tests in `tests/unit/sky.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Sun path | At 1 pm the sun is at 60°. At 6:00 am and 8:00 pm it's on the horizon. At midnight it's below the horizon. It rises in the east and sets in the west. |
| Day length | Full daylight lasts about 13 hours, dusk and dawn about an hour each, and full night about 9 hours. Sky, sunlight and stars hold steady through the day and through the night. |
| Colors | Sunset light is warmer than noon light, with more red than blue. The night sky is darker than the day sky. Ambient light never goes to black. |
| Lights | Lights are on at 11 pm and 6 am and off at noon. They switch at a sun elevation of 4°. |
| Fog hours (`fog.test.ts`) | In summer and winter, clear until 1 am, half thick at 2 am, thick from 3 to 8 am, gone by 10 am, and clear until the next night. In autumn it starts at 6:30 pm. |
| How often (`fog.test.ts`) | Over 400 days of several seeds, between a quarter and two fifths of mornings have an hour or more of fog, in every season. None in wind, rain or snow, or with other weather pinned. The weather's kinds, wind and rain are unchanged by it. |
| Pinned (`fog.test.ts`, `weather.test.ts`, `forecast.test.ts`) | With Foggy pinned, fog is thick at every hour in every season, its top steady, in calm weather with nothing falling. The stories' storm, the fair morning and a plow run still clear it. Every picture in the forecast is fog, unless a story keeps it off. |
| How it lies (`fog.test.ts`) | Near the ground 250 m of thick fog hides 98%. From above the top, a ridge above the top is untouched while the valley past it is hidden, at any height of the camera. Nothing jumps as the camera climbs through the top. The shader's formula is the tested one. |
| Fog in the browser (e2e, `12-day-and-night.spec.ts`) | On a foggy summer morning the forecast's **now** box shows fog. Down in town the layer is over you. From 500 m up, the fog hides downtown and leaves the nearest high ridge as clear as it is without fog, with no shader errors. At noon it's gone. Foggy picked in the Weather setting brings it in at noon, and Clear lifts it. |
| Clock | Cycle advances one game hour per real minute and wraps past midnight. The pinned settings hold their times. |
| Lit windows | The same buildings light the same windows every night, and about 60% of them can be lit. |
| Window schedule (`night-lights.test.ts`) | No windows by day. The evening share rises to about 90% by 9 pm, then only falls until 5 am: about 60% at 11 pm, 40% at midnight, 8% at 4 am. The morning share is 0 before 5 am, peaks near 35% at 6:15 am and is 0 by 7:30 am. Evening and morning never overlap. A chunk's windows, sorted by bedtime, light a prefix in the evening and a suffix in the morning, and the dark ones are exactly the rest. |
| Streetlight coverage (`streetlight-pool.test.ts`) | On a smooth slope the streetlight samples the center and seven rings of 12 points once each. Its 156 triangles clear road paint and a 10 cm crest. At 22% of the radius the red channel retains 40–50% of peak light after sRGB decoding. The halo and pool share one mesh per active street furniture chunk. |
| Light pools (`scenery.test.ts`) | A streetlight's pool is about 22 m across. Its brightness falls with distance from the middle: at a third of the way out it's under half of the middle's, it never brightens going out, and it's black at the edge. |
| Window glow (`scenery.test.ts`) | A detailed house with lit windows has window glow drawn for every lit window and no others, with the same bedtime levels; ground-floor windows add a patch on the ground. |
| Porch lights (`night-lights.test.ts`) | About half of houses have one. All are on at 9 pm, a third at 3 am, none at noon. |
| Streetlights (`mill-valley.test.ts`) | Downtown streets are lined as before. Dense neighborhoods away from downtown get streetlights on residential streets too, never in a building, on a road or on a trail. A country road with no buildings near has none. |
| Stars (`night-sky.test.ts`) | 2,500 unit directions, the same every time. Per area of sky, stars within 15° of the Milky Way's plane are at least 3 times as common as elsewhere. Fewer than 10% are bright. The sky turns 15° an hour about the pole, which stays put. |
| Moon (`night-sky.test.ts`) | Up at midnight, highest around 1 am in the south, rising in the east near sunset and setting in the west near sunrise, down at noon. The moonlight comes from it, at least 20° up. |
| In the browser (e2e, `12-day-and-night.spec.ts`) | At 11 pm downtown, streetlight pools, lit windows and stars show; the moon is drawn; at 3 am fewer windows are lit than at 9 pm. |
| In the browser (e2e) | Choosing **Night** makes the screen darker and turns the lights on. The location panel shows 11:00 pm. |
