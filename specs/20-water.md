# Water, weather and diving

**Status** — Approved and implemented

Richardson Bay comes alive. Waves roll in with the wind, grow white-capped in a storm, and ripple around you when you swim, wade or drive in. Creeks run downhill. You can dive to a reshaped bay floor to find fish schools, leopard sharks, bat rays, seals, crabs, rocky reefs, kelp and a sunken sailboat. Driving or flying into the bay is dangerous: vehicles sink, and you have to get out before your breath runs out.

## Weather

- The weather moves through **clear**, **breezy**, **windy** and **stormy**. With the **Weather** [setting](09-settings.md) on **Changing**, it picks a new kind every 2–5 game hours (2–5 real minutes), from a seed, and blends into it over 20 game minutes. **Clear**, **Windy** and **Stormy** pin it.

| Weather | Wind | Rain | Sky |
| --- | --- | --- | --- |
| Clear | 2 m/s | None | As the [time of day](12-day-and-night.md) |
| Breezy | 6 m/s | None | As the time of day |
| Windy | 11 m/s | None | A little hazier |
| Stormy | 16 m/s | Heavy | Dark and gray, with closer fog |

- The wind blows mostly from the west, swinging slowly through 60°.
- Rain falls as streaks around the camera, patters on the water as ripples, and sounds like rain.

## Waves

- The bay's surface is a sum of four waves traveling with the wind. Their total height is 0.08 m plus 0.035 m for each m/s of wind: 0.15 m when clear, and 0.64 m in a storm. Each wave's speed follows deep-water physics, `√(g·λ/2π)`.
- Waves calm down in the shallows. Within 2 m of depth their height shrinks in proportion to depth.
- The game computes wave height from the same numbers as the shader that draws it, so swimmers and floating things ride the surface you see.
- **Ripples** spread from anything moving in the water: a swimmer every 0.4 s, a splash when something enters, a vehicle every 0.25 s, and raindrops. Up to 16 ripples are active at once, the oldest replaced first. Each fades out over 3 s.

## The Pacific

West of Mt. Tamalpais the map reaches the open ocean at Stinson Beach and Muir Beach. The ocean is rougher than the bay.

- **Open water.** At load, the game works out how open each patch of water is to the Pacific swell. It uses a 20 m grid, sweeping in from the swell's direction:
  - Water whose path back to the swell leads off the map's Pacific edge is fully open (1).
  - Land in the way casts a shadow (0) that softens with distance.
  - Bolinas Lagoon behind the Seadrift spit and all of Richardson Bay are sheltered.
  - Only the map edges facing the open ocean count as the Pacific: the whole west edge, and the south edge out to about Lands End (x < 3500 m). Past that, San Francisco would block the swell, so the Golden Gate gets a little through its mouth and the bay none.
- **Swell.** Two long waves roll in from the south-south-west, toward the beaches:
  - Wavelengths of 90 m and 140 m, so periods of about 7.6 s and 9.5 s.
  - Their total height is 0.35 m plus 0.035 m for each m/s of wind: about 0.42 m when calm and 0.9 m in a storm. Peak to trough is double that.
  - Each is scaled by how open the water is, and fades to nothing toward the shore over the last 3 m of depth.
  - The bay's four wind waves ride on top everywhere.
- **Surf.** Where the water is open and less than 6 m deep, swell crests break into white foam. Within 2.5 m of depth, whitewater rolls on toward the beach behind each breaking wave, thickest on its face, and never quite clears in the last 0.4 m. All of it moves shoreward with the swell.
- Swimmers, divers and anything floating ride the swell, because the game uses the same numbers as the shader.

## How the water looks

- A detailed patch of waves 1.2 km across follows the camera, and flat water reaches out to the horizon. The flat water is cut away under the patch, so it never shows through a wave's trough. The color runs from sandy turquoise in the shallows to deep blue offshore, using the depth of the floor below. Foam lines the shore and the crests of storm waves. Over the last 15 cm of depth the water, foam included, fades to clear at the waterline. That's where its surface nearly meets a gently sloping beach or mudflat, so the shoreline never flickers between water and sand. The water is projected relative to the camera, like the land (see the [low-poly look](07-low-poly-look.md)). It is pulled two depth layers toward the camera, so it wins any near tie with the ground. Where that ground is dry, the water is already clear, so nothing shows. Creeks are pulled four layers, like a decal on the ground under them. The surface reflects the sky color more at low angles, and the sun glints off it.
- Creeks shimmer with stripes flowing downhill.
- Ponds and canals are flat sheets at their own water level, worked out by the map build so a canal's water sits over its bed rather than up at the top of its banks. Each body of water is drawn once: a pond the sea covers is left to the sea, and a creek isn't drawn again where it runs down a pond's middle. Bridges low over a canal hump up to clear its water (see [the map](03-mill-valley-map.md), "Bridges").
- Under the surface, the view turns blue-green, the fog closes in to about 25 m, and sounds go muffled.

## The bay floor

- `npm run map:build` deepens Richardson Bay away from its shores. The floor sinks from the real shallows at the waterline to as much as 14 m out in the middle, following `1 + 13 × (1 − e^(−d/250))` m deep for a distance `d` from the shore. Anywhere the real bay is already deeper stays as it was. The airfield island, bridges and roads are untouched.

## Swimming and diving

- In water deeper than 1.25 m you swim at the surface, riding the waves.
- Hold **C** to dive at 1.5 m/s, and **Space** to swim up. Let go and you float back up at 0.6 m/s. Underwater, you swim where you're looking at 2.5 m/s, or 3.5 m/s with **Shift**.
- You can hold your breath for 25 s, shown as a breath bar while you're under. At the surface it refills in 5 s. When it runs out you take 8 damage per second, and drowning knocks you out like any knockout.

## Vehicles in the water

- A car, bike or airplane in water deeper than its body floats for a moment, then sinks at no more than 0.6 m/s. Its engine floods, and the water drags it to a stop.
- Hitting the water faster than 20 m/s in an airplane is a crash.
- Once the water is over your head inside a vehicle, your breath starts running out, and the HUD warns **Sinking! E to get out**. **E** gets you out at any depth, swimming. **R** tows the vehicle back, dry.

## Under the bay

- **Sea life** lives around you whenever you're near the water. There are fish schools of 10–20, leopard sharks, bat rays, harbor seals and crabs, all in water at least 2 m deep. Fish scatter from a diver within 4 m, and seals come up for air. None of them hurt you.
- **Reefs and kelp:** rocky reefs with sea stars and anemones, and swaying kelp, grow on the floor wherever it's deeper than 3 m, placed per 20 m cell from a seed.
- **A sunken sailboat** lies on the floor in the middle of the bay, ready to explore.

## Acceptance checks

These checks are unit tests in `tests/unit/water.test.ts`, `tests/unit/weather.test.ts`, `tests/unit/sealife.test.ts`, and `tests/unit/mill-valley.test.ts`, except where marked.

| Check | Pass condition |
| --- | --- |
| Weather | The schedule repeats for the same seed and changes kind every 2–5 hours. Pinned settings hold. Wind, rain and haze match the table and blend smoothly. |
| Wave height | Never more than the summed amplitudes, which match the formula for the wind. Taller in a storm than when clear. Shrinks in water under 2 m deep. The shader's coefficients are the ones the game uses. |
| Open water | On a test coast, water off the Pacific edge is fully open, a lagoon behind a spit and a bay opening off the non-Pacific edge are sheltered, and the shadow behind a headland softens. On the real map, open water off Stinson Beach and Muir Beach is above 0.8, and Bolinas Lagoon and Richardson Bay are below 0.1. |
| Swell and surf | The swell's height matches the formula and grows with wind. It vanishes on sheltered water and at the waterline. Surf foams only on open water shallower than 6 m, the whitewater stays in the shallows, and the foam moves shoreward over time. The shader evaluates the same swell and surf as the game. |
| Shoreline | The water shader's final alpha is multiplied by a fade that is 0 at the waterline and 1 at 15 cm deep, after foam. |
| Ripples | Entering the water adds one. They fade to nothing after 3 s, and a 17th replaces the oldest. |
| Bay floor | The middle of the bay is at least 10 m deep. Water within 15 m of the shore is less than 2 m deep. The airfield pad is still level at 2.5 m. |
| Swimming | A swimmer bobs on the waves. **C** dives to the floor and back up. Breath lasts 25 s and refills at the surface. Out of breath, damage follows, then a knockout. |
| Vehicles | A car driven into deep water sinks, no faster than 0.6 m/s, and floods. Its driver's breath runs out after the water rises over the eyes, and **E** gets them out swimming. An airplane hitting the water at 30 m/s crashes. |
| Sea life | Schools, sharks, rays, seals and crabs spawn only in water at least 2 m deep and never leave it. Fish within 4 m of a diver scatter. |
| Reefs | Reef and kelp spots are on floor at least 3 m deep and the same each time. |
| In the browser (e2e) | Pick **Stormy** weather: rain falls and the waves grow. In the bay, hold **C** to dive: the view goes underwater and the breath bar appears. Let go and you float back up. |
