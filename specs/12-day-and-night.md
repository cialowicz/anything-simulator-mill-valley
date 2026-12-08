# Day and night

**Status** — Approved and implemented

The sun crosses the sky, evening turns gold and pink, and the town lights up at night. Fog rolls in over the ridge in the small hours and burns off by mid-morning, the way Mill Valley's marine layer does.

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
- At night each lamp's lens glows and wears a soft halo, and throws a warm pool of light on the ground beneath it about 22 m across: brightest right under the lamp and falling off smoothly with distance, the way a real lamp's light thins out with the square of the distance, so neighboring pools meet and the street glows end to end.

### Traffic signals

- The lit signal lamp (red, yellow or green) wears a halo of its own color at night, so you see a junction's signals from down the street.

### Windows

- About 60% of building windows light up at some point in the night; the rest stay dark. Which ones can light stays the same from night to night.
- Each lit window belongs to a household with its own bedtime. As dusk falls they come on, from about 30% at 7:30 pm to about 90% by 9 pm. Then they go out through the evening: about 60% still lit at 11 pm, 40% at midnight, 20% at 1 am, and the night owls' 8% until 5 am.
- Early risers, the households that went to bed first, switch on again from 5 am, about 35% by 6:15 am, and switch off as the sun comes up, all off by 7:30 am.
- Shop windows downtown glow until closing, about 11 pm.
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

## Marine layer

- Fog thickness follows the clock. Evenings and the night before 1 am are clear. It rolls in after 1 am, is thick from 3 am to 8:30 am, and burns off by 10 am, leaving the rest of the day clear.
- In thick fog near the ground, you can see about 250 m. Climb above 450 m and you're above the fog, with the full view back.
- The fog color matches the time of day: dark blue-gray in the small hours, pale gray after sunrise.

## Acceptance checks

These checks are unit tests in `tests/unit/sky.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Sun path | At 1 pm the sun is at 60°. At 6:00 am and 8:00 pm it's on the horizon. At midnight it's below the horizon. It rises in the east and sets in the west. |
| Day length | Full daylight lasts about 13 hours, dusk and dawn about an hour each, and full night about 9 hours. Sky, sunlight and stars hold steady through the day and through the night. |
| Colors | Sunset light is warmer than noon light, with more red than blue. The night sky is darker than the day sky. Ambient light never goes to black. |
| Lights | Lights are on at 11 pm and 6 am and off at noon. They switch at a sun elevation of 4°. |
| Fog | Fog is clear until 1 am, half thick at 2 am, thick from 3 am to 8 am, and gone by 10 am. Afternoon, evening and night before 1 am are clear. The visibility at the ground in thick fog is about 250 m, and above 450 m it's the clear-day distance. |
| Clock | Cycle advances one game hour per real minute and wraps past midnight. The pinned settings hold their times. |
| Lit windows | The same buildings light the same windows every night, and about 60% of them can be lit. |
| Window schedule (`night-lights.test.ts`) | No windows by day. The evening share rises to about 90% by 9 pm, then only falls until 5 am: about 60% at 11 pm, 40% at midnight, 8% at 4 am. The morning share is 0 before 5 am, peaks near 35% at 6:15 am and is 0 by 7:30 am. Evening and morning never overlap. A chunk's windows, sorted by bedtime, light a prefix in the evening and a suffix in the morning, and the dark ones are exactly the rest. |
| Light pools (`scenery.test.ts`) | A streetlight's pool is about 22 m across. Its brightness falls with distance from the middle: at a third of the way out it's under half of the middle's, it never brightens going out, and it's black at the edge. |
| Window glow (`scenery.test.ts`) | A detailed house with lit windows has window glow drawn for every lit window and no others, with the same bedtime levels; ground-floor windows add a patch on the ground. |
| Porch lights (`night-lights.test.ts`) | About half of houses have one. All are on at 9 pm, a third at 3 am, none at noon. |
| Streetlights (`mill-valley.test.ts`) | Downtown streets are lined as before. Dense neighborhoods away from downtown get streetlights on residential streets too, never in a building, on a road or on a trail. A country road with no buildings near has none. |
| Stars (`night-sky.test.ts`) | 2,500 unit directions, the same every time. Per area of sky, stars within 15° of the Milky Way's plane are at least 3 times as common as elsewhere. Fewer than 10% are bright. The sky turns 15° an hour about the pole, which stays put. |
| Moon (`night-sky.test.ts`) | Up at midnight, highest around 1 am in the south, rising in the east near sunset and setting in the west near sunrise, down at noon. The moonlight comes from it, at least 20° up. |
| In the browser (e2e, `12-day-and-night.spec.ts`) | At 11 pm downtown, streetlight pools, lit windows and stars show; the moon is drawn; at 3 am fewer windows are lit than at 9 pm. |
| In the browser (e2e) | Choosing **Night** makes the screen darker and turns the lights on. The location panel shows 11:00 pm. |
