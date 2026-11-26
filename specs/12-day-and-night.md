# Day and night

**Status** — Approved and implemented

The sun crosses the sky, evening turns gold and pink, and the town lights up at night. Fog rolls in over the ridge in the morning and evening, the way Mill Valley's marine layer does.

## The clock

- The game starts at 2:00 pm. With the **Time of day** [setting](09-settings.md) on **Cycle**, a full day takes 24 minutes, so each game hour lasts one real minute. The clock stops while the game is paused.
- The other settings pin the clock: **Morning** is 8:00 am, **Noon** is 12:00 pm, **Sunset** is 7:45 pm and **Night** is 11:00 pm.
- The location panel shows the time, like *Downtown Mill Valley · 2:05 pm*.

- Playing together in the lobby, everyone shares the server's clock and the host's Time of day and Weather settings (see [one time of day](31-multiplayer.md#one-time-of-day)).

## Sun, sky and light

- The sun rises in the east at 6:00 am, is highest at 1:00 pm, at 60°, and sets in the west at 8:00 pm. It travels across the southern sky.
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

- Streetlight lamps glow.
- About 60% of building windows glow a warm yellow. Which windows are lit stays the same from night to night.
- Every car's headlights glow white and its taillights glow red, including the player's vehicles and NPC traffic.
- The car you are driving casts a real headlight beam on the road ahead.

## Marine layer

- Fog thickness follows the clock. It is thick from 5 am to 9 am, burns off by 11 am, stays clear until 4 pm, rolls back in by 8 pm, and stays moderate overnight.
- In thick fog near the ground, you can see about 250 m. Climb above 450 m and you're above the fog, with the full view back.
- The fog color matches the time of day: pale gray in the morning, warm at sunset, dark blue at night.

## Acceptance checks

These checks are unit tests in `tests/unit/sky.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Sun path | At 1 pm the sun is at 60°. At 6:00 am and 8:00 pm it's on the horizon. At midnight it's below the horizon. It rises in the east and sets in the west. |
| Day length | Full daylight lasts about 13 hours, dusk and dawn about an hour each, and full night about 9 hours. Sky, sunlight and stars hold steady through the day and through the night. |
| Colors | Sunset light is warmer than noon light, with more red than blue. The night sky is darker than the day sky. Ambient light never goes to black. |
| Lights | Lights are on at 11 pm and 6 am and off at noon. They switch at a sun elevation of 4°. |
| Fog | Fog is thick at 7 am and 8 pm and thin at 1 pm. The visibility at the ground in thick fog is about 250 m, and above 450 m it's the clear-day distance. |
| Clock | Cycle advances one game hour per real minute and wraps past midnight. The pinned settings hold their times. |
| Lit windows | The same buildings light the same windows every night, and about 60% of them are lit. |
| In the browser (e2e) | Choosing **Night** makes the screen darker and turns the lights on. The location panel shows 11:00 pm. |
