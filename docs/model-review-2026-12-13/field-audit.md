# Mill Valley field audit · 13 December 2026

[Start with Lytton Square at night](index.html#audit-high-lamps). Drag the divider across the street or switch between full frames. The next four views cover Miller Avenue, storm clouds, the open sky and tire contact.

**First decision for the morning.** Test the combined build with an active fire and score the quiet-machine comparisons before increasing detail. The strongest remaining landscape opportunity is the repeating water pattern across Richardson Bay. At walking speed, start with the bases of the redwoods and the uniform shop lighting.

## What changed

| View | What to check | Cost |
| --- | --- | --- |
| [Lytton Square](index.html#audit-high-lamps) and [Miller Avenue](index.html#audit-high-night) | A warm pool spreads across pavement and paint. Previously it ended at the curb or disappeared on the road. The mesh now clears the raised road, and the material receives sRGB colors that preserve the intended falloff. | 85 ground queries per lamp during construction, down from 324. Still 156 pool triangles and one combined halo and pool draw per visible furniture chunk. |
| [Heavy rain](index.html#audit-high-rain) | Look above the car and at the top right. Distant clouds now fade into the overcast color. Fully obscured fragments leave the sky haze visible. The smoke shader keeps the original distance haze. | The cloud shader adds blending and a conditional discard. Measure fragment cost and depth behavior on physical mobile hardware. |
| [Straight up](index.html#audit-high-zenith) | The pale circle was a hole. Lowering the whole dome by 0.12 radians had left its last ring open. A triangle fan now closes it. | 306 triangles, down from 324. |
| [Parked cars on Low](index.html#audit-low-contact) | The shade reaches the wheels. Narrow bikes retain oval shadows. Fully faded casters no longer take a slot from something on the ground. | Draw only active footprints from the same fixed buffer. With 16 visible, 1,728 indices replace 6,912. An empty buffer skips the draw and upload. |

## Firefighting integration

A separate Chromium build combined these fixes with the other session’s committed smoke changes at `f72f2964`. Danger Close, Burnover, the storm sky and the nighttime street checks all passed. The Danger Close test hid flames and smoke in turn and verified that each changed the rendered pixels. This covers those four scenarios. The captures and counts below retain their original comparison baseline. Later mission edits, mixed weather and performance on the combined build remain open.

## Morning plan

[14 December results, comparisons and remaining checks](morning.md)

Work down the list. Keep the [release criteria](../../specs/62-models-and-motion.md#performance-limits) in force for each change and the complete build.

| Order | Evidence and task | When to keep it |
| --- | --- | --- |
| 1 · Integration | Repeat [Fire Season](../../specs/63-fire-season.md) with the other session’s changes committed. Compare the same seeded fire from ground level, over a ridge and through smoke at dusk. Check the mission’s normal weather and test the surrounding terrain separately in heavy rain and low fog. | Smoke stays anchored to the fire and behind intervening ridges. No hard cuts against the overcast sky, light through dense fog or loss of mission markers. Record plume count and camera path for repeats. |
| 2 · Performance | Run the quiet comparisons below. Prioritize High flight and Ultra downtown. Separate time spent submitting geometry from time spent shading it. | Keep the four preset limits independently. A timing failure goes back to the smallest failing scene before further art changes. |
| 3 · Water and shore | [Low over Richardson Bay](field-low-bay.jpg) shows bands of repeated ripples. [Stinson Beach](field-high-shore.jpg) shows angular waterline steps. Record a slow bank in both directions. Try fading wave slopes as their projected wavelength drops below two pixels, then assess the terrain and water depth sampling at the beach separately. | No moving interference pattern on either bank. Keep nearby foam, wakes and shallow colors. No new water pass, texture or changes to the physical shore. |
| 4 · Forest floor | Compare [Low](field-low-wood.jpg) and [High](field-high-wood.jpg) at the Muir Woods boardwalk. Trunks meet flat ground abruptly and identical angular plants repeat at their bases. Try varying existing fern fan widths and painting the root transition into the existing vertex colors. | Trunks look grounded from both sides of the trail. Preserve placement, collision, seasonal tint, instancing and draw count. Avoid regularizing the forest. |
| 5 · Streets at night | [The shopfronts on the left](index.html#audit-high-lamps) glow as one yellow strip. Try subtle per-bay value differences and darker interior edges within the existing window batch. Check raised light pools beside curbs, wheels and shoes on steep streets. | Individual bays read at 20–60 m, porch and shop schedules still work, and parked tires and passing feet show no floating band of light. No new dynamic lights. |
| 6 · Flight | Compare the watershed in [late afternoon](field-high-hill.jpg) and [morning fog](field-high-fog.jpg). The shaded crowns merge into one dark mass. Inspect the bridge supports and slopes from below and across the valley before adjusting fill or terrain shading. | Keep the distant ridge and bridge readable. Preserve the valley fog ceiling and view distance. Review moving footage for abrupt detail changes near the bridge. |

## Measurements and repeat procedure

These are submitted counts from production builds based on `3f00275d`, with only this audit’s changes applied to the candidate. The other session’s pending mission edits were excluded. Chromium used WebGL 2 on Metal at a 1200 × 750 viewport, summer, traffic off. Each camera held for at least five simulation seconds and waited for scenery to finish streaming. Each count was stable across 12 frozen frames. The High retest used 1/30 s simulation steps because variable steps changed the number of moving objects in the rain. Rain streaks remain random. These frames omit shadow-map refreshes and cannot establish live frame times.

| Scene | Draws before → after | Triangles before → after |
| --- | ---: | ---: |
| High · Lytton Square, 9 pm | 1,517 → 1,517 | 3,965,731 → 3,965,713 |
| High · Miller Avenue, 11 pm | 1,559 → 1,559 | 3,719,282 → 3,719,264 |
| High · Miller Avenue, 5 pm storm | 1,839 → 1,839 | 5,309,841 → 5,309,823 |
| High · zenith, 1 pm | 599 → 599 | 1,705,692 → 1,705,674 |
| Low · parked cars, 1 pm | 355 → 355 | 903,983 → 902,237 |
| Low · boardwalk, 1 pm | 209 → 209 | 661,973 → 659,831 |
| Low · shoreline, 1 pm | 405 → 404 | 794,544 → 792,222 |

The Low counts include the dome repair. The later adjustment to streetlight height affects only lamps that are on. Neither the release timing caps nor the 2% triangle allowance can be signed off from stills alone.

### Camera bookmarks

Use world coordinates in metres, in x, y, z order. The sky and fog need time to settle after changing the clock or weather.

| Camera | Position | Look at |
| --- | --- | --- |
| Lytton Square | −32, 29.43, 35 | −7, 22.71, 8 |
| Miller Avenue | −15.68, 22.27, 67.62 | −18.68, 21.37, 56.62 |
| Parked cars | −14.68, 21.86, 62.62 | −18.68, 20.61, 58.62 |
| Zenith | −15, 40, 68 | −15, 1040, 67 |
| Stinson Beach | −8510, 28, 1070 | −8020, 0, 1280 |
| Richardson Bay | 6030, 55, 5550 | 5750, 0, 4200 |
| Muir Woods | −2181.65, 45.24, 1509.75 | −2208.2, 46.02, 1472 |
| Watershed | −7835, 158, −3550 | −8244, 170, −3435 |

### Quiet-machine checks

1. Label immutable builds for the pre-audit revision, the audit, the combined game and the original upgrade baseline `d89d9af7`. Compare the audit to `3f00275d` first. Compare the combined build to the original on matching scenes and measure active fires separately. Record commit, map, preset, browser, GPU, viewport, pixel ratio and actual render resolution.
2. Use the same harness with each build. Run three alternating pairs per preset, baseline first in pairs 1 and 3. Warm for at least 8 seconds, sample for at least 30, keep normal traffic and use separate output paths. For example, with a saved build in `.cache/reference` and a results directory already created, run `PERF_DIST=.cache/reference npm run perf -- street drive flight summit watershed --quality high --seconds 30 --census --out .cache/results/base1.json`. Repeat on Low, Medium and Ultra. Add forest, reef, race, rex and paddock, including cold encounters and return trips.
3. Run `node scripts/perf-compare.mjs` with the six JSON paths in baseline, candidate order for each pair. Apply 6% on Low, Medium and High and 10% on Ultra separately to median, p95 and p99 frame times. Retain 60 fps on High where the M1 baseline reached it. Check startup and travel against 10%, memory against 6% and absolute limits, including `npm run memory -- --quality medium --runs 3 --travel Bolinas`. Repeat on physical iPad and iPhone hardware.
4. Run `--diagnostics` and `--profile` separately from timing acceptance. Compare visible geometry, shadow submissions and GPU timer validity. Start with Ultra’s depth and ambient occlusion passes and High’s scene submission cost. Treat unavailable GPU samples as unknown. Keep WebGL 2 as the reference until the [WebGPU rendering issues](../model-review-2026-12-12/rendering.md#webgpu-compatibility) have a visible passing frame. No resolution, traffic or view-distance reductions to meet the targets.
