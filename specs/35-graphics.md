# Graphics: light, haze and little effects

**Status** — Approved, in progress

The low-poly town gets a finish: film-like color, glowing lights at night, a blue haze over the far hills, longer shadows, and small touches that make driving feel physical: skid marks, dust on dirt roads, wet streets in the rain and spray off the water. Frame rate on the iPads comes first, so the costly parts are High-only. See [day and night](12-day-and-night.md) for the night lights and the sky.

## By graphics level

| Level | Color | Bloom | Ambient occlusion | Shadows |
| --- | --- | --- | --- | --- |
| Low | As painted | Off | Off | Off |
| Medium | As painted | Off | Off | 1024, 75 m, 2 cascades (as before) |
| High | Graded | On | On | 2048, 200 m, 3 cascades |

- **No film curve.** Colors go to the screen as painted. A tone-mapping curve was tried, but its toe crushed the dark night scene to black.
- **Grading (High).** 10% more color. Contrast stays as it is: raising it pivots on mid-gray and crushed the dark night to black.
- **Bloom (High).** Bright things spill light around them: lamps, lit windows, headlights, signals and the moon at night, and the sun's glints by day. Bloom is stronger at night than by day.
- **Ambient occlusion (High).** Corners, the bases of walls and the ground under cars and trees darken softly.
- **Halos (all levels).** Lamps and signals also wear simple halos drawn in geometry, so they glow on Low and Medium too.

## Distance haze

- Far terrain and buildings fade toward a hazy sky blue, more the farther away, so ridges stand in layers. By day the haze is bluer than the horizon color; at dusk and night it matches the sky. The marine layer and storms still close in as before.

## Skid marks

- A car or motorcycle wheel on pavement that slides sideways faster than 2.5 m/s, or locks or spins faster than 3 m/s, lays a dark rubber mark on the road under it.
- Marks are strips the tire's width, laid down every 0.3 m, darker the harder the slide. They stay for 40 s and fade over their last 10 s. At most 600 segments are kept; the oldest go first.
- Marks follow the ground and are drawn over the road without flickering.

## Dust

- A car or bike on dirt, gravel or a fire road faster than 4 m/s kicks up tan dust behind each driven wheel, more the faster it goes. Puffs grow, drift and fade over 1.5 s. At most 120 puffs at once.

## Wet roads

- In rain the roads and pavement darken by up to 35% and get glossy, by how hard it's raining, and dry over about a minute of game time after the rain stops.

## Spray

- A boat, or a seaplane or a car in the water, moving faster than 3 m/s on the surface throws white spray from its bow or floats, more the faster it goes. Puffs fade over 0.8 s.

## Acceptance checks

These are unit tests in `tests/unit/graphics.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Levels | Low and Medium use no bloom, ambient occlusion or grading; High uses all three and 3 shadow cascades to 200 m. Bloom is stronger at night than at noon. |
| Haze | The haze color is bluer than the horizon at noon and the same as the horizon at night. |
| Skid marks | A wheel sliding sideways at 4 m/s lays a segment every 0.3 m, darker than one sliding at 2.6 m/s; at 2 m/s none. Marks fade over their last 10 s and are gone after 40 s. Never more than 600 segments. |
| Dust | A car at 10 m/s on dirt puffs dust; on pavement, or at 3 m/s on dirt, it doesn't. Puffs fade out by 1.5 s; never more than 120. |
| Wet roads | Dry roads are unchanged; heavy rain darkens them by 35% and makes them glossier; they dry over a game minute. |
| Spray | A boat at 6 m/s on the water sprays; one at 2 m/s, or a car on land, doesn't. |
| In the browser (e2e, `35-graphics.spec.ts`) | High graphics turns on bloom at night, and Low turns it off. Skidding the Maluch leaves marks on the road. |
