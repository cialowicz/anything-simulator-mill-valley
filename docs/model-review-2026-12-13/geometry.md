# Close model study · 14 December 2026

[Compare all 60 views](geometry.html) · [Run data](geometry.csv) · [Experiment](../../specs/62-models-and-motion.md#close-model-geometry-experiment)

**Try Rich up close on the two dinosaurs first.** The new brachiosaurus silhouette and the rex's integrated stripes are visible from across the frame. Keep Current at a distance. There is little reason to build a third production version for Ultra on this evidence. The gallery remains separate from the game.

**Integration update.** [Compare the close models in play and review the open performance checks](rich.md). The game uses a less expensive Cessna than this study.

## What changed

| Model | Current | Rich | Maximum | Where the extra triangles help |
| --- | ---: | ---: | ---: | --- |
| [T. rex](geometry.html#rex/1) | 1,554 | 3,798 | 5,850 | The old raised bands interrupt the contour. Rich paints them onto a shaped back and builds a weight-bearing thigh and calf. Maximum adds finer toes and muzzle markings. The marks can read as dots at close range. |
| [Brachiosaurus](geometry.html#brachio/1) | 546 | 2,412 | 3,456 | Rich replaces block feet and straight leg segments, rounds the chest and reshapes the neck and eye. The remaining joint at the neck is easiest to judge in motion. Maximum mostly smooths small curves. |
| [Horse](geometry.html#chestnut/2) | 810 | 2,476 | 3,326 | Rich reshapes the barrel, haunches, fetlocks and hooves. Keep the finer mane only if it holds up during a gallop. Check the rounded shoulder against the neck and the rider's legs. |
| [Cessna](geometry.html#plane/3) | 1,352 | 3,392 | 5,368 | The step, door frame, spinner and rounded tires read in close views. Keep those selectively on the player's aircraft. The difference from behind is small. Three repeated wheel meshes make fine tire geometry costly. |

Counts include all assembled parts and repeated wheels. Rich and Maximum combine geometry, paint and normal changes. Their differences include the effect of better proportions and shading. These are deliberately static comparisons. The rex uses an open jaw and the aircraft has a fixed propeller angle. The camera does not refit to each variant.

## How visible is the change?

For each pair, count the pixels where any 8-bit RGB channel differs by at least 24, divide by all 1,152 × 864 pixels and take the median of five views. This rough screen-space check includes cast shadows and WebP compression. It measures the extent of the change, without judging artistic quality.

| Model | Current → Rich | Rich → Maximum |
| --- | ---: | ---: |
| T. rex | 4.44% | 0.39% |
| Brachiosaurus | 2.79% | 0.23% |
| Horse | 4.17% | 0.36% |
| Cessna | 0.91% | 0.06% |

Across all four models, the first step changes more than ten times as many pixels as the second. Compare the [Cessna in profile](geometry.html#plane/1) with its [front detail](geometry.html#plane/4). The first step changes 0.70% of the profile view and 3.76% of the close view. Use projected size to decide where the added geometry earns its cost.

## WebGL 2 screen

Chromium 148.0.7778.96 on an Apple M1 Max, ANGLE Metal, 1,280 × 720, uncapped with GPU timers enabled. One static model or twelve copies share the gallery light and ground. The twelve use a wider camera to keep the group in frame. Compare levels within a row. Draws include the ground and shadow passes. Each variant gets a fresh page, 1.2 seconds of warmup and 4 seconds of measurement, repeated three times with the starting level rotated. The [72 samples](geometry.csv) contain 153,545 completed frame intervals and 153,617 valid GPU readings.

All times below are milliseconds. Each frame cell shows the median across three runs for p50 / p95 / p99. The final column shows median GPU time in Current / Rich / Maximum order. GPU work overlaps other frame work.

| Model | Copies | Draws | Current | Rich | Maximum | GPU medians |
| --- | ---: | ---: | --- | --- | --- | --- |
| T. rex | 1 | 21 | 2.3 / 4.3 / 5.4 | 2.3 / 4.3 / 5.5 | 2.3 / 4.3 / 5.5 | 0.389 / 0.393 / 0.390 |
| T. rex | 12 | 241 | 2.0 / 4.1 / 5.2 | 2.0 / 4.1 / 5.2 | 2.0 / 4.1 / 5.1 | 0.444 / 0.458 / 0.516 |
| Brachiosaurus | 1 | 29 | 2.3 / 4.4 / 5.5 | 2.3 / 4.4 / 5.5 | 2.3 / 4.4 / 5.5 | 0.392 / 0.391 / 0.401 |
| Brachiosaurus | 12 | 336 | 1.6 / 4.2 / 5.1 | 1.7 / 4.1 / 5.1 | 1.7 / 4.0 / 5.1 | 0.428 / 0.492 / 0.458 |
| Horse | 1 | 25 | 2.3 / 4.2 / 5.4 | 2.3 / 4.3 / 5.5 | 2.3 / 4.3 / 5.4 | 0.396 / 0.394 / 0.402 |
| Horse | 12 | 288 | 1.7 / 4.0 / 5.0 | 1.8 / 4.0 / 5.1 | 1.8 / 4.0 / 4.9 | 0.456 / 0.474 / 0.458 |
| Cessna | 1 | 21 | 2.3 / 4.4 / 5.5 | 2.3 / 4.3 / 5.4 | 2.3 / 4.3 / 5.4 | 0.392 / 0.393 / 0.400 |
| Cessna | 12 | 241 | 1.9 / 4.1 / 5.2 | 1.9 / 4.2 / 5.2 | 2.0 / 4.1 / 5.1 | 0.442 / 0.439 / 0.472 |

### Frame changes within each round

Compare each candidate with Current in the same round. Cells give the median of the three percentage changes at p50 / p95 / p99. A positive number means slower. Pairing first can produce different results than dividing the medians above.

| Model | Copies | Rich vs Current | Maximum vs Current |
| --- | ---: | --- | --- |
| T. rex | 1 | 0% / +2.4% / 0% | 0% / 0% / +1.9% |
| T. rex | 12 | 0% / 0% / 0% | 0% / 0% / -1.9% |
| Brachiosaurus | 1 | 0% / 0% / 0% | 0% / 0% / 0% |
| Brachiosaurus | 12 | +6.25% / -2.4% / 0% | +12.5% / -2.4% / 0% |
| Horse | 1 | 0% / +2.4% / +1.9% | 0% / +2.4% / 0% |
| Horse | 12 | +5.9% / 0% / 0% | +5.9% / 0% / 0% |
| Cessna | 1 | 0% / -2.3% / -1.8% | 0% / -2.3% / -1.8% |
| Cessna | 12 | 0% / +2.4% / 0% | 0% / 0% / -1.9% |

## What the screen can establish

All four single models held a 2.3 ms median at every level. No comparison added draws. The main risk is a large herd. With twelve brachiosaurs, the paired median increased 6.25% on Rich and 12.5% on Maximum. These exceed the numerical High and Ultra thresholds respectively. Current alone ranged from 1.3 to 1.6 ms in that scene. Neither p95 nor p99 increased there. Twelve horses came close to the High limit at +5.9% for both levels. Cap the number of close actors in the next trial and repeat the herd tests in gameplay.

The group tests exercise draw submission and geometry with shared meshes. The static gallery omits world streaming, gameplay, moving joints, skinning, blur, dynamic effects and preset-specific rendering. The runs are short and instrumented. Changes of tenths of a millisecond can move a percentage substantially. No shipping preset has passed or failed on these numbers.

The [gallery mesh upload](../../src/engine/meshes.ts) uses 12 bytes each for position and normal, 4 for color and 2 for a 16-bit index for each of these vertices. At three vertices per triangle, one assembled set of all four Rich models uses roughly 1.04 MiB of vertex and index data. Keeping Current alongside adds about 0.37 MiB. This arithmetic assumes separate wheel uploads as in this fixture. It excludes CPU arrays, skin data, driver allocations and staging. It is an estimate, separate from the 6% memory test.

## Next decision

1. Use one procedural source per model with a shared skeleton. Start with the Rich brachiosaurus and rex, then the horse. Test a smaller Cessna variant that spends fewer triangles on the repeated wheels. Keep all variants outside the release build until validated.
2. Try a single close level on High and Ultra, cached per model. Select by projected size and use separate enter and exit thresholds to avoid flicker. Keep Current for Low, Medium, background actors and distant shadows. Inspect seams, animation and transitions while approaching, backing away, grazing, biting, riding and flying.
3. Compare the active game against the original performance baseline and immediate predecessor. Use at least three alternating pairs in each required scene with profiling disabled. Check p50, p95 and p99 separately against the cumulative 6% / 6% / 6% / 10% caps. Keep the [draw, triangle, memory and loading checks](../../specs/62-models-and-motion.md#performance-limits). Include a lower-power device before rollout.

## Reproduce

Run `node scripts/geometry-study.mjs --capture` to refresh only the WebP files. Run `node scripts/geometry-study.mjs > geometry-results.json` on a quiet machine to collect the timings. The script starts its own Vite gallery and browser. Run `npm run dev` and open `/gallery.html?only=brachio&geometry=rich&fov=39&angle=88&pitch=4` for the profile. The offline viewer needs no server.
