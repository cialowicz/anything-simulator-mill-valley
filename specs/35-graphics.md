# Graphics: light, haze and little effects

**Status** — Approved and implemented

The low-poly town gets a finish: richer color and glowing lights at night on High, a blue haze over the far hills, longer shadows, and small touches that make driving feel physical: skid marks, dust on dirt roads, wet streets in the rain and spray off the water. Frame rate on the iPads comes first, so the costly parts are High-only. See [day and night](12-day-and-night.md) for the night lights and the sky.

## By graphics level

| Level | Color | Bloom | Ambient occlusion | Shadows | Headlight shadows |
| --- | --- | --- | --- | --- | --- |
| Low | As painted | Off | Off | Off | Off |
| Medium | As painted | Off | Off | 1024, 75 m, 2 cascades (as before) | 512 |
| High | Graded | On | On | 2048, 200 m, 3 cascades | 2048 |

- **No film curve.** Colors go to the screen as painted. A tone-mapping curve was tried, but its toe crushed the dark night scene to black.
- **Grading (High).** 10% more color. Contrast stays as it is: raising it pivots on mid-gray and crushed the dark night to black.
- **Bloom (High).** Bright things spill light around them: lamps, lit windows, headlights, signals and the moon at night, and the sun's glints by day. Bloom is stronger at night than by day.
- **Ambient occlusion (High).** Corners, the bases of walls and the ground under cars and trees darken softly.
- **Halos (all levels).** Lamps and signals also wear simple halos drawn in geometry, so they glow on Low and Medium too.

## Distance haze

- Far terrain and buildings fade toward a hazy sky blue, more the farther away, so ridges stand in layers. By day the haze is bluer than the horizon color; at dusk and night it matches the sky. The marine layer and storms still close in as before.

## Headlights

- **Your car's beam casts shadows (Medium and High).** The real headlight beam of the car or motorcycle you drive at night casts shadows: people, animals, trees, signs, posts and parked cars throw long shadows down the road ahead and onto walls, swinging as you turn. Its shadow map is 512 on Medium and 2048 on High; on Low the beam still lights the road but casts no shadows.
- **Your beam reaches far and fades like real light (all levels).** It lights the road about 90 m ahead, bright close in and thinning out with the square of the distance, rather than fading evenly and stopping at 45 m.
- **Everyone else's headlights light the road (all levels).** Every other car and motorcycle with its lights on at night (traffic, police, other players, and cars being driven) throws a soft, warm pool of light on the road ahead of it, brightest a few meters out and fading to nothing about 18 m ahead and at the sides. These pools are drawn, not lit, so they cast no shadows and cost almost nothing. Parked cars throw none.
- **Lamps glow from afar (all levels).** At night every car's and motorcycle's headlights wear a soft white halo and its taillights a red one, like the aircraft lights, and they aren't faded by the haze, so traffic shows as moving lights across town.
- Only one shadowed light exists at a time, so the cost stays the same however much traffic there is.

## Skid marks

- A car or motorcycle wheel on pavement whose tire squeals (sliding past its grip, or locked under hard braking) and slides over the road faster than 2.5 m/s lays a dark rubber mark under it.
- Marks are strips the tire's width, laid down every 0.3 m, darker the harder the slide. They stay for 40 s and fade over their last 10 s. At most 600 segments are kept; the oldest go first.
- Marks follow the ground and are drawn over the road without flickering.

## Dust

- A car or bike on dirt, gravel or a fire road faster than 4 m/s kicks up tan dust behind each driven wheel, more the faster it goes. Puffs grow, drift and fade over 1.5 s. At most 120 puffs at once.

## Wet roads

- In rain the roads darken by up to 35% and get glossy, by how hard it's raining: they soak up rain over about 5 seconds and dry over about 30 seconds after it stops.

## Spray

- A boat, or a seaplane or a car in the water, moving faster than 3 m/s on the surface throws white spray from its bow or floats, more the faster it goes. Puffs fade over 0.8 s.

## Acceptance checks

These are unit tests in `tests/unit/graphics.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Levels | Low and Medium use no bloom, ambient occlusion or grading; High uses all three and 3 shadow cascades to 200 m. Bloom is stronger at night than at noon. Headlight shadows are off on Low, 512 on Medium and 2048 on High. Your beam reaches at least 80 m and falls off with the square of the distance. |
| Headlight pools (`models.test.ts`) | A car's and a motorcycle's pool lies on the ground ahead of the bumper, reaches 16–20 m ahead, is widest away from the car, and is black (adds no light) along its far edge and sides. A bicycle has none. |
| Lamp halos (`models.test.ts`) | Every car and motorcycle has a halo round each headlight (white) and taillight (red), centered on the lamp, bright in the middle and black at the rim. A bicycle has none. |
| Haze | The haze color is bluer than the horizon at noon and the same as the horizon at night. |
| Skid marks | A squealing wheel sliding at 4 m/s lays a segment every 0.3 m, darker than one sliding at 2.6 m/s; at 2 m/s, on dirt, or not squealing, none. Marks fade over their last 10 s and are gone after 40 s. Never more than 600 segments. |
| Dust | A car at 10 m/s on dirt puffs dust; on pavement, or at 3 m/s on dirt, it doesn't. Puffs fade out by 1.5 s; never more than 120. |
| Wet roads | Dry roads are unchanged; heavy rain darkens them by 35% and makes them glossier; they are still wet 10 s after the rain stops and dry by 35 s. |
| Spray | A boat at 6 m/s on the water sprays; one at 2 m/s, or a car on land, doesn't. |
| In the browser (e2e, `35-graphics.spec.ts`) | High graphics turns on bloom at night, and Low turns it off. Driving at night on High, the beam casts shadows from a 2048 map; on Low it doesn't. Traffic shows its headlight pools at night and not by day. Skidding the Maluch leaves marks on the road. |
